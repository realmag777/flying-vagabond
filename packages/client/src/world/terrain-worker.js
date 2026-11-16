// Web Worker: generates the island off the main thread and hands the buffers over without copying.
import { generateTerrain } from './terrain-gen.js';

self.onmessage = (event) => {
  const t0 = performance.now();
  const terrain = generateTerrain(event.data);
  terrain.generationMs = performance.now() - t0;
  self.postMessage(terrain, [terrain.heights.buffer, terrain.colors.buffer, terrain.normals.buffer, terrain.trees.buffer]);
};
