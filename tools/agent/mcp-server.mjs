// An MCP server (stdio) through which an outside AI agent plays Flying Vagabond as a trader:
// the same economy, resident traders and quarries as in the game, without the screen
// (packages/game-core/src/agent-world.js). One process is one game of one agent.
//
//   node tools/agent/mcp-server.mjs
//
// Settings come from the environment:
//   FV_AGENT_HOURS   length of the game in hours of world time (default 2)
//   FV_AGENT_COINS   coins at the start (default 1500)
//   FV_AGENT_LOG     a file the result and the story of the game are written to after every action
//
// The protocol is the Model Context Protocol over standard input and output: one JSON-RPC message
// per line. Nothing but protocol messages may be written to standard output.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { AgentWorld } from '../../packages/game-core/src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const config = {};
if (process.env.FV_AGENT_HOURS) config.hours = Number(process.env.FV_AGENT_HOURS);
if (process.env.FV_AGENT_COINS) config.coins = Number(process.env.FV_AGENT_COINS);
const world = new AgentWorld(
  { economy: json('data/economy.json'), residents: json('data/residents.json'), world: json('data/worlds/archipelago.json') },
  config,
);
const started = Date.now();

const text = { type: 'string' };
const number = { type: 'number' };
const TOOLS = [
  {
    name: 'look',
    description: 'Where you are, minutes left, coins, what is in the hold, free room, your quarries, and the score so far. Costs no time.',
    schema: {},
    run: () => world.look(),
  },
  {
    name: 'overview',
    description: 'Selling price of every good at every market right now, and the flight time from here to each market. Costs no time.',
    schema: {},
    run: () => world.overview(),
  },
  {
    name: 'prices',
    description: 'Selling and buying price per kg of every good at one market (the one you are at if `market` is left out). Costs no time.',
    schema: { market: { ...text, description: 'market id, e.g. "dunes"' } },
    run: (a) => world.prices(a.market || undefined),
  },
  {
    name: 'buy',
    description:
      'Buy `kg` of a good at the market you are at. A big purchase pushes the price up as it goes, so the average price is worse than the listed one.',
    schema: { good: { ...text, description: 'good id' }, kg: number },
    required: ['good', 'kg'],
    run: (a) => world.buy(a.good, a.kg),
  },
  {
    name: 'sell',
    description:
      'Sell `kg` of a good from the hold at the market you are at. A big sale pushes the price down as it goes; the price comes back within about ten minutes.',
    schema: { good: { ...text, description: 'good id' }, kg: number },
    required: ['good', 'kg'],
    run: (a) => world.sell(a.good, a.kg),
  },
  {
    name: 'fly',
    description: 'Fly to another market. This is what takes time. If the game ends before you arrive, the cargo stays unsold in the hold.',
    schema: { market: { ...text, description: 'market id' } },
    required: ['market'],
    run: (a) => world.fly(a.market),
  },
  {
    name: 'wait',
    description: 'Stay where you are for some minutes (60 at most at a time): prices recover, drivers dig.',
    schema: { minutes: number },
    required: ['minutes'],
    run: (a) => world.wait(a.minutes),
  },
  {
    name: 'neighbours',
    description:
      'The resident traders: where each one is, what it carries and where to. Their sales push prices down where they land. Costs no time.',
    schema: {},
    run: () => world.neighbours(),
  },
  {
    name: 'quarries',
    description: 'The quarries: price, ore, what is in the ground and in the store, the wage of a hired driver. Costs no time.',
    schema: {},
    run: () => world.quarries(),
  },
  {
    name: 'buy_quarry',
    description: 'Buy a quarry (from anywhere). Nothing is dug until a driver is hired.',
    schema: { quarry: { ...text, description: 'quarry id' } },
    required: ['quarry'],
    run: (a) => world.buyQuarry(a.quarry),
  },
  {
    name: 'hire_driver',
    description:
      'Hire a driver for a quarry you own (from anywhere). He digs and brings ore to the store by himself, and is paid from your coins for every truckload; with no coins he waits.',
    schema: { quarry: { ...text, description: 'quarry id' } },
    required: ['quarry'],
    run: (a) => world.hireDriver(a.quarry),
  },
  {
    name: 'dismiss_driver',
    description: 'Pay off the driver of a quarry.',
    schema: { quarry: { ...text, description: 'quarry id' } },
    required: ['quarry'],
    run: (a) => world.dismissDriver(a.quarry),
  },
  {
    name: 'load_ore',
    description: 'Load ore from the store of your quarry into the hold, free of charge. You must be at the market of the quarry.',
    schema: { quarry: { ...text, description: 'quarry id' }, kg: number },
    required: ['quarry', 'kg'],
    run: (a) => world.loadOre(a.quarry, a.kg),
  },
  {
    name: 'finish',
    description: 'End the game now and get the final score.',
    schema: {},
    run: () => world.finish(),
  },
];
const byName = new Map(TOOLS.map((t) => [t.name, t]));

let calls = 0;
function save() {
  if (!process.env.FV_AGENT_LOG) return;
  const report = {
    ...world.result(),
    finished: world.finished,
    toolCalls: calls,
    wallSeconds: Math.round((Date.now() - started) / 1000),
    story: world.log,
  };
  writeFileSync(process.env.FV_AGENT_LOG, JSON.stringify(report, null, 1));
}

const send = (message) => process.stdout.write(JSON.stringify(message) + '\n');

function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'flying-vagabond', version: '0.1.0' },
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
    const tool = byName.get(params?.name);
    if (!tool) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `no tool "${params?.name}"` } });
    calls++;
    let result;
    try {
      result = tool.run(params.arguments || {});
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
createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } });
  }
  handle(message);
});
