// Forgeplate kit (wave 22, UI agent A): hand-authored pixel maps → crisp images.
//
// A map is an array of equal-length strings, one char per art pixel, '.' clear. Chars are
// SEMANTIC (see ./pal.js): 'K' ink outline, '0'..'5' the body ramp (iron), 't'..'x' the trim ramp
// (brass), 'e'..'i' the accent ramp (ember), 'c' cream... so one map recolours into a theme or a
// state (hover, pressed, disabled) without redrawing it. Code only tiles, mirrors, recolours and
// animates maps; it never invents pixels.
//
//   pix(map, theme?)            → canvas at 1 canvas px per art px
//   pixURL(name, map, theme?)   → data URL (cached by name + theme)
//   stack(w, h, [[map, x, y], …], theme?) → one canvas with the maps laid at art coords
//   swap(map, {from: to})        → the map with chars swapped (states: hover = brighter, etc.)
//   flipX(map)                   → the map mirrored (only where the light allows it)
//   size(map) → [w, h]
// One art pixel shows at --ap (half of --px: 2 screen px at 1080p) with image-rendering: pixelated.
import { themeColor, THEME } from './pal.js';

const cache = new Map();

export const size = (m) => [m[0].length, m.length];

function check(m, name = '?') {
  const w = m[0].length;
  for (let y = 0; y < m.length; y++) if (m[y].length !== w) throw new Error(`pixmap ${name}: row ${y} is ${m[y].length} wide, not ${w}`);
}

/** Paint a map into ctx at (ox, oy) art px (1 canvas px per art px). */
export function paint(ctx, m, ox = 0, oy = 0, theme = THEME.id) {
  const img = ctx.getImageData(ox, oy, m[0].length, m.length);
  const d = img.data, w = m[0].length;
  for (let y = 0; y < m.length; y++) {
    const row = m[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const c = themeColor(ch, theme);
      if (!c) continue;
      const k = (y * w + x) * 4;
      d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, ox, oy);
}

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function pix(m, theme = THEME.id) {
  check(m);
  const cv = mk(m[0].length, m.length);
  paint(cv.getContext('2d', { willReadFrequently: true }), m, 0, 0, theme);
  return cv;
}

export function stack(w, h, parts, theme = THEME.id) {
  const cv = mk(w, h), g = cv.getContext('2d', { willReadFrequently: true });
  for (const [m, x, y] of parts) if (m) { check(m); paint(g, m, x, y, theme); }
  return cv;
}

export function pixURL(name, m, theme = THEME.id) {
  const k = name + '@' + theme;
  if (!cache.has(k)) {
    if (typeof m === 'function') m = m();
    check(m, name);
    cache.set(k, (m instanceof HTMLCanvasElement ? m : pix(m, theme)).toDataURL());
  }
  return cache.get(k);
}
/** A cached data URL of a canvas made by `make()`. */
export function cvURL(name, make) {
  if (!cache.has(name)) cache.set(name, make().toDataURL());
  return cache.get(name);
}

export function swap(m, map) {
  return m.map((row) => row.replace(/./g, (ch) => (ch in map ? map[ch] : ch)));
}
export const flipX = (m) => m.map((r) => [...r].reverse().join(''));
export const flipY = (m) => [...m].reverse();
/** Rows of a map from y0 (inclusive) to y1 (exclusive), cols x0..x1. */
export const crop = (m, x0, y0, x1, y1) => m.slice(y0, y1).map((r) => r.slice(x0, x1));
/** Glue maps side by side (equal heights). */
export const hcat = (...ms) => ms[0].map((_, y) => ms.map((m) => m[y]).join(''));
/** Repeat a map n times across. */
export const htile = (m, n) => m.map((r) => r.repeat(n));
