-- Read-only preflight: verify the collaboration objects already installed in this project.
SELECT
  to_regclass('public.ai_collaboration_rooms') AS rooms_table,
  to_regclass('public.ai_collaboration_cycles') AS cycles_table,
  to_regclass('public.ai_collaboration_messages') AS messages_table,
  to_regclass('public.ai_collaboration_outbox') AS outbox_table,
  to_regclass('public.admin_notifications') AS notifications_table,
  to_regclass('public.super_admins') AS super_admins_table;

SELECT
  to_regprocedure('public.append_ai_collaboration_message(uuid,uuid,text,uuid,text,jsonb)') AS append_message_function,
  to_regprocedure('public.claim_ai_collaboration_outbox(integer)') AS claim_outbox_function,
  to_regprocedure('public.mark_ai_collaboration_outbox_delivered(uuid)') AS mark_delivered_function,
  to_regprocedure('public.mark_ai_collaboration_outbox_failed(uuid,text,integer)') AS mark_failed_function;

SELECT
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'ai_collaboration_cycles'
  AND column_name IN (
    'id', 'room_id', 'trigger_type', 'status', 'objective',
    'max_turns', 'max_agents', 'token_budget', 'tokens_used',
    'idempotency_key', 'summary', 'error_message',
    'started_at', 'completed_at', 'created_by', 'created_at'
  )
ORDER BY ordinal_position;
