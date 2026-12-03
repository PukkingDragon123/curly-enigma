// The kitchen's interface, all of it voxel objects in the kitchen (wave 22: "cooking on the 3D range";
// DEV_GUIDE "PIXEL ART OR VOXEL ONLY": no DOM panels, no painted cards). It stands in for the old DOM
// CookUI with the same calls, so the scene and the step minigames (src/cooking/steps) drive it as before:
//
//   the pantry   an oak cupboard against the back wall left of the board, your ingredients standing on
//                its three shelves (their real 3D models), a chalked slate under each with how many.
//                Point at one: it lifts and a paper tag pins up with its name; click: it hops onto the
//                board (click it there to put it back). A tag on the wall over the board says what it
//                makes (a known dish and your best grade, or "New dish?"). Ring the brass service bell
//                on the counter to cook.
//   the ticket   while cooking, an order ticket clipped at the top left of the view: the dish (or ???),
//                a pixel glyph per step (the one you're at framed in red, the done ones stamped in their
//                grade's colour), a sand bar for the time left
//   gauges       a brass-and-glass tube on a plank at the right (simmer heat, stirring, the egg tap) and
//                a doneness bar under the pan (raw → golden → burnt, the golden window gilt, a spoon
//                pointer) for frying and flipping
//   the result   the dish on its plate with a brass tag hung beside it (grade, score, stars, NEW); click
//                the dish to eat it (three bites), the bell to cook again
//   the sign     a little plank at the top right: HOME in the pantry and at the result, STOP while cooking
// Words that come and go (the step's name, a cue) are brief voxel callouts (game.ui.floatText).
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { DISHES, findRecipe, closeRecipe, MAX_INGS } from '../data/recipes.js';
import { pantryItems } from './quality.js';
import { isCookable, gradeOf } from './ui.js';
import { SPOTS, WALL_Z } from './kitchen.js';
import { itemObject, voxMesh, voxLabel, voxCount, stampText } from '../forge/craftKit.js';
import { Vox, cached, mix, h3 } from '../gfx/char/vox.js';
import { textWidth } from '../bookends/pixfont.js';
import { chipBurst } from '../fx/chips.js';

const put = (v, x0, x1, y0, y1, z0, z1, c) => { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) v.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c); };
const hex = (c) => (typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c);
const wood = (x, y, z, base) => mix(base, h3(x, y, z) > 0.5 ? 0x9a6a3a : 0x2a160c, 0.1 + 0.12 * Math.abs(Math.sin(x * 0.37 + y * 0.11 + z)));

// ------------------------------------------------------------------ the cupboard
const CV = 0.02, CW = 78, CH = 64, CD = 14; // voxel size, width, height, depth (voxels)
const SHELF_Y = [2, 22, 42]; // shelf tops (voxels)
const PER_ROW = 6;
const CUP_X = -1.7, CUP_Y = 0.42; // the cupboard's middle (m) and its foot: hung on the wall over the counter

function cupboardGeo() {
  return cached('ck-cupboard', () => {
    const v = new Vox(-1, CW + 1, 0, CH + 3, 0, CD + 1);
    put(v, 1, CW - 2, 1, CH - 2, 0, 0, (x, y, z) => wood(x, y, z, Math.floor(x / 8) % 2 ? 0x7a5634 : 0x86603a)); // back boards (light, so what's on the shelves reads)
    for (const [a, b] of [[0, 1], [CW - 2, CW - 1]]) put(v, a, b, 0, CH - 1, 0, CD - 1, (x, y, z) => wood(x, y, z, z === CD - 1 ? 0x9a6238 : 0x7a4a2a));
    for (const y of [...SHELF_Y.map((s) => s - 2), CH - 3]) put(v, 1, CW - 2, y, y + 1, 0, CD - 1, (x, yy, z) => wood(x, yy, z, z === CD - 1 ? 0xa06a3c : 0x8a5530));
    // the crown: a moulded top board, a scalloped valance under it
    put(v, -1, CW, CH - 1, CH + 1, 0, CD, (x, y, z) => wood(x, y, z, y === CH + 1 ? 0xb07a48 : 0x7a4a2a));
    for (let x = 2; x < CW - 2; x++) { const d = 2 - Math.round(Math.abs(Math.sin(x * Math.PI / 8)) * 2); put(v, x, x, CH - 3 - d, CH - 2, CD - 1, CD - 1, 0x6a3c22); }
    // little iron hooks on the shelf fronts, a carved heart in the crown
    for (const y of SHELF_Y) for (let x = 6; x < CW - 4; x += 13) v.set(x, y - 3, CD, 0x3a3438);
    stampText(v, '♥', (CW >> 1) - 2, CH + 1, CD, CD, 0xd84a3a);
    return v.geometry(true, [0, 0, 0]);
  });
}

// ------------------------------------------------------------------ the bell
function bellGeo() {
  return cached('ck-bell', () => {
    const v = new Vox(-9, 10, 0, 16, -9, 10);
    for (let z = -9; z <= 9; z++) for (let x = -9; x <= 9; x++) {
      const r = Math.hypot(x + 0.5, z + 0.5);
      if (r <= 9) put(v, x, x, 0, 1, z, z, r > 8 ? 0x1a1214 : 0x2e2428); // the black base
      for (let y = 2; y < 11; y++) {
        const rr = 7.5 * Math.sqrt(Math.max(0, 1 - ((y - 2) / 9) ** 2));
        if (r <= rr) v.set(x, y, z, mix(0xd8a838, x - z + (y - 6) * 2 < -4 ? 0xfff2b0 : 0x6a4010, 0.3 + 0.12 * h3(x, y, z)));
      }
    }
    put(v, 0, 0, 11, 13, 0, 0, 0x8a6a2a); put(v, -1, 1, 14, 14, -1, 1, 0xe8c060);
    return v.geometry(true, [0.5, 0, 0.5]);
  });
}

// ------------------------------------------------------------------ a plank sign (HOME / STOP)
function signGeo(word) {
  return cached('ck-sign|' + word, () => {
    const tw = textWidth(word), W = tw + 16, H = 13;
    const v = new Vox(0, W, 0, H + 6, 0, 3);
    put(v, 0, W - 1, 0, H - 1, 0, 1, (x, y, z) => (x === 0 || y === 0 || x === W - 1 || y === H - 1 ? 0x4a2a18 : wood(x, y, z, 0x8a5a32)));
    for (const x of [4, W - 5]) put(v, x, x, H, H + 5, 0, 0, 0x3a3438); // the chains
    // a door glyph (home) or a paw (stop)
    const G = word === 'STOP' ? ['.#.#.', '#####', '#####', '.###.', '.....'] : ['.###.', '#####', '##.##', '##.##', '##.##'];
    G.forEach((row, ry) => { for (let rx = 0; rx < 5; rx++) if (row[rx] === '#') v.set(4 + rx, H - 4 - ry, 2, word === 'STOP' ? 0xe85a3a : 0x2a1a10); });
    stampText(v, word, 12, H - 3, 2, 2, 0xf4e8c8);
    return v.geometry(true, [W / 2, H / 2, 0]);
  });
}

// ------------------------------------------------------------------ step glyphs (7x7) for the ticket
const STEP_G = {
  chop: ['......#', '.....##', '....##.', '...##..', '..##...', '.#.....', '#......'],
  simmer: ['.#.#.#.', '#.#.#..', '.......', '#######', '.#####.', '.#####.', '..###..'],
  stir: ['....#..', '....#..', '...#...', '#######', '.#####.', '.#####.', '..###..'],
  fry: ['.......', '.......', '###....', '#####..', '######.', '.####.#', '.......'],
  flip: ['..##...', '.#..#..', '....#..', '..###..', '.......', '#######', '.#####.'],
  plate: ['.......', '..###..', '.#####.', '#######', '.#####.', '.......', '.......'],
  crack: ['..###..', '.#####.', '##.#.##', '#######', '#######', '.#####.', '..###..'],
  season: ['..###..', '..#.#..', '.#####.', '.#.#.#.', '.#####.', '.#####.', '.......'],
};
const DOT = ['.......', '.......', '..###..', '..###..', '..###..', '.......', '.......'];

// ------------------------------------------------------------------ the KitchenUI
export class KitchenUI {
  constructor(sc) {
    this.sc = sc;
    this.game = sc.game;
    this.st = sc.game.state;
    this.ray = new THREE.Raycaster();
    this.root = new THREE.Group();
    sc.scene.add(this.root);
    sc.scene.add(sc.camera); // (the ticket, the gauges and the sign ride on the camera)
    this.hud = new THREE.Group();
    sc.camera.add(this.hud);
    this.widgets = [];
    this.t = 0;
    // the cupboard and its shelves
    this.cup = voxMesh(cupboardGeo(), CV);
    this.cup.position.set(CUP_X - (CW * CV) / 2, CUP_Y, WALL_Z + 0.005);
    this.root.add(this.cup);
    this.slots = [];
    this.page = 0;
    // the bell
    this.bell = voxMesh(bellGeo(), 0.0095);
    this.bell.position.set(-0.56, 0, -0.9); // on the counter between the cupboard and the board, under the order tag
    this.root.add(this.bell);
    this.bellT = 0;
    // the tag over the board, the hover tag
    this.match = new THREE.Group();
    this.match.position.set(-0.56, 0.36, WALL_Z + 0.09);
    this.root.add(this.match);
    this.label = new THREE.Group();
    this.root.add(this.label);
    // the sign
    this.sign = new THREE.Group();
    this.hud.add(this.sign);
    this.signWord = '';
    this.mode = 'idle';
  }

  destroy() {
    this.root.removeFromParent();
    this.hud.removeFromParent();
    this.clearSlots();
    this.clearWidgets();
    this.dropTicket();
  }

  // ---------------------------------------------------------------- camera-space placement
  /** Place a camera-riding object: ax, ay in -1..1 of the view (at distance d m). */
  pin(obj, ax, ay, d = 0.3) {
    const cam = this.sc.camera;
    const hh = d * Math.tan((cam.fov * Math.PI) / 360), hw = hh * cam.aspect;
    obj.position.set(ax * hw, ay * hh, -d);
  }

  setSign(word) {
    if (word === this.signWord) return;
    this.signWord = word;
    this.sign.clear();
    if (word) this.sign.add(voxMesh(signGeo(word), 0.0011, { outline: false }));
  }

  // ---------------------------------------------------------------- the pantry
  openPantry(opts) {
    this.opts = opts;
    this.sel = opts.selected.slice();
    this.mode = 'pantry';
    this.setSign('HOME');
    this.signAction = opts.onLeave;
    this.pantryRender();
    this.syncMatch();
  }

  closeSide() { if (this.mode === 'pantry') this.mode = 'idle'; this.showLabel(null); this.match.clear(); }

  items() {
    const order = { plant: 0, critter: 1, ingredient: 2, mineral: 3 };
    const out = [];
    for (const g of pantryItems(this.st, (it) => it && isCookable(it.id))) if (g.n > 0) out.push({ id: g.id, n: g.n });
    out.sort((a, b) => (order[ITEMS[a.id]?.cat] ?? 4) - (order[ITEMS[b.id]?.cat] ?? 4) || String(ITEMS[a.id]?.name).localeCompare(String(ITEMS[b.id]?.name)));
    return out;
  }

  clearSlots() {
    for (const s of this.slots) { s.root.removeFromParent(); s.obj.userData.mesh.material.dispose(); }
    this.slots = [];
  }

  /** (Re)stock the shelves from the pantry. */
  pantryRender() {
    this.clearSlots();
    const list = this.items();
    const per = PER_ROW * SHELF_Y.length;
    this.pages = Math.max(1, Math.ceil(list.length / per));
    this.page = Math.min(this.page, this.pages - 1);
    const x0 = CUP_X - (CW * CV) / 2 + 2 * CV, slotW = ((CW - 4) * CV) / PER_ROW;
    list.slice(this.page * per, this.page * per + per).forEach((it, i) => {
      const row = Math.floor(i / PER_ROW), col = i % PER_ROW;
      const root = new THREE.Group();
      root.position.set(x0 + (col + 0.5) * slotW, CUP_Y + SHELF_Y[SHELF_Y.length - 1 - row] * CV, WALL_Z + 0.15);
      const obj = itemObject(it.id, 0.21, { unique: true });
      obj.rotation.y = -0.3 + (i % 3) * 0.25;
      root.add(obj);
      // (a box round the slot to point at: small things are hard to hit)
      if (!this.hitGeo) { this.hitGeo = new THREE.BoxGeometry(slotW * 0.92, 0.3, 0.24); this.hitMat = new THREE.MeshBasicMaterial({ visible: false }); }
      const hit = new THREE.Mesh(this.hitGeo, this.hitMat);
      hit.position.set(0, 0.15, 0);
      root.add(hit);
      const left = it.n - (this.sel?.includes(it.id) ? 1 : 0);
      const slate = voxCount(left, left, 0.0045);
      slate.position.set(0, -0.022, (CD * CV) - 0.14 + 0.004);
      root.add(slate);
      this.root.add(root);
      this.slots.push({ id: it.id, n: it.n, left, root, obj, hit, base: obj.rotation.y, lift: 0 });
    });
    // more than the shelves hold: a chalked arrow on the cupboard's side turns the page
    if (this.pageArrow) this.pageArrow.removeFromParent();
    this.pageArrow = null;
    if (this.pages > 1) {
      this.pageArrow = voxMesh(signGeo('MORE'), 0.0035);
      this.pageArrow.position.set(CUP_X + (CW * CV) / 2 + 0.14, CUP_Y + 0.5, WALL_Z + 0.2);
      this.root.add(this.pageArrow);
    }
  }

  syncMatch() {
    const ids = this.sel || [];
    this.match.clear();
    let a = 'Pick up to 4', b = null;
    if (ids.length) {
      const r = findRecipe(Object.fromEntries(ids.map((id) => [id, 1])));
      const known = r && this.st.data.recipes[r.dish] !== undefined;
      if (known) { a = DISHES[r.dish].name; b = 'Best: ' + gradeOf(this.st.data.recipes[r.dish]).g; }
      else {
        a = 'New dish?';
        const near = !r && ids.length < MAX_INGS ? closeRecipe(ids, (d) => this.st.data.recipes[d] !== undefined) : null;
        if (near) b = 'One more thing...';
      }
    }
    this.match.add(voxLabel(a, b, 0.005));
  }

  showLabel(at, name = null, why = null) {
    const key = at ? name + '|' + why : '';
    if (key !== this.labelKey) {
      this.labelKey = key;
      this.label.clear();
      if (at) this.label.add(voxLabel(name, why, this.mode === 'pantry' ? 0.0055 : 0.0036));
    }
    this.label.visible = !!at;
    if (at) { this.label.position.copy(at); this.label.quaternion.copy(this.sc.camera.quaternion); }
  }

  toggle(id) {
    const sel = this.sel;
    const i = sel.indexOf(id);
    if (i >= 0) sel.splice(i, 1);
    else if (sel.length >= MAX_INGS) { this.game.audio.play('ui_error'); return; }
    else sel.push(id);
    this.game.audio.play(i >= 0 ? 'remove' : 'pickup', { vol: 0.6 });
    this.opts.onChange(sel.slice());
    this.pantryRender();
    this.syncMatch();
  }

  ring() {
    this.bellT = 0.45;
    this.game.audio.play('bell', { vol: 0.6 });
  }

  // ---------------------------------------------------------------- pointing and clicking
  hits(objs) {
    const m = this.game.input.mouse;
    this.ray.setFromCamera({ x: m.nx, y: m.ny }, this.sc.camera);
    const h = this.ray.intersectObjects(objs, true);
    return h[0] || null;
  }

  owner(hit, list) {
    let o = hit?.object;
    while (o) { const f = list.find((x) => x.o === o); if (f) return f; o = o.parent; }
    return null;
  }

  update(dt) {
    this.t += dt;
    const sc = this.sc, inp = this.game.input;
    this.pin(this.sign, 0.86, 0.84);
    this.sign.rotation.z = Math.sin(this.t * 1.3) * 0.03;
    if (this.ticket) this.pin(this.ticket, -0.8, 0.74);
    for (const w of this.widgets) w.place?.();
    // the bell rings (its dome jumps)
    if (this.bellT > 0) { this.bellT = Math.max(0, this.bellT - dt); this.bell.position.y = Math.abs(Math.sin(this.bellT * 40)) * this.bellT * 0.02; }
    const busy = this.game.ui.isPanelOpen() || sc.leaving;
    const targets = [{ o: this.sign, kind: 'sign' }];
    if (this.mode === 'pantry') {
      for (const s of this.slots) if (s.left > 0) targets.push({ o: s.hit, kind: 'slot', s });
      for (const p of sc.previews) targets.push({ o: p.mesh, kind: 'prev', id: p.id });
      targets.push({ o: this.bell, kind: 'bell' });
      if (this.pageArrow) targets.push({ o: this.pageArrow, kind: 'page' });
    } else if (this.mode === 'result') {
      if (sc.dishModel && !this.eating) targets.push({ o: sc.dishModel, kind: 'eat' });
      targets.push({ o: this.bell, kind: 'bell' });
    }
    const h = busy ? null : this.owner(this.hits(targets.map((x) => x.o)), targets);
    this.hover = h;
    for (const s of this.slots) {
      const on = h?.s === s;
      s.lift += ((on ? 1 : 0) - s.lift) * Math.min(1, dt * 10);
      s.obj.position.y = s.lift * 0.03;
      s.obj.rotation.y = s.base + s.lift * Math.sin(this.t * 3) * 0.4;
      s.obj.visible = s.left > 0;
      const g = s.lift * 0.25;
      s.obj.userData.mesh.material.emissive.setRGB(g, g * 0.75, g * 0.4);
    }
    this.sign.scale.setScalar(h?.kind === 'sign' ? 1.12 : 1);
    this.bell.scale.setScalar(0.0095 * (h?.kind === 'bell' ? 1.1 : 1));
    // the hover tag
    if (h?.kind === 'slot') {
      const it = ITEMS[h.s.id];
      this.showLabel(h.s.root.position.clone().add(new THREE.Vector3(0, 0.24, 0.08)), it?.name || h.s.id, null);
    } else if (h?.kind === 'prev') this.showLabel(h.o.position.clone().add(new THREE.Vector3(0, 0.2, 0)), ITEMS[h.id]?.name || h.id, 'Put back');
    else if (h?.kind === 'bell') this.showLabel(this.bell.position.clone().add(new THREE.Vector3(0, 0.2, 0)), this.mode === 'result' ? 'Cook again' : 'Cook!', this.mode === 'pantry' && !this.sel?.length ? 'Pick something' : null);
    else if (h?.kind === 'eat') this.showLabel(sc.dishModel.position.clone().add(new THREE.Vector3(0, 0.3, 0)), 'Eat it', null);
    else this.showLabel(null);
    if (busy || !inp.mousePressed(0) || !h) return;
    if (h.kind === 'sign') { this.game.audio.play('creak', { vol: 0.4 }); this.signAction?.(); }
    else if (h.kind === 'slot' || h.kind === 'prev') this.toggle(h.kind === 'slot' ? h.s.id : h.id);
    else if (h.kind === 'page') { this.page = (this.page + 1) % this.pages; this.game.audio.play('page'); this.pantryRender(); }
    else if (h.kind === 'bell') {
      if (this.mode === 'pantry') {
        if (!this.sel.length) { this.game.audio.play('ui_error'); this.bellT = 0.2; return; }
        this.ring();
        this.opts.onCook(this.sel.slice());
      } else { this.ring(); this.res?.onAgain(); }
    } else if (h.kind === 'eat') this.eat();
  }

  // ---------------------------------------------------------------- the order ticket
  dropTicket() { if (this.ticket) { this.ticket.removeFromParent(); this.ticket.children[0]?.geometry.dispose(); this.ticket = null; } }

  stepHud(dishLabel, steps, opts = {}) {
    this.mode = 'cook';
    this.tk = { dish: dishLabel, steps: steps.slice(), cur: -1, marks: [], timer: null };
    this.setSign(opts.onStop ? 'STOP' : '');
    this.signAction = opts.onStop || null;
    this.buildTicket();
  }

  buildTicket() {
    const tk = this.tk;
    if (!tk) return;
    this.dropTicket();
    const name = String(tk.dish).slice(0, 16), nw = textWidth(name);
    const W = Math.max(nw + 8, tk.steps.length * 11 + 6), H = tk.timer !== null ? 30 : 25;
    const v = new Vox(0, W, 0, H + 4, 0, 3);
    put(v, 0, W - 1, 0, H - 1, 0, 0, (x, y) => {
      if (y < 2 && h3(x, y, 9) < 0.35) return -1; // the torn foot
      return x === 0 || x === W - 1 || y === H - 1 ? 0xc8ae80 : mix(0xf0e2bc, 0xd8c498, h3(x, y, 1) * 0.5);
    });
    put(v, (W >> 1) - 3, (W >> 1) + 3, H - 2, H + 2, 1, 2, 0x8a8490); // the clip
    stampText(v, name, Math.round((W - nw) / 2), H - 4, 1, 1, 0x2a1820);
    tk.steps.forEach((k, i) => {
      const x0 = 4 + i * 11, y0 = H - 13;
      const mk = tk.marks[i];
      if (mk !== undefined) put(v, x0 - 1, x0 + 7, y0 - 7, y0 + 1, 1, 1, hex(gradeOf(mk).color || '#9af07a'));
      if (i === tk.cur) {
        put(v, x0 - 2, x0 + 8, y0 - 8, y0 + 2, 1, 1, (x, y) => (x === x0 - 2 || x === x0 + 8 || y === y0 - 8 || y === y0 + 2 ? 0xc82a1a : -1));
      }
      (STEP_G[k] || DOT).forEach((row, ry) => { for (let rx = 0; rx < 7; rx++) if (row[rx] === '#') v.set(x0 + rx, y0 - ry, 2, mk !== undefined ? 0x2a1820 : i === tk.cur ? 0x3a2418 : 0x8a7a68); });
    });
    if (tk.timer !== null) {
      const n = W - 8, k = Math.round(tk.timer * n);
      put(v, 4, 3 + n, 2, 3, 1, 1, (x) => (x - 4 < k ? (tk.timer < 0.25 ? 0xe85a3a : 0xe0b050) : 0x6a5a48));
    }
    const m = voxMesh(v.geometry(true, [0, H, 0]), 0.0011, { outline: false });
    this.ticket = new THREE.Group();
    this.ticket.add(m);
    this.ticket.rotation.z = 0.03;
    this.hud.add(this.ticket);
  }

  setStep(i) { if (this.tk) { this.tk.cur = i; this.buildTicket(); } }
  markStep(i, score) { if (this.tk) { this.tk.marks[i] = score; this.tk.cur = -1; this.buildTicket(); } }
  setDish(label) { if (this.tk) { this.tk.dish = label; this.buildTicket(); } }

  timer(frac) {
    if (!this.tk) return;
    const q = frac === null || frac === undefined ? null : Math.round(Math.max(0, Math.min(1, frac)) * 20) / 20;
    if (q === this.tk.timer) return;
    this.tk.timer = q;
    this.buildTicket();
  }

  /** The step's cue: a brief callout by the work (the lesson keeps quiet). */
  hint(html) {
    if (!html) return;
    const text = String(html).replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').slice(0, 30);
    this.game.ui.floatText(text, this.sc.camLook.clone().setY(0.2), { kind: 'info', color: '#f4efe6', size: 0.55, life: 2.2, stack: false });
  }

  clearHud() {
    this.tk = null;
    this.dropTicket();
    this.clearWidgets();
    this.setSign('');
    this.signAction = null;
  }

  title(word) { this.game.ui.floatText(String(word).toUpperCase(), this.sc.camLook.clone().setY(0.38), { kind: 'info', color: '#fff4d8', size: 1.05, life: 1.1 }); }

  feedback(score) { return score >= 90 ? 'perfect' : score >= 75 ? 'great' : score >= 50 ? 'good' : 'oops'; }

  // ---------------------------------------------------------------- gauges
  clearWidgets() {
    for (const w of this.widgets) { w.obj.removeFromParent(); w.dispose?.(); }
    this.widgets = [];
  }

  addWidget(node) { node?.remove?.(); return node; } // (no DOM widgets: the roll step's lane keeps its own 3D)

  /** A glass tube on a plank at the right: {set(v, color), zone(lo, hi), mark(v | null)}. */
  gauge({ label = '', top = '', zone = null } = {}) {
    const TW = 26, TH = 62, T0 = 6, TN = 44, VS = 0.0019;
    const obj = new THREE.Group();
    let plank = null;
    const build = (z) => {
      if (plank) { plank.removeFromParent(); plank.geometry.dispose(); }
      const v = new Vox(0, TW, 0, TH, 0, 3);
      put(v, 0, TW - 1, 0, TH - 1, 0, 0, (x, y, zz) => (x === 0 || y === 0 || x === TW - 1 || y === TH - 1 ? 0x4a2a18 : wood(x, y, zz, 0x8a5a32)));
      put(v, 9, 16, T0 - 1, T0 + TN, 1, 1, (x, y) => (x === 9 || x === 16 || y === T0 - 1 || y === T0 + TN ? 0xd0e8f0 : 0x1c2228)); // the glass
      put(v, 10, 15, T0 - 3, T0 - 1, 1, 2, 0xd8a838); // the brass foot
      if (z) for (let y = T0 + Math.round(z[0] * TN); y < T0 + Math.round(z[1] * TN); y++) { v.set(7, y, 1, 0xffd04a); v.set(18, y, 1, 0xffd04a); }
      for (let y = T0; y < T0 + TN; y += 4) v.set(17, y, 1, 0x2a1820);
      if (top) stampText(v, top.replace(/[^A-Za-z0-9!? ]/g, '').slice(0, 4), 2, TH - 3, 1, 1, 0xf4e8c8);
      if (label) stampText(v, label.slice(0, 4), 2, 9, 1, 1, 0xf4e8c8);
      plank = voxMesh(v.geometry(true, [TW / 2, TH / 2, 0]), VS, { outline: false });
      obj.add(plank);
    };
    build(zone);
    const fillMat = new THREE.MeshBasicMaterial({ color: 0x9af07a });
    const fill = new THREE.Mesh(new THREE.BoxGeometry(6 * VS, 1, VS), fillMat);
    obj.add(fill);
    const mark = voxMesh(cached('ck-gauge-mark', () => { const v = new Vox(0, 4, -2, 3, 0, 2); for (let x = 0; x < 3; x++) put(v, x, x, -(2 - x), 2 - x, 0, 1, x === 2 ? 0xfff0b0 : 0xd8a838); return v.geometry(true, [0, 0, 0]); }), VS, { outline: false });
    mark.visible = false;
    obj.add(mark);
    this.hud.add(obj);
    const y0 = (T0 - TH / 2) * VS;
    const w = {
      obj, node: { remove() {} }, btn: null,
      place: () => this.pin(obj, 0.82, -0.05),
      set(val, color) {
        const k = Math.max(0.002, Math.min(1, val));
        fill.scale.y = k * TN * VS;
        fill.position.set(0, y0 + (k * TN * VS) / 2, 1.6 * VS);
        if (color) fillMat.color.setHex(hex(color));
      },
      zone(lo, hi) { build([lo, hi]); },
      mark(val) { mark.visible = val !== null; if (val !== null) mark.position.set(-11 * VS, y0 + Math.max(0, Math.min(1, val)) * TN * VS, 1.5 * VS); },
      dispose() { plank?.geometry.dispose(); fill.geometry.dispose(); fillMat.dispose(); },
    };
    w.set(0);
    w.place();
    this.widgets.push(w);
    return w;
  }

  /** The doneness bar under the pan: raw → golden → burnt, the window gilt, a spoon pointer. */
  hbar({ win = [0.55, 0.8] } = {}) {
    const N = 80, VS = 0.0015, W = N + 6, H = 16;
    const obj = new THREE.Group();
    let plank = null, sideM = null;
    const col = (d) => (d < 0.5 ? mix(0xf0e0b8, 0xf0c060, d * 2) : d < 0.9 ? mix(0xf0c060, 0xb0601e, (d - 0.5) / 0.4) : mix(0xb0601e, 0x2a1810, Math.min(1, (d - 0.9) / 0.35)));
    const build = (a, b) => {
      if (plank) { plank.removeFromParent(); plank.geometry.dispose(); }
      const v = new Vox(0, W, 0, H, 0, 3);
      put(v, 0, W - 1, 0, H - 1, 0, 0, (x, y, z) => (x === 0 || y === 0 || x === W - 1 || y === H - 1 ? 0x4a2a18 : wood(x, y, z, 0x7a4a2a)));
      for (let i = 0; i < N; i++) {
        const d = ((i + 0.5) / N) * 1.25;
        put(v, i + 3, i + 3, 4, 10, 1, 1, col(d));
        if (d >= a && d <= b) { v.set(i + 3, 3, 2, 0xffd04a); v.set(i + 3, 11, 2, 0xffd04a); }
      }
      plank = voxMesh(v.geometry(true, [W / 2, H / 2, 0]), VS, { outline: false });
      obj.add(plank);
    };
    build(win[0], win[1]);
    const spoon = voxMesh(cached('ck-spoon', () => { const v = new Vox(-2, 3, 0, 10, 0, 2); put(v, 0, 0, 3, 9, 0, 0, 0x8a5a32); put(v, -1, 1, 0, 2, 0, 1, 0xd8d0c8); return v.geometry(true, [0.5, 0, 0]); }), VS * 1.4, { outline: false });
    spoon.position.y = 4 * VS;
    spoon.position.z = 2.5 * VS;
    obj.add(spoon);
    this.hud.add(obj);
    const w = {
      obj, node: { remove() {} },
      place: () => this.pin(obj, 0, 0.6),
      set(val) { spoon.position.x = (Math.max(0, Math.min(1.25, val)) / 1.25 - 0.5) * N * VS; },
      setWin(a, b) { build(a, b); },
      side(t) {
        if (sideM) { sideM.removeFromParent(); }
        const txt = String(t).replace('✓', 'OK');
        sideM = voxMesh(cached('ck-side|' + txt, () => { const tw = textWidth(txt), v = new Vox(0, tw + 4, 0, 11, 0, 2); put(v, 0, tw + 3, 0, 10, 0, 0, 0x4a2a18); stampText(v, txt, 2, 8, 1, 1, 0xf4e8c8); return v.geometry(true, [0, 5, 0]); }), VS, { outline: false });
        sideM.position.set((W / 2 + 2) * VS, 0, 0);
        obj.add(sideM);
      },
      flips() {},
      dispose() { plank?.geometry.dispose(); },
    };
    w.side('1/2');
    w.place();
    this.widgets.push(w);
    return w;
  }

  /** Kneading's rhythm lane (not in the quick recipes: a quiet stand-in). */
  lane() { return { node: { remove() {}, clientWidth: 400 }, hit: { offsetLeft: 0 }, draw() {}, flash() {} }; }

  // ---------------------------------------------------------------- the result
  /** r: {dish, score, isNew, made, line, buffSecs, onEat, onAgain, onDone} */
  openResult(r) {
    this.res = r;
    this.mode = 'result';
    this.eating = false;
    this.setSign('HOME');
    this.signAction = r.onDone;
    const g = gradeOf(r.score);
    const W = 46, H = 40;
    const v = new Vox(0, W, 0, H + 10, 0, 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const cut = y > H - 8 && Math.abs(x + 0.5 - W / 2) > W / 2 - (H - y) * 1.6;
      if (cut) continue;
      const edge = x === 0 || x === W - 1 || y === 0;
      put(v, x, x, y, y, 0, 1, mix(0xc8962e, edge ? 0x5a3410 : x - y < -14 ? 0xfff0b0 : 0x8a5a1a, edge ? 0.5 : 0.15 + 0.12 * h3(x, y, 3)));
    }
    put(v, 21, 24, H - 6, H - 3, 0, 1, -1);
    put(v, 22, 23, H - 3, H + 9, 0, 0, 0x3a2418);
    const word = g.g.toUpperCase(), ww = textWidth(word);
    stampText(v, word, Math.round((W - ww) / 2), H - 10, 2, 3, mix(hex(g.color || '#ffe066'), 0x1c1024, 0.3));
    const sc = `${r.score}`, sw = textWidth(sc);
    stampText(v, sc, Math.round((W - sw) / 2), H - 20, 2, 2, 0x2a1820);
    const stars = Math.max(1, Math.min(5, Math.ceil(r.score / 20)));
    const STAR = ['..#..', '.###.', '#####', '.#.#.'];
    for (let i = 0; i < 5; i++) STAR.forEach((row, ry) => { for (let rx = 0; rx < 5; rx++) if (row[rx] === '#') v.set(8 + i * 6 + rx, 9 - ry, 2, i < stars ? 0xfff07a : 0x5a3a1a); });
    if (r.isNew) { put(v, 0, 18, 2, 10, 2, 2, 0xc82a1a); stampText(v, 'NEW', 1, 9, 3, 3, 0xffffff); }
    if (r.made > 1) stampText(v, 'X2', W - 12, 9, 3, 3, 0xfff07a);
    this.dropResult();
    this.resTag = voxMesh(v.geometry(true, [W / 2, H / 2, 0]), 0.0062);
    this.resTag.position.copy(SPOTS.plate).add(new THREE.Vector3(0.4, 0.27, 0.08));
    this.resTag.rotation.set(-0.25, -0.3, 0.06);
    this.root.add(this.resTag);
    if (r.line) this.game.ui.floatText(r.line, SPOTS.plate.clone().setY(0.5), { kind: 'info', color: '#f4efe6', size: 0.5, life: 3.2, stack: false });
    this.game.audio.play('bell', { vol: 0.4 });
  }

  dropResult() { if (this.resTag) { this.resTag.removeFromParent(); this.resTag.geometry.dispose(); this.resTag = null; } }

  /** Three bites, crumbs off each, then the meal's good done (game.eat). */
  eat() {
    const sc = this.sc, m = sc.dishModel, r = this.res;
    if (!m || this.eating) return;
    this.eating = true;
    const s0 = m.scale.x;
    const at = m.position.clone().setY(0.18);
    let bite = 0;
    const one = () => {
      bite++;
      this.game.audio.play('chomp', { vol: 0.8 });
      chipBurst(sc.scene, at, { n: 12, colors: [0xf0d8a0, 0xd8a060, 0xa86a3a], size: 0.016, speed: 0.6 });
      const from = m.scale.x, to = s0 * (1 - bite / 3);
      sc.tween(0.22, (k) => m.scale.setScalar(Math.max(0.001, from + (to - from) * k)), () => {
        if (bite < 3) setTimeout(one, 220);
        else { m.visible = false; this.game.audio.play('gulp'); r?.onEat?.(); this.game.ui.floatText('Yum!', at.clone().setY(0.35), { kind: 'good', color: '#9af07a', size: 0.9, life: 1.4 }); }
      });
    };
    one();
  }

  // the scene calls this when the result is put away (cook again / leave)
  closeResult() { this.dropResult(); this.mode = 'idle'; }
}
