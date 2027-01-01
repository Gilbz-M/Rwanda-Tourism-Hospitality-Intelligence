import "server-only";

import sanitizeHtml from "sanitize-html";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  escapePublicationText,
  normalizePublicationContent,
  publicationImagesHaveRequiredAttribution,
  publicationTextLength,
  safePublicationUrl,
} from "@/lib/content/publication-html";
import { canCreatePublicationDraftFromRun } from "@/lib/content/publication-workflow.mjs";
import { researchRunPublicationSlug } from "@/lib/content/auto-research-review.mjs";

type PublicationCategory = "tourism" | "hospitality" | "aviation";
type RunClaim = {
  id: string;
  claim_text: string;
  claim_type: string;
  verification_status: string;
  verification_notes: string | null;
};
type RunClaimSource = {
  claim_id: string;
  source_id: string;
  support_type: string;
  evidence_excerpt: string;
  page_reference: string | null;
  relevance_note: string | null;
};
type ResearchSource = {
  id: string;
  title: string;
  source_url: string | null;
  organisation: string | null;
  publication_date: string | null;
  verification_status: string;
};

export type ResearchPublicationResult = {
  id: string;
  status: string;
  slug: string;
  created: boolean;
  category: PublicationCategory;
  sourceCount: number;
  claimCount: number;
  topicId: string | null;
};

function inferCategoryFromText(text: string): PublicationCategory | null {
  const normalized = text.toLowerCase();
  const keywords: Record<PublicationCategory, string[]> = {
    tourism: ["tourism", "tourist", "visitor", "destination", "safari", "attraction", "tour operator", "national park", "visitor arrivals", "travel receipts"],
    hospitality: ["hospitality", "hotel", "hotels", "accommodation", "restaurant", "resort", "lodging", "guesthouse", "food and beverage", "room occupancy"],
    aviation: ["aviation", "airport", "airline", "flight", "aircraft", "air cargo", "air transport", "rwandair", "civil aviation"],
  };
  const scores = (Object.entries(keywords) as Array<[PublicationCategory, string[]]>)
    .map(([category, terms]) => [category, terms.reduce((score, term) => score + (normalized.includes(term) ? 1 : 0), 0)] as const)
    .sort((a, b) => b[1] - a[1]);
  if (scores[0][1] === 0 || scores[0][1] === scores[1][1]) return null;
  return scores[0][0];
}

function inferCategory(departments: Array<string | null>): PublicationCategory | null {
  const counts: Record<PublicationCategory, number> = {
    tourism: 0,
    hospitality: 0,
    aviation: 0,
  };
  for (const department of departments) {
    const normalized = department?.trim().toLowerCase() ?? "";
    if (normalized === "tourism" || normalized.includes("tourism")) counts.tourism += 1;
    if (normalized === "hospitality" || normalized.includes("hospitality")) counts.hospitality += 1;
    if (normalized === "aviation" || normalized.includes("aviation")) counts.aviation += 1;
  }
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]) as Array<[PublicationCategory, number]>;
  if (sorted[0][1] < 1 || sorted[0][1] === sorted[1][1]) return null;
  return sorted[0][0];
}

function plainText(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildProvenanceHtml(
  taskTitle: string,
  taskInstructions: string,
  agentNames: string[],
  claims: RunClaim[],
  links: RunClaimSource[],
  sources: ResearchSource[],
): string {
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const linksByClaim = new Map<string, RunClaimSource[]>();
  for (const link of links) {
    linksByClaim.set(link.claim_id, [...(linksByClaim.get(link.claim_id) ?? []), link]);
  }

  const claimsHtml = claims.map((claim) => {
    const evidenceHtml = (linksByClaim.get(claim.id) ?? []).map((link) => {
      const source = sourceById.get(link.source_id);
      const sourceTitle = escapePublicationText(source?.title ?? "Source metadata unavailable");
      const sourceLink = source?.source_url && safePublicationUrl(source.source_url)
        ? `<a href="${escapePublicationText(source.source_url)}" target="_blank" rel="noopener noreferrer nofollow">${sourceTitle}</a>`
        : sourceTitle;
      const metadata = [
        `Source status: ${source?.verification_status ?? "metadata unavailable"}`,
        link.support_type ? `Relationship: ${link.support_type}` : "",
        link.page_reference ? `Page/reference: ${link.page_reference}` : "",
        source?.organisation ? `Publisher: ${source.organisation}` : "",
        source?.publication_date ? `Publication date: ${source.publication_date}` : "",
      ].filter(Boolean).map(escapePublicationText).join(" · ");
      return `<li><p>${sourceLink}</p><p><small>${metadata}</small></p><blockquote>${escapePublicationText(link.evidence_excerpt.slice(0, 1200))}</blockquote>${link.relevance_note ? `<p><small>Research note: ${escapePublicationText(link.relevance_note.slice(0, 1200))}</small></p>` : ""}</li>`;
    }).join("");
    return `<li><p>${escapePublicationText(claim.claim_text.slice(0, 4000))}</p><p><small>Claim type: ${escapePublicationText(claim.claim_type)} · Claim verification status: ${escapePublicationText(claim.verification_status)}</small></p>${claim.verification_notes ? `<p><small>Verification notes: ${escapePublicationText(claim.verification_notes.slice(0, 1200))}</small></p>` : ""}${evidenceHtml ? `<ul>${evidenceHtml}</ul>` : "<p><small>No linked evidence excerpt was recorded for this claim.</small></p>"}</li>`;
  }).join("");

  const sourceIds = [...new Set(links.map((link) => link.source_id))];
  const sourceList = sourceIds.map((id) => {
    const source = sourceById.get(id);
    if (!source) return `<li>Source record ${escapePublicationText(id)}: metadata unavailable.</li>`;
    const title = escapePublicationText(source.title);
    const linkedTitle = source.source_url && safePublicationUrl(source.source_url)
      ? `<a href="${escapePublicationText(source.source_url)}" target="_blank" rel="noopener noreferrer nofollow">${title}</a>`
      : title;
    return `<li>${linkedTitle} — ${escapePublicationText(source.verification_status)}${source.organisation ? ` · ${escapePublicationText(source.organisation)}` : ""}${source.publication_date ? ` · ${escapePublicationText(source.publication_date)}` : ""}</li>`;
  }).join("");

  return `<hr><h2>AI research provenance — human review required</h2><p>Research topic/task: ${escapePublicationText(taskTitle)}</p><p>Generating agents: ${agentNames.length ? agentNames.map(escapePublicationText).join(", ") : "Agent names unavailable"}</p><p>This publication draft preserves the completed research output. AI output and stored verification statuses are not independent proof. Human review must confirm claims, sources, quotations, context, and any missing evidence before approval.</p>${taskInstructions.trim() ? `<h3>Original research notes</h3><p>${escapePublicationText(taskInstructions.slice(0, 6000))}</p>` : ""}${claims.length ? `<h3>Recorded claims and evidence excerpts</h3><ol>${claimsHtml}</ol>` : "<p>No structured claims were recorded for this run. Additional source verification may be required.</p>"}${sourceList ? `<h3>Research source references</h3><ol>${sourceList}</ol>` : "<p>No claim-linked research source records were available for this run. Additional research and verification are required.</p>"}`;
}

/**
 * Create or find the publication for one run without overwriting content.
 * `slug` is the existing deterministic run identifier. `onConflict` requires
 * the database's existing unique slug constraint; if it is absent, this fails
 * closed instead of risking duplicate publications.
 */
export async function ensureResearchRunPublication(args: {
  researchClient: SupabaseClient;
  publicationClient: SupabaseClient;
  runId: string;
  authorId: string;
  requestedCategory?: PublicationCategory;
}): Promise<ResearchPublicationResult> {
  const { researchClient, publicationClient, runId, authorId } = args;
  const { data: run, error: runError } = await researchClient
    .from("ai_agent_runs")
    .select("id,task_id,status,output_status,final_output")
    .eq("id", runId)
    .maybeSingle();
  if (runError || !run || !canCreatePublicationDraftFromRun(run)) {
    throw new Error("Only a completed run with saved draft output can create a publication.");
  }

  const { data: task, error: taskError } = await researchClient
    .from("ai_agent_tasks")
    .select("id,title,instructions")
    .eq("id", run.task_id)
    .maybeSingle();
  if (taskError || !task) throw new Error("The research task metadata could not be loaded.");

  const { data: steps, error: stepsError } = await researchClient
    .from("ai_agent_run_steps")
    .select("agent_id")
    .eq("run_id", runId);
  if (stepsError) throw new Error("The generating-agent lineage could not be loaded.");
  const agentIds = [...new Set((steps ?? []).map((step) => step.agent_id).filter(Boolean))];
  const { data: agents, error: agentsError } = agentIds.length
    ? await researchClient.from("ai_agents").select("id,name,department").in("id", agentIds)
    : { data: [], error: null };
  if (agentsError) throw new Error("The generating-agent metadata could not be loaded.");

  const requestSector = task.instructions.match(/COMMISSIONED RESEARCH REQUEST\s*\((TOURISM|HOSPITALITY|AVIATION)\)/i)?.[1]?.toLowerCase() as PublicationCategory | undefined;
  const category = args.requestedCategory ?? requestSector ?? inferCategoryFromText(\`\${task.title} \${task.instructions ?? ""}\`) ?? inferCategory((agents ?? []).map((agent) => agent.department));
  if (!category) {
    throw new Error("The research field could not be identified. Set the task department to Tourism, Hospitality, or Aviation and retry.");
  }

  const { data: claims, error: claimsError, count: claimCount } = await researchClient
    .from("ai_research_claims")
    .select("id,claim_text,claim_type,verification_status,verification_notes", { count: "exact" })
    .eq("run_id", runId)
    .order("created_at", { ascending: true })
    .limit(101);
  if (claimsError || (claimCount ?? 0) > 100) throw new Error("The run's claim records could not be preserved within the publication limit.");
  const claimRows = (claims ?? []) as RunClaim[];
  const claimIds = claimRows.map((claim) => claim.id);

  let linkRows: RunClaimSource[] = [];
  if (claimIds.length) {
    const { data, error, count } = await researchClient
      .from("ai_research_claim_sources")
      .select("claim_id,source_id,support_type,evidence_excerpt,page_reference,relevance_note", { count: "exact" })
      .in("claim_id", claimIds)
      .limit(301);
    if (error || (count ?? 0) > 300) throw new Error("The run's source evidence could not be preserved within the publication limit.");
    linkRows = (data ?? []) as RunClaimSource[];
  }

  const sourceIds = [...new Set(linkRows.map((link) => link.source_id))];
  const { data: sources, error: sourcesError } = sourceIds.length
    ? await researchClient.from("research_sources")
      .select("id,title,source_url,organisation,publication_date,verification_status")
      .in("id", sourceIds)
      .limit(300)
    : { data: [], error: null };
  if (sourcesError) throw new Error("The run's research source metadata could not be loaded.");

  const outputHtml = normalizePublicationContent(run.final_output);
  const provenanceHtml = buildProvenanceHtml(
    task.title,
    task.instructions ?? "",
    (agents ?? []).map((agent) => agent.name),
    claimRows,
    linkRows,
    (sources ?? []) as ResearchSource[],
  );
  const content = normalizePublicationContent(`${outputHtml}${provenanceHtml}`);
  if (publicationTextLength(content) < 50 || content.length > 1_000_000) {
    throw new Error("The completed output is empty, too short, or exceeds the publication size limit.");
  }
  if (!publicationImagesHaveRequiredAttribution(content)) {
    throw new Error("The completed output contains an image missing alt text, attribution, or license.");
  }

  const taskTitle = String(task.title ?? "").trim().slice(0, 250);
  if (taskTitle.length < 5) throw new Error("The research task needs a usable publication title.");
  const excerpt = plainText(outputHtml).slice(0, 700);
  if (excerpt.length < 20) throw new Error("The completed output needs enough readable text for a publication summary.");
  const slug = researchRunPublicationSlug(run.id);
  const { data: inserted, error: insertError } = await publicationClient
    .from("publications")
    .upsert({
      title: taskTitle,
      slug,
      excerpt,
      content,
      category,
      status: "draft",
      author_id: authorId,
      seo_title: taskTitle,
      seo_description: excerpt.slice(0, 300),
      featured: false,
    }, { onConflict: "slug", ignoreDuplicates: true })
    .select("id,status,slug,author_id")
    .maybeSingle();
  if (insertError) throw new Error("Could not safely reserve the run's publication identity. Verify database unique-slug support and permissions.");

  let publication = inserted;
  const created = Boolean(inserted);
  if (!publication) {
    const { data, error } = await publicationClient
      .from("publications")
      .select("id,status,slug,author_id")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !data) throw new Error("The existing run publication could not be recovered for a safe retry.");
    if (data.author_id !== authorId) throw new Error("The run publication identifier belongs to a different author; no existing publication was changed.");
    publication = data;
  }

  if (sourceIds.length) {
    const { error } = await publicationClient.from("publication_sources").upsert(
      sourceIds.map((sourceId) => ({ publication_id: publication!.id, source_id: sourceId, created_by: authorId })),
      { onConflict: "publication_id,source_id", ignoreDuplicates: true },
    );
    if (error) throw new Error("Publication source links could not be saved; the existing draft remains available for retry.");
  }

  const { data: topic, error: topicLookupError } = await researchClient
    .from("topics")
    .select("id")
    .eq("name", task.title)
    .maybeSingle();
  if (topicLookupError) throw new Error("The matching research topic could not be checked.");
  if (topic) {
    const { error } = await publicationClient.from("publication_topics").upsert({
        publication_id: publication.id,
        topic_id: topic.id,
      }, { onConflict: "publication_id,topic_id", ignoreDuplicates: true });
    if (error) throw new Error("The research topic could not be linked; the existing draft remains available for retry.");
  }

  return {
    id: publication.id,
    status: publication.status,
    slug,
    created,
    category,
    sourceCount: sourceIds.length,
    claimCount: claimRows.length,
    topicId: topic?.id ?? null,
  };
}
