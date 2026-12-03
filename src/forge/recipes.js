// What the forge can make, as patterns on the pattern board (wave 22: the board replaces the
// forge's menus). Three rows:
//   smelt  ore (and coal) → ingots        SMELTING (data/weapons.js), the ones you know or can feed
//   tools  the next pick on the ladder     FORGE_PIECES (data/forgePieces.js), its pattern open (way.js)
//   arms   a weapon from a plan you own    WEAPON_TYPES × the metal you pick (best usable first)
// Every pattern runs the same sequence at the stations (src/forge/craft.js): melt in the crucible,
// pour into the mould, hammer on the anvil (not for ingots), quench, and you hold up what you made.
//
// Save data (wave 22): state.data.forgeBest = { [pattern key]: best score } (quick work unlocks once
// a pattern is in it). Old saves are filled in from what they already show (forgeBook()): smelted
// recipes (flag forge.smelted.<id>), weapons in data.weapons, picks owned (data.toolQ).
import { ITEMS } from '../data/items.js';
import { SMELTING, METALS, WEAPON_TYPES, FORGE_MAX_TEMP, gradeFor } from '../data/weapons.js';
import { FORGE_PIECES, pieceOf } from '../data/forgePieces.js';
import { patternOpen, bestTier } from '../data/way.js';
import { smeltStatus, takeInputs, ingotQuality } from './smelt.js';

export const AMBIENT = 20;

/** state.data.forgeBest, made (and filled in from an older save) on first use. */
export function forgeBook(st) {
  const d = st.data;
  if (d.forgeBest && typeof d.forgeBest === 'object') return d.forgeBest;
  const best = {};
  for (const r of SMELTING) if (st.flag('forge.smelted.' + r.id)) best[r.id] = 80;
  for (const w of d.weapons || []) {
    const k = `w.${w.type}.${w.metal}`;
    best[k] = Math.max(best[k] || 0, Math.round(w.score ?? 60));
  }
  for (const [id, p] of Object.entries(FORGE_PIECES)) if (st.owns(p.gives)) best[id] = Math.round(d.toolQ?.[p.gives] ?? 70);
  d.forgeBest = best;
  st.dirty = true;
  return best;
}

/** Status of a forge piece (each one is made once). */
export function partStatus(st, id) {
  const p = pieceOf(id);
  const m = METALS[p.metal];
  const lvl = st.data.forgeLevel || 0, maxT = FORGE_MAX_TEMP[lvl] ?? FORGE_MAX_TEMP[0];
  const ins = [...Object.entries(p.ingots || {}), ...Object.entries(p.extra || {})].map(([iid, n]) => ({ id: iid, n, have: st.count(iid) }));
  const hot = m.work[0] > maxT;
  const done = st.owns(p.gives);
  let why = null;
  if (!done) {
    if (p.pick && !patternOpen(st, id)) why = 'Fill the card on Old Star\'s board';
    else if (hot) why = 'Hearth too cool';
    else if (ins.some((x) => x.have < x.n)) why = 'Not enough';
  }
  return { id, p, m, ins, done, hot, why, ok: !done && !why, maxT };
}

/** The next pick to forge: the lowest rung above the best you own, its pattern open. */
export function nextPick(st) {
  const top = bestTier(st);
  return Object.keys(FORGE_PIECES).find((id) => FORGE_PIECES[id].pick && (ITEMS[id]?.tier || 1) > top && patternOpen(st, id)) || null;
}

/** The melt band of a metal: its smelting recipe's band, else just over its working heat. */
export function meltBand(metal) {
  const m = METALS[metal];
  const r = SMELTING.find((x) => x.out === m.ingot);
  return r ? r.temp.slice() : [m.work[1], m.work[1] + 150];
}

/** Usable metals for a weapon type: [{ id, have, need, ok }], best (most valuable) first. */
export function weaponMetals(st, type) {
  const maxT = FORGE_MAX_TEMP[st.data.forgeLevel || 0];
  const need = WEAPON_TYPES[type].ingots;
  return Object.entries(METALS).filter(([, m]) => st.count(m.ingot) > 0)
    .map(([id, m]) => ({ id, have: st.count(m.ingot), need, ok: st.count(m.ingot) >= need && m.work[0] <= maxT }))
    .sort((a, b) => (b.ok - a.ok) || (ITEMS[METALS[b.id].ingot].value - ITEMS[METALS[a.id].ingot].value));
}

/**
 * All patterns for the board: { smelt: [], tools: [], arms: [] }. Each:
 *   { key, kind: 'smelt'|'piece'|'weapon', out (model key), name, ins: [{id,n,have}], ok, why,
 *     metal, band, strikes, quench (bool), best (score | undefined), recipe | piece | type }
 * sel: { [weapon type]: metal } (the metal picked on the board for each plan).
 */
export function patterns(st, sel = {}) {
  const best = forgeBook(st);
  const out = { smelt: [], tools: [], arms: [] };
  for (const r of SMELTING) {
    const s = smeltStatus(st, r);
    const have = Object.keys(r.inputs).some((id) => st.count(id) > 0);
    if (!s.known && !have) continue;
    const metal = Object.keys(METALS).find((k) => METALS[k].ingot === r.out);
    out.smelt.push({
      key: r.id, kind: 'smelt', out: r.out, name: ITEMS[r.out].name, recipe: r, metal,
      ins: [...Object.entries(r.inputs).map(([id, n]) => ({ id, n, have: st.count(id) })), { id: 'coal', n: r.coal, have: st.count('coal') }],
      ok: s.ok, why: s.ok ? null : (r.forge || 0) > (st.data.forgeLevel || 0) ? 'Hearth too cool' : 'Not enough',
      band: r.temp.slice(), strikes: 0, quench: false, best: best[r.id], batches: s.batches,
    });
  }
  out.smelt.sort((a, b) => (b.ok - a.ok) || (a.best === undefined) - (b.best === undefined));
  out.smelt = out.smelt.slice(0, 6);
  // tools: the first pick (until made) and the next rung of the ladder
  const ids = [];
  if (!st.owns('pick_first')) ids.push('pick_first');
  const nx = nextPick(st);
  if (nx) ids.push(nx);
  else {
    // the next one you can't make yet, shown locked so you know it's there
    const top = bestTier(st);
    const lock = Object.keys(FORGE_PIECES).find((id) => FORGE_PIECES[id].pick && (ITEMS[id]?.tier || 1) > top);
    if (lock && st.owns('pick_first')) ids.push(lock);
  }
  for (const id of ids) {
    const s = partStatus(st, id), p = s.p;
    out.tools.push({
      key: id, kind: 'piece', out: p.gives, name: p.name, piece: p, metal: p.metal, ins: s.ins, ok: s.ok, why: s.why,
      band: meltBand(p.metal), strikes: Math.max(5, Math.min(8, p.strikes)), quench: true, best: best[id],
    });
  }
  // arms: every plan you own, in the metal picked for it
  const maxT = FORGE_MAX_TEMP[st.data.forgeLevel || 0];
  for (const type of Object.keys(WEAPON_TYPES)) {
    if (!st.owns('bp_' + type)) continue;
    const wt = WEAPON_TYPES[type];
    const metals = weaponMetals(st, type);
    const metal = (sel[type] && metals.find((m) => m.id === sel[type])?.id) || metals[0]?.id || 'copper';
    const m = METALS[metal];
    const have = st.count(m.ingot);
    const hot = m.work[0] > maxT;
    out.arms.push({
      key: `w.${type}.${metal}`, kind: 'weapon', out: `w.${type}.${metal}.`, name: `${m.name} ${wt.name}`, type, metal,
      ins: [{ id: m.ingot, n: wt.ingots, have }], ok: have >= wt.ingots && !hot, why: hot ? 'Hearth too cool' : have < wt.ingots ? 'Not enough' : null,
      band: meltBand(metal), strikes: Math.max(5, Math.min(8, 4 + wt.ingots)), quench: true, best: best[`w.${type}.${metal}`], metals,
    });
  }
  out.arms = out.arms.slice(0, 6);
  return out;
}

/** Find one pattern by key (sel as for patterns()). */
export function patternByKey(st, key, sel = {}) {
  const P = patterns(st, sel);
  for (const row of Object.values(P)) { const p = row.find((x) => x.key === key); if (p) return p; }
  // a weapon in a metal other than the row's pick
  if (key.startsWith('w.')) {
    const [, type, metal] = key.split('.');
    if (WEAPON_TYPES[type] && METALS[metal]) return patterns(st, { ...sel, [type]: metal }).arms.find((x) => x.key === key) || null;
  }
  return null;
}

/** Take what a pattern uses (best lots first). Returns { lots: [{id,q,p,n}], matQ, smelt? }. */
export function takeFor(st, pat) {
  if (pat.kind === 'smelt') {
    const t = takeInputs(st, pat.recipe);
    return { smelt: t, lots: [], matQ: Math.round(t.avgQ) };
  }
  const lots = [];
  for (const x of pat.ins) {
    const got = st.removeItem(x.id, x.n);
    if (Array.isArray(got)) for (const l of got) lots.push({ id: x.id, q: l.q, p: l.p, n: 1 });
    else if (got) lots.push({ id: x.id, n: got });
  }
  const qs = lots.filter((l) => typeof l.q === 'number' && ITEMS[l.id]?.cat === 'ingot');
  return { lots, matQ: qs.length ? Math.round(qs.reduce((s, l) => s + l.q, 0) / qs.length) : 80 };
}

/** Put them back (a run left before it was done). */
export function refundFor(st, taken) {
  if (taken.smelt) for (const l of [...taken.smelt.ores, ...taken.smelt.coal]) st.addItem(l.id, { spill: true, q: l.q, p: l.p });
  for (const l of taken.lots) st.addItem(l.id, typeof l.q === 'number' ? { spill: true, q: l.q, p: l.p } : { spill: true, n: l.n });
}

/**
 * Hand over what was made. craft: 0..1 (how well it was worked). Returns
 * { key: model key, score, grade, n, q, weapon? }.
 */
export function giveFor(st, pat, taken, craft, o = {}) {
  const best = forgeBook(st);
  if (pat.kind === 'smelt') {
    const r = pat.recipe;
    const q = ingotQuality(taken.smelt.avgQ, craft);
    st.addItem(r.out, { spill: true, q, n: r.n });
    st.emit?.('act', { type: 'smelt', id: r.out, recipe: r.id, q, quick: !!o.quick });
    st.flag('forge.smelted.' + r.id, true);
    st.learn('smelting');
    if (r.out === 'bronze_ingot' || r.out === 'steel_ingot') st.learn('alloys');
    const score = Math.round(craft * 100);
    best[r.id] = Math.max(best[r.id] || 0, score);
    return { key: r.out, score: q, grade: gradeFor(q), n: r.n, q };
  }
  if (pat.kind === 'piece') {
    const p = pat.piece;
    const score = Math.max(1, Math.min(100, Math.round(100 * craft * (0.85 + 0.15 * taken.matQ / 100))));
    st.data.owned[p.gives] = 1;
    st.data.toolQ = { ...(st.data.toolQ || {}), [p.gives]: score };
    st.equip?.(p.gives);
    for (const [bid, bn] of Object.entries(p.bonus || {})) st.addItem(bid, { n: bn, spill: true });
    st.emit?.('items', { id: p.gives, n: 1 });
    const grade = gradeFor(score);
    st.emit?.('act', { type: 'part', part: pat.key, track: p.track, level: p.level, grade: grade.g, score });
    st.learn('hammering');
    best[pat.key] = Math.max(best[pat.key] || 0, score);
    return { key: p.gives, score, grade, n: 1, q: score };
  }
  const score = Math.max(1, Math.min(100, Math.round(100 * craft)));
  const w = st.addWeapon({ type: pat.type, metal: pat.metal, matQ: taken.matQ, score });
  const grade = gradeFor(score);
  st.emit?.('act', { type: 'forge', weapon: pat.type, metal: pat.metal, grade: grade.g, score });
  st.learn('hammering');
  if (METALS[pat.metal].quench) st.learn('quenching');
  best[pat.key] = Math.max(best[pat.key] || 0, score);
  return { key: pat.out, score, grade, n: 1, q: score, weapon: w };
}
