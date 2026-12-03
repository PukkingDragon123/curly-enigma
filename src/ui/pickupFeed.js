// (wave 22) The pickup feed: every find that reaches the pack shows here at once (not queued
// behind other lines like a toast), bottom-left over the hint keys: the item's crisp voxel icon with a squash-pop, its name, and a count
// that bumps while more of the same keep coming in (same item within a few seconds = one row).
// Gold gets its own row. ui.pickup(id, n, { q, p }) · ui.pickup(null, n, { gold: true }).
import { el } from '../core/util.js';
import { itemVox } from './itemVox.js';
import { iconURL } from '../gfx/PixelArt.js';
import { iconSized } from './iconRender.js';
import { coinStack } from './kit/vox.js';
import { K } from './kit/kit.js';
import { ITEMS } from '../data/items.js';
// (styles: src/ui/kit/hud.css, Forgeplate kit)

/** Device px of the feed's 24-art-px icon spot. */
const iconDev = () => Math.round(24 * ((parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 4) / 2) * Math.min(3, window.devicePixelRatio || 1));

const LIFE = 2800, MERGE = 3200, MAX = 6;

export class PickupFeed {
  constructor(root) {
    this.box = el('div', { class: 'pickup-feed', 'aria-live': 'polite' });
    root.append(this.box);
    this.rows = new Map();
  }

  add(id, n = 1, o = {}) {
    const gold = !!o.gold, key = gold ? 'gold' : id + (o.p ? '|p' : '');
    const it = gold ? null : ITEMS[id];
    if (!gold && !it) return;
    const now = performance.now();
    let r = this.rows.get(key);
    if (r && r.el.isConnected && !r.el.classList.contains('out') && now - r.t < MERGE) {
      r.n += n; r.t = now;
      r.count.textContent = gold ? `+${r.n} g` : `×${r.n}`;
      for (const [node, cls] of [[r.count, 'bump'], [r.el, 'bump']]) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }
      if (o.q && it?.q) r.q.textContent = `${o.q}%`;
      this.box.append(r.el); // newest at the bottom of the stack
    } else {
      const icon = gold ? el('img', { class: 'pix pf-icon', src: coinStack(iconDev()) || K.art('coin'), alt: '' }) : itemVox.img(iconSized(id, iconDev()) || iconURL(id), 'pix pf-icon', { pop: true });
      const count = el('span', { class: 'pf-n ft-ol' }, gold ? `+${n} g` : `×${n}`);
      const q = el('span', { class: 'pf-q ft-ol' }, it?.q && o.q ? `${o.q}%${o.p ? ' ✦' : ''}` : '');
      const name = el('span', { class: 'pf-name ft-ol' + (it?.cat === 'gem' ? ' gem' : '') + (gold ? ' pf-gold' : '') });
      name.innerHTML = gold ? '<b>Gold</b>' : `<b>${it.name}</b>`;
      const row = el('div', { class: 'pf-row' }, [icon, name, count, q]);
      r = { el: row, n, t: now, count, q };
      this.rows.set(key, r);
      this.box.append(row);
      while (this.box.children.length > MAX) this.box.firstChild.remove();
    }
    clearTimeout(r.timer);
    r.timer = setTimeout(() => { r.el.classList.add('out'); setTimeout(() => { r.el.remove(); if (this.rows.get(key) === r) this.rows.delete(key); }, 360); }, LIFE);
  }

  clear() { this.box.replaceChildren(); this.rows.clear(); }
}
