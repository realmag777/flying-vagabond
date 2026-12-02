// DOM overlays: loading / start screen, key help, crash screen, short messages.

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

  // the panel of the quarry truck: how much is dug, how full the truck is, what to do next
  const mining = el('div', 'fv-mining fv-hidden');
  const miningTitle = el('div', 'fv-mining-title', '');
  const miningBar = (label) => {
    const row = el('div', 'fv-mining-row');
    const fill = el('div', 'fv-mining-fill');
    const track = el('div', 'fv-mining-track');
    track.append(fill);
    const value = el('span', 'fv-mining-value', '');
    row.append(el('span', 'fv-mining-label', label), track, value);
    return { row, fill, value };
  };
  const miningDug = miningBar('Выработано');
  const miningLoad = miningBar('Кузов');
  const miningHint = el('div', 'fv-mining-hint', '');
  mining.append(
    miningTitle,
    miningDug.row,
    miningLoad.row,
    miningHint,
    el('div', 'fv-mining-keys', 'W S или ↑ ↓ — ход · A D или ← → — руль · пробел — тормоз · E — вернуться в самолёт'),
  );
  let miningShown = '';

  // one line about the fishing (or a shark), above the instruments
  const fishing = el('div', 'fv-fishing fv-hidden', '');
  let fishingShown = '';

  // "something is near": one quiet line; and the card of a thing just found
  const sense = el('div', 'fv-sense fv-hidden', '');
  let senseShown = '';
  const find = el('div', 'fv-find fv-hidden');
  const findHead = el('div', 'fv-find-head', 'Находка');
  const findTitle = el('div', 'fv-find-title', '');
  const findText = el('div', 'fv-find-text', '');
  const findReward = el('div', 'fv-find-reward', '');
  find.append(findHead, findTitle, findText, findReward);
  let findTimer = 0;

  // short messages at the top of the screen
  const toasts = el('div', 'fv-toasts');

  root.append(start, help, crash, mining, fishing, sense, find, toasts);

  const api = {
    onStart: null,
    onRestart: null,
    onAircraft: null,
    onContinue: null,
    onLoad: null,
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
        if (a.hull && !a.hull.steerPitch) {
          tip.textContent =
            'Катер: W — ход, S — сбавить, стрелки ← → — руль. Не летает и не ныряет. Торгует у причалов: остановись у пирса и открой рынок (O).';
          return;
        }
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
    // info: { title, progress 0..1, left kg, load kg, capacity kg, hint }
    showMining(info) {
      const text = `${info.title}|${Math.round(info.progress * 1000)}|${Math.round(info.load)}|${info.hint}`;
      if (text === miningShown) return;
      miningShown = text;
      mining.classList.remove('fv-hidden');
      miningTitle.textContent = info.title;
      miningDug.fill.style.width = `${Math.round(info.progress * 100)}%`;
      miningDug.value.textContent = `${Math.round(info.progress * 100)}% · осталось ${Math.round(info.left)} кг`;
      miningLoad.fill.style.width = `${Math.round(Math.min(1, info.load / info.capacity) * 100)}%`;
      miningLoad.fill.classList.toggle('fv-mining-full', info.load >= info.capacity - 0.5);
      miningLoad.value.textContent = `${Math.round(info.load)} / ${info.capacity} кг`;
      miningHint.textContent = info.hint;
    },
    // text: '' hides the line; urgent: a bite or a shark
    showFishing(text, urgent) {
      const key = text + (urgent ? '!' : '');
      if (key === fishingShown) return;
      fishingShown = key;
      fishing.classList.toggle('fv-hidden', !text);
      fishing.classList.toggle('fv-fishing-urgent', !!urgent);
      fishing.textContent = text;
    },
    // text: '' hides the line
    showSense(text) {
      if (text === senseShown) return;
      senseShown = text;
      sense.classList.toggle('fv-hidden', !text);
      sense.textContent = text;
    },
    // info: { title, text, reward, count, of }: the card stays for a while and goes by itself
    showFind(info) {
      findHead.textContent = `Находка ${info.count} из ${info.of}`;
      findTitle.textContent = info.title;
      findText.textContent = info.text;
      findReward.textContent = `+${info.reward} монет · все находки — в меню, вкладка «Находки»`;
      find.classList.remove('fv-hidden', 'fv-find-out');
      clearTimeout(findTimer);
      findTimer = setTimeout(() => {
        find.classList.add('fv-find-out');
        findTimer = setTimeout(() => find.classList.add('fv-hidden'), 900);
      }, 11000);
    },
    hideMining() {
      miningShown = '';
      mining.classList.add('fv-hidden');
    },
    // The game menu (map, missions, hangar, weapons) is made in main.js and hooked in here.
    menu: null,
    toggleJournal() {
      api.menu?.toggle('map');
    },
    toggleHangar() {
      api.menu?.toggle('hangar');
    },
    menuOpen() {
      return !!api.menu?.isOpen();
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
