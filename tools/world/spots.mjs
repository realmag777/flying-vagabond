// Prints facts about the generated archipelago that are needed to place things by hand in the data
// files: the highest point of every island, the airfields, and flat dry spots near chosen places
// (for landing pads, settlements, fires).
//
//   node tools/world/spots.mjs                      overview of every island
//   node tools/world/spots.mjs stacks 0 0 600       flattest dry spot within 600 m of a point
//                                                   (island id, metres north and east of its centre)

import { readFileSync } from 'node:fs';
import { generateIsland, sampleHeight, NO_GROUND } from '../../packages/client/src/world/terrain-gen.js';
import { ArchipelagoWorld } from '../../packages/client/src/world/archipelago-world.js';

const worldDef = JSON.parse(readFileSync('data/worlds/archipelago.json', 'utf8'));
const world = new ArchipelagoWorld(worldDef);
const terrains = {};
for (const island of worldDef.islands) {
  terrains[island.id] = generateIsland(island);
  world.addIsland(island, terrains[island.id]);
}

// Height of the island's own ground (relative to its base) or NO_GROUND.
export const groundAt = (island, north, east) =>
  sampleHeight(terrains[island.id].heights, terrains[island.id].size, terrains[island.id].grid, north, east);

// The flattest dry spot within `reach` of a point: { north, east (island coordinates), height, slope }.
export function flatSpot(island, north, east, reach = 400, minHeight = 3, size = 24) {
  let best = null;
  for (let dn = -reach; dn <= reach; dn += 16)
    for (let de = -reach; de <= reach; de += 16) {
      if (dn * dn + de * de > reach * reach) continue;
      const n = north + dn;
      const e = east + de;
      const h = groundAt(island, n, e);
      if (h === NO_GROUND || h < minHeight) continue;
      let lo = h;
      let hi = h;
      let ok = true;
      for (const [a, b] of [
        [size, 0],
        [-size, 0],
        [0, size],
        [0, -size],
        [size, size],
        [-size, -size],
        [size, -size],
        [-size, size],
      ]) {
        const x = groundAt(island, n + a, e + b);
        if (x === NO_GROUND || x < minHeight) ok = false;
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      if (!ok) continue;
      const slope = hi - lo;
      // prefer flat, then close to the asked point
      const score = slope + Math.hypot(dn, de) * 0.002;
      if (!best || score < best.score) best = { north: n, east: e, height: h, slope, score };
    }
  return best;
}

if (process.argv[1] && process.argv[1].endsWith('spots.mjs')) {
  const [id, n, e, reach] = process.argv.slice(2);
  if (id) {
    const island = worldDef.islands.find((i) => i.id === id);
    const spot = flatSpot(island, Number(n || 0), Number(e || 0), Number(reach || 400));
    const base = island.altitude || 0;
    console.log(
      spot
        ? `${id}: island ${spot.north}, ${spot.east} -> world north ${island.north + spot.north}, east ${island.east + spot.east}, altitude ${(base + spot.height).toFixed(1)}, height spread ${spot.slope.toFixed(1)} m over 48 m`
        : `${id}: no flat dry spot there`,
    );
  } else {
    for (const island of worldDef.islands) {
      const t = terrains[island.id];
      let top = -Infinity;
      let topAt = [0, 0];
      const g1 = t.grid + 1;
      for (let j = 0; j <= t.grid; j += 2)
        for (let i = 0; i <= t.grid; i += 2) {
          const h = t.heights[j * g1 + i];
          if (h !== NO_GROUND && h > top) {
            top = h;
            topAt = [(j / t.grid - 0.5) * t.size, (i / t.grid - 0.5) * t.size];
          }
        }
      const fields = world.airfields
        .filter((a) => a.islandId === island.id)
        .map(
          (a) =>
            `${a.id} at N ${Math.round(a.runway.north)} E ${Math.round(a.runway.east)} hdg ${a.runway.headingDeg} len ${a.runway.length} elev ${a.elevation.toFixed(0)}`,
        );
      console.log(
        `${island.id.padEnd(9)} ${island.type.padEnd(8)} centre N ${island.north} E ${island.east} size ${island.size} base ${island.altitude || 0} | top ${top.toFixed(0)} m at island N ${topAt[0].toFixed(0)} E ${topAt[1].toFixed(0)} | ${fields.join('; ') || 'no airfield'}`,
      );
    }
  }
}
