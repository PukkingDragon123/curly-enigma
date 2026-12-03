// The underground, generated chunk by chunk from a cheap plan: zone strata, spaghetti tunnels and
// caverns, an old half-collapsed passage from the burrow toward Deep Town, the town gate (a natural
// rock arch), lift stations, ore veins, lakes and nests (danger zones), crystals, dripstone, roots
// and moss. The giant caverns (gen/network.js vaults, dressed by gen/vaults.js: lakes, falls,
// glowing crystal clusters, stalactite forests, columns, glowworms) and the ore veins (gen/veins.js:
// branching seams of vein rock with nuggets strung along them) are planned here too.
// Units: voxels (1/8 m) unless a name ends in M (meters). y is up; depth = -y.
import { makeNoise3D, h3, h3i } from './noise.js';
import { M, VOX, VK, ORE_BASE } from './materials.js';
import { ORE_ID, ORE_SPAWN } from '../data/ores.js';
import { makeRng, clamp } from '../core/util.js';
import { stampPrologue, PROLOGUE_BB, prologueLayout, prologueInside } from './gen/prologue.js';
import { stampBurrow, burrowBB, burrowDoor } from './gen/burrows.js';
import { stampRuin, ruinBB, dungeonFootprint, ruinLayout, toWorld } from './gen/ruins.js';
import { stampLift, stampShaft, liftBB } from './gen/lifts.js';
import { stampPassage, passageBB, planPassage } from './gen/passages.js';
import { settleLakes } from './fluids/lakes.js';
import { buildNetwork, netDensity, GROTTO, CAVERN, vaultAt, lakeDist } from './gen/network.js';
import { VAULT_BANDS, dressVaults, stampFalls, stampClusters, makeColumns, vaultColumns, vaultSolid, makeCluster } from './gen/vaults.js';
import { planVeins, stampVeins, GEMS as VEIN_GEMS, RARE as VEIN_RARE } from './gen/veins.js';
import { RELIC_IDS } from './ruins/relics.js';
import { makeFloorPlan, floorDensity } from './floors/layout.js'; // (wave 22) the mine's floors

export const CS = 32; // chunk size (voxels)
const SCATTER_KEEP = 0.3, SCATTER_KEEP_GEM = 0.5; // share of the scattered ore drawn that is kept (ChunkGen.scatter)
export const BOUNDS = { x0: -96, x1: 96, z0: -96, z1: 96, y0: -216, y1: 8 }; // meters
export const ZONE_DEPTHS = [0, 25, 55, 90, 130, 170, 210]; // zone n spans ZONE_DEPTHS[n-1]..[n]

export function zoneAt(depthM) {
  for (let z = 1; z < ZONE_DEPTHS.length; z++) if (depthM < ZONE_DEPTHS[z]) return z;
  return 6;
}

// primary / secondary strata and pocket materials per zone
const ZMAT = [
  null,
  { a: M.DIRT, b: M.LOAM, c: M.CLAY, d: M.STONE, pocket: M.GRAVEL },
  { a: M.CLAY, b: M.MUDSTONE, c: M.LIMESTONE, d: M.STONE, pocket: M.GRAVEL },
  { a: M.GRANITE, b: M.CRYSTALROCK, c: M.STONE, d: M.LIMESTONE, pocket: M.SAND },
  { a: M.BASALT, b: M.MAGMAROCK, c: M.OBSIDIAN, d: M.BASALT, pocket: M.ASH },
  { a: M.PERMAFROST, b: M.ICE, c: M.STONE, d: M.PERMAFROST, pocket: M.SNOW },
  { a: M.CORE, b: M.STARROCK, c: M.VOIDROCK, d: M.CORE, pocket: M.ASH },
];

/** The plan's noise fields (functions: a plan sent from a worker comes without them; revivePlan puts them back). */
export function planNoise(seed) { return [makeNoise3D(seed), makeNoise3D(seed + 11), makeNoise3D(seed + 23), makeNoise3D(seed + 37)]; }
/** A plan that was structured-cloned without its noise (ChunkPool's worker plan): give it back its noise. */
export function revivePlan(plan) { plan.noise = planNoise(plan.seed); return plan; }

/** Build the plan (deterministic for a seed). opts: { W, D, tunnels: [{wall, t}] } */
export function makePlan(seed, opts = {}) {
  if (opts.floor) return makeFloorPlan(seed, opts.floor, opts); // (wave 22) a floor of the mine (floors/layout.js)
  const rng = makeRng(seed);
  const W = opts.W || 10, D = opts.D || 8;
  const plan = {
    seed, W, D,
    noise: planNoise(seed),
    house: { x0: 0, x1: W, z0: 0, z1: D, y0: 0, y1: 3 },
    town: { x: 30, y: -15, z: -24, r: 5.5 },
    shaft: { x: 38.5, z: -24.5 },
    stations: [],
    lifts: [], // old lifts all over the mine: find one and you can ride it home
    areas: [], // ore areas
    dangers: [], // lakes, nests, gas
    lights: [], // fixed light sources (lanterns, lava) in meters
    features: [], // carve/fill shapes in meters: {kind, ...aabb}
    mouths: [],
    burrows: [], // (wave 18: always empty: no shops down the mine; the folk keep stalls in town)
    ruins: [], // dungeons with a sealed strongroom and its puzzle (gen/ruins.js, ruins/dungeon.js, Ruins.js)
    rooms: [], // plain monster rooms: a spawner and chests, no puzzle (same features, kind 'ruin')
    trails: [], // old dug tunnels joining lifts, burrows and the town (gen/trails.js)
    geodes: [], // hidden gem pockets
  };
  // lift stations at the top of each zone below the town
  for (let n = 0; n <= 5; n++) {
    const y = n === 0 ? plan.town.y - 1 : -ZONE_DEPTHS[n] - 2;
    plan.stations.push({ n, x: plan.shaft.x + 2.6, y, z: plan.shaft.z, zone: n === 0 ? 1 : n + 1 });
  }

  // the old passage: from just outside the burrow's north-east corner toward the town gate
  const start = { x: W + 2.2, y: 0.4, z: -2.2 };
  const end = { x: plan.town.x - 4.5, y: plan.town.y - 2.6, z: plan.town.z + 3.2 };
  const pts = [];
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({
      x: start.x + (end.x - start.x) * t + Math.sin(t * 7.1 + seed) * 3.2 * Math.sin(t * Math.PI),
      y: start.y + (end.y - start.y) * (t * t * (3 - 2 * t)) + Math.sin(t * 11 + seed * 0.3) * 0.6 * Math.sin(t * Math.PI),
      z: start.z + (end.z - start.z) * t + Math.cos(t * 5.3 + seed) * 3 * Math.sin(t * Math.PI),
    });
  }
  // carve pockets along it, leaving rock plugs to dig through (fewer plugs near the start)
  let plug = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const segPlug = i > 2 && (i % 5 === 3 || rng.chance(0.12));
    if (segPlug) { plug++; continue; }
    for (let k = 0; k < 3; k++) {
      const t = k / 3;
      const r = rng.range(1.0, 1.5);
      plan.features.push({ kind: 'sphere', x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t + r * 0.35, z: a.z + (b.z - a.z) * t, r, ry: r * 0.8, m: 0 });
    }
    // (no lanterns any more: nobody lit this way, it's a string of natural pockets)
  }
  plan.path = pts;
  plan.plugs = plug;

  // the town gate cavern: a big hall with a boarded gate (warm light behind it)
  const T = plan.town;
  plan.features.push({ kind: 'sphere', x: T.x - 2.5, y: T.y + 0.8, z: T.z + 2, r: T.r, ry: T.r * 0.62, m: 0 });
  plan.features.push({ kind: 'gate', x: T.x + 1.6, y: T.y, z: T.z - 1.2 });
  plan.lights.push({ x: T.x + 1.6 + 0.8 * 1.9, y: T.y + 1.3, z: T.z - 1.2 - 0.6 * 1.9, c: [1.2, 0.8, 0.42], r: 5 }); // Deep Town's glow, deep in the mouth
  plan.lights.push({ x: T.x + 1.2, y: T.y + 1.4, z: T.z - 1.0, c: [1.4, 0.95, 0.5], r: 9 });
  plan.lights.push({ x: T.x - 5, y: T.y + 2.2, z: T.z + 3, c: [1.0, 0.7, 0.35], r: 6, lantern: true });
  // the town shaft (a natural chimney skinned in hard rock) and its stops, alcoves off it
  // (gen/lifts.js; the gantry, the bell, the board and the lantern are ruins/liftKit.js models)
  plan.features.push({ kind: 'shaft', x: plan.shaft.x, z: plan.shaft.z, y0: -208, y1: T.y + 2 });
  for (const s of plan.stations) {
    plan.features.push({ kind: 'stop', id: 's' + s.n, x: s.x, y: s.y, z: s.z, sx: plan.shaft.x, sz: plan.shaft.z });
    plan.lights.push({ x: s.x - 1.25, y: s.y + 1.95, z: s.z - 0.62, c: [1.05, 0.66, 0.32], r: 5, lantern: true, lift: 's' + s.n }); // the gantry's lantern
  }
  // (wave 21) the wardens' halls (data/way.js WARDENS: clay at stop 2, grotto at stop 3): a low dome a
  // short climb east of the lift stop, where a warden sleeps across the way down
  plan.wardens = [];
  for (const [id, n, R, RY] of [['clay', 2, 4.4, 2.5], ['grotto', 3, 5.6, 3.2]]) {
    const s = plan.stations[n];
    if (!s) continue;
    const a = { id, x: s.x + 11, y: s.y + 4.5, z: s.z + 1.2 }; // (above the stop: still in the layer you can dig)
    plan.wardens.push(a);
    plan.features.push({ kind: 'sphere', x: a.x, y: a.y + RY - 1.2, z: a.z, r: R, ry: RY, m: 0 });
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      plan.features.push({ kind: 'sphere', x: s.x + 2.4 + (a.x - R + 0.4 - s.x - 2.4) * t, y: s.y + 0.75 + (a.y + 0.5 - s.y - 0.75) * t, z: s.z + (a.z - s.z) * t, r: 1.05, ry: 0.85, m: 0 });
    }
    plan.lights.push({ x: a.x - 3.6, y: a.y + 1.6, z: a.z - 1.4, c: [1.0, 0.6, 0.3], r: 6, lantern: true });
  }

  // lifts: the mine entrance under the burrow, three buried in every zone, the town shaft stops
  const LIFT_NAMES = [null, ['Root Cellar', 'Wormwood', 'Old Hollow'], ['Clay Pit', 'Potter\'s Drop', 'Redbank'], ['Glimmer Gallery', 'Prism Well', 'Geode Hall'],
    ['Cinder Stair', 'Ember Pit', 'Ashfall'], ['Rime Gate', 'Icicle Run', 'Coldheart'], ['Starfall', 'Void Steps', 'Heartstone']];
  const addLift = (id, name, x, y, z, zone, room = true) => {
    const L = { id, name, x, y, z, zone, depth: Math.round(-y) };
    plan.lifts.push(L);
    if (room) {
      plan.features.push({ kind: 'lift', id, x, y, z });
      plan.lights.push({ x: x - 0.42, y: y + 1.78, z: z - 0.45, c: [1.05, 0.68, 0.34], r: 5.5, lantern: true, lift: id }); // the cage's lantern
    }
    return L;
  };
  const L0 = addLift('L0', 'Mine entrance', W / 2, -7, D / 2 - 4, 1);
  // Old Star's old copper dig: a grotto a short crawl from the mine entrance, where a new miner
  // finds their first copper (gen/prologue.js; its seams are a real ore area, added at the end)
  plan.prologue = { x: L0.x + 6, y: L0.y - 1.5, z: L0.z - 6 };
  plan.features.push({ kind: 'prologue', ...plan.prologue, to: { x: L0.x + 1.4, y: L0.y, z: L0.z - 1.4 }, lift: { x: L0.x, y: L0.y, z: L0.z } });
  // the cave network (gen/network.js): chambers joined by passages, like a dungeon nature dug.
  // It keeps clear of the burrow, Old Star's dig, the mine entrance and the town shaft's stops.
  const P0 = plan.prologue;
  plan.dinoGrow = growDino(plan); // (before the network: its chambers grow into halls there)
  plan.net = buildNetwork(seed, {
    avoid: [{ x: W / 2, y: 0, z: D / 2, r: 10 }, { x: P0.x, y: P0.y, z: P0.z, r: 8 }, { x: L0.x, y: L0.y, z: L0.z, r: 5 },
      ...plan.stations.map((s) => ({ x: s.x + 1, y: s.y + 1, z: s.z, r: 4.5 }))],
    avoidCol: [{ x: plan.shaft.x, z: plan.shaft.z, r: 2.4, y0: -210, y1: T.y + 4 }],
    dino: (x, y, z) => dinoAt(plan, x, y, z),
    // the giant caverns (gen/vaults.js), clear of the town and the folk's burrows (addPlaces)
    vaults: VAULT_BANDS,
    vaultAvoid: [{ x: T.x, y: T.y, z: T.z, r: 15 }, { x: L0.x - 16, y: L0.y - 2.5, z: L0.z + 13, r: 10 }, { x: L0.x + 25, y: -21, z: L0.z + 18, r: 10 },
      { x: -26, y: -38, z: -28, r: 10 }, { x: -18, y: -98, z: 38, r: 10 }],
  });
  for (let zone = 1; zone <= 6; zone++) {
    for (let k = 0; k < 3; k++) {
      let x = 0, z = 0, y = 0;
      for (let tries = 0; tries < 20; tries++) {
        x = rng.range(-62, 62); z = rng.range(-62, 62);
        y = -rng.range(ZONE_DEPTHS[zone - 1] + 4, ZONE_DEPTHS[zone] - 4);
        if (Math.hypot(x - plan.town.x, z - plan.town.z) > 12 && Math.hypot(x - W / 2, z - D / 2) > 10) break;
      }
      // the lift hangs in an alcove off the nearest chamber of the network (its open side faces in)
      const n = liftNode(plan, x, y, z, zone);
      if (n) { n.lift = `L${zone}${k}`; n.tx = n.tz = 0; n.pileH = 0; x = n.x; z = n.z - Math.max(1.2, n.Rz - 1.1); y = n.yF; }
      addLift(`L${zone}${k}`, LIFT_NAMES[zone][k], x, y, z, zone);
    }
  }
  for (const st of plan.stations) addLift('s' + st.n, st.n === 0 ? 'Below Deep Town' : `Shaft stop ${st.n}`, st.x, st.y, st.z, st.zone, false);

  // ore areas: per zone, vein systems of one ore type (what the radar shows): branching veins of
  // vein rock with nuggets strung along them, rich pockets where they split (gen/veins.js). The
  // first few are close to the burrow.
  planVeins(plan, rng, caveDensity, ZONE_DEPTHS, { zone: 1, n: 8, x: W / 2, z: D / 2, r: 14 });

  // danger zones: lakes, lava, nests, gas
  const addLake = (kind, zone, n) => {
    for (let k = 0; k < n; k++) {
      const x = rng.range(-70, 70), z = rng.range(-70, 70), y = -rng.range(ZONE_DEPTHS[zone - 1] + 4, ZONE_DEPTHS[zone] - 4), r = rng.range(3.5, 7);
      if (vaultAt(plan.net, x, y, z, 0.5)) continue; // (the giant caverns have their own lakes)
      plan.dangers.push({ kind, x, y, z, r, zone });
      plan.features.push({ kind: 'lake', x, y, z, r, fluid: kind === 'lava' ? M.LAVA : M.WATER });
      if (kind === 'lava') plan.lights.push({ x, y: y - r * 0.2, z, c: [1.6, 0.55, 0.16], r: r * 2.2, lava: true });
    }
  };
  addLake('water', 1, 3); addLake('water', 2, 5); addLake('water', 3, 4); addLake('water', 5, 4);
  addLake('lava', 4, 7); addLake('lava', 6, 4); addLake('lava', 3, 1);
  for (let zone = 1; zone <= 6; zone++) {
    for (let k = 0; k < 3 + zone; k++) {
      const x = rng.range(-70, 70), z = rng.range(-70, 70), y = -rng.range(ZONE_DEPTHS[zone - 1] + 3, ZONE_DEPTHS[zone] - 3);
      if (Math.hypot(x - W / 2, z - D / 2) < 14 && zone === 1) continue; // keep the burrow safe
      const nr = rng.range(3, 5), sr = rng.range(3, 4.5);
      if (vaultAt(plan.net, x, y, z, 0.4)) continue; // (never a hole in a giant cavern's lake)
      plan.dangers.push({ kind: 'nest', x, y, z, r: nr, zone });
      plan.features.push({ kind: 'sphere', x, y, z, r: sr, ry: 2.2, m: 0 });
    }
    if (zone >= 2 && zone <= 4) for (let k = 0; k < 2; k++) {
      const x = rng.range(-70, 70), z = rng.range(-70, 70), y = -rng.range(ZONE_DEPTHS[zone - 1] + 3, ZONE_DEPTHS[zone] - 3);
      plan.dangers.push({ kind: 'gas', x, y, z, r: rng.range(3, 5), zone });
    }
  }
  // the giant caverns' lakes, falls, crystal clusters and lights (gen/vaults.js)
  dressVaults(plan, caveDensity);
  // amber crystals growing either side of the town's rock arch (they glow warm: the old lanterns' place)
  {
    const g = plan.features.find((f) => f.kind === 'gate'), cr = makeRng(seed + 5151);
    if (g) for (const sd of [-1, 1]) {
      const x = g.x + 0.6 * 1.85 * sd - 0.8 * 0.5, z = g.z + 0.8 * 1.85 * sd + 0.6 * 0.5, y = g.y + 1.7;
      const cl = makeCluster(x, y, z, -0.78, 0.3, 0.55, M.CRYSTAL_AMBER, cr, 0.42);
      plan.clusters.push(cl);
    }
  }
  addPlaces(plan, rng, L0);
  // stamp in order: the caves first, then what is cut into them; the lift stations last (nothing
  // cuts into those). A stable sort: features of one kind keep their order.
  plan.features.sort((a, b) => orderOf(a) - orderOf(b));
  for (const f of plan.features) aabbOf(f);
  // lakes get a watertight shell and hold water only below rooms carved into them (fluids/lakes.js)
  settleLakes(plan, zoneAt, caveDensity);
  // the copper in Old Star's old dig: real deposits (the mining lesson's first copper). Added last,
  // so every other area keeps its id (deposit ids are saved).
  const PF = plan.features.find((f) => f.kind === 'prologue');
  if (PF && ORE_ID.copper_ore !== undefined) {
    const PL = prologueLayout(PF);
    plan.areas.push({ id: 'cu0', item: 'copper_ore', oreId: ORE_ID.copper_ore, x: PL.o.x - 2, y: PL.o.y + 1, z: PL.o.z + 3, r: 7, zone: 1, seam: true, tutor: true,
      deposits: PL.seams.map((d, i) => ({ x: d.x, y: d.y, z: d.z, r: d.r, q: d.q, seed: 7001 + i * 131 })) });
  }
  return plan;
}

/** The chamber of the network a zone's lift goes in: a grotto or cavern near (x, y, z), well inside the zone. */
function liftNode(plan, x, y, z, zone) {
  let best = null, bd = Infinity;
  const d0 = ZONE_DEPTHS[zone - 1] + 4, d1 = ZONE_DEPTHS[zone] - 4, T = plan.town;
  for (const n of plan.net.nodes) {
    if (n.off || n.deg === 0 || n.lift || (n.kind !== GROTTO && n.kind !== CAVERN) || n.dino > 0.3) continue;
    if (-n.yF < d0 || -n.yF > d1 || Math.abs(n.x) > 66 || Math.abs(n.z) > 66) continue;
    if (Math.hypot(n.x - T.x, n.z - T.z) < 14 || Math.hypot(n.x - plan.W / 2, n.z - plan.D / 2) < 12) continue;
    if (plan.lifts.some((L) => Math.hypot(L.x - n.x, L.y - n.yF, L.z - n.z) < 14)) continue;
    const d = Math.hypot(n.x - x, (n.yF - y) * 2, n.z - z);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}

// ---------------------------------------------------------------- burrows, dungeons, geodes, passages
const far = (plan, x, y, z, d) => plan.lifts.every((L) => Math.hypot(L.x - x, L.y - y, L.z - z) > d) && plan.burrows.every((b) => Math.hypot(b.x - x, b.y - y, b.z - z) > d) && plan.ruins.concat(plan.rooms || []).every((r) => Math.hypot(r.x - x, r.y - y, r.z - z) > d + (r.r || 4));

// The dungeons with a sealed strongroom, in plan.ruins order (each holds the relic of its index,
// ruins/relics.js): [zone, kind, puzzle]. Every puzzle kind turns up somewhere.
// (wave 5: all natural: dens, collapsed grottos and magma halls; the puzzles are a loose rock
// panel, crystal knobs, pressure stones and crystal mirrors: no carved drums or drain wheels)
const DUNGEONS = [
  [1, 'cell', 'switch'],
  [2, 'cell', 'levers'], [2, 'vault', 'plates'],
  [3, 'cell', 'levers'], [3, 'vault', 'plates'],
  [4, 'fortress', 'beams'], [4, 'fortress', 'levers'],
  [5, 'cell', 'switch'], [5, 'vault', 'plates'],
  [6, 'vault', 'plates'], [6, 'fortress', 'beams'],
];
const QDIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // a dungeon's forward (its a axis) for yaw q·π/2

/**
 * Find a home for a dungeon: hidden in solid rock (nothing of the caves inside its rooms), far from
 * the places, the lakes and the lairs, its front a short crawl from an open cave (the crawl is part
 * of the dungeon). Returns the plan entry or null.
 */
function placeDungeon(plan, rng, id, zone, kind, puzzle, plain, relic = null) {
  const open = (x, y, z) => caveDensity(plan, x, y, z) > 0.02 && !underLake(plan, x, y, z);
  const Fp = dungeonFootprint(kind, puzzle, plain);
  const V = 1 / VOX, T = plan.town, pro = plan.prologue;
  const ext = Math.max(-Fp.a0, Fp.a1, -Fp.b0, Fp.b1) * V; // the reach round the centre, any way it turns
  const d0 = ZONE_DEPTHS[zone - 1] + 5 - Fp.y0 * V, d1 = ZONE_DEPTHS[zone] - 4 - Fp.y1 * V;
  for (let tries = 0; tries < 80; tries++) {
    const x = rng.range(-74 + ext, 74 - ext), z = rng.range(-74 + ext, 74 - ext), y = -rng.range(d0, Math.max(d0 + 1, d1));
    if (open(x, y + 1, z)) continue;
    if (!far(plan, x, y, z, ext + 8) || Math.hypot(x - T.x, z - T.z) < ext + 14 || Math.hypot(x - pro.x, y - pro.y, z - pro.z) < ext + 14) continue;
    if (Math.hypot(x - plan.shaft.x, z - plan.shaft.z) < ext + 4) continue;
    if (plan.dangers.some((d) => d.kind !== 'gas' && Math.hypot(d.x - x, (d.y - y) * 1.3, d.z - z) < d.r + ext + 3)) continue;
    if (plan.burrows.some((b) => Math.hypot(b.x - x, b.z - z) < ext + 10 && Math.abs(b.y - y) < 8)) continue;
    // solid rock all through the rooms (a few cave cracks are fine: they break into the walls)
    let n = 0, hit = 0;
    const r = Math.max(-Fp.b0, Fp.b1) * V;
    for (let a = -ext; a <= ext && hit < 9; a += 1.6) for (let b = -ext; b <= ext && hit < 9; b += 1.6) {
      if (Math.hypot(a, b) > ext + 0.5) continue;
      for (let yy = Fp.y0 * V + 0.4; yy < Fp.y1 * V; yy += 1.4) { n++; if (open(x + a, y + yy, z + b)) hit++; }
    }
    void r;
    if (hit > Math.max(2, n * 0.06)) continue;
    // the way in: the turn whose front is closest to a cave you can stand in
    let best = null;
    const q0 = rng.int(0, 3);
    for (let k = 0; k < 4; k++) {
      const q = (q0 + k) % 4, F = QDIRS[q];
      for (let t = 0.3; t < 7.5; t += 0.25) {
        const px = x + F[0] * (Fp.a0 * V - t), pz = z + F[1] * (Fp.a0 * V - t);
        if (!open(px, y + 0.45, pz) || !open(px, y + 0.9, pz)) continue;
        if (!best || t < best.t) best = { q, t };
        break;
      }
    }
    if (!best) continue;
    const seed = rng.int(1, 1e6);
    const rr = Math.max(-Fp.b0, Fp.a1 * 0.5) * V;
    const ruin = { id, kind, x, y, z, yaw: best.q * Math.PI / 2, r: rr, zone, seed, plain: !!plain, puzzle, relic };
    // the dungeons with a strongroom are plan.ruins (quests, the map, the wraiths know them); the
    // plain monster rooms are plan.rooms, found only by exploring
    (plain ? (plan.rooms ||= []) : plan.ruins).push(ruin);
    plan.features.push({ kind: 'ruin', id, ruin: kind, x, y, z, yaw: ruin.yaw, r: rr, h: 3, seed, puzzle, plain: !!plain, entry: Math.round((best.t + 0.7) * VOX) });
    return ruin;
  }
  return null;
}

function addPlaces(plan, rng, L0) {
  const T = plan.town;
  // (wave 18: no shops down the mine any more: the burrow folk all keep their stalls on Deep
  // Town's square, src/town/shopStalls.js.) Where their burrows used to be is still worked out (the
  // same random numbers, so the rest of the world stays put) and the winding caves that ran from
  // their doors are still there, now just natural side passages; the burrows themselves are gone.
  const burrow = (id, kind, name, x, y, z, yaw, zone, size = 1) => ({ id, kind, name, x, y, z, yaw, zone, f: { kind: 'burrow', id, burrow: kind, x, y, z, yaw, rx: 3.1 * size, rz: 2.6 * size, h: 2.4 * size } });
  const jit = () => rng.range(-2.5, 2.5);
  const trader = burrow('trader', 'trader', 'Trading Post', L0.x - 16 + jit(), L0.y - 2.5, L0.z + 13 + jit(), Math.PI * 0.25, 1, 1.1);
  const herb = burrow('herbalist', 'herbalist', "Herbalist's Hollow", L0.x + 25 + jit(), -21, L0.z + 18 + jit(), -Math.PI * 0.6, 1);
  const rocco = burrow('raccoon', 'raccoon', "Rocco's Storage", -26 + jit(), -38, -28 + jit(), Math.PI * 0.8, 2, 1.15);
  const outpost = burrow('outpost', 'outpost', 'Deep Outpost', -18 + jit(), -98, 38 + jit(), Math.PI, 4, 1.1);
  // dungeons: the ones with a strongroom (their own rng stream, so the rest of the world doesn't
  // shift when they move), then a couple of plain monster rooms in every zone
  const dr = makeRng(plan.seed + 6161);
  const count = {};
  DUNGEONS.forEach(([zone, kind, puzzle], i) => {
    const k = (count[zone] = (count[zone] ?? -1) + 1);
    placeDungeon(plan, dr, `R${zone}${k}`, zone, kind, puzzle, false, RELIC_IDS[i % RELIC_IDS.length]);
  });
  for (let zone = 1; zone <= 6; zone++) for (let k = 0; k < 2; k++) placeDungeon(plan, dr, `R${zone}${k + 2}`, zone, 'cell', null, true);
  // where the quests can point: the lost miners' remains in the dungeons (Hobb's journal pages; they
  // were at the trails' cave-ins) and the lift stations' name signs (they were the trail signposts)
  plan.remains = [];
  for (const f of plan.features) {
    if (f.kind !== 'ruin') continue;
    const L = ruinLayout(f);
    for (const rm of L.P.remains) { const p = toWorld(L, rm.a, rm.y, rm.b); plan.remains.push({ x: p.x, y: p.y + 0.3, z: p.z, ruin: f.id }); }
  }
  plan.signs = plan.lifts.map((L) => ({ x: L.x + (L.id[0] === 's' ? 0.15 : 0), y: L.y + 1.5, z: L.z - 1.4, lift: L.id }));
  // geodes: hidden hollow gem pockets in solid rock (ore glints show through)
  const GEMS = [null, ['quartz', 'amber'], ['amber', 'amethyst', 'quartz'], ['amethyst', 'echo_crystal'], ['ruby', 'emerald'], ['sapphire', 'emerald', 'diamond'], ['diamond', 'sunstone', 'voidstone']];
  for (let zone = 1; zone <= 6; zone++) {
    for (let k = 0; k < 9; k++) {
      const item = GEMS[zone][rng.int(0, GEMS[zone].length - 1)];
      if (ORE_ID[item] === undefined) continue;
      const x = rng.range(-72, 72), z = rng.range(-72, 72), y = -rng.range(ZONE_DEPTHS[zone - 1] + 3, ZONE_DEPTHS[zone] - 3);
      if (zone === 1 && Math.hypot(x - L0.x, z - L0.z) < 8) continue;
      const r = rng.range(0.55, 1.05);
      const area = { id: plan.areas.length, item, oreId: ORE_ID[item], x, y, z, r: r + 0.4, zone, deposits: [], geode: true };
      const n = Math.round(rng.range(3, 6));
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2, b = (rng() - 0.6) * Math.PI * 0.8;
        area.deposits.push({ x: x + Math.cos(a) * Math.cos(b) * r * 0.72, y: y + Math.sin(b) * r * 0.72, z: z + Math.sin(a) * Math.cos(b) * r * 0.72, r: rng.range(0.1, 0.17), q: clamp(88 + (rng() + rng() - 1) * 12, 60, 100), seed: rng.int(1, 1e6) });
      }
      plan.areas.push(area);
      plan.geodes.push({ x, y, z, r, item, zone });
      plan.features.push({ kind: 'geode', x, y, z, r });
    }
  }
  // the network's dead ends: something waits at the end of one now and then (an ore seam in its end
  // wall, or a geode cracked open into it). Own rng stream; appended, so other areas keep their ids.
  const er = makeRng(plan.seed + 8181);
  for (const n of plan.net.deadEnds) {
    const h = er(), h2 = er(), h3r = er();
    if (n.lift || -n.yF < 6 || !n.nb.length) continue;
    const zone = zoneAt(-n.yF), o = plan.net.nodes[n.nb[0]];
    let dx = n.x - o.x, dz = n.z - o.z;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const R = Math.min(n.Rx, n.Rz);
    if (h < 0.18) {
      // a seam of the zone's ore showing in the end wall
      const spawn = ORE_SPAWN[zone] || [];
      if (!spawn.length) continue;
      const total = spawn.reduce((s, e) => s + e[1], 0);
      let r = h2 * total, item = spawn[0][0];
      for (const [id, w] of spawn) { r -= w; if (r <= 0) { item = id; break; } }
      if (ORE_ID[item] === undefined) continue;
      const x = n.x + dx * (R - 0.1), z = n.z + dz * (R - 0.1), y = n.yF + 0.9;
      const area = { id: plan.areas.length, item, oreId: ORE_ID[item], x, y, z, r: 1.4, zone, deposits: [], seam: true };
      const k = 3 + Math.floor(h3r * 3);
      for (let i = 0; i < k; i++) {
        const t = (i / (k - 1 || 1) - 0.5) * 1.8;
        area.deposits.push({ x: x - dz * t + dx * 0.25, y: y + Math.sin(i * 2.3 + h2 * 6) * 0.45, z: z + dx * t + dz * 0.25, r: 0.16 + ((i * 7 + 3) % 5) * 0.03, q: clamp(86 + (er() - 0.5) * 24, 55, 100), seed: er.int(1, 1e6) });
      }
      plan.areas.push(area);
    } else if (h < 0.28) {
      // a geode cracked open into the end of it
      const item = GEMS[zone][Math.floor(h2 * GEMS[zone].length)];
      if (ORE_ID[item] === undefined) continue;
      const gr = 0.7 + h3r * 0.45;
      const x = n.x + dx * (R + gr * 0.45), z = n.z + dz * (R + gr * 0.45), y = n.yF + gr * 0.85;
      const area = { id: plan.areas.length, item, oreId: ORE_ID[item], x, y, z, r: gr + 0.4, zone, deposits: [], geode: true };
      for (let i = 0; i < 4; i++) {
        const a = er() * Math.PI * 2, b = (er() - 0.6) * Math.PI * 0.8;
        area.deposits.push({ x: x + Math.cos(a) * Math.cos(b) * gr * 0.72, y: y + Math.sin(b) * gr * 0.72, z: z + Math.sin(a) * Math.cos(b) * gr * 0.72, r: 0.1 + er() * 0.07, q: clamp(88 + (er() + er() - 1) * 12, 60, 100), seed: er.int(1, 1e6) });
      }
      plan.areas.push(area);
      plan.geodes.push({ x, y, z, r: gr, item, zone, open: true });
      plan.features.push({ kind: 'geode', x, y, z, r: gr, open: true });
    }
  }
  // natural passages: every burrow's door opens onto a winding cave that runs to the nearest open
  // cave, and one more joins the mine entrance to the trading post (gen/passages.js)
  const open = (x, y, z) => caveDensity(plan, x, y, z) > 0.02 && !underLake(plan, x, y, z);
  const pr = makeRng(plan.seed + 7373);
  const door = (b) => { const dd = burrowDoor(b.f); const l = Math.hypot(dd.x - b.x, dd.z - b.z) || 1; return { A: { x: dd.x, y: b.y, z: dd.z }, d: [(dd.x - b.x) / l, (dd.z - b.z) / l] }; };
  const passage = (id, A, d, o = {}) => {
    const pts = planPassage(A, d, open, { rng: pr, ...o });
    if (pts) plan.features.push({ kind: 'passage', id, pts, seed: pr.int(1, 1e6) });
    return pts;
  };
  for (const b of [trader, herb, rocco, outpost]) { const D = door(b); passage('burrow-' + b.id, D.A, D.d); }
  // from the mine entrance's doorway (the nook outside it, past Old Star's loam plug: narrow
  // there, so the plug stays whole for his lesson) over to the trading post
  const TD = door(trader);
  passage('home-trader', { x: L0.x - 0.05, y: L0.y, z: L0.z + 3.0 }, [0, 1], { to: { x: TD.A.x, y: TD.A.y, z: TD.A.z }, r0: 0.55 });
  void T;
}

/** Stamping order: the caves, then the prologue, the passages, the dungeons, the burrows, the lift stations. */
const ORDER = { passage: 2, ruin: 3, burrow: 4, shaft: 5, stop: 6, lift: 6, gate: 7 };
const orderOf = (f) => ORDER[f.kind] ?? (f.kind === 'prologue' ? 1 : 0);

function aabbOf(f) {
  const pad = 0.5;
  if (f.kind === 'sphere') { f.bb = [f.x - f.r - pad, f.y - (f.ry || f.r) - pad, f.z - f.r - pad, f.x + f.r + pad, f.y + (f.ry || f.r) + pad, f.z + f.r + pad]; }
  else if (f.kind === 'lake' && f.basin) { f.bb = [f.x - f.r, f.wl - f.depth, f.z - f.r, f.x + f.r, f.wl + 0.3, f.z + f.r]; }
  else if (f.kind === 'lake') { f.bb = [f.x - f.r - 1, f.y - f.r * 0.6 - 1, f.z - f.r - 1, f.x + f.r + 1, f.y + f.r * 0.5 + 1, f.z + f.r + 1]; }
  else if (f.kind === 'box') { f.bb = [f.x0 - pad, f.y0 - pad, f.z0 - pad, f.x1 + pad, f.y1 + pad, f.z1 + pad]; }
  else if (f.kind === 'gate') { f.bb = [f.x - 3, f.y - 1, f.z - 3, f.x + 3, f.y + 4, f.z + 3]; }
  else if (f.kind === 'shaft') { f.bb = [f.x - 1.7, f.y0, f.z - 1.7, f.x + 1.7, f.y1, f.z + 1.7]; }
  else if (f.kind === 'mouth') { f.bb = [f.x0 - pad, f.y0 - pad, f.z0 - pad, f.x1 + pad, f.y1 + pad, f.z1 + pad]; }
  else if (f.kind === 'prologue') { f.bb = [f.x - PROLOGUE_BB, f.y - 2, f.z - PROLOGUE_BB, f.x + PROLOGUE_BB, f.y + 4, f.z + PROLOGUE_BB]; }
  else if (f.kind === 'passage') { f.bb = passageBB(f); }
  else if (f.kind === 'lift' || f.kind === 'stop') { f.bb = liftBB(f); }
  else if (f.kind === 'burrow') { f.bb = burrowBB(f); }
  else if (f.kind === 'ruin') { f.bb = ruinBB(f); }
  else if (f.kind === 'geode') { f.bb = [f.x - f.r - 0.2, f.y - f.r - 0.2, f.z - f.r - 0.2, f.x + f.r + 0.2, f.y + f.r + 0.2, f.z + f.r + 0.2]; }
  return f;
}

/** A tunnel mouth dug out of the burrow wall (meters): the small alcove the mole starts in. */
export function mouthBox(plan, wall, t) {
  const { W, D } = plan;
  const hw = 0.6, h = 1.35, depth = 1.1;
  if (wall === 'n') return { x0: t - hw, x1: t + hw, z0: -depth - 0.45, z1: -0.45, y0: 0, y1: h, dir: [0, 0, -1] };
  if (wall === 's') return { x0: t - hw, x1: t + hw, z0: D + 0.45, z1: D + 0.45 + depth, y0: 0, y1: h, dir: [0, 0, 1] };
  if (wall === 'w') return { x0: -0.45 - depth, x1: -0.45, z0: t - hw, z1: t + hw, y0: 0, y1: h, dir: [-1, 0, 0] };
  return { x0: W + 0.45, x1: W + 0.45 + depth, z0: t - hw, z1: t + hw, y0: 0, y1: h, dir: [1, 0, 0] };
}

export function addMouth(plan, wall, t) {
  const b = mouthBox(plan, wall, t);
  const f = aabbOf({ kind: 'mouth', wall, t, ...b });
  plan.features.push(f);
  plan.mouths.push(f);
  plan.lights.push({ x: (b.x0 + b.x1) / 2 - b.dir[0] * 0.5, y: 1.0, z: (b.z0 + b.z1) / 2 - b.dir[2] * 0.5, c: [1.2, 0.8, 0.45], r: 4, mouth: true });
  return f;
}

// ---------------------------------------------------------------- chunk generation
const S = 4; // coarse sample stride (voxels)
// materials the dressing may cover or grow from (not timber, bricks, lanterns or ores)
const NATURAL = new Uint8Array(256);
for (const m of [M.DIRT, M.LOAM, M.CLAY, M.STONE, M.MUDSTONE, M.LIMESTONE, M.GRANITE, M.CRYSTALROCK, M.BASALT, M.OBSIDIAN, M.MAGMAROCK, M.PERMAFROST, M.ICE, M.CORE, M.STARROCK, M.VOIDROCK, M.ROOTS, M.GRAVEL, M.SAND, M.SNOW, M.ASH, M.SANDSTONE, M.MYCEL, M.MOSS, M.FLOWSTONE]) NATURAL[m] = 1;
// rock a vein of ore may run through (and an ore deposit may sit in: vein rock too)
const VEIN_HOST = new Uint8Array(256);
for (const m of [M.DIRT, M.LOAM, M.CLAY, M.STONE, M.MUDSTONE, M.LIMESTONE, M.GRANITE, M.CRYSTALROCK, M.BASALT, M.OBSIDIAN, M.MAGMAROCK, M.PERMAFROST, M.ICE, M.CORE, M.STARROCK, M.VOIDROCK, M.GRAVEL, M.SAND, M.SNOW, M.ASH, M.SANDSTONE, M.MYCEL, M.MOSS, M.FLOWSTONE]) VEIN_HOST[m] = 1;
const ORE_HOST = new Uint8Array(256);
for (let m = 1; m < 40; m++) ORE_HOST[m] = 1;
for (let m = 44; m <= 53; m++) ORE_HOST[m] = 1; // vein rock (materials.js)
for (const m of [M.BEDROCK, M.BURROW, M.TIMBER, M.BRICK]) ORE_HOST[m] = 0;
const SH = Math.round(Math.log2(VOX / 4)); // voxel → quarter-meter cell shift (spike spacing)
const NS = CS / S + 1; // 9 samples per axis

/**
 * Open space where the result is > 0 (meters, about 0.1 per metre in from a wall): the cave
 * network's chambers and passages (gen/network.js), twisty crawlways and ravines from noise, and
 * the rock's grain at the walls. The ground near the surface stays solid.
 */
export function caveDensity(p, x, y, z) {
  if (p.floor) return floorDensity(p, x, y, z);
  const depth = -y;
  if (depth < 2.5) return -1;
  const [n0, n1, n2, n3] = p.noise;
  // the network: chambers (grottos, caverns, halls) and the passages joining them (gen/network.js)
  let d = p.net ? netDensity(p.net, p.noise, x, y, z) : -1;
  // (no noise caves under a giant cavern's lake: its basin holds the water)
  if (p.net && p.net.vaults && p.net.vaults.length && underLake(p, x, y, z, 1.2, 1.95)) return d;
  // crawlways: tight, twisty side tunnels here and there (often low enough that you crouch through)
  if (depth > 4) {
    const c = n2.n(x * 0.13 + 7.1, y * 0.17, z * 0.13 + 3.3), e = n3.n(x * 0.13 - 5.2, y * 0.17 + 9.9, z * 0.13);
    d = Math.max(d, (0.0017 * Math.min(1, (depth - 4) / 2) - (c * c + e * e)) * 40);
  }
  // ravines: tall narrow cracks running for tens of meters
  if (depth > 6) {
    const r = Math.abs(n3.n(x / 34 + 50.5, 0.37, z / 34 - 50.5));
    if (r < 0.05) {
      const q = n1.n(x / 80 + 9.1, 2.7, z / 80 - 4.4);
      if (q > 0) {
        const t = (y + 9 + q * 60) / (3 + q * 14);
        if (t > -1 && t < 1) d = Math.max(d, (0.026 * Math.min(1, q * 6) * (1 - t * t) - r) * 6);
      }
    }
  }
  // the rock's grain, only near a wall (where it shows): bedding planes weathered into ledges every
  // metre and a bit, and scalloped, uneven walls where water once ran
  if (d > -0.1 && d < 0.1 && depth > 3.5) {
    const ph = ((y / 1.35 + n1.n(x * 0.03, 5.5, z * 0.03) * 0.6) % 1 + 1) % 1;
    const bed = Math.abs(ph - 0.5) * 2 - 0.5; // ±0.5, a ledge at each bedding plane
    const sc = n0.n(x * 0.85 + 13.1, y * 1.25, z * 0.85 - 7.7);
    d += bed * 0.022 + sc * 0.03;
  }
  return d;
}

/** Is (x, y, z) under (or within `up` metres above) the water of a giant cavern's lake? */
export function underLake(p, x, y, z, up = 0.3, reach = 1.7) {
  const V = p.net && p.net.vaults;
  if (!V) return false;
  for (const v of V) {
    const L = v.lake;
    if (!L || y > L.wl + up || y < L.wl - L.D - 3 || Math.abs(x - L.x) > v.Rm || Math.abs(z - L.z) > v.Rm) continue;
    if (lakeDist(L, p.noise, x, z) < reach) return true;
  }
  return false;
}

/** How much of dinosaur country a point is in (0..1): wide regions between 26 and 135 m down. */
export function dinoAt(p, x, y, z) {
  if (p.floor) return p.floor.biome === 4 ? 1 : 0;
  const depth = -y;
  if (depth < 26 || depth > 135) return 0;
  const n = dinoNoise(p, x, z);
  const fade = Math.min(1, (depth - 26) / 8, (135 - depth) / 8);
  return Math.max(0, Math.min(1, (n - 0.35) / 0.1)) * fade;
}
/** The slow noise dinosaur country comes from (> 0.4: dino caverns), and the patch growDino adds to it. */
const dinoRaw = (p, x, z) => p.noise[0].n(x / 85 + 13.7, 0.73, z / 85 - 6.1);
const dinoBump = (g, x, z) => { const q = g ? 1 - ((x - g.x) ** 2 + (z - g.z) ** 2) / (g.r * g.r) : 0; return q > 0 ? g.k * q * q : 0; };
const dinoNoise = (p, x, z) => dinoRaw(p, x, z) + dinoBump(p.dinoGrow, x, z);
/**
 * Every mine has dinosaur country (the raptors, the shellbacks and the lone raptor you can tame
 * live nowhere else). The noise alone leaves some worlds with none, or a sliver: those get it grown
 * round where the noise comes closest, well inside the cave network, until it covers DINO_MIN of
 * the mine. → { x, z, r, k } (plan.dinoGrow), or null when the noise has enough on its own (those
 * worlds stay exactly as they were).
 */
const DINO_MIN = 0.03;
function growDino(p) {
  const pts = [];
  for (let x = -80; x <= 80; x += 4) for (let z = -80; z <= 80; z += 4) pts.push({ x, z, n: dinoRaw(p, x, z) });
  const cover = (g) => pts.reduce((c, q) => c + (q.n + dinoBump(g, q.x, q.z) > 0.4 ? 1 : 0), 0) / pts.length;
  if (cover(null) >= DINO_MIN) return null;
  let best = null;
  for (const q of pts) if (Math.abs(q.x) <= 56 && Math.abs(q.z) <= 56 && (!best || q.n > best.n)) best = q;
  const g = { x: best.x, z: best.z, r: 36, k: 0 };
  while (g.k < 2 && cover(g) < DINO_MIN) g.k = Math.round((g.k + 0.05) * 100) / 100;
  return g;
}

/**
 * Biomes (zones 1–3, and dinosaur country): 0 plain, 1 mossy grotto, 2 sandstone hollows,
 * 3 mushroom hollow, 4 dino caverns.
 * Big regions from slow noise; they change materials and dressing, never the cave shapes.
 */
export const BIOMES = [
  null,
  { id: 'moss', name: 'Mossy Grotto', desc: 'glow moss on every stone and vines hanging from the roof', tint: [0.0, 0.035, 0.012], fog: [0.0, 0.008, 0.004] },
  { id: 'dry', name: 'Sandstone Hollows', desc: 'warm and dusty; sand floors pour away under your paws', tint: [0.04, 0.022, 0.0], fog: [0.012, 0.006, 0.0] },
  { id: 'fungus', name: 'Mushroom Hollow', desc: 'glowcaps taller than a mole, soft mycelium underfoot', tint: [0.012, 0.0, 0.04], fog: [0.004, 0.0, 0.012] },
  { id: 'dino', name: 'Dino Caverns', desc: 'huge warm halls of ferns and old bones. Something big is breathing.', tint: [0.03, 0.035, 0.0], fog: [0.01, 0.012, 0.002] },
];
export function biomeAt(p, x, y, z) {
  if (p.floor) return p.floor.biome || 0;
  const depth = -y;
  if (dinoAt(p, x, y, z) > 0.5) return 4;
  if (depth < 3 || depth > ZONE_DEPTHS[3]) return 0;
  const b = p.noise[3].n(x / 40 + 7.3, y / 50 + 1.9, z / 40 - 3.1);
  if (b > 0.24) return 1;
  if (b < -0.26) return 2;
  if (p.noise[0].n(x / 46 - 11.5, y / 50 + 4.4, z / 46 + 5.2) > 0.27) return 3;
  return 0;
}

/** trilinear sample of a coarse NS³ field at cell o with fractions fx, fy, fz */
function tri(f, o, fx, fy, fz) {
  const c00 = f[o] + (f[o + 1] - f[o]) * fx, c10 = f[o + NS] + (f[o + NS + 1] - f[o + NS]) * fx;
  const o2 = o + NS * NS;
  const c01 = f[o2] + (f[o2 + 1] - f[o2]) * fx, c11 = f[o2 + NS] + (f[o2 + NS + 1] - f[o2 + NS]) * fx;
  const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
  return c0 + (c1 - c0) * fz;
}

export class ChunkGen {
  constructor(plan) {
    this.plan = plan;
    this.dens = new Float32Array(NS * NS * NS);
    this.band = new Float32Array(NS * NS * NS);
    this.pock = new Float32Array(NS * NS * NS);
    // two noises whose zero sets cross in thin tubes: roots hanging down through the topsoil
    this.ra = new Float32Array(NS * NS * NS);
    this.rb = new Float32Array(NS * NS * NS);
    this.bio = new Uint8Array(NS * NS * NS); // biome per sample
    this.patch = new Float32Array(NS * NS * NS); // moss / sand / mycelium patches
    this.lump = new Float32Array(NS * NS * NS); // half-meter lumps on every cave surface
    this.vcols = makeColumns(CS); // a giant cavern's stalactites, stalagmites and columns (gen/vaults.js)
  }

  /**
   * Fill vox (Uint8Array CS³, index x + CS*(y + CS*z)) for chunk (cx, cy, cz).
   * Returns the ore deposits that reach into this chunk: [{id, oreId, item, x, y, z, r, q, seed}].
   */
  generate(cx, cy, cz, vox) {
    const deps = [];
    const p = this.plan, [n0, n1, n2, n3] = p.noise;
    const X0 = cx * CS, Y0 = cy * CS, Z0 = cz * CS;
    const B = BOUNDS;
    // coarse fields
    for (let k = 0; k < NS; k++) for (let j = 0; j < NS; j++) for (let i = 0; i < NS; i++) {
      const x = (X0 + i * S) / VOX, y = (Y0 + j * S) / VOX, z = (Z0 + k * S) / VOX;
      const depth = -y;
      const d = caveDensity(p, x, y, z);
      const o = i + NS * (j + NS * k);
      this.dens[o] = d;
      this.band[o] = depth + n3.fbm(x / 9, y / 9, z / 9, 2) * 3.2;
      this.pock[o] = n1.fbm(x / 6 + 100, y / 6, z / 6, 2);
      if (depth < 7) { this.ra[o] = n2.n(x / 1.1, y / 3.2, z / 1.1); this.rb[o] = n0.n(x / 1.1 + 40, y / 3.2, z / 1.1 - 40); } else { this.ra[o] = 1; this.rb[o] = 1; }
      this.bio[o] = biomeAt(p, x, y, z);
      this.patch[o] = n0.n(x / 1.6 + 3.3, y / 1.6, z / 1.6 - 7.7);
      this.lump[o] = n1.n(x / 0.7 - 21.1, y / 0.7 + 5.5, z / 0.7 + 13.9) * 0.035;
    }
    const hx = p.house;
    const VD = vaultColumns(p, X0, Y0, Z0, CS, VOX, this.vcols);
    this.vaultHere = VD ? VD.v : null;
    for (let lz = 0; lz < CS; lz++) {
      const kz = lz / S | 0, fz = (lz % S) / S;
      for (let ly = 0; ly < CS; ly++) {
        const jy = ly / S | 0, fy = (ly % S) / S;
        for (let lx = 0; lx < CS; lx++) {
          const ix = lx / S | 0, fx = (lx % S) / S;
          const o = ix + NS * (jy + NS * kz);
          const vx = X0 + lx, vy = Y0 + ly, vz = Z0 + lz;
          const xm = vx / VOX, ym = vy / VOX, zm = vz / VOX;
          const vi = lx + CS * (ly + CS * lz);
          // world shell
          if (xm < B.x0 + 1 || xm > B.x1 - 1 || zm < B.z0 + 1 || zm > B.z1 - 1 || ym < B.y0 + 1) { vox[vi] = M.BEDROCK; continue; }
          if (ym > B.y1 - 0.5) { vox[vi] = M.BEDROCK; continue; }
          // lumpy, not speckled: smooth half-meter lumps and a hair of per-voxel grain (together
          // under isSolid's 0.05 margin)
          const dens = tri(this.dens, o, fx, fy, fz) + tri(this.lump, o, fx, fy, fz) + (h3(vx, vy, vz, p.seed) - 0.5) * 0.012;
          if (dens > 0) {
            // a giant cavern's formations (gen/vaults.js) stand in its open air
            const fm = VD && VD.has[lx + CS * lz] ? vaultSolid(VD, lx + CS * lz, xm, ym, zm, h3(vx, vy, vz, p.seed + 3) - 0.5) : 0;
            vox[vi] = fm;
            continue;
          }
          const band = tri(this.band, o, fx, fy, fz);
          const zone = zoneAt(Math.max(0, band));
          const zm2 = ZMAT[zone];
          const layer = Math.floor(band / 2.6);
          let m = (layer & 3) === 0 ? zm2.b : (layer & 3) === 2 ? zm2.c : zm2.a;
          if (zone === 1 && band > 14) m = (layer & 1) ? M.STONE : M.CLAY;
          if (tri(this.pock, o, fx, fy, fz) > 0.34) m = zm2.pocket;
          const bio = this.bio[o];
          if (bio === 2 && (m === M.DIRT || m === M.LOAM || m === M.CLAY || m === M.MUDSTONE)) m = M.SANDSTONE;
          else if (zone === 1 && band < 4 && bio !== 2) {
            const t = 0.055 * (1 - Math.max(0, band) / 4);
            if (Math.abs(tri(this.ra, o, fx, fy, fz)) < t && Math.abs(tri(this.rb, o, fx, fy, fz)) < t) m = M.ROOTS;
          }
          vox[vi] = m;
        }
      }
    }
    // the burrow: solid planked walls (the house itself lives in the iso scene)
    this.fillBox(vox, X0, Y0, Z0, hx.x0 - 0.45, hx.y0 - 0.5, hx.z0 - 0.45, hx.x1 + 0.45, hx.y1 + 0.6, hx.z1 + 0.45, M.BURROW);
    // features
    const cx0 = X0 / VOX, cy0 = Y0 / VOX, cz0 = Z0 / VOX, cx1 = (X0 + CS) / VOX, cy1 = (Y0 + CS) / VOX, cz1 = (Z0 + CS) / VOX;
    for (const f of p.features) {
      const bb = f.bb;
      if (bb[3] < cx0 || bb[0] > cx1 || bb[4] < cy0 || bb[1] > cy1 || bb[5] < cz0 || bb[2] > cz1) continue;
      this.stamp(f, vox, X0, Y0, Z0);
    }
    // falls pouring from the roofs of the giant caverns into their lakes (gen/vaults.js)
    stampFalls(p.falls, vox, X0, Y0, Z0, CS, VOX, NATURAL);
    // no lone voxels floating in the air
    this.unspeck(vox);
    // decorations need to know where the air is
    this.decorate(vox, X0, Y0, Z0);
    // glowing crystal clusters in the giant caverns, then the veins of ore through the rock
    stampClusters(p.clusters, vox, X0, Y0, Z0, CS, VOX, NATURAL);
    stampVeins(p.veins, vox, X0, Y0, Z0, CS, VOX, VEIN_HOST);
    // ore deposits last (inside rock only)
    for (const a of p.areas) {
      if (a.x + a.r + 1 < cx0 || a.x - a.r - 1 > cx1 || a.y + a.r < cy0 - 1 || a.y - a.r > cy1 + 1 || a.z + a.r + 1 < cz0 || a.z - a.r - 1 > cz1) continue;
      a.deposits.forEach((d, i) => { if (this.stampDeposit(d, a, vox, X0, Y0, Z0)) deps.push({ id: `a${a.id}_${i}`, oreId: a.oreId, item: a.item, ...d }); });
    }
    // scattered common ore everywhere
    for (const sd of this.scatter(cx, cy, cz)) if (this.stampDeposit(sd, sd, vox, X0, Y0, Z0)) deps.push(sd);
    return deps;
  }

  /**
   * The common ore scattered through this chunk: about one deposit per 20 m³ of rock is drawn (the
   * hash stream and the ids stay as they were), then thinned: SCATTER_KEEP of the plain ores stay,
   * SCATTER_KEEP_GEM of the gems (ore was far too common; the gems are cut less, but the rarest (veins.js RARE) as
   * much as plain ore, so they never outnumber their zone's metal).
   */
  scatter(cx, cy, cz) {
    const p = this.plan, CM = CS / VOX;
    const cx0 = cx * CM, cy0 = cy * CM, cz0 = cz * CM;
    const zone = zoneAt(Math.max(0, -(cy0 + CM / 2)));
    const spawn = ORE_SPAWN[zone] || [];
    const hc = h3i(cx, cy, cz, p.seed + 5);
    const per = (CM * CM * CM) / 20; // expected deposits in this chunk
    const n = Math.floor(per) + (((hc >>> 8) % 1000) / 1000 < per - Math.floor(per) ? 1 : 0);
    const out = [];
    for (let k = 0; k < n && spawn.length; k++) {
      const e = spawn[(hc >>> (4 + k * 3)) % Math.min(3, spawn.length)];
      if (h3(cx, cy, cz, k + 41) >= (VEIN_GEMS.has(e[0]) && !VEIN_RARE.has(e[0]) ? SCATTER_KEEP_GEM : SCATTER_KEEP)) continue;
      out.push({ id: `s${cx}_${cy}_${cz}_${k}`, oreId: ORE_ID[e[0]], item: e[0], x: cx0 + h3(cx, cy, cz, k + 1) * CM, y: cy0 + h3(cx, cy, cz, k + 9) * CM, z: cz0 + h3(cx, cy, cz, k + 17) * CM, r: 0.14 + h3(cx, cy, cz, k + 3) * 0.14, q: 70 + h3(cx, cy, cz, k + 5) * 25, seed: hc + k });
    }
    return out;
  }

  /** Deposits reaching into a chunk without generating it (for chunks that are solid rock). */
  depositsFor(cx, cy, cz) {
    const p = this.plan, CM = CS / VOX;
    const cx0 = cx * CM, cy0 = cy * CM, cz0 = cz * CM, cx1 = cx0 + CM, cy1 = cy0 + CM, cz1 = cz0 + CM;
    const out = [];
    for (const a of p.areas) {
      if (a.x + a.r + 1 < cx0 || a.x - a.r - 1 > cx1 || a.y + a.r < cy0 - 1 || a.y - a.r > cy1 + 1 || a.z + a.r + 1 < cz0 || a.z - a.r - 1 > cz1) continue;
      a.deposits.forEach((d, i) => {
        if (d.x + d.r < cx0 || d.x - d.r > cx1 || d.y + d.r < cy0 || d.y - d.r > cy1 || d.z + d.r < cz0 || d.z - d.r > cz1) return;
        out.push({ id: `a${a.id}_${i}`, oreId: a.oreId, item: a.item, ...d });
      });
    }
    for (const sd of this.scatter(cx, cy, cz)) out.push(sd);
    return out;
  }

  /**
   * True when the chunk is rock all the way through: no cave reaches into it and no feature
   * touches it. Such chunks are never generated or meshed until something digs into them.
   */
  isSolid(cx, cy, cz) {
    const p = this.plan, CM = CS / VOX;
    const cx0 = cx * CM, cy0 = cy * CM, cz0 = cz * CM, cx1 = cx0 + CM, cy1 = cy0 + CM, cz1 = cz0 + CM;
    const hx = p.house;
    if (cx1 > hx.x0 - 1 && cx0 < hx.x1 + 1 && cy1 > hx.y0 - 1 && cy0 < hx.y1 + 1 && cz1 > hx.z0 - 1 && cz0 < hx.z1 + 1) return false;
    // a margin around the chunk too: its outer voxels are the walls of any cave next door
    const mg = 0.35;
    for (const f of p.features) {
      const bb = f.bb;
      if (bb[3] < cx0 - mg || bb[0] > cx1 + mg || bb[4] < cy0 - mg || bb[1] > cy1 + mg || bb[5] < cz0 - mg || bb[2] > cz1 + mg) continue;
      return false;
    }
    const X0 = cx * CS, Y0 = cy * CS, Z0 = cz * CS;
    for (let k = -1; k <= NS; k++) for (let j = -1; j <= NS; j++) for (let i = -1; i <= NS; i++) {
      const x = (X0 + i * S) / VOX, y = (Y0 + j * S) / VOX, z = (Z0 + k * S) / VOX;
      if (caveDensity(p, x, y, z) > -0.05) return false;
    }
    return true;
  }

  fillBox(vox, X0, Y0, Z0, x0, y0, z0, x1, y1, z1, m) {
    const a = this.clip(x0, y0, z0, x1, y1, z1, X0, Y0, Z0);
    if (!a) return;
    for (let z = a[2]; z < a[5]; z++) for (let y = a[1]; y < a[4]; y++) for (let x = a[0]; x < a[3]; x++) vox[x + CS * (y + CS * z)] = m;
  }

  /** meters AABB → local voxel range [x0,y0,z0,x1,y1,z1) or null */
  clip(x0, y0, z0, x1, y1, z1, X0, Y0, Z0) {
    const lx0 = Math.max(0, Math.floor(x0 * VOX) - X0), ly0 = Math.max(0, Math.floor(y0 * VOX) - Y0), lz0 = Math.max(0, Math.floor(z0 * VOX) - Z0);
    const lx1 = Math.min(CS, Math.ceil(x1 * VOX) - X0), ly1 = Math.min(CS, Math.ceil(y1 * VOX) - Y0), lz1 = Math.min(CS, Math.ceil(z1 * VOX) - Z0);
    if (lx0 >= lx1 || ly0 >= ly1 || lz0 >= lz1) return null;
    return [lx0, ly0, lz0, lx1, ly1, lz1];
  }

  stamp(f, vox, X0, Y0, Z0) {
    if (f.kind === 'prologue') { stampPrologue(f, vox, X0, Y0, Z0, CS); return; }
    if (f.kind === 'passage') { stampPassage(f, vox, X0, Y0, Z0, CS); return; }
    if (f.kind === 'lift' || f.kind === 'stop') { stampLift(f, vox, X0, Y0, Z0, CS); return; }
    if (f.kind === 'shaft') { stampShaft(f, vox, X0, Y0, Z0, CS); return; }
    if (f.kind === 'burrow') { stampBurrow(f, vox, X0, Y0, Z0, CS); return; }
    if (f.kind === 'ruin') { stampRuin(f, vox, X0, Y0, Z0, CS); return; }
    const p = this.plan, bb = f.bb;
    const a = this.clip(bb[0], bb[1], bb[2], bb[3], bb[4], bb[5], X0, Y0, Z0);
    if (!a) return;
    for (let z = a[2]; z < a[5]; z++) for (let y = a[1]; y < a[4]; y++) for (let x = a[0]; x < a[3]; x++) {
      const vx = X0 + x, vy = Y0 + y, vz = Z0 + z;
      const xm = (vx + 0.5) / VOX, ym = (vy + 0.5) / VOX, zm = (vz + 0.5) / VOX;
      const vi = x + CS * (y + CS * z);
      const cur = vox[vi];
      if (cur === M.BEDROCK && f.kind !== 'mouth') continue;
      if (f.kind === 'sphere') {
        const dx = (xm - f.x) / f.r, dy = (ym - f.y) / (f.ry || f.r), dz = (zm - f.z) / f.r;
        const d2 = dx * dx + dy * dy + dz * dz + (h3(vx, vy, vz, 3) - 0.5) * 0.12;
        if (d2 < 1 && cur !== M.BURROW) vox[vi] = f.m;
      } else if (f.kind === 'lake' && f.basin) {
        // a giant cavern's lake: its basin (the cavern's own floor) fills up to the level
        if (cur === 0 && ym < f.wl) {
          const v = p.net.vaults[f.vault];
          if (v && v.lake && lakeDist(v.lake, p.noise, xm, zm) < 1.75) vox[vi] = f.fluid;
        }
      } else if (f.kind === 'lake') {
        const dx = (xm - f.x) / f.r, dy = (ym - f.y) / (f.r * 0.55), dz = (zm - f.z) / f.r;
        const d2 = dx * dx + dy * dy + dz * dz + (h3(vx, vy, vz, 4) - 0.5) * 0.1;
        if (d2 < 1 && cur !== M.BURROW) vox[vi] = ym < (f.wl ?? f.y - f.r * 0.12) ? f.fluid : 0;
        else if (d2 < 1.25 && f.fluid === M.LAVA && cur && cur < 40) vox[vi] = h3(vx, vy, vz, 5) < 0.5 ? M.MAGMAROCK : M.OBSIDIAN;
        else if (d2 < 1.32 && f.shell && cur === 0 && ym < (f.wl ?? f.y - f.r * 0.12) + 0.2) vox[vi] = f.shell; // seal caves below the waterline
      } else if (f.kind === 'fill') {
        // (wave 22, floors) fill the air in a box: a plug of rubble, a warden's seal, a heap over the way down
        if (cur !== 0 || xm < f.x0 || xm > f.x1 || ym < f.y0 || ym > f.y1 || zm < f.z0 || zm > f.z1) continue;
        if (f.round) {
          const ux = (xm - (f.x0 + f.x1) / 2) / ((f.x1 - f.x0) / 2), uz = (zm - (f.z0 + f.z1) / 2) / ((f.z1 - f.z0) / 2), r2 = ux * ux + uz * uz;
          if (r2 > 1 || ym > f.y1 - (f.y1 - f.y0) * 0.45 * r2 + (h3(vx >> 1, vy >> 1, vz >> 1, 61) - 0.5) * 0.12) continue;
        }
        vox[vi] = f.m;
      } else if (f.kind === 'box' || f.kind === 'mouth') {
        if (xm < f.x0 || xm > f.x1 || ym < f.y0 || ym > f.y1 || zm < f.z0 || zm > f.z1) {
          // the back of the burrow wall at the end of a mouth: a planked door in a timber frame
          if (f.kind === 'mouth' && cur === M.BURROW) {
            const lat = f.dir[0] ? zm : xm, l0 = f.dir[0] ? f.z0 : f.x0, l1 = f.dir[0] ? f.z1 : f.x1;
            const ax = f.dir[0] ? xm : zm;
            const end = f.dir[0] ? (f.dir[0] < 0 ? f.x1 : f.x0) : (f.dir[2] < 0 ? f.z1 : f.z0);
            if (Math.abs(ax - end) < 0.13 && lat > l0 - 0.13 && lat < l1 + 0.13 && ym >= f.y0 && ym < f.y1 + 0.13) {
              const edge = lat < l0 + 0.02 || lat > l1 - 0.02 || ym > f.y1 - 0.02;
              vox[vi] = edge ? M.TIMBER : M.DOOR;
            }
            continue;
          }
          continue;
        }
        if (f.kind === 'mouth') {
          // frame the mouth with warm planks on the burrow side
          vox[vi] = 0;
        } else vox[vi] = f.m;
      } else if (f.kind === 'geode') {
        // a hollow stone egg: a hard shell, a lining of crystal spikes, air inside
        const d = Math.hypot(xm - f.x, ym - f.y, zm - f.z) / f.r + (h3(vx, vy, vz, 29) - 0.5) * 0.08;
        if (d < 0.6) vox[vi] = h3(vx, vy, vz, 31) < 0.06 && d > 0.48 ? M.CRYSTAL : 0;
        else if (d < 0.8) vox[vi] = h3(vx >> 1, vy >> 1, vz >> 1, 33) < 0.3 + (d - 0.6) * 2 ? M.CRYSTAL : 0;
        else if (d < 1 && !(f.open && !cur)) vox[vi] = M.GEODE; // a cracked-open one leaves the cave it opens into
      } else if (f.kind === 'gate') {
        // the way to Deep Town: a natural rock arch, a thick rough ring of limestone hung with
        // flowstone round a rounded mouth, and the mouth running on into the rock as a short cave
        // (warm light deep in it; amber crystals grow either side: Generator makePlan). Nobody built it.
        const dx = xm - f.x, dz = zm - f.z, dy = ym - f.y;
        const along = dx * 0.6 + dz * 0.8, across = -dx * 0.8 + dz * 0.6; // it faces south-west, toward the hall (+across)
        const lump = (h3(vx >> 2, vy >> 2, vz >> 2, 51) - 0.5) * 0.22 + (h3(vx >> 3, vy >> 3, vz >> 3, 52) - 0.5) * 0.3 + (h3(vx, vy, vz, 53) - 0.5) * 0.05;
        // the mouth: rounded at the top, narrowing a little as it goes in
        const deep = Math.max(0, -across);
        const w = 1.35 - deep * 0.12, hh = 2.45 - deep * 0.18;
        const mx = along / w, my = dy / hh;
        const mouth = dy > -0.1 && (my < 0.25 ? Math.abs(mx) < 1 + lump * 0.4 : mx * mx + (my - 0.25) * (my - 0.25) / 0.5625 < 1 + lump * 0.6);
        // the ring of rock round it, standing proud of the wall toward the hall
        const rx = along / 2.55, ry = (dy + 0.25) / 3.45;
        const ring = rx * rx + ry * ry < 1 + lump && across < 0.55 + lump * 0.8 && across > -0.9;
        if (mouth && across < 0.75 && across > -2.6) vox[vi] = 0;
        else if (ring) {
          // flowstone poured down the face in sheets, limestone between, a fringe on the lip
          const sheet = h3(vx >> 3, vy >> 4, vz >> 3, 54) < 0.45 && across > 0.15;
          vox[vi] = sheet || (my > 0.9 && my < 1.15) ? M.FLOWSTONE : (h3(vx >> 2, vy >> 3, vz >> 2, 55) < 0.3 ? M.STONE : M.LIMESTONE);
        }
        // a fringe of little dripstones along the inside of the arch's lip
        else if (mouth && across >= 0.75 && across < 1.0 && my > 0.7 && h3(vx >> 1, 0, vz >> 1, 56) < 0.35 && dy > hh * 0.85 - h3(vx >> 1, 1, vz >> 1, 57) * 0.5) vox[vi] = M.FLOWSTONE;
      }
    }
  }

  /** Moss on floors, crystals and stalactites, glowing bits (only inside this chunk). */
  decorate(vox, X0, Y0, Z0) {
    const p = this.plan, seed = p.seed;
    const P = this.patch;
    const C2 = CS * CS;
    // nothing grows in the crawl to Old Star's old dig (gen/prologue.js): the way through stays clear
    if (this.pro === undefined) this.pro = p.features.find((f) => f.kind === 'prologue') || null;
    const pf = this.pro, pbb = pf && pf.bb;
    const PL = pbb && !(pbb[3] < X0 / VOX || pbb[0] > (X0 + CS) / VOX || pbb[4] < Y0 / VOX || pbb[1] > (Y0 + CS) / VOX || pbb[5] < Z0 / VOX || pbb[2] > (Z0 + CS) / VOX) ? prologueLayout(pf) : null;
    // a giant cavern here: more dripstone, rimstone round its lake, rubble on its ledges, glowworms
    const VT = this.vaultHere;
    const inVault = (xm, zm) => { const dx = xm - VT.x, dz = zm - VT.z; return Math.hypot((dx * VT.c + dz * VT.s) * VT.iRx, (-dx * VT.s + dz * VT.c) * VT.iRz) < 1.08; };
    for (let z = 0; z < CS; z++) for (let y = 1; y < CS - 1; y++) for (let x = 0; x < CS; x++) {
      const vi = x + CS * y + C2 * z;
      const m = vox[vi];
      if (!NATURAL[m]) continue;
      const airUp = vox[vi + CS] === 0, airDown = vox[vi - CS] === 0;
      const inX = x > 0 && x < CS - 1, inZ = z > 0 && z < CS - 1;
      const airSide = inX && inZ && (vox[vi - 1] === 0 || vox[vi + 1] === 0 || vox[vi - C2] === 0 || vox[vi + C2] === 0);
      if (!airUp && !airDown && !airSide) continue;
      const vx = X0 + x, vy = Y0 + y, vz = Z0 + z;
      if (PL && prologueInside(PL, (vx + 0.5) / VOX, (vy + 0.5) / VOX, (vz + 0.5) / VOX, 0.5)) continue;
      const depth = -vy / VOX;
      const zone = zoneAt(depth);
      const o = (x >> 2) + NS * ((y >> 2) + NS * (z >> 2));
      const bio = this.bio[o];
      const pt = tri(P, o, (x & 3) / 4, (y & 3) / 4, (z & 3) / 4);
      const h = h3(vx, vy, vz, seed + 41);
      const xm = (vx + 0.5) / VOX, ym = (vy + 0.5) / VOX, zm = (vz + 0.5) / VOX;
      const vlt = VT && inVault(xm, zm) ? VT : null;
      if (airUp && vlt) {
        const L = vlt.lake;
        // rimstone dams round the lake's shore, rubble on the ledges, talus and piles
        if (L && L.fluid === 'water' && ym > L.wl - 0.08 && ym < L.wl + 0.35 && zone <= 5) {
          const dL = lakeDist(L, p.noise, xm, zm);
          if (dL > 0.8 && dL < 1.55 && pt > -0.35) { vox[vi] = zone === 5 ? M.ICE : M.FLOWSTONE; continue; }
        }
        if (ym > vlt.y0 + 1.1 && zone <= 3 && NATURAL[vox[vi - CS]] && pt < 0.25) { vox[vi] = pt < -0.2 ? M.GRAVEL : M.RUBBLE; continue; }
      }
      // (wave 18) wet rock round the water: a glossy band of wet calcite at the shore and a hand
      // above it, where the splash and the drips keep it wet (ice in the frost)
      if (inX && inZ && zone <= 5 && m !== M.CRYSTALROCK) {
        let wet = false;
        for (let k = 0; k <= 3 && !wet && y - k >= 1; k++) {
          const wi = vi - CS * k;
          wet = vox[wi - 1] === M.WATER || vox[wi + 1] === M.WATER || vox[wi - C2] === M.WATER || vox[wi + C2] === M.WATER || (k > 0 && vox[wi] === M.WATER);
        }
        if (wet && (zone >= 2 || pt > -0.4)) { vox[vi] = zone === 5 ? M.ICE : zone === 1 && pt > 0.3 ? M.MOSS : M.FLOWSTONE; continue; }
      }
      if (airUp && m === M.FLOWSTONE && vlt) {
        // (the giant caverns' columns and dripstone stay clean calcite: no dirt on their ledges)
      } else if (airUp) {
        // floors: bare earth and gravel in the plain caves (a moss patch only where it's damp and
        // near the top), moss in the lush grotto and the dino halls, sand, mycelium
        if (bio === 1) { if (pt > -0.2 && m !== M.CRYSTALROCK) vox[vi] = M.MOSS; else if (pt < -0.55) vox[vi] = M.GRAVEL; }
        else if (bio === 2) { if (pt > -0.35) { vox[vi] = M.SAND; if (NATURAL[vox[vi - CS]]) vox[vi - CS] = M.SAND; } }
        else if (bio === 3) { if (pt > -0.25) vox[vi] = M.MYCEL; }
        else if (bio === 4) { if (pt > 0.05 && m !== M.CRYSTALROCK) vox[vi] = M.MOSS; }
        else if (zone <= 3 && m !== M.CRYSTALROCK && m !== M.ROOTS) {
          if (zone === 1 && depth < 9 && pt > 0.5 && h < 0.8) vox[vi] = M.MOSS;
          else if (pt < -0.3 && NATURAL[vox[vi - CS]]) vox[vi] = M.GRAVEL;
          else if (zone <= 2 && pt > -0.05) vox[vi] = M.DIRT;
        }
        // (wave 18) scree along the foot of the walls: chips and flakes that came off the rock, now
        // and then a loose stone sitting on them
        if (zone <= 4 && !vlt && bio !== 3 && inX && inZ && y < CS - 2 && vox[vi] === m) {
          const up = vi + CS;
          if ((vox[up - 1] !== 0 && vox[up - 1] !== M.WATER) || (vox[up + 1] !== 0 && vox[up + 1] !== M.WATER) || (vox[up - C2] !== 0 && vox[up - C2] !== M.WATER) || (vox[up + C2] !== 0 && vox[up + C2] !== M.WATER)) {
            if (h < 0.55) vox[vi] = h < 0.32 ? M.RUBBLE : M.GRAVEL;
            if (h < 0.1 && vox[up] === 0) vox[up] = M.RUBBLE;
          }
        }
        // mushrooms: a few giants per meter-cell anchor (the small stuff, the ferns, grass and
        // glowcap buttons, are drawn as painted cards by Vegetation.js now: no blocky voxel plants)
        if (bio === 3) {
          const cx = Math.floor(vx / VOX), cz = Math.floor(vz / VOX);
          if (h3(cx, cz, 2, seed + 63) < 0.5 && (vx - cx * VOX) === Math.floor(h3(cx, cz, 0, seed + 61) * VOX) && (vz - cz * VOX) === Math.floor(h3(cx, cz, 1, seed + 61) * VOX)) this.mushroom(vox, x, y + 1, z, h3(cx, cz, 3, seed + 67));
        } else if (bio === 4) {
          // dinosaur country: now and then the bones of something huge
          const cx = Math.floor(vx / VOX), cz = Math.floor(vz / VOX);
          if (h3(cx, cz, 5, seed + 71) < 0.07 && (vx - cx * VOX) === Math.floor(h3(cx, cz, 0, seed + 73) * VOX) && (vz - cz * VOX) === Math.floor(h3(cx, cz, 1, seed + 73) * VOX)) this.ribs(vox, x, y + 1, z, h3(cx, cz, 3, seed + 75));
        }
        // calcite: pale flowstone aprons where the floor stays wet (the limestone layers)
        if (zone >= 2 && zone <= 3 && bio !== 2 && bio !== 3 && vox[vi] === m && pt > 0.5 && h3(vx >> 3, vy >> 2, vz >> 3, seed + 55) < 0.35) vox[vi] = M.FLOWSTONE;
        // crystal spikes on cave floors (grotto, frost, core); stalagmites in the upper zones
        if ((zone === 3 || zone === 5 || zone === 6) && h3(vx >> SH, vy, vz >> SH, seed + 43) < 0.012) this.crystal(vox, x, y + 1, z, 1, zone === 5 ? M.CRYSTAL_ICE : zone === 6 ? M.CRYSTAL_VOID : M.CRYSTAL, (4 + (h * 60 | 0) % 6) * VK, h3(vx, vy, vz, seed + 44));
        else if (zone <= 2 && bio !== 3 && h3(vx >> SH, vy, vz >> SH, seed + 45) < (vlt ? 0.014 : 0.006)) this.spike(vox, x, y + 1, z, 1, bio === 2 ? M.SANDSTONE : zone === 1 ? M.STONE : M.FLOWSTONE, (3 + (h * 70 | 0) % 5) * VK, h3(vx, vy, vz, seed + 46));
      } else if (airDown) {
        // ceilings: stalactites and crystals (hanging vines and roots are Vegetation.js cards)
        const h2 = h3(vx, vy, vz, seed + 47);
        if (bio === 1 && pt > -0.3) vox[vi] = M.MOSS;
        else if ((bio === 4 || (zone === 1 && depth < 12 && bio !== 2)) && pt > 0.1 && (m === M.DIRT || m === M.LOAM || m === M.CLAY)) vox[vi] = M.ROOTS; // rooty roofs the roots hang from
        if (vlt && zone !== 4 && h3(vx, vy, vz, seed + 57) < 0.0035) this.glowworm(vox, x, y - 1, z, h2);
        else if ((zone >= 2 || vlt) && h3(vx >> SH, vy, vz >> SH, seed + 49) < (vlt ? 0.024 : 0.01)) this.spike(vox, x, y - 1, z, -1, zone >= 5 ? M.ICE : zone <= 3 && bio !== 2 ? M.FLOWSTONE : m, (3 + (h2 * 50 | 0) % 6) * VK, h3(vx, vy, vz, seed + 50));
        else if (zone === 3 && h2 < 0.004 / (VK * VK)) this.crystal(vox, x, y - 1, z, -1, M.CRYSTAL, 3 * VK, h2 * 7 % 1);
      } else if (bio === 1 && pt > 0.05) vox[vi] = M.MOSS; // mossy walls in the grotto
      else if (zone === 1 && depth < 15 && bio !== 2 && airSide && (m === M.DIRT || m === M.LOAM || m === M.CLAY || m === M.MUDSTONE || m === M.STONE) && this.rootAt(xm, ym, zm, depth)) {
        // (wave 18) roots breaking through the walls near the surface: thick cables of them snaking
        // down through the earth, standing proud of the wall here and there
        vox[vi] = M.ROOTS;
        if (h < 0.3) for (const o of [1, -1, C2, -C2]) if (vox[vi + o] === 0) { vox[vi + o] = M.ROOTS; break; }
      }
      else if (zone >= 1 && zone <= 3 && bio !== 2 && depth > 5 && pt > -0.25 && m !== M.CRYSTALROCK && h3(vx >> 3, vy >> 5, vz >> 3, seed + 53) < (vlt ? 0.34 : 0.16)) vox[vi] = M.FLOWSTONE; // flowstone poured down the walls in sheets
    }
  }

  /** (wave 18) On one of the root cables that run down through the earth near the surface? */
  rootAt(x, y, z, depth) {
    const N = this.plan.noise;
    const a = N[3].n(x * 0.9 + 5.5, y * 0.32 + 1.7, z * 0.9 - 2.2), b = N[2].n(x * 0.7 - 3.1, y * 0.5 + 3.3, z * 0.7 + 8.8);
    return Math.abs(a) < 0.055 * (1.2 - depth / 15) && Math.abs(b) < 0.45;
  }

  /** Clear voxels with air on all six sides (inside the chunk; natural materials only). */
  unspeck(vox) {
    const C2 = CS * CS;
    for (let z = 1; z < CS - 1; z++) for (let y = 1; y < CS - 1; y++) for (let x = 1; x < CS - 1; x++) {
      const vi = x + CS * y + C2 * z;
      if (!NATURAL[vox[vi]]) continue;
      if (vox[vi - 1] || vox[vi + 1] || vox[vi - CS] || vox[vi + CS] || vox[vi - C2] || vox[vi + C2]) continue;
      vox[vi] = 0;
    }
  }

  /** Ribs of something enormous: bone arches sticking out of the floor (only where they fit). */
  ribs(vox, x, y, z, k) {
    const C2 = CS * CS, R = Math.round((0.35 + k * 0.4) * VOX), n = 3 + ((k * 7) | 0) % 3, gap = 4;
    const along = k > 0.5;
    const len = (n - 1) * gap;
    if ((along ? x + len : x) >= CS - 1 || (along ? z : z + len) >= CS - 1 || x - R < 1 || z - R < 1 || x + R >= CS - 1 || z + R >= CS - 1 || y + R + 1 >= CS) return;
    for (let i = 0; i < n; i++) {
      const ox = along ? x + i * gap : x, oz = along ? z : z + i * gap;
      const r = R * (1 - Math.abs(i - (n - 1) / 2) / n * 0.6);
      for (let a = 0; a <= 40; a++) {
        const t = a / 40 * Math.PI, c = Math.cos(t) * r, h = Math.sin(t) * r * 1.15;
        const xx = along ? ox : ox + Math.round(c), zz = along ? oz + Math.round(c) : oz, yy = y + Math.round(h);
        for (const dt of [0, 1]) { const vi = xx + CS * (yy + dt) + C2 * zz; if (xx >= 0 && xx < CS && zz >= 0 && zz < CS && yy + dt < CS && vox[vi] === 0) vox[vi] = M.BONE; }
      }
    }
  }

  /** A giant glowcap: a pale stem and a domed glowing cap, only where it fits in this chunk. */
  mushroom(vox, x, y, z, k) {
    const sh = Math.round((0.4 + k * 0.8) * VOX), R = Math.round((0.24 + k * 0.34) * VOX), sr = k > 0.5 ? 2 : 1;
    if (x - R < 0 || x + R >= CS || z - R < 0 || z + R >= CS || y + sh + 4 >= CS) return;
    for (let i = 0; i < sh + 4; i++) if (vox[x + CS * (y + i + CS * z)] !== 0) return; // needs head room
    const put = (xx, yy, zz, m) => { const vi = xx + CS * (yy + CS * zz); if (vox[vi] === 0) vox[vi] = m; };
    for (let i = 0; i < sh; i++) {
      const lean = Math.round(Math.sin(i / sh * 1.6) * k * 2); // a slight curve
      for (let dz = -sr; dz <= sr; dz++) for (let dx = -sr; dx <= sr; dx++) if (dx * dx + dz * dz <= sr * sr + 0.5) put(x + dx + lean, y + i, z + dz, M.STEM);
    }
    const top = y + sh, lean = Math.round(Math.sin(1.6) * k * 2);
    for (let l = 0; l < 4; l++) {
      const r = R * Math.sqrt(1 - (l / 4.2) ** 2) - (l === 0 ? 0 : 0.5);
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r) continue;
        const xx = x + dx + lean;
        if (xx < 0 || xx >= CS) continue;
        // the underside is gills (stem-coloured) inside the rim
        put(xx, top + l, z + dz, l === 0 && d2 < (r - 1.5) * (r - 1.5) ? M.STEM : M.GLOWCAP);
      }
    }
  }

  /**
   * Dripstone grown voxel by voxel (dir -1 hangs from a roof, +1 stands on a floor): thick at the
   * root, ringed where it grew in spurts, leaning a little; a stalactite ends in a hanging drop, a
   * stalagmite in a blunt rounded top; now and then a smaller sister beside it (a curtain).
   */
  spike(vox, x, y, z, dir, m, len, k = 0.5, sister = true) {
    const C2 = CS * CS;
    const R0 = VK * (0.9 + k * 1.1) * (dir > 0 ? 1.25 : 1);
    const lx = (((k * 7.13) % 1) - 0.5) * len * 0.22, lz = (((k * 3.71) % 1) - 0.5) * len * 0.22;
    const put = (xx, yy, zz) => {
      if (xx < 0 || zz < 0 || xx >= CS || zz >= CS || yy < 0 || yy >= CS) return;
      const vi = xx + CS * yy + C2 * zz;
      if (vox[vi] === 0) vox[vi] = m;
    };
    let tipX = x, tipZ = z, tipY = y;
    for (let i = 0; i < len; i++) {
      const yy = y + dir * i;
      if (yy < 0 || yy >= CS) break;
      const t = i / len;
      let r = R0 * Math.pow(1 - t, dir < 0 ? 1.5 : 0.9) * (1 + 0.18 * Math.sin(i * 1.4 + k * 11));
      if (dir > 0 && t > 0.8) r *= Math.sqrt((1 - t) / 0.2) + 0.35; // a blunt, rounded top
      const cx = x + Math.round(lx * t * t), cz = z + Math.round(lz * t * t);
      const n = Math.ceil(r);
      for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r + (h3(cx + dx, yy, cz + dz, 91) - 0.3) * 1.6) continue;
        put(cx + dx, yy, cz + dz);
      }
      if (r < 0.5) put(cx, yy, cz); // the thin end is one voxel wide
      tipX = cx; tipZ = cz; tipY = yy;
    }
    // a drop hanging at a stalactite's tip
    if (dir < 0 && k > 0.35) { put(tipX, tipY - 1, tipZ); if (k > 0.75) put(tipX, tipY - 2, tipZ); }
    // a curtain: a smaller one or two in a line beside it
    if (sister && k > 0.55 && len > 4 * VK) {
      const sx = ((k * 13.7) % 1) < 0.5 ? 1 : 0, gap = Math.round(R0 * 1.6) + 1;
      this.spike(vox, x + gap * sx, y, z + gap * (1 - sx), dir, m, Math.round(len * 0.6), (k * 5.3) % 1, false);
      if (k > 0.8) this.spike(vox, x - gap * sx, y, z - gap * (1 - sx), dir, m, Math.round(len * 0.45), (k * 9.1) % 1, false);
    }
  }

  /**
   * A crystal grown from a floor (dir +1) or a roof (dir -1): a hexagonal prism, tilted, with a
   * six-sided pointed tip, and a few smaller crystals round its foot. Voxel by voxel, in this chunk.
   */
  crystal(vox, x, y, z, dir, m, len, k = 0.5, small = false) {
    const C2 = CS * CS;
    const th = (k * 6.283) % 6.283, tilt = (small ? 0.5 : 0.28) * ((k * 3.3) % 1);
    const ax = Math.sin(tilt) * Math.cos(th), ay = Math.cos(tilt) * dir, az = Math.sin(tilt) * Math.sin(th);
    // two axes across the prism
    let e1x = -az, e1y = 0, e1z = ax;
    let l = Math.hypot(e1x, e1z);
    if (l < 1e-3) { e1x = 1; e1z = 0; l = 1; }
    e1x /= l; e1z /= l;
    const e2x = ay * e1z - az * e1y, e2y = az * e1x - ax * e1z, e2z = ax * e1y - ay * e1x;
    const r = (small ? 0.8 : 1.2 + k * 1.1) * VK * 0.85;
    const R = Math.ceil(r + 1 + len * Math.sin(tilt)), L = len + 1;
    for (let dy = -1; dy <= L; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      // a quick box round the axis
      const px = dx, py = dy * dir, pz = dz;
      const t = px * ax + py * ay + pz * az;
      if (t < -0.5 || t > len) continue;
      const rx = px - ax * t, ry = py - ay * t, rz = pz - az * t;
      const a1 = rx * e1x + ry * e1y + rz * e1z, a2 = rx * e2x + ry * e2y + rz * e2z;
      const d = Math.max(Math.abs(a1), Math.abs(0.5 * a1 + 0.866 * a2), Math.abs(0.5 * a1 - 0.866 * a2));
      if (d > Math.min(r, (len - t) * 0.65)) continue;
      const xx = x + px, yy = y + py, zz = z + pz;
      if (xx < 0 || zz < 0 || yy < 0 || xx >= CS || zz >= CS || yy >= CS) continue;
      const vi = xx + CS * yy + C2 * zz;
      if (vox[vi] === 0) vox[vi] = m;
    }
    if (!small) for (let i = 0; i < 1 + ((k * 17) | 0) % 3; i++) {
      const a = k * 40 + i * 2.1, off = Math.round(r + 1.5);
      this.crystal(vox, x + Math.round(Math.cos(a) * off), y, z + Math.round(Math.sin(a) * off), dir, m, Math.max(2, Math.round(len * (0.35 + ((k * (i + 3) * 7.7) % 1) * 0.3))), (k * (i + 2) * 3.7) % 1, true);
    }
  }

  /** A glowworm on a cave roof: a glowing bead on a silk thread hanging below it. */
  glowworm(vox, x, y, z, k) {
    const C2 = CS * CS, n = 1 + ((k * 23) | 0) % 4;
    for (let i = 0; i < n; i++) {
      const yy = y - i;
      if (yy < 0) return;
      const vi = x + CS * yy + C2 * z;
      if (vox[vi] !== 0) return;
      vox[vi] = M.GLOWWORM;
    }
  }

  stampDeposit(d, area, vox, X0, Y0, Z0) {
    if (!area.oreId) return false;
    const a = this.clip(d.x - d.r - 0.2, d.y - d.r - 0.2, d.z - d.r - 0.2, d.x + d.r + 0.2, d.y + d.r + 0.2, d.z + d.r + 0.2, X0, Y0, Z0);
    if (!a) return false;
    const mo = ORE_BASE + area.oreId;
    let n = 0;
    for (let z = a[2]; z < a[5]; z++) for (let y = a[1]; y < a[4]; y++) for (let x = a[0]; x < a[3]; x++) {
      const vx = X0 + x, vy = Y0 + y, vz = Z0 + z;
      const dx = (vx + 0.5) / VOX - d.x, dy = (vy + 0.5) / VOX - d.y, dz = (vz + 0.5) / VOX - d.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) / d.r + (h3(vx, vy, vz, d.seed) - 0.5) * 0.5;
      if (dist > 1) continue;
      const vi = x + CS * (y + CS * z);
      const cur = vox[vi];
      if (!ORE_HOST[cur]) continue;
      vox[vi] = mo;
      n++;
    }
    return n > 0;
  }
}
