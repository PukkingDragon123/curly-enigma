// Forgeplate kit: the semantic pixel-map chars and the themes that colour them (all colours from
// the master palette, src/ui/palette.js). Shadows fall to plum, lights stop at cream.
//   'K' ink outline · 'k' lit outline (broken, lit side)
//   '0'..'5' BODY ramp, dark → light (Forgeplate: blackened iron)
//   't' 'u' 'v' 'w' 'x' TRIM ramp, dark → light (Forgeplate: brass)
//   'e' 'f' 'g' 'h' 'i' ACCENT ramp, dark → light (Forgeplate: ember; selection, heat, warnings)
//   'c' cream · 'C' cream dark · 's' sand (text, paper, glints)
//   'P' plum · 'p' plum mid (cast shadows, recesses)
//   'm' 'M' 'n' moss dark / mid / leaf (good) · 'a' 'b' 'B' sea / ice / frost (cool: water, mana)
//   'r' red · 'R' wine · 'F' flame · 'y' gold light (fixed, not themed) · 'o' 'O' copper / light
//   'l' 'L' wood dark / mid · 'T' tan · 'q' 'Q' 'j' leather dark / mid / light
import { PAL } from '../palette.js';

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const base = {
  K: PAL.ink, k: PAL.plumLt, c: PAL.cream, C: PAL.creamDk, s: PAL.sand, P: PAL.plum, p: PAL.plumMid,
  m: PAL.mossDk, M: PAL.mossMid, n: PAL.leaf, a: PAL.sea, b: PAL.ice, B: PAL.frost, r: PAL.red,
  o: PAL.copper, O: PAL.copperLt, L: PAL.woodMid, l: PAL.wood, T: PAL.tan,
  q: PAL.leatherDk, Q: PAL.leather, j: PAL.leatherLt, R: PAL.wine, F: PAL.flame, y: PAL.goldLt,
};
const ramps = (body, trim, acc) => ({
  0: body[0], 1: body[1], 2: body[2], 3: body[3], 4: body[4], 5: body[5],
  t: trim[0], u: trim[1], v: trim[2], w: trim[3], x: trim[4],
  e: acc[0], f: acc[1], g: acc[2], h: acc[3], i: acc[4],
});

export const THEMES = {
  // A: blackened iron plates, brass caps and rivets, one ember accent (the chosen theme)
  forgeplate: { ...base, ...ramps(
    [PAL.plum, PAL.stoneDk, PAL.stone, PAL.stoneMid, PAL.stoneLt, PAL.stonePale],
    [PAL.umber, PAL.brass, PAL.gold, PAL.goldLt, PAL.goldPale],
    [PAL.wine, PAL.red, PAL.flame, PAL.flameLt, PAL.goldLt]) },
  // B (mockup): slate tablets, copper pins, moss accent
  strata: { ...base, ...ramps(
    [PAL.ink, PAL.indigo, PAL.slate, PAL.steel, PAL.mist, PAL.frost],
    [PAL.leatherDk, PAL.rust, PAL.copper, PAL.copperLt, PAL.peach],
    [PAL.mossDk, PAL.moss, PAL.mossMid, PAL.leaf, PAL.lime]) },
  // C (mockup): dark oak, iron straps, lantern-gold accent
  lantern: { ...base, ...ramps(
    [PAL.plum, PAL.bark, PAL.wood, PAL.woodMid, PAL.woodLt, PAL.tan],
    [PAL.stoneDk, PAL.stone, PAL.stoneMid, PAL.stoneLt, PAL.stonePale],
    [PAL.umber, PAL.brass, PAL.gold, PAL.goldLt, PAL.goldPale]) },
};
export const THEME = { id: 'forgeplate' };

const rgbCache = {};
export function themeColor(ch, theme = THEME.id) {
  const T = rgbCache[theme] || (rgbCache[theme] = Object.fromEntries(Object.entries(THEMES[theme] || THEMES.forgeplate).map(([k, h]) => [k, rgb(h)])));
  return T[ch];
}
/** The theme's colours as CSS custom properties (--k-0 … --k-x, --k-ink, --k-cream…). */
export function themeCSS(theme = THEME.id) {
  const T = THEMES[theme];
  const out = {};
  for (const k of '012345') out['--k-' + k] = T[k];
  for (const k of 'tuvwx') out['--k-' + k] = T[k];
  for (const k of 'efghi') out['--k-' + k] = T[k];
  Object.assign(out, { '--k-ink': T.K, '--k-lit': T.k, '--k-cream': T.c, '--k-creamdk': T.C, '--k-sand': T.s, '--k-plum': T.P, '--k-plummid': T.p, '--k-good': T.n, '--k-cool': T.B, '--k-bad': T.r });
  return out;
}
