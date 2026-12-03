// Plays a seat of a room by hand (or from a script): one call is one leg of the journey.
//   node tools/agent/play.mjs <name> '<json>' [--url=http://127.0.0.1:8159]
// The JSON says what to do, in this order:
//   { "join": true }                         take the seat
//   { "sell": "all" }  or  { "sell": [["pearls", 150]] }
//   { "quarry": { "buy": "home-iron" } }     buy a quarry (from anywhere); the first buyer owns it
//   { "quarry": { "hire": "home-iron" } }    hire a driver for a quarry of yours
//   { "quarry": { "dismiss": "home-iron" } } pay the driver off
//   { "quarry": { "load": ["home-iron", 300] } }   load ore from the store of your quarry, at its market
//                                            (several keys in one "quarry" are done in the order buy, hire, dismiss, load)
//   { "buy": [["pearls", 170], ["fish", 230]] }
//   { "fly": "skyhaven" }  or  { "wait": 5 }  or  { "finish": true }
// Then it prints, in a few lines, what the seat needs for its next decision: coins, time left, the
// standings, the quarries and their owners, the prices here and what every good sells for elsewhere.
import { roomClient } from './room-client.mjs';

const name = process.argv[2];
const order = JSON.parse(process.argv[3] || '{}');
const url = (process.argv.find((a) => a.startsWith('--url=')) || '--url=http://127.0.0.1:8159').slice(6);
const seat = roomClient(url, name);
const said = [];
const tell = (what, result) => said.push(result.ok ? what : `${what} FAILED: ${result.error}`);

if (order.join) tell('joined', await seat.join());
if (order.sell) {
  const list = order.sell === 'all' ? (await seat.act('look')).hold.map((h) => [h.good, h.kg]) : order.sell;
  for (const [good, kg] of list) {
    const r = await seat.act('sell', { good, kg });
    tell(`sold ${kg} ${good}${r.ok ? ' for ' + r.received : ''}`, r);
  }
}
if (order.quarry) {
  const q = order.quarry;
  if (q.buy) {
    const r = await seat.act('buy_quarry', { quarry: q.buy });
    tell(`bought the quarry ${q.buy}${r.ok ? ' for ' + r.paid : ''}`, r);
  }
  if (q.hire) {
    const r = await seat.act('hire_driver', { quarry: q.hire });
    tell(`hired a driver at ${q.hire}${r.ok ? ', ' + r.wagePerTruckload + ' a truckload' : ''}`, r);
  }
  if (q.dismiss) tell(`paid off the driver at ${q.dismiss}`, await seat.act('dismiss_driver', { quarry: q.dismiss }));
  if (q.load) {
    const [id, kg] = q.load;
    const r = await seat.act('load_ore', { quarry: id, kg });
    tell(r.ok ? `loaded ${r.loaded} ${r.good} from ${id}, ${r.storeKg} left in the store` : `loading from ${id}`, r);
  }
}
for (const [good, kg] of order.buy || []) {
  let r = await seat.act('buy', { good, kg });
  let got = kg;
  // more than the coins or the room allow: take what they do allow
  const allowed = !r.ok && /allow (\d+) kg/.exec(r.error || '');
  if (allowed && Number(allowed[1]) >= 1) {
    got = Number(allowed[1]);
    r = await seat.act('buy', { good, kg: got });
  }
  tell('bought ' + got + ' ' + good + (r.ok ? ' for ' + r.paid : ''), r);
}
if (order.fly) tell(`flew to ${order.fly}`, await seat.act('fly', { market: order.fly }));
if (order.wait) tell(`waited ${order.wait}`, await seat.act('wait', { minutes: order.wait }));
if (order.finish) tell('finished', await seat.act('finish'));

const look = await seat.act('look');
const here = await seat.act('prices');
const all = await seat.act('overview');
const pits = await seat.act('quarries');
const short = (good) => good.slice(0, 4);
console.log(said.join('; ') || '-');
console.log(
  `${look.you} at ${look.at} | coins ${look.coins} | ${look.minutesLeft} min left | hold: ${look.hold.map((h) => `${h.kg} ${h.good}`).join(', ') || 'empty'} | free ${look.freeKg} kg`,
);
console.log('standings: ' + look.standings.map((s) => `${s.player} ${s.score}`).join(', '));
if (pits.ok)
  console.log(
    'quarries: ' +
      pits.quarries
        .map((q) =>
          q.owner
            ? `${q.id} (${q.yours ? 'yours' : q.owner}: store ${q.storeKg} kg, in the ground ${q.inGroundKg} kg, driver ${q.driver})`
            : `${q.id} (free, ${q.price} coins, ${q.good} at ${q.market}, ${q.wagePerTruckload} a truckload)`,
        )
        .join('; '),
  );
if (here.ok)
  console.log(
    `buy here (${here.market}): ` +
      here.goods
        .filter((g) => g.buy !== null)
        .map((g) => `${short(g.good)} ${g.buy}`)
        .join(' '),
  );
if (all.ok)
  for (const m of all.markets) {
    if (m.market === all.at) continue;
    console.log(
      `sell at ${m.market.padEnd(8)} ${String(m.flightMinutes).padStart(4)}m: ` +
        Object.entries(m.sell)
          .filter(([, price]) => price !== '-')
          .map(([good, price]) => `${short(good)} ${price}`)
          .join(' '),
    );
  }
