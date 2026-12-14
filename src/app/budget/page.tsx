"use client";

import { useCallback, useEffect, useState } from "react";
import BudgetCard from "@/components/budget/BudgetCard";
import BudgetModal from "@/components/budget/BudgetModal";
import BudgetPie from "@/components/budget/BudgetPie";

import { useI18n } from "@/components/I18nProvider";
import { intlLocale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import { confirmDialog } from "@/components/ConfirmDialog";
interface BudgetItem {
  categoryId: string;
  categoryName: string;
  groupId: string | null;
  groupName: string | null;
  groupColor: string | null;
  budgetId: string | null;
  limit: number | null;
  spent: number;
  remaining: number | null;
  percentage: number | null;
  status: "ok" | "warning" | "over" | "unset";
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleString(intlLocale(), { month: "long", year: "numeric" });
}

function prevMonth(m: string) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function nextMonth(m: string) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function fmt(n: number) {
  return formatMoney(n);
}

export default function BudgetPage() {
  const { t } = useI18n();
  const [month, setMonth] = useState(currentMonth());
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalItem, setModalItem] = useState<BudgetItem | null>(null);

  const fetchBudgets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/budget?month=${month}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.items);
      }
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { fetchBudgets(); }, [fetchBudgets]);

  async function handleDelete(budgetId: string) {
    const name = items.find((i) => i.budgetId === budgetId)?.categoryName ?? "";
    if (!(await confirmDialog(t("Remove the {name} budget?", { name })))) return;
    await fetch(`/api/budget?id=${budgetId}`, { method: "DELETE" });
    fetchBudgets();
  }

  // Summary stats
  const budgeted = items.filter((i) => i.limit !== null);
  const totalLimit = budgeted.reduce((s, i) => s + (i.limit ?? 0), 0);
  const totalSpent = budgeted.reduce((s, i) => s + i.spent, 0);
  const overCount = items.filter((i) => i.status === "over").length;
  const warningCount = items.filter((i) => i.status === "warning").length;

  const sorted = [...items].sort((a, b) => {
    const order = { over: 0, warning: 1, ok: 2, unset: 3 };
    return order[a.status] - order[b.status];
  });

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("Budget")}</h1>
        </div>
        {/* Month navigator */}
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => setMonth(prevMonth(month))}
            aria-label={t("Previous month")}
            className="w-11 h-11 inline-flex items-center justify-center rounded-full text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 min-w-[120px] text-center">
            {monthLabel(month)}
          </span>
          <button
            onClick={() => setMonth(nextMonth(month))}
            disabled={month >= currentMonth()}
            aria-label={t("Next month")}
            className="w-11 h-11 inline-flex items-center justify-center rounded-full text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
      </div>

      {/* Summary strip */}
      {!loading && budgeted.length > 0 && (
        <div className="flex flex-wrap gap-x-8 gap-y-3 mb-6">
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-0.5">{t("Total Budget")}</p>
            <p className="text-lg font-semibold tabular-nums text-slate-700 dark:text-slate-200">{fmt(totalLimit)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-0.5">{t("Spent in budgeted categories")}</p>
            <p className="text-lg font-semibold tabular-nums text-slate-700 dark:text-slate-200">{fmt(totalSpent)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-0.5">{t("Remaining")}</p>
            <p className={`text-lg font-semibold tabular-nums ${totalLimit - totalSpent >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
              {fmt(totalLimit - totalSpent)}
            </p>
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-0.5">{t("Alerts")}</p>
            <p className="text-lg font-semibold">
              {overCount > 0 && <span className="text-red-700 dark:text-red-400">{t("{n} over", { n: overCount })}</span>}
              {overCount > 0 && warningCount > 0 && <span className="text-slate-500 dark:text-slate-400"> · </span>}
              {warningCount > 0 && <span className="text-amber-700 dark:text-amber-400">{t("{n} near the limit", { n: warningCount })}</span>}
              {overCount === 0 && warningCount === 0 && <span className="text-emerald-700 dark:text-emerald-400">{t("All good")}</span>}
            </p>
          </div>
        </div>
      )}

      {/* Main view: interactive donut (groups → categories); click to set budgets */}
      {!loading && items.length > 0 && (
        <BudgetPie items={items} onEditCategory={(id) => setModalItem(items.find((i) => i.categoryId === id) ?? null)} />
      )}

      {/* Cards grid */}
      {loading ? (
        <div className="max-w-3xl space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("No expense categories yet.")}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Add categories from the Transactions page first.")}</p>
        </div>
      ) : (
        <ul className="max-w-3xl mt-2 divide-y divide-slate-200 dark:divide-slate-800">
          {sorted.map((item) => (
            <BudgetCard
              key={item.categoryId}
              item={item}
              onEdit={(it) => setModalItem(items.find((i) => i.categoryId === it.categoryId) ?? null)}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      )}

      <BudgetModal
        open={!!modalItem}
        item={modalItem}
        month={month}
        onClose={() => setModalItem(null)}
        onSaved={fetchBudgets}
      />
    </div>
  );
}
