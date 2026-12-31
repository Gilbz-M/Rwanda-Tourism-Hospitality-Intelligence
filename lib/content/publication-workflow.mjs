const transitions = Object.freeze({
  draft: new Set(["in_review"]),
  in_review: new Set(["draft", "approved"]),
  approved: new Set(["draft", "published"]),
  published: new Set(),
  archived: new Set(),
});

export function canTransitionPublication(fromStatus, toStatus) {
  return transitions[fromStatus]?.has(toStatus) ?? false;
}

export function canEditPublication(status) {
  return ["draft", "in_review", "approved"].includes(status);
}

export function canCreatePublicationDraftFromRun(run) {
  return run?.status === "completed" &&
    run?.output_status === "draft" &&
    typeof run?.final_output === "string" &&
    run.final_output.trim().length > 0;
}
