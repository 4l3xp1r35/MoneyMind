"use client";

import { useEffect, useMemo, useState } from "react";
import BudgetPlans, { type PlanSourceGroup } from "@/components/budget/BudgetPlans";
import type { BudgetItem } from "@/components/budget/MonthlyBudget";
import { useI18n } from "@/components/I18nProvider";

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Budget: free-form plans (wheels). The month's budget per category lives on the Accounts
 * page, per account (see MonthlyBudget).
 */
export default function BudgetPage() {
  const { t } = useI18n();
  const [items, setItems] = useState<BudgetItem[]>([]);

  // This month's categories, offered as a starting point for a new plan
  useEffect(() => {
    fetch(`/api/budget?month=${currentMonth()}`)
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items ?? []))
      .catch(() => {});
  }, []);

  const planGroups = useMemo<PlanSourceGroup[]>(() => {
    const map = new Map<string, PlanSourceGroup>();
    for (const i of items) {
      if (!i.groupId || i.archived) continue;
      if (!map.has(i.groupId)) map.set(i.groupId, { id: i.groupId, name: i.groupName ?? "", categories: [] });
      map.get(i.groupId)!.categories.push({ name: i.categoryName, limit: i.limit });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{t("Budget")}</h1>
      </div>
      <BudgetPlans groups={planGroups} />
    </div>
  );
}
