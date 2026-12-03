// Item pictures rendered from the item's real 3D model, crisp and high-res (wave 22, Direction v2:
// "items everywhere are high-res and detailed 3D"; this replaces wave 20's 24 px palette-snapped
// pixel icons).
//
// The model the mole holds (src/ui/itemModels.js itemMesh: gathering plants, the clump's ore, the
// kitchen's dishes, the paws' tools, blocks, furniture, forged weapons, the voxel builds of
// itemBuild.js) is drawn by the game's ONE shared WebGLRenderer (window.__game.engine.renderer: no
// second WebGL context) into a small multisampled render target, with real materials (vertex
// colours, metal and gloss where it's metal or glass, glow where it glows, a room environment for
// reflections) under the house lights: a warm key from the top left, a cool plum fill, a rim from
// behind. Each still is read back once, given a soft plum outline and contact shadow, and kept in
// an atlas (pages of CELL×CELL cells, CELL from the screen's item size × devicePixelRatio) plus a
// data URL for <img> tags. Renders happen on demand within a per-frame budget (a flat icon stands
// in and is swapped as soon as the render lands) and at idle for what's in the pack.
//
//   iconURL(key) → data URL | null           key: item id or 'w.<type>.<metal>.<infusion>'
//   iconCanvas(key, size = 24) → canvas      the still at `size` px (small boards paste these)
//   renderFrame(key, yawOff, pitchOff, sq) → canvas   a live frame (hover turn), not cached
//   keyOfURL(url) → key | null               which item a rendered icon URL shows
//   prewarm(keys?, front?)                   queue keys for the idle builder
//   atlas() → { pages, cells: Map(key → {page, x, y}), size }
//   stats() → { cached, queued, ms, cell }
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { itemMesh } from './itemModels.js';
import { ITEMS } from '../data/items.js';
import { WEAPON_TYPES } from '../data/weapons.js';

export const ICON_PX = 24; // (the old grid; iconCanvas's default size for pixel boards)
const PAGE = 2048;

// ------------------------------------------------------------------ the cell size
let CELL = 0;
function cellPx() {
  if (CELL) return CELL;
  let px = 4, dpr = 1;
  try {
    px = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 4;
    dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  } catch { /* defaults */ }
  // the largest item spot (24 × --px) at the device's pixels, 1.6× over for a clean downscale
  CELL = Math.max(160, Math.min(320, Math.ceil((24 * px * dpr * 1.6) / 32) * 32));
  return CELL;
}

// ------------------------------------------------------------------ materials
const SHINY_CAT = new Set(['gem', 'mineral', 'consumable', 'relic']);
const METAL_CAT = new Set(['tool', 'ingot', 'equip', 'relic', 'weapon', 'gear', 'part']);
function patch(mat, gloss) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aMat;\nvarying vec2 vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMat;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, ${gloss ? '0.18' : '0.3'}, vMat.y);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.82, vMat.y);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vMat.x * 1.35;')
      // the target holds display colours (sRGB, 8 bit) so the read-back keeps the darks smooth
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = sRGBTransferOETF(vec4(min(gl_FragColor.rgb, vec3(1.0)), gl_FragColor.a));');
  };
  mat.customProgramCacheKey = () => 'iconMat' + (gloss ? 'G' : 'M');
  return mat;
}

let R = null; // { renderer, scene, cam, rt, root, pivot, mats, buf }
function gpu() {
  const renderer = typeof window !== 'undefined' ? window.__game?.engine?.renderer : null;
  if (!renderer) return null;
  try { if (renderer.getContext().isContextLost()) return null; } catch { return null; }
  if (R && R.renderer === renderer) return R;
  const S = cellPx();
  const rt = new THREE.WebGLRenderTarget(S, S, { samples: 4, depthBuffer: true, stencilBuffer: false });
  const scene = new THREE.Scene();
  const prev = saveState(renderer);
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    scene.environmentIntensity = 0.32;
  } catch (e) { console.warn('iconRender env', e); }
  restoreState(renderer, prev);
  // the house lights: warm key top-left-front, cool plum fill bottom-right, a rim from behind
  const key = new THREE.DirectionalLight(0xffe2b8, 1.9); key.position.set(-1.1, 1.6, 1.3);
  const fill = new THREE.DirectionalLight(0x8a64b0, 0.9); fill.position.set(1.4, -0.6, 0.8);
  const rim = new THREE.DirectionalLight(0xffd59a, 1.6); rim.position.set(0.6, 0.9, -1.6);
  const amb = new THREE.HemisphereLight(0xfff0d8, 0x3a2440, 0.6);
  scene.add(key, fill, rim, amb);
  const cam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -10, 10);
  cam.position.set(0, 0, 5); cam.lookAt(0, 0, 0);
  const root = new THREE.Group(), pivot = new THREE.Group();
  root.add(pivot); scene.add(root);
  const mats = {
    matte: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 }), false),
    gloss: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0 }), true),
  };
  R = { renderer, scene, cam, rt, root, pivot, mats, buf: new Uint8Array(S * S * 4), S };
  return R;
}
function saveState(r) {
  return { rt: r.getRenderTarget(), ac: r.autoClear, cc: r.getClearColor(new THREE.Color()), ca: r.getClearAlpha(), xr: r.xr?.enabled };
}
function restoreState(r, s) {
  r.setRenderTarget(s.rt);
  r.autoClear = s.ac;
  r.setClearColor(s.cc, s.ca);
}

// ------------------------------------------------------------------ models (LRU)
const meshes = new Map();
const hue = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 1e-5) return [0, 0, mx];
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return [h, d / Math.max(mx, 1e-5), mx];
};
function meshOf(key) {
  if (meshes.has(key)) { const m = meshes.get(key); meshes.delete(key); meshes.set(key, m); return m; }
  let r = null;
  try { r = itemMesh(key); } catch (e) { console.warn('iconRender', key, e); }
  let m = null;
  if (r?.M) {
    const { P, N, C, G, I } = r.M;
    const it = ITEMS[key];
    const cat = key.startsWith('w.') ? 'weapon' : it?.cat;
    const metalCat = METAL_CAT.has(cat) || key.startsWith('w.');
    const n = P.length / 3;
    const mat = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const cr = C[i * 3], cg = C[i * 3 + 1], cb = C[i * 3 + 2];
      const [h, s, v] = hue(cr, cg, cb);
      mat[i * 2] = Math.min(1, G?.[i] || 0);
      // metal: steel and iron greys, brass and gold on metal things; never wood, cloth or leather
      let metal = 0;
      if (metalCat) {
        if (s < 0.2 && v > 0.08) metal = 1;
        else if (h > 30 && h < 58 && s > 0.35 && v > 0.32) metal = 0.85;
        else if (cat === 'ingot') metal = 0.7;
      }
      mat[i * 2 + 1] = metal;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 2));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    m = { geo, P, pose: r.pose, real: r.real, gloss: SHINY_CAT.has(cat), fit: null, mesh: null };
  }
  meshes.set(key, m);
  if (meshes.size > 24) {
    const [, old] = meshes.entries().next().value;
    meshes.delete(meshes.keys().next().value);
    old?.geo.dispose();
  }
  return m;
}

// ------------------------------------------------------------------ projection and fit
const SWAY = [-0.55, -0.25, 0, 0.25, 0.55];
/** Screen bounds of the model over its hover sway (x right, y up), so a turn never clips. */
function fitOf(m) {
  if (m.fit) return m.fit;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  const P = m.P, n = P.length / 3, { yaw, pitch } = m.pose;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (const d of SWAY) {
    const cy = Math.cos(yaw + d), sy = Math.sin(yaw + d);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1] - 0.4, z = P[i * 3 + 2];
      const X = x * cy - z * sy, z1 = x * sy + z * cy, Y = y * cp - z1 * sp;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
  }
  const half = (Math.max(x1 - x0, y1 - y0, 1e-4) / 2) * 1.1; // a margin for the outline and shadow
  return (m.fit = { half, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
}

// ------------------------------------------------------------------ one render
const _prof = { n: 0, mesh: 0, gpu: 0, post: 0 };
export { _prof };
/** Draw the model into the target and read it back into `cv` (CELL×CELL, straight alpha). */
function renderTo(m, yaw, pitch, sq, cv) {
  const g = gpu();
  if (!g) return false;
  const { renderer, scene, cam, rt, root, pivot, mats, buf, S } = g;
  const t0 = performance.now();
  const fit = fitOf(m);
  if (!m.mesh) m.mesh = new THREE.Mesh(m.geo, m.gloss ? mats.gloss : mats.matte);
  pivot.clear();
  pivot.add(m.mesh);
  m.mesh.position.set(0, -0.4, 0);
  root.rotation.set(pitch, -yaw, 0, 'XYZ');
  // squash (sq > 0: wider and shorter, on its foot) / stretch (sq < 0)
  root.scale.set(1 + sq * 0.22, 1 - sq * 0.22, 1 + sq * 0.22);
  root.position.set(0, -fit.half * sq * 0.22, 0);
  cam.left = fit.cx - fit.half; cam.right = fit.cx + fit.half;
  cam.top = fit.cy + fit.half; cam.bottom = fit.cy - fit.half;
  cam.updateProjectionMatrix();
  const prev = saveState(renderer);
  try {
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf);
  } catch (e) {
    console.warn('iconRender gpu', e);
    restoreState(renderer, prev);
    return false;
  }
  restoreState(renderer, prev);
  pivot.remove(m.mesh);
  const t1 = performance.now();
  _prof.gpu += t1 - t0;
  // flip (GL rows run bottom-up), un-premultiply the anti-aliased edges
  cv.width !== S && (cv.width = S);
  cv.height !== S && (cv.height = S);
  const cx = cv.getContext('2d', CTX);
  const im = cx.createImageData(S, S), d = im.data;
  for (let y = 0; y < S; y++) {
    const src = (S - 1 - y) * S * 4, dst = y * S * 4;
    for (let x = 0; x < S * 4; x += 4) {
      const a = buf[src + x + 3];
      if (!a) continue;
      const k = 255 / a;
      d[dst + x] = Math.min(255, buf[src + x] * k);
      d[dst + x + 1] = Math.min(255, buf[src + x + 1] * k);
      d[dst + x + 2] = Math.min(255, buf[src + x + 2] * k);
      d[dst + x + 3] = a;
    }
  }
  cx.putImageData(im, 0, 0);
  _prof.post += performance.now() - t1;
  return true;
}

const CTX = { willReadFrequently: true };
const tmp = typeof document !== 'undefined' ? document.createElement('canvas') : null;
/** The finish: a soft plum contact shadow and a thin plum outline under the render. */
function finishCell(raw, out) {
  const S = raw.width, w = Math.max(1.5, S / 90);
  out.width = out.height = S;
  tmp.width = tmp.height = S;
  const t = tmp.getContext('2d');
  t.clearRect(0, 0, S, S);
  t.drawImage(raw, 0, 0);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = '#2a1830';
  t.fillRect(0, 0, S, S);
  t.globalCompositeOperation = 'source-over';
  const o = out.getContext('2d');
  o.clearRect(0, 0, S, S);
  // a contact shadow, down and a little right
  o.globalAlpha = 0.38;
  o.filter = `blur(${w * 1.2}px)`;
  o.drawImage(tmp, w * 0.8, w * 1.8);
  o.filter = 'none';
  // the outline: the silhouette nudged round a circle
  o.globalAlpha = 0.92;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; o.drawImage(tmp, Math.cos(a) * w, Math.sin(a) * w); }
  o.globalAlpha = 1;
  o.drawImage(raw, 0, 0);
}

// ------------------------------------------------------------------ the atlas
const pages = [];
const cells = new Map(); // key → { page, x, y, url } | null (no model)
const urlKey = new Map();
let msTotal = 0, nCells = 0;
const raw = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const fin = typeof document !== 'undefined' ? document.createElement('canvas') : null;
function slot() {
  const S = cellPx(), per = Math.floor(PAGE / S), i = nCells++;
  const p = Math.floor(i / (per * per)), j = i % (per * per);
  if (!pages[p]) { const c = document.createElement('canvas'); c.width = c.height = per * S; pages[p] = c; }
  return { page: p, x: (j % per) * S, y: Math.floor(j / per) * S };
}
const validKey = (key) => typeof key === 'string' && (key.startsWith('w.') ? !!WEAPON_TYPES[key.split('.')[1]] : !!ITEMS[key]);

function build(key) {
  const t0 = performance.now();
  _prof.n++;
  const m = meshOf(key);
  _prof.mesh += performance.now() - t0;
  let cell = null;
  if (m) {
    const { yaw, pitch } = m.pose;
    if (!renderTo(m, yaw, pitch, 0, raw)) return undefined; // no renderer yet: try again later
    finishCell(raw, fin);
    const s = slot();
    pages[s.page].getContext('2d').drawImage(fin, s.x, s.y);
    cell = { ...s, url: fin.toDataURL('image/webp', 0.94) }; // (webp: the stylesheet tells these apart from pixel art)
    urlKey.set(cell.url, key);
  }
  cells.set(key, cell);
  queue.delete(key); soonQ.delete(key); urgentKeys.delete(key);
  if (!urgentKeys.size) urgent = false;
  msTotal += performance.now() - t0;
  if (cell) for (const fn of listeners) fn(key, cell.url);
  return cell;
}

// a per-frame budget for renders asked for synchronously (a panel opening with 40 new items)
let frameMs = 0, frameReset = false;
const BUDGET = 12;
function spend(ms) {
  frameMs += ms;
  if (!frameReset) { frameReset = true; requestAnimationFrame(() => { frameMs = 0; frameReset = false; }); }
}

/** The icon's data URL, rendering it now if the frame's budget allows (else null: it's queued). */
export function iconURL(key, { force = false } = {}) {
  if (cells.has(key)) return cells.get(key)?.url ?? null;
  if (!validKey(key)) return null;
  if ((!force && frameMs > BUDGET) || !gpu()) { soon(key); return null; }
  const t0 = performance.now();
  const c = build(key);
  spend(performance.now() - t0);
  if (c === undefined) soon(key);
  return c?.url ?? null;
}
const small = new Map();
/** The still drawn at `size` px (the atlas cell scaled down), or null while it isn't rendered. */
export function iconCanvas(key, size = ICON_PX) {
  iconURL(key, { force: true });
  const c = cells.get(key);
  if (!c) return null;
  const k = key + '@' + size;
  if (small.has(k)) return small.get(k);
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const x = cv.getContext('2d', CTX);
  x.imageSmoothingQuality = 'high';
  x.drawImage(pages[c.page], c.x, c.y, cellPx(), cellPx(), 0, 0, size, size);
  small.set(k, cv);
  return cv;
}
export const keyOfURL = (url) => urlKey.get(url) || null;
export const hasIcon = (key) => !!cells.get(key);

const liveRaw = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const live = typeof document !== 'undefined' ? document.createElement('canvas') : null;
/** A live frame (not cached): the model turned by yawOff / pitchOff (radians), squashed by sq. */
export function renderFrame(key, yawOff = 0, pitchOff = 0, sq = 0) {
  const m = meshOf(key);
  if (!m) return null;
  if (!renderTo(m, m.pose.yaw + yawOff, m.pose.pitch + pitchOff, sq, liveRaw)) return null;
  finishCell(liveRaw, live);
  return live;
}

// ------------------------------------------------------------------ the next frames (icons a panel is showing)
const soonQ = new Set();
let soonOn = false;
function soon(key) {
  soonQ.add(key);
  if (soonOn) return;
  soonOn = true;
  requestAnimationFrame(function pumpSoon() {
    const t0 = performance.now();
    if (gpu()) for (const k of soonQ) {
      soonQ.delete(k);
      if (!cells.has(k) && build(k) === undefined) { soonQ.add(k); break; }
      if (performance.now() - t0 > 8) break;
    }
    spend(performance.now() - t0);
    if (soonQ.size) requestAnimationFrame(pumpSoon); else soonOn = false;
  });
}

// ------------------------------------------------------------------ the idle builder
const queue = new Set();
const listeners = new Set();
/** fn(key, url) whenever an icon lands in the atlas. Returns an unsubscribe. */
export function onIcon(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let idleOn = false, urgent = false;
const urgentKeys = new Set();
const ric = typeof requestIdleCallback === 'function' ? requestIdleCallback : (fn) => setTimeout(() => fn({ timeRemaining: () => 8, didTimeout: true }), 60);
function pump(dl) {
  idleOn = false;
  // background icons wait while a scene loads (game.loadingScene / transitioning): idle time only
  if (!gpu() || (!urgent && typeof window !== 'undefined' && (window.__game?.transitioning || window.__game?.loading))) { idleOn = true; setTimeout(() => ric(pump), 1500); return; }
  const t0 = performance.now();
  for (const key of queue) {
    if (cells.has(key)) { queue.delete(key); continue; }
    if (build(key) === undefined) break;
    if (performance.now() - t0 > 10 || (dl.timeRemaining() < 3 && !dl.didTimeout)) break;
  }
  if (queue.size) { idleOn = true; ric(pump, urgent ? { timeout: 300 } : {}); } else urgent = false;
}
/** Queue icons for the idle builder (front: ahead of the rest). Default: every item and blade. */
export function prewarm(keys, front = false) {
  if (!keys) {
    keys = Object.keys(ITEMS);
    for (const t of Object.keys(WEAPON_TYPES)) keys.push(`w.${t}.iron.`);
  }
  keys = keys.filter((k) => !cells.has(k) && validKey(k));
  if (front && keys.length) { const rest = [...queue]; queue.clear(); for (const k of keys) queue.add(k); for (const k of rest) queue.add(k); for (const k of keys) urgentKeys.add(k); urgent = true; }
  else for (const k of keys) queue.add(k);
  if (!idleOn && queue.size) { idleOn = true; ric(pump, urgent ? { timeout: 300 } : {}); }
}

export function atlas() {
  const map = new Map();
  for (const [k, c] of cells) if (c) map.set(k, { page: c.page, x: c.x, y: c.y });
  return { pages, cells: map, size: cellPx() };
}
export function stats() { return { cached: [...cells.values()].filter(Boolean).length, missing: [...cells.values()].filter((c) => !c).length, queued: queue.size, soon: soonQ.size, ms: Math.round(msTotal), cell: cellPx() }; }
