import test from "node:test";
import assert from "node:assert/strict";
import {
  canCreatePublicationDraftFromRun,
  canEditPublication,
  canTransitionPublication,
} from "../lib/content/publication-workflow.mjs";

test("human review transitions approve without publishing", () => {
  assert.equal(canTransitionPublication("draft", "in_review"), true);
  assert.equal(canTransitionPublication("in_review", "approved"), true);
  assert.equal(canTransitionPublication("approved", "published"), true);
  assert.equal(canTransitionPublication("in_review", "published"), false);
  assert.equal(canTransitionPublication("draft", "published"), false);
});

test("editing is allowed only before publication or archive", () => {
  assert.equal(canEditPublication("draft"), true);
  assert.equal(canEditPublication("in_review"), true);
  assert.equal(canEditPublication("approved"), true);
  assert.equal(canEditPublication("published"), false);
  assert.equal(canEditPublication("archived"), false);
});

test("research conversion accepts only completed runs with saved draft output", () => {
  assert.equal(canCreatePublicationDraftFromRun({ status: "completed", output_status: "draft", final_output: "Research" }), true);
  assert.equal(canCreatePublicationDraftFromRun({ status: "running", output_status: "draft", final_output: "Research" }), false);
  assert.equal(canCreatePublicationDraftFromRun({ status: "completed", output_status: "published", final_output: "Research" }), false);
  assert.equal(canCreatePublicationDraftFromRun({ status: "completed", output_status: "draft", final_output: "  " }), false);
});
