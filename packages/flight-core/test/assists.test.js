import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, loadData } from '../../../tools/testpilot/load.mjs';
import { lineUp } from '../../../tools/testpilot/maneuvers.mjs';
import { Assists, settingsForRealism, trimSim, DT, KT } from '../src/index.js';

const DEG = Math.PI / 180;
const data = loadData();

// A simulation with the assists and core settings of a realism value.
function setup(realism, simOverrides = {}) {
  const s = settingsForRealism(data.presets, realism);
  const sim = createSim({ config: { ...s.sim, turbulence: 0, ...simOverrides } });
  const assists = new Assists(sim, data.airfield.runway);
  assists.setSettings(s.assists);
  return { sim, assists, settings: s };
}

// Runs the simulation with the pilot inputs returned by `pilot(state, time)`.
function fly(sim, assists, seconds, pilot) {
  const input = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttle: sim.cThrottle,
    flaps: sim.cFlap,
    brakeLeft: 0,
    brakeRight: 0,
    parkingBrake: 0,
    trim: sim.cTrim,
  };
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    Object.assign(input, pilot(s, i * DT) || {});
    sim.setControls(assists.apply(input, DT));
    sim.step();
  }
  return sim.getState();
}

test('the realism value reproduces the presets and blends between them', () => {
  for (const preset of data.presets) {
    const s = settingsForRealism(data.presets, preset.realism);
    assert.deepEqual(s.assists, preset.assists, preset.id);
    assert.deepEqual(s.sim, preset.sim, preset.id);
  }
  const mid = settingsForRealism(data.presets, 55);
  const easy = data.presets.find((p) => p.id === 'easy');
  const realistic = data.presets.find((p) => p.id === 'realistic');
  assert.ok(mid.sim.propEffects > easy.sim.propEffects && mid.sim.propEffects < realistic.sim.propEffects);
  assert.ok(mid.assists.pitchDamper < easy.assists.pitchDamper && mid.assists.pitchDamper > realistic.assists.pitchDamper);
  const hardcore = settingsForRealism(data.presets, 100);
  assert.ok(
    Object.values(hardcore.assists).every((v) => v === 0),
    'no assists at realism 100',
  );
});

test('arcade: a take-off with only "full throttle and pull" stays on the runway and climbs with wings level', () => {
  const { sim, assists } = setup(0);
  lineUp(sim);
  let maxCross = 0;
  let maxBank = 0;
  const end = fly(sim, assists, 45, (s) => {
    if (s.wheelsOnGround > 0) maxCross = Math.max(maxCross, Math.abs(s.position.north));
    else maxBank = Math.max(maxBank, Math.abs(s.roll));
    // a keyboard pilot: the stick is either neutral or fully back, no rudder, no aileron
    return { throttle: 1, pitch: s.ias > 55 * KT ? 1 : 0 };
  });
  assert.equal(end.crashed, false, end.crashReason);
  assert.ok(maxCross < 5, `left the centre line by ${maxCross.toFixed(1)} m`);
  assert.ok(maxBank < 12 * DEG, `bank reached ${(maxBank / DEG).toFixed(1)} deg`);
  assert.ok(end.agl > 40, `climbed only ${end.agl.toFixed(0)} m`);
});

test('the same crude take-off without assists ends badly (so the assists are doing the work)', () => {
  const { sim, assists } = setup(100);
  lineUp(sim);
  let maxBank = 0;
  const end = fly(sim, assists, 45, (s) => {
    maxBank = Math.max(maxBank, Math.abs(s.roll));
    return { throttle: 1, pitch: s.ias > 55 * KT ? 1 : 0 };
  });
  assert.ok(end.crashed || maxBank > 30 * DEG, 'expected a crash or a large bank');
});

test('angle-of-attack limiter: full aft stick does not stall the aircraft', () => {
  const holdFullAft = (realism) => {
    const { sim, assists } = setup(realism);
    trimSim(sim, { altitude: 1500, cas: 70 * KT, throttle: 0 });
    let maxAlpha = 0;
    fly(sim, assists, 25, (s) => {
      maxAlpha = Math.max(maxAlpha, s.alpha);
      return { pitch: 1, throttle: 0 };
    });
    return maxAlpha;
  };
  const stallAlpha = 0.28;
  assert.ok(holdFullAft(0) < stallAlpha - 0.03, 'arcade stays below the stall angle');
  assert.ok(holdFullAft(100) > stallAlpha, 'without the limiter the same input stalls');
});

test('wing leveller returns the aircraft to level flight hands-off', () => {
  const { sim, assists } = setup(0);
  trimSim(sim, { altitude: 1000, cas: 90 * KT });
  sim.setEuler(40 * DEG, sim.getState().pitch, 0);
  const end = fly(sim, assists, 8, () => ({}));
  assert.ok(Math.abs(end.roll) < 5 * DEG, `bank after 8 s: ${(end.roll / DEG).toFixed(1)} deg`);
});

test('auto-coordination keeps the slip small in an aileron-only turn', () => {
  const maxSlip = (realism) => {
    const { sim, assists } = setup(realism, { propEffects: 1 });
    assists.setSettings({ wingLeveler: 0, rollDamper: 0 });
    trimSim(sim, { altitude: 1000, cas: 80 * KT });
    let slip = 0;
    fly(sim, assists, 6, (s, t) => {
      if (t > 0.5) slip = Math.max(slip, Math.abs(s.beta));
      return { roll: t < 2 ? 0.6 : t < 4 ? -0.6 : 0 };
    });
    return slip;
  };
  const assisted = maxSlip(0);
  const raw = maxSlip(100);
  assert.ok(assisted < raw * 0.6, `slip with assist ${(assisted / DEG).toFixed(2)} deg, without ${(raw / DEG).toFixed(2)} deg`);
});

test('pitch hold: after the stick is released the aircraft keeps its attitude', () => {
  const { sim, assists } = setup(35);
  trimSim(sim, { altitude: 1000, cas: 90 * KT });
  fly(sim, assists, 2, () => ({ pitch: 0.08 }));
  const released = sim.getState().pitch;
  let min = Infinity;
  let max = -Infinity;
  let warning = 0;
  fly(sim, assists, 30, (s) => {
    min = Math.min(min, s.pitch);
    max = Math.max(max, s.pitch);
    if (s.stallWarning) warning++;
    return { pitch: 0 };
  });
  assert.equal(warning, 0, 'the stall warning must stay silent');
  assert.ok(released > 4 * DEG, 'the input raised the nose');
  assert.ok(max - min < 2.5 * DEG, `pitch wanders by ${((max - min) / DEG).toFixed(1)} deg`);
  assert.ok(Math.abs(sim.getState().pitch - released) < 2.5 * DEG, 'the attitude at release is kept');
});

test('pitch hold after a violent pull: the nose comes down to a safe attitude and stays there', () => {
  const { sim, assists } = setup(35);
  trimSim(sim, { altitude: 1000, cas: 90 * KT });
  // three seconds of a hard pull at cruise power: 25 degrees nose up, which the engine cannot sustain
  fly(sim, assists, 3, () => ({ pitch: 0.3 }));
  assert.ok(sim.getState().pitch > 20 * DEG);
  let warning = 0;
  fly(sim, assists, 25, (s) => {
    if (s.stallWarning) warning++;
    return { pitch: 0 };
  });
  let min = Infinity;
  let max = -Infinity;
  const end = fly(sim, assists, 30, (s) => {
    min = Math.min(min, s.pitch);
    max = Math.max(max, s.pitch);
    if (s.stallWarning) warning++;
    return { pitch: 0 };
  });
  assert.equal(end.crashed, false);
  assert.equal(warning, 0, 'no stall warning at any moment');
  assert.ok(max - min < 2 * DEG, `after settling the pitch still swings by ${((max - min) / DEG).toFixed(1)} deg`);
  assert.ok(Math.abs(end.verticalSpeed) < 1.5, `ends in about level flight, vertical speed ${end.verticalSpeed.toFixed(1)} m/s`);
  assert.ok(end.ias > 65 * KT, 'with a healthy speed');
});

test('a beginner who holds "pull" after take-off and then lets go: no warning buzz, no porpoising', () => {
  // This is the exact complaint from the first play test: the old auto-trim wound itself up to the
  // stop, the aircraft hung on the edge of the stall with the horn on and bobbed up and down.
  for (const realism of [0, 35]) {
    const { sim, assists } = setup(realism);
    lineUp(sim);
    let liftOff = -1;
    let warning = 0;
    let airborne = 0;
    let min = Infinity;
    let max = -Infinity;
    const end = fly(sim, assists, 110, (s) => {
      if (s.wheelsOnGround === 0 && liftOff < 0) liftOff = s.time;
      if (s.wheelsOnGround === 0) {
        airborne++;
        if (s.stallWarning) warning++;
        if (liftOff > 0 && s.time - liftOff > 30) {
          min = Math.min(min, s.pitch);
          max = Math.max(max, s.pitch);
        }
      }
      const hold = s.ias > 55 * KT && (liftOff < 0 || s.time - liftOff < 12);
      return { throttle: 1, pitch: hold ? 0.8 : 0 };
    });
    assert.equal(end.crashed, false, end.crashReason);
    assert.ok(warning / airborne < 0.03, `realism ${realism}: stall warning ${((warning / airborne) * 100).toFixed(1)}% of the airborne time`);
    assert.ok(max - min < 3 * DEG, `realism ${realism}: pitch keeps swinging by ${((max - min) / DEG).toFixed(1)} deg`);
    assert.ok(end.verticalSpeed > 1.5, `realism ${realism}: steady climb, got ${end.verticalSpeed.toFixed(1)} m/s`);
  }
});

test('angle-of-attack limiter also holds against the trim, not only against the stick', () => {
  const { sim, assists } = setup(0);
  trimSim(sim, { altitude: 1500, cas: 70 * KT, throttle: 0 });
  let maxAlpha = 0;
  // full nose-up trim and full aft stick together
  fly(sim, assists, 25, (s) => {
    maxAlpha = Math.max(maxAlpha, s.alpha);
    return { pitch: 1, trim: 1, throttle: 0 };
  });
  assert.ok(maxAlpha < sim.ac.stallWarningAlpha + 0.01, `angle of attack reached ${(maxAlpha / DEG).toFixed(1)} deg`);
});

test('assists are deterministic and their state can be saved', () => {
  const run = () => {
    const { sim, assists } = setup(35, { turbulence: 0.5 });
    trimSim(sim, { altitude: 1000, cas: 90 * KT });
    fly(sim, assists, 10, (s, t) => ({ pitch: 0.2 * Math.sin(t), roll: 0.3 * Math.sin(t * 0.7) }));
    return JSON.stringify([sim.serialize(), assists.serialize()]);
  };
  assert.equal(run(), run());
});
