// The game world as the flight core sees it: height and surface type under a point.
// Built from the generated heightmap; replaces the flat test world of the headless tests.

import { SURFACE_ASPHALT, SURFACE_GRASS, SURFACE_WATER } from '../../../flight-core/src/index.js';
import { airfieldRects, sampleHeight } from './terrain-gen.js';
import { waveHeight } from './waves.js';

export class TerrainWorld {
  constructor(terrain, airfield) {
    this.airfield = airfield;
    this.heights = terrain.heights;
    this.size = terrain.size;
    this.grid = terrain.grid;
    this.rects = airfieldRects(airfield);
    this.time = 0; // set by the game loop; drives the waves
  }

  heightAt(north, east) {
    return sampleHeight(this.heights, this.size, this.grid, north, east);
  }

  surface(north, east, out) {
    const half = this.size / 2;
    const inside = north > -half && north < half && east > -half && east < half;
    const ground = inside ? sampleHeight(this.heights, this.size, this.grid, north, east) : -30;
    const sea = waveHeight(north, east, this.time);
    if (ground < sea) {
      out.height = sea;
      out.type = SURFACE_WATER;
      return;
    }
    out.height = ground;
    out.type = SURFACE_GRASS;
    const rects = this.rects;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const dn = north - r.n;
      const de = east - r.e;
      const along = dn * r.cos + de * r.sin;
      const across = -dn * r.sin + de * r.cos;
      if (along <= r.halfLength && along >= -r.halfLength && across <= r.halfWidth && across >= -r.halfWidth) {
        out.type = SURFACE_ASPHALT;
        return;
      }
    }
  }
}
