import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson, createSim } from '../../../tools/testpilot/load.mjs';
import { ArchipelagoWorld } from '../../client/src/world/archipelago-world.js';
import { Assists, trimSim, DT, KT } from '../../flight-core/src/index.js';
import { MissionSystem, resolvePoint, makeSave, applySave, saveProblem, describeSave, SAVE_VERSION, FULL_KIT } from '../src/index.js';

const worldDef = readJson('data/worlds/archipelago.json');
const cargo = readJson('data/missions/cargo.json');
const airfields = new ArchipelagoWorld(worldDef).airfields;
const create = () => new MissionSystem(cargo, airfields);

// What the aircraft is doing, as the missions see it. The default craft: an amphibian with a large hold.
const AMPHIBIAN = { ...FULL_KIT, vtol: false };
const base = {
  north: 0,
  east: 0,
  altitude: 500,
  agl: 500,
  speed: 0,
  vn: 0,
  ve: 0,
  vd: 0,
  onWater: false,
  wet: false,
  settled: false,
  crashed: false,
  kit: AMPHIBIAN,
};
// standing still at a point (on the water if the point is on the water)
const parkedAt = (p, extra = {}) => ({
  ...base,
  north: p.north,
  east: p.east,
  altitude: (p.elevation || 0) + 2,
  agl: 2,
  onWater: !!p.water,
  wet: !!p.water,
  settled: true,
  ...extra,
});
const flying = (p, extra = {}) => ({ ...base, north: p.north + 3000, east: p.east, speed: 60, ...extra });
// flying through the centre of a gate of a ring course
const throughGate = (g, extra = {}) => ({ ...base, north: g.north, east: g.east, altitude: g.elevation, speed: 80, ...extra });
// skimming the sea, taking water
const skimming = (extra = {}) => ({ ...base, north: 9000, east: 0, altitude: 2, agl: 2, speed: 25, wet: true, ...extra });
// right above a point, flying slowly, ready to drop
const above = (p, height = 60, extra = {}) => ({
  ...base,
  north: p.north,
  east: p.east,
  altitude: height,
  agl: height,
  speed: 10,
  vn: 0,
  ve: 0,
  vd: 0,
  ...extra,
});

// Runs update() for `seconds` and returns the types of all events.
function run(ms, view, seconds) {
  const types = [];
  for (let t = 0; t < seconds; t += 0.1) for (const e of ms.update(view, 0.1)) types.push(e.type);
  return types;
}

// Plays the tracked mission from start to finish, whatever its kind; returns the 'delivered' event.
function complete(ms, { kit = AMPHIBIAN, secondsPerGate = 10 } = {}) {
  const m = ms.mission();
  let done = null;
  const feed = (view, seconds) => {
    for (let t = 0; t < seconds; t += 0.1) for (const e of ms.update({ ...view, kit }, 0.1)) if (e.type === 'delivered') done = { ...e };
  };
  if (m.kind === 'hunt') {
    feed(flying(m.from, { north: m.from.north, east: m.from.east }), 0.1);
    assert.equal(ms.phase, 'hunt', `${m.id}: the hunt has started`);
    for (let i = 0; i < m.count && !done; i++) done = ms.huntKill();
  } else if (m.kind === 'course') {
    for (const g of m.gates) {
      feed(throughGate(g), 0.1);
      if (!done) feed(flying(g), secondsPerGate);
    }
  } else if (m.kind === 'drop') {
    for (let load = 0; load < (m.drops || 1) && !done; load++) {
      if (m.scoop) feed(skimming(), (m.scoop.seconds ?? 4) + 1);
      else feed(parkedAt(m.from), ms.config.loadSeconds + 1);
      assert.equal(ms.phase, 'carrying', `${m.id}: load ${load + 1} on board`);
      const e = ms.release({ ...above(m.to), kit });
      assert.equal(e.hit, true, `${m.id}: the drop hits`);
      if (e.done) done = e.done;
    }
  } else {
    feed(parkedAt(m.from), ms.config.loadSeconds + 1);
    assert.equal(ms.phase, 'carrying', `${m.id}: loaded`);
    feed(parkedAt(m.to), ms.config.unloadSeconds + 1);
  }
  assert.ok(done, `${m.id}: completed`);
  return done;
}

test('the mission file is consistent, and every mission can be completed in turn', () => {
  const ids = new Set();
  for (const m of cargo.missions) {
    assert.ok(!ids.has(m.id), `duplicate id ${m.id}`);
    ids.add(m.id);
    assert.ok(m.title && m.text && m.cargo, `${m.id}: texts`);
    assert.ok(m.reward > 0, `${m.id}: reward`);
    if (m.kind === 'hunt') {
      assert.ok(m.count >= 1 && m.area.radius > 500, `${m.id}: pirates and their area`);
    } else if (m.kind === 'course') {
      assert.ok(m.gates.length >= 4, `${m.id}: gates`);
      assert.ok(m.medals.gold < m.medals.silver && m.medals.silver < m.medals.bronze, `${m.id}: medal times`);
      // the gold time needs a fast but possible average speed between the gates
      let length = 0;
      for (let i = 1; i < m.gates.length; i++)
        length += Math.hypot(
          m.gates[i].north - m.gates[i - 1].north,
          m.gates[i].east - m.gates[i - 1].east,
          m.gates[i].altitude - m.gates[i - 1].altitude,
        );
      const speed = length / m.medals.gold;
      // (a course under water is sailed by a boat, an order of magnitude slower)
      if (m.needs?.dive) assert.ok(speed > 3 && speed < 11, `${m.id}: gold needs ${speed.toFixed(1)} m/s on average`);
      else assert.ok(speed > 50 && speed < 110, `${m.id}: gold needs ${speed.toFixed(0)} m/s on average`);
    } else {
      assert.ok(m.cargoMass > 0 && m.cargoMass <= 400, `${m.id}: cargo mass`);
      const to = resolvePoint(m.to, airfields);
      if (m.from)
        assert.ok(
          Math.hypot(resolvePoint(m.from, airfields).north - to.north, resolvePoint(m.from, airfields).east - to.east) > 1000,
          `${m.id}: the two points are apart`,
        );
      else assert.ok(m.kind === 'drop' && m.scoop, `${m.id}: only a scooping mission has no loading point`);
    }
    if (m.card) assert.ok(m.card.aircraft && m.card.minutes > 0, `${m.id}: card`);
  }
  for (const m of cargo.missions) for (const r of m.requires) assert.ok(ids.has(r), `${m.id} requires ${r}`);
  const ms = create();
  for (let guard = 0; guard < 80 && ms.mission() && !ms.done[ms.mission().id]; guard++) complete(ms, { kit: FULL_KIT });
  assert.equal(Object.keys(ms.done).length, cargo.missions.length, 'all missions can be completed in turn');
});

test('a full delivery: load at A, carry, unload at B, get the coins, another mission follows', () => {
  const ms = create();
  const m = ms.mission();
  assert.equal(m.id, 'mail-dunes');
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.target(), m.from);
  assert.equal(ms.payload(), 0);
  // flying over the circle does nothing
  assert.deepEqual(run(ms, parkedAt(m.from, { settled: false, speed: 40 }), 2), []);
  // taxiing through it does nothing either
  assert.deepEqual(run(ms, parkedAt(m.from, { speed: 6 }), 2), []);
  // stopping inside starts the loading, which takes its time
  assert.deepEqual(run(ms, parkedAt(m.from), ms.config.loadSeconds - 1), ['loadingStarted']);
  assert.ok(ms.progress > 0.7 && ms.progress < 1);
  assert.deepEqual(run(ms, parkedAt(m.from), 1.5), ['pickedUp']);
  assert.equal(ms.phase, 'carrying');
  assert.equal(ms.payload(), m.cargoMass);
  assert.equal(ms.target(), m.to);
  assert.deepEqual(run(ms, flying(m.to), 5), []);
  const before = ms.coins;
  assert.deepEqual(run(ms, parkedAt(m.to), ms.config.unloadSeconds + 1), ['unloadingStarted', 'delivered']);
  assert.equal(ms.coins, before + m.reward);
  assert.equal(ms.done[m.id], 1);
  assert.equal(ms.payload(), 0);
  assert.notEqual(ms.mission().id, m.id, 'another mission is tracked now');
  assert.equal(ms.phase, 'toPickup');
});

test('driving away during the loading stops it; coming back starts it again from zero', () => {
  const ms = create();
  const m = ms.mission();
  run(ms, parkedAt(m.from), 4);
  assert.equal(ms.phase, 'loading');
  assert.deepEqual(run(ms, parkedAt(m.from, { speed: 5 }), 0.2), ['loadingStopped']);
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.progress, 0);
  // the same for the unloading: the cargo stays on board
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  run(ms, parkedAt(m.to), 3);
  assert.equal(ms.phase, 'unloading');
  const away = { ...parkedAt(m.to), north: m.to.north + ms.config.radius + 5 };
  assert.deepEqual(run(ms, away, 0.2), ['unloadingStopped']);
  assert.equal(ms.phase, 'carrying');
  assert.equal(ms.payload(), m.cargoMass);
});

test('a crash with cargo on board loses the cargo, not the coins already earned', () => {
  const ms = create();
  complete(ms);
  const coins = ms.coins;
  assert.ok(ms.select('fish-home'));
  const m = ms.mission();
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  assert.equal(ms.phase, 'carrying');
  const events = ms.update(flying(m.to, { crashed: true }), 0.1).map((e) => ({ ...e }));
  assert.equal(events[0].type, 'failed');
  assert.equal(events[0].cargoLost, true);
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.payload(), 0);
  assert.equal(ms.coins, coins);
  assert.equal(ms.mission().id, m.id, 'the same mission can be tried again');
  // the wreck lying in the pick-up circle does not load anything
  assert.deepEqual(run(ms, parkedAt(m.from, { crashed: true }), 3), []);
});

test('a land point needs wheels on the ground, a water point needs floats on the water', () => {
  const ms = create();
  assert.ok(ms.select('fish-home'));
  const m = ms.mission();
  assert.equal(m.from.water, true);
  assert.deepEqual(run(ms, parkedAt(m.from, { onWater: false }), 2), []);
  assert.deepEqual(run(ms, parkedAt(m.from), 1), ['loadingStarted']);
  run(ms, parkedAt(m.from), ms.config.loadSeconds);
  assert.equal(ms.phase, 'carrying');
  // "parked" on the water inside a circle that lies on a runway cannot happen, and must not count
  assert.deepEqual(run(ms, parkedAt(m.to, { onWater: true }), 2), []);
});

test('missions unlock through their requirements and follow what the craft can do', () => {
  const ms = create();
  const open = () =>
    ms
      .list()
      .filter((x) => x.status === 'open' || x.status === 'active')
      .map((x) => x.id);
  assert.deepEqual(open(), ['mail-dunes', 'rings-home', 'fish-home']);
  assert.equal(ms.select('medicine-frost'), false, 'locked missions cannot be chosen');
  // a pad on a hill needs a craft that lands without a runway
  assert.equal(ms.list().find((x) => x.id === 'heli-forester').missing, 'vtol');
  complete(ms);
  assert.ok(open().includes('medicine-frost'));
  // a wheeled aircraft: water missions disappear, and the tracked one is replaced
  ms.select('fish-home');
  ms.update(flying(ms.mission().from, { kit: { ...AMPHIBIAN, floats: false } }), 0.1);
  assert.notEqual(ms.mission().id, 'fish-home');
  assert.ok(!ms.needsFloats(ms.mission()));
  assert.equal(ms.list().find((x) => x.id === 'fish-home').status, 'unavailable');
  // a helicopter gets the pad missions
  ms.update(flying(ms.mission().from, { kit: FULL_KIT }), 0.1);
  assert.equal(ms.list().find((x) => x.id === 'heli-forester').missing, '');
});

test('a completed mission can be flown again for a smaller reward', () => {
  const ms = create();
  const first = complete(ms);
  assert.equal(first.repeat, false);
  assert.ok(ms.select('mail-dunes'));
  assert.equal(ms.reward(ms.mission()), Math.round(first.reward * ms.config.repeatRewardFactor));
  const second = complete(ms);
  assert.equal(second.repeat, true);
  assert.equal(ms.coins, first.reward + second.reward);
  assert.equal(ms.done['mail-dunes'], 2);
});

test('choosing another mission in the journal drops the cargo on board', () => {
  const ms = create();
  const m = ms.mission();
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  assert.equal(ms.payload(), m.cargoMass);
  assert.ok(ms.select('fish-home'));
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.payload(), 0);
  // a manual choice is kept until that mission is delivered
  run(ms, flying(m.from), 1);
  assert.equal(ms.mission().id, 'fish-home');
});

// ---------- ring courses ----------

test('ring course: the clock starts at the first gate, gates count only in order, the time decides the medal', () => {
  const ms = create();
  assert.ok(ms.select('rings-home'));
  const m = ms.mission();
  const gates = m.gates;
  assert.equal(ms.target(), gates[0]);
  // a later gate first: nothing
  assert.deepEqual(run(ms, throughGate(gates[2]), 0.1), []);
  assert.equal(ms.phase, 'toPickup');
  // passing wide of the first gate: nothing
  assert.deepEqual(run(ms, throughGate(gates[0], { east: gates[0].east + 200 }), 0.1), []);
  assert.deepEqual(run(ms, throughGate(gates[0]), 0.1), ['courseStarted', 'gate']);
  assert.equal(ms.phase, 'course');
  assert.equal(ms.target(), gates[1]);
  // the same gate again does not count twice; a gate out of order does not count
  assert.deepEqual(run(ms, throughGate(gates[0]), 0.1), []);
  assert.deepEqual(run(ms, throughGate(gates[3]), 0.1), []);
  // fly the rest so that the total time is a little under the gold time
  const perGate = (m.medals.gold - 5) / (gates.length - 1);
  let event = null;
  for (let i = 1; i < gates.length; i++) {
    run(ms, flying(gates[i]), perGate - 0.1);
    for (const e of ms.update(throughGate(gates[i]), 0.1)) if (e.type === 'delivered') event = { ...e };
  }
  assert.ok(event, 'finished');
  assert.equal(event.medal, 'gold');
  assert.ok(Math.abs(event.time - (m.medals.gold - 5)) < 2, `time ${event.time.toFixed(1)} s`);
  assert.equal(event.reward, m.reward);
  assert.equal(ms.coins, m.reward);
  assert.deepEqual(event.card, m.card, 'gold earns the card');
  assert.equal(ms.records[m.id].medal, 'gold');
});

test('ring course: a slow run earns a lower medal and less, a hopeless one is stopped, a crash ends it', () => {
  const ms = create();
  ms.select('rings-home');
  const m = ms.mission();
  const slow = complete(ms, { secondsPerGate: (m.medals.silver + 20) / (m.gates.length - 1) });
  assert.equal(slow.medal, 'bronze');
  assert.ok(slow.reward < m.reward * 0.5);
  assert.equal(slow.card, null, 'no card below gold');
  // a second, faster run improves the record
  ms.select('rings-home');
  const fast = complete(ms, { secondsPerGate: 5 });
  assert.equal(fast.medal, 'gold');
  assert.equal(fast.improved, true);
  assert.equal(fast.repeat, true);
  // far too slow: the run is cancelled
  ms.select('rings-home');
  run(ms, throughGate(m.gates[0]), 0.1);
  const types = run(ms, flying(m.gates[1]), m.medals.bronze * 2.5 + 2);
  assert.deepEqual(types, ['failed']);
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.gate, 0);
  // a crash on the course
  run(ms, throughGate(m.gates[0]), 0.1);
  assert.equal(ms.update(flying(m.gates[1], { crashed: true }), 0.1)[0].type, 'failed');
  assert.equal(ms.phase, 'toPickup');
});

// ---------- drops ----------

test('firefighting: water is scooped by skimming the sea, a fire takes several hits, a miss costs the load', () => {
  const ms = create();
  complete(ms); // mail-dunes
  ms.select('fish-home');
  complete(ms);
  assert.ok(ms.select('fire-home'));
  const m = ms.mission();
  assert.equal(ms.target(), null, 'the water can be taken anywhere');
  // sitting still on the water takes nothing; skimming does
  assert.deepEqual(run(ms, skimming({ speed: 2 }), 3), []);
  assert.deepEqual(run(ms, skimming(), m.scoop.seconds + 0.5), ['loadingStarted', 'pickedUp']);
  assert.equal(ms.payload(), m.cargoMass);
  assert.equal(ms.target(), m.to);
  // nothing to release before that, and releasing far away misses
  const miss = ms.release(above(m.to, 60, { north: m.to.north + 400 }));
  assert.equal(miss.hit, false);
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.payload(), 0);
  assert.equal(ms.release(above(m.to)), null, 'nothing on board');
  // too high does not count either
  run(ms, skimming(), m.scoop.seconds + 0.5);
  const high = ms.release(above(m.to, ms.config.dropHeight + 100));
  assert.equal(high.hit, false);
  assert.equal(high.tooHigh, true);
  // a moving aircraft must release early: the load keeps flying forward
  run(ms, skimming(), m.scoop.seconds + 0.5);
  const lead = ms.release(above(m.to, 80, { north: m.to.north - 140, vn: 40, speed: 40 }));
  assert.equal(lead.hit, true, `impact ${lead.miss.toFixed(0)} m from the fire`);
  assert.equal(lead.left, m.drops - 1);
  assert.equal(lead.done, null);
  // the last load
  let last = null;
  for (let i = 1; i < m.drops; i++) {
    run(ms, skimming(), m.scoop.seconds + 0.5);
    last = ms.release(above(m.to));
  }
  assert.ok(last.done, 'the fire is out');
  assert.equal(last.done.reward, m.reward);
  assert.equal(ms.done[m.id], 1);
});

test('air drop: the parcel is loaded in a circle and released over a place where nobody can land', () => {
  const ms = create();
  complete(ms);
  assert.ok(ms.select('airdrop-stacks'));
  const m = ms.mission();
  assert.equal(ms.missing(m), '', 'no helicopter needed although the target is a pad on a rock');
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  assert.equal(ms.phase, 'carrying');
  // landing in the "delivery" place is not how this mission ends
  assert.deepEqual(run(ms, parkedAt(m.to), 3), []);
  const e = ms.release(above(m.to));
  assert.ok(e.done);
});

test('the mission state survives saving and loading', () => {
  const ms = create();
  complete(ms);
  ms.select('rings-home');
  complete(ms, { secondsPerGate: 5 });
  ms.select('fish-home');
  const m = ms.mission();
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  const saved = JSON.parse(JSON.stringify(ms.serialize()));
  const copy = create();
  copy.restore(saved);
  assert.deepEqual(copy.serialize(), ms.serialize());
  assert.equal(copy.payload(), m.cargoMass);
  assert.equal(copy.records['rings-home'].medal, 'gold');
  // a mission that no longer exists in the file is forgotten without breaking the rest
  const odd = create();
  odd.restore({ ...saved, tracked: 'no-such-mission', done: { ...saved.done, 'no-such-mission': 3 } });
  assert.ok(odd.mission());
  assert.equal(odd.done['no-such-mission'], undefined);
  assert.equal(odd.coins, ms.coins);
});

// ---------- saved games with the real simulation ----------

test('a saved game continues exactly as the original flight, cargo and coins included', () => {
  const vagabond = readJson('data/aircraft/vagabond.json');
  const setup = () => {
    const sim = createSim({ aircraft: vagabond });
    return { sim, assists: new Assists(sim), missions: create() };
  };
  const a = setup();
  a.assists.setSettings({ autoTrim: 1, pitchDamper: 0.6, wingLeveler: 0.5, alphaLimiter: 1 });
  complete(a.missions);
  a.missions.select('fish-home');
  const m = a.missions.mission();
  run(a.missions, parkedAt(m.from), a.missions.config.loadSeconds + 1);
  a.sim.payload = a.missions.payload();
  trimSim(a.sim, { altitude: 400, cas: 110 * KT });
  const pilot = (t) => ({
    pitch: 0.2 * Math.sin(t),
    roll: 0.3 * Math.sin(0.7 * t),
    yaw: 0,
    throttle: 0.6,
    flaps: 0,
    brakeLeft: 0,
    brakeRight: 0,
    parkingBrake: 0,
    trim: 0,
  });
  const fly = (g, from, seconds) => {
    for (let i = 0; i < seconds / DT; i++) {
      g.sim.setControls(g.assists.apply(pilot(from + i * DT), DT));
      g.sim.step();
    }
  };
  fly(a, 0, 6);
  const save = JSON.parse(
    JSON.stringify(
      makeSave({ ...a, aircraftId: 'vagabond', realism: 35, levers: { throttle: 0.6, flaps: 0, parkingBrake: 0, trim: 0 }, savedAt: 123 }),
    ),
  );
  assert.equal(save.version, SAVE_VERSION);
  assert.equal(saveProblem(save, ['vagabond', 'trainer']), '');
  assert.ok(describeSave(save, a.missions).includes(m.title));
  fly(a, 6, 8);

  const b = setup();
  b.assists.setSettings({ autoTrim: 1, pitchDamper: 0.6, wingLeveler: 0.5, alphaLimiter: 1 });
  applySave(save, b);
  assert.equal(b.sim.payload, m.cargoMass);
  assert.equal(b.missions.coins, a.missions.coins);
  fly(b, 6, 8);
  assert.deepEqual(b.sim.serialize(), a.sim.serialize(), 'the continued flight is identical');

  assert.notEqual(saveProblem({ ...save, version: 0 }, ['vagabond']), '');
  assert.notEqual(saveProblem({ ...save, aircraftId: 'zeppelin' }, ['vagabond']), '');
  assert.notEqual(saveProblem(null), '');
});

test('cargo is real weight: the loaded aircraft climbs slower', () => {
  const vagabond = readJson('data/aircraft/vagabond.json');
  const climb = (payload) => {
    const sim = createSim({ aircraft: vagabond });
    sim.payload = payload;
    trimSim(sim, { altitude: 300, cas: 70 * KT, throttle: 1 });
    return -sim.getState().velocityWorld[2];
  };
  const empty = climb(0);
  const loaded = climb(110);
  assert.ok(loaded < empty * 0.95, `climb ${empty.toFixed(1)} m/s empty, ${loaded.toFixed(1)} m/s with 110 kg`);
  assert.ok(loaded > empty * 0.6, 'but it still flies well');
});

test('development lever: with "unlockAll" no mission waits for another one', () => {
  const ms = create();
  ms.setKit(FULL_KIT);
  const locked = ms.list().filter((m) => m.status === 'locked').length;
  assert.ok(locked > 5, `most missions are locked at the start (${locked})`);
  ms.config.unlockAll = true;
  assert.equal(ms.list().filter((m) => m.status === 'locked').length, 0);
  const last = cargo.missions[cargo.missions.length - 1];
  assert.equal(ms.select(last.id), true, 'any mission can be taken');
  ms.config.unlockAll = false;
});
