"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { cancelRun, retryRun } from "@/app/admin/agents/orchestration/actions";
import { createPublicationFromResearchRun } from "@/app/admin/content/actions";

type Run = {
  id: string;
  task_id: string;
  status: string;
  orchestration_mode: string;
  output_status: string;
  final_output: string | null;
  error_message: string | null;
  cancel_requested: boolean;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

type RunStep = {
  id: string;
  run_id: string;
  agent_id: string | null;
  model_config_id: string | null;
  step_role: string;
  sequence_number: number;
  status: string;
  input_text: string | null;
  output_text: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
};

type Agent = {
  id: string;
  name: string;
  department: string;
};

type Model = {
  id: string;
  provider: string;
  display_name: string;
  model_name: string;
};

type Claim = {
  id: string;
  run_id: string;
  run_step_id: string | null;
  claim_text: string;
  claim_type: string;
  verification_status: string;
  verification_notes: string | null;
  created_at: string;
};

type ClaimSourceLink = {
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
};

type MonitorData = {
  runs: Run[];
  steps: RunStep[];
  agents: Agent[];
  models: Model[];
  claims: Claim[];
  claimSources: ClaimSourceLink[];
};

function formatDate(value: string | null) {
  if (!value) return "Not started";

  return new Date(value).toLocaleString();
}

function statusStyle(status: string) {
  switch (status) {
    case "completed":
      return "bg-emerald-100 text-emerald-800";
    case "running":
      return "bg-blue-100 text-blue-800";
    case "queued":
    case "pending":
      return "bg-amber-100 text-amber-800";
    case "failed":
      return "bg-red-100 text-red-800";
    case "cancelled":
    case "skipped":
      return "bg-gray-200 text-gray-700";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function claimStatusStyle(status: string) {
  switch (status) {
    case "supported":
      return "bg-emerald-100 text-emerald-800";
    case "partially_supported":
      return "bg-blue-100 text-blue-800";
    case "contradicted":
      return "bg-red-100 text-red-800";
    case "needs_review":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function supportTypeStyle(supportType: string) {
  switch (supportType) {
    case "supports":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "contradicts":
      return "bg-red-50 text-red-800 border-red-200";
    default:
      return "bg-gray-50 text-gray-700 border-gray-200";
  }
}

export default function RunMonitor() {
  const [data, setData] = useState<MonitorData>({
    runs: [],
    steps: [],
    agents: [],
    models: [],
    claims: [],
    claimSources: [],
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [expandedRun, setExpandedRun] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);

    try {
      const response = await fetch("/api/admin/agents/runs", {
        method: "GET",
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error ?? "Could not load execution data.");
      }

      setData({
        runs: result.runs ?? [],
        steps: result.steps ?? [],
        agents: result.agents ?? [],
        models: result.models ?? [],
        claims: result.claims ?? [],
        claimSources: result.claimSources ?? [],
      });

      setError("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not refresh execution information."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void refresh(false);
    }, 0);

    const interval = window.setInterval(() => {
      void refresh();
    }, 5000);

    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [refresh]);

  function handleCancel(runId: string) {
    const confirmed = window.confirm(
      "Request cancellation of this orchestration run?"
    );

    if (!confirmed) return;

    setMessage("");

    startTransition(async () => {
      const result = await cancelRun(runId);

      if (result.error) {
        setError(result.error);
        return;
      }

      setMessage(result.message ?? "Cancellation requested.");
      await refresh();
    });
  }

  function handleRetry(runId: string) {
    const confirmed = window.confirm(
      "Create a new execution run using the original agent selection?"
    );

    if (!confirmed) return;

    setMessage("");

    startTransition(async () => {
      const result = await retryRun(runId);

      if (result.error) {
        setError(result.error);
        return;
      }

      setMessage(result.message ?? "Retry queued successfully.");
      await refresh();
    });
  }

  function getProgress(runId: string) {
    const steps = data.steps.filter((step) => step.run_id === runId);

    const completed = steps.filter(
      (step) => step.status === "completed"
    ).length;

    const total = steps.length;

    return {
      completed,
      total,
      percentage:
        total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  }

  function getAgentName(agentId: string | null) {
    if (!agentId) return "Orchestrator";

    return (
      data.agents.find((agent) => agent.id === agentId)?.name ??
      "Unavailable agent"
    );
  }

  function getModelName(modelId: string | null) {
    if (!modelId) return "Not recorded";

    const model = data.models.find((item) => item.id === modelId);

    return model
      ? `${model.display_name} (${model.provider})`
      : "Model configuration unavailable";
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-500">
        Loading execution monitoring...
      </div>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">
            Execution monitoring
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Run status and agent progress refresh automatically every five
            seconds.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refresh(true)}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Refresh now
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            label: "Queued",
            value: data.runs.filter((run) => run.status === "queued").length,
          },
          {
            label: "Running",
            value: data.runs.filter((run) => run.status === "running").length,
          },
          {
            label: "Completed",
            value: data.runs.filter((run) => run.status === "completed").length,
          },
          {
            label: "Failed",
            value: data.runs.filter((run) => run.status === "failed").length,
          },
          {
            label: "Cancelled",
            value: data.runs.filter((run) => run.status === "cancelled").length,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-gray-200 bg-white p-4"
          >
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {data.runs.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-500">
          No execution runs are available yet.
        </div>
      ) : (
        <div className="space-y-4">
          {data.runs.map((run) => {
            const progress = getProgress(run.id);
            const steps = data.steps.filter(
              (step) => step.run_id === run.id
            );
            const runClaims = data.claims.filter(
              (claim) => claim.run_id === run.id
            );
            const isExpanded = expandedRun === run.id;

            const canCancel =
              ["queued", "running"].includes(run.status) &&
              !run.cancel_requested;

            const canRetry = ["failed", "cancelled"].includes(run.status);

            return (
              <article
                key={run.id}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white"
              >
                <div className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900">
                        {run.orchestration_mode} orchestration
                      </p>
                      <p className="mt-1 break-all text-xs text-gray-500">
                        Run ID: {run.id}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        Created: {formatDate(run.created_at)}
                      </p>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle(run.status)}`}
                    >
                      {run.status}
                    </span>
                  </div>

                  <div>
                    <div className="mb-2 flex justify-between text-xs text-gray-600">
                      <span>Execution progress</span>
                      <span>
                        {progress.completed}/{progress.total} steps completed
                      </span>
                    </div>

                    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${progress.percentage}%` }}
                      />
                    </div>
                  </div>

                  {run.cancel_requested && run.status === "running" && (
                    <p className="text-sm text-amber-700">
                      Cancellation requested. Waiting for the current
                      execution checkpoint.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRun(isExpanded ? null : run.id)
                      }
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                      {isExpanded ? "Hide details" : "View details"}
                    </button>

                    {canCancel && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleCancel(run.id)}
                        className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        {run.cancel_requested ? "Cancellation requested" : "Cancel run"}
                      </button>
                    )}

                    {canRetry && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleRetry(run.id)}
                        className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        Retry as new run
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="space-y-5 border-t border-gray-100 pt-5">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-gray-500">Started</p>
                          <p className="mt-1 text-sm text-gray-800">
                            {formatDate(run.started_at)}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-gray-500">Completed</p>
                          <p className="mt-1 text-sm text-gray-800">
                            {formatDate(run.completed_at)}
                          </p>
                        </div>
                      </div>

                      {run.error_message && (
                        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                          <h3 className="text-sm font-semibold text-red-800">
                            Run error
                          </h3>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-red-700">
                            {run.error_message}
                          </p>
                        </div>
                      )}

                      <div>
                        <h3 className="mb-3 font-semibold text-gray-900">
                          Individual agent execution steps
                        </h3>

                        {steps.length === 0 ? (
                          <p className="text-sm text-gray-500">
                            No execution steps have been recorded.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {steps.map((step) => (
                              <div
                                key={step.id}
                                className="rounded-lg border border-gray-200 p-4"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <p className="font-medium text-gray-900">
                                      {step.sequence_number}.{" "}
                                      {getAgentName(step.agent_id)}
                                    </p>
                                    <p className="mt-1 text-xs text-gray-500">
                                      Role: {step.step_role}
                                    </p>
                                  </div>

                                  <span
                                    className={`rounded-full px-2 py-1 text-xs font-medium ${statusStyle(step.status)}`}
                                  >
                                    {step.status}
                                  </span>
                                </div>

                                <p className="mt-2 text-xs text-gray-500">
                                  Model: {getModelName(step.model_config_id)}
                                </p>

                                <p className="mt-1 text-xs text-gray-500">
                                  Completed: {formatDate(step.completed_at)}
                                </p>

                                {step.error_message && (
                                  <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                                    {step.error_message}
                                  </div>
                                )}

                                {step.output_text && (
                                  <details className="mt-3">
                                    <summary className="cursor-pointer text-sm font-medium text-emerald-800">
                                      View agent output
                                    </summary>
                                    <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
                                      {step.output_text}
                                    </pre>
                                  </details>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {runClaims.length > 0 && (
                        <div>
                          <h3 className="mb-3 font-semibold text-gray-900">
                            Extracted research claims ({runClaims.length})
                          </h3>

                          <div className="mb-3 flex flex-wrap gap-2 text-xs">
                            {[
                              {
                                label: "Supported",
                                value: runClaims.filter(
                                  (c) => c.verification_status === "supported"
                                ).length,
                                style: "bg-emerald-100 text-emerald-800",
                              },
                              {
                                label: "Partial",
                                value: runClaims.filter(
                                  (c) =>
                                    c.verification_status ===
                                    "partially_supported"
                                ).length,
                                style: "bg-blue-100 text-blue-800",
                              },
                              {
                                label: "Needs review",
                                value: runClaims.filter(
                                  (c) =>
                                    c.verification_status === "needs_review"
                                ).length,
                                style: "bg-amber-100 text-amber-800",
                              },
                              {
                                label: "Unverified",
                                value: runClaims.filter(
                                  (c) => c.verification_status === "unverified"
                                ).length,
                                style: "bg-gray-100 text-gray-700",
                              },
                              {
                                label: "Contradicted",
                                value: runClaims.filter(
                                  (c) =>
                                    c.verification_status === "contradicted"
                                ).length,
                                style: "bg-red-100 text-red-800",
                              },
                            ].map((badge) => (
                              <span
                                key={badge.label}
                                className={`rounded-full px-2.5 py-1 font-medium ${badge.style}`}
                              >
                                {badge.label}: {badge.value}
                              </span>
                            ))}
                          </div>

                          <details className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                            <summary className="cursor-pointer text-sm font-medium text-emerald-900">
                              Inspect claims and exact source excerpts
                            </summary>

                            <div className="mt-3 space-y-3">
                              {runClaims.map((claim) => {
                                const links = data.claimSources.filter(
                                  (link) => link.claim_id === claim.id
                                );

                                return (
                                  <div
                                    key={claim.id}
                                    className="rounded-lg border border-gray-200 bg-white p-3"
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <p className="flex-1 text-sm font-medium text-gray-900">
                                        {claim.claim_text}
                                      </p>
                                      <div className="flex flex-wrap gap-1.5">
                                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                                          {claim.claim_type}
                                        </span>
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${claimStatusStyle(claim.verification_status)}`}
                                        >
                                          {claim.verification_status}
                                        </span>
                                      </div>
                                    </div>

                                    {claim.verification_notes && (
                                      <p className="mt-2 text-xs text-gray-600">
                                        {claim.verification_notes}
                                      </p>
                                    )}

                                    {links.length === 0 ? (
                                      <p className="mt-2 text-xs italic text-amber-700">
                                        No exact source excerpt linked.
                                      </p>
                                    ) : (
                                      <div className="mt-2 space-y-2">
                                        {links.map((link) => (
                                          <div
                                            key={link.id}
                                            className={`rounded border p-2 text-xs ${supportTypeStyle(link.support_type)}`}
                                          >
                                            <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
                                              <span>
                                                {link.source?.title ??
                                                  "Registered source"}
                                                {link.source?.organisation
                                                  ? ` (${link.source.organisation})`
                                                  : ""}
                                              </span>
                                              <span>
                                                {link.support_type} · source:{" "}
                                                {link.source
                                                  ?.verification_status ??
                                                  "unknown"}
                                              </span>
                                            </div>
                                            <blockquote className="mt-1 border-l-2 border-current/40 pl-2 italic">
                                              &ldquo;{link.evidence_excerpt}
                                              &rdquo;
                                            </blockquote>
                                            {link.source?.source_url && (
                                              <a
                                                href={link.source.source_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="mt-1 inline-block underline"
                                              >
                                                Open original source
                                              </a>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </details>
                        </div>
                      )}

                      {run.final_output && (
                        <div>
                          <h3 className="font-semibold text-gray-900">
                            Consolidated research draft
                          </h3>

                          <p className="mt-1 text-xs text-amber-700">
                            Draft only — requires human editorial review.
                          </p>

                          <pre className="mt-3 max-h-[500px] overflow-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-4 text-sm text-gray-700">
                            {run.final_output}
                          </pre>
                          {run.status === "completed" && run.output_status === "draft" && (
                            <form action={createPublicationFromResearchRun} className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                              <input type="hidden" name="run_id" value={run.id} />
                              <label className="grid gap-1 text-xs font-semibold text-emerald-950">
                                Publication field
                                <select name="category" required defaultValue="" className="min-w-48 rounded border border-emerald-300 bg-white px-3 py-2 text-sm">
                                  <option value="" disabled>Select field</option>
                                  <option value="tourism">Tourism</option>
                                  <option value="hospitality">Hospitality</option>
                                  <option value="aviation">Aviation</option>
                                </select>
                              </label>
                              <button type="submit" className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900">
                                Send to Editorial Review
                              </button>
                              <p className="basis-full text-xs leading-relaxed text-emerald-950">
                                The original run remains unchanged. Claim statuses and evidence excerpts are carried into Editorial Review. Editorial approval and publication remain separate human actions.
                              </p>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
