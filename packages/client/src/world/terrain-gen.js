// Procedural island generator. Pure and deterministic: no DOM, no three.js, no Math.random.
// Runs in a Web Worker in the game and directly in Node for tests.
//
// World frame: north / east in metres, origin at the airfield reference point.
// Heightmap sample (i, j) lies at east = i * cell - size / 2, north = j * cell - size / 2.

export const TERRAIN_SIZE = 8192; // metres per side
export const TERRAIN_GRID = 1024; // cells per side (8 m per cell)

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

// Rectangles of the airfield (runway, taxiway, apron) in a form that is quick to test.
export function airfieldRects(airfield) {
  const make = (def, kind) => {
    const a = (def.headingDeg * Math.PI) / 180;
    return { n: def.north, e: def.east, cos: Math.cos(a), sin: Math.sin(a), halfLength: def.length / 2, halfWidth: def.width / 2, kind };
  };
  return [make(airfield.runway, 'runway'), ...(airfield.pavedAreas || []).map((p) => make(p, 'paved'))];
}

// Distance (m) from a point to the nearest airfield rectangle; 0 inside.
function distanceToAirfield(rects, north, east) {
  let best = Infinity;
  for (const r of rects) {
    const dn = north - r.n;
    const de = east - r.e;
    const along = Math.abs(dn * r.cos + de * r.sin) - r.halfLength;
    const across = Math.abs(-dn * r.sin + de * r.cos) - r.halfWidth;
    const d = Math.hypot(Math.max(along, 0), Math.max(across, 0));
    if (d < best) best = d;
  }
  return best;
}

// Returns { size, grid, heights, colors, normals, trees }.
//   heights: Float32Array (grid+1)^2, metres above sea level
//   colors:  Uint8Array   (grid+1)^2 * 4, ground colour (rgb) and forest density (a)
//   normals: Uint8Array   (grid+1)^2 * 4, surface normal packed as (east, up, north) * 0.5 + 0.5
//   trees:   Float32Array of [north, east, height, scale, rotation] per tree
export function generateTerrain({ seed = 2026, airfield, treeCount = 7000 }) {
  const size = TERRAIN_SIZE;
  const grid = TERRAIN_GRID;
  const g1 = grid + 1;
  const cell = size / grid;
  const half = size / 2;
  const rects = airfieldRects(airfield);
  const elevation = airfield.elevation || 0;
  // The island is centred a little north of the airfield, so the field sits on the southern plain.
  const cn = 700;
  const ce = 150;

  const heights = new Float32Array(g1 * g1);
  for (let j = 0; j < g1; j++) {
    const north = j * cell - half;
    for (let i = 0; i < g1; i++) {
      const east = i * cell - half;
      const dn = north - cn;
      const de = east - ce;
      // coast line: radius modulated by noise, slightly stretched east-west
      const r = Math.hypot(dn, de * 0.85) + (fbm(east / 1100, north / 1100, 4, seed + 7) - 0.5) * 1500;
      const land = 1 - smoothstep(1500, 3300, r);
      const dField = distanceToAirfield(rects, north, east);
      // hills grow with the distance from the airfield
      const hillGain = smoothstep(350, 2200, dField);
      const hills = Math.pow(fbm(east / 1700 + 3.1, north / 1700 + 1.7, 6, seed), 1.7) * 620 * hillGain;
      const rolling = (fbm(east / 260, north / 260, 4, seed + 31) - 0.5) * 14 * smoothstep(120, 600, dField);
      let h = (elevation + 4 + hills + rolling) * land - 28 * (1 - land);
      // beaches: flatten the first metres above the water
      if (h > 0 && h < 6) h = h * (0.35 + 0.65 * (h / 6));
      // level the airfield and blend it into the terrain
      const flat = 1 - smoothstep(40, 300, dField);
      h = h + (elevation - h) * flat;
      heights[j * g1 + i] = h;
    }
  }

  const colors = new Uint8Array(g1 * g1 * 4);
  const normals = new Uint8Array(g1 * g1 * 4);
  for (let j = 0; j < g1; j++) {
    const north = j * cell - half;
    for (let i = 0; i < g1; i++) {
      const east = i * cell - half;
      const k = j * g1 + i;
      const hl = heights[j * g1 + Math.max(0, i - 1)];
      const hr = heights[j * g1 + Math.min(grid, i + 1)];
      const hd = heights[Math.max(0, j - 1) * g1 + i];
      const hu = heights[Math.min(grid, j + 1) * g1 + i];
      let ne = hl - hr; // east component
      let nu = 2 * cell;
      let nn = hd - hu; // north component
      const len = Math.hypot(ne, nu, nn);
      ne /= len;
      nu /= len;
      nn /= len;
      normals[k * 4] = (ne * 0.5 + 0.5) * 255;
      normals[k * 4 + 1] = (nu * 0.5 + 0.5) * 255;
      normals[k * 4 + 2] = (nn * 0.5 + 0.5) * 255;
      normals[k * 4 + 3] = 255;

      const h = heights[k];
      const tint = fbm(east / 140, north / 140, 3, seed + 99);
      const forestNoise = fbm(east / 520 + 9, north / 520 + 4, 4, seed + 55);
      const dField = distanceToAirfield(rects, north, east);
      let forest = smoothstep(0.5, 0.62, forestNoise) * smoothstep(160, 420, dField) * smoothstep(0.9, 0.97, nu);
      if (h < 5 || h > 330) forest = 0;
      let r;
      let g;
      let b;
      if (h < 0.2) {
        // sea bed, darker with depth (seen through shallow water near the shore)
        const d = Math.min(1, -h / 22);
        r = 0.72 - 0.5 * d;
        g = 0.7 - 0.38 * d;
        b = 0.52 - 0.12 * d;
      } else if (h < 3.2) {
        r = 0.84;
        g = 0.78;
        b = 0.58;
      } else if (nu < 0.84 || h > 380 + tint * 90) {
        r = 0.46 + tint * 0.1;
        g = 0.44 + tint * 0.1;
        b = 0.41 + tint * 0.09;
      } else {
        // grass: lighter and yellower on the dry plain, darker in the forest
        const dry = fbm(east / 900 + 2, north / 900 + 5, 3, seed + 3);
        r = 0.26 + tint * 0.12 + dry * 0.1;
        g = 0.44 + tint * 0.14 + dry * 0.04;
        b = 0.17 + tint * 0.06;
        r = r * (1 - 0.45 * forest);
        g = g * (1 - 0.3 * forest);
        b = b * (1 - 0.4 * forest);
        // smooth transition from the beach
        const beach = 1 - smoothstep(3.2, 6, h);
        r += (0.84 - r) * beach;
        g += (0.78 - g) * beach;
        b += (0.58 - b) * beach;
      }
      colors[k * 4] = r * 255;
      colors[k * 4 + 1] = g * 255;
      colors[k * 4 + 2] = b * 255;
      colors[k * 4 + 3] = forest * 255;
    }
  }

  // Trees: rejection sampling weighted by the forest density, plus a few scattered ones.
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  const trees = [];
  let guard = 0;
  while (trees.length < treeCount * 5 && guard++ < treeCount * 60) {
    const east = (rnd() * 2 - 1) * 3600 + ce;
    const north = (rnd() * 2 - 1) * 3600 + cn;
    const scale = 0.75 + rnd() * 0.9;
    const rot = rnd() * Math.PI * 2;
    const chance = rnd();
    const gi = Math.round((east + half) / cell);
    const gj = Math.round((north + half) / cell);
    if (gi < 1 || gj < 1 || gi >= grid || gj >= grid) continue;
    const k = gj * g1 + gi;
    const h = heights[k];
    if (h < 4 || h > 330) continue;
    if ((normals[k * 4 + 1] / 255) * 2 - 1 < 0.9) continue;
    const density = colors[k * 4 + 3] / 255;
    if (chance > density * 0.95 + 0.012) continue;
    if (distanceToAirfield(rects, north, east) < 140) continue;
    trees.push(north, east, sampleHeight(heights, size, grid, north, east), scale, rot);
  }

  return { size, grid, heights, colors, normals, trees: new Float32Array(trees) };
}

// Bilinear height lookup, identical to what the terrain shader does.
export function sampleHeight(heights, size, grid, north, east) {
  const cell = size / grid;
  const g1 = grid + 1;
  let fx = (east + size / 2) / cell;
  let fz = (north + size / 2) / cell;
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
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
