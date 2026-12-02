import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { AgentWorld, playGreedy } from '../src/index.js';

const data = { economy: readJson('data/economy.json'), residents: readJson('data/residents.json'), world: readJson('data/worlds/archipelago.json') };
const start = (config = {}) => new AgentWorld(data, config);

test('the agent starts at home with its coins, sees nine markets it can reach and no Moon', () => {
  const w = start();
  const look = w.look();
  assert.deepEqual(
    { at: look.at, coins: look.coins, freeKg: look.freeKg, minutesLeft: look.minutesLeft },
    { at: 'home', coins: 1500, freeKg: 400, minutesLeft: 120 },
  );
  const overview = w.overview();
  assert.equal(overview.markets.length, 9);
  assert.ok(!overview.markets.find((m) => m.market === 'moon'));
  assert.equal(overview.markets.find((m) => m.market === 'home').flightMinutes, 0);
  for (const m of overview.markets)
    if (m.market !== 'home') assert.ok(m.flightMinutes > 2 && m.flightMinutes < 9, `${m.market}: ${m.flightMinutes} min`);
  assert.equal(w.t, 0, 'looking costs no time');
});

test('buying, flying and selling: a deal that pays, time that passes only in the air', () => {
  const w = start();
  // the dearest place for fish against home
  const fish = w
    .overview()
    .markets.map((m) => ({ id: m.market, price: m.sell.fish }))
    .filter((m) => m.price !== '-');
  const best = fish.sort((a, b) => b.price - a.price)[0];
  assert.notEqual(best.id, 'home');
  const bought = w.buy('fish', 300);
  assert.ok(bought.ok && bought.paid > 0 && bought.freeKg === 100);
  assert.equal(w.t, 0);
  const flight = w.fly(best.id);
  assert.ok(flight.ok && flight.tookMinutes > 2);
  assert.ok(Math.abs(w.t - flight.tookMinutes * 60) < 4);
  const sold = w.sell('fish', 300);
  assert.ok(sold.ok && sold.received > bought.paid, `bought for ${bought.paid}, sold for ${sold.received}`);
  assert.equal(w.look().hold.length, 0);
});

test('refusals say what is wrong and change nothing', () => {
  const w = start();
  const before = JSON.stringify(w.look());
  assert.match(w.buy('iron', 10).error, /dug in a quarry/);
  assert.match(w.buy('fish', 4000).error, /allow \d+ kg/);
  assert.match(w.sell('fish', 10).error, /no fish in the hold/);
  assert.match(w.fly('home').error, /already at home/);
  assert.match(w.fly('moon').error, /no market/);
  assert.match(w.loadOre('home-iron', 100).error, /do not own/);
  assert.match(w.hireDriver('home-iron').error, /do not own/);
  assert.match(w.buyQuarry('moon-stone').error, /no quarry/);
  assert.equal(JSON.stringify(w.look()), before);
});

test('a quarry with a hired driver: ore appears in the store while the agent is away, the wage is taken', () => {
  const w = start({ coins: 3000 });
  assert.ok(w.buyQuarry('home-iron').ok);
  assert.ok(w.hireDriver('home-iron').ok);
  assert.equal(w.look().quarries[0].storeKg, 0);
  w.wait(20);
  const quarry = w.look().quarries[0];
  assert.ok(quarry.storeKg >= 800, `${quarry.storeKg} kg in the store after 20 minutes`);
  assert.ok(w.wallet.coins < 3000 - 1200, 'the driver was paid');
  const loaded = w.loadOre('home-iron', 400);
  assert.ok(loaded.ok && loaded.loaded === 400 && loaded.good === 'iron');
  w.fly('skyhaven');
  const sold = w.sell('iron', 400);
  assert.ok(sold.received > 600, `400 kg of iron brought ${sold.received}`);
  assert.match(w.loadOre('home-iron', 100).error, /at home, you are at skyhaven/);
});

test('the game ends on time: a flight that cannot arrive leaves the cargo in the hold, and the score counts it at half price', () => {
  const w = start({ hours: 0.1 });
  w.buy('fish', 400);
  const coins = w.wallet.coins;
  w.wait(3);
  const late = w.fly('frost');
  assert.equal(late.ok, false);
  assert.match(late.error, /ended during the flight/);
  assert.equal(w.finished, true);
  assert.equal(w.at, 'home', 'it never arrived');
  assert.equal(w.score(), Math.round(coins + 400 * 1 * 0.5));
  assert.match(w.buy('fish', 1).error, /the game is over/);
  assert.equal(w.look().finished, true);
});

test('the same moves give the same game, and the plain trader of the code beats doing nothing', () => {
  const a = playGreedy(start());
  const b = playGreedy(start());
  assert.deepEqual(a, b);
  assert.ok(a.score > 3000, `the plain trader ends with ${a.score}`);
  assert.ok(a.flights > 10);
  const idle = start();
  while (!idle.finished) idle.wait(60);
  assert.equal(idle.score(), 1500);
  console.log(`      the plain trader turns 1500 coins into ${a.score} in two hours of the world (${a.flights} flights)`);
});

test('the MCP server answers the protocol: it lists its tools and plays a move', async () => {
  const child = spawn(process.execPath, ['tools/agent/mcp-server.mjs'], { env: { ...process.env, FV_AGENT_LOG: '' } });
  const replies = [];
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let cut;
    while ((cut = buffer.indexOf('\n')) >= 0) {
      replies.push(JSON.parse(buffer.slice(0, cut)));
      buffer = buffer.slice(cut + 1);
    }
  });
  const ask = (message) => child.stdin.write(JSON.stringify(message) + '\n');
  const reply = async (id) => {
    for (let i = 0; i < 200; i++) {
      const hit = replies.find((r) => r.id === id);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`no reply to ${id}`);
  };
  ask({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
  });
  const hello = await reply(1);
  assert.equal(hello.result.serverInfo.name, 'flying-vagabond');
  assert.ok(hello.result.capabilities.tools);
  ask({ jsonrpc: '2.0', method: 'notifications/initialized' });
  ask({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tools = (await reply(2)).result.tools;
  for (const name of [
    'look',
    'overview',
    'prices',
    'buy',
    'sell',
    'fly',
    'wait',
    'neighbours',
    'quarries',
    'buy_quarry',
    'hire_driver',
    'load_ore',
    'finish',
  ])
    assert.ok(
      tools.find((t) => t.name === name && t.description && t.inputSchema.type === 'object'),
      `the tool "${name}" is listed`,
    );
  ask({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'buy', arguments: { good: 'fish', kg: 100 } } });
  const bought = await reply(3);
  assert.equal(bought.result.isError, false);
  assert.equal(JSON.parse(bought.result.content[0].text).bought, 100);
  ask({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'fly', arguments: { market: 'nowhere' } } });
  assert.equal((await reply(4)).result.isError, true);
  ask({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } });
  assert.ok((await reply(5)).error);
  child.stdin.end();
  await new Promise((r) => child.on('close', r));
});
