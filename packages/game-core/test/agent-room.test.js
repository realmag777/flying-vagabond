import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { career } from '../../../tools/agent/stats.mjs';
import { AgentRoom, AgentWorld, Economy } from '../src/index.js';

const data = { economy: readJson('data/economy.json'), residents: readJson('data/residents.json'), world: readJson('data/worlds/archipelago.json') };
const WAGE = 192; // a truckload of iron: 400 kg x 1.6 coins x 30%, rounded up

test('a room: the world waits for every player, and goes on only as far as the first one to become free', () => {
  const room = new AgentRoom(data, { hours: 1 });
  assert.ok(room.join('ann'));
  assert.ok(room.join('bob'));
  assert.equal(room.join('ann'), null, 'a name is taken once');
  // ann flies, bob is still thinking: nothing moves
  assert.deepEqual(room.act('ann', 'fly', { market: 'shoal' }), { ok: true, pending: true });
  assert.equal(room.ready(), false);
  assert.deepEqual(room.step(), []);
  assert.equal(room.t, 0);
  assert.match(room.act('ann', 'buy', { good: 'fish', kg: 10 }).error, /you are busy/);
  // bob waits longer than ann flies: the world runs to ann's arrival and stops for her move
  room.act('bob', 'wait', { minutes: 10 });
  const first = room.step();
  assert.deepEqual(
    first.map((a) => a.name),
    ['ann'],
  );
  assert.equal(first[0].result.at, 'shoal');
  assert.ok(Math.abs(room.t - room.flightSeconds('home', 'shoal')) < 1.5);
  assert.equal(room.ready(), false, "it is ann's move again");
  // ann waits past bob: now bob's wait ends first
  room.act('ann', 'wait', { minutes: 30 });
  const second = room.step();
  assert.deepEqual(
    second.map((a) => a.name),
    ['bob'],
  );
  assert.ok(Math.abs(room.t - 600) < 1.5);
});

test('a room: the players share the prices, each has its own coins and hold, and they see each other', () => {
  const room = new AgentRoom(data, { hours: 1 });
  room.join('ann');
  room.join('bob');
  const before = room.act('bob', 'prices').goods.find((g) => g.good === 'pearls').buy;
  const bought = room.act('ann', 'buy', { good: 'pearls', kg: 60 });
  assert.ok(bought.ok && bought.coins < 1500);
  const after = room.act('bob', 'prices').goods.find((g) => g.good === 'pearls').buy;
  assert.ok(after > before, `ann's purchase raised the price bob sees: ${before} -> ${after}`);
  assert.equal(room.act('bob', 'look').coins, 1500, "bob's wallet is his own");
  assert.equal(room.act('bob', 'look').hold.length, 0);
  const seen = room.act('bob', 'neighbours');
  assert.equal(seen.players.length, 1);
  assert.equal(seen.players[0].player, 'ann');
  assert.match(seen.players[0].cargo, /60 kg of pearls/);
  assert.ok(seen.residents.length >= 5, 'the resident traders are there too');
  assert.match(room.act('bob', 'sell', { good: 'pearls', kg: 5 }).error, /no pearls in the hold/);
  assert.match(room.act('nobody', 'look').error, /no player/);
});

test('a room: the game ends for everybody at the same moment; a flight that cannot arrive keeps its cargo; the same moves give the same game', () => {
  const play = () => {
    // a quarter of an hour: ann flies and then waits to the end, bob waits eleven minutes and then
    // takes off for a market more than four minutes away
    const room = new AgentRoom(data, { hours: 0.25 });
    room.join('ann');
    room.join('bob');
    room.act('ann', 'buy', { good: 'fish', kg: 300 });
    room.act('ann', 'fly', { market: 'skyhaven' });
    room.act('bob', 'wait', { minutes: 11 });
    room.step(); // ann lands
    room.act('ann', 'sell', { good: 'fish', kg: 300 });
    room.act('ann', 'wait', { minutes: 30 });
    room.step(); // bob's wait is over
    room.act('bob', 'buy', { good: 'timber', kg: 200 });
    room.act('bob', 'fly', { market: 'frost' });
    const last = room.step(); // the end of the game
    return { room, last };
  };
  const { room, last } = play();
  assert.equal(room.over, true);
  assert.ok(Math.abs(room.t - 900) < 1e-6);
  const bob = last.find((a) => a.name === 'bob').result;
  assert.equal(bob.ok, false);
  assert.match(bob.error, /ended during the flight/);
  const seat = room.seats.get('bob');
  assert.equal(seat.at, 'home', 'bob never arrived');
  assert.ok(room.holdValue(seat) > 0 && room.score(seat) < 1500, 'his timber counts at half its normal price');
  assert.match(room.act('ann', 'buy', { good: 'fish', kg: 1 }).error, /the game is over/);
  assert.equal(room.act('ann', 'look').finished, true);
  assert.equal(room.standings().length, 2);
  const again = play().room;
  assert.deepEqual(again.standings(), room.standings());
  assert.deepEqual(again.result(again.seats.get('ann')), room.result(room.seats.get('ann')));
});

// ----- quarries with owners -----

test('a room: two seats race for one quarry and only the first gets it; everybody sees who owns what', () => {
  const room = new AgentRoom(data, { hours: 1, coins: 3000 });
  room.join('ann');
  room.join('bob');
  const first = room.act('ann', 'buy_quarry', { quarry: 'home-iron' });
  assert.deepEqual(first, { ok: true, quarry: 'home-iron', paid: 1200, coins: 1800 });
  const second = room.act('bob', 'buy_quarry', { quarry: 'home-iron' });
  assert.equal(second.ok, false);
  assert.match(second.error, /already belongs to ann/);
  assert.equal(room.act('bob', 'look').coins, 3000, 'the one who came second paid nothing');
  assert.match(room.act('ann', 'buy_quarry', { quarry: 'home-iron' }).error, /already yours/);
  assert.equal(room.act('ann', 'look').coins, 1800, 'and nobody pays twice');
  // only the owner hires and dismisses
  assert.match(room.act('bob', 'hire_driver', { quarry: 'home-iron' }).error, /do not own this quarry: it belongs to ann/);
  assert.ok(room.act('ann', 'hire_driver', { quarry: 'home-iron' }).ok);
  assert.match(room.act('bob', 'dismiss_driver', { quarry: 'home-iron' }).error, /do not own this quarry/);
  assert.match(room.act('ann', 'hire_driver', { quarry: 'home-iron' }).error, /already works there/);
  assert.match(room.act('bob', 'hire_driver', { quarry: 'ember-sulfur' }).error, /do not own this quarry$/);
  assert.match(room.act('bob', 'buy_quarry', { quarry: 'moon-stone' }).error, /no quarry/);
  // what each of them sees
  const seen = room.act('bob', 'quarries').quarries;
  assert.equal(seen.length, 4, 'the quarry on the Moon is out of reach');
  const iron = seen.find((q) => q.id === 'home-iron');
  assert.deepEqual(
    { owner: iron.owner, yours: iron.yours, driver: iron.driver, price: iron.price, wage: iron.wagePerTruckload },
    { owner: 'ann', yours: false, driver: 'idle', price: 1200, wage: WAGE },
  );
  assert.equal(room.act('ann', 'quarries').quarries.find((q) => q.id === 'home-iron').yours, true);
  assert.equal(seen.find((q) => q.id === 'ember-sulfur').owner, null);
  assert.ok(room.act('bob', 'buy_quarry', { quarry: 'ember-sulfur' }).ok);
  assert.deepEqual(room.act('bob', 'neighbours').quarries, [
    { id: 'home-iron', market: 'home', good: 'iron', owner: 'ann' },
    { id: 'ember-sulfur', market: 'ember', good: 'sulfur', owner: 'bob' },
  ]);
  assert.deepEqual(
    room.act('ann', 'look').quarries.map((q) => q.id),
    ['home-iron'],
  );
  assert.deepEqual(room.result(room.seats.get('bob')).quarries, ['ember-sulfur']);
  assert.equal(room.t, 0, 'none of this takes time');
});

test('a room: drivers dig only while the world goes on, and the wage leaves the wallet of the owner and nobody else', () => {
  const room = new AgentRoom(data, { hours: 1, coins: 3000 });
  room.join('ann');
  room.join('bob');
  room.act('ann', 'buy_quarry', { quarry: 'home-iron' });
  room.act('ann', 'hire_driver', { quarry: 'home-iron' });
  // ann waits, bob is still thinking: the world stands still and so does the driver
  room.act('ann', 'wait', { minutes: 6 });
  assert.deepEqual(room.step(), []);
  assert.equal(room.t, 0);
  assert.equal(room.economy.quarryState('home-iron').store, 0);
  assert.equal(room.economy.truckLoad('home-iron'), 0);
  // now everybody is busy: six minutes pass, the driver brings ore to the store
  room.act('bob', 'wait', { minutes: 6 });
  assert.equal(room.step().length, 2);
  assert.equal(room.t, 360);
  const quarry = room.act('ann', 'look').quarries[0];
  const loads = room.crew.info('home-iron').loads;
  assert.ok(loads >= 2, `${loads} truckloads in six minutes`);
  assert.equal(quarry.storeKg, 400 * loads);
  assert.equal(room.act('ann', 'look').coins, 3000 - 1200 - WAGE * loads, 'ann paid the quarry and every truckload');
  assert.equal(room.act('bob', 'look').coins, 3000, "bob's coins were not touched");
  assert.equal(room.economy.wallet.coins, 0, 'nor the wallet of the player the economy was made with');
  assert.equal(room.result(room.seats.get('ann')).ledger.mining, -WAGE * loads);
  assert.equal(room.result(room.seats.get('bob')).ledger.mining, 0);
  console.log(`      a driver in a room: ${quarry.storeKg} kg of iron in the store after 6 minutes, ${WAGE * loads} coins of wages`);
});

test('a room: a driver whose owner has no coins waits with a full truck, whatever the others have', () => {
  const room = new AgentRoom(data, { hours: 1 });
  room.join('ann');
  room.join('bob');
  room.act('ann', 'buy_quarry', { quarry: 'home-iron' }); // 300 coins left: one truckload can be paid, the second cannot
  room.act('ann', 'hire_driver', { quarry: 'home-iron' });
  room.act('ann', 'wait', { minutes: 20 });
  room.act('bob', 'wait', { minutes: 20 });
  room.step();
  const quarry = room.act('bob', 'quarries').quarries.find((q) => q.id === 'home-iron');
  assert.equal(quarry.storeKg, 400);
  assert.equal(quarry.driver, 'unpaid');
  assert.equal(room.act('ann', 'look').coins, 300 - WAGE);
  assert.equal(room.act('bob', 'look').coins, 1500, 'bob has the coins, but it is not his driver');
  assert.ok(room.economy.truckLoad('home-iron') > 399, 'the second load stays in the truck');
});

test('a room: the owner loads ore and sells it, and the price the other seat sees falls; nobody else loads, and not at another market', () => {
  const room = new AgentRoom(data, { hours: 1, coins: 3000 });
  room.join('ann');
  room.join('bob');
  room.act('ann', 'buy_quarry', { quarry: 'home-iron' });
  room.act('ann', 'hire_driver', { quarry: 'home-iron' });
  room.act('ann', 'wait', { minutes: 6 });
  room.act('bob', 'wait', { minutes: 6 });
  room.step();
  const store = room.economy.quarryState('home-iron').store;
  assert.ok(store >= 800);
  // bob stands at the same market, next to a full store that is not his
  const stolen = room.act('bob', 'load_ore', { quarry: 'home-iron', kg: 100 });
  assert.match(stolen.error, /do not own this quarry: it belongs to ann/);
  assert.equal(room.act('bob', 'look').hold.length, 0);
  assert.equal(room.economy.quarryState('home-iron').store, store);
  assert.match(room.act('bob', 'load_ore', { quarry: 'ember-sulfur', kg: 100 }).error, /do not own this quarry$/);
  assert.match(room.act('bob', 'sell', { good: 'iron', kg: 5 }).error, /no iron in the hold/);
  assert.match(room.act('bob', 'buy', { good: 'iron', kg: 5 }).error, /dug in a quarry/);
  assert.match(room.act('ann', 'load_ore', { quarry: 'home-iron', kg: 0 }).error, /positive number/);
  const loaded = room.act('ann', 'load_ore', { quarry: 'home-iron', kg: 400 });
  assert.deepEqual(loaded, { ok: true, loaded: 400, good: 'iron', storeKg: Math.round(store) - 400, freeKg: 0 });
  assert.match(room.act('ann', 'load_ore', { quarry: 'home-iron', kg: 50 }).error, /nothing loaded.*0 kg of room/);
  room.act('ann', 'fly', { market: 'skyhaven' });
  room.act('bob', 'wait', { minutes: 30 });
  room.step(); // ann lands
  assert.match(room.act('ann', 'load_ore', { quarry: 'home-iron', kg: 100 }).error, /at home, you are at skyhaven/);
  const price = () => room.act('bob', 'prices', { market: 'skyhaven' }).goods.find((g) => g.good === 'iron');
  const before = price();
  assert.equal(before.buy, null, 'ore is not for sale at a market');
  const coins = room.act('ann', 'look').coins;
  const sold = room.act('ann', 'sell', { good: 'iron', kg: 400 });
  assert.ok(sold.ok && sold.received > 600, `400 kg of iron brought ${sold.received}`);
  assert.equal(sold.coins, coins + sold.received);
  const after = price();
  assert.ok(after.sell < before.sell, `ann's ore lowered the price bob sees: ${before.sell} -> ${after.sell}`);
  assert.ok(room.act('bob', 'overview').markets.find((m) => m.market === 'skyhaven').sell.iron < before.sell);
  assert.equal(room.act('bob', 'look').coins, 3000);
  const result = room.result(room.seats.get('ann'));
  assert.equal(result.ledger.mining, sold.received - (3000 - 1200 - coins), 'the books: what the ore brought minus the wages');
  // the record of games reads the path of a room game the same way as of a game alone
  const path = career(result);
  assert.deepEqual(
    { quarries: path.quarries, drivers: path.drivers, oreHauledKg: path.oreHauledKg },
    { quarries: ['home-iron at minute 0'], drivers: ['home-iron at minute 0'], oreHauledKg: 400 },
  );
});

test('a room: a seat that finishes pays its driver off, so its score stays what it was told', () => {
  const room = new AgentRoom(data, { hours: 1, coins: 3000 });
  room.join('ann');
  room.join('bob');
  room.act('ann', 'buy_quarry', { quarry: 'home-iron' });
  room.act('ann', 'hire_driver', { quarry: 'home-iron' });
  const end = room.act('ann', 'finish');
  assert.equal(end.score, 1800);
  assert.match(room.act('ann', 'hire_driver', { quarry: 'home-iron' }).error, /the game is over/);
  room.act('bob', 'wait', { minutes: 20 });
  room.step();
  assert.equal(room.t, 1200);
  assert.equal(room.score(room.seats.get('ann')), 1800);
  assert.equal(room.act('bob', 'quarries').quarries.find((q) => q.id === 'home-iron').driver, 'none');
  assert.equal(room.economy.quarryState('home-iron').store, 0);
});

test('a room with quarries: the same moves give exactly the same game', () => {
  const play = () => {
    const room = new AgentRoom(data, { hours: 1, coins: 3000 });
    room.join('ann');
    room.join('bob');
    // what each seat does when it is its move, in this order; when the list is empty it waits
    const plans = {
      ann: [
        ['buy_quarry', { quarry: 'home-iron' }],
        ['hire_driver', { quarry: 'home-iron' }],
        ['wait', { minutes: 8 }],
        ['load_ore', { quarry: 'home-iron', kg: 400 }],
        ['fly', { market: 'skyhaven' }],
        ['sell', { good: 'iron', kg: 400 }],
        ['dismiss_driver', { quarry: 'home-iron' }],
        ['fly', { market: 'home' }],
        ['load_ore', { quarry: 'home-iron', kg: 250 }],
      ],
      bob: [
        ['buy_quarry', { quarry: 'ember-sulfur' }],
        ['hire_driver', { quarry: 'ember-sulfur' }],
        ['buy', { good: 'fish', kg: 200 }],
        ['fly', { market: 'ember' }],
        ['sell', { good: 'fish', kg: 200 }],
        ['wait', { minutes: 6 }],
        ['load_ore', { quarry: 'ember-sulfur', kg: 400 }],
        ['fly', { market: 'skyhaven' }],
        ['sell', { good: 'sulfur', kg: 400 }],
      ],
    };
    while (!room.over) {
      for (const [name, plan] of Object.entries(plans)) {
        const seat = room.seats.get(name);
        while (seat.busyUntil === null) {
          const [tool, args] = plan.shift() || ['wait', { minutes: 60 }];
          const answer = room.act(name, tool, args);
          assert.ok(answer.ok, `${name}: ${tool} ${JSON.stringify(args)}: ${answer.error}`);
        }
      }
      room.step();
    }
    return room;
  };
  const a = play();
  const b = play();
  assert.equal(a.over, true);
  for (const name of ['ann', 'bob']) {
    const result = a.result(a.seats.get(name));
    assert.deepEqual(b.result(b.seats.get(name)), result);
    assert.equal(result.quarries.length, 1);
    assert.ok(
      result.story.find((s) => s.action === 'loadOre' && s.kg > 0),
      `${name} carried ore`,
    );
    assert.ok(result.ledger.mining !== 0);
  }
  assert.deepEqual(b.standings(), a.standings());
  assert.deepEqual(b.act('ann', 'quarries'), a.act('ann', 'quarries'));
  assert.deepEqual(b.economy.serialize(), a.economy.serialize());
  assert.deepEqual(b.crew.serialize(), a.crew.serialize());
});

test('a room: the score of a seat counts its quarry and its store exactly as a game played alone does', () => {
  // the same moves alone and in a room of one seat: the numbers must be the same to the coin
  const alone = new AgentWorld(data, { hours: 1, coins: 3000 });
  alone.buyQuarry('home-iron');
  alone.hireDriver('home-iron');
  alone.wait(20);
  alone.loadOre('home-iron', 400);
  alone.fly('skyhaven');
  alone.sell('iron', 300);
  alone.wait(5);
  const room = new AgentRoom(data, { hours: 1, coins: 3000 });
  room.join('ann');
  const move = (tool, args) => {
    const answer = room.act('ann', tool, args);
    return answer.pending ? room.step()[0].result : answer;
  };
  move('buy_quarry', { quarry: 'home-iron' });
  move('hire_driver', { quarry: 'home-iron' });
  move('wait', { minutes: 20 });
  move('load_ore', { quarry: 'home-iron', kg: 400 });
  move('fly', { market: 'skyhaven' });
  move('sell', { good: 'iron', kg: 300 });
  move('wait', { minutes: 5 });
  const seat = room.seats.get('ann');
  const mine = room.result(seat);
  const theirs = alone.result();
  for (const key of ['score', 'coins', 'holdValue', 'actions', 'flights', 'minutesPlayed', 'quarries'])
    assert.deepEqual(mine[key], theirs[key], `${key}: ${mine[key]} in the room, ${theirs[key]} alone`);
  assert.equal(mine.ledger.trade, theirs.ledger.trade);
  assert.equal(mine.ledger.mining, theirs.ledger.mining);
  assert.deepEqual(room.act('ann', 'look').quarries, alone.look().quarries);
  // and the rule itself: coins plus half of the hold; the ore in the store and the quarry count for nothing
  const store = room.economy.quarryState('home-iron').store;
  assert.ok(store >= 400, `${store} kg of ore are still in the store`);
  assert.equal(mine.holdValue, 160, '100 kg of iron at its normal price of 1.6');
  assert.equal(mine.score, mine.coins + 80);
  console.log(`      the same moves alone and in a room: score ${mine.score}, coins ${mine.coins}, ${Math.round(store)} kg left in the store`);
});

test('the economy: a quarry of the player is saved as it always was; a quarry of another account keeps its owner through a saved game', () => {
  const wallet = { coins: 5000 };
  const eco = new Economy(data.economy, wallet);
  assert.equal(eco.quarryOwner('home-iron'), null);
  assert.equal(eco.buyQuarry('home-iron'), '');
  assert.equal(eco.quarryOwner('home-iron'), eco.player);
  assert.deepEqual(Object.keys(eco.serialize().owned['home-iron']).sort(), ['heaps', 'layer', 'paidBonus', 'store', 'total', 'truckKg']);
  // another account buys another quarry with its own coins
  const ann = eco.account('agent:ann', 2000);
  assert.match(eco.buyQuarry('home-iron', ann), /куплен другим/);
  assert.match(eco.buyQuarry('dunes-copper', ann), /не хватает 500 монет/);
  assert.equal(eco.buyQuarry('ember-sulfur', ann), '');
  assert.deepEqual([wallet.coins, ann.wallet.coins], [3800, 200]);
  assert.equal(eco.quarryOwner('ember-sulfur'), ann);
  assert.match(eco.buyQuarry('ember-sulfur'), /куплен другим/);
  // each store opens only for its owner
  eco.quarryState('home-iron').store = 300;
  eco.quarryState('ember-sulfur').store = 300;
  assert.equal(eco.loadFromStore('ember-sulfur', 100, 400), 'карьер не куплен');
  assert.equal(eco.loadFromStore('home-iron', 100, 400, ann), 'карьер не куплен');
  assert.equal(eco.loadFromStore('ember-sulfur', 100, 400, ann), '');
  assert.equal(eco.loadFromStore('home-iron', 100, 400), '');
  assert.deepEqual([eco.hold.iron.kg, ann.hold.sulfur.kg, eco.hold.sulfur, ann.hold.iron], [100, 100, undefined, undefined]);
  // the saved game
  const saved = eco.serialize();
  assert.equal(saved.owned['ember-sulfur'].owner, 'agent:ann');
  const copy = new Economy(data.economy, { coins: 0 });
  copy.restore(saved);
  assert.equal(copy.quarryOwner('home-iron'), copy.player);
  assert.equal(copy.quarryOwner('ember-sulfur'), copy.account('agent:ann'));
  assert.deepEqual(copy.serialize(), saved);
  // a quarry whose owner is not in the save belongs to nobody
  const orphan = new Economy(data.economy, { coins: 0 });
  orphan.restore({ ...saved, accounts: [] });
  assert.deepEqual(Object.keys(orphan.owned), ['home-iron']);
});

test('the MCP server in room mode lists the quarry tools too', async () => {
  // only the list is asked for: the server does not talk to the room before the first move
  const child = spawn(process.execPath, ['tools/agent/mcp-server.mjs'], {
    env: { ...process.env, FV_AGENT_LOG: '', FV_ROOM_URL: 'http://127.0.0.1:9', FV_ROOM_NAME: 'test' },
  });
  let buffer = '';
  const tools = await new Promise((done, fail) => {
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const cut = buffer.indexOf('\n');
      if (cut >= 0) done(JSON.parse(buffer.slice(0, cut)).result.tools);
    });
    child.on('error', fail);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n');
  });
  // the server is let go before anything is checked, so that a failure here cannot leave it running
  child.stdin.end();
  await new Promise((r) => child.on('close', r));
  for (const name of [
    'look',
    'buy',
    'sell',
    'fly',
    'wait',
    'neighbours',
    'quarries',
    'buy_quarry',
    'hire_driver',
    'dismiss_driver',
    'load_ore',
    'finish',
  ])
    assert.ok(
      tools.find((t) => t.name === name && t.description && t.inputSchema.type === 'object'),
      `the tool "${name}" is listed`,
    );
  assert.match(tools.find((t) => t.name === 'neighbours').description, /who owns which quarry/);
});

test('a live world: guests in an economy somebody else runs - no end, in at any moment, time comes from outside', async () => {
  const { Economy, Residents, residentPlaces, Crew } = await import('../src/index.js');
  // the world of a player, run by its own loop
  const economy = new Economy(data.economy, { coins: 5000 });
  const residents = new Residents(data.residents, economy, residentPlaces(data.world, data.economy));
  const crew = new Crew(economy, data.world.islands);
  const room = new AgentRoom(data, { coins: 1500 }, { economy, residents, crew });
  assert.equal(room.live, true);
  assert.equal(room.economy, economy, 'the same economy, not a copy');
  const run = (seconds) => {
    let answers = [];
    for (let t = 0; t < seconds; t++) {
      economy.tick(1);
      residents.tick(1);
      crew.tick(1);
      answers = answers.concat(room.tick(1));
    }
    return answers;
  };
  assert.throws(() => room.step(), /tick/);
  run(120);
  // a guest comes in when the world has been going for a while
  assert.ok(room.join('ann'));
  assert.equal(room.act('ann', 'look').minutesLeft, null, 'a live world has no end');
  // the guest and the player move the same prices
  const before = economy.quote('home').find((g) => g.good === 'fish').buy;
  assert.ok(room.act('ann', 'buy', { good: 'fish', kg: 300 }).ok);
  assert.ok(economy.quote('home').find((g) => g.good === 'fish').buy > before, 'the player sees the price the guest has moved');
  assert.equal(economy.wallet.coins, 5000, "the player's coins are its own");
  // under way: other moves are refused with the time left, "wait" keeps waiting, and the answer
  // comes when the outside clock has reached the arrival
  assert.deepEqual(room.act('ann', 'fly', { market: 'skyhaven' }), { ok: true, pending: true });
  const seconds = room.flightSeconds('home', 'skyhaven');
  assert.match(room.act('ann', 'sell', { good: 'fish', kg: 1 }).error, /more minutes: call "wait"/);
  assert.deepEqual(room.act('ann', 'wait', { minutes: 1 }), { ok: true, pending: true });
  assert.equal(room.act('ann', 'look').at, 'in the air to skyhaven');
  const half = room.view()[0];
  assert.deepEqual(run(Math.floor(seconds / 2)), []);
  const mid = room.view()[0];
  assert.ok(mid.flying && mid.from === 'home' && mid.to === 'skyhaven' && mid.progress > 0.4 && mid.progress < 0.6 && half.progress < 0.05);
  assert.ok(Math.abs(mid.kg - 300) < 1 && mid.good === 'fish');
  const arrived = run(Math.ceil(seconds / 2) + 2);
  assert.equal(arrived.length, 1);
  assert.equal(arrived[0].name, 'ann');
  assert.equal(arrived[0].result.at, 'skyhaven');
  assert.equal(arrived[0].result.minutesLeft, null);
  assert.ok(room.act('ann', 'sell', { good: 'fish', kg: 300 }).ok);
  assert.equal(room.view()[0].flying, false);
  // the player's quarry is not for sale to a guest, and a guest's quarry is not the player's
  assert.equal(economy.buyQuarry('home-iron'), '');
  assert.match(room.act('ann', 'buy_quarry', { quarry: 'home-iron' }).error, /already belongs/);
  assert.equal(room.act('ann', 'quarries').quarries.find((q) => q.id === 'home-iron').owner, 'the player of this world');
  const list = economy.quarryList();
  assert.ok(list.find((q) => q.id === 'home-iron').owned && !list.find((q) => q.id === 'home-iron').taken);
  // a second guest, later still
  assert.ok(room.join('bob'));
  assert.equal(room.act('bob', 'neighbours').players[0].player, 'ann');
  // a room of its own still refuses tick()
  assert.throws(() => new AgentRoom(data).tick(1), /step/);
});
