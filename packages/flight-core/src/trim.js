// Trim solver: finds the steady straight flight condition for a given speed and altitude.
// Unknowns: angle of attack, pitch command, propeller speed and either throttle (flight along a
// given path angle) or the flight path angle (fixed throttle, e.g. a glide or a full-power climb).

import { density, RHO0 } from './atmosphere.js';
import { clamp } from './util.js';

// Gaussian elimination with partial pivoting, in place. a is 4x4 (row arrays), b the right side.
function solve4(a, b) {
  const n = 4;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-14) return false;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let row = col + 1; row < n; row++) {
      const f = a[row][col] / a[col][col];
      for (let k = col; k < n; k++) a[row][k] -= f * a[col][k];
      b[row] -= f * b[col];
    }
  }
  for (let row = n - 1; row >= 0; row--) {
    let s = b[row];
    for (let k = row + 1; k < n; k++) s -= a[row][k] * b[k];
    b[row] = s / a[row][row];
  }
  return true;
}

// options: { altitude (m), cas or tas (m/s), flaps (detent index), gamma (rad, default 0),
//            throttle (0..1; when given, gamma becomes the unknown), north, east, heading }
// Leaves the simulation in the trimmed state and returns the solution.
export function trimSim(sim, options) {
  const ac = sim.ac;
  const altitude = options.altitude;
  const rho = density(altitude);
  const tas = options.tas ?? options.cas / Math.sqrt(rho / RHO0);
  const fixedThrottle = options.throttle !== undefined;
  const flaps = options.flaps ?? 0;

  sim.crash = 0;
  sim.gustU = 0;
  sim.gustV = 0;
  sim.gustW = 0;
  sim.alphaDot = 0;
  sim.stallFlag = 0;
  sim.cFlap = flaps;
  sim.flapDeg = ac.flapsDeg[flaps];
  sim.cRoll = 0;
  sim.cYaw = 0;
  sim.da = 0;
  sim.dr = 0;

  // x = [alpha, pitch command, throttle or gamma, propeller speed / omegaMax]
  const x = [0.05, 0, fixedThrottle ? (options.gamma ?? -0.05) : 0.6, 0.85];
  const res = [0, 0, 0, 0];

  const apply = (xv) => {
    const alpha = xv[0];
    const cmd = clamp(xv[1], -1, 1);
    const throttle = fixedThrottle ? options.throttle : clamp(xv[2], 0, 1);
    const gamma = fixedThrottle ? xv[2] : (options.gamma ?? 0);
    sim.setState({
      north: options.north ?? sim.pn,
      east: options.east ?? sim.pe,
      altitude,
      roll: 0,
      pitch: alpha + gamma,
      heading: options.heading ?? 0,
      u: tas * Math.cos(alpha),
      v: 0,
      w: tas * Math.sin(alpha),
      p: 0,
      q: 0,
      r: 0,
    });
    sim.omegaProp = Math.max(0.05, xv[3]) * ac.omegaMax;
    sim.de = cmd >= 0 ? cmd * ac.deMin : -cmd * ac.deMax;
    sim.throttleAct = throttle;
    sim.cThrottle = throttle;
  };
  // Trim is solved in the air mass: the steady wind is switched off during the evaluation.
  const evaluate = (xv, out) => {
    apply(xv);
    const wn = sim.windN;
    const we = sim.windE;
    const wd = sim.windD;
    sim.windN = 0;
    sim.windE = 0;
    sim.windD = 0;
    sim.evaluate(false);
    sim.windN = wn;
    sim.windE = we;
    sim.windD = wd;
    sim.accelerations();
    out[0] = sim.uDot;
    out[1] = sim.wDot;
    out[2] = sim.qDot;
    out[3] = sim.omegaDot / 100;
  };

  let converged = false;
  let norm = Infinity;
  const h = 1e-5;
  const limit = [0.05, 0.3, 0.15, 0.1];
  for (let iter = 0; iter < 400; iter++) {
    evaluate(x, res);
    norm = Math.hypot(res[0], res[1], res[2], res[3]);
    if (!Number.isFinite(norm)) break;
    if (norm < 1e-7) {
      converged = true;
      break;
    }
    const jac = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const plus = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const saved = x[k];
      x[k] = saved + h;
      evaluate(x, plus);
      x[k] = saved;
      for (let row = 0; row < 4; row++) jac[row][k] = (plus[row] - res[row]) / h;
    }
    const delta = [-res[0], -res[1], -res[2], -res[3]];
    if (!solve4(jac, delta)) break;
    // A damped update keeps the iteration inside the valid region.
    let scale = 1;
    for (let k = 0; k < 4; k++) scale = Math.min(scale, limit[k] / Math.max(Math.abs(delta[k]), 1e-12));
    for (let k = 0; k < 4; k++) x[k] += delta[k] * scale;
    // stay inside the region where the engine still responds, or the next Jacobian is singular
    x[3] = clamp(x[3], 0.05, ac.turbine && !fixedThrottle ? 0.995 : 1.5);
    if (!fixedThrottle) x[2] = clamp(x[2], 0.005, 0.995);
  }
  if (!Number.isFinite(x[0] + x[1] + x[2] + x[3])) {
    x[0] = 0.05;
    x[1] = 0;
    x[2] = fixedThrottle ? -0.05 : 0.6;
    x[3] = 0.85;
    converged = false;
  }
  apply(x);
  const cmd = clamp(x[1], -1, 1);
  const throttle = fixedThrottle ? options.throttle : x[2];
  // Put as much of the required elevator as possible on the trim tab, the rest on the stick.
  sim.cTrim = clamp(cmd / ac.trimAuthority, -1, 1);
  sim.cPitch = cmd - sim.cTrim * ac.trimAuthority;
  sim.alphaPrev = x[0];
  sim.evaluate(false);
  const inRange = Math.abs(x[1]) <= 1 && (fixedThrottle || (x[2] >= -1e-6 && x[2] <= 1 + 1e-6));
  return {
    converged: converged && inRange,
    residual: norm,
    alpha: x[0],
    gamma: fixedThrottle ? x[2] : (options.gamma ?? 0),
    pitchCommand: cmd,
    throttle,
    rpm: (sim.omegaProp * 60) / (2 * Math.PI),
    tas,
    thrust: sim.thrust,
    CL: sim.CL,
    CD: sim.CD,
    enginePower: sim.engineTorque * sim.omegaProp,
  };
}
