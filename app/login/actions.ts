"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signIn(
  _previousState: string | null,
  formData: FormData
): Promise<string | null> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (!email || !password) {
    return "Please enter both your email and password.";
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return `Authentication failed: ${error.message}`;
  }

  if (!data.user) {
    return "Authentication succeeded, but no user account was returned.";
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("display_name, role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError) {
    await supabase.auth.signOut();
    return `Profile check failed: ${profileError.message}`;
  }

  if (!profile) {
    await supabase.auth.signOut();
    return "Your account has no profile in the profiles table.";
  }

  if (profile.role !== "admin") {
    await supabase.auth.signOut();
    return `Access denied. Your account role is "${profile.role}", not "admin".`;
  }

  redirect("/admin");
}