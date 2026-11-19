// Pirates and air combat. Pure game logic, like the missions: no rendering, no flight physics of
// its own beyond a simple chase model for the pirate aircraft, and the whole state is one plain
// object (saved games, tests).
//
// Pirates want the cargo. They appear now and then - alone or as a pack - more often when there is
// cargo on board, chase the player and shoot. Their hits wear down the armour; when it is gone
// they rob the player (the cargo and a share of the coins) and leave. The player can run (a fast
// craft outruns them), land (they do not attack an aircraft on the ground) or fight - once a gun
// has been bought.

const DEG = Math.PI / 180;

export const DEFAULT_COMBAT_CONFIG = {
  enabled: true,
  perMinuteLoaded: 0.3, // chance of an attack per minute of flight with cargo on board
  perMinuteEmpty: 0.04, // and without
  packChance: 0.45, // share of attacks that are a pack rather than a single pirate
  packMax: 4,
  safeHeight: 40, // no attack starts below this height above the surface (take-off, landing), m
  quietSeconds: 150, // at least this long between two attacks
  pirateSpeed: 105, // top speed of a pirate, m/s (about 205 kt)
  pirateTurn: 28, // deg/s
  pirateClimb: 18, // m/s
  pirateHealth: 60,
  pirateRange: 380, // they open fire within this distance, m
  pirateAim: 14, // and within this angle off their nose, deg
  pirateDamage: 9, // armour lost per second under well-aimed fire
  armour: 100,
  armourRepair: 12, // per second while standing on the ground or on the water
  robShare: 0.15, // share of the coins taken in a robbery
  robMax: 400,
  bounty: 60, // coins for a pirate shot down
  giveUpDistance: 6000, // a pirate left this far behind gives up, m
  giveUpSeconds: 240, // and so does one that has chased for this long
};

// A small deterministic generator (the state is one number in the saved game).
function nextRandom(state) {
  let t = (state.seed = (state.seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const wrap = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

export class Combat {
  // weapons: the list from the shop file: [{ id, name, price, rate (shots/s), damage, range (m), spread (deg) }]
  constructor(config = {}, weapons = []) {
    this.config = { ...DEFAULT_COMBAT_CONFIG, ...config };
    this.weapons = weapons;
    this.events = [];
    this.reset();
  }

  reset() {
    this.seed = 20261119;
    this.pirates = []; // { id, north, east, altitude, heading, speed, health, slot, age, firing, down (s since shot down or -1) }
    this.nextId = 1;
    this.armour = this.config.armour;
    this.quiet = this.config.quietSeconds * 0.5; // seconds until an attack may start
    this.gunHeat = 0; // seconds until the gun can fire again
    this.kills = 0;
    this.robbed = 0;
  }

  weapon(id) {
    return this.weapons.find((w) => w.id === id) || null;
  }

  // Pirates still in the fight.
  active() {
    return this.pirates.filter((p) => p.down < 0);
  }

  // Starts an attack: `count` pirates appear around the player, a couple of kilometres away.
  // view: { north, east, altitude, heading }.
  spawn(view, count = 1, distance = 2200) {
    const bearing = view.heading + Math.PI + (nextRandom(this) - 0.5) * 2.4; // mostly from behind
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 90;
      this.pirates.push({
        id: this.nextId++,
        north: view.north + Math.cos(bearing) * distance - Math.sin(bearing) * spread,
        east: view.east + Math.sin(bearing) * distance + Math.cos(bearing) * spread,
        altitude: Math.max(120, view.altitude + 150 + i * 40),
        heading: wrap(bearing + Math.PI),
        speed: this.config.pirateSpeed * 0.9,
        health: this.config.pirateHealth,
        slot: i,
        age: 0,
        firing: false,
        down: -1,
      });
    }
    this.quiet = this.config.quietSeconds;
    return count;
  }

  // view: { north, east, altitude, agl, heading, pitch, speed, vn, ve, vd, settled, crashed, loaded, coins }
  //   settled - standing on the ground or on the water; loaded - cargo on board
  // dt: simulated seconds. Returns the events of this call (the same array every time):
  //   'attack' ({ count }), 'robbed' ({ coins, cargo }), 'gaveUp', 'down' ({ pirate, bounty }).
  update(view, dt) {
    const events = this.events;
    events.length = 0;
    const cfg = this.config;
    if (this.gunHeat > 0) this.gunHeat -= dt;
    if (view.settled) this.armour = Math.min(cfg.armour, this.armour + cfg.armourRepair * dt);
    if (view.crashed) {
      // the wreck is of no interest to anybody
      if (this.active().length) {
        this.pirates = this.pirates.filter((p) => p.down >= 0);
        events.push({ type: 'gaveUp' });
      }
      return events;
    }

    // ----- a new attack -----
    if (this.quiet > 0) this.quiet -= dt;
    else if (cfg.enabled && !view.settled && view.agl > cfg.safeHeight && !this.active().length) {
      const perMinute = view.loaded ? cfg.perMinuteLoaded : cfg.perMinuteEmpty;
      if (nextRandom(this) < (perMinute * dt) / 60) {
        const count = nextRandom(this) < cfg.packChance ? 2 + Math.floor(nextRandom(this) * (cfg.packMax - 1)) : 1;
        events.push({ type: 'attack', count: this.spawn(view, count) });
      }
    }

    // ----- the pirates fly -----
    let hits = 0;
    const turn = cfg.pirateTurn * DEG * dt;
    for (const p of this.pirates) {
      if (p.down >= 0) {
        // shot down: falls, turning slowly
        p.down += dt;
        p.altitude -= (25 + 18 * p.down) * dt;
        p.heading = wrap(p.heading + 0.6 * dt);
        p.north += Math.cos(p.heading) * p.speed * 0.6 * dt;
        p.east += Math.sin(p.heading) * p.speed * 0.6 * dt;
        continue;
      }
      p.age += dt;
      // aim at a place behind the player, each member of a pack at its own
      const back = 140 + p.slot * 70;
      const side = (p.slot % 2 ? 1 : -1) * Math.ceil(p.slot / 2) * 60;
      const tn = view.north - Math.cos(view.heading) * back - Math.sin(view.heading) * side;
      const te = view.east - Math.sin(view.heading) * back + Math.cos(view.heading) * side;
      const dn = view.north - p.north;
      const de = view.east - p.east;
      const distance = Math.hypot(dn, de, view.altitude - p.altitude);
      // close in on the player itself once the firing position is reached
      const near = distance < 500;
      const want = Math.atan2(near ? de : te - p.east, near ? dn : tn - p.north);
      const off = wrap(want - p.heading);
      p.heading = wrap(p.heading + Math.max(-turn, Math.min(turn, off)));
      // as fast as needed to catch up, never faster than the craft can go
      const wantSpeed = distance > 300 ? cfg.pirateSpeed : Math.max(35, Math.min(cfg.pirateSpeed, view.speed * 1.02));
      p.speed += Math.max(-25 * dt, Math.min(18 * dt, wantSpeed - p.speed));
      p.north += Math.cos(p.heading) * p.speed * dt;
      p.east += Math.sin(p.heading) * p.speed * dt;
      const dh = view.altitude + 8 - p.altitude;
      p.altitude += Math.max(-cfg.pirateClimb * dt, Math.min(cfg.pirateClimb * dt, dh));
      // fire: close enough, the player in front of the nose, and the player in the air
      const aim = Math.abs(wrap(Math.atan2(de, dn) - p.heading));
      p.firing = !view.settled && distance < cfg.pirateRange && aim < cfg.pirateAim * DEG && Math.abs(dh) < 60;
      if (p.firing) hits += 1 - (distance / cfg.pirateRange) * 0.5;
      if (distance > cfg.giveUpDistance || p.age > cfg.giveUpSeconds) p.gone = true;
    }
    const before = this.pirates.length;
    this.pirates = this.pirates.filter((p) => !p.gone && !(p.down >= 0 && (p.altitude < -5 || p.down > 30)));
    if (before && !this.active().length && this.pirates.length < before && !this.pirates.some((p) => p.down >= 0)) events.push({ type: 'gaveUp' });

    // ----- their fire, and the robbery when the armour is gone -----
    if (hits > 0) {
      this.armour -= cfg.pirateDamage * hits * dt;
      if (this.armour <= 0) {
        const coins = Math.min(cfg.robMax, Math.round((view.coins || 0) * cfg.robShare));
        this.armour = cfg.armour * 0.5;
        this.robbed++;
        // they have what they came for
        for (const p of this.pirates) if (p.down < 0) p.gone = true;
        this.pirates = this.pirates.filter((p) => !p.gone);
        events.push({ type: 'robbed', coins, cargo: !!view.loaded });
      }
    }
    return events;
  }

  // The player pulls the trigger. view as in update(), plus `pitch`. weaponId: the gun mounted.
  // Returns null (no gun, or it is not ready yet) or { hit: pirate or null, down, bounty, range }.
  fire(view, weaponId) {
    const w = this.weapon(weaponId);
    if (!w || this.gunHeat > 0) return null;
    this.gunHeat = 1 / w.rate;
    const result = { hit: null, down: false, bounty: 0, range: w.range };
    // the line of fire: along the nose
    const cp = Math.cos(view.pitch || 0);
    const fn = Math.cos(view.heading) * cp;
    const fe = Math.sin(view.heading) * cp;
    const fu = Math.sin(view.pitch || 0);
    let best = null;
    for (const p of this.pirates) {
      if (p.down >= 0) continue;
      const dn = p.north - view.north;
      const de = p.east - view.east;
      const du = p.altitude - view.altitude;
      const distance = Math.hypot(dn, de, du);
      if (distance > w.range || distance < 1) continue;
      const along = (dn * fn + de * fe + du * fu) / distance;
      const angle = Math.acos(Math.max(-1, Math.min(1, along)));
      // a target is a few metres across; the spread of the gun widens the cone
      if (angle < Math.atan2(7, distance) + w.spread * DEG && (!best || distance < best.distance)) best = { p, distance };
    }
    if (!best) return result;
    result.hit = best.p;
    best.p.health -= w.damage;
    if (best.p.health <= 0) {
      best.p.down = 0;
      best.p.firing = false;
      this.kills++;
      result.down = true;
      result.bounty = this.config.bounty;
    }
    return result;
  }

  // ----- saving -----

  serialize() {
    return {
      seed: this.seed,
      pirates: this.pirates.map((p) => ({ ...p })),
      nextId: this.nextId,
      armour: this.armour,
      quiet: this.quiet,
      gunHeat: this.gunHeat,
      kills: this.kills,
      robbed: this.robbed,
    };
  }

  restore(data) {
    this.reset();
    if (!data) return;
    this.seed = data.seed >>> 0;
    this.pirates = (data.pirates || []).map((p) => ({ ...p }));
    this.nextId = data.nextId || 1;
    this.armour = data.armour ?? this.config.armour;
    this.quiet = data.quiet ?? 0;
    this.gunHeat = data.gunHeat || 0;
    this.kills = data.kills || 0;
    this.robbed = data.robbed || 0;
  }
}
