-- Least-privilege schema & table grants repair for Rwanda Tourism & Hospitality Intelligence
-- Review against database/read-only-supabase-catalog-inspection.sql before running in Supabase SQL Editor.
-- Idempotent & additive: does NOT disable RLS, drop tables/policies, or grant anon access to private tables.

-- 1. Schema usage for PostgREST API roles
grant usage on schema public to anon, authenticated, service_role;

-- 2. Minimum public SELECT privileges (strictly constrained by existing RLS policies:
--    only status='published', access_level='public', verification_status='verified' rows are visible)
grant select on table
  public.publications,
  public.reports,
  public.opportunities,
  public.topics,
  public.publication_topics,
  public.publication_sources,
  public.research_sources
to anon;

-- 3. Authenticated users: allow SELECT on public-read tables + own profile read/update (RLS-enforced)
grant select on table
  public.publications,
  public.reports,
  public.opportunities,
  public.topics,
  public.publication_topics,
  public.publication_sources,
  public.research_sources,
  public.profiles
to authenticated;

-- 4. Server-only service_role privileges across public tables and sequences
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- 5. Keep future tables/sequences accessible to server-side service_role only
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
