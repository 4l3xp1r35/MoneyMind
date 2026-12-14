"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";

import { confirmDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
interface Attachment { id: string; fileName: string; size: number; webViewLink: string | null; createdAt: string }
interface DriveStatus { configured: boolean; connected: boolean; email: string | null }

const MAX_BYTES = 4 * 1024 * 1024;
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Invoice PDFs of a transaction, kept in the user's own Google Drive (only the reference is stored here).
 * `variant="sheet"` = dark, touch-sized look of the mobile sheets.
 */
export default function AttachmentsPanel({ transactionId, variant = "card", onChange }: {
  transactionId: string; variant?: "card" | "sheet"; onChange?: (count: number) => void;
}) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Attachment[] | null>(null);
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sheet = variant === "sheet";

  const load = useCallback(async () => {
    const [a, d] = await Promise.all([fetch(`/api/transactions/${encodeURIComponent(transactionId)}/attachments`), fetch("/api/integrations/google-drive")]);
    if (a.ok) { const list: Attachment[] = await a.json(); setItems(list); onChange?.(list.length); }
    if (d.ok) setDrive(await d.json());
  }, [transactionId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  async function upload(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setError(null);
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) { setError(t("Only PDF files are allowed")); return; }
    if (file.size > MAX_BYTES) { setError(t("The PDF is too large (max 4 MB).")); return; }
    setUploading(true);
    try {
      const res = await fetch(`/api/transactions/${encodeURIComponent(transactionId)}/attachments`, {
        method: "POST", headers: { "Content-Type": "application/pdf", "X-File-Name": encodeURIComponent(file.name) }, body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(t(data.error ?? "Unknown error")); return; }
      await load();
    } finally { setUploading(false); }
  }

  async function remove(a: Attachment) {
    if (!(await confirmDialog(t("Remove “{name}” from this transaction? The file goes to the Google Drive bin.", { name: a.fileName })))) return;
    await fetch(`/api/attachments/${encodeURIComponent(a.id)}`, { method: "DELETE" });
    await load();
  }

  const connectHref = `/api/integrations/google-drive/connect?returnTo=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname + window.location.search : "/transactions")}`;

  const box = sheet ? "rounded-2xl bg-slate-800/60 p-4 space-y-3" : "rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2";
  const title = sheet ? "text-sm font-semibold text-slate-500 dark:text-slate-400" : "text-xs font-medium text-slate-500 dark:text-slate-400";
  const btn = sheet
    ? "w-full min-h-12 rounded-xl bg-slate-700 text-slate-100 text-base font-semibold active:bg-slate-600 disabled:opacity-50"
    : "px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50";

  return (
    <div className={box}>
      <p className={title}><Icon name="paperclip" size={13} className="mr-1 -mt-0.5" />{t("Invoice / documents")}</p>

      {items && items.length > 0 && (
        <ul className={sheet ? "space-y-2" : "space-y-1"}>
          {items.map((a) => (
            <li key={a.id} className="flex items-center gap-2">
              <span className={sheet ? "text-xl" : "text-base"}>📄</span>
              <div className="flex-1 min-w-0">
                <p className={`truncate ${sheet ? "text-base text-slate-100" : "text-sm text-slate-700 dark:text-slate-200"}`}>{a.fileName}</p>
                <p className={sheet ? "text-sm text-slate-500 dark:text-slate-400" : "text-xs text-slate-500 dark:text-slate-400"}>{kb(a.size)} · Google Drive</p>
              </div>
              {a.webViewLink && (
                <a href={a.webViewLink} target="_blank" rel="noopener noreferrer"
                  className={sheet ? "h-11 px-4 rounded-xl bg-indigo-950/60 text-indigo-300 text-sm font-semibold flex items-center active:bg-indigo-900/60" : "px-2.5 py-1 text-xs font-medium rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"}>
                  {t("Open")} ↗
                </a>
              )}
              <button type="button" onClick={() => void remove(a)} aria-label={t("Remove")}
                className={sheet ? "w-11 h-11 rounded-xl text-slate-500 dark:text-slate-400 active:bg-red-950/50 active:text-red-400" : "w-8 h-8 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"}><Icon name="close" size={16} /></button>
            </li>
          ))}
        </ul>
      )}

      {drive === null ? (
        <p className={sheet ? "text-sm text-slate-500 dark:text-slate-400" : "text-xs text-slate-500 dark:text-slate-400"}>{t("Loading…")}</p>
      ) : !drive.configured ? (
        <p className={sheet ? "text-sm text-slate-500 dark:text-slate-400" : "text-xs text-slate-500 dark:text-slate-400"}>{t("Attaching invoices needs Google Drive, which isn't set up on this server yet.")}</p>
      ) : !drive.connected ? (
        <div className="space-y-1">
          <a href={connectHref} className={`${btn} inline-flex items-center justify-center`}>{t("Connect Google Drive to attach invoices")}</a>
          <p className={sheet ? "text-sm text-slate-500 dark:text-slate-400" : "text-xs text-slate-500 dark:text-slate-400"}>{t("Invoices are kept in your own Drive — MoneyMind only sees the files it creates.")}</p>
        </div>
      ) : (
        <>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className={btn}>
            {uploading ? t("Uploading to Google Drive…") : <><Icon name="paperclip" size={14} className="mr-1.5 -mt-0.5" />{t("Attach invoice (PDF)")}</>}
          </button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
          <p className={sheet ? "text-xs text-slate-500 dark:text-slate-400" : "text-xs text-slate-500 dark:text-slate-400"}>{t("Saved in your Google Drive ({email}) · folder “MoneyMind - Faturas”", { email: drive.email ?? "" })}</p>
        </>
      )}
      {error && <p className={sheet ? "text-sm text-red-400" : "text-xs text-red-700 dark:text-red-400"}>{error}</p>}
    </div>
  );
}
