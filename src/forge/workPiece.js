// The work at the forge (wave 22): the thing being made, as its real model (src/ui/itemModels.js,
// for a pick the bare head: src/fps/viewmodel/fineTools.js), laid flat (long side along x, thin
// side up) and cast rough: thick, short and lumpy. Every hammer blow draws the metal near the blow
// toward the true shape (a per-vertex form, eased with a squash), so you see it change under the
// hammer; the heat shows as the blackbody glow. The cast mould is a sand box with the piece's own
// outline cut into it (painted from the model's top view), the glowing metal rising in it as you pour.
//
//   new WorkPiece(key, len)      .group .mesh .ext {x,y,z} .strike(u, amount) .settle(k) .setHeat(T)
//                                .spot(u, out) (top of the metal at u 0..1 along x, local) .grip(out)
//   new CastMould(piece)         .group .setFill(k, T) .top (local y of the sand)
import * as THREE from 'three';
import { itemGeo } from './craftKit.js';
import { Vox, mix, h3 } from '../gfx/char/vox.js';
import { voxelMaterial, setOutline } from '../gfx/Voxel.js';
import { applyHeat, glowColor } from './blackbody.js';
import { pickHeadGeo } from '../fps/viewmodel/fineTools.js';

const BINS = 24;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Geometry for the work: a pick's bare head, else the item's own model (normalized, laid flat). */
function workGeo(key) {
  let src = null;
  if (/^pick_/.test(key)) {
    const h = pickHeadGeo(key);
    if (h) {
      const g = h.clone();
      g.computeBoundingBox();
      const b = g.boundingBox, s = 1 / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
      g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      g.scale(s, s, s);
      src = g;
    }
  }
  if (!src) { const it = itemGeo(key); if (!it) return null; src = it.geo.clone(); }
  src.computeBoundingBox();
  const b = src.boundingBox, e = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
  // lay it flat: the thinnest side up, the longest along x
  const order = [0, 1, 2].sort((a, c) => e[a] - e[c]); // thin, mid, long
  const thin = order[0], long = order[2];
  const P = src.attributes.position.array, N = src.attributes.normal.array, n = P.length / 3;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const mid = [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2];
  const other = 3 - thin - long;
  for (let i = 0; i < n; i++) {
    pos[i * 3] = P[i * 3 + long] - mid[long]; pos[i * 3 + 1] = P[i * 3 + thin] - mid[thin]; pos[i * 3 + 2] = P[i * 3 + other] - mid[other];
    nor[i * 3] = N[i * 3 + long]; nor[i * 3 + 1] = N[i * 3 + thin]; nor[i * 3 + 2] = N[i * 3 + other];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', src.attributes.color.clone());
  g.setIndex(src.index.clone());
  src.dispose();
  return g;
}

export class WorkPiece {
  constructor(key, len = 0.18) {
    this.key = key;
    this.group = new THREE.Group();
    const geo = workGeo(key) || new THREE.BoxGeometry(1, 0.2, 0.3);
    geo.computeBoundingBox();
    const b = geo.boundingBox;
    const L = b.max.x - b.min.x;
    const s = len / Math.max(1e-4, L);
    geo.scale(s, s, s);
    geo.translate(0, -b.min.y * s, 0); // sits on y = 0
    geo.computeBoundingBox();
    this.geo = geo;
    const bb = geo.boundingBox;
    this.ext = { x: bb.max.x - bb.min.x, y: bb.max.y - bb.min.y, z: bb.max.z - bb.min.z, x0: bb.min.x, x1: bb.max.x };
    const P = geo.attributes.position.array, n = P.length / 3;
    this.F = new Float32Array(P); // the true shape
    this.D = new Float32Array(n * 3); // rough-cast offset
    this.k = new Float32Array(n); // form per vertex (0 rough → 1 true)
    this.kGoal = new Float32Array(n);
    this.u = new Float32Array(n); // where along x (0..1)
    const H = this.ext.y, cx = 0;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const u = (x - bb.min.x) / Math.max(1e-5, this.ext.x);
      this.u[i] = u;
      const lump = Math.sin(x * 61 + z * 37) * Math.sin(z * 53 - x * 29);
      this.D[i * 3] = -(x - cx) * 0.2 + lump * this.ext.x * 0.012;
      this.D[i * 3 + 1] = y * 0.8 + H * 0.35 + lump * H * 0.35;
      this.D[i * 3 + 2] = z * 0.16;
    }
    this.mat = voxelMaterial('toon', { unique: true, emissive: 0x000000 });
    this.mesh = new THREE.Mesh(geo, this.mat);
    setOutline(this.mesh, true);
    this.group.add(this.mesh);
    // the top of the metal along x, for where blows land
    this.top = new Float32Array(BINS).fill(0);
    this.topZ = new Float32Array(BINS).fill(0);
    this.apply();
  }

  /** A blow at u (0..1 along the piece): the metal nearby is drawn toward its true shape by `amount`. */
  strike(u, amount = 1, width = 0.22) {
    for (let i = 0; i < this.k.length; i++) {
      const d = (this.u[i] - u) / width;
      const w = Math.exp(-d * d * 2.2);
      if (w > 0.02) this.kGoal[i] = Math.min(1, this.kGoal[i] + amount * w);
    }
    this.squash = 1;
  }

  /** Bring every part at least to k (the end of the work: whatever's left settles). */
  settle(k) { for (let i = 0; i < this.kGoal.length; i++) this.kGoal[i] = Math.max(this.kGoal[i], k); }

  setForm(k) { this.k.fill(k); this.kGoal.fill(k); this.apply(); }

  update(dt) {
    let moved = false;
    const a = 1 - Math.exp(-dt * 16);
    for (let i = 0; i < this.k.length; i++) {
      const d = this.kGoal[i] - this.k[i];
      if (Math.abs(d) > 1e-4) { this.k[i] += d * a; moved = true; }
    }
    if (this.squash > 0) {
      this.squash = Math.max(0, this.squash - dt * 7);
      const s = Math.sin(this.squash * Math.PI) * 0.07;
      this.mesh.scale.set(1 + s * 0.5, 1 - s, 1 + s * 0.5);
    }
    if (moved) this.apply();
  }

  apply() {
    const P = this.geo.attributes.position.array, F = this.F, D = this.D, k = this.k;
    const top = this.top.fill(-1), topZ = this.topZ;
    for (let i = 0; i < k.length; i++) {
      const r = 1 - smooth(k[i]);
      P[i * 3] = F[i * 3] + D[i * 3] * r;
      P[i * 3 + 1] = F[i * 3 + 1] + D[i * 3 + 1] * r;
      P[i * 3 + 2] = F[i * 3 + 2] + D[i * 3 + 2] * r;
      const bin = Math.min(BINS - 1, Math.floor(this.u[i] * BINS));
      if (P[i * 3 + 1] > top[bin]) { top[bin] = P[i * 3 + 1]; topZ[bin] = P[i * 3 + 2]; }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeBoundingSphere();
  }

  /** Average form (0..1). */
  form() { let s = 0; for (let i = 0; i < this.k.length; i++) s += this.k[i]; return s / Math.max(1, this.k.length); }

  /** The top of the metal at u along the piece (local). */
  spot(u, out = new THREE.Vector3()) {
    let bin = Math.min(BINS - 1, Math.max(0, Math.floor(u * BINS)));
    for (let k = 0; k < BINS && this.top[bin] < 0; k++) bin = (bin + 1) % BINS;
    const x = this.ext.x0 + (bin + 0.5) / BINS * this.ext.x;
    return out.set(x, Math.max(0, this.top[bin]) + 0.002, this.topZ[bin]);
  }

  /** Where the tongs bite: the near end (local). */
  grip(out = new THREE.Vector3()) { return out.set(this.ext.x0 + this.ext.x * 0.04, this.ext.y * 0.4, 0); }

  setHeat(T) { applyHeat(this.mat, 0xffffff, T, 1.35); }

  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

/**
 * The sand mould for a piece, in voxels: a pine frame of packed black sand with the piece's outline
 * (the rough cast seen from above) cut into it, a pour sprue at the near end, the cavity's floor
 * scorched black. The melt (the rough cast itself, glowing) rises in it to the brim.
 */
export class CastMould {
  constructor(piece) {
    const e = piece.ext, pad = 0.035, VS = 0.004;
    piece.geo.computeBoundingBox();
    const rb = piece.geo.boundingBox;
    const nx = Math.ceil((e.x + pad * 2) / VS / 2) * 2, nz = Math.ceil((e.z + pad * 2) / VS / 2) * 2, NH = 12, F = 3;
    const W = nx * VS, D = nz * VS, H = NH * VS;
    this.W = W; this.D = D; this.H = H;
    this.group = new THREE.Group();
    // the cavity: every triangle of the rough cast, from above, rasterized to the sand's cells
    const mask = new Uint8Array(nx * nz);
    const P = piece.geo.attributes.position.array, I = piece.geo.index.array;
    const cx = (x) => x / VS + nx / 2, cz = (z) => z / VS + nz / 2;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = cx(P[a]), az = cz(P[a + 2]), bx = cx(P[b]), bz = cz(P[b + 2]), qx = cx(P[c]), qz = cz(P[c + 2]);
      const ar = (bx - ax) * (qz - az) - (bz - az) * (qx - ax);
      if (Math.abs(ar) < 1e-9) continue;
      for (let z = Math.max(0, Math.floor(Math.min(az, bz, qz))); z <= Math.min(nz - 1, Math.floor(Math.max(az, bz, qz))); z++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, qx))); x <= Math.min(nx - 1, Math.floor(Math.max(ax, bx, qx))); x++) {
          const px = x + 0.5, pz = z + 0.5;
          const w0 = ((bx - px) * (qz - pz) - (bz - pz) * (qx - px)) / ar, w1 = ((qx - px) * (az - pz) - (qz - pz) * (ax - px)) / ar;
          if (w0 >= -0.02 && w1 >= -0.02 && w0 + w1 <= 1.02) mask[x + z * nx] = 1;
        }
      }
    }
    const dC = Math.max(1, Math.min(NH - 1, Math.round(rb.max.y / VS)));
    const sx = Math.max(1, Math.floor(cx(e.x0)) - 4), sz = nz >> 1; // the sprue
    const inSprue = (x, z) => Math.hypot(x - sx, z - sz) < 2.3;
    const near = (x, z) => { for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (mask[x + dx + (z + dz) * nx]) return true; return false; };
    const v = new Vox(-F, nx + F, 0, NH + 1, -F, nz + F);
    for (let z = -F; z < nz + F; z++) for (let x = -F; x < nx + F; x++) {
      const frame = x < 0 || z < 0 || x >= nx || z >= nz;
      if (frame) {
        // pine boards: grain along their length, a lit top, dowel ends at the corners
        const along = x < 0 || x >= nx ? z : x;
        for (let y = 0; y <= NH; y++) {
          const g = Math.sin(along * 0.5 + y * 1.3 + (x < 0 ? 1 : 2)) * 0.5 + 0.5;
          let col = mix(0x9a6638, g > 0.75 ? 0x6a4022 : 0xc08a56, Math.abs(g - 0.5) * 0.5);
          if (y === NH) col = mix(col, 0xffe0b0, 0.15);
          if ((x < 0 || x >= nx) && (z < 0 || z >= nz) && y === NH) col = 0x5a3420;
          v.set(x, y, z, col);
        }
        continue;
      }
      const cav = mask[x + z * nx], spr = inSprue(x, z);
      for (let y = 0; y < NH; y++) {
        const r = h3(x, y, z, 31);
        let col = r < 0.4 ? 0x463834 : r < 0.7 ? 0x221a1c : r < 0.95 ? 0x5a4a42 : 0x8a7260;
        if ((cav && y >= NH - dC) || (spr && y >= NH - dC - 1)) continue;
        if ((cav && y === NH - dC - 1) || (spr && y === NH - dC - 2)) col = mix(0x160e10, 0x2a1810, r * 0.5); // scorched floor
        else if (y === NH - 1 && near(x, z)) col = mix(0x786254, 0xb09070, r * 0.4); // the packed lip
        v.set(x, y, z, col);
      }
    }
    const sand = new THREE.Mesh(v.geometry(true, [0, 0, 0]), voxelMaterial('toon'));
    sand.scale.setScalar(VS);
    sand.position.set(-W / 2, 0, -D / 2);
    setOutline(sand, true);
    this.group.add(sand);
    this.sand = sand;
    this.depth = dC * VS;
    // the melt in the mould: the rough cast itself, glowing, rising to the brim
    this.fillMat = new THREE.MeshBasicMaterial({ color: 0xff9a40, vertexColors: true });
    this.fill = new THREE.Mesh(piece.geo, this.fillMat);
    this.fill.visible = false;
    this.group.add(this.fill);
    this.top = H;
    this.rough = rb.max.y;
  }

  /** k: 0..1+ (1 = to the brim). */
  setFill(k, T) {
    this.fill.visible = k > 0.01;
    // (scaled flat from the floor up: at k = 1 its top is flush with the sand)
    const kk = Math.max(0.02, Math.min(1.12, k));
    this.fill.scale.y = kk * this.depth / Math.max(1e-4, this.rough);
    this.fill.position.y = this.top - this.depth;
    glowColor(T, this.fillMat.color, 1.1);
    this.fillMat.color.r = Math.min(1.6, this.fillMat.color.r + 0.25);
  }

  dispose() {
    this.sand.geometry.dispose();
    this.fillMat.dispose();
  }
}
