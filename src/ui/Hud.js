// The always-on HUD's corners (wave 22, UI agent A: remade from zero in the Forgeplate kit,
// src/ui/kit/; layout in src/ui/kit/hud.css):
//  top-left    : money (a voxel coin stack and an engraved brass counter) · the buffs under it
//                (cooking/buffs.js) · the new day drops in under them
//  top-right   : (the minimap, Radar.js) · floor & depth · (the quest card, Tracker.js)
//  bottom-right: book (B) · backpack (I; its fill and load) · menu (Esc)
//  stamina     : src/ui/Stamina.js (above the hotbar's left end)
// Nothing here covers the middle. A quiet spell dims the edges (hud-calm); anything that matters
// wakes them. API kept for the game: flyTo/flyReward, setBag, setLoad, setDepth, setBadge, pin,
// peek, wake, blackout, refresh, setMode, and the nodes pouch, packBtn, packImg, bookBtn, depth.
import { el, formatGoldFull, clamp } from '../core/util.js';
import { ITEMS } from '../data/items.js';
import { iconURL } from '../gfx/PixelArt.js';
import { StaminaBar } from './Stamina.js';
import { K, installKit } from './kit/kit.js';
import { pop, bump, drop, shake, sparks, out } from './kit/motion.js';
import { coinStack, whenReady } from './kit/vox.js';
import './kit/hud.css';

const CALM_AFTER = 9; // seconds of nothing happening before the edges settle
const apPx = () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 4) / 2;

export class Hud {
  constructor(ui) {
    this.ui = ui;
    this.game = ui.game;
    const st = this.game.state;
    installKit();
    this.goldShown = st.gold;
    this.bag = null;
    this.calmT = 0;
    this.pinned = 0;

    // ---- money: the coin stack (voxel, rendered once the renderer is up) and its brass counter
    this.goldNum = el('span', { class: 'h-gold' }); // a mechanical counter: each digit in its own sunk window
    this.setGold(formatGoldFull(st.gold));
    this.pouchImg = el('img', { class: 'pix h-coins', src: K.art('coin'), alt: '' });
    this.pouchDelta = el('span', { class: 'h-delta' });
    this.pouch = el('div', { class: 'pouch h-money', title: 'Gold' }, [
      this.pouchImg, K.chip([this.goldNum], 'brass'), this.pouchDelta,
    ]);
    whenReady(() => { const u = coinStack(Math.round(40 * apPx() * Math.min(3, window.devicePixelRatio || 1))); if (u) this.pouchImg.src = u; });
    this.tl = el('div', { class: 'hud-tl' }, [this.pouch]);

    // ---- floor & depth (top right, under the minimap)
    this.depthTxt = el('div', { class: 'depth-txt' });
    this.depth = el('div', { class: 'depth' }, [K.chip([K.icon('stairs'), this.depthTxt])]);
    this.tr = el('div', { class: 'hud-tr' }, [this.depth]);

    // ---- book · backpack · menu (bottom right)
    this.news = el('img', { class: 'pix h-news', src: K.art('spark'), alt: '', hidden: true });
    this.bookBtn = K.btn({ icon: 'book', key: 'B', title: 'Book (B)', cls: 'h-btn pack-book', onClick: () => { if (this.ui.openBook) this.ui.openBook(); else this.ui.openIndex(); } });
    this.bookBtn.append(this.news);
    this.packImg = K.icon('pack');
    this.packTag = K.badge('', 'h-btn-n');
    this.packTag.hidden = true;
    this.loadBar = K.bar({ v: 0, cls: 'h-load pack-load' });
    this.loadBar.el.hidden = true;
    this.loadTxt = el('span', { class: 'h-load-t' });
    this.packBtn = K.btn({ icon: this.packImg, key: 'I', title: 'Backpack (I)', cls: 'h-btn pack-bag', onClick: () => this.ui.openInventory() });
    this.packBtn.append(this.packTag, this.loadBar.el);
    this.menuBtn = K.btn({ icon: 'menu', key: 'Esc', title: 'Menu (Esc)', cls: 'h-btn journal-btn', onClick: () => this.ui.openMenu() });
    this.pack = this.packBtn; // (old name)
    this.btns = el('div', { class: 'h-btns hud-tr-btns' }, [this.bookBtn, this.packBtn, this.menuBtn]);
    this.packBtn.addEventListener('pointerenter', () => this.peek());

    // ---- the new day
    this.cal = el('div', { class: 'cal', hidden: true });

    ui.hud.append(this.tl, this.tr, this.btns, this.cal);
    this.stam = new StaminaBar(this);

    st.on('gold', (e) => { this.wake(); this.onGold(e); });
    st.on('energy', (e) => { if (e && (e.injury || e.fed || e.mend || Math.abs(e.delta || 0) > 2.5)) this.wake(); this.stam.onEnergy(e); });
    st.on('day', (e) => this.onDay(e));
    st.on('items', () => this.wake(4));
    addEventListener('keydown', (e) => { if (/^(Digit[1-9]|Tab|KeyI|KeyB|KeyQ|KeyJ)$/.test(e.code)) this.wake(); }, { passive: true });
    addEventListener('wheel', () => this.wake(), { passive: true });
    addEventListener('pointermove', () => { if (!this.game.input?.pointerLocked) this.wake(2); }, { passive: true });
    st.on('load', () => this.refresh());
    this.refresh();
  }

  refresh() {
    const st = this.game.state;
    this.goldShown = st.gold;
    this.setGold(formatGoldFull(st.gold));
  }

  setMode(mode) {
    if (mode !== 'mine' && mode !== 'deep') { this.setBag(null); this.setDepth(null); }
    if (mode === 'none') { clearTimeout(this.calTimer); this.cal.hidden = true; }
    this.stam.setMode(mode);
  }
  /** Out of stamina: the eyes close; cb runs once it's black (the next scene opens them). */
  blackout(cb) { this.stam.blackout(cb); }

  /** Show stamina for a moment (reaching for the pack). */
  peek(t = 2.2) { this.stam.peek(t); }
  showPouch() { this.wake(2); }
  pin(on) { this.pinned = Math.max(0, this.pinned + (on ? 1 : -1)); this.pouch.classList.toggle('pinned', this.pinned > 0); if (on) this.wake(1); }

  // ------------------------------------------------------------ gold
  onGold(e) {
    const d = (e && e.delta) || 0;
    if (!d) return;
    const pd = this.pouchDelta;
    pd.textContent = (d > 0 ? '+' : '−') + formatGoldFull(Math.abs(d));
    pd.className = 'h-delta ' + (d > 0 ? 'up' : 'down');
    void pd.offsetWidth;
    pd.classList.add('go');
    this.pouch.classList.toggle('up', d > 0);
    clearTimeout(this._upT);
    this._upT = setTimeout(() => this.pouch.classList.remove('up'), 700);
    bump(this.pouchImg, d > 0 ? 0.16 : 0.1);
    if (d > 0 && d >= 50) sparks(this.pouchImg, Math.min(6, 2 + Math.round(Math.log10(d))));
    if (d < 0) shake(this.pouch, 2);
  }

  // ------------------------------------------------------------ rewards fly home
  /**
   * A reward is a thing: its picture pops up mid-screen and arcs into the backpack button ('pack')
   * or the coin stack ('pouch'), which takes it with a gulp. n: copies; from: {x, y} page px.
   */
  flyTo(target, src, { n = 1, from = null, delay = 0 } = {}) {
    if (!src || this.ui.hudMode === 'none') return;
    this.wake(3);
    const dest = target === 'pouch' ? this.pouchImg : this.packBtn;
    const copies = Math.max(1, Math.min(target === 'pouch' ? 6 : 3, n));
    const ap = apPx(), size = Math.round((target === 'pouch' ? 12 : 24) * ap);
    for (let k = 0; k < copies; k++) {
      setTimeout(() => {
        const r = dest.getBoundingClientRect();
        const x1 = r.left + r.width / 2, y1 = r.top + r.height * 0.45;
        const x0 = (from?.x ?? innerWidth / 2) + (k - (copies - 1) / 2) * 14, y0 = (from?.y ?? innerHeight * 0.42) + (k % 2) * 6;
        const mx = (x0 + x1) / 2 + (x1 > x0 ? -40 : 40), my = Math.min(y0, y1) - 70 - Math.random() * 30;
        const img = el('img', { class: 'pix fly-reward', src, alt: '', style: `width:${size}px;height:${size}px` });
        this.ui.hud.append(img);
        const tf = (x, y, s) => `translate(${Math.round(x - size / 2)}px, ${Math.round(y - size / 2)}px) scale(${s})`;
        const a = img.animate([
          { transform: tf(x0, y0 + 16, 0.3), opacity: 0 },
          { transform: tf(x0, y0, 1.15), opacity: 1, offset: 0.16 },
          { transform: tf(x0, y0 - 4, 1), opacity: 1, offset: 0.3 },
          { transform: tf(mx, my, 0.9), opacity: 1, offset: 0.62 },
          { transform: tf(x1, y1, 0.45), opacity: 1 },
        ], { duration: 720, easing: 'cubic-bezier(.4, 0, .8, .6)', fill: 'forwards' });
        a.onfinish = () => {
          img.remove();
          const au = this.game.audio;
          if (target === 'pouch') { au.play('coins', { vol: 0.32 }); bump(this.pouchImg, 0.2); }
          else { au.play('pickup', { vol: 0.4 }); this.gulp(); }
        };
      }, delay + k * 110);
    }
  }
  gulp() { const b = this.packBtn; b.classList.remove('gulp'); void b.offsetWidth; b.classList.add('gulp'); }

  /** A reward ({ gold, items }) as things flying home: coins to the stack, items to the backpack. */
  flyReward(r, delay = 0) {
    if (!r) return;
    let d = delay;
    if (r.gold) { this.flyTo('pouch', K.art('coin'), { n: Math.round(Math.min(6, 1 + Math.log10(r.gold + 1) * 1.6)), delay: d }); d += 260; }
    for (const [id, n] of Object.entries(r.items || {}).slice(0, 4)) { if (ITEMS[id]) { this.flyTo('pack', iconURL(id), { n: Math.min(3, n || 1), delay: d }); d += 240; } }
  }

  // ------------------------------------------------------------ the new day
  onDay(e) {
    clearTimeout(this.calTimer);
    const day = e && e.day ? e.day : this.game.state.data.day;
    this.calTimer = setTimeout(() => this.showDay(day), 1600);
  }
  flipCalendar(day) { this.showDay(day); }
  showDay(day) {
    if (this.ui.hudMode === 'none') return;
    const cal = this.cal;
    cal.replaceChildren(K.chip([K.icon('quest'), el('span', { class: 'h-day' }, [el('small', {}, 'Day'), String(day)])]));
    cal.className = 'cal';
    cal.hidden = false;
    drop(cal.firstChild, 12);
    this.game.audio.play?.('page');
    clearTimeout(this._cal2); clearTimeout(this._cal3);
    this._cal2 = setTimeout(() => cal.classList.add('out'), 3400);
    this._cal3 = setTimeout(() => { cal.hidden = true; }, 3700);
  }

  // ------------------------------------------------------------ depth & bag (underground)
  setDepth(html) {
    if (!html) { this._depthHtml = null; this.depth.classList.remove('show'); return; }
    let h = String(html).replace(/<\/b>\s*<br\s*\/?>/i, '</b>');
    const m = /Bag\s+(\d+)\s*\/\s*(\d+)/i.exec(h);
    if (m) {
      if (!this.explicitBag) this.setBag(+m[1], +m[2], true);
      h = h.replace(/(<br\s*\/?>)?\s*Bag\s+\d+\s*\/\s*\d+/i, '');
    }
    // "Mine entrance<br>-3 m<br>Rootsoil" → the place on top, the rest on one line under it
    h = h.replace(/<br\s*\/?>/gi, ' · ').replace(/^\s*·\s*|\s*·\s*$/g, '');
    if (!/<b>/i.test(h)) { const parts = h.split(' · '); h = `<b>${parts[0]}</b>${parts.slice(1).join(' · ')}`; }
    if (h === this._depthHtml) return;
    const first = this._depthHtml == null;
    this._depthHtml = h;
    this.depthTxt.innerHTML = h;
    this.depth.classList.add('show');
    if (!first) { this.depth.classList.remove('drop'); void this.depth.offsetWidth; this.depth.classList.add('drop'); this.wake(1); }
  }
  setBag(n, cap, fromDepth = false) {
    if (n === null || n === undefined) {
      this.bag = null;
      this.explicitBag = false;
      this.packTag.hidden = true;
      this.packBtn.classList.remove('full');
      return;
    }
    if (!fromDepth) this.explicitBag = true;
    cap = Math.max(1, cap || 1);
    const prev = this.bag;
    this.bag = { n, cap };
    const full = n >= cap;
    this.packBtn.classList.toggle('full', full);
    this.packTag.textContent = full ? 'FULL' : `${n}/${cap}`;
    if (!prev || prev.n !== n || prev.cap !== cap) {
      this.wake(3);
      if (prev && n > prev.n) this.gulp();
      if (prev || n > 0) { this.packTag._kOut?.cancel(); this.packTag.hidden = false; if (!prev) pop(this.packTag); else bump(this.packTag, 0.15); this.packTagT = 2.6; }
      if (full && !(prev && prev.n >= prev.cap)) shake(this.packBtn, 3);
    }
  }

  /** The pack's weight (core/weight.js loadState) or null to hide the gauge. */
  setLoad(L) {
    if (!L) { this.loadBar.el.hidden = true; this.load = null; return; }
    this.loadBar.el.hidden = false;
    this.loadBar.set(clamp(L.r, 0, 1));
    this.loadBar.el.className = 'k-bar h-load pack-load ' + L.tier;
    this.packBtn.title = `Backpack (I) · ${L.kg.toFixed(1)} of ${L.carry.toFixed(0)} kg`;
    this.load = L;
  }

  setBadge(on) {
    this.news.hidden = !on;
    this.bookBtn.classList.toggle('news', !!on);
    if (on) { pop(this.news); bump(this.bookBtn, 0.12); }
  }

  /** Bring the dimmed edges back (they settle again after `t` more quiet seconds than usual). */
  wake(t = 0) {
    this.calmT = Math.min(this.calmT, -t);
    if (this.calm) { this.calm = false; this.ui.root.classList.remove('hud-calm'); }
  }

  /** The counter's text: digits in windows, separators between; a changed digit rolls up into place. */
  setGold(t) {
    if (t === this._gt) return;
    const old = this._gt || '';
    this._gt = t;
    const shape = (x) => x.replace(/\d/g, '9');
    if (shape(old) !== shape(t)) {
      this.goldNum.textContent = '';
      for (const ch of t) this.goldNum.append(/\d/.test(ch) ? el('span', { class: 'k-win h-dig' }, ch) : el('i', { class: 'h-sep' }, ch));
      return;
    }
    const kids = this.goldNum.children;
    for (let i = 0; i < t.length; i++) {
      const n = kids[i];
      if (n && n.textContent !== t[i]) { n.textContent = t[i]; n.classList.remove('roll'); void n.offsetWidth; n.classList.add('roll'); }
    }
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    const st = this.game.state;
    const busy = this.ui.isPanelOpen() || this.ui.hudMode === 'none' || (this.ui.tracker && this.ui.tracker.idleT < 1);
    if (busy) this.wake();
    else if ((this.calmT += dt) > CALM_AFTER && !this.calm) { this.calm = true; this.ui.root.classList.add('hud-calm'); }
    // the counter rolls to the sum
    const target = st.gold, diff = target - this.goldShown;
    if (diff !== 0) {
      if (Math.abs(diff) < 1) this.goldShown = target;
      else this.goldShown += diff * (1 - Math.exp(-dt * 9)) + Math.sign(diff) * Math.min(Math.abs(diff), 80 * dt);
      this.setGold(formatGoldFull(Math.round(this.goldShown)));
    }
    if (this.packTagT > 0 && !(this.bag && this.bag.n >= this.bag.cap)) { this.packTagT -= dt; if (this.packTagT <= 0) out(this.packTag).then(() => { if (this.packTagT <= 0) this.packTag.hidden = true; }); }
    this.stam.update(dt);
  }
}
