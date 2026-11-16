import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim } from '../../../tools/testpilot/load.mjs';
import { Autopilot } from '../../../tools/testpilot/autopilot.mjs';
import { trimSim, DT, KT, FT } from '../src/index.js';

test('the trim solver converges across the flight envelope', () => {
  const sim = createSim();
  for (const altitude of [100, 1200, 2400]) {
    for (const kt of [60, 75, 90, 105]) {
      for (const flaps of [0, 1]) {
        if (flaps && kt > 90) continue; // fast flight with flaps needs more power than there is at altitude
        const t = trimSim(sim, { altitude, cas: kt * KT, flaps });
        assert.ok(t.converged, `level flight ${kt} kt, ${altitude} m, flaps ${flaps}`);
        assert.ok(t.residual < 1e-6);
        assert.ok(t.throttle > 0.05 && t.throttle <= 1);
        // accelerations really vanish in the trimmed state
        sim.evaluate(false);
        sim.accelerations();
        assert.ok(Math.abs(sim.uDot) < 1e-5 && Math.abs(sim.wDot) < 1e-5 && Math.abs(sim.qDot) < 1e-5);
      }
    }
  }
  assert.ok(trimSim(sim, { altitude: 1500, cas: 68 * KT, throttle: 0 }).converged, 'glide');
  assert.ok(trimSim(sim, { altitude: 150, cas: 74 * KT, throttle: 1 }).converged, 'full-power climb');
  assert.ok(trimSim(sim, { altitude: 300, cas: 62 * KT, throttle: 0, flaps: 3 }).converged, 'approach, full flaps');
});

test('trimmed flight stays trimmed with wings held level', () => {
  const sim = createSim();
  trimSim(sim, { altitude: 4000 * FT, cas: 100 * KT });
  const ap = new Autopilot(sim);
  const start = { altitude: sim.getState().position.altitude, ias: sim.getState().ias };
  const stick = sim.cPitch;
  for (let i = 0; i < 90 / DT; i++) {
    const s = sim.getState();
    ap.holdBank(s, 0);
    sim.setControls({ roll: ap.out.roll, yaw: ap.out.yaw, pitch: stick });
    sim.step();
  }
  const s = sim.getState();
  assert.ok(Math.abs(s.position.altitude - start.altitude) < 5, `altitude drift ${s.position.altitude - start.altitude}`);
  assert.ok(Math.abs(s.ias - start.ias) < 0.5, `speed drift ${s.ias - start.ias}`);
});

test('hands-off cruise does not roll away quickly (rigging cancels the propeller effects)', () => {
  const sim = createSim();
  trimSim(sim, { altitude: 4000 * FT, cas: 105 * KT });
  sim.advance(20);
  const s = sim.getState();
  assert.ok(Math.abs(s.roll) < 0.1, `bank after 20 s hands-off: ${(s.roll * 57.3).toFixed(1)} deg`);
});

// Signs of the stability derivatives, measured on the running model by small perturbations.
function perturb(sim, set) {
  sim.evaluate(false);
  sim.accelerations();
  const base = { p: sim.pDot, q: sim.qDot, r: sim.rDot };
  const saved = { u: sim.u, v: sim.v, w: sim.w, p: sim.p, q: sim.q, r: sim.r };
  set(sim);
  sim.evaluate(false);
  sim.accelerations();
  const out = { p: sim.pDot - base.p, q: sim.qDot - base.q, r: sim.rDot - base.r };
  Object.assign(sim, saved);
  return out;
}

test('static and dynamic stability have the right signs', () => {
  const sim = createSim();
  for (const kt of [65, 100]) {
    trimSim(sim, { altitude: 1000, cas: kt * KT });
    const V = sim.vAir;
    // more angle of attack -> nose-down pitching moment (Cm_alpha < 0)
    assert.ok(perturb(sim, (s) => (s.w += V * 0.02)).q < 0, 'pitch stiffness');
    // sideslip (wind from the right) -> nose turns into the wind (Cn_beta > 0) and rolls away (Cl_beta < 0)
    const slip = perturb(sim, (s) => (s.v += V * 0.02));
    assert.ok(slip.r > 0, 'weathercock stability');
    assert.ok(slip.p < 0, 'dihedral effect');
    // rate damping in all three axes
    assert.ok(perturb(sim, (s) => (s.p += 0.05)).p < 0, 'roll damping');
    assert.ok(perturb(sim, (s) => (s.q += 0.05)).q < 0, 'pitch damping');
    assert.ok(perturb(sim, (s) => (s.r += 0.05)).r < 0, 'yaw damping');
  }
});

test('controls act in the documented directions', () => {
  const sim = createSim();
  trimSim(sim, { altitude: 1000, cas: 90 * KT });
  const stick = sim.cPitch;
  const response = (controls) => {
    const saved = sim.serialize();
    sim.setControls(controls);
    sim.advance(0.6);
    const s = sim.getState();
    const out = { p: s.angularVelocity[0], q: s.angularVelocity[1], r: s.angularVelocity[2] };
    sim.restore(saved);
    return out;
  };
  assert.ok(response({ pitch: stick + 0.3 }).q > 0.02, 'pitch > 0 raises the nose');
  assert.ok(response({ roll: 0.5 }).p > 0.1, 'roll > 0 rolls right');
  assert.ok(response({ yaw: 0.5 }).r > 0.01, 'yaw > 0 yaws right');
});

test('the short period is well damped and the phugoid is slow', () => {
  const sim = createSim();
  trimSim(sim, { altitude: 1500, cas: 100 * KT });
  const stick = sim.cPitch;
  sim.setControls({ pitch: stick + 0.3 });
  sim.advance(0.5);
  sim.setControls({ pitch: stick });
  // after releasing the stick the pitch rate must die out within a few seconds
  sim.advance(4);
  assert.ok(Math.abs(sim.getState().angularVelocity[1]) < 0.02, 'short period damped');
  // the phugoid: count the altitude extrema over two minutes, wings held level
  const ap = new Autopilot(sim);
  let prev = sim.getState().verticalSpeed;
  const crossings = [];
  for (let i = 0; i < 120 / DT; i++) {
    const s = sim.getState();
    ap.holdBank(s, 0);
    sim.setControls({ roll: ap.out.roll, yaw: ap.out.yaw });
    sim.step();
    const vs = sim.getState().verticalSpeed;
    if (prev < 0 && vs >= 0) crossings.push(i * DT);
    prev = vs;
  }
  assert.ok(crossings.length >= 2, 'the phugoid oscillates');
  const period = crossings[1] - crossings[0];
  assert.ok(period > 20 && period < 50, `phugoid period ${period.toFixed(1)} s`);
});
