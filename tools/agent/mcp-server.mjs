// An MCP server (stdio) through which an outside AI agent plays Flying Vagabond as a trader:
// the same economy and resident traders as in the game, without the screen. One process is one
// agent. It plays either alone in its own copy of the world (packages/game-core/src/agent-world.js),
// or in a room shared with other agents (room-server.mjs). The tools are the same in both: trade,
// and quarries with hired drivers. In a room a quarry belongs to whoever buys it first.
//
//   node tools/agent/mcp-server.mjs
//
// Settings come from the environment:
//   FV_AGENT_HOURS   length of a game played alone, hours of world time (default 2)
//   FV_AGENT_COINS   coins at the start of a game played alone (default 1500)
//   FV_AGENT_LOG     a file the result and the story of a game played alone are written to
//   FV_ROOM_URL      address of a room, e.g. http://127.0.0.1:8159 - then the agent plays there
//   FV_ROOM_NAME     the seat of the agent in that room
//   FV_ROOM_MAX_WAIT seconds a flight or a wait is waited for before the model is told "still under
//                    way" (for the game in a browser, which runs in real time: bridge-server.mjs)
//
// The protocol is the Model Context Protocol over standard input and output: one JSON-RPC message
// per line. Nothing but protocol messages may be written to standard output.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { AgentWorld } from '../../packages/game-core/src/index.js';
import { roomClient } from './room-client.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const inRoom = !!process.env.FV_ROOM_URL;
const started = Date.now();
let calls = 0;

// ----- playing alone -----
let world = null;
if (!inRoom) {
  const config = {};
  if (process.env.FV_AGENT_HOURS) config.hours = Number(process.env.FV_AGENT_HOURS);
  if (process.env.FV_AGENT_COINS) config.coins = Number(process.env.FV_AGENT_COINS);
  world = new AgentWorld(
    { economy: json('data/economy.json'), residents: json('data/residents.json'), world: json('data/worlds/archipelago.json') },
    config,
  );
}
const ALONE = {
  look: () => world.look(),
  overview: () => world.overview(),
  prices: (a) => world.prices(a.market || undefined),
  buy: (a) => world.buy(a.good, a.kg),
  sell: (a) => world.sell(a.good, a.kg),
  fly: (a) => world.fly(a.market),
  wait: (a) => world.wait(a.minutes),
  neighbours: () => world.neighbours(),
  quarries: () => world.quarries(),
  buy_quarry: (a) => world.buyQuarry(a.quarry),
  hire_driver: (a) => world.hireDriver(a.quarry),
  dismiss_driver: (a) => world.dismissDriver(a.quarry),
  load_ore: (a) => world.loadOre(a.quarry, a.kg),
  finish: () => world.finish(),
};
function save() {
  if (inRoom || !process.env.FV_AGENT_LOG) return;
  const report = {
    ...world.result(),
    finished: world.finished,
    toolCalls: calls,
    wallSeconds: Math.round((Date.now() - started) / 1000),
    story: world.log,
  };
  writeFileSync(process.env.FV_AGENT_LOG, JSON.stringify(report, null, 1));
}

// ----- playing in a room -----
const client = inRoom ? roomClient(process.env.FV_ROOM_URL, process.env.FV_ROOM_NAME || 'agent') : null;
let joined = null;
const play = async (tool, args) => {
  if (!inRoom) return ALONE[tool](args);
  if (!joined) joined = client.join();
  const seat = await joined;
  if (!seat.ok) return seat;
  return client.act(tool, args);
};

const text = { type: 'string' };
const number = { type: 'number' };
const quarry = { quarry: { ...text, description: 'quarry id' } };
const TOOLS = [
  {
    name: 'look',
    description: 'Where you are, minutes left, coins, what is in the hold, free room, your quarries, and the score so far. Costs no time.',
    schema: {},
  },
  {
    name: 'overview',
    description: 'Selling price of every good at every market right now, and the flight time from here to each market. Costs no time.',
    schema: {},
  },
  {
    name: 'prices',
    description: 'Selling and buying price per kg of every good at one market (the one you are at if `market` is left out). Costs no time.',
    schema: { market: { ...text, description: 'market id, e.g. "dunes"' } },
  },
  {
    name: 'buy',
    description:
      'Buy `kg` of a good at the market you are at. A big purchase pushes the price up as it goes, so the average price is worse than the listed one.',
    schema: { good: { ...text, description: 'good id' }, kg: number },
    required: ['good', 'kg'],
  },
  {
    name: 'sell',
    description:
      'Sell `kg` of a good from the hold at the market you are at. A big sale pushes the price down as it goes; the price comes back within about ten minutes.',
    schema: { good: { ...text, description: 'good id' }, kg: number },
    required: ['good', 'kg'],
  },
  {
    name: 'fly',
    description: 'Fly to another market. This is what takes time. If the game ends before you arrive, the cargo stays unsold in the hold.',
    schema: { market: { ...text, description: 'market id' } },
    required: ['market'],
  },
  {
    name: 'wait',
    description: 'Stay where you are for some minutes (60 at most at a time): prices recover.',
    schema: { minutes: number },
    required: ['minutes'],
  },
  {
    name: 'neighbours',
    description: inRoom
      ? 'The other players and the resident traders: where each one is, what it carries and where to, the score of every player, and who owns which quarry. Costs no time.'
      : 'The resident traders: where each one is, what it carries and where to. Their sales push prices down where they land. Costs no time.',
    schema: {},
  },
  {
    name: 'quarries',
    description: inRoom
      ? 'The quarries: price, ore, who owns each one, what is in the ground and in the store, the wage of a hired driver. Costs no time.'
      : 'The quarries: price, ore, what is in the ground and in the store, the wage of a hired driver. Costs no time.',
    schema: {},
  },
  {
    name: 'buy_quarry',
    description: inRoom
      ? 'Buy a quarry (from anywhere). A quarry has one owner: once somebody has bought it, nobody else can. Nothing is dug until a driver is hired.'
      : 'Buy a quarry (from anywhere). Nothing is dug until a driver is hired.',
    schema: quarry,
    required: ['quarry'],
  },
  {
    name: 'hire_driver',
    description:
      'Hire a driver for a quarry you own (from anywhere). He digs and brings ore to the store by himself, and is paid from your coins for every truckload; with no coins he waits.',
    schema: quarry,
    required: ['quarry'],
  },
  { name: 'dismiss_driver', description: 'Pay off the driver of a quarry you own.', schema: quarry, required: ['quarry'] },
  {
    name: 'load_ore',
    description: 'Load ore from the store of your quarry into the hold, free of charge. You must be at the market of the quarry.',
    schema: { ...quarry, kg: number },
    required: ['quarry', 'kg'],
  },
  { name: 'finish', description: 'End your game now and get the final score.', schema: {} },
];
const byName = new Map(TOOLS.map((t) => [t.name, t]));

const send = (message) => process.stdout.write(JSON.stringify(message) + '\n');

async function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'flying-vagabond', version: '0.3.0' },
        instructions:
          'You are a trader with a cargo seaplane in the archipelago of Flying Vagabond. The game lasts a fixed time of the world; only flying and waiting take time. The score is your coins at the end plus half the normal price of unsold cargo. Start with `look` and `overview`.',
      },
    });
  }
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/list') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        tools: TOOLS.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: { type: 'object', properties: t.schema, required: t.required || [] },
        })),
      },
    });
  }
  if (method === 'tools/call') {
    if (!byName.has(params?.name)) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `no tool "${params?.name}"` } });
    calls++;
    let result;
    try {
      result = await play(params.name, params.arguments || {});
    } catch (error) {
      result = { ok: false, error: String(error.message || error) };
    }
    save();
    return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result) }], isError: result.ok === false } });
  }
  // notifications (no id) need no answer; an unknown request gets an error
  if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32601, message: `unknown method "${method}"` } });
}

save();
// one message at a time, in the order they came
let queue = Promise.resolve();
createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } });
  }
  queue = queue.then(() => handle(message));
});
