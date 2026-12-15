"use client";

import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";

/** Parses what the user typed; null when empty (= the full amount), NaN when invalid. */
export function typedAmount(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

/** Problem with a typed allocation of a transaction of `total`, or null when it can be saved. */
export function allocationError(raw: string, total: number): string | null {
  const v = typedAmount(raw);
  if (v === null) return null;
  if (Number.isNaN(v) || v <= 0) return "Enter a valid amount.";
  if (v > Math.round(total * 100) / 100) return "The debt amount can't be more than the transaction.";
  return null;
}

/**
 * Amount of a transaction that goes to a debt, with the split shown underneath:
 * "Debt 30,00 € · Personal 1,87 € · Transaction stays 31,87 €". Empty = the full amount.
 */
export default function DebtAmountInput({ id, total, value, onChange, large, autoFocus }: {
  id: string; total: number; value: string; onChange: (v: string) => void; large?: boolean; autoFocus?: boolean;
}) {
  const { t } = useI18n();
  const v = typedAmount(value);
  const err = allocationError(value, total);
  const debt = v === null || Number.isNaN(v) ? total : v;
  const personal = Math.max(0, Math.round((total - debt) * 100) / 100);
  const inputCls = large
    ? "w-full px-4 py-3 text-lg rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
    : "w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500";
  const textCls = large ? "text-sm" : "text-xs";

  return (
    <div className="space-y-1">
      <label htmlFor={id} className={`block ${textCls} font-medium text-slate-500 dark:text-slate-400`}>{t("Amount for the debt")}</label>
      <input id={id} inputMode="decimal" autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={formatMoney(total)} aria-invalid={!!err} aria-describedby={`${id}-split`} className={inputCls} />
      <p id={`${id}-split`} className={`${textCls} tabular-nums ${err ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
        {err ? t(err) : personal > 0
          ? t("Debt {debt} · personal {personal} · the transaction stays {total}", { debt: formatMoney(debt), personal: formatMoney(personal), total: formatMoney(total) })
          : t("The whole transaction counts toward the debt")}
      </p>
    </div>
  );
}
