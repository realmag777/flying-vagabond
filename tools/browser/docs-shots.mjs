// Turns screenshots of tools/browser/out (big PNG files, not in git) into the small JPEG pictures
// of docs/screenshots that the README shows.
//   node tools/browser/docs-shots.mjs
// The list below says which screenshot becomes which picture. Take the screenshots first:
//   node tools/browser/shot.mjs --scenario=mountains   (and life, water, houses, traders, quarry, dive, night, secrets, voxel --level=sky-ladder)
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PICTURES = {
  'mountains-home-sea-fall': 'waterfall',
  'life-farm-1': 'farm',
  'water-shoal-town': 'shoal-town',
  'houses-3': 'nordic-town',
  'traders-plane': 'trader-plane',
  'traders-boat': 'trader-boat',
  'quarry-home-iron-digging': 'quarry',
  'dive-reef': 'dive',
  'traders-map': 'map',
  'traders-market': 'market',
  'night-fireworks': 'night',
  'voxel-sky-ladder-above': 'cube-world',
  'secret-lighthouse-home': 'lighthouse',
  'secret-ghost-ship': 'ghost-ship',
};
const from = 'tools/browser/out';
const to = 'docs/screenshots';
const QUALITY = 0.84;
mkdirSync(to, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.FV_CHROME || undefined,
  channel: process.env.FV_CHROME ? undefined : 'msedge',
});
const page = await browser.newPage();
for (const [source, name] of Object.entries(PICTURES)) {
  const file = join(from, source + '.png');
  if (!existsSync(file)) {
    console.log(`skipped ${name}: no ${file}`);
    continue;
  }
  const png = 'data:image/png;base64,' + readFileSync(file).toString('base64');
  const jpeg = await page.evaluate(
    async ([url, quality]) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/jpeg', quality);
    },
    [png, QUALITY],
  );
  const bytes = Buffer.from(jpeg.slice(jpeg.indexOf(',') + 1), 'base64');
  writeFileSync(join(to, name + '.jpg'), bytes);
  console.log(`${name}.jpg  ${Math.round(bytes.length / 1024)} KB`);
}
await browser.close();
