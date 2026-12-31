
-- Public research request portal
-- Public users may submit requests.
-- Admins and Super Admins may review and manage requests.
-- No public read, update, or delete access.

create table if not exists public.research_requests (
  id uuid primary key default gen_random_uuid(),

  full_name text not null
    check (char_length(full_name) between 2 and 160),

  email text not null
    check (char_length(email) between 5 and 200),

  organisation text,

  sector text not null default 'tourism'
    check (sector in (
      'tourism',
      'hospitality',
      'aviation',
      'investment',
      'dissertation',
      'other'
    )),

  topic_title text not null
    check (char_length(topic_title) between 5 and 240),

  brief text not null
    check (char_length(brief) between 20 and 4000),

  target_timeline text,

  status text not null default 'new'
    check (status in (
      'new',
      'reviewing',
      'accepted',
      'declined',
      'completed'
    )),

  created_at timestamptz not null default now()
);

alter table public.research_requests
  enable row level security;

-- Remove existing policies before recreating them.

drop policy if exists
  "Anyone can submit a research request"
  on public.research_requests;

drop policy if exists
  "Admins can view research requests"
  on public.research_requests;

drop policy if exists
  "Admins can update research requests"
  on public.research_requests;

-- Public visitors can submit new requests only.

create policy "Anyone can submit a research request"
  on public.research_requests
  for insert
  to anon, authenticated
  with check (status = 'new');

-- Administrators and Super Admins can view requests.

create policy "Admins can view research requests"
  on public.research_requests
  for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

-- Administrators and Super Admins can update requests.

create policy "Admins can update research requests"
  on public.research_requests
  for update
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

-- Explicit database privileges.
-- RLS continues to control which rows users can access.

grant insert on public.research_requests
  to anon, authenticated;

grant select, update on public.research_requests
  to authenticated;

create index if not exists research_requests_status_created_idx
  on public.research_requests (status, created_at desc);
