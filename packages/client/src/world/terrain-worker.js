// Web Worker: generates the islands off the main thread, one after another, and hands each one over
// without copying. The first island in the list arrives first, so the game can start on it while the
// rest of the archipelago is still being built.
import { generateIsland, bakeLight } from './terrain-gen.js';

self.onmessage = (event) => {
  let first = true;
  for (const island of event.data.islands) {
    const t0 = performance.now();
    const terrain = generateIsland(island);
    terrain.generationMs = performance.now() - t0;
    // The light baked into the land (shadows of the mountains) takes about as long as the island.
    // The first island is handed over at once and its light follows a moment later; for the others
    // the light is worked out before the island is sent, so that none shows without its shadows.
    const bake = (source) => {
      const l0 = performance.now();
      const data = bakeLight(source, event.data.sun);
      return { id: island.id, data, ms: performance.now() - l0 };
    };
    const light = first ? null : bake(terrain);
    // the first island: a copy of what the baking needs, because the originals are handed over
    const copy = first ? { grid: terrain.grid, size: terrain.size, heights: terrain.heights.slice(), trees: terrain.trees.slice() } : null;
    const buffers = [terrain.heights.buffer, terrain.colors.buffer, terrain.normals.buffer, terrain.trees.buffer];
    if (terrain.under) buffers.push(terrain.under.buffer);
    self.postMessage({ island, terrain }, buffers);
    const ready = light || bake(copy);
    self.postMessage({ light: ready }, [ready.data.buffer]);
    first = false;
  }
  self.postMessage({ done: true });
};
