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

export const ASSIST_KEYS = [
  'autoCoordination',
  'pitchDamper',
  'rollDamper',
  'wingLeveler',
  'bankLimiter',
  'alphaLimiter',
  'autoTrim',
  'landingAssist',
  'verticalHold',
  'groundAssist',
];

export const NO_ASSISTS = {
  autoCoordination: 0,
  pitchDamper: 0,
  rollDamper: 0,
  wingLeveler: 0,
  bankLimiter: 0,
  alphaLimiter: 0,
  autoTrim: 0,
  landingAssist: 0,
  verticalHold: 0,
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

// Pitch hold: the steepest nose-down attitude kept after the stick is released. A dive is flown with
// the stick held forward; letting go eases the nose back up to this.
const HOLD_NOSE_DOWN = 0.2;
// Bank limiter: the steepest bank a held stick gives at full strength, rad (50 degrees), how much
// steeper it gets as the assist is weakened, and how much extra up-elevator a full bank earns.
const BANK_LIMIT = 0.87;
const BANK_LIMIT_SLACK = 0.6;
// Landing assist: the sink rate allowed at the surface and how much more per metre of height, m/s.
// The allowed sink grows with height, so the pull-out starts early from a dive and late from a glide.
const SINK_AT_SURFACE = 0.7;
const SINK_PER_METRE = 0.2;
// Below this height the flare may use extra angle of attack (rad) on top of the usual limit.
const FLARE_HEIGHT = 40;
const FLARE_ALPHA_BONUS = 0.075;

// Height of the body origin above the surface when the lowest wheel or float just touches it.
function gearDepth(ac) {
  if (ac.gearDepth === undefined) {
    let depth = 0;
    for (const p of ac.gear) if ((p.wheel || p.float) && p.z > depth) depth = p.z;
    ac.gearDepth = depth;
  }
  return ac.gearDepth;
}

// Helicopter: the tilt (rad) a full stick asks for when the attitude assist is on.
const HELI_TILT = 0.38;

export class Assists {
  // runway: { north, east, headingDeg, length, width } or null (enables keeping the centre line)
  constructor(sim, runway = null) {
    this.sim = sim;
    this.settings = { ...NO_ASSISTS };
    this.autoTrim = 0; // trim found by the pitch-hold assist, -1..1
    this.holdPitch = 0; // attitude the pitch-hold assist keeps while the stick is released, rad
    this.holdWanted = 0;
    this.holding = false;
    this.capCommand = 1; // upper limit of the elevator command set by the angle-of-attack limiter
    this.collective = 0; // helicopter: correction of the collective found by the vertical-speed hold
    this.setRunway(runway);
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0 };
  }

  setRunway(runway) {
    this.setRunways(runway ? [runway] : []);
  }

  // Runways the ground assist may keep the aircraft on: [{ north, east, headingDeg, length, width }].
  setRunways(runways) {
    this.runways = runways.map((rw) => {
      const a = (rw.headingDeg * Math.PI) / 180;
      return { north: rw.north, east: rw.east, length: rw.length, width: rw.width, cos: Math.cos(a), sin: Math.sin(a), course: a };
    });
  }

  setSettings(settings) {
    Object.assign(this.settings, settings);
  }

  reset() {
    this.autoTrim = 0;
    this.holdPitch = 0;
    this.holdWanted = 0;
    this.holding = false;
    this.capCommand = 1;
    this.collective = 0;
  }

  serialize() {
    return {
      autoTrim: this.autoTrim,
      holdPitch: this.holdPitch,
      holdWanted: this.holdWanted,
      holding: this.holding,
      capCommand: this.capCommand,
      collective: this.collective,
      settings: { ...this.settings },
    };
  }

  restore(data) {
    this.autoTrim = data.autoTrim;
    this.holdPitch = data.holdPitch;
    this.holdWanted = data.holdWanted;
    this.holding = data.holding;
    this.capCommand = data.capCommand;
    this.collective = data.collective || 0;
    Object.assign(this.settings, data.settings);
  }

  // input: the pilot's controls; dt: step in seconds. Returns the controls to give to the simulation
  // (the same object on every call).
  apply(input, dt) {
    const sim = this.sim;
    const a = this.settings;
    const out = this.out;
    if (sim.ac.rotor) return this._applyRotor(input, dt);
    if (sim.ac.hull) {
      // a boat: the controls go straight through (it is stable by itself)
      out.pitch = input.pitch;
      out.roll = input.roll;
      out.yaw = input.yaw;
      out.throttle = input.throttle;
      out.flaps = 0;
      out.brakeLeft = 0;
      out.brakeRight = 0;
      out.parkingBrake = input.parkingBrake;
      out.trim = 0;
      return out;
    }
    let pitch = input.pitch;
    let roll = input.roll;
    let yaw = input.yaw;
    const airborne = sim.wheelsOnGround === 0 && sim.floatsInWater === 0;
    let power = 0; // throttle the landing assist asks for, 0..1
    // control power grows with dynamic pressure: scale the gains down at speed
    const gain = clamp(650 / (sim.qbar > 60 ? sim.qbar : 60), 0.35, 2.2);
    const bank = Math.atan2(sim.r21, sim.r22);
    const attitude = -Math.asin(clamp(sim.r20, -1, 1));

    const authority = sim.ac.trimAuthority;
    // The angle of attack the assists treat as "enough": a safe margin below the stall warning,
    // so that the warning stays silent while an assist is in charge.
    let alphaLimit = sim.ac.stallWarningAlpha - 0.05;

    if (airborne) {
      // Landing assist: the aircraft is not allowed to meet the surface (runway, grass, water) faster
      // than a gentle touchdown. The closer the surface, the smaller the sink rate it may have; anything
      // above that raises the nose - a pull-out from a dive high up, a flare in the last metres.
      let take = 0; // share of the stick the landing assist takes over, 0..1
      let sinkExcess = 0;
      if (a.landingAssist > 0) {
        const height = sim.agl - gearDepth(sim.ac);
        const sink = sim.r20 * sim.u + sim.r21 * sim.v + sim.r22 * sim.w;
        sinkExcess = sink - (SINK_AT_SURFACE + SINK_PER_METRE * (height > 0 ? height : 0));
        if (sinkExcess > 0) {
          // fully in charge at 10 m/s too much
          take = clamp(0.1 * sinkExcess, 0, 1) * a.landingAssist;
          // Close to the surface the flare may use the lift the other assists keep in reserve: the
          // angle-of-attack limit moves from "well below the stall warning" to just above it.
          if (height < FLARE_HEIGHT) alphaLimit += FLARE_ALPHA_BONUS * clamp(0.3 * sinkExcess, 0, 1) * a.landingAssist;
        }
      }
      // Pitch hold ("auto-trim"): while the stick is released the aircraft keeps the attitude it had
      // when the pilot let go. The stick itself always works directly, on top of the trim found so far.
      if (a.autoTrim > 0) {
        if (Math.abs(input.pitch) > 0.04) {
          this.holding = false;
        } else {
          if (!this.holding) {
            this.holding = true;
            this.holdPitch = clamp(attitude + 0.3 * sim.q, -HOLD_NOSE_DOWN, 0.45);
            this.holdWanted = this.holdPitch;
          }
          // Never hold an attitude the aircraft cannot sustain. While the angle of attack is above a safe
          // value and still growing, the held attitude is lowered; once it stops growing the attitude
          // stays put. A fixed attitude is what keeps the speed from hunting up and down.
          const excess = sim.alpha - (alphaLimit - 0.025);
          if (excess > 0 && sim.alphaDot > -0.003) this.holdPitch = Math.max(-0.45, this.holdPitch - excess * 1.6 * dt);
          const err = this.holdPitch - attitude;
          // the integral part is the trim; it must not wind up against the angle-of-attack limiter
          if (!(err > 0 && sim.alpha > alphaLimit)) this.autoTrim = clamp(this.autoTrim + err * 1.6 * a.autoTrim * gain * dt, -1, 1);
          pitch += a.autoTrim * (3.5 * err - 0.6 * sim.q) * gain;
        }
      } else {
        this.holding = false;
      }
      // the landing assist takes its share of the stick; the held attitude follows, so that the nose
      // does not drop back once the sink is arrested
      if (take > 0) {
        pitch += (1 - pitch) * take;
        // No lift left to flare with (the wing is already at its limit): the only thing that still helps
        // is power. The assist opens the throttle for as long as the sink is too high.
        if (sim.alpha > sim.ac.stallWarningAlpha - 0.09) power = clamp(take * 1.5, 0, 1);
        if (this.holding) this.holdPitch = clamp(this.holdPitch + 0.035 * sinkExcess * a.landingAssist * dt, -0.45, 0.2);
      }
      pitch -= a.pitchDamper * 0.9 * sim.q * gain;
      roll -= a.rollDamper * 0.5 * sim.p * gain;
      // wing leveller: brings the wings back to level when the stick is centred
      if (a.wingLeveler > 0) {
        const hands = clamp(1 - Math.abs(input.roll) / 0.12, 0, 1);
        roll -= a.wingLeveler * hands * 1.6 * bank * gain;
      }
      // Bank limiter: a stick held to one side gives a steady turn instead of a roll onto the back.
      // Close to the limit the stick loses its power to roll further; beyond it the wings are brought back.
      if (a.bankLimiter > 0) {
        const limit = BANK_LIMIT + (1 - a.bankLimiter) * BANK_LIMIT_SLACK;
        const steep = Math.abs(bank);
        const near = clamp((steep - (limit - 0.3)) / 0.3, 0, 1);
        if (roll * bank > 0) roll *= 1 - near * a.bankLimiter;
        if (steep > limit) roll -= Math.sign(bank) * (steep - limit) * 3 * gain * a.bankLimiter;
        // in a banked turn part of the lift pulls sideways: the held attitude alone lets the nose sink
        // through the horizon. The assist adds the pull a pilot would add, growing with the bank.
        if (this.holding) pitch += a.bankLimiter * 0.9 * (1 / Math.max(0.5, Math.cos(steep)) - 1) * gain;
      }
      // Angle-of-attack limiter: a ceiling on the whole elevator command (stick plus trim). The ceiling
      // comes down while the angle of attack is above the limit and relaxes again below it, so even a
      // stick held fully back settles at the limit instead of stalling.
      if (a.alphaLimiter > 0) {
        const over = sim.alpha + 0.35 * sim.alphaDot - alphaLimit;
        if (over > 0) this.capCommand = clamp(this.capCommand - over * 7 * dt, -1, 1);
        else this.capCommand = clamp(this.capCommand + 0.5 * dt, -1, 1);
        const trimNow = clamp((input.trim || 0) + this.autoTrim, -1, 1) * authority;
        const total = pitch + trimNow;
        const cap = this.capCommand - (over > 0 ? over * 6 : 0);
        if (total > cap) pitch += (cap - total) * a.alphaLimiter;
      } else {
        this.capCommand = 1;
      }
      // turn coordination: rudder follows the ailerons (adverse yaw) and keeps the slip ball centred
      yaw += a.autoCoordination * ((7 * sim.beta - 0.5 * sim.r) * gain + 0.25 * input.roll);
    } else {
      this.holding = false;
      this.capCommand = 1;
      // on the ground: stop over-rotation (tail strike) ...
      if (a.alphaLimiter > 0 && attitude > 0.13) pitch -= a.alphaLimiter * 7 * (attitude - 0.13);
      // ... and help to stay straight
      if (a.groundAssist > 0) {
        const speed = Math.sqrt(sim.u * sim.u + sim.v * sim.v);
        if (speed > 2) {
          const steer = clamp(12 / (speed > 3 ? speed : 3), 0.3, 2.5);
          let help = -0.8 * sim.r;
          const runways = this.runways;
          for (let k = 0; k < runways.length; k++) {
            const rw = runways[k];
            const dn = sim.pn - rw.north;
            const de = sim.pe - rw.east;
            const along = dn * rw.cos + de * rw.sin;
            const cross = -dn * rw.sin + de * rw.cos;
            if (Math.abs(along) < rw.length / 2 + 30 && Math.abs(cross) < rw.width) {
              const heading = Math.atan2(sim.r10, sim.r00);
              // use whichever runway direction the aircraft is facing
              let err = rw.course - heading;
              while (err > Math.PI) err -= 2 * Math.PI;
              while (err < -Math.PI) err += 2 * Math.PI;
              let side = cross;
              if (Math.abs(err) > Math.PI / 2) {
                err = err > 0 ? err - Math.PI : err + Math.PI;
                side = -cross;
              }
              if (Math.abs(err) < 0.6) help += steer * (2.0 * err - 0.03 * side);
              break;
            }
          }
          yaw += a.groundAssist * help;
        }
      }
    }

    out.pitch = clamp(pitch, -1, 1);
    out.roll = clamp(roll, -1, 1);
    out.yaw = clamp(yaw, -1, 1);
    out.throttle = power > input.throttle ? power : input.throttle;
    out.flaps = input.flaps;
    out.brakeLeft = input.brakeLeft;
    out.brakeRight = input.brakeRight;
    out.parkingBrake = input.parkingBrake;
    out.trim = clamp((input.trim || 0) + this.autoTrim, -1, 1);
    return out;
  }

  // Helicopter. The same assist strengths mean:
  //   autoTrim        the stick asks for a tilt, not for a rate; released, the helicopter levels itself
  //   wingLeveler     released stick also brakes to a hover
  //   autoCoordination  the nose is kept steady and, at speed, into the airflow
  //   verticalHold    the collective lever asks for a vertical speed: middle = hold the height
  //   landingAssist   the descent slows down close to the surface
  //   pitchDamper, rollDamper   plain rate damping when the attitude assist is off
  _applyRotor(input, dt) {
    const sim = this.sim;
    const a = this.settings;
    const out = this.out;
    const rot = sim.ac.rotor;
    const airborne = sim.wheelsOnGround === 0 && sim.floatsInWater === 0;
    const attitude = -Math.asin(clamp(sim.r20, -1, 1));
    const bank = Math.atan2(sim.r21, sim.r22);
    let pitch = input.pitch;
    let roll = input.roll;
    let yaw = input.yaw;
    let lever = input.throttle;
    const hover = clamp(((sim.gravity || 1) / rot.thrustFactor - rot.collectiveMin) / (rot.collectiveMax - rot.collectiveMin), 0.02, 0.9);
    if (airborne) {
      if (a.autoTrim > 0) {
        let wantPitch = input.pitch * HELI_TILT;
        let wantRoll = input.roll * HELI_TILT * 1.2;
        if (a.wingLeveler > 0) {
          // released stick: tilt against the motion until it stops
          if (Math.abs(input.pitch) < 0.05) wantPitch += a.wingLeveler * clamp(0.05 * sim.u, -0.42, 0.42);
          if (Math.abs(input.roll) < 0.05) wantRoll -= a.wingLeveler * clamp(0.05 * sim.v, -0.42, 0.42);
        }
        const cmdPitch = 3.2 * (wantPitch - attitude) - 0.9 * sim.q;
        const cmdRoll = 3.2 * (wantRoll - bank) - 0.7 * sim.p;
        pitch += (cmdPitch - pitch) * a.autoTrim;
        roll += (cmdRoll - roll) * a.autoTrim;
      } else {
        pitch -= a.pitchDamper * 0.6 * sim.q;
        roll -= a.rollDamper * 0.4 * sim.p;
      }
      yaw += a.autoCoordination * (-0.9 * sim.r + (sim.u > 8 && !rot.vacuum ? 2.5 * sim.beta : 0));
      if (a.verticalHold > 0) {
        const climb = -(sim.r20 * sim.u + sim.r21 * sim.v + sim.r22 * sim.w);
        // the lever: a wide middle zone holds the height, above it climbs, below it descends
        let want = lever > 0.55 ? ((lever - 0.55) / 0.45) * (rot.climbMax ?? 8) : lever < 0.45 ? ((lever - 0.45) / 0.45) * (rot.sinkMax ?? 6) : 0;
        if (a.landingAssist > 0) {
          const height = sim.agl - gearDepth(sim.ac);
          const floor = -(0.6 + (rot.landingSlope ?? 0.3) * (height > 0 ? height : 0));
          if (want < floor) want += (floor - want) * a.landingAssist;
        }
        const err = want - climb;
        this.collective = clamp(this.collective + 0.04 * err * dt, -0.3, 0.3);
        const auto = clamp(hover + (rot.verticalGain ?? 0.09) * err + this.collective, 0, 1);
        lever += (auto - lever) * a.verticalHold;
      }
    } else {
      this.collective = 0;
      // on the surface: a low lever unloads the rotor, a lever above the middle lifts off
      // (well below the hover point at the middle of the lever, so that the craft stands firmly)
      if (a.verticalHold > 0) lever += ((lever > 0.5 ? hover + (lever - 0.5) * 0.85 : lever * hover * 1.2) - lever) * a.verticalHold;
      yaw -= a.autoCoordination * 0.5 * sim.r;
    }
    out.pitch = clamp(pitch, -1, 1);
    out.roll = clamp(roll, -1, 1);
    out.yaw = clamp(yaw, -1, 1);
    out.throttle = clamp(lever, 0, 1);
    out.flaps = 0;
    out.brakeLeft = 0;
    out.brakeRight = 0;
    out.parkingBrake = input.parkingBrake;
    out.trim = input.trim || 0;
    return out;
  }
}
