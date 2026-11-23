// Finds a place for a pier at every market that stands by the sea and writes it into
// data/economy.json (market.port = { north, east, headingDeg }: world coordinates, the heading looks
// from the sea to the land). The pier stands where the water is deep enough for a cargo boat, as
// near to the town (or the airfield) of the market as possible.
//   node tools/world/ports.mjs [depth=4]
import { readFileSync, writeFileSync } from 'node:fs';
import { generateIsland, sampleHeight, NO_GROUND } from '../../packages/client/src/world/terrain-gen.js';

const worldDef = JSON.parse(readFileSync('data/worlds/archipelago.json', 'utf8'));
const file = 'data/economy.json';
const eco = JSON.parse(readFileSync(file, 'utf8'));
const depth = Number(process.argv[2] || 4);

for (const market of eco.markets) {
  const island = worldDef.islands.find((i) => i.id === market.island || (i.airfields || []).some((a) => a.id === market.airfield));
  if (!island || island.type === 'floating') {
    delete market.port;
    continue;
  }
  const terrain = generateIsland(island);
  const at = (n, e) => sampleHeight(terrain.heights, terrain.size, terrain.grid, n, e);
  const town = (island.settlements || [])[0];
  const field = (island.airfields || [])[0];
  const from = town ? { north: town.north, east: town.east } : { north: field.runway.north, east: field.runway.east };
  let best = null;
  for (let a = 0; a < 48; a++) {
    const dn = Math.cos((a / 48) * Math.PI * 2);
    const de = Math.sin((a / 48) * Math.PI * 2);
    for (let d = 20; d < 3200; d += 10) {
      const h = at(from.north + dn * d, from.east + de * d);
      if (h === NO_GROUND) break;
      if (h > -depth) continue;
      // deep enough here: and still deep a little further out (not a hole in a lagoon)
      const further = at(from.north + dn * (d + 60), from.east + de * (d + 60));
      if (further !== NO_GROUND && further > -depth) continue;
      if (!best || d < best.d)
        best = {
          d,
          north: from.north + dn * d,
          east: from.east + de * d,
          headingDeg: Math.round(((Math.atan2(-de, -dn) * 180) / Math.PI + 360) % 360),
        };
      break;
    }
  }
  if (!best) {
    console.log(`${market.id}: no deep water found`);
    continue;
  }
  market.port = { north: Math.round(island.north + best.north), east: Math.round(island.east + best.east), headingDeg: best.headingDeg };
  console.log(`${market.id}: pier ${Math.round(best.d)} m from ${town ? town.name : 'the runway'}, looking ${best.headingDeg} deg`);
}
writeFileSync(file, JSON.stringify(eco, null, 2) + '\n');
