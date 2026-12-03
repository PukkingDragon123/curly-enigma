// Forgeplate motion: quick and bouncy, like a hammer on hot iron. Everything snaps (80–280 ms),
// overshoots once and settles; moves land on whole art pixels where they rest. WAAPI only (no
// layout thrash), safe to call on anything, every call cancels the last one of its kind.
//   pop(el, k)        appear: squashed small → stretched past → settled (k: extra size, 0.18)
//   press(el)         a press: squash down, spring back
//   bump(el)          a value changed: a quick swell
//   shake(el, px)     no / full / hurt: a short sideways judder
//   drop(el, from)    land from above with a bounce (from: art px, default 10)
//   out(el) → Promise leave: a little lift and shrink
//   sparks(el, n)     ember sparks (tiny voxel squares) thrown off an element
//   countUp(node, from, to, ms, fmt)  a number rolling to its value
const go = (node, kf, o, tag) => {
  if (!node?.animate) return null;
  try {
    if (tag) { node[tag]?.cancel?.(); }
    const a = node.animate(kf, o);
    if (tag) node[tag] = a;
    return a;
  } catch { return null; }
};
const AP = () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--px')) || 4) / 2;

export function pop(node, k = 0.18) {
  return go(node, [
    { transform: 'scale(.55, .45)', opacity: 0 },
    { transform: `scale(${1 + k}, ${1 - k * 0.6})`, opacity: 1, offset: 0.45 },
    { transform: `scale(${1 - k * 0.35}, ${1 + k * 0.4})`, offset: 0.72 },
    { transform: 'scale(1, 1)' },
  ], { duration: 260, easing: 'cubic-bezier(.2, .9, .3, 1)' }, '_kPop');
}
export function press(node) {
  return go(node, [
    { transform: 'scale(1, 1)' }, { transform: 'scale(1.06, .88)', offset: 0.3 }, { transform: 'scale(.98, 1.04)', offset: 0.7 }, { transform: 'scale(1, 1)' },
  ], { duration: 180, easing: 'ease-out' }, '_kPress');
}
export function bump(node, k = 0.22) {
  return go(node, [{ transform: 'scale(1)' }, { transform: `scale(${1 + k})`, offset: 0.35 }, { transform: 'scale(.97)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' }, '_kBump');
}
export function shake(node, px = 3) {
  const a = AP() * px;
  return go(node, [0, -a, a, -a * 0.6, a * 0.4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 260, easing: 'steps(6, end)' }, '_kShake');
}
export function drop(node, from = 10) {
  const a = AP() * from;
  return go(node, [
    { transform: `translateY(${-a}px) scale(.9, 1.1)`, opacity: 0 },
    { transform: 'translateY(0) scale(1.08, .9)', opacity: 1, offset: 0.55 },
    { transform: `translateY(${-AP() * 2}px) scale(.98, 1.03)`, offset: 0.78 },
    { transform: 'translateY(0) scale(1, 1)' },
  ], { duration: 300, easing: 'cubic-bezier(.4, 0, .6, 1)' }, '_kDrop');
}
export function out(node) {
  const a = go(node, [{ transform: 'none', opacity: 1 }, { transform: `translateY(${-AP() * 4}px) scale(.85)`, opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' }, '_kOut');
  return a?.finished?.catch(() => {}) ?? Promise.resolve();
}
export function sparks(node, n = 5) {
  if (!node?.getBoundingClientRect || !document.body) return;
  const r = node.getBoundingClientRect(), ap = AP();
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'k-spark';
    const x = r.left + r.width * (0.2 + Math.random() * 0.6), y = r.top + r.height * 0.3;
    s.style.cssText = `left:${Math.round(x)}px;top:${Math.round(y)}px`;
    document.body.append(s);
    const dx = (Math.random() * 2 - 1) * ap * 14, dy = -ap * (8 + Math.random() * 10);
    const a = go(s, [
      { transform: 'translate(0, 0)', opacity: 1 },
      { transform: `translate(${dx * 0.6}px, ${dy}px)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy * 0.4 + ap * 10}px)`, opacity: 0 },
    ], { duration: 420 + Math.random() * 200, easing: 'cubic-bezier(.2, .6, .5, 1)' });
    if (a) a.onfinish = () => s.remove(); else s.remove();
  }
}
export function countUp(node, from, to, ms = 420, fmt = (v) => String(Math.round(v))) {
  if (!node) return;
  cancelAnimationFrame(node._kCount);
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / ms), e = 1 - (1 - t) ** 3;
    node.textContent = fmt(from + (to - from) * e);
    if (t < 1) node._kCount = requestAnimationFrame(step);
  };
  node._kCount = requestAnimationFrame(step);
}
