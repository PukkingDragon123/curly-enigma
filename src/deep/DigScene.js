// First-person mining in the 3D underground. The mole tunnels out of the burrow walls, digs plates
// of rock that fly out as chunks, frees ore, follows the radar toward Deep Town, finds lift
// stations, and walks back into the burrow through its own tunnels.
import * as THREE from 'three';
import { Scene } from '../core/Scene.js';
import { DeepWorld } from './World.js';
import { TerrainView } from './Terrain.js';
import { ChunkPool } from './ChunkPool.js';
import { FPSPlayer } from './Player.js';
import { Digger, breakable, plateOf, plateScale } from './Dig.js';
import { Debris } from './Debris.js'; // (wave 14) chunky voxel bits knocked out of the face
import { MoleShadow } from './MoleShadow.js'; // (wave 14) the mole's shape on the floor (its crawl, its paws)
import { isBuilt } from './build/blocks.js';
import { Cracks } from './Cracks.js'; // cracks on rock that took a blow but hasn't given yet
import { Bodies } from './Bodies.js';
import { Particles } from './Particles.js';
import { Ores } from './Ores.js';
import { openLiftPanel, discoverLift, liftState, rideTo, unlockLift, liftUnlocked, placeLift } from '../fps/lifts.js';
import { makeTerrainUniforms, MAX_LIGHTS } from './TerrainMaterial.js';
import { mouthBox, zoneAt, ZONE_DEPTHS, biomeAt, BIOMES, caveDensity } from './Generator.js';
import { VOX, M, MAT, ORE_BASE, voxelColor } from './materials.js';
import { h3 } from './noise.js';
import { roomSize } from '../iso/homeLayout.js';
import { ITEMS, sellPrice, HARD_ROCK_TIER, pickForTier } from '../data/items.js';
import * as EngineFx from '../core/Engine.js';
import { ZONES } from '../data/zones.js';
import { ORES } from '../data/ores.js';
import { PICK_LADDER } from '../data/way.js';
import { Wardens } from './Wardens.js';
import { iconURL } from '../gfx/PixelArt.js';
import { iconURL as flatIcon } from '../gfx/PixelArt.js';
import { itemVox } from '../ui/itemVox.js';
import { VoxelGrid, meshGridGreedy } from '../gfx/Voxel.js';
import { clamp, rand, chance, hexToRgb, formatGoldFull, hashStr } from '../core/util.js';
import { DSPR } from '../ui/deepArt.js';
import { Build } from './Build.js'; // building part: blocks, ladders, torches, doors, chests; tools that break them
import { FloorRun } from './floors/FloorRun.js'; // (wave 22) the mine's floors: rooms, loot, the way down
import { floorSeed } from './floors/layout.js';
import { liftFloor, floorZone, floorName, layerName, FLOOR_MAX } from '../data/floors.js';
import { wardenBeaten } from '../data/way.js';

import { TOOL_KINDS, HOTBAR_N, hotbarOf, heldItem, hotStack } from '../core/hotbar.js';
import { startEating, glowLayer } from '../cooking/eating.js'; // (wave 16) the first-person bite sequence
import { Harvest } from './veg/harvest.js'; // (wave 16) pluck plants, mine salt, rob honeycomb
import { CamFeel } from '../fps/feel.js'; // head bob on the footsteps, sprint FOV kick
// the build slot (slot 7) puts up what Build.js says: blocks on a 0.5 m grid, ladders, torches, doors…
const REACH = 2.3;
// (wave 14) how a blow feels, by what it lands on: camera kick, hit-stop on a crack (stop) and on a
// break (brk), shake on a break, swing cadence (× the pick's rate: soft ground goes quicker), the
// wind-up (s, until the point lands) and its weight (the paw's anticipation), the break pop
const FEEL = {
  dirt: { kick: 0.55, stop: 0.03, brk: 0.05, shake: 0.08, cad: 0.86, wind: 0.12, w: 0.85, pop: 0.8 },
  clay: { kick: 0.5, stop: 0.035, brk: 0.055, shake: 0.08, cad: 0.9, wind: 0.125, w: 0.9, pop: 0.75 },
  sand: { kick: 0.4, stop: 0.02, brk: 0.04, shake: 0.05, cad: 0.8, wind: 0.115, w: 0.8, pop: 0.6 },
  wood: { kick: 0.7, stop: 0.035, brk: 0.055, shake: 0.09, cad: 0.95, wind: 0.13, w: 0.95, pop: 0.8 },
  stone: { kick: 1, stop: 0.045, brk: 0.075, shake: 0.17, cad: 1, wind: 0.14, w: 1, pop: 1 },
  hard: { kick: 1.25, stop: 0.055, brk: 0.085, shake: 0.22, cad: 1.08, wind: 0.15, w: 1.18, pop: 1.15 },
  crystal: { kick: 0.9, stop: 0.05, brk: 0.08, shake: 0.15, cad: 1, wind: 0.14, w: 1.05, pop: 1.1 },
  ore: { kick: 1.1, stop: 0.06, brk: 0.08, shake: 0.12, cad: 1.05, wind: 0.145, w: 1.1, pop: 1 },
};
/** FEEL key of a material (by how it breaks). */
function feelKey(m) {
  if (m >= ORE_BASE) return 'ore';
  const d = MAT[m];
  if (!d) return 'stone';
  const b = d.brk;
  if (b === 'shatter') return 'crystal';
  if (b === 'peel') return 'clay';
  if (b === 'trickle') return 'sand';
  if (b === 'crumble') return 'dirt';
  if (b === 'splinter') return 'wood';
  return d.hs === 'hard' || d.hp >= 3 ? 'hard' : 'stone';
}
/** Debris kind for a FEEL key. */
const DEB = { dirt: 'dirt', clay: 'clay', sand: 'sand', wood: 'wood', stone: 'stone', hard: 'hard', crystal: 'crystal', ore: 'ore' };
const vmModules = import.meta.glob('../fps/ViewModel.js');
// optional systems, built separately (see docs/DEEP.md): fantasy enemies, flowing fluids
const extModules = import.meta.glob(['./Enemies.js', './Fluids.js', './Props.js', './Clumps.js', './FirstDig.js', './Explosives.js', './Ruins.js', './Traders.js', './Vegetation.js']);
const col01 = (hex) => { const c = hexToRgb(hex); return [c.r / 255, c.g / 255, c.b / 255]; };

export default class DigScene extends Scene {
  async enter(params = {}) {
    const g = this.game, st = g.state;
    this.state = st;
    this.audio = g.audio;
    this.hud = 'deep';
    this.allowMenus = true;
    this.post = { outline: true, vignette: 0.5, outlineAlpha: 0.6 };
    const d = st.data;
    if (!d.deep) d.deep = { seed: 1 + Math.floor(Math.random() * 1e6), tunnels: [], stations: [] };
    const deep = this.deep = d.deep;
    deep.stations ||= [];
    deep.explored ||= {};
    const [W, D] = roomSize(d.home?.level || 0);
    this.W = W; this.D = D;
    // a tunnel mouth for the wall we came through (new ones are remembered)
    const from = params.from || 'home';
    const wall = params.wall || 'n', t = params.t !== undefined ? +params.t : W / 2;
    if (from === 'home' && !deep.tunnels.some((m) => m.wall === wall && Math.abs(m.t - t) < 0.9)) deep.tunnels.push({ wall, t });
    liftState(st);
    this.lastMouth = { wall, t };
    // (wave 22) the mine is floors now (floors/layout.js): a lift to the mine (or a drop from the floor
    // above) comes to a floor; only Old Star's lesson (and ?wild / params.wild) still opens the old caves
    const wild = params.wild || /[?&]wild=1/.test(location.search) || !st.flag('prologue');
    const floorN = params.floor ? clamp(+params.floor, 1, FLOOR_MAX) : !wild && (from === 'lift' || from === 'town') ? (liftFloor(params.lift) || 1) : null;
    this.floorN = floorN;
    const wopts = floorN ? { W, D, floor: floorN, sealed: true } : { W, D };
    if (floorN) {
      const fw = floorN === 10 ? 'clay' : floorN === 15 ? 'grotto' : null;
      wopts.sealed = !(fw && wardenBeaten(st, fw));
    }
    const wseed = floorN ? floorSeed(deep.seed, floorN, d.day || 1) : deep.seed;
    const wtunnels = floorN ? [] : deep.tunnels;
    // generate and mesh chunks (and prop models) in workers (?workers=0 keeps it all on the main
    // thread); they start first: one of them builds the plan and hands it over, so the main thread
    // doesn't build it too
    let pool = null;
    if (!/[?&]workers=0/.test(location.search)) {
      try { pool = new ChunkPool({ seed: wseed, opts: wopts, tunnels: wtunnels.map((m) => ({ wall: m.wall, t: m.t })) }); } catch (err) { pool = null; }
    }
    const plan0 = pool ? await pool.plan() : null;
    this.world = new DeepWorld({ ...wopts, seed: wseed, tunnels: wtunnels, plan: plan0 });
    // the radar's inked cells: a floor keeps its own (it's gone when you leave)
    this.explored = floorN ? {} : deep.explored;
    this.world.pool = pool;
    this.scene.background = new THREE.Color(0x030203);
    this.fov = g.gfx?.get('fov') ?? 74; // (the Field of view setting, src/core/graphics.js)
    this.feel = new CamFeel();
    this.camera = new THREE.PerspectiveCamera(this.fov, g.engine.width / g.engine.height, 0.03, 60);
    this.U = makeTerrainUniforms();
    this.terrain = new TerrainView(this.scene, this.world, this.U);
    this.bodies = new Bodies(this.scene, this.world, this.U);
    this.fx = new Particles(this.scene, this.world, this.U);
    this.fx.setPixelScale(g.engine.height, this.fov);
    this.bits = new Debris(this.scene, this.world, this.U);
    this.shadow = new MoleShadow(this.scene, this.world);
    this.digger = new Digger(this.world);
    this.ores = new Ores(this.world);
    // (wave 21, data/way.js) ore above the pick's tier won't come free
    this.ores.canTake = (ore) => (ore?.tier || 0) <= (this.state.equipped('pick')?.tier || 1);
    this.player = new FPSPlayer(this.world);
    this.player.assist = true; // (wave 14) duck into low tunnels, hop small ledges, slip round corners, never stay buried
    this.stakes = deep.stakes ||= [];
    this.slot = 0;
    this.trip = 0;
    this.tripValue = 0;
    this.tripItems = [];
    this.useT = 0;
    this.swing = null;
    this.drillHeat = 0;
    this.kick = new THREE.Vector3();
    this.kickV = new THREE.Vector3(); // the kick springs back (a touch past rest: bouncy)
    this.fovK = 0; this.fovV = 0; // a little zoom punch when rock gives (springs back)
    this.aimK = 0; // the target highlight's strength (eased)
    this.shakeAmp = 0;
    this.flags = {};
    this.toastCd = {};
    this.wish = { x: 0, z: 0 };
    // spawn
    const pl = this.player;
    // arriving by lift: step out of its cage (the open side faces +z)
    const liftId = from === 'lift' ? params.lift || 'L0' : from === 'town' ? 's' + clamp(+params.station || 0, 0, 5) : null;
    const lift = liftId && this.world.plan.lifts.find((l) => l.id === liftId);
    const FA = floorN && this.world.plan.floor.arrive;
    if (FA && !this.world.plan.lifts.length) {
      // down the rope ladder from the floor above
      pl.pos.set(FA.x, FA.y + 0.05, FA.z);
      pl.yaw = FA.yaw ?? Math.PI;
    } else if (floorN && this.world.plan.lifts.length) {
      const L = this.world.plan.lifts[0];
      pl.pos.set(L.x, L.y + 0.02, L.z);
      pl.yaw = Math.PI;
      this.lastLift = L;
    } else if (from === 'fall' && this.world.plan.prologue) {
      const P = this.world.plan.prologue;
      pl.pos.set(P.x, P.y + 0.05, P.z);
      pl.yaw = 0;
    } else if (lift) {
      pl.pos.set(lift.x, lift.y + 0.02, lift.z + (liftId[0] === 'L' ? 0 : 0));
      pl.yaw = Math.PI;
      this.lastLift = lift;
      discoverLift(st, { ...lift, unlocked: true });
      unlockLift(st, lift.id);
    } else {
      const b = mouthBox(this.world.plan, wall, t);
      pl.pos.set((b.x0 + b.x1) / 2 + b.dir[0] * 0.15, 0.01, (b.z0 + b.z1) / 2 + b.dir[2] * 0.15);
      pl.yaw = Math.atan2(-b.dir[0], -b.dir[2]);
    }
    this.spawnPos = pl.pos.clone();
    // test hooks (docs/DEEP.md)
    const plan = this.world.plan;
    this.debug = {
      /** Play a gathering minigame to the end headless (deep/gather: window.__gather.run). */
      gather: (id, o) => window.__gather?.run?.(id, o),
      biomeAt: (x, y, z) => biomeAt(plan, x, y, z),
      density: (x, y, z) => caveDensity(plan, x, y, z),
      /** an open spot with a floor (meters) where test(biome, depth, x, y, z) holds, or null (within r of (x, z): the mole, unless given) */
      find: (test, { r = 60, d0 = 4, d1 = 80, tries = 40000, seed = 1, x: cx = pl.pos.x, z: cz = pl.pos.z } = {}) => {
        let h = seed;
        const rnd = () => ((h = (h * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < tries; i++) {
          const x = cx + (rnd() * 2 - 1) * r, z = cz + (rnd() * 2 - 1) * r;
          let y = -(d0 + rnd() * (d1 - d0));
          if (caveDensity(plan, x, y, z) < 0.04) continue;
          let k = 0;
          while (k++ < 60 && caveDensity(plan, x, y - 0.1, z) > 0) y -= 0.1;
          if (k >= 60 || caveDensity(plan, x, y + 1.1, z) < 0.03) continue;
          if (test(biomeAt(plan, x, y + 0.5, z), -y, x, y, z)) return { x, y: y + 0.1, z };
        }
        return null;
      },
      teleport: (x, y, z, yaw = pl.yaw, pitch = 0) => { pl.pos.set(x, y, z); pl.vel.set(0, 0, 0); pl.yaw = yaw; pl.pitch = pitch; this.terrain.warm(x, y + 0.5, z, 2); },
    };
    await this.terrain.warmAsync(pl.pos.x, pl.pos.y + 0.5, pl.pos.z, 2);
    // first-person hands and tools (when the view model module is present)
    this.vm = null;
    const load = vmModules['../fps/ViewModel.js'];
    if (load) {
      try {
        const mod = await load();
        this.vm = new mod.ViewModel();
        this.vm.resize(g.engine.width / g.engine.height);
        if (this.vm.world) this.scene.add(this.vm.world); // the x-ray beam haze lives in the world
      } catch (e) { console.warn('view model failed', e); }
    }
    // enemies + fluids (optional modules; the scene runs without them)
    this.enemies = null;
    this.fluids = null;
    this.props = null;
    this.clumps = null;
    this.firstDig = null; // the mining lesson (FirstDig.js)
    this.explosives = null;
    this.ruins = null;
    this.traders = null;
    this.vegetation = null; // grass, ferns, roots, vines: textured cards that sway (Vegetation.js, optional)
    const ctx = { scene: this.scene, world: this.world, U: this.U, fx: this.fx, bodies: this.bodies, audio: this.audio, state: st, ui: g.ui, player: pl, plan: this.world.plan, scene3: this.scene, owner: this, params };
    for (const [path, Name, key] of [['./Enemies.js', 'Enemies', 'enemies'], ['./Fluids.js', 'Fluids', 'fluids'], ['./Props.js', 'Props', 'props'], ['./Clumps.js', 'Clumps', 'clumps'], ['./FirstDig.js', 'FirstDig', 'firstDig'], ['./Explosives.js', 'Explosives', 'explosives'], ['./Ruins.js', 'Ruins', 'ruins'], ['./Traders.js', 'Traders', 'traders'], ['./Vegetation.js', 'Vegetation', 'vegetation']]) {
      const load = extModules[path];
      if (!load) continue;
      try { const mod = await load(); this[key] = new mod[Name](ctx); } catch (e) { console.warn(Name + ' failed', e); }
    }
    // (wave 21) the wardens by the lift stops (Wardens.js)
    try { this.wardens = this.enemies ? new Wardens(this) : null; } catch (e) { console.warn('wardens failed', e); this.wardens = null; }
    // (wave 22) a floor: its rooms' things, the den, the way down (floors/FloorRun.js)
    this.floor = null;
    if (floorN) {
      if (this.enemies) this.enemies.floorMode = true;
      try { this.floor = new FloorRun(this); this.debug.floor = this.floor.debug; } catch (e) { console.warn('floor failed', e); this.floor = null; }
    }
    // (wave 16) every plant can be plucked, and salt, comb, nests, bushes, pods and roots grow among them
    this.harvest = null;
    // (no hitches when chunks load) every plant model's first variant is built in a worker now,
    // so meeting a new kind while walking doesn't build it mid-frame (src/deep/veg/plantWarm.js)
    if (this.vegetation) import('./veg/plantWarm.js').then((m) => m.warmPlants()).catch(() => {});
    if (this.vegetation) try { this.harvest = new Harvest(this); this.harvest.attach(this.vegetation); this.debug.harvest = this.harvest.debug; } catch (e) { console.warn('Harvest failed', e); this.harvest = null; }
    if (this.fluids || this.props) this.world.onChange = (vx, vy, vz, old, m) => { this.fluids?.onVoxel(vx, vy, vz, old, m); this.props?.onVoxel?.(vx, vy, vz, old, m); };
    this.bodies.hooks = {
      tick: (b, sp) => { if (chance(0.6)) this.audio.play('debris', { vol: clamp(sp / 8, 0.2, 0.7) }); if (sp > 3) this.fx.dust(b.pos.x, b.pos.y - b.r, b.pos.z, 2, [0.5, 0.42, 0.34], 0.05); },
      gone: (b) => this.fx.dust(b.pos.x, b.pos.y, b.pos.z, 3, [0.5, 0.42, 0.34], 0.06),
      collect: (b) => this.collect(b.pickup),
      // a find that won't fit waits on the floor
      canTake: (b) => {
        const id = b.pickup?.id;
        if (!id || !st.canAdd || this.whereTo(id)) return true;
        if (st.canAdd(id, 1)) this.tooHeavy(id); else this.bagFull(id);
        return false;
      },
    };
    this.updateHotbar();
    if (g.ui.setRadar) g.ui.setRadar((o) => this.radar(o), { heading: () => this.player.yaw });
    this.showBag();
    // the build module patches the terrain shader (the block look): before the shaders compile
    this.makeBuilder();
    await this.precompile();
    if (!st.flag('escaped') && !this.flags.hintRadar) {
      this.flags.hintRadar = true;
      setTimeout(() => { if (g.scene === this) this.say('radar', '<b>Deep Town</b> below', 'good', 99, DSPR.radarRing()); }, 2500);
    }
    this.music = 'mine';
  }

  /**
   * While the mine loads: compile the shaders of everything in it, plus the ones that only show up
   * later (debris, cracks, ore clumps), into the engine's scene target as the frame will, and draw
   * the crosshair's reticles (each toDataURL waits for the GPU), so the first blow, the first slab
   * and the first ore don't stall a frame.
   */
  async precompile() {
    const eng = this.game.engine, r = eng.renderer;
    if (!r?.compileAsync) return;
    try { for (const k of ['none', 'rock', 'ore', 'enemy', 'use']) DSPR.reticle(k); DSPR.tri('up'); DSPR.tri('down'); } catch (e) { /* art only */ }
    this.cracks ||= new Cracks(this.scene, this.world);
    const warm = new THREE.Group(), box = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    const mats = [this.bodies.mat, this.bodies.glowMat];
    try { const lit = this.clumps && (await extModules['./Clumps.js']?.())?.litMaterial; if (lit) mats.push(lit(this.U, {}), lit(this.U, { emissive: 0.5 })); } catch (e) { /* optional */ }
    for (const m of mats) { const me = new THREE.Mesh(box, m); me.layers.enable(EngineFx.LAYER_OUTLINE); me.frustumCulled = false; warm.add(me); }
    warm.position.copy(this.player.pos);
    this.scene.add(warm);
    const prev = r.getRenderTarget();
    try {
      r.setRenderTarget(eng.rtScene || null);
      const jobs = [r.compileAsync(this.scene, this.camera)];
      if (this.vm?.scene && this.vm.camera) jobs.push(r.compileAsync(this.vm.scene, this.vm.camera));
      r.setRenderTarget(prev);
      await Promise.race([Promise.all(jobs), new Promise((res) => setTimeout(res, 6000))]);
    } catch (e) { console.warn('precompile', e); }
    r.setRenderTarget(prev);
    this.scene.remove(warm);
    box.dispose();
    // (the clump look-alikes stay alive until exit: disposing them would free their programs)
    this.warmMats = mats.slice(2);
  }

  // ------------------------------------------------------------------ helpers
  say(key, html, kind = 'warn', cd = 4, icon) {
    if (this.toastCd[key] && this.time - this.toastCd[key] < cd) return;
    this.toastCd[key] = this.time;
    this.game.ui.toast(html, { kind, icon }); // (wave 18: system lines are short and lead with a picture)
  }
  isTouch() { return document.documentElement.classList.contains('is-touch'); }
  get slotName() { return hotbarOf(this.state)[this.slot] || 'none'; }
  toolItem(slot) {
    const st = this.state;
    if (slot === 'pick') return st.equipped('pick');
    if (slot === 'stake') return st.count('glow_stake') ? ITEMS.glow_stake : null;
    if (slot === 'food') return this.bestFood();
    if (slot === 'build') return this.builder?.item?.() || ITEMS.blk_ladder; // the selected block (Build.js)
    if (slot === 'dynamite') return this.bestBlast();
    return st.equipped(slot);
  }
  /** The strongest explosive in the bag (items with a blast radius). */
  bestBlast() {
    let best = heldItem(this.state, this.slot, 'dynamite'); // [inventory hook] the stack on the picked belt slot
    if (best) return best;
    for (const gr of this.state.inventory((it) => it && it.blast)) { const it = ITEMS[gr.id]; if (!best || it.blast > best.blast) best = it; }
    return best;
  }
  bestFood() {
    let best = heldItem(this.state, this.slot, 'food'); // [inventory hook] the stack on the picked belt slot
    if (best) return best;
    for (const gr of this.state.inventory((it) => it && (it.cat === 'food' || it.food))) {
      const it = ITEMS[gr.id];
      if (!best || (it.energy || it.food || 0) > (best.energy || best.food || 0)) best = it;
    }
    return best;
  }
  updateHotbar() {
    const st = this.state;
    const icons = { dynamite: ITEMS.dynamite ? 'dynamite' : 'glow_stake', pick: 'pick_rusty', chisel: 'chisel_basic', brush: 'brush_basic', drill: 'drill_steam', xray: 'xray_lamp', stake: 'glow_stake', food: 'grub_bar' };
    const bar = hotbarOf(st);
    if (this.slot >= HOTBAR_N) this.slot = 0;
    // the tools in the loops are 3D voxel stills (src/ui/itemVox.js), the flat icon until they're made
    itemVox.init(this.game);
    const iconURL = (id) => itemVox.src(id);
    const slots = bar.map((s, i) => {
      if (!s) return { icon: flatIcon('pick_rusty'), key: String(i + 1), label: 'Empty: put a tool here from the backpack', off: true, empty: true };
      const it = this.toolItem(s);
      const n = s === 'stake' ? st.count('glow_stake') : (s === 'food' || s === 'dynamite') && it ? st.count(it.id) : s === 'build' && it && this.builder && !this.builder.freeBuild() ? st.count(it.id) : undefined;
      const label = s === 'build' ? (this.builder?.label?.() || 'Build') : it ? it.name : '—';
      return { icon: iconURL(it ? it.id : icons[s]), key: String(i + 1), label, off: !it, n, meter: s === 'drill' && it ? this.drillHeat : undefined };
    });
    this.game.ui.setHotbar(slots, this.slot, (i) => this.selectSlot(i));
    const it = this.toolItem(this.slotName);
    if (this.vm) {
      const hand = this.builder?.handTool?.(this.slotName); // the block in the paw, or the axe / spade the dig slot picked
      // (wave 19) any other item in the slot is held up as its 3D model (src/fps/viewmodel/held.js)
      const s = !hand && !it && this.slotName !== 'build' ? hotStack(st, this.slot) : null;
      const heldKey = s && !s.tool ? (s.w ? `w.${s.w.type}.${s.w.metal}.${s.w.infusion || ''}` : ITEMS[s.id] ? s.id : null) : null;
      if (heldKey) this.vm.setTool('held', { item: heldKey });
      else this.vm.setTool(hand ? hand.kind : this.slotName === 'build' ? 'beam' : it ? this.slotName : 'none', hand ? hand.opts : { item: it?.id });
    }
  }
  selectSlot(i, dir = 0) {
    let n = (i + HOTBAR_N) % HOTBAR_N;
    // [unlock guard] a slot the tutorial hasn't given you yet (src/ui/Belt.js shown): a key does nothing, the wheel skips it
    const belt = this.game.ui.belt;
    if (belt?.shown && !belt.shown(n)) { if (!dir) return; for (let k = 0; k < HOTBAR_N && !belt.shown(n); k++) n = (n + dir + HOTBAR_N) % HOTBAR_N; if (!belt.shown(n)) return; }
    if (this.slot === n) { if (hotbarOf(this.state)[n] === 'build') this.cycleBuild(); return; }
    this.slot = n;
    this.eatSeq?.cancel();
    this.audio.play('ui_click', { pitch: 1.3 });
    this.updateHotbar();
  }
  energy(n) { if (n > 0) this.state.useEnergy((this.state.hasBuff('sturdy') ? n * 0.6 : n) * (this.game.daily?.cave.dig ?? 1) / (this.state.skill?.('stamina') || 1)); } // (wave 21) still-air days dig easier
  shake(a) { if (this.state.data.settings.shake) this.shakeAmp = Math.max(this.shakeAmp, a); }

  // ------------------------------------------------------------------ frame
  update(dt) {
    super.update(dt);
    const g = this.game, inp = g.input, pl = this.player, st = this.state;
    this.U.time.value = this.time;
    const busy = this.leaving || g.ui.isPanelOpen() || !!this.gather; // a 3D gathering close-up has the paws
    // look
    let look = inp.takeLook();
    if (this.clumps?.filterLook) look = this.clumps.filterLook(look) ?? look; // turning a held clump
    if (!busy) pl.look(look.dx, look.dy, this.isTouch() ? 0.0055 : 0.0026);
    if (!busy && inp.mousePressed(0) && !inp.pointerLocked && !this.isTouch()) { inp.lockPointer(); inp.mouse.pressed[0] = false; }
    // tools
    if (!busy) {
      for (let k = 0; k < HOTBAR_N; k++) if (inp.pressed('Digit' + (k + 1))) this.selectSlot(k);
      if (inp.mouse.wheel) this.selectSlot(this.slot + Math.sign(inp.mouse.wheel), Math.sign(inp.mouse.wheel));
      if (inp.pressed('KeyQ')) this.eatBest();
      if (inp.pressed('KeyR') && this.slotName === 'build') this.cycleBuild();
      if (inp.pressed('KeyE')) this.interact();
    }
    // block: hold mouse 2 or F (touch: the block button holds F); not while turning a held clump
    const blockIn = !busy && !this.clumps?.held && (inp.isDown('KeyF') || (inp.mouseDown(2) && !this.isTouch()));
    if (blockIn && !this.blocking) this.blockT = 0;
    this.blocking = blockIn;
    this.blockT = blockIn ? (this.blockT || 0) + dt : 0;
    this.vm?.block?.(blockIn);
    // move
    const mv = { x: inp.axisX(), y: inp.axisY() };
    // where the mole is trying to go (world xz), even when a wall stops it
    const sy = Math.sin(pl.yaw), cy = Math.cos(pl.yaw);
    this.wish = busy ? { x: 0, z: 0 } : { x: -sy * mv.y + cy * mv.x, z: -cy * mv.y - sy * mv.x };
    const exhausted = st.energy < 8;
    const load = this.weigh(dt);
    const running = inp.isDown('ShiftLeft', 'ShiftRight') && !exhausted && load.run;
    const ev = pl.step(dt, mv, { jump: inp.pressed('Space'), jumpHeld: inp.isDown('Space'), run: inp.isDown('ShiftLeft', 'ShiftRight') && !exhausted && load.run, crouch: inp.isDown('KeyC'), jumpMul: (st.hasBuff('bouncy') ? 1.35 : 1) * load.jump, frozen: busy, speedMul: (exhausted ? 0.6 : 1) * (st.skill?.('speed') || 1) * (this.blocking ? 0.55 : 1) * load.speed });
    // props are solid (crystal clusters, mushrooms, fossils, stalagmites): walk round them (a push
    // that would shove the mole into the rock is undone, back to where it stood: it never gets
    // wedged in a wall)
    {
      const ox = pl.pos.x, oz = pl.pos.z;
      if (this.props?.collide(pl.pos, 0.26, 0.85) && pl.hitsAt(pl.pos.x, pl.pos.y, pl.pos.z)) { pl.pos.x = ox; pl.pos.z = oz; }
    }
    if (ev.hop) { this.audio.play('jump', { vol: 0.12, pitch: 1.25 }); this.energy(0.05); }
    if (!busy && (mv.x || mv.y) && pl.grounded && !exhausted && load.run && inp.isDown('ShiftLeft', 'ShiftRight')) this.energy(1.4 * dt); // [stamina hook] sprinting tires
    // hauling a heavy pack is hard work
    if (load.r > 1 && !busy && (mv.x || mv.y) && pl.grounded) this.energy(dt * 0.3 * Math.min(2, load.r - 1));
    if (ev.landed > 8) this.enemies?.noise?.(pl.pos.x, pl.pos.y, pl.pos.z, 3, 'land');
    if (ev.landed) { this.audio.play('land', { hard: ev.landed > 8 }); this.fx.dust(pl.pos.x, pl.pos.y + 0.05, pl.pos.z, Math.min(10, ev.landed | 0), [0.5, 0.42, 0.34], 0.2); }
    if (ev.fallDamage) this.hurt(Math.round(ev.fallDamage), 'fall');
    if (ev.jump) this.energy(0.2);
    if (ev.splash && !this.fluids) { this.audio.play('splash'); this.fx.splash(pl.pos.x, pl.pos.y + 0.4, pl.pos.z, 1.2); } // Fluids splashes on its own
    if (pl.climbing) { if (!pl.onLadder) this.energy(0.9 * dt); if (chance(dt * 5)) this.audio.play('climb'); }
    // the deep zones wear you down a little: frost in the Frost Vault, heat in the Magma Deep
    {
      const z = this.zone || 1;
      if (z === 5 && !st.protects('cold')) { st.useEnergy(0.22 * dt * (st.hasBuff('warm') ? 0.3 : 1)); if (!st.hasBuff('warm')) this.say('cold', '<b>Cold!</b> Eat warm', 'warn', 120); }
      else if (z === 4 && !st.protects('heat')) { st.useEnergy(0.18 * dt * (st.hasBuff('cool') ? 0.4 : 1)); if (!st.hasBuff('cool')) this.say('heat', '<b>Hot!</b> Eat cool', 'warn', 120); }
    }
    if (pl.inLava && !st.protects('heat')) { st.useEnergy(18 * dt * (st.hasBuff('cool') ? 0.4 : 1)); if (chance(dt * 4)) this.audio.play('sizzle'); this.say('lava', '<b>LAVA!</b> Get out!', 'bad', 2); for (let k = 0; k < 2; k++) this.fx.ember(pl.pos.x, pl.pos.y + 0.3, pl.pos.z); }
    // head bob, footsteps on its beat and the sprint FOV kick (src/fps/feel.js); the bob is off
    // with the Head bob setting, the kick with Sprint FOV kick (or Screen shake off)
    const gfx = g.gfx;
    const feel = this.feel.update(dt, pl, { run: running && !busy, bob: gfx?.get('headBob') ?? true, kick: (gfx?.get('fovKick') ?? true) && !!this.state.data.settings.shake });
    if (feel.step) { this.audio.play('step', { vol: 0.35 }); this.energy(0.04); }
    // dig / use
    const held = !!this.clumps?.capture();
    if (held) { if (this.vm) this.vm.use(this.slotName, false); this.aimAt(null); }
    else { this.updateTarget(); this.useTools(dt, busy); }
    this.updateGhost(held || busy);
    if (this.clumps) this.events(this.clumps.update(dt, { player: pl, eye: pl.eye(), forward: pl.forward(), time: this.time, busy }));
    // world sim
    // hit-stop: the world holds its breath for a few frames when a blow breaks rock
    const sdt = this.hitStop > 0 ? dt * 0.15 : dt;
    this.hitStop = Math.max(0, (this.hitStop || 0) - dt);
    this.digTick(dt); // loose grains slide, loose roofs, ore glints (mining)
    this.bodies.update(sdt, pl.eye(), pl.pos);
    this.bits.update(sdt, pl.eye());
    if (this.fluids) this.fluids.update(dt, { player: pl, eye: pl.eye(), time: this.time });
    if (this.firstDig) this.events(this.firstDig.update(dt, { player: pl, eye: pl.eye(), time: this.time, busy }));
    if (this.explosives) this.events(this.explosives.update(dt, { player: pl, eye: pl.eye(), time: this.time }));
    if (this.props) this.props.update(dt, { player: pl, eye: pl.eye(), time: this.time });
    if (this.ruins) this.events(this.ruins.update(dt, { player: pl, eye: pl.eye(), time: this.time }));
    if (this.floor) this.events(this.floor.update(dt));
    if (this.traders) this.events(this.traders.update(dt, { player: pl, eye: pl.eye(), time: this.time, busy }));
    if (this.vegetation) this.events(this.vegetation.update(dt, { player: pl, eye: pl.eye(), time: this.time, busy }));
    this.harvest?.update(dt, pl.eye());
    if (this.enemies) {
      this.events(this.enemies.update(dt, { player: pl, eye: pl.eye(), forward: pl.forward(), time: this.time, busy, lamp: this.U.lampRange.value, blocking: !!this.blocking, blockT: this.blockT || 0 }));
    }
    this.wardens?.update(dt);
    this.fx.update(sdt);
    this.ambient(dt);
    this.updateProgress(dt);
    // camera (with kick and shake)
    const eye = pl.eye();
    // a belly crawl: the view low, heaving with each stroke and rolling side to side
    const crawlK = (this.crawlK = (this.crawlK || 0) + ((pl.crawl ? 1 : 0) - (this.crawlK || 0)) * Math.min(1, dt * 8));
    const cs = clamp(pl.speed / 1.1, 0, 1) * crawlK;
    const cph = pl.rCrawlPh ?? pl.crawlPh; // (drawn between physics steps)
    const bob = (pl.grounded ? Math.abs(Math.sin(cph)) * 0.022 * cs : 0) + feel.y * (1 - crawlK);
    const crawlRoll = Math.sin(cph) * 0.045 * cs + feel.roll * (1 - crawlK), crawlPitch = -Math.abs(Math.cos(cph)) * 0.02 * cs;
    const bx = feel.x * (1 - crawlK), byaw = Math.cos(pl.yaw), bsy = Math.sin(pl.yaw);
    this.shadow?.update(dt, pl);
    // the kick springs back with a small overshoot (quick and bouncy), the zoom punch too
    {
      const h = Math.min(dt, 1 / 30);
      this.kickV.addScaledVector(this.kick, -760 * h).multiplyScalar(Math.max(0, 1 - 27 * h));
      this.kick.addScaledVector(this.kickV, h);
      this.fovV += (-this.fovK * 520 - this.fovV * 30) * h;
      this.fovK += this.fovV * h;
      if (Math.abs(this.fovK) < 0.005 && Math.abs(this.fovV) < 0.05) this.fovK = this.fovV = 0;
    }
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 1.4);
    const sh = this.shakeAmp;
    const vo = this.viewOff && this.state.data.settings.shake ? this.viewOff : null; // a sneeze moves the head (enemies/veil.js)
    this.viewOff = null;
    this.camera.position.set(eye.x + bx * byaw + (Math.random() - 0.5) * sh * 0.05, eye.y + bob + (Math.random() - 0.5) * sh * 0.05 + (vo ? vo[2] : 0), eye.z - bx * bsy + (Math.random() - 0.5) * sh * 0.05);
    const vmKick = this.state.data.settings.shake && this.vm ? this.vm.camPitch || 0 : 0; // the swing's share of the view (ViewModel)
    this.camera.rotation.set(pl.pitch + this.kick.x + crawlPitch + vmKick + (vo ? vo[0] : 0), pl.yaw + this.kick.y, this.kick.z + crawlRoll + (vo ? vo[1] : 0), 'YXZ');
    if (this.eatSeq) { // (wave 16) eating: a happy bob and a warm glow (cooking/eating.js)
      if (g.ui.isPanelOpen()) this.eatSeq.cancel();
      const e = this.eatSeq.update(dt);
      this.camera.position.y += e.bob; this.camera.rotation.z += e.roll; glowLayer(e.glow);
      if (this.eatSeq.over) { this.eatSeq = null; glowLayer(0); }
    }
    if (!this.gather) {
      const base = gfx?.get('fov') ?? 74;
      if (base !== this.fov) { this.fov = base; this.fx.setPixelScale(g.engine.height, base); }
      const fov = this.fov + feel.fov + (this.state.data.settings.shake ? this.fovK : 0);
      if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    }
    this.camera.updateMatrixWorld();
    this.gather?.frame?.(dt); // the gathering close-up (deep/gather) steers the camera and paws
    this.game.convo?.director?.apply(this.camera, dt); // cutscene talk camera (src/fx/director.js) [convo hook]
    // terrain + lights
    // (the View distance setting: how far chunks stream in and are drawn)
    const T = this.terrain, vd = g.engine.viewDist || 1;
    T.r0 ??= [T.radius, T.keepRadius];
    if (T.vd !== vd) { T.vd = vd; T.radius = Math.max(4, Math.round(T.r0[0] * vd)); T.keepRadius = Math.max(T.radius + 2, Math.round(T.r0[1] * vd)); T.lastKey = null; }
    T.update(pl.pos.x, pl.pos.y + 0.5, pl.pos.z, 7);
    T.cull(eye.x, eye.y, eye.z, (this.U.fogDist.value + 2) * Math.min(1, vd) + (vd > 1 ? (vd - 1) * 16 : 0));
    this.lights(eye);
    const h = this.U.hit.value; h.w = Math.max(0, h.w - dt * 5);
    if (this.post.flash) this.post.flash = Math.max(0, this.post.flash - dt * 1.5);
    // hands and tools
    if (this.vm) {
      const lampK = clamp(st.lightRadius() / 5, 0.6, 1.6);
      this.vm.update(dt, { speed: pl.speed, grounded: pl.grounded, climbing: pl.climbing, swimming: pl.inWater, crawling: pl.crawl, crawlPh: pl.rCrawlPh ?? pl.crawlPh, look, vel: pl.vel, yaw: pl.yaw, stridePh: pl.rBobT, sway: g.gfx?.get('sway') ?? 1, lamp: { color: this.U.lampCol.value, intensity: lampK }, ambient: this.U.ambient.value, camera: this.camera, heat: this.drillHeat });
    }
    this.hudTick(dt);
  }

  /** Events from enemies, critters and props: damage, toasts, loot for the backpack. */
  events(evs) {
    const pl = this.player;
    for (const e of evs || []) {
      if (e.damage) {
        // a blocked blow (combat.js already rang it and queued the shake): a parry flashes gold
        if (e.parried) { this.post.flash = 0.25; this.post.flashColor = 0xfff0c0; this.act('block', { perfect: true }); }
        else if (e.blocked) this.act('block', { perfect: false });
        this.hurt(e.damage, e.kind || 'enemy', !!(e.blocked || e.parried));
        if (e.push) pl.vel.add(new THREE.Vector3(...e.push));
      } else if (e.parried || e.blocked) {
        if (e.parried) { this.post.flash = 0.25; this.post.flashColor = 0xfff0c0; }
        this.act('block', { perfect: !!e.parried });
      }
      if (e.shake) this.shake(e.shake);
      if (e.view) this.viewOff = e.view;
      if (e.hitStop) this.hitStop = Math.max(this.hitStop || 0, e.hitStop);
      if (e.energy) this.state.useEnergy(e.energy);
      if (e.say) this.say(e.key || e.say, e.say, e.tone || 'warn', e.cd ?? 4);
      if (e.loot) this.collect(e.loot);
      if (e.act) this.act(e.act.type, e.act);
    }
  }

  /** Tell everyone what the player did (quests, skills, milestones, the map: docs/REMAKE.md). */
  act(type, data = {}) { this.state.emit('act', { ...data, type }); }

  /** Reach along the crosshair, clipped to the rock it hits. */
  reach() { return this.target ? Math.min(REACH, this.target.dist + 0.05) : REACH; }
  /** How far along the aim the things you use (plants, chests, doors...) count: not past a tame raptor you're looking at. */
  useReach(eye, f, reach) {
    const t = this.enemies?.tame?.under?.(eye, f, reach)?.t;
    return t === undefined ? reach : Math.min(reach, Math.max(0, t - 0.3));
  }

  updateTarget() {
    const pl = this.player;
    const eye = pl.eye(), f = pl.forward();
    const hit = this.world.raycast(eye.x, eye.y, eye.z, f.x, f.y, f.z, REACH);
    this.target = hit;
    this.aimAt(hit);
    const ui = this.game.ui;
    if (!ui.setCrosshair) return;
    const reach = hit ? Math.min(REACH, hit.dist + 0.05) : REACH;
    // something to pick or catch (props' plants, critters) comes first (unless it's behind a tame raptor)
    const near = this.useReach(eye, f, reach);
    const use = this.floor?.target(eye, f, near) || this.clumps?.target(eye, f, near) || this.traders?.target?.(eye, f, near) || this.ruins?.target?.(eye, f, near) || this.builder?.target?.(eye, f, near) || this.props?.target?.(eye, f, near) || this.harvest?.target(eye, f, near) || this.enemies?.catchTest?.(eye, f, reach);
    if (use) { ui.setCrosshair({ visible: true, kind: 'use', label: use.label }); return; }
    const foe = this.enemies?.hitTest(eye, f, reach);
    if (foe) { ui.setCrosshair(foe.passive ? { visible: true, kind: 'rock', label: foe.constructor.info?.name || '' } : { visible: true, kind: 'enemy' }); return; }
    if (!hit) { ui.setCrosshair({ visible: true, kind: 'none' }); return; }
    const m = MAT[hit.m];
    const ore = hit.m >= ORE_BASE;
    if (hit.m === M.DOOR) { ui.setCrosshair({ visible: true, kind: 'use', label: 'Home' }); return; }
    if (this.liftNear()) { ui.setCrosshair({ visible: true, kind: 'use', label: `Ride the lift` }); return; }
    // (wave 14: fewer words) rock and ore go unnamed: the reticle and the highlight on the face say it
    void m;
    ui.setCrosshair({ visible: true, kind: ore ? 'ore' : breakable(hit.m) ? 'rock' : 'none' });
  }

  /**
   * (wave 14) The target highlight (TerrainMaterial aim): with the pick out, the plate of rock the
   * next blow cracks, or the round bite of soil it takes, lifts a little in the lamp and its edge is
   * picked out in pixel dots. Eased in and out; nothing for ore, placed blocks or rock too hard.
   */
  aimAt(hit) {
    const U = this.U;
    let want = 0;
    const tool = this.slotName;
    if (hit && (tool === 'pick') && !this.clumps?.held && breakable(hit.m) && hit.m < ORE_BASE && !isBuilt(hit.m) && MAT[hit.m]) {
      const mat = MAT[hit.m], brk = mat.brk || 'slab';
      const it = this.state.equipped('pick');
      const zone = zoneAt(-hit.y), needs = HARD_ROCK_TIER?.[zone] ?? (zone >= 4 ? 3 : 0);
      if (it && !(mat.hp > 3.5 && (it.tier || 1) < needs)) {
        const n = [hit.nx, hit.ny, hit.nz];
        if (brk === 'slab' || brk === 'shatter') {
          const S = plateScale(hit.m), key = plateOf(hit.vx, hit.vy, hit.vz, S);
          const cz = (key % 8192) - 4096, cy = (Math.floor(key / 8192) % 8192) - 4096, cx = Math.floor(key / 67108864) - 4096;
          U.aimP.value.set(cx, cy, cz, Math.round(S * 16) / 16);
          U.aim.value.set(hit.x, hit.y, hit.z, U.aim.value.w);
        } else {
          const hp = Math.max(0.3, mat.hp), power = this.digger.kitPower(this.pickPower());
          const R = clamp(0.11 + 0.2 * Math.sqrt(power / hp), 0.1, 0.46) * (brk === 'crumble' ? 1.08 : 1); // m (Dig.strike)
          const sink = brk === 'peel' ? R * 0.2 : R * 0.45;
          U.aimP.value.w = brk === 'peel' ? 0 : -1; // -1: the rounded block soil goes in (Dig.bite box)
          U.aimR.value = R * (brk === 'peel' ? 0.97 : 0.95);
          U.aim.value.set((hit.vx + 0.5) / VOX - n[0] * sink, (hit.vy + 0.5) / VOX - n[1] * sink, (hit.vz + 0.5) / VOX - n[2] * sink, U.aim.value.w);
        }
        want = 1;
      }
    }
    const dt = Math.min(0.1, Math.max(0, this.time - (this.aimT ?? this.time)));
    this.aimT = this.time;
    this.aimK += (want - this.aimK) * Math.min(1, dt * (want ? 16 : 10));
    if (this.aimK < 0.01 && !want) this.aimK = 0;
    U.aim.value.w = this.aimK;
  }

  useTools(dt, busy) {
    const inp = this.game.input, st = this.state;
    this.useT -= dt;
    this.drillHeat = Math.max(0, this.drillHeat - dt * (this.slotName === 'drill' && inp.mouseDown(0) ? 0 : 0.35));
    const want = !busy && inp.mouseDown(0) && (inp.pointerLocked || this.isTouch()) && !this.leaving && !this.blocking;
    const tool = this.slotName;
    const it = this.toolItem(tool);
    if (this.swing) {
      this.swing.t += dt;
      if (!this.swing.hit && this.swing.t >= this.swing.windup) { this.swing.hit = true; if (this.swing.fn) this.swing.fn(); else this.strike(); }
      // a held pick goes straight into the next swing: the time left over carries into it (no dead frame)
      if (this.swing.t >= this.swing.dur) { this.swingCarry = this.swing.pick ? Math.max(1e-4, Math.min(0.04, this.swing.t - this.swing.dur)) : 0; this.swingEnd = this.time; this.swing = null; }
    }
    if (this.vm) this.vm.use(tool, want && (tool === 'brush' || tool === 'drill' || tool === 'xray') && !!it);
    if (!want || !it) { this.swingCarry = 0; return; }
    if (tool === 'pick') {
      if (!this.swing) this.startPick(it);
    } else if (tool === 'chisel') {
      // the mallet cocks back and knocks the chisel home
      if (this.useT <= 0 && !this.swing) { this.useT = (it.rate || 0.2) * this.bonus('rate') + 0.05; this.swing = { t: 0, windup: 0.1, dur: this.useT, hit: false, fn: () => this.chiselHit(it) }; if (this.vm) this.vm.swing('chisel', 0.1); }
    } else if (tool === 'brush') {
      if (this.useT <= 0) { this.useT = it.rate || 0.12; this.brushHit(it); }
    } else if (tool === 'drill') {
      if (this.drillHeat >= 1) { if (!this.flags.hot) { this.flags.hot = true; this.audio.play('overheat'); this.say('drill', '<b>Drill too hot</b>', 'warn', 3); } return; }
      this.flags.hot = false;
      this.drillHeat = Math.min(1, this.drillHeat + dt * (it.heatRate || 0.3));
      if (this.useT <= 0) { this.useT = 0.07; this.drillHit(it); }
    } else if (tool === 'xray') {
      this.U.xray.value = 1;
      this.events(this.enemies?.xrayAt?.(this.player.eye(), this.player.forward(), 6));
      if (!this.xrayOn) { this.xrayOn = true; this.audio.play('xray_on'); }
      this.energy(0.25 * dt);
    } else if (tool === 'stake') {
      if (this.useT <= 0 && inp.mousePressed(0)) { this.useT = 0.4; this.placeStake(); }
    } else if (tool === 'dynamite') {
      if (this.useT <= 0 && inp.mousePressed(0) && this.explosives) {
        this.useT = 0.6;
        const evs = this.explosives.throw(it, this.player.eye(), this.player.forward());
        if (evs !== null && evs !== false) { st.removeItem(it.id, 1); this.events(evs); this.updateHotbar(); if (this.vm) this.vm.swing('dynamite', 0.12); }
      }
    } else if (tool === 'build') {
      // a click puts one down; holding the button keeps placing (Minecraft-like)
      this.buildHold = inp.mousePressed(0) ? 0 : (this.buildHold || 0) + dt;
      if (this.useT <= 0 && (inp.mousePressed(0) || this.buildHold > 0.32)) { this.useT = 0.26; this.build(); }
    } else if (tool === 'food') {
      if (this.useT <= 0 && inp.mousePressed(0)) { this.useT = 0.6; this.eatBest(); }
    }
  }

  /**
   * (wave 14) Start a pick swing. Its cadence and wind-up follow what's under the crosshair (soft
   * ground goes quicker than hard rock: FEEL); the swing lands `windup` s in, and a held button chains
   * the next one on from the end of this (DigScene.useTools).
   */
  startPick(it) {
    const st = this.state;
    const F = FEEL[this.target ? feelKey(this.target.m) : 'stone'];
    const rate = (it.rate || 0.36) * this.bonus('rate') * (st.hasBuff('zippy') ? 0.8 : 1);
    const dur = (rate + 0.06) * F.cad;
    const chain = !!this.swingCarry || this.time - (this.swingEnd ?? -9) < 0.05;
    const carry = Math.min(this.swingCarry || 0, F.wind * 0.5);
    this.swingCarry = 0;
    // the first blow from rest lands a little sooner (the click feels immediate); held, each swing
    // takes its full wind-up
    const wind = chain ? F.wind : F.wind * 0.8;
    this.swing = { t: carry, windup: wind, dur: Math.max(wind + 0.12, dur), hit: false, pick: true };
    this.useT = 0;
    if (this.vm) this.vm.swing('pick', wind - carry, { weight: F.w });
    this.audio.play('whoosh', { vol: 0.2 + 0.06 * F.w, pitch: 1.5 - 0.2 * F.w, delay: Math.max(0, wind * 0.55 - carry) });
  }

  /** The pick's power for a blow now (the forged quality, the strong meal, the board, skills). */
  pickPower() {
    const st = this.state, it = st.equipped('pick');
    const tq = it && st.data.toolQ?.[it.id];
    return (it?.power || 1) * (typeof tq === 'number' ? 0.85 + 0.3 * tq / 100 : 1) * (st.hasBuff('strong') ? 1.3 : 1) * this.bonus('power');
  }

  /** A recorded sound layered under a preset (src/audio); quiet if audio isn't up yet. */
  sfx(ids, o = {}) {
    const a = this.audio;
    if (a.ctx?.state !== 'running' || !a.sample) return;
    a.sample(ids, o);
  }

  /** An upgrade multiplier from the Miners' Board (state.mineBonus), 1 when there is none. */
  bonus(k) {
    const b = this.state.mineBonus?.();
    const v = b ? b[k] : 1;
    const s = this.state.skill?.(k), m = typeof s === 'number' && s > 0 ? s : 1;
    // skills read ≥ 1 = better; swing time (rate) and ore scratches (clean) go down as they go up
    return (typeof v === 'number' && v > 0 ? v : 1) * (k === 'rate' || k === 'clean' ? 1 / m : m);
  }

  /** The pick lands (timed by the swing). */
  strike() {
    const st = this.state, hit = this.target;
    const it = st.equipped('pick');
    const power = this.pickPower(); // a tool you forged yourself: how well you made it, meals, the board
    if (this.enemies && it) {
      const eye = this.player.eye(), f = this.player.forward();
      const reach = hit ? Math.min(REACH, hit.dist + 0.05) : REACH;
      const e = this.enemies.hitTest(eye, f, reach);
      if (e) {
        const r = this.enemies.damage(e, power, f); // combos, crits, finishers: { hitStop, shake, kick }
        if (r) { this.hitStop = Math.max(this.hitStop || 0, r.hitStop || 0); if (r.shake) this.shake(r.shake); }
        const k = r?.kick || 1;
        this.kick.set(-0.016 * power * k, (Math.random() - 0.5) * 0.012 * k, (Math.random() - 0.5) * 0.014 * k);
        if (this.vm) this.vm.impact('pick', Math.min(1, 0.6 + power * 0.15));
        this.energy(0.3);
        return;
      }
    }
    if (this.floor && it) { // (wave 22) a pot or a crate in front of the rock takes the blow
      const eye = this.player.eye(), f = this.player.forward();
      const r = this.floor.strike(eye, f, hit ? Math.min(REACH, hit.dist + 0.05) : REACH, power);
      if (r) { this.events(r); this.kick.set(-0.014 * power, (Math.random() - 0.5) * 0.012, 0); if (this.vm) this.vm.impact('pick', 0.9); this.energy(0.2); return; }
    }
    if (this.harvest && it) { // (wave 16) a salt outcrop in front of the rock takes the blow
      const eye = this.player.eye(), f = this.player.forward();
      const r = this.harvest.strike(eye, f, hit ? Math.min(REACH, hit.dist + 0.05) : REACH, power);
      if (r) { this.events(r); this.kick.set(-0.012 * power, (Math.random() - 0.5) * 0.01, 0); if (this.vm) this.vm.impact('pick', 0.8); this.energy(0.3); return; }
    }
    if (!hit || !it) { if (this.vm) this.vm.impact('pick', 0.2); return; }
    const m = hit.m;
    const out = [hit.nx, hit.ny, hit.nz];
    const px = (hit.vx + 0.5 + hit.nx * 0.5) / VOX, py = (hit.vy + 0.5 + hit.ny * 0.5) / VOX, pz = (hit.vz + 0.5 + hit.nz * 0.5) / VOX;
    this.energy(0.45);
    this.U.hit.value.set(px, py, pz, 0.7);
    // the camera takes the blow: a kick up and a twist, by what it hit (soft soil gives, hard rock jars)
    const F = FEEL[feelKey(m)], kp = Math.sqrt(Math.max(0.3, power)) * F.kick;
    this.kick.set(-0.011 * kp, (Math.random() - 0.5) * 0.01 * F.kick, (Math.random() - 0.5) * 0.014 * F.kick);
    this.kickV.set(0, 0, 0);
    const mat = MAT[m];
    const hard = !breakable(m) || m >= ORE_BASE;
    if (this.vm && hard) this.vm.impact('pick', Math.min(1.2, 0.6 + power * 0.15), { feel: m >= ORE_BASE ? 'rebound' : 'clang', stop: F.stop });
    if (!breakable(m)) {
      this.audio.play('clang', { vol: 0.6 });
      this.fx.sparks(px, py, pz, 6, [1, 0.85, 0.5], out, 3);
      if (m === M.BEDROCK) this.say('bedrock', '<b>Bedrock</b>', 'warn', 6);
      return;
    }
    if (m >= ORE_BASE) { this.oreBlow(hit, mat, power, px, py, pz, out, F); return; }
    // rock
    const tier = it.tier || 1;
    const zone = zoneAt(-py);
    const needs = HARD_ROCK_TIER?.[zone] ?? (zone >= 4 ? 3 : 0);
    if (mat.hp > 3.5 && tier < needs) {
      this.audio.play('clang'); this.fx.sparks(px, py, pz, 8, [1, 0.8, 0.4], out, 3);
      this.vm?.impact('pick', 1.2, { feel: 'clang', stop: 0.05 });
      const want = pickForTier?.(needs);
      this.say('hard', want ? `<b>Too hard</b> · ${want.name}` : '<b>Too hard</b>', 'warn', 5);
      return;
    }
    const res = this.digger.strike(hit.vx, hit.vy, hit.vz, power, [hit.nx, hit.ny, hit.nz]);
    this.enemies?.noise?.(px, py, pz, 4, 'dig'); // the ring of the pick carries
    this.ores.vibrate(px, py, pz, power * 0.4);
    if (res.brk) {
      // spikes and fins a voxel thick left round the bite go too (nothing to snag the mole)
      if (res.broken.length > 6) res.broken.push(...this.smooth(res.broken));
      this.digFx(hit, res, mat, power, px, py, pz, out);
      this.afterBreak(res.broken, out, power, 'pick', res);
      return;
    }
    // placed blocks, the wrong tool
    this.vm?.impact('pick', Math.min(1, 0.5 + power * 0.15));
    this.audio.play('hit', { snd: mat.snd || 'stone' });
    const c = col01(mat.tones[2]);
    this.fx.dust(px, py, pz, 5, col01(mat.tones[1]), 0.06, out);
    this.fx.chips(px, py, pz, 4 + (Math.random() * 4 | 0), c, out);
    if (mat.snd === 'stone' || mat.snd === 'crystal') this.fx.sparks(px, py, pz, 3, [1, 0.8, 0.45], out, 2.5);
    this.afterBreak(res.broken, out, power, 'pick');
    if (res.broken.length > 6) { this.audio.play('break', { snd: mat.snd || 'stone' }); this.shake(0.25); this.hitStop = 0.05; }
    else if (res.broken.length) this.hitStop = Math.max(this.hitStop || 0, 0.025);
  }

  // ------------------------------------------------------------------ how digging feels (MAT.brk)
  /** What a pick blow on rock or soil sounds, looks and feels like, by how the material breaks. */
  digFx(hit, res, mat, power, px, py, pz, out) {
    const brk = res.brk, hs = mat.hs || mat.snd || 'stone';
    const rocky = brk === 'slab' || brk === 'shatter', hard = mat.hp >= 2.6;
    const key = feelKey(mat.id), F = FEEL[key];
    const pitch = (0.92 + Math.random() * 0.16) * (hard ? 0.94 : 1);
    const dustC = col01(mat.tones[1]), chipC = col01(mat.tones[2]);
    const cols = [mat.tones[1], mat.tones[2], mat.tones[3], mat.tones[2]].map(col01);
    for (let i = 0; i < Math.min(4, res.broken.length); i++) cols.push(col01(res.broken[(Math.random() * res.broken.length) | 0].c));
    this.bodies.hooks.crumble ||= (b) => this.clodBurst(b);
    this.U.hit.value.w = rocky ? 0.55 : 0.3;
    if (rocky) {
      this.audio.play('hit', { snd: hs, pitch: pitch * (1 + 0.08 * (res.cracked || 0)) });
      if (brk === 'shatter') this.sfx('n_glass', { vol: 0.1 + 0.08 * (res.cracked ?? 1), pitch: 1.6 + Math.random() * 0.4, reverb: 0.35 });
      this.fx.sparks(px, py, pz, hard ? 4 + Math.round(mat.hp * 1.5) : 2, brk === 'shatter' ? [0.85, 0.92, 1] : [1, 0.8, 0.45], out, hard ? 3.2 : 2.4);
      this.fx.chips(px, py, pz, 2 + (Math.random() * 2 | 0), chipC, out);
      this.fx.dust(px, py, pz, 3, dustC, 0.04, out);
      if (res.cracked !== undefined) {
        // not yet: the face cracks in stages (hairline, spreading, about to go: the cracks reach the
        // seams, grit runs out of them and it groans), the pick jumps back
        const stage = res.cracked < 0.34 ? 1 : res.cracked < 0.67 ? 2 : 3;
        this.audio.play('crack', { vol: 0.1 + 0.32 * res.cracked, pitch: 1.3 - 0.35 * res.cracked, delay: 0.03 });
        if (stage === 3) this.sfx(['creak1', 'creak2'], { vol: 0.12, pitch: 1.6 + Math.random() * 0.3, delay: 0.08 });
        this.crackAt(hit, res, px, py, pz, mat);
        this.bits.burst(px, py, pz, 2 + stage, { kind: DEB[key], out, colors: cols, glow: brk === 'shatter' ? 0.25 : 0, size: 0.8 });
        this.vm?.impact('pick', Math.min(1.3, 0.65 + power * 0.1) * (hard ? 1.15 : 0.85), { feel: 'rebound', stop: F.stop });
        this.hitStop = Math.max(this.hitStop || 0, F.stop * (0.8 + 0.2 * stage));
        if (stage >= 2) this.fx.grit(px, py - 0.01, pz, stage, chipC, 0.05 + 0.03 * stage); // grit trickles out of the cracks
        if (stage === 3) this.fx.dust(px, py, pz, 3, dustC, 0.1, [out[0] * 0.3, out[1] * 0.3 - 0.2, out[2] * 0.3]);
      } else {
        // it gives: the plate breaks out along its seams with a crunch, a pop and a rattle of debris
        this.audio.play('break', { snd: hs, pitch });
        this.audio.play('debris', { vol: 1.8, delay: 0.1 });
        if (brk === 'shatter') this.audio.play('crystal_ring', { vol: 0.5, pitch: 0.9 + Math.random() * 0.3 });
        for (const k of res.cleared || []) this.cracks?.clear(k);
        this.vm?.impact('pick', Math.min(1.2, 0.5 + power * 0.1), { feel: hard ? 'rebound' : undefined, stop: F.brk });
        this.hitStop = Math.max(this.hitStop || 0, F.brk);
        this.shake(F.shake + 0.04 * (res.slabs?.length || 1));
        this.kick.x -= 0.006 * F.kick;
        this.breakPop(px, py, pz, out, F, mat, res.broken.length, cols, key);
        if (mat.id === M.GEODE) this.geodeOpen(px, py, pz, out);
      }
    } else {
      // soft ground: the point sinks in with a dull thud, no sparks; what it takes comes away as clods
      this.audio.play('hit', { snd: hs, pitch });
      if (key === 'clay') this.sfx(['squish1', 'squish2'], { vol: 0.16, pitch: 0.8 + Math.random() * 0.2 });
      const big = res.broken.length > 6;
      if (big) this.audio.play('break', { snd: hs, vol: 0.6, pitch, delay: 0.06 });
      this.fx.dust(px, py, pz, brk === 'trickle' ? 8 : 4, dustC, 0.06, out);
      this.fx.chips(px, py, pz, 2, chipC, out);
      if (res.broken.length) this.bits.burst(px, py, pz, key === 'sand' ? 4 : key === 'clay' ? 5 : 7 + Math.min(5, res.broken.length / 60 | 0), { kind: DEB[key], out, colors: cols, spread: 0.06 });
      this.vm?.impact('pick', Math.min(1, 0.55 + power * 0.1), { feel: brk === 'splinter' ? undefined : 'bite', stop: F.stop });
      this.hitStop = Math.max(this.hitStop || 0, res.broken.length ? F.brk * 0.7 : F.stop * 0.5);
      this.kick.multiplyScalar(0.75);
      if (big) { this.shake(F.shake); this.breakPop(px, py, pz, out, F, mat, res.broken.length, cols, key); }
    }
    this.oreHint(px, py, pz, out);
  }

  /**
   * The break pop (wave 14): the moment rock gives. A short low pop under the crunch, the face
   * flashes, a ring of dust puffs out round the hole along the face, the view punches in a touch
   * and springs back. Scaled by the stuff (FEEL.pop) and how much came out.
   */
  breakPop(px, py, pz, out, F, mat, n, cols, key) {
    const big = Math.min(1.4, 0.6 + n / 260);
    this.sfx('n_pop', { vol: 0.16 + 0.1 * F.pop * big, pitch: (key === 'hard' ? 0.62 : key === 'crystal' ? 0.95 : key === 'dirt' || key === 'clay' ? 0.7 : 0.78) + Math.random() * 0.08 });
    if (key === 'hard' || key === 'stone') this.sfx(['rumble_hit1', 'rumble_hit2'], { vol: 0.09 * big * F.pop, pitch: 1.4 });
    this.U.hit.value.w = 0.62;
    this.fovV -= 26 * F.pop * big;
    // the ring of dust round the hole, along the face
    const ax = Math.abs(out[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0];
    const t1 = [out[1] * ax[2] - out[2] * ax[1], out[2] * ax[0] - out[0] * ax[2], out[0] * ax[1] - out[1] * ax[0]];
    const tl = Math.hypot(...t1) || 1; t1[0] /= tl; t1[1] /= tl; t1[2] /= tl;
    const t2 = [out[1] * t1[2] - out[2] * t1[1], out[2] * t1[0] - out[0] * t1[2], out[0] * t1[1] - out[1] * t1[0]];
    const dc = col01(mat.tones[2]), N = Math.round(10 * this.fx.lod);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + Math.random() * 0.4, c = Math.cos(a), sn = Math.sin(a), sp = 0.9 + Math.random() * 0.7;
      const dx = t1[0] * c + t2[0] * sn, dy = t1[1] * c + t2[1] * sn, dz = t1[2] * c + t2[2] * sn;
      this.fx.spawn({ x: px + dx * 0.08 + out[0] * 0.03, y: py + dy * 0.08 + out[1] * 0.03, z: pz + dz * 0.08 + out[2] * 0.03, vx: dx * sp + out[0] * 0.5, vy: dy * sp + out[1] * 0.5 + 0.1, vz: dz * sp + out[2] * 0.5,
        life: 0.45 + Math.random() * 0.35, size: 0.035 + Math.random() * 0.03, grow: 0.12, color: dc, alpha: 0.55, drag: 4.5, grav: -0.1, lit: 0.6 });
    }
    // a spray of bits from the pop itself
    this.bits.burst(px, py, pz, Math.round(5 + 5 * big), { kind: DEB[key], out, colors: cols, glow: key === 'crystal' ? 0.3 : 0, speed: 1.15, spread: 0.07 });
  }

  /**
   * (wave 14) Tidy the edge of a fresh bite: rock left as a spike or a fin one voxel thick (open on
   * both sides) goes as well, so dug tunnels have no slivers for the mole's body to snag on. Ore,
   * placed blocks and anything unbreakable stay. Returns the voxels it took (already removed).
   */
  smooth(broken) {
    const w = this.world;
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (const v of broken) { if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y; if (v.z < z0) z0 = v.z; if (v.z > z1) z1 = v.z; }
    if ((x1 - x0) * (y1 - y0) * (z1 - z0) > 6000) return [];
    const open = (x, y, z) => { const m = w.voxelAt(x, y, z); return !m || !!MAT[m]?.fluid; };
    const out = [];
    for (let z = z0 - 1; z <= z1 + 1 && out.length < 60; z++) for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
      const m = w.voxelAt(x, y, z);
      if (!m || !breakable(m) || m >= ORE_BASE || isBuilt(m) || MAT[m]?.fluid) continue;
      const ox = open(x - 1, y, z) + open(x + 1, y, z), oy = open(x, y - 1, z) + open(x, y + 1, z), oz = open(x, y, z - 1) + open(x, y, z + 1);
      const n = ox + oy + oz;
      // a spike (5 open sides), or a fin / pillar a voxel thick (4 open, two of them opposite)
      if (n >= 5 || (n === 4 && (ox === 2 || oz === 2 || (oy === 2 && (ox || oz))))) out.push({ x, y, z, m, c: voxelColor(m, x, y, z, h3(x, y, z, 1)) });
    }
    for (const v of out) w.setVoxel(v.x, v.y, v.z, 0);
    return out;
  }

  /**
   * (wave 14) A blow on the ore itself. It still chips the quality (hit the rock round it to keep it
   * fine), but it also cracks the lump: hard ores and big lumps take more blows (Ores.hpOf), in
   * three crack stages you can see and hear (cracks spread over the ore, a ringing that climbs, grit,
   * a groan), and the last one breaks the whole deposit out of the rock (oreBreak). Mined ore always
   * comes out: it never shatters to nothing any more.
   */
  oreBlow(hit, mat, power, px, py, pz, out, F) {
    const st = this.state;
    const r = this.ores.hitOre(hit.vx, hit.vy, hit.vz, power * this.bonus('clean'), power);
    if (!r || r.s.taken) { this.strayOre(hit, mat, out); return; }
    if (r.tough) {
      // (wave 21) the pick skids off: a clang, sparks, and which pick it wants
      this.audio.play('clang', { pitch: 1.25 }); this.fx.sparks(px, py, pz, 9, [1, 0.85, 0.5], out, 3.2);
      this.vm?.impact('pick', 1.25, { feel: 'clang', stop: 0.06 });
      this.toughOre(r.d);
      return;
    }
    const b = r.s.brk, stage = b < 0.34 ? 1 : b < 0.67 ? 2 : 3;
    this.audio.play('ore_damage');
    this.sfx(['hit_metal1', 'hit_metal2'], { vol: 0.2 + 0.05 * stage, pitch: 1.15 + 0.15 * stage + Math.random() * 0.1, reverb: 0.25 });
    this.fx.sparks(px, py, pz, 6 + 3 * stage, col01(mat.accent), out, 3.5);
    this.bits.burst(px, py, pz, 2 + stage, { kind: 'ore', out, colors: mat.tones.slice(1).map(col01), glow: 0.35 });
    if (!r.broke) {
      this.audio.play('crack', { vol: 0.15 + 0.3 * b, pitch: 1.35 - 0.35 * b, delay: 0.03 });
      if (stage === 3) this.sfx(['creak1', 'creak2'], { vol: 0.13, pitch: 1.7, delay: 0.08 });
      const d = r.d, w = this.world, gem = ITEMS[d.item]?.cat === 'gem';
      this.cracks ||= new Cracks(this.scene, this.world);
      this.cracks.hit(this.oreKey(d), [px, py, pz], out, b, (x, y, z) => w.voxelAt(x, y, z) >= ORE_BASE && w.depositAt(x, y, z)?.id === d.id, gem);
      if (stage >= 2) this.fx.grit(px, py - 0.01, pz, stage, col01(mat.tones[2]), 0.04 + 0.03 * stage);
      this.hitStop = Math.max(this.hitStop || 0, F.stop * (0.8 + 0.25 * stage));
      this.shake(F.shake * (0.35 + 0.2 * stage));
    }
    const lost = Math.max(1, Math.round(r.ore.frag * power * this.bonus('clean')));
    if (r.s.q > 10.5) this.game.ui.floatText?.(`-${lost}%`, new THREE.Vector3(px, py, pz), { color: '#ff8a6a', size: 0.8, kind: 'ore' });
    if (!this.flags.oreHit) { this.flags.oreHit = true; st.learn('ore_damage'); }
    if (r.broke) this.oreBreak(r.d, px, py, pz, out, mat);
  }

  /** (wave 21) Ore too hard for the pick in paw: say which pick frees it (once in a while). */
  toughOre(d) {
    const t = ORES[d.oreId]?.tier || 1, want = PICK_LADDER.find((id) => (ITEMS[id].tier || 1) >= t);
    if (!this.flags.toughSeen) { this.flags.toughSeen = true; this.state.learn?.('ore_tier'); }
    this.say('tough' + t, want ? `<b>Too tough</b> · ${ITEMS[want].name}` : '<b>Too tough</b>', 'warn', 6, want ? iconURL(want) : undefined);
  }

  /** Cracks.js key for a deposit (plates use positive keys; FirstDig uses -71..-73). */
  oreKey(d) { return -1000 - (hashStr(String(d.id)) % 1000000); }

  /** The last blow on a lump of ore: it gives with a big pop and drops out of the rock, whole. */
  oreBreak(d, px, py, pz, out, mat) {
    const f = this.ores.breakOut(d);
    this.cracks?.clear(this.oreKey(d));
    if (!f) return;
    const F = FEEL.ore, cols = mat.tones.slice(1).map(col01);
    this.audio.play('break', { snd: 'crystal', pitch: 0.85 });
    this.audio.play('debris', { vol: 1.6, delay: 0.08 });
    this.sfx(['chime2', 'chime3'], { vol: 0.25, pitch: 0.9 + Math.random() * 0.15, reverb: 0.5, delay: 0.06 });
    this.breakPop(px, py, pz, out, { ...F, pop: 1.4 }, mat, 500, cols, 'ore');
    this.bits.burst(px, py, pz, 10, { kind: 'ore', out, colors: cols, glow: 0.45, speed: 1.2, spread: 0.06 });
    this.fx.shards(px, py, pz, 12, col01(mat.accent), out);
    this.hitStop = Math.max(this.hitStop || 0, 0.1);
    this.shake(0.3);
    this.post.flash = Math.max(this.post.flash || 0, 0.08);
    this.post.flashColor = mat.accent;
    this.revealGlow = { x: d.x, y: d.y, z: d.z, c: col01(mat.accent), t: this.time };
    this.vm?.impact('pick', 1.2, { feel: 'rebound', stop: 0.09 });
    this.act('dig', { mat: ORE_BASE + d.oreId, n: f.voxels.length, tool: 'pick' });
    this.popOre(f, out);
  }

  /**
   * Ore voxels whose deposit is already gone (left behind by an old save, or a deposit split over a
   * chunk that wasn't built yet when it came free): the blow knocks them out as a find of their own.
   */
  strayOre(hit, mat, out) {
    const w = this.world, m = hit.m, vox = [];
    for (let dz = -4; dz <= 4; dz++) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      if (vox.length >= 160 || dx * dx + dy * dy + dz * dz > 18) continue;
      const x = hit.vx + dx, y = hit.vy + dy, z = hit.vz + dz;
      if (w.voxelAt(x, y, z) !== m) continue;
      vox.push({ x, y, z, m, c: voxelColor(m, x, y, z, h3(x, y, z, 1)) });
      w.setVoxel(x, y, z, 0);
    }
    if (!vox.length || !mat.item || !ITEMS[mat.item]) return;
    const d = w.depositAt(hit.vx, hit.vy, hit.vz), q = Math.max(10, Math.round(d ? w.depState(d).q : 50));
    this.audio.play('ore_free');
    this.bodies.spawn(vox, { vel: [out[0] * 1.5, 2.2, out[2] * 1.5], glow: !!ORES[mat.ore]?.glow, scale: 0.85, pickup: { id: mat.item, q, p: false, delay: 0.6 } });
  }

  /** Breaking through a geode's shell: if the hollow behind is lined with crystal, it rings and glitters. */
  geodeOpen(px, py, pz, out) {
    const w = this.world;
    const h = w.raycast(px - out[0] * 0.02, py - out[1] * 0.02, pz - out[2] * 0.02, -out[0], -out[1], -out[2], 1.4);
    if (!h || h.m !== M.CRYSTAL || h.dist < 0.12) return;
    const key = ((h.x * 2) | 0) + ',' + ((h.y * 2) | 0) + ',' + ((h.z * 2) | 0);
    if ((this.geodes ||= new Set()).has(key)) return;
    this.geodes.add(key);
    this.audio.play('crystal_ring', { vol: 1 });
    this.audio.play('sparkle', { vol: 0.7, delay: 0.15 });
    const c = col01(MAT[M.CRYSTAL].accent), c2 = col01(MAT[M.CRYSTAL].tones[3]);
    for (let i = 0; i < 16; i++) this.fx.twinkle(h.x + rand(-0.3, 0.3), h.y + rand(-0.3, 0.3), h.z + rand(-0.3, 0.3), i & 1 ? c : c2, 0.01);
    this.fx.shards(px, py, pz, 10, c2, out);
    this.post.flash = 0.12; this.post.flashColor = 0xc8b8ff;
  }

  /** Draw the cracks of a blow that didn't break the plate yet (Cracks.js). */
  crackAt(hit, res, px, py, pz, mat) {
    this.cracks ||= new Cracks(this.scene, this.world);
    const w = this.world, S = res.S, pid = res.pid;
    const same = (x, y, z) => { const m = w.voxelAt(x, y, z); return m < ORE_BASE && breakable(m) && plateOf(x, y, z, S) === pid; };
    this.cracks.hit(res.plate, [px, py, pz], [hit.nx, hit.ny, hit.nz], res.cracked, same, mat.snd === 'ice' || mat.id === M.CRYSTAL);
  }

  /** Rock right over hidden ore rings hollow, and a glint of the ore shows through the cracks. */
  oreHint(px, py, pz, out) {
    const w = this.world;
    for (const d of w.depositsNear(px, py, pz, 0.4)) {
      const s = w.depState(d);
      if (s.taken || s.seen) continue;
      const gap = Math.hypot(d.x - px, d.y - py, d.z - pz) - d.r; // rock between the blow and the ore
      if (gap > 0.3) continue;
      const k = 1 - Math.max(0, gap) / 0.3;
      this.audio.play('tell', { vol: 0.45 + 0.5 * k, pitch: 0.8 + Math.random() * 0.15, delay: 0.04 });
      const c = col01(MAT[ORE_BASE + d.oreId].accent);
      for (let i = 0; i < 1 + Math.round(k * 3); i++) this.fx.twinkle(px + out[0] * 0.01 + (Math.random() - 0.5) * 0.08, py + out[1] * 0.01 + (Math.random() - 0.5) * 0.08, pz + out[2] * 0.01 + (Math.random() - 0.5) * 0.08, c, 0.008);
      return;
    }
  }

  /** A soil clod (or a lump of fallen roof) bursts where it lands. */
  clodBurst(b) {
    const c = col01(b.color ?? 0x6a4a30), p = b.pos;
    const n = Math.min(14, 3 + (b.n / 6) | 0);
    this.fx.dust(p.x, p.y, p.z, Math.ceil(n * 0.6), c, 0.04 + b.r * 0.6, [0, 0.4, 0]);
    this.fx.chips(p.x, p.y + 0.02, p.z, n, c, [0, 0.6, 0]);
    this.fx.haze(p.x, p.y + 0.05, p.z, 2 + (b.n / 40 | 0), c, b.r + 0.04);
    this.audio.play('hit', { snd: 'dirt', vol: Math.min(0.6, 0.15 + b.n / 300), pitch: 1.2 - Math.min(0.4, b.n / 600) });
  }

  /** Broken ground leaves the face the way its material breaks (MAT.brk): slabs, shards, clods, a curl, grains. */
  debris(broken, out, res) {
    const brk = res.brk, at = (v) => [(v.x + 0.5) / VOX, (v.y + 0.5) / VOX, (v.z + 0.5) / VOX];
    const b0 = broken[(broken.length / 2) | 0], mat = MAT[b0.m] || MAT[res.material];
    const dustC = col01(mat?.tones?.[1] ?? 0x806050);
    const [x0, y0, z0] = at(b0);
    const o3 = (k) => [out[0] * k, out[1] * k, out[2] * k];
    if (res.slabs?.length) {
      // whole plates: each tips out of the face and drops (crystal and ice burst into shards)
      let inSlabs = 0;
      for (const sl of res.slabs) {
        inSlabs += sl.length;
        const [sx, sy, sz] = at(sl[(sl.length / 2) | 0]);
        if (brk === 'shatter' && sl.length > 10) {
          const parts = new Map();
          for (const v of sl) { const k = plateOf(v.x, v.y, v.z, Math.max(1.5, res.S * 0.45)); let a = parts.get(k); if (!a) parts.set(k, (a = [])); a.push(v); }
          let i = 0;
          for (const p of [...parts.values()].sort((a, b) => b.length - a.length)) {
            if (i++ >= 5 || p.length < 3) { const v = p[0]; this.fx.shards((v.x + 0.5) / VOX, (v.y + 0.5) / VOX, (v.z + 0.5) / VOX, Math.min(5, p.length), col01(v.c), out); continue; }
            const sp = 1 + Math.random() * 1.2;
            this.bodies.spawn(p, { vel: [out[0] * sp + rand(-0.9, 0.9), out[1] * sp + rand(0.5, 2), out[2] * sp + rand(-0.9, 0.9)], bounce: 0.5, stay: 1.4 + Math.random(), life: 1.2, mat: p[0].m });
          }
          this.fx.shards(sx, sy, sz, 12, col01(mat.accent), out);
          for (let k = 0; k < 4; k++) this.fx.glints(sx, sy, sz, col01(mat.accent));
        } else {
          // it tips out of the face and drops (not flung at the mole)
          const sp = 0.15 + Math.random() * 0.3;
          this.bodies.spawn(sl, { vel: [out[0] * sp + rand(-0.2, 0.2), out[1] * sp + rand(-0.2, 0.3), out[2] * sp + rand(-0.2, 0.2)],
            spin: [rand(-3.5, 3.5), rand(-1.5, 1.5), rand(-3.5, 3.5)], bounce: 0.24, stay: 2.4 + Math.random() * 1.2, life: 1.6, mat: sl[0].m });
        }
      }
      if (broken.length > inSlabs) this.fx.chips(x0, y0, z0, Math.min(10, broken.length - inSlabs), col01(b0.c), out);
      this.fx.dust(x0, y0, z0, 8, dustC, 0.14, o3(0.4));
      this.fx.haze(x0, y0, z0, 8 + res.slabs.length * 3, dustC, 0.16, o3(0.3));
      return;
    }
    if (res.cracked !== undefined) { this.fx.chips(x0, y0, z0, Math.min(10, broken.length + 2), col01(b0.c), out); return; }
    if (brk === 'peel' && broken.length >= 6) {
      // clay: one curl, slapped off the face, lands dead
      // (it curls over as it drops: spin about the face's horizontal axis)
      const ax = Math.abs(out[1]) > 0.5 ? [rand(-3, 3), 0, rand(-3, 3)] : [out[2] * rand(3, 5), rand(-0.6, 0.6), -out[0] * rand(3, 5)];
      this.bodies.spawn(broken, { vel: [out[0] * 0.35 + rand(-0.15, 0.15), out[1] * 0.35 + 0.15, out[2] * 0.35 + rand(-0.15, 0.15)], spin: ax, bounce: 0.04, stay: 2.6, life: 1.6, mat: b0.m });
      this.fx.chips(x0, y0, z0, 4, col01(b0.c), out);
      this.fx.dust(x0, y0, z0, 3, dustC, 0.06, o3(0.4));
      return;
    }
    if (brk === 'trickle') {
      // grains: a pour of them, and a lot of dust
      for (let i = 0, n = Math.min(26, broken.length / 3 + 4) * this.fx.lod; i < n; i++) { const v = broken[(Math.random() * broken.length) | 0]; this.fx.grain((v.x + 0.5) / VOX, (v.y + 0.5) / VOX, (v.z + 0.5) / VOX, col01(v.c)); }
      this.fx.dust(x0, y0, z0, 8, dustC, 0.12, o3(0.4));
      this.fx.haze(x0, y0, z0, 6, dustC, 0.14, o3(0.3));
      return;
    }
    if (brk === 'crumble' && broken.length > 6) {
      // soil: a few clods (three-voxel cells, merged in pairs) that burst where they land
      const cells = new Map();
      for (const v of broken) { const k = ((v.x / 3) | 0) + ',' + ((v.y / 3) | 0) + ',' + ((v.z / 3) | 0); let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(v); }
      const lumps = [...cells.values()].sort((a, b) => b.length - a.length);
      let n = 0;
      for (let i = 0; i < lumps.length; i++) {
        const L = lumps[i];
        if (n < 5 && L.length >= 5) {
          if (i + 1 < lumps.length && chance(0.5)) { L.push(...lumps[i + 1]); lumps[i + 1] = []; }
          // (wave 14) they tumble off the face and drop at the mole's feet rather than fly into its face
          const sp = 0.25 + Math.random() * 0.5;
          this.bodies.spawn(L, { vel: [out[0] * sp + rand(-0.6, 0.6), out[1] * sp + rand(0.2, 0.9), out[2] * sp + rand(-0.6, 0.6)], bounce: 0.15, crumble: true, stay: 1, life: 2, mat: L[0].m });
          n++;
        } else if (L.length) { const v = L[0]; this.fx.chips((v.x + 0.5) / VOX, (v.y + 0.5) / VOX, (v.z + 0.5) / VOX, Math.min(3, L.length), col01(v.c), out); }
      }
      this.fx.dust(x0, y0, z0, 8, dustC, 0.14, o3(0.5));
      this.fx.haze(x0, y0, z0, 5, dustC, 0.12, o3(0.3));
      return;
    }
    // anything else (wood, small bites): lumps and grit
    this.lumps(broken, out);
  }

  /** Digging under a soft roof: grit trickles from it first; undermine it again and a lump drops. */
  undermine(broken) {
    let top = broken[0];
    for (const v of broken) if (v.y > top.y) top = v;
    const w = this.world, x = top.x, z = top.z, y = top.y + 1;
    const m = w.voxelAt(x, y, z);
    if (!m || !breakable(m) || m >= ORE_BASE || !MAT[m] || !['crumble', 'trickle', 'peel'].includes(MAT[m].brk)) return;
    // how wide is the hole under it (air two voxels down, in a ring 0.4 m out)
    let open = 0;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, xx = x + Math.round(Math.cos(a) * 6.5), zz = z + Math.round(Math.sin(a) * 6.5); if (!w.voxelAt(xx, y - 1, zz) && !w.voxelAt(xx, y - 2, zz)) open++; }
    if (open < 5) return;
    const L = (this.loose ||= []);
    const near = L.find((l) => Math.hypot(l.x - x, l.y - y, l.z - z) < 9);
    if (near) { if (!near.armed) { near.armed = true; near.t = Math.min(near.t, 0.6 + Math.random() * 0.7); this.audio.play('creak', { vol: 0.3, pitch: 1.3 }); } return; }
    if (L.length >= 3 || !chance(0.4)) return;
    L.push({ x, y, z, m, t: 3 + Math.random() * 2.5, armed: false });
    this.audio.play('trickle', { vol: 0.45 });
  }

  /** A loose patch of roof lets go: a ragged lump of it drops (and knocks the mole if it's under it). */
  dropRoof(l) {
    const R = 3 + Math.random() * 1.6;
    const vox = this.digger.bite(l.x + 0.5, l.y + R * 0.4, l.z + 0.5, R, null).filter((v) => !MAT[v.m]?.unbreakable);
    if (vox.length < 4) return;
    this.bodies.spawn(vox, { vel: [rand(-0.2, 0.2), -0.6, rand(-0.2, 0.2)], spin: [rand(-1, 1), rand(-1, 1), rand(-1, 1)], bounce: 0.1, crumble: true, life: 2, stay: 1, mat: vox[0].m });
    const x = (l.x + 0.5) / VOX, y = l.y / VOX, z = (l.z + 0.5) / VOX, c = col01(MAT[l.m].tones[1]);
    this.audio.play('collapse', { vol: 0.4 });
    this.fx.dust(x, y - 0.05, z, 12, c, 0.2, [0, -0.5, 0]);
    this.fx.haze(x, y - 0.1, z, 10, c, 0.25);
    this.shake(0.3);
    this.digger.loosen(vox);
    this.cracks?.refresh();
    const pl = this.player;
    if (Math.hypot(pl.pos.x - x, pl.pos.z - z) < 0.42 && y > pl.pos.y && y - pl.pos.y < 2.2) this.hurt(3 + Math.round(vox.length / 60), 'rock');
  }

  /** Every frame: loose grains slide, loose roofs trickle and drop, ore glints through thin rock. */
  digTick(dt) {
    const pl = this.player;
    this.pourT = (this.pourT || 0) - dt;
    if (this.pourT <= 0 && this.digger.pour?.q.length) {
      this.pourT = 0.08;
      const P = pl.pos;
      const moves = this.digger.settle(this.fx.lod < 1 ? 16 : 30, (x, y, z) => { const X = (x + 0.5) / VOX - P.x, Y = (y + 0.5) / VOX - P.y, Z = (z + 0.5) / VOX - P.z; return Math.abs(X) < 0.34 && Math.abs(Z) < 0.34 && Y > -0.06 && Y < 1; });
      for (let i = 0; i < moves.length; i += 2) { const v = moves[i]; this.fx.grain((v.x + 0.5) / VOX, (v.y + 0.5) / VOX, (v.z + 0.5) / VOX, col01(voxelColor(v.m, v.x, v.y, v.z, Math.random()))); }
      if (moves.length > 3 && chance(0.25)) this.audio.play('trickle', { vol: 0.3 });
    }
    if (this.loose?.length) {
      for (const l of this.loose) {
        l.t -= dt;
        if (chance(dt * (l.armed ? 26 : 8))) this.fx.grain((l.x + 0.5) / VOX + rand(-0.09, 0.09), l.y / VOX - 0.01, (l.z + 0.5) / VOX + rand(-0.09, 0.09), col01(MAT[l.m].tones[1]));
        if (l.t <= 0) { l.gone = true; if (l.armed || chance(0.3)) this.dropRoof(l); }
      }
      this.loose = this.loose.filter((l) => !l.gone && this.world.voxelAt(l.x, l.y, l.z));
    }
    // ore under a thin skin of rock glints in the lamp beam (its own timer: it used to share
    // ambient()'s, which then never fired)
    this.skinT = (this.skinT || 0) - dt;
    if (this.skinT <= 0) {
      this.skinT = 0.22;
      const e = pl.eye(), f = pl.forward(), w = this.world;
      for (const d of w.depositsNear(e.x, e.y, e.z, 2.2)) {
        const s = w.depState(d);
        if (s.taken || s.seen) continue;
        const dx = d.x - e.x, dy = d.y - e.y, dz = d.z - e.z, dl = Math.hypot(dx, dy, dz) || 1;
        if ((dx * f.x + dy * f.y + dz * f.z) / dl < 0.82) continue;
        const h = w.raycast(e.x, e.y, e.z, dx / dl, dy / dl, dz / dl, dl);
        if (!h || dl - h.dist > d.r + 0.16) continue;
        if (chance(0.5)) this.fx.twinkle(h.x - dx / dl * 0.01, h.y - dy / dl * 0.01, h.z - dz / dl * 0.01, col01(MAT[ORE_BASE + d.oreId].accent), 0.007);
        break;
      }
    }
  }

  /** Broken voxels fly out as a chunk; check ore around; stats. res: a pick blow's Dig result (debris by MAT.brk). */
  afterBreak(broken, out, power, tool, res = null) {
    if (!broken.length) return;
    const st = this.state;
    if (res) {
      this.act('dig', { mat: broken[0].m, n: broken.length, tool });
      st.data.stats.blocks += broken.length > 6 ? 1 : 0;
      this.debris(broken, out, res);
      this.digger.loosen(broken);
      this.cracks?.refresh();
      if (res.cracked === undefined) this.undermine(broken);
      // deposits round the whole bite (a big slab reaches past a metre from its first voxel)
      const c = this.centreOf(broken);
      const freed = this.ores.checkFree(c.x, c.y, c.z, tool, c.r + 0.6);
      if (freed.seenNew) this.revealed(freed.seenNew, this.target ? [this.target.x, this.target.y, this.target.z] : null);
      if (freed.tough) this.toughOre(freed.tough);
      for (const f of freed) this.popOre(f, out);
      return;
    }
    if (tool !== 'pick') { this.digger.loosen(broken); this.cracks?.refresh(); }
    this.act('dig', { mat: broken[0].m, n: broken.length, tool });
    st.data.stats.blocks += broken.length > 6 ? 1 : 0;
    this.lumps(broken, out);
    const { x, y, z, r } = this.centreOf(broken);
    const freed = this.ores.checkFree(x, y, z, tool, Math.min(3, r + 0.6));
    if (freed.seenNew) this.revealed(freed.seenNew, [x, y, z]);
    if (freed.tough) this.toughOre(freed.tough);
    for (const f of freed) this.popOre(f, out);
  }

  /** Middle of a set of voxels (m) and the radius that holds them. */
  centreOf(vox) {
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (const v of vox) { if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y; if (v.z < z0) z0 = v.z; if (v.z > z1) z1 = v.z; }
    return { x: (x0 + x1 + 1) / 2 / VOX, y: (y0 + y1 + 1) / 2 / VOX, z: (z0 + z1 + 1) / 2 / VOX, r: Math.hypot(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1) / 2 / VOX };
  }

  /** Broken bits as grit, and (a big bite) a few tumbling lumps of quarter-meter cells. */
  lumps(broken, out) {
    // grit: a spray of tiny chips for every broken bit
    {
      const v = broken[0];
      this.fx.chips((v.x + 0.5) / VOX, (v.y + 0.5) / VOX, (v.z + 0.5) / VOX, Math.min(14, 3 + broken.length), col01(v.c), out);
    }
    if (broken.length > 6) {
      // the plate crumbles as it comes out: a few tumbling lumps (quarter-meter cells), the rest grit
      const cells = new Map();
      for (const v of broken) {
        const k = (v.x >> 1) + ',' + (v.y >> 1) + ',' + (v.z >> 1);
        let c = cells.get(k);
        if (!c) cells.set(k, (c = []));
        c.push(v);
      }
      const lumps = [...cells.values()].sort((a, b) => b.length - a.length);
      // merge neighbouring cells pairwise so lumps aren't all perfect cubes
      let n = 0;
      for (let i = 0; i < lumps.length; i++) {
        const L = lumps[i];
        if (!L.length) continue;
        if (n < 6 && L.length >= 3) {
          const j = lumps.findIndex((o, k) => k > i && o.length && Math.abs(o[0].x - L[0].x) + Math.abs(o[0].y - L[0].y) + Math.abs(o[0].z - L[0].z) <= 3);
          if (j > 0 && chance(0.5)) { L.push(...lumps[j]); lumps[j] = []; }
          const sp = 0.6 + Math.random() * 1.2;
          this.bodies.spawn(L, { vel: [out[0] * sp + rand(-0.6, 0.6), out[1] * sp + rand(0.4, 1.6), out[2] * sp + rand(-0.6, 0.6)], life: 0.9 + Math.random() * 0.9, bounce: 0.45, mat: L[0].m });
          n++;
        } else {
          const v = L[0];
          this.fx.chips((v.x + 0.5) / VOX, (v.y + 0.5) / VOX, (v.z + 0.5) / VOX, Math.min(4, L.length), col01(v.c), out);
        }
      }
      const v0 = broken[(broken.length / 2) | 0];
      this.fx.dust((v0.x + 0.5) / VOX, (v0.y + 0.5) / VOX, (v0.z + 0.5) / VOX, 10, col01(MAT[v0.m]?.tones?.[1] ?? 0x806050), 0.18, [out[0] * 0.5, out[1] * 0.5, out[2] * 0.5]);
    } else if (broken.length) {
      const b = broken[0];
      this.fx.chips((b.x + 0.5) / VOX, (b.y + 0.5) / VOX, (b.z + 0.5) / VOX, 5, col01(b.c), out);
    }
  }

  /**
   * Breaking into ore (wave 14: no words): a bright chime and a sparkle, the seam shines (a ring of
   * light runs out over it from where it opened: TerrainMaterial reveal), glints burst out of it,
   * its own colour lights the rock round it for a moment, and the world holds its breath a beat.
   * at: where it opened (m), or the deposit's middle.
   */
  revealed(d, at = null, quiet = false) {
    const it = ITEMS[d.item];
    if (!it) return;
    const [x, y, z] = at || [d.x, d.y, d.z];
    const acc = MAT[ORE_BASE + d.oreId]?.accent ?? 0xffe8a0, c = col01(acc);
    const bright = c.map((v) => Math.min(1, v * 0.55 + 0.5));
    if (quiet) { this.audio.play('sparkle', { vol: 0.35 }); this.U.reveal.value.set(x, y, z, this.time); return; } // seen through the x-ray lamp
    this.audio.play('sparkle', { vol: 0.55 });
    this.sfx(['chime2', 'chime3'], { vol: 0.28, pitch: 1 + Math.random() * 0.1, reverb: 0.5, delay: 0.04 });
    this.sfx('n_glass', { vol: 0.14, pitch: 1.5, reverb: 0.45, delay: 0.17 });
    this.U.reveal.value.set(x, y, z, this.time);
    this.revealGlow = { x: x + (d.x - x) * 0.3, y: y + (d.y - y) * 0.3, z: z + (d.z - z) * 0.3, c, t: this.time };
    // glints burst out of the seam where it shows
    const e = this.player.eye();
    for (let i = 0; i < Math.round(14 * this.fx.lod); i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * Math.min(0.3, d.r + 0.08);
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.8, pz = z + Math.sin(a + 1.3) * r;
      const k = 0.02 + Math.random() * 0.02;
      setTimeout(() => { if (this.game.scene === this) this.fx.twinkle(px + (e.x - px) * k, py + (e.y - py) * k, pz + (e.z - pz) * k, i & 1 ? bright : c, 0.012 + Math.random() * 0.008); }, i * 45);
    }
    for (let k = 0; k < 6; k++) this.fx.glints(x, y, z, bright);
    // glinting slivers of it spray out of the opening
    const o = [e.x - x, e.y - y, e.z - z], ol = Math.hypot(...o) || 1;
    this.fx.shards(x, y, z, 10, bright, [o[0] / ol * 0.6, o[1] / ol * 0.6 + 0.3, o[2] / ol * 0.6]);
    this.hitStop = Math.max(this.hitStop || 0, 0.07);
    this.fovV -= 14;
    this.post.flash = Math.max(this.post.flash || 0, 0.07);
    this.post.flashColor = acc;
  }

  popOre(f, out) {
    if (this.clumps && !this.floor) {
      // the ore comes out wrapped in its rock: pick it up, chip it clean, bag it
      this.audio.play('ore_free');
      for (let k = 0; k < 6; k++) this.fx.glints(f.d.x, f.d.y, f.d.z);
      this.clumps.spawn(f, out);
      // (wave 14: no words) the clump glints where it lands and the crosshair offers to pick it up
      this.flags.firstOre = true;
      return;
    }
    const { d, s, voxels } = f;
    let pristine = f.pristine;
    // a lucky meal: better ore, and a better chance it comes out whole
    if (this.state.hasBuff('lucky')) { s.q = Math.min(100, s.q + 10); if (!pristine && s.q >= 85 && chance(0.2)) pristine = true; }
    const it = ITEMS[d.item];
    const glow = !!(ORES[d.oreId].glow);
    this.audio.play('ore_free');
    if (pristine) this.audio.play('pristine');
    for (let k = 0; k < 6; k++) this.fx.glints(d.x, d.y, d.z);
    this.fx.dust(d.x, d.y, d.z, 8, [0.6, 0.55, 0.5], 0.1, out);
    this.bodies.spawn(voxels, { vel: [out[0] * 2 + rand(-0.5, 0.5), 2.5, out[2] * 2 + rand(-0.5, 0.5)], glow, scale: 0.85, pickup: { id: d.item, q: Math.min(100, Math.round(s.q) + (this.game.daily?.cave.oreQ || 0)), p: pristine, delay: 0.5 } });
    if (!this.flags.firstOre) { this.flags.firstOre = true; this.say('ore1', `<b>${it?.name || 'Ore'}!</b>`, 'good', 10); }
  }

  collect(p) {
    const st = this.state;
    if (p.gold) {
      // (wave 22) coins out of a pot, a chest or a den
      st.addGold(p.gold, 'loot');
      this.audio.play('coins', { vol: 0.55, pitch: 0.95 + Math.random() * 0.15 });
      this.game.ui.pickup ? this.game.ui.pickup(null, p.gold, { gold: true }) : this.game.ui.toast(`+ <b>${p.gold} g</b>`, { kind: 'good' });
      return;
    }
    const it = ITEMS[p.id];
    if (!it) return;
    const counts = it.cat === 'mineral' || it.cat === 'gem';
    const to = st.canAdd ? this.whereTo(p.id) : 'bag';
    const fits = to === 'bag' || (!st.canAdd && !(counts && this.trip >= st.bagCapacity()));
    // no room: it goes to the trunk at home rather than being lost
    st.addItem(p.id, { ...(it.q ? { q: p.q, p: p.p } : {}), spill: true });
    if (!fits) this.game.ui.toast('<b>Sent home</b>', { icon: iconURL(p.id), kind: 'warn' });
    if (counts) { this.trip++; st.data.stats.ores++; if (p.p) st.data.stats.pristine++; this.tripItems.push(p.id); }
    this.tripValue += sellPrice(p.id, p.q, p.p);
    // (wave 21) finds picked up in a quick run climb a scale (Terraria/Stardew coin-chain feel): each
    // one a step higher, a soft bag thump under it; a pause resets the run
    const run = this.time - (this.pickRunT ?? -9) < 1.1 ? Math.min(7, (this.pickRun || 0) + 1) : 0;
    this.pickRun = run; this.pickRunT = this.time;
    const step = [0, 2, 4, 5, 7, 9, 11, 12][run];
    this.audio.play(it.cat === 'gem' || p.p ? 'pickup_gem' : 'pickup', { pitch: Math.pow(2, step / 12) * (0.97 + Math.random() * 0.06) });
    this.audio.noise?.({ color: 'brown', filter: 'lowpass', f: 260, dur: 0.07, vol: 0.13, a: 0.002 });
    const cat = it.cat === 'gem' ? 'gem' : it.cat === 'mineral' ? 'mineral' : it.cat === 'plant' ? 'plant' : null;
    if (cat) st.discover(cat, p.id);
    this.act(it.cat === 'gem' ? 'gem' : it.cat === 'mineral' ? 'ore' : it.cat === 'plant' || it.cat === 'ingredient' ? 'forage' : 'loot', { id: p.id, q: p.q, pristine: !!p.p });
    if (this.game.ui.pickup) this.game.ui.pickup(p.id, 1, { q: it.q ? p.q ?? 100 : undefined, p: !!p.p }); // (wave 22) the pickup feed: at once, with a count
    else this.game.ui.toast(`+ <b>${it.name}</b>${it.q ? ` ${p.q ?? 100}%` : ''}${p.p ? ' · <b>pristine</b>' : ''}`, { icon: iconURL(p.id), kind: 'good' });
    this.showBag();
    this.updateHotbar();
  }

  /** Where a find goes: 'bag', or null when the pack has no room or can't lift it. */
  whereTo(id) {
    const st = this.state;
    return st.canAdd(id, 1) && (st.canLift?.(id, 1) ?? true) ? 'bag' : null;
  }

  /**
   * The pack's weight, re-weighed a few times a second: { kg, carry, r, speed, jump, run, tier }.
   * Speaks up the first time it gets heavy (and the HUD's scale shows it).
   */
  weigh(dt) {
    this.loadT = (this.loadT || 0) - dt;
    if (!this.load || this.loadT <= 0) {
      this.loadT = 0.25;
      const st = this.state;
      this.load = st.bagLoad ? st.bagLoad() : { kg: 0, carry: 15, r: 0, speed: 1, jump: 1, run: true, tier: 'light' };
      this.game.ui.setLoad?.(this.load);
      const t = this.load.tier;
      if ((t === 'heavy' || t === 'over' || t === 'max') && !st.flag('tipHeavy')) {
        st.flag('tipHeavy', true);
        // (wave 12: shown, not told) a few words float up, and the load gauge on the pack pulses for a moment
        this.packWord('Heavy: no running', 'bad');
        const ob = this.game.ui.onboard, sp = ob?.spot?.('.pack-load');
        if (sp) setTimeout(() => sp.remove(), 4500);
      } else if (t === 'max' && this.lastTier !== 'max') this.packWord('Too heavy!', 'bad');
      this.lastTier = t;
    }
    return this.load;
  }

  /** A few floating words just in front of the mole (the pack's weight). */
  packWord(text, kind = 'info') {
    const cam = this.camera;
    if (!cam || !this.game.ui.floatText) return;
    cam.updateMatrixWorld();
    this.game.ui.floatText(text, cam.localToWorld(new THREE.Vector3(0, -0.12, -0.9)), { kind, life: 2.4, size: 0.85 });
  }

  /** Too heavy to pick something up (a short note, not every frame). */
  tooHeavy(id) {
    if ((this.heavyT || 0) > this.time) return;
    this.heavyT = this.time + 4;
    this.audio.play('ui_error');
    const it = ITEMS[id];
    this.game.ui.toast('<b>Too heavy!</b>', { kind: 'warn', icon: it ? iconURL(id) : undefined, dur: 2000 });
  }

  /** The bag strip: pockets used / pockets (or finds this trip / capacity on old inventories). */
  showBag() {
    const st = this.state, f = st.bagFill?.();
    if (f) this.game.ui.setBag?.(f.used, f.slots);
    else this.game.ui.setBag?.(this.trip, st.bagCapacity());
  }

  /** The backpack is full (a short note, not every frame). */
  bagFull(id) {
    if ((this.bagFullT || 0) > this.time) return;
    this.bagFullT = this.time + 4;
    this.audio.play('ui_error');
    import('../ui/Backpack.js').then((m) => { if (m.bagFullToast) m.bagFullToast(this.game, id); else this.say('bag', '<b>Pack full</b>', 'warn', 4); });
  }

  chiselHit(it) {
    const hit = this.target;
    if (!hit) return;
    const out = [hit.nx, hit.ny, hit.nz];
    const px = (hit.vx + 0.5 + hit.nx * 0.5) / VOX, py = (hit.vy + 0.5 + hit.ny * 0.5) / VOX, pz = (hit.vz + 0.5 + hit.nz * 0.5) / VOX;
    if (this.vm) this.vm.impact('chisel', 0.4);
    this.energy(0.12);
    if (hit.m >= ORE_BASE) { this.audio.play('chisel', { vol: 0.5 }); this.fx.glints(px, py, pz); return; }
    if (!breakable(hit.m)) { this.audio.play('clang', { vol: 0.4 }); return; }
    const broken = this.digger.chisel(hit.vx, hit.vy, hit.vz);
    // a fine chisel takes a second voxel next to it
    if ((it.power || 0.5) > 1) { const v2 = this.world.raycast(this.player.eye().x, this.player.eye().y, this.player.eye().z, ...this.player.forward().toArray(), REACH); if (v2 && breakable(v2.m) && v2.m < ORE_BASE) broken.push(...this.digger.chisel(v2.vx, v2.vy, v2.vz)); }
    this.audio.play('chisel');
    this.fx.chips(px, py, pz, 3, col01(MAT[hit.m].tones[2]), out);
    this.afterBreak(broken, out, 0.3, 'chisel');
  }

  brushHit(it) {
    this.events(this.enemies?.brushAt?.(this.player.eye(), this.player.forward(), this.reach()));
    const hit = this.target;
    if (!hit) return;
    const px = (hit.vx + 0.5 + hit.nx * 0.5) / VOX, py = (hit.vy + 0.5 + hit.ny * 0.5) / VOX, pz = (hit.vz + 0.5 + hit.nz * 0.5) / VOX;
    this.energy(0.03);
    if (chance(0.4)) this.audio.play('brush', { vol: 0.5 });
    this.fx.dust(px, py, pz, 2, [0.62, 0.55, 0.46], 0.06, [hit.nx * 0.5, hit.ny * 0.5 + 0.2, hit.nz * 0.5]);
    const m = hit.m;
    if (MAT[m]?.gran || m === M.MOSS) {
      // loose stuff sweeps away
      this.afterBreak(this.digger.chisel(hit.vx, hit.vy, hit.vz), [hit.nx, hit.ny, hit.nz], 0.1, 'brush');
      return;
    }
    // brushing around ore loosens it (it pops at a lower exposure, pristine)
    for (const d of this.world.depositsNear(px, py, pz, 0.6)) {
      const s = this.world.depState(d);
      if (s.taken) continue;
      s.brushed = Math.min(1, s.brushed + (it.power || 1) * 0.08);
      if (chance(0.3)) this.fx.glints(d.x, d.y, d.z);
      const freed = this.ores.checkFree(d.x, d.y, d.z, 'brush');
      for (const f of freed) this.popOre(f, [hit.nx, hit.ny, hit.nz]);
    }
  }

  drillHit(it) {
    const hit = this.target;
    if (!hit) return;
    const cx = hit.vx + 0.5, cy = hit.vy + 0.5, cz = hit.vz + 0.5;
    const r = (1.5 + (it.power || 3) * 0.25) * (VOX / 8);
    const res = this.digger.drill(cx, cy, cz, r);
    const px = (hit.vx + 0.5) / VOX, py = (hit.vy + 0.5) / VOX, pz = (hit.vz + 0.5) / VOX;
    this.enemies?.noise?.(px, py, pz, 4, 'dig');
    this.energy(0.08);
    if (chance(0.5)) this.audio.play('hit', { snd: 'stone', vol: 0.4 });
    this.fx.sparks(px, py, pz, 3, [1, 0.7, 0.3], [hit.nx, hit.ny, hit.nz], 3);
    this.fx.dust(px, py, pz, 2, col01(MAT[hit.m]?.tones?.[1] ?? 0x806050), 0.05, [hit.nx, hit.ny, hit.nz]);
    // the drill gouges the ore it touches (quality) and cracks it a little each bite; it never shatters
    res.ore.forEach((o, i) => {
      const r2 = this.ores.hitOre(o.x, o.y, o.z, 0.5 * this.bonus('clean'), i === 0 ? 0.35 : 0);
      if (r2?.broke) this.oreBreak(r2.d, (o.x + 0.5) / VOX, (o.y + 0.5) / VOX, (o.z + 0.5) / VOX, [hit.nx, hit.ny, hit.nz], MAT[o.m]);
    });
    this.shake(0.12);
    this.kick.set((Math.random() - 0.5) * 0.006, (Math.random() - 0.5) * 0.006, 0);
    this.afterBreak(res.broken, [hit.nx, hit.ny, hit.nz], 0.5, 'drill');
  }

  // ------------------------------------------------------------------ explosions
  /**
   * A blast at (x, y, z) meters with radius r: a round crater (bedrock, burrow and lift timbers
   * hold), flying rock, ore shaken loose, enemies and the mole hurt by distance. power scales damage.
   */
  blast(x, y, z, r, power = 1) {
    this.act('blast', { r, power });
    const w = this.world, R = r * VOX, cx = x * VOX, cy = y * VOX, cz = z * VOX;
    const broken = [];
    for (let vz = Math.floor(cz - R); vz <= cz + R; vz++) for (let vy = Math.floor(cy - R); vy <= cy + R; vy++) for (let vx = Math.floor(cx - R); vx <= cx + R; vx++) {
      const d = Math.hypot(vx + 0.5 - cx, vy + 0.5 - cy, vz + 0.5 - cz) / R;
      if (d > 1 - h3(vx, vy, vz, 13) * 0.18) continue; // a ragged rim
      const m = w.voxelAt(vx, vy, vz);
      if (!breakable(m) || m >= ORE_BASE || m === M.TIMBER || m === M.BOARDS) continue;
      broken.push({ x: vx, y: vy, z: vz, m, c: voxelColor(m, vx, vy, vz, h3(vx, vy, vz, 1)) });
      w.setVoxel(vx, vy, vz, 0);
    }
    // the ore inside the blast comes loose (chipped a little), debris flies outward
    const pl = this.player, e = pl.eye();
    const out = [e.x - x, e.y - y, e.z - z]; const ol = Math.hypot(...out) || 1;
    if (broken.length) this.afterBreak(broken.slice(0, 600), out.map((v) => v / ol), power, 'blast');
    for (const d of w.depositsNear(x, y, z, r + 0.4)) { const s = w.depState(d); if (!s.taken) s.q = Math.max(5, s.q - 12 * power * this.bonus('clean')); }
    for (const f of this.ores.checkFree(x, y, z, 'blast')) this.popOre(f, out.map((v) => v / ol));
    this.fx.sparks(x, y, z, 40, [1, 0.75, 0.35], [0, 0, 0], 7);
    this.fx.dust(x, y, z, 30, [0.55, 0.47, 0.4], r * 0.6);
    this.U.hit.value.set(x, y, z, 1);
    this.audio.play('explode', { vol: 1 });
    this.enemies?.blast?.(x, y, z, r, power);
    const dist = Math.hypot(pl.pos.x - x, pl.pos.y + 0.4 - y, pl.pos.z - z);
    this.shake(clamp(1.2 - dist / (r * 6), 0.2, 1));
    if (dist < r * 1.3) {
      this.hurt(Math.round(18 * power * (1 - dist / (r * 1.3)) + 4), 'blast');
      const k = 5 * (1 - dist / (r * 1.3));
      pl.vel.add(new THREE.Vector3(pl.pos.x - x, Math.max(0.6, pl.pos.y + 0.4 - y), pl.pos.z - z).normalize().multiplyScalar(k));
    }
    return broken.length;
  }

  // ------------------------------------------------------------------ building (Build.js, building part)
  /** R, or tapping the build slot again: the block picker (blocks, shapes, crafting). */
  cycleBuild() {
    this.audio.play('ui_click', { pitch: 0.9 });
    this.builder?.openPicker('blocks');
  }

  /**
   * Every frame (from update): the build module (made on the first frame) plans the ghost, picks
   * the dig slot's tool, cracks placed blocks, lights torches, gathers blocks from digging.
   */
  makeBuilder() {
    if (this.builder !== undefined && this.builder !== null) return;
    try {
      this.builder = new Build({ scene: this.scene, scene3: this.scene, world: this.world, U: this.U, fx: this.fx, bodies: this.bodies, audio: this.audio, state: this.state, ui: this.game.ui, player: this.player, plan: this.world.plan, owner: this });
      this.builder.prepare?.();
      this.updateHotbar();
    } catch (e) { console.warn('build failed', e); this.builder = false; }
  }
  updateGhost(hide) {
    if (this.builder == null) this.makeBuilder();
    if (!this.builder) return;
    const dt = Math.min(0.1, this.time - (this.buildT ?? this.time));
    this.buildT = this.time;
    this.events(this.builder.update(dt, { hide }));
  }

  /** The build slot's click: a door, chest or workbench under the crosshair gets used, else the block goes down. */
  build() {
    if (this.builder) this.builder.place();
  }

  placeStake() {
    const st = this.state, hit = this.target;
    if (!hit || !st.count('glow_stake')) return;
    const x = (hit.vx + 0.5 + hit.nx * 0.6) / VOX, y = (hit.vy + 0.5 + hit.ny * 0.6) / VOX, z = (hit.vz + 0.5 + hit.nz * 0.6) / VOX;
    st.removeItem('glow_stake', 1);
    this.stakes.push({ x, y, z });
    this.world.plan.lights.push({ x, y, z, c: [0.45, 0.85, 0.7], r: 6, stake: true });
    this.audio.play('glow');
    if (this.vm) this.vm.swing('stake', 0.18);
    this.updateHotbar();
  }

  eatBest() {
    const f = this.bestFood();
    if (!f) { this.say('nofood', '<b>No snacks</b>', 'warn'); return; }
    if (this.eatSeq && !this.eatSeq.over) return;
    // (wave 16) lift, three bites, a happy bob and a warm glow; the meal counts once it's eaten
    this.eatSeq = startEating(this.game, this.vm, f.id, { onDone: (id) => { this.game.eat(id); this.updateHotbar(); } });
    if (!this.eatSeq) { this.game.eat(f.id); this.updateHotbar(); }
  }

  hurt(n, kind, guarded = false) {
    if (n <= 0) return;
    const st = this.state;
    n /= (st.skill?.('hide') || 1) * (kind === 'fall' ? st.skill?.('fall') || 1 : 1);
    this.state.useEnergy(n);
    this.act('hurt', { n, by: kind });
    this.eatSeq?.cancel(); // a blow knocks the snack away from your mouth
    if (guarded) return; // the block already rang
    this.audio.play('hurt');
    this.shake(0.5);
    if (this.vm) this.vm.hurt();
    this.post.flash = 0.35;
    this.post.flashColor = 0xff3a20;
  }

  interact() {
    const pl = this.player;
    // pick a plant, catch a critter
    {
      const eye = pl.eye(), f = pl.forward(), reach = this.reach(), near = this.useReach(eye, f, reach); // (not past a tame raptor)
      const pr = this.firstDig?.use?.(eye, f, near);
      if (pr) { this.events(pr); return; }
      const cl = this.clumps?.use(eye, f, near);
      if (cl) { this.events(cl); return; }
      for (const mod of [this.floor, this.traders, this.ruins, this.builder]) { // builder: doors, chests, the workbench
        const r = mod?.use?.(eye, f, near);
        if (r) { this.events(Array.isArray(r) ? r : [r]); if (this.vm) this.vm.impact('none', 0.3); return; }
      }
      const got = this.props?.use?.(eye, f, near);
      if (got) { this.events([got]); if (this.vm) this.vm.impact('none', 0.3); return; }
      const evs = this.enemies?.catch?.(eye, f, reach, this.slotName);
      if (evs && evs.length) { this.events(evs); if (this.vm) this.vm.impact('none', 0.3); return; }
      const hv = this.harvest?.use(eye, f, near); // pluck a plant, take salt, comb, eggs... (veg/harvest.js)
      if (hv) { this.events(hv); return; }
    }
    // the burrow door at the end of a tunnel
    if (this.target && this.target.m === M.DOOR) {
      let best = null, bd = 1e9;
      for (const m of this.world.plan.mouths) { const d = Math.hypot((m.x0 + m.x1) / 2 - pl.pos.x, (m.z0 + m.z1) / 2 - pl.pos.z); if (d < bd) { bd = d; best = m; } }
      if (best) { this.audio.play('door'); this.goHome(best.wall, best.t); }
      return;
    }
    // ring a lift's bell: ride home, to town, or to any lift found so far
    const L = this.liftNear();
    if (L) {
      if (discoverLift(this.state, L)) this.liftFound(L);
      // a checkpoint: the first ring of its bell unlocks it (and only then does the map open)
      if (!liftUnlocked(this.state, L.id)) { this.unlockCheckpoint(L); return; }
      openLiftPanel(this.game, L.id, { title: L.name, sub: `${L.depth} m · an old miners' lift. Where to?`, onRide: (id) => this.rideLift(id) });
    }
  }

  /** The lift whose cage the mole is standing at (within reach), or null. */
  liftNear() {
    const pl = this.player;
    for (const L of this.world.plan.lifts) if (Math.abs(L.y - pl.pos.y) < 1.6 && Math.hypot(L.x - pl.pos.x, L.z - pl.pos.z) < 2.0) return L;
    return null;
  }
  liftFound(L) {
    this.audio.play('ding');
    this.audio.play('bell', { vol: 0.4 });
    // (wave 12: shown, not told) a few words over the cage, and its bell glints for a while
    const at = new THREE.Vector3(L.x, L.y + 1.5, L.z);
    this.game.ui.floatText?.(liftUnlocked(this.state, L.id) ? 'Ring to ride home' : 'Ring: a checkpoint', at, { kind: 'reveal', life: 3, size: 0.9 });
    for (let k = 0; k < 8; k++) setTimeout(() => { if (this.game.scene === this) this.fx.glints(L.x + rand(-0.3, 0.3), L.y + 1.1 + rand(0, 0.4), L.z + rand(-0.3, 0.3)); }, k * 350);
  }
  /** Ring a locked lift's bell: the chain drops, the lamp lights, it's a checkpoint now. */
  unlockCheckpoint(L) {
    if (!unlockLift(this.state, L.id)) return;
    this.audio.play('bell', { vol: 0.8 });
    this.audio.play('clunk', { vol: 0.7 });
    this.audio.play('success', { vol: 0.6 });
    this.shake?.(0.2);
    const p = this.player.pos;
    for (let i = 0; i < 18; i++) this.fx?.spawn?.({ x: L.x + (Math.random() - 0.5) * 0.8, y: L.y + 1 + Math.random() * 1.2, z: L.z + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 1.5, vy: 1 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 1.5, life: 0.9, size: 0.03, color: [1, 0.85, 0.4], glow: true, drag: 2 });
    void p;
    this.act('lift_unlock', { id: L.id, zone: L.zone });
    this.game.ui.toast(`<b>Checkpoint</b> · ${L.depth} m`, { kind: 'good', dur: 2600 });
    this.state.save?.();
    setTimeout(() => { if (!this.leaving && this.game.scene === this) openLiftPanel(this.game, L.id, { title: L.name, sub: `${L.depth} m · checkpoint unlocked. Where to?`, onRide: (id) => this.rideLift(id) }); }, 900);
  }
  rideLift(id) {
    if (this.leaving) return;
    this.leaving = true;
    this.world.saveEdits();
    this.state.data.stats.trips++;
    rideTo(this.game, id);
  }

  /** Discovery of stations, the town gate, the way back home, zone changes, energy. */
  updateProgress(dt) {
    const pl = this.player, st = this.state, plan = this.world.plan, g = this.game;
    if (this.leaving) return;
    // back into the burrow through a tunnel mouth
    for (const mth of plan.mouths) {
      const b = mth;
      const inX = pl.pos.x > b.x0 - 0.1 && pl.pos.x < b.x1 + 0.1, inZ = pl.pos.z > b.z0 - 0.1 && pl.pos.z < b.z1 + 0.1;
      if (!inX || !inZ || pl.pos.y > 0.6) continue;
      const toward = -(b.dir[0] * (pl.pos.x - (b.x0 + b.x1) / 2) + b.dir[2] * (pl.pos.z - (b.z0 + b.z1) / 2));
      const moving = -(b.dir[0] * (pl.vel.x + this.wish.x) + b.dir[2] * (pl.vel.z + this.wish.z));
      if (toward > 0.18 && moving > 0.2 && this.time > 1.5) { this.goHome(mth.wall, mth.t); return; }
    }
    // the town gate
    const T = plan.town;
    if (Math.hypot(pl.pos.x - (T.x + 1.6), pl.pos.y - T.y, pl.pos.z - (T.z - 1.2)) < 2.6) {
      if (!st.flag('escaped')) {
        st.flag('escaped', true);
        st.learn('elevator');
        this.audio.play('fanfare');
        this.leave('town', { from: 'escape' }, { transition: 'fade', dur: 1.2, color: 0xfff0d0 });
        return;
      }
    }
    // lifts: walking into one's room remembers it
    for (const L of plan.lifts) {
      if (Math.abs(L.y - pl.pos.y) > 2.5 || Math.hypot(L.x - pl.pos.x, L.z - pl.pos.z) > 2.6) continue;
      placeLift(st, L);
      if (discoverLift(st, L)) {
        this.liftFound(L);
        if (L.id[0] === 's' && !this.deep.stations.includes(+L.id.slice(1))) this.deep.stations.push(+L.id.slice(1));
      }
    }
    // zones and depth
    const depth = Math.max(0, -pl.pos.y);
    const zone = zoneAt(depth);
    // each stratum has its own light; under water the view goes murky
    this.post.grade = EngineFx.ZONE_GRADES?.[zone] || this.post.grade;
    this.post.underwater = this.fluids?.uwK ?? (pl.headUnder ? 1 : 0); // Fluids fades it in and out
    if (zone !== this.zone) {
      this.zone = zone;
      st.data.zoneMax = Math.max(st.data.zoneMax || 1, zone);
      this.music = 'mine';
      g.ui.setDepth(`<b>${Math.floor(depth)} m</b><br>${ZONES[zone].name}`);
      if (this.time > 1) this.say('zone' + zone, `<b>${ZONES[zone].name}</b>`, 'good', 999);
    }
    // biomes: the light and fog lean their way; the first visit to each gets a word
    if ((this.bioT = (this.bioT || 0) - dt) <= 0) {
      this.bioT = 0.3;
      const b = biomeAt(plan, pl.pos.x, pl.pos.y + 0.5, pl.pos.z);
      if (b !== this.biome) {
        this.biome = b;
        const seen = (st.data.biomes ||= {});
        if (b && !seen[BIOMES[b].id] && this.time > 1) { seen[BIOMES[b].id] = 1; this.say('bio' + b, `<b>${BIOMES[b].name}</b>`, 'good', 999); }
      }
    }
    {
      const B = BIOMES[this.biome || 0], A = AMBIENT[zone], F = FOG[zone];
      const k = this.lightInit ? 1 - Math.exp(-dt * 1.2) : 1;
      this.lightInit = true;
      const amb = this.U.ambient.value, fog = this.U.fogCol.value;
      amb.setRGB(amb.r + (A[0] + (B ? B.tint[0] : 0) - amb.r) * k, amb.g + (A[1] + (B ? B.tint[1] : 0) - amb.g) * k, amb.b + (A[2] + (B ? B.tint[2] : 0) - amb.b) * k);
      fog.setRGB(fog.r + (F[0] + (B ? B.fog[0] : 0) - fog.r) * k, fog.g + (F[1] + (B ? B.fog[1] : 0) - fog.g) * k, fog.b + (F[2] + (B ? B.fog[2] : 0) - fog.b) * k);
      this.scene.background.copy(fog);
    }
    st.data.deepest = Math.max(st.data.deepest || 0, depth);
    // energy
    if (st.energy <= 0 && !this.fainting) this.faint();
    else if (st.energy < 25 && !this.flags.low) {
      // (wave 12: shown, not told) a few words, and the lamp gauge and the snack pulse for a moment
      this.flags.low = true;
      if ((this.lowT ?? -999) < this.time - 60) {
        this.lowT = this.time;
        this.packWord('Low energy: eat', 'bad');
        const ob = this.game.ui.onboard, sp = [ob?.spot?.('.stam'), ob?.spot?.('snack')];
        setTimeout(() => sp.forEach((x) => x?.remove()), 4500);
      }
    }
    else if (st.energy > 40) this.flags.low = false;
    // remember explored cells for the radar
    this.exploreT = (this.exploreT || 0) - dt;
    if (this.exploreT <= 0) { this.exploreT = 0.25; this.explore(); }
  }

  goHome(wall, t) {
    if (this.floor) { this.leave('home', { from: 'lift' }); return; } // (wave 22) out of the floors: the lift brings you up
    this.leave('home', { from: 'tunnel', wall, t });
  }
  /** Radar's "Head home": back to the burrow by the tunnel we came out of. */
  headHome() {
    if (this.leaving) return;
    this.say('home', `<b>${this.trip}</b> finds home`, 'good', 1);
    this.goHome(this.lastMouth.wall, this.lastMouth.t);
  }
  /** (wave 22) Down the ladder to floor n (FloorRun's way down): a quick fade, the next floor fresh. */
  descend(n) {
    if (this.leaving) return;
    this.leaving = true;
    this.state.data.stats.floors = (this.state.data.stats.floors || 0) + 1;
    this.game.goto('deep', { from: 'floor', floor: n }, { transition: 'fade', dur: 0.4, color: 0x0a0605 });
  }

  leave(scene, params, opts = { transition: 'fade' }) {
    if (this.leaving) return;
    this.leaving = true;
    this.world.saveEdits();
    this.state.data.stats.trips++;
    this.game.goto(scene, params, opts);
  }

  faint() {
    this.fainting = true;
    const st = this.state;
    st.data.stats.faints++;
    this.audio.play('faint');
    this.say('faint', '<b>Blacked out</b>', 'bad', 1);
    // lose half of this trip's finds
    const lost = this.tripItems.filter((_, i) => i % 2 === 1);
    for (const id of lost) st.removeItem(id, 1);
    this.trip -= lost.length;
    st.data.energy = Math.round(st.data.maxEnergy * 0.5);
    // [stamina hook] the eyes close first (ui/Stamina.js), then home
    const home = () => this.goHome(this.lastMouth.wall, this.lastMouth.t);
    if (this.game.ui.status?.blackout) { st.data.energy = 0; this.game.ui.status.blackout(() => { st.data.energy = Math.round(Math.min(st.energyCap, st.data.maxEnergy * 0.5)); home(); }); }
    else home();
  }

  explore() {
    const pl = this.player, w = this.world;
    const ex = this.explored;
    const cx = Math.floor(pl.pos.x), cy = Math.floor(pl.pos.y + 0.4), cz = Math.floor(pl.pos.z);
    let fresh = 0;
    const R = Math.round(3 * (this.state.skill?.('ink') || 1)); // cave sense inks more around you
    for (let dz = -R; dz <= R; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx, y = cy + dy, z = cz + dz;
      const m = w.voxelAt(Math.floor((x + 0.5) * VOX), Math.floor((y + 0.5) * VOX), Math.floor((z + 0.5) * VOX));
      const v = !m ? 1 : m === M.WATER ? 2 : m === M.LAVA ? 3 : 0;
      const k = x + ',' + y + ',' + z;
      if (v) { if (!ex[k]) fresh++; if (ex[k] !== v) { ex[k] = v; this.exploreGen = (this.exploreGen || 0) + 1; } } // only open space is remembered; rock is everything else
    }
    if (fresh) this.act('explore', { zone: zoneAt(-pl.pos.y), biome: this.biome || 0, cell: cx + ',' + cy + ',' + cz, n: fresh });
    // places: walking into a burrow, a ruin, Deep Town's hall or a lift room
    const plan = w.plan, near = (this.nearPlaces ||= new Set());
    const at = (id, x, y, z, r) => {
      const d = Math.hypot(x - pl.pos.x, (y - pl.pos.y) * 1.5, z - pl.pos.z);
      if (d < r && !near.has(id)) { near.add(id); this.act('reach', { place: id }); }
      else if (d > r + 3) near.delete(id);
    };
    for (const r of plan.ruins || []) at(r.id, r.x, r.y, r.z, r.r + 1);
    for (const L of plan.lifts) at(L.id, L.x, L.y, L.z, 2.6);
    at('town', plan.town.x, plan.town.y, plan.town.z, 8);
  }

  /** Data for the radar (see docs/DEEP.md). */
  radar(o = {}) {
    const pl = this.player, plan = this.world.plan, ex = this.explored;
    const size = o.survey ? 160 : 48, cell = 1, half = size / 2;
    const px = Math.floor(pl.pos.x), pz = Math.floor(pl.pos.z), py = o.survey && o.y !== undefined ? Math.floor(o.y) : Math.floor(pl.pos.y + 0.4);
    // the explored grid only changes when the mole moves a cell or inks new ones (the radar asks 10× a second)
    const gk = size + ':' + px + ',' + py + ',' + pz + ':' + (this.exploreGen || 0);
    let data = this.radarGrid?.k === gk ? this.radarGrid.data : null;
    if (!data) {
      data = new Uint8Array(size * size);
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const x = px - half + i, z = pz - half + j;
        let v = 0;
        for (let dy = -2; dy <= 2 && v !== 1; dy++) { const e = ex[x + ',' + (py + dy) + ',' + z]; if (e && (!v || e < v)) v = e; }
        data[i + j * size] = v;
      }
      if (!o.survey) this.radarGrid = { k: gk, data };
    }
    const markers = [];
    if (!this.floor) {
      markers.push({ kind: 'home', x: this.W / 2, y: 1, z: this.D / 2, label: 'Home' });
      markers.push({ kind: 'town', x: plan.town.x, y: plan.town.y, z: plan.town.z, label: 'Deep Town' });
    } else markers.push(...this.floor.radarMarkers(pl.pos));
    // lifts: known ones by name, unknown ones nearby as a faint signal to dig toward
    const known = new Set(liftState(this.state).map((l) => l.id));
    for (const L of plan.lifts) {
      if (known.has(L.id)) markers.push({ kind: 'station', x: L.x, y: L.y, z: L.z, label: L.name });
      else if (Math.hypot(L.x - pl.pos.x, (L.y - pl.pos.y) * 1.5, L.z - pl.pos.z) < (o.survey ? 60 : 26)) markers.push({ kind: 'station', x: L.x, y: L.y, z: L.z, label: '? lift', color: '#8a7a5a' });
    }
    for (const a of plan.areas) {
      const d = Math.hypot(a.x - pl.pos.x, (a.y - pl.pos.y) * 1.5, a.z - pl.pos.z);
      if (d > (o.survey ? 400 : 34)) continue;
      const it = ITEMS[a.item];
      const c = it?.icon?.ore?.[0] ?? it?.icon?.c?.[0] ?? 0xcccccc;
      markers.push({ kind: 'ore', x: a.x, y: a.y, z: a.z, label: it?.name || a.item, color: '#' + c.toString(16).padStart(6, '0') });
    }
    for (const dz of plan.dangers) {
      const d = Math.hypot(dz.x - pl.pos.x, (dz.y - pl.pos.y) * 1.5, dz.z - pl.pos.z);
      if (d > (o.survey ? 400 : 40)) continue;
      markers.push({ kind: 'danger', x: dz.x, y: dz.y, z: dz.z, r: dz.r, label: dz.kind === 'lava' ? 'Lava' : dz.kind === 'water' ? 'Flooded cave' : dz.kind === 'nest' ? 'Nest' : 'Gas', color: dz.kind === 'water' ? '#4aa8ff' : '#ff4a3a' });
    }
    for (const s of this.stakes) markers.push({ kind: 'stake', x: s.x, y: s.y, z: s.z });
    if (this.enemies?.radarMarkers) markers.push(...this.enemies.radarMarkers(pl.pos));
    if (this.wardens) markers.push(...this.wardens.radarMarkers(pl.pos));
    if (this.ruins?.radarMarkers) markers.push(...this.ruins.radarMarkers(pl.pos, !!o.survey));
    if (this.traders?.radarMarkers) markers.push(...this.traders.radarMarkers(pl.pos, !!o.survey));
    return { x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, heading: pl.yaw, range: o.survey ? half * cell : 22, explored: { size, cell, data, ox: px - half, oz: pz - half }, markers };
  }

  ambient(dt) {
    const pl = this.player, eye = pl.eye();
    // hidden ore glints through the rock it's buried in (only ore close under the surface)
    this.glintT = (this.glintT || 0) - dt;
    if (this.glintT <= 0) {
      this.glintT = 0.14;
      const nose = this.bonus('glint') * (this.state.hasBuff('sense') ? 1.4 : 1);
      const ds = this.world.depositsNear(eye.x, eye.y, eye.z, 6.5 * nose);
      const d = ds[(Math.random() * ds.length) | 0];
      if (d && !this.world.depState(d).taken) {
        const dx = eye.x - d.x, dy = eye.y - d.y, dz = eye.z - d.z, l = Math.hypot(dx, dy, dz) || 1;
        // walk from the ore toward the mole until open space: that's the rock face it shows on
        for (let t = d.r; t < Math.min(1.1 * nose, l); t += 1 / VOX) {
          const x = d.x + (dx / l) * t + rand(-0.12, 0.12), y = d.y + (dy / l) * t + rand(-0.12, 0.12), z = d.z + (dz / l) * t + rand(-0.12, 0.12);
          if (this.world.solidAt(x, y, z)) continue;
          const c = col01(MAT[ORE_BASE + d.oreId]?.accent ?? 0xffffff);
          // a faint pale sparkle on the rock over it (wave 14: a small cross, not a blob)
          this.fx.twinkle(x - (dx / l) * 0.03, y - (dy / l) * 0.03, z - (dz / l) * 0.03, c.map((v) => Math.min(1, v * 0.6 + 0.45)), 0.006);
          break;
        }
      }
    }
    this.oreSense(dt, eye);
    // dust motes in the lamp beam
    if (chance(dt * 14)) {
      const f = pl.forward();
      const d = rand(0.4, 3);
      this.fx.mote(eye.x + f.x * d + rand(-0.6, 0.6), eye.y + f.y * d + rand(-0.4, 0.4), eye.z + f.z * d + rand(-0.6, 0.6));
    }
    // lanterns flicker embers, lava spits
    for (const l of this.world.plan.lights) {
      if (Math.abs(l.x - eye.x) > 12 || Math.abs(l.z - eye.z) > 12 || Math.abs(l.y - eye.y) > 8) continue;
      if (l.lava && chance(dt * 3)) this.fx.ember(l.x + rand(-2, 2), l.y + 0.3, l.z + rand(-2, 2));
      if (l.lantern && chance(dt * 0.8)) this.fx.firefly(l.x + rand(-0.5, 0.5), l.y + rand(-0.3, 0.3), l.z + rand(-0.5, 0.5), [1, 0.75, 0.35]);
      if (l.stake && chance(dt * 1.2)) this.fx.firefly(l.x, l.y, l.z, [0.5, 1, 0.8]);
    }
  }

  /**
   * (wave 14) Reading ore without words. Seams already open catch the helmet lamp from across a cave:
   * now and then one in the beam (up to ~11 m) throws a glint the size of what the eye can see from
   * there. A pocket still hidden close under the rock nearby gives a faint tinkle now and then (from
   * its side, quicker and a little louder the closer you get) with a pale sparkle on the face over it.
   */
  oreSense(dt, eye) {
    const w = this.world, f = this.player.forward();
    // glints off open seams in the lamp
    this.farT = (this.farT || 0) - dt;
    if (this.farT <= 0) {
      this.farT = 0.16;
      const R = Math.min(11, 5 + this.state.lightRadius());
      const ds = w.depositsNear(eye.x, eye.y, eye.z, R).filter((d) => { const s = w.depState(d); return s.seen && !s.taken; });
      for (let tries = 0; tries < 3 && ds.length; tries++) {
        const d = ds[(Math.random() * ds.length) | 0];
        const dx = d.x - eye.x, dy = d.y - eye.y, dz = d.z - eye.z, dl = Math.hypot(dx, dy, dz) || 1;
        if (dl < 1.2 || (dx * f.x + dy * f.y + dz * f.z) / dl < 0.8) continue;
        const h = w.raycast(eye.x, eye.y, eye.z, dx / dl, dy / dl, dz / dl, dl + 0.3);
        if (!h || h.m < ORE_BASE) continue;
        const c = col01(MAT[h.m]?.accent ?? 0xffffff).map((v) => Math.min(1, v * 0.5 + 0.55));
        const back = Math.min(0.08, h.dist * 0.02);
        this.fx.twinkle(h.x - (dx / dl) * back, h.y - (dy / dl) * back, h.z - (dz / dl) * back, c, 0.006 + h.dist * 0.0045);
        break;
      }
    }
    // hidden pockets close under the rock: a faint tinkle and a sparkle on the face
    this.pocketT = (this.pocketT ?? 1) - dt;
    if (this.pocketT > 0) return;
    this.pocketT = 0.45;
    const nose = this.bonus('glint') * (this.state.hasBuff('sense') ? 1.4 : 1);
    let best = null;
    for (const d of w.depositsNear(eye.x, eye.y, eye.z, 3.4 * nose)) {
      const s = w.depState(d);
      if (s.taken || s.seen) continue;
      const dx = eye.x - d.x, dy = eye.y - d.y, dz = eye.z - d.z, l = Math.hypot(dx, dy, dz) || 1;
      // the face over it: from the ore toward the mole until open air, no more than a skin away
      for (let t = d.r; t < Math.min(1.0 * nose, l); t += 1 / VOX) {
        const x = d.x + (dx / l) * t, y = d.y + (dy / l) * t, z = d.z + (dz / l) * t;
        if (w.solidAt(x, y, z)) continue;
        const dist = l - t;
        if (!best || dist < best.dist) best = { d, x, y, z, dist, dx: -dx / l, dz: -dz / l };
        break;
      }
    }
    if (!best) { this.pocketNext = 0; return; }
    this.pocketNext = (this.pocketNext || 0) - 0.45;
    if (this.pocketNext > 0) return;
    const k = 1 - Math.min(1, best.dist / (3.4 * nose));
    this.pocketNext = 2.6 - 1.6 * k + Math.random() * 0.8;
    // from its side: pan by where it is relative to the way the mole faces
    const rx = Math.cos(this.player.yaw), rz = -Math.sin(this.player.yaw);
    const pan = clamp((best.dx * rx + best.dz * rz) * 0.8, -0.8, 0.8);
    this.sfx(['n_glass', 'chime3', 'n_ping'], { vol: 0.035 + 0.075 * k, pitch: 1.7 + Math.random() * 0.35, pan, reverb: 0.6, jit: 0.04 });
    const c = col01(MAT[ORE_BASE + best.d.oreId]?.accent ?? 0xffffff).map((v) => Math.min(1, v * 0.6 + 0.45));
    const e = 0.02;
    for (let i = 0; i < 1 + Math.round(k * 2); i++) this.fx.twinkle(best.x + rand(-0.06, 0.06) - best.dx * e, best.y + rand(-0.06, 0.06), best.z + rand(-0.06, 0.06) - best.dz * e, c, 0.007 + 0.004 * k);
  }

  lights(eye) {
    const U = this.U, pl = this.player, st = this.state;
    U.lampPos.value.copy(eye);
    pl.forward(U.lampDir.value);
    U.lampRange.value = 6 + st.lightRadius() * 1.2;
    const near = [];
    for (const l of this.world.plan.lights) {
      const d = Math.hypot(l.x - eye.x, l.y - eye.y, l.z - eye.z);
      if (d < l.r + 14) near.push([d - l.r * 0.3, l]);
    }
    // glowing enemies and hot fluids light the rock too
    for (const src of [this.enemies, this.fluids, this.props, this.clumps, this.explosives, this.traders, this.ruins, this.vegetation]) {
      for (const l of src?.lights?.(eye) || []) near.push([Math.hypot(l.x - eye.x, l.y - eye.y, l.z - eye.z) - l.r * 0.3, l]);
    }
    // ore just broken into lights the rock round it in its own colour for a moment (first in line)
    const rg = this.revealGlow;
    if (rg) {
      const a = this.time - rg.t, k = a < 0.08 ? a / 0.08 : Math.max(0, 1 - (a - 0.08) / 1.1);
      if (k <= 0) this.revealGlow = null;
      else near.push([-99, { x: rg.x, y: rg.y, z: rg.z, c: rg.c.map((v) => v * 1.6 * k), r: 2.4 }]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const e = near[i];
      if (!e) { U.lPos.value[i].set(0, -9999, 0, 1); continue; }
      const l = e[1];
      const flick = l.lantern ? 0.92 + Math.sin(this.time * 9 + i) * 0.04 + Math.sin(this.time * 23 + i * 3) * 0.03 : l.lava ? 0.85 + Math.sin(this.time * 1.3 + i) * 0.15 : 1;
      U.lPos.value[i].set(l.x, l.y, l.z, l.r);
      U.lCol.value[i].set(l.c[0] * flick, l.c[1] * flick, l.c[2] * flick);
    }
    this.xrayGhosts(this.U.xray.value > 0, eye);
    if (!this.U.xray.value) this.xrayOn = false;
    U.xray.value = 0;
  }

  /** The x-ray lamp: ore deposits in its cone glow through the rock as see-through ghosts. */
  xrayGhosts(on, eye) {
    const G = (this.ghosts ||= new Map());
    this.ghostScan = (this.ghostScan || 0) - 1;
    if (on && this.ghostScan <= 0) {
      this.ghostScan = 6;
      const f = this.player.forward();
      for (const d of this.world.depositsNear(eye.x, eye.y, eye.z, 7)) {
        const s = this.world.depState(d);
        if (s.taken) continue;
        const dx = d.x - eye.x, dy = d.y - eye.y, dz = d.z - eye.z, l = Math.hypot(dx, dy, dz) || 1;
        if ((dx * f.x + dy * f.y + dz * f.z) / l < 0.75) continue;
        let gh = G.get(d.id);
        if (!gh) {
          const vox = this.ores.voxelsOf(d);
          if (!vox.length) continue;
          let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
          for (const v of vox) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); z0 = Math.min(z0, v.z); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); z1 = Math.max(z1, v.z); }
          const g = new VoxelGrid(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1);
          // the ore's own colour pushed to full brightness, tinted toward the lamp's cyan
          const a = col01(MAT[ORE_BASE + d.oreId].accent), mx = Math.max(0.05, ...a);
          const c = new THREE.Color(...a.map((v, i) => (v / mx) * 0.7 + [0.45, 1, 0.9][i] * 0.3)).getHex();
          for (const v of vox) g.set(v.x - x0, v.y - y0, v.z - z0, c);
          const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
          const mesh = new THREE.Mesh(meshGridGreedy(g, { scale: 1 / VOX, shade: true }), mat);
          mesh.position.set(x0 / VOX, y0 / VOX, z0 / VOX);
          mesh.renderOrder = 20;
          this.scene.add(mesh);
          gh = { mesh, k: 0, d };
          G.set(d.id, gh);
          if (!s.seen) { s.seen = true; this.revealed(d, null, true); }
        }
        gh.lit = this.time;
      }
    }
    for (const [id, gh] of G) {
      const want = on && this.time - (gh.lit || 0) < 0.4 && !this.world.depState(gh.d).taken ? 1 : 0;
      gh.k += (want - gh.k) * Math.min(1, 0.1 + (want ? 0.12 : 0.2));
      gh.mesh.material.opacity = gh.k * (0.85 + Math.sin(this.time * 9) * 0.15);
      gh.mesh.visible = gh.k > 0.01;
      if (!want && gh.k < 0.01) { this.scene.remove(gh.mesh); gh.mesh.geometry.dispose(); gh.mesh.material.dispose(); G.delete(id); }
    }
  }

  hudTick(dt) {
    this.hudT = (this.hudT || 0) - dt;
    if (this.hudT > 0) return;
    this.hudT = 0.25;
    const pl = this.player, st = this.state;
    const depth = Math.max(0, -pl.pos.y);
    const f = st.bagFill?.();
    // (wave 22 restore: two short lines on the plaque, the floor then its depth and layer; no biome)
    const where = this.floorN ? `<b>${floorName(this.floorN)}</b>${Math.floor(depth)} m · ${layerName(this.floorN)}` : `<b>${Math.floor(depth)} m</b>${ZONES[zoneAt(depth)].name}`;
    this.game.ui.setDepth(`${where}<br>Bag ${f ? `${f.used}/${f.slots}` : `${this.trip}/${st.bagCapacity()}`}`);
    if (this.slotName === 'drill') this.game.ui.setHotbarMeter?.(hotbarOf(this.state).indexOf('drill'), this.drillHeat);
  }

  screenXY(x, y, z) {
    const p = this.toScreen(new THREE.Vector3(x, y, z));
    return [p.x, p.y];
  }

  render() {
    const post = this.vm ? { ...this.post, overlay: { scene: this.vm.scene, camera: this.vm.camera } } : this.post;
    this.game.engine.render(this.scene, this.camera, post);
  }

  onResize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.setPixelScale(h, this.fov);
    if (this.vm) this.vm.resize(w / h);
  }

  /** Finds still lying about (a full pack left them on the floor) go home with the mole: nothing is lost. */
  bankFinds() {
    const st = this.state;
    for (const b of this.bodies?.list || []) {
      const p = b.pickup, it = p && ITEMS[p.id];
      if (p?.gold) { b.pickup = null; st.addGold(p.gold, 'loot'); continue; }
      if (!it) continue;
      b.pickup = null;
      st.addItem(p.id, { ...(it.q ? { q: p.q, p: p.p } : {}), spill: true });
      if (it.cat === 'mineral' || it.cat === 'gem') { st.data.stats.ores++; if (p.p) st.data.stats.pristine++; }
    }
  }

  exit() {
    glowLayer(0);
    this.harvest?.dispose?.();
    this.world.saveEdits();
    const g = this.game;
    try { this.bankFinds(); } catch (e) { console.warn('bank finds', e); }
    g.input.unlockPointer();
    g.ui.setRadar?.(null);
    g.ui.setCrosshair?.(null);
    this.terrain.dispose();
    this.world.pool?.dispose();
    this.bodies.dispose();
    this.bits?.dispose();
    this.shadow?.dispose();
    this.cracks?.dispose();
    this.fx.dispose();
    this.enemies?.dispose();
    this.props?.dispose();
    this.firstDig?.dispose?.();
    this.explosives?.dispose?.();
    this.ruins?.dispose?.();
    this.floor?.dispose?.();
    this.traders?.dispose?.();
    this.vegetation?.dispose?.();
    this.builder?.dispose?.();
    this.events(this.clumps?.dispose());
    this.fluids?.dispose();
    this.world.onChange = null;
    for (const m of this.warmMats || []) m.dispose();
    for (const gh of this.ghosts?.values() || []) { gh.mesh.geometry.dispose(); gh.mesh.material.dispose(); }
    if (this.vm) this.vm.dispose();
    super.exit();
  }
}

// per-zone lamp-free light and fog colours
const AMBIENT = [null, [0.1, 0.08, 0.07], [0.1, 0.08, 0.07], [0.07, 0.08, 0.12], [0.13, 0.06, 0.045], [0.07, 0.095, 0.12], [0.09, 0.06, 0.13]];
const FOG = [null, [0.018, 0.012, 0.01], [0.02, 0.013, 0.01], [0.01, 0.012, 0.026], [0.04, 0.011, 0.005], [0.012, 0.02, 0.03], [0.018, 0.008, 0.03]];

export { ZONE_DEPTHS };
