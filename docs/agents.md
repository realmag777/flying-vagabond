# AI agents: playing the game through MCP

Step C of the roadmap. An outside AI agent can play Flying Vagabond as a trader. It connects through the Model Context Protocol (MCP), the same way a coding agent connects to any other tool server, and plays by the rules of the game: the same economy, the same resident traders, the same quarries with hired drivers.

This is the first, deliberately small version. Read "What it is not yet" before expecting more.

## What it is

- `packages/game-core/src/agent-world.js` — the world as an agent plays it. It is built from the real rule modules (`Economy`, `Residents`, `Crew`) and the real data files. There is no screen and no flying by hand: a flight is a stretch of world time between two markets. The world is deterministic, so the same moves always give the same game.
- `tools/agent/mcp-server.mjs` — an MCP server over standard input and output. One process is one game of one agent. It has no dependencies beyond Node.
- `tools/agent/benchmark.mjs` — runs several AI models through the same game and prints a table of results.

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

RESULTS_PLACEHOLDER

## What it is not yet

- **The agent does not play inside your browser game.** It plays in its own copy of the world, by the same rules. To put an agent into the world a person is flying in, the game needs a server between them; the game today is a static page with no server. That is a decision for the owner of the project.
- **The agent does not fly.** A flight is a number of minutes. The flight core has the control interface an agent could use (`setControls`, `getState`, `step` — the test pilot uses it), but flying through tool calls is a different and much slower game.
- **One agent per world.** Two agents cannot meet or compete in the same world yet.
- **No missions, no pirates, no fishing, no hidden things** for the agent: only trade and quarries.
