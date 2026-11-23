// Looks for springs on an island from which the water makes the tallest falls.
//   node tools/world/waterfall-spots.mjs <island id> [how many=8]
// Prints the best springs (metres from the centre of the island) with what the stream does.
import { readFileSync } from 'node:fs';
import { generateIsland, sampleHeight, NO_GROUND } from '../../packages/client/src/world/terrain-gen.js';
import { traceWaterfall, fallsOf } from '../../packages/client/src/world/waterfall-gen.js';

const world = JSON.parse(readFileSync('data/worlds/archipelago.json', 'utf8'));
const island = world.islands.find((i) => i.id === process.argv[2]);
if (!island) throw new Error('usage: waterfall-spots.mjs <island id> [count]');
const count = Number(process.argv[3] || 8);
const terrain = generateIsland(island);
const found = [];
for (const m of island.mountains || []) {
  for (let n = m.north - m.radius; n <= m.north + m.radius; n += 40)
    for (let e = m.east - m.radius; e <= m.east + m.radius; e += 40) {
      const h = sampleHeight(terrain.heights, terrain.size, terrain.grid, n, e);
      if (h === NO_GROUND || h < 120) continue;
      const stream = traceWaterfall(terrain, { north: n, east: e });
      if (!stream) continue;
      const falls = fallsOf(stream);
      if (!falls.length) continue;
      const tallest = Math.max(...falls.map((f) => f.height));
      const end = stream.points[stream.points.length - 1];
      // a short stream with one tall fall that reaches the sea or the lowland is what we want
      const score = tallest * 2 + stream.fallen - stream.points.length * 0.4 + (stream.reachesSea ? 80 : 0);
      found.push({
        north: n,
        east: e,
        height: Math.round(h),
        tallest: Math.round(tallest),
        falls: falls.length,
        fallen: Math.round(stream.fallen),
        length: Math.round(end.along),
        sea: stream.reachesSea,
        end: [Math.round(end.north), Math.round(end.east), Math.round(end.height)],
        score,
      });
    }
}
found.sort((a, b) => b.score - a.score);
// not two springs of the same stream: keep the best within 350 m of each other's ends
const kept = [];
for (const f of found) {
  if (kept.some((k) => Math.hypot(k.end[0] - f.end[0], k.end[1] - f.end[1]) < 350 || Math.hypot(k.north - f.north, k.east - f.east) < 300)) continue;
  kept.push(f);
  if (kept.length >= count) break;
}
for (const f of kept)
  console.log(
    `spring N ${f.north} E ${f.east} at ${f.height} m: tallest fall ${f.tallest} m, ${f.falls} falls, ${f.fallen} m of falling in all, stream ${f.length} m, ends at N ${f.end[0]} E ${f.end[1]} h ${f.end[2]}${f.sea ? ' (the sea)' : ''}`,
  );
