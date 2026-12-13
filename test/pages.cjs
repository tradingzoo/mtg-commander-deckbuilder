// A plain visit to every page in public/, at 375, 975 and 1366 px, on the test-data server.
// The check on every pull request runs this, so a page added later is never passed without being opened, and
// every page is measured at laptop widths too (the layout bot, test/layout.js, may stop at a smaller width).
// For each page at each size: it must load, every file it asks this site for must arrive, it must print no
// script error, it must not be wider than the screen, and no table may sit wider than its box (columns hidden).
// The layout bot goes further on the pages it opens: it uses them the way a person would. This visit only
// looks at each page as it first opens.
//
// Usage: npm run test:pages        prints "PAGES PASSED: ..." or "PAGES FAILED:" and its list; exits 0 or 1.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const PORT = 3457;
const SIZES = [[375, 812], [975, 800], [1366, 768]];
const all = fs.readdirSync(path.join(root, 'public')).filter(f => f.endsWith('.html')).sort();
const todo = all;

(async () => {
  if (!todo.length) {
    console.log('PAGES FAILED:\n  no pages found in public/');
    return 1;
  }
  // Our own test-data server: the port must be free first (never measure some other server by mistake),
  // then wait until it answers, for up to 15 seconds.
  const answers = () => fetch(`http://localhost:${PORT}/`).then(r => r.ok, () => false);
  if (await answers()) throw new Error(`port ${PORT} is already in use by another server, so the pages could not be checked`);
  const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  let exited = false;
  server.on('exit', () => { exited = true; });
  for (let i = 0; !(await answers()); i++) {
    if (exited || i >= 60) { server.kill(); throw new Error(`the test-data server did not start on port ${PORT}`); }
    await new Promise(r => setTimeout(r, 250));
  }
  const fails = [];
  let browser;
  try {
    browser = await chromium.launch();
    for (const f of todo) {
      for (const [w, h] of SIZES) {
        const tag = `${f} at ${w} px`;
        const p = await browser.newPage({ viewport: { width: w, height: h } });
        p.on('pageerror', e => fails.push(`${tag}: script error: ${e.message.split('\n')[0]}`));
        p.on('response', r => { if (r.status() >= 400 && r.url().startsWith(`http://localhost:${PORT}/`)) fails.push(`${tag}: ${r.status()} for ${r.url().replace(`http://localhost:${PORT}`, '')}`); });
        try {
          await p.goto(`http://localhost:${PORT}/${f}`, { waitUntil: 'load', timeout: 20000 });
          await p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
          const wide = await p.evaluate(() => document.documentElement.scrollWidth);
          if (wide > w + 1) fails.push(`${tag}: wider than the screen (${wide} px), so it scrolls sideways`);
          // A table inside a box that scrolls sideways, wider than the box: its last columns sit off the side,
          // where a phone user does not know to look (the same rule as the weekly walk's "Tables wider than their box").
          const hidden = await p.evaluate(() => [...document.querySelectorAll('body *')]
            .filter(el => el.querySelector('table') && !el.closest('[hidden]') && el.getClientRects().length
              && /^(auto|scroll)$/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1)
            .map(el => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} (${el.scrollWidth - el.clientWidth} px of ${el.scrollWidth} hidden)`));
          for (const h of hidden) fails.push(`${tag}: a table is wider than its box, so columns are hidden off the side: ${h}`);
        } catch (e) {
          fails.push(`${tag}: did not open: ${e.message.split('\n')[0]}`);
        }
        await p.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  const uniq = [...new Set(fails)];
  console.log(uniq.length
    ? 'PAGES FAILED:\n  ' + uniq.join('\n  ')
    : `PAGES PASSED: all ${todo.length} pages opened and fit the screen at ${SIZES.map(s => s[0]).join(', ')} px (${todo.join(', ')})`);
  return uniq.length ? 1 : 0;
})().then(code => process.exit(code), e => { console.log('PAGES FAILED:\n  the page check itself stopped: ' + (e && e.message ? e.message.split('\n')[0] : e)); process.exit(1); });
