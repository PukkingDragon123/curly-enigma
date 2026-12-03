// Cave vegetation for the first-person underground: grass, ferns, clover, glowing fungus,
// bioluminescent flowers, hanging roots and vines, dry tufts and thorn scrub, frost grass and
// lichen, ash weeds, dino-cavern giant ferns and horsetails, void tendrils — real voxel models
// (./veg/plants.js: fine voxels, 1/48–1/64 m, a few variants per kind built on first use), each
// packed into a handful of boxes (./veg/vox.js).
//
// Placement is deterministic per chunk from the world seed (./veg/flora.js: what grows by zone,
// biome and the material underfoot, in patches from a noise field; never on the player's own
// diggings, in the burrow, lift rooms, NPC homes or Old Star's dig, and thin on trodden trails).
// Chunks near the mole are planted within a small per-frame budget and dropped when far. Every
// box of every plant lives in ONE instanced mesh (one draw call; a box is a 7-vertex fan of the
// three faces that can face the eye): each chunk rents a range of it. The shader
// (./veg/material.js) sways them in the cave's breath, pushes them aside where the mole and
// Nugget walk, thins small plants out with distance and lights each face like the rock.
// Digging the ground under a plant (or filling the space it grows in) takes it away.
//
// API (DigScene): new Vegetation(ctx) · update(dt, { player, eye, time, busy }) → [] ·
// lights(eye) → ≤ 2 faint glows of luminous patches · onVoxel(vx, vy, vz, old, m) (chained into
// world.onChange by itself; calling it directly as well is harmless) · clearView(a, b, k) (a talk's
// close-up: the plants between the camera and the face shrink away) · dispose() · info() ·
// debug: { info(), near(x, y, z, r), models(), rebuild(), budget(ms), kinds(), bench(n) }.
// veg.harvest (set by DigScene: ./veg/harvest.js) hears each chunk built and dropped: plucked plants.
import * as THREE from 'three';
import { CS, zoneAt, biomeAt } from './Generator.js';
import { VOX } from './materials.js';
import { OPAQUE } from './Mesher.js';
import { h3, h3i } from './noise.js';
import { key3, CB } from './World.js';
import { prologueLayout, prologueInside } from './gen/prologue.js';
import { TRAIL_W } from './gen/trails.js';
import { KINDS, floraOf, FERT, ROCK, layPlant, modelsOf } from './veg/flora.js';
import { makeVegMaterial, PUSHERS, boxTemplate } from './veg/material.js';
import { protoStats, growProtos, setFineAsk } from './veg/plants.js';
import { askFine } from './veg/fineAsk.js';
import { RES12 } from '../gfx/voxRes.js';
import { rng } from './veg/paint.js';

const CM = CS / VOX; // chunk size in metres
const R_BUILD = 15; // plant chunks whose centre is this close to the eye (m)
const R_DROP = 19;
// far chunks are planted from the half-resolution copies of the models (./veg/plants.js); a chunk
// switches as the mole comes within LOD[0] m of its centre (fine) or goes past LOD[1] (coarse).
// By tier: there a fine voxel (1/48–1/64 m) is a pixel or less.
// (wave 17: phones take the half-resolution copies from a few metres out: their richer models cost
// boxes, and on a phone's small screen a fine voxel there is a pixel or less)
const LOD_BY_FX = { high: [10, 12], low: [4.5, 6], off: [3.5, 5] };
// wave 12: chunks within this many m of the eye plant the twice-as-fine copies (./veg/fine.js)
// (wave 17: past ~4.5 m a fine voxel is under a pixel at 720 lines, so the richer models spend their
// boxes where they show; phones, at their lower resolution, a couple of metres)
const FINE_BY_FX = { high: 4.5, low: 2.5, off: 0 };
const STEP = 3; // floor / ceiling placement grid (voxels)
const WSTEP = 4; // wall placement grid (voxels)
const M1 = CS - 1;
const vkey = (vx, vy, vz) => ((vx + 4096) * 8192 + (vy + 4096)) * 8192 + (vz + 4096);
const EMPTY = [];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function pickW(list, h) {
  let tot = 0;
  for (const e of list) tot += e[1];
  let r = h * tot;
  for (const e of list) { r -= e[1]; if (r <= 0) return e[0]; }
  return list[list.length - 1][0];
}

// ---------------------------------------------------------------- staging (one chunk's boxes)
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));
class Stage {
  constructor() { this.n = 0; this.cap = 0; this.grow(2048); }
  grow(c) {
    const o = this.cap ? this : null;
    const cp = (T, k, old) => { const a = new T(c * k); if (old) a.set(old.subarray(0, this.n * k)); return a; };
    this.root = cp(Float32Array, 3, o?.root); this.off = cp(Int8Array, 4, o?.off); this.shape = cp(Uint8Array, 4, o?.shape);
    this.col = cp(Uint8ClampedArray, 4, o?.col); this.sway = cp(Uint8Array, 4, o?.sway); this.misc = cp(Uint8Array, 4, o?.misc);
    this.cap = c;
  }
  reset() { this.n = 0; }
  /** The constants of the plant whose boxes come next. */
  begin(x, y, z, yaw, rank, flutter, gust, sway, push, div, hang, tr, tg, tb, glow) {
    const a = yaw / (Math.PI * 2);
    this.px = x; this.py = y; this.pz = z;
    this.pyaw = b8(a - Math.floor(a)); this.prank = b8(rank); this.pfl = b8(flutter); this.pgu = b8(gust);
    this.psw = b8(sway / 0.25); this.ppush = b8(push); this.pdiv = Math.max(1, Math.min(255, Math.round(div))); this.phang = hang ? 1 : 0;
    this.tr = tr; this.tg = tg; this.tb = tb; this.pglow = glow;
  }
  /** One box: offset and size (voxels, the plant's frame), sRGB colour, glow level 0..3, bend at its bottom and top (0..255). */
  box(ox, oy, oz, sx, sy, sz, r, g, b, gl, b0, b1) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const i = this.n++, i3 = i * 3, i4 = i * 4;
    this.root[i3] = this.px; this.root[i3 + 1] = this.py; this.root[i3 + 2] = this.pz;
    const O = this.off, S = this.shape, C = this.col, W = this.sway, M = this.misc;
    O[i4] = ox; O[i4 + 1] = oy; O[i4 + 2] = oz; O[i4 + 3] = this.phang;
    S[i4] = sx; S[i4 + 1] = sy; S[i4 + 2] = sz; S[i4 + 3] = this.pdiv;
    C[i4] = r * this.tr; C[i4 + 1] = g * this.tg; C[i4 + 2] = b * this.tb; // (clamped)
    C[i4 + 3] = gl ? gl * this.pglow * 42.5 : 0; // level / 3 × glow, × 2 in the shader
    W[i4] = b0; W[i4 + 1] = b1; W[i4 + 2] = this.psw; W[i4 + 3] = this.ppush;
    M[i4] = this.pyaw; M[i4 + 1] = this.prank; M[i4 + 2] = this.pfl; M[i4 + 3] = this.pgu;
  }
  /** A compact copy of the staged boxes (the chunk keeps it to move or edit its range). */
  take() {
    const n = this.n;
    return { n, root: this.root.slice(0, n * 3), off: this.off.slice(0, n * 4), shape: this.shape.slice(0, n * 4), col: this.col.slice(0, n * 4), sway: this.sway.slice(0, n * 4), misc: this.misc.slice(0, n * 4) };
  }
}

// ---------------------------------------------------------------- the instanced buffer
const ATTRS = [['iRoot', 3, Float32Array, false, 'root'], ['iOff', 4, Int8Array, false, 'off'], ['iShape', 4, Uint8Array, false, 'shape'], ['iCol', 4, Uint8ClampedArray, true, 'col'], ['iSway', 4, Uint8Array, true, 'sway'], ['iMisc', 4, Uint8Array, true, 'misc']];
/** One instanced box mesh; chunks rent contiguous instance ranges (first fit, coalescing). */
class Pool {
  constructor(mat, parent) {
    this.mat = mat; this.parent = parent;
    this.cap = 0; this.high = 0; this.free = []; this.live = new Set(); this.liveN = 0;
    this.mesh = null; this.geo = null;
    this.resize(1 << 15);
  }
  resize(cap) {
    const old = this.geo;
    const g = boxTemplate(new THREE.InstancedBufferGeometry());
    for (const [name, k, T, norm] of ATTRS) {
      const a = new T(cap * k);
      const o = old?.attributes[name];
      if (o) a.set(o.array);
      const at = new THREE.InstancedBufferAttribute(a, k, norm);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, at);
    }
    g.instanceCount = this.high;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    if (!this.mesh) {
      this.mesh = new THREE.Mesh(g, this.mat);
      this.mesh.frustumCulled = false;
      this.mesh.matrixAutoUpdate = false;
      this.mesh.name = 'cave-vegetation';
      this.parent.add(this.mesh);
    } else this.mesh.geometry = g;
    old?.dispose();
    this.give(this.cap, cap - this.cap);
    this.cap = cap;
    this.geo = g;
  }
  give(s, n) {
    if (n <= 0) return;
    const L = this.free;
    let i = 0;
    while (i < L.length && L[i][0] < s) i++;
    L.splice(i, 0, [s, n]);
    if (i + 1 < L.length && s + n === L[i + 1][0]) { L[i][1] += L[i + 1][1]; L.splice(i + 1, 1); }
    if (i > 0 && L[i - 1][0] + L[i - 1][1] === s) { L[i - 1][1] += L[i][1]; L.splice(i, 1); }
  }
  take(n) {
    const L = this.free;
    for (let i = 0; i < L.length; i++) {
      const r = L[i];
      if (r[1] < n) continue;
      const s = r[0];
      r[0] += n; r[1] -= n;
      if (!r[1]) L.splice(i, 1);
      return s;
    }
    return -1;
  }
  alloc(n) {
    for (;;) {
      const s = this.take(n);
      if (s >= 0) {
        const slot = { s, n };
        this.live.add(slot);
        this.liveN += n;
        if (s + n > this.high) { this.high = s + n; this.geo.instanceCount = this.high; }
        return slot;
      }
      this.resize(Math.max(this.cap * 2, this.cap + n * 2));
    }
  }
  mark(name, s, n) {
    const at = this.geo.attributes[name];
    at.addUpdateRange(s * at.itemSize, n * at.itemSize);
    at.needsUpdate = true;
  }
  write(slot, d) {
    const A = this.geo.attributes;
    for (const [name, k, , , key] of ATTRS) { A[name].array.set(d[key], slot.s * k); this.mark(name, slot.s, d.n); }
  }
  /** Hide boxes (no voxel size: the shader drops them). */
  hide(s, n) {
    this.geo.attributes.iShape.array.fill(0, s * 4, (s + n) * 4);
    this.mark('iShape', s, n);
  }
  release(slot) {
    if (!this.live.delete(slot)) return;
    this.liveN -= slot.n;
    this.hide(slot.s, slot.n);
    this.give(slot.s, slot.n);
    if (slot.s + slot.n >= this.high) {
      this.high = 0;
      for (const l of this.live) this.high = Math.max(this.high, l.s + l.n);
      this.geo.instanceCount = this.high;
    }
  }
  /** The highest live slot when the drawn range is mostly holes and a hole below could take it. */
  topIfSparse() {
    if (this.high < 4096 || this.high < this.liveN * 1.3) return null;
    let top = null;
    for (const l of this.live) if (!top || l.s > top.s) top = l;
    for (const f of this.free) if (f[0] < top.s && f[1] >= top.n) return top;
    return null;
  }
  dispose() { this.parent.remove(this.mesh); this.geo.dispose(); }
}

// ---------------------------------------------------------------- vegetation
export class Vegetation {
  constructor(ctx) {
    this.ctx = ctx;
    this.w = ctx.world;
    this.plan = ctx.plan || ctx.world.plan;
    this.fx = ctx.fx;
    this.audio = ctx.audio;
    this.owner = ctx.owner;
    this.seed = (this.plan.seed | 0) || 1;
    this.mat = makeVegMaterial(ctx.U);
    this.U = this.mat.uniforms;
    this.pool = new Pool(this.mat, ctx.scene3 || ctx.scene);
    this.stage = new Stage();
    this.built = new Map(); // chunk key → rec { key, ch, x, y, z, slot, d (boxes), plants, at (voxel key → plants), light }
    this.queue = [];
    this.qi = 0;
    this.scanT = 0;
    this.scanJob = null;
    this.time = 0;
    this.age = 0;
    this.budget = 1.3; // ms of planting per frame in play
    this.lodR = LOD_BY_FX.high;
    this.fineR = FINE_BY_FX.high; // wave 12: chunks this close plant the twice-as-fine copies
    this.eyeAt = null; // where the eye was this frame (a new chunk is planted fine or coarse by it)
    this.trail = [];
    this.trailT = 0;
    this.rustleT = 0;
    this.burstT = 0;
    this.stats = { chunks: 0, plants: 0, boxes: 0, ms: 0, worst: 0, buildMs: 0, maxBuild: 0, built: 0 };
    this.outLights = [0, 1].map(() => ({ x: 0, y: 0, z: 0, c: [0, 0, 0], r: 1 }));
    this.noise = this.plan.noise;
    this.blockers = this.makeBlockers();
    this.trails = (this.plan.features || []).filter((f) => f.kind === 'trail' && !f.ladder && f.bb);
    const pf = (this.plan.features || []).find((f) => f.kind === 'prologue');
    this.pro = pf ? { bb: pf.bb, L: prologueLayout(pf) } : null;
    if (RES12) setFineAsk(askFine); // wave 12: near plants twice as fine (./veg/fineAsk.js)
    this.debug = {
      info: () => this.info(),
      near: (x, y, z, r = 3) => this.near(x, y, z, r),
      models: () => ({ ...protoStats, ms: +protoStats.ms.toFixed(1) }),
      rebuild: () => { for (const rec of [...this.built.values()]) this.drop(rec); this.scanT = 0; this.scanJob = null; },
      budget: (ms) => { this.budget = ms; },
      kinds: () => { const o = {}; for (const rec of this.built.values()) for (const p of rec.plants) if (!p.gone) o[p.kind] = (o[p.kind] || 0) + 1; return o; },
      /** Re-plant every built chunk n times: { avg, max } ms per chunk (the planting cost). */
      bench: (n = 3) => {
        const recs = [...this.built.values()];
        let tot = 0, max = 0, k = 0;
        for (let i = 0; i < n; i++) for (const rec of recs) { this.drop(rec); const t = performance.now(); this.build(rec.ch); const d = performance.now() - t; tot += d; k++; if (d > max) max = d; }
        return { chunks: recs.length, avg: +(tot / Math.max(1, k)).toFixed(3), max: +max.toFixed(2) };
      },
    };
    // while the scene loads: plant what is round the spawn point so the first frame is green
    const pl = ctx.player;
    if (pl?.pos) {
      const t0 = performance.now();
      const e = { x: pl.pos.x, y: pl.pos.y + 0.7, z: pl.pos.z };
      const it = this.scanSteps(e);
      while (!it.next().done && performance.now() - t0 < 30);
      while (this.qi < this.queue.length && performance.now() - t0 < 70) this.buildNext();
    }
  }

  // ------------------------------------------------------------ places nothing grows
  makeBlockers() {
    const P = this.plan, out = [];
    const W = this.owner?.W ?? P.W ?? 10, D = this.owner?.D ?? P.D ?? 8;
    out.push([-0.8, -0.8, -0.8, W + 0.8, 3.8, D + 0.8]);
    for (const m of P.mouths || []) { const b = m.bb || [m.x0, m.y0, m.z0, m.x1, m.y1, m.z1]; out.push([b[0] - 0.3, b[1] - 0.3, b[2] - 0.3, b[3] + 0.3, b[4] + 0.3, b[5] + 0.3]); }
    if (P.shaft && P.town) out.push([P.shaft.x - 2, -260, P.shaft.z - 2, P.shaft.x + 2, P.town.y + 4, P.shaft.z + 2]);
    for (const s of P.stations || []) out.push([s.x - 2.1, s.y - 0.6, s.z - 1.9, s.x + 2.1, s.y + 2.8, s.z + 1.9]);
    if (P.town) { const T = P.town; out.push([T.x + 1.6 - 3.8, T.y - 1.2, T.z - 1.2 - 3.8, T.x + 1.6 + 3.8, T.y + 4.2, T.z - 1.2 + 3.8]); }
    for (const L of P.lifts || []) if (L.id[0] === 'L') out.push([L.x - 1.9, L.y - 0.6, L.z - 1.9, L.x + 1.9, L.y + 7, L.z + 3.4]);
    for (const f of P.features || []) if (f.kind === 'burrow' && f.bb) out.push(f.bb);
    return out;
  }
  blockersIn(x0, y0, z0, x1, y1, z1) {
    const out = [];
    for (const b of this.blockers) if (b[3] > x0 && b[0] < x1 && b[4] > y0 && b[1] < y1 && b[5] > z0 && b[2] < z1) out.push(b);
    return out;
  }

  // ------------------------------------------------------------ planting one chunk
  /** The flora at a spot (cached per 1 m cell of the chunk being planted). */
  floraAt(c, lx, ly, lz) {
    const i = (lx >> 4) + 2 * ((ly >> 4) + 2 * (lz >> 4));
    let F = c.fl[i];
    if (!F) {
      const x = (c.X0 + (lx & ~15) + 8) / VOX, y = (c.Y0 + (ly & ~15) + 8) / VOX, z = (c.Z0 + (lz & ~15) + 8) / VOX;
      let bio = 0;
      try { bio = biomeAt(this.plan, x, y, z) || 0; } catch (e) { bio = 0; }
      F = c.fl[i] = floraOf(zoneAt(-y), bio, -y);
    }
    return F;
  }
  /** Patches: meadows and bare ground from two noise octaves (0..1). */
  patch(x, y, z, k = 0) {
    const N = this.noise;
    const a = N[1].n(x * 0.55 + 71.3, y * 0.55 - 4.1, z * 0.55 - 13.7);
    const b = N[2].n(x / 7 + 3.3, y / 7, z / 7 - 8.8);
    const v = a * 0.6 + b * 0.55 + k;
    return Math.max(0, Math.min(1, (v + 0.35) / 0.7));
  }
  /**
   * (wave 18) How lush a spot is: 1 in the few lush pockets (a slow noise field, roughly one place in
   * eight), down to the flora's `thin` share elsewhere, and half that again under a low roof (the
   * tunnels and crawls stay bare rock). F: the flora there; low: the roof is close overhead.
   */
  lushAt(F, x, y, z, low = false) {
    const N = this.noise;
    const n = N[2].n(x / 19 + 41.7, y / 13 - 6.2, z / 19 + 17.3) * 0.75 + N[1].n(x / 7.5 - 3.1, y / 7.5 + 9.4, z / 7.5) * 0.3;
    const pocket = Math.max(0, Math.min(1, (n - 0.18) / 0.18));
    const k = (F.thin ?? 1) + (1 - (F.thin ?? 1)) * pocket * pocket * (3 - 2 * pocket);
    return low && pocket < 0.5 ? k * 0.55 : k;
  }
  /** A low roof over a floor spot (a tunnel or crawl): no air 1.9 m up. */
  lowRoof(c, lx, ly, lz) { return c.at(lx, ly + 30, lz) !== 0 || c.at(lx, ly + 22, lz) !== 0; }
  /** Inside a trail's trodden corridor (0 = middle of the path, 1 = clear of it). */
  trodden(c, x, y, z) {
    let best = 1;
    for (const f of c.trails) {
      const dx = f.b.x - f.a.x, dz = f.b.z - f.a.z, len = Math.hypot(dx, dz) || 1e-6;
      const px = x - f.a.x, pz = z - f.a.z, s = (px * dx + pz * dz) / len;
      if (s < -0.5 || s > len + 0.5) continue;
      const t = Math.max(0, Math.min(1, s / len)), fy = f.a.y + (f.b.y - f.a.y) * t;
      if (y < fy - 0.3 || y > fy + (f.h || 1.6) + 0.3) continue;
      const lat = Math.abs((px * -dz + pz * dx) / len), hw = (f.w || TRAIL_W) / 2;
      best = Math.min(best, Math.max(0, Math.min(1, (lat - hw * 0.45) / (hw * 0.55))));
    }
    return best;
  }
  blockedAt(c, x, y, z) {
    for (const b of c.blk) if (x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5]) return true;
    if (c.pro && prologueInside(this.pro.L, x, y, z, 0.4)) return true;
    return false;
  }

  /** Plant a chunk: fills the staging buffer and rec.plants. */
  place(rec) {
    const ch = rec.ch, w = this.w, S = this.seed;
    if (!ch.vox) return;
    const vox = ch.vox;
    const X0 = ch.cx * CS, Y0 = ch.cy * CS, Z0 = ch.cz * CS;
    // nothing but rock: nothing to grow on
    let open = false;
    for (let i = 0; i < vox.length && !open; i += 7) if (vox[i] === 0) open = true;
    if (!open) return;
    const ed = w.edits.get(ch.key);
    const inside = (lx, ly, lz) => lx >= 0 && ly >= 0 && lz >= 0 && lx < CS && ly < CS && lz < CS;
    const at = (lx, ly, lz) => (inside(lx, ly, lz) ? vox[lx + CS * (ly + CS * lz)] : w.voxelAt(X0 + lx, Y0 + ly, Z0 + lz));
    // the player's own diggings stay bare
    const fresh = (lx, ly, lz) => {
      if (inside(lx, ly, lz)) return !ed || !ed.has(lx + CS * (ly + CS * lz));
      const vx = X0 + lx, vy = Y0 + ly, vz = Z0 + lz;
      const e2 = w.edits.get(key3(vx >> CB, vy >> CB, vz >> CB));
      return !e2 || !e2.has((vx & M1) + CS * ((vy & M1) + CS * (vz & M1)));
    };
    const x0 = X0 / VOX, y0 = Y0 / VOX, z0 = Z0 / VOX;
    const c = {
      X0, Y0, Z0, fl: new Array(8), at, fresh,
      blk: this.blockersIn(x0 - 1.5, y0 - 1.5, z0 - 1.5, x0 + CM + 1.5, y0 + CM + 1.5, z0 + CM + 1.5),
      pro: !!(this.pro && this.pro.bb[3] > x0 && this.pro.bb[0] < x0 + CM && this.pro.bb[4] > y0 && this.pro.bb[1] < y0 + CM && this.pro.bb[5] > z0 && this.pro.bb[2] < z0 + CM),
      trails: this.trails.filter((f) => f.bb[3] > x0 - 0.5 && f.bb[0] < x0 + CM + 0.5 && f.bb[4] > y0 - 0.5 && f.bb[1] < y0 + CM + 0.5 && f.bb[5] > z0 - 0.5 && f.bb[2] < z0 + CM + 0.5),
      big: [],
    };
    const solid = (lx, ly, lz) => OPAQUE[at(lx, ly, lz)] === 1;
    // floors and ceilings: columns on a 3-voxel world grid, each nudged within its cell
    const sx = ((STEP - (X0 % STEP)) % STEP), sz = ((STEP - (Z0 % STEP)) % STEP);
    for (let lz = sz; lz < CS; lz += STEP) for (let lx = sx; lx < CS; lx += STEP) {
      const gx = X0 + lx, gz = Z0 + lz;
      const jx = Math.min(M1, lx + Math.floor(h3(gx, 7, gz, S + 3) * STEP)), jz = Math.min(M1, lz + Math.floor(h3(gx, 9, gz, S + 5) * STEP));
      let below = at(jx, -1, jz);
      for (let ly = 0; ly < CS; ly++) {
        const m = vox[jx + CS * (ly + CS * jz)];
        if (m === 0) {
          if (FERT[below] > 0) this.tryFloor(rec, c, jx, ly, jz, below);
          const above = ly < M1 ? vox[jx + CS * (ly + 1 + CS * jz)] : at(jx, CS, jz);
          if (FERT[above] > 0) this.tryCeil(rec, c, jx, ly, jz, above);
        }
        below = m;
      }
    }
    // walls: air voxels on a coarser grid, next to fertile rock
    const wx = ((WSTEP - (X0 % WSTEP)) % WSTEP), wz = ((WSTEP - (Z0 % WSTEP)) % WSTEP), wy = ((WSTEP - (Y0 % WSTEP)) % WSTEP);
    for (let lz = wz; lz < CS; lz += WSTEP) for (let ly = wy + 1; ly < CS - 1; ly += WSTEP) for (let lx = wx; lx < CS; lx += WSTEP) {
      if (vox[lx + CS * (ly + CS * lz)] !== 0) continue;
      const F = this.floraAt(c, lx, ly, lz);
      if (!F.w || !F.wall.length) continue;
      const gx = X0 + lx, gy = Y0 + ly, gz = Z0 + lz;
      const h = h3(gx, gy, gz, S + 41);
      if (h > F.w) continue;
      // standing on a floor or under a roof is not a wall
      if (solid(lx, ly - 1, lz) || solid(lx, ly + 1, lz)) continue;
      const d0 = Math.floor(h3(gx, gy, gz, S + 43) * 4);
      for (let k = 0; k < 4; k++) {
        const [dx, dz] = DIRS[(d0 + k) & 3];
        const m = at(lx + dx, ly, lz + dz);
        if (!FERT[m]) continue;
        if (solid(lx - dx, ly, lz - dz)) break; // needs room in front
        this.tryWall(rec, c, F, lx, ly, lz, dx, dz, m, h / F.w);
        break;
      }
    }
  }

  /** A plant record + its boxes (P: the layPlant spec); k1, k2: the voxels it needs as they are. */
  plant(rec, P, k1, k2, gust) {
    const st = this.stage, q0 = st.n;
    P.gust = gust;
    const res = layPlant(st, P, this._out || (this._out = { rad: 0, h: 0, col: null }));
    const K = P.K;
    const p = { q0, nq: st.n - q0, x: P.x, y: P.y, z: P.z, kind: P.kind, col: res.col, gone: false, rad: res.rad, h: res.h, hang: !!K.hang };
    rec.plants.push(p);
    if (res.pend) rec.pend = (rec.pend || 0) + 1; // (wave 12: a fine copy still on its way)
    if (res.fineable) rec.fineable = (rec.fineable || 0) + 1; // (one that has a fine copy)
    for (const k of [k1, k2]) { const a = rec.at.get(k); if (a) a.push(p); else rec.at.set(k, [p]); }
    if (K.light) {
      const L = rec.glow || (rec.glow = { x: 0, y: 0, z: 0, c: [0, 0, 0], n: 0 });
      L.x += P.x; L.y += P.y + (K.hang ? -res.h * 0.5 : res.h * 0.5); L.z += P.z;
      L.c[0] += K.light[0]; L.c[1] += K.light[1]; L.c[2] += K.light[2]; L.n++;
    }
    return p;
  }

  tryFloor(rec, c, lx, ly, lz, sup) {
    const S = this.seed, F = this.floraAt(c, lx, ly, lz);
    if (!F.floor.length) return;
    const vx = c.X0 + lx, vy = c.Y0 + ly, vz = c.Z0 + lz;
    const h = h3(vx, vy, vz, S + 11);
    const fert = F.rock && ROCK[sup] ? Math.max(FERT[sup], F.rock) : FERT[sup]; // moss creeps over the rock in lush places
    if (h >= F.f * fert) return; // the best this spot could do
    const x = (vx + 0.5) / VOX, y = vy / VOX, z = (vz + 0.5) / VOX;
    let dens = fert * this.patch(x, y, z, F.bio === 1 || F.bio === 3 ? 0.25 : 0) * this.trodden(c, x, y, z);
    if (h >= F.f * dens) return;
    // (wave 22: "rooms read clearly": the floors grow a good deal thinner, the lush pockets too)
    dens *= this.lushAt(F, x, y, z, this.lowRoof(c, lx, ly, lz)) * 0.55;
    if (h >= F.f * dens) return;
    if (!c.fresh(lx, ly, lz) || !c.fresh(lx, ly - 1, lz)) return;
    // kinds come in little clumps: most picks share a hash over a 0.75 m cell
    const hc = h3(Math.floor(x / 0.75), Math.floor(y / 0.75), Math.floor(z / 0.75), S + 21);
    const kind = pickW(F.floor, h3(vx, vy, vz, S + 13) < 0.6 ? hc : h3(vx, vy, vz, S + 17));
    const K = KINDS[kind];
    if (!K) return;
    if (this.lite() && h3(vx, vy, vz, S + 19) < (K.amb ? 0.5 : 0.22)) return; // (wave 17) phones: half the ambient extras, a fifth less of the rest
    if (this.blockedAt(c, x, y, z)) return;
    // room to stand in
    const at = c.at;
    const hv = Math.ceil(((K.h ?? 0.3) + (K.big ? 0.6 : 0)) * VOX);
    if (at(lx, ly + 1, lz) !== 0 || at(lx, ly + Math.min(hv, 2 * VOX), lz) !== 0 || at(lx, ly + (hv >> 1), lz) !== 0) return;
    if (K.lay === 'flat') {
      // only where the ground is level for a hand's breadth round about
      for (let k = 0; k < 4; k++) { const dx = DIRS[k][0] * 2, dz = DIRS[k][1] * 2; if (at(lx + dx, ly, lz + dz) !== 0 || at(lx + dx, ly - 1, lz + dz) === 0) return; }
    }
    if (K.lay === 'rosette') {
      const rr = Math.round((K.r ?? 0.4) * VOX * 0.5), up = Math.round(K.len[0] * VOX * 0.45);
      for (let k = 0; k < 4; k++) if (at(lx + DIRS[k][0] * rr, ly + up, lz + DIRS[k][1] * rr) !== 0) return;
      if (K.big) {
        if (h3(vx >> 4, vy >> 4, vz >> 4, S + 31) > 0.5) return;
        for (const o of c.big) if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < 1.6 * 1.6 && Math.abs(o[2] - y) < 1) return;
        c.big.push([x, z, y]);
      }
    }
    if (!modelsOf(K)) return;
    const r = rng(h3i(vx, vy, vz, S + 23));
    const jx = (r() - 0.5) * 0.9 / VOX, jz = (r() - 0.5) * 0.9 / VOX;
    this.plant(rec, { K, kind, r, x: x + jx, y: y - 0.008, z: z + jz, yaw: r() * Math.PI * 2 },
      vkey(vx, vy - 1, vz), vkey(vx, vy, vz), this.gustOf(x, z));
  }

  tryCeil(rec, c, lx, ly, lz, sup) {
    const S = this.seed, F = this.floraAt(c, lx, ly, lz);
    if (!F.c || !F.ceil.length) return;
    const vx = c.X0 + lx, vy = c.Y0 + ly, vz = c.Z0 + lz;
    const h = h3(vx, vy, vz, S + 51);
    const fert = Math.max(0.35, FERT[sup]);
    if (h >= F.c * fert) return;
    const x = (vx + 0.5) / VOX, y = (vy + 1) / VOX, z = (vz + 0.5) / VOX;
    const dens = fert * this.patch(x, y, z, 0.15) * (c.trails.length ? 0.4 + 0.6 * this.trodden(c, x, y - 1, z) : 1) * this.lushAt(F, x, y, z);
    if (h >= F.c * dens) return;
    if (!c.fresh(lx, ly, lz) || !c.fresh(lx, ly + 1, lz)) return;
    const kind = pickW(F.ceil, h3(vx, vy, vz, S + 53));
    const K = KINDS[kind];
    if (!K) return;
    if (K.amb && this.lite() && h3(vx, vy, vz, S + 59) < 0.5) return; // (wave 17) phones: half the ambient extras
    if (this.blockedAt(c, x, y - 0.3, z)) return;
    // how far it may hang: leave headroom over the floor
    let free = 0;
    while (free < 2.4 * VOX && c.at(lx, ly - free, lz) === 0) free++;
    // in low passages they stop about eye height (the mole walks through, they part), in halls lower
    const fm = free / VOX, room = fm - Math.max(0.42, Math.min(0.8, fm * 0.45));
    if (room < K.len[0] * 0.75) return;
    if (!modelsOf(K)) return;
    const r = rng(h3i(vx, vy, vz, S + 57));
    this.plant(rec, { K, kind, r, x: x + (r() - 0.5) * 0.9 / VOX, y: y + 0.01, z: z + (r() - 0.5) * 0.9 / VOX, yaw: r() * Math.PI * 2, room },
      vkey(vx, vy + 1, vz), vkey(vx, vy, vz), this.gustOf(x, z));
  }

  tryWall(rec, c, F, lx, ly, lz, dx, dz, m, hk) {
    const S = this.seed;
    const vx = c.X0 + lx, vy = c.Y0 + ly, vz = c.Z0 + lz;
    // the face of the rock (metres) and its outward normal
    const x = (vx + 0.5 + dx * 0.5) / VOX, y = (vy + 0.5) / VOX, z = (vz + 0.5 + dz * 0.5) / VOX;
    if (hk > FERT[m] * this.patch(x, y, z, F.bio === 1 ? 0.3 : 0) * this.lushAt(F, x, y, z)) return;
    if (!c.fresh(lx, ly, lz) || !c.fresh(lx + dx, ly, lz + dz)) return;
    const kind = pickW(F.wall, h3(vx, vy, vz, S + 61));
    const K = KINDS[kind];
    if (!K) return;
    if (this.blockedAt(c, x - dx * 0.2, y, z - dz * 0.2)) return;
    if (K.lay === 'decal') {
      // a flat patch wants a flat bit of wall
      const tx = -dz, tz = dx;
      for (const [t, u] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        if (OPAQUE[c.at(lx + dx + tx * t, ly + u, lz + dz + tz * t)] !== 1 || c.at(lx + tx * t, ly + u, lz + tz * t) !== 0) return;
      }
    } else {
      // growing out and up needs a little open space
      if (c.at(lx - dx, ly + 2, lz - dz) !== 0 || c.at(lx, ly + 3, lz) !== 0) return;
    }
    if (!modelsOf(K)) return;
    const r = rng(h3i(vx, vy, vz, S + 67));
    this.plant(rec, { K, kind, r, x, y: y + (r() - 0.5) * 0.04, z, yaw: 0, nx: -dx, nz: -dz },
      vkey(vx + dx, vy, vz + dz), vkey(vx, vy, vz), this.gustOf(x, z));
  }

  /** (wave 17) The simpler shader settings (phones): plant half the purely ambient extras. */
  lite() { return (this.fxLevel || this.owner?.game?.engine?.fx || 'high') !== 'high'; }

  /** Gusts roll through the caves: the phase a plant at (x, z) feels them in (0..1). */
  gustOf(x, z) { const v = (x * 0.8 + z * 0.6) * 0.21; return v - Math.floor(v); }

  // ------------------------------------------------------------ chunks → buffer
  build(ch, lod) {
    const t0 = performance.now();
    const rec = { key: ch.key, ch, x: (ch.cx + 0.5) * CM, y: (ch.cy + 0.5) * CM, z: (ch.cz + 0.5) * CM, slot: null, d: null, plants: [], at: new Map(), glow: null, pend: 0, gen: protoStats.fineGen || 0 };
    const E = this.eyeAt;
    rec.lod = lod ?? (!!E && Math.hypot(rec.x - E.x, rec.y - E.y, rec.z - E.z) > this.lodR[1]);
    this.built.set(ch.key, rec);
    this.stage.reset();
    this.stage.lod = rec.lod;
    // (wave 12: the fine copies only in arm's reach; rec.fine: planted with them)
    rec.fine = this.stage.fine = !rec.lod && !!E && Math.hypot(rec.x - E.x, rec.y - E.y, rec.z - E.z) < this.fineR;
    try { this.place(rec); } catch (e) {
      if (!this.warned) { this.warned = true; console.warn('vegetation: planting failed', e); }
      rec.plants.length = 0; rec.at.clear(); this.stage.reset();
    }
    if (this.stage.n) {
      rec.d = this.stage.take();
      rec.slot = this.pool.alloc(rec.d.n);
      this.pool.write(rec.slot, rec.d);
      if (this.harvest) try { this.harvest.onBuilt(this, rec); } catch (e) { console.warn('harvest', e); } // [harvest hook] (veg/harvest.js)
    }
    if (rec.glow) { const L = rec.glow, n = L.n; L.x /= n; L.y /= n; L.z /= n; L.c = L.c.map((v) => v / n); }
    const ms = performance.now() - t0;
    this.stats.buildMs += ms;
    this.stats.built++;
    if (ms > this.stats.maxBuild) this.stats.maxBuild = ms;
    return rec;
  }
  drop(rec) {
    this.harvest?.onDrop(rec); // [harvest hook]
    if (rec.slot) this.pool.release(rec.slot);
    rec.slot = null;
    this.built.delete(rec.key);
  }
  /** Plant a chunk again at the other resolution, in place (the new boxes are in before the old go). */
  relod(rec) {
    if (this.built.get(rec.key) !== rec || this.w.chunks.get(rec.key) !== rec.ch || !rec.ch.vox) return;
    const old = rec.slot;
    rec.slot = null;
    this.build(rec.ch, rec.replant ? rec.lod : !rec.lod);
    if (old) this.pool.release(old);
  }
  /** Move a chunk's boxes down into a hole (keeps the drawn range dense). */
  move(rec) {
    if (!rec.slot || !rec.d) return;
    const old = rec.slot;
    this.pool.live.delete(old); this.pool.liveN -= old.n; // take it out first so the hole below is found
    this.pool.give(old.s, old.n);
    const s = this.pool.alloc(rec.d.n);
    if (s.s === old.s) { rec.slot = s; return; }
    this.pool.write(s, rec.d);
    // hide what is left of the old range (the new one may overlap its start)
    const from = Math.max(old.s, s.s + s.n);
    if (from < old.s + old.n) this.pool.hide(from, old.s + old.n - from);
    rec.slot = s;
    let hi = 0;
    for (const l of this.pool.live) hi = Math.max(hi, l.s + l.n);
    this.pool.high = hi; this.pool.geo.instanceCount = hi;
  }

  neighborsLoaded(ch) {
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n = this.w.chunk(ch.cx + dx, ch.cy + dy, ch.cz + dz);
      if (!n || n.pending) return false;
    }
    return true;
  }
  ring() {
    if (this._ring) return this._ring;
    const RB = this.rBuild ?? R_BUILD;
    const R = Math.ceil(RB / CM) + 1, out = [];
    for (let dz = -R; dz <= R; dz++) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy * 1.3, dz) * CM; // a little flatter: floors and roofs near the mole first
      if (d < RB + CM) out.push([d, dx, dy, dz]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return (this._ring = out);
  }
  /** Rescan (spread over frames): drop far / regenerated chunks, queue near unplanted ones nearest first. */
  *scanSteps(eye) {
    const ex = eye.x, ey = eye.y, ez = eye.z;
    const ecx = Math.floor(ex / CM), ecy = Math.floor(ey / CM), ecz = Math.floor(ez / CM);
    const w = this.w;
    let n = 0;
    const relod = [];
    for (const rec of [...this.built.values()]) {
      const d = Math.hypot(rec.x - ex, rec.y - ey, rec.z - ez);
      if (d > (this.rDrop ?? R_DROP) || w.chunks.get(rec.key) !== rec.ch) this.drop(rec);
      else if (rec.lod ? d < this.lodR[0] : d > this.lodR[1]) relod.push([rec.lod ? d : d + 100, rec]); // fine ones first
      else if (!rec.lod && rec.fine && rec.pend && rec.gen !== (protoStats.fineGen || 0)) { rec.replant = true; relod.push([d + 50, rec]); } // wave 12: fine copies arrived
      else if (!rec.lod && rec.fineable && (rec.fine ? d > this.fineR + 2 : d < this.fineR)) { rec.replant = true; relod.push([d + 60, rec]); } // wave 12: in or out of arm's reach
      if ((++n & 63) === 0) yield;
    }
    relod.sort((a, b) => a[0] - b[0]);
    this.relodQ = relod.map((e) => e[1]);
    const q = [];
    for (const [, dx, dy, dz] of this.ring()) {
      const ch = w.chunk(ecx + dx, ecy + dy, ecz + dz);
      if (ch && !ch.pending && !ch.virtual && ch.vox && !this.built.has(ch.key)) q.push(ch);
      if ((++n & 255) === 0) yield;
    }
    this.queue = q;
    this.qi = 0;
  }
  buildNext() {
    const ch = this.queue[this.qi++];
    if (!ch || ch.pending || !ch.vox || this.built.has(ch.key) || this.w.chunks.get(ch.key) !== ch) return;
    if (!this.neighborsLoaded(ch)) return;
    this.build(ch);
  }
  stream(eye, budget) {
    const t0 = performance.now();
    if (!this.scanJob && this.scanT <= 0) { this.scanT = 0.45; this.scanJob = this.scanSteps(eye); }
    if (this.scanJob) {
      let r;
      do r = this.scanJob.next(); while (!r.done && performance.now() - t0 < budget * 0.4);
      if (r.done) this.scanJob = null;
    }
    // chunks coming close get their fine plants back first, then new chunks, then the far swaps
    const RQ = this.relodQ;
    while (RQ?.length && RQ[0].lod && performance.now() - t0 < budget) this.relod(RQ.shift());
    while (this.qi < this.queue.length && performance.now() - t0 < budget) this.buildNext();
    while (RQ?.length && performance.now() - t0 < budget) this.relod(RQ.shift());
    if (performance.now() - t0 < budget) {
      const top = this.pool.topIfSparse();
      if (top) for (const rec of this.built.values()) if (rec.slot === top) { this.move(rec); break; }
    }
  }

  // ------------------------------------------------------------ digging
  /** world.onChange: a plant whose ground is dug away (or whose space is filled) goes. */
  onVoxel(vx, vy, vz, old, m) {
    if (this.inHook === false && !this.leadWired) this.leadWired = true; // DigScene calls us itself
    if ((OPAQUE[old] === 1) === (OPAQUE[m] === 1)) return;
    const k = vkey(vx, vy, vz);
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    for (const [dx, dy, dz] of [[0, 0, 0], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
      const ck = key3((vx + dx) >> CB, (vy + dy) >> CB, (vz + dz) >> CB);
      if (seen.has(ck)) continue;
      seen.add(ck);
      const rec = this.built.get(ck);
      const list = rec?.at.get(k);
      if (!list) continue;
      for (const p of list) this.remove(rec, p, true);
      rec.at.delete(k);
    }
  }
  remove(rec, p, burst) {
    if (p.gone) return;
    p.gone = true;
    if (rec.slot && rec.d) {
      rec.d.shape.fill(0, p.q0 * 4, (p.q0 + p.nq) * 4);
      this.pool.hide(rec.slot.s + p.q0, p.nq);
    }
    if (!burst || !this.fx) return;
    // a puff of torn leaf bits: tiny voxels (the voxel spray when Fluids lends it; a few per frame at most)
    if (this.burstT > this.time) return;
    this.burstT = this.time + 0.05;
    const col = p.col, R = Math.random, V = this.owner?.fluids?.vfx;
    for (let i = 0; i < 6; i++) {
      const a = R() * Math.PI * 2, sp = 0.4 + R() * 0.8;
      const o = { x: p.x, y: p.y + (p.hang ? -0.1 : 0.06), z: p.z, vx: Math.cos(a) * sp, vy: 0.6 + R() * 0.9, vz: Math.sin(a) * sp, life: 0.5 + R() * 0.5, size: R() < 0.5 ? 1 / 48 : 1 / 64, color: col, alpha: 1, drag: 1.6, grav: 5, fade: false };
      if (V) V.spawn(o); else this.fx.spawn(o);
    }
  }
  /** Chain into world.onChange (DigScene wires props + fluids there; we add ourselves after them). */
  hook() {
    const w = this.w;
    if (this.leadWired || w.onChange === this.hookFn) return;
    const prev = w.onChange;
    this.prevHook = prev;
    this.hookFn = (vx, vy, vz, old, m) => {
      if (prev) { this.inHook = false; prev(vx, vy, vz, old, m); this.inHook = true; }
      if (!this.leadWired) this.onVoxel(vx, vy, vz, old, m);
    };
    this.inHook = true;
    w.onChange = this.hookFn;
  }

  // ------------------------------------------------------------ per frame
  update(dt, o = {}) {
    const t0 = performance.now();
    this.time = o.time ?? this.time + dt;
    this.age += dt;
    this.hook();
    const pl = o.player || this.ctx.player;
    const eye = o.eye || pl?.eye?.();
    if (!eye) return EMPTY;
    this.eyeAt = eye;
    const t = this.time, U = this.U;
    // the cave's breath: a slow draught that wanders and swells
    const wa = t * 0.045 + Math.sin(t * 0.11) * 0.9;
    U.uWind.value.set(Math.cos(wa), Math.sin(wa), 0.55 + 0.45 * Math.sin(t * 0.27) * Math.sin(t * 0.083 + 1.3), 0.85);
    // who brushes through: the mole now, where it just was (plants spring back), Nugget
    const P = U.uPush.value, K = U.uPushK.value;
    if (pl?.pos) {
      P[0].set(pl.pos.x, pl.pos.y, pl.pos.z, pl.crouched ? 0.3 : 0.34); K[0] = 1;
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.11;
        this.trail.unshift({ x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, t });
        if (this.trail.length > 3) this.trail.length = 3;
      }
      for (let i = 0; i < 2; i++) {
        const q = this.trail[i + 1];
        if (!q) { K[i + 1] = 0; continue; }
        const moved = Math.hypot(q.x - pl.pos.x, q.z - pl.pos.z);
        P[i + 1].set(q.x, q.y, q.z, 0.32);
        K[i + 1] = moved > 0.05 ? Math.max(0, 0.55 - (t - q.t) * 1.4) : 0;
      }
    }
    const ng = this.owner?.nugget;
    if (ng?.pos && PUSHERS > 3) { P[3].set(ng.pos.x, ng.pos.y, ng.pos.z, 0.24); K[3] = 1; } else K[3] = 0;
    // small plants thin out sooner on the simpler shader settings (phones)
    const fx = this.owner?.game?.engine?.fx || 'high';
    if (fx !== this.fxLevel) {
      this.fxLevel = fx;
      const lod = fx === 'high' ? [9.5, 17, R_DROP] : fx === 'low' ? [6.5, 12, 14] : [4.5, 8.5, 11];
      U.uLod.value.set(...lod);
      // plant (and keep) only as far as the shader shows anything: past its cut-off a chunk's boxes
      // are only vertex work (a chunk's plants are up to 1.75 m from its centre)
      this.lodR = LOD_BY_FX[fx] || LOD_BY_FX.off;
      this.fineR = FINE_BY_FX[fx] ?? 0;
      this.rBuild = fx === 'high' ? R_BUILD : lod[2] + 0.5;
      this.rDrop = fx === 'high' ? R_DROP : lod[2] + 2.5;
      this._ring = null;
      this.scanT = 0;
    }
    // planting
    this.scanT -= dt;
    this.stream(eye, this.age < 2.5 ? 4 : this.budget);
    // spare time: another variant of a model in use (each kind starts with one)
    if (performance.now() - t0 < this.budget * 0.5 && this.qi >= this.queue.length) growProtos();
    // a soft rustle when walking through tall stuff
    this.rustleT -= dt;
    if (this.rustleT <= 0 && pl?.pos && (pl.speed || 0) > 0.7 && pl.grounded) {
      this.rustleT = 0.16;
      if (this.brushing(pl.pos)) {
        this.rustleT = 0.32 + Math.random() * 0.2;
        this.audio?.noise?.({ color: 'pink', filter: 'bandpass', f: 2600 + Math.random() * 1600, f2: 1400, q: 0.8, dur: 0.18, a: 0.03, vol: 0.05 });
      }
    }
    const ms = performance.now() - t0, st = this.stats;
    st.ms = st.ms * 0.92 + ms * 0.08;
    if (this.age > 3) st.worst = Math.max(st.worst, ms);
    return EMPTY;
  }

  /**
   * A talk's close-up (src/fx/director.js): the boxes in the capsule from a (the camera) to b (the
   * face), radius ra at a and rb at b (m), shrink away by k (0..1). clearView(null): all back.
   */
  clearView(a, b, k = 1, ra = 0.34, rb = 0.26) {
    const U = this.U;
    if (!a || !b || !(k > 0)) { U.uClipK.value = 0; return; }
    U.uClipA.value.set(a.x, a.y, a.z, ra);
    U.uClipB.value.set(b.x, b.y, b.z, rb);
    U.uClipK.value = Math.min(1, k);
  }

  /** Is the mole wading through grass or ferns right now? */
  brushing(pos) {
    const rec = this.built.get(key3(Math.floor(pos.x * VOX) >> CB, Math.floor((pos.y + 0.05) * VOX) >> CB, Math.floor(pos.z * VOX) >> CB));
    if (!rec) return false;
    for (const p of rec.plants) {
      if (p.gone || p.hang || p.h < 0.12) continue;
      if (Math.abs(p.y - pos.y) < 0.3 && (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2 < (p.rad * 0.7 + 0.15) ** 2) return true;
    }
    return false;
  }

  /** Up to 2 faint glows: the nearest luminous patches (fungus, flowers, glowing vines). */
  lights(eye) {
    let a = null, b = null, da = 1e9, db = 1e9;
    for (const rec of this.built.values()) {
      const L = rec.glow;
      if (!L || L.n < 2) continue;
      const d = Math.hypot(L.x - eye.x, L.y - eye.y, L.z - eye.z);
      if (d > 11) continue;
      if (d < da) { b = a; db = da; a = rec; da = d; } else if (d < db) { b = rec; db = d; }
    }
    const out = [];
    for (const [rec, d] of [[a, da], [b, db]]) {
      if (!rec) continue;
      const L = rec.glow, o = this.outLights[out.length];
      const k = Math.min(1, (11 - d) / 3) * Math.min(1, 0.35 + L.n * 0.08) * 0.42;
      o.x = L.x; o.y = L.y; o.z = L.z; o.r = 2.4 + Math.min(1.8, L.n * 0.15);
      o.c[0] = L.c[0] * k; o.c[1] = L.c[1] * k; o.c[2] = L.c[2] * k;
      out.push(o);
    }
    return out;
  }

  // ------------------------------------------------------------ debug / teardown
  near(x, y, z, r) {
    const out = [];
    for (const rec of this.built.values()) {
      if (Math.hypot(rec.x - x, rec.y - y, rec.z - z) > r + CM) continue;
      for (const p of rec.plants) if (!p.gone && Math.hypot(p.x - x, p.y - y, p.z - z) < r) out.push({ kind: p.kind, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
    }
    return out;
  }
  info() {
    let plants = 0, boxes = 0;
    let far = 0;
    for (const rec of this.built.values()) { if (rec.lod) far++; for (const p of rec.plants) if (!p.gone) { plants++; boxes += p.nq; } }
    const s = this.stats;
    return { chunks: this.built.size, farChunks: far, plants, boxes, drawn: this.pool.high, cap: this.pool.cap, msAvg: +s.ms.toFixed(3), msWorst: +s.worst.toFixed(2), built: s.built, buildMsAvg: s.built ? +(s.buildMs / s.built).toFixed(3) : 0, buildMsMax: +s.maxBuild.toFixed(2), modelsMs: +protoStats.ms.toFixed(1), models: protoStats.built, queue: this.queue.length - this.qi };
  }
  dispose() {
    if (this.w.onChange === this.hookFn) this.w.onChange = this.prevHook || null;
    this.pool.dispose();
    this.mat.dispose();
    this.built.clear();
  }
}
