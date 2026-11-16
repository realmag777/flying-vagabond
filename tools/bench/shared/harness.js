// Measurement harness shared by all benchmark variants.
// Usage: const h = createHarness('name'); ... h.ready(info); each frame: t = h.begin(now); render; h.end(calls, tris).
import { LOOP_SECONDS } from './scene.js';

const params = new URLSearchParams(location.search);
const DURATION = Number(params.get('dur') ?? 60);
const WARMUP = Number(params.get('warm') ?? 3);

export const VIEW = {
  width: Number(params.get('w') ?? 0) || window.innerWidth,
  height: Number(params.get('h') ?? 0) || window.innerHeight,
};

function gpuString() {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  if (!gl) return 'no webgl2';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const s = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return s;
}

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

export function createHarness(name) {
  const gpu = gpuString();
  const max = Math.ceil((DURATION + 5) * 1000);
  const dts = new Float32Array(max);
  const cpus = new Float32Array(max);
  let n = 0;
  let callsSum = 0;
  let trisSum = 0;
  let last = 0;
  let startAt = 0;
  let frameT0 = 0;
  let firstFrameMs = 0;
  let framesSeen = 0;
  let done = false;
  let info = {};
  let heapStart = 0;
  let heapMax = 0;
  // A hidden or occluded tab is throttled by the browser and makes the run meaningless.
  let hiddenEvents = document.visibilityState === 'visible' ? 0 : 1;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') hiddenEvents++;
  });

  // GPU time of the commands issued between begin() and end(), via a timer query (WebGL2 only).
  let gl = null;
  let timerExt = null;
  let activeQuery = null;
  const pending = [];
  let gpuSum = 0;
  let gpuCount = 0;
  let gpuMax = 0;
  function pollQueries() {
    while (pending.length) {
      const q = pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      pending.shift();
      if (!gl.getParameter(timerExt.GPU_DISJOINT_EXT) && recording) {
        const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        gpuSum += ms;
        gpuCount++;
        if (ms > gpuMax) gpuMax = ms;
      }
      gl.deleteQuery(q);
    }
  }
  let recording = false;

  const overlay = document.createElement('pre');
  overlay.style.cssText =
    'position:fixed;left:8px;top:8px;margin:0;padding:8px 10px;background:rgba(0,0,0,.65);color:#fff;font:12px/1.35 monospace;z-index:10;max-height:95vh;overflow:auto;white-space:pre-wrap';
  overlay.textContent = `${name}: loading...`;
  document.body.appendChild(overlay);
  let overlayAt = 0;

  function finish() {
    done = true;
    const d = Array.from(dts.subarray(0, n)).sort((a, b) => a - b);
    const total = d.reduce((s, v) => s + v, 0);
    const avg = total / n;
    const worstCount = Math.max(1, Math.floor(n * 0.01));
    let worstSum = 0;
    for (let k = n - worstCount; k < n; k++) worstSum += d[k];
    let cpuSum = 0;
    let cpuMax = 0;
    for (let k = 0; k < n; k++) {
      cpuSum += cpus[k];
      if (cpus[k] > cpuMax) cpuMax = cpus[k];
    }
    const median = percentile(d, 0.5);
    let hitches = 0;
    let over33 = 0;
    let over50 = 0;
    let stalls = 0;
    for (let k = 0; k < n; k++) {
      if (d[k] > median * 2 && d[k] > median + 4) hitches++;
      if (d[k] > 33.4) over33++;
      if (d[k] > 50) over50++;
      if (d[k] > 250) stalls++;
    }
    const round = (v) => Math.round(v * 100) / 100;
    const result = {
      name,
      gpu,
      ...info,
      width: VIEW.width,
      height: VIEW.height,
      seconds: round(total / 1000),
      frames: n,
      fpsAvg: round(1000 / avg),
      frameAvgMs: round(avg),
      frameMedianMs: round(median),
      frameP95Ms: round(percentile(d, 0.95)),
      frameP99Ms: round(percentile(d, 0.99)),
      frameMaxMs: round(d[n - 1]),
      fps1pctLow: round(1000 / (worstSum / worstCount)),
      hitches,
      framesOver33ms: over33,
      framesOver50ms: over50,
      stallsOver250ms: stalls,
      hiddenEvents,
      valid: hiddenEvents === 0 && stalls === 0,
      cpuAvgMs: round(cpuSum / n),
      cpuMaxMs: round(cpuMax),
      gpuAvgMs: gpuCount ? round(gpuSum / gpuCount) : null,
      gpuMaxMs: gpuCount ? round(gpuMax) : null,
      gpuSamples: gpuCount,
      drawCallsAvg: round(callsSum / n),
      trianglesAvg: Math.round(trisSum / n),
      firstFrameMs: round(firstFrameMs),
      heapStartMB: round(heapStart / 1048576),
      heapMaxMB: round(heapMax / 1048576),
      userAgent: navigator.userAgent,
    };
    overlay.textContent = `${name}: DONE\n` + JSON.stringify(result, null, 1);
    window.__benchResult = result;
  }

  return {
    get done() {
      return done;
    },
    // Call once when the scene is fully built, right before the first rendered frame.
    ready(extra, glContext) {
      info = extra || {};
      if (glContext) {
        gl = glContext;
        timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      }
    },
    // Returns route time in seconds for this frame.
    begin(now) {
      framesSeen++;
      if (framesSeen === 2) {
        // The first frame has been submitted and the browser called us back: it is on screen.
        firstFrameMs = now;
        startAt = now;
        last = now;
        heapStart = performance.memory ? performance.memory.usedJSHeapSize : 0;
      }
      if (timerExt && !done && pending.length < 8) {
        activeQuery = gl.createQuery();
        gl.beginQuery(timerExt.TIME_ELAPSED_EXT, activeQuery);
      }
      frameT0 = performance.now();
      const elapsed = startAt ? (now - startAt) / 1000 : 0;
      if (startAt && !done && elapsed >= WARMUP) {
        if (n < max && last) dts[n] = now - last;
      }
      last = now;
      if (!done && elapsed >= WARMUP + DURATION && n > 10) finish();
      return elapsed % LOOP_SECONDS;
    },
    end(calls, tris) {
      if (activeQuery) {
        gl.endQuery(timerExt.TIME_ELAPSED_EXT);
        pending.push(activeQuery);
        activeQuery = null;
        pollQueries();
      }
      if (done || !startAt) return;
      const now = performance.now();
      const elapsed = (last - startAt) / 1000;
      recording = elapsed >= WARMUP;
      if (elapsed >= WARMUP && n < max) {
        cpus[n] = now - frameT0;
        callsSum += calls;
        trisSum += tris;
        n++;
        if (performance.memory && (n & 31) === 0) {
          const hp = performance.memory.usedJSHeapSize;
          if (hp > heapMax) heapMax = hp;
        }
      }
      if (now - overlayAt > 500) {
        overlayAt = now;
        const recent = n > 30 ? dts.subarray(n - 30, n).reduce((s, v) => s + v, 0) / 30 : 0;
        overlay.textContent = `${name} | ${gpu}\n${elapsed.toFixed(0)}s / ${WARMUP + DURATION}s | ${recent ? (1000 / recent).toFixed(0) : '-'} fps | calls ${calls} | tris ${tris}`;
      }
    },
  };
}
