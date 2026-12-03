// Dev helper (wave 22, UI agent A): a 1920×1080 sheet of the Forgeplate kit and the theme mockups.
// Usage: node scripts/kit-sheet.mjs [out.png]
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { chromePath } from './chrome.mjs';
const out = process.argv[2] || 'shots/wave22/ui-a/kit-sheet.png';
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error', clearScreen: false });
await server.listen();
const port = server.httpServer.address().port;
const browser = await chromium.launch({ executablePath: chromePath(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
await page.goto(`http://127.0.0.1:${port}/?fresh=1&scene=home`);
for (let i = 0; i < 120; i++) { await page.waitForTimeout(500); if (await page.evaluate(() => window.__game?.sceneName === 'home' && !window.__game.transitioning)) break; }
await page.evaluate(async () => { const m = await import('/src/ui/kit/sheet.js'); document.body.append(m.kitSheet()); });
await page.waitForTimeout(800);
await page.evaluate(async () => { document.getElementById('kitsheet')?.remove(); const m = await import('/src/ui/kit/sheet.js'); document.body.append(m.kitSheet()); });
await page.waitForTimeout(600);
await page.screenshot({ path: out });
console.log(errors.length ? errors.slice(0, 6).join('\n') : 'no errors');
await browser.close(); await server.close(); process.exit(0);
