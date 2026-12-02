import test from 'node:test';
import assert from 'node:assert/strict';
import { Coach } from '../src/index.js';

const ground = { parkingBrake: 1, throttle: 0, onGround: true, agl: 1, heading: 1.57, crashed: false };

test('the first flight: every hint waits for its own action and then gives way to the next', () => {
  const coach = new Coach();
  coach.start(98);
  const say = (view, dt = 0.1) => coach.update({ ...ground, ...view }, dt);
  let hint = say({});
  assert.equal(hint.step, 1);
  assert.ok(hint.text.includes('B'), 'the parking brake first');
  assert.equal(hint.of, 7);
  assert.equal(say({ throttle: 1 }).step, 1, 'throttle does not skip the brake');
  hint = say({ parkingBrake: 0 });
  assert.equal(hint.step, 2);
  hint = say({ parkingBrake: 0, throttle: 0.95 });
  assert.equal(hint.step, 3);
  assert.ok(hint.text.includes('100 км/ч'), 'the lift-off speed of this craft, rounded: ' + hint.text);
  const air = { parkingBrake: 0, throttle: 1, onGround: false };
  assert.equal(say({ ...air, agl: 3 }).step, 3, 'a hop of three metres is not a take-off yet');
  assert.equal(say({ ...air, agl: 20 }).step, 4);
  assert.equal(say({ ...air, agl: 199 }).step, 4);
  assert.equal(say({ ...air, agl: 310, heading: 1.57 }).step, 5);
  assert.equal(say({ ...air, agl: 310, heading: 1.57 + 1.2 }).step, 5, '69 degrees is not a quarter of a circle');
  assert.equal(say({ ...air, agl: 310, heading: 1.57 + 1.5 }).step, 6);
  // half throttle has to be held for two seconds
  for (let i = 0; i < 15; i++) assert.equal(say({ ...air, agl: 310, throttle: 0.5 }).step, 6);
  assert.equal(say({ ...air, agl: 310, throttle: 1 }).step, 6, 'full throttle again: the count starts over');
  let last = null;
  for (let i = 0; i < 25 && (!last || last.step === 6); i++) last = say({ ...air, agl: 310, throttle: 0.5 });
  assert.equal(last.step, 7);
  // the closing words stay for a while, then the coach is done for good
  let shown = 0;
  while (coach.active && shown < 1000) {
    say({ ...air, agl: 310, throttle: 0.5 }, 0.5);
    shown++;
  }
  assert.ok(shown * 0.5 > 20 && shown * 0.5 < 30, `the last hint stayed ${shown * 0.5} s`);
  assert.equal(coach.done, true);
  assert.equal(coach.update(ground, 0.1), null);
  coach.start(98);
  assert.equal(coach.active, false, 'a finished coach does not come back by itself');
});

test('the turn is counted the short way round the compass, a crash starts the chain again, skipping ends it', () => {
  const coach = new Coach();
  coach.start(100);
  const air = { parkingBrake: 0, throttle: 1, onGround: false, agl: 400, crashed: false };
  coach.update({ ...ground, parkingBrake: 0 }, 0.1);
  coach.update({ ...ground, parkingBrake: 0, throttle: 1 }, 0.1);
  coach.update({ ...air, agl: 20, heading: 6.2 }, 0.1);
  assert.equal(coach.update({ ...air, heading: 6.2 }, 0.1).step, 5);
  // from 355 degrees through north to 85: ninety degrees, not two hundred and seventy
  assert.equal(coach.update({ ...air, heading: 0.2 + 1.3 }, 0.1).step, 6);
  assert.equal(coach.update({ ...air, crashed: true }, 0.1), null);
  assert.equal(coach.update({ ...ground }, 0.1).step, 1, 'after a crash the chain starts from the brake');
  coach.skip();
  assert.equal(coach.update({ ...ground }, 0.1), null);
  assert.equal(coach.done, true);
});
