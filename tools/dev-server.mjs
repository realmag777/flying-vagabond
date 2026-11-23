// Local development server: rebuilds the client when the page is requested (and something has
// changed since the last build) and serves it.
//   node tools/dev-server.mjs            http://127.0.0.1:8157
//   PORT=9000 node tools/dev-server.mjs
// It only listens on this computer (127.0.0.1); deploying anywhere is a separate, explicit step.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildClient } from './build-client.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'client', 'dist');
const port = Number(process.env.PORT || 8157);
const production = process.argv.includes('--prod');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.mp3': 'audio/mpeg',
  '.webp': 'image/webp',
};

// The newest change among everything the client is built from. Walking a few hundred files takes
// milliseconds; a build takes a second on a free machine and many seconds on a busy one.
const project = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = [
  'packages/client/src',
  'packages/client/index.html',
  'packages/client/style.css',
  'packages/flight-core/src',
  'packages/game-core/src',
  'data',
  'assets',
];
function newest(path) {
  const info = statSync(path, { throwIfNoEntry: false });
  if (!info) return 0;
  if (!info.isDirectory()) return info.mtimeMs;
  let latest = 0;
  for (const name of readdirSync(path)) latest = Math.max(latest, newest(join(path, name)));
  return latest;
}
const changedAt = () => Math.max(...SOURCES.map((p) => newest(join(project, p))));

let building = null;
let builtFor = -1; // the change time the last build was made for
async function rebuild() {
  if (!building) {
    const stamp = changedAt();
    if (stamp === builtFor) return null; // nothing changed: the last build is still good
    building = buildClient({ dev: !production })
      .then((sizes) => {
        builtFor = stamp;
        return sizes;
      })
      .finally(() => {
        building = null;
      });
  }
  return building;
}

await rebuild();
createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) {
      path += 'index.html';
      await rebuild(); // every page load gets fresh code
    }
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch (error) {
    res.writeHead(error.errors ? 500 : 404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(error.errors ? 'Build failed:\n' + error.message : 'not found');
    if (error.errors) console.error(error.message);
  }
}).listen(port, '127.0.0.1', () => console.log(`Flying Vagabond dev server: http://127.0.0.1:${port}`));
