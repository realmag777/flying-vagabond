// A world made of cubes as it is seen (the rules are in game-core/voxel.js): the blocks of a level
// with pixel textures drawn by code, the lava under them, crystals, checkpoints, the finish gate,
// and the gate that stands beside an airfield of the big world.

import * as THREE from 'three';
import { BLOCK } from '../../../game-core/src/index.js';

// What each theme is made of: colours of the tiles (0..255), the sky and the "lava".
export const VOXEL_THEMES = {
  meadow: {
    top: [104, 172, 72],
    soil: [134, 96, 67],
    stone: [130, 130, 136],
    plank: [180, 138, 86],
    sky: 0x8fd0ff,
    lava: [255, 120, 30],
    lavaHot: [255, 214, 90],
    crust: 0.5,
  },
  basalt: {
    top: [78, 70, 76],
    soil: [52, 46, 52],
    stone: [66, 62, 72],
    plank: [112, 66, 54],
    sky: 0x3a1c16,
    lava: [255, 92, 20],
    lavaHot: [255, 200, 70],
    crust: 0.42,
  },
  cloud: {
    top: [244, 247, 252],
    soil: [214, 226, 240],
    stone: [186, 204, 230],
    plank: [240, 208, 120],
    sky: 0x6fb4ff,
    lava: [232, 242, 255],
    lavaHot: [255, 255, 255],
    crust: 0.9, // not lava here: a sea of mist under the sky islands
  },
  ice: {
    top: [228, 240, 250],
    soil: [170, 198, 224],
    stone: [142, 178, 216],
    plank: [112, 146, 190],
    sky: 0xa9d6f5,
    lava: [36, 86, 150],
    lavaHot: [130, 196, 240],
    crust: 0.78, // black water with floes
  },
  sand: {
    top: [226, 196, 128],
    soil: [190, 150, 96],
    stone: [206, 172, 112],
    plank: [150, 104, 62],
    sky: 0xf2d9a0,
    lava: [255, 140, 40],
    lavaHot: [255, 220, 110],
    crust: 0.5,
  },
  moon: {
    top: [152, 152, 158],
    soil: [112, 112, 120],
    stone: [126, 126, 134],
    plank: [204, 204, 214],
    sky: 0x05060c,
    lava: [34, 34, 46],
    lavaHot: [96, 96, 128],
    crust: 0.7, // the dark between the rocks
  },
  hedge: {
    top: [150, 176, 110],
    soil: [124, 96, 66],
    stone: [58, 118, 52], // the walls of the maze are clipped hedges
    plank: [176, 140, 90],
    sky: 0x9fd4ff,
    lava: [70, 150, 70],
    lavaHot: [150, 210, 120],
    crust: 0.8,
  },
};

const TILE = 16;
const TILES = 4; // the atlas is 4 x 4 tiles
const T = { top: 0, side: 1, soil: 2, stone: 3, plank: 4, checkpoint: 5, finish: 6, blink: 7, frame: 8 };

function random(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// Paints one 16 x 16 tile: paint(px, py, rnd) returns [r, g, b].
function drawTile(ctx, index, seed, paint) {
  const rnd = random(seed);
  const ox = (index % TILES) * TILE;
  const oy = Math.floor(index / TILES) * TILE;
  for (let py = 0; py < TILE; py++)
    for (let px = 0; px < TILE; px++) {
      const c = paint(px, py, rnd);
      ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, Math.round(c[0])))},${Math.max(0, Math.min(255, Math.round(c[1])))},${Math.max(0, Math.min(255, Math.round(c[2])))})`;
      ctx.fillRect(ox + px, oy + py, 1, 1);
    }
}

const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

function createAtlas(theme) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE * TILES;
  const ctx = canvas.getContext('2d');
  drawTile(ctx, T.top, 1, (px, py, rnd) => scale(theme.top, rnd() < 0.12 ? 1.18 : 0.9 + rnd() * 0.16));
  drawTile(ctx, T.soil, 2, (px, py, rnd) => scale(theme.soil, rnd() < 0.1 ? 0.72 : 0.9 + rnd() * 0.18));
  // the side of a top block: a ragged strip of the top over the soil
  drawTile(ctx, T.side, 3, (px, py, rnd) =>
    py < 3 + ((px * 7) % 3 === 0 ? 1 : 0) ? scale(theme.top, 0.82 + rnd() * 0.16) : scale(theme.soil, 0.9 + rnd() * 0.18),
  );
  drawTile(ctx, T.stone, 4, (px, py, rnd) => {
    const crack = (px * 3 + py * 5) % 11 === 0 || (px + py * 2) % 13 === 0;
    return scale(theme.stone, crack ? 0.68 : 0.9 + rnd() * 0.18);
  });
  drawTile(ctx, T.plank, 5, (px, py, rnd) => {
    const seam = py % 4 === 3 || (px + Math.floor(py / 4) * 5) % 16 === 0;
    return scale(theme.plank, seam ? 0.66 : 0.9 + rnd() * 0.16);
  });
  drawTile(ctx, T.checkpoint, 6, (px, py, rnd) => {
    const edge = px === 0 || py === 0 || px === 15 || py === 15;
    const diamond = Math.abs(px - 7.5) + Math.abs(py - 7.5) < 4.2;
    return scale([255, 206, 60], edge ? 0.6 : diamond ? 1.15 : 0.88 + rnd() * 0.14);
  });
  drawTile(ctx, T.finish, 7, (px, py, rnd) =>
    scale((Math.floor(px / 4) + Math.floor(py / 4)) % 2 ? [176, 96, 255] : [250, 240, 255], 0.92 + rnd() * 0.12),
  );
  drawTile(ctx, T.blink, 8, (px, py, rnd) => {
    const edge = px === 0 || py === 0 || px === 15 || py === 15;
    return edge ? [240, 255, 255] : scale([70, 214, 232], 0.9 + rnd() * 0.16);
  });
  drawTile(ctx, T.frame, 9, (px, py, rnd) => scale([58, 36, 92], rnd() < 0.08 ? 2.2 : 0.85 + rnd() * 0.25));
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createLavaTexture(theme) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const ctx = canvas.getContext('2d');
  drawTile(ctx, 0, 10, (px, py, rnd) => {
    // mostly a dark crust, with a few glowing cracks
    const crack = (px * 5 + py * 3) % 16 === 0 || (px * 2 + py * 7) % 16 === 3;
    return crack ? (rnd() < 0.35 ? theme.lavaHot : theme.lava) : scale(theme.lava, theme.crust + rnd() * 0.1);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// The six faces of a cube: the direction, the four corners (counter-clockwise seen from outside),
// how light the face is.
const FACES = [
  {
    n: [0, 1, 0],
    light: 1,
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    n: [0, -1, 0],
    light: 0.5,
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    n: [1, 0, 0],
    light: 0.8,
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  {
    n: [-1, 0, 0],
    light: 0.8,
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  {
    n: [0, 0, 1],
    light: 0.66,
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    n: [0, 0, -1],
    light: 0.66,
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
];

function tileOf(id, face) {
  switch (id) {
    case BLOCK.top:
      return face === 0 ? T.top : face === 1 ? T.soil : T.side;
    case BLOCK.soil:
      return T.soil;
    case BLOCK.stone:
      return T.stone;
    case BLOCK.plank:
      return T.plank;
    case BLOCK.checkpoint:
      return face === 0 ? T.checkpoint : T.stone;
    case BLOCK.finish:
      return T.finish;
    case BLOCK.blinkA:
    case BLOCK.blinkB:
      return T.blink;
    default:
      return T.frame;
  }
}

// One mesh of the blocks chosen by `wanted(id)`; faces between two such blocks are left out.
function buildBlocks(blocks, wanted, material) {
  const positions = [];
  const uvs = [];
  const colors = [];
  const inset = 0.5 / (TILE * TILES);
  for (const [key, id] of blocks) {
    if (!wanted(id)) continue;
    const [x, y, z] = key.split(',').map(Number);
    for (let f = 0; f < 6; f++) {
      const face = FACES[f];
      const other = blocks.get(`${x + face.n[0]},${y + face.n[1]},${z + face.n[2]}`);
      if (other !== undefined && wanted(other)) continue;
      const tile = tileOf(id, f);
      const u0 = (tile % TILES) / TILES + inset;
      const u1 = (tile % TILES) / TILES + 1 / TILES - inset;
      const v1 = 1 - Math.floor(tile / TILES) / TILES - inset;
      const v0 = 1 - Math.floor(tile / TILES) / TILES - 1 / TILES + inset;
      const corner = face.corners.map((c) => [x + c[0], y + c[1], z + c[2]]);
      const uv = [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        positions.push(...corner[i]);
        uvs.push(...uv[i]);
        colors.push(face.light, face.light, face.light);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeBoundingSphere();
  return new THREE.Mesh(g, material);
}

// trial: a VoxelTrial of the rules; themeName: a key of VOXEL_THEMES.
// Returns { scene, camera, update(dt), resize(aspect), celebrate(), dispose() }.
export function createVoxelView(trial, themeName) {
  const theme = VOXEL_THEMES[themeName] || VOXEL_THEMES.meadow;
  const level = trial.level;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.sky);
  scene.fog = new THREE.Fog(theme.sky, 24, 130);
  const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.05, 420);
  camera.rotation.order = 'YXZ';
  const atlas = createAtlas(theme);
  const firm = (id) => id !== BLOCK.blinkA && id !== BLOCK.blinkB;
  const material = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });
  scene.add(buildBlocks(level.blocks, firm, material));
  const blink = [BLOCK.blinkA, BLOCK.blinkB].map((kind) => {
    const m = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, transparent: true, depthWrite: false });
    const mesh = buildBlocks(level.blocks, (id) => id === kind, m);
    scene.add(mesh);
    return { kind, material: m };
  });

  // the lava: a big glowing plane that slowly flows
  const lavaTexture = createLavaTexture(theme);
  lavaTexture.repeat.set(80, 80);
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(640, 640), new THREE.MeshBasicMaterial({ map: lavaTexture, fog: true }));
  lava.rotation.x = -Math.PI / 2;
  lava.position.set((level.min.x + level.max.x) / 2, level.lava + 1, (level.min.z + level.max.z) / 2);
  scene.add(lava);

  // cubes hanging in the distance: something to fly past with the eyes
  const rnd = random((trial.def.seed || 1) * 77);
  const far = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 90);
  const m = new THREE.Matrix4();
  const tint = new THREE.Color();
  const shades = [theme.top, theme.stone, theme.soil, theme.plank];
  for (let i = 0; i < 90; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const size = 2 + Math.floor(rnd() * 3);
    m.makeScale(size, size * (0.6 + rnd() * 0.8), size);
    m.setPosition(
      Math.round(side * (16 + rnd() * 44)),
      Math.round(level.lava + 4 + rnd() * (level.max.y - level.lava + 14)),
      Math.round(level.max.z + 10 - rnd() * (level.max.z - level.min.z + 30)),
    );
    far.setMatrixAt(i, m);
    const c = shades[i % shades.length];
    const k = (0.55 + rnd() * 0.3) / 255;
    far.setColorAt(i, tint.setRGB(c[0] * k, c[1] * k, c[2] * k, THREE.SRGBColorSpace));
  }
  scene.add(far);

  // crystals
  const crystalShape = new THREE.OctahedronGeometry(1, 0);
  const crystals = level.crystals.map((c) => {
    const mesh = new THREE.Mesh(crystalShape, new THREE.MeshBasicMaterial({ color: 0x7ff2ff }));
    mesh.scale.set(0.34, 0.56, 0.34);
    mesh.position.set(c.x, c.y, c.z);
    scene.add(mesh);
    return mesh;
  });
  // a beam of light over every checkpoint: yellow ahead, green behind
  const beams = level.checkpoints.map((c) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 14, 0.35),
      new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    mesh.position.set(c.x, c.y + 7.5, c.z);
    scene.add(mesh);
    return mesh;
  });
  // the gate of the finish: a shimmering sheet in the frame
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 4),
    new THREE.MeshBasicMaterial({ color: 0xc58cff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
  );
  sheet.position.set(level.finish.x, level.finish.y + 2, level.finish.z - 2);
  scene.add(sheet);
  // fireworks for the finish
  const sparks = [];
  const sparkShape = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  for (let i = 0; i < 72; i++) {
    const mesh = new THREE.Mesh(sparkShape, new THREE.MeshBasicMaterial({ color: [0xffe680, 0xff7a7a, 0x8fe9ff, 0xb6ff8f][i % 4] }));
    mesh.visible = false;
    scene.add(mesh);
    sparks.push({ mesh, vx: 0, vy: 0, vz: 0 });
  }
  let party = -1;
  let bob = 0;

  return {
    scene,
    camera,
    resize(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    celebrate() {
      party = 0;
    },
    update(dt) {
      const s = trial.state;
      // the eyes: a little bob while walking
      const speed = Math.hypot(s.vx, s.vz);
      bob += s.onGround ? speed * dt * 1.9 : 0;
      camera.position.set(s.x, s.y + trial.config.eye + (s.onGround ? Math.sin(bob) * 0.035 * Math.min(1, speed / 4) : 0), s.z);
      camera.rotation.set(s.pitch, s.yaw, 0);
      for (const b of blink) {
        const left = trial.blinkLeft(b.kind);
        // there: solid; about to go: flickers; away: a faint ghost of itself
        b.material.opacity = left > 0.6 ? 1 : left > 0 ? (Math.floor(s.clock * 10) % 2 ? 1 : 0.45) : 0.13;
      }
      for (let i = 0; i < crystals.length; i++) {
        crystals[i].visible = !s.crystals[i];
        crystals[i].rotation.y = s.clock * 2 + i;
        crystals[i].position.y = level.crystals[i].y + Math.sin(s.clock * 2.4 + i) * 0.12;
      }
      for (let i = 0; i < beams.length; i++) beams[i].material.color.setHex(i <= s.checkpoint ? 0x7dffa0 : 0xffd23c);
      sheet.material.opacity = 0.45 + 0.25 * Math.sin(s.clock * 3);
      lavaTexture.offset.set(s.clock * 0.012, s.clock * 0.02);
      if (party >= 0) {
        // three bursts over the gate, half a second apart
        const before = party;
        party += dt;
        for (let k = 0; k < 3; k++)
          if (before <= k * 0.6 && party > k * 0.6)
            for (let i = k * 24; i < k * 24 + 24; i++) {
              const a = (i / 24) * Math.PI * 2;
              const up = 0.3 + ((i * 7) % 5) * 0.18;
              sparks[i].mesh.position.set(level.finish.x + (k - 1) * 3, level.finish.y + 7 + k, level.finish.z - 2);
              sparks[i].vx = Math.cos(a) * 6 * (1 - up * 0.4);
              sparks[i].vz = Math.sin(a) * 2.5;
              sparks[i].vy = 2 + up * 7;
              sparks[i].mesh.visible = true;
            }
        for (const spark of sparks) {
          if (!spark.mesh.visible) continue;
          spark.vy -= 9 * dt;
          spark.mesh.position.x += spark.vx * dt;
          spark.mesh.position.y += spark.vy * dt;
          spark.mesh.position.z += spark.vz * dt;
          if (spark.mesh.position.y < level.finish.y) spark.mesh.visible = false;
        }
        if (party > 6) party = 0; // again and again while the walker stands at the finish
      }
    },
    dispose() {
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) {
          o.material.map?.dispose?.();
          o.material.dispose?.();
        }
      });
    },
  };
}

// The gate of a cube world beside an airfield of the big world: an arch of big cubes with a
// shimmering sheet in it and a cube turning above. Local space: x to the right, y up; 15 m wide.
export function createTrialGate(themeName) {
  const theme = VOXEL_THEMES[themeName] || VOXEL_THEMES.meadow;
  const atlas = createAtlas(theme);
  const group = new THREE.Group();
  const blocks = new Map();
  for (let y = 0; y < 4; y++) {
    blocks.set(`-2,${y},0`, y === 0 ? BLOCK.stone : BLOCK.frame);
    blocks.set(`2,${y},0`, y === 0 ? BLOCK.stone : BLOCK.frame);
  }
  for (let x = -2; x <= 2; x++) blocks.set(`${x},4,0`, BLOCK.frame);
  for (let x = -3; x <= 3; x++) for (let z = -1; z <= 1; z++) blocks.set(`${x},-1,${z}`, x === 0 && z === 0 ? BLOCK.checkpoint : BLOCK.top);
  const arch = buildBlocks(blocks, () => true, new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true }));
  arch.position.set(-0.5, 0, -0.5);
  group.add(arch);
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 4),
    new THREE.MeshBasicMaterial({ color: 0xc58cff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
  );
  sheet.position.set(0, 2, 0);
  group.add(sheet);
  const cubeBlocks = new Map([['0,0,0', BLOCK.top]]);
  const cube = buildBlocks(cubeBlocks, () => true, new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true }));
  cube.geometry.translate(-0.5, -0.5, -0.5);
  cube.position.set(0, 6.6, 0);
  group.add(cube);
  group.scale.setScalar(3); // a block of the gate is three metres: it has to be seen from the air
  return {
    group,
    update(t) {
      sheet.material.opacity = 0.45 + 0.25 * Math.sin(t * 3);
      cube.rotation.set(t * 0.7, t * 1.1, 0);
      cube.position.y = 6.6 + Math.sin(t * 1.5) * 0.25;
    },
  };
}
