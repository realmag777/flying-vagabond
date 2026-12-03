// Input devices -> one control object. Keyboard, mouse yoke and gamepad are merged here and the
// result goes to the flight core through the same setControls() call that the test pilot uses.
// Browser-reserved shortcuts (Ctrl+W/T/N, F5, F11, Alt menu) are never used.

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

import { t } from '../i18n.js';

export const KEY_HELP = [
  [t('Стрелки ↑ ↓'), t('ручка от себя / на себя (тангаж)')],
  [t('Стрелки ← →'), t('крен влево / вправо')],
  ['A / D', t('педали: нос влево / вправо')],
  ['W / S', t('газ больше / меньше')],
  ['F / V', t('закрылки выпустить / убрать на одну ступень')],
  [t('Пробел'), t('тормоза (держать)')],
  ['B', t('стояночный тормоз')],
  ['T / Y', t('триммер: нос вверх / вниз')],
  [t('C или 1–4'), t('камера: кабина, сзади, облёт, вышка')],
  ['M', t('мышь как штурвал (ещё раз M или Esc — отпустить)')],
  ['X', t('поставить ручку и педали в центр (у вертолёта — ещё и рычаг шага: висеть)')],
  ['P', t('пауза')],
  ['R', t('начать заново на полосе')],
  ['K / L', t('сохранить игру / загрузить последнее сохранение')],
  ['J', t('карта и задания')],
  ['E', t('сбросить груз или воду (в заданиях со сбросом); на воде стоя — забросить удочку и подсечь')],
  ['Q', t('огонь из пулемёта (держать; пулемёт покупается в ангаре)')],
  ['G', t('ангар: аппараты, улучшения, оружие')],
  ['O', t('рынок: купить и продать товары, цены на островах')],
  ['I', t('дело: способы заработать, карьеры')],
  ['Z', t('музыка и звуки природы: включить / выключить')],
  ['U', t('единицы: км/ч и метры / узлы и футы')],
  ['N', t('карта: показать / масштаб / скрыть')],
  ['H', t('эта справка')],
  ['F2', t('панель разработчика')],
];

export const DEFAULT_INPUT_SETTINGS = {
  sensitivity: 1.0, // overall stick sensitivity
  expo: 0.35, // 0 = linear, 1 = very soft around the centre
  keyRate: 3.6, // how fast a held key deflects the stick, 1/s
  keyReturn: 6, // how fast it returns to the centre, 1/s
  mouseSensitivity: 0.0022, // stick travel per pixel
  gamepad: {
    deadzone: 0.08,
    rollAxis: 0,
    pitchAxis: 1,
    yawAxis: 2,
    throttleAxis: -1, // -1: throttle on the triggers / buttons
    invertPitch: false,
    invertRoll: false,
    invertYaw: false,
    invertThrottle: true,
    offsets: [0, 0, 0, 0, 0, 0, 0, 0], // calibration: axis values at rest
  },
};

export class Input {
  constructor(element, settings) {
    this.element = element;
    this.settings = settings;
    this.keys = new Set();
    this.pressed = []; // key codes pressed since the last frame (for one-shot actions)
    this.keyPitch = 0;
    this.keyRoll = 0;
    this.keyYaw = 0;
    this.mousePitch = 0;
    this.mouseRoll = 0;
    this.mouseYoke = false;
    this.lookDX = 0; // mouse drag for the cameras
    this.lookDY = 0;
    this.wheel = 0;
    this.dragging = false;
    this.throttle = 0;
    this.flaps = 0;
    this.parkingBrake = 1;
    this.trim = 0;
    this.gamepadIndex = -1;
    this.gamepadPrevButtons = [];
    this.gamepadAxes = [];
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, brakeLeft: 0, brakeRight: 0, parkingBrake: 1, trim: 0 };

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return; // leave browser shortcuts alone
      // typing in a text field of the dev panel must not fly the aircraft
      const t = e.target;
      if (
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        (t instanceof HTMLInputElement && (t.type === 'text' || t.type === 'number'))
      ) {
        if (e.code === 'F2') this.pressed.push(e.code);
        return;
      }
      if (!e.repeat) this.pressed.push(e.code);
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'F2') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    element.addEventListener('mousedown', (e) => {
      if (e.button === 0 || e.button === 2) this.dragging = true;
    });
    window.addEventListener('mouseup', () => (this.dragging = false));
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === element && this.mouseYoke) {
        this.mouseRoll = clamp(this.mouseRoll + e.movementX * this.settings.mouseSensitivity, -1, 1);
        this.mousePitch = clamp(this.mousePitch + e.movementY * this.settings.mouseSensitivity, -1, 1);
      } else if (this.dragging || (this.freeLook && document.pointerLockElement === element)) {
        this.lookDX += e.movementX;
        this.lookDY += e.movementY;
      }
    });
    element.addEventListener('wheel', (e) => (this.wheel += Math.sign(e.deltaY)), { passive: true });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== element) this.mouseYoke = false;
    });
    window.addEventListener('gamepadconnected', (e) => (this.gamepadIndex = e.gamepad.index));
    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.gamepadIndex === e.gamepad.index) this.gamepadIndex = -1;
    });
  }

  toggleMouseYoke() {
    if (this.mouseYoke) {
      this.mouseYoke = false;
      document.exitPointerLock?.();
    } else {
      this.mouseYoke = true;
      this.mousePitch = 0;
      this.mouseRoll = 0;
      this.element.requestPointerLock?.();
    }
  }

  centre() {
    this.mousePitch = 0;
    this.mouseRoll = 0;
    this.keyPitch = 0;
    this.keyRoll = 0;
    this.keyYaw = 0;
  }

  // Sets the stored lever positions (used when the aircraft is re-placed).
  setLevers({ throttle, flaps, parkingBrake, trim }) {
    if (throttle !== undefined) this.throttle = throttle;
    if (flaps !== undefined) this.flaps = flaps;
    if (parkingBrake !== undefined) this.parkingBrake = parkingBrake;
    if (trim !== undefined) this.trim = trim;
  }

  // Captures the current gamepad axis values as the rest position.
  calibrateGamepad() {
    const pad = this._pad();
    if (!pad) return false;
    this.settings.gamepad.offsets = Array.from(pad.axes);
    return true;
  }

  _pad() {
    if (this.gamepadIndex < 0 || !navigator.getGamepads) return null;
    return navigator.getGamepads()[this.gamepadIndex] || null;
  }

  // One-shot key presses since the previous call.
  takePressed() {
    const p = this.pressed;
    this.pressed = [];
    return p;
  }

  _shape(x) {
    const e = this.settings.expo;
    return clamp((1 - e) * x + e * x * x * x, -1, 1) * this.settings.sensitivity;
  }

  // dt: real seconds since the previous frame; flapDetents: number of flap positions.
  update(dt, flapDetents) {
    const k = this.keys;
    const s = this.settings;
    const axis = (value, positive, negative) => {
      const target = (k.has(positive) ? 1 : 0) - (k.has(negative) ? 1 : 0);
      const rate = target !== 0 ? s.keyRate : s.keyReturn;
      const d = target - value;
      const step = rate * dt;
      return Math.abs(d) <= step ? target : value + Math.sign(d) * step;
    };
    this.keyPitch = axis(this.keyPitch, 'ArrowDown', 'ArrowUp');
    this.keyRoll = axis(this.keyRoll, 'ArrowRight', 'ArrowLeft');
    const yawTarget = (k.has('KeyD') || k.has('KeyE') ? 1 : 0) - (k.has('KeyA') || k.has('KeyQ') ? 1 : 0);
    {
      const rate = yawTarget !== 0 ? s.keyRate : s.keyReturn;
      const d = yawTarget - this.keyYaw;
      const step = rate * dt;
      this.keyYaw = Math.abs(d) <= step ? yawTarget : this.keyYaw + Math.sign(d) * step;
    }
    if (k.has('KeyW')) this.throttle = clamp(this.throttle + 0.55 * dt, 0, 1);
    if (k.has('KeyS')) this.throttle = clamp(this.throttle - 0.55 * dt, 0, 1);
    if (k.has('KeyT')) this.trim = clamp(this.trim + 0.25 * dt, -1, 1);
    if (k.has('KeyY')) this.trim = clamp(this.trim - 0.25 * dt, -1, 1);
    let brake = k.has('Space') ? 1 : 0;

    let padPitch = 0;
    let padRoll = 0;
    let padYaw = 0;
    const pad = this._pad();
    this.gamepadAxes = pad ? pad.axes : [];
    if (pad) {
      const g = s.gamepad;
      const read = (index, invert) => {
        if (index < 0 || index >= pad.axes.length) return 0;
        let v = pad.axes[index] - (g.offsets[index] || 0);
        v = Math.abs(v) < g.deadzone ? 0 : (v - Math.sign(v) * g.deadzone) / (1 - g.deadzone);
        return clamp(invert ? -v : v, -1, 1);
      };
      padRoll = read(g.rollAxis, g.invertRoll);
      padPitch = read(g.pitchAxis, g.invertPitch); // stick back (positive) pulls the nose up
      padYaw = read(g.yawAxis, g.invertYaw);
      if (g.throttleAxis >= 0 && g.throttleAxis < pad.axes.length) {
        const raw = clamp(pad.axes[g.throttleAxis], -1, 1);
        this.throttle = clamp(((g.invertThrottle ? -raw : raw) + 1) / 2, 0, 1);
      } else if (pad.buttons.length > 7) {
        this.throttle = clamp(this.throttle + (pad.buttons[7].value - pad.buttons[6].value) * 0.6 * dt, 0, 1);
      }
      const pressedNow = pad.buttons.map((b) => b.pressed);
      const hit = (i) => pressedNow[i] && !this.gamepadPrevButtons[i];
      if (pad.buttons.length > 13) {
        if (hit(13)) this.flaps = Math.min(flapDetents - 1, this.flaps + 1);
        if (hit(12)) this.flaps = Math.max(0, this.flaps - 1);
      }
      if (pad.buttons.length > 0 && pressedNow[0]) brake = 1;
      this.gamepadPrevButtons = pressedNow;
    }

    const o = this.out;
    o.pitch = this._shape(clamp(this.keyPitch + this.mousePitch + padPitch, -1, 1));
    o.roll = this._shape(clamp(this.keyRoll + this.mouseRoll + padRoll, -1, 1));
    o.yaw = clamp(this.keyYaw + padYaw, -1, 1);
    o.throttle = this.throttle;
    o.flaps = this.flaps;
    o.brakeLeft = brake;
    o.brakeRight = brake;
    o.parkingBrake = this.parkingBrake;
    o.trim = this.trim;
    return o;
  }
}
