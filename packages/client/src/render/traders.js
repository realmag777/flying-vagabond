// The resident traders on the screen: cargo planes between the airfields, cargo boats between the
// piers. Where everybody is and what they carry is decided by the rules in
// packages/game-core/src/residents.js; this file only draws what they say.
//
// A trader is shown while it is under way. At a market it is out of sight (in the hangar, at the pier).

import * as THREE from 'three';
import { MeshBuilder, createLitMaterial } from './common.js';
import { createShapeModel } from './aircraft-shapes.js';
import { waveHeight } from '../world/waves.js';

const CLEARANCE = 45; // planes stay this far above the ground under them, m (until the islands are built)
const TURN = 0.5; // a boat turns this fast at a way point, rad/s
const STEP = 100; // the height of a flight is worked out every so many metres
const OVER = 120; // a plane crosses the land on its way this high above it, m
const SLOPE = 0.3; // steepest climb and descent on the way
const NEAR = 900; // this close to an airfield the plane comes down to the ground, m
const ABOVE_ALL = 5000; // a point above everything a trader may meet (the Moon is higher and is not in the way)

const smooth = (x) => x * x * (3 - 2 * x);

// The height of a trader's flight along the straight line from one airfield to another: the plain
// profile of the rules (climb, cruise, descent), raised wherever a mountain or a floating island is
// in the way, with climbs no steeper than SLOPE.
// a, b: { north, east, alt }; ground(north, east, altitude): height of the land under a point.
// Returns { step, alt: Float32Array } - the height every `step` metres from a to b.
export function flightProfile(a, b, cruiseHeight, ground) {
  const total = Math.hypot(b.north - a.north, b.east - a.east);
  const n = Math.max(2, Math.ceil(total / STEP) + 1);
  const step = total / (n - 1);
  const need = new Float32Array(n); // the least height: the land plus the clearance
  const alt = new Float32Array(n);
  const top = Math.max(a.alt, b.alt) + cruiseHeight;
  const ramp = Math.max(1, Math.min(2500, total * 0.35));
  for (let i = 0; i < n; i++) {
    const d = i * step;
    const s = d / total;
    const land = ground(a.north + (b.north - a.north) * s, a.east + (b.east - a.east) * s, ABOVE_ALL);
    need[i] = land + OVER * smooth(Math.min(1, Math.min(d, total - d) / NEAR));
    const base = a.alt + (b.alt - a.alt) * s;
    const up = smooth(Math.min(1, d / ramp)) * smooth(Math.min(1, (total - d) / ramp));
    alt[i] = Math.max(need[i], base + (top - base) * up);
  }
  // a climb starts early enough, a descent ends late enough
  for (let i = n - 2; i >= 0; i--) alt[i] = Math.max(alt[i], alt[i + 1] - SLOPE * step);
  for (let i = 1; i < n; i++) alt[i] = Math.max(alt[i], alt[i - 1] - SLOPE * step);
  // ... but the flight begins and ends on the ground of its airfields
  for (let i = 0; i < n; i++) {
    const d = i * step;
    alt[i] = Math.max(need[i], Math.min(alt[i], a.alt + 0.6 * d, b.alt + 0.6 * (total - d)));
  }
  // round the corners off without going below the least height
  for (let pass = 0; pass < 3; pass++) {
    let before = alt[0];
    for (let i = 1; i < n - 1; i++) {
      const here = alt[i];
      alt[i] = Math.max(need[i], (before + 2 * here + alt[i + 1]) / 4);
      before = here;
    }
  }
  alt[0] = a.alt;
  alt[n - 1] = b.alt;
  return { step, alt };
}

// Model space: x = right, y = up, -z = forward (the bow). About 15 m long.
function boatGeometry(body, accent) {
  const b = new MeshBuilder();
  const deck = [0.55, 0.4, 0.25];
  const dark = [0.16, 0.17, 0.2];
  // cross-sections from the bow to the stern: keel, chine, gunwale on both sides
  const section = (z, half, depth, sheer) => [
    [0, -depth, z],
    [half * 0.8, -depth * 0.6, z],
    [half, sheer, z],
    [-half, sheer, z],
    [-half * 0.8, -depth * 0.6, z],
  ];
  b.loft(
    [
      section(-7.6, 0.08, 0.2, 2.0),
      section(-5.2, 1.5, 0.8, 1.6),
      section(-1.5, 2.3, 0.95, 1.3),
      section(4.5, 2.25, 0.9, 1.3),
      section(7.2, 1.9, 0.7, 1.5),
    ],
    (s, i) => (i === 1 || i === 3 ? body : i === 2 ? deck : accent),
  );
  b.box(0, 1.28, -0.4, 4.3, 0.1, 12.6, deck);
  // the wheelhouse aft, with a funnel and a mast
  b.box(0, 2.5, 4.8, 3.0, 2.4, 2.8, [0.92, 0.91, 0.86]);
  b.box(0, 3.76, 4.8, 3.3, 0.14, 3.1, accent);
  b.box(0, 2.9, 3.38, 2.6, 0.8, 0.05, [0.16, 0.24, 0.32]);
  b.box(0.8, 4.5, 5.5, 0.6, 1.4, 0.6, dark);
  b.box(0.8, 5.1, 5.5, 0.66, 0.25, 0.66, accent);
  b.box(0, 4.6, -4.6, 0.12, 6.6, 0.12, dark);
  b.box(0, 5.2, -2.4, 0.09, 0.09, 4.4, dark); // the derrick
  // the cargo on the deck: crates, sacks and barrels as plain boxes
  const cargo = [[0.72, 0.54, 0.3], [0.5, 0.36, 0.2], [0.78, 0.74, 0.62], accent];
  let n = 0;
  for (let row = 0; row < 4; row++)
    for (let col = -1; col <= 1; col++) {
      const tall = (row * 7 + col * 3 + 9) % 3 === 0 ? 1.7 : 1.0;
      b.box(col * 1.25, 1.33 + tall / 2, -3.9 + row * 1.6, 1.1, tall, 1.4, cargo[n++ % cargo.length]);
    }
  return b.build();
}

// defs: the traders of data/residents.json; baseJson: an aircraft file whose shape the planes borrow;
// places: where the traders stop (Residents.places).
export function createTraders(defs, baseJson, places = {}) {
  const group = new THREE.Group();
  const profiles = new Map(); // "from:to" -> flightProfile()
  let profileCruise = 0;
  const material = createLitMaterial();
  const slots = defs.map((def) => {
    const slot = { kind: def.kind, heading: 0, pitch: 0, altitude: 0, shown: false };
    if (def.kind === 'plane') {
      const json = structuredClone(baseJson);
      if (def.body) json.visual.body = def.body;
      if (def.accent) json.visual.accent = def.accent;
      json.gear = []; // wheels up
      slot.model = createShapeModel(json);
      slot.root = slot.model.root;
    } else {
      slot.root = new THREE.Mesh(boatGeometry(def.body || [0.9, 0.9, 0.9], def.accent || [0.2, 0.4, 0.6]), material);
    }
    slot.root.rotation.order = 'YXZ';
    slot.root.visible = false;
    group.add(slot.root);
    return slot;
  });
  const pose = {
    controls: { aileron: 0, elevator: 0, rudder: 0, flapsDeg: 0, throttle: 0.8 },
    rpm: 2300,
    gearCompression: [],
    groundSpeed: 0,
    time: 0,
  };

  return {
    group,
    // views: Residents.view(); time, dt: simulated seconds;
    // ground(north, east, altitude): height of the land under a point;
    // world: { ready, cruiseHeight } - ready once every island is built (the flights are then laid over the real land).
    update(views, time, dt, ground, world = {}) {
      pose.time = time;
      if (world.cruiseHeight !== profileCruise) {
        profiles.clear();
        profileCruise = world.cruiseHeight;
      }
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const v = views[i];
        const show = !!v && v.active && v.phase === 'travel';
        slot.root.visible = show;
        if (!show) {
          slot.shown = false;
          continue;
        }
        if (slot.kind === 'plane') {
          let altitude;
          const a = places[v.from]?.plane;
          const b = places[v.to]?.plane;
          if (world.ready && a && b) {
            // the height of this flight over the real land, worked out once
            const key = v.from + ':' + v.to;
            let profile = profiles.get(key);
            if (!profile) profiles.set(key, (profile = flightProfile(a, b, world.cruiseHeight, ground)));
            const x = Math.min(profile.alt.length - 1.001, Math.max(0, v.travelled / profile.step));
            const i = Math.floor(x);
            altitude = profile.alt[i] + (profile.alt[i + 1] - profile.alt[i]) * (x - i);
          } else {
            // the islands are still being built: the plain profile of the rules, kept off the ground under it
            const ends = Math.min(1, Math.min(v.travelled, v.total - v.travelled) / NEAR);
            altitude = Math.max(v.altitude, ground(v.north, v.east, v.altitude + 150) + CLEARANCE * smooth(ends));
          }
          const climb = slot.shown && dt > 0 ? (altitude - slot.altitude) / dt : 0;
          slot.altitude = altitude;
          const want = Math.max(-0.3, Math.min(0.3, Math.atan2(climb, v.speed)));
          slot.pitch = slot.shown ? slot.pitch + (want - slot.pitch) * Math.min(1, dt * 1.5) : 0;
          slot.root.position.set(v.east, altitude, -v.north);
          slot.root.rotation.set(slot.pitch, -v.heading, 0);
          slot.model.update(pose, dt);
        } else {
          // a boat turns at a way point instead of snapping round, and rocks on the sea
          let turn = v.heading - slot.heading;
          while (turn > Math.PI) turn -= 2 * Math.PI;
          while (turn < -Math.PI) turn += 2 * Math.PI;
          slot.heading = slot.shown ? slot.heading + Math.max(-TURN * dt, Math.min(TURN * dt, turn)) : v.heading;
          const fn = Math.cos(slot.heading);
          const fe = Math.sin(slot.heading);
          const y = waveHeight(v.north, v.east, time) - 0.35;
          const pitch = (waveHeight(v.north + fn * 5, v.east + fe * 5, time) - waveHeight(v.north - fn * 5, v.east - fe * 5, time)) / 14;
          const roll = (waveHeight(v.north - fe * 2, v.east + fn * 2, time) - waveHeight(v.north + fe * 2, v.east - fn * 2, time)) / 6;
          slot.root.position.set(v.east, y, -v.north);
          slot.root.rotation.set(pitch, -slot.heading, -roll);
        }
        slot.shown = true;
      }
    },
  };
}
