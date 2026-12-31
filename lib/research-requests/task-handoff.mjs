export function researchRequestTaskMarker(requestId) {
  return `[Research request ${requestId}]`;
}

export async function ensureResearchRequestTaskHandoff({
  findTask,
  createTask,
  acceptRequest,
}) {
  const existingTask = await findTask();
  const task = existingTask ?? await createTask();
  if (typeof task?.id !== "string" || !task.id) {
    throw new Error("The research request task handoff did not return a saved task.");
  }

  await acceptRequest(task.id);
  return { taskId: task.id, created: !existingTask };
}
