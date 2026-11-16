// Flight assists: the "ease of flying" layer.
//
// The core always computes the full, honest physics. Ease comes from this separate layer that sits
// between the pilot and the controls: it reads the pilot's inputs and the aircraft state and returns
// adjusted inputs. Nothing in the aircraft data is bent to make flying easier.
//
// Every assist has its own strength from 0 (off) to 1 (full). The master "realism" value 0..100 is
// only a convenient way to set all of them at once: it interpolates between the presets in
// data/presets/*.json.

import { clamp } from './util.js';

export const ASSIST_KEYS = ['autoCoordination', 'pitchDamper', 'rollDamper', 'wingLeveler', 'alphaLimiter', 'autoTrim', 'groundAssist'];

export const NO_ASSISTS = {
  autoCoordination: 0,
  pitchDamper: 0,
  rollDamper: 0,
  wingLeveler: 0,
  alphaLimiter: 0,
  autoTrim: 0,
  groundAssist: 0,
};

// Interpolates the presets (each has a `realism` position) for a realism value 0..100.
// Returns { realism, assists, sim, input }. Numbers are blended, switches come from the nearest preset.
export function settingsForRealism(presets, realism) {
  const sorted = [...presets].sort((a, b) => a.realism - b.realism);
  const r = clamp(realism, sorted[0].realism, sorted[sorted.length - 1].realism);
  let lo = sorted[0];
  let hi = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (r >= sorted[i].realism && r <= sorted[i + 1].realism) {
      lo = sorted[i];
      hi = sorted[i + 1];
      break;
    }
  }
  const t = hi.realism === lo.realism ? 0 : (r - lo.realism) / (hi.realism - lo.realism);
  const blend = (a, b) => {
    const out = {};
    for (const key of Object.keys(a)) {
      const x = a[key];
      const y = b[key];
      out[key] = typeof x === 'number' ? Math.round((x + (y - x) * t) * 1000) / 1000 : t < 0.5 ? x : y;
    }
    return out;
  };
  return { realism: r, assists: blend(lo.assists, hi.assists), sim: blend(lo.sim, hi.sim), input: blend(lo.input, hi.input) };
}

export class Assists {
  // runway: { north, east, headingDeg, length, width } or null (enables keeping the centre line)
  constructor(sim, runway = null) {
    this.sim = sim;
    this.settings = { ...NO_ASSISTS };
    this.autoTrim = 0; // trim added by the auto-trim assist, -1..1
    this.setRunway(runway);
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0 };
  }

  setRunway(runway) {
    this.runway = runway;
    if (runway) {
      const a = (runway.headingDeg * Math.PI) / 180;
      this.runwayCos = Math.cos(a);
      this.runwaySin = Math.sin(a);
      this.runwayCourse = a;
    }
  }

  setSettings(settings) {
    Object.assign(this.settings, settings);
  }

  reset() {
    this.autoTrim = 0;
  }

  serialize() {
    return { autoTrim: this.autoTrim, settings: { ...this.settings } };
  }

  restore(data) {
    this.autoTrim = data.autoTrim;
    Object.assign(this.settings, data.settings);
  }

  // input: the pilot's controls; dt: step in seconds. Returns the controls to give to the simulation
  // (the same object on every call).
  apply(input, dt) {
    const sim = this.sim;
    const a = this.settings;
    const out = this.out;
    let pitch = input.pitch;
    let roll = input.roll;
    let yaw = input.yaw;
    const airborne = sim.wheelsOnGround === 0;
    // control power grows with dynamic pressure: scale the gains down at speed
    const gain = clamp(650 / (sim.qbar > 60 ? sim.qbar : 60), 0.35, 2.2);
    const bank = Math.atan2(sim.r21, sim.r22);
    const attitude = -Math.asin(clamp(sim.r20, -1, 1));

    // auto-trim: a held stick slowly becomes trim, so the attitude stays when the stick is released
    if (a.autoTrim > 0 && airborne) {
      this.autoTrim = clamp(this.autoTrim + input.pitch * 0.25 * a.autoTrim * dt, -1, 1);
    }

    if (airborne) {
      pitch -= a.pitchDamper * 0.9 * sim.q * gain;
      roll -= a.rollDamper * 0.5 * sim.p * gain;
      // wing leveller: brings the wings back to level when the stick is centred
      if (a.wingLeveler > 0) {
        const hands = clamp(1 - Math.abs(input.roll) / 0.12, 0, 1);
        roll -= a.wingLeveler * hands * 1.6 * bank * gain;
      }
      // angle-of-attack limiter: fades out nose-up commands near the stall and pushes if beyond
      if (a.alphaLimiter > 0) {
        const limit = sim.ac.stallWarningAlpha - 0.012;
        const margin = limit - sim.alpha;
        if (margin < 0.06) {
          const allow = clamp(margin / 0.06, 0, 1);
          const limited = (pitch > 0 ? pitch * allow : pitch) - (margin < 0 ? -margin * 9 : 0) - Math.max(0, sim.alphaDot) * 1.5;
          pitch += (limited - pitch) * a.alphaLimiter;
        }
      }
      // turn coordination: rudder follows the ailerons (adverse yaw) and keeps the slip ball centred
      yaw += a.autoCoordination * ((7 * sim.beta - 0.5 * sim.r) * gain + 0.25 * input.roll);
    } else {
      // on the ground: stop over-rotation (tail strike) ...
      if (a.alphaLimiter > 0 && attitude > 0.13) pitch -= a.alphaLimiter * 7 * (attitude - 0.13);
      // ... and help to stay straight
      if (a.groundAssist > 0) {
        const speed = Math.sqrt(sim.u * sim.u + sim.v * sim.v);
        if (speed > 2) {
          const steer = clamp(12 / (speed > 3 ? speed : 3), 0.3, 2.5);
          let help = -0.8 * sim.r;
          const rw = this.runway;
          if (rw) {
            const dn = sim.pn - rw.north;
            const de = sim.pe - rw.east;
            const along = dn * this.runwayCos + de * this.runwaySin;
            const cross = -dn * this.runwaySin + de * this.runwayCos;
            if (Math.abs(along) < rw.length / 2 + 30 && Math.abs(cross) < rw.width) {
              const heading = Math.atan2(sim.r10, sim.r00);
              // use whichever runway direction the aircraft is facing
              let err = this.runwayCourse - heading;
              while (err > Math.PI) err -= 2 * Math.PI;
              while (err < -Math.PI) err += 2 * Math.PI;
              let side = cross;
              if (Math.abs(err) > Math.PI / 2) {
                err = err > 0 ? err - Math.PI : err + Math.PI;
                side = -cross;
              }
              if (Math.abs(err) < 0.6) help += steer * (2.0 * err - 0.03 * side);
            }
          }
          yaw += a.groundAssist * help;
        }
      }
    }

    out.pitch = clamp(pitch, -1, 1);
    out.roll = clamp(roll, -1, 1);
    out.yaw = clamp(yaw, -1, 1);
    out.throttle = input.throttle;
    out.flaps = input.flaps;
    out.brakeLeft = input.brakeLeft;
    out.brakeRight = input.brakeRight;
    out.parkingBrake = input.parkingBrake;
    out.trim = clamp((input.trim || 0) + this.autoTrim, -1, 1);
    return out;
  }
}
