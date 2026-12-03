// The economy: goods, markets with moving prices, the hold of the craft, quarries the player owns.
// Pure rules: no rendering, no browser, no clock of its own. Design: docs/economy.md.
//
// Prices are coins per kilogram. The price of a good at a market is
//   base price x level of the market x priceFactor x glut(g)
// where g is how much the player has sold there lately (kilograms; negative after buying). Selling
// pushes the price down, buying pushes it up, and g fades back to zero with time. A purchase costs
// the same price plus the spread of the market, so buying and selling at one place always loses.
//
// Everybody who trades has an account: a wallet, a hold and books of their own. The player is one
// account, the resident traders (residents.js) and, later, outside agents are the others. The prices
// are common: whoever sells pushes them down for everybody.

import { t } from './text.js';

export const DEFAULT_ECONOMY_CONFIG = {
  priceFactor: 1, // multiplier of every price
  spread: 0.12, // buying costs this much more than selling brings
  depth: 400, // kilograms sold at once that push the price most of the way down
  // A market does not take a hold full of pearls as easily as a hold full of fish: the depth for a
  // good is the depth above times (depthPrice / its price) to the power valueDepth, kept between
  // depthMin and depthMax. With valueDepth 0 every good has the same depth in kilograms.
  valueDepth: 0,
  depthPrice: 2, // the price per kg of a good whose depth is exactly `depth`
  depthMin: 0.15,
  depthMax: 1.5,
  floor: 0.5, // the price never falls below this share of the normal one
  ceiling: 1.6, // ... and never rises above this one
  recoverSeconds: 600, // time for a pushed price to come most of the way back
  truckCapacity: 400, // kg of ore in the quarry truck
  digRate: 30, // kg of ore per second while the truck stands on a heap
  oreFactor: 1, // multiplier of the ore in every heap
  layerBonus: 300, // coins for a worked-out layer (times the number of the layer)
  layerRichness: 1.35, // each deeper layer holds this much more ore
  layerPriceFactor: 0.6, // a deeper layer costs this share of the quarry price (times the number of the layer)
};

export const MAX_LAYERS = 3;
const SWEEP = 3; // kg: what is left of a heap below this is taken at once (no hunting for the last crumb)

export class Economy {
  // def: data/economy.json; wallet: an object with `coins` (the mission system).
  constructor(def, wallet) {
    this.config = { ...DEFAULT_ECONOMY_CONFIG, ...(def.config || {}) };
    this.goods = def.goods;
    this.goodById = new Map(def.goods.map((g) => [g.id, g]));
    this.markets = def.markets;
    this.marketById = new Map(def.markets.map((m) => [m.id, m]));
    this.quarries = def.quarries || [];
    this.quarryById = new Map(this.quarries.map((q) => [q.id, q]));
    for (const m of this.markets)
      for (const g of Object.keys(m.levels)) if (!this.goodById.has(g)) throw new Error(`market "${m.id}": unknown good "${g}"`);
    for (const q of this.quarries) {
      if (!this.goodById.has(q.good)) throw new Error(`quarry "${q.id}": unknown good "${q.good}"`);
      if (!this.marketById.has(q.market)) throw new Error(`quarry "${q.id}": unknown market "${q.market}"`);
    }
    this.wallet = wallet;
    this.player = { id: 'player', wallet, hold: {}, ledger: {} };
    this.accounts = new Map(); // id -> { id, wallet: { coins }, hold, ledger }: everybody but the player
    this.events = []; // { type: 'heap' | 'layer' | 'truckFull', quarry, ... } for the screen and the sound
    // (marketId) -> the share the player buys cheaper and sells dearer at that market: his name among
    // the people of the island (reputation.js). Asked for the player only; nobody else has an edge.
    this.priceEdge = null;
    this.reset();
  }

  // The hold and the books of the player under their old names.
  get hold() {
    return this.player.hold;
  }

  set hold(value) {
    this.player.hold = value;
  }

  get ledger() {
    return this.player.ledger;
  }

  set ledger(value) {
    this.player.ledger = value;
  }

  get lastSale() {
    return this.player.lastSale;
  }

  // The account of somebody who is not the player; opened with `coins` the first time it is asked for.
  account(id, coins = 0) {
    let account = this.accounts.get(id);
    if (!account) {
      account = { id, wallet: { coins }, hold: {}, ledger: { trade: 0 } };
      this.accounts.set(id, account);
    }
    return account;
  }

  reset() {
    this.glut = {}; // "market:good" -> kg
    this.hold = {}; // good -> { kg, paid, own }: paid - coins spent on it, own - kg that came from the player's quarries
    this.ledger = { missions: 0, trade: 0, mining: 0, hunting: 0, fishing: 0 }; // coins each way of earning has brought
    this.accounts.clear();
    // quarry id -> { layer, heaps: [kg left], total, store, truckKg }: every quarry has its own truck.
    // A quarry bought by another account also carries `owner`, the id of that account; without it
    // the quarry is the player's (so the game of one player and its saved games are what they were).
    this.owned = {};
    this.events.length = 0;
  }

  // ----- prices -----

  _depth(market, goodId) {
    const c = this.config;
    const base = market.depth || c.depth;
    if (!(c.valueDepth > 0) || goodId === undefined) return base;
    const price = this.goodById.get(goodId)?.price;
    if (!(price > 0)) return base;
    return base * Math.max(c.depthMin, Math.min(c.depthMax, Math.pow(c.depthPrice / price, c.valueDepth)));
  }

  // How many kilograms of a good a market takes before its price has given most of the way.
  depthOf(marketId, goodId) {
    const market = this.marketById.get(marketId);
    return market ? this._depth(market, goodId) : 0;
  }

  // The glut factor and its integral (so that selling in one go or in pieces brings the same).
  _factor(g, depth) {
    const a = g >= 0 ? 1 - this.config.floor : this.config.ceiling - 1;
    return 1 - a * Math.tanh(g / depth);
  }

  _integral(g, depth) {
    const a = g >= 0 ? 1 - this.config.floor : this.config.ceiling - 1;
    const x = Math.abs(g / depth);
    // ln cosh x, safe for large x
    const lncosh = x + Math.log1p(Math.exp(-2 * x)) - Math.LN2;
    return g - a * depth * lncosh;
  }

  _nominal(market, goodId) {
    const level = market.levels[goodId];
    return level === undefined ? null : this.goodById.get(goodId).price * level * this.config.priceFactor;
  }

  // What a kilogram sells for at the market now; null if the market does not trade the good.
  price(marketId, goodId) {
    const market = this.marketById.get(marketId);
    const nominal = market ? this._nominal(market, goodId) : null;
    if (nominal === null) return null;
    return nominal * this._factor(this.glut[`${marketId}:${goodId}`] || 0, this._depth(market, goodId));
  }

  buyPrice(marketId, goodId) {
    const p = this.price(marketId, goodId);
    return p === null ? null : p * (1 + this.config.spread);
  }

  // The edge an account has at a market: it buys this share cheaper and sells this share dearer.
  // Only the player can have one, and it is never so large that buying and selling at one place pays.
  edge(marketId, who = this.player) {
    if (who !== this.player || !this.priceEdge) return 0;
    const edge = this.priceEdge(marketId);
    const limit = (0.9 * this.config.spread) / (2 + this.config.spread);
    return edge > 0 ? Math.min(edge, limit) : 0;
  }

  // Coins for selling `kg` at once (not rounded).
  _revenue(market, goodId, kg) {
    const g = this.glut[`${market.id}:${goodId}`] || 0;
    const d = this._depth(market, goodId);
    return this._nominal(market, goodId) * (this._integral(g + kg, d) - this._integral(g, d));
  }

  _cost(market, goodId, kg) {
    const g = this.glut[`${market.id}:${goodId}`] || 0;
    const d = this._depth(market, goodId);
    return this._nominal(market, goodId) * (1 + this.config.spread) * (this._integral(g, d) - this._integral(g - kg, d));
  }

  // What `kg` of a good cost at a market now, and what they bring there (not rounded; null - not traded).
  // ahead: kilograms somebody else will have sold there first.
  cost(marketId, goodId, kg) {
    const market = this.marketById.get(marketId);
    return market && this._nominal(market, goodId) !== null ? this._cost(market, goodId, kg) : null;
  }

  revenue(marketId, goodId, kg, ahead = 0) {
    const market = this.marketById.get(marketId);
    if (!market || this._nominal(market, goodId) === null) return null;
    const g = (this.glut[`${marketId}:${goodId}`] || 0) + ahead;
    const d = this._depth(market, goodId);
    return this._nominal(market, goodId) * (this._integral(g + kg, d) - this._integral(g, d));
  }

  // Prices come back with time.
  tick(dt) {
    const k = Math.exp(-dt / this.config.recoverSeconds);
    for (const key of Object.keys(this.glut)) {
      this.glut[key] *= k;
      if (Math.abs(this.glut[key]) < 0.5) delete this.glut[key];
    }
  }

  // ----- the hold -----

  holdMass(who = this.player) {
    let kg = 0;
    for (const item of Object.values(who.hold)) kg += item.kg;
    return kg;
  }

  holdList() {
    return Object.entries(this.hold).map(([good, item]) => ({
      good,
      name: this.goodById.get(good).name,
      kg: item.kg,
      paid: item.paid,
      own: item.own,
    }));
  }

  _put(goodId, kg, paid, own, who = this.player) {
    const item = who.hold[goodId] || (who.hold[goodId] = { kg: 0, paid: 0, own: 0 });
    item.kg += kg;
    item.paid += paid;
    item.own += own;
  }

  // ----- trading: each command returns '' or the reason of the refusal -----
  // who: the account that trades (the player if not given).

  // capacity: kg the craft can still take (its hold minus the cargo of a mission).
  buy(marketId, goodId, kg, capacity, who = this.player) {
    const market = this.marketById.get(marketId);
    if (!market || this._nominal(market, goodId) === null) return t('здесь этим не торгуют');
    if (!(kg > 0)) return t('нечего покупать');
    if (this.holdMass(who) + kg > capacity + 1e-6) return t('в трюм влезет ещё {0} кг', Math.max(0, Math.floor(capacity - this.holdMass(who))));
    const cost = Math.ceil(this._cost(market, goodId, kg) * (1 - this.edge(marketId, who)));
    if (cost > who.wallet.coins) return t('не хватает {0} монет', cost - who.wallet.coins);
    who.wallet.coins -= cost;
    this.glut[`${marketId}:${goodId}`] = (this.glut[`${marketId}:${goodId}`] || 0) - kg;
    this._put(goodId, kg, cost, 0, who);
    return '';
  }

  // How many whole kilograms the coins and the free room allow to buy.
  affordable(marketId, goodId, capacity, who = this.player) {
    const market = this.marketById.get(marketId);
    if (!market || this._nominal(market, goodId) === null) return 0;
    let lo = 0;
    let hi = Math.max(0, Math.floor(capacity - this.holdMass(who)));
    const share = 1 - this.edge(marketId, who);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (Math.ceil(this._cost(market, goodId, mid) * share) <= who.wallet.coins) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  sell(marketId, goodId, kg, who = this.player) {
    const market = this.marketById.get(marketId);
    if (!market || this._nominal(market, goodId) === null) return t('здесь это не покупают');
    const item = who.hold[goodId];
    if (!item || !(kg > 0)) return t('нечего продавать');
    kg = Math.min(kg, item.kg);
    const revenue = Math.floor(this._revenue(market, goodId, kg) * (1 + this.edge(marketId, who)));
    const share = kg / item.kg;
    const paid = item.paid * share;
    const own = item.own * share;
    who.wallet.coins += revenue;
    this.glut[`${marketId}:${goodId}`] = (this.glut[`${marketId}:${goodId}`] || 0) + kg;
    // the books: ore of the player's own quarries is "mining", the rest is "trade" (profit, not turnover)
    const mined = revenue * (own / kg);
    // what the player dug or caught himself: ore is "mining", anything else (fish) is "fishing"
    const way = this.goodById.get(goodId).ore ? 'mining' : 'fishing';
    if (mined) who.ledger[way] = (who.ledger[way] || 0) + mined;
    who.ledger.trade = (who.ledger.trade || 0) + revenue - mined - paid;
    item.kg -= kg;
    item.paid -= paid;
    item.own -= own;
    if (item.kg < 0.01) delete who.hold[goodId];
    who.lastSale = { good: goodId, kg, revenue, profit: Math.round(revenue - paid) };
    return '';
  }

  // Pirates took everything. Returns what was lost: { kg, paid }.
  rob() {
    const lost = { kg: this.holdMass(), paid: 0 };
    for (const item of Object.values(this.hold)) lost.paid += item.paid;
    this.hold = {};
    this.ledger.trade -= lost.paid;
    return lost;
  }

  // Fish the player caught goes into the hold for nothing. Returns the kg that found room.
  addCatch(kg, capacity) {
    const room = Math.max(0, capacity - this.holdMass());
    const taken = Math.min(kg, room);
    if (taken > 0) this._put('fish', taken, 0, taken);
    return taken;
  }

  // A shark (or anything else) takes a share of one good from the hold. Returns the kg lost.
  lose(goodId, kg) {
    const item = this.hold[goodId];
    if (!item || !(kg > 0)) return 0;
    const lost = Math.min(kg, item.kg);
    const share = lost / item.kg;
    item.paid -= item.paid * share;
    item.own -= item.own * share;
    item.kg -= lost;
    if (item.kg < 0.01) delete this.hold[goodId];
    return lost;
  }

  // Coins that came from somewhere else (missions, pirates shot down): only the books.
  // who: the account whose books they are (the player if not given).
  earned(way, coins, who = this.player) {
    who.ledger[way] = (who.ledger[way] || 0) + coins;
  }

  // What the market screen shows: every good the market trades, with prices and a hint where to take it.
  quote(marketId) {
    const market = this.marketById.get(marketId);
    if (!market) return [];
    return this.goods
      .filter((g) => market.levels[g.id] !== undefined)
      .map((g) => {
        const level = market.levels[g.id];
        const item = this.hold[g.id];
        // where the good is dearest and cheapest (by the normal prices, not counting the glut)
        let best = null;
        let cheapest = null;
        for (const other of this.markets) {
          const l = other.levels[g.id];
          if (l === undefined || other.id === marketId) continue;
          // a far market (the Moon) is not offered as the place to sell: few can get there
          if (!other.far && (!best || l > best.level)) best = { market: other.id, name: other.name, level: l };
          if (!cheapest || l < cheapest.level) cheapest = { market: other.id, name: other.name, level: l };
        }
        return {
          good: g.id,
          name: g.name,
          ore: !!g.ore,
          sell: this.price(marketId, g.id),
          buy: this.buyPrice(marketId, g.id),
          kind: level <= 0.85 ? 'cheap' : level >= 1.3 ? 'dear' : 'normal',
          moved: (this.glut[`${marketId}:${g.id}`] || 0) / this._depth(market, g.id), // > 0: the player has pushed the price down
          inHold: item ? item.kg : 0,
          paidPerKg: item && item.kg > 0 ? item.paid / item.kg : 0,
          best: best && best.level > level ? { name: best.name, price: g.price * best.level * this.config.priceFactor } : null,
          cheapest: cheapest && cheapest.level < level ? { name: cheapest.name, price: g.price * cheapest.level * this.config.priceFactor } : null,
        };
      });
  }

  // The table "prices on every island": rows are goods, columns are markets (null - not traded).
  priceTable() {
    return this.goods.map((g) => ({
      good: g.id,
      name: g.name,
      ore: !!g.ore,
      prices: this.markets.map((m) => {
        const p = this.price(m.id, g.id);
        const level = m.levels[g.id];
        return p === null ? null : { price: p, kind: level <= 0.85 ? 'cheap' : level >= 1.3 ? 'dear' : 'normal' };
      }),
    }));
  }

  // The most profitable routes now: buy at "from", sell at "to". One (the best) per good.
  routes(limit = 3) {
    const out = [];
    for (const g of this.goods) {
      if (g.ore) continue; // ore is dug, not bought
      let best = null;
      for (const from of this.markets) {
        const buy = this.buyPrice(from.id, g.id);
        if (buy === null) continue;
        for (const to of this.markets) {
          const sell = to.id === from.id ? null : this.price(to.id, g.id);
          if (sell === null) continue;
          if (!best || sell - buy > best.margin) best = { good: g.id, name: g.name, from: from.name, to: to.name, buy, sell, margin: sell - buy };
        }
      }
      if (best && best.margin > 0) out.push(best);
    }
    return out.sort((a, b) => b.margin - a.margin).slice(0, limit);
  }

  // ----- quarries -----

  _heapOre(q, layer) {
    return q.orePerCell * this.config.oreFactor * Math.pow(this.config.layerRichness, layer - 1);
  }

  _openLayer(q, layer) {
    const ore = this._heapOre(q, layer);
    const heaps = new Array(q.rows * q.cols).fill(ore);
    const before = this.owned[q.id];
    const state = { layer, heaps, total: ore * heaps.length, store: before?.store || 0, truckKg: before?.truckKg || 0, paidBonus: false };
    if (before?.owner) state.owner = before.owner; // a deeper layer stays with the same owner
    return state;
  }

  // Ore in a whole heap of the open layer of a quarry (of the first layer if it is not owned), kg.
  heapOre(id) {
    return this._heapOre(this.quarryById.get(id), this.owned[id]?.layer || 1);
  }

  quarryState(id) {
    return this.owned[id] || null;
  }

  // The account a quarry belongs to: the player, another account, or null if nobody has bought it.
  quarryOwner(id) {
    const state = this.owned[id];
    if (!state) return null;
    return state.owner ? this.accounts.get(state.owner) || null : this.player;
  }

  // Ore in the truck of a quarry, kg.
  truckLoad(id) {
    return this.owned[id]?.truckKg || 0;
  }

  // Ore still in the ground of the open layer, kg.
  quarryLeft(id) {
    const state = this.owned[id];
    if (!state) return 0;
    let left = 0;
    for (const kg of state.heaps) left += kg;
    return left;
  }

  layerPrice(id) {
    const q = this.quarryById.get(id);
    const state = this.owned[id];
    if (!q || !state || state.layer >= MAX_LAYERS) return null;
    return Math.round(q.price * this.config.layerPriceFactor * state.layer);
  }

  quarryList() {
    return this.quarries.map((q) => {
      const state = this.owned[q.id];
      const left = this.quarryLeft(q.id);
      const good = this.goodById.get(q.good);
      return {
        id: q.id,
        name: q.name,
        island: q.island,
        market: q.market,
        good: q.good,
        goodName: good.name,
        price: q.price,
        affordable: this.wallet.coins >= q.price,
        // the player's own; `taken`: bought by another account (an outside agent in the same world)
        owned: !!state && !state.owner,
        taken: !!state && !!state.owner,
        ownerId: state?.owner || '',
        layer: state ? state.layer : 0,
        layers: MAX_LAYERS,
        total: state ? state.total : this._heapOre(q, 1) * q.rows * q.cols,
        left,
        progress: state ? 1 - left / state.total : 0,
        store: state ? state.store : 0,
        truck: state ? state.truckKg || 0 : 0,
        done: !!state && left <= 0,
        nextLayerPrice: this.layerPrice(q.id),
        // what the whole first layer is worth at the normal price of the best market
        worth: Math.round(
          this._heapOre(q, 1) * q.rows * q.cols * good.price * Math.max(...this.markets.map((m) => m.levels[q.good] || 0)) * this.config.priceFactor,
        ),
      };
    });
  }

  // who: the account that buys (the player if not given). A quarry has one owner.
  buyQuarry(id, who = this.player) {
    const q = this.quarryById.get(id);
    if (!q) return t('такого карьера нет');
    if (this.owned[id]) return this.quarryOwner(id) === who ? t('карьер уже твой') : t('карьер уже куплен другим');
    if (who.wallet.coins < q.price) return t('не хватает {0} монет', q.price - who.wallet.coins);
    who.wallet.coins -= q.price;
    this.owned[id] = this._openLayer(q, 1);
    if (who !== this.player) this.owned[id].owner = who.id;
    return '';
  }

  buyLayer(id, who = this.player) {
    const q = this.quarryById.get(id);
    const state = this.owned[id];
    if (!q || !state || this.quarryOwner(id) !== who) return t('карьер не куплен');
    if (this.quarryLeft(id) > 0) return t('сначала выработай этот пласт');
    const price = this.layerPrice(id);
    if (price === null) return t('глубже копать некуда: карьер выработан полностью');
    if (who.wallet.coins < price) return t('не хватает {0} монет', price - who.wallet.coins);
    who.wallet.coins -= price;
    this.owned[id] = this._openLayer(q, state.layer + 1);
    return '';
  }

  // The truck stands on heap `index` for `dt` seconds. Returns the kg that went into the truck.
  dig(id, index, dt) {
    const state = this.owned[id];
    if (!state || !(state.heaps[index] > 0)) return 0;
    const room = this.config.truckCapacity - (state.truckKg || 0);
    if (room <= 0) return 0;
    let kg = Math.min(this.config.digRate * dt, state.heaps[index], room);
    if (state.heaps[index] - kg < SWEEP && state.heaps[index] <= room) kg = state.heaps[index];
    state.heaps[index] -= kg;
    state.truckKg = (state.truckKg || 0) + kg;
    if (state.heaps[index] <= 0) {
      state.heaps[index] = 0;
      this.events.push({ type: 'heap', quarry: id, index, left: state.heaps.filter((h) => h > 0).length });
    }
    if (this.config.truckCapacity - state.truckKg < 0.5) this.events.push({ type: 'truckFull', quarry: id });
    if (!state.paidBonus && this.quarryLeft(id) <= 0) {
      state.paidBonus = true;
      const bonus = this.config.layerBonus * state.layer;
      const owner = this.quarryOwner(id) || this.player;
      owner.wallet.coins += bonus;
      this.earned('mining', bonus, owner);
      this.events.push({ type: 'layer', quarry: id, layer: state.layer, bonus, last: state.layer >= MAX_LAYERS });
    }
    return kg;
  }

  // The truck tips its load at the store of the quarry. Returns the kg unloaded.
  unloadTruck(id) {
    const state = this.owned[id];
    if (!state || !(state.truckKg > 0)) return 0;
    const kg = state.truckKg;
    state.store += kg;
    state.truckKg = 0;
    return kg;
  }

  // Ore from the store of a quarry goes into the hold (at the market of its island). Free of charge.
  // who: the account that loads (the player if not given); only the owner of the quarry may.
  loadFromStore(id, kg, capacity, who = this.player) {
    const q = this.quarryById.get(id);
    const state = this.owned[id];
    if (!q || !state || this.quarryOwner(id) !== who) return t('карьер не куплен');
    if (state.store < 0.5) return t('склад карьера пуст');
    const room = capacity - this.holdMass(who);
    if (room < 1) return t('трюм полон');
    kg = Math.min(kg, state.store, room);
    state.store -= kg;
    this._put(q.good, kg, 0, kg, who);
    return '';
  }

  // ----- saved games -----

  serialize() {
    const accounts = [...this.accounts.values()].map((a) => ({ id: a.id, coins: a.wallet.coins, hold: a.hold, ledger: a.ledger }));
    return JSON.parse(JSON.stringify({ glut: this.glut, hold: this.hold, ledger: this.ledger, owned: this.owned, accounts }));
  }

  restore(data) {
    this.reset();
    if (!data) return;
    const copy = JSON.parse(JSON.stringify(data));
    this.glut = copy.glut || {};
    this.hold = copy.hold || {};
    this.ledger = { ...this.ledger, ...(copy.ledger || {}) };
    this.owned = copy.owned || {};
    // an old save had one truck for all the quarries: its load goes to the truck of its quarry
    if (copy.truck?.quarry && this.owned[copy.truck.quarry] && copy.truck.kg > 0) this.owned[copy.truck.quarry].truckKg = copy.truck.kg;
    for (const a of copy.accounts || []) {
      const account = this.account(a.id, a.coins || 0);
      account.hold = a.hold || {};
      account.ledger = { trade: 0, ...(a.ledger || {}) };
    }
    // goods and quarries that are no longer in the game are dropped
    for (const who of [this.player, ...this.accounts.values()])
      for (const good of Object.keys(who.hold)) if (!this.goodById.has(good)) delete who.hold[good];
    // ... and so is a quarry whose owner is an account the save does not have
    for (const id of Object.keys(this.owned)) if (!this.quarryById.has(id) || !this.quarryOwner(id)) delete this.owned[id];
  }
}
