// Cultures of the islands and the name the player has made among each of them.
// Pure rules: no rendering, no browser, no random numbers. Design: docs/economy.md, section 8.
//
// Every island with people has a culture (data/cultures.json): who lives there, what they value.
// The player has a name with each of them, 0..100 points, and a rank that follows from the points:
// stranger, guest, friend, one of us. The game only reports facts ("a mission was delivered", "goods
// were sold", "a pirate was shot down here"); how much a fact is worth to which island is decided
// here, by the weights of the culture.
//
// A rank gives: a price edge at the market of the island (asked by the economy, for the player only),
// a bonus to the reward of missions that start on the island (asked by the missions), and a gift of
// coins the first time the rank is reached.

export const REPUTATION_RANKS = ['stranger', 'guest', 'friend', 'own'];
export const REPUTATION_DEEDS = ['mission', 'trade', 'find', 'trial', 'pirate', 'fire'];
export const REPUTATION_MAX = 100;

export const DEFAULT_REPUTATION_CONFIG = {
  gainFactor: 1, // multiplier of everything that adds to a name
  lossFactor: 1, // multiplier of everything that takes from it
  // points at which a rank begins
  guestAt: 15,
  friendAt: 45,
  ownAt: 80,
  // coins given once, when the rank is reached for the first time
  guestGift: 150,
  friendGift: 500,
  ownGift: 1500,
  // the share of the top price edge and of the top mission bonus a rank has ("one of us" has all of it)
  guestShare: 0.3,
  friendShare: 0.6,
  edgeTop: 0.05, // "one of us" buys this share cheaper and sells this share dearer at the market of the island
  missionBonusTop: 0.2, // ... and is paid this share more for a mission that starts on the island
  // a mission delivered: missionBase points plus one for every missionPerCoins of its reward (missionMax
  // at most) to the island it was brought to, and missionFromShare of that to the island it came from
  missionBase: 3,
  missionPerCoins: 100,
  missionMax: 12,
  missionFromShare: 0.5,
  // goods sold: only what the island needs (a market level from needLevel up, or a good its people wait
  // for), by the profit of the sale. The island has an appetite: the first coins count most, and
  // tradeMax points is all that one filling of it can bring; tradeCoins of profit fill it most of the
  // way, and it comes most of the way back in tradeRecoverSeconds.
  needLevel: 1.3,
  tradeMax: 10,
  tradeCoins: 600,
  tradeRecoverSeconds: 1200,
  findPoints: 5, // a hidden thing found on the island or near it (once each)
  trialPoints: 10, // the cube world of the island finished (once each)
  piratePoints: 3, // a pirate shot down near the island
  firePoints: 6, // a fire put out on the island (on top of the mission itself)
  cargoLostPoints: 6, // the cargo of a mission lost or abandoned: taken from both ends of the mission
  crashPoints: 4, // a crash on the runway of the island
  near: 2500, // m from the shore of an island that still count as "near it"
  spaceAltitude: 15000, // m: above this a place belongs to the Moon and to nothing else
};

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export class Reputation {
  // def: data/cultures.json; world: the world file (islands); economy: data/economy.json (markets, goods);
  // wallet: an object with `coins` (the gifts are paid into it).
  constructor(def, world, economy, wallet) {
    this.config = { ...DEFAULT_REPUTATION_CONFIG, ...(def.config || {}) };
    this.rankNames = { ...(def.ranks || {}) };
    this.deedNames = { ...(def.deeds || {}) };
    const islands = new Map((world.islands || []).map((i) => [i.id, i]));
    this.goodNames = new Map((economy?.goods || []).map((g) => [g.id, g.name]));
    this.levels = {}; // market id -> { good: level }
    this.byMarket = new Map(); // market id -> island id
    this.byAirfield = new Map(); // airfield id -> island id
    const marketOf = {}; // island id -> market id
    for (const island of islands.values()) for (const a of island.airfields || []) this.byAirfield.set(a.id, island.id);
    for (const m of economy?.markets || []) {
      const island = m.airfield ? this.byAirfield.get(m.airfield) : m.island;
      if (!island) continue;
      marketOf[island] = m.id;
      this.levels[m.id] = m.levels;
    }
    this.cultures = (def.cultures || []).map((c) => {
      const island = islands.get(c.island);
      if (!island) throw new Error(`culture "${c.island}": the world has no such island`);
      const values = {};
      for (const deed of REPUTATION_DEEDS) values[deed] = c.values?.[deed] ?? 1;
      const market = marketOf[c.island] || '';
      for (const good of Object.keys(c.goods || {}))
        if (!market || this.levels[market][good] === undefined) throw new Error(`culture "${c.island}": its market does not trade "${good}"`);
      return {
        island: c.island,
        name: island.name,
        people: c.people,
        text: c.text,
        greetings: c.greetings || {},
        values,
        goods: c.goods || {},
        market,
        north: island.north,
        east: island.east,
        reach: island.size / 2,
        altitude: island.altitude || 0,
      };
    });
    this.byIsland = new Map(this.cultures.map((c) => [c.island, c]));
    if (this.byIsland.size !== this.cultures.length) throw new Error('cultures: two entries for one island');
    for (const c of this.cultures) if (c.market) this.byMarket.set(c.market, c.island);
    // (an airfield of an island nobody lives on answers to nobody)
    for (const [airfield, island] of this.byAirfield) if (!this.byIsland.has(island)) this.byAirfield.delete(airfield);
    this.wallet = wallet;
    this.events = []; // { type: 'rank' | 'gift', island, ... } for the screen; the game empties it
    this.reset();
  }

  reset() {
    this.points = {}; // island -> 0..100
    this.gifted = {}; // island -> the highest rank (its number) whose gift has been paid
    this.once = {}; // 'find:<id>' | 'trial:<id>' -> true: deeds that count once
    this.fed = {}; // island -> 0..1: how full its appetite for goods is (fades with time)
    this.last = {}; // island -> { deed, points }: the last thing that moved the name there
    this.earned = 0; // coins the gifts have brought
    for (const c of this.cultures) this.points[c.island] = 0;
    this.events.length = 0;
  }

  // ----- ranks -----

  _rankAt(index) {
    const c = this.config;
    return index <= 0 ? 0 : index === 1 ? c.guestAt : index === 2 ? c.friendAt : c.ownAt;
  }

  _rankShare(index) {
    const c = this.config;
    return index <= 0 ? 0 : index === 1 ? c.guestShare : index === 2 ? c.friendShare : 1;
  }

  _rankGift(index) {
    const c = this.config;
    return index <= 0 ? 0 : index === 1 ? c.guestGift : index === 2 ? c.friendGift : c.ownGift;
  }

  _rank(points) {
    let rank = 0;
    for (let i = 1; i < REPUTATION_RANKS.length; i++) if (points >= this._rankAt(i)) rank = i;
    return rank;
  }

  // The number of the rank on an island: 0 stranger .. 3 one of us (0 where nobody lives).
  rankIndex(island) {
    return this.byIsland.has(island) ? this._rank(this.points[island]) : 0;
  }

  // 'stranger' | 'guest' | 'friend' | 'own'
  rank(island) {
    return REPUTATION_RANKS[this.rankIndex(island)];
  }

  // ----- where a place belongs -----

  // The island a place is on or near (within `near` metres of its shore); null over the open sea.
  // The Moon hangs above the other islands: a place above `spaceAltitude` is near the Moon or near nothing.
  islandAt(north, east, altitude = 0) {
    const c = this.config;
    const high = altitude > c.spaceAltitude;
    let best = null;
    let bestGap = Infinity;
    for (const culture of this.cultures) {
      const inSpace = culture.altitude > c.spaceAltitude;
      if (inSpace !== high) continue;
      const gap = Math.hypot(north - culture.north, east - culture.east) - culture.reach;
      if (gap <= c.near && gap < bestGap) {
        best = culture.island;
        bestGap = gap;
      }
    }
    return best;
  }

  islandOfAirfield(airfield) {
    return this.byAirfield.get(airfield) || null;
  }

  islandOfMarket(market) {
    return this.byMarket.get(market) || null;
  }

  // A point of a mission (see resolvePoint in missions.js): an airfield, or a place on the map.
  islandOfPoint(point) {
    if (!point) return null;
    if (point.airfield) return this.islandOfAirfield(point.airfield);
    return this.islandAt(point.north, point.east, point.elevation || 0);
  }

  // ----- what a rank gives -----

  // The share the player buys cheaper and sells dearer at a market (the economy asks this).
  edge(market) {
    const island = this.byMarket.get(market);
    return island ? this.config.edgeTop * this._rankShare(this._rank(this.points[island])) : 0;
  }

  // The share added to the reward of a mission: by the rank on the island the mission starts on
  // (a mission without a loading point starts where it ends). The missions ask this.
  missionBonus(mission) {
    const island = this.islandOfPoint(mission.from || mission.to);
    return island ? this.config.missionBonusTop * this._rankShare(this._rank(this.points[island])) : 0;
  }

  // ----- the name moves -----

  // Adds `delta` points (it may be negative) to the name on an island. Returns what was really added.
  _change(island, delta, deed) {
    const culture = this.byIsland.get(island);
    if (!culture || !Number.isFinite(delta) || delta === 0) return 0;
    const before = this.points[island];
    const after = clamp(before + delta, 0, REPUTATION_MAX);
    if (after === before) return 0;
    this.points[island] = after;
    this.last[island] = { deed, points: after - before };
    const was = this._rank(before);
    const now = this._rank(after);
    if (now !== was) {
      const id = REPUTATION_RANKS[now];
      this.events.push({
        type: 'rank',
        island,
        name: culture.name,
        people: culture.people,
        rank: id,
        rankName: this.rankNames[id] || id,
        up: now > was,
        greeting: culture.greetings[id] || '',
      });
    }
    // the gift of a rank is paid once, however many times the rank is lost and reached again
    for (let r = (this.gifted[island] || 0) + 1; r <= now; r++) {
      this.gifted[island] = r;
      const coins = Math.round(this._rankGift(r));
      if (!(coins > 0)) continue;
      this.earned += coins;
      if (this.wallet) this.wallet.coins += coins;
      const id = REPUTATION_RANKS[r];
      this.events.push({ type: 'gift', island, name: culture.name, people: culture.people, rank: id, rankName: this.rankNames[id] || id, coins });
    }
    return after - before;
  }

  // A good deed: `points` of the usual worth, times what this people think of such deeds.
  _gain(island, points, deed) {
    const culture = this.byIsland.get(island);
    return culture ? this._change(island, points * this.config.gainFactor * culture.values[deed], deed) : 0;
  }

  _lose(island, points, deed) {
    return this._change(island, -points * this.config.lossFactor, deed);
  }

  // ----- the facts the game reports; each returns the points it moved (all islands together) -----

  // A mission was completed. mission: of the mission system (its `from` and `to` are resolved points);
  // reward: the coins it paid (less for a repeated one, more for a medal).
  missionDelivered(mission, reward) {
    const c = this.config;
    const to = this.islandOfPoint(mission.to);
    const from = this.islandOfPoint(mission.from);
    const points = c.missionBase + clamp(reward / c.missionPerCoins, 0, c.missionMax);
    let moved = 0;
    if (to) moved += this._gain(to, points, 'mission');
    if (from && from !== to) moved += this._gain(from, points * c.missionFromShare, 'mission');
    return moved;
  }

  // The player sold goods at a market. coins: what the sale brought; profit: what it brought above
  // what the goods had cost (ore of the player's quarry and fish he caught cost nothing).
  goodsSold(market, good, coins, profit) {
    const c = this.config;
    const island = this.byMarket.get(market);
    const culture = island && this.byIsland.get(island);
    if (!culture) return 0;
    const level = this.levels[market][good];
    const liked = culture.goods[good] || 0;
    if (level === undefined || (!(level >= c.needLevel) && !liked)) return 0;
    // what was bought on the spot and sold back brings no profit, so it brings no name either
    const worth = Math.min(coins, profit);
    if (!(worth > 0)) return 0;
    // the hunger that is left shrinks by the same share for every coin: one sale or the same sale
    // in pieces fills the island alike
    const fed = this.fed[island] || 0;
    const now = 1 - (1 - fed) * Math.exp(-worth / Math.max(1, c.tradeCoins));
    this.fed[island] = now;
    return this._gain(island, c.tradeMax * (now - fed) * (liked || 1), 'trade');
  }

  // A hidden thing was found at this place. Counts once for each thing.
  thingFound(id, north, east, altitude = 0) {
    const key = 'find:' + id;
    if (this.once[key]) return 0;
    this.once[key] = true;
    const island = this.islandAt(north, east, altitude);
    return island ? this._gain(island, this.config.findPoints, 'find') : 0;
  }

  // The cube world whose gate stands at this airfield was finished. Counts once for each world.
  worldFinished(id, airfield) {
    const key = 'trial:' + id;
    if (this.once[key]) return 0;
    this.once[key] = true;
    const island = this.islandOfAirfield(airfield);
    return island ? this._gain(island, this.config.trialPoints, 'trial') : 0;
  }

  // A pirate was shot down at this place.
  pirateShot(north, east, altitude = 0) {
    const island = this.islandAt(north, east, altitude);
    return island ? this._gain(island, this.config.piratePoints, 'pirate') : 0;
  }

  // A fire was put out. point: where it burned (the `to` of the fire mission).
  fireOut(point) {
    const island = this.islandOfPoint(point);
    return island ? this._gain(island, this.config.firePoints, 'fire') : 0;
  }

  // The cargo of a mission was lost (a crash, pirates) or abandoned: both ends of the mission mind.
  cargoLost(mission) {
    const to = this.islandOfPoint(mission.to);
    const from = this.islandOfPoint(mission.from);
    let moved = 0;
    if (to) moved += this._lose(to, this.config.cargoLostPoints, 'cargoLost');
    if (from && from !== to) moved += this._lose(from, this.config.cargoLostPoints, 'cargoLost');
    return moved;
  }

  // The player crashed on the runway of this airfield.
  crashedAt(airfield) {
    const island = this.islandOfAirfield(airfield);
    return island ? this._lose(island, this.config.crashPoints, 'crash') : 0;
  }

  // Points for nothing, on every island (a developer lever; negative takes them away).
  grant(points) {
    let moved = 0;
    for (const c of this.cultures) moved += this._change(c.island, points, 'grant');
    return moved;
  }

  // The appetite of the islands for goods comes back with time.
  tick(dt) {
    const k = Math.exp(-dt / Math.max(1, this.config.tradeRecoverSeconds));
    for (const island of Object.keys(this.fed)) {
      this.fed[island] *= k;
      if (this.fed[island] < 1e-4) delete this.fed[island];
    }
  }

  // ----- the menu -----

  // Every people, in the order of the file: the rank, the way to the next one, what they value,
  // what the rank gives now.
  list() {
    const c = this.config;
    return this.cultures.map((culture) => {
      const points = this.points[culture.island];
      const index = this._rank(points);
      const id = REPUTATION_RANKS[index];
      const last = index >= REPUTATION_RANKS.length - 1;
      const from = this._rankAt(index);
      const to = last ? REPUTATION_MAX : this._rankAt(index + 1);
      const nextId = last ? '' : REPUTATION_RANKS[index + 1];
      const share = this._rankShare(index);
      return {
        island: culture.island,
        name: culture.name,
        people: culture.people,
        text: culture.text,
        market: culture.market,
        points,
        rank: id,
        rankIndex: index,
        rankName: this.rankNames[id] || id,
        greeting: culture.greetings[id] || '',
        // the way to the next rank: 0..1 of it done, the points still to earn
        progress: to > from ? clamp((points - from) / (to - from), 0, 1) : 1,
        next: last
          ? null
          : { rank: nextId, rankName: this.rankNames[nextId] || nextId, at: to, left: to - points, gift: Math.round(this._rankGift(index + 1)) },
        // what they think of each deed, the dearest first (what they do not care about is left out)
        values: REPUTATION_DEEDS.map((deed) => ({ deed, name: this.deedNames[deed] || deed, weight: culture.values[deed] }))
          .filter((v) => v.weight > 0)
          .sort((a, b) => b.weight - a.weight),
        goods: Object.entries(culture.goods).map(([good, factor]) => ({ good, name: this.goodNames.get(good) || good, factor })),
        edge: culture.market ? c.edgeTop * share : 0,
        missionBonus: c.missionBonusTop * share,
        last: this.last[culture.island] ? { ...this.last[culture.island] } : null,
      };
    });
  }

  // ----- saved games -----

  serialize() {
    return JSON.parse(
      JSON.stringify({ points: this.points, gifted: this.gifted, once: this.once, fed: this.fed, last: this.last, earned: this.earned }),
    );
  }

  // data: of serialize(); a save made before the islands had cultures has none, and the names start at zero.
  restore(data) {
    this.reset();
    if (!data) return;
    for (const c of this.cultures) {
      const id = c.island;
      if (Number.isFinite(data.points?.[id])) this.points[id] = clamp(data.points[id], 0, REPUTATION_MAX);
      if (data.gifted?.[id] > 0) this.gifted[id] = Math.min(REPUTATION_RANKS.length - 1, Math.floor(data.gifted[id]));
      if (data.fed?.[id] > 0) this.fed[id] = Math.min(1, data.fed[id]);
      if (data.last?.[id]) this.last[id] = { deed: String(data.last[id].deed), points: Number(data.last[id].points) || 0 };
    }
    for (const key of Object.keys(data.once || {})) if (data.once[key]) this.once[key] = true;
    this.earned = data.earned || 0;
  }
}
