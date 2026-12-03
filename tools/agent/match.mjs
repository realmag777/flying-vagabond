// A match: several AI models in ONE world at the same time, trading on the same markets.
//   node tools/agent/match.mjs [--models=sonnet,opus,fable] [--hours=1] [--guests=name,name] [--plain]
//
// It starts a room (room-server.mjs), gives every model a seat (each one is a Claude Code command
// line without a window, on the subscription of whoever runs this, with one MCP server - the room),
// and waits for the game to end. --plain adds the plain trader of the code as one more seat.
// --guests names seats that somebody else plays (with play.mjs): the game begins when they join.
// Every seat goes into the record of games (tools/agent/stats.jsonl).
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { roomClient } from './room-client.mjs';
import { entry, record, render } from './stats.mjs';

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', fable: 'claude-fable-5-2' };
const models = arg('models', 'sonnet,opus,fable').split(',').filter(Boolean);
const guests = arg('guests', '').split(',').filter(Boolean);
const plain = process.argv.includes('--plain');
const hours = Number(arg('hours', 1));
const port = Number(arg('port', 8159));
const out = resolve(root, arg('out', 'tools/agent/out/match'));
const minutesLimit = Number(arg('timeout', 40));
const note = arg('note', '');
mkdirSync(out, { recursive: true });
const url = `http://127.0.0.1:${port}`;
const seats = [...models, ...guests, ...(plain ? ['plain trader (code)'] : [])];
const log = join(out, 'room.json');
const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^CLAUDE/i.test(key) && key !== 'ANTHROPIC_API_KEY'));

const PROMPT = (
  name,
) => `You are playing a trading game through the tools of the "fv" server. You are "${name}", a trader with a cargo seaplane (400 kg) in an archipelago of nine markets.

${seats.length - 1} other traders play in the SAME world at the same time: ${seats.filter((s) => s !== name).join(', ')}. They buy and sell on the same markets, so their deals move the prices you see, and yours move theirs. The tool "neighbours" shows where each of them is, what it carries and its score.

The game lasts ${hours * 60} minutes of world time. Only flying and waiting take time; looking, buying and selling are instant. The world moves on only when every player has made a move that takes time, so thinking costs you nothing. Your score is the coins you have when the time is up, plus half the normal price of any cargo still in the hold. Everybody starts with 1500 coins at "home".

Goods cost different prices at different markets. Buying costs 12% more than selling at the same market. A big deal moves the price against you while you make it; prices drift back within about ten minutes. Eight resident traders work the same routes too.

Quarries can be bought, and a quarry has one owner: whoever buys it first. A hired driver digs the ore and puts it into the store of the quarry for a wage per truckload, paid from the coins of the owner; the owner loads the ore for free at the market of the quarry and sells it elsewhere. Ore left in a store and the quarry itself add nothing to the score.

Play the whole game yourself, from the first move to the end of the time, without asking anything: nobody will answer. Try to finish first. Plan so that you are not caught in the air with cargo when the time runs out. When the game is over, reply with one short paragraph: your final score, your place, and the strategy you used.`;

const room = spawn(process.execPath, [join(root, 'tools/agent/room-server.mjs')], {
  env: {
    ...clean,
    FV_ROOM_PORT: String(port),
    FV_ROOM_PLAYERS: seats.join(','),
    FV_ROOM_HOURS: String(hours),
    FV_ROOM_LOG: log,
    FV_ROOM_IDLE: arg('idle', '120'),
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});
await new Promise((r) => setTimeout(r, 800));

function runModel(name) {
  const config = join(out, `mcp-${name}.json`);
  writeFileSync(
    config,
    JSON.stringify({
      mcpServers: {
        fv: { command: process.execPath, args: [join(root, 'tools/agent/mcp-server.mjs')], env: { FV_ROOM_URL: url, FV_ROOM_NAME: name } },
      },
    }),
  );
  const tools = [
    ...['look', 'overview', 'prices', 'buy', 'sell', 'fly', 'wait', 'neighbours'],
    ...['quarries', 'buy_quarry', 'hire_driver', 'dismiss_driver', 'load_ore', 'finish'],
  ]
    .map((t) => `mcp__fv__${t}`)
    .join(',');
  const args = [
    '-p',
    '--model',
    MODELS[name] || name,
    '--mcp-config',
    config,
    '--strict-mcp-config',
    '--allowedTools',
    tools,
    '--disallowedTools',
    'Bash,Edit,Write,Read,Glob,Grep,WebFetch,WebSearch,Agent,Task,NotebookEdit,Skill',
    '--output-format',
    'json',
  ];
  return new Promise((done) => {
    const child = spawn('claude', args, {
      cwd: mkdtempSync(join(tmpdir(), 'fv-agent-')),
      env: clean,
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    let stdout = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', () => {});
    child.stdin.end(PROMPT(name));
    const timer = setTimeout(() => child.kill(), minutesLimit * 60000);
    child.on('close', () => {
      clearTimeout(timer);
      writeFileSync(join(out, `${name}.answer.json`), stdout);
      let words;
      try {
        words = String(JSON.parse(stdout).result || '').slice(0, 900);
      } catch {
        words = '';
      }
      done({ name, words });
    });
  });
}

// The plain trader of the code in a room: sells what it has, takes the deal that pays most per
// minute by the listed prices, flies. It does not split its deals, does not look at anybody and
// never buys a quarry.
async function runPlain(name) {
  const seat = roomClient(url, name);
  await seat.join();
  for (;;) {
    const look = await seat.act('look');
    if (look.finished) break;
    for (const item of look.hold) await seat.act('sell', { good: item.good, kg: item.kg });
    const here = await seat.act('prices');
    const all = await seat.act('overview');
    const coins = (await seat.act('look')).coins;
    let best = null;
    for (const g of here.goods) {
      if (g.buy === null) continue; // ore: dug, not bought
      for (const m of all.markets) {
        if (m.market === all.at || m.sell[g.good] === '-' || m.flightMinutes > look.minutesLeft) continue;
        const kg = Math.min(400, Math.floor(coins / (g.buy * 1.25)));
        const rate = ((m.sell[g.good] - g.buy) * kg) / m.flightMinutes;
        if (kg >= 1 && rate > 0 && (!best || rate > best.rate)) best = { good: g.good, kg, to: m.market, rate };
      }
    }
    if (!best) {
      const r = await seat.act('wait', { minutes: 5 });
      if (r.finished || !r.ok) break;
      continue;
    }
    await seat.act('buy', { good: best.good, kg: best.kg });
    const flight = await seat.act('fly', { market: best.to });
    if (flight.finished) break;
  }
  return { name, words: '' };
}

console.log(`match: ${seats.join(', ')}; ${hours} h of world time`);
const players = [...models.map(runModel), ...(plain ? [runPlain('plain trader (code)')] : [])];
const said = await Promise.all(players);
// the guests may still be playing: wait for the room to say the game is over
const watcher = roomClient(url, 'watcher');
for (let i = 0; i < minutesLimit * 30; i++) {
  const state = await watcher.state().catch(() => null);
  if (state?.over) break;
  // everybody who was started here has left; the guests are on their own until the time limit
  await new Promise((r) => setTimeout(r, 2000));
}
await new Promise((r) => setTimeout(r, 500));
const result = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : { seats: [], standings: [] };
room.kill();
let client;
try {
  client =
    'Claude Code ' +
    execSync('claude --version', { env: clean, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
      .split(' ')[0];
} catch {
  client = 'Claude Code';
}
const date = new Date().toISOString();
if (!process.argv.includes('--norecord')) {
  for (const seat of result.seats) {
    const place = result.standings.findIndex((s) => s.player === seat.name) + 1;
    record(
      entry(seat, {
        date,
        bot: seat.name,
        model: MODELS[seat.name] || '',
        hours,
        world: `shared with ${seats.filter((s) => s !== seat.name).join(', ')}; place ${place} of ${seats.length}`,
        words: said.find((s) => s.name === seat.name)?.words || '',
        client: MODELS[seat.name] ? client : '',
        note: [note, seat.madeToWait ? `was made to wait ${seat.madeToWait} times for thinking too long` : ''].filter(Boolean).join('; '),
      }),
    );
  }
  render();
}
console.log('\nplace  player                 score  flights  tool calls');
result.standings.forEach((s, i) => {
  const seat = result.seats.find((x) => x.name === s.player);
  console.log(
    `${String(i + 1).padStart(5)}  ${s.player.padEnd(21)} ${String(s.score).padStart(6)}  ${String(seat.flights).padStart(7)}  ${String(seat.toolCalls).padStart(10)}`,
  );
});
process.exit(0);
