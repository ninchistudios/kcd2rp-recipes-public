// Run from the project root: node --test internal/web/jstest/
import { test } from "node:test";
import assert from "node:assert/strict";
import { index, quote, quoteLines, quoteText } from "../static/plan.js";

const R = (id, craft, level, item, inputs, fee, yld = 1) => ({
  id, craft, level, name: item, item, yield: yld, fee, time: 14,
  inputs: inputs.map(([qty, it]) => ({ item: it, qty })),
});
const recipes = [
  R("carpentry/rustic-table", "carpentry", 3, "Rustic table", [[24, "Logs"], [4, "Pine resin"]], 9),
  R("carpentry/cowhide", "carpentry", 3, "Cowhide", [[5, "Logs"], [3, "Pine resin"], [3, "Hides"]], 9),
  R("carpentry/plank", "carpentry", 1, "Plank", [[3, "Logs"]], 1, 2), // a part, two a craft
  R("carpentry/shelf", "carpentry", 2, "Shelf", [[3, "Plank"]], 4),
];
const items = (() => {
  const m = new Map();
  const get = (n) => { const k = n.toLowerCase(); if (!m.has(k)) m.set(k, { key: k, name: n, makes: [], usedIn: [], raw: false }); return m.get(k); };
  for (const r of recipes) get(r.item).makes.push(r.id);
  for (const r of recipes) for (const i of r.inputs) get(i.item).usedIn.push(r.id);
  for (const it of m.values()) it.raw = !it.makes.length;
  return [...m.values()];
})();
const idx = index({ recipes, items, crafts: [] });
const sources = {
  logs: { market: 6, buy: 4 },
  "pine resin": { market: 9, buy: 8 },
  hides: { market: 12, sell: 3 },
  "rustic table": { market: 120 },
  cowhide: { market: 85 },
};

test("quote: bill of materials, both prices and the market reference", () => {
  const q = quote(idx, [
    { recipe: "carpentry/rustic-table", qty: 2 },
    { recipe: "carpentry/cowhide", qty: 3 },
  ], { sources, margin: 20 });
  assert.equal(q.ready, true);
  assert.deepEqual(q.items.map((i) => [i.qty, i.name]), [[2, "Rustic table"], [3, "Cowhide"]]);
  // Materials at their market price, not the buy or vendor price.
  assert.deepEqual(q.bom.map((b) => [b.qty, b.name, b.each]), [[63, "Logs", 6], [17, "Pine resin", 9], [9, "Hides", 12]]);
  const materials = 63 * 6 + 17 * 9 + 9 * 12;
  const bench = 2 * 9 + 3 * 9; // 45
  assert.equal(q.materials, materials);
  assert.equal(q.bench, bench);
  assert.equal(q.marginGr, (materials + bench) * 0.2);
  assert.equal(q.supplied, Math.ceil(bench + (materials + bench) * 0.2));
  assert.equal(q.sourced, Math.ceil(materials + bench + (materials + bench) * 0.2));
  assert.equal(q.sourced - q.supplied, materials); // same margin either way
  assert.equal(q.market, 2 * 120 + 3 * 85);
  assert.deepEqual(q.missing, []);
});

test("quote: materials at best buy", () => {
  // A rustic table: 24 logs at 4, 4 resin at 8, fee 9.
  const q = quote(idx, [{ recipe: "carpentry/rustic-table", qty: 1 }], {
    sources: { logs: { market: 6, buy: 4 }, "pine resin": { market: 9, buy: 8 }, "rustic table": { market: 240 } }, margin: 0, basis: "buy",
  });
  assert.equal(q.ready, true);
  assert.equal(q.basis, "buy");
  assert.equal(q.materials, 24 * 4 + 4 * 8);
  assert.equal(q.sourced, 128 + 9);
  assert.equal(q.supplied, 9);
  assert.equal(q.market, 240); // the wares' reference stays at market
  // At market average, the same table is 189.
  assert.equal(quote(idx, [{ recipe: "carpentry/rustic-table", qty: 1 }], {
    sources: { logs: { market: 6, buy: 4 }, "pine resin": { market: 9, buy: 8 }, "rustic table": { market: 240 } },
  }).sourced, 189);
});

test("quote: the same ware twice is one line; parts are crafted, not bought", () => {
  const q = quote(idx, [
    { recipe: "carpentry/shelf", qty: 1 },
    { recipe: "carpentry/shelf", qty: 2 },
  ], { sources, margin: 0 });
  assert.deepEqual(q.items.map((i) => [i.qty, i.name]), [[3, "Shelf"]]);
  // 9 planks at two a craft: 5 crafts, 15 logs.
  assert.deepEqual(q.bom.map((b) => [b.qty, b.name]), [[15, "Logs"]]);
  assert.equal(q.bench, 3 * 4 + 5 * 1);
  // The shelf has no market price: not ready.
  assert.equal(q.ready, false);
  assert.equal(q.market, null);
  assert.deepEqual(q.missing, [{ key: "shelf", field: "market", ware: true }]);
});

test("quote: two recipes for one item each keep their own inputs", () => {
  const rs = [
    R("carpentry/stool", "carpentry", 1, "Stool", [[4, "Logs"]], 2),
    { ...R("carpentry/stool-2", "carpentry", 1, "Stool", [[2, "Hides"]], 5), name: "Stool (recipe 2)" },
  ];
  const its = [
    { key: "stool", name: "Stool", makes: ["carpentry/stool", "carpentry/stool-2"], usedIn: [], raw: false },
    { key: "logs", name: "Logs", makes: [], usedIn: ["carpentry/stool"], raw: true },
    { key: "hides", name: "Hides", makes: [], usedIn: ["carpentry/stool-2"], raw: true },
  ];
  const q = quote(index({ recipes: rs, items: its, crafts: [] }), [
    { recipe: "carpentry/stool", qty: 2 },
    { recipe: "carpentry/stool-2", qty: 3 },
  ], { sources: { logs: { market: 6 }, hides: { market: 12 }, stool: { market: 50 } } });
  assert.deepEqual(q.items.map((i) => [i.qty, i.name]), [[5, "Stool"]]);
  assert.deepEqual(q.bom.map((b) => [b.qty, b.name]), [[8, "Logs"], [6, "Hides"]]);
  assert.equal(q.bench, 2 * 2 + 3 * 5);
});

test("quote: wares sharing a part share its batches", () => {
  const rs = [
    R("carpentry/plank", "carpentry", 1, "Plank", [[3, "Logs"]], 1, 2),
    R("carpentry/box", "carpentry", 1, "Box", [[1, "Plank"]], 2),
    R("carpentry/stand", "carpentry", 1, "Stand", [[1, "Plank"]], 3),
  ];
  const its = [
    { key: "plank", name: "Plank", makes: ["carpentry/plank"], usedIn: ["carpentry/box", "carpentry/stand"], raw: false },
    { key: "box", name: "Box", makes: ["carpentry/box"], usedIn: [], raw: false },
    { key: "stand", name: "Stand", makes: ["carpentry/stand"], usedIn: [], raw: false },
    { key: "logs", name: "Logs", makes: [], usedIn: ["carpentry/plank"], raw: true },
  ];
  const q = quote(index({ recipes: rs, items: its, crafts: [] }), [
    { recipe: "carpentry/box", qty: 1 },
    { recipe: "carpentry/stand", qty: 1 },
  ], { sources: { logs: { market: 6 } } });
  // One plank batch (two planks) serves both: 3 logs, not 6.
  assert.deepEqual(q.bom.map((b) => [b.qty, b.name]), [[3, "Logs"]]);
  assert.equal(q.bench, 2 + 3 + 1);
});

test("quote guard: wares need a market price, materials their basis's price", () => {
  const sources = { logs: { market: 6 }, "pine resin": { buy: 8 }, hides: { sell: 3 } };
  const cowhide = [{ recipe: "carpentry/cowhide", qty: 1 }];
  // At market: buy and vendor prices don't count.
  const q = quote(idx, cowhide, { sources, margin: 10 });
  assert.equal(q.ready, false);
  // The ware first, then materials in bill order (most first, then by name).
  assert.deepEqual(q.missing.map((m) => [m.key, m.field]), [["cowhide", "market"], ["hides", "market"], ["pine resin", "market"]]);
  // At best buy: the materials need Buy gr. instead; the ware still needs its market price.
  const b = quote(idx, cowhide, { sources, basis: "buy" });
  assert.deepEqual(b.missing.map((m) => [m.key, m.field]), [["cowhide", "market"], ["logs", "buy"], ["hides", "buy"]]);
  const none = quote(idx, [], { sources });
  assert.equal(none.ready, false);
  assert.equal(none.items.length, 0);
  assert.equal(none.market, null);
});

test("quoteLines: the letter text", () => {
  const q = quote(idx, [{ recipe: "carpentry/rustic-table", qty: 12 }], { sources, margin: 20 });
  const lines = quoteLines(q, "With kind regards,\nA. Carpenter\n");
  assert.equal(quoteText(lines), [
    "For the supply of:",
    "12 rustic table",
    `Price if you supply the materials: ${q.supplied} gr.`,
    "- 288 logs",
    "- 48 pine resin",
    `Price if we supply the materials: ${q.sourced} gr.`,
    "For reference, the market price: ~1440 gr.",
    "With kind regards,",
    "A. Carpenter",
  ].join("\n"));
  assert.deepEqual(lines.map((l) => l.kind), ["head", "item", "price", "material", "material", "price", "price", "sign", "sign"]);
  // An aside is appended to its line in the text.
  assert.equal(quoteText([{ t: "a", kind: "price", aside: "(b)" }]), "a (b)");
  // No market line without a market price for every ware.
  const q2 = quote(idx, [{ recipe: "carpentry/shelf", qty: 1 }], { sources });
  assert.ok(!quoteLines(q2).some((l) => l.t.startsWith("For reference")));
});
