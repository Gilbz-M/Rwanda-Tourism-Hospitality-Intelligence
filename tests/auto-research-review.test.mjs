import test from "node:test";
import assert from "node:assert/strict";
import { autoSubmitResearchRunForEditorialReview } from "../lib/content/auto-research-review.mjs";
import { canTransitionPublication } from "../lib/content/publication-workflow.mjs";

const runId = "0f3c9b8d-62b1-4be5-9b8c-5c1a9d8e7f60";
const adminId = "da67324e-3401-4119-8b76-52e8b98fd99a";
const validRun = {
  id: runId,
  status: "completed",
  output_status: "draft",
  final_output: "A sufficiently detailed research draft with evidence, claims, and a clear summary for editorial review.",
};

function fakeHandoff({ failFirstSubmission = false } = {}) {
  const state = { publication: null, creates: 0, submissions: 0 };
  return {
    state,
    ensurePublication: async () => {
      if (!state.publication) {
        state.creates += 1;
        state.publication = { id: "publication-1", status: "draft" };
      }
      return state.publication;
    },
    submitDraft: async (id) => {
      assert.equal(id, "publication-1");
      state.submissions += 1;
      if (failFirstSubmission && state.submissions === 1) {
        throw new Error("simulated temporary status update failure");
      }
      state.publication.status = "in_review";
      return { id, status: "in_review" };
    },
  };
}

test("a valid completed research run creates a publication and submits it", async () => {
  const handoff = fakeHandoff();
  const result = await autoSubmitResearchRunForEditorialReview({
    run: validRun,
    requestedBy: adminId,
    ...handoff,
  });
  assert.equal(result.submitted, true);
  assert.equal(handoff.state.creates, 1);
  assert.equal(handoff.state.publication.status, "in_review");
});

test("the resulting publication is in editorial review, not published", async () => {
  const handoff = fakeHandoff();
  await autoSubmitResearchRunForEditorialReview({ run: validRun, requestedBy: adminId, ...handoff });
  assert.equal(handoff.state.publication.status, "in_review");
  assert.notEqual(handoff.state.publication.status, "published");
});

test("failed runs do not create publications", async () => {
  const handoff = fakeHandoff();
  const result = await autoSubmitResearchRunForEditorialReview({
    run: { ...validRun, status: "failed" }, requestedBy: adminId, ...handoff,
  });
  assert.equal(result.reason, "run_not_eligible");
  assert.equal(handoff.state.creates, 0);
});

test("cancelled runs do not create publications", async () => {
  const handoff = fakeHandoff();
  const result = await autoSubmitResearchRunForEditorialReview({
    run: { ...validRun, status: "cancelled" }, requestedBy: adminId, ...handoff,
  });
  assert.equal(result.reason, "run_not_eligible");
  assert.equal(handoff.state.creates, 0);
});

test("invalid, incomplete, or empty outputs do not create submissions", async () => {
  for (const run of [
    { ...validRun, status: "running" },
    { ...validRun, output_status: "published" },
    { ...validRun, final_output: "   " },
    { ...validRun, final_output: "too short" },
  ]) {
    const handoff = fakeHandoff();
    const result = await autoSubmitResearchRunForEditorialReview({ run, requestedBy: adminId, ...handoff });
    assert.equal(result.submitted, false);
    assert.equal(handoff.state.creates, 0);
  }
});

test("repeated completion events reuse the same publication and do not submit twice", async () => {
  const handoff = fakeHandoff();
  const first = await autoSubmitResearchRunForEditorialReview({ run: validRun, requestedBy: adminId, ...handoff });
  const second = await autoSubmitResearchRunForEditorialReview({ run: validRun, requestedBy: adminId, ...handoff });
  assert.equal(first.publicationId, second.publicationId);
  assert.equal(second.duplicate, true);
  assert.equal(handoff.state.creates, 1);
  assert.equal(handoff.state.submissions, 1);
});

test("a failed submission can retry against the already-created draft", async () => {
  const handoff = fakeHandoff({ failFirstSubmission: true });
  await assert.rejects(
    autoSubmitResearchRunForEditorialReview({ run: validRun, requestedBy: adminId, ...handoff }),
    /temporary status update failure/,
  );
  assert.equal(handoff.state.publication.status, "draft");
  const retry = await autoSubmitResearchRunForEditorialReview({ run: validRun, requestedBy: adminId, ...handoff });
  assert.equal(retry.submitted, true);
  assert.equal(handoff.state.creates, 1);
  assert.equal(handoff.state.publication.status, "in_review");
});

test("the automated path can submit but cannot approve or publish", async () => {
  const handoff = fakeHandoff();
  await autoSubmitResearchRunForEditorialReview({ run: validRun, requestedBy: adminId, ...handoff });
  assert.equal(canTransitionPublication("draft", "approved"), false);
  assert.equal(canTransitionPublication("in_review", "published"), false);
  assert.equal(handoff.state.publication.status, "in_review");
});

test("human approval remains separate from explicit publication", () => {
  assert.equal(canTransitionPublication("in_review", "approved"), true);
  assert.equal(canTransitionPublication("approved", "published"), true);
  assert.equal(canTransitionPublication("in_review", "published"), false);
});
