"use client";

import { useCallback, useEffect, useState } from "react";

type EnabledAgent = {
  id: string;
  name: string;
  department: string | null;
};

type Cycle = {
  id: string;
  objective: string;
  status: string;
  max_turns: number;
  max_agents: number;
  token_budget: number;
  tokens_used: number;
  summary: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
};

export default function ZeusCollaborationPanel() {
  const [objective, setObjective] = useState("");
  const [enabledAgents, setEnabledAgents] = useState<EnabledAgent[]>([]);
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [maxTurns, setMaxTurns] = useState(6);
  const [tokenBudget, setTokenBudget] = useState(8000);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/zeus/collaborate", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && data.success) {
        setCycles(data.cycles ?? []);
        const available = (data.enabledAgents ?? []) as EnabledAgent[];
        setEnabledAgents(available);
        setSelectedAgentIds((current) => {
          return current.filter((id) => available.some((agent) => agent.id === id));
        });
      }
    } catch {
      // Keep the last successfully loaded state.
    }
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
    };
  }, [refresh]);

  async function start() {
    if (objective.trim().length < 10 || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/zeus/collaborate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objective,
          ...(selectedAgentIds.length ? { agentIds: selectedAgentIds } : {}),
          maxAgents: selectedAgentIds.length || 3,
          maxTurns,
          tokenBudget,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Could not start collaboration.");
      setNotice(`Collaboration queued with ${data.cycle.selectedAgents.length} specialist(s).`);
      setObjective("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected collaboration error.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(cycleId: string) {
    setError("");
    try {
      const response = await fetch("/api/admin/zeus/collaborate", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycleId }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Could not cancel cycle.");
      setNotice("Cancellation requested.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel cycle.");
    }
  }

  return (
    <section className="rounded-xl border border-emerald-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-gray-900">Zeus AI Collaboration</h3>
          <p className="mt-1 text-xs text-gray-600">Start bounded, real-model discussions between Zeus and specialist agents.</p>
        </div>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">Human oversight</span>
      </div>

      <label className="mt-4 block text-xs font-semibold text-gray-700" htmlFor="zeus-collaboration-objective">Collaboration objective</label>
      <textarea
        id="zeus-collaboration-objective"
        value={objective}
        onChange={(event) => setObjective(event.target.value)}
        maxLength={3000}
        rows={4}
        placeholder="Example: Assess Rwanda's tourism investment outlook for 2024–2026. Identify evidence gaps, risks, and disagreements."
        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 outline-none focus:border-emerald-700"
      />

      <details className="mt-4 rounded-lg border border-gray-200 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-gray-700">Advanced coordination settings</summary>
        <div className="pt-3">
      <div className="mt-3">
        <p className="text-xs font-semibold text-gray-700">Specialists ({selectedAgentIds.length ? `${selectedAgentIds.length} selected` : "automatic objective match"})</p>
        {selectedAgentIds.length === 0 && (
          <p className="mt-1 text-xs text-gray-500">Zeus will rank enabled specialists by their configured role and instructions. Select agents below to override automatic matching.</p>
        )}
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {enabledAgents.map((agent) => (
            <label key={agent.id} className="flex items-start gap-2 rounded-lg border border-gray-200 p-2 text-xs text-gray-700">
              <input
                type="checkbox"
                checked={selectedAgentIds.includes(agent.id)}
                onChange={(event) => setSelectedAgentIds((current) =>
                  event.target.checked
                    ? (current.length < 6 ? [...current, agent.id] : current)
                    : current.filter((id) => id !== agent.id)
                )}
              />
              <span><strong>{agent.name}</strong><span className="block text-gray-500">{agent.department ?? "Specialist"}</span></span>
            </label>
          ))}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="text-xs text-gray-600">Agent turns
          <select value={maxTurns} onChange={(event) => setMaxTurns(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm text-gray-900">
            {[1,2,3,4,6,8,10,12,15,20,30].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-600">Token budget
          <select value={tokenBudget} onChange={(event) => setTokenBudget(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm text-gray-900">
            {[2000,4000,8000,12000,20000,30000,50000].map((n) => <option key={n} value={n}>{n.toLocaleString()}</option>)}
          </select>
        </label>
      </div>


        </div>
      </details>

      <button type="button" onClick={() => void start()} disabled={busy || objective.trim().length < 10 || enabledAgents.length === 0} className="mt-4 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">
        {busy ? "Queuing..." : "Start AI collaboration"}
      </button>

      {notice && <p className="mt-3 text-xs text-emerald-800">{notice}</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}

      <div className="mt-5 border-t border-gray-100 pt-4">
        <h4 className="text-xs font-bold uppercase tracking-wide text-gray-700">Recent collaboration cycles</h4>
        {cycles.length === 0 ? <p className="mt-2 text-xs text-gray-500">No collaboration cycles yet.</p> : (
          <ul className="mt-2 space-y-2">
            {cycles.map((cycle) => (
              <li key={cycle.id} className="rounded-lg border border-gray-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-800">{cycle.status.toUpperCase()}</span>
                  <span className="text-[11px] text-gray-500">{new Date(cycle.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-sm text-gray-800">{cycle.objective}</p>
                <p className="mt-2 text-[11px] text-gray-600">
                  {cycle.max_agents} specialist(s) · {cycle.max_turns} turns · {cycle.tokens_used.toLocaleString()}/{cycle.token_budget.toLocaleString()} tokens
                </p>
                {cycle.error_message && <p className="mt-2 text-xs text-red-700">{cycle.error_message}</p>}
                {cycle.summary && <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-emerald-800">{cycle.status === "failed" ? "View saved or partial result" : "View Zeus report"}</summary><pre className="mt-2 whitespace-pre-wrap text-xs text-gray-700">{cycle.summary}</pre></details>}
                {(cycle.status === "queued" || cycle.status === "running") && (
                  <button type="button" onClick={() => void cancel(cycle.id)} className="mt-2 rounded border border-red-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50">Cancel cycle</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
