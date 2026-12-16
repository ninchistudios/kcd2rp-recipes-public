// Reading a market snapshot: the JSON behind account.kcdroleplay.com/#/market,
// saved by the user, or the prices-only copy cut from it. No DOM code here,
// so it can be tested.
//
// The account page's JSON also carries the user's account details. The
// import refuses a file whose "account" block holds anything: empty it
// before importing, so account details never end up in a saved file.

// isEmpty is true for null, "", [], {} and objects or arrays of only those.
export function isEmpty(v) {
  if (v == null || v === "") return true;
  if (Array.isArray(v)) return v.every(isEmpty);
  if (typeof v === "object") return Object.values(v).every(isEmpty);
  return false;
}

// worldOf is the server to take prices for: your character's, when your
// characters are all on one, else the server the page was showing.
export function worldOf(json) {
  const mine = [...new Set((json.characters || []).map((c) => c?.world).filter(Boolean))];
  return mine.length === 1 ? mine[0] : json.world ?? json.realm?.world ?? null;
}

// marketOf finds a server's market and auction lists in either shape: the
// account page's, which holds every server ({realms: {<world>: {market,
// auction}}}, plus {realm} for the one on screen), or the prices-only
// snapshot ({world, market, auction}). The server is chosen by worldOf, so
// a page saved while showing another server can't slip its prices in. It
// throws when the account block isn't empty or there are no prices for
// that server.
export function marketOf(json) {
  if (!json || typeof json !== "object") throw new Error("Not a market snapshot: expected a JSON object.");
  if (!isEmpty(json.account)) throw new Error("This file still holds your account details (its \"account\" block isn't empty). Empty that block, then import again.");
  const world = worldOf(json);
  const candidates = [json.realms?.[world], json.realm, json];
  const src = candidates.find((s) => s && Array.isArray(s.market) && (world == null || s.world == null || s.world === world));
  if (!src || !Array.isArray(src.auction?.items)) {
    throw new Error(world
      ? `Not a market snapshot for your server ("${world}"): no market and auction lists for it.`
      : "Not a market snapshot: no market and auction lists found.");
  }
  const worldName = src.worldName ?? (json.worlds || []).find((w) => w.key === world)?.name ?? world;
  return { world, worldName, market: src.market, auction: src.auction.items, saved: json.saved ?? null };
}

const pos = (n) => (typeof n === "number" && n > 0 ? n : 0);

// prices turns a snapshot into prices per item key, for the items the
// recipes know: `known(name)` returns the item's key, or null. Each price is
// set only where the snapshot
// has one:
//   buy:    the lowest auction listing now, else the realm's own buy price
//   sell:   the auction house's instant sale (what the realm pays at once)
//   market: the average auction sale price
// Auction names can be in other languages, so goods are matched by their
// id through the realm market's English names. Player farm produce comes
// under its own ids; it's used only where no realm good of that name has
// prices. Returns {prices: Map(key → {buy?, sell?, market?}), unknown: names}.
export function prices(snap, known) {
  const english = new Map(snap.market.map((m) => [m.id, m.name]));
  const out = new Map();
  const unknown = new Set();
  const add = (name, p) => {
    const k = known(String(name));
    if (!k) { unknown.add(String(name).trim().toLowerCase()); return; }
    const cur = out.get(k) || {};
    for (const [f, v] of Object.entries(p)) if (v && !cur[f]) cur[f] = v;
    if (Object.keys(cur).length) out.set(k, cur);
  };

  // Realm goods first ("good:<id>"), then the odd bare id the market knows,
  // then anything else to fill gaps: the first price found for a field wins.
  const rank = (a) => (a.item.startsWith("good:") ? 0 : english.has(a.item) ? 1 : 2);
  const ordered = [...snap.auction].sort((a, b) => rank(a) - rank(b));
  const seen = new Set();
  for (const a of ordered) {
    const id = a.item.replace(/^good:/, "");
    seen.add(id);
    const listed = pos(a.qty) ? pos(a.low) : 0;
    add(english.get(id) ?? a.name, {
      buy: listed || pos(snap.market.find((m) => m.id === id)?.buy),
      sell: pos(a.instant),
      market: pos(a.avg),
    });
  }
  // Realm goods with no auction row still have the realm's buy price.
  for (const m of snap.market) if (!seen.has(m.id)) add(m.name, { buy: pos(m.buy) });
  return { prices: out, unknown: [...unknown].sort() };
}
