// The forge's (and the kitchen's) diegetic kit (wave 22, Direction v2: "the forge and cooking are
// done on the 3D stations themselves", "every UI hand-painted, high-res"). Nothing here is a flat
// panel: the readouts are painted objects that sit in the room.
//
//   itemGeo(key) → { geo, ext:[x,y,z], orient } | null   an item's real 3D model (src/ui/itemModels.js),
//                                                         normalized (largest side 1, centred, on y = 0)
//   itemObject(key, size, o) → Mesh                       that model as a lit, outlined prop, ~size m
//   paintDial / paintStrip / paintTag / paintLabel / paintCost   hand-painted canvases (hudPaint.js)
//   paintedPlane(canvas, w, h, o) → Mesh                  a painted card in the room (its own texture)
//   repaint(mesh, canvas)                                 swap a painted card's picture
//   glowDisc(color) / closingRing(color) → Mesh           the strike spot and its timing ring
import * as THREE from 'three';
import { itemMesh } from '../ui/itemModels.js';
import { voxelMaterial, setOutline } from '../gfx/Voxel.js';
import { iconCanvas } from '../ui/iconRender.js';
import { glowCss } from './blackbody.js';
import { surface, rr, plate, fill, bevel, outline, shadow, rivet, stitch, smooth, C, BRASS, PAPER, WOOD, IRON, LEATHER, rng } from '../ui/hudPaint.js';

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
  wrap.userData.mesh = m;
  wrap.userData.ext = g ? g.ext.map((e) => e * size) : [size, size, size];
  return wrap;
}

// ------------------------------------------------------------------ painted cards
const FONT = '"Jersey 15", "Mole Marks 15", "Tiny5", sans-serif';
const HAND = '"Tiny5", "Mole Marks", sans-serif';

export function canvasTexture(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

/** A painted card standing in the room (w × h m), lit by the room unless o.unlit. */
export function paintedPlane(cv, w, h, o = {}) {
  const tex = canvasTexture(cv);
  const mat = o.unlit
    ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.04, side: o.side ?? THREE.FrontSide, depthWrite: o.depthWrite ?? true })
    : new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.04, side: o.side ?? THREE.FrontSide, emissive: o.emissive ?? 0x000000, emissiveMap: o.emissive ? tex : null });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.userData.dynamic = true;
  m.renderOrder = o.renderOrder ?? 0;
  return m;
}

export function repaint(mesh, cv) {
  const old = mesh.material.map;
  const tex = canvasTexture(cv);
  mesh.material.map = tex;
  if (mesh.material.emissiveMap) mesh.material.emissiveMap = tex;
  mesh.material.needsUpdate = true;
  old?.dispose();
}

const ink = (g, a = 1) => { g.fillStyle = `rgba(34,20,42,${a})`; g.strokeStyle = `rgba(34,20,42,${a})`; };

/** Engraved words: a dark cut with a light lip under it. */
function engrave(g, text, x, y, size, o = {}) {
  g.save();
  g.font = `${size}px ${o.font || FONT}`;
  g.textAlign = o.align || 'center';
  g.textBaseline = 'middle';
  g.fillStyle = o.lip || 'rgba(255,240,200,.55)';
  g.fillText(text, x + size * 0.04, y + size * 0.07);
  g.fillStyle = o.col || 'rgba(40,22,26,.92)';
  g.fillText(text, x, y);
  g.restore();
}

/**
 * A round brass pyrometer: an aged paper face behind glass, an inked scale from cold to white heat
 * (the blackbody colours under the ticks), and the band to hold painted in as a gilt wedge.
 * band: [lo, hi] °C; maxT: the scale's top. The needle is a separate mesh.
 */
export function paintDial(band, maxT, seed = 3) {
  const S = 256, { cv, g } = surface(S, S, 4);
  const cx = S / 2, cy = S / 2, R0 = S * 0.47;
  const ring = new Path2D(); ring.arc(cx, cy, R0, 0, Math.PI * 2);
  shadow(g, ring, 2, 3, 3, 0.5);
  fill(g, ring, BRASS, { x: cx - R0, y: cy - R0, w: R0 * 2, h: R0 * 2 }, seed);
  bevel(g, ring, 2.2);
  outline(g, ring, 2.2);
  // knurled rim
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    g.strokeStyle = i % 2 ? 'rgba(80,44,10,.35)' : 'rgba(255,240,190,.3)';
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * (R0 - 1), cy + Math.sin(a) * (R0 - 1)); g.lineTo(cx + Math.cos(a) * (R0 - 6), cy + Math.sin(a) * (R0 - 6)); g.stroke();
  }
  const R1 = R0 * 0.83;
  const face = new Path2D(); face.arc(cx, cy, R1, 0, Math.PI * 2);
  fill(g, face, PAPER, { x: cx - R1, y: cy - R1, w: R1 * 2, h: R1 * 2 }, seed + 1);
  bevel(g, face, 2, 'rgba(60,30,10,.35)', 'rgba(255,240,210,.4)');
  outline(g, face, 1.6);
  const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25; // 270° sweep, cold at the lower left
  const ang = (t) => A0 + (A1 - A0) * Math.max(0, Math.min(1, t / maxT));
  // the colour of the heat, under the ticks
  for (let t = 0; t < maxT; t += maxT / 90) {
    g.strokeStyle = t < 450 ? 'rgba(70,60,66,.55)' : glowCss(t, 0.95);
    g.lineWidth = R1 * 0.12;
    g.beginPath(); g.arc(cx, cy, R1 * 0.72, ang(t), ang(t + maxT / 90) + 0.01); g.stroke();
  }
  // the band to hold: a gilt wedge with hatching and two pointers
  const b0 = ang(band[0]), b1 = ang(band[1]);
  g.save();
  g.beginPath(); g.arc(cx, cy, R1 * 0.95, b0, b1); g.arc(cx, cy, R1 * 0.56, b1, b0, true); g.closePath();
  g.fillStyle = 'rgba(250,214,96,.82)'; g.fill();
  g.clip();
  g.strokeStyle = 'rgba(120,70,10,.45)'; g.lineWidth = 1.4;
  for (let k = -S; k < S; k += 6) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + S, S); g.stroke(); }
  g.restore();
  g.beginPath(); g.arc(cx, cy, R1 * 0.95, b0, b1); g.arc(cx, cy, R1 * 0.56, b1, b0, true); g.closePath();
  g.lineWidth = 2.4; g.strokeStyle = C.ink; g.stroke();
  // ticks, inked by hand (a little uneven)
  const R = rng(seed + 9);
  for (let i = 0; i <= 30; i++) {
    const a = A0 + (A1 - A0) * (i / 30), big = i % 5 === 0;
    const r0 = R1 * (big ? 0.6 : 0.66), r1 = R1 * 0.86 + (R() - 0.5) * 1.5;
    ink(g, big ? 0.95 : 0.7); g.lineWidth = big ? 2.6 : 1.3;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
  }
  // a snowflake-cold blob at the start, a flame at the hot end
  const at = (a, r) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  const [fx, fy] = at(A1 + 0.18, R1 * 0.62);
  g.fillStyle = '#e8582a'; g.beginPath(); g.moveTo(fx, fy - 9); g.quadraticCurveTo(fx + 8, fy + 2, fx, fy + 7); g.quadraticCurveTo(fx - 8, fy + 2, fx, fy - 9); g.fill();
  g.fillStyle = '#ffd05a'; g.beginPath(); g.moveTo(fx, fy - 3); g.quadraticCurveTo(fx + 4, fy + 3, fx, fy + 6); g.quadraticCurveTo(fx - 4, fy + 3, fx, fy - 3); g.fill();
  const [sx, sy] = at(A0 - 0.18, R1 * 0.62);
  ink(g, 0.7); g.lineWidth = 2;
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI; g.beginPath(); g.moveTo(sx - Math.cos(a) * 6, sy - Math.sin(a) * 6); g.lineTo(sx + Math.cos(a) * 6, sy + Math.sin(a) * 6); g.stroke(); }
  // the maker's little cartouche and the glass's glint
  engrave(g, 'MOLE & SON', cx, cy + R1 * 0.5, 13, { font: HAND, col: 'rgba(60,34,30,.7)', lip: 'rgba(255,250,230,.4)' });
  const gl = g.createLinearGradient(cx - R1, cy - R1, cx + R1 * 0.2, cy);
  gl.addColorStop(0, 'rgba(255,255,255,.28)'); gl.addColorStop(0.5, 'rgba(255,255,255,.06)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gl; g.beginPath(); g.ellipse(cx - R1 * 0.25, cy - R1 * 0.3, R1 * 0.7, R1 * 0.42, -0.6, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; rivet(g, cx + Math.cos(a) * R0 * 0.915, cy + Math.sin(a) * R0 * 0.915, 4.2, { slot: a + 0.4 }); }
  return { cv, angle: (t) => -(ang(t) - Math.PI * 1.5) }; // needle rotation (z, about the centre, 0 = straight up)
}

/**
 * The temper chart: an enamelled iron plaque of glow colours, white-hot at the left, cold at the
 * right, the window to plunge in boxed with gilt brackets. range: [hot, cold] °C over the strip.
 */
export function paintStrip(band, range, seed = 5) {
  const W = 320, H = 96, { cv, g } = surface(W, H, 3);
  const body = rr(4, 6, W - 8, H - 14, 12, 0.8, seed);
  plate(g, body, IRON, { x: 4, y: 6, w: W - 8, h: H - 14 }, seed, { bevel: 1.8 });
  const x0 = 22, x1 = W - 22, y0 = 22, y1 = H - 30;
  const tx = (t) => x0 + (x1 - x0) * (range[0] - t) / (range[0] - range[1]);
  const R = rng(seed + 3);
  for (let x = x0; x < x1; x += 2) {
    const t = range[0] + (range[1] - range[0]) * (x - x0) / (x1 - x0);
    g.fillStyle = t < 450 ? `rgb(${58 + R() * 6},${48 + R() * 6},${52 + R() * 6})` : glowCss(t, 1);
    g.fillRect(x, y0 + (R() - 0.5), 2.4, y1 - y0);
  }
  const win = rr(x0, y0, x1 - x0, y1 - y0, 4, 0.5, seed + 1);
  outline(g, win, 2);
  bevel(g, win, 1.4, 'rgba(20,10,10,.5)', 'rgba(255,240,210,.35)');
  const a = tx(band[0]), b = tx(band[1]);
  g.lineWidth = 3.4; g.strokeStyle = '#f6d470';
  for (const [x, d] of [[a, -1], [b, 1]]) {
    g.beginPath(); g.moveTo(x - d * 6, y0 - 7); g.lineTo(x, y0 - 7); g.lineTo(x, y1 + 7); g.lineTo(x - d * 6, y1 + 7); g.stroke();
  }
  g.lineWidth = 1.2; g.strokeStyle = C.ink;
  for (const [x, d] of [[a, -1], [b, 1]]) { g.beginPath(); g.moveTo(x - d * 6, y0 - 9); g.lineTo(x + d * 1.5, y0 - 9); g.lineTo(x + d * 1.5, y1 + 9); g.lineTo(x - d * 6, y1 + 9); g.stroke(); }
  // a water-drop glyph over the window: plunge here
  const mx = (a + b) / 2, my = H - 15;
  g.fillStyle = '#7ac8f0'; g.beginPath(); g.moveTo(mx, my - 8); g.quadraticCurveTo(mx + 7, my + 1, mx, my + 6); g.quadraticCurveTo(mx - 7, my + 1, mx, my - 8); g.fill();
  g.lineWidth = 1.4; g.strokeStyle = C.ink; g.stroke();
  for (const x of [14, W - 14]) rivet(g, x, H / 2 - 4, 4, { iron: true });
  return { cv, u: (t) => (tx(t) / W) }; // 0..1 across the plaque
}

/** The quality tag: a brass tag on a string, the grade cut deep, the score, a row of stars. */
export function paintTag(grade, score, seed = 7) {
  const W = 160, H = 220, { cv, g } = surface(W, H, 3);
  // string
  g.lineWidth = 3; g.strokeStyle = '#2a1a14';
  g.beginPath(); g.moveTo(W / 2, 0); g.quadraticCurveTo(W / 2 + 6, 18, W / 2, 34); g.stroke();
  g.lineWidth = 1.8; g.strokeStyle = '#c8a870';
  g.beginPath(); g.moveTo(W / 2, 0); g.quadraticCurveTo(W / 2 + 6, 18, W / 2, 34); g.stroke();
  const p = smooth([[W * 0.5, 26], [W * 0.86, 52], [W * 0.9, H * 0.86], [W * 0.78, H - 8], [W * 0.22, H - 8], [W * 0.1, H * 0.86], [W * 0.14, 52]]);
  plate(g, p, BRASS, { x: 10, y: 26, w: W - 20, h: H - 34 }, seed, { bevel: 2 });
  const hole = new Path2D(); hole.arc(W / 2, 46, 7, 0, Math.PI * 2);
  g.fillStyle = '#20140e'; g.fill(hole); bevel(g, hole, 1.2, 'rgba(0,0,0,.6)', 'rgba(255,240,200,.5)');
  engrave(g, grade.g, W / 2, 106, 84, { col: grade.color ? shadeCss(grade.color) : 'rgba(40,22,26,.92)' });
  engrave(g, `${score}%`, W / 2, 162, 30);
  const stars = Math.max(1, Math.min(5, Math.ceil(score / 20)));
  for (let i = 0; i < 5; i++) {
    const x = W / 2 + (i - 2) * 22, y = 192, on = i < stars;
    const sp = new Path2D();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 4 : 9.5; k ? sp.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : sp.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    sp.closePath();
    g.fillStyle = on ? '#fff0a0' : 'rgba(60,36,20,.45)'; g.fill(sp);
    g.lineWidth = 1.4; g.strokeStyle = C.ink; g.stroke(sp);
  }
  return cv;
}
function shadeCss(hex) {
  const n = parseInt(hex.slice(1), 16);
  const k = 0.42;
  return `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`;
}

/** A torn paper label pinned under a pattern: the name in ink, an optional red-inked reason line. */
export function paintLabel(name, why = null, seed = 11) {
  const W = 300, H = why ? 104 : 64, { cv, g } = surface(W, H, 3);
  const R = rng(seed);
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push([6 + (i / 12) * (W - 12), 6 + (R() - 0.5) * 3]);
  for (let i = 0; i <= 4; i++) pts.push([W - 6 + (R() - 0.5) * 3, 6 + (i / 4) * (H - 12)]);
  for (let i = 12; i >= 0; i--) pts.push([6 + (i / 12) * (W - 12), H - 6 + (R() - 0.5) * 4]);
  for (let i = 4; i >= 0; i--) pts.push([6 + (R() - 0.5) * 3, 6 + (i / 4) * (H - 12)]);
  const p = smooth(pts);
  plate(g, p, PAPER, { x: 6, y: 6, w: W - 12, h: H - 12 }, seed, { bevel: 1.2, ow: 1.4 });
  rivet(g, W / 2, 13, 4.5, { iron: true });
  engrave(g, name, W / 2, 38, name.length > 18 ? 25 : 30, { col: 'rgba(40,22,26,.95)', lip: 'rgba(255,250,230,.6)' });
  if (why) engrave(g, why, W / 2, 76, why.length > 26 ? 18 : 21, { font: HAND, col: 'rgba(150,40,30,.95)', lip: 'rgba(255,250,230,.5)' });
  return cv;
}

/**
 * What a pattern takes, on a little paper slip: each input's own 3D render, and under it a tally
 * of chalk strokes, one per piece (filled in for those you have, hollow for the missing ones).
 * ins: [{ id, n, have }]. arrows: little cycle arrows (the metal can be changed).
 */
export function paintCost(ins, seed = 13, arrows = false) {
  const n = Math.max(1, ins.length), W = 64 * n + 16, H = 104, { cv, g } = surface(W, H, 3);
  const p = rr(4, 4, W - 8, H - 8, 9, 0.9, seed);
  plate(g, p, PAPER, { x: 4, y: 4, w: W - 8, h: H - 8 }, seed, { bevel: 1, ow: 1.3 });
  ins.forEach((x, i) => {
    const cx = 8 + 64 * i + 32;
    const ic = iconCanvas(x.id, 96);
    if (ic) g.drawImage(ic, cx - 26, 8, 52, 52);
    const short = x.have < x.n;
    // tally: up to 5 strokes per row
    const k = Math.min(10, x.n);
    for (let s = 0; s < k; s++) {
      const row = Math.floor(s / 5), col = s % 5;
      const sx = cx - 18 + col * 9, sy = 66 + row * 16;
      g.lineWidth = 3.4;
      g.strokeStyle = s < x.have ? 'rgba(40,22,26,.9)' : 'rgba(170,40,30,.85)';
      if (s < x.have) { g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + 1.5, sy + 12); g.stroke(); }
      else { g.lineWidth = 1.6; g.beginPath(); g.moveTo(sx - 1.5, sy); g.lineTo(sx + 2.5, sy + 12); g.moveTo(sx + 2.5, sy); g.lineTo(sx - 1.5, sy + 12); g.stroke(); }
    }
    if (x.n > 10) engrave(g, `${x.n}`, cx + 22, 76, 18);
    if (short) { g.lineWidth = 2; g.strokeStyle = 'rgba(170,40,30,.5)'; g.beginPath(); g.arc(cx, 34, 28, 0, Math.PI * 2); g.stroke(); }
  });
  if (arrows) {
    for (const [x, d] of [[12, -1], [W - 12, 1]]) {
      g.fillStyle = '#7a4a22'; g.beginPath(); g.moveTo(x + d * 6, 34); g.lineTo(x - d * 3, 26); g.lineTo(x - d * 3, 42); g.closePath(); g.fill();
      g.lineWidth = 1.3; g.strokeStyle = C.ink; g.stroke();
    }
  }
  return { cv, w: W, h: H };
}

/** The quick-work stamp: a brass medallion with a hammer and two speed strokes. */
export function paintStamp(seed = 17) {
  const S = 96, { cv, g } = surface(S, S, 3);
  const c = new Path2D(); c.arc(S / 2, S / 2, S * 0.44, 0, Math.PI * 2);
  plate(g, c, BRASS, { x: 4, y: 4, w: S - 8, h: S - 8 }, seed, { bevel: 2 });
  const c2 = new Path2D(); c2.arc(S / 2, S / 2, S * 0.34, 0, Math.PI * 2);
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(80,44,10,.6)'; g.stroke(c2);
  g.save(); g.translate(S / 2 + 4, S / 2 + 2); g.rotate(-0.7);
  g.fillStyle = '#4a3a3a'; g.fillRect(-3, -4, 6, 30); g.strokeStyle = C.ink; g.lineWidth = 1.4; g.strokeRect(-3, -4, 6, 30);
  g.fillStyle = '#6a6672'; g.fillRect(-14, -16, 28, 13); g.strokeRect(-14, -16, 28, 13);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(-13, -15, 26, 3);
  g.restore();
  g.lineWidth = 3; g.strokeStyle = '#7a3a1a';
  for (const y of [34, 44, 54]) { g.beginPath(); g.moveTo(16, y); g.lineTo(30 - (y - 34) * 0.2, y); g.stroke(); }
  return cv;
}

/** A painted board face: dark planks with grain, nail heads, chalk doodles and soot. */
export function paintBoard(W, H, glyphs = [], seed = 21) {
  const { cv, g } = surface(W, H, 2);
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const y = (H / planks) * i, h = H / planks;
    const p = rr(1, y + 1, W - 2, h - 2, 3, 0.6, seed + i);
    fill(g, p, { ...WOOD, lt: '#8a5634', mid: '#64381f', dk: '#421f12' }, { x: 0, y, w: W, h }, seed + i, { vert: false });
    bevel(g, p, 1.4);
    outline(g, p, 1.6, 'rgba(24,12,14,.9)');
    for (const x of [14, W - 14]) rivet(g, x, y + h / 2, 3.6, { iron: true });
  }
  // soot from the hearth along the bottom-left
  const sg = g.createRadialGradient(0, H, 0, 0, H, W * 0.7);
  sg.addColorStop(0, 'rgba(10,6,8,.45)'); sg.addColorStop(1, 'rgba(10,6,8,0)');
  g.fillStyle = sg; g.fillRect(0, 0, W, H);
  // chalk row glyphs at the left: flame (smelt), pick (tools), blade (arms)
  const chalk = (fn) => { g.save(); g.lineWidth = 3; g.strokeStyle = 'rgba(240,232,214,.82)'; g.lineCap = 'round'; g.beginPath(); fn(); g.stroke(); g.restore(); };
  for (const gl of glyphs) {
    const { kind, x, y, s } = gl;
    if (kind === 'flame') chalk(() => { g.moveTo(x, y - s); g.quadraticCurveTo(x + s * 0.8, y + s * 0.1, x, y + s * 0.7); g.quadraticCurveTo(x - s * 0.8, y + s * 0.1, x, y - s); g.moveTo(x, y); g.quadraticCurveTo(x + s * 0.3, y + s * 0.4, x, y + s * 0.55); });
    else if (kind === 'pick') chalk(() => { g.moveTo(x - s * 0.9, y - s * 0.2); g.quadraticCurveTo(x, y - s * 0.75, x + s * 0.9, y - s * 0.2); g.moveTo(x, y - s * 0.55); g.lineTo(x, y + s * 0.9); });
    else if (kind === 'blade') chalk(() => { g.moveTo(x, y - s); g.lineTo(x + s * 0.2, y + s * 0.35); g.lineTo(x - s * 0.2, y + s * 0.35); g.closePath(); g.moveTo(x - s * 0.45, y + s * 0.4); g.lineTo(x + s * 0.45, y + s * 0.4); g.moveTo(x, y + s * 0.4); g.lineTo(x, y + s * 0.9); });
  }
  // a smith's tally of work done, scratched in the corner, and a chalk smear
  g.save(); g.globalAlpha = 0.5; g.strokeStyle = '#efe6d2'; g.lineWidth = 2;
  for (let i = 0; i < 7; i++) { const x = W - 70 + i * 7; g.beginPath(); g.moveTo(x, H - 26); g.lineTo(x + 2, H - 10); g.stroke(); }
  g.beginPath(); g.moveTo(W - 74, H - 12); g.lineTo(W - 20, H - 24); g.stroke();
  g.restore();
  return cv;
}

/** Leather-wrapped hanger strap (the board's chain is 3D; this paints the leather tabs). */
export function paintStrap(W = 40, H = 90, seed = 23) {
  const { cv, g } = surface(W, H, 3);
  const p = rr(4, 2, W - 8, H - 4, 6, 0.6, seed);
  plate(g, p, LEATHER, { x: 4, y: 2, w: W - 8, h: H - 4 }, seed, { bevel: 1.2 });
  stitch(g, rr(8, 6, W - 16, H - 12, 4, 0.4, seed + 1), { len: 2.6, gap: 2 });
  rivet(g, W / 2, H * 0.25, 4); rivet(g, W / 2, H * 0.75, 4);
  return cv;
}

// ------------------------------------------------------------------ the strike spot and ring
function radialCanvas(stops, S = 128) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (const [k, c] of stops) rg.addColorStop(k, c);
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  return cv;
}
/** A glowing spot to lay on the metal (additive, faces up; scale it to size in m). */
export function glowDisc(color = 0xffe080) {
  const cv = radialCanvas([[0, 'rgba(255,255,240,1)'], [0.25, 'rgba(255,230,150,.95)'], [0.55, 'rgba(255,150,40,.45)'], [1, 'rgba(255,90,20,0)']]);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: canvasTexture(cv), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 30;
  return m;
}
/** A thin glowing ring (radius 1 before scaling) that closes on the spot. */
export function closingRing(color = 0xfff2c0) {
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,1)';
  g.lineWidth = 9;
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 10, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.5)';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(S / 2 + Math.cos(a) * (S / 2 - 22), S / 2 + Math.sin(a) * (S / 2 - 22)); g.lineTo(S / 2 + Math.cos(a) * (S / 2 - 34), S / 2 + Math.sin(a) * (S / 2 - 34)); g.stroke(); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: canvasTexture(cv), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 31;
  return m;
}

/** A needle for the dial (a tapered iron pointer with a brass boss), pointing +y, ~len m. */
export function needleMesh(len = 0.05) {
  const grp = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-len * 0.06, -len * 0.18); shape.lineTo(len * 0.06, -len * 0.18); shape.lineTo(len * 0.018, len); shape.lineTo(-len * 0.018, len); shape.closePath();
  const n = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: len * 0.04, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: 0x2a2024 }));
  const tip = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: len * 0.045, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: 0xc83a22 }));
  tip.scale.set(0.6, 0.35, 1); tip.position.y = len * 0.64;
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(len * 0.11, len * 0.12, len * 0.08, 18), new THREE.MeshLambertMaterial({ color: 0xd8a840 }));
  boss.rotation.x = Math.PI / 2; boss.position.z = len * 0.05;
  grp.add(n, tip, boss);
  return grp;
}

export const DIAL_FONT = FONT;
