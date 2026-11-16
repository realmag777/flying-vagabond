// Runs every benchmark variant in a real (headed) browser and stores the results as JSON.
// Usage: node tools/bench/run.mjs [--mode=vsync|uncapped] [--dur=60] [--variants=raw,three] [--gpu=default|high]
//        [--browser=msedge|chromium] [--shot] [--w=1920 --h=1080]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : process.argv.includes(`--${name}`) ? true : def;
};
const mode = arg('mode', 'vsync');
const dur = Number(arg('dur', 60));
const warm = Number(arg('warm', 3));
const variants = String(arg('variants', 'raw,three,playcanvas')).split(',');
const gpu = arg('gpu', 'default');
const browserName = arg('browser', 'msedge');
const width = Number(arg('w', 1920));
const height = Number(arg('h', 1080));
const shot = arg('shot', false);
const repeat = Number(arg('repeat', 1));
const exe = arg('exe', undefined); // explicit browser binary, e.g. Playwright's bundled Chromium

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const root = join(here, 'dist');
const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const args = [
  '--enable-precise-memory-info',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
  '--start-maximized',
  // Windows marks covered windows as occluded and throttles them to 1 fps; keep rendering anyway.
  '--disable-features=CalculateNativeWinOcclusion',
];
if (mode === 'uncapped') args.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
if (gpu === 'high') args.push('--force_high_performance_gpu');

const results = [];
const order = [];
for (let r = 0; r < repeat; r++) order.push(...(r % 2 ? [...variants].reverse() : variants));
for (const name of order) {
  // A fresh browser per variant: no shared caches, shader caches or heap between engines.
  const browser = await chromium.launch({
    headless: false,
    channel: exe ? undefined : browserName === 'msedge' ? 'msedge' : undefined,
    executablePath: exe || undefined,
    args,
  });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  await page.bringToFront();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/${name}/?dur=${dur}&warm=${warm}&w=${width}&h=${height}`);
  if (shot) {
    await page.waitForTimeout(2500);
    await mkdir(join(here, 'results'), { recursive: true });
    await page.screenshot({ path: join(here, 'results', `shot-${name}.png`) });
  }
  let result;
  try {
    await page.waitForFunction(() => window.__benchResult, null, { timeout: (dur + warm + 60) * 1000, polling: 500 });
    result = await page.evaluate(() => window.__benchResult);
  } catch (e) {
    result = { name, failed: String(e) };
  }
  const client = await context.newCDPSession(page);
  const metrics = await client.send('Performance.getMetrics').catch(() => null);
  const pick = (k) => metrics?.metrics.find((m) => m.name === k)?.value;
  result.jsHeapUsedMB = pick('JSHeapUsedSize') ? +(pick('JSHeapUsedSize') / 1048576).toFixed(1) : null;
  result.mode = mode;
  result.gpuFlag = gpu;
  result.errors = errors;
  results.push(result);
  console.log(JSON.stringify(result));
  await browser.close();
  await new Promise((r) => setTimeout(r, 8000)); // let the GPU cool down between variants
}
server.close();

await mkdir(join(here, 'results'), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const file = join(here, 'results', `${stamp}-${mode}-${gpu}.json`);
await writeFile(file, JSON.stringify(results, null, 2));
console.log('saved', file);
