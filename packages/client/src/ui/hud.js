// Flight instruments drawn on a 2D canvas over the 3D view: speed and altitude tapes, vertical speed,
// heading tape, attitude indicator, engine and configuration panel, warnings.

const KT = 0.514444;
const FT = 0.3048;
const DEG = Math.PI / 180;

import { t } from '../i18n.js';

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.metric = true; // km/h and metres; the key U switches to knots and feet
    this.mapVisible = true;
    this.mapRange = 22000; // metres from the centre of the map to its edge
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear() {
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  // s: state snapshot of the flight core; info: { camera, paused, parkingBrake, brake, trim, flapTarget, mouseYoke, realism }
  draw(s, info) {
    const c = this.ctx;
    const w = this.w;
    const h = this.h;
    c.clearRect(0, 0, w, h);
    const scale = Math.max(0.75, Math.min(1.15, h / 900));
    c.save();
    c.lineJoin = 'round';

    const speed = this.metric ? s.ias * 3.6 : s.ias / KT;
    const altitude = this.metric ? s.position.altitude : s.position.altitude / FT;
    const vs = this.metric ? s.verticalSpeed : s.verticalSpeed / 0.00508;
    const heading = (((s.heading / DEG) % 360) + 360) % 360;

    this._tape(
      c,
      26 * scale,
      h / 2,
      74 * scale,
      300 * scale,
      speed,
      this.metric ? 20 : 10,
      this.metric ? t('КМ/Ч') : t('УЗЛЫ'),
      s.stallWarning,
      true,
    );
    this._tape(c, w - 100 * scale, h / 2, 84 * scale, 300 * scale, altitude, this.metric ? 50 : 100, this.metric ? t('М') : t('ФУТЫ'), false, false);
    this._vsi(c, w - 12 * scale, h / 2, 300 * scale, vs, this.metric ? 10 : 2000, scale);
    this._heading(c, w / 2, 20 * scale, 360 * scale, heading, scale);
    // flow angles mean nothing while standing still: show them as zero below taxi speed
    const moving = s.tas > 8;
    this._attitude(c, w / 2, h - 96 * scale, 70 * scale, s.pitch, s.roll, moving ? s.beta : 0);
    this._panel(c, 20 * scale, h - 150 * scale, s, info, scale);
    if (info.map && this.mapVisible) this._map(c, w - 118 * scale, 150 * scale, 96 * scale, s, info.map, scale, info.mission, info.combat);
    if (info.mission) this._mission(c, 14, 30 * scale, w / 2, 20 * scale, 360 * scale, s, heading, info.mission, scale);

    // a fight: armour, how many pirates are left, the gun
    if (info.combat) {
      const cb = info.combat;
      const bx = 14;
      const by = 118 * scale;
      const bw = 250 * scale;
      this._box(c, bx, by, bw, 44 * scale);
      c.font = `bold ${12 * scale}px system-ui, sans-serif`;
      c.textAlign = 'left';
      c.fillStyle = cb.pirates ? '#ff8a6a' : 'rgba(255,255,255,0.85)';
      c.fillText(cb.downed ? t('ПОДБИТ — САДИСЬ') : cb.pirates ? t('ПИРАТЫ: {0}', cb.pirates) : t('БРОНЯ'), bx + 10 * scale, by + 17 * scale);
      c.textAlign = 'right';
      c.font = `${12 * scale}px system-ui, sans-serif`;
      c.fillStyle = 'rgba(255,255,255,0.8)';
      if (!cb.downed) c.fillText(cb.gun ? cb.gun + ' · Q' : t('оружия нет'), bx + bw - 10 * scale, by + 17 * scale);
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(bx + 10 * scale, by + 27 * scale, bw - 20 * scale, 7 * scale);
      c.fillStyle = cb.armour > 0.5 ? '#6fd08c' : cb.armour > 0.25 ? '#e0b03c' : '#e0563c';
      c.fillRect(bx + 10 * scale, by + 27 * scale, (bw - 20 * scale) * Math.max(0, cb.armour), 7 * scale);
      // what to do this second, in big letters under the box
      const cue = cb.downed ? '' : cb.underFire ? t('ПОД ОГНЁМ — ВИЛЯЙ') : cb.target && cb.gun ? t('ПИРАТ ВПЕРЕДИ — ОГОНЬ, Q') : '';
      if (cue && Math.floor(performance.now() / 280) % 2 === 0) {
        c.font = `bold ${15 * scale}px system-ui, sans-serif`;
        c.textAlign = 'left';
        c.fillStyle = cb.underFire ? '#ff6a4a' : '#ffd34a';
        c.fillText(cue, bx + 2 * scale, by + 64 * scale);
      }
      // a hit: the edge of the screen flashes red
      if (cb.hit > 0) {
        c.strokeStyle = `rgba(255, 60, 40, ${(0.55 * cb.hit).toFixed(3)})`;
        c.lineWidth = 14 * scale;
        c.strokeRect(0, 0, w, h);
      }
    }
    // text read-outs under the tapes (with a soft shadow: they must stay readable over white clouds)
    this._shadow(c, true);
    c.font = `${12 * scale}px system-ui, sans-serif`;
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.textAlign = 'left';
    const gs = this.metric ? t('{0} км/ч', (s.groundSpeed * 3.6).toFixed(0)) : t('{0} уз', (s.groundSpeed / KT).toFixed(0));
    c.fillText(t('путевая {0}', gs), 26 * scale, h / 2 + 172 * scale);
    c.fillText(t('перегрузка {0}', s.loadFactor.toFixed(1)), 26 * scale, h / 2 + 188 * scale);
    c.textAlign = 'right';
    const agl = this.metric ? t('{0} м', s.agl.toFixed(0)) : t('{0} фт', (s.agl / FT).toFixed(0));
    c.fillText(info.depth >= 0 ? t('глубина {0} м', info.depth.toFixed(0)) : t('над землёй {0}', agl), w - 16 * scale, h / 2 + 172 * scale);
    c.fillText(
      this.metric ? t('{0} м/с', vs.toFixed(1)) : t('{0} фт/мин', (Math.round(vs / 10) * 10).toFixed(0)),
      w - 16 * scale,
      h / 2 + 188 * scale,
    );

    this._shadow(c, false);

    // warnings
    let warn = '';
    if (s.stallWarning) warn = t('СВАЛИВАНИЕ');
    else if (s.overspeed) warn = t('ПРЕВЫШЕНА СКОРОСТЬ');
    else if (info.parkingBrake && s.controls.throttle > 0.3 && s.onGround) warn = t('СТОЯНОЧНЫЙ ТОРМОЗ — B');
    if (!warn && info.hint) {
      c.font = `${15 * scale}px system-ui, sans-serif`;
      c.textAlign = 'center';
      const tw = c.measureText(info.hint).width + 24;
      c.fillStyle = 'rgba(14,22,34,0.7)';
      c.fillRect(w / 2 - tw / 2, 78 * scale, tw, 28 * scale);
      c.fillStyle = '#ffd23c';
      c.fillText(info.hint, w / 2, 97 * scale);
    }
    if (warn) {
      c.font = `bold ${22 * scale}px system-ui, sans-serif`;
      c.textAlign = 'center';
      const tw = c.measureText(warn).width + 28;
      c.fillStyle = s.stallWarning ? 'rgba(200,30,30,0.85)' : 'rgba(200,120,20,0.85)';
      c.fillRect(w / 2 - tw / 2, 74 * scale, tw, 34 * scale);
      c.fillStyle = '#fff';
      c.fillText(warn, w / 2, 98 * scale);
    }
    // (quietPause: a picture is being taken of a frozen moment, the banner would cover its middle)
    if (info.paused && !this.quietPause) {
      c.font = `bold ${30 * scale}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(w / 2 - 110, h / 2 - 34, 220, 54);
      c.fillStyle = '#fff';
      c.fillText(t('ПАУЗА'), w / 2, h / 2 + 4);
    }
    // top-left: camera and hints
    c.font = `${12 * scale}px system-ui, sans-serif`;
    c.textAlign = 'left';
    c.fillStyle = 'rgba(255,255,255,0.8)';
    this._shadow(c, true);
    c.fillText(
      info.mouseYoke
        ? t('{0} · мышь-штурвал · H — справка · J — карта и задания', info.camera)
        : t('{0} · H — справка · J — карта и задания', info.camera),
      14,
      18,
    );
    this._shadow(c, false);
    c.restore();
  }

  // Coins, the mission and where to go: a block in the top left corner and a mark on the heading tape.
  _mission(c, x, y, tapeX, tapeY, tapeW, s, heading, m, scale) {
    const color = m.delivery ? '#5dff8f' : '#ffd23c';
    let line = m.line;
    let bearing = 0;
    let near = true;
    if (m.active && m.target) {
      const dn = m.north - s.position.north;
      const de = m.east - s.position.east;
      const dist = Math.hypot(dn, de);
      near = dist < 60;
      bearing = ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360;
      if (m.progress < 0) {
        let far = this.metric ? t('{0} км', (dist / 1000).toFixed(1)) : t('{0} мор. миль', (dist / 1852).toFixed(1));
        if (dist < 1500) far = t('{0} м', Math.round(dist / 10) * 10);
        // a ring or a drop is flown through: only the distance; a circle is stopped in
        line += m.flyBy
          ? ` · ${far}`
          : near
            ? ' · ' + t('остановись в круге')
            : ` · ${far} · ` + t('курс {0}°', String(Math.round(bearing) % 360).padStart(3, '0'));
      }
    }
    c.font = `${12 * scale}px system-ui, sans-serif`;
    const w = Math.max(310 * scale, c.measureText(line).width + 22 * scale);
    const h = (m.progress >= 0 ? 78 : 66) * scale;
    this._box(c, x, y, w, h);
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.font = `bold ${13 * scale}px system-ui, sans-serif`;
    c.fillStyle = '#ffd23c';
    c.fillText(t('● {0} монет', m.coins), x + 10 * scale, y + 18 * scale);
    if (m.card > 0 && !(m.payload > 0)) {
      c.textAlign = 'right';
      c.font = `${12 * scale}px system-ui, sans-serif`;
      c.fillStyle = m.card < 60 ? '#ff8a6a' : 'rgba(255,255,255,0.8)';
      c.fillText(
        t('по карточке {0}:{1}', Math.floor(m.card / 60), String(Math.floor(m.card % 60)).padStart(2, '0')),
        x + w - 10 * scale,
        y + 18 * scale,
      );
      c.textAlign = 'left';
    }
    if (m.payload > 0) {
      c.textAlign = 'right';
      c.font = `${12 * scale}px system-ui, sans-serif`;
      c.fillStyle = 'rgba(255,255,255,0.8)';
      c.fillText(t('груз {0} кг', Math.round(m.payload)), x + w - 10 * scale, y + 18 * scale);
      c.textAlign = 'left';
    }
    c.font = `bold ${13 * scale}px system-ui, sans-serif`;
    c.fillStyle = '#fff';
    c.fillText(m.active ? m.title : t('Свободный полёт'), x + 10 * scale, y + 37 * scale);
    c.font = `${12 * scale}px system-ui, sans-serif`;
    c.fillStyle = m.active ? color : 'rgba(255,255,255,0.7)';
    c.fillText(line, x + 10 * scale, y + 55 * scale);
    if (m.progress >= 0) {
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(x + 10 * scale, y + 63 * scale, w - 20 * scale, 6 * scale);
      c.fillStyle = color;
      c.fillRect(x + 10 * scale, y + 63 * scale, (w - 20 * scale) * Math.min(1, m.progress), 6 * scale);
    }
    if (!m.active || !m.target || near) return;
    // where to turn: a mark under the heading tape, or an arrow at its edge when the place is behind
    let rel = bearing - heading;
    while (rel > 180) rel -= 360;
    while (rel < -180) rel += 360;
    const pxPerDeg = tapeW / 90;
    const ty = tapeY + 30 * scale;
    c.fillStyle = color;
    c.beginPath();
    if (Math.abs(rel) <= 43) {
      const tx = tapeX + rel * pxPerDeg;
      c.moveTo(tx, ty - 9 * scale);
      c.lineTo(tx - 7 * scale, ty + 3 * scale);
      c.lineTo(tx + 7 * scale, ty + 3 * scale);
    } else {
      const side = rel > 0 ? 1 : -1;
      const tx = tapeX + side * (tapeW / 2 + 14 * scale);
      c.moveTo(tx + side * 9 * scale, ty - 15 * scale);
      c.lineTo(tx - side * 4 * scale, ty - 23 * scale);
      c.lineTo(tx - side * 4 * scale, ty - 7 * scale);
    }
    c.fill();
  }

  _shadow(c, on) {
    c.shadowColor = on ? 'rgba(0,0,0,0.85)' : 'transparent';
    c.shadowBlur = on ? 3 : 0;
    c.shadowOffsetY = on ? 1 : 0;
  }

  _box(c, x, y, w, h) {
    c.fillStyle = 'rgba(10,16,24,0.5)';
    c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  _tape(c, x, cy, w, h, value, step, label, alert, ticksRight) {
    this._box(c, x, cy - h / 2, w, h);
    c.save();
    c.beginPath();
    c.rect(x, cy - h / 2, w, h);
    c.clip();
    const pxPerUnit = h / (step * 8);
    c.font = `${Math.round(w * 0.2)}px system-ui, sans-serif`;
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.strokeStyle = 'rgba(255,255,255,0.7)';
    c.textAlign = ticksRight ? 'left' : 'right';
    c.textBaseline = 'middle';
    const first = Math.floor((value - step * 5) / step) * step;
    for (let v = first; v < value + step * 5; v += step / 2) {
      const y = cy - (v - value) * pxPerUnit;
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      const tx = ticksRight ? x + w : x;
      const len = major ? 10 : 5;
      c.beginPath();
      c.moveTo(tx, y);
      c.lineTo(ticksRight ? tx - len : tx + len, y);
      c.stroke();
      if (major && v >= 0) c.fillText(String(Math.round(v)), ticksRight ? x + 6 : x + w - 6, y);
    }
    c.restore();
    // current value box
    const bh = Math.round(w * 0.42);
    c.fillStyle = alert ? 'rgba(200,30,30,0.95)' : 'rgba(0,0,0,0.85)';
    c.fillRect(x - 2, cy - bh / 2, w + 4, bh);
    c.strokeStyle = '#fff';
    c.lineWidth = 1.5;
    c.strokeRect(x - 2, cy - bh / 2, w + 4, bh);
    c.fillStyle = '#fff';
    c.font = `bold ${Math.round(w * 0.3)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(Math.round(value)), x + w / 2, cy + 1);
    c.font = `${Math.round(w * 0.16)}px system-ui, sans-serif`;
    c.fillStyle = 'rgba(255,255,255,0.8)';
    this._shadow(c, true);
    c.fillText(label, x + w / 2, cy - h / 2 - 9);
    this._shadow(c, false);
    c.textBaseline = 'alphabetic';
  }

  _vsi(c, x, cy, h, vs, range, scale) {
    const w = 8 * scale;
    c.fillStyle = 'rgba(10,16,24,0.5)';
    c.fillRect(x - w, cy - h / 2, w, h);
    const f = Math.max(-1, Math.min(1, vs / range));
    c.fillStyle = f >= 0 ? 'rgba(90,220,120,0.95)' : 'rgba(255,170,60,0.95)';
    c.fillRect(x - w, cy, w, (-f * h) / 2);
    c.fillStyle = '#fff';
    c.fillRect(x - w - 3, cy - 1, w + 3, 2);
  }

  _heading(c, cx, y, w, heading, scale) {
    const h = 30 * scale;
    this._box(c, cx - w / 2, y, w, h);
    c.save();
    c.beginPath();
    c.rect(cx - w / 2, y, w, h);
    c.clip();
    const pxPerDeg = w / 90;
    c.font = `${12 * scale}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.strokeStyle = 'rgba(255,255,255,0.7)';
    const names = { 0: t('С'), 90: t('В'), 180: t('Ю'), 270: t('З') };
    for (let d = Math.floor((heading - 50) / 5) * 5; d < heading + 50; d += 5) {
      const x = cx + (d - heading) * pxPerDeg;
      const norm = ((d % 360) + 360) % 360;
      const major = norm % 30 === 0;
      c.beginPath();
      c.moveTo(x, y + h);
      c.lineTo(x, y + h - (major ? 9 : 5));
      c.stroke();
      if (major) c.fillText(names[norm] ?? String(norm / 10).padStart(2, '0'), x, y + 14 * scale);
    }
    c.restore();
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(cx, y + h + 2);
    c.lineTo(cx - 6, y + h + 11);
    c.lineTo(cx + 6, y + h + 11);
    c.fill();
    c.font = `bold ${15 * scale}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.fillText(String(Math.round(heading) % 360).padStart(3, '0') + '°', cx, y + h + 28 * scale);
  }

  _attitude(c, cx, cy, r, pitch, roll, beta) {
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.clip();
    c.translate(cx, cy);
    c.rotate(-roll);
    const pxPerRad = r / (25 * DEG);
    const offset = pitch * pxPerRad;
    c.fillStyle = '#3d86c9';
    c.fillRect(-r * 2, -r * 3 + offset, r * 4, r * 3);
    c.fillStyle = '#8a5a2b';
    c.fillRect(-r * 2, offset, r * 4, r * 3);
    c.strokeStyle = '#fff';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-r * 2, offset);
    c.lineTo(r * 2, offset);
    c.stroke();
    c.font = `${Math.round(r * 0.16)}px system-ui, sans-serif`;
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let d = -30; d <= 30; d += 5) {
      if (d === 0) continue;
      const y = offset - d * DEG * pxPerRad;
      const len = d % 10 === 0 ? r * 0.3 : r * 0.15;
      c.beginPath();
      c.moveTo(-len, y);
      c.lineTo(len, y);
      c.stroke();
      if (d % 10 === 0) c.fillText(String(Math.abs(d)), len + r * 0.14, y);
    }
    c.restore();
    // fixed aircraft symbol and bank scale
    c.save();
    c.translate(cx, cy);
    c.strokeStyle = '#ffd23c';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-r * 0.55, 0);
    c.lineTo(-r * 0.18, 0);
    c.lineTo(-r * 0.18, r * 0.1);
    c.moveTo(r * 0.55, 0);
    c.lineTo(r * 0.18, 0);
    c.lineTo(r * 0.18, r * 0.1);
    c.stroke();
    c.fillStyle = '#ffd23c';
    c.fillRect(-2, -2, 4, 4);
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
    for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const a = (d - 90) * DEG;
      const inner = d % 30 === 0 ? r - 9 : r - 5;
      c.beginPath();
      c.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      c.stroke();
    }
    // bank pointer
    c.rotate(-roll);
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(0, -r + 10);
    c.lineTo(-6, -r + 20);
    c.lineTo(6, -r + 20);
    c.fill();
    c.restore();
    // slip ball under the instrument
    const bw = r * 1.1;
    c.fillStyle = 'rgba(10,16,24,0.6)';
    c.fillRect(cx - bw / 2, cy + r + 6, bw, 12);
    c.strokeStyle = 'rgba(255,255,255,0.6)';
    c.strokeRect(cx - 9, cy + r + 6, 18, 12);
    const ball = Math.max(-1, Math.min(1, beta / (10 * DEG)));
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(cx + (ball * bw) / 2.3, cy + r + 12, 5, 0, Math.PI * 2);
    c.fill();
  }

  // North-up map centred on the aircraft: islands (dashed ring for the ones in the air), runways,
  // and the aircraft itself.
  _map(c, cx, cy, r, s, map, scale, mission, combat) {
    const range = this.mapRange;
    const k = r / range;
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = 'rgba(12,40,66,0.72)';
    c.fill();
    c.clip();
    const pn = s.position.north;
    const pe = s.position.east;
    c.font = `${10 * scale}px system-ui, sans-serif`;
    c.textAlign = 'center';
    const labels = [];
    for (const island of map.islands) {
      const x = cx + (island.east - pe) * k;
      const y = cy - (island.north - pn) * k;
      const half = (island.size / 2) * k;
      if (x + half < cx - r || x - half > cx + r || y + half < cy - r || y - half > cy + r) continue;
      if (island.thumbnail) c.drawImage(island.thumbnail, x - half, y - half, half * 2, half * 2);
      if (island.floating) {
        c.setLineDash([3, 3]);
        c.strokeStyle = 'rgba(255,255,255,0.8)';
        c.beginPath();
        c.arc(x, y, half * 0.78, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
      }
      labels.push({ island, x, y, half });
    }
    // Names go on top of all the islands. A name that would cover another one moves under its island,
    // and is left out if there is no room there either (nearest islands are placed first).
    labels.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    const placed = [];
    const lineHeight = 11 * scale;
    c.fillStyle = 'rgba(255,255,255,0.92)';
    for (const { island, x, y, half } of labels) {
      const label = island.floating
        ? `${island.name} · ${this.metric ? t('{0} м', Math.round(island.altitude)) : t('{0} фт', Math.round(island.altitude / FT / 100) * 100)}`
        : island.name;
      const width = c.measureText(label).width;
      for (const ly of [y - half - 3, y + half + lineHeight]) {
        const free = placed.every((p) => Math.abs(p.x - x) > (p.width + width) / 2 + 2 || Math.abs(p.y - ly) > lineHeight);
        if (!free) continue;
        c.fillText(label, x, ly);
        placed.push({ x, y: ly, width });
        break;
      }
    }
    if (map.towns) {
      c.fillStyle = 'rgba(255,255,255,0.9)';
      for (const town of map.towns) {
        const x = cx + (town.east - pe) * k;
        const y = cy - (town.north - pn) * k;
        if (Math.hypot(x - cx, y - cy) > r) continue;
        c.fillRect(x - 2, y - 2, 4, 4);
        if (range < 10000) c.fillText(town.name, x, y - 5);
      }
    }
    c.strokeStyle = '#ffd23c';
    c.lineWidth = 2;
    for (const a of map.airfields) {
      const course = (a.runway.headingDeg * Math.PI) / 180;
      const x = cx + (a.runway.east - pe) * k;
      const y = cy - (a.runway.north - pn) * k;
      const len = Math.max(3, (a.runway.length / 2) * k);
      c.beginPath();
      c.moveTo(x - Math.sin(course) * len, y + Math.cos(course) * len);
      c.lineTo(x + Math.sin(course) * len, y - Math.cos(course) * len);
      c.stroke();
    }
    // the place the mission sends the player to; on the rim of the map if it is further away
    if (mission && mission.active) {
      let dx = (mission.east - pe) * k;
      let dy = -(mission.north - pn) * k;
      const d = Math.hypot(dx, dy);
      const far = d > r - 7;
      if (far) {
        dx *= (r - 7) / d;
        dy *= (r - 7) / d;
      }
      const pulse = 0.5 + 0.5 * Math.sin(s.time * 4);
      c.strokeStyle = mission.delivery ? '#5dff8f' : '#ffd23c';
      c.fillStyle = c.strokeStyle;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(cx + dx, cy + dy, far ? 3.5 : 4 + 3 * pulse, 0, Math.PI * 2);
      if (far) c.fill();
      else c.stroke();
    }
    // pirates: red marks
    if (combat && combat.list) {
      c.fillStyle = '#ff4a3a';
      for (const p of combat.list) {
        if (p.down >= 0) continue;
        const x = cx + (p.east - pe) * k;
        const y = cy - (p.north - pn) * k;
        if (Math.hypot(x - cx, y - cy) > r) continue;
        c.beginPath();
        c.arc(x, y, 3, 0, Math.PI * 2);
        c.fill();
      }
    }
    // the aircraft
    c.translate(cx, cy);
    c.rotate(s.heading);
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(0, -8);
    c.lineTo(5.5, 6);
    c.lineTo(0, 3);
    c.lineTo(-5.5, 6);
    c.closePath();
    c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.8)';
    c.font = `${10 * scale}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.fillText(t('С'), cx, cy - r + 11 * scale);
    c.fillText(t('карта {0} км · N', Math.round(range / 1000)), cx, cy + r + 12 * scale);
  }

  _panel(c, x, y, s, info, scale) {
    const w = 230 * scale;
    const h = 132 * scale;
    this._box(c, x, y, w, h);
    c.font = `${12 * scale}px system-ui, sans-serif`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    const row = (i) => y + (16 + i * 21) * scale;
    const bar = (i, label, fraction, text, color = '#6fd08c') => {
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.fillText(label, x + 10 * scale, row(i));
      const bx = x + 78 * scale;
      const bw = 96 * scale;
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(bx, row(i) - 5 * scale, bw, 10 * scale);
      c.fillStyle = color;
      c.fillRect(bx, row(i) - 5 * scale, bw * Math.max(0, Math.min(1, fraction)), 10 * scale);
      c.fillStyle = '#fff';
      c.fillText(text, bx + bw + 8 * scale, row(i));
    };
    bar(0, info.lever || t('ГАЗ'), s.controls.throttle, `${Math.round(s.controls.throttle * 100)}%`);
    const rpmMax = info.rpmMax || 2700;
    bar(1, t('ОБОРОТЫ'), s.rpm / rpmMax, `${Math.round(s.rpm / 10) * 10}`, s.rpm > rpmMax * 1.03 ? '#e0563c' : '#6fb6d0');
    bar(2, t('ЗАКРЫЛКИ'), s.controls.flapsDeg / 30, `${Math.round(s.controls.flapsDeg)}°`, '#d0b46f');
    // angle of attack with the stall zone
    const alpha = s.tas > 8 ? s.alpha : 0;
    const aoa = Math.max(0, Math.min(1, (alpha / DEG + 2) / 20));
    bar(3, t('УГОЛ АТАКИ'), aoa, `${(alpha / DEG).toFixed(0)}°`, s.stallWarning ? '#e0563c' : aoa > 0.6 ? '#e0b03c' : '#6fd08c');
    // trim: centred marker
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fillText(t('ТРИММЕР'), x + 10 * scale, row(4));
    const tx = x + 78 * scale;
    const tw = 96 * scale;
    c.fillStyle = 'rgba(255,255,255,0.18)';
    c.fillRect(tx, row(4) - 2, tw, 4);
    c.fillStyle = '#fff';
    c.fillRect(tx + tw / 2 + (info.trim * tw) / 2 - 2, row(4) - 7 * scale, 4, 14 * scale);
    c.fillRect(tx + tw / 2 - 0.5, row(4) - 4, 1, 8);
    // brake lamps
    const lamp = (lx, on, text, color) => {
      c.fillStyle = on ? color : 'rgba(255,255,255,0.15)';
      c.fillRect(lx, row(5) - 8 * scale, 62 * scale, 16 * scale);
      c.fillStyle = on ? '#111' : 'rgba(255,255,255,0.6)';
      c.textAlign = 'center';
      c.fillText(text, lx + 31 * scale, row(5));
      c.textAlign = 'left';
    };
    lamp(x + 10 * scale, info.brake > 0, t('ТОРМОЗ'), '#f0c040');
    lamp(x + 80 * scale, info.parkingBrake > 0, t('СТОЯН.'), '#f06040');
    lamp(x + 150 * scale, s.onGround, s.onWater ? t('ВОДА') : t('ЗЕМЛЯ'), s.onWater ? '#7fc4f0' : '#8fd08f');
    c.textBaseline = 'alphabetic';
  }
}
