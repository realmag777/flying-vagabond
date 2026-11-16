// Terrain renderer. The whole island is four draw calls: one shared grid per level of detail, drawn
// once per visible chunk (instancing). Heights come from a float texture and are interpolated in the
// vertex shader exactly like the physics does, so wheels and picture agree.

import * as THREE from 'three';
import { COMMON_GLSL, commonUniforms } from './common.js';
import { airfieldRects } from '../world/terrain-gen.js';

const CHUNKS = 16; // chunks per side
const LOD_SEGMENTS = [64, 32, 16, 8];
const LOD_DISTANCE = [900, 1900, 3800];
const MAX_RECTS = 4;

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
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  return g;
}

export class TerrainRenderer {
  constructor(terrain, airfield) {
    const { size, grid, heights, colors, normals } = terrain;
    const g1 = grid + 1;
    this.size = size;
    this.group = new THREE.Group();

    const heightTex = new THREE.DataTexture(heights, g1, g1, THREE.RedFormat, THREE.FloatType);
    heightTex.minFilter = heightTex.magFilter = THREE.NearestFilter;
    heightTex.needsUpdate = true;
    const makeColorTex = (data) => {
      const t = new THREE.DataTexture(data, g1, g1, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      return t;
    };
    this.heightTexture = heightTex;

    const rects = airfieldRects(airfield).slice(0, MAX_RECTS);
    const rectData = [];
    const rectHalf = [];
    for (let i = 0; i < MAX_RECTS; i++) {
      const r = rects[i];
      rectData.push(r ? new THREE.Vector4(r.e, r.n, r.cos, r.sin) : new THREE.Vector4());
      rectHalf.push(r ? new THREE.Vector2(r.halfLength, r.halfWidth) : new THREE.Vector2(-1, -1));
    }

    this.material = new THREE.ShaderMaterial({
      uniforms: commonUniforms({
        uHeightTex: { value: heightTex },
        uColorTex: { value: makeColorTex(colors) },
        uNormalTex: { value: makeColorTex(normals) },
        uSize: { value: size },
        uGrid: { value: grid },
        uRects: { value: rectData },
        uRectHalf: { value: rectHalf },
      }),
      vertexShader: /* glsl */ `
        uniform sampler2D uHeightTex;
        uniform float uSize;
        uniform float uGrid;
        attribute vec3 aChunk; // east and north of the chunk corner, chunk size
        varying vec3 vWorld;
        varying vec2 vEn;
        float terrainHeight(vec2 en) {
          vec2 g = clamp((en + 0.5 * uSize) * (uGrid / uSize), 0.0, uGrid - 0.0001);
          ivec2 i = ivec2(floor(g));
          vec2 f = g - vec2(i);
          float a = texelFetch(uHeightTex, i, 0).r;
          float b = texelFetch(uHeightTex, i + ivec2(1, 0), 0).r;
          float c = texelFetch(uHeightTex, i + ivec2(0, 1), 0).r;
          float d = texelFetch(uHeightTex, i + ivec2(1, 1), 0).r;
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        void main() {
          vec2 en = aChunk.xy + position.xz * aChunk.z;
          float h = terrainHeight(en) - position.y * aChunk.z * 0.06;
          vWorld = vec3(en.x, h, -en.y);
          vEn = en;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${COMMON_GLSL}
        uniform sampler2D uColorTex;
        uniform sampler2D uNormalTex;
        uniform float uSize;
        uniform float uGrid;
        uniform vec4 uRects[${MAX_RECTS}];
        uniform vec2 uRectHalf[${MAX_RECTS}];
        varying vec3 vWorld;
        varying vec2 vEn;

        // anti-aliased step
        float edge(float d, float w) {
          return clamp(0.5 - d / w, 0.0, 1.0);
        }

        void main() {
          vec2 uv = ((vEn + 0.5 * uSize) * (uGrid / uSize) + 0.5) / (uGrid + 1.0);
          vec4 ground = texture2D(uColorTex, uv);
          vec3 enc = texture2D(uNormalTex, uv).xyz * 2.0 - 1.0;
          vec3 normal = normalize(vec3(enc.x, enc.y, -enc.z));
          vec3 albedo = ground.rgb;

          float dist = distance(vWorld, cameraPosition);
          // close-up detail so the ground does not look like stretched texels
          float detail = valueNoise(vEn * 0.9) * 0.6 + valueNoise(vEn * 0.11) * 0.4;
          float near = 1.0 - smoothstep(60.0, 900.0, dist);
          albedo *= 1.0 + (detail - 0.5) * 0.28 * near;

          // paved areas of the airfield, drawn analytically (crisp at any distance)
          float pixel = max(dist * 0.0012, 0.02);
          for (int i = 0; i < ${MAX_RECTS}; i++) {
            if (uRectHalf[i].x < 0.0) continue;
            vec2 d = vEn - uRects[i].xy;
            float along = d.y * uRects[i].z + d.x * uRects[i].w;
            float across = -d.y * uRects[i].w + d.x * uRects[i].z;
            float hl = uRectHalf[i].x;
            float hw = uRectHalf[i].y;
            float inside = edge(abs(along) - hl, pixel) * edge(abs(across) - hw, pixel);
            if (inside <= 0.0) continue;
            float grain = valueNoise(vEn * 1.7) * 0.05 + valueNoise(vEn * 0.07) * 0.05;
            vec3 asphalt = vec3(0.235, 0.24, 0.25) + grain;
            float paint = 0.0;
            if (i == 0) {
              float a = abs(along);
              float c = abs(across);
              // edge lines
              paint = max(paint, edge(abs(c - (hw - 0.9)) - 0.45, pixel));
              // centre line dashes
              float dash = edge(abs(mod(along + hl, 60.0) - 15.0) - 15.0, pixel) * edge(c - 0.45, pixel) * edge(a - (hl - 70.0), pixel);
              paint = max(paint, dash);
              // threshold bars
              float bars = edge(abs(a - (hl - 21.0)) - 15.0, pixel) * edge(abs(mod(across + hw - 1.6, 3.4) - 0.9) - 0.9, pixel) * edge(c - (hw - 1.6), pixel);
              paint = max(paint, bars);
              // aiming point blocks
              float aim = edge(abs(a - (hl - 315.0)) - 22.0, pixel) * edge(abs(c - 6.0) - 2.6, pixel);
              paint = max(paint, aim);
              // rubber marks in the touchdown zones
              float rubber = edge(abs(a - (hl - 230.0)) - 150.0, 60.0) * edge(abs(c - 2.4) - 1.6, 1.5);
              asphalt *= 1.0 - 0.25 * rubber;
            }
            vec3 paved = mix(asphalt, vec3(0.88, 0.88, 0.85), paint * 0.9);
            albedo = mix(albedo, paved, inside);
            normal = mix(normal, vec3(0.0, 1.0, 0.0), inside);
          }

          vec3 col = shade(albedo, normal);
          gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
        }`,
    });

    // chunk bounds for culling and level-of-detail selection
    const chunkSize = size / CHUNKS;
    const cells = grid / CHUNKS;
    this.chunks = [];
    for (let cj = 0; cj < CHUNKS; cj++) {
      for (let ci = 0; ci < CHUNKS; ci++) {
        let minH = Infinity;
        let maxH = -Infinity;
        for (let j = cj * cells; j <= (cj + 1) * cells; j += 4) {
          for (let i = ci * cells; i <= (ci + 1) * cells; i += 4) {
            const h = heights[j * g1 + i];
            if (h < minH) minH = h;
            if (h > maxH) maxH = h;
          }
        }
        if (maxH < -6) continue; // deep sea bed is never seen through the water
        const east = ci * chunkSize - size / 2;
        const north = cj * chunkSize - size / 2;
        this.chunks.push({
          east,
          north,
          size: chunkSize,
          box: new THREE.Box3(new THREE.Vector3(east, minH - 40, -(north + chunkSize)), new THREE.Vector3(east + chunkSize, maxH + 5, -north)),
          center: new THREE.Vector3(east + chunkSize / 2, (minH + maxH) / 2, -(north + chunkSize / 2)),
        });
      }
    }

    this.levels = LOD_SEGMENTS.map((segments) => {
      const geometry = gridGeometry(segments);
      const attribute = new THREE.InstancedBufferAttribute(new Float32Array(this.chunks.length * 3), 3);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aChunk', attribute);
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      return { geometry, attribute, mesh, count: 0, triangles: geometry.index.count / 3 };
    });
    this._frustum = new THREE.Frustum();
    this._matrix = new THREE.Matrix4();
    this.visibleChunks = 0;
    this.triangles = 0;
  }

  // Chooses the visible chunks and their level of detail for this camera.
  update(camera) {
    this._matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._matrix);
    const levels = this.levels;
    for (let l = 0; l < levels.length; l++) levels[l].count = 0;
    const cam = camera.position;
    let visible = 0;
    let triangles = 0;
    for (let k = 0; k < this.chunks.length; k++) {
      const c = this.chunks[k];
      if (!this._frustum.intersectsBox(c.box)) continue;
      const d = c.center.distanceTo(cam);
      const l = d < LOD_DISTANCE[0] ? 0 : d < LOD_DISTANCE[1] ? 1 : d < LOD_DISTANCE[2] ? 2 : 3;
      const level = levels[l];
      const o = level.count * 3;
      level.attribute.array[o] = c.east;
      level.attribute.array[o + 1] = c.north;
      level.attribute.array[o + 2] = c.size;
      level.count++;
      visible++;
      triangles += level.triangles;
    }
    for (let l = 0; l < levels.length; l++) {
      const level = levels[l];
      level.geometry.instanceCount = level.count;
      level.mesh.visible = level.count > 0;
      if (level.count > 0) {
        level.attribute.clearUpdateRanges();
        level.attribute.addUpdateRange(0, level.count * 3);
        level.attribute.needsUpdate = true;
      }
    }
    this.visibleChunks = visible;
    this.triangles = triangles;
  }
}
