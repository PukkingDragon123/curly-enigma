// The pattern board (wave 22: replaces the forge's menus and its pick cards). A board of dark planks
// hangs on the smithy's north wall over the bellows, three ledges across it: what you can smelt,
// your next pick, and the arms from the plans you own (src/forge/recipes.js). On each ledge stands
// the real 3D model of what the pattern makes, and under it a paper slip of what it takes (each
// input's own render, a chalk tally per piece: filled for those you have, red crosses for missing).
// Point at a pattern and it lifts and turns, and a torn label slides out with its name (and in red
// why it can't be made yet); click to make it. A brass stamp beside a pattern you've made before
// does it quickly. On an arms slip, click the slip to change the metal.
//
//   board.open(row?, focusKey?)   dock at the board (focusKey glows: Old Star's lesson)
//   board.update(dt)              hover and clicks while docked and idle
//   board.refresh()               rebuild from the save (on 'items')
import * as THREE from 'three';
import { patterns } from './recipes.js';
import { itemObject, paintedPlane, repaint, paintBoard, paintCost, paintLabel, paintStamp, paintStrap } from './craftKit.js';
import { setOutline } from '../gfx/Voxel.js';

const BW = 0.84, BH = 0.6; // board size (m)
const ROWS = ['smelt', 'tools', 'arms'];
const GLYPH = { smelt: 'flame', tools: 'pick', arms: 'blade' };
const SLOT = 0.118, ITEM = 0.085;
const _v = new THREE.Vector3();

export class PatternBoard {
  constructor(sc) {
    this.sc = sc;
    this.game = sc.game;
    this.st = sc.game.state;
    this.sel = {}; // weapon type → metal
    this.entries = [];
    this.hover = null;
    this.focusKey = null;
    this.t = 0;
    const W = sc.W;
    this.group = new THREE.Group();
    this.group.position.set(3.1, 1.0, 0.035);
    W.root.add(this.group);
    // the board: painted planks on a thick backing, a frame of beams, leather hanger tabs
    const glyphs = ROWS.map((r, i) => ({ kind: GLYPH[r], x: 46, y: (i + 0.5) * (BH * 1000 / 3) + 6, s: 22 }));
    const face = paintedPlane(paintBoard(BW * 1000, BH * 1000, glyphs), BW, BH);
    face.position.z = 0.016;
    const back = new THREE.Mesh(new THREE.BoxGeometry(BW, BH, 0.03), new THREE.MeshLambertMaterial({ color: 0x3a2014 }));
    setOutline(back, true);
    this.group.add(back, face);
    const beam = (w, h, x, y) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.045), new THREE.MeshLambertMaterial({ color: 0x5a3420 }));
      m.position.set(x, y, 0.012);
      setOutline(m, true);
      this.group.add(m);
    };
    beam(BW + 0.05, 0.035, 0, BH / 2 + 0.008); beam(BW + 0.05, 0.035, 0, -BH / 2 - 0.008);
    beam(0.035, BH + 0.02, -BW / 2 - 0.008, 0); beam(0.035, BH + 0.02, BW / 2 + 0.008, 0);
    for (const x of [-0.28, 0.28]) {
      const tab = paintedPlane(paintStrap(), 0.04, 0.09);
      tab.position.set(x, BH / 2 + 0.05, 0.04);
      this.group.add(tab);
    }
    // the ledges
    this.rowY = ROWS.map((r, i) => BH / 2 - (i + 1) * (BH / 3) + 0.012);
    for (const y of this.rowY) {
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(BW - 0.04, 0.014, 0.075), new THREE.MeshLambertMaterial({ color: 0x7a4a2a }));
      ledge.position.set(0.02, y, 0.05);
      setOutline(ledge, true);
      this.group.add(ledge);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(BW - 0.04, 0.022, 0.008), new THREE.MeshLambertMaterial({ color: 0x5a3420 }));
      lip.position.set(0.02, y + 0.004, 0.088);
      this.group.add(lip);
    }
    // the label that slides out under the pattern you point at
    this.label = paintedPlane(paintLabel('…'), 0.17, 0.037, { renderOrder: 5 });
    this.label.visible = false;
    this.group.add(this.label);
    this.labelKey = '';
    // the dock: standing back from the board, looking up at it a little
    const c = this.group.position;
    W.docks.board = { name: 'board', stand: new THREE.Vector3(c.x - 0.05, 0, 1.25), eye: new THREE.Vector3(c.x - 0.02, 0.74, 0.98), look: new THREE.Vector3(c.x, c.y - 0.04, 0), fov: 58, pts: [] };
    this.refresh();
  }

  get isOpen() { const v = this.sc.view; return v.mode === 'dock' && v.name === 'board' && !this.sc.activity; }

  /** Glide to the board. focusKey: a pattern to glow (the lesson). */
  open(row = null, focusKey = null) {
    this.focusKey = focusKey;
    this.refresh();
    this.sc.dock('board', { dur: 0.6 });
    this.game.audio.play('page', { vol: 0.5 });
  }

  close() { if (this.sc.view.mode === 'dock' && this.sc.view.name === 'board') this.sc.undock(); this.focusKey = null; }

  clear() {
    for (const e of this.entries) { this.group.remove(e.root); e.root.traverse((o) => { if (o.isMesh) { if (!o.geometry.userData.shared) o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); if (!o.material.userData.shared) o.material.dispose(); } }); }
    this.entries = [];
  }

  refresh() {
    this.clear();
    const P = patterns(this.st, this.sel);
    this.P = P;
    ROWS.forEach((row, ri) => {
      const list = P[row];
      const y = this.rowY[ri];
      list.forEach((pat, i) => {
        const root = new THREE.Group();
        const x = -BW / 2 + 0.115 + i * SLOT + SLOT / 2;
        root.position.set(x, y + 0.008, 0.05);
        // the model, standing on the ledge, turned a little toward you
        const obj = itemObject(pat.out, ITEM, { unique: true, center: true });
        const ex = obj.userData.ext;
        obj.position.set(0, ex[1] / 2 + 0.006, 0);
        obj.rotation.set(0.1, -0.5 + (i % 2) * 0.16, 0);
        if (!pat.ok) obj.userData.mesh.material.color.setRGB(0.42, 0.38, 0.42);
        root.add(obj);
        // the slip of what it takes, propped against the ledge lip
        const cost = paintCost(pat.ins, 13 + i * 7 + ri * 31, pat.kind === 'weapon' && (pat.metals?.length || 0) > 1);
        const ch = 0.04, cw = ch * cost.w / cost.h;
        const slip = paintedPlane(cost.cv, cw, ch, { renderOrder: 2 });
        slip.position.set(0, -0.008, 0.044);
        slip.rotation.x = -0.25;
        root.add(slip);
        // a brass stamp: made before, so it can be made quickly
        let stamp = null;
        if (pat.best !== undefined && pat.ok && pat.kind !== 'piece') {
          stamp = paintedPlane(paintStamp(), 0.03, 0.03, { renderOrder: 3 });
          stamp.position.set(SLOT / 2 - 0.02, ex[1] + 0.02, 0.03);
          root.add(stamp);
        }
        this.group.add(root);
        this.entries.push({ pat, root, obj, slip, stamp, row, base: obj.rotation.y, lift: 0, glow: 0 });
      });
    });
  }

  /** What the pointer is over: { e, part: 'item' | 'slip' | 'stamp' } | null. */
  pick() {
    const objs = [];
    for (const e of this.entries) { objs.push(e.obj, e.slip); if (e.stamp) objs.push(e.stamp); }
    const hit = this.sc.raycast(objs);
    if (!hit) return null;
    for (const e of this.entries) {
      let o = hit.object;
      while (o) {
        if (o === e.stamp) return { e, part: 'stamp' };
        if (o === e.slip) return { e, part: 'slip' };
        if (o === e.obj) return { e, part: 'item' };
        o = o.parent;
      }
    }
    return null;
  }

  showLabel(h) {
    if (!h) { this.label.visible = false; this.labelKey = ''; return; }
    const { e, part } = h, pat = e.pat;
    let name = pat.name, why = pat.why;
    if (part === 'stamp') { name = 'Quick work'; why = null; }
    if (part === 'slip' && pat.kind === 'weapon' && (pat.metals?.length || 0) > 1) why = why || 'Click: other metal';
    const key = `${pat.key}|${part}|${why}|${name}`;
    if (key !== this.labelKey) {
      this.labelKey = key;
      repaint(this.label, paintLabel(name, why, 11 + pat.key.length));
      const h2 = why ? 0.058 : 0.037;
      this.label.geometry.dispose();
      this.label.geometry = new THREE.PlaneGeometry(0.17, h2);
    }
    this.label.visible = true;
    const p = e.root.position;
    const right = p.x > BW / 2 - 0.12;
    this.label.position.set(p.x + (right ? -0.06 : 0.02), p.y + 0.11, 0.13);
  }

  update(dt) {
    this.t += dt;
    const live = this.isOpen && this.sc.docked && !this.game.ui.isPanelOpen();
    const h = live ? this.pick() : null;
    this.hover = h;
    this.showLabel(h);
    for (const e of this.entries) {
      const on = h?.e === e;
      e.lift += ((on ? 1 : 0) - e.lift) * Math.min(1, dt * 10);
      const foc = this.focusKey === e.pat.key;
      e.obj.rotation.y = e.base + e.lift * (this.t * 1.6 % (Math.PI * 2)) * 0.6 + (foc ? Math.sin(this.t * 2) * 0.3 : 0);
      e.obj.scale.setScalar(1 + e.lift * 0.18 + (foc ? 0.06 + Math.sin(this.t * 4) * 0.04 : 0));
      e.obj.position.z = e.lift * 0.03;
      const g = Math.max(e.lift * 0.22, foc ? 0.18 + Math.sin(this.t * 4) * 0.1 : 0);
      e.obj.userData.mesh.material.emissive.setRGB(g * 1.1, g * 0.75, g * 0.35);
      if (e.stamp) e.stamp.scale.setScalar(on && h.part === 'stamp' ? 1.25 : 1 + Math.sin(this.t * 3 + e.root.position.x * 9) * 0.03);
    }
    if (!live) return;
    const inp = this.game.input;
    if (inp.mousePressed(0) && h) this.click(h);
  }

  click(h) {
    const { e, part } = h, pat = e.pat;
    if (part === 'slip' && pat.kind === 'weapon' && (pat.metals?.length || 0) > 1) {
      const ids = pat.metals.map((m) => m.id);
      this.sel[pat.type] = ids[(ids.indexOf(pat.metal) + 1) % ids.length];
      this.game.audio.play('clunk', { vol: 0.5 });
      this.refresh();
      return;
    }
    if (!pat.ok) {
      this.game.audio.play('ui_error');
      e.root.position.x += 0.004; setTimeout(() => { e.root.position.x -= 0.004; }, 90);
      return;
    }
    if (part === 'stamp') { this.game.audio.play('clang', { pitch: 1.4, vol: 0.5 }); this.sc.startCraft(pat.key, { quick: true, sel: this.sel }); return; }
    this.game.audio.play('place');
    this.sc.startCraft(pat.key, { sel: this.sel });
  }

  /** World position of a pattern on the board (tests, the lesson's pointing). */
  where(key, out = new THREE.Vector3()) {
    const e = this.entries.find((x) => x.pat.key === key);
    if (!e) return null;
    e.obj.updateWorldMatrix(true, false);
    return e.obj.getWorldPosition(out);
  }

  /** Screen point of a pattern (tests click it). */
  screenOf(key) { const p = this.where(key, _v); return p ? this.sc.toScreen(p) : null; }

  dispose() { this.clear(); this.sc.W.root.remove(this.group); }
}
