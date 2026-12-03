// The game: owns the simulation, the world, the renderer, input, instruments and sound, and runs the
// frame loop. Physics advances in fixed steps; the picture is interpolated between two physics states.

import { t, sentences, decimal } from './i18n.js';
import * as THREE from 'three';
import {
  FlightSim,
  Assists,
  settingsForRealism,
  makeSurfaceTable,
  trimSim,
  DT,
  KT,
  SURFACE_GRASS,
  SURFACE_ASPHALT,
  SURFACE_WATER,
} from '../../flight-core/src/index.js';
import {
  Combat,
  AgentRoom,
  MissionSystem,
  Economy,
  Residents,
  residentPlaces,
  Crew,
  Discoveries,
  Reputation,
  Coach,
  Trials,
  VoxelTrial,
  voxelBot,
  DEFAULT_VOXEL_CONFIG,
  quarryLayout,
  mineStep,
  driveTo,
  SeaLife,
  Hangar,
  missionView,
  makeSave,
  applySave,
  saveProblem,
  describeSave,
} from '../../game-core/src/index.js';
import { Recorder } from './recorder.js';
import { ArchipelagoWorld } from './world/archipelago-world.js';
import { ShoreMap, islandThumbnail } from './render/shore-map.js';
import { TerrainRenderer } from './render/terrain.js';
import { createSky, createOcean, createClouds, createStars, createFarBody } from './render/environment.js';
import { createTrees, createAirfieldBuildings, createRunwayLights, createShadow } from './render/objects.js';
import { createSettlement } from './render/settlements.js';
import { createPirates } from './render/pirates.js';
import { createTraders } from './render/traders.js';
import { createGuests } from './render/guests.js';
import { createAgentBridge } from './agents/bridge.js';
import { createSeabed, createDiveSite } from './render/underwater.js';
import { generateSettlements } from './world/settlement-gen.js';
import { createAircraftModel } from './render/aircraft-model.js';
import { createShapeModel } from './render/aircraft-shapes.js';
import { createMissionMarker, createGateRings, createFire, createDropEffect } from './render/markers.js';
import { createCarriers } from './render/carriers.js';
import { createQuarrySite, createTruckModel, ORE_COLOR } from './render/quarry.js';
import { createSecretsView } from './render/secrets.js';
import { createFireworks, createAurora } from './render/nightlife.js';
import { createVoxelView, createTrialGate } from './render/voxel.js';
import { createWaterfall } from './render/waterfall.js';
import { createPort } from './render/port.js';
import { createWreckFire } from './render/wreck-fire.js';
import { createSmokeTrail } from './render/smoke-trail.js';
import { createIslandLife } from './render/life.js';
import { generateHerds, generateFarms } from './world/life-gen.js';
import { createSeaLifeView } from './render/sealife.js';
import { traceWaterfall } from './world/waterfall-gen.js';
import { waveHeight } from './world/waves.js';
import { CameraRig, CAMERA_MODES, CAMERA_NAMES } from './render/cameras.js';
import { globals, setLight, setSun, sun, DEFAULT_LIGHT, LIGHTS, DAY_ORDER, DAY_SHARE, textures, loadTextures } from './render/common.js';
import { bakeLight } from './world/terrain-gen.js';
import { createPost, DEFAULT_GLOW } from './render/post.js';
import { Input, DEFAULT_INPUT_SETTINGS } from './input/input.js';
import { Hud } from './ui/hud.js';
import { GameAudio } from './audio/audio.js';
import { Soundtrack } from './audio/soundtrack.js';

const MAX_STEPS_PER_FRAME = 16;
const SAVE_SLOTS = ['quick', 'auto'];
const QUIET = {
  rpm: 0,
  controls: { throttle: 0 },
  crashed: true,
  stallWarning: false,
  verticalSpeed: 0,
  onGround: true,
  wheelsOnGround: 0,
  tas: 0,
  groundSpeed: 0,
};
const TRUCK_SEEN = 3000; // m: the trucks of the quarries are drawn this near to the camera
const SAVE_KEY = (slot) => 'fv.save.' + slot;
const TRUCK_KEYS = new Set(['KeyJ', 'KeyG', 'KeyO', 'KeyI', 'KeyH', 'KeyP', 'KeyK', 'KeyZ', 'F2']);

const CRASH_TEXT = {
  hard_landing: t('Слишком жёсткая посадка'),
  structure_strike: t('Удар о землю крылом, хвостом или фюзеляжем'),
  prop_strike: t('Винт задел землю'),
  gear_collapse: t('Шасси не выдержало удара'),
  water: t('Приводнение: этот самолёт на воду не садится'),
  overstress: t('Перегрузка разрушила самолёт'),
};

export class Game {
  constructor({ canvas, hudCanvas, data, ui }) {
    this.data = data;
    this.ui = ui;
    this.canvas = canvas;
    this.paused = false;
    this.started = false;
    this.timeScale = 1;
    this.accumulator = 0;
    this.lastFrame = 0;
    this.frameId = 0;
    this.listeners = { frame: [], step: [], reset: [], aircraft: [], save: [], coach: [] };
    this.realism = Number(localStorage.getItem('fv.realism') ?? 35);
    // the aircraft file currently flown, with the bought upgrades (the dev panel edits a copy of it);
    // which one it is, is decided by the hangar once the world is built
    this.aircraftJson = data.aircraftList[0];
    this.aircraftId = this.aircraftJson.id;
    this.settings = null; // resolved assist, core and input settings
    this.stats = { fps: 0, frameMs: 0, physicsMs: 0, renderMs: 0, drawCalls: 0, triangles: 0, steps: 0, pixelRatio: 1, memoryMB: 0, chunks: 0 };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
    THREE.ColorManagement.enabled = false;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.pixelRatio = this.maxPixelRatio;
    this.dynamicResolution = true;
    this.glow = { ...DEFAULT_GLOW }; // the glow of bright things; levers in the developer panel
    this.post = null; // made at the first frame that needs it
    this.textures = textures; // pictures shared by the materials; the lever of the ground structure is here
    loadTextures('textures/', Math.min(4, this.renderer.capabilities.getMaxAnisotropy()));
    this.renderer.info.autoReset = false; // the frame counts its draw calls itself (the glow adds passes)
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 1.2, 95000);
    this.camera.layers.enable(1); // layer 1: what the glow pass skips

    this.inputSettings = structuredClone(DEFAULT_INPUT_SETTINGS);
    this.input = new Input(canvas, this.inputSettings);
    // in a cube world a click takes the mouse for looking around
    canvas.addEventListener('click', () => {
      if (this.trial && !this.trial.bot) canvas.requestPointerLock?.();
    });
    this.hud = new Hud(hudCanvas);
    this.audio = new GameAudio();
    this.soundtrack = new Soundtrack(this.audio, data.audio || {});
    this._sound = {};
    this.light = data.world.light || DEFAULT_LIGHT; // the time of day: 'morning' | 'day' | 'evening' | 'night'
    setLight(this.light);
    // the day goes round by itself: minutes for a whole day (0 - the time stands still), seconds for one change
    this.dayCycle = { minutes: 24, fadeSeconds: 40 };
    this._dayTime = 0; // seconds since the current time of day began
    this._fade = null; // { from, to, t, seconds, baked } while one time of day turns into the next
    this.runwayLights = []; // switched on at dusk

    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.prevPosition = new THREE.Vector3();
    this.prevQuaternion = new THREE.Quaternion();
    this.currPosition = new THREE.Vector3();
    this.currQuaternion = new THREE.Quaternion();
    this._surf = { height: 0, type: 0 };

    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this._onVisibility());
  }

  on(event, fn) {
    this.listeners[event].push(fn);
  }

  _emit(event, arg) {
    const list = this.listeners[event];
    for (let i = 0; i < list.length; i++) list[i](arg);
  }

  // Builds the world around the first (home) island and compiles every shader before the first frame.
  build(island, terrain) {
    const { data } = this;
    this.world = new ArchipelagoWorld(data.world);
    this.airfieldId = this.world.airfields[0].id;
    this.missions = new MissionSystem(data.missions, this.world.airfields);
    this.hangar = new Hangar(data.shop, data.aircraftList, this.missions);
    this.combat = new Combat({}, data.shop.weapons || []);
    this.economy = new Economy(data.economy, this.missions);
    // the residents who trade on their own: their deals move the same prices
    this.residents = new Residents(data.residents || { traders: [] }, this.economy, residentPlaces(data.world, data.economy));
    this._ground = (north, east, altitude) => this.world.heightAt(north, east, altitude);
    this.sealife = new SeaLife(data.sealife || { fish: [] });
    this.seaView = createSeaLifeView();
    this.scene.add(this.seaView.group);
    this._sea = {};
    this._line = { out: false, bite: false, north: 0, east: 0 };
    // every quarry of the player has a truck; a hired driver or the player works with it
    this.crew = new Crew(this.economy, data.world.islands);
    // outside AI agents as guests of this world: traders with their own accounts in the same economy.
    // They come in through a bridge, and only when the player lets them (letAgentsIn).
    this.guests = new AgentRoom(
      { economy: data.economy, residents: data.residents || { traders: [] }, world: data.world },
      {},
      { economy: this.economy, residents: this.residents, crew: this.crew },
    );
    this.agentBridge = this.agentBridge || null; // (the door may have been opened before the world was built)
    this.truck = null; // the truck the player drives now (it belongs to the crew)
    // the hints of the first flight (app.js decides whether this player still needs them)
    this.coach = new Coach();
    this._coachView = {};
    // the worlds made of cubes: games inside the game, entered through the gates beside some airfields
    this.trials = new Trials(data.trials || { trials: [] }, this.missions);
    this.voxelConfig = { ...DEFAULT_VOXEL_CONFIG }; // the levers of the walker, shared by every level
    this.trial = null; // { def, game, view, yaw, pitch, bot, result } while the player is in a cube world
    this.trialBot = false; // developer lever: the bot that knows the way plays
    this.trialGates = []; // { id, group, update } beside the airfields
    this._gateSaid = '';
    this._gateTime = 0;
    // the hidden things of the world and the journal of what has been found
    this.discoveries = new Discoveries(data.secrets || { secrets: [] }, this.missions);
    this.discoveries.ground = (secret, north, east) =>
      secret.on === 'seabed' ? this.world.seabed(north, east) : this.world.heightAt(north, east, secret.altitude + 300);
    this.secretView = createSecretsView(this.discoveries.secrets);
    // the peoples of the islands and the name the player has made among them; a good name gives a
    // price edge at their market and a bonus for the missions that start with them
    this.reputation = new Reputation(data.cultures || { cultures: [] }, data.world, data.economy, this.missions);
    this.economy.priceEdge = (market) => this.reputation.edge(market);
    this.missions.bonus = (mission) => this.reputation.missionBonus(mission);
    this.reputeNote = ''; // what the last deed did to a name, for the note of the menu (toasts are behind it)
    this.scene.add(this.secretView.group);
    // what the world gives back for the finds: fireworks over the nearest town and the northern lights, by night
    this.fireworks = createFireworks();
    this.aurora = createAurora();
    this.scene.add(this.fireworks.points, this.aurora.group);
    this._party = { north: 0, east: 0, altitude: 0 };
    this._craft = {};
    this._senseTime = 0;
    this._waveAt = (north, east) => waveHeight(north, east, this.sim.t);
    this.driving = null; // { id, quarry, layout, site, hint } while the player drives the quarry truck
    this.quarrySites = new Map(); // quarry id -> { quarry, layout, site, hint, shown }
    this.waterfalls = []; // { name, group, falls, centre }
    this.life = []; // deer, farms, people of every island: { group, centre, update, reach }
    // piers of the markets by the sea: boats and seaplanes trade there
    this.ports = (data.economy.markets || []).filter((m) => m.port).map((m) => ({ market: m, ...createPort(m.port) }));
    for (const port of this.ports) this.scene.add(port.group);
    this._truckView = { time: 0, heading: 0, distance: 15, wheel: 0 }; // the camera behind the truck the player drives
    this._mine = {};
    this._devUnlock();
    this.aircraftJson = this.hangar.aircraftJson();
    this.aircraftId = this.aircraftJson.id;
    this.kit = this.hangar.kit();
    this.sim = new FlightSim({
      aircraft: this.aircraftJson,
      surfaces: makeSurfaceTable(data.surfaces),
      world: this.world,
      seed: 20261116,
    });
    this.assists = new Assists(this.sim);
    this.assists.setRunways(this.world.airfields.map((a) => a.runway));
    this.recorder = new Recorder();
    this.worldReady = false; // set once every island is built: only then a saved game can be loaded
    this.setRealism(this.realism);

    this.islands = []; // { def, renderer, trees }
    this.towers = []; // { position, north, east }
    this.settlements = []; // drawn villages and towns
    this.map = { islands: [], airfields: this.world.airfields, towns: [] };
    this.shoreMap = new ShoreMap(data.world);
    this.sky = createSky();
    this.ocean = createOcean(this.shoreMap);
    this.clouds = createClouds();
    this.stars = createStars();
    // under the sea: the floor, and the places worth diving to (drawn only from below the surface)
    this.seabed = createSeabed();
    this.diveSites = (data.world.diveSites || []).map((site) => createDiveSite(site, (north, east) => this.world.seabed(north, east)));
    this.scene.add(this.seabed);
    for (const site of this.diveSites) this.scene.add(site.group);
    this.farBodies = []; // round bodies shown as a plain ball from far away (the Moon)
    this.shadow = createShadow();
    this.marker = createMissionMarker();
    this.gates = createGateRings();
    this.fire = createFire();
    // a crashed craft burns
    this.wreckFire = createWreckFire();
    this.scene.add(this.wreckFire.group);
    this._wreck = { x: 0, y: 0, z: 0, strength: 1 };
    // a craft hit by pirates smokes in the air
    this.smokeTrail = createSmokeTrail();
    this.scene.add(this.smokeTrail.group);
    this._hitAt = -1e9; // wall clock of the last hit, ms
    this.dropEffect = createDropEffect();
    const shape = (id) => data.aircraftList.find((a) => a.id === id);
    this.pirateView = createPirates(shape('swift'), { boat: shape('gull'), rocket: shape('comet') });
    this.scene.add(this.pirateView.group);
    this.traderView = createTraders(
      this.residents.defs,
      data.aircraftList.find((a) => a.id === 'mule') || data.aircraftList[0],
      this.residents.places,
    );
    this._traderWorld = { ready: false, cruiseHeight: 0 };
    this.guestView = createGuests(data.aircraftList.find((a) => a.id === 'mule'));
    this.scene.add(this.guestView.group);
    this._guestHeight = (north, east) => this.world.heightAt(north, east, 6000);
    this.scene.add(this.traderView.group);
    this.carriers = createCarriers();
    this.land = new THREE.Group();
    this.scene.add(
      this.sky,
      this.stars,
      this.land,
      this.ocean,
      this.shadow,
      this.carriers.group,
      this.fire.group,
      this.dropEffect.group,
      this.clouds,
      this.marker.group,
      this.gates.group,
    );
    this._setModel(this.aircraftJson);
    this._frustum = new THREE.Frustum();
    this._viewProjection = new THREE.Matrix4();
    this.addIsland(island, terrain, false);
    this.rig = new CameraRig(this.camera, this.model.eye, this.towers[0].position);

    this.reset('runway');
    this._syncPose(1);
    this.rig.update(this.position, this.quaternion, this.sim.getState().heading, 0, 0, 0, 0.016);
    this._updateLand();
    // show every part once so that all shader variants are compiled now, not in flight
    this.model.setCockpitView(true);
    this.renderer.compile(this.scene, this.camera);
    this.model.setCockpitView(false);
    this.renderer.compile(this.scene, this.camera);
  }

  // Another time of day: the sun, the sky and the haze change at once; the shadows of the land are
  // worked out again, one island after another, so that the game does not freeze.
  // seconds: 0 - at once; more - the light turns into the new one gradually (the day going round).
  setTimeOfDay(name, seconds = 0) {
    if (!LIGHTS[name]) return;
    const to = LIGHTS[name];
    this._dayTime = 0;
    if (!(seconds > 0)) {
      this.light = name;
      this._fade = null;
      setLight(name);
      this.rebakeLight();
      return;
    }
    this._fade = {
      from: { elevationDeg: sun.elevationDeg, azimuthDeg: sun.azimuthDeg, night: sun.night, haze: globals.uFogDensity.value },
      to,
      t: 0,
      seconds,
      baked: null,
      applied: false,
    };
    this.light = name;
    // the shadows of the new light are worked out meanwhile and laid in the middle of the change
    this.rebakeLight({ elevationDeg: to.elevationDeg, azimuthDeg: to.azimuthDeg }, (results) => {
      if (this._fade) this._fade.baked = results;
      else for (const r of results) this.setIslandLight(r.id, r.data);
    });
  }

  // The day going round, and one time of day turning into the next.
  _updateDay(dt) {
    const fade = this._fade;
    if (fade) {
      fade.t = Math.min(fade.seconds, fade.t + dt);
      let k = fade.t / fade.seconds;
      k = k * k * (3 - 2 * k);
      const { from, to } = fade;
      const toNight = to.night ? 1 : 0;
      globals.uFogDensity.value = from.haze + (to.haze - from.haze) * k;
      if (from.night < 0.5 && !toNight) {
        // from one hour of the day to another: the sun simply moves across the sky
        let turn = to.azimuthDeg - from.azimuthDeg;
        if (turn > 180) turn -= 360;
        if (turn < -180) turn += 360;
        setSun(from.elevationDeg + (to.elevationDeg - from.elevationDeg) * k, from.azimuthDeg + turn * k, 0, 1);
      } else if (k < 0.5) {
        // the old light goes down and out ...
        const h = k * 2;
        setSun(from.elevationDeg + (3 - from.elevationDeg) * h, from.azimuthDeg, from.night + (0.6 - from.night) * h, 1 - h);
      } else {
        // ... and the new one comes up
        const h = (k - 0.5) * 2;
        setSun(toNight ? to.elevationDeg : 3 + (to.elevationDeg - 3) * h, to.azimuthDeg, 0.6 + (toNight - 0.6) * h, h);
      }
      if (!fade.applied && fade.baked && k >= 0.5) {
        fade.applied = true;
        for (const r of fade.baked) this.setIslandLight(r.id, r.data);
      }
      if (fade.t >= fade.seconds) {
        if (fade.baked && !fade.applied) for (const r of fade.baked) this.setIslandLight(r.id, r.data);
        const late = !fade.baked;
        this._fade = null;
        setLight(this.light);
        if (late) this.rebakeLight();
      }
      return;
    }
    const total = this.dayCycle.minutes * 60;
    if (!(total > 0)) return;
    this._dayTime += dt;
    if (this._dayTime >= total * DAY_SHARE[this.light]) {
      const next = DAY_ORDER[(DAY_ORDER.indexOf(this.light) + 1) % DAY_ORDER.length];
      this.setTimeOfDay(next, Math.min(this.dayCycle.fadeSeconds, total * DAY_SHARE[next] * 0.5));
    }
  }

  // The shadows for a light (the sun as it stands now if not given). They are worked out off the main
  // thread; done(results) gets [{ id, data }] instead of them being laid at once.
  rebakeLight(light = { elevationDeg: sun.elevationDeg, azimuthDeg: sun.azimuthDeg }, done = null) {
    const run = (this._bakeRun = (this._bakeRun || 0) + 1);
    const islands = this.islands.slice();
    const results = [];
    const finish = (id, data) => {
      if (run !== this._bakeRun) return; // a newer request took over
      if (!done) this.setIslandLight(id, data);
      results.push({ id, data });
      if (done && results.length === islands.length) done(results);
    };
    if (!this._lightWorker && this._lightWorker !== false) {
      try {
        this._lightWorker = new Worker(new URL('./light-worker.js', import.meta.url), { type: 'module' });
        this._lightWorker.onmessage = (event) => this._bakeDone?.(event.data);
        this._lightWorker.onerror = () => (this._lightWorker = false);
      } catch {
        this._lightWorker = false; // no workers here: the main thread does it, an island at a time
      }
    }
    if (this._lightWorker) {
      this._bakeDone = (message) => message.run === run && finish(message.id, message.data);
      for (const island of islands) {
        const t = island.terrain;
        const copy = { grid: t.grid, size: t.size, heights: t.heights.slice(), trees: t.trees.slice() };
        this._lightWorker.postMessage({ id: island.def.id, run, terrain: copy, sun: light }, [copy.heights.buffer, copy.trees.buffer]);
      }
      return;
    }
    const next = (i) => {
      if (run !== this._bakeRun || i >= islands.length) return;
      finish(islands[i].def.id, bakeLight(islands[i].terrain, light));
      setTimeout(() => next(i + 1), 30);
    };
    next(0);
  }

  // The baked light of an island (shadows of its mountains): it comes after the island itself.
  setIslandLight(id, data) {
    const island = this.islands.find((x) => x.def.id === id);
    if (island) island.renderer.setLight(data);
  }

  // Adds a generated island to the world: physics, picture, trees, airfield buildings, maps.
  addIsland(def, terrain, compile = true) {
    this.world.addIsland(def, terrain);
    this.shoreMap.addIsland(def, terrain);
    const renderer = new TerrainRenderer(def, terrain);
    // villages and towns: no trees between the houses
    const towns = generateSettlements(def, terrain).map((gen) => createSettlement(gen, def));
    const clearings = (def.settlements ? generateSettlements(def, terrain) : []).map((gen) => ({
      north: gen.north,
      east: gen.east,
      radius: gen.radius * 1.05,
    }));
    // quarries: no trees on the worked ground
    const quarries = (this.data.economy?.quarries || []).filter((q) => q.island === def.id && q.site);
    for (const q of quarries) clearings.push({ north: q.site.north, east: q.site.east, radius: quarryLayout(q, def).radius + 8 });
    // deer on the meadows, farms near the towns (no trees on a field)
    const herds = generateHerds(def, terrain);
    const farms = generateFarms(def, terrain);
    for (const farm of farms) clearings.push({ north: farm.north, east: farm.east, radius: 105 });
    // The forest of the first island is planted a moment after the scene is up: sixty thousand trees
    // take a third of a second, and the start screen should not wait for them.
    const trees = new THREE.Group();
    trees.userData.count = 0;
    trees.userData.update = () => {};
    const plant = () => {
      const forest = createTrees(terrain.trees, def, clearings);
      forest.traverse((o) => o.layers.set(1)); // not drawn in the glow pass (see render/post.js)
      trees.add(forest);
      trees.userData.count = forest.userData.count;
      trees.userData.update = forest.userData.update;
      this.stats.trees = (this.stats.trees || 0) + forest.userData.count;
    };
    if (this.islands.length === 0) setTimeout(plant, 60);
    else plant();
    this.land.add(renderer.group, trees);
    if (herds.length || farms.length) {
      const top = (def.altitude || 0) + 400;
      const life = createIslandLife(herds, farms, def, (north, east) => this.world.heightAt(north, east, top));
      life.reach = def.size * 0.75 + 2500;
      life.herds = herds;
      life.farms = farms;
      life.island = def;
      life.islandCentre = new THREE.Vector3(def.east, def.altitude || 0, -def.north);
      life.group.traverse((o) => o.layers.set(1));
      this.land.add(life.group);
      this.life.push(life);
      this.stats.deer = (this.stats.deer || 0) + life.counts.deer;
      this.stats.farms = (this.stats.farms || 0) + life.counts.farms;
    }
    // streams and waterfalls: the water finds its own way down from every spring of the world file
    for (const spring of def.waterfalls || []) {
      const stream = traceWaterfall(terrain, spring);
      if (!stream) continue;
      const fall = createWaterfall(stream, def, spring.width || 14);
      fall.name = spring.name;
      this.land.add(fall.group);
      this.waterfalls.push(fall);
    }
    for (const q of quarries) {
      const layout = quarryLayout(q, def);
      const hint = (def.altitude || 0) + 400; // "from above": the top surface of the island
      const site = createQuarrySite(q, layout, (north, east) => this.world.heightAt(north, east, hint));
      this.land.add(site.group);
      this.quarrySites.set(q.id, { id: q.id, quarry: q, layout, site, hint, shown: '' });
    }
    for (const town of towns) {
      this.land.add(town.group);
      this.settlements.push(town);
    }
    this.map.towns.push(...towns.map((town) => ({ name: town.name, north: -town.centre.z, east: town.centre.x })));
    this.islands.push({ def, renderer, trees, terrain });
    for (const airfield of this.world.airfields) {
      if (airfield.islandId !== def.id) continue;
      const buildings = createAirfieldBuildings(airfield, this.world);
      this.land.add(buildings);
      this.towers.push({ position: buildings.userData.tower, north: airfield.runway.north, east: airfield.runway.east });
      const lights = createRunwayLights(airfield, this.world);
      this.land.add(lights);
      this.runwayLights.push(lights);
      // the gate of a cube world stands on the side of the buildings, further along the runway
      for (const trial of this.trials.defs) {
        if (trial.airfield !== airfield.id) continue;
        const rw = airfield.runway;
        const course = (rw.headingDeg * Math.PI) / 180;
        const big = rw.length >= 900;
        const along = big ? -80 : 55;
        const right = rw.width / 2 + (big ? 150 : 45);
        const north = rw.north + Math.cos(course) * along - Math.sin(course) * right;
        const east = rw.east + Math.sin(course) * along + Math.cos(course) * right;
        const gate = createTrialGate(trial.theme);
        gate.group.position.set(east, this.world.heightAt(north, east, airfield.elevation + 60) + 2.4, -north);
        gate.group.rotation.y = Math.PI / 2 - course;
        this.land.add(gate.group);
        this.trialGates.push({ id: trial.id, north, east, ...gate });
      }
    }
    this.map.islands.push({
      name: def.name,
      north: def.north,
      east: def.east,
      size: def.size,
      floating: def.type === 'floating',
      altitude: def.altitude || 0,
      thumbnail: islandThumbnail(terrain),
    });
    if (def.look === 'moon') {
      const ball = createFarBody(def.size * 0.46);
      ball.position.set(def.east, def.altitude || 0, -def.north);
      this.scene.add(ball);
      this.farBodies.push(ball);
    }
    this.stats.islands = this.islands.length;
    if (compile) this.renderer.compile(this.scene, this.camera);
  }

  // Chooses what to draw of every island for the current camera.
  _updateLand() {
    this._viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._viewProjection);
    let chunks = 0;
    for (let i = 0; i < this.islands.length; i++) {
      const island = this.islands[i];
      island.renderer.update(this.camera, this._frustum);
      chunks += island.renderer.visibleChunks;
      // trees are too small to see from far away
      island.trees.visible = island.renderer.distance < island.def.size * 0.71 + 7000;
      // near cells of the forest are solid trees, far ones flat cards
      if (island.trees.visible) island.trees.userData.update(this.camera);
    }
    this.stats.chunks = chunks;
  }

  // Switches to another aircraft file and puts it on the runway.
  // `grant` (developer panel) gives the craft for free.
  setAircraft(id, { grant = false } = {}) {
    if (!this.data.aircraftList.some((a) => a.id === id)) return t('такого аппарата нет');
    if (grant && !this.hangar.owns(id)) this.hangar.owned[id] = { levels: {} };
    const problem = this.hangar.select(id);
    if (problem) return problem;
    this._useAircraft(this.hangar.aircraftJson(id));
    // the hangar is at the nearest airfield
    const s = this.sim.getState();
    if (this.started) this.airfieldId = this.world.nearestAirfield(s.position.north, s.position.east).id;
    this.reset('runway');
    if (!this.started) this.preview();
    return '';
  }

  // Makes the simulation, the picture and the mission rules use this aircraft file.
  _useAircraft(json) {
    this.aircraftJson = json;
    this.aircraftId = json.id;
    this.kit = this.hangar.kit(json.id);
    this.missions.setKit(this.kit);
    this.sim.setAircraft(json);
    this._setModel(json);
    this._emit('aircraft', json);
  }

  // The picture of the craft: built by code from the `visual` section of its file.
  _setModel(json) {
    const kind = json.visual?.kind || 'classic';
    if (this.modelKind !== kind + ':' + json.id) {
      const next = this._buildModel(json);
      if (this.model) {
        this.scene.remove(this.model.root);
        next.root.position.copy(this.model.root.position);
        next.root.quaternion.copy(this.model.root.quaternion);
      }
      this.model = next;
      this.modelKind = kind + ':' + json.id;
      this.scene.add(this.model.root);
      if (this.rig) this.rig.eye = this.model.eye;
      this.renderer.compile(this.scene, this.camera);
    }
    if (this.rig) {
      // the camera stands off by the size of the craft
      this.rig.chaseScale = Math.max(1, (json.visual?.length || 0) / 7.5);
    }
    this.model.setFloats(this.sim.ac.hasFloats);
  }

  _buildModel(json) {
    return createShapeModel(json) || createAircraftModel();
  }

  // ----- the hangar: buying and changing craft, upgrades -----

  // Development mode (see app.js): every craft and gun is owned, and there are coins for upgrades.
  _devUnlock() {
    const dev = this.data.dev;
    if (!dev || !dev.unlockAll) return;
    for (const a of this.data.aircraftList) if (!this.hangar.owns(a.id)) this.hangar.owned[a.id] = { levels: {} };
    for (const w of this.hangar.guns) this.hangar.weapons[w.id] = true;
    if (!this.hangar.weapon && this.hangar.guns.length) this.hangar.weapon = this.hangar.guns[0].id;
    if (this.missions.coins < dev.coins) this.missions.coins = dev.coins;
    this.missions.config.unlockAll = true;
  }

  // Whether the craft may be changed now: '' or the reason why not.
  hangarLocked() {
    if (!this.started) return '';
    const s = this.sim.getState();
    if (s.crashed) return '';
    const parked = ((s.floatsInWater || 0) >= 6 || s.wheelsOnGround >= 3) && s.groundSpeed < 2;
    return parked ? '' : t('сначала сядь и остановись');
  }

  buyAircraft(id) {
    return this.hangar.buy(id);
  }

  buyUpgrade(upgradeId) {
    const problem = this.hangar.buyUpgrade(this.aircraftId, upgradeId);
    if (problem) return problem;
    // the same aircraft with new numbers: nothing moves
    this.aircraftJson = this.hangar.aircraftJson();
    this.kit = this.hangar.kit();
    this.missions.setKit(this.kit);
    this.sim.setAircraft(this.aircraftJson);
    this._emit('aircraft', this.aircraftJson);
    return '';
  }

  chooseAircraft(id) {
    const locked = this.hangarLocked();
    if (locked) return locked;
    if (this.missions.payload() > 0) {
      this._cargoGone();
      this.missions.abandon();
    }
    return this.setAircraft(id);
  }

  // Sets every assist from the master realism value (0 = arcade, 100 = no help at all).
  setRealism(realism) {
    this.realism = realism;
    try {
      localStorage.setItem('fv.realism', String(realism));
    } catch {
      // storage may be unavailable (private mode): the setting simply is not remembered
    }
    this.applySettings(settingsForRealism(this.data.presets, realism));
  }

  // Applies a full settings object { assists, sim, input }; used by presets and by the dev panel.
  applySettings(settings) {
    this.settings = {
      realism: settings.realism ?? this.realism,
      assists: { ...settings.assists },
      sim: { ...settings.sim },
      input: { ...settings.input },
    };
    this.assists.setSettings(this.settings.assists);
    Object.assign(this.sim.config, this.settings.sim);
    this.inputSettings.sensitivity = this.settings.input.sensitivity;
    this.inputSettings.expo = this.settings.input.expo;
  }

  // ----- flight recorder -----
  startRecording() {
    this.recorder.begin({
      sim: this.sim.serialize(),
      assists: this.assists.serialize(),
      settings: structuredClone(this.settings),
      aircraft: structuredClone(this.sim.ac.json),
    });
  }

  stopRecording() {
    this.recorder.stop();
  }

  playRecording() {
    const start = this.recorder.play();
    if (!start) return false;
    this.sim.setAircraft(start.aircraft);
    this._setModel(start.aircraft);
    this.applySettings(start.settings);
    this.sim.restore(start.sim);
    this.assists.restore(start.assists);
    this.accumulator = 0;
    this._capture(this.currPosition, this.currQuaternion);
    this.prevPosition.copy(this.currPosition);
    this.prevQuaternion.copy(this.currQuaternion);
    this.rig.chaseInitialised = false;
    this.paused = false;
    this.ui.hideCrash();
    return true;
  }

  // Draws one frame without advancing time (the picture behind the start screen).
  preview() {
    this.model.root.position.copy(this.position);
    this.model.root.quaternion.copy(this.quaternion);
    this.model.update(this.sim.getState(), 0);
    this.sky.position.copy(this.camera.position);
    this.ocean.userData.follow(this.camera);
    this.clouds.userData.follow(this.camera);
    this._updateLand();
    this._render();
  }

  // Places the aircraft: 'runway' (standing on the threshold), 'final' / 'short_final' (on the
  // approach), 'cruise' (level flight above the airfield) - all relative to an airfield of the
  // archipelago - or 'water' (floating on the sea near the home island).
  reset(where = 'runway', airfieldId = this.airfieldId, { dropCargo = false } = {}) {
    const sim = this.sim;
    const airfield = this.world.airfield(airfieldId);
    this.airfieldId = airfield.id;
    const rw = airfield.runway;
    const course = (rw.headingDeg * Math.PI) / 180;
    const elevation = airfield.elevation;
    const stand = sim.ac.json.geometry.standHeight ?? 1.27;
    const speeds = sim.ac.json.speeds || { approach: 65 * KT, cruise: 100 * KT };
    const along = (d) => ({ north: rw.north + Math.cos(course) * d, east: rw.east + Math.sin(course) * d });
    if (sim.ac.hull) where = 'water'; // a boat starts afloat, wherever it was sent
    if (where === 'water' && !sim.ac.hasFloats && !sim.ac.hull) where = 'runway'; // only an amphibian can start afloat
    if (dropCargo) {
      this._cargoGone();
      this.missions.abandon();
    }
    this.combat.recover();
    sim.payload = this._payload();
    sim.reset();
    this.assists.reset();
    if (this.recorder.mode === 'playing') this.recorder.stop();
    this.input.centre();
    if (where === 'runway' || where === 'water') {
      const afloat = where === 'water';
      const p = afloat ? { north: -4600, east: -300 } : along(-rw.length / 2 + 30);
      this._stand(p.north, p.east, afloat ? Math.PI / 2 : course, sim.ac.hull ? -0.6 : afloat ? stand - 0.25 : elevation + stand + 0.05);
    } else {
      const final = where === 'final' || where === 'short_final';
      const distance = where === 'final' ? 3000 : where === 'short_final' ? 1000 : 0;
      const p = final ? along(-rw.length / 2 - distance) : { north: rw.north + 1500, east: rw.east };
      const height = where === 'final' ? 300 : where === 'short_final' ? 80 : 1000;
      if (sim.ac.rotor) {
        // a helicopter needs no trim solution: it is simply put into a hover
        sim.setState({
          ...p,
          altitude: elevation + height,
          heading: final ? course : course + Math.PI,
          pitch: 0,
          roll: 0,
          u: 0,
          v: 0,
          w: 0,
          rpm: 400,
        });
        sim.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0.56, flaps: 0, parkingBrake: 0, brakeLeft: 0, brakeRight: 0, trim: 0 });
        sim.snapControls();
        this.input.setLevers({ throttle: 0.5, flaps: 0, parkingBrake: 0, trim: 0 });
        this._placed(where);
        return;
      }
      const t = trimSim(sim, {
        ...p,
        altitude: elevation + height,
        cas: final ? speeds.approach * 1.05 : speeds.cruise,
        flaps: final ? 2 : 0,
        heading: final ? course : course + Math.PI,
        gamma: final ? -0.055 : 0,
      });
      this.input.setLevers({ throttle: t.throttle, flaps: final ? 2 : 0, parkingBrake: 0, trim: sim.cTrim });
      sim.setControls({ parkingBrake: 0, throttle: t.throttle });
    }
    this._placed(where);
  }

  // Puts the aircraft down at a mission point (a place on a runway or on the water), standing still.
  placeAt(point) {
    const sim = this.sim;
    if (point.water ? !sim.ac.hasFloats && !sim.ac.hull : !!sim.ac.hull) return false;
    const stand = sim.ac.json.geometry.standHeight ?? 1.27;
    sim.payload = this._payload();
    sim.reset();
    this.assists.reset();
    if (this.recorder.mode === 'playing') this.recorder.stop();
    this.input.centre();
    this._stand(point.north, point.east, point.heading, sim.ac.hull ? -0.6 : point.water ? stand - 0.25 : this._pointHeight(point) + stand + 0.05);
    this._placed('point');
    return true;
  }

  // Puts the craft into level flight at a point of the world (a developer tool, the screenshots).
  flyAt(north, east, altitude, heading = 0) {
    const sim = this.sim;
    if (sim.ac.hull) return false;
    sim.payload = this._payload();
    sim.reset();
    this.assists.reset();
    if (this.recorder.mode === 'playing') this.recorder.stop();
    this.input.centre();
    if (sim.ac.rotor) {
      sim.setState({ north, east, altitude, heading, pitch: 0, roll: 0, u: 0, v: 0, w: 0, rpm: 400 });
      sim.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0.56, flaps: 0, parkingBrake: 0, brakeLeft: 0, brakeRight: 0, trim: 0 });
      sim.snapControls();
      this.input.setLevers({ throttle: 0.5, flaps: 0, parkingBrake: 0, trim: 0 });
    } else {
      const speeds = sim.ac.json.speeds || { cruise: 100 * KT };
      const t = trimSim(sim, { north, east, altitude, cas: speeds.cruise, flaps: 0, heading, gamma: 0 });
      this.input.setLevers({ throttle: t.throttle, flaps: 0, parkingBrake: 0, trim: sim.cTrim });
      sim.setControls({ parkingBrake: 0, throttle: t.throttle });
    }
    this._placed('cruise');
    return true;
  }

  // The aircraft standing still with the parking brake set (on the ground or afloat).
  _stand(north, east, heading, altitude) {
    const sim = this.sim;
    sim.setState({ north, east, altitude, heading, pitch: 0.03, roll: 0, u: 0, v: 0, w: 0, rpm: 700 });
    sim.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, parkingBrake: 1, brakeLeft: 0, brakeRight: 0, trim: 0 });
    sim.snapControls();
    sim.advance(2.5);
    this.input.setLevers({ throttle: 0, flaps: 0, parkingBrake: 1, trim: 0 });
  }

  // Common end of every repositioning: no interpolation from the old place, no crash screen.
  _placed(where) {
    this.accumulator = 0;
    this._capture(this.currPosition, this.currQuaternion);
    this.prevPosition.copy(this.currPosition);
    this.prevQuaternion.copy(this.currQuaternion);
    if (this.rig) this.rig.chaseInitialised = false;
    this.crashShown = false;
    this.ui.hideCrash();
    this._emit('reset', where);
  }

  // ----- saved games -----

  // The newest saved game: { slot, save } or null.
  latestSave() {
    let best = null;
    const ids = this.data.aircraftList.map((a) => a.id);
    for (const slot of SAVE_SLOTS) {
      try {
        const save = JSON.parse(localStorage.getItem(SAVE_KEY(slot)) || 'null');
        if (save && !saveProblem(save, ids) && (!best || save.savedAt > best.save.savedAt)) best = { slot, save };
      } catch {
        // an unreadable save is simply not offered
      }
    }
    return best;
  }

  describeSave(save) {
    return describeSave(save, this.missions);
  }

  // Saves the whole game. Returns '' or the reason why it cannot be saved now.
  saveGame(slot = 'quick') {
    const s = this.sim.getState();
    if (!this.started) return t('игра ещё не начата');
    if (s.crashed) return t('после аварии сохраниться нельзя');
    if (this.recorder.mode === 'playing') return t('идёт проигрывание записи');
    const input = this.input;
    const save = makeSave({
      sim: this.sim,
      assists: this.assists,
      missions: this.missions,
      hangar: this.hangar,
      combat: this.combat,
      economy: this.economy,
      aircraftId: this.aircraftId,
      realism: this.realism,
      levers: { throttle: input.throttle, flaps: input.flaps, parkingBrake: input.parkingBrake, trim: input.trim },
      savedAt: Date.now(),
    });
    save.sealife = this.sealife.serialize();
    save.residents = this.residents.serialize();
    save.crew = this.crew.serialize();
    save.discoveries = this.discoveries.serialize();
    save.trials = this.trials.serialize();
    save.reputation = this.reputation.serialize();
    save.day = { light: this.light, time: this._dayTime };
    try {
      localStorage.setItem(SAVE_KEY(slot), JSON.stringify(save));
    } catch {
      return t('браузер не дал записать сохранение');
    }
    this._emit('save', slot);
    return '';
  }

  // Loads a saved game (the newest one if the slot is not given). Returns '' or the reason of the failure.
  loadGame(slot) {
    if (!this.worldReady) return t('острова ещё строятся, подожди пару секунд');
    let save;
    if (slot) {
      try {
        save = JSON.parse(localStorage.getItem(SAVE_KEY(slot)) || 'null');
      } catch {
        save = null;
      }
    } else {
      save = this.latestSave()?.save || null;
    }
    if (!save) return t('сохранений нет');
    const problem = saveProblem(
      save,
      this.data.aircraftList.map((a) => a.id),
    );
    if (problem) return problem;
    if (this.recorder.mode !== 'idle') this.recorder.stop();
    // what is owned and how it is upgraded comes first: it decides the numbers of the aircraft
    this.hangar.restore(save.hangar);
    this._devUnlock();
    this.combat.restore(save.combat);
    this.economy.restore(save.economy);
    this.sealife.restore(save.sealife);
    this.residents.restore(save.residents);
    if (this.driving) this.leaveTruck(true);
    this.crew.restore(save.crew);
    this.discoveries.restore(save.discoveries);
    if (this.trial) this.leaveTrial(true);
    this.trials.restore(save.trials);
    this.reputation.restore(save.reputation); // (a save made before the islands had cultures: every name at zero)
    this.reputeNote = '';
    if (save.day && LIGHTS[save.day.light] && (save.day.light !== this.light || this._fade)) this.setTimeOfDay(save.day.light);
    if (save.day) this._dayTime = save.day.time || 0;
    if (!this.hangar.usable(save.aircraftId)) this.hangar.owned[save.aircraftId] = { levels: {} };
    this.hangar.select(save.aircraftId);
    this._useAircraft(this.hangar.aircraftJson(save.aircraftId));
    try {
      applySave(save, { sim: this.sim, assists: this.assists, missions: this.missions });
    } catch {
      this.reset('runway');
      return t('сохранение не подходит к этой версии игры');
    }
    this._devUnlock();
    this._kitChanged();
    this.sim.payload = this._payload();
    this.world.time = this.sim.t;
    this.input.centre();
    this.input.setLevers(save.levers || {});
    this.paused = false;
    this._placed('load');
    return '';
  }

  // ----- the economy -----

  // Everything on board that weighs: the cargo of a mission and the goods in the hold.
  _payload() {
    return this.missions.payload() + this.economy.holdMass();
  }

  // Room for goods, kg: what the craft carries minus the cargo of a mission on board.
  holdCapacity() {
    return Math.max(0, this.kit.capacity - this.missions.payload());
  }

  // The market the player can trade at now (standing still at its airfield), or null.
  marketHere() {
    if (!this.started || this.hangarLocked()) return null;
    const s = this.sim.getState();
    if (s.crashed) return null;
    const afloat = (s.floatsInWater || 0) >= 6;
    for (const market of this.economy.markets) {
      const airfield = market.airfield ? this.world.airfields.find((a) => a.id === market.airfield) : null;
      if (airfield && Math.hypot(s.position.north - airfield.runway.north, s.position.east - airfield.runway.east) < 1800) return market;
      // on the water by the pier of the market
      if (afloat && market.port && Math.hypot(s.position.north - market.port.north, s.position.east - market.port.east) < 450) return market;
    }
    return null;
  }

  // Buying and selling: '' or the reason of the refusal. kg may be Infinity ("as much as possible").
  buyGoods(good, kg) {
    const market = this.marketHere();
    if (!market) return t('сядь и остановись на аэродроме острова');
    const capacity = this.holdCapacity();
    if (!Number.isFinite(kg)) kg = this.economy.affordable(market.id, good, capacity);
    if (kg <= 0) return this.economy.holdMass() >= capacity - 0.5 ? t('трюм полон') : t('не хватает монет');
    const problem = this.economy.buy(market.id, good, kg, capacity);
    this.sim.payload = this._payload();
    return problem;
  }

  sellGoods(good, kg) {
    const market = this.marketHere();
    if (!market) return t('сядь и остановись на аэродроме острова');
    const problem = this.economy.sell(market.id, good, kg);
    this.sim.payload = this._payload();
    if (!problem) {
      // goods the island needs add to the player's name there
      const sale = this.economy.lastSale;
      const moved = this.reputation.goodsSold(market.id, good, sale.revenue, sale.profit);
      this._reputeNews(moved >= 0.05 ? t('{0}: имя +{1}.', this._islandName(this.reputation.islandOfMarket(market.id)), decimal(moved)) : '');
    }
    return problem;
  }

  // Ore from the store of the player's quarry on this island goes into the hold.
  loadOre(quarryId) {
    const market = this.marketHere();
    const quarry = this.economy.quarryById.get(quarryId);
    if (!market || !quarry || quarry.market !== market.id) return t('склад этого карьера на другом острове');
    const problem = this.economy.loadFromStore(quarryId, Infinity, this.holdCapacity());
    this.sim.payload = this._payload();
    return problem;
  }

  // ----- fishing and sharks -----

  // What the sea life needs to know about the craft and the place.
  _seaState(s) {
    const v = this._sea;
    v.north = s.position.north;
    v.east = s.position.east;
    v.speed = s.groundSpeed;
    v.afloat = (s.floatsInWater || 0) >= 6 && !s.crashed;
    v.depth = -this.world.seabed(v.north, v.east);
    v.fish = this.economy.hold.fish ? this.economy.hold.fish.kg : 0;
    // the place decides the fish: a reef or a wreck, the shoal, the deep sea, or the coast of an island
    let spot = v.depth > 30 ? 'deep' : 'coast';
    for (const site of this.data.world.diveSites || []) if (Math.hypot(site.north - v.north, site.east - v.east) < 500) spot = 'reef';
    for (const island of this.data.world.islands)
      if (island.type === 'shoal' && Math.hypot(island.north - v.north, island.east - v.east) < island.size * 0.36) spot = 'shoal';
    v.spot = spot;
    // people keep the sharks away: a pier or a town near by
    let safe = false;
    for (const port of this.ports) if (Math.hypot(port.market.port.north - v.north, port.market.port.east - v.east) < 600) safe = true;
    for (const town of this.map.towns) if (Math.hypot(town.north - v.north, town.east - v.east) < 500) safe = true;
    v.safe = safe;
    return v;
  }

  // The key E on the water: cast the line, or strike when the float dips.
  fishKey() {
    const view = this._seaState(this.sim.getState());
    if (this.sealife.phase === 'idle') {
      const problem = this.sealife.cast(view);
      // in the air the key is just the rudder: no nagging there
      if (problem && view.afloat) this.ui.toast(t('Рыбалка: {0}.', problem), 'warn');
      return;
    }
    this.sealife.strike();
  }

  _updateSea(s, dt) {
    const sea = this.sealife;
    const view = this._seaState(s);
    const events = sea.update(view, dt);
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      switch (e.type) {
        case 'cast':
          this.ui.toast(t('Удочка заброшена. Жди, пока поплавок дёрнется, и жми E.'), 'info');
          break;
        case 'bite':
          this.audio.chime(false);
          this.ui.toast(t('Клюёт! Жми E!'), 'warn');
          break;
        case 'early':
          this.ui.toast(t('Рано: рыба ушла. Жди поклёвки.'), 'info');
          break;
        case 'missed':
          this.ui.toast(t('Сорвалась. E — забросить снова.'), 'info');
          break;
        case 'lineLost':
          this.ui.toast(t('Леска оборвалась: рыбачат стоя на месте.'), 'warn');
          break;
        case 'catch': {
          if (e.junk) {
            this.ui.toast(t('{0}. Бывает. E — забросить снова.', e.name), 'info');
            break;
          }
          const stored = this.economy.addCatch(e.kg, this.holdCapacity());
          this.sim.payload = this._payload();
          if (e.trophy) {
            this.missions.coins += e.trophy;
            this.economy.earned('fishing', e.trophy);
          }
          this.audio.chime(!!e.trophy);
          this.ui.toast(
            sentences(
              e.best ? t('Поймал: {0}, {1} кг — твой рекорд.', e.name, e.kg) : t('Поймал: {0}, {1} кг.', e.name, e.kg),
              e.trophy ? t('Трофей! +{0} монет.', e.trophy) : '',
              stored < e.kg - 0.05 ? t('Трюм полон: лишнее отпущено.') : '',
            ),
            'good',
          );
          break;
        }
        case 'shark':
          this.audio.alarm();
          this.ui.toast(t('Акула! Плавник в {0} м. Уходи: дай ход или взлетай.', e.distance), 'warn');
          break;
        case 'sharkAttack':
          this.ui.toast(t('Акула идёт на тебя!'), 'warn');
          break;
        case 'sharkBite': {
          this.audio.thump(1);
          const lost = this.economy.lose('fish', e.stolen);
          this.sim.payload = this._payload();
          const repair = Math.min(this.missions.coins, sea.config.repairCost);
          this.missions.coins -= repair;
          this.ui.toast(
            lost > 0.05
              ? t('Акула ударила! Ремонт −{0} монет, утащила {1} кг рыбы. Уходи!', repair, Math.round(lost))
              : t('Акула ударила! Ремонт −{0} монет. Уходи!', repair),
            'warn',
          );
          break;
        }
        case 'sharkGone':
          this.ui.toast(t('Акула ушла.'), 'good');
          break;
        default:
      }
    }
    events.length = 0;
    // the float sits off the right side of the craft
    const line = this._line;
    line.out = sea.phase !== 'idle';
    line.bite = sea.phase === 'bite';
    line.north = view.north + Math.cos(s.heading + 1.1) * 8;
    line.east = view.east + Math.sin(s.heading + 1.1) * 8;
    this.ui.showFishing?.(
      line.bite
        ? t('КЛЮЁТ! Жми E!')
        : line.out
          ? t('Рыбалка: жди, пока поплавок дёрнется (справа от тебя), потом E.')
          : sea.sharks.length
            ? t('Акула рядом: дай ход или взлетай.')
            : '',
      line.bite || sea.sharks.length > 0,
    );
  }

  // ----- the quarry truck -----

  // The menu button: into the truck of a quarry, or out of it. '' or the reason of the refusal.
  driveTruck(quarryId) {
    if (this.driving) {
      const same = this.driving.id === quarryId;
      this.leaveTruck();
      if (same) return '';
    }
    const entry = this.quarrySites.get(quarryId);
    if (!entry) return t('остров этого карьера ещё строится');
    const truck = this.crew.truck(quarryId);
    if (!truck) return t('карьер не куплен');
    if (this.marketHere()?.id !== entry.quarry.market) return t('сядь и остановись на аэродроме острова, где карьер');
    const hired = this.crew.info(quarryId).hired;
    this.truck = truck;
    this.crew.setDriven(quarryId);
    this.driving = entry;
    this.input.throttle = 0;
    this.input.parkingBrake = 1;
    this._truckView.heading = this.truck.heading;
    this._truckView.time = 0;
    this.economy.events.length = 0;
    this.ui.toast(
      sentences(
        t('Ты в грузовике. Наезжай отвалом на кучи руды, полный кузов вези на склад — синий круг у навеса.'),
        hired ? t('Наёмный водитель подождёт, пока ты за рулём.') : '',
      ),
      'info',
    );
    return '';
  }

  // quiet: no words on the screen (a saved game is being loaded).
  leaveTruck(quiet = false) {
    if (!this.driving) return;
    const hired = this.crew.info(this.driving.id).hired;
    this.driving = null;
    this.crew.setDriven(null);
    if (this.truck) this.truck.speed = 0;
    this.truck = null;
    this.ui.hideMining?.();
    if (!quiet)
      this.ui.toast(sentences(t('Ты снова в самолёте. Руду со склада грузят на рынке — O.'), hired ? t('Водитель вернулся за руль.') : ''), 'info');
  }

  // Hiring and paying off the driver of a quarry: '' or the reason of the refusal.
  hireDriver(quarryId) {
    return this.crew.hire(quarryId);
  }

  dismissDriver(quarryId) {
    return this.crew.dismiss(quarryId);
  }

  // ----- the cube worlds -----

  // The airfield the craft is parked at (standing on the ground near its runway), or null.
  _parkedAirfield(s) {
    if (s.crashed || !s.onGround || s.groundSpeed > 3) return null;
    for (const a of this.world.airfields) if (Math.hypot(s.position.north - a.runway.north, s.position.east - a.runway.east) < 1800) return a;
    return null;
  }

  // What the menu says about a cube world besides its records.
  trialInfo(id) {
    const def = this.trials.byId.get(id);
    const airfield = this.world.airfields.find((a) => a.id === def.airfield);
    const here = this._parkedAirfield(this.sim.getState())?.id === def.airfield && !this.driving;
    return {
      place: airfield?.name || def.airfield,
      canEnter: here,
      hint: here
        ? t('Ворота рядом: можно входить.')
        : t('Сядь и остановись на аэродроме «{0}»: ворота стоят у полосы.', airfield?.name || def.airfield),
    };
  }

  // Into a cube world. force: from anywhere (the developer panel). '' or the reason of the refusal.
  enterTrial(id, force = false) {
    const def = this.trials.byId.get(id);
    if (!def) return t('такого мира нет');
    if (this.driving) return t('сначала выйди из грузовика');
    if (this.sim.getState().crashed) return t('после аварии не до игр');
    if (!force && !this.trialInfo(id).canEnter) return this.trialInfo(id).hint;
    if (this.trial) this.leaveTrial(true);
    const game = new VoxelTrial(def);
    // the levers of the developer panel act at once; what a world sets for its own walker (the weak
    // gravity of the Moon) stays on top of them
    game.config = def.walker ? Object.assign(Object.create(this.voxelConfig), def.walker) : this.voxelConfig;
    const view = createVoxelView(game, def.theme);
    this.trial = { def, game, view, yaw: 0, pitch: 0, bot: this.trialBot ? {} : null, result: null, input: {} };
    this.input.throttle = 0;
    this.input.parkingBrake = 1;
    this.input.freeLook = true;
    this.input.lookDX = 0;
    this.input.lookDY = 0;
    this.hud.clear();
    this.ui.showSense?.('');
    this.ui.toast(t('{0}. Дойди до ворот в конце. Щёлкни мышью, чтобы оглядываться.', def.name), 'info');
    return '';
  }

  leaveTrial(quiet = false) {
    if (!this.trial) return;
    this.trial.view.dispose();
    this.trial = null;
    this.input.freeLook = false;
    this.input.lookDX = 0;
    this.input.lookDY = 0;
    document.exitPointerLock?.();
    this.ui.hideTrial?.();
    this.lastFrame = 0;
    if (!quiet) this.ui.toast(t('Ты снова у самолёта.'), 'info');
  }

  // One frame inside a cube world: the big world stands still meanwhile.
  _trialFrame(realDt) {
    const tr = this.trial;
    const k = this.input.keys;
    for (const code of this.input.takePressed()) {
      this.audio.start();
      this.soundtrack.start();
      if (code === 'KeyE' || (code === 'Enter' && tr.result)) {
        this.leaveTrial();
        return;
      }
      if (code === 'KeyR') {
        tr.game.reset();
        tr.yaw = 0;
        tr.pitch = 0;
        tr.result = null;
        tr.bot = this.trialBot ? {} : null;
      } else if (code === 'KeyP') this.togglePause();
      else if (code === 'F2') this.ui.toggleDevPanel?.();
    }
    const input = tr.input;
    // looking around: the mouse, or the arrows left and right
    tr.yaw -= this.input.lookDX * 0.0026 + ((k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0)) * 2.4 * realDt;
    tr.pitch = Math.max(-1.45, Math.min(1.45, tr.pitch - this.input.lookDY * 0.0026));
    this.input.lookDX = 0;
    this.input.lookDY = 0;
    this.input.wheel = 0;
    if (tr.bot && !tr.game.state.finished) {
      voxelBot(tr.game, tr.bot, input);
      tr.yaw = input.yaw;
      tr.pitch = -0.25;
      input.pitch = tr.pitch;
    } else {
      input.forward = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      input.strafe = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      input.jump = k.has('Space');
      input.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
      input.yaw = tr.yaw;
      input.pitch = tr.pitch;
    }
    tr.game.setInput(input);
    // (the bot thinks before every step of the rules: once a picture is too seldom for a long jump)
    const think =
      tr.bot && !tr.game.state.finished
        ? () => {
            voxelBot(tr.game, tr.bot, input);
            tr.game.setInput(input);
          }
        : null;
    if (!this.paused) tr.game.advance(realDt * this.timeScale, think);
    const s = tr.game.state;
    for (const event of tr.game.events) {
      if (event === 'land') this.audio.thump(0.2);
      else if (event === 'death') {
        this.audio.thump(0.7);
        this.ui.toast(t('Упал. Начинай с последней золотой площадки.'), 'warn');
      } else if (event === 'checkpoint') this.audio.chime(false);
      else if (event === 'crystal') {
        this.audio.chime(false);
        let coins = 0;
        s.crystals.forEach((taken, i) => (coins += taken ? this.trials.collect(tr.def.id, i) : 0));
        this.ui.toast(coins ? t('Кристалл! +{0} монет.', coins) : t('Кристалл (этот у тебя уже есть).'), 'good');
      } else if (event === 'finish') {
        tr.result = { ...this.trials.finish(tr.def.id, s.t), deaths: s.deaths, crystals: s.crystals.filter(Boolean).length, bot: !!tr.bot };
        // the people of the island respect whoever got through their world (the bot of the developer does not count)
        if (!tr.bot) {
          this.reputation.worldFinished(tr.def.id, tr.def.airfield);
          this._reputeNews();
        }
        this.audio.chime(true);
        tr.view.celebrate();
        this.saveGame('auto');
      }
    }
    tr.game.events.length = 0;
    tr.view.update(this.paused ? 0 : realDt);
    this.renderer.info.reset();
    this.renderer.render(tr.view.scene, tr.view.camera);
    this.audio.update(QUIET, false, false);
    this.audio.setScrape(0);
    this.ui.showTrial?.({
      title: tr.def.name,
      time: s.t,
      checkpoint: s.checkpoint,
      of: tr.game.level.checkpoints.length,
      crystals: s.crystals.filter(Boolean).length,
      deaths: s.deaths,
      bot: !!tr.bot,
      result: tr.result,
      times: this.trials.list().find((x) => x.id === tr.def.id).times,
    });
  }

  // The first flight: starts the chain of hints (for a craft that takes off from a runway).
  startCoach() {
    const ac = this.sim.ac;
    if (ac.rotor || ac.hull) return;
    this.coach.done = false;
    this.coach.start((ac.json.speeds?.rotate || 28) * 3.6);
  }

  _updateCoach(s, dt) {
    if (!this.coach.active) return;
    const v = this._coachView;
    v.parkingBrake = this.input.parkingBrake;
    v.throttle = s.controls.throttle;
    v.onGround = s.onGround;
    v.agl = s.agl;
    v.heading = s.heading;
    v.crashed = s.crashed;
    const hint = this.driving ? null : this.coach.update(v, dt);
    this.ui.showCoach?.(hint);
    if (this.coach.done) {
      this.ui.showCoach?.(null);
      this._emit('coach', 'done');
    }
  }

  // Has the world given this already (a rung of the ladder of finds)? In the development mode everything is given.
  _given(id) {
    return !!this.data.dev || this.discoveries.unlocked(id);
  }

  // The night sky: fireworks over the town nearest to the camera, the northern lights.
  _showNightSky(realDt) {
    const night = globals.uNight.value;
    const cn = -this.camera.position.z;
    const ce = this.camera.position.x;
    let town = null;
    let best = 7000;
    if (night > 0.85 && this._given('fireworks'))
      for (const t of this.map.towns) {
        const d = Math.hypot(t.north - cn, t.east - ce);
        if (d < best) {
          best = d;
          town = t;
        }
      }
    if (town) {
      this._party.north = town.north;
      this._party.east = town.east;
      this._party.altitude = this.world.heightAt(town.north, town.east);
    }
    const bursts = this.fireworks.update(this.paused ? 0 : realDt, !!town, this._party);
    if (bursts && best < 2500) this.audio.thump(0.1);
    this.aurora.update(this.sim.t, this._given('aurora') ? night : 0, cn, ce);
  }

  // The hidden things: has the craft come upon one, is one near.
  _updateDiscoveries(s, dt) {
    const finds = this.discoveries;
    const c = this._craft;
    this.discoveries.night = globals.uNight.value > 0.5; // some things are there only at night
    c.north = s.position.north;
    c.east = s.position.east;
    c.altitude = s.position.altitude;
    c.speed = s.groundSpeed;
    c.afloat = (s.floatsInWater || 0) >= 6 && !s.crashed;
    c.submerged = !!this.sim.ac.hull && s.position.altitude < -2;
    if (s.crashed || !this.worldReady) return;
    if (finds.update(c, this.sim.t)) {
      for (const e of finds.events) {
        if (e.type === 'found') {
          this.audio.chime(true);
          this.secretView.found(e.secret.id);
          this.ui.showFind?.({ title: e.secret.name, text: e.secret.text, reward: e.reward, count: e.count, of: e.of });
          const p = finds.place(e.secret, this.sim.t, this._findAt || (this._findAt = {}));
          this.reputation.thingFound(e.secret.id, p.north, p.east, p.altitude);
        } else if (e.type === 'ladder') this.ui.toast(t('Мир отвечает на твои находки: {0}. {1}', e.rung.name.toLowerCase(), e.rung.text), 'good');
        else if (e.type === 'set') this.ui.toast(t('Собрано всё из набора «{0}» ({1}). Премия +{2} монет.', e.name, e.size, e.reward), 'good');
        else if (e.type === 'all')
          this.ui.toast(t('Ты нашёл всё, что спрятано в архипелаге. Премия +{0} монет. Настоящий бродяга.', e.reward), 'good');
      }
      finds.events.length = 0;
      this._reputeNews();
      this.saveGame('auto');
    }
    // "something is near": asked twice a second, it does not have to be exact
    this._senseTime -= dt;
    if (this._senseTime <= 0) {
      this._senseTime = 0.5;
      const d = this.driving ? Infinity : finds.sense(c, this.sim.t);
      this.ui.showSense?.(
        d === Infinity
          ? ''
          : d < 150
            ? t('✦ Рядом что-то необычное — совсем близко')
            : t('✦ Рядом что-то необычное — {0} м', Math.round(d / 50) * 50),
      );
    }
  }

  // What the hired drivers did while the player was busy with something else.
  _crewNews() {
    for (const e of this.crew.events) {
      const name = this.economy.quarryById.get(e.quarry)?.name || t('Карьер');
      if (e.type === 'layer') {
        this.audio.chime(true);
        this.ui.toast(
          sentences(
            t('{0}: водитель выработал пласт. Премия +{1} монет.', name, e.bonus),
            e.last ? t('Карьер выработан полностью.') : t('Следующий пласт — в меню «Дело» (I).'),
          ),
          'good',
        );
      } else if (e.type === 'unpaid') this.ui.toast(t('{0}: водителю нечем заплатить за ходку — он ждёт с полным кузовом.', name), 'warn');
      else if (e.type === 'full') this.ui.toast(t('{0}: склад полон, водитель ждёт. Вывези руду самолётом.', name), 'warn');
    }
    this.crew.events.length = 0;
  }

  // One frame of driving: the keys, the truck, the digging, what the player hears and reads.
  _driveTruck(realDt, controls) {
    const d = this.driving;
    const eco = this.economy;
    const k = this.input.keys;
    // the aircraft stands still meanwhile
    controls.pitch = 0;
    controls.roll = 0;
    controls.yaw = 0;
    controls.throttle = 0;
    controls.parkingBrake = 1;
    this.input.throttle = 0;
    const view = this._truckView;
    view.wheel = this.input.wheel;
    if (!this.paused) {
      let drive = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const steer = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      if (k.has('Space')) drive = Math.abs(this.truck.speed) > 0.3 ? -Math.sign(this.truck.speed) : 0;
      const auto = this.truckAuto ? this._autoDrive(d) : null; // developer lever: the truck works by itself
      view.time += realDt * this.timeScale;
      const STEP = 1 / 60;
      for (let n = 0; view.time >= STEP && n < 8; n++) {
        view.time -= STEP;
        const out = mineStep(this.truck, eco, d.id, d.layout, STEP, auto ? auto.drive : drive, auto ? auto.steer : steer, this._mine);
        if (out.unloaded > 0) {
          this.audio.thump(0.5);
          this.ui.toast(t('На склад: +{0} кг.', Math.round(out.unloaded)), 'good');
        }
      }
      if (view.time > 0.5) view.time = 0;
      for (const e of eco.events) {
        if (e.type === 'heap') this.audio.chime(false);
        else if (e.type === 'truckFull' && !this._truckFullSaid) {
          this._truckFullSaid = true;
          this.ui.toast(t('Кузов полон. Вези на склад: синий круг у навеса.'), 'warn');
        } else if (e.type === 'layer') {
          this.audio.chime(true);
          this.ui.toast(
            sentences(
              t('Пласт выработан! Премия +{0} монет.', e.bonus),
              e.last ? t('Карьер выработан полностью.') : t('Следующий пласт — в меню «Дело» (I).'),
            ),
            'good',
          );
          this.saveGame('auto');
        }
      }
      eco.events.length = 0;
      if (eco.truckLoad(d.id) < eco.config.truckCapacity - 1) this._truckFullSaid = false;
    }
    const q = eco.quarryList().find((x) => x.id === d.id);
    const load = eco.truckLoad(d.id);
    const full = load >= eco.config.truckCapacity - 0.5;
    this.ui.showMining?.({
      title: t('{0} · пласт {1} из {2} · на складе {3} кг', q.name, q.layer, q.layers, Math.round(q.store)),
      progress: q.progress,
      left: q.left,
      load,
      capacity: eco.config.truckCapacity,
      hint: full
        ? t('Кузов полон. Вези на склад: синий круг у навеса с оранжевой крышей.')
        : q.done
          ? load > 0
            ? t('Последняя ходка: довези руду до склада.')
            : t('Пласт выработан, руда на складе. E — в самолёт, потом рынок (O): погрузить и везти продавать.')
          : t('Наезжай отвалом на кучи: руда сыплется в кузов. Кузов заполнится — вези на склад.'),
    });
  }

  // Where a driver who knows the job would steer now: to the nearest heap, or to the store with a full load.
  _autoDrive(d) {
    const eco = this.economy;
    const t = this.truck;
    const out = this._auto || (this._auto = {});
    const heaps = eco.quarryState(d.id).heaps;
    const left = eco.quarryLeft(d.id);
    const load = eco.truckLoad(d.id);
    if (load >= eco.config.truckCapacity - 0.5 || (left <= 0 && load > 0))
      return driveTo(t, d.layout.store.north, d.layout.store.east, { byBlade: false, stopWithin: 3 }, out);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < heaps.length; i++) {
      if (!(heaps[i] > 0)) continue;
      const distance = Math.hypot(d.layout.heaps[i].north - t.north, d.layout.heaps[i].east - t.east);
      if (distance < bestD) {
        bestD = distance;
        best = i;
      }
    }
    if (best < 0) {
      out.drive = 0;
      out.steer = 0;
      return out;
    }
    return driveTo(t, d.layout.heaps[best].north, d.layout.heaps[best].east, { stopWithin: 1.5 }, out);
  }

  // Puts the truck of every quarry the player owns on the ground it stands on (only near the camera)
  // and, while one of them is driven, the camera behind it.
  _showTrucks(realDt) {
    for (const entry of this.quarrySites.values()) if (entry.truck) entry.truck.model.group.visible = false;
    let driven = null;
    for (const t of this.crew.view()) {
      const entry = this.quarrySites.get(t.id);
      if (!entry) continue;
      const mine = this.driving?.id === t.id;
      if (!mine && entry.site.centre.distanceTo(this.camera.position) > TRUCK_SEEN) continue;
      if (!entry.truck) {
        const model = createTruckModel(ORE_COLOR[entry.quarry.good] || [0.6, 0.6, 0.6]);
        this.scene.add(model.group);
        entry.truck = { model, y: this.world.heightAt(t.north, t.east, entry.hint), pitch: 0, roll: 0 };
      }
      const view = entry.truck;
      const ground = (along, right) =>
        this.world.heightAt(
          t.north + Math.cos(t.heading) * along - Math.sin(t.heading) * right,
          t.east + Math.sin(t.heading) * along + Math.cos(t.heading) * right,
          entry.hint,
        );
      const blend = Math.min(1, realDt * 8);
      view.y += (ground(0, 0) - view.y) * blend;
      view.pitch += (Math.atan2(ground(2.6, 0) - ground(-2.6, 0), 5.2) - view.pitch) * blend;
      view.roll += (Math.atan2(ground(0, 1.3) - ground(0, -1.3), 2.6) - view.roll) * blend;
      const group = view.model.group;
      group.visible = true;
      group.position.set(t.east, view.y, -t.north);
      group.rotation.set(view.pitch, -t.heading, view.roll, 'YXZ');
      view.model.setLoad(t.load);
      // a hired driver works at his own pace: the wheels turn as fast as the truck really covers the ground
      view.model.update(mine ? t.speed : t.working ? t.speed * this.crew.config.pace : 0, t.steer, this.paused ? 0 : realDt);
      if (mine) driven = { t, y: view.y, entry };
    }
    if (!driven) return;
    const { t, entry } = driven;
    const view = this._truckView;
    view.y = driven.y;
    // the camera: behind and above, turning after the truck; the wheel moves it nearer and further
    let turn = t.heading - view.heading;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    view.heading += turn * Math.min(1, realDt * 2.2);
    view.distance = Math.max(8, Math.min(45, view.distance * (1 + view.wheel * 0.0012)));
    const cn = t.north - Math.cos(view.heading) * view.distance;
    const ce = t.east - Math.sin(view.heading) * view.distance;
    const cy = Math.max(view.y + view.distance * 0.42 + 2, this.world.heightAt(cn, ce, entry.hint) + 2.5);
    this.camera.position.set(ce, cy, -cn);
    this.camera.lookAt(t.east, view.y + 2, -t.north);
    // what is drawn of the land is decided by the matrices of the camera: bring them up to date now
    this.camera.updateMatrixWorld(true);
  }

  // The heaps and the store of every quarry as the economy has them.
  _showQuarries() {
    const eco = this.economy;
    for (const entry of this.quarrySites.values()) {
      const near = entry.site.centre.distanceTo(this.camera.position) < 7000;
      entry.site.group.visible = near;
      if (!near) continue;
      const state = eco.quarryState(entry.id);
      const key = state ? `${state.layer}:${eco.quarryLeft(entry.id).toFixed(1)}:${state.store.toFixed(0)}` : 'new';
      if (key === entry.shown) continue;
      entry.shown = key;
      entry.site.setState(state ? state.heaps : null, eco.heapOre(entry.id), state ? state.store : 0, state ? state.total : 1);
    }
  }

  // A deeper layer of a quarry.
  buyLayer(quarryId) {
    return this.economy.buyLayer(quarryId);
  }

  // What the menu says about a quarry besides the numbers of the economy.
  quarryInfo(quarryId) {
    const quarry = this.economy.quarryById.get(quarryId);
    const here = this.marketHere()?.id === quarry.market;
    const entry = this.quarrySites.get(quarryId);
    return {
      north: entry?.layout.centre.north,
      east: entry?.layout.centre.east,
      canDrive: here && this.quarrySites.has(quarryId),
      inTruck: this.driving?.id === quarryId,
      driver: this.crew.info(quarryId),
      hint: here ? t('Ты на острове карьера: садись в грузовик.') : t('Копать можно, прилетев на остров карьера.'),
    };
  }

  // The player picks a mission in the journal.
  selectMission(id) {
    const next = this.missions.byId.get(id);
    // cargo of another mission on board is dropped by the choice
    if (next && id !== this.missions.tracked && this.missions.available(next)) this._cargoGone();
    if (!this.missions.select(id)) return false;
    this.sim.payload = this._payload();
    return true;
  }

  // Feeds the missions with what the aircraft is doing and reacts to what happened.
  _updateMissions(s, dt) {
    const ms = this.missions;
    const view = missionView(s, this.kit, this._missionView || (this._missionView = {}));
    const events = ms.update(view, dt);
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      const m = e.mission;
      switch (e.type) {
        case 'pickedUp':
          this.sim.payload = this._payload();
          this.audio.chime(false);
          this.ui.toast(
            m.kind === 'drop'
              ? t('На борту: {0}, {1} кг. Цель: {2}. Сброс — E.', m.cargo, m.cargoMass, m.to.name)
              : t('Груз на борту: {0}, {1} кг. Вези: {2}.', m.cargo, m.cargoMass, m.to.name),
            'good',
          );
          this.saveGame('auto');
          break;
        case 'delivered':
          this._onDelivered(e);
          break;
        case 'huntStarted':
          this.combat.spawn({ north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading }, e.count, 1900);
          this.audio.alarm();
          this.ui.toast(e.count > 1 ? t('Пираты: стая из {0}. Огонь — Q.', e.count) : t('Пират! Огонь — Q.'), 'warn');
          break;
        case 'courseStarted':
          this.audio.chime(false);
          this.ui.toast(t('{0}: время пошло.', m.title), 'info');
          break;
        case 'gate':
          this.audio.chime(false);
          break;
        case 'failed':
          this.sim.payload = this._payload();
          if (e.reason === 'timeout') this.ui.toast(t('Слишком медленно: трасса прервана. Начни с первого кольца.'), 'warn');
          else this.crashNote = e.cargoLost ? t('Груз потерян: {0}.', m.cargo) : '';
          if (e.cargoLost && !m.scoop) {
            if (this.reputation.cargoLost(m) < 0) this.crashNote = sentences(this.crashNote, t('Острова, что его отправили и ждали, это запомнят.'));
            this._reputeNews();
          }
          break;
        case 'loadingStopped':
          this.ui.toast(t('Погрузка прервана: остановись в круге и не двигайся.'), 'warn');
          break;
        case 'unloadingStopped':
          this.ui.toast(t('Разгрузка прервана: остановись в круге и не двигайся.'), 'warn');
          break;
        default:
      }
    }
  }

  // The mission circle, the boat or truck beside it, and what the instruments show about the mission.
  // What the instruments show about a fight: null when no pirate is near.
  _combatInfo() {
    const combat = this.combat;
    const glow = Math.max(0, 1 - (performance.now() - this._hitAt) / 450);
    if (!combat.pirates.length && combat.armour >= combat.config.armour && !glow) return null;
    const info = this._combatBox || (this._combatBox = { pirates: 0, armour: 1, gun: '', list: null, downed: false, hit: 0 });
    info.pirates = combat.fighting().length;
    info.armour = combat.armour / combat.config.armour;
    info.downed = combat.downed;
    info.hit = glow;
    // somebody behind has the player in its sights; somebody is in front of the player's nose
    info.underFire = false;
    info.target = false;
    for (let i = 0; i < combat.pirates.length; i++) {
      const p = combat.pirates[i];
      if (p.down >= 0) continue;
      if (p.firing) info.underFire = true;
      if (p.mode === 'pass' && p.aheadT > 0) info.target = true;
    }
    info.gun = this.hangar.weapon ? combat.weapon(this.hangar.weapon).name : '';
    info.list = combat.pirates;
    return info;
  }

  // Height of the ground at a mission point (a pad or a drop target has none of its own).
  _pointHeight(point) {
    if (point.water) return waveHeight(point.north, point.east, this.sim.t);
    if (point.elevation !== null && point.elevation !== undefined) return point.elevation;
    const h = this.world.heightAt(point.north, point.east, 5000);
    if (this.worldReady) point.elevation = h; // the island is there for good: remember it
    return h;
  }

  // The mission on the screen: the circle, the gates, the fire, the boat or truck, and what the
  // instruments say about it.
  _drawMissions(s) {
    const ms = this.missions;
    const m = ms.mission();
    const point = ms.target();
    const info =
      this._missionInfo ||
      (this._missionInfo = {
        coins: 0,
        title: '',
        line: '',
        progress: -1,
        north: 0,
        east: 0,
        active: false,
        payload: 0,
        target: false,
        delivery: false,
        card: 0,
        flyBy: false,
      });
    info.coins = ms.coins;
    info.active = !!m;
    info.flyBy = false; // the target is flown through or over (a ring, a drop), not stopped in
    info.payload = this.sim.payload;
    info.card = this.hangar.owns(this.aircraftId) ? 0 : this.hangar.cardLeft(this.aircraftId);
    info.target = false;
    info.progress = -1;
    const time = this.sim.t;
    this.dropEffect.update(time);
    if (!m) {
      this.marker.update(null, this.camera);
      this.carriers.update(null);
      this.gates.update(null, this.camera);
      this.fire.update(null, time);
      info.title = '';
      info.line = t('Для этого аппарата заданий сейчас нет. Ангар — G.');
      return info;
    }
    info.title = m.title;
    const kind = m.kind || 'delivery';
    const busy = ms.phase === 'loading' || ms.phase === 'unloading';
    const carrying = ms.phase === 'carrying' || ms.phase === 'unloading';
    info.delivery = carrying;
    if (busy) info.progress = ms.progress;
    if (point) {
      info.target = true;
      info.north = point.north;
      info.east = point.east;
    }

    // a fire burns at the target of a firefighting mission until it is out
    if (m.fire) {
      const fire = this._firePlace || (this._firePlace = { x: 0, y: 0, z: 0, strength: 1 });
      fire.x = m.to.east;
      fire.y = this._pointHeight(m.to);
      fire.z = -m.to.north;
      fire.strength = 1 - ms.drops / (m.drops || 1);
      this.fire.update(fire, time);
    } else {
      this.fire.update(null, time);
    }

    // ----- ring course: gates instead of a circle -----
    if (kind === 'course') {
      this.marker.update(null, this.camera);
      this.carriers.update(null);
      const list = this._gateList || (this._gateList = []);
      list.length = 0;
      for (let i = ms.gate; i < m.gates.length && list.length < 3; i++) {
        const gate = m.gates[i];
        // a gate faces the line from the previous gate to the next one
        const a = m.gates[Math.max(0, i - 1)];
        const b = m.gates[Math.min(m.gates.length - 1, i + 1)];
        list.push({
          x: gate.east,
          y: gate.elevation,
          z: -gate.north,
          radius: gate.radius || ms.config.gateRadius,
          yaw: Math.atan2(b.east - a.east, -(b.north - a.north)),
        });
      }
      this.gates.update(list, this.camera);
      info.flyBy = true;
      const dh = Math.round(point.elevation - s.position.altitude);
      const height = Math.abs(dh) < 25 ? t('высота в самый раз') : dh > 0 ? t('выше на {0} м', dh) : t('ниже на {0} м', -dh);
      if (ms.phase === 'course')
        info.line = t('Кольцо {0} из {1} · {2} с · золото {3} с · {4}', ms.gate + 1, m.gates.length, ms.timer.toFixed(1), m.medals.gold, height);
      else info.line = t('Пролети через первое кольцо · {0}', height);
      return info;
    }
    this.gates.update(null, this.camera);

    // ----- the circle on the ground or on the water -----
    if (point) {
      const y = this._pointHeight(point);
      const marker = this._marker || (this._marker = { x: 0, y: 0, z: 0, radius: 1, kind: 'pickup', progress: -1 });
      marker.x = point.east;
      marker.y = y - 0.3;
      marker.z = -point.north;
      const dropTarget = kind === 'drop' && carrying;
      marker.radius = point.zone ? point.radius : dropTarget ? m.dropRadius || ms.config.dropRadius : ms.config.radius;
      marker.kind = carrying ? 'delivery' : 'pickup';
      marker.progress = busy ? ms.progress : -1;
      this.marker.update(marker, this.camera);
    } else {
      this.marker.update(null, this.camera);
    }

    // the boat or the truck: only where a load is handed over on the surface
    if (point && !point.pad && !point.zone && !(kind === 'drop' && carrying)) {
      const scene =
        this._carrierScene ||
        (this._carrierScene = {
          point: null,
          phase: '',
          progress: 0,
          aircraft: { north: 0, east: 0, altitude: 0, heading: 0 },
          time: 0,
          world: this.world,
        });
      scene.point = point;
      scene.phase = ms.phase;
      scene.progress = ms.progress;
      scene.aircraft.north = s.position.north;
      scene.aircraft.east = s.position.east;
      scene.aircraft.altitude = s.position.altitude;
      scene.aircraft.heading = s.heading;
      scene.time = time;
      this.carriers.update(scene);
    } else {
      this.carriers.update(null);
    }

    if (kind === 'hunt') {
      info.line = ms.phase === 'hunt' ? t('Сбей пиратов: {0} из {1} · огонь — Q', ms.drops, m.count) : t('Лети в район: {0}', point.name);
      return info;
    }
    if (kind === 'drop') {
      const left = (m.drops || 1) - ms.drops;
      if (carrying) {
        const below = m.dropHeight || ms.config.dropHeight;
        info.flyBy = true;
        info.line =
          left > 1 ? t('Сбрось над целью: E (ниже {0} м) · осталось заходов: {1}', below, left) : t('Сбрось над целью: E (ниже {0} м)', below);
      } else if (m.scoop)
        info.line = ms.phase === 'loading' ? t('Набираю воду: держи скорость на воде') : t('Набери воду: пройди по морю быстрее 40 км/ч');
      else info.line = ms.phase === 'loading' ? t('Погрузка: {0}', m.cargo) : t('Забери груз: {0}', point.name);
      return info;
    }
    const where = point.water ? t('{0} (на воде)', point.name) : point.name;
    if (ms.phase === 'loading') info.line = t('Погрузка: {0}', m.cargo);
    else if (ms.phase === 'unloading') info.line = t('Разгрузка: {0}', m.cargo);
    else if (carrying) info.line = t('Вези груз: {0}', where);
    else info.line = t('Забери груз: {0}', where);
    return info;
  }

  // Pirates: their flight and fire, the player's gun, what happens when they win or lose.
  _updateCombat(s, dt) {
    const combat = this.combat;
    const ms = this.missions;
    const view = this._combatView || (this._combatView = {});
    view.north = s.position.north;
    view.east = s.position.east;
    view.altitude = s.position.altitude;
    view.agl = s.agl;
    view.heading = s.heading;
    view.pitch = s.pitch;
    view.speed = s.groundSpeed;
    view.vn = s.velocityWorld[0];
    view.ve = s.velocityWorld[1];
    view.vd = s.velocityWorld[2];
    view.settled = (s.floatsInWater || 0) >= 6 || s.wheelsOnGround >= 3;
    // where it is: under the water, afloat away from every port, near the Moon, or just in the air
    const afloat = (s.floatsInWater || 0) >= 6;
    if (this.sim.ac.hull && s.position.altitude < -2) view.zone = 'under';
    else if (afloat && this._farFromPorts(s.position.north, s.position.east)) view.zone = 'sea';
    else view.zone = s.position.altitude > 15000 ? 'moon' : 'air';
    view.crashed = s.crashed;
    view.loaded = this.sim.payload > 0;
    view.coins = ms.coins;
    const firedBefore = combat.fired;
    const events = combat.update(view, dt);
    if (combat.fired !== firedBefore) this.audio.gun();
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'attack') {
        this.audio.alarm();
        this._passSaid = false;
        const gun = this.hangar.weapon
          ? t('После очередей пират проскакивает вперёд — тогда бей, Q.')
          : t('Оружия нет: садись, мотай их, пока не кончатся патроны, или сдайся — Backspace.');
        if (e.kind === 'sea')
          this.ui.toast(
            sentences(
              e.count > 1 ? t('Пиратские катера: {0}!', e.count) : t('Пиратский катер!'),
              t('Остановят — ограбят.'),
              this.hangar.weapon ? t('Огонь — Q.') : t('Взлетай, ныряй или сдайся — Backspace.'),
            ),
            'warn',
          );
        else
          this.ui.toast(
            sentences(
              e.kind === 'moon'
                ? e.count > 1
                  ? t('Лунные налётчики: {0}!', e.count)
                  : t('Лунный налётчик!')
                : e.count > 1
                  ? t('Пираты! Стая из {0}.', e.count)
                  : t('Пират на хвосте!'),
              t('На скорости не уйти — виляй, меняй высоту.'),
              gun,
            ),
            'warn',
          );
      } else if (e.type === 'pass') {
        if (this.hangar.weapon && !this._passSaid) {
          this._passSaid = true;
          this.ui.toast(t('Пират проскочил вперёд — он перед носом. Огонь — Q!'), 'info');
        }
      } else if (e.type === 'hit') {
        this.audio.thump(0.3);
        this._hitAt = performance.now();
      } else if (e.type === 'shotDown') {
        this.audio.alarm();
        this.audio.thump(0.9);
        this.ui.toast(
          this.sim.ac.rotor && !this.sim.ac.rotor.vacuum
            ? t('Подбит! Двигатель встал. Рычаг шага вниз — несущий винт раскрутится; у самой земли рычаг вверх.')
            : t('Подбит! Двигатель встал. Планируй и садись — на земле или на воде починишься.'),
          'warn',
        );
      } else if (e.type === 'repaired') {
        this.audio.chime(false);
        this.ui.toast(t('Починился: двигатель снова работает.'), 'good');
      } else if (e.type === 'robbed') {
        ms.coins = Math.max(0, ms.coins - e.coins);
        if (e.cargo) {
          this._cargoGone();
          ms.abandon();
          this.economy.rob();
          this.sim.payload = this._payload();
        }
        this.audio.thump(0.8);
        this.ui.toast(
          e.boarded
            ? e.cargo
              ? t('Взяли на абордаж: забрали груз и {0} монет. Мотор разбит — починишься на месте.', e.coins)
              : t('Взяли на абордаж: забрали {0} монет. Мотор разбит — починишься на месте.', e.coins)
            : e.cargo
              ? t('Ограбили: груз и {0} монет. Пулемёт продаётся в ангаре — G.', e.coins)
              : t('Ограбили: {0} монет. Пулемёт продаётся в ангаре — G.', e.coins),
          'warn',
        );
      } else if (e.type === 'gaveUp') {
        this.ui.toast(
          e.reason === 'ammo'
            ? t('У пиратов кончились патроны — уходят.')
            : e.reason === 'dive'
              ? t('Катера потеряли тебя и ушли.')
              : t('Пираты отстали.'),
          'good',
        );
      }
    }
    // a dead engine does not answer the lever until the craft is repaired
    this.sim.powerLimit = combat.downed ? 0 : 1;
    // the player's gun: held key Q
    const shot = this.hangar.weapon && this.input.keys.has('KeyQ') && !s.crashed ? combat.fire(view, this.hangar.weapon) : null;
    if (shot) {
      const cp = Math.cos(s.pitch);
      const reach = shot.hit ? Math.hypot(shot.hit.north - view.north, shot.hit.east - view.east, shot.hit.altitude - view.altitude) : shot.range;
      const from = this._tracerFrom || (this._tracerFrom = new THREE.Vector3());
      const to = this._tracerTo || (this._tracerTo = new THREE.Vector3());
      from.set(view.east + Math.sin(s.heading) * cp * 3, view.altitude + Math.sin(s.pitch) * 3, -(view.north + Math.cos(s.heading) * cp * 3));
      to.set(
        view.east + Math.sin(s.heading) * cp * reach,
        view.altitude + Math.sin(s.pitch) * reach,
        -(view.north + Math.cos(s.heading) * cp * reach),
      );
      this.pirateView.tracer(from, to, this.sim.t);
      this.audio.gun();
      if (shot.down) {
        ms.coins += shot.bounty;
        this.economy.earned('hunting', shot.bounty);
        this.audio.thump(0.6);
        this.reputation.pirateShot(view.north, view.east, view.altitude);
        this._reputeNews();
        const done = ms.huntKill();
        if (done) this._onDelivered(done);
        else this.ui.toast(t('Пират сбит. +{0} монет.', shot.bounty), 'good');
      }
    }
    // the pirates of a hunt mission are gone without being shot down: the hunt starts over
    if (ms.phase === 'hunt' && !combat.active().length && ms.huntLost())
      this.ui.toast(t('Пираты ушли. Вернись в район, чтобы начать охоту заново.'), 'info');
    // their fire is drawn bullet by bullet, where each bullet really is
    this.pirateView.update(combat.pirates, this.sim.t, dt, combat.shots, waveHeight);
  }

  // Out at sea: no runway of the archipelago within a kilometre and a half (ports are at the airfields).
  _farFromPorts(north, east) {
    for (const a of this.world.airfields) if (Math.hypot(north - a.runway.north, east - a.runway.east) < 1500) return false;
    return true;
  }

  // ----- outside AI agents as guests (tools/agent/bridge-server.mjs) -----

  // Opens the door: the game starts asking the bridge on this computer for the agents' moves.
  // url: where the bridge listens. Returns '' or the reason of the refusal.
  letAgentsIn(url = 'http://127.0.0.1:8160') {
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) return t('мост должен быть на этом же компьютере (127.0.0.1)');
    this.agentBridge?.stop();
    this.agentBridge = createAgentBridge(this, url);
    this.agentBridge.start();
    return '';
  }

  keepAgentsOut() {
    this.agentBridge?.stop();
    this.agentBridge = null;
  }

  _marketName(id) {
    return this.economy.markets.find((m) => m.id === id)?.name || id;
  }

  // An agent takes a seat (the bridge calls this).
  guestJoin(name) {
    if (typeof name !== 'string' || !/^[\w-]{1,20}$/.test(name)) return { ok: false, error: 'a name is 1-20 letters, digits, "-" or "_"' };
    if (this.guests.seats.has(name)) return { ok: true, name, again: true, begun: true };
    if (this.guests.seats.size >= 6) return { ok: false, error: 'this world takes six guests at most' };
    this.guests.join(name);
    this.ui.toast(t('В мир вошёл ИИ-агент «{0}»: торговец на белом гидроплане.', name), 'info');
    return { ok: true, name, begun: true };
  }

  // A move of an agent (the bridge calls this).
  guestAct(name, tool, args) {
    const result = this.guests.act(name, tool, args);
    if (tool === 'fly' && result.pending)
      this.ui.toast(
        t('Агент {0} вылетел: {1} → {2}.', name, this._marketName(this.guests.seats.get(name).at), this._marketName(args.market)),
        'info',
      );
    else if (tool === 'buy_quarry' && result.ok) this.ui.toast(t('Агент {0} купил карьер.', name), 'warn');
    return result;
  }

  // What the developer panel says about the guests.
  guestInfo() {
    const bridge = this.agentBridge;
    const state = !bridge
      ? t('дверь закрыта')
      : bridge.connected
        ? t('мост на связи')
        : t('мост не отвечает (запусти tools/agent/bridge-server.mjs)');
    const list = this.guests.view().map((g) => {
      const where = g.flying ? this._marketName(g.from) + ' → ' + this._marketName(g.to) : this._marketName(g.at);
      return g.kg >= 1
        ? t('{0}: {1}, {2} монет, везёт {3} кг', g.name, where, Math.round(g.coins), Math.round(g.kg))
        : t('{0}: {1}, {2} монет', g.name, where, Math.round(g.coins));
    });
    return state + ' · ' + (list.length ? list.join(' · ') : t('гостей нет'));
  }

  // The player gives in to the pirates (Backspace): they take the cargo, or coins from an empty hold.
  surrender() {
    const deal = this._combatView ? this.combat.surrender(this._combatView) : null;
    if (!deal) return false;
    const ms = this.missions;
    if (deal.cargo) {
      this._cargoGone();
      ms.abandon();
      this.economy.rob();
      this.sim.payload = this._payload();
    }
    ms.coins = Math.max(0, ms.coins - deal.coins);
    this.audio.thump(0.5);
    this.ui.toast(deal.cargo ? t('Сдался: пираты забрали груз и уходят.') : t('Сдался: откупился, {0} монет. Пираты уходят.', deal.coins), 'warn');
    return true;
  }

  // The hangar sells guns too.
  buyWeapon(id) {
    const problem = this.hangar.buyWeapon(id);
    if (!problem) this._kitChanged();
    return problem;
  }

  mountWeapon(id) {
    const problem = this.hangar.mountWeapon(id);
    if (!problem) this._kitChanged();
    return problem;
  }

  _kitChanged() {
    this.kit = this.hangar.kit();
    this.missions.setKit(this.kit);
  }

  // A mission was completed, whatever its kind: coins are already counted by the rules.
  _onDelivered(e) {
    const m = e.mission;
    const MEDAL = { gold: t('золото'), silver: t('серебро'), bronze: t('бронза'), none: t('без медали') };
    this.sim.payload = this._payload();
    this.economy.earned('missions', e.reward);
    this.audio.chime(true);
    if (e.medal)
      this.ui.toast(
        e.improved
          ? t('{0}: {1} с — {2}, лучший результат. +{3} монет.', m.title, e.time.toFixed(1), MEDAL[e.medal], e.reward)
          : t('{0}: {1} с — {2}. +{3} монет.', m.title, e.time.toFixed(1), MEDAL[e.medal], e.reward),
        'good',
      );
    else
      this.ui.toast(
        e.repeat ? t('Выполнено: {0}. +{1} монет (повторно).', m.title, e.reward) : t('Выполнено: {0}. +{1} монет.', m.title, e.reward),
        'good',
      );
    if (e.card && this.hangar.lend(e.card.aircraft, e.card.minutes * 60)) {
      const name = this.data.aircraftList.find((a) => a.id === e.card.aircraft)?.name || e.card.aircraft;
      this.ui.toast(t('Карточка: «{0}» твой на {1} минут. Выбери его в ангаре — G.', name, e.card.minutes), 'good');
    }
    if (e.unlocked.length) this.ui.toast(t('Открыты задания: {0}. Карта заданий — J.', e.unlocked.join(', ')), 'info');
    // the islands at both ends of the mission remember it; a fire put out is remembered on top of that
    this.reputation.missionDelivered(m, e.reward);
    if (m.fire) this.reputation.fireOut(m.to);
    this._reputeNews();
    this.saveGame('auto');
  }

  // ----- the peoples of the islands -----

  _islandName(id) {
    return this.reputation.byIsland.get(id)?.name || id || '';
  }

  // Says what the last deeds did to the player's ranks: a line on the screen for every island whose
  // rank changed, with the gift of a new rank in the same line. said: a line to put first (a sale).
  _reputeNews(said = '') {
    const events = this.reputation.events;
    const lines = said ? [said] : [];
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      // the gifts of a new rank come right after the rank itself
      let coins = e.type === 'gift' ? e.coins : 0;
      while (events[i + 1]?.type === 'gift' && events[i + 1].island === e.island) coins += events[++i].coins;
      const gift = coins ? t('В подарок — {0} монет.', coins) : '';
      const line =
        e.type === 'gift'
          ? sentences(`${e.name}:`, gift)
          : e.up
            ? sentences(t('{0}: теперь ты здесь {1}. «{2}»', e.name, e.rankName, e.greeting), gift)
            : t('{0}: имя пошатнулось — теперь ты здесь {1}.', e.name, e.rankName);
      const good = e.type === 'gift' || e.up;
      if (good) this.audio.chime(true);
      this.ui.toast(line, good ? 'good' : 'warn');
      lines.push(line);
    }
    events.length = 0;
    if (lines.length) this.reputeNote = lines.join(' ');
  }

  // The cargo of a mission is about to be dropped (a restart, another craft or mission, pirates): the
  // islands that sent it and waited for it mind. Water scooped for a fire is nobody's cargo.
  _cargoGone() {
    const m = this.missions.mission();
    if (!m || m.scoop || !(this.missions.payload() > 0)) return;
    if (this.reputation.cargoLost(m) < 0)
      this.ui.toast(t('Груз не довезён ({0}): острова, что его отправили и ждали, это запомнят.', m.cargo), 'warn');
    this._reputeNews();
  }

  // The airfield whose runway (with a margin) this place is on, or null.
  _runwayUnder(north, east, altitude) {
    for (const a of this.world.airfields) {
      const rw = a.runway;
      const course = (rw.headingDeg * Math.PI) / 180;
      const dn = north - rw.north;
      const de = east - rw.east;
      const along = dn * Math.cos(course) + de * Math.sin(course);
      const across = de * Math.cos(course) - dn * Math.sin(course);
      if (Math.abs(along) <= rw.length / 2 + 60 && Math.abs(across) <= rw.width / 2 + 25 && Math.abs(altitude - a.elevation) < 40) return a;
    }
    return null;
  }

  // The player releases the load of a drop mission (key E).
  releaseLoad() {
    const s = this.sim.getState();
    const m = this.missions.mission();
    const view = missionView(s, this.kit, this._missionView || (this._missionView = {}));
    const e = this.missions.release(view);
    if (!e) return false;
    this.sim.payload = this._payload();
    const from = new THREE.Vector3(s.position.east, s.position.altitude - 1, -s.position.north);
    const to = new THREE.Vector3(e.impact.east, s.position.altitude - e.height, -e.impact.north);
    this.dropEffect.start(from, to, e.fall, !!m.scoop, this.sim.t);
    this.audio.thump(0.4);
    if (e.done) this._onDelivered(e.done);
    else if (e.hit) this.ui.toast(t('Попал! Осталось заходов: {0}.', e.left), 'good');
    else if (e.tooHigh) this.ui.toast(t('Слишком высоко ({0} м): груз унесло. Возьми новый и зайди ниже.', Math.round(e.height)), 'warn');
    else this.ui.toast(t('Мимо на {0} м. Возьми новый груз и попробуй ещё.', Math.round(e.miss)), 'warn');
    return true;
  }

  // Simulation pose (north-east-down, body quaternion) to render space (x east, y up, z south).
  _capture(position, quaternion) {
    const sim = this.sim;
    position.set(sim.pe, -sim.pd, -sim.pn);
    quaternion.set(sim.q2, -sim.q3, -sim.q1, sim.q0);
  }

  _syncPose(alpha) {
    this.position.lerpVectors(this.prevPosition, this.currPosition, alpha);
    this.quaternion.slerpQuaternions(this.prevQuaternion, this.currQuaternion, alpha);
  }

  // Draws the picture, then lays the glow of bright things over it.
  _render() {
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    if (!this.glow.enabled) return;
    if (!this.post) this.post = createPost(this.renderer, this.scene, this.camera);
    this.post.render(this.glow);
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.trial?.view.resize(window.innerWidth / window.innerHeight);
    this.hud.resize();
  }

  _onVisibility() {
    if (document.hidden) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
      this.audio.suspend();
    } else if (this.started) {
      this.lastFrame = 0;
      this.audio.resume();
      this.frameId = requestAnimationFrame((t) => this._frame(t));
    }
  }

  start() {
    this.started = true;
    this.audio.start();
    this.soundtrack.start();
    if (!this.frameId && !document.hidden) this.frameId = requestAnimationFrame((t) => this._frame(t));
  }

  togglePause() {
    this.paused = !this.paused;
  }

  _handleKeys() {
    const sim = this.sim;
    const menuOpen = this.ui.menuOpen?.();
    for (const code of this.input.takePressed()) {
      this.audio.start();
      this.soundtrack.start();
      // while the game menu is open only its own keys work
      if (menuOpen && code !== 'KeyJ' && code !== 'KeyG' && code !== 'KeyO' && code !== 'KeyI') continue;
      // in the truck only the menus, the help and the pause work; E or Enter gets out
      if (this.driving && !TRUCK_KEYS.has(code)) {
        if (code === 'KeyE' || code === 'Enter') this.leaveTruck();
        continue;
      }
      switch (code) {
        case 'KeyF':
          this.input.flaps = Math.min(sim.ac.flapsDeg.length - 1, this.input.flaps + 1);
          break;
        case 'KeyV':
          this.input.flaps = Math.max(0, this.input.flaps - 1);
          break;
        case 'KeyB':
          this.input.parkingBrake = this.input.parkingBrake ? 0 : 1;
          break;
        case 'KeyC':
          this.rig.next();
          break;
        case 'Digit1':
        case 'Digit2':
        case 'Digit3':
        case 'Digit4':
          this.rig.setMode(CAMERA_MODES[Number(code.slice(5)) - 1]);
          break;
        case 'KeyM':
          this.input.toggleMouseYoke();
          break;
        case 'KeyX':
          // a helicopter: the collective lever goes to the middle too (hold the height)
          if (sim.ac.rotor) this.input.throttle = 0.5;
          this.input.centre();
          this.rig.centre();
          break;
        case 'KeyP':
          this.togglePause();
          break;
        case 'KeyR':
          this.reset('runway', undefined, { dropCargo: true });
          break;
        case 'KeyK': {
          const problem = this.saveGame('quick');
          this.ui.toast(problem ? t('Не сохранено: {0}', problem) : t('Игра сохранена. Загрузить — L.'), problem ? 'warn' : 'good');
          break;
        }
        case 'KeyL': {
          const problem = this.loadGame();
          this.ui.toast(problem ? t('Не загружено: {0}', problem) : t('Сохранение загружено.'), problem ? 'warn' : 'good');
          break;
        }
        case 'KeyJ':
          this.ui.toggleJournal?.();
          break;
        case 'KeyG':
          this.ui.toggleHangar?.();
          break;
        case 'KeyZ':
          this.soundtrack.enabled = !this.soundtrack.enabled;
          this.ui.toast(this.soundtrack.enabled ? t('Музыка и звуки природы включены.') : t('Музыка и звуки природы выключены.'), 'info');
          break;
        case 'KeyO':
          this.ui.menu?.toggle('market');
          break;
        case 'KeyI':
          this.ui.menu?.toggle('business');
          break;
        case 'KeyE':
        case 'Enter':
          // a load to drop comes first; otherwise the key is the fishing rod
          if (!this.releaseLoad()) this.fishKey();
          break;
        case 'Backspace':
          this.surrender();
          break;
        case 'KeyU':
          this.hud.metric = !this.hud.metric;
          break;
        case 'KeyN':
          // map: 22 km -> 8 km -> hidden -> 22 km
          if (!this.hud.mapVisible) {
            this.hud.mapVisible = true;
            this.hud.mapRange = 22000;
          } else if (this.hud.mapRange > 10000) {
            this.hud.mapRange = 8000;
          } else {
            this.hud.mapVisible = false;
          }
          break;
        case 'KeyH':
          this.ui.toggleHelp();
          break;
        case 'Delete':
          // the newcomer does not want the hints of the first flight
          if (this.coach.active) {
            this.coach.skip();
            this.ui.showCoach?.(null);
            this._emit('coach', 'done');
          }
          break;
        case 'F2':
          this.ui.toggleDevPanel?.();
          break;
        default:
      }
    }
  }

  _frame(now) {
    this.frameId = requestAnimationFrame((t) => this._frame(t));
    const frameStart = performance.now();
    const realDt = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    if (this.trial) {
      this._trialFrame(realDt);
      return;
    }
    const sim = this.sim;
    const input = this.input;

    this._handleKeys();
    const controls = input.update(realDt, sim.ac.flapsDeg.length);
    if (this.driving) this._driveTruck(realDt, controls);

    // ----- fixed-step physics -----
    let steps = 0;
    const physicsStart = performance.now();
    if (!this.paused && !sim.getState().crashed) {
      this.accumulator += realDt * this.timeScale;
      while (this.accumulator >= DT && steps < MAX_STEPS_PER_FRAME) {
        this.prevPosition.copy(this.currPosition);
        this.prevQuaternion.copy(this.currQuaternion);
        let pilot = controls;
        if (this.recorder.mode === 'playing') {
          pilot = this.recorder.next();
          if (!pilot) {
            this.paused = true; // the recording is over
            break;
          }
        } else if (this.recorder.mode === 'recording') {
          this.recorder.push(controls);
        }
        this._emit('step', pilot);
        sim.setControls(this.assists.apply(pilot, DT));
        this.world.time = sim.t;
        sim.step();
        this._capture(this.currPosition, this.currQuaternion);
        this.accumulator -= DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0; // too slow: drop time instead of spiralling
    }
    const physicsMs = performance.now() - physicsStart;
    this._syncPose(this.paused ? 1 : Math.min(1, this.accumulator / DT));

    const s = sim.getState();
    if (this.recorder.mode !== 'playing' && !this.paused) {
      this._updateMissions(s, steps * DT);
      this._updateCombat(s, steps * DT);
      if (!this.driving) this._updateSea(s, steps * DT);
      this._updateDay(steps * DT);
      this.economy.tick(steps * DT);
      this.reputation.tick(steps * DT);
      this.residents.tick(steps * DT);
      this.crew.tick(steps * DT);
      if (this.crew.events.length) this._crewNews();
      this._updateDiscoveries(s, steps * DT);
      this._updateCoach(s, steps * DT);
      // parked beside the gate of a cube world: say so once
      this._gateTime -= steps * DT;
      if (this._gateTime <= 0) {
        this._gateTime = 1;
        const airfield = this._parkedAirfield(s);
        const trial = airfield && this.trials.defs.find((t) => t.airfield === airfield.id);
        if (trial && this._gateSaid !== trial.id && this.worldReady)
          this.ui.toast(t('У полосы стоят ворота в кубический мир «{0}». Меню (J) → вкладка «Миры».', trial.name), 'info');
        this._gateSaid = trial ? trial.id : '';
      }
      this._traderWorld.ready = !!this.worldReady;
      this._traderWorld.cruiseHeight = this.residents.config.cruiseHeight;
      this.traderView.update(this.residents.view(), sim.t, steps * DT, this._ground, this._traderWorld);
      // the guests: the flights and waits that are over answer their agents
      if (this.guests.seats.size) {
        const answers = this.guests.tick(steps * DT);
        for (let i = 0; i < answers.length; i++) {
          const a = answers[i];
          this.agentBridge?.answer(a.name, a.result);
          if (a.result.at) this.ui.toast(t('Агент {0} прилетел: {1}.', a.name, this._marketName(a.result.at)), 'info');
        }
        if (this.worldReady) this.guestView.update(this.guests.view(), this.guests.places, this._guestHeight, sim.t, steps * DT);
      }
      if (this.hangar.tick(steps * DT)) this.ui.toast(t('Время карточки вышло. Долетай: после посадки аппарат вернётся в ангар.'), 'warn');
      if (!this.hangar.usable(this.aircraftId) && !s.crashed && !this.hangarLocked()) {
        this.setAircraft(Object.keys(this.hangar.owned)[0]);
        this.ui.toast(t('Аппарат по карточке вернулся в ангар. Ты снова на своём.'), 'info');
      }
    }
    if (s.crashed && !this.crashShown) {
      this.crashShown = true;
      this.audio.thump(1);
      // a wreck on a runway is remembered by the people of the island
      const runway = this.recorder.mode === 'playing' ? null : this._runwayUnder(s.position.north, s.position.east, s.position.altitude);
      const minded = runway && this.reputation.crashedAt(runway.id) < 0;
      this._reputeNews();
      const note = [
        this.crashNote || (this.combat.downed ? t('Тебя сбили пираты.') : ''),
        minded ? t('Обломки на полосе: на острове «{0}» это запомнят.', this._islandName(this.reputation.islandOfAirfield(runway.id))) : '',
      ]
        .filter(Boolean)
        .join(' ');
      this.ui.showCrash(CRASH_TEXT[s.crashReason] || s.crashReason, { note, canLoad: !!this.latestSave() });
      this.crashNote = '';
    } else if (!s.crashed) {
      this.crashShown = false;
    }

    // ----- picture -----
    globals.uTime.value = sim.t;
    this.model.root.position.copy(this.position);
    this.model.root.quaternion.copy(this.quaternion);
    this.model.update(s, this.paused ? 0 : realDt * this.timeScale);
    const cockpit = this.rig.mode === 'cockpit' && !this.driving;
    this.model.setCockpitView(cockpit);
    this.camera.near = cockpit ? 0.35 : 1.2;
    this.camera.updateProjectionMatrix();
    if (this.rig.mode === 'tower') this.rig.tower = this._nearestTower(s.position.north, s.position.east);
    this.rig.update(this.position, this.quaternion, s.heading, input.lookDX, input.lookDY, input.wheel, realDt);
    input.lookDX = 0;
    input.lookDY = 0;
    input.wheel = 0;
    this._showTrucks(realDt);
    this._showQuarries();
    this.seaView.update(this._line, this.sealife.sharks, sim.t);
    this.secretView.update(this.discoveries, sim.t, this.paused ? 0 : realDt, this.camera, this._waveAt);
    for (const gate of this.trialGates) gate.update(sim.t);
    this._showNightSky(realDt);
    const dusk = textures.uWindowGlow.value > 0.45;
    for (const lights of this.runwayLights) lights.visible = dusk;
    // the living things move only on the islands near enough to be seen
    for (let i = 0; i < this.life.length; i++) {
      const life = this.life[i];
      life.group.visible = life.islandCentre.distanceTo(this.camera.position) < life.reach;
      if (life.group.visible) life.update(now / 1000, this.paused ? 0 : realDt, s.position);
    }
    for (let i = 0; i < this.ports.length; i++) this.ports[i].group.visible = this.ports[i].centre.distanceTo(this.camera.position) < 9000;
    for (let i = 0; i < this.waterfalls.length; i++) {
      const fall = this.waterfalls[i];
      fall.group.visible = fall.centre.distanceTo(this.camera.position) < 12000;
      fall.group.userData.setViewport?.(this.renderer.domElement.height);
    }

    // ground shadow under the aircraft
    this.world.surface(s.position.north, s.position.east, this._surf, s.position.altitude);
    const groundY = this._surf.height;
    const above = s.position.altitude - groundY;
    this.shadow.visible = above < 120 && !cockpit;
    if (this.shadow.visible) {
      this.shadow.position.set(this.position.x, groundY + 0.06, this.position.z);
      this.shadow.rotation.y = -s.heading;
      this.shadow.material.uniforms.uStrength.value = 0.45 * Math.max(0, 1 - above / 120);
    }

    // a wreck on land burns and smokes (in the sea it just sinks); the clock of the fire is the wall clock,
    // because the time of the flight stands still after a crash
    const burning = s.crashed && this._surf.type !== SURFACE_WATER;
    if (burning) {
      this._wreck.x = this.position.x;
      this._wreck.y = groundY;
      this._wreck.z = this.position.z;
    }
    this.wreckFire.update(burning ? this._wreck : null, now / 1000, this.renderer.domElement.height);
    this.audio.setFire(burning ? 1 : 0, now / 1000);
    // in the air a damaged craft trails smoke: thin when the armour is nearly gone, thick when it is shot down
    const hurt = s.crashed ? 0 : this.combat.downed ? 1 : this.combat.armour < this.combat.config.armour * 0.4 ? 0.3 : 0;
    this.smokeTrail.update(hurt > 0 ? this.position : null, sim.t, this.renderer.domElement.height, hurt);
    // below the surface the light changes, and the sea floor and its sights appear
    const under = this.camera.position.y < waveHeight(-this.camera.position.z, this.camera.position.x, sim.t) + 0.15;
    globals.uUnderwater.value = under ? 1 : 0;
    this.seabed.visible = under;
    if (under) this.seabed.userData.follow(this.camera);
    for (let i = 0; i < this.diveSites.length; i++) {
      const site = this.diveSites[i];
      site.group.visible = under && site.centre.distanceTo(this.camera.position) < 700;
      if (site.group.visible) site.update(sim.t);
    }
    // the air thins out with height: the sky darkens, the haze goes, the stars come out
    globals.uAir.value = Math.exp(-Math.max(0, this.camera.position.y) / 7000);
    this.stars.userData.update(this.camera, globals.uAir.value, globals.uNight.value);
    for (let i = 0; i < this.farBodies.length; i++) this.farBodies[i].visible = this.farBodies[i].position.distanceTo(this.camera.position) > 9000;
    this.sky.position.copy(this.camera.position);
    this.ocean.userData.follow(this.camera);
    this.clouds.userData.follow(this.camera);
    this._updateLand();
    // settlements: seen only from near enough, their cars move only then
    let houses = 0;
    for (let i = 0; i < this.settlements.length; i++) {
      const town = this.settlements[i];
      const near = town.centre.distanceTo(this.camera.position) < 9000;
      town.group.visible = near;
      if (near) {
        town.update(sim.t);
        houses += town.buildings;
      }
    }
    this.stats.houses = houses;
    const mission = this._drawMissions(s);
    const renderStart = performance.now();
    this._gpuTimerBegin();
    this._render();
    this._gpuTimerEnd();
    const renderMs = performance.now() - renderStart;

    if (this.driving) this.hud.clear();
    else
      this.hud.draw(s, {
        camera: CAMERA_NAMES[this.rig.mode],
        paused: this.paused,
        parkingBrake: input.parkingBrake,
        brake: controls.brakeLeft,
        trim: input.trim,
        mouseYoke: input.mouseYoke,
        map: this.map,
        mission,
        combat: this._combatInfo(),
        // a beginner does not know about the flaps: say it when it would help (low, slow-down wanted, flaps up)
        hint:
          !sim.ac.rotor &&
          !sim.ac.hull &&
          !s.onGround &&
          !s.crashed &&
          s.controls.throttle < 0.12 &&
          s.controls.flapsDeg < 1 &&
          s.agl < 250 &&
          s.ias > (sim.ac.json.speeds?.approach || 30) * 1.5
            ? t('Закрылки — F (три раза): сядешь медленнее')
            : sim.ac.hull && !sim.ac.hull.steerPitch && s.controls.throttle > 0.9
              ? t('Это судно: оно ходит по воде и не взлетает. Самолёт — в ангаре (G)')
              : '',
        lever: sim.ac.hull ? t('ХОД') : sim.ac.rotor ? (sim.ac.rotor.vacuum ? t('ТЯГА') : t('ШАГ')) : t('ГАЗ'),
        depth: sim.ac.hull ? Math.max(0, waveHeight(s.position.north, s.position.east, sim.t) - s.position.altitude) : -1,
        rpmMax: sim.ac.json.engine.rpmMax,
      });
    if (this.driving) {
      // in the truck its own motor is heard instead of the aircraft: a slow diesel, the rumble of the wheels, the blade
      const speed = Math.abs(this.truck.speed);
      const heard =
        this._truckSound ||
        (this._truckSound = { controls: { throttle: 0 }, crashed: false, stallWarning: false, verticalSpeed: 0, onGround: true, wheelsOnGround: 6 });
      heard.rpm = 650 + speed * 170;
      heard.controls.throttle = Math.min(1, speed / 6);
      heard.tas = speed;
      heard.groundSpeed = this.paused ? 0 : speed * 3;
      this.audio.update(heard, true, false);
      this.audio.setScrape(!this.paused && this._mine.heap >= 0 && this._mine.dug > 0 ? 0.5 + Math.min(0.5, speed / 4) : 0);
    } else {
      this.audio.update(s, this._surf.type === SURFACE_GRASS, cockpit);
      this.audio.setScrape(0);
    }
    // music by the situation, birds and surf by the place
    const sound = this._sound;
    const racing = this.missions.mission();
    sound.started = this.started;
    sound.danger = this.combat.pirates.length > 0;
    sound.racing = !!racing && racing.kind === 'course' && this.missions.phase === 'course';
    sound.agl = this.driving ? 0 : Math.max(0, s.agl);
    sound.overLand = this._surf.type !== SURFACE_WATER;
    sound.green = this._surf.type === SURFACE_GRASS || this._surf.type === SURFACE_ASPHALT;
    sound.nearWater = this._surf.type === SURFACE_WATER;
    sound.underwater = under;
    sound.air = globals.uAir.value;
    // metres from the camera to the foot of the nearest waterfall
    let fall = -1;
    for (let i = 0; i < this.waterfalls.length; i++)
      for (const f of this.waterfalls[i].falls) {
        const d = f.position.distanceTo(this.camera.position);
        if (fall < 0 || d < fall) fall = d;
      }
    sound.fall = fall;
    this.soundtrack.update(sound, realDt);

    // ----- statistics and dynamic resolution -----
    const st = this.stats;
    const frameMs = realDt * 1000;
    st.frameMs += (frameMs - st.frameMs) * 0.05;
    st.fps = 1000 / st.frameMs;
    st.physicsMs += (physicsMs - st.physicsMs) * 0.05;
    st.renderMs += (renderMs - st.renderMs) * 0.05;
    st.cpuMs = performance.now() - frameStart;
    st.drawCalls = this.renderer.info.render.calls;
    st.triangles = this.renderer.info.render.triangles;
    st.steps = steps;
    st.pixelRatio = this.pixelRatio;
    if (performance.memory) st.memoryMB = performance.memory.usedJSHeapSize / 1048576;
    this._adaptResolution(frameMs, realDt);
    this._emit('frame', s);
  }

  _nearestTower(north, east) {
    let best = this.towers[0];
    let bestD = Infinity;
    for (const t of this.towers) {
      const d = Math.hypot(t.north - north, t.east - east);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best.position;
  }

  // GPU time of the frame, measured with a timer query where the browser allows it.
  _gpuTimerBegin() {
    if (this._gpuTimer === undefined) {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      this._gpuTimer = ext ? { gl, ext, pending: [], active: null } : null;
    }
    const t = this._gpuTimer;
    if (!t || t.pending.length >= 4) return;
    t.active = t.gl.createQuery();
    t.gl.beginQuery(t.ext.TIME_ELAPSED_EXT, t.active);
  }

  _gpuTimerEnd() {
    const t = this._gpuTimer;
    if (!t || !t.active) return;
    const gl = t.gl;
    gl.endQuery(t.ext.TIME_ELAPSED_EXT);
    t.pending.push(t.active);
    t.active = null;
    while (t.pending.length && gl.getQueryParameter(t.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = t.pending.shift();
      if (!gl.getParameter(t.ext.GPU_DISJOINT_EXT)) {
        const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        this.stats.gpuMs = this.stats.gpuMs ? this.stats.gpuMs + (ms - this.stats.gpuMs) * 0.05 : ms;
        if (ms > (this.stats.gpuMaxMs || 0)) this.stats.gpuMaxMs = ms;
      }
      gl.deleteQuery(q);
    }
  }

  // Lowers the render resolution when frames get slow and restores it when there is headroom.
  _adaptResolution(frameMs, dt) {
    if (!this.dynamicResolution) return;
    this._slow = frameMs > 19.5 ? (this._slow || 0) + dt : 0;
    this._fast = frameMs < 17.2 ? (this._fast || 0) + dt : 0;
    let target = this.pixelRatio;
    if (this._slow > 1.0 && this.pixelRatio > 0.6) {
      target = Math.max(0.6, this.pixelRatio - 0.1);
      this._slow = 0;
    } else if (this._fast > 6 && this.pixelRatio < this.maxPixelRatio) {
      target = Math.min(this.maxPixelRatio, this.pixelRatio + 0.1);
      this._fast = 0;
    }
    if (target !== this.pixelRatio) {
      this.pixelRatio = target;
      this.renderer.setPixelRatio(target);
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
  }
}
