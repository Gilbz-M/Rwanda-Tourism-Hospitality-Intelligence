import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { approvePublication, requestRevision } from "./actions";

export default async function EditorialPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  const { data: publications, error } = await supabase
    .from("publications")
    .select("id,title,category,excerpt,created_at,author_id")
    .eq("status", "in_review")
    .order("created_at", { ascending: true });

  return (
    <div>
      <div style={{ color: "#9a7b3e", fontSize: 11, fontWeight: 800, letterSpacing: 1.5 }}>EDITORIAL CONTROL</div>
      <h1 style={{ color: "#173f31", fontSize: 30, margin: "8px 0" }}>Editorial Review</h1>
      <p style={{ color: "#69756d", fontSize: 14, marginBottom: 25 }}>
        Evaluate submissions before granting publication approval.
      </p>

      {params.error && <div style={{ background: "#fff0ef", color: "#a32b22", padding: 13, borderRadius: 7, marginBottom: 16 }}>{params.error}</div>}
      {params.success && <div style={{ background: "#eaf5ed", color: "#23613d", padding: 13, borderRadius: 7, marginBottom: 16 }}>{params.success}</div>}
      {error && <div style={{ background: "#fff0ef", color: "#a32b22", padding: 13, borderRadius: 7, marginBottom: 16 }}>Could not load review queue: {error.message}</div>}

      <div style={{ background: "white", border: "1px solid #e6e9e3", borderRadius: 10, padding: 23 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <h2 style={{ color: "#234a38", fontSize: 18, margin: 0 }}>Pending submissions</h2>
          <span style={{ background: "#f7f0df", color: "#8a6a2e", padding: "6px 11px", borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
            {publications?.length || 0} awaiting review
          </span>
        </div>

        {!publications?.length ? (
          <div style={{ padding: 30, textAlign: "center", background: "#f7f8f5", borderRadius: 8, color: "#77827a", fontSize: 13 }}>
            No publications are currently awaiting editorial review.
          </div>
        ) : publications.map((item) => (
          <article key={item.id} style={{ borderTop: "1px solid #e9ede7", padding: "20px 0" }}>
            <div style={{ color: "#9a7b3e", fontSize: 11, fontWeight: 700, textTransform: "uppercase" }}>{item.category}</div>
            <h3 style={{ color: "#294a39", fontSize: 17, margin: "7px 0" }}>{item.title}</h3>
            <p style={{ color: "#748078", fontSize: 13, lineHeight: 1.6 }}>{item.excerpt || "No executive summary provided."}</p>
            <div style={{ color: "#89928c", fontSize: 11, marginBottom: 15 }}>
              Submitted {new Date(item.created_at).toLocaleString()}
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <Link href={`/admin/content/${item.id}`} style={{ color: "#23634a", fontSize: 12, fontWeight: 700 }}>
                Read and edit full article
              </Link>
              <form action={approvePublication}>
                <input type="hidden" name="id" value={item.id} />
                <button style={{ background: "#1d6545", color: "white", border: 0, borderRadius: 5, padding: "9px 13px", cursor: "pointer", fontWeight: 700, fontSize: 12 }}>
                  Approve
                </button>
              </form>
              <form action={requestRevision}>
                <input type="hidden" name="id" value={item.id} />
                <button style={{ background: "#fff5e6", color: "#8b5a17", border: "1px solid #ecd8b4", borderRadius: 5, padding: "9px 13px", cursor: "pointer", fontWeight: 700, fontSize: 12 }}>
                  Return for revision
                </button>
              </form>
            </div>
          </article>
        ))}
      </div>

      <div style={{ background: "#eef3ed", borderLeft: "3px solid #a88b4e", padding: 17, borderRadius: 5, color: "#506456", fontSize: 12, lineHeight: 1.7, marginTop: 20 }}>
        Approval does not automatically publish an article. An approved publication must still be explicitly published from Content Management.
      </div>
    </div>
  );
}