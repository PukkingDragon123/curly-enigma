// The first-person crosshair (Forgeplate kit, wave 22): a small pixel reticle that changes with what you're looking at
// (rock, ore, a creature, something to use), its name floating under it and a ring for hold
// actions. Wave 9: the name has no tag behind it: outlined pixel letters that drop in when you look
// at something new while the old name scatters into voxel bits (src/ui/floatType.js).
import { el } from '../core/util.js';
import { floatIn, ghost } from './floatType.js';
import { keepClear } from './uiSolid.js';
import { RETICLE, RETICLE_ON } from './kit/art.js';
import { pixURL, swap } from './kit/pixmap.js';
import { PAL } from './palette.js';

const KINDS = new Set(['none', 'rock', 'ore', 'enemy', 'use']);
const BITS = { ore: ['#f8e49a', '#ecc650', '#c8962a'], enemy: ['#f2b47e', '#f28e2e', '#d4561e'], use: ['#fff0d2', '#a6dcd8', '#5ea6b8'] }; // (the master palette)
// (wave 22, Forgeplate kit) the reticle's maps (src/ui/kit/art.js) recoloured per target
const RET_C = { none: null, rock: null, ore: { c: 'w' }, enemy: { c: 'h' }, use: { c: 'b' } };
const reticle = (kind) => pixURL('xh:' + kind, kind === 'none' ? RETICLE : RET_C[kind] ? swap(RETICLE_ON, RET_C[kind]) : RETICLE_ON);
// the hold ring (21×21 art px): a groove of whole pixels round the reticle, filled clockwise from the top
const RING = (() => {
  const out = [];
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    const d = Math.hypot(x - 10, y - 10);
    const a = (Math.atan2(x - 10, -(y - 10)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
    if (d >= 7.6 && d < 9.6) out.push({ x, y, a, k: 'groove' });
    else if ((d >= 6.6 && d < 7.6) || (d >= 9.6 && d < 10.6)) out.push({ x, y, a, k: 'ink' });
  }
  return out;
})();
const abgr = (h) => { const n = parseInt(h.slice(1), 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0; };
const RC = { ink: abgr(PAL.ink), groove: abgr(PAL.plumMid), G: abgr(PAL.goldLt), H: abgr(PAL.flameLt), f: abgr(PAL.lime) };
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

export class Crosshair {
  constructor(ui) {
    this.ui = ui;
    this.kind = null;
    this.text = null;
    this.q = -1;
    this.ret = el('img', { class: 'pix xh-ret', src: reticle('none'), alt: '' });
    const cv = el('canvas', { class: 'pix xh-ring', width: 21, height: 21, hidden: true });
    this.ring = { c: cv, ctx: cv.getContext('2d') };
    this.ring.img = this.ring.ctx.createImageData(21, 21);
    this.ring.u = new Uint32Array(this.ring.img.data.buffer);
    this.label = el('span', { class: 'xh-label', hidden: true });
    this.el = el('div', { class: 'xh', hidden: true, 'aria-hidden': 'true' }, [this.ring.c, this.ret, this.label]);
    ui.hud.append(this.el);
  }

  /** o: { visible, kind: 'none'|'rock'|'ore'|'enemy'|'use', label, progress: 0..1 } or null. */
  set(o) {
    if (!o || o.visible === false) { this.el.hidden = true; return; }
    this.el.hidden = false;
    const kind = KINDS.has(o.kind) ? o.kind : 'none';
    if (kind !== this.kind) {
      this.kind = kind;
      this.ret.src = reticle(kind);
      this.el.dataset.kind = kind;
    }
    const text = o.label ? String(o.label) : '';
    if (text !== this.text) {
      this.text = text;
      // the old name scatters where it was (after the live one in the page: tests read the first)
      if (!this.label.hidden) ghost(this.label, { after: true, n: 6, sample: 6, life: 0.5, rise: 14, spread: 16, colors: BITS[this.kind] });
      this.label.hidden = !text;
      if (text) { floatIn(this.label, `${kind === 'use' ? '<kbd>E</kbd>' : ''}${esc(text)}`, { stagger: 0.016, max: 0.25 }); this.clear ||= keepClear(this.label, { prefer: 'y' }); }
      else this.label.textContent = '';
    }
    const pr = Number(o.progress) || 0;
    const q = pr > 0.001 ? Math.round(Math.min(1, pr) * 24) : 0;
    if (q !== this.q) {
      this.q = q;
      this.ring.c.hidden = !q;
      if (q) {
        const k = q / 24, fill = RC[q >= 24 ? 'f' : kind === 'enemy' ? 'H' : 'G'], u = this.ring.u;
        for (const p of RING) u[p.y * 21 + p.x] = p.k === 'ink' ? RC.ink : p.a < k ? fill : RC.groove;
        this.ring.ctx.putImageData(this.ring.img, 0, 0);
      }
    }
  }
}
