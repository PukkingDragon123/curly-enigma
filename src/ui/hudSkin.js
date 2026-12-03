// The always-on HUD in hi-res painted art (wave 22). The painted pieces (./hudPieces.js, kit in
// ./hudPaint.js) replace the HUD sprites (HS.* in ./hudSprites.js) and are published as CSS custom
// properties (--hp-*) that ./hudSkin.css lays over the old pixel-art rules: the coin purse and its
// engraved brass counter, the depth plate, the radar's brass ring, glass and north needle, the tool
// belt (strap, loops, buckle, tip), the backpack, book and journal, the plumb bob, coins, the mouse,
// the tags under the pickup feed and the held tool's name. Painted at the HUD's size (--px) and the
// screen's devicePixelRatio, cached per size.
import { HS } from './hudSprites.js';
import { cached, NINE_K } from './hudPaint.js';
import * as P from './hudPieces.js';
import './hudSkin.css';

const pxNow = () => { try { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 4; } catch { return 4; } };
const key = (name, ...a) => `${name}@${pxNow()}@${(typeof window !== 'undefined' && window.devicePixelRatio) || 1}:${a.join(',')}`;
/** A piece at art size (w, h in --px) as a data URL. */
const art = (name, w, h, make) => cached(key(name, w, h), () => make(w * pxNow(), h * pxNow()));
const nineUrl = (name, make) => cached(`nine:${name}:${NINE_K}`, make);

const orig = { ...HS };
Object.assign(HS, {
  pouch: (open = false) => art('pouch' + (open ? 1 : 0), 26, 26, (w) => P.purse(w, open)),
  pack: (fill = 0) => art('pack' + (fill | 0), 30, 32, (w, h) => P.pack(w, h, Math.max(0, Math.min(3, fill | 0)))),
  book: () => art('book', 14, 18, (w, h) => P.book(w, h)),
  journal: () => art('journal', 16, 17, (w, h) => P.journal(w, h)),
  plumb: () => art('plumb', 11, 19, (w, h) => P.plumb(w, h)),
  radarRing: () => art('ring', 54, 54, (w) => P.radarRing(w)),
  radarGlass: () => art('glass', 36, 36, (w) => P.radarGlass(w)),
  fleur: () => art('north', 9, 12, (w, h) => P.north(w, h)),
  coin: () => art('coin', 8, 8, (w) => P.coin(w)),
  coins: () => art('coins', 8, 8, (w) => P.coinStrip(w)),
  mouse: () => art('mouse', 13, 17, (w, h) => P.mouse(w, h)),
});
HS._pixel = orig; // (the old pixel sprites, for anything that still wants them)

let installed = false;
/** Publish the painted pieces as CSS custom properties (call after the old sprites are installed). */
export function installHudSkin(root = document.documentElement) {
  const put = (name, url) => { if (url) root.style.setProperty(name, `url("${url}")`); };
  const px = pxNow();
  put('--hp-counter', nineUrl('counter', P.counterNine));
  put('--hp-plaque', nineUrl('plaque', P.plaqueNine));
  put('--hp-tag', nineUrl('tag', P.tagNine));
  put('--hp-brassTag', nineUrl('brassTag', P.brassTagNine));
  put('--hp-paper', nineUrl('paper', () => P.paperTagNine(false)));
  put('--hp-paperRed', nineUrl('paperRed', () => P.paperTagNine(true)));
  put('--hp-strap', cached(key('strap'), () => P.strapTile(80 * px, 34 * px)));
  put('--hp-loop', art('loop', 28, 28, (w) => P.loop(w, false)));
  put('--hp-loopOn', art('loopOn', 28, 28, (w) => P.loop(w, true)));
  put('--hp-buckle', art('buckle', 12, 34, (w, h) => P.buckle(w, h)));
  put('--hp-tip', art('tip', 10, 34, (w, h) => P.beltTip(w, h)));
  put('--hp-gauge', art('gauge', 8, 30, (w, h) => P.gauge(w, h)));
  // the older names the HUD rules still read
  put('--d-fleur', HS.fleur());
  put('--a-coins', HS.coins());
  put('--a-coin', HS.coin());
  if (!installed) {
    installed = true;
    // a new screen size or zoom: repaint at the new --px / devicePixelRatio
    let t = 0;
    addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => installHudSkin(root), 400); });
  }
}
