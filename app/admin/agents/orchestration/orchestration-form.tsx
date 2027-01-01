"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startOrchestration } from "./actions";

type Agent = { id: string; name: string; department: string | null };
type Task = { id: string; title: string; status: string };

type Props = { agents: Agent[]; tasks: Task[] };

export default function OrchestrationForm({ agents, tasks }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const selectedAgents = agents.slice(0, 8);

  async function handleSubmit(formData: FormData) {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await startOrchestration(formData);
      if ("error" in result) {
        setError(result.error ?? "Research could not be started.");
        return;
      }
      setMessage(result.message ?? "Research has been queued. Results will remain a draft.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Research could not be started.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form action={handleSubmit} className="mt-6 space-y-5">
      <input type="hidden" name="collaboration_mode" value="sequential" />
      {selectedAgents.map((agent) => (
        <input key={agent.id} type="hidden" name="agent_ids" value={agent.id} />
      ))}

      <div>
        <label htmlFor="task_id" className="mb-2 block text-sm font-semibold text-gray-800">
          Research topic
        </label>
        <select
          id="task_id"
          name="task_id"
          required
          defaultValue=""
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-800 outline-none focus:border-emerald-600"
        >
          <option value="" disabled>Choose a research request</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id}>{task.title}</option>
          ))}
        </select>
        {tasks.length === 0 && (
          <p className="mt-2 text-sm text-amber-700">
            No research tasks are waiting. Accept a request or create a task first.
          </p>
        )}
      </div>

      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <p className="text-sm font-semibold text-gray-800">Automatic research team</p>
        <p className="mt-1 text-sm text-gray-600">
          {selectedAgents.length} enabled specialist{selectedAgents.length === 1 ? "" : "s"} will work together in the background. The system chooses the standard research workflow automatically.
        </p>
        {agents.length > 8 && (
          <p className="mt-2 text-xs text-amber-700">
            The workflow uses the first 8 enabled specialists. Additional agents remain available for administrator configuration.
          </p>
        )}
        {agents.length === 0 && (
          <p className="mt-2 text-sm text-amber-700">No enabled AI specialists are available. An administrator must enable a working research team.</p>
        )}
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm text-amber-900">
          AI prepares research only. A human must review and approve any publication.
        </p>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}

      <button
        type="submit"
        disabled={loading || agents.length === 0 || tasks.length === 0}
        className="w-full rounded-lg bg-emerald-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {loading ? "Starting research…" : "Start research"}
      </button>
    </form>
  );
}
