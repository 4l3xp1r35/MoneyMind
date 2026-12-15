// Pure helpers for bulk categorization (F05). No imports from "@/…" so node --test can load it.

export type Flow = "INCOME" | "EXPENSE" | "BOTH";

export interface BulkRow {
  id: string;
  categoryId: string;
  direction: "INCOME" | "EXPENSE";
  isTransfer: boolean;
}

export interface BulkPlan {
  /** Rows that will move to the new category */
  change: string[];
  /** Their category before the change, for undo */
  previous: { id: string; categoryId: string }[];
  /** Already in the target category */
  unchanged: number;
  /** Transfer legs: their category belongs to the transfer, not to the user */
  skippedTransfers: number;
  /** Income rows for an expense-only category, or the reverse */
  skippedDirection: number;
}

/** Splits the selected rows into what changes and what is skipped, and why. */
export function planBulkCategory(rows: BulkRow[], target: { id: string; direction: Flow }): BulkPlan {
  const plan: BulkPlan = { change: [], previous: [], unchanged: 0, skippedTransfers: 0, skippedDirection: 0 };
  for (const r of rows) {
    if (r.isTransfer) plan.skippedTransfers++;
    else if (target.direction !== "BOTH" && target.direction !== r.direction) plan.skippedDirection++;
    else if (r.categoryId === target.id) plan.unchanged++;
    else {
      plan.change.push(r.id);
      plan.previous.push({ id: r.id, categoryId: r.categoryId });
    }
  }
  return plan;
}

/** Validates an undo payload and groups it by category, so each group is one updateMany. */
export function groupRestore(raw: unknown): Map<string, string[]> | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const groups = new Map<string, string[]>();
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const { id, categoryId } = item as Record<string, unknown>;
    if (typeof id !== "string" || !id || typeof categoryId !== "string" || !categoryId) return null;
    const list = groups.get(categoryId) ?? [];
    list.push(id);
    groups.set(categoryId, list);
  }
  return groups;
}
