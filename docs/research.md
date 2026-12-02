# Research before step 1

Date: 16 November 2026. This is a summary. The details, all the numbers and the links are in three notes:

- [notes/jsbsim-yasim.md](notes/jsbsim-yasim.md) — how the open C172 model in JSBSim is built, all its tables and coefficients; YASim; Aeromatic.
- [notes/poh-and-theory.md](notes/poh-and-theory.md) — verification targets from the Cessna 172S pilot's operating handbook, textbook data, formulas (atmosphere, propeller, ground effect, turbulence, landing gear), how other games do physics.
- [notes/engines.md](notes/engines.md) — render engines: sizes, WebGPU support, licenses, techniques for terrain, ocean, clouds.

In the notes every number is marked: checked against the primary source, taken from a secondary source, from memory, or calculated by us.

## 1. Physics: what we build on

**How the model is built.** We take the same approach as JSBSim: the aircraft is a rigid body with six degrees of freedom, and the aerodynamic forces and moments are summed from coefficients (a lift table over angle of attack plus "stability derivatives"). This is cheap, predictable and well documented. The alternative is to cut the wing into elements, as X-Plane and MSFS do. It is more accurate in a stall and a spin, but noticeably harder to set up. For step 1 it is too much. We will add the one-wing stall and the propeller effects as separate terms.

**Where the numbers come from.** Three independent lines that we will check against each other:

1. The `c172p` model from JSBSim — a full consistent set: geometry, masses, moments of inertia, all tables, landing gear, engine, propeller.
2. The Roskam textbook (the table for the Cessna 172) and NASA flight tests (report TM-80163) — a cross-check of the derivatives.
3. The Cessna 172S pilot's operating handbook — not input data but targets: the model must reach these speeds and distances on its own.

**What matters about the JSBSim model** (details in section 6 of the note):

- The JSBSim code is under LGPL 2.1 — it cannot be copied, and we do not copy it. The file `c172p.xml` has the author "Unknown", no license, and a note "not for sale". We take only the numbers from it, as facts, with a reference, and write our own implementation. The neighbouring file `c172x.xml` is explicitly under GPL — we use it only for comparison.
- After the stall the JSBSim model effectively does not work: the lift just "freezes". We build the post-stall part (the flat-plate model) ourselves.
- By the JSBSim formulas the engine comes out at about 216 hp instead of 160. This is an estimate from the formulas, not checked by a run. We calibrate the engine and propeller against the handbook, not against this file.
- The ground effect table has a typo, the roll is asymmetric because of the travel of one aileron, and the propeller gyroscopic moment has historically had the wrong sign. We fix these places deliberately and record them.

**Discrepancies between sources that we will have to resolve** (section E of the note):

- Slope of the lift curve: 4.6 in Roskam, 5.1–5.3 in JSBSim and UIUC. A spread of 15%.
- Moments of inertia: the Roskam line (948 / 1346 / 1967 slug·ft²) against the manufacturer's data in the NASA reports (1029 / 1092 / 1891). In pitch the difference is 23%.
- The formula for power loss with altitude (Gagg–Farrar) is a 1934 SAE paper, not an NACA report; the constants 1.132 and 0.132 agree with the handbook within 1%.
- The ground effect formulas of McCormick and Wieselsberger differ by 20–40% right at the ground.

The decision on each discrepancy will be recorded in `docs/physics-sources.md` when `trainer.json` is built.

## 2. Verification targets

The reference is the Cessna 172S, 2550 pounds (1157 kg), sea level, standard atmosphere. All numbers are read from the pilot's operating handbook.

| Check | Target |
|---|---|
| Stall, clean wing | 53 knots calibrated airspeed (48 indicated) |
| Stall, flaps 30° | 48 knots calibrated (40 indicated) |
| Nose wheel rotation | 55 knots |
| Takeoff roll (flaps 10°, short-field technique) | 293 m |
| Rate of climb at ground level | 730 feet/min at 74 knots |
| Best glide | 68 knots, glide ratio 9.1 |
| Cruise at 75% power | 114 knots at ground level, 124 at 8000 feet |
| Landing roll (flaps 30°, maximum braking) | 175 m |
| Static RPM at full throttle | 2300–2400 rpm |

Three clarifications to the table from the brief:

- In the brief the stall range with flaps is "40–48 knots". It mixes indicated and calibrated speed. We compute the test in calibrated speed: 53 and 48 knots.
- The distances in the handbook are given for the short-field technique and maximum braking. The test-pilot bot must fly exactly this way. Otherwise a 15–30% discrepancy will come from the technique, not from the physics.
- There is no direct measurement of the C172 roll rate in open sources. There is a standard (a reversal from 30° bank to 30° bank in no more than 4–5 s), a roll time constant from flight tests (0.13–0.24 s) and our estimate of 40–60 °/s. We will check against the time constant and the standard.

## 3. How other games do it

- **X-Plane** cuts the wings and blades into elements and computes each one separately. Its strength is the stall, the spin, the propeller effects.
- **MSFS** is a hybrid: hundreds of surfaces, but fitted to the common coefficients of the old model.
- **YSFlight** — about ten parameters per aircraft; an example of how little is needed for a convincing arcade.
- **GeoFS** — the main browser reference: a rigid body plus a set of lifting surfaces, the aircraft is described in JSON. The world is satellite tiles on CesiumJS; the main load there is tile loading, not physics. We did not run the game ourselves in this session, so the feel is not verified.
- **fly.pieter.com** (2025) — an arcade on three.js; its success came from instant entry and multiplayer, not from physics.

Conclusion: no browser project we found publishes a check against the pilot's handbook. Honest physics with autotests in the browser is a free niche. A procedural world without satellite tiles removes the main cause of slowdowns in competitors. An instant start is mandatory.

## 4. Render engines

The sizes are our measurements of a minimal scene (esbuild build, gzip compression).

| Engine | Version | Weight, gzip | WebGPU | License |
|---|---|---|---|---|
| Own renderer on WebGL2 | — | a few KB | no | own |
| three.js, classic renderer | 0.187 | 132 KB | no | MIT |
| three.js, new WebGPU renderer | 0.187 | 217 KB | yes, with fallback to WebGL2 | MIT |
| PlayCanvas | 2.24.1 | 272 KB | yes | MIT |
| Babylon.js | 9.37 | 341 KB | yes | Apache-2.0 |
| Bevy (Rust → WASM), official example | 0.20 | 7.2 MB | separate build | MIT/Apache |
| Godot, official web example | 4.7 | 10.6 MB | no | MIT |
| Unity 6, empty project (published data) | 6 | 3.3–7.5 MB | off by default | closed |

What follows from this:

- Bevy, Godot and Unity are out because of weight: they are 25–80 times larger than three.js, with a goal of "under 1 MB of code".
- Babylon.js is heavier than the rest and gives us nothing that three.js or PlayCanvas do not have.
- The new three.js WebGPU renderer, in the only recent independent test, is about three times slower than the classic one by object count and is marked experimental. About 11% of users do not have WebGPU, so a fallback to WebGL2 is required in any case.
- Chrome on laptops with two video cards ignores the page's request to pick the powerful card. Our measurements confirm it too: the browser chose Iris Xe. So the goal "60 frames on Iris Xe" is set correctly.
- There are no published engine comparisons on Iris Xe specifically. So we measured the finalists (three.js, PlayCanvas, own renderer) ourselves on Ross's laptop — see [adr-0001-stack.md](adr-0001-stack.md).

## 5. Competitors (brief)

- **Skyward** — a world on three.js (new WebGPU renderer), procedural, no assets.
- **SpaceMolt** — a text game for agents through MCP; the server is closed, the stack is not disclosed.

## 6. What could not be verified

- The FAA type certificate and the books by Roskam, Stevens & Lewis and Raymer were not opened directly. The numbers from them are taken from secondary reproductions and marked in the notes.
- The JSBSim model was not run: the power and RPM estimates were made by hand from the formulas.
- GeoFS and other browser simulators were not run.
- The FlightGear wiki returned an access error; the YASim section relies on the source code and the README.
