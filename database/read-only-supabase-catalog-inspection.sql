-- Rwanda Tourism & Hospitality Intelligence: read-only catalog inspection.
-- EXPECTED Supabase project reference: vnysfgshtakwzqlnrzim
-- Before running: confirm the SQL Editor project breadcrumb/URL is exactly
-- vnysfgshtakwzqlnrzim. PostgreSQL catalog SQL does not provide a reliable,
-- general Supabase project-reference value, so query 1 reports database
-- context but does not independently prove the Dashboard project identity.
-- This script inspects metadata only. It does not select application rows,
-- Auth user values, storage object names, function bodies, or secret values.
-- Every executable statement below is SELECT-only.

-- 1) Report expected project reference beside local SQL connection context.
--    Compare the expected reference to the Supabase SQL Editor breadcrumb
--    before execution; current_database() is not the project reference.
select
  'vnysfgshtakwzqlnrzim' as expected_project_reference,
  current_database() as database_name,
  current_user as executing_role,
  current_setting('server_version') as postgres_version,
  to_regclass('supabase_migrations.schema_migrations') as migration_history_relation;

-- 2) List application, Storage, and relevant Auth relations, including RLS
--    flags. No table data is read.
select
  n.nspname as schema_name,
  c.relname as relation_name,
  c.relkind as relation_kind,
  c.relpersistence as persistence_kind,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage', 'auth')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by n.nspname, c.relname;

-- 3) Report columns, types, nullability, and identity/generated status for
--    application, Storage, and Auth relations. Default/generated expressions
--    are omitted so a hard-coded credential in a schema expression cannot be
--    copied into the inspection output.
select
  col.table_schema,
  col.table_name,
  col.ordinal_position,
  col.column_name,
  col.data_type,
  col.udt_schema,
  col.udt_name,
  col.is_nullable,
  (col.column_default is not null) as has_default,
  col.is_identity,
  col.identity_generation,
  col.is_generated
from information_schema.columns col
where col.table_schema in ('public', 'storage', 'auth')
order by col.table_schema, col.table_name, col.ordinal_position;

-- 4) Report primary, unique, foreign-key, check, and exclusion constraints
--    on application and Storage tables, including Auth-to-profile FKs.
select
  ns.nspname as schema_name,
  tbl.relname as table_name,
  con.conname as constraint_name,
  case con.contype
    when 'p' then 'primary key'
    when 'u' then 'unique'
    when 'f' then 'foreign key'
    when 'c' then 'check'
    when 'x' then 'exclusion'
    else con.contype::text
  end as constraint_type,
  pg_get_constraintdef(con.oid, true) as definition,
  con.convalidated as validated
from pg_constraint con
join pg_class tbl on tbl.oid = con.conrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname in ('public', 'storage')
order by ns.nspname, tbl.relname, con.conname;

-- 5) Report index definitions and validity for application and Storage
--    relations. This includes primary/unique backing indexes where present.
select
  schemaname as schema_name,
  tablename as table_name,
  indexname as index_name,
  indexdef as definition
from pg_indexes
where schemaname in ('public', 'storage')
order by schemaname, tablename, indexname;

-- 6) Report effective table privileges for anon, authenticated, and
--    service_role. has_table_privilege includes inherited/effective access;
--    this distinguishes an object privilege denial from RLS row filtering.
select
  n.nspname as schema_name,
  c.relname as relation_name,
  roles.role_name,
  priv.privilege_type,
  has_table_privilege(roles.role_name, c.oid, priv.privilege_type) as effective_privilege
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
cross join (values
  ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
  ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')
) as priv(privilege_type)
where n.nspname in ('public', 'storage', 'auth')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by n.nspname, c.relname, roles.role_name, priv.privilege_type;

-- 7) Report schema USAGE/CREATE privileges for the same application roles.
--    Schema privileges are separate from table privileges.
select
  ns.nspname as schema_name,
  roles.role_name,
  has_schema_privilege(roles.role_name, ns.oid, 'USAGE') as can_use_schema,
  has_schema_privilege(roles.role_name, ns.oid, 'CREATE') as can_create_in_schema
from pg_namespace ns
cross join (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
where ns.nspname in ('public', 'storage', 'auth')
order by ns.nspname, roles.role_name;

-- 8) List every RLS policy on public, Storage, and Auth relations, including
--    command, role scope, permissive/restrictive mode, USING, and WITH CHECK.
select
  schemaname as schema_name,
  tablename as table_name,
  policyname as policy_name,
  permissive,
  roles,
  cmd as command,
  qual as using_expression,
  with_check as with_check_expression
from pg_policies
where schemaname in ('public', 'storage', 'auth')
order by schemaname, tablename, policyname;

-- 9) Report database function metadata and execution privileges. Function
--    bodies and arbitrary function settings are intentionally omitted.
--    Only search_path, if explicitly configured, is reported. is_super_admin() appears here if it
--    exists; the explicit marker makes absence easy to distinguish.
select
  ns.nspname as schema_name,
  proc.proname as function_name,
  pg_get_function_identity_arguments(proc.oid) as identity_arguments,
  pg_get_function_result(proc.oid) as result_type,
  proc.prosecdef as security_definer,
  proc.provolatile as volatility,
  (
    select substring(setting.config_value from length('search_path=') + 1)
    from unnest(proc.proconfig) as setting(config_value)
    where setting.config_value like 'search_path=%'
    limit 1
  ) as configured_search_path,
  proc.proname = 'is_super_admin' as is_super_admin_name,
  roles.role_name,
  has_function_privilege(roles.role_name, proc.oid, 'EXECUTE') as effective_execute
from pg_proc proc
join pg_namespace ns on ns.oid = proc.pronamespace
cross join (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
where ns.nspname in ('public', 'auth', 'storage')
order by ns.nspname, proc.proname, identity_arguments, roles.role_name;

-- 10) Explicitly report whether a public.is_super_admin function exists and
--     its signature/return type/security mode without exposing its body.
select
  count(*) as matching_function_count,
  coalesce(
    jsonb_agg(jsonb_build_object(
      'identity_arguments', pg_get_function_identity_arguments(proc.oid),
      'result_type', pg_get_function_result(proc.oid),
      'security_definer', proc.prosecdef,
      'volatility', proc.provolatile,
      'configured_search_path', (
        select substring(setting.config_value from length('search_path=') + 1)
        from unnest(proc.proconfig) as setting(config_value)
        where setting.config_value like 'search_path=%'
        limit 1
      )
    )),
    '[]'::jsonb
  ) as matching_signatures
from pg_proc proc
join pg_namespace ns on ns.oid = proc.pronamespace
where ns.nspname = 'public'
  and proc.proname = 'is_super_admin';

-- 11) Report non-internal triggers on public workflow tables, Auth user
--     creation/profile linkage, and Storage objects. Trigger function bodies
--     are omitted; the associated function name and trigger definition remain.
select
  ns.nspname as schema_name,
  tbl.relname as table_name,
  trg.tgname as trigger_name,
  fn_ns.nspname as function_schema,
  fn.proname as function_name,
  pg_get_triggerdef(trg.oid, true) as trigger_definition,
  trg.tgenabled as enabled_state
from pg_trigger trg
join pg_class tbl on tbl.oid = trg.tgrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
join pg_proc fn on fn.oid = trg.tgfoid
join pg_namespace fn_ns on fn_ns.oid = fn.pronamespace
where not trg.tgisinternal
  and (
    (ns.nspname = 'public')
    or (ns.nspname = 'auth' and tbl.relname = 'users')
    or (ns.nspname = 'storage' and tbl.relname in ('objects', 'buckets'))
  )
order by ns.nspname, tbl.relname, trg.tgname;

-- 12) Focus on foreign keys linking public.profiles to auth.users. An empty
--     result means no declared FK was found; profile linkage may instead be
--     implemented by a trigger/function or application convention.
select
  con.conname as constraint_name,
  con.conrelid::regclass as referencing_relation,
  con.confrelid::regclass as referenced_relation,
  pg_get_constraintdef(con.oid, true) as definition,
  con.convalidated as validated
from pg_constraint con
join pg_class src_rel on src_rel.oid = con.conrelid
join pg_namespace src_ns on src_ns.oid = src_rel.relnamespace
join pg_class dst_rel on dst_rel.oid = con.confrelid
join pg_namespace dst_ns on dst_ns.oid = dst_rel.relnamespace
where con.contype = 'f'
  and src_ns.nspname = 'public'
  and src_rel.relname = 'profiles'
  and dst_ns.nspname = 'auth'
  and dst_rel.relname = 'users'
order by con.conname;

-- 13) Report role-column structure, declared checks, and enum labels used by
--     public.profiles. No profile rows or individual role values are selected.
select
  col.table_schema,
  col.table_name,
  col.column_name,
  col.data_type,
  col.udt_schema,
  col.udt_name,
  col.is_nullable,
  (col.column_default is not null) as has_default
from information_schema.columns col
where col.table_schema = 'public'
  and col.table_name = 'profiles'
  and col.column_name in ('id', 'role')
order by col.ordinal_position;

select
  typ_ns.nspname as enum_schema,
  typ.typname as enum_type,
  enum.enumlabel as enum_label,
  enum.enumsortorder as sort_order
from pg_type typ
join pg_namespace typ_ns on typ_ns.oid = typ.typnamespace
join pg_enum enum on enum.enumtypid = typ.oid
where typ.oid = (
  select udt.oid
  from information_schema.columns col
  join pg_type udt on udt.typname = col.udt_name
  join pg_namespace udt_ns on udt_ns.oid = udt.typnamespace
  where col.table_schema = 'public'
    and col.table_name = 'profiles'
    and col.column_name = 'role'
    and udt_ns.nspname = col.udt_schema
  limit 1
)
order by enum.enumsortorder;

-- 14) Report Storage bucket configuration metadata only. No object names,
--     paths, owners, or file contents are returned.
select
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at,
  updated_at
from storage.buckets
order by name;

-- 15) Report effective sequence privileges for application roles. Sequence
--     values are never read.
select
  ns.nspname as schema_name,
  seq.relname as sequence_name,
  roles.role_name,
  has_sequence_privilege(roles.role_name, seq.oid, 'SELECT') as can_select,
  has_sequence_privilege(roles.role_name, seq.oid, 'USAGE') as can_use,
  has_sequence_privilege(roles.role_name, seq.oid, 'UPDATE') as can_update
from pg_class seq
join pg_namespace ns on ns.oid = seq.relnamespace
cross join (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
where seq.relkind = 'S'
  and ns.nspname in ('public', 'storage', 'auth')
order by ns.nspname, seq.relname, roles.role_name;
