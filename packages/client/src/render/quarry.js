// A quarry as it is seen: heaps of ore that shrink as they are dug, the store with its growing
// pile, the fence, and the truck. All of it is built by code.
//
// Local coordinates of a site: x east, z south of the centre of the quarry; y is the real altitude.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial } from './common.js';

export const ORE_COLOR = {
  iron: [0.55, 0.3, 0.2],
  sulfur: [0.86, 0.78, 0.22],
  copper: [0.3, 0.62, 0.52],
  crystal: [0.55, 0.75, 0.95],
  moonstone: [0.82, 0.84, 0.92],
};

function random(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// A lumpy pile about 1 m in radius and 0.75 m high, in shades of grey (the material tints it).
function pileGeometry(seed) {
  const rnd = random(seed);
  const b = new MeshBuilder();
  const SIDES = 9;
  const rings = [
    [1, 0],
    [0.78, 0.34],
    [0.42, 0.62],
  ];
  const points = rings.map(([r, y], k) =>
    Array.from({ length: SIDES }, (_, i) => {
      const a = (i / SIDES) * Math.PI * 2 + k * 0.3;
      const j = 0.82 + rnd() * 0.36;
      return [Math.cos(a) * r * j, y * (0.85 + rnd() * 0.3), Math.sin(a) * r * j];
    }),
  );
  const top = [0, 0.78, 0];
  const shade = () => {
    const v = 0.72 + rnd() * 0.28;
    return [v, v, v];
  };
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < SIDES; i++) {
      const j = (i + 1) % SIDES;
      b.quad(points[k][j], points[k][i], points[k + 1][i], points[k + 1][j], shade());
    }
  const last = points[rings.length - 1];
  for (let i = 0; i < SIDES; i++) b.tri(last[(i + 1) % SIDES], last[i], top, shade());
  return b.build();
}

// quarry: entry of data/economy.json; layout: quarryLayout(...); ground(north, east): altitude.
// Returns { group, centre, setState(heaps, full, store, total), heapPosition(index, out) }.
export function createQuarrySite(quarry, layout, ground) {
  const group = new THREE.Group();
  const tint = ORE_COLOR[quarry.good] || [0.6, 0.6, 0.6];
  const local = (p) => ({ x: p.east - layout.centre.east, z: -(p.north - layout.centre.north), y: ground(p.north, p.east) });
  const centreY = ground(layout.centre.north, layout.centre.east);
  group.position.set(layout.centre.east, 0, -layout.centre.north);
  group.updateMatrix();

  // heaps: one small mesh each, scaled by what is left
  const oreMaterial = createLitMaterial({ tint });
  const shapes = [pileGeometry(11), pileGeometry(23), pileGeometry(37)];
  const HEAP_RADIUS = 3.3;
  const HEAP_HEIGHT = 3.4;
  const heaps = layout.heaps.map((p, i) => {
    const mesh = new THREE.Mesh(shapes[i % shapes.length], oreMaterial);
    const l = local(p);
    mesh.position.set(l.x, l.y - 0.1, l.z);
    mesh.rotation.y = i * 2.4;
    mesh.scale.set(HEAP_RADIUS, HEAP_HEIGHT, HEAP_RADIUS);
    group.add(mesh);
    return mesh;
  });

  // fixed things: the fence, the store, the ring on the ground where the truck tips its load
  const b = new MeshBuilder();
  const POSTS = Math.round((2 * Math.PI * layout.radius) / 11);
  for (let i = 0; i < POSTS; i++) {
    const a = (i / POSTS) * Math.PI * 2;
    const p = { north: layout.centre.north + Math.cos(a) * (layout.radius + 2.5), east: layout.centre.east + Math.sin(a) * (layout.radius + 2.5) };
    const l = local(p);
    if (l.y < 0.5) continue; // no posts in the sea
    b.box(l.x, l.y + 0.7, l.z, 0.22, 1.4, 0.22, i % 2 ? [0.95, 0.5, 0.1] : [0.92, 0.92, 0.9]);
    b.box(l.x, l.y + 1.5, l.z, 0.3, 0.2, 0.3, [0.2, 0.2, 0.22]);
  }
  const s = local(layout.store);
  // the ring: flat pieces lying on the ground
  const RING = 28;
  const R = 7;
  for (let i = 0; i < RING; i++) {
    const a0 = (i / RING) * Math.PI * 2;
    const a1 = ((i + 0.72) / RING) * Math.PI * 2;
    const at = (a, r) => {
      const p = { north: layout.store.north + Math.cos(a) * r, east: layout.store.east + Math.sin(a) * r };
      const l = local(p);
      return [l.x, l.y + 0.12, l.z];
    };
    b.quad(at(a0, R - 0.7), at(a0, R), at(a1, R), at(a1, R - 0.7), [0.25, 0.7, 1]);
  }
  // the store: a concrete bunker with a roof on posts, behind the ring (away from the heaps)
  const back = { north: layout.store.north - Math.cos(layout.heading) * 11, east: layout.store.east - Math.sin(layout.heading) * 11 };
  const k = local(back);
  const yaw = -layout.heading;
  const part = new MeshBuilder();
  part.box(0, 1.1, 0, 13, 2.2, 5, [0.62, 0.62, 0.6]);
  part.box(0, 2.3, 0, 13.4, 0.25, 5.4, [0.5, 0.5, 0.48]);
  for (const x of [-6, 6]) for (const z of [-2.2, 2.2]) part.box(x, 3.6, z, 0.3, 2.4, 0.3, [0.3, 0.3, 0.32]);
  part.box(0, 4.9, 0, 14, 0.25, 6.2, [0.85, 0.45, 0.12]);
  part.box(-4.6, 3.1, 2.75, 3.2, 1.2, 0.12, [0.95, 0.95, 0.9]); // a sign
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(k.x, k.y - 0.3, k.z);
  const v = new THREE.Vector3();
  for (let i = 0; i < part.positions.length; i += 3) {
    v.set(part.positions[i], part.positions[i + 1], part.positions[i + 2]).applyMatrix4(m);
    b.positions.push(v.x, v.y, v.z);
    v.set(part.normals[i], part.normals[i + 1], part.normals[i + 2]).transformDirection(m);
    b.normals.push(v.x, v.y, v.z);
    b.colors.push(part.colors[i], part.colors[i + 1], part.colors[i + 2]);
  }
  const fixed = new THREE.Mesh(b.build(), createLitMaterial({ side: THREE.DoubleSide }));
  fixed.matrixAutoUpdate = false;
  group.add(fixed);

  // the pile of the store: grows with what has been brought
  const stored = new THREE.Mesh(pileGeometry(51), oreMaterial);
  const side = { north: back.north + Math.sin(layout.heading) * 14, east: back.east - Math.cos(layout.heading) * 14 };
  const sl = local(side);
  stored.position.set(sl.x, sl.y - 0.1, sl.z);
  stored.visible = false;
  group.add(stored);

  const centre = new THREE.Vector3(layout.centre.east, centreY, -layout.centre.north);
  return {
    group,
    centre,
    storeY: s.y,
    // heaps: kg left in every heap; full: kg of a whole heap; store: kg in the store; total: kg of the layer
    setState(left, full, store, total) {
      for (let i = 0; i < heaps.length; i++) {
        const share = left ? Math.max(0, left[i] / full) : 1;
        heaps[i].visible = share > 0.001;
        if (!heaps[i].visible) continue;
        // the pile gets lower faster than it gets narrower: the blade takes the top off
        const w = 0.45 + 0.55 * Math.sqrt(share);
        heaps[i].scale.set(HEAP_RADIUS * w, HEAP_HEIGHT * (0.12 + 0.88 * share), HEAP_RADIUS * w);
      }
      const pile = total > 0 ? Math.min(1.25, Math.cbrt(store / total)) : 0;
      stored.visible = pile > 0.05;
      if (stored.visible) stored.scale.set(4.6 * pile, 5 * pile, 4.6 * pile);
    },
  };
}

// The quarry truck: a dump truck with a blade. Forward is -z (north when not turned).
// Returns { group, setLoad(share), update(speed, dt) }.
export function createTruckModel(oreTint = [0.55, 0.3, 0.2]) {
  const group = new THREE.Group();
  const b = new MeshBuilder();
  const YELLOW = [0.96, 0.72, 0.1];
  const DARK = [0.13, 0.13, 0.15];
  const STEEL = [0.55, 0.57, 0.6];
  b.box(0, 0.95, 0.3, 2.3, 0.4, 5.6, DARK); // frame
  b.box(0, 1.95, -1.55, 2.2, 1.6, 1.5, YELLOW); // cab
  b.box(0, 2.25, -2.32, 1.9, 0.75, 0.06, [0.5, 0.75, 0.9]); // windscreen
  b.box(0, 2.85, -1.55, 2.3, 0.14, 1.7, DARK); // roof
  b.box(0, 1.35, -2.6, 2.1, 0.5, 0.7, YELLOW); // bonnet
  // the bed: floor and three walls
  b.box(0, 1.25, 1.5, 2.5, 0.16, 3.4, STEEL);
  b.box(-1.2, 1.85, 1.5, 0.12, 1.1, 3.4, YELLOW);
  b.box(1.2, 1.85, 1.5, 0.12, 1.1, 3.4, YELLOW);
  b.box(0, 1.85, -0.15, 2.5, 1.1, 0.12, YELLOW);
  b.box(0, 1.85, 3.15, 2.5, 1.1, 0.12, YELLOW);
  // the blade in front, on two arms
  b.box(0, 0.75, -3.75, 3.1, 1.1, 0.2, STEEL);
  b.box(0, 0.22, -3.9, 3.1, 0.12, 0.35, [0.75, 0.76, 0.78]);
  for (const x of [-1.0, 1.0]) b.box(x, 0.8, -3.2, 0.18, 0.2, 1.1, DARK);
  // a beacon
  b.box(0, 3.02, -1.55, 0.26, 0.2, 0.26, [1, 0.5, 0.05]);
  const body = new THREE.Mesh(b.build(), createLitMaterial());
  group.add(body);

  // wheels: six boxes that turn
  const wheels = [];
  const wb = new MeshBuilder();
  wb.box(0, 0, 0, 0.5, 1.1, 1.1, [0.09, 0.09, 0.1]);
  wb.box(0, 0, 0, 0.54, 0.45, 0.45, [0.6, 0.6, 0.62]);
  const wheelGeometry = wb.build();
  const wheelMaterial = createLitMaterial();
  for (const [x, z] of [
    [-1.2, -1.9],
    [1.2, -1.9],
    [-1.2, 1.2],
    [1.2, 1.2],
    [-1.2, 2.5],
    [1.2, 2.5],
  ]) {
    const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheel.position.set(x, 0.55, z);
    group.add(wheel);
    wheels.push(wheel);
  }

  // the load in the bed
  const lb = new MeshBuilder();
  lb.loft(
    [
      [
        [-1.1, 0, -1.6],
        [1.1, 0, -1.6],
        [1.1, 0, 1.6],
        [-1.1, 0, 1.6],
      ],
      [
        [-0.95, 0.7, -1.3],
        [0.95, 0.7, -1.3],
        [0.95, 0.7, 1.3],
        [-0.95, 0.7, 1.3],
      ],
      [
        [-0.45, 1.15, -0.6],
        [0.45, 1.15, -0.6],
        [0.45, 1.15, 0.6],
        [-0.45, 1.15, 0.6],
      ],
    ],
    (s, i) => (i % 2 ? [0.82, 0.82, 0.82] : [1, 1, 1]),
    false,
    true,
  );
  const load = new THREE.Mesh(lb.build(), createLitMaterial({ tint: oreTint, side: THREE.DoubleSide }));
  load.position.set(0, 1.33, 1.5);
  load.visible = false;
  group.add(load);

  let spin = 0;
  return {
    group,
    setTint(tint) {
      load.material.uniforms.uTint.value.set(tint[0], tint[1], tint[2]);
    },
    setLoad(share) {
      load.visible = share > 0.01;
      if (load.visible) load.scale.set(1, 0.15 + 0.85 * Math.min(1, share), 1);
    },
    update(speed, steer, dt) {
      spin += (speed / 0.55) * dt;
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].rotation.set(-spin, i < 2 ? -steer : 0, 0, 'YXZ');
      }
    },
  };
}
