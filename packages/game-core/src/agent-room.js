// One world for several outside agents at once: every agent is a trader with its own account in
// the same economy, among the same resident traders, and they move the same prices for each other.
// Pure rules, no clock of its own.
//
// Time is shared and is driven by the moves: looking, buying and selling are instant; flying and
// waiting make a seat "busy" until some moment of world time. The world goes on only when every
// seat that is still playing is busy, and then only as far as the earliest of those moments. So a
// slow thinker does not lose anything to a fast one: nobody moves while somebody is still deciding.
//
// This first version has trade only: quarries belong to one wallet in the economy and are left out.

import { Economy } from './economy.js';
import { Residents, residentPlaces } from './residents.js';

export const DEFAULT_ROOM_CONFIG = {
  hours: 2, // length of the game, hours of world time
  coins: 1500, // what every agent starts with
  start: 'home',
  capacity: 400, // kg every seaplane carries
  speed: 72, // m/s
  turnaround: 90, // s added to every flight
  tick: 1, // s: step of the world while time goes on
  leftoverShare: 0.5, // unsold cargo counts for this share of its normal price
  maxWait: 60, // minutes one "wait" may take
};

const round = (v, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

export class AgentRoom {
  // data: { economy, residents, world }
  constructor(data, config = {}) {
    this.config = { ...DEFAULT_ROOM_CONFIG, ...config };
    this.economy = new Economy(data.economy, { coins: 0 });
    this.places = residentPlaces(data.world, data.economy).places;
    this.residents = new Residents(data.residents || { traders: [] }, this.economy, residentPlaces(data.world, data.economy));
    this.markets = this.economy.markets.filter((m) => !m.far && (this.places[m.id]?.plane || this.places[m.id]?.boat));
    this.seats = new Map(); // name -> seat
    this.t = 0;
    this.over = false;
  }

  get limit() {
    return this.config.hours * 3600;
  }

  // A new player takes a seat. Returns the seat or null if the name is taken or the game has begun.
  join(name) {
    if (this.seats.has(name) || this.t > 0) return null;
    const seat = {
      name,
      account: this.economy.account(`agent:${name}`, this.config.coins),
      at: this.config.start,
      to: null, // where it is flying
      busyUntil: null, // world time the flight or the wait ends; null - it is this seat's move
      doing: '', // 'fly' | 'wait'
      finished: false,
      actions: 0,
      flights: 0,
      log: [],
    };
    this.seats.set(name, seat);
    return seat;
  }

  flightSeconds(from, to) {
    if (from === to) return 0;
    const a = this.places[from].plane || this.places[from].boat;
    const b = this.places[to].plane || this.places[to].boat;
    return Math.hypot(a.north - b.north, a.east - b.east) / this.config.speed + this.config.turnaround;
  }

  holdValue(seat) {
    let value = 0;
    for (const [good, item] of Object.entries(seat.account.hold))
      value += item.kg * this.economy.goodById.get(good).price * this.economy.config.priceFactor;
    return value;
  }

  score(seat) {
    return Math.round(seat.account.wallet.coins + this.holdValue(seat) * this.config.leftoverShare);
  }

  _note(seat, action, more) {
    seat.actions++;
    seat.log.push({ t: Math.round(this.t), action, ...more, coinsNow: seat.account.wallet.coins });
  }

  // ----- the moves of a seat: each returns { ok, ... } or { ok: false, error }; fly and wait return
  // { ok: true, pending: true } and their real answer comes from step() when the time has passed -----

  act(name, tool, args = {}) {
    const seat = this.seats.get(name);
    if (!seat) return { ok: false, error: `no player "${name}" in this game` };
    if (tool === 'look') return this.look(seat);
    if (tool === 'overview') return this.overview(seat);
    if (tool === 'prices') return this.prices(seat, args.market);
    if (tool === 'neighbours') return this.neighbours(seat);
    if (this.over || seat.finished) return { ok: false, error: 'the game is over: only looking still answers' };
    if (seat.busyUntil !== null)
      return { ok: false, error: `you are busy (${seat.doing}) until the world reaches minute ${round(seat.busyUntil / 60, 1)}` };
    if (tool === 'buy') return this.buy(seat, args.good, args.kg);
    if (tool === 'sell') return this.sell(seat, args.good, args.kg);
    if (tool === 'fly') return this.fly(seat, args.market);
    if (tool === 'wait') return this.wait(seat, args.minutes);
    if (tool === 'finish') {
      seat.finished = true;
      this._note(seat, 'finish', {});
      return { ok: true, finished: true, score: this.score(seat) };
    }
    return { ok: false, error: `no tool "${tool}"` };
  }

  look(seat) {
    return {
      ok: true,
      you: seat.name,
      at: seat.busyUntil !== null && seat.to ? `in the air to ${seat.to}` : seat.at,
      minutesLeft: round((this.limit - this.t) / 60, 1),
      coins: seat.account.wallet.coins,
      hold: Object.entries(seat.account.hold).map(([good, item]) => ({ good, kg: round(item.kg, 1), paid: Math.round(item.paid) })),
      freeKg: round(this.config.capacity - this.economy.holdMass(seat.account), 1),
      capacityKg: this.config.capacity,
      score: this.score(seat),
      finished: this.over || seat.finished,
      standings: this.standings(),
    };
  }

  standings() {
    return [...this.seats.values()].map((s) => ({ player: s.name, score: this.score(s) })).sort((a, b) => b.score - a.score);
  }

  overview(seat) {
    const goods = this.economy.goods.filter((g) => !g.ore).map((g) => g.id);
    return {
      ok: true,
      at: seat.at,
      note: 'sell price per kg now; buying costs 12% more than the sell price of the same market; "-" = not traded there',
      markets: this.markets.map((m) => ({
        market: m.id,
        flightMinutes: round(this.flightSeconds(seat.at, m.id) / 60, 1),
        sell: Object.fromEntries(goods.map((g) => [g, this.economy.price(m.id, g) === null ? '-' : round(this.economy.price(m.id, g))])),
      })),
    };
  }

  prices(seat, marketId = seat.at) {
    const market = this.markets.find((m) => m.id === marketId);
    if (!market) return { ok: false, error: `no market "${marketId}"; markets: ${this.markets.map((m) => m.id).join(', ')}` };
    return {
      ok: true,
      market: market.id,
      here: market.id === seat.at,
      flightMinutes: round(this.flightSeconds(seat.at, market.id) / 60, 1),
      goods: this.economy
        .quote(market.id)
        .filter((g) => !g.ore)
        .map((g) => ({ good: g.good, sell: round(g.sell), buy: round(g.buy) })),
    };
  }

  // The resident traders and the other players: where each is, what it carries, where to.
  neighbours(seat) {
    return {
      ok: true,
      players: [...this.seats.values()]
        .filter((s) => s !== seat)
        .map((s) => ({
          player: s.name,
          state: s.finished ? 'finished' : s.busyUntil !== null && s.to ? 'under way' : s.busyUntil !== null ? 'waiting' : 'at a market',
          at: s.busyUntil !== null && s.to ? undefined : s.at,
          to: s.busyUntil !== null && s.to ? s.to : undefined,
          cargo:
            Object.entries(s.account.hold)
              .map(([good, item]) => `${Math.round(item.kg)} kg of ${good}`)
              .join(', ') || 'empty',
          score: this.score(s),
        })),
      residents: this.residents
        .view()
        .filter((v) => v.active)
        .map((v) => ({
          id: v.id,
          state: v.phase === 'travel' ? 'under way' : 'resting',
          at: v.phase === 'travel' ? undefined : v.at,
          to: v.phase === 'travel' ? v.to : undefined,
          cargo: v.kg > 0 ? `${Math.round(v.kg)} kg of ${v.good}` : 'empty',
        })),
    };
  }

  buy(seat, good, kg) {
    if (!this.economy.goodById.has(good) || this.economy.goodById.get(good).ore) return { ok: false, error: `"${good}" cannot be bought` };
    if (!(kg > 0)) return { ok: false, error: 'kg must be a positive number' };
    const before = seat.account.wallet.coins;
    const problem = this.economy.buy(seat.at, good, kg, this.config.capacity, seat.account);
    if (problem)
      return {
        ok: false,
        error: `cannot buy ${kg} kg of ${good} here; the coins and the free room allow ${this.economy.affordable(seat.at, good, this.config.capacity, seat.account)} kg`,
      };
    this._note(seat, 'buy', { market: seat.at, good, kg, coins: seat.account.wallet.coins - before });
    return {
      ok: true,
      bought: kg,
      good,
      paid: before - seat.account.wallet.coins,
      coins: seat.account.wallet.coins,
      freeKg: round(this.config.capacity - this.economy.holdMass(seat.account), 1),
    };
  }

  sell(seat, good, kg) {
    const item = seat.account.hold[good];
    if (!item) return { ok: false, error: `there is no ${good} in the hold` };
    if (!(kg > 0)) return { ok: false, error: 'kg must be a positive number' };
    if (this.economy.price(seat.at, good) === null) return { ok: false, error: `${good} is not traded at ${seat.at}` };
    const sold = Math.min(kg, item.kg);
    const before = seat.account.wallet.coins;
    this.economy.sell(seat.at, good, sold, seat.account);
    this._note(seat, 'sell', { market: seat.at, good, kg: round(sold, 1), coins: seat.account.wallet.coins - before });
    return { ok: true, sold: round(sold, 1), good, received: seat.account.wallet.coins - before, coins: seat.account.wallet.coins };
  }

  fly(seat, marketId) {
    const market = this.markets.find((m) => m.id === marketId);
    if (!market) return { ok: false, error: `no market "${marketId}"; markets: ${this.markets.map((m) => m.id).join(', ')}` };
    if (marketId === seat.at) return { ok: false, error: `already at ${marketId}` };
    const seconds = this.flightSeconds(seat.at, marketId);
    seat.busyUntil = this.t + seconds;
    seat.to = marketId;
    seat.doing = 'fly';
    seat.started = this.t;
    return { ok: true, pending: true };
  }

  wait(seat, minutes) {
    if (!(minutes > 0)) return { ok: false, error: 'minutes must be a positive number' };
    seat.busyUntil = this.t + Math.min(minutes, this.config.maxWait) * 60;
    seat.to = null;
    seat.doing = 'wait';
    seat.started = this.t;
    return { ok: true, pending: true };
  }

  // Can the world go on: is every seat that still plays busy?
  ready() {
    if (this.over || !this.seats.size) return false;
    for (const seat of this.seats.values()) if (!seat.finished && seat.busyUntil === null) return false;
    return true;
  }

  // Lets the time pass to the next moment a seat becomes free (or to the end of the game).
  // Returns the answers that were pending: [{ name, result }].
  step() {
    if (!this.ready()) return [];
    let next = this.limit;
    for (const seat of this.seats.values()) if (!seat.finished && seat.busyUntil !== null && seat.busyUntil < next) next = seat.busyUntil;
    while (this.t < next - 1e-9) {
      const dt = Math.min(this.config.tick, next - this.t);
      this.economy.tick(dt);
      this.residents.tick(dt);
      this.t += dt;
    }
    this.economy.events.length = 0;
    if (this.t >= this.limit - 1e-9) this.over = true;
    const answers = [];
    for (const seat of this.seats.values()) {
      if (seat.finished || seat.busyUntil === null) continue;
      const done = seat.busyUntil <= this.t + 1e-9;
      if (!done && !this.over) continue;
      const minutes = round((this.t - seat.started) / 60, 1);
      let result;
      if (seat.doing === 'fly' && done) {
        const from = seat.at;
        seat.at = seat.to;
        seat.flights++;
        this._note(seat, 'fly', { from, to: seat.to, minutes });
        result = { ok: true, at: seat.at, tookMinutes: minutes, minutesLeft: round((this.limit - this.t) / 60, 1), finished: this.over };
      } else if (seat.doing === 'fly') {
        this._note(seat, 'fly', { from: seat.at, to: seat.to, arrived: false });
        result = {
          ok: false,
          error: `the game ended during the flight to ${seat.to}: the cargo stays in the hold`,
          finished: true,
          score: this.score(seat),
        };
      } else {
        this._note(seat, 'wait', { minutes });
        result = { ok: true, waitedMinutes: minutes, minutesLeft: round((this.limit - this.t) / 60, 1), finished: this.over };
      }
      seat.busyUntil = null;
      seat.to = null;
      seat.doing = '';
      answers.push({ name: seat.name, result });
    }
    return answers;
  }

  // The result of a seat, in the shape the record of games expects.
  result(seat) {
    return {
      score: this.score(seat),
      coins: seat.account.wallet.coins,
      holdValue: Math.round(this.holdValue(seat)),
      actions: seat.actions,
      flights: seat.flights,
      minutesPlayed: round(this.t / 60, 1),
      quarries: [],
      ledger: { trade: Math.round(seat.account.ledger.trade || 0), mining: 0 },
      story: seat.log,
      finished: true,
    };
  }
}
