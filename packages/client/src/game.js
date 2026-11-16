// The game: owns the simulation, the world, the renderer, input, instruments and sound, and runs the
// frame loop. Physics advances in fixed steps; the picture is interpolated between two physics states.

import * as THREE from 'three';
import { FlightSim, Assists, settingsForRealism, makeSurfaceTable, trimSim, DT, KT, SURFACE_GRASS } from '../../flight-core/src/index.js';
import { Recorder } from './recorder.js';
import { TerrainWorld } from './world/terrain-world.js';
import { TerrainRenderer } from './render/terrain.js';
import { createSky, createOcean, createClouds } from './render/environment.js';
import { createTrees, createAirfieldBuildings, createShadow } from './render/objects.js';
import { createAircraftModel } from './render/aircraft-model.js';
import { CameraRig, CAMERA_MODES, CAMERA_NAMES } from './render/cameras.js';
import { globals, setSun } from './render/common.js';
import { Input, DEFAULT_INPUT_SETTINGS } from './input/input.js';
import { Hud } from './ui/hud.js';
import { GameAudio } from './audio/audio.js';

const GEAR_HEIGHT = 1.27; // centre of gravity above the ground when standing, m
const MAX_STEPS_PER_FRAME = 16;

const CRASH_TEXT = {
  hard_landing: 'Слишком жёсткая посадка',
  structure_strike: 'Удар о землю крылом, хвостом или фюзеляжем',
  prop_strike: 'Винт задел землю',
  gear_collapse: 'Шасси не выдержало удара',
  water: 'Приводнение: этот самолёт на воду не садится',
  overstress: 'Перегрузка разрушила самолёт',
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
    this.listeners = { frame: [], step: [], reset: [], aircraft: [] };
    this.realism = Number(localStorage.getItem('fv.realism') ?? 35);
    const savedAircraft = localStorage.getItem('fv.aircraft');
    // the aircraft file currently flown (the dev panel edits a copy of it)
    this.aircraftJson = data.aircraftList.find((a) => a.id === savedAircraft) || data.aircraftList[0];
    this.aircraftId = this.aircraftJson.id;
    this.settings = null; // resolved assist, core and input settings
    this.stats = { fps: 0, frameMs: 0, physicsMs: 0, renderMs: 0, drawCalls: 0, triangles: 0, steps: 0, pixelRatio: 1, memoryMB: 0, chunks: 0 };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
    THREE.ColorManagement.enabled = false;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.pixelRatio = this.maxPixelRatio;
    this.dynamicResolution = true;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 1.2, 95000);

    this.inputSettings = structuredClone(DEFAULT_INPUT_SETTINGS);
    this.input = new Input(canvas, this.inputSettings);
    this.hud = new Hud(hudCanvas);
    this.audio = new GameAudio();
    setSun(38, 135);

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

  // Builds the world from the generated terrain and compiles every shader before the first frame.
  build(terrain) {
    const { data } = this;
    this.terrain = terrain;
    this.world = new TerrainWorld(terrain, data.airfield);
    this.sim = new FlightSim({
      aircraft: this.aircraftJson,
      surfaces: makeSurfaceTable(data.surfaces),
      world: this.world,
      seed: 20261116,
    });
    this.assists = new Assists(this.sim, data.airfield.runway);
    this.recorder = new Recorder();
    this.setRealism(this.realism);

    this.sky = createSky();
    this.terrainRenderer = new TerrainRenderer(terrain, data.airfield);
    this.ocean = createOcean(this.terrainRenderer.heightTexture, terrain.size, terrain.grid);
    this.clouds = createClouds();
    this.trees = createTrees(terrain.trees, terrain.size);
    this.buildings = createAirfieldBuildings(data.airfield, this.world);
    this.model = createAircraftModel();
    this.shadow = createShadow();
    this.scene.add(this.sky, this.terrainRenderer.group, this.ocean, this.trees, this.buildings, this.model.root, this.shadow, this.clouds);
    this.rig = new CameraRig(this.camera, this.model.eye, this.buildings.userData.tower);

    this.reset('runway');
    this._syncPose(1);
    this.rig.update(this.position, this.quaternion, this.sim.getState().heading, 0, 0, 0, 0.016);
    this.terrainRenderer.update(this.camera);
    // show every part once so that all shader variants are compiled now, not in flight
    this.model.setCockpitView(true);
    this.renderer.compile(this.scene, this.camera);
    this.model.setCockpitView(false);
    this.renderer.compile(this.scene, this.camera);
  }

  // Switches to another aircraft file and puts it on the runway.
  setAircraft(id) {
    const json = this.data.aircraftList.find((a) => a.id === id);
    if (!json) return;
    this.aircraftJson = json;
    this.aircraftId = id;
    try {
      localStorage.setItem('fv.aircraft', id);
    } catch {
      // not remembered without storage
    }
    this.sim.setAircraft(json);
    this.reset('runway');
    this._emit('aircraft', json);
    if (!this.started) this.preview();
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
    this.terrainRenderer.update(this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  // Places the aircraft: 'runway' (standing on the threshold), 'final' (on the approach),
  // 'cruise' (level flight above the island).
  reset(where = 'runway') {
    const sim = this.sim;
    const rw = this.data.airfield.runway;
    const course = (rw.headingDeg * Math.PI) / 180;
    const elevation = this.data.airfield.elevation || 0;
    const speeds = sim.ac.json.speeds || { approach: 65 * KT, cruise: 100 * KT };
    const along = (d) => ({ north: rw.north + Math.cos(course) * d, east: rw.east + Math.sin(course) * d });
    sim.reset();
    this.assists.reset();
    if (this.recorder.mode === 'playing') this.recorder.stop();
    this.input.centre();
    if (where === 'runway') {
      const p = along(-rw.length / 2 + 30);
      sim.setState({ ...p, altitude: elevation + GEAR_HEIGHT + 0.05, heading: course, pitch: 0.04, roll: 0, u: 0, v: 0, w: 0, rpm: 700 });
      sim.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, parkingBrake: 1, brakeLeft: 0, brakeRight: 0, trim: 0 });
      sim.snapControls();
      sim.advance(2.5);
      this.input.setLevers({ throttle: 0, flaps: 0, parkingBrake: 1, trim: 0 });
    } else {
      const final = where === 'final' || where === 'short_final';
      const distance = where === 'final' ? 3000 : where === 'short_final' ? 1000 : 0;
      const p = final ? along(-rw.length / 2 - distance) : { north: rw.north + 1500, east: rw.east };
      const height = where === 'final' ? 300 : where === 'short_final' ? 80 : 1000;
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
    this.accumulator = 0;
    this._capture(this.currPosition, this.currQuaternion);
    this.prevPosition.copy(this.currPosition);
    this.prevQuaternion.copy(this.currQuaternion);
    if (this.rig) this.rig.chaseInitialised = false;
    this.ui.hideCrash();
    this._emit('reset', where);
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

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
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
    if (!this.frameId && !document.hidden) this.frameId = requestAnimationFrame((t) => this._frame(t));
  }

  togglePause() {
    this.paused = !this.paused;
  }

  _handleKeys() {
    const sim = this.sim;
    for (const code of this.input.takePressed()) {
      this.audio.start();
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
          this.input.centre();
          this.rig.centre();
          break;
        case 'KeyP':
          this.togglePause();
          break;
        case 'KeyR':
          this.reset('runway');
          break;
        case 'KeyU':
          this.hud.metric = !this.hud.metric;
          break;
        case 'KeyH':
          this.ui.toggleHelp();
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
    const sim = this.sim;
    const input = this.input;

    this._handleKeys();
    const controls = input.update(realDt, sim.ac.flapsDeg.length);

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
    if (s.crashed && !this.crashShown) {
      this.crashShown = true;
      this.audio.thump(1);
      this.ui.showCrash(CRASH_TEXT[s.crashReason] || s.crashReason);
    } else if (!s.crashed) {
      this.crashShown = false;
    }

    // ----- picture -----
    globals.uTime.value = sim.t;
    this.model.root.position.copy(this.position);
    this.model.root.quaternion.copy(this.quaternion);
    this.model.update(s, this.paused ? 0 : realDt * this.timeScale);
    const cockpit = this.rig.mode === 'cockpit';
    this.model.setCockpitView(cockpit);
    this.camera.near = cockpit ? 0.35 : 1.2;
    this.camera.updateProjectionMatrix();
    this.rig.update(this.position, this.quaternion, s.heading, input.lookDX, input.lookDY, input.wheel, realDt);
    input.lookDX = 0;
    input.lookDY = 0;
    input.wheel = 0;

    // ground shadow under the aircraft
    this.world.surface(s.position.north, s.position.east, this._surf);
    const groundY = this._surf.height;
    const above = s.position.altitude - groundY;
    this.shadow.visible = above < 120 && !cockpit;
    if (this.shadow.visible) {
      this.shadow.position.set(this.position.x, groundY + 0.06, this.position.z);
      this.shadow.rotation.y = -s.heading;
      this.shadow.material.uniforms.uStrength.value = 0.45 * Math.max(0, 1 - above / 120);
    }

    this.sky.position.copy(this.camera.position);
    this.ocean.userData.follow(this.camera);
    this.clouds.userData.follow(this.camera);
    this.terrainRenderer.update(this.camera);
    const renderStart = performance.now();
    this._gpuTimerBegin();
    this.renderer.render(this.scene, this.camera);
    this._gpuTimerEnd();
    const renderMs = performance.now() - renderStart;

    this.hud.draw(s, {
      camera: CAMERA_NAMES[this.rig.mode],
      paused: this.paused,
      parkingBrake: input.parkingBrake,
      brake: controls.brakeLeft,
      trim: input.trim,
      mouseYoke: input.mouseYoke,
    });
    this.audio.update(s, this._surf.type === SURFACE_GRASS, cockpit);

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
    st.chunks = this.terrainRenderer.visibleChunks;
    st.pixelRatio = this.pixelRatio;
    if (performance.memory) st.memoryMB = performance.memory.usedJSHeapSize / 1048576;
    this._adaptResolution(frameMs, realDt);
    this._emit('frame', s);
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
