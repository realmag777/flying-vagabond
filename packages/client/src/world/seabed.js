// The floor of the open sea: one formula shared by the physics (the diving boat rests on it) and by
// the shader that draws it, like the waves. Near an island the island's own ground takes over.

// Height of the sea bed (m, negative) at a point of the open sea.
export function openSeabed(north, east) {
  return -44 - 6 * Math.sin(north / 170) * Math.cos(east / 230) - 3 * Math.sin((north + east) / 90);
}

// GLSL: the same formula. `p` is (east, north) in metres.
export const SEABED_GLSL = /* glsl */ `
float openSeabed(vec2 p) {
  return -44.0 - 6.0 * sin(p.y / 170.0) * cos(p.x / 230.0) - 3.0 * sin((p.y + p.x) / 90.0);
}
`;
