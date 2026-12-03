// The aircraft of outside AI agents that are guests in the world: white seaplanes with a name over
// them. Where each one is comes from the rules (game-core/agent-room.js, view()); this file draws a
// parked aircraft at its market and a flying one on a straight course between two markets.

import * as THREE from 'three';
import { createShapeModel } from './aircraft-shapes.js';

const CRUISE = 420; // m above the higher of the two places

function label(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = 'rgba(8, 20, 34, 0.72)';
  c.fillRect(0, 8, 256, 48);
  c.font = 'bold 30px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#9ff0ff';
  c.fillText(text.slice(0, 14), 128, 33);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(18, 4.5, 1);
  sprite.renderOrder = 6;
  return sprite;
}

// baseJson: an aircraft file with a `visual` section to borrow the shape from.
export function createGuests(baseJson, max = 6) {
  const group = new THREE.Group();
  const json = structuredClone(baseJson);
  json.visual.body = [0.95, 0.96, 0.94];
  json.visual.accent = [0.08, 0.66, 0.74];
  const slots = [];
  for (let i = 0; i < max; i++) {
    const model = createShapeModel(json);
    model.root.visible = false;
    model.root.rotation.order = 'YXZ';
    group.add(model.root);
    slots.push({ model, name: '', tag: null });
  }
  const pose = {
    controls: { aileron: 0, elevator: 0, rudder: 0, flapsDeg: 0, throttle: 1 },
    rpm: 2400,
    gearCompression: [],
    groundSpeed: 0,
    time: 0,
  };
  const heights = new Map(); // place id -> height of the ground or the water there

  return {
    group,
    // list: AgentRoom.view(); places: id -> { plane: { north, east }, boat }; heightAt(north, east): the
    // surface there; time, dt: simulated seconds
    update(list, places, heightAt, time, dt) {
      pose.time = time;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const guest = list[i];
        slot.model.root.visible = !!guest;
        if (slot.tag) slot.tag.visible = !!guest;
        if (!guest) continue;
        if (slot.name !== guest.name) {
          if (slot.tag) group.remove(slot.tag);
          slot.tag = label(guest.name);
          group.add(slot.tag);
          slot.name = guest.name;
        }
        const spot = (id) => {
          const place = places[id]?.plane || places[id]?.boat || { north: 0, east: 0 };
          if (!heights.has(id)) heights.set(id, Math.max(0, heightAt(place.north, place.east)));
          return { north: place.north, east: place.east, height: heights.get(id) };
        };
        const a = spot(guest.from);
        let north = a.north;
        let east = a.east + 16 + i * 14; // parked beside the runway, one next to the other
        let altitude = a.height + 1.4;
        let heading = 0;
        let pitch = 0;
        if (guest.flying) {
          const b = spot(guest.to);
          const k = guest.progress;
          north = a.north + (b.north - a.north) * k;
          east = a.east + (b.east - a.east) * k;
          // up to the cruising height in the first tenth of the way, down in the last
          const ramp = Math.min(1, k / 0.1, (1 - k) / 0.1);
          const smooth = ramp * ramp * (3 - 2 * ramp);
          altitude =
            a.height +
            (b.height - a.height) * k +
            1.4 +
            smooth * (CRUISE + Math.max(0, Math.max(a.height, b.height) - (a.height + (b.height - a.height) * k)));
          heading = Math.atan2(b.east - a.east, b.north - a.north);
          pitch = k < 0.1 ? 0.14 : k > 0.9 ? -0.1 : 0;
        }
        slot.model.root.position.set(east, altitude, -north);
        slot.model.root.rotation.set(pitch, -heading, 0);
        pose.controls.throttle = guest.flying ? 1 : 0;
        pose.rpm = guest.flying ? 2400 : 0;
        slot.model.update(pose, dt);
        slot.tag.position.set(east, altitude + 9, -north);
      }
    },
  };
}
