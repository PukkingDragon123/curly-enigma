// The interface, layered over the pixel canvas. Almost nothing sits on screen: the coin pouch,
// lantern and charms drop in when they change, the backpack (with the Index Book peeking out)
// waits in a corner, the tool belt tucks itself away. Big things open as real objects: the
// leather backpack, the Index Book, shop counters and the pause journal.
import { el, clamp } from '../core/util.js';
import { touchWanted } from '../core/platform.js';
import { iconURL, specURL, weaponIconURL } from '../gfx/PixelArt.js';
import { itemVox } from './itemVox.js'; // items as 3D voxel art in toasts and discovery cards
import { critterIconURL } from '../gfx/critters32.js';
import { ITEMS } from '../data/items.js';
import { milestoneText } from '../data/upgrades.js';
import { indexName } from '../core/State.js';
import { installArt, cssUrl } from './uiArt.js';
import { SPR } from './uiSprites.js';
import { HS } from './hudSprites.js'; // (wave 20: the toast's wax seal, hand-drawn)
import { Hud } from './Hud.js';
import { Belt } from './Belt.js';
import { openBackpack } from './Backpack.js';
import { openJournal, openBook } from './Journal.js';
import { openPauseMenu } from './PauseMenu.js';
import { qColor } from './common.js';
import { Radar } from './Radar.js';
import { Crosshair } from './Crosshair.js';
import { Tracker } from './Tracker.js';
import { Tutor } from './Tutor.js';
import { Convo } from './Convo.js'; // cutscene talk (game.convo)
import { Onboard } from './Onboard.js'; // the cinematic tutorial's layer (prompts, letterbox, tutorial UI level)
import { installSkillFeedback, openSkills } from './SkillTree.js';
import { BuffStrip } from '../cooking/buffs.js';
import { floatText3D } from '../gfx/text3d.js'; // floating words as voxel text in the world
import { floatIn, leave, bits } from './floatType.js'; // boxless floating text (toasts, notices, prompts, speech)
import { keepClear } from './uiSolid.js'; // ...which slides out from under panels and HUD widgets
import { PickupFeed } from './pickupFeed.js'; // (wave 22) what you just picked up, with counts
import './hud.css';
import './backpack.css';
import './book.css';
import './shop.css';
import './touch.css';
import './deep.css';

export const COIN = () => specURL('ui:coin', { k: 'coin' });
export const BOLT = () => specURL('ui:bolt', { k: 'bolt' });
export const BOOK = () => specURL('ui:book', { k: 'book' });
export const HEART = () => specURL('ui:heart', { k: 'heart' });

export { qColor };

// the lift layers (another part builds it): M and the radar open it once it exists
const LAYER_MODS = import.meta.glob('../fps/liftLayers.js');
const SEAL_FOR = { good: 'green', warn: 'amber', bad: 'red' };
/** The bits a toast's words scatter into, by kind (good news: green and gold sparkles). */
// (wave 20: the bits are master-palette colours, src/ui/palette.js)
const TOAST_BITS = { good: ['#fff0d2', '#c2d872', '#ecc650', '#8cac48'], warn: ['#fff0d2', '#f2b47e', '#f28e2e'], bad: ['#f2b47e', '#d4788a', '#d4561e'], '': ['#fff0d2', '#f2dcae', '#ecc650'] };
const GOLD_BITS = ['#fff0d2', '#f8e49a', '#ecc650', '#c8962a'];
/** Things you can press: they press in with a soft latch click on the way down (ui3). */
const PRESSABLE = '.btn, .sh-tab, .ug-tab, .stamp-btn, .tk-note, .cv-opt, .nb-note, .sd-pack, .sh-good, .qt-roll';
/** (wave 10, quick and bouncy) Things that squash as you press them and spring back with an overshoot
 *  on release. Done with the Web Animations API on the separate `scale` property, so it stacks on each
 *  element's own transform / hover / CSS animation without touching them. */
const BOUNCY = PRESSABLE + ', .fg-stampbtn, .sm-chip, .ck-plank-btn, .bk-q, .ib-entry, .ib-tab, .ug-buy, .sh-buy, .panel .close, .bp-book, .pack-book, .loop, .sk-node, .tm-tab';
const SQUASH = [{ scale: '1' }, { scale: '1.05 .9' }];
const SPRING = [{ scale: '1.05 .9' }, { scale: '.96 1.06', offset: 0.38 }, { scale: '1.015 .99', offset: 0.7 }, { scale: '1' }];

/** '<kbd>E</kbd>' text → KeyboardEvent.code, for tapping prompts on touch screens. */
function keyCode(label) {
  const t = String(label || '').trim();
  if (/^[A-Za-z]$/.test(t)) return 'Key' + t.toUpperCase();
  if (/^[0-9]$/.test(t)) return 'Digit' + t;
  const map = { space: 'Space', enter: 'Enter', esc: 'Escape', escape: 'Escape', tab: 'Tab', shift: 'ShiftLeft', '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown' };
  return map[t.toLowerCase()] || null;
}

export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.panelStack = [];
    this.bubbles = new Map();
    this.hudMode = 'none';
    this.focus = false;
    installArt();
    const rs = document.documentElement.style;
    const css = { coin: SPR.coin(), sealX: SPR.seal('red', 'x'), sealCheck: SPR.seal('green', 'check'), sealStar: SPR.seal('amber', 'star'), tackRed: SPR.tack(0xc23c2c), coins: SPR.coins(), buckle: SPR.buckle(), beltTip: SPR.beltTip(), tap: SPR.tap(), knob: SPR.knob(), chain: SPR.chain(), twine: SPR.twine(), stampHandle: SPR.stampHandle(), sayTail: SPR.sayTail() };
    for (const [k, v] of Object.entries(css)) rs.setProperty('--a-' + k, cssUrl(v));

    // touch devices: tap glyphs instead of key caps, bigger targets
    rs.setProperty('--a-tackGreen', cssUrl(SPR.tack(0x5a9a3a)));
    rs.setProperty('--a-tackGold', cssUrl(SPR.tack(0xd9901e)));
    rs.setProperty('--a-tackBlue', cssUrl(SPR.tack(0x3f7ec8)));

    // (PC only: the touch controls are kept but off unless asked for, src/core/platform.js)
    if (touchWanted()) {
      document.documentElement.classList.add('is-touch');
      window.addEventListener('touchstart', () => document.documentElement.classList.add('is-touch'), { once: true, passive: true });
    }

    this.root.dataset.hud = 'none';
    // (ui3) whatever you press presses in (CSS) with a soft latch click on the way down
    this.root.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const bb = e.target.closest?.(BOUNCY);
      if (bb && !bb.disabled && bb.animate) { this._squash?.cancel(); this._squashEl = bb; try { this._squash = bb.animate(SQUASH, { duration: 60, easing: 'ease-out', fill: 'forwards' }); } catch { this._squash = null; } }
      const b = e.target.closest?.(PRESSABLE);
      if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
      this.game.audio.play('click', { vol: 0.2, pitch: 1.35 });
    }, true);
    const spring = () => {
      const bb = this._squashEl;
      if (!bb) return;
      this._squashEl = null;
      this._squash?.cancel(); this._squash = null;
      try { bb.animate(SPRING, { duration: 230, easing: 'ease-out' }); } catch { /* old engines: no spring */ }
    };
    window.addEventListener('pointerup', spring, true);
    window.addEventListener('pointercancel', spring, true);
    this.world = el('div', { class: 'world-layer' });
    this.hud = el('div', { class: 'hud' });
    this.overlay = el('div', { class: 'overlay' });
    this.root.append(this.world, this.hud, this.overlay);
    this.pickups = new PickupFeed(this.hud);

    this.status = new Hud(this);
    this.tl = this.status.tl;
    this.tr = this.status.tr;
    this.toasts = el('div', { class: 'toasts' });
    this.promptIn = el('div', { class: 'prompt-in', role: 'button', onclick: () => this.tapPrompt() });
    this.promptEl = el('div', { class: 'prompt', hidden: true }, [this.promptIn]);
    this.hintEl = el('div', { class: 'hint-keys', hidden: true });
    this.hud.append(this.toasts, this.promptEl, this.hintEl);
    this.belt = new Belt(this);
    this.hotbarEl = this.belt.el;

    // first person ('deep'): radar, crosshair, and "click to look around" while the mouse is free
    this.radar = new Radar(this);
    this.tracker = new Tracker(this); // the objective strip (quests part)
    this.crosshair = new Crosshair(this);
    // (wave 9) a floating prompt, no card: the words arrive whenever it shows (CSS animations restart)
    const lookB = el('b');
    this.lookCatch = el('div', { class: 'look-catch', 'aria-label': 'Click to look around', title: 'Esc frees the mouse' }, [
      el('div', { class: 'look-card' }, [
        el('img', { class: 'pix', src: HS.mouse(), alt: '' }),
        el('div', {}, [lookB]),
      ]),
    ]);
    floatIn(lookB, 'Click to look around', { delay: 0.1, stagger: 0.025, max: 0.5 });
    this.lookCatch.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.game.audio.init?.();
      this.game.input.lockPointer();
    });
    this.root.insertBefore(this.lookCatch, this.hud);
    // Old Star's speech card (src/ui/Tutor.js): ui.tutor.say(html, { mood, key, wait }), ui.tutor.hide()
    // the tutorial's layer (src/ui/Onboard.js): made before the tutor so its hold-to-skip keys come first
    this.onboard = new Onboard(this);
    this.tutor = new Tutor(this);
    // cutscene talk: NPC lines zoom in on the speaker, words float by their head (src/ui/Convo.js)
    this.convo = new Convo(this);
    // food buffs: a strip of dish icons with timers in the top-left cluster (cooking part, src/cooking/buffs.js)
    try { this.buffs = new BuffStrip(this); } catch (e) { console.warn('buff strip failed', e); }
    this._lockLostAt = -1e9;
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === game.canvas;
      this.root.classList.toggle('locked', locked);
      if (locked) this.root.classList.remove('lock-failed');
      if (!locked && !this._unlocking) this._lockLostAt = performance.now();
      this._unlocking = false;
    });
    document.addEventListener('pointerlockerror', () => {
      // no pointer lock here (embedded page, old browser): let clicks reach the game, look with a
      // right-drag. Input retries without raw movement first, so only give up if that fails too.
      clearTimeout(this._lockFailT);
      this._lockFailT = setTimeout(() => { if (!document.pointerLockElement) this.root.classList.add('lock-failed'); }, 500);
    });
    window.addEventListener('pointermove', (e) => {
      if (this.hudMode === 'deep' && this.root.classList.contains('lock-failed') && (e.buttons & 2)) {
        this.game.input.look.dx += e.movementX || 0;
        this.game.input.look.dy += e.movementY || 0;
      }
    });
    // M: the lift layers (see openSurvey; the hand-drawn map is gone)
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat || this.hudMode === 'none') return;
      if (this.panelStack.length || game.transitioning || game.scene?.allowMenus === false) return;
      this.openSurvey();
    });

    const st = game.state;
    st.on('discover', (e) => this.discoverCard(e));
    installSkillFeedback(this); // skill XP ribbon, level-up notes, nudges (src/ui/SkillTree.js)
    // milestones reached outside the mine (in the mine the explosives perks announce them)
    st.on('milestone', () => {
      if (game.sceneName === 'deep') return;
      for (const m of st.takeMilestones()) { this.toast(`<b>${m.name}</b>`, { kind: 'good' }); this.status.flyReward(m.reward, 300); } // (wave 18: the reward flies home)
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.panelStack.length) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const top = this.panelStack[this.panelStack.length - 1];
        if (top && top.onEscape && top.onEscape()) return;
        this.closePanel();
      }
    }, true);
  }

  // ------------------------------------------------------------ HUD
  setHudMode(mode) {
    this.hudMode = mode;
    this.root.dataset.hud = mode;
    if (mode !== 'deep') { this.crosshair.set(null); this.releasePointer(); }
    if (mode === 'none') { this.setHotbar(null); this.setPrompt(null); this.setHints(null); }
    this.status.setMode(mode);
  }
  refreshHud() { this.status.refresh(); }

  /**
   * Mine face close-up: hide nearly all chrome; the belt shrinks to the tool in hand.
   * opts.onBack: called by the touch "back" button (without it, the button taps KeyS, i.e. step back).
   */
  setFocusMode(on, opts = {}) {
    this.focus = !!on;
    this.focusBack = this.focus ? opts.onBack || null : null;
    this.root.classList.toggle('focus', this.focus);
    if (this.focus) this.belt.collapse();
    else this.belt.expand();
  }

  /** Touch screens: hide (false) or restore (true) the joystick and buttons, e.g. during a cutscene. */
  setTouchControls(on) { this.root.classList.toggle('no-touch', on === false); }
  /** The tutorial UI level (src/ui/Onboard.js TUT): which HUD pieces have been introduced. opts: { force, reveal }. */
  setTutorialLevel(n, opts) { return this.onboard?.setLevel(n, opts); }
  /** Has a new game's tutorial introduced this yet (src/ui/Onboard.js UNLOCKS)? Old saves: everything. */
  isUnlocked(id) { return this.onboard ? this.onboard.isUnlocked(id) : true; }
  /** Let a system in (an id from UNLOCKS, or a list): its HUD pieces fade up, its keys and buttons work. */
  unlock(id, opts) { return this.onboard?.unlock(id, opts); }
  /** The big first-person touch button: an icon URL, null (the pickaxe) or false (hidden). Reset on every scene change. */
  setActionIcon(src) { this.actionIcon = src; this._applyActionIcon?.(src); }

  /**
   * First-person radar. provider() → { x, y, z, heading, range, explored: { size, cell, data, ox?, oz? },
   * markers: [{ kind, x, y, z, label, color, r? }] }, called ~10×/s while hud = 'deep'.
   * The survey map calls provider({ survey: true, y }) for other depth layers (it may ignore the args).
   * opts.heading: optional () => yaw, read every frame for a perfectly smooth turn.
   */
  setRadar(provider, opts = {}) { this.radar.set(provider, opts); }

  /** First-person crosshair: { visible, kind: 'none'|'rock'|'ore'|'enemy'|'use', label, progress } or null. */
  setCrosshair(o) { this.crosshair.set(o); }

  /**
   * M, or a tap on the radar: the lift layers (src/fps/liftLayers.js, openLayers(game)) once that
   * module exists; until then nothing. (The hand-drawn map chapter of the book was removed.)
   */
  openSurvey() {
    if (!this.isUnlocked('layers')) return null; // [unlock guard]
    const load = LAYER_MODS['../fps/liftLayers.js'];
    if (!load) return null;
    return load().then((m) => {
      const open = m.openLayers || m.openLiftLayers || m.default;
      return typeof open === 'function' ? open(this.game) : null;
    }).catch((e) => { console.warn('lift layers failed', e); return null; });
  }

  /** The book (src/ui/Journal.js): tab 'quests' | 'skills' | 'index' | 'lore' ('notes' = lore; an old 'map' opens the quests). */
  openBook(tab, opts) { return this.isUnlocked('book') ? openBook(this.game, tab, opts) : null; } // [unlock guard]

  /** Give the mouse back (panels, scene changes) without counting it as the player's Esc. */
  releasePointer() {
    if (!this.game.input.pointerLocked && !document.pointerLockElement) return;
    this._unlocking = true;
    this.game.input.unlockPointer();
  }

  /** Backpack fill for this trip (shown on the backpack itself). setBag(null) clears it. */
  setBag(n, cap) { this.status.setBag(n, cap); }
  /** The pack's weight gauge (the mine): a core/weight.js load, or null. */
  setLoad(L) { this.status.setLoad?.(L); }

  setDepth(html) { this.status.setDepth(html); }

  setHints(html) {
    if (!html) { this.hintEl.hidden = true; this._hints = null; return; }
    if (this._hints === html) return;
    this._hints = html;
    this.hintEl.hidden = false;
    this.hintEl.innerHTML = html;
    this.wakeHints();
  }

  /** (wave 12: less text) the key legend shows when it changes, then rests out of sight; F1, ? or
   *  hovering it brings it back for a while. */
  wakeHints(ms = 6500) {
    if (!this._hintKeys) {
      this._hintKeys = (e) => { if (e.code === 'F1' || e.key === '?') { if (e.code === 'F1') e.preventDefault(); this.wakeHints(); } };
      window.addEventListener('keydown', this._hintKeys);
      this.hintEl.addEventListener('pointerenter', () => this.wakeHints());
    }
    this.hintEl.classList.remove('rest');
    clearTimeout(this._hintRest);
    this._hintRest = setTimeout(() => this.hintEl.classList.add('rest'), ms);
  }

  /** Per-frame tick (gold count-up, belt, buff expiry). */
  update(dt) {
    // HUD timers follow the wall clock (the game's dt is capped on slow frames)
    const now = performance.now();
    const rdt = this._lastT ? Math.min(0.25, Math.max(0, (now - this._lastT) / 1000)) : dt;
    this._lastT = now;
    this.status.update(rdt);
    this.belt.update(rdt);
    this.radar.update(rdt);
    this.tracker.update(rdt);
    this.tutor?.update(rdt);
    this.convo?.update(rdt);
    this.onboard?.update(rdt);
    this.buffs?.update(rdt);
    this._buffTimer = (this._buffTimer || 0) + dt;
    if (this._buffTimer > 5) { this._buffTimer = 0; this.game.state.tickBuffs(); }
  }

  // ------------------------------------------------------------ toasts / popups
  /**
   * A toast (wave 9): words floating down from the top, no tag behind them: the item spinning in
   * in 3D (or the kind's seal) beside them, the letters arriving in a quick run; good news sparkles;
   * after `dur` ms the words scatter into voxel bits.
   */
  /**
   * A short floating line (wave 18: one at a time). Lines queue and show one after another, briefly;
   * the same line already up or waiting isn't repeated, a newer line with the same picture replaces
   * the waiting one, at most three wait, and a 'bad' one cuts the current line short. Returns the
   * line's node at once (shown when its turn comes).
   */
  /** (wave 22) A find reached the pack: the pickup feed (src/ui/pickupFeed.js). */
  pickup(id, n = 1, o = {}) { this.pickups?.add(id, n, o); }

  toast(text, { icon, kind = '', dur = 2600 } = {}) {
    const key = String(text) + '|' + kind;
    const q = (this._toastQ ||= []);
    if (this._toastNow?.key === key) return this._toastNow.el;
    const same = q.find((x) => x.key === key);
    if (same) return same.el;
    const color = SEAL_FOR[kind] || 'brown';
    const words = el('span', { class: 'toast-text' });
    const seal = el('img', { class: 'pix toast-seal', src: HS.seal(color, kind === 'good' ? 'check' : kind === 'bad' ? 'x' : 'ring'), alt: '' });
    const t = el('div', { class: 'toast ft-toast ' + kind, role: 'status' }, [
      icon ? itemVox.img(icon, 'pix toast-icon', { pop: true, game: this.game }) : seal, // (an item's icon comes in 3D, with a little turn)
      words,
      icon && kind ? seal : null,
    ]);
    const item = { key, el: t, words, text, kind, icon, dur: clamp(dur, 1500, 3000) };
    const twin = icon ? q.findIndex((x) => x.icon === icon && x.kind === kind) : -1;
    if (twin >= 0) q[twin] = item; else q.push(item);
    while (q.length > 3) { const i = q.findIndex((x) => x.kind !== 'bad'); q.splice(i >= 0 ? i : 0, 1); }
    if (kind === 'bad' && this._toastNow && this._toastNow.kind !== 'bad') { clearTimeout(this._toastNow.timer); this._toastNow.out(); }
    this._pumpToast();
    return t;
  }

  _pumpToast() {
    if (this._toastNow || !this._toastQ?.length) return;
    const it = this._toastQ.shift();
    this._toastNow = it;
    const t = it.el, words = it.words, kind = it.kind;
    this.toasts.append(t);
    floatIn(words, it.text, { delay: 0.08, stagger: 0.016, max: 0.5 });
    keepClear(t, { wrap: true });
    const colors = TOAST_BITS[kind] || TOAST_BITS[''];
    if (kind === 'good') setTimeout(() => { if (t.isConnected && !t.classList.contains('out')) bits(words, { colors, n: 12, rise: 20, spread: 30, sample: 10 }); }, 520);
    while (this.toasts.children.length > 4) this.toasts.firstChild.remove();
    it.out = () => {
      if (this._toastNow !== it) return;
      this._toastNow = null;
      t.classList.add('out'); leave(words, { colors }); setTimeout(() => t.remove(), 900);
      setTimeout(() => this._pumpToast(), 280);
    };
    it.timer = setTimeout(it.out, it.dur + (this._toastQ.length ? 0 : 300));
  }

  discoverCard(e) {
    if (!this.isUnlocked('book')) return; // [unlock guard] (no Index Book yet: found quietly)
    this._discQ = this._discQ || [];
    this._discQ.push(e);
    if (!this._discBusy) this._nextDiscover();
  }

  _nextDiscover() {
    if (!this._discQ.length) { this._discBusy = false; return; }
    // cards flip out of the book in the corner: wait until the backpack/shop/book is put away
    if (this.panelStack.length) { this._discBusy = true; setTimeout(() => this._nextDiscover(), 350); return; }
    const e = this._discQ.shift();
    this._discBusy = true;
    this._showDiscover(e);
    setTimeout(() => this._nextDiscover(), this._discQ.length > 3 ? 650 : 1300);
  }

  /**
   * A discovery (wave 9: floating, no card): the find's picture spins out of nowhere with a burst of
   * gold voxel sparkles and a slow shaft of light behind it, its kind in small caps over its name in
   * the script hand, a flourish drawn out under it; a voxel "NEW!" pops up in the world beside it
   * (text3d); then the words scatter into bits.
   */
  _showDiscover({ cat, id, name }) {
    const icon = this.indexIcon(cat, id);
    const label = { mineral: 'New mineral', gem: 'New gem', plant: 'New plant', critter: 'New creature', weapon: 'New weapon', recipe: 'New recipe', mechanic: 'Learned' }[cat] || 'Discovered';
    const pic = el('div', { class: 'ft-disc-pic' }, [el('img', { class: 'pix', src: icon, alt: '' })]);
    const kindEl = el('small'), nameEl = el('b');
    const words = el('div', { class: 'ft-disc-t' }, [kindEl, nameEl, el('i', { class: 'ft-disc-rule' })]);
    const card = el('div', { class: 'ft-disc', role: 'status', 'aria-label': `${label}: ${name}` }, [pic, words]);
    this.hud.append(card);
    keepClear(card, { prefer: 'y' });
    floatIn(kindEl, label, { delay: 0.25, stagger: 0.03, max: 0.4 });
    floatIn(nameEl, name, { delay: 0.4, stagger: 0.045, max: 0.7 });
    setTimeout(() => { if (card.isConnected) bits(pic, { from: 'rect', n: 16, colors: GOLD_BITS, rise: 30, spread: 36, life: 0.9 }); }, 360);
    // a voxel word in the world by it (only where there is a 3D view), for real finds only (a learned
    // mechanic's card says so already) and at most one at a time: a burst of finds gets one NEW!
    const now = performance.now();
    const wantNew = false && cat !== 'mechanic' && now - (this._newAt || -1e9) > 4000; // (wave 22: the card says NEW already)
    if (wantNew) this._newAt = now;
    if (wantNew) setTimeout(() => {
      if (!card.isConnected || this.panelStack.length) return;
      const r = pic.getBoundingClientRect();
      if (r.width) floatText3D(this.game, 'NEW!', r.left + r.width / 2 - r.width * 1.4, r.top + r.height * 0.4, '#ffd76a', 0.55);
    }, 420);
    this.status.setBadge(true);
    this.game.audio.play('discover');
    const gone = (c) => { c.classList.add('out'); leave(c.querySelector('.ft-disc-t'), { colors: GOLD_BITS }); setTimeout(() => c.remove(), 900); };
    const live = [...this.hud.querySelectorAll('.ft-disc:not(.out)')];
    const max = window.innerWidth < 640 || window.innerHeight < 420 ? 1 : 3;
    while (live.length > max) gone(live.shift());
    live.forEach((c, i) => { c.style.marginTop = `calc(var(--px) * ${(live.length - 1 - i) * 26})`; });
    setTimeout(() => gone(card), 3400);
  }

  indexIcon(cat, id) {
    if (cat === 'mechanic') return BOOK();
    if (cat === 'critter') return creatureIconURL(id);
    if (cat === 'weapon') return itemVox.weapon(id, 'iron');
    if (cat === 'recipe') return itemVox.src(id);
    return ITEMS[id] ? itemVox.src(id) : BOOK();
  }

  setPrompt(html) {
    if (!html) { this.promptEl.hidden = true; this._prompt = null; return; }
    if (this._prompt === html) return;
    this._prompt = html;
    const words = el('span', { class: 'prompt-t' });
    this.promptIn.replaceChildren(words);
    floatIn(words, html, { stagger: 0.02, max: 0.4 });
    keepClear(this.promptIn, { prefer: 'y' });
    const k = this.promptIn.querySelector('kbd');
    this._promptKey = k ? keyCode(k.textContent) : 'KeyE';
    this.promptIn.prepend(el('img', { class: 'pix prompt-tap', src: SPR.tap(), alt: '' }));
    this.promptEl.hidden = false;
  }

  /** Touch: tapping the prompt presses its key. */
  tapPrompt() {
    if (!document.documentElement.classList.contains('is-touch') || !this._promptKey) return;
    this.pressKey(this._promptKey);
  }

  /** Simulate a short key press (touch buttons, tappable prompts). */
  pressKey(code, ms = 110) {
    const inp = this.game.input;
    this.game.audio.init?.();
    inp.justDown.add(code);
    inp.down.add(code);
    setTimeout(() => { inp.down.delete(code); inp.justUp.add(code); }, ms);
  }

  /** slots: [{icon, key, label, off, n, meter}] */
  setHotbar(slots, sel = 0, onPick = null) { this.belt.set(slots, sel, onPick); }
  setHotbarMeter(i, v) { this.belt.meter(i, v); }

  // ------------------------------------------------------------ world-anchored
  /**
   * A floating word, as real voxel text in the 3D view (src/gfx/text3d.js): floatText(text, worldPos,
   * { kind, color, size }) or the old screen-point form floatText(text, sx, sy, color, size), which
   * lifts the point into the view in front of the camera.
   */
  floatText(text, sx, sy, color = '#fff', size = 1) {
    return floatText3D(this.game, text, sx, sy, color, size);
  }

  /** Create/update a speech bubble at screen coords. */
  bubble(key, text, sx, sy, { emote = false, life = 3, name = null } = {}) {
    let b = this.bubbles.get(key);
    if (!b) {
      const node = el('div', { class: 'bubble' + (emote ? ' emote' : '') });
      this.world.append(node);
      keepClear(node, { wrap: true, prefer: 'y' });
      b = { node, text: null, t: 0 };
      this.bubbles.set(key, b);
    }
    if (text !== null && text !== b.text) {
      b.text = text;
      // (wave 9) the words float over them, no bubble: the letters arrive in a quick run
      b.node.className = 'bubble ft-bub' + (emote ? ' emote' : '');
      b.node._ftLeaving = false;
      b.out = false;
      floatIn(b.node, name ? `<b>${name}</b>${text}` : text, { stagger: emote ? 0.06 : 0.02, max: 0.5 });
      b.t = 0;
      b.life = life;
    }
    b.node.style.left = sx + 'px';
    b.node.style.top = sy + 'px';
    b.node.style.opacity = '1';
    return b;
  }
  moveBubble(key, sx, sy, visible = true) {
    const b = this.bubbles.get(key);
    if (!b) return;
    b.node.style.left = sx + 'px';
    b.node.style.top = sy + 'px';
    b.node.style.display = visible ? '' : 'none';
  }
  hideBubble(key) {
    const b = this.bubbles.get(key);
    if (!b) return;
    this.bubbles.delete(key);
    // words still up scatter where they are (a new line for the same speaker gets a fresh node)
    if (b.out || !b.node.isConnected || !b.node.querySelector('.ft-c.on')) b.node.remove();
    else leave(b.node, { remove: true, n: 8, sample: 8 });
  }
  tickBubbles(dt) {
    for (const [k, b] of this.bubbles) {
      b.t += dt;
      // (the words scatter into bits, then go)
      if (b.life && b.t > b.life) { if (!b.out) { b.out = true; leave(b.node, { n: 8, sample: 8 }); } if (b.t > b.life + 0.9) this.hideBubble(k); }
    }
  }
  clearWorld() {
    this.world.innerHTML = '';
    this.bubbles.clear();
    this.radar.set(null);
    this.crosshair.set(null);
    // a new scene starts clean: no face mode, no trip bag
    if (this.focus) this.setFocusMode(false);
    this.setTouchControls(true);
    this.status.setBag(null);
    this.status.setLoad?.(null);
    this.onboard?.clear(); // the tutorial's prompts and bars belong to the scene that showed them
  }

  // ------------------------------------------------------------ panels
  isPanelOpen() { return this.panelStack.length > 0; }

  openPanel({ title, sub, body, className = '', width, onClose, closable = true, noBack = false }) {
    this.game.audio.play('ui_open');
    const generic = !/\b(bp-panel|ib-panel|sh-panel|jr-panel|sv-panel)\b/.test(className);
    const panel = el('div', { class: 'panel ' + (generic ? 'sheet ' : '') + className, role: 'dialog', 'aria-label': title || 'Panel', style: width ? { width } : {} });
    if (title) panel.append(el('h2', {}, title));
    if (sub) panel.append(el('p', { class: 'sub', html: sub }));
    if (body) panel.append(body);
    const back = el('div', { class: 'modal-back' }, [panel]);
    const handle = { el: panel, back, onClose, closed: false, closable };
    handle.close = () => this.closePanel(handle);
    if (closable) panel.append(el('button', { class: 'close', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => handle.close() }, 'X'));
    back.addEventListener('pointerdown', (e) => { if (e.target === back && closable && !noBack) handle.close(); });
    this.overlay.append(back);
    this.setDown(back, panel, className);
    this.panelStack.push(handle);
    this.root.classList.add('panel-open');
    this.releasePointer();
    this.game.input.enabled = false;
    this.game.input.clearAll();
    return handle;
  }

  closePanel(handle) {
    const h = handle || this.panelStack[this.panelStack.length - 1];
    if (!h) return;
    if (h.closed) {
      // (a handle marked closed by its owner but still on the stack: take it off, or closeAllPanels
      // would loop forever and isPanelOpen() would stay true: cinematic tutorial part, wave 4)
      if (this.panelStack.includes(h)) {
        this.panelStack = this.panelStack.filter((p) => p !== h);
        if (!this.panelStack.length) { this.root.classList.remove('panel-open'); this.game.input.enabled = true; this.game.input.clearAll(); }
      }
      return;
    }
    h.closed = true;
    h.back.classList.add('closing');
    setTimeout(() => h.back.remove(), 200);
    this.panelStack = this.panelStack.filter((p) => p !== h);
    if (!this.panelStack.length) {
      this.root.classList.remove('panel-open');
      this.game.input.enabled = true;
      this.game.input.clearAll();
    }
    this.game.audio.play('ui_close');
    if (h.onClose) h.onClose();
  }

  /**
   * Wave 18: a panel is set down like a heavy book on a table: it drops in from a little above with
   * its shadow growing, lands with a squash, and puffs a little dust (tiny pixel squares) from under
   * its bottom edge, with a soft thump. One layout read, after it's in.
   */
  setDown(back, panel, className = '') {
    if (/\b(sv-panel|ob-layer)\b/.test(className)) return;
    back.classList.add('setdown');
    const audio = this.game.audio;
    setTimeout(() => { if (back.isConnected && !back.classList.contains('closing')) audio.play('thud', { vol: 0.12, pitch: 0.62 }); }, 235);
    requestAnimationFrame(() => {
      if (!back.isConnected) return;
      const r = panel.getBoundingClientRect(), br = back.getBoundingClientRect();
      if (!r.width) return;
      const puff = el('div', { class: 'dust-puff', style: { left: (r.left - br.left) + 'px', top: (r.bottom - br.top) + 'px', width: r.width + 'px' } });
      for (let i = 0; i < 18; i++) {
        const side = i % 2 ? 1 : -1, edge = i < 12; // most from the corners, a few along the edge
        const x = edge ? (side < 0 ? Math.random() * 0.14 : 0.86 + Math.random() * 0.14) : 0.15 + Math.random() * 0.7;
        const d = el('i');
        d.style.left = (x * 100).toFixed(1) + '%';
        d.style.setProperty('--dx', ((edge ? side : (Math.random() - 0.5)) * (6 + Math.random() * 16)).toFixed(1));
        d.style.setProperty('--dy', (-(2 + Math.random() * 9)).toFixed(1));
        d.style.setProperty('--s', String(1 + (Math.random() < 0.3 ? 1 : 0)));
        d.style.animationDelay = (0.23 + Math.random() * 0.05).toFixed(2) + 's';
        if (Math.random() < 0.4) d.className = 'dk';
        puff.append(d);
      }
      back.append(puff);
      setTimeout(() => puff.remove(), 1000);
    });
  }

  closeAllPanels() {
    while (this.panelStack.length) this.closePanel();
  }

  /** Parchment card with two plate buttons, each with a wax seal pressed on it. Resolves true/false. */
  confirm(text, yes = 'Yes', no = 'No') {
    return new Promise((resolve) => {
      let done = false;
      const card = el('div', { class: 'cf-body' });
      const stamp = (label, ok) => el('button', { class: 'stamp-btn ' + (ok ? 'yes' : 'no'), onclick: (e) => press(ok, e.currentTarget) }, [
        el('img', { class: 'pix', src: ok ? SPR.seal('green', 'check') : SPR.seal('brown', 'x'), alt: '' }), el('span', {}, label),
      ]);
      const press = (ok, btn) => {
        if (done) return;
        done = true;
        this.game.audio.play(ok ? 'thud' : 'ui_click', { vol: 0.6 });
        btn.classList.add('press');
        const r = btn.getBoundingClientRect(), cr = card.getBoundingClientRect();
        const mark = el('div', { class: 'ink-mark', style: { left: (r.left - cr.left + r.width / 2) + 'px', top: (r.top - cr.top) + 'px' } }, ok ? yes : no);
        mark.style.setProperty('--c', ok ? '#3d7a2e' : '#9a3a26');
        mark.style.translate = '-50% -110%';
        card.append(mark);
        setTimeout(() => { h.close(); resolve(ok); }, 300);
      };
      const yesB = stamp(yes, true), noB = stamp(no, false);
      card.append(el('p', { class: 'cf-text', html: text }), el('div', { class: 'cf-row' }, [yesB, noB]));
      const h = this.openPanel({ body: card, className: 'confirm-card', onClose: () => { if (!done) { done = true; resolve(false); } } });
      setTimeout(() => yesB.focus({ preventScroll: true }), 30);
    });
  }

  // ------------------------------------------------------------ backpack
  openInventory() {
    if (!this.isUnlocked('pack')) return; // [unlock guard]
    if (this.panelStack.some((p) => p.kind === 'inv')) return;
    const h = openBackpack(this.game);
    if (h) h.kind = 'inv';
  }

  // ------------------------------------------------------------ shops
  openShop(shopId) {
    if (!this.isUnlocked('shops')) return Promise.resolve(null); // [unlock guard]
    return import('./ShopUI.js').then((m) => m.openShop(this.game, shopId));
  }

  // ------------------------------------------------------------ the Miners' Board (upgrades + milestones)
  /** tab: 'dig' | 'haul' | 'blast' | 'home' | 'gear' | 'ms' (default: Digging, or Milestones when one is new). */
  openUpgrades(tab) {
    if (!this.isUnlocked('upgrades')) return Promise.resolve(null); // [unlock guard]
    if (this.panelStack.some((p) => p.kind === 'upgrades')) return Promise.resolve(null);
    return import('./Upgrades.js').then((m) => { const h = m.openUpgrades(this.game, tab); if (h) h.kind = 'upgrades'; return h; });
  }

  // ------------------------------------------------------------ skill tree on its own (the book's Skills tab shows the same page)
  openSkills(line) {
    if (!this.isUnlocked('skills')) return null; // [unlock guard]
    const open = this.panelStack.find((p) => p.kind === 'skills');
    if (open) { if (line) open.debug?.line(line); return open; }
    return openSkills(this.game, line);
  }

  // ------------------------------------------------------------ index book (lazy import keeps UI light)
  openIndex(cat, id) {
    if (!this.isUnlocked('book')) return; // [unlock guard]
    this.status.setBadge(false);
    if (this.panelStack.some((p) => p.kind === 'book')) return;
    import('./IndexBook.js').then((m) => { const h = m.openIndexBook(this.game, cat, id); if (h) h.kind = 'book'; });
  }

  // ------------------------------------------------------------ pause menu (hanging signs: ui/PauseMenu.js)
  openMenu() {
    if (this.panelStack.length) return;
    // in first person the browser spends the first Esc on freeing the mouse: don't also pause
    if (this.hudMode === 'deep' && (this.game.input.pointerLocked || performance.now() - this._lockLostAt < 600)) return;
    return openPauseMenu(this.game);
  }
}

// creature icons: the mine art module may register its own; otherwise the 32×32 critter sprites
let creatureIconFn = null;
export function registerCreatureIcons(fn) { creatureIconFn = fn; }
export function creatureIconURL(id) {
  let url = null;
  try { url = (creatureIconFn && creatureIconFn(id)) || critterIconURL(id); } catch (e) { url = null; }
  return url || BOOK();
}
export { indexName };
