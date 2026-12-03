import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { ArchipelagoWorld } from '../../client/src/world/archipelago-world.js';
import { Reputation, Economy, MissionSystem, REPUTATION_RANKS, REPUTATION_DEEDS, DEFAULT_REPUTATION_CONFIG } from '../src/index.js';

const def = readJson('data/cultures.json');
const world = readJson('data/worlds/archipelago.json');
const economyDef = readJson('data/economy.json');
const cargo = readJson('data/missions/cargo.json');
const trials = readJson('data/trials.json');
const secrets = readJson('data/secrets.json');
const airfields = new ArchipelagoWorld(world).airfields;

const create = (coins = 0) => {
  const wallet = { coins };
  return { wallet, rep: new Reputation(def, world, economyDef, wallet) };
};
const missions = new MissionSystem(cargo, airfields);
const mission = (id) => missions.byId.get(id);
// the islands whose name is not zero
const touched = (rep) =>
  Object.keys(rep.points)
    .filter((id) => rep.points[id] !== 0)
    .sort();
const near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-9, `${text}: ${a} against ${b}`);

test('the file of cultures is consistent with the world and the economy', () => {
  const { rep } = create();
  const islands = new Map(world.islands.map((i) => [i.id, i]));
  const withMarket = new Set(
    economyDef.markets.map((m) => (m.airfield ? world.islands.find((i) => (i.airfields || []).some((a) => a.id === m.airfield)).id : m.island)),
  );
  for (const island of world.islands) {
    const lived = withMarket.has(island.id) || (island.airfields || []).length > 0;
    if (lived) assert.ok(rep.byIsland.has(island.id), `the island "${island.id}" has a market or an airfield, so it has a culture`);
  }
  for (const m of economyDef.markets) assert.ok(rep.islandOfMarket(m.id), `the market "${m.id}" belongs to a people`);
  for (const a of airfields) assert.ok(rep.islandOfAirfield(a.id), `the airfield "${a.id}" belongs to a people`);
  assert.deepEqual(Object.keys(def.ranks), REPUTATION_RANKS, 'the file names every rank, in order');
  for (const deed of REPUTATION_DEEDS) assert.ok(def.deeds[deed], `the deed "${deed}" has a name for the menu`);
  const seen = new Set();
  for (const c of def.cultures) {
    assert.ok(islands.has(c.island), `${c.island} is an island of the world`);
    assert.ok(c.people && c.text.length > 60, `${c.island}: the people have a name and a story`);
    for (const rank of REPUTATION_RANKS) assert.ok(c.greetings[rank]?.length > 5, `${c.island}: a greeting for the rank "${rank}"`);
    assert.deepEqual(Object.keys(c.values).sort(), [...REPUTATION_DEEDS].sort(), `${c.island}: a weight for every deed and nothing else`);
    for (const deed of REPUTATION_DEEDS)
      assert.ok(Number.isFinite(c.values[deed]) && c.values[deed] >= 0 && c.values[deed] <= 3, `${c.island}: the weight of "${deed}"`);
    assert.ok(Math.max(...Object.values(c.values)) >= 1.5, `${c.island}: there is something these people value much`);
    for (const [good, factor] of Object.entries(c.goods || {})) assert.ok(factor > 1 && factor <= 3, `${c.island}: the good "${good}" is waited for`);
    // an island without a market cannot be traded with, and says so
    if (!withMarket.has(c.island)) assert.equal(c.values.trade, 0, `${c.island} has no market`);
    seen.add(JSON.stringify(c.values));
  }
  assert.equal(seen.size, def.cultures.length, 'no two peoples value the same things in the same way');
  // the cube worlds and the fires of the mission file stand where somebody lives
  for (const t of trials.trials) assert.ok(rep.islandOfAirfield(t.airfield), `the cube world "${t.id}" is on an island with people`);
  for (const m of missions.missions.filter((x) => x.fire)) assert.ok(rep.islandOfPoint(m.to), `the fire of "${m.id}" burns on an island with people`);
});

test('a place belongs to the island it is on or near; the Moon is only itself; the open sea is nobody', () => {
  const { rep } = create();
  assert.equal(rep.islandAt(0, 0, 100), 'home');
  assert.equal(rep.islandAt(6500, 15000, 0), 'dunes');
  const moon = world.islands.find((i) => i.id === 'moon');
  assert.equal(rep.islandAt(moon.north, moon.east, moon.altitude + 50), 'moon', 'on the Moon');
  assert.notEqual(rep.islandAt(moon.north, moon.east, 300), 'moon', 'low under the Moon is not the Moon');
  assert.equal(rep.islandAt(0, 0, 20000), null, 'high above the home island there is nobody');
  assert.equal(rep.islandAt(-17000, -3000, 0), null, 'the open sea');
  // just off the shore still counts, far off does not
  const dunes = world.islands.find((i) => i.id === 'dunes');
  assert.equal(rep.islandAt(dunes.north + dunes.size / 2 + rep.config.near - 10, dunes.east, 0), 'dunes');
  assert.equal(rep.islandAt(dunes.north + dunes.size / 2 + rep.config.near + 10, dunes.east, 0), null);
  // every hidden thing that stands on an island is credited to that island
  const place = (id) => {
    const s = secrets.secrets.find((x) => x.id === id);
    return rep.islandAt(s.north, s.east, s.altitude || 0);
  };
  assert.equal(place('circle-home'), 'home');
  assert.equal(place('pyramid-dunes'), 'dunes');
  assert.equal(place('crater-ember'), 'ember');
  assert.equal(place('snowman-frost'), 'frost');
  assert.equal(place('hermit-stacks'), 'stacks');
  assert.equal(place('heart-skyhaven'), 'skyhaven');
  assert.equal(place('sign-crown'), 'crown');
  assert.equal(place('nest-aerie'), 'aerie');
  assert.equal(place('pearl-shoal'), 'shoal');
  assert.equal(place('hammock-lagoon'), 'lagoon');
  assert.equal(place('flag-moon'), 'moon');
  assert.equal(place('ghost-ship'), null);
});

test('a delivered mission adds to the island it was brought to and, by half, to the one it came from - and to no other', () => {
  const { rep } = create();
  const c = rep.config;
  const m = mission('mail-dunes'); // home -> dunes, 100 coins
  const moved = rep.missionDelivered(m, 100);
  const worth = c.missionBase + 100 / c.missionPerCoins;
  near(rep.points.dunes, worth * rep.byIsland.get('dunes').values.mission, 'the island of the delivery');
  near(rep.points.home, worth * c.missionFromShare * rep.byIsland.get('home').values.mission, 'the island of the loading');
  near(moved, rep.points.dunes + rep.points.home, 'what the method says it moved');
  assert.deepEqual(touched(rep), ['dunes', 'home']);
});

test('a better paid mission is worth more, up to a limit; a mission inside one island counts once', () => {
  const c = DEFAULT_REPUTATION_CONFIG;
  const gain = (id, reward) => {
    const { rep } = create();
    rep.missionDelivered(mission(id), reward);
    return rep;
  };
  const small = gain('medicine-frost', 90).points.frost;
  const big = gain('medicine-frost', 360).points.frost;
  assert.ok(big > small * 1.5, `${big} against ${small}`);
  const huge = gain('medicine-frost', 1e6).points.frost;
  near(huge, (c.missionBase + c.missionMax) * 1.6, 'the limit'); // Frost values missions 1.6
  // the forester's hut is on the home island, where the mission starts
  const inside = gain('heli-forester', 200);
  near(inside.points.home, c.missionBase + 2, 'once, not once and a half');
  assert.deepEqual(touched(inside), ['home']);
  // a hunt and a ring course belong to the island they are flown at
  assert.deepEqual(touched(gain('hunt-lagoon', 900)), ['lagoon']);
  assert.deepEqual(touched(gain('hunt-stacks', 350)), ['stacks']);
  assert.deepEqual(touched(gain('rings-home', 220)), ['home']);
  // cargo picked up at sea is credited where it was brought
  assert.deepEqual(touched(gain('airdrop-stacks', 220)), ['home', 'stacks']);
});

test('a find, a cube world, a pirate and a fire move the island they happened at, and only it', () => {
  const c = DEFAULT_REPUTATION_CONFIG;
  let { rep } = create();
  const ember = world.islands.find((i) => i.id === 'ember');
  rep.thingFound('crater-ember', ember.north - 550, ember.east + 250, 400);
  near(rep.points.ember, c.findPoints * 0.6, 'a find on Ember (they care little)');
  assert.deepEqual(touched(rep), ['ember']);
  assert.equal(rep.thingFound('crater-ember', ember.north, ember.east, 400), 0, 'the same thing counts once');
  assert.equal(rep.thingFound('ghost-ship', -17000, -3000, 0), 0, 'a thing of the open sea is nobody');
  assert.deepEqual(touched(rep), ['ember']);

  ({ rep } = create());
  rep.worldFinished('sky-ladder', 'skyhaven');
  near(rep.points.skyhaven, c.trialPoints * 1.5, 'the cube world of Skyhaven');
  assert.equal(rep.worldFinished('sky-ladder', 'skyhaven'), 0, 'a second run adds nothing');
  assert.deepEqual(touched(rep), ['skyhaven']);

  ({ rep } = create());
  const lagoon = world.islands.find((i) => i.id === 'lagoon');
  rep.pirateShot(lagoon.north + 300, lagoon.east, 400);
  rep.pirateShot(lagoon.north + 300, lagoon.east, 400);
  near(rep.points.lagoon, 2 * c.piratePoints * 2, 'two pirates over the lagoon (they count double there)');
  assert.equal(rep.pirateShot(-17000, -3000, 500), 0, 'a pirate shot down over the open sea is nobody');
  assert.deepEqual(touched(rep), ['lagoon']);

  ({ rep } = create());
  rep.fireOut(mission('fire-dunes').to);
  near(rep.points.dunes, c.firePoints * 1.5, 'the fire of the oasis');
  assert.deepEqual(touched(rep), ['dunes']);
});

test('lost cargo and a crash on a runway take from the name, never below zero', () => {
  const { rep } = create();
  const c = rep.config;
  rep.grant(20);
  rep.events.length = 0;
  rep.cargoLost(mission('tools-ember')); // dunes -> ember
  near(rep.points.ember, 20 - c.cargoLostPoints, 'the island that waited');
  near(rep.points.dunes, 20 - c.cargoLostPoints, 'the island that gave the cargo');
  assert.equal(rep.points.home, 20);
  rep.crashedAt('frost');
  near(rep.points.frost, 20 - c.crashPoints, 'a wreck on the runway of Frost');
  assert.equal(rep.points.home, 20);
  for (let i = 0; i < 10; i++) rep.crashedAt('frost');
  assert.equal(rep.points.frost, 0, 'not below zero');
  // the two factors are the levers of all gains and of all losses
  const loud = create().rep;
  loud.config.gainFactor = 3;
  loud.config.lossFactor = 0.5;
  loud.pirateShot(0, 0, 100);
  near(loud.points.home, 3 * c.piratePoints, 'gain times three');
  loud.crashedAt('home');
  near(loud.points.home, 3 * c.piratePoints - 0.5 * c.crashPoints, 'loss by half');
});

test('goods the island needs add to the name by the profit of the sale; the rest add nothing', () => {
  const { rep } = create();
  // Dunes: fish is dear (1.5) and waited for, spice is made there (0.6), tools are at 1.2
  assert.equal(rep.goodsSold('dunes', 'spice', 500, 500), 0, 'what the island makes itself');
  assert.equal(rep.goodsSold('dunes', 'tools', 500, 500), 0, 'what it does not need much');
  assert.equal(rep.goodsSold('dunes', 'moonstone', 500, 500), 0, 'what its market does not trade');
  assert.equal(rep.goodsSold('nowhere', 'fish', 500, 500), 0, 'a market that does not exist');
  assert.equal(rep.goodsSold('dunes', 'fish', 500, 0), 0, 'a sale without profit');
  assert.equal(rep.goodsSold('dunes', 'fish', 500, -80), 0, 'a sale at a loss');
  assert.deepEqual(touched(rep), []);
  const timber = rep.goodsSold('dunes', 'timber', 300, 150);
  assert.ok(timber > 0 && rep.points.dunes === timber);
  assert.deepEqual(touched(rep), ['dunes']);
  // a good the people wait for counts more than another needed good with the same profit
  const a = create().rep;
  const b = create().rep;
  near(a.goodsSold('dunes', 'ice', 300, 150), 2 * b.goodsSold('dunes', 'timber', 300, 150), 'ice in the desert counts double');
  // the profit is never counted above the coins of the sale itself
  const d = create().rep;
  const e = create().rep;
  near(d.goodsSold('dunes', 'timber', 100, 5000), e.goodsSold('dunes', 'timber', 100, 100), 'profit above the sale');
});

test('trade has diminishing returns: the appetite of an island fills up and comes back with time', () => {
  const { rep } = create();
  const c = rep.config;
  const weight = rep.byIsland.get('frost').values.trade; // 1
  const first = rep.goodsSold('frost', 'spice', 400, 400);
  const second = rep.goodsSold('frost', 'spice', 400, 400);
  const third = rep.goodsSold('frost', 'spice', 400, 400);
  assert.ok(second < first * 0.6 && third < second * 0.6, `each next load is worth less: ${first}, ${second}, ${third}`);
  // one sale or the same sale in pieces is worth the same
  const pieces = create().rep;
  for (let i = 0; i < 12; i++) pieces.goodsSold('frost', 'spice', 100, 100);
  near(pieces.points.frost, rep.points.frost, 'in pieces');
  // however much is brought at once, one filling gives tradeMax points at most
  const flood = create().rep;
  flood.goodsSold('frost', 'spice', 1e7, 1e7);
  near(flood.points.frost, c.tradeMax * weight, 'the limit of one filling');
  assert.ok(flood.goodsSold('frost', 'spice', 5000, 5000) < 1e-6, 'a full island wants no more');
  // ... until time has passed
  for (let t = 0; t < 3 * c.tradeRecoverSeconds; t += 10) flood.tick(10);
  const later = flood.goodsSold('frost', 'spice', 400, 400);
  assert.ok(later > first * 0.9, `after three recovery times a load is worth nearly what the first was: ${later} against ${first}`);
  // the appetite of one island says nothing about another
  near(flood.goodsSold('ember', 'tools', 400, 400), create().rep.goodsSold('ember', 'tools', 400, 400), 'another island');
});

// The game's glue between the economy and the reputation, as game.js has it.
const trader = (coins = 100000) => {
  const wallet = { coins };
  const eco = new Economy(economyDef, wallet);
  const rep = new Reputation(def, world, economyDef, wallet);
  eco.priceEdge = (market) => rep.edge(market);
  const sell = (market, good, kg, who) => {
    const problem = eco.sell(market, good, kg, who);
    if (!problem && !who) rep.goodsSold(market, good, eco.lastSale.revenue, eco.lastSale.profit);
    return problem;
  };
  return { wallet, eco, rep, sell };
};

test('buying goods at a market and selling them back there gains next to nothing', () => {
  const { eco, rep, sell, wallet } = trader();
  // fruit is needed on Frost (1.7) and waited for: the best case for a cheat
  for (let i = 0; i < 30; i++) {
    assert.equal(eco.buy('frost', 'fruit', 300, 400), '');
    assert.equal(sell('frost', 'fruit', 300), '');
    eco.tick(600);
    rep.tick(600);
  }
  assert.ok(wallet.coins < 100000, 'coins were lost on the spread');
  assert.ok(rep.points.frost < 0.01, `thirty rounds of buying and selling back gave ${rep.points.frost} points`);
  // the honest way: the same fruit bought where it grows
  const honest = trader();
  assert.equal(honest.eco.buy('dunes', 'fruit', 300, 400), '');
  assert.equal(honest.sell('frost', 'fruit', 300), '');
  assert.ok(honest.rep.points.frost > 3, `one honest load gave ${honest.rep.points.frost} points`);
  assert.deepEqual(touched(honest.rep), ['frost']);
  // goods bought on the spot do not ride on cheap ones already in the hold
  const mixed = trader();
  assert.equal(mixed.eco.buy('dunes', 'fruit', 100, 400), '');
  assert.equal(mixed.eco.buy('frost', 'fruit', 300, 400), '');
  assert.equal(mixed.sell('frost', 'fruit', 400), '');
  const alone = trader();
  assert.equal(alone.eco.buy('dunes', 'fruit', 100, 400), '');
  assert.equal(alone.sell('frost', 'fruit', 100), '');
  assert.ok(mixed.rep.points.frost < alone.rep.points.frost, 'buying more on the spot only eats the profit');
});

test('ranks follow the points; every rank gives its gift once, and says so', () => {
  const { rep, wallet } = create(10);
  const c = rep.config;
  assert.equal(rep.rank('dunes'), 'stranger');
  rep.grant(c.guestAt - 1);
  assert.equal(rep.rank('dunes'), 'stranger');
  assert.equal(rep.events.length, 0);
  assert.equal(wallet.coins, 10, 'nothing is given to a stranger');
  // one mission to Dunes takes the player over the line there
  rep.missionDelivered(mission('mail-dunes'), 100);
  assert.equal(rep.rank('dunes'), 'guest');
  assert.equal(rep.rank('home'), 'guest');
  assert.equal(rep.rank('frost'), 'stranger');
  const dunes = rep.events.filter((e) => e.island === 'dunes');
  assert.deepEqual(
    dunes.map((e) => e.type),
    ['rank', 'gift'],
  );
  assert.equal(dunes[0].rankName, 'гость');
  assert.equal(dunes[0].up, true);
  assert.equal(dunes[0].greeting, def.cultures.find((x) => x.island === 'dunes').greetings.guest);
  assert.equal(dunes[1].coins, c.guestGift);
  assert.equal(wallet.coins, 10 + 2 * c.guestGift, 'the gifts of Dunes and of the home island');
  assert.equal(rep.earned, 2 * c.guestGift);
  // the rank is lost and reached again: it is said, but the gift is not paid twice
  rep.events.length = 0;
  for (let i = 0; i < 3; i++) rep.crashedAt('dunes');
  assert.equal(rep.rank('dunes'), 'stranger');
  assert.deepEqual(
    rep.events.map((e) => [e.type, e.rank, e.up]),
    [['rank', 'stranger', false]],
  );
  rep.events.length = 0;
  rep.missionDelivered(mission('fire-dunes'), 420);
  rep.fireOut(mission('fire-dunes').to);
  assert.equal(rep.rank('dunes'), 'guest');
  assert.deepEqual(
    rep.events.map((e) => e.type),
    ['rank'],
  );
  assert.equal(wallet.coins, 10 + 2 * c.guestGift);
  // a jump over two ranks pays both gifts; the name stops at 100
  const before = wallet.coins;
  rep.events.length = 0;
  rep._change('moon', 500, 'grant');
  assert.equal(rep.points.moon, 100);
  assert.equal(rep.rank('moon'), 'own');
  assert.equal(wallet.coins, before + c.guestGift + c.friendGift + c.ownGift);
  assert.deepEqual(
    rep.events.map((e) => e.type),
    ['rank', 'gift', 'gift', 'gift'],
  );
});

test('the price edge of a rank is given to the player and not to another account', () => {
  const { eco, rep } = trader();
  const other = eco.account('agent:test', 100000);
  const costs = (who) => {
    const before = who.wallet.coins;
    assert.equal(eco.buy('skyhaven', 'tools', 100, 400, who), '');
    const cost = before - who.wallet.coins;
    eco.glut = {};
    const mid = who.wallet.coins;
    assert.equal(eco.sell('skyhaven', 'tools', 100, who), '');
    const revenue = who.wallet.coins - mid;
    eco.glut = {};
    return { cost, revenue };
  };
  // a stranger pays what everybody pays
  assert.deepEqual(costs(eco.player), costs(other));
  const plain = costs(other);
  assert.equal(eco.edge('skyhaven'), 0);
  // one of us on Skyhaven
  rep._change('skyhaven', 100, 'grant');
  assert.equal(rep.rank('skyhaven'), 'own');
  near(eco.edge('skyhaven'), rep.config.edgeTop, 'the edge the economy uses');
  assert.equal(eco.edge('skyhaven', other), 0, 'another account has no edge');
  assert.equal(eco.edge('dunes'), 0, 'and the player has none where he is a stranger');
  const mine = costs(eco.player);
  assert.deepEqual(costs(other), plain, 'the other account trades at the prices it had');
  assert.ok(Math.abs(mine.cost - plain.cost * (1 - rep.config.edgeTop)) <= 1, `the player buys cheaper: ${mine.cost} against ${plain.cost}`);
  assert.ok(Math.abs(mine.revenue - plain.revenue * (1 + rep.config.edgeTop)) <= 1, `and sells dearer: ${mine.revenue} against ${plain.revenue}`);
  // the common prices everybody sees are not touched
  const fresh = new Economy(economyDef, { coins: 0 });
  assert.equal(eco.price('skyhaven', 'tools'), fresh.price('skyhaven', 'tools'));
  assert.equal(eco.buyPrice('skyhaven', 'tools'), fresh.buyPrice('skyhaven', 'tools'));
  assert.deepEqual(eco.quote('skyhaven'), fresh.quote('skyhaven'));
  // what the coins allow follows the edge
  eco.player.wallet.coins = 400;
  other.wallet.coins = 400;
  assert.ok(eco.affordable('skyhaven', 'tools', 4000) > eco.affordable('skyhaven', 'tools', 4000, other));
  // the edge by ranks
  const ranks = create().rep;
  const edges = [0];
  for (const at of [ranks.config.guestAt, ranks.config.friendAt, ranks.config.ownAt]) {
    ranks._change('skyhaven', at - ranks.points.skyhaven, 'grant');
    edges.push(ranks.edge('skyhaven'));
  }
  assert.ok(edges[1] > 0 && edges[2] > edges[1] && edges[3] > edges[2], `the edge grows with the rank: ${edges}`);
  assert.equal(ranks.edge('stacks'), 0, 'no market, no edge');
});

test('with the best name, and with the edge lever pushed to the stop, buying and selling at one place still loses', () => {
  for (const edgeTop of [DEFAULT_REPUTATION_CONFIG.edgeTop, 0.5]) {
    for (const pieces of [1, 8]) {
      const { eco, rep, wallet } = trader(5000);
      rep.config.ownGift = rep.config.friendGift = rep.config.guestGift = 0;
      rep.config.edgeTop = edgeTop;
      rep._change('skyhaven', 100, 'grant');
      for (let i = 0; i < pieces; i++) assert.equal(eco.buy('skyhaven', 'tools', 200 / pieces, 400), '');
      for (let i = 0; i < pieces; i++) assert.equal(eco.sell('skyhaven', 'tools', 200 / pieces), '');
      assert.ok(wallet.coins < 5000, `edge ${edgeTop}, ${pieces} pieces: ${wallet.coins} coins left of 5000`);
    }
  }
});

test('a mission that starts on an island pays more to a friend of that island', () => {
  const { rep } = create();
  const ms = new MissionSystem(cargo, airfields);
  const m = ms.byId.get('tools-ember'); // dunes -> ember, 260 coins
  assert.equal(ms.reward(m), 260);
  ms.bonus = (x) => rep.missionBonus(x);
  assert.equal(ms.reward(m), 260, 'a stranger is paid what the file says');
  rep._change('ember', 100, 'grant');
  assert.equal(ms.reward(m), 260, 'the name on the island of the delivery does not count');
  rep._change('dunes', rep.config.friendAt, 'grant');
  assert.equal(ms.reward(m), Math.round(260 * (1 + rep.config.missionBonusTop * rep.config.friendShare)));
  rep._change('dunes', 100, 'grant');
  assert.equal(ms.reward(m), Math.round(260 * (1 + rep.config.missionBonusTop)));
  assert.equal(ms.list().find((x) => x.id === 'tools-ember').reward, ms.reward(m), 'the journal shows the same');
  // a fire has no loading point: it counts by the island it burns on
  near(rep.missionBonus(ms.byId.get('fire-dunes')), rep.config.missionBonusTop, 'the fire of Dunes');
  assert.equal(rep.missionBonus(ms.byId.get('fire-home')), 0);
});

test('the list for the menu: every people with the rank, the way to the next one, what they value', () => {
  const { rep } = create();
  rep.missionDelivered(mission('mail-dunes'), 100);
  rep._change('aerie', 100, 'grant');
  const list = rep.list();
  assert.equal(list.length, def.cultures.length);
  const dunes = list.find((x) => x.island === 'dunes');
  assert.equal(dunes.name, 'Дюны');
  assert.equal(dunes.people, 'Кантарцы');
  assert.equal(dunes.rankName, 'чужак');
  assert.equal(dunes.next.rankName, 'гость');
  near(dunes.next.left, rep.config.guestAt - 4, 'points to the next rank');
  near(dunes.progress, 4 / rep.config.guestAt, 'the bar');
  assert.equal(dunes.values[0].deed, 'trade', 'the dearest deed comes first');
  assert.ok(dunes.values.every((v) => v.name && v.weight > 0));
  assert.deepEqual(
    dunes.goods.map((g) => g.name),
    ['Лёд', 'Рыба'],
  );
  assert.equal(dunes.edge, 0);
  assert.deepEqual(dunes.last, { deed: 'mission', points: 4 });
  const aerie = list.find((x) => x.island === 'aerie');
  assert.equal(aerie.rankName, 'свой');
  assert.equal(aerie.next, null);
  assert.equal(aerie.progress, 1);
  near(aerie.edge, rep.config.edgeTop, 'the edge of the top rank');
  near(aerie.missionBonus, rep.config.missionBonusTop, 'the mission bonus of the top rank');
  const stacks = list.find((x) => x.island === 'stacks');
  assert.equal(stacks.market, '');
  assert.ok(!stacks.values.find((v) => v.deed === 'trade'), 'what a people do not care about is not listed');
});

// A story of deeds, the same every time it is told.
const story = (rep, from = 0, to = 12) => {
  const steps = [
    () => rep.missionDelivered(mission('mail-dunes'), 100),
    () => rep.goodsSold('dunes', 'ice', 700, 420),
    () => rep.tick(300),
    () => rep.thingFound('pyramid-dunes', 7628, 15520, 60),
    () => rep.pirateShot(6500, 15000, 800),
    () => rep.worldFinished('dune-ruins', 'dunes'),
    () => rep.goodsSold('dunes', 'fish', 500, 300),
    () => rep.cargoLost(mission('tools-ember')),
    () => rep.tick(450),
    () => rep.missionDelivered(mission('fire-dunes'), 420),
    () => rep.fireOut(mission('fire-dunes').to),
    () => rep.goodsSold('dunes', 'ice', 900, 600),
  ];
  for (let i = from; i < to; i++) steps[i]();
};

test('the same deeds give the same names, and a game saved in the middle continues the same', () => {
  const a = create();
  const b = create();
  story(a.rep);
  story(b.rep);
  assert.deepEqual(a.rep.serialize(), b.rep.serialize(), 'determinism');
  assert.equal(a.wallet.coins, b.wallet.coins);
  assert.ok(a.rep.points.dunes > a.rep.config.friendAt, `the story makes a friend on Dunes: ${a.rep.points.dunes}`);
  // saved after six steps, loaded into a new game, continued
  const first = create();
  story(first.rep, 0, 6);
  const save = JSON.parse(JSON.stringify(first.rep.serialize()));
  const second = create(first.wallet.coins);
  second.rep.restore(save);
  assert.equal(second.rep.events.length, 0, 'loading says nothing');
  story(second.rep, 6, 12);
  assert.deepEqual(second.rep.serialize(), a.rep.serialize());
  assert.equal(second.wallet.coins, a.wallet.coins, 'no gift was paid twice');
  // things that count once stay counted after loading
  assert.equal(second.rep.thingFound('pyramid-dunes', 7628, 15520, 60), 0);
  assert.equal(second.rep.worldFinished('dune-ruins', 'dunes'), 0);
});

test('a save made before the islands had cultures loads with every name at zero; a broken one does no harm', () => {
  const { rep } = create();
  story(rep);
  rep.restore(undefined);
  assert.deepEqual(touched(rep), []);
  assert.equal(rep.rank('dunes'), 'stranger');
  assert.equal(rep.earned, 0);
  rep.restore({ points: { dunes: 500, atlantis: 40, home: 'much', frost: -3 }, gifted: { dunes: 9 }, once: { 'find:x': true } });
  assert.equal(rep.points.dunes, 100, 'points are kept within 0..100');
  assert.equal(rep.points.home, 0);
  assert.equal(rep.points.frost, 0);
  assert.equal(rep.points.atlantis, undefined, 'an island that is no longer in the game is forgotten');
  assert.equal(rep.gifted.dunes, REPUTATION_RANKS.length - 1);
  assert.equal(rep.thingFound('x', 0, 0, 0), 0);
});
