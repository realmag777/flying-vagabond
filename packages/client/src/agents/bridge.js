// The game's side of the bridge to outside AI agents (tools/agent/bridge-server.mjs).
// The game is a static page: nobody can call it, so - only when the player lets agents in - it asks
// a small server on this computer for the moves the agents have made, makes them in its own world
// (the guests of packages/game-core/src/agent-room.js) and sends the answers back.
// Without that permission this file makes no network request at all.

const EVERY = 350; // ms between two questions
const RETRY = 3000; // ms between two tries while the bridge does not answer

// game: { guestJoin(name), guestAct(name, tool, args) } - each returns the answer for the agent.
export function createAgentBridge(game, url) {
  let timer = null;
  let failures = 0;
  let asked = 0;
  let stopped = true;
  const post = (path, body) =>
    // (plain text: a "simple" request, the browser does not ask the server for leave first)
    fetch(url + path, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) }).catch(() => null);

  async function pull() {
    if (stopped) return;
    let data = null;
    try {
      data = await (await fetch(url + '/pull')).json();
      failures = 0;
    } catch {
      failures++;
    }
    if (data && Array.isArray(data.commands)) {
      for (const command of data.commands) {
        let result;
        try {
          result =
            command.path === '/join'
              ? game.guestJoin(command.body.name)
              : game.guestAct(command.body.name, command.body.tool, command.body.args || {});
        } catch (error) {
          result = { ok: false, error: String(error.message || error) };
        }
        asked++;
        post('/push', { id: command.id, result });
      }
    }
    if (!stopped) timer = setTimeout(pull, failures ? RETRY : EVERY);
  }

  return {
    url,
    start() {
      if (!stopped) return;
      stopped = false;
      pull();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
    // The answer of a move that took time (a flight, a wait) goes to the agent that made it.
    answer(name, result) {
      if (!stopped) post('/push', { name, answer: result });
    },
    get on() {
      return !stopped;
    },
    get connected() {
      return !stopped && failures === 0;
    },
    get moves() {
      return asked;
    },
  };
}
