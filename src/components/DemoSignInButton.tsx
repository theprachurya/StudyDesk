"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";

export function DemoSignInButton({
  className = "",
  label = "Try Live Student Demo",
}: {
  className?: string;
  label?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleDemoLogin() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = (await res.json()) as { email?: string; password?: string; error?: string };
      if (!res.ok || !data.email || !data.password) {
        throw new Error(data.error || "Unable to launch demo");
      }
      const login = await signIn("credentials", {
        redirect: true,
        email: data.email,
        password: data.password,
        callbackUrl: "/today",
      });
      if (login?.error) {
        throw new Error("Could not sign in to demo workspace");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo launch failed");
      setLoading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => void handleDemoLogin()}
        disabled={loading}
        className={
          className ||
          "bg-zap text-[#141414] border-4 border-black-border brutal-shadow font-headline-md text-headline-md px-8 py-4 uppercase tracking-wider hover:-rotate-1 hover:scale-105 transition-transform active:scale-95 disabled:opacity-60"
        }
      >
        {loading ? "Preparing Demo Workspace..." : label}
      </button>
      {error && (
        <span className="font-label-mono text-xs text-error font-bold">{error}</span>
      )}
    </div>
  );
}
