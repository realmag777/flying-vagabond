// Turns a generated picture into a game texture: square, small, WebP, average brightness in the middle
// (so that the shader can use it as "lighter / darker than usual"). Also writes a 2x2 tiling preview
// to look at the seams. The browser of the tests does the work (no image library in the project).
//
//   node tools/textures/convert.mjs <source.png> <name> [size=512]
//   -> assets/textures/<name>.webp and tools/browser/out/<name>-tiles.png

import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [source, name, sizeArg] = process.argv.slice(2);
if (!source || !name) throw new Error('usage: convert.mjs <source.png> <name> [size]');
const size = Number(sizeArg || 512);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.FV_CHROME || undefined,
  channel: process.env.FV_CHROME ? undefined : 'msedge',
});
const page = await browser.newPage();
const data = 'data:image/png;base64,' + readFileSync(source).toString('base64');
const result = await page.evaluate(
  async ({ data, size }) => {
    const image = new Image();
    image.src = data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    const side = Math.min(image.width, image.height);
    c.drawImage(image, 0, 0, side, side, 0, 0, size, size);
    // grey, with the average moved to the middle
    const pixels = c.getImageData(0, 0, size, size);
    const d = pixels.data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    const mean = sum / (d.length / 4);
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, 127.5 + ((d[i] + d[i + 1] + d[i + 2]) / 3 - mean) * 1.15));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    c.putImageData(pixels, 0, 0);
    const tiles = document.createElement('canvas');
    tiles.width = size * 2;
    tiles.height = size * 2;
    const t = tiles.getContext('2d');
    for (const [x, y] of [
      [0, 0],
      [size, 0],
      [0, size],
      [size, size],
    ])
      t.drawImage(canvas, x, y);
    return { mean, webp: canvas.toDataURL('image/webp', 0.82), tiles: tiles.toDataURL('image/png') };
  },
  { data, size },
);
await browser.close();
mkdirSync('assets/textures', { recursive: true });
mkdirSync('tools/browser/out', { recursive: true });
const bytes = Buffer.from(result.webp.split(',')[1], 'base64');
writeFileSync(`assets/textures/${name}.webp`, bytes);
writeFileSync(`tools/browser/out/${name}-tiles.png`, Buffer.from(result.tiles.split(',')[1], 'base64'));
console.log(`${name}.webp: ${size}x${size}, ${(bytes.length / 1024).toFixed(0)} KB, source brightness ${(result.mean / 255).toFixed(2)}`);
