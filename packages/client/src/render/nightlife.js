// Things of the night sky that the world gives the explorer: fireworks over a town and the
// northern lights. Pure picture: nothing here changes the game.

import * as THREE from 'three';

function random(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

const COLORS = [
  [1, 0.85, 0.35],
  [1, 0.4, 0.4],
  [0.5, 0.9, 1],
  [0.7, 1, 0.5],
  [0.9, 0.6, 1],
  [1, 1, 1],
];

// Fireworks: rockets go up from a place and burst into sparks. update(dt, on, place) - place is
// { north, east, altitude } of the ground they are fired from. Returns the number of bursts of this
// call (for the sound).
export function createFireworks(shells = 6, sparksPerShell = 70) {
  const count = shells * (sparksPerShell + 1);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 3,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  points.frustumCulled = false;
  points.visible = false;
  const rnd = random(4711);
  const state = [];
  for (let i = 0; i < shells; i++) state.push({ phase: 'wait', t: rnd() * 3, x: 0, y: 0, z: 0, vy: 0, color: COLORS[0], sparks: [] });
  const hide = (index) => positions.set([0, -99999, 0], index * 3);
  for (let i = 0; i < count; i++) hide(i);
  return {
    points,
    update(dt, on, place) {
      points.visible = on || state.some((s) => s.phase !== 'wait');
      if (!points.visible) return 0;
      let bursts = 0;
      for (let i = 0; i < shells; i++) {
        const s = state[i];
        const base = i * (sparksPerShell + 1);
        s.t -= dt;
        if (s.phase === 'wait') {
          if (s.t <= 0 && on) {
            // a rocket leaves the ground
            s.phase = 'rise';
            s.x = place.east + (rnd() - 0.5) * 260;
            s.z = -(place.north + (rnd() - 0.5) * 260);
            s.y = place.altitude + 4;
            s.vy = 70 + rnd() * 35;
            s.t = 1.7 + rnd() * 0.6;
            s.color = COLORS[Math.floor(rnd() * COLORS.length)];
          }
        } else if (s.phase === 'rise') {
          s.y += s.vy * dt;
          s.vy -= 22 * dt;
          positions.set([s.x, s.y, s.z], base * 3);
          colors.set([1, 0.8, 0.5], base * 3);
          if (s.t <= 0) {
            // it bursts: sparks in every direction
            s.phase = 'burst';
            s.t = 2.6;
            hide(base);
            s.sparks.length = 0;
            const power = 26 + rnd() * 20;
            for (let k = 0; k < sparksPerShell; k++) {
              const u = rnd() * 2 - 1;
              const a = rnd() * Math.PI * 2;
              const r = Math.sqrt(1 - u * u);
              const v = power * (0.75 + rnd() * 0.25);
              s.sparks.push({ x: s.x, y: s.y, z: s.z, vx: Math.cos(a) * r * v, vy: u * v, vz: Math.sin(a) * r * v });
            }
            bursts++;
          }
        } else {
          const fade = Math.max(0, s.t / 2.6);
          for (let k = 0; k < s.sparks.length; k++) {
            const p = s.sparks[k];
            p.vy -= 12 * dt;
            p.vx *= 1 - 0.9 * dt;
            p.vy *= 1 - 0.9 * dt;
            p.vz *= 1 - 0.9 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            const index = base + 1 + k;
            positions.set([p.x, p.y, p.z], index * 3);
            colors.set([s.color[0] * fade, s.color[1] * fade, s.color[2] * fade], index * 3);
          }
          if (s.t <= 0) {
            for (let k = 0; k <= sparksPerShell; k++) hide(base + k);
            s.phase = 'wait';
            s.t = 0.4 + rnd() * 3.2;
          }
        }
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
      return bursts;
    },
  };
}

// The northern lights: wavy curtains of green and violet high in the sky, to the north of the
// place they are given. update(t, strength, north, east).
export function createAurora() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uStrength: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        // the curtain waves along its length
        p.z += sin(p.x * 0.0011 + uTime * 0.25) * 900.0 + sin(p.x * 0.0031 - uTime * 0.4) * 300.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        // rays: bright streaks that drift along the curtain
        float rays = 0.55 + 0.45 * sin(vUv.x * 190.0 + uTime * 0.6 + sin(vUv.x * 37.0) * 4.0);
        rays *= 0.6 + 0.4 * sin(vUv.x * 23.0 - uTime * 0.3);
        // bright at the lower edge, fading upwards; soft ends
        float body = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.6);
        float ends = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        vec3 col = mix(vec3(0.2, 1.0, 0.55), vec3(0.6, 0.3, 1.0), smoothstep(0.25, 0.95, vUv.y));
        gl_FragColor = vec4(col, rays * body * ends * uStrength * 0.6);
      }`,
  });
  const group = new THREE.Group();
  for (const [z, y, length] of [
    [0, 5200, 26000],
    [2600, 6000, 20000],
  ]) {
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(length, 2600, 96, 1), material);
    curtain.position.set(0, y, -z);
    group.add(curtain);
  }
  group.visible = false;
  group.traverse((o) => (o.frustumCulled = false));
  return {
    group,
    update(t, strength, north, east) {
      group.visible = strength > 0.01;
      if (!group.visible) return;
      material.uniforms.uTime.value = t;
      material.uniforms.uStrength.value = strength;
      group.position.set(east, 0, -(north + 9000));
    },
  };
}
