// LAYOUT BOT (from the Master Backbone app-tests kit): runs the app on mock data and checks every main
// screen at 320/360/375/390/412 px phones, an 800 px tablet and a phone held sideways.
// Fails on: a screen that will not open, anything spilling off the side, sideways scroll, a price that does not
// fit its row, cut-off tracker names or badges, an out mark outside its tile or over the life total, a small
// link with no 40 px tap area, a wrong compare count or filter label, a typewriter font, a script error.
// Run: npm run test:layout   (needs Playwright + Chromium; screenshots go to test/out/)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { followTabs } from './open-tab.js';

const { chromium } = createRequire(import.meta.url)('playwright'); // CommonJS, so a global install is found too
const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(out, { recursive: true });
const PORT = 3456;
const CORE_SIZES = new Set(['320x568', '375x812', '975x800', '1366x768']);
const SIZES = [[320, 568], [360, 640], [360, 740], [375, 667], [375, 812], [390, 844], [412, 915], [800, 1280], [975, 800], [1366, 768], [780, 360], [568, 320]];

const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));

// Everything wider than the screen, except inside a sideways-scrolling box.
const spill = (p, w) => p.evaluate((w) => [...document.querySelectorAll('body *')]
  .filter(el => {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest('.scroll, datalist, script, style')) return false;
    return r.right > w + 1 || r.left < -1;
  })
  .slice(0, 5).map(el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.className ? '.' + String(el.className).split(' ')[0] : '')), w);

// True when the page is wider than the screen (it would scroll sideways).
const wide = (p, w) => p.evaluate((w) => document.documentElement.scrollWidth > w + 1, w);
// Links whose tap area is under 40 px tall: tested by asking the page what sits 19 px above and below the middle.
// In the app look a loading panel covers the page while a search finishes; measure once it has gone.
const settled = (p) => p.waitForFunction(() => !document.querySelector('.afx-load:not([hidden])'), null, { timeout: 5000 }).catch(() => {});
const smallTaps = async (p, sel) => { await settled(p); return taps(p, sel); };
const taps = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter(el => {
  if (!el.getBoundingClientRect().width) return false;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });   // elementFromPoint only sees what is on screen
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = (dy) => { const t = document.elementFromPoint(x, y + dy); return t && (t === el || el.contains(t)); };
  return !(hit(-19) && hit(19));
}).map(el => (el.textContent || '').trim().slice(0, 24)), sel);
// Tracker text that is cut off with "…" (names, commanders, badges).
const cut = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)]
  .filter(el => el.getBoundingClientRect().width && el.scrollWidth > el.clientWidth + 1).map(el => el.textContent.trim().slice(0, 24)), sel);

// Out marks: each must sit inside its tile and clear of the life total's digits.
const outMarks = (p) => p.evaluate(() => [...document.querySelectorAll('.panel.out')].map(pn => {
  const a = pn.getBoundingClientRect(), b = pn.querySelector('.outmark').getBoundingClientRect();
  const range = document.createRange(); range.selectNodeContents(pn.querySelector('.num'));
  const n = range.getBoundingClientRect(), pad = n.height * 0.1;   // the digits fill nearly all of their line box
  const overNum = b.left < n.right && b.right > n.left && b.top < n.bottom - pad && b.bottom > n.top + pad;
  const overBadge = [...pn.querySelectorAll('.b')].some(el => { const r = el.getBoundingClientRect(); return getComputedStyle(el).visibility !== 'hidden' && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; });
  return { text: pn.querySelector('.outmark').textContent, inside: b.width > 0 && b.left >= a.left - 1 && b.right <= a.right + 1 && b.top >= a.top && b.bottom <= a.bottom, overNum, overBadge };
}));

const fails = [];
// Light mode (zac's choice, 5 Dec): these parts must have a light background, not dark green.
const dark = (p, sels) => p.evaluate((sels) => sels.filter(sel => {
  const el = document.querySelector(sel); if (!el) return false;
  const lum = (c) => { const m = c.match(/[\d.]+/g); if (!m || (m[3] !== undefined && Number(m[3]) === 0)) return null; const [r, g, b] = m.map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (let n = el; n; n = n.parentElement) { const cs = getComputedStyle(n); const l = lum(cs.backgroundColor); if (l != null) return l < 170; if (cs.backgroundImage !== 'none') return false; }
  return false;
}), sels);
// The app look (zac, 8 Dec 2026: "Full app look on the website too") is dark glass, so there the rule is readable
// text, not a light background: each part's text against the first solid background behind it, 4.5:1 or more.
const lowContrast = (p, sels) => p.evaluate((sels) => sels.filter(sel => {
  const el = document.querySelector(sel); if (!el) return false;
  const rgb = (c) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : null; };
  const L = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const fg = rgb(getComputedStyle(el).color);
  for (let n = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n); const bg = rgb(cs.backgroundColor);
    if (bg && (bg[3] === undefined || bg[3] >= 0.5)) { const [a, b] = [L(fg), L(bg)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05) < 4.5; }
    if (cs.backgroundImage !== 'none') return false;   // a picture or gradient: the contrast tool checks those
  }
  return false;
}), sels);
const browser = await chromium.launch();
try {
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`;
    // Reduced motion turns off the page's smooth scrolling, which made every click wait about 2 s for the page to settle.
    // The checks measure the page at rest, so they see the same layout; the bot then finishes well inside the
    // automatic check's 4-minute limit (about 1 min 40 s here, against 4 min 20 s before).
    const p = followTabs(await browser.newPage({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }));
    p.on('pageerror', e => fails.push(`${tag}: script error: ${e.message}`));
    // After a search the phone layout folds Bracket and Budget away until the name box is tapped, as a person would.
    const pickBracket = async (v) => { if (await p.isHidden('#bracket')) await p.click('#commander'); await p.selectOption('#bracket', v); };
    try {
      // The plain website look (?app=0) keeps zac's light-mode rule: light header, footer and search form, dark hero text.
      const web = followTabs(await browser.newPage({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }));
      await web.goto(`http://localhost:${PORT}/?app=0`);
      const dk = await dark(web, ['header.top', 'footer', 'form.quick']);
      if (dk.length) fails.push(`${tag} website look dark where light mode wants light: ${dk.join(', ')}`);
      // The hero is a gradient, so check its text instead: light text means a dark band.
      if (await web.$eval('.hero', el => { const [r, g, b] = getComputedStyle(el).color.match(/\d+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 128; })) fails.push(`${tag} website look hero band is dark (light text)`);
      // Finder pages, website look: the headline and intro sit on the glass panel, not straight on the photo (8 Dec 2026).
      for (const pg of ['find.html', 'find-sealed.html', 'find-deals.html']) {
        await web.goto(`http://localhost:${PORT}/${pg}?app=0`);
        const onPanel = await web.evaluate(() => { const wr = document.querySelector('.hero .wrap'), c = document.querySelector('.hero .hero-copy'); if (!wr || !c) return true;
          const b = getComputedStyle(wr, '::before'), row = Number(getComputedStyle(c).gridRowStart);
          return b.content !== 'none' && Number(b.gridRowStart) <= row && Number(b.gridRowEnd) > row; });
        if (!onPanel) fails.push(`${tag} website look ${pg}: the headline sits straight on the photo (not on its panel)`);
      }
      await web.close();
      // Everyone else gets the app look by default.
      await p.goto(`http://localhost:${PORT}/`);
      if (!(await p.evaluate(() => document.documentElement.classList.contains('in-app')))) fails.push(`${tag} the home page does not open in the app look`);
      const lc = await lowContrast(p, ['header.top', 'footer', 'form.quick', '.hero h1']);
      if (lc.length) fails.push(`${tag} app look text hard to read (under 4.5:1): ${lc.join(', ')}`);
      if ((await spill(p, w)).length) fails.push(`${tag} home spills: ${(await spill(p, w)).join(', ')}`);
      // The header's section links lead nowhere until there are results, so they stay hidden until then.
      if (await p.locator('nav.links').isVisible()) fails.push(`${tag} header section links show before a search`);
      // The brand's own words (not just its box) must end before the Theme button: a long word can spill out of a narrow box
      // (8 Dec 2026: "Deckbuilder" ran under the Theme button on 390 px phones once the Wishlist pill joined the header).
      const brandRun = await p.evaluate(() => { const br = document.querySelector('header.top .brand'), lb = document.querySelector('header.top .look-btn');
        if (!br || !lb || !lb.offsetParent) return 0; const r = document.createRange(); r.selectNodeContents(br);
        return Math.max(0, Math.max(...[...r.getClientRects()].map(x => x.right)) - lb.getBoundingClientRect().left); });
      if (brandRun > 1) fails.push(`${tag} header brand words run ${Math.round(brandRun)} px under the Theme button`);
      const ph = await p.$eval('#commander', el => { const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(el).font; return c.measureText(el.placeholder).width > el.clientWidth; });
      if (ph) fails.push(`${tag} commander hint text is cut off`);
      // A field under 16 px makes iPhones zoom the page on focus.
      if (w <= 640) { const small = await p.$$eval('input:not([type=hidden]), select, textarea', els => els.filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id || e.name || e.tagName)); if (small.length) fails.push(`${tag} fields under 16 px (iPhone zooms): ${small.join(', ')}`); }
      const homeTaps = await smallTaps(p, 'header.top a');
      if (homeTaps.length) fails.push(`${tag} home small tap areas: ${homeTaps.join(', ')}`);
      // Directions: chips with deck counts, a tap reloads the page for that direction and tells the page (cdb:theme).
      await p.evaluate(() => { window.__themes = []; document.addEventListener('cdb:theme', e => window.__themes.push(e.detail)); });
      await p.fill('#commander', 'Krenko, Mob Boss');
      await p.click('#go');
      await p.waitForSelector('#results:not([hidden]) #dirChips .chip', { timeout: 5000 });
      const chips = await p.$$eval('#dirChips .chip', els => els.map(e => [e.dataset.theme, e.getAttribute('aria-pressed'), e.textContent.trim()]));
      if (chips.length !== 6 || chips[0][1] !== 'true' || !/^All decks/.test(chips[0][2]) || !/Goblins\s*4,100/.test(chips[1][2])) fails.push(`${tag} direction chips wrong: ${JSON.stringify(chips)}`);
      const chipTaps = await smallTaps(p, '#dirChips .chip, #dirMore');
      if (chipTaps.length) fails.push(`${tag} direction chips under 40 px tall: ${chipTaps.join(', ')}`);
      await p.click('#dirChips .chip[data-theme="goblins"]');
      await p.waitForFunction(() => document.querySelector('.chip[data-theme="goblins"]')?.getAttribute('aria-pressed') === 'true' && !document.querySelector('.chip').disabled, null, { timeout: 5000 })
        .catch(() => fails.push(`${tag} tapping a direction did not select it`));
      const dir = await p.evaluate(() => ({ info: document.querySelector('#dirInfo').innerText, cmdr: document.querySelector('#cmdr').textContent, facts: document.querySelector('#facts').textContent, ev: window.__themes.at(-1) }));
      if (!/What it changes/i.test(dir.info) || !/Cards that define it/i.test(dir.info) || !/Goblin Chieftain/.test(dir.info)) fails.push(`${tag} direction details missing: "${dir.info.replace(/\s+/g, ' ').slice(0, 120)}"`);
      if (!/Direction: Goblins/.test(dir.cmdr) || !/4,100/.test(dir.facts)) fails.push(`${tag} the page does not follow the direction (commander card or facts)`);
      if (dir.ev?.slug !== 'goblins' || dir.ev?.count !== 4100) fails.push(`${tag} cdb:theme event wrong: ${JSON.stringify(dir.ev)}`);
      const dirSpill = await spill(p, w);
      if (dirSpill.length) fails.push(`${tag} direction card spills: ${dirSpill.join(', ')}`);
      await p.screenshot({ path: `${out}${tag}-direction.png`, fullPage: false });
      // Hidden gems: lesser-played cards, a switch for interactive ones (only tagged cards stay), no spill, real tap areas.
      const gemRows = await p.$$eval('#gemsList li:not(.empty)', els => els.map(e => [e.querySelector('h3')?.textContent.trim(), e.querySelectorAll('.gtag').length]));
      if (gemRows.length < 3 || gemRows.some(([n]) => /Goblin Chieftain|Skullclamp|Mountain|Krenko/.test(n))) fails.push(`${tag} hidden gems wrong: ${JSON.stringify(gemRows)}`);
      await p.check('#gemsInteractive');
      const tagged = await p.$$eval('#gemsList li:not(.empty)', els => els.map(e => e.querySelectorAll('.gtag:not(.own)').length));
      if (!tagged.length || tagged.some(t => !t) || tagged.length >= gemRows.length) fails.push(`${tag} interactive switch did not keep only tagged gems: ${JSON.stringify(tagged)} of ${gemRows.length}`);
      await p.uncheck('#gemsInteractive');
      const gemTaps = await smallTaps(p, '.toggle, #gemsMore:not([hidden])');
      if (gemTaps.length) fails.push(`${tag} hidden gems small tap areas: ${gemTaps.join(', ')}`);
      const gemSpill = await spill(p, w);
      if (gemSpill.length) fails.push(`${tag} hidden gems spill: ${gemSpill.join(', ')}`);
      await p.locator('#gems').screenshot({ path: `${out}${tag}-gems.png` });
      // Cards you love: add one, see why it fits, lesser-played cards played with both (each once), cards that tie
      // the two together; refuse the commander and a repeat; remove with the chip.
      await p.fill('#loveInput', 'Skullclamp');
      await p.click('#loveForm button[type=submit]');
      await p.waitForFunction(() => document.querySelector('#lovePanels .ltiles') && document.querySelector('#love').dataset.combos === 'done', null, { timeout: 8000 })
        .catch(() => fails.push(`${tag} adding a loved card showed no panel`));
      const lv = await p.evaluate(() => ({
        head: document.querySelector('#lovePanels h3')?.textContent, why: document.querySelector('#lovePanels .why')?.textContent || '',
        tiles: [...document.querySelectorAll('#lovePanels .ltiles')].map(u => [...u.querySelectorAll('.tname')].map(e => e.textContent)),
      }));
      if (lv.head !== 'Skullclamp' || lv.why.length < 20) fails.push(`${tag} loved card panel wrong: ${JSON.stringify(lv)}`);
      if (JSON.stringify(lv.tiles[0]) !== JSON.stringify(['Disrupt Decorum', 'Vandalblast', 'Brash Taunter'])) fails.push(`${tag} played-with-both cards wrong (want lesser-played, least played first, in colour): ${JSON.stringify(lv.tiles)}`);
      if (!(lv.tiles[1] || []).includes('Siege-Gang Commander') || (lv.tiles[1] || []).includes('Goblin Chieftain') || (lv.tiles[1] || []).includes('Goblin Gaveleer')) fails.push(`${tag} tie cards wrong: ${JSON.stringify(lv.tiles[1])}`);
      for (const [name, want] of [['Skullclamp', /in your list already/], ['Krenko, Mob Boss', /your commander already/], ['Zzzz Not A Card', /doesn't know/]]) {
        await p.fill('#loveInput', name);
        await p.click('#loveForm button[type=submit]');
        await p.waitForFunction((src) => new RegExp(src).test(document.querySelector('#loveStatus').textContent), want.source, { timeout: 5000 })
          .catch(async () => fails.push(`${tag} adding "${name}" should say ${want}: got "${await p.textContent('#loveStatus')}"`));
      }
      const loveTaps = await smallTaps(p, '#loveChips .chip, #loveForm button, #loveInput');
      if (loveTaps.length) fails.push(`${tag} cards-you-love small tap areas: ${loveTaps.join(', ')}`);
      const loveSpill = await spill(p, w);
      if (loveSpill.length) fails.push(`${tag} cards-you-love spills: ${loveSpill.join(', ')}`);
      await p.locator('#love').screenshot({ path: `${out}${tag}-love.png` });
      // A 6th card is refused with a line; then every card comes off again.
      for (const name of ['Sol Ring', 'Arcane Signet', 'Cultivate', 'Lightning Bolt']) {
        await p.fill('#loveInput', name);
        await p.click('#loveForm button[type=submit]');
        await p.waitForFunction((n) => document.querySelector('#loveStatus').textContent === `Added ${n}.`, name, { timeout: 5000 }).catch(() => fails.push(`${tag} could not add ${name}`));
      }
      await p.fill('#loveInput', 'Beast Within');
      await p.click('#loveForm button[type=submit]');
      if (!/up to 5 cards/.test(await p.textContent('#loveStatus')) || (await p.$$eval('#loveChips .chip', els => els.length)) !== 5) fails.push(`${tag} a 6th loved card was not refused`);
      for (const name of ['Sol Ring', 'Arcane Signet', 'Cultivate', 'Lightning Bolt']) await p.click(`#loveChips .chip[data-remove="${name}"]`);
      await p.click('#loveChips .chip[data-remove="Skullclamp"]');
      if (await p.$$eval('#lovePanels > *', els => els.length) !== 0) fails.push(`${tag} removing a loved card left its panel`);
      if ((await p.evaluate(() => localStorage.getItem('cdb.loved.krenko-mob-boss'))) !== '[]') fails.push(`${tag} removing a loved card did not forget it`);
      // Build the core: pick a gem, build, 99 cards with a reason each, notes for what the small mock lists could not fill,
      // no spill, real tap areas; picks are kept; a change of picks marks the result stale.
      // At four sizes only (smallest phone, phone, tablet, laptop): the bot must stay inside the automatic check's 4 minutes.
      if (CORE_SIZES.has(tag)) {
      await p.uncheck('#gemsInteractive');
      const gem = await p.$eval('#gemsList button.gpick', b => b.dataset.gem);
      await p.click(`#gemsList button.gpick[data-gem="${gem}"]`);
      if (await p.$eval(`#gemsList button.gpick[data-gem="${gem}"]`, b => b.getAttribute('aria-pressed')) !== 'true') fails.push(`${tag} gem pick button did not press`);
      if (!JSON.parse(await p.evaluate(() => localStorage.getItem('cdb.gems.krenko-mob-boss')) || '[]').includes(gem)) fails.push(`${tag} gem pick not kept`);
      if (!/1 gem you picked/.test(await p.textContent('#coreLede'))) fails.push(`${tag} core lede does not count the gem`);
      // Opening the Build the core page builds it once by itself; its button must stay, so changed picks can be built again.
      if (await p.isHidden('#coreGo')) fails.push(`${tag} the "Build the core" button is gone once the page has built the core, so changed picks cannot be built again`);
      await p.click('#coreGo');
      await p.waitForFunction(() => /^Built/.test(document.querySelector('#coreStatus').textContent) || document.querySelector('#coreStatus').classList.contains('error'), null, { timeout: 15000 })
        .catch(() => fails.push(`${tag} the core did not build`));
      const coreInfo = await p.evaluate(() => ({
        status: document.querySelector('#coreStatus').textContent, total: document.querySelector('#love').dataset.core,
        cards: [...document.querySelectorAll('#coreList li')].map(li => [li.firstElementChild?.textContent, li.querySelector('small')?.textContent || '']),
        notes: [...document.querySelectorAll('#coreNotes li')].map(l => l.textContent),
        first: document.querySelector('#coreList h3')?.textContent,
      }));
      if (coreInfo.total !== '99' || !/^Built 99 cards/.test(coreInfo.status)) fails.push(`${tag} core is not 99 cards: ${coreInfo.status} (${coreInfo.total})`);
      if (!coreInfo.cards.some(([n]) => n === gem) || !/^Your picks/.test(coreInfo.first || '')) fails.push(`${tag} the picked gem does not lead the core`);
      if (coreInfo.cards.some(([n, r]) => !n || r.length < 8)) fails.push(`${tag} a core card has no reason`);
      if (coreInfo.cards.some(([n]) => /Krenko, Mob Boss/.test(n))) fails.push(`${tag} the commander is in the 99`);
      if (!coreInfo.notes.some(n => /extra basic lands?: EDHREC's card lists for Krenko ran out/.test(n))) fails.push(`${tag} core notes do not say the lists ran out: ${JSON.stringify(coreInfo.notes)}`);
      const coreSpill = await spill(p, w);
      if (coreSpill.length) fails.push(`${tag} core spills: ${coreSpill.join(', ')}`);
      const coreTaps = await smallTaps(p, '#coreGo, .coreacts button, #gemsList button.gpick');
      if (coreTaps.length) fails.push(`${tag} core small tap areas: ${coreTaps.join(', ')}`);
      await p.locator('#core').screenshot({ path: `${out}${tag}-core.png` });
      if (w === 375 || w === 1366) {
        // Copy: with the clipboard allowed the text is copied; without it the text box shows, selected.
        if (w === 375) await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://localhost:${PORT}` });
        await p.click('#coreMoxgate');
        await p.waitForFunction(() => document.querySelector('#coreActStatus').textContent.length > 0, null, { timeout: 5000 });
        const copied = w === 375 ? await p.evaluate(() => navigator.clipboard.readText()) : await p.inputValue('#coreText');
        if (!/^Commander\n1 Krenko, Mob Boss\n\nDeck\n1 /.test(copied) || copied.split('\n').slice(4).reduce((n, l) => n + Number(l.split(' ')[0]), 0) !== 99) fails.push(`${tag} Moxgate copy wrong: ${JSON.stringify(copied.slice(0, 60))}`);
        if (w !== 375 && (await p.isHidden('#coreText'))) fails.push(`${tag} a blocked copy did not show the text box`);
        await p.click('#coreMoxfield');
        const mf = w === 375 ? await p.evaluate(() => navigator.clipboard.readText()) : await p.inputValue('#coreText');
        if (!/^1 Krenko, Mob Boss\n1 /.test(mf) || /Commander|Deck/.test(mf.split('\n')[0])) fails.push(`${tag} Moxfield copy wrong`);
        // Compare: nothing pasted says so; a pasted deck gives both lists.
        await p.fill('#mydeck', '');
        await p.click('#coreCompare');
        if (!/Paste your deck/.test(await p.textContent('#coreDiff'))) fails.push(`${tag} compare without a deck does not say to paste one`);
        await p.fill('#mydeck', '1 Krenko, Mob Boss\n1 Sol Ring\n1 Goblin Chieftain\n30 Mountain');
        await p.click('#coreCompare');
        const diff = await p.textContent('#coreDiff');
        if (!/In the core, not in your deck/.test(diff) || !/In your deck, not in the core/.test(diff)) fails.push(`${tag} compare lists missing`);
        // Save: the core shows under Saved decks at once.
        await p.click('#coreSave');
        if (!/^Saved "Krenko · Goblins core"/.test(await p.textContent('#coreActStatus'))) fails.push(`${tag} core save status wrong: ${await p.textContent('#coreActStatus')}`);
        if (!/Krenko · Goblins core/.test(await p.textContent('#saved'))) fails.push(`${tag} the saved core is not in the saved list`);
        await p.fill('#mydeck', '');
      }
      // A change of picks marks the result stale; removing the gem pick shows the stale line.
      await p.click(`#gemsList button.gpick[data-gem="${gem}"]`);
      if (await p.isHidden('#coreStale')) fails.push(`${tag} changing a pick did not mark the core stale`);
      }
      // A direction kept while the bracket changes, where EDHREC has none: the page falls back to all decks and says so.
      await pickBracket('core');
      await p.click('#go');
      await p.waitForFunction(() => /no Goblins decks for this commander at these filters/.test(document.querySelector('#dirStatus').textContent) && document.querySelector('.chip[data-theme=""]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 })
        .catch(() => fails.push(`${tag} a direction missing at the new bracket did not fall back to all decks with a note`));
      await pickBracket('');
      await p.click('#go');
      await p.waitForSelector('#dirChips .chip[data-theme="burn"]', { timeout: 5000 });
      await p.click('#dirChips .chip[data-theme="burn"]');
      await p.waitForFunction(() => /rough/.test(document.querySelector('#dirInfo').textContent), null, { timeout: 5000 }).catch(() => fails.push(`${tag} a direction with 8 decks gives no small-sample warning`));
      await p.click('#dirChips .chip[data-theme=""]');
      await p.waitForFunction(() => document.querySelector('.chip[data-theme=""]')?.getAttribute('aria-pressed') === 'true' && /Showing all/.test(document.querySelector('#dirInfo').textContent), null, { timeout: 5000 })
        .catch(() => fails.push(`${tag} All decks did not go back`));
      if ((await p.evaluate(() => window.__themes.at(-1)))?.slug !== null) fails.push(`${tag} cdb:theme does not say all decks`);
      // A saved deck keeps its direction: the core saved at Goblins says so, and Open while All decks is on screen goes back to Goblins.
      if (tag === '375x812' || tag === '1366x768') {
        const row = p.locator('#dkList li.dk-row', { hasText: 'Krenko · Goblins core' }).first();
        if (!/Goblins/.test(await row.locator('.dk-meta').textContent().catch(() => ''))) fails.push(`${tag} the saved core's line does not name its direction`);
        await row.locator('[data-act="open"]').click();
        await p.waitForFunction(() => document.querySelector('.chip[data-theme="goblins"]')?.getAttribute('aria-pressed') === 'true' && !document.querySelector('#deckOpen').hidden && !document.querySelector('#go').disabled, null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} opening the Goblins core did not go back to Goblins`));
        if (!/Goblins/.test(await p.textContent('#deckOpen'))) fails.push(`${tag} the open deck's line does not name its direction`);
        await p.click('#dirChips .chip[data-theme=""]');
        await p.waitForFunction(() => document.querySelector('.chip[data-theme=""]')?.getAttribute('aria-pressed') === 'true' && !document.querySelector('#go').disabled, null, { timeout: 5000 });
        if (!/edited since/.test(await p.textContent('#deckOpen'))) fails.push(`${tag} another direction does not mark the open deck edited`);
        // A deck whose direction EDHREC has no decks for at its bracket: Open falls back to all decks with the note,
        // and that is not an edit of the deck (no "edited since", Save stays "Saved").
        await p.evaluate(() => {
          const all = JSON.parse(localStorage.getItem('cdb.decks'));
          all.decks.unshift({ id: 'gone1', name: 'Krenko core goblins', text: 'Commander\n1 Krenko, Mob Boss\n\n1 Sol Ring\n34 Mountain', input: 'Krenko, Mob Boss', commander: 'Krenko, Mob Boss', colors: ['R'], slug: 'krenko-mob-boss', bracket: 'core', budget: '', theme: 'goblins', themeName: 'Goblins', cards: 36, saved: new Date().toISOString() });
          localStorage.setItem('cdb.decks', JSON.stringify(all));
          window.dispatchEvent(new StorageEvent('storage', { key: 'cdb.decks' }));
        });
        await p.fill('#mydeck', '');
        await p.locator('#dkList li.dk-row', { hasText: 'Krenko core goblins' }).first().locator('[data-act="open"]').click();
        await p.waitForFunction(() => /Krenko core goblins/.test(document.querySelector('#deckOpen').textContent) && !document.querySelector('#go').disabled && /no Goblins decks/.test(document.querySelector('#dirStatus').textContent), null, { timeout: 8000 })
          .catch(() => fails.push(`${tag} a deck whose direction is gone at its bracket did not open at all decks with the note`));
        if (/edited since/.test(await p.textContent('#deckOpen'))) fails.push(`${tag} a direction EDHREC dropped marks the opened deck as edited`);
        await pickBracket('');
        // an opened deck folds its list away; a person taps "Edit list" to change it
        if (await p.isHidden('#mydeck') && await p.isVisible('#editList')) await p.click('#editList');
        await p.fill('#mydeck', '');
      }

      await p.fill('#commander', 'https://edhrec.com/commanders/krenko-mob-boss/core');
      await p.click('#go');
      await p.waitForSelector('#results:not([hidden])', { timeout: 5000 });
      if (w >= 800 && !(await p.locator('nav.links').isVisible())) fails.push(`${tag} header section links missing after a search`);
      const overlap = await p.evaluate(() => { const b = document.querySelector('header.top .brand').getBoundingClientRect(); const n = document.querySelector('nav.links'); if (!n || !n.offsetParent) return 0; const r = n.getBoundingClientRect(); const pill = document.querySelector('.hdr-pill').getBoundingClientRect(); return Math.max(b.right - r.left, r.right - pill.left, 0); });
      if (overlap > 0) fails.push(`${tag} header words overlap by ${Math.round(overlap)} px`);
      const navTaps = await smallTaps(p, 'header.top a');
      // In the app look the phone bar steps aside while the search form is on screen; check it where it shows, down in the
      // results (checking the header can scroll back up to it on short screens).
      await p.evaluate(() => { document.querySelector('#breakdown')?.scrollIntoView({ block: 'start', behavior: 'instant' }); });
      await p.waitForFunction(() => !document.documentElement.classList.contains('search-in-view'), null, { timeout: 2000 }).catch(() => {});
      await p.waitForFunction(() => { const b = document.querySelector('.mbar'); return !b || !b.offsetParent || getComputedStyle(b).opacity === '1'; }, null, { timeout: 2000 }).catch(() => {});
      navTaps.push(...await taps(p, '.mbar a'));   // the phone bar's "Brackets" button   // the phone bar's "Brackets" button too
      if (navTaps.length) fails.push(`${tag} header or phone bar small tap areas after a search: ${navTaps.join(', ')}`);
      await p.fill('#mydeck', 'Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Rhystic Study\n1 Sol Ring\n35 Mountain\n\nSideboard\n1 Lightning Bolt\n1 Chaos Warp');
      await p.click('#compare');
      await p.waitForFunction(() => /Compared/.test(document.querySelector('#compareStatus').textContent), null, { timeout: 5000 });
      const cmp = await p.textContent('#compareStatus');
      if (!/^Compared 37 cards \(2 sideboard or maybeboard cards and 1 commander left out\)/.test(cmp)) fails.push(`${tag} compare counted the sideboard or commander: "${cmp}"`);
      // The filter reads as a bracket name ("Bracket 2 · Core"), on the commander card and on the phone bar.
      const lab = await p.evaluate(() => ({ cmdr: document.querySelector('#cmdr').textContent, bar: document.querySelector('#mbarSub').textContent }));
      if (!/Bracket 2 · Core/.test(lab.cmdr) || /Filter: core/i.test(lab.cmdr)) fails.push(`${tag} commander card filter label is wrong: "${lab.cmdr.replace(/\s+/g, ' ').trim().slice(0, 90)}"`);
      if (!/^Bracket 2 · Core · average list: Bracket \d\+$/.test(lab.bar)) fails.push(`${tag} phone bar label is wrong: "${lab.bar}"`);
      // No dot is left hanging where one of those lines wraps: each part after the first starts a line or follows a dot.
      const hang = await p.evaluate(() => [...document.querySelectorAll('.dots > span')].filter(row => {
        if (!row.getBoundingClientRect().width) return false;
        const clip = row.parentElement.getBoundingClientRect();
        return [...row.querySelectorAll(':scope > span:not(.sr)')].some(it => { const r = it.getBoundingClientRect(); return r.right > clip.right + 1; });
      }).length);
      if (hang) fails.push(`${tag} a filter label runs past its box`);
      // Labels, table headings and the paste box all use the body typeface (no typewriter font).
      const mono = await p.evaluate(() => [...document.querySelectorAll('.eyebrow, th, #mydeck')].filter(el => /mono|courier|menlo/i.test(getComputedStyle(el).fontFamily)).map(el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')));
      if (mono.length) fails.push(`${tag} typewriter font still on: ${[...new Set(mono)].join(', ')}`);
      await p.click('#crossGo');
      await p.waitForSelector('table.cross', { timeout: 5000 });
      // Every column of the brackets table shows, the last one (cEDH or "You") included, with no hidden sideways scroll.
      const cross = await p.$eval('table.cross', t => { const box = t.closest('.scroll'), r = box.getBoundingClientRect(), ths = [...t.querySelectorAll('thead th')], last = ths[ths.length - 1].getBoundingClientRect(); return { cols: ths.length, hidden: box.scrollWidth > box.clientWidth + 1 || last.right > r.right + 1, last: ths[ths.length - 1].textContent }; });
      if (cross.hidden) fails.push(`${tag} brackets table hides columns off the right edge (last: "${cross.last}", ${cross.cols} columns)`);
      await p.click('#table tr.cat');
      // The same rows open from the keyboard, and the focus stays on the row.
      await p.locator('#table tr.cat[data-key="Removal"] .rowbtn').focus();
      await p.keyboard.press('Enter');
      const kb = await p.evaluate(() => ({ open: document.querySelector('#table tr.cat[data-key="Removal"] .rowbtn').getAttribute('aria-expanded'),
        focus: document.activeElement?.closest('tr')?.dataset.key, list: !!document.querySelector('#table tr.cat[data-key="Removal"] + tr.cards') }));
      if (kb.open !== 'true' || kb.focus !== 'Removal' || !kb.list) fails.push(`${tag} breakdown row does not open from the keyboard: ${JSON.stringify(kb)}`);
      // A paste that names its own commander is not docked a second time for the searched commander:
      // Krenko sits in this deck's 99, and stays counted after a fresh search too.
      const mineTotal = () => p.evaluate(() => { const tds = [...document.querySelectorAll('#table tr')].find(tr => /Cards \(excluding commander\)/.test(tr.textContent))?.querySelectorAll('td'); return tds ? [...tds].map(td => td.textContent.trim()).join(' | ') : ''; });
      // A plain list with the commander in it (a Moxfield export): the commander is taken out, and the status says so.
      await p.fill('#mydeck', '1 Krenko, Mob Boss\n1 Sol Ring\n35 Mountain');
      await p.click('#compare');
      await p.waitForFunction(() => /Compared 36 cards/.test(document.querySelector('#compareStatus').textContent), null, { timeout: 5000 });
      const plain = await p.textContent('#compareStatus');
      if (!/^Compared 36 cards \(1 commander left out\)/.test(plain)) fails.push(`${tag} a plain list does not say its commander was left out: "${plain}"`);
      await p.fill('#mydeck', 'Commander\n1 Sol Ring\n\nDeck\n1 Krenko, Mob Boss\n35 Mountain');
      await p.click('#compare');
      await p.waitForFunction(() => /Compared 36 cards|Compared 35 cards/.test(document.querySelector('#compareStatus').textContent), null, { timeout: 5000 });
      const own = await p.textContent('#compareStatus');
      if (!/^Compared 36 cards \(1 commander left out\)/.test(own)) fails.push(`${tag} a paste with its own commander lost a card: "${own}"`);
      await p.click('#go');
      await p.waitForFunction(() => !document.querySelector('#go').disabled && document.querySelector('#status').textContent === '', null, { timeout: 5000 });
      const again = await mineTotal();
      if (!/\b36\b/.test(again)) fails.push(`${tag} a fresh search docked the pasted deck's own card: "${again}"`);
      // An emptied paste box and a new search: the old deck's numbers leave the table (no "Yours" column, no stale status).
      await p.fill('#mydeck', '');
      await p.click('#go');
      await p.waitForFunction(() => !document.querySelector('#go').disabled && document.querySelector('#status').textContent === '', null, { timeout: 5000 });
      const gone = await p.evaluate(() => ({ hidden: document.querySelector('#table').classList.contains('hide-mine'), status: document.querySelector('#compareStatus').textContent, yours: /Your deck/.test(document.querySelector('#bracketNote').textContent) }));
      if (!gone.hidden || gone.status || gone.yours) fails.push(`${tag} an emptied paste box still shows the old deck after a new search: ${JSON.stringify(gone)}`);
      // Combos: the small "Commander Spellbook" link on each combo is easy to tap.
      await p.fill('#mydeck', 'Commander\n1 Krenko, Mob Boss\n\nDeck\n1 The Reaver Cleaver\n1 Aggravated Assault\n1 Sol Ring\n35 Mountain');
      await p.click('#combosGo');
      await p.waitForSelector('#combos .combo', { timeout: 5000 });
      const ctaps = await smallTaps(p, '.combo .meta a');
      if (ctaps.length) fails.push(`${tag} combo link small tap areas: ${ctaps.join(', ')}`);
      // Deck links (mock answers). The link box and its button are tap-sized.
      const lr = await p.evaluate(() => ['#deckLink', '#deckLinkGo'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().height)));
      if (lr.some(x => x < 44)) fails.push(`${tag} deck link box or Import button under 44 px tall: ${lr.join(', ')}`);
      const deckState = () => p.evaluate(() => ({ h2: document.querySelector('#cmdr h2')?.textContent || '', cmp: document.querySelector('#compareStatus').textContent,
        link: document.querySelector('#deckLinkStatus').textContent, card: document.querySelector('#deckCard').hidden ? '' : document.querySelector('#deckCard').innerText.replace(/\s+/g, ' ') }));
      // A deck link in the top box whose average deck does not load (the mock has no Bracket 2 list for these
      // partners): the page's own reason stays at the top, not a pointer to itself. The button said "Import deck".
      await p.evaluate(() => scrollTo(0, 0));
      await p.fill('#commander', 'https://archidekt.com/decks/1727139/tnt');
      if ((await p.textContent('#go')).trim() !== 'Import deck') fails.push(`${tag} the top button does not say Import deck for a deck link`);
      await p.click('#go');
      const errShown = await p.waitForFunction(() => document.querySelector('#status.error'), null, { timeout: 8000 }).then(() => true, () => false);
      const topMsg = await p.textContent('#status');
      // The reason is EDHREC's own (api/edhrec.js): no average deck "with those filters".
      if (!errShown || !/EDHREC has no average deck for .* with those filters/.test(topMsg || '')) fails.push(`${tag} a failed average load lost its reason (error shown: ${errShown}): "${topMsg}"`);
      // a. An Archidekt link in the box for another commander: the partners' average loads, then Compare runs.
      await pickBracket('');   // the mock data has the partners' average for all decks only
      await p.fill('#deckLink', 'https://archidekt.com/decks/1727139/tnt');
      await p.click('#deckLinkGo');
      await p.waitForFunction(() => /^Compared 98 cards/.test(document.querySelector('#compareStatus').textContent), null, { timeout: 8000 }).catch(() => {});
      let ds = await deckState();
      if (!/Thrasios/.test(ds.h2) || !/^Compared 98 cards \(\d+ sideboard or maybeboard cards and 2 commanders left out\)/.test(ds.cmp) || !/^Imported 98 cards from Archidekt/.test(ds.link)) fails.push(`${tag} Archidekt link import: ${JSON.stringify(ds)}`);
      if (!/TnT cEDH/.test(ds.card) || !/Open on Archidekt/.test(ds.card)) fails.push(`${tag} Archidekt deck card: "${ds.card.slice(0, 120)}"`);
      const dtaps = await smallTaps(p, '#deckCard a, #deckCard button');
      if (dtaps.length) fails.push(`${tag} deck card small tap areas: ${dtaps.join(', ')}`);
      const dsp = await spill(p, w);
      if (dsp.length) fails.push(`${tag} deck card spills: ${dsp.join(', ')}`);
      if (w === 320 || w === 800) await p.locator('#yours').screenshot({ path: `${out}deck-link-${tag}.png` });
      // b. A Moxfield link pasted on its own into the list box, then Compare: Krenko loads back, no deck name made up.
      // After an import the list folds away behind "Show and edit the list"; it opens again with one tap.
      if (!(await p.locator('#mydeck').isHidden()) || !(await p.locator('#editList').isVisible())) fails.push(`${tag} the list did not fold away after an import`);
      const etaps = await smallTaps(p, '#editList');
      if (etaps.length) fails.push(`${tag} "Show and edit the list" small tap area`);
      await p.click('#editList');
      await p.fill('#mydeck', 'moxfield.com/decks/mockKrenko1');
      await p.click('#compare');
      await p.waitForFunction(() => /Krenko/.test(document.querySelector('#cmdr h2')?.textContent) && /^Compared/.test(document.querySelector('#compareStatus').textContent), null, { timeout: 8000 }).catch(() => {});
      ds = await deckState();
      if (!/^Compared \d+ cards \(1 commander left out\)/.test(ds.cmp) || !/Krenko, Mob Boss/.test(ds.card) || /· Moxfield/.test(ds.card)) fails.push(`${tag} Moxfield link pasted in the list box: ${JSON.stringify(ds)}`);
      // c. Wrong or unreadable links get a plain message where they were typed.
      await p.fill('#deckLink', 'https://moxfield.com/users/someone');
      await p.click('#deckLinkGo');
      if (!/no deck in it/.test(await p.textContent('#deckLinkStatus'))) fails.push(`${tag} a link with no deck gave no message`);
      await p.fill('#deckLink', 'moxfield.com/decks/mockBusy01');
      await p.click('#deckLinkGo');
      await p.waitForFunction(() => document.querySelector('#deckLinkStatus.error') && /busy/.test(document.querySelector('#deckLinkStatus').textContent), null, { timeout: 5000 }).catch(() => fails.push(`${tag} a busy site gave no message`));
      await p.evaluate(() => scrollTo(0, 0));
      await p.fill('#commander', 'https://archidekt.com/decks/99999/gone');
      await p.click('#go');
      await p.waitForFunction(() => document.querySelector('#status.error') && /private/.test(document.querySelector('#status').textContent), null, { timeout: 5000 }).catch(() => fails.push(`${tag} a missing deck in the commander box gave no message`));
      const sp = await spill(p, w);
      if (sp.length) fails.push(`${tag} results spill: ${sp.join(', ')}`);
      if (w === 390 || w === 800) await p.screenshot({ path: `${out}layout-${tag}.png`, fullPage: true });
      await p.goto(`http://localhost:${PORT}/find.html`);
      if ((await spill(p, w)).length) fails.push(`${tag} finder spills: ${(await spill(p, w)).join(', ')}`);
      await p.fill('#card', 'Gimli of the Glittering Caves');
      await p.click('#go');
      await p.waitForSelector('#results:not([hidden]) .store', { timeout: 5000 });
      const fsp = await spill(p, w);
      if (fsp.length) fails.push(`${tag} finder results spill: ${fsp.join(', ')}`);
      // Copies matched to a US printing carry a "% under/over US" tag that fits inside its store row (8 Dec 2026).
      const vs = await p.$$eval('.store .tag.vs', ts => ts.map(t => { const r = t.getBoundingClientRect(), b = t.closest('.store').getBoundingClientRect(); return { txt: t.textContent, out: r.right > b.right + 1 || r.left < b.left - 1 }; }));
      if (!vs.length || !vs.every(v => /^(\d+% (under|over) US|At US price)$/.test(v.txt))) fails.push(`${tag} finder "% vs US" tags: ${JSON.stringify(vs.slice(0, 3))}`);
      if (vs.some(v => v.out)) fails.push(`${tag} finder "% vs US" tag runs out of its store row`);
      // A copy priced far from its matched printing names that printing and compares nothing.
      if (!(await p.$$eval('.store small.us', ss => ss.some(x => /^Not compared\. Closest US printing: .+, US \$\d/.test(x.textContent))))) fails.push(`${tag} finder: a far-priced copy is not marked "Not compared"`);
      // "Prices to compare" is one card: its store list and note are not boxed again inside it (8 Dec 2026), and no
      // words touch the card's sides.
      const boxed = await p.$$eval('#onlineList > *', els => els.filter(e => parseFloat(getComputedStyle(e).borderTopWidth) > 0).map(e => e.tagName + '.' + e.className));
      if (boxed.length) fails.push(`${tag} finder price list boxed inside its card: ${boxed.join(', ')}`);
      const ftaps = await smallTaps(p, 'header.top a, .rswitch button, .store > a.note');
      if (ftaps.length) fails.push(`${tag} finder small tap areas: ${ftaps.join(', ')}`);
      await p.waitForTimeout(700); // let the fade-in finish
      if (w === 390 || w === 800) await p.screenshot({ path: `${out}find-${tag}.png`, fullPage: true });
      // Sealed and Deals, for Thailand and for Brisbane (dollar prices are the longest).
      for (const pg of ['find-sealed', 'find-deals', 'find-sealed.html?region=au', 'find-deals.html?region=au']) {
        const name = pg.replace('.html?region=', '-');
        await p.goto(`http://localhost:${PORT}/${pg.includes('.html') ? pg : pg + '.html'}`);
        await p.waitForSelector('#offers .card', { timeout: 8000 });
        const ssp = await spill(p, w);
        if (ssp.length) fails.push(`${tag} ${name} spills: ${ssp.join(', ')}`);
        if (await wide(p, w)) fails.push(`${tag} ${name} scrolls sideways`);
        // Every price fits its own box and its row (long prices once ran out of a squeezed box on phones).
        const outside = await p.evaluate(() => [...document.querySelectorAll('#offers li .price')].filter(b => { const a = b.closest('li').getBoundingClientRect(), r = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth + 1 || r.right > a.right + 1 || r.left < a.left - 1; }).length);
        if (outside) fails.push(`${tag} ${name}: ${outside} prices do not fit their row`);
        // The intro is cut to one line in the app look: a More button must show the whole of it (8 Dec 2026).
        const ledeCut = await p.$eval('.hero-finder .lede', e => e.scrollHeight > e.clientHeight + 2);
        if (ledeCut) {
          const more = p.locator('.hero-finder .afx-more');
          if (!(await more.count()) || !(await more.isVisible())) fails.push(`${tag} ${name}: the intro is cut off with no More button`);
          else {
            await more.click();
            if (await p.$eval('.hero-finder .lede', e => e.scrollHeight > e.clientHeight + 2)) fails.push(`${tag} ${name}: More did not show the whole intro`);
            if (await wide(p, w)) fails.push(`${tag} ${name} scrolls sideways with the intro open`);
            await more.click();
          }
        }
        // Each switch on Deals says what it switches, so the two do not look alike.
        if (pg.startsWith('find-deals')) {
          const labels = await p.$$eval('.rswitch .rlabel', ls => ls.filter(l => l.getBoundingClientRect().width > 0).map(l => l.textContent.trim()));
          if (labels.join('|') !== 'Stores|Deals on') fails.push(`${tag} ${name}: switch labels read "${labels.join('|')}"`);
          const sw = await p.$$eval('.rswitch', rs => rs.filter(r => r.scrollWidth > r.clientWidth + 1).length);
          if (sw) fails.push(`${tag} ${name}: ${sw} switch(es) wider than their box`);
        }
        // A doubtful US product priced far from the store's is named, not compared, and is never a deal.
        if (pg.includes('region=au')) {
          const farRows = await p.$$eval('#offers li', ls => ls.map(l => l.innerText.replace(/\s+/g, ' ')).filter(t => /FINAL FANTASY Gift Bundle Carton/.test(t)));
          if (pg.startsWith('find-sealed') && !(farRows.length === 1 && /Not compared\. Closest US product: FINAL FANTASY - Gift Bundle, US\$244\.58/.test(farRows[0]) && !/No US price found|% (over|under)/i.test(farRows[0]))) fails.push(`${tag} ${name}: the far-priced bundle should name its US product without comparing: ${farRows.join(' | ')}`);
          if (pg.startsWith('find-deals') && farRows.length) fails.push(`${tag} ${name}: a far-priced product is listed as a deal`);
        }
        if (w === 390 || w === 800) await p.screenshot({ path: `${out}${name}-${tag}.png`, fullPage: true });
      }
      // Deals page, Singles view, for Thailand and Brisbane: the switch, every price in its row, store list, nothing sideways.
      for (const rq of ['', '&region=au']) {
        const name = `find-singles${rq ? '-au' : ''}`;
        await p.goto(`http://localhost:${PORT}/find-deals.html?what=singles${rq}`);
        await p.waitForFunction(() => /deals? among/.test(document.querySelector('#status').textContent), null, { timeout: 20000 });
        const st = await p.textContent('#status');
        if (!/among \d+ near-mint English cop/.test(st) || !/top 100 Commander cards/.test(st)) fails.push(`${tag} ${name}: status reads "${st}"`);
        if (await p.$eval('#kindBox', e => !e.hidden)) fails.push(`${tag} ${name}: the sealed Type filter shows on Singles`);
        if (await p.$eval('[data-w="singles"]', e => e.hidden)) fails.push(`${tag} ${name}: the Singles intro is hidden`);
        const rows = await p.$$eval('#offers li', ls => ls.map(l => l.innerText.replace(/\s+/g, ' ')));
        if (!rows.length || !rows.every(r => /US price: TCGplayer market US\$\d/.test(r) && /#\w+/.test(r))) fails.push(`${tag} ${name}: rows missing the US printing: ${rows.slice(0, 2).join(' | ')}`);
        if (rq && !rows.every(r => /A\$/.test(r))) fails.push(`${tag} ${name}: Brisbane rows not in Australian dollars`);
        const ssp = await spill(p, w);
        if (ssp.length) fails.push(`${tag} ${name} spills: ${ssp.join(', ')}`);
        if (await wide(p, w)) fails.push(`${tag} ${name} scrolls sideways`);
        const outside = await p.evaluate(() => [...document.querySelectorAll('#offers li .price')].filter(b => { const a = b.closest('li').getBoundingClientRect(), r = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth + 1 || r.right > a.right + 1 || r.left < a.left - 1; }).length);
        if (outside) fails.push(`${tag} ${name}: ${outside} prices do not fit their row`);
        const taps = await smallTaps(p, '#what button, .rswitch button');
        if (taps.length) fails.push(`${tag} ${name} small tap areas: ${taps.join(', ')}`);
        await p.click('#storeInfo summary');
        if (await wide(p, w)) fails.push(`${tag} ${name} scrolls sideways with Stores checked open`);
        const stores = await p.$eval('#storeList', e => e.innerText.replace(/\s+/g, ' '));
        if (!/matched to a US printing/.test(stores) || (rq && !/MTG Mate.*Blocks checks/.test(stores))) fails.push(`${tag} ${name}: store list reads "${stores.slice(0, 160)}"`);
        if (w === 390 || w === 800) await p.screenshot({ path: `${out}${name}-${tag}.png`, fullPage: true });
      }
      // Switching: Singles -> Sealed -> region -> Singles keeps the right view, region and address.
      await p.goto(`http://localhost:${PORT}/find-deals.html`);
      await p.waitForSelector('#offers .card', { timeout: 8000 });
      await p.click('#what button[value="singles"]');
      await p.waitForFunction(() => /deals? among/.test(document.querySelector('#status').textContent), null, { timeout: 20000 });
      if (!/[?&]what=singles/.test(p.url())) fails.push(`${tag} singles switch did not keep ?what=singles in the address`);
      await p.click('.rswitch button[value="au"]');
      await p.waitForFunction(() => /deals? among/.test(document.querySelector('#status').textContent) && /A\$/.test(document.querySelector('#offers').innerText), null, { timeout: 20000 })
        .catch(() => fails.push(`${tag} singles did not reload in Australian dollars after the region switch`));
      if (!/region=au/.test(p.url()) || !/what=singles/.test(p.url())) fails.push(`${tag} address after region switch: ${p.url()}`);
      await p.click('#what button[value="sealed"]');
      await p.waitForFunction(() => /sealed products? in stock|deals? out of/.test(document.querySelector('#status').textContent), null, { timeout: 8000 })
        .catch(() => fails.push(`${tag} switching back to Sealed did not show sealed deals`));
      if (await p.$eval('#kindBox', e => e.hidden)) fails.push(`${tag} the Type filter stayed hidden on Sealed`);
      await p.evaluate(() => localStorage.removeItem('finderRegion'));
      // Game tracker: setup, the table (no scrolling allowed), a player's sheet and the game log.
      await p.goto(`http://localhost:${PORT}/tracker.html`);
      await p.evaluate(() => localStorage.clear());
      await p.reload();
      if ((await spill(p, w)).length) fails.push(`${tag} tracker setup spills: ${(await spill(p, w)).join(', ')}`);
      await p.locator('#seats .nm').first().fill('A very long player name here');
      await p.locator('#seats .cm').first().fill('Dáin of the Ancient Halls');
      await p.click('#start');
      await p.waitForSelector('.panel');
      // Upright, long names and commanders wrap whole instead of ending in "…" (a phone held sideways keeps one line).
      if (h >= 500) { const cutNames = await p.$$eval('.who .nm, .who .cmd', els => els.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)); if (cutNames.length) fails.push(`${tag} tracker names cut: ${cutNames.join(', ')}`); }
      const tlc = await lowContrast(p, ['.center', '.who .nm']);
      if (tlc.length) fails.push(`${tag} tracker text hard to read in the app look (under 4.5:1): ${tlc.join(', ')}`);
      { // the plain website look keeps the light tracker
        const web = followTabs(await browser.newPage({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }));
        await web.goto(`http://localhost:${PORT}/tracker.html?app=0`);
        await web.evaluate(() => localStorage.clear()); await web.reload();
        await web.click('#start'); await web.waitForSelector('.panel');
        const tdk = await dark(web, ['body', '.center']);
        if (tdk.length) fails.push(`${tag} tracker website look dark where light mode wants light: ${tdk.join(', ')}`);
        await web.close();
      }
      const tsp = await spill(p, w);
      if (tsp.length) fails.push(`${tag} tracker table spills: ${tsp.join(', ')}`);
      const over = await p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1);
      if (over) fails.push(`${tag} tracker table scrolls`);
      if (w === 390 || w === 800) await p.screenshot({ path: `${out}tracker-${tag}.png` });
      await p.locator('.panel .badges').first().click();
      await p.waitForSelector('#sheet:not([hidden]) .step');
      const shp = await spill(p, w);
      if (shp.length) fails.push(`${tag} tracker sheet spills: ${shp.join(', ')}`);
      // 21 commander damage knocks the player out: the out mark must sit inside the player's tile.
      await p.evaluate(() => { for (let i = 0; i < 21; i++) document.querySelector('#sheetBody [data-step][data-d="1"]').click(); });
      await p.click('#sheetClose');
      const om = await outMarks(p);
      if (!om.length) fails.push(`${tag} tracker: nobody went out after 21 commander damage`);
      for (const o of om) {
        if (!o.inside) fails.push(`${tag} tracker out mark "${o.text}" is cut off by its tile`);
        if (o.overNum) fails.push(`${tag} tracker out mark "${o.text}" covers the life total`);
        if (o.overBadge) fails.push(`${tag} tracker out mark "${o.text}" covers the damage badge`);
      }
      if (h === 360) await p.screenshot({ path: `${out}tracker-out-${tag}.png` });
      const cut4 = await cut(p, '.panel:not([data-pi="0"]) .nm, .panel .b');   // seat 1 has a very long name on purpose
      if (cut4.length) fails.push(`${tag} tracker (4 players) cut-off text: ${cut4.join(', ')}`);
      await p.click('#menuBtn'); await p.click('#endBtn');
      await p.locator('[data-w="0"]').click(); await p.click('#saveGame');
      await p.waitForSelector('#historyView:not([hidden]) .game-row');
      const hsp = await spill(p, w);
      if (hsp.length) fails.push(`${tag} tracker log spills: ${hsp.join(', ')}`);
      // Six players: the narrowest tiles. Default names and the commander damage badge must not be cut.
      await p.click('[data-go="back"]');
      await p.click('#countSeg [data-v="6"]');
      const ptap = await p.evaluate(() => [...document.querySelectorAll('#seats .addp')].filter(b => b.getBoundingClientRect().height < 40).length);
      if (ptap) fails.push(`${tag} tracker "+ Partner" buttons under 40 px tall: ${ptap}`);
      await p.click('#start');
      await p.waitForSelector('.panel');
      const cut6 = await cut(p, '.panel:not([data-pi="0"]) .nm, .panel .b');
      if (cut6.length) fails.push(`${tag} tracker (6 players) cut-off text: ${cut6.join(', ')}`);
      const ssp6 = await spill(p, w);
      if (ssp6.length) fails.push(`${tag} tracker six-player table spills: ${ssp6.join(', ')}`);
      if (await p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1)) fails.push(`${tag} tracker six-player table scrolls`);
      // The same knock-out with six players: the smallest tiles (and the shortest, on a phone held sideways).
      await p.locator('.panel .badges').first().click();
      await p.waitForSelector('#sheet:not([hidden]) .step');
      await p.evaluate(() => { for (let i = 0; i < 21; i++) document.querySelector('#sheetBody [data-step][data-d="1"]').click(); });
      await p.click('#sheetClose');
      const om6 = await outMarks(p);
      if (!om6.length) fails.push(`${tag} tracker (6 players): nobody went out after 21 commander damage`);
      for (const o of om6) {
        if (!o.inside) fails.push(`${tag} tracker (6 players) out mark "${o.text}" is cut off by its tile`);
        if (o.overNum) fails.push(`${tag} tracker (6 players) out mark "${o.text}" covers the life total`);
        if (o.overBadge) fails.push(`${tag} tracker (6 players) out mark "${o.text}" covers the damage badge`);
      }
      if (w === 375 || h === 360) await p.screenshot({ path: `${out}tracker-six-${tag}.png` });
      // Real long names (one long word, a hyphenated name), a two-faced commander and two partner pairs, 2 to 6 players,
      // player 2 knocked out: no name, commander or sheet heading is cut, and the out mark never covers the life total.
      const LONG = [['Bartholomew Longname', 'Nicol Bolas, the Ravager // Nicol Bolas, the Arisen'], ['Alexandra Montgomery', "Kraum, Ludevic's Opus", 'Tymna the Weaver'],
        ['Wolfeschlegelsteinhaus', "Atraxa, Praetors' Voice"], ['Montgomery-Featherstone', 'Rograkh, Son of Rohgahh', 'Ishai, Ojutai Dragonspeaker'],
        ['Christopher', 'Minsc & Boo, Timeless Heroes'], ['Maximilian', 'Edgar Markov']];
      // Phones only (upright and sideways): the tablet and laptop tiles have far more room, and the bot must finish
      // inside the automatic check's time limit.
      for (const n of (w <= 844 && h <= 932 ? [2, 3, 4, 5, 6] : [])) {
        await p.goto(`http://localhost:${PORT}/tracker.html`); await p.evaluate(() => localStorage.clear()); await p.reload();
        await p.click(`#countSeg [data-v="${n}"]`);
        for (let i = 0; i < n; i++) {
          const seat = p.locator('#seats .seat').nth(i), [nm, c1, c2] = LONG[i];
          await seat.locator('.nm').fill(nm); await seat.locator('.cm').nth(0).fill(c1);
          if (c2) { await seat.locator('.addp').click(); await seat.locator('.cm2').fill(c2); }
        }
        await p.click('#start'); await p.waitForSelector('.panel'); await p.waitForTimeout(100);
        // Knock out the player whose name and partner pair take the most room (player 4 when there is one).
        await p.locator(`.panel[data-pi="${n >= 4 ? 3 : 1}"] .badges`).click(); await p.waitForSelector('#sheet:not([hidden]) .step');
        const sheetCut = await cut(p, '#sheet h2, #sheet .step-l span');
        if (sheetCut.length) fails.push(`${tag} tracker (${n} players) damage sheet cuts: ${sheetCut.join(', ')}`);
        await p.evaluate(() => { for (let i = 0; i < 21; i++) document.querySelector('#sheetBody [data-step][data-d="1"]').click(); });
        await p.click('#sheetClose');
        const longCut = await p.$$eval('.who .nm, .who .cmd', els => els.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
        if (longCut.length) fails.push(`${tag} tracker (${n} players) long names cut: ${longCut.join(', ')}`);
        const squeezed = await p.$$eval('.panel', ps => ps.filter(e => {
          const rg = document.createRange(); rg.selectNodeContents(e.querySelector('.num')); const nr = rg.getBoundingClientRect(), pad = nr.height * .18;
          const who = e.querySelector('.who').getBoundingClientRect(), flip = e.classList.contains('flip');
          return (flip ? nr.bottom - pad > who.top : nr.top + pad < who.bottom) || parseFloat(getComputedStyle(e.querySelector('.num')).fontSize) < 28;
        }).map(e => e.querySelector('.nm').textContent));
        if (squeezed.length) fails.push(`${tag} tracker (${n} players) life total under the name or under 28 px: ${squeezed.join(', ')}`);
        for (const o of await outMarks(p)) if (o.overNum || !o.inside) fails.push(`${tag} tracker (${n} players) out mark "${o.text}" ${o.overNum ? 'covers the life total' : 'is cut off by its tile'}`);
      }
    } catch (e) {
      fails.push(`${tag}: ${e.message.split('\n')[0]}`);
    }
    await p.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(fails.length ? 'LAYOUT FAILED:\n  ' + fails.join('\n  ') : `LAYOUT PASSED: ${SIZES.length} sizes`);
process.exit(fails.length ? 1 : 0);
