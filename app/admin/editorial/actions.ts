"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { recordEditorialAudit } from "@/lib/content/editorial-audit";
import { canTransitionPublication } from "@/lib/content/publication-workflow.mjs";

function validUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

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

export async function approvePublication(formData: FormData) {
  const { supabase, user } = await requireAdmin();

  const id = String(formData.get("id") || "");
  if (!validUuid(id)) redirect("/admin/editorial?error=Invalid%20publication%20ID");
  if (!canTransitionPublication("in_review", "approved")) {
    redirect("/admin/editorial?error=The+editorial+approval+transition+is+not+available");
  }

  const { data: approved, error } = await supabase
    .from("publications")
    .update({
      status: "approved",
      reviewer_id: user.id,
    })
    .eq("id", id)
    .eq("status", "in_review")
    .select("id")
    .maybeSingle();

  if (error) {
    redirect(`/admin/editorial?error=${encodeURIComponent(error.message)}`);
  }
  if (!approved) redirect("/admin/editorial?error=Publication%20was%20not%20found%20in%20review");

  if (!(await recordEditorialAudit({
    userId: user.id,
    action: "publication.approved",
    publicationId: id,
    details: { from_status: "in_review", to_status: "approved" },
  }))) {
    redirect("/admin/editorial?error=Approval+completed+but+its+audit+record+could+not+be+confirmed");
  }

  revalidatePath("/admin/editorial");
  revalidatePath("/admin/content");
  redirect("/admin/editorial?success=Publication%20approved");
}

export async function requestRevision(formData: FormData) {
  const { supabase, user } = await requireAdmin();

  const id = String(formData.get("id") || "");
  if (!validUuid(id)) redirect("/admin/editorial?error=Invalid%20publication%20ID");
  if (!canTransitionPublication("in_review", "draft")) {
    redirect("/admin/editorial?error=The+revision+transition+is+not+available");
  }

  const { data: revised, error } = await supabase
    .from("publications")
    .update({
      status: "draft",
      reviewer_id: user.id,
    })
    .eq("id", id)
    .eq("status", "in_review")
    .select("id")
    .maybeSingle();

  if (error) {
    redirect(`/admin/editorial?error=${encodeURIComponent(error.message)}`);
  }
  if (!revised) redirect("/admin/editorial?error=Publication%20was%20not%20found%20in%20review");

  if (!(await recordEditorialAudit({
    userId: user.id,
    action: "publication.revision_requested",
    publicationId: id,
    details: { from_status: "in_review", to_status: "draft" },
  }))) {
    redirect("/admin/editorial?error=Publication+returned+for+revision+but+its+audit+record+could+not+be+confirmed");
  }

  revalidatePath("/admin/editorial");
  revalidatePath("/admin/content");
  redirect("/admin/editorial?success=Publication%20returned%20to%20draft%20for%20revision");
}
