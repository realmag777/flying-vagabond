import test from 'node:test';
import assert from 'node:assert/strict';
import { runValidation } from '../validation.mjs';
import { flyPattern } from '../pattern.mjs';
import { KT } from '../../../packages/flight-core/src/index.js';

test('flight model matches the Cessna 172S handbook within tolerance (every row of the validation table)', () => {
  const rows = runValidation();
  assert.ok(rows.length >= 15);
  for (const row of rows) {
    const value = typeof row.value === 'number' ? row.value.toFixed(2) : row.value;
    assert.ok(row.pass, `${row.name}: target ${row.target}, got ${value} ${row.unit}`);
  }
});

function checkPattern(r, { runwayHalfWidth = 15 } = {}) {
  assert.equal(r.crashed, false, `crashed: ${r.crashReason}`);
  assert.equal(r.completed, true, `stuck in phase ${r.phase}`);
  const e = r.events;
  assert.ok(e.touchdownAlong > 0 && e.touchdownAlong < 500, `touchdown ${e.touchdownAlong.toFixed(0)} m past the threshold`);
  assert.ok(Math.abs(e.touchdownLeft) < runwayHalfWidth, `touchdown ${e.touchdownLeft.toFixed(1)} m off the centre line`);
  assert.ok(e.touchdownSink < 2, `touchdown sink ${e.touchdownSink.toFixed(2)} m/s`);
  assert.ok(e.touchdownCas < 70 * KT);
  assert.ok(e.stopAlong < 950 && Math.abs(e.stopLeft) < runwayHalfWidth, 'stops on the runway');
  assert.ok(r.duration < 600);
}

test('the test pilot flies a complete traffic pattern and lands on the runway (calm air)', () => {
  const r = flyPattern();
  checkPattern(r);
  assert.ok(Math.abs(r.events.touchdownLeft) < 3, 'on the centre line in calm air');
  assert.ok(r.csv.split('\n').length > 300, 'telemetry is recorded');
});

test('the same pattern in a crosswind with turbulence', () => {
  checkPattern(flyPattern({ turbulence: 0.5, wind: 4, windAngle: Math.PI / 3 }));
  checkPattern(flyPattern({ turbulence: 1, wind: 6, windAngle: -Math.PI / 2, seed: 5 }));
});

test('the pattern flight is deterministic', () => {
  const a = flyPattern({ turbulence: 0.7, wind: 3, windAngle: 1, seed: 11 });
  const b = flyPattern({ turbulence: 0.7, wind: 3, windAngle: 1, seed: 11 });
  assert.equal(a.csv, b.csv);
});
