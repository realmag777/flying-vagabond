import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, readJson } from '../../../tools/testpilot/load.mjs';
import { Assists, DT } from '../src/index.js';
import { kitOf } from '../../game-core/src/index.js';

// The diving boat: a third force model in the same core (a hull in the water).
const nautilus = readJson('data/aircraft/nautilus.json');
const SEA_NORTH = 7000; // the flat test world is water out there, with the sea bed 60 m down

function setup(depth = 0, extra = {}) {
  const sim = createSim({ aircraft: nautilus });
  const assists = new Assists(sim);
  sim.setState({ north: SEA_NORTH, east: 0, altitude: -depth, heading: 0, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 0, ...extra });
  sim.setControls({ throttle: 0 });
  sim.snapControls();
  return { sim, assists };
}
function sail({ sim, assists }, seconds, pilot) {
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

test('the boat floats at the surface with most of its hull under water, upright and still', () => {
  const b = setup(0);
  const s = sail(b, 30, () => ({}));
  assert.equal(s.crashed, false, s.crashReason);
  const depth = -s.position.altitude;
  assert.ok(depth > 0.3 && depth < 1.0, `the centre of the hull is ${depth.toFixed(2)} m under the surface`);
  assert.ok(Math.abs(s.roll) < 0.02 && Math.abs(s.pitch) < 0.03, 'upright');
  assert.ok(s.groundSpeed < 0.05 && Math.abs(s.verticalSpeed) < 0.02, 'at rest');
  assert.equal(s.onWater, true, 'counts as afloat for the missions');
  assert.equal(s.floatsInWater, 8);
});

test('it sails on the surface: full ahead reaches its speed, the helm turns it', () => {
  const b = setup(0);
  let s = sail(b, 30, () => ({ throttle: 1 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.groundSpeed > 10 && s.groundSpeed < 18, `speed ${s.groundSpeed.toFixed(1)} m/s`);
  assert.ok(Math.abs(s.position.east) < 3, 'runs straight');
  const heading = s.heading;
  s = sail(b, 12, () => ({ throttle: 1, roll: 1 }));
  let turned = s.heading - heading;
  while (turned < 0) turned += 2 * Math.PI;
  assert.ok(turned > 0.6 && turned < 4, `turned to starboard by ${((turned * 180) / Math.PI).toFixed(0)} deg in 12 s`);
  assert.ok(Math.abs(s.roll) < 0.35, 'does not capsize in the turn');
});

test('it dives with the nose down, keeps the depth it is left at, and comes back up', () => {
  const b = setup(0);
  let s = sail(b, 6, () => ({ throttle: 1, pitch: -1 }));
  assert.equal(s.crashed, false, s.crashReason);
  const deep = -s.position.altitude;
  assert.ok(deep > 8 && deep < 50, `after 6 s of diving: ${deep.toFixed(1)} m down`);
  assert.ok(s.pitch < -0.3 && s.pitch > -0.8, `dives at ${((-s.pitch * 180) / Math.PI).toFixed(0)} deg, not straight down`);
  assert.equal(s.onWater, false, 'under water it is not "afloat at the surface"');
  // stop and let go: it levels out and hangs there
  s = sail(b, 40, () => ({ throttle: 0 }));
  const held = -s.position.altitude;
  s = sail(b, 30, () => ({ throttle: 0 }));
  assert.ok(Math.abs(-s.position.altitude - held) < 1.5, `depth drift ${(-s.position.altitude - held).toFixed(2)} m in 30 s`);
  assert.ok(Math.abs(s.pitch) < 0.08, 'levels out by itself');
  // back to the surface
  s = sail(b, 60, (st) => ({ throttle: 1, pitch: st.position.altitude < -1.5 ? 1 : 0 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(-s.position.altitude < 2.5, `surfaced: ${(-s.position.altitude).toFixed(1)} m`);
});

test('the sea bed is solid: the boat settles on it gently, and breaks if it is rammed', () => {
  // sinking slowly onto the bed from just above it
  const b = setup(56.5);
  let s = sail(b, 40, () => ({ throttle: 0.04, pitch: -1 }));
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(-s.position.altitude < 60 - nautilus.hull.radius + 0.6, `rests on the bed, not in it: ${(-s.position.altitude).toFixed(1)} m`);
  // a steep dive at full speed into the bed
  const c = setup(20, { pitch: -1.1, u: 9 });
  s = sail(c, 30, () => ({ throttle: 1, pitch: -1 }));
  assert.equal(s.crashed, true, 'ramming the sea bed wrecks the boat');
});

test('out of the water nothing holds it up, and the shop knows what it can do', () => {
  const b = setup(-30);
  const s = sail(b, 2, () => ({ throttle: 1 }));
  assert.ok(s.verticalSpeed < -15, 'falls back into the sea');
  const kit = kitOf(nautilus);
  assert.equal(kit.dive, true);
  assert.equal(kit.floats, true);
  assert.equal(kit.vtol, false);
});

test('the boat is deterministic and can be saved', () => {
  const pilot = (st, t) => ({ throttle: 0.8, pitch: Math.sin(0.3 * t), roll: 0.6 * Math.cos(0.2 * t) });
  const a = setup(5);
  sail(a, 8, pilot);
  const saved = JSON.parse(JSON.stringify(a.sim.serialize()));
  const later = (st, t) => pilot(st, t + 8);
  sail(a, 10, later);
  const b = setup(5);
  b.sim.restore(saved);
  sail(b, 10, later);
  assert.deepEqual(b.sim.serialize(), a.sim.serialize());
});

// The boats that stay on the surface: the same hull model without diving planes.
for (const [file, top] of [
  ['gull', [20, 27]],
  ['barge', [8, 12]],
]) {
  test(`the ${file} sails, turns without capsizing and cannot be pushed under`, () => {
    const json = readJson(`data/aircraft/${file}.json`);
    const sim = createSim({ aircraft: json });
    const assists = new Assists(sim);
    sim.setState({ north: SEA_NORTH, east: 0, altitude: 0, heading: 0, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 0 });
    sim.setControls({ throttle: 0 });
    sim.snapControls();
    const b = { sim, assists };
    let s = sail(b, 60, () => ({ throttle: 1 }));
    assert.equal(s.crashed, false, s.crashReason);
    assert.ok(s.groundSpeed > top[0] && s.groundSpeed < top[1], `top speed ${s.groundSpeed.toFixed(1)} m/s`);
    assert.equal(s.onWater, true);
    // the stick fully forward for half a minute: it does not dive
    s = sail(b, 30, () => ({ throttle: 1, pitch: -1 }));
    assert.ok(-s.position.altitude < json.hull.radius, `stays on the surface: ${(-s.position.altitude).toFixed(2)} m down`);
    const heading = s.heading;
    let worstRoll = 0;
    s = sail(b, 15, (st) => {
      worstRoll = Math.max(worstRoll, Math.abs(st.roll));
      return { throttle: 1, roll: 1 };
    });
    let turned = s.heading - heading;
    while (turned < 0) turned += 2 * Math.PI;
    assert.ok(turned > 0.5, `turned by ${((turned * 180) / Math.PI).toFixed(0)} deg in 15 s`);
    assert.ok(worstRoll < 0.5, `heels ${((worstRoll * 180) / Math.PI).toFixed(0)} deg at most`);
    // stopping
    s = sail(b, 40, () => ({ throttle: 0 }));
    assert.ok(s.groundSpeed < 2, `coasts to ${s.groundSpeed.toFixed(1)} m/s in 40 s`);
    const kit = kitOf(json);
    assert.equal(kit.dive, false);
    assert.equal(kit.floats, true);
    assert.ok(kit.capacity >= 150);
  });
}
