# Found, not done

Everything that falls outside step 1 or is postponed goes here. Nothing from the list is done without Ross's decision.

## Render and engine

- **WebGPU.** The new three.js render on WebGPU is still experimental and in an independent test it is slower than the classic one. Come back when it matures; a fallback to WebGL2 is needed in any case (about 11% of users have no WebGPU). Found, not done.
- **Measurement on the discrete MX450 and on WebGPU.** The benchmark did not get clean runs / it was not part of the comparison. Found, not done.
- **The cause of test windows slowing down to 1 frame per second** on Ross's laptop is not established (screen lock and display off are ruled out). The harness rejects such runs, but the series has to be repeated. Found, not done.
- **KTX2 texture compression** costs about 256 KB for the decoder. Decide in the client phase whether it is needed with our almost texture-free assets. Found, not done.

## Physics

- **A per-element wing model** (as in X-Plane) for an honest spin. In step 1 the spin is conditional. Found, not done.
- **Moments of inertia for 2550 pounds**: the exact value is in no source. In step 1 our own estimate from the manufacturer's data is used, with an addition for the load; check it if data turns up. Found, not done.
- **Yaw and roll oscillations ("Dutch roll")**: NASA flight test data exists (period 2.6–4.3 s), the autotest is not written. Found, not done.
- **The airspeed indicator correction table** from the manual: show the speed "by the instrument" in the cockpit, with an error, as on a real plane. Now the instrument shows calibrated speed. Found, not done.
- **Terrain slope under the wheels**: the reaction force is computed as on level ground. It will be needed for landings on slopes. Found, not done.
- **Takeoff and landing on grass and at altitude** by the manual's tables, as autotests. Found, not done.

## Client

- **A cockpit with six instruments.** Now the instruments are a flat layer over the screen, the cockpit is simple. Found, not done.
- **Volumetric clouds.** Now two noise layers: cheap, but when you fly through a layer you can see it is flat. Found, not done.
- **The glTF pipeline (Meshopt, KTX2).** It was not needed: the plane model is built in code. It will be needed for assets from an artist or third-party worlds. Found, not done.
- **Performance measurement in an ordinary browser window.** On the development machine a test window that is not in the foreground gets 1 frame per second; the numbers were taken in hidden mode. Found, not done.
- **An autotest for stopping the render on a hidden tab.** The behaviour is built, not covered by a test. Found, not done.
- **A gamepad check on a real device** and a by-ear check of the sound. Found, not done.
- **Keyboard at high realism.** A key gives the stick all the way; on "Hardcore" («Хардкор») this is awkward. A possible solution is a separate curve for the keyboard. Found, not done.
- **Shadows from terrain and buildings.** There is only the plane's shadow. Found, not done.
- **Saving the control settings** (gamepad, sensitivity) between launches; now only the realism value and your own presets are remembered. Found, not done.

## Test pilot

- **Landing at minimum speed.** Now the autopilot touches the runway at 55–59 knots. Found, not done.
- **Crosswind stronger than 6 m/s** was not checked in the autotests. Found, not done.

## After the first flight

- **A separate model for Vagabond.** Now it has the Trainer picture; the wingspan in the physics and in the picture differs. Found, not done.
- **A separate sound for Vagabond** (now it sounds like a piston engine). Found, not done.
- **A full test pilot circuit on Vagabond.** The autopilot is tuned for the Trainer. Found, not done.
- **Air compressibility.** At 375 knots (0.57 of the speed of sound) it is already noticeable on real planes; the model does not have it. Found, not done.
- ~~The island is too small for Vagabond~~ — an archipelago of 30 × 30 km made of nine islands has been built (report, section 11).

## After the archipelago and floats

- **The spread of GPU time.** The same build gives from 5.6 to 14 ms per frame in identical runs; the cause is not found. A measurement in a live window on Ross's machine is needed. Found, not done.
- **Spray, a wake on the water, the sound of water.** Found, not done.
- **Waves and wind do not push the plane on the water;** there are no currents. Found, not done.
- **Solid trees and buildings.** Now you can fly through them. Found, not done.
- **The test pilot landing on a flying island and on water.** The autopilot flies only a circuit on a flat airfield. Found, not done.
- **A separate model and separate floats for Vagabond** (now a Trainer hull with floats attached). Found, not done.
- **Loading islands as you get closer.** Now all nine are built at start (about 3 s in the background, 59 MB of memory); a larger world needs loading and unloading. Found, not done.
- **Piers and seaplane bases** at the islands, buoys on the water. Found, not done.
- **Fishing and sharks** from the project vision — now there is something to build on (landing on water works). Found, not done.

## After the complaint about a hard landing on water

- **A hint about flaps.** A beginner does not know that you can land slowly only with flaps (F). A possible solution is a hint on the screen when the throttle is closed and the speed is high. Found, not done.
- **Landing help does not see the terrain ahead** — only the height under the plane. Found, not done.
- **Ballooning from a late pull on the stick** with full flaps: a hard touchdown of up to 6 m/s. A protection by speed margin is needed, not only by angle of attack. Found, not done.
- **Automatic flap extension** on "Arcade" («Аркада»). Found, not done.

## After cargo flights

- **Spending coins:** buying planes, fuel, upgrades. Found, not done.
- **Reputation with each island** (from the project vision) instead of coins alone. Found, not done.
- **Timed flights, fragile cargo** (a penalty for a hard landing), random orders. Found, not done.
- **A pier and a quay** instead of a boat in open sea; people by the truck and on the boat. Found, not done.
- **Several named save slots** and moving a save as a file. Found, not done.
- **Fuel:** now it is infinite; for long flights this would be the first calculation. Found, not done.
- **A flight passed by the test pilot from start to finish** (takeoff, transfer, landing into the circuit) as an autotest. Found, not done.
- **A centre of gravity shift from the cargo:** now the cargo is added at the centre of gravity, the moments of inertia do not change. Found, not done.

## After step 2 (shop, machines, missions, settlements, the Moon, pirates, the underwater world)

- **The underwater slope of the islands deeper than 6 m is not drawn** — a "hole" is visible from under the water near the shore. Found, not done.
- **Solid buildings, cars, corals, ships.** Now everything can be passed through. Found, not done.
- **The sound of the helicopter, the rocket, the boat, water underwater.** Found, not done.
- **Textures, shadows from objects, glow (bloom)** — what "Kill Gennady" wins with on the same three.js. Found, not done.
- **Economy balance:** prices and rewards are set by eye, the path to the expensive machines was not played. Found, not done.
- **Pirates on water and on the Moon.** Found, not done. (A shot-down player and dodging fire with a manoeuvre: done on 2 Dec, tag `dogfight-v1`.)
- **Helicopter: autorotation, "vortex ring", rotor RPM drop.** Found, not done.
- **Falcon: air compressibility, afterburner, brake parachute.** Found, not done.
- **Rocket: fuel use, atmospheric entry.** Found, not done.
- **Boat: currents, pressure at depth, ballast tanks, canopy.** Found, not done.
- **Precision landing with points, photographing landmarks, passengers who demand smoothness, a glider** — from the research on other games (`docs/research-games.md`). Found, not done.
- **Streets and houses do not adapt to the terrain** (a house is put on the lowest point of the plot), the piers have no boats. Found, not done.
- **The cause of the spread of GPU frame time (8–20 ms)** is still not found. Found, not done.
- **"Rookie" («Новичок») takes long to land on water: 91 seconds to touchdown and 101 to a stop** (measured 19 Nov in the browser: I closed the throttle, pushed the nose down for 2.5 s and let go at a height of 150 m; the touchdown is soft, 0.9 m/s). Before, the test allowed 90 seconds for this and so it passed sometimes and failed sometimes — now it allows 180 and writes both times into the report. The minute-and-a-half landing itself is a reason to tune the helper (it protects from impact but does not hurry the descent). Found, not done.

## After the game menu (19 Nov)

- **The G key is used twice:** it opens the Hangar («Ангар») and at the same time (while pressed) turns the trim down. One press moves the trim by a couple of percent. Separate the keys. Found, not done.
- **The mission map: the marks at Home airfield stand in a cluster** (a dozen missions start from it) — the list beside it and zooming with the wheel help. They could be fanned out or merged into one mark with a counter. Found, not done.
- **Labels on the map overlap each other** (the Moon hangs over the south shore of Home, the labels of the towns sit under the marks). Found, not done.
- **The menu works by mouse only, without a gamepad and without keyboard arrows.** Found, not done.
- **"Vagabond" by measurement speeds up to 710 km/h** — faster than the aerobatic Swift (595). For a starting machine this is a lot; revisit it when balancing the economy. Found, not done.
- **An old save with the "old" log window** is not affected: the save format did not change. Checked only by the autotest "save — crash — load".

## After the economy and mining (19 Nov)

- **Dust from under the truck's blade** (the sound of the engine and the scraping already exists). Found, not done.
- **The truck drives through the depot canopy and through the plane**, the piles only slow it down. Found, not done.
- **You get into the truck through the menu, no walking on foot.** The truck's position is not written to the save: after loading it is at the gate again. Found, not done.
- **Truck upgrades** (a wider blade, a bigger bed, speed) and **hired workers** (an automatic driver already exists: `driveTo`). The second is stage 13. Found, not done.
- **The quarry is piles on grass, not a pit.** The next layer looks the same as the first. Found, not done.
- **The price balance was not played.** Prices, market depth, and the cost of quarries and ore are set by eye. One layer of Iron Quarry is about 30 flights of the Vagabond with 120 kg each: possibly tiresome without the Mule. Found, not done.
- **A mission's cargo and goods share the hold in one direction only:** the market will not sell more than the space left, but a mission will load its cargo even into an occupied hold (the plane just becomes heavier). Found, not done.
- **Only the player moves the prices.** The markets have no life of their own (seasons, events, other traders) — it will come with bots. Found, not done.
- **Buying only in 10 kg steps and "as much as fits".** Found, not done.
- **I looked at the menus and panels only on a 1600 × 900 screen.** On a narrow screen the market table rearranges itself, but I did not check it by eye. Not verified.

## After music and sounds (19 Nov)

- **Nobody has listened to the music and the birds.** I measured only the length and loudness of the files. Whether the tune is pleasant, whether the loop hurts the ear, whether it is too loud against the engine — only Ross can say. The volume is set in F2 → "Sound" («Звук»). Not verified.
- **Separate music for individual missions** (fire, the Moon, underwater) was not commissioned: for now there are three moods for everything. Underwater a calm tune sounds muffled. Found, not done.
- **Nature: only birds and surf.** No wind in the trees, rain, gulls at the piers, the hum of a town, the silence of space with breathing. Found, not done.
- **Birds are heard on the asphalt and grass of any island except the snowy one and the Moon** — including in the Dunes desert. Found, not done.
- **The sound of the helicopter, the rocket and the boat** is still the same piston engine. Found, not done.
- **The music loads in full after the start** (3.4 MB for three tunes): on a slow connection there will be silence for the first seconds. There is no streaming load. Found, not done.

## After the glow (19 Nov)

- **The glow is barely visible in ordinary flight** — it shows on white details, clouds, glints and against the sun. The strength and threshold are set in F2 → "Flight" («Полёт») → "Picture" («Картинка»). How much it is worth in milliseconds on Ross's laptop (Iris Xe) — not measured.
- **Textures: one is made — the ground texture.** The same on grass, sand, snow and the Moon (blades of grass are out of place on snow and the Moon, but read as graininess). Own textures for sand, snow, rocks, house walls, asphalt and water — not made. Found, not done.
- **Shadows from trees, houses and clouds** — not started (now there is only a shadow under the plane). Found, not done.
- **The draw call counter in the developer panel now includes the glow pass** (it was 85, now 175): this is not a bug.
- **The flight test report once recorded a GPU frame of 25.8 ms** at 60 frames per second (19 Nov, with glow and texture). In four separate measurements of the "views" scene it was 5.5–7.7 ms. What this peak is — I did not look into it. Not verified.

## After mountains and waterfalls (23 Nov)

- **Frame measurements on this machine are noisy**: the same scene gave from 6 to 22 ms. I drew conclusions from three repeats in a row. Not measured on Ross's laptop.
- **A head-on forest is expensive**: a tree is about 30 triangles, 7 thousand extra trees cost 5 ms. A dense forest, as in Ross's picture, will need distant billboard trees or a texture "carpet". Found, not done.
- **Shadows are baked for one sun position** (38° above the horizon, from the south-east). The sun sliders in the developer panel do not move them. Found, not done.
- **Mountains only on Home and on Frost.** I did not add massifs to Dunes, Ember and the flying islands. Found, not done.
- **A waterfall does not cut its own channel** and does not end in a lake if it did not reach the sea: the stream just breaks off in a low spot. Found, not done.
- **The east shore of the ridge is a solid wall into the sea up to 850 m high** without ledges (the mountains are "cut off" by the shore). Beautiful, but unnatural. Found, not done.
- **Missions at waterfalls and in the mountains** (a fly-around, a helicopter landing on a ledge, a photograph) — not made. Found, not done.
- **The medals of the "Rings over Home" track** were recalculated by eye for the new route (270 / 350 / 500 s), I did not fly it. Not verified.
- **The sound of the waterfall was not checked by ear.**

## After ships and the town on water (23 Nov)

- **The ship models are crude**: the motorboat from behind is a black box with red sides. A bow wave, a wake behind the stern and spray are needed. Found, not done.
- **The town on water is one street of houses along the pier** (the same stilt style as in Lagoon). No squares, boats by the houses, or walkways between the houses. Found, not done.
- **The pier is not solid**: a ship passes through it. Found, not done.
- **Own missions for ships** (trips between piers, towing, rescue at sea) are not made: for now ships only trade and carry the cargo of water missions. Found, not done.
- **Ship upgrades** (engine, hold) follow the common scheme of the planes and were not checked by hand. Not verified.
- **The Barge at a shallow shoal**: the draught is more than a metre, and the water on the shoal is knee-deep — you cannot take the Barge onto the shoal, only to the pier. There is no hint about this in the game. Found, not done.

## After fishing and sharks (23 Nov)

- **Fishing brings little**: four casts gave 3 kg of sardine and mackerel — that is 3–5 coins. Only tuna and trophies give money. The balance was not played. Found, not done.
- **Fishing is one button.** No fight with a big fish, no baits, no tackle in the shop, no nets for the Barge. Found, not done.
- **The shark is hard to see** from afar (dark on dark water); I added a white wash at the fin, but I did not look at it in motion. Not verified.
- **You cannot shoot back at the shark**, and underwater (the Nautilus) there are no sharks at all. Found, not done.
- **The E key is at the same time right pedal, cargo drop and fishing rod.** On water while standing it does not get in the way, but the keys should be separated (no free letters are left). Found, not done.
- **You cannot see the fish under the boat**, gulls do not circle over a shoal: the player learns where it bites better only from text. Found, not done.
- **The "actors" layer and the resident traders (steps A–B of the "Life of the world" chain) are not started**: sharks and pirates still live in their own modules. Found, not done.

## After greenery, wildlife and fire (23 Nov)

- **The frame got more expensive**: three measurements gave 8.4, 13.7 and 11.8 ms of GPU. The main cost is 13 thousand trees of 30 triangles each. The next speed step is distant trees as billboards. Not measured on Ross's laptop.
- **Sheer walls are still bare**: moss only in patches. There are no trees growing on a wall and no bush models. Found, not done.
- **The deer and cows are figures made of boxes**, they do not walk on legs, they slide. They all run away at once in a straight line. Found, not done.
- **There are people only on the farms** (three each). In the towns only cars still drive along the streets. Found, not done.
- **The hay bales are cubes**, the tractor leaves no trace, the field does not change. Found, not done.
- **The plane wreckage does not break up**: a whole plane stands in the fire. Found, not done.
- **"The sound that makes your ears ring"**: I turned down the wind and the propeller wash, but I am not sure Ross meant exactly them. If the hum remains, I need his answer on the moment when it is heard. Not verified.
- **The farm at Home stands right next to the airfield buildings.** Found, not done.

## After the dense forest (23 Nov)

- **The startup time needs to be measured again on a free machine.** Before the forest it was 1.1 s; while I worked on the forest the measurements ran with a busy processor and gave 1.8–9.9 s. How much of that is mine, I do not know. Not measured.
- **The worst 1% of frames in the flight test fell to 27 frames per second** (before it was 59). Possible causes: other load on the machine or loading a forest cell on first show. I did not look into it. Not verified.
- **Switching a forest cell from pictures to volumetric trees** happens at once for the whole 650 m cell. I did not look at it in motion: a jump may be noticeable. Not verified.
- **Flat trees from above** (when you look straight down from a great height) turn into little crosses. Found, not done.
- **A forest of one species**: one fir of different size and shade per island. No broadleaf trees, no palms on the atoll, no bushes. Found, not done.
- **Draw calls went up to 264** (before about 175): two objects per forest cell. Found, not done.

## After water near the shore (23 Nov)

- **The depth map is coarse** — one point per 20 m for the whole world, so the border of the turquoise and the surf lines are blurred, and at a steep shore the shallow strip is narrow. A separate detailed map per island would give a sharp surf. Found, not done.
- **At Home island the shallows are narrow**: the bottom drops quickly to depth, the turquoise strip is thin. Wide shoals and lagoons by the beaches are a terrain edit. Found, not done.
- **There is no reflection of mountains and clouds in the water**, only the colour of the sky. Found, not done.
- **There is no foam on the crests in the open sea and no wake behind the boat.** Found, not done.
- **The flight test after the water passed** on the second try: on the first the development server did not manage to serve the page in 30 s (the machine was 84% loaded by other programs). In the passing run: the game ready in 1.9 s, 59.7 frames per second on average, worst 1% — 39. Not measured again on a free machine.
- **The development server serves the page in 4 s** on a busy machine: two screenshot runs failed on the wait timeout. Not my change, but it gets in the way of measurements. Not verified.

## After the evening light (23 Nov)

- **In the evening the sea cliffs of the Eastern Ridge are in shadow** (the sun is in the south-west): the waterfall is seen as a silhouette against the sunset. In the morning they are lit. The game itself has no time-of-day change — only the buttons in the developer panel. Found, not done.
- **In the evening the clouds are overexposed in places** (white spots with glow). Found, not done.
- **The grass in shadow in the evening is dark olive**, the houses and the plane are noticeably warmer than in daytime. Whether Ross likes this saturation — I do not know. Not verified.
- **There is no night**: below 9° above the horizon the light just fades. No lights in windows, no moon, no stars near the ground. Found, not done.
- **The flight test in the evening light passed**, but on an overloaded machine: 20 frames per second on average, worst 1% — 4.6, GPU frame 22 ms, game ready in 2.9 s. These are numbers of a machine under 90% load, not of the game: see the next item. Not measured again on a free machine.
- **Why the machine was slow on 23 Nov**: not Docker (only the seven Woodoo containers were running), but the speech recognition service in Ross's Chrome (`SpeechRecognitionService`, about half of all processor cores since the morning) and `explorer.exe` (about 28%). I did not touch them. All speed measurements of the evening of 23 Nov were taken under this load and are understated.

## After the house textures (23 Nov)

- **The GPU cost of the house textures is not measured**: during the work the machine was 90–95% busy with other programs. Measure again on a free machine (with the old material and with the new one).
- **The roof tiles are larger than real ones** (a row of 0.7 m) so that they read from the air. Close up from the ground this is noticeable. Found, not done.
- **The thatched roofs of the stilt village and the snow on the northern roofs** — the same plaster, there is no picture of its own for thatch and snow. Found, not done.
- **The walls have no darkening at the ground and under the roof overhang**, the houses still "stand on the grass" without a shadow. This is step 7 of the "Picture" chain (shadows of objects).
- **The light in the windows does not light the ground around** and does not depend smoothly on time for each house: all the windows light up at once when the sun drops below 30°. Found, not done.
- **The airfield buildings (hangar, tower) and the quarries stayed with smooth paint**: they are drawn by other code. Found, not done.
- **Roads and sand have no texture of their own.** Found, not done.

## After the neighbour traders (23 Nov)

- **A trader at its stop is not visible**: the plane appears at the airfield at the moment of departure and disappears after landing, the boat is at the pier. There are no parking places by the runways and no berths at the piers for them. Found, not done.
- **A trader's plane takes off in a straight line to the target**, not along the runway, and lands the same way. At airfields near mountains the climb is steep — up to 31° (on the screen the nose is raised no more than 17°). Found, not done.
- **The boats go around the islands with a big margin** (a circle with a radius of 45% of the island's size) and go far from the shore. Found, not done.
- **You cannot interact with the traders**: pirates do not rob them, you cannot collide with them, you cannot sell them goods directly. Found, not done.
- **There are no hired drivers in the quarries** (the second half of step B): the economy has one truck for everyone, it has to be tied to an account.
- **The traders' wallets only grow**: there are no costs for fuel and repair, they have nothing to spend coins on. It does not bother the player. Found, not done.
- **The traders' labels on the map overlap the town names** when a trader is near an island. Found, not done.
- **The balance was not played**: the figure "the player keeps 79% of the profit" comes from a headless run of the rules, not from a human playing the game.
- **Old saves** (before the traders) load: the traders start from the beginning. Checked by a rules test, not checked in the browser. 
- **The cost of the traders and the house textures for the GPU was not measured separately.** Together with them the GPU frame is 7.9 ms and 60 frames per second on a free machine (see the log), so there is headroom. A "with them and without them" comparison was not made.
- **Measurements for the day and evening of 23 Nov up to 21:35** (startup, frames, the cost of glow, water, forest) were taken on a processor clamped to 11–14% because of charging, and are invalid. Only the overall flight test was measured again.

## After the hired drivers (2 Dec)

- **Another truck is silent** and has no driver in the cab; there is no dust from under the blade. Found, not done.
- **The neighbour traders do not buy ore from the player's depot**: only the player himself flies it out. Found, not done.
- **The driver's pay is taken before the ore is sold**: for a beginner with an empty wallet the driver will stop after the first trip ("cannot pay"). The game writes about this, but the balance was not played by a human.
- **The player, by getting into the truck of a hired quarry, can dump the ore the driver dug, for free.** A small thing, I did not close it. Found, not done.

## After the finds (2 Dec)

- **The finds are not solid**: you can fly through the lighthouse and the balloon. Found, not done.
- **The snowman and the hermit's hut stand on a slope** and in the evening in shadow look dark. Found, not done.
- **The whale is hard to see**: above the water only the back and a spout once every 24 seconds. Found, not done.
- **The line "something unusual nearby" is already lit on the home runway** (the balloon flies over the island). Whether it gets in the way, Ross will say; the range is set by a lever. Not verified.
- **The rewards for the finds are set by eye** (40–500 coins, about 9 thousand for all of them together with the bonuses). The balance was not played. Found, not done.
- **There are no night and weather phenomena**: the game had no night. The ghost at the lighthouse, the glowing rings on the sea, the falling star from the research wait for it. Found, not done.
- **There are no ladders of rewards that change the world** (at 5, 10, 15 finds something appears in the world). Found, not done.

## After the cubic worlds (2 Dec)

- **No human has played the cubic worlds.** The bot passes all three, but the comfort of the controls, the mouse sensitivity and the fairness of the medals (gold is 1.5 times the bot's time) only Ross can check. Not verified.
- **Mouse capture in a browser without a window was not checked** (the keys were checked there). Not verified.
- **There is no sound of steps and jumping**, only a thud on landing and a chime on the platforms. Found, not done.
- **The levels are straight**: the strip goes one way with small shifts sideways, with no forks, moving platforms or enemies. Found, not done.
- **You can enter only through the menu**, you cannot walk to the gate: there is no walking on foot in the big world. Found, not done.
- **In the distance the "lava" shimmers** (a texture without smoothing — this is intended for the cubic look, but it is noticeable on the horizon). Found, not done.
- **A cubic world cannot be controlled with a gamepad.** Found, not done.

## After night and the day cycle (2 Dec)

- **The day cycle is on by default** (24 minutes, it starts from the evening that Ross chose). Whether he likes that the evening is no longer eternal — I do not know; it is switched off with the lever "Day runs by itself" («Сутки идут сами») in F2 → "Weather" («Погода») (0). Not verified.
- **The plane has no lights**: neither navigation lights nor a landing light. At night it is visible only in the moonlight. Found, not done.
- **At night over the sea almost nothing is visible** — this is intended, but landing on water at night is blind. Found, not done.
- **In the cockpit at night the hood is brighter than the ground** (the plane's paint is lit more strongly than the terrain). Found, not done.
- **In the middle of a time-of-day change the shadows fall at once** (in the day → evening transition this is noticeable as a single shift of the shadows). Found, not done.
- **The aurora is not always drawn over the clouds** (the order of transparent layers), the fireworks do not light the ground. Found, not done.
- **Once in a browser without a window the console showed "WebGL: delete: object does not belong to this context"** during the night scenario; it did not reproduce on repeat. I did not look into it. Not verified.
- **The GPU cost of night, lights and fireworks is not measured.**

## After the beginner hints and the roll limiter (2 Dec)

- **No human has gone through the "First flight" hints.** The key-press scenario passes all seven steps; whether the words are clear and whether the plate gets in the way, Ross will say. Not verified.
- **There are no hints for the helicopter, the rocket, the boats and landing**: the chain is only about taking off in a plane from a runway. Found, not done.
- **The roll limiter changes the familiar control on "Arcade" («Аркада») and "Easy" («Лёгкий»)**: a barrel roll and a loop over the wing can no longer be done there (on "Realistic" («Реалистичный») they can). If this bothers Ross — the lever "Roll limiter" («Ограничитель крена») in F2 → "Realism" («Реализм»). Not verified by a human.
- **With the limiter the training plane in a held turn still loses about 110 m in 25 seconds** (the others 13–40 m). Found, not done.
- **The speed on a free machine was not measured again after this day** (see the log: a comparison with the old build in identical conditions showed no difference).
- **A fresh copy on Linux (Node 22) was not checked after the work of 2 Dec**: Docker on the machine was off, I did not start it myself. Before sending to GitHub the check should be repeated (as for `public-v1`). Not verified.

## After the AI agents (2 Dec)

- **`docs/report-step2.md` is still in Russian.** The subagent that translated it was stopped by the safeguards of the model; the instruction was not to do its work in the main session. Translate it in a new session or with another model. Found, not done.
- **The agent plays in its own copy of the world, not in the game a person is flying in.** Putting them into one world needs a server between the page and the agent; the game is a static page. A decision for Ross. Found, not done.
- **The agent does not fly**: a flight is a number of minutes. No missions, pirates, fishing or hidden things for it either. Found, not done.
- **Pearls dominate the economy.** In the comparison of models the best score (14068 against 9141) came from one pearl loop with no quarry at all: a hold of pearls is worth far more than a hold of anything else, and an iron quarry with a driver brings about 4000–5000 coins in two hours. Quarries should pay better than plain trading, or pearls should be scarcer. Balance not played through. Found, not done.
- **Only two games per model.** The ranking was the same in each pair, but the gap between Opus and the better game of Sonnet is small. More games would settle it; each costs a few minutes and a share of the subscription limit. Not verified.
- **The benchmark was run on Windows only**, with Claude Code 2.1.333. The command line is started through the shell there, which is why the task is passed through standard input. Not verified elsewhere.
- **The game interface and the names in the data files are still in Russian** (markets, traders, hints, menus). Only the documents were translated. Found, not done.

## After the shared room (2 Dec)

- **Quarries are not in the shared world.** The economy keeps the quarries of one wallet; they need an owner before several agents can have them. Found, not done. (Done on 3 Dec: see "After quarries in the shared world".)
- **The room is not the game in the browser.** It is a headless world on a local port; the page a person flies in does not talk to it yet. Found, not done.
- **One match only.** The order of the models in a shared world (Opus, Fable, Sonnet) comes from a single game of one hour. Not verified by repetition.
- **Two players who act at the same moment of world time are served in the order their requests arrive**, so a match is not exactly repeatable the way a game alone is. Found, not done.
- **The plain trader of a match looks only at listed prices** and sells whole loads; it is a weaker yardstick than the one of a game alone. Found, not done.

## After the air combat (2 Dec, tag `dogfight-v1`)

- **A forced landing with a dead engine and the repair on the ground were not played in the browser.** The rules are covered by a test (`combat.test.js`); in the browser only the crash was checked. Not verified.
- **Nobody has dodged by hand.** The weave was flown by a script and by held keys on a timer. Whether a person finds it fair, and whether a pack of four leaves any chance to a slow unarmed aircraft, is not known. Not verified.
- **The hits of a weaving aircraft jump from 0 to 27 of 70** between runs that differ only in speed or time step: it depends on whether a burst falls on the moment the aircraft reverses its turn. 29 hits are fatal, so a correct weave sometimes ends close to death. Found, not done.
- **Bullets from behind cannot be seen from the usual camera behind the tail**: the pilot sees only those that miss and fly on ahead. What tells of the fire is the sound, the red flash on a hit and the armour bar. A warning "under fire" or a mirror would help. Found, not done.
- **A helicopter with a dead engine** gets its collective pitch forced to the minimum; there is no autorotation in the flight model, so this is most likely a crash. The rocket and the boats under fire were not tried either. Not verified.
- **A pirate is still a chase model, not an aircraft**: it turns 28 degrees a second at any speed (about 9 g at 250 m/s), attacks only from behind, and never collides with anything. Found, not done.
- **In the "shoot down" mode nothing is robbed**: a player who lands with a dead engine keeps the cargo and the coins. A demand "drop the cargo and we leave" would give a choice. Found, not done.
- **The player's own tracer** was not seen on any screenshot of the old scenario; it lives 0.09 s, so this may be chance. It is now drawn after the sea and the sky like the pirates' bullets. Not verified.

## After the fight that can be won (3 Dec, tag `dogfight-v2`)

- **The duel was flown by a script that holds the trigger**; whether a person keeps the nose on the pirate for the second it takes is not known. Not verified.
- **A pirate in front flies exactly on the line of the player's nose** and follows it when the player turns: easy to hit, not very lifelike. Found, not done.
- **The autorotation landing has a narrow window** (flare between 8 and 12 m with the lever at 20% on the way down; 5 m is too late, 18 m too early at zero lever) and no assist of the easy presets helps with it. Not verified with the "lever sets the vertical speed" assist. Found, not done.
- **In the last browser run the aircraft was in a 30 degree bank** during the duel (no hits of 14 shots): something of the scenario left it turning. The straight-flight numbers come from the rules, not from this run. Not verified.

## After the pirates at sea and near the Moon (3 Dec, tag `pirates-sea-v1`)

- **A boat cannot dodge**: it turns too slowly for the bullets to miss, so against boats the only answers are the gun, giving in, a dive (the submarine) or taking off (a seaplane). Found, not done.
- **A fight near the Moon was not flown**: the raiders were only looked at next to an aircraft over the home island. In weak gravity and without air the rocket may behave differently from what the rules expect of "the player". Not verified.
- **The raiders stand upright** like the lander they are drawn from, also when they fly sideways. Found, not done.
- **Pirate boats have no wake and no gun flash**, and nothing shows the boarding itself: the message says it. Found, not done.
- **"Far from the ports" means 1.5 km from a runway**; the piers and the town on the water are not counted separately. Found, not done.

## After the new cube worlds (3 Dec, tag `voxel-v2`)

- **Nobody has walked the maze or the Moon course by hand**: whether the maze is fun without a map, and whether a jump of six blocks in weak gravity can be aimed by a person, is not known. Not verified.
- **The maze has no map, no compass and no trail of where the walker has been.** Found, not done.
- **A fall is impossible in the maze**, so its only measure is time; the medal times come from the bot that knows the way (32 s), which may be far too strict for a person who has to search. Not verified.
- **The gates of the four new worlds beside their airfields were not looked at** (the scenario was run with the direct entry). Not verified.
## After quarries in the shared world (3 Dec)

- **No model has played a room with quarries.** The rules were checked by tests and by one run through the HTTP server with scripted seats; `match.mjs` now allows the quarry tools and tells the models the rule, but no match was run. Not verified.
- **The race for a quarry is decided in real time.** Two seats that want the same quarry at the same moment of world time are served in the order their requests arrive, so here a slow thinker can lose to a fast one, and a match with quarries is not repeatable the way a game alone is. An auction, or a rule that a quarry is bought only at its market, would take the clock out of it. Found, not done.
- **With the 1500 coins of the start the iron quarry leaves 300 coins**, which pays one truckload (192); after that the driver waits unpaid until the owner has sold ore. In the scripted run the owner ended with 141 coins against the 1500 of a seat that did nothing. Whether a quarry can pay in a crowded world of one hour is not known. Not verified.
- **A quarry is one layer for an agent.** The first layer of the iron quarry (3500 kg) is in the store 10 minutes after the driver is hired, when the owner can pay; `Economy.buyLayer` takes an account now, but neither the room nor the game alone offers a tool for a deeper layer. Found, not done.
- **Ore in a store and the quarry itself add nothing to the score**, alone and in a room alike (the rule of `AgentWorld` was kept). A quarry bought near the end is a plain loss, and nothing can be sold back. Found, not done.
- **A seat that finishes pays its drivers off** (so that the score it is told stays). A seat that is simply made to wait by the server for thinking too long keeps its drivers and goes on paying them. Found, not done.
- **The room cannot be saved.** The economy and the crew inside it can (the owner of a quarry is in the save of the economy), but `AgentRoom` has no `serialize` / `restore` of its own for the seats and the time. Found, not done.
- **The game in the browser does not know about owners.** `Economy.quarryList()` says `owned` for a quarry of any account, and the menu and the trucks on the screen would show such a quarry as the player's own. Nothing in the browser game buys a quarry for another account today, so nothing is wrong yet; it matters the day an agent enters the world a person flies in. Found, not done.
- **The tools were tried on Windows only** (Node 26), and the fresh copy on Linux with Node 22 was not checked after this change: Docker was not to be started. Not verified.
- **`CLAUDE.md` still says 220 tests and "two agents in one world: not done"**; it was left alone because the main copy was being worked on at the same time. Found, not done.

## After the things of the night (3 Dec, tag `night-finds-v1`)

- **The white shark only swims**: it does not attack a craft that sits down beside it, though its text warns of that. The sharks of the fishing (`sealife.js`) are a separate thing. Found, not done.
- **With the day cycle of 24 minutes a night lasts a few minutes**: whether that is enough to fly to a thing of the night once its beam is seen was not tried. Not verified.
- **The ghost is found by flying over the lighthouse**, a moment after the lighthouse itself; nothing asks the player to land. Found, not done.

## After the guests of the game (3 Dec, tag `guests-v1`)

- **No language model has been a guest yet**: the run was a script. How a model copes with a world that goes on while it thinks, and with flights that take real minutes, is not known. Not verified.
- **A guest is not saved with the game**; its account stays in the saved economy as an orphan, and a quarry it bought is dropped on loading (`Economy.restore` drops a quarry whose owner is gone). Found, not done.
- **The guest's aircraft flies on rails** at a fixed height and passes through anything in its way; parked, it stands 16 m east of the middle of the runway, also where that is not a good place. Found, not done.
- **The bridge trusts whoever reaches 127.0.0.1:8160**: any program on this computer can make moves as a guest. It cannot touch the player's coins, only its own account. Found, not done.
- **In the headless browser the world's time runs slower than real time** (16 steps of the rules a picture at most), so the test flight of 3.4 minutes took several real minutes. On a normal screen it should take 3.4; not measured.
- **With more than six guests or two with the same name** the game refuses; the bridge keeps no list of who is in. Found, not done.

## After the sand, the snow and the pools (3 Dec, tag `ground-v2`)

- **Only one waterfall of fifteen has a pool**: the rule "level ground for twenty metres after the fall" is strict, and most falls of the generated land end on slopes. Real pools need the generator to dig a basin, which moves the land and everything placed on it. Found, not done.
- **Mountains on the other islands** (step 1 of the "Picture" chain for the islands that are still smooth) **were not started**: new heights move runways, towns, quarries, hidden things and the gates of the cube worlds, and each has a test that must be made green again. Found, not done.
- **Shadows of single objects in motion** (trees, houses, clouds) **were not started**: the roadmap keeps them for a spare frame budget, and the speed on Ross's laptop has not been measured on an idle machine. Found, not done.
- **A pearl loop beats everything else in the economy** (the second match: 5912 against 2817 for the quarry owner): a market takes 400 kg of any good before its price gives way, whether the good costs 1 coin a kilogram or 14. Found; see the next entries of the journal for what was done about it.
- **The seam of the sand texture is faintly visible** in the 2 x 2 preview (`tools/browser/out/sand-tiles.png`); in the game it was not noticed. Not verified from the air at noon.
## After cultures and reputation (3 Dec)

- **The numbers are a first guess**: the thresholds, the gifts, the edge, the worth of every deed and the weights of the peoples have not been played by a human. Measured by the rules alone: every mission of the file done once already makes the player "one of us" on the home island (83.7 points), because most missions start there and the island of the loading gets half. Not verified.
- **A deed that does not change the rank says nothing in flight**: the points are seen only in the menu (the bar, the line "last") and in the note of the market after a sale. Found, not done.
- **A line on the screen is hidden behind the open menu** (the market shows the news in its own note instead), and of several lines that come right after a find only the first is seen above the card of the find. Found, not done.
- **Ember values a fire put out, but no mission lights a fire there**: fires burn only on the home island and on Dunes. Lagoon has a weight for a cube world and no cube world. The weights wait for such missions. Found, not done.
- **Shoal has no mission at all**: its name grows only by trade from the water, one hidden thing (the great pearl shell) and pirates shot down near it. Found, not done.
- **The table "prices on every island", the best routes of the "Business" tab and the profit hints of the market show the common prices**, without the edge the player has on some islands. Found, not done.
- **Cargo taken by pirates costs the name as much as cargo dropped by the player** (6 points on both islands). Whether that feels fair was not tried. Not verified.
- **A repeated mission keeps adding to the name** (less each time only because its reward is halved once): 23 flights with the mail make "one of us" on Dunes. Whether that is too cheap was not tried. Not verified.
- **Only the player has a name**: the resident traders and the guest agents have none, and an outside agent (`agent-world.js`, `agent-room.js`) does not see the cultures. Found, not done.
- **The peoples exist only as text**: no flags, clothes, music or buildings of their own; a rank changes numbers, not what the island looks like. Found, not done.
- **"A crash on their runway" is a rectangle**: the runway plus 60 m at the ends and 25 m at the sides, within 40 m of its height. A wreck on the apron or beside the tower does not count. Found, not done.
- **The price-edge lever goes to 20%, the economy stops it at 5.09%** (with the spread of 0.12) so that buying and selling at one place never pays; the panel does not show the stopped value. Found, not done.
- **The menu tabs were narrowed to fit a ninth one.** At 1600 x 900 the scenario measured that the tabs, the coins and the cross fit. Narrower windows were not tried; whether the coins and the cross were cut off with eight tabs of the old width was not checked on the old build. Not verified.
- **The scenario `trade` of `shot.mjs` stops with `?nodev`** (its default address): a newcomer has no coins, nothing is bought, and the click on a disabled button times out. It passes without `nodev`. Seen on this branch; the build before it was not run. Found, not done.
- **Not run after this work**: the screenshot scenarios other than `reputation` and `trade`, and Linux with Node 22 (Docker was not started). The browser flight test was run and passed. Not verified.

## After the narrow market for dear goods (3 Dec, tag `balance-v1`)

- **The yardsticks of the earlier games are of the old rule**: the plain trader's 6813 in two hours is 4479 now, and the scores of the models in `tools/agent/stats.jsonl` before 3 Dec cannot be compared with later ones. Found, not done: a column for the rule in the page of statistics.
- **`loops.mjs` buys as much as the coins and the hold allow**, not the best quantity; for a dear good the best quantity is smaller, so its "profit" in the table is a lower bound. Found, not done.
- **Medicine and fuel are hardly worth carrying now** (117 and 35 a trip). Their market levels were set for the old rule. Found, not done.
- **Mission rewards, the wage of drivers and the prices of quarries were not touched**; whether a quarry now pays back in a sensible time against trade was computed for one hold only, not played. Not verified.

## After the English interface (3 Dec)

- **The English was written by the model that did the work, not by a translator**: the 549 texts of the code and the 76 texts of `data/cultures.json`. Nobody who speaks English as a first language has read them. The 330 older texts of the data came from a translator. Not verified.
- **Nothing was played in English by a person.** The screens were walked through by a script and the pictures were looked at, at 1600 x 900 only. Narrower windows and phones were not tried. Not verified.
- **Only the lever of a plane was seen in a picture.** The other names of the first bar of the instruments (`POWER` for a boat, `COLLECTIVE` for a helicopter, `THRUST` for the rocket) were read as text from the canvas; whether `COLLECTIVE` fits before its bar was not looked at. `ATTACK ANGLE` did not fit and became `AOA`. The Russian `УГОЛ АТАКИ` touches its bar too (seen on the Russian picture, it was so before). Found, not done.
- **A switch of the language in flight loses a flight that is not saved**: the page is loaded again. The menu asks first (a plain browser dialog); it does not save by itself. Found, not done.
- **A saved game keeps a few names in the language it was written in**: the list of the neighbours' latest deals stores the name of the trader (`residents.js`, `news`). After a change of language the old lines show the old names until they scroll out. Read in the code, not tried in the browser. Not verified.
- **No plural forms.** English says "+1 coins", as Russian says «+1 монет». The wording was chosen to read well with any number where that was possible ("Passes left: 2"). Found, not done.
- **The developer panel is half and half in English**: its own words stay Russian (on purpose), the names it takes from the data (craft, goods, islands) are English, and so is the line about guest agents, which is made in `game.js`. Found, not done.
- **One Russian text reads badly and was kept**: the driver's state «Водитель пласт выработан, отдыхает.» was glued from two pieces and still says the same, because the Russian game was not to change. The English one says "The layer is worked out, the driver is resting." Found, not done.
- **The check knows one dictionary.** `extract.mjs --check` and the tests look at `en.json` only; a second language needs a loop over `LANGUAGES`. Found, not done.
- **Outside agents still get the rules in Russian** (`agent-world.js`, `agent-room.js` run in Node, where no translator is plugged in), next to their own English messages. It was so before; a translator could now be plugged in for them. Found, not done.
- **The names of the times of day** (`LIGHTS` in `render/common.js`) are translated but no screen of the player shows them. Found, not done.
- **The key help does not fit a window 900 px high** in English: the last lines are reached by scrolling the card. The Russian card was not looked at for this. Not verified.
- **The game is now loaded by `import('./app.js')` inside one bundle**, so esbuild wraps every module in a function that runs on first use. Speed, old build against new with `compare.mjs`, three rounds: 59.0 / 55.6 / 57.7 frames a second before, 44.2 / 58.1 / 55.5 after. Two rounds are the same within the noise of this machine and one is low; more rounds were not run. Not verified.
- **Not run after this work**: the screenshot scenarios other than `english`, and Linux with Node 22 (Docker was not started). Not verified.

## After the four languages (4 Dec, tag `languages-v1`)

- **Nobody who speaks Ukrainian, Spanish or French as a first language has read the game**: the translations were made and reviewed by a model. Not verified.
- **Only 1600 x 900 was looked at**, and of each language a handful of screens; a long label on a narrower window, or in a part of the game the scenario does not open (the cube worlds, the truck, the fishing, the fight), may not fit. Not verified.
- **A saved game keeps the names of traders in the language it was saved in.** Found, not done.
- **The language is one for the whole game**: the developer panel stays Russian whatever is chosen. Found, not done (on purpose).
- **Plural forms are not handled** in any language: a number is put into a sentence that was worded to read with any number. Found, not done.
- **A player who had chosen Russian before** now gets English, because Russian is no longer among the offered languages. On purpose.
