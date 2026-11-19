// Derives the game aircraft "Mule", "Swift" and "Falcon" from the Vagabond file: the shape of the
// lift curve, the ground effect and most stability derivatives are inherited, mass, size, drag,
// thrust, landing gear and limits are set per aircraft. None of them is a model of a real aircraft.
//
//   node tools/aircraft/derive.mjs
//
// The JSON files it writes are the source of truth for the game; this script documents where their
// numbers came from and is rerun only when a whole aircraft is redesigned.

import { readFileSync, writeFileSync } from 'node:fs';

const base = JSON.parse(readFileSync('data/aircraft/vagabond.json', 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));

// A three-wheel landing gear: nose wheel and two main wheels (body axes: x forward, y right, z down).
function tricycle({ nose, main, track, height, kNose, kMain, travel = 0.2 }) {
  return [
    { name: 'nose', type: 'wheel', pos: [nose, 0, height], k: kNose, c: kNose * 0.1, travel, steerable: true },
    { name: 'left', type: 'wheel', pos: [main, -track, height], k: kMain, c: kMain * 0.08, travel, brake: 'left' },
    { name: 'right', type: 'wheel', pos: [main, track, height], k: kMain, c: kMain * 0.08, travel, brake: 'right' },
  ];
}
const structure = (name, pos, extra = {}) => ({ name, type: 'structure', pos, k: 291878, c: 29188, ...extra });

function derive(spec) {
  const a = clone(base);
  a.id = spec.id;
  a.name = spec.name;
  a.description = spec.description;
  a.mass.total = spec.mass;
  a.mass.inertia = { Ixx: spec.inertia[0], Iyy: spec.inertia[1], Izz: spec.inertia[2], Ixz: 0 };
  Object.assign(a.geometry, {
    wingArea: spec.wingArea,
    span: spec.span,
    chord: spec.chord,
    aeroRef: spec.aeroRef,
    halfWingArm: spec.span * 0.21,
    standHeight: spec.standHeight,
  });
  Object.assign(a.controls, spec.controls || {});
  a.controls.loadLimit = spec.loadLimit;
  // the lift curve keeps its shape; a thin or swept wing lifts less
  const k = spec.liftFactor || 1;
  a.aero.CL_alpha_table = a.aero.CL_alpha_table.map(([alpha, cl]) => [alpha, +(cl * k).toFixed(4)]);
  a.aero.CL_alpha_stalled_table = a.aero.CL_alpha_stalled_table.map(([alpha, cl]) => [alpha, +(cl * k).toFixed(4)]);
  a.aero.CL_linearSlope = +(a.aero.CL_linearSlope * k).toFixed(3);
  a.aero.CD0 = spec.CD0;
  a.aero.oswald = spec.oswald;
  a.aero.slipstreamTailFactor = spec.slipstream ?? 0.1;
  Object.assign(a.aero.derivatives, spec.derivatives || {});
  if (spec.flaps) a.aero.flaps = spec.flaps;
  Object.assign(a.engine, spec.engine);
  Object.assign(a.propeller, spec.propeller);
  a.gear = spec.gear;
  Object.assign(a.limits, spec.limits);
  a.speeds = spec.speeds;
  delete a.water;
  a.game = { capacity: spec.capacity };
  a.visual = spec.visual;
  a.sources = {
    general: `Game aircraft, not a model of a real one. Derived from the Vagabond file by tools/aircraft/derive.mjs: the shape of the lift curve (scaled by ${k}), the drag rise at high angles, the ground effect and the stability derivatives not listed below are inherited from it (and through it from the Trainer).`,
    design:
      'Mass, inertia, wing size, zero-lift drag, thrust, landing gear, control load limits, structural limits and speeds are OUR DESIGN CHOICE, tuned with the test-pilot tools until the measured performance matched the intent written in `description`.',
  };
  writeFileSync(`data/aircraft/${spec.id}.json`, JSON.stringify(a, null, 2) + '\n');
  console.log('written', spec.id);
}

// ---------------------------------------------------------------- Mule: slow, strong, carries a lot
derive({
  id: 'mule',
  name: 'Мул',
  description:
    'Bush cargo plane: three times the cargo of the Vagabond, short take-off and landing, about 170 kt at best. Not a model of a real aircraft.',
  mass: 1500,
  inertia: [3800, 3500, 7000],
  wingArea: 24,
  span: 14,
  chord: 1.75,
  aeroRef: [0, 0, -0.9],
  standHeight: 1.47,
  CD0: 0.045,
  oswald: 0.75,
  loadLimit: { elevatorQ: 700, lateralQ: 1100 },
  derivatives: { Cl_da: 0.2, Cm_q: -12 },
  engine: { thrustMaxN: 5600, idleThrustFraction: 0.03, spoolTime: 0.9, idleDragArea: 0.7, rpmMax: 2200, rpmIdle: 700 },
  propeller: { diameter: 2.3, position: [3.1, 0, -0.1] },
  gear: [
    ...tricycle({ nose: 2.5, main: -0.55, track: 1.6, height: 1.55, kNose: 63000, kMain: 110000 }),
    structure('prop', [3.1, 0, 1.05], { fatal: true }),
    structure('tail', [-6.4, 0, 0.35], { impactMax: 3 }),
    structure('leftTip', [0, -7, -0.95]),
    structure('rightTip', [0, 7, -0.95]),
    structure('belly', [0.3, 0, 1.05]),
  ],
  limits: { touchdownVsMax: 3.8, structureImpactMax: 1.2, gearLoadMax: 70000, gPositive: 3.8, gNegative: -1.5, vne: 110 },
  speeds: { rotate: 27, climb: 42, approach: 32, cruise: 72 },
  capacity: 400,
  visual: {
    kind: 'plane',
    profile: 'cargo',
    body: [0.9, 0.86, 0.7],
    accent: [0.2, 0.42, 0.3],
    fuselage: { nose: 3.3, tail: 6.6, width: 1.7, height: 1.9, belly: 1.0 },
    wing: { span: 14, rootChord: 2.0, tipChord: 1.4, sweep: 0, dihedral: 0.03, y: 0.9, z: -0.7, thickness: 0.3 },
    tail: { span: 5.2, chord: 1.3, finHeight: 2.3, z: 5.2, y: 0.5 },
    engine: { type: 'prop', diameter: 2.3, blades: 3, z: -3.1, y: 0.1 },
    wheel: 0.33,
    eye: [-0.4, 0.75, -1.6],
  },
});

// ---------------------------------------------------------------- Swift: small, quick, rolls fast
derive({
  id: 'swift',
  name: 'Стриж',
  description:
    'Aerobatic racer: light, about 330 kt at best, rolls three times faster than the Vagabond, carries almost nothing. Not a model of a real aircraft.',
  mass: 420,
  inertia: [270, 350, 560],
  wingArea: 8,
  span: 7,
  chord: 1.15,
  aeroRef: [0, 0, 0.1],
  standHeight: 1.08,
  CD0: 0.016,
  oswald: 0.82,
  loadLimit: { elevatorQ: 1100, lateralQ: 2600 },
  derivatives: { Cl_da: 0.28, Cl_p: -0.4, Cl_beta: -0.04, Cm_alpha: -0.7, Cm_q: -8 },
  engine: { thrustMaxN: 2300, idleThrustFraction: 0.03, spoolTime: 0.4, idleDragArea: 0.22, rpmMax: 3000, rpmIdle: 900 },
  propeller: { diameter: 1.7, position: [2.3, 0, 0.0] },
  gear: [
    ...tricycle({ nose: 1.5, main: -0.35, track: 1.0, height: 1.15, kNose: 22000, kMain: 36000, travel: 0.16 }),
    structure('prop', [2.3, 0, 0.87], { fatal: true }),
    structure('tail', [-3.4, 0, 0.3], { impactMax: 3 }),
    structure('leftTip', [0, -3.5, 0.2]),
    structure('rightTip', [0, 3.5, 0.2]),
    structure('belly', [0.2, 0, 0.6]),
  ],
  limits: { touchdownVsMax: 3.4, structureImpactMax: 1.2, gearLoadMax: 20000, gPositive: 9, gNegative: -6, vne: 190 },
  speeds: { rotate: 25, climb: 50, approach: 30, cruise: 110 },
  capacity: 30,
  visual: {
    kind: 'plane',
    profile: 'racer',
    body: [0.96, 0.78, 0.1],
    accent: [0.1, 0.1, 0.12],
    fuselage: { nose: 2.4, tail: 3.6, width: 0.9, height: 1.0, belly: 0.5 },
    wing: { span: 7, rootChord: 1.5, tipChord: 0.8, sweep: 0.15, dihedral: 0.05, y: -0.3, z: -0.55, thickness: 0.16 },
    tail: { span: 2.6, chord: 0.8, finHeight: 1.2, z: 2.9, y: 0.15 },
    engine: { type: 'prop', diameter: 1.7, blades: 2, z: -2.3, y: 0.0 },
    canopy: { from: -0.7, to: 0.9, height: 0.45 },
    wheel: 0.2,
    eye: [0, 0.55, -0.1],
  },
});

// ---------------------------------------------------------------- Falcon: the fighter
derive({
  id: 'falcon',
  name: 'Сокол',
  description:
    'Light jet fighter: about 600 kt at best, climbs like a rocket, needs a long runway (lift-off near 140 kt, approach near 150 kt). Not a model of a real aircraft; no compressibility is modelled.',
  mass: 4500,
  inertia: [6500, 30000, 34000],
  wingArea: 17,
  span: 8.2,
  chord: 2.3,
  aeroRef: [0, 0, 0.05],
  standHeight: 1.62,
  liftFactor: 0.75,
  CD0: 0.03,
  oswald: 0.7,
  slipstream: 0,
  controls: { flapRateDegPerSec: 15, throttleRatePerSec: 1.5, noseSteerMaxDeg: 8 },
  loadLimit: { elevatorQ: 4500, lateralQ: 8000 },
  derivatives: { Cl_da: 0.09, Cl_p: -0.3, Cl_beta: -0.06, Cm_alpha: -0.55, Cm_q: -7, Cn_beta: 0.1 },
  engine: { thrustMaxN: 30000, idleThrustFraction: 0.05, spoolTime: 1.6, idleDragArea: 0.3, rpmMax: 9000, rpmIdle: 3500, altitudeExponent: 0.8 },
  propeller: { diameter: 0.6, position: [-5.2, 0, 0], pFactor: 0, spiralSlipstream: 0 },
  gear: [
    ...tricycle({ nose: 3.7, main: -0.9, track: 1.5, height: 1.7, kNose: 190000, kMain: 330000, travel: 0.25 }),
    structure('nose', [5.6, 0, 0.5]),
    structure('tail', [-5.4, 0, 0.5], { impactMax: 3 }),
    structure('leftTip', [-1.2, -4.1, 0.1]),
    structure('rightTip', [-1.2, 4.1, 0.1]),
    structure('belly', [0.3, 0, 0.75]),
  ],
  limits: { touchdownVsMax: 4.2, structureImpactMax: 1.5, gearLoadMax: 210000, gPositive: 8, gNegative: -3, vne: 340 },
  speeds: { rotate: 68, climb: 150, approach: 78, cruise: 250 },
  capacity: 25,
  visual: {
    kind: 'plane',
    profile: 'jet',
    body: [0.5, 0.55, 0.6],
    accent: [0.86, 0.2, 0.14],
    fuselage: { nose: 5.8, tail: 5.6, width: 1.3, height: 1.25, belly: 0.65 },
    wing: { span: 8.2, rootChord: 3.4, tipChord: 1.0, sweep: 2.6, dihedral: -0.02, y: 0.0, z: -0.8, thickness: 0.14 },
    tail: { span: 4.0, chord: 1.5, finHeight: 2.1, z: 4.2, y: 0.1, sweep: 1.1, twin: true },
    engine: { type: 'jet', z: 5.5, y: 0.05 },
    canopy: { from: -3.3, to: -1.2, height: 0.5 },
    wheel: 0.3,
    eye: [0, 0.75, -2.5],
  },
});
