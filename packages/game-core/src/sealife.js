// Fishing and sharks. Pure rules with their own seeded dice: the same casts in the same places give
// the same fish. No rendering, no browser.
//
// Fishing: a craft afloat and nearly at rest casts a line; after a wait the float dips ("bite") and
// the player has a moment to strike. What comes up depends on the place. The catch is fish for the
// hold (sold at the markets); a trophy fish also pays coins at once.
//
// Sharks: a craft sitting in open water draws them, more so while it fishes. A shark shows its fin
// and circles for a while (time to leave: move off or take off), then rushes in, damages the craft
// and takes some of the fish. It gives up when the craft is fast or far.

import { t } from './text.js';

export const DEFAULT_SEALIFE_CONFIG = {
  waitMin: 4, // seconds until a bite, at least
  waitMax: 14, // ... and at most
  biteWindow: 2.2, // seconds to strike
  castSpeed: 2, // m/s: slower than this the line can be cast
  lineSpeed: 4, // m/s: faster than this the line is lost
  luck: 1, // multiplier of the chance of the rare fish
  sharkPerMinute: 0.35, // sharks per minute for a craft sitting in open water
  sharkFishingFactor: 2, // ... times this while a line is out
  sharkMinDepth: 8, // m: no sharks in shallower water
  sharkWarnSeconds: 12, // the shark circles this long before it attacks
  sharkSpeed: 11, // m/s in the attack
  sharkDamage: 30, // armour lost per bite
  sharkSteals: 0.4, // share of the fish on board a bite costs
  sharkGiveUpDistance: 320, // m: further than this the shark loses interest
  sharkEscapeSpeed: 9, // m/s: a craft faster than this cannot be caught
  repairCost: 120, // coins for mending the craft when its armour is gone
};

export const PHASE_IDLE = 'idle';
export const PHASE_WAITING = 'waiting';
export const PHASE_BITE = 'bite';

const SHARK_CIRCLE = 'circling';
const SHARK_ATTACK = 'attack';
const SHARK_LEAVE = 'leaving';

export class SeaLife {
  // def: data/sealife.json; seed: any integer.
  constructor(def, seed = 2026) {
    this.config = { ...DEFAULT_SEALIFE_CONFIG, ...(def.config || {}) };
    this.fish = def.fish || [];
    this.seed0 = seed >>> 0 || 1;
    this.events = [];
    this.reset();
  }

  reset() {
    this.seed = this.seed0;
    this.phase = PHASE_IDLE;
    this.timer = 0;
    this.spot = 'coast';
    this.records = {}; // fish id -> { count, best kg }
    this.caught = 0; // kg in all
    this.sharks = []; // { north, east, heading, phase, timer, angle }
    this.sharkClock = 0; // seconds until the dice are thrown again
    this.events.length = 0;
  }

  _rnd() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  // ----- fishing: commands return '' or the reason of the refusal -----

  // view: { north, east, speed, afloat, depth, spot, safe }
  cast(view) {
    if (this.phase !== PHASE_IDLE) return t('удочка уже заброшена');
    if (!view.afloat) return t('рыбачат с воды: сядь на воду или подойди на лодке');
    if (view.speed > this.config.castSpeed) return t('сначала остановись');
    if (view.depth < 0.6) return t('здесь слишком мелко');
    this.phase = PHASE_WAITING;
    this.spot = view.spot || 'coast';
    this.timer = this.config.waitMin + this._rnd() * (this.config.waitMax - this.config.waitMin);
    this.events.push({ type: 'cast', spot: this.spot });
    return '';
  }

  // The player strikes. Returns the catch { id, name, kg, trophy, junk } or null (too early or too late).
  strike() {
    if (this.phase === PHASE_WAITING) {
      // too early: the fish is scared off, the line stays out and the wait starts again
      this.timer = this.config.waitMin + this._rnd() * (this.config.waitMax - this.config.waitMin);
      this.events.push({ type: 'early' });
      return null;
    }
    if (this.phase !== PHASE_BITE) return null;
    const fish = this._pick(this.spot);
    this.phase = PHASE_IDLE;
    if (!fish) return null;
    const kg = fish.junk ? 0 : Math.round((fish.kg[0] + Math.pow(this._rnd(), 1.6) * (fish.kg[1] - fish.kg[0])) * 10) / 10;
    const out = { id: fish.id, name: fish.name, kg, trophy: fish.trophy || 0, junk: !!fish.junk };
    if (!fish.junk) {
      const record = this.records[fish.id] || (this.records[fish.id] = { count: 0, best: 0 });
      out.best = kg > record.best;
      record.count++;
      if (out.best) record.best = kg;
      this.caught += kg;
    }
    this.events.push({ type: 'catch', ...out });
    return out;
  }

  // Reels the line in without waiting for a bite.
  reel() {
    if (this.phase === PHASE_IDLE) return;
    this.phase = PHASE_IDLE;
    this.events.push({ type: 'reeled' });
  }

  _pick(spot) {
    let total = 0;
    const pool = [];
    for (const f of this.fish) {
      if (!f.where.includes(spot)) continue;
      const weight = f.weight * (f.trophy ? this.config.luck : 1);
      pool.push([f, weight]);
      total += weight;
    }
    if (!pool.length) return null;
    let roll = this._rnd() * total;
    for (const [f, weight] of pool) {
      roll -= weight;
      if (roll <= 0) return f;
    }
    return pool[pool.length - 1][0];
  }

  // ----- sharks -----

  // Developer lever and tests: a shark `distance` metres away right now.
  spawnShark(view, distance = 180) {
    const angle = this._rnd() * Math.PI * 2;
    const shark = {
      north: view.north + Math.cos(angle) * distance,
      east: view.east + Math.sin(angle) * distance,
      heading: angle + Math.PI / 2,
      phase: SHARK_CIRCLE,
      timer: this.config.sharkWarnSeconds,
      angle,
      radius: distance,
    };
    this.sharks.push(shark);
    this.events.push({ type: 'shark', distance: Math.round(distance) });
    return shark;
  }

  // view: { north, east, speed, afloat, depth, spot, safe (a port or a town is near), fish (kg of fish on board) }
  // Returns the events of this step (the same array every time: read it, do not keep it).
  update(view, dt) {
    const c = this.config;
    const events = this.events;
    // the line
    if (this.phase !== PHASE_IDLE) {
      if (!view.afloat || view.speed > c.lineSpeed) {
        this.phase = PHASE_IDLE;
        events.push({ type: 'lineLost' });
      } else {
        this.timer -= dt;
        if (this.phase === PHASE_WAITING && this.timer <= 0) {
          this.phase = PHASE_BITE;
          this.timer = c.biteWindow;
          events.push({ type: 'bite' });
        } else if (this.phase === PHASE_BITE && this.timer <= 0) {
          this.phase = PHASE_IDLE;
          events.push({ type: 'missed' });
        }
      }
    }
    // a new shark: only for a craft that sits in open, deep water away from people
    const sitting = view.afloat && view.speed < 3 && view.depth >= c.sharkMinDepth && !view.safe;
    if (sitting && this.sharks.length === 0) {
      this.sharkClock -= dt;
      if (this.sharkClock <= 0) {
        this.sharkClock = 5;
        const perFive = (c.sharkPerMinute / 12) * (this.phase !== PHASE_IDLE ? c.sharkFishingFactor : 1);
        if (perFive > 0 && this._rnd() < perFive) this.spawnShark(view, 150 + this._rnd() * 80);
      }
    }
    for (let i = this.sharks.length - 1; i >= 0; i--) {
      const s = this.sharks[i];
      const dn = view.north - s.north;
      const de = view.east - s.east;
      const distance = Math.hypot(dn, de);
      const prey = view.afloat && view.depth >= c.sharkMinDepth * 0.5 && !view.safe;
      if (s.phase === SHARK_CIRCLE) {
        // round the craft, closing in a little
        s.angle += (6 / Math.max(40, s.radius)) * dt;
        s.radius = Math.max(45, s.radius - 4 * dt);
        const tn = view.north + Math.cos(s.angle) * s.radius;
        const te = view.east + Math.sin(s.angle) * s.radius;
        s.heading = Math.atan2(te - s.east, tn - s.north);
        const step = Math.min(1, (9 * dt) / (Math.hypot(tn - s.north, te - s.east) || 1));
        s.north += (tn - s.north) * step;
        s.east += (te - s.east) * step;
        s.timer -= dt;
        if (!prey || view.speed > c.sharkEscapeSpeed || distance > c.sharkGiveUpDistance) s.phase = SHARK_LEAVE;
        else if (s.timer <= 0) {
          s.phase = SHARK_ATTACK;
          events.push({ type: 'sharkAttack' });
        }
      } else if (s.phase === SHARK_ATTACK) {
        s.heading = Math.atan2(de, dn);
        const move = Math.min(distance, c.sharkSpeed * dt);
        s.north += Math.cos(s.heading) * move;
        s.east += Math.sin(s.heading) * move;
        if (!prey || view.speed > c.sharkEscapeSpeed || distance > c.sharkGiveUpDistance) s.phase = SHARK_LEAVE;
        else if (distance < 6) {
          const stolen = Math.round((view.fish || 0) * c.sharkSteals * 10) / 10;
          events.push({ type: 'sharkBite', damage: c.sharkDamage, stolen });
          // it swims off, turns and comes round again
          s.phase = SHARK_CIRCLE;
          s.radius = 70;
          s.angle = Math.atan2(-de, -dn);
          s.timer = c.sharkWarnSeconds * 0.7;
        }
      } else {
        // leaving: straight away from the craft, then gone
        s.heading = Math.atan2(-de, -dn);
        s.north += Math.cos(s.heading) * 8 * dt;
        s.east += Math.sin(s.heading) * 8 * dt;
        if (distance > c.sharkGiveUpDistance + 120) {
          this.sharks.splice(i, 1);
          events.push({ type: 'sharkGone' });
        }
      }
    }
    return events;
  }

  // What the screen shows about the line.
  status() {
    return { phase: this.phase, left: this.timer, spot: this.spot };
  }

  serialize() {
    return JSON.parse(JSON.stringify({ seed: this.seed, records: this.records, caught: this.caught, sharkClock: this.sharkClock }));
  }

  restore(data) {
    this.reset();
    if (!data) return;
    this.seed = data.seed >>> 0 || this.seed0;
    this.records = JSON.parse(JSON.stringify(data.records || {}));
    this.caught = data.caught || 0;
    this.sharkClock = data.sharkClock || 0;
  }
}
