import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson, createSim } from '../../../tools/testpilot/load.mjs';
import { ArchipelagoWorld } from '../../client/src/world/archipelago-world.js';
import { Assists, trimSim, DT, KT } from '../../flight-core/src/index.js';
import { MissionSystem, resolvePoint, makeSave, applySave, saveProblem, describeSave, SAVE_VERSION } from '../src/index.js';

const worldDef = readJson('data/worlds/archipelago.json');
const cargo = readJson('data/missions/cargo.json');
const airfields = new ArchipelagoWorld(worldDef).airfields;
const create = () => new MissionSystem(cargo, airfields);

// The aircraft standing still at a point (on the water if the point is on the water).
const parkedAt = (p, extra = {}) => ({
  north: p.north,
  east: p.east,
  speed: 0,
  onWater: p.water,
  settled: true,
  crashed: false,
  hasFloats: true,
  ...extra,
});
const flying = (p) => ({ north: p.north + 3000, east: p.east, speed: 60, onWater: false, settled: false, crashed: false, hasFloats: true });

// Runs update() for `seconds` and returns the types of all events.
function run(ms, view, seconds) {
  const types = [];
  for (let t = 0; t < seconds; t += 0.1) for (const e of ms.update(view, 0.1)) types.push(e.type);
  return types;
}

// Flies the tracked mission from start to finish; returns the 'delivered' event.
function deliver(ms) {
  const m = ms.mission();
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  assert.equal(ms.phase, 'carrying');
  let delivered = null;
  for (let t = 0; t < ms.config.unloadSeconds + 1; t += 0.1)
    for (const e of ms.update(parkedAt(m.to), 0.1)) if (e.type === 'delivered') delivered = { ...e };
  assert.ok(delivered, 'delivered');
  return delivered;
}

test('the mission file is consistent: unique ids, known airfields, known requirements, positive rewards', () => {
  const ids = new Set();
  for (const m of cargo.missions) {
    assert.ok(!ids.has(m.id), `duplicate id ${m.id}`);
    ids.add(m.id);
    assert.ok(m.title && m.text && m.cargo, `${m.id}: texts`);
    assert.ok(m.reward > 0 && m.cargoMass > 0 && m.cargoMass <= 150, `${m.id}: reward and cargo mass`);
    const from = resolvePoint(m.from, airfields);
    const to = resolvePoint(m.to, airfields);
    assert.ok(Math.hypot(from.north - to.north, from.east - to.east) > 1000, `${m.id}: the two points are apart`);
  }
  for (const m of cargo.missions) for (const r of m.requires) assert.ok(ids.has(r), `${m.id} requires ${r}`);
  // every mission can be reached from the start through the requirements
  const ms = create();
  for (let guard = 0; guard < 50 && ms.mission() && !ms.done[ms.mission().id]; guard++) deliver(ms);
  assert.equal(Object.keys(ms.done).length, cargo.missions.length, 'all missions can be completed in turn');
});

test('a full delivery: load at A, carry, unload at B, get the coins, the next mission opens', () => {
  const ms = create();
  const m = ms.mission();
  assert.equal(m.id, 'mail-dunes');
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.target(), m.from);
  assert.equal(ms.payload(), 0);
  // flying over the circle does nothing
  assert.deepEqual(run(ms, { ...parkedAt(m.from), settled: false, speed: 40 }, 2), []);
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
  deliver(ms);
  const coins = ms.coins;
  const m = ms.mission();
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  assert.equal(ms.phase, 'carrying');
  const events = ms.update({ ...flying(m.to), crashed: true }, 0.1).map((e) => ({ ...e }));
  assert.equal(events[0].type, 'failed');
  assert.equal(events[0].cargoLost, true);
  assert.equal(ms.phase, 'toPickup');
  assert.equal(ms.payload(), 0);
  assert.equal(ms.coins, coins);
  assert.equal(ms.mission().id, m.id, 'the same mission can be tried again');
  // the wreck lying in the pick-up circle does not load anything
  assert.deepEqual(run(ms, { ...parkedAt(m.from), crashed: true }, 3), []);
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

test('missions unlock through their requirements; an aircraft without floats gets no water missions', () => {
  const ms = create();
  const open = () =>
    ms
      .list()
      .filter((x) => x.status === 'open' || x.status === 'active')
      .map((x) => x.id);
  assert.deepEqual(open(), ['mail-dunes', 'fish-home']);
  assert.equal(ms.select('medicine-frost'), false, 'locked missions cannot be chosen');
  deliver(ms);
  assert.ok(open().includes('medicine-frost'));
  // the wheeled Trainer: water missions disappear, and the tracked one is replaced
  ms.select('fish-home');
  ms.update({ ...flying(ms.mission().from), hasFloats: false }, 0.1);
  assert.notEqual(ms.mission().id, 'fish-home');
  assert.ok(!ms.needsFloats(ms.mission()));
  assert.equal(ms.list().find((x) => x.id === 'fish-home').status, 'unavailable');
});

test('a completed mission can be flown again for a smaller reward', () => {
  const ms = create();
  const first = deliver(ms);
  assert.equal(first.repeat, false);
  assert.ok(ms.select('mail-dunes'));
  assert.equal(ms.reward(ms.mission()), Math.round(first.reward * ms.config.repeatRewardFactor));
  const second = deliver(ms);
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

test('the mission state survives saving and loading', () => {
  const ms = create();
  deliver(ms);
  const m = ms.mission();
  run(ms, parkedAt(m.from), ms.config.loadSeconds + 1);
  const saved = JSON.parse(JSON.stringify(ms.serialize()));
  const copy = create();
  copy.restore(saved);
  assert.deepEqual(copy.serialize(), ms.serialize());
  assert.equal(copy.payload(), m.cargoMass);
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
  deliver(a.missions);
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
  const sa = a.sim.serialize();
  const sb = b.sim.serialize();
  assert.deepEqual(sb, sa, 'the continued flight is identical');

  assert.notEqual(saveProblem({ ...save, version: 0 }, ['vagabond']), '');
  assert.notEqual(saveProblem({ ...save, aircraftId: 'zeppelin' }, ['vagabond']), '');
  assert.notEqual(saveProblem(null), '');
});

test('cargo is real weight: the loaded aircraft needs a longer take-off run and climbs slower', () => {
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
