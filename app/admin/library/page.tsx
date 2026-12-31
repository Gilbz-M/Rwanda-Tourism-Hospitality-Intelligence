import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { classifySource } from "@/lib/research/tavily";
import TavilySearchPanel from "@/components/admin/library/tavily-search-panel";
import {
  createResearchSource,
  updateResearchSource,
  updateVerificationStatus,
  linkSourceToPublication,
  unlinkSourceFromPublication,
  deleteResearchSource,
  createSignedDocumentUrl,
} from "./actions";

type Source = {
  id: string;
  title: string;
  organisation: string | null;
  source_url: string | null;
  publication_date: string | null;
  access_date: string | null;
  source_type: string | null;
  country: string | null;
  language: string | null;
  notes: string | null;
  verification_status: string;
  file_path: string | null;
  created_at: string;
};

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";
const buttonClass =
  "rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900";
const secondaryClass =
  "rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50";

function Field({
  label,
  name,
  type = "text",
  required = false,
  defaultValue = "",
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
}) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <input
        className={inputClass}
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
      />
    </label>
  );
}

function splitSourceNotes(notes: string | null): {
  metadata: string;
  retrievedContent: string;
} {
  if (!notes) {
    return { metadata: "", retrievedContent: "" };
  }

  const match = notes.match(
    /(?:^|\n)\s*(?:retrieved content(?: from source)?)\s*:\s*/i
  );

  if (!match || match.index === undefined) {
    return { metadata: notes.trim(), retrievedContent: "" };
  }

  return {
    metadata: notes.slice(0, match.index).trim(),
    retrievedContent: notes.slice(match.index + match[0].length).trim(),
  };
}

function sourceQualityBadge(url: string | null) {
  if (!url) {
    return {
      label: "Manual / offline",
      className: "bg-gray-100 text-gray-700",
    };
  }

  const quality = classifySource(url);

  if (quality === "primary_official") {
    return {
      label: "Primary official",
      className: "bg-emerald-100 text-emerald-900",
    };
  }

  if (quality === "reputable_secondary") {
    return {
      label: "Reputable secondary",
      className: "bg-blue-100 text-blue-900",
    };
  }

  return {
    label: "Other source",
    className: "bg-gray-100 text-gray-700",
  };
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      {children}
    </div>
  );
}

export default async function ResearchLibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const rawSearch = typeof params.search === "string" ? params.search : "";
  // .or() takes PostgREST filter syntax rather than a value parameter. Strip
  // its separators and wildcard controls before interpolating a bounded term.
  const search = rawSearch
    .trim()
    .slice(0, 120)
    .replace(/[(),"%*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const type = typeof params.type === "string" ? params.type : "";
  const status = typeof params.status === "string" ? params.status : "";
  const pageSize = 25;
  const rawPage = Number(params.page || "1");
  const page = Number.isSafeInteger(rawPage) && rawPage >= 1
    ? Math.min(rawPage, 10_000)
    : 1;

  let sourceQuery = supabase
    .from("research_sources")
    .select("id,title,organisation,source_url,publication_date,access_date,source_type,country,language,notes,verification_status,file_path,created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

  if (search) {
    sourceQuery = sourceQuery.or(
      `title.ilike.%${search}%,organisation.ilike.%${search}%,country.ilike.%${search}%`
    );
  }

  if (type) sourceQuery = sourceQuery.eq("source_type", type);
  if (status) sourceQuery = sourceQuery.eq("verification_status", status);

  const [
    { data: sourceRows, error: sourceError, count: filteredSourceCount },
    { data: publications, error: publicationError },
    { count: totalCount },
    { count: verifiedCount },
    { count: pendingCount },
    { count: rejectedCount },
  ] = await Promise.all([
    sourceQuery,
    supabase
      .from("publications")
      .select("id,title,status")
      .order("created_at", { ascending: false }),
    supabase.from("research_sources").select("id", { count: "exact", head: true }),
    supabase
      .from("research_sources")
      .select("id", { count: "exact", head: true })
      .eq("verification_status", "verified"),
    supabase
      .from("research_sources")
      .select("id", { count: "exact", head: true })
      .eq("verification_status", "unverified"),
    supabase
      .from("research_sources")
      .select("id", { count: "exact", head: true })
      .eq("verification_status", "rejected"),
  ]);

  const sources = (sourceRows || []).slice(0, pageSize);
  const hasNextPage = (sourceRows?.length || 0) > pageSize;

  const filterQuery = new URLSearchParams();
  if (search) filterQuery.set("search", search);
  if (type) filterQuery.set("type", type);
  if (status) filterQuery.set("status", status);
  filterQuery.set("page", String(page));
  const pageHref = (targetPage: number) => {
    const query = new URLSearchParams(filterQuery);
    query.set("page", String(targetPage));
    return `/admin/library?${query.toString()}`;
  };

  const sourceIds = (sources || []).map((source: Source) => source.id);
  let links: { source_id: string; publication_id: string }[] = [];

  if (sourceIds.length > 0) {
    const { data } = await supabase
      .from("publication_sources")
      .select("source_id,publication_id")
      .in("source_id", sourceIds);

    links = data || [];
  }

  const selectedSource =
    typeof params.edit === "string"
      ? (sources || []).find((source: Source) => source.id === params.edit)
      : null;

  const message = params.created
    ? "Research source successfully registered."
    : params.updated
      ? "Research source updated."
      : params.verified
        ? "Verification status updated."
        : params.linked
          ? "Source linked to publication."
          : params.unlinked
            ? "Source unlinked from publication."
            : params.deleted
              ? "Research source deleted."
              : "";

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-widest text-emerald-800">
            Knowledge and evidence management
          </p>
          <h1 className="mt-2 text-3xl font-bold text-gray-900">
            Research Library
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-gray-600">
            Manage official publications, datasets, academic research,
            industry reports and supporting documents used by the platform.
          </p>
        </div>
        <a href="#register-source" className={buttonClass}>
          + Register source
        </a>
      </div>

      {message && <Notice>{message}</Notice>}

      {(sourceError || publicationError) && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Could not load library data:{" "}
          {sourceError?.message || publicationError?.message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Total sources</p>
          <p className="mt-2 text-3xl font-bold text-gray-900">
            {totalCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Verified sources</p>
          <p className="mt-2 text-3xl font-bold text-emerald-800">
            {verifiedCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Awaiting verification</p>
          <p className="mt-2 text-3xl font-bold text-amber-700">
            {pendingCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Rejected sources</p>
          <p className="mt-2 text-3xl font-bold text-red-700">
            {rejectedCount ?? 0}
          </p>
        </div>
      </div>

      <TavilySearchPanel />

      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="text-lg font-bold text-gray-900">Find research sources</h2>
        <form method="GET" className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            className={inputClass}
            name="search"
            defaultValue={search}
            placeholder="Search title, organisation or country"
          />
          <select className={inputClass} name="type" defaultValue={type}>
            <option value="">All source types</option>
            <option value="government">Government</option>
            <option value="official_statistics">Official statistics</option>
            <option value="academic">Academic research</option>
            <option value="industry">Industry report</option>
            <option value="international">International organisation</option>
            <option value="company">Company publication</option>
            <option value="webpage">Webpage</option>
            <option value="other">Other</option>
          </select>
          <select className={inputClass} name="status" defaultValue={status}>
            <option value="">All verification statuses</option>
            <option value="unverified">Unverified</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
          <div className="flex gap-2">
            <button className={buttonClass} type="submit">Search</button>
            <Link className={secondaryClass} href="/admin/library">Clear</Link>
          </div>
        </form>
      </section>

      <section
        id="register-source"
        className="scroll-mt-6 rounded-xl border border-gray-200 bg-white p-6"
      >
        <h2 className="text-lg font-bold text-gray-900">
          {selectedSource ? "Edit research source" : "Register a research source"}
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Register the source details and optionally attach its original document.
        </p>

        <form
          key={selectedSource?.id ?? "create-source"}
          action={selectedSource ? updateResearchSource : createResearchSource}
          className="mt-5 space-y-4"
          encType="multipart/form-data"
        >
          {selectedSource && (
            <input type="hidden" name="id" value={selectedSource.id} />
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field
              label="Source title"
              name="title"
              required
              defaultValue={selectedSource?.title || ""}
            />
            <Field
              label="Publishing organisation"
              name="organisation"
              defaultValue={selectedSource?.organisation || ""}
            />
            <Field
              label="Source URL"
              name="source_url"
              type="url"
              defaultValue={selectedSource?.source_url || ""}
            />
            <Field
              label="Publication date"
              name="publication_date"
              type="date"
              defaultValue={selectedSource?.publication_date || ""}
            />
            <Field
              label="Date accessed"
              name="access_date"
              type="date"
              defaultValue={selectedSource?.access_date || ""}
            />
            <label className="block">
              <span className={labelClass}>Source type</span>
              <select
                name="source_type"
                className={inputClass}
                defaultValue={selectedSource?.source_type || ""}
              >
                <option value="">Select source type</option>
                <option value="government">Government</option>
                <option value="official_statistics">Official statistics</option>
                <option value="academic">Academic research</option>
                <option value="industry">Industry report</option>
                <option value="international">International organisation</option>
                <option value="company">Company publication</option>
                <option value="webpage">Webpage</option>
                <option value="other">Other</option>
              </select>
            </label>
            <Field
              label="Country or region"
              name="country"
              defaultValue={selectedSource?.country || ""}
            />
            <Field
              label="Language"
              name="language"
              defaultValue={selectedSource?.language || ""}
            />
          </div>

          {!selectedSource && (
            <>
              <label className="block">
                <span className={labelClass}>Initial verification status</span>
                <select
                  name="verification_status"
                  className={inputClass}
                  defaultValue="unverified"
                >
                  <option value="unverified">Unverified</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
              <label className="block">
                <span className={labelClass}>Upload supporting document (optional)</span>
                <input
                  className={inputClass}
                  type="file"
                  name="document"
                  accept=".pdf,.doc,.docx,.xlsx,.txt,.csv"
                />
                <span className="mt-1 block text-xs text-gray-500">
                  Maximum 20 MB. PDF, DOC, DOCX, XLSX, TXT and CSV.
                </span>
              </label>
            </>
          )}

          <label className="block">
            <span className={labelClass}>Research notes</span>
            <textarea
              className={inputClass}
              name="notes"
              rows={4}
              placeholder="Describe relevance, key evidence, limitations or useful sections."
              defaultValue={selectedSource?.notes || ""}
            />
          </label>

          <div className="flex flex-wrap gap-3">
            <button type="submit" className={buttonClass}>
              {selectedSource ? "Save changes" : "Register source"}
            </button>
            {selectedSource && (
              <Link href="/admin/library" className={secondaryClass}>
                Cancel editing
              </Link>
            )}
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="text-lg font-bold text-gray-900">
          Research source records
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          {sources.length} source records displayed on this page
          {filteredSourceCount === null ? "." : ` · ${filteredSourceCount.toLocaleString()} matching records total.`}
        </p>

        {!sources?.length ? (
          <div className="mt-5 rounded-lg bg-gray-50 p-8 text-center">
            <p className="font-medium text-gray-700">No research sources found.</p>
            <p className="mt-1 text-sm text-gray-500">
              Register your first official report, dataset or academic source above.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {(sources as Source[]).map((source) => {
              const sourceLinks = links.filter(
                (link) => link.source_id === source.id
              );
              const quality = sourceQualityBadge(source.source_url);
              const { metadata, retrievedContent } = splitSourceNotes(
                source.notes
              );

              return (
                <article
                  key={source.id}
                  className="rounded-xl border border-gray-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-gray-900">
                        {source.title}
                      </h3>
                      <p className="mt-1 text-sm text-gray-600">
                        {source.organisation || "Organisation not specified"}
                        {source.country ? ` · ${source.country}` : ""}
                        {source.source_type ? ` · ${source.source_type}` : ""}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        Published: {source.publication_date || "Not specified"}
                        {" · "}
                        Accessed: {source.access_date || "Not specified"}
                      </p>
                      {source.source_url && (
                        <a
                          href={source.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-block break-all text-sm text-emerald-800 underline"
                        >
                          Open original source
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${quality.className}`}
                      >
                        {quality.label}
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          source.verification_status === "verified"
                            ? "bg-emerald-100 text-emerald-800"
                            : source.verification_status === "rejected"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {source.verification_status}
                      </span>
                    </div>
                  </div>

                  {metadata && (
                    <p className="mt-3 whitespace-pre-wrap text-sm text-gray-600">
                      {metadata}
                    </p>
                  )}

                  {retrievedContent && (
                    <details className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <summary className="cursor-pointer text-sm font-medium text-emerald-900">
                        Preview retrieved content (
                        {retrievedContent.length.toLocaleString()} chars)
                      </summary>
                      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-xs text-gray-700">
                        {retrievedContent}
                      </pre>
                    </details>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
                    <Link
                      href={`/admin/library?${filterQuery.toString()}&edit=${source.id}#register-source`}
                      className={secondaryClass}
                    >
                      Edit
                    </Link>

                    {source.file_path && (
                      <form action={createSignedDocumentUrl}>
                        <input
                          type="hidden"
                          name="file_path"
                          value={source.file_path}
                        />
                        <button className={secondaryClass} type="submit">
                          Open document
                        </button>
                      </form>
                    )}

                    <form action={updateVerificationStatus} className="flex gap-2">
                      <input type="hidden" name="id" value={source.id} />
                      <select
                        name="verification_status"
                        defaultValue={source.verification_status}
                        className="max-w-36 rounded-lg border border-gray-300 px-2 text-xs"
                      >
                        <option value="unverified">Unverified</option>
                        <option value="verified">Verified</option>
                        <option value="rejected">Rejected</option>
                      </select>
                      <button className={secondaryClass} type="submit">
                        Update status
                      </button>
                    </form>

                    <form action={deleteResearchSource}>
                      <input type="hidden" name="id" value={source.id} />
                      <button
                        className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                        type="submit"
                      >
                        Delete
                      </button>
                    </form>
                  </div>

                  <div className="mt-4 rounded-lg bg-gray-50 p-3">
                    <p className="text-sm font-semibold text-gray-800">
                      Linked publications ({sourceLinks.length})
                    </p>

                    {sourceLinks.map((link) => {
                      const publication = publications?.find(
                        (item) => item.id === link.publication_id
                      );

                      return (
                        <div
                          key={link.publication_id}
                          className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <span className="text-gray-700">
                            {publication?.title || "Publication"}
                          </span>
                          {publication?.status === "draft" && <form action={unlinkSourceFromPublication}>
                            <input
                              type="hidden"
                              name="source_id"
                              value={source.id}
                            />
                            <input
                              type="hidden"
                              name="publication_id"
                              value={link.publication_id}
                            />
                            <button className="text-xs text-red-700 underline">
                              Unlink
                            </button>
                          </form>}
                        </div>
                      );
                    })}

                    <form
                      action={linkSourceToPublication}
                      className="mt-3 flex flex-wrap gap-2"
                    >
                      <input
                        type="hidden"
                        name="source_id"
                        value={source.id}
                      />
                      <select
                        name="publication_id"
                        required
                        defaultValue=""
                        className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="" disabled>Select a draft publication</option>
                        {(publications || []).filter((publication) => publication.status === "draft").map((publication) => (
                          <option
                            key={publication.id}
                            value={publication.id}
                          >
                            {publication.title} ({publication.status})
                          </option>
                        ))}
                      </select>
                      <button type="submit" className={buttonClass}>
                        Link source
                      </button>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <nav aria-label="Research source pages" className="mt-5 flex items-center justify-between gap-3 border-t border-gray-100 pt-4 text-sm">
          <span className="text-gray-500">Page {page}</span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={pageHref(page - 1)} className={secondaryClass}>Previous</Link>
            )}
            {hasNextPage && (
              <Link href={pageHref(page + 1)} className={secondaryClass}>Next</Link>
            )}
          </div>
        </nav>
      </section>
    </div>
  );
}
