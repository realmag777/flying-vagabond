// A bridge between outside AI agents and the game that is open in a browser: the agents become
// guests in the world the person is flying in - traders with their own coins and holds in the same
// economy (packages/game-core/src/agent-room.js, the "live" mode).
//
// The game is a static page and cannot be called from outside, so it calls here: it asks for the
// moves the agents have made (GET /pull), makes them in its world and sends the answers back
// (POST /push). To an agent the bridge looks like a room (room-server.mjs): the same /join, /act
// and /poll, so the same MCP server is used:
//
//   node tools/agent/bridge-server.mjs
//   open the game with ?agents=1 at the end of its address (or F2 -> Flights -> "let agents in")
//   FV_ROOM_URL=http://127.0.0.1:8160 FV_ROOM_NAME=ann FV_ROOM_MAX_WAIT=40 node tools/agent/mcp-server.mjs
//
// Settings (environment):
//   FV_BRIDGE_PORT   port, default 8160 (only 127.0.0.1 is listened on)
//
// Time in that world is real: a flight takes minutes. A move that waits (fly, wait) answers
// { pending: true } and the agent's side asks /poll for the arrival; with FV_ROOM_MAX_WAIT it stops
// asking after that many seconds and tells the model it is still under way.
import { createServer } from 'node:http';

const port = Number(process.env.FV_BRIDGE_PORT || 8160);
const PAGE_SILENCE = 6000; // ms without a /pull after which the game counts as closed
const ANSWER_WAIT = 10000; // ms the page has to answer a move

const queue = []; // moves waiting for the page: { id, path, body }
const waiters = new Map(); // id -> the function that takes the answer of the page
const arrived = new Map(); // name -> the answer of a move that waited (a flight, a wait)
const waiting = new Set(); // names with such a move not answered yet
let lastPull = 0;
let nextId = 1;
let moves = 0;

const pageOpen = () => Date.now() - lastPull < PAGE_SILENCE;

// Hands a move to the page and waits for what the page says.
function forward(path, body) {
  if (!pageOpen())
    return Promise.resolve({
      ok: false,
      error: 'the game is not open in a browser, or agents are not let in: open it with ?agents=1 at the end of its address',
    });
  const id = nextId++;
  moves++;
  queue.push({ id, path, body });
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiters.delete(id);
      resolve({ ok: false, error: 'the game did not answer: is its page still open and not paused?' });
    }, ANSWER_WAIT);
    waiters.set(id, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
  });
}

async function handle(method, path, body) {
  // ----- the page -----
  if (path === '/pull') {
    lastPull = Date.now();
    return { ok: true, commands: queue.splice(0) };
  }
  if (path === '/push') {
    lastPull = Date.now();
    if (body.id !== undefined) waiters.get(body.id)?.(body.result);
    waiters.delete(body.id);
    if (body.name !== undefined && body.answer !== undefined) {
      arrived.set(body.name, body.answer);
      waiting.delete(body.name);
    }
    return { ok: true };
  }
  // ----- the agents -----
  if (path === '/state') return { ok: true, gameOpen: pageOpen(), queued: queue.length, moves, underWay: [...waiting] };
  if (path === '/join') return forward('/join', { name: body.name });
  if (path === '/act') {
    arrived.delete(body.name); // an answer nobody came for is stale now
    const result = await forward('/act', { name: body.name, tool: body.tool, args: body.args || {} });
    if (result && result.pending) waiting.add(body.name);
    return result;
  }
  if (path === '/poll') {
    if (arrived.has(body.name)) {
      const result = arrived.get(body.name);
      arrived.delete(body.name);
      return result;
    }
    if (!pageOpen()) return { ok: false, error: 'the game has been closed' };
    return waiting.has(body.name) ? { ok: true, pending: true } : { ok: false, error: 'nothing is pending' };
  }
  return { ok: false, error: 'unknown address' };
}

createServer((request, response) => {
  // only a page served from this computer may read the answers
  const origin = request.headers.origin || '';
  const headers = { 'content-type': 'application/json' };
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-headers'] = 'content-type';
    headers['access-control-allow-methods'] = 'GET, POST, OPTIONS';
  }
  if (request.method === 'OPTIONS') {
    response.writeHead(204, headers);
    response.end();
    return;
  }
  let text = '';
  request.on('data', (chunk) => (text += chunk));
  request.on('end', async () => {
    let reply;
    try {
      reply = await handle(request.method, request.url.split('?')[0], text ? JSON.parse(text) : {});
    } catch (error) {
      reply = { ok: false, error: String(error.message || error) };
    }
    response.writeHead(200, headers);
    response.end(JSON.stringify(reply));
  });
}).listen(port, '127.0.0.1', () => console.log(`bridge: http://127.0.0.1:${port} - waiting for the game (open it with ?agents=1)`));
