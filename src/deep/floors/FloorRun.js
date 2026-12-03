// A floor of the mine, run (wave 22, docs/DEEP.md › Floors): the things in its rooms (pots and
// crates to smash, chests that swing open, bones), the headframe over the way down and the drop to
// the next floor, the rope ladder you came down by, the den (its creatures wake as you come in; beat
// them all and the den pays out), the nook sealed behind rubble (dust sifts out of the crack), the
// iron gate across a warden's hall (it rises when the warden falls), the floor's title as you
// arrive and the first look into each kind of room. Loot pops out with weight as the item's own 3D
// model, bounces, and flies into the pack (Bodies pickups → DigScene.collect → the pickup feed).
//
// API (DigScene, floor mode): new FloorRun(scene) · update(dt) · strike(eye, dir, reach, power) →
// events | null · target(eye, dir, reach) → { label, kind } | null · use(eye, dir, reach) → events |
// null · radarMarkers(pos) · lootPop(id, x, y, z, o) · dispose(). Test hooks: floor.debug.
import * as THREE from 'three';
import { LAYER_OUTLINE } from '../../core/Engine.js';
import { makeObjectMaterial } from '../TerrainMaterial.js';
import { VOX, M } from '../materials.js';
import { ITEMS } from '../../data/items.js';
import { ORE_SPAWN, ORE_ID } from '../../data/ores.js';
import { itemMesh } from '../../ui/itemModels.js';
import { reachFloor, floorName, layerName, isCheckpoint, FLOOR_MAX, floorZone } from '../../data/floors.js';
import { wardenBeaten, WARDENS } from '../../data/way.js';
import { woodChest, woodChestLid, chestBody, chestLid } from '../ruins/models.js';
import * as K from './kit.js';
import { RM } from '../ruins/mats.js';

const geoCache = new Map();
const cached = (k, f) => { if (!geoCache.has(k)) { const g = f(); g.userData.shared = true; geoCache.set(k, g); } return geoCache.get(k); };
/** The 3D model of an item, ~size m across, centred (for loot that pops out). */
function lootGeo(id, size = 0.22) {
  return cached('loot|' + id + '|' + size, () => {
    const m = itemMesh(id);
    const g = new THREE.BufferGeometry();
    if (!m) { g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3)); return g; }
    const { P, N, C, I } = m.M;
    const pos = new Float32Array(P.length);
    let y1 = 0;
    for (let i = 1; i < P.length; i += 3) y1 = Math.max(y1, P[i]);
    for (let i = 0; i < P.length; i += 3) { pos[i] = P[i] * size; pos[i + 1] = (P[i + 1] - y1 / 2) * size; pos[i + 2] = P[i + 2] * size; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1));
    return g;
  });
}
/** A few gold coins, stamped and a bit bent (the gold that pops out of pots and chests). */
function coinGeo() {
  return cached('coins', () => {
    const g = new THREE.BufferGeometry();
    const pos = [], nor = [], col = [], idx = [];
    const S = 1 / 40;
    const quad = (x0, y0, z0, ax, ay, az, bx, by, bz, n, c) => {
      const i = pos.length / 3;
      pos.push(x0, y0, z0, x0 + ax, y0 + ay, z0 + az, x0 + ax + bx, y0 + ay + by, z0 + az + bz, x0 + bx, y0 + by, z0 + bz);
      for (let k = 0; k < 4; k++) { nor.push(...n); col.push(...c); }
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    const GOLD = [0.89, 0.68, 0.23], GL = [1, 0.88, 0.54], GD = [0.6, 0.41, 0.09];
    // three coins: each a lopsided octagon of voxel cubes (top face light, rim dark)
    for (const [cx, cy, cz] of [[0, 0, 0], [2.5, 1, 1.2], [-1.8, 2, -1.5]]) {
      for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
        if (Math.abs(x) + Math.abs(z) > 3) continue;
        const X = (cx + x) * S, Y = cy * S, Z = (cz + z) * S;
        quad(X, Y + S, Z, 0, 0, S, S, 0, 0, [0, 1, 0], (x + z) % 3 === 0 ? GL : GOLD);
        quad(X, Y, Z, S, 0, 0, 0, 0, S, [0, -1, 0], GD);
        if (Math.abs(x) + Math.abs(z) >= 2) { quad(X, Y, Z + S, S, 0, 0, 0, S, 0, [0, 0, 1], GD); quad(X + S, Y, Z, 0, S, 0, 0, 0, S, [1, 0, 0], GOLD); quad(X, Y, Z, 0, S, 0, S, 0, 0, [0, 0, -1], GD); quad(X, Y, Z, 0, 0, S, 0, S, 0, [-1, 0, 0], GOLD); }
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  });
}

const PICK_R = { pot: 0.32, crate: 0.4, chest: 0.42, treasure: 0.5 };
const DEN = { // what keeps a den, by layer: [kind, n, social]
  1: [['cave_slime', 2], ['kobold', 3, true], ['mimic', 3], ['cave_spider', 1]],
  2: [['kobold', 3, true], ['cave_spider', 2], ['golem', 1], ['cave_slime', 3]],
  3: [['cave_spider', 2], ['cave_troll', 1], ['kobold', 4, true], ['wyrm', 2]],
  4: [['imp', 3], ['cave_drake', 1], ['cave_troll', 1]],
  5: [['cave_troll', 2], ['ruin_wraith', 2], ['wyrm', 2]],
  6: [['ruin_wraith', 3], ['cave_drake', 1], ['imp', 4]],
};

export class FloorRun {
  constructor(sc) {
    this.sc = sc;
    this.st = sc.state;
    const F = (this.F = sc.world.plan.floor);
    this.n = F.n;
    this.zone = floorZone(F.n);
    this.t = 0;
    this.root = new THREE.Group();
    sc.scene.add(this.root);
    this.mat = makeObjectMaterial(sc.U, { texel: 128 });
    this.glowMat = makeObjectMaterial(sc.U, { emissive: 1.5 });
    this.items = [];
    this.seen = new Set();
    this.pops = 0;
    const add = (g, x, y, z, yaw = 0, glow = false) => {
      const m = new THREE.Mesh(g, glow ? this.glowMat : this.mat);
      m.position.set(x, y, z); m.rotation.y = yaw;
      m.layers.enable(LAYER_OUTLINE);
      this.root.add(m);
      return m;
    };
    this.add = add;
    for (const p of F.props) {
      const it = { ...p, hp: p.kind === 'crate' ? 2 : 1, alive: true, wob: 0 };
      if (p.kind === 'pot') it.mesh = add(cached('pot' + p.v, () => K.pot(p.v, 3 + p.v)), p.x, p.y, p.z, p.yaw);
      else if (p.kind === 'crate') it.mesh = add(cached('crate', K.crate), p.x, p.y, p.z, p.yaw);
      else if (p.kind === 'bones') it.mesh = add(cached('bones' + p.v, () => K.bones(p.v)), p.x, p.y, p.z, p.yaw);
      else if (p.kind === 'chest' || p.kind === 'treasure') {
        const big = p.kind === 'treasure';
        it.mesh = add(cached(big ? 'tchest' : 'wchest', big ? chestBody : woodChest), p.x, p.y, p.z, p.yaw);
        const lid = new THREE.Group();
        lid.position.set(0, big ? 12 / 32 : 10 / 32, big ? -7 / 32 : -7 / 32);
        const lm = new THREE.Mesh(cached(big ? 'tlid' : 'wlid', big ? chestLid : woodChestLid), this.mat);
        lm.layers.enable(LAYER_OUTLINE);
        lid.add(lm);
        it.mesh.add(lid);
        it.lid = lid; it.open = 0; it.openV = 0;
      }
      this.items.push(it);
    }
    // the headframe over the way down
    if (F.exit) {
      this.frame = add(cached('headframe', K.headframe), F.exit.x, F.exit.y, F.exit.z, 0);
      this.frameLamp = add(cached('headlamp', K.headLamp), F.exit.x, F.exit.y, F.exit.z, 0, true);
    }
    // the rope ladder you came down (not on lift floors: the lift's there)
    if (F.arrive && !sc.world.plan.lifts.length) add(cached('rope', () => K.ropeLadder(4.8)), F.arrive.x, F.arrive.y + 0.05, F.arrive.z + 0.15, 0);
    // the warden's gate (only while the warden stands)
    if (F.seal && F.warden && !wardenBeaten(this.st, F.warden)) {
      const [dx] = F.seal.dir;
      this.gates = [-1, 1].map((s) => add(cached('portcullis', () => K.portcullis(3.2, 3)), F.seal.x + (dx ? s * 0.62 : 0), F.seal.y - 0.05, F.seal.z + (dx ? 0 : s * 0.62), dx ? Math.PI / 2 : 0));
    }
    this.den = F.den ? { ...F.den, spawned: false, cleared: false, members: [] } : null;
    this.debug = this.makeDebug();
    this.welcome();
  }

  /** The floor's title as you arrive, and the save's record of it. */
  welcome() {
    const sc = this.sc, F = this.F, n = F.n;
    const newStop = reachFloor(this.st, n);
    this.st.emit('act', { type: 'floor', n, zone: this.zone });
    setTimeout(() => {
      if (sc.game.scene !== sc || !sc.camera) return;
      sc.camera.updateMatrixWorld();
      const at = sc.camera.localToWorld(new THREE.Vector3(0, 0.18, -1.6));
      sc.game.ui.floatText?.(n <= 1 ? 'Mine entrance' : `Floor ${n}`, at, { kind: 'reveal', life: 2.6, size: 1.7 });
      const at2 = sc.camera.localToWorld(new THREE.Vector3(0, 0.0, -1.6));
      sc.game.ui.floatText?.(layerName(n) + (F.warden ? ` · ${WARDENS[F.warden]?.name}` : ''), at2, { kind: F.warden ? 'bad' : 'info', life: 2.6, size: 0.9 });
      sc.audio.play(F.warden ? 'rumble_hit' : 'chime2', { vol: 0.35 });
      if (newStop && n > 1) sc.game.ui.toast(`<b>Checkpoint</b> · the lift stops at floor ${n} now`, { kind: 'good', dur: 3000 });
    }, 700);
  }

  // ------------------------------------------------------------ the loop
  update(dt) {
    const sc = this.sc, F = this.F, p = sc.player.pos;
    this.t += dt;
    if (sc.leaving) return [];
    // the drop to the next floor
    if (F.exit && !this.going && Math.hypot(p.x - F.exit.x, p.z - F.exit.z) < 0.95 && p.y < F.exit.y - 0.8) this.descend();
    // the warden's gate rises when it falls
    if (this.gates && !this.gateUp && wardenBeaten(this.st, F.warden)) this.openGate();
    if (this.gateUp) for (const g of this.gates) { g.position.y = Math.min(F.seal.y + 3.2, g.position.y + dt * 2.2); }
    // the den
    if (this.den) this.denTick();
    // rooms seen for the first time
    if ((this.roomT = (this.roomT || 0) - dt) <= 0) { this.roomT = 0.3; this.rooms(); }
    // dust sifting out of the crack in front of a nook
    const sp = F.secretPlug;
    if (sp && !this.nookOpen && (this.dustT = (this.dustT || 0) - dt) <= 0) {
      this.dustT = 0.5;
      const w = sc.world, near = Math.hypot(p.x - sp.x, p.z - sp.z) < 8;
      // dug through: a hole in the plug's middle (an unbuilt chunk reads as rock, never as open)
      let holed = false;
      for (let k = 0; k < 6 && near && !holed; k++) holed = w.voxelAt(Math.floor(sp.x * VOX), Math.floor((sp.y + 0.4 + k * 0.35) * VOX), Math.floor(sp.z * VOX)) === 0;
      if (holed) { this.nookOpen = true; this.sayAt('A hidden nook', sp.x, sp.y + 1.4, sp.z, 'reveal'); sc.audio.play('sparkle', { vol: 0.6 }); this.st.emit('act', { type: 'secret', n: this.n }); }
      else if (near) {
        for (const s of [-1, 1]) sc.fx.dust(sp.x + sp.dir[0] * 0.6 * s, sp.y + 0.4 + Math.random() * 1.8, sp.z + sp.dir[1] * 0.6 * s, 2, [0.62, 0.55, 0.46], 0.03, [sp.dir[0] * s, -0.3, sp.dir[1] * s]);
        if (Math.random() < 0.15) sc.audio.play('debris', { vol: 0.12 });
      }
    }
    // the things: chests swing open (overshoot and settle), pots wobble when struck
    for (const it of this.items) {
      if (it.lid && it.opening) {
        it.openV += ((-1.95 - it.open) * 160 - it.openV * 14) * dt;
        it.open += it.openV * dt;
        it.lid.rotation.x = it.open;
      }
      if (it.wob > 0 && it.mesh) {
        it.wob = Math.max(0, it.wob - dt * 3);
        const k = Math.sin(this.t * 40) * it.wob * 0.12;
        it.mesh.rotation.z = k; it.mesh.scale.set(1 + it.wob * 0.08, 1 - it.wob * 0.1, 1 + it.wob * 0.08);
      }
    }
    if (this.frameLamp) this.frameLamp.visible = true;
    return [];
  }

  /** First looks: the way down, the den, the nook, the hall. */
  rooms() {
    const p = this.sc.player.pos;
    for (const R of this.F.rooms) {
      if (this.seen.has(R.id) || Math.abs(p.x - R.x) > R.size / 2 || Math.abs(p.z - R.z) > R.size / 2 || Math.abs(p.y - R.y) > 3) continue;
      this.seen.add(R.id);
      if (R.role === 'exit') { this.sayAt(this.F.cover ? 'The way down · dig' : 'The way down', this.F.exit.x, this.F.exit.y + 2.3, this.F.exit.z, 'reveal'); this.sc.audio.play('chime3', { vol: 0.3 }); }
      else if (R.role === 'ore') this.sc.audio.play('sparkle', { vol: 0.3 });
    }
  }

  sayAt(text, x, y, z, kind = 'info', size = 1) {
    this.sc.game.ui.floatText?.(text, new THREE.Vector3(x, y, z), { kind, life: 2.8, size });
  }

  // ------------------------------------------------------------ the den
  /** The rock there is generated (collision is voxel data: it needn't be meshed yet). */
  built(x, y, z) { const C = 32; return !!this.sc.world.chunk(Math.floor(x * VOX / C), Math.floor(y * VOX / C), Math.floor(z * VOX / C)); }

  denTick() {
    const D = this.den, sc = this.sc, en = sc.enemies, p = sc.player.pos;
    if (!en) return;
    if (!D.spawned) {
      if (Math.hypot(p.x - D.x, p.z - D.z) > 11 || Math.abs(p.y - D.y) > 4 || !this.built(D.x, D.y + 0.5, D.z)) return;
      D.spawned = true;
      const opts = DEN[this.zone] || DEN[1];
      const [kind, n0, social] = opts[(this.n * 7 + 3) % opts.length];
      const n = n0 + (this.n % 5 >= 3 ? 1 : 0);
      let out = [];
      try {
        out = social && en.spawner?.pack ? en.spawner.pack(kind, D.x, D.y + 0.1, D.z, this.zone, n, { r: Math.min(2.4, D.r * 0.6), camp: true })
          : en.spawnGroup(Array(n).fill(kind), D.x, D.y + 0.1, D.z, this.zone, { r: Math.min(2.4, D.r * 0.6) });
      } catch (e) { console.warn('den', e); out = []; }
      if (!out.length) { for (let i = 0; i < n; i++) { const e = en.debugSpawn(kind, D.x + (i - n / 2) * 0.9, D.y + 0.3, D.z + (i % 2) * 0.8, { zone: this.zone }); if (e) out.push(e); } }
      D.members = out;
      D.kind = kind;
      if (out.length) { this.sayAt('A den', D.x, D.y + 2.2, D.z, 'bad', 1.1); sc.audio.play('rumble_hit', { vol: 0.4 }); }
      else D.cleared = true;
      return;
    }
    if (!D.cleared && D.members.every((e) => !e.alive)) {
      D.cleared = true;
      // the den pays: a burst of its layer's ore and coin out of the middle of it
      sc.audio.play('fanfare', { vol: 0.5 });
      this.sayAt('Den cleared', D.x, D.y + 1.8, D.z, 'good', 1.2);
      const loot = [this.oreRoll(0.6), { gold: 6 + this.n * 3 }];
      loot.forEach((l, i) => setTimeout(() => this.lootPop(l, D.x, D.y + 0.6, D.z, { up: 4.2 }), i * 140));
      this.st.emit('act', { type: 'den', n: this.n, kind: D.kind });
    }
  }

  // ------------------------------------------------------------ loot
  /** One of this layer's ores (bias toward its staples). */
  oreRoll(bias = 0.4) {
    const list = (ORE_SPAWN[this.zone] || ORE_SPAWN[1]).filter(([id]) => ORE_ID[id] !== undefined && ITEMS[id]);
    if (Math.random() < bias) return list[Math.floor(Math.random() * Math.min(3, list.length))][0];
    let r = Math.random() * list.reduce((s, e) => s + e[1], 0);
    for (const [id, w] of list) { r -= w; if (r <= 0) return id; }
    return list[0][0];
  }
  roll(kind) {
    const out = [], R = Math.random, z = this.zone;
    // (ore is heavy: a pot or crate is mostly coin and a snack, the ore comes from the pockets)
    if (kind === 'pot') {
      if (R() < 0.6) out.push({ gold: 2 + Math.round(R() * 3 * z) });
      else if (R() < 0.5) out.push(this.oreRoll());
      if (R() < 0.15) out.push(R() < 0.5 ? 'grub_bar' : 'mushroom');
    } else if (kind === 'crate') {
      out.push(R() < 0.5 ? this.oreRoll(0.7) : { gold: 4 + Math.round(R() * 4 * z) });
      if (R() < 0.3) out.push(R() < 0.6 ? 'grub_bar' : 'tea_flask');
      if (R() < 0.12 && ITEMS.dynamite) out.push('dynamite');
    } else if (kind === 'chest') {
      out.push(this.oreRoll(0.8), { gold: 10 + this.n * 4 });
      if (R() < 0.5) out.push('grub_bar');
    } else if (kind === 'treasure') {
      const gems = (ORE_SPAWN[z] || []).map(([id]) => id).filter((id) => ITEMS[id]?.cat === 'gem');
      out.push({ gold: 25 + this.n * 8 }, this.oreRoll(0.9));
      if (gems.length) out.push(gems[Math.floor(R() * gems.length)]);
      if (ITEMS.dynamite && R() < 0.5) out.push('dynamite');
    }
    if (!out.length) out.push({ gold: 1 + Math.round(R() * 2 * z) });
    return out.filter((x) => typeof x === 'object' || ITEMS[x]);
  }
  /**
   * Pop a find out at (x, y, z): the item's own model (or coins) hops out with some weight, bounces,
   * and flies into the pack. what: an item id or { gold: n }. o: { up, spread, delay, q }.
   */
  lootPop(what, x, y, z, o = {}) {
    const sc = this.sc;
    if (sc.game.scene !== sc || sc.leaving) return;
    const gold = typeof what === 'object' ? what.gold : 0, id = gold ? null : what, it = id && ITEMS[id];
    if (!gold && !it) return;
    const sp = o.spread ?? 1.2, a = Math.random() * Math.PI * 2;
    const vel = [Math.cos(a) * sp * (0.5 + Math.random() * 0.5), (o.up ?? 3.6) + Math.random() * 0.8, Math.sin(a) * sp * (0.5 + Math.random() * 0.5)];
    const q = it?.q ? (o.q ?? Math.round(62 + Math.random() * 30)) : undefined;
    const geo = gold ? coinGeo() : lootGeo(id);
    const b = sc.bodies.spawn(null, { geo, at: [x, y, z], r: 0.07, vel, glow: false, bounce: 0.42, pickup: gold ? { gold, delay: 0.55 + (o.delay || 0) } : { id, q, p: false, delay: 0.55 + (o.delay || 0) } });
    if (!b) sc.collect(gold ? { gold } : { id, q, p: false });
    sc.fx.glints?.(x, y, z);
    this.pops++;
  }

  // ------------------------------------------------------------ pots, crates, chests, the drop
  /** The thing along the aim within reach: { it, d } | null. */
  pick(eye, dir, reach, kinds) {
    let best = null;
    for (const it of this.items) {
      if (!it.alive || !kinds.includes(it.kind) || (it.kind !== 'pot' && it.kind !== 'crate' && it.opened)) continue;
      const r = PICK_R[it.kind] || 0.3;
      const cx = it.x - eye.x, cy = it.y + r * 0.8 - eye.y, cz = it.z - eye.z;
      const t = cx * dir.x + cy * dir.y + cz * dir.z;
      if (t < 0 || t > reach + r) continue;
      const d2 = cx * cx + cy * cy + cz * cz - t * t;
      if (d2 > r * r) continue;
      if (!best || t < best.d) best = { it, d: t };
    }
    return best;
  }
  lookingAtExit(eye, dir) {
    const X = this.F.exit;
    if (!X || this.going) return false;
    const dx = X.x - eye.x, dz = X.z - eye.z, dy = X.y - 0.3 - eye.y;
    const d = Math.hypot(dx, dy, dz);
    return d < 2.6 && (dx * dir.x + dy * dir.y + dz * dir.z) / d > 0.85;
  }

  strike(eye, dir, reach, power) {
    const h = this.pick(eye, dir, reach, ['pot', 'crate']);
    if (!h) return null;
    const it = h.it;
    it.hp -= power >= 1.6 ? 2 : 1;
    it.wob = 1;
    const sc = this.sc;
    sc.audio.play(it.kind === 'crate' ? 'chop' : 'crack', { vol: 0.6, pitch: (it.kind === 'crate' ? 0.9 : 1.5) + Math.random() * 0.2 });
    if (it.hp <= 0) this.smash(it, dir);
    else sc.fx.dust(it.x, it.y + 0.3, it.z, 4, [0.6, 0.45, 0.3], 0.05);
    return [{ hitStop: 0.05 }, { shake: 0.06 }];
  }
  smash(it, dir = { x: 0, y: 0, z: 0 }) {
    const sc = this.sc;
    it.alive = false;
    this.root.remove(it.mesh);
    sc.audio.play('break', { snd: it.kind === 'crate' ? 'wood' : 'crystal', pitch: it.kind === 'crate' ? 0.8 : 1.15 });
    sc.audio.play('debris', { vol: 0.8, delay: 0.05 });
    sc.hitStop = Math.max(sc.hitStop || 0, 0.06);
    // shards fly out of where it stood
    const V = VOX, cols = it.kind === 'crate' ? [0x8a6236, 0x5a3c1e, 0xa47a46] : [0xa4562e, 0xbc6a3a, 0xe8c890];
    for (let k = 0; k < 7; k++) {
      const bx = Math.floor((it.x + (Math.random() - 0.5) * 0.4) * V), by = Math.floor((it.y + 0.1 + Math.random() * 0.35) * V), bz = Math.floor((it.z + (Math.random() - 0.5) * 0.4) * V);
      const vox = [];
      const n = 2 + (k % 3);
      for (let i = 0; i < n; i++) vox.push({ x: bx + (i % 2), y: by + (i >> 1), z: bz + ((k + i) % 2), c: cols[(k + i) % 3] });
      sc.bodies.spawn(vox, { vel: [(Math.random() - 0.5) * 3 + dir.x * 1.5, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3 + dir.z * 1.5], scale: it.kind === 'crate' ? 1.6 : 1.2, life: 0.8, stay: 0.5, bounce: 0.3 });
    }
    sc.fx.dust(it.x, it.y + 0.25, it.z, 10, it.kind === 'crate' ? [0.55, 0.42, 0.3] : [0.7, 0.5, 0.38], 0.08);
    this.roll(it.kind).forEach((l, i) => this.lootPop(l, it.x, it.y + 0.3, it.z, { delay: i * 0.08, up: 3.2 }));
    this.st.emit('act', { type: 'smash', kind: it.kind });
  }
  openChest(it) {
    if (it.opened) return;
    const sc = this.sc;
    it.opened = true; it.opening = true; it.openV = -6;
    sc.audio.play('chest_open', { vol: 0.8 });
    sc.audio.play('creak', { vol: 0.5, pitch: 1.2 });
    setTimeout(() => sc.audio.play('sparkle', { vol: 0.7 }), 180);
    const big = it.kind === 'treasure';
    sc.post.flash = Math.max(sc.post.flash || 0, big ? 0.12 : 0.06); sc.post.flashColor = 0xffe08a;
    for (let k = 0; k < (big ? 14 : 8); k++) setTimeout(() => sc.fx.glints?.(it.x + (Math.random() - 0.5) * 0.4, it.y + 0.45 + Math.random() * 0.3, it.z + (Math.random() - 0.5) * 0.4), k * 40);
    this.roll(it.kind).forEach((l, i) => setTimeout(() => this.lootPop(l, it.x, it.y + 0.5, it.z, { up: 4.4, spread: 0.9 }), 260 + i * 130));
    this.st.emit('act', { type: 'chest', kind: it.kind, n: this.n });
    if (big) this.sayAt('Treasure!', it.x, it.y + 1.2, it.z, 'reveal', 1.2);
  }

  target(eye, dir, reach) {
    const h = this.pick(eye, dir, reach, ['chest', 'treasure', 'pot', 'crate']);
    if (h) return { label: h.it.kind === 'pot' || h.it.kind === 'crate' ? 'Smash' : 'Open', kind: 'use' };
    if (this.lookingAtExit(eye, dir)) return { label: this.n >= FLOOR_MAX ? 'The bottom' : `Down to floor ${this.n + 1}`, kind: 'use' };
    return null;
  }
  use(eye, dir, reach) {
    const h = this.pick(eye, dir, reach, ['chest', 'treasure', 'pot', 'crate']);
    if (h) { if (h.it.kind === 'pot' || h.it.kind === 'crate') this.smash(h.it, dir); else this.openChest(h.it); return [{ handled: true }]; }
    if (this.lookingAtExit(eye, dir)) {
      // covered: dig the rubble off first
      const X = this.F.exit, w = this.sc.world;
      if (w.voxelAt(Math.floor(X.x * VOX), Math.floor((X.y - 0.2) * VOX), Math.floor(X.z * VOX)) === M.RUBBLE) { this.sayAt('Dig it clear', X.x, X.y + 1.4, X.z, 'warn'); return [{ handled: true }]; }
      this.descend();
      return [{ handled: true }];
    }
    return null;
  }

  /** Climb down to the next floor. */
  descend() {
    if (this.going) return;
    const sc = this.sc;
    if (this.n >= FLOOR_MAX) { this.sayAt('No deeper', this.F.exit.x, this.F.exit.y + 1.6, this.F.exit.z, 'warn'); return; }
    this.going = true;
    sc.audio.play('ladder', { vol: 0.7 });
    sc.audio.play('rumble_hit', { vol: 0.25, delay: 0.1 });
    sc.descend(this.n + 1);
  }

  openGate() {
    this.gateUp = true;
    const sc = this.sc, S = this.F.seal, w = sc.world;
    const [x0, y0, z0, x1, y1, z1] = S.box;
    for (let z = Math.floor(z0 * VOX); z < Math.ceil(z1 * VOX); z++) for (let y = Math.floor(y0 * VOX); y < Math.ceil(y1 * VOX); y++) for (let x = Math.floor(x0 * VOX); x < Math.ceil(x1 * VOX); x++) {
      const m = w.voxelAt(x, y, z);
      if (m === RM.LIFTCOB) w.setVoxel(x, y, z, 0);
    }
    sc.audio.play('rumble_hit', { vol: 0.9 }); sc.audio.play('clunk', { vol: 0.8, delay: 0.3 });
    sc.shake?.(0.3);
    sc.fx.dust(S.x, S.y + 1.2, S.z, 24, [0.6, 0.55, 0.5], 0.2);
    this.sayAt('The way down is open', S.x, S.y + 2.2, S.z, 'good', 1.1);
  }

  radarMarkers(pos) {
    const F = this.F, out = [];
    if (F.exit) {
      const seen = [...this.seen].some((id) => F.rooms[id]?.role === 'exit');
      if (seen || Math.hypot(F.exit.x - pos.x, F.exit.z - pos.z) < 14) out.push({ kind: 'station', x: F.exit.x, y: F.exit.y, z: F.exit.z, label: 'Way down', color: '#f2c45a' });
    }
    if (this.den && !this.den.cleared) out.push({ kind: 'danger', x: this.den.x, y: this.den.y, z: this.den.z, r: 3, label: 'Den', color: '#ff4a3a' });
    return out;
  }

  makeDebug() {
    const R = this;
    return {
      info: () => ({ n: R.n, zone: R.zone, rooms: R.F.rooms.map((r) => r.role), props: R.items.filter((i) => i.alive && !i.opened).map((i) => i.kind), den: R.den && { spawned: R.den.spawned, cleared: R.den.cleared, n: R.den.members.length }, pops: R.pops, cover: R.F.cover, seal: !!R.gates, gateUp: !!R.gateUp }),
      /** Stand in a room of a role ('exit', 'den', 'nook', 'ore', ...) looking at its middle. */
      go: (role, o = {}) => {
        const F = R.F, sc = R.sc;
        let x, y, z;
        if (role === 'exit' && F.exit) { x = F.exit.x + (o.dx ?? 1.6); z = F.exit.z + (o.dz ?? 0); y = F.exit.y; }
        else { const r = F.rooms.find((q) => q.role === role); if (!r) return null; x = r.x + (o.dx ?? 0); y = r.y; z = r.z + (o.dz ?? 2); }
        const tx = role === 'exit' ? F.exit.x : x - (o.dx ?? 0), tz = role === 'exit' ? F.exit.z : z - (o.dz ?? 2);
        // stand on the floor there
        let fy = y + 1.5;
        for (let k = 0; k < 40 && !sc.world.solidAt(x, fy - 0.05, z); k++) fy -= 0.1;
        sc.debug.teleport(x, fy + 0.02, z, Math.atan2(-(tx - x), -(tz - z)), o.pitch ?? -0.25);
        return { x, y: fy, z };
      },
      descend: () => R.descend(),
      smashAll: () => { let k = 0; for (const it of R.items) if (it.alive && (it.kind === 'pot' || it.kind === 'crate')) { R.smash(it); k++; } return k; },
      openAll: () => { let k = 0; for (const it of R.items) if (it.alive && !it.opened && it.lid) { R.openChest(it); k++; } return k; },
      clearDen: () => { const en = R.sc.enemies; for (const e of R.den?.members || []) if (e.alive) en.kill(e, new THREE.Vector3(0, 1, 0), 'player'); return R.den?.members.length || 0; },
      digCover: () => { const X = R.F.exit, w = R.sc.world; let k = 0; for (let z = Math.floor((X.z - 1) * VOX); z < Math.ceil((X.z + 1) * VOX); z++) for (let y = Math.floor((X.y - 1) * VOX); y < Math.ceil((X.y + 0.6) * VOX); y++) for (let x = Math.floor((X.x - 1) * VOX); x < Math.ceil((X.x + 1) * VOX); x++) if (w.voxelAt(x, y, z) === M.RUBBLE) { w.setVoxel(x, y, z, 0); k++; } return k; },
      digPlug: () => { const S = R.F.secretPlug, w = R.sc.world; if (!S) return 0; let k = 0; const [x0, y0, z0, x1, y1, z1] = S.box; for (let z = Math.floor(z0 * VOX); z < Math.ceil(z1 * VOX); z++) for (let y = Math.floor(y0 * VOX); y < Math.ceil(y1 * VOX); y++) for (let x = Math.floor(x0 * VOX); x < Math.ceil(x1 * VOX); x++) if (w.voxelAt(x, y, z) === M.RUBBLE) { w.setVoxel(x, y, z, 0); k++; } return k; },
    };
  }

  dispose() {
    this.sc.scene.remove(this.root);
    this.mat.dispose(); this.glowMat.dispose();
  }
}
