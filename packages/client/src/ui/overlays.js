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
    el('p', 'fv-tip', 'Посадка: закрылки 30° (F три раза), 65 узлов на прямой, над полосой убери газ и плавно тяни ручку на себя.'),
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
  const journalHead = el('h2', '', 'Журнал рейсов');
  const journalCoins = el('p', 'fv-sub', '');
  const journalList = el('div', 'fv-journal-list');
  journalCard.append(journalHead, journalCoins, journalList, el('p', 'fv-tip', 'J — закрыть. Сохранить игру — K, загрузить — L.'));
  journal.append(journalCard);
  let journalSource = null;

  // short messages at the top of the screen
  const toasts = el('div', 'fv-toasts');

  root.append(start, help, crash, journal, toasts);

  const STATUS_TEXT = { active: 'выполняется', open: 'доступен', done: 'выполнен', locked: 'закрыт', unavailable: 'нужны поплавки' };
  const renderJournal = () => {
    if (!journalSource) return;
    const { coins, list } = journalSource();
    journalCoins.textContent = `Монет: ${coins}`;
    journalList.replaceChildren();
    for (const m of list) {
      const row = el('div', 'fv-mission fv-mission-' + m.status);
      const head = el('div', 'fv-mission-head');
      head.append(el('b', '', m.title), el('span', 'fv-mission-reward', `${m.reward} монет`));
      const route = el('div', 'fv-mission-route', `${m.from} → ${m.to} · ${m.cargo}, ${m.cargoMass} кг`);
      const state = el('span', 'fv-mission-state', STATUS_TEXT[m.status] + (m.done > 1 ? ` ×${m.done}` : ''));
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
    // Shows the aircraft buttons and the take-off hint for the selected one.
    setAircraftChoice(list, selectedId) {
      const kt = (v) => Math.round(v / 0.514444 / 5) * 5;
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
        const about = a.id === 'vagabond' ? 'лёгкий и быстрый' : 'как настоящая Cessna 172';
        choice.append(el('span', 'fv-pick-note', about));
        tip.textContent = `Взлёт: сними стояночный тормоз (B), дай полный газ (W), на ${kt(a.speeds.rotate)} узлах потяни ручку на себя (↓). Набирай на ${kt(a.speeds.climb)} узлах, заходи на посадку на ${kt(a.speeds.approach)}.`;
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
