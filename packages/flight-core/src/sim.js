// Flight simulation core: 6-DOF rigid body, coefficient build-up aerodynamics, piston engine,
// fixed-pitch propeller, landing gear and turbulence.
//
// No rendering, DOM or browser dependencies: runs in a browser, a Web Worker and Node.
// Axes: body x forward, y right, z down; world north / east / down (NED), metres.
// The attitude quaternion (q0, q1, q2, q3) rotates body vectors into the world frame.
// The simulation advances in fixed steps of DT seconds and never allocates in step().

import { density, G0, RHO0 } from './atmosphere.js';
import { DEG, clamp, approach, makeTable, makeTableXY, lookup, nextGaussianPair } from './util.js';

export const DT = 1 / 240;

export const CRASH_NONE = 0;
export const CRASH_HARD_LANDING = 1;
export const CRASH_STRUCTURE = 2;
export const CRASH_PROP_STRIKE = 3;
export const CRASH_GEAR_COLLAPSE = 4;
export const CRASH_WATER = 5;
export const CRASH_OVERSTRESS = 6;
export const CRASH_NAMES = ['none', 'hard_landing', 'structure_strike', 'prop_strike', 'gear_collapse', 'water', 'overstress'];

export const DEFAULT_CONFIG = {
  propEffects: 1, // 0..1: torque reaction, P-factor, spiral slipstream, gyroscopic moment
  turbulence: 0, // 0..1 scale of the gust intensity
  damageTolerance: 1, // multiplier of every crash threshold
  asymmetricStall: true,
  stallHysteresis: true,
};

const FT_PER_M = 3.280839895;
const TWO_PI = Math.PI * 2;

// Turns the aircraft JSON into flat numbers and lookup tables for the hot loop.
export function compileAircraft(json) {
  const a = json.aero;
  const d = a.derivatives;
  const g = json.geometry;
  const flapDeg = a.flaps.map((f) => f.deg);
  const ac = {
    json,
    mass: json.mass.total,
    Ixx: json.mass.inertia.Ixx,
    Iyy: json.mass.inertia.Iyy,
    Izz: json.mass.inertia.Izz,
    Ixz: json.mass.inertia.Ixz,
    S: g.wingArea,
    b: g.span,
    c: g.chord,
    refX: g.aeroRef[0],
    refY: g.aeroRef[1],
    refZ: g.aeroRef[2],
    halfWingArm: g.halfWingArm,
    clTable: makeTable(a.CL_alpha_table),
    clStalledTable: makeTable(a.CL_alpha_stalled_table),
    hystSet: a.stallHysteresis.setAlpha,
    hystReset: a.stallHysteresis.resetAlpha,
    clSlope: a.CL_linearSlope,
    stallWarningAlpha: a.stallWarningAlpha,
    CD0: a.CD0,
    K: 1 / (Math.PI * a.oswald * ((g.span * g.span) / g.wingArea)),
    dCdAlphaTable: makeTable(a.dCD_alpha_table),
    d: { ...d },
    flapCL: makeTableXY(
      flapDeg,
      a.flaps.map((f) => f.dCL),
    ),
    flapCD: makeTableXY(
      flapDeg,
      a.flaps.map((f) => f.dCD),
    ),
    flapCm: makeTableXY(
      flapDeg,
      a.flaps.map((f) => f.dCm),
    ),
    geCL: makeTableXY(a.groundEffect.h_b, a.groundEffect.kCL),
    geCDi: makeTableXY(a.groundEffect.h_b, a.groundEffect.kCDi),
    tailSlipstream: a.slipstreamTailFactor,
    // controls
    deMin: json.controls.elevator.minDeg * DEG,
    deMax: json.controls.elevator.maxDeg * DEG,
    deRate: json.controls.elevator.rateDegPerSec * DEG,
    daMax: json.controls.aileron.maxDeg * DEG,
    daRate: json.controls.aileron.rateDegPerSec * DEG,
    drMax: json.controls.rudder.maxDeg * DEG,
    drRate: json.controls.rudder.rateDegPerSec * DEG,
    flapsDeg: json.controls.flapsDeg.slice(),
    flapRate: json.controls.flapRateDegPerSec,
    throttleRate: json.controls.throttleRatePerSec,
    trimAuthority: json.controls.trimAuthority,
    steerMax: json.controls.noseSteerMaxDeg * DEG,
    // air loads: above this dynamic pressure the surfaces can no longer be held fully deflected
    loadElevatorQ: json.controls.loadLimit?.elevatorQ ?? Infinity,
    loadLateralQ: json.controls.loadLimit?.lateralQ ?? Infinity,
    rigAileron: (json.controls.rigging?.aileronDeg ?? 0) * DEG,
    rigRudder: (json.controls.rigging?.rudderDeg ?? 0) * DEG,
    // engine
    // engine: "piston" drives the propeller tables below; "turbine" is a simple thrust engine
    turbine: json.engine.type === 'turbine',
    // A boat that dives: it lives in the water, not in the air (see _hullForces).
    hull: json.hull ? { ...json.hull } : null,
    // A helicopter: the lift comes from a rotor instead of a wing (see _rotorForces).
    rotor: json.rotor
      ? {
          ...json.rotor,
          area: Math.PI * json.rotor.radius * json.rotor.radius,
          omega: (json.rotor.rpm * TWO_PI) / 60,
          thrustFactor: json.rotor.thrustFactor ?? 1,
        }
      : null,
    powerMax: json.engine.powerMaxW ?? 0,
    omegaMax: (json.engine.rpmMax * TWO_PI) / 60,
    omegaIdle: (json.engine.rpmIdle * TWO_PI) / 60,
    torqueCurve: makeTable(
      json.engine.torqueCurve ?? [
        [0, 1],
        [2, 1],
      ],
    ),
    altA: json.engine.altitude?.a ?? 1,
    altB: json.engine.altitude?.b ?? 0,
    idleFraction: json.engine.idleFraction ?? 0,
    friction0: json.engine.frictionTorque ?? 0,
    friction1: json.engine.frictionPerRadSec ?? 0,
    engineInertia: json.engine.inertia,
    thrustMax: json.engine.thrustMaxN ?? 0,
    idleThrust: json.engine.idleThrustFraction ?? 0,
    spoolTime: json.engine.spoolTime ?? 0.7,
    altitudeExponent: json.engine.altitudeExponent ?? 0.7,
    idleDragArea: json.engine.idleDragArea ?? 0,
    // propeller
    propD: json.propeller.diameter,
    propX: json.propeller.position[0],
    propY: json.propeller.position[1],
    propZ: json.propeller.position[2],
    propSense: json.propeller.sense,
    ctTable: makeTable(json.propeller.CT_J),
    cpTable: makeTable(json.propeller.CP_J),
    ctScale: json.propeller.ctScale,
    cpScale: json.propeller.cpScale,
    pFactor: json.propeller.pFactor,
    spiral: json.propeller.spiralSlipstream,
    // gear
    gear: json.gear.map((p) => ({
      name: p.name,
      wheel: p.type === 'wheel',
      x: p.pos[0],
      y: p.pos[1],
      z: p.pos[2],
      k: p.k,
      c: p.c,
      travel: p.travel || 0,
      steerable: !!p.steerable,
      brake: p.skid ? 3 : p.brake === 'left' ? 1 : p.brake === 'right' ? 2 : 0,
      skid: !!p.skid, // a skid does not roll: it always brakes
      fatal: !!p.fatal,
      propStrike: p.name === 'prop',
      // float: a buoyant section of a pontoon; works on water, acts as a skid on land
      float: p.type === 'float',
      floatHeight: p.height || 0.4,
      buoyancyK: (p.buoyancy || 0) / (p.height || 0.4),
      width: p.width || 0.5,
      segment: p.segment || 1,
      // share of the planing lift this section takes (the forebody of a float carries the load)
      planing: p.planing ?? 1,
      waterRudder: !!p.waterRudder,
      impactMax: p.impactMax ?? json.limits.structureImpactMax,
    })),
    hasFloats: json.gear.some((p) => p.type === 'float'),
    waterPlaning: json.water?.planing ?? 0.15,
    waterDragLong: json.water?.dragLong ?? 0.06,
    waterDragLat: json.water?.dragLat ?? 1.2,
    waterDamping: json.water?.verticalDamping ?? 1500,
    waterRudderPower: json.water?.rudder ?? 0.3,
    waterImpactMax: json.water?.impactSpeedMax ?? 40,
    tireK: json.tire.stiffness,
    tireC: json.tire.damping,
    tireRelax: json.tire.relaxationLength,
    brakeFactor: json.tire.brakeFactor ?? 1, // brake upgrades
    limits: { ...json.limits },
  };
  return ac;
}

export class FlightSim {
  // options: { aircraft (JSON), surfaces (table from makeSurfaceTable), world, config, seed }
  constructor(options) {
    this.world = options.world;
    this.surfaces = options.surfaces;
    this.config = { ...DEFAULT_CONFIG, ...(options.config || {}) };
    this.setAircraft(options.aircraft);
    this.rng = { state: (options.seed ?? 1) >>> 0 };
    this._gauss = new Float64Array(2);
    this._surf = { height: 0, type: 0 };
    this._state = null;
    this.reset();
  }

  setAircraft(json) {
    this.ac = compileAircraft(json);
    // contact arrays follow the number of contact points of the aircraft
    const n = this.ac.gear.length;
    if (!this.gearLoad || this.gearLoad.length !== n) {
      this.gearLoad = new Float64Array(n); // normal force per contact point, N
      this.gearComp = new Float64Array(n); // penetration / strut compression / float depth, m
      this.gearZl = new Float64Array(n); // tyre bristle deflection, longitudinal
      this.gearZs = new Float64Array(n); // tyre bristle deflection, lateral
      this.gearContact = new Uint8Array(n);
      this._state = null;
    }
  }

  reset() {
    this.t = 0;
    this.steps = 0;
    this.pn = 0;
    this.pe = 0;
    this.pd = -1000;
    this.u = 50;
    this.v = 0;
    this.w = 0;
    this.q0 = 1;
    this.q1 = 0;
    this.q2 = 0;
    this.q3 = 0;
    this.p = 0;
    this.q = 0;
    this.r = 0;
    this.omegaProp = this.ac.omegaMax * 0.8;
    // control surfaces (actual positions)
    this.de = 0;
    this.da = 0;
    this.dr = 0;
    this.flapDeg = 0;
    this.throttleAct = 0;
    // pilot commands
    this.cPitch = 0;
    this.cRoll = 0;
    this.cYaw = 0;
    this.cThrottle = 0;
    this.cFlap = 0;
    this.cBrakeL = 0;
    this.cBrakeR = 0;
    this.cParking = 0;
    this.cTrim = 0;
    // lagged aerodynamic states
    this.alphaPrev = 0;
    this.alphaDot = 0;
    this.stallFlag = 0;
    // wind: steady part in world axes and Dryden filter states (body axes)
    this.windN = 0;
    this.windE = 0;
    this.windD = 0;
    this.gustW20 = 7.7; // wind speed at 20 ft that sets gust intensity at turbulence = 1 (m/s)
    this.tu = 0;
    this.tv1 = 0;
    this.tv2 = 0;
    this.tw1 = 0;
    this.tw2 = 0;
    this.gustU = 0;
    this.gustV = 0;
    this.gustW = 0;
    this.gearLoad.fill(0);
    this.gearComp.fill(0);
    this.gearZl.fill(0);
    this.gearZs.fill(0);
    this.gearContact.fill(0);
    this.crash = CRASH_NONE;
    this.crashPoint = -1;
    this.powerLimit = 1; // share of the engine that is left after damage, 0..1 (set by the game)
    this.rotorReserve = 1; // energy stored in a turning rotor, 0..1: what a dead engine leaves for a flare
    this.rotorDraw = 0; // how much of it is being taken now (in shares of the weight)
    this.rotorAuto = 0; // how well the air from below turns the rotor now, 0..1
    this._zeroOutputs();
    this._updateRotation();
  }

  _zeroOutputs() {
    this.alpha = 0;
    this.beta = 0;
    this.vAir = 0;
    this.qbar = 0;
    this.rho = RHO0;
    this.agl = 0;
    // cargo on board, kg: added to the mass at the centre of gravity (the moments of inertia stay)
    if (this.payload === undefined) this.payload = 0;
    this.gravity = 1;
    this.g = G0;
    this.groundHeight = 0;
    this.CL = 0;
    this.CD = 0;
    this.thrust = 0;
    this.engineTorque = 0;
    this.propTorque = 0;
    this.omegaDot = 0;
    this.fx = 0;
    this.fy = 0;
    this.fz = 0;
    this.mx = 0;
    this.my = 0;
    this.mz = 0;
    this.nz = 1;
    this.onGround = false;
    this.wheelsOnGround = 0;
    this.floatsInWater = 0;
  }

  // ---------- public control API (keyboard, gamepad, test pilot and agents use the same calls) ----------

  // Any subset of: pitch, roll, yaw (-1..1), throttle (0..1), flaps (detent index), brakeLeft, brakeRight,
  // parkingBrake (0..1), trim (-1..1). pitch > 0 pulls the nose up, roll > 0 rolls right, yaw > 0 yaws right.
  setControls(c) {
    if (c.pitch !== undefined) this.cPitch = clamp(c.pitch, -1, 1);
    if (c.roll !== undefined) this.cRoll = clamp(c.roll, -1, 1);
    if (c.yaw !== undefined) this.cYaw = clamp(c.yaw, -1, 1);
    if (c.throttle !== undefined) this.cThrottle = clamp(c.throttle, 0, 1);
    if (c.flaps !== undefined) this.cFlap = clamp(Math.round(c.flaps), 0, this.ac.flapsDeg.length - 1);
    if (c.brakeLeft !== undefined) this.cBrakeL = clamp(c.brakeLeft, 0, 1);
    if (c.brakeRight !== undefined) this.cBrakeR = clamp(c.brakeRight, 0, 1);
    if (c.parkingBrake !== undefined) this.cParking = clamp(c.parkingBrake, 0, 1);
    if (c.trim !== undefined) this.cTrim = clamp(c.trim, -1, 1);
  }

  setWind(north, east, down = 0) {
    this.windN = north;
    this.windE = east;
    this.windD = down;
  }

  // Places the aircraft. Angles in radians, speeds in body axes (m/s).
  setState(s) {
    if (s.north !== undefined) this.pn = s.north;
    if (s.east !== undefined) this.pe = s.east;
    if (s.altitude !== undefined) this.pd = -s.altitude;
    if (s.heading !== undefined || s.pitch !== undefined || s.roll !== undefined) {
      this.setEuler(s.roll ?? 0, s.pitch ?? 0, s.heading ?? 0);
    }
    if (s.u !== undefined) this.u = s.u;
    if (s.v !== undefined) this.v = s.v;
    if (s.w !== undefined) this.w = s.w;
    if (s.p !== undefined) this.p = s.p;
    if (s.q !== undefined) this.q = s.q;
    if (s.r !== undefined) this.r = s.r;
    if (s.rpm !== undefined) this.omegaProp = (s.rpm * TWO_PI) / 60;
    this._updateRotation();
  }

  setEuler(roll, pitch, heading) {
    const cr = Math.cos(roll / 2);
    const sr = Math.sin(roll / 2);
    const cp = Math.cos(pitch / 2);
    const sp = Math.sin(pitch / 2);
    const cy = Math.cos(heading / 2);
    const sy = Math.sin(heading / 2);
    this.q0 = cr * cp * cy + sr * sp * sy;
    this.q1 = sr * cp * cy - cr * sp * sy;
    this.q2 = cr * sp * cy + sr * cp * sy;
    this.q3 = cr * cp * sy - sr * sp * cy;
    this._updateRotation();
  }

  // Moves every control surface straight to its commanded position (used when (re)placing the aircraft).
  snapControls() {
    this._moveSurfaces(1e9);
  }

  _updateRotation() {
    const { q0, q1, q2, q3 } = this;
    this.r00 = 1 - 2 * (q2 * q2 + q3 * q3);
    this.r01 = 2 * (q1 * q2 - q0 * q3);
    this.r02 = 2 * (q1 * q3 + q0 * q2);
    this.r10 = 2 * (q1 * q2 + q0 * q3);
    this.r11 = 1 - 2 * (q1 * q1 + q3 * q3);
    this.r12 = 2 * (q2 * q3 - q0 * q1);
    this.r20 = 2 * (q1 * q3 - q0 * q2);
    this.r21 = 2 * (q2 * q3 + q0 * q1);
    this.r22 = 1 - 2 * (q1 * q1 + q2 * q2);
  }

  _moveSurfaces(dt) {
    const ac = this.ac;
    // Air loads: the faster the flight, the smaller the deflection the pilot can hold. The trim tab is
    // not affected - it is what carries the load in steady flight.
    let stick = this.cPitch;
    let daTarget = this.cRoll * ac.daMax;
    let drTarget = -this.cYaw * ac.drMax;
    // elevator in proportion: the largest load factor the stick can pull stays about constant
    if (this.qbar > ac.loadElevatorQ) stick *= ac.loadElevatorQ / this.qbar;
    // ailerons and rudder with the square root: the roll rate stays about constant
    if (this.qbar > ac.loadLateralQ) {
      const ratio = Math.sqrt(ac.loadLateralQ / this.qbar);
      daTarget *= ratio;
      drTarget *= ratio;
    }
    const cmd = clamp(stick + this.cTrim * ac.trimAuthority, -1, 1);
    const deTarget = cmd >= 0 ? cmd * ac.deMin : -cmd * ac.deMax;
    this.de = approach(this.de, deTarget, ac.deRate * dt);
    this.da = approach(this.da, daTarget, ac.daRate * dt);
    this.dr = approach(this.dr, drTarget, ac.drRate * dt);
    this.flapDeg = approach(this.flapDeg, ac.flapsDeg[this.cFlap], ac.flapRate * dt);
    // a damaged engine gives only a part of what the lever asks for (0: it is dead); the lever of a
    // helicopter is the pitch of the blades, which still moves - what the rotor can give is decided
    // in _rotorForces
    const left = ac.rotor && !ac.rotor.vacuum ? 1 : this.powerLimit;
    this.throttleAct = approach(this.throttleAct, this.cThrottle * left, ac.throttleRate * dt);
  }

  // Simplified Dryden gusts (MIL-F-8785C low-altitude form), applied in body axes.
  _updateTurbulence(dt) {
    const scale = this.config.turbulence;
    if (scale <= 0) {
      this.gustU = 0;
      this.gustV = 0;
      this.gustW = 0;
      return;
    }
    const hFt = clamp(this.agl * FT_PER_M, 10, 1000);
    const base = 0.177 + 0.000823 * hFt;
    const sigmaW = 0.1 * this.gustW20 * scale;
    const sigmaU = sigmaW / Math.pow(base, 0.4);
    const lw = hFt / FT_PER_M;
    const lu = hFt / Math.pow(base, 1.2) / FT_PER_M;
    const speed = Math.max(this.vAir, 10);
    const tauU = lu / speed;
    const tauW = lw / speed;
    const g = this._gauss;
    nextGaussianPair(this.rng, g);
    const n1 = g[0];
    const n2 = g[1];
    nextGaussianPair(this.rng, g);
    const n3 = g[0];
    const a = Math.exp(-dt / tauU);
    this.tu = a * this.tu + sigmaU * Math.sqrt(1 - a * a) * n1;
    const sq = 1 / Math.sqrt(dt);
    // second-order filters: K (1 + sqrt(3) tau s) / (1 + tau s)^2 with K = sigma sqrt(tau)
    this.tv2 += dt * (-this.tv1 / (tauU * tauU) - (2 * this.tv2) / tauU + n2 * sq);
    this.tv1 += dt * this.tv2;
    this.tw2 += dt * (-this.tw1 / (tauW * tauW) - (2 * this.tw2) / tauW + n3 * sq);
    this.tw1 += dt * this.tw2;
    this.gustU = this.tu;
    this.gustV = (sigmaU * Math.sqrt(tauU) * (this.tv1 + 1.7320508 * tauU * this.tv2)) / (tauU * tauU);
    this.gustW = (sigmaW * Math.sqrt(tauW) * (this.tw1 + 1.7320508 * tauW * this.tw2)) / (tauW * tauW);
  }

  // Computes every force and moment for the current state.
  // advance = true also advances the lagged internal states (alpha rate, stall flag, tyre bristles)
  // and performs crash detection; advance = false is a pure evaluation used by the trim solver.
  evaluate(advance, dt = DT) {
    const ac = this.ac;
    const cfg = this.config;
    const d = ac.d;
    const { r00, r01, r02, r10, r11, r12, r20, r21, r22 } = this;
    const { u, v, w, p, q, r } = this;

    const altitude = -this.pd;
    const rho = density(altitude);
    this.rho = rho;
    const surf = this._surf;
    this.world.surface(this.pn, this.pe, surf, altitude);
    this.groundHeight = surf.height;
    this.agl = altitude - surf.height;
    // gravity as a share of the normal one: the world may have small bodies with a weaker pull
    this.gravity = this.world.gravity ? this.world.gravity(this.pn, this.pe, altitude) : 1;

    // ----- air-relative velocity -----
    const ua = u - (r00 * this.windN + r10 * this.windE + r20 * this.windD) - this.gustU;
    const va = v - (r01 * this.windN + r11 * this.windE + r21 * this.windD) - this.gustV;
    const wa = w - (r02 * this.windN + r12 * this.windE + r22 * this.windD) - this.gustW;
    const V = Math.sqrt(ua * ua + va * va + wa * wa);
    const Vs = V > 1 ? V : 1;
    const alpha = V > 0.1 ? Math.atan2(wa, ua) : 0;
    const sinBeta = V > 0.1 ? clamp(va / V, -1, 1) : 0;
    const beta = Math.asin(sinBeta);
    const qbar = 0.5 * rho * V * V;
    this.vAir = V;
    this.alpha = alpha;
    this.beta = beta;
    this.qbar = qbar;

    if (advance) {
      let da = alpha - this.alphaPrev;
      if (da > Math.PI) da -= TWO_PI;
      else if (da < -Math.PI) da += TWO_PI;
      // The angle-of-attack rate only means something in forward flight. In sideways or slow flow
      // (a crosswind on the ground) alpha jumps around, so the rate terms are switched off there.
      if (ua > 6) {
        const raw = clamp(da / dt, -2, 2);
        this.alphaDot += (raw - this.alphaDot) * Math.min(1, dt / 0.05);
      } else {
        this.alphaDot = 0;
      }
      this.alphaPrev = alpha;
      if (alpha > ac.hystSet) this.stallFlag = 1;
      else if (alpha < ac.hystReset) this.stallFlag = 0;
    }
    const alphaDot = this.alphaDot;

    // ----- engine and propeller -----
    const omega = this.omegaProp;
    const nRev = omega / TWO_PI;
    const D = ac.propD;
    const uax = ua > 0 ? ua : 0;
    const sigma = rho / RHO0;
    let thrust;
    let propTorque;
    let engineTorque;
    if (ac.hull) {
      // Diving boat: the screw follows the throttle; its thrust is part of the hull forces.
      const target = ac.omegaIdle + (ac.omegaMax - ac.omegaIdle) * this.throttleAct;
      this.omegaDot = (target - omega) / 0.8;
      thrust = 0;
      propTorque = 0;
      engineTorque = 0;
    } else if (ac.rotor) {
      // Rotorcraft: a governor keeps the rotor speed; the "throttle" lever is the collective pitch.
      this.omegaDot = (ac.rotor.omega - omega) / 1.5;
      thrust = 0;
      propTorque = 0;
      engineTorque = 0;
    } else if (ac.turbine) {
      // Thrust engine: the spool follows the throttle with a lag; thrust depends on the spool speed and
      // the air density and hardly on the flight speed. With the throttle closed the windmilling
      // propeller acts as an air brake.
      const target = ac.omegaIdle + (ac.omegaMax - ac.omegaIdle) * this.throttleAct;
      this.omegaDot = (target - omega) / ac.spoolTime;
      const spool = clamp((omega - ac.omegaIdle) / (ac.omegaMax - ac.omegaIdle), 0, 1);
      const level = ac.idleThrust + (1 - ac.idleThrust) * spool * spool;
      // the air brake fades quickly as the engine spools up, and saturates at high speed
      const slack = 1 - spool;
      const brake = ac.idleDragArea * (qbar < 4000 ? qbar : 4000) * slack * slack * slack * slack;
      thrust = ac.thrustMax * level * Math.pow(sigma, ac.altitudeExponent) - brake;
      propTorque = 0;
      engineTorque = 0;
    } else {
      const J = uax / Math.max(nRev * D, 0.1);
      const n2 = nRev * nRev;
      const D4 = D * D * D * D;
      thrust = lookup(ac.ctTable, J) * ac.ctScale * rho * n2 * D4;
      propTorque = (lookup(ac.cpTable, J) * ac.cpScale * rho * n2 * D4 * D) / TWO_PI;
      const altFactor = Math.max(0, ac.altA * sigma - ac.altB);
      const fullTorque = (ac.powerMax / ac.omegaMax) * lookup(ac.torqueCurve, omega / ac.omegaMax) * altFactor;
      const friction = ac.friction0 + ac.friction1 * omega;
      // A closed throttle passes a roughly constant air flow, so the idle torque falls as the speed rises.
      const idle = ac.idleFraction * Math.min(1.5, ac.omegaIdle / (omega > 1 ? omega : 1));
      const throttleFraction = idle + (1 - idle) * this.throttleAct;
      engineTorque = (fullTorque + friction) * throttleFraction - friction;
      this.omegaDot = (engineTorque - propTorque) / ac.engineInertia;
    }
    this.thrust = thrust;
    this.propTorque = propTorque;
    this.engineTorque = engineTorque;
    const diskArea = (Math.PI * D * D) / 4;
    const induced = thrust > 0 ? 0.5 * (-uax + Math.sqrt(uax * uax + (2 * thrust) / (rho * diskArea))) : 0;
    const vTail = uax + 2 * induced;
    const qSlip = 0.5 * rho * vTail * vTail;
    const qTail = qbar + ac.tailSlipstream * Math.max(0, qSlip - qbar);

    let fx = thrust;
    let fy = 0;
    let fz = 0;
    let mx = 0;
    let my = ac.propZ * thrust;
    let mz = -ac.propY * thrust;
    if (ac.hull) {
      const out = this._rotor || (this._rotor = { fx: 0, fy: 0, fz: 0, mx: 0, my: 0, mz: 0, thrust: 0 });
      this._hullForces(out, surf, altitude, advance);
      fx += out.fx;
      fy += out.fy;
      fz += out.fz;
      mx += out.mx;
      my += out.my;
      mz += out.mz;
      this.thrust = out.thrust;
    }
    if (ac.rotor) {
      const out = this._rotor || (this._rotor = { fx: 0, fy: 0, fz: 0, mx: 0, my: 0, mz: 0, thrust: 0 });
      this._rotorForces(out, ua, va, wa, rho);
      fx += out.fx;
      fy += out.fy;
      fz += out.fz;
      mx += out.mx;
      my += out.my;
      mz += out.mz;
      this.thrust = out.thrust;
    }
    const fxEffects = cfg.propEffects;
    if (fxEffects > 0) {
      const sense = ac.propSense;
      // torque reaction on the airframe
      mx -= sense * engineTorque * fxEffects;
      // gyroscopic moment of the spinning propeller: -omega_body x H
      const H = ac.engineInertia * omega * sense * fxEffects;
      my -= r * H;
      mz += q * H;
      if (thrust > 0) {
        // P-factor: the thrust centre moves sideways with the angle of attack of the propeller axis
        mz -= sense * ac.pFactor * (D / 2) * clamp(alpha, -0.35, 0.35) * thrust * fxEffects;
        // spiral slipstream pushing on the fin: strongest at low speed and high power
        const slip = (2 * induced) / (uax + 2 * induced + 1e-3);
        mz -= sense * ac.spiral * thrust * D * slip * fxEffects;
      }
    }

    // ----- aerodynamics (coefficient build-up) -----
    const S = ac.S;
    const b = ac.b;
    const c = ac.c;
    const hRef = this.agl - (r20 * ac.refX + r21 * ac.refY + r22 * ac.refZ);
    const hb = hRef > 0 ? hRef / b : 0;
    const kL = lookup(ac.geCL, hb);
    const kDi = lookup(ac.geCDi, hb);
    const flap = this.flapDeg;
    const dCLf = lookup(ac.flapCL, flap);
    let clBase;
    if (cfg.stallHysteresis && this.stallFlag === 1 && alpha > ac.hystReset && alpha < ac.hystSet) {
      clBase = lookup(ac.clStalledTable, alpha);
    } else {
      clBase = lookup(ac.clTable, alpha);
    }
    const clWing = clBase + dCLf;
    const c2v = c / (2 * Vs);
    const b2v = b / (2 * Vs);
    const de = this.de;
    // rigging offsets cancel the propeller effects in cruise, like the fixed trim tabs of a real aircraft
    const da = this.da + ac.rigAileron * fxEffects;
    const dr = this.dr + ac.rigRudder * fxEffects;
    const CL = kL * clWing + d.CL_de * de + c2v * (d.CL_q * q + d.CL_alphaDot * alphaDot);
    const absDe = de < 0 ? -de : de;
    const absBeta = beta < 0 ? -beta : beta;
    const CD =
      ac.CD0 + kDi * ac.K * clWing * clWing + lookup(ac.flapCD, flap) + lookup(ac.dCdAlphaTable, alpha) + d.CD_de * absDe + d.CD_beta * absBeta;
    const betaC = clamp(beta, -0.349, 0.349);
    const CY = d.CY_beta * betaC + d.CY_dr * dr + b2v * (d.CY_p * p + d.CY_r * r);
    let Cl = d.Cl_beta * betaC + b2v * (d.Cl_p * p + (d.Cl_r0 + d.Cl_r_alpha * clamp(alpha, 0, 0.3)) * r) + d.Cl_da * da + d.Cl_dr * dr;
    if (cfg.asymmetricStall) {
      // Two half wings at their local angles of attack. Only the non-linear residual is added,
      // so below the stall the result is exactly the Cl_p term above.
      const dAlpha = (p * ac.halfWingArm) / Vs;
      const clRight = lookup(ac.clTable, alpha + dAlpha);
      const clLeft = lookup(ac.clTable, alpha - dAlpha);
      Cl -= (ac.halfWingArm / b) * 0.5 * (clRight - clLeft - ac.clSlope * 2 * dAlpha);
    }
    const Cm = d.Cm_0 + d.Cm_alpha * clamp(alpha, -0.5, 0.7) + c2v * (d.Cm_q * q + d.Cm_alphaDot * alphaDot) + lookup(ac.flapCm, flap);
    const Cn = d.Cn_beta * betaC + b2v * (d.Cn_p * p + d.Cn_r * r) + d.Cn_da * da;
    this.CL = CL;
    this.CD = CD;

    const lift = qbar * S * CL;
    const drag = qbar * S * CD;
    const side = qbar * S * CY;
    const ca = Math.cos(alpha);
    const sa = Math.sin(alpha);
    const cb = Math.sqrt(1 - sinBeta * sinBeta);
    const ax = -drag * ca * cb - side * ca * sinBeta + lift * sa;
    const ay = -drag * sinBeta + side * cb;
    const az = -drag * sa * cb - side * sa * sinBeta - lift * ca;
    fx += ax;
    fy += ay;
    fz += az;
    mx += qbar * S * b * Cl + ac.refY * az - ac.refZ * ay;
    my += qbar * S * c * Cm + qTail * S * c * d.Cm_de * de + ac.refZ * ax - ac.refX * az;
    mz += qbar * S * b * Cn + qTail * S * b * d.Cn_dr * dr + ac.refX * ay - ac.refY * ax;

    // ----- landing gear and structure contact -----
    const gear = ac.gear;
    const tol = cfg.damageTolerance;
    let wheels = 0;
    let floats = 0;
    let anyContact = false;
    for (let i = 0; i < gear.length; i++) {
      const gp = gear[i];
      const ox = r00 * gp.x + r01 * gp.y + r02 * gp.z;
      const oy = r10 * gp.x + r11 * gp.y + r12 * gp.z;
      const oz = r20 * gp.x + r21 * gp.y + r22 * gp.z;
      this.world.surface(this.pn + ox, this.pe + oy, surf, -(this.pd + oz));
      const pen = surf.height + this.pd + oz;
      if (pen <= 0) {
        if (advance) {
          this.gearContact[i] = 0;
          this.gearZl[i] = 0;
          this.gearZs[i] = 0;
          this.gearLoad[i] = 0;
          this.gearComp[i] = 0;
        }
        continue;
      }
      const sf = this.surfaces[surf.type];
      // velocity of the contact point: v + omega x r (body), then world
      const vbx = u + q * gp.z - r * gp.y;
      const vby = v + r * gp.x - p * gp.z;
      const vbz = w + p * gp.y - q * gp.x;
      const vn = r00 * vbx + r01 * vby + r02 * vbz;
      const ve = r10 * vbx + r11 * vby + r12 * vbz;
      const vd = r20 * vbx + r21 * vby + r22 * vbz;
      const first = this.gearContact[i] === 0;
      let N;
      let fn;
      let fe;
      if (!sf.solid) {
        // ----- water -----
        if (ac.hull) continue; // a boat belongs in the water
        if (!ac.hasFloats) {
          // a wheeled aircraft touching water: ditching
          if (advance && this.crash === CRASH_NONE) this._setCrash(CRASH_WATER, i);
          continue;
        }
        if (!gp.float) {
          // amphibian: wheels simply get wet; the propeller, a wing tip or the tail hitting the water
          // at speed is a crash
          if (advance && this.crash === CRASH_NONE && !gp.wheel) {
            const speed = Math.sqrt(vn * vn + ve * ve);
            if (gp.propStrike) this._setCrash(CRASH_PROP_STRIKE, i);
            else if (speed > 12 || vd > gp.impactMax * tol) this._setCrash(CRASH_STRUCTURE, i);
          }
          continue;
        }
        anyContact = true;
        floats++;
        let hx = r00;
        let hy = r10;
        const hl = Math.sqrt(hx * hx + hy * hy) || 1;
        hx /= hl;
        hy /= hl;
        const vLong = vn * hx + ve * hy;
        const vLat = -vn * hy + ve * hx;
        const depth = pen < gp.floatHeight ? pen : gp.floatHeight;
        const wet = depth / gp.floatHeight;
        if (advance && this.crash === CRASH_NONE && first) {
          const speed = vLong < 0 ? -vLong : vLong;
          if (vd > ac.limits.touchdownVsMax * tol) this._setCrash(CRASH_HARD_LANDING, i);
          else if (speed > ac.waterImpactMax * tol) this._setCrash(CRASH_WATER, i);
        }
        // buoyancy, vertical damping and planing lift (grows with speed, needs very little depth)
        const sLong = vLong > 45 ? 45 : vLong < -45 ? -45 : vLong;
        const qLong = 500 * sLong * sLong; // dynamic pressure of water, 0.5 * 1000 * v^2
        const planeDepth = depth < 0.25 ? depth : 0.25;
        N = gp.buoyancyK * depth + ac.waterDamping * wet * vd + (vLong > 0 ? qLong * gp.width * planeDepth * ac.waterPlaning * gp.planing : 0);
        if (N < 0) N = 0;
        // drag along the float and the much larger resistance to moving sideways (the keel)
        const sLat = vLat > 20 ? 20 : vLat < -20 ? -20 : vLat;
        let fLong = -(sLong < 0 ? -1 : 1) * qLong * gp.width * depth * ac.waterDragLong - 40 * wet * sLong;
        let fLat = -(sLat < 0 ? -1 : 1) * 500 * sLat * sLat * gp.segment * depth * ac.waterDragLat - 250 * wet * sLat;
        // water rudder at the stern, moved by the pedals together with the air rudder
        if (gp.waterRudder) fLat += (this.dr / ac.drMax) * (qLong + 1500) * 0.05 * wet * ac.waterRudderPower * (vLong < 0 ? -1 : 1);
        if (this.cParking > 0.5 && vLong * vLong + vLat * vLat < 9) {
          // "anchor": the parking brake holds the aircraft on the water at low speed
          fLong -= 4000 * wet * vLong;
          fLat -= 4000 * wet * vLat;
        }
        fn = fLong * hx - fLat * hy;
        fe = fLong * hy + fLat * hx;
        if (advance) {
          this.gearContact[i] = 1;
          this.gearLoad[i] = N;
          this.gearComp[i] = pen;
        }
        const wx = r00 * fn + r10 * fe - r20 * N;
        const wy = r01 * fn + r11 * fe - r21 * N;
        const wz = r02 * fn + r12 * fe - r22 * N;
        fx += wx;
        fy += wy;
        fz += wz;
        mx += gp.y * wz - gp.z * wy;
        my += gp.z * wx - gp.x * wz;
        mz += gp.x * wy - gp.y * wx;
        continue;
      }
      anyContact = true;
      if (gp.wheel) {
        wheels++;
        const comp = pen < gp.travel ? pen : gp.travel;
        N = gp.k * comp + gp.c * vd;
        if (pen > gp.travel) N += 10 * gp.k * (pen - gp.travel);
        if (N < 0) N = 0;
        if (advance && this.crash === CRASH_NONE) {
          if (first && vd > ac.limits.touchdownVsMax * tol) this._setCrash(CRASH_HARD_LANDING, i);
          else if (N > ac.limits.gearLoadMax * tol) this._setCrash(CRASH_GEAR_COLLAPSE, i);
        }
        // wheel heading projected on the ground plane
        let hx = r00;
        let hy = r10;
        if (gp.steerable) {
          const steer = (-this.dr / ac.drMax) * ac.steerMax;
          const cs = Math.cos(steer);
          const sn = Math.sin(steer);
          hx = r00 * cs + r01 * sn;
          hy = r10 * cs + r11 * sn;
        }
        const hl = Math.sqrt(hx * hx + hy * hy) || 1;
        hx /= hl;
        hy /= hl;
        const vLong = vn * hx + ve * hy;
        const vLat = -vn * hy + ve * hx;
        const brakeCmd = gp.skid ? 1 : Math.max(this.cParking, gp.brake === 1 ? this.cBrakeL : gp.brake === 2 ? this.cBrakeR : 0);
        const capLong = (sf.rolling + (gp.brake ? brakeCmd * sf.brake * ac.brakeFactor : 0)) * N;
        const capLat = sf.lateral * N;
        // Brush tyre: a bristle deflection per direction, clamped by the available friction.
        let zl = this.gearZl[i];
        let zs = this.gearZs[i];
        const absLong = vLong < 0 ? -vLong : vLong;
        const zlNew = zl + vLong * dt;
        const zsRate = vLat - (absLong * zs) / ac.tireRelax;
        const zsNew = zs + zsRate * dt;
        let fLong = -(ac.tireK * zlNew + ac.tireC * vLong);
        let fLat = -(ac.tireK * zsNew + ac.tireC * zsRate);
        zl = zlNew;
        zs = zsNew;
        if (fLong > capLong) {
          fLong = capLong;
          zl = -capLong / ac.tireK;
        } else if (fLong < -capLong) {
          fLong = -capLong;
          zl = capLong / ac.tireK;
        }
        if (fLat > capLat) {
          fLat = capLat;
          zs = -capLat / ac.tireK;
        } else if (fLat < -capLat) {
          fLat = -capLat;
          zs = capLat / ac.tireK;
        }
        if (advance) {
          this.gearZl[i] = zl;
          this.gearZs[i] = zs;
        }
        fn = fLong * hx - fLat * hy;
        fe = fLong * hy + fLat * hx;
      } else {
        N = gp.k * pen + gp.c * vd;
        if (N < 0) N = 0;
        if (advance && this.crash === CRASH_NONE) {
          if (gp.propStrike) this._setCrash(CRASH_PROP_STRIKE, i);
          else if (gp.fatal || (first && vd > gp.impactMax * tol)) this._setCrash(CRASH_STRUCTURE, i);
        }
        const vh = Math.sqrt(vn * vn + ve * ve);
        const mu = (0.4 * N) / (vh + 0.2);
        fn = -mu * vn;
        fe = -mu * ve;
      }
      if (advance) {
        this.gearContact[i] = 1;
        this.gearLoad[i] = N;
        this.gearComp[i] = pen;
      }
      // world force (north, east, down = -N) to body axes
      const bx = r00 * fn + r10 * fe - r20 * N;
      const by = r01 * fn + r11 * fe - r21 * N;
      const bz = r02 * fn + r12 * fe - r22 * N;
      fx += bx;
      fy += by;
      fz += bz;
      mx += gp.y * bz - gp.z * by;
      my += gp.z * bx - gp.x * bz;
      mz += gp.x * by - gp.y * bx;
    }
    this.onGround = anyContact;
    this.wheelsOnGround = wheels;
    // a boat lying at the surface counts as afloat (missions on the water)
    this.floatsInWater = ac.hull ? (this.hullAfloat ? 8 : 0) : floats;

    this.fx = fx;
    this.fy = fy;
    this.fz = fz;
    this.mx = mx;
    this.my = my;
    this.mz = mz;
    this.nz = -fz / ((ac.mass + this.payload) * G0);
    this.g = G0 * this.gravity;
  }

  // Forces and moments of a diving boat (body axes), written to `out`.
  //
  // Buoyancy: the boat floats with most of its hull under water and is neutral once it is fully
  // under, so it keeps the depth it is left at. Thrust of the screw along the hull. Water drag: small
  // along the hull, large across it - the boat goes where its nose points. Fins steer in pitch and
  // yaw (better with speed), the boat rights itself in roll and, slowly, in pitch. The sea bed is
  // solid. Out of the water nothing holds it up.
  // Not modelled: currents, waves pushing the hull, pressure limits, ballast tanks.
  _hullForces(out, surf, altitude, advance) {
    const ac = this.ac;
    const hull = ac.hull;
    const WATER = 1025;
    const weight = (ac.mass + this.payload) * this.g;
    const sea = surf.solid ? -1e9 : surf.height;
    const depth = sea - altitude; // of the centre of the hull, positive under water
    const sub = clamp((depth + hull.radius) / (2 * hull.radius), 0, 1); // share of the hull under water
    this.hullAfloat = sub > 0.3 && depth < hull.radius * 1.5;
    // buoyancy acts straight up (world), expressed in body axes
    // (breaking the surface it is pushed up to its float line; fully under it is neutral)
    const lift = sub >= 1 ? weight : weight * hull.reserve * sub;
    let fx = -lift * this.r20;
    let fy = -lift * this.r21;
    let fz = -lift * this.r22;
    const { u, v, w, p, q, r } = this;
    // the screw
    const thrust = sub > 0.3 ? hull.thrustMax * this.throttleAct : 0;
    fx += thrust;
    // water drag per axis
    const k = 0.5 * WATER * sub;
    fx -= k * hull.dragArea[0] * u * Math.abs(u);
    fy -= k * hull.dragArea[1] * v * Math.abs(v);
    fz -= k * hull.dragArea[2] * w * Math.abs(w);
    // slow motion dies out too (the square law alone would let the boat bob for ever)
    fx -= 250 * sub * u;
    fy -= 2500 * sub * v;
    fz -= 2500 * sub * w;
    // fins and righting moments
    const flow = Math.min(1, Math.abs(u) / 6);
    const bank = Math.atan2(this.r21, this.r22);
    const pitch = -Math.asin(clamp(this.r20, -1, 1));
    const steer = hull.steer * sub * (0.35 + 0.65 * flow);
    let mx = (-hull.rollStiffness * bank - hull.damping[0] * p) * sub;
    const my = hull.steerPitch * sub * (0.35 + 0.65 * flow) * this.cPitch - (hull.pitchStiffness * pitch + hull.damping[1] * q) * sub;
    const mz = steer * clamp(this.cYaw + 0.7 * this.cRoll, -1, 1) - hull.damping[2] * r * sub;
    // a turning boat leans into the turn a little
    mx += steer * 0.15 * clamp(this.cYaw + 0.7 * this.cRoll, -1, 1);
    // the sea bed
    const bed = this.world.seabed ? this.world.seabed(this.pn, this.pe) : -60;
    const pen = bed - (altitude - hull.radius);
    if (pen > 0) {
      const vd = this.r20 * u + this.r21 * v + this.r22 * w; // sinking speed
      if (advance && this.crash === CRASH_NONE && Math.hypot(u, v, w) > 4.5) this._setCrash(CRASH_STRUCTURE, 0);
      const push = 60000 * pen + 9000 * (vd > 0 ? vd : 0);
      fx -= push * this.r20;
      fy -= push * this.r21;
      fz -= push * this.r22;
      fx -= 2500 * u * (pen > 0.05 ? 1 : 0);
    }
    out.fx = fx;
    out.fy = fy;
    out.fz = fz;
    out.mx = mx;
    out.my = my;
    out.mz = mz;
    out.thrust = thrust;
  }

  // Forces and moments of a helicopter (body axes), written to `out`.
  //
  // Main rotor: the thrust follows the collective lever; it falls when the air flows down through
  // the disc (climb) and rises when it flows up (descent), grows a little with forward speed
  // (translational lift) and near the ground (ground effect). The cyclic stick tilts the disc, and
  // with it the thrust; the disc also tilts back with forward speed (flap-back) and lags behind the
  // body when it rotates, which damps pitch and roll. Tail rotor: balances the torque of the main
  // rotor in the hover, the pedals change it. Fuselage: drag along each axis, a fin and a stabiliser.
  // With a dead engine (powerLimit below 1) the rotor is turned by the air that flows up through it
  // in a descent (autorotation): it carries the weight at a sink of about 1.3 induced velocities,
  // and the energy stored in the turning blades pays for a few seconds of more - the flare before
  // the ground. Not modelled: blade stall, vortex ring state, rotor speed droop.
  _rotorForces(out, ua, va, wa, rho) {
    const ac = this.ac;
    const rot = ac.rotor;
    const cfg = this.config;
    // the thrust is sized by the normal weight, so that weak gravity leaves thrust to spare
    const weight = (ac.mass + this.payload) * G0;
    const sigma = rho / RHO0;
    // a rocket engine (`vacuum`) does not need the air: its reference values are those of sea level
    const vHover = Math.sqrt(weight / (2 * (rot.vacuum ? RHO0 : rho) * rot.area)); // induced velocity in the hover
    const vPlane2 = ua * ua + va * va;
    // collective -> thrust
    let thrust =
      weight *
      (rot.collectiveMin + (rot.collectiveMax - rot.collectiveMin) * this.throttleAct) *
      rot.thrustFactor *
      Math.pow(sigma, rot.densityExponent);
    const climb = -wa; // air flowing down through the disc
    thrust *= clamp(1 - (rot.inflowDamping * climb) / vHover, 0.2, 2.2);
    thrust *= 1 + (rot.translationalLift * vPlane2) / (vPlane2 + 144);
    const hubAgl = this.agl + rot.hubHeight;
    const near = 1 - hubAgl / (2 * rot.radius);
    if (near > 0) thrust *= 1 + rot.groundEffect * near * near;
    this.rotorDraw = 0;
    this.rotorAuto = 0;
    if (this.powerLimit < 1 && !rot.vacuum) {
      const auto = clamp(Math.max(0, wa) / ((rot.autoSink ?? 1.3) * vHover), 0, 1.05);
      const free = this.powerLimit + (1 - this.powerLimit) * auto; // share of the weight the rotor carries for nothing
      const asked = thrust / weight;
      const given = this.rotorReserve > 0 ? asked : Math.min(asked, free);
      this.rotorDraw = Math.max(0, given - free);
      this.rotorAuto = auto;
      thrust = weight * given;
    }
    // disc tilt: stick (with trim), flap-back with speed, lag behind the rotating body
    const lon = clamp(this.cPitch + this.cTrim * ac.trimAuthority, -1, 1);
    const a1 = rot.maxTilt * lon + rot.flapback * ua - rot.rateTilt * this.q; // positive: tilted back
    const b1 = rot.maxTilt * this.cRoll - rot.flapback * va - rot.rateTilt * this.p; // positive: tilted right
    let fx = -thrust * Math.sin(a1);
    let fy = thrust * Math.sin(b1);
    let fz = -thrust * Math.cos(a1) * Math.cos(b1);
    // the hub is above the centre of gravity: r = (0, 0, -hubHeight)
    const h = rot.hubHeight;
    const mx = h * fy + rot.hubStiffness * b1 - rot.rollDamping * this.p;
    let my = -h * fx + rot.hubStiffness * a1 - rot.pitchDamping * this.q;
    // manoeuvring thrusters of a rocket craft: they push sideways the way the craft leans, so that it
    // can still be flown where gravity (and with it the hover thrust) is weak
    if (rot.sideThrust) {
      const fn = -this.r02 * rot.sideThrust * weight;
      const fe = -this.r12 * rot.sideThrust * weight;
      fx += this.r00 * fn + this.r10 * fe;
      fy += this.r01 * fn + this.r11 * fe;
      fz += this.r02 * fn + this.r12 * fe;
    }
    // torque of the main rotor and the tail rotor that balances it in the hover
    const torqueHover = (weight * vHover * 1.3) / rot.omega;
    const share = thrust / weight;
    // (a rocket engine has no rotor and twists nothing)
    const torque = rot.vacuum ? torqueHover : torqueHover * share * Math.sqrt(share > 0 ? share : 0);
    let mz = (torque - torqueHover) * cfg.propEffects + torqueHover * rot.pedalRange * this.cYaw - rot.yawDamping * this.r;
    if (!rot.vacuum) fy += (torqueHover / rot.tailArm) * cfg.propEffects * 0.5; // the tail rotor also pushes sideways
    // fuselage: drag, the rotor disc as a parachute in a descent, fin and stabiliser at speed
    const k = 0.5 * rho;
    fx -= k * rot.dragArea[0] * ua * Math.abs(ua);
    fy -= k * rot.dragArea[1] * va * Math.abs(va);
    fz -= k * (rot.dragArea[2] + (wa > 0 ? rot.discDrag * rot.area : 0)) * wa * Math.abs(wa);
    const forward = ua > 0 ? ua : 0;
    mz += rot.finFactor * rho * forward * va;
    my -= rot.stabiliser * rho * forward * wa;
    out.fx = fx;
    out.fy = fy;
    out.fz = fz;
    out.mx = mx;
    out.my = my;
    out.mz = mz;
    out.thrust = thrust;
  }

  _setCrash(code, point) {
    this.crash = code;
    this.crashPoint = point;
  }

  // Body-axis accelerations for the forces of the last evaluate() call.
  // Written to this.uDot ... this.rDot; used by step() and by the trim solver.
  accelerations() {
    const ac = this.ac;
    const { u, v, w, p, q, r } = this;
    const m = ac.mass + this.payload;
    const g = this.g;
    this.uDot = this.fx / m + g * this.r20 - (q * w - r * v);
    this.vDot = this.fy / m + g * this.r21 - (r * u - p * w);
    this.wDot = this.fz / m + g * this.r22 - (p * v - q * u);
    const hx = ac.Ixx * p - ac.Ixz * r;
    const hy = ac.Iyy * q;
    const hz = ac.Izz * r - ac.Ixz * p;
    const lx = this.mx - (q * hz - r * hy);
    const ly = this.my - (r * hx - p * hz);
    const lz = this.mz - (p * hy - q * hx);
    const gamma = ac.Ixx * ac.Izz - ac.Ixz * ac.Ixz;
    this.pDot = (ac.Izz * lx + ac.Ixz * lz) / gamma;
    this.qDot = ly / ac.Iyy;
    this.rDot = (ac.Ixz * lx + ac.Ixx * lz) / gamma;
  }

  // Advances the simulation by one fixed step. Semi-implicit Euler: velocities first, then positions
  // with the new velocities. The game always uses the default DT; another value is only for tests
  // that check the convergence of the integrator.
  step(dt = DT) {
    if (this.crash !== CRASH_NONE) return;
    this._moveSurfaces(dt);
    this._updateTurbulence(dt);
    this.evaluate(true, dt);
    if (this.crash !== CRASH_NONE) return;
    if (this.powerLimit < 1 && this.ac.rotor) {
      // a flare empties the rotor in about five seconds; a steady descent spins it up again in six
      const gain = this.rotorDraw > 0 ? -this.rotorDraw / 5 : this.rotorAuto > 0.5 ? 1 / 6 : 0;
      this.rotorReserve = clamp(this.rotorReserve + gain * dt, 0, 1);
    } else this.rotorReserve = 1;
    this.accelerations();
    // Linear velocity is integrated in world axes and turned back into body axes with the new
    // attitude. Integrating it in the rotating body frame would feed energy in through the
    // omega x v term whenever the aircraft tumbles.
    const m = this.ac.mass + this.payload;
    const g = this.g;
    const abx = this.fx / m + g * this.r20;
    const aby = this.fy / m + g * this.r21;
    const abz = this.fz / m + g * this.r22;
    const vn = this.r00 * this.u + this.r01 * this.v + this.r02 * this.w + (this.r00 * abx + this.r01 * aby + this.r02 * abz) * dt;
    const ve = this.r10 * this.u + this.r11 * this.v + this.r12 * this.w + (this.r10 * abx + this.r11 * aby + this.r12 * abz) * dt;
    const vd = this.r20 * this.u + this.r21 * this.v + this.r22 * this.w + (this.r20 * abx + this.r21 * aby + this.r22 * abz) * dt;
    this.p += this.pDot * dt;
    this.q += this.qDot * dt;
    this.r += this.rDot * dt;
    this.omegaProp += this.omegaDot * dt;
    if (this.omegaProp < 0) this.omegaProp = 0;

    const { p, q, r } = this;
    this.pn += vn * dt;
    this.pe += ve * dt;
    this.pd += vd * dt;
    const { q0, q1, q2, q3 } = this;
    const h = 0.5 * dt;
    let n0 = q0 - h * (q1 * p + q2 * q + q3 * r);
    let n1 = q1 + h * (q0 * p + q2 * r - q3 * q);
    let n2 = q2 + h * (q0 * q + q3 * p - q1 * r);
    let n3 = q3 + h * (q0 * r + q1 * q - q2 * p);
    const inv = 1 / Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2 + n3 * n3);
    n0 *= inv;
    n1 *= inv;
    n2 *= inv;
    n3 *= inv;
    this.q0 = n0;
    this.q1 = n1;
    this.q2 = n2;
    this.q3 = n3;
    this._updateRotation();
    this.u = this.r00 * vn + this.r10 * ve + this.r20 * vd;
    this.v = this.r01 * vn + this.r11 * ve + this.r21 * vd;
    this.w = this.r02 * vn + this.r12 * ve + this.r22 * vd;

    const limits = this.ac.limits;
    const tol = this.config.damageTolerance;
    if (!this.onGround && (this.nz > limits.gPositive * limits.gUltimateFactor * tol || this.nz < limits.gNegative * limits.gUltimateFactor * tol)) {
      this._setCrash(CRASH_OVERSTRESS, -1);
    }
    this.t += dt;
    this.steps++;
  }

  // Runs whole fixed steps for `seconds` of simulated time.
  advance(seconds) {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) this.step();
  }

  // ---------- state output ----------

  // Returns a snapshot for instruments, cameras, bots and agents. The same object is reused on every
  // call (no allocation); copy it if you need to keep it.
  getState() {
    let s = this._state;
    if (!s) {
      s = this._state = {
        position: { north: 0, east: 0, altitude: 0 },
        quaternion: [1, 0, 0, 0],
        velocityBody: [0, 0, 0],
        velocityWorld: [0, 0, 0],
        angularVelocity: [0, 0, 0],
        gearLoad: new Float64Array(this.gearLoad.length),
        gearCompression: new Float64Array(this.gearLoad.length),
        controls: { elevator: 0, aileron: 0, rudder: 0, flapsDeg: 0, throttle: 0, trim: 0 },
      };
    }
    const { u, v, w } = this;
    s.time = this.t;
    s.position.north = this.pn;
    s.position.east = this.pe;
    s.position.altitude = -this.pd;
    s.quaternion[0] = this.q0;
    s.quaternion[1] = this.q1;
    s.quaternion[2] = this.q2;
    s.quaternion[3] = this.q3;
    s.roll = Math.atan2(this.r21, this.r22);
    s.pitch = -Math.asin(clamp(this.r20, -1, 1));
    s.heading = Math.atan2(this.r10, this.r00);
    s.velocityBody[0] = u;
    s.velocityBody[1] = v;
    s.velocityBody[2] = w;
    const vn = this.r00 * u + this.r01 * v + this.r02 * w;
    const ve = this.r10 * u + this.r11 * v + this.r12 * w;
    const vd = this.r20 * u + this.r21 * v + this.r22 * w;
    s.velocityWorld[0] = vn;
    s.velocityWorld[1] = ve;
    s.velocityWorld[2] = vd;
    s.angularVelocity[0] = this.p;
    s.angularVelocity[1] = this.q;
    s.angularVelocity[2] = this.r;
    s.tas = this.vAir;
    s.ias = this.vAir * Math.sqrt(this.rho / RHO0); // calibrated airspeed (no instrument error is modelled)
    s.groundSpeed = Math.sqrt(vn * vn + ve * ve);
    s.verticalSpeed = -vd;
    s.agl = this.agl;
    s.alpha = this.alpha;
    s.beta = this.beta;
    s.loadFactor = this.nz;
    s.rpm = (this.omegaProp * 60) / TWO_PI;
    s.thrust = this.thrust;
    s.CL = this.CL;
    s.CD = this.CD;
    s.stallWarning = this.alpha > this.ac.stallWarningAlpha && this.vAir > 10 && !this.onGround;
    s.stalled = this.alpha > this.ac.hystSet * 0.78 && this.vAir > 5;
    s.overspeed = s.ias > this.ac.limits.vne;
    s.onGround = this.onGround;
    s.wheelsOnGround = this.wheelsOnGround;
    s.floatsInWater = this.floatsInWater;
    s.onWater = this.floatsInWater > 0;
    s.gearLoad.set(this.gearLoad);
    s.gearCompression.set(this.gearComp);
    s.controls.elevator = this.de;
    s.controls.aileron = this.da;
    s.controls.rudder = this.dr;
    s.controls.flapsDeg = this.flapDeg;
    s.controls.throttle = this.throttleAct;
    s.controls.trim = this.cTrim;
    s.crashed = this.crash !== CRASH_NONE;
    s.crashReason = CRASH_NAMES[this.crash];
    return s;
  }

  // ---------- serialisation: the complete simulation state as one plain object ----------

  serialize() {
    const out = {};
    for (const key of SERIAL_FIELDS) out[key] = this[key];
    out.rng = this.rng.state;
    out.gearZl = Array.from(this.gearZl);
    out.gearZs = Array.from(this.gearZs);
    out.gearContact = Array.from(this.gearContact);
    out.gearLoad = Array.from(this.gearLoad);
    out.gearComp = Array.from(this.gearComp);
    return out;
  }

  restore(data) {
    for (const key of SERIAL_FIELDS) this[key] = data[key];
    if (!(this.payload >= 0)) this.payload = 0; // states saved before cargo existed
    if (!(this.powerLimit >= 0)) this.powerLimit = 1; // and before an engine could be shot dead
    if (!(this.rotorReserve >= 0)) this.rotorReserve = 1;
    if (!(this.gravity > 0)) {
      this.gravity = 1; // states saved before gravity could vary
      this.g = G0;
    }
    this.rng.state = data.rng >>> 0;
    this.gearZl.set(data.gearZl);
    this.gearZs.set(data.gearZs);
    this.gearContact.set(data.gearContact);
    this.gearLoad.set(data.gearLoad);
    this.gearComp.set(data.gearComp);
    this._updateRotation();
  }
}

const SERIAL_FIELDS = [
  'payload',
  'powerLimit',
  'rotorReserve',
  't',
  'steps',
  'pn',
  'pe',
  'pd',
  'u',
  'v',
  'w',
  'q0',
  'q1',
  'q2',
  'q3',
  'p',
  'q',
  'r',
  'omegaProp',
  'de',
  'da',
  'dr',
  'flapDeg',
  'throttleAct',
  'cPitch',
  'cRoll',
  'cYaw',
  'cThrottle',
  'cFlap',
  'cBrakeL',
  'cBrakeR',
  'cParking',
  'cTrim',
  'alphaPrev',
  'alphaDot',
  'stallFlag',
  'windN',
  'windE',
  'windD',
  'gustW20',
  'tu',
  'tv1',
  'tv2',
  'tw1',
  'tw2',
  'gustU',
  'gustV',
  'gustW',
  'agl',
  'vAir',
  'crash',
  'crashPoint',
  // outputs of the last step that the assists and the instruments read between steps
  'alpha',
  'beta',
  'qbar',
  'rho',
  'groundHeight',
  'gravity',
  'g',
  'CL',
  'CD',
  'thrust',
  'engineTorque',
  'propTorque',
  'nz',
  'onGround',
  'wheelsOnGround',
  'floatsInWater',
];
