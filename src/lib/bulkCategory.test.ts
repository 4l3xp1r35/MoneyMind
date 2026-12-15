// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupRestore, planBulkCategory, type BulkRow } from "./bulkCategory.ts";

const row = (id: string, over: Partial<BulkRow> = {}): BulkRow =>
  ({ id, categoryId: "unknown", direction: "EXPENSE", isTransfer: false, ...over });

test("planBulkCategory: changes expenses and keeps their old category for undo", () => {
  const p = planBulkCategory([row("a"), row("b", { categoryId: "food" })], { id: "super", direction: "EXPENSE" });
  assert.deepEqual(p.change, ["a", "b"]);
  assert.deepEqual(p.previous, [{ id: "a", categoryId: "unknown" }, { id: "b", categoryId: "food" }]);
  assert.equal(p.unchanged + p.skippedDirection + p.skippedTransfers, 0);
});

test("planBulkCategory: skips transfers, wrong direction and rows already there", () => {
  const p = planBulkCategory(
    [row("t", { isTransfer: true }), row("i", { direction: "INCOME" }), row("s", { categoryId: "super" }), row("ok")],
    { id: "super", direction: "EXPENSE" },
  );
  assert.deepEqual(p.change, ["ok"]);
  assert.equal(p.skippedTransfers, 1);
  assert.equal(p.skippedDirection, 1);
  assert.equal(p.unchanged, 1);
});

test("planBulkCategory: a BOTH category takes income and expenses", () => {
  const p = planBulkCategory([row("i", { direction: "INCOME" }), row("e")], { id: "misc", direction: "BOTH" });
  assert.deepEqual(p.change, ["i", "e"]);
});

test("groupRestore: groups ids by their previous category", () => {
  const g = groupRestore([{ id: "a", categoryId: "x" }, { id: "b", categoryId: "y" }, { id: "c", categoryId: "x" }]);
  assert.deepEqual(g && Object.fromEntries(g), { x: ["a", "c"], y: ["b"] });
});

test("groupRestore: rejects malformed payloads", () => {
  for (const bad of [undefined, [], "x", [{ id: "a" }], [{ id: 1, categoryId: "x" }], [null]])
    assert.equal(groupRestore(bad), null);
});
