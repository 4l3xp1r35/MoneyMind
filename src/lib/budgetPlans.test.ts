// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { arcPath, escapeXml, parsePlanInput, planToSvg, planToText, wheelSlices, wrapText } from "./budgetPlans.ts";

const fmt = (n: number) => `€${n.toFixed(2)}`;
const labels = { total: "Total", noAmount: "—", madeWith: "MoneyMind" };

test("parsePlanInput: create needs a name; trims and drops empty notes", () => {
  assert.equal(parsePlanInput({}, { partial: false }).ok, false);
  assert.deepEqual(parsePlanInput({ name: "  Casa ", note: "  " }, { partial: false }), { ok: true, data: { name: "Casa", note: null } });
});

test("parsePlanInput: partial update only touches given fields", () => {
  assert.deepEqual(parsePlanInput({ note: "IMI em maio" }, { partial: true }), { ok: true, data: { note: "IMI em maio" } });
  assert.equal(parsePlanInput({ name: "" }, { partial: true }).ok, false);
});

test("parsePlanInput: validates items, amounts and colour", () => {
  const ok = parsePlanInput({ name: "Ginásio", items: [{ name: "Seguro", amount: "20" }, { name: "Mensalidade", amount: 35.555 }, { name: "Toalha" }] }, { partial: false });
  assert.ok(ok.ok);
  assert.deepEqual(ok.ok && ok.data.items, [
    { name: "Seguro", amount: 20, note: null },
    { name: "Mensalidade", amount: 35.56, note: null },
    { name: "Toalha", amount: null, note: null },
  ]);
  assert.equal(parsePlanInput({ name: "x", items: [{ name: "a", amount: -1 }] }, { partial: false }).ok, false);
  assert.equal(parsePlanInput({ name: "x", items: [{ name: "" }] }, { partial: false }).ok, false);
  assert.equal(parsePlanInput({ name: "x", items: "nope" }, { partial: false }).ok, false);
  assert.equal(parsePlanInput({ name: "x", items: Array.from({ length: 61 }, () => ({ name: "a" })) }, { partial: false }).ok, false);
  assert.equal(parsePlanInput({ name: "x", color: "red" }, { partial: false }).ok, false);
  assert.equal(parsePlanInput({ name: "a".repeat(81) }, { partial: false }).ok, false);
});

test("wheelSlices: by amount when all items have one, else equal; leaves the reserve free", () => {
  const byAmount = wheelSlices([{ name: "a", amount: 30 }, { name: "b", amount: 10 }], "#86b89d");
  assert.equal(byAmount.mode, "amount");
  assert.equal(byAmount.total, 40);
  assert.ok(Math.abs(byAmount.slices[0].end - Math.PI * 1.5) < 1e-9);

  const equal = wheelSlices([{ name: "a", amount: 30 }, { name: "b", amount: null }], "#86b89d", 0.1);
  assert.equal(equal.mode, "equal");
  assert.ok(Math.abs(equal.slices[1].end - Math.PI * 2 * 0.9) < 1e-9);
  assert.deepEqual(equal.slices.map((s) => s.faded), [false, true]);

  assert.equal(wheelSlices([], "#86b89d").mode, "empty");
});

test("arcPath: a full turn still renders (two halves)", () => {
  assert.equal(arcPath(0, 0, 10, 5, 0, Math.PI * 2).split("M").length - 1, 2);
});

test("export: escapes user text and wraps notes", () => {
  assert.equal(escapeXml(`<a & "b">`), "&lt;a &amp; &quot;b&quot;&gt;");
  const plan = { name: "Casa <3", note: "Objetivo: comprar casa até 2028", color: "#86b89d", items: [{ name: "IMI", amount: 300, note: null }, { name: "Seguro", amount: 200, note: "anual" }] };
  const svg = planToSvg(plan, fmt, labels);
  assert.ok(svg.startsWith("<svg") && svg.includes("Casa &lt;3") && !svg.includes("Casa <3"));
  assert.ok(svg.includes("€500.00"));
  const text = planToText(plan, fmt, labels);
  assert.ok(text.includes("• Seguro — €200.00 (anual)") && text.endsWith("Total: €500.00"));
  assert.deepEqual(wrapText("um dois tres quatro", 9, 5), ["um dois", "tres", "quatro"]);
  assert.equal(wrapText("a\nb\nc", 10, 2)[1].endsWith("…"), true);
});
