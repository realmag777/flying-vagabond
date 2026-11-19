import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { readJson, createSim } from '../../../tools/testpilot/load.mjs';
import { ArchipelagoWorld } from '../../client/src/world/archipelago-world.js';
import { Hangar, MissionSystem, applyUpgrades, kitOf } from '../src/index.js';

const shop = readJson('data/shop.json');
const aircraft = readdirSync('data/aircraft')
  .filter((f) => f.endsWith('.json'))
  .map((f) => readJson('data/aircraft/' + f));
const worldDef = readJson('data/worlds/archipelago.json');
const cargo = readJson('data/missions/cargo.json');
const airfields = new ArchipelagoWorld(worldDef).airfields;
const create = (coins = 0) => {
  const wallet = { coins };
  return { wallet, hangar: new Hangar(shop, aircraft, wallet) };
};

test('the shop file is consistent: every craft for sale has a file, exactly one is free, prices rise', () => {
  const ids = new Set(aircraft.map((a) => a.id));
  let free = 0;
  for (const item of shop.aircraft) {
    assert.ok(item.price >= 0 && item.text, item.id);
    if (item.price === 0) free++;
  }
  assert.equal(free, 1, 'one starter craft');
  // every aircraft file can be bought or is the starter
  for (const id of ids)
    assert.ok(
      shop.aircraft.some((item) => item.id === id),
      `${id} is in the shop`,
    );
  for (const u of shop.upgrades) {
    let last = 0;
    for (const level of u.levels) {
      assert.ok(level.price > last && level.factor > 1, `${u.id}: rising prices`);
      last = level.price;
    }
  }
});

test('buying: not enough coins is refused, a purchase takes the coins once, the craft can then be chosen', () => {
  const { wallet, hangar } = create(300);
  assert.equal(hangar.current, 'vagabond');
  assert.ok(hangar.owns('vagabond'));
  assert.notEqual(hangar.buy('trainer'), '', 'too expensive');
  assert.notEqual(hangar.select('trainer'), '', 'not owned');
  wallet.coins = 1000;
  const price = hangar.price('trainer');
  assert.equal(hangar.buy('trainer'), '');
  assert.equal(wallet.coins, 1000 - price);
  assert.notEqual(hangar.buy('trainer'), '', 'already owned');
  assert.equal(wallet.coins, 1000 - price);
  assert.equal(hangar.select('trainer'), '');
  assert.equal(hangar.current, 'trainer');
  assert.notEqual(hangar.buy('no-such-craft'), '');
});

test('upgrades change the numbers of the aircraft file, level by level, and stop at the top', () => {
  const { wallet, hangar } = create(100000);
  const stock = hangar.aircraftJson('vagabond');
  const engine = shop.upgrades.find((u) => u.id === 'engine');
  for (let level = 1; level <= engine.levels.length; level++) {
    assert.equal(hangar.buyUpgrade('vagabond', 'engine'), '');
    const now = hangar.aircraftJson('vagabond');
    assert.ok(Math.abs(now.engine.thrustMaxN - stock.engine.thrustMaxN * engine.levels[level - 1].factor) < 1e-6);
  }
  assert.notEqual(hangar.buyUpgrade('vagabond', 'engine'), '', 'already at the top');
  assert.equal(hangar.upgradePrice('vagabond', 'engine'), null);
  // the other upgrades
  for (const id of ['brakes', 'gear', 'cargo']) assert.equal(hangar.buyUpgrade('vagabond', id), '');
  const up = hangar.aircraftJson('vagabond');
  assert.ok(up.tire.brakeFactor > 1);
  assert.ok(up.limits.touchdownVsMax > stock.limits.touchdownVsMax);
  assert.ok(up.game.capacity > stock.game.capacity);
  assert.equal(kitOf(up).capacity, up.game.capacity);
  // the file on disk is never touched
  assert.equal(aircraft.find((a) => a.id === 'vagabond').engine.thrustMaxN, stock.engine.thrustMaxN);
  // an upgrade of a craft that is not owned is refused
  assert.notEqual(hangar.buyUpgrade('trainer', 'engine'), '');
  assert.ok(wallet.coins < 100000);
});

test('an engine upgrade is real: the upgraded aircraft takes off in a shorter distance', () => {
  const run = (json) => {
    const sim = createSim({ aircraft: json });
    sim.setState({ north: 0, east: 0, altitude: 12 + json.geometry.standHeight, heading: 0, pitch: 0.03, roll: 0, u: 0, v: 0, w: 0, rpm: 800 });
    sim.setControls({ throttle: 1, parkingBrake: 0 });
    sim.advance(6);
    return sim.getState().groundSpeed;
  };
  const vagabond = aircraft.find((a) => a.id === 'vagabond');
  const stock = run(applyUpgrades(vagabond, {}, shop));
  const tuned = run(applyUpgrades(vagabond, { engine: 3 }, shop));
  assert.ok(tuned > stock * 1.15, `speed after 6 s: ${stock.toFixed(1)} m/s stock, ${tuned.toFixed(1)} m/s tuned`);
});

test('a brake upgrade is real: the aircraft stops in a shorter distance', () => {
  const stop = (json) => {
    const sim = createSim({ aircraft: json });
    sim.setState({ north: -400, east: 0, altitude: 12 + json.geometry.standHeight, heading: 0, pitch: 0.02, roll: 0, u: 25, v: 0, w: 0, rpm: 800 });
    sim.setControls({ throttle: 0, brakeLeft: 1, brakeRight: 1 });
    const start = sim.getState().position.north;
    for (let i = 0; i < 40 * 240 && sim.getState().groundSpeed > 0.5; i++) sim.step();
    return sim.getState().position.north - start;
  };
  const vagabond = aircraft.find((a) => a.id === 'vagabond');
  const stock = stop(applyUpgrades(vagabond, {}, shop));
  const tuned = stop(applyUpgrades(vagabond, { brakes: 2 }, shop));
  assert.ok(tuned < stock * 0.9, `stopping distance: ${stock.toFixed(0)} m stock, ${tuned.toFixed(0)} m tuned`);
});

test('a reward card lends a craft for a while; when it runs out the craft is no longer usable', () => {
  const { hangar } = create(0);
  assert.equal(hangar.usable('trainer'), false);
  assert.ok(hangar.lend('trainer', 600));
  assert.equal(hangar.usable('trainer'), true);
  assert.equal(hangar.select('trainer'), '');
  assert.equal(hangar.tick(599), null);
  assert.equal(hangar.cardLeft('trainer') > 0, true);
  assert.equal(hangar.tick(2), 'trainer', 'the card of the craft being flown has just run out');
  assert.equal(hangar.usable('trainer'), false);
  assert.equal(hangar.owns('trainer'), false);
});

test('the hangar survives saving and loading; unknown craft in an old save are ignored', () => {
  const { wallet, hangar } = create(5000);
  hangar.buy('trainer');
  hangar.buyUpgrade('vagabond', 'engine');
  hangar.select('trainer');
  hangar.lend('vagabond', 100);
  const saved = JSON.parse(JSON.stringify(hangar.serialize()));
  const copy = new Hangar(shop, aircraft, wallet);
  copy.restore({ ...saved, owned: { ...saved.owned, zeppelin: { levels: {} } } });
  assert.deepEqual(copy.serialize(), hangar.serialize());
  assert.equal(copy.current, 'trainer');
  assert.equal(copy.level('vagabond', 'engine'), 1);
  const empty = new Hangar(shop, aircraft, wallet);
  empty.restore(null);
  assert.equal(empty.current, 'vagabond');
});

test('missions follow what the craft can do: too heavy cargo needs a bigger hold, water needs floats', () => {
  const ms = new MissionSystem(cargo, airfields);
  const view = (kit) => ({ north: 1e6, east: 0, speed: 50, onWater: false, settled: false, crashed: false, kit });
  ms.update(view({ floats: true, vtol: false, capacity: 30, dive: false, space: false }), 0.1);
  const heavy = ms.list().find((m) => m.cargoMass > 30 && m.status !== 'locked');
  assert.equal(heavy.status, 'unavailable');
  assert.equal(heavy.missing, 'capacity');
  ms.update(view({ floats: false, vtol: false, capacity: 500, dive: false, space: false }), 0.1);
  assert.equal(ms.list().find((m) => m.id === 'fish-home').missing, 'floats');
  assert.equal(ms.list().find((m) => m.id === 'mail-dunes').missing, '');
});

test('every craft of the shop has a measured top speed for the hangar screen', () => {
  const shopDef = readJson('data/shop.json');
  for (const item of shopDef.aircraft) assert.ok(item.topSpeedKmh > 20 && item.topSpeedKmh < 1500, `${item.id}: ${item.topSpeedKmh} km/h`);
});
