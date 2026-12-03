// Pirates and air combat. Pure game logic, like the missions: no rendering, no flight physics of
// its own beyond a simple chase model for the pirate aircraft, and the whole state is one plain
// object (saved games, tests).
//
// Pirates want the cargo. They appear now and then - alone or as a pack - more often when there is
// cargo on board, chase the player and shoot. Every shot is a bullet that flies for a moment: the
// pirate aims ahead of the player, at where it would be if it flew on as it did a moment ago (the
// gunner's idea of the player's speed and direction lags behind by `reaction` seconds). So a
// player that flies straight is hit, and one that turns hard, weaves, dives or climbs is missed.
// Hits wear down the armour. When it is gone the aircraft is shot down: the engine is dead, and
// the player has to glide to a landing (with `lethal` off the pirates only rob, as they used to).
// A pirate has a limited number of rounds and leaves when they are spent.
//
// Speed alone does not save: a pirate flies whatever it takes to catch the aircraft in front of it
// - `pirateEdge` times faster than the player flies and climbs at that moment - and its bullets
// leave the gun with the speed of the pirate added. So the player can dodge until their rounds
// are gone, land (they do not attack an aircraft on the ground), or fight - once a gun has been
// bought.
//
// A pirate attacks in runs, so that it can be fought: it comes up from behind and fires a couple of
// bursts ('run'), then overshoots and flies for a few seconds in front of the player's nose
// ('pass' - this is when the player shoots), then turns away, flies back past the player ('back')
// and comes round for the next run.
//
// Three kinds, by where the attack starts (view.zone): 'air' pirates; 'moon' raiders near the Moon,
// the same in everything but the look; and 'sea' pirates in boats, which go for a craft afloat.
// A boat does not leave the water, shoots worse from the waves, and gives the chase up when the
// player dives or takes off. When the armour of a craft afloat is gone the boats board it: the
// cargo and a share of the coins are taken, and the engine is dead until it is repaired.

const DEG = Math.PI / 180;

export const DEFAULT_COMBAT_CONFIG = {
  enabled: true,
  perMinuteLoaded: 0.3, // chance of an attack per minute of flight with cargo on board
  perMinuteEmpty: 0.04, // and without
  packChance: 0.45, // share of attacks that are a pack rather than a single pirate
  packMax: 4,
  safeHeight: 40, // no attack starts below this height above the surface (take-off, landing), m
  quietSeconds: 150, // at least this long between two attacks
  pirateSpeed: 105, // a pirate flies at least this fast, m/s (about 205 kt)
  pirateEdge: 1.25, // and at least this many times faster than the player flies and climbs (0: no such help)
  pirateTurn: 28, // deg/s, at most
  pirateG: 5, // and no tighter than this many g at its speed
  burstsPerRun: 2, // bursts a pirate fires from behind before it overshoots
  passSeconds: 5, // how long it then stays in front of the player's nose
  passAhead: 240, // how far in front, m
  passSpeed: 45, // how much faster than the player it overshoots, m/s
  pirateClimb: 18, // m/s (at least)
  pirateHealth: 60,
  pirateRange: 380, // they open fire within this distance, m
  pirateKeep: 190, // and do not come nearer than this, m
  pirateAim: 14, // and within this angle off their nose, deg
  seaRate: 0.6, // attacks on a craft afloat at sea, as a share of the rate in the air
  moonRate: 2, // and near the Moon
  boatSpeed: 16, // a pirate boat goes at least this fast, m/s
  boatSpeedMax: 42, // and never faster than this, whatever it chases
  seaSpread: 2, // how many times wider a boat's fire scatters
  diveSeconds: 20, // a boat gives up after losing the player under the water or in the air for this long
  lethal: true, // armour gone: the aircraft is shot down (false: the pirates only rob)
  shotSpeed: 260, // speed of a pirate's bullet as it leaves the gun, m/s (the speed of the pirate is added)
  shotRate: 5, // shots per second within a burst
  burstSeconds: 1.4, // length of a burst
  pauseSeconds: 1.6, // and of the pause after it
  shotDamage: 3.5, // armour lost per hit
  shotSpread: 0.45, // scatter of the gun, deg
  hitRadius: 4, // a bullet passing this near to the middle of the aircraft is a hit, m
  reaction: 0.9, // how far the gunner's idea of the player's speed and direction lags behind, s
  pirateAmmo: 70, // rounds a pirate carries; with none left it flies away
  armour: 100,
  armourRepair: 12, // per second while standing on the ground or on the water
  robShare: 0.15, // share of the coins taken in a robbery
  robMax: 400,
  bounty: 60, // coins for a pirate shot down
  giveUpDistance: 6000, // a pirate left this far behind gives up, m
  giveUpSeconds: 360, // and so does one that has chased for this long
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
    // { id, north, east, altitude, heading, speed, health, slot, age, firing, down (s since shot down or -1),
    //   ammo, heat (s until the next shot), burst (shots fired in this burst), avn, ave, avu (the gunner's
    //   idea of the player's velocity; avn is null until the pirate has seen the player) }
    this.pirates = [];
    this.shots = []; // the pirates' bullets in the air: { north, east, altitude, vn, ve, vu, life }
    this.nextId = 1;
    this.armour = this.config.armour;
    this.downed = false; // shot down: the engine is dead until the aircraft is repaired on the ground
    this.hits = 0; // bullets that have hit the player, ever
    this.fired = 0; // and bullets fired at it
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

  // Pirates that are still after the player (not shot down, not flying away).
  fighting() {
    return this.pirates.filter((p) => p.down < 0 && !(p.leaving >= 0));
  }

  // Starts an attack: `count` pirates appear around the player, a couple of kilometres away.
  // view: { north, east, altitude, heading }. kind: 'air', 'moon' or 'sea' (boats).
  spawn(view, count = 1, distance = 2200, kind = 'air') {
    const bearing = view.heading + Math.PI + (nextRandom(this) - 0.5) * 2.4; // mostly from behind
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 90;
      this.pirates.push({
        id: this.nextId++,
        north: view.north + Math.cos(bearing) * distance - Math.sin(bearing) * spread,
        east: view.east + Math.sin(bearing) * distance + Math.cos(bearing) * spread,
        kind,
        altitude: kind === 'sea' ? 0 : Math.max(120, view.altitude + 150 + i * 40),
        heading: wrap(bearing + Math.PI),
        speed: kind === 'sea' ? this.config.boatSpeed : Math.max(this.config.pirateSpeed * 0.9, view.speed || 0),
        vu: 0, // rate of climb, m/s
        health: this.config.pirateHealth,
        slot: i,
        age: 0,
        firing: false,
        down: -1,
        ammo: this.config.pirateAmmo,
        heat: 0,
        burst: 0,
        avn: null,
        ave: 0,
        avu: 0,
        leaving: -1, // seconds since it turned away, or -1
        mode: 'run', // 'run' (attacks from behind), 'pass' (in front of the nose), 'back' (comes round)
        modeT: 0, // seconds in this mode
        runBursts: 0, // bursts fired in this run
        aheadT: 0, // seconds spent in front of the nose in this pass
      });
    }
    this.quiet = this.config.quietSeconds;
    return count;
  }

  // After a crash and a new start: a whole aircraft, an empty sky.
  recover() {
    this.pirates.length = 0;
    this.shots.length = 0;
    this.armour = this.config.armour;
    this.downed = false;
    this.quiet = this.config.quietSeconds;
  }

  // A pirate fires one bullet at the place where the player will be if it keeps flying the way the
  // gunner thinks it flies.
  _shoot(p, view) {
    const cfg = this.config;
    // the bullet leaves with the speed of the pirate added, so the aim is taken as the gun sees it:
    // the player moves past the gun with the difference of the two velocities
    const gn = Math.cos(p.heading) * p.speed;
    const ge = Math.sin(p.heading) * p.speed;
    const gu = p.vu || 0;
    let dn = view.north - p.north;
    let de = view.east - p.east;
    let du = view.altitude - p.altitude;
    // two rounds are enough: the flight time hardly changes with the lead
    for (let i = 0; i < 2; i++) {
      const time = Math.hypot(dn, de, du) / cfg.shotSpeed;
      dn = view.north - p.north + (p.avn - gn) * time;
      de = view.east - p.east + (p.ave - ge) * time;
      du = view.altitude - p.altitude + (p.avu - gu) * time;
    }
    const length = Math.hypot(dn, de, du) || 1;
    const scatter = cfg.shotSpread * (p.kind === 'sea' ? cfg.seaSpread : 1) * DEG;
    dn = dn / length + (nextRandom(this) - 0.5) * 2 * scatter;
    de = de / length + (nextRandom(this) - 0.5) * 2 * scatter;
    du = du / length + (nextRandom(this) - 0.5) * 2 * scatter;
    const k = cfg.shotSpeed / Math.hypot(dn, de, du);
    this.shots.push({
      north: p.north,
      east: p.east,
      altitude: p.altitude,
      vn: dn * k + gn,
      ve: de * k + ge,
      vu: du * k + gu,
      life: (cfg.pirateRange * 1.6) / cfg.shotSpeed,
    });
    this.fired++;
  }

  // view: { north, east, altitude, agl, heading, pitch, speed, vn, ve, vd, settled, crashed, loaded, coins }
  //   settled - standing on the ground or on the water; loaded - cargo on board;
  //   vn, ve, vd - velocity in the world, m/s (left out: taken from the heading and the speed)
  // dt: simulated seconds. Returns the events of this call (the same array every time):
  //   'attack' ({ count }), 'hit' ({ count }), 'shotDown', 'repaired', 'robbed' ({ coins, cargo }),
  //   'gaveUp' ({ reason: 'lost', 'ammo' or 'dive' }), 'pass' ({ pirate }) - a pirate overshoots.
  //   view.zone: 'air' (or left out), 'sea' (afloat away from the ports), 'under' (dived), 'moon'.
  update(view, dt) {
    const events = this.events;
    events.length = 0;
    const cfg = this.config;
    if (this.gunHeat > 0) this.gunHeat -= dt;
    const boats = this.pirates.some((p) => p.kind === 'sea' && p.down < 0 && !(p.leaving >= 0));
    if (view.settled && !boats) {
      this.armour = Math.min(cfg.armour, this.armour + cfg.armourRepair * dt);
      if (this.downed && this.armour >= cfg.armour) {
        this.downed = false;
        this.quiet = Math.max(this.quiet, cfg.quietSeconds);
        events.push({ type: 'repaired' });
      }
    }
    if (view.crashed) {
      // the wreck is of no interest to anybody
      this.shots.length = 0;
      if (this.active().length) {
        this.pirates = this.pirates.filter((p) => p.down >= 0);
        events.push({ type: 'gaveUp', reason: 'lost' });
      }
      return events;
    }
    const vn = Number.isFinite(view.vn) ? view.vn : Math.cos(view.heading) * view.speed;
    const ve = Number.isFinite(view.ve) ? view.ve : Math.sin(view.heading) * view.speed;
    const vu = Number.isFinite(view.vd) ? -view.vd : 0;

    // ----- a new attack -----
    if (this.quiet > 0) this.quiet -= dt;
    else if (cfg.enabled && !this.downed && !this.active().length) {
      // who comes depends on where the player is: boats for a craft afloat at sea, raiders near the Moon
      const flying = !view.settled && view.agl > cfg.safeHeight;
      const kind = view.zone === 'sea' ? 'sea' : !flying ? '' : view.zone === 'moon' ? 'moon' : 'air';
      const share = kind === 'sea' ? cfg.seaRate : kind === 'moon' ? cfg.moonRate : 1;
      const perMinute = (view.loaded ? cfg.perMinuteLoaded : cfg.perMinuteEmpty) * share;
      if (kind && nextRandom(this) < (perMinute * dt) / 60) {
        const count = nextRandom(this) < cfg.packChance ? 2 + Math.floor(nextRandom(this) * (cfg.packMax - 1)) : 1;
        events.push({ type: 'attack', count: this.spawn(view, count, kind === 'sea' ? 900 : 2200, kind), kind });
      }
    }

    // ----- the bullets in the air: how near each one passes during this step -----
    let hits = 0;
    if (this.shots.length) {
      const exposed = !this.downed && view.zone !== 'under' && (!view.settled || view.zone === 'sea');
      let kept = 0;
      for (let i = 0; i < this.shots.length; i++) {
        const b = this.shots[i];
        // relative to the player, which was a step back when the bullet was where it is recorded
        const rn = b.north - (view.north - vn * dt);
        const re = b.east - (view.east - ve * dt);
        const ru = b.altitude - (view.altitude - vu * dt);
        const wn = b.vn - vn;
        const we = b.ve - ve;
        const wu = b.vu - vu;
        const w2 = wn * wn + we * we + wu * wu;
        const t = w2 > 0 ? Math.max(0, Math.min(dt, -(rn * wn + re * we + ru * wu) / w2)) : 0;
        if (exposed && Math.hypot(rn + wn * t, re + we * t, ru + wu * t) < cfg.hitRadius) {
          hits++;
          continue;
        }
        b.north += b.vn * dt;
        b.east += b.ve * dt;
        b.altitude += b.vu * dt;
        b.life -= dt;
        if (b.life > 0) this.shots[kept++] = b;
      }
      this.shots.length = kept;
    }

    // ----- the pirates fly -----
    // a pirate keeps up with whatever it chases
    const top = Math.max(cfg.pirateSpeed, view.speed * cfg.pirateEdge);
    const ch = Math.cos(view.heading);
    const sh = Math.sin(view.heading);
    const climb = Math.max(cfg.pirateClimb, Math.abs(vu) * cfg.pirateEdge);
    const push = Math.max(18, top * 0.18); // how fast it gains speed, m/s per second
    const perBurst = Math.max(1, Math.round(cfg.shotRate * cfg.burstSeconds));
    const lag = Math.min(1, dt / Math.max(0.01, cfg.reaction));
    let spent = false;
    let dived = false;
    for (const p of this.pirates) {
      const sea = p.kind === 'sea';
      // a boat keeps up with a boat, not with an aircraft, and does not leave the water
      const pTop = sea ? Math.min(cfg.boatSpeedMax, Math.max(cfg.boatSpeed, view.speed * cfg.pirateEdge)) : top;
      const pClimb = sea ? 0 : climb;
      const slow = sea ? 3 : 35;
      if (p.down >= 0) {
        // shot down: falls, turning slowly (a boat goes under)
        p.down += dt;
        p.altitude -= (sea ? 1.2 : 25 + 18 * p.down) * dt;
        p.heading = wrap(p.heading + 0.6 * dt);
        p.north += Math.cos(p.heading) * p.speed * 0.6 * dt;
        p.east += Math.sin(p.heading) * p.speed * 0.6 * dt;
        continue;
      }
      p.age += dt;
      const dn = view.north - p.north;
      const de = view.east - p.east;
      const distance = Math.hypot(dn, de, view.altitude - p.altitude);
      // it cannot turn tighter than its speed allows
      const turn = Math.min(cfg.pirateTurn * DEG, (cfg.pirateG * 9.81) / Math.max(30, p.speed)) * dt;
      if (p.leaving >= 0) {
        // nothing more to do here: away from the player, climbing
        p.leaving += dt;
        p.firing = false;
        const off = wrap(Math.atan2(-de, -dn) - p.heading);
        p.heading = wrap(p.heading + Math.max(-turn, Math.min(turn, off)));
        p.speed += Math.min(push * dt, pTop - p.speed);
        p.north += Math.cos(p.heading) * p.speed * dt;
        p.east += Math.sin(p.heading) * p.speed * dt;
        p.vu = sea ? 0 : cfg.pirateClimb * 0.4;
        p.altitude += p.vu * dt;
        if (distance > 2500 || p.leaving > 25) p.gone = true;
        continue;
      }
      if (sea) {
        // a boat cannot follow under the water or into the air
        p.lostT = view.zone === 'under' || view.agl > 120 ? (p.lostT || 0) + dt : 0;
        if (p.lostT > cfg.diveSeconds) {
          p.leaving = 0;
          dived = true;
          continue;
        }
      }
      // the gunner's idea of how the player flies follows the truth with a delay
      if (p.avn === null || p.avn === undefined) {
        p.avn = vn;
        p.ave = ve;
        p.avu = vu;
      } else {
        p.avn += (vn - p.avn) * lag;
        p.ave += (ve - p.ave) * lag;
        p.avu += (vu - p.avu) * lag;
      }
      if (p.mode === 'pass' || p.mode === 'back') {
        p.modeT += dt;
        p.firing = false;
        if (p.heat > 0) p.heat -= dt;
        const sideSign = p.slot % 2 ? 1 : -1;
        const along = -(dn * ch + de * sh); // how far in front of the player it is, m
        let want;
        let wantSpeed;
        let wantHeight;
        if (p.mode === 'pass') {
          // past the player's side and on to a place in front of its nose, where it holds
          const beside = along < 60;
          const far = beside ? 120 : cfg.passAhead + 60;
          const off = sideSign * (beside ? 35 : 6);
          want = Math.atan2(view.east + sh * far + ch * off - p.east, view.north + ch * far - sh * off - p.north);
          wantSpeed =
            along < cfg.passAhead - 60
              ? view.speed + (sea ? Math.min(8, cfg.passSpeed) : cfg.passSpeed)
              : view.speed + Math.max(-12, Math.min(6, (cfg.passAhead - along) * 0.2));
          wantHeight = view.altitude + Math.sin(view.pitch || 0) * Math.max(0, along);
          if (along > 80) p.aheadT += dt;
          if (p.aheadT >= cfg.passSeconds || p.modeT > cfg.passSeconds + 12) {
            p.mode = 'back';
            p.modeT = 0;
          }
        } else {
          // away to its side and back past the player, to come round behind it
          want = wrap(view.heading + Math.PI - sideSign * 0.35);
          wantSpeed = pTop * 0.85;
          wantHeight = view.altitude + 30;
          if (along < -220 || p.modeT > 20) {
            p.mode = 'run';
            p.modeT = 0;
            p.runBursts = 0;
          }
        }
        const off = wrap(want - p.heading);
        p.heading = wrap(p.heading + Math.max(-turn, Math.min(turn, off)));
        p.speed += Math.max(-push * 1.4 * dt, Math.min(push * dt, Math.max(slow, Math.min(pTop, wantSpeed)) - p.speed));
        p.north += Math.cos(p.heading) * p.speed * dt;
        p.east += Math.sin(p.heading) * p.speed * dt;
        const rise = Math.max(-pClimb * dt, Math.min(pClimb * dt, wantHeight - p.altitude));
        p.altitude += rise;
        p.vu = dt > 0 ? rise / dt : 0;
        if (distance > cfg.giveUpDistance || p.age > cfg.giveUpSeconds) p.gone = true;
        continue;
      }
      // aim at a place behind the player, each member of a pack at its own
      const back = 140 + p.slot * 70;
      const side = (p.slot % 2 ? 1 : -1) * Math.ceil(p.slot / 2) * 60;
      const tn = view.north - Math.cos(view.heading) * back - Math.sin(view.heading) * side;
      const te = view.east - Math.sin(view.heading) * back + Math.cos(view.heading) * side;
      // close in on the player itself once the firing position is reached
      const near = distance < 500;
      const want = Math.atan2(near ? de : te - p.east, near ? dn : tn - p.north);
      const off = wrap(want - p.heading);
      p.heading = wrap(p.heading + Math.max(-turn, Math.min(turn, off)));
      // as fast as needed to catch up, never faster than the craft can go; a pirate keeps its
      // distance for shooting and falls back when it has come too near
      const pace = Math.max(-10, Math.min(6, (distance - cfg.pirateKeep) * 0.25));
      const wantSpeed = distance > 300 ? pTop : Math.max(slow, Math.min(pTop, view.speed + pace));
      p.speed += Math.max(-push * 1.4 * dt, Math.min(push * dt, wantSpeed - p.speed));
      p.north += Math.cos(p.heading) * p.speed * dt;
      p.east += Math.sin(p.heading) * p.speed * dt;
      const dh = view.altitude + (sea ? 0 : 8) - p.altitude;
      const rise = Math.max(-pClimb * dt, Math.min(pClimb * dt, dh));
      p.altitude += rise;
      p.vu = dt > 0 ? rise / dt : 0;
      // fire: close enough, the player in front of the nose, and the player in the air; in bursts
      const aim = Math.abs(wrap(Math.atan2(de, dn) - p.heading));
      // (a boat fires at a craft afloat too, and nobody fires at one that is under the water)
      p.firing =
        (!view.settled || sea) &&
        view.zone !== 'under' &&
        !this.downed &&
        p.ammo > 0 &&
        distance < cfg.pirateRange &&
        aim < cfg.pirateAim * DEG &&
        Math.abs(dh) < 60;
      if (p.heat > 0) p.heat -= dt;
      if (p.firing && p.heat <= 0) {
        this._shoot(p, view);
        p.ammo--;
        p.burst++;
        if (p.burst >= perBurst) {
          p.burst = 0;
          p.heat = cfg.pauseSeconds;
          // enough from behind: it overshoots (the members of a pack not all at the same moment)
          if (++p.runBursts >= cfg.burstsPerRun + (p.slot % 2) && cfg.passSeconds > 0) {
            p.mode = 'pass';
            p.modeT = 0;
            p.aheadT = 0;
            events.push({ type: 'pass', pirate: p.id });
          }
        } else p.heat = 1 / cfg.shotRate;
        if (p.ammo <= 0) {
          p.leaving = 0;
          spent = true;
        }
      }
      if (distance > cfg.giveUpDistance || p.age > cfg.giveUpSeconds) p.gone = true;
    }
    const lost = this.pirates.some((p) => p.gone && !(p.leaving >= 0));
    this.pirates = this.pirates.filter((p) => !p.gone && !(p.down >= 0 && (p.altitude < -5 || p.down > 30)));
    if (!this.fighting().length && !this.pirates.some((p) => p.down >= 0)) {
      if (spent) events.push({ type: 'gaveUp', reason: 'ammo' });
      else if (dived) events.push({ type: 'gaveUp', reason: 'dive' });
      else if (lost) events.push({ type: 'gaveUp', reason: 'lost' });
    }

    // ----- their hits: the armour, and what happens when it is gone -----
    if (hits > 0) {
      this.hits += hits;
      this.armour -= cfg.shotDamage * hits;
      events.push({ type: 'hit', count: hits });
      if (this.armour <= 0 && boats) {
        // stopped at sea: the boats come alongside, take what there is and go; the engine is dead
        const coins = Math.min(cfg.robMax, Math.round((view.coins || 0) * cfg.robShare));
        this.armour = 0;
        this.downed = true;
        this.robbed++;
        for (const p of this.pirates) if (p.down < 0 && !(p.leaving >= 0)) p.leaving = 0;
        events.push({ type: 'robbed', coins, cargo: !!view.loaded, boarded: true });
      } else if (this.armour <= 0 && cfg.lethal) {
        // shot down: the engine is dead; the pirates turn away
        this.armour = 0;
        this.downed = true;
        for (const p of this.pirates) if (p.down < 0 && !(p.leaving >= 0)) p.leaving = 0;
        events.push({ type: 'shotDown' });
      } else if (this.armour <= 0) {
        const coins = Math.min(cfg.robMax, Math.round((view.coins || 0) * cfg.robShare));
        this.armour = cfg.armour * 0.5;
        this.robbed++;
        // they have what they came for
        this.pirates = this.pirates.filter((p) => p.down >= 0);
        this.shots.length = 0;
        events.push({ type: 'robbed', coins, cargo: !!view.loaded });
      }
    }
    return events;
  }

  // The player gives in: the pirates take the cargo - or, with an empty hold, a share of the coins -
  // and leave. view as in update(). Returns null (nobody to give in to, or already shot down) or
  // { cargo, coins }: what was taken.
  surrender(view) {
    if (this.downed || !this.fighting().length) return null;
    const cargo = !!view.loaded;
    const coins = cargo ? 0 : Math.min(this.config.robMax, Math.round((view.coins || 0) * this.config.robShare));
    for (const p of this.pirates) if (p.down < 0 && !(p.leaving >= 0)) p.leaving = 0;
    this.robbed++;
    this.quiet = Math.max(this.quiet, this.config.quietSeconds);
    return { cargo, coins };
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
      shots: this.shots.map((b) => ({ ...b })),
      nextId: this.nextId,
      armour: this.armour,
      downed: this.downed,
      hits: this.hits,
      fired: this.fired,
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
    // a game saved before the pirates had bullets: they get their rounds now
    this.pirates = (data.pirates || []).map((p) => ({
      ammo: this.config.pirateAmmo,
      heat: 0,
      burst: 0,
      avn: null,
      ave: 0,
      avu: 0,
      leaving: -1,
      mode: 'run',
      modeT: 0,
      runBursts: 0,
      aheadT: 0,
      kind: 'air',
      ...p,
    }));
    this.shots = (data.shots || []).map((b) => ({ ...b }));
    this.nextId = data.nextId || 1;
    this.armour = data.armour ?? this.config.armour;
    this.downed = !!data.downed;
    this.hits = data.hits || 0;
    this.fired = data.fired || 0;
    this.quiet = data.quiet ?? 0;
    this.gunHeat = data.gunHeat || 0;
    this.kills = data.kills || 0;
    this.robbed = data.robbed || 0;
  }
}
