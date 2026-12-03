// A game inside the game: a small world made of cubes with an obstacle course to get through on
// foot. Pure rules: the level is generated from a seed, the walker is a box that runs and jumps,
// everything is deterministic and can be saved. No rendering here.
//
// Space: x to the right, y up, z towards the walker's back - the course runs towards -z. A block
// with the coordinates (x, y, z) fills the cube from (x, y, z) to (x + 1, y + 1, z + 1).
// Yaw: 0 looks along -z, a positive yaw turns to the left.

export const BLOCK = { air: 0, top: 1, soil: 2, stone: 3, plank: 4, checkpoint: 5, finish: 6, blinkA: 7, blinkB: 8, frame: 9 };

export const DEFAULT_VOXEL_CONFIG = {
  walk: 4.4, // m/s
  sprint: 6, // m/s with the sprint key
  accel: 40, // m/s^2 on the ground
  airAccel: 12, // m/s^2 in the air
  gravity: 26, // m/s^2
  jump: 8.3, // m/s upwards: a jump of 1.3 blocks
  coyote: 0.1, // s after the edge during which a jump still works
  buffer: 0.12, // s a jump pressed too early is remembered
  blinkPeriod: 3.6, // s: a blinking block is there for `blinkOn` of it
  blinkOn: 2.2,
  width: 0.6, // the walker
  height: 1.8,
  eye: 1.62,
  crystalReach: 1.1, // m from the middle of the walker to a crystal
  step: 1 / 120, // s
};

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A second kind of level: a maze. def: { id, seed, size: [cells across, cells deep] }. Every cell is two
// blocks wide with walls one block thick and three high (a jump does not clear them); the way in is in
// the middle of the near side, the way out somewhere on the far side, and three crystals wait in dead
// ends. The waypoints are the shortest way through, cell by cell - for the bot and for the medal times.
function generateMaze(def) {
  const rnd = mulberry(def.seed || 1);
  const w = Math.max(3, Math.min(14, def.size?.[0] || 7));
  const h = Math.max(3, Math.min(14, def.size?.[1] || 7));
  const blocks = new Map();
  const set = (x, y, z, id) => blocks.set(`${x},${y},${z}`, id);
  const y = 12;
  const cell = (i, j) => i + j * w;
  // carve: a walk that never crosses itself, backing up when it is stuck
  const open = new Set(); // "a|b": no wall between the cells a and b (a < b)
  const seen = new Uint8Array(w * h);
  const start = cell(Math.floor(w / 2), 0);
  const stack = [start];
  seen[start] = 1;
  while (stack.length) {
    const at = stack[stack.length - 1];
    const i = at % w;
    const j = Math.floor(at / w);
    const ways = [];
    if (i > 0 && !seen[at - 1]) ways.push(at - 1);
    if (i < w - 1 && !seen[at + 1]) ways.push(at + 1);
    if (j > 0 && !seen[at - w]) ways.push(at - w);
    if (j < h - 1 && !seen[at + w]) ways.push(at + w);
    if (!ways.length) {
      stack.pop();
      continue;
    }
    const next = ways[Math.floor(rnd() * ways.length)];
    open.add(`${Math.min(at, next)}|${Math.max(at, next)}`);
    seen[next] = 1;
    stack.push(next);
  }
  const joined = (a, b) => open.has(`${Math.min(a, b)}|${Math.max(a, b)}`);
  const neighbours = (at) => {
    const i = at % w;
    const j = Math.floor(at / w);
    const list = [];
    if (i > 0 && joined(at, at - 1)) list.push(at - 1);
    if (i < w - 1 && joined(at, at + 1)) list.push(at + 1);
    if (j > 0 && joined(at, at - w)) list.push(at - w);
    if (j < h - 1 && joined(at, at + w)) list.push(at + w);
    return list;
  };
  // the way out: the cell of the far side that is the longest walk from the start
  const from = new Int32Array(w * h).fill(-1);
  const steps = new Int32Array(w * h).fill(-1);
  const queue = [start];
  steps[start] = 0;
  for (let k = 0; k < queue.length; k++)
    for (const n of neighbours(queue[k]))
      if (steps[n] < 0) {
        steps[n] = steps[queue[k]] + 1;
        from[n] = queue[k];
        queue.push(n);
      }
  let exit = cell(0, h - 1);
  for (let i = 0; i < w; i++) if (steps[cell(i, h - 1)] > steps[exit]) exit = cell(i, h - 1);
  const path = [];
  for (let at = exit; at >= 0; at = from[at]) path.unshift(at);
  // the floor, the walls
  for (let x = 0; x <= 3 * w; x++)
    for (let z = 0; z >= -3 * h; z--) {
      set(x, y, z, BLOCK.top);
      if (x % 3 === 0 || z % 3 === 0) for (let k = 1; k <= 3; k++) set(x, y + k, z, BLOCK.stone);
    }
  const clear = (x, z) => {
    for (let k = 1; k <= 3; k++) blocks.delete(`${x},${y + k},${z}`);
  };
  for (const key of open) {
    const [a, b] = key.split('|').map(Number);
    const i = a % w;
    const j = Math.floor(a / w);
    if (b === a + 1) {
      clear(3 * (i + 1), -(3 * j + 1));
      clear(3 * (i + 1), -(3 * j + 2));
    } else {
      clear(3 * i + 1, -3 * (j + 1));
      clear(3 * i + 2, -3 * (j + 1));
    }
  }
  const centre = (at) => ({ x: 3 * (at % w) + 2, y: y + 1, z: -(3 * Math.floor(at / w) + 1) });
  const floor = (at, id) => {
    const i = at % w;
    const j = Math.floor(at / w);
    for (const x of [3 * i + 1, 3 * i + 2]) for (const z of [-(3 * j + 1), -(3 * j + 2)]) set(x, y, z, id);
  };
  floor(start, BLOCK.checkpoint);
  floor(exit, BLOCK.finish);
  // a gate over the way out, in the outer wall
  const ei = exit % w;
  for (let k = 1; k <= 3; k++) {
    set(3 * ei, y + k, -3 * h, BLOCK.frame);
    set(3 * ei + 3, y + k, -3 * h, BLOCK.frame);
  }
  for (let x = 3 * ei; x <= 3 * ei + 3; x++) set(x, y + 4, -3 * h, BLOCK.frame);
  const waypoints = path.map((at) => ({ ...centre(at), sprint: false, blink: 0 }));
  // crystals: in dead ends off the way, the far ones first
  const onPath = new Set(path);
  const ends = [];
  for (let at = 0; at < w * h; at++) if (!onPath.has(at) && neighbours(at).length === 1) ends.push(at);
  ends.sort((a, b) => steps[b] - steps[a] || a - b);
  const picked = [];
  for (const at of ends) {
    // not two crystals in the same corner of the maze
    if (picked.every((p) => Math.abs((p % w) - (at % w)) + Math.abs(Math.floor(p / w) - Math.floor(at / w)) >= 3)) picked.push(at);
    if (picked.length === 3) break;
  }
  for (const at of ends) if (picked.length < 3 && !picked.includes(at)) picked.push(at);
  for (let at = 0; picked.length < 3 && at < w * h; at++) if (!onPath.has(at) && !picked.includes(at)) picked.push(at);
  const crystals = picked.slice(0, 3).map((at) => {
    const c = centre(at);
    return { x: c.x, y: c.y + 1.1, z: c.z };
  });
  const lava = y - 7;
  return {
    id: def.id,
    kind: 'maze',
    blocks,
    waypoints,
    checkpoints: [{ ...centre(start), waypoint: 0 }],
    crystals,
    finish: waypoints[waypoints.length - 1],
    killY: lava + 1.2,
    lava,
    min: { x: 0, y: lava, z: -3 * h },
    max: { x: 3 * w, y: y + 4, z: 0 },
    sections: 1,
    cells: [w, h],
    way: path.length,
  };
}

// Builds a level. def: { id, seed, difficulty (1..3), sections: [names] } - an entry of data/trials.json
// (or { kind: 'maze', seed, size } - see generateMaze).
// Returns { blocks: Map("x,y,z" -> id), waypoints, checkpoints, crystals, finish, killY, min, max }.
export function generateLevel(def) {
  if (def.kind === 'maze') return generateMaze(def);
  const rnd = mulberry(def.seed || 1);
  const d = Math.max(1, Math.min(3, def.difficulty || 1));
  const blocks = new Map();
  const waypoints = []; // where a walker who knows the way stands next: { x, y, z, sprint, blink }
  const checkpoints = []; // { x, y, z (feet), waypoint }
  const crystals = []; // { x, y, z }
  const set = (x, y, z, id) => blocks.set(`${x},${y},${z}`, id);

  // A platform: `w` wide around the column cx, `l` long from the row zFront towards -z, its top at y + 1.
  const pad = (cx, y, zFront, w, l, id, options = {}) => {
    const x0 = cx - Math.floor(w / 2);
    for (let x = x0; x < x0 + w; x++)
      for (let z = zFront; z > zFront - l; z--) {
        set(x, y, z, id);
        if (id === BLOCK.top && !options.thin) set(x, y - 1, z, BLOCK.soil);
      }
    const point = { x: x0 + w / 2, y: y + 1, z: zFront - l / 2 + 1, sprint: !!options.sprint, blink: options.blink || 0 };
    if (!options.silent) waypoints.push(point);
    return point;
  };
  // A column of stone under a block, down to the lava: purely for the look.
  const pillars = [];
  const support = (x, y, z) => pillars.push({ x, y, z });

  let cx = 0;
  let y = 12;
  let z = 0;
  // the start: a wide pad, the first checkpoint
  const start = pad(cx, y, z, 5, 5, BLOCK.checkpoint);
  checkpoints.push({ x: start.x, y: start.y, z: start.z, waypoint: 0 });
  support(cx, y - 1, z - 2);
  z -= 5;

  const sections = def.sections || [];
  const crystalAt = [Math.floor(sections.length * 0.17), Math.floor(sections.length * 0.5), Math.floor(sections.length * 0.83)];
  sections.forEach((name, index) => {
    const wantCrystal = crystalAt.indexOf(index); // -1, or which of the three crystals this section carries
    let crystalPlaced = false;
    const crystalOver = (p, lift) => {
      if (wantCrystal < 0 || crystalPlaced) return;
      crystals.push({ x: p.x, y: p.y + lift, z: p.z });
      crystalPlaced = true;
    };
    if (name === 'walk') {
      const p = pad(cx, y, z, 3, 6, BLOCK.top);
      z -= 6;
      crystalOver(p, 1.1);
    } else if (name === 'gaps') {
      for (let k = 0; k < 4; k++) {
        const gap = d === 1 ? 1 : d === 2 ? 1 + (rnd() < 0.5 ? 1 : 0) : 2 + (rnd() < 0.4 ? 1 : 0);
        z -= gap;
        const long = gap === 3 ? 3 : 2;
        const p = pad(cx, y, z, d === 1 ? 3 : 2, long, BLOCK.plank, { sprint: gap === 3 });
        z -= long;
        if (k === 1) crystalOver(p, 2.5); // a jump on the platform reaches it
      }
    } else if (name === 'stairs') {
      for (let k = 0; k < 5; k++) {
        y += 1;
        const p = pad(cx, y, z, 3, 2, BLOCK.stone);
        z -= 2;
        if (k === 4) crystalOver(p, 1.1);
      }
    } else if (name === 'beam') {
      if (d === 1) {
        const p = pad(cx, y, z, 1, 8, BLOCK.plank);
        z -= 8;
        crystalOver(p, 1.1);
      } else {
        pad(cx, y, z, 1, 4, BLOCK.plank);
        z -= 5;
        const p = pad(cx, y, z, 1, 4, BLOCK.plank);
        z -= 4;
        crystalOver(p, 1.1);
      }
    } else if (name === 'zigzag') {
      let side = rnd() < 0.5 ? 1 : -1;
      for (let k = 0; k < 4; k++) {
        z -= 1;
        cx += side * (d === 1 ? 2 : 3);
        side = -side;
        const p = pad(cx, y, z, 2, 2, BLOCK.plank);
        z -= 2;
        if (k === 2) crystalOver(p, 2.5);
      }
    } else if (name === 'pillars') {
      for (let k = 0; k < 5; k++) {
        const gap = d === 1 ? 1 : d === 2 ? 1 + (rnd() < 0.4 ? 1 : 0) : 2;
        const up = d >= 2 && gap === 1 && rnd() < 0.5 ? 1 : 0;
        z -= gap;
        cx += Math.floor(rnd() * 3) - 1;
        y += up;
        const size = d === 1 ? 2 : 1;
        const p = pad(cx, y, z, size, size, BLOCK.stone);
        support(cx, y - 1, z);
        z -= size;
        if (k === 2) crystalOver(p, d === 1 ? 2.5 : 1.1);
      }
    } else if (name === 'blink') {
      for (let k = 0; k < 3; k++) {
        z -= 1;
        pad(cx, y, z, 2, 2, k % 2 ? BLOCK.blinkB : BLOCK.blinkA, { blink: k % 2 ? 2 : 1 });
        z -= 3;
        const p = pad(cx, y, z, 2, 2, BLOCK.stone);
        support(cx, y - 1, z);
        z -= 2;
        if (k === 1) crystalOver(p, 2.5);
      }
    } else if (name === 'climb') {
      let side = rnd() < 0.5 ? 1 : -1;
      for (let k = 0; k < 5; k++) {
        cx += side * 2;
        side = -side;
        y += 1;
        const p = pad(cx, y, z, 2, 2, BLOCK.stone);
        z -= 2;
        if (k === 3) crystalOver(p, 1.1);
      }
    } else if (name === 'leap') {
      // wide gaps for a world with weak gravity: far too wide for a jump anywhere else
      for (let k = 0; k < 3; k++) {
        const gap = 4 + Math.floor(rnd() * 3);
        z -= gap;
        if (k === 1) y += 1;
        const p = pad(cx, y, z, 3, 3, BLOCK.stone);
        support(cx, y - 1, z - 1);
        z -= 3;
        if (k === 1) crystalOver(p, 3.2);
      }
    } else if (name === 'drop') {
      z -= 1;
      y -= 3;
      const p = pad(cx, y, z, 3, 3, BLOCK.top);
      z -= 3;
      crystalOver(p, 1.1);
    } else throw new Error(`voxel level "${def.id}": unknown section "${name}"`);

    // the third crystal of a level waits aside: a little platform two blocks away from the checkpoint
    const last = index === sections.length - 1;
    const id = last ? BLOCK.finish : BLOCK.checkpoint;
    const size = last ? 5 : 3;
    const p = pad(cx, y, z, size, size, id);
    support(cx, y - 1, z - Math.floor(size / 2));
    if (!last) checkpoints.push({ x: p.x, y: p.y, z: p.z, waypoint: waypoints.length - 1 });
    if (wantCrystal >= 0 && !crystalPlaced && !last) {
      const side = rnd() < 0.5 ? 1 : -1;
      const sx = cx + side * 4;
      const q = pad(sx, y, z - 1, 1, 1, BLOCK.plank, { silent: true });
      crystals.push({ x: q.x, y: q.y + 1.1, z: q.z });
      crystalPlaced = true;
    }
    if (last) {
      // the gate at the far end of the last pad
      for (let k = 0; k < 4; k++) {
        set(cx - 2, y + 1 + k, z - size + 1, BLOCK.frame);
        set(cx + 2, y + 1 + k, z - size + 1, BLOCK.frame);
      }
      for (let x = cx - 2; x <= cx + 2; x++) set(x, y + 5, z - size + 1, BLOCK.frame);
    }
    z -= size;
  });

  // the bounds, the lava below everything, the pillars down to it
  let minY = Infinity;
  for (const key of blocks.keys()) minY = Math.min(minY, Number(key.split(',')[1]));
  const lava = minY - 7;
  for (const p of pillars) for (let py = p.y; py > lava; py--) if (!blocks.has(`${p.x},${py},${p.z}`)) set(p.x, py, p.z, BLOCK.stone);
  const min = { x: Infinity, y: lava, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const key of blocks.keys()) {
    const [bx, by, bz] = key.split(',').map(Number);
    min.x = Math.min(min.x, bx);
    min.z = Math.min(min.z, bz);
    max.x = Math.max(max.x, bx);
    max.y = Math.max(max.y, by);
    max.z = Math.max(max.z, bz);
  }
  const finish = waypoints[waypoints.length - 1];
  return {
    id: def.id,
    blocks,
    waypoints,
    checkpoints,
    crystals: crystals.slice(0, 3),
    finish,
    killY: lava + 1.2,
    lava,
    min,
    max,
    sections: sections.length,
  };
}

export class VoxelTrial {
  // def: an entry of data/trials.json.
  constructor(def, config = {}) {
    this.def = def;
    // (a world may have a walker of its own: `walker` in its entry, e.g. the weak gravity of the Moon)
    this.config = { ...DEFAULT_VOXEL_CONFIG, ...config, ...(def.walker || {}) };
    this.level = generateLevel(def);
    const { min, max } = this.level;
    // the blocks as a grid for the collisions
    this.sx = max.x - min.x + 1;
    this.sy = max.y - min.y + 1;
    this.sz = max.z - min.z + 1;
    this.grid = new Uint8Array(this.sx * this.sy * this.sz);
    for (const [key, id] of this.level.blocks) {
      const [x, y, z] = key.split(',').map(Number);
      this.grid[x - min.x + this.sx * (z - min.z + this.sz * (y - min.y))] = id;
    }
    this.input = { forward: 0, strafe: 0, jump: false, sprint: false, yaw: 0, pitch: 0 };
    this.events = []; // 'jump' | 'land' | 'checkpoint' | 'crystal' | 'death' | 'finish' for the sound and the screen
    this.reset();
  }

  reset() {
    const start = this.level.checkpoints[0];
    this.state = {
      x: start.x,
      y: start.y,
      z: start.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      onGround: true,
      t: 0, // s since the walker first moved
      clock: 0, // s since the level was entered: drives the blinking blocks
      started: false,
      checkpoint: 0,
      crystals: this.level.crystals.map(() => false),
      deaths: 0,
      finished: false,
      air: 0, // s since the ground was left
      wish: 0, // s a pressed jump is still remembered
    };
    this.events.length = 0;
    this._jumpHeld = false;
  }

  block(x, y, z) {
    const { min } = this.level;
    const ix = x - min.x;
    const iy = y - min.y;
    const iz = z - min.z;
    if (ix < 0 || iy < 0 || iz < 0 || ix >= this.sx || iy >= this.sy || iz >= this.sz) return 0;
    return this.grid[ix + this.sx * (iz + this.sz * iy)];
  }

  // Is a blinking block of the kind `id` there at the time `clock`? How long has it been / will it be?
  blinkOn(id, clock = this.state.clock) {
    const c = this.config;
    const phase = (clock + (id === BLOCK.blinkB ? c.blinkPeriod / 2 : 0)) % c.blinkPeriod;
    return phase < c.blinkOn;
  }

  blinkLeft(id, clock = this.state.clock) {
    const c = this.config;
    const phase = (clock + (id === BLOCK.blinkB ? c.blinkPeriod / 2 : 0)) % c.blinkPeriod;
    return c.blinkOn - phase; // > 0: seconds it stays; < 0: it is away
  }

  solid(x, y, z) {
    const id = this.block(x, y, z);
    if (id === 0) return false;
    if (id === BLOCK.blinkA || id === BLOCK.blinkB) return this.blinkOn(id);
    return true;
  }

  // Does the box of the walker at (x, y, z = feet) touch a solid block?
  _hits(x, y, z) {
    const h = this.config.width / 2;
    const x0 = Math.floor(x - h);
    const x1 = Math.floor(x + h - 1e-9);
    const y0 = Math.floor(y);
    const y1 = Math.floor(y + this.config.height - 1e-9);
    const z0 = Math.floor(z - h);
    const z1 = Math.floor(z + h - 1e-9);
    for (let by = y0; by <= y1; by++) for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) if (this.solid(bx, by, bz)) return true;
    return false;
  }

  setInput(input) {
    Object.assign(this.input, input);
  }

  getState() {
    return this.state;
  }

  // Advances the game by `dt` seconds in fixed steps. think(): called before every step - a walker
  // steered by a program decides there, not once a picture (on a slow machine that is too seldom).
  advance(dt, think = null) {
    const step = this.config.step;
    this._time = (this._time || 0) + dt;
    let n = 0;
    while (this._time >= step && n < 60) {
      this._time -= step;
      if (think) think();
      this.step(step);
      n++;
    }
    if (this._time > step * 60) this._time = 0;
  }

  step(dt) {
    const c = this.config;
    const s = this.state;
    const input = this.input;
    s.clock += dt;
    if (s.finished) return;
    s.yaw = input.yaw;
    s.pitch = input.pitch;
    const moving = input.forward !== 0 || input.strafe !== 0 || input.jump;
    if (moving) s.started = true;
    if (s.started) s.t += dt;

    // what the walker wants: a direction on the ground, a speed
    let f = Math.max(-1, Math.min(1, input.forward));
    let r = Math.max(-1, Math.min(1, input.strafe));
    const length = Math.hypot(f, r);
    if (length > 1) {
      f /= length;
      r /= length;
    }
    const speed = input.sprint ? c.sprint : c.walk;
    const sin = Math.sin(s.yaw);
    const cos = Math.cos(s.yaw);
    const wantX = (-sin * f + cos * r) * speed;
    const wantZ = (-cos * f - sin * r) * speed;
    const a = (s.onGround ? c.accel : c.airAccel) * dt;
    const dvx = wantX - s.vx;
    const dvz = wantZ - s.vz;
    const dv = Math.hypot(dvx, dvz);
    if (dv <= a) {
      s.vx = wantX;
      s.vz = wantZ;
    } else {
      s.vx += (dvx / dv) * a;
      s.vz += (dvz / dv) * a;
    }

    // the jump: a fresh press is remembered for a moment, the edge forgives for a moment
    if (input.jump && !this._jumpHeld) s.wish = c.buffer;
    this._jumpHeld = !!input.jump;
    s.air = s.onGround ? 0 : s.air + dt;
    if (s.wish > 0) {
      if (s.onGround || s.air < c.coyote) {
        s.vy = c.jump;
        s.onGround = false;
        s.air = c.coyote;
        s.wish = 0;
        this.events.push('jump');
      } else s.wish -= dt;
    }
    s.vy -= c.gravity * dt;
    if (s.vy < -40) s.vy = -40;

    // a block that has just appeared around the walker lifts it on top of itself
    if (this._hits(s.x, s.y, s.z)) {
      s.y = Math.floor(s.y) + 1;
      s.vy = Math.max(0, s.vy);
    }

    // move along each axis in turn, stopping at the blocks
    const h = c.width / 2;
    let nx = s.x + s.vx * dt;
    if (this._hits(nx, s.y, s.z)) {
      nx = s.vx > 0 ? Math.floor(nx + h) - h - 1e-6 : Math.floor(nx - h) + 1 + h + 1e-6;
      if (this._hits(nx, s.y, s.z)) nx = s.x;
      s.vx = 0;
    }
    s.x = nx;
    let nz = s.z + s.vz * dt;
    if (this._hits(s.x, s.y, nz)) {
      nz = s.vz > 0 ? Math.floor(nz + h) - h - 1e-6 : Math.floor(nz - h) + 1 + h + 1e-6;
      if (this._hits(s.x, s.y, nz)) nz = s.z;
      s.vz = 0;
    }
    s.z = nz;
    const wasOnGround = s.onGround;
    let ny = s.y + s.vy * dt;
    s.onGround = false;
    if (this._hits(s.x, ny, s.z)) {
      if (s.vy < 0) {
        ny = Math.floor(ny) + 1;
        s.onGround = true;
        if (!wasOnGround && s.vy < -6) this.events.push('land');
      } else ny = Math.floor(ny + c.height) - c.height - 1e-6;
      if (this._hits(s.x, ny, s.z)) ny = s.y;
      s.vy = 0;
    }
    s.y = ny;

    // what the walker stands on
    if (s.onGround) {
      const under = this.block(Math.floor(s.x), Math.floor(s.y - 0.5), Math.floor(s.z));
      if (under === BLOCK.finish) {
        s.finished = true;
        this.events.push('finish');
        return;
      }
      if (under === BLOCK.checkpoint) {
        const list = this.level.checkpoints;
        for (let i = s.checkpoint + 1; i < list.length; i++)
          if (Math.abs(list[i].x - s.x) < 1.6 && Math.abs(list[i].z - s.z) < 1.6 && Math.abs(list[i].y - s.y) < 0.6) {
            s.checkpoint = i;
            this.events.push('checkpoint');
            break;
          }
      }
    }
    // crystals
    const list = this.level.crystals;
    for (let i = 0; i < list.length; i++) {
      if (s.crystals[i]) continue;
      if (Math.hypot(list[i].x - s.x, list[i].y - (s.y + c.height / 2), list[i].z - s.z) < c.crystalReach) {
        s.crystals[i] = true;
        this.events.push('crystal');
      }
    }
    // the lava
    if (s.y < this.level.killY) {
      const back = this.level.checkpoints[s.checkpoint];
      s.x = back.x;
      s.y = back.y;
      s.z = back.z;
      s.vx = s.vy = s.vz = 0;
      s.onGround = true;
      s.deaths++;
      this.respawned = true; // whoever steers may want to look ahead again
      this.events.push('death');
    }
  }

  serialize() {
    return JSON.parse(JSON.stringify({ id: this.def.id, state: this.state }));
  }

  restore(data) {
    this.reset();
    if (data?.id === this.def.id && data.state) Object.assign(this.state, JSON.parse(JSON.stringify(data.state)));
  }
}

// A walker who knows the way: gives the input for the next step. Used by the tests (every level must
// be passable) and by the "show me" lever. bot: { index } - keep it between the calls.
export function voxelBot(trial, bot, out = {}) {
  const s = trial.state;
  const points = trial.level.waypoints;
  if (trial.respawned) {
    trial.respawned = false;
    bot.index = trial.level.checkpoints[s.checkpoint].waypoint;
  }
  if (bot.index === undefined) bot.index = 0;
  let target = points[Math.min(bot.index, points.length - 1)];
  if (
    s.onGround &&
    Math.abs(target.x - s.x) < 0.4 &&
    Math.abs(target.z - s.z) < 0.4 &&
    Math.abs(target.y - s.y) < 0.2 &&
    bot.index < points.length - 1
  ) {
    bot.index++;
    target = points[bot.index];
  }
  const dx = target.x - s.x;
  const dz = target.z - s.z;
  const distance = Math.hypot(dx, dz);
  out.yaw = distance > 0.05 ? Math.atan2(-dx, -dz) : s.yaw;
  out.pitch = 0;
  out.strafe = 0;
  out.sprint = target.sprint;
  out.forward = Math.min(1, distance * 2.2 + 0.08);
  out.jump = false;
  // a blinking platform: wait on the firm one before it until the block has just appeared
  if (target.blink && s.onGround) {
    const id = target.blink === 2 ? BLOCK.blinkB : BLOCK.blinkA;
    const under = trial.block(Math.floor(s.x), Math.floor(s.y - 0.5), Math.floor(s.z));
    const onBlink = under === BLOCK.blinkA || under === BLOCK.blinkB;
    if (!onBlink && trial.blinkLeft(id) < 1.5) {
      out.forward = 0;
      return out;
    }
  }
  if (s.onGround && distance > 0.5) {
    const fx = dx / distance;
    const fz = dz / distance;
    const ax = Math.floor(s.x + fx * 0.42);
    const az = Math.floor(s.z + fz * 0.42);
    const edge = !trial.solid(ax, Math.floor(s.y - 0.5), az);
    const wall = trial.solid(Math.floor(s.x + fx * 0.62), Math.floor(s.y + 0.2), Math.floor(s.z + fz * 0.62));
    if (edge || wall) {
      out.jump = !bot.held; // a fresh press every time
      out.forward = 1;
    }
  }
  // in the air: just fast enough to come down on the target, not beyond it
  if (!s.onGround) {
    const c = trial.config;
    const fall = s.vy * s.vy + 2 * c.gravity * (s.y - target.y);
    if (fall > 0) {
      const left = Math.max(0.05, (s.vy + Math.sqrt(fall)) / c.gravity);
      out.forward = Math.max(0, Math.min(1, distance / left / (out.sprint ? c.sprint : c.walk)));
    }
  }
  bot.held = out.jump;
  return out;
}

// Plays a level with the bot. Returns { finished, time, deaths, steps }.
export function voxelBotRun(def, config = {}, limit = 600) {
  const trial = new VoxelTrial(def, config);
  const bot = {};
  const input = {};
  const dt = trial.config.step;
  let steps = 0;
  while (!trial.state.finished && steps * dt < limit) {
    trial.setInput(voxelBot(trial, bot, input));
    trial.step(dt);
    steps++;
  }
  return { finished: trial.state.finished, time: trial.state.t, deaths: trial.state.deaths, steps };
}

// The list of the cube worlds and what the player has done in them: best times, crystals, rewards.
export class Trials {
  // def: data/trials.json; wallet: an object with `coins`.
  constructor(def, wallet) {
    this.config = { medals: { gold: 1.5, silver: 2.2, bronze: 3.5 }, crystalReward: 60, rewardFactor: 1, ...(def.config || {}) };
    this.defs = def.trials || [];
    this.byId = new Map(this.defs.map((t) => [t.id, t]));
    this.wallet = wallet;
    this._par = {};
    this.reset();
  }

  reset() {
    this.records = {}; // id -> { done, best (s), crystals: [bool, bool, bool] }
    this.earned = 0;
  }

  _record(id) {
    return this.records[id] || (this.records[id] = { done: false, best: 0, crystals: [false, false, false] });
  }

  // The time of the bot that knows the way: the measure for the medals (counted once, it is cheap).
  par(id) {
    if (this._par[id] === undefined) this._par[id] = voxelBotRun(this.byId.get(id)).time;
    return this._par[id];
  }

  // 'gold' | 'silver' | 'bronze' | '' for a time on a level.
  medal(id, time) {
    if (!(time > 0)) return '';
    const par = this.par(id);
    const m = this.config.medals;
    return time <= par * m.gold ? 'gold' : time <= par * m.silver ? 'silver' : time <= par * m.bronze ? 'bronze' : '';
  }

  _pay(coins) {
    this.earned += coins;
    if (this.wallet) this.wallet.coins += coins;
  }

  // A crystal picked up (it stays picked up even if the level is not finished). Returns the coins it brought.
  collect(id, index) {
    if (!this.byId.has(id)) return 0;
    const record = this._record(id);
    if (record.crystals[index]) return 0;
    record.crystals[index] = true;
    const coins = Math.round(this.config.crystalReward * this.config.rewardFactor);
    this._pay(coins);
    return coins;
  }

  // The level is finished in `time` seconds. Returns { first, reward, best (a new record), medal, time }.
  finish(id, time) {
    const def = this.byId.get(id);
    if (!def) return null;
    const record = this._record(id);
    const first = !record.done;
    const reward = first ? Math.round(def.reward * this.config.rewardFactor) : 0;
    if (reward) this._pay(reward);
    record.done = true;
    const best = !(record.best > 0) || time < record.best;
    if (best) record.best = time;
    return { first, reward, best, medal: this.medal(id, time), time };
  }

  list() {
    return this.defs.map((t) => {
      const record = this.records[t.id];
      const par = this.par(t.id);
      const m = this.config.medals;
      return {
        id: t.id,
        name: t.name,
        airfield: t.airfield,
        text: t.text,
        difficulty: t.difficulty,
        reward: Math.round(t.reward * this.config.rewardFactor),
        done: !!record?.done,
        best: record?.best || 0,
        medal: record?.done ? this.medal(t.id, record.best) : '',
        crystals: record ? record.crystals.filter(Boolean).length : 0,
        times: { gold: par * m.gold, silver: par * m.silver, bronze: par * m.bronze },
      };
    });
  }

  serialize() {
    return JSON.parse(JSON.stringify({ records: this.records, earned: this.earned }));
  }

  restore(data) {
    this.reset();
    if (!data) return;
    for (const [id, r] of Object.entries(data.records || {}))
      if (this.byId.has(id)) this.records[id] = { done: !!r.done, best: r.best || 0, crystals: [0, 1, 2].map((i) => !!r.crystals?.[i]) };
    this.earned = data.earned || 0;
  }
}
