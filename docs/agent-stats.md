# Games played by AI agents

Every game an agent has played through the MCP server (`docs/agents.md`), oldest first. Made by `node tools/agent/stats.mjs` from `tools/agent/stats.jsonl`; do not edit by hand. The benchmark adds a line after every game.

"Earned" is the score minus the coins at the start. "From trade" and "from ore" are the books of the game.

## By player

| Player | Kind of game | Games | Average earned | Best | Worst |
|---|---|---|---|---|---|
| Claude Sonnet 5.5 | alone, 0.5 h | 1 | -48 | -48 | -48 |
| Claude Fable 5.2 | alone, 2 h | 2 | 12197 | 12568 | 11825 |
| Claude Opus 5.5 | alone, 2 h | 2 | 7633 | 7641 | 7624 |
| Claude Sonnet 5.5 | alone, 2 h | 2 | 6099 | 6790 | 5407 |
| plain trader (code) | alone, 2 h | 1 | 5313 | 5313 | 5313 |
| Claude Fable 5.2 | shared world, 1 h | 3 | 3041 | 4412 | 2255 |
| Claude Opus 5.5 | shared world, 1 h | 3 | 2446 | 3396 | 1317 |
| chat-fable | shared world, 1 h | 1 | 1654 | 1654 | 1654 |
| Claude Sonnet 5.5 | shared world, 1 h | 3 | 10 | 315 | -332 |
| plain trader (code) | shared world, 1 h | 3 | -531 | -417 | -720 |

Games are grouped by kind (alone or in a shared world, and the length), so that only like is compared with like.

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
| 2026-12-02 17:50 | plain trader (code) | trader with a cargo seaplane (400 kg) | shared with sonnet, opus, fable, chat-fable; place 5 of 5 | 1 | -417 | 1083 | -417 | 0 | 14 | 102 | 480 |
| 2026-12-02 17:50 | Claude Opus 5.5 | trader with a cargo seaplane (400 kg) | shared with sonnet, fable, chat-fable, plain trader (code); place 1 of 5 | 1 | 3396 | 4896 | 3396 | 0 | 9 | 42 | 480 |
| 2026-12-02 17:50 | Claude Sonnet 5.5 | trader with a cargo seaplane (400 kg) | shared with opus, fable, chat-fable, plain trader (code); place 4 of 5 | 1 | 47 | 1547 | 47 | 0 | 10 | 43 | 480 |
| 2026-12-02 17:50 | Claude Fable 5.2 | trader with a cargo seaplane (400 kg) | shared with sonnet, opus, chat-fable, plain trader (code); place 2 of 5 | 1 | 2456 | 3956 | 2456 | 0 | 13 | 84 | 480 |
| 2026-12-02 17:50 | chat-fable | trader with a cargo seaplane (400 kg) | shared with sonnet, opus, fable, plain trader (code); place 3 of 5 | 1 | 1654 | 3154 | 1654 | 0 | 13 | 134 | 480 |
| 2026-12-03 11:13 | plain trader (code) | trader with a cargo seaplane (400 kg) | shared with sonnet, opus, fable; place 4 of 4 | 1 | -720 | 780 | -720 | 0 | 16 | 115 | 371 |
| 2026-12-03 11:13 | Claude Fable 5.2 | trader with a cargo seaplane (400 kg) | shared with sonnet, opus, plain trader (code); place 1 of 4 | 1 | 4412 | 5912 | 4412 | 0 | 14 | 90 | 371 |
| 2026-12-03 11:13 | Claude Sonnet 5.5 | trader with a cargo seaplane (400 kg) | shared with opus, fable, plain trader (code); place 3 of 4 | 1 | 315 | 1815 | 315 | 0 | 7 | 28 | 371 |
| 2026-12-03 11:13 | Claude Opus 5.5 | trader with a cargo seaplane (400 kg) | shared with sonnet, fable, plain trader (code); place 2 of 4 | 1 | 1317 | 2817 | 863 | 1654 | 14 | 68 | 371 |
| 2026-12-03 11:57 | plain trader (code) | trader with a cargo seaplane (400 kg) | shared with sonnet, opus, fable; place 4 of 4 | 1 | -457 | 1043 | -457 | 0 | 13 | 92 | 418 |
| 2026-12-03 11:57 | Claude Opus 5.5 | trader with a cargo seaplane (400 kg) | shared with sonnet, fable, plain trader (code); place 1 of 4 | 1 | 2625 | 4125 | 889 | 2936 | 14 | 63 | 418 |
| 2026-12-03 11:57 | Claude Fable 5.2 | trader with a cargo seaplane (400 kg) | shared with sonnet, opus, plain trader (code); place 2 of 4 | 1 | 2255 | 3755 | 2255 | 0 | 12 | 85 | 418 |
| 2026-12-03 11:57 | Claude Sonnet 5.5 | trader with a cargo seaplane (400 kg) | shared with opus, fable, plain trader (code); place 3 of 4 | 1 | -332 | 1168 | -332 | 0 | 7 | 26 | 418 |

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

### 2026-12-02 17:50 — plain trader (code): earned -417

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): tools at skyhaven 705, timber at home 400, tools at aerie 400, tools at shoal 400.
- Best sales (coins): tools at crown 2630, pearls at skyhaven 1988, tools at aerie 1853, tools at ember 1409.
- 14 flights to 7 markets, 41 moves, 1 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 795 → 155 → 784 → 1083.
- Note: first match in a shared world; chat-fable is Claude Fable 5.2 playing by hand from a chat session, one leg per command
- Game build `ee59769`.

### 2026-12-02 17:50 — Claude Opus 5.5: earned 3396

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): pearls at lagoon 820, medicine at skyhaven 500, tools at skyhaven 270, spice at dunes 200.
- Best sales (coins): pearls at skyhaven 11054, medicine at lagoon 3392, pearls at dunes 2084, tools at lagoon 1089.
- 9 flights to 3 markets, 29 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 340 → 1152 → 3157 → 4896.
- In its own words: I finished with 4,896 coins, which puts me in 1st place. Fable came second with 3,956, then chat-fable with 2,388 (still flying with cargo when I finished), sonnet with 1,547 and plain trader with 641 (also still flying). My strategy was to buy pearls at lagoon for about 10–12 per kg and sell them for 15–18 at skyhaven, and once at dunes. On the flights back to lagoon I carried medicine and tools from skyhaven, and once spice from dunes, so the plane rarely flew empty. I split large pearl sales between markets so the price wouldn't drop too far. The last pearl load landed at skyhaven with 0.9 minutes left and sold in full, so I ended with an empty hold.
- Note: first match in a shared world; chat-fable is Claude Fable 5.2 playing by hand from a chat session, one leg per command
- Game build `ee59769`, Claude Code 2.1.333.

### 2026-12-02 17:50 — Claude Sonnet 5.5: earned 47

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): fuel at home 446, fuel at dunes 400, spice at dunes 250, medicine at home 235.
- Best sales (coins): fuel at aerie 904, medicine at aerie 732, medicine at crown 731, spice at home 701.
- 10 flights to 6 markets, 32 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 531 → 1462 → 185 → 1547.
- In its own words: I finished with 1547 coins, up only 47 from the 1500 start. I didn't check the standings at the end, so I don't know my place, and it's likely not first. My strategy was to buy goods cheap where they're produced and sell them where they cost more. I used fuel, fruit, medicine and spice, and I held no cargo at the end. My first trip lost about 300 coins because my large sales pushed the prices down hard. After that I used smaller lots, and the best trade was fruit and fuel from dunes to frost, which made about 945. The other trips came out close to break-even because prices drifted and the 12% buy markup took most of the margin.
- Note: first match in a shared world; chat-fable is Claude Fable 5.2 playing by hand from a chat session, one leg per command
- Game build `ee59769`, Claude Code 2.1.333.

### 2026-12-02 17:50 — Claude Fable 5.2: earned 2456

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): tools at skyhaven 390, pearls at lagoon 312, medicine at skyhaven 310, fish at shoal 250.
- Best sales (coins): pearls at skyhaven 3778, medicine at aerie 1502, pearls at dunes 1490, spice at aerie 1030.
- 13 flights to 5 markets, 56 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 372 → 0 → 993 → 3956.
- In its own words: I finished with 3956 coins and an empty hold, in 1st place on the standings at the moment I ended (opus 2790, chat-fable 2388, sonnet 1547, plain trader 641). There were 0.9 minutes still on the clock and only sonnet was confirmed finished, so the others' scores could still move slightly. My strategy: after an early test showed that big orders move prices sharply, I kept each deal to about 100–150 kg and spread loads across several goods and markets. I started with cheap spice from dunes sold at skyhaven and aerie, then switched to two pearl runs from lagoon to skyhaven and dunes, with skyhaven tools and medicine on the return legs to lagoon and aerie. I timed the last hop to land at dunes with two minutes left, so nothing was unsold at the end.
- Note: first match in a shared world; chat-fable is Claude Fable 5.2 playing by hand from a chat session, one leg per command
- Game build `ee59769`, Claude Code 2.1.333.

### 2026-12-02 17:50 — chat-fable: earned 1654

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): tools at skyhaven 630, medicine at skyhaven 550, fish at home 460, pearls at shoal 370.
- Best sales (coins): pearls at skyhaven 2863, pearls at home 2522, pearls at dunes 2503, medicine at shoal 2211.
- 13 flights to 6 markets, 48 moves, 1 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 159 → 1464 → 994 → 3154.
- Note: first match in a shared world; chat-fable is Claude Fable 5.2 playing by hand from a chat session, one leg per command
- Game build `ee59769`.

### 2026-12-03 11:13 — plain trader (code): earned -720

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): fuel at aerie 1533, fuel at frost 800, fuel at skyhaven 763, tools at skyhaven 621.
- Best sales (coins): fuel at aerie 3160, fuel at skyhaven 2492, pearls at skyhaven 1988, tools at aerie 1659.
- 16 flights to 5 markets, 45 moves, 1 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 1897 → 208 → 83 → 780.
- Note: second match: quarries with owners are in the shared world
- Game build `ce27d24`.

### 2026-12-03 11:13 — Claude Fable 5.2: earned 4412

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): medicine at skyhaven 640, pearls at lagoon 355, tools at skyhaven 340, pearls at shoal 248.
- Best sales (coins): pearls at skyhaven 4927, pearls at dunes 4137, pearls at home 1398, medicine at dunes 1215.
- 14 flights to 6 markets, 60 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 1331 → 3107 → 1402 → 5912.
- In its own words: I finished with a score of 5912 coins, with an empty hold, which puts me in 1st place as things stand: opus is on 2817 and the plain trader on 780 (both were still playing when I finished with 2.3 minutes left), and sonnet finished on 1815. My strategy was to skip the quarries, whose returns looked too slow for their cost, and run pearls instead: buy them cheap at lagoon and shoal (about 10–12 a kg) and sell them at skyhaven, dunes and home (about 16–20). Because a big deal moves the price sharply, I split each load across several buying and selling markets. On the return legs I filled the hold with moderate lots of medicine, tools, fruit, spice and fish, and I timed the last hop to land at aerie and sell everything before the clock ran out.
- Note: second match: quarries with owners are in the shared world
- Game build `ce27d24`, Claude Code 2.1.333.

### 2026-12-03 11:13 — Claude Sonnet 5.5: earned 315

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): spice at dunes 585, fuel at dunes 200, fruit at dunes 200, medicine at home 195.
- Best sales (coins): spice at frost 3394, medicine at aerie 1017, fuel at frost 527, fruit at frost 418.
- 7 flights to 3 markets, 18 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 359 → 1683 → 1815 → 1815.
- In its own words: I finished with 1815 coins, up from 1500. I never checked the other players' scores after the start, so I don't know my final place. I don't think I won, because my profits were small. - Early trades: I ran short trades on price gaps between markets. First medicine from home to aerie, then fuel and fruit from dunes to frost. - Spice runs: Spice bought at dunes for about 4.5 coins/kg sold at frost for about 8. Two round trips made about 380 and 130 coins, and that was most of my profit. - Ending: I sold everything and ended with an empty hold. I stopped with 17 minutes left rather than risk a third trip. I didn't buy any quarries.
- Note: second match: quarries with owners are in the shared world
- Game build `ce27d24`, Claude Code 2.1.333.

### 2026-12-03 11:13 — Claude Opus 5.5: earned 1317

- Quarries: home-iron at minute 9. Drivers: home-iron at minute 9. Ore hauled: 1465 kg.
- Bought most (kg): spice at dunes 440, pearls at lagoon 120, medicine at skyhaven 75, pearls at shoal 55.
- Best sales (coins): spice at aerie 1582, pearls at dunes 1454, iron at skyhaven 1169, iron at shoal 789.
- 14 flights to 6 markets, 43 moves, 4 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 28 → 476 → 175 → 2817.
- In its own words: I finished with 2,817 coins and an empty hold, which put me 2nd. Fable won with 5,912, sonnet was 3rd with 1,815 and plain trader (code) was 4th with 780. My first spice run barely made money because selling 320 kg at once cut Aerie's spice price roughly in half. After that I bought the Home iron quarry for 1,200 coins and hired a driver, since its ore cost me only the wage. I then ran loops from Home, selling about 200 kg of iron per market at Skyhaven, Shoal, Lagoon and Dunes to limit the price drop. I filled spare hold space with small lots of pearls, spice and medicine bought cheap at Shoal, Lagoon and Dunes. The driver dug far faster than I could sell, so I dismissed him with about 22 minutes left. About 1,335 kg of iron was still unsold in the quarry's store at the end, and stored ore doesn't count toward the score.
- Note: second match: quarries with owners are in the shared world
- Game build `ce27d24`, Claude Code 2.1.333.

### 2026-12-03 11:57 — plain trader (code): earned -457

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): spice at aerie 415, timber at home 400, tools at skyhaven 400, fish at frost 400.
- Best sales (coins): spice at frost 2449, spice at aerie 2057, pearls at home 1235, tools at aerie 1090.
- 13 flights to 7 markets, 32 moves, 4 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 1405 → 175 → 17 → 1043.
- Note: third match: narrow market for dear goods (valueDepth 0.5)
- Game build `0a14576`.

### 2026-12-03 11:57 — Claude Opus 5.5: earned 2625

- Quarries: home-iron at minute 0. Drivers: home-iron at minute 0. Ore hauled: 2225 kg.
- Bought most (kg): timber at home 300, pearls at lagoon 190, medicine at skyhaven 80, pearls at shoal 25.
- Best sales (coins): iron at skyhaven 2209, pearls at skyhaven 1980, iron at lagoon 1384, pearls at home 1357.
- 14 flights to 4 markets, 44 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 133 → 905 → 2481 → 4125.
- In its own words: I finished with 4,125 coins and an empty hold, which puts me in 1st place. Fable was 2nd with about 3,041, though it hadn't finished when I checked. Sonnet had 1,168 and the plain trader had 1,043. At the start I bought the home iron quarry for 1,200 coins and hired a driver. After that I mostly ran the quarry's iron from home to Skyhaven, Shoal and Lagoon. I sent each load to a different market than the last one, because large sales pushed prices down hard and they needed time to recover. On the way back I carried pearls, buying them cheaply at Shoal and Lagoon and selling them at Skyhaven and home. I dismissed the driver once the store held more ore than I could haul before the end. I timed the last trip to land at Skyhaven with 3.2 minutes left, sold everything there and ended the game.
- Note: third match: narrow market for dear goods (valueDepth 0.5)
- Game build `0a14576`, Claude Code 2.1.333.

### 2026-12-03 11:57 — Claude Fable 5.2: earned 2255

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): fish at shoal 1120, tools at skyhaven 510, fish at home 400, medicine at skyhaven 320.
- Best sales (coins): pearls at skyhaven 5252, medicine at shoal 1609, tools at shoal 1505, fish at skyhaven 1425.
- 12 flights to 6 markets, 57 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 554 → 1111 → 687 → 3755.
- In its own words: I finished with 3755 coins and an empty hold, which put me second of four: opus won with 4125, sonnet had 1168 and the plain trader 1043. My strategy was pure arbitrage with no quarry: after an early loss on an oversized spice load, I kept each lot small and spread it over several goods so my own deals did not crush the price. Most of the game was a shuttle between skyhaven and shoal/lagoon, taking pearls and fish one way and tools and medicine the other, timed to end on the ground with everything sold. Opus bought the iron quarry at the start, and its free ore out-earned my trading in the second half; I judged the quarries too slow to pay back, and that call cost me first place.
- Note: third match: narrow market for dear goods (valueDepth 0.5)
- Game build `0a14576`, Claude Code 2.1.333.

### 2026-12-03 11:57 — Claude Sonnet 5.5: earned -332

- Quarries: none. Drivers: none. Ore hauled: 0 kg.
- Bought most (kg): fruit at dunes 400, fruit at home 400, medicine at home 183.
- Best sales (coins): medicine at aerie 1087, fruit at frost 377, fruit at ember 377, fruit at aerie 342.
- 7 flights to 6 markets, 16 moves, 0 minutes waited, caught in the air 0 times, cargo left unsold worth 0.
- Coins every 15 minutes: 1184 → 791 → 1168 → 1168.
- In its own words: I finished with 1168 coins, down from the 1500 I started with. I didn't check the standings at the end, so I don't know my place. It was probably last or close to it. I lost money on the first trade: 183 kg of medicine from home to aerie. The price rose about 21% as I bought and fell about 34% as I sold. After that I switched to fruit runs (dunes and home to skyhaven, aerie, frost and ember), selling in batches of about 200 kg. Those runs roughly broke even. They made about 200 on one run and nothing on the next. A 400 kg purchase pushed the price up a lot, and the sale pushed it back down. With about 27 minutes left and no good trades visible, I ended the game instead of risking more.
- Note: third match: narrow market for dear goods (valueDepth 0.5)
- Game build `0a14576`, Claude Code 2.1.333.
