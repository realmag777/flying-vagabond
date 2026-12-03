// Cargo missions: the rules of "take a load at A, bring it to B", coins and progress.
//
// Pure game logic: no rendering, no browser, no flight physics. The game feeds it a small "view" of
// the aircraft every frame and reacts to the events it returns. The whole state is one plain object,
// so it can be saved, restored and tested in Node.

import { t } from './text.js';

export const PHASE_NONE = 'none'; // nothing to do (no mission is available)
export const PHASE_TO_PICKUP = 'toPickup'; // fly to the loading point
export const PHASE_LOADING = 'loading'; // standing in the circle, the cargo is being loaded
export const PHASE_CARRYING = 'carrying'; // cargo on board, fly to the delivery point
export const PHASE_UNLOADING = 'unloading'; // standing in the delivery circle
export const PHASE_COURSE = 'course'; // flying a ring course against the clock
export const PHASE_HUNT = 'hunt'; // fighting the pirates of a hunt mission

// Kinds of missions (the `kind` field of a mission; a mission without it is a delivery):
//   delivery  stop in a circle, load, fly, stop in another circle, unload
//   course    fly through the gates in order; the time decides the medal and the reward
//   hunt      fly into an area where pirates lurk and shoot down `count` of them (needs a gun)
//   drop      take a load (in a circle, or by skimming the water: `scoop`), then release it over the
//             target from low height; `drops` loads are needed (a fire takes more than one)
const MEDALS = ['gold', 'silver', 'bronze'];
const MEDAL_FACTOR = { gold: 1, silver: 0.6, bronze: 0.35, none: 0.15 };
const G = 9.80665;

export const DEFAULT_MISSION_CONFIG = {
  radius: 24, // radius of the loading / delivery circle, m
  stopSpeed: 2, // the aircraft counts as stopped below this speed, m/s
  loadSeconds: 9,
  unloadSeconds: 7,
  rewardFactor: 1, // multiplier of every reward
  unlockAll: false, // development: every mission is open, whatever it requires
  repeatRewardFactor: 0.5, // reward for flying a completed mission again
  crashPenalty: 0, // coins lost in a crash with cargo on board
  gateRadius: 45, // a gate of a ring course counts within this distance of its centre, m
  dropRadius: 45, // a dropped load counts within this distance of the target, m
  dropHeight: 150, // and only when released below this height above the surface, m
};

// Turns a point of a mission file into world coordinates.
// airfields: [{ id, name, elevation, runway: { north, east, headingDeg } }] (from the world).
// Returns { north, east, water, heading, elevation, name, airfield }.
export function resolvePoint(point, airfields) {
  if (point.water) {
    return {
      north: point.water.north,
      east: point.water.east,
      water: true,
      heading: point.heading || 0,
      elevation: 0,
      name: point.name || t('на воде'),
      airfield: null,
    };
  }
  if (point.pad) {
    // the height of the ground is not known here: the client asks the world for it
    return {
      north: point.pad.north,
      east: point.pad.east,
      water: false,
      pad: true,
      heading: point.heading || 0,
      elevation: null,
      name: point.name || t('площадка'),
      airfield: null,
    };
  }
  const airfield = airfields.find((a) => a.id === point.airfield);
  if (!airfield) throw new Error(`mission point: unknown airfield "${point.airfield}"`);
  const rw = airfield.runway;
  const course = (rw.headingDeg * Math.PI) / 180;
  const along = point.along || 0;
  const side = point.side || 0;
  return {
    north: rw.north + Math.cos(course) * along - Math.sin(course) * side,
    east: rw.east + Math.sin(course) * along + Math.cos(course) * side,
    water: false,
    heading: course,
    elevation: airfield.elevation,
    name: point.name || airfield.name,
    airfield: airfield.id,
  };
}

// What the missions need to know about the aircraft, taken from a state snapshot of the flight core.
// "Settled" means resting on its wheels (three or more) or on its floats (six or more sections).
// What a craft can do. A mission lists what it needs; a craft without it cannot fly that mission.
export const FULL_KIT = { floats: true, vtol: true, capacity: Infinity, dive: true, space: true, weapon: true };
const kitKey = (kit) => `${kit.floats ? 1 : 0}${kit.vtol ? 1 : 0}${kit.dive ? 1 : 0}${kit.space ? 1 : 0}${kit.weapon ? 1 : 0}:${kit.capacity}`;

// kit: what the craft can do (see shop.js kitOf); true / false is accepted for "has floats".
export function missionView(state, kit, out = {}) {
  const floats = state.floatsInWater || 0;
  out.north = state.position.north;
  out.east = state.position.east;
  out.speed = state.groundSpeed;
  out.altitude = state.position.altitude;
  out.agl = state.agl;
  out.vn = state.velocityWorld[0];
  out.ve = state.velocityWorld[1];
  out.vd = state.velocityWorld[2];
  out.wet = floats >= 2;
  out.onWater = floats >= 6;
  out.settled = floats >= 6 || (floats === 0 && state.wheelsOnGround >= 3);
  out.crashed = state.crashed;
  out.kit = typeof kit === 'object' ? kit : kit === false ? { ...FULL_KIT, floats: false, vtol: false } : { ...FULL_KIT, vtol: false };
  return out;
}

export class MissionSystem {
  // def: a mission file (data/missions/*.json); airfields: from the world.
  constructor(def, airfields) {
    this.config = { ...DEFAULT_MISSION_CONFIG, ...(def.config || {}) };
    const gatePoint = (g, name) => ({
      north: g.north,
      east: g.east,
      water: false,
      air: true,
      heading: 0,
      elevation: g.altitude,
      radius: g.radius,
      name,
      airfield: null,
    });
    this.missions = def.missions.map((m) => {
      if (m.kind === 'hunt') {
        const zone = {
          north: m.area.north,
          east: m.area.east,
          water: false,
          zone: true,
          heading: 0,
          elevation: 0,
          radius: m.area.radius,
          name: m.area.name || t('район охоты'),
          airfield: null,
        };
        return { ...m, requires: m.requires || [], from: zone, to: zone, cargoMass: 0, needs: { weapon: true, ...(m.needs || {}) } };
      }
      if (m.kind === 'course') {
        const gates = m.gates.map((g, i) => gatePoint(g, t('кольцо {0} из {1}', i + 1, m.gates.length)));
        return { ...m, requires: m.requires || [], gates, from: gates[0], to: gates[gates.length - 1], cargoMass: 0 };
      }
      return {
        ...m,
        requires: m.requires || [],
        // a load scooped from the sea has no loading point
        from: m.from ? resolvePoint(m.from, airfields) : null,
        to: resolvePoint(m.to, airfields),
      };
    });
    this.byId = new Map(this.missions.map((m) => [m.id, m]));
    for (const m of this.missions) for (const r of m.requires) if (!this.byId.has(r)) throw new Error(`mission "${m.id}" requires unknown "${r}"`);
    this.events = [];
    // (mission) -> a share added to its reward: the name the player has where the mission starts
    // (reputation.js). Without it every reward is the one of the file.
    this.bonus = null;
    this.reset();
  }

  reset() {
    this.coins = 0;
    this.earned = 0; // coins earned in total
    this.deliveries = 0;
    this.done = {}; // mission id -> number of completed deliveries
    this.tracked = null; // id of the mission being flown
    this.manual = false; // the player chose the tracked mission in the journal
    this.phase = PHASE_NONE;
    this.progress = 0; // 0..1 while loading or unloading
    this.gate = 0; // ring course: index of the next gate
    this.timer = 0; // ring course: seconds since the first gate
    this.drops = 0; // drop mission: loads that hit the target so far
    this.records = {}; // mission id -> { time, medal } best result of a ring course
    this.kit = { ...FULL_KIT, vtol: false };
    this._choose();
  }

  // ----- queries -----

  mission() {
    return this.tracked ? this.byId.get(this.tracked) : null;
  }

  // What the craft must be able to do for this mission: { floats, vtol, capacity } plus whatever the file adds.
  needs(m) {
    return (
      m._needs ||
      (m._needs = {
        floats: !!(m.scoop || m.from?.water || m.to.water),
        vtol: !!(m.from?.pad || m.to.pad),
        capacity: m.cargoMass || 0,
        ...(m.needs || {}),
      })
    );
  }

  // What the current craft lacks for the mission: '' | 'floats' | 'vtol' | 'capacity' | 'dive' | 'space'.
  missing(m) {
    const needs = this.needs(m);
    const kit = this.kit;
    if (needs.vtol && !kit.vtol) return 'vtol';
    if (needs.floats && !kit.floats) return 'floats';
    if (needs.dive && !kit.dive) return 'dive';
    if (needs.space && !kit.space) return 'space';
    if (needs.weapon && !kit.weapon) return 'weapon';
    if (needs.capacity > kit.capacity) return 'capacity';
    return '';
  }

  needsFloats(m) {
    return this.needs(m).floats;
  }

  unlocked(m) {
    if (this.config.unlockAll) return true;
    for (const r of m.requires) if (!this.done[r]) return false;
    return true;
  }

  available(m) {
    return this.unlocked(m) && !this.missing(m);
  }

  // What the mission pays now (less for a repeated one).
  reward(m) {
    return Math.round(m.reward * this.config.rewardFactor * (this.done[m.id] ? this.config.repeatRewardFactor : 1) * this._bonus(m));
  }

  // The multiplier the place of the mission adds to its reward (1 when nobody set `bonus`).
  _bonus(m) {
    const share = this.bonus ? this.bonus(m) : 0;
    return share > 0 ? 1 + share : 1;
  }

  // The point the player should go to now, or null.
  target() {
    const m = this.mission();
    if (!m) return null;
    if (m.kind === 'course') return m.gates[Math.min(this.gate, m.gates.length - 1)];
    return this.phase === PHASE_CARRYING || this.phase === PHASE_UNLOADING ? m.to : m.from;
  }

  // Cargo on board, kg.
  payload() {
    const m = this.mission();
    return m && (this.phase === PHASE_CARRYING || this.phase === PHASE_UNLOADING) ? m.cargoMass || 0 : 0;
  }

  // The journal: every mission with its state.
  list() {
    return this.missions.map((m) => ({
      id: m.id,
      title: m.title,
      text: m.text,
      cargo: m.cargo,
      cargoMass: m.cargoMass,
      count: m.count || 0,
      from: m.kind === 'hunt' ? m.from.name : m.kind === 'course' ? t('{0} колец', m.gates.length) : m.from ? m.from.name : t('вода из моря'),
      medals: m.medals || null,
      record: this.records[m.id] || null,
      to: m.to.name,
      reward: this.reward(m),
      done: this.done[m.id] || 0,
      needsFloats: this.needsFloats(m),
      missing: this.missing(m),
      kind: m.kind || 'delivery',
      status:
        m.id === this.tracked ? 'active' : !this.unlocked(m) ? 'locked' : !this.available(m) ? 'unavailable' : this.done[m.id] ? 'done' : 'open',
      requires: m.requires.filter((r) => !this.done[r]).map((r) => this.byId.get(r).title),
    }));
  }

  // ----- commands -----

  // The player picks a mission in the journal. Cargo of another mission on board is dropped.
  select(id) {
    const m = this.byId.get(id);
    if (!m || !this.available(m)) return false;
    if (id === this.tracked) return true;
    this.tracked = id;
    this.manual = true;
    this.phase = PHASE_TO_PICKUP;
    this.progress = 0;
    this.gate = 0;
    this.timer = 0;
    this.drops = 0;
    return true;
  }

  // Another craft, or the same one with an upgrade: some missions may have become possible or
  // impossible. A mission the new craft cannot fly is dropped and another one is picked.
  setKit(kit) {
    if (kitKey(kit) === kitKey(this.kit)) return;
    this.kit = { ...kit };
    const m = this.mission();
    if (!m || !this.available(m)) {
      this.manual = false;
      this.phase = PHASE_NONE;
      this._choose();
    }
  }

  // The flight was started over (restart after a crash, "R"): cargo on board is lost.
  abandon() {
    if (this.phase === PHASE_NONE) return;
    this.phase = PHASE_TO_PICKUP;
    this.progress = 0;
    this.gate = 0;
    this.timer = 0;
  }

  // Picks the mission to fly when the player has not chosen one: the first open mission in file
  // order, or the first one that can be repeated.
  _choose() {
    const keep = this.mission();
    if (keep && this.manual && this.available(keep) && this.phase !== PHASE_NONE) return;
    let pick = this.missions.find((m) => this.available(m) && !this.done[m.id]);
    if (!pick) pick = this.missions.find((m) => this.available(m));
    this.manual = false;
    if (!pick) {
      this.tracked = null;
      this.phase = PHASE_NONE;
      this.progress = 0;
    } else if (pick.id !== this.tracked || this.phase === PHASE_NONE) {
      this.tracked = pick.id;
      this.phase = PHASE_TO_PICKUP;
      this.progress = 0;
      this.gate = 0;
      this.timer = 0;
      this.drops = 0;
    }
  }

  // view: { north, east, speed, onWater, settled, crashed, kit } (see missionView)
  //   settled - resting on its wheels (land) or on its floats (water), not airborne
  // dt: simulated seconds since the last call. Returns the events of this call (the same array
  // every time): { type, mission, ... } with type 'loadingStarted', 'loadingStopped', 'pickedUp',
  // 'unloadingStarted', 'unloadingStopped', 'delivered' ({ reward, repeat }), 'failed' ({ reason }).
  update(view, dt) {
    const events = this.events;
    events.length = 0;
    const kit = view.kit || (view.hasFloats === false ? { ...FULL_KIT, floats: false, vtol: false } : { ...FULL_KIT, vtol: false });
    this.setKit(kit);
    const m = this.mission();
    if (!m) return events;
    if (view.crashed) {
      if (
        this.phase === PHASE_CARRYING ||
        this.phase === PHASE_UNLOADING ||
        this.phase === PHASE_LOADING ||
        this.phase === PHASE_COURSE ||
        this.phase === PHASE_HUNT
      ) {
        const lost = this.phase === PHASE_CARRYING || this.phase === PHASE_UNLOADING;
        this.gate = 0;
        this.timer = 0;
        if (lost) this.coins = Math.max(0, this.coins - this.config.crashPenalty);
        this.phase = PHASE_TO_PICKUP;
        this.progress = 0;
        events.push({ type: 'failed', mission: m, reason: 'crash', cargoLost: lost });
      }
      return events;
    }
    if (m.kind === 'course') return this._updateCourse(m, view, dt);
    if (m.kind === 'hunt') {
      // the hunt starts when the player flies into the area; the game then brings the pirates in
      if (this.phase === PHASE_TO_PICKUP && !view.settled) {
        const dn = view.north - m.from.north;
        const de = view.east - m.from.east;
        if (dn * dn + de * de <= m.from.radius * m.from.radius) {
          this.phase = PHASE_HUNT;
          this.drops = 0;
          events.push({ type: 'huntStarted', mission: m, count: m.count });
        }
      }
      return events;
    }
    if (m.kind === 'drop' && (this.phase === PHASE_CARRYING || m.scoop)) return this._updateScoop(m, view, dt);
    const point = this.target();
    const dn = view.north - point.north;
    const de = view.east - point.east;
    const inside = dn * dn + de * de <= this.config.radius * this.config.radius;
    const parked = inside && view.settled && view.speed <= this.config.stopSpeed && !!view.onWater === point.water;

    switch (this.phase) {
      case PHASE_TO_PICKUP:
        if (parked) {
          this.phase = PHASE_LOADING;
          this.progress = 0;
          events.push({ type: 'loadingStarted', mission: m });
        }
        break;
      case PHASE_LOADING:
        if (!parked) {
          this.phase = PHASE_TO_PICKUP;
          this.progress = 0;
          events.push({ type: 'loadingStopped', mission: m });
          break;
        }
        this.progress += dt / Math.max(0.1, this.config.loadSeconds);
        if (this.progress >= 1) {
          this.phase = PHASE_CARRYING;
          this.progress = 0;
          events.push({ type: 'pickedUp', mission: m });
        }
        break;
      case PHASE_CARRYING:
        if (parked && m.kind !== 'drop') {
          this.phase = PHASE_UNLOADING;
          this.progress = 0;
          events.push({ type: 'unloadingStarted', mission: m });
        }
        break;
      case PHASE_UNLOADING:
        if (!parked) {
          this.phase = PHASE_CARRYING;
          this.progress = 0;
          events.push({ type: 'unloadingStopped', mission: m });
          break;
        }
        this.progress += dt / Math.max(0.1, this.config.unloadSeconds);
        if (this.progress >= 1) {
          events.push(this._complete(m, this.reward(m)));
        }
        break;
      default:
    }
    return events;
  }

  // A pirate of a hunt mission was shot down. Returns the 'delivered' event when it was the last one.
  huntKill() {
    const m = this.mission();
    if (!m || m.kind !== 'hunt' || this.phase !== PHASE_HUNT) return null;
    this.drops++;
    return this.drops >= m.count ? this._complete(m, this.reward(m)) : null;
  }

  // The pirates of a hunt got away (or robbed the player): the hunt has to be started again.
  huntLost() {
    const m = this.mission();
    if (!m || m.kind !== 'hunt' || this.phase !== PHASE_HUNT) return false;
    this.phase = PHASE_TO_PICKUP;
    this.drops = 0;
    return true;
  }

  // The mission is done: coins, progress, the next mission. Returns the 'delivered' event.
  // extra: fields added to the event (the result of a ring course).
  _complete(m, reward, extra = {}) {
    const repeat = !!this.done[m.id];
    this.coins += reward;
    this.earned += reward;
    this.deliveries++;
    this.done[m.id] = (this.done[m.id] || 0) + 1;
    this.manual = false;
    this.phase = PHASE_NONE;
    this.progress = 0;
    this.gate = 0;
    this.timer = 0;
    this.drops = 0;
    const unlocked = this.missions.filter((x) => x.requires.includes(m.id) && this.unlocked(x) && !this.done[x.id]).map((x) => x.title);
    // a reward card: a craft lent for some minutes (for a medal, if the mission says so)
    let card = null;
    if (m.card && (!m.card.medal || (MEDALS.indexOf(extra.medal) >= 0 && MEDALS.indexOf(extra.medal) <= MEDALS.indexOf(m.card.medal)))) card = m.card;
    this._choose();
    return { type: 'delivered', mission: m, reward, repeat, unlocked, card, next: this.mission(), ...extra };
  }

  // Ring course: the clock starts at the first gate; every gate must be flown through in order.
  _updateCourse(m, view, dt) {
    const events = this.events;
    const gate = m.gates[this.gate];
    const radius = gate.radius || this.config.gateRadius;
    const dn = view.north - gate.north;
    const de = view.east - gate.east;
    const dh = view.altitude - gate.elevation;
    const through = dn * dn + de * de + dh * dh <= radius * radius;
    if (this.phase === PHASE_COURSE) {
      this.timer += dt;
      if (this.timer > m.medals.bronze * 2.5) {
        this.phase = PHASE_TO_PICKUP;
        this.gate = 0;
        this.timer = 0;
        events.push({ type: 'failed', mission: m, reason: 'timeout', cargoLost: false });
        return events;
      }
    }
    if (!through) return events;
    if (this.phase !== PHASE_COURSE) {
      this.phase = PHASE_COURSE;
      this.timer = 0;
      events.push({ type: 'courseStarted', mission: m });
    }
    this.gate++;
    if (this.gate < m.gates.length) {
      events.push({ type: 'gate', mission: m, index: this.gate, total: m.gates.length, time: this.timer });
      return events;
    }
    const time = this.timer;
    const medal = time <= m.medals.gold ? 'gold' : time <= m.medals.silver ? 'silver' : time <= m.medals.bronze ? 'bronze' : 'none';
    const best = this.records[m.id];
    const improved = !best || time < best.time;
    if (improved) this.records[m.id] = { time, medal };
    const repeat = !!this.done[m.id];
    const reward = Math.round(
      m.reward * this.config.rewardFactor * MEDAL_FACTOR[medal] * (repeat ? this.config.repeatRewardFactor : 1) * this._bonus(m),
    );
    events.push(this._complete(m, reward, { time, medal, improved }));
    return events;
  }

  // Drop mission: the part that is not "stop in a circle" - taking water by skimming the sea, and
  // flying with the load until the player releases it (see release()).
  _updateScoop(m, view, dt) {
    const events = this.events;
    if (this.phase === PHASE_CARRYING) return events;
    const scoop = m.scoop;
    const skimming = view.wet && view.speed >= (scoop.minSpeed ?? 10);
    if (skimming) {
      if (this.phase !== PHASE_LOADING) {
        this.phase = PHASE_LOADING;
        events.push({ type: 'loadingStarted', mission: m });
      }
      this.progress += dt / Math.max(0.1, scoop.seconds ?? 4);
      if (this.progress >= 1) {
        this.phase = PHASE_CARRYING;
        this.progress = 0;
        events.push({ type: 'pickedUp', mission: m });
      }
    } else if (this.phase === PHASE_LOADING && !view.wet) {
      // lifted off before the tank was full: what was taken is kept, the rest must still be scooped
      this.phase = PHASE_TO_PICKUP;
    }
    return events;
  }

  // The player releases the load of a drop mission. view as in update(). Returns the event
  // { type: 'dropped', hit, impact: { north, east }, fall (s), ... } or null if there is nothing to drop.
  release(view) {
    const m = this.mission();
    if (!m || m.kind !== 'drop' || this.phase !== PHASE_CARRYING) return null;
    const height = Math.max(0, view.agl);
    // time to fall: height = vd * t + g * t^2 / 2
    const fall = (-view.vd + Math.sqrt(view.vd * view.vd + 2 * G * height)) / G;
    // the load loses some of its forward speed to the air on the way down
    const carry = 0.85;
    const impact = { north: view.north + view.vn * fall * carry, east: view.east + view.ve * fall * carry };
    const radius = m.dropRadius || this.config.dropRadius;
    const miss = Math.hypot(impact.north - m.to.north, impact.east - m.to.east);
    const tooHigh = height > (m.dropHeight || this.config.dropHeight);
    const hit = miss <= radius && !tooHigh;
    const event = { type: 'dropped', mission: m, hit, impact, fall, miss, tooHigh, height, done: null };
    if (hit) this.drops++;
    const needed = m.drops || 1;
    if (hit && this.drops >= needed) {
      event.done = this._complete(m, this.reward(m));
    } else {
      // the load is gone either way: another one has to be fetched
      this.phase = PHASE_TO_PICKUP;
      this.progress = 0;
      event.left = needed - this.drops;
    }
    return event;
  }

  // ----- saving -----

  serialize() {
    return {
      coins: this.coins,
      earned: this.earned,
      deliveries: this.deliveries,
      done: { ...this.done },
      tracked: this.tracked,
      manual: this.manual,
      phase: this.phase,
      progress: this.progress,
      gate: this.gate,
      timer: this.timer,
      drops: this.drops,
      records: structuredClone(this.records),
      kit: { ...this.kit, capacity: Number.isFinite(this.kit.capacity) ? this.kit.capacity : 1e9 },
    };
  }

  restore(data) {
    this.coins = data.coins || 0;
    this.earned = data.earned || 0;
    this.deliveries = data.deliveries || 0;
    this.done = {};
    // missions removed from the file since the save was made are forgotten
    for (const id of Object.keys(data.done || {})) if (this.byId.has(id)) this.done[id] = data.done[id];
    this.kit = data.kit ? { ...data.kit } : { ...FULL_KIT, vtol: false, floats: data.hasFloats !== false };
    this.tracked = this.byId.has(data.tracked) ? data.tracked : null;
    this.manual = !!data.manual && !!this.tracked;
    this.phase = this.tracked ? data.phase : PHASE_NONE;
    this.progress = data.progress || 0;
    this.gate = data.gate || 0;
    this.timer = data.timer || 0;
    this.drops = data.drops || 0;
    this.records = {};
    for (const id of Object.keys(data.records || {})) if (this.byId.has(id)) this.records[id] = { ...data.records[id] };
    if (!this.tracked) this._choose();
  }
}
