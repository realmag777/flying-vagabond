// World interface used by the flight core.
//
// The core never knows what the world is made of. It only asks:
//   world.surface(north, east, out, altitude) -> fills out.height (metres above sea level, up is positive)
//                                                 and out.type (surface id from data/surfaces.json)
// `altitude` is the height of the asking point. A world with islands in the air uses it to tell the
// top of a floating island from the ground far below it; simple worlds may ignore it.
// Water is a first-class surface type, not "the floor": its height is the wave height at that point.

export const SURFACE_ASPHALT = 0;
export const SURFACE_GRASS = 1;
export const SURFACE_WATER = 2;
export const SURFACE_SAND = 3;
export const SURFACE_SNOW = 4;

// Builds the friction lookup (indexed by surface id) from data/surfaces.json.
export function makeSurfaceTable(surfaces) {
  const table = [];
  for (const key of Object.keys(surfaces)) {
    const s = surfaces[key];
    if (typeof s !== 'object' || typeof s.id !== 'number') continue;
    table[s.id] = {
      name: key,
      rolling: s.rolling,
      brake: s.brake,
      lateral: s.lateral,
      solid: s.solid,
      roughness: s.roughness || 0,
    };
  }
  return table;
}

function makeRect(def) {
  const a = (def.headingDeg * Math.PI) / 180;
  return { n: def.north, e: def.east, cos: Math.cos(a), sin: Math.sin(a), halfLength: def.length / 2, halfWidth: def.width / 2 };
}

function insideRect(r, north, east) {
  const dn = north - r.n;
  const de = east - r.e;
  const along = dn * r.cos + de * r.sin;
  const across = -dn * r.sin + de * r.cos;
  return Math.abs(along) <= r.halfLength && Math.abs(across) <= r.halfWidth;
}

// Flat island with one airfield, described by data/airfields/*.json.
// Used by headless tests and by the test pilot; the client replaces it with the terrain world.
export function createFlatWorld(airfield) {
  const rects = [makeRect(airfield.runway)];
  for (const area of airfield.pavedAreas || []) rects.push(makeRect(area));
  const radius = airfield.islandRadius ?? Infinity;
  const elevation = airfield.elevation || 0;
  return {
    airfield,
    surface(north, east, out) {
      if (north * north + east * east > radius * radius) {
        out.height = 0;
        out.type = SURFACE_WATER;
        return;
      }
      out.height = elevation;
      out.type = SURFACE_GRASS;
      for (let i = 0; i < rects.length; i++) {
        if (insideRect(rects[i], north, east)) {
          out.type = SURFACE_ASPHALT;
          return;
        }
      }
    },
  };
}
