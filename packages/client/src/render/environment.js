// Sky dome, ocean and clouds. All three are mathematical models: no textures are downloaded,
// the only texture is a small noise tile generated at start-up.

import * as THREE from 'three';
import { COMMON_GLSL, commonUniforms, textures } from './common.js';
import { WAVES_GLSL } from '../world/waves.js';

// ---------- sky ----------
export function createSky() {
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms(),
    depthTest: false,
    depthWrite: false,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        // rotate with the camera but never translate: the sky is infinitely far away
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = skyColor(d);
        float sun = dot(d, uSunDir);
        // the disc of the sun by day; by night a bigger, pale one: the moon
        col += mix(uSunColor * smoothstep(0.99965, 0.9998, sun) * 1.4, vec3(0.93, 0.95, 1.0) * smoothstep(0.9992, 0.99945, sun), uNight);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

// ---------- ocean ----------
// A polar grid that follows the camera: dense near the eye, sparse towards the horizon.
function oceanGeometry(rings = 72, segments = 96, innerRadius = 4, outerRadius = 70000) {
  const positions = [0, 0, 0];
  const indices = [];
  const ratio = Math.pow(outerRadius / innerRadius, 1 / (rings - 1));
  let r = innerRadius;
  for (let i = 0; i < rings; i++) {
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      positions.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
    r *= ratio;
  }
  for (let s = 0; s < segments; s++) indices.push(0, 1 + ((s + 1) % segments), 1 + s);
  for (let i = 0; i < rings - 1; i++) {
    for (let s = 0; s < segments; s++) {
      const a = 1 + i * segments + s;
      const b = 1 + i * segments + ((s + 1) % segments);
      const c = a + segments;
      const d = b + segments;
      indices.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  return g;
}

export function createOcean(shoreMap) {
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms({
      uShoreTex: { value: shoreMap.texture },
      uShoreCenter: { value: new THREE.Vector2(shoreMap.centerEast, shoreMap.centerNorth) },
      uShoreSize: { value: shoreMap.size },
      uCenter: { value: new THREE.Vector2() },
      uShoreLook: textures.uShoreLook,
    }),
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uCenter;
      varying vec3 vWorld;
      ${WAVES_GLSL}
      void main() {
        vec2 xz = position.xz + uCenter;
        float dist = length(position.xz);
        float fade = 1.0 - smoothstep(600.0, 2600.0, dist);
        vec3 w = seaWaves(vec2(xz.x, -xz.y), uTime, fade);
        vWorld = vec3(xz.x, w.z, xz.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      ${WAVES_GLSL}
      uniform sampler2D uShoreTex;
      uniform vec2 uShoreCenter;
      uniform float uShoreSize;
      uniform float uShoreLook; // lever: 0 - the old opaque sea, 1 - clear shallows and surf
      varying vec3 vWorld;
      void main() {
        vec2 en = vec2(vWorld.x, -vWorld.z);
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        vec3 v = toEye / dist;
        // wave normal from the analytic gradient; small ripples from noise, both fading with distance
        float fade = 1.0 - smoothstep(500.0, 5000.0, dist);
        vec3 w = seaWaves(en, uTime, fade);
        vec2 ripple = vec2(valueNoise(en * 0.35 + uTime * 0.6), valueNoise(en * 0.35 + 31.0 - uTime * 0.5)) - 0.5;
        ripple += (vec2(valueNoise(en * 1.3 - uTime * 0.9), valueNoise(en * 1.3 + 17.0 + uTime * 0.8)) - 0.5) * 0.6;
        float rippleFade = 1.0 - smoothstep(60.0, 1500.0, dist);
        vec2 grad = w.xy + ripple * 0.22 * rippleFade + ripple * 0.05;
        vec3 n = normalize(vec3(-grad.x, 1.0, grad.y));

        // how shallow the sea is here, from the coarse map of all shores
        vec2 suv = (en - uShoreCenter) / uShoreSize + 0.5;
        float shallow = 0.0;
        if (suv.x > 0.0 && suv.y > 0.0 && suv.x < 1.0 && suv.y < 1.0) shallow = texture2D(uShoreTex, suv).r;
        // metres of water here (the map knows the first 14 m; deeper is "deep")
        float depth = (1.0 - shallow) * 14.0;
        // the colour of the water itself: navy in the deep, teal over the slope, bright turquoise over the sand
        vec3 body = mix(vec3(0.02, 0.13, 0.24), vec3(0.04, 0.36, 0.48), smoothstep(0.0, 0.55, shallow));
        float turquoise = smoothstep(0.22, 0.88, shallow) * uShoreLook; // from about 11 m of water up to the beach
        body = mix(body, vec3(0.16, 0.72, 0.68), turquoise);
        // light dancing on the bottom of the shallows
        float dance = valueNoise(en * 0.22 + vec2(uTime * 0.5, uTime * 0.31)) * valueNoise(en * 0.31 - vec2(uTime * 0.4, 0.0));
        body *= 1.0 + 0.7 * dance * smoothstep(0.6, 0.95, shallow) * uShoreLook;

        float cosT = max(dot(n, v), 0.0);
        float fresnel = 0.03 + 0.97 * pow(1.0 - cosT, 5.0);
        // over bright sand the colour of the water wins over the mirror of the sky
        fresnel *= 1.0 - 0.45 * turquoise;
        vec3 r = reflect(-v, n);
        r.y = abs(r.y) + 0.02;
        vec3 reflection = skyColor(normalize(r));
        // at night the water keeps only a trace of its own colour
        vec3 col = mix(body * (0.55 + 0.45 * max(uSunDir.y, 0.0)) * mix(1.0, 0.1, uNight), reflection, fresnel);
        // sun glitter
        float glint = pow(max(dot(normalize(r), uSunDir), 0.0), 260.0);
        col += uSunColor * glint * 1.6 * (0.3 + 0.7 * rippleFade);
        // near the shore the water is clear: the sand and the rocks of the bottom show through it
        float alpha = mix(1.0, mix(0.34, 1.0, smoothstep(0.2, 4.2, depth)), uShoreLook);
        alpha = max(alpha, fresnel * 0.9); // at a flat angle water is a mirror, however shallow
        // surf: lines of foam that run to the shore, and lace at the very edge (also at the foot of a cliff)
        float near = step(0.004, shallow) * uShoreLook;
        // waves break where the bottom comes up from the deep, not on a flat bank that is knee-deep all over
        float surf = smoothstep(0.8, 1.4, depth) * (1.0 - smoothstep(1.8, 3.6, depth)) * near;
        float line = sin(depth * 2.4 + uTime * 1.2 + valueNoise(en * 0.045) * 7.0);
        float foam = smoothstep(0.6, 0.97, line) * surf * (0.35 + 0.65 * valueNoise(en * 0.8 + uTime * 0.25));
        foam += (1.0 - smoothstep(0.0, 0.32, depth)) * near * (0.15 + 0.5 * valueNoise(en * 1.6 - uTime * 0.45));
        foam = clamp(foam, 0.0, 1.0) * (1.0 - smoothstep(1500.0, 5000.0, dist) * 0.6) * mix(1.0, 0.3, uNight);
        col = mix(col, vec3(0.94, 0.97, 1.0) * (uAmbient * 0.9 + uSunColor * 0.6), foam);
        alpha = max(alpha, foam);
        if (uUnderwater > 0.5) {
          col = mix(vec3(0.5, 0.86, 0.92), vec3(0.14, 0.5, 0.62), fresnel) * (0.8 + 0.4 * rippleFade);
          alpha = 1.0;
        }
        gl_FragColor = vec4(applyFog(col, vWorld), alpha);
      }`,
  });
  material.side = THREE.DoubleSide;
  material.transparent = true; // clear near the shore; drawn after the land, before spray and smoke
  const mesh = new THREE.Mesh(oceanGeometry(), material);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.userData.follow = (camera) => {
    // snap to a coarse grid so the mesh does not shimmer while flying
    material.uniforms.uCenter.value.set(Math.round(camera.position.x / 2) * 2, Math.round(camera.position.z / 2) * 2);
  };
  return mesh;
}

// ---------- clouds ----------
// Tileable fractal noise, generated once. Two independent channels.
function noiseTexture(sizePx = 256) {
  const data = new Uint8Array(sizePx * sizePx * 4);
  const hash = (x, y, p, seed) => {
    x = ((x % p) + p) % p;
    y = ((y % p) + p) % p;
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, y, p, seed) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, p, seed);
    const b = hash(ix + 1, iy, p, seed);
    const c = hash(ix, iy + 1, p, seed);
    const d = hash(ix + 1, iy + 1, p, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (u, v, basePeriod, seed) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let period = basePeriod;
    for (let o = 0; o < 5; o++) {
      sum += amp * noise(u * period, v * period, period, seed + o * 17);
      norm += amp;
      amp *= 0.5;
      period *= 2;
    }
    return sum / norm;
  };
  for (let y = 0; y < sizePx; y++) {
    for (let x = 0; x < sizePx; x++) {
      const u = x / sizePx;
      const v = y / sizePx;
      const k = (y * sizePx + x) * 4;
      data[k] = fbm(u, v, 4, 11) * 255;
      data[k + 1] = fbm(u, v, 8, 53) * 255;
      data[k + 2] = fbm(u, v, 16, 97) * 255;
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, sizePx, sizePx, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export const CLOUD_BASE = 1150; // m above sea level
export const CLOUD_TOP = 1420;

export function createClouds() {
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms({
      uNoise: { value: noiseTexture() },
      uCoverage: { value: 0.42 },
      uWind: { value: new THREE.Vector2(6, 2) }, // m/s, east and north
      uCenter: { value: new THREE.Vector2() },
    }),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform vec2 uCenter;
      varying vec3 vWorld;
      varying float vLayer;
      void main() {
        vWorld = vec3(position.x + uCenter.x, position.y, position.z + uCenter.y);
        vLayer = uv.x;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      uniform sampler2D uNoise;
      uniform float uCoverage;
      uniform vec2 uWind;
      varying vec3 vWorld;
      varying float vLayer;
      float density(vec2 p) {
        vec2 q = p + vec2(uWind.x, -uWind.y) * uTime;
        float big = texture2D(uNoise, q * 0.000045).r;
        float mid = texture2D(uNoise, q * 0.00021 + 0.3).g;
        float fine = texture2D(uNoise, q * 0.0011 + 0.7).b;
        // the sum of noises is bunched around 0.5: stretch it so that clouds get solid bodies
        return clamp((big * 0.62 + mid * 0.28 + fine * 0.1 - 0.5) * 2.3 + 0.5, 0.0, 1.0);
      }
      void main() {
        vec2 p = vWorld.xz;
        float d = density(p);
        float threshold = 1.0 - uCoverage;
        // the upper sheet is a little smaller than the base: gives the layer some body
        float a = smoothstep(threshold - 0.03 + vLayer * 0.05, threshold + 0.14 + vLayer * 0.05, d);
        if (a < 0.01) discard;
        // light: compare with the density a step towards the sun
        float lit = density(p + uSunDir.xz * 420.0);
        float shadow = clamp((lit - d) * 4.0 + 0.5, 0.0, 1.0);
        vec3 bright = vec3(1.0, 0.99, 0.97) * (0.75 + 0.25 * uSunColor);
        vec3 dark = vec3(0.56, 0.6, 0.68);
        vec3 col = mix(bright, dark, shadow * (0.75 - 0.35 * vLayer));
        // seen from below the base looks greyer
        col *= mix(0.82, 1.0, vLayer);
        // at night the clouds are dark shapes with a little moonlight on them
        col = mix(col, col * vec3(0.13, 0.16, 0.25), uNight);
        float dist = distance(vWorld, cameraPosition);
        float far = 1.0 - smoothstep(18000.0, 42000.0, dist);
        gl_FragColor = vec4(applyFog(col, vWorld), a * 0.94 * far);
      }`,
  });
  // two horizontal sheets; uv.x tells the shader which one
  const s = 45000;
  const g = new THREE.BufferGeometry();
  const quad = (y) => [-s, y, s, s, y, s, s, y, -s, -s, y, -s];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...quad(CLOUD_BASE), ...quad(CLOUD_TOP)], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0], 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 5;
  mesh.userData.follow = (camera) => {
    material.uniforms.uCenter.value.set(camera.position.x, camera.position.z);
  };
  return mesh;
}

// Stars: seen once the air has thinned out. update(camera, air) keeps them around the camera.
export function createStars(count = 900) {
  const positions = new Float32Array(count * 3);
  let seed = 12345;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    positions.set([Math.cos(a) * r * 80000, z * 80000, Math.sin(a) * r * 80000], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -1;
  // air: how much of it is around the camera; night: 0..1 - by night the stars are seen from the ground too
  points.userData.update = (camera, air, night = 0) => {
    points.position.copy(camera.position);
    material.opacity = Math.max(0, 1 - air * 2.2, night * 0.9);
    points.visible = material.opacity > 0.01;
  };
  return points;
}

// A round body seen from far away (the Moon): the lower half of a ball, lit by the sun, never
// hidden by the haze. Close up the real terrain of the body takes over.
export function createFarBody(radius, color = [0.62, 0.62, 0.65]) {
  const material = new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) } }),
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vLocal;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vLocal;
      void main() {
        // blotches like the seas of the Moon
        float n = valueNoise(vLocal.xz * 0.0016) * 0.6 + valueNoise(vLocal.xy * 0.004) * 0.4;
        vec3 albedo = uColor * (0.72 + 0.4 * n);
        float sun = max(dot(normalize(vNormal), uSunDir), 0.0);
        gl_FragColor = vec4(albedo * (0.3 + 0.8 * sun), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), material);
  mesh.frustumCulled = false;
  return mesh;
}
