"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";

import { useI18n } from "@/components/I18nProvider";
interface Me { email: string; name: string | null; hasPassword: boolean }

const inputCls =
  "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500";

export default function DeleteAccount() {
  const { t } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetch("/api/users").then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => {});
  }, []);

  const emailMatches = !!me && confirmEmail.trim().toLowerCase() === me.email.toLowerCase();
  const canDelete = emailMatches && (!me?.hasPassword || password.length > 0) && !deleting;

  async function handleDelete() {
    if (!canDelete) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch("/api/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmEmail, password: me?.hasPassword ? password : undefined }),
      });
      if (!res.ok) {
        setError((await res.json().catch(() => null))?.error ?? t("Failed to delete the account."));
        setDeleting(false);
        return;
      }
      await signOut({ callbackUrl: "/login" });
    } catch {
      setError(t("Failed to delete the account."));
      setDeleting(false);
    }
  }

  function cancel() {
    setOpen(false); setConfirmEmail(""); setPassword(""); setError("");
  }

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">{t("Your account")}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {me ? <>{t("Signed in as")}{" "}<span className="font-medium text-slate-700 dark:text-slate-200">{me.email}</span></> : t("Loading…")}
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-red-900/60 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-red-700 dark:text-red-400 mb-1">{t("Delete account")}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("Permanently deletes your account and everything in it: transactions, accounts, categories, budgets, goals, investments and connected platforms. This cannot be undone.")}
        </p>

        {!open ? (
          <button
            onClick={() => setOpen(true)}
            disabled={!me}
            className="mt-4 px-4 py-2 text-sm font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
          >
            {t("Delete my account…")}
          </button>
        ) : (
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="del-email" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t("Type your email")}{" "}<span className="font-semibold text-slate-700 dark:text-slate-300">{me?.email}</span>{" "}{t("to confirm")}
              </label>
              <input id="del-email" type="email" autoComplete="off" value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)} className={inputCls} />
            </div>
            {me?.hasPassword && (
              <div>
                <label htmlFor="del-pw" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Password")}</label>
                <input id="del-pw" type="password" autoComplete="current-password" value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleDelete()} className={inputCls} />
              </div>
            )}
            {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
            <div className="flex gap-2">
              <button onClick={cancel} disabled={deleting}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                {t("Cancel")}
              </button>
              <button onClick={handleDelete} disabled={!canDelete}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                {deleting ? t("Deleting…") : t("Permanently delete account")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
