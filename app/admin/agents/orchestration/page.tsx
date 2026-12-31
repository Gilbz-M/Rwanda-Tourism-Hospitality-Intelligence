import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import OrchestrationForm from "./orchestration-form";
import RunMonitor from "@/components/admin/agents/run-monitor";

export default async function OrchestrationPage() {
  const supabase = await createClient();

  const [
    { data: agents, error: agentsError },
    { data: tasks, error: tasksError },
  ] = await Promise.all([
    supabase
      .from("ai_agents")
      .select("id, name, department")
      .eq("is_enabled", true)
      .order("name"),

    supabase
      .from("ai_agent_tasks")
      .select("id, title, status")
      .in("status", ["draft", "failed"])
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/admin/agents"
          className="text-sm text-gray-500 hover:text-gray-900"
        >
          AI Agent Centre
        </Link>

        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          Multi-Agent Orchestration
        </h1>

        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Coordinate multiple AI agents to research, analyse, challenge
          findings and prepare consolidated research drafts.
        </p>
      </div>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="font-semibold text-gray-900">Sequential</h2>
          <p className="mt-2 text-sm text-gray-600">
            Agents work one after another. Each agent can build on the
            previous agent&apos;s findings.
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="font-semibold text-gray-900">Parallel</h2>
          <p className="mt-2 text-sm text-gray-600">
            Agents independently investigate the task at the same time.
            Their contributions are consolidated afterwards.
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="font-semibold text-gray-900">Debate</h2>
          <p className="mt-2 text-sm text-gray-600">
            Agents produce independent analyses, critique findings and
            contribute to a consolidated research draft.
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Start an orchestration
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Select a research task, collaboration strategy and enabled
            agents.
          </p>
        </div>

        {agentsError || tasksError ? (
          <p className="text-sm text-red-600">
            Could not load the available agents or tasks. Please check
            your database permissions and try again.
          </p>
        ) : (
          <OrchestrationForm
            agents={agents ?? []}
            tasks={tasks ?? []}
          />
        )}
      </section>

      <section>
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Execution monitoring
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Monitor active and previous runs, inspect agent contributions,
            review errors, cancel active runs or retry unsuccessful runs.
          </p>
        </div>

        <RunMonitor />
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="font-semibold text-amber-900">
          Editorial and publication safeguards
        </h2>

        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-amber-900">
          <li>
            All AI-generated research and publication content remains a draft.
          </li>
          <li>
            AI agents cannot approve, publish or independently authorise
            publication.
          </li>
          <li>
            Human editorial review and explicit publication authorisation
            remain mandatory.
          </li>
          <li>
            Generated claims, sources and citations must be verified before
            approval.
          </li>
        </ul>
      </section>
    </div>
  );
}
