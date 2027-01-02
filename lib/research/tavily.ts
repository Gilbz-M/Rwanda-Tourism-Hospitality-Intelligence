import "server-only";

export type SourceQuality =
  | "primary_official"
  | "reputable_secondary"
  | "other";

export type TavilySource = {
  title: string;
  url: string;
  content: string;
  raw_content?: string | null;
  published_date?: string | null;
  score?: number;
  organisation: string | null;
  quality: SourceQuality;
};

type TavilyResponse = {
  results?: Array<{
    title?: string;
    url?: string;
    content?: string;
    raw_content?: string | null;
    published_date?: string | null;
    score?: number;
  }>;
  usage?: {
    credits?: number;
  };
};

const MAX_CONTENT_LENGTH = 12000;
const MAX_TAVILY_QUERY_LENGTH = 380;
const MIN_PUBLICATION_YEAR = 1990;

const TRACKING_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "igshid",
]);

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const BLOCKED_DOMAINS = [
  "instagram.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "tiktok.com",
  "pinterest.com",
  "reddit.com",
  "threads.net",
  "linkedin.com",
  "youtube.com",
  "youtu.be",
  "quora.com",
];

const PRIMARY_DOMAINS = [
  "rdb.rw",
  "statistics.gov.rw",
  "gov.rw",
  "bnr.rw",
  "mininfra.gov.rw",
  "tourismregulation.rw",
  "rura.rw",
  "rwandair.com",
  "rwandaairports.com",
  "minicom.gov.rw",
  "minecofin.gov.rw",
  "worldbank.org",
  "data.worldbank.org",
  "unwto.org",
  "unesco.org",
  "afdb.org",
  "eac.int",
  "au.int",
  "imf.org",
  "unctad.org",
  "icao.int",
  "iata.org",
  "oecd.org",
];

const SECONDARY_DOMAINS = [
  "newtimes.co.rw",
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "theguardian.com",
  "africanews.com",
  "medafricatimes.com",
  "wttc.org",
];

function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isBlockedDomain(host: string): boolean {
  return BLOCKED_DOMAINS.some((domain) =>
    matchesDomain(host, domain)
  );
}

export function normaliseSourceUrl(rawUrl: string): string | null {
  let url: URL;

  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }

  url.hash = "";

  for (const key of [...url.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lower)) {
      url.searchParams.delete(key);
    }
  }

  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }

  return url.toString();
}

export function classifySource(url: string): SourceQuality {
  const host = getDomain(url);

  if (
    PRIMARY_DOMAINS.some((domain) => matchesDomain(host, domain))
  ) {
    return "primary_official";
  }

  if (
    SECONDARY_DOMAINS.some((domain) => matchesDomain(host, domain))
  ) {
    return "reputable_secondary";
  }

  return "other";
}

export function inferOrganisation(
  url: string,
  title = ""
): string | null {
  const host = getDomain(url);

  const known: Record<string, string> = {
    "rdb.rw": "Rwanda Development Board",
    "statistics.gov.rw": "National Institute of Statistics of Rwanda",
    "mininfra.gov.rw": "Ministry of Infrastructure (Rwanda)",
    "bnr.rw": "National Bank of Rwanda",
    "tourismregulation.rw": "Rwanda Tourism Regulation",
    "rura.rw": "Rwanda Utilities Regulatory Authority",
    "rwandair.com": "RwandAir",
    "rwandaairports.com": "Rwanda Airports Company",
    "minicom.gov.rw": "Ministry of Trade and Industry (Rwanda)",
    "minecofin.gov.rw": "Ministry of Finance and Economic Planning (Rwanda)",
    "gov.rw": "Government of Rwanda",
    "data.worldbank.org": "World Bank",
    "worldbank.org": "World Bank",
    "unwto.org": "UN Tourism",
    "unesco.org": "UNESCO",
    "afdb.org": "African Development Bank",
    "eac.int": "East African Community",
    "au.int": "African Union",
    "imf.org": "International Monetary Fund",
    "unctad.org": "UN Trade and Development",
    "icao.int": "International Civil Aviation Organization",
    "iata.org": "International Air Transport Association",
    "oecd.org": "OECD",
    "wttc.org": "World Travel & Tourism Council",
    "newtimes.co.rw": "The New Times",
    "reuters.com": "Reuters",
    "apnews.com": "Associated Press",
    "bbc.com": "BBC",
    "theguardian.com": "The Guardian",
    "africanews.com": "Africanews",
    "medafricatimes.com": "Medafrica Times",
  };

  // Match the most specific domain first (e.g. statistics.gov.rw before gov.rw).
  const sortedEntries = Object.entries(known).sort(
    ([domainA], [domainB]) => domainB.length - domainA.length
  );

  for (const [domain, organisation] of sortedEntries) {
    if (matchesDomain(host, domain)) {
      return organisation;
    }
  }

  const titleMatch = title.match(
    /\b(Rwanda Development Board|National Institute of Statistics of Rwanda|National Bank of Rwanda|Ministry of Infrastructure|World Bank|UNESCO|UN Tourism|African Development Bank|East African Community|African Union|International Monetary Fund|World Travel & Tourism Council|UNCTAD|OECD|ICAO|IATA|WTTC|AfDB|IMF|EAC)\b/i
  );

  return titleMatch ? titleMatch[0] : null;
}

function cleanLine(line: string): string {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/^\s*[-*+]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanSourceContent(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  const lines = value
    .replace(/\r/g, "")
    .split("\n");

  const cleaned: string[] = [];
  const seen = new Set<string>();

  let started = false;

  for (const original of lines) {
    const line = original.trim();

    if (!line) {
      continue;
    }

    // Skip website navigation before the article begins.
    if (
      !started &&
      /^#{1,3}\s+/.test(line)
    ) {
      started = true;
    }

    if (
      !started &&
      (
        /^\[[^\]]+\]\([^)]*\)$/.test(line) ||
        /^!\[/.test(line) ||
        /^[-*+]\s+\[/.test(line)
      )
    ) {
      continue;
    }

    const text = cleanLine(line);

    if (!text || text.length < 3) {
      continue;
    }

    if (
      /^(home|about us|careers|media|contact us|sign up|sign in|log in|login|logout|log out|register|menu|navigation|search|skip to (?:main )?content|skip navigation|share this|subscribe|newsletter|follow us|read more|back to top)$/i.test(
        text
      )
    ) {
      continue;
    }

    if (
      /^(twitter|facebook|instagram|youtube|linkedin|tiktok|pinterest|reddit|threads|whatsapp)$/i.test(
        text
      )
    ) {
      continue;
    }

    if (
      /cookie policy|privacy policy|terms of use|terms and conditions|accept cookies|manage cookies|all rights reserved|please log in to continue|sign in to read|create an account to continue|subscribe to our newsletter|follow us on/i.test(
        text
      ) &&
      text.length < 500
    ) {
      continue;
    }

    // Remove repeated navigation and duplicate paragraphs.
    const key = text.toLowerCase();

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    cleaned.push(text);

    if (cleaned.join("\n").length >= MAX_CONTENT_LENGTH) {
      break;
    }
  }

  return cleaned.join("\n").slice(0, MAX_CONTENT_LENGTH);
}

export function extractPublicationDate(
  suppliedDate: unknown,
  content: string,
  title = ""
): string | null {
  const maxYear = new Date().getUTCFullYear() + 1;

  function formatUtcDate(
    year: number,
    monthIndex: number,
    day: number
  ): string | null {
    if (
      year < MIN_PUBLICATION_YEAR ||
      year > maxYear ||
      monthIndex < 0 ||
      monthIndex > 11 ||
      day < 1 ||
      day > 31
    ) {
      return null;
    }

    const utc = new Date(Date.UTC(year, monthIndex, day));

    if (
      Number.isNaN(utc.getTime()) ||
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== monthIndex ||
      utc.getUTCDate() !== day
    ) {
      return null;
    }

    return utc.toISOString().slice(0, 10);
  }

  function parseDate(value: string): string | null {
    const trimmed = value.trim();

    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      return formatUtcDate(
        Number(isoMatch[1]),
        Number(isoMatch[2]) - 1,
        Number(isoMatch[3])
      );
    }

    const monthDayYear = trimmed.match(
      /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/
    );
    if (monthDayYear) {
      const monthIndex = MONTH_INDEX[monthDayYear[1].toLowerCase()];
      if (monthIndex !== undefined) {
        return formatUtcDate(
          Number(monthDayYear[3]),
          monthIndex,
          Number(monthDayYear[2])
        );
      }
    }

    const dayMonthYear = trimmed.match(
      /^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/
    );
    if (dayMonthYear) {
      const monthIndex = MONTH_INDEX[dayMonthYear[2].toLowerCase()];
      if (monthIndex !== undefined) {
        return formatUtcDate(
          Number(dayMonthYear[3]),
          monthIndex,
          Number(dayMonthYear[1])
        );
      }
    }

    const parsed = new Date(trimmed);

    if (Number.isNaN(parsed.getTime())) {
      return null;
    }

    return formatUtcDate(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate()
    );
  }

  if (
    typeof suppliedDate === "string" &&
    suppliedDate.trim()
  ) {
    const parsed = parseDate(suppliedDate);

    if (parsed) {
      return parsed;
    }
  }

  const text = `${title}\n${content}`;
  const monthNames =
    "(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\.?";

  const explicitPatterns = [
    /(?:published|released|issued|posted)(?:\s+on)?[:\s]+(\d{4}-\d{2}-\d{2})/i,
    new RegExp(
      `(?:published|released|issued|posted)(?:\\s+on)?[:\\s]+(${monthNames}\\s+\\d{1,2},?\\s+\\d{4})`,
      "i"
    ),
    new RegExp(
      `(?:published|released|issued|posted)(?:\\s+on)?[:\\s]+(\\d{1,2}\\s+${monthNames},?\\s+\\d{4})`,
      "i"
    ),
  ];

  for (const pattern of explicitPatterns) {
    const match = text.match(pattern);

    if (match?.[1]) {
      const parsed = parseDate(match[1]);

      if (parsed) {
        return parsed;
      }
    }
  }

  return null;
}

export function prepareTavilySource(
  item: NonNullable<TavilyResponse["results"]>[number]
): TavilySource | null {
  if (
    typeof item.title !== "string" ||
    typeof item.url !== "string"
  ) {
    return null;
  }

  const normalisedUrl = normaliseSourceUrl(item.url);

  if (!normalisedUrl) {
    return null;
  }

  const host = getDomain(normalisedUrl);

  if (isBlockedDomain(host)) {
    return null;
  }

  const raw = item.raw_content || item.content || "";
  const content = cleanSourceContent(raw);

  if (content.length < 80) {
    return null;
  }

  const title = item.title.trim().slice(0, 500);

  return {
    title,
    url: normalisedUrl,
    content,
    raw_content: content,
    published_date: extractPublicationDate(
      item.published_date,
      content,
      title
    ),
    score:
      typeof item.score === "number" ? item.score : undefined,
    organisation: inferOrganisation(normalisedUrl, title),
    quality: classifySource(normalisedUrl),
  };
}

function buildResearchQuery(cleanQuery: string): string {
  const collapsed = cleanQuery.replace(/\s+/g, " ").trim();
  const base =
    collapsed.length > 280
      ? collapsed.slice(0, 280).replace(/\s+\S*$/, "")
      : collapsed;

  const lower = base.toLowerCase();
  const extras: string[] = [];

  if (!lower.includes("rwanda")) {
    extras.push("Rwanda");
  }
  if (
    !lower.includes("tourism") &&
    !lower.includes("hospitality") &&
    !lower.includes("aviation")
  ) {
    extras.push("tourism hospitality aviation");
  }
  if (
    !lower.includes("statistic") &&
    !lower.includes("report") &&
    !lower.includes("data")
  ) {
    extras.push("official statistics report");
  }

  const combined = extras.length
    ? `${base} ${extras.join(" ")}`
    : base;

  return combined.slice(0, MAX_TAVILY_QUERY_LENGTH).trim();
}

export type SearchTavilyOptions = {
  prioritizePrimary?: boolean;
};

async function callTavilyApi(
  apiKey: string,
  payload: Record<string, unknown>
): Promise<TavilyResponse> {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      api_key: apiKey,
      ...payload,
    }),
    signal: AbortSignal.timeout(30000),
    cache: "no-store",
  });

  if (!response.ok) {
    // Do not log or return an upstream body: providers can echo request details
    // or sensitive diagnostics, and callers only need the status to retry.
    console.error("[TAVILY] Search failed with HTTP status", response.status);
    throw new Error(`Tavily search failed (${response.status}).`);
  }

  return (await response.json()) as TavilyResponse;
}

function sortAndDedupeSources(items: TavilySource[]): TavilySource[] {
  const qualityRank: Record<SourceQuality, number> = {
    primary_official: 3,
    reputable_secondary: 2,
    other: 1,
  };

  const sorted = [...items].sort((a, b) => {
    const qualityDifference =
      qualityRank[b.quality] - qualityRank[a.quality];

    if (qualityDifference !== 0) {
      return qualityDifference;
    }

    return (b.score ?? 0) - (a.score ?? 0);
  });

  // Remove duplicate URLs while keeping the highest-ranked occurrence.
  const uniqueByUrl = new Map<string, TavilySource>();

  for (const item of sorted) {
    if (!uniqueByUrl.has(item.url)) {
      uniqueByUrl.set(item.url, item);
    }
  }

  return [...uniqueByUrl.values()];
}

export async function searchTavily(
  query: string,
  options: SearchTavilyOptions = {}
) {
  const apiKey = process.env.TAVILY_API_KEY;

  if (!apiKey) {
    throw new Error("TAVILY_API_KEY is not configured.");
  }

  const cleanQuery = query.trim();

  if (!cleanQuery || cleanQuery.length > 1200) {
    throw new Error(
      "Search query must contain 1–1200 characters."
    );
  }

  const researchQuery = buildResearchQuery(cleanQuery);

  const primaryData = await callTavilyApi(apiKey, {
    query: researchQuery,
    topic: "general",
    search_depth: "advanced",
    max_results: 15,
    include_raw_content: "markdown",
    include_answer: false,
    exclude_domains: BLOCKED_DOMAINS,
  });

  let creditsUsed = primaryData.usage?.credits ?? 0;
  let hasCreditUsage = typeof primaryData.usage?.credits === "number";

  const collected = (primaryData.results ?? [])
    .map(prepareTavilySource)
    .filter((item): item is TavilySource => item !== null);

  let merged = sortAndDedupeSources(collected);

  // Credit-aware follow-up: only run a targeted official-source search
  // when requested and the initial search returned fewer than 2 primary sources.
  if (options.prioritizePrimary) {
    const primaryCount = merged.filter(
      (item) => item.quality === "primary_official"
    ).length;

    if (primaryCount < 2) {
      try {
        const officialData = await callTavilyApi(apiKey, {
          query: researchQuery,
          topic: "general",
          search_depth: "advanced",
          max_results: 8,
          include_raw_content: "markdown",
          include_answer: false,
          include_domains: PRIMARY_DOMAINS,
        });

        if (typeof officialData.usage?.credits === "number") {
          creditsUsed += officialData.usage.credits;
          hasCreditUsage = true;
        }

        const officialPrepared = (officialData.results ?? [])
          .map(prepareTavilySource)
          .filter((item): item is TavilySource => item !== null);

        merged = sortAndDedupeSources([
          ...merged,
          ...officialPrepared,
        ]);
      } catch (followUpError) {
        console.warn(
          "[TAVILY] Targeted official-source follow-up failed:",
          followUpError instanceof Error
            ? followUpError.message
            : String(followUpError)
        );
      }
    }
  }

  return {
    results: merged.slice(0, 12),
    creditsUsed: hasCreditUsage ? creditsUsed : null,
  };
}
