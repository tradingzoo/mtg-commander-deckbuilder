// A plain visit for every page in public/ that the layout bot (test/layout.js) does not open.
// The check on every pull request runs this, so a page added later is never passed without being opened.
// For each such page, on the test-data server at 375, 975 and 1366 px: it must load, every file it asks
// this site for must arrive, it must print no script error, and it must not be wider than the screen.
// Pages the layout bot opens are left to the layout bot, which uses them the way a person would.
// When a new page gets its own steps in test/layout.js, it drops off this list by itself.
//
// Usage: npm run test:pages        prints "PAGES PASSED: ..." or "PAGES FAILED:" and its list; exits 0 or 1.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const PORT = 3457;
const SIZES = [[375, 812], [975, 800], [1366, 768]];
const bot = fs.readFileSync(path.join(root, 'test', 'layout.js'), 'utf8');
const all = fs.readdirSync(path.join(root, 'public')).filter(f => f.endsWith('.html')).sort();
// "Opened by the layout bot" = test/layout.js names the page in an address or a quoted list, such as
// /find.html` or 'find-sealed'. A word in a comment does not count. index.html is opened as "/".
const opened = f => {
  const name = f.replace(/\.html$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp('[\'"`/]' + name + '(\\.html)?[\'"`?#]').test(bot)) return true;
  return f === 'index.html' && /\$\{PORT\}\/[`'"?#]/.test(bot);
};
const todo = all.filter(f => !opened(f));

(async () => {
  if (!todo.length) {
    console.log(`PAGES PASSED: all ${all.length} pages in public/ are opened by the layout bot, so none needed a plain visit`);
    return 0;
  }
  const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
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
    : `PAGES PASSED: ${todo.length} page${todo.length > 1 ? 's' : ''} the layout bot does not open got a plain visit at ${SIZES.map(s => s[0]).join(', ')} px (${todo.join(', ')})`);
  return uniq.length ? 1 : 0;
})().then(code => process.exit(code), e => { console.log('PAGES FAILED:\n  the page check itself stopped: ' + (e && e.message ? e.message.split('\n')[0] : e)); process.exit(1); });
