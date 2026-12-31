import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getZeusSnapshot } from "@/lib/ai/zeus";
import ZeusConsole from "@/components/admin/zeus/zeus-console";

export default async function ZeusPage() {
  // The Admin layout permits ordinary administrators. Zeus data is
  // Super-Admin-only, so enforce the narrower role before using service data.
  const supabase = await createClient();
  const { data: isSuperAdmin, error: authorizationError } =
    await supabase.rpc("is_super_admin");

  if (authorizationError || isSuperAdmin !== true) notFound();

  const snapshot = await getZeusSnapshot();

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">
            AI Research Coordination
          </p>
          <h1 className="mt-2 text-3xl font-bold text-gray-900">
            Zeus — Central AI Coordinator
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-gray-600">
            Super Admin interface for coordinating the six specialist agents,
            monitoring evidence and claim quality, drafting tasks, and queueing
            controlled background workflows.
          </p>
        </div>
        <Link
          href="/admin/agents/orchestration"
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          View Run Monitor
        </Link>
      </div>

      <ZeusConsole initialSnapshot={snapshot} />
    </div>
  );
}
