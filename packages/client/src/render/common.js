// Shared pieces of every shader: sun, sky colours and fog. All materials reference the same uniform
// objects, so changing a value here changes the whole scene.
//
// Render space (three.js): x = east, y = up, z = -north. Colours are authored and blended directly
// in display space (the renderer does no colour conversion); this keeps the shaders cheap.

import { t } from '../i18n.js';
import * as THREE from 'three';

export const globals = {
  uSunDir: { value: new THREE.Vector3(0.45, 0.62, 0.64).normalize() },
  uSunColor: { value: new THREE.Color(1.0, 0.96, 0.86) },
  uSkyZenith: { value: new THREE.Color(0.2, 0.42, 0.78) },
  uSkyHorizon: { value: new THREE.Color(0.7, 0.81, 0.92) },
  uAmbient: { value: new THREE.Color(0.42, 0.47, 0.55) },
  uFogDensity: { value: 0.000055 },
  uTime: { value: 0 },
  uAir: { value: 1 },
  uNight: { value: 0 }, // 0 by day, 1 at night: the sky, the clouds and the sea darken, the stars come out
  uUnderwater: { value: 0 }, // 1 while the camera is below the surface of the sea // how much air is around the camera: 1 at sea level, 0 in space
};

// Times of day: where the sun stands and how hazy the air is. The baked shadows of the land are
// worked out for the same sun (world/terrain-gen.js: bakeLight).
export const LIGHTS = {
  morning: { name: t('Утро'), elevationDeg: 17, azimuthDeg: 105, haze: 0.00007 },
  day: { name: t('День'), elevationDeg: 38, azimuthDeg: 135, haze: 0.000055 },
  evening: { name: t('Вечер'), elevationDeg: 19, azimuthDeg: 238, haze: 0.000075 },
  // at night the "sun" is the moon: a dim cool light from the south
  night: { name: t('Ночь'), elevationDeg: 36, azimuthDeg: 165, haze: 0.00005, night: true },
};
// The order the times of day follow each other in, and the share of the day each takes.
export const DAY_ORDER = ['morning', 'day', 'evening', 'night'];
export const DAY_SHARE = { morning: 0.2, day: 0.27, evening: 0.33, night: 0.2 };
export const DEFAULT_LIGHT = 'evening';
export const sun = { elevationDeg: 38, azimuthDeg: 135, night: 0 }; // what setSun was last called with

// Colours of a high sun and of a low one; setSun blends between them by the height of the sun.
const DAY = { sun: [1.0, 0.96, 0.86], zenith: [0.2, 0.42, 0.78], horizon: [0.7, 0.81, 0.92], ambient: [0.42, 0.47, 0.55] };
// golden hour: the sun is warm and strong (it is brighter than white on purpose: lit walls glow),
// the shade is cool and bluish, the sky deepens and the horizon turns peach
const GOLDEN = { sun: [1.5, 1.02, 0.58], zenith: [0.17, 0.28, 0.6], horizon: [0.98, 0.74, 0.56], ambient: [0.43, 0.44, 0.6] };

// the night: moonlight, a nearly black sky, a cool dark shade
const NIGHT = { sun: [0.3, 0.38, 0.6], zenith: [0.012, 0.02, 0.055], horizon: [0.045, 0.075, 0.15], ambient: [0.12, 0.15, 0.25] };

// Places the sun and derives the colours of the light and the sky from its elevation. Angles in
// degrees; azimuth is measured from north towards east.
// night: 0 - day, 1 - night (the light is the moon), in between while the day turns into the night;
// strength: scale of the direct light (it dips to nothing when the sun hands over to the moon).
export function setSun(elevationDeg, azimuthDeg, night = 0, strength = 1) {
  sun.elevationDeg = elevationDeg;
  sun.azimuthDeg = azimuthDeg;
  sun.night = night;
  globals.uNight.value = night;
  const el = (elevationDeg * Math.PI) / 180;
  const az = (azimuthDeg * Math.PI) / 180;
  globals.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  // 0 - a low sun (golden light), 1 - a high one
  const t = Math.min(1, Math.max(0, (elevationDeg - 12) / 20));
  const day = t * t * (3 - 2 * t);
  // close to the horizon the light fades into dusk
  const dusk = Math.min(1, Math.max(0.25, elevationDeg / 9));
  const mix = (key, k = 1) =>
    [0, 1, 2].map((i) => {
      const lit = (GOLDEN[key][i] + (DAY[key][i] - GOLDEN[key][i]) * day) * k;
      return lit + (NIGHT[key][i] - lit) * night;
    });
  globals.uSunColor.value.setRGB(...mix('sun', dusk).map((v) => v * strength));
  globals.uSkyZenith.value.setRGB(...mix('zenith', 0.5 + 0.5 * dusk));
  globals.uSkyHorizon.value.setRGB(...mix('horizon', 0.6 + 0.4 * dusk));
  globals.uAmbient.value.setRGB(...mix('ambient', 0.55 + 0.45 * dusk));
  // people switch the light on when the sun is low
  const low = Math.min(1, Math.max(0, (30 - elevationDeg) / 10));
  textures.uWindowGlow.value = Math.max(low * low * (3 - 2 * low), Math.min(1, night * 2));
}

// Sets a time of day by its name (see LIGHTS). Returns the sun for the shadows.
export function setLight(name) {
  const light = LIGHTS[name] || LIGHTS[DEFAULT_LIGHT];
  setSun(light.elevationDeg, light.azimuthDeg, light.night ? 1 : 0);
  globals.uFogDensity.value = light.haze;
  return { elevationDeg: light.elevationDeg, azimuthDeg: light.azimuthDeg };
}

export const COMMON_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uAmbient;
uniform float uFogDensity;
uniform float uTime;
uniform float uAir;
uniform float uNight;
uniform float uUnderwater;

// Colour of the sky in a view direction (without the sun disc).
vec3 skyColor(vec3 d) {
  // from below, the "sky" is the water: dark in the depth, bright towards the surface
  if (uUnderwater > 0.5) return mix(vec3(0.02, 0.17, 0.26), vec3(0.2, 0.62, 0.72), pow(max(d.y, 0.0), 0.7));
  float up = max(d.y, 0.0);
  vec3 col = mix(uSkyHorizon, uSkyZenith, 1.0 - pow(1.0 - up, 2.6));
  float sun = max(dot(d, uSunDir), 0.0);
  // warm haze around the sun, stronger near the horizon
  // (the colour of the sun without its extra strength: a strong low sun must not turn half the sky white)
  col += uSunColor / max(1.0, uSunColor.r) * (0.22 * pow(sun, 6.0) + 0.5 * pow(sun, 60.0)) * (1.0 - 0.6 * up);
  // high up the blue thins out into the black of space
  return mix(vec3(0.004, 0.006, 0.014), col, uAir);
}

// Aerial perspective: distant things fade into the sky colour of their direction.
vec3 applyFog(vec3 color, vec3 worldPos) {
  vec3 toPoint = worldPos - cameraPosition;
  float dist = length(toPoint);
  if (uUnderwater > 0.5) {
    // water swallows the light within a couple of hundred metres, the red first
    float f = 1.0 - exp(-dist * 0.013);
    return mix(color * vec3(0.6, 0.9, 1.0), vec3(0.03, 0.22, 0.32), f);
  }
  float fogDensity = uFogDensity * uAir;
  float f = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
  vec3 dir = toPoint / max(dist, 1.0);
  dir.y = max(dir.y, 0.0) * 0.4;
  return mix(color, skyColor(normalize(dir)), f);
}

// Simple sun + sky lighting for an opaque surface.
vec3 shade(vec3 albedo, vec3 normal) {
  float sun = max(dot(normal, uSunDir), 0.0);
  float skyLight = 0.6 + 0.4 * normal.y;
  return albedo * (uAmbient * skyLight + uSunColor * sun * 0.82);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

// Pictures shared by several materials. Each starts as one grey pixel, so that everything works
// before (or without) the file; loadTextures swaps the real picture in.
const grey = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
grey.needsUpdate = true;
export const textures = {
  uDetailTex: { value: grey }, // fine structure of the ground, grey, tiles seamlessly
  uDetailStrength: { value: 1 }, // lever: 0 switches the structure off
  uRockTex: { value: grey }, // a cliff face seen from the front, grey, tiles seamlessly
  uSandTex: { value: grey }, // sand with wind ripples seen from above, grey, tiles seamlessly
  uSnowTex: { value: grey }, // wind-packed snow seen from above, grey, tiles seamlessly
  uShoreLook: { value: 1 }, // lever: clear turquoise shallows and surf (0 - the old opaque sea)
  uLightStrength: { value: 1 }, // lever: how much of the baked light (shadows of the mountains) is used
  uWallTex: { value: grey }, // a plastered wall, grey, tiles seamlessly
  uRoofTex: { value: grey }, // rows of roof tiles seen from above, grey, tiles seamlessly
  uPlankTex: { value: grey }, // a wall of upright boards, grey, tiles seamlessly
  uHouseTex: { value: 1 }, // lever: how strongly the pictures show on the houses (0 - plain paint)
  uWindowGlow: { value: 0 }, // 0 by day, 1 when the sun is low: set by setSun
  uWindowLight: { value: 1 }, // lever: brightness of the lit windows (0 - nobody is at home)
};

// base: folder of the pictures as the page sees it (the build copies assets/textures there).
export function loadTextures(base = 'textures/', anisotropy = 4) {
  const files = {
    uDetailTex: 'ground-detail',
    uRockTex: 'rock',
    uSandTex: 'sand',
    uSnowTex: 'snow',
    uWallTex: 'wall',
    uRoofTex: 'roof',
    uPlankTex: 'planks',
  };
  for (const [key, file] of Object.entries(files))
    new THREE.TextureLoader().load(base + file + '.webp', (texture) => {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = anisotropy;
      textures[key].value = texture;
    });
}

export function commonUniforms(extra = {}) {
  return { ...globals, ...extra };
}

// Material for opaque vertex-coloured objects (aircraft, buildings, trees). Works with InstancedMesh.
export function createLitMaterial({ specular = 0, side = THREE.FrontSide, tint = [1, 1, 1] } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uSpecular: { value: specular }, uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) } }),
    vertexColors: true,
    side,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec4 world = m * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormal = normalize(mat3(m) * normal);
        vColor = color;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      uniform float uSpecular;
      uniform vec3 uTint;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      void main() {
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;
        vec3 col = shade(vColor * uTint, n);
        if (uSpecular > 0.0) {
          vec3 v = normalize(cameraPosition - vWorld);
          vec3 h = normalize(v + uSunDir);
          col += uSunColor * uSpecular * pow(max(dot(n, h), 0.0), 48.0);
        }
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
}

// What a face of a building is made of (MeshBuilder.kind, read by createHouseMaterial).
export const SURFACE = { plain: 0, plaster: 1, tiles: 2, planks: 3, window: 4 };

// Material for buildings: like the lit material, and on top of the paint (the vertex colour) it lays
// a grey picture of plaster, roof tiles or boards, chosen per face by the `surface` attribute. The
// picture is laid out from the direction the face looks in: along a wall and up it, along the rows
// of a roof and up its slope, so no texture coordinates are stored. Faces marked as lit windows
// shine by themselves when the sun is low.
export function createHouseMaterial({ side = THREE.DoubleSide } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: commonUniforms({
      uWallTex: textures.uWallTex,
      uRoofTex: textures.uRoofTex,
      uPlankTex: textures.uPlankTex,
      uHouseTex: textures.uHouseTex,
      uWindowGlow: textures.uWindowGlow,
      uWindowLight: textures.uWindowLight,
    }),
    vertexColors: true,
    side,
    vertexShader: /* glsl */ `
      attribute float surface;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vKind;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vColor = color;
        vKind = surface;
        // "along": level, across the direction the face looks in; "up": up the wall or the slope
        vec3 along = abs(vNormal.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(vNormal.z, 0.0, -vNormal.x));
        vec3 up = cross(vNormal, along);
        vUv = vec2(dot(world.xyz, along), dot(world.xyz, up));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_GLSL}
      uniform sampler2D uWallTex;
      uniform sampler2D uRoofTex;
      uniform sampler2D uPlankTex;
      uniform float uHouseTex;
      uniform float uWindowGlow;
      uniform float uWindowLight;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vKind;
      void main() {
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;
        // one picture is 6 m of plaster, 4.5 m of tiles (rows of 0.7 m: larger than life, to read from the air), 5 m of boards
        float plaster = texture2D(uWallTex, vUv / 6.0).r;
        float tiles = texture2D(uRoofTex, vUv / 4.5).r;
        float planks = texture2D(uPlankTex, vUv / 5.0).r;
        float grey = vKind < 0.5 || vKind > 3.5 ? 0.5 : vKind < 1.5 ? 0.5 + (plaster - 0.5) * 1.7 : vKind < 2.5 ? tiles : planks;
        // the pictures are grey around the middle: lighter and darker than the paint
        vec3 albedo = vColor * mix(1.0, 0.4 + 1.2 * grey, uHouseTex);
        vec3 col = shade(albedo, n);
        // a strong low sun must not wash a bright wall out to plain white: above 0.75 the light is squeezed
        vec3 over = max(col - 0.75, 0.0);
        col = min(col, 0.75) + over / (1.0 + 2.0 * over);
        if (vKind > 3.5) col = mix(shade(vec3(0.16, 0.22, 0.3), n), vColor * 1.4 * uWindowLight, uWindowGlow * step(0.01, uWindowLight));
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
}

// Small helper to assemble vertex-coloured geometry from flat-shaded triangles.
export class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    // what the next faces are made of (see SURFACE); only buildings set it
    this.kind = 0;
    this.kinds = [];
    this.kindsUsed = false;
  }
  tri(a, b, c, color) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) {
      this.normals.push(nx, ny, nz);
      this.colors.push(color[0], color[1], color[2]);
      this.kinds.push(this.kind);
    }
    if (this.kind) this.kindsUsed = true;
  }
  quad(a, b, c, d, color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }
  // Axis-aligned box given by its centre and size.
  box(cx, cy, cz, sx, sy, sz, color) {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color);
  }
  // Loft between closed cross-sections (arrays of points with the same count), smooth-ish by sharing nothing:
  // flat shading is intended for the low-poly look.
  loft(sections, colorOf, capStart = true, capEnd = true) {
    for (let s = 0; s < sections.length - 1; s++) {
      const a = sections[s];
      const b = sections[s + 1];
      const n = a.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.quad(a[i], a[j], b[j], b[i], colorOf(s, i));
      }
    }
    const cap = (sec, flip, color) => {
      const c = [0, 0, 0];
      for (const p of sec) {
        c[0] += p[0] / sec.length;
        c[1] += p[1] / sec.length;
        c[2] += p[2] / sec.length;
      }
      for (let i = 0; i < sec.length; i++) {
        const j = (i + 1) % sec.length;
        if (flip) this.tri(c, sec[j], sec[i], color);
        else this.tri(c, sec[i], sec[j], color);
      }
    };
    if (capStart) cap(sections[0], true, colorOf(0, 0));
    if (capEnd) cap(sections[sections.length - 1], false, colorOf(sections.length - 2, 0));
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (this.kindsUsed) g.setAttribute('surface', new THREE.Float32BufferAttribute(this.kinds, 1));
    g.computeBoundingSphere();
    return g;
  }
}
