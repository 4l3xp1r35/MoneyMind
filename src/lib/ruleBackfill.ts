/**
 * F08 — applying a categorization rule retroactively to transactions already in the database.
 * Pure helpers (no "@/…" imports) so node --test can load them; the route does the querying.
 *
 * Which rows a rule may change:
 *  - "uncategorized": only rows still in the "Unknown" bucket;
 *  - "existing": those plus rows a rule categorized before. Rows whose category was picked by
 *    hand are protected unless the user explicitly allows replacing them (`overrideManual`).
 * Priorities: like on import, the longest matching pattern wins, so a row that a more specific
 * rule claims is left alone. A category limited to income/expense only takes rows of that type.
 */
import { categoryFits, type CategoryScope, type FlowDirection } from "./categories.ts";

export type BackfillScope = "uncategorized" | "existing";
export const isBackfillScope = (v: unknown): v is BackfillScope => v === "uncategorized" || v === "existing";

export interface BackfillRule { pattern: string; categoryId: string; transferWalletId?: string | null }

export interface BackfillRow {
  id: string;
  description: string | null;
  direction: FlowDirection;
  categoryId: string;
  categorySource: "MANUAL" | "RULE";
  /** In the "Unknown" bucket */
  uncategorized: boolean;
}

export interface BackfillPlan {
  /** Rows to move, with the pattern that claims each one */
  change: { id: string; pattern: string }[];
  /** Matched, but a longer pattern of another rule wins */
  outranked: number;
  /** Matched, but of the other type (income vs expense) than the category */
  wrongType: number;
  /** Already in the target category */
  unchanged: number;
  /** Categorized by hand — kept unless overrideManual */
  protectedManual: number;
  /** Already categorized, and the scope is "only uncategorized" */
  categorized: number;
}

export function normalizeText(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/** The user's rules as they will be once these patterns point to `categoryId` (same pattern → replaced). */
export function withPendingRules(existing: BackfillRule[], patterns: string[], categoryId: string): BackfillRule[] {
  const own = new Set(patterns);
  return [...existing.filter((r) => !own.has(r.pattern)), ...patterns.map((pattern) => ({ pattern, categoryId, transferWalletId: null }))];
}

/** Longest of `patterns` found in the description, or null when none is, or another rule's longer pattern wins. */
export function claimingPattern(description: string, patterns: string[], rules: BackfillRule[]): { pattern: string } | "outranked" | null {
  const desc = normalizeText(description);
  let mine = "";
  for (const p of patterns) if (p && desc.includes(p) && p.length > mine.length) mine = p;
  if (!mine) return null;
  const own = new Set(patterns);
  const beaten = rules.some((r) => !own.has(r.pattern) && r.pattern.length > mine.length && desc.includes(r.pattern));
  return beaten ? "outranked" : { pattern: mine };
}

export function planBackfill(
  rows: BackfillRow[],
  opts: { patterns: string[]; category: { id: string; direction: CategoryScope }; rules: BackfillRule[]; scope: BackfillScope; overrideManual: boolean },
): BackfillPlan {
  const plan: BackfillPlan = { change: [], outranked: 0, wrongType: 0, unchanged: 0, protectedManual: 0, categorized: 0 };
  for (const r of rows) {
    const claim = claimingPattern(r.description ?? "", opts.patterns, opts.rules);
    if (!claim) continue; // the database pre-filter is looser than the exact match
    if (claim === "outranked") plan.outranked++;
    else if (!categoryFits(opts.category, r.direction)) plan.wrongType++;
    else if (r.categoryId === opts.category.id) plan.unchanged++;
    else if (r.uncategorized) plan.change.push({ id: r.id, pattern: claim.pattern });
    else if (opts.scope === "uncategorized") plan.categorized++;
    else if (r.categorySource === "MANUAL" && !opts.overrideManual) plan.protectedManual++;
    else plan.change.push({ id: r.id, pattern: claim.pattern });
  }
  return plan;
}

/** Inclusive "YYYY-MM-DD" range → occurredAt bounds (end is exclusive, the day after). Null on a bad date. */
export function dateBounds(from: unknown, to: unknown): { gte?: Date; lt?: Date } | null {
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + "T00:00:00Z")) ? new Date(v + "T00:00:00Z") : undefined);
  const out: { gte?: Date; lt?: Date } = {};
  if (from !== undefined && from !== null && from !== "") { const d = day(from); if (!d) return null; out.gte = d; }
  if (to !== undefined && to !== null && to !== "") { const d = day(to); if (!d) return null; out.lt = new Date(d.getTime() + 86_400_000); }
  if (out.gte && out.lt && out.gte >= out.lt) return null;
  return out;
}
