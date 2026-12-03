// Smelting rules (wave 22: the smelting itself is played at the stations, src/forge/craft.js):
// what a recipe needs, taking and returning its inputs, the ingot's quality, quick batches.
import { METALS, FORGE_MAX_TEMP } from '../data/weapons.js';
import { ITEMS } from '../data/items.js';

const QUICK_ACC = 0.8;

/** Availability of a smelting recipe for the current save. */
export function smeltStatus(st, r) {
  const lvl = st.data.forgeLevel || 0;
  const known = Object.keys(r.inputs).every((id) => st.known('mineral', id) || st.count(id) > 0) || st.count(r.out) > 0;
  let why = null;
  if ((r.forge || 0) > lvl) why = r.forge === 1 ? 'Too hot for this hearth: needs the Double Bellows plans from Inkwell Plans.' : 'Too hot for this hearth: needs the Magma Hearth plans from Inkwell Plans.';
  else {
    for (const [id, n] of Object.entries(r.inputs)) {
      if (st.count(id) < n) { why = `Need ${n} ${known ? ITEMS[id].name : 'unknown ore'}.`; break; }
    }
    if (!why && st.count('coal') < r.coal) why = `Need ${r.coal} coal.`;
  }
  let batches = Math.floor(st.count('coal') / r.coal);
  for (const [id, n] of Object.entries(r.inputs)) batches = Math.min(batches, Math.floor(st.count(id) / n));
  return { ok: !why, why, known, batches: Math.max(0, Math.min(99, batches)), learned: !!st.flag('forge.smelted.' + r.id) };
}

/** Remove one batch of inputs (best-quality ore lots first) and its coal. */
export function takeInputs(st, r) {
  const ores = [];
  for (const [id, n] of Object.entries(r.inputs)) {
    const lots = st.lotsOf(id).slice().sort((a, b) => b.q - a.q).slice(0, n);
    for (const l of lots) { const got = st.removeLot(l.uid); if (got) ores.push(got); }
  }
  const c = st.removeItem('coal', r.coal);
  const coal = Array.isArray(c) ? c : [];
  const avgQ = ores.length ? ores.reduce((s, l) => s + l.q, 0) / ores.length : 100;
  return { ores, coal, avgQ };
}

export function refundInputs(st, taken) {
  for (const l of [...taken.ores, ...taken.coal]) st.addItem(l.id, { spill: true, q: l.q, p: l.p });
}

export function ingotQuality(avgQ, acc) {
  return Math.max(1, Math.round(avgQ * (0.7 + 0.3 * acc)));
}

function learnFor(st, r) {
  st.learn('smelting');
  if (r.out === 'bronze_ingot' || r.out === 'steel_ingot') st.learn('alloys');
}

/** Resolve n batches instantly at a steady 80% accuracy. Returns {count, avgQ} or null. */
export function quickSmelt(st, r, n) {
  let count = 0, qsum = 0;
  for (let i = 0; i < n; i++) {
    if (!smeltStatus(st, r).ok) break;
    const t = takeInputs(st, r);
    const q = ingotQuality(t.avgQ, QUICK_ACC);
    st.addItem(r.out, { spill: true, q, n: r.n });
    st.emit?.('act', { type: 'smelt', id: r.out, recipe: r.id, q, quick: true });
    count += r.n; qsum += q * r.n;
  }
  if (!count) return null;
  learnFor(st, r);
  return { count, avgQ: Math.round(qsum / count) };
}
