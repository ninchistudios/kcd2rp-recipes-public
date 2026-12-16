// Run from the project root: node --test internal/web/jstest/
import { test } from "node:test";
import assert from "node:assert/strict";
import { index, expand, choiceFor, defaultChoice } from "../static/plan.js";

// A small world: a sword needs steel and leather; steel and leather are parts
// with yields; leather has two recipes; a cycle between "a" and "b".
const R = (id, craft, level, item, yld, inputs, fee = 1, time = 10) => ({
  id, craft, level, name: item, item, yield: yld, fee, time,
  inputs: inputs.map(([qty, it]) => ({ item: it, qty })),
});
const recipes = [
  R("smithing/sword", "smithing", 5, "Sword", 1, [[2, "steel"], [1, "leather"]], 3, 10),
  R("smithing/steel", "smithing", 2, "steel", 2, [[3, "iron ore"], [2, "coal"]], 0, 6),
  R("armouring/steel", "armouring", 2, "steel", 2, [[3, "iron ore"], [2, "coal"]], 0, 6),
  R("tailoring/leather-hides", "tailoring", 1, "leather", 2, [[1, "hides"]], 0, 6),
  R("tailoring/leather-wolf", "tailoring", 1, "leather", 3, [[1, "wolf pelts"]], 0, 6),
  R("x/a", "smithing", 1, "a", 1, [[1, "b"]]),
  R("x/b", "smithing", 1, "b", 1, [[1, "a"]]),
];
function itemsOf(rs) {
  const m = new Map();
  const get = (name) => {
    const k = name.toLowerCase();
    if (!m.has(k)) m.set(k, { key: k, name, makes: [], usedIn: [], raw: false });
    return m.get(k);
  };
  for (const r of rs) get(r.item).makes.push(r.id);
  for (const r of rs) for (const i of r.inputs) get(i.item).usedIn.push(r.id);
  for (const it of m.values()) it.raw = it.makes.length === 0;
  return [...m.values()];
}
const idx = index({ recipes, items: itemsOf(recipes), crafts: [] });
const obj = (m) => Object.fromEntries(m);

test("no levels set: crafts everything with the first lowest-level recipe", () => {
  const p = expand(idx, [{ key: "sword", qty: 3 }]);
  // 3 swords: 6 steel (3 crafts of 2), 3 leather (2 crafts of 2, 1 spare).
  assert.deepEqual(obj(p.crafts), { "smithing/sword": 3, "smithing/steel": 3, "tailoring/leather-hides": 2 });
  assert.deepEqual(obj(p.buy), { "iron ore": 9, coal: 6, hides: 2 });
  assert.deepEqual(obj(p.spare), { leather: 1 });
  assert.equal(p.fee, 9);
  assert.equal(p.time, 3 * 10 + 3 * 6 + 2 * 6);
  const [root] = p.roots;
  assert.equal(root.crafts, 3);
  assert.equal(root.locked, true); // no levels set: everything shown, nothing craftable
  assert.equal(root.children[0].made, 6);
});

test("stock is used first and shared across the plan", () => {
  const p = expand(idx, [{ key: "sword", qty: 2 }, { key: "steel", qty: 2 }], { stock: { steel: 5, coal: 100 } });
  // Sword tree takes 4 of the 5 steel; the steel target doesn't use stock.
  const steelNode = p.roots[0].children[0];
  assert.equal(steelNode.fromStock, 4);
  assert.equal(steelNode.crafts, 0);
  assert.equal(p.roots[1].fromStock, 0);
  assert.equal(p.roots[1].crafts, 1);
  assert.deepEqual(obj(p.usedStock), { steel: 4, coal: 2 });
  assert.equal(p.buy.get("coal"), undefined);
});

test("spare from one batch feeds a later node", () => {
  // Two separate sword targets of 1: the first makes 2 leather (1 spare), the second uses it.
  const p = expand(idx, [{ key: "sword", qty: 1 }, { key: "sword", qty: 1 }], { stock: { leather: 4 } });
  const leather2 = p.roots[1].children[1];
  // Spare is used before the user's stock, and isn't counted as stock.
  assert.equal(leather2.fromSpare, 0); // the first sword used stock, so nothing was made
  const q = expand(idx, [{ key: "sword", qty: 1 }, { key: "sword", qty: 1 }]);
  assert.equal(q.roots[1].children[1].fromSpare, 1);
  assert.equal(q.roots[1].children[1].fromStock, 0);
  assert.equal(q.crafts.get("tailoring/leather-hides"), 1);
  assert.equal(q.spare.size, 0);
  assert.equal(q.usedStock.size, 0);
  assert.equal(p.usedStock.get("leather"), 2);
});

test("levels: craft what you can, buy what you can't", () => {
  const levels = { smithing: 5 };
  assert.equal(defaultChoice(idx, "steel", levels), "smithing/steel");
  assert.equal(defaultChoice(idx, "leather", levels), "buy");
  const p = expand(idx, [{ key: "sword", qty: 1 }], { levels });
  assert.deepEqual(obj(p.buy), { "iron ore": 3, coal: 2, leather: 1 });
  assert.equal(p.roots[0].locked, false);
});

test("a target is crafted even when you can't, and shows as locked", () => {
  const p = expand(idx, [{ key: "sword", qty: 1 }], { levels: { tailoring: 3 } });
  assert.equal(p.roots[0].choice, "smithing/sword");
  assert.equal(p.roots[0].locked, true);
  assert.equal(choiceFor(idx, "sword", {}, { sword: "buy" }, true), "smithing/sword");
});

test("stored choices win: another recipe, or buy", () => {
  const p = expand(idx, [{ key: "sword", qty: 1 }], {
    choices: { leather: "tailoring/leather-wolf", steel: "buy" },
  });
  assert.deepEqual(obj(p.buy), { steel: 2, "wolf pelts": 1 });
  assert.deepEqual(obj(p.spare), { leather: 2 });
  // A stale choice (recipe gone) falls back to the default.
  assert.equal(choiceFor(idx, "leather", {}, { leather: "tailoring/nope" }), "tailoring/leather-hides");
});

test("a cycle is cut by buying the repeated item", () => {
  const p = expand(idx, [{ key: "a", qty: 1 }]);
  const b = p.roots[0].children[0];
  const a2 = b.children[0];
  assert.equal(a2.cycle, true);
  assert.deepEqual(obj(p.buy), { a: 1 });
});

test("a batch's spare can't feed its own inputs", () => {
  // Two "seed" from one: making one still needs a seed bought to start.
  const rs = [R("x/seed", "smithing", 1, "seed", 2, [[1, "seed"]])];
  const ix = index({ recipes: rs, items: itemsOf(rs), crafts: [] });
  const p = expand(ix, [{ key: "seed", qty: 1 }]);
  assert.deepEqual(obj(p.buy), { seed: 1 });
  assert.equal(p.roots[0].children[0].fromSpare, 0);
  assert.deepEqual(obj(p.spare), { seed: 1 });
});

test("unknown items and zero quantities", () => {
  const p = expand(idx, [{ key: "nothing", qty: 2 }, { key: "sword", qty: 0 }]);
  assert.equal(p.roots.length, 1);
  assert.deepEqual(obj(p.buy), { nothing: 2 });
});
