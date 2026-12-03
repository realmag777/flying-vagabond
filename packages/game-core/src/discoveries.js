// Hidden things of the world: places and creatures the player comes across and that go into a journal.
// Pure rules: where each thing is at a given time, when it counts as found, what it brings.
//
// A secret of data/secrets.json:
//   { id, kind, name, north, east, altitude, on: 'ground' | 'sea' | 'air' | 'seabed',
//     radius (m, how near is "found"), above / below (m: how far over and under it the craft may be),
//     needs: 'any' | 'afloat' | 'slow' | 'dive', reward (coins), text (what the journal says),
//     hint (what the journal says before it is found), leads (id of the secret its text points to),
//     orbit: { radius, period, phase } - the thing moves round its point, set: name of a group,
//     when: 'night' - it is there only at night (the game says when it is night: `night`) }
// Coordinates are world metres. For 'ground' and 'seabed' the altitude of the file is only a rough
// one: the screen and the game give the real height of the place through `ground(north, east, hint)`.

import { t } from './text.js';

export const DEFAULT_DISCOVERY_CONFIG = {
  rewardFactor: 1, // multiplier of every reward
  radiusFactor: 1, // multiplier of every "found" distance
  senseDistance: 1500, // m: this near to something not found yet the instruments say "something is near" (0 - never)
  slowSpeed: 12, // m/s: "slow" and "afloat" things are found below this speed
  setBonus: 400, // coins for every finished group of things (all the lighthouses, all the bottles ...)
  allBonus: 3000, // coins for finding everything
};

const DEFAULTS = { radius: 120, above: 120, below: 30, needs: 'any', reward: 100, on: 'ground' };

export class Discoveries {
  // def: data/secrets.json; wallet: an object with `coins`.
  constructor(def, wallet) {
    this.config = { ...DEFAULT_DISCOVERY_CONFIG, ...(def.config || {}) };
    this.secrets = (def.secrets || []).map((s) => ({ ...DEFAULTS, ...s }));
    this.byId = new Map(this.secrets.map((s) => [s.id, s]));
    if (this.byId.size !== this.secrets.length) throw new Error('secrets: two things with the same id');
    for (const s of this.secrets) if (s.leads && !this.byId.has(s.leads)) throw new Error(`secret "${s.id}" leads to unknown "${s.leads}"`);
    this.sets = {}; // name of a group -> ids
    for (const s of this.secrets) if (s.set) (this.sets[s.set] || (this.sets[s.set] = [])).push(s.id);
    this.wallet = wallet;
    this.ground = null; // (secret, north, east) -> real height of the land or the sea bed there; set by the game
    this.setNames = def.sets || {}; // name of a group -> what the journal calls it
    // what the world gives back as the finds add up: [{ at (number of finds), id, name, text }]
    this.ladder = (def.ladder || []).slice().sort((a, b) => a.at - b.at);
    this.events = []; // { type: 'found' | 'set' | 'all', secret, reward, ... } for the screen; the game empties it
    this._at = { north: 0, east: 0, altitude: 0 };
    this.night = false; // set by the game: is it night now? (things with `when: 'night'` exist only then)
    this.reset();
  }

  reset() {
    this.found = {}; // id -> world time when it was found
    this.setsDone = {}; // name of a group -> true
    this.allDone = false;
    this.earned = 0; // coins the finds have brought
    this.events.length = 0;
  }

  get count() {
    return Object.keys(this.found).length;
  }

  // Where a thing is at world time `t` (it may move round its point). Reuses `out`.
  place(secret, t, out = {}) {
    let north = secret.north;
    let east = secret.east;
    if (secret.orbit) {
      const a = ((t / secret.orbit.period + (secret.orbit.phase || 0)) % 1) * Math.PI * 2;
      north += Math.cos(a) * secret.orbit.radius;
      east += Math.sin(a) * secret.orbit.radius;
      out.heading = a + Math.PI / 2; // it goes clockwise seen from above
    } else out.heading = ((secret.headingDeg || 0) * Math.PI) / 180;
    out.north = north;
    out.east = east;
    out.altitude =
      (secret.on === 'ground' || secret.on === 'seabed') && this.ground
        ? this.ground(secret, north, east)
        : secret.on === 'sea'
          ? 0
          : secret.altitude;
    return out;
  }

  // craft: { north, east, altitude, speed (m/s), afloat (on the water), submerged (under it) }; t: world time.
  // Returns the thing found at this moment or null.
  update(craft, t) {
    const c = this.config;
    let hit = null;
    for (const s of this.secrets) {
      if (this.found[s.id] !== undefined) continue;
      if (s.when === 'night' && !this.night) continue;
      if (s.needs === 'afloat' && !(craft.afloat && craft.speed < c.slowSpeed)) continue;
      if (s.needs === 'slow' && !(craft.speed < c.slowSpeed)) continue;
      if (s.needs === 'dive' && !craft.submerged) continue;
      const p = this.place(s, t, this._at);
      const reach = s.radius * c.radiusFactor;
      const dn = craft.north - p.north;
      const de = craft.east - p.east;
      if (dn * dn + de * de > reach * reach) continue;
      const up = craft.altitude - p.altitude;
      if (up > s.above * c.radiusFactor || up < -s.below * c.radiusFactor) continue;
      hit = s;
      break;
    }
    if (!hit) return null;
    this.found[hit.id] = t;
    const reward = Math.round(hit.reward * c.rewardFactor);
    this._pay(reward);
    this.events.push({ type: 'found', secret: hit, reward, count: this.count, of: this.secrets.length });
    for (const rung of this.ladder) if (rung.at === this.count) this.events.push({ type: 'ladder', rung });
    if (hit.set && !this.setsDone[hit.set] && this.sets[hit.set].every((id) => this.found[id] !== undefined)) {
      this.setsDone[hit.set] = true;
      const bonus = Math.round(c.setBonus * c.rewardFactor);
      this._pay(bonus);
      this.events.push({ type: 'set', set: hit.set, name: this.setNames[hit.set] || hit.set, reward: bonus, size: this.sets[hit.set].length });
    }
    if (!this.allDone && this.count === this.secrets.length) {
      this.allDone = true;
      const bonus = Math.round(c.allBonus * c.rewardFactor);
      this._pay(bonus);
      this.events.push({ type: 'all', reward: bonus });
    }
    return hit;
  }

  _pay(coins) {
    this.earned += coins;
    if (this.wallet) this.wallet.coins += coins;
  }

  // Distance to the nearest thing not found yet, if it is near enough to be sensed; Infinity otherwise.
  sense(craft, t) {
    const limit = this.config.senseDistance;
    let best = Infinity;
    if (!(limit > 0)) return best;
    for (const s of this.secrets) {
      if (this.found[s.id] !== undefined) continue;
      if (s.when === 'night' && !this.night) continue;
      const p = this.place(s, t, this._at);
      const d = Math.hypot(craft.north - p.north, craft.east - p.east, (craft.altitude - p.altitude) * 0.5);
      if (d < best) best = d;
    }
    return best <= limit ? best : Infinity;
  }

  // The journal: every thing, found or not, in the order of the file.
  list() {
    return this.secrets.map((s) => {
      const found = this.found[s.id] !== undefined;
      return {
        id: s.id,
        kind: s.kind,
        set: s.set || '',
        when: s.when || '',
        found,
        name: found ? s.name : '???',
        text: found ? s.text : s.hint || t('Где-то в мире. Смотри по сторонам.'),
        reward: Math.round(s.reward * this.config.rewardFactor),
        north: found ? s.north : null,
        east: found ? s.east : null,
        // the text of a found thing may point to another one
        leads: found && s.leads && this.found[s.leads] === undefined ? s.leads : '',
      };
    });
  }

  // Has the world already given this (a rung of the ladder)?
  unlocked(id) {
    const rung = this.ladder.find((r) => r.id === id);
    return !!rung && this.count >= rung.at;
  }

  ladderList() {
    return this.ladder.map((r) => ({ id: r.id, at: r.at, name: r.name, text: r.text, done: this.count >= r.at }));
  }

  // The groups: how many of each are found.
  setList() {
    return Object.entries(this.sets).map(([id, ids]) => ({
      id,
      name: this.setNames[id] || id,
      found: ids.filter((x) => this.found[x] !== undefined).length,
      of: ids.length,
      done: !!this.setsDone[id],
    }));
  }

  // ----- saved games -----

  serialize() {
    return JSON.parse(JSON.stringify({ found: this.found, setsDone: this.setsDone, allDone: this.allDone, earned: this.earned }));
  }

  restore(data) {
    this.reset();
    if (!data) return;
    for (const [id, t] of Object.entries(data.found || {})) if (this.byId.has(id)) this.found[id] = t;
    for (const name of Object.keys(data.setsDone || {})) if (this.sets[name]) this.setsDone[name] = true;
    this.allDone = !!data.allDone && this.count === this.secrets.length;
    this.earned = data.earned || 0;
  }
}
