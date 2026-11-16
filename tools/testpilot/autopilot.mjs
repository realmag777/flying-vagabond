// A small autopilot that flies only through the public control API of the flight core:
// setControls() / getState() / step(). It is the prototype of the future agent interface and the
// tool behind the validation tests. No access to simulation internals.

import { DT, KT } from '../../packages/flight-core/src/index.js';

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const wrapPi = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

export class Autopilot {
  constructor(sim) {
    this.sim = sim;
    this.reset();
  }

  reset() {
    this.pitchInt = 0;
    this.speedInt = 0;
    this.vsInt = 0;
    this.throttleInt = 0;
    this.pitchRef = 0;
    this.flareActive = false;
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
  }

  // Elevator: hold a pitch attitude (rad).
  holdPitch(s, pitchRef) {
    const err = pitchRef - s.pitch;
    this.pitchInt = clamp(this.pitchInt + err * DT * 1.2, -1, 1);
    this.out.pitch = clamp(4.0 * err - 0.9 * s.angularVelocity[1] + this.pitchInt, -1, 1);
  }

  // Elevator: hold calibrated airspeed (m/s) by changing pitch (climb or descent at fixed power).
  holdSpeedWithPitch(s, casRef, pitchMin = -0.2, pitchMax = 0.3) {
    const err = s.ias - casRef;
    this.speedInt = clamp(this.speedInt + err * DT * 0.006, -0.3, 0.3);
    this.pitchRef = clamp(0.03 * err + this.speedInt, pitchMin, pitchMax);
    this.holdPitch(s, this.pitchRef);
  }

  // Elevator: hold a vertical speed (m/s).
  holdVerticalSpeed(s, vsRef, pitchMin = -0.2, pitchMax = 0.25) {
    const err = vsRef - s.verticalSpeed;
    this.vsInt = clamp(this.vsInt + err * DT * 0.012, -0.3, 0.3);
    this.pitchRef = clamp(0.012 * err + this.vsInt, pitchMin, pitchMax);
    this.holdPitch(s, this.pitchRef);
  }

  // Elevator: landing flare. Raises the nose progressively to follow a decreasing sink-rate target.
  flare(s, vsRef, pitchMax) {
    if (!this.flareActive) {
      this.flareActive = true;
      this.vsInt = s.pitch;
    }
    const err = vsRef - s.verticalSpeed;
    this.vsInt = clamp(this.vsInt + err * DT * 0.06, -0.3, pitchMax);
    this.pitchRef = clamp(0.03 * err + this.vsInt, -0.3, pitchMax);
    this.holdPitch(s, this.pitchRef);
  }

  // Elevator: hold an altitude (m) through a vertical-speed target.
  holdAltitude(s, altitudeRef, vsLimit = 4) {
    this.holdVerticalSpeed(s, clamp(0.2 * (altitudeRef - s.position.altitude), -vsLimit, vsLimit));
  }

  // Throttle: hold calibrated airspeed (m/s).
  holdSpeedWithThrottle(s, casRef) {
    const err = casRef - s.ias;
    this.throttleInt = clamp(this.throttleInt + err * DT * 0.03, 0, 1);
    this.out.throttle = clamp(0.08 * err + this.throttleInt, 0, 1);
  }

  // Aileron: hold a bank angle (rad); rudder: keep the slip at zero.
  holdBank(s, bankRef) {
    this.out.roll = clamp(2.5 * (bankRef - s.roll) - 0.5 * s.angularVelocity[0], -1, 1);
    this.out.yaw = clamp(2.5 * s.beta - 0.6 * s.angularVelocity[2], -1, 1);
  }

  // Aileron and rudder: fly a heading (rad).
  holdHeading(s, headingRef, bankLimit = 0.44) {
    this.holdBank(s, clamp(1.3 * wrapPi(headingRef - s.heading), -bankLimit, bankLimit));
  }

  // Aileron and rudder: follow a straight ground track through (north0, east0) on course `course`.
  holdTrack(s, north0, east0, course, bankLimit = 0.44) {
    const dn = s.position.north - north0;
    const de = s.position.east - east0;
    const cross = -dn * Math.sin(course) + de * Math.cos(course); // + = right of the line
    const intercept = clamp(-cross * 0.004, -0.7, 0.7);
    // Steer the ground track, not the heading: the crab angle in a crosswind then appears by itself.
    const vn = s.velocityWorld[0];
    const ve = s.velocityWorld[1];
    const track = s.groundSpeed > 8 ? Math.atan2(ve, vn) : s.heading;
    this.holdBank(s, clamp(1.3 * wrapPi(course + intercept - track), -bankLimit, bankLimit));
    return cross;
  }

  // Rudder: point the nose along the runway (used in the flare; the bank then holds the track,
  // which is the wing-low crosswind landing technique).
  alignNose(s, course) {
    this.out.yaw = clamp(3.0 * wrapPi(course - s.heading) - 0.8 * s.angularVelocity[2], -1, 1);
  }

  // Ground roll: steer along the runway centre line with rudder / nose wheel, wings level with aileron.
  steerOnGround(s, north0, east0, course) {
    const dn = s.position.north - north0;
    const de = s.position.east - east0;
    const cross = -dn * Math.sin(course) + de * Math.cos(course);
    const headingErr = wrapPi(course - s.heading);
    const speed = Math.max(s.groundSpeed, 3);
    // less steering authority is needed as the speed grows
    const gain = clamp(12 / speed, 0.3, 2.5);
    this.out.yaw = clamp(gain * (2.0 * headingErr - 0.03 * cross) - 0.8 * s.angularVelocity[2], -1, 1);
    this.out.roll = clamp(-2.0 * s.roll - 0.4 * s.angularVelocity[0], -1, 1);
    return cross;
  }

  apply(extra) {
    this.sim.setControls(this.out);
    if (extra) this.sim.setControls(extra);
  }
}

export { clamp, wrapPi, KT };
