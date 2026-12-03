// The forge's few DOM bits (wave 22: everything else is in the room, src/forge/craft.js and
// patternBoard.js): its stylesheet and the touch screen's big action button.
import { el } from '../core/util.js';
import { glowHex } from './blackbody.js';
import { Px, art, INK } from '../ui/uiArt.js';
import { DSPR } from '../ui/deepArt.js';
import { installForgeArt } from './forgeArt.js';
import CSS from './forge.css?inline';

let styleRefs = 0;
/** Inject the forge's stylesheet (ref-counted; the returned function removes it). */
export function injectStyles() {
  let s = document.getElementById('forge-styles');
  if (!s) {
    s = document.createElement('style');
    s.id = 'forge-styles';
    s.textContent = CSS;
    document.head.append(s);
  }
  styleRefs++;
  return () => {
    styleRefs--;
    if (styleRefs <= 0) { s.remove(); styleRefs = 0; }
  };
}

/**
 * A title with an illuminated initial: the first letter set in a gilt box (src/forge/forgeBookArt.js
 * initial) as the scribes did. Returns children for el(); blue: the azure ground.
 */
export function decorateLayer(layer) { installForgeArt(layer); return layer; }

/** A brass gauge (decorated bar); returns { el, fill, set(v, cls) }. cls: '' | 'warm' | 'bad' | 'cool'. */
/**
 * Body for game.ui.confirm(): a short bold title, then the details pushed below the
 * dialog's close button (which sits over the top-right corner of the text).
 */
export function confirmText(title, body) {
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  return `<b>${esc(title)}</b><span style="display:block;margin-top:calc(var(--px) * 4)">${esc(body)}</span>`;
}

// ---------------------------------------------------------------- touch: the big action button
const GLYPHS = {
  pump: () => {
    // bellows: two boards and a pleated leather wedge, a nozzle to the right
    const p = new Px(17, 17);
    p.tpl([
      '.................',
      '..aaaaaaa........',
      '.abbbbbbbaa......',
      '.bccccccccbaa....',
      '..dededededdbb...',
      '..edededededdcbb.',
      '..dededededdbbffg',
      '..edededededdcbb.',
      '..dededededdbb...',
      '.bccccccccbaa....',
      '.abbbbbbbaa......',
      '..aaaaaaa........',
    ], { a: 0x5a3420, b: 0xa06c3c, c: 0xc08a52, d: 0x6a3c22, e: 0x8a5432, f: 0x6a6870, g: 0x2a2426 }, 0, 2);
    p.outline(INK);
    return p;
  },
  strike: () => {
    // a cross-peen hammer, head up-left, handle to the bottom right
    const p = new Px(17, 17);
    p.tpl([
      '...aa............',
      '..abba...........',
      '.abccba..........',
      'abccccba.........',
      '.bcccccbd........',
      '..bccccbdd.......',
      '...bcccb.dd......',
      '....bbb...dd.....',
      '...........dd....',
      '............dd...',
      '.............dd..',
      '..............ee.',
      '...............e.',
    ], { a: 0xf0f2f6, b: 0x8a8890, c: 0x5a5860, d: 0xc08a52, e: 0x6a3a20 }, 0, 1);
    p.outline(INK);
    return p;
  },
};

/**
 * A big round button for touch screens: holding it holds mouse button 0 (pump the bellows,
 * raise the hammer), letting go releases it. set(kind | null, label).
 */
export class TouchAction {
  constructor(parent, input) {
    this.inp = input;
    this.face = el('img', { class: 'face', src: DSPR.bigBtn(false), alt: '' });
    this.icon = el('img', { class: 'ic', src: '', alt: '' });
    this.label = el('span');
    this.el = el('button', { class: 'fg-tbtn', 'aria-label': 'Action (hold)' }, [this.face, this.icon, this.label]);
    parent.append(this.el);
    this.id = null;
    this.kind = null;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (this.id !== null) return;
      this.id = e.pointerId;
      try { this.el.setPointerCapture(this.id); } catch (err) { /* noop */ }
      this.el.classList.add('down');
      this.face.src = DSPR.bigBtn(true);
      this.inp.mouse.buttons[0] = true;
      this.inp.mouse.pressed[0] = true;
    };
    const up = (e) => {
      if (e.pointerId !== this.id) return;
      e.stopPropagation();
      this.release();
    };
    this.el.addEventListener('pointerdown', down);
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) this.el.addEventListener(ev, up);
    this.el.addEventListener('click', (e) => e.preventDefault());
    // Input clears button 0 on ANY pointerup: another finger lifting must not end the hold
    this.onWinUp = (e) => { if (this.id !== null && e.pointerId !== this.id) { this.inp.mouse.buttons[0] = true; this.inp.mouse.released[0] = false; } };
    window.addEventListener('pointerup', this.onWinUp);
  }

  release() {
    if (this.id === null) return;
    this.id = null;
    this.el.classList.remove('down');
    this.face.src = DSPR.bigBtn(false);
    this.inp.mouse.buttons[0] = false;
    this.inp.mouse.released[0] = true;
  }

  set(kind, label = '') {
    if (kind === this.kind) return;
    this.kind = kind;
    if (!kind) this.release();
    this.el.classList.toggle('on', !!kind);
    if (kind) this.icon.src = art('fg-glyph-' + kind, GLYPHS[kind]);
    this.label.textContent = label;
  }

  remove() {
    this.release();
    window.removeEventListener('pointerup', this.onWinUp);
    this.el.remove();
  }
}

export { glowHex };
