
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { startOrchestration } from "./actions";

type Agent = {
  id: string;
  name: string;
  department: string | null;
};

type Task = {
  id: string;
  title: string;
  status: string;
};

type Props = {
  agents: Agent[];
  tasks: Task[];
};

export default function OrchestrationForm({ agents, tasks }: Props) {
  const router = useRouter();

  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [mode, setMode] = useState("sequential");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function toggleAgent(agentId: string) {
    setSelectedAgents((current) => {
      if (current.includes(agentId)) {
        return current.filter((id) => id !== agentId);
      }

      if (current.length >= 8) {
        setError("You can select a maximum of eight agents.");
        return current;
      }

      setError("");
      return [...current, agentId];
    });
  }

  async function handleSubmit(formData: FormData) {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const result = await startOrchestration(formData);

      if ("error" in result) {
        setError(result.error ?? "Orchestration could not be started.");
        return;
      }

      setMessage(
  result.message ?? "Orchestration queued successfully. Its output will remain a draft."
);
      setSelectedAgents([]);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while starting orchestration."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form action={handleSubmit} className="mt-6 space-y-6">
      {/* Research task */}
      <div>
        <label
          htmlFor="task_id"
          className="mb-2 block text-sm font-semibold text-gray-800"
        >
          Select research task
        </label>

        <select
          id="task_id"
          name="task_id"
          required
          defaultValue=""
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-800 outline-none focus:border-emerald-600"
        >
          <option value="" disabled>
            Choose a draft or failed task
          </option>

          {tasks.map((task) => (
            <option key={task.id} value={task.id}>
              {task.title} ({task.status})
            </option>
          ))}
        </select>

        {tasks.length === 0 && (
          <p className="mt-2 text-sm text-amber-700">
            No draft or failed tasks are currently available. Create a task
            in the AI Agent Centre first.
          </p>
        )}
      </div>

      {/* Collaboration mode */}
      <div>
        <label
          htmlFor="collaboration_mode"
          className="mb-2 block text-sm font-semibold text-gray-800"
        >
          Collaboration strategy
        </label>

        <select
          id="collaboration_mode"
          name="collaboration_mode"
          value={mode}
          onChange={(event) => setMode(event.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-800 outline-none focus:border-emerald-600"
        >
          <option value="sequential">Sequential collaboration</option>
          <option value="parallel">Parallel collaboration</option>
          <option value="debate">Debate and critique</option>
        </select>
      </div>

      {/* Agent selection */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-gray-800">
              Select participating agents
            </h3>

            <p className="mt-1 text-xs text-gray-500">
              Select between one and eight enabled agents.
            </p>
          </div>

          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
            {selectedAgents.length} / 8 selected
          </span>
        </div>

        {agents.length === 0 ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            No enabled agents are available. Enable or create agents in the AI
            Agent Centre first.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {agents.map((agent) => {
              const checked = selectedAgents.includes(agent.id);

              return (
                <label
                  key={agent.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition ${
                    checked
                      ? "border-emerald-600 bg-emerald-50"
                      : "border-gray-200 bg-white hover:border-gray-400"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="agent_ids"
                    value={agent.id}
                    checked={checked}
                    onChange={() => toggleAgent(agent.id)}
                    className="mt-1 h-4 w-4 accent-emerald-700"
                  />

                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-900">
                      {agent.name}
                    </span>

                    <span className="mt-1 block text-xs text-gray-500">
                      {agent.department || "General research"}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* Human review notice */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm font-semibold text-amber-900">
          Mandatory human review
        </p>

        <p className="mt-1 text-sm text-amber-800">
          Generated research will remain a draft. The AI agents cannot approve
          or publish it.
        </p>
      </div>

      {/* Feedback */}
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

      {/* Submit */}
      <button
        type="submit"
        disabled={
          loading ||
          agents.length === 0 ||
          tasks.length === 0 ||
          selectedAgents.length === 0
        }
        className="w-full rounded-lg bg-emerald-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {loading ? "Starting orchestration..." : "Start AI orchestration"}
      </button>
    </form>
  );
}
