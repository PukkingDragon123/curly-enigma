// Your sleeping alcove off Old Star's hollow. The cave starts small: his hollow, your bedroll on its
// floor. When the lessons are over he digs out the soft rock behind your bedroll for you (your
// bedroll, the flat stone and your trunk move in there). It's a natural chamber on the save's tile
// grid (units.js GRID; 0.5 m tiles) whose rock walls vault over, joined to the hollow by a short neck.
// (Before wave 22 more alcoves could be dug out and furnished with the Builder's Hammer: build mode
// and the digging are gone, and what old saves paid for them came back: homeMigrate.js.)
//
// The open set lives in the upgrade levels (state.data.upgrades.nook_bed = 1).
import { T } from './units.js';

/**
 * The alcove. rect: [x0, z0, x1, z1] in tiles (x1, z1 exclusive). neck: [x0, z0, x1, z1] in m (the
 * passage dug through to it). dig: where the soft rock was (m) on the hollow's wall, with the way
 * into the rock (nx, nz). open: { wall: [slots] } of its walls the neck comes through.
 */
export const NOOKS = [
  {
    id: 'nook_bed', name: 'your sleeping alcove', title: 'Sleeping Alcove', parent: null,
    rect: [6, 1, 12, 6], neck: [4.05, -1.05, 4.95, 0.62], dig: { x: 4.5, z: -0.6, nx: 0, nz: 1 },
    open: { n: [8, 9] }, parentOpen: null, icon: 'bed_straw', cost: 50,
    desc: 'The soft rock behind your bedroll. A corner of your own: your bedroll and trunk move in.',
  },
];
export const NOOK = Object.fromEntries(NOOKS.map((n) => [n.id, n]));

/** The tiles of your sleeping alcove your own things stand on (bedroll, trunk, the ledge): kept out of the furniture. */
export const BED_TILES = [[11, 2], [11, 3], [11, 4], [11, 5], [10, 5]];

// ---------------------------------------------------------------- the open set
/** The alcoves dug out in this save: a Set of ids. */
export function openNooks(state) {
  const up = state?.data?.upgrades || {};
  return new Set(NOOKS.filter((n) => (up[n.id] || 0) >= 1).map((n) => n.id));
}

/** A short key for an open set (build caches). */
export function nookKey(set) { return NOOKS.filter((n) => set.has(n.id)).map((n) => n.id.slice(5, 7)).join('') || '-'; }
/** The set back from its key. */
export function nooksFromKey(key) { return new Set(NOOKS.filter((n) => String(key || '').includes(n.id.slice(5, 7))).map((n) => n.id)); }

/** (No digging any more: no chalk-marked soft rock.) */
export function diggable() { return false; }

/** Open the alcove in the save (Old Star digs it at the lessons' end). */
export function grantNook(state, id) {
  const d = state.data;
  d.upgrades ||= {};
  if ((d.upgrades[id] || 0) >= 1) return false;
  d.upgrades[id] = 1;
  state.dirty = true;
  return true;
}

// ---------------------------------------------------------------- the tiles
const R = (n) => ({ x0: n.rect[0], z0: n.rect[1], x1: n.rect[2], z1: n.rect[3] });

/** The open alcove whose floor holds tile (x, y), or null. */
export function nookAtTile(x, y, set) {
  for (const n of NOOKS) {
    if (!set.has(n.id)) continue;
    const r = R(n);
    if (x >= r.x0 && x < r.x1 && y >= r.z0 && y < r.z1) return n;
  }
  return null;
}

/** The open alcove (or its neck) at (x, z) meters, or null. */
export function nookAt(x, z, set, neck = true) {
  const n = nookAtTile(Math.floor(x / T), Math.floor(z / T), set);
  if (n) return n;
  if (neck) for (const q of NOOKS) if (set.has(q.id) && x >= q.neck[0] && x <= q.neck[2] && z >= q.neck[1] && z <= q.neck[3]) return q;
  return null;
}
