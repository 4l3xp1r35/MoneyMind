"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import BudgetCard from "@/components/budget/BudgetCard";
import BudgetModal from "@/components/budget/BudgetModal";
import BudgetPie from "@/components/budget/BudgetPie";
import BudgetPlans, { type PlanSourceGroup } from "@/components/budget/BudgetPlans";

import { useI18n } from "@/components/I18nProvider";
import { formatMoney } from "@/lib/money";
import { confirmDialog } from "@/components/ConfirmDialog";
import MonthSwitcher from "@/components/mobile/MonthSwitcher";
import LoadError from "@/components/ui/LoadError";
import type { BudgetUnit } from "@/lib/budgetPeriod";
interface BudgetItem {
  categoryId: string;
  categoryName: string;
  archived?: boolean;
  groupId: string | null;
  groupName: string | null;
  groupColor: string | null;
  budgetId: string | null;
  amount: number | null;
  startMonth: string | null;
  intervalCount: number;
  intervalUnit: BudgetUnit;
  oneOff: boolean;
  periodFrom: string | null;
  periodTo: string | null;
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




function fmt(n: number) {
  return formatMoney(n);
}

export default function BudgetPage() {
  const { t } = useI18n();
  const [month, setMonth] = useState(currentMonth());
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [modalItem, setModalItem] = useState<BudgetItem | null>(null);
  const [view, setView] = useState<"monthly" | "plans">("monthly");

  const fetchBudgets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/budget?month=${month}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setItems(data.items ?? []);
      setFailed(false);
    } catch {
      // A failed load must not look like "no budgets"
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { fetchBudgets(); }, [fetchBudgets]);

  async function handleDelete(budgetId: string) {
    const it = items.find((i) => i.budgetId === budgetId);
    const name = it?.categoryName ?? "";
    const msg = it && !it.oneOff
      ? t("Remove the {name} budget from this month on? Earlier months keep it.", { name })
      : t("Remove the {name} budget?", { name });
    if (!(await confirmDialog(msg))) return;
    await fetch(`/api/budget?id=${budgetId}&month=${month}`, { method: "DELETE" });
    fetchBudgets();
  }

  // Summary stats
  const budgeted = items.filter((i) => i.limit !== null);
  const totalLimit = budgeted.reduce((s, i) => s + (i.limit ?? 0), 0);
  const totalSpent = budgeted.reduce((s, i) => s + i.spent, 0);
  const overCount = items.filter((i) => i.status === "over").length;
  const warningCount = items.filter((i) => i.status === "warning").length;

  // Category groups, offered as a starting point for a new plan
  const planGroups = useMemo<PlanSourceGroup[]>(() => {
    const map = new Map<string, PlanSourceGroup>();
    for (const i of items) {
      if (!i.groupId || i.archived) continue;
      if (!map.has(i.groupId)) map.set(i.groupId, { id: i.groupId, name: i.groupName ?? "", categories: [] });
      map.get(i.groupId)!.categories.push({ name: i.categoryName, limit: i.limit });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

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
        {view === "monthly" && <MonthSwitcher month={month} onChange={setMonth} />}
      </div>

      {/* Monthly limits per category, or free-form plans (wheels) */}
      <div role="tablist" aria-label={t("Budget view")} className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 mb-6 text-sm font-medium">
        {([["monthly", t("Monthly")], ["plans", t("Plans")]] as const).map(([v, label]) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={`px-4 py-1.5 rounded-md transition-colors ${view === v ? "bg-emerald-700 text-white" : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
            {label}
          </button>
        ))}
      </div>

      {view === "plans" ? <BudgetPlans groups={planGroups} /> : <>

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
      ) : failed ? (
        <LoadError title={t("Couldn't load your budget")} onRetry={fetchBudgets} />
      ) : sorted.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">{t("No expense categories yet.")}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t("Add them in Settings → Categories.")}</p>
        </div>
      ) : (
        <ul className="max-w-3xl mt-2 divide-y divide-slate-200 dark:divide-slate-800">
          {sorted.map((item) => (
            <BudgetCard
              key={item.categoryId}
              item={item}
              onEdit={(it) => setModalItem(items.find((i) => i.categoryId === it.categoryId) ?? null)}
              onDelete={handleDelete}
              month={month}
            />
          ))}
        </ul>
      )}

      </>}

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
