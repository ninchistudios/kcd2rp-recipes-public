// Run from the project root: node --test internal/web/jstest/
// The fixtures copy the shape of the account page's JSON, with made-up
// values and no account details.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isEmpty, marketOf, prices } from "../static/market.js";

const KNOWN = new Set(["logs", "pine resin", "iron ore", "hides", "egg", "carrots", "steel", "leather", "broken axe"]);
const known = (name) => (KNOWN.has(name.trim().toLowerCase()) ? name.trim().toLowerCase() : null);

const realm = {
  world: "voice",
  market: [
    { id: "logs", name: "logs", price: 2.6, buy: 6, wanted: false },
    { id: "resin", name: "pine resin", price: 3.9, buy: 9, wanted: false },
    { id: "ore", name: "iron ore", price: 2.2, buy: 8, wanted: false },
    { id: "hide", name: "hides", price: 10, buy: 15, wanted: false },
    { id: "carrot", name: "carrots", price: 6, buy: 9, wanted: false },
    { id: "steel", name: "steel", price: 18, wanted: false },
    { id: "seedcarrot", name: "carrot seed", price: 1, buy: 2, wanted: false },
  ],
  auction: {
    houses: [{ id: 1, name: "Auction house of Suchdol", fee: 20, open: 311 }],
    items: [
      { item: "good:logs", name: "logs", low: 4, qty: 10653, at: 16, sold: 2415, avg: 6, order: 3, instant: 1 },
      { item: "good:resin", name: "Kiefernharz", low: 8, qty: 1199, at: 15, sold: 1007, avg: 9, order: 7, instant: 5 },
      { item: "good:ore", name: "Eisenerz", low: 4, qty: 11959, at: 14, sold: 3071, avg: 5, order: 5, instant: 2 },
      { item: "good:hide", name: "hides", low: 10, qty: 3999, at: 16, sold: 2772, avg: 12, order: 8, instant: 3 },
      { item: "carrot", name: "Carrot", low: null, qty: 0, at: 0, sold: 0, avg: null, order: 1, instant: 0 },
      { item: "good:carrot", name: "carrots", low: 2, qty: 312, at: 7, sold: 31, avg: 5, order: null, instant: 1 },
      { item: "b7ee311c-736b-4f7c-987b-8431ce3b5600", name: "Carrot", low: 1, qty: 31, at: 6, sold: 16, avg: 2, order: null, instant: 0 },
      { item: "7ae2e77b-bdae-46cb-b6ac-f532cf225748", name: "Egg", low: 1, qty: 612, at: 10, sold: 73, avg: 4, order: null, instant: 0 },
      { item: "good:steel", name: "steel", low: null, qty: 0, at: 0, sold: 0, avg: null, order: null, instant: 0 },
      { item: "good:leather", name: "leather", low: 12, qty: 1735, at: 16, sold: 415, avg: 13, order: 1, instant: 0 },
      { item: "good:relicaxe", name: "Broken axe", low: null, qty: 0, at: 0, sold: 0, avg: null, order: null, instant: 0 },
      { item: "good:seedcarrot", name: "carrot seed", low: 2, qty: 3, at: 1, sold: 1, avg: 2, order: null, instant: 1 },
    ],
  },
};

test("an empty account block passes; any data in it refuses the file", () => {
  assert.ok(isEmpty(undefined) && isEmpty(null) && isEmpty({}) && isEmpty({ a: "", b: [], c: { d: null } }));
  assert.equal(marketOf({ account: {}, characters: [], realm }).world, "voice");
  assert.equal(marketOf({ realm }).world, "voice"); // no account block at all
  assert.throws(() => marketOf({ account: { name: "someone" }, realm }), /account details/);
  assert.throws(() => marketOf({ account: { twoFa: { enabled: false } }, realm }), /account details/);
});

test("the prices-only snapshot reads too, and a file without prices is refused", () => {
  const snap = marketOf({ saved: "2026-12-11T07:46:00Z", world: "voice", market: realm.market, auction: realm.auction });
  assert.equal(snap.saved, "2026-12-11T07:46:00Z");
  assert.throws(() => marketOf({ account: {} }), /no market and auction lists/);
  assert.throws(() => marketOf("nope"), /expected a JSON object/);
});

test("prices come from your character's server, not the one the page was showing", () => {
  const ru = { ...structuredClone(realm), world: "ru", worldName: "Russian Voice" };
  ru.auction.items.find((a) => a.item === "good:hide").low = 5;
  const voice = { ...realm, worldName: "English Voice" };
  const page = { account: {}, characters: [{ world: "voice" }], world: "ru", realm: ru, realms: { voice, ru } };
  const snap = marketOf(page);
  assert.equal(snap.world, "voice");
  assert.equal(snap.worldName, "English Voice");
  assert.equal(prices(snap, known).prices.get("hides").buy, 10);
  // Without your server's prices in the file, it's refused.
  assert.throws(() => marketOf({ ...page, realms: { ru } }), /your server \("voice"\)/);
  // Characters on several servers: the server the page was showing.
  assert.equal(marketOf({ ...page, characters: [{ world: "voice" }, { world: "ru" }] }).world, "ru");
  // The prices-only snapshot carries its own world, and names it from the worlds list if given.
  assert.equal(marketOf({ world: "voice", worlds: [{ key: "voice", name: "English Voice" }], market: realm.market, auction: realm.auction }).worldName, "English Voice");
});

test("buy is the lowest listing, vendor the instant sale, market the average sale", () => {
  const { prices: p } = prices(marketOf({ realm }), known);
  assert.deepEqual(p.get("logs"), { buy: 4, sell: 1, market: 6 });
  assert.deepEqual(p.get("hides"), { buy: 10, sell: 3, market: 12 });
});

test("goods are matched by id, so foreign auction names still land", () => {
  const { prices: p } = prices(marketOf({ realm }), known);
  assert.deepEqual(p.get("pine resin"), { buy: 8, sell: 5, market: 9 });
  assert.deepEqual(p.get("iron ore"), { buy: 4, sell: 2, market: 5 });
});

test("realm goods win over player produce; produce fills goods the realm lacks", () => {
  const { prices: p } = prices(marketOf({ realm }), known);
  assert.deepEqual(p.get("carrots"), { buy: 2, sell: 1, market: 5 }); // not the player "Carrot" row
  assert.deepEqual(p.get("egg"), { buy: 1, market: 4 }); // no instant sale for produce
});

test("nothing listed: fall back to the realm's buy price, or leave the good out", () => {
  const { prices: p } = prices(marketOf({ realm }), known);
  assert.equal(p.has("steel"), false); // no listing, no realm buy price, no sales
  assert.equal(p.has("broken axe"), false);
  const noListing = structuredClone(realm);
  noListing.auction.items.find((a) => a.item === "good:logs").qty = 0;
  assert.equal(prices(marketOf({ realm: noListing }), known).prices.get("logs").buy, 6);
});

test("goods no recipe uses are reported, not imported", () => {
  const { prices: p, unknown } = prices(marketOf({ realm }), known);
  assert.equal(p.has("carrot seed"), false);
  assert.ok(unknown.includes("carrot seed"));
  assert.deepEqual(p.get("leather"), { buy: 12, market: 13 });
});
