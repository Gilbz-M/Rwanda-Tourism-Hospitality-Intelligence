import "server-only";

import { inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordEditorialAudit } from "@/lib/content/editorial-audit";
import { ensureResearchRunPublication } from "@/lib/content/research-run-publication";

type CompletedRunEvent = {
  runId: string;
  taskId: string;
  requestedBy: string;
};

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Completed AI research is automatically persisted as an editable draft.
 * It is never submitted for review, approved, or published by this worker.
 */
export const saveCompletedResearchDraft = inngest.createFunction(
  {
    id: "save-completed-research-as-draft",
    name: "Save Completed Research as Draft",
    triggers: [{ event: "ai/research.completed" }],
    retries: 3,
    idempotency: "event.data.runId",
    concurrency: { limit: 1, key: "event.data.runId", scope: "fn" },
    onFailure: async ({ event, error }) => {
      const failedEvent = event.data.event as { data?: CompletedRunEvent };
      const runId = failedEvent.data?.runId;
      const requestedBy = failedEvent.data?.requestedBy;
      console.error("[AI RESEARCH DRAFT] Automatic draft save exhausted retries.", {
        runId: validUuid(runId) ? runId : "invalid-run-id",
      });
      if (validUuid(runId) && validUuid(requestedBy)) {
        await recordEditorialAudit({
          userId: requestedBy,
          action: "publication.auto_draft_save_failed",
          entityType: "ai_agent_run",
          entityId: runId,
          details: { failure_type: error.name },
        });
      }
    },
  },
  async ({ event, step }) => {
    const payload = event.data as Partial<CompletedRunEvent>;
    const runId = payload.runId;
    const taskId = payload.taskId;
    const requestedBy = payload.requestedBy;
    if (!validUuid(runId) || !validUuid(taskId) || !validUuid(requestedBy)) {
      return { savedAsDraft: false, reason: "invalid_event_identity" };
    }

    const admin = createAdminClient();
    const run = await step.run("load-completed-research-run", async () => {
      const { data, error } = await admin
        .from("ai_agent_runs")
        .select("id,task_id,status,output_status,final_output")
        .eq("id", runId)
        .maybeSingle();
      if (error || !data) throw new Error("Completed research run could not be loaded.");
      if (data.task_id !== taskId) throw new Error("Research run/task relationship did not match the event.");
      return data;
    });

    const publication = await step.run("create-or-recover-research-draft", async () => {
      const result = await ensureResearchRunPublication({
        researchClient: admin,
        publicationClient: admin,
        runId,
        authorId: requestedBy,
      });

      if (result.created) {
        const audited = await recordEditorialAudit({
          userId: requestedBy,
          action: "publication.ai_draft_created",
          publicationId: result.id,
          details: {
            source_run_id: runId,
            category: result.category,
            source_count: result.sourceCount,
            claim_count: result.claimCount,
            topic_linked: Boolean(result.topicId),
            status: "draft",
          },
        });
        if (!audited) throw new Error("The research draft was saved but its audit record could not be confirmed.");
      }
      return result;
    });

    return {
      savedAsDraft: publication.status === "draft",
      publicationId: publication.id,
      status: publication.status,
      created: publication.created,
      message: publication.status === "draft"
        ? "Research saved as an editable draft. Human review is the next step."
        : "An existing publication for this research run was found and left unchanged.",
    };
  },
);
