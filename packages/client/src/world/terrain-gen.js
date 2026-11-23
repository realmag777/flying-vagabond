// Procedural island generator. Pure and deterministic: no DOM, no three.js, no Math.random.
// Runs in a Web Worker in the game and directly in Node for tests.
//
// An island is described by data (see data/worlds/*.json): where it is, how big, which landscape
// recipe, which airfields, and - for islands in the air - at which altitude it floats.
//
// Island frame: north / east in metres relative to the island centre.
// Heightmap sample (i, j) lies at east = i * CELL - size / 2, north = j * CELL - size / 2.
// Heights are metres above the island base: sea level for ordinary islands, the island altitude
// for floating ones. NO_GROUND marks "nothing here" (outside the rim of a floating island).

export const CELL = 8; // metres per heightmap cell
export const NO_GROUND = -10000;

function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, octaves, seed) {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x, z, seed + o * 1013);
    norm += amp;
    x *= 2.03;
    z *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rectangles of an island's airfields (runway, taxiway, apron) in island coordinates.
// surface: 'asphalt' | 'grass' | 'sand' | 'snow'; kind: 'runway' | 'paved'.
export function islandRects(island) {
  const out = [];
  for (const airfield of island.airfields || []) {
    const make = (def, kind) => {
      const a = (def.headingDeg * Math.PI) / 180;
      return {
        n: def.north,
        e: def.east,
        cos: Math.cos(a),
        sin: Math.sin(a),
        halfLength: def.length / 2,
        halfWidth: def.width / 2,
        kind,
        surface: def.surface || 'asphalt',
        elevation: airfield.elevation || 0,
      };
    };
    out.push(make(airfield.runway, 'runway'));
    for (const p of airfield.pavedAreas || []) out.push(make(p, 'paved'));
  }
  return out;
}

// Distance (m) from a point to the nearest airfield rectangle and that rectangle's elevation.
function nearestField(rects, north, east, out) {
  let best = Infinity;
  let elevation = 0;
  for (const r of rects) {
    const dn = north - r.n;
    const de = east - r.e;
    const along = Math.abs(dn * r.cos + de * r.sin) - r.halfLength;
    const across = Math.abs(-dn * r.sin + de * r.cos) - r.halfWidth;
    const d = Math.hypot(Math.max(along, 0), Math.max(across, 0));
    if (d < best) {
      best = d;
      elevation = r.elevation;
    }
  }
  out.distance = best;
  out.elevation = elevation;
}

// ---------- landscape recipes: height of the natural terrain at a point ----------
// Each returns metres above the island base; `field` is the distance to the nearest airfield.
const RECIPES = {
  // rolling green hills, forests, beaches (the home island)
  green(n, e, size, seed, field) {
    const k = size / 8192;
    const dn = n - 700 * k;
    const de = e - 150 * k;
    const r = Math.hypot(dn, de * 0.85) + (fbm(e / 1100, n / 1100, 4, seed + 7) - 0.5) * 1500 * k;
    const land = 1 - smoothstep(1500 * k, 3300 * k, r);
    const hillGain = smoothstep(350, 2200, field);
    const hills = Math.pow(fbm(e / 1700 + 3.1, n / 1700 + 1.7, 6, seed), 1.7) * 620 * hillGain;
    const rolling = (fbm(e / 260, n / 260, 4, seed + 31) - 0.5) * 14 * smoothstep(120, 600, field);
    return (16 + hills + rolling) * land - 28 * (1 - land);
  },
  // dunes and a flat-topped mesa
  desert(n, e, size, seed, field) {
    const r = Math.hypot(n, e * 0.8) + (fbm(e / 900, n / 900, 4, seed + 7) - 0.5) * 1100;
    const land = 1 - smoothstep(size * 0.2, size * 0.4, r);
    const ridge = Math.abs(fbm(e / 240 + n / 900, n / 700, 4, seed + 3) - 0.5) * 2;
    const dunes = (1 - ridge) * (1 - ridge) * 26 * smoothstep(80, 400, field);
    const mesaNoise = fbm(e / 1300 + 5, n / 1300 + 2, 4, seed + 11);
    const mesa = smoothstep(0.56, 0.6, mesaNoise) * 150 * smoothstep(500, 1100, field);
    const terraces = smoothstep(0.66, 0.69, mesaNoise) * 70 * smoothstep(500, 1100, field);
    return (7 + dunes + mesa + terraces) * land - 26 * (1 - land);
  },
  // one steep cone with a crater, lava inside
  volcano(n, e, size, seed, field) {
    const dn = n + size * 0.08;
    const de = e - size * 0.05;
    const rc = Math.hypot(dn, de);
    const r = Math.hypot(n, e) + (fbm(e / 800, n / 800, 4, seed + 7) - 0.5) * 900;
    const land = 1 - smoothstep(size * 0.24, size * 0.42, r);
    const cone = 940 * Math.pow(Math.max(0, 1 - rc / (size * 0.3)), 1.7);
    const crater = 230 * Math.exp(-(rc * rc) / (190 * 190));
    const ribs = (fbm(e / 180, n / 180, 4, seed + 5) - 0.5) * 110 * Math.min(1, cone / 300);
    const gain = smoothstep(150, 700, field);
    return (10 + (cone - crater + ribs) * gain + (fbm(e / 300, n / 300, 3, seed + 9) - 0.5) * 10 * gain) * land - 30 * (1 - land);
  },
  // jagged snowy mountains
  snow(n, e, size, seed, field) {
    const r = Math.hypot(n * 0.9, e) + (fbm(e / 1000, n / 1000, 4, seed + 7) - 0.5) * 1300;
    const land = 1 - smoothstep(size * 0.2, size * 0.41, r);
    const gain = smoothstep(250, 1500, field);
    const peaks = Math.pow(fbm(e / 1200 + 1.3, n / 1200 + 4.4, 7, seed), 1.35) * 1050 * gain;
    const rough = (fbm(e / 150, n / 150, 4, seed + 31) - 0.5) * 45 * gain;
    return (14 + peaks + rough) * land - 30 * (1 - land);
  },
  // a low ring of sand around a shallow lagoon
  atoll(n, e, size, seed) {
    const r = Math.hypot(n, e) + (fbm(e / 700, n / 700, 3, seed + 7) - 0.5) * 420;
    const ringRadius = size * 0.27;
    const width = size * 0.075;
    const offRing = Math.abs(r - ringRadius);
    const ring = 1 - smoothstep(width * 0.45, width, offRing);
    const bumps = fbm(e / 160, n / 160, 3, seed + 3) * 5;
    const lagoon = -2.2 - fbm(e / 400, n / 400, 3, seed + 13) * 2.5;
    const outside = -4 - 26 * smoothstep(0, 500, r - ringRadius - width);
    return ring * (3.2 + bumps) + (1 - ring) * (r < ringRadius ? lagoon : outside);
  },
  // a shoal: knee-deep water over white sand, a few sand bars, deep sea around - a place for a town on stilts
  shoal(n, e, size, seed) {
    const r = Math.hypot(n, e) + (fbm(e / 300, n / 300, 3, seed + 7) - 0.5) * 160;
    const bank = 1 - smoothstep(size * 0.16, size * 0.3, r);
    const ripples = (fbm(e / 60, n / 60, 3, seed + 3) - 0.5) * 0.5;
    const bars = smoothstep(0.62, 0.72, fbm(e / 170 + 4, n / 170 + 9, 3, seed + 13)) * 2.4 * smoothstep(size * 0.07, size * 0.12, r);
    return bank * (-0.75 + ripples + bars) + (1 - bank) * (-3 - 28 * smoothstep(0, size * 0.2, r - size * 0.2));
  },
  // a handful of sea stacks, no room for a runway
  rocks(n, e, size, seed) {
    const rnd = mulberry32(seed);
    let h = -26;
    for (let i = 0; i < 7; i++) {
      const cn = (rnd() - 0.5) * size * 0.6;
      const ce = (rnd() - 0.5) * size * 0.6;
      const radius = 70 + rnd() * 150;
      const top = 25 + rnd() * 95;
      const d = Math.hypot(n - cn, e - ce) + (fbm(e / 60, n / 60, 3, seed + i) - 0.5) * 50;
      const stack = top * Math.pow(Math.max(0, 1 - d / radius), 0.55) - 14 * Math.min(1, d / radius);
      if (stack > h) h = stack;
    }
    return h;
  },
  // the Moon: a round body, its top a plain pitted with craters (it uses the floating-island machinery)
  moon(n, e, size, seed, field) {
    const rim = size * 0.46;
    const r = Math.hypot(n, e);
    if (r > rim) return NO_GROUND;
    const gain = smoothstep(80, 420, field);
    let h = 30 + (fbm(e / 600, n / 600, 4, seed) - 0.5) * 60 * gain;
    // craters: a bowl with a raised rim, scattered by the seed
    const rnd = mulberry32(seed ^ 0x51ed270b);
    for (let i = 0; i < 46; i++) {
      const cn = (rnd() * 2 - 1) * rim * 0.9;
      const ce = (rnd() * 2 - 1) * rim * 0.9;
      const radius = 60 + rnd() * rnd() * 520;
      const d = Math.hypot(n - cn, e - ce) / radius;
      if (d < 1.5) {
        const depth = radius * 0.16 * gain;
        if (d < 1) h -= depth * (1 - d * d);
        h += depth * 0.3 * Math.exp(-((d - 1) * (d - 1)) / 0.03);
      }
    }
    // the surface curves away towards the edge
    return h - 380 * Math.pow(r / rim, 4);
  },
  // a slab of land in the air: a gentle top, nothing beyond the rim
  floating(n, e, size, seed, field) {
    const angle = Math.atan2(n, e);
    const rim = size * 0.4 * (0.82 + 0.3 * fbm(Math.cos(angle) * 1.6 + 3, Math.sin(angle) * 1.6 + 3, 3, seed + 7));
    const r = Math.hypot(n, e);
    if (r > rim) return NO_GROUND;
    const gain = smoothstep(60, 320, field);
    const knoll = Math.pow(fbm(e / 420 + 2, n / 420 + 5, 4, seed), 1.5) * 85 * gain;
    const rolling = (fbm(e / 110, n / 110, 3, seed + 31) - 0.5) * 9 * gain;
    // the rim sags a little, like the edge of a broken-off piece of land
    return 22 + knoll + rolling - 9 * smoothstep(rim * 0.82, rim, r);
  },
};

// ---------- mountains ----------
// A massif is listed in the world file: island.mountains = [{ north, east, radius, height, cliffs, step }]
// (metres from the centre of the island; cliffs 0..1 - how much of the slope is cut into rock walls
// with level benches between them; step - height of one wall). It is added on top of the recipe of
// the island, so every landscape can have mountains without a recipe of its own.
function massifHeight(n, e, m, seed) {
  const plain = Math.hypot(n - m.north, e - m.east) / m.radius;
  if (plain >= 1.26) return 0; // far outside: no noise is worth computing
  const wobble = (fbm(e / 700 + 11.3, n / 700 + 5.9, 3, seed + 201) - 0.5) * 0.5;
  const d = plain + wobble;
  if (d >= 1) return 0;
  const dome = Math.pow(1 - d * d, 1.15);
  // sharp crests: the folds of a noise field
  const scale = m.radius * 0.6;
  const fold = 1 - Math.abs(2 * fbm(e / scale + 3.7, n / scale + 9.1, 5, seed + 211) - 1);
  let h = dome * (0.42 + 0.58 * fold * fold) * m.height;
  const cliffs = m.cliffs || 0;
  if (cliffs > 0) {
    // the slope is cut into steps: a near-vertical wall, then a bench; the edges wander
    const step = m.step || 150;
    const warp = (fbm(e / 260 + 1.3, n / 260 + 7.7, 3, seed + 223) - 0.5) * step * 0.7;
    const q = (h + warp) / step;
    const whole = Math.floor(q);
    const stepped = Math.max(0, (whole + smoothstep(0.4, 0.6, q - whole)) * step - warp);
    h += (stepped - h) * cliffs;
  }
  // broken rock: small relief that grows with the height
  h += (fbm(e / 55, n / 55, 3, seed + 229) - 0.5) * 16 * Math.min(1, h / 120);
  return h > 0 ? h : 0;
}

// Height all the massifs of an island add at a point. field: distance to the nearest airfield;
// flats: places that must stay level ([{ north, east, radius }]: settlements, quarries);
// base: height of the land before the mountains (they do not rise out of the sea).
function mountainsAt(n, e, massifs, seed, field, flats, base) {
  let h = 0;
  for (let i = 0; i < massifs.length; i++) h = Math.max(h, massifHeight(n, e, massifs[i], seed + i * 37));
  if (h <= 0) return 0;
  let keep = smoothstep(260, 900, field) * smoothstep(1.5, 14, base);
  for (let i = 0; i < flats.length && keep > 0; i++) {
    const f = flats[i];
    keep *= smoothstep(f.radius, f.radius + 350, Math.hypot(n - f.north, e - f.east));
  }
  return h * keep;
}

// Thickness of a floating island under a point (0 outside the rim).
function floatingThickness(n, e, size, seed, look) {
  if (look === 'moon') {
    // the lower half of a ball
    const rim = size * 0.46;
    const k = Math.hypot(n, e) / rim;
    return k >= 1 ? 0 : Math.sqrt(1 - k * k) * rim;
  }
  const angle = Math.atan2(n, e);
  const rim = size * 0.4 * (0.82 + 0.3 * fbm(Math.cos(angle) * 1.6 + 3, Math.sin(angle) * 1.6 + 3, 3, seed + 7));
  const r = Math.hypot(n, e);
  if (r > rim) return 0;
  const t = 1 - (r / rim) * (r / rim);
  return Math.pow(t, 0.62) * size * 0.2 * (0.65 + 0.7 * fbm(e / 140, n / 140, 4, seed + 77));
}

// ---------- colours ----------
const PALETTES = {
  green: {
    beach: [0.84, 0.78, 0.58],
    low: [0.3, 0.47, 0.19],
    high: [0.26, 0.42, 0.18],
    rock: [0.56, 0.49, 0.41],
    alpine: [0.43, 0.52, 0.24],
    rockLine: 380,
    tint: [0.12, 0.14, 0.06],
  },
  desert: {
    beach: [0.9, 0.82, 0.62],
    low: [0.87, 0.74, 0.5],
    high: [0.74, 0.55, 0.37],
    rock: [0.62, 0.42, 0.29],
    rockLine: 90,
    tint: [0.08, 0.07, 0.05],
  },
  volcano: {
    beach: [0.24, 0.23, 0.23],
    low: [0.2, 0.37, 0.17],
    high: [0.33, 0.21, 0.17],
    rock: [0.17, 0.16, 0.17],
    rockLine: 260,
    tint: [0.07, 0.07, 0.05],
  },
  snow: {
    beach: [0.62, 0.66, 0.68],
    low: [0.5, 0.56, 0.52],
    high: [0.93, 0.95, 0.98],
    rock: [0.4, 0.42, 0.47],
    rockLine: 5000,
    tint: [0.05, 0.05, 0.05],
  },
  atoll: {
    beach: [0.93, 0.87, 0.67],
    low: [0.32, 0.55, 0.22],
    high: [0.3, 0.5, 0.2],
    rock: [0.6, 0.58, 0.5],
    rockLine: 5000,
    tint: [0.1, 0.12, 0.05],
  },
  moon: {
    beach: [0.5, 0.5, 0.52],
    low: [0.56, 0.56, 0.58],
    high: [0.66, 0.66, 0.68],
    rock: [0.42, 0.42, 0.45],
    rockLine: 5000,
    tint: [0.06, 0.06, 0.06],
  },
  shoal: {
    beach: [0.95, 0.92, 0.78],
    low: [0.93, 0.9, 0.74],
    high: [0.9, 0.86, 0.7],
    rock: [0.7, 0.68, 0.6],
    rockLine: 5000,
    tint: [0.04, 0.04, 0.03],
  },
  rocks: { beach: [0.5, 0.5, 0.48], low: [0.46, 0.46, 0.44], high: [0.52, 0.52, 0.5], rock: [0.38, 0.38, 0.38], rockLine: 60, tint: [0.1, 0.1, 0.1] },
  floating: {
    beach: [0.45, 0.42, 0.36],
    low: [0.33, 0.56, 0.22],
    high: [0.3, 0.5, 0.24],
    rock: [0.42, 0.4, 0.38],
    rockLine: 5000,
    tint: [0.12, 0.14, 0.08],
  },
};

// How densely trees grow and how they are tinted, per landscape.
export const VEGETATION = {
  green: { density: 1, tint: [1, 1, 1] },
  desert: { density: 0.05, tint: [1.25, 1.15, 0.6] },
  volcano: { density: 0.5, tint: [0.8, 0.95, 0.7] },
  snow: { density: 0.22, tint: [0.7, 0.85, 0.9] },
  atoll: { density: 1.3, tint: [1.15, 1.3, 0.75] },
  rocks: { density: 0, tint: [1, 1, 1] },
  shoal: { density: 0.3, tint: [1.15, 1.3, 0.75] },
  moon: { density: 0, tint: [1, 1, 1] },
  floating: { density: 0.8, tint: [1.05, 1.2, 0.85] },
};

// Surface type of the natural ground of each landscape (ids from data/surfaces.json).
export const GROUND_SURFACE = {
  green: 'grass',
  desert: 'sand',
  volcano: 'grass',
  snow: 'snow',
  atoll: 'sand',
  rocks: 'grass',
  shoal: 'sand',
  floating: 'grass',
  moon: 'sand',
};

// Generates one island. Returns
//   { id, type, size, grid, heights, under, colors, normals, trees, maxHeight }
//   heights: Float32Array (grid+1)^2 (NO_GROUND outside a floating island)
//   under:   Float32Array (grid+1)^2 thickness below the top surface (floating islands only, else null)
//   colors:  Uint8Array (grid+1)^2 * 4, ground colour (rgb) and tree density (a)
//   normals: Uint8Array (grid+1)^2 * 4, surface normal packed as (east, up, north) * 0.5 + 0.5
//   trees:   Float32Array of [north, east, height, scale, rotation] per tree, island coordinates
export function generateIsland(island) {
  const { size, type } = island;
  const seed = island.seed ?? 1;
  const grid = Math.round(size / CELL);
  const g1 = grid + 1;
  const half = size / 2;
  const rects = islandRects(island);
  // `look` lets an island of one kind (floating) take the landscape of another recipe (the Moon)
  const look = island.look || type;
  const recipe = RECIPES[look] || RECIPES.green;
  const floating = type === 'floating';
  const field = { distance: Infinity, elevation: 0 };
  // small islands get a tighter levelled zone around the airfield
  const blendNear = size < 3000 ? 20 : 40;
  const blendFar = size < 3000 ? 140 : 300;

  const massifs = island.mountains || [];
  // places that stay level under the mountains: the settlements and whatever the world file lists
  const flats = [...(island.settlements || []), ...(island.flats || [])].map((f) => ({ north: f.north, east: f.east, radius: f.radius || 120 }));
  const heights = new Float32Array(g1 * g1);
  const under = floating ? new Float32Array(g1 * g1) : null;
  let maxHeight = -Infinity;
  for (let j = 0; j < g1; j++) {
    const north = j * CELL - half;
    for (let i = 0; i < g1; i++) {
      const east = i * CELL - half;
      nearestField(rects, north, east, field);
      let h = recipe(north, east, size, seed, field.distance);
      if (h !== NO_GROUND) {
        if (massifs.length) h += mountainsAt(north, east, massifs, seed, field.distance, flats, floating ? 20 : h);
        if (!floating && h > 0 && h < 6) h = h * (0.35 + 0.65 * (h / 6)); // beaches
        if (rects.length) {
          const flat = 1 - smoothstep(blendNear, blendFar, field.distance);
          h = h + (field.elevation - h) * flat;
        }
        if (h > maxHeight) maxHeight = h;
      }
      heights[j * g1 + i] = h;
      if (under) under[j * g1 + i] = h === NO_GROUND ? 0 : floatingThickness(north, east, size, seed, look);
    }
  }

  const palette = PALETTES[look] || PALETTES.green;
  // an island with mountains is green much higher up: bare rock only on the walls and near the top
  const rockLine = massifs.length ? Math.max(palette.rockLine, 900) : palette.rockLine;
  const treeLine = 820;
  const steepRock = massifs.length ? 0.78 : 0.84; // slopes gentler than this keep their grass
  const vegetation = VEGETATION[look] || VEGETATION.green;
  const colors = new Uint8Array(g1 * g1 * 4);
  const normals = new Uint8Array(g1 * g1 * 4);
  const at = (i, j, fallback) => {
    const v = heights[Math.min(grid, Math.max(0, j)) * g1 + Math.min(grid, Math.max(0, i))];
    return v === NO_GROUND ? fallback : v;
  };
  for (let j = 0; j < g1; j++) {
    const north = j * CELL - half;
    for (let i = 0; i < g1; i++) {
      const east = i * CELL - half;
      const k = j * g1 + i;
      const raw = heights[k];
      const h = raw === NO_GROUND ? 0 : raw;
      let ne = at(i - 1, j, h) - at(i + 1, j, h);
      let nu = 2 * CELL;
      let nn = at(i, j - 1, h) - at(i, j + 1, h);
      const len = Math.hypot(ne, nu, nn);
      ne /= len;
      nu /= len;
      nn /= len;
      normals[k * 4] = (ne * 0.5 + 0.5) * 255;
      normals[k * 4 + 1] = (nu * 0.5 + 0.5) * 255;
      normals[k * 4 + 2] = (nn * 0.5 + 0.5) * 255;
      normals[k * 4 + 3] = 255;
      if (raw === NO_GROUND) continue;

      const tint = fbm(east / 140, north / 140, 3, seed + 99);
      const patch = fbm(east / 900 + 2, north / 900 + 5, 3, seed + 3);
      nearestField(rects, north, east, field);
      let forest =
        smoothstep(0.5, 0.62, fbm(east / 520 + 9, north / 520 + 4, 4, seed + 55)) * smoothstep(120, 380, field.distance) * smoothstep(0.9, 0.97, nu);
      // a belt of forest around the mountains and on their benches (wherever the ground is level enough)
      for (let q = 0; q < massifs.length; q++) {
        const d = Math.hypot(north - massifs[q].north, east - massifs[q].east) / massifs[q].radius;
        const belt = (1 - smoothstep(1.0, 1.4, d)) * 0.95 * smoothstep(0.84, 0.94, nu) * smoothstep(120, 380, field.distance);
        if (belt > forest) forest = belt;
      }
      let c;
      if (!floating && h < 0.2) {
        const d = Math.min(1, -h / 22);
        const shallow = type === 'atoll' || type === 'shoal' ? [0.8, 0.9, 0.74] : palette.beach;
        c = [shallow[0] - 0.5 * d, shallow[1] - 0.38 * d, shallow[2] - 0.12 * d];
        forest = 0;
      } else if (!floating && h < 3.2) {
        c = palette.beach.slice();
        forest = 0;
      } else if (nu < steepRock || h > rockLine + tint * 90) {
        c = palette.rock.slice();
        forest = 0;
      } else {
        // blend the lowland and the highland colour with height
        const up = smoothstep(40, type === 'snow' ? 180 : 320, h);
        // high meadows are paler and yellower than the lowland grass
        const alpine = palette.alpine ? smoothstep(420, 780, h) : 0;
        c = [
          palette.low[0] + (palette.high[0] - palette.low[0]) * up,
          palette.low[1] + (palette.high[1] - palette.low[1]) * up,
          palette.low[2] + (palette.high[2] - palette.low[2]) * up,
        ];
        if (alpine > 0) for (let q = 0; q < 3; q++) c[q] += (palette.alpine[q] - c[q]) * alpine;
        c[0] += patch * 0.08;
        c[1] += patch * 0.04;
        // trees thin out towards the tree line of a mountain
        if (massifs.length) forest *= 1 - smoothstep(treeLine - 180, treeLine, h);
        if (type === 'snow') forest *= 1 - smoothstep(60, 200, h);
        if (type === 'volcano') forest *= 1 - smoothstep(120, 260, h);
        if (type === 'atoll') forest = smoothstep(3.6, 5, h);
        if (!floating) {
          const beach = 1 - smoothstep(3.2, 6, h);
          for (let q = 0; q < 3; q++) c[q] += (palette.beach[q] - c[q]) * beach;
        } else {
          // bare rock along the broken rim of a floating island
          const rimRock = smoothstep(14, 4, under[k]);
          for (let q = 0; q < 3; q++) c[q] += (palette.rock[q] - c[q]) * rimRock;
          forest *= 1 - rimRock;
        }
        // darker ground under the trees
        c[0] *= 1 - 0.4 * forest;
        c[1] *= 1 - 0.28 * forest;
        c[2] *= 1 - 0.38 * forest;
      }
      // snow on steep rock too, but thinner; lava glows in the crater
      if (type === 'snow' && h > 60 && nu < 0.84) {
        const dust = smoothstep(0.55, 0.84, nu) * 0.6;
        for (let q = 0; q < 3; q++) c[q] += (0.92 - c[q]) * dust;
      }
      if (type === 'volcano') {
        const rc = Math.hypot(north + size * 0.08, east - size * 0.05);
        const lava = smoothstep(150, 70, rc);
        c[0] += (0.98 - c[0]) * lava;
        c[1] += (0.36 - c[1]) * lava;
        c[2] += (0.06 - c[2]) * lava;
      }
      for (let q = 0; q < 3; q++) c[q] += (tint - 0.5) * 2 * palette.tint[q];
      colors[k * 4] = Math.min(255, Math.max(0, c[0] * 255));
      colors[k * 4 + 1] = Math.min(255, Math.max(0, c[1] * 255));
      colors[k * 4 + 2] = Math.min(255, Math.max(0, c[2] * 255));
      colors[k * 4 + 3] = Math.min(1, forest * vegetation.density) * 255;
    }
  }

  // Trees: one pass over the cells of the land. Every cell that can carry a tree gets a weight (the
  // forest density, plus a little for the lone trees of the meadows); the chance of a tree in a cell
  // is its weight scaled so that the island gets the number of trees it was given. (Throwing points
  // at the whole island and rejecting most of them took over a second for a thick forest.)
  const treeBudget = Math.round((island.trees ?? 21000 * (size / 8192) * (size / 8192)) * Math.min(1.3, vegetation.density + 0.15));
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  const trees = [];
  if (treeBudget > 0) {
    const levelEnough = massifs.length ? 0.86 : 0.9;
    const clearOfField = size < 3000 ? 45 : 140;
    const weights = new Float32Array(g1 * g1);
    let total = 0;
    for (let j = 1; j < grid; j++) {
      const north = j * CELL - half;
      if (Math.abs(north) > half * 0.92) continue;
      for (let i = 1; i < grid; i++) {
        const k = j * g1 + i;
        const h = heights[k];
        if (h === NO_GROUND || h < 3.5) continue;
        if ((normals[k * 4 + 1] / 255) * 2 - 1 < levelEnough) continue;
        const east = i * CELL - half;
        if (Math.abs(east) > half * 0.92) continue;
        const w = (colors[k * 4 + 3] / 255) * 0.95 + 0.012 * vegetation.density;
        if (rects.length) {
          nearestField(rects, north, east, field);
          if (field.distance < clearOfField) continue;
        }
        weights[k] = w;
        total += w;
      }
    }
    // at most one tree per cell: a cell is 8 m, which is as thick as a forest gets
    const scale = total > 0 ? treeBudget / total : 0;
    for (let k = 0; k < weights.length; k++) {
      const w = weights[k];
      if (w <= 0) continue;
      if (rnd() >= w * scale) continue;
      const i = k % g1;
      const j = (k - i) / g1;
      // somewhere in the cell, not on its corner: no rows are seen from the air
      const east = (i + rnd() - 0.5) * CELL - half;
      const north = (j + rnd() - 0.5) * CELL - half;
      const ground = sampleHeight(heights, size, grid, north, east);
      if (ground === NO_GROUND || ground < 3.2) continue; // not on the wet edge of the beach
      trees.push(north, east, ground, 0.75 + rnd() * 0.9, rnd() * Math.PI * 2);
    }
  }

  return { id: island.id, type, size, grid, heights, under, colors, normals, trees: new Float32Array(trees), maxHeight };
}

// The light that does not change from frame to frame, worked out once per island:
//   - where the mountains keep the sun off the land (and the trees off the ground under them),
//   - how much of the sky a point sees (the folds of the land and the feet of the walls are darker).
// terrain: output of generateIsland; sun: { elevationDeg, azimuthDeg } (azimuth from north towards east).
// Returns Uint8Array (grid+1)^2 * 2: [sunlight 0..255, sky 0..255] per cell. It takes about as long as
// the island itself, so the worker sends it after the island.
export const DEFAULT_SUN = { elevationDeg: 38, azimuthDeg: 135 };
export function bakeLight(terrain, sun = DEFAULT_SUN) {
  const { grid, heights, trees, size } = terrain;
  const g1 = grid + 1;
  const half = size / 2;
  const out = new Uint8Array(g1 * g1 * 2).fill(255);
  const el = (sun.elevationDeg * Math.PI) / 180;
  const az = (sun.azimuthDeg * Math.PI) / 180;
  const stepN = Math.cos(az) / CELL; // cells per metre towards the sun
  const stepE = Math.sin(az) / CELL;
  const rise = Math.tan(el);
  // how far a shadow can fall: a low sun throws the shadow of a mountain over kilometres
  const reach = Math.min(5200, 1300 / Math.max(0.12, rise) + 300);
  const DIRS = 8;
  const dirN = [];
  const dirE = [];
  for (let d = 0; d < DIRS; d++) {
    dirN.push(Math.cos((d / DIRS) * Math.PI * 2 + 0.3) / CELL);
    dirE.push(Math.sin((d / DIRS) * Math.PI * 2 + 0.3) / CELL);
  }
  const REACH = [12, 28, 60, 125, 250];
  for (let j = 0; j < g1; j++) {
    for (let i = 0; i < g1; i++) {
      const k = j * g1 + i;
      const h = heights[k];
      if (h === NO_GROUND || h < -3) continue; // the sea floor is not seen
      // the sun: walk towards it; anything that stands above the ray shades the cell
      let lit = 1;
      for (let d = CELL * 1.5; d < reach; d *= 1.13) {
        const ii = Math.round(i + stepE * d);
        const jj = Math.round(j + stepN * d);
        if (ii < 0 || jj < 0 || ii > grid || jj > grid) break;
        const hh = heights[jj * g1 + ii];
        if (hh === NO_GROUND) continue;
        const over = hh - (h + d * rise);
        if (over > 0) {
          // the edge of a shadow is soft, and softer far from what casts it
          const s = 1 - over / (5 + d * 0.035);
          if (s < lit) lit = s;
          if (lit <= 0) break;
        }
      }
      // the sky: how high the land stands around the point
      let hidden = 0;
      for (let d = 0; d < DIRS; d++) {
        let slope = 0;
        for (let r = 0; r < REACH.length; r++) {
          const ii = Math.round(i + dirE[d] * REACH[r]);
          const jj = Math.round(j + dirN[d] * REACH[r]);
          if (ii < 0 || jj < 0 || ii > grid || jj > grid) break;
          const hh = heights[jj * g1 + ii];
          if (hh === NO_GROUND) continue;
          const s = (hh - h) / REACH[r];
          if (s > slope) slope = s;
        }
        hidden += slope / Math.sqrt(1 + slope * slope);
      }
      out[k * 2] = Math.max(0, lit) * 255;
      out[k * 2 + 1] = Math.max(0.25, 1 - 0.85 * (hidden / DIRS)) * 255;
    }
  }
  // trees: a patch of shade on the ground behind each one
  for (let t = 0; t < trees.length; t += 5) {
    const reach = (9 * trees[t + 3]) / rise;
    for (let d = 0; d <= reach; d += CELL * 0.75) {
      const ii = Math.round((trees[t + 1] + half) / CELL - stepE * d);
      const jj = Math.round((trees[t] + half) / CELL - stepN * d);
      if (ii < 0 || jj < 0 || ii > grid || jj > grid) continue;
      const k = (jj * g1 + ii) * 2;
      if (out[k] > 150) out[k] = 150;
    }
  }
  return out;
}

// Bilinear height lookup, identical to what the terrain shader does. Returns NO_GROUND where any of
// the four surrounding samples is missing.
export function sampleHeight(heights, size, grid, north, east) {
  const g1 = grid + 1;
  let fx = (east + size / 2) / CELL;
  let fz = (north + size / 2) / CELL;
  if (fx < 0) fx = 0;
  else if (fx > grid - 1e-4) fx = grid - 1e-4;
  if (fz < 0) fz = 0;
  else if (fz > grid - 1e-4) fz = grid - 1e-4;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const a = heights[j * g1 + i];
  const b = heights[j * g1 + i + 1];
  const c = heights[(j + 1) * g1 + i];
  const d = heights[(j + 1) * g1 + i + 1];
  if (a === NO_GROUND || b === NO_GROUND || c === NO_GROUND || d === NO_GROUND) return NO_GROUND;
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
