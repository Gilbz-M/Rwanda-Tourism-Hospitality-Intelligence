import test from "node:test";
import assert from "node:assert/strict";
import { ensureResearchRequestTaskHandoff } from "../lib/research-requests/task-handoff.mjs";

test("request acceptance creates one draft task and then marks the request accepted", async () => {
  const calls = [];
  const result = await ensureResearchRequestTaskHandoff({
    findTask: async () => null,
    createTask: async () => {
      calls.push("create");
      return { id: "task-1" };
    },
    acceptRequest: async (taskId) => calls.push(`accept:${taskId}`),
  });

  assert.deepEqual(result, { taskId: "task-1", created: true });
  assert.deepEqual(calls, ["create", "accept:task-1"]);
});

test("a retry after acceptance update failure reuses the saved task", async () => {
  let task = null;
  let creates = 0;
  let failAcceptance = true;
  const handoff = {
    findTask: async () => task,
    createTask: async () => {
      creates += 1;
      task = { id: "task-1" };
      return task;
    },
    acceptRequest: async () => {
      if (failAcceptance) {
        failAcceptance = false;
        throw new Error("temporary request status failure");
      }
    },
  };

  await assert.rejects(
    ensureResearchRequestTaskHandoff(handoff),
    /temporary request status failure/,
  );
  const retry = await ensureResearchRequestTaskHandoff(handoff);

  assert.deepEqual(retry, { taskId: "task-1", created: false });
  assert.equal(creates, 1);
});
