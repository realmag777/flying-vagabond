// A stream and its waterfalls as they are seen: a ribbon of running water along the traced path
// (white and streaked where it falls, blue-green where it flows) and clouds of spray at the foot of
// every fall. The path comes from world/waterfall-gen.js.

import * as THREE from 'three';
import { COMMON_GLSL, commonUniforms } from './common.js';
import { fallsOf } from '../world/waterfall-gen.js';

// stream: output of traceWaterfall; island: definition from the world file; width: metres.
// Returns { group, falls: [{ position: Vector3 (the foot), height }] }.
export function createWaterfall(stream, island, width = 14) {
  const base = island.altitude || 0;
  const pts = stream.points;
  const n = pts.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const fall = new Float32Array(n * 2);
  // how much each point is "falling", smoothed along the stream so that the look changes gradually
  const falling = pts.map((p) => (p.falling ? 1 : 0));
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < n - 1; i++) falling[i] = (falling[i - 1] + falling[i] * 2 + falling[i + 1]) / 4;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let dn = b.north - a.north;
    let de = b.east - a.east;
    const len = Math.hypot(dn, de) || 1;
    dn /= len;
    de /= len;
    const f = falling[i];
    // falling water stands off the wall; flowing water lies on the ground
    const off = 1.2 + 4.5 * f;
    const lift = 0.7 + 1.5 * f;
    const half = (width / 2) * (0.55 + 0.45 * f) * (i < 3 ? 0.4 + 0.2 * i : 1);
    const north = island.north + pts[i].north + dn * off;
    const east = island.east + pts[i].east + de * off;
    const y = base + pts[i].height + lift;
    for (let side = 0; side < 2; side++) {
      const s = side ? 1 : -1;
      const k = (i * 2 + side) * 3;
      // the ribbon is as wide across the flow
      positions[k] = east + -dn * half * s;
      positions[k + 1] = y;
      positions[k + 2] = -(north + de * half * s);
      uvs[(i * 2 + side) * 2] = s;
      uvs[(i * 2 + side) * 2 + 1] = pts[i].along;
      fall[i * 2 + side] = f;
    }
  }
  const index = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aFall', new THREE.BufferAttribute(fall, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const water = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: commonUniforms(),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float aFall;
        varying vec2 vUv;
        varying float vFall;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vFall = aFall;
          vWorld = position;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${COMMON_GLSL}
        varying vec2 vUv;
        varying float vFall;
        varying vec3 vWorld;
        void main() {
          float across = vUv.x;
          // streaks that run down: fast in a fall, slow in a stream
          float run = vUv.y - uTime * mix(3.5, 22.0, vFall);
          float streak = valueNoise(vec2(across * 4.0 + 7.0, run * 0.07)) * 0.6 + valueNoise(vec2(across * 11.0, run * 0.21)) * 0.4;
          float foam = smoothstep(mix(0.62, 0.3, vFall), 0.85, streak + 0.25 * vFall);
          vec3 deep = vec3(0.16, 0.42, 0.5);
          vec3 white = vec3(0.93, 0.97, 1.0);
          vec3 col = mix(deep, white, foam);
          // light: the sun and the sky, as for everything else (no surface normal: water scatters)
          col *= uAmbient * 0.9 + uSunColor * 0.62;
          // the ribbon thins out towards its edges, raggedly
          float edge = 1.0 - smoothstep(0.55 + 0.3 * valueNoise(vec2(run * 0.11, across * 3.0)), 1.0, abs(across));
          float alpha = edge * mix(0.72, 0.5 + 0.5 * foam, vFall);
          gl_FragColor = vec4(applyFog(col, vWorld), alpha);
        }`,
    }),
  );
  water.renderOrder = 2;
  const group = new THREE.Group();
  group.add(water);

  // spray at the foot of every fall: soft puffs that swell, drift and fade, each on its own clock
  const falls = fallsOf(stream).map((f) => {
    const p = pts[f.to];
    // is there level ground under the fall for a pool? the stream runs on for twenty metres and loses
    // little height there (a fall that ends on a ledge, at a rim or in another fall has none)
    const after = pts[f.to + 4];
    const level = !!after && p.height - after.height < 3 && !pts.slice(f.to + 1, f.to + 5).some((q) => q.falling);
    return { position: new THREE.Vector3(island.east + p.east, base + p.height, -(island.north + p.north)), height: f.height, level };
  });
  if (falls.length) {
    const PUFFS = 14;
    const puff = new Float32Array(falls.length * PUFFS * 3);
    const info = new Float32Array(falls.length * PUFFS * 3); // phase, size, drift
    let seed = 99;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    falls.forEach((f, k) => {
      const size = Math.min(1, f.height / 180);
      for (let i = 0; i < PUFFS; i++) {
        const o = (k * PUFFS + i) * 3;
        puff[o] = f.position.x + (rnd() - 0.5) * width * 1.6;
        puff[o + 1] = f.position.y + 2 + rnd() * 6;
        puff[o + 2] = f.position.z + (rnd() - 0.5) * width * 1.6;
        info[o] = rnd();
        info[o + 1] = (16 + rnd() * 26) * (0.5 + 0.5 * size);
        info[o + 2] = rnd() - 0.5;
      }
    });
    const mistGeometry = new THREE.BufferGeometry();
    mistGeometry.setAttribute('position', new THREE.BufferAttribute(puff, 3));
    mistGeometry.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    mistGeometry.computeBoundingSphere();
    const mist = new THREE.Points(
      mistGeometry,
      new THREE.ShaderMaterial({
        uniforms: commonUniforms({ uScale: { value: 600 } }),
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uScale;
          attribute vec3 aInfo;
          varying float vLife;
          varying vec3 vWorld;
          void main() {
            vLife = fract(aInfo.x + uTime * 0.11);
            vec3 p = position + vec3(aInfo.z * 14.0 * vLife, 22.0 * vLife, aInfo.z * -9.0 * vLife);
            vWorld = p;
            vec4 view = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * view;
            gl_PointSize = aInfo.y * (0.5 + 1.2 * vLife) * uScale / max(1.0, -view.z);
          }`,
        fragmentShader: /* glsl */ `
          ${COMMON_GLSL}
          varying float vLife;
          varying vec3 vWorld;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float soft = (1.0 - smoothstep(0.2, 1.0, d)) * sin(vLife * 3.1416) * 0.42;
            vec3 col = min(vec3(0.95, 0.97, 1.0) * (uAmbient * 0.95 + uSunColor * 0.3), vec3(0.92));
            gl_FragColor = vec4(applyFog(col, vWorld), soft);
          }`,
      }),
    );
    mist.renderOrder = 3;
    mist.frustumCulled = false;
    group.add(mist);
    group.userData.setViewport = (height) => (mist.material.uniforms.uScale.value = height * 0.9);

    // a pool under every fall of some height: a round sheet of water with rings running out from where
    // the fall hits it. Only a picture - the land under it is not dug out, so on sloping ground its
    // uphill side goes into the hill and its edge is soft
    const poolMaterial = new THREE.ShaderMaterial({
      uniforms: commonUniforms(),
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec2 vDisc;
        void main() {
          vDisc = position.xy;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        ${COMMON_GLSL}
        varying vec3 vWorld;
        varying vec2 vDisc;
        void main() {
          float r = length(vDisc);
          float rings = 0.5 + 0.5 * sin(r * 26.0 - uTime * 3.2);
          float foam = (1.0 - smoothstep(0.0, 0.3, r)) * (0.6 + 0.4 * valueNoise(vWorld.xz * 0.9 + uTime * 0.8));
          vec3 water = mix(vec3(0.1, 0.42, 0.46), vec3(0.24, 0.62, 0.62), rings * 0.5);
          vec3 col = mix(water, vec3(0.93, 0.97, 1.0), foam) * (uAmbient * 0.9 + uSunColor * 0.5);
          float alpha = (1.0 - smoothstep(0.72, 1.0, r)) * 0.82;
          gl_FragColor = vec4(applyFog(col, vWorld), alpha);
        }`,
    });
    const disc = new THREE.CircleGeometry(1, 32);
    for (const f of falls) {
      if (f.height < 12 || !f.level) continue;
      const pool = new THREE.Mesh(disc, poolMaterial);
      const radius = Math.min(20, width * (1.1 + Math.min(1, f.height / 120)));
      pool.scale.setScalar(radius);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(f.position.x, f.position.y + 0.35, f.position.z);
      pool.renderOrder = 2;
      group.add(pool);
      f.pool = radius;
    }
  }
  const centre = new THREE.Vector3(island.east + pts[0].east, base + pts[0].height, -(island.north + pts[0].north));
  return { group, falls, centre };
}
