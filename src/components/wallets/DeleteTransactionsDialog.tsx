"use client";

import { useEffect, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import BackToClose from "@/components/BackToClose";
interface Props {
  wallet: { id: string; name: string; icon: string };
  onClose: () => void;
  onDeleted: (count: number) => void;
}

/** Deletes an account's transactions — all of them, or only those in a date range. */
export default function DeleteTransactionsDialog({ wallet, onClose, onDeleted }: Props) {
  const { t } = useI18n();
  const [scope, setScope]       = useState<"all" | "range">("all");
  const [from, setFrom]         = useState("");
  const [to, setTo]             = useState("");
  const [confirm, setConfirm]   = useState("");
  const [count, setCount]       = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError]       = useState("");

  function query() {
    const p = new URLSearchParams({ walletId: wallet.id });
    if (scope === "range") {
      if (from) p.set("from", from);
      if (to) p.set("to", to);
    }
    return p;
  }

  // Live count of what would be deleted
  useEffect(() => {
    if (scope === "range" && !from && !to) { setCount(null); return; }
    let cancelled = false;
    setCount(null);
    const p = query();
    p.set("limit", "1");
    fetch(`/api/transactions?${p}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setCount(d ? d.total ?? 0 : null); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, from, to, wallet.id]);

  const canDelete = confirm === "DELETE" && !!count && !deleting;

  async function handleDelete() {
    setDeleting(true); setError("");
    try {
      const res = await fetch("/api/transactions/bulk-delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "filtered", confirm: "DELETE", query: query().toString() }),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error ?? t("Failed to delete")); return; }
      onDeleted(json.deleted ?? 0);
    } finally {
      setDeleting(false);
    }
  }

  const inputCls = "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500/40 focus:border-red-500";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <BackToClose onClose={() => { if (!deleting) onClose(); }} />
      <div className="absolute inset-0 bg-black/50" onClick={() => !deleting && onClose()} />
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{t("Delete transactions")}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t("From")}{" "}<span className="font-medium text-slate-700 dark:text-slate-300">{wallet.icon} {wallet.name}</span>{t(". This can't be undone. Transfers are removed from both accounts. The account itself is kept.")}
          </p>
        </div>

        <div className="space-y-2">
          {([
            ["all", "All transactions in this account"],
            ["range", "Only a date range"],
          ] as const).map(([value, label]) => (
            <label key={value} className={`flex items-center gap-3 rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
              scope === value ? "border-red-300 dark:border-red-800 bg-red-50/60 dark:bg-red-950/20" : "border-slate-200 dark:border-slate-700"
            }`}>
              <input type="radio" name="deleteScope" checked={scope === value} onChange={() => setScope(value)} className="text-red-700 dark:text-red-400 focus:ring-red-500" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{t(label)}</span>
            </label>
          ))}
          {scope === "range" && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("From")}</label>
                <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("To")}</label>
                <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-400">
          {scope === "range" && !from && !to
            ? t("Pick at least one date.")
            : count === null ? t("Counting…") : <>{t(count === 1 ? "{n} transaction will be deleted." : "{n} transactions will be deleted.", { n: count })}</>}
        </p>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t("Type")}{" "}<span className="font-mono font-semibold text-red-700 dark:text-red-400">DELETE</span>{" "}{t("to confirm")}</label>
          <input autoFocus value={confirm} onChange={(e) => setConfirm(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && canDelete) handleDelete(); }} className={inputCls} />
        </div>

        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={deleting}
            className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t("Cancel")}
          </button>
          <button onClick={handleDelete} disabled={!canDelete}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            {deleting ? t("Deleting…") : (count ? t(count === 1 ? "Delete {n} transaction" : "Delete {n} transactions", { n: count }) : t("Delete transactions"))}
          </button>
        </div>
      </div>
    </div>
  );
}
