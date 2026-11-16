// Prints per-variant medians over all valid runs found in tools/bench/results/*.json.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'results');
const filter = process.argv[2] ?? '';
const groups = new Map();
for (const f of readdirSync(dir).filter((n) => n.endsWith('.json') && n.includes(filter))) {
  for (const r of JSON.parse(readFileSync(join(dir, f), 'utf8'))) {
    const key = `${r.mode} ${r.width}x${r.height} | ${/NVIDIA/.test(r.gpu) ? 'MX450' : /Iris/.test(r.gpu) ? 'Iris Xe' : r.gpu} | ${r.name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
}
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN;
};
const rows = {};
for (const [key, all] of [...groups].sort()) {
  const runs = all.filter((r) => r.valid);
  const m = (k) => median(runs.map((r) => r[k]));
  rows[key] = {
    runs: `${runs.length}/${all.length}`,
    fps: m('fpsAvg'),
    avgMs: m('frameAvgMs'),
    p99Ms: m('frameP99Ms'),
    maxMs: m('frameMaxMs'),
    low1: m('fps1pctLow'),
    over33: m('framesOver33ms'),
    cpuMs: m('cpuAvgMs'),
    gpuMs: m('gpuAvgMs'),
    calls: m('drawCallsAvg'),
    tris: m('trianglesAvg'),
    firstMs: m('firstFrameMs'),
    heapMB: m('heapMaxMB'),
  };
}
console.table(rows);
