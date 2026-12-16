// Run from the project root: node --test internal/web/jstest/
import { test } from "node:test";
import assert from "node:assert/strict";
import { tripRates, tripGroup, TRIP_WINDOW } from "../static/plan.js";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);
let clock = 0;
const trip = (trade, minutes, counts, extra = {}) =>
  ({ id: "t" + clock, trade, amateur: false, status: "done", started: clock, ended: (clock += 1000), seconds: minutes * 60, counts, ...extra });

test("honey: an hour with none, then half an hour with 3, is 2 an hour", () => {
  const r = tripRates([
    trip("woodcutter", 60, { logs: 200, honey: 0 }),
    trip("woodcutter", 30, { logs: 90, honey: 3 }),
  ]).get("woodcutter");
  near(r.goods.get("honey").rate, 2);
  near(r.goods.get("logs").rate, 290 / 1.5);
  assert.equal(r.trips, 2);
  near(r.hours, 1.5);
  assert.deepEqual({ got: r.goods.get("honey").got, seen: r.goods.get("honey").seen }, { got: 3, seen: 1 });
});

test("the last 3 trips count double, and only the last 10 count", () => {
  const old = Array.from({ length: 8 }, () => trip("miner", 60, { "iron ore": 10 }));
  const recent = Array.from({ length: 3 }, () => trip("miner", 60, { "iron ore": 40 }));
  const r = tripRates([...recent, ...old]).get("miner"); // order given doesn't matter
  assert.equal(r.trips, TRIP_WINDOW);
  // 7 old trips at 10 (the 8th falls out), 3 recent at 40 counting twice.
  near(r.goods.get("iron ore").rate, (7 * 10 + 2 * 3 * 40) / (7 + 2 * 3));
  near(r.hours, 10);
});

test("a good met on some trips only counts as 0 on the others; unfinished and amateur trips apart", () => {
  const trips = [
    trip("woodcutter", 60, { logs: 100 }),
    trip("woodcutter", 60, { logs: 100, chamomile: 4 }),
    trip("hunter", 120, { hides: 2 }, { amateur: true }),
    { ...trip("woodcutter", 60, { logs: 999 }), status: "paused", ended: undefined },
  ];
  const r = tripRates(trips);
  near(r.get("woodcutter").goods.get("chamomile").rate, 2);
  near(r.get("woodcutter").goods.get("logs").rate, 100);
  assert.equal(tripGroup(trips[2]), "hunter:amateur");
  assert.equal(tripGroup({ trade: "woodcutter", site: "charcoal" }), "woodcutter@charcoal");
  near(r.get("hunter:amateur").goods.get("hides").rate, 1);
  assert.equal(r.has("hunter"), false);
});

test("a charcoal wood's trips are their own group: plain woodcutting's zeroes don't count", () => {
  const r = tripRates([
    trip("woodcutter", 60, { logs: 200 }),
    trip("woodcutter", 60, { logs: 180, charcoal: 12 }, { site: "charcoal" }),
  ]);
  near(r.get("woodcutter@charcoal").goods.get("charcoal").rate, 12);
  assert.equal(r.get("woodcutter").goods.has("charcoal"), false);
});
