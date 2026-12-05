"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { Locale } from "@/lib/i18n/dictionaries";

type Direction = "EXPENSE" | "INCOME";

const SUGGESTIONS: Record<Locale, Record<Direction, string[]>> = {
  en: {
    EXPENSE: ["Groceries", "Rent", "Utilities", "Transport", "Restaurants", "Health", "Entertainment", "Shopping", "Subscriptions", "Education"],
    INCOME:  ["Salary", "Freelance", "Dividends", "Interest", "Gifts", "Refunds"],
  },
  pt: {
    EXPENSE: ["Supermercado", "Renda", "Contas da casa", "Transportes", "Restaurantes", "Saúde", "Lazer", "Compras", "Subscrições", "Educação"],
    INCOME:  ["Salário", "Freelance", "Dividendos", "Juros", "Presentes", "Reembolsos"],
  },
};

function CategoryPicker({
  title, dot, direction, selected, onChange, existing = [],
}: {
  title: string; dot: string; direction: Direction;
  selected: string[]; onChange: (next: string[]) => void;
  existing?: string[];
}) {
  const { t, locale } = useI18n();
  const suggestions = SUGGESTIONS[locale][direction];
  const [input, setInput] = useState("");

  const has = (name: string) => selected.some((s) => s.toLowerCase() === name.toLowerCase());
  const owned = (name: string) => existing.some((s) => s.toLowerCase() === name.toLowerCase());
  const toggle = (name: string) =>
    onChange(has(name) ? selected.filter((s) => s.toLowerCase() !== name.toLowerCase()) : [...selected, name]);
  const add = () => {
    const name = input.trim();
    if (name && !has(name) && !owned(name)) onChange([...selected, name]);
    setInput("");
  };

  const isSuggestion = (s: string) => suggestions.some((x) => x.toLowerCase() === s.toLowerCase());
  const custom = selected.filter((s) => !isSuggestion(s));
  const ownedExtra = existing.filter((s) => !isSuggestion(s));

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
      <h2 className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2 mb-3">
        <span className={`w-2.5 h-2.5 rounded-full inline-block ${dot}`} /> {title}
        <span className="text-xs font-normal text-slate-400 ml-auto">{existing.length > 0 ? t("onb.cat.counts", { existing: existing.length, n: selected.length }) : t("onb.cat.selected", { n: selected.length })}</span>
      </h2>
      <div className="flex flex-wrap gap-2 mb-3">
        {ownedExtra.map((name) => (
          <span key={`own-${name}`} title={t("onb.alreadyAdded")}
            className="px-3 py-1.5 rounded-full text-sm border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400">
            ✓ {name}
          </span>
        ))}
        {[...suggestions.filter((n) => !owned(n)), ...custom].map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => toggle(name)}
            className={`px-3 py-1.5 rounded-full text-sm border transition ${
              has(name)
                ? "bg-emerald-500 border-emerald-500 text-white"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder={t("onb.cat.addOwn")}
          maxLength={100}
          className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="button"
          onClick={add}
          disabled={!input.trim()}
          className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200 disabled:opacity-50"
        >
          {t("onb.add")}
        </button>
      </div>
    </div>
  );
}

export default function CategoriesStep({
  onDone, existing = [],
}: {
  onDone: () => void;
  existing?: { name: string; direction: Direction | "BOTH" }[];
}) {
  const { t } = useI18n();
  const existingOf = (d: Direction) => existing.filter((c) => c.direction === d || c.direction === "BOTH").map((c) => c.name);
  const hasExisting = existing.length > 0;
  const [expense, setExpense] = useState<string[]>([]);
  const [income, setIncome] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(skip: boolean) {
    setSaving(true);
    setError("");
    const categories = skip ? [] : [
      ...expense.map((name) => ({ name, direction: "EXPENSE" as const })),
      ...income.map((name) => ({ name, direction: "INCOME" as const })),
    ];
    try {
      const res = await fetch("/api/category/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categories }),
      });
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

  const total = expense.length + income.length;

  return (
    <>
      <p className="text-sm text-slate-500 text-center">
        {t("onb.cat.intro")}
      </p>

      <CategoryPicker title={t("onb.cat.expense")} dot="bg-red-500" direction="EXPENSE" selected={expense} onChange={setExpense} existing={existingOf("EXPENSE")} />
      <CategoryPicker title={t("onb.cat.income")} dot="bg-emerald-500" direction="INCOME" selected={income} onChange={setIncome} existing={existingOf("INCOME")} />

      {error && <p className="text-sm text-red-500 text-center">{error}</p>}

      <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-between sm:items-center">
        <button
          type="button"
          onClick={() => submit(true)}
          disabled={saving}
          className="text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-50"
        >
          {hasExisting ? t("onb.cat.skipKeep") : t("onb.cat.skip")}
        </button>
        <button
          type="button"
          onClick={() => submit(false)}
          disabled={saving || total === 0}
          className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium disabled:opacity-50"
        >
          {saving ? t("onb.saving") : t(hasExisting ? "onb.cat.add" : "onb.cat.continue", { n: total })}
        </button>
      </div>
    </>
  );
}
