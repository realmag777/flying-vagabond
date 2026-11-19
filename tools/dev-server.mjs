// Local development server: rebuilds the client when the page is requested and serves it.
//   node tools/dev-server.mjs            http://127.0.0.1:8157
//   PORT=9000 node tools/dev-server.mjs
// It only listens on this computer (127.0.0.1); deploying anywhere is a separate, explicit step.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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

let building = null;
async function rebuild() {
  if (!building) {
    building = buildClient({ dev: !production }).finally(() => {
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
