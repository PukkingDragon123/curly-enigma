// The always-on HUD's hi-res painted art (wave 22, Direction v2: "every single UI detailed, high-res,
// hand-painted"). Every piece is painted on a 2D canvas at the device's own resolution (CSS size ×
// devicePixelRatio, a little over) in layers, the way a painter would: a lit base tone, soft mottling,
// the material's own marks (pebbled grain and creases in leather, brushed lines, scratches and patina
// in brass, grain and knots in walnut, fibres and stains in paper), worn lighter edges, a darker
// burnished rim, stitching, rivets, and a plum outline. Seeded, so a piece looks the same every time.
//
//   surface(w, h) → { cv, g }               a canvas of w × h CSS px (g draws in CSS px)
//   PIECES[name](...) → canvas              the objects: purse, counter, plaque, ring, glass, north,
//                                           strap, loop, buckle, beltTip, pack, book, journal, plumb,
//                                           mouse, tag, poster...
//   url(name, ...args) → data URL (cached)  nine(name) → { url, slice } for border-image (3× CSS px)
const DPR = () => Math.max(1, Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
const OVER = 1.5;
export const NINE_K = 3; // nine-slice art: image px per CSS px (CSS slices are borders × 3)

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 7;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export function surface(w, h, k = DPR() * OVER) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
  const g = cv.getContext('2d');
  g.scale(k, k);
  g.lineJoin = 'round'; g.lineCap = 'round';
  return { cv, g, k, w, h };
}

// ------------------------------------------------------------------ colours
export const C = {
  ink: '#22142a', plum: '#3a2240', plumMid: '#5a3658', cream: '#fff0d2', creamDk: '#f2dcae',
  leatherL: '#b07a48', leather: '#8a5432', leatherD: '#5a3020', leatherDD: '#3a1c16',
  tanL: '#d8b07a', tan: '#b88a56', tanD: '#7a5432',
  brassL: '#fbe6a4', brass: '#e2b45a', brassM: '#b8862e', brassD: '#7a5218', brassDD: '#4a3010',
  ironL: '#a8a2a8', iron: '#6e6872', ironD: '#433c48', ironDD: '#2a2430',
  woodL: '#a86e40', wood: '#7e4c2c', woodD: '#55301c', woodDD: '#3a1e14',
  paperL: '#fbecc8', paper: '#efd8a6', paperD: '#c9a46c', paperDD: '#8a6438',
  red: '#b8402e', redD: '#6e1c1c', green: '#4e7a3c', greenD: '#2a4422', thread: '#f0d8a0',
};
const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// ------------------------------------------------------------------ paths
/** A smooth closed path through points (midpoint quadratics): the hand-cut shapes. */
export function smooth(pts, closed = true) {
  const p = new Path2D(), n = pts.length;
  if (!closed) {
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; p.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
    p.lineTo(pts[n - 1][0], pts[n - 1][1]);
    return p;
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let m = mid(pts[n - 1], pts[0]);
  p.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; m = mid(a, b); p.quadraticCurveTo(a[0], a[1], m[0], m[1]); }
  p.closePath();
  return p;
}
/** Points round a rounded rectangle, each nudged a little (seeded): an edge cut by hand. */
export function rrPts(x, y, w, h, r, wob = 0.5, seed = 1) {
  const R = rng(seed), pts = [];
  r = Math.min(r, w / 2, h / 2);
  const corners = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
  const ph = R() * 6;
  for (const [cx, cy, a0] of corners) {
    for (let k = 0; k <= 4; k++) {
      const a = a0 + (k / 4) * (Math.PI / 2);
      const j = wob * (Math.sin(cx * 0.37 + cy * 0.21 + k + ph) * 0.6 + (R() - 0.5) * 0.8);
      pts.push([cx + Math.cos(a) * (r + j), cy + Math.sin(a) * (r + j)]);
    }
    // a couple of points along the straight side after the corner
    const nx = corners[(corners.findIndex((c) => c[0] === cx && c[1] === cy) + 1) % 4];
    const ax = cx + Math.cos(a0 + Math.PI / 2) * r, ay = cy + Math.sin(a0 + Math.PI / 2) * r;
    const bx = nx[0] + Math.cos(nx[2]) * r, by = nx[1] + Math.sin(nx[2]) * r;
    const len = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.floor(len / 14));
    for (let s = 1; s < steps; s++) {
      const t = s / steps, nxv = (by - ay) / len, nyv = -(bx - ax) / len, j = wob * (R() - 0.5) * 1.2;
      pts.push([ax + (bx - ax) * t + nxv * j, ay + (by - ay) * t + nyv * j]);
    }
  }
  return pts;
}
export const rr = (x, y, w, h, r, wob = 0.5, seed = 1) => smooth(rrPts(x, y, w, h, r, wob, seed));
const ellPath = (cx, cy, rx, ry) => { const p = new Path2D(); p.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); return p; };

// ------------------------------------------------------------------ materials
/**
 * Paint a material into a path: lit base (top-left), mottling, the material's marks, a burnished
 * rim. box: { x, y, w, h } the area the path covers. M: a material below.
 */
export function fill(g, path, M, box, seed = 1, o = {}) {
  const R = rng(seed), { x, y, w, h } = box;
  g.save();
  g.clip(path);
  const ang = o.dir ?? 0.6; // light direction: from top-left
  const lg = g.createLinearGradient(x, y, x + w * ang, y + h);
  lg.addColorStop(0, M.lt); lg.addColorStop(0.5, M.mid); lg.addColorStop(1, M.dk);
  g.fillStyle = lg;
  g.fillRect(x - 2, y - 2, w + 4, h + 4);
  // mottling: soft dabs of the light and dark tones
  const nb = Math.round(Math.min(90, (w * h) / 220) * (M.mottle ?? 1));
  for (let i = 0; i < nb; i++) {
    const cx = x + R() * w, cy = y + R() * h, r = (0.08 + R() * 0.22) * Math.max(8, Math.min(w, h));
    const col = R() < 0.5 ? M.lt : M.dk, a = 0.05 + R() * 0.1;
    const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, hexA(col, a)); rg.addColorStop(1, hexA(col, 0));
    g.fillStyle = rg;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  M.marks?.(g, box, R, o);
  // the burnished rim: darker in toward the edge
  if (M.rim) {
    g.lineWidth = M.rim * 2;
    g.strokeStyle = hexA(M.edge || M.dk, 0.55);
    g.filter = `blur(${M.rim * 0.7}px)`;
    g.stroke(path);
    g.filter = 'none';
  }
  g.restore();
}
/** Bevel: a light line inside the top-left edges, a dark one inside the bottom-right. */
export function bevel(g, path, w = 1.4, hi = 'rgba(255,240,210,.45)', lo = 'rgba(34,20,42,.5)') {
  g.save();
  g.clip(path);
  g.lineWidth = w * 2;
  g.translate(w * 0.8, w * 0.8); g.strokeStyle = hi; g.stroke(path);
  g.translate(-w * 1.6, -w * 1.6); g.strokeStyle = lo; g.stroke(path);
  g.restore();
}
export function outline(g, path, w = 1.6, col = C.ink) { g.lineWidth = w; g.strokeStyle = col; g.stroke(path); }
/** A soft cast shadow of the path, down and right. */
export function shadow(g, path, dx = 1.5, dy = 2.5, blur = 2.5, a = 0.45) {
  g.save();
  g.translate(dx, dy);
  g.filter = `blur(${blur}px)`;
  g.fillStyle = `rgba(20,10,24,${a})`;
  g.fill(path);
  g.restore();
}
/** Running stitches along a path (thread over its own little shadow and holes). */
export function stitch(g, path, o = {}) {
  const len = o.len ?? 3.2, gap = o.gap ?? 2.6, w = o.w ?? 1.1;
  g.save();
  g.lineCap = 'round';
  g.setLineDash([len, gap]);
  g.lineWidth = w + 0.9; g.strokeStyle = 'rgba(30,14,20,.55)';
  g.translate(0.5, 0.7); g.stroke(path); g.translate(-0.5, -0.7);
  g.lineWidth = w; g.strokeStyle = o.col ?? C.thread;
  g.stroke(path);
  g.lineWidth = w * 0.45; g.strokeStyle = 'rgba(255,250,235,.55)';
  g.translate(-0.25, -0.3); g.stroke(path);
  g.restore();
}
/** A domed rivet / screw head. slot: a screw's slot angle (null: a rivet). */
export function rivet(g, x, y, r, o = {}) {
  const M = o.iron ? [C.ironL, C.iron, C.ironDD] : [C.brassL, C.brass, C.brassDD];
  g.save();
  g.fillStyle = 'rgba(20,10,24,.45)';
  g.beginPath(); g.arc(x + r * 0.25, y + r * 0.35, r * 1.05, 0, Math.PI * 2); g.fill();
  const rg = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  rg.addColorStop(0, M[0]); rg.addColorStop(0.55, M[1]); rg.addColorStop(1, M[2]);
  g.fillStyle = rg;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.lineWidth = Math.max(0.6, r * 0.22); g.strokeStyle = C.ink; g.stroke();
  if (o.slot != null) {
    g.lineWidth = Math.max(0.6, r * 0.28); g.strokeStyle = hexA(C.ink, 0.8);
    g.beginPath(); g.moveTo(x - Math.cos(o.slot) * r * 0.62, y - Math.sin(o.slot) * r * 0.62); g.lineTo(x + Math.cos(o.slot) * r * 0.62, y + Math.sin(o.slot) * r * 0.62); g.stroke();
  }
  g.fillStyle = 'rgba(255,248,225,.85)';
  g.beginPath(); g.arc(x - r * 0.38, y - r * 0.42, r * 0.22, 0, Math.PI * 2); g.fill();
  g.restore();
}
/** A thin scratch / crease: a dark line with a light companion just below it. */
function crease(g, pts, a = 0.35, w = 0.8, light = 'rgba(255,236,200,') {
  const p = smooth(pts, false);
  g.lineWidth = w; g.strokeStyle = `rgba(36,16,22,${a})`; g.stroke(p);
  g.save(); g.translate(0.4, 0.8); g.lineWidth = w * 0.8; g.strokeStyle = `${light}${a * 0.6})`; g.stroke(p); g.restore();
}

export const LEATHER = {
  lt: C.leatherL, mid: C.leather, dk: C.leatherD, edge: C.leatherDD, rim: 3,
  marks(g, { x, y, w, h }, R) {
    // pebbled grain: little crescents, dark and light
    const n = Math.min(900, (w * h) / 9);
    for (let i = 0; i < n; i++) {
      const px = x + R() * w, py = y + R() * h, r = 0.5 + R() * 1.1;
      g.strokeStyle = R() < 0.55 ? `rgba(40,18,16,${0.1 + R() * 0.14})` : `rgba(255,226,180,${0.06 + R() * 0.1})`;
      g.lineWidth = 0.55;
      g.beginPath(); g.arc(px, py, r, R() * 6, R() * 6 + 2.2); g.stroke();
    }
    // creases and scuffs
    const nc = Math.max(2, Math.round((w * h) / 2600));
    for (let i = 0; i < nc; i++) {
      const sx = x + R() * w, sy = y + R() * h, a = R() * Math.PI, L = 6 + R() * Math.min(26, w * 0.4);
      const pts = [];
      for (let k = 0; k <= 4; k++) pts.push([sx + Math.cos(a) * L * (k / 4) + (R() - 0.5) * 2.2, sy + Math.sin(a) * L * (k / 4) + (R() - 0.5) * 2.2]);
      crease(g, pts, 0.18 + R() * 0.2, 0.7 + R() * 0.5);
    }
    // a few pale scuffs (worn spots)
    for (let i = 0; i < nc; i++) {
      const cx = x + R() * w, cy = y + R() * h, r = 2 + R() * 5;
      const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, 'rgba(255,224,170,.16)'); rg.addColorStop(1, 'rgba(255,224,170,0)');
      g.fillStyle = rg; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  },
};
export const LEATHER_DK = { ...LEATHER, lt: '#7a4a2e', mid: '#5a3220', dk: '#3a1e16', edge: '#24100c' };
export const LEATHER_TAN = { ...LEATHER, lt: '#e2bc84', mid: '#c0905a', dk: '#8a5a34', edge: '#5a3420' };
export const BRASS = {
  lt: C.brassL, mid: C.brass, dk: C.brassD, edge: C.brassDD, rim: 1.6, mottle: 0.7,
  marks(g, { x, y, w, h }, R) {
    // brushed: fine lines along the length
    const horiz = w >= h;
    for (let i = 0; i < (horiz ? h : w) * 1.6; i++) {
      const t = R();
      g.strokeStyle = R() < 0.5 ? 'rgba(255,246,210,.1)' : 'rgba(90,50,10,.1)';
      g.lineWidth = 0.5;
      g.beginPath();
      if (horiz) { const yy = y + t * h, x0 = x + R() * w * 0.5; g.moveTo(x0, yy); g.lineTo(x0 + w * (0.3 + R() * 0.6), yy + (R() - 0.5)); }
      else { const xx = x + t * w, y0 = y + R() * h * 0.5; g.moveTo(xx, y0); g.lineTo(xx + (R() - 0.5), y0 + h * (0.3 + R() * 0.6)); }
      g.stroke();
    }
    // scratches
    for (let i = 0; i < Math.max(2, (w * h) / 900); i++) {
      const sx = x + R() * w, sy = y + R() * h, a = R() * Math.PI, L = 3 + R() * 9;
      g.strokeStyle = 'rgba(255,250,225,.4)'; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(a) * L, sy + Math.sin(a) * L); g.stroke();
    }
    // a soft specular sheen across the top-left
    const sg = g.createLinearGradient(x, y, x + w, y + h);
    sg.addColorStop(0.18, 'rgba(255,252,230,0)'); sg.addColorStop(0.3, 'rgba(255,252,230,.28)'); sg.addColorStop(0.42, 'rgba(255,252,230,0)');
    g.fillStyle = sg; g.fillRect(x, y, w, h);
    // patina in the corners
    for (let i = 0; i < 4; i++) {
      const cx = x + (i & 1 ? w : 0) + (R() - 0.5) * 6, cy = y + (i & 2 ? h : 0) + (R() - 0.5) * 6, r = 4 + R() * 6;
      const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, 'rgba(70,90,50,.28)'); rg.addColorStop(1, 'rgba(70,90,50,0)');
      g.fillStyle = rg; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  },
};
export const IRON = {
  lt: C.ironL, mid: C.iron, dk: C.ironD, edge: C.ironDD, rim: 1.8,
  marks(g, { x, y, w, h }, R) {
    // hammer dimples
    for (let i = 0; i < (w * h) / 60; i++) {
      const cx = x + R() * w, cy = y + R() * h, r = 1.2 + R() * 2.2;
      const rg = g.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 0, cx, cy, r);
      rg.addColorStop(0, 'rgba(230,226,236,.16)'); rg.addColorStop(0.7, 'rgba(20,16,26,.12)'); rg.addColorStop(1, 'rgba(20,16,26,0)');
      g.fillStyle = rg; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    // rust in specks near the edges
    for (let i = 0; i < (w + h) / 4; i++) {
      const e = R() < 0.5, cx = e ? x + R() * w : x + (R() < 0.5 ? R() * 4 : w - R() * 4), cy = e ? y + (R() < 0.5 ? R() * 4 : h - R() * 4) : y + R() * h;
      g.fillStyle = `rgba(150,70,30,${0.15 + R() * 0.25})`;
      g.beginPath(); g.arc(cx, cy, 0.4 + R() * 1.1, 0, Math.PI * 2); g.fill();
    }
  },
};
export const WOOD = {
  lt: C.woodL, mid: C.wood, dk: C.woodD, edge: C.woodDD, rim: 2.4, mottle: 0.6,
  marks(g, { x, y, w, h }, R, o = {}) {
    const vert = o.vert ?? h > w;
    const L = vert ? h : w, A = vert ? w : h;
    // grain: long wavy lines across the length
    for (let i = 0; i < A / 1.6; i++) {
      const off = R() * A, ph = R() * 6, amp = 0.6 + R() * 1.6, fr = 0.03 + R() * 0.05;
      g.strokeStyle = R() < 0.6 ? `rgba(40,18,10,${0.12 + R() * 0.16})` : `rgba(240,190,130,${0.06 + R() * 0.08})`;
      g.lineWidth = 0.5 + R() * 0.7;
      g.beginPath();
      for (let s = 0; s <= L; s += 3) {
        const v = off + Math.sin(s * fr + ph) * amp + Math.sin(s * fr * 2.7 + ph * 2) * amp * 0.3;
        if (vert) (s ? g.lineTo(x + v, y + s) : g.moveTo(x + v, y + s)); else (s ? g.lineTo(x + s, y + v) : g.moveTo(x + s, y + v));
      }
      g.stroke();
    }
    // a knot or two
    for (let i = 0; i < Math.max(1, Math.round((w * h) / 5000)); i++) {
      const cx = x + (0.2 + R() * 0.6) * w, cy = y + (0.2 + R() * 0.6) * h, rx = vert ? 1.6 + R() * 2 : 3 + R() * 4, ry = vert ? 3 + R() * 4 : 1.6 + R() * 2;
      for (let k = 3; k >= 1; k--) { g.strokeStyle = `rgba(40,18,10,${0.18 + 0.1 * (3 - k)})`; g.lineWidth = 0.7; g.beginPath(); g.ellipse(cx, cy, rx * k * 0.6, ry * k * 0.6, 0, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = 'rgba(40,18,10,.45)'; g.beginPath(); g.ellipse(cx, cy, rx * 0.4, ry * 0.4, 0, 0, Math.PI * 2); g.fill();
    }
  },
};
export const PAPER = {
  lt: C.paperL, mid: C.paper, dk: C.paperD, edge: C.paperDD, rim: 3.4, mottle: 1.2,
  marks(g, { x, y, w, h }, R) {
    for (let i = 0; i < (w * h) / 14; i++) {
      const px = x + R() * w, py = y + R() * h, a = R() * Math.PI, L = 1 + R() * 3;
      g.strokeStyle = R() < 0.5 ? `rgba(120,80,40,${0.06 + R() * 0.08})` : `rgba(255,252,236,${0.1 + R() * 0.1})`;
      g.lineWidth = 0.45;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L); g.stroke();
    }
    // a tea stain or two
    for (let i = 0; i < Math.max(1, (w * h) / 6000); i++) {
      const cx = x + R() * w, cy = y + R() * h, r = 5 + R() * 10;
      g.strokeStyle = 'rgba(150,100,50,.14)'; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(cx, cy, r, r * (0.7 + R() * 0.3), R() * 3, 0, Math.PI * 2); g.stroke();
      const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, 'rgba(170,120,60,.08)'); rg.addColorStop(1, 'rgba(170,120,60,0)');
      g.fillStyle = rg; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  },
};
export const RECESS = { lt: '#3a2430', mid: '#2a1824', dk: '#1a0e16', edge: '#0e060c', rim: 2.5, mottle: 0.5 };

/** A whole plate: shadow, material, bevel, outline. Returns the path. */
export function plate(g, path, M, box, seed, o = {}) {
  if (o.shadow !== false) shadow(g, path, o.sx ?? 1.2, o.sy ?? 2.2, o.blur ?? 2.2, o.sa ?? 0.42);
  fill(g, path, M, box, seed, o);
  bevel(g, path, o.bevel ?? 1.4, o.hi, o.lo);
  if (o.outline !== false) outline(g, path, o.ow ?? 1.5, o.oc ?? C.ink);
  return path;
}
/** A recessed well (inset): dark with an inner shadow on its top-left and a lit lip bottom-right. */
export function well(g, path, box, seed, M = RECESS) {
  fill(g, path, M, box, seed);
  bevel(g, path, 1.6, 'rgba(10,4,10,.6)', 'rgba(255,230,180,.28)');
  outline(g, path, 1, hexA(C.ink, 0.9));
}

// ------------------------------------------------------------------ cache
const urls = new Map();
export function cached(key, make) {
  if (urls.has(key)) return urls.get(key);
  let u = '';
  try { u = make().toDataURL('image/png'); } catch (e) { console.warn('hudPaint', key, e); }
  urls.set(key, u);
  return u;
}
