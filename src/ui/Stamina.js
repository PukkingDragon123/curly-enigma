// Stamina (wave 22, UI agent A: Forgeplate kit, src/ui/kit/): above the hotbar's left end, the
// mole's own face in an iron chip (src/ui/staminaFace.js: the hero's real voxel head, flat colours,
// wearing the helmet he has on, rendered at the art grid) and beside it a groove cut in iron:
//  - stamina is molten brass in the groove (hand-drawn fill tiles, ./kit/art.js FILL); a drop snaps
//    down and leaves pale hatching that drains after it (and shakes the bar), a refill springs up;
//    nearly out the brass turns ember and the bar thumps with the heart, the screen edges darken
//  - afflictions eat the groove from the right: hunger (a docked biscuit) and injury (linen with a
//    blot soaking through); their length is what stamina can't fill (State.energyCap)
//  - the face reacts to it all (content, hungry, hurt, tired, dazed; a flinch when hit, a chew when
//    eating, a grin on a level up)
//  - at 0 underground: blackout(cb) closes the eyes (a hatched vignette and eyelids), cb takes the
//    mole home, and the eyes blink open in the next scene
// Every width lands on whole art pixels. Rules: src/core/vitals.js.
import { el, clamp } from '../core/util.js';
import { pk } from './staminaArt.js';
import { MoleFace } from './staminaFace.js';
import { K } from './kit/kit.js';
import { bump, shake } from './kit/motion.js';

const LOW = 0.25; // of the full bar: ember colour, heartbeat
/** The interface's pixel size (CSS px per --px). */
const cssPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 3;

const FACE = 24; // the face picture, art px (in a 32 px chip)
const GROOVE = 114; // the groove's floor, art px (a 120 px bar less its rims)

export class StaminaBar {
  constructor(hud) {
    this.hud = hud;
    this.game = hud.game;
    this.face = new MoleFace(this.game);
    this.face.setBox(FACE, FACE, 1);
    this.faceCv = el('canvas', { class: 'pix', width: FACE, height: FACE });
    this.faceCtx = this.faceCv.getContext('2d');
    this.faceChip = K.chip([this.faceCv], 'h-face brass'); // a brass medallion round the face
    this.gEl = el('i', { class: 'h-g k-fill-ghost' });
    this.sEl = el('i', { class: 'h-s' });
    this.huEl = el('i', { class: 'h-hu k-fill-hunger' });
    this.inEl = el('i', { class: 'h-in k-fill-injury' });
    this.barEl = el('div', { class: 'k-bar k-bar-cl' }, [el('div', { class: 'k-bar-in' }, [this.gEl, this.sEl, this.huEl, this.inEl])]);
    this.bar = el('div', { class: 'stam', 'data-solid': '', role: 'meter', 'aria-label': 'Stamina' }, [this.faceChip, this.barEl]);
    this.dock = el('div', { class: 'stam-dock free' }, [this.bar]);
    hud.ui.hud.append(this.dock);
    this.veil = new Veil(hud.ui);
    const v = this.read();
    this.s = v.s; this.sv = 0; this.ghost = v.s; this.ghostT = 0;
    this.hu = v.h; this.huv = 0; this.inj = v.i; this.injv = 0;
    this.t = 0; this.showT = 0;
    this.shake = 0; this.shakeV = 0;
    this.beatT = 0; this.env = 0;
    this.w = {};
    const st = this.game.state;
    st.on?.('skill', (e) => { if (e?.type === 'level' && this.hud.ui.hudMode !== 'none') { this.face.react('level'); bump(this.faceChip, 0.2); } });
    st.on?.('equip', (e) => { if (e?.slot === 'helmet') this.face.setHelmet(e.id || null); });
    st.on?.('load', () => this.face.setHelmet(st.data.equip?.helmet || null));
    this.render();
  }

  read() {
    const d = this.game.state.data, m = Math.max(1, d.maxEnergy);
    return { s: clamp(d.energy / m, 0, 1), h: clamp((d.hunger || 0) / m, 0, 1), i: clamp((d.injury || 0) / m, 0, 1) };
  }

  /** With the hotbar up: ride above its left end; without: bottom middle. */
  setMode(mode) {
    this.mode = mode;
    const belt = this.hud.ui.belt;
    const dockIn = mode !== 'none' && belt?.el && belt.strap && !belt.el.hidden;
    if (dockIn && this.dock.parentNode !== belt.el) { belt.el.insertBefore(this.dock, belt.strap); this.dock.className = 'stam-dock docked'; }
    else if (!dockIn && this.dock.parentNode !== this.hud.ui.hud) { this.hud.ui.hud.append(this.dock); this.dock.className = 'stam-dock free'; }
  }
  /** (kept for callers: the bar is always up in play) */
  peek(t = 2.4) { this.showT = Math.max(this.showT, t); }

  /** state 'energy' events: { delta, injury, fed, mend }. */
  onEnergy(e = {}) {
    const d = e.delta || 0;
    if (e.injury) { this.kick(4 + Math.min(6, e.injury)); this.face.react('hit'); shake(this.faceChip, 3); }
    else if (d < -2.5) this.kick(Math.min(5, -d * 0.4));
    if (e.fed) { this.face.react('eat'); bump(this.barEl, 0.08); }
  }
  kick(a) { this.shakeV += (Math.random() < 0.5 ? -1 : 1) * a * 18; }

  /** The eyes close (cb when black), then open once the next scene is in. */
  blackout(cb) { this.veil.blackout(this.game, cb); this.kick(6); }

  update(dt) {
    const st = this.game.state, ui = this.hud.ui;
    this.t += dt;
    this.dockT = (this.dockT || 0) - dt;
    if (this.dockT <= 0) { this.dockT = 0.25; this.setMode(ui.hudMode); } // (the hotbar comes and goes)
    const v = this.read();
    // stamina: a drop snaps down and leaves a ghost; a rise springs up (a little overshoot)
    if (v.s < this.s - 0.0005) {
      if (this.ghostT <= 0 || this.ghost < this.s) this.ghost = Math.max(this.ghost, this.s);
      this.ghostT = 0.45; this.s = v.s; this.sv = Math.min(0, this.sv);
    }
    const rising = v.s >= this.s;
    for (let rem = dt; rem > 1e-4; rem -= 1 / 60) {
      const h = Math.min(rem, 1 / 60);
      if (rising) { this.sv += (v.s - this.s) * 260 * h; this.sv *= Math.exp(-16 * h); this.s += this.sv * h; }
      this.huv += (v.h - this.hu) * 300 * h; this.huv *= Math.exp(-18 * h); this.hu += this.huv * h;
      this.injv += (v.i - this.inj) * 300 * h; this.injv *= Math.exp(-18 * h); this.inj += this.injv * h;
      this.shakeV += (-this.shake * 900 - this.shakeV * 22) * h; this.shake += this.shakeV * h;
    }
    if (rising && Math.abs(v.s - this.s) < 0.0005 && Math.abs(this.sv) < 0.01) { this.s = v.s; this.sv = 0; }
    if (this.ghostT > 0) this.ghostT -= dt;
    else this.ghost += (this.s - this.ghost) * (1 - Math.exp(-dt * 7)) - 0.05 * dt;
    if (this.ghost < this.s) this.ghost = this.s;
    // the heart: lub-dub, quicker the emptier
    const low = st.data.energy / Math.max(1, st.data.maxEnergy);
    const beating = (low < LOW && ui.hudMode !== 'none') || this.veil.on;
    if (beating) {
      const period = this.veil.on ? 1.1 : 0.5 + clamp(low / LOW, 0, 1) * 0.55;
      this.beatT += dt;
      if (this.beatT >= period) {
        this.beatT = 0;
        if (low < 0.15 || this.veil.on) { this.game.audio?.play?.('thud', { vol: 0.1, pitch: 0.5 }); setTimeout(() => this.game.audio?.play?.('thud', { vol: 0.06, pitch: 0.45 }), 190); }
      }
      const b = this.beatT;
      this.env = Math.exp(-b * 14) + 0.6 * (b > 0.19 ? Math.exp(-(b - 0.19) * 14) : 0);
    } else { this.env = 0; this.beatT = 0.4; }
    this.veil.low = ui.hudMode === 'none' ? 0 : clamp((0.2 - low) / 0.17, 0, 1) * (0.85 + 0.15 * this.env);
    this.veil.update(dt);
    const visible = ui.hudMode !== 'none';
    this.face.tick(dt, { s: this.s, h: this.hu, i: this.inj, out: this.veil.on ? Math.max(0.05, this.veil.lid) : 0 }, visible);
    if (this.face.chew) this.face.chew = false;
    if (!visible) return;
    this.render();
  }

  /** Widths in whole art px, the face picture, the shake and the heartbeat. */
  render() {
    const G = GROOVE;
    const hu = Math.round(this.hu * G), inj = Math.round(this.inj * G);
    const room = Math.max(0, G - hu - inj);
    const s = Math.min(room, Math.round(this.s * G)), g = Math.min(room, Math.round(this.ghost * G));
    const set = (k, node, n, prop = 'width') => { if (this.w[k] !== n) { this.w[k] = n; node.style[prop] = `calc(var(--ap) * ${n})`; } };
    set('s', this.sEl, s); set('g', this.gEl, g); set('hu', this.huEl, hu); set('in', this.inEl, inj); set('inR', this.inEl, hu, 'right');
    this.huEl.hidden = hu < 1; this.inEl.hidden = inj < 1; this.gEl.hidden = g <= s;
    const low = this.s < LOW;
    if (low !== this._low) { this._low = low; this.bar.classList.toggle('low', low); }
    const sx = Math.round(this.shake / 3);
    const beat = this.env > 0.45 ? 1 : 0;
    const tf = `translateX(calc(var(--ap) * ${sx}))` + (beat ? ' scale(1.02, 1.1)' : '');
    if (tf !== this._tf) { this._tf = tf; this.barEl.style.transform = tf; }
    this.drawFace();
  }

  /** The face picture (one picture px per art px), moved by its bob in whole pixels. */
  drawFace() {
    const f = this.face, pic = f.pic;
    if (!pic) return;
    if (this._ver !== f.version || this._pic !== pic) {
      this._ver = f.version; this._pic = pic;
      const cv = this.faceCv;
      if (cv.width !== pic.w || cv.height !== pic.h) { cv.width = pic.w; cv.height = pic.h; }
      this.faceCtx.putImageData(new ImageData(new Uint8ClampedArray(pic.u.buffer.slice(0)), pic.w, pic.h), 0, 0);
    }
    const bx = Math.round(f.bob?.x || 0), by = Math.round(f.bob?.y || 0);
    const tf = `translate(calc(var(--ap) * ${bx}), calc(var(--ap) * ${by}))`;
    if (tf !== this._ftf) { this._ftf = tf; this.faceCv.style.transform = tf; }
  }
}

/** The vignette's hatch tiles (sparse, then dense), drawn by hand. */
const VEIL = [
  ['K...', '....', '..K.', '....'],
  ['K..K', '.K..', '..K.', 'K..K'],
];

/**
 * The screen's edges: a hatched pixel vignette (cells of 3 --px) that darkens when nearly out, and
 * the eyelids of a blackout. Under the HUD while it's a vignette, over everything once the eyes close.
 */
class Veil {
  constructor(ui) {
    this.ui = ui;
    this.cv = el('canvas', { class: 'stam-veil pix' });
    this.ctx = this.cv.getContext('2d');
    ui.root.insertBefore(this.cv, ui.hud);
    this.low = 0; this.lid = 0; this.dark = 0; this.on = false; this.phase = null; this.drawn = -1;
  }
  blackout(game, cb) {
    if (this.on) { cb?.(); return; }
    this.on = true; this.phase = 'close'; this.pt = 0; this.cb = cb; this.game = game; this.from = game.scene;
    this.cv.classList.add('black');
  }
  update(dt) {
    if (this.on) {
      this.pt += dt;
      const g = this.game;
      if (this.phase === 'close') {
        const k = clamp(this.pt / 1.25, 0, 1);
        // the lids droop, flutter once, then shut
        this.lid = clamp(k * k * 1.05 + 0.1 * Math.sin(this.pt * 10) * (1 - k), 0, 1);
        this.dark = Math.max(this.dark, k * k * 0.85); // the edges go first, the middle with the lids
        if (k >= 1) { this.phase = 'dark'; this.pt = 0; const cb = this.cb; this.cb = null; try { cb?.(); } catch (e) { console.error(e); } }
      } else if (this.phase === 'dark') {
        this.lid = 1; this.dark = 1;
        const ready = g.scene !== this.from && !g.transitioning;
        if ((ready && this.pt > 0.5) || this.pt > 60) { this.phase = 'open'; this.pt = 0; }
      } else {
        // a slow blink open: half, shut, wide
        const t = this.pt;
        this.lid = t < 0.35 ? 1 - 0.55 * (t / 0.35) : t < 0.5 ? 0.45 + 0.45 * ((t - 0.35) / 0.15) : clamp(0.9 * (1 - (t - 0.5) / 0.45) ** 2, 0, 1);
        this.dark = clamp(1 - t / 1.4, 0, 1);
        if (t > 1.4) { this.on = false; this.phase = null; this.lid = 0; this.dark = 0; this.cv.classList.remove('black'); }
      }
    }
    const a = Math.max(this.low * 0.8, this.dark);
    const key = Math.round(a * 60) * 1000 + Math.round(this.lid * 120);
    if (key === this.drawn) return;
    this.drawn = key;
    this.draw(a, this.lid);
  }
  draw(a, lid) {
    const cv = this.cv;
    if (a <= 0.01 && lid <= 0.01) { cv.style.display = 'none'; return; }
    cv.style.display = '';
    const px = cssPx();
    const cell = px * 3, W = Math.ceil(innerWidth / cell), H = Math.ceil(innerHeight / cell);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; this.img = this.ctx.createImageData(W, H); this.u = new Uint32Array(this.img.data.buffer); }
    const u = this.u, ink = pk(0x1e1424), rim = pk(0x2e1b33), r0 = 1.05 - a * 0.85;
    for (let y = 0; y < H; y++) {
      const v = (y + 0.5) / H * 2 - 1;
      for (let x = 0; x < W; x++) {
        const uu = (x + 0.5) / W * 2 - 1;
        // the eyelids: an almond gap, open widest in the middle, pinching shut from the corners
        const o = 1 - lid, gap = o * 1.3 * (1 - 0.55 * uu * uu) + o * o * o * o;
        const top = -gap, bot = gap;
        if (v < top || v > bot) { u[y * W + x] = lid < 0.97 && ((v < top && v > top - 2 / H) || (v > bot && v < bot + 2 / H)) ? rim : ink; continue; } // (a warm rim on the lids' edges till they meet)
        // the vignette: a rounded-rectangle falloff cut in three bands, each a small hatch tile
        const e = Math.pow(Math.pow(Math.abs(uu), 2.6) + Math.pow(Math.abs(v), 2.6), 1 / 2.6);
        const d = clamp((e - r0) / 0.6, 0, 1) * Math.min(1, a * 1.4);
        const q = Math.floor(d * 3.2);
        u[y * W + x] = q <= 0 ? 0 : q >= 3 || VEIL[q - 1][y % 4][x % 4] === 'K' ? ink : 0;
      }
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
}
