// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketName, planImportCategory } from "./importCategories.ts";
import type { CategoryScope } from "./categories.ts";

const owned = new Map<string, CategoryScope>([["groceries", "EXPENSE"], ["salary", "INCOME"], ["misc", "BOTH"]]);

test("planImportCategory: a row without a category is kept, for the bucket, with its own direction", () => {
  assert.deepEqual(planImportCategory({ direction: "EXPENSE" }, owned), { categoryId: null, direction: "EXPENSE" });
  assert.deepEqual(planImportCategory({ categoryId: "", direction: "INCOME" }, owned), { categoryId: null, direction: "INCOME" });
});

test("planImportCategory: an unknown or foreign category falls back to the bucket instead of dropping the row", () => {
  assert.deepEqual(planImportCategory({ categoryId: "someone-elses", direction: "INCOME" }, owned), { categoryId: null, direction: "INCOME" });
  assert.deepEqual(planImportCategory({ categoryId: 42, direction: "EXPENSE" }, owned), { categoryId: null, direction: "EXPENSE" });
});

test("planImportCategory: income/expense-only categories decide the direction; BOTH keeps the row's", () => {
  assert.deepEqual(planImportCategory({ categoryId: "groceries", direction: "INCOME" }, owned), { categoryId: "groceries", direction: "EXPENSE" });
  assert.deepEqual(planImportCategory({ categoryId: "salary", direction: "EXPENSE" }, owned), { categoryId: "salary", direction: "INCOME" });
  assert.deepEqual(planImportCategory({ categoryId: "misc", direction: "INCOME" }, owned), { categoryId: "misc", direction: "INCOME" });
});

test("planImportCategory: anything but INCOME is an expense", () => {
  assert.equal(planImportCategory({ direction: "weird" }, owned).direction, "EXPENSE");
});

test("bucketName: only known bucket names are accepted", () => {
  assert.equal(bucketName("Desconhecido"), "Desconhecido");
  assert.equal(bucketName(" Por categorizar "), "Por categorizar");
  assert.equal(bucketName("Groceries"), "Unknown");
  assert.equal(bucketName(undefined), "Unknown");
});
