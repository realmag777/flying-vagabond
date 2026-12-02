// Web Worker: works out the baked light of an island for a new position of the sun (or the moon),
// so that changing the time of day never holds a frame up.
import { bakeLight } from './terrain-gen.js';

self.onmessage = (event) => {
  const { id, run, terrain, sun } = event.data;
  const data = bakeLight(terrain, sun);
  self.postMessage({ id, run, data }, [data.buffer]);
};
