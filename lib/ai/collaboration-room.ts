import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export const ZEUS_ROOM_ID = "87f28300-033a-44a0-937b-d5b9dc0eba1e";

export type CollaborationSender = "zeus" | "agent" | "system";

export async function appendCollaborationMessage(input: {
  cycleId: string;
  senderType: CollaborationSender;
  senderAgentId?: string | null;
  content: string;
  metadata?: Record<string, unknown>;
}) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc(
    "append_ai_collaboration_message",
    {
      p_room_id: ZEUS_ROOM_ID,
      p_cycle_id: input.cycleId,
      p_sender_type: input.senderType,
      p_sender_agent_id: input.senderAgentId ?? null,
      p_content: input.content.slice(0, 30000),
      p_metadata: input.metadata ?? {},
    }
  );

  if (error) {
    throw new Error(`Could not save collaboration message: ${error.message}`);
  }

  return data;
}

export async function notifySuperAdmins(input: {
  title: string;
  body: string;
  cycleId: string;
  notificationType: string;
}) {
  const admin = createAdminClient();
  const { data: admins, error: adminError } = await admin
    .from("super_admins")
    .select("user_id");

  if (adminError) {
    throw new Error(`Could not load Super Admin recipients: ${adminError.message}`);
  }

  const recipients = (admins ?? [])
    .map((row) => row.user_id)
    .filter((id): id is string => typeof id === "string");

  if (!recipients.length) return 0;

  const rows = recipients.map((recipient_id) => ({
    recipient_id,
    notification_type: input.notificationType,
    title: input.title.slice(0, 180),
    body: input.body.slice(0, 2000),
    link: "/admin/zeus",
    entity_type: "ai_collaboration_cycle",
    entity_id: input.cycleId,
  }));

  const { error } = await admin.from("admin_notifications").insert(rows);
  if (error) {
    throw new Error(`Could not create Super Admin notification: ${error.message}`);
  }

  return rows.length;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 2));
}
