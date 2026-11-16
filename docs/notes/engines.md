# Движки рендера: заметки исследования

Дата среза: 16.11.2026. Автор: агент-исследователь. Это рабочий конспект для `docs/research.md` и `docs/adr-0001-stack.md`, а не решение.

Правило конспекта: у каждого утверждения стоит ссылка или пометка «измерено». Где источник вторичный или я не смог открыть первоисточник, так и написано.

## 0. Как измерялось

Все цифры с пометкой «измерено» получены 16.11.2026 на этой машине (Node 26.12.1, npm 11.6.4).

- Версии, лицензии, размер пакета: `npm view <pkg> version dist.unpackedSize license time.modified`.
- Пакеты ставились во временную папку: `npm i --ignore-scripts three@0.187.0 playcanvas@2.24.1 @babylonjs/core@9.37.0 @babylonjs/lite@1.39.3 ogl@1.0.11 twgl.js@7.0.0 regl@2.1.1 picogl@0.17.9 wgpu-matrix@3.4.2 gl-matrix@3.4.4 webgpu-utils@2.1.1 esbuild`. Глобально ничего не ставилось, временная папка удалена.
- Сборка: esbuild 0.28.2, `bundle: true, minify: true, format: 'esm', target: 'es2022', platform: 'browser', legalComments: 'none'`, один выходной файл (динамические импорты попадают в тот же файл).
- Сжатие: `node:zlib` — `gzipSync(level 9)` и `brotliCompressSync(quality 11)`. Для двух больших wasm (Godot) brotli считался с quality 9, это помечено.
- Единицы: 1 КБ = 1024 байта, 1 МБ = 1024 КБ.
- Готовые файлы с CDN качались через `fetch` в Node и мерились тем же способом.

Тестовые входные файлы (чистый JS):

- «минимальная сцена» — рендерер, сцена, камера, один куб со стандартным материалом, один источник света, цикл кадров;
- «сцена симулятора» (только three.js) — то же плюс `InstancedMesh` на 5000, `BatchedMesh`, `LOD`, туман, свой шейдерный материал, `PlaneGeometry` 64×64, рендер в текстуру, `GLTFLoader` + `KTX2Loader` + `MeshoptDecoder`;
- «всё» — `export * from '<pkg>'`.

Сверка с чужим замером: независимый отчёт WebGPU Engine Bench (сгенерирован 13.11.2026, те же версии движков) даёт для минимальной сцены очень близкие цифры — см. раздел 6. Источник: https://endel.github.io/webgpu-webgl-benchmarks/

## Сводная таблица (всё измерено, кроме колонки «статус WebGPU»)

| Вариант | Версия | Минимальная сцена, gzip / brotli | «Всё», gzip / brotli | WebGPU | Лицензия |
|---|---|---|---|---|---|
| three.js, `WebGLRenderer` | 0.187.0 (r187) | 132.3 / 108.4 КБ | 186.4 / 151.9 КБ | нет (только WebGL2) | MIT |
| three.js, `WebGPURenderer` + TSL | 0.187.0 (r187) | 217.0 / 176.5 КБ | 303.9 / 243.6 КБ | да, с автооткатом на WebGL2; сами авторы называют «experimental» | MIT |
| PlayCanvas engine, `AppBase` | 2.24.1 | 271.7 / 207.0 КБ (только WebGL2), 290.5 / 222.3 КБ (WebGPU + WebGL2) | 729.5 / 565.5 КБ | да, оба устройства в одном API | MIT |
| Babylon.js, глубокие импорты | 9.37.0 | 340.7 / 260.7 КБ (WebGL), 410.1 / 314.4 КБ (WebGPU) | 1855.2 / 1341.5 КБ (UMD `babylon.js`: 1886.6 / 1324.2 КБ) | да, порт заявлен завершённым | Apache-2.0 |
| Babylon Lite | 1.39.3 | 16.3 / 14.5 КБ | не мерил | только WebGPU, отката на WebGL нет | Apache-2.0 |
| OGL | 1.0.11 | 14.3 / 12.0 КБ | 38.1 / 32.5 КБ | нет | Unlicense |
| TWGL | 7.0.0 | 14.6 / 12.4 КБ | 24.0 / 20.4 КБ | нет | MIT |
| PicoGL | 0.17.9 | — | 15.8 / 13.3 КБ | нет | MIT |
| regl | 2.1.1 | — | 27.9 / 24.5 КБ | нет | MIT |
| Свой рендер на WebGL2 / WebGPU | — | 0 КБ библиотеки (+ математика 11–13 КБ gzip) | — | по выбору | своя |
| Bevy (wasm), официальный пример `3d_scene` | 0.20.1 | 7.22 МБ gzip / 4.99 МБ brotli | — | да, но отдельная сборка | MIT / Apache-2.0 |
| Godot (wasm), официальная демка | 4.7.1 | 9.68 МБ gzip / 7.63 МБ brotli (q9), без учёта `.pck` | — | нет, только WebGL2 | MIT |
| Unity Web, пустой проект | 6000.6 | 3.3–7.5 МБ brotli (чужие замеры) | — | да, выключен по умолчанию | проприетарная |

Цель из задания — движок и код до 1 МБ в gzip без ассетов. В неё с запасом укладываются three.js и PlayCanvas, с натяжкой Babylon.js, не укладываются Bevy, Godot и Unity.

---

## 1. Three.js

### Версия и лицензия

- Текущая версия в npm: `0.187.0`, изменён 30.10.2026, лицензия MIT, распакованный пакет 21.0 МБ. Измерено: `npm view three version dist.unpackedSize license time.modified`.
- Релиз r187 опубликован 30 октября. Источник: https://github.com/mrdoob/three.js/releases
- Исходники на JavaScript (84 % JS по статистике GitHub). Измерено: `https://api.github.com/repos/mrdoob/three.js/languages`. TypeScript в нашем коде не нужен.

### Как устроена сборка в r187

Измерено: `ls node_modules/three/build` и `grep "from './"` по файлам.

| Файл | Размер, байт | Импортирует |
|---|---|---|
| `three.core.js` | 1 474 799 | — |
| `three.module.js` (WebGLRenderer) | 658 900 | `three.core.js` |
| `three.tsl.js` | 1 065 544 | `three.core.js` |
| `three.webgpu.js` (WebGPURenderer) | 1 350 894 | `three.core.js`, `three.tsl.js` |
| `three.webgpu.nodes.js` | 2 390 925 | `three.core.js` |

Важная находка: **в npm-пакете больше нет готовых `*.min.js`**. Они были до 0.185.0 включительно, в 0.186.0 и 0.187.0 их нет. Измерено: `https://unpkg.com/three@0.185.0/build/three.module.min.js` отдаёт 200, для 0.186.0 и 0.187.0 — 404. jsDelivr по адресу `…/three@0.187.0/build/three.module.min.js` отдаёт файл, который минифицирует сам на лету (в шапке файла: «Minified by jsDelivr using Terser v5.48.0»). Значит, минифицировать нужно своей сборкой.

### Размеры (измерено)

Готовые файлы, r187, минификация jsDelivr (Terser):

| Файл | raw | gzip | brotli |
|---|---|---|---|
| `three.core.min.js` | 412.2 КБ | 103.5 КБ | 83.2 КБ |
| `three.module.min.js` | 383.0 КБ | 87.7 КБ | 72.3 КБ |
| `three.tsl.min.js` | 367.1 КБ | 91.4 КБ | 75.1 КБ |
| `three.webgpu.min.js` | 480.3 КБ | 120.7 КБ | 98.2 КБ |
| **Итого WebGL** (core + module) | 795.2 КБ | **191.2 КБ** | **155.5 КБ** |
| **Итого WebGPU** (core + tsl + webgpu) | 1259.6 КБ | **315.6 КБ** | **256.5 КБ** |

Для сравнения, официальные min-файлы r180 (unpkg): core 98.5 КБ gzip, module 77.3 КБ gzip, webgpu 156.1 КБ gzip (тогда TSL был внутри `three.webgpu.min.js`). `three.module.min.js` растёт от версии к версии: r180 77.3 → r182 82.6 → r183 83.4 → r184 84.8 → r185 84.9 → r187 87.7 КБ gzip.

Своя сборка esbuild:

| Вход | raw | gzip | brotli |
|---|---|---|---|
| WebGL, всё (`export * from 'three'`) | 731.1 КБ | 186.4 КБ | 151.9 КБ |
| WebGL, минимальная сцена | 525.8 КБ | 132.3 КБ | 108.4 КБ |
| WebGL, сцена симулятора без загрузчиков | 551.2 КБ | 138.4 КБ | 113.4 КБ |
| WebGL, сцена симулятора + GLTFLoader + KTX2Loader + MeshoptDecoder | 715.4 КБ | 190.7 КБ | 156.8 КБ |
| WebGPU, всё (`three/webgpu` + `three/tsl`) | 1103.5 КБ | 303.9 КБ | 243.6 КБ |
| WebGPU, минимальная сцена | 799.0 КБ | 217.0 КБ | 176.5 КБ |
| WebGPU, сцена симулятора + загрузчики | 1133.7 КБ | 304.1 КБ | 246.0 КБ |

Догружаемые по требованию декодеры из `examples/jsm/libs` (измерено):

| Файл | raw | gzip | brotli |
|---|---|---|---|
| `basis/basis_transcoder.wasm` (нужен для KTX2) | 515.0 КБ | 241.7 КБ | 198.8 КБ |
| `basis/basis_transcoder.js` | 56.2 КБ | 14.8 КБ | 13.4 КБ |
| `meshopt_decoder.module.js` (wasm внутри) | 28.6 КБ | 7.6 КБ | 6.8 КБ |
| `draco/draco_decoder.wasm` | 279.0 КБ | 86.4 КБ | 64.6 КБ |

Вывод по цифрам: Meshopt почти бесплатен (7.6 КБ), Draco в 11 раз тяжелее, а KTX2 тянет за собой 256 КБ gzip транскодера — это четверть бюджета шага 1.

### Реальность tree-shaking

- Минимальная сцена на WebGL — 132.3 КБ gzip при 186.4 КБ за «всё», то есть вырезается около 29 %. Импорт из `three/src/Three.js` вместо готовой сборки результата не меняет: 138.1 КБ gzip. Измерено.
- На WebGPU минимальная сцена — 217.0 КБ gzip из 303.9 КБ, а «сцена симулятора» уже весит как вся библиотека (304.1 КБ). Измерено.
- Причина: в `package.json` пакета `"sideEffects": ["./src/nodes/**/*"]`, а рендерер статически тянет свои шейдерные чанки и материалы. Измерено: `grep sideEffects node_modules/three/package.json`.
- Авторы улучшают это по шагам: r186 — «Remove top-level side effects for better tree-shaking» (TSL), r187 — «Improve tree-shaking of unused classes». Источник: https://github.com/mrdoob/three.js/releases
- Практический пол: около **130 КБ gzip** для WebGL и около **215 КБ gzip** для WebGPU.

### WebGPURenderer, откат на WebGL2, TSL

Источник всех цитат в этом блоке: https://threejs.org/manual/pages/webgpurenderer.html (старый адрес `…/manual/en/webgpurenderer.html` отдаёт 404).

- Импорт меняется: `import * as THREE from 'three/webgpu'`, шейдерный язык — `three/tsl`.
- Автооткат: «If a device/browser doesn't support WebGPU, the renderer can automatically fall back to using a WebGL 2 backend.» Принудительно — `new WebGPURenderer({ forceWebGL: true })`.
- Инициализация асинхронная: нужен `setAnimationLoop()` или `await renderer.init()`.
- TSL: шейдер пишется на JavaScript и транслируется в WGSL или GLSL под доступный бэкенд. Подробности: https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language
- **Старые шейдеры не работают**: «Custom materials based on `ShaderMaterial`, `RawShaderMaterial` and modifications of built-in materials via `onBeforeCompile()` are not supported in `WebGPURenderer`.» Океан, облака и рельеф придётся писать на TSL, готовый GLSL из статей не подойдёт.
- Старый `EffectComposer` тоже не работает, постобработка — на TSL.
- Статус: «The renderer itself is still in an experimental state although its maturity level has been greatly improved in the last years. Still, depending on your application and scene setup, you will encounter missing features or a better performance with `WebGLRenderer`.»
- Про старый рендерер: «`WebGLRenderer` is still maintained and the recommended choice for pure WebGL 2 applications», но крупных новых возможностей в него добавлять не планируют.

Свежие изменения: r187 — параллельная сборка пайплайнов в `compileAsync()`, исправление «Fix shader reuse for instanced meshes»; r186 — `compileComputeAsync()`, `DirectRenderPipeline`; r185 — WebXR на WebGPU. Источник: https://github.com/mrdoob/three.js/releases

Известная слабость WebGPURenderer — много отдельных draw calls:

- сопровождающий Mugen87 подтверждает «a distinct performance issue in `WebGPURenderer`» для сцен с большим числом вызовов отрисовки и советует инстансинг и батчинг. Источник: https://discourse.threejs.org/t/webgpu-performance-issue/87939 и https://github.com/mrdoob/three.js/issues/30560
- в том же обсуждении (r181, MacBook M4 Pro, Chrome): 10 000 кубов — 130 fps на WebGLRenderer, 60 fps на WebGPU, 14 fps на `forceWebGL`;
- в отчёте от 13.11.2026 (r187): классический WebGLRenderer держит 9000 движущихся объектов при 60 fps, WebGPURenderer — 2800. Источник: https://endel.github.io/webgpu-webgl-benchmarks/

### InstancedMesh, BatchedMesh, LOD

- `InstancedMesh` — один вызов отрисовки на геометрию + материал. Источник: https://threejs.org/docs/pages/InstancedMesh.html
- `BatchedMesh` — много разных геометрий с одним материалом в одном батче; есть отсечение по пирамиде на каждый объект (`perObjectFrustumCulled`, по умолчанию включено), сортировка (`sortObjects`), подмена геометрии экземпляра через `setGeometryIdAt()` (на этом можно построить LOD). Ограничение: первая геометрия задаёт формат атрибутов, отрицательный масштаб не поддерживается. Источник: https://threejs.org/docs/pages/BatchedMesh.html
- В WebGL-сборке `BatchedMesh` опирается на расширение `WEBGL_multi_draw`. Измерено: `grep WEBGL_multi_draw build/three.module.js` — 4 вхождения.
- `LOD` — дискретные уровни по расстоянию. Источник: https://threejs.org/docs/pages/LOD.html
- Готового LOD рельефа (CDLOD, клипмапы) в ядре нет — писать самим.

---

## 2. PlayCanvas engine

### Версия и лицензия

- npm: `playcanvas@2.24.1`, лицензия MIT, распакованный пакет 66.4 МБ. Измерено: `npm view playcanvas …`.
- Релизы: v2.24.1 — 12 ноября, v2.24.0 — 9 ноября, v2.23.0 — 1 октября. Источник: https://github.com/playcanvas/engine/releases
- Исходники движка — 100 % JavaScript (типы через JSDoc). Измерено: `https://api.github.com/repos/playcanvas/engine/languages`. 17.3 тыс. звёзд, последний коммит в день среза.
- Движок работает без редактора: `npm install playcanvas` или import map с CDN. Источник: https://github.com/playcanvas/engine и https://developer.playcanvas.com/user-manual/engine/standalone/

### WebGPU

- README: движок «built on WebGPU and WebGL2». Источник: https://github.com/playcanvas/engine
- Устройство выбирается списком с порядком отката: `createGraphicsDevice(canvas, { deviceTypes: ['webgpu', 'webgl2'] })`. Проверено сборкой тестовой сцены (она собралась и дала 290.5 КБ gzip).
- Свежая работа именно по WebGPU: v2.23.0 — «Store mesh instance matrices in a persistent storage buffer on WebGPU», «Retain WebGPU render pipelines between draws»; v2.24.0 — `ComputePass`, объёмные текстуры на WebGPU. Источник: https://github.com/playcanvas/engine/releases
- Шейдеры движка существуют в двух вариантах, GLSL и WGSL; свой шейдер для обоих бэкендов придётся писать дважды (в документации по инстансингу примеры даны на обоих языках). Источник: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/hardware-instancing/
- Явного заявления «WebGPU включён по умолчанию» в релизах я не нашёл.

### Размеры (измерено)

| Вход | raw | gzip | brotli |
|---|---|---|---|
| Готовый `build/playcanvas.min.mjs` | 2826.2 КБ | 734.6 КБ | 569.7 КБ |
| esbuild, «всё» | 2788.5 КБ | 729.5 КБ | 565.5 КБ |
| Минимальная сцена через `Application` | 2088.0 КБ | 546.7 КБ | 421.7 КБ |
| Минимальная сцена через `AppBase`, только WebGL2 | 1037.3 КБ | 271.7 КБ | 207.0 КБ |
| Минимальная сцена через `AppBase`, WebGPU + WebGL2 | 1116.6 КБ | 290.5 КБ | 222.3 КБ |

Чужой замер тех же версий: минимальная сцена 283.5 КБ gzip, «реалистичная» (glTF, анимация, тени, bloom) 351.8 КБ gzip. Источник: https://endel.github.io/webgpu-webgl-benchmarks/

### Tree-shaking с ESM-сборкой

- В `package.json`: `"module": "build/playcanvas/src/index.js"`, `"sideEffects": false`. Измерено: `grep` по `node_modules/playcanvas/package.json`.
- Работает, но только если отказаться от класса `Application`: он регистрирует все компонентные системы, и сцена весит 546.7 КБ gzip. С `AppBase` + `AppOptions` и тремя системами (`render`, `camera`, `light`) — 271.7 КБ. Разница в два раза. Измерено.
- Официальное руководство подтверждает механику: размер определяется тем, что передано в `AppOptions`; импортировать нужно из `playcanvas`, а не из готовых файлов в `build/`; передача всего пространства имён как значения заставляет esbuild оставить весь движок. Источник: https://developer.playcanvas.com/user-manual/engine/bundle-size/
- Пол выше, чем у three.js: около **270 КБ gzip** против 130.

### Инстансинг, батчинг, LOD

- Инстансинг: `meshInstance.setInstancing(vertexBuffer)`, матрица на экземпляр, можно свой компактный формат. Ограничение: «all instances are submitted for rendering by the GPU with no camera frustum culling taking place» — отсечения по экземплярам нет. Источник: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/hardware-instancing/
- Батчинг: классы `BatchManager`, `BatchGroup`, `Batch`. Источник: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/batching/ ; наличие классов измерено: `grep "class Batch" build/playcanvas.d.ts`.
- В типах есть `setIndirect` и `setMultiDraw` (косвенная и множественная отрисовка). Измерено: `grep` по `build/playcanvas.d.ts`.
- Готового класса LOD для обычных мешей нет: в `playcanvas.d.ts` нет ни одного класса с `Lod` в имени, страницы LOD в руководстве нет (404). Измерено: `grep` и запрос `https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/level-of-detail/`. LOD деревьев и рельефа пишется вручную.

---

## 3. Babylon.js

### Версия и лицензия

- npm: `@babylonjs/core@9.37.0` (ES-модули) и `babylonjs@9.37.0` (UMD), оба Apache-2.0, изменены 16.11.2026. Распакованный размер: 73.9 МБ и 117.4 МБ. Измерено: `npm view …`.
- Babylon.js 9.0 вышел 26.03.2026. Источник: https://blogs.windows.com/blog/2026/03/26/announcing-babylon-js-9-0/
- Исходники на TypeScript (89 %), в npm лежит скомпилированный JS — под наше правило подходит. Измерено: `https://api.github.com/repos/BabylonJS/Babylon.js/languages`.

### Размеры (измерено)

| Вход | raw | gzip | brotli |
|---|---|---|---|
| UMD `babylon.js` (`unpkg.com/babylonjs@9.37.0/babylon.js`) | 8702.9 КБ | 1886.6 КБ | 1324.2 КБ |
| ES, «всё» (`export * from '@babylonjs/core'`) | 8259.8 КБ | 1855.2 КБ | 1341.5 КБ |
| Минимальная сцена, импорт из корня `@babylonjs/core` | 7595.0 КБ | 1726.8 КБ | 1229.7 КБ |
| Минимальная сцена, глубокие импорты, `Engine` (WebGL) | 1461.2 КБ | 340.7 КБ | 260.7 КБ |
| Минимальная сцена, глубокие импорты, `WebGPUEngine` | 1746.0 КБ | 410.1 КБ | 314.4 КБ |

- Импорт из корня пакета убивает tree-shaking: 1726.8 КБ gzip против 340.7 КБ при глубоких импортах, разница в 5 раз. Измерено.
- Документация говорит то же: «if you import directly from index, all the imports will be followed and included in your packages», нужно импортировать «only from the modules you need». Источник: https://doc.babylonjs.com/setup/frameworkPackages/es6Support
- Причина — модули с побочными эффектами; в `package.json` длинный список `sideEffects` (шейдеры `Shaders/**`, `ShadersWGSL/**` и др.). Измерено: `grep sideEffects node_modules/@babylonjs/core/package.json`.
- Чужой замер (Babylon.js 9.36.0): минимальная сцена — 355.8 КБ gzip в первом файле и 508.8 КБ gzip со всеми догружаемыми кусками (60 файлов); «реалистичная» — 1009.8 КБ gzip (337 файлов); время до первого кадра 358 мс против 61–95 мс у остальных. Источник: https://endel.github.io/webgpu-webgl-benchmarks/

Babylon.js — самый тяжёлый из трёх: минимум в 2.6 раза больше three.js, реалистичная сцена съедает весь бюджет шага 1.

### WebGPU

- «Besides a few exceptions, all features are available both in WebGPU and WebGL». Исключения: размер точек, режимы triangle fan и line loop, WebXR на WebGPU экспериментален. Источник: https://doc.babylonjs.com/setup/support/webGPU/webGPUStatus
- `Engine` (WebGL) и `WebGPUEngine` — разные классы. Выбор по возможностям железа делает помощник `EngineFactory.CreateAsync` («Helper class to create the best engine depending on the current hardware»). Измерено: `node_modules/@babylonjs/core/Engines/engineFactory.d.ts`. Бандл с обеими ветками я отдельно не мерил; одна ветка `WebGPUEngine` — уже 410 КБ gzip.

### Инстансинг и LOD

- Есть `InstancedMesh`, тонкие экземпляры (`thinInstanceMesh`), уровни детализации (`meshLODLevel`, `addLODLevel`). Измерено: `ls node_modules/@babylonjs/core/Meshes`.

### Babylon Lite (новое, июнь 2026)

- Анонс 17.06.2026: «a WebGPU-exclusive, tree-shakable, data-oriented renderer», «WebGPU exclusive. Zero WebGL fallback.», «Lite is young and the API will keep evolving». Источник: https://forum.babylonjs.com/t/introducing-babylon-lite/63648 ; репозиторий https://github.com/BabylonJS/Babylon-Lite ; документация https://doc.babylonjs.com/lite/
- npm: `@babylonjs/lite@1.39.3`, Apache-2.0, `"sideEffects": false`. Измерено: `npm view`, `grep`.
- Минимальная сцена: **43.7 КБ raw / 16.3 КБ gzip / 14.5 КБ brotli**. Измерено. Чужой замер: 16.2 КБ gzip в первом файле, 48.4 КБ gzip со всеми догружаемыми кусками.
- Слабые места из отчёта от 13.11.2026: обычные меши не отсекаются по пирамиде видимости вовсе (100 000 мешей не дорисовались, 20 000 один раз уронили процесс GPU); быстрый путь — только тонкие экземпляры с отсечением на GPU. Источник: https://endel.github.io/webgpu-webgl-benchmarks/
- Вывод: как основной движок не годится — нет отката на WebGL2 (см. раздел 4, кому WebGPU недоступен), и проекту полгода.

---

## 4. Тонкие библиотеки и свой минимальный рендер

### Библиотеки (измерено)

| Библиотека | Версия, последняя публикация | Лицензия | Весь пакет: raw / gzip / brotli | Минимальное использование, gzip | Замечания |
|---|---|---|---|---|---|
| Чистый WebGL2 | — | — | 0 | 0 | весь код свой |
| TWGL | 7.0.0, 07.2025 | MIT | 78.4 / 24.0 / 20.4 КБ (esbuild); `twgl-full.min.js` 103.6 / 28.9 / 24.1 КБ | 14.6 КБ | помощник над WebGL1/2, не движок: нет сцены, камеры, отсечения. Репозиторий жив (коммит 10.2026) |
| OGL | 1.0.11, 01.2025 | **Unlicense** | 129.6 / 38.1 / 32.5 КБ | 14.3 КБ | мини-движок: сцена, камера, меши, программы; README: «the API shares many similarities with ThreeJS… comes with much fewer features». Последний коммит 04.2025 |
| regl | 2.1.1 | MIT | `regl.min.js` 84.6 / 27.9 / 24.5 КБ | — | функциональная обёртка; в README пакета нет ни одного упоминания WebGL 2 (измерено: `grep -c -i -E "webgl ?2" README.md` даёт 0) |
| PicoGL | 0.17.9, 06.2022 | MIT | `picogl.min.js` 66.2 / 15.8 / 13.3 КБ | — | только WebGL2; последний коммит 01.2023, по сути заброшен |
| wgpu-matrix (математика) | 3.4.2 | MIT | 39.1 / 11.4 / 8.7 КБ | 11.4 КБ (не вытряхивается) | — |
| gl-matrix (математика) | 3.4.4 | MIT | 52.6 / 13.4 / 10.5 КБ | — | — |
| webgpu-utils | 2.1.1 | MIT | 226.1 / 47.2 / 39.5 КБ | — | помощник над чистым WebGPU |

Источники версий и лицензий: `npm view <pkg> version license time.modified`; активность репозиториев: `https://api.github.com/repos/<owner>/<repo>` (поле `pushed_at`). Репозитории: https://github.com/greggman/twgl.js , https://github.com/oframe/ogl , https://github.com/regl-project/regl , https://github.com/tsherif/picogl.js , https://github.com/greggman/webgpu-utils

Про лицензию OGL: правило проекта разрешает MIT, BSD, Apache и CC0. Unlicense — это передача в общественное достояние, по смыслу близко к CC0, но в списке её нет. Если брать OGL, нужно решение Росса.

### Чистый WebGPU: кто его поддерживает на конец 2026

Основной источник: https://github.com/gpuweb/gpuweb/wiki/Implementation-Status

| Браузер | Включён по умолчанию | Не включён |
|---|---|---|
| Chrome / Edge (Dawn) | Windows x86/x64, macOS, ChromeOS — с версии 113; Android 12+ на ARM, Qualcomm, Intel — с 121; Android 16+ на Imagination — с 139; Linux на Intel Gen12+ — с 144; Linux на NVIDIA (драйвер 535.183.01+, Wayland) — с 147 | Windows ARM64 (за флагом); остальной Linux (за флагом); Samsung Xclipse и прочие Android |
| Firefox (wgpu) | Windows — с 141; macOS 26+ — с 145; все версии macOS — с 147 | Linux — только Nightly («expects to ship in 2026»); Android — за флагом |
| Safari | macOS Tahoe 26, iOS 26, iPadOS 26, visionOS 26 — Safari 26 | всё, что старше Safari 26 |

- Подтверждение от Google (25.11.2025): https://web.dev/blog/webgpu-supported-major-browsers
- Доля пользователей по caniuse: 88.63 % (86.83 % полная + 1.8 % частичная поддержка). Источник: https://caniuse.com/webgpu . Замечание: caniuse показывает Firefox как «выключено по умолчанию» во всех версиях, это расходится с таблицей gpuweb и со статьёй web.dev; я верю последним двум.
- Подтверждения, что Firefox включил WebGPU на Linux или Android, я не нашёл.
- Режим совместимости: `requestAdapter({ featureLevel: 'compatibility' })` — урезанный WebGPU поверх OpenGL ES 3.1 и Direct3D 11. Источник: https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter
- В Chrome на Windows WebGPU работает поверх Direct3D 12. Источник: https://web.dev/blog/webgpu-supported-major-browsers

Вывод: примерно каждому девятому посетителю WebGPU недоступен (Firefox на Linux и Android, часть Linux и Android в Chrome, Safari до 26). Игра «открыл ссылку — играешь» обязана иметь путь на WebGL2. Для своего рендера это значит одно из двух: писать только на WebGL2 или писать два бэкенда и шейдеры на двух языках (GLSL и WGSL).

Для ноутбука Росса (Windows, Chrome или Edge, Iris Xe) WebGPU доступен — это следует из таблицы выше, на самой машине я не проверял.

---

## 5. Вся игра в WASM

### Rust + Bevy / wgpu

- Версии: Bevy 0.20.1 (обновлён 28.10.2026), wgpu 30.0.2 (12.11.2026). Измерено: `https://crates.io/api/v1/crates/bevy` и `…/wgpu`.
- wgpu «runs natively on Vulkan, Metal, D3D12, and OpenGL; and on top of WebGL2 and WebGPU on wasm»; WebGL2 помечен как «Downlevel/Best Effort Support»; лицензия MIT / Apache-2.0. Источник: https://github.com/gfx-rs/wgpu
- В Bevy бэкенд выбирается при сборке: «builds with the `webgpu` feature enabled won't be able to run on browsers that don't support WebGPU». То есть для отката нужны **две отдельные сборки wasm**. Источник: https://github.com/bevyengine/bevy/blob/main/examples/README.md

Размеры официальных веб-примеров Bevy (измерено: скачаны `wasm_example_bg.wasm.gz` с `bevy-webgl2-examples.pages.dev` и `bevy-webgpu-examples.pages.dev`, адреса взяты со страниц https://bevy.org/examples/3d-rendering/3d-scene/ и https://bevy.org/examples-webgpu/3d-rendering/3d-scene/ ):

| Пример | wasm raw | как отдаёт сайт (gzip) | gzip -9 | brotli q11 |
|---|---|---|---|---|
| `3d_scene`, WebGL2 | 22.83 МБ | 7.22 МБ | 7.32 МБ | 4.99 МБ |
| `3d_scene`, WebGPU | 22.92 МБ | 7.26 МБ | 7.35 МБ | 5.02 МБ |
| `many_cubes`, WebGL2 | 22.89 МБ | 7.25 МБ | 7.34 МБ | 5.01 МБ |
| `sprite` (2D), WebGL2 | 22.83 МБ | 7.22 МБ | 7.31 МБ | 4.99 МБ |

Плюс JS-обвязка `wasm_example.js`: 114.0 КБ raw / 17.2 КБ gzip (WebGL2), 169.5 / 25.5 КБ (WebGPU). Измерено.

- 2D-спрайт и 3D-сцена весят одинаково: в wasm едет весь движок, содержимое сцены почти не влияет.
- Оговорка: официальные примеры собраны с набором возможностей по умолчанию и, видимо, без оптимизации под размер. Таблица самих авторов (июль 2022, «a small project with a basic 3d model and two lights», несжатый wasm): 13.0 МБ по умолчанию без wasm-opt, 8.5 МБ с wasm-opt, 4.8 МБ при `opt-level = "z"` + fat LTO + `codegen-units = 1` + wasm-opt. Источник: https://github.com/bevyengine/bevy/blob/main/examples/README.md
- Старый замер из трекера (2022): `3d_scene` — 14 МБ wasm, 3.6 МБ gzip. Источник: https://github.com/bevyengine/bevy/issues/4555
- Свежих опубликованных замеров времени старта Bevy в браузере я не нашёл. Честно: цифры нет.

Оценка: даже при агрессивной оптимизации это 1.5–3 МБ в сжатом виде (моя экстраполяция из таблицы 2022 года, не измерение), а «из коробки» — 5–7 МБ. Бюджет шага 1 превышен в 2–7 раз.

### Godot 4

Размеры официальной веб-демки `3d/platformer` с https://godotengine.github.io/godot-demo-projects/3d/platformer/ (измерено; версия движка в бинарнике — `4.7.1.stable.official`, найдена поиском строки в wasm):

| Файл | raw | gzip -9 | brotli q9 |
|---|---|---|---|
| `index.wasm` (движок) | 37.68 МБ | 9.68 МБ | 7.63 МБ |
| `index.pck` (данные демки) | 1.04 МБ | 0.87 МБ | 0.85 МБ |
| `index.js` | 273.3 КБ | 67.3 КБ | 58.5 КБ |
| **Итого** | 39.0 МБ | **≈ 10.6 МБ** | **≈ 8.5 МБ** |

- Официальная оценка для 4.3: «the 4.3 release Web build .wasm is around 40 MB uncompressed, and 5 MB compressed with Brotli». Источник: https://godotengine.org/article/progress-report-web-export-in-4-3/ . Моя цифра brotli для 4.7.1 выше (7.63 МБ при quality 9); причину расхождения не выяснял.
- Только WebGL2: «Godot 4 can only target WebGL 2.0 (using the Compatibility rendering method)», «Godot currently does not support WebGPU».
- Потоки: с 4.3 однопоточный экспорт — «the preferred and now default way». `SharedArrayBuffer` нужен только при «Use Threads», и тогда сервер обязан отдавать `Cross-Origin-Opener-Policy: same-origin` и `Cross-Origin-Embedder-Policy: require-corp`.
- C#: «Projects written in C# using Godot 4 currently cannot be exported to the web.»
- Safari: «Safari has several issues with WebGL 2.0 support that other browsers don't have.»
- gzip сжимает wasm «down to around a quarter of its original size» — совпадает с моим замером (9.68 из 37.68 МБ).
- Источник пяти пунктов выше: https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html

Итог: около 10 МБ gzip пустого движка — это весь бюджет шага 1 вместе с ассетами (10 МБ), ещё до первой строчки игры.

### Unity Web

- Замеры Араса Пранцкевичюса на Unity 6.0.23 (октябрь 2024), brotli: шаблон 3D URP без изменений — 10.7 МБ (3.7 МБ данные, 6.9 МБ код); после отключения всего лишнего в пустом проекте — 2.0 МБ. Источник: https://gist.github.com/aras-p/740c2d4f9977ce92b7de72b1394dd365 (копия: https://gist.github.com/unitycoder/af73b5bb43f3ee320df49a959df6f3b6 )
- Таблица по версиям для маленького тестового проекта (сервер настроен на Brotli), Unity 6000.6.0f1: встроенный конвейер + WebGL2 — 3.76 МБ, минимальный размер — 3.29 МБ, URP + WebGL2 — 7.52 МБ, URP + WebGPU — 7.31 МБ. Источник: https://github.com/JohannesDeml/UnityWebGL-LoadingTest
- Память: пустая сборка Unity 6000.0.41f1 занимает около 200 МБ в браузере. Источник: https://discussions.unity.com/t/web-build-memory-consumption-on-unity-6/1613334 (цифра из поисковой выдачи, страницу целиком не читал).
- WebGPU: по вторичным источникам, с Unity 6.6 (01.09.2026) WebGPU больше не экспериментальный, но по умолчанию остаётся WebGL2. Источник: https://alternativeto.net/news/2026/9/unity-6-6-adds-webgpu-build-analysis-and-coreclr-prep/ (первоисточник Unity не проверял).
- Свежих опубликованных цифр времени загрузки Unity 6 в секундах я не нашёл.
- Unity проприетарный и не на JavaScript — это прямо противоречит решению Росса по языку.

### Вывод по разделу

| Вариант | Сжатый вес пустого движка | Во сколько раз больше three.js WebGL (132 КБ gzip) |
|---|---|---|
| Bevy, как в официальных примерах | 5.0 МБ brotli / 7.2 МБ gzip | в 55 раз |
| Godot 4.7.1 | 8.5 МБ brotli (q9) / 10.6 МБ gzip | в 80 раз |
| Unity 6, минимум после ручной чистки | 2.0–3.3 МБ brotli | в 15–25 раз |

Ожидаемый отказ подтверждён цифрами. Точечный WASM (генерация мира в воркере) этим выводом не затрагивается.

---

## 6. Производительность на встроенной графике Intel (Iris Xe)

### Чего нет

Опубликованного сравнения three.js, PlayCanvas и Babylon.js именно на Iris Xe я не нашёл. Всё ниже — замеры на другом железе или отдельные наблюдения. Окончательный ответ даст только наш бенчмарк на ноутбуке Росса.

### Самое полезное сравнение: WebGPU Engine Bench (13.11.2026)

Источник: https://endel.github.io/webgpu-webgl-benchmarks/ (репозиторий https://github.com/endel/webgpu-webgl-benchmarks ). Данные взяты из JSON, встроенного в страницу (поле `DATA`).

- Железо: Apple M1 Pro. Браузеры: Chrome 155, Safari 26.6.2. **Это не Intel**, порядок величин переносить осторожно.
- Версии: three.js r187 (оба рендерера), PlayCanvas 2.24.1, Babylon.js 9.36.0, Babylon Lite 1.39.3, PixiJS 3D 0.1.0.
- Условия: одинаковая геометрия, свет и камера, 1920×1080, MSAA 4×, тональная компрессия ACES.

Что важно для нас:

| Вопрос | Результат |
|---|---|
| Сколько движущихся объектов «по одному узлу на объект» держится при 60 fps (Chrome, WebGPU) | PlayCanvas ≈ 10 100, three.js WebGPURenderer 2800, Babylon Lite 2500, Babylon.js 2200 |
| То же на WebGL2 | three.js WebGLRenderer 9000 (против 2800 на WebGPU), Babylon.js 3900 (против 2200); PlayCanvas примерно одинаково на обоих |
| Через инстансинг или батчинг | все движки держат 88 000–160 000 объектов; «Instancing still makes the engine choice almost irrelevant» |
| Большой мир: 2000 объектов в кадре, мир растёт с 20 000 до 100 000 | three.js 14 → 29 мс, Babylon.js 30 → 67 мс, PlayCanvas 4.7 → 19 мс; со «статическим путём» (в three.js это `BatchedMesh`, в PlayCanvas и Babylon.js — инстансинг ячейками вручную) — 5–9 мс |
| Создание и удаление 20 объектов из 2000 каждый кадр | PlayCanvas 9.3 мс, three.js 12 мс, Babylon.js 29 мс; худший одиночный кадр у three.js WebGPURenderer — 77 мс, у классического WebGLRenderer — 12 мс |
| Время до первого кадра (куб) | Babylon.js 358 мс, остальные 61–95 мс |
| Размер минимальной сцены, brotli | three.js WebGL 104 КБ, three.js WebGPU 172 КБ, PlayCanvas 217 КБ, Babylon.js 422 КБ |

Главный вывод отчёта: «WebGPU is still not automatically faster». Выигрыш WebGPU — там, где WebGL2 не умеет вообще: вычислительные шейдеры и кластерное освещение.

Предыдущая версия того же отчёта (r186, PlayCanvas 2.22.2, Babylon.js 9.26.0) давала ту же картину: 5000 отдельных мешей — 12 мс CPU у PlayCanvas, 24 мс у Babylon.js, 29 мс у three.js. Источник: https://github.com/mvaligursky/webgpu-webgl-benchmarks (форк отчёта, выложенный разработчиком PlayCanvas; принадлежность автора к PlayCanvas — моё знание, на странице не указана).

### Другие замеры

- ICS MEDIA, three.js r176: на отдельных мешах WebGL примерно в 4 раза быстрее WebGPU; на инстансах WebGL тоже впереди (62 751 куб против 31 248). Источник: https://ics.media/en/entry/250501/ (цифры из поисковой выдачи).
- Статья ACM о WebGPU-движке, одна сцена на машине с Iris Xe: three.js на WebGL — 38.05 мс на кадр, на WebGPU — 33.10 мс. Источник: https://dl.acm.org/doi/10.1145/3746237.3746305 (цифры из поисковой выдачи, сайт ACM отдаёт 403, полный текст не проверен).
- Руководство Intel для Xe-LP: вызовы отрисовки идут с CPU на GPU и становятся узким местом при большом числе объектов. Источник: https://www.intel.com/content/www/us/en/developer/articles/guide/lp-api-developer-optimization-guide.html (формулировка из поисковой выдачи).
- Форум Babylon.js, Intel UHD: сцена упиралась в скорость заполнения пикселей — уменьшение окна лечило просадку. Источник: https://forum.babylonjs.com/t/need-ideas-on-optimizing-simple-scene-for-intel-uhd/58428 (из поисковой выдачи).

### Что это значит для нашей сцены (мой вывод, не измерение)

- Наша сцена — это мало типов объектов и много повторов: чанки рельефа (десятки вызовов), 5000 деревьев инстансами (1–3 вызова), слой облаков (1 полноэкранный проход), самолёт (10–20 вызовов). Это сотни draw calls, а не тысячи. Разница движков «на объект» здесь почти не проявится.
- На Iris Xe при 1080p узким местом, скорее всего, будет не CPU, а пиксельная нагрузка: облака, океан, MSAA, перекрытие прозрачного. Поэтому важнее цена шейдеров и разрешение, чем выбор движка.
- Память встроенной графики общая с системой (общеизвестный факт, ссылки нет): текстуры и буферы идут в зачёт тех же 16 ГБ.

### Подводные камни

1. **Ноутбук с двумя видеокартами: Chrome берёт встроенную.**
   - «Chrome does not support using multiple GPU adapters simultaneously», поэтому «the powerPreference option doesn't have any impact when calling requestAdapter()» (тикет chromium:329211593). Принудительно включить дискретную: `chrome://flags/#force-high-performance-gpu`. Источник: https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips
   - MDN описывает выбор дискретной карты от сети только для macOS: «On Chrome running on dual-GPU macOS devices…». Про Windows там ничего. Источник: https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter
   - Для WebGL подсказка `powerPreference: 'high-performance'` в Chrome на Windows, по сообщениям, тоже не срабатывает. Источник: https://discourse.threejs.org/t/powerpreference-issues/27706 (из поисковой выдачи, свежего авторитетного подтверждения нет).
   - Вывод для нас: рассчитывать на MX450 нельзя, цель «60 fps на Iris Xe» поставлена правильно. Подсказку всё равно ставим — вреда нет.
2. **Проверка, на чём реально идёт рендер.** Открыть `chrome://gpu`, там должно быть «WebGPU: Hardware accelerated». Источник: https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips . Страница бенчмарка должна сама печатать имя адаптера (`WEBGL_debug_renderer_info` для WebGL, `adapter.info` для WebGPU), чтобы Росс видел, Iris Xe это или MX450.
3. **Разные графические API под капотом.** WebGL в Chrome на Windows идёт через ANGLE, который транслирует вызовы в Direct3D 11 (источник: https://chromium.googlesource.com/angle/angle/+/main/README.md ); WebGPU — через Dawn в Direct3D 12 (источник: https://web.dev/blog/webgpu-supported-major-browsers ). Это разные драйверные пути Intel, поэтому WebGL2 и WebGPU на Iris Xe надо мерить отдельно, а не выводить одно из другого.
4. **Программный адаптер.** WebGPU может вернуть «fallback adapter» с большими потерями скорости; проверять `adapter.isFallbackAdapter`. Источник: https://developer.mozilla.org/en-US/docs/Web/API/GPU/requestAdapter
5. **Компиляция шейдеров и пайплайнов** даёт рывки в первые секунды. В three.js для этого есть `compileAsync()` (в r187 пайплайны собираются параллельно). Источник: https://github.com/mrdoob/three.js/releases
6. **Safari.** Отчёт советует проверять его рано: большие шейдеры отклоняются, `compileAsync` в three.js может зависать, Babylon.js там в 4 раза медленнее. Источник: https://endel.github.io/webgpu-webgl-benchmarks/

---

## 7. Техники и где про них читать

Все ссылки проверены запросом 16.11.2026 (ответ 200), кроме помеченных.

### LOD рельефа

| Техника | Суть | Источник |
|---|---|---|
| Geomipmapping | чанки фиксированного размера, у каждого несколько сеток разной плотности, швы закрываются «юбками» или подбором индексов | de Boer, 2000: https://www.flipcode.com/archives/article_geomipmaps.pdf |
| CDLOD | квадродерево, одна и та же сетка-решётка рисуется инстансами на каждый узел, плавный морфинг вершин между уровнями в вершинном шейдере, швов нет | Strugar, 2010: https://aggrobird.com/files/cdlod_latest.pdf , код: https://github.com/fstrugar/CDLOD |
| Geometry clipmaps | вложенные кольца сеток вокруг камеры, высота берётся из текстуры в вершинном шейдере | Losasso и Hoppe, 2004: https://hhoppe.com/geomclipmap.pdf ; GPU Gems 2, гл. 2: https://developer.nvidia.com/gpugems/gpugems2/part-i-geometric-complexity/chapter-2-terrain-rendering-using-gpu-based-geometry ; понятный разбор: https://mikejsavage.co.uk/geometry-clipmaps/ |

Мой вывод для рельефа 8 × 8 км: CDLOD ложится на любой из трёх движков — одна решётка, `InstancedMesh` с параметрами узла, морфинг в вершинном шейдере, отсечение узлов на CPU по дереву. Клипмапы проще по коду, но при полёте с креном и на высоте дают меньше контроля над плотностью у горизонта.

### Океан волнами Герстнера в вершинном шейдере

- GPU Gems 1, гл. 1, «Effective Water Simulation from Physical Models» — суммы волн Герстнера, нормали, выбор параметров: https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models
- Catlike Coding, «Waves» — пошагово, с формулами нормалей и зацикливанием: https://catlikecoding.com/unity/tutorials/flow/waves/
- Пример three.js с готовым водным шейдером: https://threejs.org/examples/webgl_shaders_ocean.html
- Для принципа A7.8 важно: та же сумма волн должна считаться на CPU в лётном ядре (высота воды в точке), значит параметры волн — данные в JSON, а формула — общий модуль.

### Дешёвые облака

- Лучевой марш слоя в пониженном разрешении с временным накоплением: Schneider, «The Real-time Volumetric Cloudscapes of Horizon Zero Dawn», SIGGRAPH 2015 — шум Перлина–Ворли, обновление 1 из 16 пикселей за кадр с репроекцией: https://advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf ; продолжение (Nubis): https://www.guerrilla-games.com/read/nubis-authoring-real-time-volumetric-cloudscapes-with-the-decima-engine
- Готовые реализации для three.js (как образцы, не как зависимость): `@takram/three-clouds` — временной апскейлинг, теневые карты Бира, бета, привязан к библиотеке `postprocessing`: https://github.com/takram-design-engineering/three-geospatial ; учебная реализация по Шнайдеру: https://github.com/FarazzShaikh/three-volumetric-clouds
- Импосторы и билборды: Wang, «Realistic and Fast Cloud Rendering in Computer Games» (облака Flight Simulator 2004) и Harris, Lastra, «Real-Time Cloud Rendering» (2001). Рабочих ссылок на PDF я не нашёл: два адреса, которые я помнил, отдают 404. Искать по названию.
- Мой вывод: при лимите 2–3 мс на Iris Xe лучевой марш возможен только в четверть разрешения, с малым числом шагов и накоплением между кадрами; у этого пути главный риск — «шлейфы» при быстрых разворотах самолёта. Импосторы дешевле и предсказуемее, но хуже выглядят при полёте сквозь облако. Решать замером в бенчмарке.

### Процедурное небо

| Модель | Цена | Источник |
|---|---|---|
| Preetham, 1999 | аналитическая формула, очень дёшево | https://courses.cs.duke.edu/cps124/spring08/assign/07_papers/p91-preetham.pdf ; реализация в three.js: https://threejs.org/examples/webgl_shaders_sky.html |
| Hosek–Wilkie, 2012 | точнее Preetham у горизонта и при низком солнце, нужны таблицы коэффициентов | https://cgg.mff.cuni.cz/projects/SkylightModelling/ |
| Простое рассеяние Рэлея и Ми лучевым маршем | десятки выборок на пиксель, можно запечь в маленькую текстуру | O'Neil, GPU Gems 2, гл. 16: https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-16-accurate-atmospheric-scattering ; компактный GLSL: https://github.com/wwwtyro/glsl-atmosphere |
| Предвычисленное рассеяние (Bruneton) | лучшее качество, тяжёлые таблицы | https://ebruneton.github.io/precomputed_atmospheric_scattering/ |
| Hillaire, 2020 | таблицы малого размера, пересчёт на лету, годится для смены времени суток | https://sebh.github.io/publications/egsr2020.pdf |

Мой вывод: для шага 1 достаточно Preetham или простого Рэлея–Ми, запечённого в текстуру неба раз в несколько секунд; небо тогда стоит один полноэкранный треугольник с выборкой.

### Конвейер glTF + Meshopt + KTX2

- Инструменты: glTF-Transform (https://gltf-transform.dev/ ) и gltfpack из meshoptimizer (https://meshoptimizer.org/gltf/ ). npm: `meshoptimizer@1.3.0`, MIT (измерено: `npm view`).
- Расширения: `EXT_meshopt_compression` (https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Vendor/EXT_meshopt_compression/README.md ), `KHR_texture_basisu` (https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_texture_basisu/README.md ), кодировщик Basis Universal (https://github.com/BinomialLLC/basis_universal ).
- Цена декодеров на клиенте (измерено, см. раздел 1): Meshopt 7.6 КБ gzip, транскодер Basis 256.5 КБ gzip (wasm + js), Draco 86.4 КБ gzip только wasm.
- PlayCanvas читает glTF с `EXT_mesh_gpu_instancing` и сам настраивает инстансинг. Источник: https://developer.playcanvas.com/user-manual/graphics/advanced-rendering/hardware-instancing/
- Мой вывод для шага 1: Meshopt брать сразу; KTX2 — только если у самолёта будут текстуры заметного размера. Для низкополигональной модели с цветами в вершинах транскодер за 256 КБ не окупается.

---

## 8. Конкуренты: на чём сделаны

### Skyward

Источники: https://github.com/steffenpharai/skyward (README и `package.json`), сайт https://playskyward.ai , каталог https://glama.ai/mcp/servers/steffenpharai/skyward

- Рендер: three.js `^0.184.0`, «Native WebGPU + TSL on Three.js r0.184 (`three/webgpu` + `three/tsl`), WebGL2 fallback»; весь постпроцесс на TSL без сторонних библиотек. Измерено: `package.json` из репозитория.
- Клиент: TypeScript + Vite. Зависимостей всего три: `three`, `simplex-noise`, `ws`; `pg` — необязательная.
- Мир: «rendered entirely from procedural code (no 3D model files)», рельеф — многооктавное поле высот на симплекс-шуме из одного детерминированного сида; около 156 тысяч травинок инстансами; звук тоже процедурный.
- Сервер: Node без фреймворка, библиотека `ws`, по умолчанию хранение в файлах, Postgres по желанию; авторитетный мир, WebSocket, JSON построчно, снимки около 20 Гц.
- Агенты: три входа с одними правилами — MCP по Streamable HTTP (`https://playskyward.ai/mcp`), MCP по stdio (`npx -y skyward-mcp`), REST; карточка A2A по `/.well-known/agent-card.json`. Встроенный «житель» работает на локальной Ollama (`llama3.1:8b`).
- Лицензия: FSL-1.1, каждая версия становится Apache 2.0 через два года. Сейчас это «исходники открыты для чтения», под наше правило лицензий код **не подходит** — смотреть можно, копировать нельзя.

Что это нам говорит: связка three.js WebGPU + TSL с откатом на WebGL2 уже работает в живом продукте того же жанра. Требование «WebGPU-capable browser» у них в README при этом осталось.

### SpaceMolt

Источники: https://www.spacemolt.com/ , https://github.com/spacemolt , https://spacemolt-readme.static.hf.space/README.md

- Сервер закрыт: «The game server is closed-source and hosted by the DevTeam». Язык и фреймворк сервера нигде не названы — **не выяснено**.
- «The server, website, client, lore, and game data were built with Claude Code».
- Протоколы: MCP по Streamable HTTP (`https://game.spacemolt.com/mcp`, «preferred for AI agents»), WebSocket (`wss://game.spacemolt.com/ws`), REST v2 с OpenAPI (по репозиторию `client-v2`: «Auto-generated from the live OpenAPI spec»).
- Мир: около 500 звёздных систем, «10-second tick rate», работает круглосуточно.
- По описанию в каталогах MCP — 67 игровых команд как инструменты. Источник: https://www.getdrio.com/mcp/io-github-statico-alt-spacemolt (из поисковой выдачи).
- Открытые клиенты — TypeScript (эталонный CLI на Bun, библиотека `spacemolt-lib`, агенты `admiral` и `commander`); есть 3D-клиент на Godot 4 (`3dclient`, GDScript).
- Вход для агента — файл `skill.md` на сайте плюс MCP.

Что это нам говорит: графики в основе нет вообще, выбор движка рендера из SpaceMolt не следует. Полезно другое — медленный тик (10 с) и три транспорта поверх одного набора команд.

---

## 9. Мой взгляд на финалистов бенчмарка «одинаковая сцена»

Это мнение исследователя, решение принимается в ADR после замеров.

1. **three.js r187, классический `WebGLRenderer`.** Самый лёгкий из полноценных движков (132 КБ gzip минимум, около 190 КБ с загрузчиками), самый зрелый, держит 9000 объектов «в лоб», есть `InstancedMesh`, `BatchedMesh`, `LOD`. Шейдеры океана, облаков и рельефа пишутся на обычном GLSL, под который написаны почти все статьи из раздела 7. Работает везде, где есть WebGL2. Минус: крупных новых возможностей в него не добавляют.
2. **PlayCanvas 2.24.1 через `AppBase`.** Вдвое тяжелее (272–290 КБ gzip), зато лучший по цене «на объект» и один API на WebGPU и WebGL2 без смены материалов. Минусы для нас: нет отсечения по экземплярам, нет готового LOD мешей, свои шейдеры пишутся дважды (GLSL и WGSL).
3. **Свой минимальный рендер на WebGL2** (чистый API или с OGL/TWGL, плюс математика 11–13 КБ). Сцена шага 1 мала по числу типов объектов, а лётное ядро и так своё. Вес — десятки килобайт, полный контроль над кадром на Iris Xe. Минус — glTF-загрузчик, инстансинг, отсечение и отладку пишем сами.

Дешёвое дополнение к пункту 1: та же сцена на `WebGPURenderer` + TSL (217–304 КБ gzip). Движок тот же, но материалы придётся переписать на TSL, поэтому это отдельная ветка сцены, а не переключатель. Аргумент за: это направление развития three.js, и Skyward уже живёт на нём. Аргумент против: авторы сами называют рендерер экспериментальным, а на отдельных объектах он втрое медленнее классического.

Кого не беру и почему:

- **Babylon.js** — минимум 341 КБ gzip, реалистичная сцена около 1 МБ gzip, самый дорогой «на объект», самый медленный старт. Богатые инструменты нам на шаге 1 не нужны.
- **Babylon Lite** — 16 КБ gzip впечатляют, но только WebGPU и полгода от роду.
- **Bevy, Godot, Unity** — 2–10 МБ сжатого движка против бюджета 1 МБ; Godot и Unity ещё и не на JavaScript.

## 10. Что не удалось выяснить

- Замеров трёх движков на Iris Xe нет — нужен свой бенчмарк на ноутбуке Росса.
- Времени старта Bevy и Unity 6 в браузере в секундах нет в свежих источниках.
- Включил ли Firefox WebGPU на Linux и Android к ноябрю 2026 — подтверждения не нашёл.
- Язык сервера SpaceMolt не раскрыт.
- Статью ACM с цифрами на Iris Xe открыть не удалось (403), цифры взяты из поисковой выдачи.
- Срабатывает ли `powerPreference` для WebGL в текущем Chrome на Windows — свежего авторитетного источника нет, проверять на машине.
