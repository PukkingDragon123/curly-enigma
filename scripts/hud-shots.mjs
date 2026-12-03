// Dev helper (wave 22): shots of the always-on HUD and the items at 1920×1080. Home, the hotbar, an
// item close-up (a strip of rendered items, one hovered), the mine (floor 1 arrival and the den),
// then town. Usage: node scripts/hud-shots.mjs [outDir] [WxH]
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { chromePath } from './chrome.mjs';
import { mkdirSync } from 'node:fs';

const outDir = process.argv[2] || 'shots/wave22/ui1';
const [W, H] = (process.argv[3] || '1920x1080').split('x').map(Number);
const only = process.argv[4] || '';
mkdirSync(outDir, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error', clearScreen: false });
await server.listen();
const port = server.httpServer.address().port;
const browser = await chromium.launch({ executablePath: chromePath(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, a) => page.evaluate(fn, a);
const shot = (n, clip) => page.screenshot({ path: `${outDir}/${n}.png`, timeout: 120000, ...(clip ? { clip } : {}) });
const scene = () => ev(() => window.__game?.sceneName);
const settle = async (name) => { for (let i = 0; i < 160; i++) { await wait(250); if ((await scene()) === name && !(await ev(() => window.__game.transitioning))) break; } await wait(1500); };
const run = (n) => ev((k) => { const s = window.__game.scene; for (let i = 0; i < k; i++) { window.__game.state.data.energy = 100; s.update(1 / 30); } }, n);

await page.goto(`http://127.0.0.1:${port}/?fresh=1&scene=home&bag=48`);
for (let i = 0; i < 120; i++) { await wait(500); if ((await scene()) === 'home' && (await ev(() => !!window.__game.scene?.debug && !window.__game.transitioning))) break; }
await ev(() => {
  const g = window.__game, st = g.state;
  st.data.owned.pick_first = 1; st.equip('pick_first');
  g.scene.debug.lesson('done'); g.quests.debug.complete('lessons');
  st.flag('prologue', true); st.flag('escaped', true);
  st.addGold?.(1240);
  for (const [id, n] of [['tin_ore', 6], ['copper_ore', 3], ['torch', 5], ['bread', 2], ['amethyst', 1]]) try { st.addItem?.(id, n); } catch { /* */ }
});
await wait(2500);
if (!only || only === 'home') { await shot('home-hud'); await shot('hotbar', { x: W / 2 - 620, y: H - 260, width: 1240, height: 260 }); }
if (!only || only === 'home' || only === 'pack') {
  await ev(() => window.__game.ui.openInventory());
  await wait(2500);
  await shot('backpack');
  await ev(() => window.__game.ui.closeAllPanels());
  await wait(800);
}

// an item close-up: a strip of items at the slot size and big, one hovered
if (!only || only === 'items') {
  await ev(async () => {
    const { itemVox } = await import('/src/ui/itemVox.js');
    const ids = ['pick_first', 'tin_ore', 'copper_ore', 'amethyst', 'hearty_pie', 'gold_ingot', 'glowcap', 'helmet_brass', 'dynamite', 'w.dagger.iron.', 'drake_egg', 'ruby'];
    const box = document.createElement('div');
    box.id = 'itemstrip';
    box.style.cssText = 'position:fixed;left:40px;top:120px;right:40px;z-index:99999;display:flex;flex-wrap:wrap;gap:18px;padding:24px;background:#3a2620;border:4px solid #1e1424';
    for (const id of ids) for (const px of [96, 192]) {
      const im = itemVox.img(id.startsWith('w.') ? id : id, 'pix');
      im.style.cssText = `width:${px}px;height:${px}px`;
      im.dataset.vox = '1';
      box.append(im);
    }
    document.body.append(box);
  });
  for (let i = 0; i < 20; i++) { await wait(500); const ok = await ev(async () => { const IR = await import('/src/ui/iconRender.js'); return [...document.querySelectorAll('#itemstrip img')].every((i) => !!IR.keyOfURL(i.src)); }); if (ok) break; }
  await wait(500);
  await shot('items-closeup', { x: 0, y: 100, width: W, height: 640 });
  const r = await ev(() => { const im = document.querySelectorAll('#itemstrip img')[1].getBoundingClientRect(); return [im.left + im.width / 2, im.top + im.height / 2]; });
  await page.mouse.move(r[0], r[1]);
  await wait(900);
  await shot('items-hover', { x: 0, y: 100, width: W, height: 400 });
  await page.mouse.move(5, 5);
  await ev(() => document.getElementById('itemstrip')?.remove());
}

if (!only || only === 'mine') {
  await ev(() => import('/src/fps/lifts.js').then((m) => m.rideTo(window.__game, 'L0')));
  await settle('deep');
  await run(40);
  await wait(1500);
  await shot('mine-hud');
  const has = await ev(() => !!window.__game.scene.floor?.den);
  if (has) {
    await ev(async () => { const s = window.__game.scene, p = s.floor.debug.go('den', { dz: 3.2, pitch: -0.1 }); await s.terrain.warmAsync(p.x, p.y + 0.5, p.z, 2); });
    for (let i = 0; i < 12; i++) { await run(10); const d = await ev(() => window.__game.scene.floor.debug.info().den); if (d?.spawned) break; }
    await run(20);
    await wait(800);
    await shot('mine-den');
  }
}
if (!only || only === 'town' || only === 'mine') {
  await ev(() => import('/src/fps/lifts.js').then((m) => m.rideTo(window.__game, 'town')));
  await settle('town');
  await wait(1500);
  await shot('town-hud');
}
if (!only || only === 'forge') {
  await ev(() => window.__game.goto('forge', { from: 'home' }));
  await settle('forge');
  await wait(1500);
  await shot('forge-hud');
}
console.log(errors.length ? errors.slice(0, 8).join('\n') : 'no errors');
await browser.close();
await server.close();
process.exit(0);
