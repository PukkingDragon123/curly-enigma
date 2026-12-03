// Dev only: a sheet of every Forgeplate kit piece (and the A/B/C theme mockups), for review shots
// (scripts/kit-sheet.mjs). kitSheet(theme) → an element; kitBoard(theme, name) → a mockup board.
import { el } from '../../core/util.js';
import { K, installKit } from './kit.js';
import { coinStack } from './vox.js';
import { iconURL } from '../iconRender.js';

const items = ['pick_first', 'copper_ore', 'amethyst', 'bread', 'torch', 'gold_ingot'];
const img = (id, px) => { const u = iconURL(id, { force: true }); return u ? el('img', { class: 'pix', src: u, alt: '', style: `width:${px}px;height:${px}px` }) : null; };

/** One theme's board: a panel with buttons, slots, a bar, tabs, a tip, keys, a rule. */
export function kitBoard(theme, name, blurb) {
  const b = el('div', { class: 'ks-board' });
  installKit(theme, b);
  const tabs = K.tabs(['Pack', 'Tools', 'Notes'], null, 0);
  const slots = el('div', { class: 'ks-row' }, items.slice(0, 5).map((id, i) => K.slot({ img: img(id, 64), n: i === 1 ? 12 : i === 3 ? 3 : null, key: i + 1, hot: i === 0 })));
  const bars = el('div', { class: 'ks-col' }, [
    (() => { const x = K.bar({ v: 0.72 }); x.el.style.width = 'calc(var(--ap) * 120)'; return x.el; })(),
    (() => { const x = K.bar({ v: 0.2, kind: 'low' }); x.el.style.width = 'calc(var(--ap) * 120)'; return x.el; })(),
  ]);
  const btns = el('div', { class: 'ks-row' }, [
    K.btn({ label: 'Craft', key: 'E' }), (() => { const x = K.btn({ label: 'Hover' }); x.classList.add('ks-hover'); return x; })(),
    (() => { const x = K.btn({ label: 'Pressed' }); x.classList.add('down'); return x; })(),
    (() => { const x = K.btn({ label: 'Off' }); x.disabled = true; return x; })(), K.btn({ label: 'Forge it', kind: 'hot' }),
  ]);
  const body = K.plate([
    el('div', { class: 'ks-title k-h' }, name),
    el('div', { class: 'k-t ks-blurb' }, blurb),
    tabs.el, K.rule(), slots, bars, btns,
    el('div', { class: 'ks-row' }, [K.tip('<b>Copper Ore</b><br>Soft, warm, sells for 6<br><small>Smelt at 1085°</small>'), K.prompt('E', 'Work the forge'), K.badge(99)]),
  ], 'ks-plate');
  b.append(body);
  return b;
}

export function kitSheet() {
  installKit();
  const css = el('style', {}, `
    #kitsheet { position: fixed; inset: 0; z-index: 99999; background: #3a2a26; overflow: hidden; display: flex; flex-wrap: wrap; gap: 24px; padding: 24px; align-content: flex-start; image-rendering: pixelated; }
    #kitsheet .ks-board { display: block; }
    #kitsheet .ks-plate { padding: 4px 12px 12px; display: flex; flex-direction: column; gap: 12px; width: 560px; }
    #kitsheet .ks-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    #kitsheet .ks-col { display: flex; flex-direction: column; gap: 6px; }
    #kitsheet .ks-title { font-size: 54px; }
    #kitsheet .ks-blurb { color: var(--k-sand); line-height: 1.3; }
    #kitsheet .k-btn.ks-hover { border-image-source: var(--k-f-btn-hover); }
    #kitsheet .ks-glyphs { display: flex; gap: 16px; align-items: flex-end; flex-wrap: wrap; }
  `);
  const root = el('div', { id: 'kitsheet' }, [css,
    kitBoard('forgeplate', 'A · Forgeplate', 'Blackened iron plates, brass caps and rivets, bone keys; ember marks what is picked or hot.'),
    kitBoard('strata', 'B · Strata', 'Slate tablets, copper pins, a moss accent.'),
    kitBoard('lantern', 'C · Lantern Oak', 'Dark oak boards, iron straps, a lantern-gold accent.'),
  ]);
  const glyphs = K.plate([el('div', { class: 'ks-glyphs' }, [
    ...['pack', 'book', 'menu', 'coin', 'stairs', 'quest', 'north', 'mouse', 'waypoint', 'arrowN', 'arrowNE', 'spark'].map((n) => K.icon(n)),
    (() => { const u = coinStack(96); return u ? el('img', { src: u, class: 'pix', style: 'width:96px;height:96px' }) : el('span', { class: 'k-t' }, '(no renderer)'); })(),
    ...['you', 'ore', 'enemy', 'home', 'quest', 'up', 'down', 'station'].map((m) => el('img', { class: 'pix', src: K.art('mark-' + m), style: 'width:28px;height:28px' })),
  ]), el('div', { class: 'ks-row' }, items.map((id) => img(id, 96)))], 'ks-plate');
  root.append(glyphs);
  return root;
}
