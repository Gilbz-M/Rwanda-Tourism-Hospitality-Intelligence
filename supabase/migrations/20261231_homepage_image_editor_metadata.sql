-- Add editorial fields and provenance for Homepage Photo Management.
-- Review and apply manually only after confirming the target Supabase project.
-- This migration is intentionally not executed by the application changes.

alter table public.homepage_images
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists classification_method text,
  add column if not exists classification_provider text,
  add column if not exists classification_model text,
  add column if not exists classification_attempt_id uuid;

update public.homepage_images
set title = regexp_replace(original_filename, '\.[^.]+$', '')
where title is null;

alter table public.homepage_images
  alter column title set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.homepage_images'::regclass
      and conname = 'homepage_images_classification_method_check'
  ) then
    alter table public.homepage_images
      add constraint homepage_images_classification_method_check
      check (classification_method is null or classification_method in ('ai', 'manual'));
  end if;
end
$$;
