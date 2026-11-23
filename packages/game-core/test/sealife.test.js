import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { SeaLife, Economy, PHASE_IDLE, PHASE_WAITING, PHASE_BITE } from '../src/index.js';

const def = readJson('data/sealife.json');
const calm = { ...def, config: { ...def.config, sharkPerMinute: 0 } };
const afloat = { north: 0, east: 0, speed: 0, afloat: true, depth: 40, spot: 'deep', safe: false, fish: 0 };
const DT = 0.1;

// Waits for the bite and strikes at once. Returns the catch (or null).
function fishOnce(sea, view = afloat) {
  assert.equal(sea.cast(view), '');
  for (let t = 0; t < 30 && sea.phase !== PHASE_BITE; t += DT) sea.update(view, DT);
  assert.equal(sea.phase, PHASE_BITE, 'a bite comes within the longest wait');
  return sea.strike();
}

test('the fish file is sound: every place has fish, the weights are sensible', () => {
  for (const spot of ['coast', 'reef', 'shoal', 'deep']) {
    const here = def.fish.filter((f) => f.where.includes(spot) && !f.junk);
    assert.ok(here.length >= 3, `${spot}: ${here.length} kinds of fish`);
  }
  for (const f of def.fish) assert.ok(f.kg[1] >= f.kg[0] && f.weight > 0, f.id);
  assert.ok(
    def.fish.some((f) => f.trophy),
    'there are trophy fish',
  );
});

test('a line is cast only from a craft afloat and at rest', () => {
  const sea = new SeaLife(calm);
  assert.match(sea.cast({ ...afloat, afloat: false }), /с воды/);
  assert.match(sea.cast({ ...afloat, speed: 6 }), /остановись/);
  assert.match(sea.cast({ ...afloat, depth: 0.2 }), /мелко/);
  assert.equal(sea.cast(afloat), '');
  assert.equal(sea.phase, PHASE_WAITING);
  assert.match(sea.cast(afloat), /уже/);
});

test('wait, bite, strike: a fish of the place comes up, and the books keep the best one', () => {
  const sea = new SeaLife(calm);
  const seen = new Set();
  let trophies = 0;
  for (let i = 0; i < 300; i++) {
    const fish = fishOnce(sea);
    assert.ok(fish, 'a strike during the bite always brings something up');
    const kind = def.fish.find((f) => f.id === fish.id);
    assert.ok(kind.where.includes('deep'), `${fish.name} lives in the deep sea`);
    assert.ok(fish.kg >= kind.kg[0] - 1e-9 && fish.kg <= kind.kg[1] + 1e-9, `${fish.name}: ${fish.kg} kg`);
    seen.add(fish.id);
    if (fish.trophy) trophies++;
  }
  assert.ok(seen.has('tuna') && seen.has('sardine'), 'the common fish of the deep were caught');
  assert.ok(trophies >= 1 && trophies < 60, `${trophies} trophies in 300 casts: rare, not impossible`);
  assert.ok(sea.records.sardine.count > 30 && sea.records.sardine.best <= 1.2);
  assert.ok(sea.caught > 100);
  // on the reef other fish
  const reef = fishOnce(new SeaLife(calm, 5), { ...afloat, spot: 'reef' });
  assert.ok(def.fish.find((f) => f.id === reef.id).where.includes('reef'));
});

test('a strike too early scares the fish, a strike too late finds nothing, moving off loses the line', () => {
  const sea = new SeaLife(calm);
  sea.cast(afloat);
  assert.equal(sea.strike(), null);
  assert.equal(sea.phase, PHASE_WAITING, 'the line stays out');
  // let the bite pass
  let missed = false;
  for (let t = 0; t < 40 && !missed; t += DT) missed = sea.update(afloat, DT).some((e) => e.type === 'missed');
  assert.ok(missed);
  assert.equal(sea.phase, PHASE_IDLE);
  assert.equal(sea.strike(), null);
  sea.cast(afloat);
  sea.events.length = 0;
  sea.update({ ...afloat, speed: 12 }, DT);
  assert.ok(sea.events.some((e) => e.type === 'lineLost'));
  assert.equal(sea.phase, PHASE_IDLE);
});

test('the same seed gives the same fishing, and the records survive a saved game', () => {
  const run = (seed) => {
    const sea = new SeaLife(calm, seed);
    const out = [];
    for (let i = 0; i < 20; i++) out.push(fishOnce(sea));
    return { out, sea };
  };
  const a = run(7);
  assert.deepEqual(run(7).out, a.out);
  assert.notDeepEqual(run(8).out, a.out);
  const copy = new SeaLife(calm, 7);
  copy.restore(JSON.parse(JSON.stringify(a.sea.serialize())));
  assert.deepEqual(copy.records, a.sea.records);
  assert.deepEqual(fishOnce(copy), fishOnce(a.sea), 'and the dice go on from where they were');
});

test('a shark circles first, then attacks a craft that stays, bites and takes some of the fish', () => {
  const sea = new SeaLife(calm);
  const view = { ...afloat, fish: 50 };
  const shark = sea.spawnShark(view, 180);
  let attackAt = -1;
  let biteAt = -1;
  let bite = null;
  let closest = Infinity;
  for (let t = 0; t < 60 && biteAt < 0; t += DT) {
    for (const e of sea.update(view, DT)) {
      if (e.type === 'sharkAttack') attackAt = t;
      if (e.type === 'sharkBite') {
        biteAt = t;
        bite = e;
      }
    }
    sea.events.length = 0;
    closest = Math.min(closest, Math.hypot(shark.north, shark.east));
  }
  assert.ok(attackAt > sea.config.sharkWarnSeconds - 0.5, `the fin is seen for ${attackAt.toFixed(1)} s before the attack`);
  assert.ok(biteAt > attackAt, 'then the bite');
  assert.equal(bite.damage, sea.config.sharkDamage);
  assert.equal(bite.stolen, 20, '40% of 50 kg of fish');
});

test('leaving saves the craft: speed, take-off or a port make the shark give up', () => {
  for (const escape of [{ speed: 14 }, { afloat: false }, { safe: true }]) {
    const sea = new SeaLife(calm);
    let view = { ...afloat };
    sea.spawnShark(view, 170);
    for (let t = 0; t < 4; t += DT) sea.update(view, DT);
    let bitten = false;
    let gone = false;
    for (let t = 0; t < 120 && !gone; t += DT) {
      // the craft moves away at its speed
      view = { ...view, ...escape, north: view.north + (escape.speed || 0) * DT };
      for (const e of sea.update(view, DT)) {
        if (e.type === 'sharkBite') bitten = true;
        if (e.type === 'sharkGone') gone = true;
      }
      sea.events.length = 0;
    }
    assert.equal(bitten, false, JSON.stringify(escape) + ': no bite');
    assert.ok(gone, JSON.stringify(escape) + ': the shark is gone');
    assert.equal(sea.sharks.length, 0);
  }
});

test('sharks come to a craft that sits in deep open water, more often to one that fishes; never in the shallows or at a port', () => {
  const count = (view, fishing) => {
    const sea = new SeaLife({ ...def, config: { ...def.config, sharkPerMinute: 1, sharkWarnSeconds: 1e9 } }, 11);
    let sharks = 0;
    for (let t = 0; t < 3600; t += 0.5) {
      if (fishing && sea.phase === PHASE_IDLE) sea.cast(view);
      for (const e of sea.update(view, 0.5)) if (e.type === 'shark') sharks++;
      sea.events.length = 0;
      sea.sharks.length = 0; // count arrivals only
    }
    return sharks;
  };
  const idle = count(afloat, false);
  const fishing = count(afloat, true);
  assert.ok(idle > 30 && idle < 90, `${idle} sharks in an hour of sitting (one a minute asked for)`);
  assert.ok(fishing > idle * 1.4, `${fishing} while fishing`);
  assert.equal(count({ ...afloat, depth: 3 }, true), 0, 'none in the shallows');
  assert.equal(count({ ...afloat, safe: true }, true), 0, 'none at a port');
  assert.equal(count({ ...afloat, afloat: false }, false), 0, 'none for a craft in the air');
});

test('the catch goes into the hold as fish and sells as the earnings of fishing', () => {
  const eco = readJson('data/economy.json');
  const wallet = { coins: 0 };
  const economy = new Economy(eco, wallet);
  assert.equal(economy.addCatch(30, 120), 30);
  assert.equal(economy.addCatch(200, 120), 90, 'only what the hold still takes');
  assert.equal(economy.holdMass(), 120);
  assert.equal(economy.sell('dunes', 'fish', 120), '');
  assert.ok(wallet.coins > 100, `120 kg of fish brought ${wallet.coins}`);
  assert.equal(Math.round(economy.ledger.fishing), wallet.coins);
  assert.equal(Math.round(economy.ledger.trade), 0);
  economy.earned('fishing', 140);
  assert.equal(Math.round(economy.ledger.fishing), wallet.coins + 140);
});
