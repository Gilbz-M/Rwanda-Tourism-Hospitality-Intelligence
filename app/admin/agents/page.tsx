import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  createAgent,
  updateAgent,
  toggleAgent,
  createAgentTask,
} from "./actions";

type Agent = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  department: string;
  instructions: string;
  model_provider: string;
  model_name: string | null;
  temperature: number;
  max_tokens: number;
  is_enabled: boolean;
  created_at: string;
};

type Task = {
  id: string;
  agent_id: string | null;
  title: string;
  task_type: string;
  instructions: string;
  status: string;
  generated_output: string | null;
  output_status: string;
  error_message: string | null;
  created_at: string;
};

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";
const primaryButton =
  "rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900";
const secondaryButton =
  "rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50";

function Field({
  label,
  name,
  required = false,
  defaultValue,
  type = "text",
}: {
  label: string;
  name: string;
  required?: boolean;
  defaultValue?: string | number;
  type?: string;
}) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <input
        className={inputClass}
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
      />
    </label>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      {children}
    </div>
  );
}

export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const [
    { data: agents, error: agentError },
    { data: tasks, error: taskError },
  ] = await Promise.all([
    supabase
      .from("ai_agents")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("ai_agent_tasks")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const agentList = (agents || []) as Agent[];
  const taskList = (tasks || []) as Task[];
  const enabledCount = agentList.filter((agent) => agent.is_enabled).length;
  const draftCount = taskList.filter((task) => task.status === "draft").length;

  const notice = params.created === "disabled"
    ? "AI agent saved disabled because no enabled matching model and connected provider are available. Configure them before enabling the agent."
    : params.created
      ? "AI agent created and enabled successfully."
      : params.updated === "disabled"
        ? "Agent configuration updated and automatically disabled because its matching model or provider is unavailable."
        : params.updated
          ? "Agent configuration updated successfully."
          : params.task_created
            ? "Task saved successfully as a draft. No AI execution has occurred."
            : "";

  return (
    <div className="space-y-8 pb-12">
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest text-emerald-800">
          Administration and automation
        </p>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="mt-2 text-3xl font-bold text-gray-900">
            AI Agent Centre
          </h1>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/zeus"
              className="rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100"
            >
              ⚡ Open Zeus
            </Link>
            <Link
              href="/admin/agents/orchestration"
              className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Multi-Agent Orchestration
            </Link>
          </div>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Configure specialist AI agents, manage their instructions and models,
          and prepare research and editorial tasks from one secure workspace.
        </p>
      </div>

      {notice && <Notice>{notice}</Notice>}

      {(agentError || taskError) && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Could not load AI Agent Centre data:{" "}
          {agentError?.message || taskError?.message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Registered agents</p>
          <p className="mt-2 text-3xl font-bold text-gray-900">{agentList.length}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Enabled agents</p>
          <p className="mt-2 text-3xl font-bold text-emerald-800">{enabledCount}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Tasks saved as drafts</p>
          <p className="mt-2 text-3xl font-bold text-amber-700">{draftCount}</p>
        </div>
      </div>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="font-semibold text-amber-950">Human approval safeguard</h2>
        <p className="mt-1 text-sm text-amber-900">
          AI-generated research and publication content must remain drafts.
          Agents cannot approve or publish content. Human editorial review and
          explicit publication authorisation are mandatory.
        </p>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-bold text-gray-900">Register a new AI agent</h2>
        <p className="mt-1 text-sm text-gray-500">
          Define the agent&apos;s purpose, responsibilities, instructions and model assignment.
        </p>

        <form action={createAgent} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Agent name" name="name" required />
            <label className="block">
              <span className={labelClass}>Department</span>
              <select className={inputClass} name="department" defaultValue="research">
                <option value="research">Research</option>
                <option value="tourism">Tourism</option>
                <option value="hospitality">Hospitality</option>
                <option value="aviation">Aviation</option>
                <option value="editorial">Editorial</option>
                <option value="data_analysis">Data analysis</option>
                <option value="dissertation">Dissertation assistance</option>
              </select>
            </label>
            <label className="block">
              <span className={labelClass}>AI provider</span>
              <select className={inputClass} name="model_provider" defaultValue="" required>
                <option value="" disabled>Select a supported provider</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="google">Google</option>
                <option value="ollama">Ollama</option>
              </select>
            </label>
            <Field label="Model name" name="model_name" />
            <Field label="Temperature (0â€“2)" name="temperature" type="number" defaultValue="0.3" />
            <Field label="Maximum output tokens" name="max_tokens" type="number" defaultValue="4000" />
          </div>

          <label className="block">
            <span className={labelClass}>Agent description</span>
            <textarea
              className={inputClass}
              name="description"
              rows={2}
              placeholder="Explain the agent's purpose and responsibilities."
            />
          </label>

          <label className="block">
            <span className={labelClass}>Agent instructions</span>
            <textarea
              className={inputClass}
              name="instructions"
              rows={7}
              required
              placeholder="Define research rules, evidence standards, scope, output structure and restrictions."
            />
          </label>

          <button type="submit" className={primaryButton}>Create AI agent</button>
        </form>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Registered AI agents</h2>
          <p className="mt-1 text-sm text-gray-500">
            Configure existing agents and control whether they are enabled.
          </p>
        </div>

        {agentList.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
            <p className="font-medium text-gray-800">No AI agents registered yet.</p>
            <p className="mt-1 text-sm text-gray-500">
              Create your first agent using the form above.
            </p>
          </div>
        ) : (
          agentList.map((agent) => (
            <details
              key={agent.id}
              className="rounded-xl border border-gray-200 bg-white"
            >
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-5">
                <div>
                  <h3 className="font-semibold text-gray-900">{agent.name}</h3>
                  <p className="mt-1 text-sm text-gray-500">
                    {agent.department} Â· {agent.model_provider}
                    {agent.model_name ? ` Â· ${agent.model_name}` : ""}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  agent.is_enabled
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-gray-100 text-gray-600"
                }`}>
                  {agent.is_enabled ? "Enabled" : "Disabled"}
                </span>
              </summary>

              <div className="space-y-5 border-t border-gray-100 p-5">
                <form action={updateAgent} className="space-y-4">
                  <input type="hidden" name="id" value={agent.id} />

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Agent name" name="name" required defaultValue={agent.name} />
                    <label className="block">
                      <span className={labelClass}>Department</span>
                      <select className={inputClass} name="department" defaultValue={agent.department}>
                        <option value="research">Research</option>
                        <option value="tourism">Tourism</option>
                        <option value="hospitality">Hospitality</option>
                        <option value="aviation">Aviation</option>
                        <option value="editorial">Editorial</option>
                        <option value="data_analysis">Data analysis</option>
                        <option value="dissertation">Dissertation assistance</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className={labelClass}>AI provider</span>
                      <select className={inputClass} name="model_provider" defaultValue={agent.model_provider}>
                        <option value="openai">OpenAI</option>
                        <option value="anthropic">Anthropic</option>
                        <option value="google">Google</option>
                        <option value="ollama">Ollama</option>
                        {!['google', 'openai', 'anthropic', 'ollama'].includes(agent.model_provider) && (
                          <option value={agent.model_provider}>
                            Unsupported existing provider ({agent.model_provider})
                          </option>
                        )}
                      </select>
                    </label>
                    <Field label="Model name" name="model_name" defaultValue={agent.model_name || ""} />
                    <Field label="Temperature" name="temperature" type="number" defaultValue={agent.temperature} />
                    <Field label="Maximum output tokens" name="max_tokens" type="number" defaultValue={agent.max_tokens} />
                  </div>

                  <label className="block">
                    <span className={labelClass}>Description</span>
                    <textarea className={inputClass} name="description" rows={2} defaultValue={agent.description || ""} />
                  </label>

                  <label className="block">
                    <span className={labelClass}>Agent instructions</span>
                    <textarea className={inputClass} name="instructions" rows={7} required defaultValue={agent.instructions} />
                  </label>

                  <button type="submit" className={primaryButton}>Save agent configuration</button>
                </form>

                <form action={toggleAgent}>
                  <input type="hidden" name="id" value={agent.id} />
                  <input type="hidden" name="enabled" value={String(!agent.is_enabled)} />
                  <button type="submit" className={secondaryButton}>
                    {agent.is_enabled ? "Disable agent" : "Enable agent"}
                  </button>
                </form>
              </div>
            </details>
          ))
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-bold text-gray-900">Create an agent task</h2>
        <p className="mt-1 text-sm text-gray-500">
          Prepare a draft for an enabled agent. To run it, queue the task
          through Multi-Agent Orchestration; generated output remains a draft
          for human review.
        </p>

        <form action={createAgentTask} className="mt-5 space-y-4">
          <Field label="Task title" name="title" required />

          <label className="block">
            <span className={labelClass}>Assign agent</span>
            <select className={inputClass} name="agent_id" required defaultValue="">
              <option value="" disabled>Select an enabled agent</option>
              {agentList.filter((agent) => agent.is_enabled).map((agent) => (
                <option key={agent.id} value={agent.id}>{agent.name}</option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className={labelClass}>Task type</span>
            <select className={inputClass} name="task_type" defaultValue="research">
              <option value="research">Research</option>
              <option value="analysis">Analysis</option>
              <option value="writing">Writing</option>
              <option value="fact_checking">Fact checking</option>
              <option value="data_analysis">Data analysis</option>
            </select>
          </label>

          <label className="block">
            <span className={labelClass}>Task instructions</span>
            <textarea
              className={inputClass}
              name="instructions"
              rows={6}
              required
              placeholder="Describe the research question, scope, expected evidence and deliverables."
            />
          </label>

          <button
            type="submit"
            disabled={enabledCount === 0}
            className={primaryButton}
          >
            Save task as draft
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-bold text-gray-900">Task history</h2>
        <p className="mt-1 text-sm text-gray-500">
          The latest 30 task records.
        </p>

        {taskList.length === 0 ? (
          <p className="mt-5 rounded-lg bg-gray-50 p-6 text-center text-sm text-gray-500">
            No tasks have been created yet.
          </p>
        ) : (
          <div className="mt-5 space-y-3">
            {taskList.map((task) => {
              const agent = agentList.find((item) => item.id === task.agent_id);

              return (
                <article key={task.id} className="rounded-lg border border-gray-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-gray-900">{task.title}</h3>
                      <p className="mt-1 text-sm text-gray-500">
                        {agent?.name || "Agent unavailable"} Â· {task.task_type}
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                      {task.status}
                    </span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm text-gray-600">
                    {task.instructions}
                  </p>
                  <p className="mt-3 text-xs font-semibold text-amber-800">
                    Output status: {task.output_status}
                  </p>
                  {task.generated_output && (
                    <details className="mt-3 rounded-lg bg-gray-50 p-3">
                      <summary className="cursor-pointer text-sm font-medium">
                        View saved output
                      </summary>
                      <p className="mt-3 whitespace-pre-wrap text-sm text-gray-700">
                        {task.generated_output}
                      </p>
                    </details>
                  )}
                  {task.error_message && (
                    <p className="mt-3 text-sm text-red-700">
                      {task.error_message}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="text-sm text-gray-500">
        <Link href="/admin" className="text-emerald-800 underline">
          Return to Admin Overview
        </Link>
      </div>
    </div>
  );
}
