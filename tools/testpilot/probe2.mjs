// Developer probe for the take-off and landing manoeuvres. Not a test.
import { createSim } from './load.mjs';
import { takeoff, landing } from './maneuvers.mjs';
import { KT } from '../../packages/flight-core/src/index.js';

const sim = createSim();
const verbose = process.argv.includes('-v');
const t = takeoff(sim, {
  log: verbose
    ? (s) =>
        console.log(
          s.time.toFixed(1),
          'cas',
          (s.ias / KT).toFixed(1),
          'pitch',
          (s.pitch * 57.3).toFixed(1),
          'alt',
          s.position.altitude.toFixed(2),
          'east',
          s.position.east.toFixed(0),
          'north',
          s.position.north.toFixed(2),
          'hdg',
          (s.heading * 57.3).toFixed(1),
          'roll',
          (s.roll * 57.3).toFixed(1),
          'rpm',
          s.rpm.toFixed(0),
          'wheels',
          s.wheelsOnGround,
          'nose',
          s.gearLoad[0].toFixed(0),
        )
    : null,
});
console.log('takeoff:', 'staticRpm', t.staticRpm.toFixed(0), 'roll m', t.groundRoll.toFixed(0), 'liftoff KCAS', (t.liftoffCas / KT).toFixed(1), 'to 50ft m', t.distanceTo50ft.toFixed(0), 'cas@50', (t.casAt50ft / KT).toFixed(1), 'maxCross', t.maxCross.toFixed(2), t.crashed ? t.crashReason : '');
const l = landing(sim);
console.log('landing:', 'trim', l.trimConverged, 'touch KCAS', (l.touchdownCas / KT).toFixed(1), 'sink', l.touchdownSink.toFixed(2), 'roll m', l.groundRoll.toFixed(0), 'from 50ft m', l.distanceFrom50ft.toFixed(0), 'maxCross', l.maxCross.toFixed(2), l.crashed ? l.crashReason : '');
