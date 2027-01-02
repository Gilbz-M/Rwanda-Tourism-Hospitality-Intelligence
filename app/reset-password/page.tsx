"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { updatePassword } from "../login/actions";

export default function ResetPasswordPage() {
  const [message, formAction, pending] = useActionState(updatePassword, null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f5f3eb", padding: "24px" }}>
      <section style={{ width: "100%", maxWidth: "440px", background: "#fff", padding: "36px", borderRadius: "14px", boxShadow: "0 10px 35px rgba(0,0,0,.08)" }}>
        <p style={{ color: "#8a6a36", fontSize: "12px", fontWeight: 700, letterSpacing: "1.5px" }}>SECURE ACCOUNT UPDATE</p>
        <h1 style={{ color: "#164b38", margin: "8px 0" }}>Set a new password</h1>
        <p style={{ color: "#666", lineHeight: 1.6, marginBottom: "24px" }}>Choose a strong password you have not used here before.</p>
        <form action={formAction}>
          <label htmlFor="password" style={{ display: "block", marginBottom: "8px" }}>New password</label>
          <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
            <input id="password" name="password" type={showPassword ? "text" : "password"} required minLength={10} autoComplete="new-password" placeholder="At least 10 characters" style={{ flex: 1, minWidth: 0, padding: "13px", border: "1px solid #ccc", borderRadius: "7px" }} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ border: "1px solid #ccc", borderRadius: "7px", padding: "0 12px", background: "#fff", color: "#164b38" }}>{showPassword ? "Hide" : "Show"}</button>
          </div>
          <label htmlFor="confirmPassword" style={{ display: "block", marginBottom: "8px" }}>Confirm new password</label>
          <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
            <input id="confirmPassword" name="confirmPassword" type={showConfirm ? "text" : "password"} required minLength={10} autoComplete="new-password" placeholder="Enter the password again" style={{ flex: 1, minWidth: 0, padding: "13px", border: "1px solid #ccc", borderRadius: "7px" }} />
            <button type="button" onClick={() => setShowConfirm(!showConfirm)} style={{ border: "1px solid #ccc", borderRadius: "7px", padding: "0 12px", background: "#fff", color: "#164b38" }}>{showConfirm ? "Hide" : "Show"}</button>
          </div>
          {message && <p role="alert" style={{ background: "#fff0f0", color: "#b42318", padding: "12px", borderRadius: "7px", fontSize: "14px" }}>{message}</p>}
          <button type="submit" disabled={pending} style={{ width: "100%", padding: "14px", background: "#164b38", color: "#fff", border: 0, borderRadius: "7px", fontWeight: 700, marginTop: "10px", cursor: pending ? "wait" : "pointer" }}>{pending ? "Updating password..." : "Save new password"}</button>
        </form>
        <p style={{ textAlign: "center", marginTop: "22px" }}><Link href="/login" style={{ color: "#164b38", fontWeight: 600 }}>Return to login</Link></p>
      </section>
    </main>
  );
}
