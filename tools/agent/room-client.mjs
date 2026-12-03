// Talks to a room (room-server.mjs): one function that makes a move and waits for its answer.
// Used by the MCP server of an agent, by the plain trader of a match and by play.mjs.

// maxWaitMs (or FV_ROOM_MAX_WAIT, seconds): how long a move that takes time is waited for; after
// that the answer is "still under way" and the caller asks again with "wait". For a world that runs
// in real time (the bridge to the game in a browser), where a flight takes minutes; 0 - no limit.
export function roomClient(url, name, { maxWaitMs = Number(process.env.FV_ROOM_MAX_WAIT || 0) * 1000 } = {}) {
  const post = async (path, body) => {
    const response = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return response.json();
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return {
    name,
    join: () => post('/join', { name }),
    state: async () => (await fetch(url + '/state')).json(),
    // A move. Flying and waiting come back when the world has reached that moment.
    async act(tool, args = {}) {
      let result = await post('/act', { name, tool, args });
      // the others have not joined yet: wait for them
      while (result.notBegun) {
        await sleep(500);
        result = await post('/act', { name, tool, args });
      }
      const since = Date.now();
      while (result.pending) {
        if (maxWaitMs > 0 && Date.now() - since > maxWaitMs)
          return {
            ok: true,
            underWay: true,
            note: 'still under way (this world runs in real time): call "wait" to wait on, or "look" to see how long is left',
          };
        await sleep(250);
        result = await post('/poll', { name });
      }
      return result;
    },
  };
}
