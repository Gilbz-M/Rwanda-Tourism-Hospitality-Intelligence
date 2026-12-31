import test from "node:test";
import assert from "node:assert/strict";
import { parseHomepageImageClassification } from "../lib/homepage-images/classification.mjs";

test("parses a valid sector classification and marks low confidence", () => {
  const result = parseHomepageImageClassification(JSON.stringify({
    sector: "hospitality",
    confidence: 0.58,
    reasoning: "The image shows a hotel reception.",
    altText: "A hotel reception desk with a visitor.",
    caption: "Hospitality service setting.",
  }));

  assert.equal(result.sector, "hospitality");
  assert.equal(result.uncertain, true);
  assert.equal(result.caption, "Hospitality service setting.");
});

test("accepts fenced JSON and preserves a high-confidence classification", () => {
  const result = parseHomepageImageClassification(
    '```json\n{"sector":"aviation","confidence":0.92,"reasoning":"An aircraft is visible.","altText":"An aircraft on the runway.","caption":""}\n```'
  );

  assert.equal(result.sector, "aviation");
  assert.equal(result.uncertain, false);
  assert.equal(result.caption, null);
});

test("rejects unsupported sectors and malformed accessibility metadata", () => {
  assert.throws(
    () => parseHomepageImageClassification('{"sector":"other","confidence":0.9,"reasoning":"Reason.","altText":"Image"}'),
    /unsupported homepage sector/
  );
  assert.throws(
    () => parseHomepageImageClassification('{"sector":"tourism","confidence":0.9,"reasoning":"Reason.","altText":""}'),
    /accessible alt text/
  );
  assert.throws(
    () => parseHomepageImageClassification("not json"),
    /invalid JSON/
  );
});
