
import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function reportDatabaseError(
  stage: string,
  error: {
    message: string;
    code?: string;
    details?: string;
    hint?: string;
  }
) {
  console.error(`[AI RUN MONITOR] ${stage}`, {
    message: error.message,
    code: error.code,
    details: error.details,
    hint: error.hint,
  });
}

export async function GET(request: Request) {
  // IMPORTANT:
  // Keep this outside the try/catch.
  // Next.js uses this to stop prerendering and defer this
  // authenticated API endpoint until an actual request.
  await connection();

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

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      reportDatabaseError("Administrator profile lookup", profileError);

      return NextResponse.json(
        { error: "Could not verify administrator permissions." },
        { status: 500 }
      );
    }

    if (profile?.role !== "admin") {
      return NextResponse.json(
        { error: "Administrator access required." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const runId = searchParams.get("runId");

    const admin = createAdminClient();

    let runsQuery = admin
      .from("ai_agent_runs")
      .select(
        "id, task_id, status, orchestration_mode, output_status, final_output, error_message, cancel_requested, created_at, started_at, completed_at"
      )
      .order("created_at", { ascending: false })
      .limit(20);

    if (runId) {
      runsQuery = admin
        .from("ai_agent_runs")
        .select(
          "id, task_id, status, orchestration_mode, output_status, final_output, error_message, cancel_requested, created_at, started_at, completed_at"
        )
        .eq("id", runId)
        .limit(1);
    }

    const { data: runs, error: runsError } = await runsQuery;

    if (runsError) {
      reportDatabaseError("Reading ai_agent_runs", runsError);

      return NextResponse.json(
        {
          error: "Could not retrieve execution runs.",
        },
        { status: 500 }
      );
    }

    const runIds = (runs ?? []).map((run) => run.id);

    if (runIds.length === 0) {
      return NextResponse.json({
        runs: [],
        steps: [],
        agents: [],
        models: [],
        claims: [],
        claimSources: [],
      });
    }

    const { data: steps, error: stepsError } = await admin
      .from("ai_agent_run_steps")
      .select(
        "id, run_id, agent_id, model_config_id, step_role, sequence_number, status, input_text, output_text, error_message, created_at, completed_at"
      )
      .in("run_id", runIds)
      .order("sequence_number", { ascending: true });

    if (stepsError) {
      reportDatabaseError("Reading ai_agent_run_steps", stepsError);

      return NextResponse.json(
        {
          error: "Could not retrieve execution steps.",
        },
        { status: 500 }
      );
    }

    const agentIds = [
      ...new Set(
        (steps ?? [])
          .map((step) => step.agent_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];

    const modelIds = [
      ...new Set(
        (steps ?? [])
          .map((step) => step.model_config_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];

    const [agentsResult, modelsResult] = await Promise.all([
      agentIds.length
        ? admin
            .from("ai_agents")
            .select("id, name, department")
            .in("id", agentIds)
        : Promise.resolve({ data: [], error: null }),

      modelIds.length
        ? admin
            .from("ai_model_configs")
            .select("id, provider, display_name, model_name")
            .in("id", modelIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (agentsResult.error) {
      reportDatabaseError("Reading ai_agents", agentsResult.error);

      return NextResponse.json(
        {
          error: "Could not retrieve agent information.",
        },
        { status: 500 }
      );
    }

    if (modelsResult.error) {
      reportDatabaseError("Reading ai_model_configs", modelsResult.error);

      return NextResponse.json(
        {
          error: "Could not retrieve model information.",
        },
        { status: 500 }
      );
    }

    const { data: claimsData, error: claimsError } = await admin
      .from("ai_research_claims")
      .select(
        "id, run_id, run_step_id, claim_text, claim_type, verification_status, verification_notes, created_at"
      )
      .in("run_id", runIds)
      .order("created_at", { ascending: true });

    if (claimsError) {
      reportDatabaseError("Reading ai_research_claims", claimsError);
    }

    const claims = claimsError ? [] : (claimsData ?? []);
    const claimIds = claims.map((claim) => claim.id);

    let claimSources: Array<{
      id: string;
      claim_id: string;
      source_id: string;
      support_type: string;
      evidence_excerpt: string;
      page_reference: string | null;
      relevance_note: string | null;
      source: {
        id: string;
        title: string;
        source_url: string | null;
        organisation: string | null;
        publication_date: string | null;
        verification_status: string;
      } | null;
    }> = [];

    if (claimIds.length > 0) {
      const { data: linksData, error: linksError } = await admin
        .from("ai_research_claim_sources")
        .select(
          "id, claim_id, source_id, support_type, evidence_excerpt, page_reference, relevance_note"
        )
        .in("claim_id", claimIds);

      if (linksError) {
        reportDatabaseError("Reading ai_research_claim_sources", linksError);
      } else {
        const sourceIds = [
          ...new Set((linksData ?? []).map((link) => link.source_id)),
        ];

        const sourcesById = new Map<
          string,
          {
            id: string;
            title: string;
            source_url: string | null;
            organisation: string | null;
            publication_date: string | null;
            verification_status: string;
          }
        >();

        if (sourceIds.length > 0) {
          const { data: sourceRows, error: sourceRowsError } = await admin
            .from("research_sources")
            .select(
              "id, title, source_url, organisation, publication_date, verification_status"
            )
            .in("id", sourceIds);

          if (sourceRowsError) {
            reportDatabaseError(
              "Reading research_sources for claims",
              sourceRowsError
            );
          } else {
            for (const row of sourceRows ?? []) {
              sourcesById.set(row.id, row);
            }
          }
        }

        claimSources = (linksData ?? []).map((link) => ({
          ...link,
          source: sourcesById.get(link.source_id) ?? null,
        }));
      }
    }

    return NextResponse.json({
      runs: runs ?? [],
      steps: steps ?? [],
      agents: agentsResult.data ?? [],
      models: modelsResult.data ?? [],
      claims,
      claimSources,
    });
  } catch (error) {
    console.error("[AI RUN MONITOR] Unexpected error:", error);

    return NextResponse.json(
      {
        error: "An unexpected monitoring error occurred.",
      },
      { status: 500 }
    );
  }
}
