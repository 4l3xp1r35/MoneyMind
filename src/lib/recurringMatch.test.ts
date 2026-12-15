// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TOLERANCE, dayWindow, descriptionSimilarity, parseTolerance, reconcile, scoreMatch,
  type ActualTx, type ExpectedTx,
} from "./recurringMatch.ts";

const expected = (over: Partial<ExpectedTx> = {}): ExpectedTx => ({
  id: "exp1", date: "2026-12-14", amount: 250, direction: "INCOME",
  description: "Transferência João", walletId: "w1", recurrence: "MONTHLY", ...over,
});
const actual = (over: Partial<ActualTx> = {}): ActualTx => ({
  date: "2026-12-15", amount: 250, direction: "INCOME", description: "Transferência João", walletId: "w1", ...over,
});

test("spec example: predicted Monday 18:00, received Tuesday 10:32 → probable match", () => {
  const [r] = reconcile([actual()], [expected()]);
  assert.ok(r);
  assert.equal(r.expectedId, "exp1");
  assert.equal(r.status, "probable");
  assert.equal(r.dayDiff, 1);
});

test("bank wording differs from the prediction (TRF JOAO 0012345)", () => {
  assert.ok(descriptionSimilarity("TRF JOAO 0012345", "Transferência João") >= 0.9);
  const [r] = reconcile([actual({ description: "TRF JOAO 0012345" })], [expected()]);
  assert.equal(r?.status, "probable");
});

test("bank wording learned from earlier occurrences (history)", () => {
  const exp = expected({ description: "Renda", amount: 600, direction: "EXPENSE", history: ["DD SENHORIO IMOVEIS LDA 2211"] });
  const act = actual({ description: "DD SENHORIO IMOVEIS LDA 3344", amount: 600, direction: "EXPENSE" });
  const withHistory = scoreMatch(act, exp)!;
  const without = scoreMatch(act, { ...exp, history: [] })!;
  assert.ok(withHistory.score > without.score);
  assert.equal(reconcile([act], [exp])[0]?.status, "probable");
});

test("outside the day tolerance → no match", () => {
  assert.equal(scoreMatch(actual({ date: "2026-12-18" }), expected()), null); // 4 days > 3
  assert.ok(scoreMatch(actual({ date: "2026-12-18" }), expected(), parseTolerance({ days: 5 })));
});

test("weekly recurrence never reaches the next week's occurrence", () => {
  assert.equal(dayWindow(parseTolerance({ days: 10 }), "WEEKLY"), 3);
});

test("amount tolerance: max(abs, pct)", () => {
  assert.ok(scoreMatch(actual({ amount: 262 }), expected()));          // 12 ≤ 5% of 250 (12.5)
  assert.equal(scoreMatch(actual({ amount: 263 }), expected()), null); // 13 > 12.5
  assert.ok(scoreMatch(actual({ amount: 10.9 }), expected({ amount: 10 }))); // 0.9 ≤ 1 € absolute
});

test("other direction or another known account → no match; unknown account is allowed", () => {
  assert.equal(scoreMatch(actual({ direction: "EXPENSE" }), expected()), null);
  assert.equal(scoreMatch(actual({ walletId: "w2" }), expected()), null);
  assert.ok(scoreMatch(actual({ walletId: null }), expected()));
});

test("same amount and date but unrelated description → needs confirmation", () => {
  const [r] = reconcile([actual({ description: "NETFLIX.COM" })], [expected()]);
  assert.equal(r?.status, "ambiguous");
});

test("two identical received rows for one prediction → one match, flagged ambiguous; the other stays new", () => {
  const res = reconcile([actual(), actual()], [expected()]);
  assert.equal(res.filter(Boolean).length, 1);
  assert.equal(res[0]?.status, "ambiguous");
  assert.equal(res[1], null);
});

test("each row takes its closest prediction (no duplicates across occurrences)", () => {
  const res = reconcile(
    [actual({ date: "2026-12-02", description: "SPOTIFY" }), actual({ date: "2026-12-09", description: "SPOTIFY" })],
    [
      expected({ id: "a", date: "2026-12-01", description: "Spotify", recurrence: "WEEKLY" }),
      expected({ id: "b", date: "2026-12-08", description: "Spotify", recurrence: "WEEKLY" }),
    ],
  );
  assert.deepEqual(res.map((r) => r?.expectedId), ["a", "b"]);
  assert.ok(res.every((r) => r?.status === "probable"));
});

test("parseTolerance clamps and defaults", () => {
  assert.deepEqual(parseTolerance(null), DEFAULT_TOLERANCE);
  assert.equal(parseTolerance({ days: 99 }).days, 15);
  assert.equal(parseTolerance({ amountPct: -3 }).amountPct, 0);
  assert.equal(parseTolerance({ autoThreshold: 0.1 }).autoThreshold, 0.5);
});
