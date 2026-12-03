// The forge's (and the kitchen's) diegetic kit (wave 22, Direction v2: "the forge and cooking are
// done on the 3D stations themselves"; DEV_GUIDE "PIXEL ART OR VOXEL ONLY"). Nothing here is a flat
// panel or a painted card: every readout is a small voxel object that sits in the room, flat-shaded,
// its words stamped in the sign font's 5x7 pixel letters (src/bookends/pixfont.js) as raised voxels.
//
//   itemGeo(key) → { geo, ext:[x,y,z], orient } | null   an item's real 3D model (src/ui/itemModels.js),
//                                                         normalized (largest side 1, centred, on y = 0)
//   itemObject(key, size, o) → Group                      that model as a lit, outlined prop, ~size m
//   voxLabel(name, why) → Mesh                            a pinned paper tag, the name inked in voxels
//   voxDial(band, maxT) → { group, needle, angle(T) }     the brass pyrometer: a glow-colour arc, a gilt band
//   voxPlaque(band, range) → { group, setU(u), u(T) }     the iron temper plaque with its sliding pointer
//   voxTag(grade, score) → Mesh                           the brass quality tag hung on what you made
//   voxCount(n, have) → Mesh                              a little slate with the count chalked on it
//   voxStamp() / voxStrap() / voxBoard(w, h, glyphs)      the board's quick-work medallion, tabs, planks
//   voxSpot() / voxRing() → { mesh, setR(r) }             the strike spot and its closing ring of embers
import * as THREE from 'three';
import { itemMesh } from '../ui/itemModels.js';
import { voxelMaterial, setOutline } from '../gfx/Voxel.js';
import { Vox, cached, mix, h3 } from '../gfx/char/vox.js';
import { glyphRows, textWidth } from '../bookends/pixfont.js';
import { glowHex } from './blackbody.js';

// ------------------------------------------------------------------ item models
const geoCache = new Map();
export function itemGeo(key) {
  if (geoCache.has(key)) return geoCache.get(key);
  let out = null;
  try {
    const r = itemMesh(key);
    if (r?.M) {
      const { P, N, C: col, I } = r.M;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
      geo.setIndex(new THREE.BufferAttribute(I, 1));
      geo.computeBoundingBox();
      const b = geo.boundingBox;
      geo.userData.shared = true;
      out = { geo, ext: [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z], orient: r.orient };
    }
  } catch (e) { console.warn('[craftKit] item model', key, e); }
  geoCache.set(key, out);
  return out;
}

/**
 * The item as a prop, its largest side `size` m. o.center: pivot at the middle (else on its base);
 * o.unique: its own material (to glow or fade); o.outline (default true).
 */
export function itemObject(key, size = 0.1, o = {}) {
  const g = itemGeo(key);
  const mat = o.unique ? voxelMaterial('toon', { unique: true, emissive: 0x000000 }) : voxelMaterial('toon');
  const m = new THREE.Mesh(g ? g.geo : new THREE.BoxGeometry(1, 1, 1), mat);
  m.scale.setScalar(size);
  const wrap = new THREE.Group();
  wrap.add(m);
  if (o.center && g) m.position.y = -g.ext[1] * size / 2;
  if (o.outline !== false) setOutline(m, true);
  wrap.userData.item = key;
  wrap.userData.orient = g?.orient || 'stand';
  wrap.userData.mesh = m;
  wrap.userData.ext = g ? g.ext.map((e) => e * size) : [size, size, size];
  return wrap;
}

// ------------------------------------------------------------------ voxel kit
/** A mesh of a voxel geometry (in voxel units) at vs m per voxel. o.basic: unlit; o.unique: own material. */
export function voxMesh(geo, vs, o = {}) {
  const mat = o.basic ? voxelMaterial('basic') : o.unique ? voxelMaterial('toon', { unique: true, emissive: 0x000000 }) : voxelMaterial('toon');
  geo.userData.shared = true; // (cached: never disposed with the mesh)
  const m = new THREE.Mesh(geo, mat);
  m.scale.setScalar(vs);
  if (o.outline !== false) setOutline(m, true);
  m.userData.dynamic = true;
  return m;
}

const put = (v, x0, x1, y0, y1, z0, z1, c) => { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) v.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c); };
const css = (c) => (typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c);

/** Stamp pixel-font text as voxels (top-left at x0, yTop; rows z0..z1). Returns its width. */
export function stampText(v, str, x0, yTop, z0, z1, c, s = 1) {
  let x = x0;
  for (const ch of String(str).toUpperCase()) {
    const rows = glyphRows(ch);
    rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) if (row[rx] === '#') put(v, x + rx * s, x + rx * s + s - 1, yTop - (ry + 1) * s + 1, yTop - ry * s, z0, z1, c);
    });
    x += (rows[0].length + 1) * s;
  }
  return x - x0 - s;
}

const INK = 0x2a1820, RED = 0xa82818, PAPER_C = 0xe8d6a8, BRASS_C = 0xc8962e, IRON_C = 0x4a4448;
const grain = (c, x, y, z, k = 0.1) => mix(c, h3(x, y, z) > 0.5 ? 0xfff4e0 : 0x1c1024, Math.abs(h3(x, y, z, 7) - 0.5) * k);

/** A pinned paper tag: the name inked in raised pixel letters, a red reason line under it. */
export function voxLabel(name, why = null, vs = 0.0021) {
  const geo = cached(`ck-label|${name}|${why}`, () => {
    const wN = textWidth(name), wW = why ? textWidth(why) : 0;
    const W = Math.max(wN, wW) + 8, H = why ? 24 : 15;
    const v = new Vox(0, W, 0, H, 0, 3);
    put(v, 0, W - 1, 0, H - 1, 0, 0, (x, y, z) => {
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      const torn = (y === 0 || y === H - 1) && h3(x, y, 3) < 0.3;
      if (torn) return -1;
      return edge ? 0xb89a6a : grain(x < 2 || y > H - 3 ? 0xf4e4b8 : PAPER_C, x, y, z, 0.16);
    });
    stampText(v, name, Math.round((W - wN) / 2), H - 4, 1, 1, INK);
    if (why) stampText(v, why, Math.round((W - wW) / 2), H - 13, 1, 1, RED);
    put(v, (W >> 1) - 1, W >> 1, H - 3, H - 2, 1, 2, 0x5a5458); // the tack
    return v.geometry(true, [W / 2, H / 2, 0]);
  });
  return voxMesh(geo, vs, { outline: true });
}

/**
 * The brass pyrometer: a paper face behind a brass rim, a scale arc in the glow colours of the heat
 * it reads (dark iron below red heat), the band to hold gilt round it, ticks. The needle is its own
 * mesh (rotation.z = angle(T)). About 0.13 m across.
 */
export function voxDial(band, maxT, T0 = 200) {
  const R = 26, vs = 0.0025;
  const A = (k) => (Math.PI * 3 / 4) - k * Math.PI * 1.5; // needle angle: up = 0, CCW +
  const kOf = (t) => Math.min(1, Math.max(0, (t - T0) / (maxT - T0)));
  const geo = cached(`ck-dial|${band}|${maxT}`, () => {
    const v = new Vox(-R, R + 1, -R, R + 1, 0, 4);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const r = Math.hypot(x + 0.5, y + 0.5);
      if (r > R) continue;
      const th = Math.atan2(-(x + 0.5), y + 0.5);
      let k = ((Math.PI * 3 / 4) - th) / (Math.PI * 1.5);
      if (k < -0.2) k += 4 / 3;
      if (r > R - 3) { put(v, x, x, y, y, 0, 3, mix(0x7a5418, x - y < 0 ? 0xd8b060 : 0x2a1808, 0.35 + 0.1 * h3(x, y, 1))); continue; }
      put(v, x, x, y, y, 0, 0, grain(0x8a7650, x, y, 0, 0.12));
      const T = T0 + k * (maxT - T0);
      if (k >= 0 && k <= 1) {
        if (r > 14 && r <= 19) v.set(x, y, 1, T > 520 ? mix(glowHex(T), 0x1c1024, 0.25) : mix(0x2a2428, 0x5a5460, k * 3));
        if (r > 19 && r <= 21.5 && T >= band[0] && T <= band[1]) put(v, x, x, y, y, 1, 2, mix(0xffd04a, 0xfff6c0, h3(x, y, 2) * 0.4));
        const tick = Math.abs(k * 10 - Math.round(k * 10)) < 0.045;
        if (tick && r > 10 && r <= 14) v.set(x, y, 1, 0x1a1014);
      }
      if (r < 3.2) put(v, x, x, y, y, 1, 3, mix(BRASS_C, 0xfff0b0, 0.3));
    }
    // a flame at the hot end, a snowflake-ish dot at the cold
    stampText(v, '^', 13, -12, 1, 1, 0xc83a18);
    return v.geometry(true, [0, 0, 0]);
  });
  const ngeo = cached('ck-needle', () => {
    const v = new Vox(-2, 3, -5, 20, 0, 2);
    put(v, 0, 0, -4, 18, 0, 0, (x, y) => (y > 13 ? 0xc81e14 : 0x1e1a1e));
    put(v, -1, 1, -4, -2, 0, 0, 0x1e1a1e);
    return v.geometry(true, [0.5, 0, 0]);
  });
  const group = new THREE.Group();
  group.add(voxMesh(geo, vs));
  const needle = voxMesh(ngeo, vs, { outline: false });
  needle.position.z = 4.2 * vs;
  group.add(needle);
  return { group, needle, angle: (t) => A(kOf(t)) };
}

/**
 * The temper plaque: an iron plate, a strip of the colours the work passes through as it cools (hot
 * on the left), the window to plunge in framed in gilt, an iron pointer that slides along it.
 * setU(u): the pointer's place, 0..1 left → right. u(T): where a heat sits on it.
 */
export function voxPlaque(band, range) {
  const N = 72, Hs = 9, vs = 0.0028, W = N + 6, H = Hs + 8;
  const Tof = (i) => range[0] + ((i + 0.5) / N) * (range[1] - range[0]);
  const geo = cached(`ck-plaque|${band}|${range}`, () => {
    const v = new Vox(0, W, 0, H, 0, 3);
    put(v, 0, W - 1, 0, H - 1, 0, 0, (x, y) => mix(IRON_C, x + (H - y) < 6 ? 0x8a8490 : 0x1c1024, 0.25 + 0.15 * h3(x, y, 4)));
    for (let i = 0; i < N; i++) {
      const T = Tof(i), x = i + 3;
      const c = T > 520 ? glowHex(T) : mix(0x6a6a7a, 0x3a4a6a, Math.min(1, (520 - T) / 400));
      put(v, x, x, 4, 4 + Hs - 1, 1, 1, c);
      if (T >= band[0] && T <= band[1]) { put(v, x, x, 2, 3, 1, 2, 0xffd04a); put(v, x, x, 4 + Hs, 5 + Hs, 1, 2, 0xffd04a); }
    }
    for (const [x, y] of [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]]) v.set(x, y, 1, 0x8a8490);
    return v.geometry(true, [W / 2, H / 2, 0]);
  });
  const pgeo = cached('ck-pointer', () => {
    const v = new Vox(-3, 4, 0, 7, 0, 2);
    for (let y = 0; y < 7; y++) put(v, -Math.floor(y / 2), Math.floor(y / 2), y, y, 0, 1, y < 2 ? 0xffffff : y === 6 ? 0x1c1024 : 0xf0e0b0);
    return v.geometry(true, [0.5, 0, 0]);
  });
  const group = new THREE.Group();
  group.add(voxMesh(geo, vs));
  const ptr = voxMesh(pgeo, vs * 1.6);
  ptr.position.set(0, (H / 2 - 3) * vs, 2.5 * vs);
  group.add(ptr);
  return {
    group, w: W * vs, h: H * vs,
    u: (T) => (range[0] - T) / (range[0] - range[1]),
    setU(u) { ptr.position.x = (u - 0.5) * N * vs; },
  };
}

/** The brass quality tag: its grade letter big and raised, the score, five stars. */
export function voxTag(grade, score, vs = 0.0016) {
  const geo = cached(`ck-tag|${grade.g}|${score}|${grade.color}`, () => {
    const W = 36, H = 50;
    const v = new Vox(0, W, 0, H + 8, 0, 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const cut = y > H - 10 && Math.abs(x + 0.5 - W / 2) > W / 2 - (H - y) * 1.6; // the clipped top corners
      if (cut) continue;
      const edge = x === 0 || x === W - 1 || y === 0 || (y > H - 10 && Math.abs(x + 0.5 - W / 2) > W / 2 - (H - y) * 1.6 - 1.6);
      put(v, x, x, y, y, 0, 1, mix(BRASS_C, edge ? 0x5a3410 : x - y < -20 ? 0xfff0b0 : 0x8a5a1a, edge ? 0.5 : 0.15 + 0.12 * h3(x, y, 3)));
    }
    put(v, 16, 19, H - 7, H - 4, 0, 1, -1); // the hole
    put(v, 17, 18, H - 4, H + 7, 0, 0, 0x3a2418); // its string
    const g = String(grade.g).slice(0, 2), gw = textWidth(g) * 3;
    stampText(v, g, Math.round((W - gw) / 2), H - 11, 2, 3, mix(css(grade.color || '#e8dcc8'), 0x1c1024, 0.25), 3);
    const sc = `${score}`, sw = textWidth(sc);
    stampText(v, sc, Math.round((W - sw) / 2), 15, 2, 2, INK);
    const stars = Math.max(1, Math.min(5, Math.ceil(score / 20)));
    const STAR = ['..#..', '.###.', '#####', '.#.#.'];
    for (let i = 0; i < 5; i++) STAR.forEach((row, ry) => { for (let rx = 0; rx < 5; rx++) if (row[rx] === '#') v.set(3 + i * 6 + rx, 6 - ry, 2, i < stars ? 0xfff07a : 0x5a3a1a); });
    return v.geometry(true, [W / 2, H / 2, 0]);
  });
  return voxMesh(geo, vs);
}

/** A little slate with a count chalked on it (red when short). */
export function voxCount(n, have, vs = 0.0017) {
  const short = have < n;
  const geo = cached(`ck-count|${n}|${short}`, () => {
    const t = `${n}`, tw = textWidth(t), W = tw + 6, H = 13;
    const v = new Vox(0, W, 0, H, 0, 3);
    put(v, 0, W - 1, 0, H - 1, 0, 0, (x, y) => (x === 0 || y === 0 || x === W - 1 || y === H - 1 ? 0x7a4a2a : mix(0x2e3034, 0x4a4e54, h3(x, y, 5) * 0.4)));
    stampText(v, t, 3, H - 4, 1, 1, short ? 0xe85a3a : 0xece4d4);
    return v.geometry(true, [W / 2, H / 2, 0]);
  });
  return voxMesh(geo, vs);
}

/** The quick-work medallion: a brass disc, a hammer struck into it and two speed strokes. */
export function voxStamp(vs = 0.0021) {
  const geo = cached('ck-stamp', () => {
    const R = 7;
    const v = new Vox(-R, R + 1, -R, R + 1, 0, 3);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const r = Math.hypot(x + 0.5, y + 0.5);
      if (r > R) continue;
      put(v, x, x, y, y, 0, r > R - 1.5 ? 2 : 1, mix(BRASS_C, r > R - 1.5 ? 0x5a3410 : x - y < 0 ? 0xfff0b0 : 0x8a5a1a, 0.25));
    }
    const HAM = ['.###..', '.###..', '..#...', '..#...', '..#...', '..#...'];
    HAM.forEach((row, ry) => { for (let rx = 0; rx < 6; rx++) if (row[rx] === '#') v.set(rx - 3, 3 - ry, 2, 0x3a2410); });
    put(v, 2, 4, 1, 1, 2, 2, 0xfff0b0); put(v, 2, 3, -1, -1, 2, 2, 0xfff0b0);
    return v.geometry(true, [0.5, 0.5, 0]);
  });
  return voxMesh(geo, vs);
}

/** A leather hanger tab with a brass buckle. */
export function voxStrap(vs = 0.005) {
  const geo = cached('ck-strap', () => {
    const v = new Vox(0, 8, 0, 20, 0, 3);
    put(v, 1, 6, 0, 19, 0, 0, (x, y) => mix(0x7a4428, (x + y) % 5 === 0 ? 0x3a1e12 : 0xb07040, 0.25 + 0.2 * h3(x, y, 9)));
    for (let y = 2; y < 19; y += 3) { v.set(1, y, 1, 0xe8d0a0); v.set(6, y, 1, 0xe8d0a0); }
    put(v, 0, 7, 5, 8, 1, 1, (x, y) => (x === 0 || x === 7 || y === 5 || y === 8 ? 0xd8a840 : -1));
    return v.geometry(true, [4, 20, 0]);
  });
  return voxMesh(geo, vs);
}

const GLYPHS = {
  flame: ['...#...', '..##...', '..###..', '.#####.', '.##.##.', '##...##', '.#####.'],
  pick: ['#######', '#..#..#', '...#...', '...#...', '...#...', '...#...', '...#...'],
  blade: ['...#...', '..###..', '..###..', '..###..', '..###..', '.#####.', '...#...'],
};
/** The pattern board's planks (w × h m): dark oak boards, nail heads, chalk glyphs per row. */
export function voxBoard(w, h, glyphs = [], vs = 0.006) {
  const W = Math.round(w / vs), H = Math.round(h / vs);
  const geo = cached(`ck-board|${W}|${H}|${glyphs.map((g) => g.kind + g.y).join()}`, () => {
    const v = new Vox(0, W, 0, H, 0, 3);
    const pl = Math.round(H / 5);
    put(v, 0, W - 1, 0, H - 1, 0, 0, (x, y) => {
      const k = Math.floor(y / pl), gap = y % pl === 0;
      if (gap) return 0x1e120c;
      const base = [0x5a3420, 0x4e2c1a, 0x603822, 0x542f1c, 0x5c3420][k % 5];
      const g = Math.sin((x * 0.21 + k * 3.1) + Math.sin(y * 0.7 + k) * 1.4) * 0.5 + 0.5;
      let c = mix(base, g > 0.8 ? 0x2a160c : 0x7a4a2c, Math.abs(g - 0.5) * 0.35 + h3(x, y, k) * 0.08);
      if (y < 6 || y > H - 6) c = mix(c, 0x1c1010, 0.25); // soot along the edges
      return c;
    });
    for (let k = 0; k < 5; k++) for (const x of [3, W - 4]) v.set(x, k * pl + (pl >> 1), 1, 0x8a8490);
    for (const g of glyphs) {
      const rows = GLYPHS[g.kind] || GLYPHS.flame;
      const y0 = Math.round(H - g.y / (h * 1000) * H) + 3;
      rows.forEach((row, ry) => { for (let rx = 0; rx < 7; rx++) if (row[rx] === '#') v.set(5 + rx, y0 - ry, 1, mix(0xe8e0d0, 0xb8b0a0, h3(rx, ry, 2) * 0.5)); });
    }
    return v.geometry(true, [W / 2, H / 2, 0]);
  });
  return voxMesh(geo, vs);
}

/** The strike spot: a small cross of white-hot voxels laid on the work (unlit, it feeds the bloom). */
export function voxSpot(vs = 0.0032) {
  const geo = cached('ck-spot', () => {
    const v = new Vox(-3, 4, 0, 1, -3, 4);
    for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) {
      const d = Math.abs(x) + Math.abs(z);
      if (d <= 3) v.set(x, 0, z, d <= 1 ? 0xfffbe0 : d === 2 ? 0xffd860 : 0xff8a28);
    }
    return v.geometry(false, [0.5, 0, 0.5]);
  });
  const m = voxMesh(geo, vs, { basic: true, outline: false });
  return m;
}

/** The timing ring: a ring of ember voxels that closes on the spot. setR(r m), setColor(hex). */
export function voxRing(n = 28, cube = 0.0042) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(cube, cube * 0.6, cube), mat, n);
  mesh.frustumCulled = false;
  const M = new THREE.Matrix4();
  return {
    mesh,
    setR(r) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        M.makeTranslation(Math.cos(a) * r, 0, Math.sin(a) * r);
        mesh.setMatrixAt(i, M);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { mesh.geometry.dispose(); mat.dispose(); },
  };
}
