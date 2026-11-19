// Measures a game aircraft with the test-pilot tools: stall, top speed, climb, roll, take-off,
// landing and the load factor of a full pull at several speeds.
//
//   node tools/aircraft/measure.mjs mule swift falcon

import { createSim, readJson } from '../testpilot/load.mjs';
import { measureStall, measureCruise, measureClimb, measureRoll } from '../testpilot/validation.mjs';
import { takeoff, landing } from '../testpilot/maneuvers.mjs';
import { trimSim, DT, KT, FPM } from '../../packages/flight-core/src/index.js';

const DEG = Math.PI / 180;

export function measureAircraft(json, { speedsKt } = {}) {
  const sim = createSim({ aircraft: json });
  const out = { id: json.id };
  const guard = (name, fn) => {
    try {
      out[name] = fn();
    } catch (error) {
      out[name] = 'failed: ' + error.message;
    }
  };
  const entry = json.speeds.approach * 1.35;
  guard('stallCleanKt', () => +(measureStall(sim, 0, entry) / KT).toFixed(1));
  guard('stallFlapsKt', () => +(measureStall(sim, json.controls.flapsDeg.length - 1, entry) / KT).toFixed(1));
  guard('topSpeedKt', () => +(measureCruise(createSim({ aircraft: json }), 30, 2, (json.limits.vne || 300) * 1.4) / KT).toFixed(0));
  guard('climbFpm', () => Math.round(measureClimb(sim).best.roc / FPM));
  const rollAt = speedsKt || [Math.round((json.speeds.cruise / KT) * 0.6), Math.round(json.speeds.cruise / KT)];
  guard('rollDegPerSec', () => rollAt.map((kt) => `${kt} kt: ${(measureRoll(sim, kt).peakRate / DEG).toFixed(0)}`).join(', '));
  guard('takeoff', () => {
    const to = takeoff(sim, { flaps: 1, liftoffCas: json.speeds.rotate * 1.02, climbCas: json.speeds.climb });
    return to.crashed ? 'CRASH ' + sim.getState().crashReason : `roll ${to.groundRoll.toFixed(0)} m`;
  });
  guard('landing', () => {
    const ld = landing(sim, { approachCas: json.speeds.approach });
    return ld.crashed ? 'CRASH ' + sim.getState().crashReason : `roll ${ld.groundRoll.toFixed(0)} m, sink ${ld.touchdownSink.toFixed(1)} m/s`;
  });
  guard('fullPullG', () => {
    const cruise = json.speeds.cruise / KT;
    return [0.5, 1, 1.6, 2.2]
      .map((f) => {
        const kt = Math.round(cruise * f);
        sim.reset();
        if (!trimSim(sim, { altitude: 1500, cas: kt * KT }).converged) return `${kt} kt: no trim`;
        let worst = 1;
        for (let i = 0; i < 3 / DT; i++) {
          sim.setControls({ pitch: 1 });
          sim.step();
          const g = sim.getState().loadFactor;
          if (g > worst) worst = g;
        }
        return `${kt} kt: ${worst.toFixed(1)}${sim.getState().crashed ? ' CRASH ' + sim.getState().crashReason : ''}`;
      })
      .join(', ');
  });
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('measure.mjs')) {
  for (const id of process.argv.slice(2)) console.log(JSON.stringify(measureAircraft(readJson(`data/aircraft/${id}.json`)), null, 1));
}
