// (wave 22) Old saves into the new house: build mode and the dug alcoves are gone (roomSlots.js).
import { ITEMS } from '../data/items.js';
import { FURNITURE } from '../data/furniture.js';
import { stashPut } from '../core/inventory.js';
import { homeRooms } from './roomSlots.js';

// ---------------------------------------------------------------- old saves
/** What digging each old alcove cost (wave 8 nooks): refunded when the alcoves went. */
const NOOK_REFUND = { nook_store: { gold: 400 }, nook_work: { gold: 1500, items: { copper_ingot: 2 } }, nook_pantry: { gold: 3500, items: { iron_ingot: 2 } } };

/**
 * (wave 22) Build mode and the dug alcoves are gone. An old save's furniture comes out of the house
 * into your trunk (a piece the hammer put up gives back what it was made of); the alcoves it paid
 * for are refunded; the Builder's Hammer goes. Once per save (flag 'home22'). Returns what it did.
 */
export function migrateHome22(state) {
  const d = state.data;
  if (d.flags?.home22) return null;
  d.flags = { ...(d.flags || {}), home22: true };
  const log = { stashed: {}, gold: 0 };
  const give = (id, n = 1) => {
    if (!ITEMS[id] || n <= 0) return;
    stashPut(state, id, n);
    log.stashed[id] = (log.stashed[id] || 0) + n;
  };
  const refundPiece = (id, n = 1) => {
    const f = FURNITURE[id];
    if (f?.piece && f.made) { for (const [k, v] of Object.entries(f.made)) give(k, v * n); return; }
    if (f && !['forge', 'stove'].includes(f.kind) && id !== 'bed_straw') give(id, n); // (every save began with the straw bed: the box bed is yours now)
  };
  const home = (d.home ||= {});
  for (const p of home.placed || []) refundPiece(p.id);
  home.placed = [];
  home.floor = {};
  for (const [id, n] of Object.entries(d.furniture || {})) refundPiece(id, n | 0);
  d.furniture = {};
  for (const [id, r] of Object.entries(NOOK_REFUND)) {
    if (!(d.upgrades?.[id] >= 1)) continue;
    if (r.gold) { d.gold = (d.gold || 0) + r.gold; log.gold += r.gold; }
    for (const [k, v] of Object.entries(r.items || {})) give(k, v);
  }
  for (const id of ['nook_bed', 'nook_store', 'nook_work', 'nook_pantry']) if (d.upgrades) delete d.upgrades[id];
  // the hammer (a tool: owned, never in a slot; the belt's block slot stays for the mine's blocks)
  if (d.owned) delete d.owned.builder_hammer;
  if (d.flags) { delete d.flags.hammerKit; delete d.flags.hammerHint; }
  homeRooms(state);
  state.dirty = true;
  return log;
}
