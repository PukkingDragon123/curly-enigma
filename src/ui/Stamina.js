// The stamina gauge (replaces the energy lantern), wave 19, hand-drawn: a carved walnut stave with a
// trough cut along it, iron staples, and on its left end a forged-iron medallion holding the mole's own
// face, live in 3D (src/ui/staminaFace.js: the hero's real voxel head in flat colours, wearing the
// helmet he has on). All the 2D is hand-made pixel maps (src/ui/staminaArt.js) placed and tiled at one
// canvas pixel per art pixel, scaled up whole in CSS; no gloss, no glow, no noise.
//  - stamina is the amber in the trough (three flat tones, a lit dash drifting along, a cut edge
//    that sloshes); a drain leaves pale hatching that drains after it (and shakes the stave), a
//    refill springs up; nearly out the amber turns ember-red and thumps with the heart and the
//    screen edges darken (hatched)
//  - afflictions eat the trough from the right: hunger (a bitten biscuit) and injury (a linen
//    bandage wound round the stave, blood soaking through); their length is what
//    stamina can't fill (State.energyCap)
//  - the face reacts to it all: content and blinking when fine, looking down with its tongue out and
//    the tummy rumbling when hungry, a bandage and winces when hurt, droopy lids, sweat and panting
//    when tired, lids fluttering and stars circling near a blackout; a flinch when hit, a happy chew
//    when eating, a grin on a level up
//  - at 0 underground: blackout(cb) closes the eyes (a hatched vignette and eyelids), cb takes the
//    mole home, and the eyes blink open in the next scene
// It rides on the tool belt when the belt is up (between the held tool's name and the strap), at
// the bottom middle otherwise; it tucks away a moment after it's full and nothing's happening.
// Rules: src/core/vitals.js. Art: src/ui/staminaArt.js.
import { el, clamp } from '../core/util.js';
import { GEO, TONE, FILL, EDGE, GHOST, BISCUIT, BITE, BANDAGE, BLOOD, RUMBLE, pk, gaugeLayers } from './staminaArt.js';
import { MoleFace } from './staminaFace.js';
import { surface, rr, plate, well, fill, bevel, outline, rivet, IRON, WOOD } from './hudPaint.js';
import './stamina.css';

const LOW = 0.25; // of the full bar: ember colour, heartbeat
/** The interface's pixel size (CSS px per art px). */
const cssPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 3;

export class StaminaBar {
  constructor(hud) {
    this.hud = hud;
    this.game = hud.game;
    this.px = cssPx();
    this.L = gaugeLayers();
    this.cv = el('canvas', { class: 'stam-cv pix', width: this.L.W, height: this.L.H });
    this.ctx = this.cv.getContext('2d');
    this.img = this.ctx.createImageData(this.L.W, this.L.H);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.face = new MoleFace(this.game);
    this.face.setBox(GEO.face.w, GEO.face.h, 1);
    this.bar = el('div', { class: 'stam', 'data-solid': '', role: 'meter', 'aria-label': 'Stamina' }, [this.cv]);
    this.dock = el('div', { class: 'stam-dock free' }, [this.bar]);
    hud.ui.hud.append(this.dock);
    this.veil = new Veil(hud.ui);
    // shown values (fractions of the full bar) and their springs
    const v = this.read();
    this.s = v.s; this.sv = 0; this.ghost = v.s; this.ghostT = 0;
    this.hu = v.h; this.huv = 0; this.inj = v.i; this.injv = 0;
    this.t = 0; this.showT = 0; this.shown = false;
    this.slosh = 0; this.shake = 0; this.shakeV = 0; this.squash = 0; this.squashV = 0;
    this.flashI = 0; this.flashH = 0; this.gainT = 0;
    this.beatT = 0; this.env = 0;
    this.parts = [];
    addEventListener('resize', () => { this.px = cssPx(); });
    // the face's reactions and its helmet
    const st = this.game.state;
    st.on?.('skill', (e) => { if (e?.type === 'level' && this.hud.ui.hudMode !== 'none') { this.face.react('level'); this.peek(2.6); } });
    st.on?.('equip', (e) => { if (e?.slot === 'helmet') this.face.setHelmet(e.id || null); });
    st.on?.('load', () => this.face.setHelmet(st.data.equip?.helmet || null));
    this.render(0);
  }

  read() {
    const d = this.game.state.data, m = Math.max(1, d.maxEnergy);
    return { s: clamp(d.energy / m, 0, 1), h: clamp((d.hunger || 0) / m, 0, 1), i: clamp((d.injury || 0) / m, 0, 1) };
  }

  /** With the tool belt up: ride on it; without: bottom middle. */
  setMode(mode) {
    this.mode = mode;
    const belt = this.hud.ui.belt;
    const dockIn = mode !== 'none' && belt?.el && belt.strap && !belt.el.hidden;
    if (dockIn && this.dock.parentNode !== belt.el) { belt.el.insertBefore(this.dock, belt.strap); this.dock.className = 'stam-dock docked'; }
    else if (!dockIn && this.dock.parentNode !== this.hud.ui.hud) { this.hud.ui.hud.append(this.dock); this.dock.className = 'stam-dock free'; }
    if (mode === 'none') this.show(false);
  }
  /** Bring the bar up for a while (t seconds). */
  peek(t = 2.4) { this.showT = Math.max(this.showT, t); }
  show(on) {
    if (on === this.shown) return;
    this.shown = on;
    this.dock.classList.toggle('show', on);
  }

  /** state 'energy' events: { delta, injury, fed, mend }. */
  onEnergy(e = {}) {
    const d = e.delta || 0, c = GEO.ch;
    if (e.injury) {
      this.flashI = 1; this.kick(4 + Math.min(6, e.injury)); this.peek(3);
      this.face.react('hit');
      const x = this.edgeX(1 - this.hu - this.inj);
      for (let k = 0; k < 4; k++) this.parts.push({ k: 'drop', x: x + Math.random() * 4, y: c.y0 + Math.random() * 3, vx: (Math.random() - 0.3) * 14, vy: -8 - Math.random() * 10, life: 0.6 });
    } else if (d < -2.5) { this.kick(Math.min(5, -d * 0.4)); this.peek(2.5); }
    if (e.fed) {
      this.squashV -= 9; this.gainT = 0.8; this.flashH = 0.6; this.peek(3.2);
      this.face.react('eat');
      const hx = this.edgeX(1 - this.hu);
      for (let k = 0; k < 6; k++) this.parts.push({ k: 'crumb', x: hx + Math.random() * 6 - 1, y: c.y0 + Math.random() * 4, vx: -5 + Math.random() * 14, vy: -10 - Math.random() * 10, life: 0.7 + Math.random() * 0.3 });
    }
    if (e.mend) this.peek(2.5);
  }
  kick(a) { this.shakeV += (Math.random() < 0.5 ? -1 : 1) * a * 18; this.slosh = Math.min(3, this.slosh + a * 0.4); }
  /** Art x of a fraction of the bar. */
  edgeX(f) { const c = GEO.ch; return c.x0 + f * (c.x1 - c.x0 + 1); }

  /** The eyes close (cb when black), then open once the next scene is in. */
  blackout(cb) { this.veil.blackout(this.game, cb); this.kick(6); }

  update(dt) {
    const st = this.game.state, ui = this.hud.ui;
    this.t += dt;
    this.dockT = (this.dockT || 0) - dt;
    if (this.dockT <= 0) { this.dockT = 0.25; this.setMode(ui.hudMode); } // (the belt comes and goes)
    const v = this.read();
    // stamina: a drop snaps down and leaves a ghost; a rise springs up (a little overshoot)
    if (v.s < this.s - 0.0005) {
      if (this.ghostT <= 0 || this.ghost < this.s) this.ghost = Math.max(this.ghost, this.s);
      this.ghostT = 0.45; this.s = v.s; this.sv = Math.min(0, this.sv);
    }
    const rising = v.s >= this.s;
    // the springs, in small steps (slow frames can't blow them up): a rise (a little overshoot),
    // the afflictions' lengths, the shake (x) and the squash (y)
    for (let rem = dt; rem > 1e-4; rem -= 1 / 60) {
      const h = Math.min(rem, 1 / 60);
      if (rising) { this.sv += (v.s - this.s) * 260 * h; this.sv *= Math.exp(-16 * h); this.s += this.sv * h; }
      this.huv += (v.h - this.hu) * 300 * h; this.huv *= Math.exp(-18 * h); this.hu += this.huv * h;
      this.injv += (v.i - this.inj) * 300 * h; this.injv *= Math.exp(-18 * h); this.inj += this.injv * h;
      this.shakeV += (-this.shake * 900 - this.shakeV * 22) * h; this.shake += this.shakeV * h;
      this.squashV += (-this.squash * 700 - this.squashV * 18) * h; this.squash += this.squashV * h;
    }
    if (rising && Math.abs(v.s - this.s) < 0.0005 && Math.abs(this.sv) < 0.01) { this.s = v.s; this.sv = 0; }
    if (this.ghostT > 0) this.ghostT -= dt;
    else this.ghost += (this.s - this.ghost) * (1 - Math.exp(-dt * 7)) - 0.05 * dt;
    if (this.ghost < this.s) this.ghost = this.s;
    this.slosh *= Math.exp(-dt * 2.2);
    this.flashI = Math.max(0, this.flashI - dt * 3); this.flashH = Math.max(0, this.flashH - dt * 2); this.gainT = Math.max(0, this.gainT - dt);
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
    // the screen's edges darken when nearly out (and pulse with the heart)
    this.veil.low = ui.hudMode === 'none' ? 0 : clamp((0.2 - low) / 0.17, 0, 1) * (0.85 + 0.15 * this.env);
    this.veil.update(dt);
    // shown: while not full, for a moment after anything happens, always when low
    if (this.showT > 0) this.showT -= dt;
    const want = ui.hudMode !== 'none' && (this.showT > 0 || low < LOW || v.s < st.energyCap / Math.max(1, st.data.maxEnergy) - 0.01 || Math.abs(this.ghost - this.s) > 0.002);
    if (want) this.restT = 2.2;
    else this.restT = (this.restT || 0) - dt;
    this.show(want || this.restT > 0);
    const visible = this.shown || this.dock.classList.contains('show');
    // the face: its timers always run, pictures only while it's on screen
    this.face.tick(dt, { s: this.s, h: this.hu, i: this.inj, out: this.veil.on ? Math.max(0.05, this.veil.lid) : 0 }, visible && ui.hudMode !== 'none');
    if (this.face.chew) { this.face.chew = false; this.crumbs(); }
    if (!visible) return;
    // the canvas moves by whole art pixels (crisp), squashes, thumps with the heart
    const px = this.px;
    const sx = Math.round(this.shake / 2) * px, sq = clamp(this.squash * 0.35, -0.16, 0.16), beat = this.env * 0.04;
    this.cv.style.transform = `translate(${sx}px, 0) scale(${(1 - sq * 0.6 + beat).toFixed(3)}, ${(1 + sq + beat).toFixed(3)})`;
    this.render(dt);
  }

  /** A few crumbs off the mouth (a chomp). */
  crumbs() {
    const f = this.face;
    const R = this.hi?.R || 1; // (the face is rendered R picture px per art px)
    const x = GEO.face.x + (f.mouth.x + f.bob.x) / R, y = GEO.face.y + (f.mouth.y + f.bob.y) / R;
    for (let k = 0; k < 2; k++) this.parts.push({ k: 'crumb', x: x + Math.random() * 3 - 1, y, vx: Math.random() * 10 - 2, vy: -5 - Math.random() * 5, life: 0.55 });
  }

  /**
   * Paint the trough: the base art, then the fills tiled in (amber with its cut edge, the pale
   * hatching of what was just spent, the biscuit, the bandage and its blood), the face, the rim over
   * it, the rumble marks and the crumbs. Every pixel comes from the hand-made maps.
   */
  // ---------------------------------------------------------------- hi-res painting (wave 22)
  /** The device px per art px, the canvas sized to match, the face rendered at that density. */
  sizeHi() {
    const u = cssPx(), dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1)), L = this.L;
    const K = u * dpr;
    if (this.hi && this.hi.K === K) return this.hi;
    this.cv.width = Math.round(L.W * K); this.cv.height = Math.round(L.H * K);
    const R = Math.max(2, Math.min(6, Math.round(K)));
    this.face.setBox(GEO.face.w, GEO.face.h, R);
    this.hi = { K, u, dpr, R, back: paintBack(L, u, dpr), front: paintFront(L, u, dpr), faceCv: document.createElement('canvas') };
    return this.hi;
  }

  render(fdt) {
    const hi = this.sizeHi(), { u, dpr } = hi, g = this.ctx, c = GEO.ch, t = this.t;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    g.drawImage(hi.back, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); // CSS px from here
    const low = this.s < LOW, up = (low && this.env > 0.45) || this.gainT > 0.4;
    const tx = c.x0 * u, ty = c.y0 * u, tw = (c.x1 - c.x0 + 1) * u, th = (c.y1 - c.y0 + 1) * u;
    const hunX = tw * (1 - this.hu), injX = Math.min(hunX, tw * (1 - this.hu - this.inj));
    const sW = Math.min(this.s * tw, injX), gW = Math.min(this.ghost * tw, injX);
    g.save();
    const trough = new Path2D(); trough.roundRect(tx, ty, tw, th, th * 0.45);
    g.clip(trough);
    // the ghost of a drain: pale hatching draining after it
    if (gW > sW + 0.5) {
      g.save(); g.beginPath(); g.rect(tx + sW, ty, gW - sW, th); g.clip();
      g.strokeStyle = this.ghostT > 0 ? 'rgba(255,236,200,.7)' : 'rgba(255,236,200,.42)'; g.lineWidth = Math.max(1, u * 0.45);
      for (let x = tx + sW - th; x < tx + gW + th; x += u * 1.4) { g.beginPath(); g.moveTo(x, ty + th); g.lineTo(x + th, ty); g.stroke(); }
      g.restore();
    }
    // the amber (ember-red when low), lit from above, a sloshing front, a lit dash drifting along
    if (sW > 0.5) {
      const lg = g.createLinearGradient(0, ty, 0, ty + th);
      const A = low ? (up ? ['#ffb48a', '#f0602c', '#8a2010'] : ['#ff9a72', '#d4481e', '#6e160c']) : (up ? ['#fff0b0', '#ffc040', '#b86a10'] : ['#ffe08c', '#f2a42c', '#a05a0c']);
      lg.addColorStop(0, A[0]); lg.addColorStop(0.42, A[1]); lg.addColorStop(1, A[2]);
      g.fillStyle = lg;
      const wob = (this.slosh > 0.25 || this.sv > 0.02 ? 1.4 : 0.5) * u;
      const fx = tx + sW;
      g.beginPath(); g.moveTo(tx - 2, ty - 2); g.lineTo(fx + Math.sin(t * 9) * wob * 0.4, ty - 2);
      g.quadraticCurveTo(fx + wob * Math.sin(t * 7 + 1), ty + th / 2, fx - Math.sin(t * 9) * wob * 0.4, ty + th + 2);
      g.lineTo(tx - 2, ty + th + 2); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,250,225,.55)';
      g.fillRect(tx + u * 0.6, ty + th * 0.16, Math.max(0, sW - u * 1.6), Math.max(1, th * 0.14));
      const d = ((t * 22 * u) % (tw + 12 * u)) - 6 * u;
      if (d < sW - 2 * u) { g.fillStyle = 'rgba(255,255,240,.75)'; g.fillRect(tx + Math.max(0, d), ty + th * 0.16, Math.min(5 * u, sW - d), Math.max(1, th * 0.14)); }
      g.fillStyle = 'rgba(90,30,6,.35)'; g.fillRect(tx, ty + th * 0.78, sW, th * 0.22);
    }
    // hunger: a biscuit from the right end, docked with holes, a bite out of its front
    if (this.hu > 0.004) {
      const bx = tx + hunX;
      const bg = g.createLinearGradient(0, ty, 0, ty + th);
      bg.addColorStop(0, this.flashH > 0.3 ? '#fff0c0' : '#f0c47a'); bg.addColorStop(1, '#a86c2c');
      g.fillStyle = bg; g.fillRect(bx, ty, tw - hunX + 2, th);
      g.fillStyle = 'rgba(110,60,20,.55)';
      for (let x = bx + u * 2.2; x < tx + tw; x += u * 3) for (const yy of [0.33, 0.7]) { g.beginPath(); g.arc(x + (yy > 0.5 ? u * 1.4 : 0), ty + th * yy, u * 0.38, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#24142a';
      for (const [yy, r] of [[0.25, 0.9], [0.62, 1.2], [0.95, 0.8]]) { g.beginPath(); g.arc(bx, ty + th * yy, r * u, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
    // injury: a linen bandage wound round the stave, blood soaking through
    if (injX < hunX - 0.5) {
      const S = GEO.stave, by = S.y * u - u * 0.5, bh = 13 * u, x0 = tx + injX, x1 = tx + hunX;
      const band = new Path2D(); band.rect(x0, by, x1 - x0, bh);
      g.save(); g.clip(band);
      g.fillStyle = this.flashI > 0.5 ? '#fff6e6' : '#efe2c8'; g.fillRect(x0, by, x1 - x0, bh);
      g.strokeStyle = 'rgba(140,110,80,.6)'; g.lineWidth = Math.max(1, u * 0.35);
      for (let x = x0 - bh; x < x1 + bh; x += u * 2.4) { g.beginPath(); g.moveTo(x, by + bh); g.lineTo(x + bh * 0.5, by); g.stroke(); }
      const bw = Math.min(x1 - x0, (this.inj < 0.06 ? 5 : this.inj < 0.14 ? 8 : 12) * u);
      const rg = g.createRadialGradient((x0 + x1) / 2, by + bh / 2, 0, (x0 + x1) / 2, by + bh / 2, bw * 0.6);
      rg.addColorStop(0, 'rgba(150,20,24,.85)'); rg.addColorStop(0.7, 'rgba(170,30,30,.45)'); rg.addColorStop(1, 'rgba(170,30,30,0)');
      g.fillStyle = rg; g.fillRect(x0, by, x1 - x0, bh);
      g.restore();
      g.strokeStyle = '#22142a'; g.lineWidth = Math.max(1, u * 0.4); g.strokeRect(x0, by, x1 - x0, bh);
    }
    this.drawFace();
    // the tummy rumbling: two cut marks shaking beside the medallion
    if (this.face.rumble > 0.1) {
      const jit = Math.sin(t * 40) * this.face.rumble * u;
      g.strokeStyle = '#fff0d2'; g.lineWidth = Math.max(1, u * 0.45);
      for (const mx of [30.5, 33.5]) { g.beginPath(); g.moveTo(mx * u + jit, (GEO.stave.y - 6) * u); g.lineTo(mx * u + jit + u, (GEO.stave.y - 3) * u); g.stroke(); }
    }
    // crumbs and drops, falling
    const dtp = Math.min(fdt, 1 / 20);
    for (let n = this.parts.length - 1; n >= 0; n--) {
      const p = this.parts[n];
      p.t = (p.t || 0) + dtp;
      if (p.t > p.life) { this.parts.splice(n, 1); continue; }
      p.vy += 60 * dtp; p.x += p.vx * dtp; p.y += p.vy * dtp;
      g.fillStyle = p.k === 'crumb' ? '#e0a860' : '#9ad0f0';
      g.beginPath(); g.arc(p.x * u, p.y * u, u * 0.55, 0, Math.PI * 2); g.fill();
    }
  }

  /** The face in its medallion: its shadow in the recess, the head (it may peek over the rim), the rim's lower half over it. */
  drawFace() {
    const hi = this.hi, g = this.ctx, f = this.face, pic = f.pic, u = hi.u;
    if (pic) {
      const fc = hi.faceCv;
      if (fc.width !== pic.w || fc.height !== pic.h) { fc.width = pic.w; fc.height = pic.h; }
      if (hi.ver !== f.version || hi.picRef !== pic) {
        hi.ver = f.version; hi.picRef = pic;
        fc.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pic.u.buffer.slice(0)), pic.w, pic.h), 0, 0);
      }
      const k = (GEO.face.w * u) / pic.w;
      const ox = GEO.face.x * u + f.bob.x * k, oy = GEO.face.y * u + f.bob.y * k, w = pic.w * k, h = pic.h * k;
      const { cx, cy } = GEO.med;
      g.save();
      const clip = new Path2D(); clip.arc(cx * u, cy * u, 11.3 * u, 0, Math.PI * 2); clip.rect(0, 0, 30 * u, cy * u);
      g.clip(clip);
      g.filter = 'brightness(0) opacity(.45)'; g.drawImage(fc, ox + u * 0.8, oy + u * 0.9, w, h); g.filter = 'none';
      g.imageSmoothingQuality = 'high';
      g.drawImage(fc, ox, oy, w, h);
      g.restore();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(hi.front, 0, 0);
    g.setTransform(hi.dpr, 0, 0, hi.dpr, 0, 0);
  }
}

/** The stave and the medallion's back, painted hi-res (u: CSS px per art px). */
function paintBack(L, u, dpr) {
  const { cv, g } = surface(L.W * u, L.H * u, dpr);
  const S = GEO.stave, c = GEO.ch, m = GEO.med;
  const st = rr(19.5 * u, (S.y - 0.5) * u, 78 * u, 12.5 * u, 4 * u, 0.4, 31);
  plate(g, st, WOOD, { x: 19.5 * u, y: (S.y - 0.5) * u, w: 78 * u, h: 12.5 * u }, 32, { bevel: 1.6, vert: false });
  const tr = new Path2D(); tr.roundRect(c.x0 * u - 2, c.y0 * u - 2, (c.x1 - c.x0 + 1) * u + 4, (c.y1 - c.y0 + 1) * u + 4, (c.y1 - c.y0 + 2) * u * 0.45);
  well(g, tr, { x: c.x0 * u, y: c.y0 * u, w: (c.x1 - c.x0 + 1) * u, h: (c.y1 - c.y0 + 1) * u }, 33);
  for (const x of [26, 93]) {
    const p = rr((x - 2) * u, (S.y - 1.2) * u, 4 * u, 14.4 * u, 1.2 * u, 0.2, x);
    plate(g, p, IRON, { x: (x - 2) * u, y: (S.y - 1.2) * u, w: 4 * u, h: 14.4 * u }, x + 1, { bevel: 1, sx: 0.8, sy: 1.4, blur: 1, ow: 1.3 });
    rivet(g, x * u, (S.y + 6) * u, 0.9 * u, { iron: true });
  }
  const disc = new Path2D(); disc.arc(m.cx * u, m.cy * u, 14.3 * u, 0, Math.PI * 2);
  plate(g, disc, IRON, { x: (m.cx - 14.3) * u, y: (m.cy - 14.3) * u, w: 28.6 * u, h: 28.6 * u }, 35, { bevel: 1.6, sy: 2.6, blur: 2.4 });
  const rec = new Path2D(); rec.arc(m.cx * u, m.cy * u, 11.3 * u, 0, Math.PI * 2);
  well(g, rec, { x: (m.cx - 11.3) * u, y: (m.cy - 11.3) * u, w: 22.6 * u, h: 22.6 * u }, 36, { lt: '#5a3658', mid: '#3a2240', dk: '#22142a', rim: 3 });
  g.save(); g.clip(rec);
  const rg = g.createRadialGradient((m.cx - 3) * u, (m.cy - 4) * u, u, m.cx * u, m.cy * u, 12 * u);
  rg.addColorStop(0, 'rgba(255,190,110,.32)'); rg.addColorStop(1, 'rgba(255,190,110,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 30 * u, 34 * u);
  g.restore();
  return cv;
}
/** The medallion's rim over the face's lower half (the head may peek out over the top). */
function paintFront(L, u, dpr) {
  const { cv, g } = surface(L.W * u, L.H * u, dpr);
  const m = GEO.med;
  const ring = new Path2D(); ring.arc(m.cx * u, m.cy * u, 14.3 * u, 0, Math.PI * 2); ring.arc(m.cx * u, m.cy * u, 11.3 * u, 0, Math.PI * 2, true);
  g.save();
  const half = new Path2D(); half.rect(0, (m.cy - 2) * u, 30 * u, 20 * u);
  g.clip(half);
  fill(g, ring, IRON, { x: (m.cx - 14.3) * u, y: (m.cy - 14.3) * u, w: 28.6 * u, h: 28.6 * u }, 37);
  bevel(g, ring, 1.5);
  outline(g, ring, 1.5);
  g.restore();
  for (const a of [0.5, 1.57, 2.64]) rivet(g, (m.cx + Math.cos(a) * 12.8) * u, (m.cy + Math.sin(a) * 12.8) * u, 1.1 * u, { iron: true });
  return cv;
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
