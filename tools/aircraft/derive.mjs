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

// Skids of a helicopter: four contact points that do not roll.
function skids({ front, back, track, height, k }) {
  const point = (name, x, y) => ({ name, type: 'wheel', pos: [x, y, height], k, c: k * 0.12, travel: 0.08, skid: true });
  return [point('skidFL', front, -track), point('skidFR', front, track), point('skidBL', back, -track), point('skidBR', back, track)];
}
// Emergency floats along the skids: enough to rest on the water.
function popOutFloats({ front, back, track, height }) {
  const out = [];
  for (const [side, y] of [
    ['L', -track],
    ['R', track],
  ])
    [front, (front * 2 + back) / 3, (front + back * 2) / 3, back].forEach((x, i) =>
      out.push({
        name: `float${side}${i + 1}`,
        type: 'float',
        pos: [x, y, height - 0.12],
        height: 0.5,
        buoyancy: 2100,
        width: 0.6,
        segment: 1.0,
        k: 150000,
        c: 8000,
        impactMax: 2.5,
        planing: 0.4,
      }),
    );
  return out;
}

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
  a.game = {
    capacity: spec.capacity,
    ...(spec.id === 'comet' ? { space: true } : {}),
    ...(spec.hull ? { dive: spec.hull.steerPitch > 0, floats: true } : {}),
  };
  if (spec.rotor) a.rotor = spec.rotor;
  if (spec.hull) a.hull = spec.hull;
  if (spec.water) a.water = spec.water;
  if (spec.stallWarningAlpha) {
    // no wing: the stall warning and the angle-of-attack limiter must stay silent
    a.aero.stallWarningAlpha = spec.stallWarningAlpha;
    a.aero.stallHysteresis = { setAlpha: 9, resetAlpha: 8 };
  }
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

// ---------------------------------------------------------------- Dragonfly: the helicopter
derive({
  id: 'dragonfly',
  name: 'Стрекоза',
  description:
    'Light helicopter: takes off and lands without a runway - on a pad, on a rock, on the water (on its floats). About 110 kt at best. Not a model of a real helicopter.',
  mass: 900,
  inertia: [900, 2600, 2300],
  // no wing: the fixed-wing part of the model must contribute nothing
  wingArea: 0.001,
  span: 1,
  chord: 1,
  aeroRef: [0, 0, 0],
  standHeight: 1.22,
  CD0: 0.03,
  oswald: 0.8,
  slipstream: 0,
  stallWarningAlpha: 9,
  controls: { throttleRatePerSec: 1.6, noseSteerMaxDeg: 0, trimAuthority: 0.4 },
  loadLimit: { elevatorQ: 1e9, lateralQ: 1e9 },
  engine: { thrustMaxN: 0, idleThrustFraction: 0, spoolTime: 1, idleDragArea: 0, rpmMax: 400, rpmIdle: 400, inertia: 0.01 },
  propeller: { diameter: 0.1, position: [0, 0, 0], pFactor: 0, spiralSlipstream: 0 },
  rotor: {
    radius: 4.6,
    hubHeight: 1.75,
    rpm: 400,
    collectiveMin: 0.3,
    collectiveMax: 1.55,
    densityExponent: 0.9,
    inflowDamping: 0.25,
    translationalLift: 0.12,
    groundEffect: 0.14,
    maxTilt: 0.14,
    flapback: 0.0008,
    rateTilt: 0.06,
    hubStiffness: 4000,
    rollDamping: 600,
    pitchDamping: 1500,
    tailArm: 5.6,
    pedalRange: 1.8,
    yawDamping: 2600,
    finFactor: 6,
    stabiliser: 1.2,
    dragArea: [0.42, 5, 7],
    discDrag: 1.1,
  },
  water: { planing: 0.05, dragLong: 0.4, dragLat: 1.2, verticalDamping: 2500, rudder: 0, impactSpeedMax: 25 },
  gear: [
    ...skids({ front: 1.2, back: -1.1, track: 1.05, height: 1.2, k: 60000 }),
    ...popOutFloats({ front: 1.3, back: -1.2, track: 1.05, height: 1.2 }),
    structure('tail', [-6.4, 0, -0.1], { impactMax: 3 }),
    structure('belly', [0.2, 0, 0.75]),
    structure('nose', [2.0, 0, 0.5]),
  ],
  limits: { touchdownVsMax: 3.2, structureImpactMax: 1.2, gearLoadMax: 40000, gPositive: 3.5, gNegative: -1, vne: 85 },
  speeds: { rotate: 0, climb: 30, approach: 20, cruise: 60 },
  capacity: 150,
  visual: {
    kind: 'heli',
    body: [0.93, 0.93, 0.9],
    accent: [0.85, 0.42, 0.1],
    cabin: { nose: 2.1, length: 3.6, width: 1.5, height: 1.75, belly: 0.75 },
    boom: 4.3,
    blades: 3,
    tailRotor: 0.75,
    eye: [-0.3, 0.45, -1.0],
  },
});

// ---------------------------------------------------------------- Comet: the rocket lander
derive({
  id: 'comet',
  name: 'Комета',
  description:
    'Rocket lander: rises on its engine, needs no air and no runway, reaches the Moon. Uses the rotorcraft force model with a rocket engine instead of a rotor. Not a model of a real craft.',
  mass: 1200,
  inertia: [1500, 1500, 1200],
  wingArea: 0.001,
  span: 1,
  chord: 1,
  aeroRef: [0, 0, 0],
  standHeight: 1.72,
  CD0: 0.03,
  oswald: 0.8,
  slipstream: 0,
  stallWarningAlpha: 9,
  controls: { throttleRatePerSec: 2.5, noseSteerMaxDeg: 0, trimAuthority: 0.3 },
  loadLimit: { elevatorQ: 1e9, lateralQ: 1e9 },
  engine: { thrustMaxN: 0, idleThrustFraction: 0, spoolTime: 1, idleDragArea: 0, rpmMax: 100, rpmIdle: 100, inertia: 0.01 },
  propeller: { diameter: 0.1, position: [0, 0, 0], pFactor: 0, spiralSlipstream: 0 },
  rotor: {
    vacuum: true,
    radius: 1.6,
    hubHeight: 1.1,
    rpm: 100,
    // the lever below the hover point fires the braking thrusters: in weak gravity nothing else stops a climb
    collectiveMin: -1.5,
    collectiveMax: 3,
    densityExponent: 0,
    inflowDamping: 0,
    translationalLift: 0,
    groundEffect: 0,
    maxTilt: 0.2,
    flapback: 0,
    rateTilt: 0.05,
    hubStiffness: 7000,
    rollDamping: 3200,
    pitchDamping: 3200,
    tailArm: 3,
    pedalRange: 0.9,
    yawDamping: 2600,
    finFactor: 0,
    stabiliser: 0,
    dragArea: [3, 3, 2.2],
    discDrag: 0,
    climbMax: 320,
    sinkMax: 160,
    landingSlope: 0.07,
    verticalGain: 0.04,
    sideThrust: 0.6,
  },
  gear: [...skids({ front: 1.5, back: -1.5, track: 1.5, height: 1.7, k: 90000 }), structure('belly', [0, 0, 1.2]), structure('nose', [0, 0, -2.6])],
  limits: { touchdownVsMax: 4, structureImpactMax: 1.5, gearLoadMax: 90000, gPositive: 6, gNegative: -2, vne: 5000 },
  speeds: { rotate: 0, climb: 100, approach: 20, cruise: 200 },
  capacity: 200,
  visual: { kind: 'rocket', body: [0.92, 0.92, 0.95], accent: [0.85, 0.2, 0.16], eye: [0, 0.4, -0.6] },
});

// ---------------------------------------------------------------- Nautilus: the diving boat
derive({
  id: 'nautilus',
  name: 'Наутилус',
  description:
    'A small diving boat: sails on the surface and under it, down to the sea bed. It cannot fly. Uses its own force model (a hull in the water). Not a model of a real craft.',
  mass: 2600,
  inertia: [1800, 9000, 9000],
  wingArea: 0.001,
  span: 1,
  chord: 1,
  aeroRef: [0, 0, 0],
  standHeight: 0,
  CD0: 0.03,
  oswald: 0.8,
  slipstream: 0,
  stallWarningAlpha: 9,
  controls: { throttleRatePerSec: 1.2, noseSteerMaxDeg: 0, trimAuthority: 0 },
  loadLimit: { elevatorQ: 1e9, lateralQ: 1e9 },
  engine: { thrustMaxN: 0, idleThrustFraction: 0, spoolTime: 1, idleDragArea: 0, rpmMax: 600, rpmIdle: 0, inertia: 0.01 },
  propeller: { diameter: 0.1, position: [0, 0, 0], pFactor: 0, spiralSlipstream: 0 },
  hull: {
    radius: 1.1,
    reserve: 1.25,
    thrustMax: 80000,
    dragArea: [0.9, 9, 9],
    steer: 9000,
    steerPitch: 2800,
    rollStiffness: 26000,
    pitchStiffness: 4500,
    damping: [9000, 22000, 22000],
  },
  gear: [structure('belly', [0, 0, 1.15]), structure('bow', [3.4, 0, 0.2]), structure('stern', [-3.4, 0, 0.2])],
  limits: { touchdownVsMax: 4, structureImpactMax: 2, gearLoadMax: 200000, gPositive: 6, gNegative: -6, vne: 60 },
  speeds: { rotate: 0, climb: 4, approach: 3, cruise: 7 },
  capacity: 300,
  visual: { kind: 'sub', body: [0.92, 0.72, 0.12], accent: [0.14, 0.2, 0.3], eye: [0, 0.9, -1.2] },
});

// ---------------------------------------------------------------- boats that stay on the surface
// The same hull model as the Nautilus, but no diving planes (steerPitch 0): they cannot go under.
derive({
  id: 'gull',
  name: 'Чайка',
  description:
    'A fast motor boat: stays on the surface, quick and light. It cannot fly or dive. Uses the hull force model. Not a model of a real craft.',
  mass: 1100,
  inertia: [600, 2600, 2600],
  wingArea: 0.001,
  span: 1,
  chord: 1,
  aeroRef: [0, 0, 0],
  standHeight: 0,
  CD0: 0.03,
  oswald: 0.8,
  slipstream: 0,
  stallWarningAlpha: 9,
  controls: { throttleRatePerSec: 0.9, noseSteerMaxDeg: 0, trimAuthority: 0 },
  loadLimit: { elevatorQ: 1e9, lateralQ: 1e9 },
  engine: { thrustMaxN: 0, idleThrustFraction: 0, spoolTime: 1, idleDragArea: 0, rpmMax: 900, rpmIdle: 0, inertia: 0.01 },
  propeller: { diameter: 0.1, position: [0, 0, 0], pFactor: 0, spiralSlipstream: 0 },
  hull: {
    radius: 0.75,
    reserve: 1.35,
    thrustMax: 26000,
    dragArea: [0.1, 5, 6],
    steer: 3200,
    steerPitch: 0,
    rollStiffness: 9000,
    pitchStiffness: 4200,
    damping: [3200, 7500, 7000],
  },
  gear: [structure('belly', [0, 0, 0.8]), structure('bow', [2.6, 0, 0.2]), structure('stern', [-2.6, 0, 0.2])],
  limits: { touchdownVsMax: 4, structureImpactMax: 2, gearLoadMax: 200000, gPositive: 6, gNegative: -6, vne: 60 },
  speeds: { rotate: 0, climb: 12, approach: 6, cruise: 20 },
  capacity: 150,
  visual: { kind: 'boat', length: 6.4, beam: 2.2, body: [0.95, 0.95, 0.92], accent: [0.85, 0.2, 0.16], cabin: 'open', eye: [0, 1.5, -0.4] },
});

derive({
  id: 'barge',
  name: 'Баржа',
  description:
    'A slow cargo boat with a big hold: carries ten times what a light aircraft does, on the surface only. Uses the hull force model. Not a model of a real craft.',
  mass: 9000,
  inertia: [9000, 62000, 62000],
  wingArea: 0.001,
  span: 1,
  chord: 1,
  aeroRef: [0, 0, 0],
  standHeight: 0,
  CD0: 0.03,
  oswald: 0.8,
  slipstream: 0,
  stallWarningAlpha: 9,
  controls: { throttleRatePerSec: 0.6, noseSteerMaxDeg: 0, trimAuthority: 0 },
  loadLimit: { elevatorQ: 1e9, lateralQ: 1e9 },
  engine: { thrustMaxN: 0, idleThrustFraction: 0, spoolTime: 1, idleDragArea: 0, rpmMax: 500, rpmIdle: 0, inertia: 0.01 },
  propeller: { diameter: 0.1, position: [0, 0, 0], pFactor: 0, spiralSlipstream: 0 },
  hull: {
    radius: 1.3,
    reserve: 1.3,
    thrustMax: 85000,
    dragArea: [2.5, 40, 40],
    steer: 60000,
    steerPitch: 0,
    rollStiffness: 190000,
    pitchStiffness: 90000,
    damping: [60000, 190000, 170000],
  },
  gear: [structure('belly', [0, 0, 1.35]), structure('bow', [6.5, 0, 0.3]), structure('stern', [-6.5, 0, 0.3])],
  limits: { touchdownVsMax: 4, structureImpactMax: 2, gearLoadMax: 400000, gPositive: 6, gNegative: -6, vne: 40 },
  speeds: { rotate: 0, climb: 6, approach: 3, cruise: 9 },
  capacity: 1200,
  visual: { kind: 'boat', length: 15, beam: 4.6, body: [0.2, 0.32, 0.42], accent: [0.9, 0.55, 0.12], cabin: 'aft', eye: [0, 4.2, 4.6] },
});
