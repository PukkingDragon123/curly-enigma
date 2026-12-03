// The mine's floors (wave 22, docs/DEEP.md › Floors). The mine is a stack of short, hand-laid
// floors now, Stardew-style: each one a few rooms stitched together, a den, a nook, ore pockets and
// a way down. Five floors to a layer; the last floor of each layer is a checkpoint the lift stops at
// (floor 1 is the mine entrance). The wardens hold floors 10 and 15, the foot of the Clayworks
// (~53 m) and of the Grotto (~88 m). Pure data and save helpers; no three.js.
import { ZONES } from './zones.js';

export const PER_LAYER = 5;
export const FLOOR_MAX = 30; // six layers
const ZD = [0, 25, 55, 90, 130, 170, 210]; // (Generator ZONE_DEPTHS)

/** The layer (zone 1–6) a floor is in. */
export const floorZone = (n) => Math.min(6, Math.max(1, Math.ceil(n / PER_LAYER)));
/** Depth in metres of a floor's ground. */
export function floorDepth(n) {
  const z = floorZone(n), i = n - (z - 1) * PER_LAYER;
  return Math.round((ZD[z - 1] + (ZD[z] - ZD[z - 1]) * (i - 0.4) / PER_LAYER) * 10) / 10;
}
/** Does the lift stop here? (the entrance, then the last floor of every layer) */
export const isCheckpoint = (n) => n === 1 || n % PER_LAYER === 0;
/** The warden floors (data/way.js WARDENS). */
export const WARDEN_FLOOR = { 10: 'clay', 15: 'grotto' };
/** The lift id of a checkpoint floor ('L0' is the entrance, floor 1). */
export const floorLiftId = (n) => (n <= 1 ? 'L0' : 'F' + n);
/** The floor a lift id goes to (null: not a floor stop). */
export function liftFloor(id) {
  if (id === 'L0') return 1;
  const m = /^F(\d+)$/.exec(String(id || ''));
  return m ? Math.max(1, Math.min(FLOOR_MAX, +m[1])) : null;
}
export const floorName = (n) => (n <= 1 ? 'Mine entrance' : `Floor ${n}`);
export const layerName = (n) => ZONES[floorZone(n)]?.name || 'The Deep';

/** state.data.mine: { v, deepest (the deepest floor reached), stops: [checkpoint floors unlocked] }. */
export function mineData(st) {
  const d = st.data;
  if (!d.mine || !Array.isArray(d.mine.stops)) d.mine = migrateMine(d);
  return d.mine;
}

/**
 * A save from before the floors: the deepest lift it rode (or the deepest it dug) becomes the
 * checkpoints at or above it, and a beaten warden opens the floor past its hall. Nothing is lost:
 * the old lifts stay in data.deep.lifts (the lift panel just lists floors now).
 */
export function migrateMine(d) {
  let deep = 0;
  for (const l of d.deep?.lifts || []) if (l.on !== false && l.id !== 'L0' && l.id !== 'home' && l.id !== 'town') deep = Math.max(deep, l.depth || 0);
  for (const n of d.deep?.stations || []) if (n > 0) deep = Math.max(deep, ZD[n] + 2);
  const way = d.way?.wardens || {};
  const stops = [1];
  let deepest = 1;
  for (let n = PER_LAYER; n <= FLOOR_MAX; n += PER_LAYER) {
    if (floorDepth(n) <= deep + 2) { stops.push(n); deepest = Math.max(deepest, n); }
  }
  if (way.clay) { deepest = Math.max(deepest, 11); if (!stops.includes(10)) stops.push(10); }
  if (way.grotto) { deepest = Math.max(deepest, 16); if (!stops.includes(15)) stops.push(15); }
  return { v: 1, deepest, stops: stops.sort((a, b) => a - b) };
}

/** Reached floor n: remember the deepest, and unlock it if it's a checkpoint. True when a new stop opened. */
export function reachFloor(st, n) {
  const m = mineData(st);
  m.deepest = Math.max(m.deepest || 1, n);
  if (isCheckpoint(n) && !m.stops.includes(n)) { m.stops.push(n); m.stops.sort((a, b) => a - b); st.dirty = true; return true; }
  st.dirty = true;
  return false;
}

/** The lift's stops in the mine: [{ id, name, depth, zone, floor }]. */
export function floorStops(st) {
  return mineData(st).stops.map((n) => ({ id: floorLiftId(n), name: floorName(n), depth: Math.round(floorDepth(n)), zone: floorZone(n), floor: n, x: -50 + (n / FLOOR_MAX) * 100 }));
}
