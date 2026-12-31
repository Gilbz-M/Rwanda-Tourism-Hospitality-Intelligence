import "server-only";

import Link from "next/link";
import { safePublicationImageUrl } from "@/lib/content/publication-html";
import {
  PUBLIC_RESEARCH_DESK,
  RESEARCH_SECTORS,
} from "@/lib/content/public-research-review.mjs";

export type ResearchReviewCardData = {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string | null;
  published_at: string | null;
  created_at: string;
  visual?: { imageUrl: string; altText: string } | null;
  themes?: string[];
};

function formatPublicationDate(value: string | null) {
  if (!value) return "Publication date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Publication date unavailable";
  return date.toLocaleDateString("en-RW", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function ResearchReviewCard({
  review,
}: {
  review: ResearchReviewCardData;
}) {
  const sector = RESEARCH_SECTORS.find((item) => item.value === review.category);
  const date = formatPublicationDate(review.published_at || review.created_at);

  return (
    <Link
      href={`/research/${review.slug}`}
      className="group flex h-full flex-col overflow-hidden border border-[#e5e2d8] bg-white transition hover:-translate-y-0.5 hover:border-[#b89a5b] hover:shadow-lg"
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-[#e8e5da]">
        {review.visual && safePublicationImageUrl(review.visual.imageUrl) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={review.visual.imageUrl}
            alt={review.visual.altText}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-end bg-[linear-gradient(145deg,#d9d5c7,#a8b7a9_55%,#315744)] p-5">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white">
              Research Review
            </span>
          </div>
        )}
      </div>

      <article className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#9a7b3e]">
          <span>{sector?.label ?? "Research"}</span>
          {(review.themes ?? []).map((theme) => (
            <span
              key={theme}
              className="border-l border-[#d8d2c2] pl-2 text-[#68756b]"
            >
              {theme}
            </span>
          ))}
        </div>
        <h3 className="mt-3 font-['Playfair_Display',Georgia,serif] text-xl font-medium leading-snug text-[#173d32] sm:text-2xl">
          {review.title}
        </h3>
        <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-[#5e675e]">
          {review.excerpt || "Evidence-led research from the Rwanda Tourism Intelligence Research Desk."}
        </p>
        <div className="mt-5 border-t border-[#eeece4] pt-4 text-xs text-[#68756b]">
          <p className="font-semibold text-[#33483a]">{PUBLIC_RESEARCH_DESK}</p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <time dateTime={review.published_at || review.created_at}>{date}</time>
            <span className="shrink-0 font-semibold text-[#173d32]">
              Read review <span aria-hidden="true">↗</span>
            </span>
          </div>
        </div>
      </article>
    </Link>
  );
}
