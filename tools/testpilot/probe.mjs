// Quick numbers for calibration: trims and simple runs. Not a test, just a developer probe.
import { createSim } from './load.mjs';
import { trimSim, KT, FPM, FT } from '../../packages/flight-core/src/index.js';

const sim = createSim();
const P_MAX = sim.ac.powerMax;
const row = (label, t) =>
  console.log(
    label.padEnd(24),
    t.converged ? 'ok' : 'NO',
    'alpha',
    (t.alpha * 57.3).toFixed(2),
    'cmd',
    t.pitchCommand.toFixed(3),
    'thr',
    t.throttle.toFixed(3),
    'rpm',
    t.rpm.toFixed(0),
    'gamma',
    (t.gamma * 57.3).toFixed(2),
    'CL',
    t.CL.toFixed(3),
    'CD',
    t.CD.toFixed(4),
    'P%',
    ((t.enginePower / P_MAX) * 100).toFixed(0),
    'T',
    t.thrust.toFixed(0),
  );

for (const kt of [110, 90, 74, 60, 56, 54, 53, 52, 51, 50]) row(`level ${kt} KCAS`, trimSim(sim, { altitude: 300, cas: kt * KT }));
for (const kt of [55, 50, 49, 48, 47, 46]) row(`level ${kt} flaps30`, trimSim(sim, { altitude: 300, cas: kt * KT, flaps: 3 }));
for (const kt of [62, 68, 73, 79, 85]) {
  const t = trimSim(sim, { altitude: 100, cas: kt * KT, throttle: 1 });
  row(`climb ${kt} KCAS`, t);
  console.log('   ROC fpm', ((t.tas * Math.sin(t.gamma)) / FPM).toFixed(0));
}
for (const kt of [50, 51, 52, 53, 54, 55, 56, 58]) row('idle ' + kt + ' KCAS clean', trimSim(sim, { altitude: 1500, cas: kt * KT, throttle: 0 }));
for (const kt of [44, 45, 46, 47, 48, 49, 50, 52]) row('idle ' + kt + ' KCAS flaps30', trimSim(sim, { altitude: 1500, cas: kt * KT, throttle: 0, flaps: 3 }));
for (const kt of [60, 65, 68, 72, 76, 80]) {
  const t = trimSim(sim, { altitude: 1500, cas: kt * KT, throttle: 0 });
  row(`glide ${kt} KCAS`, t);
  console.log('   L/D', (1 / Math.tan(-t.gamma)).toFixed(2));
}
for (const ft of [500, 4000, 8000]) {
  let lo = 40;
  let hi = 75;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const t = trimSim(sim, { altitude: ft * FT, tas: mid });
    if (!t.converged || t.enginePower / P_MAX > 0.75) hi = mid;
    else lo = mid;
  }
  row(`cruise 75% ${ft} ft`, trimSim(sim, { altitude: ft * FT, tas: lo }));
  console.log('   KTAS', (lo / KT).toFixed(1));
}
{
  let lo = 40;
  let hi = 80;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const t = trimSim(sim, { altitude: 30, tas: mid });
    if (!t.converged) hi = mid;
    else lo = mid;
  }
  console.log('max level speed, sea level, KTAS', (lo / KT).toFixed(1));
}
{
  sim.reset();
  sim.setState({ north: 0, east: -450, altitude: 1.35, heading: Math.PI / 2, pitch: 0, u: 0, v: 0, w: 0, rpm: 700 });
  sim.setControls({ parkingBrake: 1, throttle: 0 });
  sim.advance(5);
  let s = sim.getState();
  const loads = Array.from(s.gearLoad.subarray(0, 3)).map((x) => x.toFixed(0)).join(' ');
  console.log('idle rpm', s.rpm.toFixed(0), 'pitch deg', (s.pitch * 57.3).toFixed(2), 'alt', s.position.altitude.toFixed(3), 'loads', loads, 'gs', s.groundSpeed.toFixed(4), s.crashReason);
  sim.setControls({ throttle: 1 });
  sim.advance(8);
  s = sim.getState();
  console.log('static rpm', s.rpm.toFixed(0), 'thrust', s.thrust.toFixed(0), 'gs', s.groundSpeed.toFixed(4), s.crashReason, 'east', s.position.east.toFixed(3));
}
