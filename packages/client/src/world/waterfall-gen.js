// Waterfalls: the way water takes down the land from a spring. Pure and deterministic (tested in
// Node); the picture is made from it in render/waterfall.js.
//
// A waterfall is listed in the world file: island.waterfalls = [{ name, north, east, width }]
// (the spring, metres from the centre of the island).

import { CELL, NO_GROUND, sampleHeight } from './terrain-gen.js';

const STEP = 5; // metres along the ground per point
const STEEP = 1.8; // rise over run above which the water falls rather than flows

// terrain: output of generateIsland; spring: { north, east } in island coordinates.
// Returns { points: [{ north, east, height, falling, along }], drop, fallen, reachesSea } or null when
// the spring is not on land. `along` is the distance from the spring over the surface, `fallen` the
// metres of height lost in free fall, `drop` all the height lost.
export function traceWaterfall(terrain, spring, maxLength = 2600) {
  const { heights, size, grid } = terrain;
  const at = (n, e) => sampleHeight(heights, size, grid, n, e);
  let n = spring.north;
  let e = spring.east;
  let h = at(n, e);
  if (h === NO_GROUND || h <= 0.5) return null;
  const points = [{ north: n, east: e, height: h, falling: false, along: 0 }];
  let along = 0;
  let fallen = 0;
  let dirN = 0;
  let dirE = 0;
  let reachesSea = false;
  for (let i = 0; i < maxLength / STEP; i++) {
    // downhill: the gradient over one cell
    const gn = at(n + CELL, e) - at(n - CELL, e);
    const ge = at(n, e + CELL) - at(n, e - CELL);
    const len = Math.hypot(gn, ge);
    if (len < 0.02) {
      // level ground: keep going the way the water was running, for a while
      if (dirN === 0 && dirE === 0) break;
    } else {
      // a little of the old direction keeps the stream from zigzagging between cells
      const wn = -gn / len;
      const we = -ge / len;
      const mix = Math.hypot(dirN * 0.35 + wn, dirE * 0.35 + we) || 1;
      dirN = (dirN * 0.35 + wn) / mix;
      dirE = (dirE * 0.35 + we) / mix;
    }
    const nn = n + dirN * STEP;
    const ee = e + dirE * STEP;
    const hh = at(nn, ee);
    if (hh === NO_GROUND) break; // over the rim of a floating island
    if (hh > h + 0.4) break; // a hollow: the water stays here
    const falling = (h - hh) / STEP > STEEP;
    along += Math.hypot(STEP, h - hh);
    if (falling) fallen += h - hh;
    n = nn;
    e = ee;
    h = Math.min(h, hh);
    points.push({ north: n, east: e, height: h, falling, along });
    if (h <= 0.3) {
      reachesSea = true;
      break;
    }
  }
  if (points.length < 4) return null;
  return { points, drop: points[0].height - h, fallen, reachesSea };
}

// The falls of a stream: stretches of free fall, each { from, to (indices of points), height }.
export function fallsOf(stream, minHeight = 25) {
  const out = [];
  let start = -1;
  for (let i = 1; i <= stream.points.length; i++) {
    const falling = i < stream.points.length && stream.points[i].falling;
    if (falling && start < 0) start = i - 1;
    if (!falling && start >= 0) {
      const height = stream.points[start].height - stream.points[i - 1].height;
      if (height >= minHeight) out.push({ from: start, to: i - 1, height });
      start = -1;
    }
  }
  return out;
}
