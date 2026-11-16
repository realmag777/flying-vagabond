// Web Worker: generates the islands off the main thread, one after another, and hands each one over
// without copying. The first island in the list arrives first, so the game can start on it while the
// rest of the archipelago is still being built.
import { generateIsland } from './terrain-gen.js';

self.onmessage = (event) => {
  for (const island of event.data.islands) {
    const t0 = performance.now();
    const terrain = generateIsland(island);
    terrain.generationMs = performance.now() - t0;
    const buffers = [terrain.heights.buffer, terrain.colors.buffer, terrain.normals.buffer, terrain.trees.buffer];
    if (terrain.under) buffers.push(terrain.under.buffer);
    self.postMessage({ island, terrain }, buffers);
  }
  self.postMessage({ done: true });
};
