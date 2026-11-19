// Cargo missions: the rules of "take a load at A, bring it to B", coins and progress.
//
// Pure game logic: no rendering, no browser, no flight physics. The game feeds it a small "view" of
// the aircraft every frame and reacts to the events it returns. The whole state is one plain object,
// so it can be saved, restored and tested in Node.

export const PHASE_NONE = 'none'; // nothing to do (no mission is available)
export const PHASE_TO_PICKUP = 'toPickup'; // fly to the loading point
export const PHASE_LOADING = 'loading'; // standing in the circle, the cargo is being loaded
export const PHASE_CARRYING = 'carrying'; // cargo on board, fly to the delivery point
export const PHASE_UNLOADING = 'unloading'; // standing in the delivery circle

export const DEFAULT_MISSION_CONFIG = {
  radius: 24, // radius of the loading / delivery circle, m
  stopSpeed: 2, // the aircraft counts as stopped below this speed, m/s
  loadSeconds: 9,
  unloadSeconds: 7,
  rewardFactor: 1, // multiplier of every reward
  repeatRewardFactor: 0.5, // reward for flying a completed mission again
  crashPenalty: 0, // coins lost in a crash with cargo on board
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
      name: point.name || 'на воде',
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
      name: point.name || 'площадка',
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
export const FULL_KIT = { floats: true, vtol: true, capacity: Infinity, dive: true, space: true };
const kitKey = (kit) => `${kit.floats ? 1 : 0}${kit.vtol ? 1 : 0}${kit.dive ? 1 : 0}${kit.space ? 1 : 0}:${kit.capacity}`;

// kit: what the craft can do (see shop.js kitOf); true / false is accepted for "has floats".
export function missionView(state, kit, out = {}) {
  const floats = state.floatsInWater || 0;
  out.north = state.position.north;
  out.east = state.position.east;
  out.speed = state.groundSpeed;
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
    this.missions = def.missions.map((m) => ({
      ...m,
      requires: m.requires || [],
      from: resolvePoint(m.from, airfields),
      to: resolvePoint(m.to, airfields),
    }));
    this.byId = new Map(this.missions.map((m) => [m.id, m]));
    for (const m of this.missions) for (const r of m.requires) if (!this.byId.has(r)) throw new Error(`mission "${m.id}" requires unknown "${r}"`);
    this.events = [];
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
      (m._needs = { floats: !!(m.from.water || m.to.water), vtol: !!(m.from.pad || m.to.pad), capacity: m.cargoMass || 0, ...(m.needs || {}) })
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
    if (needs.capacity > kit.capacity) return 'capacity';
    return '';
  }

  needsFloats(m) {
    return m.from.water || m.to.water;
  }

  unlocked(m) {
    for (const r of m.requires) if (!this.done[r]) return false;
    return true;
  }

  available(m) {
    return this.unlocked(m) && !this.missing(m);
  }

  // What the mission pays now (less for a repeated one).
  reward(m) {
    return Math.round(m.reward * this.config.rewardFactor * (this.done[m.id] ? this.config.repeatRewardFactor : 1));
  }

  // The point the player should go to now, or null.
  target() {
    const m = this.mission();
    if (!m) return null;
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
      from: m.from.name,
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
    return true;
  }

  // The flight was started over (restart after a crash, "R"): cargo on board is lost.
  abandon() {
    if (this.phase === PHASE_NONE) return;
    this.phase = PHASE_TO_PICKUP;
    this.progress = 0;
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
    if (kitKey(kit) !== kitKey(this.kit)) {
      // another aircraft: missions on the water may have become possible or impossible
      this.kit = { ...kit };
      const m = this.mission();
      if (!m || !this.available(m)) {
        this.manual = false;
        this.phase = PHASE_NONE;
        this._choose();
      }
    }
    const m = this.mission();
    if (!m) return events;
    if (view.crashed) {
      if (this.phase === PHASE_CARRYING || this.phase === PHASE_UNLOADING || this.phase === PHASE_LOADING) {
        const lost = this.phase !== PHASE_LOADING;
        if (lost) this.coins = Math.max(0, this.coins - this.config.crashPenalty);
        this.phase = PHASE_TO_PICKUP;
        this.progress = 0;
        events.push({ type: 'failed', mission: m, reason: 'crash', cargoLost: lost });
      }
      return events;
    }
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
        if (parked) {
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
          const reward = this.reward(m);
          const repeat = !!this.done[m.id];
          this.coins += reward;
          this.earned += reward;
          this.deliveries++;
          this.done[m.id] = (this.done[m.id] || 0) + 1;
          this.manual = false;
          this.phase = PHASE_NONE;
          this.progress = 0;
          const unlockedNow = this.missions.filter((x) => x.requires.includes(m.id) && this.unlocked(x) && !this.done[x.id]).map((x) => x.title);
          this._choose();
          events.push({ type: 'delivered', mission: m, reward, repeat, unlocked: unlockedNow, next: this.mission() });
        }
        break;
      default:
    }
    return events;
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
    if (!this.tracked) this._choose();
  }
}
