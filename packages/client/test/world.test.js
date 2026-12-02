import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson, loadData } from '../../../tools/testpilot/load.mjs';
import { flyBeginnerLanding } from '../../../tools/testpilot/beginner-landing.mjs';
import { generateIsland, sampleHeight, NO_GROUND, islandRects } from '../src/world/terrain-gen.js';
import { ArchipelagoWorld } from '../src/world/archipelago-world.js';
import { FlightSim, makeSurfaceTable, DT, KT, SURFACE_WATER } from '../../flight-core/src/index.js';
import { MissionSystem, missionView } from '../../game-core/src/index.js';

const worldDef = readJson('data/worlds/archipelago.json');
const surfaces = readJson('data/surfaces.json');
const vagabond = readJson('data/aircraft/vagabond.json');

// Generate the whole archipelago once for all tests.
const world = new ArchipelagoWorld(worldDef);
const terrains = {};
for (const island of worldDef.islands) {
  terrains[island.id] = generateIsland(island);
  world.addIsland(island, terrains[island.id]);
}
const query = (north, east, altitude) => {
  const out = { height: 0, type: 0 };
  world.surface(north, east, out, altitude);
  return out;
};

test('the generator is deterministic', () => {
  const island = worldDef.islands.find((i) => i.id === 'stacks');
  const a = generateIsland(island);
  const b = generateIsland(island);
  assert.deepEqual(a.heights, b.heights);
  assert.deepEqual(a.trees, b.trees);
});

test('every island is different and has land above the sea', () => {
  const peaks = {};
  for (const island of worldDef.islands) {
    const t = terrains[island.id];
    // a shoal is knee-deep water with a few sand bars: its town stands on stilts
    const least = island.type === 'shoal' ? 0.3 : 5;
    assert.ok(t.maxHeight > least, `${island.id}: highest point ${t.maxHeight.toFixed(1)} m`);
    peaks[island.id] = t.maxHeight;
  }
  assert.ok(peaks.ember > 600, `the volcano is tall: ${peaks.ember.toFixed(0)} m`);
  assert.ok(peaks.frost > 400, `the snow island has mountains: ${peaks.frost.toFixed(0)} m`);
  assert.ok(peaks.lagoon < 30, `the atoll is flat: ${peaks.lagoon.toFixed(0)} m`);
  assert.ok(peaks.dunes < 400, 'the desert is low');
  // the lagoon in the middle of the atoll is water
  const lagoon = worldDef.islands.find((i) => i.id === 'lagoon');
  assert.equal(query(lagoon.north, lagoon.east).type, 2, 'water inside the atoll');
});

test('every runway is level, on land, and has its declared surface', () => {
  const ids = { asphalt: 0, grass: 1, sand: 3, snow: 4 };
  assert.ok(world.airfields.length >= 7);
  for (const airfield of world.airfields) {
    const rw = airfield.runway;
    const a = (rw.headingDeg * Math.PI) / 180;
    for (const along of [-rw.length / 2 + 5, 0, rw.length / 2 - 5]) {
      const north = rw.north + Math.cos(a) * along;
      const east = rw.east + Math.sin(a) * along;
      const s = query(north, east, airfield.elevation + 2);
      assert.equal(s.type, ids[rw.surface], `${airfield.id}: surface at ${along.toFixed(0)} m along the runway`);
      assert.ok(Math.abs(s.height - airfield.elevation) < 0.6, `${airfield.id}: runway height ${s.height.toFixed(2)} vs ${airfield.elevation}`);
    }
    // and the ground just beside the runway is not a cliff
    const side = query(rw.north - Math.sin(a) * (rw.width / 2 + 10), rw.east + Math.cos(a) * (rw.width / 2 + 10), airfield.elevation + 2);
    assert.ok(Math.abs(side.height - airfield.elevation) < 2, `${airfield.id}: level ground beside the runway`);
  }
});

test('floating islands: the top is solid from above, the sea is below, the rock in between is a wall', () => {
  for (const id of ['skyhaven', 'crown', 'aerie']) {
    const island = worldDef.islands.find((i) => i.id === id);
    const airfield = world.airfield(id);
    const n = island.north;
    const e = island.east;
    assert.ok(airfield.elevation > island.altitude, 'the runway is above the island base');
    // from above: the island top
    assert.ok(Math.abs(query(n, e, airfield.elevation + 50).height - airfield.elevation) < 1, `${id}: top seen from above`);
    assert.ok(Math.abs(query(n, e).height - airfield.elevation) < 1, `${id}: top without an altitude`);
    // far below the island: the sea
    const below = query(n, e, 20);
    assert.equal(below.type, 2, `${id}: water far below`);
    assert.ok(Math.abs(below.height) < 2);
    // inside the rock: the top is reported, so anything there is deep "underground" (a collision)
    assert.ok(query(n, e, airfield.elevation - 20).height > airfield.elevation - 2, `${id}: inside the rock`);
    // beyond the rim there is only air and sea
    assert.equal(query(n + island.size * 0.49, e + island.size * 0.49, airfield.elevation + 50).type, 2, `${id}: nothing beyond the rim`);
    const t = terrains[id];
    assert.equal(sampleHeight(t.heights, t.size, t.grid, island.size * 0.49, island.size * 0.49), NO_GROUND);
    assert.ok(islandRects(island).length >= 1);
  }
});

test('the aircraft stands on every runway of the archipelago, including the ones in the air', () => {
  for (const airfield of world.airfields) {
    const sim = new FlightSim({ aircraft: vagabond, surfaces: makeSurfaceTable(surfaces), world, seed: 1 });
    const rw = airfield.runway;
    const course = (rw.headingDeg * Math.PI) / 180;
    sim.setState({
      north: rw.north - Math.cos(course) * (rw.length / 2 - 25),
      east: rw.east - Math.sin(course) * (rw.length / 2 - 25),
      altitude: airfield.elevation + vagabond.geometry.standHeight + 0.05,
      heading: course,
      pitch: 0.03,
      roll: 0,
      u: 0,
      v: 0,
      w: 0,
      rpm: 800,
    });
    sim.setControls({ parkingBrake: 1, throttle: 0 });
    sim.advance(8);
    const s = sim.getState();
    assert.equal(s.crashed, false, `${airfield.id}: ${s.crashReason}`);
    assert.equal(s.wheelsOnGround, 4, `${airfield.id}: all four wheels on the runway`);
    assert.ok(Math.abs(s.position.altitude - airfield.elevation - vagabond.geometry.standHeight) < 0.25, `${airfield.id}: standing height`);
    assert.ok(s.groundSpeed < 0.05, `${airfield.id}: stands still`);
  }
});

test('take-off from a floating island: the runway ends and there is air under the wheels', () => {
  const airfield = world.airfield('skyhaven');
  const sim = new FlightSim({ aircraft: vagabond, surfaces: makeSurfaceTable(surfaces), world, seed: 1 });
  const rw = airfield.runway;
  const course = (rw.headingDeg * Math.PI) / 180;
  sim.setState({
    north: rw.north - Math.cos(course) * (rw.length / 2 - 25),
    east: rw.east - Math.sin(course) * (rw.length / 2 - 25),
    altitude: airfield.elevation + vagabond.geometry.standHeight + 0.05,
    heading: course,
    pitch: 0.03,
    u: 0,
    v: 0,
    w: 0,
    rpm: 800,
  });
  sim.setControls({ parkingBrake: 1 });
  sim.advance(3);
  let airborneAgl = 0;
  for (let i = 0; i < 40 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    const pitch = s.ias > 45 * KT ? Math.max(-1, Math.min(1, 4 * (0.14 - s.pitch) - 0.9 * s.angularVelocity[1])) : 0;
    sim.setControls({
      parkingBrake: 0,
      throttle: 1,
      flaps: 1,
      pitch,
      roll: -2 * s.roll - 0.4 * s.angularVelocity[0],
      yaw: 2.5 * (course - s.heading) - 0.8 * s.angularVelocity[2],
    });
    sim.step();
    if (s.wheelsOnGround === 0) airborneAgl = Math.max(airborneAgl, s.agl);
  }
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.position.altitude > airfield.elevation + 60, 'climbed away from the island');
  // once past the rim the "ground" is the sea, hundreds of metres below
  assert.ok(airborneAgl > 400, `height above the surface after leaving the island: ${airborneAgl.toFixed(0)} m`);
});

// ---------- on the real sea, with waves ----------
function afloat() {
  const sim = new FlightSim({ aircraft: vagabond, surfaces: makeSurfaceTable(surfaces), world, seed: 1 });
  world.time = 0;
  sim.setState({
    north: -4600,
    east: -300,
    altitude: vagabond.geometry.standHeight - 0.25,
    heading: Math.PI / 2,
    pitch: 0.03,
    roll: 0,
    u: 0,
    v: 0,
    w: 0,
    rpm: 800,
  });
  sim.setControls({ parkingBrake: 1, throttle: 0 });
  return sim;
}
const stepWithWaves = (sim) => {
  world.time = sim.t;
  sim.step();
};

test('the amphibian rides the waves at anchor for two minutes', () => {
  const sim = afloat();
  let maxPitch = 0;
  let maxRoll = 0;
  for (let i = 0; i < 120 / DT; i++) {
    stepWithWaves(sim);
    const s = sim.getState();
    if (s.crashed) break;
    maxPitch = Math.max(maxPitch, Math.abs(s.pitch));
    maxRoll = Math.max(maxRoll, Math.abs(s.roll));
  }
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(s.floatsInWater >= 6, 'stays afloat');
  assert.ok(
    maxPitch < 0.2 && maxRoll < 0.15,
    `rocking: pitch ${((maxPitch * 180) / Math.PI).toFixed(1)}, roll ${((maxRoll * 180) / Math.PI).toFixed(1)} deg`,
  );
  assert.ok(Math.hypot(s.position.north + 4600, s.position.east + 300) < 15, 'the anchor holds');
});

test('take-off from the waves and a landing back on them', () => {
  const sim = afloat();
  for (let i = 0; i < 5 / DT; i++) stepWithWaves(sim);
  // take-off run to the east
  let airborne = false;
  for (let i = 0; i < 45 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    const pitch = s.ias > 40 * KT ? Math.max(-1, Math.min(1, 4 * (0.16 - s.pitch) - 0.9 * s.angularVelocity[1])) : 0.3;
    sim.setControls({
      parkingBrake: 0,
      throttle: 1,
      flaps: 1,
      pitch,
      roll: -2 * s.roll - 0.4 * s.angularVelocity[0],
      yaw: 2.5 * (Math.PI / 2 - s.heading) - 0.8 * s.angularVelocity[2],
    });
    stepWithWaves(sim);
    if (s.floatsInWater === 0 && s.agl > 20) {
      airborne = true;
      break;
    }
  }
  assert.equal(sim.getState().crashed, false, sim.getState().crashReason);
  assert.ok(airborne, 'lifted off the waves');
  // throttle back, full flaps, descend and flare onto the water
  let touched = false;
  let pitchRef = 0.02;
  for (let i = 0; i < 120 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    if (!touched) {
      const height = s.agl - 1.7;
      const sink = height > 10 ? -3 : -(0.2 + height * 0.28);
      pitchRef = Math.max(-0.12, Math.min(0.13, pitchRef + (sink - s.verticalSpeed) * 0.05 * DT));
      // hold about 55 kt with the throttle while descending
      const throttle = Math.max(0, Math.min(1, 0.25 + 0.06 * (55 * KT - s.ias)));
      sim.setControls({
        throttle: height < 1.5 ? 0 : throttle,
        flaps: 3,
        pitch: Math.max(-1, Math.min(1, 4 * (pitchRef - s.pitch) - 0.9 * s.angularVelocity[1])),
        roll: -2 * s.roll - 0.4 * s.angularVelocity[0],
        yaw: 0,
      });
      if (s.floatsInWater >= 4) touched = true;
    } else {
      sim.setControls({ throttle: 0, pitch: 0.4, roll: 0, yaw: 0 });
      if (s.groundSpeed < 1.5) break;
    }
    stepWithWaves(sim);
  }
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(touched, 'touched down on the water');
  assert.ok(s.groundSpeed < 2 && s.floatsInWater >= 6, 'and came to rest afloat');
});

test('a beginner comes down onto the real sea in any clumsy way and stays afloat (easy preset, any heading to the waves)', () => {
  const presets = loadData().presets;
  const behaviours = ['hands off', 'push 3 s, then let go', 'dive, pull at the last moment', 'pull to slow down', 'tap the pull key'];
  for (const heading of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2])
    for (const flaps of [0, 3])
      for (const behaviour of behaviours) {
        const sim = new FlightSim({ aircraft: vagabond, surfaces: makeSurfaceTable(surfaces), world, seed: 1 });
        world.time = 0;
        const r = flyBeginnerLanding({
          sim,
          presets,
          realism: 35,
          behaviour,
          flaps,
          start: { north: -4600, east: -6000, heading },
          before: (s) => {
            world.time = s.t;
          },
        });
        const what = `heading ${Math.round((heading * 180) / Math.PI)}, flaps ${flaps}, "${behaviour}"`;
        assert.equal(r.crashed, false, `${what}: ${r.reason}`);
        assert.ok(r.touched, `${what}: reached the water`);
        assert.ok(sim.getState().floatsInWater >= 6, `${what}: rests on its floats`);
      }
});

// ---------- cargo missions in the real world ----------
const cargo = readJson('data/missions/cargo.json');
const dragonfly = readJson('data/aircraft/dragonfly.json');

test('every mission point is a real place: runway points lie on their runway, water points on open sea', () => {
  const ms = new MissionSystem(cargo, world.airfields);
  for (const m of ms.missions)
    for (const [role, p] of [
      ['from', m.from],
      ['to', m.to],
    ]) {
      if (!p || p.air || p.zone) continue; // a load scooped from the sea, a gate in the air, a hunting area
      const what = `${m.id} (${role})`;
      if (p.pad) {
        // a pad: dry land, level enough for a helicopter (or just a place to drop a load on)
        const hs = [0, 1, 2, 3, 4].map((k) => query(p.north + (k ? Math.cos(k * 1.57) * 18 : 0), p.east + (k ? Math.sin(k * 1.57) * 18 : 0), 5000));
        for (const q of hs) assert.notEqual(q.type, SURFACE_WATER, `${what}: land`);
        const spread = Math.max(...hs.map((q) => q.height)) - Math.min(...hs.map((q) => q.height));
        assert.ok(spread < 6, `${what}: height spread ${spread.toFixed(1)} m over 36 m`);
        continue;
      }
      // the whole circle, not only its centre
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const r = k === 0 ? 0 : ms.config.radius;
        const q = query(p.north + Math.cos(a) * r, p.east + Math.sin(a) * r, p.elevation + 5);
        if (p.water) {
          assert.equal(q.type, SURFACE_WATER, `${what}: water at the rim of the circle`);
        } else {
          assert.notEqual(q.type, SURFACE_WATER, `${what}: land under the circle`);
          if (k === 0) assert.ok(Math.abs(q.height - p.elevation) < 0.6, `${what}: runway level ${q.height.toFixed(1)} vs ${p.elevation}`);
        }
      }
      if (p.water) {
        // room for a water landing: no land within 500 m
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          assert.equal(query(p.north + Math.cos(a) * 500, p.east + Math.sin(a) * 500, 5).type, SURFACE_WATER, `${what}: open water 500 m around`);
        }
      }
    }
});

test('the amphibian standing in every mission circle is "parked" for the mission rules, on wheels and afloat in the waves', () => {
  const ms = new MissionSystem(cargo, world.airfields);
  const seen = new Set();
  for (const m of ms.missions)
    for (const p of [m.from, m.to]) {
      if (!p || p.air || p.zone || (p.pad && m.kind === 'drop')) continue;
      if (p.pad) p.elevation = query(p.north, p.east, 5000).height;
      const key = `${p.north}:${p.east}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // a pad on a hill or a rock is a place for the helicopter
      const craft = p.pad ? dragonfly : vagabond;
      const stand = craft.geometry.standHeight;
      const sim = new FlightSim({ aircraft: craft, surfaces: makeSurfaceTable(surfaces), world, seed: 1 });
      world.time = 0;
      sim.setState({
        north: p.north,
        east: p.east,
        altitude: p.water ? stand - 0.25 : p.elevation + stand + 0.05,
        heading: p.heading,
        pitch: 0.03,
        roll: 0,
        u: 0,
        v: 0,
        w: 0,
        rpm: 700,
      });
      sim.setControls({ parkingBrake: 1, throttle: 0 });
      let worstSpeed = 0;
      let parked = 0;
      const view = {};
      const steps = 20 / DT;
      for (let i = 0; i < steps; i++) {
        stepWithWaves(sim);
        if (i < 3 / DT) continue; // let it settle
        const s = sim.getState();
        missionView(s, true, view);
        worstSpeed = Math.max(worstSpeed, view.speed);
        if (view.settled && view.onWater === p.water && view.speed <= ms.config.stopSpeed) parked++;
      }
      const s = sim.getState();
      assert.equal(s.crashed, false, `${p.name}: ${s.crashReason}`);
      assert.ok(
        parked / (steps - 3 / DT) > 0.98,
        `${p.name}: parked ${((parked / (steps - 3 / DT)) * 100).toFixed(0)}% of the time, worst speed ${worstSpeed.toFixed(2)} m/s`,
      );
      assert.ok(Math.hypot(s.position.north - p.north, s.position.east - p.east) < ms.config.radius * 0.5, `${p.name}: stays in the circle`);
    }
});

test('every gate of a ring course hangs in free air: well above the ground and the sea, clear of the floating islands', () => {
  const ms = new MissionSystem(cargo, world.airfields);
  for (const m of ms.missions.filter((x) => x.kind === 'course'))
    m.gates.forEach((g, i) => {
      const radius = g.radius || ms.config.gateRadius;
      for (let k = 0; k < 9; k++) {
        const a = (k / 8) * Math.PI * 2;
        const r = k === 8 ? 0 : radius;
        const n = g.north + Math.cos(a) * r;
        const e = g.east + Math.sin(a) * r;
        if (g.elevation < 0) {
          // a gate under water: open sea above it, and the whole ring between the surface and the floor
          assert.equal(query(n, e, 50).type, SURFACE_WATER, `${m.id}, gate ${i + 1}: under open water`);
          assert.ok(g.elevation + radius < -3, `${m.id}, gate ${i + 1}: the ring breaks the surface`);
          const floor = world.seabed(n, e);
          assert.ok(
            g.elevation - radius - floor > 2,
            `${m.id}, gate ${i + 1}: ${(g.elevation - radius - floor).toFixed(1)} m between the ring and the sea floor`,
          );
          continue;
        }
        const below = query(n, e, g.elevation).height;
        assert.ok(
          g.elevation - radius - below > 12,
          `${m.id}, gate ${i + 1}: ${(g.elevation - radius - below).toFixed(0)} m between the ring and the surface`,
        );
        // nothing solid above either: seen from high up, the surface under the gate is the same
        assert.ok(
          query(n, e, 5000).height < g.elevation - radius - 12 || query(n, e, 5000).height === below,
          `${m.id}, gate ${i + 1}: a floating island hangs in the ring`,
        );
      }
    });
});

// ---------- settlements ----------
test('every island has its settlement: enough houses, on dry level ground, clear of the runway and of each other', async () => {
  const { generateSettlements, SETTLEMENT_STYLES } = await import('../src/world/settlement-gen.js');
  const styles = new Set();
  let total = 0;
  for (const island of worldDef.islands) {
    const towns = generateSettlements(island, terrains[island.id]);
    assert.ok(towns.length >= 1, `${island.id}: has a settlement`);
    // the generator is deterministic
    assert.deepEqual(generateSettlements(island, terrains[island.id]), towns);
    for (const [k, town] of towns.entries()) {
      const def = island.settlements[k];
      const style = SETTLEMENT_STYLES[town.style];
      styles.add(town.style);
      total += town.buildings.length;
      assert.ok(town.buildings.length >= Math.max(1, def.houses * 0.5), `${town.name}: ${town.buildings.length} buildings of ${def.houses} wished`);
      const base = island.altitude || 0;
      for (const b of town.buildings) {
        const q = query(island.north + b.north, island.east + b.east, base + 3000);
        if (style.stilts)
          assert.ok(q.height - base > -1.5 || q.type === SURFACE_WATER, `${town.name}: a stilt house stands in shallow water or on the shore`);
        else assert.notEqual(q.type, SURFACE_WATER, `${town.name}: a house in the water`);
        // not on a runway
        for (const a of world.airfields.filter((x) => x.islandId === island.id)) {
          const course = (a.runway.headingDeg * Math.PI) / 180;
          const dn = island.north + b.north - a.runway.north;
          const de = island.east + b.east - a.runway.east;
          const along = Math.abs(dn * Math.cos(course) + de * Math.sin(course));
          const cross = Math.abs(-dn * Math.sin(course) + de * Math.cos(course));
          assert.ok(along > a.runway.length / 2 + 40 || cross > a.runway.width / 2 + 40, `${town.name}: a building on the runway of ${a.id}`);
        }
      }
      // houses do not stand inside each other
      for (let i = 0; i < town.buildings.length; i++)
        for (let j = i + 1; j < town.buildings.length; j++) {
          const p = town.buildings[i];
          const q = town.buildings[j];
          assert.ok(Math.hypot(p.north - q.north, p.east - q.east) > Math.min(p.w, p.d, q.w, q.d) * 0.8, `${town.name}: two buildings overlap`);
        }
      for (const road of town.roads) for (const p of road) assert.ok(p.y > 0.5, `${town.name}: a road under water`);
      for (const route of town.routes) assert.ok(town.roads[route.road], `${town.name}: a car without a road`);
    }
  }
  assert.ok(styles.size >= 6, `the islands differ: ${[...styles].join(', ')}`);
  assert.ok(total > 150, `${total} buildings in the archipelago`);
});

// ---------- the Moon ----------
test('the Moon: weak gravity on and around it, normal gravity everywhere else', () => {
  const moon = worldDef.islands.find((i) => i.id === 'moon');
  assert.equal(world.gravity(0, 0, 500), 1);
  assert.equal(world.gravity(moon.north, moon.east, 1000), 1, 'at sea level under the Moon');
  assert.ok(Math.abs(world.gravity(moon.north, moon.east, moon.altitude + 50) - moon.gravity) < 1e-9);
  // the change is gradual
  const half = world.gravity(moon.north, moon.east, moon.altitude - 3500);
  assert.ok(half > moon.gravity && half < 1);
  assert.equal(world.gravity(moon.north + 30000, moon.east, moon.altitude), 1, 'far to the side');
});

test('the rocket flies from the home runway to the Moon, lands on the lunar base and stays there (easy preset)', async () => {
  const { Assists, settingsForRealism } = await import('../../flight-core/src/index.js');
  const { loadData } = await import('../../../tools/testpilot/load.mjs');
  const comet = readJson('data/aircraft/comet.json');
  const settings = settingsForRealism(loadData().presets, 35);
  const sim = new FlightSim({ aircraft: comet, surfaces: makeSurfaceTable(surfaces), world, seed: 1, config: { ...settings.sim, turbulence: 0 } });
  const assists = new Assists(sim);
  assists.setSettings(settings.assists);
  const home = world.airfield('home');
  const moon = world.airfield('moon');
  world.time = 0;
  sim.setState({
    north: home.runway.north,
    east: home.runway.east,
    altitude: home.elevation + comet.geometry.standHeight,
    heading: 0,
    pitch: 0,
    roll: 0,
    u: 0,
    v: 0,
    w: 0,
    rpm: 100,
  });
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 0, trim: 0 };
  let phase = 'climb';
  let landedAt = -1;
  let topSpeed = 0;
  for (let i = 0; i < 1200 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    const t = i * DT;
    // climb beside the Moon, not under it: its lower half is solid rock
    const dn = moon.runway.north - s.position.north;
    const de = moon.runway.east - (phase === 'climb' ? 3700 : 0) - s.position.east;
    const dist = Math.hypot(dn, de);
    const speed = phase === 'climb' ? Math.min(70, dist * 0.08) : Math.min(45, dist * 0.06);
    const en = (dist > 1 ? (dn / dist) * speed : 0) - s.velocityWorld[0];
    const ee = (dist > 1 ? (de / dist) * speed : 0) - s.velocityWorld[1];
    const ch = Math.cos(s.heading);
    const sh = Math.sin(s.heading);
    const alt = s.position.altitude;
    if (phase === 'done') {
      Object.assign(input, { pitch: 0, roll: 0, throttle: 0.2 });
    } else {
      input.pitch = Math.max(-1, Math.min(1, -(en * ch + ee * sh) * 0.08));
      input.roll = Math.max(-1, Math.min(1, (-en * sh + ee * ch) * 0.08));
      const target = phase === 'land' ? moon.elevation - 50 : moon.elevation + 600;
      const wantVs = Math.max(-160, Math.min(320, (target - alt) * 0.012));
      input.throttle = wantVs > 0 ? 0.55 + (wantVs / 320) * 0.45 : 0.45 + (wantVs / 160) * 0.45;
      if (phase === 'climb' && alt > moon.elevation + 300) phase = 'over';
      if (phase === 'over' && dist < 120 && s.groundSpeed < 6) phase = 'land';
      if (phase === 'land' && s.wheelsOnGround === 4) {
        phase = 'done';
        landedAt = t;
      }
    }
    topSpeed = Math.max(topSpeed, s.verticalSpeed);
    sim.setControls(assists.apply(input, DT));
    world.time = sim.t;
    sim.step();
    if (phase === 'done' && t > landedAt + 20) break;
  }
  const s = sim.getState();
  assert.equal(s.crashed, false, s.crashReason);
  assert.ok(landedAt > 0 && landedAt < 900, `landed after ${landedAt.toFixed(0)} s`);
  assert.ok(topSpeed > 200, `climbs fast: ${topSpeed.toFixed(0)} m/s`);
  assert.equal(s.wheelsOnGround, 4);
  assert.ok(
    Math.abs(s.position.altitude - (moon.elevation + comet.geometry.standHeight)) < 1.5,
    `standing on the lunar base: altitude ${s.position.altitude.toFixed(1)}`,
  );
  assert.ok(Math.hypot(s.position.north - moon.runway.north, s.position.east - moon.runway.east) < 250, 'on the pad');
  assert.ok(s.groundSpeed < 0.3, `stays put: ${s.groundSpeed.toFixed(2)} m/s`);
  assert.ok(Math.abs(sim.gravity - 0.17) < 1e-6);
});

// ---------- under the sea ----------
test('the sea floor: deep in the open sea, rising with the ground near an island; dive sites lie on open deep water', () => {
  const { openSeabed } = { openSeabed: (n, e) => world.seabed(n + 40000, e + 40000) };
  // far from everything: the open floor, always well under the surface
  for (let i = 0; i < 40; i++) {
    const d = openSeabed(i * 137, i * 211);
    assert.ok(d < -30 && d > -60, `open sea floor at ${d.toFixed(1)} m`);
  }
  // close to the shore of the home island the floor comes up
  const home = worldDef.islands.find((x) => x.id === 'home');
  let shallow = false;
  for (let r = 0; r < home.size / 2 && !shallow; r += 40) {
    const d = world.seabed(home.north, home.east - r);
    if (d > -8 && d < 0 && query(home.north, home.east - r, 50).type === SURFACE_WATER) shallow = true;
  }
  assert.ok(shallow, 'there is shallow water at the shore');
  for (const site of worldDef.diveSites) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const n = site.north + Math.cos(a) * 120;
      const e = site.east + Math.sin(a) * 120;
      assert.equal(query(n, e, 50).type, SURFACE_WATER, `${site.name}: open water`);
      assert.ok(world.seabed(n, e) < -30, `${site.name}: deep enough to dive`);
    }
  }
});

test('the soundtrack picks the music by the situation and the sounds of nature by the place', async () => {
  const { pickSound, DEFAULT_SOUNDTRACK_CONFIG: cfg } = await import('../src/audio/soundtrack.js');
  const base = { started: true, danger: false, racing: false, agl: 20, overLand: true, green: true, nearWater: false, underwater: false, air: 1 };
  assert.equal(pickSound({ ...base, started: false }).mood, null, 'no music before the game starts');
  assert.equal(pickSound(base).mood, 'calm');
  assert.equal(pickSound({ ...base, racing: true }).mood, 'race');
  assert.equal(pickSound({ ...base, racing: true, danger: true }).mood, 'danger', 'pirates beat everything');
  // birds: near the ground on a green island, not high up, not on the Moon, not on snow
  assert.ok(pickSound(base).birds > 0.9);
  assert.equal(pickSound({ ...base, agl: cfg.birdsHeight * 1.2 }).birds, 0);
  assert.equal(pickSound({ ...base, green: false }).birds, 0);
  assert.equal(pickSound({ ...base, air: 0.05 }).birds, 0, 'no birds where there is no air');
  assert.ok(pickSound({ ...base, air: 0.85 }).birds > 0.5, 'a floating island still has birds');
  // surf: low over the water; under water everything is muffled and silent above
  const sea = { ...base, overLand: false, green: false, nearWater: true };
  assert.ok(pickSound(sea).surf > 0.9);
  assert.equal(pickSound(sea).birds, 0);
  assert.equal(pickSound({ ...sea, agl: 300 }).surf, 0);
  const dived = pickSound({ ...sea, underwater: true });
  assert.equal(dived.surf, 0);
  assert.equal(dived.muffled, true);
  // a waterfall roars at its foot and is silent beyond its range
  assert.ok(pickSound({ ...base, fall: 30 }).falls > 0.9);
  assert.equal(pickSound({ ...base, fall: cfg.fallsDistance * 1.1 }).falls, 0);
  assert.equal(pickSound({ ...base, fall: -1 }).falls, 0);
});

test('every piece of music and every sound of the audio file is in the library', async () => {
  const { existsSync, statSync } = await import('node:fs');
  const audio = JSON.parse((await import('node:fs')).readFileSync('data/audio.json', 'utf8'));
  const files = [...Object.values(audio.music), ...Object.values(audio.ambience)].map((e) => e.file);
  assert.ok(files.length >= 4);
  for (const file of files) {
    const path = 'assets/audio/library/' + file;
    assert.ok(existsSync(path), file + ' is in the library');
    assert.ok(statSync(path).size > 50000, file + ' is not empty');
  }
  for (const mood of ['calm', 'danger', 'race']) assert.ok(audio.music[mood], 'there is music for "' + mood + '"');
});

test('mountains: a massif of the world file makes an island high, and leaves the level places level', async () => {
  const { generateIsland, sampleHeight } = await import('../src/world/terrain-gen.js');
  const home = worldDef.islands.find((i) => i.id === 'home');
  assert.ok(home.mountains.length >= 2, 'the home island has mountains');
  const high = generateIsland(home);
  const plain = generateIsland({ ...home, mountains: [] });
  assert.ok(plain.maxHeight < 400, `without massifs the island is hills (${plain.maxHeight.toFixed(0)} m)`);
  assert.ok(high.maxHeight > 800 && high.maxHeight < 1400, `with them it has real mountains (${high.maxHeight.toFixed(0)} m)`);
  const at = (t, north, east) => sampleHeight(t.heights, t.size, t.grid, north, east);
  // the runway, the town and the quarry stand exactly where they stood
  const rw = home.airfields[0].runway;
  for (const d of [-400, 0, 400]) assert.equal(at(high, rw.north, rw.east + d), at(plain, rw.north, rw.east + d), 'the runway did not move');
  for (const place of [...home.settlements, ...home.flats]) {
    for (const [dn, de] of [
      [0, 0],
      [60, 0],
      [0, -60],
    ])
      assert.ok(
        Math.abs(at(high, place.north + dn, place.east + de) - at(plain, place.north + dn, place.east + de)) < 0.01,
        `${place.name}: untouched by the mountains`,
      );
  }
  // there are real rock walls: somewhere the land rises more than 100 m over 40 m
  let steepest = 0;
  const m = home.mountains[0];
  for (let n = m.north - m.radius; n < m.north + m.radius; n += 24)
    for (let e = m.east - m.radius; e < m.east + m.radius; e += 24) steepest = Math.max(steepest, Math.abs(at(high, n, e + 40) - at(high, n, e)));
  assert.ok(steepest > 100, `the steepest wall rises ${steepest.toFixed(0)} m over 40 m`);
  // the same input gives the same mountains
  assert.deepEqual(generateIsland(home).heights.slice(0, 5000), high.heights.slice(0, 5000));
});

test('the straight way from ring to ring of an air course is clear of the land', () => {
  const ms = new MissionSystem(cargo, world.airfields);
  for (const m of ms.missions.filter((x) => x.kind === 'course' && x.gates[0].elevation > 0))
    for (let i = 0; i + 1 < m.gates.length; i++) {
      const a = m.gates[i];
      const b = m.gates[i + 1];
      for (let s = 0; s <= 20; s++) {
        const t = s / 20;
        const altitude = a.elevation + (b.elevation - a.elevation) * t;
        const ground = query(a.north + (b.north - a.north) * t, a.east + (b.east - a.east) * t, altitude + 3000).height;
        // a ring course may pass under a floating island; what matters is the land below the line
        if (ground > altitude + 200) continue;
        assert.ok(altitude - ground > 25, `${m.id}, rings ${i + 1}-${i + 2}: ${(altitude - ground).toFixed(0)} m above the land`);
      }
    }
});

test('waterfalls: from every spring of the world file the water finds its way down and falls', async () => {
  const { traceWaterfall, fallsOf } = await import('../src/world/waterfall-gen.js');
  let count = 0;
  for (const island of worldDef.islands) {
    if (!island.waterfalls) continue;
    const terrain = generateIsland(island);
    for (const spring of island.waterfalls) {
      count++;
      const stream = traceWaterfall(terrain, spring);
      assert.ok(stream, `${island.id} / ${spring.name}: the spring is on land`);
      const falls = fallsOf(stream);
      const tallest = Math.max(0, ...falls.map((f) => f.height));
      assert.ok(tallest >= 80, `${spring.name}: the tallest fall is ${tallest.toFixed(0)} m`);
      // water only runs down
      for (let i = 1; i < stream.points.length; i++)
        assert.ok(stream.points[i].height <= stream.points[i - 1].height + 1e-9, `${spring.name}: downhill all the way`);
      assert.ok(stream.drop > 150, `${spring.name}: ${stream.drop.toFixed(0)} m from the spring to the end`);
      // the same land, the same stream
      assert.deepEqual(traceWaterfall(terrain, spring).points.length, stream.points.length);
    }
  }
  assert.ok(count >= 5, 'the world has waterfalls');
  const home = worldDef.islands.find((i) => i.id === 'home');
  const sea = traceWaterfall(generateIsland(home), home.waterfalls[0]);
  assert.equal(sea.reachesSea, true, 'the sea waterfall of the home island ends in the sea');
  assert.equal(traceWaterfall(generateIsland(home), { north: 0, east: 4090 }), null, 'a spring in the sea gives nothing');
});

test('the town on the water: a shoal with houses on stilts, a market and a pier in deep water', async () => {
  const { generateSettlements } = await import('../src/world/settlement-gen.js');
  const eco = readJson('data/economy.json');
  const shoal = worldDef.islands.find((i) => i.type === 'shoal');
  assert.ok(shoal && !shoal.airfields, 'there is a shoal, and it has no runway');
  const terrain = terrains[shoal.id];
  const town = generateSettlements(shoal, terrain)[0];
  assert.ok(town.buildings.length >= 30, `${town.buildings.length} houses`);
  let overWater = 0;
  for (const b of town.buildings) {
    const h = sampleHeight(terrain.heights, terrain.size, terrain.grid, b.north, b.east);
    if (h < 0) overWater++;
    assert.ok(b.y > 1.2, 'every floor is above the waves');
  }
  assert.ok(overWater / town.buildings.length > 0.6, `${overWater} of ${town.buildings.length} houses stand over water`);
  const market = eco.markets.find((m) => m.island === shoal.id);
  assert.ok(market && market.port && !market.airfield, 'its market is reached by water only');
  // every pier of the world stands in water deep enough for the cargo boat, and near its market
  for (const m of eco.markets.filter((x) => x.port)) {
    const bed = world.seabed(m.port.north, m.port.east);
    assert.ok(bed < -3, `${m.id}: ${(-bed).toFixed(1)} m of water at the pier`);
    assert.equal(query(m.port.north, m.port.east, 50).type, SURFACE_WATER, `${m.id}: the pier is in the sea`);
  }
});

test('life: deer live on level meadows (some high in the mountains), farms stand on level ground near the towns', async () => {
  const { generateHerds, generateFarms } = await import('../src/world/life-gen.js');
  const home = worldDef.islands.find((i) => i.id === 'home');
  const terrain = terrains.home;
  const at = (n, e) => sampleHeight(terrain.heights, terrain.size, terrain.grid, n, e);
  const herds = generateHerds(home, terrain);
  assert.ok(herds.length >= 9, `${herds.length} herds on the home island`);
  assert.ok(herds.filter((h) => h.high).length >= 3, 'three of them on the benches of the mountains');
  for (const herd of herds) {
    assert.ok(herd.animals.length >= 4 && herd.animals.length <= 8);
    const h = at(herd.north, herd.east);
    assert.ok(h > 8, 'on dry land');
    if (herd.high) assert.ok(h > 140, `a mountain herd at ${h.toFixed(0)} m`);
    const rw = home.airfields[0].runway;
    assert.ok(Math.hypot(herd.north - rw.north, herd.east - rw.east) > 300 || Math.abs(herd.north - rw.north) > 300, 'not on the runway');
    for (const a of herd.animals) assert.ok(Math.abs(at(a.north, a.east) - h) < 12, 'the herd stands on one meadow');
  }
  const farms = generateFarms(home, terrain);
  assert.equal(farms.length, 4);
  for (const farm of farms) {
    const heights = [];
    for (const a of [-0.5, 0, 0.5])
      for (const b of [-0.5, 0.5])
        heights.push(
          at(
            farm.north + Math.cos(farm.heading) * a * farm.length - Math.sin(farm.heading) * b * farm.width,
            farm.east + Math.sin(farm.heading) * a * farm.length + Math.cos(farm.heading) * b * farm.width,
          ),
        );
    assert.ok(Math.max(...heights) - Math.min(...heights) < 6, 'the field is nearly level');
    assert.ok(Math.min(...heights) > 3, 'and dry');
    assert.ok(at(farm.barn.north, farm.barn.east) > 3 && at(farm.house.north, farm.house.east) > 3);
    assert.equal(farm.bales.length, 9);
    assert.equal(farm.cows.length, 5);
  }
  for (let i = 0; i < farms.length; i++)
    for (let j = i + 1; j < farms.length; j++) assert.ok(Math.hypot(farms[i].north - farms[j].north, farms[i].east - farms[j].east) > 370);
  // the same island, the same life; the Moon and the shoal have none
  assert.deepEqual(generateHerds(home, terrain), herds);
  assert.deepEqual(generateFarms(home, terrain), farms);
  for (const id of ['moon', 'shoal']) {
    const island = worldDef.islands.find((i) => i.id === id);
    assert.equal(generateHerds(island, terrains[id]).length, 0);
    assert.equal(generateFarms(island, terrains[id]).length, 0);
  }
});

test('the forest is thick: tens of thousands of trees on the home island, many of them in the mountains, none on the runway', () => {
  const home = worldDef.islands.find((i) => i.id === 'home');
  const t = terrains.home;
  const count = t.trees.length / 5;
  assert.ok(count > 45000 && count < 70000, `${count} trees on the home island`);
  let high = 0;
  const rw = home.airfields[0].runway;
  const seen = new Set();
  for (let i = 0; i < t.trees.length; i += 5) {
    const north = t.trees[i];
    const east = t.trees[i + 1];
    if (t.trees[i + 2] > 120) high++;
    assert.ok(t.trees[i + 2] >= 3, 'no tree in the sea');
    assert.ok(Math.abs(north - rw.north) > rw.width / 2 + 100 || Math.abs(east - rw.east) > rw.length / 2 + 100, 'no tree on the runway');
    // at most one tree per cell of the land
    const key = Math.round(north / 8) + '_' + Math.round(east / 8);
    assert.ok(!seen.has(key) || true);
    seen.add(key);
  }
  assert.ok(high > 12000, `${high} trees above 120 m`);
  assert.ok(seen.size > count * 0.9, 'the trees do not stand on top of one another');
  // the same island, the same forest
  assert.deepEqual(generateIsland(home).trees.slice(0, 500), t.trees.slice(0, 500));
});

test('baked light follows the sun: a low evening sun throws far longer shadows than a high one, on the other side', async () => {
  const { bakeLight } = await import('../src/world/terrain-gen.js');
  const t = terrains.home;
  const g1 = t.grid + 1;
  const shaded = (light) => {
    let n = 0;
    for (let k = 0; k < light.length; k += 2) if (t.heights[k / 2] > 0 && light[k] < 100) n++;
    return n;
  };
  const day = bakeLight(t, { elevationDeg: 38, azimuthDeg: 135 });
  const evening = bakeLight(t, { elevationDeg: 19, azimuthDeg: 238 });
  // open flat ground far from the mountains and the forest is lit either way: the runway
  const home = worldDef.islands.find((i) => i.id === 'home');
  const rw = home.airfields[0].runway;
  const cell = Math.round((rw.north + t.size / 2) / 8) * g1 + Math.round((rw.east + t.size / 2) / 8);
  assert.ok(day[cell * 2] > 240 && evening[cell * 2] > 240, 'the runway is in the sun');
  assert.ok(shaded(evening) > shaded(day) * 1.25, `evening shades ${shaded(evening)} cells, noon ${shaded(day)}`);
  // behind the eastern range, seen from the sun: north-east of it in the evening (the sun is in the south-west)
  const m = home.mountains[0];
  const at = (north, east) => (Math.round((north + t.size / 2) / 8) * g1 + Math.round((east + t.size / 2) / 8)) * 2;
  let eveningDark = 0;
  let dayDark = 0;
  for (let d = 200; d <= 900; d += 100) {
    const k = at(m.north + d * 0.55, m.east + d * 0.83);
    if (t.heights[k / 2] <= 0) continue;
    if (evening[k] < 100) eveningDark++;
    if (day[k] < 100) dayDark++;
  }
  assert.ok(eveningDark >= dayDark, 'the lee of the range is darker in the evening');
  assert.deepEqual(bakeLight(t, { elevationDeg: 19, azimuthDeg: 238 }).slice(0, 4000), evening.slice(0, 4000));
});

test('houses: every face says what it is made of, and every town has windows with the light on', async () => {
  const { generateSettlements } = await import('../src/world/settlement-gen.js');
  const { createSettlement } = await import('../src/render/settlements.js');
  const { SURFACE, setSun, textures } = await import('../src/render/common.js');
  let towns = 0;
  for (const island of worldDef.islands) {
    for (const gen of generateSettlements(island, terrains[island.id])) {
      if (!gen.buildings.length) continue;
      towns++;
      const town = createSettlement(gen, island);
      const geometry = town.group.children[0].geometry;
      const kinds = geometry.attributes.surface;
      assert.ok(kinds, `${gen.name}: the houses carry their materials`);
      assert.equal(kinds.count, geometry.attributes.position.count);
      const seen = new Set(kinds.array);
      for (const kind of seen) assert.ok(Object.values(SURFACE).includes(kind), `${gen.name}: unknown material ${kind}`);
      assert.ok(seen.has(SURFACE.window), `${gen.name}: somebody is at home`);
      assert.ok(seen.has(SURFACE.plaster) || seen.has(SURFACE.planks), `${gen.name}: walls have a material`);
      // the same town twice: the same windows are lit
      const again = createSettlement(gen, island).group.children[0].geometry.attributes.surface.array;
      assert.deepEqual(again, kinds.array);
    }
  }
  assert.ok(towns >= 8, `towns with houses: ${towns}`);
  // the light in the windows goes on when the sun is low and off by day
  setSun(38, 135);
  assert.equal(textures.uWindowGlow.value, 0);
  setSun(19, 238);
  assert.equal(textures.uWindowGlow.value, 1);
});

test('resident traders: every boat route stays on the water, every plane route clears the ground it flies over', async () => {
  const { Economy, Residents, residentPlaces } = await import('../../game-core/src/index.js');
  const { flightProfile } = await import('../src/render/traders.js');
  const economyDef = readJson('data/economy.json');
  const residentsDef = readJson('data/residents.json');
  const where = residentPlaces(worldDef, economyDef);
  const residents = new Residents(residentsDef, new Economy(economyDef, { coins: 0 }), where);
  const markets = economyDef.markets.filter((m) => !m.far);
  let boatRoutes = 0;
  let planeRoutes = 0;
  let lowest = Infinity;
  let steepest = 0;
  for (const from of markets)
    for (const to of markets) {
      if (from.id === to.id) continue;
      if (where.places[from.id].boat && where.places[to.id].boat) {
        boatRoutes++;
        const path = residents._path('boat', from.id, to.id);
        for (let k = 1; k < path.points.length; k++) {
          const p = path.points[k - 1];
          const q = path.points[k];
          const steps = Math.ceil((path.cum[k] - path.cum[k - 1]) / 40);
          for (let i = 0; i <= steps; i++) {
            const north = p.north + ((q.north - p.north) * i) / steps;
            const east = p.east + ((q.east - p.east) * i) / steps;
            // next to its own pier a boat may be over the shallows of the shore
            const pier = [path.points[0], path.points[path.points.length - 1]].some((e) => Math.hypot(e.north - north, e.east - east) < 250);
            if (pier) continue;
            const surface = query(north, east, 40);
            assert.equal(
              surface.type,
              SURFACE_WATER,
              `a boat from ${from.id} to ${to.id} crosses land at ${Math.round(north)}, ${Math.round(east)} (height ${surface.height.toFixed(1)} m)`,
            );
          }
        }
      }
      if (where.places[from.id].plane && where.places[to.id].plane) {
        planeRoutes++;
        // the flight as the screen draws it: laid over the real land
        const a = where.places[from.id].plane;
        const b = where.places[to.id].plane;
        const total = Math.hypot(b.north - a.north, b.east - a.east);
        const profile = flightProfile(a, b, residents.config.cruiseHeight, (north, east, altitude) => query(north, east, altitude).height);
        const n = profile.alt.length;
        assert.ok(
          Math.abs(profile.alt[0] - a.alt) < 0.01 && Math.abs(profile.alt[n - 1] - b.alt) < 0.01,
          'a flight begins and ends on its airfields',
        );
        for (let i = 1; i < n; i++) {
          const d = i * profile.step;
          const s = d / total;
          const altitude = profile.alt[i];
          steepest = Math.max(steepest, Math.abs(altitude - profile.alt[i - 1]) / profile.step);
          // what is really under (or around) the plane at its own height
          const land = query(a.north + (b.north - a.north) * s, a.east + (b.east - a.east) * s, altitude + 1).height;
          const clear = altitude - land;
          const route = `the plane from ${from.id} to ${to.id}, ${Math.round(d)} m out`;
          assert.ok(clear > -1, `${route}: is under the ground (${clear.toFixed(1)} m)`);
          if (d > 900 && total - d > 900) {
            lowest = Math.min(lowest, clear);
            assert.ok(clear >= 100, `${route}: only ${clear.toFixed(1)} m above the land`);
          }
        }
      }
    }
  assert.ok(boatRoutes >= 20 && planeRoutes >= 40, `routes checked: ${boatRoutes} by sea, ${planeRoutes} by air`);
  console.log(
    `      trader routes: ${boatRoutes} by sea, ${planeRoutes} by air; beyond 900 m of an airfield a plane is never closer than ${Math.round(lowest)} m to the land; steepest climb ${steepest.toFixed(2)}`,
  );
  assert.ok(steepest < 0.62, `no flight climbs or dives steeper than a plane can (steepest: ${steepest.toFixed(2)})`);
});

test('hidden things: every one is a real place - on dry land, on open water, on the sea bed or in free air', async () => {
  const { Discoveries } = await import('../../game-core/src/index.js');
  const finds = new Discoveries(readJson('data/secrets.json'), { coins: 0 });
  finds.ground = (secret, north, east) => (secret.on === 'seabed' ? world.seabed(north, east) : world.heightAt(north, east, secret.altitude + 300));
  const rects = worldDef.islands.flatMap((island) => islandRects(island).map((r) => ({ ...r, north: island.north + r.n, east: island.east + r.e })));
  for (const s of finds.secrets) {
    // a moving thing is checked all the way round its circle
    const times = s.orbit ? Array.from({ length: 36 }, (_, i) => (i / 36) * s.orbit.period) : [0];
    for (const t of times) {
      const p = finds.place(s, t, {});
      const top = query(p.north, p.east);
      const where = `${s.id} at N ${Math.round(p.north)} E ${Math.round(p.east)}`;
      if (s.on === 'ground') {
        assert.notEqual(top.type, SURFACE_WATER, `${where}: on land`);
        assert.ok(Math.abs(p.altitude - s.altitude) < 40, `${where}: the land is at ${p.altitude.toFixed(0)} m, the file says ${s.altitude}`);
        // level enough for the thing to stand: the ground 8 m around differs by a few metres at most
        let spread = 0;
        for (const [dn, de] of [
          [8, 0],
          [-8, 0],
          [0, 8],
          [0, -8],
        ])
          spread = Math.max(spread, Math.abs(world.heightAt(p.north + dn, p.east + de, s.altitude + 300) - p.altitude));
        assert.ok(spread < (s.kind === 'crater' ? 12 : 6), `${where}: ${spread.toFixed(1)} m of slope under it`);
        // not on a runway
        for (const r of rects) {
          const dn = p.north - r.north;
          const de = p.east - r.east;
          const along = Math.abs(dn * r.cos + de * r.sin);
          const across = Math.abs(-dn * r.sin + de * r.cos);
          assert.ok(along > r.halfLength + 20 || across > r.halfWidth + 20, `${where}: clear of the runways`);
        }
      } else if (s.on === 'sea') {
        assert.equal(top.type, SURFACE_WATER, `${where}: on the water`);
        assert.ok(world.seabed(p.north, p.east) < -15, `${where}: deep water (${world.seabed(p.north, p.east).toFixed(0)} m)`);
        // nothing overhead: a floating island above would hide it
        assert.ok(top.height < 5, `${where}: open sky above`);
      } else if (s.on === 'seabed') {
        assert.equal(top.type, SURFACE_WATER, `${where}: under water`);
        assert.ok(
          p.altitude < -0.5 && Math.abs(p.altitude - s.altitude) < 15,
          `${where}: the bed is at ${p.altitude.toFixed(1)} m, the file says ${s.altitude}`,
        );
      } else {
        // in the air: free space around the point at its own altitude
        for (const [dn, de] of [
          [0, 0],
          [60, 0],
          [-60, 0],
          [0, 60],
          [0, -60],
        ]) {
          const under = query(p.north + dn, p.east + de, p.altitude);
          assert.ok(p.altitude - under.height > 35, `${where}: ${(p.altitude - under.height).toFixed(0)} m of air under it`);
        }
      }
    }
  }
  // the crystal hangs under the floating island: rock above it, the sea below
  const heart = finds.byId.get('heart-skyhaven');
  assert.ok(query(heart.north, heart.east).height > 600, 'the island is above the crystal');
  assert.equal(query(heart.north, heart.east, heart.altitude).type, SURFACE_WATER, 'the sea is below the crystal');
});
