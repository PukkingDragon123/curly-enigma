// Where things stand in Old Star's house (meters; pure data, shared by the build jobs and the
// scene). Rooms: roomSlots.js. The smithy runs x 4.9..8.05, z -4.3..-0.8 (north is -z): the forge
// on the north wall, the anvil in front of it, the cage lift in the east wall two steps off, the
// front door in the south wall. The hearth: x 3.0..4.9, z -4.3..-2.4. The bed nook: z -2.4..-0.8.
import { FRONT, HOLE } from './units.js';

/** Where things are. */
export const SPOTS = {
  // the smithy: the forge on the north wall, the bellows on its left, the anvil in front, the bucket and the coal on its right
  forge: { x: 6.45, z: -3.86, yaw: 0 },
  bellows: { x: 5.4, z: -3.8, yaw: Math.PI },
  anvil: { x: 6.45, z: -2.72, yaw: -0.3 },
  trough: { x: 7.22, z: -3.1, yaw: 0 }, // (his quench bucket)
  rack: { x: 7.95, z: -3.5 }, // the tool pegs on the east wall, by the lift
  coal: { x: 7.6, z: -3.95, yaw: 0.4 },
  // his fleece on the floor between the forge and the hearth's doorway (he sleeps by the forge's warmth)
  cot: { x: 5.3, z: -3.0, yaw: Math.PI / 2 },
  // the hearth: his range on the north wall, his chair, his trunk against the bed nook's wall
  fire: { x: 3.91, z: -3.75 },
  hearth: { x: 3.91, z: -3.75 },
  range: { x: 3.91, z: -4.3, yaw: 0 },
  armchair: { x: 3.42, z: -2.95, yaw: 2.6 },
  chest: { x: 5.3, z: -1.0, yaw: Math.PI }, // (his trunk: in the smithy by the bed nook)
  books: { x: 4.1, z: -2.48 }, // (the plate dresser on the bed nook's wall, his books on it)
  larder: { x: 4.1, z: -2.48 },
  // your bed nook: the box bed against the west wall, the bedside table at its head, your trunk at its foot
  bed: { x: 3.0, z: -1.58, yaw: Math.PI / 2 },
  ledge: { x: 4.02, z: -1.03, yaw: Math.PI },
  mine: { x: 4.08, z: -2.12, yaw: 0 },
  // by the front door and the lift: his notes, the slate on a crate (the Miners' Board)
  board: { x: 7.42, z: -0.8 },
  passage: { x: FRONT.x, z: FRONT.z },
  miners: { x: 7.76, z: -1.1, yaw: -2.4 },
  dream: { x: 8.0, z: -1.17 }, // (THE WAY UP, chalked on the plaster by the slate)
  cart: { x: 7.6, z: -3.95 }, // (the coal heap: a few lumps a day)
  rubble: { x: HOLE.x + 0.08, z: HOLE.z + 0.05 },
  // (old names kept for the scene and the tests)
  sink: { x: 7.22, z: -3.1 },
  pool: { x: 7.22, z: -3.1 },
  sofa: { x: 3.42, z: -2.95 },
  clock: null,
};

/** Old Star's places: where he stands (or sits / lies), which way he faces, his pose. */
export const STAR_SPOTS = {
  anvil: { x: 5.86, z: -2.86, face: { x: SPOTS.anvil.x, z: SPOTS.anvil.z }, pose: 'hammer' }, // (beside it, the forge's glow behind him)
  bellows: { x: 5.42, z: -3.28, face: { x: 5.42, z: -3.9 }, pose: 'pump' },
  fire: { x: 3.95, z: -3.22, face: { x: SPOTS.fire.x, z: SPOTS.fire.z }, pose: 'stir' },
  board: { x: 7.2, z: -1.4, face: { x: SPOTS.board.x, z: -0.6 }, pose: 'read' },
  lift: { x: 7.45, z: -2.27, face: { x: 8.4, z: -2.27 }, pose: 'idle' },
  ruins: { x: 7.45, z: -1.55, face: { x: SPOTS.dream.x, z: SPOTS.dream.z }, pose: 'ponder' }, // (THE WAY UP, chalked by the slate)
  pool: { x: 6.95, z: -2.65, face: { x: SPOTS.trough.x, z: SPOTS.trough.z }, pose: 'idle' }, // (a look in the bucket)
  books: { x: 4.1, z: -3.02, face: { x: SPOTS.books.x, z: SPOTS.books.z }, pose: 'read' },
  hearth: { x: 4.45, z: -3.05, face: { x: SPOTS.fire.x, z: SPOTS.fire.z }, pose: 'idle' },
  armchair: { sit: true, pose: 'sit' },
  cot: { lie: true, pose: 'sleep' },
};

/** (Old: where your things went once your sleeping alcove was dug. The bed nook is yours from the start.) */
export const NOOK_BED = { bed: SPOTS.bed, ledge: SPOTS.ledge, mine: SPOTS.mine };
