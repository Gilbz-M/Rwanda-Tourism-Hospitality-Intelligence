-- Homepage-only automatic publication controls, safety metadata and durable attempts.
-- Apply only after reviewing the project and migration order in deployment docs.
-- This migration has not been applied by the local implementation.

create table if not exists public.homepage_image_sectors (
  sector text primary key check (sector in ('tourism', 'hospitality', 'aviation')),
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into public.homepage_image_sectors (sector, is_active)
values ('tourism', true), ('hospitality', true), ('aviation', true)
on conflict (sector) do nothing;

create table if not exists public.homepage_image_settings (
  id boolean primary key default true check (id),
  automatic_publication_enabled boolean not null default true,
  confidence_threshold numeric(4,3) not null default 0.850
    check (confidence_threshold between 0 and 1),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into public.homepage_image_settings (id, automatic_publication_enabled, confidence_threshold)
values (true, true, 0.850)
on conflict (id) do nothing;

create table if not exists public.homepage_image_classification_attempts (
  attempt_id uuid primary key,
  image_id uuid,
  status text not null check (status in ('queued', 'processing', 'completed', 'needs_review', 'failed', 'superseded')),
  requested_by uuid references auth.users(id) on delete set null,
  provider text,
  model text,
  confidence numeric(4,3) check (confidence between 0 and 1),
  sector text check (sector is null or sector in ('tourism', 'hospitality', 'aviation')),
  suitable boolean,
  privacy_flags text[] not null default '{}',
  safety_flags text[] not null default '{}',
  reasoning text,
  decision_reason text,
  error_code text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists homepage_image_attempt_queue_idx
  on public.homepage_image_classification_attempts (created_at)
  where status = 'queued';
create index if not exists homepage_image_attempt_image_idx
  on public.homepage_image_classification_attempts (image_id, created_at desc);

create table if not exists public.homepage_image_events (
  id bigint generated always as identity primary key,
  image_id uuid,
  attempt_id uuid,
  event_type text not null,
  actor_id uuid references auth.users(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists homepage_image_events_image_idx
  on public.homepage_image_events (image_id, created_at desc);

alter table public.homepage_images
  add column if not exists usage_rights_confirmed boolean not null default false,
  add column if not exists usage_rights_confirmed_at timestamptz,
  add column if not exists usage_rights_confirmed_by uuid references auth.users(id) on delete set null,
  add column if not exists classification_suitable boolean,
  add column if not exists classification_privacy_flags text[] not null default '{}',
  add column if not exists classification_safety_flags text[] not null default '{}',
  add column if not exists publication_method text,
  add column if not exists publication_decision_at timestamptz,
  add column if not exists publication_decision_by uuid references auth.users(id) on delete set null,
  add column if not exists publication_decision_reason text;

-- Atomically commits one model result, its visibility decision and attempt history.
create or replace function public.complete_homepage_image_attempt(
  p_attempt_id uuid,
  p_image_id uuid,
  p_sector text,
  p_title text,
  p_description text,
  p_alt_text text,
  p_caption text,
  p_confidence numeric,
  p_reasoning text,
  p_suitable boolean,
  p_privacy_flags text[],
  p_safety_flags text[],
  p_provider text,
  p_model text,
  p_publish boolean,
  p_decision_reason text
) returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  changed_image uuid;
  v_classification_ok boolean := false;
  v_publish boolean := false;
  v_decision_reason text := p_decision_reason;
begin
  v_classification_ok := p_suitable is true
    and coalesce(cardinality(p_privacy_flags), 0) = 0
    and coalesce(cardinality(p_safety_flags), 0) = 0
    and exists (
      select 1 from public.homepage_image_sectors s
      where s.sector = p_sector and s.is_active = true
    )
    and exists (
      select 1 from public.homepage_image_settings s
      where s.id = true and p_confidence >= s.confidence_threshold
    );
  v_publish := p_publish
    and v_classification_ok
    and exists (
      select 1 from public.homepage_images h
      where h.id = p_image_id and h.classification_attempt_id = p_attempt_id
        and h.usage_rights_confirmed = true
    )
    and exists (
      select 1 from public.homepage_image_settings s
      where s.id = true and s.automatic_publication_enabled = true
        and p_confidence >= s.confidence_threshold
    )
    ;
  if p_publish and not v_publish then
    v_decision_reason := 'A publication control changed before the result was committed; the image remains private for administrator review.';
  end if;

  update public.homepage_images
  set title = p_title,
      description = nullif(p_description, ''),
      sector = case when v_classification_ok then p_sector else null end,
      alt_text = p_alt_text,
      caption = nullif(p_caption, ''),
      classification_confidence = p_confidence,
      classification_reasoning = p_reasoning,
      classification_uncertain = not v_classification_ok,
      classification_suitable = p_suitable,
      classification_privacy_flags = coalesce(p_privacy_flags, '{}'),
      classification_safety_flags = coalesce(p_safety_flags, '{}'),
      classification_method = 'ai',
      classification_provider = p_provider,
      classification_model = p_model,
      classification_status = 'classified',
      classification_error = case when v_publish then null else v_decision_reason end,
      is_enabled = v_publish,
      publication_method = case when v_publish then 'automatic' else null end,
      publication_decision_at = now(),
      publication_decision_by = null,
      publication_decision_reason = v_decision_reason,
      classified_at = now(),
      updated_at = now()
  where id = p_image_id
    and classification_attempt_id = p_attempt_id
    and classification_status = 'processing'
  returning id into changed_image;

  if changed_image is null then
    update public.homepage_image_classification_attempts
      set status = 'superseded', finished_at = now(), error_code = 'attempt_superseded'
      where attempt_id = p_attempt_id and status = 'processing';
    return 'superseded';
  end if;

  update public.homepage_image_classification_attempts
  set status = case when v_classification_ok then 'completed' else 'needs_review' end,
      provider = p_provider, model = p_model, confidence = p_confidence,
      sector = p_sector, suitable = p_suitable,
      privacy_flags = coalesce(p_privacy_flags, '{}'), safety_flags = coalesce(p_safety_flags, '{}'),
      reasoning = p_reasoning, decision_reason = v_decision_reason, finished_at = now()
  where attempt_id = p_attempt_id and image_id = p_image_id and status = 'processing';
  if not found then
    raise exception 'Homepage classification attempt was no longer active';
  end if;

  insert into public.homepage_image_events (image_id, attempt_id, event_type, details)
  values (p_image_id, p_attempt_id,
    case when v_publish then 'automatic_publication_enabled' else 'automatic_publication_held' end,
    jsonb_build_object('confidence', p_confidence, 'sector', p_sector,
      'provider', p_provider, 'model', p_model, 'reason', v_decision_reason));
  if v_publish then return 'committed_public'; end if;
  return 'committed_private';
end;
$$;
revoke all on function public.complete_homepage_image_attempt(uuid, uuid, text, text, text, text, text, numeric, text, boolean, text[], text[], text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.complete_homepage_image_attempt(uuid, uuid, text, text, text, text, text, numeric, text, boolean, text[], text[], text, text, boolean, text) to service_role;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.homepage_images'::regclass
      and conname = 'homepage_images_classification_status_check'
  ) then
    alter table public.homepage_images drop constraint homepage_images_classification_status_check;
  end if;
  alter table public.homepage_images
    add constraint homepage_images_classification_status_check
    check (classification_status in ('uploaded', 'processing', 'classified', 'failed', 'deleted'));
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.homepage_images'::regclass
      and conname = 'homepage_images_publication_method_check'
  ) then
    alter table public.homepage_images
      add constraint homepage_images_publication_method_check
      check (publication_method is null or publication_method in ('automatic', 'manual'));
  end if;
end $$;

alter table public.homepage_images enable row level security;
alter table public.homepage_image_sectors enable row level security;
alter table public.homepage_image_settings enable row level security;
alter table public.homepage_image_classification_attempts enable row level security;
alter table public.homepage_image_events enable row level security;

drop policy if exists "Public can view enabled classified homepage images" on public.homepage_images;
create policy "Public can view eligible enabled homepage images"
  on public.homepage_images for select to anon, authenticated
  using (
    classification_status = 'classified'
    and is_enabled = true
    and usage_rights_confirmed = true
    and classification_suitable = true
    and cardinality(classification_privacy_flags) = 0
    and cardinality(classification_safety_flags) = 0
    and publication_method in ('automatic', 'manual')
    and exists (
      select 1 from public.homepage_image_sectors s
      where s.sector = homepage_images.sector and s.is_active = true
    )
  );

create policy "Admins can manage homepage image sectors"
  on public.homepage_image_sectors for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
create policy "Public can read active homepage sectors"
  on public.homepage_image_sectors for select to anon, authenticated
  using (is_active = true);
create policy "Admins can manage homepage image settings"
  on public.homepage_image_settings for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
create policy "Admins can inspect homepage classification attempts"
  on public.homepage_image_classification_attempts for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
create policy "Admins can inspect homepage image events"
  on public.homepage_image_events for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

revoke all on public.homepage_image_sectors, public.homepage_image_settings,
  public.homepage_image_classification_attempts, public.homepage_image_events
  from anon, authenticated;
grant select, insert, update, delete on public.homepage_image_sectors, public.homepage_image_settings to authenticated;
grant select on public.homepage_image_sectors to anon;
grant select on public.homepage_image_classification_attempts, public.homepage_image_events to authenticated;
grant all on public.homepage_image_sectors, public.homepage_image_settings,
  public.homepage_image_classification_attempts, public.homepage_image_events to service_role;
grant usage, select on sequence public.homepage_image_events_id_seq to service_role;

-- Storage remains private; public bytes must continue through the guarded app proxy.

create or replace function public.check_homepage_image_storage_readiness()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, storage, pg_temp
as $$
declare
  v_images_rls boolean := false;
  v_auxiliary_rls boolean := false;
  v_required_constraints boolean := false;
  v_public_image_policy boolean := false;
  v_admin_image_policy boolean := false;
  v_sector_policies boolean := false;
  v_settings_policy boolean := false;
  v_attempts_policy boolean := false;
  v_events_policy boolean := false;
  v_storage_policy boolean := false;
  v_no_extra_image_read_policy boolean := false;
  v_no_extra_storage_access_policy boolean := false;
  v_bucket_configuration boolean := false;
begin
  select coalesce(c.relrowsecurity, false)
  into v_images_rls
  from pg_catalog.pg_class c
  where c.oid = to_regclass('public.homepage_images');

  select count(*) = 4 and bool_and(coalesce(c.relrowsecurity, false))
  into v_auxiliary_rls
  from unnest(array[
    'homepage_image_sectors',
    'homepage_image_settings',
    'homepage_image_classification_attempts',
    'homepage_image_events'
  ]) as required(table_name)
  left join pg_catalog.pg_class c
    on c.oid = to_regclass('public.' || required.table_name);

  select count(*) = 4
  into v_required_constraints
  from pg_catalog.pg_constraint c
  where c.conrelid = to_regclass('public.homepage_images')
    and c.conname = any(array[
      'homepage_images_enabled_only_when_classified',
      'homepage_images_classification_status_check',
      'homepage_images_classification_method_check',
      'homepage_images_publication_method_check'
    ]);

  select exists (
    select 1
    from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'homepage_images'
      and p.policyname = 'Public can view eligible enabled homepage images'
      and p.cmd = 'SELECT'
      and 'anon'::name = any(p.roles)
      and 'authenticated'::name = any(p.roles)
      and p.qual ilike '%usage_rights_confirmed%'
      and p.qual ilike '%classification_suitable%'
      and p.qual ilike '%classification_privacy_flags%'
      and p.qual ilike '%classification_safety_flags%'
      and p.qual ilike '%publication_method%'
      and p.qual ilike '%homepage_image_sectors%'
  )
  into v_public_image_policy;

  select exists (
    select 1
    from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'homepage_images'
      and p.policyname = 'Admins can manage homepage images'
      and p.cmd = 'ALL'
      and 'authenticated'::name = any(p.roles)
      and p.qual ilike '%profiles%'
      and p.qual ilike '%admin%'
      and p.with_check ilike '%profiles%'
      and p.with_check ilike '%admin%'
  )
  into v_admin_image_policy;

  select
    exists (
      select 1 from pg_catalog.pg_policies p
      where p.schemaname = 'public'
        and p.tablename = 'homepage_image_sectors'
        and p.policyname = 'Public can read active homepage sectors'
        and p.cmd = 'SELECT'
        and 'anon'::name = any(p.roles)
        and p.qual ilike '%is_active%'
    )
    and exists (
      select 1 from pg_catalog.pg_policies p
      where p.schemaname = 'public'
        and p.tablename = 'homepage_image_sectors'
        and p.policyname = 'Admins can manage homepage image sectors'
        and p.cmd = 'ALL'
        and 'authenticated'::name = any(p.roles)
        and p.with_check ilike '%admin%'
    )
  into v_sector_policies;

  select exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'homepage_image_settings'
      and p.policyname = 'Admins can manage homepage image settings'
      and p.cmd = 'ALL'
      and 'authenticated'::name = any(p.roles)
      and p.with_check ilike '%admin%'
  )
  into v_settings_policy;

  select exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'homepage_image_classification_attempts'
      and p.policyname = 'Admins can inspect homepage classification attempts'
      and p.cmd = 'SELECT'
      and 'authenticated'::name = any(p.roles)
      and p.qual ilike '%admin%'
  )
  into v_attempts_policy;

  select exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'homepage_image_events'
      and p.policyname = 'Admins can inspect homepage image events'
      and p.cmd = 'SELECT'
      and 'authenticated'::name = any(p.roles)
      and p.qual ilike '%admin%'
  )
  into v_events_policy;

  select exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'storage'
      and p.tablename = 'objects'
      and p.policyname = 'Admins can access homepage image objects'
      and p.cmd = 'ALL'
      and 'authenticated'::name = any(p.roles)
      and p.qual ilike '%homepage-images%'
      and p.qual ilike '%admin%'
      and p.with_check ilike '%homepage-images%'
      and p.with_check ilike '%admin%'
  )
  into v_storage_policy;

  select not exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'homepage_images'
      and p.permissive = 'PERMISSIVE'
      and p.cmd in ('SELECT', 'ALL')
      and ('anon'::name = any(p.roles) or 'public'::name = any(p.roles))
      and p.policyname <> 'Public can view eligible enabled homepage images'
  )
  into v_no_extra_image_read_policy;

  select not exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'storage'
      and p.tablename = 'objects'
      and p.permissive = 'PERMISSIVE'
      and p.cmd in ('SELECT', 'ALL')
      and ('anon'::name = any(p.roles) or 'public'::name = any(p.roles))
      and (
        p.qual ilike '%homepage-images%'
        or p.with_check ilike '%homepage-images%'
      )
      and p.policyname <> 'Admins can access homepage image objects'
  )
  into v_no_extra_storage_access_policy;

  select exists (
    select 1
    from storage.buckets b
    where b.id = 'homepage-images'
      and b.name = 'homepage-images'
      and b.public = false
      and b.file_size_limit = 10485760
      and b.allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
  )
  into v_bucket_configuration;

  return jsonb_build_object(
    'all_ready',
      v_images_rls
      and v_auxiliary_rls
      and v_required_constraints
      and v_public_image_policy
      and v_admin_image_policy
      and v_sector_policies
      and v_settings_policy
      and v_attempts_policy
      and v_events_policy
      and v_storage_policy
      and v_no_extra_image_read_policy
      and v_no_extra_storage_access_policy
      and v_bucket_configuration,
    'homepage_images_rls', v_images_rls,
    'auxiliary_tables_rls', v_auxiliary_rls,
    'required_constraints', v_required_constraints,
    'public_image_policy', v_public_image_policy,
    'admin_image_policy', v_admin_image_policy,
    'sector_policies', v_sector_policies,
    'settings_policy', v_settings_policy,
    'attempts_policy', v_attempts_policy,
    'events_policy', v_events_policy,
    'storage_admin_policy', v_storage_policy,
    'no_extra_image_read_policy', v_no_extra_image_read_policy,
    'no_extra_public_storage_policy', v_no_extra_storage_access_policy,
    'private_bucket_configuration', v_bucket_configuration
  );
end;
$$;
revoke all on function public.check_homepage_image_storage_readiness() from public, anon, authenticated;
grant execute on function public.check_homepage_image_storage_readiness() to service_role;

create or replace function public.recover_stale_homepage_image_attempts(
  p_started_before timestamptz,
  p_limit integer default 25
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  recovered_count integer;
begin
  if p_limit < 1 or p_limit > 100 then
    raise exception 'p_limit must be between 1 and 100';
  end if;

  with stale_images as materialized (
    select h.id as image_id, h.classification_attempt_id as attempt_id
    from public.homepage_images h
    join public.homepage_image_classification_attempts a
      on a.attempt_id = h.classification_attempt_id
    where h.classification_status = 'processing'
      and a.status = 'processing'
      and a.started_at < p_started_before
    order by a.started_at
    limit p_limit
    for update of h skip locked
  ),
  recovered_images as (
    update public.homepage_images h
    set classification_status = 'failed',
        is_enabled = false,
        classification_error = 'Classification exceeded the recovery window. Retry this image from the admin library.',
        publication_method = null,
        publication_decision_at = now(),
        publication_decision_by = null,
        publication_decision_reason = 'A stale processing attempt was recovered; the image remains private for administrator retry.',
        updated_at = now()
    from stale_images s
    where h.id = s.image_id
      and h.classification_attempt_id = s.attempt_id
      and h.classification_status = 'processing'
    returning h.id as image_id, h.classification_attempt_id as attempt_id
  ),
  recovered_attempts as (
    update public.homepage_image_classification_attempts a
    set status = 'failed',
        finished_at = now(),
        error_code = 'stale_attempt_recovered',
        decision_reason = 'The worker exceeded its recovery window; administrator retry is available.'
    from recovered_images r
    where a.attempt_id = r.attempt_id
      and a.status = 'processing'
    returning a.attempt_id, a.image_id
  ),
  recorded_events as (
    insert into public.homepage_image_events (image_id, attempt_id, event_type, details)
    select r.image_id, r.attempt_id, 'classification_stale_attempt_recovered',
      jsonb_build_object('reason', 'worker_exceeded_recovery_window')
    from recovered_attempts r
    returning id
  )
  select count(*) into recovered_count from recovered_attempts;

  return recovered_count;
end;
$$;
revoke all on function public.recover_stale_homepage_image_attempts(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.recover_stale_homepage_image_attempts(timestamptz, integer) to service_role;
