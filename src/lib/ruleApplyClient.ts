/** Browser side of F08 (retroactive rules): preview, apply and undo through /api/category-rules/apply. */

/** Where a new rule acts: only on next imports, or also on transactions already saved. */
export type ApplyMode = "future" | "existing" | "uncategorized";

export interface RuleApply {
  scope: "existing" | "uncategorized";
  /** Inclusive "YYYY-MM-DD" bounds on the transaction date; empty = open */
  from?: string;
  to?: string;
  /** Also replace categories the user chose by hand (only with scope "existing") */
  overrideManual: boolean;
}

export interface ApplyCounts {
  matched: number;
  eligible: number;
  outranked: number;
  wrongType: number;
  unchanged: number;
  protectedManual: number;
  categorized: number;
}

export interface ApplyPreview extends ApplyCounts {
  sample: { id: string; description: string | null; amount: number; direction: "INCOME" | "EXPENSE"; occurredAt: string; category: string }[];
}

export type ApplyUndo = { id: string; categoryId: string; categorySource: "MANUAL" | "RULE"; categoryRuleId: string | null }[];

const post = (body: unknown, signal?: AbortSignal) =>
  fetch("/api/category-rules/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

async function errorOf(res: Response) {
  return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Failed to apply the rule.";
}

export async function previewRuleApply(patterns: string[], categoryId: string, apply: RuleApply, signal?: AbortSignal): Promise<ApplyPreview | { error: string }> {
  const res = await post({ patterns, categoryId, ...apply, dryRun: true }, signal);
  return res.ok ? res.json() : { error: await errorOf(res) };
}

/** The rules must already be saved. */
export async function runRuleApply(patterns: string[], categoryId: string, apply: RuleApply): Promise<(ApplyCounts & { updated: number; previous: ApplyUndo }) | { error: string }> {
  const res = await post({ patterns, categoryId, ...apply });
  return res.ok ? res.json() : { error: await errorOf(res) };
}

export async function undoRuleApply(previous: ApplyUndo): Promise<boolean> {
  return (await post({ restore: previous })).ok;
}
