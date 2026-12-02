import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../../../tools/testpilot/load.mjs';
import { VoxelTrial, Trials, generateLevel, voxelBot, voxelBotRun, BLOCK } from '../src/index.js';

const def = readJson('data/trials.json');
const world = readJson('data/worlds/archipelago.json');
const first = def.trials[0];

test('the cube worlds of the file: each has a gate at a real airfield, a level with checkpoints, three crystals and a finish', () => {
  const airfields = new Set(world.islands.flatMap((i) => (i.airfields || []).map((a) => a.id)));
  assert.ok(def.trials.length >= 3);
  for (const t of def.trials) {
    assert.ok(airfields.has(t.airfield), `${t.id}: the airfield "${t.airfield}" exists`);
    assert.ok(t.name && t.text && t.reward > 0);
    const level = generateLevel(t);
    assert.equal(level.checkpoints.length, t.sections.length, `${t.id}: a checkpoint before every section`);
    assert.equal(level.crystals.length, 3, `${t.id}: three crystals`);
    assert.ok(level.blocks.size > 300 && level.blocks.size < 4000, `${t.id}: ${level.blocks.size} blocks`);
    assert.ok([...level.blocks.values()].includes(BLOCK.finish), `${t.id} has a finish`);
    // every crystal is in free air
    for (const c of level.crystals)
      assert.ok(!level.blocks.has(`${Math.floor(c.x)},${Math.floor(c.y)},${Math.floor(c.z)}`), `${t.id}: a crystal is not inside a block`);
    // the same seed builds the same level
    assert.deepEqual([...generateLevel(t).blocks], [...level.blocks]);
  }
});

test('the walker: stands, walks, jumps 1.3 blocks high, falls into the lava and comes back', () => {
  const trial = new VoxelTrial(first);
  const s = trial.state;
  const start = { x: s.x, y: s.y, z: s.z };
  for (let i = 0; i < 120; i++) trial.step(1 / 120);
  assert.deepEqual({ x: s.x, y: s.y, z: s.z }, start, 'stands still on the start pad');
  assert.equal(s.t, 0, 'the clock waits for the first move');
  // forward for half a second: about two metres towards -z
  trial.setInput({ forward: 1 });
  for (let i = 0; i < 60; i++) trial.step(1 / 120);
  assert.ok(start.z - s.z > 1.8 && start.z - s.z < 2.3, `walked ${(start.z - s.z).toFixed(2)} m in 0.5 s`);
  assert.ok(Math.abs(s.x - start.x) < 1e-9 && s.onGround);
  assert.ok(s.t > 0.49);
  // a jump on the spot
  trial.setInput({ forward: 0, jump: true });
  let top = s.y;
  for (let i = 0; i < 120; i++) {
    trial.step(1 / 120);
    trial.setInput({ jump: false });
    top = Math.max(top, s.y);
  }
  assert.ok(top - start.y > 1.2 && top - start.y < 1.45, `jumped ${(top - start.y).toFixed(2)} m`);
  assert.ok(s.onGround && Math.abs(s.y - start.y) < 1e-6, 'and came down to the same height');
  // sideways off the pad: into the lava, back to the checkpoint
  trial.setInput({ strafe: 1 });
  for (let i = 0; i < 600 && s.deaths === 0; i++) trial.step(1 / 120);
  assert.equal(s.deaths, 1);
  assert.ok(Math.abs(s.x - start.x) < 1e-9 && Math.abs(s.y - start.y) < 1e-9, 'back on the start pad');
  assert.ok(trial.events.includes('death') && trial.events.includes('jump'));
});

test('a wall stops the walker and a block one high can be jumped onto', () => {
  const trial = new VoxelTrial({ id: 't', seed: 1, difficulty: 1, sections: ['stairs'] });
  const s = trial.state;
  trial.setInput({ forward: 1 });
  for (let i = 0; i < 240; i++) trial.step(1 / 120);
  // the first step of the stairs is a wall one block high, right after the start pad
  const stopped = s.z;
  assert.ok(s.vz === 0 && s.onGround, `stopped by the step at z ${s.z.toFixed(2)}`);
  for (let i = 0; i < 60; i++) trial.step(1 / 120);
  assert.equal(s.z, stopped, 'and stays there');
  const y0 = s.y;
  trial.setInput({ jump: true });
  for (let i = 0; i < 90; i++) {
    trial.step(1 / 120);
    trial.setInput({ jump: false });
  }
  assert.ok(Math.abs(s.y - (y0 + 1)) < 1e-6 && s.onGround, 'one block higher after the jump');
});

test('blinking blocks come and go by the clock, the two kinds in turn', () => {
  const trial = new VoxelTrial(def.trials[1]);
  const c = trial.config;
  let a = 0;
  let b = 0;
  let both = 0;
  for (let t = 0; t < c.blinkPeriod; t += 0.01) {
    const onA = trial.blinkOn(BLOCK.blinkA, t);
    const onB = trial.blinkOn(BLOCK.blinkB, t);
    a += onA ? 0.01 : 0;
    b += onB ? 0.01 : 0;
    both += onA && onB ? 0.01 : 0;
  }
  assert.ok(Math.abs(a - c.blinkOn) < 0.03 && Math.abs(b - c.blinkOn) < 0.03);
  assert.ok(both > 0.5, 'for a moment both kinds are there');
});

test('every cube world can be passed: the bot that knows the way finishes each without a fall, the same way every time', () => {
  for (const t of def.trials) {
    const a = voxelBotRun(t);
    assert.ok(a.finished, `${t.id}: finished`);
    assert.equal(a.deaths, 0, `${t.id}: without a fall`);
    assert.ok(a.time > 15 && a.time < 120, `${t.id}: ${a.time.toFixed(1)} s`);
    assert.deepEqual(voxelBotRun(t), a);
    console.log(`      ${t.id}: the bot needs ${a.time.toFixed(1)} s`);
  }
});

test('the levels stay passable when the walker is a little weaker or stronger (the levers of the developer panel)', () => {
  for (const t of def.trials)
    for (const config of [{ walk: 4.1, sprint: 5.7 }, { jump: 8.0 }, { walk: 4.8, sprint: 6.4, jump: 8.6 }]) {
      const run = voxelBotRun(t, config);
      assert.ok(run.finished && run.deaths <= 2, `${t.id} with ${JSON.stringify(config)}: finished ${run.finished}, falls ${run.deaths}`);
    }
});

test('a save in the middle of a level continues the same run', () => {
  const play = (trial, bot, seconds) => {
    const input = {};
    for (let i = 0; i < seconds * 120; i++) {
      trial.setInput(voxelBot(trial, bot, input));
      trial.step(1 / 120);
    }
  };
  const a = new VoxelTrial(first);
  const botA = {};
  play(a, botA, 8);
  const saved = a.serialize();
  const botCopy = { ...botA };
  play(a, botA, 6);
  const b = new VoxelTrial(first);
  b.restore(JSON.parse(JSON.stringify(saved)));
  b._jumpHeld = false;
  play(b, botCopy, 6);
  assert.deepEqual(b.state, a.state);
});

test('the records: a reward for the first finish only, crystals pay once, medals by the time of the bot', () => {
  const wallet = { coins: 0 };
  const trials = new Trials(def, wallet);
  const id = first.id;
  const par = trials.par(id);
  assert.equal(trials.collect(id, 1), 60);
  assert.equal(trials.collect(id, 1), 0, 'the same crystal pays once');
  const slow = trials.finish(id, par * 3);
  assert.deepEqual(
    { first: slow.first, reward: slow.reward, best: slow.best, medal: slow.medal },
    { first: true, reward: first.reward, best: true, medal: 'bronze' },
  );
  const fast = trials.finish(id, par * 1.2);
  assert.deepEqual(
    { first: fast.first, reward: fast.reward, best: fast.best, medal: fast.medal },
    { first: false, reward: 0, best: true, medal: 'gold' },
  );
  assert.equal(trials.finish(id, par * 5).best, false);
  assert.equal(wallet.coins, first.reward + 60);
  const row = trials.list().find((x) => x.id === id);
  assert.deepEqual({ done: row.done, medal: row.medal, crystals: row.crystals }, { done: true, medal: 'gold', crystals: 1 });
  assert.ok(row.times.gold < row.times.silver && row.times.silver < row.times.bronze);
  const copy = new Trials(def, { coins: 0 });
  copy.restore(JSON.parse(JSON.stringify(trials.serialize())));
  assert.deepEqual(copy.serialize(), trials.serialize());
  assert.equal(copy.collect(id, 1), 0);
});
