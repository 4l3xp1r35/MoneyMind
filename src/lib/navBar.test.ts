import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_NAV, cleanNav, moveSlot, parseNav, replaceSlot, serializeNav } from "./navBar.ts";

const known = ["overview", "accounts", "transactions", "budget", "vehicles"];

test("parseNav: nothing saved gives the defaults", () => {
  assert.deepEqual(parseNav(undefined, known), [...DEFAULT_NAV]);
  assert.deepEqual(parseNav("", known), [...DEFAULT_NAV]);
});

test("parseNav: keeps a saved order", () => {
  const ids = ["vehicles", "overview", "accounts"];
  assert.deepEqual(parseNav(serializeNav(ids), known), ids);
});

test("cleanNav: drops unknown and repeated modules, always three", () => {
  assert.deepEqual(cleanNav(["vehicles", "vehicles", "gone"], known), ["vehicles", "overview", "transactions"]);
  assert.equal(cleanNav(["a", "b", "c", "d"], known).length, 3);
  assert.deepEqual(cleanNav(["accounts", "vehicles", "budget", "overview"], known), ["accounts", "vehicles", "budget"]);
});

test("replaceSlot: replaces, or swaps when already in the bar", () => {
  assert.deepEqual(replaceSlot(["overview", "transactions", "budget"], 1, "vehicles"), ["overview", "vehicles", "budget"]);
  assert.deepEqual(replaceSlot(["overview", "transactions", "budget"], 0, "budget"), ["budget", "transactions", "overview"]);
  assert.deepEqual(replaceSlot(["overview", "transactions", "budget"], 0, "overview"), ["overview", "transactions", "budget"]);
});

test("moveSlot: reorders", () => {
  assert.deepEqual(moveSlot(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveSlot(["a", "b", "c"], 2, 1), ["a", "c", "b"]);
});
