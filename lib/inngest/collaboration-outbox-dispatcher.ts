import "server-only";

import { inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";

type CollaborationOutboxEvent = {
  id: string;
  event_name: string;
  payload: { cycleId: string; roomId: string };
  attempts: number;
};

export const dispatchZeusCollaborationOutbox = inngest.createFunction(
  {
    id: "dispatch-zeus-collaboration-outbox",
    name: "Dispatch Zeus Collaboration Outbox",
    triggers: [{ cron: "* * * * *" }],
    retries: 2,
    concurrency: { limit: 1, scope: "fn" },
  },
  async ({ step }) => {
    const admin = createAdminClient();
    const events = await step.run(
      "claim-zeus-collaboration-outbox",
      async (): Promise<CollaborationOutboxEvent[]> => {
        const { data, error } = await admin.rpc(
          "claim_ai_collaboration_outbox",
          { p_limit: 10 }
        );
        if (error) throw new Error(`Could not claim collaboration events: ${error.message}`);
        return (data ?? []) as CollaborationOutboxEvent[];
      }
    );

    let delivered = 0;
    let failed = 0;

    for (const item of events) {
      try {
        await step.run(`send-zeus-collaboration-${item.id}`, async () => {
          await inngest.send({
            id: `zeus-collaboration-${item.id}`,
            name: item.event_name,
            data: item.payload,
          });
          return { sent: true };
        });

        await step.run(`mark-zeus-collaboration-delivered-${item.id}`, async () => {
          const { data, error } = await admin.rpc(
            "mark_ai_collaboration_outbox_delivered",
            { p_outbox_id: item.id }
          );
          if (error) throw new Error(`Could not mark event delivered: ${error.message}`);
          if (data !== true) throw new Error("Collaboration outbox event was not processing.");
          return { delivered: true };
        });
        delivered += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown delivery error.";
        const { error: failError } = await admin.rpc(
          "mark_ai_collaboration_outbox_failed",
          {
            p_outbox_id: item.id,
            p_error: message,
            p_retry_delay_seconds: Math.min(3600, 30 * Math.max(1, item.attempts)),
          }
        );
        if (failError) {
          throw new Error(`Delivery and outbox recovery both failed: ${failError.message}`);
        }
        failed += 1;
      }
    }

    return { claimed: events.length, delivered, failed };
  }
);
