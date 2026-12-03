// Voxel models for the mine's floors (wave 22): clay pots and plank crates to smash, the timber
// headframe and ladder over the way down, the rope ladder you came down by, the iron gate across a
// warden's hall, and old bones. Hand-shaped (lopsided, banded, nailed), 1/32 m for small things and
// 1/24 m for the big timber (docs/DEV_GUIDE.md art rules). Each returns a BufferGeometry in metres.
import { Vox, dk, lt, h3 } from '../../gfx/char/vox.js';
import { geo } from '../ruins/models.js';

const S32 = 1 / 32, S24 = 1 / 24;
const CLAY = [0xa4562e, 0xbc6a3a, 0xd08850, 0x7e3e22], SLIP = 0xe8c890, SOOT = 0x3a2420;
const OAK = 0x8a6236, OAK_D = 0x5a3c1e, OAK_L = 0xa47a46, IRON = 0x4a4c52, IRON_L = 0x7a7e86, IRON_D = 0x2e3036, RUST = 0x8a4a2a;
const ROPE = 0xc4a46a, ROPE_D = 0x8e7244, BONE = 0xe6dcc0, BONE_D = 0xb8a888;
const grain = (c, x, y, z, k = 0.07, s = 1) => (h3(x, y, z, s) < 0.28 ? dk(c, k) : h3(x, y, z, s + 7) < 0.14 ? lt(c, k) : c);

/**
 * A clay pot (origin: floor, centre). v: 0 a tall jar with a flared lip, 1 a squat crock with two
 * lugs, 2 a lopsided amphora. Painted bands and a zigzag in slip, soot round the foot.
 */
export function pot(v = 0, seed = 1) {
  const H = v === 1 ? 11 : v === 2 ? 17 : 14;
  const prof = (t) => {
    // radius (voxels) at height fraction t: foot, belly, shoulder, neck, lip
    if (v === 1) return t < 0.1 ? 3.6 : t < 0.75 ? 4.6 + Math.sin(t * 3.3) * 0.9 : t < 0.88 ? 3.4 : 3.9;
    if (v === 2) return t < 0.08 ? 2.2 : t < 0.62 ? 2.6 + Math.sin(t * 4.6) * 2.4 : t < 0.86 ? 2.0 : 2.6;
    return t < 0.1 ? 3 : t < 0.7 ? 3.4 + Math.sin(t * 4.2) * 1.6 : t < 0.86 ? 2.6 : 3.3;
  };
  const vx = new Vox(-8, 8, 0, H + 1, -8, 8);
  const lean = (h3(seed, 1, 2, 3) - 0.5) * 0.12;
  for (let y = 0; y < H; y++) {
    const t = y / H, r = prof(t) + (h3(y, seed, 0, 5) - 0.5) * 0.35, cx = lean * y;
    vx.fill(Math.floor(cx - r - 1), Math.ceil(cx + r + 1), y, y, -Math.ceil(r + 1), Math.ceil(r + 1), (x, yy, z) => {
      const d = Math.hypot(x - cx, z);
      return d <= r && (t > 0.8 || y === 0 || d > r - 1.3); // hollow above the floor, open mouth
    }, (x, yy, z) => {
      const a = Math.atan2(z + 0.5, x + 0.5 - cx);
      const band = Math.abs(t - 0.58) < 0.045 || Math.abs(t - 0.3) < 0.03;
      const zig = Math.abs(t - 0.44 - Math.abs(((a * 3 / Math.PI) % 1 + 1) % 1 - 0.5) * 0.12) < 0.03;
      if (y === H - 1) return CLAY[2];
      if (band || zig) return v === 2 ? SOOT : SLIP;
      if (t < 0.12) return h3(x, y, z, 9) < 0.5 ? SOOT : CLAY[3];
      const lit = (x - cx) < 0 && z < 1;
      return grain(lit ? CLAY[1] : CLAY[0], x, y, z, 0.06, 11);
    });
  }
  if (v === 1) for (const s of [-1, 1]) vx.box(s * 6 - (s > 0 ? 1 : 0), 6, -1, s * 6 + (s > 0 ? 0 : 1), 8, 1, CLAY[3]);
  if (v === 2) for (const s of [-1, 1]) vx.line(s * 2, 14, 0, s * 4.5, 10, 0, CLAY[0], 0.7);
  return geo(vx, [0, 0, 0], S32);
}

/** A plank crate (origin: floor, centre): 0.5 m, battens on the corners, a brace across, nails. */
export function crate() {
  const v = new Vox(-8, 8, 0, 16, -8, 8);
  v.box(-8, 0, -8, 8, 16, 8, (x, y, z) => {
    const ex = x === -8 || x === 7, ez = z === -8 || z === 7, ey = y === 0 || y === 15;
    if ((ex && ez) || (ex && ey) || (ez && ey)) return OAK_D;
    const nail = ((ex || ez) && (y === 2 || y === 13) && (Math.abs(x) === 6 || Math.abs(z) === 6)) || (ey && Math.abs(x) === 6 && Math.abs(z) === 6);
    if (nail) return IRON_L;
    // the brace: a diagonal plank on the front and the back
    if (ez && Math.abs((x + 8) - y) <= 1) return OAK_L;
    const seam = (ex ? z : x) % 5 === 0;
    return seam ? dk(OAK, 0.2) : grain(OAK, x, y, z, 0.08, 3);
  });
  return geo(v, [0, 0, 0], S32);
}

/**
 * The way down, framed (origin: the pit's middle at floor level; the pit is ±0.72 m): two timber
 * posts, a crossbeam with a pulley, the rope running down into the dark, a ladder's rails standing
 * up out of the pit, a lantern on a hook. 1/24 m.
 */
export function headframe() {
  const v = new Vox(-26, 26, -78, 64, -22, 22);
  const post = (x) => v.box(x - 2, -4, -2, x + 2, 58, 2, (xx, y, z) => (y % 11 === 0 ? OAK_D : grain(xx === x - 2 ? OAK_L : OAK, xx, y, z, 0.08, 5)));
  post(-22); post(22);
  // the crossbeam and its braces
  v.box(-25, 56, -3, 25, 61, 3, (x, y, z) => (y === 60 ? OAK_L : grain(OAK, x, y, z, 0.08, 6)));
  v.line(-21, 44, 0, -12, 56, 0, OAK_D, 1.1); v.line(21, 44, 0, 12, 56, 0, OAK_D, 1.1);
  // iron bands and bolts
  for (const x of [-22, 22]) for (const y of [20, 50]) v.box(x - 3, y, -3, x + 3, y + 2, 3, (xx, yy, z) => ((xx + z) % 3 === 0 ? IRON_L : IRON));
  // the pulley: a spoked wheel hanging under the beam
  for (let a = 0; a < 48; a++) { const t = a / 48 * Math.PI * 2; v.set(Math.round(Math.cos(t) * 5), 49 + Math.round(Math.sin(t) * 5), 0, a % 6 ? IRON : IRON_L); v.set(Math.round(Math.cos(t) * 5), 49 + Math.round(Math.sin(t) * 5), 1, IRON_D); }
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 4; v.line(-Math.cos(t) * 4, 49 - Math.sin(t) * 4, 0, Math.cos(t) * 4, 49 + Math.sin(t) * 4, 0, RUST, 0.5); }
  v.box(-1, 49, -1, 1, 56, 1, IRON_D);
  // the rope, down into the pit
  for (let y = -76; y < 49; y++) v.set(5, y, 0, (y >> 1) % 2 ? ROPE : ROPE_D);
  v.box(3, -8, -2, 8, -4, 2, OAK_D); // a bucket's rim far down
  // a ladder's rails standing out of the pit (the north side), rungs every 7
  for (const x of [-9, 9]) v.box(x - 1, -78, -18, x + 1, 14, -15, (xx, y, z) => (y > 12 ? OAK_D : grain(OAK_L, xx, y, z, 0.08, 7)));
  for (let y = -74; y < 12; y += 7) v.box(-9, y, -17, 9, y + 1, -15, (x, yy, z) => grain(OAK, x, yy, z, 0.1, 8));
  // a lantern on a hook off the left post
  v.box(-21, 40, 2, -20, 42, 8, IRON);
  v.box(-23, 30, 6, -17, 38, 11, (x, y, z) => (y === 30 || y === 37 || x === -23 || x === -18 ? IRON : 0xffc870));
  return geo(v, [0, 0, 0], S24);
}

/** The lantern's glass of the headframe (glowing part), for an emissive copy: a small warm block. */
export function headLamp() {
  const v = new Vox(-24, -16, 30, 39, 5, 12);
  v.box(-22, 31, 7, -18, 37, 10, (x, y) => (y > 34 ? 0xffe0a0 : 0xffb850));
  return geo(v, [0, 0, 0], S24);
}

/** A rope ladder hanging out of the roof where you came down (origin: its foot). 1/24 m. */
export function ropeLadder(len = 4.6) {
  const n = Math.round(len * 24);
  const v = new Vox(-10, 10, 0, n + 2, -2, 3);
  for (const x of [-8, 8]) for (let y = 0; y < n; y++) v.set(x + ((y >> 3) % 2 ? 0 : (x > 0 ? -1 : 1)) * 0, y, 0, (y >> 1) % 2 ? ROPE : ROPE_D);
  for (let y = 3; y < n; y += 8) v.box(-8, y, -1, 9, y + 2, 2, (x, yy, z) => grain(OAK, x, yy, z, 0.1, 9));
  return geo(v, [0, 0, 0], S24);
}

/** The iron gate across a warden's hall (origin: floor, centre; across x, w metres wide). 1/24 m. */
export function portcullis(w = 3.2, hgt = 3) {
  const W = Math.round(w * 12), H = Math.round(hgt * 24);
  const v = new Vox(-W - 1, W + 1, -2, H + 2, -3, 3);
  for (let x = -W; x <= W; x += 6) v.box(x - 1, -2, -1, x + 1, H, 1, (xx, y, z) => (y < 2 ? IRON_L : h3(xx, y, z, 3) < 0.12 ? RUST : xx === x - 1 ? IRON_L : IRON));
  for (let y = 10; y < H; y += 16) v.box(-W, y, -2, W, y + 2, 2, (x, yy, z) => (x % 6 === 0 ? IRON_L : IRON_D));
  // spikes along the foot
  for (let x = -W; x <= W; x += 6) { v.set(x, -3 + 1, 0, IRON_L); }
  return geo(v, [0, 0, 0], S24);
}

/** Old bones (origin: floor). v: 0 a long bone and a rib, 1 a little heap, 2 a spine, 3 ribs standing. */
export function bones(v = 0) {
  const x = new Vox(-14, 14, 0, 10, -14, 14);
  const bone = (ax, az, bx, bz, y = 1) => {
    x.line(ax, y, az, bx, y, bz, (xx, yy, zz) => (h3(xx, yy, zz, 4) < 0.25 ? BONE_D : BONE), 0.8);
    x.ell(ax, y, az, 1.4, 1.2, 1.4, BONE_D); x.ell(bx, y, bz, 1.4, 1.2, 1.4, BONE);
  };
  if (v === 0) { bone(-9, -2, 8, 3); x.line(-4, 1, 5, 2, 4, 9, BONE_D, 0.6); x.line(2, 4, 9, 7, 1, 11, BONE_D, 0.6); }
  else if (v === 1) { bone(-6, -6, 5, 2); bone(-3, 6, 6, -5, 2); bone(-8, 2, 1, 7, 3); }
  else if (v === 2) { for (let k = 0; k < 8; k++) x.ell(-10 + k * 3, 1, Math.sin(k * 0.7) * 2, 1.3, 1.1, 1.5, k % 2 ? BONE : BONE_D); }
  else { for (let k = 0; k < 4; k++) { const z = -6 + k * 4; x.line(-5, 0, z, -2, 6, z + 1, BONE, 0.6); x.line(5, 0, z, 2, 6, z + 1, BONE_D, 0.6); x.line(-2, 6, z + 1, 2, 6, z + 1, BONE, 0.6); } }
  return geo(x, [0, 0, 0], S32);
}

/** Shards a smashed pot or crate breaks into: [{x, y, z, c}] in model voxels around 0 (Bodies works in world voxels). */
export function shardsOf(kind, k) {
  const cols = kind === 'crate' ? [OAK, OAK_D, OAK_L] : [CLAY[0], CLAY[1], SLIP];
  const out = [];
  const n = kind === 'crate' ? 3 + (k % 3) : 2 + (k % 2);
  for (let i = 0; i < n; i++) out.push({ x: i, y: (k >> i) & 1, z: kind === 'crate' ? 0 : (i & 1), c: cols[(i + k) % 3] });
  return out;
}
