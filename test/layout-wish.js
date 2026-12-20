// WISHLIST BOT: runs the app on mock data and uses the wishlist the way a person would. On the deckbuilder:
// a tick box on every kind of card tile (top-right corner; on tiles with the picture above the name, the tile's
// bottom-right corner, under the picture and clear of every word; long one-word names stay whole) (hidden gems, gem ideas, the commander, cards that define a direction, a loved card
// and the cards linked to it, Build the core, the card lists in the breakdown, combos), never over the card's name
// or the mana cost of a named card's picture, at least 44 px to tap; ticking one ticks every box for that card and
// counts in the header. On the Wishlist page: the ticked cards are listed, a typed card shows its cheapest copy
// with the alt-art copies beside it, a card nobody stocks says so, paste adds several, Remove and Undo work,
// the Brisbane switch re-checks, and nothing scrolls sideways or prints a script error.
// Run: npm run test:wish   (needs Playwright + Chromium; screenshots go to test/out/)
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
const BASE = `http://localhost:${PORT}`;
const ALL_SIZES = [[320, 568], [375, 812], [412, 915], [975, 800], [1366, 768]];
const SIZES = process.env.ONLY ? ALL_SIZES.filter(([w, h]) => process.env.ONLY.split(',').includes(`${w}x${h}`)) : ALL_SIZES;
const DEEP = new Set(['375x812', '1366x768']);   // every section at one phone and one laptop size

const answers = () => fetch(`${BASE}/`).then(r => r.ok, () => false);
if (await answers()) throw new Error(`port ${PORT} is already in use by another server`);
const server = spawn(process.execPath, ['server.js', '--mock'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
for (let i = 0; !(await answers()); i++) {
  if (i >= 60) { server.kill(); throw new Error('the test-data server did not start'); }
  await new Promise(r => setTimeout(r, 250));
}

const wide = (p, w) => p.evaluate((w) => document.documentElement.scrollWidth > w + 1, w);

// Every box in `scope`: where it sits in its tile, whether it covers the name, and its tap size.
const boxes = (p, scope, nameSel) => p.evaluate(([scope, nameSel]) => [...document.querySelectorAll(`${scope} .wish-mark`)].map(m => {
  const host = m.parentElement;
  const r = m.getBoundingClientRect(), h = host.getBoundingClientRect();
  const nameEl = nameSel ? host.querySelector(nameSel) : null;
  const n = nameEl ? nameEl.getBoundingClientRect() : null;
  // The words of the name, not its box: a line of text that ends before the tick box is fine.
  let covers = false;
  if (nameEl) {
    const range = document.createRange(); range.selectNodeContents(nameEl);
    covers = [...range.getClientRects()].some(t => t.width && t.right > r.left + 4 && t.left < r.right - 4 && t.bottom > r.top + 4 && t.top < r.bottom - 4);
  }
  return {
    card: m.querySelector('input').dataset.card,
    // Layout size (offsetWidth/Height): a panel's entrance animation scales it for a moment, which is not the tap size.
    w: Math.round(m.offsetWidth), h: Math.round(m.offsetHeight),
    right: Math.round(h.right - r.right), top: Math.round(r.top - h.top),
    covers, hasName: !!n,
    hidden: !r.width,
    // The card's mana cost: the top-right of the card picture in the tile (top 3-13 % of its height, right 45 %).
    // Measured with the box itself (the visible square), not its larger tap area.
    cost: (() => {
      const img = host.querySelector('img, .noimg'), i = m.querySelector('input').getBoundingClientRect();
      if (!img) return 0;
      const c = img.getBoundingClientRect();
      if (!c.width) return 0;
      const top = c.top + c.height * .03, bot = c.top + c.height * .13, left = c.left + c.width * .55;
      return Math.max(0, Math.min(i.right, c.right) - Math.max(i.left, left)) * Math.max(0, Math.min(i.bottom, bot) - Math.max(i.top, top));
    })(),
    // Any words in the tile (not only the name) under the box's tap area, and any name word split across two lines.
    textUnder: (() => {
      const out = [];
      const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        if (m.contains(t) || !t.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(t);
        if ([...range.getClientRects()].some(q => q.width && q.right > r.left + 4 && q.left < r.right - 4 && q.bottom > r.top + 4 && q.top < r.bottom - 4)) out.push(t.textContent.trim().slice(0, 30));
      }
      return out;
    })(),
    splitWords: (() => {
      if (!nameEl) return [];
      const out = [];
      const walk = document.createTreeWalker(nameEl, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        for (const mt of t.textContent.matchAll(/\S+/g)) {
          const range = document.createRange(); range.setStart(t, mt.index); range.setEnd(t, mt.index + mt[0].length);
          const tops = new Set([...range.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top)));
          if (tops.size > 1) out.push(mt[0]);
        }
      }
      return out;
    })(),
    // How far the visible box starts below the card picture's bottom edge (picture-on-top tiles).
    belowPic: (() => { const img = host.querySelector('img, .noimg'); if (!img) return null; return Math.round(m.querySelector('input').getBoundingClientRect().top - img.getBoundingClientRect().bottom); })(),
  };
}), [scope, nameSel]);

const fails = [];
const browser = await chromium.launch();
try {
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`;
    const deep = DEEP.has(tag);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
    const p = followTabs(await ctx.newPage());
    // Test data has no card pictures. Give most cards one (a local image; not names whose length divides by 3), so
    // tiles are checked both ways: with a picture (wrapped in its foil layer) and with the empty-picture box.
    await p.route('**/api/cards', async (route) => {
      const res = await route.fetch(); const j = await res.json();
      (j.cards || []).forEach((c) => { if (c.name.length % 3 && !c.image) { c.image = '/icons/icon-512.png'; c.image_normal = '/icons/icon-512.png'; } });
      await route.fulfill({ response: res, json: j });
    });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => { errors.push('a pop-up opened: ' + d.message()); d.dismiss(); });
    const step = (msg) => console.log(`  ${tag} ${msg} (problems so far: ${fails.length})`);
    // corner: the box sits in the tile's top-right corner. under: picture-on-top tiles, where the box sits in the
    // tile's bottom-right corner, below the picture, so it covers neither the card's mana cost nor any words.
    const checkBoxes = async (label, scope, nameSel, { corner = true, under = false, min = 1 } = {}) => {
      await p.openTabOf(scope);
      const list = (await boxes(p, scope, nameSel)).filter(b => !b.hidden);
      if (list.length < min) { fails.push(`${tag} ${label}: ${list.length} tick boxes, expected at least ${min}`); return list; }
      for (const b of list) {
        if (b.w < 44 || b.h < 44) fails.push(`${tag} ${label}: the box for ${b.card} is ${b.w}x${b.h} px to tap (under 44)`);
        if (under) {
          if (b.right > 8 || b.belowPic == null || b.belowPic < -2) fails.push(`${tag} ${label}: the box for ${b.card} is not under the picture at the right (${b.right} px from the right, ${b.belowPic} px below the picture)`);
          if (b.textUnder.length) fails.push(`${tag} ${label}: the box for ${b.card} sits on words in its tile: ${b.textUnder.join(' | ')}`);
        } else if (corner && (b.right > 8 || b.top > 8)) fails.push(`${tag} ${label}: the box for ${b.card} is not in the top-right corner (${b.right} px from the right, ${b.top} px from the top)`);
        if (b.splitWords.length) fails.push(`${tag} ${label}: the name of ${b.card} breaks mid-word: ${b.splitWords.join(', ')}`);
        if (nameSel && b.cost > 4) fails.push(`${tag} ${label}: the box for ${b.card} covers the card's mana cost (${Math.round(b.cost)} px²)`);
        if (b.covers) fails.push(`${tag} ${label}: the box for ${b.card} covers the card's name`);
        if (nameSel && !b.hasName) fails.push(`${tag} ${label}: a box sits in a tile with no name`);
      }
      step(`${label}: ${list.length} boxes looked at`);
      return list;
    };
    try {
      // ---------- deckbuilder ----------
      await p.goto(BASE + '/', { waitUntil: 'networkidle' });
      if ((await p.textContent('#wishCount')).trim() !== '0') fails.push(`${tag} the header count is not 0 on a first visit`);
      if (await wide(p, w)) fails.push(`${tag} home: the page scrolls sideways (header with the Wishlist link)`);
      const brand = await p.evaluate(() => { const b = document.querySelector('header.top .brand'); return b.scrollWidth - b.clientWidth; });
      if (brand > 1) fails.push(`${tag} home: the brand name is cut off by ${brand} px`);
      const link = await p.evaluate(() => { const r = document.querySelector('#wishLink').getBoundingClientRect(); return { w: r.width, h: r.height }; });
      if (!link.w) fails.push(`${tag} home: the Wishlist link is not shown`);

      await p.fill('#commander', 'Krenko, Mob Boss');
      await p.click('#go');
      await p.waitForFunction(() => !document.querySelector('#go').disabled && !document.querySelector('#results').hidden, null, { timeout: 20000 });
      await p.waitForSelector('#gemsList .wish-mark', { timeout: 10000 }).catch(() => {});
      // After a search the header also shows the section links: none cut off, the brand not cut, nothing overlapping.
      const hdr = await p.evaluate(() => {
        const n = document.querySelector('#sectionLinks'), br = document.querySelector('header.top .brand'), hl = document.querySelector('.hdr-links');
        if (!n.getBoundingClientRect().width) return null;
        const nb = n.getBoundingClientRect(), bb = br.getBoundingClientRect(), hb = hl.getBoundingClientRect();
        return { cut: n.scrollWidth - n.clientWidth, brand: br.scrollWidth - br.clientWidth, left: nb.left - bb.right, right: hb.left - nb.right };
      });
      if (hdr && (hdr.cut > 1 || hdr.brand > 1 || hdr.left < 4 || hdr.right < 4)) fails.push(`${tag} header after a search: links cut by ${hdr.cut} px, brand cut by ${hdr.brand} px, gaps ${Math.round(hdr.left)} / ${Math.round(hdr.right)} px`);
      const gems = await checkBoxes('hidden gems', '#gemsList > li', 'h3');
      // Real card names that are long single words (the test data's are short): they must stay whole beside the box.
      const longNames = (sel) => p.evaluate((sel) => document.querySelectorAll(sel).forEach((n, i) => { n.textContent = ['Necropotence', 'Counterspell', 'Thoughtcast'][i % 3]; }), sel);
      await longNames('.ltiles.ideas li .tname');
      await checkBoxes('gem ideas', '.ltiles.ideas li', '.tname', { under: true, min: deep ? 1 : 0 });
      await checkBoxes('commander', '#cmdr', 'h2');

      // Tick the first gem: every box for that card ticks, the header counts it, a short note says so.
      const first = gems[0]?.card;
      if (first) {
        await p.locator('#gemsList > li .wish-mark input').first().check();
        await p.waitForTimeout(150);
        if ((await p.textContent('#wishCount')).trim() !== '1') fails.push(`${tag} after ticking ${first} the header count is ${await p.textContent('#wishCount')}, not 1`);
        if (!(await p.locator('#wishToast').isVisible())) fails.push(`${tag} no note after ticking ${first}`);
        const toastSpill = await p.evaluate((w) => { const r = document.querySelector('#wishToast').getBoundingClientRect(); return r.left < 0 || r.right > w; }, w);
        if (toastSpill) fails.push(`${tag} the note after a tick spills off the screen`);
        const same = await p.$$eval('input.wish-box', (els, n) => els.filter(e => e.dataset.card.toLowerCase() === n.toLowerCase()).map(e => e.checked), first);
        if (!same.length || same.some(x => !x)) fails.push(`${tag} not every box for ${first} ticked together`);
        await p.evaluate(() => document.querySelector('#gems').scrollIntoView());
        await p.screenshot({ path: `${out}wish-${tag}-gems.png` });
        // Untick and tick again: off the list, then back.
        await p.locator('#gemsList > li .wish-mark input').first().uncheck();
        if ((await p.textContent('#wishCount')).trim() !== '0') fails.push(`${tag} unticking ${first} did not take it off the list`);
        await p.locator('#gemsList > li .wish-mark input').first().check();
      }
      // The tick survives a redraw: Show more gems redraws the list.
      if (await p.locator('#gemsMore').isVisible()) {
        await p.click('#gemsMore');
        await p.waitForTimeout(200);
        const still = await p.$$eval('#gemsList input.wish-box', (els, n) => els.find(e => e.dataset.card === n)?.checked, first);
        if (!still) fails.push(`${tag} the tick on ${first} was lost when the gem list was redrawn`);
      }

      if (deep) {
        // A direction: cards that define it.
        const chip = p.locator('#dirChips .chip').nth(1);
        if (await chip.count()) {
          await chip.click();
          await p.waitForFunction(() => !document.querySelector('#go').disabled && document.querySelector('#dirInfo .defgrid, #dirInfo .note'), null, { timeout: 20000 }).catch(() => {});
          await p.waitForTimeout(300);
          await checkBoxes('direction banner picture', '.dirtop figure', null, { min: 0 });
          await longNames('.defgrid li > span:not(.noimg, .holo)');
          if (await p.locator('.defgrid li').count()) await checkBoxes('cards that define the direction', '.defgrid li', ':scope > span:not(.noimg, .holo)', { under: true });
          else step('no defining cards in this direction (mock data)');
        }
        // A loved card (from the ideas), its panel and the cards linked to it.
        const idea = p.locator('.ltiles.ideas button[data-idea]').first();
        if (await idea.count()) {
          await idea.click();
          await p.waitForSelector('.lovepanel', { timeout: 15000 }).catch(() => {});
          await p.waitForTimeout(1500);
          await checkBoxes('loved card panel', '.lovepanel .lovetext', 'h3');
          await checkBoxes('cards linked to a loved card', '.lovepanel .ltiles li', '.tname', { under: true, min: 0 });
          // A second loved card makes "How your cards link" rows: one box per card named, the second under the first.
          const idea2 = p.locator('.ltiles.ideas button[data-idea]').first();
          if (await idea2.count()) { await idea2.click(); await p.waitForTimeout(2500); }
          const pairs = await checkBoxes('How your cards link', '#lovePairs li', 'b', { min: 0 });
          const pairNames = pairs.map(b => b.card);
          if (pairNames.some(n => / \+ /.test(n))) fails.push(`${tag} a How-your-cards-link box read two names as one: ${pairNames.find(n => / \+ /.test(n))}`);
          const overlap = await p.$$eval('#lovePairs li', lis => lis.some(li => { const m = li.querySelectorAll(':scope > .wish-mark'); if (m.length < 2) return false; const a = m[0].getBoundingClientRect(), b = m[1].getBoundingClientRect(); return a.bottom > b.top + 1 && b.bottom > a.top + 1; }));
          if (overlap) fails.push(`${tag} How your cards link: the two boxes in a row sit on top of each other`);
        }
        // Deck price: the dearest cards and the card-by-card lists (opened), one box per row, after the price.
        await p.waitForSelector('#deckPrice:not([hidden]) .dk-cards li', { timeout: 20000 }).catch(() => {});
        await p.evaluate(() => { for (const d of document.querySelectorAll('#deckPrice details')) d.open = true; });
        await p.waitForTimeout(300);
        await checkBoxes('deck price lists', '#deckPrice .dk-cards li', null, { corner: false });
        const priceCover = await p.$$eval('#deckPrice .dk-cards li.wish-host', lis => lis.filter(li => li.getBoundingClientRect().width).some(li => {
          const m = li.querySelector('.wish-mark').getBoundingClientRect(), a = li.querySelector('.dk-amt').getBoundingClientRect(), n = li.querySelector(':scope > div:first-child').getBoundingClientRect();
          const hit = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
          return hit(m, a) || hit(m, n);
        }));
        if (priceCover) fails.push(`${tag} deck price lists: a box covers a card's name or price`);
        const priceNames = await p.$$eval('#deckPrice .dk-cards li input.wish-box', els => els.map(e => e.dataset.card));
        if (priceNames.some(n => /^\d+×/.test(n))) fails.push(`${tag} a deck price box kept the count in its name: ${priceNames.find(n => /^\d+×/.test(n))}`);
        // Build the core: one box per row, on the right.
        await p.click('#coreGo');
        await p.waitForSelector('#coreList li .wish-mark', { timeout: 20000 }).catch(() => {});
        await checkBoxes('Build the core list', '#coreList li', 'a, b', { corner: false });
        const coreNames = await p.$$eval('#coreList li input.wish-box', els => els.map(e => e.dataset.card));
        if (coreNames.some(n => /^\d/.test(n) && !/^\d+ ?[a-z]/i.test(n))) fails.push(`${tag} a core box kept the count in its name: ${coreNames.find(n => /^\d/.test(n))}`);
        // A breakdown row's card list.
        await p.locator('#table button.rowbtn').first().click();
        await p.waitForSelector('tr.cards li .wish-mark', { timeout: 5000 }).catch(() => {});
        await checkBoxes('breakdown card list', 'tr.cards li', null, { corner: false });
        const listNames = await p.$$eval('tr.cards li input.wish-box', els => els.map(e => e.dataset.card));
        if (listNames.some(n => /^\d+×/.test(n) || /Wishlist:/.test(n))) fails.push(`${tag} a card-list box read a wrong name: ${listNames.find(n => /^\d+×|Wishlist:/.test(n))}`);
        // Combos on a pasted deck.
        await p.fill('#mydeck', 'Commander\n1 Krenko, Mob Boss\n\nDeck\n1 The Reaver Cleaver\n1 Aggravated Assault\n1 Sol Ring\n35 Mountain');
        await p.click('#combosGo');
        await p.waitForSelector('.combo figure .wish-mark', { timeout: 15000 }).catch(() => {});
        await checkBoxes('combo pictures', '.combo figure', null);
        // The core compared with the pasted deck: every card listed gets a box, without its count.
        await p.click('#coreCompare');
        await p.waitForSelector('#coreDiff li .wish-mark', { timeout: 10000 }).catch(() => {});
        await checkBoxes('core compared with your deck', '#coreDiff li', null, { corner: false });
        const diffNames = await p.$$eval('#coreDiff li input.wish-box', els => els.map(e => e.dataset.card));
        if (diffNames.some(n => /^\d+ /.test(n) && !/^\d+ ?[a-z]/i.test(n))) fails.push(`${tag} a core-compare box kept the count in its name: ${diffNames.find(n => /^\d+ /.test(n))}`);
        if (await wide(p, w)) fails.push(`${tag} deckbuilder with every section open: the page scrolls sideways`);
        await p.screenshot({ path: `${out}wish-${tag}-deckbuilder-full.png`, fullPage: true });
        // An imported deck's pictures (Archidekt link).
        await p.fill('#commander', 'https://archidekt.com/decks/1727139/tnt');
        await p.click('#go');
        await p.waitForSelector('#deckPics figure .wish-mark', { timeout: 20000 }).catch(() => {});
        await checkBoxes('imported deck pictures', '#deckPics figure', null);
      }
      const ticked = Number((await p.textContent('#wishCount')).trim());

      // ---------- Wishlist page ----------
      await p.click('#wishLink');
      await p.waitForURL(/wishlist\.html/);
      await p.waitForFunction(() => !document.querySelector('#wishList li[data-state="loading"]'), null, { timeout: 30000 }).catch(() => {});
      const rows = await p.locator('#wishList > li.wrow').count();
      if (rows !== ticked) fails.push(`${tag} the wishlist page lists ${rows} cards; ${ticked} were ticked`);
      // A typed card the mock stores have: cheapest copy plus alt arts.
      await p.fill('#wishInput', 'gimli of the glittering caves');
      await p.click('#wishAddGo');
      await p.waitForFunction(() => { const li = document.querySelector('#wishList > li.wrow'); return li && li.dataset.state !== 'loading'; }, null, { timeout: 30000 }).catch(() => {});
      const top = p.locator('#wishList > li.wrow').first();
      const topName = (await top.locator('h3').textContent()).trim();
      if (topName !== 'Gimli of the Glittering Caves') fails.push(`${tag} the typed card shows as "${topName}", not Scryfall's spelling`);
      if (!(await top.locator('.wcheap, .wcopy').count())) fails.push(`${tag} Gimli shows no cheapest copy`);
      else {
        const label = (await top.locator('.wcopy .wlabel').first().textContent()).trim();
        if (!/^Cheapest copy/.test(label)) fails.push(`${tag} the first copy is labelled "${label}"`);
        const buy = await top.locator('.wcopy a.wbuy').first().getAttribute('href');
        if (!/^https:\/\//.test(buy || '')) fails.push(`${tag} Gimli's Buy link is "${buy}"`);
      }
      if (!(await top.locator('.walt').count())) fails.push(`${tag} Gimli shows no alt-art copy (the mock stores have an Extended Art copy)`);
      if (await wide(p, w)) fails.push(`${tag} wishlist page: scrolls sideways`);
      await p.screenshot({ path: `${out}wish-${tag}-page.png`, fullPage: true });

      // Copy prices side by side on a laptop; under each other on a phone.
      const side = await top.evaluate((li) => {
        const c = li.querySelector('.wcopies'), a = li.querySelector('.walts');
        if (!c || !a) return null;
        const rc = c.getBoundingClientRect(), ra = a.getBoundingClientRect();
        return { sideBySide: ra.left >= rc.right - 1 && ra.top < rc.bottom, stacked: ra.top >= rc.bottom - 1 };
      });
      if (side && w >= 975 && !side.sideBySide) fails.push(`${tag} the cheapest copy and the alt arts are not side by side`);
      if (side && w < 760 && !side.stacked) fails.push(`${tag} on a phone the alt arts do not sit under the cheapest copy`);
      // Taps of 44 px on the page's own controls.
      const small = await p.evaluate(() => [...document.querySelectorAll('#wishList button, #wishList a, #wishSummary button, #wishPasteBox summary')]
        .filter(el => el.getBoundingClientRect().width).filter(el => { const r = el.getBoundingClientRect(); return r.height < 43.5; })
        .map(el => (el.textContent || '').trim().slice(0, 30)));
      if (small.length) fails.push(`${tag} controls under 44 px tall on the wishlist page: ${[...new Set(small)].slice(0, 4).join(' | ')}`);

      if (deep) {
        // Paste three cards (one already there, one misspelt section header in between).
        await p.click('#wishPasteBox summary');
        await p.fill('#wishText', 'Deck\n1 Sol Ring\n1x Skullclamp (C21) 252\n1 Gimli of the Glittering Caves\n');
        await p.click('#wishPasteGo');
        const msg = await p.textContent('#wishStatus');
        if (!/Added 2 cards\. 1 was already on it\./.test(msg)) fails.push(`${tag} paste said "${msg}"`);
        await p.waitForFunction(() => !document.querySelector('#wishList li[data-state="loading"]'), null, { timeout: 30000 }).catch(() => {});
        // A card nobody stocks says so and offers the online price.
        const none = p.locator('#wishList > li.wrow', { hasText: 'Skullclamp' });
        if (!(await none.locator('.wnone').count())) fails.push(`${tag} Skullclamp (no store has it in the mock) does not say "Not in stock"`);
        // Remove and Undo.
        const before = await p.locator('#wishList > li.wrow').count();
        await none.locator('button.wremove').click();
        if (await p.locator('#wishList > li.wrow').count() !== before - 1) fails.push(`${tag} Remove did not take the card off`);
        await p.click('#wishUndo button');
        if (await p.locator('#wishList > li.wrow').count() !== before) fails.push(`${tag} Undo did not bring the card back`);
        // Reload: the list stays.
        await p.reload({ waitUntil: 'networkidle' });
        if (await p.locator('#wishList > li.wrow').count() !== before) fails.push(`${tag} the list changed after a reload`);
        // Brisbane: every card is checked again at the Australian stores.
        await p.click('.rswitch button[value="au"]');
        await p.waitForFunction(() => !document.querySelector('#wishList li[data-state="loading"]'), null, { timeout: 30000 }).catch(() => {});
        const aud = await p.locator('#wishList > li.wrow', { hasText: 'Gimli' }).locator('.wcopy .wprice').first().textContent().catch(() => '');
        if (!/^A\$/.test(aud.trim())) fails.push(`${tag} Brisbane: Gimli's price reads "${aud}", not in Australian dollars`);
        if (!/A\$/.test(await p.textContent('#wishSummary .wtotal'))) fails.push(`${tag} Brisbane: the total is not in Australian dollars`);
        await p.screenshot({ path: `${out}wish-${tag}-page-brisbane.png`, fullPage: true });
        // Switching region while cards are still being checked, then back: every card still gets its answer.
        await p.route('**/api/find**', async (r) => { await new Promise(res => setTimeout(res, 1200)); await r.continue().catch(() => {}); });
        await p.evaluate(() => localStorage.removeItem('cdb.wish.prices'));
        await p.reload();
        await p.waitForSelector('#wishList li[data-state="loading"]', { timeout: 5000 }).catch(() => {});
        await p.click('.rswitch button[value="th"]');
        await p.waitForTimeout(400);
        await p.click('.rswitch button[value="au"]');
        await p.waitForTimeout(400);
        await p.click('.rswitch button[value="th"]');
        await p.waitForFunction(() => !document.querySelector('#wishList li[data-state="loading"]'), null, { timeout: 45000 }).catch(() => {});
        const stuck = await p.locator('#wishList li[data-state="loading"]').count();
        if (stuck) fails.push(`${tag} after switching region while cards were loading, ${stuck} stayed on "Checking the stores"`);
        await p.click('.rswitch button[value="au"]');
        await p.waitForFunction(() => !document.querySelector('#wishList li[data-state="loading"]'), null, { timeout: 45000 }).catch(() => {});
        const stuckAu = await p.locator('#wishList li[data-state="loading"]').count();
        if (stuckAu) fails.push(`${tag} switching back to Brisbane left ${stuckAu} cards on "Checking the stores"`);
        await p.unroute('**/api/find**');
        // A name that is not a card: its row says so with no Try again, and the summary names it.
        await p.fill('#wishInput', 'Zzyzx Notacard');
        await p.click('#wishAddGo');
        await p.waitForFunction(() => { const li = document.querySelector('#wishList > li.wrow'); return li && li.dataset.state !== 'loading'; }, null, { timeout: 30000 }).catch(() => {});
        const bad = p.locator('#wishList > li.wrow').first();
        if ((await bad.getAttribute('data-state')) === 'error') {
          if (await bad.locator('.wretry').count()) fails.push(`${tag} a name that is not a card offers Try again`);
          const meta = await p.textContent('#wishSummary .wmeta');
          if (!/Zzyzx Notacard/.test(meta)) fails.push(`${tag} the summary does not name the card that was not found ("${meta}")`);
        } else fails.push(`${tag} "Zzyzx Notacard" did not show as not found (state ${await bad.getAttribute('data-state')})`);
        await bad.locator('button.wremove').click();
        // Back on the deckbuilder, the ticks made on the page show.
        await p.goto(BASE + '/', { waitUntil: 'networkidle' });
        const n = (await p.textContent('#wishCount')).trim();
        if (n !== String(before)) fails.push(`${tag} the deckbuilder header counts ${n}, the wishlist has ${before}`);
      }
      // Empty list state.
      await p.evaluate(() => localStorage.removeItem('cdb.wish'));
      await p.goto(BASE + '/wishlist.html', { waitUntil: 'networkidle' });
      if (!(await p.locator('#wishEmpty').isVisible())) fails.push(`${tag} an empty wishlist does not say how to add cards`);
      if (deep) await p.screenshot({ path: `${out}wish-${tag}-empty.png` });
    } catch (e) {
      fails.push(`${tag} stopped: ${e.message.split('\n')[0]}`);
    }
    for (const e of errors) fails.push(`${tag} script error: ${e}`);
    step('done');
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(fails.length ? 'WISHLIST FAILED:\n  ' + fails.join('\n  ') : `WISHLIST PASSED: ${SIZES.length} sizes, every section at ${[...DEEP].join(' and ')}`);
process.exit(fails.length ? 1 : 0);
