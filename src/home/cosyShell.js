// Old Star's house: the shell (wave 22). Floors, walls, partitions and the ceiling of the three
// rooms (plan.js, roomSlots.js) as voxels at 1/32 m: coarser than the furniture (1/64 m), finer than
// rock. Walls are half-timbered: a footing of coursed stone, lime plaster between oak posts with a
// brace in every other bay, a top plate under the ceiling; the timber stands a voxel proud of the
// plaster. Floors say which room you're in: the smithy's stone flags (soot by the forge), the
// hearth's red quarry tiles, the bed nook's oak boards. The ceiling is boards on joists, with the
// ragged hole you fell through and a rock throat above it (a grey speck of daylight far up).
//
//   buildShell(open) → { obj (tile units, for the house's decor), boxes (m, collision), holeTop }
import { VoxelGrid, M32, G32, group, mulc, mixc } from '../iso/kit.js';
import { hash2 } from '../iso/surface.js';
import { T, HALL, SHAFT, FRONT, HOLE, DOOR_HW, DOOR_H } from './units.js';
import { ROOMS, DOORS, WALL, CEIL_Y, HOLE_SHAFT, FY } from './plan.js';

const V = 32; // voxels per meter
const vm = (m) => Math.round(m * V);
const SCALE = { scale: 1 / (V * T) };

// ---------------------------------------------------------------- palette (Lamplight Woodcut)
const P = {
  plaster: 0xd9c49c, plasterD: 0xc6ad84, plasterG: 0xb39a74, crack: 0x9c8462,
  oak: 0x6a4428, oakD: 0x4e301c, oakL: 0x82573a, peg: 0x3a2214,
  stone: [0x857a6e, 0x76695e, 0x8f8578], mortar: 0x4e4640,
  flag: [0x6e655c, 0x7b7167, 0x645b53, 0x72685a], flagM: 0x3e3732,
  tile: [0xa8583a, 0x9a4e34, 0xb46446], grout: 0x5e3c2c,
  plank: 0x8a5a32, plankD: 0x5a3a20,
  board: 0x6e4a2c, boardD: 0x4a301c, joist: 0x4e301c,
  rock: [0x4a4248, 0x3e383e, 0x564c4e], root: 0x5a4030,
};

// ---------------------------------------------------------------- walls
/**
 * A wall along its local x (len m), thickness thick m (local z), height h m. holes: [{ u0, u1,
 * top, shape? (u m from the hole's start, y m) → inside }] along x. faces: which faces are seen
 * ('front' z = thick, 'back' z = 0, 'both'). Returns a mesh in tile units with its origin at the
 * wall's start, bottom, back face.
 */
function wallMesh(len, thick, h, holes = [], seed = 1, faces = 'front') {
  const L = vm(len), D = Math.max(3, vm(thick)), H = vm(h);
  const g = new VoxelGrid(L, H, D);
  const FOOT = 10, PLATE = 5;
  // posts: at the ends, round each hole, and every ~1.05 m between
  const posts = [0, L - 4];
  for (const ho of holes) posts.push(vm(ho.u0) - 4, vm(ho.u1));
  posts.sort((a, b) => a - b);
  const all = [];
  for (let i = 0; i < posts.length; i++) {
    all.push(posts[i]);
    const nx = posts[i + 1];
    if (nx === undefined) break;
    const gap = nx - posts[i] - 4;
    const inHole = holes.some((ho) => posts[i] >= vm(ho.u0) - 4 && nx <= vm(ho.u1));
    if (inHole) continue;
    const n = Math.floor(gap / 34);
    for (let k = 1; k <= n; k++) all.push(Math.round(posts[i] + 4 + (gap - 4) * k / (n + 1)));
  }
  const postAt = new Int8Array(L);
  for (const p of all) for (let x = Math.max(0, p); x < Math.min(L, p + 4); x++) postAt[x] = 1;
  // braces: one in every other bay between neighbouring posts (bottom-left to top-right)
  const bays = [];
  const ps = [...new Set(all)].sort((a, b) => a - b);
  for (let i = 0; i < ps.length - 1; i++) {
    const a = ps[i] + 4, b = ps[i + 1];
    if (b - a > 14 && i % 2 === seed % 2 && !holes.some((ho) => a >= vm(ho.u0) - 4 && b <= vm(ho.u1) + 4)) bays.push([a, b]);
  }
  const hole = (x, y) => holes.find((ho) => x >= vm(ho.u0) && x < vm(ho.u1) && (ho.shape ? ho.shape((x + 0.5) / V - ho.u0, (y + 0.5) / V) : y < vm(ho.top)));
  const front = faces === 'front' || faces === 'both', back = faces === 'back' || faces === 'both';
  for (let x = 0; x < L; x++) for (let y = 0; y < H; y++) {
    const ho = hole(x, y);
    if (ho) continue;
    let col, proud = false;
    const lin = holes.find((q) => !q.shape && x >= vm(q.u0) - 4 && x < vm(q.u1) + 4 && y >= vm(q.top) && y < vm(q.top) + 5);
    if (lin) {
      // an oak lintel over a doorway, its pegs showing
      col = y === vm(lin.top) ? P.oakD : (x - vm(lin.u0)) % 19 === 3 && y === vm(lin.top) + 2 ? P.peg : P.oak;
      proud = true;
    } else if (y < FOOT) {
      // coursed stone: rows of 5, blocks 8-15 long, a mortar line round each
      const row = Math.floor(y / 5), off = (row * 7 + seed * 3) % 11;
      const bx = Math.floor((x + off) / 12), seam = y % 5 === 4 || (x + off) % 12 === 0;
      col = seam ? P.mortar : P.stone[Math.floor(hash2(bx, row, seed) * 3)];
      proud = true;
      if (y === FOOT - 1 && !seam) col = mulc(col, 1.08);
    } else if (y >= H - PLATE) {
      col = (y === H - PLATE) ? P.oakD : (x % 23 === 7 ? P.oakD : P.oak);
      proud = true;
    } else if (postAt[x]) {
      const px = all.find((p) => x >= p && x < p + 4) ?? x;
      col = x === px ? P.oakD : x === px + 3 ? P.oakL : ((y + px) % 17 === 0 ? P.oakD : P.oak);
      if ((y === FOOT + 6 || y === H - PLATE - 6) && x === px + 1) col = P.peg; // pegs
      proud = true;
    } else {
      const bay = bays.find(([a, b]) => x >= a && x < b);
      let brace = false;
      if (bay) {
        const [a, b] = bay, t = (x - a) / (b - a), yy = FOOT + t * (H - PLATE - FOOT);
        if (Math.abs(y - yy) < 2.2) brace = true;
      }
      if (brace) { col = Math.abs(y - (FOOT + ((x - bay[0]) / (bay[1] - bay[0])) * (H - PLATE - FOOT)) - 1.5) < 0.8 ? P.oakD : P.oak; proud = true; }
      else {
        // lime plaster: a grimy band low down, a hairline crack now and then
        col = y < FOOT + 5 ? P.plasterD : P.plaster;
        const cx = Math.floor(x / 29), cr = hash2(cx, 3, seed);
        if (cr < 0.3) { const ox = cx * 29 + 6 + Math.floor(cr * 40); if (Math.abs(x - (ox + Math.round(Math.sin(y * 0.4 + cx) * 1.6 + (y - FOOT) * 0.18))) < 0.6 && y > FOOT + 14 && y < FOOT + 30) col = P.crack; }
        if (y >= H - PLATE - 2) col = P.plasterG; // smoke under the plate
      }
    }
    // the plaster sits a voxel back from the timber and the stone (both faces when both are seen)
    const z0 = proud || !back ? 0 : 1, z1 = proud || !front ? D : D - 1;
    for (let z = z0; z < z1; z++) g.set(x, y, z, col);
  }
  return M32(g, [0, 0, 0], SCALE);
}

/** Put a wall mesh running along +x from (x, z) m, its back face (local z = 0) on that line. */
function putWall(parent, mesh, x, z) {
  mesh.position.set(x / T, FY / T, z / T);
  parent.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- floors
function floorMesh() {
  const x0 = HALL.x0 - WALL, z0 = HALL.z0 - WALL;
  const W = vm(HALL.x1 - HALL.x0 + WALL * 2), Dz = vm(HALL.z1 - HALL.z0 + WALL * 2);
  const g = new VoxelGrid(W, 3, Dz);
  const room = (x, z) => ROOMS.find((r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1)?.id || 'smithy';
  for (let iz = 0; iz < Dz; iz++) for (let ix = 0; ix < W; ix++) {
    const x = x0 + (ix + 0.5) / V, z = z0 + (iz + 0.5) / V, id = room(x, z);
    let col;
    if (id === 'bed') {
      // oak boards running along z, 5 voxels wide, staggered butt joints
      const b = Math.floor(ix / 5), joint = (iz + b * 23) % 61 === 0;
      col = ix % 5 === 0 || joint ? P.plankD : mulc(P.plank, 0.9 + Math.floor(hash2(b, Math.floor((iz + b * 23) / 61), 5) * 3) * 0.06);
      if (ix % 5 === 2 && (iz + b * 7) % 19 === 0) col = mulc(P.plank, 0.72); // a nail
    } else if (id === 'kitchen') {
      // red quarry tiles, 5 × 5 with a grout line
      const tx = Math.floor(ix / 5), tz = Math.floor(iz / 5);
      col = ix % 5 === 0 || iz % 5 === 0 ? P.grout : P.tile[Math.floor(hash2(tx, tz, 7) * 3)];
      if (z < -3.35 && x > 3.15 && x < 4.75) col = mulc(col, 0.8); // the hearth's soot
    } else {
      // stone flags: a staggered course of big flags with mortar; soot fanning out from the forge
      const row = Math.floor(iz / 11), off = (row * 13) % 17;
      const fx = Math.floor((ix + off) / 15);
      const seam = iz % 11 === 0 || (ix + off) % 15 === 0;
      col = seam ? P.flagM : P.flag[Math.floor(hash2(fx, row, 9) * 4)];
      const fd = Math.hypot(x - 6.45, (z + 3.7) * 1.4);
      if (!seam && fd < 1.0) col = mixc(col, 0x3a302c, 0.45 * (1 - fd));
    }
    for (let y = 0; y < 3; y++) g.set(ix, y, iz, y === 2 ? col : P.flagM);
  }
  const m = M32(g, [0, 0, 0], SCALE);
  m.position.set(x0 / T, (FY - 3 / V) / T, z0 / T);
  return m;
}

// ---------------------------------------------------------------- the ceiling
function ceilingMesh() {
  const x0 = HALL.x0 - WALL, z0 = HALL.z0 - WALL;
  const W = vm(HALL.x1 - HALL.x0 + WALL * 2), Dz = vm(HALL.z1 - HALL.z0 + WALL * 2), H = 8;
  const g = new VoxelGrid(W, H, Dz);
  const hx = (HOLE.x - x0) * V, hz = (HOLE.z - z0) * V, hr = HOLE.r * V;
  for (let iz = 0; iz < Dz; iz++) for (let ix = 0; ix < W; ix++) {
    // the hole: ragged, board ends snapped off round it
    const a = Math.atan2(iz + 0.5 - hz, ix + 0.5 - hx), d = Math.hypot(ix + 0.5 - hx, iz + 0.5 - hz);
    const rag = hr + 1.6 * Math.sin(a * 5 + 1) + 1.2 * Math.sin(a * 11);
    const inHole = d < rag;
    // boards along x, 5 wide (z), seams darker, butt joints staggered
    const b = Math.floor(iz / 5), joint = (ix + b * 29) % 53 === 0;
    if (!inHole) {
      const col = iz % 5 === 0 || joint ? P.boardD : mulc(P.board, 0.92 + Math.floor(hash2(b, 1, 3) * 3) * 0.05);
      g.set(ix, H - 1, iz, col); g.set(ix, H - 2, iz, col);
      // a snapped board end hanging down at the hole's rim
      if (d < rag + 1.5 && (Math.floor(a * 3) % 2 === 0)) g.set(ix, H - 3, iz, P.boardD);
    }
    // joists along z every 28 voxels (x), 3 wide, 5 deep under the boards
    const jx = (ix + 6) % 28;
    if (jx < 3 && !(inHole && d < rag - 2)) for (let y = H - 7; y < H - 2; y++) g.set(ix, y, iz, jx === 0 ? P.oakD : y === H - 7 ? P.oakD : P.joist);
  }
  const m = M32(g, [0, 0, 0], SCALE);
  m.position.set(x0 / T, (CEIL_Y - (H - 2) / V) / T, z0 / T);
  return m;
}

/** The rock throat over the hole: a rough tube of dark rock up to a grey speck of daylight. */
function holeThroat() {
  const R = vm(HOLE.r + 0.2), H = vm(HOLE_SHAFT.top - CEIL_Y);
  const S = R * 2 + 2;
  const g = new VoxelGrid(S, H, S), gl = new VoxelGrid(S, H, S);
  const c = S / 2;
  for (let y = 0; y < H; y++) {
    const r0 = HOLE.r * V * (1 - 0.35 * (y / H)) + 1.2 * Math.sin(y * 0.5);
    for (let iz = 0; iz < S; iz++) for (let ix = 0; ix < S; ix++) {
      const a = Math.atan2(iz + 0.5 - c, ix + 0.5 - c), d = Math.hypot(ix + 0.5 - c, iz + 0.5 - c);
      const rr = r0 + 1.4 * Math.sin(a * 4 + y * 0.3);
      if (d >= rr && d < rr + 3) g.set(ix, y, iz, hash2(ix >> 1, y >> 1, iz) < 0.12 ? P.root : P.rock[Math.floor(hash2(Math.floor(a * 3), y >> 2, 4) * 3)]);
    }
  }
  for (let iz = 0; iz < S; iz++) for (let ix = 0; ix < S; ix++) {
    const d = Math.hypot(ix + 0.5 - c, iz + 0.5 - c);
    if (d < HOLE.r * V * 0.4) gl.set(ix, H - 1, iz, d < 2.2 ? 0xf0f4f4 : d < 3.6 ? 0xc0ccd0 : 0x8a969c);
  }
  const rock = M32(g, [c, 0, c], SCALE), glow = G32(gl, [c, 0, c], SCALE);
  glow.material = glow.material.clone();
  glow.material.fog = false;
  const obj = group(rock, glow);
  obj.position.set(HOLE.x / T, CEIL_Y / T, HOLE.z / T);
  return obj;
}

// ---------------------------------------------------------------- it all
/** The front door's arch (u m from the hole's start, y m): the stone arch of props.js townDoor, a voxel round. */
function frontArch(u, y) {
  const hw = DOOR_HW, R = hw + 8 / 64, base = DOOR_H - hw, du = u - R;
  if (y < base) return Math.abs(du) <= R;
  return du * du + (y - base) ** 2 <= R * R;
}
const ARCH_R = DOOR_HW + 8 / 64;

/** The house's floors, walls and ceiling: { obj (tile units), boxes (m), holeTop }. */
export function buildShell() {
  const obj = group();
  const H = CEIL_Y - FY + 0.02, t = WALL;
  const { x0, x1, z0, z1 } = HALL;
  const boxes = [];
  obj.add(floorMesh(), ceilingMesh(), holeThroat());
  // the north wall (its back on the rock, the room on its +z face)
  putWall(obj, wallMesh(x1 - x0 + 2 * t, t, H, [], 1), x0 - t, z0 - t);
  boxes.push([x0 - 1, FY - 0.5, z0 - 1, x1 + 1, FY + 3, z0]);
  // the south wall, the front door in it (its face toward the room is its back: built at z1, facing -z)
  const fu = FRONT.x - ARCH_R - (x0 - t);
  const south = wallMesh(x1 - x0 + 2 * t, t, H, [{ u0: fu, u1: fu + ARCH_R * 2, shape: frontArch }], 2, 'back');
  putWall(obj, south, x0 - t, z1);
  boxes.push([x0 - 1, FY - 0.5, z1, x1 + 1, FY + 3, z1 + 1]);
  // the west wall (built from the south end: local +x runs north, its front face toward the room)
  const west = wallMesh(z1 - z0 + 2 * t, t, H, [], 3, 'front');
  west.rotation.y = Math.PI / 2; // local +x → world -z, local +z → world +x
  west.position.set((x0 - t) / T, FY / T, (z1 + t) / T);
  obj.add(west);
  boxes.push([x0 - 1, FY - 0.5, z0 - 1, x0, FY + 3, z1 + 1]);
  // the east wall, the lift's portal in it
  const pu0 = SHAFT.z0 - (z0 - t), pu1 = SHAFT.z1 - (z0 - t);
  const east = wallMesh(z1 - z0 + 2 * t, t, H, [{ u0: pu0, u1: pu1, top: SHAFT.h + 0.02 }], 4, 'front');
  east.rotation.y = -Math.PI / 2; // local +x → world +z, local +z → world -x (its front face at x1)
  east.position.set((x1 + t) / T, FY / T, (z0 - t) / T);
  obj.add(east);
  boxes.push([x1, FY - 0.5, z0 - 1, x1 + 1, FY + 3, SHAFT.z0], [x1, FY - 0.5, SHAFT.z1, x1 + 1, FY + 3, z1 + 1], [x1, FY + SHAFT.h, SHAFT.z0, x1 + 1, FY + 3, SHAFT.z1]);
  // the partition down x = 4.9 (both faces seen), its two doorways
  const px = 4.9, holes = DOORS.filter((d) => d.axis === 'x' && Math.abs(d.at - px) < 0.01).map((d) => ({ u0: d.a - z0, u1: d.b - z0, top: d.h }));
  const part = wallMesh(z1 - z0, t, H, holes, 5, 'both');
  part.rotation.y = -Math.PI / 2;
  part.position.set((px + t / 2) / T, FY / T, z0 / T);
  obj.add(part);
  let za = z0;
  for (const ho of [...holes].sort((a, b) => a.u0 - b.u0)) {
    boxes.push([px - t / 2, FY - 0.5, za, px + t / 2, FY + 3, z0 + ho.u0]);
    boxes.push([px - t / 2, FY + ho.top, z0 + ho.u0, px + t / 2, FY + 3, z0 + ho.u1]);
    za = z0 + ho.u1;
  }
  boxes.push([px - t / 2, FY - 0.5, za, px + t / 2, FY + 3, z1]);
  // the wall between the hearth and the bed nook (z = -2.4, x 3.0..4.9)
  const pz = -2.4;
  const cross = wallMesh(px - t / 2 - x0, t, H, [], 6, 'both');
  cross.position.set(x0 / T, FY / T, (pz - t / 2) / T);
  obj.add(cross);
  boxes.push([x0 - 0.1, FY - 0.5, pz - t / 2, px, FY + 3, pz + t / 2]);
  return { obj, boxes, holeTop: { x: HOLE.x, y: HOLE_SHAFT.top, z: HOLE.z } };
}
