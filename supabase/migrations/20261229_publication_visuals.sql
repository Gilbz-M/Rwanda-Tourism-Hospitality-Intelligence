-- Migration: Publication visual assets with attribution, licensing, and ordering
-- Strict RLS: public visitors see only approved visuals on published publications.

create table if not exists public.publication_visuals (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.publications(id) on delete cascade,
  image_url text not null,
  source_url text,
  provider text not null default 'manual' check (provider in ('wikimedia_commons', 'openverse', 'unsplash', 'pexels', 'manual')),
  photographer text,
  license_name text not null,
  license_url text,
  attribution_text text not null,
  alt_text text not null,
  caption text,
  relevance_note text,
  display_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'approved', 'removed')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists publication_visuals_pub_order_idx
  on public.publication_visuals (publication_id, display_order asc);

alter table public.publication_visuals enable row level security;

drop policy if exists "Public can view approved visuals for published publications" on public.publication_visuals;
create policy "Public can view approved visuals for published publications"
  on public.publication_visuals
  for select
  to anon, authenticated
  using (
    status = 'approved'
    and exists (
      select 1 from public.publications
      where publications.id = publication_visuals.publication_id
        and publications.status = 'published'
    )
  );

drop policy if exists "Admins can manage publication visuals" on public.publication_visuals;
create policy "Admins can manage publication visuals"
  on public.publication_visuals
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

grant select on table public.publication_visuals to anon;
grant select, insert, update, delete on table public.publication_visuals to authenticated;
grant select, insert, update, delete on table public.publication_visuals to service_role;
