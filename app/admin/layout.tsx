
export const instant = false;

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminShell from "@/components/admin/admin-shell";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name, role")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile || profile.role !== "admin") {
    await supabase.auth.signOut();
    redirect("/login");
  }

  const { data: isSuperAdmin } = await supabase.rpc("is_super_admin");

  return (
    <AdminShell
      userName={profile.display_name || user.email || "Administrator"}
      showZeus={isSuperAdmin === true}
    >
      {children}
    </AdminShell>
  );
}
