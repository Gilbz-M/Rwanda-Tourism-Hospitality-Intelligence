import { createClient } from "@/lib/supabase/server";
import Link from "next/link";

const PAGE_SIZE = 50;

type PageSearchParams = Promise<{
  q?: string | string[];
  page?: string | string[];
}>;

function single(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function pageHref(page: number, search: string): string {
  const params = new URLSearchParams({ page: String(page) });
  if (search) params.set("q", search);
  return `/admin/users?${params.toString()}`;
}

type ProfileRow = {
  id: string;
  display_name: string | null;
  role: string | null;
};

export default async function UsersPage({
  searchParams,
}: {
  searchParams: PageSearchParams;
}) {
  const query = await searchParams;
  const search = single(query.q).trim().slice(0, 100);
  const requestedPage = Number.parseInt(single(query.page), 10);
  let page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, 100_000)
    : 1;

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return <Notice title="Sign-in required" text="Your session could not be verified." />;
  }

  const { data: isSuperAdmin, error: permissionError } = await supabase.rpc("is_super_admin");
  if (permissionError || isSuperAdmin !== true) {
    return <Notice title="Restricted area" text="Only a verified Super Administrator can inspect platform user records." />;
  }

  // Keep this page read-only until the live profile/auth schema and role policy
  // have been verified. The selected profile columns are those already used by
  // the application's login and admin layout. Search and paging are bounded so
  // the admin screen does not load every profile into one server response.
  const queryProfiles = (pageNumber: number) => {
    let profileQuery = supabase
      .from("profiles")
      .select("id, display_name, role", { count: "exact" })
      .order("display_name", { ascending: true })
      .range((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE - 1);
    if (search) profileQuery = profileQuery.ilike("display_name", `%${search}%`);
    return profileQuery;
  };
  let result = await queryProfiles(page);
  const pageCount = Math.max(1, Math.ceil((result.count ?? 0) / PAGE_SIZE));
  if (!result.error && page > pageCount) {
    page = pageCount;
    result = await queryProfiles(page);
  }

  const profiles = (result.data ?? []) as ProfileRow[];
  const totalProfiles = result.count ?? 0;

  return (
    <main className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">Administration</p>
        <h1 className="mt-2 text-3xl font-bold text-gray-900">User management</h1>
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Search and browse registered platform profiles and their current roles.
          Role changes and account actions remain disabled until the live authorization schema is verified.
        </p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <label className="min-w-[16rem] flex-1 text-sm font-medium text-gray-700">
          Search profile names
          <input
            type="search"
            name="q"
            maxLength={100}
            defaultValue={search}
            placeholder="Enter a name"
            className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
        <button type="submit" className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900">
          Search
        </button>
        {search ? <Link href="/admin/users" className="px-2 py-2 text-sm font-medium text-gray-600 hover:text-gray-900">Clear</Link> : null}
      </form>

      {result.error ? (
        <Notice title="User records unavailable" text="The profiles query failed. No records are shown as a substitute for an error." />
      ) : (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4">
            <h2 className="font-semibold text-gray-900">Registered profiles</h2>
            <span className="text-xs text-gray-500">
              {totalProfiles} {search ? "matching " : ""}profile{totalProfiles === 1 ? "" : "s"}
            </span>
          </div>
          {profiles.length === 0 ? (
            <p className="px-5 py-8 text-sm text-gray-600">{search ? "No profiles match this search." : "No profile records were returned."}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr><th className="px-5 py-3 font-semibold">Name</th><th className="px-5 py-3 font-semibold">Role</th><th className="px-5 py-3 font-semibold">Profile ID</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {profiles.map((profile) => (
                    <tr key={profile.id}>
                      <td className="px-5 py-3 font-medium text-gray-900">{profile.display_name?.trim() || "Unnamed profile"}</td>
                      <td className="px-5 py-3"><span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">{profile.role || "Unassigned"}</span></td>
                      <td className="px-5 py-3 font-mono text-xs text-gray-500">{profile.id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-amber-100 bg-amber-50 px-5 py-3 text-xs leading-5 text-amber-950">
            Invite, deactivate, and role-assignment actions are intentionally unavailable until the Supabase Auth-to-profile relationship, approved role set, and RLS/admin policies are confirmed. This view does not mutate accounts.
          </div>
          <nav aria-label="Profile list pagination" className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-5 py-4 text-sm">
            <span className="text-gray-600">Page {Math.min(page, pageCount)} of {pageCount}</span>
            <div className="flex gap-2">
              {page > 1 ? <Link href={pageHref(page - 1, search)} className="rounded-lg border border-gray-300 px-3 py-2 hover:bg-gray-50">Previous</Link> : null}
              {page < pageCount ? <Link href={pageHref(page + 1, search)} className="rounded-lg border border-gray-300 px-3 py-2 hover:bg-gray-50">Next</Link> : null}
            </div>
          </nav>
        </section>
      )}
    </main>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return <main className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><h1 className="font-semibold">{title}</h1><p className="mt-1">{text}</p></main>;
}
