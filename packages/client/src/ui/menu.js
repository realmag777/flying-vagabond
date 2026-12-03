// The game menu: one full-screen panel with tabs - the map of missions, the list of missions, the
// market, the peoples of the islands, the hangar and the armoury. It replaces the small pop-up windows. While it is open the game is paused.
//
// createMenu(root, source, actions):
//   source()  -> everything the menu shows (see app.js)
//   actions   -> { selectMission(id), buyAircraft(id), chooseAircraft(id), buyUpgrade(id), buyWeapon(id), mountWeapon(id) }
//                each returns '' or the reason of a refusal; onOpen(), onClose()

import { t, sentences, decimal } from '../i18n.js';
import { createLanguageSwitch } from './language.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const TABS = [
  ['map', t('Карта')],
  ['missions', t('Задания')],
  ['market', t('Рынок')],
  ['business', t('Дело')],
  ['peoples', t('Острова')],
  ['finds', t('Находки')],
  ['worlds', t('Миры')],
  ['hangar', t('Ангар')],
  ['weapons', t('Оружие')],
];
const STATUS = { active: t('выполняется'), open: t('доступно'), done: t('выполнено'), locked: t('закрыто'), unavailable: t('нужен другой аппарат') };
const MISSING = {
  weapon: t('нужен пулемёт'),
  floats: t('нужен аппарат, который садится на воду'),
  vtol: t('нужен вертолёт'),
  capacity: t('груз слишком тяжёл для этого аппарата'),
  dive: t('нужна ныряющая лодка'),
  space: t('нужна ракета'),
};
const KIND = { delivery: t('доставка'), course: t('трасса на время'), drop: t('сброс груза'), hunt: t('охота на пиратов') };
const KIND_COLOR = { delivery: '#ffd23c', course: '#66d9ff', drop: '#ff9a4a', hunt: '#ff5a4a' };
const MEDAL = { gold: t('золото'), silver: t('серебро'), bronze: t('бронза'), none: t('без медали') };

export function createMenu(root, source, actions) {
  const overlay = el('div', 'gm gm-hidden');
  const panel = el('div', 'gm-panel');
  const head = el('div', 'gm-head');
  const title = el('div', 'gm-title', 'FLYING VAGABOND');
  const tabs = el('div', 'gm-tabs');
  const coins = el('div', 'gm-coins', '');
  const close = el('button', 'gm-close', '✕');
  head.append(title, tabs, coins, close);
  const body = el('div', 'gm-body');
  const foot = el('div', 'gm-foot');
  foot.append(
    el('span', '', t('J — карта и задания · O — рынок · I — дело · G — ангар · Esc — закрыть · пока меню открыто, игра стоит на паузе')),
    // the language: the page is loaded again in it, so a flight that is not saved would be lost
    createLanguageSwitch('fv-lang-box', () =>
      window.confirm(t('Страница загрузится заново, несохранённый полёт пропадёт (сохранить — K). Сменить язык?')),
    ),
  );
  panel.append(head, body, foot);
  overlay.append(panel);
  root.append(overlay);

  let tab = 'map';
  let picked = null; // mission id shown in the side panel of the map
  let note = '';
  const view = { zoom: 1, east: 0, north: 0 }; // the map: the wheel zooms, dragging moves
  let drag = null; // { x, y, east, north, scale, moved }
  let sideScroll = 0; // the list beside the map keeps its place when the map is redrawn
  const tabButtons = {};
  for (const [id, label] of TABS) {
    const b = el('button', 'gm-tab', label);
    b.addEventListener('click', () => show(id));
    tabs.append(b);
    tabButtons[id] = b;
  }

  const say = (problem, ok) => {
    // what the action did to the player's name on an island is said in the same note
    const news = actions.takeNews?.() || '';
    note = problem ? t('Не вышло: {0}', problem) : ok + (news ? ' · ' + news : '');
    render();
  };

  // ----- a mission card (used by the list and by the side panel of the map) -----
  const missionCard = (m, compact) => {
    const card = el('div', `gm-card gm-mission gm-${m.status}`);
    card.style.setProperty('--accent', KIND_COLOR[m.kind] || '#ffd23c');
    const top = el('div', 'gm-card-top');
    top.append(el('span', 'gm-kind', KIND[m.kind] || m.kind), el('span', 'gm-reward', t('{0} монет', m.reward)));
    card.append(top, el('div', 'gm-card-title', m.title));
    let route;
    if (m.kind === 'course') route = m.record ? t('{0} · лучший: {1} с, {2}', m.from, m.record.time.toFixed(1), MEDAL[m.record.medal]) : m.from;
    else if (m.kind === 'hunt') route = t('{0} · пиратов: {1}', m.from, m.count);
    else route = t('{0} → {1} · {2}, {3} кг', m.from, m.to, m.cargo, m.cargoMass);
    card.append(el('div', 'gm-route', route));
    if (!compact) card.append(el('div', 'gm-text', m.status === 'locked' ? t('Сначала выполни: {0}', m.requires.join(', ')) : m.text));
    if (m.kind === 'course' && !compact)
      card.append(el('div', 'gm-route', t('золото {0} с · серебро {1} с · бронза {2} с', m.medals.gold, m.medals.silver, m.medals.bronze)));
    const bottom = el('div', 'gm-card-bottom');
    bottom.append(
      el(
        'span',
        'gm-state',
        (m.status === 'unavailable' ? MISSING[m.missing] || STATUS.unavailable : STATUS[m.status]) + (m.done > 1 ? ` ×${m.done}` : ''),
      ),
    );
    if (m.status === 'open' || m.status === 'done') {
      const b = el('button', 'gm-btn', m.status === 'done' ? t('Ещё раз') : t('Взять'));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        say(actions.selectMission(m.id), t('Задание выбрано: {0}', m.title));
      });
      bottom.append(b);
    }
    card.append(bottom);
    return card;
  };

  // ----- the map -----
  const drawMap = (data) => {
    const wrap = el('div', 'gm-map-wrap');
    const canvas = el('canvas', 'gm-map');
    const side = el('div', 'gm-side');
    wrap.append(canvas, side);
    body.append(wrap);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    // the frame of the world: every island and every mission point
    let minN = Infinity;
    let maxN = -Infinity;
    let minE = Infinity;
    let maxE = -Infinity;
    for (const i of data.islands) {
      minN = Math.min(minN, i.north - i.size / 2);
      maxN = Math.max(maxN, i.north + i.size / 2);
      minE = Math.min(minE, i.east - i.size / 2);
      maxE = Math.max(maxE, i.east + i.size / 2);
    }
    const pad = 1500;
    const fit = Math.min(w / (maxE - minE + pad * 2), h / (maxN - minN + pad * 2));
    const scale = fit * view.zoom;
    if (view.zoom === 1) {
      view.east = (minE + maxE) / 2;
      view.north = (minN + maxN) / 2;
    }
    const centreE = view.east;
    const centreN = view.north;
    const X = (east) => w / 2 + (east - centreE) * scale;
    const Y = (north) => h / 2 - (north - centreN) * scale;
    // the sea, a grid
    c.fillStyle = '#0c2c48';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.05)';
    c.lineWidth = 1;
    for (let n = Math.ceil((minN - pad) / 5000) * 5000; n < maxN + pad; n += 5000) {
      c.beginPath();
      c.moveTo(0, Y(n));
      c.lineTo(w, Y(n));
      c.stroke();
    }
    for (let e = Math.ceil((minE - pad) / 5000) * 5000; e < maxE + pad; e += 5000) {
      c.beginPath();
      c.moveTo(X(e), 0);
      c.lineTo(X(e), h);
      c.stroke();
    }
    // islands
    c.textAlign = 'center';
    for (const i of data.islands) {
      const half = (i.size / 2) * scale;
      if (i.altitude > 5000) {
        // the Moon hangs far above the sea: a small disc, so that it does not hide the islands under it
        c.fillStyle = '#d9dde6';
        c.beginPath();
        c.arc(X(i.east), Y(i.north), 13, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = 'rgba(90,100,120,0.55)';
        for (const [dx, dy, r] of [
          [-4, -3, 3.2],
          [5, 2, 2.4],
          [-1, 6, 1.8],
        ]) {
          c.beginPath();
          c.arc(X(i.east) + dx, Y(i.north) + dy, r, 0, Math.PI * 2);
          c.fill();
        }
        c.font = '600 12px system-ui, sans-serif';
        c.fillStyle = '#fff';
        c.fillText(t('{0} · {1} км вверх', i.name, Math.round(i.altitude / 1000)), X(i.east), Y(i.north) - 19);
        continue;
      }
      if (i.thumbnail) c.drawImage(i.thumbnail, X(i.east) - half, Y(i.north) - half, half * 2, half * 2);
      if (i.floating) {
        c.setLineDash([4, 4]);
        c.strokeStyle = 'rgba(255,255,255,0.7)';
        c.beginPath();
        c.arc(X(i.east), Y(i.north), half * 0.8, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
      }
      c.font = '600 12px system-ui, sans-serif';
      c.fillStyle = '#fff';
      c.fillText(i.floating ? t('{0} · {1} м', i.name, Math.round(i.altitude)) : i.name, X(i.east), Y(i.north) - half - 5);
    }
    c.font = '11px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,0.75)';
    for (const t of data.towns) {
      c.fillRect(X(t.east) - 2, Y(t.north) - 2, 4, 4);
      c.fillText(t.name, X(t.east), Y(t.north) + 14);
    }
    for (const d of data.diveSites) {
      c.fillStyle = '#5fd0ff';
      c.fillText('◆ ' + d.name, X(d.east), Y(d.north));
    }
    // what has been found
    c.fillStyle = '#ffe680';
    for (const f of data.finds?.list || []) if (f.found) c.fillText('✦', X(f.east), Y(f.north) + 4);
    // piers
    c.fillStyle = '#9fd8ff';
    for (const p of data.ports || []) c.fillText('⚓', X(p.east), Y(p.north) + 4);
    // quarries
    for (const q of data.quarries) {
      if (q.north === undefined) continue;
      c.fillStyle = '#ff9a4a';
      c.fillText('▲ ' + (q.owned ? t('{0} — твой', q.name) : q.name), X(q.east), Y(q.north) - 9);
    }
    // resident traders under way
    c.fillStyle = '#ffd27a';
    for (const t of data.traders || []) if (t.travelling) c.fillText((t.kind === 'plane' ? '✈ ' : '⛴ ') + t.name, X(t.east), Y(t.north) + 4);
    // missions: a mark at the start of every one; the chosen one also shows its route
    // (a line to the end, the chain of rings, or the hunting area)
    const hot = []; // clickable points: { x, y, bx, by, id }
    const byId = new Map(data.missions.map((m) => [m.id, m]));
    const chosenId = picked || data.list.find((m) => m.status === 'active')?.id;
    const startOf = (m, kind) => (kind === 'course' ? m.gates[0] : m.from || m.to);
    const route = (item) => {
      const m = byId.get(item.id);
      c.lineWidth = 3;
      if (item.kind === 'course') {
        c.setLineDash([6, 5]);
        c.beginPath();
        m.gates.forEach((g, k) => (k ? c.lineTo(X(g.east), Y(g.north)) : c.moveTo(X(g.east), Y(g.north))));
        c.stroke();
        c.setLineDash([]);
        for (const g of m.gates) {
          c.beginPath();
          c.arc(X(g.east), Y(g.north), 3, 0, Math.PI * 2);
          c.fill();
        }
      } else if (item.kind === 'hunt') {
        c.globalAlpha = 0.18;
        c.beginPath();
        c.arc(X(m.from.east), Y(m.from.north), m.from.radius * scale, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = 1;
        c.stroke();
      } else if (m.from) {
        // a bent line with an arrow head
        const x0 = X(m.from.east);
        const y0 = Y(m.from.north);
        const x1 = X(m.to.east);
        const y1 = Y(m.to.north);
        const mx = (x0 + x1) / 2 - (y1 - y0) * 0.14;
        const my = (y0 + y1) / 2 + (x1 - x0) * 0.14;
        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(mx, my, x1, y1);
        c.stroke();
        const a = Math.atan2(y1 - my, x1 - mx);
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x1 - 13 * Math.cos(a - 0.4), y1 - 13 * Math.sin(a - 0.4));
        c.lineTo(x1 - 13 * Math.cos(a + 0.4), y1 - 13 * Math.sin(a + 0.4));
        c.fill();
      }
      if (item.kind !== 'course' && item.kind !== 'hunt') {
        // the end: a ring with the name of the place
        c.beginPath();
        c.arc(X(m.to.east), Y(m.to.north), 9, 0, Math.PI * 2);
        c.stroke();
        c.font = '600 12px system-ui, sans-serif';
        c.fillText(m.to.name, X(m.to.east), Y(m.to.north) + 24);
      }
    };
    for (const item of data.list) {
      const start = startOf(byId.get(item.id), item.kind);
      const bx = X(start.east);
      const by = Y(start.north);
      // several missions start at the same place: their marks stand in rows beside it
      const k = hot.filter((p) => Math.hypot(p.bx - bx, p.by - by) < 6).length;
      const x = bx + (k % 5) * 15;
      const y = by + Math.floor(k / 5) * 15;
      const chosen = item.id === chosenId;
      const off = item.status === 'locked' || item.status === 'unavailable';
      const color = off ? '#7f8fa0' : KIND_COLOR[item.kind] || '#ffd23c';
      c.strokeStyle = color;
      c.fillStyle = color;
      if (chosen) route(item);
      c.globalAlpha = off && !chosen ? 0.55 : 1;
      c.beginPath();
      c.arc(x, y, chosen ? 9 : 6.5, 0, Math.PI * 2);
      c.fill();
      if (chosen) {
        c.lineWidth = 2;
        c.strokeStyle = '#fff';
        c.stroke();
      }
      c.fillStyle = '#10202e';
      c.font = 'bold 10px system-ui, sans-serif';
      c.fillText(item.status === 'done' ? '✓' : item.status === 'active' ? '▶' : off ? '×' : '!', x, y + 3.5);
      c.globalAlpha = 1;
      hot.push({ x, y, bx, by, id: item.id });
    }
    // the player
    c.save();
    c.translate(X(data.me.east), Y(data.me.north));
    c.rotate(data.me.heading);
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(7, 8);
    c.lineTo(0, 4);
    c.lineTo(-7, 8);
    c.closePath();
    c.fill();
    c.restore();
    const under = (e) => {
      const r = canvas.getBoundingClientRect();
      let best = null;
      for (const p of hot) {
        const d = Math.hypot(p.x - (e.clientX - r.left), p.y - (e.clientY - r.top));
        if (d < 16 && (!best || d < best.d)) best = { d, id: p.id };
      }
      return best;
    };
    canvas.addEventListener('mousemove', (e) => {
      canvas.style.cursor = under(e) ? 'pointer' : 'default';
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        const px = e.clientX - r.left - w / 2;
        const py = e.clientY - r.top - h / 2;
        const zoom = Math.max(1, Math.min(8, view.zoom * (e.deltaY < 0 ? 1.25 : 0.8)));
        // the point under the cursor stays where it is
        const east = centreE + px / scale;
        const north = centreN - py / scale;
        view.zoom = zoom;
        view.east = east - px / (fit * zoom);
        view.north = north + py / (fit * zoom);
        render();
      },
      { passive: false },
    );
    canvas.addEventListener('mousedown', (e) => {
      if (view.zoom > 1) drag = { x: e.clientX, y: e.clientY, east: centreE, north: centreN, scale, moved: false };
    });
    canvas.addEventListener('click', (e) => {
      const best = under(e);
      if (best) {
        picked = best.id;
        note = '';
        render();
      }
    });
    // the side panel: the chosen mission, the list of the others, then what the marks mean
    const shown = data.list.find((m) => m.id === chosenId);
    side.append(el('div', 'gm-side-head', shown ? t('Задание') : t('Заданий сейчас нет')));
    if (shown) side.append(missionCard(shown, false));
    if (note) side.append(el('div', 'gm-note', note));
    const order = { active: 0, open: 1, done: 2, unavailable: 3, locked: 4 };
    const rows = el('div', 'gm-rows');
    for (const m of [...data.list].sort((a, b) => order[a.status] - order[b.status])) {
      const off = m.status === 'locked' || m.status === 'unavailable';
      const row = el('button', 'gm-row' + (m.id === chosenId ? ' gm-row-on' : '') + (off ? ' gm-row-off' : ''));
      const dot = el('span', 'gm-dot');
      dot.style.background = off ? '#7f8fa0' : KIND_COLOR[m.kind];
      row.append(dot, el('span', 'gm-row-title', m.title), el('span', 'gm-row-reward', m.status === 'done' ? '✓' : `${m.reward}`));
      row.addEventListener('click', () => {
        picked = m.id;
        note = '';
        render();
      });
      rows.append(row);
    }
    side.append(el('div', 'gm-side-head', t('Все задания · {0}', data.list.length)), rows);
    const legend = el('div', 'gm-legend');
    legend.append(el('div', 'gm-side-head', t('Как читать карту')));
    for (const [kind, label] of Object.entries(KIND)) {
      const row = el('div', 'gm-legend-row');
      const dot = el('span', 'gm-dot');
      dot.style.background = KIND_COLOR[kind];
      row.append(dot, el('span', '', label));
      legend.append(row);
    }
    legend.append(
      el(
        'div',
        'gm-text',
        t(
          'Кружок — начало задания: нажми на него, появится путь. Серый — пока недоступно. Колесо мыши — ближе и дальше, приблизив, карту можно двигать. Белая стрелка — ты. Пунктирное кольцо — остров в воздухе. ◆ — место для ныряния. ▲ — карьер. ⚓ — причал: там торгуют с воды.',
        ),
      ),
    );
    side.append(legend);
    side.scrollTop = sideScroll;
    side.addEventListener('scroll', () => (sideScroll = side.scrollTop));
  };

  const drawMissions = (data) => {
    const grid = el('div', 'gm-grid');
    const order = { active: 0, open: 1, done: 2, unavailable: 3, locked: 4 };
    for (const m of [...data.list].sort((a, b) => order[a.status] - order[b.status])) grid.append(missionCard(m, false));
    if (note) body.append(el('div', 'gm-note', note));
    body.append(grid);
  };

  const bar = (label, share, text) => {
    const row = el('div', 'gm-stat');
    const track = el('div', 'gm-stat-track');
    const fill = el('div', 'gm-stat-fill');
    fill.style.width = `${Math.round(Math.max(0.03, Math.min(1, share)) * 100)}%`;
    track.append(fill);
    row.append(el('span', 'gm-stat-label', label), track, el('span', 'gm-stat-value', text));
    return row;
  };

  const drawHangar = (data) => {
    if (data.locked) body.append(el('div', 'gm-note', t('Сменить аппарат сейчас нельзя: {0}.', data.locked)));
    if (note) body.append(el('div', 'gm-note', note));
    const grid = el('div', 'gm-grid');
    for (const a of data.craft) {
      const card = el('div', 'gm-card gm-craft' + (a.current ? ' gm-active' : ''));
      const top = el('div', 'gm-card-top');
      const lent = a.cardLeft > 0 && !a.owned;
      top.append(
        el('span', 'gm-kind', a.tags.join(' · ')),
        el('span', 'gm-reward', a.owned ? t('в ангаре') : lent ? t('по карточке {0} мин', Math.ceil(a.cardLeft / 60)) : t('{0} монет', a.price)),
      );
      card.append(top, el('div', 'gm-card-title', a.name), el('div', 'gm-text', a.text));
      card.append(
        bar(t('Скорость'), (a.topSpeedKmh || 100) / 1100, a.topSpeedKmh ? t('до {0} км/ч', a.topSpeedKmh) : '—'),
        bar(t('Груз'), a.kit.capacity / 400, t('{0} кг', a.kit.capacity)),
      );
      const bottom = el('div', 'gm-card-bottom');
      bottom.append(el('span', 'gm-state', a.current ? t('сейчас летаешь на нём') : ''));
      if (!a.owned && !lent) {
        const b = el('button', 'gm-btn', a.affordable ? t('Купить') : t('Не хватает монет'));
        b.disabled = !a.affordable;
        b.addEventListener('click', () => say(actions.buyAircraft(a.id), t('Куплено: {0}', a.name)));
        bottom.append(b);
      } else if (!a.current) {
        const b = el('button', 'gm-btn', t('Выбрать'));
        b.disabled = !!data.locked;
        b.addEventListener('click', () => say(actions.chooseAircraft(a.id), t('Ты на ближайшем аэродроме, аппарат: {0}', a.name)));
        bottom.append(b);
      }
      card.append(bottom);
      if (a.current && a.owned) {
        for (const u of a.upgrades) {
          const row = el('div', 'gm-upgrade');
          row.append(el('span', 'gm-upgrade-name', u.name), el('span', 'gm-pips', '◆'.repeat(u.level) + '◇'.repeat(u.max - u.level)));
          const b = el('button', 'gm-btn gm-btn-small', u.price === null ? t('максимум') : `${u.price}`);
          b.title = u.text;
          b.disabled = u.price === null || data.coins < u.price;
          b.addEventListener('click', () => say(actions.buyUpgrade(u.id), t('Улучшение установлено: {0}', u.name)));
          row.append(b);
          card.append(row);
        }
      }
      grid.append(card);
    }
    body.append(grid);
  };

  const drawWeapons = (data) => {
    body.append(
      el(
        'div',
        'gm-text gm-lead',
        t('Пулемёт нужен против пиратов и для заданий-охот. Покупается один раз и переставляется на любой аппарат. Огонь — клавиша Q (держать).'),
      ),
    );
    if (note) body.append(el('div', 'gm-note', note));
    const grid = el('div', 'gm-grid');
    for (const w of data.weapons) {
      const card = el('div', 'gm-card gm-craft' + (w.mounted ? ' gm-active' : ''));
      card.style.setProperty('--accent', '#ff5a4a');
      const top = el('div', 'gm-card-top');
      top.append(el('span', 'gm-kind', t('оружие')), el('span', 'gm-reward', w.owned ? t('куплено') : t('{0} монет', w.price)));
      card.append(top, el('div', 'gm-card-title', w.name), el('div', 'gm-text', w.text));
      card.append(
        bar(t('Темп'), w.rate / 14, t('{0} в секунду', w.rate)),
        bar(t('Урон'), w.damage / 34, `${w.damage}`),
        bar(t('Дальность'), w.range / 800, t('{0} м', w.range)),
      );
      const bottom = el('div', 'gm-card-bottom');
      bottom.append(el('span', 'gm-state', w.mounted ? t('установлено') : ''));
      if (!w.mounted) {
        const b = el('button', 'gm-btn', w.owned ? t('Установить') : w.affordable ? t('Купить') : t('Не хватает монет'));
        b.disabled = !w.owned && !w.affordable;
        b.addEventListener('click', () =>
          say(
            w.owned ? actions.mountWeapon(w.id) : actions.buyWeapon(w.id),
            w.owned ? t('Установлено: {0}', w.name) : t('Куплено и установлено: {0}', w.name),
          ),
        );
        bottom.append(b);
      }
      card.append(bottom);
      grid.append(card);
    }
    body.append(grid);
  };

  // ----- the market -----
  const coinsText = (p) => (p >= 20 ? p.toFixed(0) : p.toFixed(1));
  // a share as a percentage, a weight as a multiplier: '5%', '1,5%', '1,5'
  const factor = (x) => String(Math.round(x * 10) / 10).replace('.', t(','));
  const percent = (share) => factor(share * 100) + '%';
  const KIND_TEXT = { cheap: t('здесь дёшево'), dear: t('здесь дорого'), normal: '' };
  const holdBar = (data) => {
    const box = el('div', 'gm-hold');
    const cargo = data.hold.capacityAll - data.hold.capacity; // the cargo of a mission on board
    box.append(
      bar(
        t('Трюм'),
        (data.hold.mass + cargo) / Math.max(1, data.hold.capacityAll),
        t('{0} / {1} кг', Math.round(data.hold.mass + cargo), data.hold.capacityAll),
      ),
    );
    const parts = data.hold.list.map((h) => t('{0} {1} кг', h.name, Math.round(h.kg)));
    if (cargo > 0) parts.push(t('груз задания {0} кг', Math.round(cargo)));
    box.append(el('div', 'gm-text', parts.length ? parts.join(' · ') : t('Трюм пуст.')));
    return box;
  };
  const drawMarket = (data) => {
    const m = data.market;
    const top = el('div', 'gm-market-top');
    const title = el('div', '');
    title.append(
      el('div', 'gm-card-title', m ? m.name : t('Ты не на рынке')),
      el(
        'div',
        'gm-text',
        m
          ? t('Покупай, что здесь дёшево, и вези туда, где это дорого. Продашь много сразу — цена просядет и потом вернётся.')
          : t('Торговать можно, стоя на аэродроме острова или на воде у причала (⚓ на карте): сядь или подойди и остановись. Ниже — цены везде.'),
      ),
    );
    top.append(title, holdBar(data));
    body.append(top);
    // the name the player has with the people of this market, and what it gives him here
    const edge = m ? m.edge || 0 : 0;
    if (m && m.people) {
      const p = m.people;
      const line = el('div', 'gm-edge' + (edge > 0 ? ' gm-edge-on' : ''));
      line.append(
        el('b', '', t('{0}: ты здесь {1}.', p.people, p.rankName)),
        el(
          'span',
          '',
          edge > 0
            ? ' ' + t('Тебе продают на {0} дешевле и платят на {0} больше — цены ниже уже твои.', percent(edge))
            : p.next
              ? ' ' + t('Цены для тебя обычные. Со ступени «{0}» будут лучше (вкладка «Острова»).', p.next.rankName)
              : ' ' + t('Цены для тебя обычные.'),
        ),
      );
      body.append(line);
    }
    if (note) body.append(el('div', 'gm-note', note));
    if (m) {
      // ore waiting in the stores of the player's quarries on this island
      for (const q of data.quarries.filter((x) => x.owned && x.market === m.id && x.store >= 1)) {
        const row = el('div', 'gm-store');
        row.append(el('span', '', t('Склад: {0} — {1} кг ({2}). Твоя руда, грузится бесплатно.', q.name, Math.round(q.store), q.goodName)));
        const b = el('button', 'gm-btn', t('Погрузить'));
        b.addEventListener('click', () => say(actions.loadOre(q.id), t('Руда в трюме. Вези туда, где она дорога.')));
        row.append(b);
        body.append(row);
      }
      const table = el('div', 'gm-goods');
      const head = el('div', 'gm-goods-row gm-goods-head');
      for (const label of [t('Товар'), t('Купить, за кг'), t('Продать, за кг'), t('В трюме'), '']) head.append(el('span', '', label));
      table.append(head);
      for (const g of m.quote) {
        const row = el('div', 'gm-goods-row gm-goods-' + g.kind);
        const name = el('span', 'gm-goods-name');
        name.append(el('b', '', g.name));
        if (KIND_TEXT[g.kind]) name.append(el('i', 'gm-tag gm-tag-' + g.kind, KIND_TEXT[g.kind]));
        const hint =
          g.kind === 'dear' && g.cheapest
            ? t('дешевле всего: {0}, около {1}', g.cheapest.name, coinsText(g.cheapest.price))
            : g.best
              ? t('дороже всего: {0}, около {1}', g.best.name, coinsText(g.best.price))
              : '';
        if (hint) name.append(el('small', '', hint));
        const act = el('span', 'gm-goods-act');
        const button = (text, handler, disabled, second) => {
          const b = el('button', 'gm-btn gm-btn-small' + (second ? ' gm-btn-second' : ''), text);
          b.disabled = !!disabled;
          b.addEventListener('click', handler);
          act.append(b);
        };
        const room = data.hold.capacity - data.hold.mass;
        if (!g.ore) {
          button('+10', () => say(actions.buyGoods(g.good, 10), t('Куплено: {0}, 10 кг', g.name)), room < 10);
          button(
            t('Макс'),
            () => say(actions.buyGoods(g.good, Infinity), t('Куплено: {0}, сколько влезло и на сколько хватило монет', g.name)),
            room < 1,
          );
        }
        button('−10', () => say(actions.sellGoods(g.good, 10), t('Продано: {0}, 10 кг', g.name)), g.inHold < 1, true);
        button(t('Всё'), () => say(actions.sellGoods(g.good, Infinity), t('Продано: {0}, всё', g.name)), g.inHold < 1, true);
        row.append(
          name,
          el('span', 'gm-num', g.ore ? '—' : coinsText(g.buy * (1 - edge))),
          el('span', 'gm-num gm-num-sell', coinsText(g.sell * (1 + edge)) + (g.moved > 0.15 ? ' ▼' : g.moved < -0.15 ? ' ▲' : '')),
          el(
            'span',
            'gm-num',
            g.inHold < 1
              ? '—'
              : g.paidPerKg > 0
                ? t('{0} кг по {1}', Math.round(g.inHold), coinsText(g.paidPerKg))
                : t('{0} кг', Math.round(g.inHold)),
          ),
          act,
        );
        table.append(row);
      }
      body.append(table);
    }
    // prices on every island
    body.append(el('div', 'gm-side-head gm-gap', t('Цены на всех островах — за сколько там купят килограмм')));
    const grid = el('div', 'gm-prices');
    grid.style.gridTemplateColumns = `150px repeat(${data.prices.markets.length}, minmax(0, 1fr))`;
    grid.append(el('span', 'gm-prices-head', ''));
    for (const market of data.prices.markets)
      grid.append(el('span', 'gm-prices-head' + (m && m.id === market.id ? ' gm-prices-here' : ''), market.place));
    for (const r of data.prices.rows) {
      grid.append(el('span', 'gm-prices-name', r.name));
      r.prices.forEach((p, k) => {
        const here = m && m.id === data.prices.markets[k].id ? ' gm-prices-here' : '';
        grid.append(el('span', 'gm-prices-cell' + here + (p ? ' gm-prices-' + p.kind : ''), p ? coinsText(p.price) : '·'));
      });
    }
    body.append(
      grid,
      el(
        'div',
        'gm-text gm-gap',
        t('Зелёное — там товар делают, он дёшев: покупай. Жёлтое — там он нужен: вези продавать. Точка — там им не торгуют.'),
      ),
    );
    // the neighbours who trade too
    if (data.traders && data.traders.length) {
      body.append(el('div', 'gm-side-head gm-gap', t('Соседи-торговцы — они возят товар сами, и цены от этого тоже меняются')));
      for (const tr of data.traders) {
        const who = (tr.kind === 'plane' ? '✈' : '⛴') + ' ' + tr.name;
        const what = !tr.travelling
          ? t('{0} — стоит на рынке: {1}. Наторговал {2} монет.', who, tr.at, tr.profit)
          : tr.kg > 0
            ? t('{0} — везёт {1} кг, {2}: {3} → {4}. Наторговал {5} монет.', who, tr.kg, tr.good.toLowerCase(), tr.from, tr.to, tr.profit)
            : t('{0} — идёт порожняком: {1} → {2}. Наторговал {3} монет.', who, tr.from, tr.to, tr.profit);
        body.append(el('div', 'gm-text', what));
      }
      if (data.deals.length) {
        body.append(el('div', 'gm-side-head gm-gap', t('Последние сделки соседей')));
        for (const d of data.deals) {
          const minutes = Math.max(0, Math.round(d.ago / 60));
          const when = minutes < 1 ? t('только что') : t('{0} мин назад', minutes);
          body.append(
            el('div', 'gm-text', t('{0}: {1} кг, {2} — {3}, выручил {4} монет · {5}', d.name, d.kg, d.good.toLowerCase(), d.place, d.coins, when)),
          );
        }
      }
    }
  };

  // what a hired driver is doing, in words
  const DRIVER_STATUS = {
    idle: t('Водитель заводит мотор.'),
    digging: t('Водитель сгребает руду.'),
    hauling: t('Водитель везёт руду на склад.'),
    full: t('Водитель ждёт: склад полон, вывези руду.'),
    unpaid: t('Водитель ждёт: нечем заплатить за ходку.'),
    done: t('Водитель пласт выработан, отдыхает.'),
    driven: t('Водитель ждёт, пока ты за рулём.'),
  };

  // ----- "the business": the ways of earning and the quarries -----
  const drawBusiness = (data) => {
    if (note) body.append(el('div', 'gm-note', note));
    body.append(el('div', 'gm-text gm-lead', t('Пять способов заработать. Ни один не обязателен — можно просто летать.')));
    const ways = el('div', 'gm-grid');
    const way = (title, coinsEarned, color, lines, button) => {
      const card = el('div', 'gm-card');
      card.style.setProperty('--accent', color);
      const top = el('div', 'gm-card-top');
      top.append(el('span', 'gm-kind', t('путь')), el('span', 'gm-reward', t('принёс {0} монет', Math.round(coinsEarned))));
      card.append(top, el('div', 'gm-card-title', title));
      for (const line of lines) card.append(el('div', 'gm-text', line));
      const bottom = el('div', 'gm-card-bottom');
      bottom.append(el('span', '', ''));
      const b = el('button', 'gm-btn', button[0]);
      b.addEventListener('click', () => show(button[1]));
      bottom.append(b);
      card.append(bottom);
      ways.append(card);
    };
    const open = data.list.filter((x) => x.status === 'open').length;
    way(
      t('Задания'),
      data.ledger.missions,
      KIND_COLOR.delivery,
      [t('Доставки, трассы на время, сброс груза. Монеты сразу, вкладывать ничего не нужно.'), t('Сейчас доступно: {0}.', open)],
      [t('Карта заданий'), 'map'],
    );
    const routes = data.routes.map((r) => t('{0}: {1} → {2}, около +{3} за кг', r.name, r.from, r.to, coinsText(r.margin)));
    way(
      t('Торговля'),
      data.ledger.trade,
      '#7fe0a0',
      [
        t('Купил, где дёшево, — продал, где дорого. Чем больше трюм, тем больше прибыль с рейса.'),
        ...(routes.length ? [t('Сейчас выгодно:'), ...routes] : []),
      ],
      [t('Рынок и цены'), 'market'],
    );
    const mine = data.quarries.filter((q) => q.owned).length;
    way(
      t('Добыча'),
      data.ledger.mining,
      '#ff9a4a',
      [
        t(
          'Купи карьер, сгреби руду грузовиком, свези на склад, вывези самолётом и продай. Копать можно самому — тогда весь доход твой — или нанять водителя за долю.',
        ),
        mine ? t('Твоих карьеров: {0}.', mine) : t('Карьеров у тебя пока нет — они ниже.'),
      ],
      [t('Цены на руду'), 'market'],
    );
    way(
      t('Охота на пиратов'),
      data.ledger.hunting,
      KIND_COLOR.hunt,
      [t('Награда за каждого сбитого и за задания-охоты. Нужен пулемёт.')],
      [t('Оружие'), 'weapons'],
    );
    way(
      t('Рыбалка'),
      data.ledger.fishing,
      '#66d9ff',
      [
        t(
          'Сядь на воду или подойди на лодке, остановись и жми E. Поплавок дёрнулся — снова E. Улов идёт в трюм, продаётся на рынках; за редкую рыбу платят сразу.',
        ),
        t('Поймано {0} кг, видов {1} из {2}. В открытом море берегись акул.', Math.round(data.fishing.caught), data.fishing.kinds, data.fishing.of),
      ],
      [t('Где рыба дорога'), 'market'],
    );
    body.append(ways, el('div', 'gm-side-head gm-gap', t('Карьеры')));
    const grid = el('div', 'gm-grid');
    for (const q of data.quarries) {
      const card = el('div', 'gm-card' + (q.owned ? ' gm-active' : ''));
      card.style.setProperty('--accent', '#ff9a4a');
      const top = el('div', 'gm-card-top');
      top.append(
        el('span', 'gm-kind', `${q.place} · ${q.goodName}`),
        el('span', 'gm-reward', q.owned ? t('твой') : q.taken ? t('куплен агентом') : t('{0} монет', q.price)),
      );
      card.append(top, el('div', 'gm-card-title', q.name));
      // a quarry an outside agent has bought in this world is not for sale any more
      if (q.taken) {
        card.append(
          el(
            'div',
            'gm-text',
            t(
              'Этот карьер купил ИИ-агент «{0}». В земле {1} кг, на складе {2} кг.',
              q.ownerId.replace(/^agent:/, ''),
              Math.round(q.left),
              Math.round(q.store),
            ),
          ),
        );
        grid.append(card);
        continue;
      }
      if (q.owned) {
        card.append(
          bar(t('Пласт {0}/{1}', q.layer, q.layers), q.progress, `${Math.round(q.progress * 100)}%`),
          el('div', 'gm-route', t('В земле {0} кг · на складе {1} кг', Math.round(q.left), Math.round(q.store))),
          el(
            'div',
            'gm-text',
            q.done ? (q.nextLayerPrice === null ? t('Карьер выработан полностью.') : t('Пласт выработан. Глубже руды больше.')) : q.hint,
          ),
        );
        const d = q.driver;
        if (d)
          card.append(
            el(
              'div',
              'gm-text',
              d.hired
                ? sentences(
                    DRIVER_STATUS[d.status] || '',
                    t('Привёз {0} кг за {1} ходок, получил {2} монет.', Math.round(d.brought), d.loads, d.paid),
                  )
                : t(
                    'Водителя нет. Наёмный копает и возит сам, берёт {0}% цены руды: около {1} монет за полный кузов.',
                    Math.round(d.wageShare * 100),
                    d.wagePerLoad,
                  ),
            ),
          );
      } else {
        card.append(
          el('div', 'gm-route', t('Руды в первом пласте: {0} кг', Math.round(q.total))),
          el('div', 'gm-text', t('Если продать всю там, где она дороже всего, выйдет около {0} монет. Глубже — ещё два пласта.', q.worth)),
        );
      }
      const bottom = el('div', 'gm-card-bottom');
      bottom.append(el('span', 'gm-state', q.owned && q.done && q.nextLayerPrice === null ? t('выработан') : ''));
      if (q.owned && q.driver && actions.hireDriver && !(q.done && q.nextLayerPrice === null && !q.driver.hired)) {
        const b = el('button', 'gm-btn gm-btn-second', q.driver.hired ? t('Рассчитать водителя') : t('Нанять водителя'));
        b.addEventListener('click', () =>
          q.driver.hired
            ? say(actions.dismissDriver(q.id), t('Водитель рассчитан. Грузовик ждёт тебя.'))
            : say(actions.hireDriver(q.id), t('Водитель нанят: {0}. Он копает и возит на склад, платишь за каждую ходку.', q.name)),
        );
        bottom.append(b);
      }
      if (!q.owned) {
        const b = el('button', 'gm-btn', q.affordable ? t('Купить') : t('Не хватает монет'));
        b.disabled = !q.affordable;
        b.addEventListener('click', () => say(actions.buyQuarry(q.id), t('Карьер твой: {0}. Лети на остров и садись в грузовик.', q.name)));
        bottom.append(b);
      } else if (q.done && q.nextLayerPrice !== null) {
        const b = el('button', 'gm-btn', t('Следующий пласт · {0}', q.nextLayerPrice));
        b.disabled = data.coins < q.nextLayerPrice;
        b.addEventListener('click', () => say(actions.buyLayer(q.id), t('Новый пласт открыт.')));
        bottom.append(b);
      } else if (!q.done && actions.driveTruck) {
        const b = el('button', 'gm-btn', q.inTruck ? t('Вернуться в самолёт') : t('Сесть в грузовик'));
        b.disabled = !q.canDrive;
        b.title = q.canDrive ? '' : t('Сядь и остановись на аэродроме этого острова');
        b.addEventListener('click', () => {
          const problem = actions.driveTruck(q.id);
          if (problem) say(problem, '');
          else api.close();
        });
        bottom.append(b);
      }
      card.append(bottom);
      grid.append(card);
    }
    body.append(grid);
  };

  // ----- the peoples of the islands: the name the player has made among each of them -----
  const DEED = {
    mission: t('задание'),
    trade: t('товар'),
    find: t('находка'),
    trial: t('кубический мир'),
    pirate: t('сбитый пират'),
    fire: t('пожар'),
    cargoLost: t('потерянный груз'),
    crash: t('авария на полосе'),
  };
  const RANK_COLOR = ['#7f8fa0', '#66d9ff', '#7fe0a0', '#ffd23c'];
  const drawPeoples = (data) => {
    const peoples = data.peoples || [];
    body.append(
      el(
        'div',
        'gm-text gm-lead',
        t(
          'На каждом острове свой народ, и у каждого своя память. Имя зарабатывают делом: довёз груз, привёз нужный товар, сбил пирата, потушил пожар, нашёл что-то рядом. Потерял их груз или разбился на их полосе — имя падает. Чем выше имя, тем лучше цены на рынке острова и награда за задания, которые там начинаются; за каждую новую ступень дарят монеты.',
        ),
      ),
    );
    if (note) body.append(el('div', 'gm-note', note));
    const grid = el('div', 'gm-grid');
    for (const p of peoples) {
      const card = el('div', 'gm-card gm-people gm-people-' + p.rank);
      card.style.setProperty('--accent', RANK_COLOR[p.rankIndex] || RANK_COLOR[0]);
      const top = el('div', 'gm-card-top');
      top.append(el('span', 'gm-kind', p.name), el('span', 'gm-reward', p.rankName));
      card.append(top, el('div', 'gm-card-title', p.people), el('div', 'gm-text', p.text));
      card.append(
        bar(
          p.next ? t('до «{0}»', p.next.rankName) : t('имя'),
          p.progress,
          p.next ? t('{0} из {1}', Math.floor(p.points), p.next.at) : t('{0} из 100', Math.floor(p.points)),
        ),
      );
      card.append(el('div', 'gm-route', t('«{0}»', p.greeting)));
      const liked = p.values.filter((v) => v.weight > 1).map((v) => `${v.name} ×${factor(v.weight)}`);
      const cold = p.values.filter((v) => v.weight < 1).map((v) => v.name);
      if (liked.length) card.append(el('div', 'gm-text', t('Ценят: {0}.', liked.join(', '))));
      if (p.goods.length) card.append(el('div', 'gm-text', t('Особенно ждут: {0}.', p.goods.map((g) => g.name.toLowerCase()).join(', '))));
      if (cold.length) card.append(el('div', 'gm-text gm-people-cold', t('Мало ценят: {0}.', cold.join(', '))));
      const gives = [];
      if (p.market) gives.push(p.edge > 0 ? t('цены на рынке лучше на {0}', percent(p.edge)) : t('цены на рынке обычные'));
      else gives.push(t('рынка здесь нет'));
      gives.push(p.missionBonus > 0 ? t('награда за задания отсюда +{0}', percent(p.missionBonus)) : t('награда за задания обычная'));
      card.append(el('div', 'gm-text gm-people-gives', t('Сейчас: {0}.', gives.join(', '))));
      const bottom = el('div', 'gm-card-bottom');
      bottom.append(
        el('span', 'gm-people-next', p.next ? t('За ступень «{0}» подарят {1} монет.', p.next.rankName, p.next.gift) : t('Выше имени не бывает.')),
        el(
          'span',
          'gm-people-last',
          p.last && DEED[p.last.deed]
            ? t('последнее: {0}, {1}', DEED[p.last.deed], (p.last.points > 0 ? '+' : '−') + decimal(Math.abs(p.last.points)))
            : '',
        ),
      );
      card.append(bottom);
      grid.append(card);
    }
    body.append(grid);
  };

  // ----- the journal of hidden things -----
  const drawFinds = (data) => {
    const finds = data.finds;
    body.append(
      el(
        'div',
        'gm-text gm-lead',
        t(
          'В архипелаге спрятано {0} вещей: места, существа, чьи-то следы. Найдено {1}, это принесло {2} монет. Подлети поближе, сядь рядом или нырни — и находка попадёт сюда.',
          finds.list.length,
          finds.count,
          finds.earned,
        ),
      ),
    );
    const sets = el('div', 'gm-finds-sets');
    for (const s of finds.sets)
      sets.append(el('span', 'gm-finds-set' + (s.done ? ' gm-finds-set-done' : ''), t('{0}: {1} из {2}', s.name, s.found, s.of)));
    body.append(sets);
    // what the world gives back as the finds add up
    for (const rung of finds.ladder || [])
      body.append(
        el(
          'div',
          'gm-text gm-ladder' + (rung.done ? ' gm-ladder-done' : ''),
          rung.done ? `✦ ${rung.name}. ${rung.text}` : t('За {0} находок мир чем-то ответит (осталось {1}).', rung.at, rung.at - finds.count),
        ),
      );
    const grid = el('div', 'gm-grid');
    for (const f of finds.list) {
      const card = el('div', 'gm-card' + (f.found ? ' gm-active' : ' gm-find-hidden'));
      card.style.setProperty('--accent', f.found ? '#ffe680' : '#4a6480');
      const top = el('div', 'gm-card-top');
      top.append(
        el('span', 'gm-kind', (f.found ? t('найдено') : t('не найдено')) + (f.when === 'night' ? ' · ' + t('только ночью') : '')),
        el('span', 'gm-reward', t('{0} монет', (f.found ? '+' : '') + f.reward)),
      );
      card.append(top, el('div', 'gm-card-title', f.name), el('div', 'gm-text', f.text));
      grid.append(card);
    }
    body.append(grid);
  };

  // ----- the cube worlds: games inside the game -----
  const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const WORLD_MEDAL = { gold: t('золото'), silver: t('серебро'), bronze: t('бронза'), '': t('без медали') };
  const drawWorlds = (data) => {
    if (note) body.append(el('div', 'gm-note', note));
    body.append(
      el(
        'div',
        'gm-text gm-lead',
        t(
          'Кубические миры — маленькие игры внутри игры. У некоторых аэродромов стоят ворота из кубов: сядь, остановись и входи. Внутри ты идёшь пешком по полосе препятствий над лавой до ворот в конце. На время, с медалями; в каждом мире спрятаны три кристалла.',
        ),
      ),
    );
    const grid = el('div', 'gm-grid');
    for (const w of data.worlds || []) {
      const card = el('div', 'gm-card' + (w.done ? ' gm-active' : ''));
      card.style.setProperty('--accent', '#c58cff');
      const top = el('div', 'gm-card-top');
      top.append(
        el('span', 'gm-kind', t('{0} · сложность {1}', w.place, '★'.repeat(w.difficulty))),
        el('span', 'gm-reward', w.done ? t('пройден') : t('{0} монет', w.reward)),
      );
      card.append(
        top,
        el('div', 'gm-card-title', w.name),
        el('div', 'gm-text', w.text),
        el(
          'div',
          'gm-route',
          t('Медали: золото до {0} · серебро до {1} · бронза до {2}', clock(w.times.gold), clock(w.times.silver), clock(w.times.bronze)),
        ),
        el(
          'div',
          'gm-route',
          w.done
            ? t('Твоё лучшее время {0} — {1} · кристаллы {2} из 3', clock(w.best), WORLD_MEDAL[w.medal], w.crystals)
            : t('Кристаллы {0} из 3', w.crystals),
        ),
        el('div', 'gm-text', w.hint),
      );
      const bottom = el('div', 'gm-card-bottom');
      bottom.append(el('span', 'gm-state', ''));
      const b = el('button', 'gm-btn', w.done ? t('Пройти ещё раз') : t('Войти'));
      b.disabled = !w.canEnter;
      b.addEventListener('click', () => {
        const problem = actions.enterTrial(w.id);
        if (problem) say(problem, '');
        else api.close();
      });
      bottom.append(b);
      card.append(bottom);
      grid.append(card);
    }
    body.append(grid);
  };

  function render() {
    const data = source();
    coins.textContent = `● ${data.coins}`;
    for (const [id, b] of Object.entries(tabButtons)) b.classList.toggle('gm-tab-on', id === tab);
    const scrolled = body.scrollTop;
    body.replaceChildren();
    body.className = 'gm-body gm-body-' + tab;
    if (tab === 'map') drawMap(data);
    else if (tab === 'missions') drawMissions(data);
    else if (tab === 'market') drawMarket(data);
    else if (tab === 'business') drawBusiness(data);
    else if (tab === 'peoples') drawPeoples(data);
    else if (tab === 'finds') drawFinds(data);
    else if (tab === 'worlds') drawWorlds(data);
    else if (tab === 'hangar') drawHangar(data);
    else drawWeapons(data);
    body.scrollTop = scrolled;
  }

  function show(id) {
    if (id !== tab) body.scrollTop = 0;
    tab = id;
    note = '';
    render();
  }

  const api = {
    isOpen: () => !overlay.classList.contains('gm-hidden'),
    open(id = 'map') {
      const wasOpen = api.isOpen();
      overlay.classList.remove('gm-hidden');
      if (!wasOpen) actions.onOpen?.();
      picked = null;
      show(id);
    },
    close() {
      if (!api.isOpen()) return;
      overlay.classList.add('gm-hidden');
      actions.onClose?.();
    },
    // the key that opened a tab closes the menu when that tab is showing
    toggle(id) {
      if (api.isOpen() && tab === id) api.close();
      else api.open(id);
    },
    refresh() {
      if (api.isOpen()) render();
    },
  };
  close.addEventListener('click', () => api.close());
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) api.close();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && api.isOpen()) api.close();
  });
  window.addEventListener('resize', () => api.refresh());
  // dragging the map (the canvas is redrawn while it moves, so the mouse is followed on the window)
  window.addEventListener('mousemove', (e) => {
    if (!drag || !api.isOpen()) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    view.east = drag.east - dx / drag.scale;
    view.north = drag.north + dy / drag.scale;
    render();
  });
  window.addEventListener('mouseup', () => (drag = null));
  return api;
}
