export const PUBLIC_RESEARCH_DESK = "Rwanda Tourism Intelligence Research Desk";

export const RESEARCH_SECTORS = Object.freeze([
  { value: "tourism", label: "Tourism" },
  { value: "hospitality", label: "Hospitality" },
  { value: "aviation", label: "Aviation" },
]);

export const RESEARCH_THEMES = Object.freeze([
  { value: "tourism-performance", label: "Tourism Performance" },
  { value: "tourism-investment", label: "Tourism Investment" },
  { value: "sustainability", label: "Sustainability" },
  { value: "destination-development", label: "Destination Development" },
]);

export function isPublicPublishedReview(publication) {
  return publication?.status === "published" &&
    publication?.access_level === "public";
}
