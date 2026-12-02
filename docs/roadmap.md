# Work order by dependencies (from 23 Nov 2026)

Ross asked to go in an order where the next feature does not force a rework of the previous one. Below are two independent chains. Inside a chain each step builds on the previous one, so the order must not change. Between the chains the order is free.

## Chain "Picture" («Картинка»): from the shape of the land to small details

| No. | Step | Why it goes here | What depends on it |
|---|---|---|---|
| 1 | **Shape of the land: mountains and cliffs.** Massifs are set in the world file, the generator adds them. | Any change of heights moves everything that stands on the ground. This must be done once, and first. | Placement, materials, shadows, waterfalls, forest |
| 2 | **Recheck of placement:** runways, towns, quarries, mission pads, race-course rings. | Right after step 1, while nothing new is placed yet. | All future missions and buildings are placed on the final terrain |
| 3 | **Materials by slope and height:** rock on steep ground, grass on gentle ground, sand, snow. Textures from ChatGPT. | Rock needs its own texture projection (from the side), otherwise it stretches on cliffs. Without step 1 there are no cliffs and nothing to test on. | Look of the rocks at waterfalls, look of quarries |
| 4 | **Light baked into the terrain:** the shadow of mountains and the shading in folds are computed once when an island is created. | Depends on the final heights (step 1) and lies on top of the materials (step 3). Nothing stands in the frame. | Volume of the rocks, look of the forest at the foot |
| 5 | **Waterfalls.** Water finds its own way down the terrain from a given point. | Needs cliffs (1), rock under the water (3) and shadows (4), otherwise a white ribbon hangs on flat ground. | Sound of water, missions at waterfalls |
| 6 | **Forest on slopes and water at the shore** (density, turquoise in shallows). | Final touches, depend on everything above. | — |
| 7 | Shadows from single objects (trees, houses) in motion, cloud shadows. | The most expensive in speed and the least needed after step 4. Only if there is a spare frame budget. | — |

## Chain "Life of the world" («Жизнь мира»): from actors to bots

| No. | Step | Why it goes here |
|---|---|---|
| A | **Common layer of "actors":** each has its own wallet, hold and ledger. Now the economy knows one player, and the pirates live separately. | Bots, hired workers, traders and sharks are all "actors". Build them on one layer, once. |
| B | **Own residents:** traders on aircraft, hired drivers in quarries (the autopilot already exists). Prices are moved not only by the player. | Tests layer A without a network and without outside programs. |
| C | **Entry for agents through MCP:** the same interface as for own residents, only from outside. | An agent is a resident controlled from outside. Without B, rules and network would have to be debugged at the same time. |
| D | **Fishing and sharks.** | A shark is an "actor" with simple behaviour (layer A). Fish is a commodity of the economy. |

## What is deliberately left for the end

- Balance of prices and rewards: it is played through when all sources of income are ready (after B and D).
- Turning off the developer mode, the first entry of a beginner, tutorials.
- Cultures of the islands, reputation, rooms, the judge server from the big concept.

## State on 23 Nov 2026 (tag `sealife-v1`)

Chain "Picture": steps 1–6 are done (mountains, recheck of placement, rock, baked light, waterfalls, forest belt). Step 7 (shadows from single objects in motion) is not started. Next in this chain are small things from `docs/backlog.md`: own textures for sand and snow (walls and roofs of houses — done 23 Nov, tag `houses-v1`), dense forest with cards (done), lakes under waterfalls, mountains on the other islands.

Chain "Life of the world": done is what Ross asked for separately and what did not need layer A — vessels and piers, the city on water, fishing and sharks (step D, so far in its own module). **Step A is done** on 23 Nov (tag `traders-v1`): the economy has accounts — a wallet, a hold and a ledger for each. **Step B is half done**: neighbour traders on aircraft and boats carry goods and move prices; hired drivers in quarries do not exist yet (the economy has one truck for everybody — it must be tied to an account). **Step C is not started**: entry for agents through MCP. Next: hired drivers, then C.

The journal is still in `docs/plan-step2.md`. This file is only the order.

## State on 2 Dec 2026 (tag `coach-v1`)

Chain "Life of the world": **A and B are fully done** (accounts, neighbour traders, hired drivers in quarries — tag `crew-v1`). **C is not started**: entry for agents through MCP.

Beyond the chains, on Ross's words "improve the game yourself, look for ideas in others" (the scouting is in `docs/research-ideas.md`), this was done on 2 Dec:

| What | Tag | Where |
|---|---|---|
| Finds («Находки»): 23 hidden things, a journal, hints, sets | `secrets-v1` | `game-core/src/discoveries.js`, `data/secrets.json`, `render/secrets.js` |
| Cube worlds: three obstacle courses on foot | `voxel-v1` | `game-core/src/voxel.js`, `data/trials.json`, `render/voxel.js` |
| Night, the day cycle, runway lights, fireworks and aurora for finds | `night-v1` | `render/common.js`, `render/nightlife.js`, `world/light-worker.js` |
| "First flight" («Первый полёт») hints, a bank limiter on easy modes | `coach-v1` | `game-core/src/coach.js`, `flight-core/src/assists.js` |

**Next, in the order of dependencies:**

1. Step C — entry for agents through MCP (an agent is an economy account controlled from outside). It needs a separate process, the game stays a static page; this is Ross's decision.
2. Balance of prices and rewards: there are now seven sources of income (missions, trade, mining with drivers, hunting, fishing, finds, cube worlds), and none of them has been played through by a human.
3. Turning off the developer mode. The first-flight hints for it already exist.
4. From the scouting: night-only phenomena (glowing rings on the sea, a falling star, a ghost at the lighthouse), a rare white shark, a second kind of mini-game, new cube worlds.

## Hired drivers in quarries (second half of step B) — done 2 Dec, tag `crew-v1`

Below is the draft the work followed (kept as a record of decisions).

**What exists now**

- The truck rules are pure and live in `packages/game-core/src/truck.js`: class `Truck` (driving), `quarryLayout` (heaps, store, fence), `mineStep` (a step: drives, scoops, dumps at the store), `driveTo` (steering to a point). The test "a driver works a whole layer out" already runs the autopilot without a screen: the first layer of the Iron Quarry in 343 s, 9 trips.
- In the game the autopilot is turned on only by the developer lever `game.truckAuto` ("Truck works by itself", «Грузовик работает сам»): `game.js`, function `_autoDrive` and the ones next to it (search for `truckAuto`). It drives the same single truck the player sits in.
- The economy knows **one truck bed for everybody**: `economy.truck = { quarry, kg }`; it is used by `dig(id, index, dt)` and `unloadTruck(id)`. The player's quarries are `economy.owned[id] = { layer, heaps, total, store, paidBonus }`. The store has no limit.
- On the screen there is one truck: `game.truck` (rules) and `game.truckModel` (`createTruckModel` in `render/quarry.js`).

**What to do, in order**

1. The truck bed belongs to the quarry, not one for the whole economy: `owned[id].truck = { kg }` (or a separate table by quarry). `dig` and `unloadTruck` work with the bed of their own quarry. An old save with `truck: { quarry, kg }` is moved over on load.
2. A new rules module (modelled on `residents.js`): a hired driver per quarry. Hiring is possible only in your own quarry; the driver has his own `Truck`, he goes through `mineStep` and `driveTo` while there is ore in the layer. Pay is a lever: a share of the value of what was mined, or coins per minute; it is taken from the player and goes into the "mining" («добыча») ledger with a minus sign. The state (where the truck is, what is in the bed, hired or not) goes into the save. No `Math.random`.
3. Check the time step: the player is computed 240 times a second; five drivers with such a step may turn out to be expensive. Try a coarse step for those who are not seen, and prove by a test that the result is the same or close.
4. When the player himself gets into the truck of this quarry, the hired driver waits (one truck per quarry).
5. Screen: a truck for each working quarry (visible up close); in the "Business" («Дело») menu, at the quarry, "Hire driver / Settle" («Нанять водителя / Рассчитать»), how much he mined and how much he received.
6. Levers in F2 → "Economy" («Экономика») → "Mining" («Добыча»): the driver's pay, his speed, the store limit (if it appears).
7. Tests: the driver works a layer out and it is deterministic; the pay is deducted; hiring in a foreign quarry is impossible; a save in the middle continues the same story; the player at the wheel stops the hired one.

**What to think about before code**

- A hired driver turns mining into income without the player. The pay must balance this, otherwise the quarry becomes a money printer. Pick the numbers by a run without a screen, as for the traders (`tools/economy/traders-sim.mjs` is the model).
- Ore from the store is still carried out by the player (`loadFromStore`). Whether neighbour traders may buy ore from the player's store is a separate question, not part of this step.
- After this step — C: entry for outside agents through MCP (an agent is an economy account controlled from outside).
