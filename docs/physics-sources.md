# Physics sources

State as of 16 November 2026, after the "flight core" phase. This lists the sources, the final choice of numbers and all the fitting. The link "number → source" for each field is in the aircraft file itself: `data/aircraft/trainer.json`, the `sources` section; for surfaces, `data/surfaces.json`.

The full tables and the exact places in the sources are in the notes [notes/jsbsim-yasim.md](notes/jsbsim-yasim.md) and [notes/poh-and-theory.md](notes/poh-and-theory.md).

## 1. List of sources

| Label | Source | What we take | How checked |
|---|---|---|---|
| JSBSim-c172p | `aircraft/c172p/c172p.xml`, repository JSBSim-Team/jsbsim, master branch (commit f80b9df) | geometry, masses, inertia, tables and derivatives, landing gear | file read in full |
| JSBSim-prop | `engine/prop_75in2f.xml`, same repository | propeller thrust and power tables by advance ratio | file read |
| JSBSim-c172x | `aircraft/c172x/c172x.xml` (GPL) | only for cross-checking, numbers do not go into the project | file read |
| POH-172S | Cessna 172S Information Manual, revision 5 | check targets: speeds, distances, rate of climb, cruise, glide, limits | read from the PDF |
| NASA-TM-80163 | NASA report on Cessna 172 flight tests | roll time constant, Dutch roll, manufacturer's moments of inertia | read |
| Roskam | Roskam, "Airplane Flight Dynamics and Automatic Flight Controls", part I, appendix B | Cessna 172 stability derivatives for cross-checking | from secondary reproductions |
| Nelson | Nelson, "Flight Stability and Automatic Control" | Navion data for checking orders of magnitude | from secondary reproductions |
| ISA | Standard atmosphere (ISO 2533 / US Standard Atmosphere 1976) | formulas and control rows of the table | formulas and table rows from secondary sources; the standard itself was not opened |
| Gagg-Farrar | Gagg, Farrar, SAE paper 340096 (1934) | engine power loss with altitude | constants from secondary sources, agree with the POH within 1% |
| MIL-F-8785C | US Air Force specification | Dryden turbulence model | from secondary sources |
| FAR 23 | airworthiness standards, section 23.157 | standard for the roll rate | read |

## 2. Licences

- The JSBSim code is LGPL 2.1, YASim is GPL 2. Not a single line is copied into the project.
- From the model files only numbers are taken, as facts, with the source named. The implementation is our own.
- `c172p.xml`: author "Unknown", no licence in the file, it has a "not for sale" note, and the data sources are not named. Most numbers match the Roskam table, so for the key derivatives we name Roskam and the NASA flight tests as the second source.

## 3. What comes from where

Units in the core are SI only. Derivatives are per radian.

### Taken from the source unchanged

| What | Value | Source |
|---|---|---|
| Wing area, span, chord | 16.165 m², 10.912 m, 1.4935 m | JSBSim-c172p |
| Mass | 1156.7 kg (2550 lb) | POH-172S |
| Lift table from −5° to +5° | CL0 0.25, slope 5.3 | JSBSim-c172p |
| Lower curve after deep stall, hysteresis thresholds | 0.09 and 0.36 rad | JSBSim-c172p |
| Flap increments to lift and moment | +0.20 / +0.30 / +0.35; −0.065 / −0.098 / −0.114 | JSBSim-c172p |
| Lift and drag derivatives | CLq 3.9, CLα̇ 1.7, CLδe 0.43, CDδe 0.06, CDβ 0.17 | JSBSim-c172p |
| Pitch | Cm0 0.1, Cmq −12.4, Cmα̇ −7.27, Cmδe −1.122 | JSBSim-c172p |
| Roll and yaw | Clβ −0.0923, Clp −0.484, Clδr 0.0147, Cnβ 0.0587, Cnp −0.0278, Cnr −0.0937, Cnδr −0.043 | JSBSim-c172p |
| Side force | CYβ −0.393, CYδr 0.187 | JSBSim-c172p |
| Longitudinal static stability | Cmα −0.89 | Roskam (Cessna 172 table) |
| Aileron effectiveness | Clδa 0.178, Cnδa −0.0216 | Roskam |
| Ground effect tables | up to −52% induced drag, up to +20% lift | JSBSim-c172p, typo fixed |
| Control deflections | elevator −28…+23°, rudder ±16°, nose wheel ±10° | JSBSim-c172p |
| Propeller power, RPM, diameter | 180 hp, 2700 rpm, 76 inches | POH-172S |
| Power loss with altitude | P/P0 = 1.132·σ − 0.132 | Gagg-Farrar |
| Strut positions, main strut stiffness | 78 807 N/m | JSBSim-c172p |
| Rolling friction and lateral grip on asphalt | 0.02 and 0.8 | JSBSim-c172p |
| Limit vertical touchdown speed | 3.05 m/s (10 ft/s) | FAR 23 |
| Load factors and limit speed | +3.8 / −1.52; 160 knots CAS | POH-172S |

### Our fitting (done deliberately, recorded here and in the aircraft file)

The rule: first find the reason for the discrepancy, fit only what is physically justified, and where possible not with one arbitrary constant.

| What was changed | Was in the source | Now | Why |
|---|---|---|---|
| Maximum lift | 1.47 (JSBSim) | 1.63 | With 1.47 the stall at 2550 lb came out at 57 knots instead of 53 by the manual. |
| Section beyond the stall | lift "freezes" | flat-plate model out to ±180° | The source has no model after the stall. |
| Longitudinal stability Cmα | −1.8 (JSBSim) | −0.89 (Roskam) | With −1.8 the elevator was not enough to bring the aircraft to a stall with full flaps; an estimate from the permitted CG range also gives about −0.9. |
| Constant drag CD0 | 0.027 (JSBSim) | 0.033 | Cruise and maximum speeds by the manual. |
| Induced drag factor | K = 0.083 (JSBSim) | K = 0.0635 (e = 0.68) | Together with CD0: glide, climb and cruise by the manual. |
| Flap drag | table by angle of attack | 0.016 / 0.026 / 0.035 plus growth of the induced part | The same total increase as in the JSBSim table at 8° angle of attack. |
| Moments of inertia | 1285 / 1825 / 2667 kg·m² (Roskam, JSBSim) | 1650 / 1620 / 2860 | Manufacturer data from the NASA report (1395 / 1480 / 2563 at 2098 lb) plus an addition for fuel in the wing and rear passengers up to 2550 lb. With the Roskam numbers the roll was 35% faster than in the flight tests. |
| Propeller thrust at low speeds | static thrust 1760 N (JSBSim table, 75-inch propeller) | 2420 N | Takeoff run and rate of climb by the manual. This is about 3 lb of thrust per horsepower, a usual value for a fixed-pitch propeller. |
| Power absorbed by the propeller at low speeds | JSBSim table | 7% lower | Static RPM 2300–2400 by the manual. |
| Propeller at high advance ratios | power does not go negative, a jump in the thrust table | thrust passes through zero at J ≈ 1.04, power is negative above J = 1.15 | So that the airflow spins the propeller and the propeller brakes in a glide (glide ratio 9.1 by the manual). |
| Engine torque curve, friction, idle | not in the manual | our assumptions | Idle RPM 650 and static RPM. |
| Share of the propeller slipstream on the tail | 1.0 (JSBSim) | 0.15 | With the full slipstream the nose rose on the spot, at full throttle with the stick back. |
| Main strut damping | 23 350 N·s/m | 6000 | The values differ tenfold in two JSBSim files; ours gives a damping ratio of about 0.5. |
| Nose strut stiffness | 26 269 N/m | 45 000 | With the original one, under braking the propeller reached the ground: the static clearance came out 12 cm against 29 cm on the real aircraft. |
| Braking friction on asphalt | 0.8 (JSBSim), 0.3–0.5 (Raymer) | 0.35 | Landing roll of 175 m by the manual. |
| Trim deflections of ailerons and rudder | none | +0.41° and −0.31° | So that in cruise the aircraft does not roll from the propeller torque, as on a real aircraft. Computed by the simulation itself. |
| Aileron deflection | −20°…+15°, only the left one in the formulas (JSBSim) | ±17.5° symmetric | In the source the roll to the left is a third stronger than to the right. |

### Discrepancies between sources that are still open

- **Moments of inertia at full load.** The exact value is in no source; our estimate is described above.
- **Friction on grass** is taken from memory from the Raymer table and not checked against the primary source.
- **Conversion of indicated speeds to calibrated** is done by reference points; the full correction table from the manual was not opened.

## 4. Known errors in the sources that we do not carry over

- A typo in the JSBSim ground effect table (1.055 at h/b = 0.4; by the trend of the table it should be 1.028).
- Asymmetric roll in c172p (only the left aileron takes part in the formulas).
- A historically wrong sign of the propeller gyroscopic moment in JSBSim.
- The "freezing" of lift after the stall.
