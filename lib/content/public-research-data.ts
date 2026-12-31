import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { safePublicationImageUrl } from "@/lib/content/publication-html";
import { RESEARCH_THEMES } from "@/lib/content/public-research-review.mjs";

type ReviewVisual = {
  imageUrl: string;
  altText: string;
};

export type ReviewCardMetadata = {
  visualsByPublication: Map<string, ReviewVisual>;
  themesByPublication: Map<string, string[]>;
  error: boolean;
};

export async function loadReviewCardMetadata(
  supabase: SupabaseClient,
  publicationIds: string[],
): Promise<ReviewCardMetadata> {
  const visualsByPublication = new Map<string, ReviewVisual>();
  const themesByPublication = new Map<string, string[]>();
  if (!publicationIds.length) {
    return { visualsByPublication, themesByPublication, error: false };
  }

  const [visualResult, linkResult] = await Promise.all([
    supabase
      .from("publication_visuals")
      .select("publication_id,image_url,alt_text,display_order")
      .in("publication_id", publicationIds)
      .eq("status", "approved")
      .order("display_order", { ascending: true }),
    supabase
      .from("publication_topics")
      .select("publication_id,topic_id")
      .in("publication_id", publicationIds),
  ]);
  let error = Boolean(visualResult.error || linkResult.error);

  for (const visual of visualResult.data ?? []) {
    if (
      !visualsByPublication.has(visual.publication_id) &&
      safePublicationImageUrl(visual.image_url)
    ) {
      visualsByPublication.set(visual.publication_id, {
        imageUrl: visual.image_url,
        altText: visual.alt_text,
      });
    }
  }

  const topicIds = [...new Set((linkResult.data ?? []).map((link) => link.topic_id))];
  if (!topicIds.length) {
    return { visualsByPublication, themesByPublication, error };
  }

  const { data: topics, error: topicError } = await supabase
    .from("topics")
    .select("id,name")
    .eq("is_active", true)
    .in("id", topicIds);
  error ||= Boolean(topicError);

  const allowedThemes = new Set(RESEARCH_THEMES.map((theme) => theme.label));
  const allowedTopicNames = new Map(
    (topics ?? [])
      .filter((topic) => allowedThemes.has(topic.name))
      .map((topic) => [topic.id, topic.name]),
  );

  for (const link of linkResult.data ?? []) {
    const name = allowedTopicNames.get(link.topic_id);
    if (!name) continue;

    const names = themesByPublication.get(link.publication_id) ?? [];
    if (!names.includes(name)) names.push(name);
    themesByPublication.set(link.publication_id, names);
  }

  return { visualsByPublication, themesByPublication, error };
}
