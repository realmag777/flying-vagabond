import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, loadData, readJson } from '../../../tools/testpilot/load.mjs';
import { Assists, settingsForRealism, DT, KT } from '../src/index.js';
import { kitOf, applyUpgrades } from '../../game-core/src/index.js';

// The helicopter: another force model in the same core (a rotor instead of a wing). Game aircraft.
const data = loadData();
const dragonfly = readJson('data/aircraft/dragonfly.json');
const shop = readJson('data/shop.json');
const ELEVATION = data.airfield.elevation || 0;
const SEA_NORTH = 7000; // the flat test world is water out there

// A helicopter standing on the ground (or hovering / afloat) with the assists of a realism value.
function setup({ realism = 35, json = dragonfly, north = 0, height = 0 } = {}) {
  const settings = settingsForRealism(data.presets, realism);
  const sim = createSim({ aircraft: json, config: { ...settings.sim, turbulence: 0 } });
  const assists = new Assists(sim);
  assists.setSettings(settings.assists);
  const ground = north >= SEA_NORTH ? 0 : ELEVATION;
  sim.setState({ north, east: 0, altitude: ground + json.geometry.standHeight + height, heading: 0, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 400 });
  sim.setControls({ throttle: height > 0 ? 0.56 : 0, parkingBrake: 0 });
  sim.snapControls();
  return { sim, assists };
}

// Flies with the pilot inputs returned by pilot(state, time): { pitch, roll, yaw, throttle }.
function fly({ sim, assists }, seconds, pilot) {
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0 };
  for (let i = 0; i < seconds / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    Object.assign(input, { pitch: 0, roll: 0, yaw: 0 }, pilot(s, i * DT));
    sim.setControls(assists.apply(input, DT));
    sim.step();
  }
  return sim.getState();
}
const snapshot = (s) => ({ north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading });

test('bare core: the helicopter rests on its skids, lifts off on the collective and sinks without it', () => {
  const h = setup({ realism: 100 });
  let s = fly(h, 10, () => ({ throttle: 0 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.equal(s.wheelsOnGround, 4);
  assert.ok(Math.hypot(s.position.north, s.position.east) < 0.5, 'does not creep on the ground');
  s = fly(h, 6, (st) => ({ throttle: 1, pitch: -3 * st.pitch - 0.8 * st.angularVelocity[1], roll: -3 * st.roll - 0.6 * st.angularVelocity[0] }));
  assert.ok(s.agl > 20 && s.verticalSpeed > 6, `full collective: ${s.agl.toFixed(0)} m up, climbing ${s.verticalSpeed.toFixed(1)} m/s`);
  s = fly(h, 9, (st) => ({ throttle: 0, pitch: -3 * st.pitch - 0.8 * st.angularVelocity[1], roll: -3 * st.roll - 0.6 * st.angularVelocity[0] }));
  assert.ok(s.verticalSpeed < -7 && s.verticalSpeed > -13, `zero collective: sinking ${(-s.verticalSpeed).toFixed(1)} m/s`);
});

test('easy preset: "up" until it flies, lever to the middle, hands off - it hangs in the air', () => {
  const h = setup();
  let s = fly(h, 6, (st) => ({ throttle: st.agl > 15 ? 0.5 : 1 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.agl > 8, `lifted off: ${s.agl.toFixed(1)} m`);
  s = fly(h, 12, () => ({ throttle: 0.5 }));
  const before = snapshot(s);
  s = fly(h, 20, () => ({ throttle: 0.5 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(Math.abs(s.verticalSpeed) < 0.3, `vertical speed ${s.verticalSpeed.toFixed(2)} m/s`);
  assert.ok(Math.abs(s.position.altitude - before.altitude) < 2, `height kept: ${(s.position.altitude - before.altitude).toFixed(1)} m in 20 s`);
  assert.ok(s.groundSpeed < 1.5, `drift ${s.groundSpeed.toFixed(2)} m/s`);
  assert.ok(Math.abs(s.heading - before.heading) < 0.2, 'the nose stays where it was');
  assert.ok(Math.abs(s.roll) < 0.1 && Math.abs(s.pitch) < 0.1, 'level');
});

test('easy preset: stick forward flies forward, released stick brakes to a hover', () => {
  const h = setup({ height: 60 });
  let s = fly(h, 5, () => ({ throttle: 0.5 }));
  const start = snapshot(s);
  s = fly(h, 18, () => ({ throttle: 0.5, pitch: -1 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.groundSpeed > 35 * KT, `forward speed ${(s.groundSpeed / KT).toFixed(0)} kt`);
  assert.ok(s.position.north > start.north + 200, 'moves where the nose points');
  assert.ok(
    Math.abs(s.position.altitude - start.altitude) < 15,
    `height kept in forward flight: ${(s.position.altitude - start.altitude).toFixed(0)} m`,
  );
  s = fly(h, 25, () => ({ throttle: 0.5 }));
  assert.ok(s.groundSpeed < 2.5, `stops: ${s.groundSpeed.toFixed(1)} m/s after 25 s`);
});

test('top speed is that of a light helicopter, and a turn with the stick does not upset it', () => {
  const h = setup({ height: 150 });
  let s = fly(h, 50, () => ({ throttle: 0.6, pitch: -1 }));
  assert.equal(s.crashed, false, s.crashReason);
  const top = s.groundSpeed / KT;
  assert.ok(top > 115 && top < 165, `top speed ${top.toFixed(0)} kt`);
  const heading = s.heading;
  s = fly(h, 12, () => ({ throttle: 0.5, pitch: -0.6, roll: 0.7 }));
  assert.equal(s.crashed, false, s.crashReason);
  let turned = s.heading - heading;
  while (turned < 0) turned += 2 * Math.PI;
  assert.ok(turned > 0.5 && turned < 5.5, `turned right by ${((turned * 180) / Math.PI).toFixed(0)} deg`);
  assert.ok(Math.abs(s.roll) < 0.7, 'the bank stays moderate');
});

test('easy preset: lever down from a hover lands softly, on the ground and on the water', () => {
  for (const north of [0, SEA_NORTH]) {
    const h = setup({ north, height: 35 });
    fly(h, 4, () => ({ throttle: 0.5 }));
    let worstSink = 0;
    let touched = false;
    const s = fly(h, 40, (st) => {
      const down = st.wheelsOnGround > 0 || st.floatsInWater > 0;
      if (!down && !touched) worstSink = -st.verticalSpeed;
      if (down) touched = true;
      return { throttle: 0.15 };
    });
    const where = north ? 'on the water' : 'on the ground';
    assert.equal(s.crashed, false, `${where}: ${s.crashReason}`);
    assert.ok(touched, `${where}: came down`);
    assert.ok(worstSink < 2, `${where}: touchdown sink ${worstSink.toFixed(1)} m/s`);
    if (north) assert.ok(s.floatsInWater >= 6 && s.onWater, 'rests on its floats');
    else assert.equal(s.wheelsOnGround, 4);
    assert.ok(s.groundSpeed < 1, `${where}: stays put`);
  }
});

test('with a full cargo hold it still lifts off and climbs', () => {
  const h = setup();
  h.sim.payload = dragonfly.game.capacity;
  const s = fly(h, 8, () => ({ throttle: 1 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.agl > 10 && s.verticalSpeed > 2, `with ${dragonfly.game.capacity} kg: ${s.agl.toFixed(0)} m up, ${s.verticalSpeed.toFixed(1)} m/s`);
});

test('the shop sees a craft that needs no runway and floats; an engine upgrade makes it climb faster', () => {
  const kit = kitOf(dragonfly);
  assert.equal(kit.vtol, true);
  assert.equal(kit.floats, true);
  const climb = (json) => {
    const h = setup({ realism: 100, json });
    return fly(h, 6, (st) => ({ throttle: 1, pitch: -3 * st.pitch - 0.8 * st.angularVelocity[1], roll: -3 * st.roll - 0.6 * st.angularVelocity[0] }))
      .verticalSpeed;
  };
  const stock = climb(applyUpgrades(dragonfly, {}, shop));
  const tuned = climb(applyUpgrades(dragonfly, { engine: 3 }, shop));
  assert.ok(tuned > stock * 1.2, `climb ${stock.toFixed(1)} m/s stock, ${tuned.toFixed(1)} m/s tuned`);
});

test('the helicopter with its assists is deterministic and can be saved', () => {
  const pilot = (st, t) => ({
    throttle: 0.5 + 0.3 * Math.sin(0.4 * t),
    pitch: 0.6 * Math.sin(0.7 * t),
    roll: 0.5 * Math.cos(0.5 * t),
    yaw: 0.3 * Math.sin(0.3 * t),
  });
  const a = setup({ height: 80 });
  fly(a, 6, pilot);
  const simSave = JSON.parse(JSON.stringify(a.sim.serialize()));
  const assistSave = JSON.parse(JSON.stringify(a.assists.serialize()));
  const later = (st, t) => pilot(st, t + 6);
  fly(a, 8, later);
  const b = setup({ height: 80 });
  b.sim.restore(simSave);
  b.assists.restore(assistSave);
  fly(b, 8, later);
  assert.deepEqual(b.sim.serialize(), a.sim.serialize());
});

test('the rocket lander keeps its nose where it was: full thrust, a climb and a tilt do not spin it', () => {
  const comet = readJson('data/aircraft/comet.json');
  const h = setup({ json: comet });
  const s = fly(h, 25, (st, t) => ({ throttle: 1, pitch: t > 8 && t < 14 ? -0.6 : 0, roll: t > 14 && t < 20 ? 0.6 : 0 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.position.altitude > 500, `climbed ${s.position.altitude.toFixed(0)} m`);
  assert.ok(Math.abs(s.heading) < 0.2, `heading drift ${((s.heading * 180) / Math.PI).toFixed(1)} deg`);
  assert.ok(Math.abs(s.angularVelocity[2]) < 0.02, 'no yaw rate left');
});

test('a dead engine: the helicopter comes down in autorotation, and a flare just above the ground makes it a landing', () => {
  const level = (st) => ({ pitch: -3 * st.pitch - 0.8 * st.angularVelocity[1], roll: -3 * st.roll - 0.6 * st.angularVelocity[0] });
  const dead = () => {
    const h = setup({ realism: 100, height: 400 });
    h.sim.powerLimit = 0;
    return h;
  };
  // the lever lowered: a steady descent, not a fall, and the air from below keeps the rotor turning
  const h = dead();
  let s = fly(h, 14, (st) => ({ throttle: 0.2, ...level(st) }));
  assert.equal(s.crashed, false);
  const sink = -s.verticalSpeed;
  assert.ok(sink > 5 && sink < 14, `a steady descent: ${sink.toFixed(1)} m/s`);
  assert.equal(h.sim.rotorReserve, 1, 'the rotor is full of energy');
  s = fly(h, 3, (st) => ({ throttle: 0.2, ...level(st) }));
  assert.ok(Math.abs(-s.verticalSpeed - sink) < 0.5, `steady: ${(-s.verticalSpeed).toFixed(1)} m/s three seconds later`);
  // the lever held where it was in the hover: what the rotor had stored is spent high up for nothing
  const careless = dead();
  fly(careless, 14, (st) => ({ throttle: 0.56, ...level(st) }));
  assert.ok(careless.sim.rotorReserve < 0.01, 'nothing is left in the rotor');
  // down to the ground like that: too hard
  s = fly(careless, 120, (st) => ({ throttle: 0.56, ...level(st) }));
  assert.equal(s.crashed, true, 'no flare: it hits the ground');
  assert.equal(s.crashReason, 'hard_landing');
  // the right way: the lever low on the way down, then up just above the ground - as much as it
  // takes to come down at a walking pace
  const pilot = dead();
  s = fly(pilot, 120, (st) => {
    if (st.wheelsOnGround >= 4) return { throttle: 0 };
    const lever = st.agl > 10 ? 0.2 : Math.max(0, Math.min(1, 0.56 + 0.3 * (-st.verticalSpeed - 2)));
    return { throttle: lever, ...level(st) };
  });
  assert.equal(s.crashed, false, s.crashReason);
  assert.equal(s.wheelsOnGround, 4, `on its skids (agl ${s.agl.toFixed(1)} m, ${s.verticalSpeed.toFixed(1)} m/s)`);
  // a working engine is not touched by any of this
  const fine = setup({ realism: 100, height: 60 });
  fly(fine, 6, (st) => ({ throttle: 0.56, ...level(st) }));
  assert.equal(fine.sim.rotorReserve, 1);
  assert.equal(fine.sim.rotorDraw, 0);
});
