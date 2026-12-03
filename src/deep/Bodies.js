// Rock chunks that leave the wall: little voxel models built from the exact voxels that broke out,
// thrown toward the mole, tumbling and bouncing off the tunnel, then lying where they settled for
// a moment (`stay`) before they sink away. Soil clods (`crumble`) burst into dust where they land
// (hooks.crumble). The same bodies carry freed ore (pickups), which hop out and then fly into the
// backpack. At most MAX at once (fewer on phones): the oldest debris makes way.
import * as THREE from 'three';
import { VoxelGrid, meshGridGreedy } from '../gfx/Voxel.js';
import { LAYER_OUTLINE } from '../core/Engine.js';
import { makeObjectMaterial } from './TerrainMaterial.js';
import { VOX } from './materials.js';
import { PHONE } from '../core/platform.js';

const MAX = PHONE ? 28 : 48; // (PC only: 48)
const GRAV = 14;

export class Bodies {
  constructor(scene3, world, U) {
    this.w = world;
    this.root = new THREE.Group();
    scene3.add(this.root);
    this.mat = makeObjectMaterial(U, { texel: 128 });
    this.glowMat = makeObjectMaterial(U, { emissive: 0.3, texel: 128 });
    this.list = [];
    this.hooks = {};
  }

  /**
   * voxels: [{x, y, z, c}] in voxel coords. opts: vel [x,y,z] m/s, spin, life, scale (shrink factor),
   * pickup: data for ore pickups (flies to the player when ready), glow, bounce, stay (seconds it
   * lies still once settled), crumble (bursts on its first hard landing: hooks.crumble(b, speed)).
   */
  spawn(voxels, opts = {}) {
    // (wave 22) a ready model (loot: the item's own 3D model, shared): opts.geo at opts.at [x, y, z] (m)
    if (opts.geo) return this.spawnGeo(opts);
    const n = voxels.length;
    if (!n) return null;
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, sx = 0, sy = 0, sz = 0;
    for (const v of voxels) {
      if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x;
      if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y;
      if (v.z < z0) z0 = v.z; if (v.z > z1) z1 = v.z;
      sx += v.x; sy += v.y; sz += v.z;
    }
    const gw = x1 - x0 + 1, gh = y1 - y0 + 1, gd = z1 - z0 + 1;
    if (gw * gh * gd > 40000) return null;
    const g = new VoxelGrid(gw, gh, gd);
    for (const v of voxels) g.set(v.x - x0, v.y - y0, v.z - z0, v.c);
    const cx = sx / n - x0 + 0.5, cy = sy / n - y0 + 0.5, cz = sz / n - z0 + 0.5;
    const k = opts.scale ?? 1;
    const geo = meshGridGreedy(g, { scale: k / VOX, pivot: [cx, cy, cz], shade: true });
    const mesh = new THREE.Mesh(geo, opts.glow ? this.glowMat : this.mat);
    mesh.layers.enable(LAYER_OUTLINE);
    const pos = new THREE.Vector3((sx / n + 0.5) / VOX, (sy / n + 0.5) / VOX, (sz / n + 0.5) / VOX);
    mesh.position.copy(pos);
    this.root.add(mesh);
    const r = Math.max(0.03, (Math.cbrt(n) / VOX) * 0.5 * k);
    const b = {
      mesh, pos, vel: new THREE.Vector3(...(opts.vel || [0, 0, 0])),
      rot: new THREE.Euler(), spin: new THREE.Vector3(...(opts.spin || [(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9])),
      r, n, t: 0, life: opts.life ?? 1.6 + Math.random() * 1.2, rest: 0, dying: 0, pickup: opts.pickup || null, bounce: opts.bounce ?? 0.35,
      float: !!opts.float, mat: opts.mat ?? null, // Fluids: wood floats, rock sinks
      stay: opts.stay ?? 0.6, crumble: !!opts.crumble, color: voxels[0].c,
    };
    return this.push(b);
  }

  /** A body from a shared geometry (not disposed with it): opts { geo, at, r, vel, spin, pickup, glow, bounce }. */
  spawnGeo(opts) {
    const mesh = new THREE.Mesh(opts.geo, opts.glow ? this.glowMat : this.mat);
    mesh.layers.enable(LAYER_OUTLINE);
    const pos = new THREE.Vector3(...opts.at);
    mesh.position.copy(pos);
    this.root.add(mesh);
    const b = {
      mesh, pos, vel: new THREE.Vector3(...(opts.vel || [0, 0, 0])), rot: new THREE.Euler(0, Math.random() * 6.28, 0),
      spin: new THREE.Vector3(...(opts.spin || [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6])),
      r: opts.r ?? 0.07, n: 1, t: 0, life: opts.life ?? 3, rest: 0, dying: 0, pickup: opts.pickup || null, bounce: opts.bounce ?? 0.4,
      float: false, mat: null, stay: opts.stay ?? 0.6, crumble: false, color: 0xffffff, shared: true, sq: 0,
    };
    return this.push(b);
  }

  push(b) {
    this.list.push(b);
    // too many: the oldest debris makes way (a find is never dropped: if only finds are left, the
    // oldest goes straight into the pack)
    while (this.list.length > MAX) {
      const q = this.list.find((o) => !o.pickup);
      if (q) { this.kill(q, true); continue; }
      const f = this.list[0];
      this.kill(f, true);
      this.hooks.collect?.(f);
    }
    return b;
  }

  kill(b, quiet) {
    const i = this.list.indexOf(b);
    if (i >= 0) this.list.splice(i, 1);
    this.root.remove(b.mesh);
    if (!b.shared) b.mesh.geometry.dispose();
    if (!quiet && this.hooks.gone) this.hooks.gone(b);
  }

  solid(x, y, z) { return this.w.solidAt(x, y, z); }

  update(dt, playerEye, playerFeet = null) {
    for (const b of [...this.list]) {
      b.t += dt;
      if (b.dying > 0) {
        b.dying -= dt;
        b.mesh.scale.setScalar(Math.max(0.01, b.dying / 0.3));
        if (b.rest > 0) { b.pos.y -= dt * b.r * 1.5; b.mesh.position.copy(b.pos); } // settles into the floor
        if (b.dying <= 0) { this.kill(b); continue; }
      }
      // ore pickups fly to the mole once they've hopped out
      // (a find that won't fit right now waits where it landed: hooks.canTake)
      const wait = b.pickup && b.t > (b.pickup.delay ?? 0.7) && this.hooks.canTake && !this.hooks.canTake(b);
      if (wait) b.t = Math.min(b.t, 5);
      if (b.pickup && !wait && b.t > (b.pickup.delay ?? 0.7) && playerEye) {
        // into the backpack: aim below the eyes, shrink on the way in
        const d = new THREE.Vector3().subVectors(playerEye, b.pos);
        d.y -= 0.5;
        const dist = d.length();
        if (dist < 0.25 || b.t > 4) { this.kill(b, true); if (this.hooks.collect) this.hooks.collect(b); continue; }
        b.mesh.scale.setScalar(Math.min(1, Math.max(0.15, dist / 0.9)));
        b.vel.lerp(d.multiplyScalar(Math.min(13, 3.5 + (b.t - (b.pickup.delay ?? 0.7)) * 14) / dist), Math.min(1, dt * 9)); // (wave 21: a snappier magnet, accelerating in)
        b.pos.addScaledVector(b.vel, dt);
        b.rot.x += b.spin.x * dt; b.rot.y += b.spin.y * dt * 2;
        b.mesh.position.copy(b.pos); b.mesh.rotation.copy(b.rot);
        continue;
      }
      // lying still on the floor: nothing to integrate until the floor goes
      if (b.rest > 0.25 && !b.pickup && this.solid(b.pos.x, b.pos.y - b.r - 0.02, b.pos.z)) {
        b.rest += dt;
        if (b.dying <= 0 && (b.rest > b.stay || b.t > b.life + b.stay)) b.dying = 0.3;
        continue;
      }
      b.vel.y -= GRAV * dt;
      b.vel.multiplyScalar(Math.max(0, 1 - 0.3 * dt));
      // integrate per axis against the voxels
      const p = b.pos, v = b.vel, r = b.r;
      const nx = p.x + v.x * dt;
      if (this.solid(nx + Math.sign(v.x) * r, p.y, p.z)) { v.x *= -b.bounce; b.spin.y *= -0.6; } else p.x = nx;
      const nz = p.z + v.z * dt;
      if (this.solid(p.x, p.y, nz + Math.sign(v.z) * r)) { v.z *= -b.bounce; b.spin.x *= -0.6; } else p.z = nz;
      const ny = p.y + v.y * dt;
      if (this.solid(p.x, ny + Math.sign(v.y) * r, p.z)) {
        const sp = Math.abs(v.y);
        if (v.y < 0 && sp > 2 && this.hooks.tick) this.hooks.tick(b, sp);
        if (b.crumble && v.y < 0 && sp > 1.2 && b.t > 0.08) { this.kill(b, true); this.hooks.crumble?.(b, sp); continue; }
        if (b.pickup && v.y < 0 && sp > 1.2) b.sq = 1; // (wave 22) a find lands with a squash
        v.y = v.y < 0 && sp * b.bounce > 0.8 ? sp * b.bounce : 0;
        v.x *= 0.6; v.z *= 0.6;
        b.spin.multiplyScalar(0.5);
        if (v.y === 0) b.rest += dt;
      } else { p.y = ny; b.rest = 0; }
      if (this.solid(p.x, p.y, p.z)) p.y += 1 / VOX; // spawned inside rock: nudge out
      // chunks bump off the mole instead of flying through the camera
      if (playerFeet && p.y > playerFeet.y - r && p.y < playerFeet.y + 0.95) {
        const dx = p.x - playerFeet.x, dz = p.z - playerFeet.z;
        const dd = Math.hypot(dx, dz), min = 0.3 + r;
        if (dd < min) {
          const ux = dd > 1e-4 ? dx / dd : 1, uz = dd > 1e-4 ? dz / dd : 0;
          if (!this.solid(playerFeet.x + ux * min, p.y, playerFeet.z + uz * min)) { p.x = playerFeet.x + ux * min; p.z = playerFeet.z + uz * min; }
          const vn = v.x * ux + v.z * uz;
          if (vn < 0) { v.x -= vn * ux * 1.5; v.z -= vn * uz * 1.5; }
        }
      }
      b.rot.x += b.spin.x * dt; b.rot.y += b.spin.y * dt; b.rot.z += b.spin.z * dt;
      b.mesh.position.copy(p);
      b.mesh.rotation.copy(b.rot);
      if (b.sq > 0) { b.sq = Math.max(0, b.sq - dt * 5); const k = Math.sin(b.sq * Math.PI) * b.sq; b.mesh.scale.set(1 + k * 0.45, 1 - k * 0.5, 1 + k * 0.45); }
      if (!b.pickup && b.dying <= 0 && (b.rest > b.stay || (b.t > b.life + b.stay && b.rest <= 0) || b.t > b.life + b.stay + 3)) b.dying = 0.3;
      if (b.pickup && b.dying <= 0 && b.t > 6) b.dying = 0.3;
    }
  }

  dispose() {
    for (const b of [...this.list]) this.kill(b, true);
    this.mat.dispose(); this.glowMat.dispose();
  }
}
