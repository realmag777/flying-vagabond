import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { ArchipelagoWorld } from '../../client/src/world/archipelago-world.js';
import { Combat, Hangar, MissionSystem, FULL_KIT } from '../src/index.js';

const shop = readJson('data/shop.json');
const cargo = readJson('data/missions/cargo.json');
const airfields = new ArchipelagoWorld(readJson('data/worlds/archipelago.json')).airfields;
const aircraft = readdirSync('data/aircraft')
  .filter((f) => f.endsWith('.json'))
  .map((f) => readJson('data/aircraft/' + f));

// The player flying straight and level to the north.
const player = (extra = {}) => ({
  north: 0,
  east: 0,
  altitude: 600,
  agl: 600,
  heading: 0,
  pitch: 0,
  speed: 50,
  vn: 50,
  ve: 0,
  vd: 0,
  settled: false,
  crashed: false,
  loaded: true,
  coins: 1000,
  ...extra,
});
// Runs the combat with the player moving along its heading; returns the event types.
function run(combat, view, seconds, onStep) {
  const types = [];
  for (let t = 0; t < seconds; t += 0.05) {
    view.north += Math.cos(view.heading) * view.speed * 0.05;
    view.east += Math.sin(view.heading) * view.speed * 0.05;
    for (const e of combat.update(view, 0.05)) types.push(e.type);
    if (onStep) onStep(t);
  }
  return types;
}

test('the guns of the shop are a ladder: each next one costs more and kills faster', () => {
  assert.ok(shop.weapons.length >= 3);
  let price = 0;
  let power = 0;
  for (const w of shop.weapons) {
    assert.ok(w.name && w.text && w.rate > 0 && w.damage > 0 && w.range > 200, w.id);
    assert.ok(w.price > price, `${w.id}: price`);
    // seconds of well-aimed fire to bring a pirate down
    const perSecond = w.rate * w.damage;
    assert.ok(perSecond * (w.range / 450) > power, `${w.id}: stronger than the cheaper one`);
    price = w.price;
    power = perSecond * (w.range / 450);
  }
});

test('pirates come more often for a loaded aircraft, never while it stands on the ground', () => {
  const attacks = (view, minutes) => {
    const combat = new Combat({ quietSeconds: 5 }, shop.weapons);
    let count = 0;
    for (let t = 0; t < minutes * 60; t += 0.1) {
      for (const e of combat.update(view, 0.1)) if (e.type === 'attack') count++;
      combat.pirates.length = 0; // each attack is counted, then cleared away
    }
    return count;
  };
  const loaded = attacks(player(), 400);
  const empty = attacks(player({ loaded: false }), 400);
  assert.ok(loaded > empty * 3, `${loaded} attacks loaded, ${empty} empty in 400 minutes`);
  assert.ok(loaded > 60 && loaded < 200, `about one attack every three minutes when loaded: ${loaded}`);
  assert.equal(attacks(player({ settled: true, agl: 0 }), 400), 0, 'no attack on the ground');
  assert.equal(attacks(player({ agl: 20 }), 400), 0, 'no attack during take-off or landing');
  assert.equal(new Combat({ enabled: false }, shop.weapons).update(player(), 600).length, 0);
});

test('a slow aircraft is caught, shot at and robbed; the armour comes back on the ground', () => {
  const combat = new Combat({}, shop.weapons);
  const view = player({ speed: 55 });
  combat.spawn(view, 2);
  assert.equal(combat.active().length, 2);
  const types = run(combat, view, 150);
  assert.ok(types.includes('robbed'), `events: ${types.join(',')}`);
  assert.equal(combat.robbed, 1);
  assert.equal(combat.active().length, 0, 'they leave with the loot');
  assert.ok(combat.armour < combat.config.armour);
  // the share of the coins that is taken is limited
  const combat2 = new Combat({}, shop.weapons);
  const rich = player({ speed: 55, coins: 100000 });
  combat2.spawn(rich, 1);
  let taken = 0;
  for (let t = 0; t < 200 && !taken; t += 0.05) {
    rich.north += rich.speed * 0.05;
    for (const e of combat2.update(rich, 0.05)) if (e.type === 'robbed') taken = e.coins;
  }
  assert.equal(taken, combat2.config.robMax);
  // repairs on the ground
  run(combat, player({ settled: true, agl: 0, speed: 0 }), 10);
  assert.equal(combat.armour, combat.config.armour);
});

test('a fast aircraft simply outruns the pirates, and they give up', () => {
  const combat = new Combat({}, shop.weapons);
  const view = player({ speed: 180 });
  combat.spawn(view, 3);
  const types = run(combat, view, 120);
  assert.ok(types.includes('gaveUp'), `events: ${types.join(',')}`);
  assert.ok(!types.includes('robbed'));
  assert.equal(combat.active().length, 0);
  assert.equal(combat.armour, combat.config.armour, 'never in their range');
});

test('landing ends the shooting: pirates do not fire at an aircraft on the ground', () => {
  const combat = new Combat({}, shop.weapons);
  const view = player({ speed: 0, settled: true, agl: 0 });
  combat.spawn(view, 2, 300);
  run(combat, view, 40);
  assert.equal(combat.armour, combat.config.armour);
  assert.equal(combat.robbed, 0);
});

test('with a gun the player shoots a pirate down: only what is in front of the nose and in range is hit', () => {
  const combat = new Combat({}, shop.weapons);
  const view = player();
  assert.equal(combat.fire(view, null), null, 'no gun, no fire');
  // a pirate straight ahead, 300 m away, flying away
  const ahead = (extra = {}) => ({
    id: 9,
    north: 300,
    east: 0,
    altitude: 600,
    heading: 0,
    speed: 50,
    health: 60,
    slot: 0,
    age: 0,
    firing: false,
    down: -1,
    ...extra,
  });
  combat.pirates = [ahead()];
  const gun = shop.weapons[0];
  const first = combat.fire(view, gun.id);
  assert.equal(first.hit.id, 9);
  assert.equal(combat.fire(view, gun.id), null, 'the gun needs its time between shots');
  // enough hits bring it down
  let shots = 1;
  let down = false;
  for (let i = 0; i < 400 && !down; i++) {
    combat.update({ ...view, settled: true }, 0.05); // time passes, the pirate holds still for the test
    combat.pirates[0].north = 300;
    combat.pirates[0].east = 0;
    combat.pirates[0].altitude = 600;
    const r = combat.fire(view, gun.id);
    if (r) {
      shots++;
      down = r.down;
      if (down) assert.equal(r.bounty, combat.config.bounty);
    }
  }
  assert.ok(down, 'shot down');
  assert.equal(shots, Math.ceil(60 / gun.damage));
  assert.equal(combat.kills, 1);
  assert.equal(combat.active().length, 0);
  // misses: behind, far to the side, out of range, above while the nose is level
  for (const p of [ahead({ north: -300 }), ahead({ east: 120 }), ahead({ north: gun.range + 50 }), ahead({ altitude: 760 })]) {
    const c = new Combat({}, shop.weapons);
    c.pirates = [p];
    assert.equal(c.fire(view, gun.id).hit, null);
  }
  // the nose raised towards a pirate above: a hit
  const c = new Combat({}, shop.weapons);
  c.pirates = [ahead({ altitude: 760 })];
  assert.ok(c.fire({ ...view, pitch: Math.atan2(160, 300) }, gun.id).hit);
});

test('the hangar sells guns; a gun moves with the player and opens the hunt missions', () => {
  const wallet = { coins: 0 };
  const hangar = new Hangar(shop, aircraft, wallet);
  assert.equal(hangar.kit().weapon, false);
  assert.notEqual(hangar.buyWeapon('rattle'), '', 'no coins');
  wallet.coins = 5000;
  assert.equal(hangar.buyWeapon('rattle'), '');
  assert.equal(wallet.coins, 5000 - shop.weapons[0].price);
  assert.equal(hangar.weapon, 'rattle');
  assert.notEqual(hangar.buyWeapon('rattle'), '', 'already owned');
  assert.equal(hangar.buyWeapon('hornet'), '');
  assert.equal(hangar.weapon, 'hornet', 'the new gun is mounted');
  assert.equal(hangar.mountWeapon('rattle'), '');
  assert.notEqual(hangar.mountWeapon('hammer'), '', 'not owned');
  assert.equal(hangar.kit().weapon, true);
  const copy = new Hangar(shop, aircraft, wallet);
  copy.restore(JSON.parse(JSON.stringify(hangar.serialize())));
  assert.equal(copy.weapon, 'rattle');
  assert.equal(copy.weaponList().filter((w) => w.owned).length, 2);
});

test('hunt mission: unavailable without a gun; pirates appear in the area; the last kill pays', () => {
  const ms = new MissionSystem(cargo, airfields);
  const view = (extra = {}) => ({
    north: 99999,
    east: 0,
    altitude: 500,
    agl: 500,
    speed: 60,
    vn: 0,
    ve: 0,
    vd: 0,
    onWater: false,
    wet: false,
    settled: false,
    crashed: false,
    kit: { ...FULL_KIT, vtol: false, weapon: false },
    ...extra,
  });
  ms.done['mail-dunes'] = 1;
  ms.update(view(), 0.1);
  assert.equal(ms.list().find((m) => m.id === 'hunt-stacks').missing, 'weapon');
  assert.equal(ms.select('hunt-stacks'), false);
  const armed = { ...FULL_KIT, vtol: false };
  ms.update(view({ kit: armed }), 0.1);
  assert.ok(ms.select('hunt-stacks'));
  const m = ms.mission();
  assert.equal(ms.huntKill(), null, 'the hunt has not started yet');
  // outside the area: nothing; inside: the hunt starts
  assert.equal(ms.update(view({ kit: armed }), 0.1).length, 0);
  const started = ms.update(view({ kit: armed, north: m.from.north, east: m.from.east + 500 }), 0.1).map((e) => ({ ...e }));
  assert.equal(started[0].type, 'huntStarted');
  assert.equal(started[0].count, m.count);
  assert.equal(ms.phase, 'hunt');
  // they got away: the hunt starts over
  assert.ok(ms.huntLost());
  assert.equal(ms.phase, 'toPickup');
  ms.update(view({ kit: armed, north: m.from.north, east: m.from.east }), 0.1);
  let done = null;
  for (let i = 0; i < m.count; i++) done = ms.huntKill();
  assert.ok(done, 'the last kill completes the mission');
  assert.equal(done.reward, m.reward);
  assert.equal(ms.coins, m.reward);
});

test('the fight survives saving and loading and continues the same way', () => {
  const a = new Combat({}, shop.weapons);
  const view = player({ speed: 60 });
  a.spawn(view, 3);
  run(a, view, 12);
  const saved = JSON.parse(JSON.stringify(a.serialize()));
  const viewB = { ...view };
  const b = new Combat({}, shop.weapons);
  b.restore(saved);
  run(a, view, 20);
  run(b, viewB, 20);
  assert.deepEqual(b.serialize(), a.serialize());
});
