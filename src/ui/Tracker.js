// The objective tracker (Forgeplate kit, wave 22: src/ui/kit/): a quest card in the top-right
// column under the map and the floor chip, in every first-person scene. An iron chip with the quest
// glyph and its title (ember for the main story, brass for the rest); under it the current step in a
// few words; then its progress (brass pips or a count) and where it is (an arrow that turns as you
// turn, the distance, ▲ ▼ when it's above or below you).
//  - a new quest: the card drops in from above with a bounce;
//  - progress: the next pip fills with a pop;
//  - a step done: a green tick and a strike, the line lifts away and the next step drops in;
//  - a quest done: tick, then the card slides off to the right and the next one drops in;
//  - idle: after a quiet spell the HUD's calm dims it.
// Click it for the quest book. It also drives the world markers (src/ui/QuestMarks.js) and the
// toasts: a new quest, progress on quests not on the card, the next step, rewards.
// Reads game.quests (src/core/quests.js) once it exists; UI.update drives it.
import { el, formatGoldFull } from '../core/util.js';
import { ITEMS } from '../data/items.js';
import { npcName } from '../data/quests.js';
import { LORE_BY_ID } from '../data/lore.js';
import { BART, PIN_KINDS } from './bookArt.js';
import { SFX } from './bookSfx.js';
import { QuestMarks } from './QuestMarks.js';
import { npcFace } from './npcFace.js';
import { posterLook, brief, shortGold, PSFX } from './questPoster.js';
import { K } from './kit/kit.js';
import { sparks } from './kit/motion.js';

// ?qtslow=N plays the poster's animations N times slower (for screenshots of single frames)
const SLOW = (() => { try { return Math.max(1, +new URLSearchParams(location.search).get('qtslow') || 1); } catch (e) { return 1; } })();
const wait = (ms) => new Promise((r) => setTimeout(r, ms * SLOW));
const anim = (node, kf, o) => node.animate(kf, typeof o === 'number' ? o * SLOW : { ...o, duration: o.duration * SLOW });
const done = (a) => (a?.finished ? a.finished.catch(() => {}) : Promise.resolve());
const IDLE = 8; // seconds before the poster tucks itself smaller
const MAX_PIPS = 5;

/** "2/5", or gold as "12,400 / 1,000,000". */
export function countText(v) {
  if (!v || v.max <= 1) return '';
  if (v.step?.gold) return `${formatGoldFull(v.n)} / ${formatGoldFull(v.max)}`;
  return `${v.n}/${v.max}`;
}

/** Reward line: "+100 gold · 2 skill points · 3 Glow Stakes · a recipe · ♥ Hazel · 2 pages of lore". */
export function rewardText(r, o = {}) {
  if (!r) return '';
  const out = [];
  if (r.gold) out.push(`+${formatGoldFull(r.gold)} gold`);
  if (r.sp) out.push(`${r.sp} skill point${r.sp > 1 ? 's' : ''}`);
  for (const [id, n] of Object.entries(r.items || {})) { const nm = ITEMS[id]?.name || id; out.push(`${n > 1 ? n + ' ' : ''}${n > 1 && !/s$/.test(nm) ? nm + 's' : nm}`); }
  for (const d of [].concat(r.recipe || [])) out.push(`recipe: ${ITEMS[d]?.name || d}`);
  const rep = typeof r.rep === 'number' ? (o.rep ? { [o.rep]: r.rep } : {}) : r.rep || (o.village && o.rep ? { [o.rep]: 1 } : {});
  for (const [npc, n] of Object.entries(rep)) if (n > 0) out.push(`${'♥'.repeat(Math.min(3, n))} ${npcName(npc)}`);
  const lore = [].concat(r.lore || []).filter((id) => LORE_BY_ID[id]);
  if (lore.length) out.push(lore.length === 1 ? `lore: ${LORE_BY_ID[lore[0]].title}` : `${lore.length} entries of lore`);
  return out.join(' · ');
}

/** Screen px of one art px. */
const apPx = () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 4) / 2;
const SNAP = 'cubic-bezier(.2, 1.5, .4, 1)';

export class Tracker {
  constructor(ui) {
    this.ui = ui;
    this.game = ui.game;
    this.quests = null;
    this.shown = null; // { id, i, n, text }
    this.pending = [];
    this.running = false;
    this.idleT = 0;
    this.muted = false;
    this.starts = [];
    this.toastT = {};
    this.icon = K.icon('quest', 'h-q-ico');
    this.title = el('span', { class: 'h-q-title' });
    this.text = el('span', { class: 'h-q-text' });
    this.tick = K.icon('tick', 'h-tick');
    this.line = el('div', { class: 'h-q-step' }, [this.tick, this.text]);
    this.pips = el('span', { class: 'h-pips' });
    this.num = el('span', { class: 'h-q-n' });
    this.arrow = el('img', { class: 'pix', src: K.arrow8(0), alt: '', draggable: 'false' });
    this.dist = el('b', { class: 'h-q-dist' });
    this.where = el('span', { class: 'h-q-where', hidden: true }, [this.arrow, this.dist]);
    this.prog = el('div', { class: 'h-q-prog' }, [this.pips, this.num, this.where]);
    this.roll = el('button', {
      class: 'k-chip h-q qt-roll', title: 'Your quests (B)', 'aria-label': 'Current objective: open the quest book',
      onclick: (e) => { e.stopPropagation(); this.game.audio.init?.(); ui.openBook?.('quests'); },
    }, [el('div', { class: 'h-q-head' }, [this.icon, this.title]), this.line, this.prog]);
    this.el = el('div', { class: 'qt', hidden: true, role: 'status', 'aria-live': 'polite' }, [this.roll]);
    this.roll.addEventListener('pointerenter', () => this.wake());
    (ui.tr || ui.hud).append(this.el);
    this.marks = ui.questMarks = new QuestMarks(ui);
    // draw the book's little pictures while nothing's happening, so the first opening is instant
    const warm = () => { try { for (const k of ['quests', 'map', 'skills', 'index', 'lore']) BART.tab(k); for (const k of PIN_KINDS) BART.pin(k); for (let k = 0; k < 8; k++) K.arrow8(k); } catch (e) { /* noop */ } };
    if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 8000 }); else setTimeout(warm, 4000);
  }

  /** Hide the poster (cutscenes) or bring it back. */
  mute(on = true) { this.muted = !!on; this.el.classList.toggle('muted', this.muted); }

  bind(q) {
    this.quests = q;
    q.on('progress', (e) => { this.push({ kind: 'progress', ...e }); this.progressToast(e); });
    q.on('step', (e) => { this.push({ kind: 'step', ...e }); this.stepToast(e); });
    q.on('done', (e) => { this.push({ kind: 'done', ...e }); this.doneToast(e); });
    q.on('track', (e) => this.push({ kind: 'track', ...e }));
    q.on('start', (e) => this.onStart(e));
    q.on('say', (e) => this.sayToast(e));
    q.on('change', (e) => { if (e.boot) { this.pending = []; this.show(q.tracked(), { instant: true }); } });
    this.show(q.tracked(), { instant: true });
  }

  update(dt) {
    if (!this.quests && this.game.quests) this.bind(this.game.quests);
    if (!this.quests) return;
    this.idleT += dt;
    if (this.idleT > IDLE && !this.el.classList.contains('idle') && !this.running) this.el.classList.add('idle');
    // a quest finished in another screen (no event seen): keep the poster honest
    this._syncT = (this._syncT || 0) + dt;
    if (this._syncT > 1 && !this.running && !this.pending.length) {
      this._syncT = 0;
      const v = this.quests.tracked();
      if ((v?.id || null) !== (this.shown?.id || null) || (v && (v.i !== this.shown.i || v.n !== this.shown.n))) this.show(v, { instant: true });
    }
    try { this.marks.update(dt); } catch (e) { if (!this._mErr) { this._mErr = true; console.warn('quest marks', e); } }
    this._whereT = (this._whereT || 0) - dt;
    if (this._whereT <= 0) { this._whereT = 0.12; this.updateWhere(); }
  }

  wake() { this.idleT = 0; this.el.classList.remove('idle'); }

  /** The where line: arrow and distance (the place's name is in the tooltip). */
  updateWhere() {
    if (!this.shown) { this.where.hidden = true; this.syncProg(); return; }
    const r = this.marks.bearing();
    const t = r?.t, b = r?.b;
    if (!t || t.quest?.id !== this.shown.id || (!b && !t.depth)) { this.where.hidden = true; this.syncProg(); this.setTip(null); return; }
    const deep = this.game.sceneName === 'deep' || this.game.sceneName === 'mine';
    let dist = '', k = -1;
    if (b) {
      k = ((Math.round(b.rel / (Math.PI / 4)) % 8) + 8) % 8;
      const near = b.d3 < (t.r || 2.5);
      dist = near ? 'here' : `${Math.round(b.dist)}m`;
      if (deep && Math.abs(b.dy) > 3 && !near) dist += `${b.dy > 0 ? '▲' : '▼'}`;
      if (near) k = -1;
    } else if (t.depth && deep) {
      const me = this.game.scene?.player?.pos;
      const down = me ? Math.round(t.depth + me.y) : 0;
      dist = down > 0 ? `▼${down}m` : 'here';
    }
    this.where.hidden = !dist;
    this.syncProg();
    this.arrow.hidden = k < 0;
    if (k >= 0 && this._k !== k) { this._k = k; this.arrow.src = K.arrow8(k); }
    if (this.dist.textContent !== dist) this.dist.textContent = dist;
    this.where.classList.toggle('via', !!t.via);
    this.setTip([t.label, t.sub].filter(Boolean).join(' · '));
  }

  setTip(place) {
    const v = this.shown;
    const tip = v ? [v.full, place].filter(Boolean).join(' · ') : 'Your quests (B)';
    if (this._tip !== tip) { this._tip = tip; this.roll.title = tip; }
  }

  // ------------------------------------------------------------ events → a queue of little animations
  push(e) {
    this.pending.push(e);
    if (!this.running) this.run();
  }

  async run() {
    this.running = true;
    try {
      await null; // let a burst of events (a quest finished in one go: its steps, then 'done') queue up first
      while (this.pending.length) {
        let e = this.pending.shift();
        // a burst of steps (a lesson skipping ahead) plays once, landing on the latest
        while (this.pending.length && this.pending[0].id === e.id && (this.pending[0].kind === 'step' || this.pending[0].kind === 'progress') && (e.kind === 'step' || e.kind === 'progress')) {
          const nx = this.pending.shift();
          e = nx.kind === 'step' || e.kind === 'step' ? { ...nx, kind: 'step' } : nx;
        }
        if (this.pending[0]?.kind === 'done' && this.pending[0].id === e.id && e.kind !== 'done') continue;
        await this.play(e);
      }
    } catch (err) { console.warn('tracker', err); }
    this.running = false;
  }

  visible() { return !this.el.hidden && !this.muted && this.ui.hudMode === 'deep'; }

  /**
   * Wait for a clear view before a poster moves: no talk board or panel open, no cutscene holding
   * the HUD (a poster handed over in a conversation drops in when it ends). False: just show it.
   */
  async clearView(max = 45000) {
    const t0 = performance.now();
    for (;;) {
      const mode = this.ui.hudMode;
      if (mode && mode !== 'deep' && mode !== 'none') return false; // the forge, the kitchen: no poster there
      if (this.visible() && !this.ui.isPanelOpen?.() && !this.quests.talking) return true;
      if (performance.now() - t0 > max) return false;
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  async play(e) {
    const q = this.quests;
    const tracked = q.data.tracked;
    const visible = e.kind === 'progress' ? this.visible() : await this.clearView();
    if (visible && e.kind !== 'progress') this.ui.status?.wake?.(3);
    if (e.kind === 'progress') {
      if (e.id !== this.shown?.id) return;
      const v = q.get(e.id);
      if (!v || v.status !== 'active') return;
      this.wake();
      // gold ticks and rapid counts (walking a biome) update quietly; a real step forward is inked in
      const now = performance.now(), quick = now - (this._lastInk || 0) < 1600;
      if ((e.passive && v.step?.gold) || quick || !visible) { this.setCount(v); this.shown.n = v.n; if (!quick && visible) this.pulse(this.num); return; }
      this._lastInk = now;
      await this.inkProgress(v);
      return;
    }
    if (e.kind === 'step') {
      if (q.get(e.id)?.status !== 'active') return; // finished meanwhile: its 'done' plays next
      if (e.id !== this.shown?.id) { if (e.id === tracked) await this.swapPoster(q.tracked(), visible, { tear: false }); return; }
      this.wake();
      if (!visible) { this.show(q.get(e.id), { instant: true }); return; }
      await this.tickOff();
      await this.rollUp();
      if (q.get(e.id)?.status !== 'active') return; // finished while it rolled up: the 'done' tears it off
      this.fillStep(q.get(e.id));
      await this.unroll();
      return;
    }
    if (e.kind === 'done') {
      if (e.id !== this.shown?.id) return;
      this.wake();
      if (visible && !this.rolled) { await this.tickOff(); await this.rollUp(); }
      await this.swapPoster(q.tracked(), visible, { tear: true });
      return;
    }
    if (e.kind === 'track') {
      const v = q.tracked();
      if ((v?.id || null) === (this.shown?.id || null)) return;
      this.wake();
      await this.swapPoster(v, visible, { tear: false });
    }
  }

  // ------------------------------------------------------------ filling it in
  setCount(v) {
    const max = v.max || 1, n = Math.min(v.n || 0, max);
    this.pips.textContent = '';
    this.num.textContent = '';
    if (max > 1 && max <= MAX_PIPS && !v.step?.gold) {
      for (let i = 0; i < max; i++) this.pips.append(el('i', { class: 'h-pip' + (i < n ? ' on' : '') }));
    } else if (max > 1) this.num.textContent = v.step?.gold ? `${shortGold(n)}/${shortGold(max)}` : `${n}/${max}`;
    this._max = max;
    this.syncProg();
    this.el.dataset.n = n; this.el.dataset.max = max;
  }

  syncProg() { const h = (this._max || 1) <= 1 && this.where.hidden; if (this.prog.hidden !== h) this.prog.hidden = h; }

  fillStep(v) {
    this.text.textContent = brief(v.text) || v.text;
    this.setCount(v);
    this.line.classList.remove('struck');
    this.tick.classList.remove('on');
    this.el.dataset.step = v.i;
    this.shown = { ...(this.shown || {}), id: v.id, i: v.i, n: v.n, text: v.text, full: v.text };
    this._tip = null;
    this.setTip(null);
  }

  fill(v) {
    const def = v.def;
    this.look = posterLook(def, v.id);
    this.title.textContent = v.title;
    this.el.classList.toggle('main', def.kind === 'main');
    this.el.dataset.kind = def.kind;
    this.el.dataset.quest = v.id;
    this.el.dataset.motif = this.look.motif;
    this.shown = { id: v.id };
    this.fillStep(v);
    this._k = null;
    this.updateWhere();
  }

  show(v, { instant = false } = {}) {
    if (!v) { this.shown = null; this.el.hidden = true; return; }
    this.el.hidden = false;
    this.fill(v);
    if (instant) {
      for (const a of this.roll.getAnimations()) a.cancel();
      for (const a of this.line.getAnimations()) a.cancel();
      this.rolled = false;
    }
  }

  // ------------------------------------------------------------ pieces of animation
  /** The next pip is inked in (or the count scratched over), a little ink flicks off it. */
  async inkProgress(v) {
    const before = this.pips.querySelectorAll('.h-pip.on').length;
    if (v.max > MAX_PIPS || v.step?.gold) {
      this.num.classList.remove('scratch'); void this.num.offsetWidth; this.num.classList.add('scratch');
      SFX.scratch(this.game.audio, { n: 3 });
      await wait(170);
      this.setCount(v);
      this.pulse(this.num);
    } else {
      this.setCount(v);
      const pips = [...this.pips.children];
      for (let i = before; i < Math.min(v.n, pips.length); i++) { pips[i].classList.add('inked'); this.splat(pips[i]); }
      SFX.tick(this.game.audio);
    }
    this.shown.n = v.n;
    await wait(360);
  }

  /** A few ember sparks off a filled pip. */
  splat(node) { try { sparks(node, 4); } catch { /* fine */ } }

  pulse(node) { node.classList.remove('pulse'); void node.offsetWidth; node.classList.add('pulse'); }

  /** A green tick before the step and a stroke through it. */
  async tickOff() {
    this.tick.classList.remove('on'); void this.tick.offsetWidth; this.tick.classList.add('on');
    SFX.tick(this.game.audio);
    await wait(200);
    this.line.classList.add('struck');
    SFX.scratch(this.game.audio, { n: 4 });
    await wait(560);
  }

  /** The step line lifts away. */
  async rollUp() {
    if (this.rolled) return;
    const P = apPx();
    const a = anim(this.line, [{ translate: '0 0', opacity: 1 }, { translate: `0 ${-P * 4}px`, opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
    await done(a);
    this.rolled = true;
    this.line.style.opacity = '0';
    a.cancel();
  }

  /** The next step drops into its place with a little bounce. */
  async unroll() {
    const P = apPx();
    this.rolled = false;
    this.line.style.opacity = '';
    SFX.unroll(this.game.audio);
    const a = anim(this.line, [
      { translate: `0 ${-P * 6}px`, opacity: 0 },
      { translate: `0 ${P}px`, opacity: 1, offset: 0.65 },
      { translate: '0 0', opacity: 1 },
    ], { duration: 260, easing: 'ease-out' });
    await done(a);
  }

  /** The card drops in from above, lands with a squash, then the step drops in. */
  async dropIn(v) {
    this.show(v);
    const P = apPx();
    this.line.style.opacity = '0';
    this.rolled = true;
    for (const old of this.roll.getAnimations()) old.cancel();
    const a = anim(this.roll, [
      { translate: `0 ${-P * 30}px`, opacity: 0, easing: 'cubic-bezier(.5, 0, 1, .6)' },
      { translate: '0 0', scale: '1.04 .92', opacity: 1, offset: 0.6, easing: 'ease-out' },
      { translate: `0 ${-P * 2}px`, scale: '.98 1.03', offset: 0.8 },
      { translate: '0 0', scale: '1 1', opacity: 1 },
    ], { duration: 460 });
    await wait(460 * 0.6);
    PSFX.catch(this.game.audio);
    await done(a);
    await this.unroll();
  }

  /** Done (tear) or swapped out: the card slides off to the right. */
  async away(tear) {
    const P = apPx();
    if (tear) PSFX.rip(this.game.audio); else SFX.unroll(this.game.audio, { up: true });
    const a = anim(this.roll, [
      { translate: '0 0', opacity: 1 },
      { translate: `${-P * 4}px 0`, offset: 0.25, easing: 'ease-in' },
      { translate: `${P * 60}px 0`, opacity: 0 },
    ], { duration: 360, fill: 'forwards' });
    await done(a);
  }

  /** Swap the poster: the old one goes (torn or lifted off), the new one drops in. */
  async swapPoster(v, visible, { tear = false } = {}) {
    if (!visible) { this.show(v, { instant: true }); return; }
    if (this.shown && !this.el.hidden) await this.away(tear);
    if (!v) { this.show(null); for (const a of this.roll.getAnimations()) a.cancel(); return; }
    await wait(140);
    await this.dropIn(v);
  }

  // ------------------------------------------------------------ toasts
  onStart(e) {
    // starts arrive in bursts (the lessons end and Old Star has a list): one toast for the lot
    this.starts.push(e);
    clearTimeout(this._startT);
    this._startT = setTimeout(() => {
      const list = this.starts;
      this.starts = [];
      if (!list.length) return;
      this.ui.status?.setBadge?.(true);
      // (wave 19: not messy) its poster drops onto the HUD; a word only where there's no poster to see
      if (this.ui.hudMode === 'deep' || this.ui.hudMode === 'none') return;
      const v = list[list.length - 1].quest;
      if (v) this.ui.toast(`New: <b>${v.title}</b>`, { icon: npcFace(this.game, v.giver, { size: 40 }), dur: 2600 });
    }, 80);
  }

  /** Progress on the pinned quest while its poster can't be seen (the forge, the kitchen): a little
   *  note. Other quests keep quiet: they're in the book (wave 19, not messy). */
  progressToast(e) {
    const v = e.quest;
    if (!v || (e.passive && v.step?.gold) || this.quests.talking) return;
    if (e.id !== this.quests.data.tracked || this.visible()) return;
    const now = performance.now();
    if (now - (this.toastT[e.id] || 0) < 2500) return;
    this.toastT[e.id] = now;
    this.ui.toast(`<b>${v.title}</b> <b class="gold-txt">${countText(v)}</b>`, { icon: npcFace(this.game, v.giver, { size: 40 }), dur: 1800 });
  }

  /** A step of the pinned quest done while its poster can't be seen: what's next. */
  stepToast(e) {
    const v = e.quest;
    if (!v || v.id === 'lessons' || this.quests.talking) return;
    if (e.id !== this.quests.data.tracked || this.visible()) return;
    this.ui.toast(`Next: <b>${v.title}</b>`, { icon: BART.box(true), dur: 2200 });
  }

  /**
   * Somebody's line when a step is done (Old Star says his through the tutor when he's there).
   * Wave 18: no quote toasts any more (they piled up at the top); whatever they hand over flies
   * into the backpack instead.
   */
  sayToast(e) {
    if (!e?.text || (this.quests.talking && (!e.by || e.by === this.quests.talking))) return;
    if (e.by === 'oldstar' && this.game.sceneName === 'home' && this.ui.tutor?.say) { this.ui.tutor.say(e.text, { mood: e.mood || 'calm', key: 'quest-say' }); return; }
    if (e.items) this.flyReward({ items: e.items }, 200);
  }

  /** Rewards are things: items arc into the backpack, gold into the pouch (src/ui/Hud.js flyReward). */
  flyReward(r, delay = 0) { this.ui.status?.flyReward?.(r, delay); }

  doneToast(e) {
    const v = e.quest;
    if (!v) return;
    // wave 18: one short line (the queue in UI.toast keeps them one at a time); the rewards fly home
    // as things, no reward list, no quote
    setTimeout(() => {
      this.ui.toast(`<b>${v.title}</b> · done!`, { kind: 'good', icon: BART.stamp(), dur: 2600 });
      this.game.audio.play('success', { vol: 0.6 });
      this.flyReward(e.reward, 350);
    }, this.ui.hudMode === 'deep' ? 650 : 0);
  }
}

