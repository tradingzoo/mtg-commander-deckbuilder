// LAYOUT BOT for saved decks and deck prices: runs the app on mock data at every size the main layout bot uses
// and walks the new parts the way a person would: save, reload, open, rename, delete and undo; the price card
// in US dollars, baht and Australian dollars. Fails on a wrong total, anything spilling off the side, sideways
// scroll, a new control under 44 px, a typewriter font, a script error, or a step that does not work.
// Run: npm run test:layout   (needs Playwright + Chromium; screenshots go to test/out/)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { followTabs } from './open-tab.js';
import { EDHREC } from './fixtures.js';
import { MOCK_PRICES } from './price-fixtures.js';
import { cardKey } from '../public/js/combos.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(out, { recursive: true });
const PORT = 3457;
const BASE = `http://localhost:${PORT}`;
const ALL_SIZES = [[320, 568], [360, 740], [375, 812], [390, 844], [412, 915], [800, 1280], [975, 800], [1366, 768], [780, 360], [568, 320]];
// ONLY=375x812,1366x768 runs just those sizes (for a quick look while fixing).
const SIZES = process.env.ONLY ? ALL_SIZES.filter(([w, h]) => process.env.ONLY.split(',').includes(`${w}x${h}`)) : ALL_SIZES;
const DEEP = new Set(['375x812', '1366x768']);   // the slower checks run at one phone and one laptop size

const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));

// What a list costs on the canned prices, worked out here in whole cents and apart from the app's own code.
// Each card's price is the lowest of its prices; cards with no canned price add nothing.
const cents = (name) => {
  const hit = Object.entries(MOCK_PRICES).find(([n]) => cardKey(n) === cardKey(name));
  if (!hit) return null;
  const ps = [hit[1].usd, hit[1].usd_foil, hit[1].usd_etched].filter(Boolean).map(v => Math.round(Number(v) * 100));
  return Math.min(...ps);
};
const listCents = (lines) => lines.reduce((sum, line) => {
  const m = String(line).match(/^(\d+)\s+(.+)$/);
  const c = m && cents(m[2]);
  return sum + (c ? c * Number(m[1]) : 0);
}, 0);
const AVG_KRENKO = listCents(EDHREC['average-decks/krenko-mob-boss'].deck);
const MINE = 'Commander\n1 Krenko, Mob Boss\n\n1 Sol Ring\n1 Black Lotus\n30 Mountain\n1 Skullclamp\n1 Dockside Extortionist\n\nSideboard\n1 Chaos Warp\n';
const MINE_CENTS = listCents(['1 Krenko, Mob Boss', '1 Sol Ring', '30 Mountain', '1 Skullclamp', '1 Dockside Extortionist']);
const LONG_NAME = 'Dain dwarves with treasure for the cabin';   // 40 characters
const HTML_NAME = '<img src=x onerror=alert(1)>';

const spill = (p, w) => p.evaluate((w) => [...document.querySelectorAll('body *')].filter(el => {
  const r = el.getBoundingClientRect();
  if (!r.width || el.closest('.scroll, datalist, script, style, details:not([open]) > :not(summary)')) return false;
  return r.right > w + 1 || r.left < -1;
}).slice(0, 5).map(el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.className ? '.' + String(el.className).split(' ')[0] : '')), w);
const wide = (p, w) => p.evaluate((w) => document.documentElement.scrollWidth > w + 1, w);
// New controls under 44 px tall or wide (an ::after tap area counts: the page is asked what sits at the edges).
const smallTaps = (p) => p.evaluate(() => [...document.querySelectorAll('#deckQuick button, #deckQuick a, #saved button, #saved summary, #deckSave button, #deckSave input, #deckPrice button, #deckPrice summary, #deckOpen a, #deckPrice .dk-cards a')]
  .filter(el => {
    if (!el.getBoundingClientRect().width || el.closest('details:not([open]) > :not(summary)')) return false;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = (dx, dy) => { const t = document.elementFromPoint(x + dx, y + dy); return t && (t === el || el.contains(t)); };
    return !(hit(0, -21) && hit(0, 21));
  }).map(el => (el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 30)));
const monoFonts = (p) => p.evaluate(() => [...document.querySelectorAll('#saved *, #deckSave *, #deckPrice *, #deckOpen *')]
  .filter(el => /mono|courier|consolas/i.test(getComputedStyle(el).fontFamily)).length);
// Waits until the page has stopped scrolling and moving (smooth scrolls and view transitions), at most 5 s.
const settle = (p) => p.evaluate(() => new Promise((done) => {
  let last = -1, still = 0;
  const t = setInterval(() => {
    // endless effects (the app look's spinning card ring, glows) never stop, so only animations that end count
    const moving = document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
    still = scrollY === last && !moving ? still + 1 : 0;
    last = scrollY;
    if (still >= 3) { clearInterval(t); done(); }
  }, 100);
  setTimeout(() => { clearInterval(t); done(); }, 5000);
}));
// How far the top of the results sits below the sticky header once a scroll has settled.
const clearOfHeader = async (p) => {
  await settle(p);
  return p.evaluate(() => document.querySelector('#facts').getBoundingClientRect().top - document.querySelector('header.top').getBoundingClientRect().bottom);
};
// 0 = the average deck, 1 = your deck (your deck is drawn first once it is compared, as the big number)
const total = (p, i) => p.locator(`#deckPrice .dk-total[data-which="${i ? 'mine' : 'avg'}"] b[data-usd]`).getAttribute('data-usd');
const MINE_B = '#deckPrice .dk-total[data-which="mine"] b';

async function search(p, commander, bracket = '') {
  await p.fill('#commander', commander);
  await p.selectOption('#bracket', bracket);
  await p.click('#go');
  await p.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 20000 });
  await p.waitForFunction(() => document.querySelector('#deckPrice .dk-totals')?.getAttribute('aria-busy') === 'false', null, { timeout: 20000 });
}
async function compare(p, text) {
  await p.fill('#mydeck', text);
  await p.click('#compare');
  await p.waitForFunction(() => !document.querySelector('#compare').disabled, null, { timeout: 20000 });
  await p.waitForFunction(() => document.querySelectorAll('#deckPrice .dk-total b[data-usd]').length === 2, null, { timeout: 20000 });
}
async function save(p, name) {
  if (name !== undefined) await p.fill('#dkName', name);
  const want = name ?? await p.inputValue('#dkName');
  await p.click('#dkSaveBtn');
  await p.waitForFunction((n) => { const t = document.querySelector('#dkSaveStatus').textContent; return /^(Saved|Replaced)/.test(t) && t.includes(n); }, want, { timeout: 5000 })
    .catch(async () => { throw new Error(`saving "${want}" did not work: ${await p.textContent('#dkSaveStatus')}`); });
  await settle(p);
}
const names = (p) => p.$$eval('#dkList .dk-row .dk-name', els => els.map(e => e.firstChild.textContent));

const fails = [];
const browser = await chromium.launch();
try {
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
    const p = followTabs(await ctx.newPage());
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => { errors.push('a pop-up opened: ' + d.message()); d.dismiss(); });
    const check = async (where) => {
      const s = await spill(p, w);
      if (s.length) fails.push(`${tag} ${where}: spills off the side: ${s.join(', ')}`);
      if (await wide(p, w)) fails.push(`${tag} ${where}: the page scrolls sideways`);
      console.log(`  ${tag} ${where}: looked at (problems so far: ${fails.length})`);   // the step-by-step record
    };
    try {
      await p.goto(BASE + '/', { waitUntil: 'networkidle' });
      // First visit: one line under the search box says where saved decks will go; the empty section is not shown too.
      if (!(await p.locator('#deckQuick .dk-quick-hint').isVisible())) fails.push(`${tag} no "Decks you save will show up here" line on the first visit`);
      if (!(await p.locator('#saved').isHidden())) fails.push(`${tag} on the first visit the empty saved section shows as well as the hint`);
      await check('home, no decks');

      // The average deck's price, and the facts clear of the header after the jump to the results.
      await search(p, 'https://edhrec.com/commanders/krenko-mob-boss');
      const gap = await clearOfHeader(p);
      if (gap < 0) fails.push(`${tag} the top of the results is under the sticky header by ${-gap} px`);
      if (Number(await total(p, 0)) * 100 !== AVG_KRENKO) fails.push(`${tag} average deck total ${await total(p, 0)}, expected ${AVG_KRENKO / 100}`);

      // Your deck: a Commander section, a sideboard and a card with no price.
      await compare(p, MINE);
      if (Math.round(Number(await total(p, 1)) * 100) !== MINE_CENTS) fails.push(`${tag} your deck total ${await total(p, 1)}, expected ${MINE_CENTS / 100}`);
      await p.click('#deckPrice button[data-cur="usd"]');
      const usdText = await p.locator(MINE_B).innerText();
      for (const [cur, rate, sign] of [['thb', 32.5, '฿'], ['aud', 1.5, 'A$']]) {
        await p.click(`#deckPrice button[data-cur="${cur}"]`);
        const shown = await p.locator(MINE_B).innerText();
        const want = sign + Math.round(MINE_CENTS * rate / 100).toLocaleString('en-US');
        if (shown !== want) fails.push(`${tag} your deck in ${cur}: "${shown}", expected "${want}"`);
        if (await p.locator(`#deckPrice button[data-cur="${cur}"]`).getAttribute('aria-pressed') !== 'true') fails.push(`${tag} the ${cur} button is not shown as pressed`);
      }
      await p.click('#deckPrice button[data-cur="usd"]');
      if (await p.locator(MINE_B).innerText() !== usdText) fails.push(`${tag} switching back to US$ does not give the same total`);
      await p.click('#deckPrice details.dk-more > summary');
      if (!/No price found in your deck for: Black Lotus/.test(await p.locator('#deckPrice').innerText())) fails.push(`${tag} the fold-out does not name Black Lotus as having no price`);
      if (/Chaos Warp/.test(await p.locator('#deckPrice details.dk-all[data-all="mine"]').innerText().catch(() => ''))) fails.push(`${tag} a sideboard card is priced as part of the deck`);
      await check('price card open');

      // The brackets table gets a "Deck price" row: every column priced, "You" included, and on a phone it still fits.
      // First a list whose cards are all in the average deck: every card is known, so the compare ends at once (a timing
      // case that once left the "You" price at "…").
      await compare(p, '1 Krenko, Mob Boss\n1 Sol Ring\n30 Mountain\n');
      await p.click('#crossGo');
      await p.waitForFunction(() => { const r = document.querySelector('#cross tr.dk-crossrow'); return r && !/…/.test(r.textContent); }, null, { timeout: 20000 })
        .catch(async () => fails.push(`${tag} the brackets table's Deck price row did not finish: ${await p.locator('#cross tr.dk-crossrow').innerText().catch(() => 'no row')}`));
      const xr = await p.evaluate(() => { const s = document.querySelector('#cross .scroll'); const r = document.querySelector('#cross tr.dk-crossrow'); return { over: s.scrollWidth - s.clientWidth, cells: r ? r.cells.length : 0, head: document.querySelector('#cross thead tr').cells.length }; });
      if (xr.cells !== xr.head) fails.push(`${tag} the Deck price row has ${xr.cells} cells under ${xr.head} headings`);
      if (w <= 480 && xr.over > 1) fails.push(`${tag} with the Deck price row the brackets table is ${xr.over} px too wide for the phone`);
      await check('brackets table with prices');
      if (w === 375 || w === 975 || w === 1366) await p.locator('#across').screenshot({ path: `${out}decks-brackets-${tag}.png` });
      await compare(p, MINE);
      if (w === 375 || w === 1366) await p.locator('#deckPrice').screenshot({ path: `${out}decks-price-${tag}.png` });

      // "Save this deck" in the price card leads to the name box; once saved it goes away.
      await p.click('#deckPrice [data-act="to-save"]');
      await settle(p);
      if (await p.evaluate(() => document.activeElement?.id) !== 'dkName') fails.push(`${tag} "Save this deck" in the price card did not lead to the name box`);
      if (await p.evaluate(() => { const r = document.querySelector('#deckSave').getBoundingClientRect(); const bar = document.querySelector('#mbar'); const bottom = bar && !bar.hidden && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight; return r.top < 0 || r.bottom > bottom; })) fails.push(`${tag} after "Save this deck" the save box is not fully on screen`);

      // The price card's "Save this deck" took us to the save box: the bar's own Save steps aside meanwhile.
      if (await p.locator('#dkBarSave').isVisible()) fails.push(`${tag} the bar's "Save this deck" shows while the save box is on screen`);
      // Phones (upright or sideways): the bottom bar has "Save this deck" while the list is not saved and no other Save
      // is in sight; it leads to the name box, which ends above the bar (the whole box where the screen is tall enough).
      // Wide screens: never.
      // Back up the page, but not onto the search form: in the app look the phone bar steps aside while the form is on screen.
      await p.evaluate(() => { const top = document.querySelector('#results'); if (document.documentElement.classList.contains('in-app') && top) top.scrollIntoView({ block: 'start', behavior: 'instant' }); else window.scrollTo(0, 0); });
      await settle(p);
      if (w < 700) {
        if (!(await p.locator('#mbar #dkBarSave').isVisible())) fails.push(`${tag} the bottom bar has no "Save this deck" for an unsaved list`);
        else {
          await p.click('#mbar #dkBarSave');
          await settle(p);
          if (await p.evaluate(() => document.activeElement?.id) !== 'dkName') fails.push(`${tag} the bottom bar's "Save this deck" did not lead to the name box`);
          const what = h > 500 ? '#deckSave' : '#dkName';
          if (await p.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); const top = document.querySelector('header.top').getBoundingClientRect().bottom; return r.top < top - 1 || r.bottom > document.querySelector('#mbar').getBoundingClientRect().top; }, what)) fails.push(`${tag} after the bar's "Save this deck" the ${h > 500 ? 'save box' : 'name box'} is not fully between the header and the bar`);
          if (await p.locator('#dkBarSave').isVisible()) fails.push(`${tag} the bar's "Save this deck" still shows once the save box is on screen`);
          const one = await p.evaluate(() => { const b = document.querySelector('#mbar'); return b.getBoundingClientRect().height; });
          if (h <= 500 && one > 90) fails.push(`${tag} on a sideways phone the bar is ${Math.round(one)} px tall (its Save should sit beside Brackets)`);
        }
        await p.locator('#deckPrice [data-act="to-save"]').scrollIntoViewIfNeeded();
        await settle(p);
        if (await p.locator('#dkBarSave').isVisible()) fails.push(`${tag} two "Save this deck" buttons show at once (price card and bar)`);
      } else if (await p.locator('#dkBarSave').isVisible()) fails.push(`${tag} the phone bar's "Save this deck" shows on a wide screen`);

      // Save, reload, and the deck is still there.
      if (await p.inputValue('#dkName') !== 'Krenko, Mob Boss') fails.push(`${tag} the suggested name is "${await p.inputValue('#dkName')}"`);
      await save(p);
      if (await p.locator('#deckPrice [data-act="to-save"]').count()) fails.push(`${tag} "Save this deck" is still in the price card after saving`);
      if (await p.locator('#dkBarSave').count()) fails.push(`${tag} the bottom bar still offers "Save this deck" after saving`);
      await p.reload({ waitUntil: 'networkidle' });
      if ((await names(p)).join('|') !== 'Krenko, Mob Boss') fails.push(`${tag} after a reload the saved decks are: ${(await names(p)).join(', ')}`);

      // More decks: a second commander, a partner pair under a 40-letter name, and names that need care.
      await search(p, 'Chulane, Teller of Tales');
      await compare(p, '1 Chulane, Teller of Tales\n1 Sol Ring\n1 Cultivate\n1 Toxic Deluge\n35 Forest\n');
      if (!(await p.locator('#deckPrice details.dk-more').getAttribute('open') !== null)) await p.click('#deckPrice details.dk-more > summary');
      if (!/No price found in your deck for: Toxic Deluge/.test(await p.locator('#deckPrice').innerText())) fails.push(`${tag} Chulane: Toxic Deluge is not named as having no price: ${(await p.locator('#deckPrice').innerText()).replace(/\s+/g, ' ').slice(0, 300)}`);
      await save(p);
      await search(p, 'Thrasios, Triton Hero + Tymna the Weaver');
      await compare(p, '1 Thrasios, Triton Hero\n1 Tymna the Weaver\n1 Sol Ring\n1 Rhystic Study\n30 Island\n');
      await save(p, LONG_NAME);
      await search(p, 'Krenko, Mob Boss', 'core');
      if (await p.inputValue('#dkName') !== 'Krenko, Mob Boss 2') fails.push(`${tag} the next Krenko name offered is "${await p.inputValue('#dkName')}"`);
      await compare(p, MINE + '1 Goblin Chieftain\n');
      await save(p, HTML_NAME);
      const list = await names(p);
      if (list.length !== 4 || list[0] !== HTML_NAME || !list.includes(LONG_NAME)) fails.push(`${tag} saved decks are: ${list.join(' | ')}`);
      if (await p.locator('#dkList .dk-name img, #deckQuick .dk-chip-name img').count()) fails.push(`${tag} a deck name became a picture on the page`);
      await check('four saved decks');
      const quick = await p.$$eval('#deckQuick .dk-chip-name', els => els.map(e => e.textContent));
      if (quick.length !== 4 || quick[0] !== HTML_NAME) fails.push(`${tag} the quick-open buttons are: ${quick.join(' | ')}`);
      if (w === 375 || w === 1366 || w === 320) await p.locator('#saved').screenshot({ path: `${out}decks-list-${tag}.png` });

      // Home screen: the quick buttons stand in for the list, so the decks are not shown twice; "See all" shows it.
      await p.reload({ waitUntil: 'networkidle' });
      if (!(await p.locator('#saved').isHidden())) fails.push(`${tag} on the home screen the full saved list shows under the quick buttons`);
      await p.click('#deckQuick [data-act="all"]');
      await settle(p);
      if (await p.locator('#saved').isHidden()) fails.push(`${tag} "See all" did not show the saved list`);
      if (await p.getAttribute('#deckQuick [data-act="all"]', 'aria-expanded') !== 'true') fails.push(`${tag} "See all" does not say the list is shown`);
      if (await p.evaluate(() => document.activeElement?.id) !== 'dkSavedTitle') fails.push(`${tag} "See all" did not move to the saved list`);
      await check('home, saved list shown');

      // Open a deck: the search and the list come back, and the results land clear of the header.
      await p.locator(`#dkList button[aria-label="Open ${LONG_NAME}"]`).click();
      await p.waitForFunction(() => !document.querySelector('#deckOpen').hidden && document.activeElement?.id === 'deckOpen', null, { timeout: 20000 });
      if (!/Tymna the Weaver/.test(await p.inputValue('#mydeck'))) fails.push(`${tag} opening the partner deck did not bring its list back`);
      if (!(await p.locator('#deckOpen').innerText()).includes(LONG_NAME)) fails.push(`${tag} the open deck line does not name the deck`);
      const gap2 = await clearOfHeader(p);
      if (gap2 < 0) fails.push(`${tag} after Open the results are under the sticky header by ${-gap2} px`);
      await check('deck opened');

      // Rename by keyboard: a taken name is refused, Escape cancels, a free name is kept.
      const row = (n) => p.locator('#dkList .dk-row').filter({ has: p.locator('.dk-name', { hasText: n }) });
      await row('Krenko, Mob Boss').first().locator('summary[data-act="menu"]').click();
      { const s = await spill(p, w); if (s.length) fails.push(`${tag} the open ⋯ menu spills off the side: ${s.join(', ')}`); }
      // The open menu is on top: what sits at the middle of Rename and Delete is that button, not the next row.
      for (const act of ['rename', 'delete']) {
        const covered = await row('Krenko, Mob Boss').first().locator(`.dk-menu-pop [data-act="${act}"]`).evaluate((b) => { const r = b.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return at && !b.contains(at) ? (at.className || at.tagName) : ''; });
        if (covered) fails.push(`${tag} the open ⋯ menu's ${act} is covered by ${covered}`);
      }
      await row('Krenko, Mob Boss').first().locator('[data-act="rename"]').click();
      const field = p.locator('#dkList .dk-rename input');
      await field.fill('chulane, teller of tales');
      await field.press('Enter');
      await settle(p);
      if (!/already called/.test(await p.locator('#dkList').innerText())) fails.push(`${tag} renaming to a taken name was not refused`);
      await field.press('Escape');
      if (await p.locator('#dkList .dk-rename').count()) fails.push(`${tag} Escape did not close the rename box`);
      await row('Krenko, Mob Boss').first().locator('summary[data-act="menu"]').click();
      await row('Krenko, Mob Boss').first().locator('[data-act="rename"]').click();
      await p.locator('#dkList .dk-rename input').fill('Goblin storm');
      await p.locator('#dkList .dk-rename input').press('Enter');
      await settle(p);
      if (!(await names(p)).includes('Goblin storm')) fails.push(`${tag} the rename to "Goblin storm" did not stick`);

      // Delete and undo: Undo gets the focus, the deck comes back in its place, and the focus goes to its Open.
      const before = await names(p);
      await row('Goblin storm').locator('summary[data-act="menu"]').click();
      await row('Goblin storm').locator('[data-act="delete"]').click();
      await p.waitForSelector('#dkList .dk-gone [data-act="undo"]:focus', { timeout: 3000 }).catch(() => {});
      if (await p.evaluate(() => document.activeElement?.dataset.act) !== 'undo') fails.push(`${tag} after Delete the focus is not on Undo`);
      // one "Deleted" line on screen (the row's), while the status line still reads it out
      const st = await p.evaluate(() => { const e = document.querySelector('#dkStatus'); const r = e.getBoundingClientRect(); return { text: e.textContent, big: r.width > 2 && r.height > 2 }; });
      if (!/^Deleted /.test(st.text) || st.big) fails.push(`${tag} after Delete the status line should read "Deleted…" out but not show it (text "${st.text}", shown ${st.big})`);
      await p.keyboard.press('Enter');
      await p.waitForSelector('#dkList .dk-gone', { state: 'detached', timeout: 3000 }).catch(() => {});
      await p.waitForTimeout(300);
      if ((await names(p)).join('|') !== before.join('|')) fails.push(`${tag} Undo did not put the deck back in its place`);
      if (await p.evaluate(() => document.activeElement?.dataset.act) !== 'open') fails.push(`${tag} after Undo the focus is not on Open`);

      await settle(p);
      const taps = await smallTaps(p);
      if (taps.length) fails.push(`${tag} controls under 44 px: ${[...new Set(taps)].slice(0, 6).join(', ')}`);
      if (await monoFonts(p)) fails.push(`${tag} a typewriter font in the new parts`);

      if (DEEP.has(tag)) {
        // Replacing a saved deck by its name needs a second tap.
        await search(p, 'Krenko, Mob Boss');
        await compare(p, MINE + '1 Lightning Bolt\n');
        await p.fill('#dkName', 'GOBLIN storm');
        await p.click('#dkSaveBtn');
        if (!/Tap again/i.test(await p.locator('#deckSave').innerText())) fails.push(`${tag} replacing a deck by its name did not ask for a second tap`);
        await p.click('#dkSaveBtn');
        await p.waitForFunction(() => /^Replaced/.test(document.querySelector('#dkSaveStatus').textContent), null, { timeout: 5000 });
        if ((await names(p)).length !== 4) fails.push(`${tag} a replace changed the number of saved decks`);

        // Open while an unsaved list is in the box: a second tap is asked for first.
        await p.fill('#mydeck', '1 Sol Ring\n1 Mountain\n');
        await row('Chulane, Teller of Tales').locator('[data-act="open"]').click();
        if (!(await p.locator('#dkList [data-act="open-yes"]').count())) fails.push(`${tag} opening over an unsaved list did not ask first`);
        await p.locator('#dkList [data-act="open-no"]').click();
        if (await p.inputValue('#mydeck') !== '1 Sol Ring\n1 Mountain\n') fails.push(`${tag} "Keep my list" did not keep the list`);

        // Prices that fail, then come back with "Try again".
        let down = true;
        await p.route('**/api/prices', r => (down ? r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"Scryfall did not answer with prices. Try again in a minute."}' }) : r.continue()));
        await p.reload({ waitUntil: 'networkidle' });
        await p.fill('#commander', 'Chulane, Teller of Tales');
        await p.click('#go');
        await p.waitForSelector('#deckPrice .dk-fail', { timeout: 20000 });
        await check('prices failed');
        down = false;
        await p.click('#deckPrice [data-act="retry"]');
        await p.waitForFunction(() => document.querySelector('#deckPrice .dk-total b[data-usd]'), null, { timeout: 20000 });
        if (await p.locator('#deckPrice .dk-fail').count()) fails.push(`${tag} "Try again" left the failure note up`);
        await p.unroute('**/api/prices');

        // Another tab saves a deck: this one shows it without a reload.
        const other = followTabs(await ctx.newPage());
        await other.goto(BASE + '/', { waitUntil: 'networkidle' });
        await other.evaluate(() => {
          const s = JSON.parse(localStorage.getItem('cdb.decks'));
          s.decks.unshift({ ...s.decks[0], id: 'othertab1', name: 'From the other tab', saved: new Date().toISOString() });
          localStorage.setItem('cdb.decks', JSON.stringify(s));
        });
        await p.waitForFunction(() => [...document.querySelectorAll('#dkList .dk-name')].some(e => e.firstChild.textContent === 'From the other tab'), null, { timeout: 5000 })
          .catch(() => fails.push(`${tag} a deck saved in another tab did not show up`));
        await other.close();

        // Storage that cannot be read, or is full, says so in words.
        await p.evaluate(() => localStorage.setItem('cdb.decks', '{broken'));
        await p.reload({ waitUntil: 'networkidle' });
        if (!/could not be read/.test(await p.locator('#saved').innerText())) fails.push(`${tag} broken saved data is not explained`);
        if (await p.evaluate(() => localStorage.getItem('cdb.decks.broken')) !== '{broken') fails.push(`${tag} broken saved data was not copied aside`);
        await p.evaluate(() => { localStorage.removeItem('cdb.decks'); Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; });
        await search(p, 'Krenko, Mob Boss');
        await compare(p, MINE);
        await p.click('#dkSaveBtn');
        if (!/full/i.test(await p.locator('#deckSave').innerText())) fails.push(`${tag} a full storage is not explained when saving`);
        await check('storage full');
      }
      if (errors.length) fails.push(`${tag} script errors: ${errors.slice(0, 3).join(' | ')}`);
    } catch (e) {
      fails.push(`${tag}: ${e.message.split('\n').slice(0, 3).join(' | ')}`);
      await p.screenshot({ path: `${out}decks-failed-${tag}.png`, fullPage: true }).catch(() => {});
    }
    await ctx.close();
  }

  // The main steps again with reduced motion, at one phone and one laptop size.
  for (const [w, h] of [[375, 812], [1366, 768]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const p = followTabs(await ctx.newPage());
    try {
      await p.goto(BASE + '/', { waitUntil: 'networkidle' });
      await search(p, 'Krenko, Mob Boss');
      await compare(p, MINE);
      await save(p);
      await p.locator('#dkList summary[data-act="menu"]').click();
      await p.locator('#dkList [data-act="delete"]').click();
      await p.locator('#dkList [data-act="undo"]').click();
      if ((await names(p)).length !== 1) fails.push(`${w}x${h} reduced motion: delete and undo did not work`);
    } catch (e) {
      fails.push(`${w}x${h} reduced motion: ${e.message.split('\n')[0]}`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(fails.length ? 'SAVED DECKS LAYOUT FAILED:\n  ' + fails.join('\n  ') : `SAVED DECKS LAYOUT PASSED: ${SIZES.length} sizes, and reduced motion at 2`);
process.exit(fails.length ? 1 : 0);
