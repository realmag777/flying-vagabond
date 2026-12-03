// The first flight: a short chain of hints that takes a newcomer from the parking brake to level
// flight. Pure rules: it only looks at the state of the craft and says which hint is due.
//
// Each step has a text and a condition; when the condition holds the next step comes. A crash or a
// new start on the ground takes the chain back to the beginning. After the last step the coach is
// done for good (the game remembers it).

import { t } from './text.js';

export const DEFAULT_COACH_CONFIG = {
  climbTo: 200, // m above the ground the newcomer is asked to climb to
  turnBy: 80, // degrees of the first turn
  cruiseLow: 0.3, // "half throttle" is anything between these
  cruiseHigh: 0.7,
  cruiseHold: 2, // s the throttle has to stay there
  lastSeconds: 25, // s the closing words stay on the screen
};

const turned = (a, b) => {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return (d * 180) / Math.PI;
};

export class Coach {
  constructor(config = {}) {
    this.config = { ...DEFAULT_COACH_CONFIG, ...config };
    this.active = false;
    this.done = false;
    this.step = 0;
    this.rotateKmh = 100;
    this._t = 0;
    this._heading = 0;
    this._hold = 0;
    // view: { parkingBrake, throttle, onGround, agl, heading, crashed }
    this.steps = [
      { text: () => t('Сними стояночный тормоз — клавиша B.'), done: (v) => v.parkingBrake < 0.5 },
      { text: () => t('Дай полный газ — держи W, пока полоска «ГАЗ» не дойдёт до конца.'), done: (v) => v.throttle > 0.9 || !v.onGround },
      {
        text: () => t('Самолёт разгоняется сам. На {0} км/ч плавно потяни на себя — стрелка ↓ — и держи, пока не оторвёшься.', this.rotateKmh),
        done: (v) => !v.onGround && v.agl > 5,
      },
      {
        text: () => t('Летишь! Отпусти стрелку и набери {0} метров — высота справа.', this.config.climbTo),
        done: (v) => v.agl > this.config.climbTo,
      },
      {
        text: () =>
          t(
            'Теперь поверни: держи ← или →. Самолёт накренится и пойдёт ровным кругом. Сделай четверть круга и отпусти стрелку — он выровняется сам.',
          ),
        done: (v) => turned(v.heading, this._heading) > this.config.turnBy,
      },
      {
        text: () => t('Убавь газ примерно до половины — клавиша S. На полном газу летают только на взлёте.'),
        done: (v, dt) => {
          this._hold = v.throttle > this.config.cruiseLow && v.throttle < this.config.cruiseHigh ? this._hold + dt : 0;
          return this._hold >= this.config.cruiseHold;
        },
      },
      {
        text: () =>
          t(
            'Дальше — куда хочешь. Жёлтый столб света — задание (J — карта и список). Строка «✦ рядом что-то необычное» ведёт к спрятанным находкам. У полосы стоят ворота в кубический мир. Посадка: закрылки F, газ убрать, над полосой плавно на себя. H — все клавиши.',
          ),
        done: () => this._t > this.config.lastSeconds,
      },
    ];
  }

  // rotateKmh: the speed at which this craft is lifted off the runway.
  start(rotateKmh) {
    this.active = !this.done;
    this.step = 0;
    this.rotateKmh = Math.round(rotateKmh / 5) * 5;
    this._enter({ heading: 0 });
  }

  _enter(view) {
    this._t = 0;
    this._hold = 0;
    this._heading = view.heading;
  }

  // The newcomer does not want to be taught.
  skip() {
    this.active = false;
    this.done = true;
  }

  // Returns { text, step (from 1), of } while there is something to say, null otherwise.
  update(view, dt) {
    if (!this.active) return null;
    // a crash, or back on the ground after the first steps were passed in the air: start again
    if (view.crashed) {
      this.step = 0;
      this._enter(view);
      return null;
    }
    this._t += dt;
    const step = this.steps[this.step];
    if (step.done(view, dt)) {
      this.step++;
      this._enter(view);
      if (this.step >= this.steps.length) {
        this.active = false;
        this.done = true;
        return null;
      }
    }
    return { text: this.steps[this.step].text(), step: this.step + 1, of: this.steps.length };
  }
}
