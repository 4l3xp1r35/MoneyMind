// Pure helpers for deleting / merging / archiving a category (F06). No imports from "@/…" so node --test can load it.

export type Scope = "INCOME" | "EXPENSE" | "BOTH";

/** What removing a category can do with what uses it. */
export type RemovalAction =
  /** Move every transaction, budget and rule to another category, then delete it */
  | "merge"
  /** Move the transactions to the "Unknown" bucket, drop its budgets and rules, then delete it */
  | "uncategorize"
  /** Keep it on its transactions and in reports, hide it for new ones, drop its rules */
  | "archive"
  /** Plain delete: only when nothing uses it */
  | "delete";

export const REMOVAL_ACTIONS: readonly RemovalAction[] = ["merge", "uncategorize", "archive", "delete"];
export const isRemovalAction = (v: unknown): v is RemovalAction =>
  typeof v === "string" && (REMOVAL_ACTIONS as readonly string[]).includes(v);

/** Everything that points at the category, as shown in the delete dialog. */
export interface CategoryImpact {
  transactions: number;
  income: number;
  expense: number;
  budgets: number;
  rules: number;
  /** Recurring templates: they keep creating rows in this category */
  recurring: number;
}

/**
 * The scope the target must have to take every transaction of the source.
 * A target that is income-only and receives expenses (or the reverse) becomes "BOTH".
 */
export function scopeAfterMerge(target: Scope, used: { income: number; expense: number }): Scope {
  if (target === "BOTH") return "BOTH";
  const needsOther = target === "EXPENSE" ? used.income > 0 : used.expense > 0;
  return needsOther ? "BOTH" : target;
}

export interface BudgetRow { id: string; month: string; amount: number }

export interface BudgetMergePlan {
  /** Source budgets whose month the target has no budget for: just re-point them */
  move: string[];
  /** Target budgets that absorb the source's limit for the same month */
  add: { id: string; amount: number }[];
  /** Source budgets folded into the target's: deleted afterwards */
  drop: string[];
}

/**
 * Merging budgets: the unique key is (category, month), so a month that both have
 * gets one budget with the two limits added; the others simply change category.
 */
export function planBudgetMerge(source: BudgetRow[], target: BudgetRow[]): BudgetMergePlan {
  const byMonth = new Map(target.map((b) => [b.month, b]));
  const plan: BudgetMergePlan = { move: [], add: [], drop: [] };
  for (const b of source) {
    const t = byMonth.get(b.month);
    if (!t) { plan.move.push(b.id); continue; }
    plan.add.push({ id: t.id, amount: Math.round((t.amount + b.amount) * 10000) / 10000 });
    plan.drop.push(b.id);
  }
  return plan;
}

/** Why an action can't run, or null. Texts are i18n keys. */
export function removalBlocker(
  action: RemovalAction,
  source: { id: string; isTransfer: boolean; isUncategorized: boolean; archived: boolean },
  impact: CategoryImpact,
  target?: { id: string; isTransfer: boolean; archived: boolean } | null,
): string | null {
  if (source.isTransfer) return "The internal Transfer category can't be removed.";
  switch (action) {
    case "merge":
      if (!target) return "Choose the category that receives the transactions.";
      if (target.id === source.id) return "Choose a different category.";
      if (target.isTransfer) return "Transactions can't be moved to the Transfer category.";
      if (target.archived) return "This category is archived.";
      return null;
    case "uncategorize":
      return source.isUncategorized ? "This is already the category for uncategorized transactions." : null;
    case "archive":
      return source.archived ? "This category is already archived." : null;
    case "delete":
      return impact.transactions > 0 ? "Category is used by transactions — move, uncategorize or archive it." : null;
  }
}
