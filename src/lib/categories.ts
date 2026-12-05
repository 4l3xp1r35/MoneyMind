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
