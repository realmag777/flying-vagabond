// Scripted manoeuvres flown through the public control API. Used by the validation tests and by
// the pattern flight of the test pilot.

import { DT, KT, FT, trimSim } from '../../packages/flight-core/src/index.js';
import { Autopilot } from './autopilot.mjs';

const GEAR_HEIGHT = 1.27; // height of the centre of gravity above the ground when standing, m

// Puts the aircraft on the runway, lets it settle on its gear and returns the runway geometry.
export function lineUp(sim, { offsetFromStart = 30 } = {}) {
  const rw = sim.world.airfield.runway;
  const course = (rw.headingDeg * Math.PI) / 180;
  const startN = rw.north - Math.cos(course) * (rw.length / 2 - offsetFromStart);
  const startE = rw.east - Math.sin(course) * (rw.length / 2 - offsetFromStart);
  sim.reset();
  sim.setState({
    north: startN,
    east: startE,
    altitude: (sim.world.airfield.elevation || 0) + (sim.ac.json.geometry.standHeight ?? GEAR_HEIGHT) + 0.05,
    heading: course,
    pitch: 0.04,
    roll: 0,
    u: 0,
    v: 0,
    w: 0,
    rpm: 700,
  });
  sim.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, parkingBrake: 1, brakeLeft: 0, brakeRight: 0, trim: 0 });
  sim.snapControls();
  sim.advance(3);
  return { course, startN, startE, north: rw.north, east: rw.east };
}

// Take-off from a standing start. Technique of the POH short-field take-off: flaps 10, full power
// against the brakes, lift off at `liftoffCas`, climb at `climbCas` to 50 ft.
// Returns distances measured from brake release.
export function takeoff(sim, options = {}) {
  const flaps = options.flaps ?? 1;
  const liftoffCas = options.liftoffCas ?? 56 * KT;
  const climbCas = options.climbCas ?? 59.5 * KT;
  const rotatePitch = options.rotatePitch ?? 0.15;
  const log = options.log;
  const line = lineUp(sim);
  const ap = new Autopilot(sim);
  sim.setControls({ flaps, throttle: 1, parkingBrake: 1 });
  sim.advance(4); // flaps travel and engine spool-up against the brakes
  const s0 = sim.getState();
  const n0 = s0.position.north;
  const e0 = s0.position.east;
  const alt0 = s0.position.altitude; // getState() reuses one object, so keep plain numbers
  const result = { staticRpm: s0.rpm, groundRoll: NaN, liftoffCas: NaN, distanceTo50ft: NaN, maxCross: 0, crashed: false };
  sim.setControls({ parkingBrake: 0 });
  let airborne = false;
  let rotating = false;
  for (let i = 0; i < 90 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) {
      result.crashed = true;
      result.crashReason = s.crashReason;
      break;
    }
    const dist = Math.hypot(s.position.north - n0, s.position.east - e0);
    const height = s.position.altitude - alt0;
    if (!airborne) {
      const cross = ap.steerOnGround(s, line.north, line.east, line.course);
      result.maxCross = Math.max(result.maxCross, Math.abs(cross));
      if (!rotating && s.ias >= liftoffCas - 4.5 * KT) rotating = true;
      if (rotating) ap.holdPitch(s, rotatePitch);
      else ap.out.pitch = 0;
      ap.out.throttle = 1;
      if (s.wheelsOnGround === 0 && s.ias > 20) {
        airborne = true;
        result.groundRoll = dist;
        result.liftoffCas = s.ias;
        ap.speedInt = s.pitch;
      }
    } else {
      // keep the rotation attitude until clear of the ground, then fly the climb speed
      ap.holdSpeedWithPitch(s, climbCas, rotatePitch * 0.85, 0.3);
      ap.holdTrack(s, line.north, line.east, line.course, 0.2);
      ap.out.throttle = 1;
      if (height >= 50 * FT) {
        result.distanceTo50ft = dist;
        result.casAt50ft = s.ias;
        break;
      }
    }
    ap.apply();
    sim.step();
    if (log && i % 24 === 0) log(s);
  }
  result.autopilot = ap;
  result.line = line;
  return result;
}

// Landing from 50 ft above the runway threshold: flaps 30, power off, flare, maximum braking.
// Returns the ground roll from touchdown and the total distance from the 50 ft point.
export function landing(sim, options = {}) {
  const approachCas = options.approachCas ?? 62.5 * KT;
  const rw = sim.world.airfield.runway;
  const course = (rw.headingDeg * Math.PI) / 180;
  const elevation = sim.world.airfield.elevation || 0;
  const standHeight = sim.ac.json.geometry.standHeight ?? GEAR_HEIGHT;
  const thrN = rw.north - (Math.cos(course) * rw.length) / 2;
  const thrE = rw.east - (Math.sin(course) * rw.length) / 2;
  sim.reset();
  const trim = trimSim(sim, {
    altitude: elevation + standHeight + 50 * FT,
    cas: approachCas,
    flaps: 3,
    throttle: 0,
    heading: course,
    north: thrN,
    east: thrE,
  });
  const ap = new Autopilot(sim);
  ap.pitchInt = sim.cPitch;
  ap.out.pitch = sim.cPitch;
  ap.speedInt = sim.getState().pitch;
  const result = {
    trimConverged: trim.converged,
    groundRoll: NaN,
    distanceFrom50ft: NaN,
    touchdownCas: NaN,
    touchdownSink: NaN,
    crashed: false,
    maxCross: 0,
  };
  let touched = false;
  let touchN = 0;
  let touchE = 0;
  for (let i = 0; i < 120 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) {
      result.crashed = true;
      result.crashReason = s.crashReason;
      break;
    }
    const wheelHeight = s.position.altitude - elevation - standHeight;
    if (!touched) {
      if (wheelHeight > 9) {
        ap.holdSpeedWithPitch(s, approachCas, -0.3, 0.2);
      } else {
        // flare: bleed the sink rate down to a soft touchdown
        ap.flare(s, -(0.08 + wheelHeight * 0.5), 0.157);
      }
      ap.holdTrack(s, rw.north, rw.east, course, 0.15);
      ap.out.throttle = 0;
      ap.apply({ flaps: 3 });
      if (s.wheelsOnGround >= 2) {
        touched = true;
        touchN = s.position.north;
        touchE = s.position.east;
        result.touchdownCas = s.ias;
        result.touchdownSink = -s.verticalSpeed;
      }
    } else {
      const cross = ap.steerOnGround(s, rw.north, rw.east, course);
      result.maxCross = Math.max(result.maxCross, Math.abs(cross));
      // nose down gently, then hold the stick back for aerodynamic braking and wheel load
      ap.out.pitch = s.wheelsOnGround === 3 ? 0.6 : 0;
      ap.out.throttle = 0;
      ap.apply({ flaps: 3, brakeLeft: 1, brakeRight: 1 });
      if (s.groundSpeed < 0.3) {
        result.groundRoll = Math.hypot(s.position.north - touchN, s.position.east - touchE);
        result.distanceFrom50ft = Math.hypot(s.position.north - thrN, s.position.east - thrE);
        break;
      }
    }
    sim.step();
  }
  return result;
}
