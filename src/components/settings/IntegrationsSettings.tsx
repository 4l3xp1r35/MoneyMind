"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useI18n } from "@/components/I18nProvider";

import { confirmDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
interface DriveStatus { configured: boolean; connected: boolean; email: string | null }

/** Settings → Integrations: connect / disconnect the user's Google Drive (where invoice PDFs are kept). */
export default function IntegrationsSettings() {
  const { t } = useI18n();
  const params = useSearchParams();
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const result = params.get("drive"); // set by the OAuth callback

  async function load() {
    const res = await fetch("/api/integrations/google-drive");
    if (res.ok) setDrive(await res.json());
  }
  useEffect(() => { void load(); }, []);

  async function disconnect() {
    if (!(await confirmDialog(t("Disconnect Google Drive? Invoices already saved stay in your Drive, but you won't be able to attach new ones until you connect again.")))) return;
    setBusy(true);
    try { await fetch("/api/integrations/google-drive", { method: "DELETE" }); await load(); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      {result && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${result === "connected"
          ? "border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400"
          : "border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400"}`}>
          {result === "connected" ? t("Google Drive connected.") : result === "denied" ? t("Google Drive was not connected (permission not given).") : t("Could not connect Google Drive. Please try again.")}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 space-y-3">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-300"><Icon name="folder" size={20} /></span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Google Drive</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("Attach invoice PDFs to transactions. Files are kept in your own Drive, in the folder “MoneyMind - Faturas”; MoneyMind only stores a link and can only see the files it created.")}</p>
          </div>
        </div>

        {drive === null ? <p className="text-sm text-slate-500 dark:text-slate-400">{t("Loading…")}</p> : !drive.configured ? (
          <p className="text-sm text-amber-600 dark:text-amber-400">{t("Not set up on this server yet: it needs GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET (a Google Cloud OAuth client).")}</p>
        ) : drive.connected ? (
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm text-emerald-700 dark:text-emerald-400">✓ {t("Connected")}{drive.email ? ` · ${drive.email}` : ""}</p>
            <button onClick={() => void disconnect()} disabled={busy}
              className="px-4 py-2 text-sm rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50">
              {t("Disconnect")}
            </button>
          </div>
        ) : (
          <a href="/api/integrations/google-drive/connect?returnTo=%2Fsettings%3Ftab%3Dintegrations"
            className="inline-flex px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white">
            {t("Connect Google Drive")}
          </a>
        )}
      </div>
    </div>
  );
}
