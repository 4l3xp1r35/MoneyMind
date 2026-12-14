"use client";

import { useEffect, useRef, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
import BackToClose from "@/components/BackToClose";
interface BudgetItem {
  categoryId: string;
  categoryName: string;
  budgetId: string | null;
  limit: number | null;
  spent: number;
}

interface Props {
  open: boolean;
  item: BudgetItem | null;
  month: string;
  onClose: () => void;
  onSaved: () => void;
}

export default function BudgetModal({ open, item, month, onClose, onSaved }: Props) {
  const { t } = useI18n();
  const [mode,        setMode]        = useState<"fixed" | "percent">("fixed");
  const [amount,      setAmount]      = useState("");
  const [percent,     setPercent]     = useState("");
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
    setAmount(item?.limit ? item.limit.toFixed(2) : "");
    setPercent("");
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const finalAmount = parseFloat(amount);
    if (!amount || finalAmount <= 0) {
      setError(t("Enter a valid amount."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId: item?.categoryId, amount: finalAmount, month }),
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <BackToClose onClose={onClose} />
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-sm border border-slate-200 dark:border-slate-700">
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
              {item.budgetId ? t("Edit Budget") : t("Set Budget")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.categoryName}</p>
          </div>
          <button onClick={onClose} className="text-slate-500 dark:text-slate-400 hover:text-slate-600 transition-colors">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {/* Mode toggle */}
          <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-medium">
            <button
              type="button"
              onClick={() => switchMode("fixed")}
              className={`flex-1 py-1.5 transition-colors ${mode === "fixed" ? "bg-emerald-700 text-white" : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
            >
              {t("€ Fixed")}
            </button>
            <button
              type="button"
              onClick={() => switchMode("percent")}
              disabled={!hasIncome}
              className={`flex-1 py-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${mode === "percent" ? "bg-emerald-700 text-white" : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
              title={!hasIncome ? t("No income recorded this month") : undefined}
            >
              {t("% of Income")}
            </button>
          </div>

          {/* Income context */}
          {hasIncome && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("Last month's income:")}{" "}<span className="font-medium text-slate-600 dark:text-slate-300">{formatMoney(monthIncome!)}</span>
            </p>
          )}
          {!hasIncome && mode === "percent" && (
            <p className="text-xs text-amber-500">{t("No income recorded for last month — switch to fixed amount.")}</p>
          )}

          {/* Percent input (shown in percent mode) */}
          {mode === "percent" && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t("% of monthly income")}
              </label>
              <div className="relative">
                <input
                  ref={inputRef}
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="100"
                  placeholder="10"
                  value={percent}
                  onChange={(e) => handlePercentChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 pr-8 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 text-sm">%</span>
              </div>
            </div>
          )}

          {/* Amount (always shown) */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {mode === "percent" ? t("Calculated limit (€)") : t("Monthly limit (€)")}
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 text-sm">€</span>
              <input
                ref={mode === "fixed" ? inputRef : undefined}
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => handleAmountChange(e.target.value)}
                readOnly={mode === "percent" && !!percent}
                className={`w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-7 pr-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 ${mode === "percent" && percent ? "text-slate-500 bg-slate-50 dark:bg-slate-800/50" : ""}`}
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
          </div>

          {error && (
            <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-lg px-3 py-2">{error}</p>
          )}

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              {t("Cancel")}
            </button>
            <button type="submit" disabled={saving} className="flex-1 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50">
              {saving ? t("Saving…") : t("Save Limit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
