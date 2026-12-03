// What a trader earns per hold on the best trips of the economy, and what an ore run brings: a
// table for balancing the goods against each other.
//
//   node tools/economy/loops.mjs [--valueDepth=0.75] [--capacity=400] [--coins=1500]
//
// For every pair of markets and every good: buy as much as the coins and the hold allow where it is
// cheap, sell it all at the other market, both at once on fresh prices. The ten best are printed, the
// best trip of every good, and the ore of every quarry sold at its best market.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Economy } from '../../packages/game-core/src/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.slice(name.length + 3)) : def;
};
const def = JSON.parse(readFileSync(join(root, 'data/economy.json'), 'utf8'));
const capacity = arg('capacity', 400);
const coins = arg('coins', 1500);
const config = { ...def.config };
if (process.argv.some((a) => a.startsWith('--valueDepth='))) config.valueDepth = arg('valueDepth', 0);

export function bestTrips(economyDef, { capacity = 400, coins = 1500 } = {}) {
  const trips = [];
  const fresh = () => new Economy(economyDef, { coins });
  const probe = fresh();
  const markets = probe.markets.filter((m) => !m.far);
  for (const good of probe.goods) {
    if (good.ore) continue;
    for (const from of markets) {
      if (probe.price(from.id, good.id) === null) continue;
      for (const to of markets) {
        if (to === from || probe.price(to.id, good.id) === null) continue;
        const eco = fresh();
        const kg = Math.floor(eco.affordable(from.id, good.id, capacity));
        if (kg < 1) continue;
        const before = eco.wallet.coins;
        eco.buy(from.id, good.id, kg, capacity);
        const paid = before - eco.wallet.coins;
        eco.sell(to.id, good.id, kg);
        const profit = eco.wallet.coins - before;
        trips.push({ good: good.id, from: from.id, to: to.id, kg, paid, profit });
      }
    }
  }
  return trips.sort((a, b) => b.profit - a.profit);
}

export function oreRuns(economyDef, capacity = 400) {
  const eco = new Economy(economyDef, { coins: 0 });
  return eco.quarries
    .filter((q) => !eco.marketById.get(q.market)?.far)
    .map((q) => {
      let best = null;
      for (const m of eco.markets) {
        if (m.far) continue;
        const coinsFor = eco.revenue(m.id, q.good, capacity);
        if (coinsFor !== null && (!best || coinsFor > best.coins)) best = { market: m.id, coins: Math.round(coinsFor) };
      }
      return { quarry: q.id, good: q.good, price: q.price, best };
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const economyDef = { ...def, config };
  const trips = bestTrips(economyDef, { capacity, coins });
  console.log(`valueDepth ${config.valueDepth || 0}, hold ${capacity} kg, ${coins} coins`);
  console.log('the ten best trips:');
  for (const t of trips.slice(0, 10))
    console.log(
      `  ${t.good.padEnd(9)} ${t.from.padEnd(9)} -> ${t.to.padEnd(9)} ${String(t.kg).padStart(4)} kg  paid ${String(t.paid).padStart(5)}  profit ${String(t.profit).padStart(5)}`,
    );
  console.log('the best trip of every good:');
  const seen = new Set();
  for (const t of trips) {
    if (seen.has(t.good)) continue;
    seen.add(t.good);
    console.log(
      `  ${t.good.padEnd(9)} ${t.from.padEnd(9)} -> ${t.to.padEnd(9)} ${String(t.kg).padStart(4)} kg  profit ${String(t.profit).padStart(5)}`,
    );
  }
  console.log('a hold of ore from each quarry, at its best market (before the wage of a driver):');
  for (const o of oreRuns(economyDef, capacity))
    console.log(
      `  ${o.quarry.padEnd(14)} ${o.good.padEnd(8)} quarry costs ${String(o.price).padStart(5)}  ${capacity} kg bring ${o.best.coins} at ${o.best.market}`,
    );
}
