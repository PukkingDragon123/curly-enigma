// Procedural pixel art for the interface chrome. Coordinates are art pixels, shown at an integer
// CSS scale (--px) with image-rendering: pixelated. Art cached through art() is drawn at ART_RES×
// resolution (half-size fine pixels: src/ui/px.js) and finished by src/ui/pxFine.js; cssUrl()
// wraps such an image as image-set(... 2x) so CSS keeps sizing and slicing it in art pixels.
//  - Frames are 9-slice images used through CSS `border-image` (exposed as --a-* custom props).
//  - Tiles are seamless textures used as backgrounds (paper, leather grain, canvas, wood).
//  - Light always comes from the top-left.
import { makeRng, mixHex, shade } from '../core/util.js';
import { Px } from './px.js';
import { refine } from './pxFine.js';
import * as CA from './craftArt.js';
import { KIT_ASSETS } from './handKit.js'; // wave 20: the hand-drawn panel kit (frames, buttons, tiles)

// ---------------------------------------------------------------- raster (src/ui/px.js)
export { Px };

// ---------------------------------------------------------------- palettes
export const INK = 0x24150d;
export const PAL = {
  paper: { hi: 0xfcf3dc, base: 0xf2e1b9, mid: 0xe7d0a2, dk: 0xd4b47e, burn: 0xb48c56, edge: 0x6e4a2a },
  leather: { hi: 0xa87444, lt: 0x8c5a32, base: 0x704628, dk: 0x56341b, dd: 0x3f2412, ol: 0x22130a, stitch: 0xe6c690, stitchDk: 0x2c180b },
  wood: { hi: 0xc08a52, lt: 0xa06c3c, base: 0x83552e, dk: 0x643e20, dd: 0x482b15, ol: 0x26160c },
  brass: { hi: 0xfff3c0, lt: 0xf7d97c, base: 0xdcae4e, dk: 0xa8772c, dd: 0x6e4a1a, ol: 0x3a2410 },
  slate: { hi: 0x58665f, base: 0x38443f, dk: 0x2a3330, dd: 0x1d2422 },
  canvas: { hi: 0xdcc69c, base: 0xcfb789, dk: 0xbca277, dd: 0x9c8258, thread: 0x7a5a36 },
  red: { hi: 0xff9a7a, lt: 0xe8604a, base: 0xc23c2c, dk: 0x8a2418, dd: 0x5a140c },
  green: { hi: 0xc8f08a, lt: 0x8ac85a, base: 0x5a9a3a, dk: 0x3a6a24, dd: 0x22421a },
  amber: { hi: 0xffe8a0, lt: 0xf6be4a, base: 0xd9901e, dk: 0x9a5c10, dd: 0x5e3608 },
  blue: { hi: 0xbfe6ff, lt: 0x7fc0f0, base: 0x3f7ec8, dk: 0x2a5490, dd: 0x18305a },
  purple: { hi: 0xe8c8ff, lt: 0xb58ae0, base: 0x8256b8, dk: 0x56347e, dd: 0x30184a },
  oxblood: { hi: 0xb05a40, lt: 0x8e3c2a, base: 0x74291c, dk: 0x561a12, dd: 0x3a0f0a, ol: 0x1c0806 },
  moss: { hi: 0x9acb5a, lt: 0x6f9c3e, base: 0x4f7a2c, dk: 0x36561f, dd: 0x223614 },
  stone: { hi: 0xa8a096, lt: 0x8a8278, base: 0x6e675f, dk: 0x544e48, dd: 0x3a3632, ol: 0x1c1a18 },
};

// ---------------------------------------------------------------- frames (9-slice)
/** Slate board in a thin wooden frame (prompts). slice 5. */
function slateFrame() {
  const S = PAL.slate, W = PAL.wood;
  const p = new Px(16, 16);
  p.rr(1, 1, 14, 14, 1, W.base);
  p.hl(2, 13, 1, W.hi); p.vl(1, 2, 13, W.lt); p.hl(2, 13, 14, W.dk); p.vl(14, 2, 13, W.dk);
  p.hl(2, 13, 2, W.lt); p.vl(2, 3, 12, W.base);
  p.rect(3, 3, 10, 10, S.base);
  p.hl(3, 12, 3, S.dk); p.vl(3, 3, 12, S.dk);
  p.set(4, 4, S.hi); p.set(11, 11, S.hi);
  p.outline(INK);
  return p;
}

/** Key cap for <kbd>: ivory top, darker front face. slice 2/2/3/2 (fill = top face). */
function keyFrame(down = false) {
  const p = new Px(10, 10);
  const top = 0xf4e9cc, hi = 0xfffbf0, side = 0xd8c69e, front = 0xae9068, frontDk = 0x86694a;
  p.rect(1, 1, 8, 8, top);
  if (!down) { p.hl(1, 8, 1, hi); p.vl(1, 1, 6, hi); }
  p.vl(8, 2, 6, side);
  p.hl(1, 8, 7, down ? top : front);
  p.hl(1, 8, 8, down ? front : frontDk);
  p.set(1, 1, top); p.set(8, 1, side);
  p.outline(INK);
  p.clear(0, 0); p.clear(9, 0); p.clear(0, 9); p.clear(9, 9);
  return p;
}

/** 3×3 edge used by .btn: ink outline with cut corners (slice 1). */
function cutEdge() {
  const p = new Px(3, 3);
  p.set(1, 0, INK); p.set(0, 1, INK); p.set(2, 1, INK); p.set(1, 2, INK);
  return p;
}

/** Sewn canvas pocket (item slots). slice 6. */
function pocketFrame(on = false) {
  const C = PAL.canvas, B = PAL.brass;
  const p = new Px(18, 18);
  const fill = on ? 0xe2cfa4 : C.dk;
  p.rr(1, 1, 16, 16, 2, fill);
  // hem along the opening
  p.hl(2, 15, 1, on ? 0xf4e6c4 : C.hi);
  p.hl(1, 16, 2, on ? 0xf0e0ba : C.base);
  p.hl(1, 16, 3, on ? B.dk : C.dd);
  p.hl(2, 15, 4, mixHex(fill, C.dd, 0.35));
  // stitches
  const th = on ? B.dk : C.thread;
  for (let i = 3; i <= 14; i++) {
    if (i % 3 !== 2) { p.set(2, i + 1, th); p.set(15, i + 1, th); }
    if (i % 3 !== 2) p.set(i, 15, th);
  }
  p.vl(16, 4, 15, mixHex(fill, C.dd, 0.55));
  p.hl(2, 15, 16, mixHex(fill, C.dd, 0.55));
  p.outline(on ? B.dd : C.dd);
  return p;
}

/** Leather tool loop on the belt. slice 5. */
function loopFrame(on = false) {
  const L = PAL.leather, B = PAL.brass;
  const p = new Px(16, 18);
  p.rr(1, 1, 14, 16, 3, on ? L.lt : L.dk);
  const D = p.dist(3);
  p.each((x, y) => {
    const d = D(x, y);
    if (d === 1) return x + y < 16 ? (on ? L.hi : L.base) : L.dd;
    return undefined;
  });
  p.rect(3, 3, 10, 12, on ? mixHex(L.base, L.lt, 0.5) : mixHex(L.dk, L.dd, 0.4));
  p.hl(3, 12, 3, on ? L.dk : L.dd);
  const st = on ? B.lt : L.stitch;
  for (let i = 3; i <= 14; i += 2) { p.set(2, i, st); p.set(13, i, st); }
  p.outline(on ? B.dd : L.ol);
  return p;
}

/** Carved wooden slider track. slice 4. */
function trackFrame() {
  const W = PAL.wood;
  const p = new Px(12, 8);
  p.rr(1, 1, 10, 6, 2, W.dd);
  p.hl(2, 9, 1, W.ol); p.hl(2, 9, 6, W.lt); p.hl(2, 9, 2, mixHex(W.dd, W.ol, 0.5));
  p.outline(W.lt);
  return p;
}

/** Twine-tied cloth wrap (weapons in the backpack). slice 6. */
function clothFrame() {
  const c = 0xd8ccb0, c2 = 0xc4b694, c3 = 0xa8987a;
  const p = new Px(18, 18);
  p.rr(1, 1, 16, 16, 2, c);
  for (let y = 2; y < 16; y++) for (let x = 2; x < 16; x++) if ((x + y) % 5 === 0) p.set(x, y, c2);
  p.hl(2, 15, 15, c3); p.vl(15, 2, 15, c3);
  p.outline(0x6a5a44);
  return p;
}

/** Paper label with a punched, twine-tied end (pouch gold tag). slice 3/3/3/8, fixed 13 rows tall. */
function goldTagFrame() {
  const P = PAL.paper;
  const p = new Px(20, 13);
  p.poly([[5, 1], [19, 1], [19, 12], [5, 12], [1, 7], [1, 6]], 0xf7ead0);
  p.hl(5, 18, 11, P.mid); p.vl(18, 2, 11, P.mid);
  p.outline(P.edge);
  // twine knotted through the tip
  p.set(0, 6, 0xd8bb88); p.set(1, 6, 0xa8875a); p.set(0, 7, 0x7a5a36); p.set(2, 6, 0x7a5a36);
  return p;
}

/** Leather belt strap (horizontal tile, 14 rows). */
function beltTile() {
  const L = PAL.leather;
  const p = new Px(16, 14);
  p.rect(0, 0, 16, 14, L.base);
  p.hl(0, 15, 0, L.ol); p.hl(0, 15, 13, L.ol);
  p.hl(0, 15, 1, L.lt); p.hl(0, 15, 12, L.dd); p.hl(0, 15, 11, L.dk);
  for (let x = 0; x < 16; x++) { if (x % 4 < 2) { p.set(x, 3, L.stitch); p.set(x, 10, L.stitch); } p.set(x, 4, x % 4 < 2 ? L.dk : L.base); }
  for (const [x, y] of [[3, 6], [9, 7], [13, 5], [6, 8], [1, 7]]) p.set(x, y, L.dk);
  for (const [x, y] of [[5, 6], [11, 8]]) p.set(x, y, L.lt);
  return p;
}

// ---------------------------------------------------------------- tiles
function canvasTile() {
  const C = PAL.canvas;
  const p = new Px(8, 8);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      let c = C.base;
      if (x % 2 === 0 && y % 2 === 0) c = mixHex(C.base, C.hi, 0.7);
      else if (x % 2 === 1 && y % 2 === 1) c = mixHex(C.base, C.dk, 0.5);
      p.set(x, y, c);
    }
  p.set(5, 2, C.dk); p.set(6, 2, C.dk); p.set(1, 6, mixHex(C.base, C.dk, 0.8));
  return p;
}

/** Gutter shadow strip for book pages (dithered, darkest at the spine). */
function gutterTile(right = false) {
  const p = new Px(10, 4);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 10; x++) {
      const d = right ? x : 9 - x; // distance from spine
      const t = 1 - d / 10;
      const bay = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]][y][x % 4] / 16;
      if (t * t * 1.1 > bay) p.set(x, y, 0x6e4a2a, Math.round(40 + 70 * t));
    }
  return p;
}

/** Charcoal smudge for undiscovered sketches. */
function smudgeTile() {
  const p = new Px(16, 16);
  const r = makeRng(12);
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 7;
    p.set(Math.round(8 + Math.cos(a) * d), Math.round(8 + Math.sin(a) * d * 0.8), 0x4a3a30, 60 + r.int(0, 50));
  }
  return p;
}

// ---------------------------------------------------------------- registry
/** Fine pixels per art pixel for cached interface art (?hires=0 draws it at 1× for A/B shots). */
export const ART_RES = (() => { try { return new URLSearchParams(location.search).get('hires') === '0' ? 1 : 2; } catch (e) { return 2; } })();
const cache = new Map(), resOf = new Map();
/**
 * Draw (once) and cache a piece of interface art as a data URL. fn() draws into Px rasters, which
 * are made at ART_RES while it runs. o: { res (1 keeps the art at 1×), edges / detail / brown /
 * amount (pxFine's finishing pass, see refine) }.
 */
export function art(key, fn, o) {
  if (!cache.has(key)) {
    let url = '', r = 1;
    const prev = Px.R;
    Px.R = ART_RES; // (wave 22 restore, the player: "high-res": every piece at 2 fine px per art px; o.res is ignored)
    try {
      const p = fn();
      r = p.r || 1;
      if (r > 1 && o?.refine !== false) refine(p, { seed: key, ...o });
      url = p.url();
    } catch (e) { console.warn('uiArt', key, e); } finally { Px.R = prev; }
    cache.set(key, url);
    if (r > 1 && url) resOf.set(url, r);
  }
  return cache.get(key);
}
/** Fine pixels per art pixel of a URL made by art() (1 for anything else). */
export const artRes = (url) => resOf.get(url) || 1;
/** A CSS <image> for an art URL: image-set(... 2x) for hi-res art, so its natural size (and every
 *  border-image slice and background size) stays in art pixels. */
export const cssUrl = (url) => { const r = resOf.get(url); return r > 1 ? `image-set(url("${url}") ${r}x)` : `url("${url}")`; };

const OAK = CA.TONES.wood, GREEN = CA.TONES.moss;
const LEATHER = [0x22130a, 0x2e1a0c, 0x3f2412, 0x4c2c16, 0x56341b, 0x623c20, 0x704628, 0x7e5030, 0x8c5a32, 0x9a6638, 0xa87444];
const ASSETS = {
  // frames (9-slices; the slice each CSS rule uses is noted)
  parch: () => CA.parchFrame(false), // 8
  parchDog: () => CA.parchFrame(true), // 8
  leather: () => CA.leatherFrame(LEATHER, PAL.leather.stitch), // 10
  wood: () => CA.woodFrame(OAK), // 7
  brass: () => CA.brassFrame(), // 8
  slate: () => slateFrame(), // 5 (stretched)
  note: () => CA.noteFrame(), // 5
  key: () => keyFrame(false), // 2 2 3 2 (stretched)
  cut: () => cutEdge(), // 1
  pocket: () => pocketFrame(false),
  pocketOn: () => pocketFrame(true),
  loop: () => loopFrame(false),
  loopOn: () => loopFrame(true),
  sketch: () => CA.sketchFrame(), // 4
  cover: () => CA.coverFrame(CA.TONES.oxblood), // 12
  journal: () => CA.coverFrame(GREEN, { seed: 29 }), // 12
  sign: () => CA.stretchSign(OAK), // 6 (stretched)
  signT: () => CA.signBoard(OAK), // 6, tiles (repeat)
  ticket: () => CA.ticketFrame(), // 6
  track: () => trackFrame(),
  goldTag: () => goldTagFrame(),
  beltT: () => beltTile(),
  cloth: () => clothFrame(),
  // buttons (top 2, sides 3, bottom 3; repeat across, stretch down)
  btnGold: () => CA.buttonFrame('gold'),
  btnGoldDn: () => CA.buttonFrame('gold', true),
  btnAlt: () => CA.buttonFrame('alt'),
  btnAltDn: () => CA.buttonFrame('alt', true),
  btnDanger: () => CA.buttonFrame('danger'),
  btnDangerDn: () => CA.buttonFrame('danger', true),
  btnWood: () => CA.buttonFrame('wood'),
  btnWoodDn: () => CA.buttonFrame('wood', true),
  // small pieces
  waxSeal: () => CA.waxSeal(), // 26×30
  eyelet: () => CA.eyelet(), // 7×7
  grainA: () => CA.grainOverlay(16, 16), // translucent grain over a flat colour
  rubber: () => CA.rubberOverlay(16, 16),
  ribbonV: () => CA.silkRibbon(), // 6×12, repeats down
  // tiles at their historical sizes (other stylesheets size them so)
  paperT: () => CA.paperTile(32, 32, { seed: 3, fibres: 0.9 }),
  pageT: () => CA.paperTile(32, 32, { seed: 4, rule: 16, fibres: 0.8 }),
  leatherT: () => CA.leatherTile(24, 24, LEATHER, { seed: 31 }),
  coverT: () => CA.leatherTile(24, 24, CA.TONES.oxblood, { seed: 33 }),
  journalT: () => CA.leatherTile(24, 24, GREEN, { seed: 35 }),
  canvasT: () => canvasTile(),
  woodT: () => CA.woodTile(32, 16, { plank: 8, seed: 3 }),
  woodDkT: () => CA.woodTile(32, 20, { plank: 10, seed: 6, pal: CA.TONES.woodDk }),
  slateT: () => CA.slateTile(24, 24),
  // big tiles (less repetition) for the panels: paper 96, page 96 (ruled every 16), leather 64, planks 96 wide
  paperL: () => CA.paperTile(96, 96, { seed: 5, stains: 1, fox: 0.6 }),
  pageL: () => CA.paperTile(96, 96, { seed: 8, rule: 16, fibres: 0.9, stains: 1, fox: 0.45 }),
  noteT: () => CA.noteTile(32, 32),
  coverL: () => CA.leatherTile(64, 64, CA.TONES.oxblood, { seed: 37, cell: 3.4 }),
  journalL: () => CA.leatherTile(64, 64, GREEN, { seed: 39, cell: 3.4 }),
  woodL: () => CA.woodTile(96, 32, { plank: 8, seed: 11 }),
  woodDkL: () => CA.woodTile(96, 40, { plank: 10, seed: 12, pal: CA.TONES.woodDk }),
  // ui3: torn posters for the town's notices, cork, the Miners' Board's slate in its timber frame
  posterR: () => CA.tornPoster(0xa8321e, { seed: 131 }), // 7
  posterG: () => CA.tornPoster(0x3d6a2a, { seed: 133 }), // 7
  posterK: () => CA.tornPoster(0x3a2a20, { seed: 137 }), // 7
  newsT: () => CA.newsTile(64, 64),
  corkT: () => CA.corkTile(48, 48),
  timber: () => CA.timberFrame(), // 8
  chalkL: () => CA.chalkSlate(96, 64),
  ledge: () => CA.chalkLedge(),
  chalk: () => CA.chalkStub(),
  eraser: () => CA.feltEraser(),
  gutterL: () => gutterTile(false),
  gutterR: () => gutterTile(true),
  smudge: () => smudgeTile(),
};

// finishing-pass options per asset (src/ui/pxFine.js): what CSS stretches gets no material texture
// (a stretched edge would smear it); the leather book covers and the belt are leather
const FLAT = { detail: false, edges: false };
const OPTS = { sign: FLAT, slate: FLAT, key: FLAT, loop: FLAT, loopOn: FLAT, pocket: FLAT, pocketOn: FLAT, track: FLAT, cut: { detail: false, edges: false }, beltT: { brown: 'leather' }, leatherT: { brown: 'leather' } };
export function asset(key) {
  if (KIT_ASSETS[key]) return art('kit:' + key, KIT_ASSETS[key], { res: 1 }); // hand-authored maps, 1 art px = 1 --px
  return ASSETS[key] ? art(key, ASSETS[key], OPTS[key]) : '';
}

// the big tiles and frames of panels that only open later (the books, the notice boards, the Miners'
// Board): drawn while the game idles after boot, so the first frame is not held up by them
const LATER = new Set(['cover', 'journal', 'coverT', 'journalT', 'coverL', 'journalL', 'posterR', 'posterG', 'posterK', 'newsT', 'corkT', 'timber', 'chalkL', 'ledge', 'chalk', 'eraser', 'smudge', 'gutterL', 'gutterR']);
/** Publish every frame/tile as a CSS custom property (--a-<key>) on :root. */
export function installArt(root = document.documentElement) {
  const put = (k) => { const u = asset(k); if (u) root.style.setProperty('--a-' + k, cssUrl(u)); };
  const later = [];
  for (const k of new Set([...Object.keys(ASSETS), ...Object.keys(KIT_ASSETS)])) if (LATER.has(k)) later.push(k); else put(k);
  const idle = (f) => (window.requestIdleCallback ? window.requestIdleCallback(f, { timeout: 600 }) : setTimeout(f, 60));
  const step = () => { const t0 = performance.now(); while (later.length && performance.now() - t0 < 10) put(later.shift()); if (later.length) idle(step); };
  if (later.length) idle(step);
}

export { mixHex, shade };
