// The held tools, remade fine (wave 22: "the first-person pickaxe and the other held tools are coarse
// and blocky"). Same frames and sizes as before (parts.js / smith.js: the gripped point at the origin,
// the handle along +Y, 1 unit = VMV m), but every tool is now cut at twice the voxel density (Fine,
// R = 2: 1.75 mm voxels) and shaped like a made thing: a forged pick head with a chamfered point and
// a flared adze, a riveted collar and iron langets down the haft, a spiral leather wrap with a stitched
// seam and twine whippings, a flared butt knob; ground bright edges and worn arrises, forge scale and
// hammer dimples, scratches along the work, a maker's stamp; wood grain, leather and brass in contrast.
//
//   pickGeo(id) → { geo, glow, runeColor }    pickHeadGeo(id) → geo (the bare head: the forge's work)
//   chiselGeo(id) · malletGeo() · brushGeo(id) · hammerGeo() · tongsGeo()   (cached)
import { Vox, cached, mix, dk, lt, h3, PX, NX, PY, NY, PZ, NZ } from '../../gfx/char/vox.js';
import { ITEMS } from '../../data/items.js';

const R = 2; // sub-voxels per unit
const BRASS = 0xd8b048;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const bits = (e) => ((e & PX) ? 1 : 0) + ((e & NX) ? 1 : 0) + ((e & PY) ? 1 : 0) + ((e & NY) ? 1 : 0) + ((e & PZ) ? 1 : 0) + ((e & NZ) ? 1 : 0);

/**
 * A Vox at R× density, addressed in the old (coarse) units: shapes are tested at every sub-voxel
 * centre, so curves come out twice as smooth. Painters get (x, y, z, exposure, fx, fy, fz): the
 * coarse position (floats) and the fine voxel (ints).
 */
class Fine {
  constructor(x0, x1, y0, y1, z0, z1) { this.v = new Vox(x0 * R, x1 * R, y0 * R, y1 * R, z0 * R, z1 * R); }
  fill(x0, x1, y0, y1, z0, z1, inside, m) {
    const mf = typeof m === 'function';
    this.v.fill(x0 * R, (x1 + 1) * R - 1, y0 * R, (y1 + 1) * R - 1, z0 * R, (z1 + 1) * R - 1, (x, y, z) => inside(x / R, y / R, z / R), 0, mf ? (x, y, z) => m((x + 0.5) / R, (y + 0.5) / R, (z + 0.5) / R) : m);
    return this;
  }
  carve(x0, x1, y0, y1, z0, z1, inside) { this.v.carve(x0 * R, (x1 + 1) * R - 1, y0 * R, (y1 + 1) * R - 1, z0 * R, (z1 + 1) * R - 1, (x, y, z) => inside(x / R, y / R, z / R)); return this; }
  ell(cx, cy, cz, rx, ry, rz, m, n = 2) { this.v.ell(cx * R, cy * R, cz * R, rx * R, ry * R, rz * R, 0, m, n); return this; }
  box(x0, y0, z0, x1, y1, z1, m) { return this.fill(x0, x1 - 0.01, y0, y1 - 0.01, z0, z1 - 0.01, (x, y, z) => x >= x0 && x < x1 && y >= y0 && y < y1 && z >= z0 && z < z1, m); }
  line(ax, ay, az, bx, by, bz, r, m) { this.v.line(ax * R, ay * R, az * R, bx * R, by * R, bz * R, 0, r * R, m); return this; }
  has(x, y, z) { return this.v.has(Math.floor(x * R), Math.floor(y * R), Math.floor(z * R)); }
  resolve(fns) {
    const w = {};
    for (const [k, f] of Object.entries(fns)) w[k] = (fx, fy, fz, e) => f((fx + 0.5) / R, (fy + 0.5) / R, (fz + 0.5) / R, e, fx, fy, fz);
    this.v.resolve(w);
    return this;
  }
  paint(fn) { this.v.paint(fn); return this; }
  geometry() { const g = this.v.geometry(false); g.scale(1 / R, 1 / R, 1 / R); return g; }
}

// ------------------------------------------------------------------ materials
/** Wood along the length (y): long streaks, fine dark grain lines, the odd pore. */
function grainY(base, x, y, z, fx, fy, fz, seed) {
  const a = Math.atan2(z, x);
  const s = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 18);
  let c = s % 3 === 0 ? dk(base, 0.07) : s % 3 === 1 ? base : lt(base, 0.04);
  const line = h3(s, Math.floor(fy / 7), seed, 1);
  if (line < 0.16) c = dk(c, 0.16);
  else if (line > 0.93) c = lt(c, 0.12);
  if (h3(fx, fy, fz, seed + 2) < 0.012) c = dk(c, 0.3);
  return c;
}
/** Leather: a dark ground with soft pebbling. */
function leatherAt(base, fx, fy, fz, seed) {
  const r = h3(fx >> 1, fy >> 1, fz >> 1, seed);
  return r < 0.2 ? dk(base, 0.14) : r > 0.85 ? lt(base, 0.08) : base;
}
/** Forged metal: scale mottling at the coarse grain, lit tops, dark undersides, bright arrises. */
function forgedAt(base, x, y, z, e, fx, fy, fz, seed, o = {}) {
  let c = base;
  const r = h3(Math.floor(x / 1.5), Math.floor(y / 1.5), Math.floor(z / 1.5), seed);
  if (r < 0.2) c = dk(c, o.scale ?? 0.16); else if (r > 0.84) c = lt(c, 0.07);
  if (h3(fx >> 1, fy >> 1, fz >> 1, seed + 5) < 0.05) c = dk(c, 0.28); // hammer dimples
  if (e & PY) c = lt(c, 0.2);
  if (e & NY) c = dk(c, 0.3);
  if (bits(e & (PX | NX | PY | NY | PZ | NZ)) >= 2) c = lt(c, o.edge ?? 0.3); // worn arris
  return c;
}

// ------------------------------------------------------------------ pickaxe
const TIERS = {
  1: { wood: 0x8a7a66, wrap: 0xb89a62, wrap2: 0x8a7046, band: 0x6a5a4a, rivet: 0x7a6e64, twine: 0xc8b48a },
  2: { wood: 0x9a6a3a, wrap: 0x6a3a22, wrap2: 0x4e2a18, band: 0xb86a34, rivet: 0xd08a4a, twine: 0xd8c08a },
  3: { wood: 0x8a5a32, wrap: 0x4a2a1a, wrap2: 0x6a4028, band: 0x6a6e76, rivet: BRASS, twine: 0xd0b880 },
  4: { wood: 0x7a4a2a, wrap: 0x2a2224, wrap2: 0xb83a32, band: 0x8a94a0, rivet: 0xe8eef4, twine: 0xb83a32 },
  5: { wood: 0x3a2a30, wrap: 0x2a3a5a, wrap2: 0xe0e8f0, band: 0xc8d0dc, rivet: 0xe0e8f0, twine: 0xe0e8f0 },
  6: { wood: 0x2a2a30, wrap: 0x1e3a2e, wrap2: 0xe8c050, band: 0xd8b048, rivet: 0xe8c050, twine: 0xe8c050 },
  7: { wood: 0x2a2030, wrap: 0x3a2a5a, wrap2: 0xffe08a, band: 0xffe08a, rivet: 0xffe08a, twine: 0xffe08a },
};
function metalOf(id) {
  const it = id && ITEMS[id];
  return { base: it?.icon?.c ?? 0x9aa0a8, tier: Math.max(1, Math.min(7, it?.tier ?? 3)), id: id || 'pick' };
}

const HY = 74; // head height on the handle
const yc = (z) => HY + 3 - 10 * (z / 44) ** 2; // the head's arch
const front = (z) => clamp01((-z - 6) / 38);
const back = (z) => clamp01((z - 6) / 26);
const hh = (z) => (z < 0 ? lerp(6.4, 0.8, front(z) ** 0.85) : lerp(6.4, 1.5, back(z) ** 0.9));
const hw = (z) => (z < 0 ? lerp(4.6, 0.7, front(z)) : lerp(4.6, 6.6, back(z) ** 1.3));
/** In the head: an arched beam, its corners chamfered (octagonal), a point in front and a flat adze behind. */
function inHead(x, y, z) {
  if (z < -44.6 || z > 32.6) return false;
  const ax = Math.abs(x), ay = Math.abs(y - yc(z)), w = hw(z), h = hh(z);
  return ax <= w && ay <= h && ax / w + ay / h <= 1.62;
}
/** In the collar round the eye: an octagonal boss, chamfered. */
const inCollar = (x, y, z) => Math.abs(x) <= 5.3 && Math.abs(z) <= 6.7 && Math.abs(y - HY) <= 8 && Math.abs(x) + Math.abs(z) <= 10.4 && Math.abs(y - HY) + Math.abs(z) * 0.55 <= 10.6;
const haftR = (y) => lerp(1.06, 0.92, clamp01((y + 16) / (HY + 20)));

function buildPick(id, headOnly) {
  const m = metalOf(id);
  const t = TIERS[m.tier] || TIERS[3];
  const v = new Fine(-9, 10, -22, HY + 16, -50, 40);
  if (!headOnly) {
    // haft: an oval ash shaft, swelling a little to the butt, a flared knob at the end
    v.fill(-4, 4, -16, HY + 8, -5, 5, (x, y, z) => { const k = haftR(y); return (x / (3.0 * k)) ** 2 + (z / (3.5 * k)) ** 2 <= 1; }, 1);
    v.ell(0, -15.6, 0, 4.4, 2.6, 4.9, 1);
    v.ell(0, -17.4, 0, 3.2, 1.4, 3.6, 3); // the butt cap
    // leather wrap, a strip wound in a spiral: raised where it lies, a groove between turns
    v.fill(-5, 5, -11, 19, -5, 5, (x, y, z) => {
      const k = haftR(y), a = Math.atan2(z, x) / (Math.PI * 2);
      const ph = ((y + a * 3.6) % 3.6 + 3.6) % 3.6;
      const r = ph < 3.1 ? 0.75 : 0.25;
      return (x / (3.0 * k + r)) ** 2 + (z / (3.5 * k + r)) ** 2 <= 1;
    }, 2);
    // twine whippings at both ends of the wrap
    for (const y0 of [-12.5, 19]) v.fill(-5, 5, y0, y0 + 2, -5, 5, (x, y, z) => { const k = haftR(y); return (x / (3.0 * k + 0.9)) ** 2 + (z / (3.5 * k + 0.9)) ** 2 <= 1; }, 8);
    // iron langets: straps down the front and back of the haft from the collar, riveted through
    for (const s of [-1, 1]) {
      v.fill(-2, 2, HY - 24, HY - 6, -5, 5, (x, y, z) => Math.abs(x) <= 1.5 - clamp01((HY - 8 - y) / 16) * 0.4 && s * z >= 3.1 * haftR(y) && s * z <= 3.1 * haftR(y) + 0.9, 6);
      for (const y of [HY - 22, HY - 14]) v.ell(0, y, s * (3.1 * haftR(y) + 0.9), 0.9, 0.9, 0.7, 7);
    }
  }
  // the head and its collar
  v.fill(-8, 8, HY - 22, HY + 12, -48, 36, inHead, 4);
  v.fill(-6, 6, HY - 9, HY + 9, -8, 8, inCollar, 5);
  // a raised ridge down the top of the point (a forged spine)
  v.fill(-1, 1, HY - 4, HY + 12, -40, -6, (x, y, z) => Math.abs(x) <= 0.6 && Math.abs(y - (yc(z) + hh(z) * 0.98)) <= 0.55, 4);
  if (!headOnly) {
    // the haft's end through the eye, split by a steel wedge
    v.fill(-4, 4, HY + 8, HY + 10, -5, 5, (x, y, z) => (x / 2.6) ** 2 + (z / 3.0) ** 2 <= 1, 1);
    v.box(-0.5, HY + 8, -2.8, 0.5, HY + 10.5, 2.8, 9);
  }
  // rivets on the collar
  for (const s of [-1, 1]) for (const y of [HY - 4, HY + 4]) v.ell(s * 5.5, y, 0, 1.0, 1.0, 1.0, 7);
  // a chipped tip on the rusty one
  if (m.tier === 1) v.carve(-3, 3, HY - 22, HY + 12, -46, -40, (x, y, z) => y > yc(z) - 0.2 && z < -41.5);
  const runes = [];
  const base = m.base;
  const metal = (x, y, z, e, fx, fy, fz) => {
    let c = forgedAt(base, x, y, z, e, fx, fy, fz, 13, { edge: m.tier >= 4 ? 0.42 : 0.3 });
    const tip = z < -30 || z > 24;
    // the ground bevels: bright toward the point and the adze edge, a hard line where they start
    if (tip && (e & (PX | NX | PY))) c = mix(c, lt(base, m.tier >= 4 ? 0.62 : 0.42), clamp01((Math.abs(z) - (z < 0 ? 30 : 24)) / 10) * 0.85 + 0.15);
    if ((z > -31 && z < -29.6) || (z > 23.6 && z < 25)) if (e & (PX | NX)) c = dk(c, 0.22);
    // scratches along the work, on the cheeks
    if ((e & (PX | NX)) && h3(fy, fx, Math.floor(fz / 9), 17) < 0.06) c = lt(c, 0.3);
    // the maker's stamp: a little paw on the right cheek, behind the collar
    if ((e & PX) && z > 9 && z < 14 && Math.abs(y - yc(z)) < 2.4) {
      const u = z - 11.5, w = y - yc(z);
      if ((u * u + w * w < 1.4) || [[-1.6, 1.4], [0, 2], [1.6, 1.4]].some(([a, b]) => (u - a) ** 2 + (w - b) ** 2 < 0.35)) c = dk(c, 0.45);
    }
    // forge scale near the eye, worn off toward the ends
    if (Math.abs(z) < 12 && h3(fx >> 2, fy >> 2, fz >> 2, 19) < 0.35 * (1 - Math.abs(z) / 12)) c = dk(c, 0.18);
    if (m.tier === 1) {
      const r = h3(Math.floor(x), Math.floor(y), Math.floor(z / 2), 11);
      if (r < 0.4) c = mix(c, r < 0.14 ? 0x7a3a1a : 0xa85a2a, 0.7);
    } else if (m.tier === 2) {
      if (h3(Math.floor(x), Math.floor(y), Math.floor(z), 12) < ((e & NY) ? 0.5 : 0.12)) c = mix(c, 0x4fa08a, 0.62); // verdigris in the hollows
    } else if (m.tier >= 5) {
      if (h3(fx, fy, fz, 14) < 0.02) c = 0xffffff;
      if (m.tier === 6 && h3(Math.floor(x / 2), fy, Math.floor(z / 4), 15) < 0.12) c = dk(c, 0.35); // adamant's damask
    }
    return c;
  };
  v.resolve({
    1: (x, y, z, e, fx, fy, fz) => {
      let c = grainY(m.tier === 1 && h3(0, Math.floor(y / 8), 0, 3) < 0.3 ? dk(t.wood, 0.08) : t.wood, x, y, z, fx, fy, fz, 21);
      if (y > 19 && y < 32) c = dk(c, 0.1 * (1 - (y - 19) / 13)); // grime where the paw slides up
      if (bits(e) >= 2) c = lt(c, 0.1);
      return c;
    },
    2: (x, y, z, e, fx, fy, fz) => {
      const a = Math.atan2(z, x) / (Math.PI * 2);
      const ph = ((y + a * 3.6) % 3.6 + 3.6) % 3.6;
      let c = leatherAt(t.wrap, fx, fy, fz, 23);
      if (ph > 2.8) c = dk(c, 0.35); // the turn's lower edge, in shadow
      else if (ph < 0.7) c = lt(c, 0.14); // its upper edge, catching light
      if (Math.abs(ph - 1.55) < 0.28 && (fy & 1)) c = lt(t.wrap2, 0.25); // the stitched seam
      if (y > -3 && y < 9 && Math.abs(Math.atan2(z, x) + 1.2) < 0.7) c = dk(c, 0.12); // sweat-darkened under the palm
      return c;
    },
    3: (x, y, z, e) => (e & NY ? dk(t.band, 0.3) : lt(t.band, 0.12)),
    4: (x, y, z, e, fx, fy, fz) => {
      // runes along the cheeks on mithril and up
      if (m.tier >= 5 && (e & (PX | NX)) && z > -30 && z < 24 && Math.abs(y - yc(z)) < 1.5) {
        const k = ((Math.floor(z) % 7) + 7) % 7;
        if (k !== 5 && k !== 6 && (k === 1 || Math.abs(y - yc(z)) < 0.6)) { runes.push([fx, fy, fz]); }
      }
      return metal(x, y, z, e, fx, fy, fz);
    },
    5: (x, y, z, e, fx, fy, fz) => {
      let c = forgedAt(dk(base, 0.16), x, y, z, e, fx, fy, fz, 29, { scale: 0.22 });
      if (Math.abs(Math.abs(y - HY) - 6.6) < 0.5) c = dk(c, 0.3); // the collar's forged rings
      if (m.tier === 1 && h3(fx >> 1, fy >> 1, fz >> 1, 16) < 0.4) c = mix(c, 0x8a4a22, 0.6);
      return c;
    },
    6: (x, y, z, e, fx, fy, fz) => forgedAt(t.band === BRASS ? 0x6a6e76 : dk(t.band, 0.1), x, y, z, e, fx, fy, fz, 31),
    7: (x, y, z, e) => (e & PY || e & PX ? lt(t.rivet, 0.35) : dk(t.rivet, 0.1)),
    8: (x, y, z, e, fx, fy) => ((fy % 2) ? t.twine : dk(t.twine, 0.28)),
    9: (x, y, z, e) => (e & PY ? 0xb8bcc4 : 0x6a6e76),
  });
  let glow = null;
  if (runes.length && !headOnly) {
    const runeC = m.tier === 6 ? 0x6af0b0 : 0x9ff0ff;
    const g = new Vox(-9 * R, 10 * R, (HY - 23) * R, (HY + 16) * R, -50 * R, 40 * R);
    for (const [x, y, z] of runes) { v.v.clear(x, y, z); g.set(x, y, z, runeC); }
    glow = g.geometry(false);
    glow.scale(1 / R, 1 / R, 1 / R);
  }
  return { geo: v.geometry(), glow, runeColor: m.tier === 6 ? 0x3ae08a : 0x5ad8ff };
}

/** Pickaxe for an item: { geo, glow, runeColor } (glow: mithril/adamant runes, else null). */
export function pickGeo(id) {
  const m = metalOf(id);
  return cached(`vm-pick-fine|${m.id}|${m.base}|${m.tier}`, () => buildPick(id, false));
}
/** The bare pick head (no haft, wrap or langets): the forge's work. */
export function pickHeadGeo(id) {
  const m = metalOf(id);
  return cached(`vm-pickhead-fine|${m.id}|${m.base}|${m.tier}`, () => buildPick(id, true).geo);
}

// ------------------------------------------------------------------ chisel & mallet
export function chiselGeo(id) {
  const it = id && ITEMS[id];
  const base = it?.icon?.c ?? 0xa0a6ae;
  const fine = /fine|badger|lumite|prism/.test(id || '');
  return cached(`vm-chisel-fine|${id}|${base}`, () => {
    const v = new Fine(-6, 7, -36, 50, -6, 7);
    // octagonal hardwood handle, waisted for the grip
    v.fill(-4, 4, -29, 13, -4, 4, (x, y, z) => { const k = 1 - 0.08 * Math.sin(clamp01((y + 27) / 38) * Math.PI); return x * x + z * z <= (3.4 * k) ** 2 && Math.abs(x) + Math.abs(z) <= 4.5 * k; }, 1);
    v.fill(-5, 5, 12.6, 16, -5, 5, (x, y, z) => x * x + z * z <= 3.8 * 3.8, 2); // brass ferrule
    v.fill(-5, 5, 15.6, 17, -5, 5, (x, y, z) => x * x + z * z <= 3.1 * 3.1, 6); // the bolster
    // the shank, chamfered square, then the blade flaring and thinning to its bevel
    v.fill(-4, 4, 16, 38, -4, 4, (x, y, z) => { const h = lerp(2.3, 1.85, (y - 16) / 22); return Math.abs(x) <= h && Math.abs(z) <= h && Math.abs(x) + Math.abs(z) <= h * 1.6; }, 3);
    v.fill(-5, 5, 38, 48.5, -4, 4, (x, y, z) => { const k = (y - 38) / 10.5; const bev = y > 44.5 ? (48.5 - y) / 4 : 1; return Math.abs(x) <= lerp(2.2, 3.7, k) && z >= -lerp(1.9, 0.7, k) && z <= lerp(1.9, 0.7, k) * bev + 0.05; }, 3);
    v.ell(0, -31, 0, 4.1, 2.7, 4.1, 4); // the struck cap, mushroomed
    v.ell(0, -29.3, 0, 3.7, 0.9, 3.7, 5); // its burr ring
    v.ell(0, -32.6, 0, 2.6, 0.9, 2.6, 4);
    v.resolve({
      1: (x, y, z, e, fx, fy, fz) => {
        let c = grainY(0xa86a3a, x, y, z, fx, fy, fz, 23);
        if (bits(e) >= 2) c = lt(c, 0.14); // the octagon's arrises, polished by hands
        if (y > -18 && y < 4) c = dk(c, 0.08);
        return c;
      },
      2: (x, y, z, e) => (e & PY ? lt(BRASS, 0.3) : (Math.floor(y * 2) % 3 === 0 ? dk(BRASS, 0.2) : BRASS)),
      3: (x, y, z, e, fx, fy, fz) => {
        let c = forgedAt(base, x, y, z, e, fx, fy, fz, 5, { edge: 0.36 });
        if (y >= 44.5 && (e & (PZ | NZ | PY))) c = lt(base, 0.6); // the honed bevel
        if (y > 47.6) c = lt(base, 0.75);
        if ((e & (PX | NX)) && h3(fy, fz, fx >> 2, 7) < 0.05) c = lt(c, 0.3);
        if (fine && h3(fx, fy, fz, 5) < 0.03) c = 0xffffff;
        return c;
      },
      4: (x, y, z, e, fx, fy, fz) => forgedAt(dk(base, 0.22), x, y, z, e, fx, fy, fz, 9, { edge: 0.45 }),
      5: (x, y, z, e) => (e & NY ? dk(base, 0.45) : lt(dk(base, 0.2), 0.2)),
      6: () => dk(BRASS, 0.32),
    });
    return v.geometry();
  });
}

/** The wooden mallet for the left paw: head centre at (0, 28, 0), barrel along Z (faces at z = ±10). */
export const MALLET_HEAD = 28;
export function malletGeo() {
  return cached('vm-mallet-fine', () => {
    const v = new Fine(-8, 9, -16, 36, -12, 12);
    v.fill(-3, 3, -14, 22, -3, 3, (x, y, z) => { const k = y < -8 ? 1.12 : y > 16 ? 0.9 : 1; return x * x + z * z <= (2.5 * k) ** 2; }, 1);
    v.ell(0, -14.5, 0, 3.1, 1.6, 3.1, 1);
    v.fill(-8, 8, 21, 36, -11, 11, (x, y, z) => { const r = 6.6 - Math.max(0, Math.abs(z) - 9) * 0.9; return x * x + (y - 28) ** 2 <= r * r && Math.abs(z) <= 10; },
      (x, y, z) => (Math.abs(z) > 6.8 && Math.abs(z) < 8.4 ? 3 : 2));
    v.resolve({
      1: (x, y, z, e, fx, fy, fz) => grainY(0x9a6a3a, x, y, z, fx, fy, fz, 24),
      2: (x, y, z, e, fx, fy, fz) => {
        if (e & (PZ | NZ)) { const r = Math.hypot(x, y - 28); return Math.floor(r * 1.5) % 3 === 0 ? 0x8a5a2e : h3(fx, fy, 1, 3) < 0.1 ? 0x6a4224 : 0xc08a52; } // end grain, bruised
        let c = grainY(0xb07a42, x, z, y - 28, fx, fz, fy, 25);
        if (bits(e) >= 2) c = lt(c, 0.12);
        return c;
      },
      3: (x, y, z, e) => (e & PY ? 0xa8aeb6 : bits(e) >= 2 ? 0x8a9098 : 0x5a5e66),
    });
    return v.geometry();
  });
}

// ------------------------------------------------------------------ brush
export function brushGeo(id) {
  const badger = /badger/.test(id || '');
  return cached(`vm-brush-fine|${badger}`, () => {
    const v = new Fine(-9, 10, -18, 46, -6, 7);
    // a turned handle: a bead at the end, a swell for the fingers, lacquered
    v.fill(-4, 4, -16, 17, -4, 4, (x, y, z) => { const r = y < -12 ? 3.7 : y < -10.5 ? 3.0 : 3.0 + 0.35 * Math.sin(((y + 10) / 27) * Math.PI); return x * x + z * z <= r * r; }, 1);
    v.carve(-5, 5, -15, -10, -2, 2, (x, y, z) => (y + 13) ** 2 + z * z <= 1.7); // hang hole
    // a crimped ferrule, flattening into the bristle head
    v.fill(-7, 7, 16, 23, -3, 3, (x, y, z) => Math.abs(x) <= lerp(3.6, 6.3, (y - 16) / 7) && Math.abs(z) <= lerp(3.0, 2.6, (y - 16) / 7), 2);
    // bristles in tufts, splayed a little, ragged ends
    for (let x = -6.5; x < 6.5; x += 0.5) for (let z = -2.25; z < 2.5; z += 0.5) {
      const tuft = Math.floor((x + 7) / 1.5) * 7 + Math.floor((z + 3) / 1.5);
      const len = 14.5 + h3(Math.round(x * 2), Math.round(z * 2), 7, 3) * 2.5 + h3(tuft, 1, 2, 4) * 2;
      const spread = x * 0.07, sz = z * 0.04;
      v.line(x, 23, z, x + spread * len, 23 + len, z + sz * len, 0.3, 3);
    }
    v.resolve({
      1: (x, y, z, e, fx, fy, fz) => {
        let c = grainY(badger ? 0x5a3a2a : 0xb8864e, x, y, z, fx, fy, fz, 26);
        if (y < -10.5 && y > -12.2) c = dk(c, 0.3); // the turned groove
        if ((e & PY) || (e & PX)) c = lt(c, 0.12); // lacquer sheen
        return c;
      },
      2: (x, y, z, e) => {
        let c = badger ? 0xc8ccd4 : BRASS;
        if (e & PY) c = lt(c, 0.25);
        if (Math.abs(y - 19.5) < 0.6 || Math.abs(y - 17.4) < 0.4) c = dk(c, 0.3); // the crimps
        if (bits(e) >= 2) c = lt(c, 0.3);
        return c;
      },
      3: (x, y, z, e, fx, fy, fz) => {
        const k = y - 23;
        if (badger) return k < 5 ? 0x2a2624 : k < 11 ? 0xf0ece4 : (fx + fz) & 1 ? 0x8a8480 : 0x6a6460;
        let c = k > 13 ? 0xf0dcae : (fx + fz) & 1 ? 0xd8b880 : 0xc49a62;
        if (k > 11 && h3(fx, fy, fz, 9) < 0.2) c = mix(c, 0x8a7058, 0.5); // dust in the tips
        return c;
      },
    });
    return v.geometry();
  });
}

// ------------------------------------------------------------------ the smith's hammer and tongs
export const HAMMER_HEAD = 82;
export const HAMMER_FACE = [0, HAMMER_HEAD, -12];
export const TONGS_RIVET = 60;
export const TONGS_JAW = [0, 84, 0];
const IRON = 0x45444c, ASH = 0xb88e5c, LEATHER = 0x5a3220;

/** Cross-peen smithing hammer: ash handle with a leather grip, a forged head with a polished face. */
export function hammerGeo() {
  return cached('vm-smith-hammer-fine', () => {
    const H = HAMMER_HEAD;
    const v = new Fine(-7, 8, -20, H + 9, -14, 14);
    v.fill(-4, 4, -17, H + 6, -5, 5, (x, y, z) => { const k = y > 40 ? 0.84 : 1; return (x / (2.5 * k)) ** 2 + (z / (3.1 * k)) ** 2 <= 1; }, 1);
    v.ell(0, -16, 0, 3.1, 2.3, 3.7, 1);
    v.fill(-4, 4, -9, 11, -5, 5, (x, y, z) => { const a = Math.atan2(z, x) / (Math.PI * 2); const ph = ((y + a * 3) % 3 + 3) % 3; const r = ph < 2.5 ? 0.55 : 0.2; return (x / (2.5 + r)) ** 2 + (z / (3.1 + r)) ** 2 <= 1; }, 2);
    v.fill(-6, 6, H - 6, H + 7, -13, 13, (x, y, z) => {
      const ax = Math.abs(x), ay = Math.abs(y - H);
      if (z < -11.6 || z > 11.6) return false;
      if (z < -5) return ax <= 4.4 && ay <= 4.8 && ax + ay <= 7.6;
      if (z < 4) return ax <= 3.8 - 0.25 * Math.sin(((z + 5) / 9) * Math.PI) && ay <= 4.8;
      const t = (z - 4) / 7.6;
      return ax <= 4.2 - t * 0.4 && ay <= 4.6 - t * 3.7;
    }, (x, y, z) => (z < -10.8 ? 4 : 3));
    v.box(-0.6, H + 4, -2, 0.6, H + 6, 2, 5);
    v.resolve({
      1: (x, y, z, e, fx, fy, fz) => grainY(ASH, x, y, z, fx, fy, fz, 31),
      2: (x, y, z, e, fx, fy, fz) => {
        const a = Math.atan2(z, x) / (Math.PI * 2), ph = ((y + a * 3) % 3 + 3) % 3;
        let c = leatherAt(LEATHER, fx, fy, fz, 33);
        if (ph > 2.3) c = dk(c, 0.35); else if (ph < 0.5) c = lt(c, 0.15);
        return c;
      },
      3: (x, y, z, e, fx, fy, fz) => {
        let c = forgedAt(IRON, x, y, z, e, fx, fy, fz, 5);
        if (z > 9 && (e & (PY | NY | PZ))) c = lt(0x8a8c94, 0.22);
        if (z < -7 && (e & (PX | NX | PY | NY))) c = mix(c, 0x9aa0a8, 0.35);
        return c;
      },
      4: (x, y, z, e, fx, fy) => {
        const r = Math.hypot(x, y - H);
        if (r > 4.1) return 0x8a8e96;
        return r < 1.8 ? 0xf4f6fa : h3(fx, fy, 1, 7) < 0.25 ? 0xc8ccd4 : 0xdde2e8;
      },
      5: (x, y, z, e) => (e & PY ? 0x9aa0a8 : 0x6a6e76),
    });
    return v.geometry();
  });
}

/** Flat-bit tongs: { reins, jawA, jawB, tipA, tipB } (frames as before: reins at the grip, jaws about the rivet). */
export function tongsGeo() {
  return cached('vm-smith-tongs-fine', () => {
    const Rv = TONGS_RIVET;
    const v = new Fine(-9, 10, -20, Rv + 8, -6, 7);
    const reinX = (y) => (y < -10 ? 3.2 + (-10 - y) * 0.2 : y < 30 ? 3.0 + (y + 10) * 0.03 : 4.2 - (y - 30) / (Rv - 30) * 3.0);
    for (const s of [-1, 1]) {
      v.fill(-9, 9, -18, Rv, -3, 3, (x, y, z) => { const dx = x - s * reinX(y); return Math.abs(dx) <= 1.35 && Math.abs(z) <= 1.7 && Math.abs(dx) / 1.35 + Math.abs(z) / 1.7 <= 1.6; }, 1);
      v.ell(s * reinX(-17), -17, 0, 1.9, 1.9, 2.1, 1);
    }
    v.fill(-7, 7, 40, 43, -3, 3, (x, y, z) => Math.abs(x) <= 5.4 && Math.abs(z) <= 2.2 && !(Math.abs(x) < 3.8 && Math.abs(z) < 0.8), 2);
    v.fill(-6, 6, Rv - 5, Rv + 5, -3, 3, (x, y, z) => x * x + (y - Rv) ** 2 <= 4.6 * 4.6 && Math.abs(z) <= 2.2, 2);
    v.fill(-2, 2, Rv - 2, Rv + 2, 2, 4, (x, y, z) => x * x + (y - Rv) ** 2 <= 1.8 * 1.8 && z <= 2.2 + 0.9 * (1 - (x * x + (y - Rv) ** 2) / 3.3), 3);
    v.resolve({
      1: (x, y, z, e, fx, fy, fz) => forgedAt(IRON, x, y, z, e, fx, fy, fz, 11),
      2: (x, y, z, e, fx, fy, fz) => forgedAt(IRON, x, y, z, e, fx, fy, fz, 12),
      3: (x, y, z, e) => (e & PZ ? 0xd0d4dc : 0x9a9ea6),
    });
    const reins = v.geometry();
    const jaw = (s, tips) => {
      const J = new Fine(-6, 7, -2, 32, -6, 7);
      const t = TONGS_JAW[1] - Rv;
      const xAt = (y) => (y < 10 ? s * (0.4 + y * 0.12) : s * (1.6 + Math.max(0, y - 10) * 0.02));
      J.fill(-6, 6, -1, t + 6, -5, 5, (x, y, z) => (y < 14 ? Math.abs(x - xAt(y)) <= 1.4 && Math.abs(z) <= 1.7 : Math.abs(x - xAt(y)) <= 1.0 && Math.abs(z) <= 3.8 - Math.max(0, y - t - 3) * 0.6 && y <= t + 5.5), 1);
      J.resolve({ 1: (x, y, z, e, fx, fy, fz) => forgedAt(IRON, x, y, z, e, fx, fy, fz, 13 + s) });
      const inner = new Set();
      const V = J.v;
      for (let y = 16 * R; y < (t + 6) * R; y++) for (let z = -5 * R; z < 7 * R; z++) for (let x = -6 * R; x < 7 * R; x++) {
        if (V.has(x, y, z) && !V.has(x - s, y, z)) inner.add(`${x},${y},${z}`);
      }
      if (tips) J.paint((x, y, z) => (inner.has(`${x},${y},${z}`) ? 0x5e5a5c : -1));
      else J.paint((x, y, z) => (inner.has(`${x},${y},${z}`) ? -1 : undefined));
      return J.geometry();
    };
    return { reins, jawA: jaw(1, false), jawB: jaw(-1, false), tipA: jaw(1, true), tipB: jaw(-1, true) };
  });
}
