// Small allocation-free helpers shared by the flight core.

export const DEG = Math.PI / 180;
export const KT = 0.514444; // m/s per knot
export const FT = 0.3048; // m per foot
export const FPM = 0.00508; // m/s per ft/min

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

// Moves `value` towards `target` by at most `maxDelta`.
export function approach(value, target, maxDelta) {
  const d = target - value;
  return d > maxDelta ? value + maxDelta : d < -maxDelta ? value - maxDelta : target;
}

// Lookup table built from [[x, y], ...] pairs with ascending x.
export function makeTable(pairs) {
  const n = pairs.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = pairs[i][0];
    y[i] = pairs[i][1];
  }
  return { x, y, n };
}

export function makeTableXY(xs, ys) {
  return { x: Float64Array.from(xs), y: Float64Array.from(ys), n: xs.length };
}

// Linear interpolation; values outside the table are clamped to the end points.
export function lookup(table, v) {
  const { x, y, n } = table;
  if (v <= x[0]) return y[0];
  if (v >= x[n - 1]) return y[n - 1];
  let i = 1;
  while (x[i] < v) i++;
  const t = (v - x[i - 1]) / (x[i] - x[i - 1]);
  return y[i - 1] + (y[i] - y[i - 1]) * t;
}

// Deterministic generator (mulberry32). The whole state is one unsigned 32-bit integer.
export function nextRandom(rng) {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Two independent standard normal numbers (Box-Muller) written to out[0], out[1].
export function nextGaussianPair(rng, out) {
  const u1 = Math.max(nextRandom(rng), 1e-12);
  const u2 = nextRandom(rng);
  const r = Math.sqrt(-2 * Math.log(u1));
  out[0] = r * Math.cos(2 * Math.PI * u2);
  out[1] = r * Math.sin(2 * Math.PI * u2);
}
