import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { Economy, Residents, residentPlaces } from '../src/index.js';

const economyDef = readJson('data/economy.json');
const residentsDef = readJson('data/residents.json');
const world = readJson('data/worlds/archipelago.json');
const where = residentPlaces(world, economyDef);

const create = (config = {}, coins = 1000) => {
  const wallet = { coins };
  const economy = new Economy(economyDef, wallet);
  const residents = new Residents({ ...residentsDef, config: { ...(residentsDef.config || {}), ...config } }, economy, where);
  return { wallet, economy, residents };
};
const run = (w, seconds, dt = 0.5) => {
  for (let t = 0; t < seconds; t += dt) {
    w.economy.tick(dt);
    w.residents.tick(dt);
  }
};

test('accounts: somebody else trades with a wallet, a hold and books of their own', () => {
  const { wallet, economy } = create();
  const other = economy.account('somebody', 500);
  assert.equal(economy.account('somebody', 9999), other, 'the account is opened once');
  const before = economy.price('home', 'fish');
  assert.equal(economy.buy('home', 'fish', 100, 300, other), '');
  assert.equal(wallet.coins, 1000, 'the coins of the player are not touched');
  assert.deepEqual(economy.hold, {}, 'the hold of the player is not touched');
  assert.equal(economy.holdMass(other), 100);
  assert.ok(other.wallet.coins < 500);
  assert.ok(economy.price('home', 'fish') > before, 'the price is common: it went up for the player too');
  assert.match(economy.buy('home', 'fish', 250, 300, other), /влезет ещё 200/);
  assert.match(economy.buy('home', 'pearls', 200, 300, other), /не хватает/);
  assert.equal(economy.sell('dunes', 'fish', 100, other), '');
  assert.ok(other.ledger.trade > 0, 'the profit is in the books of the account');
  assert.equal(economy.ledger.trade, 0, '... and not in the books of the player');
  assert.equal(economy.lastSale, undefined, 'the last sale of the player is his own');
  // a saved game keeps the accounts
  const copy = new Economy(economyDef, { coins: 0 });
  copy.restore(economy.serialize());
  assert.deepEqual(copy.account('somebody').wallet, other.wallet);
  assert.deepEqual(copy.account('somebody').ledger, other.ledger);
  economy.reset();
  assert.equal(economy.accounts.size, 0);
});

test('residents: the file is consistent with the markets', () => {
  const ids = new Set();
  for (const d of residentsDef.traders) {
    assert.ok(!ids.has(d.id), `trader ${d.id} is listed once`);
    ids.add(d.id);
    assert.ok(d.name && d.capacity > 0 && d.speed > 0, `trader ${d.id} has a name, a hold and a speed`);
    assert.ok(where.places[d.home]?.[d.kind], `trader ${d.id} can stop at home`);
  }
  // both kinds of traders have somewhere to go; the Moon is too far for them
  const { residents } = create();
  for (const kind of ['plane', 'boat']) assert.ok(economyDef.markets.filter((m) => residents._reach(kind, m.id)).length >= 5, kind);
  assert.equal(residents._reach('plane', 'moon'), false);
});

test('residents: traders carry goods, earn and move the prices without touching the player', () => {
  const w = create();
  run(w, 3600);
  const views = w.residents.view().filter((v) => v.active);
  assert.equal(views.length, residentsDef.traders.length);
  assert.ok(Object.keys(w.economy.glut).length > 3, 'prices have moved at several markets');
  assert.ok(views.filter((v) => v.trips >= 2).length >= 6, 'almost everybody has made a few trips');
  assert.ok(views.reduce((sum, v) => sum + v.profit, 0) > 1000, 'the traders earn');
  assert.ok(w.residents.news.length > 0 && w.residents.news.length <= 8);
  for (const n of w.residents.news) assert.ok(n.kg > 0 && n.coins > 0 && w.economy.marketById.has(n.market), 'a deal is a real one');
  assert.equal(w.wallet.coins, 1000);
  assert.deepEqual(w.economy.hold, {});
  assert.equal(w.economy.ledger.trade, 0);
  for (const d of residentsDef.traders) {
    const account = w.economy.account('trader:' + d.id);
    assert.ok(account.wallet.coins >= 0, `${d.id} never owes`);
    assert.ok(w.economy.holdMass(account) <= d.capacity + 1e-6, `${d.id} never carries more than the hold takes`);
  }
});

test('residents: the player still has a route worth flying', () => {
  const calm = create({ count: 0 });
  const busy = create();
  let calmSum = 0;
  let busySum = 0;
  for (let i = 0; i < 240; i++) {
    run(calm, 30, 1);
    run(busy, 30, 1);
    calmSum += calm.economy.routes(1)[0].margin;
    busySum += busy.economy.routes(1)[0]?.margin || 0;
  }
  assert.deepEqual(calm.economy.glut, {}, 'nobody at work: the prices stand still');
  const share = busySum / calmSum;
  assert.ok(share > 0.6 && share < 0.99, `the traders take some of the profit, not all of it (left: ${share.toFixed(2)})`);
});

test('residents: the same start gives the same story, and a saved game continues it', () => {
  const a = create();
  const b = create();
  run(a, 1500);
  run(b, 1500);
  assert.deepEqual(a.residents.serialize(), b.residents.serialize());
  assert.deepEqual(a.economy.serialize(), b.economy.serialize());
  // saved in the middle and loaded into a fresh game
  const c = create();
  c.economy.restore(JSON.parse(JSON.stringify(a.economy.serialize())));
  c.residents.restore(JSON.parse(JSON.stringify(a.residents.serialize())));
  run(a, 1500);
  run(c, 1500);
  assert.deepEqual(c.residents.serialize(), a.residents.serialize());
  assert.deepEqual(c.economy.serialize(), a.economy.serialize());
  // a save from a game without residents is fine
  c.residents.restore(null);
  assert.equal(c.residents.t, 0);
  // a trader on the way to a market that is gone starts over at home
  const data = a.residents.serialize();
  data.traders[0].phase = 'travel';
  data.traders[0].from = 'home';
  data.traders[0].to = 'nowhere';
  c.residents.restore(data);
  assert.equal(c.residents.traders[0].phase, 'rest');
  assert.equal(c.residents.traders[0].at, residentsDef.traders[0].home);
});

test('residents: planes climb and come down, boats stay on the water and go around the islands', () => {
  const w = create({ restSeconds: 20 });
  const seen = { plane: 0, boat: 0 };
  let highest = 0;
  for (let i = 0; i < 2400; i++) {
    run(w, 3, 1);
    for (const v of w.residents.view()) {
      if (!v.active || v.phase !== 'travel') continue;
      seen[v.kind]++;
      assert.ok(Number.isFinite(v.north) && Number.isFinite(v.east) && Number.isFinite(v.heading));
      if (v.kind === 'plane') {
        highest = Math.max(highest, v.altitude);
        const low = Math.min(where.places[v.from].plane.alt, where.places[v.to].plane.alt);
        assert.ok(v.altitude >= low - 1e-6, 'a plane is never below both airfields');
        continue;
      }
      assert.equal(v.altitude, 0);
      // deep inside the circle of an island a boat is only next to its own pier
      for (const o of where.obstacles) {
        const inside = o.radius - Math.hypot(v.north - o.north, v.east - o.east);
        if (inside < o.radius * 0.1) continue;
        const pier = [where.places[v.from].boat, where.places[v.to].boat].some(
          (p) => Math.hypot(p.north - o.north, p.east - o.east) < o.radius && Math.hypot(p.north - v.north, p.east - v.east) < o.radius,
        );
        assert.ok(pier, `the boat of ${v.name} sails across an island at ${Math.round(v.north)}, ${Math.round(v.east)}`);
      }
    }
  }
  assert.ok(seen.plane > 100 && seen.boat > 100, 'both kinds have been under way');
  assert.ok(highest > 400, 'planes cruise high');
});

test('residents: the levers work', () => {
  const none = create({ count: 0 });
  run(none, 600);
  assert.deepEqual(none.economy.glut, {});
  assert.equal(none.residents.view().filter((v) => v.active).length, 0);
  const few = create({ count: 3 });
  run(few, 600);
  assert.equal(few.residents.view().filter((v) => v.active).length, 3);
  // traders who want a huge margin stay at home with their coins
  const greedy = create({ minMargin: 50 });
  run(greedy, 1800);
  assert.deepEqual(greedy.economy.glut, {});
  for (const d of residentsDef.traders) assert.equal(greedy.economy.account('trader:' + d.id).wallet.coins, greedy.residents.config.startCoins);
  // small holds move the prices less
  const small = create({ capacityFactor: 0.25 });
  const usual = create();
  run(small, 3600);
  run(usual, 3600);
  const pushed = (w) => Object.values(w.economy.glut).reduce((sum, kg) => sum + Math.abs(kg), 0);
  assert.ok(pushed(small) < pushed(usual));
});
