// Prints places of the generated archipelago that suit hidden things (data/secrets.json): the summit
// of every island with the flattest spot near it, the capes (the land furthest to each side), and
// whether chosen points of the open sea are really far from any land.
//
//   node tools/world/secret-spots.mjs
//   node tools/world/secret-spots.mjs sea 9000 -12000        what is at a point of the world (north east)

import { readFileSync } from 'node:fs';
import { generateIsland, sampleHeight, NO_GROUND, CELL } from '../../packages/client/src/world/terrain-gen.js';
import { ArchipelagoWorld } from '../../packages/client/src/world/archipelago-world.js';

const worldDef = JSON.parse(readFileSync('data/worlds/archipelago.json', 'utf8'));
const world = new ArchipelagoWorld(worldDef);
const terrains = {};
for (const island of worldDef.islands) {
  terrains[island.id] = generateIsland(island);
  world.addIsland(island, terrains[island.id]);
}
const groundAt = (island, north, east) => sampleHeight(terrains[island.id].heights, terrains[island.id].size, terrains[island.id].grid, north, east);

if (process.argv[2] === 'sea') {
  const north = Number(process.argv[3]);
  const east = Number(process.argv[4]);
  const out = {};
  world.surface(north, east, out);
  const nearest = worldDef.islands
    .map((i) => ({ id: i.id, d: Math.round(Math.hypot(i.north - north, i.east - east) - i.size / 2) }))
    .sort((a, b) => a.d - b.d)[0];
  console.log({
    north,
    east,
    surface: out.type === 2 ? 'water' : 'land',
    height: +out.height.toFixed(1),
    seabed: +world.seabed(north, east).toFixed(1),
    nearest,
  });
  process.exit(0);
}

// The flattest spot within `reach` of a point of an island (island coordinates), at least `minHeight` high.
function flatNear(island, north, east, reach, minHeight, size = 12) {
  let best = null;
  for (let dn = -reach; dn <= reach; dn += CELL)
    for (let de = -reach; de <= reach; de += CELL) {
      const n = north + dn;
      const e = east + de;
      const h = groundAt(island, n, e);
      if (h === NO_GROUND || h < minHeight) continue;
      let lo = h;
      let hi = h;
      for (const [a, b] of [
        [size, 0],
        [-size, 0],
        [0, size],
        [0, -size],
      ]) {
        const x = groundAt(island, n + a, e + b);
        lo = Math.min(lo, x === NO_GROUND ? -100 : x);
        hi = Math.max(hi, x === NO_GROUND ? h : x);
      }
      const score = hi - lo + Math.hypot(dn, de) * 0.01 - h * 0.02;
      if (!best || score < best.score) best = { north: n, east: e, height: +h.toFixed(1), slope: +(hi - lo).toFixed(1), score };
    }
  return best;
}

for (const island of worldDef.islands) {
  const half = island.size / 2;
  const base = island.altitude || 0;
  let peak = { h: -1 };
  const capes = { north: null, south: null, east: null, west: null };
  for (let n = -half + CELL; n < half; n += CELL)
    for (let e = -half + CELL; e < half; e += CELL) {
      const h = groundAt(island, n, e);
      if (h === NO_GROUND || h < 2) continue;
      if (h > peak.h) peak = { north: n, east: e, h };
      if (!capes.north || n > capes.north.north) capes.north = { north: n, east: e, h };
      if (!capes.south || n < capes.south.north) capes.south = { north: n, east: e, h };
      if (!capes.east || e > capes.east.east) capes.east = { north: n, east: e, h };
      if (!capes.west || e < capes.west.east) capes.west = { north: n, east: e, h };
    }
  if (peak.h < 0) {
    console.log(`
${island.id} (${island.name}): no dry land`);
    continue;
  }
  const world0 = (p) => `world N ${island.north + p.north} E ${island.east + p.east} alt ${(base + (p.h ?? p.height)).toFixed(0)}`;
  console.log(`\n${island.id} (${island.name}), base ${base} m`);
  console.log(`  summit: ${world0(peak)}`);
  const flat = flatNear(island, peak.north, peak.east, 160, peak.h * 0.85);
  if (flat) console.log(`  flat spot near the summit: ${world0(flat)}, ${flat.slope} m of slope across 24 m`);
  for (const [side, p] of Object.entries(capes)) {
    const spot = flatNear(island, p.north, p.east, 120, 3);
    console.log(`  cape ${side}: ${world0(p)}` + (spot ? `; flat spot ${world0(spot)} (slope ${spot.slope})` : ''));
  }
}
