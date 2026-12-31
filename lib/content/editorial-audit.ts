import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/** Append a metadata-only record after a confirmed human workflow transition. */
export async function recordEditorialAudit(input: {
  userId: string;
  action: string;
  publicationId?: string;
  entityId?: string;
  entityType?: string;
  details?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const entityId = input.entityId ?? input.publicationId;
    if (!entityId) return false;
    const admin = createAdminClient();
    const { error } = await admin.from("audit_logs").insert({
      user_id: input.userId,
      action: input.action,
      entity_type: input.entityType ?? "publication",
      entity_id: entityId,
      details: input.details ?? {},
    });
    if (!error) return true;
    console.error("[EDITORIAL AUDIT] Event write failed", {
      action: input.action,
      code: error.code,
    });
    return false;
  } catch {
    console.error("[EDITORIAL AUDIT] Event write failed", {
      action: input.action,
    });
    return false;
  }
}
