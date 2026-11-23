// The living things of an island as they are seen: deer that graze and run from a low aircraft,
// farms with striped fields, hay bales, a barn and a bright house, a tractor going up and down the
// rows, people walking about, cows. Built by code; positions come from world/life-gen.js.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial, createHouseMaterial, SURFACE } from './common.js';

const HOUSE_PAINT = [
  [0.93, 0.36, 0.3],
  [0.98, 0.78, 0.25],
  [0.3, 0.62, 0.86],
  [0.42, 0.75, 0.45],
  [0.95, 0.55, 0.75],
  [0.96, 0.94, 0.88],
];
const CROPS = [
  [
    [0.86, 0.74, 0.3],
    [0.74, 0.62, 0.24],
  ], // ripe grain
  [
    [0.36, 0.62, 0.22],
    [0.5, 0.36, 0.22],
  ], // green rows on brown earth
  [
    [0.62, 0.7, 0.26],
    [0.42, 0.58, 0.2],
  ], // young crop
];

// A four-legged animal about 1.5 m long, forward is -z. head: 'up' | 'down' (grazing).
function animalGeometry(head, coat, belly, antlers) {
  const b = new MeshBuilder();
  b.box(0, 1.0, 0, 0.5, 0.55, 1.4, coat); // body
  b.box(0, 0.86, 0.1, 0.44, 0.2, 1.1, belly);
  for (const [x, z] of [
    [-0.18, -0.55],
    [0.18, -0.55],
    [-0.18, 0.55],
    [0.18, 0.55],
  ])
    b.box(x, 0.38, z, 0.12, 0.78, 0.12, coat);
  b.box(0, 1.22, 0.74, 0.12, 0.16, 0.14, belly); // tail
  if (head === 'down') {
    b.box(0, 0.78, -0.95, 0.2, 0.55, 0.22, coat); // neck reaching down
    b.box(0, 0.42, -1.12, 0.2, 0.22, 0.42, coat); // head in the grass
  } else {
    b.box(0, 1.45, -0.78, 0.2, 0.62, 0.22, coat);
    b.box(0, 1.82, -0.98, 0.2, 0.22, 0.44, coat);
    if (antlers) {
      for (const x of [-0.14, 0.14]) {
        b.box(x * 1.4, 2.12, -0.88, 0.05, 0.42, 0.05, [0.82, 0.76, 0.62]);
        b.box(x * 2.3, 2.26, -0.9, 0.22, 0.05, 0.05, [0.82, 0.76, 0.62]);
      }
    }
  }
  return b.build();
}

// A person about 1.75 m tall, forward is -z.
function personGeometry(shirt) {
  const b = new MeshBuilder();
  b.box(-0.1, 0.42, 0, 0.14, 0.84, 0.16, [0.2, 0.24, 0.36]);
  b.box(0.1, 0.42, 0, 0.14, 0.84, 0.16, [0.2, 0.24, 0.36]);
  b.box(0, 1.14, 0, 0.42, 0.62, 0.24, shirt);
  b.box(0, 1.6, 0, 0.24, 0.26, 0.24, [0.86, 0.66, 0.5]);
  b.box(0, 1.76, 0, 0.36, 0.06, 0.36, [0.86, 0.74, 0.38]); // a straw hat
  return b.build();
}

function tractorGeometry() {
  const b = new MeshBuilder();
  const RED = [0.82, 0.16, 0.12];
  const DARK = [0.12, 0.12, 0.13];
  b.box(0, 1.15, -0.9, 1.1, 0.7, 1.9, RED); // bonnet
  b.box(0, 1.85, 0.6, 1.3, 1.5, 1.3, [0.9, 0.9, 0.86]); // cab
  b.box(0, 2.65, 0.6, 1.5, 0.12, 1.5, RED);
  b.box(0.35, 2.0, -1.5, 0.12, 1.0, 0.12, DARK); // exhaust
  for (const x of [-0.85, 0.85]) {
    b.box(x, 0.85, 0.75, 0.42, 1.7, 1.7, DARK); // big rear wheels
    b.box(x * 0.82, 0.5, -1.45, 0.3, 1.0, 1.0, DARK);
  }
  // a rake behind: the hay is gathered into rows
  b.box(0, 0.5, 2.2, 3.2, 0.14, 0.14, [0.95, 0.72, 0.1]);
  for (let i = -3; i <= 3; i++) b.box(i * 0.48, 0.28, 2.3, 0.06, 0.42, 0.06, DARK);
  b.box(0, 0.6, 1.7, 0.12, 0.12, 1.0, DARK);
  return b.build();
}

// herds, farms: output of world/life-gen.js; island: definition; heightAt(north, east): altitude (world).
// Returns { group, centre, update(time, dt, craft) } where craft = { north, east, altitude } (world).
export function createIslandLife(herds, farms, island, heightAt) {
  const group = new THREE.Group();
  const material = createLitMaterial();
  const ON = island.north;
  const OE = island.east;
  const ground = (n, e) => heightAt(ON + n, OE + e);

  // ----- fixed things of the farms: fields, bales, barns, houses -----
  const b = new MeshBuilder();
  for (const farm of farms) {
    const c = Math.cos(farm.heading);
    const s = Math.sin(farm.heading);
    const at = (along, right, lift = 0) => {
      const n = farm.north + c * along - s * right;
      const e = farm.east + s * along + c * right;
      return [OE + e, ground(n, e) + lift, -(ON + n)];
    };
    const crop = CROPS[farm.crop % CROPS.length];
    const rowWidth = farm.width / farm.rows;
    const SEG = 10;
    for (let r = 0; r < farm.rows; r++) {
      const right0 = -farm.width / 2 + r * rowWidth;
      for (let k = 0; k < SEG; k++) {
        const a0 = -farm.length / 2 + (k / SEG) * farm.length;
        const a1 = a0 + farm.length / SEG;
        // rows of crop with a narrow strip of earth between them
        b.quad(at(a0, right0, 0.22), at(a1, right0, 0.22), at(a1, right0 + rowWidth * 0.8, 0.22), at(a0, right0 + rowWidth * 0.8, 0.22), crop[r % 2]);
      }
    }
    // a fence round the field
    for (let k = 0; k <= 13; k++) {
      for (const side of [-1, 1]) {
        const p = at(-farm.length / 2 + (k / 13) * farm.length, side * (farm.width / 2 + 3));
        b.box(p[0], p[1] + 0.55, p[2], 0.14, 1.1, 0.14, [0.52, 0.4, 0.26]);
      }
    }
    for (const bale of farm.bales) {
      const y = ground(bale.north, bale.east);
      b.box(OE + bale.east, y + 0.75, -(ON + bale.north), 1.5, 1.5, 1.7, [0.88, 0.76, 0.34]);
      b.box(OE + bale.east, y + 0.75, -(ON + bale.north), 1.56, 0.2, 1.76, [0.7, 0.58, 0.24]);
    }
    // the barn: red with a white trim; the house: bright, with a dark roof
    const yaw = -farm.heading;
    const place = (part, spot) => {
      const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(OE + spot.east, ground(spot.north, spot.east) - 0.2, -(ON + spot.north));
      const v = new THREE.Vector3();
      for (let i = 0; i < part.positions.length; i += 3) {
        v.set(part.positions[i], part.positions[i + 1], part.positions[i + 2]).applyMatrix4(m);
        b.positions.push(v.x, v.y, v.z);
        v.set(part.normals[i], part.normals[i + 1], part.normals[i + 2]).transformDirection(m);
        b.normals.push(v.x, v.y, v.z);
        b.colors.push(part.colors[i], part.colors[i + 1], part.colors[i + 2]);
        b.kinds.push(part.kinds[i / 3]);
      }
      b.kindsUsed = true;
    };
    const barn = new MeshBuilder();
    barn.kind = SURFACE.planks;
    barn.box(0, 2.6, 0, 11, 5.2, 16, [0.72, 0.16, 0.12]);
    barn.loft(
      [
        [
          [-5.8, 5.2, -8.4],
          [5.8, 5.2, -8.4],
          [0, 8.4, -8.4],
        ],
        [
          [-5.8, 5.2, 8.4],
          [5.8, 5.2, 8.4],
          [0, 8.4, 8.4],
        ],
      ],
      () => [0.34, 0.3, 0.3],
    );
    barn.box(0, 2.0, -8.05, 4.2, 4.0, 0.12, [0.95, 0.94, 0.9]); // the big door
    barn.kind = SURFACE.plaster;
    barn.box(7.5, 3.4, 5, 3.2, 6.8, 3.2, [0.8, 0.8, 0.78]); // a silo
    place(barn, farm.barn);
    const house = new MeshBuilder();
    const paint = HOUSE_PAINT[farm.house.tone % HOUSE_PAINT.length];
    house.kind = SURFACE.plaster;
    house.box(0, 1.9, 0, 8, 3.8, 7, paint);
    house.kind = SURFACE.tiles;
    house.loft(
      [
        [
          [-4.5, 3.8, -4],
          [4.5, 3.8, -4],
          [0, 6.4, -4],
        ],
        [
          [-4.5, 3.8, 4],
          [4.5, 3.8, 4],
          [0, 6.4, 4],
        ],
      ],
      () => [0.4, 0.22, 0.18],
    );
    house.kind = SURFACE.plain;
    house.box(0, 1.1, -3.55, 1.1, 2.2, 0.1, [0.4, 0.26, 0.16]);
    // the windows: the light is on in the evening
    house.kind = SURFACE.window;
    for (const x of [-2.6, 2.6]) house.box(x, 2.2, -3.55, 1.2, 1.1, 0.1, [1.0, 0.78, 0.42]);
    for (const z of [-1.6, 1.6]) house.box(4.02, 2.2, z, 0.1, 1.1, 1.2, [1.0, 0.78, 0.42]);
    house.kind = SURFACE.plaster;
    house.box(2.6, 6.2, 1.5, 0.7, 1.6, 0.7, [0.6, 0.3, 0.24]); // chimney
    place(house, farm.house);
  }
  if (b.positions.length) {
    const fixed = new THREE.Mesh(b.build(), createHouseMaterial());
    fixed.matrixAutoUpdate = false;
    group.add(fixed);
  }

  // ----- animals: instanced, two poses (grazing and head up) -----
  const all = [];
  for (const herd of herds) for (const a of herd.animals) all.push({ ...a, herd, kind: 'deer', dn: 0, de: 0, run: 0, heading: a.phase * 6.28 });
  for (const farm of farms) for (const a of farm.cows) all.push({ ...a, herd: null, kind: 'cow', dn: 0, de: 0, run: 0, heading: a.phase * 6.28 });
  const DEER = [0.56, 0.4, 0.24];
  const meshes = {};
  const makeInstanced = (key, geometry, count) => {
    if (!count) return;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    meshes[key] = mesh;
  };
  const deer = all.filter((a) => a.kind === 'deer');
  const cows = all.filter((a) => a.kind === 'cow');
  makeInstanced('deerDown', animalGeometry('down', DEER, [0.78, 0.68, 0.5], false), deer.length);
  makeInstanced('deerUp', animalGeometry('up', DEER, [0.78, 0.68, 0.5], true), deer.length);
  makeInstanced('cowDown', animalGeometry('down', [0.93, 0.92, 0.88], [0.2, 0.18, 0.16], false), cows.length);
  makeInstanced('cowUp', animalGeometry('up', [0.93, 0.92, 0.88], [0.2, 0.18, 0.16], false), cows.length);

  // ----- people and tractors: a few small meshes that are moved -----
  const movers = [];
  const tractorGeo = farms.length ? tractorGeometry() : null;
  const SHIRTS = [
    [0.86, 0.3, 0.26],
    [0.26, 0.5, 0.8],
    [0.95, 0.82, 0.3],
  ];
  farms.forEach((farm, f) => {
    const tractor = new THREE.Mesh(tractorGeo, material);
    group.add(tractor);
    movers.push({ mesh: tractor, farm, kind: 'tractor', phase: f * 0.37 });
    for (let i = 0; i < 3; i++) {
      const person = new THREE.Mesh(personGeometry(SHIRTS[(f + i) % SHIRTS.length]), material);
      group.add(person);
      movers.push({ mesh: person, farm, kind: 'person', phase: i * 0.31 + f * 0.17, lane: i });
    }
  });

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
  const anchor = farms[0] || herds[0];
  const centre = new THREE.Vector3(
    OE + (anchor ? anchor.east : 0),
    ground(anchor ? anchor.north : 0, anchor ? anchor.east : 0),
    -(ON + (anchor ? anchor.north : 0)),
  );

  const update = (time, dt, craft) => {
    const cn = craft.north - ON;
    const ce = craft.east - OE;
    // animals
    let d = 0;
    let c = 0;
    for (const a of all) {
      const n0 = a.north + a.dn;
      const e0 = a.east + a.de;
      const y = ground(n0, e0);
      let head = 'down';
      if (a.kind === 'deer') {
        // a low aircraft near by: the deer bolt away from it, then drift back to their meadow
        const dist = Math.hypot(n0 - cn, e0 - ce);
        if (dist < 150 && craft.altitude - y < 80) a.run = 5;
        if (a.run > 0) {
          a.run -= dt;
          const away = Math.atan2(e0 - ce, n0 - cn) + (a.phase - 0.5) * 0.8;
          a.heading = away;
          a.dn += Math.cos(away) * 11 * dt;
          a.de += Math.sin(away) * 11 * dt;
          head = 'up';
        } else if (Math.hypot(a.dn, a.de) > 1.5) {
          const back = Math.atan2(-a.de, -a.dn);
          a.heading = back;
          a.dn += Math.cos(back) * 1.6 * dt;
          a.de += Math.sin(back) * 1.6 * dt;
          head = 'up';
        }
      }
      if (a.run <= 0 && head === 'down') {
        // grazing: now and then a look round, a slow turn
        const beat = Math.floor(time * 0.12 + a.phase * 9);
        if ((beat + Math.floor(a.phase * 7)) % 4 === 0) head = 'up';
        a.heading += Math.sin(time * 0.3 + a.phase * 20) * 0.1 * dt;
      }
      pos.set(OE + e0, y, -(ON + n0));
      q.setFromAxisAngle(up, -a.heading);
      scl.setScalar(a.size * (a.kind === 'cow' ? 1.15 : 1));
      m4.compose(pos, q, scl);
      const index = a.kind === 'deer' ? d++ : c++;
      const down = meshes[a.kind + 'Down'];
      const upMesh = meshes[a.kind + 'Up'];
      down.setMatrixAt(index, head === 'down' ? m4 : HIDE);
      upMesh.setMatrixAt(index, head === 'up' ? m4 : HIDE);
    }
    for (const mesh of Object.values(meshes)) mesh.instanceMatrix.needsUpdate = true;
    // the tractor goes up one row and down the next; people walk between the house, the barn and the field
    for (const mv of movers) {
      const farm = mv.farm;
      const ch = Math.cos(farm.heading);
      const sh = Math.sin(farm.heading);
      let along;
      let right;
      let heading;
      if (mv.kind === 'tractor') {
        const lap = farm.length + 16; // metres of one pass with its turn
        const travelled = (time * 3.2 + mv.phase * 400) % (lap * farm.rows);
        const row = Math.floor(travelled / lap);
        const t = Math.min(1, (travelled - row * lap) / farm.length);
        const forward = row % 2 === 0;
        along = (forward ? t - 0.5 : 0.5 - t) * farm.length * 0.92;
        right = (row + 0.4 - farm.rows / 2) * (farm.width / farm.rows);
        heading = farm.heading + (forward ? 0 : Math.PI);
      } else {
        // a slow loop: house - field edge - barn - house
        const t = (time * 0.012 + mv.phase) % 1;
        const stops = [
          [-farm.length * 0.3, farm.width / 2 + 16],
          [-farm.length * 0.1 + mv.lane * 8, farm.width / 2 - 6 - mv.lane * 10],
          [farm.length * 0.22, farm.width / 2 - 10],
          [farm.length * 0.28, farm.width / 2 + 14],
        ];
        const k = t * stops.length;
        const i = Math.floor(k) % stops.length;
        const j = (i + 1) % stops.length;
        const f = k - Math.floor(k);
        along = stops[i][0] + (stops[j][0] - stops[i][0]) * f;
        right = stops[i][1] + (stops[j][1] - stops[i][1]) * f;
        heading = farm.heading + Math.atan2(stops[j][1] - stops[i][1], stops[j][0] - stops[i][0]);
      }
      const n = farm.north + ch * along - sh * right;
      const e = farm.east + sh * along + ch * right;
      const bob = mv.kind === 'person' ? Math.abs(Math.sin(time * 5 + mv.phase * 30)) * 0.06 : 0;
      mv.mesh.position.set(OE + e, ground(n, e) + bob, -(ON + n));
      mv.mesh.rotation.y = -heading;
    }
  };
  update(0, 0, { north: 1e9, east: 1e9, altitude: 1e9 });
  return {
    group,
    centre,
    update,
    counts: { deer: deer.length, cows: cows.length, farms: farms.length, people: movers.filter((x) => x.kind === 'person').length },
  };
}
