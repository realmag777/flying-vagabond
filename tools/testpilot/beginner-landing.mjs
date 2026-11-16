// A beginner comes down to the surface (water or land) the way people who never flew do it: the
// throttle goes to idle and then the pitch key is used in one of several clumsy ways - or not at all.
// Used to check that the easy presets bring such an approach to a survivable touchdown.
//
//   node tools/testpilot/beginner-landing.mjs            (table for the flat test airfield)

import { pathToFileURL } from 'node:url';
import { createSim, loadData, readJson } from './load.mjs';
import { Assists, settingsForRealism, trimSim, DT, KT } from '../../packages/flight-core/src/index.js';

// What the pilot does with the pitch key (-1 = push, +1 = pull) at time t (s) and height above the surface (m).
export const BEHAVIOURS = {
  'hands off': () => 0,
  'pull close to the surface': (t, agl) => (agl < 12 ? 1 : 0),
  'push 3 s, then let go': (t) => (t > 6 && t < 9 ? -1 : 0),
  'push 5 s, then let go': (t) => (t > 6 && t < 11 ? -1 : 0),
  'dive, pull at the last moment': (t, agl) => (t > 6 && t < 10 ? -1 : agl < 10 ? 1 : 0),
  'pull to slow down': (t, agl) => (t > 6 && agl < 120 ? 1 : 0),
  'pull all the way down': (t) => (t > 6 ? 1 : 0),
  'tap the pull key': (t, agl) => (agl < 30 && Math.floor(t * 2) % 2 === 0 ? 1 : 0),
};

// sim: a FlightSim already placed in its world (its config is replaced by the preset);
// before(sim): called before every step (e.g. to advance the waves).
// Returns { crashed, reason, touched, touchSink (m/s), touchKias, touchPitch (rad), worstSink (m/s) }.
export function flyBeginnerLanding({ sim, presets, realism = 35, behaviour = 'hands off', flaps = 0, start, before = null, seconds = 240 }) {
  const settings = settingsForRealism(presets, realism);
  Object.assign(sim.config, settings.sim, { turbulence: 0 });
  const assists = new Assists(sim);
  assists.setSettings(settings.assists);
  trimSim(sim, { altitude: 250, cas: 120 * KT, flaps: 0, heading: 0, north: 0, east: 0, ...start });
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: sim.cThrottle, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: sim.cTrim };
  const key = BEHAVIOURS[behaviour];
  const result = { crashed: false, reason: 'none', touched: false, touchSink: 0, touchKias: 0, touchPitch: 0, worstSink: 0 };
  let stick = 0;
  let touchTime = 0;
  for (let i = 0; i < seconds / DT; i++) {
    const s = sim.getState();
    const t = i * DT;
    if (s.crashed) break;
    if (t > 2) input.throttle = Math.max(0, input.throttle - 0.6 * DT); // the "less throttle" key is held
    if (t > 4) input.flaps = flaps;
    // the same ramp and curve as the keyboard input of the client
    const want = key(t, s.agl);
    const d = want - stick;
    stick += Math.sign(d) * Math.min(Math.abs(d), (want ? 3.6 : 6) * DT);
    const e = settings.input.expo;
    input.pitch = ((1 - e) * stick + e * stick ** 3) * settings.input.sensitivity;
    sim.setControls(assists.apply(input, DT));
    if (before) before(sim);
    sim.step();
    if (-s.verticalSpeed > result.worstSink) result.worstSink = -s.verticalSpeed;
    if (!result.touched && (s.floatsInWater > 0 || s.wheelsOnGround > 0)) {
      result.touched = true;
      result.touchSink = -s.verticalSpeed;
      result.touchKias = s.ias / KT;
      result.touchPitch = s.pitch;
      touchTime = t;
    }
    if (result.touched && (s.groundSpeed < 1 || t - touchTime > 40)) break;
  }
  const s = sim.getState();
  result.crashed = s.crashed;
  result.reason = s.crashReason;
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = loadData();
  const vagabond = readJson('data/aircraft/vagabond.json');
  const rows = [];
  for (const realism of [0, 35, 75])
    for (const flaps of [0, 3])
      for (const behaviour of Object.keys(BEHAVIOURS)) {
        const sim = createSim({ aircraft: vagabond });
        const r = flyBeginnerLanding({ sim, presets: data.presets, realism, behaviour, flaps, start: { altitude: 262, north: -3000 } });
        rows.push({
          realism,
          flaps,
          behaviour,
          touchdown: r.touched ? `${r.touchKias.toFixed(0)} kt, sink ${r.touchSink.toFixed(1)} m/s` : '-',
          worstSink: r.worstSink.toFixed(0),
          result: r.crashed ? r.reason : 'ok',
        });
      }
  console.table(rows);
}
