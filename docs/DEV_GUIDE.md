# Moleforge developer guide

Moleforge is a browser game built with **Three.js 0.185 + Vite 7**, plain ES modules (no TypeScript).
All art, models and audio are generated in code. There are no asset files.

Run `npm run dev` for development or `npm run build` for production. Screenshot a scene with:

```bash
node scripts/shot.mjs "scene=forge&fresh=1&gold=5000&give=iron_ingot,copper_ingot" shots/forge.png --wait 3000 --size 1280x720 [--steps steps.json]
```

`steps.json` is an array of `{wait}`, `{key, hold}`, `{press}`, `{click:[x,y], hold}`, `{move:[x,y]}`, `{type}`, `{eval}`, `{shot}` actions (see the header of `scripts/shot.mjs`). Headless Chromium runs WebGL through SwiftShader, so it is slow (around 5–15 fps). Judge the visuals, not the frame rate.

URL params understood by `Game.start()`:
`scene=<name>` jumps straight into a scene. `fresh=1` ignores the saved game. `gold=N` sets gold. `zone=N` unlocks lift zones. `give=id1,id2` adds 5 of each item. Every param is also passed to `scene.enter(params)` as strings.

## Look & feel (match this everywhere)

- **Pixel-art voxel world, high detail.** The canvas renders at roughly 540–720 internal lines (1× on phones and small windows, 2× upscaled on 1080p) with nearest-neighbour filtering (`Engine`). That is enough resolution for fine voxel detail, so build models with lots of small, deliberate detail rather than big flat blocks. A post pass adds 1px dark outlines around any mesh on camera layer 1 (`LAYER_OUTLINE`), plus ordered dithering, a vignette and a light grade.
- **Mix voxel 3D with flat 2D pixel art.** Build models with `VoxelGrid`. Characters use 1/32-unit voxels (twice the old 1/16 detail); props use 1/32 for anything the camera sees up close and 1/16 for big background pieces. Mesh hi-res grids with `voxelMesh(grid, {greedy: true})` (or `meshGridGreedy`) so flat-colored regions collapse into a few quads. Keep per-voxel color noise subtle and structured (bands, grain, patches) so it reads as material, not static. Draw flat pixel sprites with `PixelCanvas` / `drawTemplate` and turn them into textures with `pixelTexture(canvas)` (NearestFilter).
- **Characters** come from `gfx/characters.js` (`makeCharacter`, `randomSpec`, `playerSpec`, `makeChicken`, `makePaw`): cute, blocky chibi folk with expressive faces (`rig.setExpression`, `talk`, `lookAt`; see `docs/REMAKE.md`). A taller grown-up build exists (`{ build: 'tall' }`) but the chibi one is the default.
- **Warm, cozy, dirty underground.** Use reds, browns, moss greens, lantern oranges, glowing blue mushrooms and gold accents. The reference mood is a cozy pixel cabin with wooden beams, vines, a fireplace, dried herbs and a chalkboard.
- **Almost no UI.** The interface is diegetic: the mole's backpack is the inventory, the Index Book is a real book with turning pages, gold is a coin pouch and stamina is a brass-and-leather gauge on the tool belt. Nothing sits on screen permanently: those pieces slide in when they change, when they matter (low stamina) or when the player reaches for them. Prompts are small glyphs next to the thing you can use.
- **UI is DOM** over the canvas. Use the classes in `src/ui/styles.css` (`.panel`, `.btn`, `.btn.alt`, `.li`, `.grid`, `.slot`, `.tabs/.tab`, `.chip`, `.big-title`, `kbd`, `.muted`, `.gold-txt`, `.detail`, `.row`, `.spacer`). Fonts: `var(--font)` (Tiny5) and `var(--font-display)` (Jersey 10). Size things with `calc(var(--px) * N)`, where `--px` is 2–3 CSS px.
- **No tutorials, no forced dialogue.** Players learn by experimenting. Useful feedback is fine: sounds, float texts, a short toast. Record discoveries with `state.learn('<mechanic id>')` or `state.discover(cat, id)`. The index book pops a card automatically.

## Core APIs

### Game (`src/core/Game.js`), available as `this.game` in scenes
- `game.engine`, `game.input`, `game.audio`, `game.state`, `game.ui`
- `game.goto(name, params?, {transition:'iris'|'fade'|'none'|'seamless', dur, color, center:[u,v]})` switches scene. Scene names: `title fall home deep town forge cooking ending showroom` (`mine` is an alias of `deep` for old links). `'seamless'` holds the frame on screen (no black) while the next scene builds and dissolves into it; held keys and the pointer lock carry over (the old passage uses it). A scene whose `enter()` throws or runs past ~45 s is let go for a safe one (`FALLBACK` in `Game.js`: the mine, town, forge and cooking fall back home, home to the title); a lantern shows if a build takes a while (title, journey and home have their own). A `goto` made while a scene is loading is dropped; one made while it fades in waits its turn.
- Loading must never wait forever: `renderer.compileAsync` is capped (7 s, and gives up during a WebGL context loss); every worker (`?worker&inline`, so the single-file build carries them) has a watchdog and a main-thread fallback. On a context loss the game pauses under a lantern (a Reload button after ~9 s); on restore `scene.onContextRestored()` runs (the town builds itself again: its statics drop their CPU copies once uploaded).
- `game.eat(itemId)` eats food (`state.feed`: the food value comes off hunger and back onto stamina; `item.heal` mends injury; buffs, toasts). `game.sleep()` advances the day: mends injury, refills stamina, collects eggs and grows planters.
- `game.showLoading(text)` returns a remover function.

### Scene (`src/core/Scene.js`)
```js
import { Scene } from '../core/Scene.js';
export default class ForgeScene extends Scene {
  async enter(params) { this.hud = 'mini'; this.music = 'forge'; /* build into this.scene, set this.camera */ }
  update(dt) { super.update(dt); /* ... */ }
  // render() defaults to this.game.engine.render(this.scene, this.camera, this.post)
  onResize(w, h) { super.onResize(w, h); }
  exit() { super.exit(); /* own cleanup; super disposes geometries/materials */ }
}
```
- `this.hud`: `'none' | 'town' | 'home' | 'deep' | 'mini'`. Any value except `'none'` shows the gold, energy and book buttons.
- `this.allowMenus`: set it to false to disable the B / I / Esc global panels, for example in a minigame that uses those keys.
- `this.music`: a track name that starts on enter. Tracks: `title town home mine forge cooking beach ascent`.
- `this.post`: overrides for the post pass. Keys: `outline, outlineColor, outlineAlpha, innerThresh` (depth gap for outlines between overlapping outlined objects), `vignette, saturation, contrast, brightness, tint, levels (posterize, 0 = off), dither, grain, fade, fadeColor, flash, flashColor, iris, irisCenter`.
- `this.own(fn)` registers cleanup to run on exit.
- `this.toScreen(vec3)` returns `{x, y, visible}` in page CSS px, for bubbles and float texts.
- The renderer is shared. Don't create a new `WebGLRenderer`. The post pass needs depth, so keep `camera.near` and `camera.far` reasonable (0.1–200).

### Input (`game.input`)
`isDown(...codes)`, `pressed(...codes)` (just pressed this frame), `released(...)`, `axisX()`, `axisY()` (WASD and arrows),
`mouse.{x,y}` (CSS px on canvas), `mouse.{px,py}` (internal pixels), `mouse.{nx,ny}` (NDC), `mouseDown(b)`, `mousePressed(b)`, `mouseReleased(b)`, `mouse.wheel`.
Input is disabled automatically while a UI panel is open.

### Audio (`game.audio`)
- `audio.play(name, opts)` plays a one-shot preset. Presets include: `ui_click ui_open ui_close ui_error ui_buy coins discover page toast levelup step{mat} jump land hit{snd} break{snd} chisel brush debris ore_damage ore_free pristine pickup pickup_gem creak trickle collapse thud explode zap sizzle steam bubble drip bloop freeze ignite glow hurt faint eat gulp squeak chirp click slurp buzz hiss wisp cluck bawk babble{pitch,n} laugh sneeze yawn snore emote{kind} clang{pitch,vol} clunk bellows quench crack sparkle whoosh success fail chop crack_egg stir pour ding perfect good oops plate shake flip door bell gate place remove seagull firework fanfare rumble_hit`.
- `const h = audio.loop(name, {vol})` starts a continuous sound. Control it with `h.set({vol, load, intensity})` and stop it with `h.stop()`. Loops: `drill fire forge_fire rumble xray water lava sizzle boil wind waves elevator grind hum`. Loops still running at a scene switch are stopped automatically.
- Synthesize custom one-shots with `audio.tone({f, f2, type, dur, vol, a, release, filter, ff, q, vib, delay, pan, reverb})` and `audio.noise({color, filter, f, f2, q, dur, vol, a, delay})`.

### State (`game.state`, persistent save)
- Gold: `gold`, `addGold(n, reason)`, `spend(n)` (returns bool), `canAfford(n)`.
- Stamina (the old energy field, same names): `energy`, `maxEnergy` (the bar's full length), `energyCap` (max less `data.hunger` and `data.injury`), `useEnergy(n)`, `restoreEnergy(n)`, `injure(n)`, `mend(n)`, `feed(n, heal)`. Rules (slow refill when resting, hunger growth, hits wound via the `hurt` act, healing) in `core/vitals.js`; the bar and the blackout (`ui.status.blackout(cb)`) in `ui/Stamina.js`. Buffs: `addBuff(id, secs)`, `hasBuff(id)`.
- Items: `addItem(id, {q, p, n})`, `count(id)`, `owns(id)`, `removeItem(id, n, {lowFirst})` (returns the removed lots for quality items, or a count), `lotsOf(id)` (`[{uid,id,q,p}]`), `inventory(filterFn)` (grouped `[{id,n,avgQ?,lots?}]`).
- Weapons: `addWeapon({type, metal, matQ, score, infusion?, gem?, gemQ?})` computes the grade, name and value and records the index entry. Also `removeWeapon(uid)` and `data.weapons`.
- Equipment: `equip(id)`, `equipped(slot)`, `protects('zap'|'heat'|'cold')`, `bagCapacity()`, `lightRadius()`.
- Index: `discover(cat, id)` with cat one of `mineral gem plant critter weapon recipe mechanic`, `learn(mechanicId)` (ids in `data/mechanics.js`), `known(cat, id)`.
- `data.*` fields: `day, recipes{dishId:bestScore}, home{level, wall, floor{"x,y":floorId}, placed[{uid,id,x,y,r}], planters{uid:{id,day,ready}}}, furniture{id:count}` (unplaced), `forgeLevel, zoneMax, chicken{name,eggs,pets,lastPetDay}, flags, stats`.
- Story flags: `flag('fallen')` is set when the opening fall lands in the burrow, `flag('nugget')` with it (Nugget fell too). `state.escaped` (`flag('escaped')`) is false on a new game: the burrow door is caved in until the mole tunnels from a house wall (`goto('deep', {from: 'home', wall, t})`) to the Deep Town gate underground, which sets it and goes to `town` with `{from: 'escape'}`. v1 saves are migrated as already escaped.
- `flag(k, v?)` gets or sets a misc flag. `save()` writes the save (autosave runs every 30 s and on scene switch).
- Events: `state.on('gold'|'energy'|'items'|'discover'|'weapon'|'day'|'buffs'|'load', fn)` returns an unsubscribe function. Pass it to `this.own(...)`.

### UI (`game.ui`)
- `toast(html, {icon, kind:'good'|'warn'|'bad', dur})`, `floatText(text, worldPos, {kind, color, size})` (a floating word as real voxel text in the 3D view, `src/gfx/text3d.js`; the old `floatText(text, sx, sy, color, size)` screen form still works and lifts the point into the view)
- `bubble(key, html, sx, sy, {emote, life, name})`, `moveBubble(key, sx, sy, visible)`, `hideBubble(key)` (floating speech at screen coords)
- Dialogue and short text are boxless floating text (wave 9): `ui/floatType.js` (+ `floatText.css`) splits words into outlined pixel letters that arrive with motion (`typeFloat(host, html, o)` types them in a voice like `talkType.typeText`; `floatIn(host, html)` sweeps them in) and leave as voxel bits (`leave(node)`, `ghost(node)` = a copy scatters where it is, `bits(node)`). Used by the cutscene talk (`ui/Convo.js`), the hint line (`ui/Tutor.js`), toasts, discovery notices, prompts, the crosshair and held-item names, the tutorial's hints/goal/prompts and town speech. Floating text never hides under the 2D interface: `ui/uiSolid.js` (`solidRects()`, `clearOf(rect)`, `keepClear(node)`) slides DOM words and the 3D words of `gfx/text3d.js` into free space clear of open panels and HUD widgets (forge page, thermometer, tracker, touch buttons...); mark anything else solid with `data-solid`.
- `setPrompt(html | null)` shows a bottom-center prompt, e.g. `'<kbd>E</kbd> Talk'`.
- `setHotbar(slots | null, selectedIndex, onPick)` and `setHints(html | null)` (small key hints at bottom-left)
- `openPanel({title, sub, body: HTMLElement, width, onClose, closable})` returns a handle with `.close()`. Also `closePanel()`, `closeAllPanels()`, `isPanelOpen()`, and `confirm(html, yes, no)`, which returns `Promise<boolean>`.
- `openShop(shopId)` with shopId one of `tools grocer furniture blueprints outfitter assay ticket`, `openInventory()`, `openIndex()`, `openMenu()`
- `ui.world` is a DOM layer for anything anchored to world positions. It is cleared on scene change. Also `ui.root`, `ui.overlay`, `ui.hud`, and the corner clusters `ui.tl` / `ui.tr` plus `ui.bubbles`.
- `setBag(n, cap)` (call on every pickup: the backpack bulges, shows `n/cap`, wiggles FULL; `setBag(null)` clears), `setFocusMode(on, {onBack})` (hides the corner HUD and shrinks the belt to the held tool; on touch, Back calls `onBack`), `setRadar(provider, opts)`, `setCrosshair(o)`, `openSurvey()` (first person, see `docs/DEEP.md`), `setTouchControls(on)` (hide the on-screen controls, e.g. in cutscenes), `pressKey(code, ms)` (simulated key tap).
- The HUD lives in `ui/Hud.js` (coin pouch, stamina gauge (`ui/Stamina.js`), charms, calendar, backpack + book, depth plumb-bob), `ui/Belt.js` (tool belt), `ui/Backpack.js`, `ui/IndexBook.js`, `ui/ShopUI.js`, `ui/Journal.js` (pause menu) and `ui/TouchControls.js`. Pixel chrome is generated in `ui/uiArt.js` (9-slice frames and tiles as `--a-*` CSS custom properties) and `ui/uiSprites.js`; styles are split into `hud.css`, `backpack.css`, `book.css`, `shop.css`, `touch.css` next to `styles.css`. Fonts: Tiny5, Jersey 10/15 and Jacquarda Bastarda 9, used only at sizes where they render crisp.
- Tests: `node scripts/e2e.mjs` (desktop playthrough) and `node scripts/e2e-touch.mjs [outDir] [--portrait]` (phone viewport with real touch events: stick, tap-to-dig, face mode, backpack, book).
- Use the `el(tag, attrs, children)` helper from `core/util.js` to build DOM.

### Data (`src/data/*`)
- `items.js`: `ITEMS[id]` with `name, cat, value, price, q, icon, desc, ...`, plus `sellPrice(id, q, pristine)`.
- `weapons.js`: `METALS` (work/burn/quench temperatures, heat, flow), `SMELTING`, `FORGE_MAX_TEMP[forgeLevel]`, `WEAPON_TYPES` (ingots, mult, balance, profile), `GRADES`, `gradeFor(score)`, `INFUSIONS`, `SOCKET_GEMS`, `weaponValue`, `weaponName`, `BLUEPRINTS`, `ROOM_SIZES`.
- `recipes.js`: `DISHES`, `RECIPES` (ingredient multiset → dish + `steps`), `findRecipe(ings)`, `BUFFS`.
- `furniture.js`: `FURNITURE` (kind, size `[w,d]`, light, onWall), `FLOORS`, `WALLS`.
- `shops.js`: `SHOPS` (keeper character spec, stock, lines), `TOWN_CHATTER`.
- `creatures.js`, `mechanics.js`, `zones.js` (`ZONES[1..6]`).

### Graphics helpers
- `gfx/Voxel.js`: `new VoxelGrid(w,h,d)` with `.set .box .rbox .ellipsoid .cylinderY .paint`; `voxelMesh(grid, {pivot:[x,y,z], scale, kind:'toon'|'lambert'|'basic', shade, outline, greedy})`; `meshGrid` / `meshGridGreedy` (geometry only); `voxelMaterial(kind)`; `setOutline(obj, on)`.
- `gfx/characters.js`: `makeCharacter(spec, {kind, scale, lod, build})` returns a rig with `.root .height .update(dt) .play(state) .face(yaw) .talk(sec | true | false) .setExpression(name, {hold, body}) .setMood(name) .lookAt(vec3 | obj | null) .blink() .doEmote('nod'|'shake'|'hop'|'wave') .holdItem(obj,'R'|'L') .handR .handL .lamp`. Rig states: `idle walk run jump fall climb swim swing hammer dig chisel brush drill wave cheer sit sleep laugh sad carry peck hurt sneeze`. For a swing animation, set `rig.swingPhase` (0..1) yourself. Also `randomSpec(seed, overrides)`, `playerSpec()`, `makeChicken({hat:'straw', scale})` (rig with `.play('idle'|'walk'|'run'|'sit') .peck() .flap()`), `makePaw(side, {scale, fur, sleeve})`, `renderPortrait(renderer, spec, size)`, `FUR`, `SPECIES`.
  - Characters are assembled from cached parts in `gfx/char/` (`spec`, `vox`, `mesher`, `head`, `face`, `body`, `limbs`, `hats`, `rig`, `chicken`, `paw`). Identical parts share geometry (LRU, `CACHE_VERTS` in `char/vox.js`), but every character gets its own meshes so `setTint` and `uniqueMaterial` still work.
  - Each character is **one skinned mesh** (`char/skin.js`): every part has its own bone under the usual rig groups (`hip`, `neck`, arms, legs, `tail`, ears, brows, eyes, mouth, `handR`), so posing code is unchanged, and a cheap one-bone skinning shader draws it. Only the whiskers (kept out of the outline pass) and a miner's glowing lamp lens are separate meshes, so a character costs 2–4 draw calls instead of ~30. Face variants switch with `.visible`, which scales the part's bone to zero. `makeCharacter(spec, {lod: 'crowd'})` or `rig.simplify()` folds everything into a single mesh for crowds (blinking, expressions and emotes still work). Also `rig.meshes`, `rig.skeleton`, `rig.dispose()`; the hen is skinned the same way.
  - `rig.s` is still the old 1/16 unit (code uses it for offsets); `rig.vs` is the real voxel size (1/32). `rig.anchors` gives `eyes`, `mouth`, `nose` and `headTop` in neck space plus `headW`, `headH`, `headD`, for props such as sunglasses. `rig.eyeDrop` is true for the new heads.
  - Face-only emotes: `doEmote('happy' | 'sad' | 'surprise' | 'angry')`; the `talk` state moves the mouth. `rig.eyes` and `rig.mouth` are groups, `rig.tail` is always a group (empty for tailless species).
  - Optional spec fields (random by default): `patches` (0–3), `freckles`, `earring`, `tuft`, `fabric` (`plain`/`stripe`/`dots`/`plaid`), `eyeColor`. `buildStats` reports build timing.
  - `?scene=showroom&mode=…` lines characters up for review: `species ages bodies hats outfits eyes faces states hero hen paw kids portraits`, plus camera parameters and `set=key:val` spec overrides (see the top of `ShowroomScene.js`).
- `gfx/PixelArt.js`: `PixelCanvas`, `drawTemplate`, `ramp(color)`, `iconURL(itemId)`, `weaponIconURL(type, metal, infusion)`, `drawWeapon(pc, type, color)`, `pixelTexture(canvas)`. All icons are **32×32** (`ICON = 32`): show them at 32 or 64 CSS px so pixels stay even. Also `drawIconArt(spec, seed, id)` (no UI halo; emissive pixels flagged on `pc.glow`) and `drawIconSmall(spec, seed, 16)` for tiny spots. The drawing toolkit lives in `gfx/px/` (palettes, volume shading, parts). `gfx/critters32.js` has `drawCritter(id, frame)` and `critterIconURL(id)`.
- `gfx/text3d.js`: floating words (damage, CRIT!, +N gold, -N% ore damage, item names, minigame Perfect!/Good/Miss...) as chunky extruded voxel letters from the sign font (`bookends/pixfont.js` `glyphRows`), lit by the scene with an emissive core; they pop out of the spot, arc or rise, tumble a little and shatter into voxel bits. One pooled InstancedMesh (8192 voxels / 40 words cap) per game, ticked from the drawing scene's `onBeforeRender`; a dithered see-through draw shows a word behind scenery. Styles per `kind` (`TEXT3D_KINDS`), guessed from the text and colour when left out. `text3dStats(game)` for perf.
- `core/util.js`: `clamp lerp damp rand randInt pick chance makeRng hashStr makeNoise2D mixHex shade hexCss formatGold formatGoldFull el wait uid`.

## Conventions
- One default-exported Scene class per file in `src/scenes/`. Put helpers in a sub-folder (for example `src/forge/`).
- Keep each file under about 1500 lines. Split it if it grows larger.
- Never touch files you don't own. If a shared file needs a change, describe it in your final report instead.
- Don't run `git` commands. The lead developer commits.
- Use the shared renderer and the post pass. Keep the frame cheap: avoid hundreds of lights, and prefer emissive materials or baked vertex colors.

## Everything is first person (`docs/FPS.md`)

The burrow, Deep Town, the forge and the mine are walked in first person with `src/fps/FPSKit.js`
(`FPSRig` + `BoxWorld`) or the mine's own controller; the paws are `src/fps/ViewModel.js`; the lift
network is `src/fps/lifts.js`. Scenes are in meters at mole scale (0.86 m tall, eyes at 0.72 m).

- **Home** (`HomeScene.js`, `src/home/*`): Old Star's one small cave (`plan.js`, `caveShell.js`,
  `house.js`, `spots.js`) and the alcoves you dig out round it (`nooks.js`), on a tile grid (0.5 m per
  tile) where the iso furniture models (`src/iso/furniture32.js` etc.) go, inside a group scaled to
  meters; lift, build mode (`src/home/build.js`), the wake-up. Placement rules in `src/home/nooks.js`
  (`canPlaceNooks`); footprints and kinds still in `src/iso/homeLayout.js`.
- **Deep Town** (`TownScene.js`, `src/town/*`): cave, statics, shops, lift, folk, life, arrival, fx;
  layout in `src/iso/townLayout.js`, floors in `townFloor.js`, shop fronts `shopFront.js`, booth
  `booth.js`. Townsfolk switch to crowd LOD when far; shopkeepers always render in full. Every
  shop is in town: the wall shops, plus the burrow folk's stalls on the square (`TOWN.stalls`,
  models in `src/town/shopStalls.js`: a 1/32 frame dressed at 1/64), whose keepers open the burrow
  panel (`src/deep/traders/shop.js`). There are no shops, stalls or outposts down the mine (wave 18:
  `Traders.js` is gone and `plan.burrows` stays empty); quest steps about the burrow folk point at
  their stalls (`core/questWhere.js`).
- **The old passage** (`src/home/passage.js`): once `state.escaped`, Old Star's front door stands open
  and a timbered tunnel doglegs up to your round green door in the town's north cliff (it stands
  open too). Both scenes build the same tunnel from this module (the burrow's frame; the town sees
  it turned half round, `TOWN_XF`). You just walk it: halfway along the cross leg (`SWAP`, where
  neither end can be seen) the other scene takes over with a `'seamless'` switch, the mole keeping
  its place, heading and stride; near the line the town's look eases into the burrow's
  (`PASSAGE_LOOK`) so the two frames match. Test hooks: home `debug.walkToTown()`, town
  `debug.walkHome()`, both `debug.pose()`.
- **Forge** (`ForgeScene.js`, `src/forge/*`): a walkable smithy; the smelting/forging simulations are
  unchanged, the paws work through `vm.drive`.
- Shared iso tools still in use: `kit.js` (modelling kit), `mesher.js` (`fastMesh`), `bake.js`,
  `atlas.js` / `surface.js`, `LightPool.js`, `glow.js`, `pixel.js`, `Actor.js` / `TileMap.js`.

## Title, forge, cooking and ending

- **Flow:** New Game resets the save and plays the opening fall (`goto('fall')`: meadow, sinkhole, shaft, the crash through the burrow roof), which ends at `home` with `{from: 'fall'}`. Continue does the same until `flag('fallen')` is set, then resumes the last scene or home (a save left underground resumes at home).
- **Dioramas** (`src/bookends/`): `vox.js` has `meshVoxGreedy` and `meshRelief(o)`, a heightfield mesher for big terrain (columns of voxels along any axis: beach sand, shaft and cave walls) with greedy caps, merged wall runs, row chunking and baked AO. `batch.js` `batchStatic(root)` merges static props per material/outline layer/render order, because every outlined mesh is drawn twice. `logo.js` draws the pixel MOLEFORGE letters for the title and credits.
- **Ending:** the shaft walls (~600k triangles) build in small time slices (about 2 ms per frame) while the farewell plays, and a zone is only built in one go if the ride reaches it first. The farewell crowd is built with `{lod: 'crowd'}` (one mesh per townsfolk). Sunglasses are sized from `rig.anchors.headW`.
- **Forge and cooking** keep their game logic; icons show at `var(--icon)` / `var(--icon-s)` (64/32 px, 32/32 on small screens).

## The underground (`src/deep/`, scene `deep`)

First person in a seeded 3D voxel world. `docs/DEEP.md` is the contract (coordinates, save data,
the view model, HUD, and the optional enemies/fluids/props modules).

- `materials.js`: voxel materials (`M`, `MAT[]`, 1/16 m voxels: `VOX = 16`, `VK = VOX / 8`), ore materials at `ORE_BASE + ORES index` (ore data in `data/ores.js`), palette texture for the shader, styles (rock plates, soil, crystal, wood, brick, moss, ore, grain).
- `Generator.js`: `makePlan(seed)` (the burrow box, Deep Town and its gate, the lift shaft and stations, a guide path with plugs, ore areas with deposits, danger zones, lights) and `ChunkGen` (32³ chunks from coarse noise: cave ways, crawlways, pillared caverns, ravines (`caveDensity`), zone strata, biomes (`biomeAt`), features, decoration; `isSolid` spots rock-only chunks). `mouthBox/addMouth` cut the tunnel mouths behind the house walls (with a planked door).
- `World.js` (`DeepWorld`): lazy chunks (virtual while solid rock, pending while a worker builds them: `request/arrive`), `voxelAt/matAt/solidAt/setVoxel/raycast`, deposits, `onChange`, edits saved run-length encoded under `moleforge.world.v1`. `Mesher.js`: greedy meshing with per-vertex AO (solid + fluid). `Terrain.js`: builds meshes within a frame budget (in workers via `ChunkPool.js` + `genWorker.js` when available), culls by distance. `TerrainMaterial.js`: the pixel-art terrain shader (`128 / VOX` texels per voxel face, Voronoi rock plates with one-texel cracks), the shared lighting (`lightAt`: helmet lamp + 8 point lights + fog), fluid and object materials.
- `Player.js` (`FPSPlayer`): AABB vs voxels, step-up, climbing (hold jump against a wall), crouching, swimming and diving (wading slows, currents carry: `wade`/`flow` set by Fluids), fall damage. `Dig.js`: pick blows bite round craters of small voxels (hard rock cracks first); chisel, drill. `Ores.js`: exposure, quality chips, pop-out (pristine when chiselled or brushed free). `Bodies.js`: tumbling voxel debris and pickups. `Particles.js`: pixel-square particles.
- `DigScene.js` (re-exported by `scenes/DeepScene.js`): tools, targeting and crosshair, x-ray ghosts, progress (doors home, the town gate, lift stations, zones), radar provider, faint. Optional modules: `Enemies.js` (+ `enemies/`), `Fluids.js` (+ `fluids/`: the flow `sim.js`, the water shader `water.js`, caustics `caustics.js`, effects `fx.js`, lake shells `lakes.js`), `Props.js` (+ `props/`: models in `models.js` at size-based resolution via `src/gfx/voxRes.js`, cloth flags in `flags.js`, the 1/32 m lanterns, gear and forage plants in `hires.js` / `hiresPlants.js`), `Vegetation.js` (+ `veg/`: voxel plants in `vox.js` / `plants.js`, one instanced draw with wind sway in `material.js`).
- Testing headless: frames are slow in SwiftShader, so drive the simulation in an eval (`for (let k = 0; k < 30; k++) __game.scene.update(1 / 30)`), teleport with `player.pos.set(...)` + `terrain.warm(x, y, z, 2)`. See the deep steps in `scripts/e2e.mjs`.

## Art rules (from the player, binding)
- Never use lazy simple shapes for assets: no spheres, circles, cylinders, cones, discs, plain quads or round sprite blobs. Every 3D asset is real voxel art.
- Voxel resolution is size-based: small things (cups, mushrooms, tools) get finer voxels than furniture, and furniture finer than walls or rock.
- 2D pixel art (icons, UI art) uses organic, irregular, hand-built silhouettes: no ctx.arc/ellipse stamps, no one shape recoloured for a whole family. Tinted 1px outline, flat light/mid/dark planes lit from the top left, rim light, glints, texture.
- Particles, sparks, motes and debris are tiny voxels, not round dots.
- NEVER strip, flatten or "simplify" the existing UI. The hand-made pixel-art/paper UI (parchment tags, seals, tacks, wood and brass plates, the level-up plaque, discovery cards, stamp buttons) is the baseline the player loves. Changes only ever add detail, variety and interactivity; never replace art with plain boxes, pills, sans fonts or bare subtitles.
- Wave 9 (player request): dialogue and short text (lines, choices, hints, toasts, target labels, prompts) are boxless floating text in the world with rich appear/leave transitions. Panels (book, backpack, forge, skills, shop, board, HUD) get remade as richer, medieval, book-like pixel art. A remake must always end up more detailed than what it replaces; never plainer.
- NEVER use angled/rotated red rubber-stamp effects (tilted red stamp buttons, "SMELT"/"FORGE ANOTHER" stamps, approval stamps). The player finds them ugly. Buttons are crafted objects (wood, brass, iron, wax seal, ribbon) sitting straight.
- Game feel: quick and bouncy. Snappy responses, short transitions, squash-and-stretch and overshoot on UI and interactions; nothing sluggish.
- Platform: PC only (Steam-quality; mouse, keyboard, gamepad). No mobile targets or phone quality caps; touch controls stay in the code but are off by default.
- Writing must read like a person wrote it: plain concrete words, contractions, short lines, character voices (Old Star is gruff, dry, kind and says little), humour from character, subtext over exposition, fewer words. Banned: "whispers", "testament", "tapestry", "ancient secrets", "little did", "embark", "journey awaits", "delve", "realm", "unleash", "bustling", "nestled", "beckons"; "not just X but Y"; rule-of-three lists; em-dash chains; exclamation spam; "Ah," openers; generic fantasy filler.
- Monsters never get simple faces or primitive shapes: sculpted sockets, eyeballs, lids, teeth, nostrils; jointed, tapered limbs; no stick legs or ball bodies.
- The mole's hands always wear the leather work gloves (src/gfx/char/glove.js); never a bare paw.
- Book/panel manuscript kit: `src/ui/tomeArt.js` art, `src/ui/tomeFx.js` (dropCap, inkIn, margins, curlTurn, bindCover, ribbonTabs, TSFX). Touch-button action art: `src/ui/touchArt.js`. Forge heat/fire: `src/forge/hotMetal.js`, `src/forge/hearthFire.js`.
- Everything on screen is detailed, high-resolution pixel art with pixel fonts. Paper is welcome, with material variety by context (parchment, leather, wood, brass, slate, cloth).
- Prefer physical, in-world UI where it fits; the 2D UI that remains is interactive and tactile (presses, slides, flutters, glints).

## House style: "Lamplight Woodcut" (binding, from the player: "not AI slop, our own stylized art style")
Everything (2D pixel art, voxel models, UI, FX) follows one recognizable style:
- **Palette:** warm earth tones lit by lamps and forge. Shadows fall to deep plum/indigo (never pure black); highlights go to warm cream (never pure white). One accent colour per scene or panel. Saturation is restrained; glow is rare and earned (fire, ore, magic), not on everything.
- **2D:** a woodcut/linocut look. Selective 1px dark-plum outlines, broken on the lit side. Shading uses hatching and 3–4 flat tones, not airbrushed gradients, glossy bevels or soft blur. Paper, wood, leather and iron read through texture marks.
- **Shapes:** chunky, hand-carved and a little lopsided. Exaggerated proportions; nothing perfectly symmetric or perfectly round. Silhouettes first.
- **Voxel 3D:** a carved-toy feel. Chunky readable forms, 3–5 step ramps per material, baked AO, warm key light and cool plum fill. Detail is concentrated where the eye goes (faces, hands, edges, focal props); quiet areas stay quiet. No speckle-noise dithering.
- **ONE CONSISTENT 2D STYLE: medium-res, Stardew-like, but our own.** The player says the art is "very very inconsistent". Every 2D asset must look as if one artist drew it:
  - **Resolution grid (SUPERSEDED by "Direction v2" below):** item icons 24×24, small HUD glyphs 16×16, HUD objects and portraits 32–48, panel frame tiles 16×16 nine-slice. Everything is integer-scaled by the one shared CSS `--px` (3px at 720p, 4px at 1080p; do not change it). No mixed pixel sizes on screen.
  - **Shared palette:** one master palette in `src/ui/palette.js` (about 48 colours, warm and hand-picked, plum darks, cream lights). Every 2D asset uses it, and the item-icon renders get palette-snapped to it.
  - **Shared line rules:** 1px dark-plum outline, lighter outline on lit edges, top-left light, 3–4 tone ramps, hand-placed highlight pixels.
  - **No lazy assets and no simple shapes, ever:** no plain rectangles, circles or flat-filled boxes as art; every frame, button, bar and icon has a designed silhouette, texture marks and character.
  - **Item icons are rendered from the item's real 3D model,** but made to look 2D: a low-res ortho render at the 24 px grid, palette-snapped, with the outline added, so they match the hand-drawn set. They're interactive: a wobble or tilt on hover, a bounce on pickup, and a squash in the slot.
- **HAND-DRAWN FIRST (the player: "make it feel hand-drawn, not AI at all").** The AI look comes from procedural noise, gradients, glow and detail spread evenly everywhere. Hand-made pixel art is the opposite:
  - **Author key 2D art by hand as pixel maps** (string grids plus a small named palette, like `src/bookends/logo.js` GLYPHS). This covers icons, HUD objects, portraits, frames, posters and map vignettes. Code may only tile, recolour or animate them. No per-pixel random noise, no procedural "texture" fills, no smooth gradients.
  - **(SUPERSEDED by "Direction v2": now twice the pixel density)** **Small canvases, big pixels.** Icons are 16–24 px, HUD objects 24–48 px, scaled by integer only. Less resolution, more intent.
  - **Limited palette.** 4–6 colours per sprite and about 32 for the whole game. Every pixel is chosen; anti-aliasing is placed by hand only on curves.
  - **Clean clusters and deliberate lines.** Even 1px outlines with no jaggies or doubles; shapes made of clear pixel clusters, not speckle.
  - **Imperfect on purpose.** Slight wobble in lines, uneven hand-cut edges and asymmetry, like ink on paper.
  - **Restraint.** Fewer details, placed where they matter. Empty space is fine. If in doubt, remove it.
  - **Voxels too.** Flat colour per material area (2–3 tones), clean planes, and shapes modelled on purpose; no noise jitter on every voxel.
- **Avoid (AI tells):** bloom halos and glow on everything, rainbow saturation, generic gold-filigree UI-kit frames, random sparkles, perfectly symmetric icon compositions, uniform noise detail, plastic gloss, stock fantasy motifs.

## Direction v2 (Dec 2026, from the player, binding; overrides anything above that conflicts)
The player rated the game 3/10 and the UI 2/10: "low resolution", "empty", "a big mess", "level design so bad", "picking up stuff and cooking is bad". The target is a polished, playable game: **Minecraft (craft and place) + a dungeon-crawler mine loop + Stardew (town, NPCs, house, gentle progression)**. Not overcomplicated.
- **Resolution: high-res, hand-crafted pixel art.** Same on-screen sizes as before, but twice the pixel density: one art pixel = half of `--px` (2 screen px at 1080p). Grid: item icons 48×48, glyphs 32×32, HUD objects and portraits 64–96, frame tiles 32×32 nine-slice. Same rules otherwise: hand-authored, the shared palette (it may grow), plum outlines, woodcut hatching, no gradients or noise. Leather, wood and paper surfaces must be richly textured by hand: stitching, grain, wear, scuffs, rivets. Never empty, flat or bare.
- **The 3D game must look high-res too.** No blurry or low internal render resolution. Voxel surfaces get detailed, hand-made 2D pixel textures (stone strata, wood grain, ore veins, plank seams, mortar), not flat colour per voxel.
- **Held items are full 3D models** in first person (every item, not 2D sprites on a card).
- **Items everywhere are high-res and detailed 3D** (player: "items so ugly, low resolution, I want high, maybe 3D detailed"). Slot, hotbar, shop and tooltip items are crisp high-res renders of detailed 3D models: fine voxel density, real materials, and a slow turn on hover, at full screen resolution. They must still read as voxel or pixel art: crisp nearest-neighbour, flat-shaded voxel faces, the plum outline, no smooth reflections or gloss. The item models themselves get more detail where they're coarse.
- **No build mode / Builder's Hammer.** Instead:
  - **Minecraft-style craft and place.** Craft at a workbench (and simple recipes in the backpack). Placeable items (torches, chests, furniture, ladders, blocks, workstations) are put down straight from the hotbar with right-click, with a ghost preview, and picked back up.
  - **Stardew-style house upgrades.** A construction crew in town takes orders from a top-down blueprint UI (a hand-drawn plan of the house): expand, add rooms, clean up, renovate. Orders cost gold and materials and take a day or so.
- **House: much smaller and cosier**, remade with much more detail, and a remade entrance. Its **front door opens straight onto the town**: walk out to buy and sell. No long walks.
- **Mine: dungeon-crawler floors.** Hand-designed-feeling layouts (rooms, corridors, landmarks, secrets), enemies, loot, a clear way down, and checkpoints. Good level design: readable, varied, a reason to explore.
- **Progression: cool, simple, legible.** Each NPC and town building has a clear purpose. The skill tree shows up later, once you've earned it, not at the start.
- **Mine map** (the lift's cave map): full 3D, seen from the side, as a detailed diorama with chibi versions of the mole, NPCs and creatures.
- **Picking things up and cooking must feel great:** satisfying, quick and readable.
- **UI: remade from zero with a smarter new theme and more 3D (voxel) objects** (player, Dec 2026). Pixel or voxel only.
- **UI is a full 3D interactive scene** (player, Dec 2026). Big panels are no longer flat 2D overlays. They become 3D, touchable scenes rendered high-res: the backpack is an open 3D leather pack or bench with the items as real 3D models you pick up, drag and drop; the forge and cooking are done on the 3D stations themselves; shops are 3D counters; the book is a 3D book whose pages turn. Flat 2D is kept only for the small always-on HUD, and that's at high res (see above). Items are high-res everywhere.
- **PIXEL ART OR VOXEL ONLY (player, Dec 2026: "the game is pixel art, the UI is pixel art").** Every 2D thing is pixel art and every 3D thing is voxel. No smooth hand-painted or vector look, no soft shading, no smooth reflections or gloss, no anti-aliased gradients, no blurry filtering. Use high-density, detailed pixel art (one art pixel = 2 screen px at 1080p, crisp, nearest-neighbour) and finely detailed voxels. Every UI piece is detailed and crafted, never plain or a placeholder.
- **No lazy UI, ever.** No value shown as bare floating text: money, counts, depth and timers each sit on or in a crafted, detailed object (for example, the money is a real coin purse or a stack of coins with an engraved brass counter). Floating text is only for spoken lines and brief world callouts.
- **House: an old dirt burrow** (player, Dec 2026: "old burrow dirt house, realistic and textured"). It's dug into the earth: packed-dirt walls with roots, stones and strata; a rough timber frame; a packed-earth floor with worn rugs; earthen alcoves and shelves cut into the walls; and lived-in clutter. It's realistic and richly textured with detailed pixel textures on the voxels, and small and cosy. Never plaster, plank boxes or a clean cottage.
- **REAL-LIFE DETAIL (player, Dec 2026: "make it feel like real life and a detailed piece of art").** Still pixel art and voxels, but aim for realism inside that style: real material references (packed earth, roots, wet stone, oak grain, wrought iron, brass, leather, linen) in dense, detailed pixel textures; realistic lighting (warm lamp falloff, contact shadows, ambient occlusion, bounce light); and real-world proportions and wear. Every surface tells you what it's made of. Judge each shot against a photo of the real material.
- **Everything must feel handmade** (player: "no AI slop, make the entire game feel handmade"): deliberate, varied and specific, never uniform or generated-looking.

## Debug switches (URL query)
- `?voxrule=0`: turn off the size-based voxel resolution rule (src/gfx/voxRes.js) for A/B shots.
- `?hires=0`: draw the interface art at 1× instead of 2× (uiArt.js `ART_RES`; finer detail lives in `r > 1` branches, src/ui/px.js and src/ui/pxFine.js) for A/B shots.
- `?cloth=0`: turn off all cloth simulation (src/gfx/cloth.js).
- `?res12=0`: turn off the fine-voxel pass for near creatures, plants, crystals and ore skins (src/deep/enemies/hires.js, src/deep/veg/fine.js, src/deep/props/crystalHi.js, oreBits.js) for A/B shots.
- `?wildlife=0`: no birds in the forest.
- `?q=<tier>`: pin a render quality tier (ultra/high/balanced/medium/low/lower/potato); `?hdr=0` turns HDR off.
