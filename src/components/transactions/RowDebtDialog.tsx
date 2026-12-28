"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import BackToClose from "@/components/BackToClose";
import LinkPurposePicker from "@/components/debts/LinkPurposePicker";
import { formatMoney } from "@/lib/money";
import type { DebtSummary, LinkPurpose } from "@/lib/debts";
import type { RowDebt } from "@/lib/importReview";

/** Loads the user's debts once per page (the review can open this dialog for many rows). */
let cache: Promise<DebtSummary[]> | null = null;
export function loadDebts(fresh = false): Promise<DebtSummary[]> {
  if (!cache || fresh) {
    cache = fetch("/api/debts").then((r) => (r.ok ? r.json() : [])).then((x) => (Array.isArray(x) ? x : [])).catch(() => []);
  }
  return cache;
}

/**
 * "Part of a debt?" for a statement row before it's imported: who it's with (from the user's debts) and
 * what it does to the balance. Nothing is saved here; the link is made by the import itself.
 */
export default function RowDebtDialog({ description, amount, value, onSave, onClose }: {
  description: string;
  amount: number;
  value?: RowDebt;
  onSave: (debt: RowDebt | undefined) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [debts, setDebts] = useState<DebtSummary[] | null>(null);
  const [debtId, setDebtId] = useState(value?.id ?? "");
  const [purpose, setPurpose] = useState<LinkPurpose | null>(value?.purpose ?? null);

  useEffect(() => { void loadDebts(true).then(setDebts); }, []);
  const debt = debts?.find((d) => d.id === debtId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <BackToClose onClose={onClose} />
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={t("Part of a debt with…")}
        className="relative w-full max-w-md space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-xl">
        <div>
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t("Part of a debt with…")}</h2>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{description || "—"} · {formatMoney(amount)}</p>
        </div>

        {debts === null ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("Loading…")}</p>
        ) : debts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t("No debts yet.")}{" "}
            <a href="/debts" target="_blank" rel="noreferrer" className="text-emerald-700 dark:text-emerald-400 hover:underline">{t("Create one in Debts")}</a>
          </p>
        ) : (
          <>
            <select aria-label={t("Debt")} value={debtId} onChange={(e) => { setDebtId(e.target.value); setPurpose(null); }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50">
              <option value="">{t("Who is it with?")}</option>
              {debts.map((d) => (
                <option key={d.id} value={d.id}>{d.name} · {t(d.kind === "I_OWE" ? "I owe" : "Owed to me")} {formatMoney(d.remaining)}</option>
              ))}
            </select>
            {debt && <LinkPurposePicker id="row-debt-purpose" debt={debt} amount={amount} value={purpose} onChange={setPurpose} />}
          </>
        )}

        <div className="flex gap-2 pt-1">
          {value && (
            <button type="button" onClick={() => onSave(undefined)}
              className="px-3 py-2 text-sm font-medium rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30">
              {t("Unlink")}
            </button>
          )}
          <button type="button" onClick={onClose}
            className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800">
            {t("Cancel")}
          </button>
          <button type="button" disabled={!debt || !purpose} onClick={() => debt && purpose && onSave({ id: debt.id, name: debt.name, purpose })}
            className="flex-1 py-2 text-sm font-medium rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40 disabled:cursor-not-allowed">
            {t("Done")}
          </button>
        </div>
      </div>
    </div>
  );
}
