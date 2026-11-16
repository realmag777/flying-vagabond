// Deterministic, engine-agnostic benchmark scene data.
// World: Y-up, right-handed, meters. X = east, Z = south. Terrain is centered at the origin.
// Every engine adapter consumes exactly these typed arrays, so the only thing that differs
// between benchmark variants is the engine itself.

export const WORLD = 8000; // terrain side, m
export const GRID = 1024; // heightmap cells per side
export const CHUNKS = 16; // chunks per side
export const CHUNK_SEGS = GRID / CHUNKS; // 64 cells per chunk at LOD0
export const LOD_STEPS = [1, 2, 4, 8];
export const LOD_DIST = [900, 1800, 3600]; // distance thresholds between LOD levels, m
export const CELL = WORLD / GRID;
export const RUNWAY = { cx: 0, cz: 0, len: 1000, wid: 30, y: 20 }; // runway axis along X
export const TREE_COUNT = 5000;
export const TREE_CELLS = 4; // trees are grouped into TREE_CELLS x TREE_CELLS instanced batches
export const CLOUD_Y = 1200;
export const CLOUD_HALF = 20000;
export const LOOP_SECONDS = 60;
export const FOG = { color: [0.62, 0.74, 0.88], density: 0.00009 };
export const LIGHT = { dir: normalize3([0.4, 0.8, 0.45]), ambient: 0.45, diffuse: 0.75 };
export const CAMERA = { fovDeg: 60, near: 1, far: 30000 };

function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

// ---------- seeded noise ----------
function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z, seed) {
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
    sum += amp * vnoise(x, z, seed + o * 1013);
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

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function terrainHeight(x, z) {
  const r = Math.hypot(x, z) + (fbm(x / 900, z / 900, 3, 77) - 0.5) * 900;
  const mask = 1 - smoothstep(1700, 3500, r);
  const hills = fbm(x / 1500 + 10, z / 1500 + 10, 6, 1234);
  let h = (Math.pow(hills, 1.6) * 520 + 12) * mask - 25 * (1 - mask);
  // Flatten the airfield area.
  const dx = Math.max(0, Math.abs(x - RUNWAY.cx) - (RUNWAY.len / 2 + 80));
  const dz = Math.max(0, Math.abs(z - RUNWAY.cz) - (RUNWAY.wid / 2 + 60));
  const w = 1 - smoothstep(0, 260, Math.hypot(dx, dz));
  h = h + (RUNWAY.y - h) * w;
  return h;
}

// ---------- heightmap with per-vertex normals and colors ----------
export function buildHeightmap() {
  const n1 = GRID + 1;
  const h = new Float32Array(n1 * n1);
  const half = WORLD / 2;
  for (let j = 0; j < n1; j++) {
    const z = j * CELL - half;
    for (let i = 0; i < n1; i++) {
      h[j * n1 + i] = terrainHeight(i * CELL - half, z);
    }
  }
  const nrm = new Float32Array(n1 * n1 * 3);
  const col = new Uint8Array(n1 * n1 * 4);
  for (let j = 0; j < n1; j++) {
    for (let i = 0; i < n1; i++) {
      const k = j * n1 + i;
      const hl = h[j * n1 + Math.max(0, i - 1)];
      const hr = h[j * n1 + Math.min(GRID, i + 1)];
      const hu = h[Math.max(0, j - 1) * n1 + i];
      const hd = h[Math.min(GRID, j + 1) * n1 + i];
      let nx = hl - hr;
      let ny = 2 * CELL;
      let nz = hu - hd;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      nrm[k * 3] = nx;
      nrm[k * 3 + 1] = ny;
      nrm[k * 3 + 2] = nz;
      const hh = h[k];
      const x = i * CELL - half;
      const z = j * CELL - half;
      const tint = fbm(x / 120, z / 120, 3, 555);
      let r;
      let g;
      let b;
      if (hh < 0.5) {
        const d = Math.min(1, -hh / 25);
        r = 0.7 - 0.4 * d;
        g = 0.68 - 0.3 * d;
        b = 0.5 - 0.1 * d;
      } else if (hh < 4) {
        r = 0.8;
        g = 0.74;
        b = 0.55;
      } else if (ny < 0.82 || hh > 330 + tint * 80) {
        r = 0.45 + tint * 0.1;
        g = 0.43 + tint * 0.1;
        b = 0.4 + tint * 0.1;
      } else {
        r = 0.22 + tint * 0.16;
        g = 0.42 + tint * 0.18;
        b = 0.16 + tint * 0.08;
      }
      col[k * 4] = r * 255;
      col[k * 4 + 1] = g * 255;
      col[k * 4 + 2] = b * 255;
      col[k * 4 + 3] = 255;
    }
  }
  return { h, nrm, col, n1 };
}

export function heightAt(hm, x, z) {
  const half = WORLD / 2;
  const fx = Math.min(GRID - 1e-3, Math.max(0, (x + half) / CELL));
  const fz = Math.min(GRID - 1e-3, Math.max(0, (z + half) / CELL));
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const n1 = hm.n1;
  const a = hm.h[j * n1 + i];
  const b = hm.h[j * n1 + i + 1];
  const c = hm.h[(j + 1) * n1 + i];
  const d = hm.h[(j + 1) * n1 + i + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

// ---------- terrain chunk mesh (with skirts that hide LOD cracks) ----------
export function buildChunk(hm, ci, cj, lod) {
  const step = LOD_STEPS[lod];
  const n = CHUNK_SEGS / step;
  const n1 = n + 1;
  const vcount = n1 * n1 + 4 * n1;
  const positions = new Float32Array(vcount * 3);
  const normals = new Float32Array(vcount * 3);
  const colors = new Uint8Array(vcount * 4);
  const indices = new Uint16Array(n * n * 6 + 4 * n * 12);
  const half = WORLD / 2;
  const g1 = hm.n1;
  let minY = Infinity;
  let maxY = -Infinity;
  const copyVertex = (dst, gi, gj, drop) => {
    const k = gj * g1 + gi;
    const y = hm.h[k] - drop;
    positions[dst * 3] = gi * CELL - half;
    positions[dst * 3 + 1] = y;
    positions[dst * 3 + 2] = gj * CELL - half;
    normals[dst * 3] = hm.nrm[k * 3];
    normals[dst * 3 + 1] = hm.nrm[k * 3 + 1];
    normals[dst * 3 + 2] = hm.nrm[k * 3 + 2];
    colors[dst * 4] = hm.col[k * 4];
    colors[dst * 4 + 1] = hm.col[k * 4 + 1];
    colors[dst * 4 + 2] = hm.col[k * 4 + 2];
    colors[dst * 4 + 3] = 255;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (let j = 0; j < n1; j++) {
    for (let i = 0; i < n1; i++) {
      copyVertex(j * n1 + i, ci * CHUNK_SEGS + i * step, cj * CHUNK_SEGS + j * step, 0);
    }
  }
  let t = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * n1 + i;
      const b = a + n1;
      const c = a + 1;
      const d = b + 1;
      indices[t++] = a;
      indices[t++] = b;
      indices[t++] = c;
      indices[t++] = c;
      indices[t++] = b;
      indices[t++] = d;
    }
  }
  const drop = 12 * step;
  let v = n1 * n1;
  const edge = (iOf, jOf) => {
    const base = v;
    for (let k = 0; k < n1; k++) {
      copyVertex(v++, ci * CHUNK_SEGS + iOf(k) * step, cj * CHUNK_SEGS + jOf(k) * step, drop);
    }
    for (let k = 0; k < n; k++) {
      const a = jOf(k) * n1 + iOf(k);
      const b = jOf(k + 1) * n1 + iOf(k + 1);
      const c = base + k;
      const d = base + k + 1;
      // Both windings: skirts must be visible from either side.
      indices[t++] = a;
      indices[t++] = c;
      indices[t++] = b;
      indices[t++] = b;
      indices[t++] = c;
      indices[t++] = d;
      indices[t++] = a;
      indices[t++] = b;
      indices[t++] = c;
      indices[t++] = b;
      indices[t++] = d;
      indices[t++] = c;
    }
  };
  edge(
    (k) => k,
    () => 0,
  );
  edge(
    (k) => k,
    () => n,
  );
  edge(
    () => 0,
    (k) => k,
  );
  edge(
    () => n,
    (k) => k,
  );
  const size = WORLD / CHUNKS;
  const cx = (ci + 0.5) * size - half;
  const cz = (cj + 0.5) * size - half;
  const cy = (minY + maxY) / 2;
  const radius = Math.hypot(size / 2, size / 2, (maxY - minY) / 2);
  return {
    positions,
    normals,
    colors,
    indices,
    center: [cx, cy, cz],
    radius,
    min: [cx - size / 2, minY, cz - size / 2],
    max: [cx + size / 2, maxY, cz + size / 2],
  };
}

export function lodFor(center, cam) {
  const d = Math.hypot(center[0] - cam[0], center[1] - cam[1], center[2] - cam[2]);
  return d < LOD_DIST[0] ? 0 : d < LOD_DIST[1] ? 1 : d < LOD_DIST[2] ? 2 : 3;
}

// ---------- small mesh builder ----------
class MeshBuilder {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.i = [];
  }
  vertex(x, y, z, nx, ny, nz, col) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.c.push(col[0], col[1], col[2], 255);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c, col) {
    // Flat-shaded triangle from three points (CCW).
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const i0 = this.vertex(a[0], a[1], a[2], nx, ny, nz, col);
    this.vertex(b[0], b[1], b[2], nx, ny, nz, col);
    this.vertex(c[0], c[1], c[2], nx, ny, nz, col);
    this.i.push(i0, i0 + 1, i0 + 2);
  }
  quad(a, b, c, d, col) {
    this.tri(a, b, c, col);
    this.tri(a, c, d, col);
  }
  box(cx, cy, cz, sx, sy, sz, col) {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
  }
  cone(y0, y1, r0, r1, sides, col) {
    for (let s = 0; s < sides; s++) {
      const a0 = (s / sides) * Math.PI * 2;
      const a1 = ((s + 1) / sides) * Math.PI * 2;
      const p0 = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0];
      const p1 = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
      const q0 = [Math.cos(a0) * r1, y1, Math.sin(a0) * r1];
      const q1 = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1];
      if (r1 > 0) this.quad(p1, p0, q0, q1, col);
      else this.tri(p1, p0, [0, y1, 0], col);
    }
  }
  build() {
    return {
      positions: new Float32Array(this.p),
      normals: new Float32Array(this.n),
      colors: new Uint8Array(this.c),
      indices: new Uint16Array(this.i),
    };
  }
}

export function buildTreeMesh() {
  const m = new MeshBuilder();
  m.cone(0, 2.2, 0.28, 0.22, 5, [92, 64, 40]);
  m.cone(1.6, 5.2, 2.1, 0, 7, [34, 92, 44]);
  m.cone(3.6, 8, 1.5, 0, 7, [44, 110, 52]);
  return m.build();
}

export function buildAircraftMesh() {
  // Local axes: +Z forward... nose points to -Z, +Y up, +X right wing.
  const m = new MeshBuilder();
  const white = [235, 235, 240];
  const red = [200, 40, 40];
  m.box(0, 0, 0, 1.2, 1.3, 7.2, white);
  m.box(0, 0.75, -0.6, 11, 0.16, 1.5, white);
  m.box(0, 0.2, 3.2, 3.4, 0.1, 0.9, white);
  m.box(0, 0.9, 3.2, 0.1, 1.4, 1.0, red);
  m.box(0, 0, -3.75, 0.5, 0.5, 0.4, red);
  return m.build();
}

export function buildRunwayMesh() {
  const m = new MeshBuilder();
  const y = RUNWAY.y + 0.25;
  const hl = RUNWAY.len / 2;
  const hw = RUNWAY.wid / 2;
  const up = (x0, x1, z0, z1, yy, col) => m.quad([x0, yy, z1], [x1, yy, z1], [x1, yy, z0], [x0, yy, z0], col);
  up(-hl, hl, -hw, hw, y, [58, 58, 62]);
  for (let x = -hl + 60; x < hl - 60; x += 60) up(x, x + 30, -0.45, 0.45, y + 0.05, [240, 240, 240]);
  for (let k = 0; k < 8; k++) {
    const z = -hw + 2 + k * 3.5;
    up(-hl + 6, -hl + 36, z, z + 1.8, y + 0.05, [240, 240, 240]);
    up(hl - 36, hl - 6, z, z + 1.8, y + 0.05, [240, 240, 240]);
  }
  // Taxiway and apron.
  up(-200, -180, hw, hw + 90, y, [70, 70, 74]);
  up(-320, -100, hw + 90, hw + 170, y, [70, 70, 74]);
  return m.build();
}

export function buildWaterMesh() {
  const m = new MeshBuilder();
  const s = 60000;
  m.quad([-s, 0, s], [s, 0, s], [s, 0, -s], [-s, 0, -s], [30, 84, 122]);
  return m.build();
}

export function buildCloudQuad() {
  const s = CLOUD_HALF;
  return {
    positions: new Float32Array([-s, CLOUD_Y, s, s, CLOUD_Y, s, s, CLOUD_Y, -s, -s, CLOUD_Y, -s]),
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  };
}

// ---------- trees: instance matrices grouped by cell ----------
export function buildTrees(hm) {
  const rnd = mulberry32(20261116);
  const cells = [];
  for (let k = 0; k < TREE_CELLS * TREE_CELLS; k++) cells.push([]);
  const half = WORLD / 2;
  let placed = 0;
  let guard = 0;
  while (placed < TREE_COUNT && guard++ < 2000000) {
    const x = (rnd() * 2 - 1) * 3600;
    const z = (rnd() * 2 - 1) * 3600;
    const s = 0.8 + rnd() * 0.9;
    const rot = rnd() * Math.PI * 2;
    if (Math.abs(x) < 700 && Math.abs(z) < 220) continue;
    const y = heightAt(hm, x, z);
    if (y < 5 || y > 300) continue;
    const gi = Math.round((x + half) / CELL);
    const gj = Math.round((z + half) / CELL);
    if (hm.nrm[(gj * hm.n1 + gi) * 3 + 1] < 0.86) continue;
    const ci = Math.min(TREE_CELLS - 1, Math.floor(((x + half) / WORLD) * TREE_CELLS));
    const cj = Math.min(TREE_CELLS - 1, Math.floor(((z + half) / WORLD) * TREE_CELLS));
    const c = Math.cos(rot) * s;
    const sn = Math.sin(rot) * s;
    // Column-major 4x4: rotation about Y with uniform scale, then translation.
    cells[cj * TREE_CELLS + ci].push(c, 0, -sn, 0, 0, s, 0, 0, sn, 0, c, 0, x, y, z, 1);
    placed++;
  }
  return cells
    .filter((arr) => arr.length > 0)
    .map((arr) => {
      const matrices = new Float32Array(arr);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < matrices.length; k += 16) {
        for (let a = 0; a < 3; a++) {
          const v = matrices[k + 12 + a];
          if (v < min[a]) min[a] = v;
          if (v > max[a]) max[a] = v;
        }
      }
      min[0] -= 4;
      min[2] -= 4;
      max[0] += 4;
      max[1] += 14;
      max[2] += 4;
      const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
      return { matrices, count: matrices.length / 16, min, max, center, radius };
    });
}

// ---------- camera route ----------
function pathPoint(t, out) {
  // Figure-eight over the island, so terrain, trees and the airfield stay in view.
  const ang = (t / LOOP_SECONDS) * Math.PI * 2;
  out[0] = 2600 * Math.sin(ang);
  out[1] = 430 + 130 * Math.sin(3 * ang);
  out[2] = 2200 * Math.sin(2 * ang);
  return out;
}

const _p0 = [0, 0, 0];
const _p1 = [0, 0, 0];

// Camera position and look-at target for route time t (seconds).
export function cameraAt(t, pos, target) {
  pathPoint(t, pos);
  pathPoint(t + 0.14, target);
  pos[1] += 9; // sit slightly above the aircraft and look down at the terrain
  target[1] -= 6;
}

// Column-major world matrix of the aircraft that flies just ahead of the camera.
export function aircraftMatrix(t, out) {
  pathPoint(t + 0.14, _p0);
  pathPoint(t + 0.16, _p1);
  let fx = _p1[0] - _p0[0];
  let fy = _p1[1] - _p0[1];
  let fz = _p1[2] - _p0[2];
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // right = forward x up
  let rx = -fz;
  let rz = fx;
  const rl = Math.hypot(rx, rz);
  rx /= rl;
  rz /= rl;
  const ux = -rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy;
  // Mesh nose points to -Z, so local +Z maps to -forward.
  out[0] = rx;
  out[1] = 0;
  out[2] = rz;
  out[3] = 0;
  out[4] = ux;
  out[5] = uy;
  out[6] = uz;
  out[7] = 0;
  out[8] = -fx;
  out[9] = -fy;
  out[10] = -fz;
  out[11] = 0;
  out[12] = _p0[0];
  out[13] = _p0[1];
  out[14] = _p0[2];
  out[15] = 1;
  return out;
}

// ---------- shared cloud shader body (GLSL ES 3.00 compatible, no version header) ----------
export const CLOUD_GLSL = /* glsl */ `
float cHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float cNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = cHash(i);
  float b = cHash(i + vec2(1.0, 0.0));
  float c = cHash(i + vec2(0.0, 1.0));
  float d = cHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float cFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * cNoise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}
vec4 cloudColor(vec3 wpos, vec3 cam, float time) {
  vec2 uv = wpos.xz * 0.00035 + vec2(time * 0.01, 0.0);
  float d = cFbm(uv);
  float a = smoothstep(0.45, 0.7, d);
  float dist = distance(wpos, cam);
  a *= 1.0 - smoothstep(12000.0, 19000.0, dist);
  vec3 col = mix(vec3(0.74, 0.77, 0.83), vec3(1.0), cFbm(uv * 3.0 + 7.0));
  return vec4(col, a * 0.9);
}
`;

// Build everything once; adapters call this and measure its duration separately from engine init.
export function buildScene() {
  const hm = buildHeightmap();
  const chunks = [];
  for (let cj = 0; cj < CHUNKS; cj++) {
    for (let ci = 0; ci < CHUNKS; ci++) {
      const lods = [];
      for (let l = 0; l < LOD_STEPS.length; l++) lods.push(buildChunk(hm, ci, cj, l));
      chunks.push({ center: lods[0].center, radius: lods[0].radius, min: lods[0].min, max: lods[0].max, lods });
    }
  }
  return {
    chunks,
    trees: buildTrees(hm),
    treeMesh: buildTreeMesh(),
    aircraft: buildAircraftMesh(),
    runway: buildRunwayMesh(),
    water: buildWaterMesh(),
    cloud: buildCloudQuad(),
  };
}
