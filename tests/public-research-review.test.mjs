import test from "node:test";
import assert from "node:assert/strict";
import {
  isPublicPublishedReview,
  RESEARCH_SECTORS,
  RESEARCH_THEMES,
} from "../lib/content/public-research-review.mjs";

test("public review visibility requires both published and public access", () => {
  assert.equal(isPublicPublishedReview({ status: "published", access_level: "public" }), true);
  assert.equal(isPublicPublishedReview({ status: "draft", access_level: "public" }), false);
  assert.equal(isPublicPublishedReview({ status: "in_review", access_level: "public" }), false);
  assert.equal(isPublicPublishedReview({ status: "published", access_level: "restricted" }), false);
  assert.equal(isPublicPublishedReview({ status: "published" }), false);
});

test("research review filters retain existing sectors and expose the requested themes", () => {
  assert.ok(RESEARCH_SECTORS.some((sector) => sector.label === "Hospitality"));
  assert.deepEqual(
    RESEARCH_THEMES.map((theme) => theme.label),
    ["Tourism Performance", "Tourism Investment", "Sustainability", "Destination Development"],
  );
});
