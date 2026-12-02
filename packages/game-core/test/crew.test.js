import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { Economy, Crew } from '../src/index.js';

const def = readJson('data/economy.json');
const world = readJson('data/worlds/archipelago.json');

function start(coins = 5000, config = {}) {
  const wallet = { coins };
  const eco = new Economy(def, wallet);
  const crew = new Crew(eco, world.islands, { pace: 1, storeLimit: 0, ...config });
  return { wallet, eco, crew };
}

// Runs the crew until `until()` says so or the time is out; returns the seconds it took.
function run(crew, until, limit = 4000, dt = 1 / 30) {
  let seconds = 0;
  while (!until() && seconds < limit) {
    crew.tick(dt);
    seconds += dt;
  }
  return seconds;
}

test('every quarry of the file has a layout, and only an owned quarry has a truck and can have a driver', () => {
  const { eco, crew } = start();
  for (const q of def.quarries) assert.ok(crew.layout(q.id), `${q.id} has a layout`);
  assert.equal(crew.truck('home-iron'), null);
  assert.equal(crew.hire('home-iron'), 'карьер не куплен');
  assert.equal(crew.info('home-iron').hired, false);
  assert.equal(eco.buyQuarry('home-iron'), '');
  const truck = crew.truck('home-iron');
  const spawn = crew.layout('home-iron').spawn;
  assert.ok(truck && truck.north === spawn.north && truck.east === spawn.east, 'the truck waits at its parking place');
  assert.equal(crew.hire('home-iron'), '');
  assert.equal(crew.hire('home-iron'), 'водитель уже работает');
  assert.equal(crew.dismiss('home-iron'), '');
  assert.equal(crew.dismiss('home-iron'), 'водителя здесь нет');
});

test('a hired driver works a whole layer out, is paid for every load, and the story repeats exactly', () => {
  const story = () => {
    const { wallet, eco, crew } = start();
    eco.buyQuarry('home-iron');
    crew.hire('home-iron');
    const q = eco.quarryById.get('home-iron');
    const seconds = run(crew, () => crew.info('home-iron').status === 'done' && Math.abs(crew.truck('home-iron').speed) < 0.01);
    return {
      seconds,
      coins: wallet.coins,
      info: crew.info('home-iron'),
      state: eco.quarryState(q.id),
      truck: crew.truck(q.id).serialize(),
      eco,
      crew,
      q,
    };
  };
  const a = story();
  const total = a.q.rows * a.q.cols * a.q.orePerCell;
  assert.ok(Math.abs(a.state.store - total) < 1e-6, 'all the ore is in the store');
  assert.equal(a.eco.truckLoad(a.q.id), 0);
  assert.ok(a.seconds > 180 && a.seconds < 1200, `${Math.round(a.seconds)} s for the layer`);
  assert.ok(a.info.loads >= 9 && a.info.loads <= 12, `${a.info.loads} loads`);
  assert.ok(Math.abs(a.info.brought - total) < 1e-6);
  // the wage: the share of the normal price of the ore, rounded up for every load
  const price = a.eco.goodById.get(a.q.good).price;
  const fair = total * price * a.crew.config.wageShare;
  assert.ok(a.info.paid >= fair && a.info.paid <= fair + a.info.loads, `paid ${a.info.paid}, the share is ${fair.toFixed(1)}`);
  // the wallet: the quarry, the wage, the bonus of the layer; the books say the same
  const bonus = a.eco.config.layerBonus;
  assert.equal(a.coins, 5000 - a.q.price - a.info.paid + bonus);
  assert.equal(a.eco.ledger.mining, bonus - a.info.paid);
  // the truck is back at its place
  const spawn = a.crew.layout(a.q.id).spawn;
  assert.ok(Math.hypot(a.truck.north - spawn.north, a.truck.east - spawn.east) < 4, 'parked by the store');
  // what the digging said was taken away, only the finished layer is news
  assert.equal(a.eco.events.length, 0);
  assert.deepEqual(
    a.crew.events.map((e) => e.type),
    ['layer'],
  );
  const b = story();
  assert.equal(b.seconds, a.seconds);
  assert.deepEqual(b.truck, a.truck);
  assert.equal(b.coins, a.coins);
  console.log(
    `      a hired driver works the first layer of "${a.q.name}" out in ${Math.round(a.seconds)} s, ${a.info.loads} loads, ${a.info.paid} coins`,
  );
});

test('the pace only stretches the time: the same loads, the same wage', () => {
  const at = (pace) => {
    const { eco, crew } = start(5000, { pace });
    eco.buyQuarry('home-iron');
    crew.hire('home-iron');
    const seconds = run(crew, () => crew.info('home-iron').status === 'done', 9000);
    return { seconds, info: crew.info('home-iron') };
  };
  const fast = at(1);
  const slow = at(0.5);
  assert.equal(slow.info.loads, fast.info.loads);
  assert.equal(slow.info.paid, fast.info.paid);
  assert.ok(Math.abs(slow.seconds / fast.seconds - 2) < 0.02, `half the pace takes ${(slow.seconds / fast.seconds).toFixed(2)} times longer`);
});

test('the coarse step of a hired truck gives nearly the same work as the step of the player', () => {
  const at = (step) => {
    const { eco, crew } = start(5000, { step });
    eco.buyQuarry('home-iron');
    crew.hire('home-iron');
    const seconds = run(crew, () => crew.info('home-iron').status === 'done', 4000, 1 / 60);
    return { seconds, loads: crew.info('home-iron').loads };
  };
  const fine = at(1 / 60);
  const coarse = at(1 / 20);
  assert.ok(Math.abs(coarse.seconds / fine.seconds - 1) < 0.1, `1/20 s: ${Math.round(coarse.seconds)} s, 1/60 s: ${Math.round(fine.seconds)} s`);
  assert.ok(Math.abs(coarse.loads - fine.loads) <= 1);
});

test('every quarry of the file can be worked out by a hired driver', () => {
  for (const q of def.quarries) {
    const { eco, crew } = start(100000);
    assert.equal(eco.buyQuarry(q.id), '');
    crew.hire(q.id);
    const seconds = run(crew, () => crew.info(q.id).status === 'done', 6000);
    assert.equal(eco.quarryLeft(q.id), 0, `${q.id}: the layer is worked out`);
    assert.equal(eco.truckLoad(q.id), 0, `${q.id}: the last load reached the store`);
    console.log(`      ${q.id}: ${Math.round(seconds)} s, ${crew.info(q.id).loads} loads, ${crew.info(q.id).paid} coins of wage`);
  }
});

test('a driver who cannot be paid waits with a full truck, and goes on when the coins come', () => {
  const { wallet, eco, crew } = start(1200);
  eco.buyQuarry('home-iron'); // the wallet is empty now
  crew.hire('home-iron');
  run(crew, () => crew.info('home-iron').status === 'unpaid', 600);
  assert.equal(crew.info('home-iron').status, 'unpaid');
  const load = eco.truckLoad('home-iron');
  assert.ok(load >= eco.config.truckCapacity - 0.5);
  run(crew, () => false, 60);
  assert.equal(eco.quarryState('home-iron').store, 0, 'nothing is tipped for nothing');
  assert.equal(wallet.coins, 0);
  assert.deepEqual(
    crew.events.map((e) => e.type),
    ['unpaid'],
  );
  wallet.coins = 500;
  run(crew, () => eco.quarryState('home-iron').store > 0, 300);
  assert.ok(Math.abs(eco.quarryState('home-iron').store - load) < 1e-6);
  assert.equal(wallet.coins, 500 - crew.wage('home-iron', load));
});

test('a full store stops the driver until the ore is taken away', () => {
  const { eco, crew } = start(5000, { storeLimit: 1000 });
  eco.buyQuarry('home-iron');
  crew.hire('home-iron');
  run(crew, () => crew.info('home-iron').status === 'full', 1500);
  assert.equal(crew.info('home-iron').status, 'full');
  const store = eco.quarryState('home-iron').store;
  assert.ok(store <= 1000 && store > 1000 - eco.config.truckCapacity, `${store} kg in the store`);
  run(crew, () => false, 60);
  assert.equal(eco.quarryState('home-iron').store, store);
  assert.equal(eco.loadFromStore('home-iron', 600, 600), '');
  run(crew, () => eco.quarryState('home-iron').store > store - 600 + 1, 300);
  assert.ok(eco.quarryState('home-iron').store > store - 600 + 1, 'the driver went on');
});

test('the player at the wheel stops the hired driver; a dismissed driver stops too', () => {
  const { eco, crew } = start();
  eco.buyQuarry('home-iron');
  crew.hire('home-iron');
  run(crew, () => eco.truckLoad('home-iron') > 100, 300);
  crew.setDriven('home-iron');
  assert.equal(crew.info('home-iron').status, 'driven');
  const before = { ...crew.truck('home-iron').serialize(), kg: eco.truckLoad('home-iron') };
  run(crew, () => false, 30);
  assert.deepEqual({ ...crew.truck('home-iron').serialize(), kg: eco.truckLoad('home-iron') }, before);
  crew.setDriven(null);
  run(crew, () => false, 10);
  assert.ok(eco.truckLoad('home-iron') > before.kg, 'the driver is back at work');
  crew.dismiss('home-iron');
  const left = eco.quarryLeft('home-iron');
  run(crew, () => false, 30);
  assert.equal(eco.quarryLeft('home-iron'), left);
});

test('a save in the middle of the work continues the same story', () => {
  const { eco, crew } = start();
  eco.buyQuarry('home-iron');
  eco.buyQuarry('ember-sulfur');
  crew.hire('home-iron');
  run(crew, () => false, 200);
  const saved = JSON.parse(JSON.stringify({ economy: eco.serialize(), crew: crew.serialize(), coins: eco.wallet.coins }));
  run(crew, () => false, 150);
  const end = { economy: eco.serialize(), crew: crew.serialize(), coins: eco.wallet.coins };

  const copy = start(saved.coins);
  copy.eco.restore(saved.economy);
  copy.crew.restore(saved.crew);
  assert.equal(copy.crew.info('home-iron').hired, true);
  assert.equal(copy.crew.info('ember-sulfur').hired, false);
  run(copy.crew, () => false, 150);
  assert.deepEqual({ economy: copy.eco.serialize(), crew: copy.crew.serialize(), coins: copy.wallet.coins }, end);
});

test('an old save with one truck for all the quarries keeps its load', () => {
  const { eco } = start();
  eco.buyQuarry('home-iron');
  const old = eco.serialize();
  delete old.owned['home-iron'].truckKg;
  old.truck = { quarry: 'home-iron', kg: 250 };
  eco.restore(old);
  assert.equal(eco.truckLoad('home-iron'), 250);
  assert.equal(eco.unloadTruck('home-iron'), 250);
});

test('a new layer keeps the hired driver: he goes on by himself', () => {
  const { eco, crew } = start(20000);
  eco.buyQuarry('home-iron');
  crew.hire('home-iron');
  run(crew, () => crew.info('home-iron').status === 'done');
  assert.equal(eco.buyLayer('home-iron'), '');
  run(crew, () => eco.quarryLeft('home-iron') < eco.quarryState('home-iron').total - 500, 600);
  assert.ok(eco.quarryLeft('home-iron') < eco.quarryState('home-iron').total - 500, 'the second layer is being dug');
});
