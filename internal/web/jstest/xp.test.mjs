// Run from the project root: node --test internal/web/jstest/
// Numbers are carpentry observations from the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  index, xpModel, levelFactor, distanceBonus, xpFromBoard, evaluate, rank,
  payModel, gameCost, boardObservations, RIDE_PAY, PRIOR_TIME_PER_GOOD, PRIOR_TIME_PER_PIECE,
} from "../static/plan.js";

const R = (id, craft, level, item, inputs, fee, time = 14) => ({
  id, craft, level, name: item, item, yield: 1, fee, time,
  inputs: inputs.map(([qty, it]) => ({ item: it, qty })),
});
const recipes = [
  R("carpentry/rustic-table", "carpentry", 3, "Rustic table", [[24, "logs"], [4, "pine resin"]], 9),
  R("carpentry/cowhide", "carpentry", 3, "Cowhide", [[5, "logs"], [3, "pine resin"], [3, "hides"]], 9),
  R("carpentry/rustic-lean-to", "carpentry", 3, "Rustic lean-to", [[26, "logs"], [10, "hides"]], 14),
  R("carpentry/clay-tankard", "carpentry", 2, "Clay tankard", [[3, "logs"], [1, "coal"]], 4, 12),
  R("carpentry/big-bed", "carpentry", 4, "Big bed", [[49, "logs"]], 20),
  R("smithing/sword", "smithing", 3, "Sword", [[4, "iron ore"]], 3),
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
const obs = {
  "carpentry/rustic-table": { xp: 25, atLevel: 3 },
  "carpentry/cowhide": { xp: 16, atLevel: 3 },
  "carpentry/rustic-lean-to": { xp: 28, atLevel: 3 },
  "carpentry/clay-tankard": { xp: 3.08, atLevel: 3 }, // a level-2 piece seen at level 3: a third
};
const near = (a, b, tol = 0.05) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} not within ${tol * 100}% of ${b}`);

test("level and distance factors", () => {
  assert.equal(levelFactor(3, 3), 1);
  near(levelFactor(3, 2), 1 / 3);
  near(levelFactor(3, 1), 0.1);
  assert.equal(levelFactor(5, 1), 0.02);
  assert.equal(distanceBonus(500), 0);
  near(distanceBonus(890), 0.018);
  assert.equal(distanceBonus(5000), 0.15);
});

test("board XP works back to the bench XP the game shows", () => {
  near(xpFromBoard(90.5, 12, 0.02 + 0.2), 25, 0.02); // Rustic table, craft window says 25
  near(xpFromBoard(53.1, 12, 0.13 + distanceBonus(770)), 16, 0.04); // Cowhide, says 16
  near(xpFromBoard(102.1, 12, 0.2 + distanceBonus(810)), 28, 0.01); // Lean-to, says 28
});

test("model: seen values, the craft's fit, and other crafts", () => {
  const m = xpModel(idx, obs);
  assert.deepEqual(m.own(recipes[0]), { xp: 25, basis: "seen" });
  near(m.own(recipes[3]).xp, 9.24); // 3.08 seen a level above: ×3
  const bed = m.own(recipes[4]);
  assert.equal(bed.basis, "craft");
  near(bed.xp, m.k("carpentry") * 7); // √49
  near(m.k("carpentry"), 4.7, 0.03);
  assert.equal(m.own(recipes[5]).basis, "other crafts");
  assert.deepEqual(xpModel(idx, {}).own(recipes[0]), { xp: null, basis: null });
  near(m.at(recipes[3], 3).xp, 3.08); // back down to what a level-3 player gets
});

test("a worked comparison: cowhide beats the lean-to when hides are the bottleneck", () => {
  const m = xpModel(idx, obs);
  const sources = {
    logs: { mode: "gather", rate: 110, sell: 1.5 },
    "pine resin": { mode: "gather", rate: 40 }, // drops while woodcutting
    hides: { mode: "buy", buy: 12 }, // not a hunter
  };
  const woodcutting = (k) => (["logs", "pine resin"].includes(k) ? "woodcutter" : null);
  const opts = { levels: { carpentry: 3 }, sources, tradeOf: woodcutting };
  const cow = evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 12, pay: 819.9, boardXP: 53.1 }, opts);
  const lean = evaluate(idx, m, { recipe: "carpentry/rustic-lean-to", qty: 12, pay: 1708.9, boardXP: 102.1 }, opts);
  // The lean-to gives more XP and pay in total...
  assert.ok(lean.totalXP > cow.totalXP && lean.pay > cow.pay);
  near(cow.totalXP, 12 * 16 + 53.1, 0.001);
  // ...but far less for the logs gathered and the groschen spent.
  assert.ok(cow.xpPerGatherHour > 1.5 * lean.xpPerGatherHour);
  assert.ok(cow.xpPer100gr > 1.5 * lean.xpPer100gr);
  assert.equal(cow.spent, 12 * 9 + 36 * 12); // fees + hides bought
  // One woodcutting trip gives both: the resin takes longer, and the logs
  // come along on it.
  near(cow.gatherH, 36 / 40);
  assert.equal(cow.lines[0].key, "pine resin"); // the biggest time cost first
  assert.equal(cow.lines[1].along, "pine resin");
  // Without knowing the trade, each good's time adds up.
  near(evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 12 }, { ...opts, tradeOf: undefined }).gatherH, 60 / 110 + 36 / 40);
  assert.deepEqual(rank([lean, cow], "xpPerGatherHour").map((e) => e.recipe.id), ["carpentry/cowhide", "carpentry/rustic-lean-to"]);
  // net = pay - spent - what the gathered logs would have sold for
  near(cow.net, 819.9 - cow.spent - 60 * 1.5, 0.001);
  assert.equal(cow.payGiven, true);
  // Per good gathered (logs and resin; hides bought): 245.1 / 96.
  assert.equal(cow.gathered, 96);
  near(cow.xpPerGood, (12 * 16 + 53.1) / 96, 0.001);
});

test("small needs are bought, and gathered goods cost the better sell price", () => {
  const m = xpModel(idx, obs);
  const sources = {
    logs: { mode: "gather", rate: 110, buy: 3, sell: 1.5, market: 2.5, buyBelow: 20 },
    "pine resin": { mode: "gather", rate: 60, buy: 2, buyBelow: 20 },
    hides: { mode: "buy", buy: 12, rate: 6 },
  };
  const e = evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 2 }, { levels: { carpentry: 3 }, sources });
  const line = (k) => e.lines.find((l) => l.key === k);
  // 10 logs and 6 resin: under 20, so bought, not gathered.
  assert.equal(line("logs").mode, "buy");
  assert.equal(line("logs").small, true);
  assert.equal(line("logs").gr, 30);
  assert.deepEqual(line("logs").alt, { mode: "gather", hours: 10 / 110 });
  assert.equal(line("pine resin").gr, 12);
  assert.equal(e.gathered, 0);
  assert.deepEqual(line("hides").alt, { mode: "gather", hours: 1 });
  // 60 logs: gathered, costing the market price (the higher one) in lost sales.
  const big = evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 12 }, { levels: { carpentry: 3 }, sources });
  const logs = big.lines.find((l) => l.key === "logs");
  assert.equal(logs.mode, "gather");
  assert.equal(logs.opp, 60 * 2.5);
  assert.deepEqual(logs.alt, { mode: "buy", gr: 180 });
});

test("selling the pieces at market or to a vendor, beside the commission", () => {
  const m = xpModel(idx, obs);
  const sources = {
    logs: { mode: "gather", rate: 110, sell: 1.5 },
    "pine resin": { mode: "gather", rate: 40 },
    hides: { mode: "buy", buy: 12 },
    cowhide: { mode: "buy", market: 85, sell: 30 },
  };
  const e = evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 12, pay: 819.9 }, { levels: { carpentry: 3 }, sources });
  const cost = 12 * 9 + 36 * 12 + 60 * 1.5; // fees, hides bought, logs' lost sales
  near(e.netPerPiece, (819.9 - cost) / 12, 0.001);
  assert.equal(e.sell.market.gross, 85 * 12);
  near(e.sell.market.net, 85 * 12 - cost, 0.001);
  near(e.sell.market.perPiece, 85 - cost / 12, 0.001);
  near(e.sell.vendor.net, 30 * 12 - cost, 0.001);
  const none = evaluate(idx, m, { recipe: "carpentry/rustic-table", qty: 1 }, { levels: { carpentry: 3 }, sources });
  assert.deepEqual(none.sell, { market: null, vendor: null });
});

test("XP per good gathered needs no sources: a worked sum", () => {
  const m = xpModel(idx, obs);
  const opts = { levels: { carpentry: 3 } };
  const cow = evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 1 }, opts);
  const lean = evaluate(idx, m, { recipe: "carpentry/rustic-lean-to", qty: 1 }, opts);
  near(cow.xpPerGood, 16 * 1.25 / 11, 0.001); // 5 logs + 3 resin + 3 hides
  near(lean.xpPerGood, 28 * 1.25 / 36, 0.001);
  assert.deepEqual(rank([lean, cow], "xpPerGood").map((e) => e.recipe.id), ["carpentry/cowhide", "carpentry/rustic-lean-to"]);
});

// Two commission boards seen in game (carpentry 3, ×12) and vendor prices.
const sells = { logs: { sell: 1 }, "pine resin": { sell: 5 }, hides: { sell: 3 } };
const boards = [
  { id: "a", recipe: "carpentry/rustic-table", qty: 12, pay: 906, boardXP: 90, bonus: 0.2, atLevel: 3, date: "2026-12-12" },
  { id: "b", recipe: "carpentry/cowhide", qty: 12, pay: 752, boardXP: 56, bonus: 0.2, atLevel: 3, date: "2026-12-12" },
];

test("pay: the game's cost at the merchant's price, plus time learned from boards", () => {
  // Before any board: priors only. Rustic table: fees 9 + 24 logs × 1 + 4 resin × 5 = 53 a piece.
  const prior = payModel(idx, [], sells);
  const p0 = prior.estimate(recipes[0], 12, 0.2);
  assert.equal(p0.cost, 12 * 53);
  assert.equal(p0.basis, "rough");
  near(p0.pay, 12 * 53 + 1.2 * (12 * (PRIOR_TIME_PER_PIECE + 28 * PRIOR_TIME_PER_GOOD) + RIDE_PAY), 1e-9);
  // From two boards (fewer than the unknowns, so the priors still pull) it
  // comes within 5% of them, and estimates the lean-to (logs and hides, both
  // seen) as fitted. With 15 boards it came within 2.6 gr. a piece.
  const pm = payModel(idx, boards, sells);
  assert.equal(pm.boards, 2);
  near(pm.estimate(recipes[0], 12, 0.2).pay, 906, 0.05);
  near(pm.estimate(recipes[1], 12, 0.2).pay, 752, 0.05);
  assert.equal(pm.estimate(recipes[2], 12, 0.2).basis, "fitted");
  // Hides cost the game far more time than logs.
  assert.ok(pm.perGood.get("hides") > pm.perGood.get("logs"));
  // evaluate uses it when the board's pay isn't given.
  const e = evaluate(idx, xpModel(idx, obs), { recipe: "carpentry/rustic-table", qty: 12, bonus: 0.2 }, { levels: { carpentry: 3 }, sources: sells, pay: pm });
  assert.equal(e.payGiven, false);
  assert.equal(e.payBasis, "fitted");
  near(e.pay, 906, 0.05);
});

test("a part is costed through its cheapest recipe, in fractions", () => {
  const rs = [
    R("carpentry/bench", "carpentry", 3, "Bench", [[10, "logs"], [5, "leather"]], 14),
    { ...R("tailoring/leather", "tailoring", 1, "leather", [[1, "hides"]], 0, 0), yield: 2, part: true },
  ];
  const its = [
    { key: "bench", makes: ["carpentry/bench"], usedIn: [], raw: false },
    { key: "leather", makes: ["tailoring/leather"], usedIn: ["carpentry/bench"], raw: false },
    { key: "logs", makes: [], usedIn: ["carpentry/bench"], raw: true },
    { key: "hides", makes: [], usedIn: ["tailoring/leather"], raw: true },
  ];
  const ix = index({ recipes: rs, items: its, crafts: [] });
  const c = gameCost(ix, rs[0]);
  assert.equal(c.fee, 14);
  assert.deepEqual([...c.goods], [["logs", 10], ["hides", 2.5]]);
  // A piece of a recipe that makes several is that share of one craft.
  assert.equal(gameCost(ix, rs[1]).fee, 0);
  assert.deepEqual([...gameCost(ix, rs[1]).goods], [["hides", 0.5]]);
  const wine = { ...R("brewing/wine", "brewing", 1, "wine", [[2, "grapes"]], 1), yield: 3 };
  const w = gameCost(index({ recipes: [wine], items: [], crafts: [] }), wine);
  near(w.fee, 1 / 3, 1e-9);
  near(w.goods.get("grapes"), 2 / 3, 1e-9);
});

test("board XP becomes a reading; a bench reading always wins", () => {
  const o = boardObservations(boards, {
    "carpentry/cowhide": { xp: 16, atLevel: 3, source: "bench", date: "2026-12-10" },
    "carpentry/rustic-table": { xp: 24, atLevel: 3, source: "board", date: "2026-12-10" },
  });
  near(o["carpentry/rustic-table"].xp, 90 / (12 * 0.25 * 1.2), 1e-9); // the newer board
  assert.equal(o["carpentry/rustic-table"].source, "board");
  assert.equal(o["carpentry/cowhide"].xp, 16); // the bench reading
  // The latest board per recipe counts.
  const later = boardObservations([...boards, { ...boards[0], id: "c", boardXP: 99, date: "2026-12-13" }]);
  near(later["carpentry/rustic-table"].xp, 99 / 3.6, 1e-9);
  // Readings are XP per craft: a board's XP per piece times the yield.
  const wine = { ...R("brewing/wine", "brewing", 1, "wine", [[2, "grapes"]], 1), yield: 3 };
  const wix = index({ recipes: [wine], items: [], crafts: [] });
  const w = boardObservations([{ recipe: "brewing/wine", qty: 12, boardXP: 30, bonus: 0, atLevel: 1, date: "d" }], {}, wix);
  near(w["brewing/wine"].xp, (30 / (12 * 0.25)) * 3, 1e-9);
});

test("missing sources and unknown XP are reported, and rank last", () => {
  const m = xpModel(idx, obs);
  const e = evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 1 }, { levels: { carpentry: 3 } });
  assert.deepEqual(e.missing.sort(), ["hides", "logs", "pine resin"]);
  const bonus = evaluate(idx, m, { recipe: "carpentry/cowhide", qty: 12, bonus: 0.2 }, { levels: { carpentry: 3 } });
  near(bonus.bonusXP, 12 * 16 * 0.25 * 1.2, 0.001); // estimated without the board's figure
  const noXP = evaluate(idx, xpModel(idx, {}), { recipe: "carpentry/cowhide", qty: 1 }, { sources: { logs: { mode: "buy", buy: 1 }, "pine resin": { mode: "buy", buy: 1 }, hides: { mode: "buy", buy: 1 } } });
  assert.equal(noXP.xpKnown, false);
  assert.deepEqual(rank([noXP, e, bonus], "totalXP").map((x) => x.qty), [12, 1, 1]);
});
