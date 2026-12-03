// The minimap (Forgeplate kit, wave 22: src/ui/kit/): a square iron plate top-right with a dark
// screen sunk in it, drawn at the art grid (72×72 art px, one canvas px each, nearest-neighbour).
// Forward is always up. It etches the explored tunnels in brass (water in sea blue, lava in flame,
// flickering), a sweep arm brightens what it passes, and hand-drawn marks (./kit/art.js MARK) show
// home, ore, creatures, the quest, lift stations and glow stakes; marks well above or below you show
// as ▲ / ▼, and home / the town / the quest pin to the screen's edge when out of range. North's brass
// tab runs round the plate's rim on a spring. Click / tap it (or press M) for the layers below.
import { el } from '../core/util.js';
import { MARK, NORTH } from './kit/art.js';
import { themeColor } from './kit/pal.js';
import { PAL } from './palette.js';

export const CELL = { unknown: 0, open: 1, water: 2, lava: 3, rock: 4 };
const TAU = Math.PI * 2;
export const LEVEL_GAP = 3; // meters above/below before a marker shows ▲ / ▼
const N = 72, R = N / 2; // the screen, art px

/**
 * Sampler over the provider's explored grid: (worldX, worldZ) → cell value.
 * Cells are row-major (index = iz * size + ix). The grid's corner is explored.ox / explored.oz if
 * given, otherwise the grid is centered on the player snapped to whole cells.
 */
export function gridSampler(data) {
  const ex = data && data.explored;
  if (!ex || !ex.data || !ex.size) return () => 0;
  const { size } = ex;
  const cell = ex.cell || 1;
  const ox = ex.ox ?? (Math.floor(data.x / cell) - Math.floor(size / 2)) * cell;
  const oz = ex.oz ?? (Math.floor(data.z / cell) - Math.floor(size / 2)) * cell;
  const d = ex.data;
  return (wx, wz) => {
    const ix = Math.floor((wx - ox) / cell), iz = Math.floor((wz - oz) / cell);
    if (ix < 0 || iz < 0 || ix >= size || iz >= size) return 0;
    return d[iz * size + ix] || 0;
  };
}

/** #rrggbb → canvas ABGR (little-endian Uint32). */
const abgr = (h) => { const n = parseInt(h.slice(1), 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0; };
// the screen's colours (master palette)
const C = {
  glass: abgr(PAL.plum), grid: abgr(PAL.plumMid), shade: abgr(PAL.ink),
  fill: [0, abgr(PAL.umber), abgr(PAL.deepSea), abgr(PAL.wine), 0],
  lit: [0, abgr(PAL.brass), abgr(PAL.sea), abgr(PAL.red), 0],
  edge: [0, abgr(PAL.gold), abgr(PAL.ice), abgr(PAL.flame), 0],
  lavaHot: abgr(PAL.flameLt), arm: abgr(PAL.goldLt), ring: abgr(PAL.plumLt), danger: abgr(PAL.red), dangerLt: abgr(PAL.flame),
};
/** A pixel map as a list of [dx, dy, colour] (centred). */
const stampOf = (m) => {
  const out = [], w = m[0].length, h = m.length, ox = Math.floor(w / 2), oy = Math.floor(h / 2);
  m.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const c = themeColor(ch);
    if (c) out.push([x - ox, y - oy, (0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0]);
  }));
  return out;
};
const STAMP = Object.fromEntries(Object.entries(MARK).map(([k, m]) => [k, stampOf(m)]));
STAMP.town = STAMP.home;

export class Radar {
  constructor(ui) {
    this.ui = ui;
    this.provider = null;
    this.opts = {};
    this.data = null;
    this.pollT = 0;
    this.sweep = 0;
    this.heading = 0;
    this.time = 0;
    this.errLogged = false;
    this.cv = el('canvas', { class: 'pix radar-screen', width: N, height: N });
    this.ctx = this.cv.getContext('2d');
    this.img = this.ctx.createImageData(N, N);
    this.u = new Uint32Array(this.img.data.buffer);
    this.tag = el('div', { class: 'k-chip radar-tag', hidden: true });
    // north's tab: rides the plate's rim, swung toward north on a damped spring (it overshoots and
    // wobbles when you turn fast, trembles a little while you walk, and jumps when tapped)
    this.north = el('img', { class: 'pix radar-north', src: (() => { const c = document.createElement('canvas'); c.width = NORTH[0].length; c.height = NORTH.length; const g = c.getContext('2d'); const im = g.createImageData(c.width, c.height); const u = new Uint32Array(im.data.buffer); for (const [x, y, col] of stampOf(NORTH)) u[(y + (NORTH.length >> 1)) * c.width + x + (NORTH[0].length >> 1)] = col; g.putImageData(im, 0, 0); return c.toDataURL(); })(), alt: '' });
    this.el = el('button', {
      class: 'radar', hidden: true, title: 'Map · M or tap: the layers below', 'aria-label': 'Map: open the layers below',
      onclick: () => ui.openSurvey(),
    }, [this.cv, this.north]);
    this.nAng = 0;
    this.nVel = 0;
    this.el.addEventListener('pointerdown', () => { this.nVel += (Math.random() < 0.5 ? -1 : 1) * 7; });
    const col = ui.tr || ui.status?.tr;
    if (col) { col.prepend(this.el); this.el.after(this.tag); } else ui.hud.append(this.el, this.tag);
  }

  /** provider() → { x, y, z, heading, range, explored, markers }. opts.heading: () => yaw, read every frame. */
  set(provider, opts = {}) {
    this.provider = typeof provider === 'function' ? provider : null;
    this.opts = opts || {};
    this.data = null;
    this.pollT = 1;
    this.el.hidden = !this.provider;
    if (!this.provider) this.tag.hidden = true;
  }

  poll(args) {
    if (!this.provider) return null;
    try {
      return this.provider(args);
    } catch (e) {
      if (!this.errLogged) { this.errLogged = true; console.warn('radar provider failed', e); }
      return null;
    }
  }

  update(dt) {
    if (!this.provider || this.ui.hudMode !== 'deep' || this.ui.isPanelOpen()) return;
    this.time += dt;
    this.pollT += dt;
    if (this.pollT >= 0.1 || !this.data) {
      this.pollT = 0;
      const d = this.poll();
      // the tracked objective (quests part: src/ui/QuestMarks.js)
      const q = d && this.ui.questMarks?.radarMark?.();
      if (q) d.markers = [...(d.markers || []), q];
      if (d) { this.data = d; this.updateTag(); }
    }
    if (!this.data) return;
    let h = this.data.heading || 0;
    if (typeof this.opts.heading === 'function') {
      try { h = this.opts.heading(); } catch (e) { /* keep provider heading */ }
      this.heading = h;
    } else {
      // the provider runs at 10 Hz: glide toward its heading so turning stays smooth
      let d = (h - this.heading) % TAU;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      this.heading += d * Math.min(1, dt * 14);
    }
    this.sweep = (this.sweep + dt * 2.2) % TAU;
    this.swingNorth(dt);
    this.draw();
  }

  /** North sits at the heading's angle (clockwise from up); its tab chases it round the square rim. */
  swingNorth(dt) {
    const d = this.data;
    let diff = (this.heading - this.nAng) % TAU;
    if (diff > Math.PI) diff -= TAU;
    if (diff < -Math.PI) diff += TAU;
    const step = Math.min(0.05, dt);
    this.nVel += diff * 90 * step;
    this.nVel *= Math.exp(-5.5 * step);
    if (d && this._lx !== undefined && Math.hypot(d.x - this._lx, d.z - this._lz) > 0.02) this.nVel += (Math.random() - 0.5) * 0.9;
    if (d) { this._lx = d.x; this._lz = d.z; }
    this.nAng += this.nVel * step;
    // the point on the rim's middle line (40 art px from the centre, square) in whole art px
    const sx = Math.sin(this.nAng), sy = -Math.cos(this.nAng), t = 40 / Math.max(Math.abs(sx), Math.abs(sy));
    const x = Math.round(R + sx * t - 4), y = Math.round(R + sy * t - 4);
    const k = x * 1000 + y;
    if (k !== this._nk) { this._nk = k; this.north.style.translate = `calc(var(--ap) * ${x}) calc(var(--ap) * ${y})`; }
  }

  /** "Town 230 m" under the map while the town is beyond the rim. */
  updateTag() {
    const d = this.data;
    const town = (d.markers || []).find((m) => m.kind === 'town');
    if (!town) { this.tag.hidden = true; return; }
    const dist = Math.hypot(town.x - d.x, town.z - d.z);
    const far = dist > (d.range || 24) * 0.92;
    this.tag.hidden = !far;
    const dy = Math.round((town.y ?? d.y) - d.y);
    if (!far) return;
    const sig = `${town.label}|${Math.round(dist)}|${dy}`;
    if (sig === this._tagSig) return;
    this._tagSig = sig;
    this.tag.textContent = `${town.label || 'Town'} ${Math.round(dist)} m` + (Math.abs(dy) > LEVEL_GAP ? ` ${dy < 0 ? '▼' : '▲'}${Math.abs(dy)}` : '');
  }

  /** The screen, one canvas px per art px: glass, tunnels, ring, sweep, marks, you. */
  draw() {
    const d = this.data, u = this.u;
    const range = d.range || 24, mpp = range / R;
    const h = this.heading, ch = Math.cos(h), sh = Math.sin(h);
    const sample = gridSampler(d);
    const lavaHot = Math.sin(this.time * 5) > 0.3;
    const a0 = this.sweep - Math.PI / 2;
    const world = (x, y) => [d.x + (x * ch + y * sh) * mpp, d.z + (-x * sh + y * ch) * mpp];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i + 0.5 - R, y = j + 0.5 - R;
      const [wx, wz] = world(x, y);
      const val = sample(wx, wz);
      let c;
      if (val === 1 || val === 2 || val === 3) {
        let e = false;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [ax, az] = world(x + ox, y + oy);
          const nv = sample(ax, az);
          if (nv !== val && (nv === 0 || nv === 4)) { e = true; break; }
        }
        // the sweep's wake lights the floor a tone up for a moment
        let wake = (Math.atan2(y, x) - a0) % TAU; if (wake > 0) wake -= TAU;
        c = e ? (val === 3 && lavaHot ? C.lavaHot : C.edge[val]) : wake > -0.9 ? C.lit[val] : C.fill[val];
      } else c = (i % 6 === 2 && j % 6 === 2) ? C.grid : C.glass;
      u[j * N + i] = c;
    }
    // the half-range ring, dotted
    for (let k = 0; k < 64; k += 2) { const a = (k / 64) * TAU; this.put(Math.floor(R + Math.cos(a) * R * 0.5), Math.floor(R + Math.sin(a) * R * 0.5), C.ring); }
    // the sweep arm: whole pixels from the middle out
    for (let r = 3; r < R * 1.4; r++) this.put(Math.floor(R + Math.cos(a0) * r), Math.floor(R + Math.sin(a0) * r), C.arm);
    // marks
    const marks = d.markers || [];
    const toScreen = (m) => { const dx = m.x - d.x, dz = m.z - d.z; return [(dx * ch - dz * sh) / mpp, (dx * sh + dz * ch) / mpp]; };
    const blink = Math.sin(this.time * 6) > 0;
    for (const m of marks) {
      if (m.kind !== 'danger') continue;
      const [x, y] = toScreen(m), rr = (m.r || 4) / mpp;
      if (Math.max(Math.abs(x), Math.abs(y)) - rr > R) continue;
      const n = Math.max(12, Math.round(rr * 4) & ~1);
      for (let k = blink ? 0 : 1; k < n; k += 2) { const a = (k / n) * TAU; this.put(Math.floor(R + x + Math.cos(a) * rr), Math.floor(R + y + Math.sin(a) * rr), k % 4 < 2 ? C.danger : C.dangerLt); }
    }
    for (const m of marks) {
      if (m.kind === 'danger') continue;
      let [x, y] = toScreen(m);
      const far = Math.max(Math.abs(x), Math.abs(y)) > R - 4;
      if (far) {
        if (!(m.kind === 'town' || m.kind === 'home' || m.kind === 'quest')) continue;
        if (m.kind === 'quest' && !blink) continue;
        const k = (R - 4) / Math.max(Math.abs(x), Math.abs(y)); x *= k; y *= k; // pinned to the edge
      }
      if (m.kind === 'enemy' && Math.sin(this.time * 14) < -0.2) continue;
      if (m.kind === 'quest' && Math.sin(this.time * 5) < -0.5) continue;
      const dy = (m.y ?? d.y) - d.y;
      const kind = !far && Math.abs(dy) > LEVEL_GAP && m.kind !== 'home' && m.kind !== 'town' && m.kind !== 'quest' ? (dy > 0 ? 'up' : 'down') : m.kind;
      this.stamp(STAMP[kind] || STAMP.ore, Math.floor(R + x), Math.floor(R + y));
    }
    this.stamp(STAMP.you, R, R);
    // the glass sits under the plate's lip: a shadow along the top and left
    for (let i = 0; i < N; i++) { u[i] = C.shade; u[i * N] = C.shade; }
    this.ctx.putImageData(this.img, 0, 0);
  }

  put(x, y, c) { if (x >= 0 && y >= 0 && x < N && y < N) this.u[y * N + x] = c; }
  stamp(st, x, y) { for (const [dx, dy, c] of st) this.put(x + dx, y + dy, c); }
}
