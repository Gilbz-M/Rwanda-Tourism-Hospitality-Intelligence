-- Staged homepage image replacement: keep the current image public until its replacement passes AI checks.
alter table public.homepage_images
  add column if not exists replacement_for uuid references public.homepage_images(id) on delete set null;

create index if not exists homepage_images_replacement_for_idx
  on public.homepage_images (replacement_for)
  where replacement_for is not null;

comment on column public.homepage_images.replacement_for is
  'Existing homepage image to deactivate only after this replacement is automatically published.';

-- The old image is deactivated in the same transaction that makes its replacement public.
create or replace function public.deactivate_replaced_homepage_image()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.is_enabled = true
     and new.classification_status = 'classified'
     and new.publication_method = 'automatic'
     and new.replacement_for is not null then
    update public.homepage_images
      set is_enabled = false,
          publication_method = null,
          publication_decision_at = now(),
          publication_decision_by = null,
          publication_decision_reason = 'Replaced by a new photograph that passed all automatic publication checks.',
          updated_at = now()
      where id = new.replacement_for
        and classification_status <> 'deleted';
  end if;
  return new;
end;
$$;

drop trigger if exists homepage_image_deactivate_replaced on public.homepage_images;
create trigger homepage_image_deactivate_replaced
  after insert or update of is_enabled, classification_status, publication_method
  on public.homepage_images
  for each row execute function public.deactivate_replaced_homepage_image();

revoke all on function public.deactivate_replaced_homepage_image() from public, anon, authenticated;
grant execute on function public.deactivate_replaced_homepage_image() to service_role;
