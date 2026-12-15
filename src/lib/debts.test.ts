// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceAfterLink, debtShare, isLinkPurpose, nextRole, parseDebtAmount, roleForPurpose } from "./debts.ts";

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

// F03: the 30,00 € debt created by hand + the 31,87 € LIDL transaction
const handMade = { remaining: 30, initialAmount: 30 };

test("balanceAfterLink: proof only keeps the balance", () => {
  assert.equal(balanceAfterLink(handMade, [{ purpose: "EVIDENCE", amount: 31.87 }]), 30);
});

test("balanceAfterLink: replace swaps the starting amount for the transaction", () => {
  assert.equal(balanceAfterLink(handMade, [{ purpose: "REPLACE", amount: 31.87 }]), 31.87);
  // with payments already made, only the starting amount is replaced
  assert.equal(balanceAfterLink({ remaining: 20, initialAmount: 30 }, [{ purpose: "REPLACE", amount: 31.87 }]), 21.87);
  // several replacing transactions replace it once
  assert.equal(balanceAfterLink(handMade, [{ purpose: "REPLACE", amount: 20 }, { purpose: "REPLACE", amount: 15 }]), 35);
});

test("balanceAfterLink: add and pay down", () => {
  assert.equal(balanceAfterLink(handMade, [{ purpose: "INCREASE", amount: 31.87 }]), 61.87);
  assert.equal(balanceAfterLink(handMade, [{ purpose: "DECREASE", amount: 10 }]), 20);
});

test("link purposes and roles", () => {
  assert.equal(roleForPurpose("REPLACE"), "INCREASE");
  assert.equal(roleForPurpose("EVIDENCE"), "EVIDENCE");
  assert.ok(isLinkPurpose("REPLACE") && isLinkPurpose("EVIDENCE"));
  assert.ok(!isLinkPurpose(undefined) && !isLinkPurpose("SUM"));
  assert.equal(nextRole("DECREASE"), "INCREASE");
  assert.equal(nextRole("INCREASE"), "EVIDENCE");
  assert.equal(nextRole("EVIDENCE"), "DECREASE");
});
