// DOM overlays: loading / start screen, key help, crash screen.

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
  const brief = el('div', 'fv-brief');
  for (const [key, text] of KEY_HELP.slice(0, 9)) {
    const row = el('div', 'fv-key-row');
    row.append(el('span', 'fv-key', key), el('span', '', text));
    brief.append(row);
  }
  const choice = el('div', 'fv-choice');
  const tip = el('p', 'fv-tip', '');
  startCard.append(status, choice, startButton, brief, tip);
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
    el('p', 'fv-tip', 'H — закрыть'),
  );
  help.append(helpCard);

  const crash = el('div', 'fv-overlay fv-crash fv-hidden');
  const crashCard = el('div', 'fv-card');
  const crashReason = el('p', 'fv-reason', '');
  const crashButton = el('button', 'fv-button', 'Заново (R)');
  crashCard.append(el('h2', '', 'Авария'), crashReason, crashButton);
  crash.append(crashCard);

  root.append(start, help, crash);

  const api = {
    onStart: null,
    onRestart: null,
    onAircraft: null,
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
    showCrash(reason) {
      crashReason.textContent = reason;
      crash.classList.remove('fv-hidden');
    },
    hideCrash() {
      crash.classList.add('fv-hidden');
    },
  };
  startButton.addEventListener('click', () => api.onStart?.());
  crashButton.addEventListener('click', () => api.onRestart?.());
  return api;
}
