import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { executeAiOrchestration } from "@/lib/inngest/ai-orchestration";
import { dispatchAiOrchestrationOutbox } from "@/lib/inngest/outbox-dispatcher";
import { recoverExpiredAiRuns } from "@/lib/inngest/recovery-watchdog";
import { executeZeusCollaboration } from "@/lib/inngest/zeus-collaboration";
import { dispatchZeusCollaborationOutbox } from "@/lib/inngest/collaboration-outbox-dispatcher";
import { submitCompletedResearchForReview } from "@/lib/inngest/publication-review";
import {
  classifyHomepageImage,
  dispatchQueuedHomepageImageClassifications,
  recoverStaleHomepageImageClassifications,
} from "@/lib/inngest/homepage-images";

export const maxDuration = 300;

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    executeAiOrchestration,
    dispatchAiOrchestrationOutbox,
    recoverExpiredAiRuns,
    executeZeusCollaboration,
    dispatchZeusCollaborationOutbox,
    submitCompletedResearchForReview,
    classifyHomepageImage,
    dispatchQueuedHomepageImageClassifications,
    recoverStaleHomepageImageClassifications,
  ],
});
