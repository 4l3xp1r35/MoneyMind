/**
 * Recurring budgets. A Budget row starts in its `month` and, unless it is one-off, keeps
 * applying to every later month until a later row for the same category replaces it.
 * A row with amount 0 is a "stop" marker: no budget from that month on.
 *
 * The limit covers one period of `intervalCount × intervalUnit`:
 *  - months / years → the spending window is that whole period, counted from the start month
 *    (e.g. €240 every 1 year from March: March–February);
 *  - days / weeks   → converted to the amount for the viewed month.
 * Pure: shared by the API and tests.
 */

export const BUDGET_UNITS = ["DAY", "WEEK", "MONTH", "YEAR"] as const;
export type BudgetUnit = (typeof BUDGET_UNITS)[number];
export const MAX_INTERVAL = 99;

export interface BudgetRow {
  id: string;
  month: string; // YYYY-MM
  amount: number;
  intervalCount: number;
  intervalUnit: BudgetUnit;
  oneOff: boolean;
}

export const isBudgetUnit = (v: unknown): v is BudgetUnit => typeof v === "string" && (BUDGET_UNITS as readonly string[]).includes(v);

const toIndex = (m: string) => { const [y, mo] = m.split("-").map(Number); return y * 12 + (mo - 1); };
const fromIndex = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
export const addMonths = (m: string, n: number) => fromIndex(toIndex(m) + n);
export const daysInMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return new Date(y, mo, 0).getDate(); };

/** The row in force for `month` among one category's rows, or null (none, or stopped). */
export function resolveBudget<T extends BudgetRow>(rows: T[], month: string): T | null {
  const exact = rows.find((r) => r.month === month);
  const row = exact ?? rows
    .filter((r) => r.month < month && !r.oneOff)
    .sort((a, b) => (a.month < b.month ? 1 : -1))[0];
  return row && row.amount > 0 ? row : null;
}

export interface BudgetPeriod { from: string; to: string; limit: number }

/** Spending window (inclusive months) and the limit that applies to it when viewing `month`. */
export function budgetPeriod(row: BudgetRow, month: string): BudgetPeriod {
  if (row.oneOff) return { from: month, to: month, limit: row.amount };
  const count = Math.min(Math.max(1, Math.floor(row.intervalCount) || 1), MAX_INTERVAL);
  if (row.intervalUnit === "DAY" || row.intervalUnit === "WEEK") {
    const days = count * (row.intervalUnit === "WEEK" ? 7 : 1);
    return { from: month, to: month, limit: Math.round((row.amount * daysInMonth(month) / days) * 100) / 100 };
  }
  const span = count * (row.intervalUnit === "YEAR" ? 12 : 1);
  const k = Math.floor(Math.max(0, toIndex(month) - toIndex(row.month)) / span);
  const from = addMonths(row.month, k * span);
  return { from, to: addMonths(from, span - 1), limit: row.amount };
}
