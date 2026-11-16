// Node-side loader of the JSON data used by tests and the test pilot.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlightSim, createFlatWorld, makeSurfaceTable } from '../../packages/flight-core/src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

export function loadData() {
  return {
    aircraft: readJson('data/aircraft/trainer.json'),
    surfaces: readJson('data/surfaces.json'),
    airfield: readJson('data/airfields/home.json'),
    realistic: readJson('data/presets/realistic.json'),
  };
}

// A ready simulation on the flat home airfield with the realistic preset.
export function createSim(overrides = {}) {
  const data = loadData();
  const aircraft = overrides.aircraft ?? data.aircraft;
  const airfield = overrides.airfield ?? data.airfield;
  return new FlightSim({
    aircraft,
    surfaces: makeSurfaceTable(data.surfaces),
    world: createFlatWorld(airfield),
    config: { ...data.realistic, ...(overrides.config || {}) },
    seed: overrides.seed ?? 1,
  });
}
