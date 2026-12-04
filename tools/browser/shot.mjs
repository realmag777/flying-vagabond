// Opens the running client in a headless browser, optionally runs a small script, and saves
// screenshots. Developer tool for checking the picture.
//   node tools/browser/shot.mjs [--url=http://127.0.0.1:8157/?autostart] [--out=tools/browser/out] [--scenario=name]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};
// (the scenarios read and click Russian texts, so they open the game as it is written: lang=ru)
const url = arg('url', 'http://127.0.0.1:8157/?autostart&nodev&lang=ru');
const out = arg('out', 'tools/browser/out');
const scenario = arg('scenario', 'views');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.FV_CHROME || undefined,
  channel: process.env.FV_CHROME ? undefined : 'msedge',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(url, { timeout: 120000 });
await page.waitForFunction(() => window.__fv?.game?.started, null, { timeout: 60000 });
await page.waitForTimeout(1500);
const shot = async (name) => page.screenshot({ path: join(out, name + '.png') });

if (scenario === 'views') {
  for (const [i, name] of ['cockpit', 'chase', 'orbit', 'tower'].entries()) {
    await page.keyboard.press('Digit' + (i + 1));
    await page.waitForTimeout(700);
    await shot('ground-' + name);
  }
  // in the air: cruise above the island
  await page.evaluate(() => window.__fv.game.reset('cruise'));
  for (const [i, name] of ['cockpit', 'chase', 'orbit'].entries()) {
    await page.keyboard.press('Digit' + (i + 1));
    await page.waitForTimeout(900);
    await shot('cruise-' + name);
  }
  await page.evaluate(() => window.__fv.game.reset('final'));
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(1200);
  await shot('final-cockpit');
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(900);
  await shot('final-chase');
}
if (scenario === 'panel') {
  await page.keyboard.press('F2');
  for (const tab of ['realism', 'aircraft', 'missions', 'economy', 'flight', 'telemetry', 'controls', 'weather']) {
    await page.click('#fv-tab-' + tab);
    await page.waitForTimeout(tab === 'telemetry' ? 2500 : 400);
    await shot('panel-' + tab);
  }
}
if (scenario === 'world') {
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const fields = await page.evaluate(() => window.__fv.game.world.airfields.map((a) => a.id));
  for (const id of fields) {
    await page.evaluate((airfield) => window.__fv.game.reset('runway', airfield), id);
    await page.keyboard.press('Digit3');
    await page.evaluate(() => {
      const rig = window.__fv.game.rig;
      rig.orbitDistance = 60;
      rig.orbitPitch = 0.3;
      rig.orbitYaw = 2.4;
    });
    await page.waitForTimeout(900);
    await shot('island-' + id);
    // a look from high above the island
    await page.evaluate(() => {
      const g = window.__fv.game;
      g.reset('cruise');
      g.rig.orbitDistance = 30;
      g.rig.orbitPitch = 0.5;
    });
    await page.waitForTimeout(900);
    await shot('above-' + id);
  }
  await page.evaluate(() => window.__fv.game.reset('water'));
  await page.keyboard.press('Digit3');
  await page.evaluate(() => {
    const rig = window.__fv.game.rig;
    rig.orbitDistance = 16;
    rig.orbitPitch = 0.18;
    rig.orbitYaw = 2.2;
  });
  await page.waitForTimeout(1500);
  await shot('water');
}
if (scenario === 'missions') {
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const orbit = (distance, pitch, yaw) =>
    page.evaluate(
      ([d, p, y]) => {
        const rig = window.__fv.game.rig;
        rig.setMode('orbit');
        rig.orbitDistance = d;
        rig.orbitPitch = p;
        rig.orbitYaw = y;
      },
      [distance, pitch, yaw],
    );
  const toCircle = () =>
    page.evaluate(() => {
      const g = window.__fv.game;
      g.placeAt(g.missions.target());
    });
  // the start: the circle of the first mission ahead on the runway
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(800);
  await shot('mission-start');
  // standing in the circle: the truck arrives, the crates go across
  await toCircle();
  await orbit(26, 0.22, 2.3);
  await page.waitForTimeout(2600);
  await shot('mission-truck-coming');
  await page.waitForTimeout(3200);
  await shot('mission-loading');
  await page.waitForTimeout(5000);
  await shot('mission-carrying');
  // the delivery circle seen from the air
  await page.evaluate(() => window.__fv.game.reset('final', 'dunes'));
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(1500);
  await shot('mission-delivery-from-air');
  await toCircle();
  await orbit(24, 0.2, 0.9);
  await page.waitForTimeout(5200);
  await shot('mission-unloading');
  await page.waitForTimeout(4000);
  // a mission on the water: the boat
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.selectMission('fish-home');
    g.reset('water');
  });
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(1200);
  await shot('mission-water-far');
  await toCircle();
  await orbit(22, 0.2, 2.2);
  await page.waitForTimeout(1500);
  await shot('mission-boat-coming');
  await page.waitForTimeout(4200);
  await shot('mission-boat-loading');
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(300);
  await shot('mission-journal');
  await page.keyboard.press('KeyJ');
}
if (scenario === 'menu') {
  // the game menu: every tab, a mission picked on the map and taken, the windows of the game
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const result = {};
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(400);
  await shot('menu-map');
  result.pausedWhileOpen = await page.evaluate(() => window.__fv.game.paused);
  // click the first mission mark that is not the active one, then take the mission
  const marks = await page.evaluate(() => {
    const g = window.__fv.game;
    return g.missions.list().filter((m) => m.status === 'open').length;
  });
  result.openMissions = marks;
  const canvas = await page.$('.gm-map');
  const box = await canvas.boundingBox();
  // look for a clickable mark by moving over the map
  let found = null;
  for (let y = 10; y < box.height && !found; y += 12) {
    for (let x = 10; x < box.width && !found; x += 12) {
      await page.mouse.move(box.x + x, box.y + y);
      if ((await page.evaluate(() => document.querySelector('.gm-map').style.cursor)) === 'pointer') found = { x, y };
    }
  }
  result.markFound = !!found;
  if (found) {
    await page.mouse.click(box.x + found.x, box.y + found.y);
    await page.waitForTimeout(200);
    result.sideTitle = await page.evaluate(() => document.querySelector('.gm-side .gm-card-title')?.textContent);
    const button = await page.$('.gm-side .gm-btn');
    if (button) {
      await button.click();
      await page.waitForTimeout(200);
      result.note = await page.evaluate(() => document.querySelector('.gm-side .gm-note')?.textContent);
      result.tracked = await page.evaluate(() => window.__fv.game.missions.mission()?.title);
    }
    await shot('menu-map-picked');
  }
  // take a mission from the list beside the map, then look closer with the wheel
  await page.click('.gm-row:nth-child(2)');
  await page.waitForTimeout(150);
  result.rowTitle = await page.evaluate(() => document.querySelector('.gm-side .gm-card-title')?.textContent);
  await page.click('.gm-side .gm-card .gm-btn');
  await page.waitForTimeout(150);
  result.note = await page.evaluate(() => document.querySelector('.gm-side .gm-note')?.textContent);
  result.tracked = await page.evaluate(() => window.__fv.game.missions.mission()?.title);
  result.stillPaused = await page.evaluate(() => window.__fv.game.paused);
  await shot('menu-map-taken');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.52);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(200);
  await shot('menu-map-zoom');
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  await shot('menu-map-moved');
  for (const tab of ['missions', 'hangar', 'weapons']) {
    await page.evaluate((t) => window.__fv.game.ui.menu.open(t), tab);
    await page.waitForTimeout(300);
    await shot('menu-' + tab);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  result.closed = await page.evaluate(() => !window.__fv.game.ui.menu.isOpen());
  result.pausedAfter = await page.evaluate(() => window.__fv.game.paused);
  // G opens the hangar, G again closes it; J from the hangar goes to the map
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(150);
  result.gOpens = await page.evaluate(() => document.querySelector('.gm-tab-on')?.textContent);
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(150);
  result.jSwitches = await page.evaluate(() => document.querySelector('.gm-tab-on')?.textContent);
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(150);
  result.jCloses = await page.evaluate(() => !window.__fv.game.ui.menu.isOpen());
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(200);
  await shot('window-help');
  await page.keyboard.press('KeyH');
  console.log(JSON.stringify(result));
}
if (scenario === 'trade') {
  // the market: buy at home, the hold weighs, sell on Dunes, the books
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const result = {};
  const coins = () => page.evaluate(() => window.__fv.game.missions.coins);
  result.coinsStart = await coins();
  await page.keyboard.press('KeyO');
  await page.waitForTimeout(300);
  result.marketName = await page.evaluate(() => document.querySelector('.gm-market-top .gm-card-title')?.textContent);
  await shot('market-home');
  // "Макс" on the first row (fish), then "+10" on the second one
  await page.click('.gm-goods-row:nth-child(2) .gm-btn:nth-child(2)');
  await page.waitForTimeout(150);
  result.afterBuy = await page.evaluate(() => {
    const g = window.__fv.game;
    return {
      coins: g.missions.coins,
      hold: g.economy.holdMass(),
      payload: g.sim.payload,
      capacity: g.kit.capacity,
      note: document.querySelector('.gm-note')?.textContent,
    };
  });
  await shot('market-bought');
  await page.keyboard.press('Escape');
  // in the air nothing is traded
  await page.evaluate(() => window.__fv.game.reset('cruise'));
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyO');
  await page.waitForTimeout(300);
  result.inTheAir = await page.evaluate(() => document.querySelector('.gm-market-top .gm-card-title')?.textContent);
  result.holdKept = await page.evaluate(() => window.__fv.game.economy.holdMass());
  await shot('market-away');
  await page.keyboard.press('Escape');
  // on Dunes the fish is dear
  await page.evaluate(() => window.__fv.game.reset('runway', 'dunes'));
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyO');
  await page.waitForTimeout(300);
  result.marketDunes = await page.evaluate(() => document.querySelector('.gm-market-top .gm-card-title')?.textContent);
  const rows = await page.$$('.gm-goods-row');
  for (const row of rows) {
    const name = await row.$eval('span', (n) => n.textContent).catch(() => '');
    if (!name.startsWith('Рыба')) continue;
    const buttons = await row.$$('.gm-btn');
    await buttons[buttons.length - 1].click();
    break;
  }
  await page.waitForTimeout(150);
  result.afterSell = await page.evaluate(() => {
    const g = window.__fv.game;
    return {
      coins: g.missions.coins,
      hold: g.economy.holdMass(),
      payload: g.sim.payload,
      ledger: g.economy.ledger,
      note: document.querySelector('.gm-note')?.textContent,
    };
  });
  await shot('market-sold');
  await page.keyboard.press('KeyI');
  await page.waitForTimeout(300);
  await shot('business');
  // buy the first quarry
  await page.click('.gm-grid:last-child .gm-card:first-child .gm-btn');
  await page.waitForTimeout(200);
  result.quarry = await page.evaluate(() =>
    window.__fv.game.economy
      .quarryList()
      .filter((q) => q.owned)
      .map((q) => q.id),
  );
  await page.evaluate(() => document.querySelector('.gm-body').scrollTo(0, 99999));
  await page.waitForTimeout(150);
  await shot('business-quarry');
  await page.keyboard.press('Escape');
  // the saved game keeps the economy
  result.saved = await page.evaluate(() => {
    const g = window.__fv.game;
    g.economy.buy('dunes', 'spice', 20, 999);
    const before = JSON.stringify(g.economy.serialize());
    const problem = g.saveGame('quick');
    g.economy.reset();
    const load = g.loadGame();
    return { problem, load, same: JSON.stringify(g.economy.serialize()) === before, payload: g.sim.payload };
  });
  console.log(JSON.stringify(result));
}
if (scenario === 'quarry') {
  // the quarry of the home island: buy it, get into the truck, dig by hand and by the automatic driver
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const result = {};
  const id = arg('quarry', 'home-iron');
  const airfield = await page.evaluate((q) => {
    const g = window.__fv.game;
    const quarry = g.economy.quarryById.get(q);
    const market = g.economy.marketById.get(quarry.market);
    g.missions.coins = Math.max(g.missions.coins, 20000);
    return market.airfield;
  }, id);
  if (airfield !== 'home') {
    await page.evaluate((a) => window.__fv.game.reset('runway', a), airfield);
    await page.waitForTimeout(1500);
  }
  await page.keyboard.press('KeyI');
  await page.waitForTimeout(300);
  result.buy = await page.evaluate((q) => window.__fv.game.economy.buyQuarry(q), id);
  await page.evaluate(() => window.__fv.game.ui.menu.refresh());
  await page.evaluate(() => document.querySelector('.gm-body').scrollTo(0, 99999));
  await page.waitForTimeout(200);
  await shot('quarry-' + id + '-menu');
  result.enter = await page.evaluate((q) => window.__fv.game.driveTruck(q), id);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await shot('quarry-' + id + '-truck');
  // the whole quarry from further away
  await page.evaluate(() => (window.__fv.game._truckView.distance = 45));
  await page.waitForTimeout(500);
  await shot('quarry-' + id + '-overview');
  await page.evaluate(() => (window.__fv.game._truckView.distance = 15));
  // by hand: forward for a while, a turn
  const pose = () =>
    page.evaluate(() => ({ ...window.__fv.game.truck.serialize(), kg: window.__fv.game.economy.truckLoad(window.__fv.game.driving.id) }));
  const p0 = await pose();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyW');
  const p1 = await pose();
  result.byHand = { moved: Math.hypot(p1.north - p0.north, p1.east - p0.east).toFixed(1), turned: (p1.heading - p0.heading).toFixed(2) };
  // the automatic driver works for a while
  await page.evaluate(() => (window.__fv.game.truckAuto = true));
  await page.waitForTimeout(9000);
  await shot('quarry-' + id + '-digging');
  await page.evaluate(() => (window.__fv.game.timeScale = 8));
  const t0 = Date.now();
  await page.waitForFunction((q) => window.__fv.game.economy.quarryState(q).store > 350, id, { timeout: 120000 });
  await page.evaluate(() => (window.__fv.game.timeScale = 1));
  await page.waitForTimeout(600);
  await shot('quarry-' + id + '-store');
  result.afterOneLoad = await page.evaluate((q) => {
    const g = window.__fv.game;
    const x = g.economy.quarryList().find((e) => e.id === q);
    return { progress: +x.progress.toFixed(3), store: Math.round(x.store), left: Math.round(x.left) };
  }, id);
  // the whole layer
  await page.evaluate(() => (window.__fv.game.timeScale = 8));
  await page.waitForFunction(
    (q) => window.__fv.game.economy.quarryList().find((e) => e.id === q).done && window.__fv.game.economy.truckLoad(q) === 0,
    id,
    { timeout: 240000 },
  );
  await page.evaluate(() => (window.__fv.game.timeScale = 1));
  result.layerSecondsReal = Math.round((Date.now() - t0) / 1000);
  await page.waitForTimeout(600);
  await shot('quarry-' + id + '-done');
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(600);
  result.left = await page.evaluate(() => !window.__fv.game.driving);
  await page.keyboard.press('KeyO');
  await page.waitForTimeout(300);
  await shot('quarry-' + id + '-market');
  result.load = await page.evaluate((q) => {
    const g = window.__fv.game;
    const problem = g.loadOre(q);
    return {
      problem,
      hold: g.economy.holdMass(),
      payload: g.sim.payload,
      store: Math.round(g.economy.quarryState(q).store),
      coins: g.missions.coins,
    };
  }, id);
  await page.keyboard.press('Escape');
  console.log(JSON.stringify(result));
}
if (scenario === 'crew') {
  // a hired driver works the quarry of the home island while the player sits in the aircraft
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const result = {};
  const id = arg('quarry', 'home-iron');
  result.hire = await page.evaluate((q) => {
    const g = window.__fv.game;
    g.missions.coins = Math.max(g.missions.coins, 20000);
    const buy = g.economy.buyQuarry(q);
    return { buy, hire: g.hireDriver(q) };
  }, id);
  await page.keyboard.press('KeyI');
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.gm-body').scrollTo(0, 99999));
  await page.waitForTimeout(200);
  await shot('crew-menu-hired');
  await page.keyboard.press('Escape');
  // the camera of the screenshot stands behind the truck of the hired driver
  await page.evaluate((q) => {
    const g = window.__fv.game;
    const entry = g.quarrySites.get(q);
    g.rig.update = () => {
      const t = g.crew.truck(q);
      const back = 24;
      const cn = t.north - Math.cos(t.heading - 0.5) * back;
      const ce = t.east - Math.sin(t.heading - 0.5) * back;
      const y = g.world.heightAt(t.north, t.east, entry.hint);
      g.camera.position.set(ce, y + 11, -cn);
      g.camera.lookAt(t.east, y + 1.5, -t.north);
      g.camera.updateMatrixWorld(true);
    };
  }, id);
  await page.waitForTimeout(12000);
  await shot('crew-digging');
  await page.evaluate(() => (window.__fv.game.timeScale = 4));
  await page.waitForFunction((q) => window.__fv.game.crew.info(q).status === 'hauling', id, { timeout: 120000 });
  await page.evaluate(() => (window.__fv.game.timeScale = 1));
  await page.waitForTimeout(2500);
  await shot('crew-hauling');
  await page.evaluate(() => (window.__fv.game.timeScale = 4));
  await page.waitForFunction((q) => window.__fv.game.crew.info(q).loads >= 2, id, { timeout: 240000 });
  await page.evaluate(() => (window.__fv.game.timeScale = 1));
  await page.waitForTimeout(800);
  await shot('crew-after-two-loads');
  result.after = await page.evaluate((q) => {
    const g = window.__fv.game;
    return { info: g.crew.info(q), coins: g.missions.coins, store: Math.round(g.economy.quarryState(q).store), mining: g.economy.ledger.mining };
  }, id);
  // save, wreck the state, load: the driver is still hired and the truck is where it was
  result.save = await page.evaluate((q) => {
    const g = window.__fv.game;
    const before = JSON.stringify(g.crew.serialize());
    const problem = g.saveGame('quick');
    g.crew.reset();
    const loaded = g.loadGame('quick');
    return { problem, loaded, same: JSON.stringify(g.crew.serialize()) === before, hired: g.crew.info(q).hired };
  }, id);
  await page.keyboard.press('KeyI');
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.gm-body').scrollTo(0, 99999));
  await page.waitForTimeout(200);
  await shot('crew-menu-working');
  console.log(JSON.stringify(result));
}
if (scenario === 'secrets') {
  // every hidden thing seen from near by (the camera of the screenshot goes to it, the craft stays),
  // then one of them found for real: the card on the screen and the journal in the menu.
  //   --only=id,id   just these      --night=1   at night (some things are there only then)
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const only = arg('only', '');
  if (arg('night', '')) {
    await page.evaluate(() => {
      const g = window.__fv.game;
      g.dayCycle.minutes = 0;
      g.setTimeOfDay('night');
    });
    await page.waitForTimeout(6000);
  }
  const list = await page.evaluate(() => window.__fv.game.discoveries.secrets.map((s) => ({ id: s.id, kind: s.kind })));
  await page.evaluate(() => {
    const g = window.__fv.game;
    g._rigUpdate = g.rig.update.bind(g.rig);
    g.rig.update = (...args) => {
      const look = window.__look;
      if (!look) return g._rigUpdate(...args);
      const p = g.discoveries.place(g.discoveries.byId.get(look.id), g.sim.t, {});
      const y = p.altitude + (look.lift || 0);
      g.camera.position.set(p.east + Math.sin(look.yaw) * look.back, y + look.up, -(p.north + Math.cos(look.yaw) * look.back));
      g.camera.lookAt(p.east, y + look.aim, -p.north);
      g.camera.updateMatrixWorld(true);
    };
  });
  // how far and how high the camera stands for each kind
  const VIEW = {
    lighthouse: { back: 70, up: 22, aim: 14 },
    bottle: { back: 9, up: 3, aim: 1 },
    stones: { back: 34, up: 12, aim: 2 },
    snowman: { back: 22, up: 7, aim: 4 },
    crater: { back: 260, up: 150, aim: 20 },
    pyramid: { back: 46, up: 14, aim: 5 },
    hut: { back: 26, up: 8, aim: 3 },
    nest: { back: 24, up: 9, aim: 1.5 },
    hammock: { back: 24, up: 6, aim: 4 },
    pearl: { back: 16, up: 7, aim: 1 },
    chest: { back: 12, up: 4, aim: 1.5 },
    whale: { back: 55, up: 14, aim: 1 },
    ghostship: { back: 70, up: 16, aim: 10 },
    balloon: { back: 75, up: 6, aim: 18 },
    crystal: { back: 90, up: -10, aim: 0 },
    ufo: { back: 40, up: 10, aim: 1 },
    flag: { back: 22, up: 6, aim: 5 },
    sign: { back: 14, up: 3, aim: 2.5 },
    glowrings: { back: 150, up: 60, aim: 0 },
    fallenstar: { back: 34, up: 12, aim: 3 },
    ghost: { back: 30, up: 8, aim: 4 },
    whiteshark: { back: 34, up: 9, aim: 0 },
  };
  for (const s of list) {
    if (only && !only.split(',').includes(s.id)) continue;
    const v = VIEW[s.kind] || { back: 40, up: 12, aim: 3 };
    await page.evaluate((look) => (window.__look = look), { id: s.id, yaw: 2.2, ...v });
    // the whale is caught when it is up for air
    if (s.kind === 'whale') await page.waitForFunction(() => Math.abs((window.__fv.game.sim.t % 24) / 24 - 0.3) < 0.02, null, { timeout: 40000 });
    else await page.waitForTimeout(1200);
    await shot('secret-' + s.id);
  }
  await page.evaluate(() => (window.__look = null));
  if (!only) {
    // found for real: fly past the lighthouse of the home island
    const result = await page.evaluate(() => {
      const g = window.__fv.game;
      const s = g.discoveries.byId.get('lighthouse-home');
      g.flyAt(s.north - 700, s.east, 110, 0);
      return { coins: g.missions.coins, count: g.discoveries.count };
    });
    await page.waitForFunction(() => window.__fv.game.discoveries.found['lighthouse-home'] !== undefined, null, { timeout: 60000 });
    await page.waitForTimeout(700);
    await shot('secret-found-card');
    result.after = await page.evaluate(() => {
      const g = window.__fv.game;
      return { coins: g.missions.coins, count: g.discoveries.count, saved: !!g.latestSave() };
    });
    await page.keyboard.press('KeyJ');
    await page.waitForTimeout(300);
    await page.evaluate(() => [...document.querySelectorAll('.gm-tab')].find((b) => b.textContent === 'Находки')?.click());
    await page.waitForTimeout(300);
    await shot('secret-journal');
    await page.keyboard.press('Escape');
    console.log(JSON.stringify(result));
  }
}
if (scenario === 'voxel') {
  // the cube worlds: the gates beside the airfields, the menu, a walk by the keys, the bot through
  // a whole level, the result card.   --level=green-path|lava-pillars|sky-ladder
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const id = arg('level', 'green-path');
  const result = {};
  // the gate of the home airfield seen from the parked craft's side
  await page.evaluate(() => {
    const g = window.__fv.game;
    g._rigUpdate = g.rig.update.bind(g.rig);
    g.rig.update = (...args) => {
      const look = window.__look;
      if (!look) return g._rigUpdate(...args);
      const gate = g.trialGates.find((x) => x.id === look.id);
      const y = gate.group.position.y;
      g.camera.position.set(gate.east + look.east, y + look.up, -(gate.north + look.north));
      g.camera.lookAt(gate.east, y + 7, -gate.north);
      g.camera.updateMatrixWorld(true);
    };
  });
  for (const gate of ['green-path', 'lava-pillars', 'sky-ladder']) {
    await page.evaluate((look) => (window.__look = look), { id: gate, east: -60, north: -45, up: 16 });
    await page.waitForTimeout(1200);
    await shot('voxel-gate-' + gate);
  }
  await page.evaluate(() => (window.__look = null));
  await page.waitForTimeout(1500); // the "gate beside the runway" message
  await shot('voxel-gate-message');
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(300);
  await page.evaluate(() => [...document.querySelectorAll('.gm-tab')].find((b) => b.textContent === 'Миры')?.click());
  await page.waitForTimeout(300);
  await shot('voxel-menu');
  // in through the menu (the craft stands on the home runway), a few steps by the keys
  result.enter = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.gm-btn')].find((x) => x.textContent === 'Войти' && !x.disabled);
    b?.click();
    return { clicked: !!b, inTrial: !!window.__fv.game.trial };
  });
  await page.waitForTimeout(700);
  await shot('voxel-start');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(350);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Space');
  await page.waitForTimeout(250);
  await shot('voxel-walk');
  result.byHand = await page.evaluate(() => {
    const s = window.__fv.game.trial.game.state;
    return { z: +s.z.toFixed(2), yaw: +window.__fv.game.trial.yaw.toFixed(2), t: +s.t.toFixed(2) };
  });
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(400);
  result.left = await page.evaluate(() => !window.__fv.game.trial);
  // the bot plays the chosen level to the end
  result.bot = await page.evaluate((level) => {
    const g = window.__fv.game;
    g.trialBot = true;
    return g.enterTrial(level, true);
  }, id);
  for (const [name, seconds] of [
    ['a', 5],
    ['b', 9],
    ['c', 9],
  ]) {
    await page.waitForTimeout(seconds * 1000);
    await shot(`voxel-${id}-${name}`);
  }
  // a look back and down from above the walker, to see the course as a whole
  await page.evaluate(() => {
    const g = window.__fv.game;
    const view = g.trial.view;
    const update = view.update.bind(view);
    view.update = (dt) => {
      update(dt);
      const s = g.trial.game.state;
      view.camera.position.set(s.x + 9, s.y + 9, s.z + 12);
      view.camera.lookAt(s.x, s.y + 1, s.z - 6);
    };
  });
  await page.waitForTimeout(600);
  await shot(`voxel-${id}-above`);
  await page.waitForFunction(() => window.__fv.game.trial?.result, null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  await shot(`voxel-${id}-finish`);
  result.finish = await page.evaluate(() => {
    const g = window.__fv.game;
    return {
      result: g.trial.result,
      coins: g.missions.coins,
      list: g.trials.list().map((t) => ({ id: t.id, done: t.done, best: +t.best.toFixed(1), medal: t.medal })),
    };
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  result.back = await page.evaluate(() => ({ inTrial: !!window.__fv.game.trial, saved: !!window.__fv.game.latestSave()?.save.trials }));
  await shot('voxel-back');
  console.log(JSON.stringify(result));
}
if (scenario === 'coach') {
  // the hints of the first flight, followed by the keys the way a newcomer would
  const result = { steps: [] };
  const step = () => page.evaluate(() => (window.__fv.game.coach.active ? window.__fv.game.coach.step + 1 : 0));
  const note = async (what) => result.steps.push({ what, step: await step() });
  try {
    await page.evaluate(() => window.__fv.game.startCoach());
    await page.waitForTimeout(500);
    await note('start');
    await shot('coach-1-brake');
    await page.keyboard.press('KeyB');
    await page.waitForTimeout(400);
    await note('brake off');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(2500);
    await page.keyboard.up('KeyW');
    await note('full throttle');
    await shot('coach-3-run');
    // pull at the lift-off speed, let go once in the air
    await page.waitForFunction(() => window.__fv.game.sim.getState().ias > (window.__fv.game.sim.ac.json.speeds.rotate || 28), null, {
      timeout: 60000,
    });
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction(() => window.__fv.game.sim.getState().agl > 8, null, { timeout: 60000 });
    await page.keyboard.up('ArrowDown');
    await page.waitForTimeout(600);
    await note('airborne');
    await shot('coach-4-climb');
    await page.waitForFunction(() => window.__fv.game.coach.step >= 4, null, { timeout: 120000 });
    await note('climbed');
    // the arrow is simply held, the way a newcomer does it: the bank limiter makes a steady turn of it
    const before = await page.evaluate(() => window.__fv.game.sim.getState().position.altitude);
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction(() => window.__fv.game.coach.step >= 5 || window.__fv.game.sim.getState().crashed, null, { timeout: 90000 });
    await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(1500);
    result.turn = await page.evaluate((from) => {
      const s = window.__fv.game.sim.getState();
      return { lost: Math.round(from - s.position.altitude), bankDeg: Math.round((s.roll * 180) / Math.PI), crashed: s.crashed };
    }, before);
    await note('turned');
    await shot('coach-6-throttle');
    await page.keyboard.down('KeyS');
    await page.waitForFunction(() => window.__fv.game.sim.getState().controls.throttle < 0.55, null, { timeout: 20000 });
    await page.keyboard.up('KeyS');
    await page.waitForFunction(() => window.__fv.game.coach.step >= 6 || window.__fv.game.sim.getState().crashed, null, { timeout: 20000 });
    await note('half throttle');
    await shot('coach-7-last');
  } catch (error) {
    result.error = error.message.slice(0, 80);
    result.state = await page.evaluate(() => {
      const s = window.__fv.game.sim.getState();
      return { ias: s.ias, agl: s.agl, throttle: s.controls.throttle, crashed: s.crashed, heading: s.heading, step: window.__fv.game.coach.step };
    });
  }
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  result.end = await page.evaluate(() => ({
    active: window.__fv.game.coach.active,
    done: window.__fv.game.coach.done,
    remembered: localStorage.getItem('fv.coach'),
    crashed: window.__fv.game.sim.getState().crashed,
  }));
  console.log(JSON.stringify(result));
}
if (scenario === 'night') {
  // the night and the day going round: the runway with its lights, a town, a lighthouse, the
  // approach, then evening turning into night step by step
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const result = {};
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.dayCycle.minutes = 0;
    g.setTimeOfDay('night');
  });
  // the shadows of the moon come from the worker
  await page.waitForTimeout(6000);
  result.worker = await page.evaluate(() => typeof window.__fv.game._lightWorker === 'object' && !!window.__fv.game._lightWorker);
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(600);
  await shot('night-runway');
  await page.evaluate(() => window.__fv.game.reset('final'));
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(1500);
  await shot('night-final');
  await page.evaluate(() => window.__fv.game.reset('cruise'));
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(1500);
  await shot('night-cruise');
  // over the town of the home island and past its lighthouse
  await page.evaluate(() => {
    const g = window.__fv.game;
    const town = g.map.towns[0];
    g.flyAt(town.north - 900, town.east, 220, 0);
  });
  await page.waitForTimeout(2500);
  await shot('night-town');
  await page.evaluate(() => {
    const g = window.__fv.game;
    const s = g.discoveries.byId.get('lighthouse-home');
    g.flyAt(s.north - 500, s.east - 500, 90, 0.78);
  });
  await page.waitForTimeout(1200);
  await shot('night-lighthouse');
  // what the world gives for the finds: fireworks over the town, the northern lights
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.data.dev = true;
    const town = g.map.towns[0];
    g.flyAt(town.north - 1500, town.east, 160, 0);
  });
  await page.waitForTimeout(4200);
  await shot('night-fireworks');
  await page.evaluate(() => window.__fv.game.flyAt(-3000, -2500, 700, 0));
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(1500);
  await shot('night-aurora');
  await page.keyboard.press('Digit2');
  await page.evaluate(() => (window.__fv.game.data.dev = false));
  // evening turns into night: five moments of a short change
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.setTimeOfDay('evening');
    g.reset('cruise');
  });
  await page.waitForTimeout(5000);
  await shot('night-fade-0');
  await page.evaluate(() => window.__fv.game.setTimeOfDay('night', 8));
  for (let i = 1; i <= 4; i++) {
    await page.waitForTimeout(2000);
    await shot('night-fade-' + i);
  }
  // the day goes round by itself: a whole day in a minute, see that every time of day comes
  result.cycle = await page.evaluate(async () => {
    const g = window.__fv.game;
    g.dayCycle.minutes = 0.5;
    g.dayCycle.fadeSeconds = 2;
    const seen = [];
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (seen[seen.length - 1] !== g.light) seen.push(g.light);
    }
    g.dayCycle.minutes = 0;
    return seen;
  });
  console.log(JSON.stringify(result));
}
if (scenario === 'sound') {
  // music and nature: the files are there and are not silent, the mood follows the situation
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.keyboard.press('KeyC'); // a key press starts the sound
  await page.waitForFunction(() => window.__fv.game.soundtrack.loaded.length + window.__fv.game.soundtrack.missing.length >= 4, null, {
    timeout: 60000,
  });
  const result = await page.evaluate(() => {
    const g = window.__fv.game;
    const t = g.soundtrack;
    const files = {};
    for (const [file, buffer] of Object.entries(t.buffers)) {
      if (!buffer) continue;
      const data = buffer.getChannelData(0);
      const rms = (from, to) => {
        let sum = 0;
        for (let i = from; i < to; i++) sum += data[i] * data[i];
        return Math.sqrt(sum / (to - from));
      };
      let peak = 0;
      for (let i = 0; i < data.length; i += 7) peak = Math.max(peak, Math.abs(data[i]));
      const second = buffer.sampleRate;
      files[file] = {
        seconds: +buffer.duration.toFixed(1),
        channels: buffer.numberOfChannels,
        loudness: +rms(0, data.length).toFixed(3),
        firstSecond: +rms(0, second).toFixed(3),
        lastSecond: +rms(data.length - second, data.length).toFixed(3),
        peak: +peak.toFixed(2),
      };
    }
    return { context: g.audio.ctx.state, loaded: t.loaded, missing: t.missing, files };
  });
  const mood = () => page.evaluate(() => window.__fv.game.soundtrack.mood);
  const gains = () =>
    page.evaluate(() => {
      const t = window.__fv.game.soundtrack;
      return { birds: +t.birds.gain.value.toFixed(2), surf: +t.surf.gain.value.toFixed(2), filter: Math.round(t.filter.frequency.value) };
    });
  await page.waitForTimeout(2500);
  result.onTheGround = { mood: await mood(), ...(await gains()) };
  // pirates: the tense music, and it stays for a while after they are gone
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.reset('cruise');
    const s = g.sim.getState();
    g.combat.spawn({ north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading }, 2, 400);
  });
  await page.waitForTimeout(1500);
  result.withPirates = { mood: await mood(), ...(await gains()) };
  await page.evaluate(() => (window.__fv.game.combat.pirates.length = 0));
  await page.waitForTimeout(1500);
  result.justAfter = await mood();
  await page.evaluate(() => (window.__fv.game.soundtrack._dangerLeft = 0));
  await page.waitForTimeout(600);
  result.later = await mood();
  // low over the sea: surf, no birds
  await page.evaluate(() => window.__fv.game.reset('water'));
  await page.waitForTimeout(3500);
  result.onTheWater = { mood: await mood(), ...(await gains()) };
  // Z switches everything off
  await page.keyboard.press('KeyZ');
  await page.waitForTimeout(400);
  result.switchedOff = await mood();
  await page.keyboard.press('KeyZ');
  await page.keyboard.press('F2');
  await page.click('#fv-tab-sound');
  await page.waitForTimeout(600);
  await shot('panel-sound');
  console.log(JSON.stringify(result, null, 1));
}
if (scenario === 'mountains') {
  // the mountains of an island from several sides: --island=home, places are metres from its centre
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const island = arg('island', 'home');
  const views = {
    home: [
      ['sea-fall', 1500, 4250, 170, 268],
      ['sea-fall-near', 1480, 3750, 120, 262],
      ['west-cascade', 1250, 700, 380, 78],
      ['north-wall-fall', 900, 780, 300, 358],
      ['cliffs-from-sea', 1900, 4900, 200, 265],
      ['wall-from-north', 4300, 500, 220, 185],
      ['from-runway', 0, -200, 40, 80],
    ],
    frost: [
      ['teeth-from-east', -700, 1500, 500, 270],
      ['teeth-from-south', -3200, -1500, 300, 0],
    ],
  }[island];
  for (const [name, north, east, altitude, headingDeg] of views) {
    await page.evaluate(
      ({ island, north, east, altitude, headingDeg }) => {
        const g = window.__fv.game;
        const def = g.data.world.islands.find((i) => i.id === island);
        g.reset('cruise');
        g.sim.setState({
          north: def.north + north,
          east: def.east + east,
          altitude,
          heading: (headingDeg * Math.PI) / 180,
          pitch: 0,
          roll: 0,
          u: 60,
          v: 0,
          w: 0,
        });
        g.rig.setMode('chase');
        g.timeScale = 1;
      },
      { island, north, east, altitude, headingDeg },
    );
    await page.waitForTimeout(700);
    await page.evaluate(() => (window.__fv.game.timeScale = 0.001));
    await page.waitForTimeout(300);
    await shot('mountains-' + island + '-' + name);
  }
}
if (scenario === 'boats') {
  // the boats and the town on the water: sail to the pier of the shoal, trade there
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = {};
  for (const craft of ['gull', 'barge']) {
    result[craft] = await page.evaluate((id) => {
      const g = window.__fv.game;
      const problem = g.chooseAircraft(id);
      const port = g.economy.marketById.get('shoal').port;
      // 300 m off the pier, heading for it
      const h = (port.headingDeg * Math.PI) / 180;
      g.sim.setState({
        north: port.north - Math.cos(h) * 300,
        east: port.east - Math.sin(h) * 300,
        altitude: -0.3,
        heading: h,
        pitch: 0,
        roll: 0,
        u: 0,
        v: 0,
        w: 0,
      });
      g.rig.setMode('chase');
      return { problem, aircraft: g.aircraftId, capacity: g.kit.capacity };
    }, craft);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(craft === 'gull' ? 9000 : 16000);
    await page.keyboard.up('KeyW');
    await shot('boat-' + craft + '-sailing');
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(2500);
    await page.keyboard.up('KeyS');
    await page.waitForFunction(() => window.__fv.game.sim.getState().groundSpeed < 1.8, null, { timeout: 90000 });
    const at = await page.evaluate(() => {
      const g = window.__fv.game;
      const s = g.sim.getState();
      const port = g.economy.marketById.get('shoal').port;
      return {
        crashed: s.crashed,
        reason: s.crashReason,
        toPier: Math.round(Math.hypot(s.position.north - port.north, s.position.east - port.east)),
        market: g.marketHere()?.name || null,
        floats: s.floatsInWater,
      };
    });
    Object.assign(result[craft], at);
    await shot('boat-' + craft + '-at-pier');
  }
  // trade from the barge: a full hold of fish, and the weight is felt
  await page.keyboard.press('KeyO');
  await page.waitForTimeout(300);
  await shot('boat-market');
  result.trade = await page.evaluate(() => {
    const g = window.__fv.game;
    const problem = g.buyGoods('fish', Infinity);
    return { problem, hold: Math.round(g.economy.holdMass()), payload: Math.round(g.sim.payload), coins: g.missions.coins };
  });
  await page.keyboard.press('Escape');
  // the town from above
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.chooseAircraft('vagabond');
    const def = g.data.world.islands.find((i) => i.id === 'shoal');
    g.reset('cruise');
    g.sim.setState({ north: def.north - 520, east: def.east - 300, altitude: 150, heading: 0.5, pitch: 0, roll: 0, u: 55, v: 0, w: 0 });
    g.rig.setMode('chase');
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => (window.__fv.game.timeScale = 0.001));
  await page.waitForTimeout(300);
  await shot('water-town');
  await page.keyboard.press('KeyJ');
  await page.waitForTimeout(300);
  await shot('water-town-map');
  console.log(JSON.stringify(result));
}
if (scenario === 'fishing') {
  // fishing from the amphibian afloat, then a shark in open water
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = {};
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.sealife.config.sharkPerMinute = 0; // the shark comes when the test calls it
    g.reset('water');
    g.rig.setMode('chase');
  });
  await page.waitForTimeout(3500);
  result.spot = await page.evaluate(() => {
    const g = window.__fv.game;
    const v = g._seaState(g.sim.getState());
    return { afloat: v.afloat, depth: Math.round(v.depth), spot: v.spot, safe: v.safe };
  });
  let caught = 0;
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(400);
    if (i === 0) {
      result.afterCast = await page.evaluate(() => ({
        phase: window.__fv.game.sealife.phase,
        line: document.querySelector('.fv-fishing')?.textContent,
      }));
      await shot('fishing-waiting');
    }
    await page.waitForFunction(() => window.__fv.game.sealife.phase === 'bite', null, { timeout: 40000 });
    if (i === 0) {
      await page.waitForTimeout(150);
      await shot('fishing-bite');
    }
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(300);
    caught++;
  }
  result.afterFishing = await page.evaluate(() => {
    const g = window.__fv.game;
    return {
      casts: 4,
      fishKg: +(g.economy.hold.fish?.kg || 0).toFixed(1),
      payload: +g.sim.payload.toFixed(1),
      kinds: Object.keys(g.sealife.records),
      caughtKg: +g.sealife.caught.toFixed(1),
      coins: g.missions.coins,
    };
  });
  result.caught = caught;
  // open sea: a shark is called, the craft stays and is bitten, then it runs
  await page.evaluate(() => {
    const g = window.__fv.game;
    // moved as it floats: the same height above the sea, so that nothing is dropped
    const now = g.sim.getState();
    g.sim.setState({ north: -3000, east: -5500, altitude: now.position.altitude + 0.05, heading: 0, pitch: now.pitch, roll: 0, u: 0, v: 0, w: 0 });
    g.sealife.config.sharkWarnSeconds = 5;
  });
  await page.waitForTimeout(3000);
  result.openSea = await page.evaluate(() => {
    const g = window.__fv.game;
    const v = g._seaState(g.sim.getState());
    g.sealife.spawnShark(v, 120);
    return { afloat: v.afloat, depth: Math.round(v.depth), spot: v.spot, safe: v.safe, coins: g.missions.coins, fish: +v.fish.toFixed(1) };
  });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    // look at the shark
    const g = window.__fv.game;
    g.rig.setMode('orbit');
  });
  await shot('shark-circling');
  await page.waitForFunction((coins) => window.__fv.game.missions.coins < coins, result.openSea.coins, { timeout: 60000 });
  await shot('shark-bite');
  result.afterBite = await page.evaluate(() => {
    const g = window.__fv.game;
    return { coins: g.missions.coins, fish: +(g.economy.hold.fish?.kg || 0).toFixed(1), sharks: g.sealife.sharks.length };
  });
  // full power away
  await page.keyboard.press('KeyB');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__fv.game.sealife.sharks.length === 0, null, { timeout: 90000 });
  await page.keyboard.up('KeyW');
  result.escaped = await page.evaluate(() => {
    const s = window.__fv.game.sim.getState();
    return { sharks: window.__fv.game.sealife.sharks.length, speedKmh: Math.round(s.groundSpeed * 3.6), crashed: s.crashed };
  });
  console.log(JSON.stringify(result));
}
if (scenario === 'crash') {
  // a crash on land: the wreck burns, the rush of the air and the engine fall silent
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.keyboard.press('KeyC');
  const sound = () =>
    page.evaluate(() => {
      const a = window.__fv.game.audio;
      const s = window.__fv.game.sim.getState();
      const r = (x) => +x.toFixed(4);
      return {
        crashed: s.crashed,
        kmh: Math.round(s.tas * 3.6),
        wind: r(a.wind.gain.gain.value),
        wash: r(a.propWash.gain.gain.value),
        engine: r(a.engineGain.gain.value),
        fire: r(a.crackle.gain.gain.value),
      };
    });
  const result = {};
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.reset('cruise');
    g.rig.setMode('chase');
  });
  await page.waitForTimeout(2500);
  result.cruise = await sound();
  // nose down into the island
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.sim.setState({ north: -600, east: -900, altitude: 260, heading: 1.2, pitch: -0.6, roll: 0, u: 70, v: 0, w: 0 });
  });
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => window.__fv.game.sim.getState().crashed, null, { timeout: 30000 });
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(2500);
  result.wreck = await sound();
  result.fireShown = await page.evaluate(() => window.__fv.game.wreckFire.group.visible);
  await page.evaluate(() => {
    window.__fv.game.ui.hideCrash();
    window.__fv.game.rig.setMode('orbit');
  });
  await page.waitForTimeout(600);
  await shot('crash-fire');
  // again: the fire is out, the sounds are back
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(1500);
  result.after = { ...(await sound()), fireShown: await page.evaluate(() => window.__fv.game.wreckFire.group.visible) };
  // a boat at full throttle says what it is
  await page.evaluate(() => window.__fv.game.chooseAircraft('barge'));
  await page.waitForTimeout(800);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3500);
  await shot('barge-hint');
  await page.keyboard.up('KeyW');
  console.log(JSON.stringify(result));
}
if (scenario === 'life') {
  // farms, people, tractors, deer: pictures from low flight, and the deer run from the aircraft
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = await page.evaluate(() => {
    const g = window.__fv.game;
    return {
      deer: g.stats.deer,
      farms: g.stats.farms,
      islands: g.life.map((l) => `${l.island.id}: ${l.herds.length} herds, ${l.farms.length} farms`),
    };
  });
  const look = async (name, kind, index, back, up) => {
    const ok = await page.evaluate(
      ({ kind, index, back, up }) => {
        const g = window.__fv.game;
        const life = g.life.find((l) => l.island.id === 'home');
        const item = (kind === 'farm' ? life.farms : kind === 'high' ? life.herds.filter((h) => h.high) : life.herds.filter((h) => !h.high))[index];
        if (!item) return false;
        const n = life.island.north + item.north;
        const e = life.island.east + item.east;
        const ground = g.world.heightAt(n, e, 3000);
        g.reset('cruise');
        // from the south-west, looking at it
        g.sim.setState({ north: n - back, east: e - back * 0.6, altitude: ground + up, heading: 0.54, pitch: -0.12, roll: 0, u: 45, v: 0, w: 0 });
        g.rig.setMode('chase');
        g.timeScale = 1;
        return true;
      },
      { kind, index, back, up },
    );
    if (!ok) return;
    await page.waitForTimeout(500);
    await page.evaluate(() => (window.__fv.game.timeScale = 0.001));
    await page.waitForTimeout(400);
    await shot('life-' + name);
  };
  await look('farm-1', 'farm', 0, 150, 45);
  await look('farm-2', 'farm', 1, 110, 30);
  await look('farm-near', 'farm', 2, 70, 16);
  await look('deer-meadow', 'low', 0, 75, 14);
  await look('deer-mountain', 'high', 0, 80, 22);
  // a herd left alone grazes where it stands; an aircraft passing low makes it run
  result.flee = await page.evaluate(async () => {
    const g = window.__fv.game;
    const life = g.life.find((l) => l.island.id === 'home');
    const herd = life.herds.filter((h) => !h.high)[1];
    const n = life.island.north + herd.north;
    const e = life.island.east + herd.east;
    const ground = g.world.heightAt(n, e, 3000);
    g.timeScale = 1;
    g.reset('cruise');
    g.sim.setState({ north: n - 400, east: e, altitude: ground + 30, heading: 0, pitch: 0, roll: 0, u: 50, v: 0, w: 0 });
    await new Promise((r) => setTimeout(r, 9000));
    return { crashed: g.sim.getState().crashed };
  });
  console.log(JSON.stringify(result));
}
if (scenario === 'water') {
  // the sea near the shore: beaches, the foot of the sea cliffs, the shoal, the lagoon
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const views = [
    ['beach-south', 'home', -3300, -300, 120, 20],
    ['beach-low', 'home', -3050, 300, 35, 290],
    ['cliff-foot', 'home', 1500, 3900, 90, 250],
    ['shoal-town', 'shoal', -420, -260, 110, 30],
    ['shoal-low', 'shoal', -260, 120, 30, 320],
    ['lagoon', 'lagoon', -900, -900, 260, 45],
    ['open-sea', 'home', -6000, 3000, 150, 180],
  ];
  for (const [name, island, north, east, altitude, headingDeg] of views) {
    await page.evaluate(
      ({ island, north, east, altitude, headingDeg }) => {
        const g = window.__fv.game;
        const def = g.data.world.islands.find((i) => i.id === island);
        g.reset('cruise');
        g.sim.setState({
          north: def.north + north,
          east: def.east + east,
          altitude,
          heading: (headingDeg * Math.PI) / 180,
          pitch: -0.08,
          roll: 0,
          u: 55,
          v: 0,
          w: 0,
        });
        g.rig.setMode('chase');
        g.timeScale = 1;
      },
      { island, north, east, altitude, headingDeg },
    );
    await page.waitForTimeout(700);
    await page.evaluate(() => (window.__fv.game.timeScale = 0.001));
    await page.waitForTimeout(300);
    await shot('water-' + name);
  }
}
if (scenario === 'hangar') {
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.evaluate(() => (window.__fv.game.missions.coins = 3000));
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(300);
  await shot('hangar');
  // buy the first craft that is for sale, choose it, buy an upgrade
  const steps = await page.evaluate(() => {
    const g = window.__fv.game;
    const item = g.hangar.list().find((a) => !a.owned);
    const out = { item: item.id, buy: g.buyAircraft(item.id), choose: g.chooseAircraft(item.id), upgrade: g.buyUpgrade('engine') };
    out.aircraft = g.aircraftId;
    out.coins = g.missions.coins;
    out.crashed = g.sim.getState().crashed;
    return out;
  });
  console.log(JSON.stringify(steps));
  await page.evaluate(() => window.__fv.game.ui.menu.refresh());
  await page.waitForTimeout(600);
  await shot('hangar-after');
  await page.keyboard.press('KeyG');
}
if (scenario === 'fleet') {
  // every craft of the shop: on the ground from two sides and in the air
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const only = arg('craft', '');
  const ids = await page.evaluate(() => window.__fv.game.data.aircraftList.map((a) => a.id));
  for (const id of ids.filter((x) => !only || only.split(',').includes(x))) {
    const problem = await page.evaluate((craft) => window.__fv.game.setAircraft(craft, { grant: true }), id);
    if (problem) console.log(id, 'cannot be chosen:', problem);
    for (const [name, yaw, pitch, distance] of [
      ['front', 2.4, 0.2, 17],
      ['back', -0.6, 0.32, 17],
    ]) {
      await page.evaluate(
        ([y, p, d]) => {
          const rig = window.__fv.game.rig;
          rig.setMode('orbit');
          rig.orbitYaw = y;
          rig.orbitPitch = p;
          rig.orbitDistance = d;
        },
        [yaw, pitch, distance],
      );
      await page.waitForTimeout(700);
      await shot(`craft-${id}-${name}`);
    }
    await page.evaluate(() => window.__fv.game.reset('cruise'));
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(1500);
    await shot(`craft-${id}-air`);
    const state = await page.evaluate(() => {
      const s = window.__fv.game.sim.getState();
      return { crashed: s.crashed, reason: s.crashReason, kias: Math.round(s.ias / 0.5144), alt: Math.round(s.position.altitude) };
    });
    console.log(id, JSON.stringify(state));
  }
}
if (scenario === 'kinds') {
  // the mission kinds besides a delivery: ring course, firefighting, a helicopter pad
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = {};
  // ----- ring course -----
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.selectMission('rings-home');
    g.reset('final');
  });
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(1500);
  await shot('kind-rings-approach');
  result.rings = await page.evaluate(async () => {
    const g = window.__fv.game;
    const m = g.missions.mission();
    for (const gate of m.gates) {
      g.sim.setState({
        north: gate.north,
        east: gate.east,
        altitude: gate.elevation,
        heading: 1.57,
        pitch: 0.05,
        roll: 0,
        u: 70,
        v: 0,
        w: 0,
        rpm: 2500,
      });
      await new Promise((r) => setTimeout(r, 250));
    }
    return { coins: g.missions.coins, record: g.missions.records['rings-home'], swiftCard: Math.round(g.hangar.cardLeft('swift')) };
  });
  await page.waitForTimeout(400);
  await shot('kind-rings-finished');
  // ----- firefighting -----
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.missions.done['mail-dunes'] = 1;
    g.missions.done['fish-home'] = 1;
    g.selectMission('fire-home');
    g.reset('water');
  });
  await page.keyboard.press('KeyB');
  await page.keyboard.down('KeyW');
  result.scooped = await page
    .waitForFunction(() => window.__fv.game.missions.phase === 'carrying', null, { timeout: 40000 })
    .then(() => true)
    .catch(() => false);
  await page.keyboard.up('KeyW');
  const overFire = () =>
    page.evaluate(() => {
      const g = window.__fv.game;
      const p = g.missions.mission().to;
      g.sim.setState({
        north: p.north - 350,
        east: p.east,
        altitude: g._pointHeight(p) + 90,
        heading: 0,
        pitch: 0.03,
        roll: 0,
        u: 45,
        v: 0,
        w: 0,
        rpm: 1800,
      });
    });
  await overFire();
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(1200);
  await shot('kind-fire');
  // release when the predicted impact is near the fire: about 4 s of flight ahead at this height
  await page.waitForFunction(
    () => {
      const g = window.__fv.game;
      const s = g.sim.getState();
      const p = g.missions.mission().to;
      const fall = Math.sqrt((2 * s.agl) / 9.8);
      return (
        Math.hypot(s.position.north + s.velocityWorld[0] * fall * 0.85 - p.north, s.position.east + s.velocityWorld[1] * fall * 0.85 - p.east) < 35
      );
    },
    null,
    { timeout: 20000 },
  );
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(1500);
  await shot('kind-fire-drop');
  result.fire = await page.evaluate(() => ({
    drops: window.__fv.game.missions.drops,
    phase: window.__fv.game.missions.phase,
    payload: window.__fv.game.sim.payload,
  }));
  // ----- a helicopter pad -----
  result.heli = await page.evaluate(async () => {
    const g = window.__fv.game;
    g.setAircraft('dragonfly', { grant: true });
    g.selectMission('heli-forester');
    g.placeAt(g.missions.target());
    await new Promise((r) => setTimeout(r, 11000));
    const loaded = g.missions.phase;
    g.placeAt(g.missions.target());
    await new Promise((r) => setTimeout(r, 2500));
    const s = g.sim.getState();
    return { loaded, phaseAtPad: g.missions.phase, wheels: s.wheelsOnGround, crashed: s.crashed, altitude: Math.round(s.position.altitude) };
  });
  await page.evaluate(() => {
    const rig = window.__fv.game.rig;
    rig.setMode('orbit');
    rig.orbitDistance = 28;
    rig.orbitPitch = 0.25;
    rig.orbitYaw = 2.2;
  });
  await page.waitForTimeout(800);
  await shot('kind-heli-pad');
  await page.waitForTimeout(7000);
  result.heliDone = await page.evaluate(() => ({
    done: window.__fv.game.missions.done['heli-forester'] || 0,
    coins: window.__fv.game.missions.coins,
  }));
  console.log(JSON.stringify(result));
}
if (scenario === 'towns') {
  // every settlement seen from a hovering helicopter
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.evaluate(() => window.__fv.game.setAircraft('dragonfly', { grant: true }));
  const towns = await page.evaluate(() => window.__fv.game.settlements.map((s, i) => ({ i, name: s.name, houses: s.buildings })));
  console.log(JSON.stringify(towns));
  for (const town of towns) {
    await page.evaluate((i) => {
      const g = window.__fv.game;
      const s = g.settlements[i];
      const north = -s.centre.z - 190;
      const east = s.centre.x - 60;
      const ground = g.world.heightAt(north + 190, east + 60, 5000);
      g.sim.setState({ north, east, altitude: ground + 75, heading: 0.3, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 400 });
      g.sim.setControls({ throttle: 0.56 });
      g.sim.snapControls();
      g.input.setLevers({ throttle: 0.5, flaps: 0, parkingBrake: 0, trim: 0 });
      g.assists.reset();
      g.rig.setMode('orbit');
      g.rig.orbitDistance = 46;
      g.rig.orbitPitch = 0.42;
      g.rig.orbitYaw = 0.3;
      g.rig.chaseInitialised = false;
    }, town.i);
    await page.waitForTimeout(1300);
    await shot('town-' + town.i);
  }
}
if (scenario === 'houses') {
  // the houses of every settlement from close by: walls, roofs, windows (--light=day|morning|evening)
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.evaluate(() => window.__fv.game.setAircraft('dragonfly', { grant: true }));
  const light = (process.argv.find((a) => a.startsWith('--light=')) || '').slice(8);
  if (light) await page.evaluate((name) => window.__fv.game.setTimeOfDay(name), light);
  const towns = await page.evaluate(() => window.__fv.game.settlements.map((s, i) => ({ i, name: s.name, houses: s.buildings })));
  for (const town of towns) {
    await page.evaluate((i) => {
      const g = window.__fv.game;
      const s = g.settlements[i];
      const north = -s.centre.z - 48;
      const east = s.centre.x - 14;
      const ground = Math.max(0, g.world.heightAt(north + 48, east + 14, 5000));
      g.sim.setState({ north, east, altitude: ground + 21, heading: 0.3, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 400 });
      g.sim.setControls({ throttle: 0.56 });
      g.sim.snapControls();
      g.input.setLevers({ throttle: 0.5, flaps: 0, parkingBrake: 0, trim: 0 });
      g.assists.reset();
      g.rig.setMode('orbit');
      g.rig.orbitDistance = 20;
      g.rig.orbitPitch = 0.24;
      g.rig.orbitYaw = 0.3;
      g.rig.chaseInitialised = false;
    }, town.i);
    await page.waitForTimeout(1300);
    await shot('houses-' + town.i + (light ? '-' + light : ''));
  }
}
if (scenario === 'traders') {
  // the resident traders: a cargo plane and a cargo boat under way, the map and the market screen
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 360000 });
  await page.evaluate(() => window.__fv.game.setAircraft('dragonfly', { grant: true }));
  const result = await page.evaluate(() => {
    const g = window.__fv.game;
    // some game time passes at once, until a plane and a boat are in the middle of a trip
    const mid = (kind) => g.residents.view().find((v) => v.active && v.kind === kind && v.phase === 'travel' && v.share > 0.3 && v.share < 0.7);
    let seconds = 0;
    while (seconds < 7200 && !(seconds >= 600 && mid('plane') && mid('boat'))) {
      g.economy.tick(1);
      g.residents.tick(1);
      seconds++;
    }
    g.residents.config.speedFactor = 0.02; // they almost stand still while the picture is taken
    return { seconds, traders: g.residents.view().map((v) => ({ ...v })), news: g.residents.news };
  });
  for (const kind of ['plane', 'boat']) {
    const found = await page.evaluate((k) => {
      const g = window.__fv.game;
      const v = g.residents.view().find((x) => x.active && x.kind === k && x.phase === 'travel' && x.share > 0.3 && x.share < 0.7);
      if (!v) return null;
      const back = k === 'plane' ? 55 : 42;
      const north = v.north - Math.cos(v.heading) * back + Math.sin(v.heading) * 12;
      const east = v.east - Math.sin(v.heading) * back - Math.cos(v.heading) * 12;
      const altitude = k === 'plane' ? v.altitude + 6 : 13;
      g.sim.setState({ north, east, altitude, heading: v.heading, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 400 });
      g.sim.setControls({ throttle: 0.56 });
      g.sim.snapControls();
      g.input.setLevers({ throttle: 0.5, flaps: 0, parkingBrake: 0, trim: 0 });
      g.assists.reset();
      g.rig.setMode('orbit');
      g.rig.orbitDistance = 18;
      g.rig.orbitPitch = 0.2;
      g.rig.orbitYaw = 0.2 - v.heading; // the camera looks along the course: the trader is ahead of the helicopter
      g.rig.chaseInitialised = false;
      return { name: v.name, good: v.good, kg: v.kg, from: v.from, to: v.to, altitude: v.altitude };
    }, kind);
    result[kind] = found;
    if (!found) continue;
    await page.waitForTimeout(1500);
    await shot('traders-' + kind);
  }
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.residents.config.speedFactor = 1;
    g.ui.menu.toggle('map');
  });
  await page.waitForTimeout(500);
  await shot('traders-map');
  await page.evaluate(() => window.__fv.game.ui.menu.toggle('market'));
  await page.waitForTimeout(400);
  result.marketText = await page.evaluate(() => {
    const body = document.querySelector('.gm-body') || document.querySelector('#ui');
    const heads = [...document.querySelectorAll('.gm-side-head')];
    const head = heads.find((h) => h.textContent.startsWith('Соседи-торговцы'));
    if (head) head.scrollIntoView();
    const lines = [];
    for (let n = head; n; n = n.nextElementSibling) lines.push(n.textContent);
    return { found: !!head, lines, hasBody: !!body };
  });
  await page.waitForTimeout(300);
  await shot('traders-market');
  console.log(JSON.stringify(result, null, 1));
}
if (scenario === 'moon') {
  // the rocket: on the ground, on the way up beside the Moon, standing on the lunar base
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.evaluate(() => window.__fv.game.setAircraft('comet', { grant: true }));
  const look = (d, p, y) =>
    page.evaluate(
      ([dd, pp, yy]) => {
        const rig = window.__fv.game.rig;
        rig.setMode('orbit');
        rig.orbitDistance = dd;
        rig.orbitPitch = pp;
        rig.orbitYaw = yy;
      },
      [d, p, y],
    );
  await look(16, 0.15, 2.3);
  await page.waitForTimeout(900);
  await shot('moon-rocket-ground');
  // look up at the Moon from the home runway
  await look(14, -0.9, 0.9);
  await page.waitForTimeout(600);
  await shot('moon-from-ground');
  const hover = (north, east, altitude) =>
    page.evaluate(
      ([n, e, a]) => {
        const g = window.__fv.game;
        g.sim.setState({ north: n, east: e, altitude: a, heading: 1.57, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 100 });
        g.sim.setControls({ throttle: 0.4 });
        g.sim.snapControls();
        g.input.setLevers({ throttle: 0.5, flaps: 0, parkingBrake: 0, trim: 0 });
        g.assists.reset();
        g.rig.chaseInitialised = false;
      },
      [north, east, altitude],
    );
  await hover(-3500, 500, 28500);
  await look(18, 0.05, -1.57);
  await page.waitForTimeout(1500);
  await shot('moon-approach');
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.reset('runway', 'moon');
  });
  await look(20, 0.2, 2.2);
  await page.waitForTimeout(1500);
  await shot('moon-base');
  console.log(
    JSON.stringify(
      await page.evaluate(() => {
        const g = window.__fv.game;
        const s = g.sim.getState();
        return {
          alt: Math.round(s.position.altitude),
          wheels: s.wheelsOnGround,
          crashed: s.crashed,
          gravity: g.sim.gravity,
          air: window.__fv.game.camera.position.y,
        };
      }),
    ),
  );
}
if (scenario === 'ground') {
  // the ground from near by: the sand of Dunes and the snow of Frost with their own structure
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const g = window.__fv.game;
    g._rigUpdate = g.rig.update.bind(g.rig);
    g.rig.update = (...args) => {
      const look = window.__look;
      if (!look) return g._rigUpdate(...args);
      const h = g.world.heightAt(look.north, look.east, 6000);
      g.camera.position.set(look.east, h + look.up, -look.north);
      g.camera.lookAt(look.east + Math.sin(look.yaw) * 100, h + look.up - look.down, -(look.north + Math.cos(look.yaw) * 100));
      g.camera.updateMatrixWorld(true);
    };
  });
  for (const [name, look] of [
    ['ground-sand-near', { north: 6700, east: 13000, up: 3, down: 12, yaw: 0.6 }],
    ['ground-sand-far', { north: 6700, east: 13000, up: 60, down: 30, yaw: 0.6 }],
    ['ground-snow-near', { north: 15184, east: -8408, up: 3, down: 12, yaw: 2.2 }],
    ['ground-snow-far', { north: 15184, east: -8408, up: 80, down: 40, yaw: 2.2 }],
  ]) {
    await page.evaluate((l) => (window.__look = l), look);
    await page.waitForTimeout(1500);
    await shot(name);
  }
  // the pool under the tallest fall of the world, from two sides
  const pools = await page.evaluate(() => {
    const g = window.__fv.game;
    const falls = g.waterfalls.flatMap((w) =>
      w.falls.map((f) => ({ name: w.name, x: f.position.x, y: f.position.y, z: f.position.z, height: Math.round(f.height), pool: f.pool || 0 })),
    );
    falls.sort((p, q) => q.height - p.height);
    const f = falls.find((x) => x.pool > 0) || falls[0];
    window.__look = null;
    let turn = 0.6;
    g.rig.update = () => {
      g.camera.position.set(f.x + Math.sin(turn) * 70, f.y + 34, f.z + Math.cos(turn) * 70);
      g.camera.lookAt(f.x, f.y + 2, f.z);
      g.camera.updateMatrixWorld(true);
    };
    window.__turn = (v) => (turn = v);
    return { count: falls.length, withPool: falls.filter((x) => x.pool > 0).length, tallest: f };
  });
  await page.waitForTimeout(1500);
  await shot('ground-pool-a');
  await page.evaluate(() => window.__turn(3.4));
  await page.waitForTimeout(1200);
  await shot('ground-pool-b');
  console.log(JSON.stringify(pools));
}
if (scenario === 'agents') {
  // an outside agent as a guest of the game: it comes in through the bridge, buys, flies to another
  // market and sells, while the page shows its aircraft. Start the bridge first
  // (node tools/agent/bridge-server.mjs) and open the page with --url=...&agents=1
  const { roomClient } = await import('../agent/room-client.mjs');
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = {};
  const seat = roomClient(arg('bridge', 'http://127.0.0.1:8160'), 'robo', { maxWaitMs: 20000 });
  // the world runs faster for the test, so that a flight of minutes takes seconds
  await page.evaluate(() => (window.__fv.game.timeScale = 8));
  result.join = await seat.join();
  const look = await seat.act('look');
  result.look = { at: look.at, coins: look.coins, minutesLeft: look.minutesLeft };
  const playerSaw = () => page.evaluate(() => Math.round(window.__fv.game.economy.quote('home').find((g) => g.good === 'fish').buy * 100) / 100);
  result.priceBefore = await playerSaw();
  const bought = await seat.act('buy', { good: 'fish', kg: 300 });
  result.bought = { ok: bought.ok, paid: bought.paid };
  result.priceAfter = await playerSaw();
  const overview = await seat.act('overview');
  const near = overview.markets.filter((m) => m.market !== 'home' && m.sell.fish !== '-').sort((a, b) => a.flightMinutes - b.flightMinutes)[0];
  result.to = { market: near.market, minutes: near.flightMinutes };
  let fly = await seat.act('fly', { market: near.market });
  result.busy = (await seat.act('sell', { good: 'fish', kg: 1 })).error;
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.rig.setMode('orbit');
    g.rig.orbitDistance = 60;
  });
  await page.waitForTimeout(2500);
  await shot('agents-flying');
  result.panel = await page.evaluate(() => window.__fv.game.guestInfo());
  let waits = 0;
  while (fly.underWay && waits < 30) {
    fly = await seat.act('wait', { minutes: 1 });
    waits++;
  }
  result.arrived = { at: fly.at, tookMinutes: fly.tookMinutes, waits };
  const sold = await seat.act('sell', { good: 'fish', kg: 300 });
  result.sold = { ok: sold.ok, received: sold.received, coins: sold.coins };
  result.neighbours = (await seat.act('neighbours')).residents.length;
  result.playerCoins = await page.evaluate(() => window.__fv.game.missions.coins);
  result.guests = await page.evaluate(() => window.__fv.game.guests.view().map((g) => ({ name: g.name, at: g.at, coins: Math.round(g.coins) })));
  // the guest's aircraft parked at a market: looked at from near by
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.timeScale = 1;
    const view = g.guests.view()[0];
    const place = g.guests.places[view.at].plane || g.guests.places[view.at].boat;
    const h = g._guestHeight(place.north, place.east);
    g._rigUpdate = g.rig.update.bind(g.rig);
    g.rig.update = () => {
      g.camera.position.set(place.east + 16 + 30, h + 10, -(place.north - 34));
      g.camera.lookAt(place.east + 16, h + 3, -place.north);
      g.camera.updateMatrixWorld(true);
    };
  });
  await page.waitForTimeout(1500);
  await shot('agents-parked');
  console.log(JSON.stringify(result));
}
if (scenario === 'pirates-models') {
  // what the three kinds of pirates look like: each kind is put right in front of the player and the moment is frozen
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const pose = (craft, kind, name) =>
    page
      .evaluate(
        ([craftId, k]) => {
          const g = window.__fv.game;
          g.paused = false;
          g.combat.recover();
          g.combat.config.enabled = false;
          g.setAircraft(craftId, { grant: true });
          if (k !== 'sea') g.reset('cruise', 'home');
          const s = g.sim.getState();
          g.combat.spawn(
            { north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading, speed: s.groundSpeed },
            2,
            300,
            k,
          );
          const ch = Math.cos(s.heading);
          const sh = Math.sin(s.heading);
          g.combat.pirates.forEach((p, i) => {
            const side = i ? 11 : -11;
            p.north = s.position.north + ch * 26 - sh * side;
            p.east = s.position.east + sh * 26 + ch * side;
            p.altitude = k === 'sea' ? 0 : s.position.altitude + 2;
            p.heading = s.heading;
          });
          g._updateCombat(s, 0); // draws them where they were put
          g.hud.quietPause = true;
          g.paused = true;
          const rig = g.rig;
          rig.setMode('orbit');
          rig.orbitDistance = 46;
          rig.orbitPitch = 0.2;
          rig.orbitYaw = -s.heading - 0.6;
        },
        [craft, kind],
      )
      .then(() => page.waitForTimeout(900))
      .then(() => shot(name));
  await pose('gull', 'sea', 'pirate-kind-sea');
  await pose('vagabond', 'air', 'pirate-kind-air');
  await pose('vagabond', 'moon', 'pirate-kind-moon');
}
if (scenario === 'pirates-sea') {
  // pirate boats go for a boat out at sea, stop it and board it; then what the raiders of the Moon look like
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = {};
  result.setup = await page.evaluate(() => {
    const g = window.__fv.game;
    const problem = g.setAircraft('gull', { grant: true });
    g.combat.config.enabled = false;
    g.missions.coins = 1000;
    const s = g.sim.getState();
    // out to the open sea, wherever the boat was put
    let north = s.position.north;
    const east = s.position.east;
    for (let i = 0; i < 40 && (!g._farFromPorts(north, east) || g.world.seabed(north, east) > -8); i++) north -= 400;
    g.sim.setState({ north, east, altitude: s.position.altitude, heading: Math.PI, pitch: 0, roll: 0, u: 0, v: 0, w: 0 });
    g.input.setLevers({ throttle: 0.7 });
    return { problem, north: Math.round(north), east: Math.round(east), depth: Math.round(-g.world.seabed(north, east)) };
  });
  await page.waitForTimeout(6000);
  result.afloat = await page.evaluate(() => {
    const g = window.__fv.game;
    const s = g.sim.getState();
    g.combat.spawn(
      { north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading, speed: s.groundSpeed },
      2,
      500,
      'sea',
    );
    const rig = g.rig;
    // from in front of the bow, looking back past the boat at those who chase it
    g.hud.quietPause = true;
    rig.setMode('orbit');
    rig.orbitDistance = 42;
    rig.orbitPitch = 0.16;
    rig.orbitYaw = -s.heading + Math.PI - 0.35;
    return { kmh: Math.round(s.groundSpeed * 3.6), floats: s.floatsInWater, zone: g._combatView.zone };
  });
  await page.waitForFunction(() => window.__fv.game.combat.shots.length >= 4, null, { timeout: 90000 }).catch(() => {});
  await page.evaluate(() => (window.__fv.game.paused = true));
  await page.waitForTimeout(400);
  await shot('pirate-boats');
  await page.evaluate(() => (window.__fv.game.paused = false));
  result.boarded = await page.evaluate(async () => {
    const g = window.__fv.game;
    const coins = g.missions.coins;
    const t0 = performance.now();
    while (performance.now() - t0 < 240000 && !g.combat.downed && g.combat.fighting().length) await new Promise((r) => setTimeout(r, 200));
    const taken = coins - g.missions.coins;
    await new Promise((r) => setTimeout(r, 3000));
    const s = g.sim.getState();
    return {
      seconds: Math.round((performance.now() - t0) / 1000),
      downed: g.combat.downed,
      robbed: g.combat.robbed,
      taken,
      hits: g.combat.hits,
      fired: g.combat.fired,
      zone: g._combatView.zone,
      kmhAfter: Math.round(s.groundSpeed * 3.6),
      boatsOnWater: g.combat.pirates.every((p) => p.altitude === 0),
    };
  });
  await shot('pirate-boarded');
  result.repaired = await page.evaluate(async () => {
    const g = window.__fv.game;
    const t0 = performance.now();
    while (performance.now() - t0 < 60000 && g.combat.downed) await new Promise((r) => setTimeout(r, 200));
    return { downed: g.combat.downed, armour: Math.round(g.combat.armour), seconds: Math.round((performance.now() - t0) / 1000) };
  });
  // the raiders of the Moon: the rocket shape in black and red
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.combat.recover();
    g.setAircraft('vagabond', { grant: true });
    g.reset('cruise', 'home');
    g.combat.config.enabled = false;
    const s = g.sim.getState();
    g.combat.spawn(
      { north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading, speed: s.groundSpeed },
      2,
      110,
      'moon',
    );
    const rig = g.rig;
    rig.setMode('orbit');
    rig.orbitDistance = 40;
    rig.orbitPitch = 0.12;
    rig.orbitYaw = -s.heading + Math.PI - 0.3;
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => (window.__fv.game.paused = true));
  await page.waitForTimeout(400);
  await shot('pirate-moon');
  console.log(JSON.stringify(result));
}
if (scenario === 'pirates-look') {
  // what the fire and the smoke look like: a pirate behind with bullets in the air, then the aircraft shot down
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.reset('cruise');
    g.combat.config.enabled = false;
    g.combat.config.shotDamage = 0.5; // so that the aircraft lives long enough to be looked at
    g.input.setLevers({ throttle: 0.3 });
    const s = g.sim.getState();
    g.combat.spawn({ north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading }, 2, 450);
    const rig = g.rig;
    rig.setMode('orbit');
    rig.orbitDistance = 34;
    rig.orbitPitch = 0.12;
  });
  const result = {};
  // from the side and far enough to see the pirates behind and the bullets on their way; then as the
  // pilot sees it, from behind the tail: the bullets that miss fly past and ahead
  for (const [name, yaw, distance] of [
    ['pirate-fire', Math.PI, 300],
    ['pirate-fire-near', Math.PI, 90],
    ['pirate-fire-back', 0, 30],
  ]) {
    await page.evaluate(
      ([y, d]) => {
        const rig = window.__fv.game.rig;
        rig.orbitYaw = y;
        rig.orbitDistance = d;
      },
      [yaw, distance],
    );
    await page.waitForTimeout(1200);
    await page.waitForFunction(() => window.__fv.game.combat.shots.length >= 5, null, { timeout: 60000 }).catch(() => {});
    // the moment is frozen for the picture: a bullet is in the air for a second or two
    result[name] = await page.evaluate(() => {
      const g = window.__fv.game;
      g.paused = true;
      const w = g.renderer.domElement.clientWidth;
      const h = g.renderer.domElement.clientHeight;
      // how many of the bullets in the air are inside the picture
      const seen = g.combat.shots.filter((b) => {
        const v = g.camera.position.clone().set(b.east, b.altitude, -b.north).project(g.camera);
        return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      }).length;
      return { shots: g.combat.shots.length, seen, size: [w, h] };
    });
    await page.waitForTimeout(400);
    await shot(name);
    await page.evaluate(() => (window.__fv.game.paused = false));
    await page.waitForTimeout(1500);
  }
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.combat.armour = 0;
    g.combat.downed = true;
    g.rig.orbitYaw = 0.9;
    g.rig.orbitDistance = 45;
  });
  await page.waitForTimeout(3500);
  await shot('pirate-smoke');
  // a duel: the player flies straight with the trigger held; the pirate fires its bursts from behind,
  // overshoots into the sights and is shot down
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.reset('cruise');
    g.combat.config.enabled = false;
    g.combat.config.shotDamage = 3.5;
    g.missions.coins = Math.max(g.missions.coins, 3000);
    if (!g.hangar.weapon) g.buyWeapon('rattle');
    else g.mountWeapon('rattle');
    g.input.setLevers({ throttle: 0.45 });
    const s = g.sim.getState();
    g.combat.kills = 0;
    g.combat.hits = 0;
    g.combat.fired = 0;
    g.combat.spawn({ north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading }, 1, 450);
  });
  await page.keyboard.press('Digit1');
  await page.keyboard.down('KeyQ');
  const ahead = await page
    .waitForFunction(() => window.__fv.game.combat.pirates.some((p) => p.mode === 'pass' && p.aheadT > 1.2 && p.down < 0), null, { timeout: 90000 })
    .then(() => true)
    .catch(() => false);
  await page.evaluate(() => (window.__fv.game.paused = true));
  await page.waitForTimeout(400);
  await shot('pirate-pass');
  await page.evaluate(() => (window.__fv.game.paused = false));
  result.duel = await page.evaluate(async (wasAhead) => {
    const g = window.__fv.game;
    const t0 = performance.now();
    while (performance.now() - t0 < 60000 && g.combat.kills === 0 && !g.combat.downed) await new Promise((r) => setTimeout(r, 100));
    const s = g.sim.getState();
    return {
      overshot: wasAhead,
      kills: g.combat.kills,
      gun: g.hangar.weapon,
      kmh: Math.round(s.groundSpeed * 3.6),
      hitsTaken: g.combat.hits,
      firedAtMe: g.combat.fired,
      armour: Math.round(g.combat.armour),
      downed: g.combat.downed,
    };
  }, ahead);
  await page.keyboard.up('KeyQ');
  console.log(JSON.stringify(result));
}
if (scenario === 'pirates') {
  // a pirate ahead is shot down with the keyboard; a pack from behind robs a slow aircraft
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = {};
  result.setup = await page.evaluate(() => {
    const g = window.__fv.game;
    g.missions.coins = 3000;
    const bought = g.buyWeapon('rattle');
    g.reset('cruise');
    g.combat.config.enabled = false; // only the pirates this scenario brings in
    return { bought, weapon: g.hangar.weapon, coins: g.missions.coins };
  });
  // one pirate flying 220 m ahead at the player's own speed
  const ahead = () =>
    page.evaluate(() => {
      const g = window.__fv.game;
      const s = g.sim.getState();
      g.combat.pirates = [
        {
          id: 1,
          north: s.position.north + Math.cos(s.heading) * 220,
          east: s.position.east + Math.sin(s.heading) * 220,
          altitude: s.position.altitude + 2,
          heading: s.heading,
          speed: s.groundSpeed,
          health: g.combat.config.pirateHealth,
          slot: 0,
          age: 0,
          firing: false,
          down: -1,
        },
      ];
      // it holds its place in front of the nose for the test
      g._hold = setInterval(() => {
        const st = g.sim.getState();
        const p = g.combat.pirates.find((x) => x.id === 1 && x.down < 0);
        if (!p) return;
        p.north = st.position.north + Math.cos(st.heading) * Math.cos(st.pitch) * 220;
        p.east = st.position.east + Math.sin(st.heading) * Math.cos(st.pitch) * 220;
        p.altitude = st.position.altitude + Math.sin(st.pitch) * 220;
        p.heading = st.heading;
      }, 10);
    });
  await ahead();
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(500);
  await page.keyboard.down('KeyQ');
  await page.waitForTimeout(450);
  await shot('pirate-fight');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyQ');
  result.fight = await page.evaluate(() => {
    const g = window.__fv.game;
    clearInterval(g._hold);
    return { kills: g.combat.kills, coins: g.missions.coins, left: g.combat.active().length };
  });
  // one pirate behind an aircraft that weaves (the keyboard, left and right in turn): most bullets miss
  const behind = (count, distance) =>
    page.evaluate(
      ([n, d]) => {
        const g = window.__fv.game;
        g.reset('cruise');
        g.combat.config.enabled = false;
        g.input.setLevers({ throttle: 0.7 }); // about 470 km/h on this aircraft: the pirates have to keep up
        const s = g.sim.getState();
        g.combat.hits = 0;
        g.combat.fired = 0;
        g.combat.spawn({ north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading }, n, d);
      },
      [count, distance],
    );
  const tally = () =>
    page.evaluate(() => {
      const g = window.__fv.game;
      const s = g.sim.getState();
      return {
        kmh: Math.round(s.groundSpeed * 3.6),
        fired: g.combat.fired,
        hits: g.combat.hits,
        armour: Math.round(g.combat.armour),
        downed: g.combat.downed,
        crashed: s.crashed,
        left: g.combat.fighting().length,
      };
    });
  await behind(1, 500);
  for (let i = 0; i < 16; i++) {
    const key = i % 2 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(key);
    await page.waitForTimeout(i ? 2600 : 1300);
    await page.keyboard.up(key);
    if (i === 6) await shot('pirate-dodge');
  }
  result.weaving = await tally();
  // the same pirate behind an aircraft that flies straight
  await behind(1, 500);
  await page.waitForTimeout(150000);
  result.straight = await tally();
  // a pack of three behind an aircraft that flies straight: shot down, the engine is dead
  await behind(3, 500);
  result.shotDown = await page.evaluate(async () => {
    const g = window.__fv.game;
    const t0 = performance.now();
    while (performance.now() - t0 < 120000 && !g.combat.downed && !g.sim.getState().crashed) await new Promise((r) => setTimeout(r, 100));
    const seconds = Math.round((performance.now() - t0) / 100) / 10;
    const rig = g.rig;
    rig.setMode('orbit');
    rig.orbitDistance = 45;
    rig.orbitPitch = 0.2;
    rig.orbitYaw = 0.9;
    await new Promise((r) => setTimeout(r, 4000));
    const s = g.sim.getState();
    return {
      seconds,
      downed: g.combat.downed,
      hits: g.combat.hits,
      fired: g.combat.fired,
      lever: g.input.levers ? g.input.levers.throttle : undefined,
      throttle: Math.round(s.controls.throttle * 100) / 100,
      thrust: Math.round(s.thrust),
      fighting: g.combat.fighting().length,
    };
  });
  await shot('pirate-downed');
  // the nose is pushed down into the sea: the crash card says who did it
  await page.keyboard.down('ArrowUp');
  result.crash = await page.evaluate(async () => {
    const g = window.__fv.game;
    const t0 = performance.now();
    while (performance.now() - t0 < 240000 && !g.sim.getState().crashed) await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 600));
    const card = document.querySelector('.fv-crash .fv-card');
    return {
      crashed: g.sim.getState().crashed,
      seconds: Math.round((performance.now() - t0) / 1000),
      card: card ? card.innerText.replace(/\s+/g, ' ').slice(0, 160) : '',
    };
  });
  await page.keyboard.up('ArrowUp');
  await shot('pirate-crash');
  await behind(1, 2000);
  result.afterRestart = await page.evaluate(() => {
    const g = window.__fv.game;
    g.combat.pirates.length = 0;
    return { downed: g.combat.downed, armour: g.combat.armour, powerLimit: g.sim.powerLimit };
  });
  await page.evaluate(() => {
    const g = window.__fv.game;
    const s = g.sim.getState();
    g.combat.spawn({ north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading }, 3, 260);
    const rig = g.rig;
    rig.setMode('orbit');
    rig.orbitDistance = 60;
    rig.orbitPitch = 0.25;
    rig.orbitYaw = 0.5;
  });
  await page.waitForTimeout(2600);
  await shot('pirate-pack');
  await page.evaluate(() => window.__fv.game.ui.menu.open('weapons'));
  await page.waitForTimeout(300);
  await shot('hangar-weapons');
  await page.keyboard.press('Escape');
  console.log(JSON.stringify(result));
}
if (scenario === 'reputation') {
  // the peoples of the islands: the tab at zero; then real deeds - a delivery, a sale of goods the
  // island needs, a find, a crash on a runway; more deeds reported straight to the rules (a cube world
  // and a dogfight take minutes); the tab after them, the market with a price edge, the levers, a save
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const result = {};
  const names = () =>
    page.evaluate(() =>
      Object.fromEntries(
        window.__fv.game.reputation
          .list()
          .filter((p) => p.points > 0)
          .map((p) => [p.island, `${Math.round(p.points * 10) / 10} ${p.rankName}`]),
      ),
    );
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.fv-toast')].map((n) => n.textContent));
  const tab = async (name) => {
    await page.evaluate(() => window.__fv.game.ui.menu.open('peoples'));
    await page.waitForTimeout(300);
    await shot(name);
    await page.evaluate(() => document.querySelector('.gm-body').scrollTo(0, 99999));
    await page.waitForTimeout(150);
    await shot(name + '-2');
    await page.keyboard.press('Escape');
  };
  // 1. nothing done yet: a stranger everywhere
  await page.evaluate(() => window.__fv.game.ui.menu.open('peoples'));
  await page.waitForTimeout(300);
  result.tabs = await page.evaluate(() => [...document.querySelectorAll('.gm-tab')].map((b) => b.textContent).join(' | '));
  result.cards = await page.evaluate(() => document.querySelectorAll('.gm-people').length);
  result.tabsFit = await page.evaluate(() => {
    const head = document.querySelector('.gm-head').getBoundingClientRect();
    const last = document.querySelector('.gm-close').getBoundingClientRect();
    return last.right <= head.right + 1 && document.querySelector('.gm-tabs').scrollWidth <= document.querySelector('.gm-tabs').clientWidth + 1;
  });
  await page.keyboard.press('Escape');
  await tab('reputation-zero');
  result.start = await names();
  // 2. a real delivery: the mail to Dunes, with some fish from the home market in the hold
  result.fishBought = await page.evaluate(() => {
    const g = window.__fv.game;
    g.missions.coins += 300; // a newcomer has no coins for goods
    g.selectMission('mail-dunes');
    g.placeAt(g.missions.target());
    return g.buyGoods('fish', 40) || 'ok';
  });
  await page.waitForFunction(() => window.__fv.game.missions.phase === 'carrying', null, { timeout: 90000 });
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.reset('runway', 'dunes');
    g.placeAt(g.missions.target());
  });
  await page.waitForFunction(() => window.__fv.game.missions.done['mail-dunes'], null, { timeout: 90000 });
  await page.waitForTimeout(400);
  result.afterDelivery = await names();
  // 3. the market of Dunes: fish is needed there, the note says what the sale did to the name
  await page.keyboard.press('KeyO');
  await page.waitForTimeout(300);
  result.marketLine = await page.evaluate(() => document.querySelector('.gm-edge')?.textContent);
  for (const row of await page.$$('.gm-goods-row')) {
    const name = await row.$eval('span', (n) => n.textContent).catch(() => '');
    if (!name.startsWith('Рыба')) continue;
    const buttons = await row.$$('.gm-btn');
    await buttons[buttons.length - 1].click();
    break;
  }
  await page.waitForTimeout(200);
  result.saleNote = await page.evaluate(() => document.querySelector('.gm-note')?.textContent);
  result.afterSale = await names();
  await shot('reputation-market-stranger');
  await page.keyboard.press('Escape');
  // 4. a real find: the pyramid in the sands of Dunes
  await page.evaluate(() => {
    const g = window.__fv.game;
    const p = g.discoveries.place(g.discoveries.byId.get('pyramid-dunes'), g.sim.t, {});
    g.flyAt(p.north - 80, p.east, p.altitude + 70, 0);
  });
  await page.waitForFunction(() => window.__fv.game.discoveries.found['pyramid-dunes'] !== undefined, null, { timeout: 60000 });
  result.afterFind = await names();
  await page.waitForTimeout(12500); // the card of the find goes away
  // 5. more deeds, reported to the rules the way the game reports them
  await page.evaluate(() => {
    const g = window.__fv.game;
    const r = g.reputation;
    const m = (id) => g.missions.byId.get(id);
    r.worldFinished('dune-ruins', 'dunes');
    r.missionDelivered(m('fire-dunes'), 420);
    r.fireOut(m('fire-dunes').to);
    for (let i = 0; i < 3; i++) r.pirateShot(-5500, -15000, 400);
    r.missionDelivered(m('mail-skyhaven'), 300);
    for (let i = 0; i < 6; i++) r.missionDelivered(m('medicine-frost'), i ? 90 : 180);
    for (let i = 0; i < 6; i++) r.missionDelivered(m('eggs-aerie'), i ? 250 : 500);
    g.reset('runway', 'dunes');
    g._reputeNews();
  });
  await page.waitForTimeout(500);
  result.toasts = await toasts();
  await shot('reputation-toasts');
  result.afterDeeds = await names();
  await tab('reputation-after');
  // 6. the market of Dunes again: the rank gives a price edge, and a purchase really costs less
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyO');
  await page.waitForTimeout(300);
  result.marketLineNow = await page.evaluate(() => document.querySelector('.gm-edge')?.textContent);
  result.purchase = await page.evaluate(() => {
    const g = window.__fv.game;
    const common = Math.ceil(g.economy.cost('dunes', 'spice', 60));
    const before = g.missions.coins;
    const problem = g.buyGoods('spice', 60);
    return { edge: g.economy.edge('dunes'), common, paid: before - g.missions.coins, problem };
  });
  await page.evaluate(() => window.__fv.game.ui.menu.refresh());
  await page.waitForTimeout(150);
  await shot('reputation-market-edge');
  await page.keyboard.press('Escape');
  // 7. a crash on the runway of Dunes: the name falls
  await page.evaluate(() => {
    const g = window.__fv.game;
    const a = g.world.airfield('dunes');
    g.sim.setState({
      north: a.runway.north,
      east: a.runway.east,
      altitude: a.elevation + 30, // dropped from here without speed: the gear does not survive it
      heading: (a.runway.headingDeg * Math.PI) / 180,
      pitch: 0,
      roll: 0,
      u: 0,
      v: 0,
      w: 0,
    });
  });
  await page.waitForFunction(() => window.__fv.game.sim.getState().crashed, null, { timeout: 60000 });
  await page.waitForTimeout(600);
  result.afterCrash = await names();
  result.crashNote = await page.evaluate(
    () => [...document.querySelectorAll('.fv-tip')].map((n) => n.textContent).find((x) => x.includes('Обломки')) || '',
  );
  await shot('reputation-crash');
  await page.evaluate(() => window.__fv.game.reset('runway', 'dunes'));
  // 8. the levers of the developer panel and its buttons
  await page.keyboard.press('F2');
  await page.click('#fv-tab-economy');
  await page.evaluate(() => [...document.querySelectorAll('.fv-dev h4')].find((h) => h.textContent.startsWith('Народы')).scrollIntoView());
  await page.waitForTimeout(400);
  await shot('reputation-panel');
  await page.evaluate(() => [...document.querySelectorAll('.fv-dev button')].find((b) => b.textContent === '+20 везде').click());
  await page.waitForTimeout(300);
  result.afterPlus20 = await names();
  await page.keyboard.press('F2');
  // 9. the saved game keeps the names; a save made before the islands had cultures still loads
  result.saved = await page.evaluate(() => {
    const g = window.__fv.game;
    // (the order of the keys is not a part of the state)
    const sorted = (x) =>
      x && typeof x === 'object'
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map((k) => [k, sorted(x[k])]),
          )
        : x;
    const state = () => JSON.stringify(sorted(g.reputation.serialize()));
    const before = state();
    const problem = g.saveGame('quick');
    g.reputation.reset();
    const load = g.loadGame('quick');
    const same = state() === before;
    const raw = localStorage.getItem('fv.save.quick');
    const old = JSON.parse(raw);
    delete old.reputation;
    localStorage.setItem('fv.save.quick', JSON.stringify(old));
    const loadOld = g.loadGame('quick');
    const zero = g.reputation.list().every((p) => p.points === 0 && p.rank === 'stranger');
    localStorage.setItem('fv.save.quick', raw);
    const back = g.loadGame('quick');
    return { problem, load, same, loadOld, zero, back, again: state() === before };
  });
  console.log(JSON.stringify(result, null, 1));
}
if (scenario === 'dive') {
  // the diving boat: on the surface, at the wreck and at the reef
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const problem = await page.evaluate(() => window.__fv.game.setAircraft('nautilus', { grant: true }));
  const look = (d, p, y) =>
    page.evaluate(
      ([dd, pp, yy]) => {
        const rig = window.__fv.game.rig;
        rig.setMode('orbit');
        rig.orbitDistance = dd;
        rig.orbitPitch = pp;
        rig.orbitYaw = yy;
        rig.chaseInitialised = false;
      },
      [d, p, y],
    );
  await look(14, 0.2, 2.3);
  await page.waitForTimeout(1200);
  await shot('dive-surface');
  const result = { problem };
  for (const [i, name, away, depth] of [
    [0, 'wreck', 46, 26],
    [1, 'reef', 40, 30],
  ]) {
    await page.evaluate(
      ([index, off, deep]) => {
        const g = window.__fv.game;
        const site = g.data.world.diveSites[index];
        g.sim.setState({
          north: site.north - off,
          east: site.east - off * 0.4,
          altitude: -deep,
          heading: 0.38,
          pitch: 0,
          roll: 0,
          u: 0,
          v: 0,
          w: 0,
          rpm: 0,
        });
        g.sim.setControls({ throttle: 0 });
        g.input.setLevers({ throttle: 0 });
      },
      [i, away, depth],
    );
    await look(13, 0.12, -0.5);
    await page.waitForTimeout(1500);
    await shot('dive-' + name);
  }
  // sail and dive with the keyboard from the surface
  await page.evaluate(() => window.__fv.game.reset('water'));
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(5000);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('KeyW');
  Object.assign(
    result,
    await page.evaluate(() => {
      const g = window.__fv.game;
      const s = g.sim.getState();
      return {
        depthAfterKeys: +(-s.position.altitude).toFixed(1),
        speed: +s.groundSpeed.toFixed(1),
        crashed: s.crashed,
        underwater: window.__fv.game.seabed.visible,
        sites: g.diveSites.length,
      };
    }),
  );
  console.log(JSON.stringify(result));
}
if (scenario === 'english' || scenario === 'language') {
  // The game in another language (the address must carry `lang=en`, `lang=uk` ...; the pictures are
  // named lang-<code>-...): the start screen, a hint of
  // the first flight, a toast, every tab of the menu, the key help, the flight with the instruments,
  // the crash card - and the start screen and the flight in Russian, to see that they are as before.
  // Besides the pictures it lists every Russian text left on the screen: in the page and on the canvases.
  await page.waitForFunction(() => window.__fv.worldReady, null, { timeout: 120000 });
  const result = { lang: await page.evaluate(() => document.documentElement.lang), russianLeft: {} };
  const lang = result.lang;
  const prefix = 'lang-' + lang;
  // Russian left on the screen: any Cyrillic letter, or - in Ukrainian - a letter Ukrainian does not have
  const RU = lang === 'uk' ? '[ыэъёЫЭЪЁ]' : '[А-Яа-яЁё]';
  // the texts drawn on the canvases (the instruments, the map of the menu) are remembered as they are drawn
  const watchCanvas = (p) =>
    p.evaluate(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const fillText = proto.fillText;
      window.__drawn = new Set();
      proto.fillText = function (text, ...rest) {
        window.__drawn.add(String(text));
        return fillText.call(this, text, ...rest);
      };
    });
  // what a player can read right now: the visible text of the page and what the canvases have drawn since the last look
  const texts = (p) =>
    p.evaluate(() => {
      const drawn = [...window.__drawn];
      window.__drawn.clear();
      return {
        page: document
          .getElementById('ui')
          .innerText.split('\n')
          .filter((line) => line.trim()),
        canvas: drawn,
      };
    });
  const look = async (stage, p = page) => {
    const seen = await texts(p);
    const left = [...seen.page, ...seen.canvas].filter((line) => new RegExp(RU).test(line));
    if (left.length) result.russianLeft[stage] = left;
    return seen;
  };
  // a page of its own with the start screen (no `autostart`), in the given language
  const startScreen = async (lang, name) => {
    const address = new URL(url);
    address.searchParams.delete('autostart');
    address.searchParams.set('lang', lang);
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await p.goto(address.href, { timeout: 120000 });
    await p.waitForFunction(() => window.__fv?.worldReady, null, { timeout: 120000 });
    await watchCanvas(p);
    await p.waitForTimeout(800);
    await p.screenshot({ path: join(out, name + '.png') });
    const seen = await texts(p);
    await p.close();
    return seen;
  };
  await watchCanvas(page);
  await page.waitForTimeout(300);
  await look('first frames');

  const start = await startScreen(lang, prefix + '-start');
  const startLeft = [...start.page, ...start.canvas].filter((line) => new RegExp(RU).test(line));
  if (startLeft.length) result.russianLeft.start = startLeft;
  result.startButton = start.page.find((line) => /^(fly|лететь)$/i.test(line));

  // standing on the home runway: a hint of the first flight and a toast
  await page.evaluate(() => window.__fv.game.startCoach());
  await page.waitForTimeout(500);
  await shot(prefix + '-coach');
  result.coach = (await look('coach')).page.filter((line) => /step|шаг/i.test(line));
  await page.keyboard.press('Delete');
  await page.keyboard.press('KeyK');
  await page.waitForTimeout(400);
  await shot(prefix + '-toast');
  result.toast = await page.evaluate(() => [...document.querySelectorAll('.fv-toast')].map((n) => n.textContent));
  await look('toast');

  // the menu: every tab; on the market a purchase without coins shows a refusal that comes from the rules
  const tabs = await page.evaluate(() => {
    window.__fv.game.ui.menu.open('map');
    return [...document.querySelectorAll('.gm-tab')].map((n) => n.textContent);
  });
  result.tabs = tabs;
  for (const tab of ['map', 'missions', 'market', 'business', 'peoples', 'finds', 'worlds', 'hangar', 'weapons']) {
    await page.evaluate((id) => window.__fv.game.ui.menu.open(id), tab);
    await page.waitForTimeout(400);
    if (tab === 'market') {
      const button = await page.$('.gm-goods .gm-btn:not([disabled])');
      if (button) await button.click();
      await page.waitForTimeout(200);
      result.marketNote = await page.evaluate(() => document.querySelector('.gm-note')?.textContent);
    }
    await shot(prefix + '-menu-' + tab);
    await look('menu ' + tab);
  }
  // the lower part of the long tabs
  for (const tab of ['market', 'business', 'peoples']) {
    await page.evaluate((id) => window.__fv.game.ui.menu.open(id), tab);
    await page.evaluate(() => {
      const body = document.querySelector('.gm-body');
      body.scrollTop = body.scrollHeight;
    });
    await page.waitForTimeout(300);
    await shot(prefix + '-menu-' + tab + '-2');
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(300);
  await shot(prefix + '-help');
  await look('help');
  await page.keyboard.press('KeyH');

  // in the air: the instruments, the mission block, the small map
  await page.evaluate(() => {
    const g = window.__fv.game;
    g.reset('cruise');
    g.rig.setMode('chase');
  });
  await page.keyboard.press('KeyN');
  await page.waitForTimeout(2500);
  await shot(prefix + '-flight');
  result.hud = (await look('flight')).canvas.filter((line) => /[A-Za-zА-Яа-я]{3}/.test(line)).slice(0, 60);
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(300);
  await shot(prefix + '-paused');
  await look('paused');
  await page.keyboard.press('KeyP');

  // nose down into the island: the crash card
  await page.evaluate(() => {
    window.__fv.game.sim.setState({ north: -600, east: -900, altitude: 260, heading: 1.2, pitch: -0.6, roll: 0, u: 70, v: 0, w: 0 });
  });
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => window.__fv.game.sim.getState().crashed, null, { timeout: 30000 });
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(1500);
  await shot(prefix + '-crash');
  result.crash = await page.evaluate(() => document.querySelector('.fv-crash .fv-card').innerText.split('\n'));
  await look('crash');

  // the same game as it is written, in Russian: the start screen and the flight
  if (lang === 'en') {
    const startRu = await startScreen('ru', 'lang-ru-start');
    result.startButtonRu = startRu.page.find((line) => /^(fly|лететь)$/i.test(line));
    const address = new URL(url);
    address.searchParams.set('lang', 'ru');
    const p = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await p.goto(address.href, { timeout: 120000 });
    await p.waitForFunction(() => window.__fv?.worldReady && window.__fv.game.started, null, { timeout: 120000 });
    await p.evaluate(() => {
      const g = window.__fv.game;
      g.reset('cruise');
      g.rig.setMode('chase');
    });
    await p.keyboard.press('KeyN');
    await p.waitForTimeout(2500);
    await p.screenshot({ path: join(out, 'lang-ru-flight.png') });
    await p.close();
  }
  console.log(JSON.stringify(result, null, 1));
}
const info = await page.evaluate(() => ({
  missions: window.__fv.game.missions && {
    coins: window.__fv.game.missions.coins,
    phase: window.__fv.game.missions.phase,
    tracked: window.__fv.game.missions.tracked,
  },
  stats: window.__fv.game.stats,
  timings: window.__fv.timings,
  state: {
    ias: window.__fv.game.sim.getState().ias,
    alt: window.__fv.game.sim.getState().position.altitude,
    crash: window.__fv.game.sim.getState().crashReason,
  },
}));
console.log(JSON.stringify(info, null, 1));
console.log(errors.length ? 'CONSOLE:\n' + errors.join('\n') : 'no console errors');
await browser.close();
