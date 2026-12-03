// Making a thing at the forge (wave 22): one short, skilful run through the stations, all in first
// person and all in the room (no panels). Picked on the pattern board (./patternBoard.js):
//
//   load    what it takes drops into the crucible sitting in the coals
//   melt    pump the bellows (hold) to bring the crucible into its band on the brass pyrometer
//           over the hearth, and hold it there while the lumps go under; too hot makes slag
//   pour    hold to tip the crucible over the mould, let go when the glowing metal reaches the brim
//   hammer  (not for ingots) on the anvil a spot glows on the cast and a ring closes on it as the
//           hammer rises: strike as the ring meets the spot. Each blow draws the metal there into
//           shape, throws sparks, and says how it went
//   quench  held over the barrel the work cools through the colours on the enamel temper plaque:
//           plunge (click) while the pointer is in the gilt window. Steam
//   reveal  you hold up what you made, a brass tag on it with its grade
// Quality comes from the melt, the pour, the blows and the quench (recipes.js giveFor). Quick work
// (a pattern made before: the board's brass stamp) is a short montage at 90% of your best.
// About 20–40 s for a pick or a blade, ~15 s for an ingot.
//
// Test hooks: run.auto = 'perfect' | 'good' | 'poor' plays it by itself (scene.debug.craft).
import * as THREE from 'three';
import { clamp, lerp, pick } from '../core/util.js';
import { ITEMS } from '../data/items.js';
import { METALS, FORGE_MAX_TEMP, gradeFor } from '../data/weapons.js';
import { makeCrucible } from './models.js';
import { S, MS } from './world.js';
import { glowColor, glowAmount, glowHex } from './blackbody.js';
import { Seq, ease, arcPoint } from './fx.js';
import { WorkPiece, CastMould } from './workPiece.js';
import { itemObject, voxDial, voxPlaque, voxTag, voxSpot, voxRing } from './craftKit.js';
import { takeFor, refundFor, giveFor, forgeBook, AMBIENT } from './recipes.js';
import { quickSmelt } from './smelt.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();
const REST = 0.4, WIND = 1.35; // hammer up over the work / fully raised
const MELT_T = 2.4; // seconds in the band to melt it all
const RING_T = 0.95; // the ring closes in this long
const WORDS = { perfect: ['Perfect!', '#ffd34a'], good: ['Good', '#8af07a'], poor: ['Weak', '#ffb07a'], miss: ['Late!', '#ff8a6a'] };

export class CraftRun {
  constructor(sc, pat, o = {}) {
    this.scene = sc;
    this.game = sc.game;
    this.st = sc.game.state;
    this.pat = pat;
    this.quick = !!o.quick;
    this.auto = o.auto || null;
    this.m = METALS[pat.metal] || METALS.copper;
    this.maxT = FORGE_MAX_TEMP[this.st.data.forgeLevel || 0] ?? FORGE_MAX_TEMP[0];
    this.seq = new Seq();
    this.step = 'none';
    this.t = 0;
    this.stepT = 0;
    this.elapsed = 0;
    this.scores = {};
    this.objs = [];
    this.theta = REST;
  }

  add(o, parent = null) { (parent || this.scene.scene).add(o); this.objs.push(o); return o; }

  // ================================================================ lifecycle
  start() {
    const st = this.st, sc = this.scene, pat = this.pat;
    forgeBook(st);
    if (this.quick) return this.startQuick();
    this.taken = takeFor(st, pat);
    sc.tool('smith');
    // the crucible, in the coals
    this.cru = makeCrucible(this.m.color);
    this.cru.group.scale.setScalar(S * 0.32);
    this.cru.group.position.copy(sc.W.firePos).add(_v.set(-0.02, -0.03, 0.03));
    this.add(this.cru.group);
    for (const c of this.cru.chunks) c.visible = false;
    this.cru.melt.visible = false;
    // the pyrometer on the hearth's front corner, facing the smith
    const fp = sc.W.firePos;
    this.dial = voxDial(pat.band, this.maxT);
    this.dialRoot = this.dial.group;
    this.needle = this.dial.needle;
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.1, 0.012), new THREE.MeshLambertMaterial({ color: 0x2a2428 }));
    bracket.position.set(0, -0.09, -0.01);
    this.dialRoot.add(bracket);
    this.dialRoot.position.set(fp.x + 0.36, fp.y + 0.12, 0.74);
    this.add(this.dialRoot);
    this.dialRoot.lookAt(sc.W.docks.hearth.eye);
    // the work and its mould (a piece or a blade); ingots pour into the ingot mould
    if (pat.kind !== 'smelt') {
      const len = pat.kind === 'piece' ? 0.17 : clamp(0.15 + 0.035 * (pat.ins[0]?.n || 1), 0.17, 0.32);
      this.piece = new WorkPiece(pat.out.replace(/\.$/, ''), len);
      this.piece.group.visible = false;
      this.add(this.piece.group);
      this.mould = new CastMould(this.piece);
      this.mould.group.position.copy(sc.W.moldTop).setY(sc.W.moldTop.y - 0.012);
      this.mould.group.rotation.y = Math.PI / 2;
      this.add(this.mould.group);
      sc.W.mold.group.visible = false;
    }
    this.sim = { T: 0, band: pat.band.slice(), melt: 0, inBand: 0, over: 0, started: false, inBandNow: false, overheat: false };
    this.sim.T = this.fireIdle();
    this.go('load');
  }

  fireIdle() { return Math.max(AMBIENT + 120, this.pat.band[0] - 320); }

  dispose() {
    const sc = this.scene;
    if (!this.finished && this.taken) refundFor(this.st, this.taken);
    for (const o of this.objs) { o.parent?.remove(o); o.traverse?.((x) => { if (x.isMesh && !x.geometry.userData.shared && x !== this.mould?.fill) x.geometry.dispose?.(); }); }
    this.piece?.dispose();
    this.mould?.dispose();
    this.ringV?.dispose();
    sc.W.mold.group.visible = true;
    sc.W.mold.fill.visible = false;
    sc.pumpAllowed = false;
    sc.workSrc = null;
    sc.paws.heat = 0;
    sc.freezeLook = false;
    if (this.savedPost) Object.assign(sc.post, this.savedPost);
  }

  onEscape() {
    if (this.step === 'reveal') { if (this.stepT > 0.6) this.finish(); return true; }
    if (this.busy || this.asking) return true;
    this.asking = true;
    this.game.ui.confirm('Leave this work? What went in goes back in your bag.', 'Leave it', 'Keep working').then((yes) => {
      this.asking = false;
      if (yes && !this.finished) this.scene.endActivity('board');
    });
    return true;
  }

  /** Touch: the big button does what holding the mouse does. */
  touchAction() {
    if (this.step === 'melt') return { kind: 'pump', label: 'Pump' };
    if (this.step === 'pour') return { kind: 'pump', label: 'Pour' };
    if (this.step === 'hammer') return { kind: 'strike', label: 'Strike' };
    if (this.step === 'quench') return { kind: 'strike', label: 'Plunge' };
    return null;
  }

  framePoints(name) {
    const sc = this.scene;
    if (name === 'hearth') return [this.dialRoot.position.clone(), sc.W.firePos.clone().add(_v.set(-0.1, 0, 0))];
    if (name === 'anvil' && this.piece) { const af = sc.W.anvilFace, L = this.piece.ext.x / 2 + 0.03; return [af.clone().add(_v.set(0, 0, -L)), af.clone().add(_v.set(0, 0, L)), af.clone().add(_v.set(0, 0.1, 0))]; }
    if (name === 'barrel' && this.plaque) return [this.plaque.position.clone(), sc.W.barrelTop.clone().add(_v.set(0, 0.2, 0))];
    return [];
  }

  // ================================================================ input
  /** Held (pump, pour): mouse, Space, a finger on the touch button, or the test driver. */
  held() {
    const inp = this.game.input;
    if (this.autoHold !== undefined) return this.autoHold;
    return inp.isDown('Space') || inp.mouseDown(0);
  }
  /** Pressed this frame (strike, plunge, go on). */
  pressed() {
    const inp = this.game.input;
    if (this.autoPress) { this.autoPress = false; return true; }
    return inp.mousePressed(0) || inp.pressed('Space') || inp.pressed('KeyE');
  }

  // ================================================================ steps
  go(step) {
    this.step = step;
    this.stepT = 0;
    this.autoPress = false;
    const fn = this['enter_' + step];
    if (fn) fn.call(this);
    const L = this.scene.lesson;
    if (L) {
      const map = { melt: 'heat', hammer: 'hammer', quench: 'quench' };
      if (map[step] && this.pat.kind !== 'smelt') L.event?.(this.pat.kind === 'piece' ? 'pstep' : 'step', { step: map[step], run: this });
    }
  }

  update(dt) {
    this.t += dt;
    this.stepT += dt;
    this.elapsed += dt;
    this.seq.update(dt);
    this.piece?.update(dt);
    if (this.auto) this.drive(dt);
    const fn = this['update_' + this.step];
    if (fn) fn.call(this, dt);
    this.updateMelt(dt);
  }

  /** The crucible's heat, the dial's needle, the melt in it (all steps: it cools once poured). */
  updateMelt(dt) {
    const sim = this.sim, sc = this.scene;
    if (!sim || !this.cru) return;
    const inFire = this.step === 'load' || this.step === 'melt';
    const idle = this.fireIdle();
    const target = inFire ? lerp(idle, this.maxT, sc.fire.air) : AMBIENT;
    sim.T += (target - sim.T) * (inFire ? 0.55 : 0.25) * dt * (this.m.heat || 1);
    this.needleA = lerp(this.needleA ?? this.dial.angle(sim.T), this.dial.angle(sim.T), 1 - Math.exp(-dt * 10));
    this.needle.rotation.z = this.needleA + Math.sin(this.t * 31) * 0.006 * sc.fire.air;
    const k = clamp(sim.melt, 0, 1);
    const g = glowAmount(sim.T);
    for (let i = 0; i < this.cru.chunks.length; i++) {
      const c = this.cru.chunks[i];
      if (!c.visible) continue;
      const s = clamp(1 - k * 1.3 + (i % 3) * 0.08, 0, 1);
      c.scale.setScalar(Math.max(0.001, s));
      c.position.y = (2 + (i % 2) * 1.6) * (1 / 16) * (0.6 + 0.4 * s);
    }
    this.cru.melt.visible = k > 0.02 && !this.poured;
    this.cru.melt.scale.set(0.45 + k * 0.6, 1, 0.45 + k * 0.6);
    this.cru.melt.position.y = (1 + k * 3) / 16;
    glowColor(Math.max(sim.T, 700), this.cru.meltMat.color, 1.2);
    this.cru.mat.emissive.setRGB(g * 0.35, g * 0.12, g * 0.04);
  }

  // ---------------------------------------------------------------- load
  enter_load() {
    const sc = this.scene;
    sc.dock('hearth', { dur: 0.6 });
    sc.paws.set('R', { mode: 'low' });
    sc.paws.set('L', { mode: 'low' });
    // what it takes, tipped in one after another from the paws
    const ids = [];
    for (const x of this.pat.ins) if (ITEMS[x.id]?.cat !== 'coal' && x.id !== 'coal') for (let i = 0; i < Math.min(3, x.n); i++) ids.push(x.id);
    const top = this.cru.group.position.clone().add(_v.set(0, 0.07, 0));
    ids.slice(0, 5).forEach((id, i) => {
      const o = itemObject(id, 0.05, { center: true });
      o.visible = false;
      this.add(o);
      const from = new THREE.Vector3();
      this.seq.wait(i === 0 ? 0.45 : 0.18).call(() => {
        sc.camera.getWorldPosition(from);
        from.add(_v.set(0, -0.25, 0)).lerp(top, 0.35);
        o.visible = true;
        this.game.audio.play('whoosh', { vol: 0.35 });
      }).add(0.32, (k) => {
        arcPoint(from, top, 0.12, k, o.position);
        o.rotation.set(k * 4, k * 3, 0);
      }).call(() => {
        o.visible = false;
        this.game.audio.play('clunk', { vol: 0.5, pitch: 1 + i * 0.07 });
        sc.particles.coalBurst(top, 6, 0.5, 0.1);
        const c = this.cru.chunks[i % this.cru.chunks.length];
        c.visible = true;
      });
    });
    for (const c of this.cru.chunks) if (!ids.length) c.visible = true;
    this.seq.wait(0.3).call(() => this.go('melt'));
  }

  // ---------------------------------------------------------------- melt
  enter_melt() {
    const sc = this.scene;
    sc.pumpAllowed = true;
    if (sc.flames) sc.flames.keepClear = { x: this.cru.group.position.x, w: 0.07 };
    sc.paws.set('R', { mode: 'pull' });
    sc.paws.set('L', { mode: 'low' });
  }

  update_melt(dt) {
    const sim = this.sim, sc = this.scene;
    const [b0, b1] = sim.band;
    sim.started = true;
    sim.inBandNow = sim.T >= b0 && sim.T <= b1;
    sim.overheat = sim.T > b1 + 15;
    if (sim.inBandNow) {
      sim.melt += dt / MELT_T;
      sim.inBand += dt;
      if (!this.chimed) { this.chimed = true; this.game.audio.play('glow'); }
      if (Math.random() < dt * 8) sc.particles.sparkle(this.cru.group.position.clone().add(_v.set(0, 0.06, 0)), 0xffd27a, 2, 0.04, 0.12);
    } else this.chimed = false;
    if (sim.overheat) {
      sim.over += dt;
      if (Math.random() < dt * 6) sc.particles.smoke(this.cru.group.position.clone().add(_v.set(0, 0.08, 0)), 0.05, 0.8);
      if (Math.random() < dt * 1.5) this.game.audio.play('sizzle', { vol: 0.4 });
      if (!this.slagWarn) { this.slagWarn = true; sc.pop('Too hot!', this.cru.group.position.clone().add(_v.set(0, 0.16, 0)), '#ffffff', 0.8); }
    } else if (sim.T < b1 - 30) this.slagWarn = false;
    sc.workSrc = { pos: this.cru.group.position, T: sim.T };
    if (sim.melt >= 1) {
      // how cleanly: time spent over the band costs, so does dawdling
      const acc = clamp(1 - sim.over * 0.28 - Math.max(0, this.stepT - 7) * 0.03, 0.15, 1);
      this.scores.melt = acc;
      this.scene.lesson?.event?.('melt', { acc, run: this });
      sc.pop(acc > 0.9 ? 'Clean melt' : acc > 0.6 ? 'Melted' : 'Slaggy', this.cru.group.position.clone().add(_v.set(0, 0.16, 0)), acc > 0.9 ? '#ffd34a' : acc > 0.6 ? '#8af07a' : '#ffb07a', 0.8);
      this.game.audio.play(acc > 0.9 ? 'perfect' : 'good');
      sc.pumpAllowed = false;
      this.go('pour');
    }
  }

  // ---------------------------------------------------------------- pour
  mouldTop() {
    const W = this.scene.W;
    return this.mould ? this.mould.group.position.clone().setY(this.mould.group.position.y + this.mould.top) : W.moldTop.clone();
  }

  enter_pour() {
    const sc = this.scene;
    sc.dock('mold', { dur: 0.7 });
    sc.paws.set('R', { mode: 'low' });
    this.fill = 0;
    this.tilt = 0;
    this.pouring = false;
    this.busy = true;
    const g = this.cru.group;
    const p0 = g.position.clone();
    const over = this.pourAt().add(_v.set(0, 0.1, 0.07));
    this.overPos = over;
    sc.paws.set('L', { mode: 'tongs', at: () => this.cru.group.localToWorld(_v2.set(-0.28, 0.44, 0)) });
    if (sc.flames) sc.flames.keepClear = null;
    this.game.audio.play('whoosh');
    sc.particles.coalBurst(p0, 10, 0.6, 0.15);
    this.seq.add(0.7, (k) => { arcPoint(p0, over, 0.12, ease.inOut(k), g.position); g.rotation.y = k * 0.6; }).call(() => { this.busy = false; });
    // the stream of metal from the spout
    const sm = new THREE.MeshBasicMaterial({ color: 0xffb050 });
    this.stream = this.add(new THREE.Mesh(new THREE.BoxGeometry(0.009, 1, 0.009), sm));
    this.stream.visible = false;
  }

  spout(out) { this.cru.group.updateMatrixWorld(true); return this.cru.group.localToWorld(out.set(0.32, 0.46, 0)); }

  /** Where the metal goes in: the mould's sprue end (or the ingot mould's middle). */
  pourAt() {
    if (!this.mould) return this.mouldTop();
    const M = this.mould.group;
    M.updateMatrixWorld(true);
    return M.localToWorld(new THREE.Vector3(this.piece.ext.x0 + 0.01, this.mould.top, 0));
  }

  update_pour(dt) {
    if (this.busy) return;
    const sc = this.scene, g = this.cru.group;
    const want = this.held() && !this.poured ? 1 : 0;
    this.tilt += (want - this.tilt) * Math.min(1, dt * 7);
    g.rotation.z = -this.tilt * 1.15;
    // the lip stays over the sprue as it tips (it pivots on its spout, as a crucible does)
    const want0 = this.pourAt().add(_v2.set(0, 0.035 + (1 - this.tilt) * 0.03, 0));
    g.position.add(want0.sub(this.spout(_v)));
    const flow = clamp((this.tilt - 0.35) / 0.65, 0, 1);
    if (flow > 0 && !this.poured) {
      this.fill += flow * dt / 1.5;
      if (!this.pourLoop) this.pourLoop = this.game.audio.loop('sizzle', { vol: 0.25 });
      if (Math.random() < dt * 20) sc.particles.sparks(this.mouldTop(), 2, 0.25);
    } else if (this.pourLoop) { this.pourLoop.stop(); this.pourLoop = null; }
    // the stream, from the spout to the surface of the melt
    const a = this.spout(_v), b = this.pourAt().add(_v2.set(0, -0.004, 0));
    this.stream.visible = flow > 0.02 && !this.poured;
    if (this.stream.visible) {
      const len = a.distanceTo(b);
      this.stream.position.copy(a).add(b).multiplyScalar(0.5);
      this.stream.scale.set(0.6 + flow * 0.6, len, 0.6 + flow * 0.6);
      this.stream.quaternion.setFromUnitVectors(_q.set(0, 1, 0, 0) && new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      glowColor(1150, this.stream.material.color, 1.25);
    }
    const T = lerp(1150, 900, clamp(this.stepT / 8, 0, 1));
    if (this.mould) this.mould.setFill(this.fill, T);
    else {
      const f = sc.W.mold.fill;
      f.visible = this.fill > 0.01;
      f.scale.y = Math.max(0.001, Math.min(1.1, this.fill));
      sc.W.mold.fillMat.emissive.setHex(glowHex(T));
    }
    sc.workSrc = { pos: this.mouldTop(), T };
    if (this.fill > 1.04 && Math.random() < dt * 30) sc.particles.drips(this.mouldTop(), 2, 0.6);
    // done: let go once it's near enough the brim (or it runs right over)
    const stop = (!this.held() && this.fill > 0.75 && !this.poured) || this.fill > 1.2;
    if (stop && !this.poured) {
      this.poured = true;
      this.pourLoop?.stop(); this.pourLoop = null;
      const err = Math.abs(this.fill - 1);
      const acc = clamp(1 - err * 4.5, 0.1, 1);
      this.scores.pour = acc;
      const word = err < 0.06 ? WORDS.perfect : err < 0.16 ? ['To the brim', '#8af07a'] : this.fill > 1 ? ['Spilt over', '#ffb07a'] : ['Short', '#ffb07a'];
      sc.pop(word[0], this.mouldTop().add(_v.set(0, 0.08, 0)), word[1], 0.85);
      this.game.audio.play(err < 0.16 ? 'good' : 'oops');
      this.busy = true;
      const home = sc.W.firePos.clone().add(_v.set(-0.02, -0.03, 0.03));
      const p0 = g.position.clone();
      this.seq.wait(0.25).add(0.5, (k) => { arcPoint(p0, home, 0.1, ease.inOut(k), g.position); g.rotation.z = -1.15 * (1 - k); g.rotation.y = 0.6 * (1 - k); })
        .call(() => { sc.paws.set('L', { mode: 'low' }); this.cru.group.visible = false; })
        .wait(0.35).call(() => { this.busy = false; this.go(this.pat.kind === 'smelt' ? 'set' : 'lift'); });
    }
  }

  // ---------------------------------------------------------------- set (ingots): knocked out of the mould
  enter_set() {
    const sc = this.scene;
    this.busy = true;
    const f = sc.W.mold.fill;
    const top = this.mouldTop();
    this.seq.add(0.9, (k) => { sc.W.mold.fillMat.emissive.setHex(glowHex(lerp(900, 450, k))); sc.workSrc = { pos: top, T: lerp(900, 450, k) }; })
      .call(() => {
        f.visible = false;
        this.ingot = this.add(itemObject(this.pat.out, 0.09, { center: true, unique: true }));
        this.ingot.position.copy(top).add(_v.set(0, 0.02, 0));
        this.game.audio.play('clunk', { vol: 0.7 });
        sc.particles.steam(top, 14, 0.06, 0.6);
        this.game.audio.play('steam', { vol: 0.5 });
      })
      .add(0.4, (k) => { this.ingot.rotation.x = k * Math.PI; this.ingot.position.y = top.y + 0.02 + Math.sin(k * Math.PI) * 0.06; })
      .call(() => { this.busy = false; this.go('reveal'); });
  }

  // ---------------------------------------------------------------- lift: the cast from the mould to the anvil
  enter_lift() {
    const sc = this.scene;
    this.busy = true;
    const p = this.piece, g = p.group;
    g.visible = true;
    p.setForm(0);
    const M = this.mould.group;
    M.updateMatrixWorld(true);
    g.position.copy(M.localToWorld(_v.set(0, this.mould.top - this.mould.depth, 0)));
    g.quaternion.copy(M.quaternion);
    this.mould.fill.visible = false;
    this.workT = this.m.work[1] + 40;
    p.setHeat(this.workT);
    sc.paws.set('L', { mode: 'tongs', at: () => this.gripWorld() });
    sc.paws.jaw = 0;
    const to = this.anvilPose();
    const p0 = g.position.clone(), q0 = g.quaternion.clone();
    this.game.audio.play('whoosh');
    sc.particles.steam(p0, 10, 0.05, 0.4);
    this.seq.wait(0.15).add(0.75, (k) => { const e = ease.inOut(k); arcPoint(p0, to.pos, 0.16, e, g.position); g.quaternion.slerpQuaternions(q0, to.q, e); })
      .call(() => { this.game.audio.play('place'); this.busy = false; this.go('hammer'); });
  }

  anvilPose() {
    const af = this.scene.W.anvilFace;
    return { pos: af.clone().add(_v2.set(0, 0.002, 0)), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)) };
  }

  gripWorld(out = new THREE.Vector3()) { const g = this.piece.group; g.updateMatrixWorld(true); return g.localToWorld(this.piece.grip(out)); }

  // ---------------------------------------------------------------- hammer
  enter_hammer() {
    const sc = this.scene;
    sc.dock('anvil', { dur: 0.7 });
    sc.paws.set('L', { mode: 'tongs', at: () => this.gripWorld() });
    sc.paws.set('R', { mode: 'hammer', at: () => this.spotWorld(), theta: () => this.theta });
    this.blows = [];
    this.need = this.pat.strikes;
    // the order the blows go along the work: from the far end back toward the tongs, a zigzag
    const n = this.need;
    this.order = Array.from({ length: n }, (_, i) => 1 - (i + 0.5) / n).map((u, i) => clamp(u + (i % 2 ? 0.04 : -0.04), 0.06, 0.94));
    this.spotDisc = this.add(voxSpot());
    this.ringV = voxRing();
    this.ring = this.add(this.ringV.mesh);
    this.spotDisc.visible = this.ring.visible = false;
    this.misses = 0;
    this.nextSpot(0.85);
  }

  nextSpot(wait = 0.3) {
    this.ringT = -wait;
    this.u = this.order[this.blows.length] ?? 0.5;
    this.spot = this.piece.spot(this.u, this.spot || new THREE.Vector3());
  }

  spotWorld(out = new THREE.Vector3()) { const g = this.piece.group; g.updateMatrixWorld(true); return g.localToWorld(out.copy(this.spot || _v2.set(0, 0.01, 0))); }

  update_hammer(dt) {
    const sc = this.scene;
    // the metal cools a little through the blows (its glow dims), never below the work's low end
    this.workT = Math.max(this.m.work[0] + 20, this.workT - dt * (this.m.work[1] - this.m.work[0]) * 0.05);
    this.piece.setHeat(this.workT);
    sc.workSrc = { pos: this.spotWorld(_v), T: this.workT };
    sc.paws.heat = Math.min(0.8, glowAmount(this.workT) * 0.5);
    if (this.swing) {
      const s = this.swing;
      s.t += dt;
      if (s.t < 0.085) this.theta = lerp(s.from, 0, ease.in(s.t / 0.085));
      else {
        if (!s.hit) { s.hit = true; this.land(s.kind); }
        this.theta = lerp(0, REST, ease.out(clamp((s.t - 0.085) / 0.3, 0, 1)));
        if (s.t > 0.42) { this.swing = null; if (this.blows.length >= this.need) this.doneHammering(); else this.nextSpot(); }
      }
      this.spotDisc.visible = this.ring.visible = false;
      return;
    }
    if (!sc.docked || this.busy) return;
    this.ringT += dt;
    const k = this.ringT / RING_T; // 0 → 1 the ring closes
    const pos = this.spotWorld(_v);
    const show = this.ringT >= 0;
    this.spotDisc.visible = this.ring.visible = show;
    if (!show) { this.theta = lerp(this.theta, REST, Math.min(1, dt * 8)); return; }
    const r0 = 0.012; // the spot's radius (m)
    const ringR = r0 * (1 + 3.2 * (1 - k));
    this.spotDisc.position.copy(pos).add(_v2.set(0, 0.002, 0));
    this.spotDisc.scale.setScalar(0.0032 * (1 + Math.sin(this.t * 14) * 0.08));
    this.ring.position.copy(this.spotDisc.position);
    this.ringV.setR(Math.max(0.0005, ringR));
    const d = Math.abs(1 + 3.2 * (1 - k) - 1);
    this.ring.material.color.setHex(d < 0.3 ? 0xfff6a0 : d < 0.75 ? 0xc8ffb0 : 0xffffff);
    this.ring.material.opacity = clamp(k * 3, 0, 1);
    this.theta = lerp(REST, WIND, ease.out(clamp(k, 0, 1))); // the hammer rises as the ring closes
    if (this.pressed()) {
      if (this.st.energy < 0.15) { this.game.audio.play('oops'); sc.pop('Too tired', pos, '#ffb0a0', 0.7); this.game.ui.toast('Out of energy: eat or rest', { kind: 'warn' }); this.nextSpot(); return; }
      const ringN = 1 + 3.2 * (1 - k); // ring / spot
      const kind = Math.abs(ringN - 1) < 0.3 ? 'perfect' : Math.abs(ringN - 1) < 0.85 ? 'good' : 'poor';
      this.swing = { t: 0, from: this.theta, kind };
      this.game.audio.play('whoosh', { vol: 0.3, pitch: 1.4 });
    } else if (k >= 1.12) {
      // the ring closed with no blow: it comes round again (twice, then a weak blow lands anyway)
      this.misses++;
      sc.pop(WORDS.miss[0], pos, WORDS.miss[1], 0.7);
      this.game.audio.play('oops', { vol: 0.5 });
      if (this.misses % 2 === 0) this.swing = { t: 0, from: this.theta, kind: 'poor' };
      else this.nextSpot(0.2);
    }
  }

  land(kind) {
    const sc = this.scene, p = this.piece;
    const q = kind === 'perfect' ? 1 : kind === 'good' ? 0.72 : 0.38;
    this.blows.push({ kind, q });
    p.strike(this.u, kind === 'perfect' ? 1 : kind === 'good' ? 0.85 : 0.6, 1.6 / this.need);
    const pos = this.spotWorld(new THREE.Vector3());
    const power = 0.5 + q * 0.5;
    sc.impact(pos, power, this.workT);
    sc.particles.streaks(pos, Math.round(14 + q * 26), power, 0xfff6d0, glowHex(this.workT));
    sc.particles.sparks(pos, Math.round(6 + q * 12), power * 0.8);
    if (kind !== 'poor') sc.particles.scaleFlakes(pos, 5, 0.4);
    this.game.audio.play('clang', { pitch: 0.92 + Math.random() * 0.12 + (kind === 'perfect' ? 0.1 : 0), vol: 0.75 + q * 0.25 });
    // the word only when it changes (or every other blow of a perfect streak), so words don't pile up
    const w = WORDS[kind], b = this.blows;
    let run = 0;
    for (let i = b.length - 1; i >= 0 && b[i].kind === kind; i--) run++;
    const word = run === 1 ? w[0] : kind === 'perfect' && run % 2 === 1 ? `x${run}!` : null;
    sc.pop(word, pos.clone().add(_v.set(0, 0.06, 0)), w[1], kind === 'perfect' ? 1 : 0.8);
    this.st.useEnergy?.(0.35 / Math.max(1, this.st.skill?.('stamina') || 1));
    this.scene.lesson?.event?.('strike', { ev: { kind: 'work', crack: false }, gain: kind === 'poor' ? -0.04 : 0.05, run: this });
  }

  doneHammering() {
    const b = this.blows, n = Math.max(1, b.length);
    this.scores.hammer = clamp(b.reduce((s, x) => s + x.q, 0) / n - this.misses * 0.04, 0.1, 1);
    this.piece.settle(0.55 + 0.45 * this.scores.hammer);
    this.busy = true;
    this.seq.wait(0.35).call(() => { this.busy = false; this.go('quench'); });
  }

  // ---------------------------------------------------------------- quench
  quenchBand() {
    const m = this.m;
    return m.quench ? m.quench.slice() : [m.work[0] + 40, m.work[0] + 190];
  }

  enter_quench() {
    const sc = this.scene, W = sc.W;
    sc.dock('barrel', { dur: 0.7 });
    sc.paws.set('R', { mode: 'low' });
    const band = this.quenchBand();
    this.qRange = [band[1] + 240, Math.max(AMBIENT + 120, band[0] - 240)];
    this.qT = this.qRange[0];
    // the temper plaque, nailed to the barrel's rim, facing you; an iron pointer slides along it
    this.pq = voxPlaque(band, this.qRange);
    this.stripU = this.pq.u;
    this.plaque = this.add(this.pq.group);
    const bt = W.barrelTop;
    this.plaque.position.set(bt.x + 0.25, bt.y + 0.06, bt.z - 0.02);
    this.plaque.lookAt(W.docks.barrel.eye);
    this.busy = true;
    const g = this.piece.group, p0 = g.position.clone(), q0 = g.quaternion.clone();
    const hang = bt.clone().add(_v.set(0.04, 0.12, 0));
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.5, 0.25));
    this.hang = hang;
    this.seq.add(0.7, (k) => { const e = ease.inOut(k); arcPoint(p0, hang, 0.14, e, g.position); g.quaternion.slerpQuaternions(q0, q1, e); })
      .call(() => { this.busy = false; });
  }

  update_quench(dt) {
    const sc = this.scene;
    // the pointer follows the work's heat along the plaque
    const u = clamp(this.stripU(this.qT), 0.06, 0.94);
    this.pq.setU(u);
    this.piece.setHeat(this.qT);
    sc.workSrc = { pos: this.piece.group.position, T: this.qT };
    if (this.busy || this.plunged) return;
    const g = this.piece.group;
    g.position.y = this.hang.y + Math.sin(this.t * 2.2) * 0.004;
    this.qT -= dt * (this.qRange[0] - this.qRange[1]) / 4.2;
    const band = this.quenchBand();
    const inWin = this.qT >= band[0] && this.qT <= band[1];
    if (inWin && !this.winChime) { this.winChime = true; this.game.audio.play('click', { pitch: 1.6, vol: 0.5 }); }
    if (this.pressed() || this.qT <= this.qRange[1]) this.plunge();
  }

  plunge() {
    const sc = this.scene, W = sc.W, band = this.quenchBand();
    this.plunged = true;
    this.busy = true;
    const mid = (band[0] + band[1]) / 2, half = (band[1] - band[0]) / 2;
    const err = Math.abs(this.qT - mid);
    const acc = err <= half * 0.5 ? 1 : err <= half ? 0.82 : clamp(0.82 - (err - half) / 160, 0.15, 0.8);
    this.scores.quench = acc;
    const word = acc >= 1 ? ['Perfect temper!', '#ffd34a'] : acc > 0.8 ? ['Hardened', '#8af07a'] : this.qT > mid ? ['Too hot', '#ffb07a'] : ['Too cold', '#ffb07a'];
    const g = this.piece.group, p0 = g.position.clone(), under = W.barrelTop.clone().add(_v.set(0.04, -0.06, 0));
    this.seq.add(0.18, (k) => g.position.lerpVectors(p0, under, ease.in(k)))
      .call(() => {
        this.game.audio.play('quench'); this.game.audio.play('sizzle');
        W.water.splash(1);
        sc.waterEnergy = 1;
        sc.particles.steam(W.barrelTop.clone().add(_v.set(0, 0.03, 0)), 70, 0.14, 1.3);
        sc.particles.billow(W.barrelTop.clone().add(_v.set(0, 0.06, 0)), 16, 0.14, 1);
        sc.particles.bubbles(W.barrelTop, 10, 0.12);
        sc.addShake(0.006);
        sc.pop(word[0], W.barrelTop.clone().add(_v.set(0, 0.28, 0)), word[1], 0.9);
      })
      .add(0.7, (k) => { this.qT = lerp(this.qT, AMBIENT, k * 0.4); this.piece.setHeat(this.qT); })
      .add(0.35, (k) => g.position.lerpVectors(under, p0, ease.out(k)))
      .call(() => { sc.particles.drips(g.position, 8, 0.6); this.busy = false; this.go('reveal'); });
  }

  // ---------------------------------------------------------------- reveal
  craftScore() {
    const s = this.scores;
    if (this.pat.kind === 'smelt') return clamp((s.melt ?? 0.8) * 0.6 + (s.pour ?? 0.8) * 0.4, 0, 1);
    return clamp((s.melt ?? 0.8) * 0.2 + (s.pour ?? 0.8) * 0.15 + (s.hammer ?? 0.8) * 0.45 + (s.quench ?? 0.8) * 0.2, 0, 1);
  }

  enter_reveal() {
    const sc = this.scene, st = this.st;
    this.busy = false;
    sc.pumpAllowed = false;
    sc.workSrc = null;
    sc.paws.heat = 0;
    if (!this.result) {
      let craft = this.craftScore();
      if (typeof this.forceScore === 'number') craft = this.forceScore / 100;
      this.result = giveFor(st, this.pat, this.taken, craft);
      this.finished = true;
      st.save?.();
    }
    const r = this.result;
    // hold it up: the finished thing (a pick gets its haft), cold, turning in the firelight
    for (const o of [this.piece?.group, this.ingot]) if (o) o.visible = false;
    this.spotDisc && (this.spotDisc.visible = false);
    this.ring && (this.ring.visible = false);
    const size = this.pat.kind === 'smelt' ? 0.13 : this.pat.kind === 'piece' ? 0.22 : 0.27;
    this.show = this.add(new THREE.Group());
    const it = itemObject(r.key, size, { center: true, unique: true });
    if (it.userData.orient !== 'stand') it.rotation.set(Math.PI / 2 - 0.25, 0, 0.7);
    this.show.add(it);
    this.show.userData.ext = it.userData.ext;
    this.tag = this.add(new THREE.Group());
    this.tag.add(voxTag(r.grade, r.score));
    sc.dock('reveal', { dur: 0.8 });
    sc.freezeLook = true;
    sc.paws.set('L', { mode: 'low' });
    sc.paws.set('R', { mode: 'low' });
    this.savedPost = { vignette: sc.post.vignette, brightness: sc.post.brightness };
    sc.post.vignette = 0.55;
    const D = sc.W.docks.reveal, pos = D.eye.clone().add(D.look.clone().sub(D.eye).normalize().multiplyScalar(0.42)).add(_v.set(0, -0.02, 0));
    this.revealPos = pos;
    this.show.position.copy(pos).add(_v.set(0, -0.3, 0));
    this.game.audio.play(r.score >= 80 ? 'perfect' : 'success');
    if (r.score >= 66) this.seq.wait(0.5).call(() => sc.particles.sparkle(pos, 0xffe08a, 22, 0.12, 0.2));
    const L = sc.lesson;
    if (L) {
      if (this.pat.kind === 'piece') L.event?.('piece', { id: this.pat.key, score: r.score, grade: r.grade, run: this });
      else if (this.pat.kind === 'smelt') L.event?.('ingot', { id: r.key, q: r.q, run: this });
      else L.event?.('result', { grade: r.grade, score: r.score, weapon: r.weapon, run: this });
    }
    if (this.auto) this.seq.wait(1.0).call(() => { if (this.auto) this.finish(); });
  }

  update_reveal(dt) {
    const sc = this.scene, k = clamp(this.stepT / 0.7, 0, 1);
    const p = this.show.position;
    p.lerp(this.revealPos, 1 - Math.exp(-dt * 6));
    this.show.rotation.set(0.1, Math.sin(this.t * 0.6) * 0.6, Math.sin(this.t * 0.9) * 0.05);
    const cam = sc.camera;
    const right = _v.setFromMatrixColumn(cam.matrixWorld, 0);
    this.tag.position.copy(p).addScaledVector(right, 0.06 + this.show.userData.ext[0] * 0.3).add(_v2.set(0, -0.025 + Math.sin(this.t * 1.7) * 0.004, 0));
    this.tag.quaternion.copy(cam.quaternion);
    this.tag.rotateZ(Math.sin(this.t * 1.3) * 0.12);
    this.tag.scale.setScalar(ease.out(k));
    if (this.stepT > 1.0 && this.pressed()) this.finish();
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.scene.endActivity(this.scene.lesson ? 'none' : 'board');
  }

  // ================================================================ quick work
  startQuick() {
    const sc = this.scene, st = this.st, pat = this.pat;
    const best = forgeBook(st)[pat.key] ?? 70;
    this.step = 'quick';
    sc.tool('smith');
    sc.dock('anvil', { dur: 0.5 });
    if (pat.kind === 'smelt') {
      const res = quickSmelt(st, pat.recipe, Math.max(1, pat.batches || 1));
      if (!res) { this.game.audio.play('ui_error'); this.seq.wait(0.1).call(() => sc.endActivity('board')); return; }
      this.result = { key: pat.out, score: res.avgQ, q: res.avgQ, n: res.count, grade: gradeFor(res.avgQ) };
      this.finished = true;
    } else {
      this.taken = takeFor(st, pat);
      this.forceScore = Math.round(best * 0.9);
    }
    // the montage: a hot blank on the anvil, three quick blows, a hiss
    const af = sc.W.anvilFace;
    const blank = this.add(itemObject(pat.kind === 'smelt' ? pat.out : pat.out.replace(/\.$/, ''), 0.14, { unique: true }));
    blank.position.copy(af).add(_v.set(0, 0.004, 0));
    blank.rotation.y = -Math.PI / 2;
    const mat = blank.userData.mesh.material;
    glowColor(950, mat.emissive, 1.2);
    for (let i = 0; i < 3; i++) {
      this.seq.wait(i ? 0.32 : 0.55).call(() => {
        sc.impact(af, 0.7, 950);
        sc.particles.streaks(af, 24, 0.8);
        this.game.audio.play('clang', { pitch: 1 + i * 0.06, vol: 0.8 });
        glowColor(950 - i * 140, mat.emissive, 1.2);
      });
    }
    this.seq.wait(0.35).call(() => {
      this.game.audio.play('quench');
      sc.particles.steam(af, 40, 0.1, 1);
      mat.emissive.setRGB(0, 0, 0);
      blank.visible = false;
      this.go('reveal');
    });
  }

  // ================================================================ the test driver
  /** Play the run by itself: this.auto = 'perfect' | 'good' | 'poor'. */
  drive() {
    const a = this.auto, sim = this.sim;
    const sc = this.scene;
    if (this.step === 'melt' && sim) {
      const [b0, b1] = sim.band;
      const aim = a === 'poor' ? b1 + 40 : (b0 + b1) / 2;
      this.autoHold = sim.T < aim;
      sc.debugPump = this.autoHold;
    } else sc.debugPump = false;
    if (this.step === 'pour') { const goal = a === 'perfect' ? 1.0 : a === 'good' ? 0.92 : 0.8; this.autoHold = this.fill < goal - 0.03; }
    else if (this.step !== 'melt') this.autoHold = undefined;
    if (this.step === 'hammer' && !this.swing && this.ringT >= 0 && sc.docked) {
      const k = this.ringT / RING_T, n = 1 + 3.2 * (1 - k);
      const want = a === 'perfect' ? 1.0 : a === 'good' ? 1.5 : 2.6;
      if (n <= want) this.autoPress = true;
    }
    if (this.step === 'quench' && !this.busy && !this.plunged) {
      const b = this.quenchBand(), mid = (b[0] + b[1]) / 2;
      const want = a === 'perfect' ? mid : a === 'good' ? b[1] - 5 : b[1] + 90;
      if (this.qT <= want) this.autoPress = true;
    }
  }
}

void pick; void MS;
