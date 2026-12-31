/**
 * @typedef {"tourism" | "hospitality" | "aviation"} HomepageSector
 *
 * @typedef {{
 *   sector: HomepageSector;
 *   confidence: number;
 *   reasoning: string;
 *   altText: string;
 *   caption: string | null;
 *   uncertain: boolean;
 * }} HomepageImageClassification
 */

const sectors = new Set(["tourism", "hospitality", "aviation"]);

/**
 * @param {string} output
 * @returns {HomepageImageClassification}
 */
export function parseHomepageImageClassification(output) {
  const json = output.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  let value;

  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("The vision model returned invalid JSON.");
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("The vision model returned an invalid classification.");
  }

  const sector = typeof value.sector === "string"
    ? value.sector.trim().toLowerCase()
    : "";
  const confidence = value.confidence;
  const reasoning = typeof value.reasoning === "string"
    ? value.reasoning.trim()
    : "";
  const altText = typeof value.altText === "string"
    ? value.altText.trim()
    : "";
  const caption = typeof value.caption === "string"
    ? value.caption.trim()
    : "";

  if (!sectors.has(sector)) {
    throw new Error("The vision model returned an unsupported homepage sector.");
  }
  if (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error("The vision model returned an invalid confidence score.");
  }
  if (!reasoning || reasoning.length > 500) {
    throw new Error("The vision model returned invalid classification reasoning.");
  }
  if (!altText || altText.length > 300) {
    throw new Error("The vision model did not return valid accessible alt text.");
  }
  if (caption.length > 240) {
    throw new Error("The vision model returned an invalid image caption.");
  }

  return {
    sector,
    confidence,
    reasoning,
    altText,
    caption: caption || null,
    uncertain: confidence < 0.6,
  };
}
