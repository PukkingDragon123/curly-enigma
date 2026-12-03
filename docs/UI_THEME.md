# UI theme: Forgeplate (wave 22)

Three boards were mocked up with the same kit (`shots/wave22/ui-a/kit-sheet.png`): **A Forgeplate**, B Strata
(slate, copper, moss) and C Lantern Oak (oak, iron, gold). **A won.** It reads best over the warm voxel world,
because the dark iron sits back and the brass and ember stand out against it.

## The theme (binding)

1. **Materials.** Blackened iron plates are the body. Brass corner caps and iron rivets sit on the frames.
   Keys are bone keycaps with ink letters. Bars are molten brass in a groove cut into the iron.
2. **One accent.** Ember (`--k-h`, `--k-g`) means picked, hot or urgent, and nothing else. Gold (`--k-w`)
   is for money and values. Cream is for text.
3. **Shapes.** Everything is a nine-slice pixel frame: a square plate, a small chip, a socket, a keycap,
   a groove. There are no rounded CSS boxes, gradients, glows, blur or soft shadows. The only shadow is
   one art px of ink.
4. **Grid.** 1 art px = `--ap` (2 screen px at 1080p, half of `--px`). Every size, gap and offset is a whole
   number of `--ap`, and images use `image-rendering: pixelated`.
5. **Sizes.** Item icons are 48 art px in panels and 32 in the hotbar. Glyphs are 32 art px or smaller.
   Frame tiles are up to 48 art px. HUD objects (the map, the hotbar) are 64–96 art px.
6. **Palette.** Only the master palette (`src/ui/palette.js`) through the theme letters in `src/ui/kit/pal.js`.
   Never write a raw hex in kit CSS; use `--k-*`.
7. **Type.** Tiny5 at `--k-fs-s` (16 px) for labels and `--k-fs` (24 px) for readouts. Jersey 15 at
   `--k-fs-h` (54 px) for titles only. Text sits on a crafted object (a chip, a plate, a key), never
   floating in a box.
8. **Motion.** Quick and bouncy, and in whole art px: pop, press (the face sinks 2 px), bump, shake,
   drop, ember sparks. Use the `--k-snap` easing and keep each motion between 0.1 and 0.4 s.
9. **3D.** Items and hero pieces are voxel renders through the shared renderer (`src/ui/iconRender.js`):
   flat Lambert shading, no MSAA or gloss, snapped to the palette, with a hard 1-art-px plum outline,
   rendered at exactly the size they are shown.
10. **Do:** group things into corners with the same margin (`--hm`), and put values on objects (gold on
    the coin counter, depth on the floor chip). **Don't:** put anything over the screen centre except
    the reticle, use smooth hand-painted art, repeat the same information twice, or use a CSS border
    radius or box shadow.

## The kit (`src/ui/kit/`): how agent B uses it

| File | What |
|---|---|
| `pal.js` | Semantic colour letters (`K` ink, `0`–`5` iron dark→light, `t`–`x` brass, `e`–`i` ember, `c` cream, …), `THEMES`, `themeCSS()` → `--k-*` vars |
| `art.js` | Every hand-authored map: frames (PLATE, CHIP, SLOT, BTN, TAB, TIP, BADGE, KEY, TROUGH, TRACK, THUMB, RULE), fills, glyphs (ICON_PACK/BOOK/MENU, COIN, ICON_STAIRS, ICON_QUEST, NORTH, MOUSE, WAYPOINT, SPARK, TICK, ARROW_N/NE), minimap MARKs, RETICLE |
| `pixmap.js` | `pix`, `paint`, `pixURL(name, map)` (cached), `swap(map, {a:'b'})`, `flipX/Y`, `crop`, `hcat`, `htile` |
| `kit.js` | `installKit()` (publishes `--k-f-<frame>` border images on `:root`; Hud.js calls it), `K.*` builders, `art(name)`, `arrow8(k)` |
| `kit.css` | All `.k-*` classes |
| `motion.js` | `pop`, `press`, `bump`, `shake`, `drop`, `out`, `sparks`, `countUp` |
| `vox.js` | Voxel hero pieces: `coinStack(px)`, `whenReady(fn)` |
| `hud.css` | The HUD layout (an example of the kit in use) |
| `sheet.js` + `scripts/kit-sheet.mjs` | The kit sheet / mockup boards: `node scripts/kit-sheet.mjs [out.png]` |

Builders (each returns a DOM node unless noted):
- `K.plate(kids)` is a riveted iron plate (panel body, 8 art px rim). `K.chip(kids)` is a small plate (4 px rim). Add the class `hot` for an ember rim or `brass` for a brass rim.
- `K.btn({ label, icon, key, kind:'hot', onClick })` has idle, hover, press and disabled states built in (`:disabled` or `.off`).
- `K.slot({ img, n, key, hot })` is an iron socket (`--slot` in art px, 40 by default). It wears `K.badge(n)` as the count tag.
- `K.bar({ v, kind:'stam'|'hunger'|'injury'|'ghost'|'low' })` returns `{ el, set(v) }`. `K.tabs(names, onPick)` returns `{ el, pick(i) }`.
- `K.tip(html)`, `K.key('E')`, `K.prompt('E', 'Use')`, `K.scroll(node)`, `K.rule()`, `K.icon('pack')` (a glyph at its own size).
- Every `<kbd>` in the game already wears the bone keycap.
- Items: `iconSized(key, px)` from `src/ui/iconRender.js`, with px = art px × `--ap` × devicePixelRatio. It returns a crisp render at that exact size.
- New art goes in `art.js` as a map (rows of letters, all the same length). Check it renders with the kit sheet.

## The HUD (`src/ui/Hud.js`, `kit/hud.css`)

- Top-left: the money (a voxel coin stack and a brass counter), the food buffs, and the day chip.
- Top-right column: the minimap, the floor/depth chip, and the quest card.
- Bottom-centre: the hotbar (9 sockets on an iron rail), with stamina (the mole's face chip and the groove) above its left end.
- Bottom-right: the book, pack and menu buttons with their keycaps, the pack's count badge and its load bar.
- Bottom-left: the hint keys and the pickup feed.
- Centre: only the reticle and its label. Prompts sit above the hotbar. Toasts are top-centre chips.

The old charms row was removed because BuffStrip already shows the buffs. The deleted files are `hudPaint.js`, `hudPieces.js`, `hudSkin.js`, `hudSkin.css`, `src/ui/hud.css`, `stamina.css` and `pickupFeed.css`.

## Low-res asset audit (art drawn at `--px`, i.e. 4 screen px per art px, or smooth/painted)

| Asset (module) | Where it shows | Status |
|---|---|---|
| hudPaint / hudPieces / hudSkin (smooth painted) | the whole old HUD | **deleted, replaced by the kit** |
| hudSprites/hudMaps HS: reticle, tri, fleur, radar ring/glass, coin, mouse, seal, charm, calendar, wayArrow | crosshair, radar, look card, toasts, pickup feed | **remade (A)**: kit RETICLE, MARK, NORTH, MOUSE, coin stack, TICK, WAYPOINT |
| staminaArt trough/medallion | stamina | **remade (A)**: kit TROUGH + FILL. Only `pk()` is still used, by the eyelid veil |
| questPoster + posterPics (poster, cork, nail, scroll, pips, arrows) | HUD quest tracker | **HUD remade (A)** as a kit card; the poster art is left for the quest book (**B**) |
| deepArt RADAR/DSPR (radar ring, reticles, tri) | DigScene tutorial `say()` icons, Onboard, TouchControls, forge/ui | **B** (Onboard/tutor icons) |
| PixelArt.js flat 24 px icons | skills, buffs and abstract things (items are voxel now) | **B** (buff icons in `.fb-buff` are 16 art px, OK for now) |
| uiSprites SPR (seal, tack, coins, buckle, tap, knob, chain, twine, stamp, sayTail, pouch) | UI.js css vars for panels, prompt-tap (touch), Backpack/Upgrades pouch, ShopUI | **B** |
| ShopUI `HS.coin` price tags | shop | **B**: use `K.icon('coin')` |
| uiArt frames, panelArt, packArt, invArt, invGrid pockets | backpack, chests, trunk, every panel | **B**: K.plate / K.slot / K.badge |
| bookArt, tomeArt, skillArt/skillIcons/skillChrome, craftArt, dialogArt, Convo/choices, letters, lore | book, journal, pause, skill map, dialogue, letters | **B** |
| touchArt (TouchControls) | phone controls | B / later |
| deep/gather/hud.js (gathering minigame gauges, code-drawn) | in-world gathering | **B** (in-world prompt in the old style) |
| npcFace portraits | toasts, journal, quest talk | **B** (dialogue portraits) |
| Onboard mouseSprite / tutor callouts | tutorial | **B** |
