// The record of every game an AI agent has played: who it was, what it earned, what path it took.
// Kept so that later games can be compared with earlier ones, and so that letting agents into the
// world can be tuned on numbers.
//
//   tools/agent/stats.jsonl   one JSON line per game (kept in git; the benchmark appends to it)
//   docs/agent-stats.md       the same as a table for reading (made by this tool, do not edit by hand)
//
//   node tools/agent/stats.mjs                                   rebuild docs/agent-stats.md
//   node tools/agent/stats.mjs --import=<folder> --date=<ISO>    add the games of a folder the benchmark wrote
//                              [--hours=2] [--note=text]
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join(root, 'tools/agent/stats.jsonl');
const PAGE = join(root, 'docs/agent-stats.md');
export const MODEL_NAMES = { sonnet: 'Claude Sonnet 5.5', opus: 'Claude Opus 5.5', fable: 'Claude Fable 5.2' };
export const ROLE = 'trader with a cargo seaplane (400 kg)';

const build = () => {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
};

// The path a player took, worked out from the story of its game: the log of the agent world, or the
// log of a seat of a room - both write the same moves under the same names (buyQuarry, hireDriver,
// loadOre among them), so quarries are recorded for a shared world the same way as for a game alone.
export function career(game) {
  const story = game.story || [];
  const by = (action) => story.filter((s) => s.action === action);
  const sum = (list, key) => list.reduce((total, s) => total + (s[key] || 0), 0);
  const top = (map, n = 4) =>
    Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([what, amount]) => `${what} ${Math.round(amount)}`);
  const boughtKg = {};
  const soldCoins = {};
  for (const s of by('buy')) boughtKg[`${s.good} at ${s.market}`] = (boughtKg[`${s.good} at ${s.market}`] || 0) + s.kg;
  for (const s of by('sell')) soldCoins[`${s.good} at ${s.market}`] = (soldCoins[`${s.good} at ${s.market}`] || 0) + s.coins;
  // the coins as the game went on, every quarter of an hour (only games recorded with the coins of every move)
  const timeline = [];
  if (story.some((s) => s.coinsNow !== undefined)) {
    let last = null;
    for (let minute = 15; minute <= (game.minutesPlayed || 0) + 14; minute += 15) {
      for (const s of story) if (s.t <= minute * 60 && s.coinsNow !== undefined) last = s.coinsNow;
      if (last !== null) timeline.push(last);
    }
  }
  return {
    quarries: by('buyQuarry').map((s) => `${s.id} at minute ${Math.round(s.t / 60)}`),
    drivers: by('hireDriver').map((s) => `${s.id} at minute ${Math.round(s.t / 60)}`),
    oreHauledKg: Math.round(sum(by('loadOre'), 'kg')),
    goodsBoughtKg: Math.round(sum(by('buy'), 'kg')),
    mostBought: top(boughtKg),
    bestSales: top(soldCoins),
    marketsVisited: new Set(by('fly').map((s) => s.to)).size,
    flights: game.flights ?? by('fly').length,
    moves: game.actions ?? story.length,
    minutesWaited: Math.round(sum(by('wait'), 'minutes')),
    caughtInTheAir: by('fly').filter((s) => s.arrived === false).length,
    leftInHold: game.holdValue || 0,
    coinsEvery15Minutes: timeline,
  };
}

// One line of the record. game: what the MCP server (or the code) wrote; more: who played and how.
export function entry(game, more) {
  const startCoins = more.startCoins ?? 1500;
  return {
    date: more.date || new Date().toISOString(),
    bot: more.bot,
    model: more.model || '',
    role: more.role || ROLE,
    world: more.world || 'alone in its own copy of the world',
    hours: more.hours ?? 2,
    startCoins,
    score: game.score,
    earned: game.score - startCoins,
    fromTrade: game.ledger?.trade ?? null,
    fromOre: game.ledger?.mining ?? null,
    finished: game.finished !== false,
    toolCalls: game.toolCalls ?? 0,
    realSeconds: game.wallSeconds ?? more.realSeconds ?? null,
    career: career(game),
    words: more.words || '',
    client: more.client || '',
    build: more.build ?? build(),
    note: more.note || '',
  };
}

export function record(row) {
  appendFileSync(FILE, JSON.stringify(row) + '\n');
}

export function readAll() {
  if (!existsSync(FILE)) return [];
  return readFileSync(FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

// Rebuilds the page for reading from the record.
export function render() {
  const rows = readAll().sort((a, b) => a.date.localeCompare(b.date));
  const day = (iso) => iso.slice(0, 16).replace('T', ' ');
  const out = [];
  out.push('# Games played by AI agents', '');
  out.push(
    'Every game an agent has played through the MCP server (`docs/agents.md`), oldest first. Made by `node tools/agent/stats.mjs` from `tools/agent/stats.jsonl`; do not edit by hand. The benchmark adds a line after every game.',
    '',
  );
  out.push('"Earned" is the score minus the coins at the start. "From trade" and "from ore" are the books of the game.', '');
  // per bot
  // alone or in a shared world, and for how long: only like is compared with like
  const kind = (r) => `${r.world.startsWith('shared') ? 'shared world' : 'alone'}, ${r.hours} h`;
  const groups = [...new Set(rows.map((r) => `${r.bot}|${kind(r)}`))];
  out.push('## By player', '', '| Player | Kind of game | Games | Average earned | Best | Worst |', '|---|---|---|---|---|---|');
  const summary = groups
    .map((group) => {
      const list = rows.filter((r) => `${r.bot}|${kind(r)}` === group);
      const earned = list.map((r) => r.earned);
      return {
        bot: list[0].bot,
        kind: kind(list[0]),
        games: list.length,
        average: Math.round(earned.reduce((x, y) => x + y, 0) / earned.length),
        best: Math.max(...earned),
        worst: Math.min(...earned),
      };
    })
    .sort((x, y) => x.kind.localeCompare(y.kind) || y.average - x.average);
  for (const g of summary) out.push(`| ${MODEL_NAMES[g.bot] || g.bot} | ${g.kind} | ${g.games} | ${g.average} | ${g.best} | ${g.worst} |`);
  out.push('', 'Games are grouped by kind (alone or in a shared world, and the length), so that only like is compared with like.', '');
  out.push(
    '## Every game',
    '',
    '| Date (UTC) | Player | Role | World | Hours | Earned | Score | From trade | From ore | Flights | Tool calls | Real time, s |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  );
  for (const r of rows)
    out.push(
      `| ${day(r.date)} | ${MODEL_NAMES[r.bot] || r.bot} | ${r.role} | ${r.world} | ${r.hours} | ${r.earned} | ${r.score} | ${r.fromTrade ?? '-'} | ${r.fromOre ?? '-'} | ${r.career.flights} | ${r.toolCalls || '-'} | ${r.realSeconds ?? '-'} |`,
    );
  out.push('', '## The path of each game', '');
  for (const r of rows) {
    const c = r.career;
    out.push(`### ${day(r.date)} — ${MODEL_NAMES[r.bot] || r.bot}: earned ${r.earned}`, '');
    out.push(`- Quarries: ${c.quarries.join('; ') || 'none'}. Drivers: ${c.drivers.join('; ') || 'none'}. Ore hauled: ${c.oreHauledKg} kg.`);
    out.push(`- Bought most (kg): ${c.mostBought.join(', ') || 'nothing'}.`);
    out.push(`- Best sales (coins): ${c.bestSales.join(', ') || 'none'}.`);
    out.push(
      `- ${c.flights} flights to ${c.marketsVisited} markets, ${c.moves} moves, ${c.minutesWaited} minutes waited, caught in the air ${c.caughtInTheAir} times, cargo left unsold worth ${c.leftInHold}.`,
    );
    if (c.coinsEvery15Minutes.length) out.push(`- Coins every 15 minutes: ${c.coinsEvery15Minutes.join(' → ')}.`);
    if (r.words) out.push(`- In its own words: ${r.words.replace(/\s+/g, ' ').replace(/\*\*/g, '').trim()}`);
    if (r.note) out.push(`- Note: ${r.note}`);
    out.push(`- Game build \`${r.build || '?'}\`${r.client ? `, ${r.client}` : ''}.`, '');
  }
  writeFileSync(PAGE, out.join('\n'));
  return rows.length;
}

// ----- command line -----
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, def) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : def;
  };
  const folder = arg('import', '');
  if (folder) {
    const files = readdirSync(folder)
      .filter((f) => /^[a-z0-9.]+-\d+\.json$/i.test(f) && !f.startsWith('mcp-'))
      .sort();
    for (const file of files) {
      const game = JSON.parse(readFileSync(join(folder, file), 'utf8'));
      const bot = file.replace(/-\d+\.json$/, '');
      let words = '';
      const answer = join(folder, file.replace('.json', '.answer.json'));
      if (existsSync(answer)) {
        try {
          words = String(JSON.parse(readFileSync(answer, 'utf8')).result || '').slice(0, 900);
        } catch {
          words = '';
        }
      }
      record(
        entry(game, {
          // the moment the game was finished: the time the file was last written
          date: arg('date', statSync(join(folder, file)).mtime.toISOString()),
          bot,
          model: { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', fable: 'claude-fable-5-2' }[bot] || '',
          hours: Number(arg('hours', 2)),
          words,
          client: arg('client', ''),
          build: arg('build', undefined),
          note: arg('note', ''),
        }),
      );
      console.log('recorded', file);
    }
  }
  console.log(`${render()} games in ${PAGE}`);
}
