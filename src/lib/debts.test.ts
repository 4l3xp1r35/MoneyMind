// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { debtShare, parseDebtAmount } from "./debts.ts";

test("debtShare: null allocation means the full transaction", () => {
  assert.equal(debtShare(31.87, null), 31.87);
  assert.equal(debtShare(31.87, undefined), 31.87);
  assert.equal(debtShare(31.87, 30), 30);
});

test("parseDebtAmount: empty means the full amount", () => {
  for (const raw of [undefined, null, ""]) assert.deepEqual(parseDebtAmount(raw, 31.87), { ok: true, value: null });
});

test("parseDebtAmount: partial amount, comma decimals, rounded to cents", () => {
  assert.deepEqual(parseDebtAmount("30,00", 31.87), { ok: true, value: 30 });
  assert.deepEqual(parseDebtAmount(12.345, 31.87), { ok: true, value: 12.35 });
});

test("parseDebtAmount: the full amount is stored as null", () => {
  assert.deepEqual(parseDebtAmount("31,87", 31.87), { ok: true, value: null });
});

test("parseDebtAmount: never above the transaction, never zero or negative", () => {
  assert.equal(parseDebtAmount("31,88", 31.87).ok, false);
  assert.equal(parseDebtAmount(0, 31.87).ok, false);
  assert.equal(parseDebtAmount(-5, 31.87).ok, false);
  assert.equal(parseDebtAmount("abc", 31.87).ok, false);
});
