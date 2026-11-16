// A coarse map of the whole sea: how shallow the water is at every point. The ocean shader reads it to
// tint the water near the shores of every island (one small texture instead of one per island), and
// the HUD map is drawn from the same islands.

import * as THREE from 'three';
import { NO_GROUND, sampleHeight } from '../world/terrain-gen.js';

export class ShoreMap {
  constructor(worldDef, resolution = 2048) {
    let minN = Infinity;
    let maxN = -Infinity;
    let minE = Infinity;
    let maxE = -Infinity;
    for (const island of worldDef.islands) {
      const half = island.size / 2;
      minN = Math.min(minN, island.north - half);
      maxN = Math.max(maxN, island.north + half);
      minE = Math.min(minE, island.east - half);
      maxE = Math.max(maxE, island.east + half);
    }
    this.centerNorth = (minN + maxN) / 2;
    this.centerEast = (minE + maxE) / 2;
    this.size = Math.max(maxN - minN, maxE - minE) + 2000;
    this.resolution = resolution;
    this.data = new Uint8Array(resolution * resolution);
    this.texture = new THREE.DataTexture(this.data, resolution, resolution, THREE.RedFormat, THREE.UnsignedByteType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  // Writes one sea-level island into the map (floating islands do not touch the water).
  addIsland(island, terrain) {
    if (island.type === 'floating') return;
    const res = this.resolution;
    const texel = this.size / res;
    const toIndex = (v, center) => Math.floor((v - center) / texel + res / 2);
    const i0 = Math.max(0, toIndex(island.east - island.size / 2, this.centerEast));
    const i1 = Math.min(res - 1, toIndex(island.east + island.size / 2, this.centerEast));
    const j0 = Math.max(0, toIndex(island.north - island.size / 2, this.centerNorth));
    const j1 = Math.min(res - 1, toIndex(island.north + island.size / 2, this.centerNorth));
    for (let j = j0; j <= j1; j++) {
      const north = (j + 0.5 - res / 2) * texel + this.centerNorth - island.north;
      for (let i = i0; i <= i1; i++) {
        const east = (i + 0.5 - res / 2) * texel + this.centerEast - island.east;
        const h = sampleHeight(terrain.heights, terrain.size, terrain.grid, north, east);
        if (h === NO_GROUND) continue;
        // 255 on land and in ankle-deep water, 0 where the sea is 14 m deep or more
        const v = h >= 0 ? 255 : Math.max(0, 1 + h / 14) * 255;
        if (v > this.data[j * res + i]) this.data[j * res + i] = v;
      }
    }
    this.texture.needsUpdate = true;
  }
}

// A small picture of an island for the HUD map: land colours, transparent sea.
export function islandThumbnail(terrain, pixels = 72) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(pixels, pixels);
  const g1 = terrain.grid + 1;
  for (let y = 0; y < pixels; y++) {
    // north is up on the map, so the top row is the northern edge
    const j = Math.min(terrain.grid, Math.round((1 - (y + 0.5) / pixels) * terrain.grid));
    for (let x = 0; x < pixels; x++) {
      const i = Math.min(terrain.grid, Math.round(((x + 0.5) / pixels) * terrain.grid));
      const k = j * g1 + i;
      const h = terrain.heights[k];
      const o = (y * pixels + x) * 4;
      if (h === NO_GROUND || h < 0.5) continue;
      image.data[o] = terrain.colors[k * 4];
      image.data[o + 1] = terrain.colors[k * 4 + 1];
      image.data[o + 2] = terrain.colors[k * 4 + 2];
      image.data[o + 3] = 235;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
