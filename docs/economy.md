# Economy and mining: research and project (stage 12)

Ross asked for a process that hooks the player and has a clear end ("clean the Moon with a toothbrush"), quarries that you buy, and an economy where it is clear how to earn money and what to invest in. It must not be forced at the start: the player can just fly.

## 1. What we take from other games

| Game | What works in it | What we take |
|---|---|---|
| PowerWash Simulator | Every object is split into parts, and each part has its own bar. A part is finished: a short chime. One hundred percent is counted at 95–98% of the real dirt, so the player does not hunt for the last spot. Progress is visible at once: it was dirty, now it is clean. | The quarry is split into ore piles. A pile disappears before your eyes, and the quarry has a shared bar "mined N%". A chime on each pile and a fanfare at one hundred percent. Leftovers under a couple of kilograms count on their own. |
| A Game About Digging A Hole | The loop "dig → carry it to sell → buy a better shovel → dig deeper". The bag and the battery are small, so the player returns often, and every return is a small win. Ore is worth more deeper down. | The truck bed is small: you dig, take it to the depot, come back. The next layer of the quarry is richer and worth more. |
| Hydroneer | The first plot is free, the rest you buy with what you earned. It pays better to sell in batches than one pebble at a time. | Quarries are plots you buy on different islands, with different ore and different prices. Ore piles up in the depot and is flown out by plane, as much as fits. |
| Trading games (Portlight, Darkwind, Port Royale) | The price depends on the place: where a good is made it is cheap, where it is needed it is dear. If you flood one port with one good, the price there drops and then slowly recovers. On dangerous routes prices are higher. | Nine markets on the islands and one on the Moon. Each has its own cheap and dear goods. You sell a lot, the price sags, and over time it comes back. A loaded plane is attacked by pirates more often (this already exists). |

Sources:

- <https://scientificgamer.com/thoughts-powerwash-simulator> — about the "one hundred percent at 95–98%" threshold.
- <https://kotaku.com/powerwash-sim-devs-on-making-cleaning-fun-advanced-cro-1847319502> — the developers on instant feedback.
- <https://www.gamespot.com/reviews/powerwash-simulator-review-filthy-rich/1900-6417923/> — parts and bars.
- <https://destructoid.com/a-game-about-digging-a-hole-is-exactly-what-you-think-and-its-weirdly-brilliant> — the "dig, sell, upgrade" loop.
- <https://ladiesgamers.com/a-game-about-digging-a-hole-review/> — warnings about a full bag.
- <https://techraptor.net/gaming/guides/hydroneer-mining-guide> — plots and selling in batches.
- <https://mcp-tool-shop-org.github.io/portlight/handbook/trading/> — the penalty for "flooding" a port and how it fades.
- <https://dark-wind.com/instructionsEconomy.html> — price lag and the surcharge for a dangerous route.

I have not played these games myself: the conclusions come from reviews and guides.

## 2. Four ways to earn ("the map of life")

None is required, all lead to one wallet.

1. **Missions.** Already exist: deliveries, race tracks, cargo drops, hunting. Money at once, no investment needed.
2. **Trade.** Buy a good where it is cheap, fly it to where it is dear. You need starting coins and cargo capacity. The bigger the hold, the more profit per trip: this is a reason to buy the Mule.
3. **Mining.** You buy a quarry. You fly in, get in the truck, scoop up ore, take it to the depot. From the depot the ore is loaded onto the plane for free and sold at the market. It is a big investment, but all the income is yours, and every layer has a clear end.
4. **Pirate hunting.** Already exists: a reward for each one shot down. You need a machine gun.

The "Business" tab («Дело») in the menu shows these ways, how much each has already brought in, and what you can do next.

## 3. Rules (pure module `packages/game-core/src/economy.js`)

**Goods.** A name and a base price per kilogram. They are stored in `data/economy.json`.

**Market.** One per airfield. For each good it trades, a level is set: "made here" (cheap), "normal price", "needed here" (dear).

**Sell price** = base × level × flooding correction. You sell a lot: the correction falls (not below a set floor), then returns at a set rate. You buy a lot: it rises.

**Buy price** = sell price + market markup. So buying and selling at once on the same market is always a loss.

**Hold.** Goods in kilograms. The sum with the mission cargo is no more than the machine's payload. The weight goes into the physics: a loaded plane is heavier.

**You can trade only while standing** at the airfield of the market.

**Quarry.** Price, island, kind of ore, a grid of piles, kilograms per pile. The truck digs: it stands on a pile, ore flows into the bed at a set rate until the bed is full. At the quarry depot the bed is unloaded. From the depot the ore is loaded into the hold at the market of the same island. A layer is mined out at one hundred percent: a bonus and an offer to buy the next layer, which is richer.

**Pirates** shoot the aircraft down since 2 Dec (see `packages/game-core/src/combat.js`). With the lever "pirates shoot down" off they rob instead, as before, and then they take the goods from the hold too.

**Accounting.** How much each of the four ways brought in, for the "Business" tab.

**Levers** (F2 → "Economy"): market markup, market depth (how many kilograms knock the price down), price recovery rate, a multiplier for all prices, digging speed, bed capacity, ore per pile, bonus per layer.

## 4. Order of work

1. Rules, data, tests in Node.
2. The "Market" («Рынок») and "Business" tabs in the menu, hold weight in the physics, saving.
3. The quarry: the truck as one more machine (a fourth force model, wheel drive), ore piles, depot, mining bar.
4. Levers in F2, check in the browser.

## 5. What this stage will not have

- Hired workers and mining without the player: that is stage 13 (bots).
- Cleaning (washing, painting) as a separate mechanic: after Ross tries mining.
- Walking on foot: the player changes from the plane to the truck through the menu.

## 6. Accounts and neighbour traders (23 Nov, tag `traders-v1`)

**Accounts.** The economy now has not one wallet but an account for everyone who trades: a wallet, a hold and its own income ledger. The player is one account (everything works as before), the others are opened through `economy.account(id, coins)`. The commands `buy`, `sell`, `affordable`, `holdMass` take an account as the last parameter; without it, the player. Prices are shared: whoever sells, the price drops for everyone. Accounts are written to the save together with the economy.

**Neighbour traders** (`packages/game-core/src/residents.js`, the list is `data/residents.json`). Eight residents: five on cargo planes between airfields, three on cargo boats between piers. Each one stands at a market, sees the same prices as the player, picks the trip with the best profit per travel time (taking into account what others are already carrying there), buys, travels and sells. If it finds nothing profitable, it waits, then goes home empty or to another market. They do not fly to the Moon. Everything is deterministic: its own random number generator, whose state is in the save.

**Paths.** Boats go around the islands by waypoints (an island is a circle with a radius of 45% of its size). If a pier stands in a bay and you cannot leave straight into the sea, an approach point `approach` is set for the pier in `data/economy.json` (for now only at Dunes). Planes fly in a straight line; the screen computes the flight height from the real terrain under the route (`flightProfile` in `render/traders.js`): no lower than 120 m above the ground, including mountains and flying islands. A test on the real terrain checks all 30 sea routes and 56 air routes.

**Levers** (F2 → "Economy" → "Neighbour traders"): how many of them work (0 — none), a hold multiplier, a speed multiplier, the stop between trips, the profit at which they take a trip, the flight height.

**What this does to prices** (a headless run of the rules over 2 game hours, `node tools/economy/traders-sim.mjs`): the player's best route without neighbours gives 11.59 coins per kilogram, with eight neighbours 9.21 on average (79%), 7.48 at the worst moment (65%). So prices stay alive, but the player always keeps a profitable trip. The balance as a whole has not been played by a human.

**For future bots (step C).** A bot is the same kind of account, only the decisions come from outside: the same `buy` and `sell`, the same `view()` for its position in the world.

## 7. A truck at every quarry and hired drivers (2 Dec, tag `crew-v1`)

**Truck.** Before, the economy had one bed for all quarries. Now every bought quarry has its own truck and its own bed (`owned[id].truckKg`, `economy.truckLoad(id)`). The truck stands at the depot and is visible from the air; where it stopped is written to the save. An old save with a shared bed loads: the cargo moves to the truck of its quarry.

**Hired driver** (`packages/game-core/src/crew.js`, class `Crew`). You can hire one only at your own quarry, from the "Business" menu, from any island. The driver does what the player does, with the same truck: scoops up the nearest pile, takes a full bed to the depot, dumps it. For each trip he takes a share of the usual price of the ore he brought; the coins are taken from the player and go into the "mining" ledger with a minus sign. The player still flies the ore out of the depot and sells it, so the driver saves you the digging, not the trading.

The driver stops and waits with a full bed in two cases: the player cannot pay for the trip, or the depot is full (6000 kg by default). When the player gets into this truck himself, the driver waits. You buy the next layer, and the driver carries on by himself.

**Levers** (F2 → "Economy" → "Mining"): the share of the ore price per trip (0.3), the work pace (0.6, a bit more than half the machine's speed), the depot limit.

**Numbers** (a headless run of the rules, test `crew.test.js`, pace 1): the first layer of Iron Quarry takes 344 s, 9 trips, 1680 coins of pay; Sulfur 490 s and 2592; Copper 381 s and 2592; Crystal Mine 318 s and 4050; Moon Diggings 361 s and 6912. At pace 0.6 the time is 1.67 times longer. The time step of the hired truck is 1/20 s instead of 1/60: the layer time differs by less than 10%, the number of trips is the same (checked by a test).

**Not done:** another truck has no sound; the driver is not visible (the cab is empty); neighbour traders do not buy ore from the depot; the balance of the pay has not been played by a human.
