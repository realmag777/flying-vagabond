// Talks to a room (room-server.mjs): one function that makes a move and waits for its answer.
// Used by the MCP server of an agent, by the plain trader of a match and by play.mjs.

export function roomClient(url, name) {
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
      while (result.pending) {
        await sleep(250);
        result = await post('/poll', { name });
      }
      return result;
    },
  };
}
