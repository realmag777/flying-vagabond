// Scenery objects: instanced trees, airfield buildings and the aircraft's ground shadow.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial, COMMON_GLSL, commonUniforms } from './common.js';
import { VEGETATION } from '../world/terrain-gen.js';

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

let treeGeometry = null;
function getTreeGeometry() {
  if (!treeGeometry) {
    const b = new MeshBuilder();
    cone(b, 0, 2.4, 0.3, 0.22, 5, [0.33, 0.24, 0.16]);
    cone(b, 1.7, 5.6, 2.2, 0, 7, [0.13, 0.33, 0.17]);
    cone(b, 3.8, 8.4, 1.55, 0, 7, [0.17, 0.4, 0.2]);
    treeGeometry = b.build();
  }
  return treeGeometry;
}

// A far tree: two flat pictures of the same tree crossed at right angles (4 triangles instead of 24).
let cardGeometry = null;
function getCardGeometry() {
  if (!cardGeometry) {
    const w = 2.3;
    const h = 8.4;
    const positions = [];
    const uvs = [];
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
    ]) {
      positions.push(-w * dx, 0, -w * dz, w * dx, 0, w * dz, w * dx, h, w * dz, -w * dx, 0, -w * dz, w * dx, h, w * dz, -w * dx, h, -w * dz);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
    cardGeometry = new THREE.BufferGeometry();
    cardGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    cardGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    cardGeometry.computeBoundingSphere();
  }
  return cardGeometry;
}

// The picture of the tree for the cards: the same trunk and two cones in the same colours, lit from
// one side, drawn once on a canvas.
let cardTexture = null;
function getCardTexture() {
  if (!cardTexture) {
    const W = 64;
    const H = 128;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d');
    const css = (rgb, k) => `rgb(${Math.round(rgb[0] * k * 255)}, ${Math.round(rgb[1] * k * 255)}, ${Math.round(rgb[2] * k * 255)})`;
    const X = (x) => W / 2 + (x / 2.3) * (W / 2);
    const Y = (y) => H - (y / 8.4) * H;
    const part = (y0, y1, r0, r1, color) => {
      // a lit half and a shaded half
      for (const [side, k] of [
        [-1, 1.25],
        [1, 0.7],
      ]) {
        c.fillStyle = css(color, k);
        c.beginPath();
        c.moveTo(X(0), Y(y0));
        c.lineTo(X(side * r0), Y(y0));
        c.lineTo(X(side * r1), Y(y1));
        c.lineTo(X(0), Y(y1));
        c.closePath();
        c.fill();
      }
    };
    part(0, 2.4, 0.3, 0.22, [0.33, 0.24, 0.16]);
    part(1.7, 5.6, 2.2, 0, [0.13, 0.33, 0.17]);
    part(3.8, 8.4, 1.55, 0, [0.17, 0.4, 0.2]);
    cardTexture = new THREE.CanvasTexture(canvas);
    cardTexture.colorSpace = THREE.NoColorSpace; // the numbers are used as they are, like the vertex colours
    cardTexture.generateMipmaps = false;
    cardTexture.minFilter = THREE.LinearFilter;
    cardTexture.magFilter = THREE.LinearFilter;
  }
  return cardTexture;
}

function createCardMaterial(tint) {
  return new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uTreeTex: { value: getCardTexture() }, uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) } }),
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      uniform sampler2D uTreeTex;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec4 tree = texture2D(uTreeTex, vUv);
        if (tree.a < 0.4) discard;
        // the picture already has its lit and shaded side: only the level of the light is applied
        vec3 col = tree.rgb * uTint * (uAmbient * 0.86 + uSunColor * 0.42);
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
}

// Trees of one island: one low-poly tree drawn many times, tinted for the landscape. Grouped into
// square cells; a cell near the camera is drawn with solid trees, a far one with flat cards, a cell
// outside the view not at all. group.userData.update(camera) chooses; nearDistance is a lever.
// clearings: [{ north, east, radius }] in island coordinates - no trees there (settlements).
export const TREE_LOD = { nearDistance: 650 };
export function createTrees(treeData, island, clearings = []) {
  const geometry = getTreeGeometry();
  const tint = (VEGETATION[island.look || island.type] || VEGETATION.green).tint;
  const material = createLitMaterial({ tint });
  const cardMaterial = createCardMaterial(tint);
  const group = new THREE.Group();
  const cells = new Map();
  const count = treeData.length / 5;
  const cellSize = 600;
  let kept = 0;
  for (let i = 0; i < count; i++) {
    if (clearings.some((c) => Math.hypot(treeData[i * 5] - c.north, treeData[i * 5 + 1] - c.east) < c.radius)) continue;
    const key = Math.floor(treeData[i * 5 + 1] / cellSize) + '_' + Math.floor(treeData[i * 5] / cellSize);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
    kept++;
  }
  const base = island.altitude || 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const lods = [];
  for (const list of cells.values()) {
    const solid = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((i, k) => {
      const s = treeData[i * 5 + 3];
      pos.set(island.east + treeData[i * 5 + 1], base + treeData[i * 5 + 2] - 0.3, -(island.north + treeData[i * 5]));
      q.setFromAxisAngle(up, treeData[i * 5 + 4]);
      scl.set(s, s * (0.9 + (i % 7) * 0.05), s);
      m.compose(pos, q, scl);
      solid.setMatrixAt(k, m);
    });
    solid.instanceMatrix.needsUpdate = true;
    solid.computeBoundingSphere();
    solid.matrixAutoUpdate = false;
    // the cards stand exactly where the solid trees stand: the same matrices
    const cards = new THREE.InstancedMesh(getCardGeometry(), cardMaterial, list.length);
    cards.instanceMatrix = solid.instanceMatrix;
    cards.boundingSphere = solid.boundingSphere.clone();
    cards.matrixAutoUpdate = false;
    solid.visible = false;
    group.add(solid, cards);
    lods.push({ solid, cards, centre: solid.boundingSphere.center, radius: solid.boundingSphere.radius });
  }
  group.userData.count = kept;
  group.userData.update = (camera) => {
    let near = 0;
    for (let i = 0; i < lods.length; i++) {
      const lod = lods[i];
      const close = lod.centre.distanceTo(camera.position) - lod.radius < TREE_LOD.nearDistance;
      lod.solid.visible = close;
      lod.cards.visible = !close;
      if (close) near += lod.solid.count;
    }
    group.userData.solid = near;
  };
  return group;
}

const WALLS = {
  asphalt: { wall: [0.72, 0.73, 0.75], roof: [0.36, 0.42, 0.5] },
  grass: { wall: [0.78, 0.7, 0.55], roof: [0.5, 0.3, 0.2] },
  sand: { wall: [0.86, 0.8, 0.66], roof: [0.62, 0.36, 0.22] },
  snow: { wall: [0.7, 0.32, 0.26], roof: [0.9, 0.92, 0.95] },
};

// Buildings of one airfield (world coordinates): a hangar, a small terminal and a control tower
// beside the runway, and a windsock pole. Returns the mesh; userData.tower is the tower-cab position.
export function createAirfieldBuildings(airfield, world) {
  const b = new MeshBuilder();
  const rw = airfield.runway;
  const course = (rw.headingDeg * Math.PI) / 180;
  const hint = airfield.elevation + 60;
  const ground = (north, east) => world.heightAt(north, east, hint);
  // a point given by the distance along the runway and to its right
  const at = (along, right) => ({
    north: rw.north + Math.cos(course) * along - Math.sin(course) * right,
    east: rw.east + Math.sin(course) * along + Math.cos(course) * right,
  });
  const style = WALLS[rw.surface] || WALLS.asphalt;
  const big = rw.length >= 900;
  const m = new THREE.Matrix4();
  const buildingAt = (along, right, sx, sy, sz, wall, roof) => {
    const p = at(along, right);
    const y = ground(p.north, p.east);
    const part = new MeshBuilder();
    part.box(0, sy / 2, 0, sx, sy, sz, wall);
    part.box(0, sy + 0.2, 0, sx + 0.8, 0.4, sz + 0.8, roof);
    // rotate the box so that its long side follows the runway, then move it into place
    m.makeRotationY(Math.PI / 2 - course).setPosition(p.east, y, -p.north);
    for (let i = 0; i < part.positions.length; i += 3) {
      const v = new THREE.Vector3(part.positions[i], part.positions[i + 1], part.positions[i + 2]).applyMatrix4(m);
      const nrm = new THREE.Vector3(part.normals[i], part.normals[i + 1], part.normals[i + 2]).transformDirection(m);
      b.positions.push(v.x, v.y, v.z);
      b.normals.push(nrm.x, nrm.y, nrm.z);
      b.colors.push(part.colors[i], part.colors[i + 1], part.colors[i + 2]);
    }
    return { p, y };
  };
  const side = rw.width / 2 + (big ? 150 : 45);
  if (big) buildingAt(-270, side, 34, 9, 26, style.wall, style.roof); // hangar
  buildingAt(big ? -200 : -30, side, big ? 26 : 12, big ? 5 : 3.5, big ? 14 : 8, [0.86, 0.84, 0.78], style.roof); // terminal or hut
  const tower = buildingAt(big ? -150 : 0, side + (big ? 4 : 10), 5, big ? 16 : 7, 5, [0.82, 0.82, 0.8], [0.14, 0.2, 0.26]);
  const towerTop = tower.y + (big ? 21 : 10);
  // windsock pole near the middle of the runway
  const w = at(0, -(rw.width / 2 + 18));
  b.box(w.east, ground(w.north, w.east) + 3, -w.north, 0.15, 6, 0.15, [0.9, 0.5, 0.1]);
  const mesh = new THREE.Mesh(b.build(), createLitMaterial());
  mesh.matrixAutoUpdate = false;
  mesh.userData.tower = new THREE.Vector3(tower.p.east, towerTop, -tower.p.north);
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

// The lights of a runway: white along both edges, green across each end, a blue row beside the
// buildings. Points of a fixed size on the screen, so they are seen from far away the way real
// runway lights are. They are switched on at dusk (the game sets `visible`).
export function createRunwayLights(airfield, world) {
  const rw = airfield.runway;
  const course = (rw.headingDeg * Math.PI) / 180;
  const hint = airfield.elevation + 60;
  const positions = [];
  const colors = [];
  const put = (along, right, color) => {
    const north = rw.north + Math.cos(course) * along - Math.sin(course) * right;
    const east = rw.east + Math.sin(course) * along + Math.cos(course) * right;
    positions.push(east, world.heightAt(north, east, hint) + 0.6, -north);
    colors.push(color[0], color[1], color[2]);
  };
  const half = rw.length / 2;
  const side = rw.width / 2 + 1.5;
  const WHITE = [1, 0.93, 0.72];
  const GREEN = [0.3, 1, 0.45];
  const BLUE = [0.35, 0.6, 1];
  const step = rw.length > 900 ? 60 : 40;
  for (let d = -half; d <= half + 0.1; d += step) {
    put(d, side, WHITE);
    put(d, -side, WHITE);
  }
  for (const end of [-half - 4, half + 4]) for (let k = -3; k <= 3; k++) put(end, (k / 3) * side, GREEN);
  for (let d = -half * 0.6; d <= -half * 0.1; d += 30) put(d, side + 22, BLUE);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 3.2, sizeAttenuation: false, vertexColors: true, fog: false }));
  points.visible = false;
  return points;
}
