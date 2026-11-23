// The glow of bright things (bloom), made cheaply.
//
// The picture itself is drawn straight to the screen as before (with its smooth edges). For the glow
// the scene is drawn once more into a small buffer (a quarter of the width and height) that keeps
// values above white; what is brighter than the threshold is blurred there, twice, and laid over the
// screen. Measured on the development machine: drawing everything through a full-size buffer cost
// 25-30 ms of the video card per frame, this way costs a few (see docs/report-step2.md).

import * as THREE from 'three';

export const DEFAULT_GLOW = {
  enabled: true,
  strength: 0.55, // how bright the glow is
  radius: 1, // how wide it spreads (1 = as designed)
  threshold: 0.9, // brightness above which a thing glows (1 = pure white)
};

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

// Nine taps of a bell curve along one direction; the first pass also keeps only the bright part.
const BLUR = /* glsl */ `
  uniform sampler2D tSource;
  uniform vec2 uStep; // one texel along the blur direction, times the radius
  uniform float uThreshold; // below zero: take the colour as it is
  varying vec2 vUv;
  vec3 take(vec2 uv) {
    vec3 c = texture2D(tSource, uv).rgb;
    if (uThreshold < 0.0) return c;
    float l = max(c.r, max(c.g, c.b));
    // a soft knee, and no single pixel may blind the whole screen
    return min(c, vec3(6.0)) * smoothstep(uThreshold, uThreshold + 0.35, l);
  }
  void main() {
    vec3 sum = take(vUv) * 0.2270;
    sum += (take(vUv + uStep * 1.3846) + take(vUv - uStep * 1.3846)) * 0.3162;
    sum += (take(vUv + uStep * 3.2308) + take(vUv - uStep * 3.2308)) * 0.0703;
    gl_FragColor = vec4(sum, 1.0);
  }`;

const COMPOSITE = /* glsl */ `
  uniform sampler2D tNear;
  uniform sampler2D tWide;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec3 glow = texture2D(tNear, vUv).rgb * 0.6 + texture2D(tWide, vUv).rgb * 0.8;
    gl_FragColor = vec4(glow * uStrength, 1.0);
  }`;

export function createPost(renderer, scene, camera) {
  const target = (depth) =>
    new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      depthBuffer: depth,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
  const low = target(true); // the scene, small
  const a = target(false);
  const near = target(false); // the tight glow (quarter size)
  const b = target(false);
  const wide = target(false); // the wide halo (eighth size)
  const blur = () =>
    new THREE.ShaderMaterial({
      uniforms: { tSource: { value: null }, uStep: { value: new THREE.Vector2() }, uThreshold: { value: -1 } },
      vertexShader: VERTEX,
      fragmentShader: BLUR,
      depthTest: false,
      depthWrite: false,
    });
  const blurMaterial = blur();
  const composite = new THREE.ShaderMaterial({
    uniforms: { tNear: { value: near.texture }, tWide: { value: wide.texture }, uStrength: { value: 1 } },
    vertexShader: VERTEX,
    fragmentShader: COMPOSITE,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMaterial);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  let width = 0;
  let height = 0;

  const pass = (source, into, stepX, stepY, threshold) => {
    quad.material = blurMaterial;
    blurMaterial.uniforms.tSource.value = source.texture;
    blurMaterial.uniforms.uStep.value.set(stepX, stepY);
    blurMaterial.uniforms.uThreshold.value = threshold;
    renderer.setRenderTarget(into);
    renderer.render(quadScene, quadCamera);
  };

  return {
    // Call after the picture has been drawn to the screen.
    render(glow) {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(8, Math.round(size.x / 4));
      const h = Math.max(8, Math.round(size.y / 4));
      if (w !== width || h !== height) {
        width = w;
        height = h;
        low.setSize(w, h);
        a.setSize(w, h);
        near.setSize(w, h);
        b.setSize(Math.round(w / 2), Math.round(h / 2));
        wide.setSize(Math.round(w / 2), Math.round(h / 2));
      }
      const r = glow.radius;
      // things that never glow (trees, animals: layer 1) are left out of this pass: it only needs what is bright
      camera.layers.disable(1);
      renderer.setRenderTarget(low);
      renderer.render(scene, camera);
      camera.layers.enable(1);
      pass(low, a, r / w, 0, glow.threshold);
      pass(a, near, 0, r / h, -1);
      pass(near, b, (2 * r) / w, 0, -1);
      pass(b, wide, 0, (2 * r) / h, -1);
      renderer.setRenderTarget(null);
      quad.material = composite;
      composite.uniforms.uStrength.value = glow.strength;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(quadScene, quadCamera);
      renderer.autoClear = auto;
    },
  };
}
