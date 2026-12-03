// One world for several outside agents at once: every agent is a trader with its own account in
// the same economy, among the same resident traders, and they move the same prices for each other.
// Pure rules, no clock of its own.
//
// Two ways to use it. A room of its own (the default): it makes its own economy, residents and
// drivers and moves them itself, in step(). Or "live", as guests in a world somebody else runs - the
// game in the browser: then it is given that world's economy, residents and drivers (`host`), never
// moves them, has no end, lets a guest in at any moment, and is told how much time has passed with
// tick(dt). In a live world a flight does not stop the other moves from being asked: a busy seat is
// told how long it still has, and "wait" means "keep waiting for what I am doing".
//
// Time is shared and is driven by the moves: looking, buying and selling are instant; flying and
// waiting make a seat "busy" until some moment of world time. The world goes on only when every
// seat that is still playing is busy, and then only as far as the earliest of those moments. So a
// slow thinker does not lose anything to a fast one: nobody moves while somebody is still deciding.
//
// Quarries have owners here: the seat that buys a quarry first owns it, and only the owner can hire
// a driver for it or load ore from its store. The driver is paid from the coins of the owner. The
// rules and the numbers are those of a game played alone (agent-world.js): the same prices, the same
// wage, and the same score - coins plus a share of the cargo in the hold; ore still in a store and
// the quarry itself count for nothing.

import { Economy } from './economy.js';
import { Residents, residentPlaces } from './residents.js';
import { Crew } from './crew.js';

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
  // data: { economy, residents, world }; host: { economy, residents, crew } of a world that is run by
  // somebody else (the game in the browser) - then the room is "live", see above
  constructor(data, config = {}, host = null) {
    this.config = { ...DEFAULT_ROOM_CONFIG, ...config };
    this.live = !!host;
    this.places = residentPlaces(data.world, data.economy).places;
    if (host) {
      this.economy = host.economy;
      this.residents = host.residents;
      this.crew = host.crew;
    } else {
      this.economy = new Economy(data.economy, { coins: 0 });
      this.residents = new Residents(data.residents || { traders: [] }, this.economy, residentPlaces(data.world, data.economy));
      this.crew = new Crew(this.economy, data.world.islands);
    }
    this.markets = this.economy.markets.filter((m) => !m.far && (this.places[m.id]?.plane || this.places[m.id]?.boat));
    this.seats = new Map(); // name -> seat
    this.t = 0;
    this.over = false;
  }

  get limit() {
    return this.live ? Infinity : this.config.hours * 3600;
  }

  // Minutes of world time left, or null in a live world, which has no end.
  _left() {
    return this.live ? null : round((this.limit - this.t) / 60, 1);
  }

  // A new player takes a seat. Returns the seat or null if the name is taken or the game has begun.
  join(name) {
    if (this.seats.has(name) || (this.t > 0 && !this.live)) return null;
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

  // The quarries a seaplane can reach (the one on the Moon is not among them), as the economy lists them.
  _quarryList() {
    return this.economy.quarryList().filter((q) => this.markets.find((m) => m.id === q.market));
  }

  // The seat a quarry belongs to, or null if nobody has bought it.
  owner(id) {
    const account = this.economy.quarryOwner(id);
    if (!account) return null;
    for (const seat of this.seats.values()) if (seat.account === account) return seat;
    return null;
  }

  // Ids of the quarries of a seat.
  quarriesOf(seat) {
    return Object.keys(this.economy.owned).filter((id) => this.economy.quarryOwner(id) === seat.account);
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
    if (tool === 'quarries') return this.quarries(seat);
    if (this.over || seat.finished) return { ok: false, error: 'the game is over: only looking still answers' };
    if (seat.busyUntil !== null) {
      // in a live world "wait" while under way means "tell me when I am there"
      if (this.live && tool === 'wait') return { ok: true, pending: true };
      return {
        ok: false,
        error: this.live
          ? `you are busy (${seat.doing}${seat.to ? ' to ' + seat.to : ''}) for ${round((seat.busyUntil - this.t) / 60, 1)} more minutes: call "wait" to wait for it`
          : `you are busy (${seat.doing}) until the world reaches minute ${round(seat.busyUntil / 60, 1)}`,
      };
    }
    if (tool === 'buy') return this.buy(seat, args.good, args.kg);
    if (tool === 'sell') return this.sell(seat, args.good, args.kg);
    if (tool === 'fly') return this.fly(seat, args.market);
    if (tool === 'wait') return this.wait(seat, args.minutes);
    if (tool === 'buy_quarry') return this.buyQuarry(seat, args.quarry);
    if (tool === 'hire_driver') return this.hireDriver(seat, args.quarry);
    if (tool === 'dismiss_driver') return this.dismissDriver(seat, args.quarry);
    if (tool === 'load_ore') return this.loadOre(seat, args.quarry, args.kg);
    if (tool === 'finish') {
      // a seat that has left pays nobody: its drivers are paid off, so the score it is told now stays
      for (const id of this.quarriesOf(seat)) if (this.crew.info(id).hired) this.crew.dismiss(id);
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
      minutesLeft: this._left(),
      busyMinutes: seat.busyUntil !== null ? round((seat.busyUntil - this.t) / 60, 1) : 0,
      coins: seat.account.wallet.coins,
      hold: Object.entries(seat.account.hold).map(([good, item]) => ({ good, kg: round(item.kg, 1), paid: Math.round(item.paid) })),
      freeKg: round(this.config.capacity - this.economy.holdMass(seat.account), 1),
      capacityKg: this.config.capacity,
      score: this.score(seat),
      finished: this.over || seat.finished,
      quarries: this._quarryList()
        .filter((q) => this.economy.quarryOwner(q.id) === seat.account)
        .map((q) => {
          const driver = this.crew.info(q.id);
          return {
            id: q.id,
            market: q.market,
            good: q.good,
            storeKg: Math.round(q.store),
            inGroundKg: Math.round(q.left),
            driver: driver.hired ? driver.status : 'none',
          };
        }),
      standings: this.standings(),
    };
  }

  standings() {
    return [...this.seats.values()].map((s) => ({ player: s.name, score: this.score(s) })).sort((a, b) => b.score - a.score);
  }

  overview(seat) {
    const goods = this.economy.goods.map((g) => g.id);
    return {
      ok: true,
      at: seat.at,
      note: 'sell price per kg now; buying costs 12% more than the sell price of the same market; "-" = not traded there; ore (iron, sulfur, copper, crystal) cannot be bought, only dug',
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
      goods: this.economy.quote(market.id).map((g) => ({ good: g.good, sell: round(g.sell), buy: g.ore ? null : round(g.buy), ore: g.ore })),
    };
  }

  // The resident traders and the other players: where each is, what it carries, where to; and who
  // owns which quarry.
  neighbours(seat) {
    return {
      ok: true,
      quarries: this._quarryList()
        .filter((q) => q.owned || q.taken)
        .map((q) => ({ id: q.id, market: q.market, good: q.good, owner: this.owner(q.id)?.name ?? (q.owned ? 'the player of this world' : null) })),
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
    if (!this.economy.goodById.has(good)) return { ok: false, error: `no good "${good}"` };
    if (this.economy.goodById.get(good).ore) return { ok: false, error: 'ore is not sold at markets: it is dug in a quarry' };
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

  // ----- quarries: one owner each -----

  // Every quarry, for any seat: who owns it, what is in the ground and in the store, the driver.
  quarries(seat) {
    return {
      ok: true,
      note: `a quarry is bought once and has one owner: whoever buys it first; only the owner can hire a driver for it and load its ore; a hired driver digs the ore and brings it to the store of the quarry, taking ${Math.round(this.crew.config.wageShare * 100)}% of its normal price from the coins of the owner for every truckload (${this.economy.config.truckCapacity} kg); without a driver nothing is dug; ore is loaded from the store for free when the owner stands at the market of the quarry`,
      quarries: this._quarryList().map((q) => {
        const owner = this.owner(q.id);
        const driver = this.crew.info(q.id);
        return {
          id: q.id,
          market: q.market,
          good: q.good,
          price: q.price,
          owner: owner ? owner.name : q.owned ? 'the player of this world' : null,
          yours: owner === seat,
          oreInLayerKg: Math.round(q.total),
          inGroundKg: q.owned || q.taken ? Math.round(q.left) : Math.round(q.total),
          storeKg: Math.round(q.store),
          driver: driver.hired ? driver.status : 'none',
          wagePerTruckload: this.crew.wage(q.id, this.economy.config.truckCapacity),
        };
      }),
    };
  }

  // '' if the quarry is the seat's own, or the words of the refusal.
  _notMine(seat, id) {
    const q = this.economy.quarryById.get(id);
    if (!q || !this.markets.find((m) => m.id === q.market)) return `no quarry "${id}"`;
    const owner = this.owner(id);
    if (owner === seat) return '';
    return owner ? `you do not own this quarry: it belongs to ${owner.name}` : 'you do not own this quarry';
  }

  buyQuarry(seat, id) {
    const q = this.economy.quarryById.get(id);
    if (!q || !this.markets.find((m) => m.id === q.market)) return { ok: false, error: `no quarry "${id}"` };
    const owner = this.owner(id);
    if (owner === seat) return { ok: false, error: 'this quarry is already yours' };
    if (owner || this.economy.quarryState(id)) return { ok: false, error: `this quarry already belongs to ${owner ? owner.name : 'somebody else'}` };
    const coins = seat.account.wallet.coins;
    if (coins < q.price) return { ok: false, error: `not enough coins: the quarry costs ${q.price}, you have ${coins}` };
    this.economy.buyQuarry(id, seat.account);
    this._note(seat, 'buyQuarry', { id, coins: -q.price });
    return { ok: true, quarry: id, paid: q.price, coins: seat.account.wallet.coins };
  }

  hireDriver(seat, id) {
    const problem = this._notMine(seat, id);
    if (problem) return { ok: false, error: problem };
    if (this.crew.info(id).hired) return { ok: false, error: 'a driver already works there' };
    this.crew.hire(id);
    this._note(seat, 'hireDriver', { id });
    return { ok: true, quarry: id, wagePerTruckload: this.crew.wage(id, this.economy.config.truckCapacity) };
  }

  dismissDriver(seat, id) {
    const problem = this._notMine(seat, id);
    if (problem) return { ok: false, error: problem };
    if (!this.crew.info(id).hired) return { ok: false, error: 'there is no driver at this quarry' };
    this.crew.dismiss(id);
    this._note(seat, 'dismissDriver', { id });
    return { ok: true, quarry: id };
  }

  loadOre(seat, id, kg) {
    const problem = this._notMine(seat, id);
    if (problem) return { ok: false, error: problem };
    const q = this.economy.quarryById.get(id);
    if (q.market !== seat.at) return { ok: false, error: `the store of this quarry is at ${q.market}, you are at ${seat.at}` };
    if (!(kg > 0)) return { ok: false, error: 'kg must be a positive number' };
    const before = this.economy.holdMass(seat.account);
    const refused = this.economy.loadFromStore(id, kg, this.config.capacity, seat.account);
    if (refused)
      return {
        ok: false,
        error: `nothing loaded: the store has ${Math.round(this.economy.quarryState(id).store)} kg, the hold has ${round(this.config.capacity - before, 1)} kg of room`,
      };
    const loaded = round(this.economy.holdMass(seat.account) - before, 1);
    this._note(seat, 'loadOre', { id, kg: loaded });
    return {
      ok: true,
      loaded,
      good: q.good,
      storeKg: Math.round(this.economy.quarryState(id).store),
      freeKg: round(this.config.capacity - this.economy.holdMass(seat.account), 1),
    };
  }

  // Can the world go on: is every seat that still plays busy?
  ready() {
    if (this.over || !this.seats.size) return false;
    for (const seat of this.seats.values()) if (!seat.finished && seat.busyUntil === null) return false;
    return true;
  }

  // A live world: `dt` seconds have passed in it (its owner has already moved the economy, the
  // residents and the drivers). Returns the answers of the seats that have arrived or finished waiting.
  tick(dt) {
    if (!this.live) throw new Error('tick() is for a live world; a room of its own goes on with step()');
    this.t += dt;
    return this._answers();
  }

  // Where every guest is, for the screen: [{ name, flying, from, to, progress (0..1), at, kg, good, coins }].
  view() {
    const list = [];
    for (const seat of this.seats.values()) {
      if (seat.finished) continue;
      const flying = seat.busyUntil !== null && !!seat.to;
      let good = '';
      let kg = 0;
      for (const [id, item] of Object.entries(seat.account.hold)) {
        kg += item.kg;
        if (!good || item.kg > seat.account.hold[good].kg) good = id;
      }
      list.push({
        name: seat.name,
        flying,
        at: seat.at,
        from: seat.at,
        to: flying ? seat.to : seat.at,
        progress: flying ? Math.max(0, Math.min(1, (this.t - seat.started) / Math.max(1, seat.busyUntil - seat.started))) : 0,
        kg,
        good,
        coins: seat.account.wallet.coins,
      });
    }
    return list;
  }

  // Lets the time pass to the next moment a seat becomes free (or to the end of the game).
  // Returns the answers that were pending: [{ name, result }].
  step() {
    if (this.live) throw new Error('a live world is moved by its owner: use tick(dt)');
    if (!this.ready()) return [];
    let next = this.limit;
    for (const seat of this.seats.values()) if (!seat.finished && seat.busyUntil !== null && seat.busyUntil < next) next = seat.busyUntil;
    while (this.t < next - 1e-9) {
      const dt = Math.min(this.config.tick, next - this.t);
      this.economy.tick(dt);
      this.residents.tick(dt);
      this.crew.tick(dt);
      this.t += dt;
    }
    this.crew.events.length = 0;
    this.economy.events.length = 0;
    if (this.t >= this.limit - 1e-9) this.over = true;
    return this._answers();
  }

  // The answers of the seats whose flight or wait is over by now.
  _answers() {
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
        result = { ok: true, at: seat.at, tookMinutes: minutes, minutesLeft: this._left(), finished: this.over };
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
        result = { ok: true, waitedMinutes: minutes, minutesLeft: this._left(), finished: this.over };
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
      quarries: this.quarriesOf(seat),
      ledger: { trade: Math.round(seat.account.ledger.trade || 0), mining: Math.round(seat.account.ledger.mining || 0) },
      story: seat.log,
      finished: true,
    };
  }
}
