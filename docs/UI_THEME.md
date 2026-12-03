# UI theme: back to the v30 baseline (wave 22 restore)

The player rated v30 (commit `1efe91f`, `shots/wave20/hud/after-mine-1920.png`,
`shots/wave20/icons/backpack_1920x1080.png`) above every rewrite since. The `hudPaint` smooth kit and
the "Forgeplate" grey kit (`src/ui/kit/`) are gone. The HUD and panels use v30's art again, and we
improve it with small, careful changes. **We don't reinvent it, and we don't add new themes.**

## The look (binding)
- **Leather, brass and walnut pixel art**: v30's maps and layout (`src/ui/hudMaps.js` / `hudSprites.js`,
  `packArt.js`, the master palette `src/ui/palette.js`). Bold, readable shapes; plum outlines; no
  gradients, glow or blur.
- **High density (the player: no chunky pixels).** Sizes and layout stay on the `--px` grid, but every
  piece is drawn at 2 fine px per art px (1 fine px = 2 screen px at 1080p): `uiArt.art()` always draws at
  `ART_RES`, and `pxFine.refine` adds the detail: smoothed contours, leather pores, wood grain, brass dents
  and glints, and fine slanted stitches with needle holes. The bag uses `packArt`'s pebbled leather,
  double-stitched edge, rivets and buckles, painted per fine pixel. The live canvases are 2× too: the minimap
  samples the map per fine pixel, and the stamina gauge and the crosshair's hold ring are refined each
  frame. `?hires=0` shows the 1× version for A/B shots.
- **Items** are crisp voxel renders of their 3D models (`src/ui/iconRender.js`, `itemVox.js`) at the
  size they're shown, and they fill their slot (pocket item = slot − 4 `--px`).
- **No paper carrying text.** Text sits on leather, brass or a walnut plaque, or floats as a short
  outlined word (prompts, the held item's name, one callout at a time: `src/gfx/text3d.js`).
- **Nothing covers the middle of the screen**: HUD in the corners and along the bottom edge only.
- Same sizes everywhere: pockets, trunk slots and tool sleeves are all 21 `--px`; hotbar loops 28 `--px`.

## Every UI function: keep or cut
| Function | Where | Verdict | Why |
|---|---|---|---|
| Hotbar (9 loops, keys 1–9) | `Belt.js` | keep | what you hold; the core of play |
| Held item's name over the hotbar | `Belt.js` | keep | brief, tells you what you switched to; hidden while a panel is open; lifted clear of the stamina medallion |
| Stamina gauge with the mole medallion | `Stamina.js` | keep | stamina ends the day; it only shows when it moves |
| Gold pouch and counter | `Hud.js` | keep | money is the goal; the only gold readout now |
| Buff charms | `Hud.js` | keep | shows when food buffs are on and fading |
| New-day calendar drop | `Hud.js` | keep | a short morning beat, then gone |
| Minimap (brass porthole) | `Radar.js` | keep | finding your way on mine floors |
| Depth plaque + plumb | `Hud.js`, `DigScene.hudTick` | keep, shortened | two lines: floor, then "depth · layer"; the biome name is cut |
| Backpack button + pocket count tag | `Hud.js` | keep | opens the pack; the count is the only pocket readout (it now hangs on a walnut plaque, not a paper tag) |
| Pack load gauge (mine) | `Hud.js` | keep | a heavy pack slows you |
| Book button | `Hud.js` | keep | quests, map, skills, index (B); needed on touch |
| Menu/journal button | `Hud.js` | keep | pause menu (Esc); needed on touch |
| Quest tracker | `Tracker.js`, `quests.css` | keep, one line | the step, its count and where it is on one leather strip; the wanted poster, cork, nail, paper scroll and rods are cut |
| Quest waypoint and head marks | `QuestMarks.js` | keep | where to go and who has a quest |
| Crosshair, target name, hold ring | `Crosshair.js` | keep | aiming and hold-to-dig |
| Pickup feed, toasts, prompts ("E Work the forge") | `pickupFeed.js`, `UI.js` | keep | short, needed feedback |
| Key legend | `UI.js` hints | keep | shows when it changes, then rests |
| **Backpack** | `Backpack.js`, `backpack.css` | | |
| Pockets grid, hotbar row, drag/drop/split/shift-click | | keep | it's the inventory |
| Tool rack and gear sleeves | | keep | equip tools and gear |
| "Tools" / "Gear" column titles | | cut | the ghosted sample in each sleeve says it |
| Weight scale | | keep | the one load readout in the pack (e2e checks it) |
| Pocket count "3/48" | | cut | duplicate: the empty pockets and the HUD tag show it |
| Tidy button | | keep | sort and stack |
| Toss hole | | keep (label cut) | drop a stack; the hole says it |
| "Backpack" brass name plate on the flap | | cut | a label nobody needs |
| Front pockets: Index Book | | cut | duplicate of the HUD book button (B) |
| Front pockets: coin pouch | | cut | duplicate of the HUD gold |
| Front pockets: Surface Ticket savings jar | | cut | duplicate of the main quest (book) |
| Front pockets: calendar + "Burlap Sack, 48 pockets" | | cut | duplicate readouts |
| Front pockets: Snacks | | cut | food is in the pockets; eat from its tag |
| Pockets / Trunk tabs | | cut | the trunk sits beside the pack at home when it holds something |
| Trunk (home) | | keep | storage; its "whatever didn't fit…" line is cut |
| Paper item tag | | changed | now a small leather tag: name, quality, value or energy, and the actions (Eat, To belt/pack, Split, Toss); the description and small print (stack size, kg each) are cut |
| Hover tooltip | | keep | name, count, quality, value |
| Sewn row with "unlock: next bag" | | keep | shows the next upgrade |
| **Removed code** | | | |
| `src/ui/kit/` (Forgeplate), `hudPaint`/`hudPieces`/`hudSkin` | | cut | unused after the restore |
| `scripts/kit-sheet.mjs` | | cut | it only drew the kit |

## Checking
`node scripts/hud-shots.mjs <dir> 1920x1080 [home|pack|mine]` takes the home HUD, the backpack and the
mine HUD. The v30 vs. now shots are in `shots/wave22/restore/` (`v30/`, `now/`, `side-*.png`).
