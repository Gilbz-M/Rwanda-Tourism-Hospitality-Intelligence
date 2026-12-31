import "server-only";

import { inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";

type OutboxEvent = {
  id: string;
  run_id: string;
  task_id: string;
  event_name: string;
  payload: {
    runId: string;
    taskId: string;
    requestedBy?: string;
    recoveryToken?: string;
  };
  attempts: number;
};

export const dispatchAiOrchestrationOutbox = inngest.createFunction(
  {
    id: "dispatch-ai-orchestration-outbox",
    name: "Dispatch AI Orchestration Outbox",
    triggers: [{ cron: "* * * * *" }],
    retries: 2,
    concurrency: { limit: 1, key: "event.name", scope: "fn" },
  },
  async ({ step }) => {
    const admin = createAdminClient();
    const events = await step.run("claim-pending-outbox-events", async (): Promise<OutboxEvent[]> => {
      const { data, error } = await admin.rpc("claim_ai_orchestration_outbox", { p_limit: 10 });
      if (error) throw new Error(`Could not claim outbox events: ${error.message}`);
      return (data ?? []) as OutboxEvent[];
    });

    let delivered = 0;
    let failed = 0;
    for (const item of events) {
      try {
        const recoveryIdentity = item.payload.recoveryToken || item.id;
        await step.run(`send-outbox-event-${item.id}`, async () => {
          await inngest.send({
            id: `ai-orchestration-${item.run_id}-${recoveryIdentity}`,
            name: item.event_name,
            data: item.payload,
          });
          return { sent: true };
        });
        await step.run(`mark-outbox-delivered-${item.id}`, async () => {
          const { data, error } = await admin.rpc("mark_ai_orchestration_outbox_delivered", { p_outbox_id: item.id });
          if (error) throw new Error(`Could not mark outbox event delivered: ${error.message}`);
          if (data !== true) throw new Error("Outbox event was not in processing state.");
          return { delivered: true };
        });
        delivered++;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown delivery error.";
        const { error: updateError } = await admin.rpc("fail_ai_orchestration_outbox", { p_outbox_id: item.id, p_error: message });
        if (updateError) throw new Error(`Delivery failed and outbox recovery failed: ${updateError.message}`);
        failed++;
      }
    }
    return { claimed: events.length, delivered, failed };
  }
);
