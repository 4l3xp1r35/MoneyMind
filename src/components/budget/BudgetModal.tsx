"use client";

import { useEffect, useRef, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
import BackToClose from "@/components/BackToClose";
import { formatMonth } from "@/components/mobile/MonthSwitcher";
import { MAX_INTERVAL, type BudgetUnit } from "@/lib/budgetPeriod";

interface BudgetItem {
  categoryId: string;
  categoryName: string;
  budgetId: string | null;
  limit: number | null;
  spent: number;
  /** Amount as entered, for one period */
  amount?: number | null;
  startMonth?: string | null;
  intervalCount?: number;
  intervalUnit?: BudgetUnit;
  oneOff?: boolean;
}

interface Props {
  open: boolean;
  item: BudgetItem | null;
  month: string;
  onClose: () => void;
  onSaved: () => void;
}

const UNITS: { value: BudgetUnit; label: string }[] = [
  { value: "DAY", label: "Day(s)" },
  { value: "WEEK", label: "Week(s)" },
  { value: "MONTH", label: "Month(s)" },
  { value: "YEAR", label: "Year(s)" },
];

const field = "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60";

export default function BudgetModal({ open, item, month, onClose, onSaved }: Props) {
  const { t } = useI18n();
  const [mode,        setMode]        = useState<"fixed" | "percent">("fixed");
  const [amount,      setAmount]      = useState("");
  const [percent,     setPercent]     = useState("");
  const [count,       setCount]       = useState("1");
  const [unit,        setUnit]        = useState<BudgetUnit>("MONTH");
  const [oneOff,      setOneOff]      = useState(false);
  const [monthIncome, setMonthIncome] = useState<number | null>(null);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Fetch previous month's income (salary arrives end-of-month, so last month = this month's budget base)
  useEffect(() => {
    if (!open) return;
    const [y, m] = month.split("-").map(Number);
    const prev = new Date(y, m - 2, 1);
    const prevParam = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
    fetch(`/api/dashboard?month=${prevParam}`)
      .then((r) => r.json())
      .then((d) => setMonthIncome(d?.currentMonth?.income ?? null))
      .catch(() => setMonthIncome(null));
  }, [open, month]);

  useEffect(() => {
    if (!open) return;
    setMode("fixed");
    const a = item?.amount ?? item?.limit;
    setAmount(a ? a.toFixed(2) : "");
    setPercent("");
    setCount(String(item?.budgetId ? item.intervalCount ?? 1 : 1));
    setUnit(item?.budgetId ? item.intervalUnit ?? "MONTH" : "MONTH");
    setOneOff(item?.budgetId ? !!item.oneOff : false);
    setError("");
    setTimeout(() => inputRef.current?.focus(), 50);
  }, [open, item]);

  // Sync percent → amount and vice versa
  function handlePercentChange(val: string) {
    setPercent(val);
    const p = parseFloat(val);
    if (!isNaN(p) && monthIncome) {
      setAmount(((p / 100) * monthIncome).toFixed(2));
    }
  }

  function handleAmountChange(val: string) {
    setAmount(val);
    if (mode === "percent" && monthIncome) {
      const a = parseFloat(val);
      if (!isNaN(a) && monthIncome > 0) setPercent(((a / monthIncome) * 100).toFixed(1));
    }
  }

  function switchMode(m: "fixed" | "percent") {
    setMode(m);
    if (m === "percent" && monthIncome && amount) {
      const a = parseFloat(amount);
      if (!isNaN(a) && monthIncome > 0) setPercent(((a / monthIncome) * 100).toFixed(1));
    }
  }

  const stepCount = (d: number) => setCount((c) => String(Math.min(MAX_INTERVAL, Math.max(1, (parseInt(c) || 1) + d))));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const finalAmount = parseFloat(amount.replace(",", "."));
    if (!amount || !(finalAmount > 0)) {
      setError(t("Enter a valid amount."));
      return;
    }
    const n = parseInt(count);
    if (!oneOff && !(n >= 1 && n <= MAX_INTERVAL)) {
      setError(t("The interval must be between 1 and {max}.", { max: MAX_INTERVAL }));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: item?.categoryId, amount: finalAmount, month,
          oneOff, intervalCount: oneOff ? 1 : n, intervalUnit: oneOff ? "MONTH" : unit,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed");
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("Something went wrong"));
    } finally {
      setSaving(false);
    }
  }

  if (!open || !item) return null;

  const computedAmount = parseFloat(amount);
  const hasIncome = monthIncome !== null && monthIncome > 0;
  const inherited = !!item.budgetId && !!item.startMonth && item.startMonth !== month;
  const unitLabel = t(UNITS.find((u) => u.value === unit)?.label ?? "Month(s)");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <BackToClose onClose={onClose} />
      <div className="absolute inset-0 bg-black/45 pointer-events-none" />
      <div role="dialog" aria-modal="true" aria-labelledby="budget-modal-title"
        className="relative bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-lg border border-slate-200 dark:border-slate-700 pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-start justify-between px-6 pt-6 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 id="budget-modal-title" className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {item.budgetId ? t("Edit Budget") : t("Set Budget")}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 truncate">{item.categoryName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="-mr-2 w-10 h-10 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="px-6 py-5 space-y-5">
            {/* Mode toggle */}
            <div className={`flex rounded-xl p-1 ${field} text-sm font-semibold`} role="radiogroup" aria-label={t("Budget type")}>
              <button type="button" role="radio" aria-checked={mode === "fixed"} onClick={() => switchMode("fixed")}
                className={`flex-1 py-2 rounded-lg transition-colors ${mode === "fixed" ? "bg-emerald-700 text-white" : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                {t("€ Fixed")}
              </button>
              <button type="button" role="radio" aria-checked={mode === "percent"} onClick={() => switchMode("percent")} disabled={!hasIncome}
                title={!hasIncome ? t("No income recorded this month") : undefined}
                className={`flex-1 py-2 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${mode === "percent" ? "bg-emerald-700 text-white" : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
                {t("% of Income")}
              </button>
            </div>

            {/* Recurring time frame */}
            <fieldset disabled={oneOff} className={oneOff ? "opacity-50" : ""}>
              <legend className="block text-sm text-slate-700 dark:text-slate-300 mb-1.5">{t("Recurring time frame")}</legend>
              <div className={`flex items-stretch rounded-xl ${field} divide-x divide-slate-200 dark:divide-slate-700 overflow-hidden`}>
                <span className="flex-1 min-w-0 flex items-center px-4 py-3 text-[15px] text-slate-800 dark:text-slate-100 truncate">{t("Custom interval")}</span>
                <div className="flex items-center gap-1 pl-3 pr-2 w-24">
                  <input
                    aria-label={t("Every how many")}
                    inputMode="numeric"
                    value={count}
                    onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 2))}
                    className="w-full min-w-0 bg-transparent text-[15px] tabular-nums text-slate-800 dark:text-slate-100 focus:outline-none"
                  />
                  <span className="flex flex-col">
                    <button type="button" onClick={() => stepCount(1)} aria-label={t("More")} className="px-1 leading-none text-slate-500 hover:text-slate-800 dark:hover:text-slate-100">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="6 15 12 9 18 15" /></svg>
                    </button>
                    <button type="button" onClick={() => stepCount(-1)} aria-label={t("Less")} className="px-1 leading-none text-slate-500 hover:text-slate-800 dark:hover:text-slate-100">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="6 9 12 15 18 9" /></svg>
                    </button>
                  </span>
                </div>
                <select aria-label={t("Unit")} value={unit} onChange={(e) => setUnit(e.target.value as BudgetUnit)}
                  className="w-32 sm:w-36 bg-transparent px-3 text-[15px] text-slate-800 dark:text-slate-100 focus:outline-none dark:[&>option]:bg-slate-800">
                  {UNITS.map((u) => <option key={u.value} value={u.value}>{t(u.label)}</option>)}
                </select>
              </div>
            </fieldset>

            {/* One-off */}
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <span className="relative inline-flex">
                <input type="checkbox" role="switch" checked={oneOff} onChange={(e) => setOneOff(e.target.checked)} className="peer sr-only" />
                <span className="w-11 h-6 rounded-full bg-slate-300 dark:bg-slate-700 peer-checked:bg-emerald-700 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 transition-colors" />
                <span className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
              </span>
              <span className="text-[15px] text-slate-800 dark:text-slate-100">{t("One off payment")}</span>
            </label>

            <p className="text-[13px] text-slate-600 dark:text-slate-400 -mt-2">
              {oneOff
                ? t("Only for {month}.", { month: formatMonth(month) })
                : t("Every {n} {unit}, from {month} until you change it.", { n: parseInt(count) || 1, unit: unitLabel.toLowerCase(), month: formatMonth(month) })}
              {inherited && !oneOff && <> {t("(Was set in {month}; earlier months keep the old value.)", { month: formatMonth(item.startMonth!) })}</>}
            </p>

            {/* Income context + percent input */}
            {mode === "percent" && (
              <div>
                <label htmlFor="budget-percent" className="block text-sm text-slate-700 dark:text-slate-300 mb-1.5">{t("% of monthly income")}</label>
                <div className="relative">
                  <input id="budget-percent" ref={inputRef} type="number" step="0.1" min="0.1" max="100" placeholder="10" value={percent}
                    onChange={(e) => handlePercentChange(e.target.value)}
                    className={`w-full rounded-xl ${field} px-4 py-3 pr-9 text-[15px] text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500`} />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400">%</span>
                </div>
                {hasIncome && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t("Last month's income:")}{" "}<span className="font-medium text-slate-600 dark:text-slate-300">{formatMoney(monthIncome!)}</span>
                  </p>
                )}
              </div>
            )}

            {/* Amount */}
            <div>
              <label htmlFor="budget-amount" className="block text-sm text-slate-700 dark:text-slate-300 mb-1.5">{t("Amount (€)")}</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-300">€</span>
                <input
                  id="budget-amount"
                  ref={mode === "fixed" ? inputRef : undefined}
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  readOnly={mode === "percent" && !!percent}
                  className={`w-full rounded-xl ${field} pl-9 pr-4 py-3 text-[15px] tabular-nums text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 ${mode === "percent" && percent ? "text-slate-500" : ""}`}
                />
              </div>
              {item.spent > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Already spent €")}{item.spent.toFixed(2)}{" "}{t("this month")}</p>
              )}
              {mode === "percent" && hasIncome && percent && !isNaN(computedAmount) && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                  {t("{p}% of {income} = {amount}", { p: percent, income: formatMoney(monthIncome!), amount: formatMoney(computedAmount) })}
                </p>
              )}
              {!hasIncome && mode === "percent" && (
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">{t("No income recorded for last month — switch to fixed amount.")}</p>
              )}
            </div>

            {error && (
              <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{error}</p>
            )}
          </div>

          <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              {t("Cancel")}
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50">
              {saving ? t("Saving…") : t("Save Limit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
