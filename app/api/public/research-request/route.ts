import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_SECTORS = new Set([
  "tourism",
  "hospitality",
  "aviation",
  "investment",
  "dissertation",
  "other",
]);
const MAX_BODY_BYTES = 16 * 1024;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Request body is too large." },
      { status: 413 }
    );
  }

  let body: Record<string, unknown>;

  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error("Request body is missing.");

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();
        return NextResponse.json(
          { error: "Request body is too large." },
          { status: 413 }
        );
      }
      chunks.push(value);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Request body must be a JSON object.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const fullName = clean(body.fullName, 160);
  const email = clean(body.email, 200);
  const organisation = clean(body.organisation, 200) || null;
  const rawSector = clean(body.sector, 40) || "tourism";
  const sector = ALLOWED_SECTORS.has(rawSector) ? rawSector : "other";
  const topicTitle = clean(body.topicTitle, 240);
  const brief = clean(body.brief, 4000);
  const targetTimeline = clean(body.targetTimeline, 120) || null;

  if (fullName.length < 2) {
    return NextResponse.json(
      { error: "Please enter your full name." },
      { status: 400 }
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  if (topicTitle.length < 5) {
    return NextResponse.json(
      { error: "Please provide a clear research topic or title." },
      { status: 400 }
    );
  }

  if (brief.length < 20) {
    return NextResponse.json(
      { error: "Please describe your research brief (at least 20 characters)." },
      { status: 400 }
    );
  }

  const supabase = await createClient();

  const { error } = await supabase.from("research_requests").insert({
    full_name: fullName,
    email,
    organisation,
    sector,
    topic_title: topicTitle,
    brief,
    target_timeline: targetTimeline,
    status: "new",
  });

  if (error) {
    // Table not migrated yet — return honest 503 instead of faking success.
    if (
      error.code === "42P01" ||
      /schema cache|does not exist/i.test(error.message)
    ) {
      return NextResponse.json(
        {
          error:
            "The research_requests table has not been migrated in Supabase yet. Run supabase/migrations/20261226_research_requests.sql in your Supabase SQL Editor to enable live submissions.",
        },
        { status: 503 }
      );
    }

    console.error("[PUBLIC RESEARCH REQUEST]", error.message);
    return NextResponse.json(
      { error: "Could not save your request. Please try again later." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    message:
      "Your research request has been recorded for human review by the research desk.",
  });
}
