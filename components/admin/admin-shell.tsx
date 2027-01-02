"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { signOut } from "@/app/admin/actions";

const workspaceItems = [
  { label: "Research Requests", href: "/admin/requests", icon: "✉" },
  { label: "Research Activity", href: "/admin/agents/orchestration", icon: "↗" },
  { label: "Drafts & Publishing", href: "/admin/content", icon: "▤" },
  { label: "Homepage Images", href: "/admin/homepage", icon: "▧" },
];

const advancedItems = [
  { label: "Editorial Review", href: "/admin/editorial", icon: "✓" },
  { label: "Research Library", href: "/admin/library", icon: "▥" },
  { label: "AI Agent Centre", href: "/admin/agents", icon: "✧" },
  { label: "User Management", href: "/admin/users", icon: "♙" },
  { label: "System Settings", href: "/admin/settings", icon: "⚙" },
];

export default function AdminShell({
  children,
  userName,
  showZeus,
}: {
  children: ReactNode;
  userName: string;
  showZeus: boolean;
}) {
  const pathname = usePathname();
  const advancedActive = advancedItems.some((item) =>
    pathname === item.href || pathname.startsWith(item.href + "/")
  );

  const navLink = (item: { label: string; href: string; icon: string }) => {
    const active = pathname === item.href ||
      (item.href !== "/admin" && pathname.startsWith(item.href + "/"));
    return (
      <Link
        key={item.href}
        href={item.href}
        style={{
          display: "flex", alignItems: "center", gap: "12px",
          padding: "10px", borderRadius: "7px",
          color: active ? "#173e30" : "#e1eae4",
          background: active ? "#e5d5a9" : "transparent",
          textDecoration: "none", fontSize: "13px",
          fontWeight: active ? 700 : 500
        }}
      >
        <span style={{ width: "18px", textAlign: "center", fontSize: "15px" }}>{item.icon}</span>
        {item.label}
      </Link>
    );
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", background: "#f5f6f2", color: "#26352e" }}>
      <aside style={{
        width: "250px", flexShrink: 0, background: "#123d30",
        color: "white", padding: "26px 16px", display: "flex",
        flexDirection: "column", minHeight: "100vh"
      }}>
        <Link href="/admin" style={{ color: "white", textDecoration: "none", padding: "0 10px 28px" }}>
          <div style={{ color: "#d6b66c", fontSize: "11px", letterSpacing: "2px", fontWeight: 700 }}>
            RWANDA TOURISM
          </div>
          <div style={{ fontSize: "19px", fontWeight: 750, marginTop: "5px" }}>
            Intelligence
          </div>
          <div style={{ fontSize: "11px", color: "#c1d1c9", marginTop: "5px" }}>
            ADMINISTRATION PORTAL
          </div>
        </Link>

        <nav style={{ display: "grid", gap: "14px" }}>
          <div>
            <div style={{ color: "#9eb8aa", fontSize: "10px", letterSpacing: "1.5px", padding: "6px 10px" }}>
              COMMAND
            </div>
            <div style={{ display: "grid", gap: "4px" }}>
              {navLink({ label: "Overview", href: "/admin", icon: "◫" })}
              {showZeus && navLink({ label: "Zeus Coordinator", href: "/admin/zeus", icon: "⚡" })}
            </div>
          </div>

          <div>
            <div style={{ color: "#9eb8aa", fontSize: "10px", letterSpacing: "1.5px", padding: "6px 10px" }}>
              WORKSPACE
            </div>
            <div style={{ display: "grid", gap: "4px" }}>
              {workspaceItems.map(navLink)}
            </div>
          </div>

          <details open={advancedActive} style={{ padding: "0 0 4px" }}>
            <summary style={{
              color: "#9eb8aa", fontSize: "10px", letterSpacing: "1.5px",
              padding: "8px 10px", cursor: "pointer", listStylePosition: "inside"
            }}>
              MORE TOOLS
            </summary>
            <div style={{ display: "grid", gap: "4px", marginTop: "5px" }}>
              {advancedItems.map(navLink)}
            </div>
          </details>
        </nav>

        <div style={{ marginTop: "auto", borderTop: "1px solid #426454", paddingTop: "20px" }}>
          <div style={{ fontSize: "11px", color: "#a9c1b4", marginBottom: "6px" }}>
            SIGNED IN AS
          </div>
          <div style={{ fontSize: "13px", fontWeight: 700, marginBottom: "15px", overflowWrap: "anywhere" }}>
            {userName}
          </div>
          <Link href="/" style={{ color: "#e1d2a9", fontSize: "12px", display: "block", marginBottom: "15px" }}>
            View public website ↗
          </Link>
          <form action={signOut}>
            <button type="submit" style={{
              width: "100%", padding: "11px", borderRadius: "6px",
              border: "1px solid #789385", color: "white",
              background: "transparent", cursor: "pointer"
            }}>
              Sign Out
            </button>
          </form>
        </div>
      </aside>

      <main style={{ flex: 1, minWidth: 0 }}>
        <header style={{
          minHeight: "68px", background: "white", borderBottom: "1px solid #e7e9e4",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "12px 30px", gap: "12px"
        }}>
          <div>
            <div style={{ fontSize: "12px", color: "#7b877f" }}>Administration / Workspace</div>
            <div style={{ fontSize: "14px", fontWeight: 700, marginTop: "3px" }}>Platform Management</div>
          </div>
          <div style={{ fontSize: "12px", color: "#456b57", fontWeight: 700 }}>
            ADMIN ACCESS
          </div>
        </header>

        <div style={{ padding: "30px", maxWidth: "1500px", margin: "0 auto" }}>
          {children}
        </div>
      </main>
    </div>
  );
}
