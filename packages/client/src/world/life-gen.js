// Where the living things of an island are: herds of deer on the meadows (also high up on the
// benches of the mountains) and farms with a field, hay, a barn and a house near the settlements.
// Pure and deterministic: the same island gives the same herds and farms. The picture and the
// movement are in render/life.js.

import { sampleHeight, NO_GROUND, islandRects, CELL } from './terrain-gen.js';

function mulberry(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// Herds per landscape for an island of 8 km (scaled by the area of the island); `herds` in the world
// file overrides it.
const HERDS = { green: 9, floating: 5, volcano: 3, atoll: 0, desert: 0, snow: 2, rocks: 0, moon: 0, shoal: 0 };
const FARMS = { green: 4, floating: 1, volcano: 1, desert: 1 };

function makeProbe(island, terrain) {
  const { heights, size, grid, colors } = terrain;
  const half = size / 2;
  const rects = islandRects(island);
  const height = (n, e) => sampleHeight(heights, size, grid, n, e);
  const fieldDistance = (n, e) => {
    let best = Infinity;
    for (const r of rects) {
      const dn = n - r.n;
      const de = e - r.e;
      const along = Math.abs(dn * r.cos + de * r.sin) - r.halfLength;
      const across = Math.abs(-dn * r.sin + de * r.cos) - r.halfWidth;
      best = Math.min(best, Math.hypot(Math.max(along, 0), Math.max(across, 0)));
    }
    return best;
  };
  const forest = (n, e) => {
    const gi = Math.round((e + half) / CELL);
    const gj = Math.round((n + half) / CELL);
    if (gi < 0 || gj < 0 || gi > grid || gj > grid) return 0;
    return colors[(gj * (grid + 1) + gi) * 4 + 3] / 255;
  };
  // people and works the animals and the farms keep away from: [{ north, east, radius }]
  const busy = [
    ...(island.settlements || []).map((s) => ({ north: s.north, east: s.east, radius: (s.radius || 150) + (s.search || 0) * 0.5 })),
    ...(island.flats || []),
  ];
  const clearOf = (n, e, margin) => busy.every((b) => Math.hypot(n - b.north, e - b.east) > (b.radius || 100) + margin);
  // height spread over a rectangle; null where any of it is missing or wet
  const spread = (n, e, heading, length, width) => {
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    let lo = Infinity;
    let hi = -Infinity;
    for (let a = -1; a <= 1; a += 0.5)
      for (let b = -1; b <= 1; b += 1) {
        const h = height(n + c * a * (length / 2) - s * b * (width / 2), e + s * a * (length / 2) + c * b * (width / 2));
        if (h === NO_GROUND || h < 3) return null;
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    return hi - lo;
  };
  return { height, fieldDistance, forest, clearOf, spread, half };
}

// Returns [{ north, east (island coordinates), radius, high (on a mountain), animals: [{ north, east, phase, size, antlers }] }].
export function generateHerds(island, terrain) {
  const look = island.look || island.type;
  const wanted = island.herds ?? Math.round((HERDS[look] || 0) * (island.size / 8192) ** 2 + (island.mountains ? 3 : 0));
  if (!wanted) return [];
  const p = makeProbe(island, terrain);
  const rnd = mulberry((island.seed || 1) * 31 + 977);
  const massifs = island.mountains || [];
  const herds = [];
  const HIGH_TRIES = massifs.length ? 6000 : 0; // the benches are narrow: looking for them gets its own share of tries
  for (let attempt = 0; attempt < HIGH_TRIES + wanted * 400 && herds.length < wanted; attempt++) {
    // the first herds of an island with mountains live up on the benches
    const high = attempt < HIGH_TRIES && herds.length < 3;
    let north;
    let east;
    if (high) {
      const m = massifs[Math.floor(rnd() * massifs.length)];
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * m.radius;
      north = m.north + Math.cos(a) * r;
      east = m.east + Math.sin(a) * r;
    } else {
      north = (rnd() * 2 - 1) * p.half * 0.85;
      east = (rnd() * 2 - 1) * p.half * 0.85;
    }
    const h = p.height(north, east);
    if (h === NO_GROUND || h < 8 || (high && h < 140)) continue;
    // a meadow: level, not thick forest, away from the runway, the towns and the quarries, and from other herds
    const flat = high ? p.spread(north, east, 0, 44, 44) : p.spread(north, east, 0, 70, 70);
    if (flat === null || flat > (high ? 9 : 7)) continue;
    if (p.forest(north, east) > 0.75 && !high) continue;
    if (p.fieldDistance(north, east) < 320 || !p.clearOf(north, east, 120)) continue;
    if (herds.some((o) => Math.hypot(o.north - north, o.east - east) < (high ? 260 : 420))) continue;
    const count = 4 + Math.floor(rnd() * 5);
    const animals = [];
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = high ? 4 + rnd() * 14 : 6 + rnd() * 26;
      animals.push({ north: north + Math.cos(a) * r, east: east + Math.sin(a) * r, phase: rnd(), size: 0.85 + rnd() * 0.3, antlers: rnd() < 0.4 });
    }
    herds.push({ north, east, radius: 34, high, animals });
  }
  return herds;
}

// Returns [{ north, east, heading (rad, the rows of the field run along it), length, width, rows,
//            barn: { north, east }, house: { north, east, tone }, bales: [{ north, east }], cows: [...] }].
export function generateFarms(island, terrain) {
  const look = island.look || island.type;
  const wanted = island.farms ?? Math.round((FARMS[look] || 0) * Math.min(1, island.size / 6000));
  if (!wanted) return [];
  const p = makeProbe(island, terrain);
  const rnd = mulberry((island.seed || 1) * 57 + 4421);
  const towns = island.settlements || [];
  const fields = island.airfields || [];
  const anchors = towns.length ? towns : fields.map((f) => ({ north: f.runway.north, east: f.runway.east, radius: 200 }));
  if (!anchors.length) return [];
  const LENGTH = 130;
  const WIDTH = 84;
  const farms = [];
  for (let attempt = 0; attempt < wanted * 900 && farms.length < wanted; attempt++) {
    const anchor = anchors[Math.floor(rnd() * anchors.length)];
    const a = rnd() * Math.PI * 2;
    const r = (anchor.radius || 150) + 260 + rnd() * 1300;
    const north = anchor.north + Math.cos(a) * r;
    const east = anchor.east + Math.sin(a) * r;
    const heading = rnd() * Math.PI;
    // the field and the yard beside it must be nearly level
    const slope = p.spread(north, east, heading, LENGTH + 20, WIDTH + 70);
    if (slope === null || slope > 5.5) continue;
    if (p.fieldDistance(north, east) < 260 || !p.clearOf(north, east, 150)) continue;
    if (farms.some((o) => Math.hypot(o.north - north, o.east - east) < 380)) continue;
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    const at = (along, right) => ({ north: north + c * along - s * right, east: east + s * along + c * right });
    const rows = 12;
    const bales = [];
    for (let i = 0; i < 9; i++) bales.push(at((rnd() - 0.5) * LENGTH * 0.85, (Math.floor(rnd() * rows) + 0.5 - rows / 2) * (WIDTH / rows)));
    const cows = [];
    const pasture = at(-LENGTH * 0.1, WIDTH / 2 + 62);
    for (let i = 0; i < 5; i++) {
      const b = rnd() * Math.PI * 2;
      const d = 4 + rnd() * 16;
      cows.push({
        north: pasture.north + Math.cos(b) * d,
        east: pasture.east + Math.sin(b) * d,
        phase: rnd(),
        size: 1.05 + rnd() * 0.2,
        antlers: false,
      });
    }
    farms.push({
      north,
      east,
      heading,
      length: LENGTH,
      width: WIDTH,
      rows,
      crop: Math.floor(rnd() * 3),
      barn: at(LENGTH * 0.28, WIDTH / 2 + 26),
      house: { ...at(-LENGTH * 0.3, WIDTH / 2 + 24), tone: Math.floor(rnd() * 6) },
      bales,
      cows,
      seed: Math.floor(rnd() * 1e6),
    });
  }
  return farms;
}
