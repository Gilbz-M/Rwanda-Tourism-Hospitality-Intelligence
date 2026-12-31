
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  saveProviderCredentials,
  checkProviderConnection,
  toggleProvider,
  removeProvider,
} from "./actions";

type Provider = {
  provider: string;
  endpoint_url: string | null;
  connection_status: string;
  is_enabled: boolean;
  last_checked_at: string | null;
  last_error: string | null;
  has_api_key: boolean;
};

const providers = [
  {
    id: "google",
    name: "Google Gemini",
    description: "Gemini models through the Google API.",
  },
  {
    id: "openai",
    name: "OpenAI GPT",
    description: "GPT models through the OpenAI API.",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    description: "Claude models through the Anthropic API.",
  },
  {
    id: "ollama",
    name: "Ollama",
    description: "Models hosted on a separately reachable Ollama server.",
  },
];

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }

  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;

    const details = [
      record.code ? `Code: ${String(record.code)}` : null,
      record.message ? `Message: ${String(record.message)}` : null,
      record.details ? `Details: ${String(record.details)}` : null,
      record.hint ? `Hint: ${String(record.hint)}` : null,
    ].filter(Boolean);

    if (details.length > 0) return details.join(" | ");

    try {
      return JSON.stringify(error);
    } catch {
      return "An unknown database error occurred.";
    }
  }

  return String(error);
}

export default async function ProviderManagementPage({
  searchParams,
}: {
  searchParams: Promise<{
    saved?: string;
    checked?: string;
    failed?: string;
    removed?: string;
  }>;
}) {
  const params = await searchParams;

  // Provider credentials are privileged controls and are limited to Super Admins.
  const userSupabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await userSupabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: isSuperAdmin, error: profileError } =
    await userSupabase.rpc("is_super_admin");
  if (profileError) {
    console.error("[AI PROVIDER ACCESS] Super Admin check failed.");
    notFound();
  }
  if (isSuperAdmin !== true) notFound();

  // Use the service-role client only after Super Admin verification.
  let adminSupabase;

  try {
    adminSupabase = createAdminClient();
  } catch (error) {
    throw new Error(
      `Could not initialize the secure database client: ${describeError(error)}`
    );
  }

  // Read provider configuration on the server.
  const { data, error } = await adminSupabase
    .from("ai_provider_credentials")
    .select(
      "provider, endpoint_url, connection_status, is_enabled, last_checked_at, last_error, encrypted_api_key"
    );

  if (error) {
    const diagnostic = describeError(error);

    console.error("AI PROVIDER CONFIGURATION LOAD FAILED:", diagnostic);

    throw new Error(
      `Could not load AI provider configuration. ${diagnostic}`
    );
  }

  // Only expose whether a key exists, never the encrypted key itself.
  const configured = new Map<string, Provider>(
    (data || []).map((item) => [
      item.provider,
      {
        provider: item.provider,
        endpoint_url: item.endpoint_url,
        connection_status: item.connection_status,
        is_enabled: item.is_enabled,
        last_checked_at: item.last_checked_at,
        last_error: item.last_error,
        has_api_key: Boolean(item.encrypted_api_key),
      },
    ])
  );

  const notices = [
    params.saved
      ? "Provider credentials were saved in encrypted form."
      : null,
    params.checked
      ? "Provider connection verified successfully."
      : null,
    params.failed
      ? "Provider connection failed. Review its configuration."
      : null,
    params.removed
      ? "Provider configuration removed."
      : null,
  ].filter((notice): notice is string => Boolean(notice));

  return (
    <main className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
            AI Agent Centre
          </p>

          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            AI Provider Connections
          </h1>

          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Configure secure connections to external and locally hosted AI
            providers.
          </p>
        </div>

        <Link
          href="/admin/agents/models"
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Model Management
        </Link>
      </div>

      {notices.map((notice, index) => (
        <div
          key={index}
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {notice}
        </div>
      ))}

      <div className="grid gap-6 xl:grid-cols-2">
        {providers.map((provider) => {
          const item = configured.get(provider.id);
          const configuredProvider = Boolean(item);
          const status = item?.connection_status || "not_configured";

          return (
            <section
              key={provider.id}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {provider.name}
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    {provider.description}
                  </p>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    status === "connected"
                      ? "bg-emerald-100 text-emerald-800"
                      : status === "error"
                        ? "bg-red-100 text-red-800"
                        : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {status.replaceAll("_", " ")}
                </span>
              </div>

              <form
                action={saveProviderCredentials}
                className="mt-5 space-y-4"
              >
                <input
                  type="hidden"
                  name="provider"
                  value={provider.id}
                />

                {provider.id !== "ollama" && (
                  <label className="grid gap-2 text-sm font-medium text-slate-700">
                    API key

                    <input
                      type="password"
                      name="api_key"
                      autoComplete="new-password"
                      placeholder={
                        item?.has_api_key
                          ? "Leave blank to keep existing encrypted key"
                          : "Enter provider API key"
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2.5"
                    />

                    <span className="text-xs font-normal text-slate-500">
                      The key is encrypted on the server before it is saved.
                    </span>
                  </label>
                )}

                {provider.id === "ollama" && (
                  <label className="grid gap-2 text-sm font-medium text-slate-700">
                    Ollama server URL

                    <input
                      type="url"
                      name="endpoint_url"
                      defaultValue={item?.endpoint_url || ""}
                      placeholder="https://your-ollama-server.example"
                      className="rounded-lg border border-slate-300 px-3 py-2.5"
                    />

                    <span className="text-xs font-normal text-slate-500">
                      This must be reachable from the application server.
                    </span>
                  </label>
                )}

                {provider.id !== "ollama" && (
                  <input
                    type="hidden"
                    name="endpoint_url"
                    value=""
                  />
                )}

                <button
                  type="submit"
                  className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                >
                  Save provider configuration
                </button>
              </form>

              {configuredProvider && (
                <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                  {item?.last_checked_at && (
                    <p className="text-xs text-slate-500">
                      Last checked:{" "}
                      {new Date(item.last_checked_at).toLocaleString()}
                    </p>
                  )}

                  {item?.last_error && (
                    <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">
                      {item.last_error}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <form action={checkProviderConnection}>
                      <input
                        type="hidden"
                        name="provider"
                        value={provider.id}
                      />

                      <button
                        type="submit"
                        className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        Test connection
                      </button>
                    </form>

                    <form action={toggleProvider}>
                      <input
                        type="hidden"
                        name="provider"
                        value={provider.id}
                      />

                      <input
                        type="hidden"
                        name="enabled"
                        value={String(!item?.is_enabled)}
                      />

                      <button
                        type="submit"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {item?.is_enabled
                          ? "Disable provider"
                          : "Enable provider"}
                      </button>
                    </form>

                    <form action={removeProvider}>
                      <input
                        type="hidden"
                        name="provider"
                        value={provider.id}
                      />

                      <button
                        type="submit"
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="font-bold text-amber-900">
          Security and deployment notes
        </h2>

        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-amber-900">
          <li>
            Provider API keys are encrypted with AES-256-GCM before database
            storage.
          </li>
          <li>
            Credential database access is restricted to trusted server-side
            code.
          </li>
          <li>
            The encryption key and Supabase service-role key must remain
            private.
          </li>
          <li>
            Connection checks contact provider endpoints but do not generate
            research.
          </li>
          <li>
            Ollama must run on a server reachable by the application.
          </li>
          <li>
            AI-generated research remains draft content until human approval
            and separate publication authorisation.
          </li>
        </ul>
      </section>
    </main>
  );
}
