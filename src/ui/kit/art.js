// Forgeplate kit art: every piece hand-authored as a pixel map (chars: ./pal.js). Light comes from
// the top left: lit bevels top/left, shadow bottom/right, recesses the other way round. Plates are
// blackened iron with brass corner caps and iron rivets; selection and heat are ember; keys are bone.
// Frames are nine-slice sources: { map, s: [top, right, bottom, left] } slices in art px.
// Pure data (no DOM): node can check the widths (scripts/kit-check: every row the same length).
import { hcat } from './pixmap.js';

// ------------------------------------------------------------------ PLATE (32×32, slices 8)
// a raised iron rim round a sunk face, brass caps with a rivet in each corner, a rivet mid-edge,
// a few hammer dents; the face is quiet (content sits on it)
const P_TL = ['..KKKKKK', '.KxwwvK4', 'Kx342uK3', 'Kw431uK2', 'Kw210tK2', 'KvuuttK2', 'KKKKKKK1', 'K4322210'];
const P_TOP = [
  'KKKKKKKKKKKKKKKK',
  '4445444443444444',
  '3333333333333333',
  '2222222342222222',
  '2212222431222222',
  '2223222210222222',
  '1111111111111111',
  '0000000000000000',
];
const P_TR = ['KKKKKK..', '4KwwvvK.', '3Kw342uK', '2Kv431tK', '2Kv210tK', '2KuutttK', '1KKKKKKK', '1222210K'];
const P_L = [
  'K4322210', 'K4322210', 'K4321210', 'K4322310', 'K4322210', 'K4322210', 'K4322210', 'K4334210',
  'K4343110', 'K4321010', 'K4322210', 'K3322210', 'K5322210', 'K4322210', 'K4322210', 'K4322210',
];
const P_C = [
  '1111111111111111',
  '1111111111111111',
  '1101111111111111',
  '1112111111111111',
  '1111111111111111',
  '1111111111111111',
  '1111111111011111',
  '1111111111121111',
  '1111111111111111',
  '1111111111111111',
  '1111111111111111',
  '1111011111111111',
  '1111121111111111',
  '1111111111111111',
  '1111111111111011',
  '1111111111111112',
];
const P_R = [
  '3222210K', '3222210K', '3222210K', '3221210K', '3222310K', '3222210K', '3222210K', '3234210K',
  '3243110K', '3221010K', '3222210K', '3222210K', '3222200K', '3222210K', '3222210K', '3222210K',
];
const P_BL = ['K4322211', 'KKKKKKK2', 'KwwwvuK2', 'Kw342tK2', 'Kv431tK2', 'Kv210tK1', '.KutttK0', '..KKKKKK'];
const P_BOT = [
  '3333333333333333',
  '2222222222221222',
  '2222222342222322',
  '2222222431222222',
  '2222222210222222',
  '1111111111111111',
  '0000000000000000',
  'KKKKKKKKKKKKKKKK',
];
const P_BR = ['3222210K', '2KKKKKKK', '2KvvuutK', '2Kv342tK', '2Ku431tK', '1Ku210tK', '0KttttK.', 'KKKKKK..'];
// the plain stretches between rivets (a rivet every 32 art px, not a dotted line)
const P_TOP2 = [
  'KKKKKKKKKKKKKKKK',
  '4444444444444454',
  '3333333333333333',
  '2222222222222222',
  '2222222222122222',
  '2222222222232222',
  '1111111111111111',
  '0000000000000000',
];
const P_BOT2 = [
  '3333333333333333',
  '2222222222222222',
  '2212222222222222',
  '2223222222222222',
  '2222222222222222',
  '1111111111111111',
  '0000000000000000',
  'KKKKKKKKKKKKKKKK',
];
const P_L2 = [
  'K4322210', 'K4322210', 'K4322210', 'K4322210', 'K4322210', 'K4322210', 'K4321210', 'K4322310',
  'K4322210', 'K4322210', 'K4322210', 'K4322210', 'K4322210', 'K4322210', 'K4322210', 'K4322210',
];
const P_R2 = [
  '3222210K', '3222210K', '3222210K', '3222210K', '3222210K', '3222210K', '3222210K', '3222210K',
  '3222210K', '3222210K', '3221210K', '3222310K', '3222210K', '3222210K', '3222210K', '3222210K',
];
// the face: quiet, one hammer mark in a 32×32 stretch
const P_C0 = Array(16).fill('1111111111111111');
const P_C1 = [
  '1111111111111111', '1111111111111111', '1111111111111111', '1111111111111111',
  '1111111111111111', '1111111111111111', '1111111011111111', '1111111121111111',
  '1111111111111111', '1111111111111111', '1111111111111111', '1111111111111111',
  '1111111111111111', '1111111111111111', '1111111111111111', '1111111111111111',
];
void P_C;
const P_LL = [...P_L, ...P_L2], P_RR = [...P_R2, ...P_R];
const P_MID = [...hcat(P_C1, P_C0), ...hcat(P_C0, P_C0)];
export const PLATE = { s: [8, 8, 8, 8], map: [
  ...hcat(P_TL, P_TOP, P_TOP2, P_TR),
  ...hcat(P_LL, P_MID, P_RR),
  ...hcat(P_BL, P_BOT2, P_BOT, P_BR),
] };

// ------------------------------------------------------------------ CHIP (12×12, slices 4)
// the small plate for HUD readouts (money, depth, prompts, pickups): a 2 px rim with brass pins
export const CHIP = { s: [4, 4, 4, 4], map: [
  '.KKKKKKKKKK.',
  'Kw44454443vK',
  'K4333333332K',
  'K4300000021K',
  'K4301111121K',
  'K4301111121K',
  'K4301111121K',
  'K4301111121K',
  'K4302222221K',
  'K3222222221K',
  'Ku11111111tK',
  '.KKKKKKKKKK.',
] };

// the money's engraved brass counter: the chip in brass, its window sunk dark, iron pins
export const BRASS = { 5: 'x', 4: 'x', 3: 'w', 2: 'v', 1: 'P', 0: 'K', w: '4', v: '3', u: '2', t: '1' };

// ------------------------------------------------------------------ SLOT (16×16, slices 4)
// a sunk iron socket: a lit rim, a deep shadow on the top/left inner wall, a lit lip bottom/right,
// brass pins in the rim's corners, a couple of scratches on the floor
export const SLOT = { s: [4, 4, 4, 4], map: [
  '.KKKKKKKKKKKKKK.',
  'Kw333333333333vK',
  'K32222242222221K',
  'K32KKKKKKKKKK21K',
  'K32K00000000121K',
  'K32K00000000121K',
  'K32K000p0000121K',
  'K32K0000p000121K',
  'K32K00000000121K',
  'K32K00000000121K',
  'K32K000000p0121K',
  'K32K00000000121K',
  'K32K11111111121K',
  'K22222222222221K',
  'Ku111111111111tK',
  '.KKKKKKKKKKKKKK.',
] };
// the picked slot: the rim glows ember (the floor stays dark so the item reads)
export const HOT = { 5: 'i', 4: 'i', 3: 'h', 2: 'g', 1: 'f', w: 'i', v: 'i', u: 'h', t: 'g' };

// ------------------------------------------------------------------ BUTTON (16×15, slices 4)
// a raised iron key: lit top/left bevel, a hammer dent, a dark front band (its thickness)
export const BTN = { s: [4, 4, 4, 4], map: [
  '.KKKKKKKKKKKKKK.',
  'K45444444444443K',
  'K43333333333332K',
  'K43333333333332K',
  'K43333333333332K',
  'K43333333333332K',
  'K43333332333332K',
  'K43333333433332K',
  'K43333333333332K',
  'K43333333333332K',
  'K43333333333332K',
  'K32222222222221K',
  'K11111111111110K',
  'K10000000000000K',
  '.KKKKKKKKKKKKKK.',
] };
// pressed: the face sinks two pixels into its band, the bevel turns over
export const BTN_DOWN = { s: [4, 4, 4, 4], map: [
  '................',
  '................',
  '.KKKKKKKKKKKKKK.',
  'K11111111111112K',
  'K13333333333334K',
  'K13333333333334K',
  'K13333333333334K',
  'K13333332333334K',
  'K13333333433334K',
  'K13333333333334K',
  'K13333333333334K',
  'K13333333333334K',
  'K24444444444444K',
  'K00000000000000K',
  '.KKKKKKKKKKKKKK.',
] };
export const HOVER = { 0: '1', 1: '2', 2: '3', 3: '4', 4: '5', K: 'K' }; // a step brighter
export const OFF = { 5: '2', 4: '2', 3: '1', 2: '1', 1: '0', x: 'u', w: 'u', v: 't', u: 't' }; // dull
export const EMBER = { 5: 'i', 4: 'i', 3: 'h', 2: 'g', 1: 'f', 0: 'e' }; // a primary (hot) button

// ------------------------------------------------------------------ TAB (16×12, slices 4 4 0 4)
export const TAB = { s: [4, 4, 0, 4], map: [
  '..KKKKKKKKKKKK..',
  '.K444445444443K.',
  'K43333333333332K',
  'K43222222222221K',
  'K43222222222221K',
  'K43222222222221K',
  'K43222222222221K',
  'K43222222222221K',
  'K43222222222221K',
  'K43222222222221K',
  'K43222222222221K',
  'K43222222222221K',
] };
export const TAB_ON = { 5: 'i', 4: 'i', 3: 'h' }; // the open tab's lip glows
export const TAB_OFF = { 5: '3', 4: '3', 3: '2', 2: '1', 1: '0' };

// ------------------------------------------------------------------ TOOLTIP (16×16, slices 4)
// a soot-dark plate edged with one line of brass
export const TIP = { s: [4, 4, 4, 4], map: [
  '.KKKKKKKKKKKKKK.',
  'KxwwwwwwwwwwwwvK',
  'Kw000000000000uK',
  'Kw0t00000000t0uK',
  'Kw000000000000uK',
  'Kw000000000000uK',
  'Kw000000000000uK',
  'Kw000000000000uK',
  'Kv000000000000tK',
  'Kv000000000000tK',
  'Kv000000000000tK',
  'Kv000000000000tK',
  'Kv0t00000000t0tK',
  'Kv000000000000tK',
  'KvuuuuuuuuuuuutK',
  '.KKKKKKKKKKKKKK.',
] };

// ------------------------------------------------------------------ BADGE (8×8, slices 3): the count tag
export const BADGE = { s: [3, 3, 3, 3], map: [
  '.KKKKKK.',
  'KwwwwwvK',
  'Kw0000uK',
  'Kw0000uK',
  'Kv0000tK',
  'Kv0000tK',
  'KvuuuutK',
  '.KKKKKK.',
] };

// ------------------------------------------------------------------ KEY (12×12, slices 2 2 3 2): a bone keycap
export const KEY = { s: [2, 2, 3, 2], map: [
  '.KKKKKKKKKK.',
  'KcccccccccsK',
  'KcCCCCCCCCsK',
  'KcCCCCCCCCsK',
  'KcCCCCCCCCsK',
  'KcCCCCCCCCsK',
  'KcCCCCCCCCsK',
  'KcCCCCCCCCsK',
  'KcCCCCCCCCsK',
  'KsssssssssTK',
  'KTTTTTTTTTlK',
  '.KKKKKKKKKK.',
] };

// ------------------------------------------------------------------ TROUGH (12×14, slices 3): a bar's groove
export const TROUGH = { s: [3, 3, 3, 3], map: [
  '.KKKKKKKKKK.',
  'K3333333332K',
  'K3KKKKKKKK1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3Kppppppp1K',
  'K2111111111K',
  '.KKKKKKKKKK.',
] };
// bar fills: 8 rows tall, tiled across (the groove's floor is 8 art px)
export const FILL = {
  // molten brass (stamina): a lit crest, a drifting glint, a darker bed
  stam: ['wxwwwwxw', 'wwwwwwww', 'vvvvwvvv', 'vvvvvvvv', 'vvuvvvvv', 'uvvvvuvv', 'uuuuuuuu', 'tuttutut'],
  // spent: pale hatching over the groove (drains after a drop)
  ghost: ['p000p000', '0p000p00', '00p000p0', '000p000p', 'p000p000', '0p000p00', '00p000p0', '000p000p'],
  // hunger: a docked biscuit eating the bar from the right
  hunger: ['sCssssCs', 'ssssssss', 'sslsssss', 'ssssssls', 'ssssssss', 'slssssss', 'TsssTsss', 'TTTTTTTT'],
  // injury: linen wound round the bar, a blot soaking through
  injury: ['cCCscCCs', 'CCscCCsc', 'CscCCscC', 'scCCscCC', 'cCrscCCs', 'CrrcCCsc', 'CsrCCscC', 'scCCscCC'],
  // ember (low stamina, heat): the stam fill recoloured
};
export const LOW = { x: 'i', w: 'h', v: 'g', u: 'f', t: 'e' };

// ------------------------------------------------------------------ SCROLLBAR: track (8×12) and thumb (8×12), slices 3
export const TRACK = { s: [3, 3, 3, 3], map: [
  '.KKKKKK.',
  'K333332K',
  'K3KKKK1K',
  'K3K00p1K',
  'K3K00p1K',
  'K3K00p1K',
  'K3K00p1K',
  'K3K00p1K',
  'K3K00p1K',
  'K3Kppp1K',
  'K211111K',
  '.KKKKKK.',
] };
export const THUMB = { s: [3, 3, 3, 3], map: [
  '.KKKKKK.',
  'K454443K',
  'K433332K',
  'K433332K',
  'K411112K',
  'K444442K',
  'K411112K',
  'K444442K',
  'K433332K',
  'K322221K',
  'K111110K',
  '.KKKKKK.',
] };

// ------------------------------------------------------------------ RULE (16×6, slices 0 5 0 5): a forged twisted rod, brass bolts
export const RULE = { s: [0, 5, 0, 5], map: [
  '.KKK.KKKKKK.KKK.',
  'KxwvK443322KwvuK',
  'KwvuK332244KvuuK',
  'KvutK224433KuutK',
  'KuttK111111KtttK',
  '.KKK.KKKKKK.KKK.',
] };

// ------------------------------------------------------------------ glyphs (fixed colours)
// the backpack (20×18): leather, a brass buckle on the flap, stitching, side pockets
export const ICON_PACK = [
  '........KKKK........',
  '.......KjQQqK.......',
  '.......Kq..qK.......',
  '...KKKKKKKKKKKKK....',
  '..KjjjjjQQQQQQQqK...',
  '..KjQTQQQTQQQTQqK...',
  '..KjQQQQQQQQQQQqK...',
  '..KqqqqqKwvKqqqqK...',
  '.KKjQQQQKvuKQQQqKK..',
  'KjKjQQQQQKKQQQQqKqK.',
  'KQKjQQQQQQQQQQQqKqK.',
  'KQKQQQQQQQQQQQQqKqK.',
  'KqKQQQQQQQQQQQQqKqK.',
  'KqKqQQQQQQQQQQqqKqK.',
  '.KKqqqqqqqqqqqqqKK..',
  '..KKKKKKKKKKKKKKK...',
  '....................',
  '....................',
];
// the index book (18×18): a red cover, brass corners and clasp, the page block, a ribbon
export const ICON_BOOK = [
  '...KKKKKKKKKKKK...',
  '..KwhgggggggggfK..',
  '..KhggggggggggfKK.',
  '..KggggKKKKgggfKcK',
  '..KgggKwvvuKggfKcK',
  '..KgggKvuutKggfKCK',
  '..KgggKKKKKKggfKcK',
  '..KggggggggggKKvKK',
  '..KggggggggggKvuKK',
  '..KggggggggggKKKCK',
  '..KfggggggggffKcCK',
  '..KfggggggggffKCsK',
  '..KffggggggfffKcCK',
  '..KwfffffffffvKCsK',
  '..KKKKKKKKKKKKKKKK',
  '.......KhK........',
  '.......KgK........',
  '.......KK.........',
];
// the pause menu (18×18): a forged iron cog with a brass hub
export const ICON_MENU = [
  '.......KKKK.......',
  '.......K43K.......',
  '..KK..K4332K..KK..',
  '..K4KK433322KK1K..',
  '..KK43333332221K..',
  '...K4333KK32221K..',
  '.KKK433KwvK2211KKK',
  'K4433KKwvvuK211K1K',
  'K4333KwvxvuK2111K.',
  'K3322KvvvutK1110K.',
  '.KK22KKuutKK111KK.',
  '...K322KKKK1110K..',
  '...K3222221110K...',
  '..KK2111111100KK..',
  '..K1KK11110KK00K..',
  '..KK..K1100K..KK..',
  '.......K10K.......',
  '.......KKKK.......',
];
// a pixel coin (12×12): a stamped gold piece, a pick struck in it
export const COIN = [
  '...KKKKKK...',
  '..KxwwwwvK..',
  '.KxwvvvvvuK.',
  'KxwvKvvvvvuK',
  'KwvvvKvvKvuK',
  'KwvvvvKKvvtK',
  'KwvvvKvKvvtK',
  'KvvvKvvvvvtK',
  'KvuvvvvvvutK',
  '.KuuuuuuutK.',
  '..KttttttK..',
  '...KKKKKK...',
];
// stairs down (12×11): the floor / depth readout's glyph
export const ICON_STAIRS = [
  'KKKKK.......',
  'K443K.......',
  'K321KKKKK...',
  'KKKKK443K...',
  '....K321KKKK',
  '....KKKKK43K',
  '........K32K',
  '..KK....KKKK',
  '..KhK.......',
  'KKhgKK......',
  '.KhgK.......',
];
// a quest pin (10×12): a brass-headed tack through a torn note
export const ICON_QUEST = [
  '...KKKK...',
  '..KixhgK..',
  '..KhggfK..',
  '...KffK...',
  'KKKKKKKKKK',
  'KcCCKKCCsK',
  'KCsCCCCssK',
  'KCCssCCCsK',
  'KCsCCsCssK',
  'KsCCCCsCTK',
  '.KsTsTTTK.',
  '..KKKKKK..',
];
// the north tab (8×9) that runs round the minimap's rim
export const NORTH = [
  '.KKKKKK.',
  'KwwwwwvK',
  'KwKwvKuK',
  'KwKKvKuK',
  'KvKvKKtK',
  'KvKvvKtK',
  'KvuuuutK',
  '.KKttKK.',
  '...KK...',
];
// a mouse (12×16), left button lit: "click to look"
export const MOUSE = [
  '...KKKKKK...',
  '..KihKcccK..',
  '.KihhKcCCsK.',
  '.KhhgKCCCsK.',
  '.KhggKCCssK.',
  '.KKKKKKKKKK.',
  '.KcCCCCCCsK.',
  '.KcCCCCCCsK.',
  '.KcCCCCCCsK.',
  '.KcCCCCCCsK.',
  '.KcCCCCCssK.',
  '.KCCCCCCssK.',
  '..KCCCCssK..',
  '..KsssssTK..',
  '...KKKKKK...',
  '............',
];
// minimap marks (7×7 / 5×5): you (an arrow), ore, enemy, home, quest, up, down, station
export const MARK = {
  you: ['...K...', '..KcK..', '..KcK..', '.KcCcK.', '.KcCsK.', 'KcCKCsK', 'KKK.KKK'],
  ore: ['..K..', '.KBK.', 'KBbaK', '.KaK.', '..K..'],
  enemy: ['..K..', '.KrK.', '.KrK.', 'KrRrK', 'KKKKK'],
  home: ['..K..', '.KyK.', 'KyyyK', 'KyKyK', 'KKKKK'],
  quest: ['..K..', '.KyK.', 'KyiyK', '.KyK.', '..K..'],
  up: ['..K..', '.KcK.', 'KcccK', 'KKKKK', '.....'],
  down: ['.....', 'KKKKK', 'KcccK', '.KcK.', '..K..'],
  station: ['KKKKK', 'KsTsK', 'KTlTK', 'KsTsK', 'KKKKK'],
  stake: ['..K..', '.KiK.', '.KhK.', '.KlK.', '..K..'],
};
// eight arrows for "where" (9×9): N and NE drawn, the rest turned
export const ARROW_N = [
  '....K....',
  '...KiK...',
  '..KihgK..',
  '.KihhggK.',
  'KKKhgKKKK',
  '...KhgK..',
  '...KhgK..',
  '...KggK..',
  '...KKKK..',
];
export const ARROW_NE = [
  '...KKKKKK',
  '....KiihK',
  '.....KhgK',
  '....KhhgK',
  '...KhgKgK',
  '..KhgK.KK',
  '.KhgK....',
  'KhgK.....',
  'KKK......',
];
// the quest waypoint in the world (15×15): a brass diamond, an ember gem
export const WAYPOINT = [
  '.......K.......',
  '......KxK......',
  '.....KxwvK.....',
  '....KxwKvuK....',
  '...KxwKiKvuK...',
  '..KxwKihgKvuK..',
  '.KxwKihhgfKvuK.',
  'KxwKihhggfeKutK',
  '.KvuKhggfeKutK.',
  '..KvuKgfeKutK..',
  '...KvuKeKutK...',
  '....KvuKutK....',
  '.....KutK......',
  '......KtK......',
  '.......K.......',
];
// a little ember spark (5×5) for hot moments (pops, pickups)
export const SPARK = ['..K..', '.KiK.', 'KihgK', '.KgK.', '..K..'];

// a step done: a green tick (9×7)
export const TICK = [
  '.......KK',
  '......KnK',
  '.....KnK.',
  'KK..KnK..',
  'KnKKnK...',
  '.KnnK....',
  '..KK.....',
];

// the reticle (11×11): idle a small cream diamond; on something, four corner brackets close round it
// in the target's colour (Crosshair.js swaps 'c': gold for ore, ember for a creature, ice to use)
export const RETICLE = [
  '...........',
  '...........',
  '...........',
  '.....K.....',
  '....KcK....',
  '...KcccK...',
  '....KcK....',
  '.....K.....',
  '...........',
  '...........',
  '...........',
];
export const RETICLE_ON = [
  'KKKK...KKKK',
  'KccK...KccK',
  'KcKK...KKcK',
  'KK.......KK',
  '.....K.....',
  '....KcK....',
  '.....K.....',
  'KK.......KK',
  'KcKK...KKcK',
  'KccK...KccK',
  'KKKK...KKKK',
];
