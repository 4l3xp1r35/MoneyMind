"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { AddRow, EditableRow } from "@/components/settings/RowEditors";
import type { CategoryScope } from "@/lib/categories";

export interface ManagedCategory { id: string; name: string; direction: CategoryScope }

/**
 * List of categories with search, type filter, rename, "expense / income / both" switch, delete and add.
 * Used in Settings and in the statement import. Every change is saved right away and the fresh
 * list is handed back through `onChange`.
 */
export default function CategoryManager({ categories, onChange, hideNames = [] }: {
  categories: ManagedCategory[];
  onChange: (list: ManagedCategory[]) => void;
  /** Internal categories not shown (e.g. "Transfer") */
  hideNames?: string[];
}) {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | CategoryScope>("ALL");
  const [newScope, setNewScope] = useState<CategoryScope>("EXPENSE");
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  async function reload() {
    const res = await fetch("/api/category");
    if (res.ok) onChange(await res.json());
  }
  function flashError(id: string, msg: string) {
    setRowErrors((p) => ({ ...p, [id]: t(msg) }));
    setTimeout(() => setRowErrors((p) => { const n = { ...p }; delete n[id]; return n; }), 5000);
  }

  async function add(name: string): Promise<string | null> {
    const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, direction: newScope }) });
    if (!res.ok) return t((await res.json().catch(() => ({}))).error ?? "Failed");
    await reload(); return null;
  }
  async function rename(c: ManagedCategory, name: string): Promise<string | null> {
    const res = await fetch("/api/category", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, name }) });
    if (!res.ok) return t((await res.json().catch(() => ({}))).error ?? "Failed");
    await reload(); return null;
  }
  async function setScope(c: ManagedCategory, direction: CategoryScope) {
    if (c.direction === direction) return;
    onChange(categories.map((x) => (x.id === c.id ? { ...x, direction } : x)));
    const res = await fetch("/api/category", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, name: c.name, direction }) });
    if (!res.ok) { flashError(c.id, (await res.json().catch(() => ({}))).error ?? "Failed"); await reload(); }
  }
  async function remove(c: ManagedCategory) {
    const res = await fetch(`/api/category?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
    if (!res.ok) flashError(c.id, (await res.json().catch(() => ({}))).error ?? "Failed to delete");
    else await reload();
  }

  const SCOPES: { id: CategoryScope; label: string; on: string }[] = [
    { id: "EXPENSE", label: t("Expense"), on: "bg-red-500 text-white" },
    { id: "INCOME", label: t("Income"), on: "bg-emerald-500 text-white" },
    { id: "BOTH", label: t("Both"), on: "bg-indigo-500 text-white" },
  ];
  const scopeSwitch = (value: CategoryScope, change: (d: CategoryScope) => void, label: string) => (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
      {SCOPES.map((sc) => (
        <button key={sc.id} type="button" role="radio" aria-checked={value === sc.id} onClick={() => change(sc.id)}
          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${value === sc.id ? sc.on : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"}`}>
          {sc.label}
        </button>
      ))}
    </div>
  );

  const q = search.trim().toLocaleLowerCase();
  const shown = categories
    .filter((c) => !hideNames.includes(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
    .filter((c) => (!q || c.name.toLocaleLowerCase().includes(q)) && (scopeFilter === "ALL" || c.direction === scopeFilter));
  const count = (d: CategoryScope) => categories.filter((c) => c.direction === d && !hideNames.includes(c.name)).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("settings.searchCategories")} aria-label={t("settings.searchCategories")}
          className="flex-1 min-w-48 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        <div className="flex gap-1 flex-wrap">
          {([["ALL", t("All"), categories.filter((c) => !hideNames.includes(c.name)).length], ["EXPENSE", t("Expense"), count("EXPENSE")], ["INCOME", t("Income"), count("INCOME")], ["BOTH", t("Both"), count("BOTH")]] as const).map(([id, label, n]) => (
            <button key={id} type="button" onClick={() => setScopeFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${scopeFilter === id ? "bg-slate-800 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100" : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
              {label} <span className="opacity-60">{n}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-400">{t("Choose where each category can be used. “Both” works for money in and out (e.g. Refunds, Other).")}</p>
      <div className="divide-y divide-slate-50 dark:divide-slate-800">
        {shown.length === 0 && <p className="text-sm text-slate-400 py-3">{q ? t("No matching categories.") : t("No categories yet.")}</p>}
        {shown.map((c) => (
          <EditableRow key={c.id} label={c.name}
            extra={scopeSwitch(c.direction, (d) => void setScope(c, d), t("Where {name} can be used", { name: c.name }))}
            onSave={(name) => rename(c, name)}
            onDelete={() => remove(c)}
            deleteError={rowErrors[c.id]}
          />
        ))}
      </div>
      <div className="flex items-center gap-2 flex-wrap pt-1">
        <span className="text-xs text-slate-500">{t("New category for:")}</span>
        {scopeSwitch(newScope, setNewScope, t("New category for:"))}
      </div>
      <AddRow onAdd={add} placeholder={t("New category…")} />
    </div>
  );
}
