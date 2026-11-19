// Pirate aircraft and gunfire on the screen. The fight itself is decided by the rules in
// packages/game-core/src/combat.js; this file only draws what they say.

import * as THREE from 'three';
import { createShapeModel } from './aircraft-shapes.js';

const MAX_TRACERS = 48;
const TRACER_SECONDS = 0.09;

// baseJson: an aircraft file with a `visual` section to borrow the shape from (the racer).
export function createPirates(baseJson, max = 6) {
  const group = new THREE.Group();
  // the same airframe in black and red, wheels up
  const json = structuredClone(baseJson);
  json.visual.body = [0.13, 0.13, 0.15];
  json.visual.accent = [0.8, 0.1, 0.08];
  json.gear = [];
  const models = [];
  for (let i = 0; i < max; i++) {
    const model = createShapeModel(json);
    model.root.visible = false;
    model.root.rotation.order = 'YXZ';
    group.add(model.root);
    models.push({ model, heading: 0, bank: 0 });
  }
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
  group.add(lines);
  const tracers = []; // { from: [x, y, z], to: [x, y, z], t0 }

  return {
    group,
    // A line of fire from one point to another (render space), shown for an instant.
    tracer(from, to, time) {
      if (tracers.length >= MAX_TRACERS) tracers.shift();
      tracers.push({ from: [from.x, from.y, from.z], to: [to.x, to.y, to.z], t0: time });
    },
    // pirates: the list of the combat rules; time, dt: simulated seconds
    update(pirates, time, dt) {
      pose.time = time;
      for (let i = 0; i < models.length; i++) {
        const slot = models[i];
        const p = pirates[i];
        slot.model.root.visible = !!p;
        if (!p) continue;
        // the bank follows the turn
        let turn = p.heading - slot.heading;
        while (turn > Math.PI) turn -= 2 * Math.PI;
        while (turn < -Math.PI) turn += 2 * Math.PI;
        slot.heading = p.heading;
        const wantBank = p.down >= 0 ? slot.bank + 2.4 * dt : Math.max(-1, Math.min(1, dt > 0 ? (turn / dt) * 1.6 : 0));
        slot.bank += (wantBank - slot.bank) * Math.min(1, dt * 4);
        slot.model.root.position.set(p.east, p.altitude, -p.north);
        slot.model.root.rotation.set(p.down >= 0 ? -0.5 : 0, -p.heading, -slot.bank);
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
