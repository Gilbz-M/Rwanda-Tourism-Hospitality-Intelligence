-- Read-only Supabase/PostgreSQL application preflight.
-- Run in the SQL Editor for the intended project. Every statement is SELECT-only.
-- Do not treat an empty result as permission to create/drop objects without review.

-- 1) Confirm the project/database context and migration-history relation.
select
  current_database() as database_name,
  current_user as executing_role,
  current_setting('server_version') as postgres_version,
  now() as inspected_at,
  to_regclass('supabase_migrations.schema_migrations') as migration_history_relation;

-- 2) Tables/views and row-level-security flags in application, storage, and
--    Supabase Auth schemas. This reads catalog metadata only, not user rows.
select
  n.nspname as schema_name,
  c.relname as relation_name,
  c.relkind as relation_kind,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'storage', 'auth')
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
order by n.nspname, c.relname;

-- 3) Columns, types, defaults, and nullability (no row contents).
select
  table_schema,
  table_name,
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
from information_schema.columns
where table_schema in ('public', 'storage', 'auth')
order by table_schema, table_name, ordinal_position;

-- 4) Primary, unique, check, and foreign-key constraints.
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
  pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
join pg_class tbl on tbl.oid = con.conrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname in ('public', 'storage')
order by ns.nspname, tbl.relname, con.conname;

-- 5) Index definitions and validity.
select
  schemaname,
  tablename,
  indexname,
  indexdef
from pg_indexes
where schemaname in ('public', 'storage')
order by schemaname, tablename, indexname;

-- 6) RLS policy definitions and role/command scope, including Auth policies.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname in ('public', 'storage', 'auth')
order by schemaname, tablename, policyname;

-- 7) Non-internal trigger definitions.
select
  ns.nspname as schema_name,
  tbl.relname as table_name,
  trg.tgname as trigger_name,
  pg_get_triggerdef(trg.oid, true) as definition
from pg_trigger trg
join pg_class tbl on tbl.oid = trg.tgrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where not trg.tgisinternal
  and ns.nspname in ('public', 'storage')
order by ns.nspname, tbl.relname, trg.tgname;

-- 8) Function signatures and security-definer flags; function bodies are omitted.
select
  ns.nspname as schema_name,
  proc.proname as function_name,
  pg_get_function_identity_arguments(proc.oid) as identity_arguments,
  proc.prosecdef as security_definer,
  proc.provolatile as volatility
from pg_proc proc
join pg_namespace ns on ns.oid = proc.pronamespace
where ns.nspname = 'public'
order by proc.proname, identity_arguments;

-- 9) Storage buckets only (no object names or file contents).
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by name;

-- 10) Explicit table privileges for application roles. This helps distinguish
--     missing SQL grants from RLS policies that filter rows.
select
  grantee,
  table_schema as schema_name,
  table_name as object_name,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema in ('public', 'storage')
  and grantee in ('anon', 'authenticated', 'service_role')
order by schema_name, object_name, grantee, privilege_type;

-- 11) Effective sequence privileges for application roles (no sequence values).
select
  role_names.role_name,
  ns.nspname as schema_name,
  seq.relname as sequence_name,
  has_sequence_privilege(role_names.role_name, seq.oid, 'SELECT') as can_select,
  has_sequence_privilege(role_names.role_name, seq.oid, 'USAGE') as can_use,
  has_sequence_privilege(role_names.role_name, seq.oid, 'UPDATE') as can_update
from pg_class seq
join pg_namespace ns on ns.oid = seq.relnamespace
cross join (values ('anon'), ('authenticated'), ('service_role')) as role_names(role_name)
where seq.relkind = 'S'
  and ns.nspname in ('public', 'storage')
order by ns.nspname, seq.relname, role_names.role_name;

-- 12) Effective function execution privileges for application roles.
--     Function definitions are not exposed; this is catalog/privilege metadata.
select
  ns.nspname as schema_name,
  proc.proname as function_name,
  pg_get_function_identity_arguments(proc.oid) as identity_arguments,
  role_names.role_name,
  has_function_privilege(role_names.role_name, proc.oid, 'EXECUTE') as can_execute,
  proc.prosecdef as security_definer
from pg_proc proc
join pg_namespace ns on ns.oid = proc.pronamespace
cross join (values ('anon'), ('authenticated'), ('service_role')) as role_names(role_name)
where ns.nspname = 'public'
order by proc.proname, identity_arguments, role_names.role_name;
