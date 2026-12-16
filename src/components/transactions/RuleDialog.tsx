"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { categoryFits } from "@/lib/categories";
import BackToClose from "@/components/BackToClose";
import {
  matchesAny, normalizePattern, splitPatterns, TRANSFER_OPT,
  type Category, type CategoryRule, type ReviewRow, type Wallet,
} from "@/lib/importReview";
import { previewRuleApply, type ApplyMode, type ApplyPreview, type RuleApply } from "@/lib/ruleApplyClient";
import { amountTone } from "@/lib/amountTone";

export type RuleTarget = { categoryId: string } | { transferWalletId: string; direction: "INCOME" | "EXPENSE" };

export interface RuleSeed {
  pattern: string;
  /** Category id or TRANSFER_OPT + wallet id */
  target?: string;
  direction?: "INCOME" | "EXPENSE";
  /** Rules that already exist (e.g. "Apply to existing" in Settings): the text can't be edited */
  patterns?: string[];
  /** Initial choice of where the rule acts */
  apply?: ApplyMode;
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
  /** `apply` is set when the rule should also run over transactions already saved (F08) */
  onSave: (patterns: string[], target: RuleTarget, apply?: RuleApply) => void | Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [pattern, setPattern] = useState(seed.pattern);
  const [target, setTarget] = useState(seed.target ?? "");
  const [mode, setMode] = useState<ApplyMode>(seed.apply ?? "future");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [overrideManual, setOverrideManual] = useState(false);
  const [preview, setPreview] = useState<{ loading: boolean; data?: ApplyPreview; error?: string }>({ loading: false });

  const locked = !!seed.patterns?.length;
  const patterns = useMemo(() => locked ? seed.patterns!.map(normalizePattern).filter(Boolean) : splitPatterns(pattern).map(normalizePattern).filter(Boolean), [locked, seed.patterns, pattern]);
  const tooShort = patterns.some((p) => p.length < 3);
  const matches = useMemo(() => (rows ?? []).filter((r) => !r.imported && !r.pairId && matchesAny(r.description, patterns)), [rows, patterns]);
  const cat = categories.find((c) => c.id === target);
  const wallet = target.startsWith(TRANSFER_OPT) ? wallets.find((w) => w.id === target.slice(TRANSFER_OPT.length)) : undefined;
  // Saving the same text with the same target changes nothing — only a different target replaces a rule
  const replacing = rules.filter((r) => patterns.includes(r.pattern) &&
    (wallet ? r.transferWalletId !== wallet.id : !!r.transferWalletId || r.categoryId !== target));

  // Retroactive application only exists for category rules: a transfer needs a mirrored leg per row
  const retro = mode !== "future" && !!cat;
  const apply: RuleApply | undefined = useMemo(() => retro
    ? { scope: mode === "existing" ? "existing" : "uncategorized", from: from || undefined, to: to || undefined, overrideManual: mode === "existing" && overrideManual }
    : undefined, [retro, mode, from, to, overrideManual]);
  const badRange = !!from && !!to && from > to;

  // Live preview of the saved transactions the rule would change (debounced while typing)
  useEffect(() => {
    if (!apply || !cat || !patterns.length || tooShort || badRange) { setPreview({ loading: false }); return; }
    const ctl = new AbortController();
    setPreview((p) => ({ ...p, loading: true }));
    const timer = setTimeout(() => {
      previewRuleApply(patterns, cat.id, apply, ctl.signal)
        .then((r) => setPreview("error" in r ? { loading: false, error: r.error } : { loading: false, data: r }))
        .catch(() => { if (!ctl.signal.aborted) setPreview({ loading: false, error: "Failed to apply the rule." }); });
    }, 400);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [apply, cat, patterns, tooShort, badRange]);
  const eligible = retro ? preview.data?.eligible ?? 0 : 0;
  // A category rule only fits rows of its own type; a transfer rule fits both (the row keeps its direction)
  const fitting = cat ? matches.filter((r) => categoryFits(cat, r.direction)) : matches;

  function save() {
    if (!patterns.length || !target || tooShort || (retro && (badRange || preview.loading))) return;
    void onSave(patterns, wallet
      ? { transferWalletId: wallet.id, direction: seed.direction ?? "EXPENSE" }
      : { categoryId: target }, retro && eligible > 0 ? apply : undefined);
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
      <div className="mm-backdrop absolute inset-0 bg-black/45" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="rule-title"
        className="relative w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto mm-adaptive rounded-t-[20px] sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6 space-y-5"
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
        <div>
          <h2 id="rule-title" className="text-lg font-semibold text-slate-800 dark:text-slate-100">{locked ? t("Apply rule") : t("Create automatic rule")}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{locked ? t("Run this rule over transactions you already have.") : t("Next imports will categorize matching transactions by themselves.")}</p>
        </div>

        {/* IF */}
        <div className="space-y-2">
          <label htmlFor="rule-pattern" className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-semibold tracking-wide">{t("IF")}</span>
            {t("the description contains")}
          </label>
          <input id="rule-pattern" autoFocus={!locked} readOnly={locked} value={locked ? patterns.join(", ") : pattern} onChange={(e) => setPattern(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          {!locked && <p className="text-xs text-slate-500 dark:text-slate-400">{t("Keep only the fixed part (e.g. the store name) — remove numbers and dates that change. Several? Separate with commas.")}</p>}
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

        {/* Apply to (F08): future imports only, or also transactions already saved */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{t("Apply rule to")}</legend>
          <div className="grid gap-1.5">
            {([
              ["future", t("Future imports only")],
              ["existing", t("Existing transactions too")],
              ["uncategorized", t("Only transactions still to categorize")],
            ] as const).map(([value, label]) => (
              <label key={value} className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-sm cursor-pointer ${mode === value ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-slate-800 dark:text-slate-100" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"} ${value !== "future" && wallet ? "opacity-50 cursor-not-allowed" : ""}`}>
                <input type="radio" name="rule-apply" value={value} checked={mode === value} disabled={value !== "future" && !!wallet}
                  onChange={() => setMode(value)} className="accent-emerald-600" />
                {label}
              </label>
            ))}
          </div>
          {wallet && mode !== "future" && <p className="text-xs text-amber-600">{t("Transfer rules only apply to future imports.")}</p>}

          {retro && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <span>{t("From")} <span className="opacity-70">{t("(optional)")}</span></span>
                  <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-100" />
                </label>
                <label className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <span>{t("To")} <span className="opacity-70">{t("(optional)")}</span></span>
                  <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-100" />
                </label>
              </div>
              {badRange && <p className="text-xs text-amber-600">{t("The start date is after the end date.")}</p>}

              {mode === "existing" && (
                <label className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={overrideManual} onChange={(e) => setOverrideManual(e.target.checked)} className="mt-0.5 accent-amber-600" />
                  <span>
                    {t("Also replace categories chosen by hand")}
                    <span className="block text-xs text-slate-500 dark:text-slate-400">{t("Off: only rows still to categorize or categorized by a rule change. Rows from before this option count as chosen by hand.")}</span>
                  </span>
                </label>
              )}

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 space-y-2" aria-live="polite">
                {!patterns.length || tooShort ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t("Type a text to see which transactions it catches")}</p>
                ) : preview.error ? (
                  <p className="text-sm text-red-700 dark:text-red-400">{t(preview.error)}</p>
                ) : !preview.data ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t("Looking for matches…")}</p>
                ) : (
                  <div className={preview.loading ? "opacity-60" : ""}>
                    <p className="text-base font-semibold text-slate-800 dark:text-slate-100">
                      {t(preview.data.matched === 1 ? "{n} match found" : "{n} matches found", { n: preview.data.matched })}
                    </p>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {t(preview.data.eligible === 1 ? "{n} transaction eligible for update." : "{n} transactions eligible for update.", { n: preview.data.eligible })}
                    </p>
                    <ul className="mt-1.5 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {preview.data.protectedManual > 0 && <li>🔒 {t("{n} categorized by hand — kept", { n: preview.data.protectedManual })}</li>}
                      {preview.data.categorized > 0 && <li>{t("{n} already categorized — kept", { n: preview.data.categorized })}</li>}
                      {preview.data.outranked > 0 && <li>{t("{n} caught by a more specific rule — kept", { n: preview.data.outranked })}</li>}
                      {preview.data.wrongType > 0 && <li>{t("{n} of the other type ({type}) — kept", { n: preview.data.wrongType, type: cat!.direction === "EXPENSE" ? t("Income") : t("Expense") })}</li>}
                      {preview.data.unchanged > 0 && <li>{t("{n} already in this category", { n: preview.data.unchanged })}</li>}
                    </ul>
                    {preview.data.sample.length > 0 && (
                      <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                        {preview.data.sample.map((r) => (
                          <li key={r.id} className="text-xs truncate text-slate-600 dark:text-slate-300">
                            <span className="tabular-nums text-slate-500 dark:text-slate-400">{r.occurredAt.slice(0, 10)}</span> · <span className={`tabular-nums font-medium ${amountTone(r.direction)}`}>{r.direction === "EXPENSE" ? "−" : "+"}{r.amount} €</span> · {highlight(r.description ?? "")} <span className="text-slate-500 dark:text-slate-400">({r.category} → {cat!.name})</span>
                          </li>
                        ))}
                        {preview.data.eligible > preview.data.sample.length && (
                          <li className="text-xs text-slate-500 dark:text-slate-400">{t("…and {n} more", { n: preview.data.eligible - preview.data.sample.length })}</li>
                        )}
                      </ul>
                    )}
                    {overrideManual && preview.data.eligible > 0 && (
                      <p className="mt-2 text-xs text-amber-600">{t("Categories you chose by hand among these will be replaced.")}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </fieldset>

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
                  <span className={`tabular-nums font-medium ${amountTone(r.direction)}`}>{r.direction === "EXPENSE" ? "−" : "+"}{r.amount} €</span> · {highlight(r.description)}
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
          <button onClick={save} disabled={saving || !patterns.length || !target || tooShort || (retro && (badRange || preview.loading || !!preview.error))}
            className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40">
            {saving ? t("Saving…")
              : eligible > 0 ? t(eligible === 1 ? "Save and update {n} transaction" : "Save and update {n} transactions", { n: eligible })
              : locked ? t("Save rule")
              : fitting.length ? t("Create and apply to {n}", { n: fitting.length }) : t("Create rule")}
          </button>
        </div>
      </div>
    </div>
  );
}
