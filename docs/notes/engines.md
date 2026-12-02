# Render engines: research notes

Cut-off date: 16.11.2026. Author: research agent. This is a working note for `docs/research.md` and `docs/adr-0001-stack.md`, not a decision.

Rule of the note: every claim has a link or the mark "measured". Where the source is secondary or I could not open the primary source, it says so.

## 0. How it was measured

All numbers marked "measured" were obtained on 16.11.2026 on this machine (Node 26.12.1, npm 11.6.4).

- Versions, licenses, package size: `npm view <pkg> version dist.unpackedSize license time.modified`.
- The packages were installed into a temporary folder: `npm i --ignore-scripts three@0.187.0 playcanvas@2.24.1 @babylonjs/core@9.37.0 @babylonjs/lite@1.39.3 ogl@1.0.11 twgl.js@7.0.0 regl@2.1.1 picogl@0.17.9 wgpu-matrix@3.4.2 gl-matrix@3.4.4 webgpu-utils@2.1.1 esbuild`. Nothing was installed globally, the temporary folder was deleted.
- Build: esbuild 0.28.2, `bundle: true, minify: true, format: 'esm', target: 'es2022', platform: 'browser', legalComments: 'none'`, one output file (dynamic imports end up in the same file).
- Compression: `node:zlib` — `gzipSync(level 9)` and `brotliCompressSync(quality 11)`. For the two large wasm files (Godot) brotli was computed with quality 9, this is marked.
- Units: 1 KB = 1024 bytes, 1 MB = 1024 KB.
- Ready-made files from a CDN were downloaded with `fetch` in Node and measured the same way.

Test input files (plain JS):

- "minimal scene" — renderer, scene, camera, one cube with a standard material, one light source, a frame loop;
- "simulator scene" (three.js only) — the same plus `InstancedMesh` of 5000, `BatchedMesh`, `LOD`, fog, a custom shader material, `PlaneGeometry` 64×64, render to texture, `GLTFLoader` + `KTX2Loader` + `MeshoptDecoder`;
- "everything" — `export * from '<pkg>'`.

Cross-check with someone else's measurement: the independent WebGPU Engine Bench report (generated 13.11.2026, the same engine versions) gives very close numbers for the minimal scene — see section 6. Source: https://endel.github.io/webgpu-webgl-benchmarks/

## Summary table (everything measured, except the "WebGPU status" column)

| Option | Version | Minimal scene, gzip / brotli | "Everything", gzip / brotli | WebGPU | License |
|---|---|---|---|---|---|
| three.js, `WebGLRenderer` | 0.187.0 (r187) | 132.3 / 108.4 KB | 186.4 / 151.9 KB | no (WebGL2 only) | MIT |
| three.js, `WebGPURenderer` + TSL | 0.187.0 (r187) | 217.0 / 176.5 KB | 303.9 / 243.6 KB | yes, with automatic fallback to WebGL2; the authors themselves call it "experimental" | MIT |
| PlayCanvas engine, `AppBase` | 2.24.1 | 271.7 / 207.0 KB (WebGL2 only), 290.5 / 222.3 KB (WebGPU + WebGL2) | 729.5 / 565.5 KB | yes, both devices in one API | MIT |
| Babylon.js, deep imports | 9.37.0 | 340.7 / 260.7 KB (WebGL), 410.1 / 314.4 KB (WebGPU) | 1855.2 / 1341.5 KB (UMD `babylon.js`: 1886.6 / 1324.2 KB) | yes, the port is declared complete | Apache-2.0 |
| Babylon Lite | 1.39.3 | 16.3 / 14.5 KB | not measured | WebGPU only, no fallback to WebGL | Apache-2.0 |
| OGL | 1.0.11 | 14.3 / 12.0 KB | 38.1 / 32.5 KB | no | Unlicense |
| TWGL | 7.0.0 | 14.6 / 12.4 KB | 24.0 / 20.4 KB | no | MIT |
| PicoGL | 0.17.9 | — | 15.8 / 13.3 KB | no | MIT |
| regl | 2.1.1 | — | 27.9 / 24.5 KB | no | MIT |
| Own renderer on WebGL2 / WebGPU | — | 0 KB of library (+ math 11–13 KB gzip) | — | by choice | own |
| Bevy (wasm), official example `3d_scene` | 0.20.1 | 7.22 MB gzip / 4.99 MB brotli | — | yes, but a separate build | MIT / Apache-2.0 |
| Godot (wasm), official demo | 4.7.1 | 9.68 MB gzip / 7.63 MB brotli (q9), not counting `.pck` | — | no, WebGL2 only | MIT |
| Unity Web, empty project | 6000.6 | 3.3–7.5 MB brotli (other people's measurements) | — | yes, off by default | proprietary |

The goal from the brief is an engine and code up to 1 MB gzip without assets. three.js and PlayCanvas fit in it with room to spare, Babylon.js barely, Bevy, Godot and Unity do not fit.

---

## 1. Three.js

### Version and license

- Current version in npm: `0.187.0`, modified 30.10.2026, MIT license, unpacked package 21.0 MB. Measured: `npm view three version dist.unpackedSize license time.modified`.
- Release r187 was published on 30 October. Source: https://github.com/mrdoob/three.js/releases
- The sources are in JavaScript (84% JS by GitHub statistics). Measured: `https://api.github.com/repos/mrdoob/three.js/languages`. We do not need TypeScript in our code.

### How the build is organised in r187

Measured: `ls node_modules/three/build` and `grep "from './"` over the files.

| File | Size, bytes | Imports |
|---|---|---|
| `three.core.js` | 1 474 799 | — |
| `three.module.js` (WebGLRenderer) | 658 900 | `three.core.js` |
| `three.tsl.js` | 1 065 544 | `three.core.js` |
| `three.webgpu.js` (WebGPURenderer) | 1 350 894 | `three.core.js`, `three.tsl.js` |
| `three.webgpu.nodes.js` | 2 390 925 | `three.core.js` |

An important finding: **the npm package no longer has ready-made `*.min.js`**. They existed up to and including 0.185.0, in 0.186.0 and 0.187.0 they are gone. Measured: `https://unpkg.com/three@0.185.0/build/three.module.min.js` returns 200, for 0.186.0 and 0.187.0 — 404. jsDelivr at `…/three@0.187.0/build/three.module.min.js` serves a file that it minifies on the fly (in the file header: "Minified by jsDelivr using Terser v5.48.0"). So we have to minify with our own build.

### Sizes (measured)

Ready-made files, r187, jsDelivr minification (Terser):

| File | raw | gzip | brotli |
|---|---|---|---|
| `three.core.min.js` | 412.2 KB | 103.5 KB | 83.2 KB |
| `three.module.min.js` | 383.0 KB | 87.7 KB | 72.3 KB |
| `three.tsl.min.js` | 367.1 KB | 91.4 KB | 75.1 KB |
| `three.webgpu.min.js` | 480.3 KB | 120.7 KB | 98.2 KB |
| **Total WebGL** (core + module) | 795.2 KB | **191.2 KB** | **155.5 KB** |
| **Total WebGPU** (core + tsl + webgpu) | 1259.6 KB | **315.6 KB** | **256.5 KB** |

For comparison, the official min files of r180 (unpkg): core 98.5 KB gzip, module 77.3 KB gzip, webgpu 156.1 KB gzip (at that time TSL was inside `three.webgpu.min.js`). `three.module.min.js` grows from version to version: r180 77.3 → r182 82.6 → r183 83.4 → r184 84.8 → r185 84.9 → r187 87.7 KB gzip.

Own esbuild build:

| Input | raw | gzip | brotli |
|---|---|---|---|
| WebGL, everything (`export * from 'three'`) | 731.1 KB | 186.4 KB | 151.9 KB |
| WebGL, minimal scene | 525.8 KB | 132.3 KB | 108.4 KB |
| WebGL, simulator scene without loaders | 551.2 KB | 138.4 KB | 113.4 KB |
| WebGL, simulator scene + GLTFLoader + KTX2Loader + MeshoptDecoder | 715.4 KB | 190.7 KB | 156.8 KB |
| WebGPU, everything (`three/webgpu` + `three/tsl`) | 1103.5 KB | 303.9 KB | 243.6 KB |
| WebGPU, minimal scene | 799.0 KB | 217.0 KB | 176.5 KB |
| WebGPU, simulator scene + loaders | 1133.7 KB | 304.1 KB | 246.0 KB |

Decoders loaded on demand from `examples/jsm/libs` (measured):

| File | raw | gzip | brotli |
|---|---|---|---|
| `basis/basis_transcoder.wasm` (needed for KTX2) | 515.0 KB | 241.7 KB | 198.8 KB |
| `basis/basis_transcoder.js` | 56.2 KB | 14.8 KB | 13.4 KB |
| `meshopt_decoder.module.js` (wasm inside) | 28.6 KB | 7.6 KB | 6.8 KB |
| `draco/draco_decoder.wasm` | 279.0 KB | 86.4 KB | 64.6 KB |

Conclusion from the numbers: Meshopt is almost free (7.6 KB), Draco is 11 times heavier, and KTX2 pulls in 256 KB gzip of transcoder — a quarter of the step 1 budget.

### The reality of tree-shaking

- The minimal scene on WebGL is 132.3 KB gzip against 186.4 KB for "everything", so about 29% is cut out. Importing from `three/src/Three.js` instead of the ready build does not change the result: 138.1 KB gzip. Measured.
- On WebGPU the minimal scene is 217.0 KB gzip out of 303.9 KB, and the "simulator scene" already weighs as much as the whole library (304.1 KB). Measured.
- The reason: in the package's `package.json` there is `"sideEffects": ["./src/nodes/**/*"]`, and the renderer statically pulls in its shader chunks and materials. Measured: `grep sideEffects node_modules/three/package.json`.
- The authors improve this step by step: r186 — "Remove top-level side effects for better tree-shaking" (TSL), r187 — "Improve tree-shaking of unused classes". Source: https://github.com/mrdoob/three.js/releases
- The practical floor: about **130 KB gzip** for WebGL and about **215 KB gzip** for WebGPU.

### WebGPURenderer, fallback to WebGL2, TSL

The source of all quotes in this block: https://threejs.org/manual/pages/webgpurenderer.html (the old address `…/manual/en/webgpurenderer.html` returns 404).

- The import changes: `import * as THREE from 'three/webgpu'`, the shader language is `three/tsl`.
- Automatic fallback: "If a device/browser doesn't support WebGPU, the renderer can automatically fall back to using a WebGL 2 backend." To force it — `new WebGPURenderer({ forceWebGL: true })`.
- Initialization is asynchronous: you need `setAnimationLoop()` or `await renderer.init()`.
- TSL: the shader is written in JavaScript and translated to WGSL or GLSL for the available backend. Details: https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language
- **Old shaders do not work**: "Custom materials based on `ShaderMaterial`, `RawShaderMaterial` and modifications of built-in materials via `onBeforeCompile()` are not supported in `WebGPURenderer`." The ocean, clouds and terrain will have to be written in TSL, ready-made GLSL from articles will not do.
- The old `EffectComposer` does not work either, post-processing is in TSL.
- Status: "The renderer itself is still in an experimental state although its maturity level has been greatly improved in the last years. Still, depending on your application and scene setup, you will encounter missing features or a better performance with `WebGLRenderer`."
- About the old renderer: "`WebGLRenderer` is still maintained and the recommended choice for pure WebGL 2 applications", but no major new features are planned for it.

Recent changes: r187 — parallel pipeline building in `compileAsync()`, the fix "Fix shader reuse for instanced meshes"; r186 — `compileComputeAsync()`, `DirectRenderPipeline`; r185 — WebXR on WebGPU. Source: https://github.com/mrdoob/three.js/releases

A known weakness of WebGPURenderer is many separate draw calls:

- the maintainer Mugen87 confirms "a distinct performance issue in `WebGPURenderer`" for scenes with a large number of draw calls and advises instancing and batching. Source: https://discourse.threejs.org/t/webgpu-performance-issue/87939 and https://github.com/mrdoob/three.js/issues/30560
- in the same discussion (r181, MacBook M4 Pro, Chrome): 10 000 cubes — 130 fps on WebGLRenderer, 60 fps on WebGPU, 14 fps on `forceWebGL`;
- in the report of 13.11.2026 (r187): the classic WebGLRenderer holds 9000 moving objects at 60 fps, WebGPURenderer — 2800. Source: https://endel.github.io/webgpu-webgl-benchmarks/

### InstancedMesh, BatchedMesh, LOD

- `InstancedMesh` — one draw call per geometry + material. Source: https://threejs.org/docs/pages/InstancedMesh.html
- `BatchedMesh` — many different geometries with one material in one batch; there is per-object frustum culling (`perObjectFrustumCulled`, on by default), sorting (`sortObjects`), swapping the geometry of an instance through `setGeometryIdAt()` (LOD can be built on this). Limitation: the first geometry sets the attribute format, negative scale is not supported. Source: https://threejs.org/docs/pages/BatchedMesh.html
- In the WebGL build `BatchedMesh` relies on the `WEBGL_multi_draw` extension. Measured: `grep WEBGL_multi_draw build/three.module.js` — 4 occurrences.
- `LOD` — discrete levels by distance. Source: https://threejs.org/docs/pages/LOD.html
- There is no ready terrain LOD (CDLOD, clipmaps) in the core — we have to write it ourselves.

---

## 2. PlayCanvas engine

### Version and license

- npm: `playcanvas@2.24.1`, MIT license, unpacked package 66.4 MB. Measured: `npm view playcanvas …`.
- Releases: v2.24.1 — 12 November, v2.24.0 — 9 November, v2.23.0 — 1 October. Source: https://github.com/playcanvas/engine/releases
- The engine sources are 100% JavaScript (types through JSDoc). Measured: `https://api.github.com/repos/playcanvas/engine/languages`. 17.3 thousand stars, the last commit on the cut-off day.
- The engine works without the editor: `npm install playcanvas` or an import map from a CDN. Source: https://github.com/playcanvas/engine and https://developer.playcanvas.com/user-manual/engine/standalone/

### WebGPU

- README: the engine is "built on WebGPU and WebGL2". Source: https://github.com/playcanvas/engine
- The device is chosen from a list with a fallback order: `createGraphicsDevice(canvas, { deviceTypes: ['webgpu', 'webgl2'] })`. Verified by building a test scene (it built and gave 290.5 KB gzip).
- Recent work specifically on WebGPU: v2.23.0 — "Store mesh instance matrices in a persistent storage buffer on WebGPU", "Retain WebGPU render pipelines between draws"; v2.24.0 — `ComputePass`, volume textures on WebGPU. Source: https://github.com/playcanvas/engine/releases
- The engine shaders exist in two variants, GLSL and WGSL; our own shader for both backends would have to be written twice (the instancing documentation gives examples in both languages). Source: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/hardware-instancing/
- I did not find an explicit statement "WebGPU is on by default" in the releases.

### Sizes (measured)

| Input | raw | gzip | brotli |
|---|---|---|---|
| Ready-made `build/playcanvas.min.mjs` | 2826.2 KB | 734.6 KB | 569.7 KB |
| esbuild, "everything" | 2788.5 KB | 729.5 KB | 565.5 KB |
| Minimal scene through `Application` | 2088.0 KB | 546.7 KB | 421.7 KB |
| Minimal scene through `AppBase`, WebGL2 only | 1037.3 KB | 271.7 KB | 207.0 KB |
| Minimal scene through `AppBase`, WebGPU + WebGL2 | 1116.6 KB | 290.5 KB | 222.3 KB |

Someone else's measurement of the same versions: minimal scene 283.5 KB gzip, "realistic" (glTF, animation, shadows, bloom) 351.8 KB gzip. Source: https://endel.github.io/webgpu-webgl-benchmarks/

### Tree-shaking with the ESM build

- In `package.json`: `"module": "build/playcanvas/src/index.js"`, `"sideEffects": false`. Measured: `grep` over `node_modules/playcanvas/package.json`.
- It works, but only if we give up the `Application` class: it registers all the component systems, and the scene weighs 546.7 KB gzip. With `AppBase` + `AppOptions` and three systems (`render`, `camera`, `light`) — 271.7 KB. A difference of two times. Measured.
- The official guide confirms the mechanics: the size is determined by what is passed to `AppOptions`; you must import from `playcanvas`, not from the ready files in `build/`; passing the whole namespace as a value makes esbuild keep the whole engine. Source: https://developer.playcanvas.com/user-manual/engine/bundle-size/
- The floor is higher than three.js: about **270 KB gzip** against 130.

### Instancing, batching, LOD

- Instancing: `meshInstance.setInstancing(vertexBuffer)`, a matrix per instance, you can use your own compact format. Limitation: "all instances are submitted for rendering by the GPU with no camera frustum culling taking place" — there is no per-instance culling. Source: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/hardware-instancing/
- Batching: the classes `BatchManager`, `BatchGroup`, `Batch`. Source: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/batching/ ; the presence of the classes is measured: `grep "class Batch" build/playcanvas.d.ts`.
- The types include `setIndirect` and `setMultiDraw` (indirect and multi draw). Measured: `grep` over `build/playcanvas.d.ts`.
- There is no ready LOD class for ordinary meshes: `playcanvas.d.ts` has no class with `Lod` in its name, and there is no LOD page in the guide (404). Measured: `grep` and a request to `https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/level-of-detail/`. LOD for trees and terrain is written by hand.

---

## 3. Babylon.js

### Version and license

- npm: `@babylonjs/core@9.37.0` (ES modules) and `babylonjs@9.37.0` (UMD), both Apache-2.0, modified 16.11.2026. Unpacked size: 73.9 MB and 117.4 MB. Measured: `npm view …`.
- Babylon.js 9.0 was released on 26.03.2026. Source: https://blogs.windows.com/blog/2026/03/26/announcing-babylon-js-9-0/
- The sources are in TypeScript (89%), npm holds compiled JS — this fits our rule. Measured: `https://api.github.com/repos/BabylonJS/Babylon.js/languages`.

### Sizes (measured)

| Input | raw | gzip | brotli |
|---|---|---|---|
| UMD `babylon.js` (`unpkg.com/babylonjs@9.37.0/babylon.js`) | 8702.9 KB | 1886.6 KB | 1324.2 KB |
| ES, "everything" (`export * from '@babylonjs/core'`) | 8259.8 KB | 1855.2 KB | 1341.5 KB |
| Minimal scene, import from the root of `@babylonjs/core` | 7595.0 KB | 1726.8 KB | 1229.7 KB |
| Minimal scene, deep imports, `Engine` (WebGL) | 1461.2 KB | 340.7 KB | 260.7 KB |
| Minimal scene, deep imports, `WebGPUEngine` | 1746.0 KB | 410.1 KB | 314.4 KB |

- Importing from the package root kills tree-shaking: 1726.8 KB gzip against 340.7 KB with deep imports, a 5 times difference. Measured.
- The documentation says the same: "if you import directly from index, all the imports will be followed and included in your packages", you must import "only from the modules you need". Source: https://doc.babylonjs.com/setup/frameworkPackages/es6Support
- The reason is modules with side effects; `package.json` has a long `sideEffects` list (shaders `Shaders/**`, `ShadersWGSL/**` and others). Measured: `grep sideEffects node_modules/@babylonjs/core/package.json`.
- Someone else's measurement (Babylon.js 9.36.0): the minimal scene is 355.8 KB gzip in the first file and 508.8 KB gzip with all the lazily loaded pieces (60 files); the "realistic" one is 1009.8 KB gzip (337 files); time to first frame 358 ms against 61–95 ms for the others. Source: https://endel.github.io/webgpu-webgl-benchmarks/

Babylon.js is the heaviest of the three: at least 2.6 times more than three.js, and a realistic scene eats the whole step 1 budget.

### WebGPU

- "Besides a few exceptions, all features are available both in WebGPU and WebGL". The exceptions: point size, the triangle fan and line loop modes, and WebXR on WebGPU is experimental. Source: https://doc.babylonjs.com/setup/support/webGPU/webGPUStatus
- `Engine` (WebGL) and `WebGPUEngine` are different classes. The choice by hardware capabilities is made by the helper `EngineFactory.CreateAsync` ("Helper class to create the best engine depending on the current hardware"). Measured: `node_modules/@babylonjs/core/Engines/engineFactory.d.ts`. I did not measure a bundle with both branches separately; a single `WebGPUEngine` branch is already 410 KB gzip.

### Instancing and LOD

- There are `InstancedMesh`, thin instances (`thinInstanceMesh`), levels of detail (`meshLODLevel`, `addLODLevel`). Measured: `ls node_modules/@babylonjs/core/Meshes`.

### Babylon Lite (new, June 2026)

- Announcement 17.06.2026: "a WebGPU-exclusive, tree-shakable, data-oriented renderer", "WebGPU exclusive. Zero WebGL fallback.", "Lite is young and the API will keep evolving". Source: https://forum.babylonjs.com/t/introducing-babylon-lite/63648 ; repository https://github.com/BabylonJS/Babylon-Lite ; documentation https://doc.babylonjs.com/lite/
- npm: `@babylonjs/lite@1.39.3`, Apache-2.0, `"sideEffects": false`. Measured: `npm view`, `grep`.
- Minimal scene: **43.7 KB raw / 16.3 KB gzip / 14.5 KB brotli**. Measured. Someone else's measurement: 16.2 KB gzip in the first file, 48.4 KB gzip with all the lazily loaded pieces.
- Weak points from the report of 13.11.2026: ordinary meshes are not frustum culled at all (100 000 meshes did not finish drawing, 20 000 once crashed the GPU process); the fast path is only thin instances with culling on the GPU. Source: https://endel.github.io/webgpu-webgl-benchmarks/
- Conclusion: it does not fit as the main engine — there is no fallback to WebGL2 (see section 4, for those who have no WebGPU), and the project is half a year old.

---

## 4. Thin libraries and our own minimal renderer

### Libraries (measured)

| Library | Version, last publication | License | Whole package: raw / gzip / brotli | Minimal use, gzip | Notes |
|---|---|---|---|---|---|
| Plain WebGL2 | — | — | 0 | 0 | all the code is our own |
| TWGL | 7.0.0, 07.2025 | MIT | 78.4 / 24.0 / 20.4 KB (esbuild); `twgl-full.min.js` 103.6 / 28.9 / 24.1 KB | 14.6 KB | a helper over WebGL1/2, not an engine: no scene, camera, culling. The repository is alive (commit 10.2026) |
| OGL | 1.0.11, 01.2025 | **Unlicense** | 129.6 / 38.1 / 32.5 KB | 14.3 KB | a mini engine: scene, camera, meshes, programs; README: "the API shares many similarities with ThreeJS… comes with much fewer features". Last commit 04.2025 |
| regl | 2.1.1 | MIT | `regl.min.js` 84.6 / 27.9 / 24.5 KB | — | a functional wrapper; the package README has no mention of WebGL 2 (measured: `grep -c -i -E "webgl ?2" README.md` gives 0) |
| PicoGL | 0.17.9, 06.2022 | MIT | `picogl.min.js` 66.2 / 15.8 / 13.3 KB | — | WebGL2 only; last commit 01.2023, essentially abandoned |
| wgpu-matrix (math) | 3.4.2 | MIT | 39.1 / 11.4 / 8.7 KB | 11.4 KB (does not tree-shake) | — |
| gl-matrix (math) | 3.4.4 | MIT | 52.6 / 13.4 / 10.5 KB | — | — |
| webgpu-utils | 2.1.1 | MIT | 226.1 / 47.2 / 39.5 KB | — | a helper over plain WebGPU |

Sources of versions and licenses: `npm view <pkg> version license time.modified`; repository activity: `https://api.github.com/repos/<owner>/<repo>` (the `pushed_at` field). Repositories: https://github.com/greggman/twgl.js , https://github.com/oframe/ogl , https://github.com/regl-project/regl , https://github.com/tsherif/picogl.js , https://github.com/greggman/webgpu-utils

About the OGL license: the project rule allows MIT, BSD, Apache and CC0. Unlicense is a dedication to the public domain, close in meaning to CC0, but it is not on the list. If we take OGL, we need Ross's decision.

### Plain WebGPU: who supports it at the end of 2026

Main source: https://github.com/gpuweb/gpuweb/wiki/Implementation-Status

| Browser | Enabled by default | Not enabled |
|---|---|---|
| Chrome / Edge (Dawn) | Windows x86/x64, macOS, ChromeOS — from version 113; Android 12+ on ARM, Qualcomm, Intel — from 121; Android 16+ on Imagination — from 139; Linux on Intel Gen12+ — from 144; Linux on NVIDIA (driver 535.183.01+, Wayland) — from 147 | Windows ARM64 (behind a flag); the rest of Linux (behind a flag); Samsung Xclipse and other Android |
| Firefox (wgpu) | Windows — from 141; macOS 26+ — from 145; all macOS versions — from 147 | Linux — Nightly only ("expects to ship in 2026"); Android — behind a flag |
| Safari | macOS Tahoe 26, iOS 26, iPadOS 26, visionOS 26 — Safari 26 | everything older than Safari 26 |

- Confirmation from Google (25.11.2025): https://web.dev/blog/webgpu-supported-major-browsers
- Share of users by caniuse: 88.63% (86.83% full + 1.8% partial support). Source: https://caniuse.com/webgpu . Note: caniuse shows Firefox as "disabled by default" in all versions, which disagrees with the gpuweb table and with the web.dev article; I trust the latter two.
- I found no confirmation that Firefox enabled WebGPU on Linux or Android.
- Compatibility mode: `requestAdapter({ featureLevel: 'compatibility' })` — a cut-down WebGPU on top of OpenGL ES 3.1 and Direct3D 11. Source: https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter
- In Chrome on Windows WebGPU runs on top of Direct3D 12. Source: https://web.dev/blog/webgpu-supported-major-browsers

Conclusion: about every ninth visitor does not have WebGPU (Firefox on Linux and Android, part of Linux and Android in Chrome, Safari before 26). A game of the "open a link and play" kind must have a path to WebGL2. For our own renderer this means one of two things: write only for WebGL2, or write two backends and shaders in two languages (GLSL and WGSL).

For Ross's laptop (Windows, Chrome or Edge, Iris Xe) WebGPU is available — this follows from the table above, I did not check on the machine itself.

---

## 5. The whole game in WASM

### Rust + Bevy / wgpu

- Versions: Bevy 0.20.1 (updated 28.10.2026), wgpu 30.0.2 (12.11.2026). Measured: `https://crates.io/api/v1/crates/bevy` and `…/wgpu`.
- wgpu "runs natively on Vulkan, Metal, D3D12, and OpenGL; and on top of WebGL2 and WebGPU on wasm"; WebGL2 is marked "Downlevel/Best Effort Support"; license MIT / Apache-2.0. Source: https://github.com/gfx-rs/wgpu
- In Bevy the backend is chosen at build time: "builds with the `webgpu` feature enabled won't be able to run on browsers that don't support WebGPU". That is, a fallback needs **two separate wasm builds**. Source: https://github.com/bevyengine/bevy/blob/main/examples/README.md

Sizes of the official Bevy web examples (measured: `wasm_example_bg.wasm.gz` was downloaded from `bevy-webgl2-examples.pages.dev` and `bevy-webgpu-examples.pages.dev`, the addresses were taken from the pages https://bevy.org/examples/3d-rendering/3d-scene/ and https://bevy.org/examples-webgpu/3d-rendering/3d-scene/ ):

| Example | wasm raw | as served by the site (gzip) | gzip -9 | brotli q11 |
|---|---|---|---|---|
| `3d_scene`, WebGL2 | 22.83 MB | 7.22 MB | 7.32 MB | 4.99 MB |
| `3d_scene`, WebGPU | 22.92 MB | 7.26 MB | 7.35 MB | 5.02 MB |
| `many_cubes`, WebGL2 | 22.89 MB | 7.25 MB | 7.34 MB | 5.01 MB |
| `sprite` (2D), WebGL2 | 22.83 MB | 7.22 MB | 7.31 MB | 4.99 MB |

Plus the JS glue `wasm_example.js`: 114.0 KB raw / 17.2 KB gzip (WebGL2), 169.5 / 25.5 KB (WebGPU). Measured.

- A 2D sprite and a 3D scene weigh the same: the whole engine goes into the wasm, the content of the scene hardly matters.
- A caveat: the official examples are built with the default feature set and, apparently, without size optimisation. The authors' own table (July 2022, "a small project with a basic 3d model and two lights", uncompressed wasm): 13.0 MB by default without wasm-opt, 8.5 MB with wasm-opt, 4.8 MB with `opt-level = "z"` + fat LTO + `codegen-units = 1` + wasm-opt. Source: https://github.com/bevyengine/bevy/blob/main/examples/README.md
- An old measurement from the tracker (2022): `3d_scene` — 14 MB wasm, 3.6 MB gzip. Source: https://github.com/bevyengine/bevy/issues/4555
- I found no recent published measurements of Bevy start-up time in the browser. Honestly: there is no number.

Estimate: even with aggressive optimisation this is 1.5–3 MB compressed (my extrapolation from the 2022 table, not a measurement), and "out of the box" — 5–7 MB. The step 1 budget is exceeded 2–7 times.

### Godot 4

Sizes of the official web demo `3d/platformer` from https://godotengine.github.io/godot-demo-projects/3d/platformer/ (measured; the engine version in the binary is `4.7.1.stable.official`, found by searching for the string in the wasm):

| File | raw | gzip -9 | brotli q9 |
|---|---|---|---|
| `index.wasm` (engine) | 37.68 MB | 9.68 MB | 7.63 MB |
| `index.pck` (demo data) | 1.04 MB | 0.87 MB | 0.85 MB |
| `index.js` | 273.3 KB | 67.3 KB | 58.5 KB |
| **Total** | 39.0 MB | **≈ 10.6 MB** | **≈ 8.5 MB** |

- The official estimate for 4.3: "the 4.3 release Web build .wasm is around 40 MB uncompressed, and 5 MB compressed with Brotli". Source: https://godotengine.org/article/progress-report-web-export-in-4-3/ . My brotli number for 4.7.1 is higher (7.63 MB at quality 9); I did not look into the reason for the difference.
- WebGL2 only: "Godot 4 can only target WebGL 2.0 (using the Compatibility rendering method)", "Godot currently does not support WebGPU".
- Threads: since 4.3 single-threaded export is "the preferred and now default way". `SharedArrayBuffer` is needed only with "Use Threads", and then the server must send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.
- C#: "Projects written in C# using Godot 4 currently cannot be exported to the web."
- Safari: "Safari has several issues with WebGL 2.0 support that other browsers don't have."
- gzip compresses the wasm "down to around a quarter of its original size" — this matches my measurement (9.68 of 37.68 MB).
- The source of the five items above: https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html

Result: about 10 MB gzip for an empty engine is the whole step 1 budget together with assets (10 MB), before the first line of the game.

### Unity Web

- Measurements by Aras Pranckevicius on Unity 6.0.23 (October 2024), brotli: the unchanged 3D URP template — 10.7 MB (3.7 MB data, 6.9 MB code); after switching off everything unnecessary in an empty project — 2.0 MB. Source: https://gist.github.com/aras-p/740c2d4f9977ce92b7de72b1394dd365 (copy: https://gist.github.com/unitycoder/af73b5bb43f3ee320df49a959df6f3b6 )
- A table by version for a small test project (the server is set up for Brotli), Unity 6000.6.0f1: built-in pipeline + WebGL2 — 3.76 MB, minimal size — 3.29 MB, URP + WebGL2 — 7.52 MB, URP + WebGPU — 7.31 MB. Source: https://github.com/JohannesDeml/UnityWebGL-LoadingTest
- Memory: an empty Unity 6000.0.41f1 build takes about 200 MB in the browser. Source: https://discussions.unity.com/t/web-build-memory-consumption-on-unity-6/1613334 (the number is from search results, I did not read the whole page).
- WebGPU: by secondary sources, since Unity 6.6 (01.09.2026) WebGPU is no longer experimental, but WebGL2 stays the default. Source: https://alternativeto.net/news/2026/9/unity-6-6-adds-webgpu-build-analysis-and-coreclr-prep/ (I did not check the Unity primary source).
- I found no recent published Unity 6 load times in seconds.
- Unity is proprietary and not on JavaScript — this directly contradicts Ross's decision on the language.

### Conclusion for the section

| Option | Compressed weight of an empty engine | How many times more than three.js WebGL (132 KB gzip) |
|---|---|---|
| Bevy, as in the official examples | 5.0 MB brotli / 7.2 MB gzip | 55 times |
| Godot 4.7.1 | 8.5 MB brotli (q9) / 10.6 MB gzip | 80 times |
| Unity 6, minimum after manual cleaning | 2.0–3.3 MB brotli | 15–25 times |

The expected rejection is confirmed by numbers. Targeted WASM (world generation in a worker) is not affected by this conclusion.

---

## 6. Performance on integrated Intel graphics (Iris Xe)

### What is missing

I did not find a published comparison of three.js, PlayCanvas and Babylon.js specifically on Iris Xe. Everything below is measurements on other hardware or separate observations. The final answer will come only from our benchmark on Ross's laptop.

### The most useful comparison: WebGPU Engine Bench (13.11.2026)

Source: https://endel.github.io/webgpu-webgl-benchmarks/ (repository https://github.com/endel/webgpu-webgl-benchmarks ). The data was taken from the JSON embedded in the page (the `DATA` field).

- Hardware: Apple M1 Pro. Browsers: Chrome 155, Safari 26.6.2. **This is not Intel**, so carry the orders of magnitude over carefully.
- Versions: three.js r187 (both renderers), PlayCanvas 2.24.1, Babylon.js 9.36.0, Babylon Lite 1.39.3, PixiJS 3D 0.1.0.
- Conditions: the same geometry, light and camera, 1920×1080, MSAA 4×, ACES tone mapping.

What matters for us:

| Question | Result |
|---|---|
| How many moving objects "one node per object" hold 60 fps (Chrome, WebGPU) | PlayCanvas ≈ 10 100, three.js WebGPURenderer 2800, Babylon Lite 2500, Babylon.js 2200 |
| The same on WebGL2 | three.js WebGLRenderer 9000 (against 2800 on WebGPU), Babylon.js 3900 (against 2200); PlayCanvas roughly the same on both |
| Through instancing or batching | all engines hold 88 000–160 000 objects; "Instancing still makes the engine choice almost irrelevant" |
| Large world: 2000 objects in the frame, the world grows from 20 000 to 100 000 | three.js 14 → 29 ms, Babylon.js 30 → 67 ms, PlayCanvas 4.7 → 19 ms; with the "static path" (in three.js this is `BatchedMesh`, in PlayCanvas and Babylon.js — instancing by cells by hand) — 5–9 ms |
| Creating and deleting 20 objects out of 2000 every frame | PlayCanvas 9.3 ms, three.js 12 ms, Babylon.js 29 ms; the worst single frame is 77 ms for three.js WebGPURenderer, 12 ms for the classic WebGLRenderer |
| Time to first frame (a cube) | Babylon.js 358 ms, the others 61–95 ms |
| Size of the minimal scene, brotli | three.js WebGL 104 KB, three.js WebGPU 172 KB, PlayCanvas 217 KB, Babylon.js 422 KB |

The main conclusion of the report: "WebGPU is still not automatically faster". The gain of WebGPU is where WebGL2 cannot do it at all: compute shaders and clustered lighting.

The previous version of the same report (r186, PlayCanvas 2.22.2, Babylon.js 9.26.0) gave the same picture: 5000 separate meshes — 12 ms CPU for PlayCanvas, 24 ms for Babylon.js, 29 ms for three.js. Source: https://github.com/mvaligursky/webgpu-webgl-benchmarks (a fork of the report published by a PlayCanvas developer; the author's affiliation with PlayCanvas is my own knowledge, it is not stated on the page).

### Other measurements

- ICS MEDIA, three.js r176: on separate meshes WebGL is about 4 times faster than WebGPU; on instances WebGL is also ahead (62 751 cubes against 31 248). Source: https://ics.media/en/entry/250501/ (numbers from search results).
- An ACM article on a WebGPU engine, one scene on a machine with Iris Xe: three.js on WebGL — 38.05 ms per frame, on WebGPU — 33.10 ms. Source: https://dl.acm.org/doi/10.1145/3746237.3746305 (numbers from search results, the ACM site returns 403, the full text was not checked).
- The Intel guide for Xe-LP: draw calls go from the CPU to the GPU and become a bottleneck with a large number of objects. Source: https://www.intel.com/content/www/us/en/developer/articles/guide/lp-api-developer-optimization-guide.html (wording from search results).
- The Babylon.js forum, Intel UHD: the scene was limited by pixel fill rate — shrinking the window cured the drop. Source: https://forum.babylonjs.com/t/need-ideas-on-optimizing-simple-scene-for-intel-uhd/58428 (from search results).

### What this means for our scene (my conclusion, not a measurement)

- Our scene has few object types and many repeats: terrain chunks (tens of calls), 5000 trees as instances (1–3 calls), a cloud layer (1 full-screen pass), the aircraft (10–20 calls). That is hundreds of draw calls, not thousands. The per-object difference between engines will hardly show here.
- On Iris Xe at 1080p the bottleneck will most likely be not the CPU but the pixel load: clouds, ocean, MSAA, transparent overdraw. So the cost of shaders and the resolution matter more than the choice of engine.
- Integrated graphics memory is shared with the system (a well-known fact, no link): textures and buffers count against the same 16 GB.

### Pitfalls

1. **A laptop with two video cards: Chrome takes the integrated one.**
   - "Chrome does not support using multiple GPU adapters simultaneously", so "the powerPreference option doesn't have any impact when calling requestAdapter()" (chromium ticket 329211593). To force the discrete card: `chrome://flags/#force-high-performance-gpu`. Source: https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips
   - MDN describes choosing the discrete card on request only for macOS: "On Chrome running on dual-GPU macOS devices…". There is nothing about Windows. Source: https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter
   - For WebGL the hint `powerPreference: 'high-performance'` in Chrome on Windows reportedly does not work either. Source: https://discourse.threejs.org/t/powerpreference-issues/27706 (from search results, there is no recent authoritative confirmation).
   - Conclusion for us: we cannot count on the MX450, the goal "60 fps on Iris Xe" is set correctly. We set the hint anyway — it does no harm.
2. **Checking what the render actually runs on.** Open `chrome://gpu`, it should say "WebGPU: Hardware accelerated". Source: https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips . The benchmark page must print the adapter name itself (`WEBGL_debug_renderer_info` for WebGL, `adapter.info` for WebGPU), so that Ross can see whether it is Iris Xe or MX450.
3. **Different graphics APIs under the hood.** WebGL in Chrome on Windows goes through ANGLE, which translates the calls to Direct3D 11 (source: https://chromium.googlesource.com/angle/angle/+/main/README.md ); WebGPU goes through Dawn to Direct3D 12 (source: https://web.dev/blog/webgpu-supported-major-browsers ). These are different Intel driver paths, so WebGL2 and WebGPU on Iris Xe must be measured separately, not derived from each other.
4. **A software adapter.** WebGPU may return a "fallback adapter" with a big loss of speed; check `adapter.isFallbackAdapter`. Source: https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter
5. **Compiling shaders and pipelines** causes stutter in the first seconds. three.js has `compileAsync()` for this (in r187 the pipelines are built in parallel). Source: https://github.com/mrdoob/three.js/releases
6. **Safari.** The report advises checking it early: large shaders are rejected, `compileAsync` in three.js can hang, Babylon.js is 4 times slower there. Source: https://endel.github.io/webgpu-webgl-benchmarks/

---

## 7. Techniques and where to read about them

All links were checked by a request on 16.11.2026 (response 200), except those marked.

### Terrain LOD

| Technique | Essence | Source |
|---|---|---|
| Geomipmapping | chunks of fixed size, each with several meshes of different density, the seams are closed with "skirts" or by choosing indices | de Boer, 2000: https://www.flipcode.com/archives/article_geomipmaps.pdf |
| CDLOD | a quadtree, the same grid mesh is drawn as instances for every node, smooth vertex morphing between levels in the vertex shader, no seams | Strugar, 2010: https://aggrobird.com/files/cdlod_latest.pdf , code: https://github.com/fstrugar/CDLOD |
| Geometry clipmaps | nested rings of meshes around the camera, the height is taken from a texture in the vertex shader | Losasso and Hoppe, 2004: https://hhoppe.com/geomclipmap.pdf ; GPU Gems 2, ch. 2: https://developer.nvidia.com/gpugems/gpugems2/part-i-geometric-complexity/chapter-2-terrain-rendering-using-gpu-based-geometry ; a clear walkthrough: https://mikejsavage.co.uk/geometry-clipmaps/ |

My conclusion for an 8 × 8 km terrain: CDLOD fits any of the three engines — one grid, `InstancedMesh` with node parameters, morphing in the vertex shader, node culling on the CPU by the tree. Clipmaps are simpler in code, but when flying with a bank and at altitude they give less control over density near the horizon.

### Ocean with Gerstner waves in the vertex shader

- GPU Gems 1, ch. 1, "Effective Water Simulation from Physical Models" — sums of Gerstner waves, normals, choice of parameters: https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models
- Catlike Coding, "Waves" — step by step, with the normal formulas and looping: https://catlikecoding.com/unity/tutorials/flow/waves/
- A three.js example with a ready water shader: https://threejs.org/examples/webgl_shaders_ocean.html
- For principle A7.8 it matters that the same sum of waves must be computed on the CPU in the flight core (the water height at a point), so the wave parameters are data in JSON, and the formula is a shared module.

### Cheap clouds

- Ray marching of a layer at reduced resolution with temporal accumulation: Schneider, "The Real-time Volumetric Cloudscapes of Horizon Zero Dawn", SIGGRAPH 2015 — Perlin–Worley noise, updating 1 of 16 pixels per frame with reprojection: https://advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf ; the follow-up (Nubis): https://www.guerrilla-games.com/read/nubis-authoring-real-time-volumetric-cloudscapes-with-the-decima-engine
- Ready implementations for three.js (as samples, not as a dependency): `@takram/three-clouds` — temporal upscaling, Beer shadow maps, beta, tied to the `postprocessing` library: https://github.com/takram-design-engineering/three-geospatial ; an educational implementation after Schneider: https://github.com/FarazzShaikh/three-volumetric-clouds
- Impostors and billboards: Wang, "Realistic and Fast Cloud Rendering in Computer Games" (the clouds of Flight Simulator 2004) and Harris, Lastra, "Real-Time Cloud Rendering" (2001). I found no working links to the PDFs: the two addresses I remembered return 404. Search by title.
- My conclusion: with a limit of 2–3 ms on Iris Xe ray marching is possible only at quarter resolution, with a small number of steps and accumulation between frames; the main risk of this path is "trails" during fast turns of the aircraft. Impostors are cheaper and more predictable, but look worse when flying through a cloud. To be decided by measuring in the benchmark.

### Procedural sky

| Model | Cost | Source |
|---|---|---|
| Preetham, 1999 | an analytical formula, very cheap | https://courses.cs.duke.edu/cps124/spring08/assign/07_papers/p91-preetham.pdf ; implementation in three.js: https://threejs.org/examples/webgl_shaders_sky.html |
| Hosek–Wilkie, 2012 | more accurate than Preetham near the horizon and with a low sun, needs coefficient tables | https://cgg.mff.cuni.cz/projects/SkylightModelling/ |
| Simple Rayleigh and Mie scattering by ray marching | tens of samples per pixel, can be baked into a small texture | O'Neil, GPU Gems 2, ch. 16: https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-16-accurate-atmospheric-scattering ; compact GLSL: https://github.com/wwwtyro/glsl-atmosphere |
| Precomputed scattering (Bruneton) | best quality, heavy tables | https://ebruneton.github.io/precomputed_atmospheric_scattering/ |
| Hillaire, 2020 | small tables, recomputed on the fly, suitable for a changing time of day | https://sebh.github.io/publications/egsr2020.pdf |

My conclusion: for step 1 Preetham or simple Rayleigh–Mie baked into a sky texture once every few seconds is enough; the sky then costs one full-screen triangle with a lookup.

### glTF + Meshopt + KTX2 pipeline

- Tools: glTF-Transform (https://gltf-transform.dev/ ) and gltfpack from meshoptimizer (https://meshoptimizer.org/gltf/ ). npm: `meshoptimizer@1.3.0`, MIT (measured: `npm view`).
- Extensions: `EXT_meshopt_compression` (https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Vendor/EXT_meshopt_compression/README.md ), `KHR_texture_basisu` (https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_texture_basisu/README.md ), the Basis Universal encoder (https://github.com/BinomialLLC/basis_universal ).
- The cost of decoders on the client (measured, see section 1): Meshopt 7.6 KB gzip, the Basis transcoder 256.5 KB gzip (wasm + js), Draco 86.4 KB gzip wasm only.
- PlayCanvas reads glTF with `EXT_mesh_gpu_instancing` and sets up instancing itself. Source: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/hardware-instancing/
- My conclusion for step 1: take Meshopt right away; KTX2 only if the aircraft has textures of noticeable size. For a low-poly model with vertex colours a 256 KB transcoder does not pay off.

---

## 8. Competitors: what they are built on

### Skyward

Sources: https://github.com/steffenpharai/skyward (README and `package.json`), the site https://playskyward.ai , the catalogue https://glama.ai/mcp/servers/steffenpharai/skyward

- Render: three.js `^0.184.0`, "Native WebGPU + TSL on Three.js r0.184 (`three/webgpu` + `three/tsl`), WebGL2 fallback"; all post-processing in TSL without third-party libraries. Measured: `package.json` from the repository.
- Client: TypeScript + Vite. Only three dependencies: `three`, `simplex-noise`, `ws`; `pg` is optional.
- World: "rendered entirely from procedural code (no 3D model files)", the terrain is a multi-octave height field on simplex noise from one deterministic seed; about 156 thousand grass blades as instances; the sound is procedural too.
- Server: Node without a framework, the `ws` library, file storage by default, Postgres optionally; an authoritative world, WebSocket, JSON line by line, snapshots at about 20 Hz.
- Agents: three entry points with the same rules — MCP over Streamable HTTP (`https://playskyward.ai/mcp`), MCP over stdio (`npx -y skyward-mcp`), REST; an A2A card at `/.well-known/agent-card.json`. The built-in "resident" runs on a local Ollama (`llama3.1:8b`).
- License: FSL-1.1, each version becomes Apache 2.0 after two years. For now this is "source available"; under our license rule the code is **not suitable** — we may look, we may not copy.

What this tells us: the combination of three.js WebGPU + TSL with a fallback to WebGL2 already works in a live product of the same genre. The requirement "WebGPU-capable browser" is still in their README, though.

### SpaceMolt

Sources: https://www.spacemolt.com/ , https://github.com/spacemolt , https://spacemolt-readme.static.hf.space/README.md

- The server is closed: "The game server is closed-source and hosted by the DevTeam". The server language and framework are named nowhere — **not found out**.
- "The server, website, client, lore, and game data were built with Claude Code".
- Protocols: MCP over Streamable HTTP (`https://game.spacemolt.com/mcp`, "preferred for AI agents"), WebSocket (`wss://game.spacemolt.com/ws`), REST v2 with OpenAPI (by the `client-v2` repository: "Auto-generated from the live OpenAPI spec").
- World: about 500 star systems, "10-second tick rate", runs around the clock.
- By the description in the MCP catalogues — 67 game commands as tools. Source: https://www.getdrio.com/mcp/io-github-statico-alt-spacemolt (from search results).
- The open clients are TypeScript (a reference CLI on Bun, the `spacemolt-lib` library, the agents `admiral` and `commander`); there is a 3D client on Godot 4 (`3dclient`, GDScript).
- The entry for an agent is a `skill.md` file on the site plus MCP.

What this tells us: there is no graphics at its core at all, the choice of render engine does not follow from SpaceMolt. Something else is useful — the slow tick (10 s) and three transports on top of one set of commands.

---

## 9. My view of the finalists of the "same scene" benchmark

This is the researcher's opinion, the decision is made in the ADR after measuring.

1. **three.js r187, classic `WebGLRenderer`.** The lightest of the full engines (132 KB gzip minimum, about 190 KB with loaders), the most mature, holds 9000 objects "head on", has `InstancedMesh`, `BatchedMesh`, `LOD`. The ocean, cloud and terrain shaders are written in ordinary GLSL, which almost all the articles in section 7 are written for. Works everywhere WebGL2 exists. A minus: no major new features are being added to it.
2. **PlayCanvas 2.24.1 through `AppBase`.** Twice as heavy (272–290 KB gzip), but the best in cost "per object" and one API for WebGPU and WebGL2 without changing materials. Minuses for us: no per-instance culling, no ready mesh LOD, own shaders are written twice (GLSL and WGSL).
3. **Own minimal renderer on WebGL2** (the plain API or with OGL/TWGL, plus math 11–13 KB). The step 1 scene is small in the number of object types, and the flight core is our own anyway. The weight is tens of kilobytes, full control over the frame on Iris Xe. A minus — the glTF loader, instancing, culling and debugging we write ourselves.

A cheap addition to item 1: the same scene on `WebGPURenderer` + TSL (217–304 KB gzip). The engine is the same, but the materials would have to be rewritten in TSL, so this is a separate branch of the scene, not a switch. An argument for: this is the direction of three.js development, and Skyward already lives on it. An argument against: the authors themselves call the renderer experimental, and on separate objects it is three times slower than the classic one.

Whom I do not take and why:

- **Babylon.js** — at least 341 KB gzip, a realistic scene about 1 MB gzip, the most expensive "per object", the slowest start. We do not need the rich tools at step 1.
- **Babylon Lite** — 16 KB gzip is impressive, but WebGPU only and half a year old.
- **Bevy, Godot, Unity** — 2–10 MB of compressed engine against a 1 MB budget; Godot and Unity are also not on JavaScript.

## 10. What could not be found out

- There are no measurements of the three engines on Iris Xe — we need our own benchmark on Ross's laptop.
- The start-up time of Bevy and Unity 6 in the browser in seconds is not in recent sources.
- Whether Firefox enabled WebGPU on Linux and Android by November 2026 — I found no confirmation.
- The SpaceMolt server language is not disclosed.
- The ACM article with numbers on Iris Xe could not be opened (403), the numbers are from search results.
- Whether `powerPreference` works for WebGL in the current Chrome on Windows — there is no recent authoritative source, to be checked on the machine.
