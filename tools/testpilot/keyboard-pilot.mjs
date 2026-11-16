// A crude "keyboard pilot": flies like a person holding arrow keys - the stick is either neutral or
// hard over, with the same ramp and curve as the real keyboard input of the client.
// Used to check how the assists feel: how often the stall warning sounds, how much the nose bobs.
//
//   node tools/testpilot/keyboard-pilot.mjs [--realism=35] [--aircraft=trainer]

import { createSim, loadData, readJson } from './load.mjs';
import { lineUp } from './maneuvers.mjs';
import { Assists, settingsForRealism, DT, KT } from '../../packages/flight-core/src/index.js';

const DEG = Math.PI / 180;

// Mimics packages/client/src/input/input.js for the pitch and roll keys.
class Keys {
  constructor(input) {
    this.s = { keyRate: 2.2, keyReturn: 3.5, ...input };
    this.pitch = 0;
    this.roll = 0;
  }
  step(pitchKey, rollKey) {
    const move = (value, target) => {
      const rate = target !== 0 ? this.s.keyRate : this.s.keyReturn;
      const d = target - value;
      const step = rate * DT;
      return Math.abs(d) <= step ? target : value + Math.sign(d) * step;
    };
    this.pitch = move(this.pitch, pitchKey);
    this.roll = move(this.roll, rollKey);
    const shape = (x) => ((1 - this.s.expo) * x + this.s.expo * x * x * x) * this.s.sensitivity;
    return { pitch: shape(this.pitch), roll: shape(this.roll) };
  }
}

// Flies a take-off, a climb, a level segment with turns and a descent. Returns statistics.
export function flyKeyboard({ realism = 35, aircraft = 'trainer', seconds = 150, log = null } = {}) {
  const data = loadData();
  const settings = settingsForRealism(data.presets, realism);
  const json = aircraft === 'trainer' ? data.aircraft : readJson(`data/aircraft/${aircraft}.json`);
  const sim = createSim({ aircraft: json, config: { ...settings.sim, turbulence: 0 } });
  const assists = new Assists(sim, data.airfield.runway);
  assists.setSettings(settings.assists);
  const keys = new Keys(settings.input);
  lineUp(sim);
  const rotate = (json.speeds?.rotate ?? 55 * KT) * 1;
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 1, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0 };
  const stats = { warningSeconds: 0, airborneSeconds: 0, maxBank: 0, crashed: false, pitchReversals: 0, maxAltitude: 0, minIasAirborne: Infinity };
  let lastPitchRate = 0;
  let targetAltitude = 0;
  const elevation = data.airfield.elevation || 0;
  for (let i = 0; i < seconds / DT; i++) {
    const s = sim.getState();
    const t = i * DT;
    if (s.crashed) {
      stats.crashed = true;
      stats.crashReason = s.crashReason;
      break;
    }
    const height = s.position.altitude - elevation;
    let pitchKey;
    let rollKey = 0;
    if (s.wheelsOnGround > 0) {
      pitchKey = s.ias > rotate ? 1 : 0;
    } else if (height < 250 && targetAltitude === 0) {
      // climb: a person holds "pull" while the nose is low, lets go when it is high enough
      pitchKey = s.pitch < 8 * DEG ? 1 : s.pitch > 12 * DEG ? -1 : 0;
    } else {
      // level off and hold the altitude roughly, by taps
      if (targetAltitude === 0) targetAltitude = s.position.altitude;
      const err = targetAltitude - s.position.altitude;
      const want = Math.max(-6, Math.min(6, err * 0.15)) * DEG + 2 * DEG;
      pitchKey = s.pitch < want - 1.5 * DEG ? 1 : s.pitch > want + 1.5 * DEG ? -1 : 0;
      // a turn left and a turn right in the middle of the flight
      const phase = Math.floor(t / 20) % 4;
      const bankWant = phase === 1 ? 25 * DEG : phase === 3 ? -25 * DEG : 0;
      rollKey = s.roll < bankWant - 4 * DEG ? 1 : s.roll > bankWant + 4 * DEG ? -1 : 0;
      input.throttle = 0.75;
    }
    const k = keys.step(pitchKey, rollKey);
    input.pitch = k.pitch;
    input.roll = k.roll;
    sim.setControls(assists.apply(input, DT));
    sim.step();
    if (s.wheelsOnGround === 0) {
      stats.airborneSeconds += DT;
      if (s.stallWarning) stats.warningSeconds += DT;
      stats.maxBank = Math.max(stats.maxBank, Math.abs(s.roll));
      stats.minIasAirborne = Math.min(stats.minIasAirborne, s.ias);
      const q = s.angularVelocity[1];
      if (Math.abs(q) > 0.03 && Math.sign(q) !== Math.sign(lastPitchRate) && lastPitchRate !== 0) stats.pitchReversals++;
      if (Math.abs(q) > 0.03) lastPitchRate = q;
    }
    stats.maxAltitude = Math.max(stats.maxAltitude, height);
    if (log && i % 240 === 0) log(s, input, assists);
  }
  stats.warningShare = stats.airborneSeconds ? stats.warningSeconds / stats.airborneSeconds : 0;
  return stats;
}

if (process.argv[1] && process.argv[1].endsWith('keyboard-pilot.mjs')) {
  const arg = (name, def) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.split('=')[1] : def;
  };
  const verbose = process.argv.includes('-v');
  for (const realism of String(arg('realism', '0,35,75')).split(',').map(Number)) {
    const st = flyKeyboard({
      realism,
      aircraft: arg('aircraft', 'trainer'),
      log: verbose
        ? (s, input, assists) =>
            console.log(
              s.time.toFixed(0).padStart(4),
              'cas',
              (s.ias / KT).toFixed(0).padStart(3),
              'alt',
              s.position.altitude.toFixed(0).padStart(4),
              'pitch',
              (s.pitch / DEG).toFixed(1).padStart(5),
              'alpha',
              (s.alpha / DEG).toFixed(1).padStart(5),
              'stick',
              input.pitch.toFixed(2),
              'trim',
              assists.autoTrim.toFixed(2),
              s.stallWarning ? 'WARN' : '',
            )
        : null,
    });
    console.log(
      `realism ${realism}: stall warning ${(st.warningShare * 100).toFixed(0)}% of the airborne time (${st.warningSeconds.toFixed(0)} s of ${st.airborneSeconds.toFixed(0)} s), pitch reversals ${st.pitchReversals}, max bank ${(st.maxBank / DEG).toFixed(0)} deg, max height ${st.maxAltitude.toFixed(0)} m, min speed ${(st.minIasAirborne / KT).toFixed(0)} kt${st.crashed ? ', CRASH: ' + st.crashReason : ''}`,
    );
  }
}
