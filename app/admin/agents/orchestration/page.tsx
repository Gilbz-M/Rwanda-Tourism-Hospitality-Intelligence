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
        <h1 className="text-2xl font-bold text-gray-900">Research Activity</h1>
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Follow research progress and open completed drafts for editing.
        </p>
      </div>

      <section>
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-gray-900">Research progress</h2>
          <p className="mt-1 text-sm text-gray-600">
            Progress updates automatically. Open a run only when you need to review its output or resolve an issue.
          </p>
        </div>
        <RunMonitor />
      </section>

      <details className="rounded-xl border border-gray-200 bg-white p-5">
        <summary className="cursor-pointer text-sm font-semibold text-gray-800">
          Manual research controls
        </summary>
        <div className="pt-4">
          <p className="mb-4 text-sm text-gray-600">
            For tasks that are not being coordinated through Zeus.
          </p>
          {agentsError || tasksError ? (
            <p className="text-sm text-red-600">
              Could not load the available agents or tasks. Please check your database permissions and try again.
            </p>
          ) : (
            <OrchestrationForm agents={agents ?? []} tasks={tasks ?? []} />
          )}
        </div>
      </details>

      <details className="rounded-xl border border-gray-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-gray-700">
          Workflow safeguards
        </summary>
        <div className="pt-3 text-sm text-gray-600">
          AI-generated research remains a draft. AI agents cannot approve or publish. Human editorial review and explicit publication authorisation remain mandatory.
        </div>
      </details>
    </div>
  );
}
