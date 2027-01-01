"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordEditorialAudit } from "@/lib/content/editorial-audit";
import { ensureResearchRunPublication } from "@/lib/content/research-run-publication";
import { submitDraftToEditorialReview } from "@/lib/content/publication-review";
import {
  canEditPublication,
  canTransitionPublication,
} from "@/lib/content/publication-workflow.mjs";
import {
  normalizePublicationContent,
  publicationImagesHaveRequiredAttribution,
  publicationTextLength,
} from "@/lib/content/publication-html";

export type PublicationFormState = { error: string };
export type PublicationFormAction = (
  previousState: PublicationFormState,
  formData: FormData
) => Promise<PublicationFormState>;

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (error || profile?.role !== "admin") redirect("/login");

  return { supabase, user };
}

function makeSlug(title: string) {
  const base = title.toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}

function validUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function createPublicationFromResearchRun(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const runId = String(formData.get("run_id") ?? "").trim();
  if (!validUuid(runId)) {
    redirect("/admin/agents?error=Select+a+valid+completed+research+run");
  }

  let result;
  try {
    result = await ensureResearchRunPublication({
      researchClient: createAdminClient(),
      publicationClient: supabase,
      runId,
      authorId: user.id,
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "The completed run could not be converted safely.";
    redirect(`/admin/agents?error=${encodeURIComponent(message)}`);
  }

  if (!result.created) {
    redirect(`/admin/content/${result.id}?error=A+draft+from+this+run+already+exists.+The+existing+publication+was+opened`);
  }

  if (result.created && !(await recordEditorialAudit({
    userId: user.id,
    action: "publication.draft_created_from_research_run",
    publicationId: result.id,
    details: {
      source_run_id: runId,
      claim_count: result.claimCount,
      linked_source_count: result.sourceCount,
      topic_linked: Boolean(result.topicId),
      output_status: "draft",
    },
  }))) {
    redirect(`/admin/content/${result.id}?error=${encodeURIComponent("The AI research draft was created, but its audit record could not be confirmed. Contact a Super Admin before review.")}`);
  }

  // Move the generated draft directly into the human review queue.
  // This is a submission for review, never an approval or publication.
  let reviewSubmission;
  try {
    reviewSubmission = await submitDraftToEditorialReview(supabase, result.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The draft could not enter editorial review.";
    redirect(`/admin/content/${result.id}?error=${encodeURIComponent(message)}`);
  }

  if (!reviewSubmission.alreadySubmitted && !(await recordEditorialAudit({
    userId: user.id,
    action: "publication.submitted_for_review",
    publicationId: result.id,
    details: { from_status: "draft", to_status: "in_review", source: "completed_research_run" },
  }))) {
    redirect(`/admin/content/${result.id}?error=${encodeURIComponent("The draft entered review, but its audit record could not be confirmed. Contact a Super Admin.")}`);
  }

  revalidatePath("/admin/content");
  revalidatePath("/admin/editorial");
  revalidatePath("/admin/agents");
  redirect("/admin/editorial?success=Research%20draft%20submitted%20for%20human%20review");
}

export async function createPublication(
  _previousState: PublicationFormState,
  formData: FormData
): Promise<PublicationFormState> {
  const { supabase, user } = await requireAdmin();

  const title = String(formData.get("title") || "").trim();
  const excerpt = String(formData.get("excerpt") || "").trim();
  const submittedContent = String(formData.get("content") || "");
  const content = normalizePublicationContent(submittedContent);
  const category = String(formData.get("category") || "");
  const status = String(formData.get("status") || "draft");
  const topicId = String(formData.get("topic_id") || "");
  const seoTitle = String(formData.get("seo_title") || "").trim();
  const seoDescription = String(formData.get("seo_description") || "").trim();

  if (title.length < 5 || title.length > 250 || publicationTextLength(content) < 50) {
    return { error: "Use a title between 5 and 250 characters and at least 50 readable article characters." };
  }
  if (submittedContent.length > 1_000_000 || content.length > 1_000_000) {
    return { error: "Article content is too large. Keep it under 1 MB and avoid embedded image data." };
  }
  if (!publicationImagesHaveRequiredAttribution(content)) {
    return { error: "Every image needs descriptive alt text, attribution, and a license. Use Insert Image to add credited images." };
  }
  if (excerpt.length > 1000 || seoTitle.length > 250 || seoDescription.length > 1000) {
    return { error: "The summary or SEO fields exceed their allowed length." };
  }
  if (topicId && !validUuid(topicId)) {
    return { error: "The selected research topic is invalid. Reload the form and try again." };
  }

  if (!["tourism", "hospitality", "aviation"].includes(category)) {
    return { error: "Choose Tourism, Hospitality, or Aviation as the primary field." };
  }

  if (!["draft", "in_review"].includes(status)) {
    return { error: "Choose Draft or Submit for editorial review." };
  }

  const { data: publication, error } = await supabase
    .from("publications")
    .insert({
      title,
      slug: makeSlug(title),
      excerpt: excerpt || null,
      content,
      category,
      status,
      author_id: user.id,
      seo_title: seoTitle || null,
      seo_description: seoDescription || null,
      featured: false,
    })
    .select("id")
    .single();

  if (error || !publication) {
    return { error: "The publication could not be saved. Check your connection and try again." };
  }

  const audited = await recordEditorialAudit({
    userId: user.id,
    action: "publication.created",
    publicationId: publication.id,
    details: { initial_status: status, category },
  });
  if (!audited) {
    redirect(`/admin/content/${publication.id}?error=${encodeURIComponent("The publication was saved, but its audit record could not be confirmed. Contact a Super Admin before submitting it for review.")}`);
  }

  if (topicId) {
    const { error: topicError } = await supabase
      .from("publication_topics")
      .insert({
        publication_id: publication.id,
        topic_id: topicId,
      });

    if (topicError) {
      redirect(`/admin/content/${publication.id}?error=${encodeURIComponent("The publication was saved, but its topic could not be assigned. You can retry the topic assignment here.")}`);
    }
  }

  revalidatePath("/admin/content");
  revalidatePath("/admin/editorial");
  redirect("/admin/content?success=Publication%20created%20successfully");
}

export async function updatePublication(
  _previousState: PublicationFormState,
  formData: FormData
): Promise<PublicationFormState> {
  const { supabase, user } = await requireAdmin();

  const id = String(formData.get("id") || "");
  const title = String(formData.get("title") || "").trim();
  const excerpt = String(formData.get("excerpt") || "").trim();
  const submittedContent = String(formData.get("content") || "");
  const content = normalizePublicationContent(submittedContent);
  const category = String(formData.get("category") || "");
  const topicId = String(formData.get("topic_id") || "");
  const seoTitle = String(formData.get("seo_title") || "").trim();
  const seoDescription = String(formData.get("seo_description") || "").trim();

  if (!validUuid(id)) {
    return { error: "The publication ID is invalid. Reload the editor and try again." };
  }
  if (title.length < 5 || title.length > 250 || publicationTextLength(content) < 50) {
    return { error: "Use a title between 5 and 250 characters and at least 50 readable article characters." };
  }
  if (submittedContent.length > 1_000_000 || content.length > 1_000_000) {
    return { error: "Article content is too large. Keep it under 1 MB and avoid embedded image data." };
  }
  if (!publicationImagesHaveRequiredAttribution(content)) {
    return { error: "Every image needs descriptive alt text, attribution, and a license. Use Insert Image to add credited images." };
  }
  if (excerpt.length > 1000 || seoTitle.length > 250 || seoDescription.length > 1000) {
    return { error: "The summary or SEO fields exceed their allowed length." };
  }
  if (topicId && !validUuid(topicId)) {
    return { error: "The selected research topic is invalid. Reload the form and try again." };
  }

  if (!["tourism", "hospitality", "aviation"].includes(category)) {
    return { error: "Choose Tourism, Hospitality, or Aviation as the primary field." };
  }

  const { data: existing, error: readError } = await supabase
    .from("publications")
    .select("id,status")
    .eq("id", id)
    .maybeSingle();

  if (readError || !existing) {
    return { error: "The publication could not be found or read." };
  }

  if (!canEditPublication(existing.status)) {
    return { error: "Published and archived articles are locked. Create a new draft to make a revised edition." };
  }

  const resetForReview = existing.status === "in_review" || existing.status === "approved";

  const { data: updatedPublication, error } = await supabase
    .from("publications")
    .update({
      title,
      excerpt: excerpt || null,
      content,
      category,
      seo_title: seoTitle || null,
      seo_description: seoDescription || null,
      ...(resetForReview ? { status: "draft", reviewer_id: null } : {}),
    })
    .eq("id", id)
    .eq("status", existing.status)
    .select("id")
    .maybeSingle();

  if (error) {
    return { error: "The publication could not be saved. Check your connection and try again." };
  }
  if (!updatedPublication) {
    return { error: "The publication changed while you were editing. Reload and review the latest version." };
  }

  const audited = await recordEditorialAudit({
    userId: user.id,
    action: "publication.updated",
    publicationId: id,
    details: {
      from_status: existing.status,
      to_status: resetForReview ? "draft" : existing.status,
      category,
    },
  });
  if (!audited) {
    return { error: "The article was saved, but its audit record could not be confirmed. Contact a Super Admin before continuing." };
  }

  const { error: deleteError } = await supabase
    .from("publication_topics")
    .delete()
    .eq("publication_id", id);

  if (deleteError) {
    return { error: "The article was saved, but its previous topic link could not be replaced. Contact an administrator before retrying." };
  }

  if (topicId) {
    const { error: topicError } = await supabase
      .from("publication_topics")
      .insert({ publication_id: id, topic_id: topicId });

    if (topicError) {
      return { error: "The article was saved, but its topic could not be assigned. Contact an administrator before retrying." };
    }
  }

  revalidatePath("/admin/content");
  revalidatePath(`/admin/content/${id}`);
  revalidatePath("/admin/editorial");
  redirect(`/admin/content?success=${resetForReview ? "Publication%20saved%20as%20a%20draft%20for%20fresh%20editorial%20review" : "Publication%20updated"}`);
}

export async function submitForReview(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = String(formData.get("id") || "");
  if (!validUuid(id)) {
    redirect("/admin/content?error=Invalid%20publication%20ID");
  }
  if (!canTransitionPublication("draft", "in_review")) {
    redirect("/admin/content?error=Draft+review+transition+is+not+available");
  }
  let submitted;
  try {
    submitted = await submitDraftToEditorialReview(supabase, id);
  } catch {
    redirect("/admin/content?error=Publication+could+not+be+submitted+from+its+current+status");
  }

  if (!submitted.alreadySubmitted && !(await recordEditorialAudit({
    userId: user.id,
    action: "publication.submitted_for_review",
    publicationId: id,
    details: { from_status: "draft", to_status: "in_review" },
  }))) {
    redirect("/admin/editorial?error=Submission+reached+editorial+review+but+its+audit+record+could+not+be+confirmed");
  }

  revalidatePath("/admin/content");
  revalidatePath("/admin/editorial");
  redirect("/admin/content?success=Submitted%20for%20editorial%20review");
}

export async function publishApprovedPublication(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = String(formData.get("id") || "");
  if (!validUuid(id)) {
    redirect("/admin/content?error=Invalid%20publication%20ID");
  }

  const { data: publication, error: readError } = await supabase
    .from("publications")
    .select("id,status,slug")
    .eq("id", id)
    .maybeSingle();

  if (readError || !publication) {
    redirect("/admin/content?error=Publication%20could%20not%20be%20found");
  }

  if (!canTransitionPublication(publication.status, "published")) {
    redirect("/admin/content?error=Only%20approved%20publications%20can%20be%20published");
  }

  const { data: published, error } = await supabase
    .from("publications")
    .update({
      status: "published",
      published_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "approved")
    .select("id")
    .maybeSingle();

  if (error) {
    redirect(`/admin/content?error=${encodeURIComponent(error.message)}`);
  }
  if (!published) {
    redirect("/admin/content?error=Publication%20state%20changed%20before%20publish.%20Reload%20and%20review.");
  }

  if (!(await recordEditorialAudit({
    userId: user.id,
    action: "publication.published",
    publicationId: id,
    details: { from_status: "approved", to_status: "published" },
  }))) {
    redirect("/admin/content?error=Publication+was+published+but+its+audit+record+could+not+be+confirmed");
  }

  revalidatePath("/admin/content");
  revalidatePath("/admin/editorial");
  revalidatePath("/research");
  revalidatePath(`/research/${publication.slug}`);
  revalidatePath("/");
  redirect("/admin/content?success=Publication%20published");
}
