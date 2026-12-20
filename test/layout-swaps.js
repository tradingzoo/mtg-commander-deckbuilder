// LAYOUT BOT for the "What to cut, what to add" block: runs the app on mock data at the same 9 sizes as
// test/layout.js and checks each state the block can be in (5 to 8 adds with open slots, adds with a row still over,
// nothing to do), Keep/Skip, picking a direction (an EDHREC theme), and a plain message when EDHREC's commander page cannot be reached.
// Fails on: anything spilling off the side, sideways scroll, a card with neither a picture nor a type tile,
// a pale red fill, the wrong number of columns for the width, a chip or name cut off, a small Keep/Skip/Copy tap
// area, the Copy button missing from a phone's first screen, or a script error.
// Run: npm run test:layout   (runs after test/layout.js; screenshots go to test/out/)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { followTabs } from './open-tab.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(out, { recursive: true });
const PORT = 3458;
const SIZES = [[320, 568], [360, 740], [375, 812], [390, 844], [412, 915], [800, 1280], [975, 800], [1366, 768], [780, 360]];

const AVG = ['1 Sol Ring', '1 Arcane Signet', '1 Dockside Extortionist', "1 Jeska's Will", '1 Lightning Bolt', '1 Chaos Warp', '1 Blasphemous Act',
  '1 Skullclamp', '1 Goblin Chieftain', '1 Fable of the Mirror-Breaker', '1 Command Tower', '30 Mountain'];
const STATES = {
  batch: { paste: 'Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Rhystic Study\n1 Sol Ring\n35 Mountain\n\nSideboard\n1 Lightning Bolt\n1 Chaos Warp', expect: /first batch|[5-8] in, none out/ },
  over: { paste: 'Commander\n1 Krenko, Mob Boss\n\nDeck\n' + AVG.filter(l => !/Sol Ring|Signet|Jeska/.test(l)).concat(['1 Impact Tremors', '1 Shared Animosity', '1 Goblin Bombardment']).join('\n') + '\n\nSideboard\n1 Thought Vessel\n1 Mind Stone', expect: /Still over: Enchantments/ },
  none: { paste: 'Commander\n1 Krenko, Mob Boss\n\nDeck\n' + AVG.join('\n'), expect: /slots still open/ },
};

const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));

const check = (p, w) => p.evaluate((w) => {
  const box = document.querySelector('#swaps');
  const bad = [];
  const label = (el) => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '');
  const spill = [...box.querySelectorAll('*')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); });
  if (spill.length) bad.push('spills: ' + [...new Set(spill.slice(0, 5).map(label))].join(', '));
  if (document.documentElement.scrollWidth > w + 1) bad.push('page scrolls sideways');
  // A card name under its picture breaks only between words, or at a hyphen it shows (strict 23: "Masterwor / k").
  // A word with no soft hyphen in it must sit on one line.
  for (const s of box.querySelectorAll('.swap-strip .swap-card > span:not(.swap-tile)')) {
    const t = s.firstChild;
    if (!t || t.nodeType !== 3) continue;
    const r = document.createRange();
    let at = 0;
    for (const word of t.data.split(' ')) {
      if (word && !word.includes('\u00AD')) {
        r.setStart(t, at); r.setEnd(t, at + word.length);
        const tops = new Set([...r.getClientRects()].filter(b => b.width).map(b => Math.round(b.top)));
        if (tops.size > 1) { bad.push(`name split mid-word: "${t.data.replace(/\u00AD/g, '')}"`); break; }
      }
      at += word.length + 1;
    }
  }

  // Every card in the strip and the rows shows a picture or a card-shaped tile with its type, never nothing.
  const bare = [...box.querySelectorAll('.swap-card, .swap-row')].filter(el => !el.querySelector('img, .swap-tile'));
  if (bare.length) bad.push(`${bare.length} cards with no picture and no tile`);
  const broken = [...box.querySelectorAll('img')].filter(i => i.complete && !i.naturalWidth && i.getBoundingClientRect().width);
  if (broken.length) bad.push(`${broken.length} broken pictures left on screen`);
  // No pale red fill anywhere in the block (zac's rule: red only for small solid marks and text).
  const pale = [...box.querySelectorAll('*')].filter(el => {
    const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?/);
    if (!m) return false;
    // Small solid marks (a bar, a legend square) may be red or amber; only a fill behind text or a card counts.
    if (el.getBoundingClientRect().height <= 16) return false;
    const [r, g, b] = m.slice(1, 4).map(Number), a = m[4] === undefined ? 1 : Number(m[4]);
    return a > 0 && r > 200 && r - g > 25 && r - b > 25 && g > 150;   // light pinkish red
  });
  if (pale.length) bad.push('pale red fills: ' + [...new Set(pale.slice(0, 3).map(label))].join(', '));
  // Columns by width: one on a phone, two (Cut and Add) from 700 px, with the numbers across the top.
  const grid = box.querySelector('.swap-grid');
  if (grid && grid.querySelector('.swap-list')) {
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const want = innerWidth < 700 ? 1 : 2;
    if (cols !== want) bad.push(`grid has ${cols} columns at ${innerWidth} px, want ${want}`);
  }
  // Cards in the strip never overlap each other (eight a side once squeezed into half the width).
  const cards = [...box.querySelectorAll('.swap-strip li')].map(li => li.getBoundingClientRect()).filter(r => r.width);
  const overlap = cards.some((a, i) => cards.slice(i + 1).some(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
  const spillName = [...box.querySelectorAll('.swap-strip li')].some(li => [...li.querySelectorAll('*')].some(el => { const r = el.getBoundingClientRect(), l = li.getBoundingClientRect(); return r.width && (r.right > l.right + 1 || r.left < l.left - 1); }));
  if (overlap || spillName) bad.push('cards in the strip overlap or run out of their place');
  const cut = [...box.querySelectorAll('.swap-chip, .swap-card > span, .swap-name, .swap-qty')].filter(el => el.getBoundingClientRect().width && el.scrollWidth > el.clientWidth + 1);
  if (cut.length) bad.push('cut-off text: ' + cut.slice(0, 3).map(el => el.textContent.trim().slice(0, 20)).join(', '));
  return bad;
}, w);

// Buttons under 40 px tall (Keep, Skip, Copy).
const smallButtons = (p) => p.evaluate(() => [...document.querySelectorAll('#swaps button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height < 40; }).map(b => b.textContent.trim().slice(0, 16)));

const fails = [];
const browser = await chromium.launch();
try {
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`;
    const p = followTabs(await browser.newPage({ viewport: { width: w, height: h } }));
    p.on('pageerror', e => fails.push(`${tag}: script error: ${e.message}`));
    try {
      await p.goto(`http://localhost:${PORT}/`);
      await p.fill('#commander', 'krenko mob boss');
      await p.click('#go');
      await p.waitForSelector('#results:not([hidden])', { timeout: 5000 });
      for (const [name, st] of Object.entries(STATES)) {
        await p.fill('#mydeck', st.paste);
        await p.click('#compare');
        await p.waitForFunction((re) => new RegExp(re).test(document.querySelector('#swaps')?.innerText || ''), st.expect.source, { timeout: 8000 })
          .catch(() => fails.push(`${tag} ${name}: the block never showed ${st.expect}`));
        await p.waitForFunction(() => [...document.querySelectorAll('#swaps img')].every(i => i.complete), null, { timeout: 5000 }).catch(() => {});
        await p.waitForTimeout(300);   // a failed picture is swapped for its tile
        for (const b of await check(p, w)) fails.push(`${tag} ${name}: ${b}`);
        const small = await smallButtons(p);
        if (small.length) fails.push(`${tag} ${name}: buttons under 40 px tall: ${small.join(', ')}`);
        // A phone's first screen, with the block at the top: the Copy button sits above the fixed phone bar.
        if (w < 700 && h >= 740 && name !== 'none') {
          const copy = await p.evaluate(() => {
            document.documentElement.style.scrollBehavior = 'auto';
            document.querySelector('#swaps').scrollIntoView({ block: 'start' });
            const btn = [...document.querySelectorAll('#swaps .swap-acts button')].find(b => /Copy/.test(b.textContent));
            if (!btn) return 'no Copy button';
            const r = btn.getBoundingClientRect();
            const bar = document.querySelector('.mbar');
            const limit = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
            return r.bottom <= limit + 1 ? '' : `Copy ends at ${Math.round(r.bottom)} px, the phone bar starts at ${Math.round(limit)} px`;
          });
          if (copy) fails.push(`${tag} ${name}: Copy not on the first screen: ${copy}`);
        }
        if (w === 375 || w === 975 || w === 1366) {
          await p.evaluate(() => document.querySelector('#swaps').scrollIntoView({ block: 'start' }));
          await p.locator('#swaps').screenshot({ path: `${out}swaps-${name}-${tag}.png` });
        }
      }
      // The longest words of real names zac's lists bring into the strip (strict 23: "Steelshaper's" is 58 px at 9 px
      // type, the label at 320 px is 50 px): each word stays whole or breaks at a hyphen it shows.
      if (w <= 412) {
        await p.fill('#mydeck', STATES.batch.paste);
        await p.click('#compare');
        await p.waitForSelector('#swaps .swap-strip .swap-card > span:not(.swap-tile)', { timeout: 8000 });
        await p.evaluate(() => {
          const s = document.querySelector('#swaps .swap-strip .swap-card > span:not(.swap-tile)');
          delete s.dataset.full;
          s.textContent = "Steelshaper's Gift";
          dispatchEvent(new Event('resize'));
        });
        await p.waitForTimeout(500);
        for (const b of await check(p, w)) fails.push(`${tag} long strip name: ${b}`);
      }
      // Keep on a suggested card takes it off and the next one comes; the block still fits.
      await p.fill('#mydeck', STATES.batch.paste);
      await p.click('#compare');
      await p.waitForSelector('#swaps .swap-row .swap-btn', { timeout: 8000 });
      const before = await p.locator('#swaps .swap-row').count();
      await p.locator('#swaps .swap-row .swap-btn').first().click();
      await p.waitForTimeout(400);
      const first = await p.locator('#swaps .swap-row .swap-btn').first().textContent();
      if (!before || !first) fails.push(`${tag}: Keep/Skip did nothing`);
      for (const b of await check(p, w)) fails.push(`${tag} after Skip: ${b}`);
      if (w === 375 || w === 1366) await p.locator('#swaps').screenshot({ path: `${out}swaps-after-skip-${tag}.png` });
      // The longest real card name on the Undo button (and on the Kept/Skipped line) stays inside its card at every
      // phone width (strict review round 21: "Bring back Two-Handed Axe // Sweeping Cleave" pushed the page sideways).
      for (const state of ['batch', 'over']) {
        await p.evaluate(() => localStorage.setItem('swaps:krenko-mob-boss', JSON.stringify({ keep: [], skip: ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'] })));
        await p.fill('#mydeck', STATES[state].paste);
        await p.click('#compare');
        // Wait for the button to name the long card: the previous step's Undo button is already on screen, and
        // measuring it would pass whatever the long name does (strict review round 22).
        await p.waitForFunction(() => /Fable/.test(document.querySelector('#swapsBack')?.textContent || ''), null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} ${state}: no Undo button naming the skipped card`));
        const out2 = await p.evaluate(() => {
          const b = document.querySelector('#swapsBack');
          if (!b) return '';
          const card = b.closest('.swap-top, .swap-quiet, .swap-list, #swaps');
          const r = b.getBoundingClientRect(), c = card.getBoundingClientRect();
          return r.right <= c.right + 1 && r.left >= c.left - 1 ? '' : `Undo button ${Math.round(r.left)}-${Math.round(r.right)} px, its card ${Math.round(c.left)}-${Math.round(c.right)} px`;
        });
        if (out2) fails.push(`${tag} ${state} long name: ${out2}`);
        for (const b of await check(p, w)) fails.push(`${tag} ${state} long name: ${b}`);
        await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('swaps:')) localStorage.removeItem(k); });
      }
      // A direction: "Against Goblins decks" gets that theme's average and the block draws again for it, at the
      // block (not the top of the page). A direction EDHREC has no page for (Tokens here) leaves Goblins on screen.
      const pick = p.locator('#swapsTheme');
      if (!(await pick.isVisible())) fails.push(`${tag}: no "Against all decks" picker`);
      else {
        await pick.selectOption('goblins');
        await p.waitForFunction(() => /4,100 decks/.test(document.querySelector('#swapsLede')?.textContent || ''), null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} theme: the block never compared against Goblins`));
        await p.waitForSelector('#swaps .swap-row, #swaps .swap-quiet', { timeout: 8000 }).catch(() => fails.push(`${tag} theme: no suggestions drawn`));
        // The page scrolls smoothly to the block: wait until the block's top has stopped moving (three readings
        // 150 ms apart agree), not a fixed time, so a slow runner does not read it mid-scroll.
        await p.waitForFunction(() => {
          const t = Math.round(document.querySelector('#swaps').getBoundingClientRect().top);
          const w = (window.__swapTops = [...(window.__swapTops || []), t].slice(-3));
          return w.length === 3 && w.every(x => x === t);
        }, null, { polling: 150, timeout: 6000 }).catch(() => fails.push(`${tag} theme: the page was still scrolling after 6 s`));
        await p.evaluate(() => { window.__swapTops = []; });
        // The block came back into view, so its entrance runs again: read the end state, not a card mid-slide.
        await p.waitForFunction(() => !document.getAnimations().some(a => a.playState === 'running' && a.timeline instanceof DocumentTimeline), null, { timeout: 4000 }).catch(() => {});
        for (const b of await check(p, w)) fails.push(`${tag} theme: ${b}`);
        const at = await p.evaluate(() => Math.round(document.querySelector('#swaps').getBoundingClientRect().top));
        if (Math.abs(at) > 120) fails.push(`${tag} theme: the page did not stay at the block (its top is at ${at} px)`);
        if (w === 375 || w === 975 || w === 1366) {
          await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#swaps').scrollIntoView({ block: 'start' }); });
          await p.locator('#swaps').screenshot({ path: `${out}swaps-theme-${tag}.png` });
        }
        // A direction EDHREC lists but has no decks for (Tokens here): the page falls back to all decks (the
        // Directions card's rule) and the block says so beside its picker, which then shows what is on screen.
        await pick.selectOption('tokens');
        await p.waitForFunction(() => /no Tokens decks/i.test(document.querySelector('#swaps .swap-theme-note')?.textContent || ''), null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} theme: no message for a direction EDHREC has no page for`));
        await p.waitForTimeout(400);
        const now = await p.locator('#swapsTheme').inputValue();
        if (now !== '') fails.push(`${tag} theme: after a missing direction the picker shows "${now}", not all decks (what is on screen)`);
      }
      // EDHREC's commander page down (a fresh page, so nothing is cached): the block says so plainly, Compare still works.
      const q = followTabs(await browser.newPage({ viewport: { width: w, height: h } }));
      q.on('pageerror', e => fails.push(`${tag}: script error (EDHREC down): ${e.message}`));
      await q.route('**/api/played*', r => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'Could not reach EDHREC. Try again in a minute.' }) }));
      await q.goto(`http://localhost:${PORT}/`);
      await q.fill('#commander', 'krenko mob boss');
      await q.click('#go');
      await q.waitForSelector('#results:not([hidden])', { timeout: 5000 });
      await q.fill('#mydeck', STATES.batch.paste);
      await q.click('#compare');
      const said = await q.waitForSelector('#swaps .status.error', { timeout: 8000 }).then(el => el.textContent()).catch(() => '');
      if (!/EDHREC/.test(said)) fails.push(`${tag} EDHREC down: no plain message in the block ("${said}")`);
      if (!/Compared/.test(await q.textContent('#compareStatus'))) fails.push(`${tag} EDHREC down: Compare did not finish`);
      for (const b of await check(q, w)) fails.push(`${tag} EDHREC down: ${b}`);
      if (w === 375 || w === 1366) {
        await q.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#swaps').scrollIntoView({ block: 'start' }); });
        await q.waitForTimeout(300);
        await q.screenshot({ path: `${out}swaps-edhrec-down-${tag}.png` });
      }
      await q.close();
    } catch (e) {
      fails.push(`${tag}: ${e.message.split('\n')[0]}`);
    }
    await p.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(fails.length ? 'SWAPS LAYOUT FAILED:\n  ' + fails.join('\n  ') : `SWAPS LAYOUT PASSED: ${SIZES.length} sizes, ${Object.keys(STATES).length} states`);
process.exit(fails.length ? 1 : 0);
