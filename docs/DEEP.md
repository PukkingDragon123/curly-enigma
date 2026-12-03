# First-person mining: shared contract

Mining is now full first person in a 3D voxel underground (scene `deep`). The house and town stay
3D isometric. This file is the contract between the parts; keep it up to date when an API changes.

## The story flow

1. **New Game** (TitleScene): `state.reset()`, then `game.goto('fall')`.
2. **`fall`** (FallScene): the mole and Nugget fall from the surface down a long shaft and crash
   through the ceiling of an old abandoned burrow. Ends with `game.goto('home', { from: 'fall' })`.
3. **`home`, from `fall`**: the landing (hole in the ceiling stays). Sets `flag('fallen', true)` and
   `flag('nugget', true)`. The door to Deep Town is caved in until `flag('escaped')`.
4. Walk up to any wall of the burrow and press E / tap: `game.goto('deep', { from: 'home', wall, t })`.
5. **`deep`**: first-person digging. The radar shows where the town is. Breaking into the town's
   gate cavern sets `flag('escaped', true)` and goes `game.goto('town', { from: 'escape' })`.
6. Walking back into the burrow through a tunnel mouth: `game.goto('home', { from: 'tunnel', wall, t })`.
7. Town lift: `game.goto('deep', { from: 'town', station })`; ringing a station bell in `deep`:
   `game.goto('town', { from: 'mine' })`.

## Coordinates (meters)

- x east, y up, z south (three.js). 1 iso tile = 1 m.
- The burrow is the box x ∈ [0, W], z ∈ [0, D], y ∈ [0, 3] with `[W, D] = roomSize(level)`
  (`src/iso/homeLayout.js`). Floor at y = 0. The fall shaft comes down through the ceiling.
- Walls: `n` is z = 0, `s` is z = D, `w` is x = 0, `e` is x = W. `t` = position along the wall in
  tiles (x for n/s, z for e/w), measured from the low end.
- Depth = -y. Zones by depth: Rootsoil 0–25 m, Clayworks 25–55, Crystal Grotto 55–90, Magma Deep
  90–130, Frost Vault 130–170, The Core 170–210.

## Save data (`state.data.deep`, owned by the deep scene)

- `tunnels: [{ wall, t }]`: tunnel mouths dug from the burrow walls (home draws them as openings).
- `stations: [n]`: lift stations found (town lift stops).
- Dug voxels are stored separately (`moleforge.world.v1` in localStorage).

## Engine and input

- `engine.render(scene, camera, { ...post, overlay: { scene, camera } })` draws a first-person layer
  (hands and tools) on top with its own outlines; it never clips into walls.
- `input.lockPointer()`, `input.unlockPointer()`, `input.pointerLocked`, `input.takeLook()` →
  `{dx, dy}` in CSS px (pointer-lock mouse movement plus touch look-drags written to `input.look`).

## First-person view model (`src/fps/ViewModel.js`)

```js
const vm = new ViewModel();              // owns vm.scene and vm.camera (own THREE.Scene + PerspectiveCamera)
vm.resize(aspect);
vm.setTool(kind, { item });              // 'pick' | 'chisel' | 'brush' | 'drill' | 'xray' | 'stake' | 'beam' | 'food' | 'none'
vm.update(dt, { speed, grounded, climbing, swimming, look: { dx, dy }, lamp: { color, intensity }, ambient });
vm.swing(kind, dur);                     // wind-up; the strike lands after `dur` seconds
vm.impact(kind, strength);               // contact recoil and shake (the game spawns particles)
vm.use(kind, on);                        // continuous use: brush / drill / x-ray
vm.eat(itemId); vm.hurt(); vm.dispose();
```

Also: `vm.world` (a group the scene adds to its world scene once: the x-ray beam haze, which the
overlay pass can't blend; pass `camera` to `update()` so it lines up), `update()` options `camera`
and `heat` (0–1 drill glow), `vm.tipView(out)` (tool tip in view space), `vm.shake`, `vm.heat`,
`vm.busy`; `TOOL_KINDS` and `VMV` (voxel size) are exported. Showroom: `?scene=showroom&mode=fps`.

## HUD (`hud = 'deep'`)

- `ui.setRadar(provider | null, { heading: () => yaw })`: `provider(o)` returns
  `{ x, y, z, heading, range, explored: { size, cell, data, ox, oz }, markers: [{ kind, x, y, z, label, color, r }] }`.
  `heading` is the camera yaw: forward = (-sin h, 0, -cos h) (the optional `opts.heading` is read
  every frame for smooth turning). `explored` is a size×size grid, row-major `data[iz * size + ix]`,
  cell [0,0] at world (`ox`, `oz`): 0 unknown, 1 open, 2 water, 3 lava, 4 known rock. The survey map
  calls `provider({ survey: true, y })` for a bigger grid on another layer.
  Marker kinds: `home`, `town`, `ore`, `danger` (`r` = radius m), `enemy`, `station`, `stake`.
- `ui.openSurvey()` (also M or a tap on the radar): the full map; its "Head home" calls `game.scene.headHome()`.
- `ui.setCrosshair({ visible, kind, label, progress } | null)`: kind `none` | `rock` | `ore` | `enemy` | `use`.
- The scene clears both on exit: `ui.setRadar(null)`, `ui.setCrosshair(null)`.
- Touch in `deep`: stick (move, up = forward), drag on the right half to look (adds to
  `input.look`), buttons dig (holds mouse button 0), jump (Space), use (E), snack (Q), next tool (wheel).

## Optional systems: enemies and fluids

`src/deep/DigScene.js` (registered as scene `dig` while in development; it becomes `deep`) loads
`src/deep/Enemies.js` and `src/deep/Fluids.js` if they exist, and runs fine without them. Both
classes are constructed with one context object:

```js
ctx = { scene3, world, U, fx, bodies, audio, state, ui, player, plan, owner }
// scene3: THREE.Scene of the cave · world: DeepWorld (voxels, raycast, plan) · U: terrain uniforms
// fx: Particles (spawn/dust/chips/sparks/glints/ember/mote/firefly/splash) · bodies: Bodies (voxel debris)
// audio.play(name, opts) · state: game State · ui: game UI (toast, floatText) · player: FPSPlayer
// plan: world.plan (town, stations, areas, dangers [{kind:'water'|'lava'|'nest'|'gas', x,y,z,r,zone}], lights)
// owner: the DigScene (read-only use: owner.time, owner.toScreen(v3))
```

Units are meters; one voxel is 1/16 m (`VOX = 16`; `VK = VOX / 8` scales anything authored for the
old 1/8 m grid), y is up, depth = −y. Use `world.solidAt(x,y,z)` (meters),
`world.voxelAt(vx,vy,vz)` (voxels; unloaded, virtual or pending = stone), `world.raycast(...)` and
`world.setVoxel(vx,vy,vz,m)`. Chunks are 32³ voxels (2 m). A chunk that is rock all through is
**virtual** (`ch.virtual`, `ch.vox === null`) until something digs into it; a chunk still being
generated in a worker is **pending** (`ch.pending`, also `vox === null`). Code that walks
`world.chunks` must skip chunks without `vox`. Meshes that should get the pixel outline enable `LAYER_OUTLINE`;
lighting should come from `makeObjectMaterial(U, {emissive})` (terrain lights, the mole's lamp, fog).

**Enemies** (`new Enemies(ctx)`):
- `update(dt, { player, eye, forward, time, busy, lamp, blocking, blockT })` → array of events:
  `{ damage: n, kind, push: [x,y,z], blocked?, parried? }` (energy lost + knockback; a blocked blow is
  already reduced, a parried one is 0), `{ energy: n }` (the cost of holding / taking blows on the
  guard), `{ say: html, key, tone, cd }` (a toast), `{ loot: { id, q, p } }` (an item for the
  backpack — same path as ore pickups), `{ shake: k }` and `{ hitStop: s }` (optional feel),
  `{ view: [pitch, roll, dy] }` (this frame's head offset while the mole sneezes off a faceful of dust:
  `enemies/veil.js`, which also draws the pixel dust veil over the view; skipped with screen shake off).
  `blockT` = seconds since the guard went up (a perfect block is the first ~0.2 s).
- `hitTest(eye, dir, reach)` → an enemy (or a spider web) the pick would hit before `reach`, or null.
- `damage(enemy, power, dir)`: a pick blow (combos, crits after a parry, poise and stagger,
  knockback, hit-stop) → `{ hitStop, shake, kick, tag, combo }` for the scene to apply.
- `noise(x, y, z, r, kind)`: something loud happened there (digging, a fall): sleepers may wake,
  hunters come and look. `blast()` calls it itself. `threat()` → `{ kind, dist }` of the nearest
  hostile after the mole (or null).
- `debug`: test hooks (`src/deep/enemies/debug.js`: spawn, list, stage, portrait, sheet, block, …).
- Sizes (wave 13): tiny critters → kobolds → the big folk (`enemies/bigfolk.js`: cave elk herds with
  crystal antlers, the burrowing mole-bear) → trolls and tyrants → the kaiju (`enemies/kaiju.js`: the
  ~10 m Crystal Titan and ~12 m Fungal Colossus). Kaiju spawn only in halls they can walk (`hallAt`,
  read from the built rock where loaded, the generator's cave shapes elsewhere), never two at once,
  have no voxel collision (they can't wedge in a tunnel or pin the mole), keep a far (1/6 m) and a near
  (1/12 m, desktop) copy of each part, and scatter everything small near them. `debug.kaiju(kind, o)`
  stages one. Creature models refine to `FINE` = 1/60 m (`REFINE_MAX` 3, phones 2); the near pass
  (`hires.js`) to 1/136 m (phones 1/100 m, one at a time).
- `radarMarkers(pos)` → `[{ kind: 'enemy', x, y, z, label, color }]` for nearby awake enemies.
- `lights(eye)` → `[{ x, y, z, c: [r,g,b], r }]` glowing enemies (≤ 3).
- `dispose()`.

**Raptor taming** (`enemies.tame`, `src/deep/tame/`, made by Enemies; hooks: `tame.update(dt, busy)` before
Enemies' busy return, `tame.target` / `tame.use` first in `catchTest` / `catch`, `tame.dispose()`):
- `stray.js`: a lone, injured young raptor (passive, in `enemies.list`) that turns up in the dino caverns. Fear
  rises when you crowd it, run, swing near it or make noise, falls while you crouch (C) and keep still (it gives
  ground on level footing, never off a ledge); E on it (its body or its head, whichever you can see; nothing
  behind it steals the E) tosses the best liked food from the bag (`food.js` `RAPTOR_FOOD`: meat > fish >
  grubs) on a lob that clears the rock, it comes for it, sniffs, eats. Two meals a visit, then it wanders off and comes back later. Body language only (`body.js`
  moods: tail wag / stiff / tucked, head tilt, sniffs, crouch, chirps, hisses). At 100 trust it bonds: the
  naming moment in the cutscene talk (`naming.js`, the raptor is a Speaker), then it's yours.
- `pal.js`: the companion (not in `enemies.list`: the pick can't hit it). Follows behind and to one side, out of
  the swing cone, along your trail when it can't see you, catches up out of sight; bites creatures that are after
  you (a fraction of a pick blow, counted as your kill; some turn on it for a moment); retreats when hurt and
  recovers (never dies); E on it: stay / come; now and then sniffs out hidden ore and scratches at the rock.
- Save: `state.data.tame = { raptors: [{ id, name, trust, bornAt, bornDay, how, variant, size, bites, finds }],
  active, stray }`. At home they curl up by the lift (`home.js`, one hook in HomeScene). Acts: `{ type: 'tame',
  what: 'meet' | 'calm' | 'offer' | 'feed' | 'paw' | 'hurt' | 'bond' | 'stay' | 'follow' | 'sniff' | 'pet' }`.
- Test hooks: `window.__game.debug.tame` (`debug.js`: stage, crouch, look, offer, visit, name, fight, info).

**Fluids** (`new Fluids(ctx)`, parts in `src/deep/fluids/`):
- `onVoxel(vx, vy, vz, old, m)`: called on every voxel edit (digging next to a lake starts a flow).
- `update(dt, { player, eye, time })`: flow simulation, swimming, splashes, ripples, drips, sound.
- `lights(eye)` → as above (lava glow), `dispose()`.
- It sets `player.wade` (0..1: shallow water slows the legs) and `player.flow` (Vector3 m/s: the
  current, added to the walking target) each frame; FPSPlayer reads both.
- Bodies in water: rocks splash and sink, finds whose item `cat` is light (food, plants, drops…)
  and bodies with `b.float` (or `b.mat` a wooden material) bob on the surface and drift.
- The fluid surface material is `makeWaterMaterial(U, grab)` in `fluids/water.js`; Fluids swaps it
  into `owner.terrain.fluidMat` when it starts (TerrainView still creates the old
  `makeFluidMaterial(U)` first; `fluids.debug.look('old' | 'new')` swaps for comparisons). The
  mesher emits fluid faces into a separate geometry (`meshChunk(...).fluid`).
- Test hooks: `fluids.debug.{ pour(x, y, z, r, m), spring(x, y, z, rate, m), look(k), stats(), sim }`.

**Props** (`new Props(ctx)`, `src/deep/Props.js`): decoration placed in the caves near the player
(glowing mushrooms, shelf fungus, crystal clusters, roots, vines, bones, fossils; nothing man-made).
- `update(dt, { player, eye, time })`, `onVoxel(vx, vy, vz, old, m)` (optional: a prop whose
  support was dug away should fall or go), `lights(eye)` (as above), `dispose()`.

**Vegetation** (`new Vegetation(ctx)`, `src/deep/Vegetation.js` + `veg/`): voxel plants
(`veg/vox.js`, `veg/plants.js`; 1/48–1/64 m, giant ferns 1/32–1/40 m by the size rule) packed as boxes in
one instanced draw (`veg/material.js`): grass, ferns, fungus, flowers, roots, vines, … by zone, biome and
material, swaying in the vertex shader, pushed aside by the mole, lit like the rock. Far chunks use
half-resolution copies; lower quality tiers plant only as far as plants are shown.
- `update(dt, { player, eye, time, busy })` → `[]`, `lights(eye)` → ≤ 2 faint glows, `dispose()`.
- `onVoxel(vx, vy, vz, old, m)`: a plant goes when its ground is dug or its space filled. It chains
  itself into `world.onChange`; calling it from DigScene's handler as well is harmless (it notices).
- `debug.{ info(), kinds(), near(x, y, z, r), atlas(on), rebuild(), bench(n), budget(ms) }`.

Harvesting and catching (all optional, called by DigScene when present):
- `props.target(eye, dir, reach)` → `null | { label, kind: 'use' }`; `props.use(eye, dir, reach)` →
  `null | { loot: { id }, say? }` (E / the use button). Picked spots regrow the next day
  (`state.data.deep.picked`).
- `enemies.catchTest(eye, dir, reach)` → `null | { label, kind: 'use' }`; `enemies.catch(eye, dir,
  reach, tool)`, `enemies.brushAt(eye, dir, reach)` (while brushing), `enemies.xrayAt(eye, dir,
  reach)` (while the x-ray lamp is on) → event arrays like `update()`'s.
- `reach` is already clipped to the rock the crosshair hits.

Fluids internals (`src/deep/fluids/`):
- `sim.js` (`FlowSim`): the flow, a cellular automaton at voxel size with levels in eighths, kept
  in typed arrays per chunk ("slots": levels, running direction, step of the last change, queue
  flags). Levels are shared with the mesher as `world.fluidChunks` (chunk key → Uint8Array, 1..8,
  0 = untouched/full). Rules per step (20 a second): fall (two cells a step through open air), fill
  a part-filled cell below, spill over an edge into lower part-filled water, keep running the way
  a stream was going, level out sideways; at rest, a pool still sloping is levelled as a whole.
  Films ≤ 2/8 soak into porous floors (dirt, sand, gravel, moss…) in seconds and 1/8 films dry off
  stone in half a minute; deeper water stays (puddles). Lava moves every other step and cools to
  rock; water meeting lava makes obsidian and steam. Work is time-budgeted (≈2 ms flow, 2.5 ms
  fluid remesh, each chunk at most every 0.15 s), only within 24 m of the mole.
- Lakes (plan features `kind: 'lake'`) are reservoirs: what flows out is taken from the top layer,
  which sinks smoothly in the shader and is removed a few thousand cells a frame once spent; a lake
  gives at most 512 eighths a step and 48 000 voxels in all, then the rest above the opening drains
  away into the rock (it sinks below the hole), so no wall of water is ever left facing open air.
  Plan time (`fluids/lakes.js`, called at the end of `makePlan`): each lake gets `f.wl` (its water
  level: under any room, trail or burrow carved through its shell) and `f.shell` (clay, limestone
  or ice; obsidian for lava) that the stamp lays where natural caves meet the pocket below the
  waterline, so tunnels end in a wet clay wall and caves meeting the air dome open onto the lake.
  A basin standing mostly in open cavern gets no water and no shell (and no danger marker).
- Air↔fluid changes are written straight into `chunk.vox` and `world.edits` (they never change the
  rock mesh, so they skip `setVoxel` and `onChange`); anything that makes rock goes through
  `setVoxel`. Part-filled levels are saved under `moleforge.fluids.v1` (per world seed) and come
  back on load (`World.saveEdits` still stores films under 4/8 as air).
- `water.js`: the surface shader. `WaterGrab` blits the engine's scene target (colour + depth) the
  moment the first water surface draws (all opaque geometry is in); water then refracts it, tints
  and fogs it by the water depth along the eye ray, reflects the lit cave (short screen-space
  march, off on 'low'/'off' fx), and draws foam, crest lines, flow streaks, glitter and falls.
  `fluidUniforms(U)` adds `fRip`, `fRipK`, `fJig`, `fLake`, `fLakeDrop` (ripples, wobble, draining
  lakes); `waterUniforms(U)` adds `wImp[6]` (foam where falling water lands) and `wLook`.
- `caustics.js`: `WaterMap`, a 128² map (1/8 m texels) of water top/bottom round the mole, its
  shore distance and the flow (`U.wcMap`, `U.wcFlow`, `U.wcO`, `U.wcK`). `patchTerrain(mat)` adds
  `wc_light(vWorld)` to the terrain material at runtime (onBeforeCompile, before its final
  `gl_FragColor = vec4(col, …)`): caustics under water, wavering light on the walls above it, a
  wet band at the waterline. It leaves the material alone if that line or `vWorld` is missing.
- `fx.js`: falls, landing spray and foam, foam on fast flows, steam, drips from wet ceilings (over
  water: a ring; over the damp rock round it: a spatter), bubbles, lava bloops and spits, crumbs.

## Floors (wave 22)

After the lessons the mine is a run of discrete **floors** (Stardew mines with Spelunky room
templates), not one open cave. `src/data/floors.js` holds the numbers and the save, `src/deep/floors/`
the rest:

- `rooms.js`: hand-authored 9 x 9 m room templates per role (entry, lift, hall, ore pocket, monster den,
  secret nook, exit, warden arena), rotated and mirrored. `layout.js` (`makeFloorPlan`) stitches a 3-4 x 3
  grid of them along a Spelunky-style path with ramped corridors, a side nook behind a rubble plug, and
  turns the raster into the density field (`floorDensity`) the normal chunk generator meshes. Ore pockets
  put deposits and vein bands in the pocket's walls; lanterns, glow crystals and the exit's headframe
  light the way.
- `FloorRun.js`: the floor at play. Pots and crates to smash, chests that spring open, the den that wakes
  as you walk in and pays out when cleared, the nook, the way down (a pit under a headframe; walk in or E),
  loot that pops out as the item's own model and flies to you (`Bodies.spawnGeo`), and the pickup feed
  (`src/ui/pickupFeed.js`).
- Five floors per layer, each layer keeps its biome and ore tiers (`floorZone`, `floorDepth`). Floor 1 and
  every fifth floor is a **checkpoint**: its lift opens and the lift panel lists it (`floorStops`,
  `state.data.mine`). The wardens are set-piece floors (clay floor 10, grotto floor 15): the way down sits
  behind a gate that rises once the warden is beaten.
- Floors are ephemeral: digs are not saved (`DeepWorld.ephemeral`), each day re-rolls them (`floorSeed`).
  Old saves migrate (`migrateMine`): the deepest lift or beaten warden opens the matching checkpoints.
- The old open caves still exist for the lessons (`params.wild`, or `?wild=1`).
- `node scripts/floors.mjs [outDir] [lastFloor]` plays floors 1 to 5 and rides the floor-5 lift.

## Lifts, building, granular digging (current)

- `plan.lifts`: `{ id, name, x, y, z, zone, depth }` — `L0` "Mine entrance" under the burrow, three
  `L{zone}{k}` per zone (feature kind `lift`: a cobblestone room, 3 × 3 m, a plank car framed in iron
  in the middle, iron guide posts and rails up the 1.5 m shaft over it, the doorway in the +z wall),
  and the town shaft stops `s0..s5` (kind `stop`: a stone room opening west onto the stone-lined
  `shaft`, a doorway east). All of it is unbreakable (`MAT.unbreakable`: `M.LIFTBRICK LIFTPLANK
  LIFTRAIL LIFTCOB`, ids 76–79; no moss grows on them: `MAT.clean`); stamped last
  (`src/deep/gen/lifts.js`). The lever, the name sign and two torches are models
  (`src/deep/ruins/liftKit.js`, run by Ruins.js). Walking into a lift room calls `discoverLift`; E on
  the lever (or anywhere in the room) opens `openLiftPanel` (src/fps/lifts.js); reading the sign is
  `act look { at: 'signpost' }`. `goto('deep', { from: 'lift', lift: id })` spawns on the car.
- No human works in the caves (wave 4): no trails, timber, lanterns, carts, crates or signposts.
  Burrows are reached by natural `passage` features (`src/deep/gen/passages.js`); `plan.ruins` are
  dungeons (`src/deep/ruins/dungeon.js`, see REMAKE.md › Natural caves & dungeons).
- Build tool (slot 7): Minecraft-like blocks on a 0.5 m grid, ladders, torches, lanterns, doors, chests, a
  workbench; the dig slot picks the right tool (pick / axe / spade / shears) and placed blocks break whole.
  See REMAKE.md › "As built: building and breaking, with tools" (`src/deep/Build.js`, `src/deep/build/`).
- Digging: plates are ~2–3 voxels (`STYLE_OF` scale), each blow adds 30% damage to the neighbouring
  plates, broken plates crumble into quarter-meter lumps plus grit; a short hit-stop on breaks.
- Digging (now): a pick blow bites a ragged round crater of small voxels sized by power against
  hardness, sunk a little into the face; hard rock cracks over a few blows first (`Dig.strike`).
- The terrain shader draws `128 / VOX` texels per voxel face (`TEXN`, 8 at VOX 16) with per-texel
  relief; object materials use `texel: 128` to match. Hidden ore close under the surface glints (`ambient()`).
- Ore clumps: when `src/deep/Clumps.js` exists, freed deposits become clumps (`clumps.spawn`),
  `clumps.capture()` takes over the tools while one is held; see the module header.

## Engine at 1/16 m, caves and biomes

- Streaming: `TerrainView.update` walks chunks nearest first. With `world.pool` (a `ChunkPool` of
  2–3 workers running `src/deep/genWorker.js`, made by DigScene; `?workers=0` turns it off)
  generation (`world.request` → `world.arrive`) and greedy meshing (`fillPad` → worker
  `meshSolidRaw` → `rawToGeometry`) happen off the main thread. Dug chunks (`ch.urgent`) near the
  player remesh on the main thread the same frame. Without workers everything runs in the frame
  budget as before.
- Keeping frames smooth (perf pass): the pool starts first and its first worker hands its plan to
  the game (`pool.plan()`, cloned without the noise fields; `Generator.revivePlan` restores them),
  and `TerrainView.warmAsync` loads the spawn area through the workers. While there are workers
  nothing generates chunks on the main thread in play: rock chunks within pick reach get their real
  voxels from a worker ahead of time (`world.prefetch(ch)` → `ch.pre`, used by `materialize`), and
  `world.matAt` / `solidAt` on a chunk nobody asked for yet requests it and reads stone until it
  comes (like a pending chunk). A dug chunk keeps its greedy slices (`sliceCache`, the last 24 dug
  chunks): `setVoxel` notes the touched slices per axis (`ch.touch` → `ch.dm`), anything else that
  sets `ch.dirty` asks for a full re-mesh, and `meshSolidRaw(pad, cache, dm)` redoes only those
  slices (same output as a full mesh). Prop models (`props/models.js`) are built and meshed in the
  same workers (`{ t: 'model' }` jobs; one-off `custom` models still here). Modules that chain into
  `world.onChange` must do it once (re-wrapping every frame grows the chain by a link per frame).
- Caves (`caveDensity(plan, x, y, z)`, also used by `ChunkGen.isSolid` so virtual chunks are exact):
  winding cave ways (two noises near zero, 1–2 m), tighter crawlways below 4 m (often crouch
  height), big caverns that grow with depth and stand on stone pillars, and rare deep ravines.
  Surfaces get smooth half-meter lumps; lone floating voxels are cleared.
- Biomes in zones 1–3 (`biomeAt(plan, x, y, z)`, `BIOMES`): 1 Mossy Grotto (moss everywhere,
  hanging vines), 2 Sandstone Hollows (`M.SANDSTONE` walls, sand floors that pour), 3 Mushroom
  Hollow (`M.MYCEL` floors, glowcap buttons, giant `M.STEM`/`M.GLOWCAP` mushrooms). Topsoil roots
  hang as thin tendrils. The light and fog lean toward the biome's tint; the first visit says so
  and the HUD shows the biome after the zone name. 4 Dino Caverns (`dinoAt`, 26–135 m down, slow
  noise): every mine has some: where the noise leaves too little, `plan.dinoGrow` grows a patch
  round where it comes closest (`growDino`, at least 3% of the mine; other worlds are unchanged).
- Player: `C` (touch: the crouch toggle) crouches (0.5 m tall, slower, won't walk off ledges); in
  water it dives, and swimming forward under water follows the look.
- Test hooks: `scene.debug.{ biomeAt(x,y,z), density(x,y,z), find(test(biome, depth, x, y, z),
  { r, d0, d1, x, z }) → {x,y,z} | null, teleport(x, y, z, yaw, pitch) }`.

## Cave look: shaders, light and air (wave 3)

- **Terrain shader** (`TerrainMaterial.js`): on top of the palette texels and rock plates: rounded
  plates (each stone has a lit and a shaded side), strata (wobbly horizontal layers, tone + tint per
  layer, a thin line between; strength per material), big tint patches and mineral streaks from a
  32³ tiling 3D noise texture (`U.noise3`, two scales per pixel), convex-edge chamfers (see Mesher),
  damp sheen, moss on upward faces, rime, glowing cracks in volcanic rock, crystal / ice facets with
  an inner parallax layer, light soaking through and texel sparkles, Blinn-Phong glints quantized
  into pixel steps, a warm rim where the lamp grazes. Per-material extras live in palette column 7
  (spec, gloss, translucency, strata) and the alpha of columns 6 (hot) and 5 (moss / damp / rime may
  grow), filled in `surfacePalette()` (no change to `materials.js` needed for new materials: they
  get their style's defaults).
- **Uniforms** (`makeTerrainUniforms()`; all 0 = off, so other scenes look plain until they set
  them): `noise3`, `skyCol` (cool light from above), `bounce` (warm light from below), `haze` (lamp
  flood scattering in the dust), `mist` (x density, y metres below the eye where it thickens, z
  falloff) + `mistCol` (ground mist pooling in pits), `mood` (x moss on tops, y damp, z rime, w hot
  cracks). In the mine `src/deep/Atmosphere.js` sets them per frame from the zone and biome.
- **GLSL chunks** for any lit material of the mine (uniforms `{ ...U }`): `LIGHT` → `lightAt(p, n)`
  (unchanged meaning), `lightFull(p, n, V, wrap, ao, shin, out spec)`, `ambientAt(n)` (cool
  hemisphere + sky + bounce), `lampAtt(d)`, `lampCone(dl)`, `pointAtt(d, r)` (soft-windowed
  inverse-square-ish lights). `AIR` (after `LIGHT`, with `fogCol` / `fogDist` declared) →
  `caveAir(col, p, dist)`: mist, fog (reaching the dark at the edge of the streamed world), the
  darker void overhead and the lamp glow in the dust. **Props, creatures, vegetation, traders:**
  replace `mix(col, fogCol, 1.0 - exp(...))` with `col = caveAir(col, vWorld, dist)` so far objects
  melt into the same dark as the rock.
- **Mesher**: solid `vdata.w` = bit 0 the flipped diagonal, bits 1–4 the voxel's convex edges along
  the shader's face axes (−t1, +t1, −t2, +t2): the neighbour in the face's own layer is open. Part of
  the greedy key (+4.5% quads). `setEdgeFlags(false)` turns it off (test hook).
- **Atmosphere** (`src/deep/Atmosphere.js`, made by `Particles` when given a deep world: `fx.atmos`):
  zone / biome mood tables (`ZONE`, `BIOME`) blended as you walk; the far sky (a screen triangle
  drawn first: `voidCol + airGlow`, so far rock has no silhouette against it); one halo billboard
  per light slot (reads `lPos` / `lCol`, so every light from `DigScene.lights()` glows in the dusty
  air); ambient motes round the eye (dust, sand, glitter, spores, glowing spores, pollen, embers,
  snow, void sparks); light shafts toward the brightest lantern ahead when standing in a tall hall,
  and a little extra bloom where things glow, through the Engine post hook.
- **Particles**: `spawn({ ..., lit, swirl, twinkle })`: `lit` (0..1) takes light from the lamp's
  cone and the lights instead of being self-lit (lit motes stay 1–3 px specks), `swirl` a lazy
  wander, `twinkle` (Hz) flickers. Points of 3 px and more are round pixel discs; big soft puffs
  thin out to the rim in dithered steps.
- **Engine**: `scene.userData.postHook(p, camera, engine)` adjusts a scene's post settings every
  frame (after the scene's own keys). Grades `rootsoil`, `clay`, `grotto` (split-toned: warm
  lamplight, cool shade); `ZONE_GRADES = [null, 'rootsoil', 'clay', 'grotto', 'magma', 'frost', 'core']`.

## Giant caverns, lakes and ore veins (caves & ores pass)

- **Vaults** (`plan.net.vaults`, `src/deep/gen/network.js` `planVaults`; kind `VAULT` = 4): ~10 per
  world (`VAULT_BANDS` in `gen/vaults.js`), 26–40 m across, 14–18 m high: `{ id, x, z, y0 (base
  floor), H, Rx, Rz, rot, zone, lake?, mouths, piles, cols, terr }`. They swallow the chambers inside
  them; passages into them bend at the wall to a walkable height, a high mouth gets a ledge sloping
  down along the wall (`vaultFloor`). Helpers: `vaultAt(net, x, y, z, pad)`, `vaultSpan(v, nz, x, z)`
  (floor / roof), `lakeDist`, `inVaultLake`. `Generator.underLake(plan, x, y, z)` for placement.
- **Vault lakes** are `'lake'` features with `basin: true` (the cavern's basin fills to `wl`; the
  flow sim treats them as reservoirs) plus a `water` / `lava` danger. `plan.falls` (sheets of static
  fluid from roof cracks), `plan.clusters` (glowing hex-prism crystal clusters, `makeCluster`) with a
  `crystal: true` light each; the generator adds stalactite forests, fluted columns and glowworms.
- **Veins** (`plan.veins`, `gen/veins.js`): every zone ore area is now a vein system (`area.vein`,
  `kind` 'seam' along a bedding plane or 'fault' in a steep crack) of vein rock (materials 44–53:
  `VEIN_QUARTZ` … `VEIN_FROST`), its deposits strung along it, pockets where branches split, gem
  veins ending in geodes. Deposits are the same `{ x, y, z, r, q, seed }` bodies as before (Dig.js,
  Ores.js unchanged); ore may sit in vein rock. Glow crystals 54–58, `GLOWWORM` 59.
- **Terrain shader**: ore voxels by look (palette col 6 alpha: 1 metal, 2 gem, 3 coal, 4 salt, 5 amber,
  6 fossil, 7 truffle, 8 glowing); `airLit` uniform (a vault's air faintly lit by its crystals: the
  fog fades into it); glowing surfaces carry a little farther through the fog.
- **Fluids**: `fluids.vfx` (`fluids/voxfx.js`) draws water's and lava's spray as little voxels
  (one instanced draw); `fluids.fx` routes drops, drips, foam, bubbles, mist, steam, crowns and lava
  blobs there. Falls spray and ring their lake; mist drifts over vault lakes. Atmosphere's motes use
  it too, and Atmosphere plays a vault's drips with their echo (it gets `audio` / `fluids` from Fluids).

## Mining feel (wave 14)

- **A blow, by what it lands on** (`DigScene` `FEEL`, keyed by `feelKey(m)`: dirt, clay, sand, wood,
  stone, hard, crystal, ore): camera kick (a spring: `kick` / `kickV`, a touch of overshoot), hit-stop
  on a crack and on a break, shake, a zoom punch on a break (`fovK` / `fovV`, off with screen shake
  off), swing cadence (× the pick's rate: soft ground swings quicker than hard rock) and the paw's
  wind-up (`vm.swing('pick', windup, { weight })`). Rock cracks in three stages (hairline,
  spreading, about to go: `Cracks.js` widens them and gives each a lit lip, grit runs, it groans);
  when it gives, `breakPop()`: a low pop under the crunch, a pixel-stepped flash, a ring of dust
  along the face, the zoom punch, a spray of bits. Extra recorded layers through `scene.sfx(ids, o)`.
- **Chunky debris** (`src/deep/Debris.js`, `scene.bits`): little blocks on the 1/64 m grid with the
  stuff's grain and pixel bevels, per material (dirt clods, clay lumps, sand, stone chips, crystal
  slivers, ore nuggets that glint); they tumble, bounce, skid, roll onto a face, lie a moment and
  sink away; one instanced draw on the outline layer. `bits.burst(x, y, z, n, { kind, out, colors,
  glow, speed, size, spread })`. Slabs stay `Bodies`, dust and sparks `Particles`.
- **Holding dig** chains swings with no dead frame (the time past one swing's end carries into the
  next); the first blow from rest lands a little sooner. `vm.swing` grows a held swing out of the
  last one's recovery (anticipation that hangs a beat at the top, a snap, a follow-through).
- **Target highlight** (terrain uniforms `aim`, `aimP`, `aimR`; `scene.aimAt(hit)`): with the pick out,
  the plate the next blow cracks (its cell id from `plateOf`) or the round bite of soil it takes
  lifts a little in the lamp and its edge is picked out in pixel dots. Rock and ore are not named
  under the crosshair any more.
- **Tunnels**: `scene.smooth(broken)` takes spikes and voxel-thin fins left round a bite. The mole
  (`player.assist`, on in the mine only) ducks into openings too low to stand in, hops ledges up to
  `HOP` (0.7 m) it walks into, slips round corners a voxel or three wide, and is pushed out if rock
  ends up inside it (not while the chunk is still on its way). Falls are swept (never through a
  thin floor) and land on the right voxel; a crouched eye never rides above the body.
- **Reading ore** (no words): ore glints catch the lamp, in bigger cells far off, and carry through
  the fog (shader); open seams in the beam throw twinkles up to ~11 m (`oreSense`); a hidden pocket
  close under the rock gives a faint, panned tinkle and a pale sparkle on the face over it (quicker
  the closer you are). Breaking into one: chimes, a shine runs over the seam from the opening
  (`U.reveal`), glints and slivers burst out, its colour lights the rock round it for a moment.
- Finds still lying about when the mole leaves go home with it (`bankFinds()`); a find is never
  dropped when `Bodies` is over its cap.
- **Mining ore itself** (`DigScene.oreBlow`): a blow on ore still chips its quality, and cracks the
  lump (`depState.brk`, `Ores.hitOre` / `hpOf`: hard ores and big lumps take more blows) in three
  stages; the last blow breaks the whole deposit out (`Ores.breakOut` → `oreBreak`: a big pop, then
  the clump). Quality never goes below 10 and ore never shatters to nothing. Deposits are matched
  by `id` (`depositsNear` returns one record per id; `voxelsOf` compares ids): a deposit across a
  chunk edge used to leave its other half in the wall. Stray ore voxels whose deposit is gone come
  out as a find of their own (`strayOre`). `checkFree` looks round the whole bite.
- **Soil bites** are rounded blocks square to the world (`Dig.bite(..., box)`), so dug tunnels have
  flat floors and walls; the highlight follows (`aimP.w = -1`).
- **Belly crawl** (`player.crawl`, 0.3 m tall, eye 0.2 m; `crawlPh` the stroke): when even a crouch
  won't fit, the mole drops flat and squeezes through, and gets up as soon as there's room. The view
  sits low, heaves and rolls with each stroke; the paws reach and pull (`vm.update({ crawling,
  crawlPh })`, mode `crawl`). `MoleShadow.js` draws the mole's dithered voxel shadow on the floor:
  feet that step, and in a crawl the whole body stretched out, swaying like a rag doll, four paws
  reaching, the tail dragging; it leans into turns. A hop also mantles onto a ledge it nearly
  clears (step-ups count while rising), `HOP` is 0.7 m.
- **View model arms** are never stretched: a steered paw farther from its shoulder than the forearm
  gets an elbow and an upper arm (`placeArm`, two bones).
