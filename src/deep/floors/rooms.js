// Hand-laid room templates for the mine's floors (wave 22). Each is a top-down string grid, one
// character a metre (× the template's `s`), stitched together by ./layout.js on a coarse grid
// (Spelunky's rooms on a guaranteed path, Stardew's floors). Door sockets sit at the four edge
// middles; `doors` says which sides a room may open (before it is turned).
//
//   #  rock                 .  floor               -  floor +0.3 m (a step)   ^  +0.6 m (a hop)
//   =  +0.9 m (a ledge)     _  floor −0.3 m        ~  a pool (−0.6 m, water)   D  door socket
//   o  ore in this rock (a pocket's nuggets face the room)                     g  glow crystals
//   L  lantern on the nearest wall    p  pot   x  crate   C  chest   T  treasure chest   b  bones
//   E  the den's heart (or the warden)  S  where you arrive (lift / ladder)   X  the way down
//   P  a rock pillar (as #, but never merged into a wall)

export const ROOMS = [
  // ---------------------------------------------------------------- arrivals
  { id: 'arrive_ladder', role: 'entry', h: 3.6, doors: 'NESW', grid: [
    '####D####',
    '##.....##',
    '#..L....#',
    '#...S...#',
    'D.......D',
    '#.p...x.#',
    '#-.....-#',
    '##-...-##',
    '####D####'] },
  { id: 'arrive_cross', role: 'entry', h: 3.8, doors: 'NESW', grid: [
    '####D####',
    '#L....###',
    '#..P....#',
    '#...S.P.#',
    'D.......D',
    '#.P...p.#',
    '#.....P.#',
    '###p...##',
    '####D####'] },
  // the lift's alcove is cut into the rock at S (its open side faces south)
  { id: 'arrive_lift', role: 'lift', h: 3.8, doors: 'ESW', fixed: true, grid: [
    '#########',
    '#########',
    '###.S.###',
    '#L.....L#',
    'D.......D',
    '#.......#',
    '#.p...x.#',
    '##.....##',
    '####D####'] },
  // ---------------------------------------------------------------- halls on the way
  { id: 'hall_pillars', role: 'hall', h: 4.2, doors: 'NESW', grid: [
    '####D####',
    '#L......#',
    '#.P...P.#',
    '#.......#',
    'D...-...D',
    '#.......#',
    '#.P...P.#',
    '#......p#',
    '####D####'] },
  { id: 'hall_terrace', role: 'hall', h: 4.4, doors: 'NESW', grid: [
    '####D####',
    '#^^^^^^L#',
    '#^^^^^^^#',
    '#-------#',
    'D.......D',
    '#.......#',
    '#..___..#',
    '#.p___.x#',
    '####D####'] },
  { id: 'hall_pool', role: 'hall', h: 4.0, doors: 'NESW', grid: [
    '####D####',
    '#.......#',
    '#.~~~~..#',
    '#.~~~~~.#',
    'D..~~~..D',
    '#.......#',
    '#..p..L.#',
    '#.......#',
    '####D####'] },
  { id: 'hall_crystal', role: 'hall', h: 5.0, s: 1.25, doors: 'NESW', grid: [
    '####D####',
    '#..g....#',
    '#.PP..-.#',
    '#.P....-#',
    'D...^...D',
    '#-....P.#',
    '#.-..PP.#',
    '#....g..#',
    '####D####'] },
  { id: 'hall_bend', role: 'hall', h: 3.6, doors: 'NESW', grid: [
    '####D####',
    '###...###',
    '##..-..##',
    '#L.---..#',
    'D..-^-..D',
    '#..---.p#',
    '##..-..##',
    '###...###',
    '####D####'] },
  // ---------------------------------------------------------------- ore pockets
  { id: 'ore_ring', role: 'ore', h: 3.8, doors: 'NESW', grid: [
    '####D####',
    '#oo...oo#',
    '#o.....o#',
    '#...g...#',
    'D.......D',
    '#o..-..o#',
    '#oo...oo#',
    '##o...o##',
    '####D####'] },
  { id: 'ore_gallery', role: 'ore', h: 3.4, doors: 'NESW', grid: [
    '####D####',
    '###...###',
    '#oo...oo#',
    '#o..^..o#',
    'D...^...D',
    '#o..^..o#',
    '#oo...oo#',
    '###.L.###',
    '####D####'] },
  { id: 'ore_shelf', role: 'ore', h: 4.2, doors: 'NESW', grid: [
    '####D####',
    '#ooo=ooo#',
    '#.==^==.#',
    '#..---..#',
    'D.......D',
    '#.p.....#',
    '#oo...oo#',
    '#ooo.ooo#',
    '####D####'] },
  // ---------------------------------------------------------------- dens
  { id: 'den_pillars', role: 'den', h: 4.4, s: 1.15, doors: 'NESW', grid: [
    '####D####',
    '#b.....b#',
    '#.P...P.#',
    '#.......#',
    'D...E...D',
    '#..b....#',
    '#.P...P.#',
    '#C.....b#',
    '####D####'] },
  { id: 'den_pit', role: 'den', h: 4.6, s: 1.15, doors: 'NESW', grid: [
    '####D####',
    '#.......#',
    '#.__-__.#',
    '#._____.#',
    'D.__E__.D',
    '#._____.#',
    '#.__b__.#',
    '#.....C.#',
    '####D####'] },
  // ---------------------------------------------------------------- nooks (secrets: a cracked plug of rubble seals the way in)
  { id: 'nook_hoard', role: 'nook', h: 3.0, doors: 'ESW', grid: [
    '#########',
    '#########',
    '###...###',
    '##.gT..##',
    'D...b...D',
    '##.p.p.##',
    '###...###',
    '####.####',
    '####D####'] },
  { id: 'nook_geode', role: 'nook', h: 3.2, doors: 'ESW', grid: [
    '#########',
    '###ooo###',
    '##o.g.o##',
    '##..T..##',
    'D...p...D',
    '##o...o##',
    '###...###',
    '####.####',
    '####D####'] },
  // ---------------------------------------------------------------- the way down
  { id: 'exit_frame', role: 'exit', h: 4.0, doors: 'NESW', grid: [
    '####D####',
    '#.......#',
    '#.L.....#',
    '#...X...#',
    'D.......D',
    '#.p.....#',
    '#..---..#',
    '#.......#',
    '####D####'] },
  { id: 'exit_pillars', role: 'exit', h: 4.4, doors: 'NESW', grid: [
    '####D####',
    '#..P.P..#',
    '#L.....x#',
    '#P..X..P#',
    'D.......D',
    '#P.....P#',
    '#..p....#',
    '#..P.P..#',
    '####D####'] },
  // ---------------------------------------------------------------- the wardens' halls (set pieces)
  { id: 'arena', role: 'arena', h: 6.0, s: 1.4, doors: 'NESW', grid: [
    '####D####',
    '#b.....b#',
    '#.^...^.#',
    '#.......#',
    'D...E...D',
    '#.......#',
    '#.^...^.#',
    '#L.....L#',
    '####D####'] },
];

/** Templates for a role. */
export const roomsFor = (role) => ROOMS.filter((r) => r.role === role);

const SIDES = 'NESW';
/** Turn a template a quarter turn clockwise k times (and mirror it first when flip): { grid, doors }. */
export function turnRoom(R, k, flip) {
  let g = R.grid.map((row) => (flip ? [...row].reverse().join('') : row));
  let doors = R.doors;
  if (flip) doors = [...doors].map((d) => (d === 'E' ? 'W' : d === 'W' ? 'E' : d)).join('');
  for (let t = 0; t < (k & 3); t++) {
    const n = g.length, out = [];
    for (let x = 0; x < n; x++) { let row = ''; for (let z = n - 1; z >= 0; z--) row += g[z][x]; out.push(row); }
    g = out;
    doors = [...doors].map((d) => SIDES[(SIDES.indexOf(d) + 1) % 4]).join('');
  }
  return { grid: g, doors };
}
