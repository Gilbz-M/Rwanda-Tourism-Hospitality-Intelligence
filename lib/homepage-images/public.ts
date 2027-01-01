import "server-only";

import { createClient } from "@/lib/supabase/server";

export const HOMEPAGE_SECTORS = [
  "tourism",
  "hospitality",
  "aviation",
] as const;

export type HomepageSector = (typeof HOMEPAGE_SECTORS)[number];

export type PublicHomepageImage = {
  id: string;
  sector: HomepageSector;
  alt_text: string;
  caption: string | null;
};

function isHomepageSector(value: unknown): value is HomepageSector {
  return value === "tourism" || value === "hospitality" || value === "aviation";
}

export async function getPublicHomepageImages(): Promise<
  Record<HomepageSector, PublicHomepageImage[]>
> {
  const grouped: Record<HomepageSector, PublicHomepageImage[]> = {
    tourism: [],
    hospitality: [],
    aviation: [],
  };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("homepage_images")
    .select("id,sector,alt_text,caption,description")
    .eq("classification_status", "classified")
    .eq("is_enabled", true)
    .or("description.is.null,description.neq.homepage-placement:hero")
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[HOMEPAGE IMAGES] Public image records could not be loaded.", {
      code: error.code,
    });
    return grouped;
  }

  for (const row of data ?? []) {
    if (!isHomepageSector(row.sector)) continue;
    grouped[row.sector].push({
      id: row.id,
      sector: row.sector,
      alt_text: row.alt_text,
      caption: row.caption,
    });
  }

  return grouped;
}


export async function getPublicHomepageHeroImages(): Promise<PublicHomepageImage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("homepage_images")
    .select("id,sector,alt_text,caption,description")
    .eq("classification_status", "classified")
    .eq("is_enabled", true)
    .or("description.is.null,description.neq.homepage-placement:categories")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[HOMEPAGE IMAGES] Hero images could not be loaded.", { code: error.code });
    return [];
  }

  return (data ?? [])
    .filter((row) => isHomepageSector(row.sector))
    .map((row) => ({
      id: row.id,
      sector: row.sector as HomepageSector,
      alt_text: row.alt_text || "Rwanda tourism and hospitality",
      caption: row.caption,
    }));
}
