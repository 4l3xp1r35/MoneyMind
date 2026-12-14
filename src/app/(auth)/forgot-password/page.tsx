"use client";

import { useState } from "react";
import Link from "next/link";

import { useI18n } from "@/components/I18nProvider";
export default function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? t("Something went wrong. Please try again."));
      } else {
        setSent(true);
      }
    } catch {
      setError(t("Something went wrong. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8">
      <h1 className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-1">{t("Forgot password")}</h1>

      {sent ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            {t("If an account exists for")}{" "}<span className="font-medium text-slate-700 dark:text-slate-300">{email}</span>{t(", we've sent a link to reset your password. The link is valid for 1 hour.")}
          </p>
          <Link
            href="/login"
            className="block w-full text-center py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {t("Back to sign in")}
          </Link>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{t("Enter your email and we'll send you a link to reset your password.")}</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Email")}</label>
              <input
                type="email"
                autoComplete="email"
                placeholder={t("you@example.com")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
                required
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? t("Sending…") : t("Send reset link")}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
            {t("Remembered it?")}{" "}
            <Link href="/login" className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline">
              {t("Sign in")}
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
