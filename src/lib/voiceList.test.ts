// Run with: pnpm test  (node --test, TypeScript stripped natively by Node ≥ 22.18)
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVoiceAdd, parseVoiceItems, parseVoiceList } from "./voiceList.ts";

const names = (s: string) => parseVoiceList(s)?.items.map((i) => i.name);

test("supermarket list, items said without pauses", () => {
  const l = parseVoiceList("cria uma lista de supermercado com agua arroz leite pao");
  assert.equal(l?.name, "Supermercado");
  assert.equal(l?.icon, "🛒");
  assert.deepEqual(names("cria uma lista de supermercado com agua arroz leite pao"), ["Agua", "Arroz", "Leite", "Pao"]);
});

test("items introduced by articles: 'vão ser o X o Y e o Z'", () => {
  const s = "cria uma lista de livros a comprar vao ser o the kingdom o supreme e o test";
  const l = parseVoiceList(s);
  assert.equal(l?.name, "Livros a comprar");
  assert.equal(l?.icon, "📚");
  assert.deepEqual(names(s), ["The kingdom", "Supreme", "Test"]);
});

test("commas and 'e' split items; multi-word items are kept", () => {
  assert.deepEqual(names("Criar lista de compras com papel higiénico, leite sem lactose e pão de forma"),
    ["Papel higiénico", "Leite sem lactose", "Pão de forma"]);
});

test("'e' before the last item, no commas", () => {
  assert.deepEqual(names("nova lista continente com água arroz leite e pão"), ["Água", "Arroz", "Leite", "Pão"]);
});

test("glue words keep 'pão de forma' together when said without pauses", () => {
  assert.deepEqual(parseVoiceItems("ovos pão de forma leite").map((i) => i.name), ["Ovos", "Pão de forma", "Leite"]);
});

test("quantities in digits and words", () => {
  assert.deepEqual(parseVoiceItems("2 leites, três pacotes de arroz, ovos x12"), [
    { name: "Leites", quantity: 2 }, { name: "Pacotes de arroz", quantity: 3 }, { name: "Ovos", quantity: 12 },
  ]);
  assert.deepEqual(parseVoiceItems("2 leite 3 pão"), [{ name: "Leite", quantity: 2 }, { name: "Pão", quantity: 3 }]);
});

test("English", () => {
  const l = parseVoiceList("create a list of presents with a bike, a book and a scarf");
  assert.equal(l?.name, "Presents");
  assert.equal(l?.icon, "🎁");
  assert.deepEqual(l?.items.map((i) => i.name), ["Bike", "Book", "Scarf"]);
});

test("colon separates name and items; duplicates dropped", () => {
  const l = parseVoiceList("lista de obras: tinta, pincéis, tinta");
  assert.equal(l?.name, "Obras");
  assert.equal(l?.icon, "🛠️");
  assert.deepEqual(l?.items.map((i) => i.name), ["Tinta", "Pincéis"]);
});

test("only a name", () => {
  assert.deepEqual(parseVoiceList("cria uma lista de prendas de natal"), { name: "Prendas de natal", icon: "🎁", items: [] });
  assert.equal(parseVoiceList("   "), null);
});

test("adding to an open list", () => {
  assert.deepEqual(parseVoiceAdd("adiciona 2 leites e pão"), [{ name: "Leites", quantity: 2 }, { name: "Pão", quantity: 1 }]);
  assert.deepEqual(parseVoiceAdd("mete também ovos manteiga").map((i) => i.name), ["Ovos", "Manteiga"]);
  assert.deepEqual(parseVoiceAdd("tomate, alface").map((i) => i.name), ["Tomate", "Alface"]);
});
