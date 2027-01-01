/** @typedef {"tourism" | "hospitality" | "aviation"} HomepageSector */

const sectors = new Set(["tourism", "hospitality", "aviation"]);

function safeString(value, name, maxLength, allowEmpty = false) {
  if (typeof value !== "string") throw new Error(`The vision model returned invalid ${name}.`);
  const result = value.trim();
  if ((!allowEmpty && !result) || result.length > maxLength) {
    throw new Error(`The vision model returned invalid ${name}.`);
  }
  return result;
}

function flagList(value, name) {
  if (!Array.isArray(value) || value.length > 12) {
    throw new Error(`The vision model returned invalid ${name}.`);
  }
  return value.map((item) => safeString(item, name, 160));
}

/** Parse the required structured image-analysis result. */
export function parseHomepageImageClassification(output) {
  const json = output.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  let value;
  try { value = JSON.parse(json); } catch { throw new Error("The vision model returned invalid JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("The vision model returned an invalid classification.");
  }
  const sector = typeof value.sector === "string" ? value.sector.trim().toLowerCase() : "";
  const confidence = value.confidence;
  if (!sectors.has(sector)) throw new Error("The vision model returned an unsupported homepage sector.");
  if (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error("The vision model returned an invalid confidence score.");
  }
  if (typeof value.suitable !== "boolean") throw new Error("The vision model did not return an image suitability result.");
  return {
    sector,
    confidence,
    title: safeString(value.title, "image title", 180),
    description: safeString(value.description, "image description", 1000, true),
    caption: safeString(value.caption, "image caption", 240, true) || null,
    // Generate fallback accessibility text when the vision model omits it.
    // Missing alt text must not block an otherwise safe classification.
    altText: (typeof value.altText === "string" && value.altText.trim()
      ? value.altText.trim().slice(0, 300)
      : safeString(value.title, "image title", 180)),
    suitable: value.suitable,
    privacyFlags: flagList(value.privacyFlags, "privacy flags"),
    safetyFlags: flagList(value.safetyFlags, "safety flags"),
    reasoning: safeString(value.reasoning, "classification reasoning", 500),
  };
}

/**
 * Pure eligibility decision; callers must still persist it under the active attempt ID.
 * @param {{classification: object|null, confidenceThreshold: number, activeSectors: string[], rightsConfirmed: boolean, automaticPublicationEnabled: boolean, objectValid: boolean}} input
 */
export function decideAutomaticHomepagePublication({
  classification,
  confidenceThreshold = 0.85,
  activeSectors = [],
  rightsConfirmed = false,
  automaticPublicationEnabled = false,
  objectValid = false,
}) {
  const reasons = [];
  if (!classification) reasons.push("Classification did not complete successfully.");
  if (typeof confidenceThreshold !== "number" || confidenceThreshold < 0 || confidenceThreshold > 1) {
    reasons.push("The configured confidence threshold is invalid.");
  } else if (classification && classification.confidence < confidenceThreshold) {
    reasons.push(`Confidence ${Math.round(classification.confidence * 100)}% is below the ${Math.round(confidenceThreshold * 100)}% threshold.`);
  }
  if (classification && !activeSectors.includes(classification.sector)) reasons.push("The selected sector is not active.");
  if (classification && !classification.suitable) reasons.push("The image did not pass the AI suitability check.");
  if (classification?.privacyFlags?.length) reasons.push("Potential privacy concerns require administrator review.");
  if (classification?.safetyFlags?.length) reasons.push("Potential safety concerns require administrator review.");
  if (!rightsConfirmed) reasons.push("The uploader has not confirmed the rights to use this photograph.");
  if (!automaticPublicationEnabled) reasons.push("Automatic homepage publication is suspended by an administrator.");
  if (!objectValid) reasons.push("The private Storage object did not pass image validation.");
  return { eligible: reasons.length === 0, reason: reasons.length ? reasons.join(" ") : "Eligible: all automatic publication checks passed." };
}

export function homepageClassificationUpdate(classification, decision) {
  if (!classification || !sectors.has(classification.sector)) {
    throw new Error("A valid homepage image classification is required.");
  }
  const eligible = decision?.eligible === true;
  return {
    title: classification.title,
    description: classification.description || null,
    sector: classification.sector,
    alt_text: classification.altText,
    caption: classification.caption,
    classification_confidence: classification.confidence,
    classification_reasoning: classification.reasoning,
    classification_uncertain: !eligible,
    classification_suitable: classification.suitable,
    classification_privacy_flags: classification.privacyFlags,
    classification_safety_flags: classification.safetyFlags,
    classification_method: "ai",
    classification_status: "classified",
    classification_error: eligible ? null : decision.reason,
    is_enabled: eligible,
    publication_method: eligible ? "automatic" : null,
    publication_decision_at: new Date().toISOString(),
    publication_decision_by: null,
    publication_decision_reason: decision?.reason || "Automatic publication was not eligible.",
    classified_at: new Date().toISOString(),
  };
}

/** Attempt ID is the compare-and-set token for all image and attempt writes. */
export function isCurrentHomepageAttempt(activeAttemptId, workerAttemptId) {
  return Boolean(activeAttemptId && workerAttemptId && activeAttemptId === workerAttemptId);
}

export function isHomepageImagePublic(row, activeSector) {
  return Boolean(row && row.classification_status === "classified" && row.is_enabled === true &&
    row.usage_rights_confirmed === true && row.classification_suitable === true &&
    Array.isArray(row.classification_privacy_flags) && row.classification_privacy_flags.length === 0 &&
    Array.isArray(row.classification_safety_flags) && row.classification_safety_flags.length === 0 &&
    (row.publication_method === "automatic" || row.publication_method === "manual") &&
    sectors.has(row.sector) && activeSector === true && typeof row.alt_text === "string" && row.alt_text.trim().length > 0);
}
