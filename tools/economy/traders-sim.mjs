// What the resident traders do to the prices: a run of the rules without the screen.
//
//   node tools/economy/traders-sim.mjs [hours=2] [key=value ...]
//
// For 0 traders and for the number in data/residents.json it prints what the best trade route of
// the player brings per kilogram (on average over the run and at its worst), how far the prices
// have moved, and what every trader has done. Any lever of the residents can be set: count=4
// minMargin=0.4 capacityFactor=0.5 ...

import { readFileSync } from 'node:fs';
import { Economy, Residents, residentPlaces } from '../../packages/game-core/src/index.js';

const json = (path) => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
const economyDef = json('data/economy.json');
const residentsDef = json('data/residents.json');
const world = json('data/worlds/archipelago.json');

const hours = Number(process.argv[2]) || 2;
const overrides = {};
for (const arg of process.argv.slice(3)) {
  const [key, value] = arg.split('=');
  overrides[key] = Number(value);
}

function run(config) {
  const economy = new Economy(economyDef, { coins: 0 });
  const residents = new Residents(
    { ...residentsDef, config: { ...(residentsDef.config || {}), ...config } },
    economy,
    residentPlaces(world, economyDef),
  );
  const dt = 1;
  let sum = 0;
  let worst = Infinity;
  let samples = 0;
  let moved = 0;
  for (let t = 0; t < hours * 3600; t += dt) {
    economy.tick(dt);
    residents.tick(dt);
    if (t % 30) continue;
    const best = economy.routes(1)[0];
    const margin = best ? best.margin : 0;
    sum += margin;
    worst = Math.min(worst, margin);
    samples++;
    let m = 0;
    for (const kg of Object.values(economy.glut)) m = Math.max(m, Math.abs(kg));
    moved += m;
  }
  return { economy, residents, average: sum / samples, worst, moved: moved / samples };
}

const calm = run({ ...overrides, count: 0 });
const busy = run(overrides);
const fmt = (x) => x.toFixed(2);
console.log(`run of ${hours} h of game time`);
console.log(
  `best route of the player, coins per kg: nobody trades ${fmt(calm.average)} | with traders ${fmt(busy.average)} on average, ${fmt(busy.worst)} at worst`,
);
console.log(`share of the profit left to the player: ${Math.round((busy.average / calm.average) * 100)}%`);
console.log(`the most pushed price is off by ${Math.round(busy.moved)} kg on average (market depth ${economyDef.config.depth} kg)`);
const goodName = new Map(economyDef.goods.map((g) => [g.id, g.name]));
for (const v of busy.residents.view()) {
  if (!v.active) continue;
  console.log(
    `  ${v.name.padEnd(14)} ${v.kind.padEnd(5)} trips ${String(v.trips).padStart(3)}  profit ${String(Math.round(v.profit)).padStart(6)}  coins ${String(v.coins).padStart(6)}  ` +
      (v.phase === 'travel' ? `-> ${v.to} with ${v.kg} kg of ${goodName.get(v.good) || 'nothing'}` : `rests at ${v.at}`),
  );
}
console.log('last deals:');
for (const n of busy.residents.news)
  console.log(`  ${Math.round(n.t)} s  ${n.name}: ${n.kg} kg ${goodName.get(n.good)} -> ${n.market} for ${n.coins} (profit ${n.profit})`);
