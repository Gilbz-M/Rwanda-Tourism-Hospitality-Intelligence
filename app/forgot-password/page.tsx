"use client";

import { useActionState } from "react";
import Link from "next/link";
import { requestPasswordReset } from "../login/actions";

export default function ForgotPasswordPage() {
  const [message, formAction, pending] = useActionState(requestPasswordReset, null);
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f5f3eb", padding: "24px" }}>
      <section style={{ width: "100%", maxWidth: "440px", background: "#fff", padding: "36px", borderRadius: "14px", boxShadow: "0 10px 35px rgba(0,0,0,.08)" }}>
        <p style={{ color: "#8a6a36", fontSize: "12px", fontWeight: 700, letterSpacing: "1.5px" }}>ACCOUNT RECOVERY</p>
        <h1 style={{ color: "#164b38", margin: "8px 0" }}>Forgot your password?</h1>
        <p style={{ color: "#666", lineHeight: 1.6, marginBottom: "24px" }}>Enter the email address registered to your account. We will send a secure link to create a new password.</p>
        <form action={formAction}>
          <label htmlFor="email" style={{ display: "block", marginBottom: "8px" }}>Registered email address</label>
          <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" style={{ width: "100%", boxSizing: "border-box", padding: "13px", border: "1px solid #ccc", borderRadius: "7px", marginBottom: "18px" }} />
          {message && <p role="status" style={{ background: "#eef6f0", color: "#164b38", padding: "12px", borderRadius: "7px", fontSize: "14px", lineHeight: 1.5 }}>{message}</p>}
          <button type="submit" disabled={pending} style={{ width: "100%", padding: "14px", background: "#164b38", color: "#fff", border: 0, borderRadius: "7px", fontWeight: 700, marginTop: "12px", cursor: pending ? "wait" : "pointer" }}>{pending ? "Sending link..." : "Send password-reset link"}</button>
        </form>
        <p style={{ textAlign: "center", marginTop: "22px" }}><Link href="/login" style={{ color: "#164b38", fontWeight: 600 }}>Back to login</Link></p>
      </section>
    </main>
  );
}
