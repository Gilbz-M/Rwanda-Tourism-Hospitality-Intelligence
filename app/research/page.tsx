export const instant = false;

import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/public/site-header";
import SiteFooter from "@/components/public/site-footer";
import { parsePageNumber } from "@/lib/validation/page-number.mjs";
import { loadReviewCardMetadata } from "@/lib/content/public-research-data";
import {
  isPublicPublishedReview,
  RESEARCH_SECTORS,
  RESEARCH_THEMES,
} from "@/lib/content/public-research-review.mjs";
import ResearchReviewCard, {
  type ResearchReviewCardData,
} from "@/components/public/research-review-card";

const PAGE_SIZE = 12;

type Publication = ResearchReviewCardData & {
  status: string;
  access_level: string;
};

export default async function ResearchPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; theme?: string; q?: string; page?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const category = RESEARCH_SECTORS.some((sector) => sector.value === params.category)
    ? params.category ?? ""
    : "";
  const selectedTheme = RESEARCH_THEMES.find((theme) => theme.value === params.theme);
  const page = parsePageNumber(params.page);
  const rawQuery = typeof params.q === "string" ? params.q.slice(0, 120) : "";
  // Supabase `.or()` accepts a PostgREST filter expression. Remove filter
  // syntax from user input before interpolating it into that expression.
  const query = rawQuery
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const supabase = await createClient();
  let selectedTopicId: string | null = null;
  let topicLookupFailed = false;
  if (selectedTheme) {
    const { data: topic, error: topicError } = await supabase
      .from("topics")
      .select("id")
      .eq("name", selectedTheme.label)
      .eq("is_active", true)
      .maybeSingle();
    topicLookupFailed = Boolean(topicError);
    selectedTopicId = topic?.id ?? null;
  }

  let publications: Publication[] = [];
  let count = 0;
  let listingError = topicLookupFailed;

  if (!topicLookupFailed && (!selectedTheme || selectedTopicId)) {
    if (selectedTopicId) {
      let dbQuery = supabase
        .from("publications")
        .select("id,title,slug,category,excerpt,published_at,created_at,status,access_level,publication_topics!inner(topic_id)", { count: "exact" })
        .eq("status", "published")
        .eq("access_level", "public")
        .eq("publication_topics.topic_id", selectedTopicId);
      if (category) dbQuery = dbQuery.eq("category", category);
      if (query) {
        dbQuery = dbQuery.or(`title.ilike.%${query}%,excerpt.ilike.%${query}%`);
      }
      const { data, error, count: resultCount } = await dbQuery
        .order("published_at", { ascending: false, nullsFirst: false })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      listingError = Boolean(error);
      publications = ((data ?? []) as Publication[])
        .filter(isPublicPublishedReview);
      count = resultCount ?? 0;
    } else {
      let dbQuery = supabase
        .from("publications")
        .select("id,title,slug,category,excerpt,published_at,created_at,status,access_level", { count: "exact" })
        .eq("status", "published")
        .eq("access_level", "public");
      if (category) dbQuery = dbQuery.eq("category", category);
      if (query) {
        dbQuery = dbQuery.or(`title.ilike.%${query}%,excerpt.ilike.%${query}%`);
      }
      const { data, error, count: resultCount } = await dbQuery
        .order("published_at", { ascending: false, nullsFirst: false })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      listingError = Boolean(error);
      publications = ((data ?? []) as Publication[])
        .filter(isPublicPublishedReview);
      count = resultCount ?? 0;
    }
  }

  const metadata = await loadReviewCardMetadata(
    supabase,
    publications.map((publication) => publication.id),
  );

  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#252b27]">
      <SiteHeader />

      <section className="bg-[#173d32] px-[7%] py-16 text-white">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          HUMAN-REVIEWED · OFFICIALLY PUBLISHED
        </div>
        <h1 className="mt-4 font-['Playfair_Display',Georgia,serif] text-4xl font-medium sm:text-5xl">
          Research <em className="text-[#b89a5b]">Reviews</em>
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#d5ddd7]">
          Completed institutional research on tourism and hospitality in Rwanda
          and the region. Reviews appear here only after human editorial review
          and official publication.
        </p>
      </section>

      <section className="px-[7%] py-12">
        <form
          method="GET"
          className="mb-10 grid grid-cols-1 gap-3 border-b border-[#e5e2d8] pb-6 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_190px_250px_auto_auto]"
        >
          <input
            type="text"
            name="q"
            defaultValue={query}
            maxLength={120}
            placeholder="Search published reviews..."
            aria-label="Search published reviews"
            className="min-w-[220px] flex-1 border border-[#c8c4b7] bg-white px-4 py-2.5 text-sm text-[#252b27]"
          />
          <select
            name="category"
            defaultValue={category}
            aria-label="Filter by sector"
            className="border border-[#c8c4b7] bg-white px-4 py-2.5 text-sm text-[#252b27]"
          >
            <option value="">All sectors</option>
            {RESEARCH_SECTORS.map((sector) => (
              <option key={sector.value} value={sector.value}>{sector.label}</option>
            ))}
          </select>
          <select
            name="theme"
            defaultValue={selectedTheme?.value ?? ""}
            aria-label="Filter by research theme"
            className="border border-[#c8c4b7] bg-white px-4 py-2.5 text-sm text-[#252b27]"
          >
            <option value="">All research themes</option>
            {RESEARCH_THEMES.map((theme) => (
              <option key={theme.value} value={theme.value}>{theme.label}</option>
            ))}
          </select>
          <button
            type="submit"
            className="bg-[#173d32] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#102d25]"
          >
            Search reviews
          </button>
          {(category || selectedTheme || query) && (
            <Link
              href="/research"
              className="flex items-center justify-center border border-[#c8c4b7] px-4 py-2.5 text-sm font-medium text-[#173d32] hover:bg-[#eeece4]"
            >
              Reset
            </Link>
          )}
        </form>

        {listingError ? (
          <div className="border border-[#e5e2d8] bg-white p-8 text-sm text-[#515950]">
            Published research reviews could not be loaded. No unpublished or
            restricted material is shown. Please try again later.
          </div>
        ) : publications.length === 0 ? (
          <div className="border border-[#e5e2d8] bg-white p-10 text-center">
            <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
              No published reviews match these filters
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#777d75]">
              Research reviews are listed only after human editorial review
              and official publication. Try another sector or theme.
            </p>
          </div>
        ) : (
          <>
            {metadata.error && (
              <p role="status" className="mb-5 text-xs text-amber-800">
                Some approved review images or public theme labels could not be loaded.
              </p>
            )}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {publications.map((publication) => (
                <ResearchReviewCard
                  key={publication.id}
                  review={{
                    ...publication,
                    visual: metadata.visualsByPublication.get(publication.id) ?? null,
                    themes: metadata.themesByPublication.get(publication.id) ?? [],
                  }}
                />
              ))}
            </div>
          </>
        )}
        {!listingError && count > PAGE_SIZE && (
          <nav aria-label="Research pages" className="mt-8 flex items-center justify-center gap-4">
            {page > 1 && (
              <Link
                href={{ pathname: "/research", query: { ...(query ? { q: query } : {}), ...(category ? { category } : {}), ...(selectedTheme ? { theme: selectedTheme.value } : {}), page: String(page - 1) } }}
                className="border border-[#c8c4b7] bg-white px-4 py-2 text-sm font-semibold text-[#173d32]"
              >
                Previous
              </Link>
            )}
            <span className="text-sm text-[#777d75]">Page {page} of {Math.ceil(count / PAGE_SIZE)}</span>
            {page * PAGE_SIZE < (count ?? 0) && (
              <Link
                href={{ pathname: "/research", query: { ...(query ? { q: query } : {}), ...(category ? { category } : {}), ...(selectedTheme ? { theme: selectedTheme.value } : {}), page: String(page + 1) } }}
                className="border border-[#c8c4b7] bg-white px-4 py-2 text-sm font-semibold text-[#173d32]"
              >
                Next
              </Link>
            )}
          </nav>
        )}
      </section>

      <SiteFooter />
    </main>
  );
}
