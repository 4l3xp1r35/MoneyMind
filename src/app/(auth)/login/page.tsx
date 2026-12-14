"use client";

export const dynamic = "force-dynamic";

import { Suspense, useEffect, useState } from "react";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

import { useI18n } from "@/components/I18nProvider";
function LoginForm() {
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status } = useSession();
  // "Switch account" from the user menu passes ?email= to prefill the form
  const [form, setForm] = useState(() => ({ email: (searchParams.get("email") ?? "").slice(0, 254), password: "" }));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Already logged in → go where they came from (or dashboard)
  useEffect(() => {
    if (status === "authenticated") {
      const raw = searchParams.get("callbackUrl") ?? "/";
      // Prevent redirect loops: only allow relative paths that aren't the login page
      let callbackUrl = "/";
      try {
        const parsed = new URL(raw, window.location.origin);
        if (parsed.origin === window.location.origin && !parsed.pathname.startsWith("/login") && !parsed.pathname.startsWith("/api/auth")) {
          callbackUrl = parsed.pathname + parsed.search;
        }
      } catch {
        if (raw.startsWith("/") && !raw.startsWith("/login") && !raw.startsWith("/api/auth")) {
          callbackUrl = raw;
        }
      }
      router.replace(callbackUrl);
    }
  }, [status, router, searchParams]);

  function getSafeCallbackUrl() {
    const raw = searchParams.get("callbackUrl") ?? "/";
    try {
      const parsed = new URL(raw, window.location.origin);
      if (parsed.origin === window.location.origin && !parsed.pathname.startsWith("/login") && !parsed.pathname.startsWith("/api/auth")) {
        return parsed.pathname + parsed.search;
      }
    } catch {
      if (raw.startsWith("/") && !raw.startsWith("/login") && !raw.startsWith("/api/auth")) {
        return raw;
      }
    }
    return "/";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const res = await signIn("credentials", {
      email: form.email,
      password: form.password,
      redirect: false,
    });

    if (res?.error) {
      setError(t("Invalid email or password."));
      setLoading(false);
    } else {
      router.replace(getSafeCallbackUrl());
    }
  }

  async function handleGitHub() {
    setLoading(true);
    await signIn("github", { callbackUrl: getSafeCallbackUrl() });
  }

  if (status === "loading" || status === "authenticated") {
    return null;
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8">
      <h1 className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-1">{t("Welcome back")}</h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{t("Sign in to your account")}</p>

      {/* GitHub OAuth */}
      <button
        type="button"
        onClick={handleGitHub}
        disabled={loading}
        className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 mb-5"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
        </svg>
        {t("Continue with GitHub")}
      </button>

      <div className="flex items-center gap-3 mb-5">
        <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("or")}</span>
        <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            {t("Email")}
          </label>
          <input
            type="email"
            autoComplete="email"
            placeholder={t("you@example.com")}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
            required
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t("Password")}
            </label>
            <Link href="/forgot-password" className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline">
              {t("Forgot password?")}
            </Link>
          </div>
          <input
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
            required
          />
        </div>

        {error && (
          <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? t("Signing in…") : t("Sign in")}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
        {t("Don't have an account?")}{" "}
        <Link href="/register" className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline">
          {t("Create one")}
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
