// Bundles every benchmark variant with esbuild (minified, tree-shaken) and records download sizes.
import { build } from 'esbuild';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const VARIANTS = ['raw', 'three', 'playcanvas'];
const html = (name) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>bench: ${name}</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}</style>
</head>
<body>
<script type="module" src="./main.js"></script>
</body>
</html>
`;

const sizes = {};
for (const name of VARIANTS) {
  const outdir = join(here, 'dist', name);
  mkdirSync(outdir, { recursive: true });
  await build({
    entryPoints: [join(here, name, 'main.js')],
    outfile: join(outdir, 'main.js'),
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'warning',
  });
  writeFileSync(join(outdir, 'index.html'), html(name));
  const js = readFileSync(join(outdir, 'main.js'));
  sizes[name] = {
    rawKB: +(js.length / 1024).toFixed(1),
    gzipKB: +(gzipSync(js, { level: 9 }).length / 1024).toFixed(1),
    brotliKB: +(brotliCompressSync(js, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length / 1024).toFixed(1),
  };
}
writeFileSync(join(here, 'dist', 'sizes.json'), JSON.stringify(sizes, null, 2));
console.table(sizes);
