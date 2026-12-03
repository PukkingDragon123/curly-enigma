// Units for home in first person. Home is Old Star's small house (wave 22): three rooms round his
// forge (src/home/roomSlots.js: the smithy with the forge and the cage lift side by side, the hearth
// with his range, your bed nook), the front door straight out onto Deep Town. One floor (y = 0).
// Props are built in tile units (0.5 m tiles, 1/32-tile voxels = 1/64 m) inside one group scaled
// to meters, so every iso model drops in unchanged. Physics, lights, the camera and particles live
// in meters (docs/FPS.md).

/** Meters per tile. */
export const T = 0.5;
/** Wall/ceiling voxels per tile (1/64 m). */
export const VPT = 32;
/** Highest a wall piece may hang in an alcove (m): where the rock starts to vault over. */
export const CEIL = 2.0;
/** Ceiling height in wall voxels. */
export const WALL_V = Math.round((CEIL / T) * VPT);
/** Wall thickness behind the nominal face (voxels). */
export const FACE = 12;
/** Tile → meters and back. */
export const m = (tiles) => tiles * T;
export const tl = (meters) => meters / T;
/** Old tunnel mouths (from saves that dug out of the old burrow): half width and height (m). */
export const MOUTH_HW = 0.32;
export const MOUTH_H = 1.08;
/** The front door (m). */
export const DOOR_HW = 0.36;
export const DOOR_H = 1.18;

/** (Old: the tile grid the alcoves were dug into. Kept for the placed-furniture code.) */
export const GRID = { W: 18, D: 10 };

// ---------------------------------------------------------------- Old Star's house (meters)
/** One relief voxel (m) for props built at 1/64 m. */
export const VX = 1 / 64;
/** The house: its outer bounds inside the walls, the floor height and the ceiling (HALL keeps its old name). */
export const HALL = { x0: 3.0, x1: 8.05, z0: -4.3, z1: -0.8, y: 0, ceil: 2.2 };
/** (Old: the steps down from your room. One floor now.) */
export const STEP_H = 0;
export const STEP_D = 0.3;
/** The wide opening into your bed nook from the smithy (m): its middle (x on the partition, z), half width, height. */
export const ARCH = { x: 4.9, z: -1.6, hw: 0.72, h: 1.62 };
/** (Old: the stairs. None now: a box nobody stands in.) */
export const STAIRS = { x0: -99, x1: -98.5, z0: 99, z1: 99.5 };
/** The lift shaft in the smithy's east wall (m): its well, top and pit, and the height of its portal. */
export const SHAFT = { x0: 8.05, x1: 8.05 + 74 / 64, z0: -2.85, z1: -2.85 + 74 / 64, top: 3.7, pit: -2.9, h: 88 / 64 };
/** The front door in the smithy's south wall (m): centre x, the wall's inner face (z), half width, height; it opens onto Deep Town. */
export const FRONT = { x: 6.35, z: -0.8, hw: 0.37, h: 1.2 };
/** The hole you fell through, in the smithy's ceiling by the bed nook (m). */
export const HOLE = { x: 6.0, z: -1.78, r: 0.34 };

/** Floor height (m) under (x, z): one floor everywhere. */
export function floorAt() { return 0; }

/** The curtain across your bed nook's doorway (m; cloth: campCloth.js), hung on the smithy side, pulled aside. */
export const ROOM_CURTAINS = {
  arch: { x: ARCH.x + 0.07, z: ARCH.z, y: 1.58, hw: ARCH.hw },
};
