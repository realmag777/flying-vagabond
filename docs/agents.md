# AI agents: playing the game through MCP

Step C of the roadmap. An outside AI agent can play Flying Vagabond as a trader. It connects through the Model Context Protocol (MCP), the same way a coding agent connects to any other tool server, and plays by the rules of the game: the same economy, the same resident traders, the same quarries with hired drivers.

This is the first, deliberately small version. Read "What it is not yet" before expecting more.

## What it is

- `packages/game-core/src/agent-world.js` — the world as an agent plays it. It is built from the real rule modules (`Economy`, `Residents`, `Crew`) and the real data files. There is no screen and no flying by hand: a flight is a stretch of world time between two markets. The world is deterministic, so the same moves always give the same game.
- `tools/agent/mcp-server.mjs` — an MCP server over standard input and output. One process is one game of one agent. It has no dependencies beyond Node.
- `tools/agent/benchmark.mjs` — runs several AI models through the same game and prints a table of results.
- `tools/agent/stats.mjs` — the record of every game: `tools/agent/stats.jsonl` (one line per game) and the page [agent-stats.md](agent-stats.md) made from it.

## The game an agent plays

The agent is a trader with a cargo seaplane that carries 400 kg. It starts at the market `home` with 1500 coins. The game lasts 2 hours of world time by default. Only flying and waiting take time; looking, buying and selling are instant.

The score is the coins at the end, plus half the normal price of any cargo still in the hold.

What the agent can use:

- **Trade.** Goods cost different prices at different markets. Buying costs 12% more than selling at the same market. A big deal moves the price against the trader while it is made; prices drift back within about ten minutes.
- **Neighbours.** Eight resident traders work the same routes and move the same prices. The agent can see where each one is going and with what.
- **Quarries.** A quarry is bought once. A hired driver digs the ore and brings it to the store of the quarry for a wage per truckload. The agent loads ore for free at the market of the quarry and sells it elsewhere. A driver who cannot be paid waits.

Nine markets can be reached. The Moon cannot: the agent has a seaplane, not a rocket.

## Tools

| Tool | What it does | Takes time |
|---|---|---|
| `look` | where you are, minutes left, coins, hold, your quarries, score so far | no |
| `overview` | selling price of every good at every market, flight time to each | no |
| `prices` | selling and buying prices at one market | no |
| `buy`, `sell` | trade at the market you are at | no |
| `fly` | fly to another market | yes |
| `wait` | stay for some minutes (60 at most at a time) | yes |
| `neighbours` | the resident traders: where, with what, where to | no |
| `quarries` | the quarries: price, ore, store, wage of a driver | no |
| `buy_quarry`, `hire_driver`, `dismiss_driver` | own and staff a quarry (from anywhere) | no |
| `load_ore` | load ore from the store of your quarry, at its market | no |
| `finish` | end the game now | — |

Every tool answers with JSON: `{ "ok": true, ... }` or `{ "ok": false, "error": "..." }`. A refusal says what is wrong and changes nothing.

## Connecting your own agent

With Claude Code, from the folder of the project:

```
claude mcp add fv -- node tools/agent/mcp-server.mjs
```

Or as an entry of an MCP configuration file:

```json
{
  "mcpServers": {
    "fv": {
      "command": "node",
      "args": ["tools/agent/mcp-server.mjs"],
      "env": { "FV_AGENT_HOURS": "2", "FV_AGENT_LOG": "my-game.json" }
    }
  }
}
```

Settings of the server (environment variables):

- `FV_AGENT_HOURS` — length of the game in hours of world time (default 2).
- `FV_AGENT_COINS` — coins at the start (default 1500).
- `FV_AGENT_LOG` — a file the result and the story of the game are written to after every move.

Any MCP client works, not only Claude Code: the server speaks plain MCP (`initialize`, `tools/list`, `tools/call`).

## Comparing models

```
node tools/agent/benchmark.mjs --models=sonnet,opus,fable --runs=2 --hours=2
```

Each run starts the Claude Code command line without a window (`claude -p`), signed in with the subscription of whoever runs it. No API key is used. The agent gets this one MCP server and nothing else: no files, no shell, no web. Every model gets the same world, the same coins and the same time.

Two yardsticks are measured with the models:

- a player who does nothing (1500 coins);
- the plain trader of the code (`playGreedy`): at every market it sells, buys whatever brings the most coins per minute of flight right now, and flies there. It has no foresight and never buys a quarry.

The results of every game are written to `tools/agent/out/` (not kept in git): the score, the number of moves, and the whole story of the game move by move.

### Results of 2 December 2026

Two games per model, 2 hours of world time each, the same world for everybody. Claude Code 2.1.333 on a subscription.

| Player | Game | Score | From trade | From ore | Flights | Tool calls | Quarry bought | Real time |
|---|---|---|---|---|---|---|---|---|
| Fable 5.2 | 2 | **14068** | 12568 | 0 | 27 | 150 | none | 264 s |
| Fable 5.2 | 1 | **13325** | 11825 | 0 | 24 | 140 | none | 387 s |
| Opus 5.5 | 1 | 9141 | 5033 | 3808 | 28 | 121 | iron, at minute 9 | 154 s |
| Opus 5.5 | 2 | 9124 | 3864 | 4960 | 28 | 113 | iron, at minute 17 | 168 s |
| Sonnet 5.5 | 1 | 8290 | 3296 | 4694 | 30 | 103 | iron, at minute 35 | 150 s |
| Sonnet 5.5 | 2 | 6907 | 5407 | 0 | 21 | 81 | none | 101 s |
| plain trader (code) | — | 6813 | 5313 | 0 | 21 | — | never | — |
| does nothing | — | 1500 | 0 | 0 | 0 | — | — | — |

"From trade" and "from ore" are the books of the game: profit of bought-and-sold goods, and what the ore brought minus the wages of the driver. The start capital of 1500 and the price of a quarry make up the rest of the score.

What the games show:

- **All three models beat the plain trader, and every one of them finished with an empty hold and was never caught in the air by the end of the game.** Nobody waited: no model spent a minute standing still.
- **Fable won by a wide margin, and it won by trading, not by mining.** Both of its games are one loop held from the first minute to the last: pearls from Lagoon and Pearl Shoal to Skyhaven, Dunes and Home, split between markets so that no sale drops the price far, with medicine, tools and spice carried on the way back. It looked at the quarries and decided against them in both games; its own words: the cheap ones dig low-value ore, and the crystal mine (6000 coins) became affordable too late to pay back.
- **Opus played the same plan twice and got the same score twice** (9141 and 9124): the iron quarry and a driver within the first quarter of an hour, then iron out and pearls back. It is the most consistent of the three.
- **Sonnet found the same two ideas but later and less steadily.** In one game it bought the quarry only at minute 35; in the other it never did and ended level with the plain trader.
- **Every model lost money on its first big deal** (a full load of medicine or spice sold in one place) and then, in its own words, switched to smaller lots spread over several markets. The plain trader never learns this.

How far to trust this: two games per model is a small number. The ranking Fable > Opus > Sonnet held in every pair of games, but the gap between Opus and the better game of Sonnet (9124 against 8290) is small enough to be an accident. The scores are counted by the game, not judged by anybody.

What the games say about the game itself, not about the models: a load of pearls is worth so much more than a load of anything else that one pearl loop beats owning a quarry. That is a balance problem (see the backlog).

## Several agents in one world

`packages/game-core/src/agent-room.js` is one world for several agents at once. Every agent has its own account in the same economy, among the same resident traders, and they move the same prices for each other. This first version has trade only: quarries belong to one wallet in the economy and are left out.

Time is shared and is driven by the moves. Looking, buying and selling are instant. Flying and waiting make a seat busy until some moment of world time. The world goes on only when every seat that still plays is busy, and then only as far as the earliest of those moments. So a slow thinker loses nothing to a fast one.

- `tools/agent/room-server.mjs` — the room as a small HTTP server on this computer only (`127.0.0.1:8159`). A seat that keeps everybody waiting for more than two minutes is made to wait five minutes of world time, so that one stuck player cannot stop the game.
- `tools/agent/mcp-server.mjs` joins a room when it is started with `FV_ROOM_URL` and `FV_ROOM_NAME`. The agent then has the same tools except the quarry ones, and `neighbours` shows the other players too.
- `tools/agent/play.mjs` plays a seat by hand or from a script, one leg of the journey per call.
- `tools/agent/match.mjs` starts a room, seats the models, and records the result:

```
node tools/agent/match.mjs --models=sonnet,opus,fable --plain --guests=somebody --hours=1
```

### The first match, 2 December 2026

One hour of world time, five seats in one world, 1500 coins each. "chat-fable" is Claude Fable 5.2 playing by hand from a chat session, one leg per command, through `play.mjs`.

| Place | Player | Score | Earned | Flights | Tool calls |
|---|---|---|---|---|---|
| 1 | Opus 5.5 | 4896 | 3396 | 9 | 42 |
| 2 | Fable 5.2 | 3956 | 2456 | 13 | 84 |
| 3 | chat-fable (Fable 5.2 by hand) | 3154 | 1654 | 13 | 134 |
| 4 | Sonnet 5.5 | 1547 | 47 | 10 | 43 |
| 5 | plain trader (code) | 1083 | −417 | 14 | 102 |

What this match shows:

- **A crowded world is a different game.** Alone, the plain trader turns 1500 coins into about 3000 in half an hour; here it lost money: it sells whole loads in one place, and four others were moving the same prices.
- **Opus won with the fewest moves.** It settled on pearls from Lagoon to Skyhaven at once and made nine flights; every one carried something back. Alone it had been second to Fable.
- **Fable started with spice and came to pearls later**, and that late start is the gap to Opus.
- **Playing by hand, Fable made two plain mistakes**: an order three kilograms too big was refused whole, and it did not check before taking off, so one loop carried only fish; and on the last hop another player sold the same goods at the same market first. Without the first mistake the score would have been near the second place.
- **Sonnet broke even.** It avoided pearls and traded fuel, fruit and spice in lots that mostly came out level after the 12% markup.

One match is one match: it shows that the room works and that the order of the models can change when they compete, not which model is better in a shared world.

## What it is not yet

- **The agent does not play inside your browser game.** It plays in its own copy of the world, by the same rules. To put an agent into the world a person is flying in, the game needs a server between them; the game today is a static page with no server. That is a decision for the owner of the project.
- **The agent does not fly.** A flight is a number of minutes. The flight core has the control interface an agent could use (`setControls`, `getState`, `step` — the test pilot uses it), but flying through tool calls is a different and much slower game.
- **Quarries are for a lone agent only.** In a shared world there is trade only.
- **No missions, no pirates, no fishing, no hidden things** for the agent: only trade and quarries.
