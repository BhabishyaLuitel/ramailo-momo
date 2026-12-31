// Checks how dishes are arranged for guests: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { MENU } from "../src/menu.js";
import { DOORS, makeCards, search, suggest } from "../public/cards.js";

const items = MENU.map((m, i) => ({ ...m, id: i + 1, available: 1 })), cards = makeCards(items);
const first = (q) => search(cards, q)[0]?.item.name;

test("every dish is on exactly one card, behind one of the six pictures", () => {
  assert.equal(DOORS.length, 6);
  assert.deepEqual(cards.flatMap((c) => c.items.map((i) => i.id)).sort((a, b) => a - b), items.map((i) => i.id));
  for (const c of cards) {
    assert.ok(DOORS.some((d) => d.id === c.door), c.name);
    assert.ok(c.order < 1000 && c.items.every((i) => !i.of.own), c.name + " has a dish nobody planned for");
    assert.equal(new Set(c.items.map((i) => i.a + "|" + i.b)).size, c.items.length, c.name + " has two dishes on one button");
  }
  for (const d of DOORS) assert.ok(cards.filter((c) => c.door === d.id).length <= 6, d.name + " needs scrolling");
});
test("a new dish the owner adds still shows up", () => {
  const [c] = makeCards([{ id: 1, name: "Paneer Dream", category: "Pizza", price: 1, kind: "v", available: 1 }]);
  assert.equal(c.door, "pizza"); assert.equal(c.name, "Paneer Dream");
});
test("search forgives spelling", () => {
  assert.equal(first("buff jol momo"), "Buff Tatto Jhol Momo");
  assert.equal(first("chicken tufa"), "Chicken Thukpa");
  assert.match(first("tupa"), /Thukpa/); assert.match(first("chowmin"), /Chowmein/); assert.match(first("cofee"), /Coffee/);
  assert.equal(first("extreme"), "Xtreme"); assert.equal(first("cola"), "Coke");
  assert.equal(first("bicycle"), undefined);
});
test("help me choose keeps to what was asked", () => {
  const veg = suggest(cards, [], { temp: "hot", spicy: false, veg: true });
  assert.ok(veg.length >= 3 && veg.every((x) => x.item.kind === "v" && x.item.of.temp === "hot" && !x.item.of.spicy));
  assert.ok(suggest(cards, [], { temp: "cold" }).every((x) => x.item.of.temp === "cold" && !x.item.of.adult), "never suggests alcohol");
  const momo = items.find((i) => i.name === "Chicken Steam Momo");
  assert.equal(suggest(cards, [momo.id], { temp: "hot", spicy: false, veg: false })[0].item.id, momo.id, "popular first");
});
test("every card has a picture, and every photo has a credit", () => {
  const credits = readFileSync("public/credits.html", "utf8");
  const shown = readFileSync("public/food.js", "utf8");
  for (const { pic } of [...DOORS, ...cards, ...cards.flatMap((c) => c.items.map((i) => i.of))]) { assert.ok(existsSync(`public/food/${pic}.webp`), pic); assert.ok(credits.includes(`/${pic}.webp`), pic + " credit"); assert.ok(shown.includes(`"${pic}":`), pic + " in food.js"); }
});
