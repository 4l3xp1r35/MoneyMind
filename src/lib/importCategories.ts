/**
 * Import never waits for categorization: a row without a usable category still becomes a
 * transaction, in the user's "Unknown" bucket, so it counts in balances and totals right away
 * and can be categorized later from Transactions.
 */
import { isUncategorizedName, type CategoryScope, type FlowDirection } from "./categories.ts";

export interface ImportCategoryPlan {
  /** The row's own category, or null → the uncategorized bucket. */
  categoryId: string | null;
  direction: FlowDirection;
}

/**
 * Category and direction for one imported row. `owned` = the user's categories by id.
 * A missing, unknown or foreign categoryId falls back to the bucket instead of dropping the row.
 * An income/expense-only category decides the direction; "both" (and the bucket) keep the row's own.
 */
export function planImportCategory(
  row: { categoryId?: unknown; direction?: unknown },
  owned: Map<string, CategoryScope>,
): ImportCategoryPlan {
  const own: FlowDirection = row.direction === "INCOME" ? "INCOME" : "EXPENSE";
  const id = typeof row.categoryId === "string" && owned.has(row.categoryId) ? row.categoryId : null;
  if (!id) return { categoryId: null, direction: own };
  const scope = owned.get(id)!;
  return { categoryId: id, direction: scope === "BOTH" ? own : scope };
}

/** Name for a new bucket, in the user's language — only one of the known "Unknown" names. */
export const bucketName = (requested: unknown) =>
  typeof requested === "string" && isUncategorizedName(requested) ? requested.trim() : "Unknown";
