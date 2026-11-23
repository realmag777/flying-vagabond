// The residents who trade on their own: small planes between the airfields, boats between the piers.
// Pure rules: no rendering, no browser, no clock of its own. Design: docs/economy.md.
//
// A trader is an account of the economy (a wallet, a hold, books) plus a place in the world. It
// rests at a market, looks at the prices everybody sees, buys what pays best for the time the trip
// takes, carries it to another market and sells it there. Its deals move the prices exactly as the
// deals of the player do, so the markets live even when the player is busy with something else.
//
// An outside agent will later be the same thing with the decisions made elsewhere: it will use the
// same account and the same `buy` and `sell` of the economy.

export const DEFAULT_RESIDENTS_CONFIG = {
  count: 8, // how many traders of the list are at work (0 - nobody)
  capacityFactor: 1, // multiplier of every hold
  speedFactor: 1, // multiplier of every speed
  restSeconds: 90, // a trader stays about this long at a market between two trips
  minMargin: 0.25, // a trip is taken only if it brings this share on top of the coins spent
  startCoins: 1500, // coins of a trader on the first day
  cruiseHeight: 450, // planes fly this high above the higher of the two airfields, m
};

const NEWS = 8; // deals remembered for the screen
const LOADS = [1, 0.6, 0.3]; // shares of the hold a trader considers filling
const CLEARANCE = 1.12; // boats keep this far from an island (times its radius)

// Way points around the islands for a boat going from p to q (without p and q themselves).
function detour(p, q, obstacles, depth = 0) {
  if (depth > 5) return [];
  const dn = q.north - p.north;
  const de = q.east - p.east;
  const len2 = dn * dn + de * de;
  if (len2 < 1) return [];
  let worst = null;
  for (const o of obstacles) {
    const t = Math.max(0, Math.min(1, ((o.north - p.north) * dn + (o.east - p.east) * de) / len2));
    const xn = p.north + dn * t;
    const xe = p.east + de * t;
    const dist = Math.hypot(xn - o.north, xe - o.east);
    if (dist < o.radius - 1 && (!worst || o.radius - dist > worst.inside)) worst = { o, xn, xe, dist, inside: o.radius - dist };
  }
  if (!worst) return [];
  const { o, xn, xe, dist } = worst;
  const len = Math.sqrt(len2);
  // away from the centre through the closest point of the course (sideways if the course hits the centre)
  const un = dist > 1 ? (xn - o.north) / dist : -de / len;
  const ue = dist > 1 ? (xe - o.east) / dist : dn / len;
  const w = { north: o.north + un * o.radius * CLEARANCE, east: o.east + ue * o.radius * CLEARANCE };
  return [...detour(p, w, obstacles, depth + 1), w, ...detour(w, q, obstacles, depth + 1)];
}

// A pier stands on the shore of its island: the point of open water straight out from it.
function offshore(p, obstacles) {
  for (const o of obstacles) {
    const dist = Math.hypot(p.north - o.north, p.east - o.east);
    if (dist >= o.radius || dist < 1) continue;
    const k = (o.radius * CLEARANCE) / dist;
    return { north: o.north + (p.north - o.north) * k, east: o.east + (p.east - o.east) * k };
  }
  return null;
}

const smooth = (x) => x * x * (3 - 2 * x);

export class Residents {
  // def: data/residents.json; economy: the live economy;
  // places: market id -> { plane: { north, east, alt } | null, boat: { north, east } | null };
  // obstacles: [{ north, east, radius }] - the islands a boat goes around.
  constructor(def, economy, { places = {}, obstacles = [] } = {}) {
    this.config = { ...DEFAULT_RESIDENTS_CONFIG, ...(def.config || {}) };
    this.defs = def.traders || [];
    this.seed0 = def.seed || 1;
    this.economy = economy;
    this.places = places;
    this.obstacles = obstacles;
    for (const d of this.defs) {
      if (d.kind !== 'plane' && d.kind !== 'boat') throw new Error(`trader "${d.id}": unknown kind "${d.kind}"`);
      if (!this._reach(d.kind, d.home)) throw new Error(`trader "${d.id}": no ${d.kind} place at market "${d.home}"`);
    }
    this.paths = new Map(); // "kind:from:to" -> { points, cum, total }
    this.views = this.defs.map((d) => ({ id: d.id, name: d.name, kind: d.kind }));
    this.reset();
  }

  reset() {
    this.t = 0;
    this.seed = this.seed0 | 0;
    this.news = []; // the last deals: { t, name, market, good, kg, coins, profit }
    // the first trips start one after another, not all in the same second
    this.traders = this.defs.map((d, i) => ({
      id: d.id,
      phase: 'rest', // 'rest' at a market or 'travel' between two
      at: d.home,
      from: null,
      to: null,
      good: null,
      kg: 0,
      travelled: 0, // metres of the trip behind
      wait: 6 + i * 11,
      idle: 0, // looks at the prices that found nothing worth carrying
      trips: 0,
    }));
  }

  // A number in [0, 1) from the generator of the residents (its state is part of the saved game).
  _rand() {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let x = this.seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  }

  _reach(kind, marketId) {
    const market = this.economy.marketById.get(marketId);
    return !!market && !market.far && !!this.places[marketId]?.[kind];
  }

  _path(kind, from, to) {
    const key = `${kind}:${from}:${to}`;
    let path = this.paths.get(key);
    if (path) return path;
    const a = this.places[from][kind];
    const b = this.places[to][kind];
    let points = [a, b];
    if (kind === 'boat') {
      // from a pier to the open sea: through its approach point if the file gives one, then straight out
      const leave = (pier) => {
        const way = pier.approach ? [pier.approach] : [];
        const open = offshore(pier.approach || pier, this.obstacles);
        if (open) way.push(open);
        return way;
      };
      const out = leave(a);
      const back = leave(b).reverse();
      points = [a, ...out, ...detour(out[out.length - 1] || a, back[0] || b, this.obstacles), ...back, b];
    }
    const cum = [0];
    for (let i = 1; i < points.length; i++)
      cum.push(cum[i - 1] + Math.hypot(points[i].north - points[i - 1].north, points[i].east - points[i - 1].east));
    path = { points, cum, total: cum[cum.length - 1] };
    this.paths.set(key, path);
    return path;
  }

  _account(id) {
    return this.economy.account('trader:' + id, this.config.startCoins);
  }

  // The traders at work now, with their definitions.
  _active() {
    return Math.max(0, Math.min(this.defs.length, Math.round(this.config.count)));
  }

  // Kilograms of a good other traders are already carrying to a market.
  _inbound(marketId, goodId, exceptId) {
    let kg = 0;
    const n = this._active();
    for (let i = 0; i < n; i++) {
      const tr = this.traders[i];
      if (tr.id !== exceptId && tr.phase === 'travel' && tr.to === marketId && tr.good === goodId) kg += tr.kg;
    }
    return kg;
  }

  _depart(tr, to, good, kg) {
    tr.phase = 'travel';
    tr.from = tr.at;
    tr.to = to;
    tr.at = null;
    tr.good = good;
    tr.kg = kg;
    tr.travelled = 0;
    tr.idle = 0;
  }

  _rest(tr) {
    tr.wait = this.config.restSeconds * (0.6 + 0.8 * this._rand());
  }

  // The trader looks at the prices and either leaves with a cargo, leaves empty or waits on.
  _decide(tr, def) {
    const eco = this.economy;
    const cfg = this.config;
    const who = this._account(tr.id);
    const capacity = def.capacity * cfg.capacityFactor;
    const speed = def.speed * cfg.speedFactor;
    const here = eco.marketById.get(tr.at);
    const options = [];
    for (const good of eco.goods) {
      if (good.ore || here.levels[good.id] === undefined) continue; // ore is dug, not bought
      const most = eco.affordable(tr.at, good.id, capacity, who);
      for (const share of LOADS) {
        const kg = Math.min(most, Math.floor(capacity * share));
        if (kg < 10) continue;
        const cost = Math.ceil(eco.cost(tr.at, good.id, kg));
        for (const market of eco.markets) {
          if (market.id === tr.at || market.levels[good.id] === undefined || !this._reach(def.kind, market.id)) continue;
          const profit = eco.revenue(market.id, good.id, kg, this._inbound(market.id, good.id, tr.id)) - cost;
          if (profit < cost * cfg.minMargin) continue;
          const seconds = this._path(def.kind, tr.at, market.id).total / speed + cfg.restSeconds;
          options.push({ good: good.id, to: market.id, kg, score: profit / seconds });
        }
      }
    }
    if (options.length) {
      // mostly the best trip, sometimes the second or the third: traders do not all think alike
      options.sort((a, b) => b.score - a.score);
      const r = this._rand();
      let pick = options[0];
      if (r > 0.6) {
        // the next best one that is a different trip, not the same one with a smaller load
        const other = options.filter((o) => o.good !== pick.good || o.to !== pick.to);
        const next = other[0];
        const third = other.find((o) => next && (o.good !== next.good || o.to !== next.to));
        pick = (r > 0.9 && third) || next || pick;
      }
      if (!eco.buy(tr.at, pick.good, pick.kg, capacity, who)) {
        this._depart(tr, pick.to, pick.good, pick.kg);
        return;
      }
    }
    // nothing worth carrying: wait once, then go and look somewhere else (home first)
    tr.idle++;
    if (tr.idle < 2) {
      this._rest(tr);
      return;
    }
    const others = eco.markets.filter((m) => m.id !== tr.at && this._reach(def.kind, m.id));
    if (!others.length) {
      this._rest(tr);
      return;
    }
    const home = tr.at !== def.home && this._reach(def.kind, def.home) ? def.home : null;
    const r = this._rand();
    this._depart(tr, home || others[Math.floor(r * others.length)].id, null, 0);
  }

  _arrive(tr, def) {
    const eco = this.economy;
    const who = this._account(tr.id);
    for (const good of Object.keys(who.hold)) {
      const kg = who.hold[good].kg;
      if (eco.sell(tr.to, good, kg, who)) continue; // the market does not take it: it stays in the hold
      const sale = who.lastSale;
      this.news.push({ t: this.t, name: def.name, market: tr.to, good, kg: Math.round(sale.kg), coins: sale.revenue, profit: sale.profit });
      if (this.news.length > NEWS) this.news.shift();
    }
    tr.phase = 'rest';
    tr.at = tr.to;
    tr.from = null;
    tr.to = null;
    tr.good = null;
    tr.kg = 0;
    tr.travelled = 0;
    tr.trips++;
    this._rest(tr);
  }

  tick(dt) {
    this.t += dt;
    const n = this._active();
    for (let i = 0; i < n; i++) {
      const tr = this.traders[i];
      const def = this.defs[i];
      if (tr.phase === 'travel') {
        tr.travelled += def.speed * this.config.speedFactor * dt;
        if (tr.travelled >= this._path(def.kind, tr.from, tr.to).total) this._arrive(tr, def);
      } else {
        tr.wait -= dt;
        if (tr.wait <= 0) this._decide(tr, def);
      }
    }
  }

  // Where everybody is now, for the screen, the map and (later) the agents. The objects are reused.
  view() {
    const n = this._active();
    const out = this.views;
    for (let i = 0; i < this.defs.length; i++) {
      const tr = this.traders[i];
      const def = this.defs[i];
      const v = out[i];
      v.active = i < n;
      if (!v.active) continue;
      v.phase = tr.phase;
      v.at = tr.at;
      v.from = tr.from;
      v.to = tr.to;
      v.good = tr.good;
      v.kg = tr.kg;
      v.trips = tr.trips;
      v.speed = def.speed * this.config.speedFactor;
      v.travelled = 0; // metres of the trip behind, and the length of the whole trip
      v.total = 0;
      const who = this._account(tr.id);
      v.coins = who.wallet.coins;
      v.profit = who.ledger.trade || 0;
      if (tr.phase !== 'travel') {
        const place = this.places[tr.at][def.kind];
        v.north = place.north;
        v.east = place.east;
        v.altitude = place.alt || 0;
        v.share = 0;
        continue;
      }
      const path = this._path(def.kind, tr.from, tr.to);
      const d = Math.min(tr.travelled, path.total);
      v.travelled = d;
      v.total = path.total;
      let k = 1;
      while (k < path.cum.length - 1 && path.cum[k] < d) k++;
      const p = path.points[k - 1];
      const q = path.points[k];
      const leg = path.cum[k] - path.cum[k - 1];
      const s = leg > 0 ? (d - path.cum[k - 1]) / leg : 0;
      v.north = p.north + (q.north - p.north) * s;
      v.east = p.east + (q.east - p.east) * s;
      v.heading = Math.atan2(q.east - p.east, q.north - p.north);
      v.share = path.total > 0 ? d / path.total : 1;
      v.altitude = 0;
      if (def.kind === 'plane') {
        // climbs out, cruises above the higher airfield, comes down to the other one
        const a = path.points[0];
        const b = path.points[path.points.length - 1];
        const ramp = Math.max(1, Math.min(2500, path.total * 0.35));
        const up = smooth(Math.min(1, d / ramp)) * smooth(Math.min(1, (path.total - d) / ramp));
        const base = a.alt + (b.alt - a.alt) * v.share;
        v.altitude = base + (Math.max(a.alt, b.alt) + this.config.cruiseHeight - base) * up;
      }
    }
    return out;
  }

  // ----- saved games -----

  serialize() {
    return JSON.parse(JSON.stringify({ t: this.t, seed: this.seed, traders: this.traders, news: this.news }));
  }

  restore(data) {
    this.reset();
    if (!data) return;
    const copy = JSON.parse(JSON.stringify(data));
    this.t = copy.t || 0;
    this.seed = (copy.seed ?? this.seed0) | 0;
    this.news = copy.news || [];
    const saved = new Map((copy.traders || []).map((tr) => [tr.id, tr]));
    this.traders = this.traders.map((fresh, i) => {
      const tr = { ...fresh, ...(saved.get(fresh.id) || {}) };
      // a market or a route that is no longer in the game: the trader starts over at home
      const kind = this.defs[i].kind;
      const ok = tr.phase === 'travel' ? this._reach(kind, tr.from) && this._reach(kind, tr.to) : this._reach(kind, tr.at);
      return ok ? tr : fresh;
    });
  }
}

// Where the traders of a world can stop and what their boats go around.
// world: data/worlds/*.json; economy: data/economy.json.
export function residentPlaces(world, economy) {
  const places = {};
  for (const market of economy.markets) {
    let plane = null;
    for (const island of world.islands) {
      const a = (island.airfields || []).find((f) => f.id === market.airfield);
      if (!a) continue;
      plane = { north: island.north + a.runway.north, east: island.east + a.runway.east, alt: (island.altitude || 0) + (a.elevation || 0) };
    }
    const port = market.port;
    // approach: a point of open water from which the pier is reached in a straight line (where straight out is not)
    places[market.id] = { plane, boat: port ? { north: port.north, east: port.east, approach: port.approach || null } : null };
  }
  // islands that stand in the sea; the land takes somewhat less than the square of the island
  const obstacles = world.islands
    .filter((i) => i.type !== 'floating' && !(i.altitude > 0))
    .map((i) => ({ north: i.north, east: i.east, radius: i.size * 0.45 }));
  return { places, obstacles };
}
