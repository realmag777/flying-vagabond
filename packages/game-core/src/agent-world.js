// The world of the game as an outside agent plays it: the same economy, the same resident traders,
// the same quarries with hired drivers, but no screen and no flying by hand - a flight is a stretch
// of time between two markets. Pure rules, deterministic: the same actions give the same story, so
// different agents (or the same one twice) can be compared on equal terms.
//
// The agent is the player of its own copy of the world: it owns the wallet, the hold of one cargo
// seaplane and whatever quarries it buys. Every action returns a plain object: { ok: true, ... } or
// { ok: false, error }. Time goes on only while the agent flies or waits.

import { Economy } from './economy.js';
import { Residents, residentPlaces } from './residents.js';
import { Crew } from './crew.js';

export const DEFAULT_AGENT_CONFIG = {
  hours: 2, // length of the game, hours of world time
  coins: 1500, // what the agent starts with
  start: 'home', // the market it starts at
  capacity: 400, // kg its seaplane carries
  speed: 72, // m/s in cruise
  turnaround: 90, // s of taxiing, take-off and landing added to every flight
  tick: 1, // s: step of the world while time goes on
  leftoverShare: 0.5, // cargo still in the hold at the end counts for this share of its normal price
  maxWait: 60, // minutes one "wait" may take
};

const round = (v, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

export class AgentWorld {
  // data: { economy, residents, world } - the files of the game; config: see DEFAULT_AGENT_CONFIG.
  constructor(data, config = {}) {
    this.config = { ...DEFAULT_AGENT_CONFIG, ...config };
    this.wallet = { coins: this.config.coins };
    this.economy = new Economy(data.economy, this.wallet);
    this.places = residentPlaces(data.world, data.economy).places;
    this.residents = new Residents(data.residents || { traders: [] }, this.economy, residentPlaces(data.world, data.economy));
    this.crew = new Crew(this.economy, data.world.islands);
    // markets the seaplane can reach: every one with an airfield or a pier, except the far ones (the Moon)
    this.markets = this.economy.markets.filter((m) => !m.far && (this.places[m.id]?.plane || this.places[m.id]?.boat));
    if (!this.markets.find((m) => m.id === this.config.start)) throw new Error(`agent world: no market "${this.config.start}"`);
    this.at = this.config.start;
    this.t = 0; // s of world time
    this.finished = false;
    this.actions = 0;
    this.flights = 0;
    this.log = []; // { t, action, ...what it did }: the story of the game
  }

  get limit() {
    return this.config.hours * 3600;
  }

  _point(id) {
    const p = this.places[id];
    return p.plane || p.boat;
  }

  // Seconds a flight between two markets takes.
  flightSeconds(from, to) {
    if (from === to) return 0;
    const a = this._point(from);
    const b = this._point(to);
    return Math.hypot(a.north - b.north, a.east - b.east) / this.config.speed + this.config.turnaround;
  }

  _advance(seconds) {
    const end = Math.min(this.limit, this.t + seconds);
    const tick = this.config.tick;
    while (this.t < end - 1e-9) {
      const dt = Math.min(tick, end - this.t);
      this.economy.tick(dt);
      this.residents.tick(dt);
      this.crew.tick(dt);
      this.t += dt;
    }
    this.crew.events.length = 0;
    this.economy.events.length = 0;
    if (this.t >= this.limit - 1e-9) this.finished = true;
  }

  _note(action, more) {
    this.actions++;
    // coinsNow: what the wallet holds after the move (the wages of drivers show up here too)
    this.log.push({ t: Math.round(this.t), action, ...more, coinsNow: this.wallet.coins });
  }

  _refuse(error) {
    return { ok: false, error };
  }

  _open() {
    return this.finished ? 'the game is over: only "look" still answers' : '';
  }

  // What the hold is worth at the normal price of each good (not at any market's price of the moment).
  holdValue() {
    let value = 0;
    for (const [good, item] of Object.entries(this.economy.hold))
      value += item.kg * this.economy.goodById.get(good).price * this.economy.config.priceFactor;
    return value;
  }

  // The result of the game: coins plus a share of the normal price of what is still in the hold.
  score() {
    return Math.round(this.wallet.coins + this.holdValue() * this.config.leftoverShare);
  }

  // ----- what the agent may ask -----

  look() {
    return {
      ok: true,
      at: this.at,
      minutesLeft: round((this.limit - this.t) / 60, 1),
      coins: this.wallet.coins,
      hold: Object.entries(this.economy.hold).map(([good, item]) => ({ good, kg: round(item.kg, 1), paid: Math.round(item.paid) })),
      freeKg: round(this.config.capacity - this.economy.holdMass(), 1),
      capacityKg: this.config.capacity,
      score: this.score(),
      finished: this.finished,
      quarries: Object.keys(this.economy.owned).map((id) => {
        const q = this.economy.quarryList().find((x) => x.id === id);
        const driver = this.crew.info(id);
        return {
          id,
          market: q.market,
          good: q.good,
          storeKg: Math.round(q.store),
          inGroundKg: Math.round(q.left),
          driver: driver.hired ? driver.status : 'none',
        };
      }),
    };
  }

  // Prices at one market (the one the agent is at if not given): what a kilogram sells for and costs now.
  prices(marketId = this.at) {
    const market = this.markets.find((m) => m.id === marketId);
    if (!market) return this._refuse(`no market "${marketId}"; markets: ${this.markets.map((m) => m.id).join(', ')}`);
    return {
      ok: true,
      market: market.id,
      here: market.id === this.at,
      flightMinutes: round(this.flightSeconds(this.at, market.id) / 60, 1),
      goods: this.economy.quote(market.id).map((g) => ({ good: g.good, sell: round(g.sell), buy: g.ore ? null : round(g.buy), ore: g.ore })),
    };
  }

  // Selling prices of every good at every market, and how long the flight to each market takes.
  overview() {
    const goods = this.economy.goods.map((g) => g.id);
    return {
      ok: true,
      at: this.at,
      note: 'sell price per kg now; buying costs 12% more than the sell price of the same market; "-" = not traded there; ore (iron, sulfur, copper, crystal) cannot be bought, only dug',
      markets: this.markets.map((m) => ({
        market: m.id,
        flightMinutes: round(this.flightSeconds(this.at, m.id) / 60, 1),
        sell: Object.fromEntries(goods.map((g) => [g, this.economy.price(m.id, g) === null ? '-' : round(this.economy.price(m.id, g))])),
      })),
    };
  }

  buy(good, kg) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    if (!this.economy.goodById.has(good)) return this._refuse(`no good "${good}"`);
    if (this.economy.goodById.get(good).ore) return this._refuse('ore is not sold at markets: it is dug in a quarry');
    if (!(kg > 0)) return this._refuse('kg must be a positive number');
    const before = this.wallet.coins;
    const problem = this.economy.buy(this.at, good, kg, this.config.capacity);
    if (problem) {
      const can = this.economy.affordable(this.at, good, this.config.capacity);
      return this._refuse(`cannot buy ${kg} kg of ${good} here; the coins and the free room allow ${can} kg`);
    }
    this._note('buy', { market: this.at, good, kg, coins: this.wallet.coins - before });
    return {
      ok: true,
      bought: kg,
      good,
      paid: before - this.wallet.coins,
      coins: this.wallet.coins,
      freeKg: round(this.config.capacity - this.economy.holdMass(), 1),
    };
  }

  sell(good, kg) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    const item = this.economy.hold[good];
    if (!item) return this._refuse(`there is no ${good} in the hold`);
    if (!(kg > 0)) return this._refuse('kg must be a positive number');
    if (this.economy.price(this.at, good) === null) return this._refuse(`${good} is not traded at ${this.at}`);
    const sold = Math.min(kg, item.kg);
    const before = this.wallet.coins;
    this.economy.sell(this.at, good, sold);
    this._note('sell', { market: this.at, good, kg: round(sold, 1), coins: this.wallet.coins - before });
    return { ok: true, sold: round(sold, 1), good, received: this.wallet.coins - before, coins: this.wallet.coins };
  }

  fly(marketId) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    const market = this.markets.find((m) => m.id === marketId);
    if (!market) return this._refuse(`no market "${marketId}"; markets: ${this.markets.map((m) => m.id).join(', ')}`);
    if (marketId === this.at) return this._refuse(`already at ${marketId}`);
    const seconds = this.flightSeconds(this.at, marketId);
    const from = this.at;
    if (this.t + seconds > this.limit) {
      // not enough time to get there: the game ends in the air, the cargo stays in the hold
      this._advance(seconds);
      this._note('fly', { from, to: marketId, arrived: false });
      return {
        ok: false,
        error: `the game ended during the flight to ${marketId} (it takes ${round(seconds / 60, 1)} minutes): the cargo stays in the hold`,
        finished: true,
        score: this.score(),
      };
    }
    this._advance(seconds);
    this.at = marketId;
    this.flights++;
    this._note('fly', { from, to: marketId, minutes: round(seconds / 60, 1) });
    return { ok: true, at: this.at, tookMinutes: round(seconds / 60, 1), minutesLeft: round((this.limit - this.t) / 60, 1), finished: this.finished };
  }

  wait(minutes) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    if (!(minutes > 0)) return this._refuse('minutes must be a positive number');
    const take = Math.min(minutes, this.config.maxWait);
    this._advance(take * 60);
    this._note('wait', { minutes: take });
    return { ok: true, waitedMinutes: take, minutesLeft: round((this.limit - this.t) / 60, 1), finished: this.finished };
  }

  // The resident traders: who is where, what they carry and where to.
  neighbours() {
    return {
      ok: true,
      note: 'they buy cheap and sell dear like you; what they sell at a market pushes its price down for a while',
      traders: this.residents
        .view()
        .filter((v) => v.active)
        .map((v) => ({
          id: v.id,
          craft: v.kind,
          state: v.phase === 'travel' ? 'under way' : 'resting',
          at: v.phase === 'travel' ? undefined : v.at,
          from: v.phase === 'travel' ? v.from : undefined,
          to: v.phase === 'travel' ? v.to : undefined,
          cargo: v.kg > 0 ? `${Math.round(v.kg)} kg of ${v.good}` : 'empty',
        })),
    };
  }

  quarries() {
    return {
      ok: true,
      note: `a quarry is bought once; a hired driver digs the ore and brings it to the store of the quarry, taking ${Math.round(this.crew.config.wageShare * 100)}% of its normal price for every truckload (${this.economy.config.truckCapacity} kg); without a driver nothing is dug; ore is loaded from the store for free when you stand at the market of the quarry`,
      quarries: this.economy
        .quarryList()
        .filter((q) => this.markets.find((m) => m.id === q.market))
        .map((q) => ({
          id: q.id,
          market: q.market,
          good: q.good,
          price: q.price,
          owned: q.owned,
          oreInLayerKg: Math.round(q.total),
          inGroundKg: q.owned ? Math.round(q.left) : Math.round(q.total),
          storeKg: Math.round(q.store),
          driver: q.owned ? (this.crew.info(q.id).hired ? this.crew.info(q.id).status : 'none') : 'none',
          wagePerTruckload: this.crew.wage(q.id, this.economy.config.truckCapacity),
        })),
    };
  }

  buyQuarry(id) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    const q = this.economy.quarryById.get(id);
    if (!q || !this.markets.find((m) => m.id === q.market)) return this._refuse(`no quarry "${id}"`);
    if (this.economy.owned[id]) return this._refuse('this quarry is already yours');
    if (this.wallet.coins < q.price) return this._refuse(`not enough coins: the quarry costs ${q.price}, you have ${this.wallet.coins}`);
    this.economy.buyQuarry(id);
    this._note('buyQuarry', { id, coins: -q.price });
    return { ok: true, quarry: id, paid: q.price, coins: this.wallet.coins };
  }

  hireDriver(id) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    if (!this.economy.owned[id]) return this._refuse('you do not own this quarry');
    if (this.crew.info(id).hired) return this._refuse('a driver already works there');
    this.crew.hire(id);
    this._note('hireDriver', { id });
    return { ok: true, quarry: id, wagePerTruckload: this.crew.wage(id, this.economy.config.truckCapacity) };
  }

  dismissDriver(id) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    if (!this.crew.info(id).hired) return this._refuse('there is no driver at this quarry');
    this.crew.dismiss(id);
    this._note('dismissDriver', { id });
    return { ok: true, quarry: id };
  }

  loadOre(id, kg) {
    const closed = this._open();
    if (closed) return this._refuse(closed);
    const q = this.economy.quarryById.get(id);
    if (!q || !this.economy.owned[id]) return this._refuse('you do not own this quarry');
    if (q.market !== this.at) return this._refuse(`the store of this quarry is at ${q.market}, you are at ${this.at}`);
    if (!(kg > 0)) return this._refuse('kg must be a positive number');
    const before = this.economy.holdMass();
    const problem = this.economy.loadFromStore(id, kg, this.config.capacity);
    if (problem)
      return this._refuse(
        `nothing loaded: the store has ${Math.round(this.economy.owned[id].store)} kg, the hold has ${round(this.config.capacity - before, 1)} kg of room`,
      );
    const loaded = round(this.economy.holdMass() - before, 1);
    this._note('loadOre', { id, kg: loaded });
    return {
      ok: true,
      loaded,
      good: q.good,
      storeKg: Math.round(this.economy.owned[id].store),
      freeKg: round(this.config.capacity - this.economy.holdMass(), 1),
    };
  }

  finish() {
    this.finished = true;
    this._note('finish', {});
    return { ok: true, finished: true, score: this.score(), coins: this.wallet.coins };
  }

  // The result for a table of runs.
  result() {
    return {
      score: this.score(),
      coins: this.wallet.coins,
      holdValue: Math.round(this.holdValue()),
      actions: this.actions,
      flights: this.flights,
      minutesPlayed: round(this.t / 60, 1),
      quarries: Object.keys(this.economy.owned),
      ledger: Object.fromEntries(Object.entries(this.economy.ledger).map(([k, v]) => [k, Math.round(v)])),
    };
  }
}

// A plain trader without any foresight, as a yardstick: at every market it sells what it carries,
// then buys the good and picks the destination that bring the most coins per minute of flight right
// now, and flies there. Where nothing pays, it flies empty to the market with the best deal to
// start from. No quarries, no thought about the neighbours or the end of the game.
export function playGreedy(world) {
  const eco = world.economy;
  // The best deal that starts at `from`, if the trader got there after `lead` seconds of empty flight.
  const bestFrom = (from, lead) => {
    let best = null;
    for (const g of eco.goods) {
      if (g.ore || eco.price(from, g.id) === null) continue;
      // how much the coins and the hold allow at the price of that market
      let kg = world.config.capacity - eco.holdMass();
      while (kg > 1 && eco.cost(from, g.id, kg) > world.wallet.coins) kg = Math.floor(kg * 0.9);
      if (kg < 1) continue;
      const cost = eco.cost(from, g.id, kg);
      for (const m of world.markets) {
        if (m.id === from) continue;
        const revenue = eco.revenue(m.id, g.id, kg);
        if (revenue === null) continue;
        const seconds = lead + world.flightSeconds(from, m.id);
        if (world.t + seconds > world.limit) continue;
        const rate = (revenue - cost) / seconds;
        if (rate > 0 && (!best || rate > best.rate)) best = { from, good: g.id, kg, to: m.id, rate };
      }
    }
    return best;
  };
  while (!world.finished) {
    for (const item of world.look().hold) if (eco.price(world.at, item.good) !== null) world.sell(item.good, item.kg);
    let best = bestFrom(world.at, 0);
    if (!best) {
      // nothing pays from here: is there a market worth flying to with an empty hold?
      for (const m of world.markets) {
        if (m.id === world.at) continue;
        const deal = bestFrom(m.id, world.flightSeconds(world.at, m.id));
        if (deal && (!best || deal.rate > best.rate)) best = deal;
      }
      if (!best) break; // nothing anywhere that fits into the time left
      world.fly(best.from);
      continue;
    }
    world.buy(best.good, best.kg);
    world.fly(best.to);
  }
  return world.result();
}
