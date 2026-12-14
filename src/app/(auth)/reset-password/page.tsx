"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

import { useI18n } from "@/components/I18nProvider";
const inputClass =
  "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500";

function ResetPasswordForm() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (form.password.length < 8) {
      setError(t("Password must be at least 8 characters."));
      return;
    }
    if (form.password !== form.confirm) {
      setError(t("Passwords don't match."));
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: form.password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t("Something went wrong. Please try again."));
      } else {
        setDone(true);
      }
    } catch {
      setError(t("Something went wrong. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8">
      <h1 className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-1">{t("Reset password")}</h1>

      {!token ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{t("This reset link is invalid. Please request a new one.")}</p>
          <Link href="/forgot-password" className="text-sm text-emerald-700 dark:text-emerald-400 font-medium hover:underline">
            {t("Request a new link")}
          </Link>
        </>
      ) : done ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{t("Your password has been updated. You can now sign in with your new password.")}</p>
          <Link
            href="/login"
            className="block w-full text-center py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {t("Sign in")}
          </Link>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{t("Choose a new password for your account.")}</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("New password")}</label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder={t("At least 8 characters")}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className={inputClass}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Confirm password")}</label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={form.confirm}
                onChange={(e) => setForm({ ...form, confirm: e.target.value })}
                className={inputClass}
                required
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">
                {error}{" "}
                {error.includes("link") && (
                  <Link href="/forgot-password" className="underline font-medium">
                    {t("Request a new link")}
                  </Link>
                )}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? t("Saving…") : t("Set new password")}
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
