// Measures the top speed of every craft of the shop in level flight (or on the water for the boat)
// and writes it into data/shop.json as "topSpeedKmh" - the number the hangar shows.
//
//   node tools/aircraft/top-speed.mjs          measure and write
//   node tools/aircraft/top-speed.mjs --check  only print

import { readFileSync, writeFileSync } from 'node:fs';
import { createSim, loadData, readJson } from '../testpilot/load.mjs';
import { measureCruise } from '../testpilot/validation.mjs';
import { Assists, settingsForRealism, DT } from '../../packages/flight-core/src/index.js';

const data = loadData();
const SEA_NORTH = 7000; // the flat test world is water out there

// Flies with constant pilot inputs through the assists of the "easy" preset; returns the last state.
function run(json, start, input, seconds) {
  const settings = settingsForRealism(data.presets, 35);
  const sim = createSim({ aircraft: json, config: { ...settings.sim, turbulence: 0 } });
  const assists = new Assists(sim);
  assists.setSettings(settings.assists);
  sim.setState({ east: 0, heading: 0, pitch: 0, roll: 0, u: 0, v: 0, w: 0, ...start });
  sim.setControls({ throttle: input.throttle });
  sim.snapControls();
  const pilot = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0, ...input };
  let best = 0;
  for (let i = 0; i < seconds / DT; i++) {
    sim.setControls(assists.apply(pilot, DT));
    sim.step();
    const s = sim.getState();
    if (s.crashed) throw new Error(`${json.id}: crashed (${s.crashReason})`);
    if (i > (seconds - 5) / DT) best = Math.max(best, s.groundSpeed);
  }
  return best;
}

export function topSpeed(json) {
  if (json.hull) return run(json, { north: SEA_NORTH, altitude: 0, rpm: 0 }, { throttle: 1 }, 40);
  if (json.rotor) {
    // lever a little above the middle (the height is held), stick fully forward
    const ground = data.airfield.elevation || 0;
    return run(json, { north: 0, altitude: ground + json.geometry.standHeight + 150, rpm: 400 }, { throttle: 0.6, pitch: -1 }, 50);
  }
  // a wing: the fastest level flight the engine can hold near the ground
  return measureCruise(createSim({ aircraft: json }), 30, 2, (json.limits.vne || 300) * 1.4);
}

const file = 'data/shop.json';
const shop = JSON.parse(readFileSync(file, 'utf8'));
for (const item of shop.aircraft) {
  const json = readJson(`data/aircraft/${item.id}.json`);
  const kmh = Math.round((topSpeed(json) * 3.6) / 5) * 5;
  console.log(`${item.id.padEnd(10)} ${kmh} km/h` + (item.topSpeedKmh && item.topSpeedKmh !== kmh ? ` (was ${item.topSpeedKmh})` : ''));
  item.topSpeedKmh = kmh;
}
if (!process.argv.includes('--check')) writeFileSync(file, JSON.stringify(shop, null, 2) + '\n');
