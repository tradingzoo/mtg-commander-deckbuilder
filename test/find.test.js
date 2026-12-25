import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch, mockStores } from './mock-fetch.js';
import find, { onlinePrices } from '../api/find.js';
import { titleMatches, norm, parseShopifySuggest, parseShopifyProduct, parseYannick, parseSabai, parseLevelmax, parseNox, sortListings } from '../api/_stores.js';
import { FIRSTPICK_SUGGEST, FIRSTPICK_PRODUCT, YANNICK_HTML, YANNICK_SOLD_OUT_HTML, SABAI_HTML, GIMLI_PRINTS, LEVELMAX_HTML, NOX_SINGLES } from './store-fixtures.js';

before(installMockFetch);
beforeEach(() => { mockStores.sabaiDown = false; mockStores.yannickSoldOut = false; });

function call(url) {
  const req = Readable.from([]);
  Object.assign(req, { url, method: 'GET', headers: {} });
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }) };
    find(req, res);
  });
}

const CARD = 'Gimli of the Glittering Caves';

test('titleMatches: the card and its printings, not cards that only share a word', () => {
  assert.ok(titleMatches('Gimli of the Glittering Caves [LotR Commander]', CARD));
  assert.ok(titleMatches('Gimli of the Glittering Caves (Extended Art)', CARD));
  assert.ok(titleMatches('GIMLI OF THE GLITTERING CAVES', CARD));
  assert.ok(!titleMatches("Gimli's Axe [LTR]", 'Gimli'));
  assert.ok(!titleMatches('Gimli, Mournful Avenger', CARD));
  assert.ok(!titleMatches('Sol Ring Sleeves', 'Sol Ring'), 'a longer name is a different product');
  assert.ok(titleMatches('Dain of the Ancient Halls [Tales]', 'Dáin of the Ancient Halls'), 'accents ignored');
  assert.ok(titleMatches('Gimli&#x27;s Axe (130) (LTR)', 'Gimli’s Axe'), 'entities and curly apostrophes');
  assert.ok(titleMatches('Fable of the Mirror-Breaker [NEO]', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'), 'front face');
  assert.equal(norm('  Dáin   of ’Halls '), "dain of 'halls");
});

test('1st Pick: suggest keeps only this card, product lists buyable conditions in baht', () => {
  const hits = parseShopifySuggest(FIRSTPICK_SUGGEST, CARD);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].url, '/products/gimli-of-the-glittering-caves-the-lord-of-the-rings-tales-of-middle-earth-commander');
  const rows = parseShopifyProduct(FIRSTPICK_PRODUCT, 'https://1stpickhs-onlineshop.com', hits[0].title);
  assert.deepEqual(rows.map(r => [r.finish, r.price, r.inStock]), [['Near Mint', 45, true], ['Lightly Played', 40, true]]);
  assert.equal(rows[0].set, 'The Lord of the Rings: Tales of Middle-Earth Commander');
  assert.equal(rows[0].name, CARD);
  const soldOut = parseShopifyProduct({ ...FIRSTPICK_PRODUCT, variants: FIRSTPICK_PRODUCT.variants.map(v => ({ ...v, available: false })) }, '', '');
  assert.equal(soldOut.length, 1, 'a sold-out printing still shows once');
  assert.equal(soldOut[0].inStock, false);
});

test('Yannick: reads name, set, price with commas, quantity and condition', () => {
  const { listings, outOfStockCount } = parseYannick(YANNICK_HTML, CARD);
  assert.equal(outOfStockCount, 0);
  assert.equal(listings.length, 2, "Gimli's Fury is left out");
  assert.deepEqual(listings[0], { name: CARD, set: 'LTC', finish: 'Non-Foil - NM', price: 1250, qty: '2', inStock: true,
    url: 'https://yannickthegathering.com/products/gimli-of-the-glittering-caves-115-ltc' });
  assert.equal(listings[1].name, `${CARD} (Japanese)`);
  assert.equal(listings[1].price, 30);
});

test('Yannick: sold-out search reports how many copies they list', () => {
  const r = parseYannick(YANNICK_SOLD_OUT_HTML, CARD);
  assert.deepEqual(r, { listings: [], outOfStockCount: 3 });
});

test('Sabai: reads the Inertia page data, quantity 0 is sold out', () => {
  const rows = parseSabai(SABAI_HTML, CARD);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { name: `${CARD} (Extended Art)`, set: 'The Lord of the Rings: Tales of Middle-earth Commander Decks Variants',
    finish: 'Non-foil', price: 720, qty: 1, inStock: true, url: 'https://sabaicards.com/products/view/179789',
    scryfallId: null, number: null, foil: false, preorder: false });
  assert.equal(rows[1].inStock, false);
  assert.throws(() => parseSabai('<html>blocked</html>', CARD));
});

test('LeveLmax: name, condition, set, foil badge and price with commas', () => {
  const { listings } = parseLevelmax(LEVELMAX_HTML, CARD);
  assert.deepEqual(listings, [
    { name: CARD, set: 'LTC', finish: 'NM · Foil', price: 1180, qty: null, inStock: true,
      url: 'https://www.tomorrowlion.com/card/a0dd17da-9773-4a17-9aa7-4cd8958e1ef8' },
    { name: CARD, set: 'LTC', finish: 'LP', price: 390, qty: null, inStock: true,
      url: 'https://www.tomorrowlion.com/card/ffdf9d2a-0000-4000-8000-000000000002' },
  ], "Gimli's Axe is left out, and the foil badge doesn't leak to the next card");
  assert.deepEqual(parseLevelmax('<p>0 ใบ</p>', CARD), { listings: [] });
});

test('Nox: one listing per condition, quantities, card page link', () => {
  const rows = parseNox(NOX_SINGLES, CARD, false);
  assert.deepEqual(rows.map(r => [r.finish, r.price, r.qty, r.inStock]), [['EX', 380, 2, true], ['NM', 420, 1, true]], "Gimli's Axe is left out");
  assert.equal(rows[0].url, 'https://noxtcg.com/cards/mtg/179001-gimli-of-the-glittering-caves');
  assert.equal(rows[0].set, 'The Lord of the Rings: Tales of Middle-earth Commander');
  assert.equal(parseNox(NOX_SINGLES, CARD, true)[0].finish, 'EX · Foil');
  assert.deepEqual(parseNox({ results: [{ id: 5, name: 'Arcane Signet (201)', set: {}, stock: [{ condition: 'NM', quantity: 1, price_thb: 450 }] }] }, 'Arcane Signet', false).length, 1,
    'collector number suffix still matches');
  assert.deepEqual(parseNox(null, CARD, false), []);
});

test('sortListings: in stock first, then cheapest', () => {
  const s = sortListings([{ price: 10, inStock: false }, { price: 50, inStock: true }, { price: 20, inStock: true }, { price: null, inStock: true }]);
  assert.deepEqual(s.map(x => x.price), [20, 50, null, 10]);
});

test('onlinePrices: cheapest printing with a price', () => {
  const o = onlinePrices(GIMLI_PRINTS);
  assert.equal(o.usd.price, 1.1);
  assert.equal(o.eur.price, 0.95);
  assert.equal(o.printings, 3);
  assert.deepEqual(onlinePrices([]), { usd: null, eur: null, cardhoarder: null, printings: 0 });
});

test('/api/find: all three stores, cheapest in-stock store first, cached', async () => {
  const r = await call('/api/find?name=gimli glittering');
  assert.equal(r.status, 200);
  assert.equal(r.body.card.name, CARD);
  assert.deepEqual(r.body.stores.map(s => [s.id, s.inStock, s.cheapest]),
    [['yannick', true, 30], ['firstpick', true, 40], ['power9', true, 95], ['nox', true, 380], ['levelmax', true, 390], ['sabai', true, 720], ['bigbear', false, null]]);
  assert.equal(r.body.stores.find(s => s.id === 'nox').area, 'Chiang Mai · ships to Bangkok');
  assert.equal(r.body.stores.find(s => s.id === 'sabai').area, 'Bangkok');
  assert.equal(r.body.stores.find(s => s.id === 'bigbear').ok, true, 'no listing is not an error');
  const p9 = r.body.stores.find(s => s.id === 'power9');
  // Power9's own shop app: its stock API, one row per printing and finish; Gimli's Axe left out, "0115 - Traditional Foil" adds nothing.
  assert.deepEqual(p9.listings.map(l => [l.name, l.set, l.finish, l.price, l.qty, l.inStock, l.url]), [
    ['Gimli of the Glittering Caves', 'Tales of Middle-earth Commander #115', 'Non-foil', 95, 2, true, 'https://power9cardstore.com/p/c/LTC/115'],
    ['Gimli of the Glittering Caves', 'Tales of Middle-earth Commander #115', 'Foil', 240, 1, true, 'https://power9cardstore.com/p/c/LTC/115/foil']]);
  assert.equal(p9.searchUrl, 'https://power9cardstore.com/shop?search=Gimli%20of%20the%20Glittering%20Caves');
  assert.equal(r.body.online.usdToThb, 32.5);
  assert.ok(Math.abs(r.body.online.eurToUsd - 1 / 0.86) < 1e-9);
  assert.match(r.body.links.hareruya, /hareruyamtg\.com.*Gimli%20of%20the%20Glittering%20Caves/);
  assert.match(r.headers['cache-control'], /s-maxage=1800/);
});

test('/api/find: a blocked store says so and still gives its search link', async () => {
  mockStores.sabaiDown = true;
  mockStores.yannickSoldOut = true;
  const r = await call(`/api/find?name=${encodeURIComponent(CARD)}`);
  assert.equal(r.status, 200);
  const sabai = r.body.stores.find(s => s.id === 'sabai');
  assert.equal(sabai.ok, false);
  assert.match(sabai.searchUrl, /^https:\/\/sabaicards\.com\/products\/singles\?search=Gimli/);
  const yan = r.body.stores.find(s => s.id === 'yannick');
  assert.equal(yan.inStock, false);
  assert.equal(yan.outOfStockCount, 3);
  assert.equal(r.body.stores[0].id, 'firstpick', 'the store with stock comes first');
});

test('/api/find: bad input', async () => {
  assert.equal((await call('/api/find?name=x')).status, 400);
  const r = await call('/api/find?name=zzzzqqq');
  assert.equal(r.status, 404);
  assert.match(r.body.error, /No card called/);
});

// ---------- Brisbane / Queensland (region=au) ----------
import { titleMatches as tm, auSearchHandles, isMtgSingle, parseAuProduct, scryfallIdTag, STORES_AU } from '../api/_stores.js';
import { GOODGAMES_SUGGEST, GOODGAMES_PRODUCT, RAPTOR_SEARCH_HTML, RAPTOR_PRODUCT, PLAYMANTIS_PRODUCT, WONDERLAND_FF_PRODUCT } from './store-fixtures.js';
import { money, currentRegion } from '../public/js/region.js';

test('AU titles: a collector number after the name counts, only when asked', () => {
  assert.ok(tm('Sol Ring 267/342 (Commander: Outlaws of Thunder Junction)', 'Sol Ring', { numbered: true }));
  assert.ok(tm('Sol Ring 7 Rare Foil Commander Collection: Black NM/M', 'Sol Ring', { numbered: true }));
  assert.ok(!tm('Sol Ring 267/342 (Commander: Outlaws of Thunder Junction)', 'Sol Ring'), 'Thai stores keep the strict rule');
  assert.ok(!tm('Sol Ring Sleeves', 'Sol Ring', { numbered: true }));
  assert.ok(!tm("Balin's Tomb - Ancient Tomb 357", 'Ancient Tomb', { numbered: true }));
});

test('AU search: quick-search hits plus full-search links whose handle is the card, in stock first', () => {
  const h = auSearchHandles(GOODGAMES_SUGGEST, RAPTOR_SEARCH_HTML, CARD);
  assert.deepEqual(h, ['gimli-of-the-glittering-caves-115-commander-the-lord-of-the-rings-tales-of-middle-earth',
    'gimli-of-the-glittering-caves-115-rare-tales-of-middle-earth-commander-nmm-1'], "puzzle, Gimli's Axe, gift card and Mournful Avenger left out");
  assert.deepEqual(auSearchHandles(null, '', CARD), []);
  const sold = structuredClone(GOODGAMES_SUGGEST);
  for (const p of sold.resources.results.products) p.available = false;
  assert.deepEqual(auSearchHandles(sold, RAPTOR_SEARCH_HTML, CARD), [h[1], h[0]], 'sold out last');
  assert.deepEqual(auSearchHandles(sold, RAPTOR_SEARCH_HTML, CARD, { inStockOnly: true }), [h[1]],
    'singles: the quick search says sold out, so not opened; a full-search link (stock unknown) still is');
  assert.deepEqual(auSearchHandles(null, '<a href="/products/gimlis-axe-130">', "Gimli's Axe"), ['gimlis-axe-130'], 'apostrophes dropped like Shopify handles');
});

test('AU products: Magic singles only, buyable conditions in dollars, set from the title', () => {
  assert.ok(isMtgSingle(GOODGAMES_PRODUCT), 'a "Card Type: Sorcery" tag does not make it another game');
  assert.ok(isMtgSingle(RAPTOR_PRODUCT));
  assert.ok(isMtgSingle(PLAYMANTIS_PRODUCT));
  assert.ok(!isMtgSingle(WONDERLAND_FF_PRODUCT), 'Final Fantasy TCG');
  assert.ok(!isMtgSingle({ type: 'Puzzles', vendor: 'Iello', tags: ['Magic: The Gathering'] }));
  const gg = parseAuProduct(GOODGAMES_PRODUCT, 'https://www.goodgames.com.au', CARD);
  assert.deepEqual(gg.map(r => [r.finish, r.price, r.inStock]), [['NM', 2.5, true], ['LP', 2, true]]);
  assert.equal(gg[0].set, '115 (Commander: The Lord of the Rings: Tales of Middle-earth)');
  assert.equal(gg[0].url, 'https://www.goodgames.com.au/products/gimli-of-the-glittering-caves-115-commander-the-lord-of-the-rings-tales-of-middle-earth');
  const rp = parseAuProduct(RAPTOR_PRODUCT, 'https://raptorgames.com', CARD);
  assert.deepEqual(rp.map(r => [r.set, r.finish, r.price]), [['115 Rare Tales of Middle-earth Commander', '', 3]], 'NM/M and Default Title dropped');
  assert.equal(scryfallIdTag(PLAYMANTIS_PRODUCT), '880ffa23-ed71-4f39-aa66-0953a1f20fe9');
  assert.equal(scryfallIdTag(GOODGAMES_PRODUCT), null);
});

test('/api/find?region=au: Brisbane stores in AUD, MTG Mate as a link, Thai stores untouched', async () => {
  const r = await call(`/api/find?name=${encodeURIComponent(CARD)}&region=au`);
  assert.equal(r.status, 200);
  assert.equal(r.body.region, 'au');
  assert.equal(r.body.currency, 'AUD');
  assert.deepEqual(r.body.stores.map(s => [s.id, s.inStock, s.cheapest]),
    [['goodgames', true, 2], ['playmantis', true, 2.8], ['raptor', true, 3], ['gameology', true, 6.95], ['wonderland', false, null], ['mtgmate', false, null], ['target', false, null]]);
  // Target: a link to its Magic products, with a note that it sells packs and tins, not single cards.
  const tgt = r.body.stores.find(s => s.id === 'target');
  assert.deepEqual([tgt.linkOnly, tgt.noSingles, tgt.searchUrl], [true, true, 'https://www.target.com.au/search?text=magic%20the%20gathering']);
  assert.match(tgt.note, /packs and tins, not single cards/);
  assert.equal(r.body.stores.find(s => s.id === 'mtgmate').note, undefined, 'MTG Mate keeps the usual words');
  // Gameology: the in-stock foil (found by the search page asked for in-stock products, its title starting "FOIL"),
  // in Australian dollars (asked with country=AU; the mock answers a US server in US dollars otherwise).
  const go = r.body.stores.find(s => s.id === 'gameology');
  assert.deepEqual(go.listings.map(l => [l.name, l.set, l.finish, l.price, l.inStock]), [
    ['Gimli of the Glittering Caves', 'Tales of Middle-earth Commander #115', 'Foil', 6.95, true],
    ['Gimli of the Glittering Caves', 'Tales of Middle-earth Commander #115', 'Non-foil', 2.95, false]]);
  assert.equal(go.area, 'Melbourne · ships to Brisbane');
  assert.equal(r.body.stores.length, STORES_AU.length);
  const pm = r.body.stores.find(s => s.id === 'playmantis');
  assert.equal(pm.listings[0].set, 'Tales of Middle-earth Commander #115', 'set filled in from the Scryfall id');
  assert.equal(pm.area, 'Annerley, Brisbane');
  const mate = r.body.stores.find(s => s.id === 'mtgmate');
  assert.equal(mate.linkOnly, true);
  assert.equal(mate.searchUrl, 'https://www.mtgmate.com.au/cards/search?q=Gimli%20of%20the%20Glittering%20Caves');
  assert.ok(!r.body.stores.find(s => s.id === 'wonderland').listings.length, 'the Final Fantasy card is left out');
  assert.equal(r.body.online.usdToAud, 1.5);
  const th = await call(`/api/find?name=${encodeURIComponent(CARD)}`);
  assert.equal(th.body.region, 'th');
  assert.ok(th.body.stores.every(s => !['goodgames', 'mtgmate'].includes(s.id)));
});

test('/api/find?region=au: a store that is down says so', async () => {
  mockStores.raptorDown = true;
  try {
    const r = await call(`/api/find?name=${encodeURIComponent(CARD)}&region=au`);
    const raptor = r.body.stores.find(s => s.id === 'raptor');
    assert.equal(raptor.ok, false);
    assert.match(raptor.searchUrl, /^https:\/\/raptorgames\.com\/search\?q=Gimli/);
  } finally { mockStores.raptorDown = false; }
});

test('region helper: money formats and the saved choice', () => {
  assert.equal(money(1250, 'th'), '฿1,250');
  assert.equal(money(12.5, 'au'), 'A$12.50');
  assert.equal(money(40, 'au'), 'A$40');
  assert.equal(money(null, 'au'), '');
  assert.equal(currentRegion('?region=au'), 'au');
  assert.equal(currentRegion('?card=x'), 'th');
});
