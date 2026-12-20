// REGION SWITCH BOT for the card finder (find.html): after a card search, the Thailand / Brisbane switch must still be
// on screen and work, at phone, medium and laptop sizes. Runs the app on mock data on a free port of its own.
// Weekly overseer, 20 Dec 2026: the 2026 look hid the switch with the rest of the intro once results showed.
// A browser test, so not named *.test.js (npm test runs before the browser is installed). Run: npm run test:region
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
try {
  // wait until our own server answers (never trust whatever else may answer)
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(`${BASE}/find.html`)).ok; } catch { await new Promise(r => setTimeout(r, 250)); } }
  if (!up) throw new Error(`the mock server on port ${PORT} did not answer`);
  browser = await chromium.launch();
  for (const [w, h] of [[375, 812], [975, 900], [1366, 900]]) {
    const tag = `${w}x${h}`;
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    await p.goto(`${BASE}/find.html?region=th`, { waitUntil: 'networkidle' });
    await p.fill('#card', 'Sol Ring');
    await p.click('#go');
    await p.waitForSelector('#results:not([hidden])', { timeout: 30000 });
    await p.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 30000 });
    const boxes = await p.$$eval('.rswitch button', bs => bs.map(b => { const r = b.getBoundingClientRect(); return { v: b.value, w: Math.round(r.width), h: Math.round(r.height) }; }));
    const hidden = boxes.filter(b => !b.w || !b.h).map(b => b.v);
    if (boxes.length < 2) fails.push(`${tag} after a search the finder has ${boxes.length} region buttons, expected 2`);
    else if (hidden.length) fails.push(`${tag} after a search the region switch is hidden (${hidden.join(', ')} has no size), so a user cannot change region`);
    else {
      // it must also be the thing a finger lands on (not covered by the search box beside or over it)
      const onTop = await p.$eval('.rswitch button[value="au"]', b => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return t === b || b.contains(t) ? '' : (t ? t.tagName.toLowerCase() + (t.id ? '#' + t.id : '') + (t.className ? '.' + String(t.className).split(' ')[0] : '') : 'nothing'); });
      if (onTop) { fails.push(`${tag} after a search the Brisbane button is covered by ${onTop}, so a tap does not reach it`); await p.close(); continue; }
      await p.click('.rswitch button[value="au"]', { timeout: 5000 });
      await p.waitForTimeout(400);
      const region = await p.evaluate(() => document.body.dataset.region);
      if (region !== 'au') fails.push(`${tag} tapping Brisbane after a search left the region as "${region}"`);
      else console.log(`${tag} ok: switch shown after a search (${boxes.map(b => `${b.v} ${b.w}x${b.h}`).join(', ')}), Brisbane tap sets region au`);
    }
    await p.close();
  }
} catch (e) {
  fails.push(`the region-switch bot could not run: ${e.message.split('\n')[0]}`);
} finally {
  if (browser) await browser.close();
  server.kill();
}
if (fails.length) { console.log('REGION SWITCH FAILED:\n  ' + fails.join('\n  ')); process.exit(1); }
console.log('REGION SWITCH PASSED');
