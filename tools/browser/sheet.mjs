// Puts several screenshots of tools/browser/out on one sheet, to look at many of them at once.
//   node tools/browser/sheet.mjs <prefix> [columns] [name of the sheet]
// e.g. `node tools/browser/sheet.mjs secret- 4` makes out/sheet-secret-1.jpg, -2.jpg ... (12 pictures each).
import { chromium } from 'playwright-core';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const prefix = process.argv[2] || '';
const columns = Number(process.argv[3]) || 4;
const out = 'tools/browser/out';
const files = readdirSync(out)
  .filter((f) => f.startsWith(prefix) && f.endsWith('.png'))
  .sort();
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.FV_CHROME || undefined,
  channel: process.env.FV_CHROME ? undefined : 'msedge',
});
const PER = columns * 3;
for (let n = 0; n * PER < files.length; n++) {
  const part = files.slice(n * PER, (n + 1) * PER);
  const page = await browser.newPage({ viewport: { width: 1600, height: 100 } });
  const cells = part
    .map(
      (f) =>
        `<figure><img src="data:image/png;base64,${readFileSync(join(out, f)).toString('base64')}"><figcaption>${f.replace('.png', '')}</figcaption></figure>`,
    )
    .join('');
  await page.setContent(
    `<style>body{margin:0;background:#111;display:grid;grid-template-columns:repeat(${columns},1fr);gap:4px}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;background:#000b;color:#fff;font:14px sans-serif;padding:2px 6px}</style>${cells}`,
  );
  const name = join(out, `sheet-${prefix}${n + 1}.jpg`);
  writeFileSync(name, await page.screenshot({ fullPage: true, type: 'jpeg', quality: 80 }));
  console.log(name, part.length);
  await page.close();
}
await browser.close();
