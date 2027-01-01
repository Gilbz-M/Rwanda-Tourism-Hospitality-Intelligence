import test from "node:test";
import assert from "node:assert/strict";
import {
  decideAutomaticHomepagePublication,
  homepageClassificationUpdate,
  isCurrentHomepageAttempt,
  isHomepageImagePublic,
  parseHomepageImageClassification,
} from "../lib/homepage-images/classification.mjs";

const valid = (overrides = {}) => ({
  sector: "tourism", confidence: 0.85, title: "Volcanoes National Park", description: "Mountain landscape.",
  caption: "Volcanoes National Park.", altText: "Green mountains under a cloudy sky.", suitable: true,
  privacyFlags: [], safetyFlags: [], reasoning: "A mountain tourism landscape is visible.", ...overrides,
});
const ready = (overrides = {}) => ({
  classification: valid(), confidenceThreshold: 0.85, activeSectors: ["tourism", "hospitality", "aviation"],
  rightsConfirmed: true, automaticPublicationEnabled: true, objectValid: true, ...overrides,
});

test("parses the structured vision response and all visible-content metadata", () => {
  const result = parseHomepageImageClassification(JSON.stringify(valid()));
  assert.equal(result.sector, "tourism");
  assert.equal(result.confidence, 0.85);
  assert.equal(result.suitable, true);
  assert.equal(result.title, "Volcanoes National Park");
  assert.deepEqual(result.privacyFlags, []);
});

test("rejects malformed output, unsupported sectors, missing safety fields and invalid confidence", () => {
  assert.throws(() => parseHomepageImageClassification("no json"), /invalid JSON/);
  assert.throws(() => parseHomepageImageClassification(JSON.stringify(valid({ sector: "other" }))), /unsupported homepage sector/);
  assert.throws(() => parseHomepageImageClassification(JSON.stringify({ ...valid(), suitable: undefined })), /suitability result/);
  assert.throws(() => parseHomepageImageClassification(JSON.stringify(valid({ confidence: 1.2 }))), /confidence score/);
});

test("eligible image meets the configured 85 percent threshold and all other checks", () => {
  const decision = decideAutomaticHomepagePublication(ready());
  assert.equal(decision.eligible, true);
  const update = homepageClassificationUpdate(valid(), decision);
  assert.equal(update.is_enabled, true);
  assert.equal(update.publication_method, "automatic");
  assert.equal(update.sector, "tourism");
  assert.ok(update.publication_decision_at);
});

test("confidence below threshold and inactive or invalid sector remain private", () => {
  assert.equal(decideAutomaticHomepagePublication(ready({ classification: valid({ confidence: 0.849 }) })).eligible, false);
  assert.match(decideAutomaticHomepagePublication(ready({ activeSectors: ["aviation"] })).reason, /not active/);
  assert.match(decideAutomaticHomepagePublication(ready({ classification: null })).reason, /did not complete/);
});

test("unsuitable image, rights failure, privacy/safety flags and invalid object remain private", () => {
  for (const options of [
    { classification: valid({ suitable: false }) },
    { rightsConfirmed: false },
    { classification: valid({ privacyFlags: ["Identifying document visible"] }) },
    { classification: valid({ safetyFlags: ["Graphic content"] }) },
    { objectValid: false },
    { automaticPublicationEnabled: false },
  ]) assert.equal(decideAutomaticHomepagePublication(ready(options)).eligible, false);
});

test("provider failure never creates an enabled classification update", () => {
  const decision = decideAutomaticHomepagePublication(ready({ classification: null }));
  assert.throws(() => homepageClassificationUpdate(null, decision), /valid homepage image classification/);
});

test("attempt compare-and-set rejects stale completion and failure after a newer retry", () => {
  assert.equal(isCurrentHomepageAttempt("new-attempt", "old-attempt"), false);
  assert.equal(isCurrentHomepageAttempt("new-attempt", "new-attempt"), true);
  // The worker and failure handler apply this identity as a database WHERE condition.
  const current = "new-attempt";
  const staleWorkerWouldMutate = isCurrentHomepageAttempt(current, "old-attempt");
  const staleFailureWouldMutate = isCurrentHomepageAttempt(current, "old-attempt");
  assert.equal(staleWorkerWouldMutate || staleFailureWouldMutate, false);
});

test("public access requires all publication gates and manual disabling hides immediately", () => {
  const row = {
    classification_status: "classified", is_enabled: true, usage_rights_confirmed: true,
    classification_suitable: true, classification_privacy_flags: [], classification_safety_flags: [],
    publication_method: "automatic", sector: "tourism", alt_text: "Mountain landscape",
  };
  assert.equal(isHomepageImagePublic(row, true), true);
  assert.equal(isHomepageImagePublic({ ...row, is_enabled: false }, true), false);
  assert.equal(isHomepageImagePublic(row, false), false);
  assert.equal(isHomepageImagePublic({ ...row, usage_rights_confirmed: false }, true), false);
  assert.equal(isHomepageImagePublic({ ...row, classification_privacy_flags: ["review"] }, true), false);
  assert.equal(isHomepageImagePublic({ ...row, classification_safety_flags: ["review"] }, true), false);
  assert.equal(isHomepageImagePublic({ ...row, classification_suitable: false }, true), false);
  assert.equal(isHomepageImagePublic({ ...row, publication_method: "unknown" }, true), false);
  assert.equal(isHomepageImagePublic({ ...row, alt_text: " " }, true), false);
  assert.equal(isHomepageImagePublic({ ...row, publication_method: "manual" }, true), true);
});
