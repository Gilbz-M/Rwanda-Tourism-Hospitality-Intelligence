-- Homepage photos are private until vision processing succeeds and an admin
-- enables them. Public delivery is handled by an application route that checks
-- the row before reading the private Storage object.

create table public.homepage_images (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  original_filename text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 10485760),
  sector text check (sector in ('tourism', 'hospitality', 'aviation')),
  alt_text text not null default '',
  caption text,
  classification_confidence numeric(4, 3)
    check (classification_confidence between 0 and 1),
  classification_reasoning text,
  classification_uncertain boolean not null default false,
  classification_status text not null default 'uploaded'
    check (classification_status in ('uploaded', 'processing', 'classified', 'failed', 'deleted')),
  classification_error text,
  is_enabled boolean not null default false,
  display_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  classified_at timestamptz,
  constraint homepage_images_enabled_only_when_classified
    check (not is_enabled or (classification_status = 'classified' and sector is not null))
);

create index homepage_images_public_order_idx
  on public.homepage_images (sector, display_order, created_at desc, id)
  where classification_status = 'classified' and is_enabled = true;

create index homepage_images_processing_idx
  on public.homepage_images (classification_status, updated_at)
  where classification_status in ('uploaded', 'processing', 'failed');

alter table public.homepage_images enable row level security;

create policy "Public can view enabled classified homepage images"
  on public.homepage_images
  for select
  to anon, authenticated
  using (classification_status = 'classified' and is_enabled = true);

create policy "Admins can manage homepage images"
  on public.homepage_images
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

revoke all on table public.homepage_images from anon, authenticated;
grant select (
  id,
  sector,
  alt_text,
  caption,
  display_order,
  created_at,
  classification_status,
  is_enabled
) on table public.homepage_images to anon, authenticated;
grant all on table public.homepage_images to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'homepage-images',
  'homepage-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

do $$
declare
  configured_bucket storage.buckets%rowtype;
begin
  select * into configured_bucket
  from storage.buckets
  where id = 'homepage-images';

  if not found
    or configured_bucket.public is distinct from false
    or configured_bucket.file_size_limit is distinct from 10485760
    or configured_bucket.allowed_mime_types is distinct from array['image/jpeg', 'image/png', 'image/webp']::text[]
  then
    raise exception 'homepage-images bucket exists with unexpected security or upload settings';
  end if;
end
$$;

create policy "Admins can access homepage image objects"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'homepage-images'
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  )
  with check (
    bucket_id = 'homepage-images'
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );
