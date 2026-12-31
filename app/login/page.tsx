"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export default function LoginPage() {
  const [error, formAction, pending] = useActionState(signIn, null);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#f5f3eb",
        padding: "24px",
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: "420px",
          background: "#ffffff",
          padding: "40px",
          borderRadius: "14px",
          boxShadow: "0 10px 35px rgba(0,0,0,0.08)",
        }}
      >
        <h1 style={{ color: "#164b38", marginBottom: "8px" }}>
          Administrator Login
        </h1>

        <p style={{ color: "#666", marginBottom: "28px" }}>
          Sign in to access the Rwanda Tourism Intelligence Admin Portal.
        </p>

        <form action={formAction}>
          <label style={{ display: "block", marginBottom: "8px" }}>
            Email address
          </label>

          <input
            type="email"
            name="email"
            required
            autoComplete="username"
            placeholder="Enter administrator email"
            style={{
              width: "100%",
              padding: "13px",
              marginBottom: "20px",
              border: "1px solid #ccc",
              borderRadius: "7px",
              boxSizing: "border-box",
            }}
          />

          <label style={{ display: "block", marginBottom: "8px" }}>
            Password
          </label>

          <input
            type="password"
            name="password"
            required
            autoComplete="current-password"
            placeholder="Enter your password"
            style={{
              width: "100%",
              padding: "13px",
              marginBottom: "20px",
              border: "1px solid #ccc",
              borderRadius: "7px",
              boxSizing: "border-box",
            }}
          />

          {error && (
            <div
              role="alert"
              style={{
                background: "#fff0f0",
                color: "#b42318",
                padding: "12px",
                borderRadius: "7px",
                marginBottom: "18px",
                fontSize: "14px",
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={pending}
            style={{
              width: "100%",
              padding: "14px",
              background: "#164b38",
              color: "#fff",
              border: "none",
              borderRadius: "7px",
              fontWeight: "bold",
              cursor: pending ? "wait" : "pointer",
            }}
          >
            {pending ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </section>
    </main>
  );
}