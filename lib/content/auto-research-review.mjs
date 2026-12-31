import { canCreatePublicationDraftFromRun, canTransitionPublication } from "./publication-workflow.mjs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function canAutomaticallySubmitResearchRun(run, requestedBy) {
  return UUID_PATTERN.test(requestedBy ?? "") &&
    canCreatePublicationDraftFromRun(run) &&
    run.final_output.trim().length >= 50;
}

/**
 * Coordinates an idempotent publication handoff. Persistence and the actual
 * conditional status update are injected so the state transitions can be
 * tested without connecting to Supabase.
 */
export async function autoSubmitResearchRunForEditorialReview({
  run,
  requestedBy,
  ensurePublication,
  submitDraft,
}) {
  if (!canAutomaticallySubmitResearchRun(run, requestedBy)) {
    return { submitted: false, reason: "run_not_eligible" };
  }

  const publication = await ensurePublication(run, requestedBy);
  if (!publication?.id || typeof publication.status !== "string") {
    throw new Error("The publication handoff did not return a saved publication.");
  }

  if (publication.status === "in_review") {
    return { submitted: true, duplicate: true, publicationId: publication.id };
  }

  if (!canTransitionPublication(publication.status, "in_review")) {
    return {
      submitted: false,
      reason: "publication_not_in_submittable_state",
      publicationId: publication.id,
      status: publication.status,
    };
  }

  const result = await submitDraft(publication.id);
  if (result?.status !== "in_review") {
    throw new Error("The publication did not reach editorial review.");
  }

  return {
    submitted: true,
    duplicate: false,
    publicationId: publication.id,
  };
}

export function researchRunPublicationSlug(runId) {
  return `research-run-${runId}`;
}
