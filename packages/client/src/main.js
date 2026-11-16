// Entry point of the browser client.
import vagabond from '../../../data/aircraft/vagabond.json';
import trainer from '../../../data/aircraft/trainer.json';
import surfaces from '../../../data/surfaces.json';
import world from '../../../data/worlds/archipelago.json';
import arcade from '../../../data/presets/arcade.json';
import easy from '../../../data/presets/easy.json';
import realistic from '../../../data/presets/realistic.json';
import hardcore from '../../../data/presets/hardcore.json';
import { Game } from './game.js';
import { createOverlays } from './ui/overlays.js';
import { createDevPanel } from './ui/dev-panel.js';

const t0 = performance.now();
const ui = createOverlays(document.getElementById('ui'));
const data = { aircraftList: [vagabond, trainer], surfaces, world, presets: [arcade, easy, realistic, hardcore] };
const game = new Game({ canvas: document.getElementById('view'), hudCanvas: document.getElementById('hud'), data, ui });
window.__fv = { game, timings: {} };

ui.onStart = () => {
  ui.hideStart();
  game.start();
  window.__fv.timings.startClickMs = performance.now() - t0;
};
ui.onRestart = () => game.reset('runway');
ui.onAircraft = (id) => game.setAircraft(id);

// The islands are generated in a worker so the page stays responsive. The home island comes first:
// as soon as it is there the game is ready, the rest of the archipelago appears as it is built.
const worker = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' });
let started = false;
let built = false;
let allSent = false;
const waiting = []; // islands that arrived before the scene was built
window.__fv.timings.islands = {};
worker.onmessage = (event) => {
  if (event.data.done) {
    window.__fv.timings.worldMs = performance.now() - t0;
    allSent = true;
    window.__fv.worldReady = built;
    worker.terminate();
    return;
  }
  const { island, terrain } = event.data;
  window.__fv.timings.islands[island.id] = Math.round(terrain.generationMs);
  if (built) {
    game.addIsland(island, terrain);
    return;
  }
  if (started) {
    waiting.push(event.data);
    return;
  }
  started = true;
  window.__fv.timings.terrainMs = terrain.generationMs;
  ui.setStatus('Собираю сцену…');
  // Let the status text paint before the (short) blocking scene build. A tab opened in the background
  // gets no animation frames, so a timer does the same job there; whichever comes first builds.
  const build = () => {
    if (built) return;
    const b0 = performance.now();
    game.build(island, terrain);
    window.__fv.timings.buildMs = performance.now() - b0;
    window.__fv.timings.readyMs = performance.now() - t0;
    ui.setAircraftChoice(data.aircraftList, game.aircraftId);
    game.preview();
    const devPanel = createDevPanel(game, document.getElementById('ui'));
    ui.toggleDevPanel = () => devPanel.toggle();
    window.__fv.devPanel = devPanel;
    built = true;
    for (const item of waiting) game.addIsland(item.island, item.terrain);
    waiting.length = 0;
    if (allSent) window.__fv.worldReady = true;
    ui.ready();
    if (new URLSearchParams(location.search).has('autostart')) ui.onStart();
  };
  requestAnimationFrame(build);
  setTimeout(build, 250);
};
worker.onerror = (event) => ui.setStatus('Ошибка генерации островов: ' + event.message);
worker.postMessage({ islands: world.islands });
