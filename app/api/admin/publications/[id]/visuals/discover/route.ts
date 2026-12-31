import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { evaluateAndFindResearchVisuals } from "@/lib/research/images";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || profile?.role !== "admin") {
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  const { data: publication, error: pubError } = await supabase
    .from("publications")
    .select("id,title,category,content,status")
    .eq("id", id)
    .maybeSingle();

  if (pubError || !publication) {
    return NextResponse.json(
      { error: "Publication not found." },
      { status: 404 }
    );
  }

  if (publication.status === "published" || publication.status === "archived") {
    return NextResponse.json(
      { error: "Published or archived publications cannot be modified." },
      { status: 400 }
    );
  }

  const evaluation = await evaluateAndFindResearchVisuals({
    title: publication.title,
    category: publication.category,
    content: publication.content,
    maxVisuals: 4,
  });

  if (evaluation.visuals.length === 0) {
    return NextResponse.json({
      success: true,
      savedCount: 0,
      candidates: [],
      message:
        "No suitably licensed, relevant photographs were found for this topic. Leaving without decorative imagery.",
    });
  }

  const { data: existingVisuals, error: existingError } = await supabase
    .from("publication_visuals")
    .select("image_url,display_order")
    .eq("publication_id", publication.id);

  if (existingError) {
    if (
      existingError.code === "42P01" ||
      /schema cache|does not exist/i.test(existingError.message)
    ) {
      return NextResponse.json({
        success: true,
        savedCount: 0,
        migrationRequired: true,
        candidates: evaluation.visuals,
        message:
          "Candidates discovered, but publication_visuals table is not migrated yet. Apply supabase/migrations/20261229_publication_visuals.sql first.",
      });
    }

    return NextResponse.json(
      { error: `Could not inspect existing visuals: ${existingError.message}` },
      { status: 500 }
    );
  }

  const existingUrls = new Set((existingVisuals ?? []).map((v) => v.image_url));
  const maxOrder = (existingVisuals ?? []).reduce(
    (max, v) => Math.max(max, v.display_order ?? 0),
    -1
  );

  const newRows = evaluation.visuals
    .filter((item) => !existingUrls.has(item.imageUrl))
    .map((item, idx) => ({
      publication_id: publication.id,
      image_url: item.imageUrl,
      source_url: item.sourceUrl,
      provider: item.provider,
      photographer: item.photographer,
      license_name: item.licenseName,
      license_url: item.licenseUrl,
      attribution_text: item.attributionText,
      alt_text: item.altText,
      caption: item.caption,
      relevance_note: item.relevanceNote,
      display_order: maxOrder + 1 + idx,
      status: "draft",
      created_by: user.id,
    }));

  if (newRows.length > 0) {
    const { error: insertError } = await supabase
      .from("publication_visuals")
      .insert(newRows);

    if (insertError) {
      return NextResponse.json(
        { error: `Could not save discovered visuals: ${insertError.message}` },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({
    success: true,
    savedCount: newRows.length,
    candidates: evaluation.visuals,
    message:
      newRows.length > 0
        ? `Added ${newRows.length} draft visual(s) for editorial review.`
        : "All discovered relevant visuals are already attached.",
  });
}
