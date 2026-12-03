// Forgeplate kit art: every piece hand-authored as a pixel map (chars: ./pal.js). Light comes from
// the top left: lit bevels top/left, shadow bottom/right, recesses the other way round. Plates are
// blackened iron with brass corner caps and iron rivets; selection and heat are ember; keys are bone.
// Frames are nine-slice sources: { map, s: [top, right, bottom, left] } slices in art px.
// Pure data (no DOM): node can check the widths (scripts/kit-check: every row the same length).
import { hcat } from './pixmap.js';

// ------------------------------------------------------------------ PLATE (48×48, slices 8)
// a raised iron rim with an engraved groove round a sunk, hammered face; bolted brass corner caps
// with a domed rivet each; an iron rivet every 32 art px along the rim; nicks and glints of wear,
// a scratch and a rust speck on the face (composed from hand-placed stamps: scripts note in UI_THEME)
export const PLATE = { s: [8, 8, 8, 8], map: [
  '..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..',
  '.KxxxxwK44454445444454444444454444444444KxxxxwK.',
  'KxxwwwvK333333342K2333333333333333333233KxxwwwvK',
  'KxwcxvuK33333333KK3333333333333333333333KxwcxvuK',
  'KxwxtuuK11111111111111111111111111111111KxwxtuuK',
  'KwvuuuuK33333333333333333333333333333333KwvuuuuK',
  'KwuuuttK22222222222222222222222222222222KwuuuttK',
  'KKKKKKKK00000000000000000000000000000000KKKKKKKK',
  'K4331320111111111111111111111111111111113321221K',
  'K4331320111111111111111111111111111111113321221K',
  'K4331320111011111111111111111111111111113321221K',
  'K4331320111121111111111111111111101111113321221K',
  'K4331320111111111111110111111111112111113321221K',
  'K4331320111111111111111211111111111111113321221K',
  'K4331320111111111111111111111111111Rq1113321221K',
  'K5431320111111111111111111111111111111113321221K',
  'K42K1320111111111111111111111111111111113321221K',
  'K4KK1320111111111111111111110111111111113321221K',
  'K4331320111111110111111111111211111111113321231K',
  'K4331320111111111211111111111111111111113321221K',
  'K4231320111111111111111111111111111111113321221K',
  'K4331320111111111111111112111111111110113321221K',
  'K4331320111111111111111111211111111111213321221K',
  'K433132011111111111R111111121111111111113321221K',
  'K4331320111111111111111111111111111111113321221K',
  'K4331320111101111111111111111111111111113321221K',
  'K4331320111112111111111111111111111111113321231K',
  'K4231320111111111111111011111111111111113321221K',
  'K4331320111111111111111121111111111111113321221K',
  'K4331320111111111111111111111111111111113321221K',
  'K4331320111111221111111111111111011111113321221K',
  'K4331320111111111111111111111111121111113321431K',
  'K433132011111111111111111111111111111111332132KK',
  'K43313201111111111111111111111111111111133212KKK',
  'K4331320111111111011111111111111111111113321221K',
  'K4331320111111111121111111111111111111113321221K',
  'K4331320111111111111111111101111111111113321221K',
  'K4331320111111111111111111112111111101113321221K',
  'K4331320111111111111111111111111111112113321221K',
  'K4331320111111111111111111111111111111113321221K',
  'KKKKKKKK33333333333333333333333333333333KKKKKKKK',
  'KxxxxwvK33333333333333333333333333333333KxxxxwvK',
  'KxwcxvuK22222222222222222222222222222222KxwcxvuK',
  'KxwxtuuK11111111111111111111111111111111KxwxtuuK',
  'KwvuuuuK22222222222222222222222432222222KwvuuuuK',
  'KwuuuttK2222322222222222222222232K223222KwuuuttK',
  '.KuttttK111111111111111111111111KK111111KuttttK.',
  '..KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK..',
] };

// ------------------------------------------------------------------ CHIP (24×24, slices 6)
// the small plate for HUD readouts: brass corner caps with a rivet, an iron rim with a groove, a
// hammered face
export const CHIP = { s: [6, 6, 6, 6], map: [
  '.KKKKKKKKKKKKKKKKKKKKKK.',
  'KxxxwK444454444344KxxxwK',
  'KxcxvK333333333333KxcxvK',
  'KxxtuK111111111111KxxtuK',
  'KwvuuK222232222222KwvuuK',
  'KKKKKK000000000000KKKKKK',
  'K4312011111111111122021K',
  'K4312010111111112122021K',
  'K4312011211110111222021K',
  'K4312011111111211132021K',
  'K5312011111111111122021K',
  'K4312011110111111122021K',
  'K4312011111211111122021K',
  'K4312011111111101122021K',
  'K4312011111111112122021K',
  'K3312011011111111122021K',
  'K4312011121110111122021K',
  'K4312011111111211122021K',
  'KKKKKK222222222222KKKKKK',
  'KxxxwK222222222222KxxxwK',
  'KxcxvK111111111111KxcxvK',
  'KxxtuK222222322222KxxtuK',
  'KwvuuK111111111111KwvuuK',
  '.KKKKKKKKKKKKKKKKKKKKKK.',
] };

// the money's brass nameplate: a brass rim with iron-capped corners round a dark inset
export const CHIP_BRASS = { s: [6, 6, 6, 6], map: [
  '.KKKKKKKKKKKKKKKKKKKKKK.',
  'K5554KxxxxxxxxxwxxK5554K',
  'K5553KwwwwwwwwwwwwK5553K',
  'K5512KuuuuuuuuuuuuK5512K',
  'K4322KvvvvwvvvvvvvK4322K',
  'KKKKKKttttttttttttKKKKKK',
  'Kxwuvt000000000000vvtvuK',
  'Kxwuvt0K00000000p0vvtvuK',
  'Kxwuvt00p0000K000pvvtvuK',
  'Kxwuvt00000000p000wvtvuK',
  'Kxwuvt000000000000vvtvuK',
  'Kxwuvt0000K0000000vvtvuK',
  'Kxwuvt00000p000000vvtvuK',
  'Kxwuvt000000000K00vvtvuK',
  'Kxwuvt0000000000p0vvtvuK',
  'Kwwuvt00K000000000vvtvuK',
  'Kxwuvt000p000K0000vvtvuK',
  'Kxwuvt00000000p000vvtvuK',
  'KKKKKKvvvvvvvvvvvvKKKKKK',
  'K5554KvvvvvvvvvvvvK5554K',
  'K5553KuuuuuuuuuuuuK5553K',
  'K5512KvvvvvvwvvvvvK5512K',
  'K4322KuuuuuuuuuuuuK4322K',
  '.KKKKKKKKKKKKKKKKKKKKKK.',
] };
// a hot chip (bad news): the rim glows ember, the face stays dark so the words read
export const CHIP_HOT = { s: [6, 6, 6, 6], map: [
  '.KKKKKKKKKKKKKKKKKKKKKK.',
  'KxxxwKiiiiiiiiihiiKxxxwK',
  'KxcxvKhhhhhhhhhhhhKxcxvK',
  'KxxtuKffffffffffffKxxtuK',
  'KwvuuKgggghgggggggKwvuuK',
  'KKKKKKeeeeeeeeeeeeKKKKKK',
  'Kihfge111111111111ggegfK',
  'Kihfge101111111121ggegfK',
  'Kihfge112111101112ggegfK',
  'Kihfge111111112111hgegfK',
  'Kihfge111111111111ggegfK',
  'Kihfge111101111111ggegfK',
  'Kihfge111112111111ggegfK',
  'Kihfge111111111011ggegfK',
  'Kihfge111111111121ggegfK',
  'Khhfge110111111111ggegfK',
  'Kihfge111211101111ggegfK',
  'Kihfge111111112111ggegfK',
  'KKKKKKggggggggggggKKKKKK',
  'KxxxwKggggggggggggKxxxwK',
  'KxcxvKffffffffffffKxcxvK',
  'KxxtuKgggggghgggggKxxtuK',
  'KwvuuKffffffffffffKwvuuK',
  '.KKKKKKKKKKKKKKKKKKKKKK.',
] };
// (old note) the money's engraved brass counter: the chip in brass, its window sunk dark, iron pins

// ------------------------------------------------------------------ SLOT (16×16, slices 4)
// a sunk iron socket: brass pins in the rim's corners, a lit rim, the inner walls shadowed top/left
// and lit bottom/right, a perforated floor
export const SLOT = { s: [4, 4, 4, 4], map: [
  '.KKKKKKKKKKKKKK.',
  'KxvK44444444KxvK',
  'KvtK33333333KvtK',
  'K32PPPPPPPPPP21K',
  'K32P00000000221K',
  'K32P0K000000221K',
  'K32P00p00000221K',
  'K32P00000000221K',
  'K32P00000000221K',
  'K32P00000K00221K',
  'K32P000000p0221K',
  'K32P00000000221K',
  'K32P22222222221K',
  'KxvK22222222KxvK',
  'KvtK11111111KvtK',
  '.KKKKKKKKKKKKKK.',
] };
// the picked slot: the rim glows ember (the floor stays dark so the item reads)
export const HOT = { 5: 'i', 4: 'i', 3: 'h', 2: 'g', 1: 'f', w: 'i', v: 'i', u: 'h', t: 'g' };

// ------------------------------------------------------------------ BUTTON (16×15, slices 4)
// a raised iron key: brass pins in its corners, lit top/left bevel, a hammer dent, a dark front band
export const BTN = { s: [4, 4, 4, 4], map: [
  '.KKKKKKKKKKKKKK.',
  'K45444444444443K',
  'K4xv33333333xv2K',
  'K4vt33333333vt2K',
  'K43333333333332K',
  'K43333333333332K',
  'K43333332333332K',
  'K43333333433332K',
  'K43333333333332K',
  'K4xv33333333xv2K',
  'K4vt33333333vt2K',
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
  'K1wv33333333wv4K',
  'K1vt33333333vt4K',
  'K13333333333334K',
  'K13333332333334K',
  'K13333333433334K',
  'K13333333333334K',
  'K1wv33333333wv4K',
  'K1vt33333333vt4K',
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
// a glass tube in an iron cradle: dark glass with a reflection near its top
export const TROUGH = { s: [3, 3, 3, 3], map: [
  '.KKKKKKKKKK.',
  'K4444444443K',
  'K3KKKKKKKK2K',
  'K3KPPPPPPp1K',
  'K3K0pp00Pp1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3K000000p1K',
  'K3Kppppppp1K',
  'K3KKKKKKKK1K',
  'K2111111111K',
  '.KKKKKKKKKK.',
] };
// a brass ferrule clamping each end of a bar (6×18)
export const FERRULE = [
  '.KKKK.',
  'KxxwvK',
  'KxcwuK',
  'KwwvuK',
  'KKKKKK',
  'KxwvuK',
  'KwvutK',
  'KwvutK',
  'KwvutK',
  'KwvutK',
  'KwvutK',
  'KwvutK',
  'KvuttK',
  'KKKKKK',
  'KwwvuK',
  'KwvutK',
  'KvuttK',
  '.KKKK.',
];
// the money counter's digit window, sunk in the brass (6×6, slices 2)
export const WIN = { s: [2, 2, 2, 2], map: [
  'KKKKKv',
  'KK000w',
  'K0000w',
  'K0000w',
  'K0000w',
  'vwwwwx',
] };
// bar fills: 8 rows tall, tiled across (the groove's floor is 8 art px)
export const FILL = {
  // molten brass (stamina): a glassy specular streak on top, a drifting bubble, a darker bed
  stam: ['wwwwwwww', 'xcccxxxx', 'wwwwwwww', 'vwvvvvvv', 'vvvvvwvv', 'uvvvvvvu', 'uuuuuuuu', 'tuuttuut'],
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
