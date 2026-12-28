"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { createQuickRule, type QuickRuleResult } from "@/lib/quickRule";
import { undoRuleApply } from "@/lib/ruleApplyClient";

export interface RuleOfferSeed {
  pattern: string;
  categoryId: string;
  categoryName: string;
}

/**
 * Shown right after a transaction's category is changed: one tap turns it into a rule
 * ("description contains … → category"). The wording of the rule can be changed later in the rules list.
 */
export default function RuleOffer({ seed, onDone, onClose }: {
  seed: RuleOfferSeed;
  /** Called after the rule was saved (other transactions may have changed) */
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<QuickRuleResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A new offer replaces the previous one
  useEffect(() => { setResult(null); setError(null); }, [seed]);

  // Fades after a while, like the other notices of the list
  useEffect(() => {
    const id = setTimeout(onClose, result ? 30000 : 20000);
    return () => clearTimeout(id);
  }, [result, onClose]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await createQuickRule(seed.pattern, seed.categoryId);
      if ("error" in r) { setError(t(r.error)); return; }
      setResult(r);
      onDone();
    } finally { setBusy(false); }
  }

  async function undoApply() {
    if (!result?.previous.length) return;
    setBusy(true);
    try {
      if (await undoRuleApply(result.previous)) { setResult({ ...result, updated: 0, previous: [] }); onDone(); }
    } finally { setBusy(false); }
  }

  const btn = "px-3 py-1 text-xs font-medium rounded-lg transition-colors disabled:opacity-50";
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 mb-3 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs">
      <span className="min-w-0 text-amber-900 dark:text-amber-200">
        {result ? (
          <>
            ⚡ {t("Rule saved: \"{pattern}\" → {target}", { pattern: result.pattern, target: seed.categoryName })}
            {result.updated > 0 && " · " + t(result.updated === 1 ? "{n} other uncategorized transaction updated" : "{n} other uncategorized transactions updated", { n: result.updated })}
            <span className="text-amber-800/80 dark:text-amber-300/80"> · {t("You can rename it later in the rules.")}</span>
          </>
        ) : (
          <>
            ⚡ {t("Always use {category} when the description contains \"{pattern}\"?", { category: seed.categoryName, pattern: seed.pattern })}
          </>
        )}
        {error && <span className="ml-1 text-red-700 dark:text-red-400">{error}</span>}
      </span>
      <div className="flex items-center gap-2 shrink-0">
        {result ? (
          result.previous.length > 0 && (
            <button onClick={undoApply} disabled={busy} className={`${btn} border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40`}>
              {t("Undo on the others")}
            </button>
          )
        ) : (
          <>
            <button onClick={create} disabled={busy} className={`${btn} bg-amber-600 hover:bg-amber-700 text-white`}>
              {busy ? t("Saving…") : t("Create rule")}
            </button>
            <button onClick={onClose} className={`${btn} text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40`}>
              {t("Not now")}
            </button>
          </>
        )}
        {result && (
          <button onClick={onClose} aria-label={t("Close")} className="p-1 rounded-md text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        )}
      </div>
    </div>
  );
}
