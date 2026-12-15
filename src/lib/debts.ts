/**
 * Debts: shared types and the rules that tie a transaction's direction to its effect on a debt.
 *
 *   I owe the entity      → money in  (loan received)  INCREASES, money out (payment)  DECREASES
 *   the entity owes me    → money out (I lend)         INCREASES, money in  (repayment) DECREASES
 */

export type DebtKind = "I_OWE" | "OWED_TO_ME";
/** EVIDENCE: linked as proof only, it never changes the balance */
export type DebtRole = "INCREASE" | "DECREASE" | "EVIDENCE";
/** Roles that change the balance — the only ones a new movement can have */
export type CountingRole = Exclude<DebtRole, "EVIDENCE">;
/**
 * What the user wants a transaction linked to an existing debt to do. Always chosen explicitly, so linking never
 * changes the balance by surprise (e.g. a 31,87 € receipt for a debt created by hand at 30,00 €):
 *   EVIDENCE  proof only — the balance stays the same
 *   REPLACE   the transaction replaces the starting amount typed by hand (it becomes 0, the transaction increases)
 *   INCREASE  adds to the balance
 *   DECREASE  pays the balance down
 */
export type LinkPurpose = "EVIDENCE" | "REPLACE" | "INCREASE" | "DECREASE";
export type Direction = "INCOME" | "EXPENSE";

export interface DebtSummary {
  id: string;
  name: string;
  kind: DebtKind;
  initialAmount: number;
  notes: string | null;
  increased: number;   // sum of INCREASE transactions
  decreased: number;   // sum of DECREASE transactions
  remaining: number;   // initialAmount + increased − decreased (EVIDENCE transactions never count)
  entries: number;     // linked transactions, proofs included
  lastActivity: string | null;
  createdAt: string;
}

export interface DebtEntry {
  id: string;
  date: string;
  description: string | null;
  /** What counts toward the debt: the allocated part, or the full transaction amount */
  amount: number;
  /** The bank transaction's own amount, never changed by the debt */
  transactionAmount: number;
  /** True when only part of the transaction is allocated to the debt */
  partial: boolean;
  direction: Direction;
  role: DebtRole;
  category: string;
  wallet: { name: string; icon: string } | null;
  /** For editing the transaction from the debt page */
  categoryId: string;
  typeId: string | null;
  walletId: string | null;
}

const cents = (n: number) => Math.round(n * 100) / 100;

export const isDebtKind = (v: unknown): v is DebtKind => v === "I_OWE" || v === "OWED_TO_ME";
export const isDebtRole = (v: unknown): v is DebtRole => v === "INCREASE" || v === "DECREASE" || v === "EVIDENCE";
export const isLinkPurpose = (v: unknown): v is LinkPurpose => isDebtRole(v) || v === "REPLACE";

/** Role stored on the transaction for a link purpose (REPLACE also zeroes the debt's starting amount). */
export const roleForPurpose = (p: LinkPurpose): DebtRole => (p === "REPLACE" ? "INCREASE" : p);

/** Next role when tapping an entry's role icon: pays down → increases → proof only → pays down. */
export const nextRole = (r: DebtRole): DebtRole => (r === "DECREASE" ? "INCREASE" : r === "INCREASE" ? "EVIDENCE" : "DECREASE");

/**
 * Balance after linking transactions with the given purposes (amount = the part that counts toward the debt).
 * Used to preview the result before linking.
 */
export function balanceAfterLink(
  debt: Pick<DebtSummary, "remaining" | "initialAmount">,
  links: { purpose: LinkPurpose; amount: number }[],
): number {
  let b = debt.remaining;
  if (links.some((l) => l.purpose === "REPLACE")) b -= debt.initialAmount;
  for (const l of links) {
    if (l.purpose === "INCREASE" || l.purpose === "REPLACE") b += l.amount;
    else if (l.purpose === "DECREASE") b -= l.amount;
  }
  return cents(b);
}

/** Default effect of an existing transaction on a debt, from its direction. */
export function roleFor(kind: DebtKind, direction: Direction): DebtRole {
  if (kind === "I_OWE") return direction === "INCOME" ? "INCREASE" : "DECREASE";
  return direction === "EXPENSE" ? "INCREASE" : "DECREASE";
}

/** Direction of a new transaction created from the debt page for a given effect. */
export function directionFor(kind: DebtKind, role: DebtRole): Direction {
  if (kind === "I_OWE") return role === "INCREASE" ? "INCOME" : "EXPENSE";
  return role === "INCREASE" ? "EXPENSE" : "INCOME";
}

/** Fully paid back: there was something owed and nothing is left (cents of rounding ignored). A brand-new empty debt is not settled. */
export const isSettled = (d: Pick<DebtSummary, "remaining" | "initialAmount" | "increased">) =>
  d.initialAmount + d.increased > 0 && d.remaining <= 0.005;

/** Part of a transaction that counts toward its debt: the allocated amount, or all of it when none was set. */
export const debtShare = (amount: number, debtAmount: number | null | undefined) =>
  debtAmount === null || debtAmount === undefined ? amount : debtAmount;

/**
 * Validates an amount to allocate to a debt from a transaction of `transactionAmount`.
 * Empty/null means the full amount (stored as null). An amount equal to the transaction is stored as null too,
 * so the allocation follows the transaction if its amount is later corrected upwards.
 */
export function parseDebtAmount(raw: unknown, transactionAmount: number):
  { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null };
  const n = typeof raw === "number" ? raw : Number(String(raw).trim().replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: "Enter a valid amount." };
  const v = cents(n);
  if (v > cents(transactionAmount)) return { ok: false, error: "The debt amount can't be more than the transaction." };
  return { ok: true, value: v === cents(transactionAmount) ? null : v };
}
