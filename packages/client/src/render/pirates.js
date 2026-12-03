// Pirate craft and gunfire on the screen. The fight itself is decided by the rules in
// packages/game-core/src/combat.js; this file only draws what they say.

import * as THREE from 'three';
import { createShapeModel } from './aircraft-shapes.js';

const MAX_TRACERS = 48;
const TRACER_SECONDS = 0.09;
const MAX_SHOTS = 96;
const SHOT_LENGTH = 0.1; // a bullet is drawn as the path of this many seconds

// baseJson: an aircraft file with a `visual` section to borrow the shape from (the racer).
// others: { boat, rocket } - the same for the pirates of the sea and of the Moon (may be left out).
export function createPirates(baseJson, others = {}, max = 6) {
  const group = new THREE.Group();
  // the same hulls in black and red, wheels up
  const black = (source) => {
    const json = structuredClone(source);
    json.visual.body = [0.13, 0.13, 0.15];
    json.visual.accent = [0.8, 0.1, 0.08];
    json.gear = [];
    return json;
  };
  const pool = (source, count) => {
    const list = [];
    if (!source) return list;
    const json = black(source);
    for (let i = 0; i < count; i++) {
      const model = createShapeModel(json);
      if (!model) break;
      model.root.visible = false;
      model.root.rotation.order = 'YXZ';
      group.add(model.root);
      list.push({ model, heading: 0, bank: 0 });
    }
    return list;
  };
  const pools = { air: pool(baseJson, max), sea: pool(others.boat, 4), moon: pool(others.rocket, 4) };
  if (!pools.sea.length) pools.sea = pools.air;
  if (!pools.moon.length) pools.moon = pools.air;
  const used = { air: 0, sea: 0, moon: 0 };
  const pose = {
    controls: { aileron: 0, elevator: 0, rudder: 0, flapsDeg: 0, throttle: 1 },
    rpm: 2600,
    gearCompression: [],
    groundSpeed: 0,
    time: 0,
  };

  // tracers: short bright lines that live for a moment
  const positions = new Float32Array(MAX_TRACERS * 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  lines.frustumCulled = false;
  lines.renderOrder = 5; // after the sea and the sky, which are drawn late and would paint over it
  group.add(lines);
  const tracers = []; // { from: [x, y, z], to: [x, y, z], t0 }

  // the pirates' bullets: red-orange streaks that really fly, so that they can be seen coming
  const shotPositions = new Float32Array(MAX_SHOTS * 6);
  const shotGeometry = new THREE.BufferGeometry();
  shotGeometry.setAttribute('position', new THREE.BufferAttribute(shotPositions, 3).setUsage(THREE.DynamicDrawUsage));
  const shotLines = new THREE.LineSegments(
    shotGeometry,
    new THREE.LineBasicMaterial({ color: 0xff5a30, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  shotLines.frustumCulled = false;
  shotLines.renderOrder = 5;
  group.add(shotLines);
  // and a bright dot at the head of each: a bullet that flies straight at the eye is a streak of no length
  const headPositions = new Float32Array(MAX_SHOTS * 3);
  const headGeometry = new THREE.BufferGeometry();
  headGeometry.setAttribute('position', new THREE.BufferAttribute(headPositions, 3).setUsage(THREE.DynamicDrawUsage));
  const heads = new THREE.Points(
    headGeometry,
    new THREE.PointsMaterial({
      color: 0xffb060,
      size: 5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  heads.frustumCulled = false;
  heads.renderOrder = 5;
  group.add(heads);

  return {
    group,
    // A line of fire from one point to another (render space), shown for an instant.
    tracer(from, to, time) {
      if (tracers.length >= MAX_TRACERS) tracers.shift();
      tracers.push({ from: [from.x, from.y, from.z], to: [to.x, to.y, to.z], t0: time });
    },
    // pirates, shots: the lists of the combat rules; time, dt: simulated seconds;
    // seaHeight(north, east, time): the height of the waves, for the boats
    update(pirates, time, dt, shots = [], seaHeight = null) {
      const count = Math.min(MAX_SHOTS, shots.length);
      for (let i = 0; i < count; i++) {
        const b = shots[i];
        const o = i * 6;
        shotPositions[o] = b.east;
        shotPositions[o + 1] = b.altitude;
        shotPositions[o + 2] = -b.north;
        shotPositions[o + 3] = b.east - b.ve * SHOT_LENGTH;
        shotPositions[o + 4] = b.altitude - b.vu * SHOT_LENGTH;
        shotPositions[o + 5] = -(b.north - b.vn * SHOT_LENGTH);
        headPositions[i * 3] = b.east;
        headPositions[i * 3 + 1] = b.altitude;
        headPositions[i * 3 + 2] = -b.north;
      }
      headGeometry.setDrawRange(0, count);
      headGeometry.attributes.position.needsUpdate = true;
      heads.visible = count > 0;
      shotGeometry.setDrawRange(0, count * 2);
      shotGeometry.attributes.position.needsUpdate = true;
      shotLines.visible = count > 0;
      pose.time = time;
      used.air = 0;
      used.sea = 0;
      used.moon = 0;
      for (const kind of ['air', 'sea', 'moon']) for (const slot of pools[kind]) slot.model.root.visible = false;
      for (let i = 0; i < pirates.length; i++) {
        const p = pirates[i];
        const kind = pools[p.kind] ? p.kind : 'air';
        // (when a kind has no shape of its own it shares the aircraft, and the counter with them)
        const counter = pools[kind] === pools.air ? 'air' : kind;
        const slot = pools[kind][used[counter]++];
        if (!slot) continue;
        slot.model.root.visible = true;
        const sea = p.kind === 'sea';
        // the bank follows the turn (a boat leans only a little)
        let turn = p.heading - slot.heading;
        while (turn > Math.PI) turn -= 2 * Math.PI;
        while (turn < -Math.PI) turn += 2 * Math.PI;
        slot.heading = p.heading;
        const lean = Math.max(-1, Math.min(1, dt > 0 ? (turn / dt) * 1.6 : 0)) * (sea ? 0.2 : 1);
        const wantBank = p.down >= 0 ? slot.bank + (sea ? 0.5 : 2.4) * dt : lean;
        slot.bank += (wantBank - slot.bank) * Math.min(1, dt * 4);
        const height = sea && seaHeight ? seaHeight(p.north, p.east, time) + p.altitude : p.altitude;
        slot.model.root.position.set(p.east, height, -p.north);
        slot.model.root.rotation.set(p.down >= 0 ? (sea ? 0.3 : -0.5) : 0, -p.heading, -slot.bank);
        pose.groundSpeed = p.speed;
        slot.model.update(pose, dt);
      }
      // tracers
      let n = 0;
      for (let i = tracers.length - 1; i >= 0; i--) {
        if (time - tracers[i].t0 > TRACER_SECONDS || time < tracers[i].t0) tracers.splice(i, 1);
      }
      for (const t of tracers) {
        positions.set(t.from, n * 6);
        positions.set(t.to, n * 6 + 3);
        n++;
      }
      geometry.setDrawRange(0, n * 2);
      geometry.attributes.position.needsUpdate = true;
      lines.visible = n > 0;
    },
  };
}
