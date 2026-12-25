// Sealed list when Shopify shops refuse their product lists (Vercel's servers since 8 Dec 2026): read the shops'
// collection web pages instead, keep each shop's last good list, pace the shops, and show it all on the page.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch, mockStores } from './mock-fetch.js';
import sealed, { cacheFor } from '../api/sealed.js';
import { parseShopifyMeta, parseShopifyCollection, clearMemo, clearLastGood, failText, SEALED_PACE, sealedCatalog, SEALED_STORES } from '../api/_sealed.js';
import { clearPace } from '../api/_stores.js';
import { mergeSaved, storeText, agoText, shopsNote, fromSaved, pick, SAVED_DAYS } from '../public/js/find-sealed.js';

before(installMockFetch);
beforeEach(() => {
  Object.assign(mockStores, { shopifyListRefused: false, shopifyPagesRefused: false, listBusy: false, soldOut: null, searchMisses: [], suggestAsked: [], extraCollections: {}, slowSearchAfter: 0,
    sabaiDown: false, tcgDown: false, inFlight: {}, maxInFlight: {} });
  SEALED_PACE.gapMs = 0;
  clearMemo(); clearLastGood(); clearPace();
});

function call(url = '/api/sealed') {
  const req = Readable.from([]);
  Object.assign(req, { url, method: 'GET', headers: {} });
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }) };
    sealed(req, res);
  });
}
// Power9 left Shopify in December 2026 (its own shop app, see power9 in _sealed.js).
const shopifyIds = ['firstpick', 'bigbear'];
const titlesOf = (body, id) => body.offers.filter(o => o.storeId === id).map(o => `${o.title}|${o.price}`).sort();

// A real Big Bear collection page's Shopify data, 9 Dec 2026 (trimmed to two products; the second title holds "};").
const BIGBEAR_PAGE = `<script>window.ShopifyAnalytics = window.ShopifyAnalytics || {};
var meta = {"products":[{"id":15489633321186,"gid":"gid:\\/\\/shopify\\/Product\\/15489633321186","vendor":"Magic: The Gathering","type":"MTG Sealed","handle":"star-trek-collector-booster-pack-1","variants":[{"id":67952615948514,"price":140000,"name":"Star Trek - Collector Booster Pack - - New","public_title":"New","sku":"MTGS-3530-N"}],"remote":false},{"id":2,"gid":"gid:\\/\\/shopify\\/Product\\/2","vendor":"Magic: The Gathering","type":"MTG Sealed","handle":"odd-title","variants":[{"id":3,"price":250000,"name":"The Hobbit - Play Booster Display {weird};","public_title":null,"sku":""}],"remote":false}],"page":{"pageType":"collection","resourceType":"collection","resourceId":1}};
for (var attr in meta) { window.ShopifyAnalytics.meta[attr] = meta[attr]; }</script>`;

test('parseShopifyMeta: reads Shopify\'s own product data from a collection page', () => {
  const { products } = parseShopifyMeta(BIGBEAR_PAGE);
  assert.equal(products.length, 2);
  assert.deepEqual(products[0], { title: 'Star Trek - Collector Booster Pack -', handle: 'star-trek-collector-booster-pack-1', product_type: 'MTG Sealed', tags: [],
    variants: [{ title: 'New', price: '1400', available: true }] });
  assert.equal(products[1].title, 'The Hobbit - Play Booster Display {weird};');
  // Same rows as the products.json reader gives: "(New)" variant note, cents turned into baht.
  const rows = parseShopifyCollection({ products }, 'https://bigbearcards.com');
  assert.deepEqual(rows.map(r => [r.title, r.price, r.url]), [
    ['Star Trek - Collector Booster Pack (New)', 1400, 'https://bigbearcards.com/products/star-trek-collector-booster-pack-1'],
    ['The Hobbit - Play Booster Display {weird};', 2500, 'https://bigbearcards.com/products/odd-title']]);
  assert.throws(() => parseShopifyMeta('<html>Checking your browser</html>'), /no product data/);
});

test('a page of singles filed as "Trading Card Games" stays out of a Brisbane sealed list', () => {
  const p = (title) => ({ title, handle: title, product_type: 'Trading Card Games', tags: [], variants: [{ title: 'Default Title', price: '10.00', available: true }] });
  const rows = parseShopifyCollection({ products: [p('Badlands 282/306 (Revised Edition) (DMG)'), p('Lake of the Dead 185 (Alliances) (NM)'),
    p('Magic: The Gathering - Bloomburrow Play Booster'), p('Magic Secret Lair x Uncharted'),
    { ...p('Lake of the Dead 185 (Alliances)'), variants: [{ title: 'NM', price: '251.90', available: true }] }] }, 'https://www.goodgames.com.au', { anyType: true });
  assert.deepEqual(rows.map(r => r.title), ['Magic: The Gathering - Bloomburrow Play Booster', 'Magic Secret Lair x Uncharted']);
});

test('Sealed: shops that refuse their product lists are read from their web pages, with the same results', async () => {
  const normal = (await call()).body;
  clearMemo(); clearLastGood(); clearPace();
  mockStores.shopifyListRefused = true;
  const { body, headers } = await call();
  for (const id of shopifyIds) {
    const s = body.stores.find(x => x.id === id);
    assert.equal(s.ok, true, id);
    assert.equal(s.via, 'pages', id);
    assert.ok(titlesOf(normal, id).length > 0, id);
    assert.deepEqual(titlesOf(body, id), titlesOf(normal, id), id);
  }
  assert.equal(normal.stores.find(s => s.id === 'bigbear').via, 'list');
  assert.match(headers['cache-control'], /s-maxage=10800/);
});

test('Sealed: a shop that refuses both ways says so with its code, and the page asks again in an hour', async () => {
  Object.assign(mockStores, { shopifyListRefused: true, shopifyPagesRefused: true });
  const { body, headers } = await call();
  for (const id of shopifyIds) {
    const s = body.stores.find(x => x.id === id);
    assert.deepEqual([s.ok, s.count, s.error, s.savedAt], [false, 0, 'Shop refused (430)', undefined], id);
    assert.equal(titlesOf(body, id).length, 0);
  }
  assert.equal(body.stores.find(s => s.id === 'power9').ok, true, 'Power9 is not Shopify: its stock API still answers');
  assert.match(headers['cache-control'], /s-maxage=3600\b/);
});

test('cacheFor: 3 hours when every shop answered, 15 minutes only for a timeout or server error with nothing saved', () => {
  const ok = { ok: true };
  assert.equal(cacheFor([ok, ok]), 10800);
  assert.equal(cacheFor([ok, { ok: false, error: 'Shop refused (430)' }]), 3600);
  assert.equal(cacheFor([ok, { ok: false, error: 'Timed out', savedAt: '2026-12-09T06:00:00Z' }]), 3600);
  assert.equal(cacheFor([ok, { ok: false, error: 'Timed out' }]), 900);
  assert.equal(cacheFor([ok, { ok: false, error: 'Shop error (503)' }]), 900);
});

test('Sealed: a shop whose page filter is right (search finds nothing sold out) is trusted: nothing marked', async () => {
  Object.assign(mockStores, { shopifyListRefused: true, soldOut: [] });
  const { body } = await call();
  assert.ok(mockStores.suggestAsked.length > 0);
  assert.ok(!body.offers.some(o => o.stockUnconfirmed));
  assert.ok(!body.stores.some(s => s.unconfirmed));
});

test('Sealed: a product the page filter calls in stock but the shop\'s search calls sold out is left out; then the rest of that shop is checked', async () => {
  Object.assign(mockStores, { shopifyListRefused: true, soldOut: ['final-fantasy-play-booster-box', 'the-hobbit-play-booster-display-'],
    searchMisses: ['final-fantasy-commander-deck-revival-trance'] });
  const { body } = await call();
  const titles = body.offers.map(o => o.title);
  assert.ok(!titles.includes('The Hobbit - Play Booster Display'));
  // Power9's stock API lists only what is on the shelf, so its products are not asked about.
  assert.ok(titles.includes('BOOSTER BOX BATTLE FOR ZENDIKAR') && titles.includes('Final Fantasy Play Booster Box'));
  assert.equal(body.stores.find(s => s.id === 'power9').count, 2);
  assert.ok(!mockStores.suggestAsked.some(x => x.startsWith('power9cardstore.com')));
  assert.equal(body.stores.find(s => s.id === 'bigbear').count, 2);
  // Big Bear's filter was caught out, so its product the search can't find is marked and kept off Deals.
  const trance = body.offers.find(o => o.title === 'Final Fantasy Commander Deck - Revival Trance');
  assert.equal(trance.stockUnconfirmed, true);
  assert.equal(body.stores.find(s => s.id === 'bigbear').unconfirmed, 1);
  assert.ok(!pick(body.offers, { mode: 'deals', within: 25 }).includes(trance));
  assert.ok(pick(body.offers, { mode: 'sealed' }).includes(trance));
  // 1st Pick had nothing sold out: trusted, nothing marked.
  assert.ok(!body.offers.some(o => o.storeId === 'firstpick' && o.stockUnconfirmed));
  // Every check asked for sold-out products too.
  assert.ok(mockStores.suggestAsked.length >= 6);
});

test('Sealed: shops read from their product lists are not asked again about stock', async () => {
  mockStores.soldOut = ['final-fantasy-play-booster-box'];
  const { body } = await call();
  assert.equal(mockStores.suggestAsked.length, 0);
  assert.ok(body.offers.some(o => o.title === 'Final Fantasy Play Booster Box'));
});

test('Sealed: a "slow down" (429) on the product list does not switch to reading web pages', async () => {
  mockStores.listBusy = true;
  const items = await SEALED_STORES.find(s => s.id === 'bigbear').run().catch(e => e);
  assert.ok(items instanceof Error, 'expected the busy answer to fail the shop');
  assert.match(items.message, /HTTP 429/);
});

test('Shopify web pages: each collection decides its own last page; a shop out of time keeps what it read', async () => {
  mockStores.shopifyListRefused = true;
  // 1st Pick's bundle collection: its page 1 holds only products read from an earlier collection, page 2 a new one.
  const prod = (title) => ({ title, handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), product_type: 'MTG Sealed', variants: [{ title: 'Default Title', price: '1000.00', available: true }] });
  mockStores.extraCollections = { '1stpickhs-onlineshop.com/mtg-bundle': { products: [
    prod('Lorwyn Eclipsed Commander Deck - Blight Curse'), prod('Lorwyn Eclipsed - Play Booster Display'), prod('Lorwyn Eclipsed - Bundle')] } };
  const firstpick = SEALED_STORES.find(s => s.id === 'firstpick');
  const items = await firstpick.run();
  assert.equal(items.via, 'pages');
  assert.ok(items.some(i => i.title === 'Lorwyn Eclipsed - Bundle'), items.map(i => i.title).join(' | '));
  const none = await firstpick.run({ stopAt: Date.now() - 1 });
  assert.deepEqual([none.length, none.partial, none.via], [0, 'time', 'pages']);
});

test('Sealed: a shop that stops answering keeps its last good list, marked with when it was read', async () => {
  const first = (await call()).body;
  Object.assign(mockStores, { shopifyListRefused: true, shopifyPagesRefused: true });
  clearMemo();
  const { body } = await call();
  for (const id of shopifyIds) {
    const was = first.stores.find(x => x.id === id), s = body.stores.find(x => x.id === id);
    assert.equal(s.ok, false, id);
    assert.equal(s.error, 'Shop refused (430)');
    // The first run's time (it starts the clock when it starts reading the shops).
    assert.ok(Date.parse(s.savedAt) <= Date.parse(first.checked) && Date.parse(first.checked) - Date.parse(s.savedAt) < 5000, id);
    assert.equal(s.count, was.count, id);
    assert.deepEqual(titlesOf(body, id), titlesOf(first, id), id);
    assert.ok(body.offers.filter(o => o.storeId === id).every(o => o.savedAt === s.savedAt), id);
  }
  // Shops that answered are fresh, not marked.
  assert.ok(body.offers.filter(o => o.storeId === 'nox').every(o => !o.savedAt));
});

test('Sealed: one request at a time per shop, however many collections it has', async () => {
  mockStores.shopifyListRefused = true;
  await call();
  for (const host of ['1stpickhs-onlineshop.com', 'power9cardstore.com', 'bigbearcards.com']) assert.equal(mockStores.maxInFlight[host], 1, host);
});

test('Sealed: the gap between one shop\'s requests is kept', async () => {
  SEALED_PACE.gapMs = 120;
  mockStores.shopifyListRefused = true;
  const asked = [];
  const before = globalThis.fetch;
  globalThis.fetch = (url, init) => { if (String(url).includes('1stpickhs')) asked.push(Date.now()); return before(url, init); };
  try { await sealedCatalog({ usdToThb: 33 }, 'th'); } finally { globalThis.fetch = before; }
  // The refused product list, then a web page per collection (and a second for the one with more than a page).
  assert.ok(asked.length >= 7, `${asked.length} requests`);
  for (let i = 1; i < asked.length; i++) assert.ok(asked[i] - asked[i - 1] >= 115, `gap ${i}: ${asked[i] - asked[i - 1]} ms`);
});

test('failText: the shop\'s own answer code is shown', () => {
  assert.equal(failText(new Error('pages: HTTP 403; list: HTTP 430')), 'Shop refused (403)');
  assert.equal(failText(new Error('pages: no product data on the page; list: HTTP 430')), 'Shop refused (430)');
  assert.equal(failText(new Error('HTTP 503')), 'Shop error (503)');
  assert.equal(failText(new Error('HTTP 429')), 'Shop busy (429)');
  assert.equal(failText(Object.assign(new Error('x'), { name: 'AbortError' })), 'Timed out');
  assert.equal(failText(new Error('no product data on the page')), 'Could not read the store page');
});

// ---------- The page ----------
const NOW = Date.parse('2026-12-09T10:00:00Z');
const store = (id, extra = {}) => ({ id, name: id, area: 'Bangkok', page: 'https://x.test', ok: true, count: 1, ...extra });
const offer = (storeId, title) => ({ title, storeId, store: storeId, price: 100, kind: 'bundle' });

test('agoText and storeText: a last good list says how old it is and why', () => {
  assert.equal(agoText('2026-12-09T09:59:40Z', NOW), 'just now');
  assert.equal(agoText('2026-12-09T09:20:00Z', NOW), '40 min ago');
  assert.equal(agoText('2026-12-09T07:00:00Z', NOW), '3 h ago');
  assert.equal(agoText('2026-12-06T10:00:00Z', NOW), '3 days ago');
  assert.deepEqual(storeText(store('a', { count: 48 }), NOW), { right: '48 in stock', note: '' });
  assert.deepEqual(storeText(store('a', { ok: false, count: 48, preorders: 2, savedAt: '2026-12-09T07:00:00Z', error: 'Shop refused (430)' }), NOW),
    { right: '48 in stock + 2 pre-orders', note: 'List from 3 h ago: shop refused (430) just now' });
  assert.deepEqual(storeText(store('a', { ok: false, count: null, error: 'Timed out' }), NOW), { right: 'Timed out', note: '' });
  assert.deepEqual(storeText(store('a', { linkOnly: true }), NOW), { right: 'Blocks checks · tap to browse', note: '' });
});

test('mergeSaved: the browser fills in a shop the server has no list for, and saves fresh lists', () => {
  const day1 = { region: 'th', checked: '2026-12-09T06:00:00Z', offers: [offer('p9', 'A'), offer('bb', 'B'), offer('bb', 'C')],
    stores: [store('p9'), store('bb', { count: 2 }), store('mm', { linkOnly: true })] };
  const r1 = mergeSaved(day1, {}, NOW);
  assert.deepEqual(Object.keys(r1.saved.th).sort(), ['bb', 'p9']);
  assert.equal(r1.saved.th.bb.offers.length, 2);
  // Later, Big Bear refuses and this server has nothing saved: the browser's copy is shown, marked.
  const day2 = { region: 'th', checked: '2026-12-09T09:00:00Z', offers: [offer('p9', 'A2')],
    stores: [store('p9'), store('bb', { ok: false, count: null, error: 'Shop refused (430)' }), store('mm', { linkOnly: true })] };
  const r2 = mergeSaved(day2, r1.saved, NOW);
  const bb = r2.data.stores.find(s => s.id === 'bb');
  assert.deepEqual([bb.ok, bb.count, bb.savedAt, bb.error], [false, 2, '2026-12-09T06:00:00Z', 'Shop refused (430)']);
  assert.deepEqual(r2.data.offers.map(o => [o.title, o.savedAt]), [['A2', undefined], ['B', '2026-12-09T06:00:00Z'], ['C', '2026-12-09T06:00:00Z']]);
  assert.equal(r2.saved.th.p9.offers[0].title, 'A2'); // fresh list replaced the old one
  assert.equal(r2.saved.th.bb.at, '2026-12-09T06:00:00Z'); // kept, not overwritten by the failure
  // The server's own saved list wins when it is newer than the browser's.
  const day3 = { ...day2, offers: [offer('p9', 'A2'), { ...offer('bb', 'D'), savedAt: '2026-12-09T08:00:00Z' }],
    stores: [store('p9'), store('bb', { ok: false, count: 1, savedAt: '2026-12-09T08:00:00Z', error: 'x' })] };
  const r3 = mergeSaved(day3, r2.saved, NOW);
  assert.deepEqual(r3.data.offers.filter(o => o.storeId === 'bb').map(o => o.title), ['D']);
  assert.equal(r3.saved.th.bb.at, '2026-12-09T08:00:00Z');
  assert.equal(r3.saved.th.bb.offers[0].savedAt, undefined);
  // The browser's copy wins when it is newer than the server's saved list.
  const day4 = { ...day2, offers: [offer('p9', 'A2'), { ...offer('bb', 'Old'), savedAt: '2026-12-09T05:00:00Z' }],
    stores: [store('p9'), store('bb', { ok: false, count: 1, savedAt: '2026-12-09T05:00:00Z', error: 'x' })] };
  const r4 = mergeSaved(day4, r3.saved, NOW);
  assert.deepEqual(r4.data.offers.filter(o => o.storeId === 'bb').map(o => [o.title, o.savedAt]), [['D', '2026-12-09T08:00:00Z']]);
  assert.equal(r4.data.stores.find(s => s.id === 'bb').savedAt, '2026-12-09T08:00:00Z');
  // Another region's saved lists are left alone.
  assert.deepEqual(mergeSaved({ ...day2, region: 'au', stores: [] }, r1.saved, NOW).saved.th, r1.saved.th);
});

test('mergeSaved: a browser copy older than SAVED_DAYS is not shown and is dropped', () => {
  const old = new Date(NOW - (SAVED_DAYS * 24 + 1) * 3600e3).toISOString();
  const saved = { th: { bb: { at: old, count: 1, preorders: 0, offers: [offer('bb', 'B')] } } };
  const r = mergeSaved({ region: 'th', checked: new Date(NOW).toISOString(), offers: [], stores: [store('bb', { ok: false, count: null, error: 'Timed out' })] }, saved, NOW);
  assert.equal(r.data.offers.length, 0);
  assert.equal(r.data.stores[0].savedAt, undefined);
  assert.equal(r.saved.th.bb, undefined);
});

test('shopsNote: the status line says how many shops are shown from their last list and how many are missing', () => {
  assert.equal(shopsNote([store('a'), store('m', { linkOnly: true, ok: true })]), '');
  assert.equal(shopsNote([store('a', { ok: false, savedAt: 'x' }), store('b', { ok: false, savedAt: 'x' }), store('c', { ok: false })]),
    " 2 shops didn't answer just now, so their last list is shown. 1 shop couldn't be checked (see Stores checked).");
});

test('storeText: a shop read in part, or with stock not confirmed, says so', () => {
  assert.equal(storeText(store('a', { partial: 'time', unconfirmed: 3 }), NOW).note, 'Only part of its list could be read in time · 3 of them not confirmed in stock');
  assert.equal(storeText(store('a', { partial: 'pages' }), NOW).note, 'Only its first 40 pages were read');
});

test('mergeSaved: a list read only in part does not replace a whole one; fromSaved builds the page when the request fails', () => {
  const day1 = { region: 'th', checked: '2026-12-09T06:00:00Z', fx: { usdToLocal: 32.5 }, offers: [offer('bb', 'B'), offer('bb', 'C')], stores: [store('bb', { count: 2 })] };
  const r1 = mergeSaved(day1, {}, NOW);
  const day2 = { region: 'th', checked: '2026-12-09T09:00:00Z', offers: [offer('bb', 'B')], stores: [store('bb', { count: 1, partial: 'time' })] };
  const r2 = mergeSaved(day2, r1.saved, NOW);
  assert.equal(r2.saved.th.bb.offers.length, 2);
  assert.equal(r2.saved.thFx.usdToLocal, 32.5);
  const page = fromSaved('th', r2.saved, NOW, "Couldn't check");
  assert.equal(page.fromBrowser, true);
  assert.deepEqual(page.stores.map(s => [s.id, s.ok, s.count, s.savedAt, s.error]), [['bb', false, 2, '2026-12-09T06:00:00Z', "Couldn't check"]]);
  assert.equal(storeText(page.stores[0], NOW).note, "List from 4 h ago: couldn't check just now");
  assert.deepEqual(page.offers.map(o => [o.title, o.savedAt]), [['B', '2026-12-09T06:00:00Z'], ['C', '2026-12-09T06:00:00Z']]);
  assert.equal(page.fx.usdToLocal, 32.5);
  assert.equal(fromSaved('au', r2.saved, NOW), null);
});

test('Sealed: pre-orders are stock-checked too; the marks survive a fall back to the last list', async () => {
  Object.assign(mockStores, { shopifyListRefused: true, soldOut: ['the-hobbit-play-booster-display-'], searchMisses: ['final-fantasy-commander-deck-revival-trance'] });
  const first = (await call()).body;
  const trance = (b) => b.offers.find(o => o.title === 'Final Fantasy Commander Deck - Revival Trance');
  assert.equal(trance(first).stockUnconfirmed, true);
  // Next time Big Bear refuses both ways: its last list is shown, with the same mark, and without the sold-out box.
  Object.assign(mockStores, { shopifyPagesRefused: true, suggestAsked: [] });
  clearMemo();
  const { body } = await call();
  assert.ok(body.stores.find(s => s.id === 'bigbear').savedAt);
  assert.equal(trance(body).stockUnconfirmed, true);
  assert.ok(!body.offers.some(o => o.title === 'The Hobbit - Play Booster Display'));
  assert.ok(!pick(body.offers, { mode: 'deals', within: 25 }).some(o => o.title === 'Final Fantasy Commander Deck - Revival Trance'));
});

test('Sealed: when the stock check runs out of time, the answers so far stand and unasked Deals candidates stay off Deals', async () => {
  const { totalMs } = SEALED_PACE;
  Object.assign(mockStores, { shopifyListRefused: true, soldOut: ['lorwyn-eclipsed-commander-deck-blight-curse'], slowSearchAfter: 1 });
  SEALED_PACE.totalMs = 6000; // stock check stops at 1 s; the slow search answers after 3 s
  try {
    const { body } = await call();
    const titles = body.offers.map(o => o.title);
    // 1st Pick's first answer (sold out) came in time and stands.
    assert.ok(!titles.includes('Lorwyn Eclipsed Commander Deck - Blight Curse'), titles.join(' | '));
    // Deals candidates never answered are marked, so Deals leaves them out.
    const deals = pick(body.offers, { mode: 'deals', within: 25 });
    assert.ok(deals.every(o => !['firstpick', 'power9', 'bigbear'].includes(o.storeId) || !o.stockUnconfirmed));
    assert.ok(body.offers.some(o => o.stockUnconfirmed));
  } finally { SEALED_PACE.totalMs = totalMs; mockStores.slowSearchAfter = 0; }
});
