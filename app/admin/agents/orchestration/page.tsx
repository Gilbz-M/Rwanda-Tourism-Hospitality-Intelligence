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
        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          Research Activity
        </h1>

        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Track research progress and review completed research drafts.
        </p>
      </div>

      <details className="rounded-xl border border-gray-200 bg-white p-5">
        <summary className="cursor-pointer text-sm font-semibold text-gray-800">
          Manual research controls
        </summary>
        <div className="pt-4">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Start research manually
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Use this only for a draft task that has not already been started from Research Requests.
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
        </div>
      </details>

      <section>
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Research progress
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Research runs update automatically. Open a run only when you need to inspect an issue or retry failed work.
          </p>
        </div>

        <RunMonitor />
      </section>

      <details className="rounded-xl border border-gray-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-gray-700">Workflow safeguards</summary>
        <div className="pt-3">
            <div>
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
        </section
        </div>
      </details>>
    </div>
  );
}
