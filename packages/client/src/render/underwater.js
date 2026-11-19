// The world under the sea: the sandy floor, and the places worth diving to - coral reefs, wrecks,
// shoals of fish. Everything is built by code; nothing is seen from above the surface.

import * as THREE from 'three';
import { COMMON_GLSL, commonUniforms, MeshBuilder, createLitMaterial } from './common.js';
import { SEABED_GLSL } from '../world/seabed.js';

// The sea floor around the camera: a sheet that follows it, shaped by the shared formula.
export function createSeabed() {
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uCenter: { value: new THREE.Vector2() } }),
    vertexShader: /* glsl */ `
      ${SEABED_GLSL}
      uniform vec2 uCenter;
      varying vec3 vWorld;
      void main() {
        vec2 p = position.xz + uCenter; // x east, z south
        vWorld = vec3(p.x, openSeabed(vec2(p.x, -p.y)), p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      varying vec3 vWorld;
      void main() {
        // sand with ripples, darker in the hollows, and the moving net of light from the waves above
        float ripple = sin(vWorld.x * 0.9 + sin(vWorld.z * 0.21) * 3.0) * 0.5 + 0.5;
        float grain = valueNoise(vWorld.xz * 0.35);
        vec3 sand = mix(vec3(0.52, 0.47, 0.34), vec3(0.74, 0.68, 0.5), grain * 0.7 + ripple * 0.3);
        float light = valueNoise(vWorld.xz * 0.16 + vec2(uTime * 0.35, uTime * 0.21)) * valueNoise(vWorld.zx * 0.21 - vec2(uTime * 0.28, 0.0));
        vec3 col = sand * (0.5 + 1.5 * light);
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 96, 96).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.userData.follow = (camera) =>
    material.uniforms.uCenter.value.set(Math.round(camera.position.x / 16) * 16, Math.round(camera.position.z / 16) * 16);
  return mesh;
}

const CORAL = [
  [0.95, 0.35, 0.45],
  [0.98, 0.62, 0.2],
  [0.6, 0.3, 0.8],
  [0.95, 0.85, 0.3],
  [0.25, 0.75, 0.7],
  [0.95, 0.5, 0.7],
];
const RUST = [0.42, 0.24, 0.16];
const IRON = [0.24, 0.26, 0.27];

// A small deterministic generator for placing things.
function random(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

function drawReef(b, rnd, bedAt) {
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 70;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = bedAt(x, z);
    const color = CORAL[Math.floor(rnd() * CORAL.length)];
    const kind = rnd();
    const size = 0.8 + rnd() * 2.2;
    if (kind < 0.4) {
      // a branching coral: a few fingers leaning outwards
      for (let k = 0; k < 5; k++) {
        const t = (k / 5) * Math.PI * 2 + rnd();
        const lean = 0.5 + rnd() * 0.5;
        const tip = [x + Math.cos(t) * size * lean, y + size * (1.4 + rnd()), z + Math.sin(t) * size * lean];
        const w = size * 0.16;
        b.quad([x - w, y, z], [x + w, y, z], [tip[0] + w * 0.4, tip[1], tip[2]], [tip[0] - w * 0.4, tip[1], tip[2]], color);
        b.quad([x, y, z - w], [x, y, z + w], [tip[0], tip[1], tip[2] + w * 0.4], [tip[0], tip[1], tip[2] - w * 0.4], color);
      }
    } else if (kind < 0.7) {
      // a dome: a low pyramid of steps
      for (let k = 0; k < 3; k++) b.box(x, y + size * 0.25 * (k + 0.5), z, size * (1.6 - k * 0.45), size * 0.25, size * (1.6 - k * 0.45), color);
    } else if (kind < 0.88) {
      // a sea fan: a flat sheet standing up
      const t = rnd() * Math.PI;
      const dx = Math.cos(t) * size * 1.2;
      const dz = Math.sin(t) * size * 1.2;
      b.quad(
        [x - dx, y, z - dz],
        [x + dx, y, z + dz],
        [x + dx * 1.3, y + size * 2.2, z + dz * 1.3],
        [x - dx * 1.3, y + size * 2.2, z - dz * 1.3],
        color,
      );
    } else {
      // kelp: a tall green ribbon
      const h = 5 + rnd() * 9;
      b.quad([x - 0.25, y, z], [x + 0.25, y, z], [x + 0.6, y + h, z + 0.8], [x + 0.1, y + h, z + 0.8], [0.18, 0.5, 0.24]);
    }
  }
  // rocks between the corals
  for (let i = 0; i < 16; i++) {
    const x = (rnd() - 0.5) * 120;
    const z = (rnd() - 0.5) * 120;
    const s = 1.5 + rnd() * 3;
    b.box(x, bedAt(x, z) + s * 0.3, z, s * 1.6, s * 0.8, s * 1.3, [0.36, 0.36, 0.34]);
  }
}

function drawWreck(b, rnd, bedAt) {
  // a cargo ship broken in two, lying on its side a little
  const ring = (z, half, depth, y0, shift) => [
    [shift, y0 - depth, z],
    [shift + half * 0.8, y0 - depth * 0.5, z],
    [shift + half, y0 + 1.4, z],
    [shift - half, y0 + 1.4, z],
    [shift - half * 0.8, y0 - depth * 0.5, z],
  ];
  const y = bedAt(0, 0) + 3.2;
  const lift = 0.9;
  b.loft([ring(-24, 0.4, 1, y + 1.6, 0), ring(-17, 3.4, 3.6, y, 0), ring(-4, 4.2, 4, y, 0), ring(-1.5, 4.2, 4, y - 0.3, 0.4)], (s, i) =>
    i === 2 ? IRON : RUST,
  );
  b.loft([ring(3, 4.2, 4, y - lift, 2.2), ring(14, 4, 3.8, y - lift, 2.6), ring(21, 3, 3, y - lift + 0.4, 2.8)], (s, i) => (i === 2 ? IRON : RUST));
  // deck house, funnel, a fallen mast, cargo on the sand
  b.box(2.6, y + 2.6 - lift, 14, 5, 3.4, 5, [0.5, 0.48, 0.44]);
  b.box(2.6, y + 5.6 - lift, 15, 1.6, 3, 1.6, RUST);
  b.box(-1, y + 2.4, -10, 0.4, 0.4, 16, IRON);
  for (let i = 0; i < 9; i++) {
    const x = 6 + rnd() * 16;
    const z = -14 + rnd() * 26;
    b.box(x, bedAt(x, z) + 0.6, z, 1.4, 1.2, 1.4, i % 3 ? [0.44, 0.32, 0.2] : RUST);
  }
  // the chest every wreck must have
  b.box(-6, bedAt(-6, 2) + 0.5, 2, 1.3, 0.9, 0.9, [0.5, 0.3, 0.14]);
  b.box(-6, bedAt(-6, 2) + 1.0, 2, 1.36, 0.16, 0.96, [0.95, 0.78, 0.2]);
}

// site: { kind: 'reef' | 'wreck', north, east, seed }; bed(north, east): height of the sea floor.
// Returns { group, centre, update(time) }.
export function createDiveSite(site, bed) {
  const rnd = random(site.seed || 7);
  const group = new THREE.Group();
  const b = new MeshBuilder();
  const bedAt = (x, z) => bed(site.north - z, site.east + x); // local x east, z south
  if (site.kind === 'wreck') drawWreck(b, rnd, bedAt);
  drawReef(b, rnd, bedAt); // a wreck grows corals too
  const mesh = new THREE.Mesh(b.build(), createLitMaterial({ side: THREE.DoubleSide }));
  mesh.position.set(site.east, 0, -site.north);
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  group.add(mesh);

  // fish: one mesh for the whole shoal, each fish two triangles, moved every frame
  const FISH = site.kind === 'wreck' ? 46 : 70;
  const positions = new Float32Array(FISH * 18);
  const colors = new Float32Array(FISH * 18);
  const fish = [];
  const centreY = bed(site.north, site.east);
  for (let i = 0; i < FISH; i++) {
    const tone = CORAL[Math.floor(rnd() * CORAL.length)];
    for (let k = 0; k < 6; k++) colors.set(k < 3 ? tone : [tone[0] * 0.7, tone[1] * 0.7, tone[2] * 0.7], i * 18 + k * 3);
    fish.push({
      rx: 8 + rnd() * 46,
      rz: 8 + rnd() * 46,
      y: centreY + 3 + rnd() * 16,
      speed: (0.25 + rnd() * 0.5) * (rnd() < 0.5 ? 1 : -1),
      phase: rnd() * 6.28,
      size: 0.35 + rnd() * 0.5,
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const normals = new Float32Array(FISH * 18);
  for (let i = 0; i < normals.length; i += 3) normals[i + 1] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const shoal = new THREE.Mesh(geometry, createLitMaterial({ side: THREE.DoubleSide }));
  shoal.frustumCulled = false;
  shoal.matrixAutoUpdate = false;
  group.add(shoal);

  const update = (time) => {
    for (let i = 0; i < FISH; i++) {
      const f = fish[i];
      const a = time * f.speed * 0.3 + f.phase;
      const x = site.east + Math.cos(a) * f.rx;
      const z = -site.north + Math.sin(a) * f.rz;
      const y = f.y + Math.sin(time * 0.7 + f.phase) * 0.8;
      // heading along the path
      let dx = -Math.sin(a) * f.rx * f.speed;
      let dz = Math.cos(a) * f.rz * f.speed;
      const len = Math.hypot(dx, dz) || 1;
      dx = (dx / len) * f.size;
      dz = (dz / len) * f.size;
      const wag = Math.sin(time * 9 + f.phase) * 0.3 * f.size;
      const o = i * 18;
      // body: nose, top, bottom; tail: two points behind
      positions.set([x + dx * 1.4, y, z + dz * 1.4, x - dx * 0.6, y + f.size * 0.45, z - dz * 0.6, x - dx * 0.6, y - f.size * 0.45, z - dz * 0.6], o);
      positions.set(
        [
          x - dx * 0.6,
          y,
          z - dz * 0.6,
          x - dx * 1.5 - dz * wag,
          y + f.size * 0.4,
          z - dz * 1.5 + dx * wag,
          x - dx * 1.5 - dz * wag,
          y - f.size * 0.4,
          z - dz * 1.5 + dx * wag,
        ],
        o + 9,
      );
    }
    geometry.attributes.position.needsUpdate = true;
  };
  update(0);
  return { group, centre: new THREE.Vector3(site.east, centreY, -site.north), name: site.name, update };
}
