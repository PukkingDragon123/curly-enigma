// The radar: a brass hand-held scope with a green phosphor screen, top-left in first person.
// Forward is always up. It draws the explored map around you, sweeps, and lights up markers:
// home, the town (an arrow on the rim when it is out of range), ore, danger zones, creatures,
// lift stations and glow stakes. Markers well above or below you show as ▲ / ▼.
// Click / tap it (or press M) for the layers below (the underground's layer scene).
import { el } from '../core/util.js';
import { Px } from './uiArt.js';
import { nearest } from './palette.js';
const SNAP = new Map();
/** A marker's own colour, snapped to the master palette (cached). */
const snapC = (c) => { if (!SNAP.has(c)) SNAP.set(c, parseInt(nearest('#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6)).hex.slice(1), 16)); return SNAP.get(c); };
import { RADAR, plotGlyph } from './deepArt.js';
import { HS } from './hudSprites.js'; // (wave 20: the bezel, glass, fleur and arrows are hand-drawn maps)
import { hex as P } from './hudPix.js';

export const CELL = { unknown: 0, open: 1, water: 2, lava: 3, rock: 4 };
const TAU = Math.PI * 2;

// (wave 20: every screen colour is a master-palette colour, src/ui/palette.js, through the HUD legend)
export const MARK_COLOR = {
  home: P('H'), town: P('G'), station: P('g'), stake: P('F'), enemy: P('h'), danger: P('r'), ore: P('G'), quest: P('Y'),
};
const SCR = { unknown: P('K'), open: P('v'), water: P('z'), lava: P('w'), rock: P('M'), openEdge: P('f'), waterEdge: P('a'), lavaEdge: P('H'), lavaHot: P('h'), ring: P('V'), sweep: P('F'), sweepTail: P('V'), ink: P('K'), you: P('C') };
export const LEVEL_GAP = 3; // meters above/below before a marker shows ▲ / ▼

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

const angDiff = (a, b) => { let d = (a - b) % TAU; if (d < 0) d += TAU; return d; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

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
    this.screen = new Px(RADAR.screen, RADAR.screen);
    this.screen.c.className = 'pix radar-screen';
    this.tag = el('span', { class: 'radar-tag', hidden: true });
    this.el = el('button', {
      class: 'radar', hidden: true, title: 'Radar · M or tap: the layers below', 'aria-label': 'Radar: open the layers below',
      onclick: () => ui.openSurvey(),
    }, [this.screen.c, el('img', { class: 'pix radar-glass', src: HS.radarGlass(), alt: '' }), el('img', { class: 'pix radar-ring', src: HS.radarRing(), alt: '' }), this.tag]);
    // the north fleur: rides the dial band, swung toward north on a damped spring (it overshoots
    // and wobbles when you turn fast, trembles a little while you walk, and jumps when tapped)
    this.north = el('img', { class: 'pix radar-north', src: HS.fleur(), alt: '' }); // (also the depth plaque's crest: --d-fleur, hudSprites)
    this.el.append(this.north);
    this.nAng = 0;
    this.nVel = 0;
    this.el.addEventListener('pointerdown', () => { this.nVel += (Math.random() < 0.5 ? -1 : 1) * 7; });
    ui.hud.append(this.el);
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

  /** North sits at the heading's angle (clockwise from the lubber mark); the fleur chases it on a spring. */
  swingNorth(dt) {
    const d = this.data;
    let diff = (this.heading - this.nAng) % TAU;
    if (diff > Math.PI) diff -= TAU;
    if (diff < -Math.PI) diff += TAU;
    const step = Math.min(0.05, dt);
    this.nVel += diff * 90 * step;
    this.nVel *= Math.exp(-5.5 * step);
    // a tremble while walking (the scope bobs in your paw)
    if (d && this._lx !== undefined && Math.hypot(d.x - this._lx, d.z - this._lz) > 0.02) this.nVel += (Math.random() - 0.5) * 0.9;
    if (d) { this._lx = d.x; this._lz = d.z; }
    this.nAng += this.nVel * step;
    const deg = ((this.nAng * 180) / Math.PI).toFixed(2);
    if (deg !== this._nDeg) { this._nDeg = deg; this.north.style.transform = `rotate(${deg}deg) translateY(calc(var(--px) * -22))`; }
  }

  /** "Town 230 m" under the radar while the town is beyond the rim. */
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
    this.tag.innerHTML = '';
    this.tag.append(`${town.label || 'Town'} ${Math.round(dist)} m`);
    if (Math.abs(dy) > LEVEL_GAP) this.tag.append(el('img', { class: 'pix', src: HS.tri(dy < 0 ? 'down' : 'up'), alt: dy < 0 ? 'down' : 'up' }), `${Math.abs(dy)}`);
  }

  /**
   * The phosphor screen, hi-res (wave 22): the explored tunnels sampled at 3 per screen pixel and
   * scaled up smooth, then the rings, the sweep, the markers and you drawn as shapes at the
   * screen's own resolution, under a faint scanline.
   */
  draw() {
    const d = this.data, N = RADAR.screen, R = RADAR.r;
    const range = d.range || 24;
    const h = this.heading, ch = Math.cos(h), sh = Math.sin(h);
    const sample = gridSampler(d);
    const cssPx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 4;
    const Q = Math.max(2, Math.round(cssPx * Math.max(1, Math.min(3, window.devicePixelRatio || 1))));
    const cv = this.screen.c, S = N * Q;
    if (cv.width !== S) { cv.width = cv.height = S; cv.style.imageRendering = 'auto'; }
    const g = cv.getContext('2d');
    // the terrain
    const T = N * 3, tr = T / 2, mpp = range / tr;
    if (!this.terr || this.terr.width !== T) {
      this.terr = document.createElement('canvas'); this.terr.width = this.terr.height = T;
      this.tctx = this.terr.getContext('2d'); this.timg = this.tctx.createImageData(T, T); this.tu = new Uint32Array(this.timg.data.buffer);
    }
    const lavaHot = Math.sin(this.time * 5) > 0.3;
    const abgr = (c, a = 255) => ((a << 24) | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
    const FILL = [0, abgr(0x24502e), abgr(0x1e4a6a), abgr(lavaHot ? 0xa8341c : 0x7a2416), 0];
    const EDGE = [0, abgr(0x9af07a), abgr(0x8ad8f0), abgr(0xffa060), 0];
    const tu = this.tu;
    tu.fill(0);
    const world = (u, v) => [d.x + (u * ch + v * sh) * mpp, d.z + (-u * sh + v * ch) * mpp];
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const u = i + 0.5 - tr, v = j + 0.5 - tr;
      if (u * u + v * v > tr * tr) continue;
      const [wx, wz] = world(u, v);
      const val = sample(wx, wz);
      if (val !== 1 && val !== 2 && val !== 3) continue;
      let e = false;
      for (const [ou, ov] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) {
        const [ax, az] = world(u + ou, v + ov);
        const nv = sample(ax, az);
        if (nv !== val && (nv === 0 || nv === 4)) { e = true; break; }
      }
      tu[j * T + i] = e ? EDGE[val] : FILL[val];
    }
    this.tctx.putImageData(this.timg, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, S, S);
    g.setTransform(Q, 0, 0, Q, 0, 0); // screen px from here (0..N)
    const disc = new Path2D(); disc.arc(R, R, R, 0, TAU);
    g.save(); g.clip(disc);
    let rg = g.createRadialGradient(R - 4, R - 5, 2, R, R, R);
    rg.addColorStop(0, '#16301e'); rg.addColorStop(1, '#08140c');
    g.fillStyle = rg; g.fillRect(0, 0, N, N);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(this.terr, 0, 0, N, N);
    // the range ring and the cross, dashed
    g.strokeStyle = 'rgba(140,220,120,.35)'; g.lineWidth = 0.35; g.setLineDash([1.2, 1]);
    g.beginPath(); g.arc(R, R, R / 2, 0, TAU); g.stroke();
    g.beginPath(); g.moveTo(R, 1); g.lineTo(R, N - 1); g.moveTo(1, R); g.lineTo(N - 1, R); g.stroke();
    g.setLineDash([]);
    // the sweep: a lime arm and a fading wake behind it
    const a0 = this.sweep - Math.PI / 2;
    if (g.createConicGradient) {
      const cg = g.createConicGradient(a0 - 1.2, R, R);
      cg.addColorStop(0, 'rgba(150,240,110,0)'); cg.addColorStop(1.2 / TAU, 'rgba(150,240,110,.32)'); cg.addColorStop(1.2 / TAU + 0.001, 'rgba(150,240,110,0)'); cg.addColorStop(1, 'rgba(150,240,110,0)');
      g.fillStyle = cg; g.fillRect(0, 0, N, N);
    }
    g.strokeStyle = 'rgba(200,255,160,.85)'; g.lineWidth = 0.45;
    g.beginPath(); g.moveTo(R, R); g.lineTo(R + Math.cos(a0) * R, R + Math.sin(a0) * R); g.stroke();
    // markers
    const marks = d.markers || [];
    const mppS = range / R;
    const toScreen = (m) => { const dx = m.x - d.x, dz = m.z - d.z; return [(dx * ch - dz * sh) / mppS, (dx * sh + dz * ch) / mppS]; };
    const css = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6);
    for (const m of marks) {
      if (m.kind !== 'danger') continue;
      const [u, v] = toScreen(m), rr = (m.r || 4) / mppS;
      if (Math.hypot(u, v) - rr > R) continue;
      const pulse = 0.55 + Math.sin(this.time * 6) * 0.35, col = css(m.color != null ? m.color : MARK_COLOR.danger);
      g.globalAlpha = 0.18 * pulse; g.fillStyle = col; g.beginPath(); g.arc(R + u, R + v, rr, 0, TAU); g.fill();
      g.globalAlpha = 0.5 + 0.5 * pulse; g.strokeStyle = col; g.lineWidth = 0.5; g.setLineDash([1, 0.7]); g.stroke(); g.setLineDash([]);
      g.globalAlpha = 1;
    }
    for (const m of marks) {
      if (m.kind === 'danger') continue;
      const [u, v] = toScreen(m), dist = Math.hypot(u, v), col = css(m.color != null ? m.color : MARK_COLOR[m.kind] ?? SCR.you);
      if (dist > R - 2.5) {
        if (m.kind === 'town' || m.kind === 'home' || (m.kind === 'quest' && Math.sin(this.time * 5) > -0.4)) this.rimArrow(u / dist, v / dist, col, g);
        continue;
      }
      const cx = R + u, cy = R + v, dy = (m.y ?? d.y) - d.y;
      if (m.kind === 'enemy' && Math.sin(this.time * 14) < -0.2) continue;
      if (m.kind === 'quest' && Math.sin(this.time * 5) < -0.5) continue;
      if (Math.abs(dy) > LEVEL_GAP && m.kind !== 'home' && m.kind !== 'town' && m.kind !== 'quest') { glyph(g, dy > 0 ? 'up' : 'down', cx, cy, col); continue; }
      glyph(g, m.kind, cx, cy, col);
      if (Math.abs(dy) > LEVEL_GAP) glyph(g, dy > 0 ? 'up' : 'down', cx + 3, cy - 2, col, 0.7);
    }
    glyph(g, 'you', R, R + 0.3, '#fff0d2');
    // scanlines and a faint curved-glass vignette
    g.fillStyle = 'rgba(0,0,0,.12)';
    for (let y = 0; y < N; y += 0.75) g.fillRect(0, y, N, 0.25);
    rg = g.createRadialGradient(R, R, R * 0.6, R, R, R);
    rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = rg; g.fillRect(0, 0, N, N);
    g.restore();
  }

  /** A little arrow on the rim pointing toward something out of range. */
  rimArrow(ux, uy, color, g) {
    const R = RADAR.r, x = R + ux * (R - 2.6), y = R + uy * (R - 2.6), a = Math.atan2(uy, ux);
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.moveTo(2, 0); g.lineTo(-1.4, -1.6); g.lineTo(-0.6, 0); g.lineTo(-1.4, 1.6); g.closePath();
    g.lineWidth = 0.7; g.strokeStyle = '#120a10'; g.stroke(); g.fillStyle = color; g.fill();
    g.restore();
  }
}

/** A marker on the radar screen as a crisp shape with an ink edge. */
function glyph(g, kind, x, y, col, k = 1) {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.lineWidth = 0.55; g.strokeStyle = '#120a10'; g.fillStyle = col; g.lineJoin = 'round';
  const path = new Path2D();
  switch (kind) {
    case 'you': path.moveTo(0, -2.2); path.lineTo(1.6, 1.6); path.lineTo(0, 0.8); path.lineTo(-1.6, 1.6); path.closePath(); break;
    case 'ore': path.moveTo(0, -1.6); path.lineTo(1.3, 0); path.lineTo(0, 1.6); path.lineTo(-1.3, 0); path.closePath(); break;
    case 'enemy': path.moveTo(0, -1.6); path.lineTo(1.5, 1.2); path.lineTo(-1.5, 1.2); path.closePath(); break;
    case 'home': case 'town': path.moveTo(0, -1.9); path.lineTo(1.7, -0.2); path.lineTo(1.2, -0.2); path.lineTo(1.2, 1.5); path.lineTo(-1.2, 1.5); path.lineTo(-1.2, -0.2); path.lineTo(-1.7, -0.2); path.closePath(); break;
    case 'quest': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * TAU, r = i & 1 ? 0.8 : 1.9; path.lineTo(Math.cos(a) * r, Math.sin(a) * r); } path.closePath(); break;
    case 'up': path.moveTo(0, -1.4); path.lineTo(1.3, 0.8); path.lineTo(-1.3, 0.8); path.closePath(); break;
    case 'down': path.moveTo(0, 1.4); path.lineTo(1.3, -0.8); path.lineTo(-1.3, -0.8); path.closePath(); break;
    case 'station': path.rect(-1.2, -1.2, 2.4, 2.4); break;
    default: path.arc(0, 0, 1.1, 0, TAU);
  }
  g.stroke(path); g.fill(path);
  g.restore();
}
