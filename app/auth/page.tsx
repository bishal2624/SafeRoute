"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Lock, ShieldCheck, UserPlus } from "lucide-react";
import { useAuth } from "@/components/AuthContext";

function AuthFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/planner";
  const { refreshUser } = useAuth();

  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const showDemoHint = process.env.NEXT_PUBLIC_ENABLE_DEMO_MODE !== "false";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const endpoint = tab === "signin" ? "/api/auth/signin" : "/api/auth/signup";
      const payload =
        tab === "signin" ? { email, password } : { displayName, email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        error?: { message?: string; details?: { issues?: Array<{ message: string }> } };
      };

      if (!res.ok) {
        const issueDetail = data.error?.details?.issues?.[0]?.message;
        setErrorMsg(issueDetail || data.error?.message || "Authentication failed.");
        return;
      }

      await refreshUser();
      router.push(nextPath.startsWith("/") ? nextPath : "/planner");
      router.refresh();
    } catch {
      setErrorMsg("Network error while communicating with authentication service.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="rounded-xl bg-[var(--sr-safe-soft)] p-2.5 text-[var(--sr-safe)]">
            {tab === "signin" ? (
              <Lock className="h-5 w-5" aria-hidden="true" />
            ) : (
              <UserPlus className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h1 className="font-sr-display text-xl font-semibold text-[var(--sr-ink)]">
              {tab === "signin" ? "Sign in to SafeRoute" : "Create a SafeRoute account"}
            </h1>
            <p className="text-xs text-[var(--sr-secondary)]">
              Required for submitting safety reports, confirming observations, and sharing journeys.
            </p>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-2 rounded-xl bg-[var(--sr-raised)] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("signin");
              setErrorMsg(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              tab === "signin"
                ? "bg-[var(--sr-card)] text-[var(--sr-ink)] shadow-xs"
                : "text-[var(--sr-secondary)] hover:text-[var(--sr-ink)]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("signup");
              setErrorMsg(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              tab === "signup"
                ? "bg-[var(--sr-card)] text-[var(--sr-ink)] shadow-xs"
                : "text-[var(--sr-secondary)] hover:text-[var(--sr-ink)]"
            }`}
          >
            Sign up
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === "signup" && (
            <div>
              <label
                htmlFor="displayName"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--sr-secondary)]"
              >
                Display Name
              </label>
              <input
                id="displayName"
                name="displayName"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Commuter A"
                className="w-full rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] px-3.5 py-2.5 text-sm text-[var(--sr-ink)] placeholder:text-[var(--sr-muted)] focus:border-[var(--sr-safe)] focus:bg-[var(--sr-card)] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="email"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--sr-secondary)]"
            >
              Email Address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] px-3.5 py-2.5 text-sm text-[var(--sr-ink)] placeholder:text-[var(--sr-muted)] focus:border-[var(--sr-safe)] focus:bg-[var(--sr-card)] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--sr-secondary)]"
            >
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={tab === "signup" ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={tab === "signin" ? "current-password" : "new-password"}
              className="w-full rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] px-3.5 py-2.5 text-sm text-[var(--sr-ink)] placeholder:text-[var(--sr-muted)] focus:border-[var(--sr-safe)] focus:bg-[var(--sr-card)] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            {tab === "signup" && (
              <p className="mt-1 text-[11px] text-[var(--sr-muted)]">
                Minimum 8 characters, including at least one letter and one number.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          >
            {submitting
              ? "Please wait..."
              : tab === "signin"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        {showDemoHint && (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/45 dark:text-amber-100">
            <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
              <ShieldCheck className="h-4 w-4 text-amber-700 dark:text-amber-300" aria-hidden="true" />
              Development Demo Accounts (Local Testing Only)
            </div>
            <p className="mt-1 text-amber-900/90 dark:text-amber-200/90">
              If you seeded local demo accounts via{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono dark:bg-amber-900/60">npx prisma db seed</code>
              , test commuter (<code className="font-mono">demo-commuter@saferoute.local</code>) and
              moderator (<code className="font-mono">demo-moderator@saferoute.local</code>) use the
              password configured in <code className="font-mono">SEED_DEMO_PASSWORD</code>. Not
              active in production deployments.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-4 py-12 text-sm text-[var(--sr-muted)]">
          Loading authentication...
        </div>
      }
    >
      <AuthFormInner />
    </Suspense>
  );
}
