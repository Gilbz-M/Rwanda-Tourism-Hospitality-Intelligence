export const instant = false;

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/public/site-header";
import SiteFooter from "@/components/public/site-footer";
import {
  normalizePublicationContent,
  safePublicationImageUrl,
  safePublicationUrl,
} from "@/lib/content/publication-html";
import {
  isPublicPublishedReview,
  PUBLIC_RESEARCH_DESK,
  RESEARCH_SECTORS,
} from "@/lib/content/public-research-review.mjs";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("publications")
    .select("title,excerpt,seo_title,seo_description,status,access_level")
    .eq("slug", slug)
    .eq("status", "published")
    .eq("access_level", "public")
    .maybeSingle();

  if (!data || !isPublicPublishedReview(data)) {
    return { title: "Research review unavailable" };
  }
  const title = data.seo_title || data.title;
  const description = data.seo_description || data.excerpt ||
    "Evidence-led tourism and hospitality research from Rwanda.";
  return {
    title,
    description,
    openGraph: { title, description, type: "article" },
  };
}

export default async function ResearchDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const supabase = await createClient();

  const { data: publication, error: publicationError } = await supabase
    .from("publications")
    .select("id,title,slug,category,excerpt,content,published_at,created_at,status,access_level")
    .eq("slug", slug)
    .eq("status", "published")
    .eq("access_level", "public")
    .maybeSingle();

  if (publicationError) {
    return (
      <main className="min-h-screen bg-[#f7f5ef] text-[#252b27]">
        <SiteHeader />
        <section className="mx-auto max-w-3xl px-6 py-16">
          <h1 className="font-['Playfair_Display',Georgia,serif] text-3xl text-[#173d32]">
            Publication unavailable
          </h1>
          <p role="status" className="mt-3 text-sm text-[#515950]">
            We could not load this publication right now. Please try again later.
          </p>
          <Link href="/research" className="mt-5 inline-block font-semibold text-[#173d32] underline">
            Browse published research
          </Link>
        </section>
        <SiteFooter />
      </main>
    );
  }

  if (!publication || !isPublicPublishedReview(publication)) {
    notFound();
  }

  const [{ data: links, error: linksError }, { data: visuals, error: visualsError }] = await Promise.all([
    supabase
      .from("publication_sources")
      .select("source_id")
      .eq("publication_id", publication.id),
    supabase
      .from("publication_visuals")
      .select("id,image_url,source_url,photographer,license_name,license_url,attribution_text,alt_text,caption,display_order")
      .eq("publication_id", publication.id)
      .eq("status", "approved")
      .order("display_order", { ascending: true }),
  ]);

  const sourceIds = (links ?? []).map((item) => item.source_id);

  let verifiedSources: Array<{
    id: string;
    title: string;
    organisation: string | null;
    source_url: string | null;
    publication_date: string | null;
  }> = [];
  let sourceReadError = false;

  if (sourceIds.length > 0 && !linksError) {
    const { data: sources, error: sourcesError } = await supabase
      .from("research_sources")
      .select("id,title,organisation,source_url,publication_date")
      .in("id", sourceIds)
      .eq("verification_status", "verified");

    sourceReadError = Boolean(sourcesError);
    verifiedSources = sources ?? [];
  }

  const pubDate = publication.published_at || publication.created_at;
  const sector = RESEARCH_SECTORS.find((item) => item.value === publication.category);

  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#252b27]">
      <SiteHeader />

      <article className="mx-auto max-w-4xl px-6 py-14">
        <Link
          href="/research"
          className="text-xs font-semibold uppercase tracking-[0.18em] text-[#173d32] hover:text-[#b89a5b]"
        >
          ← Back to research
        </Link>

        <div className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-[#9a7b3e]">
          {sector?.label ?? "Research"} · Published{" "}
          {new Date(pubDate).toLocaleDateString()}
        </div>
        <p className="mt-2 text-sm text-[#68756b]">
          Research team: {PUBLIC_RESEARCH_DESK}
        </p>

        <h1 className="mt-4 font-['Playfair_Display',Georgia,serif] text-4xl font-medium leading-tight text-[#173d32] sm:text-5xl">
          {publication.title}
        </h1>

        {publication.excerpt && (
          <p className="mt-5 border-l-2 border-[#b89a5b] pl-5 text-lg leading-relaxed text-[#515950]">
            {publication.excerpt}
          </p>
        )}

        <div className="publication-content mt-10 border-t border-[#e5e2d8] pt-10 text-base leading-[1.9] text-[#252b27]">
          <div dangerouslySetInnerHTML={{ __html: normalizePublicationContent(publication.content) }} />
        </div>

        {visualsError ? (
          <p role="status" className="mt-6 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            Approved publication visuals could not be loaded.
          </p>
        ) : (visuals ?? []).map((visual) => (
          safePublicationImageUrl(visual.image_url) && (
            <figure key={visual.id} className="my-8 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={visual.image_url} alt={visual.alt_text} className="mx-auto h-auto max-w-full rounded-md" />
              {(visual.caption || visual.attribution_text || visual.license_name) && (
                <figcaption className="mt-2 text-xs leading-relaxed text-[#68756b]">
                  {visual.caption && <span>{visual.caption}</span>}
                  {visual.attribution_text && <span>{visual.caption ? " · " : ""}{visual.attribution_text}</span>}
                  {visual.license_name && <span>{visual.caption || visual.attribution_text ? " · " : ""}{visual.license_url ? <a href={visual.license_url} target="_blank" rel="noopener noreferrer">{visual.license_name}</a> : visual.license_name}</span>}
                  {visual.source_url && safePublicationUrl(visual.source_url) && (
                    <span> · <a href={visual.source_url} target="_blank" rel="noopener noreferrer">Original source</a></span>
                  )}
                </figcaption>
              )}
            </figure>
          )
        ))}

        {(linksError || sourceReadError) ? (
          <p role="status" className="mt-10 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            Evidence citations could not be loaded. Their absence here must not
            be interpreted as evidence that no source links exist.
          </p>
        ) : verifiedSources.length > 0 ? (
          <section className="mt-12 border border-[#e5e2d8] bg-white p-6">
            <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
              Verified Evidence Sources
            </h2>
            <ul className="mt-4 space-y-3 text-sm">
              {verifiedSources.map((source) => (
                <li
                  key={source.id}
                  className="border-b border-[#eeece4] pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="font-semibold text-[#173d32]">
                    {source.title}
                  </div>
                  <div className="mt-0.5 text-xs text-[#777d75]">
                    {source.organisation || "Organisation not specified"}
                    {source.publication_date
                      ? ` · ${source.publication_date}`
                      : ""}
                  </div>
                  {source.source_url && (
                    <a
                      href={source.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-xs font-semibold text-[#173d32] underline"
                    >
                      Open source ↗
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="mt-10 border border-[#e5e2d8] bg-white p-4 text-sm text-[#515950]">
            No verified evidence sources are currently linked to this publication.
          </p>
        )}
      </article>

      <SiteFooter />
    </main>
  );
}
