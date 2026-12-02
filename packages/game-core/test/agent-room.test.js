import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { AgentRoom } from '../src/index.js';

const data = { economy: readJson('data/economy.json'), residents: readJson('data/residents.json'), world: readJson('data/worlds/archipelago.json') };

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
