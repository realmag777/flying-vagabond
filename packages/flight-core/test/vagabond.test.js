import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, loadData, readJson } from '../../../tools/testpilot/load.mjs';
import { measureStall, measureCruise, measureClimb, measureRoll } from '../../../tools/testpilot/validation.mjs';
import { takeoff, landing, lineUp } from '../../../tools/testpilot/maneuvers.mjs';
import { Assists, settingsForRealism, trimSim, DT, KT, FPM } from '../src/index.js';

// The Vagabond is the light, fast game aircraft: not a model of a real one. These tests pin down
// what the owner asked for: about three times the top speed of the Trainer, easy take-off and
// landing, quick handling, and no way to break it with a careless pull at high speed.
const vagabond = readJson('data/aircraft/vagabond.json');
const data = loadData();
const DEG = Math.PI / 180;

test('Vagabond: top speed is about three times the Trainer', () => {
  const trainerTop = measureCruise(createSim(), 30, 2) / KT;
  const top = measureCruise(createSim({ aircraft: vagabond }), 30, 2, 260) / KT;
  const ratio = top / trainerTop;
  assert.ok(ratio > 2.8 && ratio < 3.3, `Trainer ${trainerTop.toFixed(0)} kt, Vagabond ${top.toFixed(0)} kt, ratio ${ratio.toFixed(2)}`);
});

test('Vagabond: low stall speeds, short take-off and landing, strong climb', () => {
  const sim = createSim({ aircraft: vagabond });
  const clean = measureStall(sim, 0) / KT;
  const flaps = measureStall(sim, 3) / KT;
  assert.ok(clean < 46, `clean stall ${clean.toFixed(1)} kt`);
  assert.ok(flaps < 38, `full-flap stall ${flaps.toFixed(1)} kt`);
  const to = takeoff(sim, { flaps: 1, liftoffCas: 45 * KT, climbCas: 55 * KT });
  assert.equal(to.crashed, false);
  assert.ok(to.groundRoll < 90, `take-off roll ${to.groundRoll.toFixed(0)} m`);
  const ld = landing(sim, { approachCas: 50 * KT });
  assert.equal(ld.crashed, false);
  assert.ok(ld.groundRoll < 170, `landing roll ${ld.groundRoll.toFixed(0)} m`);
  assert.ok(ld.touchdownSink < 1.5);
  const climb = measureClimb(sim).best.roc / FPM;
  assert.ok(climb > 3000, `best climb ${climb.toFixed(0)} ft/min`);
});

test('Vagabond: quick in roll at any speed', () => {
  const sim = createSim({ aircraft: vagabond });
  for (const kt of [100, 300]) {
    const rate = measureRoll(sim, kt).peakRate / DEG;
    assert.ok(rate > 70 && rate < 160, `roll rate at ${kt} kt: ${rate.toFixed(0)} deg/s`);
  }
});

test('Vagabond: a full pull or push at any speed stays inside the load limits', () => {
  const sim = createSim({ aircraft: vagabond });
  for (const kt of [60, 100, 200, 350]) {
    for (const stick of [1, -1]) {
      sim.reset();
      assert.ok(trimSim(sim, { altitude: 1500, cas: kt * KT }).converged, `trim at ${kt} kt`);
      let worst = 1;
      for (let i = 0; i < 3 / DT; i++) {
        sim.setControls({ pitch: stick });
        sim.step();
        const g = sim.getState().loadFactor;
        if (Math.abs(g - 1) > Math.abs(worst - 1)) worst = g;
      }
      assert.equal(sim.getState().crashed, false, `full ${stick > 0 ? 'pull' : 'push'} at ${kt} kt: ${sim.getState().crashReason}`);
      assert.ok(worst < 6.5 && worst > -3.5, `load factor ${worst.toFixed(1)} at ${kt} kt`);
    }
  }
});

test('Vagabond: stable hands-off cruise and the throttle works as an air brake', () => {
  const sim = createSim({ aircraft: vagabond });
  trimSim(sim, { altitude: 1000, cas: 200 * KT });
  const stick = sim.cPitch;
  sim.setControls({ pitch: stick });
  sim.advance(30);
  let s = sim.getState();
  assert.equal(s.crashed, false);
  assert.ok(
    Math.abs(s.roll) < 0.15 && Math.abs(s.ias - 200 * KT) < 8 * KT,
    `after 30 s hands-off: bank ${(s.roll / DEG).toFixed(1)} deg, ${(s.ias / KT).toFixed(0)} kt`,
  );
  // close the throttle and hold the height: the speed must come down quickly
  sim.setControls({ throttle: 0 });
  const before = s.ias;
  sim.advance(10);
  s = sim.getState();
  assert.ok(before - s.ias > 20 * KT, `speed lost in 10 s with the throttle closed: ${((before - s.ias) / KT).toFixed(0)} kt`);
});

test('Vagabond on the easy preset: "full throttle and hold the pull key" gives a clean take-off and climb', () => {
  const settings = settingsForRealism(data.presets, 35);
  const sim = createSim({ aircraft: vagabond, config: { ...settings.sim, turbulence: 0 } });
  const assists = new Assists(sim, data.airfield.runway);
  assists.setSettings(settings.assists);
  lineUp(sim);
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 1, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0 };
  let warning = 0;
  let airborne = 0;
  let liftOff = -1;
  let maxCross = 0;
  for (let i = 0; i < 60 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    if (s.wheelsOnGround === 0 && liftOff < 0) liftOff = s.time;
    if (s.wheelsOnGround > 0) maxCross = Math.max(maxCross, Math.abs(s.position.north));
    // the beginner holds "pull" for 8 seconds after lift-off, then lets go of everything
    input.pitch = s.ias > vagabond.speeds.rotate && (liftOff < 0 || s.time - liftOff < 8) ? 0.8 : 0;
    sim.setControls(assists.apply(input, DT));
    sim.step();
    if (s.wheelsOnGround === 0) {
      airborne += DT;
      if (s.stallWarning) warning += DT;
    }
  }
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(liftOff > 0 && liftOff < 12, `lift-off after ${liftOff.toFixed(1)} s`);
  assert.ok(maxCross < 4, `left the centre line by ${maxCross.toFixed(1)} m`);
  assert.ok(warning / airborne < 0.03, `stall warning ${((warning / airborne) * 100).toFixed(1)}% of the time`);
  assert.ok(s.agl > 300, `height after a minute: ${s.agl.toFixed(0)} m`);
  assert.ok(Math.abs(s.roll) < 10 * DEG);
});

// ---------- amphibious floats: the same aircraft works from runways and from water ----------
const SEA_NORTH = 7000; // far outside the flat test island: open water

function onWater(heading = 0) {
  const sim = createSim({ aircraft: vagabond });
  sim.reset();
  sim.setState({ north: SEA_NORTH, east: 0, altitude: 1.9, heading, pitch: 0.02, roll: 0, u: 0, v: 0, w: 0, rpm: 800 });
  sim.setControls({ throttle: 0, parkingBrake: 1 });
  sim.advance(8);
  return sim;
}

test('Vagabond floats: rests level on the water and the "anchor" holds it', () => {
  const sim = onWater();
  const before = { ...sim.getState().position };
  sim.advance(30);
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.equal(s.floatsInWater, 8, 'all float sections are in the water');
  assert.equal(s.wheelsOnGround, 0);
  assert.equal(s.onWater, true);
  assert.ok(
    Math.abs(s.roll) < 1 * DEG && Math.abs(s.pitch) < 4 * DEG,
    `attitude: roll ${(s.roll / DEG).toFixed(1)}, pitch ${(s.pitch / DEG).toFixed(1)} deg`,
  );
  assert.ok(Math.hypot(s.position.north - before.north, s.position.east - before.east) < 1, 'does not drift with the parking brake set');
  // the buoyancy carries exactly the weight
  let lift = 0;
  for (const load of s.gearLoad) lift += load;
  assert.ok(Math.abs(lift - sim.ac.mass * 9.80665) / (sim.ac.mass * 9.80665) < 0.05, `buoyancy ${lift.toFixed(0)} N`);
});

test('Vagabond floats: take-off from the water', () => {
  const sim = onWater();
  sim.setControls({ parkingBrake: 0, flaps: 1 });
  const start = sim.getState().position.north;
  let liftOff = -1;
  let distance = 0;
  const t0 = sim.getState().time;
  for (let i = 0; i < 60 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    // wings level, straight ahead, a little back pressure, then rotate
    const pitch = s.ias > 40 * KT ? Math.max(-1, Math.min(1, 4 * (9 * DEG - s.pitch) - 0.9 * s.angularVelocity[1])) : 0.3;
    sim.setControls({ throttle: 1, pitch, roll: -2 * s.roll - 0.4 * s.angularVelocity[0], yaw: -2.5 * s.heading - 0.8 * s.angularVelocity[2] });
    sim.step();
    if (liftOff < 0 && s.floatsInWater === 0 && s.agl > 2.6) {
      liftOff = s.time - t0;
      distance = s.position.north - start;
    }
    if (liftOff > 0 && s.time - t0 > liftOff + 5) break;
  }
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(liftOff > 0 && liftOff < 20, `lift-off after ${liftOff.toFixed(1)} s`);
  assert.ok(distance < 350, `water run ${distance.toFixed(0)} m`);
  assert.ok(s.agl > 15, 'climbs away');
});

test('Vagabond floats: landing on the water and stopping', () => {
  const sim = createSim({ aircraft: vagabond });
  trimSim(sim, { altitude: 25, cas: 52 * KT, flaps: 3, throttle: 0, north: SEA_NORTH, east: 0, heading: 0 });
  const stick = sim.cPitch;
  let touchSink = NaN;
  let touchNorth = 0;
  let pitchRef = sim.getState().pitch;
  let integral = stick;
  for (let i = 0; i < 90 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    const height = s.agl - 1.6;
    if (Number.isNaN(touchSink)) {
      // a simple flare: below 8 m raise the nose progressively
      if (height < 8) pitchRef = Math.min(8 * DEG, pitchRef + (-(0.15 + height * 0.5) - s.verticalSpeed) * 0.06 * DT);
      const err = pitchRef - s.pitch;
      integral = Math.max(-1, Math.min(1, integral + err * 1.2 * DT));
      sim.setControls({
        throttle: 0,
        flaps: 3,
        pitch: 4 * err - 0.9 * s.angularVelocity[1] + integral - stick * 0,
        roll: -2 * s.roll - 0.4 * s.angularVelocity[0],
      });
      if (s.floatsInWater >= 2) {
        touchSink = -s.verticalSpeed;
        touchNorth = s.position.north;
      }
    } else {
      sim.setControls({ throttle: 0, pitch: 0.5, roll: 0 });
      if (s.groundSpeed < 1) break;
    }
    sim.step();
  }
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(touchSink < 2.5, `touchdown sink ${touchSink.toFixed(2)} m/s`);
  assert.ok(s.groundSpeed < 1.5, 'comes to rest');
  assert.ok(s.position.north - touchNorth < 300, `stops within ${(s.position.north - touchNorth).toFixed(0)} m`);
});

test('Vagabond floats: the water rudder steers at taxi speed', () => {
  const sim = onWater();
  sim.setControls({ parkingBrake: 0, throttle: 0.25, yaw: 1 });
  sim.advance(15);
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.heading > 20 * DEG, `turned ${(s.heading / DEG).toFixed(0)} deg to the right in 15 s`);
});

test('Vagabond floats: hitting the water hard or with a wing tip is still a crash', () => {
  const dive = createSim({ aircraft: vagabond });
  trimSim(dive, { altitude: 40, cas: 90 * KT, north: SEA_NORTH, east: 0, heading: 0, gamma: -0.2 });
  for (let i = 0; i < 20 / DT && !dive.getState().crashed; i++) dive.step();
  assert.equal(dive.getState().crashed, true, 'a steep fast arrival crashes');
  const bank = createSim({ aircraft: vagabond });
  trimSim(bank, { altitude: 8, cas: 70 * KT, north: SEA_NORTH, east: 0, heading: 0 });
  bank.setControls({ roll: 1 });
  for (let i = 0; i < 20 / DT && !bank.getState().crashed; i++) bank.step();
  assert.equal(bank.getState().crashed, true, 'a wing tip in the water crashes');
});

test('the wheeled Trainer still cannot land on water', () => {
  const sim = createSim();
  trimSim(sim, { altitude: 20, cas: 60 * KT, throttle: 0, flaps: 3, north: SEA_NORTH, east: 0, heading: 0 });
  for (let i = 0; i < 60 / DT && !sim.getState().crashed; i++) sim.step();
  assert.equal(sim.getState().crashReason, 'water');
});
