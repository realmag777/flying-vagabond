// A burning wreck: soft flames that leap and die, and a column of dark smoke leaning with the wind.
// Sprites drawn by a small shader; the clock is the caller's (the flight clock stops at a crash).

import * as THREE from 'three';
import { COMMON_GLSL, commonUniforms } from './common.js';

export function createWreckFire() {
  const FLAMES = 34;
  const SMOKE = 22;
  const total = FLAMES + SMOKE;
  const position = new Float32Array(total * 3);
  const info = new Float32Array(total * 4); // phase, size, kind (0 flame, 1 smoke), side drift
  let seed = 4711;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < total; i++) {
    const smoke = i >= FLAMES;
    position[i * 3] = (rnd() - 0.5) * (smoke ? 3 : 5);
    position[i * 3 + 1] = smoke ? 2 : 0.3 + rnd() * 0.8;
    position[i * 3 + 2] = (rnd() - 0.5) * (smoke ? 3 : 5);
    info[i * 4] = rnd();
    info[i * 4 + 1] = smoke ? 8 + rnd() * 8 : 1.6 + rnd() * 2.2;
    info[i * 4 + 2] = smoke ? 1 : 0;
    info[i * 4 + 3] = rnd() - 0.5;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uClock: { value: 0 }, uScale: { value: 700 } }),
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uClock;
      uniform float uScale;
      attribute vec4 aInfo;
      varying float vLife;
      varying float vSmoke;
      varying vec3 vWorld;
      void main() {
        vSmoke = aInfo.z;
        // a flame lives a second, a puff of smoke a dozen
        vLife = fract(aInfo.x + uClock * mix(1.1, 0.085, vSmoke));
        vec3 p = position;
        p.y += vLife * mix(3.4, 62.0, vSmoke);
        p.x += vLife * mix(aInfo.w * 1.2, 22.0 + aInfo.w * 9.0, vSmoke);
        p.z += vLife * mix(aInfo.w * -1.0, 9.0, vSmoke);
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        vec4 view = viewMatrix * world;
        gl_Position = projectionMatrix * view;
        float size = aInfo.y * mix(1.0 - 0.55 * vLife, 0.6 + 2.6 * vLife, vSmoke);
        gl_PointSize = size * uScale / max(1.0, -view.z);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      varying float vLife;
      varying float vSmoke;
      varying vec3 vWorld;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float soft = 1.0 - smoothstep(0.15, 1.0, d);
        if (vSmoke > 0.5) {
          // smoke: black at the fire, grey and thin higher up
          vec3 col = mix(vec3(0.05, 0.05, 0.055), vec3(0.34, 0.34, 0.36), vLife) * (uAmbient * 1.2 + uSunColor * 0.4);
          gl_FragColor = vec4(applyFog(col, vWorld), soft * 0.75 * sin(min(1.0, vLife * 6.0) * 1.5708) * (1.0 - vLife * vLife));
        } else {
          // a flame: white-yellow at its root, orange, then red as it dies (brighter than white: it glows)
          vec3 col = mix(vec3(2.4, 1.9, 0.7), vec3(1.9, 0.45, 0.06), smoothstep(0.0, 0.7, vLife));
          gl_FragColor = vec4(col, soft * (1.0 - vLife) * 0.85);
        }
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.visible = false;
  return {
    group: points,
    // place: { x, y, z } or null (no fire); clock: seconds that keep running; viewportHeight: pixels
    update(place, clock, viewportHeight) {
      points.visible = !!place;
      if (!place) return;
      points.position.set(place.x, place.y, place.z);
      material.uniforms.uClock.value = clock;
      material.uniforms.uScale.value = viewportHeight * 0.9;
    },
  };
}
