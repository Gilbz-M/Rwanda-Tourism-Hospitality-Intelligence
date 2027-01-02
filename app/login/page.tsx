"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { signIn } from "./actions";

export default function LoginPage() {
  const [error, formAction, pending] = useActionState(signIn, null);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordUpdated, setPasswordUpdated] = useState(false);

  useEffect(() => {
    setPasswordUpdated(new URLSearchParams(window.location.search).get("password") === "updated");
  }, []);

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f5f3eb", padding: "24px" }}>
      <section style={{ width: "100%", maxWidth: "420px", background: "#fff", padding: "40px", borderRadius: "14px", boxShadow: "0 10px 35px rgba(0,0,0,0.08)" }}>
        <h1 style={{ color: "#164b38", marginBottom: "8px" }}>Administrator Login</h1>
        <p style={{ color: "#666", marginBottom: "28px" }}>Sign in to access the Rwanda Tourism Intelligence Admin Portal.</p>
        {passwordUpdated && <p role="status" style={{ background: "#eef6f0", color: "#164b38", padding: "12px", borderRadius: "7px", marginBottom: "18px", fontSize: "14px" }}>Your password has been updated. Sign in using your new password.</p>}
        <form action={formAction}>
          <label htmlFor="email" style={{ display: "block", marginBottom: "8px" }}>Email address</label>
          <input id="email" type="email" name="email" required autoComplete="username" placeholder="Enter your registered email" style={{ width: "100%", padding: "13px", marginBottom: "20px", border: "1px solid #ccc", borderRadius: "7px", boxSizing: "border-box" }} />
          <label htmlFor="password" style={{ display: "block", marginBottom: "8px" }}>Password</label>
          <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
            <input id="password" type={showPassword ? "text" : "password"} name="password" required autoComplete="current-password" placeholder="Enter your password" style={{ flex:  1, minWidth: 0, padding: "13px", border: "1px solid #ccc", borderRadius: "7px", boxSizing: "border-box" }} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ padding: "0 12px", border: "1px solid #ccc", borderRadius: "7px", background: "#fff", color: "#164b38" }}>{showPassword ? "Hide" : "Show"}</button>
          </div>
          <div style={{ textAlign: "right", marginBottom: "20px" }}><Link href="/forgot-password" style={{ color: "#164b38", fontSize: "14px", fontWeight: 600 }}>Forgot password?</Link></div>
          {error && <div role="alert" style={{ background: "#fff0f0", color: "#b42318", padding: "12px", borderRadius: "7px", marginBottom: "18px", fontSize: "14px" }}>{error}</div>}
          <button type="submit" disabled={pending} style={{ width: "100%", padding: "14px", background: "#164b38", color: "#fff", border: "none", borderRadius: "7px", fontWeight: "bold", cursor: pending ? "wait" : "pointer" }}>{pending ? "Signing in..." : "Sign In"}</button>
        </form>
      </section>
    </main>
  );
}
