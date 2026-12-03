// Old Star's house: the floor plan (meters, pure data and shape functions; wave 22). Three small
// rooms (roomSlots.js HOUSE_ROOMS): the smithy on the east (his forge on the north wall, the anvil
// in front, the cage lift in the east wall right beside it, the front door to Deep Town in the
// south wall), the hearth in the north-west (his range), your bed nook in the south-west. A timber
// partition runs down x = 4.9 with a doorway into each of the two small rooms; a wall between them.
// The shell (cosyShell.js), the collision and Old Star's paths are all made from these shapes:
// hollowSD (< 0 on open floor), ceilAt, roomAt. Which rooms are built is module state
// (setOpenRooms: the build jobs set it from their options, the scene from the save).
import { HALL, SHAFT, FRONT, HOLE, ARCH } from './units.js';
import { HOUSE_ROOMS, EXPANSION_SLOTS } from './roomSlots.js';

/** The floor (m). */
export const FY = HALL.y;
/** Wall thickness (m): outer walls and partitions. */
export const WALL = 0.16;
/** Voxels per meter for the props (1/64 m). */
export const VPM = 64;
/** The ceiling over the floor (m): plank boards on joists; the beams hang lower. */
export const CEIL_Y = FY + HALL.ceil;
export const BEAM_Y = CEIL_Y - 0.14;

// ---------------------------------------------------------------- which rooms are built
let OPEN = new Set(HOUSE_ROOMS.map((r) => r.id));
/** Which rooms stand (a Set of room ids; the base three always do). */
export function setOpenRooms(set) { OPEN = new Set([...HOUSE_ROOMS.map((r) => r.id), ...(set || [])]); refreshZones(); }
export function openRoomSet() { return OPEN; }
/** (Old names: the alcoves are gone; the scene and the jobs still call these.) */
export const setOpenNooks = setOpenRooms;
export const openNookSet = openRoomSet;

/** The rooms that stand, as zones (the lessons' and quests' names, Old Star's places), bounds in m. */
function zones() {
  return [...HOUSE_ROOMS, ...EXPANSION_SLOTS].filter((r) => OPEN.has(r.id)).map((r) => ({ id: r.id, name: r.name, x0: r.rect[0], z0: r.rect[1], x1: r.rect[2], z1: r.rect[3], h: HALL.ceil }));
}
export const ROOMS = [];
export const ROOM = {};
function refreshZones() {
  ROOMS.length = 0;
  ROOMS.push(...zones());
  for (const k of Object.keys(ROOM)) delete ROOM[k];
  for (const r of ROOMS) ROOM[r.id] = r;
}
refreshZones();

/**
 * The doorways between rooms (m): on the wall at x (or z), the stretch a..b along it, height h.
 * The kitchen's doorway clears the bellows; the bed nook's is ARCH.
 */
export const DOORS = [
  { id: 'kitchen', axis: 'x', at: 4.9, a: -3.28, b: -2.5, h: 1.66 },
  { id: 'bed', axis: 'x', at: ARCH.x, a: ARCH.z - ARCH.hw, b: ARCH.z + ARCH.hw, h: ARCH.h },
];
/** The front door: in the smithy's south wall, out onto Deep Town. */
export const FRONT_DOOR = { room: 'smithy', side: 's', c: FRONT.x, w: FRONT.hw * 2, h: FRONT.h };
/** No windows: the house is under the rock. */
export const WINDOWS = [];

// ---------------------------------------------------------------- noise (pure, the same everywhere)
function hash(x, y, z, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const sm = (t) => t * t * (3 - 2 * t);
/** Smooth value noise in 2D, -1..1. */
export function n2(x, z, s = 0) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = sm(x - xi), fz = sm(z - zi);
  const a = hash(xi, 0, zi, s), b = hash(xi + 1, 0, zi, s), c = hash(xi, 0, zi + 1, s), d = hash(xi + 1, 0, zi + 1, s);
  return (a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz) * 2 - 1;
}
export { hash as hash3 };

// ---------------------------------------------------------------- the shapes (meters)
/** Box signed distance in the floor plan. */
function sdBox(x, z, x0, x1, z0, z1) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  const qx = Math.abs(x - cx) - hx, qz = Math.abs(z - cz) - hz;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}

/** Signed distance to the walls at floor level (m): < 0 on open floor in a room or a doorway. */
export function hollowSD(x, z) {
  let d = Infinity;
  const half = WALL / 2;
  for (const r of ROOMS) {
    if (!OPEN.has(r.id)) continue;
    // (the partitions' half thickness comes off each side that meets another room)
    const x0 = r.x0 + (r.x0 > HALL.x0 + 0.01 ? half : 0), x1 = r.x1 - (r.x1 < HALL.x1 - 0.01 ? half : 0);
    const z0 = r.z0 + (r.z0 > HALL.z0 + 0.01 ? half : 0), z1 = r.z1 - (r.z1 < HALL.z1 - 0.01 ? half : 0);
    d = Math.min(d, sdBox(x, z, x0, x1, z0, z1));
  }
  for (const dr of DOORS) d = Math.min(d, dr.axis === 'x' ? sdBox(x, z, dr.at - half - 0.02, dr.at + half + 0.02, dr.a, dr.b) : sdBox(x, z, dr.a, dr.b, dr.at - half - 0.02, dr.at + half + 0.02));
  return Math.max(d, x - SHAFT.x0);
}
/** (Old name.) */
export const caveSD = hollowSD;
export function neckSD() { return Infinity; }
export function alcoveSD() { return Infinity; }

/** Can you stand at (x, z) (m): on open floor, a hand's width off the walls. */
export function walkable(x, z) { return hollowSD(x, z) < -0.14; }

/** Walls stand straight (no rock leaning in). */
export function lean() { return 0; }
export function leanAlcove() { return 0; }
export function leanNeck() { return 0; }

/** The ceiling over (x, z) (m, absolute y): flat boards; open up the hole you fell through. */
export function ceilAt(x, z) {
  if (Math.hypot(x - HOLE.x, z - HOLE.z) < HOLE.r) return HOLE_SHAFT.top;
  return CEIL_Y;
}

/** The hole you fell through: a ragged shaft up through the ceiling and the rock (m). */
export const HOLE_SHAFT = { x: HOLE.x, z: HOLE.z, r: HOLE.r, top: FY + 3.6 };

/** The room at (x, z) (its zone record), or null in a wall. */
export function roomAt(x, z) {
  if (hollowSD(x, z) >= 0) return null;
  for (const r of ROOMS) if (OPEN.has(r.id) && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r;
  return ROOM.smithy;
}

/** The doorway at (x, z), or null. */
export function doorAt(x, z) {
  for (const d of DOORS) {
    const u = d.axis === 'x' ? z : x, w = d.axis === 'x' ? x : z;
    if (Math.abs(w - d.at) < WALL && u > d.a && u < d.b) return d;
  }
  return null;
}

/** A room's wall line (side 'n' | 's' | 'w' | 'e'). */
export function sideInfo(r, side) {
  if (side === 'n') return { fixed: 'z', at: r.z0, a0: r.x0, a1: r.x1, nx: 0, nz: 1 };
  if (side === 's') return { fixed: 'z', at: r.z1, a0: r.x0, a1: r.x1, nx: 0, nz: -1 };
  if (side === 'w') return { fixed: 'x', at: r.x0, a0: r.z0, a1: r.z1, nx: 1, nz: 0 };
  return { fixed: 'x', at: r.x1, a0: r.z0, a1: r.z1, nx: -1, nz: 0 };
}
export function openingsOf() { return []; }

/** The whole house's bounds (m), and its middle. */
export const BOUNDS = { x0: HALL.x0 - 0.4, x1: SHAFT.x1 + 0.4, z0: HALL.z0 - 0.4, z1: HALL.z1 + 0.6 };
export const MID = { x: (HALL.x0 + HALL.x1) / 2, z: (HALL.z0 + HALL.z1) / 2 };

export function onTerrace() { return false; }
export function portals() { return []; }

/** (Kept for old callers: the front door is a real door now, never a hole into a passage.) */
export function inFront(x, z) { return Math.abs(x - FRONT.x) < FRONT.hw && z > FRONT.z - 0.05 && z < FRONT.z + WALL + 0.1; }
