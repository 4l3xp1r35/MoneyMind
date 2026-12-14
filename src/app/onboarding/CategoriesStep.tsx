"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { Locale } from "@/lib/i18n/dictionaries";

type Scope = "EXPENSE" | "INCOME" | "BOTH";
interface Suggestion { name: string; scope: Scope }
interface GroupTemplate { icon: string; name: string; categories: Suggestion[] }

const E = (name: string): Suggestion => ({ name, scope: "EXPENSE" });
const I = (name: string): Suggestion => ({ name, scope: "INCOME" });
const B = (name: string): Suggestion => ({ name, scope: "BOTH" });

/** Suggested groups ("master" categories) with their categories. */
const TEMPLATES: Record<Locale, GroupTemplate[]> = {
  pt: [
    { icon: "🏠", name: "Casa", categories: [E("Renda / Prestação"), E("Água"), E("Luz"), E("Gás"), E("Internet e telemóvel"), E("Condomínio")] },
    { icon: "🛒", name: "Alimentação", categories: [E("Supermercado"), E("Restaurantes"), E("Cafés")] },
    { icon: "🚗", name: "Transportes", categories: [E("Combustível"), E("Carregamento elétrico"), E("Transportes públicos"), E("Estacionamento"), E("Portagens")] },
    { icon: "💊", name: "Saúde", categories: [E("Farmácia"), E("Consultas"), E("Ginásio")] },
    { icon: "🎉", name: "Lazer", categories: [E("Viagens"), E("Cultura"), E("Subscrições")] },
    { icon: "🛍️", name: "Compras", categories: [E("Roupa"), E("Eletrónica"), E("Casa e decoração")] },
    { icon: "🎓", name: "Educação", categories: [E("Propinas"), E("Livros e cursos")] },
    { icon: "💰", name: "Rendimentos", categories: [I("Salário"), I("Freelance"), I("Dividendos"), I("Juros")] },
    { icon: "🔁", name: "Outros", categories: [B("Reembolsos"), B("Presentes"), B("Outros")] },
  ],
  en: [
    { icon: "🏠", name: "Home", categories: [E("Rent / Mortgage"), E("Water"), E("Electricity"), E("Gas"), E("Internet & phone"), E("Building fees")] },
    { icon: "🛒", name: "Food", categories: [E("Groceries"), E("Restaurants"), E("Coffee")] },
    { icon: "🚗", name: "Transport", categories: [E("Fuel"), E("EV charging"), E("Public transport"), E("Parking"), E("Tolls")] },
    { icon: "💊", name: "Health", categories: [E("Pharmacy"), E("Doctor"), E("Gym")] },
    { icon: "🎉", name: "Leisure", categories: [E("Travel"), E("Culture"), E("Subscriptions")] },
    { icon: "🛍️", name: "Shopping", categories: [E("Clothes"), E("Electronics"), E("Home & decor")] },
    { icon: "🎓", name: "Education", categories: [E("Tuition"), E("Books & courses")] },
    { icon: "💰", name: "Income", categories: [I("Salary"), I("Freelance"), I("Dividends"), I("Interest")] },
    { icon: "🔁", name: "Other", categories: [B("Refunds"), B("Gifts"), B("Other")] },
  ],
};

/** Small marker after the name: income-only ↓, both ⇅ (expense has none — it's the usual case). */
const SCOPE_MARK: Record<Scope, string> = { EXPENSE: "", INCOME: "↓", BOTH: "⇅" };
const defaultScope = (g: GroupTemplate): Scope => (g.categories.every((c) => c.scope === "INCOME") ? "INCOME" : "EXPENSE");

interface Picked { name: string; scope: Scope; group: string | null }

export default function CategoriesStep({
  onDone, existing = [],
}: {
  onDone: () => void;
  existing?: { name: string; direction: Scope }[];
}) {
  const { t, locale } = useI18n();
  const templates = TEMPLATES[locale];
  const hasExisting = existing.length > 0;
  const owned = (name: string) => existing.some((c) => c.name.toLowerCase() === name.toLowerCase());

  const [picked, setPicked] = useState<Picked[]>([]);
  const [extra, setExtra] = useState<Record<string, Suggestion[]>>({}); // own categories added to a group
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [inputScope, setInputScope] = useState<Record<string, Scope>>({});
  const [makeGroups, setMakeGroups] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isPicked = (name: string) => picked.some((p) => p.name.toLowerCase() === name.toLowerCase());
  function toggle(s: Suggestion, group: string | null) {
    setPicked((ps) => isPicked(s.name) ? ps.filter((p) => p.name.toLowerCase() !== s.name.toLowerCase()) : [...ps, { ...s, group }]);
  }
  function toggleGroup(g: GroupTemplate, list: Suggestion[]) {
    const available = list.filter((s) => !owned(s.name));
    const all = available.every((s) => isPicked(s.name));
    setPicked((ps) => {
      const rest = ps.filter((p) => !available.some((s) => s.name.toLowerCase() === p.name.toLowerCase()));
      return all ? rest : [...rest, ...available.map((s) => ({ ...s, group: g.name }))];
    });
  }
  function addOwn(g: GroupTemplate) {
    const group = g.name;
    const name = (inputs[group] ?? "").trim().slice(0, 100);
    if (!name || owned(name) || isPicked(name)) { setInputs((m) => ({ ...m, [group]: "" })); return; }
    const s: Suggestion = { name, scope: inputScope[group] ?? defaultScope(g) };
    setExtra((m) => ({ ...m, [group]: [...(m[group] ?? []), s] }));
    setPicked((ps) => [...ps, { ...s, group }]);
    setInputs((m) => ({ ...m, [group]: "" }));
  }

  async function submit(skip: boolean) {
    setSaving(true);
    setError("");
    const categories = skip ? [] : picked.map((p) => ({ name: p.name, direction: p.scope, ...(makeGroups && p.group ? { group: p.group } : {}) }));
    try {
      const res = await fetch("/api/category/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categories }) });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `${t("common.unknownError")} (${res.status})`);
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.unknownError"));
      setSaving(false);
    }
  }

  const total = picked.length;

  return (
    <>
      <p className="text-sm text-slate-500 dark:text-slate-400 text-center">{t("onb.cat.intro")}</p>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <span>{t("Tap a group to pick all its categories, or pick them one by one.")}</span>
        <span className="text-emerald-700 dark:text-emerald-400">↓ {t("income")}</span>
        <span className="text-indigo-500">⇅ {t("income & expense")}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {templates.map((g) => {
          const list = [...g.categories, ...(extra[g.name] ?? [])];
          const available = list.filter((s) => !owned(s.name));
          const count = list.filter((s) => isPicked(s.name)).length;
          const all = available.length > 0 && available.every((s) => isPicked(s.name));
          return (
            <div key={g.name} className={`bg-white dark:bg-slate-900 rounded-2xl border p-4 transition-colors ${count ? "border-emerald-300 dark:border-emerald-800" : "border-slate-200 dark:border-slate-800"}`}>
              <button type="button" onClick={() => toggleGroup(g, list)} className="w-full flex items-center gap-2 mb-3 text-left">
                <span className="text-xl">{g.icon}</span>
                <span className="flex-1 font-semibold text-slate-800 dark:text-slate-100">{g.name}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{count}/{list.length}</span>
                <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center text-xs ${all ? "bg-emerald-700 border-emerald-500 text-white" : count ? "border-emerald-400 text-emerald-700 dark:text-emerald-400" : "border-slate-300 dark:border-slate-600"}`}>
                  {all ? "✓" : count ? "–" : ""}
                </span>
              </button>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {list.map((s) => owned(s.name) ? (
                  <span key={s.name} title={t("onb.alreadyAdded")}
                    className="px-3 py-1.5 rounded-full text-sm border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">✓ {s.name}</span>
                ) : (
                  <button key={s.name} type="button" onClick={() => toggle(s, g.name)}
                    className={`px-3 py-1.5 rounded-full text-sm border transition ${isPicked(s.name)
                      ? "bg-emerald-700 border-emerald-500 text-white"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400"}`}>
                    {s.name}
                    {SCOPE_MARK[s.scope] && <span className={`ml-1 ${isPicked(s.name) ? "text-white/80" : s.scope === "INCOME" ? "text-emerald-700 dark:text-emerald-400" : "text-indigo-500"}`}>{SCOPE_MARK[s.scope]}</span>}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input value={inputs[g.name] ?? ""} onChange={(e) => setInputs((m) => ({ ...m, [g.name]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOwn(g); } }}
                  placeholder={t("onb.cat.addOwn")} maxLength={100} aria-label={`${t("onb.cat.addOwn")} · ${g.name}`}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <select value={inputScope[g.name] ?? defaultScope(g)}
                  onChange={(e) => setInputScope((m) => ({ ...m, [g.name]: e.target.value as Scope }))} aria-label={t("Type")}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <option value="EXPENSE">{t("Expense")}</option>
                  <option value="INCOME">{t("Income")}</option>
                  <option value="BOTH">{t("Both")}</option>
                </select>
                <button type="button" onClick={() => addOwn(g)} disabled={!(inputs[g.name] ?? "").trim()}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200 disabled:opacity-50">{t("onb.add")}</button>
              </div>
            </div>
          );
        })}
      </div>

      <label className="flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <input type="checkbox" checked={makeGroups} onChange={(e) => setMakeGroups(e.target.checked)} className="w-4 h-4 accent-emerald-500" />
        {t("Also create the groups (Home, Food…) so charts add their categories up")}
      </label>

      {error && <p className="text-sm text-red-700 dark:text-red-400 text-center">{error}</p>}

      <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-between sm:items-center">
        <button type="button" onClick={() => submit(true)} disabled={saving}
          className="text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-50">
          {hasExisting ? t("onb.cat.skipKeep") : t("onb.cat.skip")}
        </button>
        <button type="button" onClick={() => submit(false)} disabled={saving || total === 0}
          className="px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium disabled:opacity-50">
          {saving ? t("onb.saving") : t(hasExisting ? "onb.cat.add" : "onb.cat.continue", { n: total })}
        </button>
      </div>
    </>
  );
}
