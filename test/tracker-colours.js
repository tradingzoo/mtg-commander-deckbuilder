// TRACKER COLOURS BOT (tracker.html): once a game starts, every player panel must be filled with that player's colour,
// so the white life totals can be read, at phone, medium and laptop sizes. Runs the app on mock data on a free port.
// Weekly overseer, 20 Dec 2026: a page-wide 2026-look rule made the panels see-through: white numbers on a pale page.
// A browser test, so not named *.test.js (npm test runs before the browser is installed). Run: npm run test:tracker-colours
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const fails = [];
let browser;
// contrast ratio of two rgb colours (WCAG)
const lum = (rgb) => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(`${BASE}/tracker.html`)).ok; } catch { await new Promise(r => setTimeout(r, 250)); } }
  if (!up) throw new Error(`the mock server on port ${PORT} did not answer`);
  browser = await chromium.launch();
  for (const [w, h] of [[375, 812], [975, 900], [1366, 900]]) {
    const tag = `${w}x${h}`;
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    await p.goto(`${BASE}/tracker.html`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: /start game/i }).first().click();
    await p.waitForSelector('.panel .num', { timeout: 15000 });
    await p.waitForTimeout(400);
    const panels = await p.$$eval('.panel', ps => ps.map(e => {
      const cs = getComputedStyle(e);
      const pc = cs.getPropertyValue('--pc').trim();
      const probe = document.createElement('i'); probe.style.color = pc; document.body.appendChild(probe);
      const pcRgb = getComputedStyle(probe).color; probe.remove();
      return { img: cs.backgroundImage, bg: cs.backgroundColor, pc: pcRgb, num: getComputedStyle(e.querySelector('.num')).color };
    }));
    if (!panels.length) { fails.push(`${tag} no player panels after Start game`); await p.close(); continue; }
    const rgb = (s) => (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
    panels.forEach((x, i) => {
      const filled = x.img !== 'none' || !/^(transparent|rgba\(\d+, \d+, \d+, 0\))$/.test(x.bg);
      if (!filled) fails.push(`${tag} player ${i + 1}: the panel has no colour of its own, so the life total (${x.num}) sits on the pale page`);
      else {
        // the fill is the player's colour (a gradient around it, or the plain colour): the total must read on it
        const fill = x.img !== 'none' ? x.pc : x.bg;
        const r = ratio(rgb(x.num), rgb(fill));
        if (r < 3) fails.push(`${tag} player ${i + 1}: life total contrast ${r.toFixed(2)}:1 on ${fill}, under 3:1`);
      }
    });
    if (!fails.some(f => f.startsWith(tag))) console.log(`${tag} ok: ${panels.length} panels filled, life totals readable`);
    await p.close();
  }
} catch (e) {
  fails.push(`the tracker colours bot could not run: ${e.message.split('\n')[0]}`);
} finally {
  if (browser) await browser.close();
  server.kill();
}
if (fails.length) { console.log('TRACKER COLOURS FAILED:\n  ' + fails.join('\n  ')); process.exit(1); }
console.log('TRACKER COLOURS PASSED');
