// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { isRemovalAction, planBudgetMerge, removalBlocker, scopeAfterMerge, type CategoryImpact } from "./categoryRemoval.ts";

const impact = (over: Partial<CategoryImpact> = {}): CategoryImpact =>
  ({ transactions: 0, income: 0, expense: 0, budgets: 0, rules: 0, recurring: 0, ...over });
const src = { id: "a", isTransfer: false, isUncategorized: false, archived: false };
const tgt = { id: "b", isTransfer: false, archived: false };

test("scopeAfterMerge: widens only when the target can't take every row", () => {
  assert.equal(scopeAfterMerge("EXPENSE", { income: 0, expense: 300 }), "EXPENSE");
  assert.equal(scopeAfterMerge("EXPENSE", { income: 2, expense: 300 }), "BOTH");
  assert.equal(scopeAfterMerge("INCOME", { income: 5, expense: 0 }), "INCOME");
  assert.equal(scopeAfterMerge("INCOME", { income: 5, expense: 1 }), "BOTH");
  assert.equal(scopeAfterMerge("BOTH", { income: 1, expense: 1 }), "BOTH");
});

test("planBudgetMerge: moves lone months and adds limits for shared months", () => {
  const p = planBudgetMerge(
    [{ id: "s1", month: "2026-11", amount: 100 }, { id: "s2", month: "2026-12", amount: 50.5 }],
    [{ id: "t2", month: "2026-12", amount: 200.25 }, { id: "t3", month: "2027-01", amount: 10 }],
  );
  assert.deepEqual(p.move, ["s1"]);
  assert.deepEqual(p.add, [{ id: "t2", amount: 250.75 }]);
  assert.deepEqual(p.drop, ["s2"]);
});

test("planBudgetMerge: nothing to do without source budgets", () => {
  assert.deepEqual(planBudgetMerge([], [{ id: "t", month: "2026-12", amount: 1 }]), { move: [], add: [], drop: [] });
});

test("removalBlocker: plain delete only when no transaction uses it", () => {
  assert.equal(removalBlocker("delete", src, impact()), null);
  assert.ok(removalBlocker("delete", src, impact({ transactions: 300, expense: 300 })));
});

test("removalBlocker: merge needs a different, usable target", () => {
  assert.ok(removalBlocker("merge", src, impact(), null));
  assert.ok(removalBlocker("merge", src, impact(), { ...tgt, id: "a" }));
  assert.ok(removalBlocker("merge", src, impact(), { ...tgt, isTransfer: true }));
  assert.ok(removalBlocker("merge", src, impact(), { ...tgt, archived: true }));
  assert.equal(removalBlocker("merge", src, impact(), tgt), null);
});

test("removalBlocker: protects the Transfer and Unknown categories", () => {
  for (const a of ["merge", "uncategorize", "archive", "delete"] as const)
    assert.ok(removalBlocker(a, { ...src, isTransfer: true }, impact(), tgt));
  assert.ok(removalBlocker("uncategorize", { ...src, isUncategorized: true }, impact()));
  assert.equal(removalBlocker("merge", { ...src, isUncategorized: true }, impact(), tgt), null);
  assert.ok(removalBlocker("archive", { ...src, archived: true }, impact()));
});

test("isRemovalAction", () => {
  assert.ok(isRemovalAction("merge"));
  assert.ok(!isRemovalAction("restore"));
  assert.ok(!isRemovalAction(1));
});
