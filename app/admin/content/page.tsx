import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  createPublication,
  publishApprovedPublication,
  submitForReview,
} from "./actions";
import PublicationForm from "@/components/admin/content/publication-form";

const statusColors: Record<string, string> = {
  draft: "#64748b",
  in_review: "#a16b18",
  approved: "#23764c",
  published: "#176b53",
  scheduled: "#5965a6",
  archived: "#777777",
};

export default async function ContentPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string; page?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const pageSize = 50;
  const rawPage = Number(params.page || "1");
  const page = Number.isSafeInteger(rawPage) && rawPage >= 1
    ? Math.min(rawPage, 10_000)
    : 1;

  const [{ data: publicationRows, error, count }, { data: topics }] = await Promise.all([
    supabase
      .from("publications")
      .select("id,title,slug,category,status,created_at,published_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range((page - 1) * pageSize, (page - 1) * pageSize + pageSize),
    supabase
      .from("topics")
      .select("id,name")
      .eq("is_active", true)
      .order("name"),
  ]);
  const publications = (publicationRows || []).slice(0, pageSize);
  const hasNextPage = (publicationRows?.length || 0) > pageSize;

  return (
    <div>
      <div style={{ marginBottom: 25 }}>
        <div style={{ color: "#9a7b3e", fontSize: 11, fontWeight: 800, letterSpacing: 1.5 }}>
          PUBLISHING WORKSPACE
        </div>
        <h1 style={{ color: "#173f31", fontSize: 30, margin: "8px 0" }}>Content Management</h1>
        <p style={{ color: "#69756d", fontSize: 14 }}>
          Create, organise, review and manage research publications.
        </p>
      </div>

      {params.error && <div style={{ padding: 13, background: "#fff0ef", color: "#a32b22", borderRadius: 7, marginBottom: 16 }}>{params.error}</div>}
      {params.success && <div style={{ padding: 13, background: "#eaf5ed", color: "#23613d", borderRadius: 7, marginBottom: 16 }}>{params.success}</div>}
      {error && <div style={{ padding: 13, background: "#fff0ef", color: "#a32b22", borderRadius: 7, marginBottom: 16 }}>Could not load publications: {error.message}</div>}

      <section style={{ background: "white", border: "1px solid #e6e9e3", borderRadius: 10, padding: 24, marginBottom: 25 }}>
        <PublicationForm
          mode="create"
          action={createPublication}
          topics={topics ?? []}
          initial={{
            title: "",
            category: "",
            topicId: "",
            excerpt: "",
            content: "",
            seoTitle: "",
            seoDescription: "",
            status: "draft",
          }}
        />
      </section>

      <section style={{ background: "white", border: "1px solid #e6e9e3", borderRadius: 10, padding: 24 }}>
        <h2 style={{ color: "#234a38", fontSize: 18, marginTop: 0 }}>All publications</h2>
        <p style={{ color: "#77827a", fontSize: 12 }}>Manage existing articles and their publication workflow.</p>

        {!publications?.length ? (
          <div style={{ padding: 25, textAlign: "center", color: "#77827a", background: "#f7f8f5", borderRadius: 8 }}>
            No publications found. Create your first publication above.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 650, fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#738078", borderBottom: "1px solid #e8ebe5" }}>
                  <th style={cellStyle}>Title</th>
                  <th style={cellStyle}>Field</th>
                  <th style={cellStyle}>Status</th>
                  <th style={cellStyle}>Created</th>
                  <th style={cellStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {publications.map((item) => (
                  <tr key={item.id} style={{ borderBottom: "1px solid #edf0ea" }}>
                    <td style={{ ...cellStyle, fontWeight: 650, color: "#294a39" }}>{item.title}</td>
                    <td style={cellStyle}>{item.category}</td>
                    <td style={cellStyle}>
                      <span style={{ color: statusColors[item.status] || "#555", background: "#f2f3ef", padding: "5px 8px", borderRadius: 15, fontSize: 11 }}>
                        {item.status.replace("_", " ").toUpperCase()}
                      </span>
                    </td>
                    <td style={cellStyle}>{new Date(item.created_at).toLocaleDateString()}</td>
                    <td style={cellStyle}>
                      <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
                        <Link href={`/admin/content/${item.id}`} style={{ color: "#23634a", fontWeight: 700 }}>Edit</Link>
                        {item.status === "draft" && (
                          <form action={submitForReview}>
                            <input type="hidden" name="id" value={item.id} />
                            <button style={smallButton}>Submit review</button>
                          </form>
                        )}
                        {item.status === "approved" && (
                          <form action={publishApprovedPublication}>
                            <input type="hidden" name="id" value={item.id} />
                            <button style={smallButton}>Publish</button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <nav aria-label="Publication list pages" className="mt-4 flex items-center justify-between gap-3 border-t border-gray-100 pt-4 text-sm">
          <span className="text-gray-500">
            Page {page}{count === null ? "" : ` · ${count.toLocaleString()} total publications`}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link className="rounded border border-gray-300 px-3 py-1.5 text-emerald-900" href={`/admin/content?page=${page - 1}`}>
                Previous
              </Link>
            )}
            {hasNextPage && (
              <Link className="rounded border border-gray-300 px-3 py-1.5 text-emerald-900" href={`/admin/content?page=${page + 1}`}>
                Next
              </Link>
            )}
          </div>
        </nav>
      </section>
    </div>
  );
}

const smallButton = { background: "#edf3ec", color: "#24543b", border: "1px solid #d5e1d4", padding: "6px 9px", borderRadius: 5, cursor: "pointer", fontSize: 11, fontWeight: 700 };
const cellStyle = { padding: "13px 10px", verticalAlign: "middle" as const };
