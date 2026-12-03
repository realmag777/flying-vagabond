// Developer panel (F2): the "levers".
//   Realism   master slider, presets, every assist separately, export / import as JSON
//   Aircraft  live editing of every number of the aircraft file
//   Flight    time control, quick repositioning, flight recorder
//   Missions  levers of the cargo missions, coins, saved games
//   Telemetry graphs of the last 30 seconds
//   Controls  sensitivity, gamepad mapping and calibration
//   Weather   wind, turbulence, clouds, sun

import { ASSIST_KEYS } from '../../../flight-core/src/index.js';
import { globals, setSun, sun } from '../render/common.js';

const ASSIST_LABELS = {
  autoCoordination: 'Автокоординация разворота (руль направления сам)',
  pitchDamper: 'Демпфер тангажа',
  rollDamper: 'Демпфер крена',
  wingLeveler: 'Возврат крыльев в горизонт',
  bankLimiter: 'Ограничитель крена (держишь стрелку — ровный разворот)',
  alphaLimiter: 'Ограничитель угла атаки (защита от сваливания и удара хвостом)',
  autoTrim: 'Удержание наклона носа',
  landingAssist: 'Помощь при посадке (выравнивание у земли и воды)',
  verticalHold: 'Вертолёт: рычаг шага задаёт «вверх-вниз», середина — висеть',
  groundAssist: 'Помощь на земле (удержание оси полосы)',
};
const SIM_LABELS = {
  propEffects: 'Эффекты винта (реактивный момент, P-фактор, струя)',
  turbulence: 'Турбулентность и порывы',
  damageTolerance: 'Допуск по жёсткости посадки и ударам (×)',
  asymmetricStall: 'Сваливание на крыло',
  stallHysteresis: 'Затяжной срыв (гистерезис)',
};
const PHASE_TEXT = { none: 'нет рейса', toPickup: 'летим за грузом', loading: 'погрузка', carrying: 'груз на борту', unloading: 'разгрузка' };
const INPUT_LABELS = { sensitivity: 'Чувствительность ручки', expo: 'Мягкость около центра (экспонента)' };

const CHANNELS = [
  { key: 'alpha', label: 'Угол атаки, °', get: (s) => (s.alpha * 180) / Math.PI },
  { key: 'beta', label: 'Скольжение, °', get: (s) => (s.beta * 180) / Math.PI },
  { key: 'ias', label: 'Скорость, уз', get: (s) => s.ias / 0.514444 },
  { key: 'vs', label: 'Вертикальная, фт/мин', get: (s) => s.verticalSpeed / 0.00508 },
  { key: 'nz', label: 'Перегрузка', get: (s) => s.loadFactor },
  { key: 'cl', label: 'CL', get: (s) => s.CL },
  { key: 'cd', label: 'CD', get: (s) => s.CD },
  { key: 'rpm', label: 'Обороты', get: (s) => s.rpm },
  { key: 'thrust', label: 'Тяга, Н', get: (s) => s.thrust },
  { key: 'gearN', label: 'Носовая стойка, Н', get: (s) => s.gearLoad[0] },
  { key: 'gearL', label: 'Левая стойка, Н', get: (s) => s.gearLoad[1] },
  { key: 'gearR', label: 'Правая стойка, Н', get: (s) => s.gearLoad[2] },
];
const HISTORY = 600; // 30 s at 20 samples per second

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node[k] = v;
  }
  node.append(...children);
  return node;
}

export function createDevPanel(game, root) {
  const panel = el('div', { class: 'fv-dev fv-hidden' });
  const header = el('div', { class: 'fv-dev-head' });
  const perf = el('div', { class: 'fv-dev-perf' });
  const tabs = el('div', { class: 'fv-dev-tabs' });
  const body = el('div', { class: 'fv-dev-body' });
  header.append(el('b', { text: 'Панель разработчика' }), el('span', { class: 'fv-dev-hint', text: 'F2 — закрыть' }));
  panel.append(header, perf, tabs, body);
  root.append(panel);
  const overlay = el('canvas', { class: 'fv-telemetry fv-hidden' });
  root.append(overlay);
  // give the keyboard back to the game after using a slider, a switch or a button
  panel.addEventListener('change', (e) => {
    if (e.target.type === 'range' || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') e.target.blur();
  });
  panel.addEventListener('click', (e) => {
    if (e.target.tagName === 'BUTTON') e.target.blur();
  });

  const pages = {};
  let current = '';
  const addPage = (id, title, build) => {
    const page = el('div', { class: 'fv-dev-page fv-hidden' });
    pages[id] = { page, refresh: build(page) || (() => {}) };
    body.append(page);
    tabs.append(
      el('button', {
        text: title,
        onclick: () => show(id),
        id: 'fv-tab-' + id,
      }),
    );
  };
  const show = (id) => {
    current = id;
    for (const [key, p] of Object.entries(pages)) {
      p.page.classList.toggle('fv-hidden', key !== id);
      document.getElementById('fv-tab-' + key).classList.toggle('fv-active', key === id);
    }
    pages[id].refresh();
  };

  // generic controls
  const slider = (label, min, max, step, get, set) => {
    const value = el('span', { class: 'fv-val' });
    const input = el('input', { type: 'range', min, max, step });
    const sync = () => {
      input.value = get();
      value.textContent = Number(get()).toFixed(step < 0.01 ? 4 : step < 1 ? 2 : 0);
    };
    input.addEventListener('input', () => {
      set(Number(input.value));
      sync();
    });
    sync();
    const row = el('label', { class: 'fv-row' }, el('span', { class: 'fv-label', text: label }), input, value);
    row.sync = sync;
    return row;
  };
  const checkbox = (label, get, set) => {
    const input = el('input', { type: 'checkbox' });
    const sync = () => (input.checked = !!get());
    input.addEventListener('change', () => set(input.checked));
    sync();
    const row = el('label', { class: 'fv-row' }, el('span', { class: 'fv-label', text: label }), input);
    row.sync = sync;
    return row;
  };
  const button = (text, onclick) => el('button', { text, onclick });
  const section = (title) => el('h4', { text: title });

  // ---------- realism ----------
  addPage('realism', 'Реализм', (page) => {
    const rows = [];
    const master = slider(
      'РЕАЛИЗМ (0 — аркада, 100 — как в жизни)',
      0,
      100,
      1,
      () => game.realism,
      (v) => {
        game.setRealism(v);
        rows.forEach((r) => r.sync());
        updateJson();
      },
    );
    master.classList.add('fv-master');
    const presetBar = el('div', { class: 'fv-bar' });
    for (const preset of game.data.presets) {
      presetBar.append(
        button(preset.name, () => {
          game.setRealism(preset.realism);
          refresh();
        }),
      );
    }
    page.append(master, presetBar, section('Помощники (0 — выключен, 1 — полностью)'));
    for (const key of ASSIST_KEYS) {
      const row = slider(
        ASSIST_LABELS[key],
        0,
        1,
        0.05,
        () => game.settings.assists[key],
        (v) => {
          game.settings.assists[key] = v;
          game.applySettings(game.settings);
          updateJson();
        },
      );
      rows.push(row);
      page.append(row);
    }
    page.append(section('Физика'));
    for (const key of Object.keys(SIM_LABELS)) {
      const isSwitch = typeof game.settings.sim[key] === 'boolean';
      const apply = (v) => {
        game.settings.sim[key] = v;
        game.applySettings(game.settings);
        updateJson();
      };
      const row = isSwitch
        ? checkbox(SIM_LABELS[key], () => game.settings.sim[key], apply)
        : slider(SIM_LABELS[key], key === 'damageTolerance' ? 0.5 : 0, key === 'damageTolerance' ? 5 : 1, 0.05, () => game.settings.sim[key], apply);
      rows.push(row);
      page.append(row);
    }
    page.append(section('Ручка'));
    for (const key of Object.keys(INPUT_LABELS)) {
      const row = slider(
        INPUT_LABELS[key],
        key === 'sensitivity' ? 0.3 : 0,
        key === 'sensitivity' ? 1.5 : 0.9,
        0.05,
        () => game.settings.input[key],
        (v) => {
          game.settings.input[key] = v;
          game.applySettings(game.settings);
          updateJson();
        },
      );
      rows.push(row);
      page.append(row);
    }

    // own presets, export and import
    page.append(section('Свои пресеты: сохранить, скопировать, вставить'));
    const nameInput = el('input', { type: 'text', placeholder: 'название пресета', class: 'fv-text' });
    const ownBar = el('div', { class: 'fv-bar' });
    const json = el('textarea', { class: 'fv-json', rows: 7, spellcheck: false });
    const status = el('span', { class: 'fv-dev-hint' });
    const loadOwn = () => {
      try {
        return JSON.parse(localStorage.getItem('fv.presets') || '{}');
      } catch {
        return {};
      }
    };
    const renderOwn = () => {
      ownBar.replaceChildren();
      for (const [name, preset] of Object.entries(loadOwn())) {
        ownBar.append(
          button(name, () => {
            game.realism = preset.realism ?? game.realism;
            game.applySettings(preset);
            refresh();
          }),
        );
      }
    };
    const updateJson = () => (json.value = JSON.stringify({ name: nameInput.value || 'Мой пресет', ...game.settings }, null, 1));
    page.append(
      el(
        'div',
        { class: 'fv-bar' },
        nameInput,
        button('Сохранить', () => {
          const all = loadOwn();
          all[nameInput.value || 'Мой пресет'] = structuredClone(game.settings);
          localStorage.setItem('fv.presets', JSON.stringify(all));
          renderOwn();
        }),
        button('Скопировать', async () => {
          try {
            await navigator.clipboard.writeText(json.value);
            status.textContent = 'скопировано';
          } catch {
            json.select();
            status.textContent = 'выделено — нажми Ctrl+C';
          }
        }),
        button('Применить из поля', () => {
          try {
            const preset = JSON.parse(json.value);
            if (!preset.assists || !preset.sim || !preset.input) throw new Error('нужны разделы assists, sim, input');
            game.realism = preset.realism ?? game.realism;
            game.applySettings(preset);
            if (preset.name) nameInput.value = preset.name;
            refresh();
            status.textContent = 'применено';
          } catch (error) {
            status.textContent = 'ошибка: ' + error.message;
          }
        }),
        status,
      ),
      ownBar,
      json,
    );
    const refresh = () => {
      master.sync();
      rows.forEach((r) => r.sync());
      renderOwn();
      updateJson();
    };
    // keep the JSON field from stealing game keys
    return refresh;
  });

  // ---------- aircraft ----------
  addPage('aircraft', 'Самолёт', (page) => {
    let original = structuredClone(game.aircraftJson);
    let working = structuredClone(original);
    const picker = el('div', { class: 'fv-bar' });
    const renderPicker = () => {
      picker.replaceChildren(el('span', { class: 'fv-label', text: 'Самолёт:' }));
      for (const a of game.data.aircraftList) {
        const b = button(a.name, () => game.setAircraft(a.id, { grant: true }));
        if (a.id === game.aircraftId) b.classList.add('fv-active');
        b.title = a.description || '';
        picker.append(b);
      }
    };
    const status = el('span', { class: 'fv-dev-hint', text: 'изменения действуют сразу' });
    const tree = el('div', { class: 'fv-tree' });
    const apply = () => {
      try {
        game.sim.setAircraft(working);
        status.textContent = 'применено';
      } catch (error) {
        status.textContent = 'ошибка: ' + error.message;
      }
    };
    const isTable = (v) => Array.isArray(v) && v.every((x) => typeof x === 'number' || (Array.isArray(x) && x.every((y) => typeof y === 'number')));
    const build = (object, container, path) => {
      for (const key of Object.keys(object)) {
        if (key === 'sources' || key === 'axes' || key === 'units' || key === 'id') continue;
        const value = object[key];
        const title = path ? `${path}.${key}` : key;
        if (typeof value === 'number') {
          const input = el('input', { type: 'number', step: 'any', value, class: 'fv-num' });
          input.addEventListener('input', () => {
            const v = Number(input.value);
            if (Number.isFinite(v)) {
              object[key] = v;
              apply();
            }
          });
          const source = original.sources?.[title] || original.sources?.[path] || '';
          container.append(el('label', { class: 'fv-row', title: source }, el('span', { class: 'fv-label', text: key }), input));
        } else if (typeof value === 'boolean') {
          const input = el('input', { type: 'checkbox', checked: value });
          input.addEventListener('change', () => {
            object[key] = input.checked;
            apply();
          });
          container.append(el('label', { class: 'fv-row' }, el('span', { class: 'fv-label', text: key }), input));
        } else if (typeof value === 'string') {
          container.append(
            el('div', { class: 'fv-row' }, el('span', { class: 'fv-label', text: key }), el('span', { class: 'fv-val', text: value })),
          );
        } else if (isTable(value)) {
          const area = el('textarea', { class: 'fv-json', rows: Math.min(8, value.length + 1), spellcheck: false, value: JSON.stringify(value) });
          area.addEventListener('input', () => {
            try {
              const parsed = JSON.parse(area.value);
              if (!isTable(parsed)) throw new Error('not a table');
              object[key] = parsed;
              area.classList.remove('fv-bad');
              apply();
            } catch {
              area.classList.add('fv-bad');
            }
          });
          container.append(
            el(
              'div',
              { class: 'fv-row fv-col', title: original.sources?.[title] || '' },
              el('span', { class: 'fv-label', text: key + ' (таблица)' }),
              area,
            ),
          );
        } else if (Array.isArray(value)) {
          const group = el('details', {}, el('summary', { text: `${key} [${value.length}]` }));
          value.forEach((item, i) => {
            const sub = el(
              'details',
              {},
              el('summary', { text: item.name || item.deg !== undefined ? `${item.name ?? item.deg + '°'}` : String(i) }),
            );
            build(item, sub, `${title}[${i}]`);
            group.append(sub);
          });
          container.append(group);
        } else if (value && typeof value === 'object') {
          const group = el('details', { open: !path }, el('summary', { text: key }));
          build(value, group, title);
          container.append(group);
        }
      }
    };
    const rebuild = () => {
      tree.replaceChildren();
      build(working, tree, '');
    };
    const io = el('textarea', { class: 'fv-json', rows: 4, spellcheck: false, placeholder: 'сюда можно вставить файл самолёта целиком (JSON)' });
    page.append(
      picker,
      el(
        'div',
        { class: 'fv-bar' },
        button('Сбросить к исходному', () => {
          working = structuredClone(original);
          apply();
          rebuild();
        }),
        button('Скопировать файл', async () => {
          io.value = JSON.stringify(working, null, 1);
          try {
            await navigator.clipboard.writeText(io.value);
            status.textContent = 'скопировано';
          } catch {
            io.select();
          }
        }),
        button('Применить из поля', () => {
          try {
            const parsed = JSON.parse(io.value);
            game.sim.setAircraft(parsed);
            working = parsed;
            rebuild();
            status.textContent = 'применено';
          } catch (error) {
            status.textContent = 'ошибка: ' + error.message;
          }
        }),
        status,
      ),
      el('p', { class: 'fv-dev-hint', text: 'Наведи на параметр — покажу, откуда взято число.' }),
      tree,
      io,
    );
    rebuild();
    renderPicker();
    game.on('aircraft', (json) => {
      original = structuredClone(json);
      working = structuredClone(json);
      rebuild();
      renderPicker();
    });
  });

  // ---------- missions: levers, coins, saved games ----------
  addPage('missions', 'Рейсы', (page) => {
    const ms = game.missions;
    const cfg = ms.config;
    const status = el('p', { class: 'fv-dev-hint' });
    const rows = [
      slider(
        'Радиус круга, м',
        8,
        60,
        1,
        () => cfg.radius,
        (v) => (cfg.radius = v),
      ),
      slider(
        '«Остановился» — скорость ниже, м/с',
        0.5,
        8,
        0.5,
        () => cfg.stopSpeed,
        (v) => (cfg.stopSpeed = v),
      ),
      slider(
        'Погрузка, с',
        1,
        30,
        1,
        () => cfg.loadSeconds,
        (v) => (cfg.loadSeconds = v),
      ),
      slider(
        'Разгрузка, с',
        1,
        30,
        1,
        () => cfg.unloadSeconds,
        (v) => (cfg.unloadSeconds = v),
      ),
      checkbox(
        'Все задания открыты (без цепочек)',
        () => !!cfg.unlockAll,
        (v) => (cfg.unlockAll = v),
      ),
      slider(
        'Множитель наград',
        0.1,
        5,
        0.1,
        () => cfg.rewardFactor,
        (v) => (cfg.rewardFactor = v),
      ),
      slider(
        'Доля награды за повторный рейс',
        0,
        1,
        0.05,
        () => cfg.repeatRewardFactor,
        (v) => (cfg.repeatRewardFactor = v),
      ),
      slider(
        'Штраф за аварию с грузом, монет',
        0,
        500,
        10,
        () => cfg.crashPenalty,
        (v) => (cfg.crashPenalty = v),
      ),
      slider(
        'Монеты',
        0,
        30000,
        50,
        () => ms.coins,
        (v) => (ms.coins = v),
      ),
    ];
    const jump = el('div', { class: 'fv-bar' });
    jump.append(
      button('Поставить в круг (куда ведёт рейс)', () => {
        const point = ms.target();
        if (point) game.placeAt(point);
      }),
      button('Карта заданий (J)', () => game.ui.toggleJournal()),
      button('Ангар (G)', () => game.ui.toggleHangar()),
      button('Выдать все аппараты', () => {
        for (const a of game.data.aircraftList) if (!game.hangar.owns(a.id)) game.hangar.owned[a.id] = { levels: {} };
      }),
      button('Сбросить весь прогресс', () => {
        ms.reset();
        game.hangar.reset();
        game.reputation.reset();
        game._devUnlock();
        game.sim.payload = 0;
      }),
    );
    const cc = game.combat.config;
    const here = () => {
      const s = game.sim.getState();
      return { north: s.position.north, east: s.position.east, altitude: s.position.altitude, heading: s.heading };
    };
    const pirateRows = [
      checkbox(
        'Пираты включены',
        () => cc.enabled,
        (v) => (cc.enabled = v),
      ),
      slider(
        'Нападений в минуту с грузом',
        0,
        3,
        0.05,
        () => cc.perMinuteLoaded,
        (v) => (cc.perMinuteLoaded = v),
      ),
      slider(
        'Нападений в минуту без груза',
        0,
        3,
        0.01,
        () => cc.perMinuteEmpty,
        (v) => (cc.perMinuteEmpty = v),
      ),
      slider(
        'Нападения на воде, доля от воздушных',
        0,
        3,
        0.1,
        () => cc.seaRate,
        (v) => (cc.seaRate = v),
      ),
      slider(
        'Нападения у Луны, во сколько раз чаще',
        0,
        6,
        0.25,
        () => cc.moonRate,
        (v) => (cc.moonRate = v),
      ),
      slider(
        'Доля нападений стаей',
        0,
        1,
        0.05,
        () => cc.packChance,
        (v) => (cc.packChance = v),
      ),
      slider(
        'Скорость пирата не меньше, м/с',
        40,
        300,
        5,
        () => cc.pirateSpeed,
        (v) => (cc.pirateSpeed = v),
      ),
      slider(
        'Во сколько раз пират быстрее тебя (0 — не подстраивается)',
        0,
        2,
        0.05,
        () => cc.pirateEdge,
        (v) => (cc.pirateEdge = v),
      ),
      slider(
        'Здоровье пирата',
        10,
        300,
        5,
        () => cc.pirateHealth,
        (v) => (cc.pirateHealth = v),
      ),
      checkbox(
        'Пираты сбивают (выкл. — только грабят)',
        () => cc.lethal,
        (v) => (cc.lethal = v),
      ),
      slider(
        'Урон одного попадания (броня 100)',
        0,
        25,
        0.5,
        () => cc.shotDamage,
        (v) => (cc.shotDamage = v),
      ),
      slider(
        'Запаздывание прицела пирата, с (больше — легче увернуться)',
        0,
        2,
        0.05,
        () => cc.reaction,
        (v) => (cc.reaction = v),
      ),
      slider(
        'Скорость пули пирата, м/с',
        100,
        900,
        10,
        () => cc.shotSpeed,
        (v) => (cc.shotSpeed = v),
      ),
      slider(
        'Попадание засчитывается ближе, м',
        1,
        12,
        0.5,
        () => cc.hitRadius,
        (v) => (cc.hitRadius = v),
      ),
      slider(
        'Разброс пулемёта пирата, градусов',
        0,
        3,
        0.05,
        () => cc.shotSpread,
        (v) => (cc.shotSpread = v),
      ),
      slider(
        'Очередей за заход (потом пират проскакивает вперёд)',
        1,
        6,
        1,
        () => cc.burstsPerRun,
        (v) => (cc.burstsPerRun = v),
      ),
      slider(
        'Сколько секунд пират держится перед носом (0 — не проскакивает)',
        0,
        12,
        0.5,
        () => cc.passSeconds,
        (v) => (cc.passSeconds = v),
      ),
      slider(
        'Патронов у пирата',
        5,
        400,
        5,
        () => cc.pirateAmmo,
        (v) => (cc.pirateAmmo = v),
      ),
      slider(
        'Пират держится не ближе, м',
        40,
        350,
        10,
        () => cc.pirateKeep,
        (v) => (cc.pirateKeep = v),
      ),
      slider(
        'Награда за сбитого, монет',
        0,
        500,
        10,
        () => cc.bounty,
        (v) => (cc.bounty = v),
      ),
    ];
    const pirateBar = el('div', { class: 'fv-bar' });
    pirateBar.append(
      button('Вызвать пирата', () => game.combat.spawn(here(), 1)),
      button('Вызвать стаю из трёх', () => game.combat.spawn(here(), 3)),
      button('Вызвать два катера (на воде)', () => game.combat.spawn(here(), 2, 700, 'sea')),
      button('Вызвать лунных налётчиков', () => game.combat.spawn(here(), 2, 2200, 'moon')),
      button('Убрать пиратов', () => {
        game.combat.pirates.length = 0;
        game.combat.shots.length = 0;
      }),
      button('Подбить меня', () => {
        game.combat.armour = 0;
        game.combat.downed = true;
      }),
      button('Починить', () => game.combat.recover()),
      button('Выдать все пулемёты', () => {
        for (const w of game.hangar.guns) game.hangar.weapons[w.id] = true;
        game.mountWeapon(game.hangar.guns[game.hangar.guns.length - 1].id);
      }),
    );
    const guestBar = el('div', { class: 'fv-bar' });
    const guestStatus = el('div', { class: 'fv-note' });
    guestBar.append(
      button('Впустить агентов (мост 127.0.0.1:8160)', () => {
        const problem = game.letAgentsIn();
        if (problem) guestStatus.textContent = problem;
      }),
      button('Закрыть дверь', () => game.keepAgentsOut()),
    );
    const saves = el('div', { class: 'fv-bar' });
    const say = (problem, ok) => (status.textContent = problem ? 'не вышло: ' + problem : ok);
    saves.append(
      button('Сохранить (K)', () => say(game.saveGame('quick'), 'сохранено')),
      button('Загрузить последнее (L)', () => say(game.loadGame(), 'загружено')),
      button('Удалить сохранения', () => {
        localStorage.removeItem('fv.save.quick');
        localStorage.removeItem('fv.save.auto');
        status.textContent = 'сохранения удалены';
      }),
    );
    page.append(
      section('Рычаги рейсов'),
      ...rows,
      section('Быстро'),
      jump,
      section('ИИ-агенты в этом мире (гости-торговцы)'),
      guestBar,
      guestStatus,
      section('Пираты'),
      ...pirateRows,
      pirateBar,
      section('Сохранения (быстрое — K; автоматическое — после погрузки и после доставки)'),
      saves,
      status,
    );
    return () => {
      for (const row of rows) row.sync();
      for (const row of pirateRows) row.sync();
      guestStatus.textContent = game.guestInfo();
      const m = ms.mission();
      const latest = game.latestSave();
      status.textContent =
        (m ? `Сейчас: ${m.title} · ${PHASE_TEXT[ms.phase] || ms.phase}` : 'Рейсов нет') +
        (latest ? ` · есть сохранение (${latest.slot === 'auto' ? 'автоматическое' : 'быстрое'})` : ' · сохранений нет');
    };
  });

  // ---------- economy: prices, the hold, quarries ----------
  addPage('economy', 'Экономика', (page) => {
    const eco = game.economy;
    const cfg = eco.config;
    const status = el('p', { class: 'fv-dev-hint' });
    const lever = (label, min, max, step, key) =>
      slider(
        label,
        min,
        max,
        step,
        () => cfg[key],
        (v) => (cfg[key] = v),
      );
    const prices = [
      lever('Множитель всех цен', 0.2, 5, 0.1, 'priceFactor'),
      lever('Наценка рынка при покупке (доля)', 0, 0.5, 0.01, 'spread'),
      lever('Глубина рынка, кг (сколько сбивает цену)', 50, 2000, 50, 'depth'),
      lever('Дно цены при затоваривании (доля)', 0.1, 1, 0.05, 'floor'),
      lever('Потолок цены при скупке (доля)', 1, 3, 0.05, 'ceiling'),
      lever('Возврат цен, с', 30, 3600, 30, 'recoverSeconds'),
      lever('Узость рынка дорогих товаров (0 — все товары одинаково)', 0, 1.5, 0.05, 'valueDepth'),
    ];
    const mining = [
      lever('Кузов грузовика, кг', 50, 2000, 50, 'truckCapacity'),
      lever('Скорость копания, кг/с', 5, 200, 5, 'digRate'),
      lever('Множитель руды в куче (для новых пластов)', 0.2, 5, 0.1, 'oreFactor'),
      lever('Премия за пласт, монет', 0, 3000, 50, 'layerBonus'),
      lever('Богатство следующего пласта (множитель)', 1, 3, 0.05, 'layerRichness'),
      lever('Цена следующего пласта (доля цены карьера)', 0.1, 2, 0.05, 'layerPriceFactor'),
    ];
    const bar = el('div', { class: 'fv-bar' });
    bar.append(
      button('Рынок (O)', () => game.ui.menu?.toggle('market')),
      button('Дело (I)', () => game.ui.menu?.toggle('business')),
      button('+5000 монет', () => (game.missions.coins += 5000)),
      button('Выдать все карьеры', () => {
        for (const q of eco.quarries) if (!eco.owned[q.id]) eco.owned[q.id] = eco._openLayer(q, 1);
      }),
      button('Нанять водителей во все карьеры', () => {
        for (const id of Object.keys(eco.owned)) game.crew.hire(id);
      }),
      button('Вернуть цены к обычным', () => (eco.glut = {})),
      button('Сбросить экономику', () => {
        eco.reset();
        game.residents.reset();
        if (game.driving) game.leaveTruck(true);
        game.crew.reset();
        game.sim.payload = game._payload();
      }),
    );
    const rc = game.residents.config;
    const resLever = (label, min, max, step, key) =>
      slider(
        label,
        min,
        max,
        step,
        () => rc[key],
        (v) => (rc[key] = v),
      );
    const traders = [
      resLever('Сколько торговцев работает (0 — никого)', 0, game.residents.defs.length, 1, 'count'),
      resLever('Трюмы торговцев (множитель)', 0.1, 4, 0.1, 'capacityFactor'),
      resLever('Скорость торговцев (множитель)', 0.2, 5, 0.1, 'speedFactor'),
      resLever('Стоянка на рынке между рейсами, с', 5, 900, 5, 'restSeconds'),
      resLever('Берутся за рейс при прибыли от (доля от потраченного)', 0, 2, 0.05, 'minMargin'),
      resLever('Высота полёта над аэродромом, м', 100, 1500, 50, 'cruiseHeight'),
    ];
    const auto = checkbox(
      'Грузовик работает сам (сел в грузовик — он копает и возит)',
      () => !!game.truckAuto,
      (v) => (game.truckAuto = v),
    );
    mining.push(auto);
    const cc = game.crew.config;
    const crewLever = (label, min, max, step, key) =>
      slider(
        label,
        min,
        max,
        step,
        () => cc[key],
        (v) => (cc[key] = v),
      );
    mining.push(
      crewLever('Наёмный водитель: доля цены руды за ходку', 0, 1, 0.05, 'wageShare'),
      crewLever('Наёмный водитель: темп работы (1 — как машина)', 0.1, 3, 0.1, 'pace'),
      crewLever('Наёмный водитель ждёт при складе от, кг (0 — не ждёт)', 0, 30000, 500, 'storeLimit'),
    );
    const fc = game.discoveries.config;
    const findLever = (label, min, max, step, key) =>
      slider(
        label,
        min,
        max,
        step,
        () => fc[key],
        (v) => (fc[key] = v),
      );
    const finds = [
      findLever('Награды за находки (множитель)', 0, 10, 0.25, 'rewardFactor'),
      findLever('Как близко надо подойти (множитель)', 0.25, 6, 0.25, 'radiusFactor'),
      findLever('«Рядом что-то есть» слышно за, м (0 — никогда)', 0, 6000, 100, 'senseDistance'),
      findLever('Премия за набор, монет', 0, 5000, 50, 'setBonus'),
      findLever('Премия за все находки, монет', 0, 20000, 250, 'allBonus'),
    ];
    const findBar = el('div', { class: 'fv-bar' });
    findBar.append(
      button('Забыть все находки', () => game.discoveries.reset()),
      ...game.discoveries.secrets.map((s) =>
        button(s.name, () => {
          // next to the thing: a kilometre to the south of it and a little above
          const p = game.discoveries.place(s, game.sim.t, {});
          game.flyAt(p.north - 1200, p.east, Math.max(p.altitude + 120, 150), 0);
        }),
      ),
    );
    const vc = game.voxelConfig;
    const voxLever = (label, min, max, step, key) =>
      slider(
        label,
        min,
        max,
        step,
        () => vc[key],
        (v) => (vc[key] = v),
      );
    const voxel = [
      voxLever('Шаг пешехода, м/с', 2, 10, 0.1, 'walk'),
      voxLever('Бег пешехода, м/с', 3, 14, 0.1, 'sprint'),
      voxLever('Прыжок: скорость вверх, м/с', 5, 14, 0.1, 'jump'),
      voxLever('Тяжесть, м/с²', 8, 50, 1, 'gravity'),
      voxLever('Мигающая плита: период, с', 1.5, 10, 0.1, 'blinkPeriod'),
      voxLever('Мигающая плита: сколько из этого она на месте, с', 0.8, 8, 0.1, 'blinkOn'),
      checkbox(
        'Бот проходит мир сам (включить до входа)',
        () => !!game.trialBot,
        (v) => (game.trialBot = v),
      ),
    ];
    const voxelBar = el('div', { class: 'fv-bar' });
    voxelBar.append(
      ...game.trials.defs.map((t) => button('Войти: ' + t.name, () => game.enterTrial(t.id, true))),
      button('Выйти из мира', () => game.leaveTrial()),
      button('Забыть рекорды миров', () => game.trials.reset()),
      button('Показать «Первый полёт» заново', () => game.startCoach()),
    );
    const sc = game.sealife.config;
    const seaLever = (label, min, max, step, key) =>
      slider(
        label,
        min,
        max,
        step,
        () => sc[key],
        (v) => (sc[key] = v),
      );
    const sea = [
      seaLever('Поклёвки ждать не дольше, с', 2, 60, 1, 'waitMax'),
      seaLever('Время на подсечку, с', 0.3, 6, 0.1, 'biteWindow'),
      seaLever('Везение на редкую рыбу (множитель)', 0, 10, 0.25, 'luck'),
      seaLever('Акул в минуту на стоящего в море', 0, 6, 0.05, 'sharkPerMinute'),
      seaLever('Акула кружит до нападения, с', 2, 60, 1, 'sharkWarnSeconds'),
      seaLever('Скорость акулы в броске, м/с', 3, 30, 1, 'sharkSpeed'),
      seaLever('От акулы уходят на скорости, м/с', 2, 30, 1, 'sharkEscapeSpeed'),
      seaLever('Ремонт после удара акулы, монет', 0, 500, 5, 'repairCost'),
    ];
    const seaBar = el('div', { class: 'fv-bar' });
    seaBar.append(button('Акула сейчас', () => game.sealife.spawnShark(game._seaState(game.sim.getState()), 170)));
    // the peoples of the islands: how fast a name is made and lost, what a rank gives
    const rp = game.reputation;
    const repLever = (label, min, max, step, key) =>
      slider(
        label,
        min,
        max,
        step,
        () => rp.config[key],
        (v) => (rp.config[key] = v),
      );
    const peoples = [
      repLever('Имя растёт (множитель всего, что его прибавляет)', 0, 10, 0.25, 'gainFactor'),
      repLever('Имя падает (множитель потерь)', 0, 10, 0.25, 'lossFactor'),
      repLever('Цены для «своего» лучше на (доля; не больше, чем позволяет наценка рынка)', 0, 0.2, 0.005, 'edgeTop'),
      repLever('Награда «своему» за задания с острова больше на (доля)', 0, 1, 0.05, 'missionBonusTop'),
      repLever('«Гость» с, очков', 1, 100, 1, 'guestAt'),
      repLever('«Друг» с, очков', 1, 100, 1, 'friendAt'),
      repLever('«Свой» с, очков', 1, 100, 1, 'ownAt'),
      repLever('Подарок «гостю», монет', 0, 2000, 50, 'guestGift'),
      repLever('Подарок «другу», монет', 0, 5000, 50, 'friendGift'),
      repLever('Подарок «своему», монет', 0, 10000, 100, 'ownGift'),
      repLever('Торговля: очков за одно насыщение острова', 0, 50, 1, 'tradeMax'),
      repLever('Торговля: остров насыщается на прибыли, монет', 50, 5000, 50, 'tradeCoins'),
      repLever('Торговля: аппетит острова возвращается за, с', 30, 7200, 30, 'tradeRecoverSeconds'),
    ];
    const peopleStatus = el('p', { class: 'fv-dev-hint' });
    const peopleBar = el('div', { class: 'fv-bar' });
    peopleBar.append(
      button('+20 везде', () => {
        rp.grant(20);
        game._reputeNews();
      }),
      button('−20 везде', () => {
        rp.grant(-20);
        game._reputeNews();
      }),
      button('Сбросить имя на всех островах', () => rp.reset()),
      button('Острова (меню)', () => game.ui.menu?.toggle('peoples')),
    );
    page.append(
      section('Цены'),
      ...prices,
      section('Соседи-торговцы'),
      ...traders,
      section('Добыча'),
      ...mining,
      section('Находки (кнопки — перенос на километр южнее находки)'),
      ...finds,
      findBar,
      section('Кубические миры'),
      ...voxel,
      voxelBar,
      section('Рыбалка и акулы'),
      ...sea,
      seaBar,
      section('Народы островов и имя среди них'),
      ...peoples,
      peopleBar,
      peopleStatus,
      section('Быстро'),
      bar,
      status,
    );
    return () => {
      for (const row of prices) row.sync();
      for (const row of traders) row.sync();
      for (const row of mining) row.sync();
      for (const row of finds) row.sync();
      for (const row of voxel) row.sync();
      for (const row of sea) row.sync();
      for (const row of peoples) row.sync();
      peopleStatus.textContent = rp
        .list()
        .map((p) => `${p.name}: ${Math.floor(p.points)} (${p.rankName})`)
        .join(' · ');
      const market = game.marketHere();
      const l = eco.ledger;
      status.textContent =
        (market ? `Рынок: ${market.name}` : 'Не на рынке') +
        ` · трюм ${Math.round(eco.holdMass())} из ${game.holdCapacity()} кг · в кузовах ${Math.round(Object.keys(eco.owned).reduce((kg, id) => kg + eco.truckLoad(id), 0))} кг` +
        ` · принесли: задания ${Math.round(l.missions)}, торговля ${Math.round(l.trade)}, добыча ${Math.round(l.mining)}, охота ${Math.round(l.hunting)}`;
    };
  });

  // ---------- flight: time, repositioning, recorder ----------
  let recStatus;
  addPage('flight', 'Полёт', (page) => {
    const timeBar = el('div', { class: 'fv-bar' });
    timeBar.append(button('Пауза (P)', () => game.togglePause()));
    for (const scale of [0.25, 0.5, 1, 2, 4]) timeBar.append(button('×' + scale, () => (game.timeScale = scale)));
    const places = el('div', { class: 'fv-bar' });
    const fields = el('div', { class: 'fv-bar' });
    for (const a of game.world.airfields) fields.append(button(a.floating ? `${a.name} ↑` : a.name, () => game.reset('runway', a.id)));
    fields.append(button('На воду у дома', () => game.reset('water')));
    places.append(
      button('На торец полосы', () => game.reset('runway')),
      button('Посадочная прямая: 3 км, 300 м', () => game.reset('final')),
      button('Короткая прямая: 1 км, 80 м', () => game.reset('short_final')),
      button('Крейсер, 1000 м', () => game.reset('cruise')),
    );
    recStatus = el('span', { class: 'fv-dev-hint' });
    const rec = el('div', { class: 'fv-bar' });
    rec.append(
      button('● Запись', () => game.startRecording()),
      button('■ Стоп', () => game.stopRecording()),
      button('▶ Проиграть', () => game.playRecording()),
      recStatus,
    );
    page.append(
      section('Время'),
      timeBar,
      section('Быстрый перенос: на полосу острова (↑ — остров в воздухе)'),
      fields,
      section('Относительно выбранной полосы'),
      places,
      section('Запись и проигрывание полёта'),
      rec,
      el('p', {
        class: 'fv-dev-hint',
        text: 'Записываются начальное состояние и действия пилота на каждом шаге физики. При проигрывании полёт повторяется точь-в-точь.',
      }),
      section('Картинка'),
      checkbox(
        'Динамическое разрешение (снижать при просадках)',
        () => game.dynamicResolution,
        (v) => (game.dynamicResolution = v),
      ),
      slider(
        'Фактура земли вблизи (0 — выключить)',
        0,
        2,
        0.05,
        () => game.textures.uDetailStrength.value,
        (v) => (game.textures.uDetailStrength.value = v),
      ),
      slider(
        'Тени гор и деревьев, затенение складок (0 — выключить)',
        0,
        1,
        0.05,
        () => game.textures.uLightStrength.value,
        (v) => (game.textures.uLightStrength.value = v),
      ),
      slider(
        'Вода у берега: прозрачность, бирюза, прибой (0 — выключить)',
        0,
        1,
        0.05,
        () => game.textures.uShoreLook.value,
        (v) => (game.textures.uShoreLook.value = v),
      ),
      slider(
        'Дома: фактура стен и крыш (0 — гладкая краска)',
        0,
        1.5,
        0.05,
        () => game.textures.uHouseTex.value,
        (v) => (game.textures.uHouseTex.value = v),
      ),
      slider(
        'Дома: свет в окнах при низком солнце (0 — выключить)',
        0,
        2,
        0.05,
        () => game.textures.uWindowLight.value,
        (v) => (game.textures.uWindowLight.value = v),
      ),
      checkbox(
        'Свечение ярких мест (солнце, блики на воде)',
        () => game.glow.enabled,
        (v) => (game.glow.enabled = v),
      ),
      slider(
        'Свечение: сила',
        0,
        2,
        0.05,
        () => game.glow.strength,
        (v) => (game.glow.strength = v),
      ),
      slider(
        'Свечение: ширина',
        0,
        1,
        0.05,
        () => game.glow.radius,
        (v) => (game.glow.radius = v),
      ),
      slider(
        'Свечение: с какой яркости (1 — чисто белое)',
        0.5,
        1.5,
        0.01,
        () => game.glow.threshold,
        (v) => (game.glow.threshold = v),
      ),
    );
  });

  // ---------- telemetry ----------
  const history = {};
  for (const c of CHANNELS) history[c.key] = new Float32Array(HISTORY);
  let head = 0;
  let filled = 0;
  let lastSample = 0;
  let overlayOn = false;
  let graphCanvas;
  addPage('telemetry', 'Телеметрия', (page) => {
    graphCanvas = el('canvas', { class: 'fv-graphs' });
    page.append(
      checkbox(
        'Показывать поверх экрана',
        () => overlayOn,
        (v) => {
          overlayOn = v;
          overlay.classList.toggle('fv-hidden', !v);
        },
      ),
      el('p', { class: 'fv-dev-hint', text: 'Последние 30 секунд.' }),
      graphCanvas,
    );
  });
  const drawGraphs = (canvas, columns) => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(200, Math.round(rect.width));
    const rowsCount = Math.ceil(CHANNELS.length / columns);
    const cellH = 62;
    const h = rowsCount * cellH;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.height = h + 'px';
    }
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const cellW = w / columns;
    c.font = '11px system-ui, sans-serif';
    CHANNELS.forEach((channel, index) => {
      const x0 = (index % columns) * cellW + 4;
      const y0 = Math.floor(index / columns) * cellH + 4;
      const gw = cellW - 8;
      const gh = cellH - 22;
      const data = history[channel.key];
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < filled; i++) {
        const v = data[i];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (!Number.isFinite(min)) {
        min = 0;
        max = 1;
      }
      if (max - min < 1e-6) {
        max += 0.5;
        min -= 0.5;
      }
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.fillRect(x0, y0 + 14, gw, gh);
      c.strokeStyle = '#7fd0ff';
      c.lineWidth = 1.2;
      c.beginPath();
      for (let i = 0; i < filled; i++) {
        const v = data[(head - filled + i + HISTORY) % HISTORY];
        const px = x0 + (i / (HISTORY - 1)) * gw;
        const py = y0 + 14 + gh - ((v - min) / (max - min)) * gh;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.stroke();
      const last = filled ? data[(head - 1 + HISTORY) % HISTORY] : 0;
      c.fillStyle = '#fff';
      c.textAlign = 'left';
      c.fillText(channel.label, x0, y0 + 10);
      c.textAlign = 'right';
      c.fillText(Math.abs(last) >= 100 ? last.toFixed(0) : last.toFixed(2), x0 + gw, y0 + 10);
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.fillText(max.toFixed(Math.abs(max) >= 100 ? 0 : 2), x0 + gw - 2, y0 + 24);
      c.fillText(min.toFixed(Math.abs(min) >= 100 ? 0 : 2), x0 + gw - 2, y0 + 12 + gh);
    });
  };

  // ---------- controls ----------
  addPage('controls', 'Управление', (page) => {
    const s = game.inputSettings;
    const g = s.gamepad;
    const padStatus = el('p', { class: 'fv-dev-hint' });
    const axes = el('pre', { class: 'fv-axes' });
    const axisSelect = (label, key) => {
      const select = el('select');
      for (let i = -1; i < 8; i++) select.append(el('option', { value: i, text: i < 0 ? 'нет' : 'ось ' + i }));
      select.value = g[key];
      select.addEventListener('change', () => (g[key] = Number(select.value)));
      return el('label', { class: 'fv-row' }, el('span', { class: 'fv-label', text: label }), select);
    };
    page.append(
      section('Клавиатура и мышь'),
      slider(
        'Скорость отклонения ручки с клавиатуры, 1/с',
        0.5,
        6,
        0.1,
        () => s.keyRate,
        (v) => (s.keyRate = v),
      ),
      slider(
        'Скорость возврата в центр, 1/с',
        0.5,
        8,
        0.1,
        () => s.keyReturn,
        (v) => (s.keyReturn = v),
      ),
      slider(
        'Чувствительность мыши-штурвала',
        0.0005,
        0.006,
        0.0001,
        () => s.mouseSensitivity,
        (v) => (s.mouseSensitivity = v),
      ),
      section('Геймпад или джойстик'),
      padStatus,
      slider(
        'Мёртвая зона',
        0,
        0.4,
        0.01,
        () => g.deadzone,
        (v) => (g.deadzone = v),
      ),
      axisSelect('Крен', 'rollAxis'),
      axisSelect('Тангаж', 'pitchAxis'),
      axisSelect('Педали', 'yawAxis'),
      axisSelect('Газ (рычаг; «нет» — курками)', 'throttleAxis'),
      checkbox(
        'Перевернуть тангаж',
        () => g.invertPitch,
        (v) => (g.invertPitch = v),
      ),
      checkbox(
        'Перевернуть крен',
        () => g.invertRoll,
        (v) => (g.invertRoll = v),
      ),
      checkbox(
        'Перевернуть педали',
        () => g.invertYaw,
        (v) => (g.invertYaw = v),
      ),
      checkbox(
        'Перевернуть газ',
        () => g.invertThrottle,
        (v) => (g.invertThrottle = v),
      ),
      el(
        'div',
        { class: 'fv-bar' },
        button('Калибровать центр (отпусти ручку и нажми)', () => {
          padStatus.textContent = game.input.calibrateGamepad() ? 'центр запомнен' : 'геймпад не найден: нажми на нём любую кнопку';
        }),
      ),
      axes,
    );
    return () => {
      const list = game.input.gamepadAxes;
      padStatus.textContent = list.length ? `подключён, осей: ${list.length}` : 'не подключён (нажми любую кнопку на геймпаде)';
      axes.textContent = list.length ? Array.from(list, (v, i) => `ось ${i}: ${v.toFixed(2)}`).join('   ') : '';
    };
  });

  // ---------- weather ----------
  const weather = { windSpeed: 0, windFrom: 90, sunElevation: sun.elevationDeg, sunAzimuth: sun.azimuthDeg };
  const applyWind = () => {
    const a = (weather.windFrom * Math.PI) / 180;
    game.sim.setWind(-weather.windSpeed * Math.cos(a), -weather.windSpeed * Math.sin(a));
    game.clouds.material.uniforms.uWind.value.set(-(6 + weather.windSpeed) * Math.sin(a), -(6 + weather.windSpeed) * Math.cos(a));
  };
  // ---------- sound: volumes, music by the situation ----------
  addPage('sound', 'Звук', (page) => {
    const track = game.soundtrack;
    const cfg = track.config;
    const status = el('p', { class: 'fv-dev-hint' });
    const rows = [
      slider(
        'Общая громкость',
        0,
        1,
        0.05,
        () => game.audio.volume,
        (v) => game.audio.setVolume(v),
      ),
      slider(
        'Шум набегающего воздуха (1 — как задумано)',
        0,
        5,
        0.1,
        () => game.audio.windLevel,
        (v) => (game.audio.windLevel = v),
      ),
      slider(
        'Музыка',
        0,
        1,
        0.02,
        () => cfg.musicVolume,
        (v) => (cfg.musicVolume = v),
      ),
      slider(
        'Природа: птицы, прибой',
        0,
        1,
        0.02,
        () => cfg.ambienceVolume,
        (v) => (cfg.ambienceVolume = v),
      ),
      slider(
        'Переход между мелодиями, с',
        0.2,
        8,
        0.1,
        () => cfg.fadeSeconds,
        (v) => (cfg.fadeSeconds = v),
      ),
      slider(
        'Тревожная музыка после ухода пиратов, с',
        0,
        30,
        1,
        () => cfg.dangerHoldSeconds,
        (v) => (cfg.dangerHoldSeconds = v),
      ),
      slider(
        'Птиц слышно до высоты, м',
        20,
        600,
        10,
        () => cfg.birdsHeight,
        (v) => (cfg.birdsHeight = v),
      ),
      slider(
        'Прибой слышно до высоты, м',
        20,
        400,
        10,
        () => cfg.surfHeight,
        (v) => (cfg.surfHeight = v),
      ),
      slider(
        'Водопад слышно за, м',
        100,
        3000,
        50,
        () => cfg.fallsDistance,
        (v) => (cfg.fallsDistance = v),
      ),
      checkbox(
        'Музыка и природа включены (клавиша Z)',
        () => track.enabled,
        (v) => (track.enabled = v),
      ),
    ];
    const bar = el('div', { class: 'fv-bar' });
    const force = (label, mood) => button(label, () => (track.forced = mood));
    bar.append(
      force('По обстановке', undefined),
      force('Спокойная', 'calm'),
      force('Пираты', 'danger'),
      force('Гонка', 'race'),
      force('Тишина', null),
    );
    page.append(section('Громкость'), ...rows, section('Какую музыку играть'), bar, status);
    const MOOD = { calm: 'спокойная', danger: 'пираты', race: 'гонка' };
    return () => {
      for (const row of rows) row.sync();
      status.textContent =
        `Сейчас: ${track.mood ? MOOD[track.mood] : 'тишина'}` +
        (track.forced !== undefined ? ' (выбрано вручную)' : '') +
        ` · загружено: ${track.loaded.join(', ') || 'ничего'}` +
        (track.missing.length ? ` · нет файлов: ${track.missing.join(', ')}` : '');
    };
  });

  addPage('weather', 'Погода', (page) => {
    page.append(
      slider(
        'Ветер, м/с',
        0,
        15,
        0.5,
        () => weather.windSpeed,
        (v) => ((weather.windSpeed = v), applyWind()),
      ),
      slider(
        'Ветер дует с направления, °',
        0,
        359,
        1,
        () => weather.windFrom,
        (v) => ((weather.windFrom = v), applyWind()),
      ),
      slider(
        'Турбулентность (0–1)',
        0,
        1,
        0.05,
        () => game.settings.sim.turbulence,
        (v) => {
          game.settings.sim.turbulence = v;
          game.applySettings(game.settings);
        },
      ),
      slider(
        'Облачность',
        0,
        1,
        0.02,
        () => game.clouds.material.uniforms.uCoverage.value,
        (v) => (game.clouds.material.uniforms.uCoverage.value = v),
      ),
      (() => {
        const bar = el('div', { class: 'fv-bar' });
        const pick = (name, label) =>
          button(label, () => {
            game.setTimeOfDay(name);
            weather.sunElevation = sun.elevationDeg;
            weather.sunAzimuth = sun.azimuthDeg;
          });
        bar.append(
          pick('morning', 'Утро'),
          pick('day', 'День'),
          pick('evening', 'Вечер'),
          pick('night', 'Ночь'),
          button('Пересчитать тени под ползунки', () => game.rebakeLight()),
        );
        return bar;
      })(),
      slider(
        'Сутки идут сами: минут на полный круг (0 — время стоит)',
        0,
        120,
        1,
        () => game.dayCycle.minutes,
        (v) => (game.dayCycle.minutes = v),
      ),
      slider(
        'Смена времени суток длится, с',
        2,
        180,
        1,
        () => game.dayCycle.fadeSeconds,
        (v) => (game.dayCycle.fadeSeconds = v),
      ),
      slider(
        'Высота солнца, °',
        2,
        80,
        1,
        () => weather.sunElevation,
        (v) => ((weather.sunElevation = v), setSun(weather.sunElevation, weather.sunAzimuth)),
      ),
      slider(
        'Азимут солнца, °',
        0,
        359,
        1,
        () => weather.sunAzimuth,
        (v) => ((weather.sunAzimuth = v), setSun(weather.sunElevation, weather.sunAzimuth)),
      ),
      slider(
        'Дымка',
        0.00001,
        0.0002,
        0.000005,
        () => globals.uFogDensity.value,
        (v) => (globals.uFogDensity.value = v),
      ),
    );
  });
  game.on('reset', applyWind);

  // ---------- per-frame updates ----------
  game.on('frame', (s) => {
    const now = performance.now();
    if (now - lastSample >= 50 && !game.paused) {
      lastSample = now;
      for (const c of CHANNELS) history[c.key][head] = c.get(s);
      head = (head + 1) % HISTORY;
      if (filled < HISTORY) filled++;
    }
    if (overlayOn) drawGraphs(overlay, 2);
    if (panel.classList.contains('fv-hidden')) return;
    const st = game.stats;
    perf.textContent = `${st.fps.toFixed(0)} кадр/с · кадр ${st.frameMs.toFixed(1)} мс · физика ${st.physicsMs.toFixed(3)} мс · рендер ${st.renderMs.toFixed(2)} мс · видеокарта ${st.gpuMs ? st.gpuMs.toFixed(1) + ' мс' : 'н/д'} · отрисовок ${st.drawCalls} · треугольников ${(st.triangles / 1000).toFixed(0)}к · память ${st.memoryMB ? st.memoryMB.toFixed(0) + ' МБ' : 'н/д'} · разрешение ×${st.pixelRatio.toFixed(2)} · время ×${game.timeScale}`;
    if (current === 'telemetry' && graphCanvas) drawGraphs(graphCanvas, 2);
    if (current === 'controls') pages.controls.refresh();
    if (current === 'flight' && recStatus) {
      const r = game.recorder;
      recStatus.textContent =
        r.mode === 'recording'
          ? `идёт запись: ${r.seconds.toFixed(0)} с`
          : r.mode === 'playing'
            ? `проигрывание: ${r.position.toFixed(0)} из ${r.seconds.toFixed(0)} с`
            : r.hasRecording()
              ? `записано ${r.seconds.toFixed(0)} с`
              : 'записи нет';
    }
  });

  return {
    toggle() {
      panel.classList.toggle('fv-hidden');
      if (!panel.classList.contains('fv-hidden')) show(current || 'realism');
    },
    get visible() {
      return !panel.classList.contains('fv-hidden');
    },
    show,
  };
}
