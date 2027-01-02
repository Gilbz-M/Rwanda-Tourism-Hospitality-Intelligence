"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signIn(_previousState: string | null, formData: FormData): Promise<string | null> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || !password) return "Please enter both your email and password.";

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return "The email or password is incorrect. Please try again.";
  if (!data.user) return "We could not verify your account. Please try again.";

  const { data: profile, error: profileError } = await supabase.from("profiles").select("display_name, role").eq("id", data.user.id).maybeSingle();
  if (profileError || !profile) {
    await supabase.auth.signOut();
    return "Your account profile could not be verified. Please contact an administrator.";
  }
  if (profile.role !== "admin") {
    await supabase.auth.signOut();
    return "This account does not have administrator access.";
  }
  redirect("/admin");
}

export async function requestPasswordReset(_previousState: string | null, formData: FormData): Promise<string> {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";

  const supabase = await createClient();
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host");
  const protocol = headerStore.get("x-forwarded-proto") || "https";
  const origin = process.env.NEXT_PUBLIC_SITE_URL || (host ? `${protocol}://${host}` : "");
  if (!origin) return "Password recovery is temporarily unavailable. Please contact the administrator.";

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });
  if (error) return "We could not send the reset email right now. Please try again later.";
  return "If an account exists for that email, a password-reset link has been sent. Check your inbox and spam folder.";
}

export async function updatePassword(_previousState: string | null, formData: FormData): Promise<string> {
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");
  if (password.length < 10) return "Use a password with at least 10 characters.";
  if (password !== confirmPassword) return "The passwords do not match.";

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return "This reset link is invalid or has expired. Request a new password-reset link.";

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return "Your password could not be updated. Request a new reset link and try again.";
  redirect("/login?password=updated");
}
