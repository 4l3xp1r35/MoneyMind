/**
 * "Make this a rule" straight from a transaction: the pattern is suggested from its description (it can be
 * renamed later in the rules list), the rule is saved and also run over saved transactions that are still
 * uncategorized, so the rest of the same merchant is sorted in one go. Category picks made by hand are never touched.
 */
import { normalizePattern, suggestRulePattern } from "@/lib/importReview";
import { runRuleApply, type ApplyUndo } from "@/lib/ruleApplyClient";

export interface QuickRuleResult {
  pattern: string;
  /** Other saved transactions the rule categorized */
  updated: number;
  previous: ApplyUndo;
}

/** The suggested pattern, or "" when the description is too short to make a useful rule. */
export function quickRulePattern(description: string | null | undefined): string {
  const p = suggestRulePattern(description ?? "");
  return p.length >= 2 ? p : "";
}

/** True when a saved rule with this exact pattern already sends it to this category (nothing to offer). */
export function ruleAlreadyThere(rules: { pattern: string; categoryId: string; transferWalletId?: string | null }[], pattern: string, categoryId: string) {
  const norm = normalizePattern(pattern);
  return rules.some((r) => r.pattern === norm && r.categoryId === categoryId && !r.transferWalletId);
}

export async function createQuickRule(pattern: string, categoryId: string): Promise<QuickRuleResult | { error: string }> {
  const norm = normalizePattern(pattern);
  const res = await fetch("/api/category-rules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pattern: norm, categoryId }),
  });
  if (!res.ok) return { error: ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Failed to save rule." };
  const applied = await runRuleApply([norm], categoryId, { scope: "uncategorized", overrideManual: false });
  // The rule is saved either way; only the catch-up over saved rows failed
  if ("error" in applied) return { pattern: norm, updated: 0, previous: [] };
  return { pattern: norm, updated: applied.updated, previous: applied.previous };
}
