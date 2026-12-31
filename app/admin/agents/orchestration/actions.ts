
"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";

const MODES = ["sequential", "parallel", "debate"] as const;

type CollaborationMode = (typeof MODES)[number];

async function requireAdmin() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Your session has expired. Please sign in again." };
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (error || profile?.role !== "admin") {
    return { error: "Administrator access is required." };
  }

  return { user };
}

function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

/**
 * Starts a new orchestration run through one atomic database operation.
 *
 * The database function creates:
 * - The run
 * - All execution steps
 * - The task status update
 * - The durable outbox event
 *
 * The Inngest dispatcher delivers the event separately.
 */
export async function startOrchestration(formData: FormData) {
  const auth = await requireAdmin();

  if ("error" in auth) {
    return { error: auth.error };
  }

  const taskId = String(formData.get("task_id") ?? "");
  const mode = String(formData.get("collaboration_mode") ?? "");

  const agentIds = [
    ...new Set(
      formData.getAll("agent_ids").map(String).filter(Boolean)
    ),
  ];

  if (!isValidUuid(taskId)) {
    return { error: "Select a valid research task." };
  }

  if (!MODES.includes(mode as CollaborationMode)) {
    return { error: "Select a valid collaboration mode." };
  }

  if (
    agentIds.length < 1 ||
    agentIds.length > 8 ||
    agentIds.some((id) => !isValidUuid(id))
  ) {
    return { error: "Choose between one and eight valid agents." };
  }

  const admin = createAdminClient();

  const { data: runId, error } = await admin.rpc(
    "create_ai_orchestration_run",
    {
      p_task_id: taskId,
      p_mode: mode,
      p_agent_ids: agentIds,
      p_requested_by: auth.user.id,
      p_original_run_id: null,
    }
  );

  if (error || !runId) {
    return {
      error: `Could not queue orchestration: ${
        error?.message ?? "The database did not return a run ID."
      }`,
    };
  }

  revalidatePath("/admin/agents");
  revalidatePath("/admin/agents/orchestration");

  return {
    success: true,
    message:
      "Orchestration has been queued. The background dispatcher will deliver the event. Its output will remain a draft.",
    runId,
  };
}

/**
 * Requests cancellation through the atomic database function.
 *
 * A running provider request is interrupted by the worker's
 * cancellation monitor.
 */
export async function cancelRun(runId: string) {
  const auth = await requireAdmin();

  if ("error" in auth) {
    return { error: auth.error };
  }

  if (!isValidUuid(runId)) {
    return { error: "A valid run ID is required." };
  }

  const admin = createAdminClient();

  const { data, error } = await admin.rpc(
    "request_ai_agent_run_cancellation",
    { p_run_id: runId }
  );

  if (error) {
    return {
      error: `Could not request cancellation: ${error.message}`,
    };
  }

  const result = data as string;

  if (result === "not-found") {
    return { error: "The execution run could not be found." };
  }

  if (result === "finished") {
    return { error: "This run has already finished." };
  }

  if (result === "already-requested") {
    return { error: "Cancellation has already been requested." };
  }

  if (result !== "cancelled" && result !== "requested") {
    return { error: "The database returned an unexpected cancellation status." };
  }

  revalidatePath("/admin/agents/orchestration");
  revalidatePath("/admin/agents");

  return {
    success: true,
    message:
      result === "cancelled"
        ? "The queued run has been cancelled."
        : "Cancellation requested. The active AI request will be interrupted.",
  };
}

/**
 * Creates a new retry run without changing the previous run's history.
 *
 * The original run's researcher selections and collaboration mode
 * are reused. The database function creates the new run, steps,
 * task update and outbox event atomically.
 */
export async function retryRun(runId: string) {
  const auth = await requireAdmin();

  if ("error" in auth) {
    return { error: auth.error };
  }

  if (!isValidUuid(runId)) {
    return { error: "A valid original run ID is required." };
  }

  const admin = createAdminClient();

  const { data: originalRun, error: runError } = await admin
    .from("ai_agent_runs")
    .select("id, task_id, status, orchestration_mode")
    .eq("id", runId)
    .maybeSingle();

  if (runError || !originalRun) {
    return { error: "The original run could not be found." };
  }

  if (!["failed", "cancelled"].includes(originalRun.status)) {
    return { error: "Only failed or cancelled runs can be retried." };
  }

  const mode = originalRun.orchestration_mode;

  if (!MODES.includes(mode as CollaborationMode)) {
    return { error: "The original collaboration mode is invalid." };
  }

  const { data: originalSteps, error: stepsError } = await admin
    .from("ai_agent_run_steps")
    .select("agent_id, sequence_number")
    .eq("run_id", runId)
    .eq("step_role", "researcher")
    .order("sequence_number", { ascending: true });

  if (stepsError || !originalSteps?.length) {
    return {
      error: "The original run does not contain reusable agent selections.",
    };
  }

  const agentIds = [
    ...new Set(
      originalSteps
        .map((step) => step.agent_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  if (
    agentIds.length < 1 ||
    agentIds.length > 8 ||
    agentIds.some((id) => !isValidUuid(id))
  ) {
    return { error: "The original agent selection is invalid." };
  }

  const { data: newRunId, error } = await admin.rpc(
    "create_ai_orchestration_run",
    {
      p_task_id: originalRun.task_id,
      p_mode: mode,
      p_agent_ids: agentIds,
      p_requested_by: auth.user.id,
      p_original_run_id: originalRun.id,
    }
  );

  if (error || !newRunId) {
    return {
      error: `Could not create the retry: ${
        error?.message ?? "The database did not return a new run ID."
      }`,
    };
  }

  revalidatePath("/admin/agents");
  revalidatePath("/admin/agents/orchestration");

  return {
    success: true,
    message:
      "A new retry run has been queued. The previous run remains in history, and the new output will remain a draft.",
    runId: newRunId,
  };
}
