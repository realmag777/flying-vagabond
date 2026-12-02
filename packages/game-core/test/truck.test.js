import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { generateIsland, sampleHeight, NO_GROUND } from '../../client/src/world/terrain-gen.js';
import { generateSettlements } from '../../client/src/world/settlement-gen.js';
import { Economy, Truck, quarryLayout, mineStep, driveTo } from '../src/index.js';

const def = readJson('data/economy.json');
const world = readJson('data/worlds/archipelago.json');
const islandOf = (q) => world.islands.find((i) => i.id === q.island);
const DT = 1 / 60;

test('a truck drives: speeds up, turns, brakes, backs up, and it is deterministic', () => {
  const run = () => {
    const t = new Truck();
    for (let i = 0; i < 4 / DT; i++) t.step(DT, 1, 0, null);
    const straight = { ...t.serialize() };
    for (let i = 0; i < 3 / DT; i++) t.step(DT, 1, 1, null);
    const turned = t.heading;
    for (let i = 0; i < 2 / DT; i++) t.step(DT, -1, 0, null);
    const braked = t.speed;
    for (let i = 0; i < 3 / DT; i++) t.step(DT, -1, 0, null);
    return { straight, turned, braked, back: t.speed, end: t.serialize() };
  };
  const a = run();
  assert.ok(Math.abs(a.straight.speed - 9) < 0.01, `top speed ${a.straight.speed.toFixed(1)} m/s`);
  assert.ok(a.straight.north > 25 && Math.abs(a.straight.east) < 1e-9, 'runs straight north');
  assert.ok(a.turned > 0.8, `turned right by ${a.turned.toFixed(2)} rad in 3 s`);
  assert.ok(a.braked <= 0, 'two seconds of the pedal back stop it');
  assert.ok(Math.abs(a.back + 4) < 0.01, 'then it backs up at its reverse speed');
  assert.deepEqual(run().end, a.end);
  const copy = new Truck();
  copy.restore(JSON.parse(JSON.stringify(a.end)));
  assert.deepEqual(copy.serialize(), a.end);
});

test('every quarry of the file has a site on dry, fairly level ground, clear of the runway and the town', () => {
  for (const q of def.quarries) {
    const island = islandOf(q);
    assert.ok(q.site, `${q.id} has a site`);
    const terrain = generateIsland(island);
    const layout = quarryLayout(q, island);
    assert.equal(layout.heaps.length, q.rows * q.cols);
    const heightAt = (p) => sampleHeight(terrain.heights, terrain.size, terrain.grid, p.north - island.north, p.east - island.east);
    const points = [...layout.heaps, layout.store, layout.spawn];
    // the corners of the fenced ground too
    for (let a = 0; a < 8; a++)
      points.push({
        north: layout.centre.north + Math.cos(a * 0.785) * layout.radius,
        east: layout.centre.east + Math.sin(a * 0.785) * layout.radius,
      });
    const heights = points.map(heightAt);
    for (const h of heights) assert.ok(h !== NO_GROUND && h > 1.5, `${q.id}: dry ground everywhere (${h})`);
    const spread = Math.max(...heights) - Math.min(...heights);
    assert.ok(spread < 9, `${q.id}: ${spread.toFixed(1)} m of height across the quarry`);
    // not on the runway, not in the town
    const rw = island.airfields[0].runway;
    const c = (rw.headingDeg * Math.PI) / 180;
    const dn = q.site.north - rw.north;
    const de = q.site.east - rw.east;
    const across = Math.abs(-Math.sin(c) * dn + Math.cos(c) * de);
    const along = Math.abs(Math.cos(c) * dn + Math.sin(c) * de);
    assert.ok(
      across > layout.radius + rw.width || along > rw.length / 2 + layout.radius,
      `${q.id}: clear of the runway (${across.toFixed(0)} m aside)`,
    );
    for (const town of generateSettlements(island, terrain)) {
      const d = Math.hypot(island.north + town.north - layout.centre.north, island.east + town.east - layout.centre.east);
      assert.ok(d > town.radius + layout.radius, `${q.id}: clear of ${town.name} (${d.toFixed(0)} m)`);
    }
    // near enough to the airfield to belong to it
    assert.ok(Math.hypot(dn, de) < 1500, `${q.id}: ${Math.hypot(dn, de).toFixed(0)} m from the runway`);
  }
});

test('the fence holds the truck, and the store is inside it', () => {
  const q = def.quarries[0];
  const layout = quarryLayout(q, islandOf(q));
  assert.ok(Math.hypot(layout.store.north - layout.centre.north, layout.store.east - layout.centre.east) < layout.radius - 5);
  const t = new Truck();
  t.place(layout.spawn.north, layout.spawn.east, layout.heading + Math.PI);
  for (let i = 0; i < 30 / DT; i++) {
    t.step(DT, 1, 0.1, layout);
    assert.ok(Math.hypot(t.north - layout.centre.north, t.east - layout.centre.east) <= layout.radius + 1e-6);
  }
});

test('a driver works a whole layer out: heap after heap, load after load to the store', () => {
  const wallet = { coins: 5000 };
  const eco = new Economy(def, wallet);
  const q = def.quarries.find((x) => x.id === 'home-iron');
  const layout = quarryLayout(q, islandOf(q));
  eco.buyQuarry(q.id);
  const truck = new Truck();
  truck.place(layout.spawn.north, layout.spawn.east, layout.spawn.heading);
  const out = {};
  const control = {};
  let seconds = 0;
  let trips = 0;
  let inHeap = 0; // seconds with the blade in a heap
  let inHeapPath = 0; // metres driven meanwhile
  while (eco.quarryLeft(q.id) > 0 || eco.truckLoad(q.id) > 0) {
    const heaps = eco.quarryState(q.id).heaps;
    const full = eco.truckLoad(q.id) >= eco.config.truckCapacity - 0.5 || eco.quarryLeft(q.id) <= 0;
    if (full) {
      driveTo(truck, layout.store.north, layout.store.east, { byBlade: false, stopWithin: 3 }, control);
    } else {
      // the nearest heap with ore
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < heaps.length; i++) {
        if (!(heaps[i] > 0)) continue;
        const d = Math.hypot(layout.heaps[i].north - truck.north, layout.heaps[i].east - truck.east);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      driveTo(truck, layout.heaps[best].north, layout.heaps[best].east, { stopWithin: 1.5 }, control);
    }
    mineStep(truck, eco, q.id, layout, DT, control.drive, control.steer, out);
    if (out.unloaded > 0) trips++;
    if (out.heap >= 0) {
      inHeap += DT;
      inHeapPath += Math.abs(truck.speed) * DT;
    }
    seconds += DT;
    assert.ok(seconds < 1500, 'the layer is worked out in a sensible time');
  }
  const total = q.rows * q.cols * q.orePerCell;
  assert.ok(Math.abs(eco.quarryState(q.id).store - total) < 1e-6, 'all the ore reached the store');
  assert.equal(eco.quarryList().find((x) => x.id === q.id).done, true);
  assert.ok(trips >= 9 && trips <= 12, `${trips} loads`);
  assert.ok(inHeapPath / inHeap < truck.config.digSpeed, `a heap slows the truck (${(inHeapPath / inHeap).toFixed(1)} m/s on average)`);
  assert.ok(seconds > 180 && seconds < 900, `${Math.round(seconds)} s for the layer`);
  console.log(`      a bot works the first layer of "${q.name}" out in ${Math.round(seconds)} s with ${trips} loads`);
});
