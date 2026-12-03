// The hidden things of the world as they are seen: lighthouses, bottles on the waves, a whale, a
// balloon, a saucer on the Moon ... Every model is built by code from boxes and lofts.
//
// Local coordinates of a model: x to the right, y up, z backwards (forward is -z), metres.
// The rules (game-core/discoveries.js) say where a thing is; this file only draws it there.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial } from './common.js';

function random(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// A ring of points around the y axis.
const ring = (radius, y, sides, turn = 0, cx = 0, cz = 0, squash = 1) =>
  Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + turn;
    return [cx + Math.cos(a) * radius, y, cz + Math.sin(a) * radius * squash];
  });

// A low-poly ball (or egg): rings from the bottom to the top.
function blob(b, cx, cy, cz, rx, ry, rz, colorOf, sides = 8, rings = 5) {
  const sections = [];
  for (let k = 0; k <= rings; k++) {
    const a = (k / rings) * Math.PI;
    const r = Math.max(0.02, Math.sin(a));
    sections.push(ring(rx * r, cy - Math.cos(a) * ry, sides, k * 0.2, cx, cz, rz / rx));
  }
  b.loft(sections, colorOf);
}

// A box turned round the y axis (the builder's own box is always along the axes).
function turnedBox(b, cx, cy, cz, sx, sy, sz, turn, color, lean = 0) {
  const part = new MeshBuilder();
  part.box(0, 0, 0, sx, sy, sz, color);
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lean, turn, 0, 'YXZ')).setPosition(cx, cy, cz);
  const v = new THREE.Vector3();
  for (let i = 0; i < part.positions.length; i += 3) {
    v.set(part.positions[i], part.positions[i + 1], part.positions[i + 2]).applyMatrix4(m);
    b.positions.push(v.x, v.y, v.z);
    v.set(part.normals[i], part.normals[i + 1], part.normals[i + 2]).transformDirection(m);
    b.normals.push(v.x, v.y, v.z);
    b.colors.push(part.colors[i], part.colors[i + 1], part.colors[i + 2]);
    b.kinds.push(0);
  }
}

const glow = (color, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, side: THREE.DoubleSide, fog: false });

const lit = (options) => createLitMaterial(options);

// Small bright diamond that twinkles: makes a small thing findable from the air.
function sparkle(size, color = 0xffffff) {
  const b = new MeshBuilder();
  const c = [1, 1, 1];
  // a four-pointed star with thin rays, seen from any side
  const thin = size * 0.13;
  b.quad([-thin, 0, 0], [0, -size, 0], [thin, 0, 0], [0, size, 0], c);
  b.quad([0, 0, -thin], [0, -size, 0], [0, 0, thin], [0, size, 0], c);
  b.quad([-size * 0.7, 0, 0], [0, -thin, 0], [size * 0.7, 0, 0], [0, thin, 0], c);
  b.quad([0, 0, -size * 0.7], [0, -thin, 0], [0, 0, size * 0.7], [0, thin, 0], c);
  return new THREE.Mesh(b.build(), glow(color, 0.9));
}

// ----- the models: each returns { group, range (m it is drawn from), update(t, dt, info) } -----

const MODELS = {
  lighthouse() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const WHITE = [0.94, 0.93, 0.9];
    const RED = [0.8, 0.16, 0.12];
    const levels = [
      [3.4, -2],
      [3.2, 4],
      [2.9, 9],
      [2.6, 14],
      [2.35, 19],
      [2.2, 23],
    ];
    b.loft(
      levels.map(([r, y]) => ring(r, y, 10)),
      (s) => (s % 2 ? RED : WHITE),
      false,
      true,
    );
    b.loft([ring(3.3, 23, 10), ring(3.3, 23.5, 10)], () => [0.2, 0.2, 0.22]); // the gallery
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      b.box(Math.cos(a) * 3.2, 24.1, Math.sin(a) * 3.2, 0.12, 1.2, 0.12, [0.2, 0.2, 0.22]);
    }
    b.loft([ring(1.9, 27.2, 10), ring(2.3, 27.6, 10), ring(0.1, 30, 10)], () => RED, true, false); // the roof
    // the keeper's house
    b.box(6.5, 1.2, 0, 6, 4.4, 5, WHITE);
    b.loft(
      [
        [
          [3.2, 3.4, -2.8],
          [9.8, 3.4, -2.8],
          [9.8, 3.4, 2.8],
          [3.2, 3.4, 2.8],
        ],
        [
          [3.2, 5.6, 0],
          [9.8, 5.6, 0],
          [9.8, 5.6, 0.01],
          [3.2, 5.6, 0.01],
        ],
      ],
      () => RED,
      false,
      false,
    );
    b.box(6.5, 0.4, 2.52, 1, 2, 0.1, [0.3, 0.2, 0.12]); // a door
    group.add(new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide })));
    // the lamp and its two beams
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 3.4, 10), glow(0xfff0a8));
    lamp.position.y = 25.5;
    group.add(lamp);
    const beams = new THREE.Group();
    beams.position.y = 25.5;
    const bb = new MeshBuilder();
    for (const dir of [1, -1]) {
      const far = ring(11, 0, 6).map(([x, , z]) => [dir * 260, x * 0.55, z]);
      const near = ring(1.2, 0, 6).map(([x, , z]) => [dir * 1.5, x, z]);
      bb.loft([near, far], () => [1, 1, 1], false, false);
    }
    const beam = new THREE.Mesh(
      bb.build(),
      new THREE.MeshBasicMaterial({
        color: 0xfff2b0,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    beams.add(beam);
    group.add(beams);
    return {
      group,
      range: 14000,
      update(t) {
        beams.rotation.y = t * 0.5;
      },
    };
  },

  bottle() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const GLASS = [0.2, 0.55, 0.38];
    b.loft([ring(0.42, -0.9, 8), ring(0.45, 0.4, 8), ring(0.16, 0.95, 8), ring(0.15, 1.4, 8)], (s) => (s === 2 ? [0.16, 0.45, 0.3] : GLASS));
    b.loft([ring(0.17, 1.4, 8), ring(0.17, 1.62, 8)], () => [0.7, 0.55, 0.35]); // the cork
    b.loft([ring(0.2, -0.6, 6), ring(0.2, 0.3, 6)], () => [0.95, 0.92, 0.8]); // the paper seen through the glass
    const bottle = new THREE.Mesh(b.build(), lit({ specular: 0.9 }));
    bottle.rotation.z = 1.05;
    bottle.scale.setScalar(1.6);
    group.add(bottle);
    const star = sparkle(1.3, 0xfff6c0);
    star.position.y = 3.2;
    group.add(star);
    return {
      group,
      range: 2600,
      update(t) {
        bottle.rotation.x = Math.sin(t * 1.3) * 0.25;
        bottle.rotation.y = t * 0.2;
        const k = 0.5 + 0.5 * Math.sin(t * 5.3) * Math.sin(t * 1.7);
        star.scale.setScalar(0.25 + k);
        star.rotation.y = t * 2;
      },
    };
  },

  stones() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const rnd = random(7);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const h = 3.2 + rnd() * 2.2;
      const w = 1.1 + rnd() * 0.7;
      const v = 0.5 + rnd() * 0.16;
      const cx = Math.cos(a) * 9;
      const cz = Math.sin(a) * 9;
      b.loft(
        [
          ring(w, -1.5, 5, a, cx, cz, 0.6),
          ring(w * 0.9, h * 0.55, 5, a + 0.2, cx, cz, 0.6),
          ring(w * 0.55, h, 5, a + 0.4, cx + (rnd() - 0.5) * 0.4, cz, 0.6),
        ],
        (s, k) => [v + (k % 2) * 0.05, v + (k % 2) * 0.05, v * 1.04 + 0.02],
      );
    }
    // the flat stone in the middle
    b.loft([ring(2.4, -1, 7), ring(2.2, 0.7, 7, 0.2)], () => [0.56, 0.56, 0.6]);
    group.add(new THREE.Mesh(b.build(), lit()));
    return { group, range: 5000, update() {} };
  },

  snowman() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const SNOW = (s, i) => (i % 2 ? [0.93, 0.95, 1] : [1, 1, 1]);
    blob(b, 0, 1.6, 0, 2.1, 1.9, 2.1, SNOW);
    blob(b, 0, 4.3, 0, 1.55, 1.4, 1.55, SNOW);
    blob(b, 0, 6.3, 0, 1.1, 1.05, 1.1, SNOW);
    b.loft(
      [
        ring(0.2, 0, 5).map(([x, y, z]) => [x, 6.3 + z, -1.0 + y]),
        [
          [0, 6.3, -2.2],
          [0.01, 6.3, -2.2],
          [0, 6.31, -2.2],
          [0, 6.3, -2.21],
          [0.01, 6.31, -2.2],
        ],
      ],
      () => [1, 0.5, 0.1],
      true,
      false,
    ); // the carrot
    for (const x of [-0.42, 0.42]) b.box(x, 6.65, -0.98, 0.42, 0.34, 0.2, [0.12, 0.12, 0.14]); // flying goggles
    b.box(0, 6.65, -0.9, 1.5, 0.12, 0.12, [0.35, 0.22, 0.12]);
    b.loft([ring(1.25, 5.25, 8), ring(1.3, 5.75, 8)], () => [0.85, 0.15, 0.15]); // the scarf
    b.box(1.2, 4.6, -0.4, 0.35, 1.6, 0.14, [0.85, 0.15, 0.15]);
    turnedBox(b, -2.3, 4.9, 0, 2.2, 0.14, 0.14, 0, [0.35, 0.24, 0.14], 0);
    turnedBox(b, 2.3, 5.2, 0, 2.2, 0.14, 0.14, 0.3, [0.35, 0.24, 0.14], 0);
    for (const y of [3.7, 4.4, 5.0]) b.box(0, y, -1.5, 0.22, 0.22, 0.2, [0.12, 0.12, 0.14]);
    group.add(new THREE.Mesh(b.build(), lit()));
    return { group, range: 5000, update() {} };
  },

  crater() {
    const group = new THREE.Group();
    const lava = new THREE.Mesh(new THREE.CircleGeometry(46, 14), glow(0xff5a1c, 0.92));
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = 1.2;
    group.add(lava);
    const hot = new THREE.Mesh(new THREE.CircleGeometry(20, 10), glow(0xffd070, 0.9));
    hot.rotation.x = -Math.PI / 2;
    hot.position.y = 1.5;
    group.add(hot);
    // smoke: grey puffs that rise and fade
    const puffs = [];
    const material = new THREE.MeshBasicMaterial({ color: 0x5a5350, transparent: true, opacity: 0.35, depthWrite: false });
    const shape = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(shape, material);
      group.add(puff);
      puffs.push(puff);
    }
    return {
      group,
      range: 12000,
      update(t) {
        const k = 0.85 + 0.15 * Math.sin(t * 2.1);
        hot.scale.setScalar(k);
        for (let i = 0; i < puffs.length; i++) {
          const life = (t * 0.045 + i / puffs.length) % 1;
          puffs[i].position.set(Math.sin(i * 2.4) * 14 + life * 60, 8 + life * 320, Math.cos(i * 1.7) * 14 + life * 25);
          puffs[i].scale.setScalar(14 + life * 60);
        }
      },
    };
  },

  pyramid() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const STEPS = 6;
    for (let k = 0; k < STEPS; k++) {
      const half = 9 - k * 1.4;
      const v = 0.78 + (k % 2) * 0.06;
      b.box(0, -1 + k * 2 + 1, 0, half * 2, 2, half * 2, [v, v * 0.84, v * 0.55]);
    }
    b.box(0, 11.5, 0, 1.2, 1.2, 1.2, [1, 0.85, 0.3]); // the capstone
    const mesh = new THREE.Mesh(b.build(), lit({ specular: 0.2 }));
    mesh.rotation.y = 0.5;
    group.add(mesh);
    return { group, range: 7000, update() {} };
  },

  hut() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const WOOD = [0.5, 0.36, 0.22];
    b.box(0, 1.3, 0, 5, 3.2, 4, WOOD);
    b.loft(
      [
        [
          [-3, 2.9, -2.5],
          [3, 2.9, -2.5],
          [3, 2.9, 2.5],
          [-3, 2.9, 2.5],
        ],
        [
          [-3, 4.9, 0],
          [3, 4.9, 0],
          [3, 4.9, 0.01],
          [-3, 4.9, 0.01],
        ],
      ],
      () => [0.32, 0.38, 0.3],
      false,
      false,
    );
    b.box(1.6, 5, 0.8, 0.7, 1.8, 0.7, [0.4, 0.4, 0.42]); // the chimney
    b.box(0, 0.9, -2.02, 1, 2, 0.1, [0.3, 0.2, 0.12]);
    b.box(-1.6, 1.8, -2.02, 0.9, 0.8, 0.1, [1, 0.85, 0.45]); // a lit window
    // the line with drying fish
    b.box(-4.5, 1.4, 2.5, 0.14, 3, 0.14, WOOD);
    b.box(-8.5, 1.4, 2.5, 0.14, 3, 0.14, WOOD);
    b.box(-6.5, 2.7, 2.5, 4, 0.05, 0.05, [0.2, 0.2, 0.2]);
    for (let i = 0; i < 5; i++) b.box(-8 + i * 0.75, 2.3, 2.5, 0.16, 0.7, 0.3, [0.6, 0.66, 0.72]);
    group.add(new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide })));
    const puffs = [];
    const material = new THREE.MeshBasicMaterial({ color: 0xc8c8c8, transparent: true, opacity: 0.4, depthWrite: false });
    const shape = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 5; i++) {
      const puff = new THREE.Mesh(shape, material);
      group.add(puff);
      puffs.push(puff);
    }
    return {
      group,
      range: 4000,
      update(t) {
        for (let i = 0; i < puffs.length; i++) {
          const life = (t * 0.12 + i / puffs.length) % 1;
          puffs[i].position.set(1.6 + life * 5, 6.2 + life * 14, 0.8 + life * 2);
          puffs[i].scale.setScalar(0.5 + life * 2.4);
        }
      },
    };
  },

  nest() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const rnd = random(19);
    const twig = () => {
      const v = 0.3 + rnd() * 0.16;
      return [v * 1.25, v * 0.9, v * 0.55];
    };
    b.loft(
      [ring(5.2, -1, 12), ring(6.4, 0.8, 12, 0.2), ring(6.1, 2.2, 12, 0.4), ring(4.3, 1.2, 12, 0.6), ring(3.6, 0.5, 12, 0.8)],
      twig,
      true,
      false,
    );
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 4.8 + rnd() * 1.8;
      turnedBox(
        b,
        Math.cos(a) * r,
        0.8 + rnd() * 1.6,
        Math.sin(a) * r,
        2.6 + rnd() * 2.4,
        0.16,
        0.16,
        -a + Math.PI / 2 + (rnd() - 0.5) * 0.9,
        twig(),
        (rnd() - 0.5) * 0.5,
      );
    }
    for (const [x, z, turn] of [
      [-1.2, -0.4, 0.2],
      [1.3, -0.2, 1.1],
      [0.1, 1.4, 2.3],
    ])
      blob(b, x, 1.9, z, 1.05, 1.45, 1.05, (s, i) => ((s * 3 + i + Math.round(turn * 3)) % 5 === 0 ? [0.6, 0.72, 0.78] : [0.93, 0.92, 0.84]), 8, 6);
    group.add(new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide })));
    return { group, range: 4000, update() {} };
  },

  hammock() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const TRUNK = [0.5, 0.4, 0.26];
    const LEAF = [0.2, 0.55, 0.22];
    for (const [x, lean] of [
      [-3.2, -0.12],
      [3.2, 0.12],
    ]) {
      const sections = [];
      for (let k = 0; k <= 5; k++) sections.push(ring(0.32 - k * 0.03, -0.5 + k * 1.5, 6, 0, x + lean * k * k * 0.5, 0));
      b.loft(sections, () => TRUNK);
      const top = [x + lean * 12.5, 7.1, 0];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const tip = [top[0] + Math.cos(a) * 3.4, top[1] - 1.3, top[2] + Math.sin(a) * 3.4];
        const side = [Math.cos(a + Math.PI / 2) * 0.6, 0, Math.sin(a + Math.PI / 2) * 0.6];
        const mid = [(top[0] + tip[0]) / 2, top[1] + 0.5, (top[2] + tip[2]) / 2];
        b.quad([top[0], top[1], top[2]], [mid[0] + side[0], mid[1], mid[2] + side[2]], tip, [mid[0] - side[0], mid[1], mid[2] - side[2]], LEAF);
      }
    }
    // the hammock: a sagging strip between the trunks
    const N = 8;
    for (let k = 0; k < N; k++) {
      const x0 = -2.9 + (k / N) * 5.8;
      const x1 = -2.9 + ((k + 1) / N) * 5.8;
      const sag = (x) => 2.2 - 0.9 * (1 - (x / 2.9) * (x / 2.9));
      b.quad([x0, sag(x0), -0.6], [x1, sag(x1), -0.6], [x1, sag(x1), 0.6], [x0, sag(x0), 0.6], k % 2 ? [0.95, 0.9, 0.75] : [0.85, 0.3, 0.25]);
    }
    // the sign
    b.box(5.4, 0.9, 1.5, 0.14, 2.2, 0.14, TRUNK);
    b.box(5.4, 1.8, 1.42, 1.6, 0.7, 0.08, [0.9, 0.85, 0.7]);
    group.add(new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide })));
    return { group, range: 4000, update() {} };
  },

  pearl() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const SHELL = (s, i) => (i % 2 ? [0.86, 0.78, 0.82] : [0.94, 0.88, 0.86]);
    // two fluted halves, the upper one ajar
    const half = (lift, open) => {
      const sections = [];
      for (let k = 0; k <= 4; k++) {
        const r = 0.6 + k * 1.0;
        sections.push(
          Array.from({ length: 9 }, (_, i) => {
            const a = -1.25 + (i / 8) * 2.5;
            const flute = i % 2 ? 0.92 : 1.05;
            const x = Math.sin(a) * r * flute;
            const z = -Math.cos(a) * r * flute + 2.2;
            const y = lift + Math.sin((k / 4) * Math.PI) * 0.7 * Math.sign(open || 1) + open * (r / 4.6) * 2.4;
            return [x, y, z];
          }),
        );
      }
      for (let s = 0; s < sections.length - 1; s++)
        for (let i = 0; i < 8; i++) b.quad(sections[s][i], sections[s][i + 1], sections[s + 1][i + 1], sections[s + 1][i], SHELL(s, i));
    };
    half(0.2, 0);
    half(0.5, 1);
    group.add(new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide, specular: 0.5 })));
    const pb = new MeshBuilder();
    blob(pb, 0, 1.2, 0.4, 0.75, 0.75, 0.75, (s, i) => (i % 2 ? [1, 0.97, 0.95] : [0.95, 0.95, 1]), 10, 6);
    const pearl = new THREE.Mesh(pb.build(), lit({ specular: 1.4 }));
    group.add(pearl);
    const star = sparkle(1.1, 0xffffff);
    star.position.set(0, 3.4, 0.4);
    group.add(star);
    return {
      group,
      range: 2500,
      sink: 0.2,
      update(t) {
        star.scale.setScalar(0.3 + 0.7 * Math.abs(Math.sin(t * 2.2)));
        star.rotation.y = t * 1.5;
      },
    };
  },

  chest() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const WOOD = [0.42, 0.27, 0.15];
    const IRON = [0.3, 0.3, 0.32];
    b.box(0, 0.6, 0, 2.2, 1.2, 1.4, WOOD);
    for (const x of [-0.8, 0, 0.8]) b.box(x, 0.6, 0, 0.16, 1.26, 1.46, IRON);
    // the lid thrown back
    turnedBox(b, 0, 1.6, 0.85, 2.2, 0.22, 1.4, 0, WOOD, -1.1);
    group.add(new THREE.Mesh(b.build(), lit()));
    const gold = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 1.1), glow(0xffd24a));
    gold.position.y = 1.15;
    group.add(gold);
    const star = sparkle(0.9, 0xffe680);
    star.position.y = 2.6;
    group.add(star);
    group.scale.setScalar(1.6);
    return {
      group,
      range: 1200,
      update(t) {
        star.scale.setScalar(0.3 + 0.7 * Math.abs(Math.sin(t * 3)));
        star.rotation.y = t * 2;
      },
    };
  },

  whale() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const BACK = [0.22, 0.28, 0.36];
    const BELLY = [0.78, 0.8, 0.82];
    const profile = [
      [0.3, -11],
      [1.9, -9],
      [2.8, -5],
      [2.9, 0],
      [2.3, 5],
      [1.3, 9],
      [0.5, 12],
    ];
    b.loft(
      profile.map(([r, z]) => ring(r, 0, 8, Math.PI / 8).map(([x, , y]) => [x, y * 0.85, z])),
      (s, i) => (i < 4 ? BACK : BELLY),
    );
    // the flukes and the fins
    b.quad([0, 0.1, 11.5], [-3.6, 0.1, 14], [0, 0.1, 13], [3.6, 0.1, 14], BACK);
    b.quad([0, -0.1, 11.5], [3.6, -0.1, 14], [0, -0.1, 13], [-3.6, -0.1, 14], BACK);
    for (const side of [-1, 1]) b.quad([side * 2.4, -1, -4], [side * 5.2, -1.6, -2], [side * 4.6, -1.6, -0.5], [side * 2.5, -1, -1.5], BACK);
    b.box(-1.9, 0.9, -8.2, 0.2, 0.3, 0.3, [0.05, 0.05, 0.06]);
    b.box(1.9, 0.9, -8.2, 0.2, 0.3, 0.3, [0.05, 0.05, 0.06]);
    const body = new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide, specular: 0.6 }));
    group.add(body);
    // the fountain: drops that fly up and fall
    const drops = [];
    const material = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.75, depthWrite: false });
    const shape = new THREE.IcosahedronGeometry(0.4, 0);
    for (let i = 0; i < 14; i++) {
      const drop = new THREE.Mesh(shape, material);
      group.add(drop);
      drops.push(drop);
    }
    return {
      group,
      range: 5000,
      update(t) {
        // up for air every 24 seconds: the back shows, the fountain goes, the flukes wave on the way down
        const phase = (t % 24) / 24;
        const up = Math.max(0, Math.sin(phase * Math.PI * 2));
        body.position.y = -4.4 + up * 5.4;
        body.rotation.x = Math.cos(phase * Math.PI * 2) * 0.16;
        const blow = phase > 0.2 && phase < 0.42 ? (phase - 0.2) / 0.22 : -1;
        for (let i = 0; i < drops.length; i++) {
          drops[i].visible = blow >= 0;
          if (blow < 0) continue;
          const life = (blow * 2 + i / drops.length) % 1;
          const spread = (i % 5) - 2;
          drops[i].position.set(spread * 0.5 * life, body.position.y + 2 + life * 9 - life * life * 5, -6.5 + ((i * 7) % 3) * 0.3 * life);
          drops[i].scale.setScalar(0.6 + life);
        }
      },
    };
  },

  ghostship() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const HULL = [0.2, 0.17, 0.15];
    const DECK = [0.34, 0.29, 0.24];
    const stations = [
      [-17, 0.3, 3.4],
      [-12, 2.3, 2.6],
      [-4, 3.3, 2.2],
      [5, 3.3, 2.3],
      [12, 3.0, 3.0],
      [16, 2.6, 4.6],
    ];
    b.loft(
      stations.map(([z, w, top]) => [
        [-w, top, z],
        [w, top, z],
        [w * 0.7, 0, z],
        [0, -1.6, z],
        [-w * 0.7, 0, z],
      ]),
      (s, i) => (i === 0 ? DECK : HULL),
    );
    b.box(0, 5.2, 13.5, 5.4, 2.6, 5, HULL); // the stern castle
    const SAIL = [0.72, 0.76, 0.7];
    for (const [z, h] of [
      [-7, 21],
      [4, 24],
    ]) {
      b.box(0, h / 2 + 2, z, 0.5, h, 0.5, DECK);
      for (const [y, w] of [
        [h * 0.55, 13],
        [h * 0.9, 9],
      ]) {
        b.box(0, y + 2, z, w, 0.3, 0.3, DECK);
        // a torn sail: strips of different length
        for (let k = 0; k < 6; k++) {
          const x0 = -w / 2 + (k / 6) * w;
          const x1 = x0 + w / 6 - 0.15;
          const drop = 3 + ((k * 7 + Math.round(z)) % 5) * 0.9;
          b.quad([x0, y + 2, z + 0.2], [x1, y + 2, z + 0.2], [x1, y + 2 - drop, z + 0.9], [x0, y + 2 - drop * 0.8, z + 0.9], SAIL);
        }
      }
    }
    b.box(0, 5.5, -19, 0.3, 0.3, 8, DECK); // the bowsprit
    const hull = new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide }));
    group.add(hull);
    const lantern = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 0), glow(0x8dffb0));
    lantern.position.set(0, 9, 15.5);
    group.add(lantern);
    const haze = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2, 1), glow(0x7dffaa, 0.18));
    haze.position.copy(lantern.position);
    group.add(haze);
    return {
      group,
      range: 9000,
      update(t) {
        group.rotation.z = Math.sin(t * 0.5) * 0.05;
        hull.position.y = Math.sin(t * 0.7) * 0.35;
        haze.scale.setScalar(1 + 0.25 * Math.sin(t * 2.3));
      },
    };
  },

  balloon() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    const STRIPES = [
      [0.9, 0.2, 0.16],
      [1, 0.82, 0.25],
      [0.95, 0.95, 0.9],
      [0.2, 0.5, 0.8],
    ];
    const shape = [
      [1.3, 5],
      [4.2, 8],
      [6.8, 12],
      [7.6, 16],
      [6.6, 20],
      [3.6, 23],
      [0.3, 24],
    ];
    b.loft(
      shape.map(([r, y]) => ring(r, y, 12)),
      (s, i) => STRIPES[i % STRIPES.length],
      false,
      true,
    );
    b.box(0, 0.8, 0, 2, 1.6, 2, [0.55, 0.4, 0.22]); // the basket
    b.box(0, 1.65, 0, 2.2, 0.16, 2.2, [0.35, 0.25, 0.15]);
    for (const [x, z] of [
      [-0.95, -0.95],
      [0.95, -0.95],
      [0.95, 0.95],
      [-0.95, 0.95],
    ])
      turnedBox(b, x * 1.1, 3.4, z * 1.1, 0.06, 3.6, 0.06, 0, [0.2, 0.2, 0.2], 0);
    b.box(0, 2.3, 0, 0.5, 1.1, 0.4, [0.25, 0.35, 0.6]); // the aeronaut
    b.box(0, 3.0, 0, 0.4, 0.4, 0.4, [0.9, 0.72, 0.58]);
    b.box(0, 3.3, 0, 0.7, 0.1, 0.7, [0.3, 0.2, 0.12]);
    group.add(new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide })));
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.8, 6), glow(0xffa030));
    flame.position.y = 4.6;
    group.add(flame);
    group.scale.setScalar(1.5);
    return {
      group,
      range: 9000,
      update(t) {
        group.position.y += Math.sin(t * 0.35) * 6;
        flame.scale.set(1, 0.5 + 0.5 * Math.abs(Math.sin(t * 7)) * (Math.sin(t * 0.6) > 0 ? 1 : 0.2), 1);
      },
    };
  },

  crystal() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), glow(0x8fe9ff));
    core.scale.set(5, 13, 5);
    group.add(core);
    const halo = new THREE.Mesh(
      new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({
        color: 0x52c8ff,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    halo.scale.set(11, 22, 11);
    group.add(halo);
    const shards = [];
    for (let i = 0; i < 6; i++) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), glow(0xc8f6ff));
      shard.scale.set(0.8, 2.2, 0.8);
      group.add(shard);
      shards.push(shard);
    }
    return {
      group,
      range: 6000,
      update(t) {
        core.rotation.y = t * 0.4;
        halo.rotation.y = -t * 0.25;
        halo.scale.set(11 + Math.sin(t * 1.6) * 1.5, 22 + Math.sin(t * 1.6) * 2.5, 11 + Math.sin(t * 1.6) * 1.5);
        for (let i = 0; i < shards.length; i++) {
          const a = t * 0.6 + (i / shards.length) * Math.PI * 2;
          shards[i].position.set(Math.cos(a) * 13, Math.sin(t * 0.9 + i) * 6, Math.sin(a) * 13);
          shards[i].rotation.y = a;
        }
      },
    };
  },

  ufo() {
    const group = new THREE.Group();
    const tilted = new THREE.Group();
    tilted.rotation.set(0.2, 0, 0.1);
    tilted.position.y = -0.4;
    group.add(tilted);
    const b = new MeshBuilder();
    const METAL = (s, i) => (i % 2 ? [0.62, 0.66, 0.7] : [0.74, 0.77, 0.8]);
    b.loft([ring(2.5, -1.6, 14), ring(9.5, -0.2, 14), ring(10, 0.4, 14), ring(4.2, 1.9, 14), ring(3.6, 2.2, 14)], METAL, true, false);
    tilted.add(new THREE.Mesh(b.build(), lit({ specular: 1.2, side: THREE.DoubleSide })));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), glow(0x7fe6ff, 0.55));
    dome.position.y = 2.1;
    tilted.add(dome);
    const lamps = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), glow(0xffe070));
      lamp.position.set(Math.cos(a) * 9.4, 0.15, Math.sin(a) * 9.4);
      tilted.add(lamp);
      lamps.push(lamp);
    }
    // footprints leading away
    const fb = new MeshBuilder();
    for (let k = 0; k < 14; k++) fb.box(12 + k * 1.5, 0.06, 4 + k * 0.9 + (k % 2 ? 0.45 : -0.45), 0.4, 0.05, 0.8, [0.3, 0.3, 0.33]);
    group.add(new THREE.Mesh(fb.build(), lit()));
    return {
      group,
      range: 6000,
      update(t) {
        const on = Math.floor(t * 4) % lamps.length;
        for (let i = 0; i < lamps.length; i++) lamps[i].visible = i === on || i === (on + 5) % lamps.length || Math.sin(t * 0.7) > 0.9;
      },
    };
  },

  flag() {
    const group = new THREE.Group();
    const b = new MeshBuilder();
    b.box(0, 3, 0, 0.14, 7, 0.14, [0.8, 0.8, 0.82]);
    const cloth = new MeshBuilder();
    const N = 6;
    for (let k = 0; k < N; k++) cloth.quad([k * 0.6, 0, 0], [(k + 1) * 0.6, 0, 0], [(k + 1) * 0.6, 2.2, 0], [k * 0.6, 2.2, 0], [0.96, 0.96, 0.93]);
    // a little aeroplane on the flag
    const RED = [0.85, 0.2, 0.15];
    for (const z of [0.03, -0.03]) {
      cloth.quad([0.7, 1.02, z], [2.9, 1.02, z], [2.9, 1.2, z], [0.7, 1.2, z], RED); // the body, the nose to the right
      cloth.tri([2.3, 1.2, z], [1.9, 1.2, z], [1.35, 1.95, z], RED); // swept wings
      cloth.tri([1.9, 1.02, z], [2.3, 1.02, z], [1.35, 0.27, z], RED);
      cloth.tri([1.05, 1.2, z], [0.8, 1.2, z], [0.6, 1.55, z], RED); // the tail
      cloth.tri([0.8, 1.02, z], [1.05, 1.02, z], [0.6, 0.67, z], RED);
    }
    const flag = new THREE.Mesh(cloth.build(), lit({ side: THREE.DoubleSide }));
    flag.position.set(0.08, 4.1, 0);
    group.add(flag);
    for (let k = 0; k < 16; k++) b.box(1 + k * 1.3, 0.06, 1 + k * 0.5 + (k % 2 ? 0.4 : -0.4), 0.4, 0.05, 0.8, [0.3, 0.3, 0.33]);
    group.add(new THREE.Mesh(b.build(), lit()));
    group.scale.setScalar(1.6);
    return { group, range: 4000, update() {} };
  },
};

// Rings of light that spread over the water from one point, one after another.
MODELS.glowrings = function glowrings() {
  const group = new THREE.Group();
  const rings = [];
  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), glow(0x58e8ff, 0.8));
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 4;
    group.add(mesh);
    rings.push(mesh);
  }
  const heart = new THREE.Mesh(new THREE.CircleGeometry(5, 24), glow(0x9cf6ff, 0.5));
  heart.rotation.x = -Math.PI / 2;
  heart.renderOrder = 4;
  group.add(heart);
  return {
    group,
    range: 5000,
    update(t) {
      for (let i = 0; i < rings.length; i++) {
        const life = (t / 7 + i / rings.length) % 1;
        rings[i].scale.setScalar(6 + life * 70);
        rings[i].position.y = 0.35;
        rings[i].material.opacity = 1 - life;
      }
      heart.position.y = 0.3;
      heart.material.opacity = 0.35 + 0.2 * Math.sin(t * 1.3);
    },
  };
};

// A stone from the sky in a small pit: black by itself, glowing from inside, with a thin beam upwards.
MODELS.fallenstar = function fallenstar() {
  const group = new THREE.Group();
  const b = new MeshBuilder();
  const rnd = random(31);
  // the rim of thrown-up sand
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = 5.2 + rnd() * 0.8;
    blob(b, Math.cos(a) * r, 0.1, Math.sin(a) * r, 1.5 + rnd() * 0.6, 0.6 + rnd() * 0.4, 1.3, () => [0.62, 0.52, 0.36], 6, 3);
  }
  blob(b, 0, 0.5, 0, 1.7, 1.3, 1.5, (s, k) => (k % 2 ? [0.1, 0.1, 0.13] : [0.16, 0.15, 0.18]), 7, 4);
  group.add(new THREE.Mesh(b.build(), lit()));
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), glow(0x8fd8ff, 0.75));
  core.position.y = 0.7;
  group.add(core);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.9, 420, 8, 1, true), glow(0x9fdcff, 0.22));
  beam.position.y = 210;
  beam.renderOrder = 4;
  group.add(beam);
  const star = sparkle(2.2, 0xcfeeff);
  star.position.y = 5;
  group.add(star);
  return {
    group,
    range: 9000,
    update(t) {
      const k = 0.5 + 0.5 * Math.sin(t * 2.1);
      core.scale.setScalar(0.9 + 0.25 * k);
      core.material.opacity = 0.55 + 0.3 * k;
      beam.material.opacity = 0.14 + 0.1 * k;
      star.scale.setScalar(0.5 + k);
      star.rotation.y = t * 1.6;
    },
  };
};

// A pale figure with a lantern that walks round a small circle, a little above the ground.
MODELS.ghost = function ghost() {
  const group = new THREE.Group();
  const walker = new THREE.Group();
  group.add(walker);
  const b = new MeshBuilder();
  const PALE = [0.86, 0.94, 1];
  // a long coat that ends in tatters, shoulders, a head
  b.loft([ring(1.25, 0, 9), ring(0.95, 1.2, 9, 0.2), ring(0.62, 2.6, 9), ring(0.72, 3.05, 9), ring(0.3, 3.3, 9)], () => PALE);
  blob(b, 0, 3.75, 0, 0.46, 0.52, 0.46, () => PALE, 8, 4);
  // the arm that holds the lantern out
  b.box(0.85, 2.75, -0.35, 0.9, 0.2, 0.22, PALE);
  const body = new THREE.Mesh(b.build(), glow(0xdff2ff, 0.5));
  body.scale.setScalar(1.5);
  walker.add(body);
  const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), glow(0xffd880, 0.95));
  walker.add(lamp);
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), glow(0xffc860, 0.18));
  walker.add(halo);
  return {
    group,
    range: 3500,
    update(t) {
      // round the lighthouse it once kept: a circle of nine metres, a slow walk
      const a = t * 0.22;
      walker.position.set(Math.cos(a) * 9, 0.6 + Math.sin(t * 1.7) * 0.25, Math.sin(a) * 9);
      walker.rotation.y = -a;
      lamp.position.set(1.9, 3.75 + Math.sin(t * 2.3) * 0.08, -0.5);
      halo.position.copy(lamp.position);
      halo.scale.setScalar(1 + 0.15 * Math.sin(t * 3.1));
      body.material.opacity = 0.38 + 0.14 * Math.sin(t * 0.9);
    },
  };
};

// A very big white shark at the surface: the back and a tall fin above the water.
MODELS.whiteshark = function whiteshark() {
  const group = new THREE.Group();
  const b = new MeshBuilder();
  const BACK = [0.9, 0.91, 0.93];
  const BELLY = [0.98, 0.98, 0.99];
  const profile = [
    [0.15, -9],
    [1.1, -7],
    [1.75, -3.5],
    [1.8, 0],
    [1.35, 4],
    [0.6, 7.5],
    [0.2, 9.5],
  ];
  b.loft(
    profile.map(([r, z]) => ring(r, 0, 8, Math.PI / 8).map(([x, , y]) => [x, y * 0.9, z])),
    (s, i) => (i < 4 ? BACK : BELLY),
  );
  // the fin on the back, the tail, the side fins
  b.quad([0, 1.5, -1.6], [0.12, 1.5, 1.4], [0, 4.6, 1.9], [-0.12, 1.5, 1.4], BACK);
  b.quad([0, 1.5, -1.6], [-0.12, 1.5, 1.4], [0, 4.6, 1.9], [0.12, 1.5, 1.4], BACK);
  b.quad([0, 0, 9], [0.1, 3.4, 11.6], [0, 0.3, 10.2], [-0.1, -2, 11.2], BACK);
  b.quad([0, 0, 9], [-0.1, -2, 11.2], [0, 0.3, 10.2], [0.1, 3.4, 11.6], BACK);
  for (const side of [-1, 1]) b.quad([side * 1.5, -0.6, -3], [side * 4.2, -1.5, -1.2], [side * 3.6, -1.5, 0], [side * 1.6, -0.6, -0.6], BACK);
  b.box(-1.25, 0.5, -6.2, 0.14, 0.2, 0.2, [0.03, 0.03, 0.04]);
  b.box(1.25, 0.5, -6.2, 0.14, 0.2, 0.2, [0.03, 0.03, 0.04]);
  const body = new THREE.Mesh(b.build(), lit({ side: THREE.DoubleSide, specular: 0.7 }));
  body.scale.setScalar(1.3);
  group.add(body);
  return {
    group,
    range: 4500,
    update(t) {
      // it rolls a little and comes higher every half a minute
      const up = Math.max(0, Math.sin(t * 0.2));
      body.position.y = -1.9 + up * 0.8;
      body.rotation.y = Math.sin(t * 0.9) * 0.08;
      body.rotation.z = Math.sin(t * 0.6) * 0.05;
    },
  };
};

MODELS.sign = function sign() {
  const group = new THREE.Group();
  const b = new MeshBuilder();
  const WOOD = [0.5, 0.38, 0.24];
  b.box(0, 1.2, 0, 0.2, 3.4, 0.2, WOOD);
  b.box(0, 2.6, -0.12, 2.6, 1.3, 0.1, [0.92, 0.88, 0.74]);
  // lines of "writing"
  for (const [y, w] of [
    [2.95, 2.0],
    [2.65, 1.6],
    [2.35, 1.9],
  ])
    b.box(0, y, -0.18, w, 0.12, 0.02, [0.2, 0.18, 0.16]);
  group.add(new THREE.Mesh(b.build(), createLitMaterial({ side: THREE.DoubleSide })));
  group.scale.setScalar(1.8);
  return { group, range: 2500, update() {} };
};

// A burst of sparks where something has just been found.
function createBurst() {
  const group = new THREE.Group();
  const sparks = [];
  for (let i = 0; i < 18; i++) {
    const spark = sparkle(1.4, i % 3 ? 0xffe680 : 0xffffff);
    group.add(spark);
    sparks.push(spark);
  }
  group.visible = false;
  let age = 9;
  return {
    group,
    start(position) {
      group.position.copy(position);
      group.visible = true;
      age = 0;
    },
    update(dt) {
      if (!group.visible) return;
      age += dt;
      if (age > 2.4) {
        group.visible = false;
        return;
      }
      const k = age / 2.4;
      for (let i = 0; i < sparks.length; i++) {
        const a = (i / sparks.length) * Math.PI * 2;
        const r = 4 + k * 46;
        sparks[i].position.set(Math.cos(a) * r, 6 + Math.sin(k * Math.PI) * 26 + (i % 3) * 3, Math.sin(a) * r);
        sparks[i].scale.setScalar((1 - k) * 3);
        sparks[i].rotation.y = age * 5 + i;
      }
    },
  };
}

// secrets: the list of the rules (Discoveries.secrets).
// Returns { group, update(discoveries, t, dt, camera, sea(north, east)), found(id) }.
export function createSecretsView(secrets) {
  const group = new THREE.Group();
  const items = [];
  for (const secret of secrets) {
    const make = MODELS[secret.kind];
    if (!make) continue;
    const model = make();
    model.group.visible = false;
    group.add(model.group);
    items.push({ secret, model });
  }
  const burst = createBurst();
  group.add(burst.group);
  const at = {};
  const far = new THREE.Vector3();
  return {
    group,
    items,
    // sea(north, east): height of the waves there now
    update(discoveries, t, dt, camera, sea) {
      for (const item of items) {
        // a thing of the night is simply not there by day
        if (item.secret.when === 'night' && !discoveries.night) {
          item.model.group.visible = false;
          continue;
        }
        const p = discoveries.place(item.secret, t, at);
        const y = item.secret.on === 'sea' ? sea(p.north, p.east) : p.altitude;
        far.set(p.east, y, -p.north);
        const seen = far.distanceToSquared(camera.position) < item.model.range * item.model.range;
        item.model.group.visible = seen;
        if (!seen) continue;
        item.model.group.position.set(p.east, y - (item.model.sink || 0), -p.north);
        item.model.group.rotation.y = -p.heading;
        item.model.update(t, dt, item.secret);
      }
      burst.update(dt);
    },
    found(id) {
      const item = items.find((x) => x.secret.id === id);
      if (item) burst.start(item.model.group.position);
    },
  };
}

export const SECRET_KINDS = Object.keys(MODELS);
