"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ensureResearchRequestTaskHandoff,
  researchRequestTaskMarker,
} from "@/lib/research-requests/task-handoff.mjs";
import { ZEUS_ROOM_ID } from "@/lib/ai/collaboration-room";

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
      "RESEARCH QUALITY STANDARD:",
      "- Prioritise original Rwanda government, RDB, NISR, BNR, regulator, airport, airline, hotel, and other primary institutional sources relevant to the topic.",
      "- Cite every important statistic with its source URL, publisher, publication date, reporting period, and page/table when available.",
      "- Cross-check important figures against an independent primary source where possible; clearly say when only one source is available.",
      "- Separate verified facts, estimates, interpretation, and recommendations. Never present an estimate as an official fact.",
      "- Never invent statistics, quotations, citations, URLs, or missing evidence.",
      "- Flag contradictions, outdated figures, missing data, and limitations instead of hiding them.",
      "- Include an executive summary, key findings, evidence and source notes, methodology, limitations, and practical recommendations.",
      "- Use clear, concise English suitable for Rwanda tourism and hospitality decision-makers.",
      "PUBLICATION SAFEGUARD:",
      "- Output remains a DRAFT requiring human editorial review and explicit human publication approval.",
    ]
      .filter(Boolean)
      .join("\n");
    const admin = createAdminClient();

    let handoff: { taskId: string; created: boolean };
    try {
      handoff = await ensureResearchRequestTaskHandoff({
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

    // Notify Zeus that an accepted research request is ready for coordination.
    // The task stays a draft until the Super Admin instructs Zeus to start it.
    const { error: zeusNoticeError } = await admin.rpc("append_ai_collaboration_message", {
      p_room_id: ZEUS_ROOM_ID,
      p_cycle_id: null,
      p_sender_type: "system",
      p_sender_agent_id: null,
      p_content: [
        "NEW ACCEPTED RESEARCH REQUEST",
        `Task ID: ${handoff.taskId}`,
        `Request ID: ${reqRow.id}`,
        `Field: ${reqRow.sector}`,
        `Topic: ${reqRow.topic_title}`,
        "",
        "Research brief:",
        reqRow.brief,
        "",
        "The task is saved as a draft. Wait for the Super Admin to instruct you before starting specialist orchestration.",
      ].join("\n").slice(0, 12000),
      p_metadata: {
        source: "research_request_intake",
        taskId: handoff.taskId,
        requestId: reqRow.id,
        sector: reqRow.sector,
        actorUserId: user.id,
      },
    });

    revalidatePath("/admin/requests");
    revalidatePath("/admin/agents");
    revalidatePath("/admin/zeus");
    revalidatePath("/admin/content");

    const notice = zeusNoticeError
      ? "Request accepted and saved as a draft task. Open Zeus to coordinate it; the automatic room notification could not be saved."
      : "Request accepted and saved as a draft task. Zeus has been notified and is ready for your instructions.";

    redirect(`/admin/requests?accepted=1&notice=${encodeURIComponent(notice)}`);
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
