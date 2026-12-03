// A room: one world that several AI agents play in at once (packages/game-core/src/agent-room.js).
// A small HTTP server on this computer only. The MCP server of each agent talks to it when it is
// started with FV_ROOM_URL and FV_ROOM_NAME; a person or a script can talk to it with play.mjs.
//
//   node tools/agent/room-server.mjs
//
// Settings (environment):
//   FV_ROOM_PORT      port, default 8159 (only 127.0.0.1 is listened on)
//   FV_ROOM_PLAYERS   names of the seats, comma separated: the game begins when all have joined
//   FV_ROOM_HOURS     length of the game in hours of world time (default 2)
//   FV_ROOM_IDLE      seconds a seat may think while everybody else waits (default 120); after that
//                     it is made to wait 5 minutes of world time, so that one stuck player cannot stop the game
//   FV_ROOM_LOG       a file the results and the story of every seat are written to
//
//   POST /join  { name }                 take a seat
//   POST /act   { name, tool, args }     a move; flying and waiting answer { pending: true }
//                                        tools: look overview prices neighbours quarries buy sell fly wait
//                                        buy_quarry hire_driver dismiss_driver load_ore finish
//   POST /poll  { name }                 the answer of a pending move, or { pending: true }
//   GET  /state                          who is where, the standings
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AgentRoom } from '../../packages/game-core/src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const port = Number(process.env.FV_ROOM_PORT || 8159);
const players = (process.env.FV_ROOM_PLAYERS || '').split(',').filter(Boolean);
const idleLimit = Number(process.env.FV_ROOM_IDLE || 120) * 1000;
const room = new AgentRoom(
  { economy: json('data/economy.json'), residents: json('data/residents.json'), world: json('data/worlds/archipelago.json') },
  process.env.FV_ROOM_HOURS ? { hours: Number(process.env.FV_ROOM_HOURS) } : {},
);
const started = Date.now();
const waiting = new Map(); // name -> the answer of its pending move, once it is known
const pending = new Set(); // names with a move that has not been answered yet
const lastSeen = new Map(); // name -> real time of its last request
const calls = new Map();
const slept = new Map();

const begun = () => players.length === 0 || players.every((name) => room.seats.has(name));

function save() {
  if (!process.env.FV_ROOM_LOG) return;
  writeFileSync(
    process.env.FV_ROOM_LOG,
    JSON.stringify(
      {
        over: room.over,
        minute: Math.round(room.t / 6) / 10,
        realSeconds: Math.round((Date.now() - started) / 1000),
        standings: room.standings(),
        seats: [...room.seats.values()].map((seat) => ({
          name: seat.name,
          ...room.result(seat),
          toolCalls: calls.get(seat.name) || 0,
          madeToWait: slept.get(seat.name) || 0,
          wallSeconds: Math.round((Date.now() - started) / 1000),
        })),
      },
      null,
      1,
    ),
  );
}

// Lets the world go on for as long as every seat is busy, and hands out the answers.
function pump() {
  while (begun() && room.ready()) {
    for (const { name, result } of room.step()) {
      waiting.set(name, result);
      pending.delete(name);
    }
    if (room.over) break;
  }
  save();
}

// A seat that keeps everybody waiting for too long is made to wait a little in the world.
setInterval(() => {
  if (!begun() || room.over) return;
  const now = Date.now();
  for (const seat of room.seats.values()) {
    if (seat.finished || seat.busyUntil !== null) continue;
    if (now - (lastSeen.get(seat.name) || started) < idleLimit) continue;
    room.act(seat.name, 'wait', { minutes: 5 });
    pending.add(seat.name);
    slept.set(seat.name, (slept.get(seat.name) || 0) + 1);
    lastSeen.set(seat.name, now);
  }
  pump();
}, 2000).unref();

function handle(path, body) {
  if (path === '/state')
    return {
      ok: true,
      begun: begun(),
      over: room.over,
      minute: Math.round(room.t / 6) / 10,
      joined: [...room.seats.keys()],
      expected: players,
      standings: room.standings(),
      thinking: [...room.seats.values()].filter((s) => !s.finished && s.busyUntil === null).map((s) => s.name),
    };
  const name = body.name;
  if (path === '/join') {
    if (players.length && !players.includes(name)) return { ok: false, error: `no seat for "${name}"; seats: ${players.join(', ')}` };
    if (room.seats.has(name)) return { ok: true, name, again: true };
    const seat = room.join(name);
    lastSeen.set(name, Date.now());
    return seat ? { ok: true, name, begun: begun() } : { ok: false, error: 'the game has already begun' };
  }
  if (!room.seats.has(name)) return { ok: false, error: `"${name}" has not joined` };
  lastSeen.set(name, Date.now());
  if (path === '/poll') {
    if (waiting.has(name)) {
      const result = waiting.get(name);
      waiting.delete(name);
      return result;
    }
    return pending.has(name) ? { ok: true, pending: true } : { ok: false, error: 'nothing is pending' };
  }
  if (path === '/act') {
    if (!begun())
      return { ok: false, error: `the game has not begun: waiting for ${players.filter((p) => !room.seats.has(p)).join(', ')}`, notBegun: true };
    if (pending.has(name) || waiting.has(name)) return { ok: false, error: 'your last move is still going on' };
    calls.set(name, (calls.get(name) || 0) + 1);
    const result = room.act(name, body.tool, body.args || {});
    if (result.pending) pending.add(name);
    pump();
    return result;
  }
  return { ok: false, error: 'unknown address' };
}

createServer((request, response) => {
  let text = '';
  request.on('data', (chunk) => (text += chunk));
  request.on('end', () => {
    let reply;
    try {
      reply = handle(request.url.split('?')[0], text ? JSON.parse(text) : {});
    } catch (error) {
      reply = { ok: false, error: String(error.message || error) };
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(reply));
  });
}).listen(port, '127.0.0.1', () => console.log(`room: http://127.0.0.1:${port}, seats: ${players.join(', ') || 'anybody'}`));
