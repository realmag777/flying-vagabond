// Measures the same view on two running copies of the game in turn, several times, so that a change
// of speed can be told from the mood of the machine (it varies a lot from minute to minute here).
//   node tools/browser/compare.mjs http://127.0.0.1:8158 http://127.0.0.1:8157 [rounds=3]
// The first address is usually an older version (a second dev server: PORT=8158 node tools/dev-server.mjs).
import { chromium } from 'playwright-core';

const urls = process.argv.slice(2, 4);
const rounds = Number(process.argv[4]) || 3;
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.FV_CHROME || undefined,
  channel: process.env.FV_CHROME ? undefined : 'msedge',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

async function measure(url) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(url + '/?autostart&nodev', { timeout: 120000 });
  await page.waitForFunction(() => window.__fv?.worldReady, null, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__fv.game;
    if (g.dayCycle) g.dayCycle.minutes = 0; // the same light for the whole measurement
    g.reset('cruise');
  });
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(4000);
  const frames = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const out = [];
        let last = performance.now();
        const tick = (now) => {
          out.push(now - last);
          last = now;
          if (out.length < 480) requestAnimationFrame(tick);
          else resolve(out);
        };
        requestAnimationFrame(tick);
      }),
  );
  const stats = await page.evaluate(() => {
    const s = window.__fv.game.stats;
    return { gpuMs: s.gpuMs, drawCalls: s.drawCalls, triangles: s.triangles, pixelRatio: s.pixelRatio };
  });
  await page.close();
  const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
  return {
    fps: +(1000 / avg).toFixed(1),
    gpuMs: +(stats.gpuMs || 0).toFixed(1),
    drawCalls: stats.drawCalls,
    triangles: stats.triangles,
    pixelRatio: stats.pixelRatio,
  };
}

for (let round = 1; round <= rounds; round++) for (const url of urls) console.log(round, url, JSON.stringify(await measure(url)));
await browser.close();
