// DOM overlays: loading / start screen, key help, crash screen, mission journal, short messages.

import { KEY_HELP } from '../input/input.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createOverlays(root) {
  const start = el('div', 'fv-overlay fv-start');
  const startCard = el('div', 'fv-card');
  startCard.append(el('h1', '', 'Flying Vagabond'), el('p', 'fv-sub', 'Шаг 1 · лётное ядро'));
  const status = el('p', 'fv-status', 'Строю остров…');
  const startButton = el('button', 'fv-button', 'Лететь');
  startButton.disabled = true;
  const continueButton = el('button', 'fv-button fv-button-second fv-hidden', 'Продолжить');
  const continueNote = el('span', 'fv-pick-note', '');
  const startBar = el('div', 'fv-start-bar');
  startBar.append(startButton, continueButton, continueNote);
  const brief = el('div', 'fv-brief');
  for (const [key, text] of KEY_HELP.slice(0, 9)) {
    const row = el('div', 'fv-key-row');
    row.append(el('span', 'fv-key', key), el('span', '', text));
    brief.append(row);
  }
  const choice = el('div', 'fv-choice');
  const tip = el('p', 'fv-tip', '');
  startCard.append(status, choice, startBar, brief, tip);
  start.append(startCard);

  const help = el('div', 'fv-overlay fv-help fv-hidden');
  const helpCard = el('div', 'fv-card');
  helpCard.append(el('h2', '', 'Управление'));
  for (const [key, text] of KEY_HELP) {
    const row = el('div', 'fv-key-row');
    row.append(el('span', 'fv-key', key), el('span', '', text));
    helpCard.append(row);
  }
  helpCard.append(
    el('p', 'fv-tip', 'Геймпад: левый стик — ручка, правый стик — педали, курки — газ, A — тормоза, крестовина вверх и вниз — закрылки.'),
    el('p', 'fv-tip', 'Посадка: закрылки 30° (F три раза), 120 км/ч на прямой, над полосой убери газ и плавно тяни ручку на себя.'),
    el('p', 'fv-tip', 'Рейсы: остановись в светящемся круге, дождись погрузки, отвези груз в зелёный круг и остановись в нём.'),
    el('p', 'fv-tip', 'H — закрыть'),
  );
  help.append(helpCard);

  const crash = el('div', 'fv-overlay fv-crash fv-hidden');
  const crashCard = el('div', 'fv-card');
  const crashReason = el('p', 'fv-reason', '');
  const crashNote = el('p', 'fv-tip', '');
  const crashButton = el('button', 'fv-button', 'Заново (R)');
  const crashLoad = el('button', 'fv-button fv-button-second', 'Загрузить сохранение (L)');
  const crashBar = el('div', 'fv-start-bar');
  crashBar.append(crashLoad, crashButton);
  crashCard.append(el('h2', '', 'Авария'), crashReason, crashNote, crashBar);
  crash.append(crashCard);

  // mission journal
  const journal = el('div', 'fv-overlay fv-journal fv-hidden');
  const journalCard = el('div', 'fv-card fv-journal-card');
  const journalHead = el('h2', '', 'Журнал заданий');
  const journalCoins = el('p', 'fv-sub', '');
  const journalList = el('div', 'fv-journal-list');
  journalCard.append(journalHead, journalCoins, journalList, el('p', 'fv-tip', 'J — закрыть. Сохранить игру — K, загрузить — L.'));
  journal.append(journalCard);
  let journalSource = null;

  // hangar: the shop of craft and upgrades
  const hangar = el('div', 'fv-overlay fv-journal fv-hidden');
  const hangarCard = el('div', 'fv-card fv-journal-card');
  const hangarCoins = el('p', 'fv-sub', '');
  const hangarList = el('div', 'fv-journal-list');
  hangarCard.append(
    el('h2', '', 'Ангар'),
    hangarCoins,
    hangarList,
    el('p', 'fv-tip', 'G — закрыть. Аппарат меняют на земле или на воде, остановившись.'),
  );
  hangar.append(hangarCard);
  let hangarSource = null;
  const KIT_TEXT = (kit) =>
    [
      `груз до ${kit.capacity} кг`,
      kit.vtol ? 'без полосы' : '',
      kit.floats ? 'садится на воду' : '',
      kit.dive ? 'ныряет' : '',
      kit.space ? 'летает в космос' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  const renderHangar = () => {
    if (!hangarSource) return;
    const { coins, list, locked, weapons } = hangarSource();
    hangarCoins.textContent = `Монет: ${coins}` + (locked ? ` · сменить аппарат сейчас нельзя: ${locked}` : '');
    hangarList.replaceChildren();
    for (const a of list) {
      const row = el('div', 'fv-mission' + (a.current ? ' fv-mission-active' : ''));
      const head = el('div', 'fv-mission-head');
      const lent = a.cardLeft > 0 && !a.owned;
      head.append(
        el('b', '', a.name),
        el('span', 'fv-mission-reward', a.owned ? 'куплен' : lent ? `по карточке ещё ${Math.ceil(a.cardLeft / 60)} мин` : `${a.price} монет`),
      );
      row.append(head, el('div', 'fv-mission-route', [...a.tags, KIT_TEXT(a.kit)].join(' · ')), el('div', 'fv-mission-text', a.text));
      const foot = el('div', 'fv-mission-foot');
      foot.append(el('span', 'fv-mission-state', a.current ? 'сейчас летаешь на нём' : ''));
      const act = (text, handler, disabled) => {
        const b = el('button', 'fv-pick', text);
        b.disabled = !!disabled;
        b.addEventListener('click', () => {
          handler();
          b.blur();
        });
        foot.append(b);
      };
      if (!a.owned && !lent) act(a.affordable ? 'Купить' : 'Не хватает монет', () => api.onBuyAircraft?.(a.id), !a.affordable);
      if ((a.owned || lent) && !a.current) act('Выбрать', () => api.onChooseAircraft?.(a.id), !!locked);
      row.append(foot);
      if (a.current && a.owned) {
        for (const u of a.upgrades) {
          const line = el('div', 'fv-upgrade');
          const pips = '●'.repeat(u.level) + '○'.repeat(u.max - u.level);
          line.append(el('span', 'fv-upgrade-name', `${u.name} ${pips}`), el('span', 'fv-mission-text', u.text));
          const b = el('button', 'fv-pick', u.price === null ? 'максимум' : `${u.price} монет`);
          b.disabled = u.price === null || coins < u.price;
          b.addEventListener('click', () => {
            api.onBuyUpgrade?.(u.id);
            b.blur();
          });
          line.append(b);
          row.append(line);
        }
      }
      hangarList.append(row);
    }
    // guns: bought once, mounted on whatever the player flies
    if (weapons && weapons.length) {
      hangarList.append(el('h3', 'fv-hangar-head', 'Оружие (от пиратов; огонь — Q)'));
      for (const w of weapons) {
        const row = el('div', 'fv-mission' + (w.mounted ? ' fv-mission-active' : ''));
        const head = el('div', 'fv-mission-head');
        head.append(el('b', '', w.name), el('span', 'fv-mission-reward', w.owned ? 'куплено' : `${w.price} монет`));
        row.append(head, el('div', 'fv-mission-route', `${w.rate} выстрелов в секунду · бьёт на ${w.range} м`), el('div', 'fv-mission-text', w.text));
        const foot = el('div', 'fv-mission-foot');
        foot.append(el('span', 'fv-mission-state', w.mounted ? 'установлено' : ''));
        if (!w.owned || !w.mounted) {
          const b = el('button', 'fv-pick', w.owned ? 'Установить' : w.affordable ? 'Купить' : 'Не хватает монет');
          b.disabled = !w.owned && !w.affordable;
          b.addEventListener('click', () => {
            if (w.owned) api.onMountWeapon?.(w.id);
            else api.onBuyWeapon?.(w.id);
            b.blur();
          });
          foot.append(b);
        }
        row.append(foot);
        hangarList.append(row);
      }
    }
  };

  // short messages at the top of the screen
  const toasts = el('div', 'fv-toasts');

  root.append(start, help, crash, journal, hangar, toasts);

  const STATUS_TEXT = { active: 'выполняется', open: 'доступен', done: 'выполнен', locked: 'закрыт', unavailable: 'нужен другой аппарат' };
  const MISSING_TEXT = {
    weapon: 'нужно оружие: купи пулемёт в ангаре',
    floats: 'нужен аппарат, который садится на воду',
    vtol: 'нужен вертолёт',
    capacity: 'груз слишком тяжёл для этого аппарата',
    dive: 'нужен аппарат, который ныряет',
    space: 'нужен аппарат, который летает в космос',
  };
  const renderJournal = () => {
    if (!journalSource) return;
    const { coins, list } = journalSource();
    journalCoins.textContent = `Монет: ${coins}`;
    journalList.replaceChildren();
    for (const m of list) {
      const row = el('div', 'fv-mission fv-mission-' + m.status);
      const head = el('div', 'fv-mission-head');
      head.append(el('b', '', m.title), el('span', 'fv-mission-reward', `${m.reward} монет`));
      const KIND = { course: 'трасса', drop: 'сброс' };
      const fmt = (r) =>
        r ? ` · лучший: ${r.time.toFixed(1)} с (${{ gold: 'золото', silver: 'серебро', bronze: 'бронза', none: 'без медали' }[r.medal]})` : '';
      const route = el(
        'div',
        'fv-mission-route',
        m.kind === 'course'
          ? `${KIND.course} · ${m.from} · золото ${m.medals.gold} с, серебро ${m.medals.silver} с, бронза ${m.medals.bronze} с${fmt(m.record)}`
          : `${m.kind === 'drop' ? KIND.drop + ' · ' : ''}${m.from} → ${m.to} · ${m.cargo}, ${m.cargoMass} кг`,
      );
      const state = el(
        'span',
        'fv-mission-state',
        (m.status === 'unavailable' ? MISSING_TEXT[m.missing] || STATUS_TEXT.unavailable : STATUS_TEXT[m.status]) + (m.done > 1 ? ` ×${m.done}` : ''),
      );
      row.append(head, route);
      if (m.status === 'locked') {
        row.append(el('div', 'fv-mission-text', 'Сначала: ' + m.requires.join(', ')));
      } else {
        row.append(el('div', 'fv-mission-text', m.text));
      }
      const foot = el('div', 'fv-mission-foot');
      foot.append(state);
      if (m.status === 'open' || m.status === 'done') {
        const take = el('button', 'fv-pick', m.status === 'done' ? 'Лететь ещё раз' : 'Взять рейс');
        take.addEventListener('click', () => {
          api.onSelectMission?.(m.id);
          renderJournal();
          take.blur();
        });
        foot.append(take);
      }
      row.append(foot);
      journalList.append(row);
    }
  };

  const api = {
    onStart: null,
    onRestart: null,
    onAircraft: null,
    onContinue: null,
    onLoad: null,
    onSelectMission: null,
    onBuyAircraft: null,
    onChooseAircraft: null,
    onBuyUpgrade: null,
    onBuyWeapon: null,
    onMountWeapon: null,
    // Shows the aircraft buttons and the take-off hint for the selected one.
    setAircraftChoice(list, selectedId) {
      const kmh = (v) => Math.round((v * 3.6) / 10) * 10;
      const render = (id) => {
        choice.replaceChildren();
        for (const a of list) {
          const b = el('button', 'fv-pick' + (a.id === id ? ' fv-picked' : ''), a.name);
          b.title = a.description || '';
          b.addEventListener('click', () => {
            api.onAircraft?.(a.id);
            render(a.id);
          });
          choice.append(b);
        }
        const a = list.find((x) => x.id === id) || list[0];
        const about = a.id === 'vagabond' ? 'лёгкий и быстрый' : a.id === 'trainer' ? 'как настоящая Cessna 172' : '';
        choice.append(el('span', 'fv-pick-note', about));
        if (a.hull) {
          tip.textContent = 'Лодка: W — ход, стрелки ← → — руль, ↑ — нырять (нос вниз), ↓ — всплывать. Отпустил — держит глубину. У дна сбавляй ход.';
          return;
        }
        if (a.rotor) {
          tip.textContent = a.rotor.vacuum
            ? 'Ракета: W — вверх, S — вниз и торможение, X — висеть. Стрелки — наклон. Луна в 30 км над морем: облетай её сбоку и садись сверху, под ней сплошной камень.'
            : 'Вертолёт: W — вверх, S — вниз, отпустил посередине — висит. Стрелки — наклон: куда наклонил, туда и летит; отпустил — остановится.';
          return;
        }
        tip.textContent = `Взлёт: сними стояночный тормоз (B), дай полный газ (W), на ${kmh(a.speeds.rotate)} км/ч потяни ручку на себя (↓). Набирай на ${kmh(a.speeds.climb)} км/ч, заходи на посадку на ${kmh(a.speeds.approach)} км/ч.`;
      };
      render(selectedId);
    },
    setStatus(text) {
      status.textContent = text;
    },
    ready() {
      status.textContent = 'Готово.';
      startButton.disabled = false;
      startButton.focus();
    },
    hideStart() {
      start.classList.add('fv-hidden');
    },
    toggleHelp() {
      help.classList.toggle('fv-hidden');
    },
    // source() returns { coins, list } - the journal is redrawn from it whenever it is opened.
    setJournalSource(source) {
      journalSource = source;
    },
    toggleJournal() {
      journal.classList.toggle('fv-hidden');
      if (!journal.classList.contains('fv-hidden')) renderJournal();
    },
    setHangarSource(source) {
      hangarSource = source;
    },
    toggleHangar() {
      hangar.classList.toggle('fv-hidden');
      journal.classList.add('fv-hidden');
      if (!hangar.classList.contains('fv-hidden')) renderHangar();
    },
    refreshHangar() {
      if (!hangar.classList.contains('fv-hidden')) renderHangar();
    },
    journalOpen() {
      return !journal.classList.contains('fv-hidden');
    },
    // A short message at the top of the screen; kind: 'good' | 'warn' | 'info'.
    toast(text, kind = 'info') {
      const node = el('div', 'fv-toast fv-toast-' + kind, text);
      toasts.append(node);
      while (toasts.children.length > 4) toasts.firstChild.remove();
      setTimeout(() => node.classList.add('fv-toast-out'), 5200);
      setTimeout(() => node.remove(), 6000);
    },
    // Offers to continue a saved game on the start screen.
    offerContinue(description) {
      continueButton.classList.remove('fv-hidden');
      continueNote.textContent = description;
    },
    showCrash(reason, { note = '', canLoad = false } = {}) {
      crashReason.textContent = reason;
      crashNote.textContent = note;
      crashNote.classList.toggle('fv-hidden', !note);
      crashLoad.classList.toggle('fv-hidden', !canLoad);
      crash.classList.remove('fv-hidden');
    },
    hideCrash() {
      crash.classList.add('fv-hidden');
    },
  };
  startButton.addEventListener('click', () => api.onStart?.());
  continueButton.addEventListener('click', () => api.onContinue?.());
  crashButton.addEventListener('click', () => api.onRestart?.());
  crashLoad.addEventListener('click', () => api.onLoad?.());
  return api;
}
