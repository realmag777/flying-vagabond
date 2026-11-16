// The people who bring and take the cargo: a boat on the water, a small truck on an airfield.
// They wait near the mission circle, come alongside when the aircraft has stopped in it, and the
// crates go across one by one. The whole animation is a function of the mission phase and its
// progress, so a saved game continues it from the same place.

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial } from './common.js';
import { waveHeight } from '../world/waves.js';

const CRATES = 4;
const APPROACH = 0.38; // share of the loading time spent coming alongside
const LEAVE_SECONDS = 7;

// Model space: x = right, y = up, -z = forward (the bow / the bonnet).
function boatGeometry() {
  const b = new MeshBuilder();
  const hull = [0.93, 0.94, 0.95];
  const stripe = [0.12, 0.36, 0.62];
  const deck = [0.62, 0.45, 0.28];
  // cross-sections from the bow to the stern: keel, chine, gunwale on both sides
  const section = (z, half, depth, sheer) => [
    [0, -depth, z],
    [half * 0.75, -depth * 0.55, z],
    [half, sheer, z],
    [-half, sheer, z],
    [-half * 0.75, -depth * 0.55, z],
  ];
  b.loft(
    [
      section(-3.6, 0.05, 0.1, 0.95),
      section(-2.4, 0.75, 0.42, 0.8),
      section(-0.6, 1.1, 0.5, 0.68),
      section(2.2, 1.05, 0.46, 0.66),
      section(3.3, 0.9, 0.36, 0.7),
    ],
    (s, i) => (i === 1 || i === 3 ? hull : i === 2 ? deck : stripe),
  );
  // deck, wheelhouse, a short mast
  b.box(0, 0.62, 0.4, 1.9, 0.06, 5.2, deck);
  b.box(0, 1.25, 1.9, 1.5, 1.2, 1.5, [0.9, 0.9, 0.86]);
  b.box(0, 1.92, 1.9, 1.7, 0.1, 1.75, stripe);
  b.box(0, 1.35, 1.14, 1.3, 0.5, 0.04, [0.16, 0.24, 0.32]);
  b.box(0, 2.6, 2.3, 0.07, 1.3, 0.07, [0.3, 0.3, 0.32]);
  b.box(0.25, 3.05, 2.3, 0.5, 0.3, 0.03, [0.86, 0.2, 0.16]);
  return b.build();
}

function truckGeometry() {
  const b = new MeshBuilder();
  const body = [0.92, 0.72, 0.16];
  const dark = [0.14, 0.15, 0.17];
  b.box(0, 0.62, 0.5, 1.7, 0.22, 4.2, dark); // frame
  b.box(0, 1.35, -1.0, 1.7, 1.25, 1.3, body); // cab
  b.box(0, 1.55, -1.66, 1.5, 0.55, 0.04, [0.2, 0.3, 0.38]); // windscreen
  b.box(0, 0.82, 1.15, 1.75, 0.16, 2.7, [0.56, 0.42, 0.26]); // flatbed
  b.box(0.85, 1.1, 1.15, 0.06, 0.4, 2.7, body);
  b.box(-0.85, 1.1, 1.15, 0.06, 0.4, 2.7, body);
  for (const x of [-0.82, 0.82]) for (const z of [-1.0, 1.7]) b.box(x, 0.36, z, 0.3, 0.72, 0.72, dark);
  return b.build();
}

function crateGeometry() {
  const b = new MeshBuilder();
  b.box(0, 0.3, 0, 0.62, 0.6, 0.62, [0.72, 0.54, 0.3]);
  b.box(0, 0.3, 0, 0.66, 0.1, 0.66, [0.5, 0.36, 0.2]);
  return b.build();
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// One carrier (boat or truck) with crates on its deck.
function makeCarrier(material, crateGeo) {
  const group = new THREE.Group();
  const boat = new THREE.Mesh(boatGeometry(), material);
  const truck = new THREE.Mesh(truckGeometry(), material);
  group.add(boat, truck);
  const deckCrates = [];
  for (let i = 0; i < CRATES; i++) {
    const crate = new THREE.Mesh(crateGeo, material);
    group.add(crate);
    deckCrates.push(crate);
  }
  group.visible = false;
  return { group, boat, truck, deckCrates, onDeck: 0 };
}

// Where the crates sit on the deck (model space).
function seatCrates(carrier, water, count) {
  for (let i = 0; i < CRATES; i++) {
    const crate = carrier.deckCrates[i];
    crate.visible = i < count;
    const col = i % 2 ? 0.36 : -0.36;
    const row = i < 2 ? 0 : 0.72;
    if (water) crate.position.set(col, 0.65, -1.4 + row);
    else crate.position.set(col, 0.9, 0.6 + row);
  }
  carrier.onDeck = count;
}

// Returns { group, update(scene) } - see update() for the scene description.
export function createCarriers() {
  const material = createLitMaterial();
  const crateGeo = crateGeometry();
  const group = new THREE.Group();
  const active = makeCarrier(material, crateGeo);
  const leaving = makeCarrier(material, crateGeo);
  const flying = new THREE.Mesh(crateGeo, material); // the crate on its way across
  flying.visible = false;
  group.add(active.group, leaving.group, flying);
  let last = null; // what the active carrier was doing in the previous frame
  let left = null; // { water, from, to, t0, crates } of the carrier that is leaving
  const deckSeat = new THREE.Vector3();
  const door = new THREE.Vector3();

  // Places a carrier: position (render space x, z), heading (rad from north), surface height.
  const place = (carrier, water, x, z, heading, world, time, hint) => {
    const north = -z;
    let y;
    let roll = 0;
    let pitch = 0;
    if (water) {
      y = waveHeight(north, x, time) - 0.12;
      // rocking: the slope of the sea along and across the boat
      const fn = Math.cos(heading);
      const fe = Math.sin(heading);
      pitch = (waveHeight(north + fn * 2.5, x + fe * 2.5, time) - waveHeight(north - fn * 2.5, x - fe * 2.5, time)) / 5;
      roll = (waveHeight(north - fe, x + fn, time) - waveHeight(north + fe, x - fn, time)) / 2;
    } else {
      y = world.heightAt(north, x, hint);
    }
    carrier.group.visible = true;
    carrier.boat.visible = water;
    carrier.truck.visible = !water;
    carrier.group.position.set(x, y, z);
    carrier.group.rotation.set(pitch, -heading, -roll, 'YXZ');
  };

  // scene: null (nothing to show) or {
  //   point: { north, east, water, heading, elevation },   the mission circle
  //   phase: 'toPickup' | 'loading' | 'carrying' | 'unloading', progress: 0..1,
  //   aircraft: { north, east, altitude, heading }, time, world }
  const update = (scene) => {
    flying.visible = false;
    if (!scene) {
      active.group.visible = false;
      leaving.group.visible = false;
      last = null;
      left = null;
      return;
    }
    const { point, phase, progress, aircraft, time, world } = scene;
    const water = point.water;
    const busy = phase === 'loading' || phase === 'unloading';
    const loading = phase === 'loading';
    const hint = (point.elevation || 0) + 30;

    // waiting place: off to the side of the circle
    const waitBearing = water ? 0.9 + ((point.north * 0.0137 + point.east * 0.0071) % 1) * 4 : point.heading + Math.PI / 2;
    const waitDistance = water ? 60 : 46;
    const home = { x: point.east + Math.sin(waitBearing) * waitDistance, z: -(point.north + Math.cos(waitBearing) * waitDistance) };
    // alongside: on the right of the aircraft, a little behind the wing
    const ch = Math.cos(aircraft.heading);
    const sh = Math.sin(aircraft.heading);
    const right = water ? 3.3 : 4.4;
    const aft = water ? 0.4 : 2.2;
    const side = { x: aircraft.east + ch * right - sh * aft, z: -(aircraft.north - sh * right - ch * aft) };

    // the carrier that has just finished drives or sails away on its own
    if (last && last.busy && !busy && (phase === 'carrying' || last.phase === 'unloading')) {
      left = {
        water: last.water,
        from: last.side,
        to: last.home,
        heading: last.heading,
        t0: time,
        crates: last.phase === 'unloading' ? CRATES : 0,
        hint: last.hint,
      };
    }
    if (left) {
      const t = (time - left.t0) / LEAVE_SECONDS;
      if (t >= 1 || t < 0) {
        left = null;
        leaving.group.visible = false;
      } else {
        const k = smooth(0, 1, t);
        const x = left.from.x + (left.to.x - left.from.x) * k;
        const z = left.from.z + (left.to.z - left.from.z) * k;
        const away = Math.atan2(left.to.x - left.from.x, -(left.to.z - left.from.z));
        let turn = away - left.heading;
        while (turn > Math.PI) turn -= 2 * Math.PI;
        while (turn < -Math.PI) turn += 2 * Math.PI;
        place(leaving, left.water, x, z, left.heading + turn * smooth(0, 0.5, t), world, time, left.hint);
        if (leaving.onDeck !== left.crates) seatCrates(leaving, left.water, left.crates);
      }
    } else {
      leaving.group.visible = false;
    }

    let x = home.x;
    let z = home.z;
    // waiting: facing the circle
    let heading = Math.atan2(point.east - home.x, point.north + home.z);
    let onDeck = phase === 'toPickup' || phase === 'loading' ? CRATES : 0;
    let crossing = -1;
    let crossingPart = 0;
    if (busy) {
      const k = smooth(0, APPROACH, progress);
      x = home.x + (side.x - home.x) * k;
      z = home.z + (side.z - home.z) * k;
      const toward = Math.atan2(side.x - home.x, -(side.z - home.z));
      let turn = aircraft.heading - toward;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      heading = toward + turn * smooth(0.6, 1, k);
      // the crates cross one after another once the carrier is alongside
      const transfer = Math.min(1, Math.max(0, (progress - APPROACH) / (1 - APPROACH)));
      const moved = Math.min(CRATES, Math.floor(transfer * CRATES));
      onDeck = loading ? CRATES - moved : moved;
      if (progress > APPROACH && moved < CRATES) {
        // one crate is in the air: loading - from the deck to the aircraft, unloading - the other way
        crossing = loading ? CRATES - moved - 1 : moved;
        crossingPart = transfer * CRATES - moved;
        onDeck = crossing;
      }
    }
    place(active, water, x, z, heading, world, time, hint);
    if (active.onDeck !== onDeck) seatCrates(active, water, onDeck);
    if (crossing >= 0) {
      active.group.updateMatrixWorld(true);
      // the deck seat of this crate, in the world
      deckSeat.set(crossing % 2 ? 0.36 : -0.36, water ? 0.65 : 0.9, (water ? -1.4 : 0.6) + (crossing < 2 ? 0 : 0.72));
      active.group.localToWorld(deckSeat);
      door.set(aircraft.east + ch * 0.9, aircraft.altitude - 0.55, -(aircraft.north - sh * 0.9));
      const t = loading ? crossingPart : 1 - crossingPart;
      flying.visible = true;
      flying.position.lerpVectors(deckSeat, door, smooth(0, 1, t));
      flying.position.y += Math.sin(Math.PI * t) * 1.1;
      flying.rotation.y = -heading + t * 1.5;
    }
    last = { busy, phase, water, side: { x, z }, home, heading, hint };
  };

  seatCrates(active, true, CRATES);
  seatCrates(leaving, true, 0);
  return { group, update };
}
