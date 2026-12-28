/**
 * Shared model of the statement-import review step (desktop table and mobile feed).
 */
import type { LinkPurpose } from "@/lib/debts";

export interface Category { id: string; name: string; direction: "INCOME" | "EXPENSE" | "BOTH" }
export interface CategoryRule { id: string; pattern: string; categoryId: string; transferWalletId?: string | null }
export interface Wallet { id: string; name: string; icon: string; isDefault: boolean }

export interface ReviewRow {
  date: string;              // YYYY-MM-DD
  amount: string;            // editable string
  description: string;
  categoryId: string;        // per-row category
  direction: "INCOME" | "EXPENSE"; // per-row direction
  detectedDirection?: "INCOME" | "EXPENSE"; // debit/credit read from the statement itself (PDF sign/balance, CSV sign)
  selected: boolean;
  imported?: boolean;        // already imported in a previous batch
  rule?: string;             // pattern of the auto-category rule that matched
  duplicate?: DuplicateMatch; // an existing transaction with the same day + amount, or a recurring occurrence within tolerance
  replace?: boolean;         // import by overwriting `duplicate` instead of adding a new one
  sourceAccount?: string;    // statement section, for statements covering several accounts (e.g. "Conta Pessoal (USD)")
  pairId?: string;           // both legs of an internal movement (currency exchange) → imported as one transfer
  link?: TransferLink;       // existing transaction in another account that looks like the other leg of a transfer
  linkOn?: boolean;          // import as a transfer linked to `link` (the user can decline)
  transferTo?: string;       // transfer with this account (no statement of its own): its leg is created on import
  debt?: RowDebt;            // linked to one of the user's debts on import (not for transfers)
  invoice?: File;            // invoice PDF uploaded to the user's Google Drive right after import
}

/** A debt picked for a row in the review, and what the row does to it. */
export interface RowDebt { id: string; name: string; purpose: LinkPurpose }

/** Option value prefix in the category select for "transfer with account X". */
export const TRANSFER_OPT = "__transfer:";

/** Imported as a transfer whose other leg already exists in another account. */
export const isLinked = (r: ReviewRow) => !r.pairId && !!r.link && !!r.linkOn;
/** Transfer to/from an account picked by hand (or by a transfer rule); both legs are created. */
export const isManualTransfer = (r: ReviewRow) => !r.pairId && !isLinked(r) && !!r.transferTo;
/** Any kind of transfer: no category, fixed direction, excluded from bulk category apply. */
export const isTransferRow = (r: ReviewRow) => !!r.pairId || isLinked(r) || !!r.transferTo;
/** A row can be imported: transfer legs need no category, everything else does. */
export const hasCategory = (r: ReviewRow) => isTransferRow(r) || !!r.categoryId;

/**
 * Keeps transfer pairs consistent: a leg whose partner is gone becomes a normal row,
 * and both legs share one selected state (unselected if either side is a duplicate).
 */
export function syncPairs(rows: ReviewRow[]): ReviewRow[] {
  const legs = new Map<string, number[]>();
  rows.forEach((r, i) => { if (r.pairId) legs.set(r.pairId, [...(legs.get(r.pairId) ?? []), i]); });
  return rows.map((r) => {
    if (!r.pairId) return r;
    const idx = legs.get(r.pairId)!;
    if (idx.length !== 2) return { ...r, pairId: undefined, selected: false };
    const [a, b] = idx.map((k) => rows[k]);
    if (a.imported || b.imported) return r;
    const selected = a.selected && b.selected && !a.duplicate && !b.duplicate;
    return r.selected === selected ? r : { ...r, selected };
  });
}

export interface TransferLink {
  id: string;
  description: string | null;
  categoryName: string;
  walletId: string;
  walletName: string;
  date: string;
}

export interface DuplicateMatch {
  id: string;
  description: string | null;
  categoryName: string;
  direction: "INCOME" | "EXPENSE";
  replaceable: boolean;
  /** The existing transaction is a predicted recurring occurrence (see /api/transactions/import/check). */
  recurring?: { status: "probable" | "ambiguous"; score: number; date: string; amount: number; categoryId: string; dayDiff: number };
}

/** A predicted recurring occurrence this row can reconcile with; "ambiguous" ones wait for the user. */
export const isRecurringMatch = (r: ReviewRow) => !!r.duplicate?.recurring;

// ── auto-category rules ─────────────────────────────────────────────────────

export function normalizePattern(p: string): string {
  return p.toLowerCase().replace(/\s+/g, " ").trim();
}

/** "continente, pingo doce; lidl" → three patterns, so one category can get several descriptions at once. */
export function splitPatterns(input: string): string[] {
  return input.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
}

/** Longest matching rule wins (more specific). */
export function findRule(description: string, rules: CategoryRule[]): CategoryRule | undefined {
  const desc = normalizePattern(description);
  let best: CategoryRule | undefined;
  for (const r of rules) {
    if (r.pattern && desc.includes(r.pattern) && (!best || r.pattern.length > best.pattern.length)) best = r;
  }
  return best;
}

/**
 * A rule pattern suggestion from a bank description: drops reference numbers, dates and card
 * masks so the rule also matches next month's statement ("COMPRA 4532 CONTINENTE 03/12" → "compra continente").
 */
export function suggestRulePattern(desc: string): string {
  return desc.toLowerCase().replace(/\d[\d\s./:-]*/g, " ").replace(/[*#]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

/** Does any of the patterns match this description? */
export const matchesAny = (description: string, patterns: string[]) => {
  const d = normalizePattern(description);
  return patterns.some((p) => p && d.includes(normalizePattern(p)));
};
