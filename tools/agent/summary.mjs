// Reads the games the benchmark wrote (tools/agent/out/*.json) and prints what each player did:
// the score, where the coins came from, and the facts that explain it.
//   node tools/agent/summary.mjs [folder]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const folder = process.argv[2] || 'tools/agent/out';
const files = readdirSync(folder)
  .filter((f) => /^[a-z0-9.-]+-\d+\.json$/i.test(f) && !f.startsWith('mcp-'))
  .sort();
const rows = [];
for (const file of files) {
  const game = JSON.parse(readFileSync(join(folder, file), 'utf8'));
  const story = game.story || [];
  const by = (action) => story.filter((s) => s.action === action);
  const quarries = by('buyQuarry').map((s) => `${s.id} at minute ${Math.round(s.t / 60)}`);
  const hired = by('hireDriver').map((s) => `${s.id} at minute ${Math.round(s.t / 60)}`);
  const ore = by('loadOre').reduce((kg, s) => kg + s.kg, 0);
  const bought = by('buy').reduce((kg, s) => kg + s.kg, 0);
  const waited = by('wait').reduce((m, s) => m + s.minutes, 0);
  const lost = by('fly').filter((s) => s.arrived === false).length;
  const markets = new Set(by('fly').map((s) => s.to));
  // the score as the game went on: coins after every tenth of the time
  rows.push({
    player: file.replace('.json', ''),
    score: game.score,
    finished: game.finished,
    fromTrade: game.ledger?.trade ?? 0,
    fromMining: game.ledger?.mining ?? 0,
    toolCalls: game.toolCalls,
    moves: game.actions,
    flights: game.flights,
    marketsVisited: markets.size,
    goodsBoughtKg: Math.round(bought),
    oreHauledKg: Math.round(ore),
    minutesWaited: Math.round(waited),
    minutesPlayed: game.minutesPlayed,
    quarries: quarries.join('; ') || '-',
    drivers: hired.join('; ') || '-',
    leftInHold: game.holdValue,
    caughtInTheAir: lost,
    realSeconds: game.wallSeconds,
  });
}
rows.sort((a, b) => b.score - a.score);
for (const r of rows) console.log(JSON.stringify(r));
