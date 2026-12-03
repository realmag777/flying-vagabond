// Island renderer. One island is four draw calls: a shared grid per level of detail, drawn once per
// visible chunk (instancing). Heights come from a float texture and are interpolated in the vertex
// shader exactly like the physics does, so wheels and picture agree.
// Floating islands add an underside, drawn with the same grids from a thickness texture.

import * as THREE from 'three';
import { COMMON_GLSL, commonUniforms, textures } from './common.js';
import { islandRects } from '../world/terrain-gen.js';

const CHUNK_CELLS = 64;
const LOD_SEGMENTS = [64, 32, 16, 8];
const LOD_DISTANCE = [900, 1900, 3800];
const FAR_ISLAND = 13000; // beyond this the whole island is drawn at the coarsest level
const MAX_RECTS = 4;
const STYLE = { asphalt: 0, grass: 2, sand: 3, snow: 4 };

// Unit grid in x/z with a skirt (y = 1 marks skirt vertices) that hides cracks between levels.
function gridGeometry(segments) {
  const n1 = segments + 1;
  const positions = [];
  const indices = [];
  for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) positions.push(i / segments, 0, j / segments);
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n1 + i;
      const b = a + n1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const edge = (indexOf) => {
    const base = positions.length / 3;
    for (let k = 0; k < n1; k++) {
      const src = indexOf(k) * 3;
      positions.push(positions[src], 1, positions[src + 2]);
    }
    for (let k = 0; k < segments; k++) {
      const a = indexOf(k);
      const b = indexOf(k + 1);
      const c = base + k;
      const d = base + k + 1;
      indices.push(a, c, b, b, c, d, a, b, c, b, d, c);
    }
  };
  edge((k) => k);
  edge((k) => segments * n1 + k);
  edge((k) => k * n1);
  edge((k) => k * n1 + segments);
  return { positions: new Float32Array(positions), indices };
}

const GRIDS = LOD_SEGMENTS.map(gridGeometry);

const VERTEX = /* glsl */ `
  uniform sampler2D uHeightTex;
  uniform sampler2D uUnderTex;
  uniform float uSize;
  uniform float uGrid;
  uniform vec2 uOrigin; // east and north of the island centre
  uniform float uBase; // altitude of the island base (0 for islands in the sea)
  uniform float uUnderside; // 1 while drawing the bottom of a floating island
  attribute vec3 aChunk; // east and north of the chunk corner (island frame), chunk size
  varying vec3 vWorld;
  varying vec2 vLocal;
  varying float vMask;

  void main() {
    vec2 local = aChunk.xy + position.xz * aChunk.z;
    vec2 g = clamp((local + 0.5 * uSize) * (uGrid / uSize), 0.0, uGrid - 0.0001);
    ivec2 i = ivec2(floor(g));
    vec2 f = g - vec2(i);
    vec4 h = vec4(
      texelFetch(uHeightTex, i, 0).r,
      texelFetch(uHeightTex, i + ivec2(1, 0), 0).r,
      texelFetch(uHeightTex, i + ivec2(0, 1), 0).r,
      texelFetch(uHeightTex, i + ivec2(1, 1), 0).r);
    // samples outside the rim of a floating island carry no ground: replace them by the mean of
    // the valid ones, and let the mask cut the surface off there
    vec4 valid = step(-5000.0, h);
    float count = valid.x + valid.y + valid.z + valid.w;
    float mean = count > 0.0 ? dot(h, valid) / count : 0.0;
    h = mix(vec4(mean), h, valid);
    float height = mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
    vMask = mix(mix(valid.x, valid.y, f.x), mix(valid.z, valid.w, f.x), f.y);
    if (uUnderside > 0.5) {
      vec4 t = vec4(
        texelFetch(uUnderTex, i, 0).r,
        texelFetch(uUnderTex, i + ivec2(1, 0), 0).r,
        texelFetch(uUnderTex, i + ivec2(0, 1), 0).r,
        texelFetch(uUnderTex, i + ivec2(1, 1), 0).r);
      height -= mix(mix(t.x, t.y, f.x), mix(t.z, t.w, f.x), f.y);
    } else {
      height -= position.y * aChunk.z * 0.06; // skirt
    }
    vLocal = local;
    vWorld = vec3(uOrigin.x + local.x, uBase + height, -(uOrigin.y + local.y));
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }`;

const FRAGMENT = /* glsl */ `
  ${COMMON_GLSL}
  uniform sampler2D uColorTex;
  uniform sampler2D uNormalTex;
  uniform sampler2D uDetailTex;
  uniform float uDetailStrength;
  uniform sampler2D uRockTex;
  uniform sampler2D uSandTex;
  uniform sampler2D uSnowTex;
  uniform float uMoss; // 1 on a green island: sloping rock is overgrown
  uniform sampler2D uLightTex;
  uniform float uLightStrength;
  uniform float uSize;
  uniform float uGrid;
  uniform float uBase;
  uniform float uUnderside;
  uniform vec4 uRects[${MAX_RECTS}];
  uniform vec3 uRectInfo[${MAX_RECTS}]; // half length, half width, style
  varying vec3 vWorld;
  varying vec2 vLocal;
  varying float vMask;

  // anti-aliased step
  float edge(float d, float w) {
    return clamp(0.5 - d / w, 0.0, 1.0);
  }

  void main() {
    if (vMask < 0.03) discard;
    float dist = distance(vWorld, cameraPosition);

    if (uUnderside > 0.5) {
      // bare rock, flat shaded from the surface derivatives, darker towards the tip
      vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      if (n.y > 0.0) n = -n;
      float band = valueNoise(vLocal * 0.02) * 0.5 + valueNoise(vec2(vWorld.y * 0.12, vLocal.x * 0.01)) * 0.5;
      vec3 rock = mix(vec3(0.3, 0.27, 0.25), vec3(0.47, 0.42, 0.37), band);
      vec3 lit = rock * (uAmbient * (0.55 + 0.25 * n.y) + uSunColor * max(dot(n, uSunDir), 0.0) * 0.8);
      gl_FragColor = vec4(applyFog(lit, vWorld), 1.0);
      return;
    }

    vec2 uv = ((vLocal + 0.5 * uSize) * (uGrid / uSize) + 0.5) / (uGrid + 1.0);
    vec4 ground = texture2D(uColorTex, uv);
    vec3 enc = texture2D(uNormalTex, uv).xyz * 2.0 - 1.0;
    vec3 normal = normalize(vec3(enc.x, enc.y, -enc.z));
    vec3 albedo = ground.rgb;

    // close-up detail so the ground does not look like stretched texels
    float detail = valueNoise(vLocal * 0.9) * 0.6 + valueNoise(vLocal * 0.11) * 0.4;
    float near = 1.0 - smoothstep(60.0, 900.0, dist);
    albedo *= 1.0 + (detail - 0.5) * 0.28 * near;
    // the structure of the ground from a picture: fine close by, the same picture larger and turned
    // further away (two scales hide the repetition)
    float fine = texture2D(uDetailTex, vLocal * 0.17).r - 0.5;
    float coarse = texture2D(uDetailTex, vLocal.yx * 0.023 + 0.37).r - 0.5;
    float nearFine = 1.0 - smoothstep(30.0, 380.0, dist);
    float nearCoarse = 1.0 - smoothstep(250.0, 2400.0, dist);
    // rock walls: a picture of a cliff laid on from the side, so that it does not stretch down the wall
    float steep = 1.0 - smoothstep(0.58, 0.84, normal.y);
    albedo *= 1.0 + (fine * 1.0 * nearFine + coarse * 0.5 * nearCoarse) * uDetailStrength * (1.0 - steep);
    // sand and snow have a structure of their own - ripples, wind crust - laid where the ground has
    // that colour: a small picture close by, the same one much larger for the dunes and the drifts
    float lightest = min(ground.r, min(ground.g, ground.b));
    float snowy = smoothstep(0.6, 0.78, lightest);
    float sandy = smoothstep(0.1, 0.2, ground.r - ground.b) * smoothstep(0.5, 0.64, ground.r) * step(ground.g, ground.r + 0.02) * (1.0 - snowy);
    if (sandy > 0.01) {
      float ripple = texture2D(uSandTex, vLocal * 0.085).r - 0.5;
      float dune = texture2D(uSandTex, vLocal.yx * 0.011 + 0.21).r - 0.5;
      albedo *= 1.0 + (ripple * 0.55 * nearFine + dune * 0.36 * nearCoarse) * sandy * (1.0 - steep) * uDetailStrength;
    }
    if (snowy > 0.01) {
      float crust = texture2D(uSnowTex, vLocal * 0.06).r - 0.5;
      float drift = texture2D(uSnowTex, vLocal.yx * 0.009 + 0.43).r - 0.5;
      albedo *= 1.0 + (crust * 0.34 * nearFine + drift * 0.22 * nearCoarse) * snowy * (1.0 - steep) * uDetailStrength;
    }
    if (steep > 0.01) {
      // a wall facing east or west is mapped by (north, height), one facing north or south by (east, height)
      float ex = normal.x * normal.x;
      float nz = normal.z * normal.z;
      float byNorth = ex / (ex + nz + 0.0001);
      float up = vWorld.y;
      float nearRock = mix(texture2D(uRockTex, vec2(vLocal.x, up) / 52.0).r, texture2D(uRockTex, vec2(vLocal.y, up) / 52.0).r, byNorth);
      float farRock = mix(texture2D(uRockTex, vec2(vLocal.x, up) / 260.0).r, texture2D(uRockTex, vec2(vLocal.y, up) / 260.0).r, byNorth);
      float close = 1.0 - smoothstep(200.0, 1500.0, dist);
      float structure = (nearRock - 0.5) * 1.5 * close + (farRock - 0.5) * 1.1;
      vec3 rock = albedo * (1.0 + structure) * mix(vec3(0.94, 0.95, 1.0), vec3(1.08, 1.0, 0.9), farRock);
      // moss and shrubs on rock that is not a sheer wall, in patches, thinning out towards the top
      float moss = uMoss * smoothstep(0.4, 0.68, valueNoise(vLocal * 0.03 + vec2(up * 0.017, up * 0.011))) * max(0.3, smoothstep(0.28, 0.7, normal.y)) * (1.0 - smoothstep(620.0, 900.0, up));
      rock = mix(rock, vec3(0.2, 0.34, 0.13) * (0.75 + 0.5 * nearRock), moss * 0.8);
      albedo = mix(albedo, rock, steep * uDetailStrength);
    }

    // airfield surfaces, drawn analytically (crisp at any distance)
    float pixel = max(dist * 0.0012, 0.02);
    for (int i = 0; i < ${MAX_RECTS}; i++) {
      if (uRectInfo[i].x < 0.0) continue;
      vec2 d = vLocal - uRects[i].xy;
      float along = d.y * uRects[i].z + d.x * uRects[i].w;
      float across = -d.y * uRects[i].w + d.x * uRects[i].z;
      float hl = uRectInfo[i].x;
      float hw = uRectInfo[i].y;
      float style = uRectInfo[i].z;
      float inside = edge(abs(along) - hl, pixel) * edge(abs(across) - hw, pixel);
      if (inside <= 0.0) continue;
      float a = abs(along);
      float c = abs(across);
      float grain = valueNoise(vLocal * 1.7) * 0.05 + valueNoise(vLocal * 0.07) * 0.05;
      vec3 surface;
      float paint = 0.0;
      if (style < 1.5) {
        surface = vec3(0.235, 0.24, 0.25) + grain;
        if (style < 0.5) {
          // a marked runway: edge lines, centre line, threshold bars, aiming points, rubber
          paint = max(paint, edge(abs(c - (hw - 0.9)) - 0.45, pixel));
          paint = max(paint, edge(abs(mod(along + hl, 60.0) - 15.0) - 15.0, pixel) * edge(c - 0.45, pixel) * edge(a - (hl - 70.0), pixel));
          paint = max(paint, edge(abs(a - (hl - 21.0)) - 15.0, pixel) * edge(abs(mod(across + hw - 1.6, 3.4) - 0.9) - 0.9, pixel) * edge(c - (hw - 1.6), pixel));
          float aimAt = min(hl - 120.0, 315.0);
          paint = max(paint, edge(abs(a - (hl - aimAt)) - 18.0, pixel) * edge(abs(c - hw * 0.4) - hw * 0.17, pixel));
          surface *= 1.0 - 0.25 * edge(abs(a - (hl - 230.0)) - 150.0, 60.0) * edge(abs(c - 2.4) - 1.6, 1.5);
        }
      } else {
        // an unpaved strip: mown grass, packed sand or packed snow, with markers along the edges
        vec3 tone = style < 2.5 ? vec3(0.42, 0.56, 0.26) : style < 3.5 ? vec3(0.78, 0.66, 0.46) : vec3(0.82, 0.86, 0.92);
        surface = mix(albedo, tone, 0.7) * (0.96 + grain);
        float marker = edge(abs(c - (hw - 0.6)) - 0.5, pixel) * edge(abs(mod(along + hl, 50.0) - 2.0) - 2.0, pixel);
        float ends = edge(abs(a - (hl - 1.5)) - 1.2, pixel) * edge(abs(mod(across + hw, 4.0) - 1.0) - 1.0, pixel);
        paint = max(marker, ends);
      }
      vec3 marks = style > 3.5 ? vec3(0.85, 0.25, 0.12) : vec3(0.9, 0.9, 0.87);
      albedo = mix(albedo, mix(surface, marks, paint * 0.9), inside);
      normal = mix(normal, vec3(0.0, 1.0, 0.0), inside);
    }

    // wet sand and foam where the sea meets the beach
    if (uBase < 1.0 && vWorld.y < 1.1) {
      float wash = 0.5 + 0.5 * sin(uTime * 0.7 + vLocal.x * 0.05 + vLocal.y * 0.04);
      float foam = (1.0 - smoothstep(0.1, 0.45 + 0.35 * wash, vWorld.y)) * (0.55 + 0.45 * valueNoise(vLocal * 0.7 + uTime * 0.4));
      albedo = mix(albedo * (0.72 + 0.28 * smoothstep(0.3, 1.1, vWorld.y)), vec3(0.94, 0.96, 0.97), foam);
    }

    // the light: the sun (kept off by the mountains and the trees: baked), the sky (less of it in the folds: baked)
    vec2 baked = mix(vec2(1.0), texture2D(uLightTex, uv).rg, uLightStrength);
    float sun = max(dot(normal, uSunDir), 0.0);
    // a wall still sees half of the sky; what the sun does not reach is lit a little by the land around
    float skyLight = 0.7 + 0.3 * normal.y;
    float direct = sun * baked.r;
    vec3 col = albedo * (uAmbient * skyLight * mix(1.0, baked.g, 0.8) + uSunColor * (direct * 0.82 + 0.09 * (1.0 - direct)));
    gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
  }`;

export class TerrainRenderer {
  // island: definition from the world file; terrain: output of the generator.
  constructor(island, terrain) {
    const { size, grid, heights, colors, normals, under } = terrain;
    const g1 = grid + 1;
    this.island = island;
    this.size = size;
    this.base = island.altitude || 0;
    this.floating = island.type === 'floating';
    this.group = new THREE.Group();
    this.center = new THREE.Vector3(island.east, this.base, -island.north);

    const floatTex = (data) => {
      const t = new THREE.DataTexture(data, g1, g1, THREE.RedFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.needsUpdate = true;
      return t;
    };
    const colorTex = (data) => {
      const t = new THREE.DataTexture(data, g1, g1, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      return t;
    };
    // the baked light arrives after the island: until then everything is lit
    const white = new THREE.DataTexture(new Uint8Array([255, 255]), 1, 1, THREE.RGFormat, THREE.UnsignedByteType);
    white.needsUpdate = true;
    this.lightUniform = { value: white };
    this.setLight = (data) => {
      const t = new THREE.DataTexture(data, g1, g1, THREE.RGFormat, THREE.UnsignedByteType);
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      this.lightUniform.value = t;
    };
    const heightTex = floatTex(heights);
    const underTex = under ? floatTex(under) : heightTex;

    const rects = islandRects(island).slice(0, MAX_RECTS);
    const rectData = [];
    const rectInfo = [];
    for (let i = 0; i < MAX_RECTS; i++) {
      const r = rects[i];
      rectData.push(r ? new THREE.Vector4(r.e, r.n, r.cos, r.sin) : new THREE.Vector4());
      const style = r ? (r.surface === 'asphalt' ? (r.kind === 'runway' ? 0 : 1) : (STYLE[r.surface] ?? 2)) : 0;
      rectInfo.push(r ? new THREE.Vector3(r.halfLength, r.halfWidth, style) : new THREE.Vector3(-1, -1, 0));
    }

    const uniforms = (underside) =>
      commonUniforms({
        uHeightTex: { value: heightTex },
        uUnderTex: { value: underTex },
        uColorTex: { value: colorTex(colors) },
        uNormalTex: { value: colorTex(normals) },
        uDetailTex: textures.uDetailTex,
        uDetailStrength: textures.uDetailStrength,
        uRockTex: textures.uRockTex,
        uSandTex: textures.uSandTex,
        uSnowTex: textures.uSnowTex,
        uMoss: { value: ['green', 'floating', 'atoll', 'volcano'].includes(island.look || island.type) ? 1 : 0 },
        uLightTex: this.lightUniform,
        uLightStrength: textures.uLightStrength,
        uSize: { value: size },
        uGrid: { value: grid },
        uOrigin: { value: new THREE.Vector2(island.east, island.north) },
        uBase: { value: this.base },
        uUnderside: { value: underside ? 1 : 0 },
        uRects: { value: rectData },
        uRectInfo: { value: rectInfo },
      });
    this.material = new THREE.ShaderMaterial({ uniforms: uniforms(false), vertexShader: VERTEX, fragmentShader: FRAGMENT });
    this.underMaterial = this.floating
      ? new THREE.ShaderMaterial({ uniforms: uniforms(true), vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide })
      : null;
    if (this.underMaterial) {
      // both materials share the textures; the underside just reads them again
      this.underMaterial.uniforms.uColorTex = this.material.uniforms.uColorTex;
      this.underMaterial.uniforms.uNormalTex = this.material.uniforms.uNormalTex;
    }

    // chunk bounds for culling and level-of-detail selection
    const chunksPerSide = Math.max(1, Math.round(grid / CHUNK_CELLS));
    const chunkSize = size / chunksPerSide;
    const cells = grid / chunksPerSide;
    this.chunks = [];
    let lowest = Infinity;
    let highest = -Infinity;
    for (let cj = 0; cj < chunksPerSide; cj++) {
      for (let ci = 0; ci < chunksPerSide; ci++) {
        let minH = Infinity;
        let maxH = -Infinity;
        let depth = 0;
        for (let j = Math.floor(cj * cells); j <= Math.ceil((cj + 1) * cells) && j <= grid; j += 4) {
          for (let i = Math.floor(ci * cells); i <= Math.ceil((ci + 1) * cells) && i <= grid; i += 4) {
            const h = heights[j * g1 + i];
            if (h < -5000) continue;
            if (h < minH) minH = h;
            if (h > maxH) maxH = h;
            if (under && under[j * g1 + i] > depth) depth = under[j * g1 + i];
          }
        }
        if (maxH === -Infinity) continue; // nothing in this chunk
        if (!this.floating && maxH < -6) continue; // deep sea bed is never seen through the water
        const east = ci * chunkSize - size / 2;
        const north = cj * chunkSize - size / 2;
        const y0 = this.base + minH - depth - 40;
        const y1 = this.base + maxH + 5;
        lowest = Math.min(lowest, y0);
        highest = Math.max(highest, y1);
        this.chunks.push({
          east,
          north,
          size: chunkSize,
          box: new THREE.Box3(
            new THREE.Vector3(island.east + east, y0, -(island.north + north + chunkSize)),
            new THREE.Vector3(island.east + east + chunkSize, y1, -(island.north + north)),
          ),
          center: new THREE.Vector3(island.east + east + chunkSize / 2, this.base + (minH + maxH) / 2, -(island.north + north + chunkSize / 2)),
        });
      }
    }
    this.box = new THREE.Box3(
      new THREE.Vector3(island.east - size / 2, lowest, -(island.north + size / 2)),
      new THREE.Vector3(island.east + size / 2, highest, -(island.north - size / 2)),
    );

    this.levels = GRIDS.map((grid3) => {
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(grid3.positions, 3));
      geometry.setIndex(grid3.indices);
      const attribute = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.chunks.length) * 3), 3);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aChunk', attribute);
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      let underMesh = null;
      if (this.underMaterial) {
        underMesh = new THREE.Mesh(geometry, this.underMaterial);
        underMesh.frustumCulled = false;
        underMesh.matrixAutoUpdate = false;
        this.group.add(underMesh);
      }
      return { geometry, attribute, mesh, underMesh, count: 0, triangles: grid3.indices.length / 3 };
    });
    this.visibleChunks = 0;
    this.triangles = 0;
    this.distance = 0;
  }

  // Chooses the visible chunks and their level of detail for this camera.
  update(camera, frustum) {
    const levels = this.levels;
    for (let l = 0; l < levels.length; l++) levels[l].count = 0;
    this.visibleChunks = 0;
    this.triangles = 0;
    const cam = camera.position;
    this.distance = Math.hypot(this.center.x - cam.x, this.center.z - cam.z);
    const visible = frustum.intersectsBox(this.box);
    if (visible) {
      const far = this.distance - this.size * 0.71 > FAR_ISLAND;
      for (let k = 0; k < this.chunks.length; k++) {
        const c = this.chunks[k];
        if (!frustum.intersectsBox(c.box)) continue;
        let l = 3;
        if (!far) {
          const d = c.center.distanceTo(cam);
          l = d < LOD_DISTANCE[0] ? 0 : d < LOD_DISTANCE[1] ? 1 : d < LOD_DISTANCE[2] ? 2 : 3;
        }
        const level = levels[l];
        const o = level.count * 3;
        level.attribute.array[o] = c.east;
        level.attribute.array[o + 1] = c.north;
        level.attribute.array[o + 2] = c.size;
        level.count++;
        this.visibleChunks++;
        this.triangles += level.triangles * (this.underMaterial ? 2 : 1);
      }
    }
    for (let l = 0; l < levels.length; l++) {
      const level = levels[l];
      level.geometry.instanceCount = level.count;
      level.mesh.visible = level.count > 0;
      if (level.underMesh) level.underMesh.visible = level.count > 0;
      if (level.count > 0) {
        level.attribute.clearUpdateRanges();
        level.attribute.addUpdateRange(0, level.count * 3);
        level.attribute.needsUpdate = true;
      }
    }
  }
}
