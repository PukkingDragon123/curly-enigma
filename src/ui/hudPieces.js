// The HUD's objects, painted hi-res (wave 22) with the kit in ./hudPaint.js. Each returns a canvas of
// w × h CSS px at the device's resolution; nine-slice pieces are painted at NINE_K image px per CSS
// px so the stylesheet's slices are the CSS borders × 3. Seeded: the same piece every time.
import {
  surface, rng, smooth, rr, rrPts, fill, bevel, outline, shadow, stitch, rivet, plate, well,
  C, LEATHER, LEATHER_DK, LEATHER_TAN, BRASS, IRON, WOOD, PAPER, NINE_K,
} from './hudPaint.js';

const TAU = Math.PI * 2;
const circ = (cx, cy, r) => { const p = new Path2D(); p.arc(cx, cy, r, 0, TAU); return p; };
const ell = (cx, cy, rx, ry, rot = 0) => { const p = new Path2D(); p.ellipse(cx, cy, rx, ry, rot, 0, TAU); return p; };
const glint = (g, x, y, r) => {
  g.save();
  const rg = g.createRadialGradient(x, y, 0, x, y, r);
  rg.addColorStop(0, 'rgba(255,252,236,.95)'); rg.addColorStop(0.35, 'rgba(255,240,200,.45)'); rg.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
  g.strokeStyle = 'rgba(255,252,236,.8)'; g.lineWidth = 0.7;
  g.beginPath(); g.moveTo(x - r * 0.9, y); g.lineTo(x + r * 0.9, y); g.moveTo(x, y - r * 0.9); g.lineTo(x, y + r * 0.9); g.stroke();
  g.restore();
};

/** A gold coin face-on (or squeezed: sx < 1 for a turning frame). */
export function coinOn(g, cx, cy, r, sx = 1, seed = 3) {
  const R = rng(seed);
  const edge = ell(cx + r * 0.12 * (1 - sx), cy, r * sx + r * 0.12 * (1 - sx) * 0.6, r);
  g.fillStyle = C.brassD; g.fill(edge);
  const face = ell(cx, cy, r * sx, r);
  fill(g, face, { ...BRASS, lt: '#fff0b0', mid: '#f0c860', dk: '#a87420' }, { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, seed);
  // the raised rim and a stamped star
  g.save(); g.clip(face);
  g.lineWidth = r * 0.16; g.strokeStyle = 'rgba(120,70,14,.5)'; g.stroke(ell(cx, cy, r * sx * 0.78, r * 0.78));
  g.lineWidth = r * 0.07; g.strokeStyle = 'rgba(255,248,210,.55)'; g.stroke(ell(cx - r * 0.05, cy - r * 0.06, r * sx * 0.74, r * 0.74));
  if (sx > 0.45) {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * TAU, rad = i & 1 ? r * 0.2 : r * 0.46; g.lineTo(cx + Math.cos(a) * rad * sx, cy + Math.sin(a) * rad); }
    g.closePath(); g.fillStyle = 'rgba(140,84,18,.55)'; g.fill();
    g.translate(-r * 0.04, -r * 0.05); g.fillStyle = 'rgba(255,240,190,.5)'; g.fill();
  }
  g.restore();
  g.lineWidth = Math.max(0.8, r * 0.1); g.strokeStyle = C.ink; g.stroke(face);
  if (R() < 2) glint(g, cx - r * 0.35 * sx, cy - r * 0.4, r * 0.35);
}

// ------------------------------------------------------------------ the coin purse
export function purse(W = 104, open = false) {
  const { cv, g } = surface(W, W);
  const s = W / 100;
  g.scale(s, s);
  const R = rng(11);
  // shadow on the ground
  g.save(); g.filter = 'blur(2.5px)'; g.fillStyle = 'rgba(20,10,24,.45)'; g.fill(ell(52, 95, 34, 5)); g.restore();
  // the body: a fat sack
  const body = smooth([[37, 37], [27, 44], [17, 57], [13, 71], [17, 84], [29, 93], [50, 97], [71, 93], [83, 84], [88, 70], [84, 56], [73, 44], [63, 37]]);
  const box = { x: 12, y: 34, w: 78, h: 64 };
  shadow(g, body, 1.4, 2.2, 2, 0.4);
  fill(g, body, LEATHER_TAN, box, 21);
  // roundness: a lit bulge top-left, the far side in shade
  g.save(); g.clip(body);
  let rg = g.createRadialGradient(38, 58, 2, 44, 66, 40);
  rg.addColorStop(0, 'rgba(255,236,196,.38)'); rg.addColorStop(0.5, 'rgba(255,236,196,.06)'); rg.addColorStop(1, 'rgba(60,24,20,.42)');
  g.fillStyle = rg; g.fillRect(0, 30, 100, 70);
  // creases radiating from the gathered neck
  for (const [x0, x1, y1, a] of [[40, 30, 62, 0.4], [44, 40, 70, 0.32], [50, 52, 58, 0.28], [56, 62, 68, 0.34], [61, 72, 60, 0.42], [47, 44, 52, 0.25]]) {
    const p = smooth([[x0, 38], [x0 + (x1 - x0) * 0.4 + (R() - 0.5) * 3, 46], [x1, y1]], false);
    g.lineWidth = 1.1; g.strokeStyle = `rgba(70,32,18,${a})`; g.stroke(p);
    g.save(); g.translate(1, 0.4); g.lineWidth = 0.8; g.strokeStyle = `rgba(255,230,190,${a * 0.7})`; g.stroke(p); g.restore();
  }
  // the side seam, stitched
  stitch(g, smooth([[30, 44], [21, 58], [19, 72], [24, 84], [33, 91]], false), { len: 2.6, gap: 2.2, w: 1 });
  // a darker patch sewn on, a little crooked
  const patchP = smooth(rrPts(58, 70, 20, 15, 3, 0.6, 5).map(([x, y]) => [x + (y - 77) * 0.18, y]));
  fill(g, patchP, LEATHER_DK, { x: 56, y: 68, w: 26, h: 19 }, 7);
  bevel(g, patchP, 0.9);
  outline(g, patchP, 0.8, 'rgba(34,16,20,.8)');
  stitch(g, smooth(rrPts(60.5, 72.5, 15, 10, 2, 0.3, 6).map(([x, y]) => [x + (y - 77) * 0.18, y])), { len: 1.8, gap: 1.6, w: 0.8 });
  g.restore();
  bevel(g, body, 1.4, 'rgba(255,236,196,.4)', 'rgba(40,16,16,.45)');
  outline(g, body, 1.7);
  // a stamped brass medallion on the front
  shadow(g, circ(42, 69, 9.5), 0.8, 1.4, 1.2, 0.5);
  coinOn(g, 42, 69, 9.5, 1, 31);
  for (const a of [0.4, 2.5, 4.6]) rivet(g, 42 + Math.cos(a) * 11.5, 69 + Math.sin(a) * 11.5, 1.2);

  // the gathered top: a frill of leather above the neck, with the mouth open on the coins
  const frill = smooth(open
    ? [[34, 36], [24, 30], [17, 20], [24, 13], [33, 17], [39, 7], [47, 12], [52, 4], [58, 11], [64, 6], [70, 14], [79, 11], [83, 21], [75, 30], [66, 36]]
    : [[35, 36], [28, 29], [24, 21], [30, 16], [36, 20], [40, 12], [46, 17], [51, 9], [56, 16], [61, 11], [66, 19], [72, 15], [76, 22], [72, 29], [65, 36]]);
  const fbox = { x: 16, y: 3, w: 68, h: 34 };
  fill(g, frill, LEATHER_TAN, fbox, 41);
  // the mouth, dark, with coins in it
  const mouth = open ? ell(50, 17, 22, 7) : ell(50, 19, 13, 4.2);
  g.save(); g.clip(frill);
  g.fillStyle = '#2a1418'; g.fill(mouth);
  g.save(); g.clip(mouth);
  rg = g.createRadialGradient(50, open ? 14 : 17, 1, 50, open ? 17 : 19, open ? 22 : 13);
  rg.addColorStop(0, 'rgba(255,200,90,.35)'); rg.addColorStop(1, 'rgba(255,200,90,0)');
  g.fillStyle = rg; g.fillRect(20, 5, 60, 25);
  g.restore();
  // folds: dark valleys from the neck up to the dips, lit ridges up to the peaks
  for (const [x, y, d] of [[40, 12, 0], [51, 9, 0], [61, 11, 0], [30, 16, 0], [72, 15, 0], [36, 20, 1], [46, 17, 1], [56, 16, 1], [66, 19, 1]]) {
    const p = smooth([[50 + (x - 50) * 0.45, 35], [50 + (x - 50) * 0.8, 26], [x, y]], false);
    g.lineWidth = d ? 1.3 : 1.6; g.strokeStyle = d ? 'rgba(60,26,16,.5)' : 'rgba(255,232,190,.4)'; g.stroke(p);
  }
  g.restore();
  // coins sitting up out of the mouth
  const coins = open ? [[40, 14, 5.2, 0.55], [52, 11, 5.6, 0.8], [61, 15, 5, 0.5], [47, 18, 4.6, 0.95]] : [[46, 16, 4.4, 0.6], [54, 15, 4.6, 0.85]];
  g.save(); g.clip(smooth([[20, 0], [80, 0], [80, open ? 19 : 20.5], [20, open ? 19 : 20.5]]));
  for (const [x, y, r, sx] of coins) coinOn(g, x, y, r, sx, x * 7 + y);
  g.restore();
  // the front lip of the frill, over the coins' feet
  const lip = open ? smooth([[28, 22], [40, 25], [50, 26], [60, 25], [72, 22], [70, 30], [50, 32], [30, 30]]) : smooth([[37, 21], [45, 23], [50, 23.6], [55, 23], [63, 21], [63, 27], [50, 29], [37, 27]]);
  fill(g, lip, LEATHER_TAN, { x: 26, y: 20, w: 48, h: 13 }, 43);
  bevel(g, lip, 0.8);
  bevel(g, frill, 1.1, 'rgba(255,236,196,.4)', 'rgba(40,16,16,.4)');
  outline(g, frill, 1.5);
  outline(g, lip, 0.9, 'rgba(34,16,20,.7)');
  // the drawstring: a twisted cord round the neck, knotted, the ends hanging with frayed tips
  const cordC = ['#e8cf94', '#b8945a', '#6a4a26'];
  const band = smooth([[33, 33], [50, 35.5], [67, 33], [68, 38], [50, 41], [32, 38]]);
  fill(g, band, { lt: cordC[0], mid: cordC[1], dk: cordC[2], rim: 0.8, mottle: 0.3 }, { x: 32, y: 32, w: 36, h: 10 }, 9);
  g.save(); g.clip(band);
  for (let x = 30; x < 70; x += 2.6) { g.strokeStyle = 'rgba(70,42,20,.6)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, 31); g.lineTo(x + 3, 42); g.stroke(); g.strokeStyle = 'rgba(255,240,200,.45)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x + 1, 31); g.lineTo(x + 4, 42); g.stroke(); }
  g.restore();
  outline(g, band, 1.1);
  const tail = (pts) => {
    const p = smooth(pts, false);
    g.lineWidth = 3.6; g.strokeStyle = C.ink; g.stroke(p);
    g.lineWidth = 2.4; g.strokeStyle = cordC[1]; g.stroke(p);
    g.save(); g.setLineDash([1.4, 1.3]); g.lineWidth = 2.4; g.strokeStyle = cordC[2]; g.stroke(p); g.restore();
    g.lineWidth = 0.7; g.strokeStyle = 'rgba(255,240,200,.6)'; g.save(); g.translate(-0.5, -0.4); g.stroke(p); g.restore();
    const [ex, ey] = pts[pts.length - 1];
    for (let i = -2; i <= 2; i++) { g.strokeStyle = i & 1 ? cordC[0] : cordC[1]; g.lineWidth = 0.8; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex + i * 0.9, ey + 4 + Math.abs(i) * 0.4); g.stroke(); }
  };
  tail([[59, 38], [63, 45], [61, 52], [64, 57]]);
  tail([[58, 38], [56, 46], [58, 53]]);
  const knot = ell(58.5, 38, 3.6, 3.1, 0.4);
  fill(g, knot, { lt: cordC[0], mid: cordC[1], dk: cordC[2], rim: 0.6 }, { x: 54, y: 34, w: 9, h: 8 }, 13);
  outline(g, knot, 1.1);
  glint(g, 35, 52, 3.2);
  return cv;
}

// ------------------------------------------------------------------ nine-slice plates (NINE_K image px per CSS px)
function nineSurface(w, h) { return surface(w, h, NINE_K); }
/** The money counter: a brass plate, four screws, an engraved border and a dark window for the numbers. */
export function counterNine() {
  const W = 72, H = 44, { cv, g } = nineSurface(W, H);
  const P = rr(2, 2, W - 5, H - 6, 7, 0.35, 61);
  plate(g, P, BRASS, { x: 2, y: 2, w: W - 5, h: H - 6 }, 62, { bevel: 1.6, sx: 1, sy: 2, blur: 1.6 });
  // an engraved line round the border
  const line = rr(6, 6, W - 13, H - 14, 4.5, 0.2, 63);
  g.lineWidth = 0.9; g.strokeStyle = 'rgba(90,52,10,.7)'; g.stroke(line);
  g.save(); g.translate(0.6, 0.6); g.lineWidth = 0.6; g.strokeStyle = 'rgba(255,246,210,.55)'; g.stroke(line); g.restore();
  // the window
  well(g, rr(15, 10, W - 30, H - 22, 3.5, 0.2, 64), { x: 15, y: 10, w: W - 30, h: H - 22 }, 65);
  for (const [x, y] of [[9.5, 10.5], [W - 11, 10.5], [9.5, H - 13], [W - 11, H - 13]]) rivet(g, x, y, 2.4, { slot: (x + y) * 0.7 });
  return cv;
}
/** The depth plate: a walnut board, iron corner brackets, rivets. */
export function plaqueNine() {
  const W = 80, H = 64, { cv, g } = nineSurface(W, H);
  const P = rr(2, 2, W - 5, H - 6, 6, 0.6, 71);
  plate(g, P, WOOD, { x: 2, y: 2, w: W - 5, h: H - 6 }, 72, { bevel: 1.8, vert: false });
  // a carved groove round the face
  const gr = rr(9, 9, W - 19, H - 20, 3, 0.4, 73);
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(30,12,8,.55)'; g.stroke(gr);
  g.save(); g.translate(0.8, 0.8); g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,214,160,.3)'; g.stroke(gr); g.restore();
  // iron brackets on the corners
  const corner = (x, y, sx, sy, seed) => {
    const p = smooth([[x, y], [x + sx * 17, y], [x + sx * 15, y + sy * 4.5], [x + sx * 4.5, y + sy * 4.5], [x + sx * 4.5, y + sy * 15], [x, y + sy * 17]]);
    plate(g, p, IRON, { x: Math.min(x, x + sx * 17), y: Math.min(y, y + sy * 17), w: 17, h: 17 }, seed, { bevel: 1, sx: 0.8, sy: 1.2, blur: 1, ow: 1.1 });
    rivet(g, x + sx * 6.5, y + sy * 2.6, 1.5, { iron: true });
    rivet(g, x + sx * 2.6, y + sy * 8.5, 1.5, { iron: true });
  };
  corner(3, 3, 1, 1, 74); corner(W - 4, 3, -1, 1, 75); corner(3, H - 5, 1, -1, 76); corner(W - 4, H - 5, -1, -1, 77);
  return cv;
}
/** A strip of dark stitched leather (the pickup feed, the held tool's name, prompts). */
export function tagNine() {
  const W = 56, H = 36, { cv, g } = nineSurface(W, H);
  const P = rr(2, 2, W - 5, H - 6, 6, 0.5, 81);
  plate(g, P, LEATHER_DK, { x: 2, y: 2, w: W - 5, h: H - 6 }, 82, { bevel: 1.3, sx: 1, sy: 2, blur: 1.6 });
  stitch(g, rr(6, 6, W - 13, H - 14, 3.5, 0.3, 83), { len: 2.6, gap: 2, w: 0.9, col: '#d8b880' });
  return cv;
}
/** A small brass plate (the radar's depth tag, the way-marker's distance). */
export function brassTagNine() {
  const W = 40, H = 28, { cv, g } = nineSurface(W, H);
  const P = rr(2, 2, W - 5, H - 6, 4.5, 0.3, 91);
  plate(g, P, BRASS, { x: 2, y: 2, w: W - 5, h: H - 6 }, 92, { bevel: 1.2, sx: 0.8, sy: 1.6, blur: 1.2, ow: 1.2 });
  rivet(g, 7.5, H / 2 - 2, 1.6); rivet(g, W - 9.5, H / 2 - 2, 1.6);
  return cv;
}
/** A paper tag (the pack's count), red when it's full. */
export function paperTagNine(red = false) {
  const W = 36, H = 30, { cv, g } = nineSurface(W, H);
  const P = rr(2, 2, W - 5, H - 6, 3, 0.7, 101);
  const M = red ? { ...PAPER, lt: '#e0705a', mid: '#b8402e', dk: '#7a2020', edge: '#4a1010' } : PAPER;
  plate(g, P, M, { x: 2, y: 2, w: W - 5, h: H - 6 }, 102, { bevel: 1, sx: 0.8, sy: 1.6, blur: 1.2, ow: 1.1 });
  return cv;
}

// ------------------------------------------------------------------ the radar: brass scope ring, glass, north needle
export function radarRing(W = 216) {
  const { cv, g } = surface(W, W);
  const s = W / 216; g.scale(s, s);
  const cx = 108, cy = 108, Ro = 100, Ri = 72;
  const R = rng(5);
  // the winding knob at 3 o'clock and the hanging loop at the top, behind the bezel
  const knob = rr(196, 96, 16, 24, 4, 0.2, 7);
  plate(g, knob, BRASS, { x: 196, y: 96, w: 16, h: 24 }, 8, { bevel: 1.2 });
  g.save(); g.clip(knob); for (let y = 98; y < 120; y += 2.2) { g.strokeStyle = 'rgba(70,40,8,.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(196, y); g.lineTo(212, y); g.stroke(); } g.restore();
  const band = new Path2D(); band.arc(cx, cy, Ro, 0, TAU); band.moveTo(cx + Ri, cy); band.arc(cx, cy, Ri, 0, TAU, true);
  shadow(g, circ(cx, cy, Ro), 2, 3.5, 3, 0.5);
  fill(g, band, BRASS, { x: cx - Ro, y: cy - Ro, w: Ro * 2, h: Ro * 2 }, 12);
  // the torus: lit on its upper-left shoulder, shaded into the bore and at the outer edge
  g.save(); g.clip(band);
  const rg = g.createRadialGradient(cx - 8, cy - 10, Ri - 6, cx, cy, Ro + 2);
  rg.addColorStop(0, 'rgba(40,20,4,.7)'); rg.addColorStop(0.12, 'rgba(40,20,4,.25)'); rg.addColorStop(0.42, 'rgba(255,248,214,.32)'); rg.addColorStop(0.7, 'rgba(255,248,214,0)'); rg.addColorStop(0.93, 'rgba(60,30,6,.35)'); rg.addColorStop(1, 'rgba(40,20,4,.6)');
  g.fillStyle = rg; g.fillRect(0, 0, 216, 216);
  // knurling on the outer edge
  for (let i = 0; i < 160; i++) {
    const a = (i / 160) * TAU, c = Math.cos(a), sn = Math.sin(a);
    g.strokeStyle = i & 1 ? 'rgba(60,32,6,.45)' : 'rgba(255,240,200,.25)'; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(cx + c * (Ro - 5), cy + sn * (Ro - 5)); g.lineTo(cx + c * Ro, cy + sn * Ro); g.stroke();
  }
  // the engraved dial: ticks every 5°, longer at the eighths, a groove either side
  for (const r of [Ri + 6, Ro - 8]) {
    g.lineWidth = 1; g.strokeStyle = 'rgba(80,44,8,.7)'; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
    g.lineWidth = 0.7; g.strokeStyle = 'rgba(255,246,214,.45)'; g.beginPath(); g.arc(cx + 0.6, cy + 0.6, r, 0, TAU); g.stroke();
  }
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU, c = Math.cos(a), sn = Math.sin(a), big = i % 9 === 0, mid = i % 3 === 0;
    const r0 = Ri + 7, r1 = r0 + (big ? 11 : mid ? 7 : 4);
    g.lineWidth = big ? 1.6 : 1; g.strokeStyle = 'rgba(70,38,6,.8)';
    g.beginPath(); g.moveTo(cx + c * r0, cy + sn * r0); g.lineTo(cx + c * r1, cy + sn * r1); g.stroke();
    g.lineWidth = 0.6; g.strokeStyle = 'rgba(255,246,214,.5)';
    g.beginPath(); g.moveTo(cx + c * r0 + 0.7, cy + sn * r0 + 0.7); g.lineTo(cx + c * r1 + 0.7, cy + sn * r1 + 0.7); g.stroke();
  }
  // scratches and wear
  for (let i = 0; i < 26; i++) {
    const a = R() * TAU, r = Ri + 4 + R() * (Ro - Ri - 8), L = 3 + R() * 8, d = a + Math.PI / 2 + (R() - 0.5);
    g.strokeStyle = 'rgba(255,250,228,.38)'; g.lineWidth = 0.5;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * r + Math.cos(d) * L, cy + Math.sin(a) * r + Math.sin(d) * L); g.stroke();
  }
  g.restore();
  // the bore's shadow falling onto the screen
  g.save();
  const bore = circ(cx, cy, Ri);
  g.clip(bore);
  const sg = g.createRadialGradient(cx + 4, cy + 5, Ri - 14, cx, cy, Ri + 1);
  sg.addColorStop(0, 'rgba(10,4,12,0)'); sg.addColorStop(1, 'rgba(10,4,12,.75)');
  g.fillStyle = sg; g.fillRect(0, 0, 216, 216);
  g.restore();
  g.lineWidth = 2; g.strokeStyle = C.ink; g.beginPath(); g.arc(cx, cy, Ro, 0, TAU); g.stroke();
  g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, Ri, 0, TAU); g.stroke();
  for (const a of [0.78, 2.36, 3.93, 5.5]) rivet(g, cx + Math.cos(a) * (Ro - 3.5 - 8 + 4), cy + Math.sin(a) * (Ro - 3.5 - 8 + 4), 3.6, { slot: a * 1.7 });
  return cv;
}
export function radarGlass(W = 144) {
  const { cv, g } = surface(W, W);
  const s = W / 144; g.scale(s, s);
  const c = 72;
  g.save(); g.clip(circ(c, c, 72));
  // a faint tint and the curved reflection of a lamp, top-left
  g.fillStyle = 'rgba(200,230,210,.05)'; g.fillRect(0, 0, 144, 144);
  const cres = new Path2D(); cres.arc(c, c, 64, Math.PI * 1.05, Math.PI * 1.62); cres.arc(c + 8, c + 9, 64, Math.PI * 1.58, Math.PI * 1.1, true); cres.closePath();
  g.filter = 'blur(1.2px)'; g.fillStyle = 'rgba(255,250,232,.32)'; g.fill(cres); g.filter = 'none';
  g.fillStyle = 'rgba(255,252,240,.55)'; g.beginPath(); g.ellipse(36, 34, 7, 3.2, -0.75, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,252,240,.4)'; g.beginPath(); g.arc(47, 26, 2.2, 0, TAU); g.fill();
  // a long faint streak across, and a bounce of light low on the right
  g.strokeStyle = 'rgba(255,250,232,.08)'; g.lineWidth = 9; g.beginPath(); g.moveTo(10, 110); g.lineTo(110, 10); g.stroke();
  g.strokeStyle = 'rgba(255,240,200,.18)'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, 66, 0.15, 0.9); g.stroke();
  g.restore();
  return cv;
}
/** The north needle riding the dial: a red enamel lozenge in a brass frame. */
export function north(W = 36, H = 48) {
  const { cv, g } = surface(W, H);
  g.scale(W / 36, H / 48);
  const frame = smooth([[18, 1], [29, 20], [24, 34], [18, 46], [12, 34], [7, 20]]);
  plate(g, frame, BRASS, { x: 7, y: 1, w: 22, h: 45 }, 3, { bevel: 1.1, sx: 1, sy: 1.6, blur: 1.4, ow: 1.4 });
  const en = smooth([[18, 6], [25, 20], [18, 27], [11, 20]]);
  fill(g, en, { lt: '#f07a5a', mid: '#c8402c', dk: '#7a1c1c', rim: 1.2, mottle: 0.4 }, { x: 11, y: 6, w: 14, h: 21 }, 4);
  bevel(g, en, 0.9, 'rgba(255,220,200,.6)', 'rgba(40,6,10,.5)');
  outline(g, en, 1, C.ink);
  rivet(g, 18, 35, 3, {});
  glint(g, 15, 13, 3);
  return cv;
}

// ------------------------------------------------------------------ the tool belt
/** A repeating strap tile (seamless across): leather band, stitched edges, burnished rims. */
export function strapTile(W = 320, H = 136) {
  const { cv, g } = surface(W, H);
  const y0 = 18, y1 = H - 18;
  const band = new Path2D(); band.rect(-4, y0, W + 8, y1 - y0);
  g.save(); g.filter = 'blur(2px)'; g.fillStyle = 'rgba(20,10,24,.45)'; g.fillRect(-4, y0 + 4, W + 8, y1 - y0); g.restore();
  // paint the leather three times across so the marks wrap seamlessly
  g.save(); g.clip(band);
  for (const dx of [-W, 0, W]) { g.save(); g.translate(dx, 0); fill(g, band, LEATHER, { x: 0, y: y0, w: W, h: y1 - y0 }, 201, { dir: 0 }); g.restore(); }
  // the rounded edges: burnished dark at top and bottom, a lit ridge just inside the top
  const lg = g.createLinearGradient(0, y0, 0, y1);
  lg.addColorStop(0, 'rgba(40,16,12,.55)'); lg.addColorStop(0.06, 'rgba(255,220,170,.22)'); lg.addColorStop(0.14, 'rgba(255,220,170,0)'); lg.addColorStop(0.86, 'rgba(40,16,12,0)'); lg.addColorStop(1, 'rgba(40,16,12,.6)');
  g.fillStyle = lg; g.fillRect(-4, y0, W + 8, y1 - y0);
  g.restore();
  for (const y of [y0 + 9, y1 - 9]) { const p = new Path2D(); p.moveTo(-3.2, y); p.lineTo(W + 3.2, y); stitch(g, p, { len: 3.6, gap: 2.8, w: 1.3 }); }
  g.lineWidth = 2; g.strokeStyle = C.ink;
  g.beginPath(); g.moveTo(-4, y0); g.lineTo(W + 4, y0); g.moveTo(-4, y1); g.lineTo(W + 4, y1); g.stroke();
  return cv;
}
/** A loop on the belt: a stitched leather pocket with a dark well the item sits in; on: brass-bound. */
export function loop(W = 112, on = false) {
  const { cv, g } = surface(W, W);
  const s = W / 112; g.scale(s, s);
  const P = rr(4, 4, 103, 103, 13, 0.7, on ? 301 : 300);
  plate(g, P, on ? { ...LEATHER, lt: '#c08a52', mid: '#9a6036', dk: '#62361e' } : LEATHER, { x: 4, y: 4, w: 103, h: 103 }, 302, { bevel: 1.8, sy: 2.6, blur: 2.4 });
  stitch(g, rr(10, 10, 91, 91, 9, 0.5, 303), { len: 3.2, gap: 2.6, w: 1.2, col: on ? '#ffe08a' : C.thread });
  const wellP = rr(18, 17, 75, 75, 8, 0.5, 304);
  well(g, wellP, { x: 18, y: 17, w: 75, h: 75 }, 305, on ? { lt: '#5a3424', mid: '#3e2018', dk: '#26120e', rim: 2.4 } : { lt: '#4a2c22', mid: '#36201a', dk: '#22140f', rim: 2.4 });
  if (on) {
    // lamplight pooled in the well and a brass rim round it
    g.save(); g.clip(wellP);
    const rg = g.createRadialGradient(55, 62, 4, 55, 58, 46);
    rg.addColorStop(0, 'rgba(255,200,110,.32)'); rg.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = rg; g.fillRect(18, 17, 75, 75);
    g.restore();
    g.lineWidth = 3.2; g.strokeStyle = C.brassD; g.stroke(wellP);
    g.lineWidth = 1.6; g.strokeStyle = C.brass; g.stroke(wellP);
    g.save(); g.translate(-0.6, -0.6); g.lineWidth = 0.7; g.strokeStyle = C.brassL; g.stroke(wellP); g.restore();
  }
  rivet(g, 14, 14, 3.2, { iron: !on }); rivet(g, 97, 14, 3.2, { iron: !on });
  return cv;
}
export function buckle(W = 48, H = 136) {
  const { cv, g } = surface(W, H);
  g.scale(W / 48, H / 136);
  const outer = rr(4, 12, 40, 112, 10, 0.4, 401), inner = rr(14, 25, 20, 86, 5, 0.3, 402);
  const ring = new Path2D(); ring.addPath(outer); ring.addPath(inner);
  shadow(g, outer, 1.5, 2.5, 2, 0.45);
  g.save(); g.clip(ring, 'evenodd');
  fill(g, outer, BRASS, { x: 4, y: 12, w: 40, h: 112 }, 403);
  g.restore();
  g.save(); g.clip(ring, 'evenodd'); bevel(g, outer, 1.6); g.restore();
  bevel(g, inner, 1.4, 'rgba(40,20,4,.5)', 'rgba(255,240,200,.4)');
  outline(g, outer, 1.8); outline(g, inner, 1.4);
  // the prong across the middle
  const prong = rr(10, 64, 34, 8, 3.5, 0.2, 404);
  plate(g, prong, IRON, { x: 10, y: 64, w: 34, h: 8 }, 405, { bevel: 0.9, sx: 0.8, sy: 1.4, blur: 1, ow: 1.2 });
  return cv;
}
export function beltTip(W = 40, H = 136) {
  const { cv, g } = surface(W, H);
  g.scale(W / 40, H / 136);
  const P = smooth([[-4, 18], [20, 18], [33, 30], [37, 68], [33, 106], [20, 118], [-4, 118]]);
  plate(g, P, LEATHER, { x: -4, y: 18, w: 42, h: 100 }, 411, { bevel: 1.6 });
  stitch(g, smooth([[-4, 27], [17, 27], [27, 36], [29, 68], [27, 100], [17, 109], [-4, 109]], false), { len: 3.6, gap: 2.8, w: 1.3 });
  rivet(g, 18, 68, 4.2);
  return cv;
}

// ------------------------------------------------------------------ top-right: the pack, the book, the journal
export function pack(W = 120, H = 128, full = 0) {
  const { cv, g } = surface(W, H);
  g.scale(W / 120, H / 128);
  const R = rng(17);
  // the handle loop on top
  const handle = smooth([[44, 30], [44, 14], [52, 7], [68, 7], [76, 14], [76, 30], [70, 30], [70, 17], [66, 13], [54, 13], [50, 17], [50, 30]]);
  plate(g, handle, LEATHER_DK, { x: 44, y: 7, w: 32, h: 23 }, 501, { bevel: 1 });
  // side pockets
  for (const [x, sd] of [[5, 1], [97, -1]]) {
    const sp = rr(x, 62, 19, 50, 6, 0.6, 502 + x);
    plate(g, sp, LEATHER_DK, { x, y: 62, w: 19, h: 50 }, 504 + x, { bevel: 1.2 });
    stitch(g, smooth([[x + 3, 70], [x + 16, 70]], false), { len: 2.4, gap: 2, w: 1 });
    void sd;
  }
  // what's in it, peeking out under the flap
  const peek = [];
  if (full >= 1) peek.push(() => { // a pick haft
    const p = smooth([[30, 34], [24, 12], [26, 10], [33, 32]]);
    plate(g, p, WOOD, { x: 23, y: 9, w: 11, h: 26 }, 506, { bevel: 0.8, ow: 1.2, vert: true });
    const head = smooth([[14, 14], [22, 9], [34, 12], [36, 16], [24, 15]]);
    plate(g, head, IRON, { x: 14, y: 9, w: 22, h: 8 }, 507, { bevel: 0.8, ow: 1.2 });
  });
  if (full >= 2) peek.push(() => { // a rolled map
    const p = rr(76, 10, 11, 26, 5, 0.3, 508);
    plate(g, p, PAPER, { x: 76, y: 10, w: 11, h: 26 }, 509, { bevel: 0.8, ow: 1.2 });
    g.lineWidth = 1.6; g.strokeStyle = C.red; g.beginPath(); g.moveTo(76.5, 20); g.lineTo(86.5, 20); g.stroke();
  });
  if (full >= 3) peek.push(() => { const p = ell(60, 22, 9, 7); plate(g, p, { lt: '#e8e0f0', mid: '#a088c8', dk: '#5a3a80', rim: 1.5 }, { x: 51, y: 15, w: 18, h: 14 }, 510, { ow: 1.2 }); glint(g, 57, 19, 3); });
  for (const f of peek) f();
  // the body
  const body = rr(14, 26, 92, 96, 16, 0.9, 511);
  plate(g, body, LEATHER, { x: 14, y: 26, w: 92, h: 96 }, 512, { bevel: 1.8, sy: 3, blur: 2.6 });
  // front pocket
  const fp = rr(28, 84, 64, 32, 8, 0.6, 513);
  plate(g, fp, LEATHER, { x: 28, y: 84, w: 64, h: 32 }, 514, { bevel: 1.2, shadow: true, sy: 1.4, sx: 0.6, blur: 1.4, sa: 0.35 });
  stitch(g, rr(31.5, 87.5, 57, 25, 6, 0.4, 515), { len: 2.6, gap: 2.1, w: 1 });
  // the flap over the top, stitched round, a strap down to a brass buckle
  const flap = smooth([[16, 30], [30, 24], [60, 22], [90, 24], [104, 30], [104, 52], [94, 70], [60, 78], [26, 70], [16, 52]]);
  plate(g, flap, { ...LEATHER, lt: '#bc8650', mid: '#965c34' }, { x: 16, y: 22, w: 88, h: 56 }, 516, { bevel: 1.6, sy: 2.4, blur: 2.2 });
  stitch(g, smooth([[21, 33], [32, 28], [60, 26.5], [88, 28], [99, 33], [99, 51], [91, 65], [60, 72.5], [29, 65], [21, 51]]), { len: 2.8, gap: 2.2, w: 1.1 });
  const strap = rr(54, 62, 12, 46, 3, 0.3, 517);
  plate(g, strap, LEATHER_DK, { x: 54, y: 62, w: 12, h: 46 }, 518, { bevel: 1, sy: 1.4, blur: 1.2 });
  const bk = rr(50, 76, 20, 15, 3, 0.2, 519), bki = rr(54, 79.5, 12, 8, 1.5, 0.1, 520);
  const bring = new Path2D(); bring.addPath(bk); bring.addPath(bki);
  g.save(); g.clip(bring, 'evenodd'); fill(g, bk, BRASS, { x: 50, y: 76, w: 20, h: 15 }, 521); bevel(g, bk, 1); g.restore();
  outline(g, bk, 1.3); outline(g, bki, 1);
  g.lineWidth = 2; g.strokeStyle = C.ironD; g.beginPath(); g.moveTo(53, 83.5); g.lineTo(67, 83.5); g.stroke();
  rivet(g, 25, 58, 2.6); rivet(g, 95, 58, 2.6);
  // a scuffed patch and a couple of extra creases on the body
  for (let i = 0; i < 3; i++) { const x = 30 + R() * 60, y = 96 + R() * 18; g.strokeStyle = 'rgba(255,220,170,.2)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6, y + (R() - 0.5) * 3); g.stroke(); }
  return cv;
}
export function book(W = 56, H = 72) {
  const { cv, g } = surface(W, H);
  g.scale(W / 56, H / 72);
  // pages showing at the fore-edge and the foot
  const pages = rr(8, 6, 44, 60, 3, 0.4, 601);
  plate(g, pages, PAPER, { x: 8, y: 6, w: 44, h: 60 }, 602, { bevel: 0.8, ow: 1.2 });
  g.save(); g.clip(pages); for (let y = 9; y < 66; y += 1.6) { g.strokeStyle = 'rgba(140,100,50,.35)'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(44, y); g.lineTo(52, y); g.stroke(); } g.restore();
  const cover = rr(3, 3, 45, 62, 4, 0.5, 603);
  plate(g, cover, { ...LEATHER, lt: '#5e8a4a', mid: '#3e6432', dk: '#24401e', edge: '#142810' }, { x: 3, y: 3, w: 45, h: 62 }, 604, { bevel: 1.4 });
  // spine bands
  for (const y of [14, 32, 50]) { const b = rr(3, y, 9, 4, 1.5, 0.2, 605 + y); plate(g, b, { ...LEATHER, lt: '#78a060', mid: '#4a7038', dk: '#24401e' }, { x: 3, y, w: 9, h: 4 }, 606 + y, { shadow: false, bevel: 0.6, ow: 0.8 }); }
  // a gilt emblem: a little sun
  g.save(); g.translate(30, 30);
  for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillStyle = C.brassM; g.beginPath(); g.moveTo(-1.4, -6); g.lineTo(0, -11); g.lineTo(1.4, -6); g.fill(); }
  g.restore();
  coinOn(g, 30, 30, 5, 1, 607);
  // brass corners
  for (const [x, y, sx, sy] of [[48, 3, -1, 1], [48, 65, -1, -1]]) {
    const p = smooth([[x, y], [x + sx * 10, y], [x, y + sy * 10]]);
    plate(g, p, BRASS, { x: Math.min(x, x + sx * 10), y: Math.min(y, y + sy * 10), w: 10, h: 10 }, 608 + y, { shadow: false, bevel: 0.7, ow: 1 });
  }
  // the ribbon
  const rib = smooth([[38, 64], [41, 64], [42, 71], [39.5, 68.5], [37, 71]]);
  plate(g, rib, { lt: '#e06048', mid: '#b8402e', dk: '#6e1c1c', rim: 0.6 }, { x: 37, y: 64, w: 5, h: 7 }, 609, { shadow: false, bevel: 0.5, ow: 0.9 });
  return cv;
}
export function journal(W = 64, H = 68) {
  const { cv, g } = surface(W, H);
  g.scale(W / 64, H / 68);
  // the quill behind
  const quill = smooth([[40, 30], [52, 4], [58, 2], [56, 10], [44, 32]]);
  plate(g, quill, { lt: '#fff8e8', mid: '#e8dcc8', dk: '#a89880', rim: 1 }, { x: 40, y: 2, w: 18, h: 30 }, 701, { bevel: 0.6, ow: 1.1 });
  g.strokeStyle = 'rgba(120,100,80,.6)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(42, 31); g.lineTo(56, 4); g.stroke();
  for (let i = 0; i < 8; i++) { g.strokeStyle = 'rgba(150,130,110,.45)'; g.lineWidth = 0.5; const t = i / 8, x = 44 + t * 11, y = 26 - t * 21; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y + 1.5); g.stroke(); }
  const pages = rr(10, 14, 44, 50, 3, 0.4, 702);
  plate(g, pages, PAPER, { x: 10, y: 14, w: 44, h: 50 }, 703, { bevel: 0.8, ow: 1.2 });
  const cover = rr(5, 11, 46, 52, 4, 0.6, 704);
  plate(g, cover, LEATHER, { x: 5, y: 11, w: 46, h: 52 }, 705, { bevel: 1.4 });
  stitch(g, rr(9, 15, 38, 44, 3, 0.4, 706), { len: 2.4, gap: 2, w: 0.9 });
  // the wrap strap and its brass clasp
  const strap = rr(4, 33, 52, 8, 2, 0.3, 707);
  plate(g, strap, LEATHER_DK, { x: 4, y: 33, w: 52, h: 8 }, 708, { bevel: 0.8, sy: 1.2, blur: 1 });
  const cl = rr(46, 31, 12, 12, 3, 0.2, 709);
  plate(g, cl, BRASS, { x: 46, y: 31, w: 12, h: 12 }, 710, { bevel: 0.9, ow: 1.2 });
  rivet(g, 52, 37, 2);
  return cv;
}
export function plumb(W = 44, H = 76) {
  const { cv, g } = surface(W, H);
  g.scale(W / 44, H / 76);
  // the string
  g.lineWidth = 2.2; g.strokeStyle = C.ink; g.beginPath(); g.moveTo(22, 0); g.lineTo(22, 22); g.stroke();
  g.lineWidth = 1.2; g.strokeStyle = '#d8c090'; g.beginPath(); g.moveTo(22, 0); g.lineTo(22, 22); g.stroke();
  const cap = rr(15, 20, 14, 8, 2.5, 0.2, 801);
  plate(g, cap, BRASS, { x: 15, y: 20, w: 14, h: 8 }, 802, { bevel: 0.8, ow: 1.2 });
  const bob = smooth([[22, 27], [33, 33], [34, 42], [27, 58], [22, 73], [17, 58], [10, 42], [11, 33]]);
  plate(g, bob, BRASS, { x: 10, y: 27, w: 24, h: 46 }, 803, { bevel: 1.2 });
  g.save(); g.clip(bob);
  const lg = g.createLinearGradient(10, 0, 34, 0);
  lg.addColorStop(0, 'rgba(255,250,220,.35)'); lg.addColorStop(0.35, 'rgba(255,250,220,.1)'); lg.addColorStop(0.7, 'rgba(60,30,6,.2)'); lg.addColorStop(1, 'rgba(40,20,4,.45)');
  g.fillStyle = lg; g.fillRect(10, 27, 24, 46);
  g.restore();
  outline(g, bob, 1.4);
  glint(g, 16, 37, 3.4);
  return cv;
}
/** A mouse: ivory shell, the left button pressed in and lit. */
export function mouse(W = 40, H = 52) {
  const { cv, g } = surface(W, H);
  g.scale(W / 40, H / 52);
  const body = rr(4, 4, 32, 44, 15, 0.4, 901);
  plate(g, body, { lt: '#fffaf0', mid: '#ecdcc0', dk: '#b8a080', rim: 2 }, { x: 4, y: 4, w: 32, h: 44 }, 902, { bevel: 1.4 });
  const left = smooth([[6, 22], [6, 12], [10, 6], [19, 4.6], [19, 22]]);
  fill(g, left, { lt: '#ffe8a0', mid: '#f2c860', dk: '#c8902e', rim: 1 }, { x: 6, y: 4, w: 14, h: 18 }, 903);
  bevel(g, left, 0.8, 'rgba(255,250,220,.6)', 'rgba(90,50,10,.4)');
  g.lineWidth = 1.2; g.strokeStyle = C.ink;
  g.beginPath(); g.moveTo(20, 4.5); g.lineTo(20, 22); g.moveTo(5, 22.5); g.lineTo(35, 22.5); g.stroke();
  const wheel = rr(18, 9, 4, 9, 2, 0.1, 904);
  plate(g, wheel, IRON, { x: 18, y: 9, w: 4, h: 9 }, 905, { shadow: false, bevel: 0.5, ow: 0.8 });
  return cv;
}
/** A spinning coin strip: 4 frames side by side (face, three-quarter, edge, three-quarter). */
export function coinStrip(F = 32) {
  const { cv, g } = surface(F * 4, F);
  [1, 0.6, 0.14, 0.6].forEach((sx, i) => coinOn(g, F * i + F / 2, F / 2, F * 0.42, sx, 77 + i));
  return cv;
}
export function coin(F = 32) {
  const { cv, g } = surface(F, F);
  shadow(g, circ(F / 2, F / 2, F * 0.42), 0.6, 1.2, 1, 0.45);
  coinOn(g, F / 2, F / 2, F * 0.42, 1, 76);
  return cv;
}

// ------------------------------------------------------------------ the quest poster and its scroll
const hex6 = (n) => '#' + ((n ?? 0) >>> 0).toString(16).padStart(6, '0').slice(-6);
/**
 * A handbill, hi-res: torn paper with a nail hole and a V pulled under it, a printed rule worn
 * through in places, the woodcut motif printed in (ink soaked into the paper), a dog-ear.
 * rows/pal: the motif's pixel map and its inks; at: [x, y] where it sits (art px); u: CSS px per art px.
 */
export function poster(Wa, Ha, u, look, motif, at, seed = 1) {
  const W = Wa * u, H = Ha * u, { cv, g } = surface(W, H);
  const R = rng(seed);
  const pts = rrPts(u * 1, u * 1.2, W - u * 2.4, H - u * 2.6, u * 1.2, u * 0.45, seed);
  // torn edges: notches here and there
  for (let i = 0; i < pts.length; i++) if (R() < 0.3) { const p = pts[i]; p[0] += (R() - 0.5) * u * 0.9; p[1] += (R() - 0.5) * u * 0.9; }
  const P = smooth(pts);
  const pc = look?.paper?.p != null ? hex6(look.paper.p) : C.paper;
  const M = { ...PAPER, mid: pc, lt: look?.paper?.h != null ? hex6(look.paper.h) : C.paperL, dk: look?.paper?.q != null ? hex6(look.paper.q) : C.paperD };
  plate(g, P, M, { x: 0, y: 0, w: W, h: H }, seed + 1, { bevel: 1.2, sx: 1.5, sy: 2.5, blur: 2, ow: 1.3, oc: '#4a2420' });
  // the printed rule, worn through
  g.save(); g.clip(P);
  const rule = rr(u * 2.6, u * 2.6, W - u * 5.4, H - u * 5.8, u * 0.4, u * 0.2, seed + 2);
  g.setLineDash([u * 7, u * 0.6, u * 3, u * 0.9]);
  g.lineWidth = u * 0.55; g.strokeStyle = 'rgba(30,20,36,.82)'; g.stroke(rule);
  g.setLineDash([]);
  // the woodcut, printed: the motif's cells as ink squares that spread a hair into the paper
  if (motif) {
    const { rows, pal } = motif, [mx, my] = at;
    const tmp = document.createElement('canvas'); tmp.width = rows[0].length; tmp.height = rows.length;
    const tg = tmp.getContext('2d'), im = tg.createImageData(tmp.width, tmp.height);
    for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
      const c = pal[rows[y][x]];
      if (c === undefined) continue;
      const i = (y * tmp.width + x) * 4; im.data[i] = (c >> 16) & 255; im.data[i + 1] = (c >> 8) & 255; im.data[i + 2] = c & 255; im.data[i + 3] = 255;
    }
    tg.putImageData(im, 0, 0);
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.imageSmoothingEnabled = false;
    g.globalAlpha = 0.95;
    g.drawImage(tmp, mx * u, my * u, tmp.width * u, tmp.height * u);
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    // a soft spread so the cells read as pressed ink, not pixels
    g.filter = `blur(${u * 0.28}px)`; g.globalAlpha = 0.55;
    g.drawImage(tmp, mx * u, my * u, tmp.width * u, tmp.height * u);
    g.restore();
    // worn print: paper showing through the ink in flecks
    g.fillStyle = hexA2(pc, 0.5);
    for (let i = 0; i < tmp.width * tmp.height * 0.18; i++) { const x = mx * u + R() * tmp.width * u, y = my * u + R() * tmp.height * u; g.beginPath(); g.arc(x, y, u * (0.12 + R() * 0.18), 0, TAU); g.fill(); }
  }
  // the nail hole and the paper pulled into a V under it
  const nx = W / 2, ny = u * 2.2;
  g.strokeStyle = 'rgba(80,50,30,.4)'; g.lineWidth = u * 0.3;
  g.beginPath(); g.moveTo(nx - u * 4, ny + u * 4); g.lineTo(nx, ny); g.lineTo(nx + u * 4, ny + u * 4); g.stroke();
  g.restore();
  // the dog-ear
  const de = smooth([[W - u * 1.6, H - u * 6.5], [W - u * 1.6, H - u * 1.8], [W - u * 6.5, H - u * 1.8]]);
  plate(g, de, { ...M, lt: M.dk, mid: M.dk }, { x: W - u * 7, y: H - u * 7, w: u * 6, h: u * 6 }, seed + 4, { bevel: 0.8, ow: 1, sx: -1, sy: -1, blur: 1, sa: 0.3 });
  return cv;
}
const hexA2 = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
/** A turned wooden rod with brass caps (two frames stacked: still and a quarter-turn). */
export function rod(W, H) {
  const { cv, g } = surface(W, H * 2);
  for (let f = 0; f < 2; f++) {
    const y = f * H, p = rr(H * 0.35, y + H * 0.12, W - H * 0.7, H * 0.76, H * 0.38, 0.2, 51 + f);
    plate(g, p, WOOD, { x: 0, y, w: W, h: H }, 52 + f, { bevel: 1, sx: 0.8, sy: 1.4, blur: 1.2, ow: 1.2, vert: false });
    g.save(); g.clip(p);
    for (let x = H * 0.6 + f * 3; x < W; x += 7) { g.strokeStyle = 'rgba(40,18,10,.3)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + H); g.stroke(); }
    g.restore();
    for (const cx of [H * 0.55, W - H * 0.55]) { const cp = ell(cx, y + H / 2, H * 0.42, H * 0.48); plate(g, cp, BRASS, { x: cx - H * 0.5, y, w: H, h: H }, 54 + f, { bevel: 0.8, ow: 1.2, shadow: false }); }
  }
  return cv;
}
/** A strip of parchment (tiles down). */
export function sheetTile(W, H) {
  const { cv, g } = surface(W, H);
  const p = new Path2D(); p.rect(0, -4, W, H + 8);
  fill(g, p, PAPER, { x: 0, y: 0, w: W, h: H }, 61, { dir: 0 });
  const lg = g.createLinearGradient(0, 0, W, 0);
  lg.addColorStop(0, 'rgba(90,50,20,.45)'); lg.addColorStop(0.06, 'rgba(90,50,20,0)'); lg.addColorStop(0.94, 'rgba(90,50,20,0)'); lg.addColorStop(1, 'rgba(90,50,20,.5)');
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  g.fillStyle = C.ink; g.fillRect(0, 0, 1.2, H); g.fillRect(W - 1.2, 0, 1.2, H);
  return cv;
}
export function cork(W, H) {
  const { cv, g } = surface(W, H);
  const p = rr(1, 1, W - 3, H - 3, H * 0.3, 0.8, 71);
  plate(g, p, { lt: '#d8a868', mid: '#b07a42', dk: '#7a4e28', rim: 2, marks(gg, b, R) { for (let i = 0; i < b.w * b.h / 6; i++) { gg.fillStyle = R() < 0.5 ? 'rgba(70,40,18,.4)' : 'rgba(255,220,160,.3)'; gg.beginPath(); gg.arc(b.x + R() * b.w, b.y + R() * b.h, 0.4 + R() * 0.9, 0, TAU); gg.fill(); } } }, { x: 1, y: 1, w: W - 3, h: H - 3 }, 72, { bevel: 1, ow: 1.3 });
  return cv;
}
export function nail(W, H) {
  const { cv, g } = surface(W, H);
  rivet(g, W / 2, H * 0.42, Math.min(W, H) * 0.36, { iron: true });
  return cv;
}
export function twine(W, H) {
  const { cv, g } = surface(W, H);
  for (const x0 of [W * 0.2, W * 0.8]) {
    const p = smooth([[W / 2 + (x0 - W / 2) * 0.1, 0], [x0, H * 0.6], [x0, H]], false);
    g.lineWidth = 3; g.strokeStyle = C.ink; g.stroke(p);
    g.lineWidth = 1.8; g.strokeStyle = '#c8a870'; g.stroke(p);
    g.save(); g.setLineDash([1.2, 1.2]); g.strokeStyle = '#8a6a3a'; g.stroke(p); g.restore();
  }
  return cv;
}
/** The pack's spring scale: a brass case with a slot. */
export function gauge(W, H) {
  const { cv, g } = surface(W, H);
  const p = rr(1, 1, W - 3, H - 3, W * 0.4, 0.3, 81);
  plate(g, p, BRASS, { x: 1, y: 1, w: W - 3, h: H - 3 }, 82, { bevel: 1, ow: 1.3 });
  rivet(g, W / 2 - 0.5, W * 0.45, W * 0.16);
  return cv;
}
