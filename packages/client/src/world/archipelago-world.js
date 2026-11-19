// The game world as the flight core sees it: many islands in one ocean, some of them in the air.
// Pure logic (no rendering): the same code answers the physics in the browser and in Node tests.
//
// The core asks: "what is under this point, given its altitude?" The answer is the highest surface
// that is not above the point: the top of a floating island, the ground of an ordinary island, or
// the sea with its waves.

import { CELL, NO_GROUND, GROUND_SURFACE, islandRects, sampleHeight } from './terrain-gen.js';
import { waveHeight } from './waves.js';
import { openSeabed } from './seabed.js';

const SURFACE_ID = { asphalt: 0, grass: 1, water: 2, sand: 3, snow: 4 };
const SURFACE_WATER = 2;
// A point this far below the top of a floating island still counts as "on it" (wheels sink into the
// suspension); deeper than that it is inside the rock or underneath.
const TOP_TOLERANCE = 4;

export class ArchipelagoWorld {
  constructor(worldDef) {
    this.def = worldDef;
    this.time = 0; // set by the game loop; drives the waves
    this.islands = []; // loaded islands, floating ones first
    this.airfields = [];
    for (const island of worldDef.islands) {
      const base = island.altitude || 0;
      for (const a of island.airfields || []) {
        this.airfields.push({
          id: a.id,
          name: a.name,
          islandId: island.id,
          floating: island.type === 'floating',
          elevation: base + (a.elevation || 0), // world altitude of the runway
          runway: {
            north: island.north + a.runway.north,
            east: island.east + a.runway.east,
            headingDeg: a.runway.headingDeg,
            length: a.runway.length,
            width: a.runway.width,
            surface: a.runway.surface || 'asphalt',
          },
        });
      }
    }
  }

  // Registers the generated terrain of an island; until then the island simply is not there.
  addIsland(def, terrain) {
    const half = def.size / 2;
    const entry = {
      def,
      id: def.id,
      north: def.north,
      east: def.east,
      half,
      size: def.size,
      grid: terrain.grid,
      heights: terrain.heights,
      under: terrain.under,
      floating: def.type === 'floating',
      base: def.altitude || 0,
      ground: SURFACE_ID[GROUND_SURFACE[def.look || def.type] || 'grass'],
      gravity: def.gravity ?? 1, // weaker pull on and around a small body (the Moon)
      rects: islandRects(def).map((r) => ({ ...r, surfaceId: SURFACE_ID[r.surface] ?? 0 })),
      maxHeight: terrain.maxHeight,
    };
    this.islands.push(entry);
    this.islands.sort((a, b) => Number(b.floating) - Number(a.floating));
    return entry;
  }

  airfield(id) {
    return this.airfields.find((a) => a.id === id) || this.airfields[0];
  }

  // Airfield whose runway is nearest to a point.
  nearestAirfield(north, east) {
    let best = this.airfields[0];
    let bestD = Infinity;
    for (const a of this.airfields) {
      const d = Math.hypot(a.runway.north - north, a.runway.east - east);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  _type(island, ln, le) {
    const rects = island.rects;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const dn = ln - r.n;
      const de = le - r.e;
      const along = dn * r.cos + de * r.sin;
      const across = -dn * r.sin + de * r.cos;
      if (along <= r.halfLength && along >= -r.halfLength && across <= r.halfWidth && across >= -r.halfWidth) return r.surfaceId;
    }
    return island.ground;
  }

  // out.height: metres above sea level; out.type: surface id (data/surfaces.json).
  // altitude: height of the asking point; omit it to get the topmost surface.
  surface(north, east, out, altitude) {
    const islands = this.islands;
    for (let k = 0; k < islands.length; k++) {
      const island = islands[k];
      const ln = north - island.north;
      const le = east - island.east;
      if (ln <= -island.half || ln >= island.half || le <= -island.half || le >= island.half) continue;
      const h = sampleHeight(island.heights, island.size, island.grid, ln, le);
      if (h === NO_GROUND) continue;
      if (island.floating) {
        const top = island.base + h;
        if (altitude !== undefined && altitude < top - TOP_TOLERANCE) {
          // below the top surface: either inside the rock (a collision) or flying underneath
          const thickness = sampleHeight(island.under, island.size, island.grid, ln, le);
          if (altitude < top - thickness) continue; // underneath: look further down
        }
        out.height = top;
        out.type = this._type(island, ln, le);
        return;
      }
      const sea = waveHeight(north, east, this.time);
      if (h < sea) break; // sea bed: the answer is water
      out.height = h;
      out.type = this._type(island, ln, le);
      return;
    }
    out.height = waveHeight(north, east, this.time);
    out.type = SURFACE_WATER;
  }

  // Height of the sea floor under a point (negative). Near an island its own ground, sloping down
  // into the sea, takes over from the floor of the open sea.
  seabed(north, east) {
    const open = openSeabed(north, east);
    const islands = this.islands;
    for (let k = 0; k < islands.length; k++) {
      const island = islands[k];
      if (island.floating) continue;
      const ln = north - island.north;
      const le = east - island.east;
      if (ln <= -island.half || ln >= island.half || le <= -island.half || le >= island.half) continue;
      const h = sampleHeight(island.heights, island.size, island.grid, ln, le);
      if (h !== NO_GROUND && h > open) return h;
    }
    return open;
  }

  // Pull of gravity at a point as a share of the normal one: 1 everywhere except near a body that
  // has its own (`gravity` of an island). The change is gradual, so nothing jolts on the way.
  gravity(north, east, altitude) {
    const islands = this.islands;
    for (let k = 0; k < islands.length; k++) {
      const island = islands[k];
      if (island.gravity === 1) continue;
      const below = (altitude - (island.base - 6000)) / 5000; // 0 far below the body, 1 a kilometre under it
      const aside = (island.half * 2.5 - Math.hypot(north - island.north, east - island.east)) / island.half;
      const t = Math.min(below < 0 ? 0 : below > 1 ? 1 : below, aside < 0 ? 0 : aside > 1 ? 1 : aside);
      if (t > 0) return 1 + (island.gravity - 1) * t * t * (3 - 2 * t);
    }
    return 1;
  }

  // Convenience for cameras and placing things: height of the surface under a point.
  heightAt(north, east, altitude) {
    const out = { height: 0, type: 0 };
    this.surface(north, east, out, altitude);
    return out.height;
  }
}

export { CELL };
