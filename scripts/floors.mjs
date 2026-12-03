// The mine's floors, played headless (wave 22): a fresh save past the lessons rides the lift to the
// mine entrance (floor 1) and clears floors 1 to 5: on each it mines ore out of a pocket with the
// pick, smashes the pots and crates, opens the chests, digs into the nook when there is one, wakes
// and beats the den, digs the way down clear when it's covered and climbs down. Floor 5 is a
// checkpoint: the lift has to stop there afterwards. Shots go to shots/wave22/mine.
// Usage: node scripts/floors.mjs [outDir] [lastFloor]
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { chromePath } from './chrome.mjs';
import { mkdirSync } from 'node:fs';

const outDir = process.argv[2] || 'shots/wave22/mine';
const LAST = +(process.argv[3] || 5);
mkdirSync(outDir, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error', clearScreen: false });
await server.listen();
const port = server.httpServer.address().port;
const browser = await chromium.launch({ executablePath: chromePath(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const [VW, VH] = (process.env.SIZE || '1280x720').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, a) => page.evaluate(fn, a);
const shot = (n) => page.screenshot({ path: `${outDir}/${n}.png`, timeout: 120000 });
const scene = () => ev(() => window.__game?.sceneName);
const settle = async (name) => { for (let i = 0; i < 160; i++) { await wait(250); if ((await scene()) === name && !(await ev(() => window.__game.transitioning))) break; } await wait(1200); };
let failed = 0;
const step = async (label, fn) => {
  const n = errors.length;
  const t0 = Date.now();
  try { await fn(); } catch (e) { errors.push(`[${label}] ${e.message}`); }
  const bad = errors.length > n;
  if (bad) failed++;
  console.log(`${bad ? '✗' : '✓'} ${label} (${((Date.now() - t0) / 1000).toFixed(0)} s)${bad ? '\n   ' + errors.slice(n).join('\n   ') : ''}`);
};
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
// run the scene n frames of 1/30 s (headless frames are slow: drive it directly)
const run = (n, keep = true) => ev(([k, keep]) => { const s = window.__game.scene; for (let i = 0; i < k; i++) { if (keep) window.__game.state.data.energy = 100; s.update(1 / 30); } }, [n, keep]);

await page.goto(`http://127.0.0.1:${port}/?fresh=1&scene=home&bag=48`);
for (let i = 0; i < 120; i++) { await wait(500); if ((await scene()) === 'home' && (await ev(() => !!window.__game.scene?.debug && !window.__game.transitioning))) break; }

await step('past the lessons: ride the lift to the mine', async () => {
  await ev(() => {
    const g = window.__game, st = g.state;
    st.data.owned.pick_first = 1; st.equip('pick_first');
    g.scene.debug.lesson('done'); g.quests.debug.complete('lessons');
    st.flag('prologue', true); st.flag('escaped', true);
  });
  const dests = await ev(() => import('/src/fps/lifts.js').then((m) => m.liftDestinations(window.__game.state).map((d) => d.id)));
  expect(dests.includes('L0') && !dests.some((d) => /^L[1-6]|^s\d/.test(d)), 'the lift lists the old caves: ' + dests.join(','));
  await ev(() => import('/src/fps/lifts.js').then((m) => m.rideTo(window.__game, 'L0')));
  await settle('deep');
  const f = await ev(() => window.__game.scene.floor?.debug.info());
  expect(f && f.n === 1, 'not on floor 1: ' + JSON.stringify(f));
});

const stats = [];
for (let n = 1; n <= LAST; n++) {
  const tag = String(n).padStart(2, '0');
  await step(`floor ${n}: arrive`, async () => {
    const r = await ev(() => { const s = window.__game.scene; return { n: s.floorN, info: s.floor.debug.info(), pos: s.player.pos.toArray().map((v) => +v.toFixed(1)), fl: s.world.plan.floor.y }; });
    expect(r.n === n, `on floor ${r.n}, wanted ${n}`);
    // standing on ground, not in rock
    expect(r.pos[1] > r.fl - 0.6 && r.pos[1] < r.fl + 1.5, 'arrived off the floor: ' + JSON.stringify(r));
    await run(40);
    await shot(`f${tag}-a-arrive`);
  });
  await step(`floor ${n}: mine ore out of a pocket`, async () => {
    const r = await ev(async () => {
      const g = window.__game, s = g.scene, w = s.world, pl = s.player, st = g.state;
      // a full pack: leave the cheapest ore behind, as a player would (the lift home is at floor 5)
      const L = st.bagLoad(), carry = L.carry || L.cap || 15;
      if (L.kg > carry * 1.4) for (const id of ['coal', 'tin_ore', 'copper_ore', 'iron_ore', 'fossil']) { if (st.bagLoad().kg <= carry * 0.8) break; const c = st.count(id); if (c) st.removeItem(id, c); }
      const ores0 = st.data.stats.ores;
      const tier = st.equipped('pick')?.tier || 1;
      for (const a of w.plan.areas) {
        for (let i = 0; i < a.deposits.length; i++) {
          // the world's record of the nugget (made when its chunk was built)
          const d0 = a.deposits[i];
          await s.terrain.warmAsync(d0.x, d0.y, d0.z, 2);
          const d = w.depositsNear(d0.x, d0.y, d0.z, 0.4).find((q) => q.id === `a${a.id}_${i}`);
          if (!d || w.depState(d).taken) continue;
          // stand a step in front of the nugget, on the room's side of the wall
          const R = w.plan.floor.rooms.reduce((b, q) => (Math.hypot(q.x - d.x, q.z - d.z) < Math.hypot(b.x - d.x, b.z - d.z) ? q : b));
          const ux = R.x - d.x, uz = R.z - d.z, ul = Math.hypot(ux, uz) || 1;
          let x = d.x + ux / ul * 0.9, z = d.z + uz / ul * 0.9;
          await s.terrain.warmAsync(x, R.y + 1, z, 2);
          let y = R.y + 1.4;
          for (let k = 0; k < 40 && !w.solidAt(x, y - 0.05, z); k++) y -= 0.1;
          if (w.solidAt(x, y + 0.5, z)) continue;
          pl.pos.set(x, y + 0.02, z); pl.vel.set(0, 0, 0);
          const aim = () => { const e = pl.eye(); const dx = d.x - e.x, dy = d.y - e.y, dz = d.z - e.z; pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
          let blows = 0;
          for (let i = 0; i < 40 && !w.depState(d).taken; i++) {
            aim(); s.updateTarget(); st.data.energy = 100;
            s.strike(); blows++;
            for (let k = 0; k < 4; k++) s.update(1 / 30);
          }
          if (!w.depState(d).taken) continue;
          return { ok: true, item: d.item, blows, ores0, tier };
        }
      }
      return { ok: false };
    });
    expect(r.ok, 'no ore came out of any pocket');
    await run(4);
    await shot(`f${tag}-b-ore-pop`);
    const got = await ev((o) => { const s = window.__game.scene; for (let k = 0; k < 60; k++) s.update(1 / 30); return window.__game.state.data.stats.ores - o; }, r.ores0);
    expect(got > 0, 'the ore never reached the pack');
    await shot(`f${tag}-c-pickup-feed`);
    stats.push({ n, ore: r.item, blows: r.blows });
  });
  await step(`floor ${n}: pots, crates and chests pay out`, async () => {
    const g0 = await ev(() => window.__game.state.data.gold);
    // look at a pot and smash it with the pick (the real path), then the rest by hook
    const hit = await ev(async () => {
      const s = window.__game.scene, F = s.floor, it = F.items.find((i) => i.alive && (i.kind === 'pot' || i.kind === 'crate'));
      if (!it) return 'none';
      const pl = s.player, ang = Math.random() * 6.28;
      let x = it.x + Math.cos(ang) * 1.1, z = it.z + Math.sin(ang) * 1.1;
      for (let k = 0; k < 8 && s.world.solidAt(x, it.y + 0.5, z); k++) { const a = ang + k * 0.8; x = it.x + Math.cos(a) * 1.1; z = it.z + Math.sin(a) * 1.1; }
      s.debug.teleport(x, it.y + 0.02, z);
      await s.terrain.warmAsync(x, it.y + 0.5, z, 2);
      const e = pl.eye(); const dx = it.x - e.x, dy = it.y + 0.25 - e.y, dz = it.z - e.z;
      pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      for (let k = 0; k < 6; k++) { s.updateTarget(); window.__game.state.data.energy = 100; s.strike(); for (let j = 0; j < 3; j++) s.update(1 / 30); if (!it.alive) break; }
      return it.alive ? 'stood' : it.kind;
    });
    expect(hit !== 'stood', 'a pot took six blows and stood');
    await run(6);
    await shot(`f${tag}-d-pot-smash`);
    const r = await ev(() => { const d = window.__game.scene.floor.debug; return { smashed: d.smashAll(), opened: d.openAll() }; });
    await run(70);
    const after = await ev(() => ({ gold: window.__game.state.data.gold, pops: window.__game.scene.floor.pops }));
    expect(after.pops > 0, 'nothing popped out: ' + JSON.stringify(r));
    if (stats.length) stats[stats.length - 1].gold = after.gold - g0;
  });
  await step(`floor ${n}: the nook behind the rubble`, async () => {
    const has = await ev(() => !!window.__game.scene.world.plan.floor.secretPlug);
    if (!has) return;
    await ev(async () => { const s = window.__game.scene, p = s.floor.debug.go('nook', { dz: 1.5 }); if (p) await s.terrain.warmAsync(p.x, p.y + 0.5, p.z, 2); });
    await run(20);
    await ev(() => window.__game.scene.floor.debug.digPlug());
    await run(30);
    await shot(`f${tag}-e-nook`);
  });
  await step(`floor ${n}: the den wakes, and goes down`, async () => {
    const has = await ev(() => !!window.__game.scene.floor.den);
    if (!has) return;
    await ev(async () => { const s = window.__game.scene, p = s.floor.debug.go('den', { dz: 3.2, pitch: -0.1 }); await s.terrain.warmAsync(p.x, p.y + 0.5, p.z, 2); });
    await run(45);
    const d = await ev(() => window.__game.scene.floor.debug.info().den);
    expect(d.spawned, 'the den never woke: ' + JSON.stringify(d));
    await shot(`f${tag}-f-den`);
    // fight one with the pick for real, then put the rest down
    await ev(() => {
      const s = window.__game.scene, en = s.enemies, F = s.floor, pl = s.player;
      const e = F.den.members.find((m) => m.alive);
      for (let i = 0; e && e.alive && i < 30; i++) { en.debug.look?.(e); window.__game.state.data.energy = 100; window.__game.state.data.injury = 0; en.debug.hit?.(e, 3); for (let k = 0; k < 6; k++) s.update(1 / 30); }
      void pl;
    });
    await ev(() => window.__game.scene.floor.debug.clearDen());
    await run(60);
    const c = await ev(() => window.__game.scene.floor.debug.info().den);
    expect(c.cleared, 'the den was not cleared: ' + JSON.stringify(c));
    await shot(`f${tag}-g-den-cleared`);
  });
  if (n === LAST) break;
  await step(`floor ${n}: the way down`, async () => {
    await ev(async () => { const s = window.__game.scene, p = s.floor.debug.go('exit', { dx: 0.4, dz: 2.7, pitch: -0.3 }); await s.terrain.warmAsync(p.x, p.y + 0.5, p.z, 2); });
    await run(30);
    await shot(`f${tag}-h-exit`);
    const cover = await ev(() => window.__game.scene.floor.debug.info().cover);
    if (cover) { await ev(() => window.__game.scene.floor.debug.digCover()); await run(10); }
    // walk into the hole
    await ev(() => {
      const g = window.__game, s = g.scene, X = s.world.plan.floor.exit, pl = s.player;
      pl.yaw = Math.atan2(-(X.x - pl.pos.x), -(X.z - pl.pos.z)); pl.pitch = 0;
      g.input.down.add('KeyW');
      for (let k = 0; k < 120 && !s.leaving; k++) { g.state.data.energy = 100; s.update(1 / 30); }
      g.input.down.delete('KeyW');
      if (!s.leaving) s.floor.debug.descend(); // (stuck on the lip: the ladder)
    });
    await settle('deep');
    const m = await ev(() => window.__game.scene.floorN);
    expect(m === n + 1, `did not get down to floor ${n + 1}: ${m}`);
  });
}

await step('floor 5 is a checkpoint: the lift stops there', async () => {
  const r = await ev(() => import('/src/fps/lifts.js').then((m) => ({ dests: m.liftDestinations(window.__game.state).map((d) => d.id), lifts: window.__game.scene.world.plan.lifts.map((l) => l.id), mine: window.__game.state.data.mine })));
  expect(r.dests.includes('F5'), 'no stop at floor 5: ' + JSON.stringify(r));
  expect(r.lifts.includes('F5'), 'floor 5 has no lift: ' + JSON.stringify(r));
  // stand at the lift and ring it: the panel of the layers lists floor 5
  await ev(() => { const s = window.__game.scene, L = s.world.plan.lifts[0]; s.debug.teleport(L.x, L.y + 0.02, L.z + 0.6, 0, -0.1); s.updateTarget(); s.interact(); });
  await wait(2500);
  await shot('f05-i-lift-panel');
  await ev(() => window.__game.ui.closeAllPanels());
  // ride home, then back down to floor 5 by the lift
  await ev(() => import('/src/fps/lifts.js').then((m) => m.rideTo(window.__game, 'home')));
  await settle('home');
  await ev(() => import('/src/fps/lifts.js').then((m) => m.rideTo(window.__game, 'F5')));
  await settle('deep');
  const back = await ev(() => window.__game.scene.floorN);
  expect(back === 5, 'the lift did not bring me back to floor 5: ' + back);
  await run(30);
  await shot('f05-j-back-by-lift');
});

console.log(JSON.stringify(stats));
console.log(errors.length ? `${failed} step(s) failed, ${errors.length} error(s)` : 'no errors');
await browser.close();
await server.close();
process.exit(errors.length ? 1 : 0);
