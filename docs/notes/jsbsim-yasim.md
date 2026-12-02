# JSBSim C172 and YASim: numbers and model structure

Research notes for a browser flight simulator (a light single-engine aircraft of the Cessna 172 class).
Collection date: 2026-11-16. Branch `master` of the JSBSim repository at the time of reading: commit `f80b9df8de8c2a0b7835dbbeb708c8ce37a28d96` (2026-11-13).

**Rule for working with these notes.** Only facts are recorded here: numbers, tables and formulas in words. The JSBSim (LGPL) and YASim (GPL) source code has not been copied into the project and must not be copied. Formulas are retold with my own notation.

**How to read the markers.**

- "Source" — the numbers are taken verbatim from the file at the link, with the XML element noted next to them.
- "Calculation" — the number was derived by me from the source numbers (unit conversion, slope from two table points, estimate). It is not in the source.
- "Not verified" — the conclusion comes from reading formulas or from memory, and has not been confirmed by running JSBSim. JSBSim was not run in this session (installing programs was not allowed).

## 0. Sources

| What | Link |
|---|---|
| C172P model | https://raw.githubusercontent.com/JSBSim-Team/jsbsim/master/aircraft/c172p/c172p.xml |
| C172X model (test, extended) | https://raw.githubusercontent.com/JSBSim-Team/jsbsim/master/aircraft/c172x/c172x.xml |
| Engine | https://raw.githubusercontent.com/JSBSim-Team/jsbsim/master/engine/eng_io320.xml |
| Propeller | https://raw.githubusercontent.com/JSBSim-Team/jsbsim/master/engine/prop_75in2f.xml |
| Listing of the aircraft folder | https://api.github.com/repos/JSBSim-Team/jsbsim/contents/aircraft/c172p |
| Piston engine, code | `src/models/propulsion/FGPiston.cpp`, `FGPiston.h` in https://github.com/JSBSim-Team/jsbsim |
| Propeller, code | `src/models/propulsion/FGPropeller.cpp`, `FGPropeller.h` |
| Assembly of aerodynamic forces | `src/models/FGAerodynamics.cpp`, `src/models/FGAuxiliary.cpp` |
| Landing gear | `src/models/FGLGear.cpp` |
| Mass and inertia | `src/models/FGMassBalance.cpp` |
| Tables, control surface scaling | `src/math/FGTable.cpp`, `src/models/flight_control/FGGain.cpp` |
| JSBSim license | https://github.com/JSBSim-Team/jsbsim/blob/master/COPYING and the Licensing section of README.md |
| JSBSim reference manual (new, website) | https://jsbsim-team.github.io/jsbsim-reference-manual/ |
| JSBSim reference manual (old PDF, 3.1 MB) | https://jsbsim.sourceforge.net/JSBSimReferenceManual.pdf |
| Aeromatic, web form | https://jsbsim.sourceforge.net/aeromatic2.html |
| Aeromatic++, code | `utils/aeromatic++/` in the JSBSim repository |
| YASim, format description | https://gitlab.com/flightgear/fgdata/-/raw/next/Docs/README.yasim |
| YASim, solver | `src/FDM/YASim/Airplane.cpp`, `Surface.cpp` in https://gitlab.com/flightgear/flightgear |
| YASim, wiki | https://wiki.flightgear.org/YASim |
| FlightGear license | https://gitlab.com/flightgear/flightgear/-/raw/next/LICENSE.md |

Caveats about the sources:

- The folder `aircraft/c172p` contains only `c172p.xml`, `INSTALL`, an empty `README.flightmodel.c172p`, `reset00.xml`, `reset01.xml`. There is no `Engines` subfolder. The engine and the propeller are in the shared `engine/` folder at the repository root.
- The FlightGear wiki returns error 403 to an automated client, so the page was not read. The YASim section is written from `README.yasim` and from reading `Airplane.cpp`.
- The old PDF manual was downloaded but not read: the system has no PDF parsing tool. The new manual site has no chapter on the engine and propeller (the table of contents only has the formulation of the equations of motion, coordinate systems, properties, units). So sections 2 and 3 are written from the code and from the comments in the header files.

## 1. JSBSim, the C172P model (`aircraft/c172p/c172p.xml`)

### 1.1. File header and licenses

Source: the `<fileheader>` element.

- Author: `Unknown`.
- Creation date: 2002-01-01. Version: `c172p.xml,v 1.29 2013/10/25`.
- Description: `Cessna C-172`.
- The file has no `<license>` element.
- The `<note>` element, in meaning: the model was built from publicly available data, technical reports, textbooks and guesses; there is no proprietary data; it was checked only "by eye" and against published characteristics; it is suitable for education and entertainment; the manufacturer did not endorse it; **"not intended for sale"**.
- `c172p.xml` names no specific sources (Roskam, NASA, the operating manual).

For comparison, `c172x.xml`, the `<fileheader>` element:

- Author: Tony Peden. Creation date: 1999-01-01. Version 1.91.
- The license is stated explicitly: `licenseName="GPL (General Public License)"`, link http://www.gnu.org/licenses/gpl.html.
- Description: "Models a 1982 Cessna 172P".
- References: 1) Cessna Aircraft Company, "Information Manual Skyhawk Model 172P", 1982; 2) FAA, "Type Certificate Data Sheet No. 3A12", 5 May 2011.
- The description of the `CDo` function gives a source: http://www.hq.nasa.gov/pao/History/SP-468/ch6-3.htm (NASA SP-468).

The license of JSBSim itself: GNU Lesser General Public License **version 2.1** (file `COPYING`, February 1999; the Licensing section of `README.md`). The headers of the source files say "LGPL version 2 or later".

Not verified, from memory: the set of derivatives (CLq 3.9; CLadot 1.7; CLde 0.43; Cmq −12.4; Cmadot −7.27; CYp −0.037; CYr 0.21; CYdr 0.187; Clp −0.47; Cldr 0.0147; Cnp −0.03; Cnr −0.099) matches the data of "Airplane A (Cessna 172)" from the appendix of Roskam, "Airplane Flight Dynamics and Automatic Flight Controls", part I. The JSBSim files do not name this book. Before citing Roskam, check against the book.

Conclusion for the project: the numbers from `c172p.xml` can be used as reference facts. The tables of `c172x.xml` are under the GPL, so I did not copy the large three-dimensional table from there (see 1.10).

### 1.2. Coordinate systems, units, signs

- All coordinates in the file are given in the JSBSim "structural" system: **X aft (toward the tail), Y right, Z up**, units are inches. The origin was chosen arbitrarily by the file author; here the nose wheel is at X = −6.8, the propeller axis at X = −37.7, the main wheels at X = 58.2.
- The body system (the angular rates p, q, r and the moments are in it): X forward, Y right, Z down.
- The axes `DRAG`, `SIDE`, `LIFT` are given in the wind system. Drag is positive aft, lift is positive up (`FGAerodynamics.cpp`: before conversion to body axes, drag and lift are taken with a minus sign).
- The moment axes `ROLL`, `PITCH`, `YAW` are given in the body system about the `AERORP` point. The moment is then transferred to the center of gravity: M_cg = M_AERORP + r × F.
- All functions within one axis are **summed**.
- Each function already includes its dimension: it is a force in pounds-force (qbar · S · coefficient) or a moment in lb·ft (additionally multiplied by the span b for roll and yaw, by the chord c for pitch).
- The angles α, β and the control surface deflections in the formulas are in **radians**. All derivatives are given **per radian**. The flap position is in degrees (`fcs/flap-pos-deg`).
- `aero/qbar-psf` = ½ρV², pounds per square foot; V is the full airspeed including wind.
- `aero/bi2vel` = b / (2V), `aero/ci2vel` = c / (2V). Source: `FGAerodynamics.cpp`.
- Tables are interpolated linearly. Beyond the table edges the value is **not extrapolated**, the edge value is taken (`FGTable.cpp`).
- Control surface signs (a conclusion from the signs of the coefficients and the deflection ranges):
  - elevator: plus — trailing edge down (nose down). Range −28°…+23°.
  - left aileron: plus — trailing edge down (roll right). Range −20°…+15°.
  - rudder: plus gives a force to the right (+Y) and a yaw moment to the left (Cndr < 0), that is, the trailing edge to the left. Range ±16°.

### 1.3. Geometry, the `<metrics>` element

| Parameter (element) | Original | SI (calculation) |
|---|---|---|
| Wing area `wingarea` | 174 ft² | 16.165 m² |
| Wingspan `wingspan` | 35.8 ft | 10.912 m |
| Chord `chord` | 4.9 ft | 1.4935 m |
| Horizontal tail area `htailarea` | 21.9 ft² | 2.0346 m² |
| Horizontal tail arm `htailarm` | 15.7 ft | 4.7854 m |
| Vertical tail area `vtailarea` | 16.5 ft² | 1.5329 m² |
| Vertical tail arm `vtailarm` | **0** ft | 0 |
| Aerodynamic reference point `AERORP` (x, y, z) | 43.2; 0; 59.4 in | 1.0973; 0; 1.5088 m |
| Pilot eye point `EYEPOINT` | 37; 0; 48 in | 0.9398; 0; 1.2192 m |
| Visual reference point `VRP` | 42.6; 0; 38.5 in | 1.0820; 0; 0.9779 m |

Calculation: aspect ratio b²/S = 7.366.

Note: `vtailarm` = 0 looks like an omission. In `c172x.xml` it is 15.7 ft. The tail areas and arms do not take part in the aerodynamic formulas of this file, so the value does not affect flight.

### 1.4. Masses, the `<mass_balance>` element

| Parameter | Original | SI (calculation) |
|---|---|---|
| Ixx | 948 slug·ft² | 1285.3 kg·m² |
| Iyy | 1346 slug·ft² | 1824.9 kg·m² |
| Izz | 1967 slug·ft² | 2666.9 kg·m² |
| Ixy, Ixz, Iyz | −0 (that is, 0) | 0 |
| Empty weight `emptywt` | 1500 lb | 680.39 kg |
| Empty center of gravity `CG` (x, y, z) | 41; 0; 36.5 in | 1.0414; 0; 0.9271 m |

Conversion: 1 slug·ft² = 1.35582 kg·m².

Point masses, the `<pointmass>` elements:

| Name | Weight, lb | Location x; y; z, in | Location, m |
|---|---|---|---|
| Pilot | 180 (81.65 kg) | 36; −14; 24 | 0.9144; −0.3556; 0.6096 |
| Co-Pilot | 0 | 36; 14; 24 | 0.9144; 0.3556; 0.6096 |
| Left Passenger | 0 | 70; −14; 24 | 1.7780; −0.3556; 0.6096 |
| Right Passenger | 0 | 70; 14; 24 | 1.7780; 0.3556; 0.6096 |
| Baggage | 0 | 95; 0; 24 | 2.4130; 0; 0.6096 |

Fuel, the `<tank>` elements in `<propulsion>`: two tanks, each with a capacity of 185 lb (83.91 kg), filled with 100 lb (45.36 kg) each. Locations: (56; −112; 59.4) and (56; 112; 59.4) in, in meters (1.4224; ∓2.8448; 1.5088).

How JSBSim uses this (`FGMassBalance.cpp`): the moments of inertia from the file refer to the **empty** aircraft about its center of gravity. Point masses and fuel are added by the parallel axis theorem, and the center of gravity is recomputed every step.

Calculation for the default state (empty + pilot 180 + fuel 200):

- total weight 1880 lb = 852.8 kg (the maximum takeoff weight of a real 172P is 2400 lb = 1088.6 kg, this is not from the file);
- center of gravity: x = 42.117; y = −1.340; z = 37.739 in, that is, (1.0698; −0.0340; 0.9586) m;
- the `AERORP` point ends up 1.08 in behind and 21.7 in above the center of gravity.

Note: 2 × 185 lb = 370 lb of fuel is more than in a real 172P. In `c172x.xml` the tank capacity is 130 lb.

### 1.5. Landing gear and contact points, the `<ground_reactions>` element

Wheel supports (`type="BOGEY"`):

| Name | Location x; y; z, in (m) | Stiffness `spring_coeff` | Damping `damping_coeff` | Static / dynamic / rolling friction | `max_steer` | Brake |
|---|---|---|---|---|---|---|
| NOSE | −6.8; 0; −19.5 (−0.1727; 0; −0.4953) | 1800 lb/ft = 26,269 N/m | 600 lb/(ft/s) = 8756 N·s/m | 0.8 / 0.5 / 0.02 | 10° | NONE |
| LEFT_MAIN | 58.2; −43; −15.5 (1.4783; −1.0922; −0.3937) | 5400 lb/ft = 78,807 N/m | 1600 lb/(ft/s) = 23,350 N·s/m | 0.8 / 0.5 / 0.02 | 0° | LEFT |
| RIGHT_MAIN | 58.2; 43; −15.5 (1.4783; 1.0922; −0.3937) | 5400 lb/ft = 78,807 N/m | 1600 lb/(ft/s) = 23,350 N·s/m | 0.8 / 0.5 / 0.02 | 0° | RIGHT |

All three have `retractable` = 0.

Structure points (`type="STRUCTURE"`), all with static / dynamic / rolling friction = 0.2 / 0.2 / 0.2, stiffness 20,000 lb/ft = 291,878 N/m, damping 2000 lb/(ft/s) = 29,188 N·s/m:

| Name | Location x; y; z, in | Location, m |
|---|---|---|
| NOSE_SKID (coincides with the propeller hub) | −37.7; 0; 26.6 | −0.9576; 0; 0.6756 |
| TAIL_SKID | 188; 0; 8 | 4.7752; 0; 0.2032 |
| LEFT_TIP | 43.2; −214.8; 59.4 | 1.0973; −5.4559; 1.5088 |
| RIGHT_TIP | 43.2; 214.8; 59.4 | 1.0973; 5.4559; 1.5088 |

Conversion: 1 lb/ft = 14.5939 N/m.

Calculation: wheelbase 65 in = 1.651 m; track 86 in = 2.184 m. At 1880 lb parked, the main wheels carry about 1415 lb and the nose wheel 465 lb; the compression of the mains is 1.57 in, of the nose 3.10 in.

How JSBSim computes the gear (`FGLGear.cpp`, retold):

- Strut force = −k · compression − b · compression rate. Damping is linear by default. The force cannot pull down (it is clipped at zero).
- For a wheel, the reaction force is directed along the ground normal.
- The friction coefficient along the roll direction: μ_roll + brake · (μ_static − μ_roll), where brake is from 0 to 1. Without a brake 0.02, with full brake 0.8.
- The side coefficient is a "magic formula" type curve of the slip angle α in degrees: μ_side = D · sin(C · atan(B·α − E · (B·α − atan(B·α)))), where B = 0.06; C = 2.8; D = μ_static (here 0.8); E = 1.03.
- The friction forces are found as bounded Lagrange multipliers (the Gauss-Seidel method with projection): friction holds the point in place while the required force does not exceed μ · N.
- `dynamic_friction` is not used for wheels. It works only for structure points, when the point is sliding.

### 1.6. Powerplant, the `<propulsion>` element

Installation on the aircraft (`<engine file="eng_io320">`, `<thruster file="prop_75in2f">`):

- propeller location: (−37.7; 0; 26.6) in = (−0.9576; 0; 0.6756) m; mounting angles 0; 0; 0;
- `sense` = 1 — clockwise rotation, as seen from the cockpit;
- `p_factor` = 5;
- fed from tanks 0 and 1.

Calculation: the thrust axis passes 11.1 in (0.28 m) below the center of gravity of the loaded aircraft, so thrust gives a nose-up moment.

#### Engine `engine/eng_io320.xml`

File header (comment): file IO320.xml, author Ron Jensen, piston type, power 160 hp, naturally aspirated.

| Element | Value | SI (calculation) |
|---|---|---|
| `minmp` | 10.0 inHg | 33.86 kPa |
| `maxmp` | 28.5 inHg | 96.51 kPa |
| `displacement` | 320.0 in³ | 5.244 L |
| `maxhp` | 160.0 hp | 119.31 kW |
| `bsfc` | 0.32 lb/(hp·h) | 0.1946 kg/(kW·h) |
| `cycles` | 4.0 | |
| `idlerpm` | 550 rpm | |
| `maxrpm` | 2700 rpm | |
| `maxthrottle` | 1.0 | |
| `minthrottle` | 0.1 | |
| `sparkfaildrop` | 0.1 (10 % loss on one magneto) | |

What is not in the file, and so is taken from the defaults in `FGPiston.cpp` (the code says "approximately Lycoming O-360"): volumetric efficiency 0.85; piston stroke 4.375 in; cylinder bore 5.125 in; cylinders 4; compression ratio 8.5; intake pressure lag 1.0 s; static friction 1.5 hp; dynamic mean friction pressure 18,400 Pa per m/s; static 46,500 Pa; maximum mean piston speed 100 ft/s; ram pressure coefficient 1; cylinder head mass 2 kg; cooling coefficient 0.5144.

#### Propeller `engine/prop_75in2f.xml`

Name: "Fixed-Pitch 75-inch Two-Blade Propeller".

| Element | Value | SI (calculation) |
|---|---|---|
| `ixx` | 1.67 slug·ft² | 2.264 kg·m² |
| `diameter` | 75.0 in | 1.905 m |
| `numblades` | 2 | |
| `minpitch` = `maxpitch` | 22 (pitch is fixed) | |

There is no `version` attribute. There is no reduction gear (gear ratio 1).

The `C_THRUST` table (active), CT against J:

| J | CT | J | CT | J | CT |
|---|---|---|---|---|---|
| 0.0 | 0.073 | 0.9 | 0.034 | 1.8 | −0.062 |
| 0.1 | 0.073 | 1.0 | 0.024 | 1.9 | −0.066 |
| 0.2 | 0.072 | 1.1 | 0.013 | 2.0 | −0.069 |
| 0.3 | 0.071 | 1.2 | −0.006 | 2.1 | −0.071 |
| 0.4 | 0.069 | 1.3 | −0.013 | 2.2 | −0.072 |
| 0.5 | 0.066 | 1.4 | −0.024 | 2.3 | −0.073 |
| 0.6 | 0.062 | 1.5 | −0.034 | 5.0 | −0.073 |
| 0.7 | 0.055 | 1.6 | −0.045 | | |
| 0.8 | 0.045 | 1.7 | −0.055 | | |

The `C_POWER` table (active), CP against J:

| J | CP | J | CP | J | CP |
|---|---|---|---|---|---|
| 0.0 | 0.0660 | 0.9 | 0.0360 | 1.8 | 0.0501 |
| 0.1 | 0.0700 | 1.0 | 0.0282 | 1.9 | 0.0516 |
| 0.2 | 0.0700 | 1.1 | 0.0191 | 2.0 | 0.0525 |
| 0.3 | 0.0660 | 1.2 | 0.0155 | 2.1 | 0.0525 |
| 0.4 | 0.0600 | 1.3 | 0.0191 | 2.2 | 0.0522 |
| 0.5 | 0.0530 | 1.4 | 0.0282 | 2.3 | 0.0511 |
| 0.6 | 0.0501 | 1.5 | 0.0360 | 2.4 | 0.0504 |
| 0.7 | 0.0469 | 1.6 | 0.0426 | 5.0 | 0.0493 |
| 0.8 | 0.0426 | 1.7 | 0.0469 | | |

Blade tip Mach number corrections (by spiral):

- `CT_MACH`: 0.85 → 1.0; 1.05 → 0.8.
- `CP_MACH`: 0.85 → 1.0; 1.05 → 1.8; 2.00 → 1.4.

The old tables are commented out in the file. The active `C_THRUST` was obtained from the old one by a shift of +0.005 in the positive part and −0.005 in the negative part. The active `C_POWER` was obtained by a shift of +0.008 over the whole table. Old values: CT 0.068 at J = 0; CP 0.058 at J = 0, 0.062 at J = 0.1.

Oddity: in the active `C_THRUST` there is a jump between J = 1.1 (0.013) and J = 1.2 (−0.006). By the logic of the shift it should have been about +0.004 there.

Calculation: propeller efficiency η = J · CT / CP.

| J | 0.3 | 0.4 | 0.5 | 0.6 | 0.7 | 0.8 | 0.9 | 1.0 | 1.1 |
|---|---|---|---|---|---|---|---|---|---|
| η | 0.32 | 0.46 | 0.62 | 0.74 | 0.82 | 0.85 | 0.85 | 0.85 | 0.75 |

Calculation: blade tip speed at 2700 rpm is 883.6 ft/s = 269.3 m/s, Mach number 0.79 at ground level. The `CT_MACH` and `CP_MACH` corrections do not engage in normal flight.

### 1.7. Controls, the `<flight_control>` element

| Channel | Input | Deflection range | Output |
|---|---|---|---|
| Elevator | `elevator-cmd-norm` + `pitch-trim-cmd-norm`, the sum clipped to ±1 | −28°…+23° | `fcs/elevator-pos-rad` |
| Left aileron | `aileron-cmd-norm` + `roll-trim-cmd-norm`, ±1 | −20°…+15° | `fcs/left-aileron-pos-rad` |
| Right aileron | the same, multiplier −0.01745 | −20°…+15° | `fcs/right-aileron-pos-rad` |
| Rudder | `rudder-cmd-norm` + `yaw-trim-cmd-norm`, ±1 | −16°…+16° | `fcs/rudder-pos-rad` |
| Flaps | `flap-cmd-norm` | 0, 10, 20, 30° | `fcs/flap-pos-deg` |

- Conversion to radians — multiplier 0.01745.
- "Zero at center" scaling (`FGGain.cpp`, the default): input 0 gives 0; a positive input is stretched to the maximum, a negative one to the minimum. So the travel up and down is different.
- Flaps, the `<kinematic>` element: up to 10° in 2 s, from 10° to 20° in 1 s, from 20° to 30° in 1 s. Full extension takes 4 s.
- The elevator trim is simply an addition to the command; there is no separate trim aerodynamics.
- `c172p.xml` has no control surface lag, no free play, no stick forces.

### 1.8. Aerodynamics, the `<aerodynamics>` element

Notation: q = `aero/qbar-psf`, S = wing area, b = span, c = chord, δe, δa, δr — deflections of the elevator, left aileron and rudder in radians, δf — flaps in degrees.

#### Limits

- `<alphalimits>`: min −0.087 rad (−4.98°), max 0.28 rad (16.04°). The maximum is used for the stall approach indicator: when α > 0.85 · α_max the indicator equals 10 · (α/α_max − 0.85).
- `<hysteresis_limits>`: min 0.09 rad (5.16°), max 0.36 rad (20.63°). The flag `aero/stall-hyst-norm` becomes 1 when α > 0.36 and is reset to 0 when α < 0.09. Between them it keeps the previous value (`FGAerodynamics.cpp`).

#### Ground effect

The argument `aero/h_b-mac-ft` is dimensionless, despite the "ft" in the name: it is the height of the `AERORP` point above the ground divided by the span (`FGAuxiliary.cpp`).

| h/b | kCDge (drag multiplier) | kCLge (lift multiplier) |
|---|---|---|
| 0.00 | 0.480 | 1.203 |
| 0.10 | 0.515 | 1.127 |
| 0.15 | 0.629 | 1.090 |
| 0.20 | 0.709 | 1.073 |
| 0.30 | 0.815 | 1.046 |
| 0.40 | 0.882 | **1.055** |
| 0.50 | 0.928 | 1.019 |
| 0.60 | 0.962 | 1.013 |
| 0.70 | 0.988 | 1.008 |
| 0.80 | 1.000 | 1.006 |
| 0.90 | 1.000 | 1.003 |
| 1.00 | 1.000 | 1.002 |
| 1.10 | 1.000 | 1.000 |

The value kCLge = 1.055 at h/b = 0.4 is an error: the series is not monotonic. In `c172x.xml` there is 1.028 in this place, fixed by commit 9c05811 (2018-03-03, "Fix 'kink' in change in lift due to ground effect tables for C172x and B737"). It is not fixed in `c172p.xml`. Use 1.028.

#### Propeller slipstream

- `aero/function/velocity-induced-fps` = u + 2 · V_ind, where u is the longitudinal airspeed and V_ind is the induced velocity in the propeller plane (`propulsion/engine/prop-induced-velocity_fps`). The doubling corresponds to the velocity in the far wake.
- `aero/function/qbar-induced-psf` = ½ · ρ · (u + 2 · V_ind)².
- This dynamic pressure stands in place of the ordinary q in only two functions: `Cmde` (elevator) and `Cndr` (rudder). It was added by commit 9cf0dce (2011-06-20) "to improve ground behavior".

#### LIFT axis (lift)

L = `CLwbh` + `CLDf` + `CLDe` + `CLadot` + `CLq`.

1. `CLwbh` = q · S · kCLge · CL(α, stall flag). Table:

| α, rad | α, ° (calculation) | CL, flag 0 | CL, flag 1 (after stall) |
|---|---|---|---|
| −0.09 | −5.16 | −0.22 | −0.22 |
| 0.00 | 0.00 | 0.25 | 0.25 |
| 0.09 | 5.16 | 0.73 | 0.73 |
| 0.10 | 5.73 | 0.83 | 0.78 |
| 0.12 | 6.88 | 0.92 | 0.79 |
| 0.14 | 8.02 | 1.02 | 0.81 |
| 0.16 | 9.17 | 1.08 | 0.82 |
| 0.17 | 9.74 | 1.13 | 0.83 |
| 0.19 | 10.89 | 1.19 | 0.85 |
| 0.21 | 12.03 | 1.25 | 0.86 |
| 0.24 | 13.75 | 1.35 | 0.88 |
| 0.26 | 14.90 | 1.44 | 0.90 |
| 0.28 | 16.04 | **1.47** | 0.92 |
| 0.30 | 17.19 | 1.43 | 0.95 |
| 0.32 | 18.33 | 1.38 | 0.99 |
| 0.34 | 19.48 | 1.30 | 1.05 |
| 0.36 | 20.63 | 1.15 | 1.15 |

   Calculation: the slope between 0 and 0.09 rad is 5.333 per radian; between −0.09 and 0 it is 5.222 per radian. CL at α = 0 is 0.25. The zero-lift angle is about −2.74°. CLmax = 1.47 at 16.04°.

2. `CLDf` = q · S · kCLge · ΔCL(δf):

| δf, ° | 0 | 10 | 20 | 30 |
|---|---|---|---|---|
| ΔCL | 0 | 0.20 | 0.30 | 0.35 |

   The flaps only add a constant increment and do not change the stall angle. Calculation: CLmax with flaps at 30° is 1.82.

3. `CLDe` = q · S · δe · 0.43.
4. `CLadot` = q · S · (dα/dt) · c/(2V) · 1.7.
5. `CLq` = q · S · q_pitch · c/(2V) · 3.9.

#### DRAG axis (drag)

D = `CDo` + `CDDf` + `CDwbh` + `CDDe` + `CDbeta`.

1. `CDo` = q · S · 0.027. Without the ground effect multiplier.
2. `CDDf` = q · S · kCDge · ΔCD(δf):

| δf, ° | 0 | 10 | 20 | 30 |
|---|---|---|---|---|
| ΔCD | 0 | 0.007 | 0.012 | 0.018 |

3. `CDwbh` = q · S · kCDge · CD(α, δf). Table:

| α, rad | δf = 0° | δf = 10° | δf = 20° | δf = 30° |
|---|---|---|---|---|
| −0.0873 | 0.0041 | 0.0000 | 0.0005 | 0.0014 |
| −0.0698 | 0.0013 | 0.0004 | 0.0025 | 0.0041 |
| −0.0524 | 0.0001 | 0.0023 | 0.0059 | 0.0084 |
| −0.0349 | 0.0003 | 0.0057 | 0.0108 | 0.0141 |
| −0.0175 | 0.0020 | 0.0105 | 0.0172 | 0.0212 |
| 0.0000 | 0.0052 | 0.0168 | 0.0251 | 0.0299 |
| 0.0175 | 0.0099 | 0.0248 | 0.0346 | 0.0402 |
| 0.0349 | 0.0162 | 0.0342 | 0.0457 | 0.0521 |
| 0.0524 | 0.0240 | 0.0452 | 0.0583 | 0.0655 |
| 0.0698 | 0.0334 | 0.0577 | 0.0724 | 0.0804 |
| 0.0873 | 0.0442 | 0.0718 | 0.0881 | 0.0968 |
| 0.1047 | 0.0566 | 0.0874 | 0.1053 | 0.1148 |
| 0.1222 | 0.0706 | 0.1045 | 0.1240 | 0.1343 |
| 0.1396 | 0.0860 | 0.1232 | 0.1442 | 0.1554 |
| 0.1571 | 0.0962 | 0.1353 | 0.1573 | 0.1690 |
| 0.1745 | 0.1069 | 0.1479 | 0.1708 | 0.1830 |
| 0.1920 | 0.1180 | 0.1610 | 0.1849 | 0.1975 |
| 0.2094 | 0.1298 | 0.1746 | 0.1995 | 0.2126 |
| 0.2269 | 0.1424 | 0.1892 | 0.2151 | 0.2286 |
| 0.2443 | 0.1565 | 0.2054 | 0.2323 | 0.2464 |
| 0.2618 | 0.1727 | 0.2240 | 0.2521 | 0.2667 |
| 0.2793 | 0.1782 | 0.2302 | 0.2587 | 0.2735 |
| 0.2967 | 0.1716 | 0.2227 | 0.2507 | 0.2653 |
| 0.3142 | 0.1618 | 0.2115 | 0.2388 | 0.2531 |
| 0.3316 | 0.1475 | 0.1951 | 0.2214 | 0.2351 |
| 0.3491 | 0.1097 | 0.1512 | 0.1744 | 0.1866 |

   The step in α is 1° (from −5° to +20°). Calculation: for the clean wing at α from −1° to 16° this table is very close to K · CL² with K ≈ 0.083 (from 0.078 to 0.086), which corresponds to an Oswald efficiency of about 0.52. That is, the polar is roughly CD ≈ 0.027 + 0.083 · CL². The best lift-to-drag ratio is about 10.4 at α ≈ 3°, CL ≈ 0.53.

4. `CDDe` = q · S · |δe| · 0.06 (before commit 6475102, 2020-12-13, it was 0).
5. `CDbeta` = q · S · |β| · 0.17.

#### SIDE axis (side force)

Y = `CYb` + `CYda` + `CYdr` + `CYp` + `CYr`.

1. `CYb` = q · S · CY(β, δf):

| β, rad | δf = 0° | δf = 30° |
|---|---|---|
| −0.349 | 0.137 | 0.106 |
| 0 | 0 | 0 |
| 0.349 | −0.137 | −0.106 |

   Calculation: CYβ = −0.3926 per radian without flaps, −0.3037 per radian with flaps at 30°. Beyond ±20° the value freezes.

2. `CYda` = q · S · δa · 0.0 (zero).
3. `CYdr` = q · S · δr · 0.187.
4. `CYp` = q · S · b/(2V) · p · CYp(α, δf):

| α, rad | δf = 0° | δf = 30° |
|---|---|---|
| 0 | −0.075 | −0.161 |
| 0.094 | −0.145 | −0.231 |

5. `CYr` = q · S · b/(2V) · r · CYr(α, δf):

| α, rad | δf = 0° | δf = 30° |
|---|---|---|
| 0 | 0.214 | 0.162 |
| 0.094 | 0.267 | 0.215 |

#### ROLL axis (roll moment)

l = `Clb` + `Clp` + `Clr` + `ClDa` + `Cldr`.

1. `Clb` = q · S · b · Cl(β): −0.349 → 0.0322; 0 → 0; 0.349 → −0.0322. Calculation: Clβ = −0.0923 per radian.
2. `Clp` = q · S · b · b/(2V) · p · (−0.484).
3. `Clr` = q · S · b · b/(2V) · r · Clr(α, δf):

| α, rad | δf = 0° | δf = 30° |
|---|---|---|
| 0 | 0.0798 | 0.1246 |
| 0.094 | 0.1869 | 0.2317 |

4. `ClDa` = q · S · b · δa_left · 0.229.
5. `Cldr` = q · S · b · δr · 0.0147.

#### PITCH axis (pitch moment)

M = `Cmo` + `Cmalpha` + `Cmq` + `Cmadot` + `Cmde` + `Cmdf`.

1. `Cmo` = q · S · c · 0.1.
2. `Cmalpha` = q · S · c · α · (−1.8).
3. `Cmq` = q · S · c · c/(2V) · q_pitch · (−12.4).
4. `Cmadot` = q · S · c · c/(2V) · (dα/dt) · (−7.27).
5. `Cmde` = **q_slipstream** · S · c · δe · (−1.122).
6. `Cmdf` = q · S · c · ΔCm(δf):

| δf, ° | 0 | 10 | 20 | 30 |
|---|---|---|---|---|
| ΔCm | 0 | −0.0654 | −0.0981 | −0.1140 |

#### YAW axis (yaw moment)

N = `Cnb` + `Cnp` + `Cnr` + `Cnda` + `Cndr`.

1. `Cnb` = q · S · b · Cn(β): −0.349 → −0.0205; 0 → 0; 0.349 → 0.0205. Calculation: Cnβ = 0.0587 per radian.
2. `Cnp` = q · S · b · b/(2V) · p · (−0.0278).
3. `Cnr` = q · S · b · b/(2V) · r · (−0.0937).
4. `Cnda` = q · S · b · δa_left · (−0.0053).
5. `Cndr` = **q_slipstream** · S · b · δr · (−0.043).

### 1.9. Summary of the C172P derivatives (per radian)

| Derivative | Value | What it depends on |
|---|---|---|
| CL0 | 0.25 | |
| CLα | 5.22…5.33 (calculated from the table) | table of α and the stall flag |
| CLmax / stall α | 1.47 / 0.28 rad (16.0°) | with flaps 30°: 1.82 |
| CLq | 3.9 | |
| CLα̇ | 1.7 | |
| CLδe | 0.43 | |
| ΔCL of flaps | 0.20 / 0.30 / 0.35 | 10° / 20° / 30° |
| CD0 | 0.027 | plus a table of α and flaps |
| CD from |δe| | 0.06 | |
| CD from |β| | 0.17 | |
| CYβ | −0.393 (flaps 0), −0.304 (30°) | table of β and flaps |
| CYδa | 0 | |
| CYδr | 0.187 | |
| CYp | −0.075…−0.145 (flaps 0) | α and flaps |
| CYr | 0.214…0.267 (flaps 0) | α and flaps |
| Clβ | −0.0923 | |
| Clp | −0.484 | |
| Clr | 0.0798…0.1869 (flaps 0) | α and flaps |
| Clδa | 0.229 | left aileron only |
| Clδr | 0.0147 | |
| Cm0 | 0.1 | |
| Cmα | −1.8 | |
| Cmq | −12.4 | |
| Cmα̇ | −7.27 | |
| Cmδe | −1.122 | dynamic pressure with propeller slipstream |
| ΔCm of flaps | −0.0654 / −0.0981 / −0.1140 | 10° / 20° / 30° |
| Cnβ | 0.0587 | |
| Cnp | −0.0278 | |
| Cnr | −0.0937 | |
| Cnδa | −0.0053 | left aileron only |
| Cnδr | −0.043 | dynamic pressure with propeller slipstream |

### 1.10. How `c172x.xml` differs

A JSBSim test model (`INSTALL` says: do not install it in FlightGear). Differences from the C172P:

| What | C172P | C172X |
|---|---|---|
| Span | 35.8 ft | 36.0 ft (10.973 m) |
| `vtailarm` | 0 | 15.7 ft |
| Empty weight | 1500 lb | 1454 lb (659.5 kg) |
| Inertia | 948 / 1346 / 1967 | the same |
| Loading | pilot 180 | pilot 190, second pilot 140, passengers 130 and 106 (x = 60), baggage 120, "PesticideBomb" 80 lb at y = 144 in |
| Nose strut | z −19.5; damping 600 | z −20.0; damping 500, on rebound 2000 |
| Main struts | y ±43; z −15.5; damping 1600 | y ±50.25; z −18.46; damping **160**, on rebound 320 |
| Rolling friction | 0.02 | 0.022 |
| Wingtips, stiffness | 20,000 | 10,000 lb/ft |
| Propeller `sense` | 1 | **−1** |
| `p_factor` | 5 | 10 |
| Tanks | 185 lb, x = 56 | 130 lb, x = 48, radius 29.4 in |
| Elevator actuator | direct | lag 60 rad/s, bias 0.002, free play 0.05, limit ±0.34 rad |
| Aileron actuators | direct | rate limit 1.57 rad/s, free play 0.005 |
| Ailerons in the formulas | left | "effective" = (left − right) / 2 |
| kCLge at h/b = 0.4 | 1.055 | 1.028 |
| CLDf at 10° | 0.20 | 0.25 |
| CLδe | 0.43 | 0.347 |
| CD0 | 0.027 | 0.032 |
| CDwbh table | 4 digits | the same values with higher precision |
| CYβ | table with flaps | −0.108 at 0.349 rad (−0.3095 per radian), without flaps |
| CYδa | 0 | −0.05 |
| CYδr | 0.187 | 0.098 |
| CYp | table | −0.037 |
| CYr | table | 0.21 |
| Clβ | −0.0322 at 0.349 | −0.0311 (−0.0891 per radian) |
| Clp | −0.484 | −0.47 |
| Clr | table with flaps | 0.08 at α = 0; 0.19 at α = 0.094 |
| Clδa | 0.229 | 0.23 |
| Cmα̇ | −7.27 | −5.2 |
| Cmδe | −1.122, with slipstream | −1.28, without slipstream |
| ΔCm of flaps | −0.0654 / −0.0981 / −0.1140 | −0.03 / −0.05 / −0.06 |
| Cnβ | 0.0205 at 0.349 | 0.0227 (0.0650 per radian) |
| Cnp | −0.0278 | −0.03 |
| Cnr | −0.0937 | −0.099 |
| Cnδa | −0.0053 | **+0.0053** |
| Cnδr | −0.043, with slipstream | −0.043, without slipstream |

The damping of the main struts differs by a factor of ten (1600 against 160).

The same in both files: the `CLwbh` table with hysteresis, the limits of α and of hysteresis, CLq, CLα̇, Cm0, Cmα, Cmq, Clδr, the drag increments from flaps, the drag coefficients from the elevator and sideslip, the engine and the propeller.

In the LIFT axis C172X has one more function, `aero/coefficient/CLalpha`: q · S · α · (a three-dimensional table of α in degrees, β in degrees and flaps −5…50°, with α and β from −10° to +10°). The table values run from 4.74 (α about −7°, β = 0, flaps 0…10°) to 3.78 (α = 10°, β = ±10°, flaps 50°). Since all functions of an axis are summed, it is added to `CLwbh`. Not verified: it looks like an example of a three-dimensional table left in the file, and because of it lift in C172X is counted twice. I did not copy the table (the file is under the GPL, and the project does not need it).

### 1.11. Estimates from these numbers (calculation, not in the sources)

- Stall speed at ground level at 1880 lb: 24.0 m/s (46.6 knots) without flaps, 21.5 m/s (41.9 knots) with flaps at 30°. At 2400 lb: 27.1 m/s (52.6 knots) and 24.3 m/s (47.3 knots).
- The ratio Cmα / CLα = −0.34: the longitudinal stability margin is about 34 % of the chord relative to the `AERORP` point. This is a lot for an aircraft like this.
- Trim in cruise: at α = 0.05 rad the elevator is almost at zero (Cm0 − 1.8 · 0.05 ≈ 0.01).
- Steady roll rate at full right deflection: p · b/(2V) = 0.229 · 0.2618 / 0.484 = 0.124; at V = 50 m/s this is about 65 °/s.
- Parked attitude: the nose wheel is 4 in lower than the mains with a wheelbase of 65 in; with the compression taken into account the nose is raised by about 2°.

## 2. How JSBSim computes piston engine power (`FGPiston`)

Source: `src/models/propulsion/FGPiston.cpp` and the class description in `FGPiston.h`. The description names the authors (Jon Berndt, Dave Luff, David Megginson, Ron Jensen) and a book: Taylor, "The Internal Combustion Engine in Theory and Practice". Below is a retelling.

Order of calculation per step: rpm is taken from the propeller → start → intake pressure → air flow → fuel flow → power → temperatures and oil pressure → power is passed to the propeller.

**Mean piston speed.** S = rpm · stroke / 360 (stroke in inches, the result in feet per second).

**Intake manifold pressure.** The intake is represented as a divider of three "resistances":

- MAP_target = p_inlet · Ze / (Ze + Z_box + Z_throttle);
- Ze = S_lim / S — the "resistance" of the engine, S_lim = 100 ft/s by default;
- Z_throttle = (1 − throttle)² · Z_thr0;
- p_inlet = p_atm + (p_total − p_atm) · ram pressure coefficient.

Two constants are fitted at load time:

- Z_box — so that at full throttle, `maxrpm` and standard pressure the result is `maxmp`;
- Z_thr0 — so that with the throttle closed and `idlerpm` the result is `minmp`.

The actual pressure catches up with the target with a first-order lag (`man-press-lag`, 1 s by default).

**Effect of altitude.** There is no separate altitude correction. The intake pressure is proportional to the outside pressure, the intake air density = MAP / (R · T_outside), R = 287.3. Power falls with pressure and rises with cold.

**Air flow.**

- Volume flow = displacement · (rpm / 60) / 2 · η_vol · k.
- k is a correction for the difference between intake and exhaust pressure (Taylor, formula 6-10): k = (γ − 1)/γ + (ε − p_atm/MAP) / (γ · (ε − 1)), γ = 1.3, ε is the compression ratio, the ratio p_atm/MAP is capped above at the value ε.
- Mass flow = volume flow · intake density.

**Fuel flow.**

- Fuel excess coefficient φ = 1.3 · mixture · (101,325 / p_atm). The mixture is from 0 to 1.
- Fuel flow = air flow · φ / 14.7.
- With mixture 1 at ground level the fuel/air ratio is 0.0884 (air/fuel 11.3).

**Power.**

- Indicated power, hp = (fuel flow, lb/h / ISFC) · ME · (magneto correction) − static friction.
- ISFC is the `bsfc` value from the file. If `bsfc` is not given, ISFC is fitted so that at `maxmp` and `maxrpm` the result is `maxhp`.
- ME is the "mixture efficiency", a table against the fuel/air ratio: 0 at 0.050; 0.84 at 0.063; 0.93 at 0.069; 1.0 from 0.078 to 0.088; 0.93 at 0.101; 0.72 at 0.115; 0 at 0.125.
- Losses: pumping PMEP = (MAP − p_atm) · η_vol (negative with a partly closed throttle); friction FMEP = −(18,400 · S in m/s + 46,500) Pa (the code refers to Lumley, "Engines: An Introduction", fig. 4.4).
- Loss power, hp = (PMEP + FMEP) · displacement in m³ · rpm / (cycles · 22,371). The number 22,371 = ½ · 60 · 745.7.
- Result: shaft power = indicated + loss power − boost losses.

**Other.**

- The engine stalls if rpm falls below 80 % of `idlerpm`, there is no spark or fuel, or the indicated power is less than 0.125 hp.
- Starter: the torque falls linearly from full to zero at the starter rpm (2 · `idlerpm` by default); the full torque by default is 40 % of the `maxhp` number.
- On one magneto the power is multiplied by (1 − `sparkfaildrop`).

**Recalculation for `eng_io320` (not verified by a run).** I substituted the file numbers and the default values into these formulas:

| Mode | MAP, inHg | Flow, lb/h | Shaft power, hp |
|---|---|---|---|
| Ground, 2700 rpm, full throttle, mixture 1 | 28.50 | 81.6 | **≈ 216** |
| Ground, 2300 rpm, full throttle | 28.70 | 70.1 | ≈ 190 |
| 8000 ft, 2700 rpm, mixture leaned by pressure | 21.17 | 64.2 | ≈ 162 |
| 8000 ft, 2700 rpm, mixture 1 (over-rich) | 21.17 | 86.4 | ≈ 111 |
| Ground, 600 rpm, throttle closed | 9.43 | 4.7 | ≈ 8 |

It turns out that `maxhp` = 160 is not a limit. With `bsfc` = 0.32 the formulas give about 216 hp at ground level. If `bsfc` were removed from the file, the auto-fit would give ISFC ≈ 0.418 and exactly 160 hp. Perhaps this is why the propeller `C_POWER` table is raised by 0.008. The conclusion comes from reading the formulas; it must be confirmed by a JSBSim run before relying on it.

## 3. How JSBSim computes the propeller (`FGPropeller`)

Source: `src/models/propulsion/FGPropeller.cpp`, description in `FGPropeller.h`. The code refers to: Stevens & Lewis, "Aircraft Control and Simulation", formula 8.2-1 (local velocity); McCormick, "Aerodynamics, Aeronautics, and Flight Mechanics", formula 6.15 (induced velocity).

**Inputs.** Engine power P_eng; density ρ; local airspeed at the propeller point (including the rotation of the aircraft); n — revolutions per second; D — diameter.

**Advance ratio.** J = V_ax / (n · D), where V_ax is the velocity component along the propeller axis.

**Thrust.** T = CT(J) · ρ · n² · D⁴. CT is multiplied by the optional multiplier `ct_factor` and by the `CT_MACH` correction for the blade tip Mach number (the square root of the sum of squares of the tangential and axial speed, divided by the speed of sound).

**Required power.** P_req = CP(J) · ρ · n³ · D⁵, with the multiplier `cp_factor` and the `CP_MACH` correction.

**Balance of engine and propeller rpm.**

- Excess torque = (P_eng − P_req) / ω, ω = 2π · n.
- Angular acceleration = excess torque / the propeller Ixx.
- The rpm is integrated with an explicit step and cannot become negative.
- Only the inertia of the propeller is taken into account (`ixx` from the propeller file); there is no separate crankshaft inertia.
- The engine gets its rpm from the propeller at the start of the next step.

**Induced velocity** (momentum theory): V_ind = ½ · (−V + √(V·|V| + 2T / (ρ · A))), A is the disk area. Available as the property `propulsion/engine/prop-induced-velocity_fps`.

**P-factor.** It is modeled by shifting the point of application of thrust:

- angle of attack on the disk: the angle between the propeller axis and the flow, including the induced velocity, atan(V_cross / (V_ax + V_ind));
- shift along Y = `sense` · `p_factor` · angle · (share of the vertical component of the cross flow);
- shift along Z = `sense` · `p_factor` · angle · (share of the lateral component).

The position is given in inches, so `p_factor` is in essence inches of shift per radian of angle of attack. With `p_factor` = 5 and an angle of 0.2 rad the thrust shifts by 1 in. With a positive angle of attack and clockwise rotation the thrust goes to the right, and the aircraft is pulled to the left.

Calculation: at a thrust of 450 lb and a shift of 1 in the yaw moment is 37.5 lb·ft (51 N·m). This is small.

**Reaction torque.** A roll moment of −`sense` · P_eng / ω acts on the aircraft, that is, the engine torque against the rotation of the propeller. Calculation: 160 hp at 2700 rpm is 311 lb·ft (422 N·m).

**Gyroscopic moment.** The angular momentum of the propeller is Ixx · ω along the axis; the moment = the angular velocity of the aircraft × the angular momentum. `FGPropeller.h` says outright that historically the sign was wrong, and the correct one is enabled by a `version` attribute greater than 1.0 on the `<propeller>` element. `prop_75in2f.xml` has no such attribute, so the gyroscopic moment is computed with the old, wrong sign.

**What is not in the model.** Slipstream swirl (side blast on the fin), asymmetry of the slipstream on the wing, the effect of the slipstream on lift. The only link between the slipstream and aerodynamics in the C172P is the dynamic pressure with slipstream in `Cmde` and `Cndr`.

**Recalculation of the engine and propeller balance at ground level at full throttle (not verified by a run):**

| Speed, knots | rpm | J | Thrust, lb (N) | Power, hp |
|---|---|---|---|---|
| 0 | 2538 | 0 | 474 (2107) | 206 |
| 40 | 2509 | 0.26 | 453 (2015) | 204 |
| 60 | 2617 | 0.37 | 480 (2136) | 211 |
| 80 | 2757 | 0.47 | 512 (2278) | 220 |
| 100 | 2854 | 0.57 | 519 (2310) | 226 |
| 120 | 2932 | 0.66 | 499 (2218) | 231 |

The rpm comes out above the allowed 2700 already at 80 knots, and the thrust does not fall with speed up to 100 knots. This is a consequence of the overstated power from section 2 and the shape of the propeller tables. A real 172P has a static rpm of 2300–2420 (this is from memory, not from the files). For our project the engine and propeller must be calibrated against the operating manual, not carried over as is from these tables.

## 4. YASim (FlightGear)

Sources: `README.yasim` and reading `Airplane.cpp`, `Surface.cpp`. The author of YASim is Andy Ross (2001).

**Idea.** The aircraft author does not set aerodynamic coefficients. He describes the geometry and two reference points of performance, and the solver fits the coefficients so that the model hits these points.

**What is set.**

- Geometry in meters, axes: X forward, Y left, Z up.
- `fuselage` — a tube (two ends, width, taper).
- `wing`, `hstab`, `vstab`, `mstab` — root position, length, chord, taper, sweep, dihedral, incidence angle, twist, airfoil camber (`camber`), induced drag multiplier (`idrag`).
- `stall` — stall angle, stall "width" (softness), peak height.
- `flap0`, `flap1`, `slat`, `spoiler` — where they are placed and the lift and drag multipliers.
- Masses: empty weight, tanks, loads, ballast.
- Engine and propeller. The propeller is set not by tables but by points: radius, moment of inertia, cruise speed, rpm, power and altitude of best efficiency, takeoff power and rpm.
- `approach`: approach speed (knots), angle of attack (degrees), fuel fraction, control and throttle positions (flaps extended, and so on).
- `cruise`: cruise speed (knots), altitude (feet), fuel fraction, throttle position.

**How the model is built.** Each wing is cut into many small surfaces. Each surface computes a force from the local flow velocity (including the rotation of the aircraft): lift is proportional to the normal component of the flow, plus an increment from camber, a smooth transition past the stall to a flat-plate regime, multipliers from flaps, drag and induced drag, all multiplied by ½ρV² and the area. Mass is distributed over the fuselage and surfaces, and the inertia tensor is obtained from this distribution rather than set (about inertia — from memory, `RigidBody.cpp` was not read in this session).

**The solver** (`solveAirplane`). There are five unknowns and five conditions:

| Unknown | Condition |
|---|---|
| overall drag multiplier (for all surfaces, the fuselage, the gear) | in cruise thrust equals drag |
| angle of attack in cruise | in cruise lift equals weight |
| stabilizer incidence angle | in cruise the pitch moment is zero |
| wing lift multiplier | on approach, at the given speed and angle of attack, lift equals weight |
| elevator on approach | on approach the pitch moment is zero |

It is solved by iterations. First the two multipliers are fitted roughly, then the angles by finite differences (a perturbation of one arc minute). The solution is rejected with a message if the multipliers go outside reasonable limits, the angle of attack in cruise or the stabilizer angle is above 10°, the elevator is not enough, drag is greater than thrust, or the iterations did not converge.

**Consequence.** The approach speed and the cruise speed are hit exactly. Everything else (stability, damping, stall, control effectiveness) follows from the geometry and crude per-element formulas. Stability derivatives do not appear in the output.

**Documentation.** `README.yasim` (link in section 0) describes all elements of the file. The wiki https://wiki.flightgear.org/YASim did not open in this session (403).

**License.** GPL version 2 or later (the SPDX mark `GPL-2.0-or-later` in `Airplane.cpp`, `Propeller.cpp`; the FlightGear file `LICENSE.md` is GPL v2). Do not carry YASim code or aircraft files into our project. The idea (geometry plus two reference points plus fitting of multipliers) can be used; ideas are not protected by a license.

## 5. Aeromatic (JSBSim model generator)

Sources: the web form https://jsbsim.sourceforge.net/aeromatic2.html (version 0.96) and the code `utils/aeromatic++/` (LGPL 2.1; authors David Culp, Erik Hofman).

**What it is.** A form or a program: you enter the aircraft type, takeoff weight, length, span, optionally the wing area and chord, tail areas and arms, inertia, gear type, number and type of engines. The output is three JSBSim files: aircraft, engine, propeller. Whatever is not set is estimated.

**How it is estimated.**

1. From tables of "typical values" for the aircraft class. For the "light single-engine" class (`AeroLightGA.cpp`, the second column of the tables):

| Quantity | Value |
|---|---|
| Wing loading | 14 lb/ft² |
| Aspect ratio | 5.5 |
| Empty weight / takeoff weight | 0.62 |
| Horizontal tail area / wing area | 0.16 |
| Horizontal tail arm / length | 0.52 |
| Vertical tail area / wing area | 0.10 |
| CLα | 5.0 |
| CL0 | 0.25 |
| CLmax | 1.40 |
| CD0 | 0.024 |
| K (induced drag) | 0.040 |
| Cmα | −0.5 |
| Cmδe | −1.1 |
| Cmq | −12.0 |
| Cmα̇ | −7.0 |
| Clδa | 0.17 |
| Cnδa | −0.010 |
| CLδe | 0.2 |
| CD from the elevator | 0.04 |
| CD from sideslip | 0.2 |
| CYβ | −1.0 |
| Clβ | −0.1 |
| Clp | −0.4 |
| Clr | 0.15 |
| Clδr | 0.01 |
| Cnβ | 0.12 |
| Cnr | −0.15 |
| Cnδr | −0.10 (for an aircraft without engines −0.03) |
| Radii of gyration after Roskam (x, y, z) | 0.27; 0.36; 0.42 |

2. Inertia — "Roskam formulas" (as written in `Aircraft.cpp`): I = m · (R · characteristic size / 2)², where the size is the span for Ixx, the length for Iyy, the mean of span and length for Izz; m is the empty mass. A check on the C172 (calculation, the length 27.2 ft is taken from memory): the result is 1088 / 1117 / 2038 slug·ft² against 948 / 1346 / 1967 in `c172p.xml`.

3. If the wing geometry is given in detail (`Systems/Controls.cpp`), the table values are replaced by a calculation:

- lift slope of a straight wing: CLα = π · AR · cos²(Γ) / (1 + √(1 + (AR²/4) · (tan²(χ) + 1 − M²))), Γ is the dihedral, χ is the sweep. Check (calculation): for an aspect ratio of 7.366 with no sweep this gives 4.80 per radian for the wing alone;
- CLα of the aircraft = CLα of the wing + CLα of the tail · (S_ht / S) · (1 − dε/dα);
- CLmax = 2 · W / (ρ · S · V_stall²), if the stall speed is given;
- the Oswald efficiency — after the work of Scholz and Niță (2012);
- CLq = 2 · η_ht · V_ht · CLα_ht, where V_ht = l_ht · S_ht / (c · S);
- CLα̇ = CLq · dε/dα;
- Cmα = CLα_wing · (CG offset / c) − V_ht · CLα_ht · (1 − dε/dα) + the fuselage contribution;
- Cmq = −CLq · l_ht / c; Cmα̇ = −CLα̇ · l_ht / c;
- CYβ = −η_vt · (S_vt / S) · CLα_vt · (1 − dσ/dβ); CYr = −2 · (l_vt / b) · CYβ;
- Cnβ = η_vt · V_vt · CLα_vt, where V_vt = S_vt · l_vt / (b · S); Cnr = −2 · η_vt · V_vt · CLα_vt · (l_vt / b) − (a correction from the wing CL² and CD0);
- Clp = −(CLα / 12) · (1 + 3λ) / (1 + λ) for the wing plus the tail contributions, λ is the taper ratio;
- control effectiveness — by thin airfoil theory from the relative chord of the control surface.

   The sources in the code comments: lectures by Stengel (Princeton), the Flight Dynamics course (aerostudents.com), the code of Mark Peters for the MPX-5 (Purdue AAE451).

4. Propeller: the CT and CP tables are computed by blade element theory with momentum theory (the code refers to Rwigema, ICAS 2010, paper 434). The propeller inertia is obtained by summing the masses of the blade elements.

**Assessment for us.** Aeromatic is good as a check of orders of magnitude. For the C172 it is better to take the numbers from section 1: they are fitted to a specific aircraft.

## 6. Oddities and traps

1. **Engine power.** By the formulas `eng_io320` gives about 216 hp at ground level, not 160 (section 2). Not verified by a run.
2. **Rpm and thrust.** The balance of engine and propeller by the formulas gives a static rpm of about 2540 and exceeds 2700 in flight (section 3). Not verified by a run.
3. **Asymmetric roll in C172P.** The formulas include only the left aileron, and it travels 20° up and 15° down. Full roll to the left is a third stronger than to the right (Cl 0.080 against 0.060). In C172X this is fixed with an "effective" aileron.
4. **The sign of Cnδa** is opposite in the two files: −0.0053 in C172P (in a roll to the right the nose is pushed to the left), +0.0053 in C172X.
5. **The error in kCLge** at h/b = 0.4 (1.055 instead of 1.028).
6. **Ground effect is strong**: right at the ground lift is +20 %, drag from angle of attack and flaps is −52 %. The multiplier is not applied to CD0.
7. **Past the stall the model does not work.** At α above 20.6° lift freezes at 1.15, and drag from α falls (0.178 at 16° → 0.110 at 20°) and also freezes. At α below −5° lift freezes at −0.22. There is no spin, no wing drop, no reversed flow.
8. **Stall hysteresis** engages only after 20.6° and holds the lower curve until the angle of attack falls below 5.2°. An ordinary stall at 16° goes along the upper curve without hysteresis.
9. **Flaps** do not change the stall angle or the slope of the curve, they only add constant ΔCL, ΔCD, ΔCm. Full extension takes 4 s.
10. **The gyroscopic moment of the propeller** is computed with a historically wrong sign (there is no `version` attribute).
11. **The propeller `sense`** is 1 in C172P and −1 in C172X; `p_factor` is 5 and 10.
12. **`vtailarm` = 0** in C172P.
13. **The products of inertia are zero** (Ixz = 0).
14. **The C172P tanks** of 185 lb each are larger than the real ones.
15. **The damping of the main struts** differs by a factor of ten between the two files.
16. **A jump in the propeller CT table** between J = 1.1 and 1.2.
17. **Licenses.** `c172p.xml` has no explicit license, with a "not for sale" note; `c172x.xml` is under the GPL; YASim is under the GPL.
