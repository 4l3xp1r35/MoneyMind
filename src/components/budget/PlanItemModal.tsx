"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import BackToClose from "@/components/BackToClose";
import { PLAN_LIMITS } from "@/lib/budgetPlans";

export interface PlanItemDraft { name: string; amount: number | null; note: string | null }

const input = "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500";

/** Adds or edits one slice of a plan: a name, an optional amount and an optional note. */
export default function PlanItemModal({ initial, onClose, onSave, onDelete }: {
  initial: PlanItemDraft | null;
  onClose: () => void;
  onSave: (item: PlanItemDraft) => Promise<void> | void;
  onDelete?: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(initial?.name ?? "");
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setTimeout(() => nameRef.current?.focus(), 50); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError(t("Give it a name."));
    const n = amount.trim() ? Number(amount.replace(",", ".")) : null;
    if (n !== null && (!Number.isFinite(n) || n < 0)) return setError(t("Enter a valid amount."));
    setSaving(true);
    setError("");
    try {
      await onSave({ name: name.trim(), amount: n || null, note: note.trim() || null });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Something went wrong"));
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <BackToClose onClose={onClose} />
      <div className="absolute inset-0 bg-black/45 pointer-events-none" />
      <div role="dialog" aria-modal="true" aria-labelledby="plan-item-title"
        className="relative bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-sm border border-slate-200 dark:border-slate-700 pb-[env(safe-area-inset-bottom)]">
        <form onSubmit={submit} className="px-6 py-5 space-y-4">
          <h2 id="plan-item-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">
            {initial ? t("Edit item") : t("Add an item")}
          </h2>
          <div>
            <label htmlFor="plan-item-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Name")}</label>
            <input id="plan-item-name" ref={nameRef} value={name} maxLength={PLAN_LIMITS.name} onChange={(e) => setName(e.target.value)}
              placeholder={t("Insurance, IMI, basmati rice…")} className={input} />
          </div>
          <div>
            <label htmlFor="plan-item-amount" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Amount (€, optional)")}</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 text-sm">€</span>
              <input id="plan-item-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className={`${input} pl-7 tabular-nums`} />
            </div>
          </div>
          <div>
            <label htmlFor="plan-item-note" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t("Note (optional)")}</label>
            <textarea id="plan-item-note" value={note} maxLength={PLAN_LIMITS.itemNote} rows={2} onChange={(e) => setNote(e.target.value)}
              placeholder={t("Paid yearly, 200 g, ask for a quote…")} className={`${input} resize-none`} />
          </div>

          {error && <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{error}</p>}

          <div className="flex items-center gap-2 pt-1">
            {onDelete && (
              <button type="button" onClick={onDelete} className="mr-auto px-3 py-2 text-sm font-medium rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30">
                {t("Delete")}
              </button>
            )}
            <button type="button" onClick={onClose} className={`${onDelete ? "" : "flex-1 "}px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800`}>
              {t("Cancel")}
            </button>
            <button type="submit" disabled={saving} className={`${onDelete ? "" : "flex-1 "}px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50`}>
              {saving ? t("Saving…") : t("Save")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
