type Props = {
  title: string;
  description: string;
  capabilities: string[];
  phase: string;
};

export default function SectionPlaceholder({
  title, description, capabilities, phase
}: Props) {
  return (
    <div>
      <div style={{ marginBottom: "26px" }}>
        <div style={{ color: "#9a7b3e", fontSize: "11px", fontWeight: 800, letterSpacing: "1.5px" }}>
          ADMINISTRATION
        </div>
        <h1 style={{ color: "#173f31", fontSize: "30px", margin: "8px 0" }}>{title}</h1>
        <p style={{ color: "#69756d", fontSize: "14px", maxWidth: "760px", lineHeight: 1.7 }}>
          {description}
        </p>
      </div>

      <div style={{
        background: "white", border: "1px solid #e6e9e3",
        borderRadius: "12px", padding: "24px", marginBottom: "20px"
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
          <h2 style={{ color: "#234a38", fontSize: "17px", margin: 0 }}>Module capabilities</h2>
          <span style={{
            fontSize: "11px", color: "#8a6a2e", background: "#f7f0df",
            borderRadius: "20px", padding: "6px 10px", fontWeight: 700
          }}>{phase}</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginTop: "20px" }}>
          {capabilities.map((capability) => (
            <div key={capability} style={{
              background: "#f7f8f5", padding: "16px", borderRadius: "8px",
              border: "1px solid #edf0e9", fontSize: "13px", color: "#405247"
            }}>
              <span style={{ color: "#a17d37", marginRight: "9px" }}>◆</span>
              {capability}
            </div>
          ))}
        </div>
      </div>

      <div style={{
        background: "#eef3ed", borderLeft: "3px solid #a88b4e",
        padding: "17px 20px", borderRadius: "5px",
        color: "#506456", fontSize: "13px", lineHeight: 1.7
      }}>
        This module is currently a structural foundation. Database operations,
        forms, workflows and permissions will be implemented in the next development stages.
        No content is published or changed from this page yet.
      </div>
    </div>
  );
}
