// Settlements: villages and towns on the islands, generated from a few numbers in the world file.
//
// Each settlement has a style - the culture of its island - that decides how the streets run, what
// the houses look like and what stands in the middle. The generator is deterministic (seeded) and
// has no rendering in it, so it runs in tests too. Everything it returns is in island coordinates
// (metres north and east of the island centre, heights above the island base).
//
// Layout archetypes (from how real settlements of these kinds are laid out, simplified):
//   coast    a fishing town: a main street towards the airfield, cross lanes, a church in the middle
//   oasis    a desert town: a tight grid of flat-roofed houses, a domed hall and a tower, palms
//   nordic   a northern village: few colourful houses with steep roofs along one road
//   mining   a works: sheds, chimneys, rows of workers' houses
//   stilts   a village on stilts along a pier, over shallow water or low sand
//   sky      a town of towers and windmills on a floating island
//   outpost  a handful of modules and a mast
//   lighthouse  a lighthouse and the keeper's house

import { nextRandom } from '../../../flight-core/src/util.js';
import { sampleHeight, NO_GROUND, islandRects } from './terrain-gen.js';

export const SETTLEMENT_STYLES = {
  coast: {
    cross: 3,
    spacing: 17,
    setback: 12,
    house: [9, 13, 7, 9, 4.5, 6.5],
    roof: 'gable',
    minHeight: 1.8,
    maxSpread: 2.4,
    cars: 6,
    hall: 'church',
  },
  oasis: {
    cross: 4,
    spacing: 14,
    setback: 10,
    house: [8, 13, 8, 11, 3.5, 6],
    roof: 'flat',
    minHeight: 1.8,
    maxSpread: 2.2,
    cars: 4,
    hall: 'dome',
    palms: 40,
  },
  nordic: { cross: 1, spacing: 22, setback: 13, house: [8, 11, 6, 8, 4, 5.5], roof: 'steep', minHeight: 1.8, maxSpread: 3.2, cars: 3, hall: 'hall' },
  mining: {
    cross: 2,
    spacing: 16,
    setback: 11,
    house: [8, 11, 6, 8, 3.5, 4.5],
    roof: 'shed',
    minHeight: 1.8,
    maxSpread: 3.2,
    cars: 5,
    hall: 'works',
  },
  stilts: {
    cross: 0,
    spacing: 15,
    setback: 9,
    house: [6, 8, 5, 7, 3, 3.6],
    roof: 'thatch',
    minHeight: -1.2,
    maxSpread: 2.2,
    cars: 0,
    hall: 'longhouse',
    palms: 25,
    stilts: 2.2,
  },
  sky: {
    cross: 2,
    spacing: 18,
    setback: 12,
    house: [7, 9, 7, 9, 6, 11],
    roof: 'cone',
    minHeight: 1.8,
    maxSpread: 2.6,
    cars: 2,
    hall: 'spire',
    windmills: 4,
  },
  outpost: { cross: 0, spacing: 16, setback: 10, house: [7, 9, 5, 6, 3, 3.4], roof: 'flat', minHeight: 1.8, maxSpread: 3, cars: 0, hall: 'mast' },
  lighthouse: {
    cross: 0,
    spacing: 20,
    setback: 12,
    house: [8, 9, 6, 7, 3.6, 4],
    roof: 'gable',
    minHeight: 1.8,
    maxSpread: 5,
    cars: 0,
    hall: 'lighthouse',
  },
};

// Distance from a point to the nearest runway or apron of the island (0 inside).
function fieldDistance(rects, north, east) {
  let best = Infinity;
  for (const r of rects) {
    const dn = north - r.n;
    const de = east - r.e;
    const along = Math.abs(dn * r.cos + de * r.sin) - r.halfLength;
    const cross = Math.abs(-dn * r.sin + de * r.cos) - r.halfWidth;
    const d = Math.hypot(Math.max(0, along), Math.max(0, cross));
    if (d < best) best = d;
  }
  return best;
}

export function generateSettlement(island, terrain, def) {
  const style = SETTLEMENT_STYLES[def.style] || SETTLEMENT_STYLES.coast;
  const rng = { state: ((def.seed ?? 1) * 2654435761 + (island.seed || 0)) >>> 0 || 1 };
  const rnd = (a = 1, b) => (b === undefined ? nextRandom(rng) * a : a + nextRandom(rng) * (b - a));
  const rects = islandRects(island);
  const height = (north, east) => sampleHeight(terrain.heights, terrain.size, terrain.grid, north, east);

  // Lowest and highest ground under a rectangle; null where there is no ground or it is too wet.
  const footing = (north, east, w, d, rot) => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    let lo = Infinity;
    let hi = -Infinity;
    for (const [lx, lz] of [
      [0, 0],
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ]) {
      const h = height(north + lx * s + lz * c, east + lx * c - lz * s);
      if (h === NO_GROUND || h < style.minHeight) return null;
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
    return { lo, hi };
  };

  // the centre: the flattest dry place near the wished position, clear of the airfield
  const search = def.search ?? 360;
  let centre = null;
  for (let dn = -search; dn <= search; dn += 24)
    for (let de = -search; de <= search; de += 24) {
      if (dn * dn + de * de > search * search) continue;
      const n = def.north + dn;
      const e = def.east + de;
      const f = footing(n, e, 70, 70, 0);
      if (!f || fieldDistance(rects, n, e) < 130) continue;
      const score = f.hi - f.lo + Math.hypot(dn, de) * 0.004;
      if (!centre || score < centre.score) centre = { north: n, east: e, score };
    }
  const out = {
    id: def.id,
    name: def.name,
    style: def.style,
    north: def.north,
    east: def.east,
    radius: def.radius,
    buildings: [],
    props: [],
    roads: [],
    routes: [],
  };
  if (!centre) return out;
  out.north = centre.north;
  out.east = centre.east;

  // ----- placing things -----
  const taken = []; // { north, east, r } circles of what already stands
  const free = (north, east, r) => taken.every((t) => Math.hypot(t.north - north, t.east - east) > t.r + r);
  const place = (north, east, w, d, h, rot, kind, extra = {}) => {
    const r = Math.hypot(w, d) / 2;
    if (!free(north, east, r * 0.92)) return null;
    if (fieldDistance(rects, north, east) < 70) return null;
    const f = footing(north, east, w, d, rot);
    if (!f || f.hi - f.lo > style.maxSpread) return null;
    const lift = style.stilts || 0;
    // walls start at the lowest corner of the plot; a house on stilts stands above the ground or the water
    const y = lift ? Math.max(f.hi, 0.4) + lift : f.lo;
    const b = { north, east, y, ground: f.lo, w, d, h, rot, kind, stilts: lift, tone: Math.floor(rnd(6)), ...extra };
    taken.push({ north, east, r });
    out.buildings.push(b);
    return b;
  };

  // the direction of the main street: towards the airfield if there is one near
  let mainHeading = rnd(Math.PI);
  let field = null;
  for (const r of rects) {
    const d = Math.hypot(r.n - centre.north, r.e - centre.east);
    if (r.kind === 'runway' && d < 2600 && (!field || d < field.d)) field = { r, d };
  }
  if (field) mainHeading = Math.atan2(field.r.e - centre.east, field.r.n - centre.north);

  // what stands in the middle
  const hall = style.hall;
  const mid = (w, d, h, kind, extra) => place(centre.north, centre.east, w, d, h, mainHeading, kind, extra);
  if (hall === 'church') mid(11, 20, 8, 'church', { tower: 19 });
  else if (hall === 'dome') mid(18, 18, 7, 'domeHall', { tower: 24 });
  else if (hall === 'hall') mid(12, 18, 6, 'hall');
  else if (hall === 'works') mid(22, 34, 10, 'works', { chimneys: 2 });
  else if (hall === 'longhouse') mid(8, 16, 4, 'longhouse');
  else if (hall === 'spire') mid(11, 11, 34, 'spire');
  else if (hall === 'mast') mid(8, 8, 3.2, 'module', { mast: 26 });
  else if (hall === 'lighthouse') mid(7, 7, 30, 'lighthouse');

  // ----- streets -----
  const streets = [];
  const addStreet = (north, east, heading, length) => streets.push({ north, east, heading, length });
  const radius = def.radius;
  addStreet(centre.north, centre.east, mainHeading, radius * 2);
  for (let i = 0; i < style.cross; i++) {
    const at = style.cross === 1 ? 0 : ((i / (style.cross - 1)) * 2 - 1) * radius * 0.62;
    addStreet(
      centre.north + Math.cos(mainHeading) * at,
      centre.east + Math.sin(mainHeading) * at,
      mainHeading + Math.PI / 2,
      radius * (1.25 - Math.abs(at) / radius) * 1.3,
    );
  }
  // houses on both sides of every street
  const [w0, w1, d0, d1, h0, h1] = style.house;
  const wanted = def.houses ?? 30;
  for (const st of streets) {
    const c = Math.cos(st.heading);
    const s = Math.sin(st.heading);
    for (let along = -st.length / 2; along <= st.length / 2 && out.buildings.length < wanted + 1; along += style.spacing + rnd(5)) {
      for (const side of [-1, 1]) {
        if (rnd() < 0.14) continue; // a gap: a yard, a garden
        const w = rnd(w0, w1);
        const d = rnd(d0, d1);
        const off = style.setback + d / 2 + rnd(2);
        const n = st.north + c * along - s * off * side;
        const e = st.east + s * along + c * off * side;
        if (Math.hypot(n - centre.north, e - centre.east) > radius) continue;
        place(n, e, w, d, rnd(h0, h1), st.heading + (rnd() < 0.5 ? 0 : Math.PI), 'house');
      }
    }
  }

  // ----- roads: the streets, and a road to the airfield -----
  const trace = (north, east, heading, length, from = -length / 2) => {
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    let run = [];
    const flush = () => {
      if (run.length >= 3) out.roads.push(run);
      run = [];
    };
    for (let along = from; along <= from + length + 0.1; along += 14) {
      const n = north + c * along;
      const e = east + s * along;
      const h = height(n, e);
      if (h === NO_GROUND || h < Math.max(0.6, style.minHeight) || fieldDistance(rects, n, e) < 12) flush();
      else run.push({ north: n, east: e, y: h });
    }
    flush();
  };
  if (style.stilts) {
    // a pier instead of streets: planks on posts along the main axis
    out.props.push({
      kind: 'pier',
      north: centre.north,
      east: centre.east,
      heading: mainHeading,
      length: radius * 1.6,
      y: Math.max(0.4, height(centre.north, centre.east)) + style.stilts - 0.3,
    });
  } else {
    for (const st of streets) trace(st.north, st.east, st.heading, st.length);
    if (field) trace(centre.north, centre.east, mainHeading, field.d - 40, 0);
  }
  // cars drive on the longest roads
  const byLength = [...out.roads].sort((a, b) => b.length - a.length);
  for (let i = 0; i < Math.min(style.cars, byLength.length * 3); i++)
    out.routes.push({ road: out.roads.indexOf(byLength[i % byLength.length]), offset: rnd(), speed: rnd(7, 12), tone: Math.floor(rnd(5)) });

  // ----- props -----
  const scatter = (count, kind, extra) => {
    for (let i = 0, tries = 0; i < count && tries < count * 12; tries++) {
      const a = rnd(Math.PI * 2);
      const r = Math.sqrt(rnd()) * radius * 1.1;
      const n = centre.north + Math.cos(a) * r;
      const e = centre.east + Math.sin(a) * r;
      const h = height(n, e);
      if (h === NO_GROUND || h < 0.8 || !free(n, e, 3) || fieldDistance(rects, n, e) < 40) continue;
      out.props.push({ kind, north: n, east: e, y: h, size: rnd(0.8, 1.3), ...extra });
      taken.push({ north: n, east: e, r: 2 });
      i++;
    }
  };
  if (style.palms) scatter(style.palms, 'palm');
  if (style.windmills) scatter(style.windmills, 'windmill');
  return out;
}

// Every settlement of an island.
export function generateSettlements(island, terrain) {
  return (island.settlements || []).map((def) => generateSettlement(island, terrain, def));
}
