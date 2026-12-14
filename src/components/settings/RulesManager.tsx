"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import RuleDialog, { type RuleTarget } from "@/components/transactions/RuleDialog";
import { normalizePattern, TRANSFER_OPT, type Category, type CategoryRule, type Wallet } from "@/lib/importReview";

import { confirmDialog } from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
/**
 * Automatic import rules ("description contains X → category / transfer"), grouped by target.
 * Create, edit the text, move a group to another category, delete.
 */
export default function RulesManager() {
  const { t } = useI18n();
  const [rules, setRules] = useState<CategoryRule[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [r, c, w] = await Promise.all([fetch("/api/category-rules"), fetch("/api/category"), fetch("/api/wallets")]);
    if (r.ok) setRules(await r.json());
    if (c.ok) setCategories(await c.json());
    if (w.ok) setWallets((await w.json()).wallets ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const transferCatIds = useMemo(() => new Set(categories.filter((c) => c.name === "Transfer").map((c) => c.id)), [categories]);

  const groups = useMemo(() => {
    const q = normalizePattern(search);
    const map = new Map<string, { key: string; label: string; tone: string; target: string; rules: CategoryRule[] }>();
    for (const r of rules ?? []) {
      if (q && !r.pattern.includes(q)) continue;
      const key = r.transferWalletId ? `w:${r.transferWalletId}` : `c:${r.categoryId}`;
      if (!map.has(key)) {
        const cat = categories.find((c) => c.id === r.categoryId);
        const w = r.transferWalletId ? wallets.find((x) => x.id === r.transferWalletId) : undefined;
        map.set(key, {
          key,
          label: r.transferWalletId ? `⇄ ${w ? `${w.icon} ${w.name}` : "?"}` : cat?.name ?? "?",
          tone: r.transferWalletId ? "text-indigo-600 dark:text-indigo-400" : cat?.direction === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-800 dark:text-slate-100",
          target: r.transferWalletId ? TRANSFER_OPT + r.transferWalletId : r.categoryId,
          rules: [],
        });
      }
      map.get(key)!.rules.push(r);
    }
    const list = [...map.values()];
    list.forEach((g) => g.rules.sort((a, b) => a.pattern.localeCompare(b.pattern)));
    return list.sort((a, b) => Number(a.key.startsWith("w:")) - Number(b.key.startsWith("w:")) || a.label.localeCompare(b.label));
  }, [rules, categories, wallets, search]);

  async function create(patterns: string[], target: RuleTarget) {
    setSaving(true); setError(null);
    try {
      const res = await fetch("/api/category-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ patterns, ...target }) });
      if (!res.ok) { setError(t((await res.json().catch(() => ({}))).error ?? "Failed to save rule.")); return; }
      setCreating(false);
      await load();
    } finally { setSaving(false); }
  }

  async function patch(body: Record<string, unknown>) {
    setError(null);
    const res = await fetch("/api/category-rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) setError(t((await res.json().catch(() => ({}))).error ?? "Failed to save rule."));
    return res.ok;
  }

  async function saveText() {
    if (!editing) return;
    if (await patch({ id: editing.id, pattern: editing.text })) { setEditing(null); await load(); }
  }

  /** Point every rule of a group to another category / account. */
  async function moveGroup(rulesOfGroup: CategoryRule[], target: string) {
    const body = target.startsWith(TRANSFER_OPT) ? { transferWalletId: target.slice(TRANSFER_OPT.length) } : { categoryId: target };
    for (const r of rulesOfGroup) if (!(await patch({ id: r.id, ...body }))) break;
    await load();
  }

  async function remove(r: CategoryRule) {
    if (!(await confirmDialog(t("Delete the rule \"{0}\"?", { 0: r.pattern })))) return;
    await fetch(`/api/category-rules?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
    await load();
  }

  const targetSelect = (value: string, onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t("Category")}
      className="px-2 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-56">
      {(["EXPENSE", "INCOME", "BOTH"] as const).map((d) => (
        <optgroup key={d} label={d === "EXPENSE" ? t("Expense") : d === "INCOME" ? t("Income") : t("Income & expense")}>
          {categories.filter((c) => c.direction === d && !transferCatIds.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      ))}
      {wallets.length > 0 && (
        <optgroup label={t("⇄ Transfer with account")}>
          {wallets.map((w) => <option key={w.id} value={TRANSFER_OPT + w.id}>⇄ {w.icon} {w.name}</option>)}
        </optgroup>
      )}
    </select>
  );

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">⚡ {t("Automatic rules")}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t("When importing statements, a transaction whose description contains the text gets that category (or becomes a transfer).")}</p>
        </div>
        <button onClick={() => setCreating(true)} className="px-3 py-2 text-sm font-semibold rounded-lg bg-amber-500 hover:bg-amber-600 text-amber-950">+ {t("New rule")}</button>
      </div>

      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search rules…")} aria-label={t("Search rules…")}
        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />

      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      {rules === null ? <p className="text-sm text-slate-500 dark:text-slate-400">{t("Loading…")}</p> : groups.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">{search ? t("No matching rules.") : t("No rules yet. Create one here or while importing a statement.")}</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {groups.map((g) => (
            <div key={g.key} className="py-3 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-sm font-semibold ${g.tone}`}>{g.label}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{t(g.rules.length === 1 ? "{n} rule" : "{n} rules", { n: g.rules.length })}</span>
                <span className="flex-1" />
                <span className="text-xs text-slate-500 dark:text-slate-400">{t("Move to")}</span>
                {targetSelect(g.target, (v) => { if (v !== g.target) void moveGroup(g.rules, v); })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.rules.map((r) => editing?.id === r.id ? (
                  <span key={r.id} className="inline-flex items-center gap-1">
                    <input autoFocus value={editing.text} onChange={(e) => setEditing({ id: r.id, text: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") void saveText(); if (e.key === "Escape") setEditing(null); }}
                      className="w-48 px-2 py-1 text-sm font-mono rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    <button onClick={() => void saveText()} className="px-2 py-1 text-xs font-semibold rounded-lg bg-emerald-700 text-white">{t("Save")}</button>
                    <button onClick={() => setEditing(null)} className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">{t("Cancel")}</button>
                  </span>
                ) : (
                  <span key={r.id} className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200">
                    <button onClick={() => setEditing({ id: r.id, text: r.pattern })} title={t("Edit")} className="pl-3 pr-1.5 py-1 font-mono hover:text-emerald-600">{r.pattern}</button>
                    <button onClick={() => void remove(r)} title={t("Delete rule")} aria-label={t("Delete rule")} className="pr-2.5 pl-1 py-1 text-slate-500 dark:text-slate-400 hover:text-red-500"><Icon name="close" size={16} /></button>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {creating && (
        <RuleDialog seed={{ pattern: search.trim() }} rules={rules ?? []} categories={categories} wallets={wallets} transferCatIds={transferCatIds}
          saving={saving} onSave={create} onClose={() => setCreating(false)} />
      )}
    </div>
  );
}
