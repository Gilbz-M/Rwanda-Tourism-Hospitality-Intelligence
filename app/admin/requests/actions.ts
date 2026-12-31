"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ensureResearchRequestTaskHandoff,
  researchRequestTaskMarker,
} from "@/lib/research-requests/task-handoff.mjs";

const VALID_STATUSES = new Set([
  "new",
  "reviewing",
  "accepted",
  "declined",
  "completed",
]);

async function requireAdmin() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Authentication required.");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (error || profile?.role !== "admin") {
    throw new Error("Administrator access required.");
  }

  return { supabase, user };
}

export async function updateResearchRequestStatus(formData: FormData) {
  const { supabase, user } = await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();

  if (!id || !VALID_STATUSES.has(status)) {
    redirect("/admin/requests?error=Invalid+request+or+status");
  }

  if (status === "accepted") {
    const { data: reqRow, error: readError } = await supabase
      .from("research_requests")
      .select("id,topic_title,sector,brief,target_timeline,organisation")
      .eq("id", id)
      .maybeSingle();

    if (readError || !reqRow) {
      redirect("/admin/requests?error=Could+not+load+research+request");
    }

    const marker = researchRequestTaskMarker(reqRow.id);
    const instructions = [
      marker,
      `COMMISSIONED RESEARCH REQUEST (${reqRow.sector.toUpperCase()})`,
      reqRow.organisation ? `Requesting organisation: ${reqRow.organisation}` : "",
      reqRow.target_timeline ? `Target timeline: ${reqRow.target_timeline}` : "",
      "",
      "SCOPE & OBJECTIVES:",
      reqRow.brief,
      "",
      "SAFEGUARDS:",
      "- Use primary official sources and exact evidence excerpts only.",
      "- Output remains a DRAFT requiring human editorial approval.",
    ]
      .filter(Boolean)
      .join("\n");
    const admin = createAdminClient();

    try {
      await ensureResearchRequestTaskHandoff({
        findTask: async () => {
          const { data, error } = await admin
            .from("ai_agent_tasks")
            .select("id")
            .eq("task_type", "research")
            .like("instructions", `%${marker}%`)
            .limit(2);
          if (error) throw new Error("Could not check for an existing request task.");
          if ((data ?? []).length > 1) {
            throw new Error("Multiple tasks reference this request; review them before accepting it.");
          }
          return data?.[0] ?? null;
        },
        createTask: async () => {
          const { data, error } = await admin
            .from("ai_agent_tasks")
            .insert({
              title: reqRow.topic_title.slice(0, 240),
              task_type: "research",
              instructions,
              status: "draft",
              output_status: "draft",
              requires_human_review: true,
              created_by: user.id,
            })
            .select("id")
            .single();
          if (error || !data) {
            throw new Error(`Could not create draft task${error ? `: ${error.message}` : "."}`);
          }
          return data;
        },
        acceptRequest: async () => {
          const { data, error } = await supabase
            .from("research_requests")
            .update({ status: "accepted" })
            .eq("id", id)
            .select("id")
            .maybeSingle();
          if (error || !data) {
            throw new Error("The draft task is saved, but request acceptance could not be confirmed. Retry acceptance to reuse the task.");
          }
        },
      });
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "The request could not be handed off to a draft task.";
      redirect(`/admin/requests?error=${encodeURIComponent(message)}`);
    }

    revalidatePath("/admin/requests");
    revalidatePath("/admin/agents");
    redirect("/admin/requests?accepted=1");
  }

  const { error } = await supabase
    .from("research_requests")
    .update({ status })
    .eq("id", id);

  if (error) {
    redirect(
      `/admin/requests?error=${encodeURIComponent(`Could not update status: ${error.message}`)}`
    );
  }

  revalidatePath("/admin/requests");
  redirect("/admin/requests?updated=1");
}
