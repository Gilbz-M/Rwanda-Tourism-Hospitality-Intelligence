import { createClient } from "@/lib/supabase/server";

export default async function AdminDashboard() {
  const supabase = await createClient();

  const [
    profiles, publications, reports, opportunities, sources
  ] = await Promise.all([
    supabase.from("profiles").select("*", { count: "exact", head: true }),
    supabase.from("publications").select("*", { count: "exact", head: true }),
    supabase.from("reports").select("*", { count: "exact", head: true }),
    supabase.from("opportunities").select("*", { count: "exact", head: true }),
    supabase.from("research_sources").select("*", { count: "exact", head: true }),
  ]);

  const stats = [
    { label: "Registered Users", value: profiles.count, error: profiles.error, detail: "Platform profiles" },
    { label: "Publications", value: publications.count, error: publications.error, detail: "Research articles" },
    { label: "Reports", value: reports.count, error: reports.error, detail: "Reports and datasets" },
    { label: "Opportunities", value: opportunities.count, error: opportunities.error, detail: "Industry opportunities" },
    { label: "Research Sources", value: sources.count, error: sources.error, detail: "Evidence records" },
  ];

  return (
    <div>
      <div style={{ marginBottom: "28px" }}>
        <div style={{ color: "#9a7b3e", fontSize: "11px", fontWeight: 800, letterSpacing: "1.5px" }}>
          PLATFORM OVERVIEW
        </div>
        <h1 style={{ color: "#173f31", fontSize: "30px", margin: "8px 0" }}>
          Dashboard
        </h1>
        <p style={{ color: "#69756d", fontSize: "14px" }}>
          Monitor and manage the Rwanda Tourism & Hospitality Intelligence platform.
        </p>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
        gap: "16px", marginBottom: "28px"
      }}>
        {stats.map((stat) => (
          <div key={stat.label} style={{
            background: "white", border: "1px solid #e6e9e3",
            borderRadius: "10px", padding: "21px"
          }}>
            <div style={{ color: "#748078", fontSize: "12px" }}>{stat.label}</div>
            <div style={{ color: "#174b37", fontSize: "30px", fontWeight: 800, margin: "12px 0 5px" }}>
              {stat.error ? "Unavailable" : (stat.value ?? 0)}
            </div>
            <div style={{ color: "#89928c", fontSize: "11px" }}>{stat.detail}</div>
          </div>
        ))}
      </div>

      {stats.some((stat) => stat.error) && (
        <div role="status" style={{ background: "#fff7e6", border: "1px solid #e7c98c", borderRadius: "9px", padding: "12px 16px", color: "#694b12", fontSize: "13px" }}>
          One or more dashboard metrics could not be read. Unavailable metrics are not reported as zero.
        </div>
      )}

      <div style={{
        background: "white", border: "1px solid #e6e9e3",
        borderRadius: "10px", padding: "24px", marginBottom: "20px"
      }}>
        <h2 style={{ fontSize: "17px", color: "#234a38", marginTop: 0 }}>Platform workspace</h2>
        <p style={{ color: "#718077", fontSize: "13px", lineHeight: 1.7 }}>
          Use the navigation to manage content, research, AI agents, editorial
          review and platform operations. Modules without live configuration
          support are identified in their own screens rather than presented as
          active controls.
        </p>
      </div>

      <div style={{
        background: "#eef3ed", borderRadius: "9px", padding: "18px 20px",
        color: "#506456", fontSize: "13px", lineHeight: 1.7
      }}>
        <strong>Editorial control:</strong> Research and publications must go through
        human review and explicit approval before publication. AI-generated work is not
        automatically published.
      </div>
    </div>
  );
}
