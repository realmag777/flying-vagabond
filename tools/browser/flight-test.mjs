// Browser test: loads the client, checks the console is clean, performs a take-off with real
// keyboard events and measures frame times. Exits with code 1 on failure.
//
//   node tools/browser/flight-test.mjs [--url=http://localhost:8150/?autostart] [--headed] [--seconds=20]
//
// Needs the dev server (node tools/dev-server.mjs) or any static server with the built client.
// Set FV_CHROME to a Chrome / Chromium binary; without it Microsoft Edge is used.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : process.argv.includes(`--${name}`) ? true : def;
};
const url = arg('url', 'http://localhost:8150/?autostart');
const headed = arg('headed', false);
const measureSeconds = Number(arg('seconds', 20));
const KT = 0.514444;

const browser = await chromium.launch({
  headless: !headed,
  executablePath: process.env.FV_CHROME || undefined,
  channel: process.env.FV_CHROME ? undefined : 'msedge',
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--enable-precise-memory-info',
    '--disable-features=CalculateNativeWinOcclusion',
    '--start-maximized',
  ],
});
const context = await browser.newContext(headed ? { viewport: null } : { viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
const problems = [];
const consoleErrors = [];
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && consoleErrors.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

const state = () =>
  page.evaluate(() => {
    const s = window.__fv.game.sim.getState();
    return {
      ias: s.ias,
      altitude: s.position.altitude,
      agl: s.agl,
      wheels: s.wheelsOnGround,
      crashed: s.crashed,
      reason: s.crashReason,
      rpm: s.rpm,
      pitch: s.pitch,
      roll: s.roll,
      vs: s.verticalSpeed,
      time: s.time,
    };
  });
const waitFor = async (predicate, timeoutMs, label) => {
  const t0 = Date.now();
  for (;;) {
    const s = await state();
    if (s.crashed) throw new Error(`crashed while waiting for ${label}: ${s.reason}`);
    if (predicate(s)) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error(`timeout waiting for ${label}; state ${JSON.stringify(s)}`);
    await page.waitForTimeout(100);
  }
};

const report = { url };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__fv?.game?.started, null, { timeout: 60000 });
  report.timings = await page.evaluate(() => window.__fv.timings);
  report.gpu = await page.evaluate(() => {
    const gl = window.__fv.game.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  await page.waitForTimeout(1000);

  // ----- take-off with the keyboard -----
  await page.keyboard.press('KeyB'); // parking brake off
  await page.keyboard.down('KeyW'); // throttle up
  await page.waitForTimeout(2300);
  await page.keyboard.up('KeyW');
  const rolling = await waitFor((s) => s.ias > 55 * KT, 60000, 'rotation speed');
  report.rotateAfterSeconds = rolling.time;
  // Rotate and climb the way a keyboard pilot does: short taps on the arrows to hold about
  // 8 degrees nose up and the wings level (at full power the aircraft wants to roll left).
  let liftedOff = false;
  let top = await state();
  const key = async (code, down) => (down ? page.keyboard.down(code) : page.keyboard.up(code));
  const flyFor = async (ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const s = await state();
      if (s.crashed) throw new Error('crashed in flight: ' + s.reason);
      await key('ArrowDown', s.pitch < 0.14);
      await key('ArrowRight', s.roll < -0.04);
      await key('ArrowLeft', s.roll > 0.04);
      if (!liftedOff && s.wheels === 0 && s.agl > 3) liftedOff = true;
      top = s;
      await page.waitForTimeout(40);
    }
    for (const code of ['ArrowDown', 'ArrowRight', 'ArrowLeft']) await page.keyboard.up(code);
  };
  await flyFor(22000);
  if (!liftedOff) problems.push('no lift-off within 22 s after the rotation speed');
  report.climb = { agl: top.agl, kcas: top.ias / KT, verticalSpeedFpm: top.vs / 0.00508 };
  if (top.agl < 25) problems.push(`the aircraft did not climb: ${top.agl.toFixed(1)} m above ground after 12 s`);

  // ----- frame time measurement in flight -----
  const framesPromise = page.evaluate(
    (seconds) =>
      new Promise((resolve) => {
        const deltas = [];
        let last = 0;
        const t0 = performance.now();
        const tick = (now) => {
          if (last) deltas.push(now - last);
          last = now;
          if (now - t0 < seconds * 1000) requestAnimationFrame(tick);
          else resolve(deltas);
        };
        requestAnimationFrame(tick);
      }),
    measureSeconds,
  );
  await flyFor(measureSeconds * 1000 - 500);
  const frames = await framesPromise;
  const sorted = [...frames].sort((a, b) => a - b);
  const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
  const worst = sorted.slice(Math.floor(sorted.length * 0.99));
  report.frames = {
    count: frames.length,
    fpsAvg: +(1000 / avg).toFixed(1),
    frameAvgMs: +avg.toFixed(2),
    frameP99Ms: +sorted[Math.floor(sorted.length * 0.99)].toFixed(2),
    frameMaxMs: +sorted[sorted.length - 1].toFixed(2),
    fps1pctLow: +(1000 / (worst.reduce((a, b) => a + b, 0) / worst.length)).toFixed(1),
    stallsOver250ms: frames.filter((d) => d > 250).length,
  };
  report.stats = await page.evaluate(() => window.__fv.game.stats);
  const end = await state();
  if (end.crashed) problems.push('crashed during the measurement: ' + end.reason);
  mkdirSync('tools/browser/out', { recursive: true });
  await page.screenshot({ path: 'tools/browser/out/flight-test.png' });
} catch (error) {
  problems.push(String(error.message || error));
}
if (consoleErrors.length) problems.push(`console: ${consoleErrors.slice(0, 5).join(' | ')}`);
report.problems = problems;
report.passed = problems.length === 0;
console.log(JSON.stringify(report, null, 1));
mkdirSync('tools/browser/out', { recursive: true });
writeFileSync('tools/browser/out/flight-test.json', JSON.stringify(report, null, 1));
await browser.close();
process.exit(report.passed ? 0 : 1);
