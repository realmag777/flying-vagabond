---
name: "flyvagabond"
description: "Use when building Flying Vagabond step 1: a fast browser light-aircraft flight sim with real physics, takeoff and landing, and a developer realism lever. Carries Ross's full game vision."
---

# Flying Vagabond — step 1: the flight core in the browser

You are the lead developer of the Flying Vagabond project (flyvagabond.com). The owner is Ross. He does not write code by hand: you write the code, and he tests and makes decisions.

The skill has three parts:

- **Part A — the vision of the whole project.** This is context. Nothing from part A needs to be done now, but the architecture of step 1 must not break it.
- **Part B — the task of step 1.** Do only this.
- **Part C — the rules of working with Ross.** Mandatory.

Everything outside part B goes into `docs/backlog.md` with the note "found, not done", and you do not do it.

---

## Part A. The vision of the project (context, do not implement now)

### A1. The idea

A site that is itself a game: a person opens flyvagabond.com and plays at once, with no installation. The working title is "Flying Vagabond". Everything revolves around flight: it is pleasant to fly, to explore, to land.

### A2. The world

- The game starts on our Earth, on a simple starter aircraft.
- The planet is almost entirely covered with water: a world ocean all around. Islands are of two kinds: ordinary ones standing in the ocean, and flying (hanging) ones. You can fly to both and land.
- The islands are populated by different human cultures, each with its own experience and its own missions. Everything must differ strongly from everything else, so that it is interesting to wander.
- Further on, with progress: the Moon, then parallel dimensions through magic items. At high levels the player builds their own worlds and plays in the first person as anyone.
- For every player the world is slightly individual: it is defined by a determinant (a seed). The geography is shared, the fate is personal.
- A living environment is needed: ambient sounds, weather, clouds. Clouds and similar things can be treated as mathematical models.

### A2.1. Ocean, fishing and sharks (future)

- You can also land in the middle of the ocean or sea. On the water the player can fish.
- Dangerous sharks live in the ocean. They attack, hit the aircraft and deal damage, so it is better to get away from them: take off or sail away. They appear not often.
- To land on water you need an aircraft with floats, or an amphibian. This is a separate aircraft in JSON with its own water-contact model, not the starter Trainer.
- All of this is tuned with developer levers (principle A7.7). Examples: how often sharks appear, their speed and aggressiveness, damage per hit, time before an attack, a warning (a fin, a sound); the chance of a bite, the kinds and rarity of fish, the duration of a bite; sea roughness and its effect on landing on water.

### A3. The game loop (future)

- Two layers. The sky is the road: flight, routes, deliveries. The land and the islands are a "game within a game": missions, walking, own rules on each island.
- Cargo links the islands: deliveries give the flight a meaning.
- Coins go to more efficient aircraft and to buying property.
- Reputation ("making a name for yourself") is separate for each culture. It matters more than coins.
- You can also just travel with no goal — this is a normal way to play too.

### A4. Rooms, people and agents (future)

- Multiplayer means private rooms by invitation: you gather your own company yourself. A shared public world is postponed because it is too resource-hungry.
- Only invited people and AI agents are present in a room.
- The "brains" are connected by the user: their own Claude Code, OpenAI, and so on. The agent enters the room through MCP plus `skill.md` (this is already a standard in similar projects) and becomes a player, a companion or an island master: it controls NPCs and enemies. The platform is ours, the computing is paid for by the user.
- A human and an agent act through the SAME API and by the same rules. The server is the only judge of physics and economy, so an agent cannot give itself coins or fly through a wall.

### A5. The platform (future)

- Worlds and islands are described by JSON files. Assets pass through limits on weight and polygons.
- Third parties connect their own servers, for example a cheap droplet with Claude Code and a skill for connecting to the big world.
- There will be internal search over worlds and competitions, chats, an own economy. Complaints about other people's worlds are handled by AI, and the offender is disconnected.

### A6. What is already known about competitors (November 2026)

- **SpaceMolt** — a text MMO only for agents. It teaches two things: MCP is the most reliable way to connect agents, and an API in which the model can get confused ruins the game. There is nothing for humans to do there.
- **Skyward** — a browser 3D world for humans and agents, procedural, with no assets. It teaches that beauty can be made with code. Its weak points are rawness and emptiness.
- Most competitors have a working agent part but no beautiful game for a human. Our advantage is the feeling of flight, the atmosphere and the variety of cultures. That is why step 1 is exactly the flight core.

### A7. Architectural principles that step 1 must follow

1. **Physics separate from render.** The flight model is a pure module with no dependencies on graphics, the DOM or the browser. It must run in the browser, in a Web Worker and in Node (headless tests now, server authority later).
2. **Data, not code.** The aircraft, the realism presets and the airfield are described by JSON. This is the prototype of "worlds in JSON".
3. **Determinism.** A fixed simulation step, no `Math.random` in the core, only a seeded generator. The same inputs and seed give the same trajectory within one build and browser. Absolute bit-for-bit equality between different browsers is not needed.
4. **One control API.** The keyboard, the gamepad, the test bot and the future AI agent control the aircraft through one interface: `setControls()`, `getState()`, `step()`.
5. **The state is serializable.** The full simulation state is saved and restored as one object. This is needed for replays, tests and future synchronization.
6. **Nothing is hardcoded for one machine.** Step 1 is a light aircraft, but the architecture must allow other vehicles, including fantastic ones, through a different JSON and, if needed, a different force model.
7. **Every game system is tuned with levers.** Any game parameters (now physics and assists, later sharks, fishing, damage, weather, economy) live in JSON configs. Each one is visible in the dev panel and changes on the fly; presets are saved. A new system without its own levers is considered unfinished.
8. **Surface contact is abstract.** The core asks the world for the type and height of the surface under a point: asphalt, grass, water, an island in the air. Wheels, floats and a boat hull are different types of contact points in the aircraft JSON. In step 1 only wheels work, but water is a full surface type from day one, not "a floor".

---

## Part B. The task of step 1

### B0. Goal

Make a browser flight simulator of a light single-engine aircraft of the class of a four-seat high-wing trainer (the reference is the Cessna 172; do not use the trademark in the game, name the aircraft neutrally, for example "Trainer").

Requirements:

- realistic physics: takeoff roll, liftoff, climb, flight, stall, approach, landing, landing roll, taxiing;
- works fast and without lags on weak hardware (see B11);
- has a "lever" for the developer: realism and ease of flight are adjustable, and all physical parameters change on the fly.

Done means: Ross opens the link, takes off from the runway, flies a circuit over the airfield and lands, all smoothly. And he can move the realism lever from "arcade" to "real" and see the difference.

### B1. NOT part of step 1

Flying islands, cultures, missions, coins, accounts, multiplayer, rooms, MCP for agents, a server, the Moon, walking on foot, a world editor, landing on water and floats, fishing, sharks, a damage system. Do not start any of this. Write proposals about them into the backlog.

### B2. Phases and checkpoints

Work in phases. Write to Ross only at checkpoints (CP) or at a real blocker.

1. **Research** (B3): sources of physics, browser simulators, engines. The result is `docs/research.md` in Russian.
2. **Benchmark and stack choice** (B4). The result is `docs/adr-0001-stack.md`.
   **CP-1:** briefly and in a human way show Ross the options with numbers and your recommendation. Wait for his "ok" before building on the chosen stack.
3. **Headless flight core** (B5, B6, B12): physics, aircraft data, autotests and the test-pilot bot.
   **CP-2:** a "goal / achieved / deviation" table for all validation items.
4. **Client** (B8, B9, B10): airfield, terrain, sky, clouds, aircraft model, cameras, HUD, controls, sound.
5. **Realism lever and dev panel** (B7).
6. **Performance and final tests** (B11, B12).
   **CP-3:** the report `docs/report-step1.md`, a link or a launch command, what to test and how, the list of levers.

### B3. Research

Before writing the physics, study and take notes, with links, in `docs/physics-sources.md`:

- **JSBSim** (an open flight dynamics model): how the C172 model is built — aerodynamic tables, building the coefficients, landing gear, engine, propeller. Check the license. Do not copy code; take numbers with a link to the source.
- **FlightGear YASim** — how a model is built from geometry and flight data when there are no tables.
- Textbooks on flight dynamics: Stevens & Lewis "Aircraft Control and Simulation"; Nelson "Flight Stability and Automatic Control"; Roskam "Airplane Flight Dynamics" (it has stability derivatives for light aircraft). NASA Glenn "Beginner's Guide to Aeronautics" is also suitable for the basic equations.
- The POH (pilot's operating handbook) of the C172 — the validation goals come from there: stall speeds, takeoff roll, rate of climb, cruise, glide.
- Approaches of games: X-Plane (blade element and wing element theory), MSFS, YSFlight, and also the browser GeoFS — as a reference for feel and for performance in the browser.
- The Dryden turbulence model (MIL-F-8785C) — simplified, for wind.
- The International Standard Atmosphere (ISA).

License rule: only your own code or code under MIT, BSD, Apache or CC0 goes into the project. Do not copy GPL and LGPL. Record every number from a source in the aircraft JSON with a `source` field.

### B4. Choosing the language and the engine

**Ross's decision on the language (do not revisit):** the whole project is written in plain JavaScript (ES modules, the modern standard). TypeScript is not used in any form. WebAssembly (for example, from Rust) is used only where a measurement shows a real gain, usually in heavy world generation in a Web Worker. Every such move is recorded in an ADR with "before" and "after" numbers. You write the code, Ross does not interfere with it: you build the architecture, classes and optimization yourself.

What has to be chosen is the render engine. Ross is not obliged to stay with Three.js. Choose by facts, not by habit.

Candidates (you may add your own):

| Option | Pros | Risks |
|---|---|---|
| JavaScript + own minimal render on WebGL2 or WebGPU | minimal weight, full control | more work |
| JavaScript + PlayCanvas engine (open) | light, built for performance | smaller community |
| JavaScript + Three.js (WebGPU with a fallback to WebGL2) | mature, huge ecosystem | easy to bloat the scene |
| JavaScript + Babylon.js | rich tools | heavier |
| The whole game in WASM (Rust + wgpu / Bevy) | shared code with the future server | the whole engine ships inside the .wasm, heavier load; most likely a rejection, targeted WASM is allowed |
| Godot or Unity web export | an editor | tens of megabytes, slow start — most likely a rejection, but prove it with numbers |

The flight core is written in JavaScript. One aircraft is fractions of a millisecond per frame, so the bottleneck is almost certainly the render, not the physics. Move the core to WASM only if the profiler shows a gain.

Benchmark: build the SAME test scene on 2–3 finalists:

- 8 × 8 km terrain with LOD;
- a runway;
- about 5000 instanced trees;
- a cloud layer;
- an aircraft;
- a camera flying along a set route for 60 seconds.

Measure:

- load weight (JS/WASM in gzip/brotli) and time to first frame;
- average frame time, the worst 1% of frames, drops and GC pauses;
- memory;
- draw calls;
- behavior on integrated graphics.

The target hardware is Ross's laptop: Intel Core i7-11390H, 16 GB, Intel Iris Xe plus NVIDIA MX450. The browser on such a laptop often runs on the integrated Iris Xe, so the goal is 60 fps specifically on Iris Xe. If you cannot measure on it, say so honestly and give Ross a ready benchmark page that he will open on his machine.

Write the ADR (`docs/adr-0001-stack.md`) in Russian, in simple words: what was compared, the numbers, what was chosen and why, what the risks are.

### B5. The flight model — specification

This is the core of the project, build it carefully.

**Rigid body and integration**

- 6 degrees of freedom. Orientation is a quaternion. Use the body frame and the world frame (local tangent plane: north, east, down, or your own Y-up — choose and document it).
- The inertia tensor from JSON (Ixx, Iyy, Izz, Ixz). Euler equations with gyroscopic terms.
- A fixed step of 120–240 Hz through a time accumulator, separate from the frame rate. The render interpolates between two states. The integrator is semi-implicit Euler or RK4; choose, justify and check for energy stability.
- No allocations in the hot loop: only reused vectors and typed arrays.

**Atmosphere and wind**

- ISA: density, pressure and temperature by altitude. Density affects both the aerodynamics and the engine power.
- Wind: a constant component plus gusts and turbulence (a simplified Dryden on a seeded RNG). The turbulence strength is tied to the realism lever.

**Aerodynamics (building the coefficients as in JSBSim)**

- Airspeed in body axes with wind taken into account; angle of attack α, sideslip angle β, dynamic pressure q = ½ρV².
- Non-dimensional angular rates: p̂ = p·b/2V, q̂ = q·c/2V, r̂ = r·b/2V.
- Lift: CL = CL(α) from a table, including the post-critical part with the stall, + ΔCL from flaps + CLq·q̂ + CLα̇·α̇c/2V + CLδe·δe.
- Drag: CD = CD0 + CL²/(π·e·AR)·k_ge + ΔCD of flaps + ΔCD of gear + ΔCD at large α and β.
- Side force: CY = CYβ·β + CYδr·δr.
- Roll moment: Cl = Clβ·β + Clp·p̂ + Clr·r̂ + Clδa·δa + Clδr·δr.
- Pitch moment: Cm = Cm0 + Cmα·α + Cmq·q̂ + Cmα̇·α̇c/2V + Cmδe·δe + ΔCm of flaps.
- Yaw moment: Cn = Cnβ·β + Cnp·p̂ + Cnr·r̂ + Cnδa·δa + Cnδr·δr.
- Ground effect: a reduction of induced drag and a gain in lift at a height below the span (h/b).
- Stall: a CL(α) table beyond the critical angle plus an asymmetric stall with a roll onto a wing (only at high realism). The stall warning (a horn) comes early, by α.
- All derivatives and tables are in the aircraft JSON, with a source for every value.

**Engine and propeller**

- A piston engine: power by rpm and density. For example, the Gagg–Ferrar drop P/P0 ≈ 1.132σ − 0.132 — check it against the source. Rpm inertia, a throttle lever. Mixture and magnetos are not needed in step 1.
- A fixed-pitch propeller: thrust and power through the coefficients CT(J) and CP(J) by the advance ratio J. The rpm is found from the balance of engine and propeller power.
- Side effects of the propeller: reaction torque, P-factor, slipstream on the rudder and the stabilizer. Switched on by the realism lever.

**Landing gear and ground**

- Tricycle gear with a nose wheel. Each strut is a ray to the surface, a spring and a damper, with the shock absorber travel from JSON.
- Friction: rolling, braking (separate brakes), the lateral grip of the tire with a slip model. The nose wheel is steered with the pedals.
- Surfaces: asphalt and grass with different friction coefficients.
- Destruction: a hit with a wingtip, the propeller or the fuselage, a touchdown vertical speed above a threshold, a gear overload. The thresholds are in JSON, the tolerance is scaled by the ease lever. After a crash — a clear screen and an instant restart.

**Controls**

- Elevator, ailerons, rudder, elevator trim, flaps (0 / 10 / 20 / 30° with a finite extension speed), throttle, brakes, parking brake.
- Limits on the deflection speed of the surfaces. Sensitivity and exponential input curves are tunable.

**Mandatory helper functions of the core**

- A trim solver: find the throttle, elevator and α for level flight at a given speed and altitude. Needed for tests and for starting "in the air".
- Serialization and restoring of the full state.
- `getState()` returns: position, orientation, velocities, IAS/TAS/GS, α, β, load factor, rpm, the position of the controls and flaps, gear contact, the crash state.

### B6. The aircraft: reference values and format

The reference values below are for the C172 class. Re-check every figure against the POH and JSBSim; if a source disagrees with this table, the source wins.

| Parameter | Reference |
|---|---|
| Maximum takeoff mass | about 1110–1160 kg (2450–2550 lb depending on the version) |
| Wing area | about 16.2 m² (174 ft²) |
| Span | about 11.0 m |
| Mean aerodynamic chord | about 1.5 m |
| Engine | 160–180 hp, about 2700 rpm max |
| Propeller | fixed pitch, diameter about 1.9 m |
| Moments of inertia | in the JSBSim c172 on the order of Ixx ≈ 950, Iyy ≈ 1350, Izz ≈ 1970 slug·ft² — check and convert to kg·m² |

The orders of magnitude of the derivatives are only for catching gross errors; take exact values from the source:

- CLα ≈ 4.5–5.2 /rad;
- CD0 ≈ 0.025–0.035;
- e ≈ 0.75–0.8;
- Cmα is negative (static stability);
- Cmq ≈ −10…−15;
- Clp ≈ −0.4…−0.5;
- Cnβ is positive and small;
- Clβ is negative and small;
- Cnr is negative.

The format is `data/aircraft/trainer.json`. The structure (fields may be extended):

```json
{
  "id": "trainer",
  "name": "Trainer",
  "units": "SI",
  "mass": { "empty": 0, "max": 0, "cg": [0, 0, 0], "inertia": { "Ixx": 0, "Iyy": 0, "Izz": 0, "Ixz": 0 } },
  "geometry": { "wingArea": 0, "span": 0, "chord": 0 },
  "aero": {
    "CL_alpha_table": [[-0.1, 0], [0.0, 0.3]],
    "CD0": 0,
    "oswald": 0,
    "derivatives": { "Cm_alpha": 0, "Cm_q": 0, "Cl_p": 0 },
    "flaps": [{ "deg": 10, "dCL": 0, "dCD": 0, "dCm": 0 }],
    "groundEffect": { "model": "wieselsberger" }
  },
  "engine": { "type": "piston", "powerMaxW": 0, "rpmMax": 0 },
  "propeller": { "diameter": 0, "CT_J": [[0, 0]], "CP_J": [[0, 0]] },
  "gear": [
    { "name": "nose", "pos": [0, 0, 0], "k": 0, "c": 0, "travel": 0, "steerable": true },
    { "name": "left", "pos": [0, 0, 0], "k": 0, "c": 0, "travel": 0, "brake": "left" },
    { "name": "right", "pos": [0, 0, 0], "k": 0, "c": 0, "travel": 0, "brake": "right" }
  ],
  "limits": { "touchdownVsMax": 0, "gLimit": 0 },
  "sources": { "CD0": "source, page or table" }
}
```

Values are in SI inside the core. In the interface show knots, feet and feet per minute, as is usual in aviation, with the option to switch to the metric system.

### B7. The realism lever and the dev panel ("a lever for Ross")

The main principle: **the core always computes the full "truthful" physics.** Ease of flight is given by a separate layer of assists on top of it. Do not spoil the constants for the sake of arcade: this way the model stays honest, and the arcade is tunable.

**The main "Realism" slider 0–100.** It controls a set of assists:

- turn coordination (auto rudder);
- stabilization — a pitch and roll damper, return of the wings to the horizon;
- an angle-of-attack limiter (stall protection);
- auto trim;
- switching off the reaction torque, the P-factor and the slipstream at low realism;
- the strength of turbulence and gusts;
- the tolerance for landing hardness and for hits;
- ground help: against swerving on the takeoff roll, auto-hold on the runway centerline;
- stick sensitivity and exponent.

**Separate switches** for each assist, so that Ross can turn them on one by one.

**The dev panel** opens with a key (for example F2; do not use keys that the browser intercepts):

- live editing of ANY parameter from the aircraft JSON and the preset, with an instant effect;
- presets: "Arcade", "Easy", "Realistic", "Hardcore" plus your own; export and import of a preset as JSON through a "Copy" button and a paste field;
- time: pause, slow motion (×0.25, ×0.5), speed-up;
- quick teleport: to the runway threshold, to a final approach 3 km / 300 m, to cruise at 1000 m;
- telemetry over the screen and graphs for the last 30 seconds: α, β, IAS, vertical speed, load factor, CL, CD, rpm, thrust, forces on the struts;
- recording and playback of a flight (a deterministic replay from the inputs);
- performance counters: fps, frame time, physics time, draw calls, memory.

### B8. The world of step 1

- **An ordinary island in the ocean** a few kilometers across. The terrain is procedural, on seeded noise: coast, beach, hills, field, forest. Chunks and LOD, generation in a Web Worker, data passed through a transferable ArrayBuffer.
- **One airfield on the island:** an asphalt runway about 1000 × 30 m with markings, a taxiway, an apron, a parking area. The runway is leveled into the terrain.
- **Ocean to the horizon:** a cheap mathematical wave model (for example, sums of Gerstner waves in the vertex shader), sky reflection, haze. The budget is up to 2 ms per frame on Iris Xe. The wave height at a point is available to the core through the same surface query (principle A7.8).
- **Water contact in step 1:** the wheeled Trainer does not land on water. A touch is a "splashdown" event, that is, a crash with a clear screen and a restart. The threshold and the behavior are set in JSON.
- **Sky:** a procedural atmosphere with a color that depends on the position of the sun, distant fog and haze.
- **Clouds are a mathematical model.** Choose by budget: a layer computed by rays at reduced resolution with temporal accumulation, or impostors generated from noise, or low-poly ones. The limit is no more than 2–3 ms per frame on Iris Xe. Clouds drift with the wind.
- **Sound through Web Audio:** the engine depends on rpm (synthesis or short samples), the wind depends on speed, the stall horn, the gear touchdown and tire squeal, shaking on grass. Sound starts on a user gesture.

### B9. Cameras, HUD, controls

**Cameras:**

- from the cockpit, with the head turned by the mouse; the cockpit may be simple;
- from behind (chase) with soft following;
- a free orbit;
- a view from the tower for landings.

**HUD and instruments:**

- speed (IAS), altitude, vertical speed, heading, attitude indicator;
- throttle and rpm, flaps, trim, a stall and angle-of-attack indicator, brakes;
- compact and readable. The classic "six pack" in the cockpit, if possible.

**Controls:**

- keyboard: give a reasonable layout and show it in the help;
- the mouse as a yoke with pointer lock;
- gamepad and joystick through the Gamepad API with calibration and dead zones;
- do not use combinations that the browser intercepts: Ctrl+W, Ctrl+T, Ctrl+N, F5, F11, the Alt menu;
- all input devices go into one API `setControls()` (principle A7.4).

### B10. Assets

- **The aircraft model:** your own low-poly or CC0. glTF with Meshopt or Draco compression, KTX2/Basis textures. Separately: moving ailerons, rudders, flaps, the propeller (with disc blur at speed), wheels and shock absorbers.
- Record the license of every asset in `assets/LICENSES.md`. Only CC0 or your own.
- **The load budget for step 1:** everything together with assets — up to 10 MB, the engine and code as small as possible (the goal is up to 1 MB in gzip without assets). First playable, then details load in later.

### B11. Performance

Goals on Ross's laptop (Iris Xe, 1080p):

| Metric | Goal |
|---|---|
| Frames | a stable 60 fps; the worst 1% of frames not below 45 fps |
| Physics | up to 1 ms per frame |
| Clouds | up to 3 ms |
| Time to first flight | up to 5 s on a 50 Mbit/s channel |
| Memory | up to 500 MB |
| Behavior in the background | on a hidden tab the render stops |

Techniques:

- instancing, frustum culling, LOD;
- a limit on devicePixelRatio and dynamic resolution on drops;
- no post-processing chains except cheap ones;
- precompiling shaders before the start;
- no garbage for the GC in a frame;
- heavy generation in a Web Worker.

Measure, do not assume. Put the numbers in the report.

### B12. Tests and validation

**Unit tests of the core:**

- ISA matches the standard table;
- the trim solver converges;
- static stability by the signs of the derivatives;
- saving and restoring the state gives the same trajectory;
- replay determinism.

**The test-pilot bot (headless, in Node):** a script through the same `setControls()` flies a pattern: takeoff roll → liftoff at the nose-wheel lift speed → climb at the best rate-of-climb speed → a circuit over the airfield → approach → landing → landing roll. It writes CSV telemetry. This is also the prototype of the future agent API, but do not build MCP.

**The validation table** (re-check the goals against the POH; tolerance ±10–15%, at realism 100):

| Check | Reference of the C172 class |
|---|---|
| Stall, clean wing, low throttle | about 48–53 knots CAS |
| Stall, full flaps | about 40–48 knots CAS |
| Nose-wheel lift | about 55 knots IAS |
| Takeoff roll, sea level, MTOW, ISA | about 270–300 m |
| Rate of climb at ground level, MTOW | about 650–750 feet/min |
| Best rate of climb (Vy) | about 74 knots IAS |
| Best glide | about 65–68 knots IAS, glide ratio about 9:1 |
| Cruise at 75% power | about 110–124 knots TAS (depends on altitude) |
| Landing roll after touchdown | about 170–200 m |
| Roll rate at full aileron | check against the source |

Every row is an automatic test. If it does not match, find the cause, do not fit the number with one arbitrary constant. If you do fit it anyway, write down what and why.

**Browser tests** (Playwright or similar):

- the scene loads with no errors in the console;
- a scripted takeoff;
- a measurement of fps and frame time.

### B13. Repository structure (recommendation)

```
/packages/flight-core   # pure physics, no rendering deps; runs in browser, worker, node
/packages/client        # renderer, input, HUD, audio, dev panel
/data/aircraft          # trainer.json
/data/presets           # realism presets
/data/airfields         # step-1 airfield description
/tools/bench            # engine benchmark scenes
/tools/testpilot        # headless pattern-flight bot
/docs                   # research, ADR, physics model, sources, report, backlog
/assets                 # models, sounds, LICENSES.md
```

The repository and the working folder are given by Ross. If he has not given them, ask once at the start.

### B14. The result of step 1

1. A playable build: a command for a local launch and a production build as static files. Deployment to Ross's servers only with his permission.
2. `docs/research.md` — the research, in Russian.
3. `docs/adr-0001-stack.md` — the stack choice with the benchmark numbers.
4. `docs/physics-model.md` — how the model is built: axes, forces, assumptions, what is simplified.
5. `docs/physics-sources.md` — the sources of every number.
6. `data/aircraft/trainer.json` plus presets.
7. Autotests and the test-pilot bot, all green.
8. `docs/report-step1.md` — in Russian:
   - the validation table (goal / achieved / deviation);
   - performance measurements;
   - how to launch and what to test;
   - the list of levers;
   - known limitations;
   - proposals for step 2 — only as proposals.
9. `docs/backlog.md` — everything "found, not done".

---

## Part C. Rules of working with Ross

1. **Language.** Comments in code are in English only. Reports, ADRs, research and messages to Ross are in Russian. Translate foreign quotes into Russian.
2. **Speak like a human.** When you bring a decision to Ross, explain briefly: what the problem is, what the options are, what you advise. No internal codes like "Q-07" and no jargon without explanation.
3. **Write rarely.** To Ross only at checkpoints CP-1, CP-2, CP-3 or at a blocker that cannot be solved without him. No routine progress reports.
4. **No improvisation in infrastructure.** No changes to servers, domains, DNS, keys, environment configs and deployments without Ross's explicit "ok".
5. **Strictly within step 1.** Do not do what was not asked: extra refactorings, islands started "while at it", multiplayer, MCP. What you find goes into the backlog.
6. **Honest numbers.** All numbers in the report come from real measurements and tests, recalculated and consistent with each other. If you did not measure something, write so: "not measured". Do not pass wishes off as results.
7. **Handing over changes.** When you give changes for review, list only the files touched in this step, with paths.
8. **Licenses.** Only your own code and code under MIT, BSD, Apache or CC0 goes into the project; assets are CC0 or your own. Every borrowed number comes with a link to the source.
9. **Code quality.** Plain JavaScript (ES modules), no TypeScript. Errors are caught by tests, the linter (ESLint) and the formatter. Commits are small, with clear messages.

Start with phase 1. The first message to Ross is only at CP-1.
