import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { Discoveries } from '../src/index.js';

const def = readJson('data/secrets.json');

// A craft at a thing: right over it, a little above, standing still.
const over = (finds, id, t = 0, more = {}) => {
  const p = finds.place(finds.byId.get(id), t, {});
  return { north: p.north, east: p.east, altitude: p.altitude + 5, speed: 0, afloat: false, submerged: false, ...more };
};

test('the file of hidden things is consistent: unique ids, a model for every kind, texts and rewards', () => {
  const source = readFileSync('packages/client/src/render/secrets.js', 'utf8');
  const kinds = new Set([...source.matchAll(/^ {2}(\w+)\(\) \{|^MODELS\.(\w+) = /gm)].map((m) => m[1] || m[2]));
  const finds = new Discoveries(def, { coins: 0 });
  assert.ok(finds.secrets.length >= 20, `${finds.secrets.length} things`);
  for (const s of finds.secrets) {
    assert.ok(kinds.has(s.kind), `${s.id}: the screen knows the kind "${s.kind}"`);
    assert.ok(s.name && s.text && s.hint, `${s.id} has a name, a text and a hint`);
    assert.ok(s.reward > 0 && s.radius >= 40, `${s.id} has a reward and can be reached`);
    assert.ok(['ground', 'sea', 'air', 'seabed'].includes(s.on), `${s.id}: on "${s.on}"`);
    assert.ok(['any', 'afloat', 'slow', 'dive'].includes(s.needs), `${s.id}: needs "${s.needs}"`);
    if (s.set) assert.ok(def.sets[s.set], `${s.id}: the group "${s.set}" has a name`);
  }
  for (const [name, ids] of Object.entries(finds.sets)) assert.ok(ids.length >= 2, `the group "${name}" has ${ids.length} things`);
});

test('a thing is found by coming near enough, once, and pays its reward', () => {
  const wallet = { coins: 10 };
  const finds = new Discoveries(def, wallet);
  const stones = finds.byId.get('circle-home');
  const far = { ...over(finds, 'circle-home'), north: stones.north + stones.radius + 30 };
  assert.equal(finds.update(far, 5), null, 'too far aside');
  assert.equal(finds.update({ ...over(finds, 'circle-home'), altitude: stones.altitude + stones.above + 40 }, 5), null, 'too high above');
  assert.equal(finds.update(over(finds, 'circle-home'), 7).id, 'circle-home');
  assert.equal(wallet.coins, 10 + stones.reward);
  assert.equal(finds.count, 1);
  assert.equal(finds.found['circle-home'], 7);
  assert.deepEqual(
    finds.events.map((e) => e.type),
    ['found'],
  );
  assert.equal(finds.update(over(finds, 'circle-home'), 8), null, 'only once');
  assert.equal(wallet.coins, 10 + stones.reward);
});

test('a bottle is taken only from the water and slowly, the chest only by a craft under the water', () => {
  const finds = new Discoveries(def, { coins: 0 });
  assert.equal(finds.update(over(finds, 'bottle-east'), 1), null, 'flying over is not enough');
  assert.equal(finds.update(over(finds, 'bottle-east', 1, { afloat: true, speed: 30 }), 1), null, 'nor planing past at speed');
  assert.equal(finds.update(over(finds, 'bottle-east', 1, { afloat: true, speed: 3 }), 1).id, 'bottle-east');
  assert.equal(finds.update(over(finds, 'chest-wreck', 2, { afloat: true }), 2), null, 'on the surface the chest is out of reach');
  const chest = finds.byId.get('chest-wreck');
  const diver = { north: chest.north, east: chest.east, altitude: chest.altitude + 6, speed: 2, afloat: false, submerged: true };
  assert.equal(finds.update(diver, 3).id, 'chest-wreck');
});

test('a moving thing is found where it is now, and it comes back to the same place after its period', () => {
  const finds = new Discoveries(def, { coins: 0 });
  const whale = finds.byId.get('whale');
  const a = finds.place(whale, 0, {});
  const b = finds.place(whale, whale.orbit.period / 2, {});
  const c = finds.place(whale, whale.orbit.period, {});
  assert.ok(Math.abs(Math.hypot(a.north - b.north, a.east - b.east) - 2 * whale.orbit.radius) < 1, 'half a period: the other side of the circle');
  assert.ok(Math.hypot(a.north - c.north, a.east - c.east) < 1e-6);
  // a craft waiting where the whale was half a period ago does not find it; one that follows does
  const low = { north: a.north, east: a.east, altitude: 30, speed: 40, afloat: false, submerged: false };
  assert.equal(finds.update(low, whale.orbit.period / 2), null);
  assert.equal(finds.update({ ...low, north: b.north, east: b.east }, whale.orbit.period / 2).id, 'whale');
});

test('a finished group and the whole collection pay a bonus once', () => {
  const wallet = { coins: 0 };
  const finds = new Discoveries(def, wallet);
  finds.night = true; // the things of the night are among them
  const events = [];
  let t = 0;
  let rewards = 0;
  for (const s of finds.secrets) {
    const hit = finds.update(
      over(finds, s.id, ++t, { afloat: true, submerged: s.needs === 'dive', altitude: finds.place(s, t, {}).altitude + 5 }),
      t,
    );
    assert.equal(hit?.id, s.id, `${s.id} can be found`);
    rewards += s.reward;
    events.push(...finds.events);
    finds.events.length = 0;
  }
  const sets = Object.keys(finds.sets).length;
  assert.equal(events.filter((e) => e.type === 'set').length, sets);
  assert.equal(events.filter((e) => e.type === 'all').length, 1);
  assert.equal(wallet.coins, rewards + sets * finds.config.setBonus + finds.config.allBonus);
  assert.equal(finds.earned, wallet.coins);
  assert.ok(finds.setList().every((s) => s.done && s.found === s.of));
  assert.ok(finds.list().every((x) => x.found && x.name !== '???'));
});

test('the world answers the finds: a rung of the ladder is announced once, exactly when its count is reached', () => {
  const finds = new Discoveries(def, { coins: 0 });
  assert.ok(finds.ladder.length >= 2);
  const first = finds.ladder[0];
  assert.equal(finds.unlocked(first.id), false);
  const said = [];
  let t = 0;
  for (const s of finds.secrets) {
    finds.update(over(finds, s.id, ++t, { afloat: true, submerged: s.needs === 'dive' }), t);
    for (const e of finds.events) if (e.type === 'ladder') said.push({ id: e.rung.id, count: finds.count });
    finds.events.length = 0;
    assert.equal(finds.unlocked(first.id), finds.count >= first.at);
  }
  assert.deepEqual(
    said,
    finds.ladder.map((r) => ({ id: r.id, count: r.at })),
  );
  assert.ok(finds.ladderList().every((r) => r.done));
  assert.equal(finds.unlocked('no-such-rung'), false);
});

test('"something is near" is said only within the sensing distance and only about things not found yet', () => {
  const finds = new Discoveries(def, { coins: 0 });
  const stones = finds.byId.get('circle-home');
  const near = { north: stones.north + 600, east: stones.east, altitude: stones.altitude + 50, speed: 50 };
  const d = finds.sense(near, 0);
  assert.ok(d > 550 && d < 650, `sensed at ${d.toFixed(0)} m`);
  finds.config.senseDistance = 0;
  assert.equal(finds.sense(near, 0), Infinity);
  finds.config.senseDistance = 1500;
  finds.update(over(finds, 'circle-home'), 1);
  finds.update(over(finds, 'lighthouse-home'), 1);
  finds.update(over(finds, 'balloon', 0), 0);
  const again = finds.sense(near, 0);
  assert.ok(again === Infinity || again > 650, 'the found circle is not sensed any more');
});

test('the journal hides what is not found, and a saved game keeps the finds', () => {
  const wallet = { coins: 0 };
  const finds = new Discoveries(def, wallet);
  finds.update(over(finds, 'bottle-east', 1, { afloat: true }), 1);
  const list = finds.list();
  const bottle = list.find((x) => x.id === 'bottle-east');
  const stones = list.find((x) => x.id === 'circle-home');
  assert.equal(bottle.found, true);
  assert.equal(bottle.leads, 'circle-home', 'the note points to the stone circle');
  assert.equal(stones.name, '???');
  assert.equal(stones.north, null, 'the place of a hidden thing is not given away');
  assert.notEqual(stones.text, finds.byId.get('circle-home').text);

  const saved = JSON.parse(JSON.stringify(finds.serialize()));
  const copy = new Discoveries(def, { coins: 0 });
  copy.restore({ ...saved, found: { ...saved.found, 'no-such-thing': 3 } });
  assert.deepEqual(copy.serialize(), saved);
  assert.equal(copy.update(over(copy, 'bottle-east', 2, { afloat: true }), 2), null, 'found things stay found');
});

test('things of the night are there only at night: not found, not sensed and not counted against the player by day', () => {
  const night = def.secrets.filter((s) => s.when === 'night');
  assert.ok(night.length >= 3, 'there are things of the night');
  assert.ok(new Set(night.map((s) => s.set)).size === 1 && def.sets[night[0].set], 'they are one group');
  const wallet = { coins: 0 };
  const finds = new Discoveries(def, wallet);
  const star = night[0];
  const at = over(finds, star.id);
  // by day: nothing there, and nothing is sensed from a kilometre away
  assert.equal(finds.update(at, 10), null);
  const near = { ...at, north: at.north + star.radius + 200 };
  const dayDistance = finds.sense(near, 10);
  finds.night = true;
  assert.ok(finds.sense(near, 10) <= star.radius + 201, 'at night the instruments feel it');
  assert.ok(dayDistance > star.radius + 201, 'by day they did not (something else, further away, at most)');
  assert.equal(finds.update(at, 11).id, star.id);
  assert.equal(wallet.coins, star.reward);
  // found things stay found when the day comes, and the journal says which things are of the night
  finds.night = false;
  assert.equal(finds.update(at, 12), null);
  assert.equal(finds.count, 1);
  const entry = finds.list().find((f) => f.id === star.id);
  assert.ok(entry.found && entry.when === 'night');
  // the whole group pays its bonus
  finds.night = true;
  const events = [];
  for (const s of night.slice(1)) {
    // (the ghost walks beside a lighthouse: the lighthouse is found first, the ghost a moment later)
    for (let k = 0; k < 3 && finds.found[s.id] === undefined; k++) {
      finds.update(over(finds, s.id), 20 + k);
      events.push(...finds.events.map((e) => e.type));
      finds.events.length = 0;
    }
    assert.ok(finds.found[s.id] !== undefined, s.id + ' is found at night');
  }
  assert.ok(events.includes('set'));
});
