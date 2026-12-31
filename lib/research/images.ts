import "server-only";

export type ImageProviderName =
  | "wikimedia_commons"
  | "openverse"
  | "unsplash"
  | "pexels"
  | "manual";

export type ResearchVisualCandidate = {
  imageUrl: string;
  sourceUrl: string;
  provider: ImageProviderName;
  photographer: string | null;
  licenseName: string;
  licenseUrl: string | null;
  attributionText: string;
  altText: string;
  caption: string;
  relevanceNote: string;
  width: number | null;
  height: number | null;
};

const DISALLOWED_LICENSE_PATTERNS = [
  /all rights reserved/i,
  /copyrighted/i,
  /fair use/i,
  /unknown/i,
  /non-?commercial/i,
  /\bcc-by-nc/i,
  /\bnc\b/i,
];

const ALLOWED_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp)(\?|$)/i;

export function isAcceptableVisualLicense(licenseName: unknown): boolean {
  if (typeof licenseName !== "string" || !licenseName.trim()) {
    return false;
  }

  const trimmed = licenseName.trim();
  if (DISALLOWED_LICENSE_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return false;
  }

  return (
    /\b(cc0|cc-by|cc by|public domain|pd|unsplash|pexels|mit|gpl|fal)\b/i.test(
      trimmed
    ) || /creative commons/i.test(trimmed)
  );
}

function cleanPlainText(value: unknown, maxLen = 400): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function isValidHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Derive focused visual search queries strictly from the actual research topic.
 * Never invents unrelated decorative queries.
 */
export function buildVisualQueries(input: {
  title: string;
  category?: string | null;
  content?: string | null;
}): { shouldIncludeVisuals: boolean; queries: string[] } {
  const combined = `${input.title}\n${input.content ?? ""}`.toLowerCase();

  const topicMap: Array<{ pattern: RegExp; query: string }> = [
    { pattern: /\b(volcanoes|gorilla|kinigi|musanze|virunga)\b/i, query: "Volcanoes National Park Rwanda" },
    { pattern: /\b(kigali|convention|mice|conference)\b/i, query: "Kigali Convention Centre Rwanda" },
    { pattern: /\b(nyungwe|canopy|rainforest)\b/i, query: "Nyungwe Forest National Park Rwanda" },
    { pattern: /\b(akagera|safari|savanna|wildlife)\b/i, query: "Akagera National Park Rwanda" },
    { pattern: /\b(kivu|lake kivu|rubavu|karongi)\b/i, query: "Lake Kivu Rwanda" },
    { pattern: /\b(aviation|rwandair|airport|bugesera|airline)\b/i, query: "Kigali International Airport Rwanda" },
    { pattern: /\b(hotel|hospitality|lodge|accommodation|resort)\b/i, query: "Rwanda hotel hospitality Kigali" },
    { pattern: /\b(culture|heritage|museum|nyanza|palace)\b/i, query: "Rwanda cultural heritage museum" },
  ];

  const matched = topicMap
    .filter((entry) => entry.pattern.test(combined))
    .map((entry) => entry.query);

  if (matched.length === 0) {
    const cat = (input.category ?? "").toLowerCase();
    if (cat === "aviation") {
      matched.push("Kigali International Airport Rwanda");
    } else if (cat === "hospitality") {
      matched.push("Kigali Rwanda hotel architecture");
    } else if (cat === "tourism" || /\b(rwanda|tourism|east africa)\b/i.test(combined)) {
      matched.push("Rwanda tourism landscape Kigali");
    }
  }

  return {
    shouldIncludeVisuals: matched.length > 0,
    queries: [...new Set(matched)].slice(0, 2),
  };
}

async function searchWikimediaCommons(
  query: string
): Promise<ResearchVisualCandidate[]> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", `${query} filetype:bitmap`);
  url.searchParams.set("gsrnamespace", "6");
  url.searchParams.set("gsrlimit", "5");
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|size|mime|extmetadata");
  url.searchParams.set("iiurlwidth", "1200");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
    headers: { "User-Agent": "RwandaTourismIntelligence/1.0 (editorial research)" },
  });

  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          imageinfo?: Array<{
            thumburl?: string;
            url?: string;
            descriptionurl?: string;
            width?: number;
            height?: number;
            mime?: string;
            extmetadata?: Record<string, { value?: string }>;
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {});
  const results: ResearchVisualCandidate[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;

    const imageUrl = info.thumburl || info.url;
    const sourceUrl = info.descriptionurl || info.url;
    if (!isValidHttpUrl(imageUrl) || !isValidHttpUrl(sourceUrl)) continue;
    if (!ALLOWED_IMAGE_EXTENSIONS.test(imageUrl) && !/^image\/(jpeg|png|webp)$/i.test(info.mime ?? "")) {
      continue;
    }
    if ((info.width ?? 0) < 500 || (info.height ?? 0) < 300) continue;

    const meta = info.extmetadata ?? {};
    const licenseName = cleanPlainText(meta.LicenseShortName?.value, 120);
    if (!isAcceptableVisualLicense(licenseName)) continue;

    const photographer = cleanPlainText(meta.Artist?.value, 160) || null;
    const licenseUrl = isValidHttpUrl(meta.LicenseUrl?.value)
      ? meta.LicenseUrl.value
      : null;
    const rawDesc = cleanPlainText(meta.ImageDescription?.value, 240);
    const cleanTitle = cleanPlainText(
      (page.title ?? "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " "),
      180
    );

    const altText = rawDesc || cleanTitle || query;
    const attributionText = photographer
      ? `Photo: ${photographer} (${licenseName}, via Wikimedia Commons)`
      : `${licenseName}, via Wikimedia Commons`;

    results.push({
      imageUrl,
      sourceUrl,
      provider: "wikimedia_commons",
      photographer,
      licenseName,
      licenseUrl,
      attributionText,
      altText: altText.slice(0, 240),
      caption: cleanTitle || altText.slice(0, 180),
      relevanceNote: `Matched research query "${query}" via Wikimedia Commons.`,
      width: info.width ?? null,
      height: info.height ?? null,
    });
  }

  return results;
}

async function searchOpenverse(
  query: string
): Promise<ResearchVisualCandidate[]> {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.searchParams.set("q", query);
  url.searchParams.set("page_size", "5");
  url.searchParams.set("license_type", "commercial,modification");

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
    headers: { "User-Agent": "RwandaTourismIntelligence/1.0" },
  });

  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      foreign_landing_url?: string;
      creator?: string;
      license?: string;
      license_version?: string;
      license_url?: string;
      width?: number;
      height?: number;
    }>;
  };

  const results: ResearchVisualCandidate[] = [];

  for (const item of data.results ?? []) {
    if (!isValidHttpUrl(item.url) || !isValidHttpUrl(item.foreign_landing_url)) {
      continue;
    }
    if ((item.width ?? 0) > 0 && (item.width ?? 0) < 500) continue;

    const licenseLabel = item.license
      ? `CC ${item.license.toUpperCase()}${item.license_version ? ` ${item.license_version}` : ""}`
      : "";
    if (!isAcceptableVisualLicense(licenseLabel)) continue;

    const photographer = cleanPlainText(item.creator, 160) || null;
    const title = cleanPlainText(item.title, 200) || query;

    results.push({
      imageUrl: item.url,
      sourceUrl: item.foreign_landing_url,
      provider: "openverse",
      photographer,
      licenseName: licenseLabel,
      licenseUrl: isValidHttpUrl(item.license_url) ? item.license_url : null,
      attributionText: photographer
        ? `Photo: ${photographer} (${licenseLabel}, via Openverse)`
        : `${licenseLabel}, via Openverse`,
      altText: title.slice(0, 240),
      caption: title.slice(0, 180),
      relevanceNote: `Matched research query "${query}" via Openverse.`,
      width: item.width ?? null,
      height: item.height ?? null,
    });
  }

  return results;
}

async function searchUnsplashOptional(
  query: string
): Promise<ResearchVisualCandidate[]> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return [];

  const url = new URL("https://api.unsplash.com/search/photos");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", "3");
  url.searchParams.set("orientation", "landscape");

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
    headers: { Authorization: `Client-ID ${key}` },
  });

  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      alt_description?: string | null;
      description?: string | null;
      width?: number;
      height?: number;
      urls?: { regular?: string };
      links?: { html?: string };
      user?: { name?: string };
    }>;
  };

  const out: ResearchVisualCandidate[] = [];
  for (const item of data.results ?? []) {
    const imageUrl = item.urls?.regular;
    const sourceUrl = item.links?.html;
    if (!isValidHttpUrl(imageUrl) || !isValidHttpUrl(sourceUrl)) continue;

    const photographer = cleanPlainText(item.user?.name, 160) || null;
    const desc = cleanPlainText(item.alt_description || item.description, 220) || query;

    out.push({
      imageUrl,
      sourceUrl,
      provider: "unsplash",
      photographer,
      licenseName: "Unsplash License",
      licenseUrl: "https://unsplash.com/license",
      attributionText: photographer
        ? `Photo: ${photographer} (Unsplash)`
        : "Unsplash",
      altText: desc,
      caption: desc.slice(0, 180),
      relevanceNote: `Matched research query "${query}" via Unsplash.`,
      width: item.width ?? null,
      height: item.height ?? null,
    });
  }

  return out;
}

/**
 * Evaluate whether visual content improves a research item and retrieve
 * legitimately licensed, attributed candidates from multiple providers.
 * Returns [] if no suitable authorized visual is available.
 */
export async function evaluateAndFindResearchVisuals(input: {
  title: string;
  category?: string | null;
  content?: string | null;
  maxVisuals?: number;
}): Promise<{
  evaluated: boolean;
  queries: string[];
  visuals: ResearchVisualCandidate[];
}> {
  const maxVisuals = Math.min(6, Math.max(1, input.maxVisuals ?? 3));
  const { shouldIncludeVisuals, queries } = buildVisualQueries(input);

  if (!shouldIncludeVisuals || queries.length === 0) {
    return { evaluated: false, queries: [], visuals: [] };
  }

  const primaryQuery = queries[0];

  const settled = await Promise.allSettled([
    searchWikimediaCommons(primaryQuery),
    searchOpenverse(primaryQuery),
    searchUnsplashOptional(primaryQuery),
  ]);

  const combined: ResearchVisualCandidate[] = [];
  for (const result of settled) {
    if (result.status === "fulfilled") {
      combined.push(...result.value);
    }
  }

  // Deduplicate by image URL while keeping multi-provider diversity first.
  const seenUrls = new Set<string>();
  const unique: ResearchVisualCandidate[] = [];

  for (const item of combined) {
    if (seenUrls.has(item.imageUrl)) continue;
    seenUrls.add(item.imageUrl);
    unique.push(item);
    if (unique.length >= maxVisuals) break;
  }

  return {
    evaluated: true,
    queries,
    visuals: unique,
  };
}
