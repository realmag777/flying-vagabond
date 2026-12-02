// The smoke of a damaged aircraft: puffs left behind in the air, which rise a little, grow and fade.
// Sprites drawn by a small shader; a puff stays where it was let out.

import * as THREE from 'three';
import { COMMON_GLSL, commonUniforms } from './common.js';

const LIFE = 4.5; // seconds a puff is seen
const EVERY = 0.04; // seconds between two puffs, at most
const APART = 1.5; // and metres between them, at most: a fast craft must not leave a string of separate balls

export function createSmokeTrail(max = 420) {
  const position = new Float32Array(max * 3);
  const info = new Float32Array(max * 2).fill(-1000); // born (s), density 0..1
  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage);
  const infoAttribute = new THREE.BufferAttribute(info, 2).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('aInfo', infoAttribute);
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uClock: { value: 0 }, uScale: { value: 700 }, uLife: { value: LIFE } }),
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uClock;
      uniform float uScale;
      uniform float uLife;
      attribute vec2 aInfo;
      varying float vLife;
      varying float vDense;
      varying vec3 vWorld;
      void main() {
        float age = uClock - aInfo.x;
        vLife = age / uLife;
        vDense = aInfo.y;
        vec3 p = position;
        p.y += age * 1.6;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        vec4 view = viewMatrix * world;
        gl_Position = projectionMatrix * view;
        // a puff that is not born yet (the clock went back) or is over is not drawn
        float alive = step(0.0, age) * step(vLife, 1.0);
        gl_PointSize = alive * (4.0 + 12.0 * vLife) * uScale / max(1.0, -view.z);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      varying float vLife;
      varying float vDense;
      varying vec3 vWorld;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float soft = 1.0 - smoothstep(0.2, 1.0, d);
        // thick smoke is black where it leaves the engine; thin smoke is grey from the start
        vec3 col = mix(mix(vec3(0.3), vec3(0.05), vDense), vec3(0.4), vLife) * (uAmbient * 1.2 + uSunColor * 0.4);
        gl_FragColor = vec4(applyFog(col, vWorld), soft * (0.1 + 0.26 * vDense) * (1.0 - vLife));
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  let next = 0;
  let last = -1000;
  const from = { x: 0, y: 0, z: 0 }; // where the last puff was let out
  return {
    group: points,
    // place: a point in the picture ({ x, y, z }) the smoke comes from, or null (no new smoke; what is
    // in the air fades away); clock: simulated seconds; density: 0..1 (thin grey .. thick black)
    update(place, clock, viewportHeight, density = 1) {
      if (clock < last) last = -1000; // a new start: the clock went back
      const moved = place ? Math.hypot(place.x - from.x, place.y - from.y, place.z - from.z) : 0;
      if (place && (clock - last >= EVERY || moved >= APART)) {
        // the gap since the last puff is filled, however slow the picture and however fast the craft
        const fresh = clock - last > 0.5;
        const count = fresh ? 1 : Math.max(1, Math.min(30, Math.ceil(Math.max((clock - last) / EVERY, moved / APART))));
        for (let i = 1; i <= count; i++) {
          const k = i / count;
          position[next * 3] = fresh ? place.x : from.x + (place.x - from.x) * k;
          position[next * 3 + 1] = fresh ? place.y : from.y + (place.y - from.y) * k;
          position[next * 3 + 2] = fresh ? place.z : from.z + (place.z - from.z) * k;
          info[next * 2] = fresh ? clock : last + (clock - last) * k;
          info[next * 2 + 1] = density;
          next = (next + 1) % max;
        }
        last = clock;
        from.x = place.x;
        from.y = place.y;
        from.z = place.z;
        positionAttribute.needsUpdate = true;
        infoAttribute.needsUpdate = true;
      }
      material.uniforms.uClock.value = clock;
      material.uniforms.uScale.value = viewportHeight * 0.9;
      points.visible = clock - last < LIFE;
    },
  };
}
