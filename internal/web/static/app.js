// The UI: hash-routed views over /api/data, with the player's levels, stock,
// plan and recipe choices in localStorage. Everything is built with h(), never
// innerHTML, so names from the wiki can't inject markup.
import {
  index, expand, recipesFor, canCraft, anyLevelSet, key,
  xpModel, evaluate, rank, METRICS, goodsOf, boardObservations, payModel,
  tripRates, tripGroup, TRIP_WINDOW, TRIP_RECENT, quote, quoteLines, quoteText, QUOTE_BASES,
} from "./plan.js";
import { marketOf, prices } from "./market.js";

const STORE = "kcd2rp-recipes:v1";
// Letter fonts for the quote: [id, label, CSS font-family, size]. All but
// Georgia are bundled in static/fonts (SIL Open Font Licence, licence files
// beside them) and declared in app.css, so the quote looks the same anywhere.
const QUOTE_FONTS = [
  ["georgia", "Georgia (plain)", `Georgia, "Times New Roman", serif`, "1.05rem"],
  ["fell", "IM Fell English (old print)", `"IM Fell English", Georgia, serif`, "1.15rem"],
  ["medieval", "MedievalSharp (scribe)", `"MedievalSharp", Georgia, serif`, "1.1rem"],
  ["uncial", "Uncial Antiqua (uncial)", `"Uncial Antiqua", Georgia, serif`, "1.05rem"],
  ["fraktur", "UnifrakturMaguntia (blackletter)", `"UnifrakturMaguntia", Georgia, serif`, "1.25rem"],
];

// Margins per material basis: a full margin on market-average materials (most
// customers), none on best-buy ones (friends and allies).
const DEFAULT_MARGIN = { market: 20, buy: 0 };
const DEFAULT_SIGNOFF = "With kind regards,\nYour name";

// The trades that count as professions. Services (courier, coachman, night
// watchman, barber-surgeon, thief, merchant) never count, so aren't listed.
const TRADES = [
  ["woodcutter", "Woodcutter"], ["miner", "Miner"], ["herbalist", "Herbalist"],
  ["fisher", "Fisher"], ["hunter", "Hunter"], ["farmer", "Farmer"],
];
// The trade that gathers each raw good, where the wiki makes it clear
// (/gathering/, /hunting/, /farming/, /craft-notes/), plus some seen in game
// but missing from the wiki's tables: owl feathers, amber, oak heartwood and
// ancient yew staves (woodcutting); jasper, meteoric iron, rock crystals,
// tincal and pure silver nuggets (mining). Goods not listed aren't tagged.
const GATHERED_BY = {
  hunter: ["hides", "antlers", "royal antlers", "boar meat", "boar tusks", "venison", "hare", "hare pelt", "wolf pelts", "white wolf pelts", "wolf meat", "wolf heart"],
  woodcutter: ["logs", "pine resin", "honey", "cobwebs", "owl feathers", "charcoal", "amber", "oak heartwood", "ancient yew staves", "exotic wood"],
  miner: ["iron ore", "coal", "copper ore", "silver ore", "gold ore", "saltpetre", "sulphur", "jasper", "meteoric iron", "rock crystals", "tincal", "pure silver nuggets"],
  herbalist: ["belladonna", "chamomile", "comfrey", "dandelion", "elderberry leaves", "eyebright", "feverfew", "marigold", "mint", "nettles", "poppy", "sage", "st john's wort", "thistle", "valerian", "wormwood",
    "boletus edulis", "lepiota", "mandrake root", "ancient mandrake"],
  fisher: ["carp", "eel", "pike", "roach", "river pearls", "dogfish skin"],
  farmer: ["barley", "cabbage", "carrots", "onions", "hay", "hops", "grapes", "plums", "flax", "hemp fibre", "woad", "madder", "weld",
    "egg", "milk", "beef", "pork", "chicken", "ancient seeds",
    "beef tenderloin", "beef tongue", "beef kidneys", "pork tenderloin", "pork liver"],
};
const TRADE_OF = new Map(Object.entries(GATHERED_BY).flatMap(([t, ks]) => ks.map((k) => [k, t])));
// Goods that come now and then beside a trade's main good: the share of
// loads (null where the wiki gives none) and where it comes from.
const DROPS = {
  "pine resin": [9, "About 9% of a woodcutter's loads."],
  honey: [2, "About 2% of a woodcutter's loads. A farmer's beehives give it too."],
  cobwebs: [1, "About 1% of a woodcutter's loads."],
  "owl feathers": [null, "Now and then while woodcutting (not on the wiki's table)."],
  charcoal: [25, "About one load in four at a charcoal wood (a colliers' clearing, or the woodlot nearest one)."],
  "copper ore": [4, "About 4% of a miner's loads."],
  "silver ore": [0, "Rare in a miner's loads."],
  "gold ore": [0, "Rare in a miner's loads."],
  saltpetre: [0, "Rare in a miner's loads."],
  sulphur: [0, "Rare in a miner's loads."],
  amber: [null, "Rare in a woodcutter's loads (seen in game; not on the wiki's table)."],
  "oak heartwood": [null, "Rare in a woodcutter's loads (seen in game; not on the wiki's table)."],
  "ancient yew staves": [null, "Rare in a woodcutter's loads (seen in game; not on the wiki's table)."],
  jasper: [1.25, "About one good load in 80 of a miner's. The Kuttenberg importer also sells it (54 gr., two at a time); also in treasure chests and bandit chiefs' baggage."],
  "meteoric iron": [null, "Rare in a miner's loads (seen in game; not on the wiki's table). A rare find: the market buys it but never sells it."],
  "rock crystals": [null, "Rare in a miner's loads (seen in game; not on the wiki's table). A rare find: the market buys it but never sells it."],
  tincal: [2, "About one good load in 50 of a miner's. The Kuttenberg importer also sells it (26 gr., two at a time); also in treasure chests and bandit chiefs' baggage."],
  "pure silver nuggets": [null, "Rare in a miner's loads (seen in game). A rare find: the market buys it but never sells it."],
  "exotic wood": [2.5, "About one good load in 40 of a woodcutter's. The Kuttenberg importer also sells it (52 gr., two at a time); also in treasure chests and bandit chiefs' baggage."],
  "dogfish skin": [1.7, "About one good catch in 60 of a fisher's. The Kuttenberg importer also sells it (90 gr., two at a time); also in treasure chests and bandit chiefs' baggage."],
  "river pearls": [0.5, "A fine catch turns up a pearl about once in 200 (once in 133 from level 8)."],
  "mandrake root": [null, "A herbalist's find at a herb meadow, or now and then beside a wild herb. Only herbalists find it."],
  "ancient mandrake": [null, "A herbalist's rare find. Only herbalists find it."],
  "ancient seeds": [null, "Now and then at harvest; twice as often from farmer level 4."],
};
// What you get from a trade's goods without the trade, as the wiki has it.
// A trade not listed here: the wiki gives no way to gather without it.
const AMATEUR = {
  hunter: "An amateur gets one hide or pelt a beast, one piece of meat, no trophies, and pays full price for the licence. A hunter takes a second hide half the time below level 5, every time at 10, and counts hides half again: about 1.5–3 a beast.",
  herbalist: "Anyone can pick wild herbs and mushrooms by hand, for half what the game gives (at least one). A herbalist picks more, works the herb meadows, and alone finds the rare plants.",
  farmer: "Without the trade: work a field by a place you own (or one you're hired on), or keep hens, pigs and a cow in a yard of your own within 45 m of a place you own (400 gr., then 100 gr. a week), for the harvest alone; or take a ripe crop left unharvested for 24 hours. The village fields need the farmer's trade, and a farmer's harvest grows 5% a level.",
};
// Other ways to come by a raw good, beside the trades: [kind, label, note].
// "found" is amber (anyone can pick it up); the rest are information.
// Wiki /craft-notes/; pear, horseradish, mutton, sheep stomach and wool as
// seen in game. Kitchen goods and relics can't be gathered.
const KITCHEN = ["kitchen", "kitchen", "A tavern kitchen sells it raw."];
const RELIC = ["relic", "relic", "A relic: very rarely in the baggage of a deserter captain of difficulty 8 and up, or at a staff event (at most three a week in the realm). Worth nothing at a market."];
const OTHER_SOURCE = {
  ginger: ["found", "found", "An import that turns up now and then off a passing merchant's spilt load. No merchant sells it."],
  apple: KITCHEN, beet: KITCHEN, pear: KITCHEN, horseradish: KITCHEN, mutton: KITCHEN, "sheep stomach": KITCHEN, "boletus edulis": KITCHEN,
  "broken axe": RELIC, "dragon claw": RELIC, "weapon stub": RELIC,
  wool: ["unsure", "source?", "Not on the wiki. There are sheep in the game: maybe hunting, farming or a kitchen (untested)."],
};
// notGatherable: crafted, or a kitchen good or relic no trade gathers.
const notGatherable = (k) => idx.items.get(k)?.raw === false
  || (!TRADE_OF.has(k) && ["kitchen", "relic"].includes(OTHER_SOURCE[k]?.[0]));
// Goods only the trade gets, even where the trade has an amateur way in.
const TRADE_ONLY = new Set(["mandrake root", "ancient mandrake"]);
const amateurOK = (k) => !!AMATEUR[TRADE_OF.get(k)] && !TRADE_ONLY.has(k);
// Crafted goods are made, not gathered.
const canGather = (k) => {
  if (notGatherable(k)) return false;
  const t = TRADE_OF.get(k);
  return !t || state.trades.includes(t) || amateurOK(k);
};
const tradeName = (t) => TRADES.find(([id]) => id === t)[1].toLowerCase();

// craftReach is the highest level you could take a craft to, given the
// crafts you've taken and your professions (see the Crafts tab's rules).
function craftReach(c) {
  if (state.professions.includes(c)) return 10;
  const taken = idx.view.crafts.filter((x) => state.levels[x.id]).length;
  if (!state.levels[c] && taken >= MAX_CRAFTS_TAKEN) return 0;
  return state.professions.length < craftSlots() ? 10 : UNPROFESSED_CAP;
}

// sourceChips tags a good with every way it's got, coloured by whether you
// can: green you can now (your trade, or your craft at the level), amber you
// could (an amateur's lower yield, or a craft level within your reach), red
// you can't (another's trade, or a craft level out of reach). Drop chips are
// information only.
function sourceChips(k) {
  const chips = [];
  const t = TRADE_OF.get(k);
  if (t) {
    const name = tradeName(t);
    if (state.trades.includes(t)) chips.push(h("span", { class: "badge trade ok", title: `Your trade: ${name}` }, `${name} ✓`));
    else {
      chips.push(h("span", { class: "badge trade cant", title: TRADE_ONLY.has(k) ? `Only a ${name} gets it.` : `A ${name}'s good; not your trade.` }, name));
      if (amateurOK(k)) chips.push(h("span", { class: "badge trade amateur", title: AMATEUR[t] }, `amateur ${name}`));
    }
  }
  const drop = DROPS[k];
  if (drop) {
    const [p, note] = drop;
    const label = p == null ? "rare drop" : p < 1 ? "rare drop <1%" : p < 10 ? `rare drop ${p}%` : `drop ${p}%`;
    chips.push(h("span", { class: "badge drop", title: note }, label));
  }
  const other = OTHER_SOURCE[k];
  if (other) chips.push(h("span", { class: `badge source ${other[0]}`, title: other[2] }, other[1]));
  const learned = learnedRate(k);
  if (learned) {
    const typed = state.sources[k]?.rate > 0;
    chips.push(h("span", {
      class: "badge learned" + (typed ? " unused" : ""),
      title: `${fmt(learned.rate, 1)} an hour over your last ${learned.trips} ${groupName(learned.group)} trips (${hoursText(learned.hours)}): ${learned.got} gathered, on ${learned.seen} of them.`
        + (typed ? " You've typed a rate, which wins; clear it to use this." : ""),
    }, `trips ${fmt(learned.rate, 1)}/h`));
  }
  if (idx.items.get(k)?.raw === false) {
    const lowest = new Map();
    for (const r of recipesFor(idx, k)) lowest.set(r.craft, Math.min(lowest.get(r.craft) ?? Infinity, r.level));
    for (const [c, lvl] of lowest) {
      const mine = state.levels[c] || 0;
      const reach = craftReach(c);
      const [cls, title] = mine >= lvl ? ["ok", `You can make it (${craftName(c)} ${mine}).`]
        : lvl <= reach ? ["reach", `Made at ${craftName(c)} ${lvl}; you're at ${mine} and could reach ${reach}.`]
          : ["locked", `Made at ${craftName(c)} ${lvl}; out of your reach (${reach ? `you could reach ${reach}` : "no craft slot left"}).`];
      chips.push(h("span", { class: `badge craft ${cls}`, title }, `${craftName(c)} ${lvl}`));
    }
  }
  return chips.length ? h("span", { class: "chips-inline" }, chips) : null;
}

const MAX_TRADES = 2;
const MAX_CRAFTS_TAKEN = 4;
const UNPROFESSED_CAP = 3; // a craft taken but not a profession stops here

// craftSlots is how many crafts can be professions: three professions in all,
// never more than two of either.
function craftSlots() {
  return Math.min(2, 3 - state.trades.length);
}
const state = loadState();
let idx = null; // index of /api/data
let flags = new Map(); // recipe id -> flag
let notes = {}; // "recipe:<id>" | "item:<key>" -> {text, date}
let xpObs = {}; // recipe id -> {xp, atLevel, source, date}: xp.json
let seenObs = {}; // xpObs merged with the commission boards' readings
let boardLog = []; // commission board figures entered: data/commissions.json
let model = null; // xpModel over xpObs and the board log
let trips = []; // gathering trips: data/gathering.json
let tripStats = new Map(); // tripRates(trips)
let editingTrip = null; // a done trip open for correcting, by id
let editingNote = null; // target whose note form is open
let recordingXP = null; // recipe id whose XP form is open
let commCraft = null; // Commissions view: the craft shown
let commMode = null; // "xp" or "gr"; null = the craft's default
let commMetric = null; // ranking metric; null = the mode's default
let query = "";
const open = new Set(); // expanded plan-tree nodes, by path
const choosing = new Set(); // plan-tree nodes with their recipe chooser shown, by path
let editingFlag = null; // recipe id whose flag form is open
let usedFilter = "all"; // item page "used in": all or craftable

// ---------- state ----------

function loadState() {
  let s = {};
  try {
    s = JSON.parse(localStorage.getItem(STORE)) || {};
  } catch {
    s = {};
  }
  return normalise(s);
}

function normalise(s) {
  const obj = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
  const pct = (v, dflt) => (Number.isFinite(v) && v >= 0 ? v : dflt);
  const nums = (o) =>
    Object.fromEntries(Object.entries(obj(o)).filter(([, n]) => Number.isInteger(n) && n > 0));
  return {
    levels: nums(s.levels),
    stock: nums(s.stock),
    plan: (Array.isArray(s.plan) ? s.plan : [])
      .filter((t) => t && typeof t.key === "string" && Number.isInteger(t.qty) && t.qty > 0)
      .map((t) => ({ key: t.key, qty: t.qty })),
    choices: Object.fromEntries(Object.entries(obj(s.choices)).filter(([, v]) => typeof v === "string")),
    trades: [...new Set(Array.isArray(s.trades) ? s.trades : [])]
      .filter((t) => TRADES.some(([id]) => id === t)).slice(0, MAX_TRADES),
    professions: [...new Set(Array.isArray(s.professions) ? s.professions : [])].filter((p) => typeof p === "string"),
    // How the player usually gets each input (gather|buy), units gathered an
    // hour, local buy price, vendor and market sell prices, and the quantity
    // under which a usually-gathered input is bought instead. An older "free"
    // method loads as gather: a by-product has its own rate.
    sources: Object.fromEntries(Object.entries(obj(s.sources))
      .filter(([, v]) => v && ["gather", "buy", "free"].includes(v.mode))
      .map(([k, v]) => [k, {
        mode: v.mode === "free" ? "gather" : v.mode, rate: num(v.rate), noGather: v.noGather === true, buy: num(v.buy), sell: num(v.sell), market: num(v.market), buyBelow: int(v.buyBelow),
        date: typeof v.date === "string" && /^\d{4}-\d\d-\d\d$/.test(v.date) ? v.date : "",
      }])),
    // Commission candidates: {id, recipe, qty, pay, boardXP, bonus (fraction)}.
    candidates: (Array.isArray(s.candidates) ? s.candidates : [])
      .filter((c) => c && typeof c.recipe === "string" && Number.isInteger(c.qty) && c.qty > 0)
      .map((c) => ({ id: String(c.id || Math.random()), recipe: c.recipe, qty: c.qty, pay: num(c.pay), boardXP: num(c.boardXP), bonus: num(c.bonus) })),
    // Quote page settings: how materials are valued (market average or best
    // buy), a margin % for each (an older single margin becomes the
    // market one), the letter's sign-off, and candidates left out (by id).
    quote: {
      basis: QUOTE_BASES.includes(s.quote?.basis) ? s.quote.basis : "market",
      margins: {
        market: pct(s.quote?.margins?.market ?? s.quote?.margin, DEFAULT_MARGIN.market),
        buy: pct(s.quote?.margins?.buy, DEFAULT_MARGIN.buy),
      },
      font: QUOTE_FONTS.some((f) => f[0] === s.quote?.font) ? s.quote.font : "fell",
      signoff: typeof s.quote?.signoff === "string" ? s.quote.signoff.slice(0, 500) : DEFAULT_SIGNOFF,
      skip: (Array.isArray(s.quote?.skip) ? s.quote.skip : []).filter((x) => typeof x === "string"),
    },
  };
}

function save() {
  localStorage.setItem(STORE, JSON.stringify(state));
  updateNav();
}

function setStock(k, n) {
  if (n > 0) state.stock[k] = n;
  else delete state.stock[k];
  save();
}

function addToPlan(k, qty) {
  const t = state.plan.find((t) => t.key === k);
  if (t) t.qty += qty;
  else state.plan.push({ key: k, qty });
  save();
}

// ---------- DOM helpers ----------

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") {
      // defaultValue too, so render() can tell typing from what was drawn.
      if ("defaultValue" in el) el.defaultValue = v;
      el.value = v;
    }
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

const $ = (sel) => document.querySelector(sel);
const itemHref = (k) => "#/item/" + encodeURIComponent(k);
const itemLink = (k, label) => h("a", { href: itemHref(k) }, label ?? itemName(k));
const itemName = (k) => idx.items.get(k)?.name ?? k;
const craftName = (id) => idx.crafts.get(id)?.name ?? id;

function int(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// num is a non-negative number, or 0.
function num(v) {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function fmt(n, digits = 0) {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-GB", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

function hoursText(h) {
  if (!(h > 0)) return "0 min";
  const m = Math.round(h * 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function decimalInput(value, onchange, attrs = {}) {
  return h("input", {
    type: "number", min: 0, step: "any", inputmode: "decimal", class: "num", value: value || "",
    onchange: (e) => onchange(num(e.target.value)),
    onfocus: (e) => e.target.select(),
    ...attrs,
  });
}

function numberInput(value, onchange, attrs = {}) {
  return h("input", {
    type: "number", min: 0, step: 1, inputmode: "numeric", class: "num", value: value || "",
    onchange: (e) => onchange(int(e.target.value)),
    onfocus: (e) => e.target.select(),
    ...attrs,
  });
}

function duration(s) {
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// ---------- recipe helpers ----------

function needsText(r) {
  const parts = r.inputs.map((i) => `${i.qty} ${i.item}`);
  return (parts.join(", ") || "nothing") + (r.fee ? ` + ${r.fee} gr.` : "");
}

function recipeSummary(r) {
  return `${craftName(r.craft)} ${r.level}: ${needsText(r)} → ×${r.yield}`;
}

// levelClass is "ok", "locked" or "" (no levels set, so nothing to say).
function levelClass(r) {
  if (!anyLevelSet(state.levels)) return "";
  return canCraft(r, state.levels) ? "ok" : "locked";
}

function craftBadge(r) {
  const cls = levelClass(r);
  const mine = state.levels[r.craft] || 0;
  const title = cls === "locked" ? `You have ${craftName(r.craft)} ${mine || "not taken"}` : null;
  return h("span", { class: `badge craft ${cls}`, title },
    `${craftName(r.craft)} ${r.level}`, cls === "locked" ? " 🔒" : cls === "ok" ? " ✓" : "");
}

// craftsMaking lists the crafts that make an item, e.g. "Smithing, Armouring".
function craftsMaking(k) {
  return [...new Set(recipesFor(idx, k).map((r) => craftName(r.craft)))];
}

function inputChip(inp, r) {
  const k = key(inp.item);
  const it = idx.items.get(k);
  const have = state.stock[k];
  const others = it && !it.raw && !recipesFor(idx, k).some((x) => x.craft === r.craft) ? craftsMaking(k) : [];
  return h("li", { class: it?.raw ? "raw" : "made" },
    h("span", { class: "qty" }, inp.qty, "×"), " ", itemLink(k, it?.name ?? inp.item),
    others.length ? h("span", { class: "from" }, " from ", others.join(" or ")) : null,
    have ? h("span", { class: "have" }, ` (have ${have})`) : null,
    k === "wool" ? h("span", { class: "from", title: "Missing wool is taken as hides, one for one" }, " or hides") : null);
}

// ---------- recipe card ----------

function recipeCard(r, { removed = false, showItem = false } = {}) {
  const o = r.override;
  const cls = ["card", "recipe", levelClass(r), o ? "overridden" : "", removed ? "removed" : ""].join(" ");
  return h("div", { class: cls, id: "r-" + r.id },
    h("div", { class: "card-head" },
      h("span", { class: "title" }, showItem ? itemLink(key(r.item), r.name) : r.name),
      r.yield > 1 ? h("span", { class: "yield" }, ` ×${r.yield}`) : null,
      r.variants ? h("span", { class: "muted" }, ` · ${r.variants} variants`) : null,
      r.part ? h("span", { class: "badge part", title: "A part from this craft's parts list" }, "part") : null),
    h("div", { class: "meta" },
      craftBadge(r),
      h("span", null, idx.crafts.get(r.craft)?.station ?? ""),
      r.time ? h("span", null, `${r.time} s`) : null,
      r.fee ? h("span", null, `fee ${r.fee} gr.`) : null,
      r.worth != null ? h("span", null, `worth ~${r.worth} gr.`) : null,
      r.kind ? h("span", null, `${r.kind}, ${r.size}`) : null,
      xpBadge(r)),
    h("ul", { class: "inputs" }, r.inputs.length ? r.inputs.map((i) => inputChip(i, r)) : h("li", { class: "muted" }, "no goods")),
    o ? overrideBlock(r, o) : null,
    removed ? null : feedbackBlock(r));
}

// xpBadge shows a recipe's XP per craft at its own level: as seen in the
// game, or estimated (~) from what has been seen; and what it gives you if
// you're above its level.
function xpBadge(r) {
  const e = model.own(r);
  const seen = seenObs[r.id];
  if (e.xp == null) return h("span", { class: "xp unknown", title: "No XP seen in this or any craft yet" }, "XP ?");
  const title = e.basis === "seen"
    ? `Seen in game: ${seen.xp} XP at level ${seen.atLevel} (${seen.source}, ${seen.date})`
    : `Estimated from the XP seen in ${e.basis === "craft" ? "this craft" : "other crafts"}: about ${fmt(model.k(r.craft), 2)} × √(${goodsOf(r)} goods)`;
  const mine = state.levels[r.craft] || 0;
  const forYou = mine > r.level ? model.at(r, mine).xp : null;
  return h("span", { class: "xp " + e.basis, title },
    `${e.basis === "seen" ? "" : "~"}${fmt(e.xp, 1)} XP`,
    forYou != null ? h("span", { class: "muted" }, ` (${fmt(forYou, 1)} at your level)`) : null);
}

function feedbackBlock(r) {
  const target = "recipe:" + r.id;
  const actions = [];
  if (editingFlag !== r.id && !flags.has(r.id)) {
    actions.push(h("button", { class: "link subtle", onclick: () => { editingFlag = r.id; render(); } }, "⚑ Doesn't match the game?"));
  }
  if (editingNote !== target && !notes[target]) {
    actions.push(h("button", { class: "link subtle", onclick: () => { editingNote = target; render(); } }, "✎ Note"));
  }
  if (recordingXP !== r.id) {
    actions.push(h("button", { class: "link subtle", onclick: () => { recordingXP = r.id; render(); } }, xpObs[r.id] ? "± XP seen" : "+ XP seen in game"));
  }
  if (!r.part) {
    actions.push(h("button", {
      class: "link subtle",
      title: "Compare it with other wares on the commission board",
      onclick: () => {
        if (!state.candidates.some((c) => c.recipe === r.id)) addCandidate(r.id);
        location.hash = "#/commissions/" + r.craft;
      },
    }, "+ Commission"));
  }
  return [
    flagBlock(r),
    noteBlock(target),
    recordingXP === r.id ? xpForm(r) : null,
    actions.length ? h("div", { class: "flag-row" }, actions) : null,
  ];
}

function xpForm(r) {
  const seen = xpObs[r.id];
  const xp = h("input", { type: "number", min: 0, step: "any", class: "num", value: seen?.xp ?? "", placeholder: "XP" });
  const lvl = h("select", null, Array.from({ length: 10 }, (_, i) => i + 1).map((l) =>
    h("option", { value: l, selected: l === (seen?.atLevel || state.levels[r.craft] || r.level) }, `at level ${l}`)));
  queueMicrotask(() => xp.focus());
  return h("div", { class: "flag-form row" },
    h("span", null, "The craft window shows "), xp, lvl,
    h("button", { class: "primary", onclick: () => putXP(r.id, num(xp.value), int(lvl.value), "bench") }, "Save"),
    seen ? h("button", { onclick: () => putXP(r.id, 0, 0) }, "Forget") : null,
    h("button", { onclick: () => { recordingXP = null; render(); } }, "Cancel"),
    h("span", { class: "muted" }, "Your level in the craft, as you saw it: a piece below your level shows less."));
}

function noteBlock(target) {
  const n = notes[target];
  if (editingNote === target) {
    const ta = h("textarea", { rows: 3, placeholder: "Anything worth knowing: what the game says, prices, where it sells…" }, n?.text ?? "");
    queueMicrotask(() => ta.focus());
    return h("div", { class: "flag-form" }, ta,
      h("div", { class: "row" },
        h("button", { class: "primary", onclick: () => putNote(target, ta.value) }, "Save note"),
        h("button", { onclick: () => { editingNote = null; render(); } }, "Cancel")));
  }
  if (!n) return null;
  return h("div", { class: "note" },
    h("span", { class: "badge note" }, "✎ Note"), " ", n.text, h("span", { class: "muted" }, ` (${n.date})`), " ",
    h("button", { class: "link", onclick: () => { editingNote = target; render(); } }, "edit"), " ",
    h("button", { class: "link", onclick: () => putNote(target, "") }, "clear"));
}

function overrideBlock(r, o) {
  const label = { patched: "Corrected", added: "Added (not on the wiki)", removed: "Removed" }[o.kind];
  return h("div", { class: "override" },
    h("span", { class: "badge override" }, label), " ",
    o.stale ? h("span", { class: "badge stale", title: "The wiki has changed since this correction was written" }, "wiki changed") : null,
    " ", h("span", null, o.reason), h("span", { class: "muted" }, ` (${o.date})`),
    o.wiki && o.kind === "patched"
      ? h("div", { class: "wiki-says" }, "Wiki says: ", recipeSummary(o.wiki))
      : null);
}

function flagBlock(r) {
  const f = flags.get(r.id);
  if (editingFlag === r.id) {
    const ta = h("textarea", { rows: 3, placeholder: "What does the game show? e.g. needs 3 coal, makes ×2" }, f?.note ?? "");
    queueMicrotask(() => ta.focus());
    return h("div", { class: "flag-form" }, ta,
      h("div", { class: "row" },
        h("button", { class: "primary", onclick: () => putFlag(r.id, ta.value) }, "Save flag"),
        h("button", { onclick: () => { editingFlag = null; render(); } }, "Cancel")));
  }
  if (f) {
    return h("div", { class: "flag" },
      h("span", { class: "badge flagged" }, "⚑ Flagged"), " ",
      f.note ? h("span", null, f.note) : h("span", { class: "muted" }, "no note"),
      h("span", { class: "muted" }, ` (${f.date})`), " ",
      h("button", { class: "link", onclick: () => { editingFlag = r.id; render(); } }, "edit"), " ",
      h("button", { class: "link", onclick: () => clearFlag(r.id) }, "clear"));
  }
  return null;
}

// ---------- flags API ----------

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function setFlags(data) {
  flags = new Map(data.flags.map((f) => [f.recipe, f]));
  updateNav();
}

async function putFlag(id, note) {
  try {
    setFlags(await api("POST", "/api/flags", { recipe: id, note }));
    editingFlag = null;
    render();
  } catch (e) {
    alert("Couldn't save the flag: " + e.message);
  }
}

async function putNote(target, text) {
  try {
    notes = (await api("POST", "/api/notes", { target, text })).notes;
    editingNote = null;
    updateNav();
    render();
  } catch (e) {
    alert("Couldn't save the note: " + e.message);
  }
}

async function putXP(recipe, xp, atLevel, source = "bench") {
  if (xp > 0 && !atLevel) return alert("Pick the level you saw it at.");
  try {
    setXP(await api("POST", "/api/xp", { recipe, xp, atLevel, source }));
    recordingXP = null;
    render();
  } catch (e) {
    alert("Couldn't save the XP: " + e.message);
  }
}

function setXP(data) {
  xpObs = data.xp;
  buildXPModel();
}

function setBoardLog(data) {
  boardLog = data.entries;
  buildXPModel();
  payCache = null;
}

// buildXPModel merges the bench readings with what the boards show; seenObs
// keeps the merged readings for the XP badge's tooltip.
function buildXPModel() {
  seenObs = boardObservations(boardLog, xpObs, idx);
  model = xpModel(idx, seenObs);
}

// The pay model depends on the board log and the vendor prices; refit only
// when either changes.
let payCache = null;
function payFor() {
  const sells = JSON.stringify(Object.entries(state.sources).map(([k, s]) => [k, s.sell || 0]));
  if (!payCache || payCache.sells !== sells) payCache = { sells, m: payModel(idx, boardLog, state.sources) };
  return payCache.m;
}

// logBoard keeps a card's board figures in data/commissions.json, so the
// estimates learn from them even after the card is removed.
function logBoard(c) {
  const r = idx.recipes.get(c.recipe);
  if (!r) return;
  // A copy taken now: later edits to the card are saves of their own.
  return postBoard({
    id: c.id, recipe: c.recipe, qty: c.qty, pay: c.pay || 0, boardXP: c.boardXP || 0, bonus: c.bonus || 0,
    atLevel: state.levels[r.craft] || r.level,
  });
}

// postBoard sends a change to the commission log. Like putTrip, saves go one
// at a time, and the server's log replaces the page's only once none are
// waiting, so an earlier reply never undoes a later edit.
let boardQueue = Promise.resolve();
let boardsPending = 0;
function postBoard(body) {
  boardsPending++;
  boardQueue = boardQueue.then(async () => {
    let data = null;
    try {
      data = await api("POST", "/api/commissions", body);
    } catch (e) {
      console.warn("Couldn't log the commission:", e.message);
    }
    if (--boardsPending === 0) {
      try { setBoardLog(data || await api("GET", "/api/commissions")); } catch { /* keep the page's copy */ }
    }
    setTimeout(render);
  });
  return boardQueue;
}

// ---------- gathering trips API ----------

function setTrips(data) {
  trips = data.trips;
  tripStats = tripRates(trips);
  srcCache = null;
  updateNav();
}

// putTrip saves a trip (or removes it, with remove set) and redraws, after
// Tab has moved on when it came from a field. Saves go one at a time, so the
// server sees them in order, and the server's copy replaces the page's only
// once none are waiting: an earlier reply never undoes a later edit.
let tripQueue = Promise.resolve();
let tripsPending = 0;
function putTrip(t) {
  tripsPending++;
  tripQueue = tripQueue.then(async () => {
    let data = null;
    try {
      data = await api("POST", "/api/trips", t);
    } catch (e) {
      alert("Couldn't save the trip: " + e.message);
    }
    if (--tripsPending === 0) {
      try { setTrips(data || await api("GET", "/api/trips")); } catch { /* keep the page's copy */ }
    }
    setTimeout(render);
  });
  return tripQueue;
}

// learnedRate is a good's rate an hour from your trips: from its own trade's
// trips (as an amateur if it's not your trade), or its site's for a good
// found only at one, else the best other kind of trip it turned up on.
// {rate, got, seen, trips, hours, group, trade} or null.
function learnedRate(k) {
  const pick = (g) => {
    const st = tripStats.get(g);
    const x = st?.goods.get(k);
    return x ? { ...x, trips: st.trips, hours: st.hours, group: g, trade: g.split(/[@:]/)[0] } : null;
  };
  const site = SITE_OF.get(k);
  if (site) return pick(`${SITES[site].trade}@${site}`);
  const t = TRADE_OF.get(k);
  const own = t && pick(t + (state.trades.includes(t) ? "" : ":amateur"));
  if (own) return own;
  let best = null;
  for (const g of tripStats.keys()) {
    const x = pick(g);
    if (x && x.got > 0 && (!best || x.rate > best.rate)) best = x;
  }
  return best;
}

// effectiveSources is state.sources with your trips' rate filled in wherever
// you haven't typed one (and haven't said you can't gather it).
let srcCache = null;
function effectiveSources() {
  const json = JSON.stringify([state.sources, state.trades]); // the trades pick the trips used
  if (srcCache?.json === json) return srcCache.s;
  const s = {};
  for (const [k, v] of Object.entries(state.sources)) {
    const learned = !v.rate && !v.noGather ? learnedRate(k) : null;
    s[k] = learned ? { ...v, rate: learned.rate } : v;
  }
  srcCache = { json, s };
  return s;
}

async function clearFlag(id) {
  try {
    setFlags(await api("DELETE", "/api/flags?recipe=" + encodeURIComponent(id)));
    render();
  } catch (e) {
    alert("Couldn't clear the flag: " + e.message);
  }
}

// ---------- search ----------

function search(q) {
  const tokens = key(q).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const full = tokens.join(" ");
  const scored = [];
  for (const it of idx.items.values()) {
    const n = it.key;
    let s;
    if (n === full) s = 0;
    else if (n.startsWith(full)) s = 1;
    else if (n.split(/[\s'(]+/).some((w) => w.startsWith(full))) s = 2;
    else if (n.includes(full)) s = 3;
    else if (tokens.every((t) => n.includes(t))) s = 4;
    else continue;
    scored.push([s, it]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].key.length - b[1].key.length || a[1].key.localeCompare(b[1].key));
  return scored.slice(0, 100).map((x) => x[1]);
}

function itemRow(it) {
  const rs = recipesFor(idx, it.key);
  const seen = new Set();
  const made = rs.filter((r) => !seen.has(r.craft + r.level) && seen.add(r.craft + r.level)).map(craftBadge);
  const have = state.stock[it.key];
  return h("li", { class: "item-row" },
    itemLink(it.key),
    h("span", { class: "row-meta" },
      rs.length ? made : h("span", { class: "badge raw" }, "raw"),
      it.usedIn.length ? h("span", { class: "muted" }, ` used in ${it.usedIn.length}`) : null,
      have ? h("span", { class: "have" }, ` · have ${have}`) : null));
}

// ---------- views ----------

function viewHome() {
  if (query.trim()) {
    const res = search(query);
    return [
      h("h2", null, res.length ? `${res.length === 100 ? "100+" : res.length} matches` : "No matches"),
      h("ul", { class: "list" }, res.map(itemRow)),
    ];
  }
  const v = idx.view;
  return [
    h("h2", null, "Recipes"),
    h("p", null, `${v.recipes.length} recipes for ${v.items.length} items, from the wiki on ${v.fetched}. ` +
      "Search above, or browse a craft."),
    anyLevelSet(state.levels) ? null :
      h("p", { class: "hint" }, "Set your ", h("a", { href: "#/levels" }, "craft levels"),
        " to see what you can make: ✓ for recipes you can craft, 🔒 for ones above your level."),
    h("div", { class: "chips" }, v.crafts.map((c) =>
      h("a", { class: "chip", href: "#/browse/" + c.id }, c.name,
        state.levels[c.id] ? h("span", { class: "muted" }, ` ${state.levels[c.id]}`) : null))),
    state.plan.length ? h("p", null, h("a", { href: "#/plan" }, `Your plan: ${state.plan.length} item${state.plan.length > 1 ? "s" : ""} →`)) : null,
  ];
}

function viewItem(k) {
  const it = idx.items.get(k);
  if (!it) {
    // An item only a removed recipe made: show the removed recipe, nothing more.
    const gone = idx.view.removed.filter((r) => key(r.item) === k);
    if (gone.length) {
      return [h("h2", null, gone[0].item), h("p", { class: "muted" }, "Only a removed recipe makes this item."),
        ...gone.map((r) => recipeCard(r, { removed: true }))];
    }
    return [h("h2", null, "Unknown item"), h("p", null, k)];
  }
  const rs = recipesFor(idx, k);
  const removed = idx.view.removed.filter((r) => key(r.item) === k);
  const qty = h("input", { type: "number", min: 1, step: 1, inputmode: "numeric", class: "num", value: 1, onfocus: (e) => e.target.select() });
  const added = h("span", { class: "muted" });

  const used = it.usedIn
    .map((id) => idx.recipes.get(id))
    .filter((r) => r && (usedFilter === "all" || canCraft(r, state.levels)));
  const order = [...idx.crafts.keys()];
  used.sort((a, b) => order.indexOf(a.craft) - order.indexOf(b.craft) || a.level - b.level || a.name.localeCompare(b.name));

  const target = "item:" + k;
  return [
    h("h2", null, it.name,
      !notes[target] && editingNote !== target
        ? h("button", { class: "link subtle title-action", onclick: () => { editingNote = target; render(); } }, "✎ Note")
        : null),
    noteBlock(target),
    h("div", { class: "controls" },
      h("label", null, "On hand ", numberInput(state.stock[k], (n) => { setStock(k, n); render(); })),
      rs.length ? h("label", { class: "add-plan" }, "Make ", qty,
        h("button", { class: "primary", onclick: () => {
          const n = int(qty.value);
          if (!n) return;
          addToPlan(k, n);
          added.replaceChildren(" Added. ", h("a", { href: "#/plan" }, "View plan →"));
        } }, "Add to plan"), added) : null),
    it.raw ? h("p", { class: "hint" }, "Raw material: no craft makes it. Gather it or buy it.",
      k === "wool" ? " When you're short of wool, the bench takes hides instead, one for one." : "") : null,
    priceBlock(k),
    rs.length ? h("h3", null, rs.length > 1 ? `${rs.length} ways to make it` : "How to make it") : null,
    rs.map((r) => recipeCard(r)),
    removed.map((r) => recipeCard(r, { removed: true })),
    h("h3", null, `Used in ${it.usedIn.length} recipe${it.usedIn.length === 1 ? "" : "s"}`),
    it.usedIn.length && anyLevelSet(state.levels) ? h("div", { class: "chips" },
      ["all", "craftable"].map((f) => h("button", {
        class: "chip" + (usedFilter === f ? " on" : ""),
        onclick: () => { usedFilter = f; render(); },
      }, f === "all" ? "All" : "Ones I can craft"))) : null,
    used.length ? h("ul", { class: "list" }, used.map((r) => {
      const inp = r.inputs.find((i) => key(i.item) === k);
      return h("li", { class: "item-row " + levelClass(r) },
        h("span", null, h("span", { class: "qty" }, inp.qty, "× "), itemLink(key(r.item), r.name)),
        h("span", { class: "row-meta" }, craftBadge(r),
          r.override ? h("span", { class: "badge override" }, "corrected") : null,
          flags.has(r.id) ? h("span", { class: "badge flagged" }, "⚑") : null));
    })) : it.usedIn.length ? h("p", { class: "muted" }, "None at your levels.") : h("p", { class: "muted" }, "Nothing uses it."),
  ];
}

function viewBrowse(craftId) {
  const crafts = idx.view.crafts;
  const c = idx.crafts.get(craftId) ||
    crafts.find((c) => state.levels[c.id]) || crafts[0];
  const mine = state.levels[c.id] || 0;
  const rs = idx.view.recipes.filter((r) => r.craft === c.id);
  const levels = [...new Set(rs.map((r) => r.level))].sort((a, b) => a - b);
  return [
    h("div", { class: "chips" }, crafts.map((x) =>
      h("a", { class: "chip" + (x.id === c.id ? " on" : ""), href: "#/browse/" + x.id }, x.name))),
    h("h2", null, c.name, h("span", { class: "muted" }, ` at ${c.station}`)),
    mine ? h("p", null, `Your level: ${mine}`) : null,
    levels.map((l) => [
      h("h3", { class: mine && l > mine ? "locked" : "" }, `Level ${l}`, mine && l > mine ? " 🔒" : ""),
      h("ul", { class: "list" }, rs.filter((r) => r.level === l).map((r) =>
        h("li", { class: "item-row " + levelClass(r) },
          h("span", null, itemLink(key(r.item), r.name), r.yield > 1 ? ` ×${r.yield}` : "",
            r.part ? h("span", { class: "badge part" }, "part") : null,
            r.override ? h("span", { class: "badge override" }, "corrected") : null,
            flags.has(r.id) ? h("span", { class: "badge flagged" }, "⚑") : null),
          h("span", { class: "row-meta muted" }, r.kind ? `${r.kind} · ` : "", needsText(r))))),
    ]),
  ];
}

function viewPlan() {
  const nameToKey = new Map();
  for (const it of idx.items.values()) if (!it.raw) nameToKey.set(it.name.toLowerCase(), it.key);
  const pick = h("input", { list: "craftable", placeholder: "Add an item…", class: "grow" });
  const qty = h("input", { type: "number", min: 1, value: 1, class: "num", inputmode: "numeric" });
  const addPicked = () => {
    const k = nameToKey.get(key(pick.value));
    if (!k) { pick.setCustomValidity("Pick an item that can be crafted"); pick.reportValidity(); return; }
    addToPlan(k, int(qty.value) || 1);
    render();
  };

  const out = [
    h("h2", null, "Plan"),
    h("datalist", { id: "craftable" }, [...nameToKey.keys()].sort().map((n) => h("option", { value: idx.items.get(nameToKey.get(n)).name }))),
    h("div", { class: "controls" }, pick, qty, h("button", { class: "primary", onclick: addPicked }, "Add"),
      state.plan.length ? h("button", { onclick: () => { if (confirm("Clear the whole plan?")) { state.plan = []; save(); render(); } } }, "Clear") : null),
  ];
  if (!state.plan.length) {
    out.push(h("p", { class: "hint" }, "Add items here or from an item's page. The plan works out what to gather, buy and craft, after what you have on hand."));
    return out;
  }

  out.push(h("ul", { class: "list targets" }, state.plan.map((t, i) =>
    h("li", { class: "item-row" },
      h("span", null, itemLink(t.key)),
      h("span", { class: "row-meta" },
        numberInput(t.qty, (n) => {
          if (n) t.qty = n; else state.plan.splice(i, 1);
          save(); render();
        }),
        h("button", { class: "link", title: "Remove", onclick: () => { state.plan.splice(i, 1); save(); render(); } }, "✕"))))));

  const p = expand(idx, state.plan, state);

  // To get: raw first, then parts bought from other crafters.
  const buy = [...p.buy].sort((a, b) => Number(idx.items.get(a[0])?.raw === false) - Number(idx.items.get(b[0])?.raw === false) || itemName(a[0]).localeCompare(itemName(b[0])));
  out.push(h("h3", null, "To gather or buy"),
    buy.length ? h("ul", { class: "list totals" }, buy.map(([k, n]) => {
      const raw = idx.items.get(k)?.raw !== false;
      return h("li", { class: "item-row" },
        h("span", null, h("span", { class: "qty" }, n, "× "), itemLink(k)),
        h("span", { class: "row-meta muted" }, raw ? (k === "wool" ? "or hides" : "") : `from ${craftsMaking(k).join(" or ")}`));
    })) : h("p", { class: "muted" }, "Nothing: you have it all."));

  const crafts = [...p.crafts].map(([id, n]) => [idx.recipes.get(id), n]);
  const order = [...idx.crafts.keys()];
  crafts.sort((a, b) => order.indexOf(a[0].craft) - order.indexOf(b[0].craft) || a[0].level - b[0].level);
  out.push(h("h3", null, "Crafting"),
    h("p", null, `${crafts.reduce((s, [, n]) => s + n, 0)} crafts, fees ${p.fee} gr., about ${duration(p.time)} at novice speed.`),
    h("ul", { class: "list totals" }, crafts.map(([r, n]) =>
      h("li", { class: "item-row " + levelClass(r) },
        h("span", null, h("span", { class: "qty" }, n, "× "), itemLink(key(r.item), r.name),
          r.yield > 1 ? h("span", { class: "muted" }, ` (makes ${n * r.yield})`) : null),
        h("span", { class: "row-meta" }, craftBadge(r))))));

  if (p.usedStock.size) {
    out.push(h("h3", null, "From your stock"),
      h("p", { class: "muted" }, [...p.usedStock].map(([k, n]) => `${n} ${itemName(k)}`).join(", ")));
  }
  if (p.spare.size) {
    out.push(h("h3", null, "Spare after crafting"),
      h("p", { class: "muted" }, [...p.spare].map(([k, n]) => `${n} ${itemName(k)}`).join(", ")));
  }

  out.push(h("h3", null, "Breakdown"),
    h("div", { class: "row" },
      h("button", { onclick: () => { open.clear(); walk(p.roots, (n, path) => n.children.length && open.add(path)); render(); } }, "Expand all"),
      h("button", { onclick: () => { open.clear(); p.roots.forEach((n, i) => open.add(i + "!")); render(); } }, "Collapse all")),
    h("div", { class: "tree" }, p.roots.map((n, i) => treeNode(n, String(i)))));
  return out;
}

function walk(nodes, fn, prefix = "") {
  nodes.forEach((n, i) => {
    const path = prefix ? `${prefix}/${n.key}` : String(i);
    fn(n, path);
    walk(n.children, fn, path);
  });
}

function treeNode(n, path) {
  const kids = n.children.length > 0;
  const isOpen = kids && (open.has(path) || (n.target && !open.has(path + "!")));
  const toggle = () => {
    // A target starts open: "!" marks it collapsed. Expand all may also have
    // opened it explicitly, so collapsing clears that too.
    if (n.target) { if (isOpen) { open.add(path + "!"); open.delete(path); } else open.delete(path + "!"); }
    else if (isOpen) open.delete(path); else open.add(path);
    render();
  };

  const status = [];
  if (n.fromSpare) status.push(h("span", { class: "have" }, `${n.fromSpare} spare`));
  if (n.fromStock) status.push(h("span", { class: "have" }, `${n.fromStock} from stock`));
  if (n.cycle) status.push(h("span", { class: "muted" }, "made from itself: get it"));
  if (n.recipe) {
    if (n.crafts) status.push(h("span", null, `craft ${n.crafts}×`, n.recipe.yield > 1 ? ` → ${n.made}` : ""));
    else status.push(h("span", { class: "muted" }, "covered"));
    status.push(craftBadge(n.recipe));
  } else if (n.short) {
    const raw = !n.options.length;
    status.push(h("span", { class: raw ? "raw-label" : "buy-label" }, raw ? `gather or buy ${n.short}` : `get ${n.short} from ${craftsMaking(n.key).join(" or ")}`));
  } else if (!n.fromSpare && !n.fromStock) {
    status.push(h("span", { class: "muted" }, "covered"));
  }

  // A chooser for how to get the item: another recipe, or buy it. Shown on
  // demand so the tree stays readable; the choice is remembered per item.
  let switcher = null;
  let chooser = null;
  if (n.options.length && !n.cycle && (n.options.length > 1 || !n.target)) {
    const shown = choosing.has(path);
    switcher = h("button", {
      class: "switch" + (shown ? " on" : ""),
      title: "Change how to get it: another recipe, or buy it",
      onclick: () => { if (shown) choosing.delete(path); else choosing.add(path); render(); },
    }, "⇄", n.options.length > 1 ? ` ${n.options.length} ways` : "");
    if (shown) {
      chooser = h("select", {
        class: "chooser",
        onchange: (e) => { state.choices[n.key] = e.target.value; choosing.delete(path); save(); render(); },
      },
      n.options.map((r) => h("option", { value: r.id, selected: n.choice === r.id }, recipeSummary(r))),
      n.target ? null : h("option", { value: "buy", selected: n.choice === "buy" }, "Get it elsewhere (buy or trade)"));
    }
  }

  return h("div", { class: "node" + (n.locked ? " locked" : "") },
    h("div", { class: "node-row" },
      h("button", { class: "twisty", disabled: !kids, onclick: toggle, "aria-label": isOpen ? "Collapse" : "Expand" }, kids ? (isOpen ? "▾" : "▸") : "·"),
      h("span", { class: "qty" }, n.need, "×"), " ", itemLink(n.key, n.name), switcher,
      h("span", { class: "node-status" }, status)),
    chooser ? h("div", { class: "node-choose" }, chooser) : null,
    isOpen ? h("div", { class: "children" }, n.children.map((c) => treeNode(c, `${path}/${c.key}`))) : null);
}

function viewStock() {
  const names = new Map([...idx.items.values()].map((it) => [it.name.toLowerCase(), it.key]));
  const pick = h("input", { list: "all-items", placeholder: "Add an item…", class: "grow" });
  const qty = h("input", { type: "number", min: 1, value: 1, class: "num", inputmode: "numeric" });
  const addPicked = () => {
    const k = names.get(key(pick.value));
    if (!k) { pick.setCustomValidity("Pick an item from the list"); pick.reportValidity(); return; }
    setStock(k, (state.stock[k] || 0) + (int(qty.value) || 1));
    render();
  };
  const rows = Object.entries(state.stock).sort((a, b) => itemName(a[0]).localeCompare(itemName(b[0])));
  return [
    h("h2", null, "On hand"),
    h("p", { class: "muted" }, "What you have counts against the plan. Include what your horse and cart carry: the bench counts those too."),
    h("datalist", { id: "all-items" }, [...idx.items.values()].map((it) => h("option", { value: it.name }))),
    h("div", { class: "controls" }, pick, qty, h("button", { class: "primary", onclick: addPicked }, "Add")),
    rows.length ? h("ul", { class: "list" }, rows.map(([k, n]) =>
      h("li", { class: "item-row" }, itemLink(k),
        h("span", { class: "row-meta" },
          numberInput(n, (v) => { setStock(k, v); render(); }),
          h("button", { class: "link", title: "Remove", onclick: () => { setStock(k, 0); render(); } }, "✕"))))) :
      h("p", { class: "hint" }, "Nothing yet. Add items here or on an item's page."),
    rows.length ? h("button", { onclick: () => { if (confirm("Clear everything on hand?")) { state.stock = {}; save(); render(); } } }, "Clear all") : null,
  ];
}

function viewLevels() {
  const file = h("input", { type: "file", accept: "application/json,.json", class: "hidden", onchange: importData });
  const slots = craftSlots();
  const profs = state.professions.filter((p) => idx.crafts.has(p));
  const taken = idx.view.crafts.filter((c) => state.levels[c.id]);

  const warnings = [];
  if (profs.length > slots) {
    warnings.push(`${state.trades.length} trades leave room for ${slots} profession craft${slots === 1 ? "" : "s"}, but ${profs.length} are ticked.`);
  }
  if (taken.length > MAX_CRAFTS_TAKEN) warnings.push(`${taken.length} crafts taken: at most ${MAX_CRAFTS_TAKEN}.`);
  for (const c of taken) {
    if (!profs.includes(c.id) && state.levels[c.id] > UNPROFESSED_CAP) {
      warnings.push(`${c.name} is at level ${state.levels[c.id]} but isn't ticked as a profession; other crafts stop at ${UNPROFESSED_CAP}.`);
    }
  }

  const toggleTrade = (id) => {
    if (state.trades.includes(id)) state.trades = state.trades.filter((t) => t !== id);
    else if (state.trades.length < MAX_TRADES) state.trades.push(id);
    save(); render();
  };
  const toggleProf = (id, on) => {
    state.professions = on ? [...profs, id] : profs.filter((p) => p !== id);
    save(); render();
  };

  return [
    h("h2", null, "Trades and crafts"),
    h("p", { class: "muted" },
      "Three professions at most, never more than two of either: two trades and one craft, or one trade and two crafts. " +
      `You can take up to ${MAX_CRAFTS_TAKEN} crafts, but only profession crafts go past level ${UNPROFESSED_CAP}. ` +
      "Services (courier, coachman, night watchman, barber-surgeon, thief, merchant) don't count."),
    h("h3", null, "Trades"),
    h("div", { class: "chips" }, TRADES.map(([id, name]) => {
      const on = state.trades.includes(id);
      return h("button", {
        class: "chip" + (on ? " on" : ""),
        disabled: !on && state.trades.length >= MAX_TRADES,
        onclick: () => toggleTrade(id),
      }, on ? "✓ " : "", name);
    })),
    h("p", null,
      `Professions: ${state.trades.length} trade${state.trades.length === 1 ? "" : "s"} + ${profs.length} craft${profs.length === 1 ? "" : "s"} of 3. `,
      h("span", { class: "muted" }, `Room for ${slots} profession craft${slots === 1 ? "" : "s"}.`)),
    warnings.map((w) => h("p", { class: "problem" }, w)),
    h("h3", null, "Crafts"),
    h("ul", { class: "list levels" }, idx.view.crafts.map((c) => {
      const isProf = profs.includes(c.id);
      const lvl = state.levels[c.id] || 0;
      return h("li", { class: "item-row" },
        h("span", null, h("a", { href: "#/browse/" + c.id }, c.name), h("span", { class: "muted" }, ` at ${c.station}`),
          lvl && !isProf ? h("span", { class: "badge", title: `Not a profession, so it stops at level ${UNPROFESSED_CAP}` }, ` stops at ${UNPROFESSED_CAP}`) : null),
        h("span", { class: "row-meta" },
          h("label", { class: "prof" + (isProf ? " on" : "") },
            h("input", {
              type: "checkbox", checked: isProf,
              disabled: !isProf && profs.length >= slots,
              onchange: (e) => toggleProf(c.id, e.target.checked),
            }), " Profession"),
          h("select", {
            onchange: (e) => {
              const n = int(e.target.value);
              if (n) state.levels[c.id] = n; else delete state.levels[c.id];
              save(); render();
            },
          }, Array.from({ length: 11 }, (_, l) =>
            h("option", { value: l, selected: lvl === l }, l ? `Level ${l}` : "Not taken")))));
    })),
    h("h2", null, "Your data"),
    h("p", { class: "muted" }, "Trades, levels, stock, plan, recipe choices, sourcing and commission candidates are kept in this browser. Export them to back up or move to another browser. Notes, flags and XP seen are saved in data/ instead."),
    h("div", { class: "row" },
      h("button", { onclick: exportData }, "Export"),
      h("button", { onclick: () => file.click() }, "Import…"), file,
      h("button", { onclick: () => {
        if (!confirm("Forget your levels, stock, plan and recipe choices?")) return;
        Object.assign(state, normalise({})); save(); render();
      } }, "Reset")),
  ];
}

function exportData() {
  const blob = new Blob([JSON.stringify({ app: "kcd2rp-recipes", version: 1, ...state }, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `kcd2rp-recipes-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importData(e) {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (s.app !== "kcd2rp-recipes") throw new Error("not an export from this app");
    if (!confirm("Replace your levels, stock, plan and recipe choices with the file's?")) return;
    Object.assign(state, normalise(s));
    save(); render();
  } catch (err) {
    alert("Couldn't import: " + err.message);
  } finally {
    e.target.value = "";
  }
}

// ---------- commissions ----------

// defaultMode: XP while a craft is still climbing (below 3, or a profession
// below 10), groschen once it has stopped.
function defaultMode(craftId) {
  const lvl = state.levels[craftId] || 0;
  if (lvl < UNPROFESSED_CAP) return "xp";
  if (state.professions.includes(craftId) && lvl < 10) return "xp";
  return "gr";
}
const DEFAULT_METRIC = { xp: "xpPerGood", gr: "netPerHour" };
const MODE_METRICS = { xp: ["xpPerGood", "xpPerGatherHour", "xpPer100gr", "totalXP"], gr: ["netPerHour", "net"] };
const BOARD_QTY = 12;

function evalOpts() {
  return {
    levels: state.levels, choices: state.choices, sources: effectiveSources(), pay: payFor(),
    tradeOf: (k) => learnedRate(k)?.trade ?? TRADE_OF.get(k),
  };
}

function addCandidate(recipeId, qty = BOARD_QTY) {
  state.candidates.push({ id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, recipe: recipeId, qty, pay: 0, boardXP: 0, bonus: 0 });
  save();
}

function metricText(metric, e) {
  const v = METRICS[metric].get(e);
  if (v === -Infinity) return "—";
  if (v === Infinity) return "∞";
  return fmt(v, metric.startsWith("net") || metric === "totalXP" ? 0 : 2);
}

function viewCommissions(arg) {
  const crafts = idx.view.crafts;
  const pickDefault = () =>
    crafts.find((c) => state.professions.includes(c.id) && state.levels[c.id]) ||
    crafts.find((c) => state.levels[c.id]) || crafts[0];
  const c = idx.crafts.get(arg) || idx.crafts.get(commCraft) || pickDefault();
  if (commCraft !== c.id) { commCraft = c.id; commMode = null; commMetric = null; }
  const mode = commMode || defaultMode(c.id);
  const mine = state.levels[c.id] || 0;

  const mineCands = state.candidates.filter((x) => idx.recipes.get(x.recipe)?.craft === c.id);
  const evals = mineCands.map((x) => ({ c: x, e: evaluate(idx, model, x, evalOpts()) })).filter((x) => x.e);
  // XP per good counts a hide the same as a log; once every candidate's
  // gathering rates are known, rank by the hours instead.
  const ratesKnown = evals.length > 0 && evals.every((x) => !x.e.missing.length);
  const fallback = mode === "xp" && ratesKnown ? "xpPerGatherHour" : DEFAULT_METRIC[mode];
  const metric = commMetric && MODE_METRICS[mode].includes(commMetric) ? commMetric : fallback;
  const ranked = rank(evals.map((x) => x.e), metric);
  const byEval = new Map(evals.map((x) => [x.e, x.c]));

  // Add form: any of the craft's pieces, nearest your level first.
  const pieces = idx.view.recipes.filter((r) => r.craft === c.id && !r.part);
  const near = (r) => Math.abs(r.level - (mine || 1));
  const byName = new Map(pieces.map((r) => [`${r.name} (${r.level})`.toLowerCase(), r.id]));
  const pick = h("input", { list: "comm-pieces", placeholder: "Add a ware from the board…", class: "grow" });
  const qty = h("input", { type: "number", min: 1, value: BOARD_QTY, class: "num", inputmode: "numeric", title: "Quantity on the board" });
  const addPicked = () => {
    const id = byName.get(key(pick.value));
    if (!id) { pick.setCustomValidity("Pick a piece from the list"); pick.reportValidity(); return; }
    addCandidate(id, int(qty.value) || BOARD_QTY);
    render();
  };

  // Suggestions: your level and one below; further down pays almost no XP.
  const taken = new Set(mineCands.map((x) => x.recipe));
  const lvl = mine || 1;
  const sugg = rank(pieces
    .filter((r) => r.level <= lvl && r.level >= lvl - 1 && !taken.has(r.id))
    .map((r) => evaluate(idx, model, { recipe: r.id, qty: BOARD_QTY }, evalOpts())), metric).slice(0, 10);
  // Every piece at your level not yet a candidate, for "+ all", not just the
  // ten suggested.
  const atLevel = pieces.filter((r) => r.level === lvl && !taken.has(r.id));

  return [
    h("div", { class: "chips" }, crafts.map((x) =>
      h("a", { class: "chip" + (x.id === c.id ? " on" : ""), href: "#/commissions/" + x.id }, x.name,
        state.levels[x.id] ? h("span", { class: "muted" }, ` ${state.levels[x.id]}`) : null))),
    h("h2", null, `${c.name} commissions`, h("span", { class: "muted" }, mine ? ` · your level ${mine}` : " · not taken")),
    h("div", { class: "controls" },
      h("div", { class: "chips seg" }, [["xp", "For XP"], ["gr", "For groschen"]].map(([m, label]) =>
        h("button", { class: "chip" + (mode === m ? " on" : ""), onclick: () => { commMode = m; commMetric = null; render(); } }, label))),
      h("label", null, "Rank by ",
        h("select", { onchange: (e) => { commMetric = e.target.value; render(); } },
          MODE_METRICS[mode].map((m) => h("option", { value: m, selected: m === metric }, METRICS[m].label))))),
    h("p", { class: "muted" }, mode === "xp"
      ? "Tick the wares on the board worth a look. Pieces at your level give full XP, one below a third. Gathered goods are what cost the clicking; set how you get each one under Sourcing."
      : "What a commission leaves you with: pay less fees, goods bought, and what gathered goods would have sold for. Without the board's pay, it's estimated (~) from the game's formula."),
    h("datalist", { id: "comm-pieces" }, [...pieces].sort((a, b) => near(a) - near(b) || a.name.localeCompare(b.name))
      .map((r) => h("option", { value: `${r.name} (${r.level})` }))),
    h("div", { class: "controls" }, pick, qty, h("button", { class: "primary", onclick: addPicked }, "Add"),
      mineCands.length ? h("a", { class: "button", href: "#/quote/" + c.id, title: "A price quote for these wares, for a player's commission" }, `Quote (${mineCands.length}) →`) : null),
    ranked.length
      ? ranked.map((e, i) => candidateCard(e, byEval.get(e), i === 0 && ranked.length > 1 && METRICS[metric].get(e) > -Infinity, metric))
      : h("p", { class: "hint" }, "No candidates yet. Add wares from the board above, pick from the suggestions below, or use “+ Commission” on a recipe."),
    h("h3", null, `Suggestions at level ${lvl > 1 ? `${lvl - 1}–${lvl}` : lvl}`, h("span", { class: "muted" }, ` · ×${BOARD_QTY}, by ${METRICS[metric].label.toLowerCase()}`)),
    h("div", { class: "controls" },
      atLevel.length ? h("button", { onclick: () => { atLevel.forEach((r) => addCandidate(r.id)); render(); } },
        `+ all at level ${lvl} (${atLevel.length})`) : null,
      mineCands.length ? h("button", { onclick: () => {
        if (!confirm(`Remove all ${mineCands.length} ${c.name.toLowerCase()} candidates?`)) return;
        const drop = new Set(mineCands);
        state.candidates = state.candidates.filter((x) => !drop.has(x));
        save(); render();
      } }, `Remove all candidates (${mineCands.length})`) : null),
    sugg.length ? h("ul", { class: "list" }, sugg.map((e) =>
      h("li", { class: "item-row " + levelClass(e.recipe) },
        h("span", null, itemLink(key(e.recipe.item), e.recipe.name), h("span", { class: "muted" }, ` ${e.recipe.level}`),
          e.missing.length ? h("span", { class: "muted", title: "Not set under Sourcing: " + e.missing.map(itemName).join(", ") }, " · sources?") : null),
        h("span", { class: "row-meta" },
          h("span", { class: "xp " + (e.basis || "unknown") }, metricText(metric, e)),
          h("button", { class: "link", onclick: () => { addCandidate(e.recipe.id); render(); } }, "+ candidate"))))) :
      h("p", { class: "muted" }, "Nothing more at these levels."),
  ];
}

function candidateCard(e, c, best, metric) {
  const r = e.recipe;
  // Render after Tab has moved focus on, so render() can put it back. The
  // board figures also go to the commission log, for the estimates.
  const upd = (patch) => { Object.assign(c, patch); save(); setTimeout(render); logBoard(c); };
  const est = e.basis !== "seen" ? "~" : "";
  const stat = (m, label, value, title) => h("div", { class: "stat" + (m === metric ? " on" : ""), title }, h("span", { class: "muted" }, label), h("b", null, value));
  const gathering = e.missing.some((k) => (state.sources[k]?.mode || "unset") !== "buy") ? "—" : hoursText(e.gatherH);
  const f = (field) => ({ "data-focus": `cand:${c.id}:${field}` });
  const pm = payFor();
  const card = h("div", { class: "card cand" + (best ? " best" : "") },
    h("div", { class: "card-head" },
      best ? h("span", { class: "star", title: "Best by " + METRICS[metric].label.toLowerCase() }, "★ ") : null,
      h("span", { class: "title" }, itemLink(key(r.item), r.name)), h("span", { class: "yield" }, ` ×${c.qty}`), " ",
      craftBadge(r),
      r.override ? h("span", { class: "badge override" }, "corrected") : null,
      h("span", { class: "card-actions" },
        h("button", { class: "link", onclick: () => {
          const k = key(r.item);
          state.choices[k] = r.id;
          addToPlan(k, c.qty);
          location.hash = "#/plan";
        } }, "→ Plan"),
        h("button", { class: "link subtle", onclick: () => { state.candidates = state.candidates.filter((x) => x !== c); save(); render(); } }, "✕ Remove"))),
    h("div", { class: "controls board" },
      h("label", null, "Qty ", numberInput(c.qty, (n) => n && upd({ qty: n }), f("qty"))),
      h("label", null, "Pay ", decimalInput(c.pay, (n) => upd({ pay: n }), { placeholder: fmt(e.payGiven ? 0 : e.pay), ...f("pay") })),
      h("label", { title: "The XP the board shows for the commission: its bonus on top of what the pieces give at the bench" }, "Board XP ",
        decimalInput(c.boardXP, (n) => upd({ boardXP: n }), { placeholder: fmt(e.bonusXP, 1), ...f("boardXP") })),
      h("label", { title: "The board's waiting + distance bonus, e.g. 20 + 2" }, "Bonus % ",
        decimalInput(c.bonus ? Math.round(c.bonus * 1000) / 10 : 0, (n) => upd({ bonus: n / 100 }), f("bonus")))),
    h("div", { class: "stats" },
      stat("totalXP", "XP (bench + board)", e.xpKnown ? `${est}${fmt(e.totalXP)} (${fmt(e.benchXP)} + ${fmt(e.bonusXP)})` : "?",
        "Crafting the pieces at the bench, plus the commission's bonus XP from the board"),
      stat("xpPerGood", "XP / good", e.xpKnown ? est + metricText("xpPerGood", e) : "?"),
      stat("xpPerGatherHour", "XP / h gathering", metricText("xpPerGatherHour", e)),
      stat("xpPer100gr", "XP / 100 gr.", metricText("xpPer100gr", e)),
      stat(null, "Goods / gathering", `${e.gathered} · ${gathering}`),
      stat(null, "Spent", `${fmt(e.spent)} gr.`),
      stat(null, "Pay", (e.payGiven ? "" : "~") + fmt(e.pay) + " gr.",
        e.payGiven ? "As the board shows it" : e.payBasis === "fitted"
          ? `Estimated from ${pm.boards} boards you've entered`
          : `Rough: some of its goods haven't been on a board you've entered yet (${pm.boards} boards so far)`),
      stat("net", "Net", metricText("net", e) + " gr."),
      stat("netPerHour", "Net / h", metricText("netPerHour", e))),
    saleLine(e),
    h("ul", { class: "inputs" }, e.lines.map((l) => {
      const label = l.mode === "gather" ? (!l.hours ? "gather: rate?" : l.along ? `on the ${itemName(l.along).toLowerCase()} trip` : hoursText(l.hours))
        : l.mode === "buy" ? (l.gr ? `buy ${fmt(l.gr)} gr.` : "buy: price?") : null;
      const title = l.small ? "Fewer than your “buy if under” for it, so bought"
        : l.along ? `${hoursText(l.hours)} on its own, but it comes on the same trip as the ${itemName(l.along).toLowerCase()}, which takes longer` : null;
      const alt = l.alt ? (l.alt.mode === "buy" ? `or buy ${fmt(l.alt.gr)} gr.` : `or gather ${hoursText(l.alt.hours)}`) : null;
      return h("li", { class: e.missing.includes(l.key) ? "missing" : "" },
        h("span", { class: "qty" }, l.qty, "×"), " ", itemLink(l.key),
        label ? h("span", { class: "from", title }, ` ${label}`, l.small ? " (small)" : "") : h("a", { class: "from problem", href: "#/sources" }, " set source"),
        alt ? h("span", { class: "from alt" }, ` · ${alt}`) : null);
    })));
  // Tab runs through the data fields only, left to right and card by card.
  for (const el of card.querySelectorAll("a, button")) el.tabIndex = -1;
  return card;
}

// saleLine compares the commission with selling the same pieces yourself,
// per piece after the inputs' cost: at the market (players, uncertain
// demand) or to a vendor. The market price is editable here.
function saleLine(e) {
  const k = key(e.recipe.item);
  const s = state.sources[k] || {};
  const each = (n) => `${n >= 0 ? "" : "−"}${fmt(Math.abs(n), 1)}`;
  const better = (x) => x && x.net > e.net;
  const market = decimalInput(s.market, (n) => setSource(k, { market: n }), { title: "What players pay you for one at the market", "data-focus": `sale:${e.recipe.id}:market` });
  return h("div", { class: "sale" },
    h("span", null, "Per piece net: ", h("b", null, `commission ${each(e.netPerPiece)}`)),
    h("label", null, " · market ", market, " gr."),
    e.sell.market ? h("b", { class: better(e.sell.market) ? "up" : "" }, ` → ${each(e.sell.market.perPiece)}`) : null,
    e.sell.vendor ? h("span", null, " · vendor ", h("b", { class: better(e.sell.vendor) ? "up" : "" }, each(e.sell.vendor.perPiece)),
      h("span", { class: "muted" }, ` (${fmt(e.sell.vendor.each, 1)} gr.)`)) : null,
    s.date && (s.market || s.sell) ? h("span", { class: "muted" }, ` · prices ${s.date}`) : null);
}

// ---------- quote ----------

// viewQuote prices a craft's candidates as a player-to-player commission.
// Settings sit above the quote, so the quote itself
// can be screenshotted, or its text copied into an in-game letter.
function viewQuote(arg) {
  const c = idx.crafts.get(arg) || idx.crafts.get(commCraft);
  if (!c) return h("p", { class: "hint" }, "No craft picked. Open a craft's commissions and use “Quote”.");
  const qs = state.quote;
  const cands = state.candidates.filter((x) => idx.recipes.get(x.recipe)?.craft === c.id);
  const skip = new Set(qs.skip);
  const margin = qs.margins[qs.basis];
  const q = quote(idx, cands.filter((x) => !skip.has(x.id)), { levels: state.levels, choices: state.choices, sources: state.sources, margin, basis: qs.basis });
  const lines = quoteLines(q, qs.signoff);
  const text = quoteText(lines);
  const font = QUOTE_FONTS.find((f) => f[0] === qs.font) || QUOTE_FONTS[0];
  const setQuote = (patch) => { Object.assign(qs, patch); save(); setTimeout(render); };

  const copy = h("button", { class: "primary", disabled: !q.ready, onclick: async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = "Copied ✓";
    } catch {
      copy.textContent = "Couldn't copy";
    }
    setTimeout(() => { copy.textContent = "Copy text"; }, 1500);
  } }, "Copy text");

  return [
    h("p", null, h("a", { href: "#/commissions/" + c.id }, `← ${c.name} commissions`)),
    h("h2", null, `Quote: ${c.name.toLowerCase()}`),
    !cands.length ? h("p", { class: "hint" }, "No candidates for this craft yet. Add the wares and quantities on the Commissions tab.") : [
      h("div", { class: "controls" },
        h("span", { class: "muted" }, "Materials at "),
        h("div", { class: "chips seg" }, [["market", "market average", "Market gr.: what goods have sold for on average"],
          ["buy", "best buy", "Buy gr.: the cheapest listing to buy from"]].map(([b, label, title]) =>
          h("button", { class: "chip" + (qs.basis === b ? " on" : ""), title, onclick: () => setQuote({ basis: b }) }, label))),
        h("label", { title: "A share of the whole job's value (materials + bench fees), added to both prices. Each materials setting keeps its own margin." }, "Margin % ",
          decimalInput(margin, (n) => setQuote({ margins: { ...qs.margins, [qs.basis]: n } }), { placeholder: "0", "data-focus": "quote:margin:" + qs.basis })),
        copy),
      h("ul", { class: "list quote-pick" }, cands.map((x) => {
        const r = idx.recipes.get(x.recipe);
        return h("li", null, h("label", null,
          h("input", { type: "checkbox", checked: !skip.has(x.id), onchange: (e) => {
            setQuote({ skip: e.target.checked ? qs.skip.filter((id) => id !== x.id) : [...qs.skip, x.id] });
          } }),
          ` ${x.qty} × `, itemLink(key(r.item), r.name), h("span", { class: "muted" }, ` ${r.level}`)));
      })),
      q.ready ? h("p", { class: "muted" },
        `Materials ${fmt(q.materials)} gr. (${q.basis === "buy" ? "best buy" : "market average"}) · bench fees ${fmt(q.bench)} gr. · margin ${fmt(q.marginGr)} gr. (${fmt(margin, 1)}%)`) : null,
      // Guard: no quote until every ware has a market price and every
      // material the price the chosen basis uses. Each gap can be filled
      // right here (saved to Sourcing).
      q.items.length && q.missing.length ? h("div", { class: "quote-guard" },
        h("p", { class: "problem" }, `Prices needed for ${q.missing.length} ${q.missing.length === 1 ? "item" : "items"} before the quote can be made:`),
        h("ul", { class: "list" }, q.missing.map((m) => h("li", null,
          h("label", null, itemLink(m.key, itemName(m.key).toLowerCase()), ` ${m.field === "buy" ? "buy" : "market"} `,
            decimalInput(state.sources[m.key]?.[m.field], (n) => setSource(m.key, { [m.field]: n }), { placeholder: "gr.", "data-focus": `quote:${m.field}:${m.key}` }),
            m.ware ? h("span", { class: "muted" }, " (ware)") : null))))) : null,
      h("label", null, "Letter font ",
        h("select", { onchange: (e) => setQuote({ font: e.target.value }) },
          QUOTE_FONTS.map(([id, label]) => h("option", { value: id, selected: id === font[0] }, label)))),
      h("label", { class: "signoff" }, "Sign-off ",
        h("textarea", { rows: 2, "data-focus": "quote:signoff", onchange: (e) => setQuote({ signoff: e.target.value }) }, qs.signoff)),
      !q.items.length ? h("p", { class: "hint" }, "Tick at least one ware to quote.")
        : q.ready ? h("div", { class: "quote", style: `font-family: ${font[2]}; font-size: ${font[3]}` },
          lines.map((l) => h("div", { class: "q-" + l.kind }, l.t, l.aside ? h("i", null, " " + l.aside) : null)))
        : null,
    ],
  ];
}

// ---------- sourcing ----------

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local

// Crafted goods, kitchen goods and relics can't be gathered: rows saved
// before that was the default (no rate given) get a gather rate of 0.
// A rate you typed is kept.
function craftedCantGather() {
  let changed = false;
  for (const [k, s] of Object.entries(state.sources)) {
    if (notGatherable(k) && !s.rate && !s.noGather) {
      s.noGather = true;
      if (s.mode === "gather") s.mode = "buy";
      changed = true;
    }
  }
  if (changed) save();
}

// sourceWith is a good's sourcing row with patch applied, dated.
function sourceWith(k, patch, date = today()) {
  // A new good you can't gather (a crafted one, or a fish if you're no
  // fisher) starts as bought with a gather rate of 0, and a farmer's good
  // outside the trade starts as bought (the village fields need it).
  const t = TRADE_OF.get(k);
  const fresh = !canGather(k) ? { mode: "buy", noGather: true }
    : t === "farmer" && !state.trades.includes(t) ? { mode: "buy" } : {};
  const s = { mode: "gather", rate: 0, noGather: false, buy: 0, sell: 0, market: 0, buyBelow: 0, ...fresh, ...state.sources[k], ...patch, date };
  if (patch.mode === "gather") s.noGather = false; // choosing Gather says you can
  if (s.noGather) { s.rate = 0; if (s.mode === "gather") s.mode = "buy"; }
  return s;
}

function setSource(k, patch) {
  if (patch == null) delete state.sources[k];
  else state.sources[k] = sourceWith(k, patch);
  save();
  // After Tab has moved focus on, so render() can put it back on the field
  // that now has it: bulk entry tabs along a row without losing its place.
  setTimeout(render);
}

// Your own trade's goods are suggested for gathering.
function modeButtons(k) {
  return MODES.map(([m, l]) =>
    h("button", {
      class: "chip" + (m === "gather" && state.trades.includes(TRADE_OF.get(k)) ? " on" : ""),
      disabled: m === "gather" && !canGather(k),
      title: m === "gather" && !canGather(k)
        ? (TRADE_OF.has(k) ? `Only a ${tradeName(TRADE_OF.get(k))} can gather it.` : OTHER_SOURCE[k]?.[2] ?? "It's crafted, not gathered.") : null,
      onclick: () => setSource(k, { mode: m }),
    }, l));
}

// Gather rate: empty is "not known yet" (or your trips' rate, shown greyed),
// 0 is "can't gather it". A rate you type wins over the trips'.
function rateCell(k, s) {
  const learned = learnedRate(k);
  const input = h("input", {
    type: "number", min: 0, step: "any", inputmode: "decimal", class: "num",
    value: s.noGather ? "0" : s.rate || "",
    placeholder: learned ? fmt(learned.rate, 1) : null,
    "data-focus": `src:${k}:rate`,
    title: learned && !s.rate && !s.noGather ? `${fmt(learned.rate, 1)} an hour from your trips. Type a rate to use your own instead.`
      : "Units you gather an hour. 0: you can't gather it. Empty: your trips' rate, if any, else not known yet.",
    onfocus: (e) => e.target.select(),
    onchange: (e) => {
      const raw = e.target.value.trim();
      if (raw === "") setSource(k, { rate: 0, noGather: false });
      else if (num(raw) === 0) setSource(k, { rate: 0, noGather: true });
      else setSource(k, { rate: num(raw), noGather: false });
    },
  });
  if (s.mode === "gather" && !s.rate && !learned) input.classList.add("need");
  if (s.noGather) input.classList.add("cant");
  return h("td", null, input);
}

// A field the usual way needs is marked when empty.
function sourceField(k, s, f, need) {
  const attrs = { "data-focus": `src:${k}:${f}` };
  const input = f === "buyBelow"
    ? numberInput(s[f], (n) => setSource(k, { [f]: n }), attrs)
    : decimalInput(s[f], (n) => setSource(k, { [f]: n }), attrs);
  if (need && !s[f]) input.classList.add("need");
  return h("td", null, input);
}

// sourceTable edits the figures for each [key, source] row. withName shows
// the item column (the item page leaves it out: it's the page's own item).
const MODES = [["gather", "gather"], ["buy", "buy"]];

// The explanations live in the column headings' tooltips and the chips'.
// Tab runs left to right through the figures only, row after row, for bulk
// entry: the name, the select and ✕ are left out of it.
function sourceTable(rows, { withName = true } = {}) {
  const noTab = (el) => { el.tabIndex = -1; return el; };
  return h("table", { class: "sources" },
    h("thead", null, h("tr", null,
      withName ? h("th", null, "Item") : null,
      h("th", { title: "How you normally get it: gather or buy" }, "Usually"),
      h("th", { title: "Units you gather an hour. 0: you can't gather it. Empty: your gathering trips' rate, if any, else not known yet." }, "Gather /h"),
      h("th", { title: "What you pay for it locally" }, "Buy gr."),
      h("th", { title: "What a vendor pays you. Using what you gathered costs the better of this and the market price. Commission pay counts gathered goods at this price." }, "Vendor gr."),
      h("th", { title: "What players pay you at the market. For things you craft, the Commissions tab compares it with the commission." }, "Market gr."),
      h("th", { title: "Buy instead of gathering when you need fewer than this (needs a buy price)" }, "Buy if under"), h("th"))),
    h("tbody", null, rows.map(([k, s]) =>
      h("tr", null,
        withName ? h("td", { class: "name" }, noTab(itemLink(k)), sourceChips(k),
          s.date ? h("span", { class: "muted date" }, ` ${s.date}`) : null) : null,
        h("td", { class: withName ? "" : "name" }, noTab(h("select", { onchange: (e) => setSource(k, { mode: e.target.value }) },
          MODES.map(([v, l]) => h("option", { value: v, selected: s.mode === v }, l))))),
        rateCell(k, s),
        // A crafted good is usually priced to sell; its buy price only
        // matters when a commission needs it, and the card says so then.
        sourceField(k, s, "buy", (s.mode === "buy" || s.buyBelow > 0) && idx.items.get(k)?.raw !== false),
        sourceField(k, s, "sell", false),
        sourceField(k, s, "market", false),
        sourceField(k, s, "buyBelow", false),
        h("td", null, noTab(h("button", { class: "link", title: "Remove", onclick: () => setSource(k, null) }, "✕")))))));
}

// priceBlock is the item page's Prices section.
function priceBlock(k) {
  const s = state.sources[k];
  return [
    h("h3", null, "Prices", s?.date ? h("span", { class: "muted" }, ` · as of ${s.date}`) : null, sourceChips(k)),
    s ? sourceTable([[k, s]], { withName: false })
      : h("p", { class: "muted" }, "No prices yet. ",
        h("button", { class: "link", onclick: () => setSource(k, {}) }, "+ Add prices"),
        " (gather rate, buy, vendor and market prices; also on the ", h("a", { href: "#/sources" }, "Sourcing"), " tab)"),
  ];
}

// ---------- market snapshot ----------

let marketNote = null; // the last import's outcome: {ok} or {error}
let marketAddAll = false;

// importMarket reads a market snapshot file (the account page's JSON, its
// "account" block emptied) into the Sourcing prices: buy, vendor and market,
// where the snapshot has them, dated with the snapshot. Gather rates, the
// usual method and "buy if under" are left as they are.
async function importMarket(file) {
  try {
    let json;
    try { json = JSON.parse(await file.text()); } catch { throw new Error("That file isn't JSON."); }
    const snap = marketOf(json);
    const date = new Date(snap.saved || file.lastModified).toLocaleDateString("en-CA");
    const { prices: found, unknown } = prices(snap, (n) => (idx.items.has(key(n)) ? key(n) : null));
    let updated = 0, added = 0;
    for (const [k, p] of found) {
      const had = !!state.sources[k];
      if (!had && !marketAddAll) continue;
      state.sources[k] = sourceWith(k, p, date);
      if (had) updated++; else added++;
    }
    save();
    marketNote = { ok: `${snap.worldName ? `${snap.worldName}, s` : "S"}napshot of ${date}: ${updated} updated, ${added} added` +
      (marketAddAll ? "" : `, ${found.size - updated} more priced but not tracked`) +
      `. ${unknown.length} goods no recipe uses were skipped.` };
  } catch (e) {
    marketNote = { error: e.message };
  }
  render();
}

function marketImport() {
  const input = h("input", { type: "file", accept: ".json,application/json", class: "hidden",
    onchange: (e) => { const f = e.target.files[0]; if (f) importMarket(f); } });
  return h("div", { class: "controls market-import" },
    h("button", { title: "The JSON behind account.kcdroleplay.com/#/market, with its account block emptied. Fills Buy (lowest listing), Vendor (instant sale) and Market (average sale).",
      onclick: () => input.click() }, "Load market snapshot…"), input,
    h("label", null, h("input", { type: "checkbox", checked: marketAddAll, onchange: (e) => { marketAddAll = e.target.checked; } }),
      " also add goods not tracked yet"),
    marketNote ? h("span", { class: marketNote.error ? "problem" : "muted" }, marketNote.error || marketNote.ok) : null);
}

function viewSources() {
  const names = new Map([...idx.items.values()].map((it) => [it.name.toLowerCase(), it.key]));
  const pick = h("input", { list: "all-items", placeholder: "Add an input…", class: "grow" });
  const modeSel = h("select", null, MODES.map(([v, l]) => h("option", { value: v }, l)));
  const addPicked = () => {
    const k = names.get(key(pick.value));
    if (!k) { pick.setCustomValidity("Pick an item from the list"); pick.reportValidity(); return; }
    // Asking to gather what you can't gather adds it as bought instead.
    setSource(k, modeSel.value === "gather" && !canGather(k) ? {} : { mode: modeSel.value });
  };

  const missing = new Map();
  for (const c of state.candidates) {
    const e = evaluate(idx, model, c, evalOpts());
    for (const k of e?.missing || []) if (!state.sources[k]) missing.set(k, (missing.get(k) || 0) + 1);
  }
  const rows = Object.entries(state.sources).sort((a, b) => itemName(a[0]).localeCompare(itemName(b[0])));

  return [
    h("h2", null, "Sourcing"),
    missing.size ? [
      h("h3", null, "Used by your candidates, not set yet"),
      h("ul", { class: "list sources-missing" }, [...missing.keys()].map((k) =>
        h("li", { class: "item-row" }, h("span", { class: "name" }, itemLink(k), sourceChips(k)), h("span", { class: "row-meta" }, modeButtons(k))))),
    ] : null,
    h("datalist", { id: "all-items" }, [...idx.items.values()].map((it) => h("option", { value: it.name }))),
    h("div", { class: "controls" }, pick, modeSel, h("button", { class: "primary", onclick: addPicked }, "Add")),
    marketImport(),
    rows.length ? sourceTable(rows) :
      h("p", { class: "hint" }, "Nothing yet. Add the basic inputs you use, with your local prices."),
  ];
}

// ---------- gathering ----------

const ACTIVITY = { woodcutter: "woodcutting", miner: "mining", herbalist: "herb picking", fisher: "fishing", hunter: "hunting", farmer: "farming" };
// Places with goods of their own, gathered only there: a trip of their own,
// so the trade's other trips don't count zeroes against the good. Charcoal
// comes about one load in four at a charcoal wood (the colliers' clearings,
// and the woodlot nearest each) and nowhere else (wiki /gathering/).
const SITES = { charcoal: { trade: "woodcutter", name: "at a charcoal wood", goods: ["charcoal"] } };
const SITE_OF = new Map(Object.entries(SITES).flatMap(([s, x]) => x.goods.map((k) => [k, s])));
const groupName = (g) => {
  const [, t, site, am] = g.match(/^([^@:]+)(?:@([^:]+))?(:amateur)?$/);
  return ACTIVITY[t] + (site ? " " + SITES[site].name : "") + (am ? " (amateur)" : "");
};

// tripKinds: your own trades (and their sites), then those an amateur can
// take up.
function tripKinds() {
  return TRADES.flatMap(([t]) => state.trades.includes(t)
    ? [{ trade: t, amateur: false }, ...Object.entries(SITES).filter(([, x]) => x.trade === t).map(([site]) => ({ trade: t, amateur: false, site }))]
    : AMATEUR[t] ? [{ trade: t, amateur: true }] : []);
}

// tripGoods: a field for each good the trade gives (an amateur's without the
// trade-only ones; a site's own goods only at the site, and first), then any
// other good added on the trip.
function tripGoods(t) {
  const site = SITES[t.site]?.goods || [];
  const base = [...site, ...(GATHERED_BY[t.trade] || []).filter((k) => !SITE_OF.has(k))]
    .filter((k) => idx.items.has(k) && !(t.amateur && TRADE_ONLY.has(k)));
  return [...base, ...Object.keys(t.counts || {}).filter((k) => !base.includes(k))];
}

const tripSeconds = (t) => (t.seconds || 0) + (t.status === "running" ? (Date.now() - t.runningSince) / 1000 : 0);

function clock(s) {
  s = Math.floor(s);
  const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = s % 60;
  return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

// The running trip's clock ticks without a re-render, so typing isn't lost.
function tickClocks() {
  for (const el of document.querySelectorAll("[data-clock]")) {
    const t = trips.find((x) => x.id === el.dataset.clock);
    if (t) el.textContent = clock(tripSeconds(t));
  }
}

// Only one trip runs at a time: starting or resuming one pauses the other.
function pausedNow(t) {
  if (t.status !== "running") return t;
  const { runningSince, ...rest } = t;
  return { ...rest, status: "paused", seconds: tripSeconds(t) };
}

// patchTrip changes a trip as it is now, not as a page drawn earlier had it:
// two fields typed in quick succession both keep their figures.
function patchTrip(id, fn) {
  const cur = trips.find((x) => x.id === id);
  if (!cur) return;
  const next = fn(cur);
  setTrips({ trips: trips.map((x) => (x.id === id ? next : x)) });
  return putTrip(next);
}

async function pauseRunning(except) {
  for (const t of trips.filter((x) => x.status === "running" && x.id !== except)) await patchTrip(t.id, pausedNow);
}

async function startTrip(kind) {
  await pauseRunning();
  const now = Date.now();
  const t = { id: `t${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...kind, status: "running", started: now, runningSince: now, seconds: 0, counts: {} };
  setTrips({ trips: [...trips, t] });
  await putTrip(t);
}

async function resumeTrip(id) {
  await pauseRunning(id);
  await patchTrip(id, (t) => ({ ...t, status: "running", runningSince: Date.now() }));
}

// addStock puts gathered goods on hand (or takes them off, never below 0).
function addStock(k, n) {
  if (n) setStock(k, Math.max(0, (state.stock[k] || 0) + n));
}

// Stopping records every field: an empty one is 0, as "none this time" is
// part of the rate. What was gathered goes on hand.
function stopTrip(id) {
  const t = trips.find((x) => x.id === id);
  // Already logged: a double-click mustn't add the goods twice.
  if (!t || t.status === "done") return;
  const counts = Object.fromEntries(tripGoods(t).map((k) => [k, t.counts?.[k] || 0]));
  for (const [k, n] of Object.entries(counts)) addStock(k, n);
  patchTrip(id, (c) => ({ ...pausedNow(c), status: "done", ended: Date.now(), counts }));
}

// Correcting a logged trip's count corrects what's on hand by the difference.
function setCount(id, k, n) {
  const t = trips.find((x) => x.id === id);
  if (t?.status === "done") addStock(k, n - (t.counts?.[k] || 0));
  return patchTrip(id, (c) => ({ ...c, counts: { ...c.counts, [k]: n } }));
}

function tripFields(t) {
  return h("div", { class: "trip-goods" }, tripGoods(t).map((k) =>
    h("label", null, h("span", { class: "good" }, itemName(k)),
      numberInput(t.counts?.[k], (n) => setCount(t.id, k, n), { "data-focus": `trip:${t.id}:${k}` }))));
}

// addGood: a good met on the trip that its trade doesn't list.
function addGood(t) {
  const names = new Map([...idx.items.values()].filter((it) => it.raw).map((it) => [it.name.toLowerCase(), it.key]));
  const pick = h("input", { list: "raw-items", placeholder: "+ another good", class: "grow" });
  const add = () => {
    const k = names.get(key(pick.value));
    if (!k) { pick.setCustomValidity("Pick a good from the list"); pick.reportValidity(); return; }
    patchTrip(t.id, (c) => (k in (c.counts || {}) ? c : { ...c, counts: { ...c.counts, [k]: 0 } }));
  };
  pick.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  return h("div", { class: "controls" }, pick, h("button", { onclick: add }, "Add"));
}

function activeTripCard(t) {
  const running = t.status === "running";
  const card = h("div", { class: "card trip " + t.status },
    h("div", { class: "card-head" },
      h("span", { class: "title" }, groupName(tripGroup(t))),
      h("span", { class: `badge ${t.status}` }, t.status),
      h("span", { class: "clock", "data-clock": t.id }, clock(tripSeconds(t))),
      h("span", { class: "card-actions" },
        running ? h("button", { onclick: () => patchTrip(t.id, pausedNow) }, "Pause")
          : h("button", { onclick: () => resumeTrip(t.id) }, "Resume"),
        h("button", { class: "primary", title: "Stop the clock, log the trip (empty fields count as 0) and put what you gathered on hand", onclick: () => stopTrip(t.id) }, "Stop & log"),
        h("button", { class: "link", onclick: () => confirm("Discard this trip without logging it?") && putTrip({ id: t.id, remove: true }) }, "✕ Discard"))),
    tripFields(t),
    addGood(t));
  for (const el of card.querySelectorAll("button")) el.tabIndex = -1;
  return card;
}

function tripLogRow(t) {
  const when = new Date(t.started);
  const got = tripGoods(t).filter((k) => t.counts[k] > 0).map((k) => `${t.counts[k]} ${itemName(k).toLowerCase()}`);
  if (editingTrip === t.id) {
    const card = h("div", { class: "card trip" },
      h("div", { class: "card-head" },
        h("span", { class: "title" }, groupName(tripGroup(t))), " ",
        h("span", { class: "muted" }, when.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })),
        h("label", { class: "card-actions" }, "Minutes ",
          decimalInput(Math.round(t.seconds / 6) / 10, (n) => n > 0 && patchTrip(t.id, (c) => ({ ...c, seconds: n * 60 })), { "data-focus": `trip:${t.id}:minutes` })),
        h("span", { class: "card-actions" }, h("button", { onclick: () => { editingTrip = null; render(); } }, "Done"))),
      tripFields(t),
      addGood(t));
    for (const el of card.querySelectorAll("button")) el.tabIndex = -1;
    return h("li", null, card);
  }
  return h("li", { class: "item-row" },
    h("span", null, groupName(tripGroup(t)), h("span", { class: "muted" }, ` ${when.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · ${hoursText(t.seconds / 3600)}`),
      h("div", { class: "muted small" }, got.join(", ") || "nothing")),
    h("span", { class: "row-meta" },
      h("button", { class: "link", onclick: () => { editingTrip = t.id; render(); } }, "edit"),
      h("button", { class: "link", title: "Delete this trip (what's on hand stays as it is)", onclick: () => confirm("Delete this trip from the log? What's on hand stays as it is.") && putTrip({ id: t.id, remove: true }) }, "✕")));
}

function ratesBlock() {
  if (!tripStats.size) return null;
  return [
    h("h3", { title: `Each good: total gathered over total time, across the last ${TRIP_WINDOW} trips of a kind, the latest ${TRIP_RECENT} counting double` }, "Rates from your trips"),
    [...tripStats].map(([g, st]) => h("div", { class: "card" },
      h("div", { class: "card-head" }, h("span", { class: "title" }, groupName(g)),
        h("span", { class: "muted" }, ` · last ${st.trips} trip${st.trips > 1 ? "s" : ""}, ${hoursText(st.hours)}`)),
      h("table", { class: "rates" },
        h("thead", null, h("tr", null, h("th", null, "good"), h("th", null, "/h"), h("th", null, "gathered"), h("th", null, "on trips"))),
        h("tbody", null, [...st.goods].sort((a, b) => b[1].rate - a[1].rate).map(([k, x]) =>
          h("tr", { class: x.got ? "" : "muted" }, h("td", { class: "name" }, itemLink(k)),
            h("td", null, fmt(x.rate, x.rate < 10 ? 2 : 1)), h("td", null, x.got), h("td", null, `${x.seen} of ${st.trips}`))))))),
  ];
}

function viewGathering() {
  const kinds = tripKinds();
  const sel = h("select", null, kinds.map((k, i) => h("option", { value: i }, groupName(tripGroup(k)))));
  const active = trips.filter((t) => t.status !== "done").sort((a, b) => (a.status === "running" ? -1 : b.status === "running" ? 1 : b.started - a.started));
  const done = trips.filter((t) => t.status === "done").sort((a, b) => b.ended - a.ended);
  return [
    h("h2", null, "Gathering"),
    h("datalist", { id: "raw-items" }, [...idx.items.values()].filter((it) => it.raw).map((it) => h("option", { value: it.name }))),
    h("div", { class: "controls" }, sel,
      h("button", { class: "primary", title: "Starts the clock; a running trip is paused", onclick: () => startTrip(kinds[sel.value]) }, "Start trip")),
    active.map(activeTripCard),
    ratesBlock(),
    h("h3", null, `Trip log (${done.length})`),
    done.length ? h("ul", { class: "list" }, done.map(tripLogRow))
      : h("p", { class: "muted" }, "No trips logged yet."),
  ];
}

// ---------- feedback ----------

function noteTargetLink(target) {
  const [kind, ...rest] = target.split(":");
  const id = rest.join(":");
  if (kind === "item") return itemLink(id);
  const r = idx.recipes.get(id);
  return r ? [itemLink(key(r.item), r.name), h("span", { class: "muted" }, ` ${craftName(r.craft)} ${r.level}`)] : h("span", { class: "muted" }, id);
}

function viewFlags() {
  const v = idx.view;
  const corrected = v.recipes.filter((r) => r.override);
  const noteRows = Object.entries(notes).sort((a, b) => b[1].date.localeCompare(a[1].date));
  const xpRows = Object.entries(xpObs).filter(([id]) => idx.recipes.has(id));
  return [
    h("h2", null, "Feedback"),
    h("p", { class: "muted" }, "Flags, notes, XP seen and commission boards are saved in data/ (flags.json, notes.json, xp.json, commissions.json), for turning into corrections and better estimates."),
    h("h3", null, `Flags (${flags.size})`),
    flags.size ? [...flags.values()].map((f) => {
      const r = f.seen;
      return h("div", { class: "card" },
        h("div", { class: "card-head" }, itemLink(key(r.item), r.name), " ", h("span", { class: "muted" }, `${craftName(r.craft)} ${r.level} · ${f.date}`)),
        h("p", null, f.note || h("span", { class: "muted" }, "no note")),
        h("p", { class: "muted" }, "Showed: ", needsText(r), ` → ×${r.yield}`),
        h("button", { class: "link", onclick: () => clearFlag(f.recipe) }, "clear"));
    }) : h("p", { class: "hint" }, "No flags. Use “Doesn't match the game?” on a recipe to add one."),
    h("h3", null, `Notes (${noteRows.length})`),
    noteRows.length ? h("ul", { class: "list" }, noteRows.map(([t, n]) =>
      h("li", { class: "note-row" }, h("span", null, noteTargetLink(t)), " ", h("span", { class: "muted" }, `(${n.date})`),
        h("div", null, n.text)))) :
      h("p", { class: "muted" }, "No notes. Use “✎ Note” on a recipe or an item."),
    h("h3", null, `XP seen in game (${xpRows.length})`),
    xpRows.length ? h("ul", { class: "list" }, xpRows.map(([id, o]) => {
      const r = idx.recipes.get(id);
      return h("li", { class: "item-row" },
        h("span", null, itemLink(key(r.item), r.name), h("span", { class: "muted" }, ` ${craftName(r.craft)} ${r.level}`)),
        h("span", { class: "row-meta" }, `${fmt(o.xp, 2)} XP at level ${o.atLevel}`, h("span", { class: "muted" }, ` ${o.source}, ${o.date}`),
          h("button", { class: "link", title: "Forget", onclick: () => putXP(id, 0, 0) }, "✕")));
    })) : h("p", { class: "muted" }, "None yet. Use “+ XP seen in game” on a recipe."),
    h("h3", null, `Commission boards entered (${boardLog.length})`),
    boardLog.length ? h("ul", { class: "list" }, [...boardLog].sort((a, b) => b.date.localeCompare(a.date)).map((b) => {
      const r = idx.recipes.get(b.recipe);
      return h("li", { class: "item-row" },
        h("span", null, r ? itemLink(key(r.item), r.name) : b.recipe, ` ×${b.qty}`, h("span", { class: "muted" }, r ? ` ${craftName(r.craft)} ${b.atLevel}` : "")),
        h("span", { class: "row-meta" }, `${fmt(b.pay)} gr. · ${fmt(b.boardXP)} XP · +${fmt(b.bonus * 100)}%`, h("span", { class: "muted" }, ` ${b.date}`),
          h("button", { class: "link", title: "Forget this board", onclick: () => postBoard({ id: b.id }) }, "✕")));
    })) : h("p", { class: "muted" }, "None yet. Pay and board XP typed into a commission card are kept here."),
    v.problems.length ? [h("h3", null, "Correction problems"), h("ul", { class: "list" }, v.problems.map((p) => h("li", { class: "problem" }, p)))] : null,
    h("h3", null, `Corrections in effect (${corrected.length + v.removed.length})`),
    corrected.length || v.removed.length ? h("ul", { class: "list" },
      [...corrected, ...v.removed].map((r) => h("li", { class: "item-row" },
        itemLink(key(r.item), r.name),
        h("span", { class: "row-meta" }, h("span", { class: "badge override" }, r.override.kind), " ", r.override.reason)))) :
      h("p", { class: "muted" }, "None: every recipe is as the wiki has it."),
  ];
}

// ---------- shell ----------

function updateNav() {
  const set = (id, n) => { const el = $(id); if (el) el.textContent = n ? ` ${n}` : ""; };
  set("#n-plan", state.plan.length);
  set("#n-stock", Object.keys(state.stock).length);
  set("#n-comm", state.candidates.length);
  set("#n-gather", trips.filter((t) => t.status !== "done").length);
  set("#n-flags", flags.size + Object.keys(notes).length);
}

function render() {
  if (!idx) return;
  const [, route = "", arg = ""] = location.hash.match(/^#\/([^/]*)\/?(.*)$/) || [];
  const views = {
    "": () => viewHome(),
    item: () => viewItem(decodeURIComponent(arg)),
    browse: () => viewBrowse(arg),
    plan: viewPlan,
    commissions: () => viewCommissions(arg),
    quote: () => viewQuote(arg),
    sources: viewSources,
    gathering: viewGathering,
    stock: viewStock,
    levels: viewLevels,
    flags: viewFlags,
  };
  for (const a of document.querySelectorAll("nav a")) {
    a.classList.toggle("on", a.dataset.route === (route === "quote" ? "commissions" : route));
  }
  const y = window.scrollY;
  const active = document.activeElement;
  const focused = active?.dataset?.focus; // a field to keep focus on
  // Typing not yet committed (a field saves on change): a redraw from a
  // background save mustn't throw it away.
  const typing = focused && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") && active.value !== active.defaultValue
    ? { value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;
  const sameView = render.lastHash === location.hash;
  $("main").replaceChildren(...[(views[route] || views[""])()].flat(Infinity).filter(Boolean));
  if (sameView) window.scrollTo(0, y);
  else window.scrollTo(0, 0);
  render.lastHash = location.hash;
  if (focused) {
    const el = document.querySelector(`[data-focus="${CSS.escape(focused)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (typing && sameView) {
        el.value = typing.value;
        // Number fields have no caret position to restore; the browser
        // leaves it at the end of the restored text.
        if (typing.start != null) try { el.setSelectionRange(typing.start, typing.end); } catch { /* not a text field */ }
      } else el.select?.();
    }
  }
}

async function start() {
  const q = $("#q");
  q.addEventListener("input", () => {
    query = q.value;
    if (location.hash && location.hash !== "#/") location.hash = "#/";
    else render();
  });
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = search(query)[0];
      if (first) location.hash = itemHref(first.key);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      e.preventDefault();
      q.focus();
      q.select();
    }
  });
  window.addEventListener("hashchange", render);
  window.addEventListener("storage", (e) => {
    if (e.key === STORE) { Object.assign(state, loadState()); updateNav(); render(); }
  });

  try {
    const [view, fl, nt, xp, cm, tr] = await Promise.all([
      api("GET", "/api/data"), api("GET", "/api/flags"), api("GET", "/api/notes"), api("GET", "/api/xp"),
      api("GET", "/api/commissions"), api("GET", "/api/trips"),
    ]);
    idx = index(view);
    craftedCantGather();
    notes = nt.notes;
    boardLog = cm.entries;
    setTrips(tr);
    setInterval(tickClocks, 1000);
    setXP(xp); // before the first render: recipe cards show XP
    setFlags(fl);
    $("#fetched").textContent = `wiki ${view.fetched}`;
    updateNav();
    render();
  } catch (e) {
    $("main").replaceChildren(h("p", { class: "problem" }, "Couldn't load the recipes: " + e.message));
  }
}

start();
