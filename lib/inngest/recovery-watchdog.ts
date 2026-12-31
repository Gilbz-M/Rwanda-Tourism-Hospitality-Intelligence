import "server-only";

import { inngest } from "@/lib/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";

export const recoverExpiredAiRuns = inngest.createFunction(
  {
    id: "recover-expired-ai-agent-runs",
    name: "Recover Expired AI Agent Runs",
    triggers: [{ cron: "* * * * *" }],
    retries: 2,
    concurrency: { limit: 1, scope: "fn" },
  },
  async ({ step }) => {
    const admin = createAdminClient();
    const cancellations = await step.run("finalize-expired-cancellations", async () => {
      const { data, error } = await admin.rpc("finalize_expired_ai_agent_cancellations", {
        p_limit: 20,
        p_grace_seconds: 30,
      });
      if (error) throw new Error(`Could not finalize expired cancellations: ${error.message}`);
      return data ?? 0;
    });
    const expired = await step.run("recover-expired-runs", async () => {
      const { data, error } = await admin.rpc("recover_expired_ai_agent_runs", {
        p_limit: 20,
        p_grace_seconds: 30,
      });
      if (error) throw new Error(`Could not recover expired runs: ${error.message}`);
      return data ?? [];
    });
    const unclaimed = await step.run("recover-unclaimed-runs", async () => {
      const { data, error } = await admin.rpc("recover_unclaimed_ai_agent_runs", {
        p_limit: 20,
        p_grace_seconds: 120,
      });
      if (error) throw new Error(`Could not recover unclaimed runs: ${error.message}`);
      return data ?? [];
    });
    return {
      cancellationsFinalized: cancellations,
      expiredRunsQueuedForRecovery: Array.isArray(expired) ? expired.length : 0,
      unclaimedRunsQueuedForRecovery: Array.isArray(unclaimed) ? unclaimed.length : 0,
      expiredRuns: expired,
      unclaimedRuns: unclaimed,
    };
  }
);
