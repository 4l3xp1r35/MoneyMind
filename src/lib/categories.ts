/**
 * Categories can be used for INCOME, EXPENSE or BOTH. The transaction's own direction says
 * whether money came in or went out; the category only limits where it can be picked.
 */
export type CategoryScope = "INCOME" | "EXPENSE" | "BOTH";
export type FlowDirection = "INCOME" | "EXPENSE";

export const isCategoryScope = (v: unknown): v is CategoryScope => v === "INCOME" || v === "EXPENSE" || v === "BOTH";

/** Can a transaction of `direction` use this category? */
export const categoryFits = (c: { direction: string }, direction: FlowDirection) =>
  c.direction === "BOTH" || c.direction === direction;

/** Category names that mean "money moved between my own accounts" (the internal one is "Transfer"). */
export const TRANSFER_CATEGORY_NAMES = ["Transfer", "Transfers", "Transferência", "Transferências", "Transferencia", "Transferencias"];
export const isTransferCategoryName = (name: string) =>
  TRANSFER_CATEGORY_NAMES.some((n) => n.toLowerCase() === name.trim().toLowerCase());

/** Names of the "not categorized yet" bucket (UNKNOWN is created at onboarding, the others by the import). */
export const UNCATEGORIZED_CATEGORY_NAMES = ["UNKNOWN", "Unknown", "Desconhecido", "To categorize", "Por categorizar"];
export const isUncategorizedName = (name: string) =>
  UNCATEGORIZED_CATEGORY_NAMES.some((n) => n.toLowerCase() === name.trim().toLowerCase());
