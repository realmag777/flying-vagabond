// Mission marker: a glowing circle on the ground or on the water with a column of light above it,
// so that the place is easy to find from the air and easy to stop in on the surface.

import * as THREE from 'three';
import { commonUniforms } from './common.js';

const COLORS = {
  pickup: new THREE.Color(1.0, 0.8, 0.22),
  delivery: new THREE.Color(0.3, 1.0, 0.5),
  busy: new THREE.Color(1.0, 1.0, 1.0),
};

function glowMaterial(beam) {
  return new THREE.ShaderMaterial({
    uniforms: commonUniforms({ uColor: { value: new THREE.Color(1, 1, 1) }, uStrength: { value: 1 }, uProgress: { value: -1 } }),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    defines: beam ? { BEAM: 1 } : {},
    vertexShader: /* glsl */ `
      varying float vH;
      varying float vAround;
      void main() {
        vH = position.y;
        vAround = atan(position.z, position.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uProgress;
      uniform float uTime;
      varying float vH;
      varying float vAround;
      void main() {
        #ifdef BEAM
          // a column fading upwards, with slow bands travelling up
          float a = 0.34 * pow(1.0 - vH, 1.6) * (0.75 + 0.25 * sin(vH * 60.0 - uTime * 2.5));
        #else
          // a wall of light: bright at the foot, with a rim line and bands moving up
          float foot = pow(1.0 - vH, 2.2);
          float bands = 0.5 + 0.5 * sin(vH * 14.0 - uTime * 3.0);
          float a = 0.75 * foot + 0.18 * bands * (1.0 - vH) + 0.5 * step(vH, 0.06);
          // while loading, the part of the circle that is "done" is brighter
          if (uProgress >= 0.0) {
            float turn = fract(vAround / 6.2831853 + 0.25);
            a *= turn < uProgress ? 1.5 : 0.45;
          }
        #endif
        gl_FragColor = vec4(uColor * a * uStrength, 1.0);
      }`,
  });
}

// Returns { group, update(marker, camera, time) } where marker is null (hidden) or
// { x, y, z, radius, kind: 'pickup' | 'delivery', progress: -1 or 0..1 } in render space.
export function createMissionMarker() {
  const group = new THREE.Group();
  // unit shapes: radius 1, from y = 0 to y = 1
  const wall = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0);
  const ring = new THREE.Mesh(wall, glowMaterial(false));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 8, true).translate(0, 0.5, 0), glowMaterial(true));
  ring.renderOrder = 3;
  beam.renderOrder = 3;
  ring.frustumCulled = false;
  beam.frustumCulled = false;
  group.add(ring, beam);
  group.visible = false;
  const tmp = new THREE.Vector3();

  const update = (marker, camera) => {
    if (!marker) {
      group.visible = false;
      return;
    }
    group.visible = true;
    group.position.set(marker.x, marker.y, marker.z);
    const distance = tmp.set(marker.x, marker.y, marker.z).distanceTo(camera.position);
    const color = marker.progress >= 0 ? COLORS.busy : COLORS[marker.kind] || COLORS.pickup;
    const tint = marker.progress >= 0 ? COLORS[marker.kind] : color;
    ring.scale.set(marker.radius, 5 + distance * 0.004, marker.radius);
    ring.material.uniforms.uColor.value.copy(color).lerp(tint, 0.6);
    ring.material.uniforms.uProgress.value = marker.progress;
    // the column keeps a visible width however far away it is
    const width = Math.max(2.5, distance * 0.004);
    beam.scale.set(width, 700, width);
    beam.material.uniforms.uColor.value.copy(tint);
    // close to the circle the column would only be in the way
    beam.material.uniforms.uStrength.value = Math.min(1, Math.max(0, (distance - 120) / 400));
  };
  return { group, update };
}
