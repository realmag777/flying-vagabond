import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { Economy, MAX_LAYERS } from '../src/index.js';

const def = readJson('data/economy.json');
const world = readJson('data/worlds/archipelago.json');
const create = (coins = 1000) => {
  const wallet = { coins };
  return { wallet, eco: new Economy(def, wallet) };
};

test('the economy file is consistent with the world', () => {
  const airfields = new Set(world.islands.flatMap((i) => (i.airfields || []).map((a) => a.id)));
  const islands = new Set(world.islands.map((i) => i.id));
  const goods = new Set(def.goods.map((g) => g.id));
  assert.equal(goods.size, def.goods.length, 'good ids are unique');
  for (const m of def.markets) {
    if (m.airfield) assert.ok(airfields.has(m.airfield), `market ${m.id}: airfield ${m.airfield} exists`);
    else assert.ok(m.port && islands.has(m.island), `market ${m.id}: without an airfield it has a pier and an island`);
    if (m.port) assert.ok(Number.isFinite(m.port.north) && Number.isFinite(m.port.east), `market ${m.id}: the pier has a place`);
    assert.ok(Object.keys(m.levels).length >= 6, `market ${m.id} trades enough goods`);
  }
  for (const q of def.quarries) {
    assert.ok(islands.has(q.island), `quarry ${q.id}: island exists`);
    assert.equal(def.markets.find((m) => m.id === q.market).airfield.startsWith(q.island), true, `quarry ${q.id} is on the island of its market`);
    assert.ok(def.goods.find((g) => g.id === q.good).ore, `quarry ${q.id} gives an ore`);
  }
  // every good is cheap somewhere and dear somewhere else: there is always a route worth flying
  for (const g of def.goods) {
    const levels = def.markets.map((m) => m.levels[g.id]).filter((l) => l !== undefined);
    assert.ok(levels.length >= 2, `${g.id} is traded at two markets at least`);
    assert.ok(Math.max(...levels) / Math.min(...levels) >= 1.4, `${g.id}: the dearest market pays 1.4 times the cheapest at least`);
  }
});

test('buying where a good is made and selling where it is wanted brings a profit', () => {
  const { eco, wallet } = create(1000);
  assert.equal(eco.buy('home', 'fish', 100, 120), '');
  assert.equal(eco.holdMass(), 100);
  const spent = 1000 - wallet.coins;
  assert.ok(spent > 60 && spent < 90, `100 kg of fish at home cost ${spent}`);
  assert.equal(eco.sell('dunes', 'fish', 100), '');
  assert.equal(eco.holdMass(), 0);
  const profit = wallet.coins - 1000;
  assert.ok(profit > 40, `profit ${profit} coins`);
  assert.equal(Math.round(eco.ledger.trade), profit, 'the books show the profit as trade');
});

test('buying and selling at the same market always loses, in one go or in pieces', () => {
  for (const pieces of [1, 4, 20]) {
    const { eco, wallet } = create(5000);
    for (let i = 0; i < pieces; i++) assert.equal(eco.buy('skyhaven', 'tools', 200 / pieces, 400), '');
    for (let i = 0; i < pieces; i++) assert.equal(eco.sell('skyhaven', 'tools', 200 / pieces), '');
    assert.ok(wallet.coins < 5000, `${pieces} pieces: ${wallet.coins} coins left of 5000`);
    assert.ok(wallet.coins > 5000 * 0.85, 'but the loss is the spread, not a robbery');
  }
});

test('a flooded market pays less, and the price comes back with time', () => {
  const { eco } = create(100000);
  const normal = eco.price('dunes', 'fish');
  eco.buy('home', 'fish', 400, 400);
  eco.sell('dunes', 'fish', 400);
  const flooded = eco.price('dunes', 'fish');
  assert.ok(flooded < normal * 0.75, `price fell from ${normal.toFixed(2)} to ${flooded.toFixed(2)}`);
  assert.ok(flooded >= normal * eco.config.floor - 1e-9, 'never below the floor');
  // the source got dearer
  assert.ok(eco.price('home', 'fish') > def.goods.find((g) => g.id === 'fish').price * 0.6);
  for (let i = 0; i < 60; i++) eco.tick(60);
  assert.ok(Math.abs(eco.price('dunes', 'fish') - normal) < normal * 0.02, 'an hour later the price is back');
});

test('the hold has a limit, the wallet has a bottom, a market trades only its goods', () => {
  const { eco, wallet } = create(50);
  assert.match(eco.buy('home', 'fish', 200, 120), /влезет/);
  assert.match(eco.buy('home', 'pearls', 50, 120), /не хватает/);
  assert.match(eco.buy('aerie', 'pearls', 1, 120), /не торгуют/);
  assert.match(eco.sell('home', 'fish', 10), /нечего/);
  assert.equal(wallet.coins, 50);
  const can = eco.affordable('home', 'fish', 120);
  assert.ok(can > 60 && can <= 120, `50 coins buy ${can} kg of fish`);
  assert.equal(eco.buy('home', 'fish', can, 120), '');
  assert.ok(wallet.coins >= 0 && wallet.coins < 2);
});

test('pirates take the whole hold, and the books remember the loss', () => {
  const { eco } = create(1000);
  eco.buy('lagoon', 'pearls', 20, 100);
  const lost = eco.rob();
  assert.equal(lost.kg, 20);
  assert.ok(lost.paid > 150);
  assert.equal(eco.holdMass(), 0);
  assert.ok(eco.ledger.trade < -150);
});

test('a quarry: buy it, dig every heap, carry the ore to the store, load it, sell it', () => {
  const { eco, wallet } = create(2000);
  const q = def.quarries.find((x) => x.id === 'home-iron');
  assert.match(eco.buyLayer(q.id), /не куплен/);
  assert.equal(eco.dig(q.id, 0, 1), 0, 'a quarry that is not owned gives nothing');
  assert.equal(eco.buyQuarry(q.id), '');
  assert.equal(wallet.coins, 2000 - q.price);
  assert.match(eco.buyQuarry(q.id), /уже твой/);
  const total = eco.quarryState(q.id).total;
  assert.equal(total, q.rows * q.cols * q.orePerCell);

  let trips = 0;
  let heapEvents = 0;
  let seconds = 0;
  for (let index = 0; index < q.rows * q.cols; index++) {
    while (eco.quarryState(q.id).heaps[index] > 0) {
      const dug = eco.dig(q.id, index, 0.1);
      seconds += 0.1;
      if (dug === 0) {
        // the truck is full: to the store and back
        assert.ok(eco.truckLoad(q.id) >= eco.config.truckCapacity - 0.5);
        assert.ok(eco.unloadTruck(q.id) > 0);
        trips++;
      }
    }
  }
  eco.unloadTruck(q.id);
  for (const e of eco.events) if (e.type === 'heap') heapEvents++;
  assert.equal(heapEvents, q.rows * q.cols, 'every heap rings once');
  assert.ok(trips >= 7 && trips <= 10, `${trips} trips of the truck`);
  assert.ok(seconds > 100 && seconds < 140, `${seconds.toFixed(0)} s of digging`);
  const list = eco.quarryList().find((x) => x.id === q.id);
  assert.equal(list.done, true);
  assert.equal(Math.round(list.progress * 100), 100);
  assert.ok(Math.abs(list.store - total) < 1e-6, 'all the ore is in the store');
  const layerDone = eco.events.filter((e) => e.type === 'layer');
  assert.equal(layerDone.length, 1, 'the layer is celebrated once');
  assert.equal(wallet.coins, 2000 - q.price + layerDone[0].bonus);

  // the store loads the hold for free; own ore is "mining" in the books
  const before = wallet.coins;
  assert.equal(eco.loadFromStore(q.id, 9999, 400), '');
  assert.equal(eco.holdMass(), 400);
  assert.equal(wallet.coins, before);
  assert.equal(eco.sell('skyhaven', 'iron', 400), '');
  assert.ok(wallet.coins - before > 500, `400 kg of iron brought ${wallet.coins - before}`);
  assert.equal(Math.round(eco.ledger.trade), 0);
  assert.ok(eco.ledger.mining > 500);
});

test('a worked-out layer can be followed by a deeper and richer one, up to the last', () => {
  const { eco, wallet } = create(100000);
  const q = def.quarries.find((x) => x.id === 'crown-crystal');
  eco.buyQuarry(q.id);
  assert.match(eco.buyLayer(q.id), /сначала выработай/);
  const workOut = () => {
    for (let index = 0; index < q.rows * q.cols; index++) {
      while (eco.quarryState(q.id).heaps[index] > 0) if (eco.dig(q.id, index, 1) === 0) eco.unloadTruck(q.id);
    }
    eco.unloadTruck(q.id);
  };
  let previous = 0;
  for (let layer = 1; layer <= MAX_LAYERS; layer++) {
    assert.equal(eco.quarryState(q.id).layer, layer);
    assert.ok(eco.quarryState(q.id).total > previous, 'a deeper layer is richer');
    previous = eco.quarryState(q.id).total;
    workOut();
    if (layer < MAX_LAYERS) {
      const coins = wallet.coins;
      const price = eco.layerPrice(q.id);
      assert.equal(eco.buyLayer(q.id), '');
      assert.equal(wallet.coins, coins - price);
    }
  }
  assert.match(eco.buyLayer(q.id), /некуда/);
  assert.equal(eco.layerPrice(q.id), null);
  // the store kept the ore of every layer
  assert.ok(eco.quarryState(q.id).store > previous * 2);
});

test('the last crumbs of a heap are swept up at once', () => {
  const { eco } = create(5000);
  eco.buyQuarry('home-iron');
  const heap = eco.quarryState('home-iron').heaps[3];
  // dig all but two kilograms, then one short touch finishes the heap
  eco.dig('home-iron', 3, (heap - 5) / eco.config.digRate);
  assert.ok(eco.quarryState('home-iron').heaps[3] > 0);
  eco.dig('home-iron', 3, 0.1);
  assert.equal(eco.quarryState('home-iron').heaps[3], 0);
});

test('the state survives a saved game', () => {
  const { eco, wallet } = create(9000);
  eco.buy('home', 'timber', 50, 200);
  eco.buyQuarry('home-iron');
  eco.dig('home-iron', 0, 2);
  eco.sell('ember', 'timber', 20);
  const saved = JSON.parse(JSON.stringify(eco.serialize()));
  const copy = new Economy(def, wallet);
  copy.restore(saved);
  assert.deepEqual(copy.serialize(), eco.serialize());
  assert.equal(copy.price('ember', 'timber'), eco.price('ember', 'timber'));
  assert.deepEqual(copy.quarryList(), eco.quarryList());
  copy.restore(null);
  assert.equal(copy.holdMass(), 0);
});

test('the price table and the market screen name the good routes', () => {
  const { eco } = create(100);
  const table = eco.priceTable();
  assert.equal(table.length, def.goods.length);
  assert.equal(table[0].prices.length, def.markets.length);
  const quote = eco.quote('home');
  const fish = quote.find((x) => x.good === 'fish');
  assert.equal(fish.kind, 'cheap');
  assert.ok(fish.buy > fish.sell);
  assert.ok(fish.best && fish.best.price > fish.buy, 'fish from home sells dearer somewhere');
  assert.equal(quote.find((x) => x.good === 'moonstone').cheapest.name, def.markets.find((m) => m.id === 'moon').name);
});

test('a market takes less of a dear good than of a cheap one before its price gives way', async () => {
  const { bestTrips, oreRuns } = await import('../../../tools/economy/loops.mjs');
  const def = readJson('data/economy.json');
  assert.ok(def.config.valueDepth > 0, 'the game uses it');
  const eco = new Economy(def, { coins: 100000 });
  assert.ok(eco.depthOf('lagoon', 'pearls') < eco.depthOf('lagoon', 'fish') / 2, 'pearls are a narrow market, fish a wide one');
  assert.ok(
    eco.depthOf('lagoon', 'fish') <= eco.marketById.get('lagoon').depth * eco.config.depthMax ||
      eco.depthOf('lagoon', 'fish') <= eco.config.depth * eco.config.depthMax,
  );
  // the same number of kilograms moves the price of the dear good further
  const rise = (good) => {
    const e = new Economy(def, { coins: 100000 });
    const before = e.buyPrice('lagoon', good);
    assert.equal(e.buy('lagoon', good, 150, 400), '');
    return e.buyPrice('lagoon', good) / before;
  };
  assert.ok(rise('pearls') > rise('fish') + 0.1, `150 kg: pearls x${rise('pearls').toFixed(2)}, fish x${rise('fish').toFixed(2)}`);
  // with the lever at zero every good has the same depth, as before
  const flat = new Economy({ ...def, config: { ...def.config, valueDepth: 0 } }, { coins: 0 });
  assert.equal(flat.depthOf('lagoon', 'pearls'), flat.depthOf('lagoon', 'fish'));
  // what it is for: no single good is worth several times the next best trip, and a hold of ore is
  // worth about as much as the best trade
  const trips = bestTrips(def, { capacity: 400, coins: 1500 });
  const best = {};
  for (const t of trips) if (!(t.good in best)) best[t.good] = t.profit;
  const ranked = Object.values(best).sort((a, b) => b - a);
  assert.ok(ranked[0] < ranked[1] * 1.8, `the best good brings ${ranked[0]}, the next ${ranked[1]}`);
  const old = bestTrips({ ...def, config: { ...def.config, valueDepth: 0 } }, { capacity: 400, coins: 6000 });
  assert.ok(old[0].good === 'pearls' && old[0].profit > trips[0].profit * 2, 'without it a hold of pearls beat everything');
  const iron = oreRuns(def).find((o) => o.good === 'iron');
  assert.ok(
    iron.best.coins * 0.7 > ranked[0] * 0.6,
    `a hold of iron after the wage brings ${Math.round(iron.best.coins * 0.7)}, the best trade ${ranked[0]}`,
  );
});
