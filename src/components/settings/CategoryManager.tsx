"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { AddRow, EditableRow } from "@/components/settings/RowEditors";
import type { CategoryScope } from "@/lib/categories";

import { confirmDialog, promptDialog } from "@/components/ConfirmDialog";
import CategoryRemoveDialog from "@/components/settings/CategoryRemoveDialog";
export type MainRole = "TAX" | "FIXED" | "SAVINGS";
export interface ManagedCategory { id: string; name: string; direction: CategoryScope; groupId?: string | null; mainRole?: MainRole | null }
export interface CategoryGroup { id: string; name: string; color: string; categoryIds: string[] }

const GROUP_COLORS = ["#6366f1", "#f43f5e", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#0ea5e9", "#a855f7", "#ec4899", "#64748b"];
const NEW_GROUP = "__new_group__";
/** Rows shown before "See all" — the search finds the rest */
const LIST_LIMIT = 10;
const PICK_LIMIT = 12;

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
  const [showAll, setShowAll] = useState(false);
  const [pickSearch, setPickSearch] = useState("");
  const [showAllPick, setShowAllPick] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<"ALL" | CategoryScope>("ALL");
  const [newScope, setNewScope] = useState<CategoryScope>("EXPENSE");
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [groups, setGroups] = useState<CategoryGroup[]>([]);
  const [editingGroup, setEditingGroup] = useState<CategoryGroup | null>(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [groupError, setGroupError] = useState<string | null>(null);
  const [groupCatName, setGroupCatName] = useState("");
  const [groupCatScope, setGroupCatScope] = useState<CategoryScope>("EXPENSE");
  const [removing, setRemoving] = useState<ManagedCategory | null>(null);
  const [notice, setNotice] = useState("");
  const [archived, setArchived] = useState<ManagedCategory[]>([]);
  const [showArchived, setShowArchived] = useState(false);

  const loadArchived = useCallback(async () => {
    const res = await fetch("/api/category?archived=only");
    if (res.ok) setArchived(await res.json());
  }, []);
  useEffect(() => { void loadArchived(); }, [loadArchived]);

  const loadGroups = useCallback(async () => {
    const res = await fetch("/api/category-groups");
    if (res.ok) setGroups(await res.json());
  }, []);
  useEffect(() => { void loadGroups(); }, [loadGroups]);

  async function createGroup(name: string): Promise<CategoryGroup | null> {
    setGroupError(null);
    const color = GROUP_COLORS[groups.length % GROUP_COLORS.length];
    const res = await fetch("/api/category-groups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, color }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setGroupError(t(data.error ?? "Failed")); return null; }
    await loadGroups();
    return data as CategoryGroup;
  }
  async function saveGroup(g: CategoryGroup) {
    setGroupError(null);
    const res = await fetch("/api/category-groups", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: g.id, name: g.name, color: g.color }) });
    if (!res.ok) { setGroupError(t((await res.json().catch(() => ({}))).error ?? "Failed")); return; }
    setEditingGroup(null);
    await loadGroups();
  }
  async function deleteGroup(g: CategoryGroup) {
    if (!(await confirmDialog(t("Delete the group \"{name}\"? Its categories are kept.", { name: g.name })))) return;
    await fetch(`/api/category-groups?id=${encodeURIComponent(g.id)}`, { method: "DELETE" });
    setEditingGroup(null);
    await Promise.all([loadGroups(), reload()]);
  }
  /** Give every group its own colour from the palette (in name order). */
  async function autoColors() {
    const sorted = [...groups].sort((a, b) => a.name.localeCompare(b.name));
    await Promise.all(sorted.map((g, i) => fetch("/api/category-groups", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: g.id, color: GROUP_COLORS[i % GROUP_COLORS.length] }),
    })));
    await loadGroups();
  }

  /** New category created directly inside the group being edited. */
  async function addCategoryToGroup(group: CategoryGroup) {
    const name = groupCatName.trim();
    if (!name) return;
    setGroupError(null);
    const res = await fetch("/api/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, direction: groupCatScope, groupId: group.id }) });
    if (!res.ok) { setGroupError(t((await res.json().catch(() => ({}))).error ?? "Failed")); return; }
    setGroupCatName("");
    await Promise.all([reload(), loadGroups()]);
  }

  /** Tick / untick a category in the group's member list. */
  async function toggleMember(c: ManagedCategory, group: CategoryGroup) {
    const inGroup = c.groupId === group.id;
    const groupId = inGroup ? null : group.id;
    onChange(categories.map((x) => (x.id === c.id ? { ...x, groupId } : x)));
    const res = await fetch("/api/category", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, name: c.name, groupId }) });
    if (!res.ok) setGroupError(t((await res.json().catch(() => ({}))).error ?? "Failed"));
    await Promise.all([reload(), loadGroups()]);
  }

  async function setGroup(c: ManagedCategory, value: string) {
    let groupId: string | null = value || null;
    if (value === NEW_GROUP) {
      const name = await promptDialog(t("Name of the new group (e.g. Home, Car, Leisure):"), { confirmLabel: t("Add") });
      if (!name) return;
      const g = await createGroup(name);
      if (!g) return;
      groupId = g.id;
    }
    onChange(categories.map((x) => (x.id === c.id ? { ...x, groupId } : x)));
    const res = await fetch("/api/category", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, name: c.name, groupId }) });
    if (!res.ok) flashError(c.id, (await res.json().catch(() => ({}))).error ?? "Failed");
    await Promise.all([reload(), loadGroups()]);
  }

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
  /** Tax / fixed / savings: subtracted from income in the Main Account's leftover */
  async function setMainRole(c: ManagedCategory, value: string) {
    const mainRole = (value || null) as MainRole | null;
    onChange(categories.map((x) => (x.id === c.id ? { ...x, mainRole } : x)));
    const res = await fetch("/api/category", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, name: c.name, mainRole }) });
    if (!res.ok) { flashError(c.id, (await res.json().catch(() => ({}))).error ?? "Failed"); await reload(); }
  }
  /** Deleting goes through the dialog: move, uncategorize or archive when transactions use it. */
  async function remove(c: ManagedCategory) {
    setNotice("");
    setRemoving(c);
  }
  async function removed(summary: string) {
    setRemoving(null);
    setNotice(summary);
    await Promise.all([reload(), loadGroups(), loadArchived()]);
  }
  async function restore(c: ManagedCategory) {
    const res = await fetch("/api/category/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, action: "restore" }) });
    if (!res.ok) { setNotice(t((await res.json().catch(() => ({}))).error ?? "Failed")); return; }
    setNotice(t("“{name}” restored.", { name: c.name }));
    await Promise.all([reload(), loadArchived()]);
  }

  const SCOPES: { id: CategoryScope; label: string; on: string }[] = [
    { id: "EXPENSE", label: t("Expense"), on: "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm" },
    { id: "INCOME", label: t("Income"), on: "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm" },
    { id: "BOTH", label: t("Both"), on: "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm" },
  ];
  const scopeSwitch = (value: CategoryScope, change: (d: CategoryScope) => void, label: string) => (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
      {SCOPES.map((sc) => (
        <button key={sc.id} type="button" role="radio" aria-checked={value === sc.id} onClick={() => change(sc.id)}
          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${value === sc.id ? sc.on : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"}`}>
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
      {/* Groups ("master" categories used to sum categories in charts) */}
      <section className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t("Groups")}</p>
            {groups.length > 1 && (
              <button type="button" onClick={() => void autoColors()} className="px-2 py-1 text-xs rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800">
                {t("Automatic colours")}
              </button>
            )}
          </div>
          {groups.length === 0 && (
            <p className="text-[13px] text-slate-600 dark:text-slate-400">{t("Put several categories under one group (e.g. Home = Water + Electricity + Rent). The dashboard chart then shows the group total.")}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => (
            <button key={g.id} type="button" onClick={() => setEditingGroup(editingGroup?.id === g.id ? null : { ...g })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition-colors ${editingGroup?.id === g.id ? "border-emerald-500" : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
              <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
              <span className="text-slate-700 dark:text-slate-200">{g.name}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{g.categoryIds.length}</span>
            </button>
          ))}
          <form onSubmit={(e) => { e.preventDefault(); if (newGroupName.trim()) void createGroup(newGroupName.trim()).then((g) => { if (g) { setNewGroupName(""); setEditingGroup(g); } }); }} className="inline-flex items-center gap-1">
            <input value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} maxLength={60} placeholder={t("New group…")} aria-label={t("New group…")}
              className="w-36 px-3 py-1.5 text-sm rounded-full border border-dashed border-slate-300 dark:border-slate-600 bg-transparent text-slate-700 dark:text-slate-200 placeholder-slate-600 dark:placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            {newGroupName.trim() && <button type="submit" className="px-3 py-1.5 text-sm font-semibold rounded-full bg-emerald-700 text-white">{t("Add")}</button>}
          </form>
        </div>
        {editingGroup && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <input value={editingGroup.name} onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })} maxLength={60} aria-label={t("Name")}
              className="flex-1 min-w-36 px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            <div className="flex gap-1" role="radiogroup" aria-label={t("Colour")}>
              {GROUP_COLORS.map((col) => (
                <button key={col} type="button" role="radio" aria-checked={editingGroup.color === col} aria-label={col} onClick={() => setEditingGroup({ ...editingGroup, color: col })}
                  className={`w-6 h-6 rounded-full ${editingGroup.color === col ? "ring-2 ring-offset-2 ring-slate-500 dark:ring-offset-slate-900" : ""}`} style={{ backgroundColor: col }} />
              ))}
            </div>
            <button type="button" onClick={() => void saveGroup(editingGroup)} className="px-3 py-1.5 text-sm font-semibold rounded-lg bg-emerald-700 text-white">{t("Save")}</button>
            <button type="button" onClick={() => void deleteGroup(editingGroup)} className="px-3 py-1.5 text-sm rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30">{t("Delete")}</button>
            <button type="button" onClick={() => setEditingGroup(null)} className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">{t("Close")}</button>

            {/* Which categories belong to this group */}
            <div className="w-full pt-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                {t("Categories in “{name}”", { name: editingGroup.name || "…" })}
                <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">{t("tick to add, untick to remove")}</span>
              </p>
              {(() => {
                const pq = pickSearch.trim().toLocaleLowerCase();
                const all = categories.filter((c) => !hideNames.includes(c.name));
                const members = all.filter((c) => c.groupId === editingGroup.id);
                const others = all.filter((c) => c.groupId !== editingGroup.id && (!pq || c.name.toLocaleLowerCase().includes(pq)))
                  .sort((a, b) => Number(!!a.groupId) - Number(!!b.groupId) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
                const visibleOthers = pq || showAllPick ? others : others.slice(0, PICK_LIMIT);
                return (<>
              <input type="search" value={pickSearch} onChange={(e) => setPickSearch(e.target.value)} placeholder={t("Search categories to add…")} aria-label={t("Search categories to add…")}
                className="w-full mb-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              <div className="flex flex-wrap gap-1.5">
                {[...members, ...visibleOthers]
                  .map((c) => {
                    const member = c.groupId === editingGroup.id;
                    const other = !member && c.groupId ? groups.find((g) => g.id === c.groupId) : undefined;
                    return (
                      <button key={c.id} type="button" role="checkbox" aria-checked={member} onClick={() => void toggleMember(c, editingGroup)}
                        title={other ? t("Now in “{name}” — ticking moves it here", { name: other.name }) : undefined}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition-colors ${member
                          ? "text-white border-transparent"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                        style={member ? { backgroundColor: editingGroup.color } : undefined}>
                        <span aria-hidden>{member ? "✓" : "+"}</span>
                        {c.name}
                        {other && <span className="text-xs opacity-60">· {other.name}</span>}
                      </button>
                    );
                  })}
                {!pq && others.length > PICK_LIMIT && (
                  <button type="button" onClick={() => setShowAllPick((v) => !v)} className="px-3 py-1.5 rounded-full text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline">
                    {showAllPick ? t("See less") : t("See all ({n})", { n: others.length })}
                  </button>
                )}
                {pq && others.length === 0 && <span className="text-sm text-slate-500 dark:text-slate-400 py-1.5">{t("No matching categories.")}</span>}
              </div>
                </>);
              })()}
              {/* Create a brand-new category directly in this group */}
              <form onSubmit={(e) => { e.preventDefault(); void addCategoryToGroup(editingGroup); }} className="flex flex-wrap items-center gap-2 mt-3">
                <input value={groupCatName} onChange={(e) => setGroupCatName(e.target.value)} maxLength={100}
                  placeholder={t("New category in “{name}”…", { name: editingGroup.name || "…" })} aria-label={t("New category in “{name}”…", { name: editingGroup.name || "…" })}
                  className="flex-1 min-w-44 px-3 py-1.5 text-sm rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                {scopeSwitch(groupCatScope, setGroupCatScope, t("New category for:"))}
                <button type="submit" disabled={!groupCatName.trim()} className="px-3 py-1.5 text-sm font-semibold rounded-lg bg-emerald-700 text-white disabled:opacity-40">+ {t("Create")}</button>
              </form>
            </div>
          </div>
        )}
        {groupError && <p className="text-xs text-red-700 dark:text-red-400">{groupError}</p>}
      </section>

      <div className="flex items-center gap-2 flex-wrap">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("settings.searchCategories")} aria-label={t("settings.searchCategories")}
          className="flex-1 min-w-48 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
        <div className="flex gap-1 flex-wrap">
          {([["ALL", t("All"), categories.filter((c) => !hideNames.includes(c.name)).length], ["EXPENSE", t("Expense"), count("EXPENSE")], ["INCOME", t("Income"), count("INCOME")], ["BOTH", t("Both"), count("BOTH")]] as const).map(([id, label, n]) => (
            <button key={id} type="button" onClick={() => setScopeFilter(id)}
              aria-pressed={scopeFilter === id}
              className={`px-2.5 py-1.5 text-xs rounded-md transition-colors ${scopeFilter === id ? "bg-slate-200/80 dark:bg-white/[0.08] text-slate-900 dark:text-slate-100 font-semibold" : "font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"}`}>
              {label} <span className="opacity-60">{n}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="divide-y divide-slate-50 dark:divide-slate-800">
        {shown.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 py-3">{q ? t("No matching categories.") : t("No categories yet.")}</p>}
        {(q || showAll ? shown : shown.slice(0, LIST_LIMIT)).map((c) => (
          <EditableRow key={c.id} label={c.name}
            extra={
              <span className="flex flex-wrap items-center justify-end gap-1.5">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t("Group:")}</span>
                <select value={c.groupId ?? ""} onChange={(e) => void setGroup(c, e.target.value)} aria-label={t("Group of {name}", { name: c.name })}
                  className="max-w-36 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  <option value="">{t("No group")}</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>● {g.name}</option>)}
                  <option value={NEW_GROUP}>+ {t("New group…")}</option>
                </select>
                {c.direction !== "INCOME" && (
                  <select value={c.mainRole ?? ""} onChange={(e) => void setMainRole(c, e.target.value)}
                    aria-label={t("How {name} counts in the Main Account", { name: c.name })}
                    title={t("Main Account: income minus taxes, fixed expenses and savings")}
                    className="max-w-36 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="">{t("Not deducted")}</option>
                    <option value="TAX">{t("Tax")}</option>
                    <option value="FIXED">{t("Fixed expense")}</option>
                    <option value="SAVINGS">{t("Savings")}</option>
                  </select>
                )}
                {scopeSwitch(c.direction, (d) => void setScope(c, d), t("Where {name} can be used", { name: c.name }))}
              </span>
            }
            onSave={(name) => rename(c, name)}
            onDelete={() => remove(c)}
            deleteOpensDialog
            deleteError={rowErrors[c.id]}
          />
        ))}
      </div>
      {!q && shown.length > LIST_LIMIT && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="w-full py-2 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline">
          {showAll ? t("See less") : t("See all ({n})", { n: shown.length })}
        </button>
      )}
      <div className="flex items-center gap-2 flex-wrap pt-1">
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("New category for:")}</span>
        {scopeSwitch(newScope, setNewScope, t("New category for:"))}
      </div>
      <AddRow onAdd={add} placeholder={t("New category…")} />

      {/* Archived: kept on old transactions and in reports, hidden everywhere a category is picked */}
      {archived.length > 0 && (
        <section className="pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}
            className="text-sm font-semibold text-slate-700 dark:text-slate-200 hover:underline">
            {showArchived ? "▾" : "▸"} {t("Archived categories ({n})", { n: archived.length })}
          </button>
          {showArchived && (
            <ul className="mt-2 divide-y divide-slate-50 dark:divide-slate-800">
              {archived.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2 px-3">
                  <span className="flex-1 min-w-0 text-sm text-slate-500 dark:text-slate-400 truncate">{c.name}</span>
                  <button type="button" onClick={() => void restore(c)}
                    className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">
                    {t("Restore")}
                  </button>
                  <button type="button" onClick={() => void remove(c)} title={t("Delete")} aria-label={t("Delete {name}", { name: c.name })}
                    className="px-2.5 py-1 text-xs font-medium rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30">
                    {t("Delete")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {notice && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300">{notice}</p>}

      {removing && (
        <CategoryRemoveDialog category={removing} onClose={() => setRemoving(null)} onDone={(s) => void removed(s)}
          categories={categories.filter((c) => !hideNames.includes(c.name))} />
      )}
    </div>
  );
}
