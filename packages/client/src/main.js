// Entry point of the browser client.
import aircraft from '../../../data/aircraft/trainer.json';
import surfaces from '../../../data/surfaces.json';
import airfield from '../../../data/airfields/home.json';
import realistic from '../../../data/presets/realistic.json';
import { Game } from './game.js';
import { createOverlays } from './ui/overlays.js';

const t0 = performance.now();
const ui = createOverlays(document.getElementById('ui'));
const data = { aircraft, surfaces, airfield, presets: { realistic } };
const game = new Game({ canvas: document.getElementById('view'), hudCanvas: document.getElementById('hud'), data, ui });
window.__fv = { game, timings: {} };

ui.onStart = () => {
  ui.hideStart();
  game.start();
  window.__fv.timings.startClickMs = performance.now() - t0;
};
ui.onRestart = () => game.reset('runway');

// The island is generated in a worker so the page stays responsive while it is built.
const worker = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' });
worker.onmessage = (event) => {
  const terrain = event.data;
  window.__fv.timings.terrainMs = terrain.generationMs;
  ui.setStatus('Собираю сцену…');
  // let the status text paint before the (short) blocking scene build
  requestAnimationFrame(() => {
    const b0 = performance.now();
    game.build(terrain);
    window.__fv.timings.buildMs = performance.now() - b0;
    window.__fv.timings.readyMs = performance.now() - t0;
    ui.ready();
    worker.terminate();
    if (new URLSearchParams(location.search).has('autostart')) ui.onStart();
  });
};
worker.onerror = (event) => ui.setStatus('Ошибка генерации острова: ' + event.message);
worker.postMessage({ seed: 2026, airfield });
