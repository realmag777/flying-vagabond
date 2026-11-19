import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, loadData, readJson } from '../../../tools/testpilot/load.mjs';
import { measureStall, measureCruise, measureClimb, measureRoll } from '../../../tools/testpilot/validation.mjs';
import { takeoff, landing } from '../../../tools/testpilot/maneuvers.mjs';
import { flyBeginnerLanding, BEHAVIOURS } from '../../../tools/testpilot/beginner-landing.mjs';
import { trimSim, DT, KT, FPM } from '../src/index.js';

// The aircraft of the shop besides the Vagabond and the Trainer. Game aircraft: the tests pin down
// what each one is meant to be, with the same measuring tools as for the other two.
const data = loadData();
const DEG = Math.PI / 180;
const mule = readJson('data/aircraft/mule.json');
const swift = readJson('data/aircraft/swift.json');
const falcon = readJson('data/aircraft/falcon.json');
const vagabond = readJson('data/aircraft/vagabond.json');
// a flat island large enough for a jet to land and roll out on
const bigField = { ...data.airfield, islandRadius: 60000 };

const top = (json) => measureCruise(createSim({ aircraft: json }), 30, 2, json.limits.vne * 1.4) / KT;
const fullPull = (json, kt) => {
  const sim = createSim({ aircraft: json });
  assert.ok(trimSim(sim, { altitude: 1500, cas: kt * KT }).converged, `${json.id}: trim at ${kt} kt`);
  let worst = 1;
  for (let i = 0; i < 3 / DT; i++) {
    sim.setControls({ pitch: 1 });
    sim.step();
    worst = Math.max(worst, sim.getState().loadFactor);
  }
  assert.equal(sim.getState().crashed, false, `${json.id}: full pull at ${kt} kt: ${sim.getState().crashReason}`);
  return worst;
};
const beginners = (json, realism, behaviours, flapsList = [0, 3]) => {
  const crashes = [];
  for (const flaps of flapsList)
    for (const behaviour of behaviours) {
      const sim = createSim({ aircraft: json, airfield: bigField });
      const r = flyBeginnerLanding({
        sim,
        presets: data.presets,
        realism,
        behaviour,
        flaps,
        start: { altitude: 190, north: -2800, cas: json.speeds.approach * 1.5 },
      });
      if (r.crashed) crashes.push(`flaps ${flaps}, "${behaviour}": ${r.reason}`);
    }
  return crashes;
};

test('Mule: slow and strong - short take-off and landing, three times the cargo of the Vagabond', () => {
  const sim = createSim({ aircraft: mule });
  const stall = measureStall(sim, 3, mule.speeds.approach * 1.35) / KT;
  assert.ok(stall < 45, `full-flap stall ${stall.toFixed(1)} kt`);
  const speed = top(mule);
  assert.ok(speed > 150 && speed < 200, `top speed ${speed.toFixed(0)} kt`);
  const to = takeoff(sim, { flaps: 1, liftoffCas: mule.speeds.rotate * 1.02, climbCas: mule.speeds.climb });
  assert.equal(to.crashed, false);
  assert.ok(to.groundRoll < 200, `take-off roll ${to.groundRoll.toFixed(0)} m`);
  const ld = landing(sim, { approachCas: mule.speeds.approach });
  assert.equal(ld.crashed, false);
  assert.ok(ld.groundRoll < 220, `landing roll ${ld.groundRoll.toFixed(0)} m`);
  assert.ok(measureClimb(sim).best.roc / FPM > 1500);
  assert.ok(mule.game.capacity >= vagabond.game.capacity * 3);
  assert.ok(fullPull(mule, 140) < mule.limits.gPositive);
});

test('Mule with a full hold still gets off a 520 m runway', () => {
  const sim = createSim({ aircraft: mule });
  sim.payload = mule.game.capacity;
  const to = takeoff(sim, { flaps: 1, liftoffCas: mule.speeds.rotate * 1.1, climbCas: mule.speeds.climb });
  assert.equal(to.crashed, false);
  assert.ok(to.groundRoll < 300, `take-off roll with ${mule.game.capacity} kg: ${to.groundRoll.toFixed(0)} m`);
});

test('Swift: light and quick - over 290 kt, rolls more than twice as fast as the Vagabond', () => {
  const speed = top(swift);
  assert.ok(speed > 290 && speed < 350, `top speed ${speed.toFixed(0)} kt`);
  const sim = createSim({ aircraft: swift });
  const rate = measureRoll(sim, 130).peakRate / DEG;
  const vagRate = measureRoll(createSim({ aircraft: vagabond }), 130).peakRate / DEG;
  assert.ok(rate > 180 && rate < 300 && rate > vagRate * 2, `roll ${rate.toFixed(0)} deg/s, Vagabond ${vagRate.toFixed(0)}`);
  const to = takeoff(sim, { flaps: 1, liftoffCas: swift.speeds.rotate * 1.02, climbCas: swift.speeds.climb });
  assert.equal(to.crashed, false);
  assert.ok(to.groundRoll < 110, `take-off roll ${to.groundRoll.toFixed(0)} m`);
  for (const kt of [110, 215]) assert.ok(fullPull(swift, kt) < swift.limits.gPositive, `full pull at ${kt} kt`);
});

test('Falcon: the fighter - about 600 kt, needs a long runway, a full pull stays inside its limits', () => {
  const speed = top(falcon);
  assert.ok(speed > 540 && speed < 640, `top speed ${speed.toFixed(0)} kt`);
  const sim = createSim({ aircraft: falcon, airfield: bigField });
  const stall = measureStall(sim, 0, falcon.speeds.approach * 1.35) / KT;
  assert.ok(stall > 95 && stall < 125, `clean stall ${stall.toFixed(0)} kt`);
  const to = takeoff(sim, { flaps: 1, liftoffCas: falcon.speeds.rotate * 1.02, climbCas: falcon.speeds.climb });
  assert.equal(to.crashed, false);
  assert.ok(to.groundRoll > 250 && to.groundRoll < 600, `take-off roll ${to.groundRoll.toFixed(0)} m`);
  for (const kt of [245, 490]) assert.ok(fullPull(falcon, kt) < falcon.limits.gPositive, `full pull at ${kt} kt`);
  const rate = measureRoll(sim, 300).peakRate / DEG;
  assert.ok(rate > 90 && rate < 180, `roll ${rate.toFixed(0)} deg/s`);
  // the Vagabond is left far behind
  assert.ok(speed > top(vagabond) * 1.4);
});

test('on the easy presets the Mule and the Swift forgive every clumsy approach', () => {
  for (const json of [mule, swift])
    for (const realism of [0, 35]) assert.deepEqual(beginners(json, realism, Object.keys(BEHAVIOURS)), [], `${json.id}, realism ${realism}`);
});

test('the Falcon is demanding, but a released stick still brings it down in one piece on the easy presets', () => {
  for (const realism of [0, 35])
    assert.deepEqual(beginners(falcon, realism, ['hands off', 'pull close to the surface', 'tap the pull key']), [], `realism ${realism}`);
});

test('every aircraft file names what the shop and the missions need', () => {
  for (const json of [vagabond, mule, swift, falcon]) {
    assert.ok(json.game.capacity > 0, `${json.id}: cargo capacity`);
    assert.ok(json.speeds.rotate && json.speeds.climb && json.speeds.approach && json.speeds.cruise, `${json.id}: speeds`);
    assert.ok(json.description && json.name, `${json.id}: texts`);
  }
  for (const json of [mule, swift, falcon]) assert.equal(json.visual.kind, 'plane', `${json.id}: has its own look`);
});
