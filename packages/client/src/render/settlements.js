// Draws a generated settlement: houses, the building in the middle, roads, palms and windmills as one
// static mesh, and the cars on its roads as one small mesh that is moved every frame.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial, createHouseMaterial, SURFACE } from './common.js';

// Colours per style: walls and roofs to pick from, the road, and the car paints.
const LOOK = {
  coast: {
    walls: [
      [0.94, 0.92, 0.86],
      [0.95, 0.8, 0.36],
      [0.9, 0.42, 0.34],
      [0.4, 0.68, 0.86],
      [0.5, 0.78, 0.5],
      [0.94, 0.62, 0.74],
    ],
    roofs: [
      [0.72, 0.28, 0.18],
      [0.62, 0.24, 0.16],
      [0.78, 0.4, 0.22],
    ],
    road: [0.3, 0.3, 0.32],
  },
  oasis: {
    walls: [
      [0.86, 0.74, 0.54],
      [0.8, 0.66, 0.46],
      [0.92, 0.84, 0.68],
    ],
    roofs: [
      [0.78, 0.66, 0.47],
      [0.7, 0.58, 0.4],
    ],
    road: [0.62, 0.52, 0.36],
  },
  nordic: {
    walls: [
      [0.7, 0.16, 0.14],
      [0.16, 0.34, 0.56],
      [0.86, 0.68, 0.14],
      [0.2, 0.44, 0.3],
    ],
    roofs: [
      [0.92, 0.94, 0.97],
      [0.86, 0.9, 0.95],
    ],
    road: [0.6, 0.63, 0.68],
  },
  mining: {
    walls: [
      [0.34, 0.33, 0.32],
      [0.42, 0.36, 0.3],
      [0.28, 0.3, 0.33],
    ],
    roofs: [
      [0.46, 0.24, 0.16],
      [0.3, 0.3, 0.32],
    ],
    road: [0.2, 0.19, 0.19],
  },
  stilts: {
    walls: [
      [0.56, 0.4, 0.24],
      [0.2, 0.62, 0.7],
      [0.92, 0.5, 0.3],
      [0.96, 0.82, 0.34],
      [0.64, 0.48, 0.3],
    ],
    roofs: [
      [0.74, 0.62, 0.34],
      [0.66, 0.54, 0.28],
    ],
    road: [0.5, 0.38, 0.24],
  },
  sky: {
    walls: [
      [0.94, 0.94, 0.96],
      [0.88, 0.9, 0.95],
    ],
    roofs: [
      [0.2, 0.42, 0.74],
      [0.16, 0.56, 0.62],
      [0.5, 0.3, 0.66],
    ],
    road: [0.74, 0.74, 0.78],
  },
  outpost: {
    walls: [
      [0.7, 0.72, 0.74],
      [0.82, 0.5, 0.16],
    ],
    roofs: [[0.5, 0.52, 0.55]],
    road: [0.5, 0.5, 0.5],
  },
  lighthouse: { walls: [[0.94, 0.94, 0.92]], roofs: [[0.7, 0.16, 0.14]], road: [0.5, 0.5, 0.5] },
};
const CAR_PAINT = [
  [0.78, 0.16, 0.14],
  [0.16, 0.36, 0.7],
  [0.92, 0.9, 0.86],
  [0.92, 0.72, 0.12],
  [0.16, 0.5, 0.3],
];
const DARK = [0.12, 0.12, 0.13];
const WOOD = [0.42, 0.3, 0.18];

// What the walls and the roofs of a style are made of (see SURFACE in common.js).
const MADE_OF = {
  coast: { wall: SURFACE.plaster, roof: SURFACE.tiles },
  oasis: { wall: SURFACE.plaster, roof: SURFACE.plaster },
  nordic: { wall: SURFACE.planks, roof: SURFACE.plaster },
  mining: { wall: SURFACE.plaster, roof: SURFACE.planks },
  stilts: { wall: SURFACE.planks, roof: SURFACE.plaster },
  sky: { wall: SURFACE.plaster, roof: SURFACE.tiles },
  outpost: { wall: SURFACE.plaster, roof: SURFACE.plaster },
  lighthouse: { wall: SURFACE.plaster, roof: SURFACE.tiles },
};
const GLASS = [0.16, 0.22, 0.3];
const LAMP = [1.0, 0.72, 0.36]; // a window with the light on
const FRAME = [0.93, 0.92, 0.88];

// Adds shapes standing at (x, z) and turned by `rot` (a heading: 0 = facing north) to a MeshBuilder.
// made: what walls and roofs are made of, { wall, roof }.
function shapes(b, x, z, rot, made = { wall: 0, roof: 0 }) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  // local: lx to the right, lz along the heading; render space: x east, z south
  const P = (lx, y, lz) => [x + lx * c + lz * s, y, z + lx * s - lz * c];
  const as = (kind, draw) => {
    b.kind = kind;
    draw();
    b.kind = 0;
  };
  const box = (lx0, lx1, y0, y1, lz0, lz1, color, kind = 0) => {
    const k = [
      P(lx0, y0, lz0),
      P(lx1, y0, lz0),
      P(lx1, y0, lz1),
      P(lx0, y0, lz1),
      P(lx0, y1, lz0),
      P(lx1, y1, lz0),
      P(lx1, y1, lz1),
      P(lx0, y1, lz1),
    ];
    as(kind, () => {
      b.quad(k[0], k[1], k[5], k[4], color);
      b.quad(k[1], k[2], k[6], k[5], color);
      b.quad(k[2], k[3], k[7], k[6], color);
      b.quad(k[3], k[0], k[4], k[7], color);
      b.quad(k[4], k[5], k[6], k[7], color);
    });
  };
  return {
    P,
    box,
    // a ridge roof along lx (the long side), `rise` above the eaves
    gable(w, d, y, rise, roof, wall, over = 0.5) {
      const hw = w / 2 + over;
      const hd = d / 2 + over;
      as(made.roof, () => {
        b.quad(P(-hw, y, -hd), P(hw, y, -hd), P(hw, y + rise, 0), P(-hw, y + rise, 0), roof);
        b.quad(P(hw, y, hd), P(-hw, y, hd), P(-hw, y + rise, 0), P(hw, y + rise, 0), roof);
      });
      as(made.wall, () => {
        b.tri(P(-w / 2, y, -d / 2), P(-w / 2, y, d / 2), P(-w / 2, y + rise, 0), wall);
        b.tri(P(w / 2, y, d / 2), P(w / 2, y, -d / 2), P(w / 2, y + rise, 0), wall);
      });
    },
    // a roof coming to a point: thatch, a cone, a dome
    pyramid(w, d, y, rise, roof, over = 0.4) {
      const hw = w / 2 + over;
      const hd = d / 2 + over;
      const top = P(0, y + rise, 0);
      const k = [P(-hw, y, -hd), P(hw, y, -hd), P(hw, y, hd), P(-hw, y, hd)];
      as(made.roof, () => {
        for (let i = 0; i < 4; i++) b.tri(k[i], k[(i + 1) % 4], top, roof);
      });
    },
    // one slope, high at the back
    shed(w, d, y, rise, roof, wall) {
      const hw = w / 2 + 0.3;
      const hd = d / 2 + 0.3;
      as(made.roof, () => b.quad(P(-hw, y, -hd), P(hw, y, -hd), P(hw, y + rise, hd), P(-hw, y + rise, hd), roof));
      as(made.wall, () => {
        b.tri(P(-w / 2, y, -d / 2), P(-w / 2, y, d / 2), P(-w / 2, y + rise, d / 2), wall);
        b.tri(P(w / 2, y, d / 2), P(w / 2, y, -d / 2), P(w / 2, y + rise, d / 2), wall);
        b.quad(P(-w / 2, y, d / 2), P(w / 2, y, d / 2), P(w / 2, y + rise, d / 2), P(-w / 2, y + rise, d / 2), wall);
      });
    },
    // Windows on the four sides of a box w x d that stands on y0 and is h high: a pale frame and the
    // glass, a row for every storey. Some have the light on (they shine when the sun is low).
    // `seed` makes every house different; `door`: leave room for a door in the middle of the front.
    windows(w, d, y0, h, seed, { door = true, tall = 1.1, storey = 2.9, lit = 0.42 } = {}) {
      const storeys = Math.max(1, Math.floor(h / storey));
      let n = seed;
      const pane = (side, a, yl) => {
        // side 0: the front (lz = -d/2), 1: the back, 2: the left (lx = -w/2), 3: the right
        const flat = (grow, out, color) => {
          const a0 = a - 0.5 - grow;
          const a1 = a + 0.5 + grow;
          const lo = yl - grow;
          const hi = yl + tall + grow;
          const at = side < 2 ? (side === 0 ? -1 : 1) * (d / 2 + out) : (side === 2 ? -1 : 1) * (w / 2 + out);
          if (side < 2) b.quad(P(a0, lo, at), P(a1, lo, at), P(a1, hi, at), P(a0, hi, at), color);
          else b.quad(P(at, lo, a0), P(at, lo, a1), P(at, hi, a1), P(at, hi, a0), color);
        };
        flat(0.13, 0.05, FRAME);
        n++;
        const on = Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1 < lit;
        as(on ? SURFACE.window : 0, () => flat(0, 0.11, on ? LAMP : GLASS));
      };
      for (let f = 0; f < storeys; f++) {
        const yl = y0 + 1.15 + f * storey;
        for (let side = 0; side < 4; side++) {
          const length = side < 2 ? w : d;
          const count = Math.max(1, Math.floor(length / 3.4));
          for (let i = 0; i < count; i++) {
            const a = ((i + 0.5) / count - 0.5) * length;
            if (door && f === 0 && side === 0 && Math.abs(a) < 1.4) continue;
            pane(side, a, yl);
          }
        }
      }
    },
  };
}

function drawBuilding(b, look, bd, x, yBase, z, index = 0) {
  const made = look.made;
  const sh = shapes(b, x, z, bd.rot, made);
  const wall = look.walls[bd.tone % look.walls.length];
  const roof = look.roofs[bd.tone % look.roofs.length];
  const seed = index * 17 + bd.tone * 3 + 1;
  // the long side of the plan runs along lx
  const w = bd.w;
  const d = bd.d;
  const y0 = yBase + bd.y;
  const top = y0 + bd.h;
  const foot = yBase + bd.ground - 1.2;
  if (bd.stilts) {
    // posts down to the ground or the water
    for (const [px, pz] of [
      [-w / 2 + 0.4, -d / 2 + 0.4],
      [w / 2 - 0.4, -d / 2 + 0.4],
      [w / 2 - 0.4, d / 2 - 0.4],
      [-w / 2 + 0.4, d / 2 - 0.4],
    ])
      sh.box(px - 0.15, px + 0.15, foot - 1.5, y0, pz - 0.15, pz + 0.15, WOOD);
    sh.box(-w / 2 - 0.5, w / 2 + 0.5, y0 - 0.2, y0, -d / 2 - 0.5, d / 2 + 0.5, WOOD, SURFACE.planks);
  }
  const base = bd.stilts ? y0 : foot;
  const door = () => sh.box(-0.6, 0.6, y0, y0 + 2.1, -d / 2 - 0.06, -d / 2, DARK);
  switch (bd.kind) {
    case 'church': {
      sh.box(-w / 2, w / 2, base, top, -d / 2, d / 2, wall, made.wall);
      // the ridge runs along the nave (the long side, lz)
      const nave = shapes(b, x, z, bd.rot + Math.PI / 2, made);
      nave.gable(d, w, top, w * 0.45, roof, wall);
      sh.box(-2.6, 2.6, base, y0 + bd.tower, d / 2 - 5.2, d / 2, wall, made.wall);
      sh.pyramid(5.2, 5.2, y0 + bd.tower, 7, roof, 0.3);
      sh.windows(w, d, y0 + 1.2, bd.h - 1.2, seed, { door: false, tall: 3.2, storey: 8, lit: 0.7 });
      sh.box(-1.1, 1.1, y0, y0 + 3, -d / 2 - 0.06, -d / 2, DARK);
      break;
    }
    case 'domeHall':
      sh.box(-w / 2, w / 2, base, top, -d / 2, d / 2, wall, made.wall);
      sh.box(-w / 2 - 0.3, w / 2 + 0.3, top, top + 0.7, -d / 2 - 0.3, d / 2 + 0.3, roof, made.roof);
      sh.pyramid(w * 0.62, d * 0.62, top + 0.7, 5.5, [0.3, 0.62, 0.66], 0);
      sh.box(w / 2 + 3, w / 2 + 6, base, y0 + bd.tower, -1.5, 1.5, wall, made.wall);
      sh.pyramid(3.4, 3.4, y0 + bd.tower, 4, [0.3, 0.62, 0.66], 0.2);
      sh.windows(w, d, y0 + 0.8, bd.h - 0.8, seed, { tall: 2.4, storey: 6, lit: 0.6 });
      door();
      break;
    case 'works': {
      sh.box(-w / 2, w / 2, base, top, -d / 2, d / 2, wall, made.wall);
      // a saw-tooth factory roof
      for (let i = 0; i < 4; i++) {
        const z0 = -d / 2 + (i * d) / 4;
        const part = shapes(b, sh.P(0, 0, z0 + d / 8)[0], sh.P(0, 0, z0 + d / 8)[2], bd.rot, made);
        part.shed(w, d / 4, top, 2.6, roof, wall);
      }
      for (let i = 0; i < (bd.chimneys || 0); i++) {
        const cx = w / 2 + 4 + i * 6;
        sh.box(cx - 1.1, cx + 1.1, base, y0 + 30 + i * 6, -1.1, 1.1, [0.5, 0.26, 0.2], SURFACE.plaster);
      }
      sh.windows(w, d, y0 + 1.5, bd.h - 1.5, seed, { tall: 1.8, storey: 4, lit: 0.75 });
      sh.box(-2, 2, y0, y0 + 3.6, -d / 2 - 0.06, -d / 2, DARK);
      break;
    }
    case 'spire':
      sh.box(-w / 2, w / 2, base, top, -d / 2, d / 2, wall, made.wall);
      sh.pyramid(w, d, top, 14, roof, 0.8);
      sh.box(-w / 2 - 1.2, w / 2 + 1.2, y0 + bd.h * 0.55, y0 + bd.h * 0.55 + 0.6, -d / 2 - 1.2, d / 2 + 1.2, roof, made.roof);
      sh.windows(w, d, y0, bd.h, seed, { tall: 1.6, storey: 4.2, lit: 0.5 });
      door();
      break;
    case 'lighthouse':
      sh.box(-3.2, 3.2, base, y0 + bd.h * 0.5, -3.2, 3.2, wall, made.wall);
      sh.box(-2.5, 2.5, y0 + bd.h * 0.5, y0 + bd.h * 0.8, -2.5, 2.5, roof, made.wall);
      sh.box(-2.1, 2.1, y0 + bd.h * 0.8, top, -2.1, 2.1, wall, made.wall);
      sh.box(-2.8, 2.8, top, top + 0.4, -2.8, 2.8, DARK);
      // the lamp room shines at dusk like a window
      sh.box(-1.5, 1.5, top + 0.4, top + 3, -1.5, 1.5, [1, 0.92, 0.5], SURFACE.window);
      sh.pyramid(3.6, 3.6, top + 3, 2.4, roof, 0.3);
      sh.box(-0.6, 0.6, y0, y0 + 2.1, -3.26, -3.2, DARK);
      break;
    case 'module':
      sh.box(-w / 2, w / 2, base, top, -d / 2, d / 2, wall, made.wall);
      sh.box(-w / 2 - 0.2, w / 2 + 0.2, top, top + 0.3, -d / 2 - 0.2, d / 2 + 0.2, roof, made.roof);
      if (bd.mast) {
        sh.box(w / 2 + 2.8, w / 2 + 3.2, base, y0 + bd.mast, -0.2, 0.2, [0.8, 0.2, 0.16]);
        sh.box(w / 2 + 1.6, w / 2 + 4.4, y0 + bd.mast * 0.8, y0 + bd.mast * 0.8 + 0.2, -0.1, 0.1, [0.85, 0.85, 0.85]);
      }
      sh.windows(w, d, y0, bd.h, seed, { tall: 0.8, lit: 0.6 });
      door();
      break;
    default: {
      sh.box(-w / 2, w / 2, base, top, -d / 2, d / 2, wall, made.wall);
      const kind = look.roofKind;
      if (kind === 'flat') {
        sh.box(-w / 2 - 0.25, w / 2 + 0.25, top, top + 0.55, -d / 2 - 0.25, d / 2 + 0.25, roof, made.roof);
        if (bd.tone % 3 === 0) sh.pyramid(w * 0.5, d * 0.5, top + 0.55, 2.2, [0.3, 0.62, 0.66], 0);
      } else if (kind === 'steep') sh.gable(w, d, top, d * 0.75, roof, wall, 0.6);
      else if (kind === 'shed') sh.shed(w, d, top, 1.6, roof, wall);
      else if (kind === 'thatch') sh.pyramid(w, d, top, 3.4, roof, 1.0);
      else if (kind === 'cone') sh.pyramid(w, d, top, 6.5, roof, 0.7);
      else sh.gable(w, d, top, d * 0.42, roof, wall);
      // a door, windows on every side, a chimney on some
      door();
      sh.windows(w, d, y0, bd.h, seed);
      if (kind !== 'flat' && kind !== 'thatch' && bd.tone % 2 === 0)
        sh.box(w / 4 - 0.4, w / 4 + 0.4, top, top + 3.2, -0.4, 0.4, [0.4, 0.32, 0.28], SURFACE.plaster);
    }
  }
}

function drawProp(b, p, x, y, z) {
  const sh = shapes(b, x, z, p.heading || 0);
  const k = p.size || 1;
  if (p.kind === 'palm') {
    sh.box(-0.18, 0.18, y - 0.5, y + 6.5 * k, -0.18, 0.18, [0.46, 0.36, 0.22]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tip = [x + Math.cos(a) * 3.4 * k, y + 5.6 * k, z + Math.sin(a) * 3.4 * k];
      const side = [x + Math.cos(a + 0.5) * 1.3 * k, y + 6.6 * k, z + Math.sin(a + 0.5) * 1.3 * k];
      b.tri([x, y + 6.7 * k, z], side, tip, [0.2, 0.5, 0.22]);
    }
  } else if (p.kind === 'windmill') {
    sh.box(-0.35, 0.35, y - 0.5, y + 22, -0.35, 0.35, [0.92, 0.92, 0.94]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + (x % 7);
      b.tri(
        [x, y + 22, z + 0.6],
        [x + Math.cos(a) * 9, y + 22 + Math.sin(a) * 9, z + 0.6],
        [x + Math.cos(a + 0.12) * 9, y + 22 + Math.sin(a + 0.12) * 9, z + 0.6],
        [0.95, 0.95, 0.97],
      );
    }
  } else if (p.kind === 'pier') {
    sh.box(-1.6, 1.6, y, y + 0.25, -p.length / 2, p.length / 2, WOOD, SURFACE.planks);
    for (let along = -p.length / 2; along <= p.length / 2; along += 8)
      for (const side of [-1.4, 1.4]) sh.box(side - 0.14, side + 0.14, y - 4.5, y, along - 0.14, along + 0.14, [0.34, 0.25, 0.16]);
  }
}

// A flat ribbon along a polyline of { x, y, z } points.
function ribbon(b, pts, width, color) {
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * (width / 2);
    const nz = (dx / len) * (width / 2);
    b.quad([p.x - nx, p.y, p.z - nz], [p.x + nx, p.y, p.z + nz], [q.x + nx, q.y, q.z + nz], [q.x - nx, q.y, q.z - nz], color);
  }
}

// gen: output of generateSettlement; island: its definition (for the place in the world).
// Returns { group, centre (THREE.Vector3), radius, update(time) }.
export function createSettlement(gen, island) {
  const look = { ...(LOOK[gen.style] || LOOK.coast) };
  look.roofKind =
    { coast: 'gable', oasis: 'flat', nordic: 'steep', mining: 'shed', stilts: 'thatch', sky: 'cone', outpost: 'flat', lighthouse: 'gable' }[
      gen.style
    ] || 'gable';
  look.made = MADE_OF[gen.style] || MADE_OF.coast;
  const base = island.altitude || 0;
  const toX = (east) => island.east + east;
  const toZ = (north) => -(island.north + north);
  const b = new MeshBuilder();
  gen.buildings.forEach((bd, i) => drawBuilding(b, look, bd, toX(bd.east), base, toZ(bd.north), i));
  for (const p of gen.props) drawProp(b, p, toX(p.east), base + p.y, toZ(p.north));
  const roads = gen.roads.map((road) => road.map((p) => ({ x: toX(p.east), y: base + p.y + 0.22, z: toZ(p.north) })));
  for (const road of roads) ribbon(b, road, gen.style === 'nordic' || gen.style === 'oasis' ? 5 : 6, look.road);
  const group = new THREE.Group();
  const material = createHouseMaterial();
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -1;
  const mesh = new THREE.Mesh(b.build(), material);
  mesh.matrixAutoUpdate = false;
  group.add(mesh);

  // ----- cars: one mesh, rebuilt in place every frame -----
  const car = new MeshBuilder();
  car.box(0, 0.75, 0, 1.8, 0.9, 4.2, [1, 1, 1]);
  car.box(0, 1.45, 0.3, 1.6, 0.6, 2.2, [0.6, 0.6, 0.6]);
  const template = { positions: Float32Array.from(car.positions), normals: Float32Array.from(car.normals), colors: Float32Array.from(car.colors) };
  const vertsPerCar = template.positions.length / 3;
  const routes = gen.routes
    .filter((r) => roads[r.road] && roads[r.road].length >= 2)
    .map((r) => {
      const pts = roads[r.road];
      const lengths = [0];
      for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      return { pts, lengths, total: lengths[lengths.length - 1], offset: r.offset, speed: r.speed, paint: CAR_PAINT[r.tone % CAR_PAINT.length] };
    });
  let cars = null;
  if (routes.length) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(routes.length * vertsPerCar * 3);
    const normals = new Float32Array(routes.length * vertsPerCar * 3);
    const colors = new Float32Array(routes.length * vertsPerCar * 3);
    routes.forEach((route, n) => {
      for (let i = 0; i < vertsPerCar; i++) {
        const tone = template.colors[i * 3];
        // the body takes the paint, the cabin stays as glass
        const paint = tone > 0.9 ? route.paint : [0.14, 0.18, 0.24];
        colors.set(paint, (n * vertsPerCar + i) * 3);
      }
    });
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    cars = new THREE.Mesh(geometry, createLitMaterial());
    cars.frustumCulled = false;
    cars.matrixAutoUpdate = false;
    group.add(cars);
  }
  const centre = new THREE.Vector3(toX(gen.east), base, toZ(gen.north));
  const update = (time) => {
    if (!cars) return;
    const positions = cars.geometry.attributes.position.array;
    const normals = cars.geometry.attributes.normal.array;
    routes.forEach((route, n) => {
      // there and back along the road
      let s = (time * route.speed + route.offset * route.total * 2) % (route.total * 2);
      const back = s > route.total;
      if (back) s = route.total * 2 - s;
      let i = 1;
      while (i < route.lengths.length - 1 && route.lengths[i] < s) i++;
      const a = route.pts[i - 1];
      const q = route.pts[i];
      const t = (s - route.lengths[i - 1]) / (route.lengths[i] - route.lengths[i - 1] || 1);
      let dx = q.x - a.x;
      let dz = q.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      if (back) {
        dx = -dx;
        dz = -dz;
      }
      // keep to the right-hand side of the road
      const x = a.x + (q.x - a.x) * t - dz * 1.5;
      const y = a.y + (q.y - a.y) * t;
      const z = a.z + (q.z - a.z) * t + dx * 1.5;
      const o = n * vertsPerCar * 3;
      for (let k = 0; k < template.positions.length; k += 3) {
        const lx = template.positions[k];
        const lz = template.positions[k + 2];
        // the car's local -z is its front
        positions[o + k] = x - lx * dz - lz * dx;
        positions[o + k + 1] = y + template.positions[k + 1];
        positions[o + k + 2] = z + lx * dx - lz * dz;
        const nx = template.normals[k];
        const nz = template.normals[k + 2];
        normals[o + k] = -nx * dz - nz * dx;
        normals[o + k + 1] = template.normals[k + 1];
        normals[o + k + 2] = nx * dx - nz * dz;
      }
    });
    cars.geometry.attributes.position.needsUpdate = true;
    cars.geometry.attributes.normal.needsUpdate = true;
  };
  update(0);
  return { group, centre, radius: gen.radius, name: gen.name, update, buildings: gen.buildings.length };
}
