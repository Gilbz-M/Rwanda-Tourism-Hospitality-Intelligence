import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createModel, toggleModel, deleteModel } from "./actions";


type ModelConfig = {
  id: string;
  provider: string;
  display_name: string;
  model_name: string;
  access_mode: string;
  is_enabled: boolean;
  priority: number;
  max_tokens: number;
  created_at: string;
};

const providerNames: Record<string, string> = {
  google: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
  ollama: "Ollama",
};

export default async function ModelManagementPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) notFound();
  const { data: isSuperAdmin, error: permissionError } =
    await supabase.rpc("is_super_admin");
  if (permissionError || isSuperAdmin !== true) notFound();

  const { data: models, error } = await supabase
    .from("ai_model_configs")
    .select("*")
    .order("priority", { ascending: true })
    .order("created_at", { ascending: false });

  const modelList = (models || []) as ModelConfig[];

  return (
    <main className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
            AI Agent Centre
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            Model Management
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Register and manage the AI models that can participate in
            collaborative research tasks.
          </p>
        </div>
        <Link
          href="/admin/agents"
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Back to Agents
        </Link>
      </div>

      {params.success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {params.success}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          Could not load model configurations: {error.message}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">
          Register an AI model
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Add a provider and model before assigning it to collaboration tasks.
          New models are disabled until you enable them.
        </p>

        <form action={createModel} className="mt-6 grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm font-medium text-slate-700">
            AI provider
            <select
              name="provider"
              required
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5"
            >
              <option value="google">Google Gemini</option>
              <option value="openai">OpenAI GPT</option>
              <option value="anthropic">Anthropic Claude</option>
              <option value="ollama">Ollama – Local models</option>
            </select>
          </label>

          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Display name
            <input
              name="display_name"
              required
              maxLength={100}
              placeholder="Gemini Research Model"
              className="rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>

          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Exact model identifier
            <input
              name="model_name"
              required
              maxLength={150}
              placeholder="Enter the provider's model ID"
              className="rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>

          <p className="self-center text-sm text-slate-600">
            Connection mode is selected from the provider: Ollama uses local
            mode; hosted providers use their API.
          </p>

          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Priority (1 = highest)
            <input
              name="priority"
              type="number"
              min="1"
              max="1000"
              defaultValue="100"
              required
              className="rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>

          <label className="grid gap-2 text-sm font-medium text-slate-700">
            Maximum output tokens
            <input
              name="max_tokens"
              type="number"
              min="100"
              max="32000"
              defaultValue="4000"
              required
              className="rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Register model
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Registered models
          </h2>
          <p className="text-sm text-slate-500">
            {modelList.length} model configuration(s) registered.
          </p>
        </div>

        {modelList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="font-semibold text-slate-700">
              No models registered yet.
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Register your first model using the form above.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {modelList.map((model) => (
              <article
                key={model.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      {model.display_name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {providerNames[model.provider] || model.provider}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      model.is_enabled
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {model.is_enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-slate-500">Model ID</dt>
                    <dd className="mt-1 break-all font-medium text-slate-800">
                      {model.model_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Connection</dt>
                    <dd className="mt-1 font-medium text-slate-800">
                      {model.access_mode === "local" ? "Local" : "API"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Priority</dt>
                    <dd className="mt-1 font-medium text-slate-800">
                      {model.priority}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Maximum tokens</dt>
                    <dd className="mt-1 font-medium text-slate-800">
                      {model.max_tokens.toLocaleString()}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  <form action={toggleModel}>
                    <input type="hidden" name="id" value={model.id} />
                    <input
                      type="hidden"
                      name="enabled"
                      value={String(!model.is_enabled)}
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                    >
                      {model.is_enabled ? "Disable model" : "Enable model"}
                    </button>
                  </form>

                  <form action={deleteModel}>
                    <input type="hidden" name="id" value={model.id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      Delete model
                    </button>
                  </form>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="font-bold text-amber-900">
          Connection security notice
        </h2>
        <p className="mt-2 text-sm leading-6 text-amber-900">
          A model configuration is usable only when its provider connection is
          separately configured, tested and enabled. Provider credentials are
          stored encrypted on the server. Never enter API keys in model names,
          descriptions or other public-facing fields.
        </p>
      </section>
    </main>
  );
}
