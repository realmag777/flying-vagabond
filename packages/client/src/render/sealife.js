// What is seen of the fishing and the sharks: a float on the water by the craft (it dips at a bite)
// and sharks - a dark back under the surface with a fin above it. Built by code.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial } from './common.js';
import { waveHeight } from '../world/waves.js';

export function createSeaLifeView(maxSharks = 3) {
  const group = new THREE.Group();
  // the float: a red and white bobber with a thin mast
  const fb = new MeshBuilder();
  fb.box(0, 0.05, 0, 0.34, 0.3, 0.34, [0.95, 0.95, 0.95]);
  fb.box(0, 0.32, 0, 0.3, 0.26, 0.3, [0.9, 0.15, 0.12]);
  fb.box(0, 0.75, 0, 0.05, 0.6, 0.05, [0.15, 0.15, 0.15]);
  const bobber = new THREE.Mesh(fb.build(), createLitMaterial());
  bobber.visible = false;
  group.add(bobber);
  // a shark: back, fin and tail. Forward is -z.
  const sb = new MeshBuilder();
  const GREY = [0.3, 0.36, 0.42];
  const DARK = [0.2, 0.25, 0.3];
  sb.loft(
    [
      [
        [0, -0.3, -3.2],
        [0.05, -0.25, -3.2],
        [0, -0.2, -3.2],
        [-0.05, -0.25, -3.2],
      ],
      [
        [0, -0.9, -1.6],
        [0.55, -0.35, -1.6],
        [0, 0.05, -1.6],
        [-0.55, -0.35, -1.6],
      ],
      [
        [0, -1.0, 0.2],
        [0.65, -0.4, 0.2],
        [0, 0.12, 0.2],
        [-0.65, -0.4, 0.2],
      ],
      [
        [0, -0.6, 2.2],
        [0.25, -0.35, 2.2],
        [0, -0.1, 2.2],
        [-0.25, -0.35, 2.2],
      ],
    ],
    (s, i) => (i === 1 || i === 2 ? GREY : DARK),
  );
  // the fin everybody knows, and the tail
  sb.tri([0, 0.05, -0.9], [0, 1.25, 0.25], [0, 0.05, 0.55], DARK);
  sb.tri([0, 0.05, 0.55], [0, 1.25, 0.25], [0, 0.05, -0.9], DARK);
  sb.tri([0, -0.35, 2.1], [0, 0.85, 3.3], [0, -0.3, 2.9], DARK);
  sb.tri([0, -0.3, 2.9], [0, 0.85, 3.3], [0, -0.35, 2.1], DARK);
  // white water where the fin cuts the surface: this is what is seen from far away
  sb.quad([-0.9, 0.5, -1.4], [0.9, 0.5, -1.4], [1.6, 0.5, 2.6], [-1.6, 0.5, 2.6], [0.92, 0.96, 1]);
  const sharkGeometry = sb.build();
  const sharkMaterial = createLitMaterial({ side: THREE.DoubleSide });
  const sharks = [];
  for (let i = 0; i < maxSharks; i++) {
    const mesh = new THREE.Mesh(sharkGeometry, sharkMaterial);
    mesh.visible = false;
    mesh.scale.setScalar(2.3);
    group.add(mesh);
    sharks.push(mesh);
  }
  return {
    group,
    // line: { out: bool, bite: bool, north, east } (where the float is); list: sharks of the rules; time: seconds
    update(line, list, time) {
      bobber.visible = line.out;
      if (line.out) {
        const sea = waveHeight(line.north, line.east, time);
        // at a bite the float is pulled under in jerks
        const dip = line.bite ? 0.35 + 0.25 * Math.sin(time * 22) : 0.04 * Math.sin(time * 2.3);
        bobber.position.set(line.east, sea - dip, -line.north);
        bobber.rotation.z = line.bite ? 0.3 * Math.sin(time * 17) : 0.08 * Math.sin(time * 1.7);
      }
      for (let i = 0; i < sharks.length; i++) {
        const s = list[i];
        sharks[i].visible = !!s;
        if (!s) continue;
        const sea = waveHeight(s.north, s.east, time);
        // the back just under the surface, the fin above it; in the attack it comes up
        sharks[i].position.set(s.east, sea - (s.phase === 'attack' ? 0.5 : 1.25), -s.north);
        sharks[i].rotation.set(0, -s.heading + 0.12 * Math.sin(time * 5 + i), 0);
      }
    },
  };
}
