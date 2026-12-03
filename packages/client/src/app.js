// The game in the browser: loads the data, starts the terrain worker, builds the menu.
// main.js loads this module after the language is chosen.
import vagabond from '../../../data/aircraft/vagabond.json';
import trainer from '../../../data/aircraft/trainer.json';
import mule from '../../../data/aircraft/mule.json';
import swift from '../../../data/aircraft/swift.json';
import falcon from '../../../data/aircraft/falcon.json';
import dragonfly from '../../../data/aircraft/dragonfly.json';
import comet from '../../../data/aircraft/comet.json';
import nautilus from '../../../data/aircraft/nautilus.json';
import gull from '../../../data/aircraft/gull.json';
import barge from '../../../data/aircraft/barge.json';
import surfaces from '../../../data/surfaces.json';
import world from '../../../data/worlds/archipelago.json';
import missions from '../../../data/missions/cargo.json';
import shop from '../../../data/shop.json';
import economy from '../../../data/economy.json';
import residents from '../../../data/residents.json';
import audio from '../../../data/audio.json';
import sealife from '../../../data/sealife.json';
import secrets from '../../../data/secrets.json';
import trials from '../../../data/trials.json';
import cultures from '../../../data/cultures.json';
import arcade from '../../../data/presets/arcade.json';
import easy from '../../../data/presets/easy.json';
import realistic from '../../../data/presets/realistic.json';
import hardcore from '../../../data/presets/hardcore.json';
import { Game } from './game.js';
import { createOverlays } from './ui/overlays.js';
import { createMenu } from './ui/menu.js';
import { LIGHTS, DEFAULT_LIGHT } from './render/common.js';
import { createDevPanel } from './ui/dev-panel.js';
import { t, translateData } from './i18n.js';

const t0 = performance.now();
// While the game is in development every craft and gun is owned from the start and there are coins
// for the upgrades. `?nodev` in the address switches this off (the automatic tests use it).
const dev = new URLSearchParams(location.search).has('nodev') ? null : { unlockAll: true, coins: 20000 };
const data = {
  dev,
  aircraftList: [vagabond, trainer, mule, swift, dragonfly, gull, barge, nautilus, falcon, comet],
  surfaces,
  world,
  missions,
  shop,
  economy,
  residents,
  audio,
  sealife,
  secrets,
  trials,
  cultures,
  presets: [arcade, easy, realistic, hardcore],
};
// the texts of the data in the language of the player, before anything is built from them
translateData(data);
const ui = createOverlays(document.getElementById('ui'));
const game = new Game({ canvas: document.getElementById('view'), hudCanvas: document.getElementById('hud'), data, ui });
window.__fv = { game, timings: {} };
// `?noglow` in the address switches the glow of bright things off (for measuring what it costs)
if (new URLSearchParams(location.search).has('noglow')) game.glow.enabled = false;
// `?agents=1` lets outside AI agents in as guests (through the bridge on this computer); a full
// address of the bridge may be given instead of 1
{
  const agents = new URLSearchParams(location.search).get('agents');
  if (agents) game.letAgentsIn(/^https?:/.test(agents) ? agents : undefined);
}

// The hints of the first flight: for somebody who has not been through them yet. The automatic
// tools (`?autostart`) fly without them.
const COACH_KEY = 'fv.coach';
const coachSeen = () => {
  try {
    return localStorage.getItem(COACH_KEY) === 'done';
  } catch {
    return true;
  }
};
game.on('coach', () => {
  try {
    localStorage.setItem(COACH_KEY, 'done');
  } catch {
    // a browser without storage simply shows the hints again next time
  }
});
ui.onStart = () => {
  ui.hideStart();
  game.start();
  if (!new URLSearchParams(location.search).has('autostart') && !coachSeen()) game.startCoach();
  window.__fv.timings.startClickMs = performance.now() - t0;
};
ui.onRestart = () => game.reset('runway', undefined, { dropCargo: true });
ui.onLoad = () => {
  const problem = game.loadGame();
  ui.toast(problem ? t('Не загружено: {0}', problem) : t('Сохранение загружено.'), problem ? 'warn' : 'good');
};
ui.onContinue = () => {
  ui.onStart();
  ui.onLoad();
};
// The game menu: map, missions, hangar, weapons. While it is open the game stands still.
let pausedBefore = false;
// an action may restart the flight (a new craft), which lifts the pause: put it back while the menu is open
const held =
  (action) =>
  (...args) => {
    const problem = action(...args);
    game.paused = true;
    return problem;
  };
// the name of the place of a market: its airfield
const placeOf = (airfieldId, market) => market?.place || game.world.airfields.find((a) => a.id === airfieldId)?.name || airfieldId;
const marketPlace = (id) => {
  const market = game.economy.marketById.get(id);
  return market ? placeOf(market.airfield, market) : '';
};
const goodName = (id) => game.economy.goodById.get(id)?.name || '';
// the resident traders for the map and the market screen
const traderList = () =>
  game.residents
    .view()
    .filter((v) => v.active)
    .map((v) => ({
      name: v.name,
      kind: v.kind,
      north: v.north,
      east: v.east,
      travelling: v.phase === 'travel',
      at: marketPlace(v.at),
      from: marketPlace(v.from),
      to: marketPlace(v.to),
      good: goodName(v.good),
      kg: Math.round(v.kg),
      profit: Math.round(v.profit),
    }));
const traderDeals = () =>
  game.residents.news
    .map((n) => ({ name: n.name, place: marketPlace(n.market), good: goodName(n.good), kg: n.kg, coins: n.coins, ago: game.residents.t - n.t }))
    .reverse();
const marketNow = () => {
  const m = game.marketHere();
  if (!m) return null;
  // the name the player has with the people of this market, and the price edge it gives him here
  const people = game.reputation.list().find((p) => p.market === m.id) || null;
  return { id: m.id, name: m.name, quote: game.economy.quote(m.id), edge: game.economy.edge(m.id), people };
};
ui.menu = createMenu(
  document.getElementById('ui'),
  () => {
    const s = game.sim.getState();
    return {
      coins: game.missions.coins,
      list: game.missions.list(),
      missions: game.missions.missions,
      islands: game.map.islands,
      towns: game.map.towns,
      diveSites: world.diveSites || [],
      me: { north: s.position.north, east: s.position.east, heading: s.heading },
      craft: game.hangar.list(),
      locked: game.hangarLocked(),
      weapons: game.hangar.weaponList(),
      // the economy
      market: marketNow(),
      hold: { list: game.economy.holdList(), mass: game.economy.holdMass(), capacity: game.holdCapacity(), capacityAll: game.kit.capacity },
      prices: { markets: game.economy.markets.map((m) => ({ id: m.id, place: placeOf(m.airfield, m) })), rows: game.economy.priceTable() },
      routes: game.economy.routes(3),
      traders: traderList(),
      deals: traderDeals(),
      ledger: game.economy.ledger,
      fishing: { caught: game.sealife.caught, kinds: Object.keys(game.sealife.records).length, of: sealife.fish.filter((f) => !f.junk).length },
      finds: {
        list: game.discoveries.list(),
        sets: game.discoveries.setList(),
        ladder: game.discoveries.ladderList(),
        count: game.discoveries.count,
        earned: game.discoveries.earned,
      },
      peoples: game.reputation.list(),
      worlds: game.trials.list().map((w) => ({ ...w, ...game.trialInfo(w.id) })),
      ports: game.economy.markets.filter((m) => m.port).map((m) => ({ name: m.name, north: m.port.north, east: m.port.east })),
      quarries: game.economy
        .quarryList()
        .map((q) => ({ ...q, place: placeOf(game.economy.marketById.get(q.market).airfield), ...game.quarryInfo(q.id) })),
    };
  },
  {
    selectMission: held((id) => (game.selectMission(id) ? '' : t('это задание сейчас недоступно'))),
    buyAircraft: held((id) => game.buyAircraft(id)),
    chooseAircraft: held((id) => game.chooseAircraft(id)),
    buyUpgrade: held((id) => game.buyUpgrade(id)),
    buyWeapon: held((id) => game.buyWeapon(id)),
    mountWeapon: held((id) => game.mountWeapon(id)),
    buyGoods: held((good, kg) => game.buyGoods(good, kg)),
    sellGoods: held((good, kg) => game.sellGoods(good, kg)),
    loadOre: held((id) => game.loadOre(id)),
    buyQuarry: held((id) => game.economy.buyQuarry(id)),
    buyLayer: held((id) => game.buyLayer(id)),
    driveTruck: (id) => game.driveTruck(id),
    enterTrial: (id) => game.enterTrial(id),
    hireDriver: held((id) => game.hireDriver(id)),
    dismissDriver: held((id) => game.dismissDriver(id)),
    // what an action did to the player's name on an island (the toasts are hidden behind the menu)
    takeNews: () => {
      const news = game.reputeNote;
      game.reputeNote = '';
      return news;
    },
    onOpen: () => {
      pausedBefore = game.paused;
      game.paused = true;
      game.reputeNote = '';
    },
    onClose: () => {
      game.paused = pausedBefore;
    },
  },
);
// A saved game can be continued once every island is there (it may stand on any of them).
const worldBuilt = () => {
  game.worldReady = true;
  window.__fv.worldReady = true;
  const latest = game.latestSave();
  if (latest && !game.started) ui.offerContinue(game.describeSave(latest.save));
};
ui.onAircraft = (id) => game.setAircraft(id);

// The islands are generated in a worker so the page stays responsive. The home island comes first:
// as soon as it is there the game is ready, the rest of the archipelago appears as it is built.
const worker = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' });
let started = false;
let built = false;
let allSent = false;
const waiting = []; // islands that arrived before the scene was built
const lights = []; // ... and their baked light
window.__fv.timings.islands = {};
worker.onmessage = (event) => {
  if (event.data.done) {
    window.__fv.timings.worldMs = performance.now() - t0;
    allSent = true;
    if (built) worldBuilt();
    worker.terminate();
    return;
  }
  if (event.data.light) {
    // the shadows of an island: applied at once, or kept until the scene is built
    window.__fv.timings.light = window.__fv.timings.light || {};
    window.__fv.timings.light[event.data.light.id] = Math.round(event.data.light.ms);
    if (built) game.setIslandLight(event.data.light.id, event.data.light.data);
    else lights.push(event.data.light);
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
  ui.setStatus(t('Собираю сцену…'));
  // Let the status text paint before the (short) blocking scene build. A tab opened in the background
  // gets no animation frames, so a timer does the same job there; whichever comes first builds.
  const build = () => {
    if (built) return;
    const b0 = performance.now();
    game.build(island, terrain);
    window.__fv.timings.buildMs = performance.now() - b0;
    window.__fv.timings.readyMs = performance.now() - t0;
    const usable = () => data.aircraftList.filter((a) => game.hangar.usable(a.id));
    ui.setAircraftChoice(usable(), game.aircraftId);
    game.on('aircraft', () => !game.started && ui.setAircraftChoice(usable(), game.aircraftId));
    game.preview();
    const devPanel = createDevPanel(game, document.getElementById('ui'));
    ui.toggleDevPanel = () => devPanel.toggle();
    window.__fv.devPanel = devPanel;
    built = true;
    for (const item of waiting) game.addIsland(item.island, item.terrain);
    waiting.length = 0;
    for (const light of lights) game.setIslandLight(light.id, light.data);
    lights.length = 0;
    if (allSent) worldBuilt();
    ui.ready();
    if (new URLSearchParams(location.search).has('autostart')) ui.onStart();
  };
  requestAnimationFrame(build);
  setTimeout(build, 250);
};
worker.onerror = (event) => ui.setStatus(t('Ошибка генерации островов: {0}', event.message));
// the worker bakes the shadows for the sun of the chosen time of day
const light = LIGHTS[world.light] || LIGHTS[DEFAULT_LIGHT];
worker.postMessage({ islands: world.islands, sun: { elevationDeg: light.elevationDeg, azimuthDeg: light.azimuthDeg } });
