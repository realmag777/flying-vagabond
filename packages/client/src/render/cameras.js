// Camera rig: cockpit (head look), chase, free orbit and the tower view.

import { t } from '../i18n.js';
import * as THREE from 'three';

export const CAMERA_MODES = ['cockpit', 'chase', 'orbit', 'tower'];
export const CAMERA_NAMES = { cockpit: t('Кабина'), chase: t('Сзади'), orbit: t('Облёт'), tower: t('Вышка') };

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _up = new THREE.Vector3(0, 1, 0);

export class CameraRig {
  constructor(camera, eye, towerPosition) {
    this.camera = camera;
    this.eye = eye;
    this.tower = towerPosition;
    this.mode = 'chase';
    this.chaseScale = 1;
    this.headYaw = 0;
    this.headPitch = 0;
    this.orbitYaw = 0.6;
    this.orbitPitch = 0.25;
    this.orbitDistance = 22;
    this.chasePosition = new THREE.Vector3();
    this.chaseHeading = 0;
    this.chaseInitialised = false;
    this.fov = 62;
  }

  setMode(mode) {
    this.mode = mode;
    this.chaseInitialised = false;
  }

  next() {
    this.setMode(CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]);
  }

  centre() {
    this.headYaw = 0;
    this.headPitch = 0;
  }

  // position / quaternion: interpolated aircraft pose in render space; heading in radians (from north);
  // lookDX / lookDY: mouse drag in pixels; wheel: scroll steps; dt: real seconds.
  update(position, quaternion, heading, lookDX, lookDY, wheel, dt) {
    const cam = this.camera;
    let fov = 62;
    if (this.mode === 'cockpit') {
      this.headYaw = THREE.MathUtils.clamp(this.headYaw - lookDX * 0.004, -2.4, 2.4);
      this.headPitch = THREE.MathUtils.clamp(this.headPitch - lookDY * 0.004, -1.0, 1.2);
      cam.position.copy(this.eye).applyQuaternion(quaternion).add(position);
      _e.set(this.headPitch, this.headYaw, 0);
      cam.quaternion.copy(quaternion).multiply(_q.setFromEuler(_e));
      fov = 68;
    } else if (this.mode === 'chase') {
      // follow the heading smoothly, stay behind and a little above
      let dh = heading - this.chaseHeading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      const k = 1 - Math.exp(-dt * 3.2);
      this.chaseHeading = this.chaseInitialised ? this.chaseHeading + dh * k : heading;
      // a big craft is followed from further back and higher (chaseScale is set with the model)
      const back = 15 * this.chaseScale;
      _v.set(-Math.sin(this.chaseHeading) * back, 3.6 * this.chaseScale, Math.cos(this.chaseHeading) * back).add(position);
      if (this.chaseInitialised) this.chasePosition.lerp(_v, 1 - Math.exp(-dt * 6));
      else this.chasePosition.copy(_v);
      this.chaseInitialised = true;
      cam.position.copy(this.chasePosition);
      _v.set(Math.sin(this.chaseHeading) * 12, 1.2, -Math.cos(this.chaseHeading) * 12).add(position);
      cam.up.copy(_up);
      cam.lookAt(_v);
    } else if (this.mode === 'orbit') {
      this.orbitYaw -= lookDX * 0.005;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + lookDY * 0.005, -1.3, 1.4);
      this.orbitDistance = THREE.MathUtils.clamp(this.orbitDistance * (1 + wheel * 0.12), 6, 400);
      const c = Math.cos(this.orbitPitch) * this.orbitDistance;
      cam.position.set(Math.sin(this.orbitYaw) * c, Math.sin(this.orbitPitch) * this.orbitDistance, Math.cos(this.orbitYaw) * c).add(position);
      cam.up.copy(_up);
      cam.lookAt(position);
    } else {
      cam.position.copy(this.tower);
      cam.up.copy(_up);
      cam.lookAt(position);
      // zoom in so the aircraft keeps a readable size
      const dist = cam.position.distanceTo(position);
      fov = THREE.MathUtils.clamp((Math.atan(45 / Math.max(dist, 1)) * 2 * 180) / Math.PI, 4, 55);
    }
    if (Math.abs(fov - this.fov) > 0.01) {
      this.fov += (fov - this.fov) * Math.min(1, dt * 5);
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }
}
