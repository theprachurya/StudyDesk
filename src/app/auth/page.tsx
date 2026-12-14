"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import Link from "next/link";
import { DemoSignInButton } from "@/components/DemoSignInButton";

export default function AuthPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      if (mode === "signUp") {
        const response = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            ...(name.trim() ? { name: name.trim() } : {}),
          }),
        });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) {
          setError(result.error ?? "Unable to create your student account.");
          return;
        }
      }

      const result = await signIn("credentials", {
        redirect: false,
        email,
        password,
        callbackUrl: "/today",
      });
      if (result?.error) {
        setError("That email and password do not match.");
        return;
      }
      window.location.assign(result?.url ?? "/today");
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="w-full max-w-md relative z-10 mx-auto my-12 px-4">
      <div className="mb-4">
        <Link href="/" className="font-label-mono text-xs uppercase font-bold text-on-surface-variant hover:text-primary">
          ← Back to InkQuest Home
        </Link>
      </div>

      <div className="bg-surface border-4 border-on-surface shadow-[10px_10px_0px_0px_var(--ink)] p-6 relative">
        <div className="border-b-4 border-on-surface pb-4 mb-6">
          <h1 className="font-display-xl text-4xl md:text-5xl text-primary italic uppercase -skew-x-2 leading-none">
            {mode === "signIn" ? "SIGN IN" : "CREATE VAULT"}
          </h1>
          <p className="font-label-mono text-label-mono text-on-surface-variant mt-2 uppercase">
            {mode === "signIn" ? "Access your study plans, flashcards & grades" : "Start your private student workspace"}
          </p>
        </div>

        <form onSubmit={handleCredentialsLogin} className="space-y-4">
          {mode === "signUp" && (
            <div>
              <label className="block font-label-mono text-label-mono text-on-surface mb-1 uppercase" htmlFor="name">
                Full Name
              </label>
              <input
                className="w-full bg-background border-4 border-on-surface font-body-lg text-on-surface px-4 py-2.5 focus:outline-none focus:border-primary"
                id="name"
                name="name"
                placeholder="e.g. Priya Sharma"
                maxLength={80}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <div>
            <label className="block font-label-mono text-label-mono text-on-surface mb-1 uppercase" htmlFor="email">
              Student Email
            </label>
            <input
              className="w-full bg-background border-4 border-on-surface font-body-lg text-on-surface px-4 py-2.5 focus:outline-none focus:border-primary"
              id="email"
              name="email"
              placeholder="student@university.edu"
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block font-label-mono text-label-mono text-on-surface uppercase" htmlFor="password">
                Password
              </label>
              {mode === "signUp" && (
                <span className="font-label-mono text-xs text-on-surface-variant">12+ characters</span>
              )}
            </div>
            <input
              className="w-full bg-background border-4 border-on-surface font-body-lg text-on-surface px-4 py-2.5 focus:outline-none focus:border-primary"
              id="password"
              name="password"
              placeholder="••••••••••••"
              required
              minLength={mode === "signUp" ? 12 : undefined}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="border-4 border-on-surface bg-error px-3 py-2 font-label-mono text-sm text-white" role="alert">
              {error}
            </p>
          )}

          <div className="pt-2 flex flex-col gap-3">
            <button
              disabled={isSubmitting}
              className="sticker-hover w-full bg-primary border-4 border-on-surface brutal-shadow py-3 flex items-center justify-center gap-2 transition-all disabled:opacity-60"
              type="submit"
            >
              <span className="font-headline-md text-headline-md text-on-primary uppercase italic -skew-x-2">
                {isSubmitting ? "LOADING..." : mode === "signIn" ? "START SESSION" : "CREATE ACCOUNT"}
              </span>
              <span className="material-symbols-outlined text-on-primary">play_arrow</span>
            </button>
          </div>
        </form>

        <div className="mt-6 pt-5 border-t-4 border-dashed border-on-surface text-center space-y-2">
          <p className="font-label-mono text-xs uppercase font-bold text-on-surface-variant">
            Just exploring InkQuest?
          </p>
          <DemoSignInButton
            label="⚡ Launch Instant Student Demo"
            className="w-full bg-zap text-[#141414] border-4 border-on-surface brutal-shadow py-3 px-4 font-headline-md uppercase text-sm hover:brightness-95 transition-all"
          />
        </div>

        <div className="absolute -top-4 -left-4 bg-secondary border-4 border-on-surface p-2 shadow-[4px_4px_0px_0px_var(--ink)] rotate-3">
          <span className="font-label-mono text-xs font-bold text-on-secondary uppercase">INKQUEST</span>
        </div>
      </div>

      <div className="text-center mt-6">
        <p className="font-body-md text-body-md text-on-surface">
          {mode === "signIn" ? "New to InkQuest?" : "Already have an account?"}{" "}
          <button
            className="font-bold text-primary hover:underline"
            type="button"
            onClick={() => {
              setMode(mode === "signIn" ? "signUp" : "signIn");
              setError(null);
            }}
          >
            {mode === "signIn" ? "Create Account" : "Sign In"}
          </button>
        </p>
      </div>
    </main>
  );
}
