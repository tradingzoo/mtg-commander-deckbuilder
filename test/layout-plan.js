// LAYOUT BOT for "Your deck plan" (plan-view.js): runs the app on mock data and imports a mock Moxfield link from the
// box at the top, as zac would, at the same 9 sizes as the other bots. Checks, at each size:
//   - one tap: the plan shows the direction, the cuts and adds, gems and the test plan, and the page lands on it;
//   - a Goblins list switches the page to the Goblins direction with exactly ONE extra EDHREC request (no loop);
//   - nothing spills off the side, no sideways scroll, every card shows a picture or a tile, tap targets 40 px+,
//     the Copy buttons work and fit the card, no script error.
// And once (375 and 1366): a list with no clear direction stays on all decks; a direction the player picks after the
// plan is kept (no switch back); EDHREC failing for the direction says so and still gives a plan; a pasted list for
// another commander gives a plain message; "Compare against all decks instead" goes back to all decks.
// Run: npm run test:plan   (screenshots go to test/out/)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { followTabs } from './open-tab.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(out, { recursive: true });
const PORT = 3459;
const SIZES = [[320, 568], [360, 740], [375, 812], [390, 844], [412, 915], [800, 1280], [975, 800], [1366, 768], [780, 360]];
// PLAN_SIZES=375,1366 runs only those widths (while fixing); CI runs them all.
const only = (process.env.PLAN_SIZES || '').split(',').filter(Boolean).map(Number);
if (only.length) SIZES.splice(0, SIZES.length, ...SIZES.filter(([w]) => only.includes(w)));
const GOBLINS = 'https://moxfield.com/decks/mockGoblins1';
const PLAIN = 'https://moxfield.com/decks/mockKrenko1';

const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));

const check = (p, w) => p.evaluate((w) => {
  const box = document.querySelector('#plan');
  const bad = [];
  if (!box || box.hidden) return ['the plan is not on the page'];
  const label = (el) => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '');
  const spill = [...box.querySelectorAll('*')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); });
  if (spill.length) bad.push('spills: ' + [...new Set(spill.slice(0, 5).map(label))].join(', '));
  if (document.documentElement.scrollWidth > w + 1) bad.push('page scrolls sideways');
  // Each part stays inside the plan card.
  const card = box.querySelector('.plancard').getBoundingClientRect();
  const outside = [...box.querySelectorAll('.plan-part, .plan-acts .btn')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > card.right + 1 || r.left < card.left - 1); });
  if (outside.length) bad.push(`${outside.length} parts run outside the plan card`);
  const bare = [...box.querySelectorAll('.plan-rows li')].filter(li => !li.querySelector('img, .plan-tile'));
  if (bare.length) bad.push(`${bare.length} cards with no picture and no tile`);
  const small = [...box.querySelectorAll('button, .plan-links a')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height < 40; });
  if (small.length) bad.push('tap targets under 40 px: ' + small.map(b => b.textContent.trim().slice(0, 18)).join(', '));
  for (const part of ['plan-dir', 'plan-swaps', 'plan-gems', 'plan-test']) if (!box.querySelector(`.${part}`)) bad.push(`no ${part} part`);
  return bad;
}, w);

// Waits until the page stops scrolling (the plan scrolls into view smoothly).
const settle = (p) => p.waitForFunction(() => {
  const t = Math.round(scrollY);
  const w = (window.__tops = [...(window.__tops || []), t].slice(-4));
  return w.length === 4 && w.every(x => x === t);
}, null, { polling: 150, timeout: 8000 }).catch(() => {}).then(() => p.evaluate(() => { window.__tops = []; }));

async function importLink(p, link) {
  await p.fill('#commander', link);
  await p.click('#go');
  await p.waitForSelector('#plan .plan-grid, #plan .status.error', { timeout: 15000 });
  await settle(p);
}

const fails = [];
const browser = await chromium.launch();
try {
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`;
    const p = followTabs(await browser.newPage({ viewport: { width: w, height: h } }));
    p.on('pageerror', e => fails.push(`${tag}: script error: ${e.message}`));
    const themed = [];
    p.on('request', r => { if (/\/api\/edhrec\?.*theme=/.test(r.url())) themed.push(r.url()); });
    try {
      await p.goto(`http://localhost:${PORT}/`);
      await importLink(p, GOBLINS);
      const text = await p.textContent('#planBody');
      if (!/built around Goblins/.test(text)) fails.push(`${tag}: the plan does not name the Goblins direction ("${text.slice(0, 120)}")`);
      const chip = await p.evaluate(() => document.querySelector('#dirChips [aria-pressed="true"]')?.dataset.theme);
      if (chip !== 'goblins') fails.push(`${tag}: the page did not switch to Goblins (chip "${chip}")`);
      if (themed.length !== 1) fails.push(`${tag}: ${themed.length} Goblins requests to EDHREC, want exactly 1`);
      if (!(await p.locator('#plan .plan-rows.cut li').count()) || !(await p.locator('#plan .plan-rows.add li').count())) fails.push(`${tag}: no cuts or no adds in the plan`);
      if (!/lock the list for 5 games/.test(text)) fails.push(`${tag}: no test plan lock line`);
      const top = await p.evaluate(() => Math.round(document.querySelector('#plan').getBoundingClientRect().top));
      if (top < -5 || top > 120) fails.push(`${tag}: the page did not land on the plan (its top is at ${top} px)`);
      for (const b of await check(p, w)) fails.push(`${tag}: ${b}`);
      // Copy the new list: Commander + Deck, as Moxgate and Moxfield take it.
      await p.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
      await p.click('#planCopyList');
      const copied = await p.evaluate(() => navigator.clipboard.readText().catch(() => ''));
      if (copied && !/^Commander\n1 Krenko, Mob Boss\n\nDeck\n/.test(copied)) fails.push(`${tag}: the copied list does not start with Commander / Deck`);
      if (!/Copied/.test(await p.textContent('#planCopyList'))) fails.push(`${tag}: Copy the new list did not say Copied`);
      if (w === 375 || w === 975 || w === 1366) {
        await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#plan').scrollIntoView({ block: 'start' }); });
        await p.locator('#plan').screenshot({ path: `${out}plan-goblins-${tag}.png` });
      }

      if (w === 375 || w === 1366) {
        // The player picks All decks after the plan: kept, no switch back, the plan redraws against all decks.
        const before = themed.length;
        await p.click('#dirChips button[data-theme=""]');
        await p.waitForFunction(() => /compares against all|No one direction|about evenly/.test(document.querySelector('#planBody')?.textContent || ''), null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} chip: the plan did not redraw against all decks`));
        await p.waitForTimeout(800);
        if (themed.length !== before) fails.push(`${tag} chip: the plan switched the direction again after the player picked one`);
        const chip2 = await p.evaluate(() => document.querySelector('#dirChips [aria-pressed="true"]')?.dataset.theme);
        if (chip2 !== '') fails.push(`${tag} chip: the player's pick did not stay (chip "${chip2}")`);
        for (const b of await check(p, w)) fails.push(`${tag} chip: ${b}`);

        // The player's pick of a chip is kept for the next import of the same list (strict 2: app.js turned the chips off
        // before the plan saw the tap).
        const before2 = themed.length;
        await importLink(p, GOBLINS);
        await p.waitForTimeout(600);
        if (themed.length !== before2) fails.push(`${tag} chip: a new import switched back to Goblins after the player tapped All decks`);
        if (!/leans on Goblins/.test(await p.textContent('#planBody'))) fails.push(`${tag} chip: after a new import the plan does not say the list leans on Goblins`);
        // Back to Goblins by chip, from the bottom of the page: the plan redraws above, and a readable note says so.
        await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#direction').scrollIntoView({ block: 'start' }); });
        await p.click('#dirChips button[data-theme="goblins"]');
        await p.waitForFunction(() => /You picked Goblins/.test(document.querySelector('#planBody')?.textContent || ''), null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} chip: picking Goblins did not redraw the plan as "You picked Goblins"`));
        const toast = await p.evaluate(() => {
          const t = document.querySelector('#planToast');
          const plan = document.querySelector('#plan').getBoundingClientRect();
          const off = plan.bottom < 80 || plan.top > innerHeight - 80;
          if (!off) return '';
          if (!t || t.hidden) return 'no note while the plan is out of view';
          const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          const cs = getComputedStyle(t);
          const a = lum(cs.color), b = lum(cs.backgroundColor);
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < 4.5) return `note contrast ${ratio.toFixed(1)}:1`;
          const bar = document.querySelector('.mbar');
          if (bar && !bar.hidden && getComputedStyle(bar).display !== 'none') {
            const r = t.getBoundingClientRect(), m = bar.getBoundingClientRect();
            if (m.height && r.bottom > m.top + 1) return 'note covers the bottom bar';
          }
          return '';
        });
        if (toast) fails.push(`${tag} chip: ${toast}`);

        // A list for another commander, pasted by hand: a plain message, no suggestions for the wrong deck.
        // The import folded the list box away behind "Show and edit the list".
        if (await p.locator('#editList').isVisible()) await p.click('#editList');
        await p.fill('#mydeck', 'Commander\n1 Godo, Bandit Warlord\n\nDeck\n1 Sol Ring\n1 Bonesplitter\n30 Mountain');
        await p.click('#compare');
        await p.waitForFunction(() => /commander is Godo/.test(document.querySelector('#planBody')?.textContent || ''), null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} other: no plain message for a list with another commander`));
      }
    } catch (e) {
      fails.push(`${tag}: ${e.message.split('\n')[0]}`);
    }
    await p.close();

    if (w === 375 || w === 1366) {
      // A list with no clear direction stays on all decks, and the plan says why.
      const q = followTabs(await browser.newPage({ viewport: { width: w, height: h } }));
      q.on('pageerror', e => fails.push(`${tag} plain: script error: ${e.message}`));
      try {
        await q.goto(`http://localhost:${PORT}/`);
        await importLink(q, PLAIN);
        const chip = await q.evaluate(() => document.querySelector('#dirChips [aria-pressed="true"]')?.dataset.theme);
        if (chip !== '') fails.push(`${tag} plain: the page switched direction for a list with no clear one ("${chip}")`);
        if (!/compares against all/.test(await q.textContent('#planBody'))) fails.push(`${tag} plain: the plan does not say it compares against all decks`);
        for (const b of await check(q, w)) fails.push(`${tag} plain: ${b}`);
        if (w === 375) await q.locator('#plan').screenshot({ path: `${out}plan-plain-${tag}.png` });
      } catch (e) { fails.push(`${tag} plain: ${e.message.split('\n')[0]}`); }
      await q.close();

      // EDHREC fails for the direction: the plan says so and is made against all decks.
      const f = followTabs(await browser.newPage({ viewport: { width: w, height: h } }));
      f.on('pageerror', e => fails.push(`${tag} down: script error: ${e.message}`));
      await f.route('**/api/edhrec?*theme=*', r => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'Could not reach EDHREC. Try again in a minute.' }) }));
      try {
        await f.goto(`http://localhost:${PORT}/`);
        await importLink(f, GOBLINS);
        const said = await f.textContent('#planBody');
        if (!/EDHREC did not answer for that direction/.test(said)) fails.push(`${tag} down: no message that the direction failed ("${said.slice(0, 120)}")`);
        if (!/Cut|Nothing/.test(said)) fails.push(`${tag} down: no plan made against all decks`);
        for (const b of await check(f, w)) fails.push(`${tag} down: ${b}`);
        if (w === 375) await f.locator('#plan').screenshot({ path: `${out}plan-down-${tag}.png` });
      } catch (e) { fails.push(`${tag} down: ${e.message.split('\n')[0]}`); }
      await f.close();

      // "Compare against all decks instead" goes back to all decks, says the list leans on Goblins, and a new import keeps all decks.
      const g = followTabs(await browser.newPage({ viewport: { width: w, height: h } }));
      g.on('pageerror', e => fails.push(`${tag} back: script error: ${e.message}`));
      try {
        await g.goto(`http://localhost:${PORT}/`);
        await importLink(g, GOBLINS);
        await g.click('#planAll');
        await g.waitForFunction(() => document.querySelector('#dirChips [aria-pressed="true"]')?.dataset.theme === '', null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} back: "Compare against all decks instead" did not go back to all decks`));
        await g.waitForTimeout(600);
        if (await g.locator('#planAll').count()) fails.push(`${tag} back: the plan still offers to go back after going back`);
        if (!/leans on Goblins/.test(await g.textContent('#planBody'))) fails.push(`${tag} back: on all decks the plan does not say the list leans on Goblins`);
        // The same list imported again keeps the player's choice of all decks: no switch back.
        const before = [];
        g.on('request', r => { if (/\/api\/edhrec\?.*theme=/.test(r.url())) before.push(r.url()); });
        await importLink(g, GOBLINS);
        await g.waitForTimeout(600);
        if (before.length) fails.push(`${tag} back: a new import switched back to Goblins after the player chose all decks`);
        const chip3 = await g.evaluate(() => document.querySelector('#dirChips [aria-pressed="true"]')?.dataset.theme);
        if (chip3 !== '') fails.push(`${tag} back: the page is on "${chip3}", not all decks, after a new import`);
      } catch (e) { fails.push(`${tag} back: ${e.message.split('\n')[0]}`); }
      await g.close();
    }
  }
} finally {
  await browser.close();
  server.kill();
}

if (fails.length) {
  console.log(`PLAN LAYOUT FAILED: ${fails.length} problem(s)\n` + fails.map(f => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log(`PLAN LAYOUT PASSED: all ${SIZES.length} sizes pass (one tap, direction switch, copy, failures). Screenshots in test/out/plan-*.png`);
