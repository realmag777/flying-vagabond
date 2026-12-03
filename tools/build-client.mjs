// Builds the browser client into packages/client/dist (static files, ready for any web server).
//   node tools/build-client.mjs          production build (minified) and a size report
//   node tools/build-client.mjs --dev    readable build with source maps
import { build } from 'esbuild';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const client = join(root, 'packages', 'client');
const dist = join(client, 'dist');

export async function buildClient({ dev = false } = {}) {
  mkdirSync(dist, { recursive: true });
  await build({
    entryPoints: [join(client, 'src', 'main.js'), join(client, 'src', 'world', 'terrain-worker.js'), join(client, 'src', 'world', 'light-worker.js')],
    outdir: dist,
    entryNames: '[name]',
    bundle: true,
    minify: !dev,
    sourcemap: dev,
    format: 'esm',
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'warning',
  });
  copyFileSync(join(client, 'index.html'), join(dist, 'index.html'));
  copyFileSync(join(client, 'style.css'), join(dist, 'style.css'));
  // music and sounds: the library of the project, copied as it is
  const library = join(root, 'assets', 'audio', 'library');
  mkdirSync(join(dist, 'audio'), { recursive: true });
  if (existsSync(library))
    for (const name of readdirSync(library)) if (name.endsWith('.mp3')) copyFileSync(join(library, name), join(dist, 'audio', name));
  const pictures = join(root, 'assets', 'textures');
  mkdirSync(join(dist, 'textures'), { recursive: true });
  if (existsSync(pictures))
    for (const name of readdirSync(pictures)) if (name.endsWith('.webp')) copyFileSync(join(pictures, name), join(dist, 'textures', name));
  // the dictionaries of the other languages (data/i18n/en.json ...): the page loads the one it needs
  const languages = join(root, 'data', 'i18n');
  mkdirSync(join(dist, 'i18n'), { recursive: true });
  for (const name of readdirSync(languages))
    if (/^[a-z]{2}\.json$/.test(name))
      writeFileSync(join(dist, 'i18n', name), JSON.stringify(JSON.parse(readFileSync(join(languages, name), 'utf8'))));
  const sizes = {};
  let total = { raw: 0, gzip: 0, brotli: 0 };
  for (const name of readdirSync(dist)) {
    if (name.endsWith('.map') || name === 'sizes.json' || statSync(join(dist, name)).isDirectory()) continue;
    const bytes = readFileSync(join(dist, name));
    const row = {
      raw: bytes.length,
      gzip: gzipSync(bytes, { level: 9 }).length,
      brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    };
    sizes[name] = row;
    total = { raw: total.raw + row.raw, gzip: total.gzip + row.gzip, brotli: total.brotli + row.brotli };
  }
  sizes.total = total;
  writeFileSync(join(dist, 'sizes.json'), JSON.stringify(sizes, null, 2));
  return sizes;
}

if (process.argv[1] && process.argv[1].endsWith('build-client.mjs')) {
  const sizes = await buildClient({ dev: process.argv.includes('--dev') });
  const kb = (n) => (n / 1024).toFixed(1);
  for (const [name, s] of Object.entries(sizes))
    console.log(`${name.padEnd(20)} ${kb(s.raw).padStart(8)} KB   gzip ${kb(s.gzip).padStart(7)} KB   brotli ${kb(s.brotli).padStart(7)} KB`);
}
