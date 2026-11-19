// Mission marker: a glowing circle on the ground or on the water with a column of light above it,
// so that the place is easy to find from the air and easy to stop in on the surface.

import * as THREE from 'three';
import { commonUniforms } from './common.js';

const COLORS = {
  pickup: new THREE.Color(1.0, 0.8, 0.22),
  delivery: new THREE.Color(0.3, 1.0, 0.5),
  busy: new THREE.Color(1.0, 1.0, 1.0),
};

function glowMaterial(beam) {
  return new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uColor: { value: new THREE.Color(1, 1, 1) }, uStrength: { value: 1 }, uProgress: { value: -1 } }),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    defines: beam ? { BEAM: 1 } : {},
    vertexShader: /* glsl */ `
      varying float vH;
      varying float vAround;
      void main() {
        vH = position.y;
        vAround = atan(position.z, position.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uProgress;
      uniform float uTime;
      varying float vH;
      varying float vAround;
      void main() {
        #ifdef BEAM
          // a column fading upwards, with slow bands travelling up
          float a = 0.34 * pow(1.0 - vH, 1.6) * (0.75 + 0.25 * sin(vH * 60.0 - uTime * 2.5));
        #else
          // a wall of light: bright at the foot, with a rim line and bands moving up
          float foot = pow(1.0 - vH, 2.2);
          float bands = 0.5 + 0.5 * sin(vH * 14.0 - uTime * 3.0);
          float a = 0.75 * foot + 0.18 * bands * (1.0 - vH) + 0.5 * step(vH, 0.06);
          // while loading, the part of the circle that is "done" is brighter
          if (uProgress >= 0.0) {
            float turn = fract(vAround / 6.2831853 + 0.25);
            a *= turn < uProgress ? 1.5 : 0.45;
          }
        #endif
        gl_FragColor = vec4(uColor * a * uStrength, 1.0);
      }`,
  });
}

// Returns { group, update(marker, camera, time) } where marker is null (hidden) or
// { x, y, z, radius, kind: 'pickup' | 'delivery', progress: -1 or 0..1 } in render space.
export function createMissionMarker() {
  const group = new THREE.Group();
  // unit shapes: radius 1, from y = 0 to y = 1
  const wall = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0);
  const ring = new THREE.Mesh(wall, glowMaterial(false));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 8, true).translate(0, 0.5, 0), glowMaterial(true));
  ring.renderOrder = 3;
  beam.renderOrder = 3;
  ring.frustumCulled = false;
  beam.frustumCulled = false;
  group.add(ring, beam);
  group.visible = false;
  const tmp = new THREE.Vector3();

  const update = (marker, camera) => {
    if (!marker) {
      group.visible = false;
      return;
    }
    group.visible = true;
    group.position.set(marker.x, marker.y, marker.z);
    const distance = tmp.set(marker.x, marker.y, marker.z).distanceTo(camera.position);
    const color = marker.progress >= 0 ? COLORS.busy : COLORS[marker.kind] || COLORS.pickup;
    const tint = marker.progress >= 0 ? COLORS[marker.kind] : color;
    ring.scale.set(marker.radius, 5 + distance * 0.004, marker.radius);
    ring.material.uniforms.uColor.value.copy(color).lerp(tint, 0.6);
    ring.material.uniforms.uProgress.value = marker.progress;
    // the column keeps a visible width however far away it is
    const width = Math.max(2.5, distance * 0.004);
    beam.scale.set(width, 700, width);
    beam.material.uniforms.uColor.value.copy(tint);
    // close to the circle the column would only be in the way
    beam.material.uniforms.uStrength.value = Math.min(1, Math.max(0, (distance - 120) / 400));
  };
  return { group, update };
}

// Gates of a ring course: the next one bright, the ones after it dim, each facing the line of flight.
// update(gates, camera) with gates = [{ x, y, z, radius, yaw }] (render space; the first is the next one).
export function createGateRings(count = 3) {
  const group = new THREE.Group();
  const geometry = new THREE.TorusGeometry(1, 0.045, 8, 48);
  const rings = [];
  for (let i = 0; i < count; i++) {
    const material = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xffd23c : 0x66d9ff,
      transparent: true,
      opacity: i === 0 ? 0.95 : 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(geometry, material);
    ring.frustumCulled = false;
    ring.renderOrder = 3;
    ring.visible = false;
    group.add(ring);
    rings.push(ring);
  }
  const tmp = new THREE.Vector3();
  const update = (gates, camera) => {
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const g = gates && gates[i];
      ring.visible = !!g;
      if (!g) continue;
      ring.position.set(g.x, g.y, g.z);
      ring.rotation.y = g.yaw;
      // the tube keeps a visible thickness from far away
      const distance = tmp.set(g.x, g.y, g.z).distanceTo(camera.position);
      const thick = Math.max(1, distance / 900);
      ring.scale.set(g.radius, g.radius, g.radius * thick);
    }
  };
  return { group, update };
}

// A fire on the ground: flickering flames and a column of smoke. update(place, time) with
// place = null or { x, y, z, strength 0..1 }.
export function createFire() {
  const group = new THREE.Group();
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: 0xff7a1a,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const smokeMaterial = new THREE.MeshBasicMaterial({ color: 0x2b2b2e, transparent: true, opacity: 0.4, depthWrite: false });
  const flames = [];
  for (let i = 0; i < 7; i++) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(5, 16, 7), flameMaterial);
    const a = (i / 7) * Math.PI * 2;
    flame.userData = { x: Math.cos(a) * (i ? 14 : 0), z: Math.sin(a) * (i ? 14 : 0), phase: i * 1.7 };
    group.add(flame);
    flames.push(flame);
  }
  const puffs = [];
  for (let i = 0; i < 9; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), smokeMaterial);
    puff.userData = { offset: i / 9 };
    group.add(puff);
    puffs.push(puff);
  }
  group.visible = false;
  const update = (place, time) => {
    group.visible = !!place;
    if (!place) return;
    group.position.set(place.x, place.y, place.z);
    const k = 0.35 + 0.65 * place.strength;
    for (const flame of flames) {
      const flicker = 0.75 + 0.25 * Math.sin(time * 9 + flame.userData.phase) + 0.12 * Math.sin(time * 23 + flame.userData.phase * 2);
      flame.scale.set(k, k * flicker, k);
      flame.position.set(flame.userData.x, 8 * k * flicker, flame.userData.z);
    }
    for (const puff of puffs) {
      // each puff rises, grows and drifts with the wind, then starts again
      const t = (time * 0.07 + puff.userData.offset) % 1;
      const size = (8 + 34 * t) * k;
      puff.scale.set(size, size, size);
      puff.position.set(t * 90, 14 + t * 260, t * 40);
    }
  };
  return { group, update };
}

// A load on its way down (a parcel or a blob of water) and the ring it leaves where it lands.
export function createDropEffect() {
  const group = new THREE.Group();
  const load = new THREE.Mesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  const splash = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.08, 6, 32).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  load.visible = false;
  splash.visible = false;
  group.add(load, splash);
  let run = null;
  return {
    group,
    // from, to: THREE.Vector3 in render space; seconds: time of the fall; water: a blob instead of a parcel
    start(from, to, seconds, water, time) {
      run = { from: from.clone(), to: to.clone(), seconds: Math.max(0.2, seconds), t0: time };
      load.material.color.set(water ? 0x9fd8ff : 0xd9a441);
      load.scale.setScalar(water ? 2.6 : 1.1);
    },
    update(time) {
      if (!run) return;
      const t = (time - run.t0) / run.seconds;
      if (t < 0 || t > 1 + 1.2 / run.seconds) {
        load.visible = false;
        splash.visible = false;
        if (t < 0 || t > 1 + 1.2 / run.seconds) run = null;
        return;
      }
      if (t <= 1) {
        load.visible = true;
        splash.visible = false;
        // forward at a steady pace, down faster and faster
        load.position.lerpVectors(run.from, run.to, t);
        load.position.y = run.from.y + (run.to.y - run.from.y) * t * t;
      } else {
        load.visible = false;
        splash.visible = true;
        const s = (t - 1) * run.seconds;
        splash.position.copy(run.to);
        splash.position.y += 0.6;
        splash.scale.setScalar(4 + s * 45);
        splash.material.opacity = Math.max(0, 0.8 - s * 0.7);
      }
    },
  };
}
