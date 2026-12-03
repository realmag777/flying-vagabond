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
    if (t.kind === 'maze') assert.equal(level.checkpoints.length, 1, `${t.id}: a maze has only its start`);
    else assert.equal(level.checkpoints.length, t.sections.length, `${t.id}: a checkpoint before every section`);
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

test('a maze: walls that a jump does not clear, one way through, crystals in dead ends off that way', () => {
  const maze = def.trials.find((t) => t.kind === 'maze');
  assert.ok(maze, 'there is a maze among the worlds');
  const level = generateLevel(maze);
  const [w, h] = level.cells;
  assert.deepEqual(level.cells, maze.size);
  // every step of the way goes to a cell next door, and there is no wall between them
  assert.ok(level.way >= w + h - 2, `the way is ${level.way} cells long`);
  for (let i = 1; i < level.waypoints.length; i++) {
    const a = level.waypoints[i - 1];
    const b = level.waypoints[i];
    assert.equal(Math.abs(a.x - b.x) + Math.abs(a.z - b.z), 3, 'a neighbour cell');
    const mx = Math.floor((a.x + b.x) / 2 - 0.5);
    const mz = Math.floor((a.z + b.z) / 2 - 0.5);
    for (let k = 1; k <= 3; k++) assert.ok(!level.blocks.has(`${mx},${13 + k - 1},${mz}`), 'no wall on the way');
  }
  // the crystals are not on the way, and each stands in a cell with one way in
  const onWay = new Set(level.waypoints.map((p) => `${p.x},${p.z}`));
  for (const c of level.crystals) {
    assert.ok(!onWay.has(`${c.x},${c.z}`), 'a crystal is off the way');
    let openSides = 0;
    for (const [dx, dz] of [
      [-2, -0.5],
      [1, -0.5],
      [-0.5, -2],
      [-0.5, 1],
    ])
      if (!level.blocks.has(`${Math.floor(c.x + dx)},13,${Math.floor(c.z + dz)}`)) openSides++;
    assert.equal(openSides, 1, 'a dead end');
  }
  // the walker cannot jump over a wall: it runs at the side wall of the first cell and jumps
  const trial = new VoxelTrial(maze);
  const start = { ...trial.state };
  for (let i = 0; i < 600; i++) {
    trial.setInput({ forward: 1, yaw: Math.PI / 2, jump: i % 40 === 0 });
    trial.step(1 / 120);
  }
  assert.ok(Math.abs(trial.state.x - start.x) < 1.5, `stopped by the wall: moved ${(trial.state.x - start.x).toFixed(2)} blocks`);
  assert.ok(trial.state.y < start.y + 2.1, 'never on top of the wall');
  // the same seed builds the same maze, another seed another one
  assert.deepEqual([...generateLevel(maze).blocks], [...level.blocks]);
  assert.notDeepEqual([...generateLevel({ ...maze, seed: maze.seed + 1 }).blocks.keys()], [...level.blocks.keys()]);
  // a small and a big one are passable too
  for (const size of [
    [3, 3],
    [12, 10],
  ]) {
    const run = voxelBotRun({ ...maze, size, seed: 77 });
    assert.ok(run.finished && run.deaths === 0, `${size.join(' x ')}: ${run.finished}`);
  }
});

test('a world may have a walker of its own: on the Moon a jump carries several times further', () => {
  const moon = def.trials.find((t) => t.walker);
  assert.ok(moon && moon.walker.gravity < 26);
  const jump = (t) => {
    const trial = new VoxelTrial(t);
    const z0 = trial.state.z;
    trial.setInput({ forward: 1, jump: true });
    trial.step(1 / 120);
    trial.setInput({ forward: 1, jump: false });
    let air = 0;
    for (let i = 0; i < 2000 && (!trial.state.onGround || i < 3); i++) {
      trial.step(1 / 120);
      air += 1 / 120;
    }
    return { air, far: z0 - trial.state.z };
  };
  const earth = jump({ ...moon, walker: undefined, sections: ['walk'] });
  const light = jump({ ...moon, sections: ['walk'] });
  assert.ok(light.air > earth.air * 2.5, `in the air ${light.air.toFixed(2)} s against ${earth.air.toFixed(2)} s`);
  // the developer's levers do not undo the Moon
  assert.equal(new VoxelTrial(moon, { gravity: 26 }).config.gravity, moon.walker.gravity);
  // and its gaps cannot be jumped with the walker of the other worlds
  const heavy = voxelBotRun({ ...moon, walker: undefined }, {}, 120);
  assert.ok(!heavy.finished || heavy.deaths > 0, 'with normal gravity the Moon course is not passable');
});
