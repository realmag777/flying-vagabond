import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim } from '../../../tools/testpilot/load.mjs';
import { lineUp } from '../../../tools/testpilot/maneuvers.mjs';
import { Autopilot } from '../../../tools/testpilot/autopilot.mjs';
import { trimSim, DT, KT, G0 } from '../src/index.js';

test('the aircraft rests on its gear: loads add up to the weight and nothing drifts', () => {
  const sim = createSim();
  lineUp(sim);
  const before = { ...sim.getState().position };
  sim.advance(30);
  const s = sim.getState();
  const total = s.gearLoad[0] + s.gearLoad[1] + s.gearLoad[2];
  const weight = sim.ac.mass * G0;
  assert.ok(Math.abs(total - weight) / weight < 0.02, `gear load ${total.toFixed(0)} N vs weight ${weight.toFixed(0)} N`);
  assert.ok(s.gearLoad[0] > 0.15 * weight && s.gearLoad[0] < 0.3 * weight, 'the nose wheel carries 15-30% of the weight');
  const drift = Math.hypot(s.position.north - before.north, s.position.east - before.east);
  assert.ok(drift < 0.02, `drift on the parking brake in 30 s: ${drift.toFixed(4)} m`);
  assert.equal(s.wheelsOnGround, 3);
  assert.equal(s.crashed, false);
});

test('the parking brake holds the aircraft at full power', () => {
  const sim = createSim();
  lineUp(sim);
  const east = sim.getState().position.east;
  sim.setControls({ throttle: 1, parkingBrake: 1 });
  sim.advance(10);
  const s = sim.getState();
  assert.ok(s.rpm > 2200, 'the engine reaches full static rpm');
  assert.ok(Math.abs(s.position.east - east) < 0.1, 'no creep against the brakes');
});

test('grass slows the aircraft more than asphalt', () => {
  const rollOut = (north) => {
    const sim = createSim();
    lineUp(sim);
    // start rolling at 15 m/s with the engine at idle, either on the runway or on the grass beside it
    sim.setState({ north, u: 15 });
    sim.setControls({ parkingBrake: 0, throttle: 0 });
    const ap = new Autopilot(sim);
    const east0 = sim.getState().position.east;
    for (let i = 0; i < 10 / DT; i++) {
      const s = sim.getState();
      ap.steerOnGround(s, north, 0, Math.PI / 2);
      ap.apply();
      sim.step();
    }
    return sim.getState().position.east - east0;
  };
  const asphalt = rollOut(0);
  const grass = rollOut(40);
  assert.ok(grass < asphalt - 5, `asphalt ${asphalt.toFixed(1)} m, grass ${grass.toFixed(1)} m in 10 s`);
});

test('differential braking and nose-wheel steering turn the aircraft', () => {
  const sim = createSim();
  lineUp(sim);
  sim.setControls({ parkingBrake: 0, throttle: 0.25, yaw: 1 });
  sim.advance(6);
  const right = sim.getState().heading;
  assert.ok(right > Math.PI / 2 + 0.1, 'right pedal turns right');
  assert.equal(sim.getState().crashed, false);
});

test('a hard touchdown is a crash, a gentle one is not', () => {
  const drop = (sink) => {
    const sim = createSim();
    lineUp(sim);
    sim.setState({ altitude: sim.world.airfield.elevation + 2.2, u: 28, w: 0, pitch: 0.06 });
    sim.setControls({ parkingBrake: 0 });
    // give the whole aircraft a sink rate just above the runway
    const s0 = sim.getState();
    sim.setState({ u: 28 * Math.cos(s0.pitch), w: sink });
    sim.advance(2);
    return sim.getState();
  };
  assert.equal(drop(1.0).crashed, false);
  const hard = drop(5.0);
  assert.equal(hard.crashed, true);
  assert.ok(['hard_landing', 'gear_collapse'].includes(hard.crashReason), hard.crashReason);
});

test('touching water with a wheeled aircraft is a ditching event', () => {
  const sim = createSim();
  // far outside the island: open sea
  trimSim(sim, { altitude: 30, cas: 65 * KT, north: 6000, east: 0, throttle: 0, flaps: 3 });
  for (let i = 0; i < 60 / DT && !sim.getState().crashed; i++) sim.step();
  const s = sim.getState();
  assert.equal(s.crashed, true);
  assert.equal(s.crashReason, 'water');
});

test('a wing tip strike in a steep bank near the ground is a crash', () => {
  const sim = createSim();
  trimSim(sim, { altitude: sim.world.airfield.elevation + 4, cas: 70 * KT, north: 0, east: -300, heading: Math.PI / 2 });
  sim.setControls({ roll: 1 });
  for (let i = 0; i < 20 / DT && !sim.getState().crashed; i++) sim.step();
  const s = sim.getState();
  assert.equal(s.crashed, true);
  assert.ok(['structure_strike', 'hard_landing', 'prop_strike', 'gear_collapse'].includes(s.crashReason), s.crashReason);
});

test('a crashed simulation stops advancing', () => {
  const sim = createSim();
  trimSim(sim, { altitude: 20, cas: 65 * KT, north: 6000, east: 0, throttle: 0 });
  for (let i = 0; i < 60 / DT && !sim.getState().crashed; i++) sim.step();
  const t = sim.getState().time;
  sim.advance(1);
  assert.equal(sim.getState().time, t);
});

test('parked in a strong gusty wind from any side the aircraft stays put', () => {
  for (const angle of [0, 45, 90, 135, 180, 270]) {
    const sim = createSim({ config: { turbulence: 1 }, seed: 3 });
    lineUp(sim);
    const a = (angle * Math.PI) / 180;
    sim.setWind(-10 * Math.cos(a), -10 * Math.sin(a));
    const before = { ...sim.getState().position };
    let maxPitchRate = 0;
    for (let i = 0; i < 20 / DT; i++) {
      sim.step();
      maxPitchRate = Math.max(maxPitchRate, Math.abs(sim.getState().angularVelocity[1]));
    }
    const s = sim.getState();
    assert.equal(s.crashed, false, `wind from ${angle} deg: ${s.crashReason}`);
    assert.ok(Math.hypot(s.position.north - before.north, s.position.east - before.east) < 0.1, `drift, wind from ${angle} deg`);
    assert.ok(maxPitchRate < 0.4, `pitch rate ${maxPitchRate.toFixed(2)} rad/s, wind from ${angle} deg`);
  }
});
