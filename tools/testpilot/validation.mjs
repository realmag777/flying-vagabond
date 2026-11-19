// Validation of the flight model against the Cessna 172S pilot's operating handbook (POH).
// Every row is measured on the running simulation (realistic preset) and compared with its target.
//
//   node tools/testpilot/validation.mjs          prints the table (markdown)
//   import { runValidation } from ...            used by the automated test
//
// Speeds: the simulation has no instrument error, so its "IAS" is calibrated airspeed (CAS).
// POH speeds given as indicated (KIAS) are converted with the POH airspeed calibration.

import { createSim } from './load.mjs';
import { Autopilot } from './autopilot.mjs';
import { takeoff, landing, lineUp } from './maneuvers.mjs';
import { trimSim, DT, KT, FT, FPM } from '../../packages/flight-core/src/index.js';

const DEG = Math.PI / 180;

// Decelerate at about 1 kt/s with the throttle closed until the aircraft stalls; returns the
// lowest calibrated airspeed reached (m/s).
// entryCas: the speed the slow-down starts from (default: suits a light aircraft).
export function measureStall(sim, flaps, entryCas) {
  const entry = entryCas ?? (flaps ? 62 : 68) * KT;
  sim.reset();
  trimSim(sim, { altitude: 1500, cas: entry, throttle: 0, flaps });
  const ap = new Autopilot(sim);
  ap.pitchInt = sim.cPitch;
  ap.speedInt = sim.getState().pitch;
  let casRef = entry;
  let minCas = entry;
  let saturated = 0;
  let peakPitch = -1;
  for (let i = 0; i < (entryCas ? 240 : 70) / DT; i++) {
    const s = sim.getState();
    if (s.crashed) break;
    casRef -= 1 * KT * DT;
    ap.holdSpeedWithPitch(s, casRef, -0.3, 0.6);
    ap.holdBank(s, 0);
    ap.out.throttle = 0;
    ap.apply({ flaps });
    if (s.ias < minCas) minCas = s.ias;
    if (s.pitch > peakPitch) peakPitch = s.pitch;
    saturated = ap.out.pitch > 0.98 ? saturated + DT : 0;
    const noseDropped = s.pitch < peakPitch - 8 * DEG;
    if (saturated > 1.5 || noseDropped || Math.abs(s.roll) > 30 * DEG) break;
    sim.step();
  }
  return minCas;
}

// Lowest speed at which full aft stick lifts the nose wheel during a full-power take-off run.
export function measureNoseWheelLift(sim) {
  const line = lineUp(sim);
  const ap = new Autopilot(sim);
  sim.setControls({ flaps: 0, throttle: 1, parkingBrake: 0 });
  let lifted = 0;
  for (let i = 0; i < 60 / DT; i++) {
    const s = sim.getState();
    if (s.crashed) return NaN;
    ap.steerOnGround(s, line.north, line.east, line.course);
    ap.out.pitch = 1;
    ap.out.throttle = 1;
    ap.apply();
    // the nose wheel must stay off the ground, a bounce of the strut does not count
    lifted = s.gearLoad[0] <= 0 ? lifted + DT : 0;
    if (lifted > 0.5) return s.ias;
    sim.step();
  }
  return NaN;
}

// Best rate of climb at full throttle near sea level: scans calibrated airspeed with the trim solver.
export function measureClimb(sim, altitude = 150) {
  let best = { roc: -Infinity, cas: 0 };
  const table = [];
  for (let kt = 56; kt <= 100; kt += 1) {
    const t = trimSim(sim, { altitude, cas: kt * KT, throttle: 1 });
    if (!t.converged) continue;
    const roc = t.tas * Math.sin(t.gamma);
    table.push([kt, roc]);
    if (roc > best.roc) best = { roc, cas: kt * KT, rpm: t.rpm };
  }
  return { best, rocAt: (kt) => table.find((r) => r[0] === kt)?.[1] ?? NaN };
}

export function measureGlide(sim, casKt) {
  const t = trimSim(sim, { altitude: 1500, cas: casKt * KT, throttle: 0 });
  return t.converged ? 1 / Math.tan(-t.gamma) : NaN;
}

// True airspeed (m/s) in level flight at the given fraction of rated power.
export function measureCruise(sim, altitude, powerFraction, hiLimit = 80) {
  let lo = 40;
  let hi = hiLimit;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const t = trimSim(sim, { altitude, tas: mid });
    if (!t.converged || t.enginePower / sim.ac.powerMax > powerFraction) hi = mid;
    else lo = mid;
  }
  return lo;
}

// Roll response to a full aileron step from wings level at the given calibrated airspeed.
export function measureRoll(sim, casKt) {
  sim.reset();
  trimSim(sim, { altitude: 1000, cas: casKt * KT });
  const pitchCmd = sim.cPitch;
  sim.setControls({ roll: 1, pitch: pitchCmd });
  let peak = 0;
  const trace = [];
  for (let i = 0; i < 2.5 / DT; i++) {
    sim.step();
    const p = sim.getState().angularVelocity[0];
    trace.push(p);
    if (p > peak) peak = p;
  }
  // time from the start of the step to 63% of the peak roll rate
  let tau = NaN;
  for (let i = 0; i < trace.length; i++) {
    if (trace[i] >= 0.632 * peak) {
      tau = (i + 1) * DT;
      break;
    }
  }
  return { peakRate: peak, tau };
}

// Roll-mode time constant -1/Lp: the roll acceleration caused by a small roll rate in trimmed flight.
export function measureRollMode(sim, casKt) {
  sim.reset();
  trimSim(sim, { altitude: 1000, cas: casKt * KT });
  sim.evaluate(false);
  sim.accelerations();
  const base = sim.pDot;
  sim.p = 0.05;
  sim.evaluate(false);
  sim.accelerations();
  const lp = (sim.pDot - base) / 0.05;
  sim.p = 0;
  return -1 / lp;
}

// Time to roll from a 30 degree bank to a 30 degree bank the other way with full aileron (FAR 23.157).
export function measureBankReversal(sim, casKt, flaps) {
  sim.reset();
  trimSim(sim, { altitude: 1000, cas: casKt * KT, flaps });
  const ap = new Autopilot(sim);
  ap.pitchInt = sim.cPitch;
  const pitchRef = sim.getState().pitch;
  for (let i = 0; i < 6 / DT; i++) {
    const s = sim.getState();
    ap.holdPitch(s, pitchRef);
    ap.holdBank(s, -30 * DEG);
    ap.apply({ flaps });
    sim.step();
  }
  let t = 0;
  for (let i = 0; i < 10 / DT; i++) {
    const s = sim.getState();
    if (s.roll >= 30 * DEG) return t;
    ap.holdPitch(s, pitchRef);
    ap.out.roll = 1;
    ap.out.yaw = 0.3;
    ap.apply({ flaps });
    sim.step();
    t += DT;
  }
  return NaN;
}

// Runs every check. Returns rows: { name, target, value, unit, tolerance (fraction) or range, deviation, pass, note }.
export function runValidation() {
  const sim = createSim();
  const rows = [];
  const add = (name, unit, target, value, tolerance, note = '') => {
    const deviation = (value - target) / target;
    rows.push({ name, unit, target, value, tolerance, deviation, pass: Math.abs(deviation) <= tolerance, note });
  };
  const addRange = (name, unit, lo, hi, value, note = '') => {
    rows.push({ name, unit, target: `${lo}–${hi}`, value, tolerance: null, deviation: null, pass: value >= lo && value <= hi, note });
  };

  add('Сваливание, чистое крыло, малый газ', 'узлы CAS', 53, measureStall(sim, 0) / KT, 0.1, 'POH: 48 KIAS = 53 KCAS');
  add('Сваливание, закрылки 30°, малый газ', 'узлы CAS', 48, measureStall(sim, 3) / KT, 0.1, 'POH: 40 KIAS = 48 KCAS');

  const noseLift = measureNoseWheelLift(sim) / KT;
  rows.push({
    name: 'Подъём носового колеса возможен не позже',
    unit: 'узлы CAS',
    target: '≤ 59',
    value: noseLift,
    tolerance: null,
    deviation: null,
    pass: noseLift <= 59,
    note: 'POH: подъём носа на 55 KIAS (59 KCAS); измерена скорость, на которой полностью взятая ручка поднимает нос',
  });

  const to = takeoff(sim);
  addRange('Статические обороты на полном газе', 'об/мин', 2300, 2400, to.staticRpm, 'POH, раздел 2');
  add('Разбег (закрылки 10°, короткая полоса)', 'м', 293, to.groundRoll, 0.15, `отрыв на ${(to.liftoffCas / KT).toFixed(1)} узлах CAS`);
  add('Взлётная дистанция до 50 футов', 'м', 497, to.distanceTo50ft, 0.15, `на 50 футах ${(to.casAt50ft / KT).toFixed(1)} узла CAS`);

  const climb = measureClimb(sim);
  add('Скороподъёмность у земли на 74 KIAS', 'фут/мин', 730, climb.rocAt(74) / FPM, 0.1, 'POH: 730 фут/мин');
  add('Скорость наилучшей скороподъёмности (Vy)', 'узлы CAS', 74, climb.best.cas / KT, 0.15, `максимум ${(climb.best.roc / FPM).toFixed(0)} фут/мин`);

  add('Качество на планировании, 68 KIAS', 'L/D', 9.1, measureGlide(sim, 68), 0.1, 'POH: 1.5 морской мили на 1000 футов, винт авторотирует');

  add('Крейсер 75% мощности, 4000 футов', 'узлы TAS', 119, measureCruise(sim, 4000 * FT, 0.75) / KT, 0.1);
  add('Крейсер 75% мощности, 8000 футов', 'узлы TAS', 124, measureCruise(sim, 8000 * FT, 0.75) / KT, 0.1);
  add('Максимальная скорость у земли', 'узлы TAS', 126, measureCruise(sim, 30, 2) / KT, 0.1, 'полный газ');

  const ld = landing(sim);
  add(
    'Пробег (закрылки 30°, максимальное торможение)',
    'м',
    175,
    ld.groundRoll,
    0.15,
    `касание на ${(ld.touchdownCas / KT).toFixed(1)} узлах CAS, снижение ${ld.touchdownSink.toFixed(2)} м/с`,
  );
  add('Посадочная дистанция с 50 футов', 'м', 407, ld.distanceFrom50ft, 0.15);

  const roll100 = measureRoll(sim, 100);
  addRange(
    'Скорость крена, полный элерон, 100 узлов',
    '°/с',
    40,
    70,
    roll100.peakRate / DEG,
    'прямого измерения нет; оценка по источникам 40–60 °/с',
  );
  add('Постоянная времени крена, 105 узлов', 'с', 0.13, measureRollMode(sim, 105), 0.3, 'NASA TM-80163, лётные испытания; у нас измерена как −1/Lp');
  add('Постоянная времени крена, 61 узел', 'с', 0.24, measureRollMode(sim, 61), 0.3, 'NASA TM-80163');
  const reversal = measureBankReversal(sim, 65, 3);
  rows.push({
    name: 'Перекладка крена 30° → 30°, посадочная конфигурация',
    unit: 'с',
    target: '≤ 4',
    value: reversal,
    tolerance: null,
    deviation: null,
    pass: reversal <= 4,
    note: 'норматив FAR 23.157',
  });
  return rows;
}

export function formatMarkdown(rows) {
  const fmt = (v) => (typeof v === 'number' ? (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)) : String(v));
  const lines = ['| Проверка | Единицы | Цель | Получилось | Отклонение | Допуск | Итог |', '|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    const dev = r.deviation === null ? '—' : `${r.deviation >= 0 ? '+' : ''}${(r.deviation * 100).toFixed(1)}%`;
    const tol = r.tolerance === null ? 'диапазон' : `±${(r.tolerance * 100).toFixed(0)}%`;
    lines.push(`| ${r.name} | ${r.unit} | ${fmt(r.target)} | ${fmt(r.value)} | ${dev} | ${tol} | ${r.pass ? 'да' : 'НЕТ'} |`);
  }
  return lines.join('\n');
}

if (process.argv[1] && process.argv[1].endsWith('validation.mjs')) {
  const rows = runValidation();
  console.log(formatMarkdown(rows));
  for (const r of rows) if (r.note) console.log(`- ${r.name}: ${r.note}`);
}
