// Forgeplate UI kit (wave 22, UI agent A). One theme for every 2D piece of the interface: blackened
// iron plates with brass caps and rivets, sunk iron sockets, bone keycaps, molten-brass bars, and ONE
// accent, ember, for what's picked, hot or urgent. All art is hand-authored pixel maps (./art.js)
// shown at --ap (one art px = half of --px = 2 screen px at 1080p), nearest-neighbour.
//
//   installKit()                   publish the frames as CSS custom properties (idempotent)
//   K.plate(kids, cls)             a riveted iron plate (nine-slice; .k-plate)
//   K.chip(kids, cls)              the small plate for HUD readouts (.k-chip)
//   K.btn({ label, icon, key, kind: 'hot'|'', onClick, title }) → <button class="k-btn">
//   K.slot({ img, n, key, hot })   an iron socket for an item (.k-slot, .k-slot.hot)
//   K.bar({ v, kind })             → { el, set(v, extra) } a groove with a molten fill (.k-bar)
//   K.tabs(names, onPick, i)       → { el, pick(i) } iron tabs, the open one's lip glows
//   K.tip(html)                    a brass-edged tooltip plate (.k-tip)
//   K.badge(n)                     a count tag (.k-badge)
//   K.key(label)                   a bone keycap with its letter (.k-key); K.prompt(key, text)
//   K.scroll(el)                   give a scrolling box the kit's track and thumb (.k-scroll)
//   K.rule()                       a forged-rod divider (.k-rule)
//   K.icon(name)                   a glyph <img> (pack, book, menu, coin, stairs, quest, north, mouse…)
//   K.art(name) → data URL         any map in ./art.js by name (cached)
// Motion: ./motion.js (pop, press, bump, shake, sparks, countUp). Voxel hero pieces: ./vox.js.
// See docs/UI_THEME.md for how the big panels use it.
import { el } from '../../core/util.js';
import * as A from './art.js';
import { pixURL, swap } from './pixmap.js';
import { themeCSS, THEME } from './pal.js';
import { pop, press } from './motion.js';
import './kit.css';

const frame = (f, ch = null) => ({ ...f, map: ch ? swap(f.map, ch) : f.map });
/** Every nine-slice the kit has: name → { map, s }. */
export const FRAMES = {
  plate: A.PLATE,
  chip: A.CHIP,
  'chip-hot': A.CHIP_HOT,
  'chip-brass': A.CHIP_BRASS,
  slot: A.SLOT,
  'slot-hot': frame(A.SLOT, A.HOT),
  btn: A.BTN,
  'btn-hover': frame(A.BTN, A.HOVER),
  'btn-down': A.BTN_DOWN,
  'btn-off': frame(A.BTN, A.OFF),
  'btn-hot': frame(A.BTN, A.EMBER),
  'btn-hot-down': frame(A.BTN_DOWN, A.EMBER),
  tab: frame(A.TAB, A.TAB_OFF),
  'tab-on': frame(A.TAB, A.TAB_ON),
  tip: A.TIP,
  badge: A.BADGE,
  'badge-hot': frame(A.BADGE, A.HOT),
  key: A.KEY,
  trough: A.TROUGH,
  track: A.TRACK,
  thumb: A.THUMB,
  rule: A.RULE,
  win: A.WIN,
};
const GLYPH = {
  pack: A.ICON_PACK, book: A.ICON_BOOK, menu: A.ICON_MENU, coin: A.COIN, stairs: A.ICON_STAIRS, quest: A.ICON_QUEST,
  north: A.NORTH, mouse: A.MOUSE, waypoint: A.WAYPOINT, spark: A.SPARK, arrowN: A.ARROW_N, arrowNE: A.ARROW_NE, tick: A.TICK, ferrule: A.FERRULE,
};

/** A map's data URL by name: frames, glyphs, fills ('fill-stam'), marks ('mark-ore'). */
export function art(name, theme = THEME.id) {
  if (FRAMES[name]) return pixURL('f:' + name, FRAMES[name].map, theme);
  if (GLYPH[name]) return pixURL('g:' + name, GLYPH[name], 'forgeplate');
  if (name.startsWith('fill-')) {
    const k = name.slice(5);
    const m = k === 'low' ? swap(A.FILL.stam, A.LOW) : A.FILL[k];
    return m ? pixURL('fill:' + k, m, theme) : '';
  }
  if (name.startsWith('mark-')) { const m = A.MARK[name.slice(5)]; return m ? pixURL('m:' + name, m, 'forgeplate') : ''; }
  return '';
}

let installed = null;
/** Publish every frame and fill as CSS custom properties on :root (--k-f-<name>, --k-s-<name>), or on
 * any element (a mockup board in another theme). */
export function installKit(theme = THEME.id, root = document.documentElement) {
  if (root === document.documentElement) { if (installed === theme) return; installed = theme; }
  const st = root.style;
  for (const [k, v] of Object.entries(themeCSS(theme))) st.setProperty(k, v);
  for (const [name, f] of Object.entries(FRAMES)) {
    st.setProperty(`--k-f-${name}`, `url("${art(name, theme)}")`);
    st.setProperty(`--k-s-${name}`, f.s.join(' '));
  }
  for (const k of ['stam', 'low', 'ghost', 'hunger', 'injury']) st.setProperty(`--k-fill-${k}`, `url("${art('fill-' + k, theme)}")`);
  for (const k of Object.keys(GLYPH)) st.setProperty(`--k-g-${k}`, `url("${art(k)}")`);
}

/** Glyph size in art px. */
/** A pixel map turned a quarter clockwise. */
const rot90 = (m) => [...m[0]].map((_, x) => m.map((_, y) => m[m.length - 1 - y][x]).join(''));
const ARROWS = [];
/** The "where" arrow for one of eight directions (0 = ahead/N, 1 = NE … 7 = NW) as a data URL. */
export function arrow8(k) {
  k = ((k % 8) + 8) % 8;
  if (!ARROWS[k]) { let m = k & 1 ? A.ARROW_NE : A.ARROW_N; for (let i = 0; i < k >> 1; i++) m = rot90(m); ARROWS[k] = pixURL('g:arrow' + k, m, 'forgeplate'); }
  return ARROWS[k];
}

export const glyphSize = (name) => { const m = GLYPH[name]; return m ? [m[0].length, m.length] : [0, 0]; };

export const K = {
  art,
  arrow8,
  icon(name, cls = '') {
    const [w, h] = glyphSize(name);
    return el('img', { class: 'pix k-icon ' + cls, src: art(name), alt: '', draggable: 'false', style: `--w:${w};--h:${h}` });
  },
  plate(kids = [], cls = '') { return el('div', { class: 'k-plate ' + cls }, kids); },
  chip(kids = [], cls = '') { return el('div', { class: 'k-chip ' + cls }, kids); },
  btn({ label = '', icon = null, key = null, kind = '', onClick = null, title = '', cls = '' } = {}) {
    const b = el('button', { class: `k-btn ${kind ? 'k-btn-' + kind : ''} ${cls}`, title: title || label, 'aria-label': title || label }, [
      icon ? (typeof icon === 'string' ? K.icon(icon) : icon) : null,
      label ? el('span', { class: 'k-btn-t' }, label) : null,
      key ? K.key(key, 'k-key-s') : null,
    ]);
    b.addEventListener('pointerdown', () => press(b));
    if (onClick) b.addEventListener('click', (e) => { e.stopPropagation(); onClick(e); });
    return b;
  },
  slot({ img = null, n = null, key = null, hot = false, cls = '' } = {}) {
    const s = el('div', { class: 'k-slot ' + (hot ? 'hot ' : '') + cls }, [
      img, key != null ? el('i', { class: 'k-slot-k' }, String(key)) : null, n != null ? K.badge(n) : null,
    ]);
    return s;
  },
  bar({ v = 1, kind = 'stam', cls = '' } = {}) {
    const fill = el('i', { class: 'k-bar-fill k-fill-' + kind });
    const node = el('div', { class: 'k-bar ' + cls, role: 'meter' }, [el('div', { class: 'k-bar-in' }, [fill])]);
    const api = { el: node, fill, set(x) { const k = Math.max(0, Math.min(1, x)); fill.style.width = (k * 100).toFixed(2) + '%'; node.setAttribute('aria-valuenow', Math.round(k * 100)); } };
    api.set(v);
    return api;
  },
  tabs(names, onPick, i = 0) {
    const row = el('div', { class: 'k-tabs', role: 'tablist' });
    const tabs = names.map((n, k) => {
      const t = el('button', { class: 'k-tab', role: 'tab', onclick: (e) => { e.stopPropagation(); api.pick(k); onPick?.(k, n); } }, typeof n === 'string' ? n : n.label);
      row.append(t);
      return t;
    });
    const api = { el: row, tabs, pick(j) { tabs.forEach((t, k) => { const on = k === j; if (on && !t.classList.contains('on')) pop(t, 0.12); t.classList.toggle('on', on); t.setAttribute('aria-selected', on); }); } };
    api.pick(i);
    return api;
  },
  tip(html, cls = '') { return el('div', { class: 'k-tip ' + cls, role: 'tooltip', html }); },
  badge(n, cls = '') { return el('span', { class: 'k-badge ' + cls }, String(n)); },
  key(label, cls = '') { return el('kbd', { class: 'k-key ' + cls }, String(label)); },
  prompt(key, text) { return el('span', { class: 'k-prompt' }, [K.key(key), el('span', { class: 'k-prompt-t' }, text)]); },
  scroll(node) { node.classList.add('k-scroll'); return node; },
  rule(cls = '') { return el('i', { class: 'k-rule ' + cls, 'aria-hidden': 'true' }); },
};
export default K;
