"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { categoryFits } from "@/lib/categories";
import BackToClose from "@/components/BackToClose";
import {
  matchesAny, normalizePattern, splitPatterns, TRANSFER_OPT,
  type Category, type CategoryRule, type ReviewRow, type Wallet,
} from "@/lib/importReview";

export type RuleTarget = { categoryId: string } | { transferWalletId: string; direction: "INCOME" | "EXPENSE" };

export interface RuleSeed {
  pattern: string;
  /** Category id or TRANSFER_OPT + wallet id */
  target?: string;
  direction?: "INCOME" | "EXPENSE";
}

/**
 * "When the description contains … → category / transfer" with a live preview of the rows of the
 * current statement it will catch, so the user sees what the rule does before saving it.
 */
export default function RuleDialog({ seed, rows, rules, categories, wallets, transferCatIds, saving, onSave, onClose }: {
  seed: RuleSeed;
  /** Rows of the statement being imported — without them (e.g. in Settings) there's no preview */
  rows?: ReviewRow[];
  rules: CategoryRule[];
  categories: Category[];
  wallets: Wallet[];
  transferCatIds: Set<string>;
  saving: boolean;
  onSave: (patterns: string[], target: RuleTarget) => void | Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [pattern, setPattern] = useState(seed.pattern);
  const [target, setTarget] = useState(seed.target ?? "");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const patterns = useMemo(() => splitPatterns(pattern).map(normalizePattern).filter(Boolean), [pattern]);
  const tooShort = patterns.some((p) => p.length < 3);
  const matches = useMemo(() => (rows ?? []).filter((r) => !r.imported && !r.pairId && matchesAny(r.description, patterns)), [rows, patterns]);
  const replacing = rules.filter((r) => patterns.includes(r.pattern));
  const cat = categories.find((c) => c.id === target);
  const wallet = target.startsWith(TRANSFER_OPT) ? wallets.find((w) => w.id === target.slice(TRANSFER_OPT.length)) : undefined;
  // A category rule only fits rows of its own type; a transfer rule fits both (the row keeps its direction)
  const fitting = cat ? matches.filter((r) => categoryFits(cat, r.direction)) : matches;

  function save() {
    if (!patterns.length || !target || tooShort) return;
    void onSave(patterns, wallet
      ? { transferWalletId: wallet.id, direction: seed.direction ?? "EXPENSE" }
      : { categoryId: target });
  }

  // Highlight the matched part of a description
  function highlight(desc: string) {
    const lower = desc.toLowerCase();
    const p = patterns.find((x) => normalizePattern(desc).includes(x));
    const at = p ? lower.indexOf(p) : -1;
    if (!p || at < 0) return desc;
    return <>{desc.slice(0, at)}<mark className="bg-amber-200 dark:bg-amber-700/60 text-inherit rounded px-0.5">{desc.slice(at, at + p.length)}</mark>{desc.slice(at + p.length)}</>;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <BackToClose onClose={onClose} />
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="rule-title"
        className="relative w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 id="rule-title" className="text-lg font-semibold text-slate-800 dark:text-slate-100">⚡ {t("Create automatic rule")}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t("Next imports will categorize matching transactions by themselves.")}</p>
        </div>

        {/* IF */}
        <div className="space-y-2">
          <label htmlFor="rule-pattern" className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-semibold tracking-wide">{t("IF")}</span>
            {t("the description contains")}
          </label>
          <input id="rule-pattern" autoFocus value={pattern} onChange={(e) => setPattern(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          <p className="text-xs text-slate-500 dark:text-slate-400">{t("Keep only the fixed part (e.g. the store name) — remove numbers and dates that change. Several? Separate with commas.")}</p>
          {tooShort && <p className="text-xs text-amber-600">{t("Too short — use at least 3 letters so it doesn't catch unrelated transactions.")}</p>}
        </div>

        {/* THEN */}
        <div className="space-y-2">
          <label htmlFor="rule-target" className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold tracking-wide">{t("THEN")}</span>
            {t("use")}
          </label>
          <select id="rule-target" value={target} onChange={(e) => setTarget(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500">
            <option value="">{t("Choose a category…")}</option>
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
        </div>

        {/* Preview (only while importing a statement) */}
        {!rows && replacing.length > 0 && (
          <p className="text-xs text-amber-600">{t("Replaces the existing rule for \"{0}\".", { 0: replacing.map((r) => r.pattern).join("\", \"") })}</p>
        )}
        {rows && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 space-y-2">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {patterns.length === 0 ? t("Type a text to see which rows it catches")
              : matches.length === 0 ? t("No row of this statement contains this text (it will still work on next imports).")
              : t(matches.length === 1 ? "Catches {n} row of this statement" : "Catches {n} rows of this statement", { n: matches.length })}
          </p>
          {matches.length > 0 && (
            <ul className="space-y-1 max-h-40 overflow-y-auto">
              {matches.slice(0, 8).map((r, k) => (
                <li key={k} className={`text-xs truncate ${cat && !categoryFits(cat, r.direction) ? "text-slate-500 line-through" : "text-slate-600 dark:text-slate-300"}`}>
                  {r.direction === "EXPENSE" ? "−" : "+"}{r.amount} € · {highlight(r.description)}
                </li>
              ))}
              {matches.length > 8 && <li className="text-xs text-slate-500 dark:text-slate-400">{t("…and {n} more", { n: matches.length - 8 })}</li>}
            </ul>
          )}
          {cat && fitting.length < matches.length && (
            <p className="text-xs text-amber-600">{t("{n} of them are of the other type ({type}) and keep their category.", { n: matches.length - fitting.length, type: cat.direction === "EXPENSE" ? t("Income") : t("Expense") })}</p>
          )}
          {replacing.length > 0 && (
            <p className="text-xs text-amber-600">{t("Replaces the existing rule for \"{0}\".", { 0: replacing.map((r) => r.pattern).join("\", \"") })}</p>
          )}
        </div>
        )}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{t("Cancel")}</button>
          <button onClick={save} disabled={saving || !patterns.length || !target || tooShort}
            className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40">
            {saving ? t("Saving…") : fitting.length ? t("Create and apply to {n}", { n: fitting.length }) : t("Create rule")}
          </button>
        </div>
      </div>
    </div>
  );
}
