import "server-only";

import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadReviewCardMetadata } from "@/lib/content/public-research-data";
import { isPublicPublishedReview } from "@/lib/content/public-research-review.mjs";
import ResearchReviewCard, {
  type ResearchReviewCardData,
} from "@/components/public/research-review-card";

type PublicationRow = ResearchReviewCardData & {
  status: string;
  access_level: string;
};

export default async function ResearchReviewsSpotlight() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("publications")
    .select("id,title,slug,category,excerpt,published_at,created_at,status,access_level")
    .eq("status", "published")
    .eq("access_level", "public")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(3);

  const reviews = ((data ?? []) as PublicationRow[])
    .filter(isPublicPublishedReview);

  if (error) {
    return (
      <section className="bg-white px-[7%] py-16 sm:py-20" aria-labelledby="latest-reviews-title">
        <div className="mx-auto max-w-7xl">
          <div className="eyebrow dark-eyebrow">
            <span className="eyebrow-line" />
            PUBLISHED RESEARCH
          </div>
          <h2
            id="latest-reviews-title"
            className="mt-4 font-['Playfair_Display',Georgia,serif] text-3xl font-medium text-[#173d32] sm:text-4xl"
          >
            Latest Research Reviews
          </h2>
          <p role="status" className="mt-5 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            Published research reviews could not be loaded. Unpublished and
            restricted content is not displayed.
          </p>
        </div>
      </section>
    );
  }

  const metadata = await loadReviewCardMetadata(
    supabase,
    reviews.map((review) => review.id),
  );

  return (
    <section className="bg-white px-[7%] py-16 sm:py-20" aria-labelledby="latest-reviews-title">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="eyebrow dark-eyebrow">
              <span className="eyebrow-line" />
              PUBLISHED RESEARCH
            </div>
            <h2
              id="latest-reviews-title"
              className="mt-4 font-['Playfair_Display',Georgia,serif] text-3xl font-medium text-[#173d32] sm:text-4xl"
            >
              Latest Research Reviews
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#68756b]">
              Completed institutional research, published after human editorial
              review.
            </p>
          </div>
          <Link
            href="/research"
            className="text-sm font-semibold text-[#173d32] underline decoration-[#b89a5b] underline-offset-4 hover:text-[#9a7b3e]"
          >
            Browse all reviews <span aria-hidden="true">↗</span>
          </Link>
        </div>

        {metadata.error && (
          <p role="status" className="mt-5 text-xs text-amber-800">
            Some approved review images or public theme labels could not be loaded.
          </p>
        )}

        {reviews.length ? (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {reviews.map((review) => (
              <ResearchReviewCard
                key={review.id}
                review={{
                  ...review,
                  visual: metadata.visualsByPublication.get(review.id) ?? null,
                  themes: metadata.themesByPublication.get(review.id) ?? [],
                }}
              />
            ))}
          </div>
        ) : (
          <div className="mt-8 border border-[#e5e2d8] bg-[#f7f5ef] p-7">
            <p className="font-['Playfair_Display',Georgia,serif] text-xl text-[#173d32]">
              No published reviews are available yet.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[#68756b]">
              Research appears here only after it has completed human editorial
              review and has been officially published.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
