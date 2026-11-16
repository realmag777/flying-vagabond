// Measures the cost of the physics step in Node (the browser figure is measured by the client later).
import { createSim } from './load.mjs';
import { trimSim, KT, DT } from '../../packages/flight-core/src/index.js';

function measure(label, prepare) {
  const sim = createSim({ config: { turbulence: 1 }, seed: 1 });
  prepare(sim);
  for (let i = 0; i < 20000; i++) sim.step(); // warm-up for the JIT
  prepare(sim);
  const steps = 240 * 120;
  const heap0 = process.memoryUsage().heapUsed;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < steps; i++) {
    sim.setControls({ pitch: sim.cPitch, roll: 0.1 * Math.sin(i * 0.01) });
    sim.step();
    sim.getState();
  }
  const ns = Number(process.hrtime.bigint() - t0);
  const heap1 = process.memoryUsage().heapUsed;
  const perStep = ns / steps / 1000;
  console.log(
    `${label}: ${perStep.toFixed(2)} us per step, ${((perStep * (1 / 60 / DT)) / 1000).toFixed(4)} ms per 60 Hz frame (${1 / 60 / DT} steps), heap growth ${((heap1 - heap0) / 1024).toFixed(0)} KiB over ${steps} steps`,
  );
}
measure('in flight, turbulence on', (sim) => trimSim(sim, { altitude: 1000, cas: 90 * KT }));
measure('on the ground, 3 wheels ', (sim) => {
  sim.reset();
  sim.setState({ north: 0, east: -400, altitude: sim.world.airfield.elevation + 1.3, heading: Math.PI / 2, pitch: 0.04, u: 0, v: 0, w: 0, rpm: 700 });
  sim.setControls({ parkingBrake: 1 });
});
