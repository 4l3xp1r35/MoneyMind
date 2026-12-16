// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimingPattern, dateBounds, planBackfill, withPendingRules, type BackfillRow } from "./ruleBackfill.ts";

const row = (id: string, description: string, extra: Partial<BackfillRow> = {}): BackfillRow => ({
  id, description, direction: "EXPENSE", categoryId: "unknown", categorySource: "MANUAL", uncategorized: true, ...extra,
});
const groceries = { id: "groceries", direction: "EXPENSE" as const };

test("claimingPattern: matches with collapsed spaces and case, longest own pattern", () => {
  assert.deepEqual(claimingPattern("COMPRA  LIDL   LISBOA", ["lidl", "lidl lisboa"], []), { pattern: "lidl lisboa" });
  assert.equal(claimingPattern("CONTINENTE", ["lidl"], []), null);
});

test("claimingPattern: a longer pattern of another rule wins", () => {
  const rules = [{ pattern: "lidl gasolina", categoryId: "fuel" }];
  assert.equal(claimingPattern("LIDL GASOLINA 22", ["lidl"], rules), "outranked");
  assert.deepEqual(claimingPattern("LIDL LOJA 22", ["lidl"], rules), { pattern: "lidl" });
});

test("withPendingRules: the edited patterns replace the stored rule with the same text", () => {
  const merged = withPendingRules([{ pattern: "lidl", categoryId: "old" }, { pattern: "bolt", categoryId: "taxi" }], ["lidl"], "new");
  assert.deepEqual(merged.map((r) => [r.pattern, r.categoryId]), [["bolt", "taxi"], ["lidl", "new"]]);
});

test("planBackfill: uncategorized scope never touches categorized rows", () => {
  const rows = [
    row("a", "LIDL 1"),
    row("b", "LIDL 2", { uncategorized: false, categoryId: "food", categorySource: "RULE" }),
    row("c", "LIDL 3", { uncategorized: false, categoryId: "food" }),
  ];
  const plan = planBackfill(rows, { patterns: ["lidl"], category: groceries, rules: [], scope: "uncategorized", overrideManual: false });
  assert.deepEqual(plan.change.map((c) => c.id), ["a"]);
  assert.equal(plan.categorized, 2);
});

test("planBackfill: existing scope replaces rule categories but protects manual ones", () => {
  const rows = [
    row("a", "LIDL 1"),
    row("b", "LIDL 2", { uncategorized: false, categoryId: "food", categorySource: "RULE" }),
    row("c", "LIDL 3", { uncategorized: false, categoryId: "food", categorySource: "MANUAL" }),
    row("d", "LIDL 4", { uncategorized: false, categoryId: "groceries", categorySource: "RULE" }),
  ];
  const base = { patterns: ["lidl"], category: groceries, rules: [], scope: "existing" as const };
  const plan = planBackfill(rows, { ...base, overrideManual: false });
  assert.deepEqual(plan.change.map((c) => c.id), ["a", "b"]);
  assert.equal(plan.protectedManual, 1);
  assert.equal(plan.unchanged, 1);

  const forced = planBackfill(rows, { ...base, overrideManual: true });
  assert.deepEqual(forced.change.map((c) => c.id), ["a", "b", "c"]);
});

test("planBackfill: an expense category skips income rows; a both category takes them", () => {
  const rows = [row("a", "LIDL REFUND", { direction: "INCOME" })];
  assert.equal(planBackfill(rows, { patterns: ["lidl"], category: groceries, rules: [], scope: "existing", overrideManual: false }).wrongType, 1);
  assert.equal(planBackfill(rows, { patterns: ["lidl"], category: { id: "misc", direction: "BOTH" }, rules: [], scope: "existing", overrideManual: false }).change.length, 1);
});

test("dateBounds: inclusive days, rejects bad or inverted ranges", () => {
  assert.deepEqual(dateBounds("2026-01-01", "2026-01-31"), { gte: new Date("2026-01-01T00:00:00Z"), lt: new Date("2026-02-01T00:00:00Z") });
  assert.deepEqual(dateBounds(undefined, ""), {});
  assert.equal(dateBounds("2026-13-01", undefined), null);
  assert.equal(dateBounds("2026-02-01", "2026-01-01"), null);
});
