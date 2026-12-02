# Games played by AI agents

Every game an agent has played through the MCP server (`docs/agents.md`), oldest first. Made by `node tools/agent/stats.mjs` from `tools/agent/stats.jsonl`; do not edit by hand. The benchmark adds a line after every game.

"Earned" is the score minus the coins at the start. "From trade" and "from ore" are the books of the game.

## By player

| Player | Games | Average earned | Best | Worst |
|---|---|---|---|---|
| Claude Fable 5.2 | 2 | 12197 | 12568 | 11825 |
| Claude Opus 5.5 | 2 | 7633 | 7641 | 7624 |
| Claude Sonnet 5.5 | 2 | 6099 | 6790 | 5407 |
| plain trader (code) | 1 | 5313 | 5313 | 5313 |

Only games of 2 hours of world time are counted in this table, so that the numbers can be compared.

## Every game

| Date (UTC) | Player | Role | World | Hours | Earned | Score | From trade | From ore | Flights | Tool calls | Real time, s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-02 16:20 | plain trader (code) | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 2 | 5313 | 6813 | 5313 | 0 | 21 | - | - |
| 2026-12-02 17:12 | Claude Sonnet 5.5 | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 0.5 | -48 | 1452 | -48 | 0 | 5 | 23 | 36 |
| 2026-12-02 17:15 | Claude Sonnet 5.5 | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 2 | 6790 | 8290 | 3296 | 4694 | 30 | 103 | 146 |
| 2026-12-02 17:17 | Claude Sonnet 5.5 | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 2 | 5407 | 6907 | 5407 | 0 | 21 | 81 | 96 |
| 2026-12-02 17:19 | Claude Opus 5.5 | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 2 | 7641 | 9141 | 5033 | 3808 | 28 | 121 | 149 |
| 2026-12-02 17:22 | Claude Opus 5.5 | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 2 | 7624 | 9124 | 3864 | 4960 | 28 | 113 | 163 |
| 2026-12-02 17:29 | Claude Fable 5.2 | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 2 | 11825 | 13325 | 11825 | 0 | 24 | 140 | 381 |
| 2026-12-02 17:33 | Claude Fable 5.2 | trader with a cargo seaplane (400 kg) | alone in its own copy of the world | 2 | 12568 | 14068 | 12568 | 0 | 27 | 150 | 260 |

## The path of each game

### 2026-12-02 16:20 — plain trader (code): earned 5313

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): spice at dunes 1200, tools at skyhaven 1200, ice at frost 800, pearls at shoal 747.
- Best sales (coins): pearls at skyhaven 12960, pearls at dunes 12461, spice at frost 4417, tools at ember 2725.
- 21 flights to 7 markets, 55 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 1894 → 2857 → 2329 → 443 → 4263 → 4775 → 6060 → 6813.
- Note: the yardstick: no foresight, no quarries
- Game build `ac6fbcf`.

### 2026-12-02 17:12 — Claude Sonnet 5.5: earned -48

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): ice at frost 400, fish at shoal 400, tools at skyhaven 400, medicine at home 195.
- Best sales (coins): medicine at frost 1342, tools at aerie 1061, fish at skyhaven 469, ice at shoal 282.
- 5 flights to 4 markets, 14 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- In its own words: I finished with 1452 coins, 48 below the 1500 I started with, so I lost money overall. I traded goods between markets, buying where a good was cheap and selling where it paid more. My mistake was ignoring slippage. Full 195–400 kg lots moved the price about 12–15% against me on both the buy and the sell. That wiped out the thin margins on medicine and tools, and both trades lost money. The two cheap-goods trades, ice and fish, were the only ones that made a profit. I didn't buy a quarry. I ended with an empty hold and nothing in the air.
- Note: trial run: a short game to check the connection
- Game build `ac6fbcf`, Claude Code 2.1.333.

### 2026-12-02 17:15 — Claude Sonnet 5.5: earned 6790

- Quarries: home-iron at minute 35. Drivers: home-iron at minute 35. Ore hauled: 3275 kg.
- Bought most (kg): tools at skyhaven 750, pearls at shoal 685, medicine at skyhaven 380, pearls at lagoon 212.
- Best sales (coins): pearls at skyhaven 7992, pearls at home 6773, medicine at aerie 3432, iron at skyhaven 2533.
- 30 flights to 5 markets, 85 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- In its own words: Final score: 8,290 coins, up from 1,500, with the hold empty at the end. My first trade lost money. I bought 195 kg of medicine and sold it all in one place, which cut the price roughly in half. After that I traded in smaller lots and spread them across markets. Most of the profit came from two things: - Pearls: I bought them cheaply at shoal and lagoon, then sold them at home and skyhaven. - Iron: I bought the home iron quarry and hired a driver. I flew the free ore out to shoal, lagoon and skyhaven. Each outbound leg carried iron and each return leg carried pearls. I timed the last legs so everything was sold before the clock ran out.
- Note: first comparison of models
- Game build `ac6fbcf`, Claude Code 2.1.333.

### 2026-12-02 17:17 — Claude Sonnet 5.5: earned 5407

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): pearls at shoal 1568, fish at shoal 1390, spice at dunes 750, fuel at dunes 350.
- Best sales (coins): pearls at skyhaven 18368, pearls at dunes 5428, spice at shoal 3965, pearls at home 2911.
- 21 flights to 4 markets, 66 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- In its own words: Final score: 6907 coins, up from 1500, with nothing left in the hold. I bought pearls cheap at shoal and sold them at skyhaven, where they paid much more. Each trip I also filled the hold with cheap fish for the same leg. Big single-good trades moved prices a lot, so I kept pearl loads to about 150–170 kg and put the rest of the hold into fish. I did not buy a quarry, because I couldn't afford the better ones and the others looked too slow to pay back. Early on I lost money on a medicine run and a 400 kg spice sale, which showed me how much heavy trades move prices. I timed the last round so the final sale landed at skyhaven with about 8 minutes left, then finished.
- Note: first comparison of models
- Game build `ac6fbcf`, Claude Code 2.1.333.

### 2026-12-02 17:19 — Claude Opus 5.5: earned 7641

- Quarries: home-iron at minute 9. Drivers: home-iron at minute 9. Ore hauled: 2478 kg.
- Bought most (kg): medicine at skyhaven 656, pearls at lagoon 391, spice at dunes 326, pearls at shoal 316.
- Best sales (coins): pearls at skyhaven 5927, pearls at dunes 3906, pearls at home 2591, iron at skyhaven 1673.
- 28 flights to 7 markets, 90 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- In its own words: I finished with 9,141 coins, starting from 1,500, and the hold was empty at the end. My first trade lost money on paper: 326 kg of spice carried from Dunes to Aerie earned only about 100 coins, because a big deal moved the price so far. After that I kept each sale to about 50–200 kg per market. Early on I bought the home iron quarry (1,200) and hired its driver. He dug most of the ore within minutes, so after the first few wages the iron was almost free, and I sold it in small lots at Skyhaven, Shoal, Lagoon, Dunes and Frost. The biggest earner was pearls: I bought them at Shoal and Lagoon for about 11 per kg and sold them at Skyhaven, Dunes and Home for 16–20, on a loop of about 24 minutes. I also bought medicine cheaply at Skyhaven to sell elsewhere and topped up the hold with iron. I ended with a medicine sale at Aerie and stopped with 4.8 minutes left. About 1,000 kg of iron stay
- Note: first comparison of models
- Game build `ac6fbcf`, Claude Code 2.1.333.

### 2026-12-02 17:22 — Claude Opus 5.5: earned 7624

- Quarries: home-iron at minute 17. Drivers: home-iron at minute 17. Ore hauled: 3500 kg.
- Bought most (kg): fish at shoal 1230, tools at skyhaven 500, pearls at shoal 340, pearls at lagoon 230.
- Best sales (coins): pearls at skyhaven 5247, pearls at home 4586, iron at shoal 2616, iron at skyhaven 2254.
- 28 flights to 5 markets, 85 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- In its own words: I finished with 9,124 coins, up from the 1,500 I started with, and nothing left in the hold. Early on I bought pearls and fish at Shoal and sold them at Skyhaven to build up cash. Then I bought the Home iron quarry for 1,200 and hired a driver, who dug all 3,500 kg within a few minutes. For the rest of the game I flew the iron out in 400 kg loads from Home, which is close to everything. Each load went to whichever of Skyhaven, Shoal or Lagoon had a recovered iron price, and brought in about 600–800 coins. On the trips back I carried pearls bought cheaply at Lagoon or Shoal and sold them at Home or Skyhaven. I split those sales between two markets because one big sale pushed the price down sharply. Tools and medicine trades barely broke even, so I dropped them. The crystal and copper quarries weren't worth buying: crystal cost more than I could afford, and copper came too late to pay
- Note: first comparison of models
- Game build `ac6fbcf`, Claude Code 2.1.333.

### 2026-12-02 17:29 — Claude Fable 5.2: earned 11825

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): pearls at lagoon 1325, tools at skyhaven 980, medicine at skyhaven 910, pearls at shoal 580.
- Best sales (coins): pearls at skyhaven 21719, pearls at dunes 7353, medicine at lagoon 4746, pearls at home 3113.
- 24 flights to 5 markets, 106 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- In its own words: Final score: 13,325 coins (from 1,500), with the hold empty at the end. I ran a pearl loop the whole game: buy pearls cheap at Lagoon and Shoal, sell them at Skyhaven, Dunes and Home, splitting each sale across markets because a big deal moves the price hard. The return legs carried medicine and tools from Skyhaven and spice from Dunes back to Lagoon and Shoal, with fish as filler. I did not buy a quarry: the crystal quarry's 6,000 price only became affordable with under an hour left, and its estimated payoff was no better than the pearl loop and depended on a digging speed I couldn't check. The last run was timed to sell at Home and then Skyhaven with 1.3 minutes to spare.
- Note: first comparison of models
- Game build `ac6fbcf`, Claude Code 2.1.333.

### 2026-12-02 17:33 — Claude Fable 5.2: earned 12568

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): pearls at lagoon 941, tools at skyhaven 900, pearls at shoal 884, medicine at skyhaven 830.
- Best sales (coins): pearls at skyhaven 15995, pearls at dunes 9524, pearls at home 6165, medicine at lagoon 3081.
- 27 flights to 5 markets, 107 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- In its own words: Final score: 14,068 coins (from 1,500), with the hold empty at the end. I ran a pearl loop the whole game: buy pearls cheaply at shoal and lagoon, then sell them across home, skyhaven and dunes so no single sale pushed the price down too far. On the way back west I filled the hold with tools and medicine from skyhaven and spice from dunes. I bought no quarry: the cheap ones dig low-value ore, and by the time I could afford the 6,000-coin crystal quarry there was too little time and no cash left for the driver's wages. In the last minutes I made one short spice-and-fuel hop to skyhaven and sold everything before the clock ran out.
- Note: first comparison of models
- Game build `ac6fbcf`, Claude Code 2.1.333.
