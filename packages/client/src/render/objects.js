// Scenery objects: instanced trees, airfield buildings and the aircraft's ground shadow.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial, COMMON_GLSL, commonUniforms } from './common.js';

function cone(b, y0, y1, r0, r1, sides, color) {
  for (let s = 0; s < sides; s++) {
    const a0 = (s / sides) * Math.PI * 2;
    const a1 = ((s + 1) / sides) * Math.PI * 2;
    const p0 = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0];
    const p1 = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
    if (r1 > 0) b.quad(p1, p0, [Math.cos(a0) * r1, y1, Math.sin(a0) * r1], [Math.cos(a1) * r1, y1, Math.sin(a1) * r1], color);
    else b.tri(p1, p0, [0, y1, 0], color);
  }
}

// Trees: one low-poly conifer drawn thousands of times. Grouped into square cells so that
// whole groups outside the view are skipped.
export function createTrees(treeData, terrainSize, cellsPerSide = 6) {
  const b = new MeshBuilder();
  cone(b, 0, 2.4, 0.3, 0.22, 5, [0.33, 0.24, 0.16]);
  cone(b, 1.7, 5.6, 2.2, 0, 7, [0.13, 0.33, 0.17]);
  cone(b, 3.8, 8.4, 1.55, 0, 7, [0.17, 0.4, 0.2]);
  const geometry = b.build();
  const material = createLitMaterial();
  const group = new THREE.Group();
  const cells = new Map();
  const count = treeData.length / 5;
  const cellSize = terrainSize / cellsPerSide;
  for (let i = 0; i < count; i++) {
    const north = treeData[i * 5];
    const east = treeData[i * 5 + 1];
    const key = Math.floor((east + terrainSize / 2) / cellSize) + '_' + Math.floor((north + terrainSize / 2) / cellSize);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  for (const list of cells.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((i, k) => {
      const s = treeData[i * 5 + 3];
      pos.set(treeData[i * 5 + 1], treeData[i * 5 + 2] - 0.3, -treeData[i * 5]);
      q.setFromAxisAngle(up, treeData[i * 5 + 4]);
      scl.set(s, s * (0.9 + (i % 7) * 0.05), s);
      m.compose(pos, q, scl);
      mesh.setMatrixAt(k, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  group.userData.count = count;
  return group;
}

// A hangar, a small terminal and a control tower next to the apron, plus a windsock pole.
export function createAirfieldBuildings(airfield, world) {
  const b = new MeshBuilder();
  const apron = (airfield.pavedAreas || []).find((p) => p.name === 'apron') || airfield.runway;
  const baseNorth = apron.north - 55;
  const ground = (north, east) => world.heightAt(north, east);
  const building = (north, east, sx, sy, sz, wall, roof) => {
    const y = ground(north, east);
    b.box(east, y + sy / 2, -north, sx, sy, sz, wall);
    b.box(east, y + sy + 0.2, -north, sx + 0.8, 0.4, sz + 0.8, roof);
  };
  building(baseNorth, apron.east - 60, 34, 9, 26, [0.72, 0.73, 0.75], [0.36, 0.42, 0.5]); // hangar
  building(baseNorth, apron.east + 5, 26, 5, 14, [0.86, 0.84, 0.78], [0.55, 0.26, 0.2]); // terminal
  const towerNorth = baseNorth + 4;
  const towerEast = apron.east + 48;
  const ty = ground(towerNorth, towerEast);
  b.box(towerEast, ty + 8, -towerNorth, 5, 16, 5, [0.82, 0.82, 0.8]);
  b.box(towerEast, ty + 17.5, -towerNorth, 8, 3, 8, [0.14, 0.2, 0.26]);
  b.box(towerEast, ty + 19.3, -towerNorth, 8.8, 0.6, 8.8, [0.8, 0.8, 0.8]);
  // windsock pole beside the runway
  const wn = airfield.runway.north - 45;
  const we = airfield.runway.east;
  b.box(we, ground(wn, we) + 3, -wn, 0.15, 6, 0.15, [0.9, 0.5, 0.1]);
  const mesh = new THREE.Mesh(b.build(), createLitMaterial());
  mesh.matrixAutoUpdate = false;
  mesh.userData.tower = new THREE.Vector3(towerEast, ty + 21, -towerNorth);
  return mesh;
}

// Soft shadow under the aircraft: the best height cue during the flare.
export function createShadow() {
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uStrength: { value: 0.5 } }),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv * 2.0 - 1.0;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      uniform float uStrength;
      varying vec2 vUv;
      varying vec3 vWorld;
      float soft(vec2 p, vec2 halfSize, float blur) {
        vec2 d = abs(p) - halfSize;
        return 1.0 - smoothstep(-blur, blur, max(d.x, d.y));
      }
      void main() {
        // wing and fuselage as two blurred rectangles (x = span, y = length)
        float a = max(soft(vUv - vec2(0.0, 0.12), vec2(0.92, 0.12), 0.07), soft(vUv - vec2(0.0, -0.18), vec2(0.09, 0.7), 0.07));
        a = max(a, soft(vUv - vec2(0.0, -0.8), vec2(0.3, 0.07), 0.06));
        gl_FragColor = vec4(vec3(0.0), a * uStrength);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 2;
  return mesh;
}
