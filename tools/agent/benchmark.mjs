// Lets AI models play the trading game through the MCP server and compares their results.
//   node tools/agent/benchmark.mjs [--models=sonnet,opus,fable] [--runs=1] [--hours=2] [--out=tools/agent/out]
//
// Each run starts the Claude Code command line without a window (`claude -p`), signed in with the
// subscription of whoever runs this (no API key is used or needed), gives it one MCP server - this
// game - and nothing else, and waits for it to finish. Every model gets the same world, the same
// coins and the same time, so the scores can be compared. The server writes the result and the
// story of each game to a file; the table at the end is made from those files.
//
// The plain trader of the rules (`playGreedy`) and a player who does nothing are measured too, as
// yardsticks.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { AgentWorld, playGreedy } from '../../packages/game-core/src/index.js';
import { entry, record, render } from './stats.mjs';

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', fable: 'claude-fable-5-2' };
const models = arg('models', 'sonnet,opus,fable').split(',').filter(Boolean);
const runs = Number(arg('runs', 1));
const hours = Number(arg('hours', 2));
const out = resolve(root, arg('out', 'tools/agent/out'));
const minutesLimit = Number(arg('timeout', 30));
mkdirSync(out, { recursive: true });

const PROMPT = `You are playing a trading game through the tools of the "fv" server. You are a trader with a cargo seaplane (400 kg) in an archipelago of nine markets.

The game lasts ${hours * 60} minutes of world time. Only flying and waiting take time; looking, buying and selling are instant. Your score is the coins you have when the time is up, plus half the normal price of any cargo still in the hold. You start with 1500 coins at "home".

What exists:
- Goods cost different prices at different markets. Buying costs 12% more than selling at the same market. A big deal moves the price against you while you make it; prices drift back within about ten minutes.
- Eight resident traders work the same routes and move the same prices.
- Quarries can be bought. A hired driver digs the ore and puts it into the store of the quarry for a wage per truckload; you load the ore for free at the market of the quarry and sell it elsewhere.

Play the whole game yourself, from the first move to the end of the time, without asking anything: nobody will answer. Think about what earns the most per minute, and plan so that you are not caught in the air with cargo when the time runs out. When the game is over, reply with one short paragraph: your final score and the strategy you used.`;

const world = () =>
  new AgentWorld(
    {
      economy: JSON.parse(readFileSync(join(root, 'data/economy.json'), 'utf8')),
      residents: JSON.parse(readFileSync(join(root, 'data/residents.json'), 'utf8')),
      world: JSON.parse(readFileSync(join(root, 'data/worlds/archipelago.json'), 'utf8')),
    },
    { hours },
  );

function runModel(name, run) {
  const model = MODELS[name] || name;
  const log = join(out, `${name}-${run}.json`);
  const answer = join(out, `${name}-${run}.answer.json`);
  const config = join(out, `mcp-${name}-${run}.json`);
  writeFileSync(
    config,
    JSON.stringify({
      mcpServers: {
        fv: {
          command: process.execPath,
          args: [join(root, 'tools/agent/mcp-server.mjs')],
          env: { FV_AGENT_HOURS: String(hours), FV_AGENT_LOG: log },
        },
      },
    }),
  );
  // a clean environment: the child must not think it is part of another Claude session
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^CLAUDE/i.test(key) && key !== 'ANTHROPIC_API_KEY'));
  // the task itself goes in through standard input: on Windows the command line is started through
  // the shell (it is a script), and a text with spaces would be cut there
  const args = [
    '-p',
    '--model',
    model,
    '--mcp-config',
    config,
    '--strict-mcp-config',
    '--allowedTools',
    'mcp__fv__look,mcp__fv__overview,mcp__fv__prices,mcp__fv__buy,mcp__fv__sell,mcp__fv__fly,mcp__fv__wait,mcp__fv__neighbours,mcp__fv__quarries,mcp__fv__buy_quarry,mcp__fv__hire_driver,mcp__fv__dismiss_driver,mcp__fv__load_ore,mcp__fv__finish',
    '--disallowedTools',
    'Bash,Edit,Write,Read,Glob,Grep,WebFetch,WebSearch,Agent,Task,NotebookEdit,Skill',
    '--output-format',
    'json',
  ];
  return new Promise((done) => {
    const started = Date.now();
    // an empty folder as the working directory: no project instructions, no files to wander into
    const child = spawn('claude', args, {
      cwd: mkdtempSync(join(tmpdir(), 'fv-agent-')),
      env,
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.stdin.end(PROMPT);
    const timer = setTimeout(() => child.kill(), minutesLimit * 60000);
    child.on('close', (code) => {
      clearTimeout(timer);
      writeFileSync(answer, stdout || JSON.stringify({ stderr }));
      let reply;
      try {
        reply = JSON.parse(stdout);
      } catch {
        reply = { error: (stderr || stdout).slice(0, 300) };
      }
      const game = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : null;
      done({
        player: name,
        run,
        score: game ? game.score : null,
        coins: game?.coins ?? null,
        finished: game?.finished ?? false,
        toolCalls: game?.toolCalls ?? 0,
        flights: game?.flights ?? 0,
        quarries: game?.quarries ?? [],
        minutesPlayed: game?.minutesPlayed ?? 0,
        wallSeconds: Math.round((Date.now() - started) / 1000),
        turns: reply.num_turns ?? null,
        costUsd: reply.total_cost_usd ?? null,
        exit: code,
        error: reply.is_error ? String(reply.result || '').slice(0, 200) : reply.error || '',
        words: typeof reply.result === 'string' ? reply.result.slice(0, 600) : '',
      });
    });
  });
}

const rows = [];
// every game goes into the record (tools/agent/stats.jsonl), unless --norecord is given
const keep = !process.argv.includes('--norecord');
const note = arg('note', '');
let client = '';
try {
  client =
    'Claude Code ' +
    execSync('claude --version', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
      .split(' ')[0];
} catch {
  client = 'Claude Code';
}
// the yardsticks
const idle = world();
while (!idle.finished) idle.wait(60);
rows.push({ player: 'does nothing', run: 1, ...idle.result(), toolCalls: 0 });
const plain = world();
rows.push({ player: 'plain trader (code)', run: 1, ...playGreedy(plain), toolCalls: 0 });
if (keep) record(entry({ ...plain.result(), story: plain.log, finished: true }, { bot: 'plain trader (code)', hours, note }));
for (const name of models)
  for (let run = 1; run <= runs; run++) {
    console.log(`playing: ${name}, run ${run} ...`);
    const row = await runModel(name, run);
    rows.push(row);
    console.log(JSON.stringify({ ...row, words: undefined }));
    const log = join(out, `${name}-${run}.json`);
    if (keep && existsSync(log))
      record(
        entry(JSON.parse(readFileSync(log, 'utf8')), {
          bot: name,
          model: MODELS[name] || name,
          hours,
          words: row.words,
          client,
          realSeconds: row.wallSeconds,
          note,
        }),
      );
  }
writeFileSync(join(out, 'results.json'), JSON.stringify({ hours, at: new Date().toISOString(), rows }, null, 1));
if (keep) console.log(`${render()} games in the record (docs/agent-stats.md)`);
console.log('\nplayer               run  score  flights  tool calls  quarries');
for (const r of rows)
  console.log(
    `${String(r.player).padEnd(20)} ${String(r.run).padStart(3)}  ${String(r.score).padStart(5)}  ${String(r.flights).padStart(7)}  ${String(r.toolCalls).padStart(10)}  ${(r.quarries || []).join(', ')}`,
  );
