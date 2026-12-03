// Forgeplate voxel hero pieces: small voxel models for the HUD's focal objects, rendered once through
// the game's shared renderer (src/ui/iconRender.js renderObject: flat-shaded, no gloss, palette-
// snapped, hard plum outline, crisp at the exact size shown). Their voxel layers are hand-authored
// maps like the 2D art; code only stacks them.
//   coinStack(px) → data URL | null   the money's stack of gold (null until the renderer is up)
//   whenReady(fn)                     call fn once the renderer can draw them
import { VoxelGrid, voxelMesh } from '../../gfx/Voxel.js';
import { renderObject } from '../iconRender.js';

// one coin seen from above (9×9): brass rim, gold face, a stamped ring, a lit edge top-left
const COIN_TOP = [
  '...rrrrr...',
  '.rrhhhffrr.',
  '.rhheeeffr.',
  'rhheffhefer',
  'rhefhhffeer',
  'rhefhfffeer',
  'rffeffffeer',
  'rfffeeeeeer',
  '.rfffffeer.',
  '.rrffeeerr.',
  '...rrrrr...',
];
const COL = { r: 0xc8962a, f: 0xecc650, h: 0xf8e49a, e: 0xd8a838, s: 0x8e6a24 };
// the stack: [dx, dz] per coin from the bottom up (a hand-set lean), then a short stack beside it
const MAIN = [[0, 0], [1, 0], [0, 1], [1, 1], [0, 0], [-1, 1], [0, 1], [1, 0], [0, 0]];
const BACK = [[11, 3], [12, 2], [11, 3], [11, 2]];

function stackGrid() {
  const g = new VoxelGrid(30, 12, 20);
  const lay = (dx, dz, y) => {
    for (let z = 0; z < 11; z++) for (let x = 0; x < 11; x++) {
      const ch = COIN_TOP[z][x];
      if (ch === '.') continue;
      // the coin's edge (its 1-voxel side) reads darker than its face: the mesher shades the sides
      g.set(4 + x + dx, y, 6 + z + dz, COL[ch]);
    }
  };
  MAIN.forEach(([dx, dz], y) => lay(dx, dz, y));
  BACK.forEach(([dx, dz], y) => lay(dx, dz, y));
  return g;
}

const urls = new Map();
export function coinStack(px) {
  px = Math.round(px);
  if (urls.has(px)) return urls.get(px);
  try {
    const mesh = voxelMesh(stackGrid(), { kind: 'lambert', outline: false });
    const cv = renderObject(mesh, px, { yaw: 0.5, pitch: 0.36 });
    mesh.geometry.dispose();
    if (!cv) return null;
    const u = cv.toDataURL('image/png');
    urls.set(px, u);
    return u;
  } catch (e) { console.warn('kit vox', e); return null; }
}

/** fn() once the shared renderer exists (polled, cheap). */
export function whenReady(fn) {
  const ok = () => typeof window !== 'undefined' && window.__game?.engine?.renderer;
  if (ok()) { fn(); return; }
  const t = setInterval(() => { if (ok()) { clearInterval(t); fn(); } }, 400);
}
