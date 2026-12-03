// Old Star's house as room modules (wave 22). The house is three small rooms round his forge: the
// smithy (the forge, the anvil and the cage lift side by side: the heart of the house, and the door
// to Deep Town opens off it), the hearth (his range, his chair, his trunk) and your bed nook. Each
// room is a module in this list: a rect of floor (m, north is -z), the walls it shares, and its
// state in the save. Rooms not built yet are expansion slots: a rect off a built room's wall, joined
// to it by a doorway when it's built.
//
// Save: state.data.home.rooms = { [id]: { built, clean, level } }. `clean` is the dirty / cleaned
// state (a dirty room has cobwebs, soot, dust and a heap of junk; cleaned, those go and it gets a
// little nicer: house.js `dressRoom`). `level` is a renovation level (0 = as Old Star left it).
// Nothing in the game changes these yet: the construction crew (wave 22, agent 2) takes orders to
// build, clean and renovate through setRoom(); the house rebuilds from roomsKey() (houseLoad.js).
// (Pure data and save helpers: the build workers import this. Old saves: homeMigrate.js.)

/** The rooms (m): rect [x0, z0, x1, z1] of floor inside the walls. `base`: built in every save. */
export const HOUSE_ROOMS = [
  { id: 'smithy', name: 'the smithy', rect: [4.9, -4.3, 8.05, -0.8], base: true, clean: true },
  { id: 'kitchen', name: 'the hearth', rect: [3.0, -4.3, 4.9, -2.4], base: true, clean: false },
  { id: 'bed', name: 'the bed nook', rect: [3.0, -2.4, 4.9, -0.8], base: true, clean: false },
];
export const HOUSE_ROOM = Object.fromEntries(HOUSE_ROOMS.map((r) => [r.id, r]));

/**
 * Where rooms can be added later (expansion slots): off which room and wall, its rect (m), the
 * doorway it would open (a stretch of that wall, m along it), a cost the crew can quote. Not built
 * in any save yet: the shell, the collision and the plan only use built rooms.
 */
export const EXPANSION_SLOTS = [
  { id: 'pantry', name: 'a pantry', off: 'kitchen', wall: 'w', rect: [1.4, -4.3, 3.0, -2.4], door: [-3.7, -3.0], cost: { gold: 600, items: { blk_planks: 12 } } },
  { id: 'bedroom', name: 'a proper bedroom', off: 'bed', wall: 'w', rect: [1.0, -2.4, 3.0, 0.2], door: [-1.9, -1.2], cost: { gold: 1500, items: { blk_planks: 20, blk_bricks: 10 } } },
  { id: 'workshop', name: 'a workshop', off: 'smithy', wall: 'n', rect: [4.9, -6.3, 7.6, -4.3], door: [5.2, 6.0], cost: { gold: 3000, items: { blk_log: 8, iron_ingot: 2 } } },
];

/** The rooms' saved states, filled in with their defaults (built rooms only for the base set). */
export function homeRooms(state) {
  const home = (state.data.home ||= {});
  const r = (home.rooms ||= {});
  for (const m of HOUSE_ROOMS) r[m.id] = { built: true, clean: m.clean, level: 0, ...(r[m.id] || {}) };
  return r;
}

/** One room's state: { built, clean, level } (an expansion slot not built: built false). */
export function roomState(state, id) {
  const r = homeRooms(state);
  return r[id] || { built: false, clean: true, level: 0 };
}

/**
 * Change a room (the crew's orders: { built, clean, level }). The house is rebuilt the next time
 * home is entered (its build key changes). Returns the new state.
 */
export function setRoom(state, id, patch) {
  const r = homeRooms(state);
  r[id] = { ...roomState(state, id), ...patch };
  state.dirty = true;
  state.emit?.('home', { room: id, ...r[id] });
  return r[id];
}

/** The built rooms (module records with their state). */
export function builtRooms(state) {
  const r = homeRooms(state);
  return [...HOUSE_ROOMS, ...EXPANSION_SLOTS].filter((m) => r[m.id]?.built).map((m) => ({ ...m, ...r[m.id] }));
}

/** A short key of the rooms' states, for the house's build cache (houseLoad.js). */
export function roomsKey(state) {
  const r = homeRooms(state);
  return Object.keys(r).sort().map((id) => `${id}:${r[id].built ? 1 : 0}${r[id].clean ? 'c' : 'd'}${r[id].level | 0}`).join(',');
}
/** The rooms' states back from a key (in a build worker: no save there). */
export function roomsFromKey(key) {
  const out = {};
  for (const part of String(key || '').split(',')) {
    const [id, v] = part.split(':');
    if (id && v) out[id] = { built: v[0] === '1', clean: v[1] === 'c', level: +v.slice(2) || 0 };
  }
  for (const m of HOUSE_ROOMS) out[m.id] ||= { built: true, clean: m.clean, level: 0 };
  return out;
}

