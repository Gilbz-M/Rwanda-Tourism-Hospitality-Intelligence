import "server-only";

import { inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordEditorialAudit } from "@/lib/content/editorial-audit";
import { ensureResearchRunPublication } from "@/lib/content/research-run-publication";
import { submitDraftToEditorialReview } from "@/lib/content/publication-review";
import { autoSubmitResearchRunForEditorialReview } from "@/lib/content/auto-research-review.mjs";

type CompletedRunEvent = {
  runId: string;
  taskId: string;
  requestedBy: string;
};

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export const submitCompletedResearchForReview = inngest.createFunction(
  {
    id: "submit-completed-research-for-editorial-review",
    name: "Submit Completed Research Draft for Editorial Review",
    triggers: [{ event: "ai/research.completed" }],
    retries: 3,
    idempotency: "event.data.runId",
    concurrency: { limit: 1, key: "event.data.runId", scope: "fn" },
    onFailure: async ({ event, error }) => {
      const failedEvent = event.data.event as { data?: CompletedRunEvent };
      const runId = failedEvent.data?.runId;
      const requestedBy = failedEvent.data?.requestedBy;
      // Inngest records the failure details. Keep application logs metadata-only.
      console.error("[AI RESEARCH PUBLICATION] Automatic review submission exhausted retries.", {
        runId: validUuid(runId) ? runId : "invalid-run-id",
      });
      if (validUuid(runId) && validUuid(requestedBy)) {
        await recordEditorialAudit({
          userId: requestedBy,
          action: "publication.auto_submission_failed",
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
      return { submitted: false, reason: "invalid_event_identity" };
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

    const result = await autoSubmitResearchRunForEditorialReview({
      run,
      requestedBy,
      ensurePublication: async () => step.run("create-or-recover-run-publication", async () => {
        const publication = await ensureResearchRunPublication({
          researchClient: admin,
          publicationClient: admin,
          runId,
          authorId: requestedBy,
        });
        if (publication.created) {
          await recordEditorialAudit({
            userId: requestedBy,
            action: "publication.ai_draft_created",
            publicationId: publication.id,
            details: {
              source_run_id: runId,
              category: publication.category,
              source_count: publication.sourceCount,
              claim_count: publication.claimCount,
              topic_linked: Boolean(publication.topicId),
              status: "draft",
            },
          });
        }
        return publication;
      }),
      submitDraft: async (publicationId: string) => step.run("submit-publication-for-editorial-review", async () => {
        const submitted = await submitDraftToEditorialReview(admin, publicationId);
        if (!submitted.alreadySubmitted) {
          await recordEditorialAudit({
            userId: requestedBy,
            action: "publication.submitted_for_review",
            publicationId,
            details: {
              source_run_id: runId,
              from_status: "draft",
              to_status: "in_review",
              submission_origin: "completed_ai_research_run",
            },
          });
        }
        return submitted;
      }),
    });

    if (!result.submitted) {
      console.warn("[AI RESEARCH PUBLICATION] Run was not submitted to editorial review.", {
        runId,
        reason: result.reason,
      });
    }
    return result;
  },
);
