# Comparison of the model with the flight manual

Date: 16 November 2026. Aircraft Trainer, "bare" core without assists (realism 100) in calm air, mass 1157 kg (2550 lb), sea level, standard atmosphere, calm. The reference is the Cessna 172S, flight manual (POH).

Each row is an automated test: `npm test` checks the tolerance, `npm run validate` prints this table again. The values were measured on a running simulation, not calculated separately.

| Check | Units | Target | Result | Deviation | Tolerance | Pass |
|---|---|---|---|---|---|---|
| Stall, clean wing, idle power | knots CAS | 53.0 | 51.5 | −2.9% | ±10% | yes |
| Stall, flaps 30°, idle power | knots CAS | 48.0 | 46.9 | −2.3% | ±10% | yes |
| Nose wheel lift possible no later than | knots CAS | ≤ 59 | 20.6 | — | range | yes |
| Static RPM at full throttle | RPM | 2300–2400 | 2325 | — | range | yes |
| Takeoff run (flaps 10°, short field) | m | 293 | 308 | +5.0% | ±15% | yes |
| Takeoff distance to 50 feet | m | 497 | 552 | +11.1% | ±15% | yes |
| Rate of climb at sea level at 74 knots | ft/min | 730 | 764 | +4.6% | ±10% | yes |
| Best rate-of-climb speed | knots CAS | 74.0 | 79.0 | +6.8% | ±15% | yes |
| Glide ratio, 68 knots | L/D | 9.10 | 9.61 | +5.6% | ±10% | yes |
| Cruise 75% power, 4000 feet | knots TAS | 119 | 116 | −2.3% | ±10% | yes |
| Cruise 75% power, 8000 feet | knots TAS | 124 | 120 | −3.3% | ±10% | yes |
| Maximum speed at sea level | knots TAS | 126 | 125 | −0.7% | ±10% | yes |
| Landing roll (flaps 30°, maximum braking) | m | 175 | 181 | +3.5% | ±15% | yes |
| Landing distance from 50 feet | m | 407 | 377 | −7.4% | ±15% | yes |
| Roll rate, full aileron, 100 knots | °/s | 40–70 | 52.9 | — | range | yes |
| Roll time constant, 105 knots | s | 0.13 | 0.11 | −15.1% | ±30% | yes |
| Roll time constant, 61 knots | s | 0.24 | 0.20 | −17.4% | ±30% | yes |
| Roll reversal 30° → 30°, landing configuration | s | ≤ 4 | 2.95 | — | range | yes |

CAS — calibrated airspeed (without instrument error), TAS — true airspeed.

## How to read the table

- **Stall.** The test pilot closes the throttle and bleeds off speed at about a knot per second until the aircraft stalls; the lowest speed reached is recorded. The manual gives 48 and 40 knots by the instrument — that is 53 and 48 calibrated.
- **Nose wheel lift.** In the manual this is a pilot technique (raise the nose at 55 knots), not a property of the aircraft. Something else was measured: from what speed a fully pulled stick can raise the nose at all at takeoff power — from 20.6 knots. So the nose can be raised at 55 knots with a margin.
- **Takeoff and landing** were flown with the technique from the manual: takeoff from the brakes at full throttle, flaps 10°; landing with flaps 30°, without thrust, with maximum braking. In the test the liftoff came at 58.0 knots (target 56), at 50 feet — 61.4 (target 59.5); touchdown at 55.1 knots with a descent of 0.46 m/s.
- **Best rate-of-climb speed.** Our maximum is at 79 knots (790 ft/min), not at 74: the curve near the maximum is flat, between 74 and 79 knots the difference is 26 ft/min.
- **Roll rate.** There is no direct measurement for this aircraft in open sources. The range 40–70 °/s is an estimate; the strict check is the roll reversal norm and the time constant from NASA flight tests.

## What matched worst and why

1. **Takeoff distance to 50 feet: +11.1%.** Right after liftoff the aircraft climbs more slowly than the real one. The probable cause is the propeller thrust at low speeds or the induced drag at high angles of attack; the test pilot also lifts off 2 knots later than the target. It is within tolerance, but the margin is small.
2. **Landing distance: −7.4%.** Our test pilot touches the runway at 55 knots, short of the minimum speed: I limited its pitch angle to 9° so it would not strike the tail. Because of this the air segment is shorter than in the manual.
3. **Roll is faster than the flight tests by 15–17%.** It depends on the roll moment of inertia, and there is no exact value for full load in any source (see [physics-sources.md](physics-sources.md)).
4. **Glide +5.6% and cruise −2…−3%** pull in different directions: adding drag would improve the first and worsen the second. Left in the middle.

## Conversion of speeds "indicated → calibrated"

Made from the correction table in the manual, which I reproduced from memory and from the reference points in the notes (48 → 53, 40 → 48, 105 → 102 knots). The page with the full correction table itself was not opened in this session. The targets "liftoff at 56", "at 50 feet 59.5" and "approach 62.5 knots" depend on it; an error of 1–2 knots would shift the takeoff and landing distances by a few percent.

## What was not checked

- Frequency and damping of yaw and roll oscillations ("Dutch roll") — flight test data exists, the test is not written. Recorded in `backlog.md`.
- Behaviour in a spin and at post-stall angles — the model is nominal there, nothing to compare with.
- Takeoff and landing on grass, at altitude and in wind, by the manual tables.
- Physics speed in the browser — measured only in Node.

## Circuit flight

The test pilot (`npm run pattern`) flies a full circuit only through the public control interface: takeoff run, liftoff, climb at 74 knots, four turns, approach on a 3.5° glide path, flare, touchdown, roll to a stop. In calm air: 317 seconds, touchdown 108 m past the threshold and 0.1 m from the centreline, descent rate at touchdown 0.32 m/s. The same circuit is flown in a crosswind of 4 m/s and of 6 m/s with turbulence (touchdown within the runway) — these are also automated tests. Telemetry is written to CSV.
