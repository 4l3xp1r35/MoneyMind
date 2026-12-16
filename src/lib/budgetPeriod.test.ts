// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, budgetPeriod, resolveBudget, type BudgetRow } from "./budgetPeriod.ts";

const row = (month: string, amount: number, extra: Partial<BudgetRow> = {}): BudgetRow => ({
  id: month, month, amount, intervalCount: 1, intervalUnit: "MONTH", oneOff: false, ...extra,
});

test("resolveBudget: a recurring budget carries forward until replaced", () => {
  const rows = [row("2026-03", 20), row("2026-07", 25)];
  assert.equal(resolveBudget(rows, "2026-02"), null);
  assert.equal(resolveBudget(rows, "2026-03")?.amount, 20);
  assert.equal(resolveBudget(rows, "2026-06")?.amount, 20);
  assert.equal(resolveBudget(rows, "2027-01")?.amount, 25);
});

test("resolveBudget: one-off rows only count for their own month and don't break the chain", () => {
  const rows = [row("2026-03", 20), row("2026-05", 90, { oneOff: true })];
  assert.equal(resolveBudget(rows, "2026-05")?.amount, 90);
  assert.equal(resolveBudget(rows, "2026-06")?.amount, 20);
  assert.equal(resolveBudget([row("2026-03", 50, { oneOff: true })], "2026-04"), null);
});

test("resolveBudget: an amount-0 row stops the budget from that month on", () => {
  const rows = [row("2026-01", 20), row("2026-04", 0)];
  assert.equal(resolveBudget(rows, "2026-03")?.amount, 20);
  assert.equal(resolveBudget(rows, "2026-04"), null);
  assert.equal(resolveBudget(rows, "2026-09"), null);
});

test("budgetPeriod: monthly, multi-month and yearly windows from the start month", () => {
  assert.deepEqual(budgetPeriod(row("2026-03", 20), "2026-05"), { from: "2026-05", to: "2026-05", limit: 20 });
  assert.deepEqual(budgetPeriod(row("2026-03", 60, { intervalCount: 3 }), "2026-07"), { from: "2026-06", to: "2026-08", limit: 60 });
  assert.deepEqual(budgetPeriod(row("2026-03", 240, { intervalUnit: "YEAR" }), "2027-01"), { from: "2026-03", to: "2027-02", limit: 240 });
});

test("budgetPeriod: days and weeks become the month's amount; one-off is the month", () => {
  assert.equal(budgetPeriod(row("2026-01", 70, { intervalUnit: "WEEK" }), "2026-02").limit, 280); // 28 days
  assert.equal(budgetPeriod(row("2026-01", 2, { intervalUnit: "DAY", intervalCount: 2 }), "2026-01").limit, 31);
  assert.deepEqual(budgetPeriod(row("2026-01", 50, { oneOff: true, intervalUnit: "YEAR" }), "2026-01"), { from: "2026-01", to: "2026-01", limit: 50 });
});

test("addMonths crosses years", () => {
  assert.equal(addMonths("2026-11", 3), "2027-02");
  assert.equal(addMonths("2026-01", -1), "2025-12");
});
