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

## 8. Cultures of the islands and reputation (3 Dec, branch `reputation`, first version)

The idea of the project: every island is its own people, and a name made among them matters more than coins. This is the first working version of it.

**Cultures** (`data/cultures.json`). Eleven peoples, one for every island with a market or an airfield, and one for Stacks (a lighthouse keeper and a hermit, no market). An entry has the name of the people, a few sentences about how they live, a greeting for each rank, weights for six kinds of deeds, and the goods they wait for most. The weights make the islands different: Dunes (a bazaar) counts trade 1.6 times, the home island counts a fire put out twice, Lagoon and Stacks count a pirate shot down twice, Aerie, Stacks and the Moon count a delivery twice, Shoal counts trade twice and a delivery by half, Stacks does not count trade at all. A test checks that no two peoples have the same weights.

**The name** (`packages/game-core/src/reputation.js`, class `Reputation`). For every people the player has 0 to 100 points and a rank that follows from them: stranger («чужак») from 0, guest («гость») from 15, friend («друг») from 45, one of us («свой») from 80. The game only reports facts, each through one method; what a fact is worth to which island is decided by the rules. A place belongs to the island it is on or within 2500 m of its shore; above 15 km a place belongs to the Moon and to nothing else; the open sea is nobody's.

What adds to a name (the usual worth; it is multiplied by the weight of the people and by the lever "gain"):

| Deed | Method | Points |
|---|---|---|
| A mission completed | `missionDelivered(mission, reward)` | 3 plus 1 for every 100 coins of the reward (12 at most) to the island of the delivery; half of that to the island of the loading. A mission inside one island counts once. |
| Goods the island needs, sold at its market | `goodsSold(market, good, coins, profit)` | By the profit of the sale, 10 at most for one "filling" of the island (below). |
| A hidden thing found on the island or near it | `thingFound(id, north, east, altitude)` | 5, once for each thing |
| The cube world of the island finished | `worldFinished(id, airfield)` | 10, once for each world |
| A pirate shot down near the island | `pirateShot(north, east, altitude)` | 3 |
| A fire put out on the island | `fireOut(point)` | 6, on top of the mission itself |

What takes from it (multiplied by the lever "loss", not by the weights): the cargo of a mission lost in a crash, taken by pirates or dropped by the player — 6 from both islands of the mission (`cargoLost`); a crash on a runway — 4 from the island of the runway (`crashedAt`). Water scooped for a fire is nobody's cargo. A name does not go below zero.

**Trade cannot be farmed.** A sale counts only for a good the island needs: a market level of 1.3 or more (the mark "dear here" on the market screen) or a good from the list of the people. It counts by the profit of the sale — what the goods brought above what they cost; ore of the player's own quarry and fish he caught cost nothing and count in full. Goods bought at a market and sold back there always lose coins, so they bring nothing. On top of that every island has an appetite: 600 coins of profit fill it most of the way, one whole filling gives 10 points at most, and it comes most of the way back in 20 minutes. A sale in one go or in pieces gives the same.

**What a rank gives.** A guest has 0.3 of the full benefit, a friend 0.6, one of us all of it.

- A price edge at the market of the island: one of us buys 5% cheaper and sells 5% dearer (a guest 1.5%, a friend 3%). The economy asks for it through a hook (`economy.priceEdge`) and only for the player: the resident traders, the agents and the common prices everybody sees (`price`, `buyPrice`, `quote`, `revenue`, `cost`) are what they were. The economy never lets the edge grow so large that buying and selling at one place would pay: with the market spread of 0.12 the limit is 5.09%, whatever the lever says.
- A bonus to the reward of a mission that starts on the island: 20% for one of us (6% and 12% below). The mission system asks for it through a hook (`missions.bonus`); without the hook every reward is the one of the file.
- A gift of coins the first time a rank is reached: 150, 500, 1500. A rank lost and reached again does not pay twice.

**In the game.** A change of rank is a line on the screen with the greeting of the people and the gift. The menu has a tab "Islands" («Острова»): every people with the rank, a bar to the next one, what they value, what the rank gives now, and the last deed. The market tab says the rank the player has there and shows his own prices; after a sale the note says how much it added to the name. Lost cargo and a wreck on a runway are named on the screen. The names are in the saved game; a save made before this loads with every name at zero. In the development mode nothing is given: the names start at zero.

**Levers** (F2 → "Economy" → "Peoples of the islands"): gain, loss, the price edge and the mission bonus of the top rank, the three thresholds, the three gifts, the three numbers of trade; buttons "+20 everywhere", "−20 everywhere", "reset". All numbers are in `DEFAULT_REPUTATION_CONFIG`; `data/cultures.json` may override them in `config`.

**Numbers** (the rules alone, with the defaults):

- The first delivery of the mail to Dunes (100 coins) gives 4 points on Dunes and 2 on the home island. Repeating only that mission (50 coins each time), the player is a guest on Dunes after 5 deliveries, a friend after 13, one of us after 23.
- Every mission of the file completed once, with the fires put out: the home island 83.7 (one of us, because most missions start there), Stacks 46.2 (friend), Dunes 36.9, Frost 32.2, Moon 30, Crown 28.6, Lagoon 26.7, Skyhaven 26.6, Ember 21.9, Aerie 16 (guests), Shoal 0.
- Every hidden thing found and every cube world finished: from 6 points (Aerie) to 32.5 (the home island). Six things of the open sea belong to nobody.
- One load of 300 kg bought where the good is made and sold where it is needed: fruit from Dunes to Frost — 193 coins of profit, 4.1 points; spice from Dunes to Frost — 769 coins, 7.2 points; ice from Frost to Dunes — 146 coins, 6.9 points; tools from Skyhaven to Ember — 265 coins, 8.6 points; ice from Frost to Shoal — 103 coins, 6.3 points.
- Thirty rounds of buying 300 kg of fruit on Frost and selling it back there, ten minutes apart: 0 points, 3120 coins lost.
- One of us on Dunes is paid 312 coins instead of 260 for the mission "Tools to Ember".

**Not done:** see `docs/backlog.md`, "After cultures and reputation". The numbers have not been played by a human.

## 9. A narrow market for dear goods (3 Dec 2026)

A market's price for a good gives way as the good is bought or sold there. How fast is the market's *depth* for that good, in kilograms. Until 3 December the depth was the same for every good, so a hold of pearls (14 coins a kilogram) moved its price as little as a hold of fish (1 coin a kilogram), and pearls were worth several times any other trade.

Now the depth for a good is `depth × (depthPrice / price) ^ valueDepth`, kept between `depthMin` and `depthMax` of the market's depth. With the game's numbers (`valueDepth` 0.5, `depthPrice` 2) a market with a depth of 400 kg takes about 150 kg of pearls, 250 kg of spice, 400 kg of fuel and 570 kg of fish before the price has gone most of the way. A dear good is still the best cargo per kilogram, but a small part of the hold is enough of it; the rest is for something else.

`node tools/economy/loops.mjs` prints the best trips and what a hold of ore brings; `--valueDepth=0` shows the old rule.
