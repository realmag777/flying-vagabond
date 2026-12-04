// Browser test: loads the client, checks the console is clean, performs a take-off with real
// keyboard events and measures frame times. Exits with code 1 on failure.
//
//   node tools/browser/flight-test.mjs [--url=http://127.0.0.1:8157/?autostart] [--headed] [--seconds=20]
//
// Needs the dev server (node tools/dev-server.mjs) or any static server with the built client.
// Set FV_CHROME to a Chrome / Chromium binary; without it Microsoft Edge is used.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : process.argv.includes(`--${name}`) ? true : def;
};
const url = arg('url', 'http://127.0.0.1:8157/?autostart&nodev&lang=ru');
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
// the whole archipelago is generated in about ten seconds; a machine busy with other programs may need minutes
const WORLD_WAIT = 360000;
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
  // a busy machine builds and serves the page slowly: give it time
  await page.goto(url, { timeout: 120000 });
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
  const aircraft = await page.evaluate(() => ({ id: window.__fv.game.aircraftId, rotate: window.__fv.game.sim.ac.json.speeds.rotate }));
  report.aircraft = aircraft.id;
  const rolling = await waitFor((s) => s.ias > aircraft.rotate, 60000, 'rotation speed');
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
  report.audio = await page.evaluate(() => window.__fv.game.audio.ctx?.state ?? 'none');
  if (report.audio !== 'running') problems.push('audio context is not running: ' + report.audio);

  // ----- developer panel and realism lever -----
  await page.keyboard.press('F2');
  await page.waitForTimeout(200); // keys are handled on the next frame
  report.devPanel = await page.evaluate(() => window.__fv.devPanel.visible);
  if (!report.devPanel) problems.push('F2 did not open the developer panel');
  const lever = await page.evaluate(() => {
    const g = window.__fv.game;
    const out = {};
    for (const r of [0, 35, 75, 100]) {
      g.setRealism(r);
      out[r] = { leveller: g.assists.settings.wingLeveler, prop: g.sim.config.propEffects, tolerance: g.sim.config.damageTolerance };
    }
    g.setRealism(35);
    return out;
  });
  report.realismLever = lever;
  if (!(
    lever[0].leveller === 1 &&
    lever[100].leveller === 0 &&
    lever[0].prop === 0 &&
    lever[100].prop === 1 &&
    lever[0].tolerance > lever[100].tolerance
  )) {
    problems.push('the realism lever does not change the assists as expected');
  }
  // live edit of an aircraft parameter through the panel's own input field
  await page.click('#fv-tab-aircraft');
  const editOk = await page.evaluate(() => {
    const g = window.__fv.game;
    const before = g.sim.ac.mass;
    const label = [...document.querySelectorAll('.fv-tree .fv-row')].find((r) => r.querySelector('.fv-label')?.textContent === 'total');
    const input = label.querySelector('input');
    input.value = String(before + 100);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const changed = g.sim.ac.mass === before + 100;
    input.value = String(before);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return changed && g.sim.ac.mass === before;
  });
  if (!editOk) problems.push('editing an aircraft parameter in the panel had no effect');
  report.liveEdit = editOk;
  await page.keyboard.press('F2');

  // ----- flight recorder: a replay must end in exactly the same state -----
  const replay = await page.evaluate(async () => {
    const g = window.__fv.game;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    g.reset('cruise');
    g.setRealism(35);
    g.settings.sim.turbulence = 0.6; // gusts make any hidden non-determinism show up
    g.applySettings(g.settings);
    await wait(1500); // start recording in the middle of a flight, not at a clean reset
    g.startRecording();
    await wait(4000);
    g.stopRecording();
    const recorded = JSON.stringify(g.sim.serialize());
    const steps = g.recorder.count;
    g.playRecording();
    while (g.recorder.mode === 'playing') await wait(100);
    const replayed = JSON.stringify(g.sim.serialize());
    g.paused = false;
    g.setRealism(35);
    return { steps, identical: recorded === replayed };
  });
  report.replay = replay;
  if (!replay.identical) problems.push('the replay did not reproduce the recorded flight exactly');
  // ----- the archipelago: every airfield, including the ones in the air -----
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: WORLD_WAIT });
  report.worldMs = await page.evaluate(() => Math.round(window.__fv.timings.worldMs));
  const fields = await page.evaluate(() => window.__fv.game.world.airfields.map((a) => ({ id: a.id, floating: a.floating, elevation: a.elevation })));
  report.airfields = [];
  for (const field of fields) {
    await page.evaluate((id) => window.__fv.game.reset('runway', id), field.id);
    await page.waitForTimeout(700);
    const st = await page.evaluate(() => {
      const s = window.__fv.game.sim.getState();
      return { crashed: s.crashed, reason: s.crashReason, wheels: s.wheelsOnGround, altitude: s.position.altitude };
    });
    report.airfields.push({ ...field, wheels: st.wheels, altitude: Math.round(st.altitude) });
    if (st.crashed || st.wheels < 3) problems.push(`airfield ${field.id}: ${st.crashed ? st.reason : 'not standing on its wheels'}`);
  }
  if (fields.filter((f) => f.floating).length < 2) problems.push('expected at least two airfields on floating islands');

  // ----- afloat: rest on the sea, then take off from the water with the keyboard -----
  await page.evaluate(() => window.__fv.game.reset('water'));
  await page.waitForTimeout(3000);
  const afloat = await page.evaluate(() => {
    const s = window.__fv.game.sim.getState();
    return { crashed: s.crashed, reason: s.crashReason, onWater: s.onWater, floats: s.floatsInWater };
  });
  report.afloat = afloat;
  if (afloat.crashed || !afloat.onWater) problems.push('the amphibian does not float: ' + JSON.stringify(afloat));
  await page.keyboard.press('KeyB');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2300);
  await page.keyboard.up('KeyW');
  liftedOff = false;
  await flyFor(24000);
  const offWater = await page.evaluate(() => {
    const s = window.__fv.game.sim.getState();
    return { agl: s.agl, floats: s.floatsInWater, crashed: s.crashed, reason: s.crashReason };
  });
  report.waterTakeoff = offWater;
  if (offWater.crashed || offWater.floats > 0 || offWater.agl < 20) problems.push('no take-off from the water: ' + JSON.stringify(offWater));

  // ----- a beginner's water landing with the keyboard: throttle to idle, nose pushed down, keys released -----
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyS');
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(2500);
  await page.keyboard.up('ArrowUp');
  const landing = { worstSink: 0, touchSink: null, touchKias: null };
  const landingStart = Date.now();
  // from 150 m a released aircraft glides for more than a minute before it touches, then slides to a stop:
  // the limit is generous, the times are written into the report
  while (Date.now() - landingStart < 180000) {
    const s = await page.evaluate(() => {
      const st = window.__fv.game.sim.getState();
      return { vs: st.verticalSpeed, ias: st.ias, floats: st.floatsInWater, gs: st.groundSpeed, crashed: st.crashed, reason: st.crashReason };
    });
    landing.crashed = s.crashed;
    landing.reason = s.reason;
    landing.floats = s.floats;
    if (s.crashed) break;
    if (s.floats === 0) {
      landing.worstSink = Math.max(landing.worstSink, -s.vs);
      landing.lastSink = -s.vs;
      landing.lastKias = s.ias / 0.5144;
    } else if (landing.touchSink === null) {
      landing.touchSink = landing.lastSink;
      landing.touchKias = landing.lastKias;
      landing.touchSeconds = Math.round((Date.now() - landingStart) / 1000);
    }
    if (s.floats >= 6 && s.gs < 2) {
      landing.stopSeconds = Math.round((Date.now() - landingStart) / 1000);
      break;
    }
    await page.waitForTimeout(50);
  }
  report.beginnerWaterLanding = landing;
  if (landing.crashed || !(landing.floats >= 6)) problems.push('the beginner water landing failed: ' + JSON.stringify(landing));

  mkdirSync('tools/browser/out', { recursive: true });
  await page.screenshot({ path: 'tools/browser/out/flight-test.png' });

  // ----- a cargo mission with saving: load, save (K), crash, load (L), deliver, continue after a reload -----
  const mission = () =>
    page.evaluate(() => {
      const g = window.__fv.game;
      const s = g.sim.getState();
      return {
        id: g.missions.tracked,
        phase: g.missions.phase,
        coins: g.missions.coins,
        payload: g.sim.payload,
        crashed: s.crashed,
        north: s.position.north,
        east: s.position.east,
        saves: ['quick', 'auto'].filter((slot) => localStorage.getItem('fv.save.' + slot)),
        crashScreen: !document.querySelector('.fv-crash').classList.contains('fv-hidden'),
      };
    });
  const waitPhase = async (phase, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if ((await mission()).phase === phase) return true;
      await page.waitForTimeout(200);
    }
    return false;
  };
  const toCircle = () =>
    page.evaluate(() => {
      const g = window.__fv.game;
      g.placeAt(g.missions.target());
    });
  await page.evaluate(() => {
    localStorage.removeItem('fv.save.quick');
    localStorage.removeItem('fv.save.auto');
    const g = window.__fv.game;
    g.missions.reset();
    g.sim.payload = 0;
  });
  const cargo = {};
  // the very first thing a player does: taxi from the start into the circle and stop there (keyboard only)
  await page.evaluate(() => window.__fv.game.reset('runway', 'home'));
  await page.keyboard.press('KeyB');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(350);
  await page.keyboard.up('KeyW');
  const taxi = { started: false, minDistance: Infinity };
  const taxiStart = Date.now();
  let braking = false;
  while (Date.now() - taxiStart < 45000) {
    const v = await page.evaluate(() => {
      const g = window.__fv.game;
      const s = g.sim.getState();
      const p = g.missions.target();
      return { d: Math.hypot(s.position.north - p.north, s.position.east - p.east), gs: s.groundSpeed, phase: g.missions.phase, crashed: s.crashed };
    });
    taxi.minDistance = Math.min(taxi.minDistance, v.d);
    taxi.distance = v.d;
    taxi.speed = v.gs;
    if (v.phase === 'loading' || v.phase === 'carrying') {
      taxi.started = true;
      break;
    }
    if (v.crashed) break;
    if (!braking && v.d < 14) {
      braking = true;
      await page.keyboard.down('KeyS');
      await page.keyboard.down('Space');
    }
    await page.waitForTimeout(60);
  }
  await page.keyboard.up('KeyS');
  await page.keyboard.up('Space');
  report.taxiIntoCircle = taxi;
  if (!taxi.started) problems.push('taxiing into the first circle with the keyboard did not start the loading: ' + JSON.stringify(taxi));
  await toCircle();
  cargo.loaded = await waitPhase('carrying', 20000);
  cargo.afterLoading = await mission();
  await page.keyboard.press('KeyK');
  await page.waitForTimeout(300);
  cargo.afterSave = await mission();
  // drop it onto the ground from a few metres (a dive would be caught by the landing assist)
  await page.evaluate(() => {
    const g = window.__fv.game;
    const s = g.sim.getState();
    g.sim.setState({
      north: s.position.north,
      east: s.position.east + 200,
      altitude: s.position.altitude + 5,
      heading: 1.57,
      pitch: -0.1,
      roll: 0,
      u: 35,
      v: 0,
      w: 28,
      rpm: 2000,
    });
  });
  await page.waitForFunction(() => window.__fv.game.sim.getState().crashed, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  cargo.afterCrash = await mission();
  await page.keyboard.press('KeyL');
  // the key is handled on the next frame: wait for the result, not for a fixed time (a slow frame used to fail this)
  await page.waitForFunction(() => !window.__fv.game.sim.getState().crashed, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);
  cargo.afterLoad = await mission();
  await toCircle();
  cargo.delivered = await waitPhase('toPickup', 20000);
  cargo.afterDelivery = await mission();
  report.cargoMission = cargo;
  const a = cargo.afterLoading;
  if (!cargo.loaded || a.payload !== 60 || !a.saves.includes('auto')) problems.push('loading the cargo failed: ' + JSON.stringify(a));
  if (!cargo.afterSave.saves.includes('quick')) problems.push('K did not save the game');
  const c = cargo.afterCrash;
  if (!c.crashed || c.payload !== 0 || c.phase !== 'toPickup' || !c.crashScreen)
    problems.push('the crash did not lose the cargo: ' + JSON.stringify(c));
  const l = cargo.afterLoad;
  if (l.crashed || l.payload !== 60 || l.phase !== 'carrying' || l.crashScreen || Math.hypot(l.north - a.north, l.east - a.east) > 5)
    problems.push('L did not bring the saved game back: ' + JSON.stringify(l));
  const d = cargo.afterDelivery;
  if (!cargo.delivered || d.coins !== 100 || d.payload !== 0 || d.id === a.id) problems.push('the delivery failed: ' + JSON.stringify(d));

  // after a reload the start screen offers to continue
  await page.goto(url.replace('?autostart&nodev', '?nodev'), { timeout: 120000 });
  await page.waitForFunction(() => window.__fv && window.__fv.worldReady, null, { timeout: WORLD_WAIT });
  const offer = page.locator('.fv-start .fv-button-second');
  await offer.waitFor({ state: 'visible', timeout: 10000 });
  await offer.click();
  await page.waitForFunction(() => window.__fv.game.started, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  report.continued = await mission();
  if (report.continued.coins !== 100 || report.continued.crashed)
    problems.push('"continue" did not restore the game: ' + JSON.stringify(report.continued));
  await page.evaluate(() => {
    localStorage.removeItem('fv.save.quick');
    localStorage.removeItem('fv.save.auto');
  });

  // ----- the helicopter with the keyboard: up, hang, forward, stop, down -----
  await page.evaluate(() => window.__fv.game.setAircraft('dragonfly', { grant: true }));
  await page.waitForTimeout(600);
  const heliState = () =>
    page.evaluate(() => {
      const s = window.__fv.game.sim.getState();
      return { agl: s.agl, vs: s.verticalSpeed, gs: s.groundSpeed, wheels: s.wheelsOnGround, crashed: s.crashed, reason: s.crashReason };
    });
  const heli = {};
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4500);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyX');
  await page.waitForTimeout(7000);
  heli.hover = await heliState();
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(8000);
  await page.keyboard.up('ArrowUp');
  heli.forward = await heliState();
  await page.waitForTimeout(14000);
  heli.stopped = await heliState();
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyS');
  const heliStart = Date.now();
  while (Date.now() - heliStart < 60000) {
    heli.landed = await heliState();
    if (heli.landed.crashed || heli.landed.wheels === 4) break;
    await page.waitForTimeout(200);
  }
  report.helicopter = heli;
  if (heli.hover.crashed || heli.hover.agl < 5 || Math.abs(heli.hover.vs) > 0.8)
    problems.push('the helicopter does not hover: ' + JSON.stringify(heli.hover));
  if (heli.forward.gs < 12) problems.push('the helicopter does not fly forward: ' + JSON.stringify(heli.forward));
  if (heli.stopped.gs > 4) problems.push('the helicopter does not stop with the stick released: ' + JSON.stringify(heli.stopped));
  if (heli.landed.crashed || heli.landed.wheels !== 4) problems.push('the helicopter did not land: ' + JSON.stringify(heli.landed));

  // A page opened in a background tab gets no animation frames for a while: the islands arrive
  // before the scene is built. All of them must still end up in the world.
  const late = await context.newPage();
  const lateErrors = [];
  late.on('pageerror', (e) => lateErrors.push(e.message));
  await late.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const opened = performance.now();
    // no frames during the first six seconds, as in a tab that is not on screen yet
    window.requestAnimationFrame = (fn) => {
      const left = 6000 - (performance.now() - opened);
      return left > 0 ? setTimeout(() => raf(fn), left) : raf(fn);
    };
  });
  await late.goto(url.replace('?autostart&nodev', '?nodev'));
  await late.waitForFunction(() => window.__fv && window.__fv.worldReady, null, { timeout: WORLD_WAIT });
  report.lateStart = {
    islands: await late.evaluate(() => window.__fv.game.islands.length),
    expected: await late.evaluate(() => window.__fv.game.data.world.islands.length),
    errors: lateErrors,
  };
  if (report.lateStart.islands !== report.lateStart.expected || lateErrors.length)
    problems.push('late scene build lost islands: ' + JSON.stringify(report.lateStart));
  await late.close();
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
