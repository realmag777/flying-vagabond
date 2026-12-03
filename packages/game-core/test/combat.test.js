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
// steer(t), if given, turns the player before every step: it returns the rate of turn, rad/s.
function run(combat, view, seconds, steer) {
  const types = [];
  for (let t = 0; t < seconds; t += 0.05) {
    if (steer) view.heading += steer(t) * 0.05;
    view.vn = Math.cos(view.heading) * view.speed;
    view.ve = Math.sin(view.heading) * view.speed;
    view.north += view.vn * 0.05;
    view.east += view.ve * 0.05;
    for (const e of combat.update(view, 0.05)) types.push(e.type);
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

test('flying straight under fire gets the aircraft shot down: the engine is dead until it is repaired on the ground', () => {
  const combat = new Combat({}, shop.weapons);
  const view = player({ speed: 55 });
  combat.spawn(view, 1);
  const types = run(combat, view, 200);
  assert.ok(types.includes('hit'), `events: ${[...new Set(types)].join(',')}`);
  assert.equal(types.filter((t) => t === 'shotDown').length, 1);
  assert.ok(!types.includes('robbed'), 'nobody is robbed in the air any more');
  assert.equal(combat.downed, true);
  assert.equal(combat.armour, 0);
  assert.equal(combat.hits, Math.ceil(combat.config.armour / combat.config.shotDamage), 'as many hits as the armour stands');
  assert.equal(combat.fighting().length, 0, 'the pirates turn away from a falling aircraft');
  // nothing more is fired at it, and no new attack starts while it glides down
  const fired = combat.fired;
  const later = run(combat, view, 60);
  assert.equal(combat.fired, fired);
  assert.ok(!later.includes('attack') && !later.includes('hit'));
  assert.equal(combat.pirates.length, 0, 'they are gone');
  // on the ground the armour comes back, and with all of it the engine
  const ground = player({ settled: true, agl: 0, speed: 0 });
  const repair = run(combat, ground, 5);
  assert.equal(combat.downed, true, 'not at once');
  assert.ok(!repair.includes('repaired'));
  assert.ok(run(combat, ground, 5).includes('repaired'));
  assert.equal(combat.downed, false);
  assert.equal(combat.armour, combat.config.armour);
});

test('a manoeuvre saves: the same pirate hits an aircraft that weaves many times less often than one that flies straight', () => {
  const fight = (steer) => {
    const combat = new Combat({ armour: 1e9, enabled: false }, shop.weapons);
    const view = player({ speed: 55 });
    combat.spawn(view, 1);
    const types = run(combat, view, 400, steer);
    assert.equal(combat.fired, combat.config.pirateAmmo, 'the pirate spent all its rounds');
    assert.equal(types.filter((t) => t === 'gaveUp').length, 1, 'and left');
    assert.equal(combat.pirates.length, 0);
    return combat.hits;
  };
  const straight = fight(null);
  // a bank of about 50 degrees at this speed, to one side and to the other every three seconds
  const rate = (9.81 * Math.tan((50 * Math.PI) / 180)) / 55;
  const weaving = fight((t) => (Math.floor(t / 3) % 2 ? rate : -rate));
  // a steady climb and dive is a manoeuvre too
  const combat = new Combat({ armour: 1e9, enabled: false }, shop.weapons);
  const view = player({ speed: 55 });
  combat.spawn(view, 1);
  for (let t = 0; t < 400; t += 0.05) {
    view.vd = Math.floor(t / 3) % 2 ? 7 : -7;
    view.altitude -= view.vd * 0.05;
    view.north += view.speed * 0.05;
    combat.update(view, 0.05);
  }
  const all = combat.config.pirateAmmo;
  assert.ok(straight > all * 0.9, `flying straight: ${straight} hits of ${all}`);
  assert.ok(weaving < all * 0.25, `weaving: ${weaving} hits of ${all}`);
  assert.ok(combat.hits < straight * 0.75, `up and down: ${combat.hits} hits of ${all}`);
  // what is left of the armour decides: straight flight is death, weaving is not
  assert.ok(straight * combat.config.shotDamage >= 100 && weaving * combat.config.shotDamage < 100);
});

test('a bullet takes its time: it hits where the player is when it arrives, not when it is fired', () => {
  const combat = new Combat({ armour: 1e9, shotSpread: 0 }, shop.weapons);
  const view = player({ speed: 55 });
  combat.spawn(view, 1);
  let firedAt = -1;
  let hitAt = -1;
  let distance = 0;
  let gun = 0;
  for (let t = 0; t < 120 && hitAt < 0; t += 0.05) {
    view.north += view.speed * 0.05;
    const events = combat.update(view, 0.05);
    if (firedAt < 0 && combat.fired) {
      firedAt = t;
      const p = combat.pirates[0];
      distance = Math.hypot(p.north - view.north, p.east - view.east, p.altitude - view.altitude);
      gun = p.speed;
      assert.equal(combat.shots.length, 1);
    }
    if (events.some((e) => e.type === 'hit')) hitAt = t;
  }
  assert.ok(firedAt > 0 && hitAt > firedAt);
  // the bullet leaves with the speed of the pirate added, and the aircraft flies away from it
  const expected = distance / (combat.config.shotSpeed + gun - view.speed);
  assert.ok(Math.abs(hitAt - firedAt - expected) < 0.15, `in the air for ${(hitAt - firedAt).toFixed(2)} s, expected ${expected.toFixed(2)} s`);
});

test('with "lethal" off the pirates only rob, as before; the armour comes back on the ground', () => {
  const combat = new Combat({ lethal: false }, shop.weapons);
  const view = player({ speed: 55 });
  combat.spawn(view, 2);
  assert.equal(combat.active().length, 2);
  const types = run(combat, view, 150);
  assert.ok(types.includes('robbed'), `events: ${types.join(',')}`);
  assert.equal(combat.robbed, 1);
  assert.equal(combat.active().length, 0, 'they leave with the loot');
  assert.ok(combat.armour < combat.config.armour);
  assert.equal(combat.downed, false);
  // the share of the coins that is taken is limited
  const combat2 = new Combat({ lethal: false }, shop.weapons);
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

test('speed alone does not save: the pirates keep up with any aircraft, and only a manoeuvre gets it away', () => {
  for (const speed of [55, 130, 250]) {
    // straight ahead, however fast, and climbing as well: caught and shot down
    const combat = new Combat({ enabled: false }, shop.weapons);
    const view = player({ speed, altitude: 1500, agl: 1500 });
    combat.spawn(view, 1);
    let types = [];
    for (let t = 0; t < 400 && !combat.downed; t += 0.05) {
      view.vn = speed;
      view.vd = -20;
      view.north += speed * 0.05;
      view.altitude += 20 * 0.05;
      types = types.concat(combat.update(view, 0.05).map((e) => e.type));
    }
    assert.ok(combat.downed, `${speed} m/s straight: shot down (events: ${[...new Set(types)].join(',')})`);
    assert.ok(!types.includes('gaveUp'));
    // the same aircraft weaving: the pirate spends its rounds and leaves
    const dodge = new Combat({ enabled: false }, shop.weapons);
    const weaving = player({ speed, altitude: 1500, agl: 1500 });
    dodge.spawn(weaving, 1);
    const rate = (9.81 * Math.tan((50 * Math.PI) / 180)) / speed;
    const seen = run(dodge, weaving, 500, (t) => (Math.floor(t / 3) % 2 ? rate : -rate));
    assert.equal(dodge.downed, false, `${speed} m/s weaving: ${dodge.hits} hits of ${dodge.fired}`);
    assert.ok(dodge.fired > 40, 'it did shoot');
    assert.ok(seen.includes('gaveUp'), 'out of rounds or out of patience');
    assert.equal(dodge.pirates.length, 0);
  }
  // with the lever at zero a pirate is only as fast as it is, and a fast aircraft leaves it behind
  const combat = new Combat({ pirateEdge: 0 }, shop.weapons);
  const view = player({ speed: 180 });
  combat.spawn(view, 3);
  const types = run(combat, view, 120);
  assert.ok(types.includes('gaveUp'), `events: ${types.join(',')}`);
  assert.equal(combat.active().length, 0);
  assert.equal(combat.armour, combat.config.armour, 'never in their range');
});

test('a pirate can be fought: after its bursts from behind it overshoots and flies in front of the nose', () => {
  for (const speed of [50, 110, 250]) {
    // the player flies straight and holds the trigger of the cheapest gun
    const combat = new Combat({ enabled: false }, shop.weapons);
    const view = player({ speed, altitude: 1500, agl: 1500 });
    combat.spawn(view, 1);
    const gun = shop.weapons[0];
    let passes = 0;
    let inFront = 0; // seconds the pirate was in front, in range and not shooting
    let firedInPass = 0;
    for (let t = 0; t < 300 && combat.pirates.some((p) => p.down < 0) && !combat.downed; t += 0.05) {
      view.vn = speed;
      view.north += speed * 0.05;
      const before = combat.fired;
      const passing = combat.pirates[0].mode === 'pass';
      for (const e of combat.update(view, 0.05)) if (e.type === 'pass') passes++;
      if (passing) firedInPass += combat.fired - before;
      const p = combat.pirates[0];
      if (p && p.down < 0 && p.mode === 'pass') {
        const ahead = p.north - view.north;
        if (ahead > 60 && ahead < gun.range && Math.abs(p.east - view.east) < 15) inFront += 0.05;
      }
      combat.fire(view, gun.id);
    }
    assert.equal(passes, 1, `${speed} m/s: it overshot`);
    assert.equal(firedInPass, 0, 'a pirate in front of the player does not shoot');
    assert.ok(inFront >= 1, `${speed} m/s: in the sights for ${inFront.toFixed(1)} s`);
    assert.equal(combat.kills, 1, `${speed} m/s: shot down with the ${gun.id}`);
    assert.equal(combat.downed, false);
    assert.ok(combat.armour < combat.config.armour && combat.armour > 0, 'not for free: it had fired its bursts first');
  }
  // without the overshoot (the lever at zero) the pirate never leaves the tail
  const combat = new Combat({ passSeconds: 0, armour: 1e9 }, shop.weapons);
  const view = player({ speed: 55 });
  combat.spawn(view, 1);
  assert.ok(!run(combat, view, 150).includes('pass'));
});

test('giving in: the pirates take the cargo, or coins from an empty hold, and leave without another shot', () => {
  const combat = new Combat({ enabled: false }, shop.weapons);
  const view = player({ speed: 55 });
  assert.equal(combat.surrender(view), null, 'nobody to give in to');
  combat.spawn(view, 3);
  run(combat, view, 20);
  assert.deepEqual(combat.surrender(view), { cargo: true, coins: 0 });
  assert.equal(combat.fighting().length, 0);
  assert.equal(combat.active().length, 3, 'they are still seen flying away');
  const fired = combat.fired;
  const types = run(combat, view, 60);
  assert.equal(combat.fired, fired);
  assert.equal(combat.pirates.length, 0);
  assert.ok(!types.includes('gaveUp'), 'they did not give up: they got what they came for');
  assert.equal(combat.surrender(view), null);
  // an empty hold: they take coins, not more than the limit
  const poor = new Combat({ enabled: false }, shop.weapons);
  const empty = player({ speed: 55, loaded: false, coins: 1000 });
  poor.spawn(empty, 1);
  assert.deepEqual(poor.surrender(empty), { cargo: false, coins: 150 });
  const rich = new Combat({ enabled: false }, shop.weapons);
  rich.spawn(empty, 1);
  assert.equal(rich.surrender({ ...empty, coins: 1e6 }).coins, rich.config.robMax);
});

test('pirate boats go for a craft afloat at sea: they stop it and board it; a dive or a take-off shakes them off', () => {
  // a boat that sails straight on, 9 m/s, with cargo
  const boat = (extra = {}) => player({ altitude: 0, agl: 0, speed: 9, vn: 9, settled: true, zone: 'sea', ...extra });
  // they come by themselves at sea, and only there
  const coming = (view) => {
    const c = new Combat({ quietSeconds: 5 }, shop.weapons);
    const kinds = new Set();
    for (let t = 0; t < 3600; t += 0.1) {
      for (const e of c.update(view, 0.1)) if (e.type === 'attack') kinds.add(e.kind);
      c.pirates.length = 0;
    }
    return [...kinds].join(',');
  };
  assert.equal(coming(boat()), 'sea');
  assert.equal(coming(boat({ zone: 'air' })), '', 'afloat in a port: nobody');
  assert.equal(coming(player({ zone: 'moon', altitude: 30000, agl: 500 })), 'moon');
  assert.equal(coming(player()), 'air');
  // the fight
  const combat = new Combat({ enabled: false }, shop.weapons);
  const view = boat();
  combat.spawn(view, 2, 900, 'sea');
  let events = [];
  for (let t = 0; t < 400 && !combat.downed; t += 0.05) {
    view.north += view.speed * 0.05;
    events = events.concat(combat.update(view, 0.05).map((e) => ({ ...e })));
    for (const p of combat.pirates) assert.equal(p.altitude, 0, 'a boat stays on the water');
  }
  const robbed = events.find((e) => e.type === 'robbed');
  assert.ok(robbed && robbed.boarded && robbed.cargo, `events: ${[...new Set(events.map((e) => e.type))].join(',')}`);
  assert.equal(robbed.coins, 150);
  assert.equal(combat.downed, true, 'the engine is dead');
  assert.ok(!events.some((e) => e.type === 'shotDown'));
  assert.ok(combat.hits < combat.fired * 0.9, `from the waves they miss more: ${combat.hits} of ${combat.fired}`);
  assert.equal(combat.fighting().length, 0);
  // repaired once they are gone
  for (let t = 0; t < 60; t += 0.05) combat.update(view, 0.05);
  assert.equal(combat.downed, false);
  assert.equal(combat.pirates.length, 0);
  // a submarine dives: no hits under the water, and they give up
  const sub = new Combat({ enabled: false }, shop.weapons);
  const deep = boat({ zone: 'under', settled: false, altitude: -15 });
  sub.spawn(deep, 2, 400, 'sea');
  const seen = run(sub, deep, 60);
  assert.equal(sub.fired, 0);
  assert.ok(seen.includes('gaveUp'));
  assert.equal(sub.fighting().length, 0);
  // a seaplane takes off: the boats stay on the water and are left behind
  const air = new Combat({ enabled: false }, shop.weapons);
  const plane = player({ speed: 60, zone: 'air', altitude: 300, agl: 300 });
  air.spawn(plane, 2, 400, 'sea');
  run(air, plane, 60);
  assert.equal(air.hits, 0);
  assert.equal(air.fighting().length, 0);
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
  // saved in the middle of the shooting, with bullets in the air
  for (let i = 0; i < 80 && !a.shots.length; i++) run(a, view, 1);
  assert.ok(a.shots.length > 0);
  const saved = JSON.parse(JSON.stringify(a.serialize()));
  const viewB = { ...view };
  const b = new Combat({}, shop.weapons);
  b.restore(saved);
  run(a, view, 20);
  run(b, viewB, 20);
  assert.deepEqual(b.serialize(), a.serialize());
  assert.ok(a.hits > 0 && b.hits === a.hits);
});
