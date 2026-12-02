# Step 1 report: the flight core in the browser

Date: 16 November 2026. Git tag: `kt3-step1`.

## 1. What came out

A browser flight simulator of the light aircraft Trainer. You open the page and stand on the island runway; you take off, fly a circuit and land. The physics are checked against the Cessna 172S flight manual. The ease of flight is set with the "Realism" slider («Реализм») from arcade to "like real life", and any aircraft parameter can be changed during the flight.

Contents:

- **Flight core** (`packages/flight-core`) — plain JavaScript with no dependencies; works in the browser and in Node. Six degrees of freedom, coefficient-based aerodynamics, a piston engine with a fixed-pitch propeller, landing gear with "brush" tyres, wind and turbulence, crashes.
- **Assist layer** — separate from the physics; the realism slider controls it.
- **Client** (`packages/client`) on three.js: an island with terrain, an airfield, an ocean with waves, sky, clouds, an aircraft model, four cameras, instruments, sound, keyboard, mouse-yoke, gamepad.
- **Developer panel** (F2).
- **Tests**: 37 automated tests of the core and the test pilot, a browser test with a takeoff.

## 2. How to run

Node.js 22 or newer is needed. In the project folder:

```
npm install
npm run dev
```

Open `http://127.0.0.1:8157` and press "Fly" («Лететь»). The server listens only on this computer.

A ready build for any web server (plain static files):

```
npm run build
```

The result is the folder `packages/client/dist`. I did not upload anything to any server.

Checks:

```
npm test              # core, assists, manual comparison, circuit flight
npm run validate      # comparison table
npm run pattern       # test pilot flies a circuit, telemetry to CSV
npm run test:browser  # takeoff in a real browser (needs npm run dev running)
```

## 3. What to test and how

The game starts on the "Easy" setting (realism 35): the aircraft holds the runway centreline itself, coordinates turns itself and does not let you stall.

1. **Takeoff.** B — release the parking brake, hold W to full throttle, at 55 knots press the ↓ arrow (pull back). Climb at 75 knots.
2. **Circuit.** Turn with the ← → arrows; throttle W / S; hold altitude by the right-hand scale.
3. **Landing.** F three times — flaps 30°; on final 65 knots; over the runway close the throttle (S) and pull the stick back smoothly. After touchdown — space (brakes). For practice: F2 → "Flight" («Полёт») → "Landing final" («Посадочная прямая»).
4. **Realism lever.** F2 → "Realism". Move the slider from 0 to 100 and repeat the takeoff: at 0 the aircraft almost flies itself, at 100 it pulls left on the takeoff run, you need the pedals (A / D), you can stall and strike the tail.
5. **Live editing.** F2 → "Aircraft" («Самолёт») → `mass` → `total`: set 800 instead of 1157 — the aircraft at once becomes livelier. Hovering over a parameter shows where the number comes from.
6. **Replay.** F2 → "Flight" → "Record" («Запись»), fly, "Stop" («Стоп»), "Play" («Проиграть»).
7. **Cameras** — keys 1–4 or C. **Mouse-yoke** — M.

The full key reference is H.

## 4. Comparison with the flight manual

All 18 rows are within tolerance. The table, the notes and the weak spots are in [validation-step1.md](validation-step1.md). In short:

| Check | Target | Result | Deviation |
|---|---|---|---|
| Stall, clean wing | 53 knots CAS | 51.5 | −2.9% |
| Stall, flaps 30° | 48 knots CAS | 46.9 | −2.3% |
| Takeoff run | 293 m | 308 | +5.0% |
| Takeoff distance to 50 feet | 497 m | 552 | +11.1% |
| Rate of climb at 74 knots | 730 ft/min | 764 | +4.6% |
| Best rate-of-climb speed | 74 knots | 79 | +6.8% |
| Glide ratio | 9.1 | 9.61 | +5.6% |
| Cruise 75%, 8000 feet | 124 knots TAS | 120 | −3.3% |
| Maximum speed at sea level | 126 knots | 125 | −0.7% |
| Landing roll | 175 m | 181 | +3.5% |
| Landing distance from 50 feet | 407 m | 377 | −7.4% |
| Roll time constant, 105 knots | 0.13 s | 0.11 | −15.1% |

The comparison runs on the "bare" core: without assists, in calm air.

## 5. Performance

Measurements — final build, Chromium 156, Intel Iris Xe integrated graphics, 1920 × 1080, in flight over the island, three runs of 20 seconds.

| Metric | Target | Result |
|---|---|---|
| Frames per second | 60 | 60.0 in all three runs |
| 99% of frames no longer than | — | 16.9–17.0 ms |
| Worst 1% of frames | not below 45 frames/s | 58.7–59.0 |
| Longest frame | — | 17.0–17.2 ms |
| GPU per frame (whole scene) | clouds up to 3 ms | 4.4–5.1 ms for everything together |
| Physics per frame | up to 1 ms | 0.04–0.09 ms in the browser; 0.006 ms in Node |
| Draw calls / triangles | — | 27–38 / 130–235 thousand |
| JavaScript memory | up to 500 MB total | 21–23 MB |
| Download size | up to 1 MB of code | 177 KB gzip (148 KB brotli), no assets |
| From opening the page to "ready to fly" | up to 5 s | 0.75–0.93 s from the local disk |

Caveats without which the numbers cannot be read:

- **The measurement ran in the hidden (headless) mode of the browser**, but on the real Iris Xe. I could not measure in a normal window: on this machine a test window that is not in the foreground gets 1 frame per second (the same story as at checkpoint 1; the cause was not found). Live counters are in the F2 panel — they are worth looking at by eye.
- **Spread between runs.** When the machine was busy, the island was built in 1.5 s instead of 0.65, and "ready" came after 2–3 s. In one 30-second run there was a single frame of 83 ms (worst 1% — 42.7 frames/s).
- **Not measured over the network.** 177 KB on a 50 Mbit/s link is hundredths of a second, so the estimate of time to flight is about one second, but that is a calculation, not a measurement.
- **Clouds not measured separately** — only the whole frame. The browser does not show video memory; by calculation the terrain textures take about 15 MB.
- **Stopping the render on a hidden tab** is implemented, but not verified by an automated test.

## 6. List of levers (F2 panel)

**Realism**
- a general slider 0–100 and four presets: "Arcade", "Easy", "Realistic", "Hardcore";
- the assists separately (0–1): turn auto-coordination, pitch damper, roll damper, wings-level return, angle-of-attack limiter, auto-trim, ground assist;
- physics: propeller effects, turbulence, tolerance for landing hardness and impacts, wing-drop stall, deep stall;
- stick: sensitivity, softness near the centre;
- your own presets: save, copy as JSON, paste from the field.

**Aircraft** — every number from `data/aircraft/trainer.json`: mass and inertia, geometry, lift and drag tables, all derivatives, flaps, ground effect, engine, propeller tables, landing gear struts, tyres, crash thresholds. Changes apply at once; you can reset, copy the whole file or paste your own.

**Flight** — pause, slow motion ×0.25 and ×0.5, speed-up ×2 and ×4; teleport to the runway threshold, to the landing final (3 km, 300 m), to the short final (1 km, 80 m), to cruise at 1000 m; recording and playback of a flight; dynamic resolution.

**Telemetry** — charts for 30 seconds: angle of attack, sideslip, speed, vertical speed, load factor, CL, CD, RPM, thrust, forces on the three gear struts. Can be shown over the screen.

**Controls** — keyboard stick deflection speed, mouse sensitivity; gamepad: dead zone, axis mapping, inversion, centre calibration.

**Weather** — wind (strength and direction), turbulence, cloud cover, sun height and azimuth, haze.

**Counters** (top of the panel) — frames per second, frame time, physics, render, GPU, draw calls, triangles, memory, resolution.

## 7. Where I departed from the brief

- **The aircraft model is built in code, not loaded from glTF.** It is our own low-poly asset with movable ailerons, rudders, flaps, propeller and wheels; nothing to download, nothing to license. Meshopt compression and KTX2 were not needed. The glTF pipeline is recorded in the backlog.
- **There are no six cockpit instruments.** The instruments are a flat layer over the screen in all views; the cockpit is simple (panel, glare shield, pillars, cowling).
- **The clouds are two noise layers**, not volumetric. They were chosen as the cheapest option.
- **There are no pictures or sound files at all**: everything is computed by maths, the sound is synthesised. Generation through Codex was not needed.
- **Checking in a normal browser window** did not work because of a quirk of this machine (see section 5).

## 8. Known limitations

- On "Hardcore" it is hard to fly with the keyboard: a key gives the stick full deflection. "Easy" and "Arcade" suit the keyboard.
- The spin is nominal; beyond the stall the model is simplified.
- The ground under the wheels is treated as horizontal — landing on a slope will be inaccurate.
- You cannot land on water: touching water is a crash (that is how it was meant for step 1). *Changed later: Vagabond became an amphibian, see section 11.*
- The test pilot lands at 59 knots — faster than it should; it does not flare the landing "like a human" down to the minimum speed.
- The conversion of manual speeds "indicated → calibrated" was made from reference points; I did not open the full correction table.
- I did not hear the sound: I only checked that it starts without errors.
- The gamepad was checked only by the code — I have no physical device.

Everything found but not done is in [backlog.md](backlog.md).

## 9. Proposals for step 2 (proposals only)

1. **A second airfield and a flight between islands** — the first meaningful route, and a check of world generation from JSON at the same time.
2. **A flying island** with a landing pad: the surface-query architecture already allows it.
3. **An amphibian aircraft** as a second aircraft file with floats — a check that the core is not tied to one machine.
4. **An interface for agents**: the test pilot already flies through the same `setControls / getState` as the keyboard; an MCP connection can be built on top of it.
5. **Moving the physics to a server** as a referee: the core already works in Node and is deterministic.
6. **A real cockpit with six instruments** and volumetric clouds — if you want beauty before the mechanics.

## 10. Fixes after the first flight (16 November)

Ross flew it and gave three remarks. What was done about each.

### 10.1. The stall warning buzzed all the time, the aircraft rocked up and down

This was my mistake in the assists, not in the physics. The auto-trim accumulated trim while you held "back", and in five seconds wound it up to the stop. After that the aircraft hung at a pre-stall angle of attack with the warning on and rocked. The angle-of-attack limiter did not prevent it: it watched only the stick, not the trim.

Reproduced with the scenario "a novice holds the key for 12 seconds after liftoff and releases it": the warning sounded 97% of the time in the air.

What was changed (`packages/flight-core/src/assists.js`):

- **The auto-trim is replaced by pitch hold.** Release the stick — the aircraft keeps the nose attitude it had. The stick always works directly.
- **The hold does not hold the impossible.** If the speed falls and the angle of attack grows, the nose itself lowers smoothly to a safe attitude and stays there.
- **The angle-of-attack limiter is now real:** it limits the whole elevator (stick plus trim) and keeps the angle 3° below the warning threshold, so the warning is silent while the limiter works.

In the same scenario after the fix: warning 0.8% of the time (a short moment at liftoff), no rocking, a steady climb of about 700 feet per minute. The scenario became an automated test.

### 10.2. The aircraft is heavy like a Boeing and slow — make it lighter and three times faster

Trainer is checked against the Cessna 172 flight manual, and I did not break its numbers. Instead a second aircraft was made, **Vagabond** — it is now the default. Trainer stays: the switch is on the start screen and in the F2 panel → "Aircraft".

| | Trainer | Vagabond |
|---|---|---|
| Mass | 1157 kg | 600 kg |
| Maximum speed at sea level | 125 knots | 379 knots (3.0 times more) |
| Stall, clean wing / flaps | 51 / 47 knots | 44 / 36 knots |
| Takeoff run | 308 m | 54 m |
| Landing roll | 181 m | 137 m |
| Rate of climb | 790 ft/min (best) | 5100 ft/min at 100 knots; not measured at higher speed |
| Roll rate at 100 knots | 53 °/s | 84 °/s |

The Vagabond numbers were measured with the same tools as the Trainer comparison; they are fixed by automated tests (`packages/flight-core/test/vagabond.test.js`).

Vagabond is a game aircraft, not a model of a real one. What had to be added to the core for it:

- **A different engine type.** A piston engine with a fixed-pitch propeller cannot pull both at 40 and at 375 knots. Vagabond has a nominal "turbine": thrust follows the throttle and hardly falls with speed. With the throttle closed, the propeller works as an air brake — otherwise such a clean aircraft cannot be slowed before landing.
- **Control load.** At high speed the stick deflects the control surfaces less, as it would for a live pilot. A full pull back at any speed gives about 4 units of load factor instead of destroying the aircraft (without it, at 350 knots it came to 15).
- **Powerful flaps** with high drag.

Both additions are described by data in the aircraft file; for Trainer they are switched off, its comparison with the manual did not change.

### 10.3. Keyboard control

The stick from a key now deflects and returns to centre about 1.6 times faster; on "Arcade" and "Easy" the excess sluggishness near the centre is removed.

### 10.4. State of the checks after the fixes

- `npm test`: 46 automated tests, all green (was 37).
- The browser test on Vagabond is green: liftoff about 7 seconds after releasing the brake, 60 frames per second.
- Trainer comparison with the manual: the same 18 rows, all within tolerance.

### 10.5. What to know

- **Vagabond looks like Trainer.** It has no separate model: the same picture with different flight data (in particular, the wingspan in the physics is 9.6 m, in the picture 10.9 m).
- **The test pilot flies a circuit only on Trainer.** Its speeds and coefficients are tuned for it; for Vagabond the automated tests checked takeoff, landing and the behaviour of the assists, but not a full circuit.
- **Vagabond is very lively:** it crosses the 8 km island in 40 seconds, and a climb of 5000 feet per minute quickly takes it into the clouds. If that is too much, thrust and drag are edited in F2 → "Aircraft" → `engine.thrustMaxN` and `aero.CD0`.
- **The engine sound of Vagabond is the same,** piston.

## 11. The archipelago, flying islands and landing on water (16 November)

Ross asked for: many different islands with different runways and landscapes, islands that fly, and for the aircraft to be able to land on water on "ski-wheels". This goes beyond step 1 (there, landing on water and flying islands were recorded as "do not do"); it was done at Ross's direct request.

### 11.1. The world: nine islands

Instead of one island there is now an archipelago of about 30 × 30 km. All islands are described by data in one file — `data/worlds/archipelago.json`: where it stands, of what type, which runways. A new island is a new entry in the file, no code changes needed.

| Island | Landscape | Size | Runway |
|---|---|---|---|
| Home | green hills, forest | 8 km | asphalt 1000 × 30 m |
| Dunes | desert, dunes | 6 km | asphalt 1400 × 35 m — the longest |
| Ember | volcano with a crater | 6 km | asphalt 520 × 22 m — short, at the foot |
| Frost | snowy mountains | 6 km | packed snow 800 × 30 m (slippery) |
| Lagoon | atoll: a ring of land around shallow water | 5 km | grass 600 × 22 m |
| Stacks | bare rocks out of the sea | 2 km | no runway |
| Skyhaven | flying, 650 m above the sea | 2.5 km | grass 520 × 24 m |
| Crown | flying, 1000 m above the sea | 3 km | asphalt 700 × 26 m |
| Aerie | flying, 1500 m above the sea — above the clouds | 1.5 km | grass 320 × 20 m — the hardest |

What matters:

- **The flying islands are real for the physics.** You can land on top of them and stand there, you can fly under them, and hitting the rock from the side or from below is a crash. The runway ends in a drop: beyond it is air.
- **The surfaces differ in friction:** asphalt, grass, sand, snow. On snow the braking distance is much longer.
- **Each airfield has its own buildings** and its own tower (the "from the tower" camera takes the nearest one).
- **The map** in the top right corner: islands, runways, the aircraft itself; flying islands are labelled with their altitude. The **N** key switches the scale (22 km → 8 km → hide).
- **The takeoff-run assist** works on any runway of the archipelago, not only the home one.

### 11.2. An aircraft on floats with wheels

Vagabond is now an amphibian — exactly the kind Ross described: two buoyant floats with the wheels standing in slots in them. Nothing needs to be switched: on asphalt it lands on the wheels, on water on the floats.

How it works in the physics (`packages/flight-core/src/sim.js`, description in `docs/physics-model.md`, section 14):

- Each float has four buoyancy points. The deeper a point is in the water, the harder it is pushed out — the aircraft levels itself and rocks on the waves.
- On the takeoff run the water first brakes strongly, then the floats come up onto the step, and the drag falls — as in a real seaplane.
- At low speed the water rudder works (from the pedals). The parking brake on water works as an anchor.
- The waves are shared by the picture and the physics: what you see is what rocks you.
- Crashes remain: a hard impact on water, the wing or propeller touching water. Trainer on wheels still cannot land on water.

Measured in automated tests (calm, full mass):

| | Result |
|---|---|
| Takeoff from water: time to liftoff / distance | about 13 s / 196 m (after the float fix from section 12; was 189 m) |
| Landing on water: touchdown speed | 48 knots |
| Roll on water to a stop | about 104 m |
| At anchor on waves for two minutes | stays, does not capsize, the propeller does not touch the water |

The numbers for water are our choice for a game aircraft; they are not checked against any flight manual.

### 11.3. How to try it

1. Open the game, start a flight. The aircraft stands on Home Island.
2. **F2 → "Flight":** buttons to teleport to any runway of the archipelago and the button **"On the water near home"** («На воду у дома»).
3. From the water: release the parking brake (B), full throttle, slightly back — after 13 seconds the aircraft is in the air.
4. Landing on water: flaps, close the throttle, touch down at 45–50 knots almost level. You can land anywhere in the sea and in the lagoon of the atoll.
5. Fly to a flying island: the nearest, Skyhaven, is visible from Home to the east, 650 m.

### 11.4. Checks

- `npm test`: **60 automated tests, all green** (was 46). New ones: floats (parking, takeoff, landing, water rudder, crashes), the island generator, every runway is flat and has the declared surface, the aircraft stands on all eight runways, takeoff from a flying island, two minutes on waves, takeoff from waves and landing back.
- The browser test is green: the aircraft stands on all 8 runways (three of them at altitudes of 672, 1024 and 1522 m), stays on water, takes off from water by keyboard; the flight recording repeats exactly.
- The Trainer comparison with the flight manual did not change: the same 18 rows within tolerance.
- **A start-up bug was found and fixed:** if the page was opened in a tab that was not yet on screen, only Home appeared out of nine islands. The automated tests did not see it — the bug surfaced when I opened the game in a normal browser panel. Now the browser test checks for it (on the old code it fails, on the fixed code it passes).

### 11.5. Performance with the archipelago

The same stand: Chromium in hidden mode, Intel Iris Xe, 1920 × 1080.

| Metric | One island (before) | Archipelago |
|---|---|---|
| Frames per second | 60 | 60 |
| Worst 1% of frames | 58.7–59.0 | 58.6–59.0 in six runs of seven; in one — 25.7 |
| GPU per frame | 4.4–5.1 ms | from 5.6 to 14.3 ms, jumps a lot from run to run |
| Draw calls / triangles | 27–38 / 130–235 thousand | 28 / 93 thousand (takeoff from Home) |
| JavaScript memory | 21–23 MB | 59 MB |
| Download size | 177 KB gzip | 188 KB gzip (156 KB brotli) |
| To "ready to fly" | 0.75–0.93 s | 0.9 s: Home Island is built first, the other eight are finished in the background for about 2 s more |

Honestly about the GPU spread: the same build in identical runs one after another gave 5.6, then 11, then 14 ms. I checked the last change to the labels separately (three runs with it, three without) — the spread is the same, it is not the cause. I did not find the cause of the spread; perhaps the machine was busy with something else. At 14 ms the margin to 60 frames per second is small — **this is worth looking at by eye in the F2 panel in a live window.**

### 11.6. What to know

- **The floats are a simplified model.** Eight buoyancy points, planing and drag by simple formulas. No spray, no wake on the water, the wave does not push the aircraft sideways, the wind on water turns it less than in real life.
- **Landing on a flying island is hard:** the runways are short, with a drop around. On Aerie, 320 m is almost the limit for Vagabond.
- **Slopes.** The runways are levelled, but off the runways the terrain under the wheels is still treated as horizontal (the reaction force ignores the slope).
- **Trees and buildings are not solid** — you can fly through them, as before.
- **The test pilot still flies the circuit on the flat test airfield** and only on Trainer. The autopilot does not land on a flying island or on water; the automated tests land on water with a simple control law, not "like a human".
- **Vagabond looks like Trainer on floats** — it still has no model of its own.
- **There is no water sound** (splash, planing noise).

## 12. "Landing too hard" on water (16 November)

Ross: I cut the throttle to zero, try to land on the water — every time "landing too hard", and by the speed I can see I come in too fast; I cannot make it slower.

### 12.1. What was wrong

This is the assists again, not the physics. Reproduced like this: throttle to zero, lower the nose with the "forward" key and release it. The "pitch hold" assist faithfully held the attitude it had at the moment of release — even 26° nose down. The aircraft dived all the way to the water: throttle at zero, and the speed grew, the vertical speed reached 50–60 m/s. That is why "I cannot slow down".

The second trap is the opposite: if you pull "back" near the water, the aircraft zoomed up, lost speed, and the stall protection did not let it raise the nose for the flare. It dropped at 7–8 m/s and nose down.

The third: even after a soft touchdown, during the roll on water the aircraft pecked its nose down by 5–9° and on a wave caught the water with the propeller.

### 12.2. What was done

- **A new assist, "Landing assist"** (`packages/flight-core/src/assists.js`). The aircraft is not allowed to meet the surface faster than a soft touch: the lower it is, the smaller the vertical speed allowed (0.7 m/s at the surface itself and 0.2 m/s more for every metre of height). Anything beyond that raises the nose: high up, this is a dive recovery, in the last metres, a flare. It works the same over water, runway and grass. At the surface it is allowed to use the lift reserve that the other assists keep in reserve (the stall warning at the moment of touchdown may sound briefly — as in real life).
- **Pitch hold no longer holds a steep dive:** release the key — the nose returns to a shallow descent (no steeper than 11°). You can dive, but only while holding the key.
- **Floats:** the lift from speed is now applied closer to the nose of the float (as on real ones: the front part cuts the water). The aircraft pecks its nose less on the roll on water. The first, stronger version of this fix doubled the takeoff run from water — the browser test caught it, a moderate one was taken.
- The assist is on at "Arcade" and "Easy", off at "Realistic" and "Hardcore"; between them it fades smoothly. A separate switch: F2 → "Realism" → "Landing assist".

### 12.3. Check

The new tool `tools/testpilot/beginner-landing.mjs` lands the aircraft the way a person who has never flown does: throttle to zero and one of eight manners — touch nothing, lower the nose and release, pull near the water, jab the key, and so on.

| | Before the fix | After |
|---|---|---|
| "Lowered the nose for 3 s and released", vertical speed at the water | 56–63 m/s, crash | touchdown 0.8 m/s |
| "Touched nothing", touchdown | 2.7 m/s | 0.9 m/s |
| "Jabbed the pull-back key near the water", touchdown | 8 m/s nose down, propeller strike | 1.2–1.4 m/s |
| 128 approaches to the sea with waves (two presets, four headings to the wave, with and without flaps, eight manners) | crashes in about a third | no crashes |
| The same approaches to land (32) | — | no crashes |

- `npm test`: **65 automated tests, all green** (was 60). New ones: all landing manners on land at "Arcade" and "Easy"; the same approaches without the assist end in a crash (so it is exactly the assist that works); 40 approaches to a real sea with waves; Trainer also flares; presets.
- The browser test, with real keys: takeoff from water, throttle to zero, nose down, all keys released — a dive to 43 m/s, touchdown at 0.9 m/s, the aircraft stands on the floats.
- The Trainer comparison with the flight manual did not change.

### 12.4. What to know

- **Touchdown speed without flaps is 50–100 knots** depending on the approach: the assist cancels the vertical speed, not the horizontal one. On water this is safe, but the roll is long. To land slowly (about 40 knots) you need flaps: key **F** — three presses, retract — **V**.
- **On "Realistic" and "Hardcore" there is no assist:** there, with the throttle at zero, the aircraft goes nose down by itself, and you must flare by hand. This is by design.
- **A late pull "back" with full flaps** still gives a hard touchdown (up to 6 m/s): the aircraft zooms up and loses speed at a height of 20 m. On "Easy" this is not a crash, but it is noticeable.
- **The assist does not look ahead:** it knows only the height under the aircraft. It will not save you from a mountain slope ahead.
- **You cannot "press down" to the water in a dive** on the light presets: the assist takes the stick away. For low flying, hold the height yourself — in level flight it does not interfere.

## 13. Cargo flights, coins and saving (16 November)

Ross: simple missions "from point A to point B", a circle as in GTA, boats come alongside and load, plus saving — so that after a crash you can load and replay. This is the first step beyond the flight core: the game now has a goal.

### 13.1. What it looks like for the player

1. In the top left corner — coins, the name of the flight and where to fly: distance and heading. On the heading tape and on the map — the target marker.
2. The loading place is marked with a **glowing yellow circle** with a column of light visible from afar. You must stop in the circle.
3. A truck arrives (at an airfield) or a **boat comes alongside** (on water), the crates fly over to the aircraft one by one. The circle fills around its circumference meanwhile, and there is a loading bar on the screen. If you move off, loading is interrupted.
4. The target changes to a **green circle** — the delivery place. Reach it, stop in the circle, unloading, coins.
5. **J** — the flight log: all flights, rewards, what is closed and why. You can take another flight or repeat a completed one for half the reward.

There are ten flights, from simple to hard: mail to Dunes, a catch from fishermen at sea, medicine to snowy Frost, spare parts to the lighthouse keeper by the rocks (landing on water), pearls from the lagoon, tools to the short runway by the volcano, letters to a flying island, ice for fishermen, crystals from Crown and a parcel to Aerie — the shortest runway above the clouds. The first two are open at once, the rest open as you complete them. Four flights require landing on water.

**The cargo is real by weight:** from 20 to 110 kg is added to the mass of the aircraft (for Vagabond it is 600 kg), it leaves the ground noticeably harder and climbs worse.

### 13.2. Saving

- **K** — save the game at any moment (not after a crash). **L** — load the last save.
- The game saves itself after every loading and after every delivery.
- After a crash there are two buttons on the screen: "Load save (L)" («Загрузить сохранение (L)») and "Restart (R)" («Заново (R)»). A crash with cargo — the cargo is lost, but the coins stay; if you load — the cargo is on board again.
- On the start screen a **"Continue"** («Продолжить») button appears with a description of the save.
- The whole flight state is saved: position, speed, control surface positions, throttle, flaps, cargo, coins, flight progress. The continuation after loading matches the original flight exactly — an automated test checks this.
- Saves live in the browser (on this computer, in this browser). There are two slots: quick and automatic; "load" takes the fresher one.

### 13.3. How it works

- **The rules are separate from the picture**, like the physics: a new package `packages/game-core` — missions, coins, saves. No browser and no rendering, works in Node.
- **Flights are data:** `data/missions/cargo.json`. A flight point is a place on an island runway or coordinates on water. A new flight is a new entry in the file.
- **Levers** (F2 → "Missions"): circle radius, the "stopped" speed threshold, loading and unloading time, reward multiplier, the share for a repeat flight, the penalty for a crash with cargo, coins. The same page has the buttons "put in the circle", save, load, reset progress.
- One thing was added to the flight core: the cargo mass (`payload`). For Trainer and the comparison with the manual nothing changed — the cargo is zero by default.

### 13.4. Checks

- `npm test`: **78 automated tests, all green** (was 65). New ones: a full flight from loading to coins; interrupted loading; a crash with cargo; points on water require floats; unlocking flights in a chain — all ten are completed one after another; a repeat flight; changing the flight in the log; saving and loading, including continuing the flight exactly; the cargo really makes the aircraft heavier; every flight point lies on its own runway or on open water; an aircraft standing in each circle (on wheels and on waves) counts as stopped.
- The browser test: loading → autosave → K → crash (cargo lost, crash screen) → L (cargo on board again, the aircraft in place) → delivery (+100 coins, next flight) → page reload → "Continue" (100 coins in place). All green, 60 frames per second.
- The Trainer comparison with the flight manual did not change.

### 13.5. What to know

- **Nobody has flown a flight from start to end in one piece.** In the browser test with the keyboard, only the very first action was checked — taxi from the start to the circle and stop in it (loading began). Into the other circles the aircraft is placed in the test by a command, it does not fly there; the flight between islands itself was checked earlier. Flying to the delivery circle and stopping in it is for Ross.
- **You must stop inside the circle** (radius 24 m). If you stand a metre from the edge, loading will not start, you must roll up. The radius is edited in F2 → "Missions".
- **The loading circle on Home is 70 m in front of the aircraft at the start**: release the brake, a little throttle, stop in the circle. On the other runways the circle is in the middle of the runway.
- **The boat and the truck are a simple animation**, not physics: they do not collide with the aircraft, the truck drives in a straight line. There are no people.
- **The coins have nothing to be spent on yet.**
- **Trainer** can carry only flights between runways: it does not land on water.
- **The save does not remember the aircraft edits made in the F2 panel**, nor the position of the "Realism" slider — the current ones are taken.
- **The download size grew** to 200 KB gzip (was 188).
- **The GPU frame time** still jumps from run to run (5–13 ms); I never found the cause.
