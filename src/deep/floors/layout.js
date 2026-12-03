// A floor of the mine, planned (wave 22, docs/DEEP.md › Floors). Spelunky's trick on a small
// grid: a guaranteed path of cells from the arrival (top row) to the way down (bottom row), each
// cell a hand-laid room template (./rooms.js, turned and mirrored), side rooms hung off the path
// (an ore pocket, a den, a nook sealed behind a plug of rubble), short winding corridors joining
// them, and the rooms set at slightly different levels so the corridors ramp. The result is a
// top-down raster (0.25 m) of open ground, floor and roof heights and their signed distance to the
// rock; the generator's caveDensity reads it (floorDensity) and everything else (strata, moss,
// crystals, ore, the chunk workers) works as it does in the old open caves. Pure and deterministic.
//
// makeFloorPlan(seed, n, { sealed }) → a plan with the same fields as Generator.makePlan, plus
// plan.floor = { n, zone, y, biome, ras, rooms, props, exit, arrive, den, nook, seal, warden, cover }.
import { makeNoise3D } from '../noise.js';
import { M, VOX } from '../materials.js';
import { ORE_ID, ORE_SPAWN } from '../../data/ores.js';
import { makeRng } from '../../core/util.js';
import { liftBB } from '../gen/lifts.js';
import { makeCluster } from '../gen/vaults.js';
import { VEIN_OF } from '../gen/veins.js';
import { RM } from '../ruins/mats.js';
import { floorZone, floorDepth, isCheckpoint, WARDEN_FLOOR, floorLiftId, floorName } from '../../data/floors.js';
import { ROOMS, roomsFor, turnRoom } from './rooms.js';

export const RES = 0.25; // raster step (m)
const CELL = 13; // a grid cell (m): a room and the corridor round it
const ROCK = new Set(['#', 'o', 'P']);
const HEIGHT = { '.': 0, '-': 0.3, '^': 0.6, '=': 0.9, '_': -0.3, '~': -0.6 };
const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const CRYSTAL_OF = [0, M.CRYSTAL_AMBER, M.CRYSTAL_GREEN, M.CRYSTAL, M.CRYSTAL_FIRE, M.CRYSTAL_ICE, M.CRYSTAL_VOID];
const GLOW_OF = [0, [1.2, 0.8, 0.3], [0.45, 1.1, 0.55], [0.55, 0.75, 1.3], [1.4, 0.5, 0.2], [0.5, 0.9, 1.4], [0.9, 0.5, 1.3]];

/** The world seed for a visit to floor n (a fresh layout each day, like Stardew's mines). */
export function floorSeed(base, n, day = 1) {
  let h = (base | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (n * 2654435761), 1597334677) ^ Math.imul(day + 17, 3266489917);
  h ^= h >>> 15;
  return ((h >>> 0) % 2000000000) + 1;
}

/** Weighted pick of a zone's ore ([[id, w], ...]); bias > 0 favours the first (the staple). */
function pickOre(rng, zone, bias = 0) {
  const list = (ORE_SPAWN[zone] || ORE_SPAWN[1]).filter(([id]) => ORE_ID[id] !== undefined);
  if (bias && rng() < bias) return list[Math.floor(rng() * Math.min(3, list.length))][0];
  let r = rng() * list.reduce((s, e) => s + e[1], 0);
  for (const [id, w] of list) { r -= w; if (r <= 0) return id; }
  return list[0][0];
}

export function makeFloorPlan(seed, n, opts = {}) {
  const rng = makeRng(seed);
  const zone = floorZone(n), depth = floorDepth(n), Y = -depth;
  const warden = WARDEN_FLOOR[n] || null;
  const sealed = !!warden && opts.sealed !== false;
  const lift = isCheckpoint(n);
  const cols = warden ? 4 : n <= 2 ? 3 : 3 + (rng() < 0.55 ? 1 : 0), rows = 3;
  const plan = {
    seed, W: 10, D: 8,
    noise: [makeNoise3D(seed), makeNoise3D(seed + 11), makeNoise3D(seed + 23), makeNoise3D(seed + 37)],
    house: { x0: 9000, x1: 9001, z0: 9000, z1: 9001, y0: 9000, y1: 9001 },
    town: { x: 9000, y: 9000, z: 9000, r: 1 },
    shaft: { x: 9000, z: 9000 },
    stations: [], lifts: [], areas: [], dangers: [], lights: [], features: [], mouths: [], burrows: [], ruins: [], rooms: [],
    trails: [], geodes: [], wardens: [], veins: [], clusters: [], falls: [], signs: [], remains: [], path: [], plugs: 0,
    prologue: null, net: null, dinoGrow: null,
  };
  // ------------------------------------------------------------ the path (top row → bottom row)
  const key = (c, r) => c + ',' + r;
  let path = null;
  for (let attempt = 0; attempt < 20 && !path; attempt++) {
    let c = warden ? 0 : rng.int(0, cols - 1), r = 0, dir = c === 0 ? 1 : c === cols - 1 ? -1 : (rng() < 0.5 ? -1 : 1);
    const P = [[c, r]], seen = new Set([key(c, r)]);
    for (let guard = 0; guard < 30; guard++) {
      const want = warden ? (r === 0 && c < cols - 1) : rng() < 0.5;
      let moved = false;
      if (want) {
        let nc = c + dir;
        if (nc < 0 || nc >= cols || seen.has(key(nc, r))) { dir = -dir; nc = c + dir; }
        if (nc >= 0 && nc < cols && !seen.has(key(nc, r))) { c = nc; moved = true; }
      }
      if (!moved) {
        if (r === rows - 1 || (warden && r === 1)) break;
        r++;
      }
      P.push([c, r]); seen.add(key(c, r));
    }
    if (P.length >= (warden ? 5 : 4) && P.length <= 8) path = P;
  }
  if (!path) path = [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]];
  const cells = new Map(); // key → { c, r, role, links: Set(side), secret: Set(side), seal }
  const cell = (c, r) => cells.get(key(c, r));
  path.forEach(([c, r], i) => cells.set(key(c, r), { c, r, role: 'hall', i, links: new Set(), secret: new Set(), seal: new Set() }));
  const link = (a, b, kind = '') => {
    const s = b.c > a.c ? 'E' : b.c < a.c ? 'W' : b.r > a.r ? 'S' : 'N';
    a.links.add(s); b.links.add(OPP[s]);
    if (kind === 'secret') { a.secret.add(s); b.secret.add(OPP[s]); }
    if (kind === 'seal') { a.seal.add(s); b.seal.add(OPP[s]); }
  };
  const P = path.map(([c, r]) => cell(c, r));
  // roles along the path
  P[0].role = lift ? 'lift' : 'entry';
  P[P.length - 1].role = 'exit';
  const mid = P.slice(1, -1);
  if (warden) {
    P[P.length - 2].role = 'arena';
    mid.slice(0, -1).forEach((q, i) => { q.role = i % 2 ? 'ore' : 'hall'; });
  } else {
    const roles = ['ore', 'den', 'hall', 'ore', 'hall', 'hall'];
    // floor 1 eases in: the den is off the path, the first room after the arrival is ore
    const order = n === 1 ? ['ore', 'hall', 'hall', 'ore'] : roles.slice(0, mid.length).sort(() => rng() - 0.5);
    mid.forEach((q, i) => { q.role = order[i] || 'hall'; });
  }
  for (let i = 1; i < P.length; i++) link(P[i - 1], P[i], warden && P[i].role === 'exit' && sealed ? 'seal' : '');
  // side rooms: a nook behind a plug (always), an ore pocket, and a den if the path has none
  const free = [];
  for (const q of P) for (const s of 'NESW') {
    const [dx, dz] = DIRS[s], c = q.c + dx, r = q.r + dz;
    if (c < 0 || r < 0 || c >= cols || r >= rows || cell(c, r)) continue;
    if (q.role === 'lift' && s === 'N') continue;
    free.push({ c, r, from: q });
  }
  free.sort(() => rng() - 0.5);
  const sides = ['nook', P.some((q) => q.role === 'den') ? 'ore' : 'den', 'ore'];
  if (warden) sides.length = 1;
  for (const role of sides) {
    const f = free.find((x) => !cell(x.c, x.r) && x.from.role !== 'exit' && (role !== 'nook' || x.from.role !== 'arena'));
    if (!f) break;
    const q = { c: f.c, r: f.r, role, i: -1, links: new Set(), secret: new Set(), seal: new Set() };
    cells.set(key(f.c, f.r), q);
    link(f.from, q, role === 'nook' ? 'secret' : '');
  }
  // ------------------------------------------------------------ the raster
  const ox = -cols * CELL / 2, oz = -rows * CELL / 2;
  const w = Math.round(cols * CELL / RES) + 1, h = Math.round(rows * CELL / RES) + 1;
  const open = new Uint8Array(w * h), fl = new Float32Array(w * h), rf = new Float32Array(w * h), cap = new Float32Array(w * h);
  const room = new Int8Array(w * h).fill(-1);
  const toI = (x) => Math.round((x - ox) / RES), toK = (z) => Math.round((z - oz) / RES);
  const F = { n, zone, y: Y, depth, rooms: [], props: [], exit: null, arrive: null, den: null, nook: null, seal: null, warden, cover: false, cols, rows };
  const levels = [-0.9, -0.45, 0, 0, 0.45, 0.9];
  const roomList = [...cells.values()];
  roomList.forEach((q, ri) => {
    const pool = roomsFor(q.role);
    let T = pool[Math.floor(rng() * pool.length)], turned = null;
    // a turn and a mirror that opens every side this room needs
    const tries = [];
    for (let k = 0; k < 4; k++) for (const fl2 of [false, true]) tries.push([k, fl2]);
    tries.sort(() => rng() - 0.5);
    for (const [k, f2] of T.fixed ? [[0, false]] : tries) {
      const t = turnRoom(T, k, f2);
      if ([...q.links].every((s) => t.doors.includes(s))) { turned = t; break; }
    }
    if (!turned) { T = ROOMS.find((x) => x.id === 'hall_pillars'); turned = turnRoom(T, 0, false); }
    const s = T.s || 1, size = 9 * s;
    const jx = q.role === 'lift' || warden ? 0 : (rng() - 0.5) * 2, jz = q.role === 'lift' || warden ? 0 : (rng() - 0.5) * 2;
    const cx = ox + (q.c + 0.5) * CELL + jx, cz = oz + (q.r + 0.5) * CELL + jz;
    const dy = q.role === 'entry' || q.role === 'lift' || q.role === 'arena' ? 0 : levels[Math.floor(rng() * levels.length)];
    const R = { id: ri, role: q.role, tpl: T.id, c: q.c, r: q.r, x: cx, z: cz, y: Y + dy, dy, size, s, h: T.h, links: [...q.links], secret: [...q.secret], seal: [...q.seal] };
    q.R = R;
    F.rooms.push(R);
    const x0 = cx - size / 2, z0 = cz - size / 2;
    const charAt = (gx, gz) => (gx < 0 || gz < 0 || gx > 8 || gz > 8 ? '#' : turned.grid[gz][gx]);
    const doorSide = (gx, gz) => (gz === 0 ? 'N' : gz === 8 ? 'S' : gx === 0 ? 'W' : 'E');
    for (let k = Math.max(0, toK(z0)); k <= Math.min(h - 1, toK(z0 + size)); k++) for (let i = Math.max(0, toI(x0)); i <= Math.min(w - 1, toI(x0 + size)); i++) {
      const x = ox + i * RES, z = oz + k * RES;
      const gx = Math.floor((x - x0) / s), gz = Math.floor((z - z0) / s);
      if (gx < 0 || gz < 0 || gx > 8 || gz > 8) continue;
      let ch = charAt(gx, gz);
      if (ch === 'D') ch = q.links.has(doorSide(gx, gz)) ? '.' : '#';
      if (ROCK.has(ch)) continue;
      const o = i + k * w;
      open[o] = 1; room[o] = ri;
      fl[o] = dy + (HEIGHT[ch] ?? 0); rf[o] = dy; cap[o] = T.h;
    }
    // what stands in it, by its cell
    for (let gz = 0; gz < 9; gz++) for (let gx = 0; gx < 9; gx++) {
      const ch = charAt(gx, gz);
      const x = x0 + (gx + 0.5) * s, z = z0 + (gz + 0.5) * s;
      const base = Y + dy + (HEIGHT[ch] ?? 0);
      const yaw = Math.atan2(cx - x, cz - z) + (rng() - 0.5) * 0.5;
      if (ch === 'p') F.props.push({ kind: 'pot', x: x + (rng() - 0.5) * 0.3, y: Y + dy, z: z + (rng() - 0.5) * 0.3, yaw: rng() * 6.28, room: ri, v: rng.int(0, 2) });
      else if (ch === 'x') F.props.push({ kind: 'crate', x, y: Y + dy, z, yaw: Math.round(rng() * 4) * Math.PI / 2 + (rng() - 0.5) * 0.3, room: ri });
      else if (ch === 'C') F.props.push({ kind: 'chest', x, y: Y + dy, z, yaw, room: ri });
      else if (ch === 'T') F.props.push({ kind: 'treasure', x, y: Y + dy, z, yaw, room: ri });
      else if (ch === 'b') F.props.push({ kind: 'bones', x, y: base, z, yaw: rng() * 6.28, room: ri, v: rng.int(0, 3) });
      else if (ch === 'S') F.arrive = { x, y: Y + dy, z, room: ri, yaw: Math.PI };
      else if (ch === 'X') F.exit = { x, y: Y + dy, z, room: ri, r: 0.72 };
      else if (ch === 'E') {
        if (q.role === 'arena') { F.warden = warden; plan.wardens.push({ id: warden, x, y: Y + dy, z }); }
        else F.den = { x, y: Y + dy, z, r: 3.2 * s, room: ri };
      } else if (ch === 'L') F.props.push({ kind: 'lamp', x, y: base, z, room: ri });
      else if (ch === 'g') F.props.push({ kind: 'glow', x, y: base, z, room: ri });
      else if (ch === 'o') F.props.push({ kind: 'ore', gx, gz, x, z, room: ri, s });
    }
    if (q.role === 'nook') F.nook = { x: cx, y: Y + dy, z: cz, room: ri };
  });
  // the arrival's chimney: a tall slot in the roof where the ladder comes down (lift floors: the lift)
  if (F.arrive && !lift) {
    const A = F.arrive;
    for (let k = toK(A.z - 0.7); k <= toK(A.z + 0.7); k++) for (let i = toI(A.x - 0.7); i <= toI(A.x + 0.7); i++) { const o = i + k * w; if (open[o]) cap[o] = 9; }
  }
  // arrive facing the longest open view (into the room, not at its wall)
  const faceFrom = (x, z, R) => {
    let best = Math.PI, bl = -1;
    const cx = R ? R.x - x : 0, cz = R ? R.z - z : 0, cl = Math.hypot(cx, cz) || 1;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2, dx = -Math.sin(ang), dz = -Math.cos(ang);
      let l = 0;
      while (l < 9) { const i = toI(x + dx * (l + 0.5)), k = toK(z + dz * (l + 0.5)); if (i < 0 || k < 0 || i >= w || k >= h || !open[i + k * w]) break; l += 0.25; }
      l += ((dx * cx + dz * cz) / cl) * 2; // ties: toward the room's middle
      if (l > bl) { bl = l; best = ang; }
    }
    return best;
  };
  if (F.arrive) F.arrive.yaw = faceFrom(F.arrive.x, F.arrive.z, F.rooms[F.arrive.room]);
  // the way down: a pit with a ladder (covered by a heap of rubble on some floors: dig for it)
  if (F.exit) {
    const X = F.exit;
    for (let k = toK(X.z - X.r); k <= toK(X.z + X.r); k++) for (let i = toI(X.x - X.r); i <= toI(X.x + X.r); i++) { const o = i + k * w; if (open[o]) fl[o] = rf[o] - 3.4; }
    F.cover = !warden && n > 1 && rng() < 0.4;
    if (F.cover) plan.features.push({ kind: 'fill', m: M.RUBBLE, x0: X.x - 0.95, x1: X.x + 0.95, y0: X.y - 0.9, y1: X.y + 0.42, z0: X.z - 0.95, z1: X.z + 0.95, round: true });
  }
  // ------------------------------------------------------------ corridors
  const done = new Set();
  for (const q of roomList) for (const s of q.links) {
    const [dx, dz] = DIRS[s], b = cell(q.c + dx, q.r + dz);
    if (!b) continue;
    const id = [key(q.c, q.r), key(b.c, b.r)].sort().join('|');
    if (done.has(id)) continue;
    done.add(id);
    const A = q.R, B = b.R;
    const ax = A.x + dx * A.size / 2, az = A.z + dz * A.size / 2, bx = B.x - dx * B.size / 2, bz = B.z - dz * B.size / 2;
    // run a little into both rooms so the doorways meet the floor, with a kink in the middle
    const sx = A.x + dx * (A.size / 2 - 1.2 * A.s), sz = A.z + dz * (A.size / 2 - 1.2 * A.s);
    const ex = B.x - dx * (B.size / 2 - 1.2 * B.s), ez = B.z - dz * (B.size / 2 - 1.2 * B.s);
    const kink = (rng() - 0.5) * 2.2;
    const mx = (ax + bx) / 2 + (dz ? kink : 0), mz = (az + bz) / 2 + (dx ? kink : 0);
    const pts = [[sx, sz], [ax, az], [mx, mz], [bx, bz], [ex, ez]];
    const len = pts.reduce((L, p, i) => (i ? L + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
    let run = 0;
    for (let j = 1; j < pts.length; j++) {
      const [x0, z0] = pts[j - 1], [x1, z1] = pts[j], L = Math.hypot(x1 - x0, z1 - z0), steps = Math.max(1, Math.ceil(L / 0.2));
      for (let t = 0; t <= steps; t++) {
        const u = t / steps, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u;
        const along = (run + L * u) / (len || 1);
        const y = A.dy + (B.dy - A.dy) * Math.min(1, Math.max(0, (along - 0.2) / 0.6));
        const rad = 1.05 + Math.sin(along * 9 + seed) * 0.15;
        for (let k = toK(z - rad); k <= toK(z + rad); k++) for (let i = toI(x - rad); i <= toI(x + rad); i++) {
          if (i < 1 || k < 1 || i >= w - 1 || k >= h - 1) continue;
          const px = ox + i * RES, pz = oz + k * RES;
          if ((px - x) ** 2 + (pz - z) ** 2 > rad * rad) continue;
          const o = i + k * w;
          if (open[o] && room[o] >= 0) continue; // (the rooms keep their own floor)
          if (!open[o] || cap[o] < 2.7) { open[o] = 1; fl[o] = y; rf[o] = y; cap[o] = 2.7; }
        }
      }
      run += L;
    }
    // a secret: a plug of rubble across the middle (dig through it); a seal: the warden's gate
    const plugM = q.secret.has(s) ? M.RUBBLE : q.seal.has(s) ? RM.LIFTCOB : 0;
    if (plugM) {
      const py = Y + (A.dy + B.dy) / 2, half = 0.55;
      const f = { kind: 'fill', m: plugM, x0: mx - (dx ? half : 1.6), x1: mx + (dx ? half : 1.6), z0: mz - (dz ? half : 1.6), z1: mz + (dz ? half : 1.6), y0: py - 0.6, y1: py + 3.2 };
      plan.features.push(f);
      const at = { x: mx, y: py, z: mz, dir: [dx, dz], box: [f.x0, f.y0, f.z0, f.x1, f.y1, f.z1] };
      if (plugM === M.RUBBLE) F.secretPlug = at; else F.seal = at;
    }
  }
  // ------------------------------------------------------------ signed distance to the rock (m)
  const sd = new Float32Array(w * h);
  const chamfer = (inside) => {
    const D = new Float32Array(w * h);
    for (let o = 0; o < w * h; o++) D[o] = (open[o] === 1) === inside ? 1e4 : 0;
    const a = 1, b = Math.SQRT2;
    for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      const o = i + k * w;
      if (!D[o]) continue;
      let v = D[o];
      if (i > 0) v = Math.min(v, D[o - 1] + a);
      if (k > 0) { v = Math.min(v, D[o - w] + a); if (i > 0) v = Math.min(v, D[o - w - 1] + b); if (i < w - 1) v = Math.min(v, D[o - w + 1] + b); }
      D[o] = v;
    }
    for (let k = h - 1; k >= 0; k--) for (let i = w - 1; i >= 0; i--) {
      const o = i + k * w;
      if (!D[o]) continue;
      let v = D[o];
      if (i < w - 1) v = Math.min(v, D[o + 1] + a);
      if (k < h - 1) { v = Math.min(v, D[o + w] + a); if (i < w - 1) v = Math.min(v, D[o + w + 1] + b); if (i > 0) v = Math.min(v, D[o + w - 1] + b); }
      D[o] = v;
    }
    return D;
  };
  const dIn = chamfer(true), dOut = chamfer(false);
  for (let o = 0; o < w * h; o++) sd[o] = open[o] ? Math.min(6, (dIn[o] - 0.5) * RES) : -Math.min(6, (dOut[o] - 0.5) * RES);
  // the rock under a room is its level (so a wall's foot and the floor meet where the rock says)
  for (let pass = 0; pass < 6; pass++) for (let k = 1; k < h - 1; k++) for (let i = 1; i < w - 1; i++) {
    const o = i + k * w;
    if (open[o]) continue;
    let sum = 0, c = 0, sr = 0, sc = 0;
    for (const q of [o - 1, o + 1, o - w, o + w]) if (open[q] || cap[q]) { sum += fl[q]; sr += rf[q]; sc += cap[q]; c++; }
    if (c) { fl[o] = sum / c; rf[o] = sr / c; cap[o] = Math.max(1, sc / c); }
  }
  F.ras = { ox, oz, w, h, sd, fl, rf, cap };
  // ------------------------------------------------------------ ore pockets: nuggets in the walls, a vein band through them
  const rockAt = (x, z) => { const i = toI(x), k = toK(z); return i < 0 || k < 0 || i >= w || k >= h || !open[i + k * w]; };
  const byRoom = new Map();
  for (const p of F.props) if (p.kind === 'ore') { if (!byRoom.has(p.room)) byRoom.set(p.room, []); byRoom.get(p.room).push(p); }
  let pockets = 0;
  const usedOres = new Set();
  for (const [ri, list] of byRoom) {
    const R = F.rooms[ri];
    let item = pickOre(rng, zone, pockets === 0 ? 0.85 : 0.35);
    for (let t = 0; t < 6 && usedOres.has(item); t++) item = pickOre(rng, zone, 0.5);
    usedOres.add(item);
    pockets++;
    const oreId = ORE_ID[item];
    const area = { id: plan.areas.length, item, oreId, x: R.x, y: R.y + 1, z: R.z, r: R.size * 0.7, zone, deposits: [], pocket: true };
    const segs = [];
    const faces = [];
    for (const p of list) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const fx = p.x + dx * p.s * 0.5, fz = p.z + dz * p.s * 0.5;
      if (rockAt(fx + dx * 0.3, fz + dz * 0.3)) continue; // that side is rock too
      faces.push({ x: fx, z: fz, nx: dx, nz: dz, s: p.s });
    }
    faces.sort(() => rng() - 0.5);
    const want = Math.min(faces.length, 4 + rng.int(0, 3));
    const band = R.y + 0.9 + rng() * 0.6;
    for (let j = 0; j < want; j++) {
      const fc = faces[j];
      // just inside the face, so the ore shows on the wall
      const lat = (rng() - 0.5) * 0.5 * fc.s;
      const x = fc.x - fc.nx * 0.12 + (fc.nz ? lat : 0), z = fc.z - fc.nz * 0.12 + (fc.nx ? lat : 0);
      const y = R.y + 0.35 + rng() * 1.4;
      area.deposits.push({ x, y, z, r: 0.17 + rng() * 0.1, q: Math.round(Math.min(100, 72 + rng() * 26)), seed: rng.int(1, 1e6) });
    }
    // a band of vein rock along every ore face (reads from across the room)
    for (const fc of faces) {
      const ux = fc.nz ? 1 : 0, uz = fc.nx ? 1 : 0, L = fc.s * 1.05;
      const ax = fc.x - ux * L / 2, az = fc.z - uz * L / 2, ay = band + (rng() - 0.5) * 0.2;
      segs.push({ ax, ay, az, ux, uy: 0, uz, len: L, s0: rng() * 10, seed: rng.int(1, 1e6), t: 0.07 + rng() * 0.05, w: 0.45, nx: 0, ny: 1, nz: 0, bx: -fc.nx, by: 0, bz: -fc.nz,
        x0: Math.min(ax, ax + ux * L) - 0.6, y0: ay - 0.3, z0: Math.min(az, az + uz * L) - 0.6, x1: Math.max(ax, ax + ux * L) + 0.6, y1: ay + 0.3, z1: Math.max(az, az + uz * L) + 0.6 });
    }
    if (!area.deposits.length) continue;
    plan.areas.push(area);
    if (segs.length) {
      const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (const g of segs) { bb[0] = Math.min(bb[0], g.x0); bb[1] = Math.min(bb[1], g.y0); bb[2] = Math.min(bb[2], g.z0); bb[3] = Math.max(bb[3], g.x1); bb[4] = Math.max(bb[4], g.y1); bb[5] = Math.max(bb[5], g.z1); }
      plan.veins.push({ m: VEIN_OF[item] || M.VEIN_QUARTZ, item, area: area.id, segs, bb, seed: rng.int(1, 1e6) });
    }
  }
  F.props = F.props.filter((p) => p.kind !== 'ore');
  // ------------------------------------------------------------ light and landmarks
  for (const p of F.props) {
    if (p.kind === 'lamp') {
      // on the nearest wall
      let best = null;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let t = 0.25; t < 2; t += 0.25) if (rockAt(p.x + dx * t, p.z + dz * t)) { if (!best || t < best.t) best = { t, dx, dz }; break; }
      const t = best ? best.t - 0.28 : 0;
      plan.lights.push({ x: p.x + (best?.dx || 0) * t, y: p.y + 1.85, z: p.z + (best?.dz || 0) * t, c: [1.1, 0.7, 0.36], r: 6.5, lantern: true });
    } else if (p.kind === 'glow') {
      const m = CRYSTAL_OF[zone] || M.CRYSTAL;
      const cl = makeCluster(p.x, p.y - 0.05, p.z, 0, 1, 0, m, rng, 0.9);
      if (cl) plan.clusters.push(cl);
      plan.lights.push({ x: p.x, y: p.y + 0.9, z: p.z, c: GLOW_OF[zone], r: 5 });
    }
  }
  F.props = F.props.filter((p) => p.kind !== 'lamp' && p.kind !== 'glow');
  if (F.exit) plan.lights.push({ x: F.exit.x, y: F.exit.y + 2.1, z: F.exit.z - 0.2, c: [1.3, 0.85, 0.42], r: 7.5 });
  if (F.nook) plan.lights.push({ x: F.nook.x, y: F.nook.y + 1.6, z: F.nook.z, c: [1.2, 0.95, 0.4], r: 4 });
  if (F.den) plan.lights.push({ x: F.den.x, y: F.den.y + 0.5, z: F.den.z, c: [1.3, 0.45, 0.2], r: 5 });
  for (const W of plan.wardens) plan.lights.push({ x: W.x, y: W.y + 3.5, z: W.z, c: [1.2, 0.5, 0.3], r: 9 });
  // the lift (checkpoint floors): its alcove is cut into the rock behind the arrival
  if (lift && F.arrive) {
    const A = F.arrive, id = floorLiftId(n);
    const L = { id, name: floorName(n), x: A.x, y: A.y, z: A.z - 0.6, zone, depth: Math.round(depth), floor: n };
    plan.lifts.push(L);
    const f = { kind: 'lift', id, x: L.x, y: L.y, z: L.z };
    f.bb = liftBB(f);
    plan.features.push(f);
    plan.lights.push({ x: L.x - 0.42, y: L.y + 1.78, z: L.z - 0.45, c: [1.05, 0.68, 0.34], r: 5.5, lantern: true, lift: id });
    plan.signs.push({ x: L.x, y: L.y + 1.5, z: L.z - 1.4, lift: id });
    A.z = L.z + 1.2;
  }
  // features: bounding boxes, the lift last (nothing cuts into it)
  for (const f of plan.features) if (!f.bb) f.bb = [f.x0 - 0.3, f.y0 - 0.3, f.z0 - 0.3, f.x1 + 0.3, f.y1 + 0.3, f.z1 + 0.3];
  plan.features.sort((a, b) => (a.kind === 'lift') - (b.kind === 'lift'));
  // a biome for the floor (zones 1–3; dino country now and then in 2–3)
  const hb = rng();
  F.biome = zone > 3 ? 0 : (zone >= 2 && n % PER_DINO === 3 && !warden) ? 4 : n === 1 ? 0 : hb < 0.3 ? 1 : hb < 0.5 ? 2 : hb < 0.7 ? 3 : 0;
  plan.floor = F;
  return plan;
}
const PER_DINO = 5; // (floors 8 and 13: the dino floors)

/**
 * Open space where > 0 (about 0.1 per metre in from the rock), like Generator.caveDensity: the
 * floor's raster, with domed roofs, lumpy walls and the rock's bedding showing as ledges.
 */
export function floorDensity(p, x, y, z) {
  const F = p.floor, R = F.ras;
  const fi = (x - R.ox) / RES, fk = (z - R.oz) / RES;
  if (fi < 1 || fk < 1 || fi >= R.w - 2 || fk >= R.h - 2) return -1;
  const ly = y - F.y;
  if (ly < -5 || ly > 10.5) return -1;
  const i0 = fi | 0, k0 = fk | 0, tx = fi - i0, tz = fk - k0, W = R.w, o = i0 + k0 * W;
  const A = R.sd;
  const d = (A[o] * (1 - tx) + A[o + 1] * tx) * (1 - tz) + (A[o + W] * (1 - tx) + A[o + W + 1] * tx) * tz;
  if (d < -1.4) return d * 0.1;
  const B = R.fl, C = R.rf, Dc = R.cap;
  const fl = (B[o] * (1 - tx) + B[o + 1] * tx) * (1 - tz) + (B[o + W] * (1 - tx) + B[o + W + 1] * tx) * tz;
  const rf = (C[o] * (1 - tx) + C[o + 1] * tx) * (1 - tz) + (C[o + W] * (1 - tx) + C[o + W + 1] * tx) * tz;
  const cap = (Dc[o] * (1 - tx) + Dc[o + 1] * tx) * (1 - tz) + (Dc[o + W] * (1 - tx) + Dc[o + W + 1] * tx) * tz;
  const [n0, n1] = p.noise;
  const lump = n0.n(x * 0.85 + 13.1, y * 1.1, z * 0.85 - 7.7);
  // walls: lumpy, with a ledge at every bedding plane
  const ph = ((y / 1.35 + n1.n(x * 0.03, 5.5, z * 0.03) * 0.6) % 1 + 1) % 1;
  const wall = d + lump * 0.32 + (Math.abs(ph - 0.5) * 2 - 0.5) * 0.16;
  // floor: nearly flat (it's walked on); roof: a dome, lower near the walls, lumpy
  const floor = ly - fl + lump * 0.05;
  const roof = rf + Math.min(cap, 1.85 + Math.max(0, d) * 0.95) + n1.n(x * 0.5 - 3.3, y * 0.4, z * 0.5 + 9.1) * 0.45 - ly;
  return Math.min(wall, floor, roof) * 0.1;
}
