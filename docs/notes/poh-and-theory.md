# POH, textbooks and theory: numbers and formulas for the flight core

Collected: 2026-11-16. Reference aircraft: a light single-engine trainer of the Cessna 172 class.

Reliability marks on every number (the letters V, S, M, C replace the Russian marks of the original):

- **[V]** — verified against the source: the document was downloaded and read in this session.
- **[S]** — secondary source: a retelling, a lecture, a forum, a fragment of a search result.
- **[M]** — from memory, the primary source was not opened in this session. Re-check before writing into the aircraft JSON.
- **[C]** — my calculation from numbers marked [V]; the formula is given next to it.

Source text was not copied, only numbers and formulas are recorded.

---

## A. Cessna 172: validation targets

### A0. Sources

| Code | Document | Link |
|---|---|---|
| POH-S | Cessna 172S Information Manual, a copy of the POH/AFM at revision 5 of 19.07.2004 (P/N 172SPHUS05), engine IO-360-L2A | https://www.befa.org/wp-content/uploads/2019/12/POH-Cessna-172S.pdf |
| POH-S-G1000 | Cessna 172S NAV III Information Manual (172SIMAUS, revision 3 of 12.10.2006) | https://umaine.edu/flyingclub/wp-content/uploads/sites/382/2016/10/CessnaAIM_172SNAVIII_SkyhawkSP172SIMAUS.pdf |
| TAR-NZ | CAA New Zealand, Type Acceptance Report TAR 96/15 Rev. 3 (28.09.2018), refers to FAA TCDS 3A12 revision 84 of 29.07.2015 | https://avsec.govt.nz/assets/aircraft/type-acceptance-reports/cessna-172-series.pdf |
| TM-80163 | Suit, Cannaday. NASA TM-80163 (1979): C172 stability derivatives from NASA Langley flight tests | https://ntrs.nasa.gov/api/citations/19800001985/downloads/19800001985.pdf |
| KU-172M | Clarke, Shane, Roskam, Rummer. Report KU-FRL-407-7 under NASA grant NSG-4019 (April 1982), flight tests of Cessna 172M N12800 | https://ntrs.nasa.gov/api/citations/19820015371/downloads/19820015371.pdf |
| FAR-23.157 | 14 CFR §23.157 Rate of roll (the wording before the 2017 rewrite of Part 23) | https://www.risingup.com/fars/info/part23-157-FAR.shtml |

The FAA TCDS 3A12 itself could not be opened directly (the FAA DRS site serves the document only through an interactive interface). The TCDS numbers were taken through TAR-NZ and are marked [S]. Everything marked POH-S refers to the **172S model, takeoff weight 2550 lb**.

### A1. Weights, geometry, powerplant (172S)

| Parameter | Value | SI | Source |
|---|---|---|---|
| Maximum takeoff weight | 2550 lb | 1156.7 kg | [V] POH-S, p. ii; [S] TAR-NZ |
| Maximum ramp weight | 2558 lb | 1160.3 kg | [V] POH-S, p. ii |
| Maximum landing weight | 2550 lb | 1156.7 kg | [V] POH-S, p. ii |
| Standard empty weight | 1663 lb | 754.3 kg | [V] POH-S, p. ii |
| MTOW of the 172R model | 2450 lb | 1111.3 kg | [S] TAR-NZ |
| MTOW in the Utility category (172S) | 2200 lb | 997.9 kg | [V] POH-S, sec. 2 |
| Wing area | 174 ft² | 16.165 m² | [V] POH-S, fig. 1-1, note 4 |
| Wingspan (with strobe lights) | 36 ft 1 in | 11.00 m | [V] POH-S, fig. 1-1 |
| Aspect ratio | 7.47 | — | [V] TM-80163, table I |
| Mean geometric chord | 1.49 m (4.9 ft) | 1.49 m | [V] TM-80163, table I; KU-172M, table 6.2 |
| Fuselage length | 8.2 m | 8.2 m | [V] TM-80163, table I |
| Landing gear wheelbase | 65 in | 1.651 m | [V] POH-S, fig. 1-1, note 2 |
| Propeller ground clearance | 11¼ in | 0.286 m | [V] POH-S, fig. 1-1, note 3 |
| Minimum turning radius | 27 ft 5½ in | 8.37 m | [V] POH-S, fig. 1-1, note 5 |
| Wing loading | 14.7 lb/ft² | 71.8 kg/m² | [V] POH-S, p. iii |
| Engine | Lycoming IO-360-L2A, 180 hp at 2700 rpm | 134.2 kW | [V] POH-S, sec. 1 |
| Engine of the 172R | the same IO-360-L2A, 160 hp at 2500 rpm | 119.3 kW | [M] |
| Static rpm at full throttle | 2300–2400 rpm | — | [V] POH-S, sec. 2 |
| Propeller | McCauley 1A170E/JHA7660, 2 blades, fixed pitch | — | [V] POH-S, sec. 1 |
| Propeller diameter | 76 in (minimum 75 in) | 1.930 m | [V] POH-S, sec. 2 |
| Propeller pitch | 60 in — from the designation "7660" (diameter 76, pitch 60 at 0.75R) | 1.524 m | [M] McCauley designation convention; the POH does not give the pitch |
| Propeller of the 172R | McCauley 1C235/LFA7570 (diameter 75 in, pitch 70 in from the designation) | — | [S] TAR-NZ; decoding [M] |
| Fuel | 56 gal total, 53 gal usable | 212 / 201 L | [V] POH-S, p. ii–iii |
| Landing gear | tricycle, main legs are tubular spring steel, the nose leg has an air-oil shock absorber, disc brakes on the main wheels | — | [V] POH-S, sec. 7 |

Moments of inertia: see section B1, the sources disagree.

### A2. Speeds (172S, 2550 lb)

| Parameter | KIAS | KCAS | Source |
|---|---|---|---|
| Stall, flaps up, power off (Vs1) | 48 | 53 | [V] POH-S, fig. 5-3 |
| Stall, flaps 10° | 42–43 | 50–51 | [V] POH-S, fig. 5-3 (aft / forward CG) |
| Stall, flaps 30° (Vs0) | 40 | 48 | [V] POH-S, fig. 5-3 |
| Stall in a 30° / 45° / 60° bank, flaps up | 52 / 57 / 68 | 57 / 63 / 75 | [V] POH-S, fig. 5-3 |
| Nose wheel lift-off, normal takeoff | 55 | — | [V] POH-S, sec. 4, Normal Takeoff |
| Lift-off, short-field takeoff (flaps 10°) | 51 | — | [V] POH-S, fig. 5-5 |
| Speed at 50 ft, short field | 56 | — | [V] POH-S, fig. 5-5 |
| Vx, sea level | 62 | — | [V] POH-S, sec. 4 |
| Vx, 10 000 ft | 67 | — | [V] POH-S, sec. 4 |
| Vy, sea level | 74 | — | [V] POH-S, sec. 4 and fig. 5-6 |
| Vy, 10 000 ft | 72 | — | [V] POH-S, sec. 4 |
| Normal climb | 75–85 (sea level), 70–80 (10 000 ft) | — | [V] POH-S, sec. 4 |
| Best glide | 68 | — | [V] POH-S, fig. 3-1 |
| Approach, flaps up | 65–75 | — | [V] POH-S, sec. 4 |
| Approach, flaps 30° | 60–70 | — | [V] POH-S, sec. 4 |
| Short-field approach, flaps 30° | 61 | — | [V] POH-S, sec. 4 and fig. 5-11 |
| Go-around, flaps 20° | 60 | — | [V] POH-S, sec. 4 |
| Va at 2550 / 2200 / 1900 lb | 105 / 98 / 90 | 102 / 95 / 88 | [V] POH-S, fig. 2-1 |
| Vfe, flaps 10° | 110 | 107 | [V] POH-S, fig. 2-1 |
| Vfe, flaps 10–30° | 85 | 85 | [V] POH-S, fig. 2-1 |
| Vno | 129 | 126 | [V] POH-S, fig. 2-1 |
| Vne | 163 | 160 | [V] POH-S, fig. 2-1 |
| Maximum level speed, sea level | 126 kt | — | [V] POH-S, p. ii (with wheel fairings) |
| Maximum demonstrated crosswind | 15 kt (not a limit) | — | [V] POH-S, sec. 4 and fig. 5-4 |

Also [V] POH-S: the stall warning sounds 5–10 kt before the stall; the altitude loss in a stall recovery is up to 230 ft; the white arc of the airspeed indicator is 40–85 KIAS.

Calculated CLmax from the stall speeds [C], CL = 2W / (ρ₀·V²·S), V in CAS:

- clean wing, 53 KCAS: **CLmax ≈ 1.54**;
- flaps 30°, 48 KCAS: **CLmax ≈ 1.88**.

The numbers are for power off, for the whole aircraft (including the trim load on the tail).

### A3. Flaps and load factors (172S)

| Parameter | Value | Source |
|---|---|---|
| Flap type | single-slotted, electric drive | [V] POH-S, sec. 7 |
| Positions | 0° / 10° / 20° / 30° (detents at 10° and 20°) | [V] POH-S, sec. 7 |
| Takeoff | 0–10°; more than 10° is not approved for takeoff | [V] POH-S, sec. 4 |
| Effect of flaps 10° on takeoff | the ground roll and the distance to 50 ft are shorter by about 10% | [V] POH-S, sec. 4 |
| Load factor Normal (2550 lb), flaps up | +3.8 g / −1.52 g | [V] POH-S, sec. 2 |
| Load factor Normal, flaps down | +3.0 g | [V] POH-S, sec. 2 |
| Load factor Utility (2200 lb), flaps up | +4.4 g / −1.76 g | [V] POH-S, sec. 2 |
| Load factor Utility, flaps down | +3.0 g | [V] POH-S, sec. 2 |
| Design (ultimate) load factors | 150% of the limit load factors | [V] POH-S, sec. 2 |

### A4. Takeoff (172S, 2550 lb, flaps 10°, short-field technique, hard dry level runway, calm)

[V] POH-S, fig. 5-5, sheet 1. Format "ground roll / to a height of 50 ft", feet.

| Pressure altitude | 0 °C | 10 °C | 20 °C | 30 °C | 40 °C |
|---|---|---|---|---|---|
| Sea level | 860 / 1465 | 925 / 1575 | 995 / 1690 | 1070 / 1810 | 1150 / 1945 |
| 1000 ft | 940 / 1600 | 1010 / 1720 | 1090 / 1850 | 1170 / 1990 | 1260 / 2135 |
| 2000 ft | 1025 / 1755 | 1110 / 1890 | 1195 / 2035 | 1285 / 2190 | 1380 / 2355 |
| 4000 ft | 1235 / 2120 | 1335 / 2295 | 1440 / 2480 | 1550 / 2685 | 1660 / 2880 |
| 8000 ft | 1820 / 3265 | 1970 / 3575 | 2120 / 3880 | 2280 / 4225 | 2450 / 4615 |

**Target for the test (sea level, ISA 15 °C, MTOW): ground roll 960 ft (293 m), to 50 ft — 1630 ft (497 m)** — [V] POH-S, p. ii; matches the interpolation of the table.

Corrections [V] POH-S, fig. 5-5, notes:

- headwind: minus 10% for every 9 kt;
- tailwind up to 10 kt: plus 10% for every 2 kt;
- dry grass: plus 15% of the ground roll.

Important: this is a brake-release takeoff at full throttle, lift-off at 51 KIAS, 56 KIAS at 50 ft. A normal takeoff with nose lift at 55 KIAS is longer; the POH has no table for it.

### A5. Climb (172S, 2550 lb, flaps up, full throttle)

[V] POH-S, fig. 5-6 (rate of climb, ft/min).

| Altitude | Speed, KIAS | −20 °C | 0 °C | 20 °C | 40 °C |
|---|---|---|---|---|---|
| Sea level | 74 | 855 | 785 | 710 | 645 |
| 2000 ft | 73 | 760 | 695 | 625 | 560 |
| 4000 ft | 73 | 685 | 620 | 555 | 495 |
| 6000 ft | 73 | 575 | 515 | 450 | 390 |
| 8000 ft | 72 | 465 | 405 | 345 | 285 |
| 10 000 ft | 72 | 360 | 300 | 240 | 180 |
| 12 000 ft | 72 | 255 | 195 | 135 | — |

At standard temperature [V] POH-S, fig. 5-7: sea level **730**, 2000 ft 655, 4000 ft 600, 6000 ft 505, 8000 ft 410, 10 000 ft 315, 12 000 ft 220 ft/min. Service ceiling 14 000 ft [V] POH-S, p. ii.

730 ft/min = 3.71 m/s. At 74 KIAS this is a climb angle of about 5.6° [C].

### A6. Cruise (172S, 2550 lb, standard temperature)

[V] POH-S, fig. 4-3 (summary table) and fig. 5-8.

| Altitude | 75% power, KTAS | 65%, KTAS | 55%, KTAS | Source |
|---|---|---|---|---|
| Sea level | 114 | 108 | 101 | fig. 4-3 |
| 4000 ft | 119 | 112 | 104 | fig. 4-3 |
| 8000 ft | 124 | 117 | 107 | fig. 4-3 |

Points from fig. 5-8 at standard temperature (rpm → % power → KTAS):

| Altitude | Rows |
|---|---|
| 2000 ft | 2550 → 77% → 118; 2500 → 73% → 115; 2400 → 64% → 110; 2300 → 57% → 104; 2200 → 50% → 97; 2100 → 44% → 90 |
| 4000 ft | 2600 → 77% → 120; 2550 → 73% → 117; 2500 → 69% → 115; 2400 → 61% → 109; 2300 → 54% → 102; 2200 → 48% → 96; 2100 → 42% → 89 |
| 6000 ft | 2650 → 77% → 122; 2600 → 73% → 119; 2500 → 65% → 114; 2400 → 57% → 108; 2300 → 51% → 101; 2200 → 45% → 94 |
| 8000 ft | 2700 → 77% → 124; 2650 → 72% → 122; 2600 → 68% → 119; 2500 → 61% → 112; 2400 → 54% → 106; 2300 → 48% → 99; 2200 → 43% → 92 |
| 10 000 ft | 2700 → 72% → 123; 2650 → 68% → 120; 2600 → 64% → 117; 2500 → 57% → 111; 2400 → 51% → 104; 2300 → 46% → 97 |
| 12 000 ft | 2650 → 64% → 119; 2600 → 61% → 116; 2500 → 54% → 109; 2400 → 49% → 102; 2300 → 44% → 95 |

Declared cruise: 124 kt at 75% and 8500 ft [V] POH-S, p. ii. The same page has a caveat: the speeds are for an aircraft with wheel fairings, which add about 2 kt.

These rows also give the link "rpm — power — speed — density" for tuning the propeller CT(J) and CP(J) curves.

### A7. Glide (172S)

[V] POH-S and POH-S-G1000, fig. 3-1 "Maximum Glide" (the graph was read from the page image): conditions are 68 KIAS, propeller windmilling, flaps up, calm. The line runs from zero to about **18 nautical miles from 12 000 ft**.

- Range: **1.5 nm per 1000 ft** of altitude.
- Lift-to-drag ratio [C]: 18 × 1852 m / (12 000 × 0.3048 m) ≈ **9.1 : 1**. The graph reading error is ±0.2 nm, that is 9.0–9.1.
- Glide angle about 6.3° [C], vertical speed at 68 KIAS near the ground about 750 ft/min [C].

The ratio includes the drag of the windmilling propeller. In the model, the "clean" airframe ratio without the propeller must be higher.

### A8. Landing (172S, 2550 lb, flaps 30°, power off, maximum braking, hard dry runway, calm, 61 KIAS at 50 ft)

[V] POH-S, fig. 5-11. Format "ground roll / from a height of 50 ft", feet.

| Pressure altitude | 0 °C | 10 °C | 20 °C | 30 °C | 40 °C |
|---|---|---|---|---|---|
| Sea level | 545 / 1290 | 565 / 1320 | 585 / 1350 | 605 / 1380 | 625 / 1415 |
| 2000 ft | 585 / 1355 | 610 / 1385 | 630 / 1420 | 650 / 1455 | 670 / 1490 |
| 4000 ft | 630 / 1425 | 655 / 1460 | 675 / 1495 | 700 / 1535 | 725 / 1570 |
| 8000 ft | 735 / 1585 | 760 / 1630 | 790 / 1670 | 815 / 1715 | 840 / 1755 |

**Target for the test (sea level, ISA): ground roll 575 ft (175 m), from 50 ft — 1335 ft (407 m)** — [V] POH-S, p. ii.

Corrections [V] POH-S, fig. 5-11: wind as for takeoff; dry grass — plus 45% of the ground roll; landing without flaps — approach speed plus 9 KIAS and distances longer by 35%.

Estimate of the average deceleration on the roll-out [C]: touchdown at about 50 kt (25.7 m/s), roll-out 175 m → a ≈ V²/2s ≈ 1.9 m/s² ≈ 0.19 g. This includes the brakes, rolling resistance and aerodynamic drag with flaps. The touchdown speed is my assumption, it is not in the POH.

### A9. Roll rate

**No direct reliable measurement of the "roll reversal time" or of the steady roll rate of the C172 was found in open sources.** The POH has no such data. What exists:

1. The regulatory minimum [V] FAR-23.157 (aircraft up to 6000 lb):
   - takeoff configuration: from a steady 30° bank, roll through 60° to a reverse 30° bank **in not more than 5 s** (flaps in the takeoff position, takeoff power, trimmed at 1.2·Vs1);
   - landing configuration: the same **in not more than 4 s** (flaps in the landing position, power for a 3° approach, trimmed at Vref).
   - This is an average rate of at least 12 °/s and 15 °/s. A real aircraft is noticeably faster.

2. NASA Langley flight tests on the C172 [V] TM-80163, table IX — time to damp the roll to half amplitude and the Dutch roll oscillations:

   | CL | Speed | Roll: t½, s | Roll time constant τ = t½/ln 2, s [C] | Dutch roll: period, s | Dutch roll: t½, s |
   |---|---|---|---|---|---|
   | 1.0 | 31.6 m/s (61 kt) | 0.16–0.17 | 0.23–0.25 | 4.26–4.37 | 1.50–1.60 |
   | 0.6 | 40.7 m/s (79 kt) | 0.12–0.13 | 0.18 | 3.40–3.42 | 1.50–1.52 |
   | 0.35 | 54.2 m/s (105 kt) | 0.092 | 0.13 | 2.60–2.61 | 1.34–1.38 |

   Spiral mode, same table: at CL = 1.0 it is unstable, doubling time 44–58 s; at CL = 0.6 and 0.35 it is stable, time to half from 42 to 255 s (the estimates are widely scattered).

   The table was recognised by OCR with shifted rows; I restored the "condition — number" correspondence. Before using it in a test, open the PDF, table IX.

3. Estimate of the steady roll rate by linear theory [C]: p = −(Clδa / Clp) · δa · 2V / b.
   - By Roskam (Clδa = 0.178 per radian of mean deflection, Clp = −0.47), mean aileron deflection (20° up + 15° down)/2 = 17.5°, V = 219 ft/s, b = 35.8 ft: about 80 °/s at 130 KTAS.
   - By TM-80163 (Clδa ≈ −0.10 per radian of the difference between the left and right aileron deflections, full difference 35°): about 44 °/s at 61 kt, 59 °/s at 79 kt, 81 °/s at 105 kt.
   - The linear estimate is too high: aileron effectiveness falls at large deflection angles, plus the control linkage is elastic. A reasonable target for the "full aileron" test: **40–60 °/s at 80–105 kt**, with a tolerance wider than usual. Aileron deflections of 20° up / 15° down are [S] the UIUC/FlightGear model; the sensor range in TM-80163 is from +16° to −20° [V].

---

## B. Textbook data

### B1. Cessna 172 by Roskam

An important caveat about editions. The task says "Roskam, Airplane Flight Dynamics and Automatic Flight Controls, Part I, Appendix B, Airplane A: Cessna 172". By the traces found:

- in the current DARcorporation edition (since 1995) Airplane A in appendix B is described as a small single-engine piston aircraft "such as the Cessna 182", three conditions (climb, cruise, approach), S = 174 ft², c̄ = 4.9 ft, b = 36.0 ft [S] — USP course, the file with table B1: https://edisciplinas.usp.br/mod/resource/view.php?id=3203994 (the file itself is behind authorisation, only a fragment is visible in search);
- the table for the **Cessna 172** specifically comes from earlier Roskam books (the 1979 edition; "Flight Dynamics of Rigid and Elastic Airplanes", 1972). It is reproduced in a post by David Lednicer in sci.aeronautics of 16.11.2000 [V]: https://groups.google.com/g/sci.aeronautics/c/69ECYNDKIJA and almost fully matches the linear C172 model of the UIUC project for FlightGear [V]: https://de3mirror.flightgear.org/fgdata/fgdata_2020_3/Aircraft-uiuc/models/cessna172/linear.html

The book itself could not be opened in this session, so everything below is [S] (the primary source is Roskam's book; check it when you buy it or find it in a library).

**Condition:** cruise, altitude 5000 ft, V = 219 ft/s (130 KTAS, 66.8 m/s), weight 2645 lb (1199.8 kg), CG at 25% MAC. CL₁ = 0.31, CD₁ = 0.031, CTx₁ = 0.031.

**Geometry and inertia:** S = 174 ft², b = 35.8 ft, c̄ = 4.9 ft; Ixx = 948, Iyy = 1346, Izz = 1967, Ixz = 0 slug·ft² (in SI: 1285, 1825, 2667, 0 kg·m²).

Longitudinal derivatives (per radian):

| Derivative | Value | | Derivative | Value |
|---|---|---|---|---|
| CLα | 4.6 | | Cmα | −0.89 |
| CLα̇ | 1.7 | | Cmα̇ | −5.2 |
| CLq | 3.9 | | Cmq | −12.4 |
| CLu | 0 | | Cmu | 0 |
| CLδe | 0.43 | | Cmδe | −1.28 |
| CDα | 0.13 | | CDδe | 0.06 |
| CDu | 0 | | CTxu | −0.093 |
| CmTu | 0 | | CmTα | 0 |

Lateral derivatives (per radian):

| Derivative | Value | | Derivative | Value | | Derivative | Value |
|---|---|---|---|---|---|---|---|
| CYβ | −0.31 | | Clβ | −0.089 | | Cnβ | 0.065 |
| CYp | −0.037 | | Clp | −0.47 | | Cnp | −0.03 |
| CYr | 0.21 | | Clr | 0.096 | | Cnr | −0.099 |
| CYδa | 0 | | Clδa | 0.178 | | Cnδa | −0.053 |
| CYδr | 0.187 | | Clδr | 0.0147 | | Cnδr | −0.0657 |

Differences of the UIUC model from Roskam's table [V]:

- CLα = 5.143 instead of 4.6 (a value from the LaRCsim code c172_aero.c, not from Roskam);
- CL0 = 0.31, Cm0 = −0.015, CD0 = 0.031, K = 0.054 (polar CD = CD0 + K·CL²) — added by the authors of the model;
- the signs of Clδa (−0.178) and Cnδa (+0.053) are reversed — a different sign convention for the aileron deflection;
- weight 2300 lb instead of 2645 lb with the same moments of inertia;
- control limits: elevator +28° / −23°, ailerons +20° / −15°, rudder ±16°.

**Airplane A = Cessna 182 from the 1995 edition, cruise [M]:** 5000 ft, 220.1 ft/s, 2650 lb, the same S, c̄ and moments of inertia 948 / 1346 / 1967; CL₁ = 0.307, CD₁ = 0.032, CD0 = 0.027, CLα = 4.41, CLα̇ = 1.7, CLq = 3.9, CLδe = 0.43, CDα = 0.121, Cmα = −0.613, Cmα̇ = −7.27, Cmq = −12.4, Cmδe = −1.122, Clβ = −0.0923, Clp = −0.484, Clr = 0.0798, Clδa = 0.229, Clδr = 0.0147, Cnβ = 0.0587, Cnp = −0.0278, Cnr = −0.0937, Cnδa = −0.0216, Cnδr = −0.0645, CYβ = −0.393, CYp = −0.075, CYr = 0.214, CYδr = 0.187. Written from memory, check against the book (table B1, p. 480–486).

### B2. Cessna 172 from flight tests (cross-check)

**Mass and inertia data from the manufacturer** — two independent reports give the same numbers:

| Parameter | TM-80163, table I [V] | KU-172M, table 6.2 [V] |
|---|---|---|
| Ixx | 1395 kg·m² | 1029 slug·ft² (= 1395 kg·m²) |
| Iyy | 1480 kg·m² | 1092 slug·ft² (= 1481 kg·m²) |
| Izz | 2563 kg·m² | 1891 slug·ft² (= 2564 kg·m²) |
| Ixz | 123 kg·m² | 0 |
| Mass | unreadable in the OCR | 2098 lb (951.6 kg), 65.21 slug |
| S, b, c̄ | 16.2 m², 11.0 m, 1.49 m | 174 ft², 35.8 ft, 4.9 ft |

In both tables the OCR shifted the values relative to the labels; the correspondence was restored from the agreement of the two reports. KU-172M says the inertias were taken from manufacturer data; the aircraft is a 1974 Cessna 172M, N12800, without a rear seat.

**Lateral derivatives from flight tests** [V] TM-80163, table X — a linear approximation of the maximum likelihood estimates for CL = 0.3 / 0.6 / 1.0 (per radian). The rows were restored from the OCR, check against the PDF before use:

| Derivative | CL = 0.3 | CL = 0.6 | CL = 1.0 |
|---|---|---|---|
| CYβ | −0.59 | −0.57 | −0.55 |
| CYp | −0.045 | −0.005 | 0.04 |
| CYr | 0.11 | 0.14 | 0.17 |
| Clβ | −0.078 | −0.070 | −0.058 |
| Clp | −0.47 | −0.45 | −0.41 |
| Clr | 0.07 | 0.095 | 0.13 |
| Clδr | 0.0058 | 0.007 | 0.0095 |
| Clδa | −0.11 | −0.102 | −0.09 |
| Cnβ | 0.048 | 0.042 | 0.033 |
| Cnp | −0.05 | −0.078 | −0.115 |
| Cnr | −0.10 | −0.11 | −0.125 |
| Cnδr | −0.053 | −0.058 | −0.063 |
| Cnδa | −0.003 | −0.004 | −0.005 |

In TM-80163 δa is the difference between the left and right aileron deflections, so Clδa in absolute value is about half of Roskam's (0.178 per radian of mean deflection), and the sign is reversed. Clp, Cnr, Cnδr, Clβ agree between Roskam and the flight tests within 10–20%.

### B3. Navion by Nelson (cross-check)

[V] Nelson, "Flight Stability and Automatic Control", 2nd ed., appendix B, table B.1 and fig. B.1 — a copy for the Iowa State course AERE 355: https://www.engineering.iastate.edu/~shermanp/AERE355/lectures/Nelson%20APPENDIX%20B.pdf . Nelson's primary source for the data is Teper, STI Technical Report 176-1 (1969).

**Condition:** sea level, M = 0.158 (176 ft/s) [M — the condition label was lost in the OCR]. Weight 2750 lb (1247 kg), CG at 29.5% MAC. Ixx = 1048, Iyy = 3000, Izz = 3530, Ixz = 0 slug·ft² (1421, 4067, 4786 kg·m²). Geometry [M]: S = 184 ft², b = 33.4 ft, c̄ = 5.7 ft.

| Longitudinal | Value | | Lateral | Value |
|---|---|---|---|---|
| CL | 0.41 | | CYβ | −0.564 |
| CD | 0.05 | | Clβ | −0.074 |
| CLα | 4.44 | | Cnβ | 0.071 (in the OCR "−0.071"; for a directionally stable aircraft the sign is positive [M]) |
| CDα | 0.33 | | Clp | −0.410 |
| Cmα | −0.683 | | Cnp | −0.0575 |
| CLα̇ | 0.0 (no data) | | Clr | 0.107 |
| Cmα̇ | −4.36 | | Cnr | −0.125 |
| CLq | 3.8 | | Clδa | −0.134 |
| Cmq | −9.96 | | Cnδa | −0.0035 |
| CLδe | 0.355 | | CYδr | 0.157 |
| Cmδe | −0.923 | | Clδr | 0.107 |
| | | | Cnδr | −0.072 |

In Nelson's table a zero means "no data", not a zero value.

### B4. Typical ranges for a light single-engine aircraft

A summary of three sets: C172 (Roskam), C172 (NASA flight tests), Navion (Nelson). It works as a "sanity corridor" for automatic tests of signs and orders of magnitude.

| Derivative | Range | Comment |
|---|---|---|
| CLα | 4.4–5.1 /rad | 4.6 Roskam, 4.44 Navion, 5.14 LaRCsim |
| CD0 | 0.027–0.035 | CD in cruise 0.031–0.032 at CL ≈ 0.31 |
| Cmα | −0.6…−0.9 | depends on the CG position |
| Cmq | −10…−12.4 | |
| Cmα̇ | −4.4…−7.3 | |
| CLq | 3.8–3.9 | |
| Cmδe | −0.9…−1.3 | |
| CYβ | −0.3…−0.6 | flight tests give a larger absolute value than Roskam |
| Clβ | −0.06…−0.09 | |
| Clp | −0.41…−0.48 | the most consistent number across all sources |
| Clr | 0.07–0.13 | grows with CL |
| Cnβ | 0.03–0.07 | |
| Cnp | −0.03…−0.12 | grows in absolute value with CL |
| Cnr | −0.09…−0.125 | |
| Cnδr | −0.05…−0.07 | |
| Clδa | 0.13–0.23 | per radian of mean aileron deflection |

### B5. Stevens & Lewis, "Aircraft Control and Simulation" — what the book gives

[M] — the book was not opened in this session, check the chapter and table numbers (3rd ed., 2016, Stevens, Lewis, Johnson).

- Chapter 1: kinematics and dynamics — a vector derivation of the rigid-body equations of motion, rotation matrices, Euler angles, **quaternion kinematics** (the equation q̇ = ½·q⊗ω and the trick for keeping the norm), Earth models (flat and rotating ellipsoidal), gravity.
- Chapter 2: aircraft modelling — axis systems (body, wind, stability), building aerodynamic coefficients from components, a summary table of flat-Earth equations in body axes (force, moment, kinematic and navigation equations), expanded moment equations with Ixz.
- Chapter 3: modelling tools — state space, numerical integration (4th-order Runge–Kutta with code), a **trim algorithm** by minimising a cost function with the simplex method, numerical linearisation. Two ready nonlinear models with tables: a simplified transport aircraft and the F-16.
- The book has no C172 data. Its value for us is the form of the equations, the trim solver and the linearisation for checking the motion modes.

---

## C. Formulas

### C1. ISA standard atmosphere, troposphere (0–11 km)

Source of the formulas and constants: ICAO Doc 7488 / ISO 2533:1975 [M — the standard was not opened; the constants are well known]. The table below is [C] — calculated by these formulas; the values match the published ISO 2533 tables for geopotential altitude.

Constants:

- T₀ = 288.15 K, p₀ = 101 325 Pa, ρ₀ = 1.225 kg/m³;
- lapse rate L = 0.0065 K/m;
- g₀ = 9.80665 m/s²;
- R = 287.05287 J/(kg·K);
- γ = 1.4.

Formulas (h is the geopotential altitude in metres):

- T = T₀ − L·h
- p = p₀ · (T / T₀)^(g₀ / (R·L)), exponent g₀/(R·L) = 5.25588
- ρ = p / (R·T) = ρ₀ · (T / T₀)^(g₀/(R·L) − 1), exponent 4.25588
- speed of sound a = √(γ·R·T)
- relative density σ = ρ / ρ₀

Rows for unit tests:

| h, m | T, K | p, Pa | ρ, kg/m³ | σ | a, m/s |
|---|---|---|---|---|---|
| 0 | 288.15 | 101325.0 | 1.22500 | 1.00000 | 340.29 |
| 500 | 284.90 | 95460.8 | 1.16727 | 0.95287 | 338.37 |
| 1000 | 281.65 | 89874.6 | 1.11164 | 0.90746 | 336.43 |
| 1500 | 278.40 | 84556.0 | 1.05807 | 0.86373 | 334.49 |
| 2000 | 275.15 | 79495.2 | 1.00649 | 0.82162 | 332.53 |
| 2500 | 271.90 | 74682.5 | 0.95686 | 0.78111 | 330.56 |
| 3000 | 268.65 | 70108.5 | 0.90912 | 0.74214 | 328.58 |
| 4000 | 262.15 | 61640.2 | 0.81913 | 0.66868 | 324.58 |
| 5000 | 255.65 | 54019.9 | 0.73612 | 0.60091 | 320.53 |

Test tolerance: 0.01 K, 1 Pa, 1·10⁻⁴ kg/m³. Geopotential and geometric altitude differ by 0.08% at 5 km (H = r·z/(r + z), r = 6 356 766 m) — for our task the difference can be ignored, but the table must be checked in geopotential altitude.

Relation of speeds at low Mach numbers: TAS = EAS / √σ; up to 130 kt and 3 km, CAS ≈ EAS with an error below 1 kt.

### C2. Altitude correction of piston engine power (Gagg–Farrar)

- Formula: **P / P₀ = σ − (1 − σ) / 7.55 = 1.132·σ − 0.132**. An equivalent form found in textbooks: (σ − 0.117) / 0.883. [M] — from memory, secondary sources: Gudmundsson, "General Aviation Aircraft Design", the chapter on piston engines; McCormick, "Aerodynamics, Aeronautics and Flight Mechanics".
- **The origin is not a NACA report.** It is an SAE paper: Gagg R. F., Farrar E. V., "Altitude Performance of Aircraft Engines Equipped with Gear-Driven Superchargers", SAE Technical Paper 340096, 1934, DOI 10.4271/340096 [V — the paper's card and abstract]: https://saemobilus.sae.org/papers/altitude-performance-aircraft-engines-equipped-gear-driven-superchargers-340096 . In the SAE card the surname is spelled **Farrar**; "Ferrar" is a common distortion. The full text is paid, the formula itself was not confirmed in open form in this session — the constants are marked [M].
- Meaning: power falls faster than density because friction losses do not decrease with altitude. Power goes to zero at σ ≈ 0.117 (about 16–17 km).
- Control points [C]: 2000 ft → 0.935; 4000 ft → 0.873; 8000 ft → 0.758; 10 000 ft → 0.704; 12 000 ft → 0.653.
- Check against POH-S, fig. 5-8 [C]: at 8000 ft full throttle at 2700 rpm gives 77% power — the formula gives 76%. At 12 000 ft the formula gives 65%, the POH at 2650 rpm gives 64%. The agreement is good.

### C3. Propeller: definitions

Standard definitions [M] (McCormick; the same notation in the UIUC propeller database). n is rev/s, D is the diameter, V is the airspeed.

- Advance ratio: J = V / (n·D)
- Thrust: T = CT · ρ · n² · D⁴
- Shaft power: P = CP · ρ · n³ · D⁵
- Torque: Q = CQ · ρ · n² · D⁵, with CP = 2π·CQ and P = 2π·n·Q
- Efficiency: η = T·V / P = J · CT / CP
- rpm balance: I_rot · dΩ/dt = Q_engine − Q_prop, Ω = 2π·n

Ideal propeller theory (momentum theory), for the slipstream [M]:

- induced velocity in the disc plane: w = ½·(−V + √(V² + 2T / (ρ·A))), A = π·D²/4;
- velocity in the fully developed slipstream: V + 2w;
- static thrust of an ideal propeller: T = (2·ρ·A·P²)^(1/3).

Control numbers for the C172S [C]: at 2700 rpm n = 45 rev/s, the blade tip speed π·n·D = 273 m/s (M ≈ 0.80); the torque at rated power Q = 134 226 W / 282.7 rad/s ≈ 475 N·m; at 124 KTAS and 2700 rpm J ≈ 0.73. The static rpm of 2300–2400 [V] gives a point for checking CP(0): the engine at full throttle near the ground must not spin the propeller above 2400 rpm on the spot.

### C4. Ground effect

All formulas are a factor φ on the induced drag: CDi(near the ground) = φ · CL² / (π·e·AR); h is the height of the wing above the ground, b is the wingspan.

| Model | Formula | Range | Reliability |
|---|---|---|---|
| McCormick | φ = (16·h/b)² / (1 + (16·h/b)²) | any h/b | [S] the formula is confirmed in search results: Phillips, Hunsaker, "Lifting-Line Predictions for Induced Drag and Lift in Ground Effect", Journal of Aircraft, 2013 (https://core.ac.uk/download/32571419.pdf — I got 403); it also says that the formula was refined in later editions of McCormick |
| Wieselsberger | φ = 1 − σ_w, σ_w = (1 − 1.32·h/b) / (1.05 + 7.4·h/b) | 0.033 < h/b < 0.25 | [M] the primary source is Wieselsberger, NACA TM-77 (1922); quoted by Hoerner and Gudmundsson |
| Asselin | φ = 1 − (2 / π²) · ln(1 + π / (8·h/b)) | any h/b | [M] from Gudmundsson |

Values [C]:

| h/b | McCormick | Wieselsberger |
|---|---|---|
| 0.05 | 0.39 | 0.34 |
| 0.10 | 0.72 | 0.52 |
| 0.15 | 0.85 | 0.63 |
| 0.20 | 0.91 | 0.71 |
| 0.25 | 0.94 | 0.77 |
| 0.50 | 0.985 | out of range |
| 1.00 | 0.996 | out of range |

The models differ noticeably at h/b = 0.1–0.25: McCormick gives a weaker effect. For the C172 (a high-wing aircraft, the wing at about 2.2–2.5 m when parked [M], b = 11 m) h/b on the ground is about 0.2 — the effect is moderate: φ ≈ 0.7–0.9.

Lift increase: simple models express it through a growth of the effective aspect ratio — AR_eff = AR / φ, from which the CLα slope grows (by the Helmbold formula or a = a₀ / (1 + a₀/(π·AR_eff))). This is an engineering trick [M]; the sources of this session have no separate "official" formula for the CL increase of light aircraft. For a high-wing aircraft at h/b = 0.2 the CL increase is a few percent. For the JSON format: the field `groundEffect.model` = `wieselsberger` outside 0.033–0.25 needs to be defined further — blend smoothly to 1 at h/b ≥ 0.25–1.0.

### C5. Dryden turbulence

Sources: [V] MathWorks, "Dryden Wind Turbulence Model (Continuous)" — https://www.mathworks.com/help/aeroblks/drydenwindturbulencemodelcontinuous.html ; [V] https://en.wikipedia.org/wiki/Dryden_Wind_Turbulence_Model . Primary sources: MIL-F-8785C (1980), MIL-HDBK-1797 (1997), MIL-HDBK-1797B (2012), the guide by Moorhouse & Woodcock ADA119421 (1982). On both pages the formulas lost their root signs in text extraction; below they are restored and checked against the form known to me [M] — the property "the output variance equals σ²" is checked by a derivation at the end of the section.

Units in the specifications are feet and ft/s. V is the airspeed, b is the wingspan, h is the height above the ground.

**Spectra (spatial frequency Ω = ω/V), MIL-HDBK-1797 form:**

- Φu(Ω) = σu² · (2·Lu/π) · 1 / (1 + (Lu·Ω)²)
- Φv(Ω) = σv² · (2·Lv/π) · (1 + 12·(Lv·Ω)²) / (1 + 4·(Lv·Ω)²)²
- Φw(Ω) = σw² · (2·Lw/π) · (1 + 12·(Lw·Ω)²) / (1 + 4·(Lw·Ω)²)²

**Shaping filters (input is white noise):**

| Channel | MIL-F-8785C | MIL-HDBK-1797 / 1797B |
|---|---|---|
| u | σu·√(2Lu/(πV)) / (1 + (Lu/V)·s) | the same |
| v | σv·√(Lv/(πV)) · (1 + √3·(Lv/V)·s) / (1 + (Lv/V)·s)² | σv·√(2Lv/(πV)) · (1 + 2√3·(Lv/V)·s) / (1 + 2·(Lv/V)·s)² |
| w | σw·√(Lw/(πV)) · (1 + √3·(Lw/V)·s) / (1 + (Lw/V)·s)² | σw·√(2Lw/(πV)) · (1 + 2√3·(Lw/V)·s) / (1 + 2·(Lw/V)·s)² |
| p | σw·√(0.8/V) · (π/(4b))^(1/6) / (Lw^(1/3) · (1 + (4b/(πV))·s)) | the same, but (2Lw)^(1/3) in the denominator |
| q | ±(s/V) / (1 + (4b/(πV))·s) · Hw(s) | the same |
| r | ∓(s/V) / (1 + (3b/(πV))·s) · Hv(s) | the same |

The two forms are the same filter: in 1797 the scales Lv and Lw are defined as half of those in 8785C.

**Low altitudes (h < 1000 ft):**

| Quantity | MIL-F-8785C | MIL-HDBK-1797 |
|---|---|---|
| Lw | h | h / 2 |
| Lu | h / (0.177 + 0.000823·h)^1.2 | the same |
| Lv | = Lu | = Lu / 2 |
| σw | 0.1 · W20 | the same |
| σu = σv | σw / (0.177 + 0.000823·h)^0.4 | the same |

W20 is the wind speed at 20 ft: 15 kt is light turbulence, 30 kt is moderate, 45 kt is severe [V]. In SI [C]: σw = 0.77 / 1.54 / 2.31 m/s. Near the ground (h → 0) σu/σw → 2.0; at 1000 ft σu = σw. The formulas apply from about 10 ft [M]; below that, fix the height, otherwise the scales go to zero.

Axes at low altitude: u is along the mean wind, w is vertical; the result is then rotated into body axes [V].

**Medium and high altitudes (h > 2000 ft):** 8785C — Lu = Lv = Lw = 1750 ft; 1797 — Lu = 2Lv = 2Lw = 1750 ft. σu = σv = σw are taken from a table by altitude and exceedance probability (10⁻² — light, 10⁻³ — moderate, 10⁻⁵ — severe) [V]. Between 1000 and 2000 ft — linear interpolation of the speeds between the two models [V].

**Discrete implementation.** In MathWorks the noise has unit variance with a 0.1 s step [V]; there are no discrete formulas on the page. Below is my derivation [C], and the unit test "the standard deviation of the output equals σ over a long realisation" must confirm it.

Notation: τ = L/V (L as defined in 8785C), η are independent normal numbers N(0, 1) from a seeded generator, dt is the step.

- Channel u, exact discretisation of a first-order filter:
  a = exp(−dt/τu); u[k+1] = a·u[k] + σu·√(1 − a²)·η.
  The approximation from MIL-F-8785C [M]: u[k+1] = (1 − dt/τu)·u[k] + σu·√(2·dt/τu)·η — valid for dt ≪ τu.
- Channels v and w, a second-order filter H(s) = K·(1 + √3·τ·s) / (1 + τ·s)²:
  states x₁, x₂; ẋ₁ = x₂; ẋ₂ = −x₁/τ² − 2·x₂/τ + n; output y = K·(x₁ + √3·τ·x₂)/τ².
  With white noise of unit intensity (in discrete time n = η/√dt) the output variance is K²/τ, therefore **K = σ·√τ**. For a first-order filter, similarly K = σ·√(2τ).
  The factor 1/√π from the specifications disappears: there it is compensated by noise of intensity π. This is a frequent source of the error "the turbulence is 1.77 times weaker".
- Stability of the explicit step: dt < 2τ is required. Near the ground at 60 m/s and h = 3 m: τw = 0.05 s — at 120 Hz there is a margin, but the height must still be limited from below.
- The angular components p, q, r need not be modelled at step 1: for a span of 11 m they give a small contribution compared with the non-uniformity of w.

### C6. Stall and post-stall angles

**Flat plate model** [M] (Hoerner, "Fluid-Dynamic Drag"): at large angles the wing works as a plate, the resulting force is perpendicular to the chord.

- CN ≈ CD90 · sin α
- CL = CN · cos α = CD90 · sin α · cos α = (CD90 / 2) · sin 2α
- CD = CN · sin α = CD90 · sin² α
- CD90 is the drag at α = 90°: about 2.0 for infinite span, 1.2–1.3 for an aspect ratio of 6–8.
- The formula CL = 2·sin α·cos α is a special case at CD90 = 2 (a two-dimensional plate); for a wing of finite span it overstates the lift after the stall.

**Viterna–Corrigan model** — [V] the structure of the formulas: Viterna, Corrigan, "Fixed Pitch Rotor Performance of Large Horizontal Axis Wind Turbines", NASA Lewis, 1981 — https://ntrs.nasa.gov/api/citations/19830010962/downloads/19830010962.pdf . Constants [M] (they match how the model is implemented in NREL AirfoilPrep):

- CDmax = 1.11 + 0.018·AR for AR ≤ 50
- CD = B₁·sin² α + B₂·cos α, where B₁ = CDmax, B₂ = (CD_s − CDmax·sin² α_s) / cos α_s
- CL = A₁·sin 2α + A₂·cos² α / sin α, where A₁ = CDmax / 2, A₂ = (CL_s − CDmax·sin α_s·cos α_s) · sin α_s / cos² α_s
- α_s, CL_s, CD_s are the angle and coefficients at the blending point (at the stall or just after it); the range of application is α_s ≤ α ≤ 90°.

For the C172 [C]: AR = 7.47 → CDmax = 1.244, A₁ = 0.622. The post-stall lift peak is near α = 45°: CL ≈ 0.62 plus the contribution of A₂.

For negative angles and angles above 90° the table is completed by symmetry (with a reduction factor of about 0.7 for reverse flow [M]).

A practical scheme of the CL(α) table for the core: a linear section with slope CLα → rounding to CLmax (clean wing 1.54 at α ≈ 15–16°) → drop → blending with Viterna by 25–30° → up to 90°. The reference points of CLmax are from section A2. In JSBSim c172p the CL(α) table is built in a similar way [M] — see the separate notes on JSBSim.

**Asymmetric stall** (for high realism): calculate the lift of the two half-wings from local angles of attack α_left/right = α ± p·y_mac / V, y_mac ≈ 0.4–0.45 of the semi-span. Beyond CLmax the slope is negative, Clp changes sign, autorotation appears. This is the same trick as the blade-element approach of X-Plane, in a minimal two-element variant.

### C7. Landing gear and friction

**A strut** is a spring with a damper, the force acts only in compression:

F = max(0, k·δ + c·δ̇), δ is the compression, limited by the travel.

[V] The MSFS SDK describes exactly such a model (a "penalty" spring: K·compression − C·velocity, compression from 0 to the maximum, the force along the vertical axis of the aircraft): https://docs.flightsimulator.com/html/Samples_And_Tutorials/Primers/Flight_Model_Physics.htm

Choosing k and c [C]: static deflection δst = W_on_strut / k; natural frequency f = (1/2π)·√(k/m); damping ratio ζ = c / (2·√(k·m)). Guide values: deflection 5–10 cm, f = 1.5–3 Hz, ζ = 0.3–0.7. On the C172 about 85–90% of the weight is on the main struts and 10–15% on the nose strut [M]. JSBSim c172 numbers [M, check in the JSBSim notes]: the stiffness of the main struts is about 5400 lbf/ft, of the nose strut about 1800 lbf/ft; damping 1600 and 600 lbf·s/ft.

**Longitudinal friction:** F = μ·N.

| Surface | μ rolling | μ braking | Source |
|---|---|---|---|
| Dry concrete or asphalt | 0.03–0.05 | 0.3–0.5 | [M] Raymer, "Aircraft Design: A Conceptual Approach", the table of rolling friction coefficients |
| Wet concrete or asphalt | 0.05 | 0.15–0.3 | [M] same |
| Icy surface | 0.02 | 0.06–0.10 | [M] same |
| Firm turf | 0.05 | 0.4 | [M] same |
| Firm soil | 0.04 | 0.3 | [M] same |
| Soft turf | 0.07 | 0.2 | [M] same |
| Wet grass | 0.08 | 0.2 | [M] same |
| JSBSim c172 | 0.02 | static 0.8, dynamic 0.5 | [M] |
| MSFS, dry asphalt | — | static 1.0 / 0.9, dynamic 0.8 / 0.7 (low / high speed) | [V] MSFS SDK |
| MSFS, wet asphalt | — | 0.6 / 0.54 | [V] MSFS SDK |

An open Raymer table could not be found in this session — the numbers are from memory. An indirect check against the POH [V]: on dry grass the ground roll is longer by 15%, the landing roll by 45%; the average deceleration on the roll-out on asphalt with maximum braking is about 0.19 g (section A8). After subtracting the aerodynamic drag, and taking into account that the nose wheel does not brake and that the wing carries part of the weight at the start of the roll-out, this is an effective braking μ of the order of 0.2–0.3 [C] — at the lower edge of Raymer's range or below. To agree with the POH, the brakes in the model must not give more. The MSFS values of 0.7–1.0 are the tyre grip limit, not an achievable deceleration.

**Lateral grip:** the lateral force from the slip angle of the wheel β_w = atan(v_lat / v_long): F_y = −C_α·β_w, limited by |F_y| ≤ μ_lat·N. In MSFS [V]: F = C_side · λ(slip angle) · N, λ from 0 (the wheel rolls along) to 1 (across); the nose wheel steering angle decreases as speed grows (factor 1 up to 20 ft/s, 0.25 above 50 ft/s). At low speed (below 0.5–1 m/s) the formula with atan must be regularised, otherwise the wheel shakes when parked; MSFS increases the braking force by 220% to hold the aircraft in place [V].

### C8. Side effects of the propeller — simple models

These are engineering simplifications [M], not quotes from a source. Each effect is a separate factor tied to the realism lever. The C172 propeller turns clockwise as seen from the cockpit; all four effects turn the aircraft to the left on takeoff.

1. **Reaction torque.** A rolling moment −Q_prop (against the rotation) acts on the airframe: in steady state Q = P / (2π·n), about 475 N·m at rated power. On the ground roll it loads the left wheel more and, through the difference in friction, gives a turn to the left.
2. **Gyroscopic moment.** M = −ω × H, H = I_prop·Ω along the propeller axis. The moment of inertia of the propeller with the engine flywheel masses for the C172 is of the order of 1.5–2 kg·m² [M, order of magnitude]. The effect is noticeable when the nose is raised or lowered quickly.
3. **P-factor.** At an angle of attack of the propeller axis the descending blade works at a larger angle of attack and speed, and the centre of thrust shifts sideways. A simple model is a shift of the thrust application point: Δy = k_p·α, Δz = k_p·β; yaw moment N = T·Δy. This is how it is done in JSBSim (the propeller parameter P_FACTOR) [M]. Estimate of k_p: the centre of thrust moves by 0.1–0.2 of the propeller radius at α = 10° at takeoff power.
4. **Spiralling slipstream.** The propeller slipstream hits the fin from the side. A simple model: an addition to the sideslip angle of the fin β_slip = k_s·(w / (V + w)), where w is the induced velocity from section C3; the sign is nose left. The effect is greatest at low speed and high thrust, and disappears in a glide.
5. **Tail blowing.** The dynamic pressure on the elevator and rudder is calculated from the speed in the slipstream: q_slip = ½·ρ·(V + k_w·2w)², k_w = 0–1 is the share of the tail in the slipstream. In MSFS [V] the expression Q = ½·ρ·(2·U·U_prop + U²) is used for the slipstream pressure, and separately the influence of the slipstream on the rudder, P-factor and the gyroscopic moment. On the C172 the stabiliser is low and partly in the slipstream, so on the ground roll the elevator is effective even from low speeds.

X-Plane [V] calculates the slipstream from the disc area and the thrust of each propeller with conservation of momentum, and the downwash from the wing by an empirical table from aspect ratio, taper, sweep and distance to the tail.

### C9. Rigid-body equations of motion, 6 degrees of freedom, quaternion

Standard form [M] (Stevens & Lewis, chapters 1–2; Etkin). Body axes: x forward, y right, z down. World axes NED. The quaternion q = (q₀, q₁, q₂, q₃) gives the rotation from body axes to world axes.

**Forces** (in body axes, v = (u, v, w), ω = (p, q, r)):

m·(v̇ + ω × v) = F_aero + F_thrust + F_gear + m·Rᵀ(q)·g, g = (0, 0, g₀) in NED.

**Moments:**

I·ω̇ + ω × (I·ω + H_prop) = M

Expanded for Ixy = Iyz = 0, Γ = Ixx·Izz − Ixz² (moments L, M, N):

- ṗ = [Ixz·(Ixx − Iyy + Izz)·p·q − (Izz·(Izz − Iyy) + Ixz²)·q·r + Izz·L + Ixz·N] / Γ
- q̇ = [(Izz − Ixx)·p·r − Ixz·(p² − r²) + M] / Iyy
- ṙ = [((Ixx − Iyy)·Ixx + Ixz²)·p·q − Ixz·(Ixx − Iyy + Izz)·q·r + Ixz·L + Ixx·N] / Γ

**Attitude kinematics:**

q̇ = ½ · q ⊗ (0, p, q, r), component by component:

- q̇₀ = −½·(q₁·p + q₂·q + q₃·r)
- q̇₁ = ½·(q₀·p + q₂·r − q₃·q)
- q̇₂ = ½·(q₀·q + q₃·p − q₁·r)
- q̇₃ = ½·(q₀·r + q₁·q − q₂·p)

After each step — normalisation q ← q / |q| (or a correcting term λ·(1 − |q|²)·q in the derivative, as in Stevens & Lewis).

**Position:** ṗ_world = R(q)·v.

**Flow angles:** v_air = v − Rᵀ(q)·wind; V = |v_air|; α = atan2(w_a, u_a); β = asin(v_a / V). At V below 1–2 m/s the angles and the non-dimensional rates p̂, q̂, r̂ are not defined — a lower threshold on V in the denominators is needed.

**Transition between axes:** the aerodynamic forces L and D are given in wind axes; in body axes: X = −D·cos α + L·sin α, Z = −D·sin α − L·cos α (at small β).

Checks for unit tests: with no forces and moments, momentum, angular momentum and the kinetic energy of rotation are conserved (a test with Ixx ≠ Iyy ≠ Izz over 60 s); the quaternion norm equals 1 to within 10⁻⁹; free fall gives z = g·t²/2.

### C10. Choice of integrator

Facts, not a ready decision.

| Property | Semi-implicit (symplectic) Euler | Runge–Kutta 4 |
|---|---|---|
| Order of accuracy | 1 | 4 |
| Force evaluations per step | 1 | 4 |
| Stability for an oscillator of frequency ω | ω·dt < 2 | ω·dt < 2.83 |
| Stability for a decay λ | λ·dt < 2 | λ·dt < 2.78 |
| Energy of a frictionless oscillator | oscillates around the true value, does not drift | slowly decreases (weak numerical dissipation) |
| Discontinuous forces (wheel contact, stops, stall) | handles them calmly | the order drops to first, intermediate stages may "jump over" the contact |

The stability formulas are standard results of numerical analysis [M].

The order of operations in semi-implicit Euler: first the velocities (v += a·dt, ω += ω̇·dt), then the position and the quaternion from the new velocities.

The fastest processes in the model:

- roll damping: τ = 0.09–0.25 s [V] TM-80163 → λ = 4–11 1/s — not a limit;
- C172 short-period mode: about 0.5–1 Hz [M];
- landing gear struts: 1.5–3 Hz with a soft spring, but the tyre stiffness and the travel stops can give 10–30 Hz;
- propeller rpm: time constant 0.2–0.5 s.

At 120 Hz (dt = 8.33 ms) semi-implicit Euler is stable up to ω = 240 rad/s (38 Hz), at 240 Hz up to 76 Hz. The limit is set by the landing gear, not by aerodynamics.

How others do it:

- X-Plane: no less than 15 times per second a full recalculation of forces, two velocity estimates per cycle [V] https://www.x-plane.com/desktop/how-x-plane-works/ ;
- MSFS: the trapezoid method over the current and previous step [V] MSFS SDK;
- JSBSim: 120 Hz by default, multistep Adams–Bashforth methods for velocities and position [M].

A common compromise [M]: airframe and aerodynamics — RK4 or the trapezoid method at 120 Hz; the gear contact forces — substeps with semi-implicit Euler (2–4 per step) or implicit damping. The criterion from the task is a check of energy stability: the test "bouncing on the struts without aerodynamics, 60 s" and the test "phugoid without damping, 10 periods".

---

## D. How games do it

### D1. X-Plane — blade element theory

[V] official article: https://www.x-plane.com/desktop/how-x-plane-works/

- The aircraft is described by geometry. Wings, stabilisers, fins and propeller blades are cut into elements — up to 10 per side of each surface.
- On every cycle a local speed is calculated for each element: the linear and angular velocity of the aircraft with the arm, plus the propeller slipstream, the downwash from the wing and the induced angle of attack.
- The coefficients are taken from two-dimensional airfoil characteristics with corrections for finite span: lift slope, CLmax, induced drag, moment — as functions of aspect ratio, taper and sweep. Compressibility is by Prandtl–Glauert.
- The element forces are summed, divided by the mass and the moments of inertia, and integrated. The cycle runs no less than 15 times per second.
- The authors' main argument against stability derivatives: they reproduce only the behaviour set by the developer and describe asymmetric cases, stalls, spins and propeller effects poorly.

Conclusion for us: the specification of step 1 is a model on stability derivatives, as in JSBSim. A stall on one wing and the P-factor will have to be added to it as separate terms (sections C6 and C8). This is cheaper and more predictable than the element approach, but the spin will be conditional.

### D2. Microsoft Flight Simulator (Asobo) — surface elements

[V] SDK documentation, "Flight Model Physics": https://docs.flightsimulator.com/html/Samples_And_Tutorials/Primers/Flight_Model_Physics.htm

- A rigid body with 6 degrees of freedom, Euler equations in body axes, orientation by Euler angles, integration by the trapezoid method.
- The surface of the aircraft is divided into elements; the documentation names **640 surfaces** (fuselage, landing gear, tanks, tail, wings). Forums have estimates of "about 1000" — [S], not officially confirmed.
- The key detail: the elements are **normalised to the global coefficients of the old FSX model** (CL0, CL slope, Cm0, Cm slope, Cmq, Cnr, Clp). The normalisation is calculated at load time for 20 configurations of flaps and spoilers. In essence it is a hybrid: the global derivatives set the behaviour "on average", the elements distribute the forces over the surface.
- Modelled separately: shadowing and blowing of some surfaces by others, per-element stall with a transition to the "falling plate" mode, P-factor, gyroscopic moment, slipstream on the rudder.
- Landing gear: a spring with a damper, rolling and braking friction, lateral friction by slip angle, a friction table for asphalt only (section C7).
- In MSFS 2024 [S]: when loaded, the aircraft is blown in a virtual wind tunnel, the surface parameters are fitted over 100 iterations.

### D3. YSFlight — a simple model

[S] wiki fragments (the page itself returned error 402): https://ysflightsim.fandom.com/wiki/YSFlight_Physics , https://ysflightsim.fandom.com/wiki/DAT_Files

- Simplified physics. The aircraft is described by a text DAT file: a list of variable characteristics.
- The CL(α) curve is set by several DAT file variables: the reference cruise values (REFVCRUS, REFACRUS, REFTCRUS) define CL at zero angle, the critical angles define the stall. The 2015 version added 4 variables for the transition from lift to stall.
- Three engine models: jet, simple propeller, "real" propeller.
- The atmosphere is close to the standard one, with simplifications.
- [M] The author is Soji Yamakawa; the source code is open on GitHub (captainys/YSFLIGHT) under a BSD licence. The model is more "flight characteristics parameters as input" than aerodynamics from geometry: the developer sets how the aircraft should fly, not why.

What it teaches: a dozen parameters per aircraft are enough for convincing arcade flight and easy addition of new machines. For our "ease lever" the lower bound of realism may look similar.

### D4. GeoFS — a browser reference

[V] site: https://www.geo-fs.com/ ; [V] unofficial types of the aircraft format: https://gpsystem.github.io/geofs-types/interfaces/aircraftDefinition.DefinitionBase.html

- Works in a browser without installation, there are mobile apps. The globe and terrain are **CesiumJS**. Satellite imagery: free at 10 m per pixel, HD by subscription — Bing aerial imagery.
- About 30 aircraft plus user-made ones; multiplayer; live ADS-B traffic; about 40 000 runways; weather from METAR.
- The flight model by the site's claim: its own physics engine that calculates lift, drag and stall **on the surfaces of the aircraft**; the controls are simplified, the aircraft are fitted to real characteristics.
- Format: an aircraft definition is JSON with common fields (mass in kg, centre of mass offset, the inertia tensor multiplier `tensorFactor`, a common `dragFactor`, engine rpm, `zeroThrustAltitude`, flap positions, an autopilot on PID controllers) and a list of parts `parts`. A part can be of type frame, airfoil, engine, wheel, hook; wheels have `contactProperties` with `rollingFriction`.
- That is, a rigid body with a set of lifting-surface parts, each with its own lift and drag by local flow — a simplified element approach. The exact fields of an airfoil part (area, lift slope, stall angle) are not described in the documentation found — not confirmed.
- [M] The author is Xavier Tassin; the project started in 2010 on a Google Earth plugin, then moved to Cesium.
- The feel and performance were not checked personally — I did not run the game in this session. By the nature of the task: the main load in GeoFS comes from streaming globe tiles, not from physics.

### D5. Other browser flight games, 2025–2026

| Project | Technology | Flight model | Reliability |
|---|---|---|---|
| **fly.pieter.com** (Pieter Levels) | Launched 22.02.2025, written with the AI editor Cursor. By descriptions — three.js, plain HTML and JavaScript without a game engine; the multiplayer server is Python and WebSockets (follows from the address of the author's article). | Arcade. The author did not publish a description of the physics. | [V] https://levels.io/full-multiplayer-python-websockets-game-ai (date, revenue); the stack is [S] |
| **Google Earth Flight Simulator** in the web version | Opened 12.06.2026 on earth.google.com (Tools → Flight Simulator), marked as experimental. The Google Earth engine in the browser. | Simple, "for sightseeing". The desktop version has existed since 2007. | [S] https://hypebeast.com/2026/6/google-earth-flight-simulator-lands-on-web-browsers , https://gigazine.net/gsc_news/en/20260618-flight-simulator-google-earth/ |
| **Web Flight Simulator** | three.js for the aircraft and effects plus CesiumJS for the planet. Open code, non-commercial licence. Needs a powerful computer over dense city buildings. | Arcade, an F-15 fighter. | [S] https://korben.info/en/web-flight-simulator-pilot-f15-browser.html (the page returned 403, data from search fragments) |
| **OpenSkyFlight** | three.js, real terrain in tiles with levels of detail. | Not described. | [S] GitHub jeanjerome/OpenSkyFlight |
| **ThreeFlightSimulator** | three.js, procedural landscape. | Simple. | [S] https://github.com/PierreEVEN/ThreeFlightSimulator |
| The topic "Simplified Flight Model" on the three.js forum | A demonstrator of a simplified flight model, moved from WebGL to WebGPU (NodeMaterials), sources on GitHub. | Simplified, closest to our task in spirit. | [S] https://discourse.threejs.org/t/simplified-flight-model/15058 |

Revenue data of fly.pieter.com: 1 million dollars of annual revenue in 17 days — the author's claim [V]; a peak of about 26 thousand simultaneous players — [S].

Observations:

- None of the browser projects found claims a check against the POH or publishes a validation table. The combination "honest physics plus automatic tests against the flight manual" in a browser is a free niche.
- All "planetary" projects pay for streaming tiles (Cesium) with performance. A procedural world without tiles removes the main cause of slowdowns.
- The viral success of fly.pieter.com rested on an instant entry without installation and on multiplayer, with arcade physics. An instant start is a mandatory property for us too.

---

## E. Disagreements between sources and caveats

1. **Stall speeds: indicated and calibrated are not interchangeable.** 172S: clean wing 48 KIAS = 53 KCAS; flaps 30° — 40 KIAS = 48 KCAS. In the validation table of the task (B12) the range "40–48 knots CAS" mixes both: 40 is KIAS. Calculate the stall test in CAS (in the model CAS ≈ EAS): **53 and 48 KCAS**. At low speeds the indicator correction reaches 8 kt.
2. **Origin of the Gagg–Farrar formula.** Not a NACA report but SAE paper 340096 (1934), the second surname is Farrar. The constants 1.132 and 0.132 are from memory and secondary sources; they agree with the 172S POH within 1%.
3. **Roskam's "Airplane A".** In the 1995 edition it is "such as the Cessna 182" (CLα = 4.41, Cmα = −0.613); the table for the Cessna 172 specifically (CLα = 4.6, Cmα = −0.89) is from earlier books. The moments of inertia and geometry are the same in both, the weight is 2645 and 2650 lb.
4. **Moments of inertia.** Roskam: 948 / 1346 / 1967 slug·ft² at 2645 lb. Manufacturer data in two NASA reports: 1029 / 1092 / 1891 slug·ft² at 2098 lb. The difference in Iyy is 23%, and the lighter aircraft has the larger Ixx. The numbers from the task ("JSBSim of the order of 950 / 1350 / 1970") are the Roskam line. For MTOW 2550 lb there is no exact value in any source; Iyy affects the frequency of the short-period mode and the nose rise at takeoff.
5. **CLα.** Roskam 4.6, LaRCsim/UIUC 5.143, Navion 4.44. A spread of 15%.
6. **Sign convention for ailerons.** Roskam: Clδa = +0.178 per radian of mean deflection. UIUC: −0.178. NASA TM-80163: −0.09…−0.11 per radian of the left-right difference. When moving to JSON, fix one convention.
7. **Ground effect.** The McCormick and Wieselsberger formulas at h/b = 0.1–0.2 differ by 20–40% in the induced drag factor; Wieselsberger has a narrow range of application (0.033–0.25).
8. **Dryden.** MIL-F-8785C and MIL-HDBK-1797 write the same filter with a different definition of the scales Lv, Lw (a factor of two). The filter formula from one specification must not be mixed with the scale from the other.
9. **C172 roll rate.** There is no direct measurement. There is the FAR 23.157 norm (60° in 4–5 s), the roll time constant from flight tests (0.13–0.25 s) and the linear estimate of 44–81 °/s, which is too high.
10. **Takeoff and landing distances in the POH** are for the short-field technique and maximum braking. The test pilot bot must fly exactly this technique, otherwise the difference of 15–30% will be methodical, not physical.
11. **Cruise speeds** in the POH are given with wheel fairings (plus 2 kt).
12. **What could not be opened:** FAA TCDS 3A12 (data through the New Zealand report), Roskam's books, Stevens & Lewis, Raymer, the ISO 2533 standard, the full text of SAE paper 340096, the YSFlight wiki pages and the article about Web Flight Simulator (errors 402 and 403). All such numbers are marked [M] or [S].

---

## F. Summary table of validation targets (172S, 2550 lb, sea level, ISA)

| Check | Target | Source |
|---|---|---|
| Stall, clean wing, power off | 53 KCAS (48 KIAS) | [V] POH-S, fig. 5-3 |
| Stall, flaps 30° | 48 KCAS (40 KIAS) | [V] POH-S, fig. 5-3 |
| Nose wheel lift-off | 55 KIAS | [V] POH-S, sec. 4 |
| Ground roll (flaps 10°, short field) | 960 ft = 293 m | [V] POH-S, p. ii and fig. 5-5 |
| Takeoff distance to 50 ft | 1630 ft = 497 m | [V] POH-S, p. ii and fig. 5-5 |
| Rate of climb near the ground | 730 ft/min at 74 KIAS | [V] POH-S, fig. 5-6, 5-7 |
| Vx / Vy | 62 / 74 KIAS | [V] POH-S, sec. 4 |
| Best glide | 68 KIAS, ratio 9.1 (1.5 nm per 1000 ft), propeller windmilling | [V] POH-S, fig. 3-1 |
| Cruise 75% | 114 KTAS (sea level), 119 (4000 ft), 124 (8000 ft) | [V] POH-S, fig. 4-3 |
| Maximum speed near the ground | 126 kt | [V] POH-S, p. ii |
| Landing roll (flaps 30°, maximum braking) | 575 ft = 175 m | [V] POH-S, p. ii and fig. 5-11 |
| Landing distance from 50 ft | 1335 ft = 407 m | [V] POH-S, p. ii and fig. 5-11 |
| Approach | 60–70 KIAS (flaps 30°), 61 KIAS short field | [V] POH-S, sec. 4 |
| Va / Vfe / Vno / Vne | 105 / 110 (10°) and 85 (30°) / 129 / 163 KIAS | [V] POH-S, fig. 2-1 |
| Crosswind | 15 kt demonstrated | [V] POH-S |
| Load factors | +3.8 / −1.52 g; with flaps +3.0 g | [V] POH-S, sec. 2 |
| Static rpm at full throttle | 2300–2400 rpm | [V] POH-S, sec. 2 |
| Roll time constant | 0.13 s (105 kt) … 0.24 s (61 kt) | [V] TM-80163, table IX, recalculation [C] |
| Dutch roll | period 2.6 s (105 kt) … 4.3 s (61 kt), t½ ≈ 1.3–1.6 s | [V] TM-80163, table IX |
| Roll reversal 30° → 30° | no longer than 4 s (landing) and 5 s (takeoff) — the regulatory minimum | [V] FAR-23.157 |
| Roll rate, full aileron | 40–60 °/s at 80–105 kt — an estimate, there is no direct measurement | [C] |
