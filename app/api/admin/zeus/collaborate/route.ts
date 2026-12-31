import { NextResponse, connection } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ZEUS_ROOM_ID } from "@/lib/ai/collaboration-room";
import { readJsonBody } from "@/lib/http/read-json-body";
import { isTrustedMutationOrigin } from "@/lib/http/same-origin";
import { rankSpecialists } from "@/lib/ai/specialist-selection.mjs";

const EVENT_NAME = "ai/collaboration.requested";

async function requireSuperAdmin() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 }) };
  }

  const { data: allowed, error } = await supabase.rpc("is_super_admin");
  if (error || allowed !== true) {
    return { error: NextResponse.json({ success: false, error: "Super Administrator access required." }, { status: 403 }) };
  }

  return { user };
}

function boundedInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function GET() {
  await connection();
  const auth = await requireSuperAdmin();
  if ("error" in auth) return auth.error;

  const admin = createAdminClient();
  const [{ data, error }, { data: enabledAgents, error: agentsError }] = await Promise.all([
    admin
      .from("ai_collaboration_cycles")
    .select("id,objective,status,max_turns,max_agents,token_budget,tokens_used,summary,error_message,created_at,started_at,completed_at")
    .eq("room_id", ZEUS_ROOM_ID)
    .order("created_at", { ascending: false })
      .limit(10),
    admin
      .from("ai_agents")
      .select("id,name,department")
      .eq("is_enabled", true)
      .order("name", { ascending: true })
      .limit(6),
  ]);

  if (error || agentsError) {
    console.error("[ZEUS COLLABORATION LIST] Database query failed.");
    return NextResponse.json({ success: false, error: "Could not load collaboration data." }, { status: 500 });
  }
  return NextResponse.json({ success: true, cycles: data ?? [], enabledAgents: enabledAgents ?? [] });
}

export async function POST(request: Request) {
  await connection();
  const auth = await requireSuperAdmin();
  if ("error" in auth) return auth.error;
  if (!isTrustedMutationOrigin(request)) {
    return NextResponse.json({ success: false, error: "Cross-origin request blocked." }, { status: 403 });
  }

  const parsed = await readJsonBody(request, 16 * 1024);
  if (!parsed.ok) {
    return NextResponse.json({ success: false, error: parsed.message }, { status: parsed.status });
  }
  if (typeof parsed.value !== "object" || parsed.value === null || Array.isArray(parsed.value)) {
    return NextResponse.json({ success: false, error: "Request body must be a JSON object." }, { status: 400 });
  }
  const body = parsed.value as Record<string, unknown>;

  const objective = typeof body.objective === "string" ? body.objective.trim() : "";
  if (objective.length < 10 || objective.length > 3000) {
    return NextResponse.json({ success: false, error: "Objective must contain 10 to 3,000 characters." }, { status: 400 });
  }

  const maxTurns = boundedInteger(body.maxTurns, 6, 1, 30);
  const tokenBudget = boundedInteger(body.tokenBudget, 8000, 1000, 50000);
  const requestedAgentIds = Array.isArray(body.agentIds)
    ? [...new Set(body.agentIds.filter((value): value is string =>
        isUuid(value)
      ))].slice(0, 6)
    : [];

  if (body.agentIds !== undefined && !Array.isArray(body.agentIds)) {
    return NextResponse.json({ success: false, error: "Agent selection must be a list." }, { status: 400 });
  }
  if (Array.isArray(body.agentIds) && requestedAgentIds.length !== body.agentIds.length) {
    return NextResponse.json({ success: false, error: "Choose between 1 and 6 valid specialist agents." }, { status: 400 });
  }
  const automaticAgentLimit = boundedInteger(body.maxAgents, 3, 1, 6);
  const hasManualSelection = requestedAgentIds.length > 0;

  const admin = createAdminClient();
  let agentQuery = admin
    .from("ai_agents")
    .select("id,name,department,description,instructions")
    .eq("is_enabled", true)
    .order("name", { ascending: true })
    .limit(100);

  if (hasManualSelection) {
    agentQuery = agentQuery.in("id", requestedAgentIds);
  }

  const { data: availableAgents, error: agentError } = await agentQuery;

  if (agentError) {
    console.error("[ZEUS COLLABORATION] Specialist lookup failed.");
    return NextResponse.json({ success: false, error: "Could not load available specialists." }, { status: 500 });
  }
  if (!availableAgents?.length) {
    return NextResponse.json({ success: false, error: "No enabled specialist agents are available." }, { status: 409 });
  }

  let agents = availableAgents;
  if (hasManualSelection) {
    const agentsById = new Map(availableAgents.map((agent) => [agent.id, agent]));
    agents = requestedAgentIds.flatMap((id) => {
      const agent = agentsById.get(id);
      return agent ? [agent] : [];
    });
  } else {
    const agentsById = new Map(availableAgents.map((agent) => [agent.id, agent]));
    const rankedIds = rankSpecialists(availableAgents, objective, automaticAgentLimit)
      .map((agent) => agent.id);
    agents = rankedIds.flatMap((id) => {
      const agent = agentsById.get(id);
      return agent ? [agent] : [];
    });
  }

  if (!agents.length || (hasManualSelection && agents.length !== requestedAgentIds.length)) {
    return NextResponse.json({
      success: false,
      error: hasManualSelection
        ? "One or more selected specialists are unavailable or disabled."
        : "No enabled specialist clearly matches this objective. Select a specialist manually or refine the objective.",
    }, { status: 409 });
  }

  if (agents.length > 6) {
    return NextResponse.json({ success: false, error: "One or more selected specialists are unavailable or disabled." }, { status: 409 });
  }

  const cycleId = randomUUID();
  const eventKey = `zeus-collaboration-${cycleId}`;

  const { error: cycleError } = await admin
    .from("ai_collaboration_cycles")
    .insert({
      id: cycleId,
      room_id: ZEUS_ROOM_ID,
      trigger_type: "super_admin",
      status: "queued",
      objective,
      max_turns: maxTurns,
      max_agents: agents.length,
      token_budget: tokenBudget,
      tokens_used: 0,
      idempotency_key: eventKey,
      created_by: auth.user.id,
    });

  if (cycleError) {
    console.error("[ZEUS COLLABORATION] Cycle creation failed.");
    return NextResponse.json({ success: false, error: "Could not create the collaboration cycle." }, { status: 500 });
  }

  const payload = {
    cycleId,
    roomId: ZEUS_ROOM_ID,
    agentIds: agents.map((agent) => agent.id),
  };
  const { error: outboxError } = await admin
    .from("ai_collaboration_outbox")
    .insert({
      event_key: eventKey,
      event_name: EVENT_NAME,
      payload,
      status: "pending",
      attempts: 0,
    });

  if (outboxError) {
    await admin.from("ai_collaboration_cycles").update({
      status: "failed",
      error_message: "Outbox creation failed.",
      completed_at: new Date().toISOString(),
    }).eq("id", cycleId);

    console.error("[ZEUS COLLABORATION] Outbox creation failed.");
    return NextResponse.json({ success: false, error: "Cycle was created but could not be queued.", cycleId }, { status: 500 });
  }

  const { error: roomMessageError } = await admin.rpc("append_ai_collaboration_message", {
    p_room_id: ZEUS_ROOM_ID,
    p_cycle_id: cycleId,
    p_sender_type: "super_admin",
    p_sender_agent_id: null,
    p_content: `Started a specialist collaboration: ${objective}`,
    p_metadata: {
      source: "zeus_collaboration_api",
      actorUserId: auth.user.id,
      maxAgents: agents.length,
      selectedAgentIds: agents.map((agent) => agent.id),
      maxTurns,
      tokenBudget,
      selectedAgents: agents.map((agent) => agent.name),
      selectionMode: hasManualSelection ? "manual" : "objective_match",
    },
  });
  if (roomMessageError) {
    console.error("[ZEUS COLLABORATION START MESSAGE]", roomMessageError.message);
  }

  return NextResponse.json({
    success: true,
    cycle: {
      id: cycleId,
      status: "queued",
      objective,
      maxAgents: agents.length,
      maxTurns,
      tokenBudget,
      selectedAgents: agents.map((agent) => agent.name),
    },
    message: "Collaboration queued. The background dispatcher will deliver it to Inngest.",
  }, { status: 202 });
}

export async function PATCH(request: Request) {
  await connection();
  const auth = await requireSuperAdmin();
  if ("error" in auth) return auth.error;
  if (!isTrustedMutationOrigin(request)) {
    return NextResponse.json({ success: false, error: "Cross-origin request blocked." }, { status: 403 });
  }

  const parsed = await readJsonBody(request, 16 * 1024);
  if (!parsed.ok) {
    return NextResponse.json({ success: false, error: parsed.message }, { status: parsed.status });
  }
  if (typeof parsed.value !== "object" || parsed.value === null || Array.isArray(parsed.value)) {
    return NextResponse.json({ success: false, error: "Request body must be a JSON object." }, { status: 400 });
  }
  const body = parsed.value as Record<string, unknown>;

  const cycleId = typeof body.cycleId === "string" ? body.cycleId : "";
  if (!isUuid(cycleId)) {
    return NextResponse.json({ success: false, error: "A valid cycleId is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: cycle, error: readError } = await admin
    .from("ai_collaboration_cycles")
    .select("id,status")
    .eq("id", cycleId)
    .eq("room_id", ZEUS_ROOM_ID)
    .maybeSingle();

  if (readError || !cycle) {
    if (readError) console.error("[ZEUS COLLABORATION] Cycle lookup failed.");
    return NextResponse.json({ success: false, error: "Cycle not found or unavailable." }, { status: 404 });
  }

  if (cycle.status !== "queued" && cycle.status !== "running") {
    return NextResponse.json({ success: false, error: `Cannot cancel a ${cycle.status} cycle.` }, { status: 409 });
  }

  const { data: cancelled, error: updateError } = await admin
    .from("ai_collaboration_cycles")
    .update({
      status: "cancelled",
      completed_at: new Date().toISOString(),
      error_message: "Cancelled by Super Admin.",
    })
    .eq("id", cycleId)
    .in("status", ["queued", "running"])
    .select("id")
    .maybeSingle();

  if (updateError) {
    console.error("[ZEUS COLLABORATION] Cycle cancellation failed.");
    return NextResponse.json({ success: false, error: "Could not cancel the collaboration cycle." }, { status: 500 });
  }
  if (!cancelled) {
    return NextResponse.json(
      { success: false, error: "Cycle state changed before cancellation could be recorded." },
      { status: 409 }
    );
  }

  return NextResponse.json({ success: true, status: "cancelled" });
}
