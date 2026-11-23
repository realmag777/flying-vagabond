// A pier where boats and seaplanes trade: planks on posts running from the deep water towards the
// land, a shed, crates, a crane and a lamp. Built by code; it is not solid (like the houses).

import * as THREE from 'three';
import { MeshBuilder, createHouseMaterial, SURFACE } from './common.js';

// port: { north, east, headingDeg } in world coordinates (the heading looks from the sea to the land).
// Returns { group, centre }.
export function createPort(port) {
  const b = new MeshBuilder();
  const WOOD = [0.5, 0.38, 0.25];
  const DARK = [0.2, 0.17, 0.14];
  const LENGTH = 84;
  const DECK = 1.9;
  // local: z runs from the head of the pier (0, in the deep water) towards the land (-LENGTH)
  b.kind = SURFACE.planks;
  b.box(0, DECK, -LENGTH / 2, 6, 0.3, LENGTH, WOOD);
  b.box(0, DECK, 4, 20, 0.3, 14, WOOD); // the head: a wide platform
  b.kind = SURFACE.plain;
  for (let z = 6; z >= -LENGTH; z -= 9) for (const x of [-2.7, 2.7]) b.box(x, DECK / 2 - 1.2, z, 0.5, DECK + 2.4, 0.5, DARK);
  for (const x of [-9.5, 9.5]) for (const z of [-2, 10]) b.box(x, DECK / 2 - 1.2, z, 0.5, DECK + 2.4, 0.5, DARK);
  // a shed with a bright roof, crates and barrels
  b.kind = SURFACE.planks;
  b.box(-5.5, DECK + 1.5, 6, 6, 2.8, 5, [0.9, 0.88, 0.8]);
  b.kind = SURFACE.plaster;
  b.box(-5.5, DECK + 3.05, 6, 6.8, 0.3, 5.8, [0.86, 0.3, 0.2]);
  b.kind = SURFACE.window;
  b.box(-5.5, DECK + 1.7, 8.52, 1.2, 0.9, 0.1, [1.0, 0.78, 0.42]);
  b.kind = SURFACE.plain;
  for (const [x, z, s] of [
    [3, 8, 1.3],
    [4.6, 8.2, 1.1],
    [3.6, 6.4, 1.0],
    [7, 3, 1.4],
    [8, 0.5, 1.1],
  ])
    b.box(x, DECK + 0.15 + s / 2, z, s, s, s, [0.62, 0.45, 0.26]);
  // a crane: a post and a jib over the water
  b.box(7.5, DECK + 3.5, 9, 0.5, 7, 0.5, [0.95, 0.7, 0.1]);
  b.box(7.5, DECK + 6.8, 12.5, 0.4, 0.4, 7.5, [0.95, 0.7, 0.1]);
  b.box(7.5, DECK + 5.4, 15.8, 0.1, 2.6, 0.1, DARK);
  // bollards and a lamp
  for (const x of [-9, -3, 3, 9]) b.box(x, DECK + 0.45, 10.4, 0.45, 0.6, 0.45, DARK);
  b.box(0, DECK + 2.6, -LENGTH + 2, 0.25, 5, 0.25, DARK);
  b.kind = SURFACE.window;
  b.box(0, DECK + 5.2, -LENGTH + 2, 0.7, 0.5, 0.7, [1, 0.95, 0.6]);
  b.kind = SURFACE.plain;
  const mesh = new THREE.Mesh(b.build(), createHouseMaterial());
  const group = new THREE.Group();
  group.add(mesh);
  group.position.set(port.east, 0, -port.north);
  // local -z must point along the heading (north = -z in the world, so a heading turns clockwise seen from above)
  group.rotation.y = (-port.headingDeg * Math.PI) / 180;
  group.updateMatrixWorld(true);
  return { group, centre: new THREE.Vector3(port.east, 2, -port.north) };
}
