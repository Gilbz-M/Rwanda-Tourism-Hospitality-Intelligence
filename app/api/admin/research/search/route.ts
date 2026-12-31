import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readJsonBody } from "@/lib/http/read-json-body";
import { isTrustedMutationOrigin } from "@/lib/http/same-origin";
import {
  normaliseSourceUrl,
  searchTavily,
} from "@/lib/research/tavily";

export async function POST(request: Request) {
  try {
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

    const { data: profile, error: profileError } =
      await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

    if (profileError) {
      console.error(
        "[RESEARCH] Profile check failed:",
        profileError
      );

      return NextResponse.json(
        {
          error:
            "Could not verify administrator permissions.",
        },
        { status: 500 }
      );
    }

    if (profile?.role !== "admin") {
      return NextResponse.json(
        { error: "Administrator access required." },
        { status: 403 }
      );
    }

    const parsed = await readJsonBody(request, 16 * 1024);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.message },
        { status: parsed.status }
      );
    }

    if (!isTrustedMutationOrigin(request)) {
      return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
    }
    if (
      typeof parsed.value !== "object" ||
      parsed.value === null ||
      Array.isArray(parsed.value)
    ) {
      return NextResponse.json({ error: "Request body must be a JSON object." }, { status: 400 });
    }
    const body = parsed.value as { query?: unknown };

    const query =
      typeof body.query === "string"
        ? body.query.trim()
        : "";

    if (!query || query.length > 1200) {
      return NextResponse.json(
        {
          error:
            "Enter a search query of up to 1200 characters.",
        },
        { status: 400 }
      );
    }

    const { results, creditsUsed } = await searchTavily(query, {
      prioritizePrimary: true,
    });

    if (results.length === 0) {
      return NextResponse.json({
        success: true,
        message:
          "No sufficiently readable research sources were found.",
        retrieved: 0,
        saved: 0,
        duplicatesSkipped: 0,
        creditsUsed,
        sources: [],
      });
    }

    const admin = createAdminClient();

    const lookupUrls = [
      ...new Set(
        results.flatMap((item) => {
          const normalised = normaliseSourceUrl(item.url);
          return normalised
            ? [item.url, normalised, `${normalised}/`]
            : [item.url];
        })
      ),
    ];

    const { data: existing, error: existingError } =
      await admin
        .from("research_sources")
        .select("source_url")
        .in("source_url", lookupUrls);

    if (existingError) {
      throw new Error(
        `Research library lookup failed: ${existingError.message}`
      );
    }

    const existingUrls = new Set(
      (existing ?? []).map(
        (item) => normaliseSourceUrl(item.source_url) ?? item.source_url
      )
    );

    const today = new Date().toISOString().slice(0, 10);

    const newSources = results
      .filter(
        (item) =>
          !existingUrls.has(normaliseSourceUrl(item.url) ?? item.url)
      )
      .map((item) => ({
        title: item.title,
        source_url: normaliseSourceUrl(item.url) ?? item.url,
        organisation: item.organisation,
        publication_date: item.published_date,
        access_date: today,
        source_type: "webpage",
        notes: [
          "Retrieved through Tavily research search.",
          `Search query: ${query}`,
          `Relevance score: ${item.score ?? "not supplied"}`,
          `Source quality classification: ${item.quality}`,
          "Verification status: unverified.",
          "",
          "RETRIEVED CONTENT:",
          item.content,
        ].join("\n"),
        country: null,
        language: "en",
        verification_status: "unverified",
        created_by: user.id,
      }));

    let savedCount = 0;

    if (newSources.length > 0) {
      const { data: saved, error: saveError } =
        await admin
          .from("research_sources")
          .insert(newSources)
          .select(
            "id,title,source_url,organisation,publication_date,verification_status"
          );

      if (saveError) {
        console.error("[RESEARCH] Source saving failed.");

        throw new Error(
          `Research source saving failed: ${saveError.message}`
        );
      }

      savedCount = saved?.length ?? 0;
    }

    return NextResponse.json({
      success: true,
      message: "Research search completed successfully.",
      retrieved: results.length,
      saved: savedCount,
      duplicatesSkipped: results.length - savedCount,
      creditsUsed,
      sources: results.map((item) => ({
        title: item.title,
        url: item.url,
        organisation: item.organisation,
        publicationDate: item.published_date,
        quality: item.quality,
        relevance: item.score ?? null,
        saved: !existingUrls.has(
          normaliseSourceUrl(item.url) ?? item.url
        ),
      })),
    });
  } catch (error) {
    console.error(
      "[ADMIN RESEARCH SEARCH] Unexpected failure.",
      error instanceof Error ? error.name : "UnknownError"
    );

    return NextResponse.json(
      {
        success: false,
        error: "An unexpected research search error occurred. Please retry or inspect server logs.",
      },
      { status: 500 }
    );
  }
}
