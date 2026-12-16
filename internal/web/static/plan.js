// Shopping-list logic: no DOM, so it can be tested under node
// (internal/web/jstest). The UI calls index() once and expand() on every change.

export const key = (s) => s.trim().toLowerCase();

// index builds lookups over /api/data.
export function index(view) {
  const recipes = new Map(view.recipes.map((r) => [r.id, r]));
  const items = new Map(view.items.map((it) => [it.key, it]));
  const crafts = new Map(view.crafts.map((c) => [c.id, c]));
  return { view, recipes, items, crafts };
}

export function canCraft(recipe, levels) {
  return (levels[recipe.craft] || 0) >= recipe.level;
}

export function anyLevelSet(levels) {
  return Object.values(levels).some((l) => l > 0);
}

// recipesFor lists the recipes that make an item, in wiki order.
export function recipesFor(idx, itemKey) {
  const it = idx.items.get(itemKey);
  return it ? it.makes.map((id) => idx.recipes.get(id)).filter(Boolean) : [];
}

function lowest(rs) {
  return rs.reduce((a, b) => (b.level < a.level ? b : a));
}

// defaultChoice picks how to get an item when the user hasn't said:
// the lowest-level recipe they can craft; failing that, buy it from another
// crafter if they have set any levels; with no levels set, the lowest-level
// recipe, so a new user still sees the whole tree.
export function defaultChoice(idx, itemKey, levels) {
  const rs = recipesFor(idx, itemKey);
  if (!rs.length) return "buy";
  const ok = rs.filter((r) => canCraft(r, levels));
  if (ok.length) return lowest(ok).id;
  if (anyLevelSet(levels)) return "buy";
  return lowest(rs).id;
}

// choiceFor is the user's stored choice for an item, if still valid, else the
// default. A target item is always crafted, never bought.
export function choiceFor(idx, itemKey, levels, choices, isTarget = false) {
  const rs = recipesFor(idx, itemKey);
  const c = choices[itemKey];
  let choice;
  if (c === "buy" && rs.length && !isTarget) choice = "buy";
  else if (c && rs.some((r) => r.id === c)) choice = c;
  else choice = defaultChoice(idx, itemKey, levels);
  if (choice === "buy" && isTarget && rs.length) {
    const ok = rs.filter((r) => canCraft(r, levels));
    choice = lowest(ok.length ? ok : rs).id;
  }
  return choice;
}

function add(map, k, n) {
  map.set(k, (map.get(k) || 0) + n);
}

// take moves up to want from pool[k] and returns how much it took.
function take(pool, k, want) {
  const n = Math.min(pool.get(k) || 0, want);
  if (n > 0) pool.set(k, pool.get(k) - n);
  return n;
}

// expand works out a plan: targets is [{key, qty}] of items to craft, each
// with an optional recipe id that overrides the choice for that target only.
//
// Each node first uses spare output of earlier batches in the plan (making 3
// when 2 are needed leaves 1), then the user's stock, both shared across the
// whole plan in tree order. Targets themselves don't come out of either: the
// user wants to make them. An item that turns up inside its own tree is
// bought, so a cycle can't recurse forever.
export function expand(idx, targets, { levels = {}, stock = {}, choices = {} } = {}) {
  const stockPool = new Map(Object.entries(stock).filter(([, n]) => n > 0));
  const spare = new Map(); // item key -> spare made and not yet used
  const buy = new Map(); // item key -> qty to buy or gather
  const crafts = new Map(); // recipe id -> number of crafts
  const usedStock = new Map(); // item key -> qty taken from the user's stock
  let fee = 0;
  let time = 0;

  function visit(itemKey, need, path, isTarget, recipeID) {
    const item = idx.items.get(itemKey);
    const node = {
      key: itemKey,
      name: item ? item.name : itemKey,
      need,
      fromSpare: 0,
      fromStock: 0,
      short: need,
      choice: "buy",
      options: recipesFor(idx, itemKey),
      recipe: null,
      crafts: 0,
      made: 0,
      spare: 0,
      locked: false,
      cycle: false,
      target: isTarget,
      children: [],
    };
    if (!isTarget) {
      node.fromSpare = take(spare, itemKey, need);
      node.fromStock = take(stockPool, itemKey, need - node.fromSpare);
      node.short = need - node.fromSpare - node.fromStock;
      if (node.fromStock) add(usedStock, itemKey, node.fromStock);
    }
    if (path.has(itemKey)) {
      node.cycle = true;
    } else if (recipeID && node.options.some((r) => r.id === recipeID)) {
      node.choice = recipeID;
    } else if (node.options.length) {
      node.choice = choiceFor(idx, itemKey, levels, choices, isTarget);
    }
    if (node.choice === "buy") {
      if (node.short > 0) add(buy, itemKey, node.short);
      return node;
    }
    const r = idx.recipes.get(node.choice);
    node.recipe = r;
    node.locked = !canCraft(r, levels);
    if (node.short <= 0) return node;

    node.crafts = Math.ceil(node.short / r.yield);
    node.made = node.crafts * r.yield;
    node.spare = node.made - node.short;
    add(crafts, r.id, node.crafts);
    fee += r.fee * node.crafts;
    time += r.time * node.crafts;
    const sub = new Set(path).add(itemKey);
    node.children = r.inputs.map((inp) => visit(key(inp.item), inp.qty * node.crafts, sub, false));
    // The spare exists only once the batch is made: its own inputs can't use it.
    if (node.spare) add(spare, itemKey, node.spare);
    return node;
  }

  const roots = targets
    .filter((t) => t.qty > 0)
    .map((t) => visit(t.key, t.qty, new Set(), true, t.recipe));

  for (const [k, n] of spare) if (n <= 0) spare.delete(k);
  return { roots, buy, crafts, fee, time, spare, usedStock };
}

// ---------- XP ----------
// Crafting XP rules from the wiki (/craft-parts/, /supplyorders/), checked
// against the game:
//   - a piece gives full XP at your level, a third one level below, a tenth
//     two below, almost nothing further down;
//   - a commission adds a quarter of the pieces' XP, times (1 + waiting bonus
//     + distance bonus); distance adds 0% at 600 m rising to 15% at 3 km.
// XP per piece isn't published. Observed values fit XP ≈ k × √(goods per
// piece) with one k per craft (carpentry levels 1-3: k ≈ 4.7), so unseen
// recipes are estimated that way.

export function levelFactor(myLevel, recipeLevel) {
  const d = myLevel - recipeLevel;
  if (d <= 0) return 1;
  if (d === 1) return 1 / 3;
  if (d === 2) return 1 / 10;
  return 0.02;
}

export function distanceBonus(metres) {
  if (!(metres > 600)) return 0;
  return Math.min(0.15, ((metres - 600) / 2400) * 0.15);
}

export const COMMISSION_XP = 0.25;

// Commission pay (wiki /supplyorders/) has two parts:
//   - the pieces' cost as the game reckons it, whatever you actually paid:
//     bench fees, gathered goods at what a merchant pays for them, a part at
//     the cost of its cheapest recipe;
//   - time, at about 100 gr. an hour (bench, gathering at the game's own
//     pace, the ride there, at most 10 minutes), times the town's rate
//     (85–115%) and the board's bonus.
// The game's pace differs by good and isn't published, so payModel learns
// the time pay per good from the commissions you enter. Tested on 15
// carpentry boards, it came within 2.6 gr. a piece of every one: logs about 0.4 gr. of time each, hides about 3.5, honey about 3.7.
export const RIDE_PAY = 100 * 10 / 60; // a commission's ride, once
export const PRIOR_TIME_PER_GOOD = 0.5; // gr., before any board is seen
export const PRIOR_TIME_PER_PIECE = 0.5; // gr.: the bench
const RIDGE = 4; // how hard the fit leans on the priors

export function goodsOf(r) {
  return r.inputs.reduce((s, i) => s + i.qty, 0);
}

const shape = (r) => Math.sqrt(Math.max(goodsOf(r), 1));

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// xpModel turns XP observations ({recipeId: {xp, atLevel}}) into estimates.
// Each observation is scaled back to the recipe's own level; one seen too far
// below the player's level (under a tenth) is too rough to use.
export function xpModel(idx, observations) {
  const seen = new Map();
  const byCraft = new Map();
  const all = [];
  for (const [id, o] of Object.entries(observations || {})) {
    const r = idx.recipes.get(id);
    if (!r || !(o.xp > 0) || o.atLevel < r.level) continue;
    const f = levelFactor(o.atLevel, r.level);
    if (f < 0.1) continue;
    const own = o.xp / f;
    seen.set(id, own);
    const k = own / shape(r);
    if (!byCraft.has(r.craft)) byCraft.set(r.craft, []);
    byCraft.get(r.craft).push(k);
    all.push(k);
  }
  const kCraft = new Map([...byCraft].map(([c, ks]) => [c, median(ks)]));
  const kAll = all.length ? median(all) : null;

  // own estimates a recipe's XP per craft at its own level. basis says how
  // sure: "seen", "craft" (fitted on this craft), "other crafts", or null.
  const own = (r) => {
    if (seen.has(r.id)) return { xp: seen.get(r.id), basis: "seen" };
    if (kCraft.has(r.craft)) return { xp: kCraft.get(r.craft) * shape(r), basis: "craft" };
    if (kAll != null) return { xp: kAll * shape(r), basis: "other crafts" };
    return { xp: null, basis: null };
  };
  return {
    own,
    // at is the XP per craft for a player at myLevel (0: not taken, read as
    // the recipe's own level).
    at(r, myLevel) {
      const e = own(r);
      return e.xp == null ? e : { ...e, xp: e.xp * levelFactor(myLevel || r.level, r.level) };
    },
    k: (craft) => kCraft.get(craft) ?? kAll,
  };
}

// xpFromBoard works back from a commission's XP to the XP of one piece at the
// player's level: boardXP = qty × piece × 1/4 × (1 + bonus).
export function xpFromBoard(boardXP, qty, bonus = 0) {
  return boardXP / (qty * COMMISSION_XP * (1 + bonus));
}

// boardObservations turns the commission log ([{recipe, qty, boardXP, bonus,
// atLevel, date}]) into XP readings, the latest per recipe, and lays the
// readings from xp.json over them: a craft-window ("bench") reading always
// wins, a saved board reading only if it's newer. Readings are XP per craft,
// as the craft window shows it, so a board's XP per piece is multiplied by
// the recipe's yield (given idx).
export function boardObservations(entries, readings = {}, idx = null) {
  const out = {};
  for (const e of entries || []) {
    if (!(e.boardXP > 0 && e.qty > 0 && e.atLevel > 0)) continue;
    const prev = out[e.recipe];
    if (prev && prev.date > (e.date || "")) continue;
    const y = idx?.recipes.get(e.recipe)?.yield || 1;
    out[e.recipe] = { xp: xpFromBoard(e.boardXP, e.qty, e.bonus || 0) * y, atLevel: e.atLevel, source: "board", date: e.date || "" };
  }
  for (const [id, o] of Object.entries(readings)) {
    const b = out[id];
    if (!b || o.source === "bench" || (o.date || "") >= b.date) out[id] = o;
  }
  return out;
}

// gameCost is what one piece costs as the game reckons it for commission
// pay: bench fees, and the raw goods, with every crafted input taken through
// its cheapest recipe (parts first, then the lowest level), in fractions.
export function gameCost(idx, r, seen = new Set()) {
  const goods = new Map();
  let fee = r.fee || 0;
  for (const i of r.inputs) {
    const k = key(i.item);
    const rs = recipesFor(idx, k);
    if (!rs.length || seen.has(k)) { goods.set(k, (goods.get(k) || 0) + i.qty); continue; }
    const parts = rs.filter((x) => x.part);
    const sub = lowest(parts.length ? parts : rs);
    const c = gameCost(idx, sub, new Set([...seen, k])); // per piece of k
    fee += c.fee * i.qty;
    for (const [g, q] of c.goods) goods.set(g, (goods.get(g) || 0) + q * i.qty);
  }
  // One craft makes r.yield pieces.
  const y = r.yield || 1;
  for (const [g, q] of goods) goods.set(g, q / y);
  return { fee: fee / y, goods };
}

// solve finds x minimising |A x - y|² + ridge Σ (x_i - prior_i)².
function solve(A, y, prior, ridge) {
  const n = prior.length;
  const M = Array.from({ length: n }, (_, i) => {
    const row = Array.from({ length: n + 1 }, (_, j) => (j < n ? A.reduce((s, a) => s + a[i] * a[j], 0) : A.reduce((s, a, k) => s + a[i] * y[k], 0)));
    row[i] += ridge;
    row[n] += ridge * prior[i];
    return row;
  });
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = 0; k < n; k++) {
      if (k === i || !M[i][i]) continue;
      const f = M[k][i] / M[i][i];
      for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j];
    }
  }
  return M.map((row, i) => (row[i] ? row[n] / row[i] : prior[i]));
}

// payModel learns the time the game pays for, from the commissions entered
// ([{recipe, qty, pay, bonus}]): pay = qty × (fees + goods at the merchant's
// price) + (1 + bonus) × (qty × (perPiece + Σ goods × perGood) + RIDE_PAY).
// The merchant's price is the Sourcing tab's Vendor gr. Goods never seen on
// a board keep the prior. estimate(r, qty, bonus) gives {pay, cost, basis}:
// basis "fitted" when every good has been seen, else "rough".
export function payModel(idx, entries, sources = {}) {
  const price = (g) => sources[g]?.sell || 0;
  const rows = [];
  const goodsSeen = new Set();
  for (const e of entries || []) {
    const r = idx.recipes.get(e.recipe);
    if (!r || !(e.pay > 0) || !(e.qty > 0)) continue;
    const c = gameCost(idx, r);
    for (const g of c.goods.keys()) goodsSeen.add(g);
    rows.push({ e, c });
  }
  const goods = [...goodsSeen];
  const prior = [PRIOR_TIME_PER_PIECE, ...goods.map(() => PRIOR_TIME_PER_GOOD)];
  let x = prior;
  if (rows.length) {
    const A = rows.map(({ e, c }) => { const b = 1 + (e.bonus || 0); return [b, ...goods.map((g) => b * (c.goods.get(g) || 0))]; });
    const y = rows.map(({ e, c }) => e.pay / e.qty
      - c.fee - [...c.goods].reduce((s, [g, q]) => s + q * price(g), 0)
      - (1 + (e.bonus || 0)) * RIDE_PAY / e.qty);
    x = solve(A, y, prior, RIDGE);
  }
  const perPiece = x[0];
  const perGood = new Map(goods.map((g, i) => [g, x[i + 1]]));
  return {
    perPiece, perGood, boards: rows.length,
    estimate(r, qty, bonus = 0) {
      const c = gameCost(idx, r);
      let cost = c.fee;
      let time = perPiece;
      let known = true;
      for (const [g, q] of c.goods) {
        cost += q * price(g);
        if (perGood.has(g)) time += q * perGood.get(g);
        else { time += q * PRIOR_TIME_PER_GOOD; known = false; }
      }
      let pay = qty * cost + (1 + bonus) * (qty * time + RIDE_PAY);
      if (r.worth) pay = Math.min(pay, Math.max(2 * r.worth * qty, 1.25 * qty * cost));
      return { pay, cost: qty * cost, basis: known && rows.length ? "fitted" : "rough" };
    },
  };
}

// ---------- commissions ----------

// evaluate works out what making qty of a recipe costs and earns.
//   cand:    {recipe, qty, pay?, boardXP?, bonus?} - pay and boardXP as the
//            commission board shows them, bonus the board's waiting+distance
//            bonus as a fraction (0.22 for +2% and +20%)
//   sources: {itemKey: {mode: "gather"|"buy", rate, buy, sell,
//            market, buyBelow}}: how the player usually gets each input,
//            gathered units per hour, the local buy price, the vendor's and
//            the market's sell prices, and the quantity under which it's
//            bought even though it's usually gathered
// Gathered goods cost time, and what they'd have sold for (the better of
// the vendor and market prices); bought goods cost their buy price. A
// by-product (pine resin while woodcutting) is a good like any other, with
// its own gathering rate. XP counts only crafts in the recipe's own craft;
// parts from other crafts train those crafts instead.
// pay is a payModel; without one, pay is estimated from the priors alone.
// tradeOf(key) names the trade that gathers a good: goods of one trade come
// on the same trip (logs and pine resin while woodcutting), so that trade's
// time is the longest any of its goods needs, not their sum.
export function evaluate(idx, model, cand, { levels = {}, choices = {}, sources = {}, pay: payM = null, tradeOf = () => null } = {}) {
  const r = idx.recipes.get(cand.recipe);
  if (!r) return null;
  const k = key(r.item);
  const p = expand(idx, [{ key: k, qty: cand.qty }], { levels, choices: { ...choices, [k]: r.id } });

  const lines = [];
  const missing = [];
  let gatherH = 0;
  let spent = p.fee;
  let opp = 0;
  for (const [ik, n] of p.buy) {
    const s = sources[ik] || {};
    let mode = s.mode || "unset";
    // A small need is bought rather than worth a gathering run.
    const small = mode === "gather" && s.buyBelow > 0 && n < s.buyBelow && s.buy > 0;
    if (small) mode = "buy";
    const line = {
      key: ik, qty: n, mode, small, hours: 0, gr: 0, opp: 0,
      // The other way to get it, for comparison.
      alt: mode === "gather" && s.buy > 0 ? { mode: "buy", gr: s.buy * n }
        : mode === "buy" && s.rate > 0 ? { mode: "gather", hours: n / s.rate } : null,
    };
    if (line.mode === "gather") {
      if (s.rate > 0) line.hours = n / s.rate;
      else missing.push(ik);
      // Using what you gathered costs what it would have sold for: the
      // better of the vendor's price and the market's.
      line.opp = Math.max(s.sell || 0, s.market || 0) * n;
    } else if (line.mode === "buy") {
      if (s.buy > 0) line.gr = s.buy * n;
      else missing.push(ik);
    } else {
      missing.push(ik);
    }
    spent += line.gr;
    opp += line.opp;
    lines.push(line);
  }
  lines.sort((a, b) => b.hours - a.hours || b.gr - a.gr);
  // One trip per trade: the good needing the longest sets its time, and the
  // trade's other goods come along (line.along names that good).
  const longest = new Map();
  for (const l of lines) {
    if (!(l.hours > 0)) continue;
    l.trade = tradeOf(l.key) || null;
    const g = l.trade || "good:" + l.key;
    const top = longest.get(g);
    if (!top) longest.set(g, l);
    else l.along = top.key;
  }
  for (const l of longest.values()) gatherH += l.hours;

  const myLevel = levels[r.craft] || 0;
  let benchXP = 0;
  let pieceXP = 0;
  const bases = new Set();
  for (const [id, n] of p.crafts) {
    const cr = idx.recipes.get(id);
    if (cr.craft !== r.craft) continue;
    const e = model.at(cr, myLevel);
    bases.add(e.basis);
    if (e.xp == null) continue;
    benchXP += e.xp * n;
    if (id === r.id) pieceXP = e.xp * n;
  }
  const xpKnown = !bases.has(null);
  const bonusXP = cand.boardXP > 0 ? cand.boardXP : pieceXP * COMMISSION_XP * (1 + (cand.bonus || 0));
  const totalXP = benchXP + bonusXP;
  const basis = bases.has(null) ? null : bases.has("other crafts") ? "other crafts" : bases.has("craft") ? "craft" : "seen";

  const benchH = p.time / 3600;
  const hours = gatherH + benchH;
  // Goods the player has to go and gather: everything not bought.
  const gathered = lines.filter((l) => l.mode === "gather" || l.mode === "unset").reduce((s, l) => s + l.qty, 0);

  // Without the board's figure, estimate the pay the game would offer.
  const est = (payM || payModel(idx, [], sources)).estimate(r, cand.qty, cand.bonus || 0);
  const payGiven = cand.pay > 0;
  const pay = payGiven ? cand.pay : est.pay;
  const net = pay - spent - opp;

  // Selling the pieces instead, at the prices recorded for the item itself:
  // to players at the market (uncertain demand) or to a vendor.
  const own = sources[k] || {};
  const sale = (each) => (each > 0 ? { each, gross: each * cand.qty, net: each * cand.qty - spent - opp, perPiece: each - (spent + opp) / cand.qty } : null);
  const sell = { market: sale(own.market), vendor: sale(own.sell) };
  return {
    recipe: r, qty: cand.qty, plan: p, lines, missing,
    gatherH, benchH, hours, gathered, spent, opp,
    pieceXP, benchXP, bonusXP, totalXP, xpKnown, basis,
    boardXPGiven: cand.boardXP > 0,
    pay, payGiven, payBasis: payGiven ? "given" : est.basis, net, netPerPiece: net / cand.qty, sell,
    xpPerGood: gathered > 0 ? totalXP / gathered : Infinity,
    xpPerGatherHour: gatherH > 0 ? totalXP / gatherH : Infinity,
    xpPer100gr: spent > 0 ? (totalXP / spent) * 100 : Infinity,
    netPerHour: hours > 0 ? net / hours : Infinity,
  };
}

// ---------- quotes ----------
// A quote for a player-to-player commission: the pieces, their bill of
// materials, and two prices:
//   - supplied: the customer brings the materials; bench fees plus margin;
//   - sourced: we bring them too; materials plus bench fees plus margin.
// basis says how materials are valued: "market", their Market gr. (the
// average sale), or "buy", their Buy gr. (the best listing to buy from). The
// margin is a share of the whole job's value (materials + fees), the same
// groschen in both prices: the work is the same whoever brings the goods.
// market is what the pieces fetch at the market, for reference.
// Guard: a quote is ready only when every ware has a
// market price and every material the price its basis uses. missing lists
// the gaps, wares first: {key, field ("market" | "buy"), ware}.

export const QUOTE_BASES = ["market", "buy"];

export function quote(idx, cands, { levels = {}, choices = {}, sources = {}, margin = 0, basis = "market" } = {}) {
  const field = basis === "buy" ? "buy" : "market";
  const items = new Map(); // item key -> {key, name, qty}, for the letter
  const byRecipe = new Map(); // recipe id -> qty
  for (const c of cands) {
    const r = idx.recipes.get(c.recipe);
    if (!r || !(c.qty > 0)) continue;
    const k = key(r.item);
    const it = items.get(k) || { key: k, name: idx.items.get(k)?.name ?? r.item, qty: 0 };
    it.qty += c.qty;
    items.set(k, it);
    byRecipe.set(r.id, (byRecipe.get(r.id) || 0) + c.qty);
  }
  // One plan for the whole quote, so wares sharing a part share its
  // batches; each target keeps its own recipe, so two recipes for one item
  // (say a hunting sword and its recipe 2) each keep their own inputs.
  const p = expand(idx, [...byRecipe].map(([id, qty]) => ({ key: key(idx.recipes.get(id).item), qty, recipe: id })), { levels, choices });
  const bom = [...p.buy].map(([k, n]) => {
    const each = sources[k]?.[field] > 0 ? sources[k][field] : 0;
    return { key: k, name: idx.items.get(k)?.name ?? k, qty: n, each, gr: each * n };
  }).sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  const materials = bom.reduce((s, b) => s + b.gr, 0);
  const bench = p.fee;
  const marginGr = ((materials + bench) * Math.max(0, margin)) / 100;
  const missing = [
    ...[...items.values()].filter((i) => !(sources[i.key]?.market > 0)).map((i) => ({ key: i.key, field: "market", ware: true })),
    ...bom.filter((b) => !b.each).map((b) => ({ key: b.key, field, ware: false })),
  ];
  const ready = items.size > 0 && !missing.length;
  return {
    items: [...items.values()], bom, basis: field, materials, bench, marginGr, missing, ready,
    supplied: Math.ceil(bench + marginGr),
    sourced: Math.ceil(materials + bench + marginGr),
    market: ready ? Math.round([...items.values()].reduce((s, i) => s + sources[i.key].market * i.qty, 0)) : null,
  };
}

// quoteLines is the quote as letter text, line by line. Each line has its
// kind (head, item, price, material, sign) for styling, and may have an
// aside (set in italics on the page). The text to copy into an in-game
// letter is quoteText. The materials are listed under the price where the
// customer brings them. Names are
// lowercased, as the wiki writes most goods, so wares and materials match.
export function quoteLines(q, signoff = "") {
  const L = (t, kind, aside = "") => ({ t, kind, aside });
  return [
    L("For the supply of:", "head"),
    ...q.items.map((i) => L(`${i.qty} ${i.name.toLowerCase()}`, "item")),
    L(`Price if you supply the materials: ${q.supplied} gr.`, "price"),
    ...q.bom.map((b) => L(`- ${b.qty} ${b.name.toLowerCase()}`, "material")),
    L(`Price if we supply the materials: ${q.sourced} gr.`, "price"),
    q.market != null ? L(`For reference, the market price: ~${q.market} gr.`, "price") : null,
    ...signoff.split("\n").map((t) => t.trimEnd()).filter(Boolean).map((t) => L(t, "sign")),
  ].filter(Boolean);
}

export const quoteText = (lines) => lines.map((l) => (l.aside ? `${l.t} ${l.aside}` : l.t)).join("\n");

// Ranking metrics for the Commissions view: higher is better; unknown sorts last.
export const METRICS = {
  // Needs no gathering rates: every good not bought counts as one.
  xpPerGood: { label: "XP per good gathered", get: (e) => (e.xpKnown ? e.xpPerGood : -Infinity) },
  xpPerGatherHour: { label: "XP per hour gathering", get: (e) => (e.xpKnown && !e.missing.length ? e.xpPerGatherHour : -Infinity) },
  xpPer100gr: { label: "XP per 100 gr. spent", get: (e) => (e.xpKnown && !e.missing.length ? e.xpPer100gr : -Infinity) },
  totalXP: { label: "Total XP", get: (e) => (e.xpKnown ? e.totalXP : -Infinity) },
  net: { label: "Net gr.", get: (e) => (e.missing.length ? -Infinity : e.net) },
  netPerHour: { label: "Net gr. per hour", get: (e) => (e.missing.length ? -Infinity : e.netPerHour) },
};

export function rank(evals, metric) {
  const get = METRICS[metric].get;
  // Compare, don't subtract: Infinity - Infinity is NaN.
  return [...evals].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    return x === y ? 0 : x > y ? -1 : 1;
  });
}

// ---------- gathering trips ----------

// Each good's rate an hour is learned from a trade's last TRIP_WINDOW done
// trips, the latest TRIP_RECENT counting TRIP_RECENT_WEIGHT times: weighted
// total gathered over weighted total time, so a short lucky trip counts for
// less than an hour's work. A good not gathered on a trip counts as 0 there.
export const TRIP_WINDOW = 10;
export const TRIP_RECENT = 3;
export const TRIP_RECENT_WEIGHT = 2;

// tripGroup is a trip's rate group: the trade, apart at a site with goods of
// its own ("woodcutter@charcoal", a charcoal wood), and apart when gathered
// without the trade (an amateur's yield is lower).
export const tripGroup = (t) => t.trade + (t.site ? "@" + t.site : "") + (t.amateur ? ":amateur" : "");

// tripRates: done trips in, per group out:
//   Map group -> {trips, hours, goods: Map key -> {rate, got, seen}}
// trips and hours (unweighted) are the window's; got is the total gathered
// in it, seen the trips it turned up on.
export function tripRates(trips) {
  const byGroup = new Map();
  for (const t of trips) {
    if (t.status !== "done" || !(t.seconds > 0)) continue;
    const g = tripGroup(t);
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push(t);
  }
  const out = new Map();
  for (const [g, list] of byGroup) {
    const recent = list.sort((a, b) => b.ended - a.ended).slice(0, TRIP_WINDOW);
    const w = (i) => (i < TRIP_RECENT ? TRIP_RECENT_WEIGHT : 1);
    const wHours = recent.reduce((s, t, i) => s + w(i) * t.seconds / 3600, 0);
    const goods = new Map();
    recent.forEach((t, i) => {
      for (const [k, n] of Object.entries(t.counts || {})) {
        const e = goods.get(k) || { wGot: 0, got: 0, seen: 0 };
        e.wGot += w(i) * n;
        e.got += n;
        if (n > 0) e.seen++;
        goods.set(k, e);
      }
    });
    out.set(g, {
      trips: recent.length,
      hours: recent.reduce((s, t) => s + t.seconds / 3600, 0),
      goods: new Map([...goods].map(([k, e]) => [k, { rate: e.wGot / wHours, got: e.got, seen: e.seen }])),
    });
  }
  return out;
}
