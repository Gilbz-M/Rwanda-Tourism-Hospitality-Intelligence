-- Staged homepage image replacement: keep the current image public until its replacement passes AI checks.
alter table public.homepage_images
  add column if not exists replacement_for uuid references public.homepage_images(id) on delete set null;

create index if not exists homepage_images_replacement_for_idx
  on public.homepage_images (replacement_for)
  where replacement_for is not null;

comment on column public.homepage_images.replacement_for is
  'Existing homepage image to deactivate only after this replacement is automatically published.';
