// Test pilot: a complete traffic pattern flown headless through the public control API only.
//   take-off roll -> rotation -> climb at Vy -> crosswind -> downwind -> base -> final -> flare ->
//   touchdown -> roll-out to a stop.
// Writes CSV telemetry. This is also the prototype of the future agent interface (no MCP here).
//
//   node tools/testpilot/pattern.mjs [--csv=out/pattern.csv] [--turbulence=0.3] [--wind=3]

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createSim } from './load.mjs';
import { Autopilot, clamp } from './autopilot.mjs';
import { lineUp } from './maneuvers.mjs';
import { DT, KT, FPM } from '../../packages/flight-core/src/index.js';

const DEG = Math.PI / 180;
const GEAR_HEIGHT = 1.27;
const PATTERN_ALTITUDE = 300; // m above the airfield
const DOWNWIND_OFFSET = 1500; // m, pattern is flown to the left of the runway

export function flyPattern(options = {}) {
  const sim = options.sim ?? createSim({ config: { turbulence: options.turbulence ?? 0 }, seed: options.seed ?? 1 });
  const line = lineUp(sim);
  const rw = sim.world.airfield.runway;
  const elevation = sim.world.airfield.elevation || 0;
  const course = line.course;
  // Unit vectors along the runway and to its left (the pattern side).
  const ax = Math.cos(course);
  const ay = Math.sin(course);
  const lx = Math.sin(course);
  const ly = -Math.cos(course);
  // Runway frame: `along` is measured from the runway centre in the take-off direction, `left` to the left.
  const frame = (s) => {
    const dn = s.position.north - rw.north;
    const de = s.position.east - rw.east;
    return { along: dn * ax + de * ay, left: dn * lx + de * ly };
  };
  const point = (along, left) => [rw.north + along * ax + left * lx, rw.east + along * ay + left * ly];
  const half = rw.length / 2;
  const aimAlong = -half + 150; // touchdown aim point, 150 m past the threshold

  if (options.wind)
    sim.setWind(-options.wind * Math.cos(course + (options.windAngle ?? 0)), -options.wind * Math.sin(course + (options.windAngle ?? 0)));

  const ap = new Autopilot(sim);
  const rows = [];
  const events = {};
  let phase = 'takeoff_roll';
  let flaps = 0;
  let brakes = 0;
  let phaseTime = 0;
  let maxFinalCross = 0;
  const setPhase = (name, s) => {
    phase = name;
    phaseTime = 0;
    events[name] = s.time;
    // hand the pitch reference over smoothly between control modes
    ap.speedInt = s.pitch;
    ap.vsInt = s.pitch;
    ap.throttleInt = s.controls.throttle;
  };

  sim.setControls({ flaps: 0, throttle: 1, parkingBrake: 0 });
  ap.out.throttle = 1;
  const result = { completed: false, crashed: false, phase, events, sim };

  for (let i = 0; i < (options.maxSeconds ?? 900) / DT; i++) {
    const s = sim.getState();
    if (s.crashed) {
      result.crashed = true;
      result.crashReason = s.crashReason;
      break;
    }
    const f = frame(s);
    const height = s.position.altitude - elevation - GEAR_HEIGHT;
    phaseTime += DT;

    switch (phase) {
      case 'takeoff_roll': {
        ap.steerOnGround(s, rw.north, rw.east, course);
        ap.out.throttle = 1;
        // normal take-off: raise the nose at 55 KIAS (59 KCAS)
        if (s.ias >= 55 * KT) ap.holdPitch(s, 9 * DEG);
        else ap.out.pitch = 0;
        if (s.wheelsOnGround === 0 && s.ias > 25) {
          events.liftoffAlong = f.along + half;
          setPhase('climb', s);
        }
        break;
      }
      case 'climb': {
        ap.out.throttle = 1;
        ap.holdSpeedWithPitch(s, 74 * KT, 4 * DEG, 14 * DEG);
        ap.holdTrack(s, rw.north, rw.east, course, 20 * DEG);
        if (height >= 150) setPhase('crosswind', s);
        break;
      }
      case 'crosswind': {
        const [n0, e0] = point(f.along, 0);
        // fly perpendicular to the runway, to the left
        ap.holdHeading(s, course - Math.PI / 2, 25 * DEG);
        if (height < PATTERN_ALTITUDE - 15) {
          ap.out.throttle = 1;
          ap.holdSpeedWithPitch(s, 76 * KT, 2 * DEG, 14 * DEG);
        } else {
          ap.holdAltitude(s, elevation + GEAR_HEIGHT + PATTERN_ALTITUDE);
          ap.holdSpeedWithThrottle(s, 90 * KT);
        }
        void n0;
        void e0;
        if (f.left >= DOWNWIND_OFFSET - 350) setPhase('downwind', s);
        break;
      }
      case 'downwind': {
        const [n0, e0] = point(0, DOWNWIND_OFFSET);
        ap.holdTrack(s, n0, e0, course + Math.PI, 25 * DEG);
        if (height < PATTERN_ALTITUDE - 15) {
          ap.out.throttle = 1;
          ap.holdSpeedWithPitch(s, 76 * KT, 2 * DEG, 14 * DEG);
        } else {
          ap.holdAltitude(s, elevation + GEAR_HEIGHT + PATTERN_ALTITUDE);
          ap.holdSpeedWithThrottle(s, f.along < -half ? 80 * KT : 90 * KT);
        }
        if (f.along < -half) flaps = 1; // abeam the landing threshold
        if (f.along < -half - 1500) setPhase('base', s);
        break;
      }
      case 'base': {
        flaps = 2;
        const [n0, e0] = point(-half - 1900, 0);
        // perpendicular leg towards the extended centre line
        ap.holdTrack(s, n0, e0, course + Math.PI / 2, 25 * DEG);
        ap.holdVerticalSpeed(s, -2.2);
        ap.holdSpeedWithThrottle(s, 72 * KT);
        if (f.left < 420) setPhase('final', s);
        break;
      }
      case 'final': {
        flaps = 3;
        const cross = ap.holdTrack(s, rw.north, rw.east, course, 25 * DEG);
        if (f.along > -half - 700) maxFinalCross = Math.max(maxFinalCross, Math.abs(cross));
        // 3.5 degree glide path to the aim point
        const distance = aimAlong - f.along;
        const pathHeight = Math.max(0, distance) * Math.tan(3.5 * DEG);
        const vsPath = -s.groundSpeed * Math.tan(3.5 * DEG);
        ap.holdVerticalSpeed(s, clamp(vsPath + 0.35 * (pathHeight - height), -5, 1));
        ap.holdSpeedWithThrottle(s, 65 * KT);
        if (height < 7) {
          ap.flareActive = false;
          setPhase('flare', s);
        }
        break;
      }
      case 'flare': {
        ap.out.throttle = 0;
        ap.flare(s, -(0.1 + height * 0.5), 9 * DEG);
        ap.holdTrack(s, rw.north, rw.east, course, 8 * DEG);
        ap.alignNose(s, course);
        if (s.wheelsOnGround >= 2) {
          events.touchdownAlong = f.along + half;
          events.touchdownLeft = f.left;
          events.touchdownSink = -s.verticalSpeed;
          events.touchdownCas = s.ias;
          setPhase('rollout', s);
        }
        break;
      }
      case 'rollout': {
        ap.out.throttle = 0;
        if (s.wheelsOnGround < 2) {
          // bounced back into the air: hold the landing attitude and wait, no brakes
          ap.holdPitch(s, 5 * DEG);
          ap.holdBank(s, 0);
          ap.alignNose(s, course);
          brakes = 0;
          phaseTime = Math.min(phaseTime, 0.5);
          break;
        }
        ap.steerOnGround(s, rw.north, rw.east, course);
        ap.out.pitch = s.wheelsOnGround === 3 ? 0.4 : 0;
        brakes = phaseTime > 1 ? 0.7 : 0;
        if (s.groundSpeed < 0.3 && phaseTime > 2) {
          events.stopAlong = f.along + half;
          events.stopLeft = f.left;
          result.completed = true;
        }
        break;
      }
    }
    if (result.completed) break;
    ap.apply({ flaps, brakeLeft: brakes, brakeRight: brakes });
    sim.step();

    if (i % 120 === 0) {
      rows.push([
        s.time.toFixed(2),
        phase,
        s.position.north.toFixed(1),
        s.position.east.toFixed(1),
        (s.position.altitude - elevation).toFixed(1),
        (s.ias / KT).toFixed(1),
        (s.verticalSpeed / FPM).toFixed(0),
        ((((s.heading / DEG) % 360) + 360) % 360) | 0,
        (s.pitch / DEG).toFixed(1),
        (s.roll / DEG).toFixed(1),
        (s.alpha / DEG).toFixed(1),
        s.controls.throttle.toFixed(2),
        s.rpm.toFixed(0),
        s.controls.flapsDeg.toFixed(0),
        s.loadFactor.toFixed(2),
        s.wheelsOnGround,
      ]);
    }
  }
  const last = sim.getState();
  result.phase = phase;
  result.duration = last.time;
  result.maxFinalCross = maxFinalCross;
  result.csv = [
    'time_s,phase,north_m,east_m,height_m,cas_kt,vs_fpm,heading_deg,pitch_deg,roll_deg,alpha_deg,throttle,rpm,flaps_deg,load_factor,wheels_on_ground',
    ...rows.map((r) => r.join(',')),
  ].join('\n');
  return result;
}

if (process.argv[1] && process.argv[1].endsWith('pattern.mjs')) {
  const arg = (name, def) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.split('=')[1] : def;
  };
  const r = flyPattern({ turbulence: Number(arg('turbulence', 0)), wind: Number(arg('wind', 0)), windAngle: Number(arg('windAngle', 0)) * DEG });
  const csvPath = arg('csv', 'tools/testpilot/out/pattern.csv');
  mkdirSync(dirname(csvPath), { recursive: true });
  writeFileSync(csvPath, r.csv);
  const e = r.events;
  console.log(r.completed ? 'pattern completed' : r.crashed ? `CRASH: ${r.crashReason}` : `not completed, stuck in phase ${r.phase}`);
  console.log(
    `duration ${r.duration.toFixed(0)} s; phases:`,
    Object.entries(e)
      .filter(([k]) => !/Along|Left|Sink|Cas/.test(k))
      .map(([k, v]) => `${k}@${v.toFixed(0)}s`)
      .join(' '),
  );
  if (e.liftoffAlong !== undefined) console.log(`lift-off after ${(e.liftoffAlong - 30).toFixed(0)} m of ground roll`);
  if (e.touchdownAlong !== undefined)
    console.log(
      `touchdown ${e.touchdownAlong.toFixed(0)} m past the threshold, ${Math.abs(e.touchdownLeft).toFixed(1)} m off the centre line, sink ${e.touchdownSink.toFixed(2)} m/s, ${(e.touchdownCas / KT).toFixed(1)} KCAS`,
    );
  if (e.stopAlong !== undefined)
    console.log(`stopped ${e.stopAlong.toFixed(0)} m past the threshold; ground roll ${(e.stopAlong - e.touchdownAlong).toFixed(0)} m`);
  console.log(`csv: ${csvPath}`);
}
