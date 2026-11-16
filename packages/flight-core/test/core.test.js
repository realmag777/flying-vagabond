import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, loadData } from '../../../tools/testpilot/load.mjs';
import { trimSim, DT, KT, G0 } from '../src/index.js';

// A scripted pilot: the same control inputs for a given step number, with no access to the state.
function scriptedControls(sim, step) {
  const t = step * DT;
  sim.setControls({
    pitch: 0.15 * Math.sin(t * 0.9),
    roll: 0.3 * Math.sin(t * 0.5),
    yaw: 0.1 * Math.sin(t * 0.7),
    throttle: 0.6 + 0.3 * Math.sin(t * 0.2),
  });
}

function flyScript(sim, steps, from = 0) {
  for (let i = from; i < from + steps; i++) {
    scriptedControls(sim, i);
    sim.step();
  }
}

function startInAir(config) {
  const sim = createSim({ config, seed: 42 });
  trimSim(sim, { altitude: 800, cas: 90 * KT });
  return sim;
}

const snapshot = (sim) => JSON.stringify(sim.serialize());

test('same inputs and seed give exactly the same trajectory (with turbulence)', () => {
  const a = startInAir({ turbulence: 1 });
  const b = startInAir({ turbulence: 1 });
  flyScript(a, 240 * 30);
  flyScript(b, 240 * 30);
  assert.equal(snapshot(a), snapshot(b));
  assert.ok(Number.isFinite(a.pn + a.pe + a.pd + a.u + a.p + a.q + a.r));
});

test('a different seed changes the turbulence', () => {
  const a = startInAir({ turbulence: 1 });
  const b = createSim({ config: { turbulence: 1 }, seed: 43 });
  trimSim(b, { altitude: 800, cas: 90 * KT });
  flyScript(a, 240 * 5);
  flyScript(b, 240 * 5);
  assert.notEqual(snapshot(a), snapshot(b));
});

test('serialize / restore continues with exactly the same trajectory', () => {
  const a = startInAir({ turbulence: 1 });
  flyScript(a, 240 * 10);
  const saved = JSON.parse(JSON.stringify(a.serialize())); // through JSON, as a save file would be
  flyScript(a, 240 * 10, 240 * 10);

  const b = createSim({ config: { turbulence: 1 }, seed: 999 });
  b.restore(saved);
  flyScript(b, 240 * 10, 240 * 10);
  assert.equal(snapshot(a), snapshot(b));
});

test('a recorded flight replays identically from its inputs', () => {
  const a = startInAir({ turbulence: 0.5 });
  const start = JSON.parse(JSON.stringify(a.serialize()));
  const inputs = [];
  for (let i = 0; i < 240 * 15; i++) {
    scriptedControls(a, i);
    inputs.push([a.cPitch, a.cRoll, a.cYaw, a.cThrottle]);
    a.step();
  }
  const b = createSim({ config: { turbulence: 0.5 }, seed: 7 });
  b.restore(start);
  for (const [pitch, roll, yaw, throttle] of inputs) {
    b.setControls({ pitch, roll, yaw, throttle });
    b.step();
  }
  assert.equal(snapshot(a), snapshot(b));
});

test('getState reports a consistent picture', () => {
  const sim = startInAir({});
  sim.advance(1);
  const s = sim.getState();
  assert.ok(Math.abs(s.ias - 90 * KT) < 1);
  assert.ok(s.tas > s.ias, 'true airspeed exceeds calibrated airspeed at altitude');
  assert.ok(Math.abs(s.loadFactor - 1) < 0.05);
  assert.equal(s.onGround, false);
  assert.equal(s.crashed, false);
  assert.ok(Math.abs(Math.hypot(...s.quaternion) - 1) < 1e-9);
});

test('free rigid body conserves energy and angular momentum (integrator check)', () => {
  // The same core with aerodynamics, engine and propeller switched off: a tumbling body in a vacuum.
  const data = loadData();
  const ac = structuredClone(data.aircraft);
  ac.geometry.wingArea = 1e-12;
  ac.engine.powerMaxW = 0;
  ac.engine.frictionTorque = 0;
  ac.engine.frictionPerRadSec = 0;
  ac.propeller.CT_J = [
    [0, 0],
    [5, 0],
  ];
  ac.propeller.CP_J = [
    [0, 0],
    [5, 0],
  ];
  ac.mass.inertia.Ixz = 80;
  const sim = createSim({ aircraft: ac, config: { propEffects: 0 } });
  sim.setState({ altitude: 5000, u: 30, v: 2, w: -5, p: 0.8, q: 0.5, r: -0.3, rpm: 0 });
  const m = ac.mass.total;
  const I = ac.mass.inertia;
  const energy = () => {
    const kin = 0.5 * m * (sim.u ** 2 + sim.v ** 2 + sim.w ** 2);
    const rot = 0.5 * (I.Ixx * sim.p ** 2 + I.Iyy * sim.q ** 2 + I.Izz * sim.r ** 2) - I.Ixz * sim.p * sim.r;
    return kin + rot + m * G0 * -sim.pd;
  };
  const momentumWorld = () => {
    const hx = I.Ixx * sim.p - I.Ixz * sim.r;
    const hy = I.Iyy * sim.q;
    const hz = I.Izz * sim.r - I.Ixz * sim.p;
    return [sim.r00 * hx + sim.r01 * hy + sim.r02 * hz, sim.r10 * hx + sim.r11 * hy + sim.r12 * hz, sim.r20 * hx + sim.r21 * hy + sim.r22 * hz];
  };
  const e0 = energy();
  const h0 = momentumWorld();
  sim.advance(20);
  const e1 = energy();
  const h1 = momentumWorld();
  assert.ok(Math.abs(e1 - e0) / e0 < 2e-3, `energy drift ${((e1 - e0) / e0).toExponential(2)}`);
  const hNorm = Math.hypot(...h0);
  const dh = Math.hypot(h1[0] - h0[0], h1[1] - h0[1], h1[2] - h0[2]);
  assert.ok(dh / hNorm < 2e-2, `angular momentum drift ${(dh / hNorm).toExponential(2)}`);
});

test('halving the time step barely changes a manoeuvre (integrator convergence)', () => {
  const fly = (dt) => {
    const sim = startInAir({});
    const stick = sim.cPitch;
    const steps = Math.round(8 / dt);
    for (let i = 0; i < steps; i++) {
      const t = i * dt;
      // a pitch doublet followed by a roll input
      sim.setControls({ pitch: stick + (t < 1 ? 0.25 : t < 2 ? -0.25 : 0), roll: t > 3 && t < 4 ? 0.5 : 0 });
      sim.step(dt);
    }
    const s = sim.getState();
    return { altitude: s.position.altitude, ias: s.ias, pitch: s.pitch, roll: s.roll };
  };
  const coarse = fly(DT);
  const fine = fly(DT / 2);
  assert.ok(Math.abs(coarse.altitude - fine.altitude) < 0.5, `altitude ${coarse.altitude} vs ${fine.altitude}`);
  assert.ok(Math.abs(coarse.ias - fine.ias) < 0.1, `airspeed ${coarse.ias} vs ${fine.ias}`);
  assert.ok(Math.abs(coarse.pitch - fine.pitch) < 0.005);
  assert.ok(Math.abs(coarse.roll - fine.roll) < 0.01);
});
