import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type Check = {
  name: string;
  state: "Configured" | "Missing" | "Invalid";
  detail: string;
};

function isSet(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function isAnySet(...names: string[]): boolean {
  return names.some(isSet);
}

function encryptionKeyState(): Check["state"] {
  const encoded = process.env.AI_CREDENTIALS_ENCRYPTION_KEY;
  if (!encoded) return "Missing";

  try {
    return Buffer.from(encoded, "base64").length === 32
      ? "Configured"
      : "Invalid";
  } catch {
    return "Invalid";
  }
}

function statusClass(state: Check["state"]): string {
  if (state === "Configured") return "bg-emerald-100 text-emerald-800";
  if (state === "Invalid") return "bg-red-100 text-red-800";
  return "bg-amber-100 text-amber-900";
}

export default async function SettingsPage() {
  // This page exposes deployment-state metadata, so enforce role validation
  // here as well as in the parent layout before constructing that view.
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) notFound();

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || profile?.role !== "admin") notFound();

  const checks: Check[] = [
    {
      name: "Supabase project URL",
      state: isSet("NEXT_PUBLIC_SUPABASE_URL") ? "Configured" : "Missing",
      detail: "Runtime environment presence only; URL value is never displayed.",
    },
    {
      name: "Supabase publishable key",
      state: isSet("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ? "Configured" : "Missing",
      detail: "Browser-safe project key presence; its value is not displayed.",
    },
    {
      name: "Supabase server secret key",
      state: isAnySet("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY")
        ? "Configured"
        : "Missing",
      detail: "Accepts SUPABASE_SECRET_KEY or the legacy SUPABASE_SERVICE_ROLE_KEY variable; its value is never displayed.",
    },
    {
      name: "AI credential encryption key",
      state: encryptionKeyState(),
      detail: "Must decode from base64 to exactly 32 bytes for AES-256-GCM.",
    },
    {
      name: "Tavily research search key",
      state: isSet("TAVILY_API_KEY") ? "Configured" : "Missing",
      detail: "Presence only; this screen does not make a paid search request.",
    },
    {
      name: "Inngest event key",
      state: isSet("INNGEST_EVENT_KEY") ? "Configured" : "Missing",
      detail: "Required for deployed event delivery; not verified by this check.",
    },
    {
      name: "Inngest signing key",
      state: isSet("INNGEST_SIGNING_KEY") ? "Configured" : "Missing",
      detail: "Required to authenticate deployed Inngest function requests.",
    },
  ];

  const localDevFlag = isSet("INNGEST_DEV");

  return (
    <main className="space-y-6 pb-12">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
          Operations
        </p>
        <h1 className="mt-2 text-3xl font-bold text-gray-900">
          System configuration checks
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Read-only checks of server runtime configuration. Secret values are
          never rendered, logged, or returned to the browser.
        </p>
      </header>

      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="text-sm font-bold text-gray-900">Runtime variables</h2>
        <ul className="mt-3 divide-y divide-gray-100">
          {checks.map((check) => (
            <li
              key={check.name}
              className="flex flex-wrap items-start justify-between gap-3 py-3"
            >
              <div>
                <p className="text-sm font-semibold text-gray-800">
                  {check.name}
                </p>
                <p className="mt-1 text-xs text-gray-500">{check.detail}</p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(check.state)}`}
              >
                {check.state}
              </span>
            </li>
          ))}
        </ul>

        <p
          role="status"
          className={`mt-4 rounded-lg p-3 text-sm ${localDevFlag ? "bg-amber-50 text-amber-900" : "bg-gray-50 text-gray-700"}`}
        >
          {localDevFlag
            ? "INNGEST_DEV is set in this runtime. This is not evidence that deployed Inngest functions are synced or receiving events."
            : "INNGEST_DEV is not set in this runtime."}
        </p>
      </section>

      <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
        <h2 className="text-sm font-bold text-emerald-950">
          Managed integration settings
        </h2>
        <p className="mt-1 text-sm text-emerald-900">
          Provider credentials and model routing are managed in the AI Agent
          Centre. This page does not change environment variables or external
          account settings.
        </p>
        <Link
          href="/admin/agents/providers"
          className="mt-3 inline-flex rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
        >
          Open AI provider management
        </Link>
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
        <h2 className="font-bold">Not managed or verified here</h2>
        <p className="mt-1 leading-relaxed">
          Audit-log storage, database roles and policies, storage-bucket access,
          backup/restore, production monitoring, and Vercel deployment values
          require their respective database or hosting controls. This page does
          not claim those controls are configured.
        </p>
      </section>
    </main>
  );
}
