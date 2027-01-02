import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { updateResearchRequestStatus } from "./actions";

type ResearchRequestRow = {
  id: string;
  full_name: string;
  email: string;
  organisation: string | null;
  sector: string;
  topic_title: string;
  brief: string;
  target_timeline: string | null;
  status: string;
  created_at: string;
};

export default async function AdminRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const statusFilter =
    typeof params.status === "string" ? params.status.trim() : "";

  const supabase = await createClient();
  const { data: isSuperAdmin } = await supabase.rpc("is_super_admin");

  let query = supabase
    .from("research_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  const requests = (data ?? []) as ResearchRequestRow[];

  const notice = typeof params.notice === "string"
    ? params.notice
    : params.accepted
      ? "Request accepted."
      : params.updated
        ? "Request status updated."
        : "";

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">
            Public Intake &amp; Triage
          </p>
          <h1 className="mt-2 text-3xl font-bold text-gray-900">
            Research Requests
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-gray-600">
            Review external research requests submitted through the public
            portal. Accepting a request saves it as a draft and sends it to
            Zeus for Super Admin coordination.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isSuperAdmin === true && (
            <Link
              href="/admin/zeus"
              className="rounded-lg bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-200"
            >
              Open Zeus
            </Link>
          )}
          <Link
            href="/admin/agents/orchestration"
            className="rounded-lg border border-emerald-700 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            Research Activity
          </Link>
          <Link
            href="/portal"
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            View Public Portal ↗
          </Link>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {typeof params.error === "string" && params.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {params.error}
        </div>
      )}

      {error ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
          <p className="font-semibold">
            Research Requests table is not accessible yet ({error.message}).
          </p>
          <p className="mt-2 text-xs text-amber-900">
            Apply{" "}
            <code>supabase/migrations/20261226_research_requests.sql</code>{" "}
            and{" "}
            <code>
              supabase/migrations/20261229_least_privilege_grants_and_rls.sql
            </code>{" "}
            in the Supabase SQL Editor to enable live intake and admin triage.
          </p>
        </div>
      ) : (
        <>
          <form method="GET" className="flex flex-wrap items-center gap-3">
            <select
              name="status"
              defaultValue={statusFilter}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All statuses</option>
              <option value="new">New</option>
              <option value="reviewing">Reviewing</option>
              <option value="accepted">Accepted</option>
              <option value="declined">Declined</option>
              <option value="completed">Completed</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Filter
            </button>
            {statusFilter && (
              <Link
                href="/admin/requests"
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                Clear
              </Link>
            )}
          </form>

          {requests.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              No research requests match the current filter.
            </div>
          ) : (
            <div className="space-y-4">
              {requests.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-gray-200 bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                        {item.sector}
                      </span>
                      <h2 className="mt-1 text-lg font-semibold text-gray-900">
                        {item.topic_title}
                      </h2>
                      <p className="mt-1 text-xs text-gray-500">
                        Submitted by {item.full_name} ({item.email})
                        {item.organisation ? ` · ${item.organisation}` : ""}
                        {item.target_timeline
                          ? ` · Timeline: ${item.target_timeline}`
                          : ""}
                        {" · "}
                        {new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>
                    <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-800">
                      {item.status}
                    </span>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap text-sm text-gray-700">
                    {item.brief}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-gray-100 pt-3">
                    {["new", "reviewing"].includes(item.status) ? (
                      <form action={updateResearchRequestStatus}>
                        <input type="hidden" name="id" value={item.id} />
                        <input type="hidden" name="status" value="accepted" />
                        <button
                          type="submit"
                          className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          Accept &amp; send to Zeus
                        </button>
                      </form>
                    ) : item.status === "accepted" ? (
                      <Link
                        href="/admin/agents/orchestration"
                        className="rounded-lg border border-emerald-700 px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        View research progress
                      </Link>
                    ) : null}

                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
