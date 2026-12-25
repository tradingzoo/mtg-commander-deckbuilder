// Store changes of 25 Dec 2026: Power9 moved to its own shop app (a JSON stock API, no longer Shopify), Gameology
// (Melbourne, ships) joined the Australian list, and Target joined the Australian Sealed list as a link (bot wall).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePower9, codedTitle, auTitle, auSearchHandles, parseAuProduct, isMtgSingle, checkStore, clearPace, STORES, STORES_AU, AU_MARKET, POWER9_PAGES } from '../api/_stores.js';
import { parsePower9Sealed, SEALED_STORES, SEALED_STORES_AU, SEALED_PACE, clearMemo, clearLastGood } from '../api/_sealed.js';
import { installMockFetch, mockStores } from './mock-fetch.js';
import { pickCopies } from '../public/js/wishlist-core.js';
import { matchPrint } from '../api/_singles.js';
import { POWER9_STOCK_GIMLI, GAMEOLOGY_SUGGEST, GAMEOLOGY_SEARCH_HTML, GAMEOLOGY_PRODUCTS } from './store-fixtures.js';
import { POWER9_STOCK_SEALED } from './sealed-fixtures.js';
import { GIMLI_SINGLES_PRINTS } from './singles-fixtures.js';

const CARD = 'Gimli of the Glittering Caves';

test('Power9 singles: its stock API, one row per printing and finish, other cards left out', () => {
  const rows = parsePower9(POWER9_STOCK_GIMLI, CARD);
  assert.deepEqual(rows.map(r => [r.name, r.set, r.finish, r.price, r.qty, r.inStock, r.number, r.foil, r.scryfallId]), [
    [CARD, 'Tales of Middle-earth Commander #115', 'Non-foil', 95, 2, true, '115', false, '880ffa23-ed71-4f39-aa66-0953a1f20fe9'],
    [CARD, 'Tales of Middle-earth Commander #115', 'Foil', 240, 1, true, '115', true, '880ffa23-ed71-4f39-aa66-0953a1f20fe9'],
  ]);
  assert.equal(rows[1].url, 'https://power9cardstore.com/p/c/LTC/115/foil');
  assert.deepEqual(parsePower9({ items: [] }, CARD), []);
  assert.deepEqual(parsePower9(null, CARD), []);
});

test('Power9 singles: a real look is kept in the name, a bare number or "Traditional Foil" is not', () => {
  const item = (variation, extra = {}) => ({ ...POWER9_STOCK_GIMLI.items[0], variation, ...extra });
  const names = ['Borderless', 'Extended Art', '0358', '0239 - Traditional Foil', 'Buy-a-Box Double Rainbow Foil', '']
    .map(v => parsePower9({ items: [item(v)] }, CARD)[0].name);
  assert.deepEqual(names, [`${CARD} (Borderless)`, `${CARD} (Extended Art)`, CARD, CARD, `${CARD} (Buy-a-Box Double Rainbow Foil)`, CARD]);
  // No set code or number: the shop's search page instead of a printing page. Another game's card: left out.
  assert.equal(parsePower9({ items: [item('', { setCode: '', set: '', collectorNumber: '' })] }, CARD)[0].url,
    'https://power9cardstore.com/shop?search=Gimli%20of%20the%20Glittering%20Caves');
  assert.deepEqual(parsePower9({ items: [item('', { gameId: 'pokemon' })] }, CARD), []);
  assert.deepEqual(parsePower9({ items: [item('', { productType: 'sealed' })] }, CARD), []);
});

test('Power9 singles on the Deals page: matched to the printing by its Scryfall id and finish', () => {
  const [plain, foil] = parsePower9(POWER9_STOCK_GIMLI, CARD);
  assert.deepEqual([matchPrint(plain, GIMLI_SINGLES_PRINTS).usd, matchPrint(plain, GIMLI_SINGLES_PRINTS).foil], [2, 'nonfoil']);
  assert.deepEqual([matchPrint(foil, GIMLI_SINGLES_PRINTS).usd, matchPrint(foil, GIMLI_SINGLES_PRINTS).foil], [5, 'foil']);
});

test('Power9 sealed: on-the-shelf MTG products in baht; accessories and other games left out', () => {
  const rows = parsePower9Sealed(POWER9_STOCK_SEALED);
  assert.deepEqual(rows.map(r => [r.title, r.price, r.qty, r.url]), [
    ['BOOSTER BOX BATTLE FOR ZENDIKAR', 5000, 1, 'https://power9cardstore.com/p/s/t-s1'],
    ['Final Fantasy Play Booster Box', 7900, 2, 'https://power9cardstore.com/p/s/t-s2'],
  ]);
  const one = POWER9_STOCK_SEALED.items[0];
  assert.deepEqual(parsePower9Sealed({ items: [{ ...one, totalAvailable: 0, availableQty: 0 }, { ...one, gameId: 'pokemon' }, { ...one, stale: true }] }), []);
  assert.equal(parsePower9Sealed({ items: [{ ...one, templateId: null }] })[0].url,
    'https://power9cardstore.com/shop?category=sealed&search=BOOSTER%20BOX%20BATTLE%20FOR%20ZENDIKAR');
});

test('Power9 is read from its stock API on both pages, with links to its new shop pages', () => {
  const card = STORES.find(s => s.id === 'power9');
  assert.equal(card.search('Sol Ring'), 'https://power9cardstore.com/shop?search=Sol%20Ring');
  assert.equal(SEALED_STORES.find(s => s.id === 'power9').page, 'https://power9cardstore.com/shop?category=sealed');
});

test('Gameology titles: set code and number in brackets, then the set; foils start with "FOIL"', () => {
  assert.deepEqual(codedTitle('Sol Ring (CC1-007) - Commander Collection: Green - Magic The Gathering', 'Sol Ring'),
    { name: 'Sol Ring', set: 'Commander Collection: Green #7' });
  assert.deepEqual(codedTitle('Sol Ring - Human (0410) (LTC-410) - Tales of Middle-earth Commander - Magic The Gathering', 'Sol Ring'),
    { name: 'Sol Ring (Human)', set: 'Tales of Middle-earth Commander #410' });
  assert.deepEqual(codedTitle('Arcane Signet (Borderless) (CMM-653) - Commander Masters (Borderless) - Magic The Gathering', 'Arcane Signet'),
    { name: 'Arcane Signet (Borderless)', set: 'Commander Masters #653' }, 'a look in the set name goes with the name, once');
  assert.deepEqual(codedTitle(auTitle('FOIL Arcane Signet (0334) (Surge Foil) (FIC-334) - Commander: FINAL FANTASY - Magic The Gathering'), 'Arcane Signet'),
    { name: 'Arcane Signet (Surge Foil)', set: 'Commander: FINAL FANTASY #334' });
  assert.equal(codedTitle('Sol Ring 237 (Commander: Murders at Karlov Manor)', 'Sol Ring'), null, 'other shops keep their own reading');
  assert.equal(auTitle('FOIL Cyclonic Rift (CMM-084) - Commander Masters'), 'Cyclonic Rift (CMM-084) - Commander Masters');
  assert.equal(auTitle('Foilborn Spirit'), 'Foilborn Spirit');
});

test('Gameology search: foils found by title and by "foil-" handles; an in-stock search page counts as in stock', () => {
  const h = auSearchHandles(GAMEOLOGY_SUGGEST, GAMEOLOGY_SEARCH_HTML, CARD, { pageInStock: true });
  assert.deepEqual(h, ['foil-gimli-of-the-glittering-caves-ltc-115-tales-of-middle-earth-commander',
    'gimli-of-the-glittering-caves-ltc-115-tales-of-middle-earth-commander'], "in stock first, Gimli's Axe left out");
  const fromSuggest = { resources: { results: { products: [{ title: 'FOIL Gimli of the Glittering Caves (LTC-115) - Tales of Middle-earth Commander', handle: 'x', available: true }] } } };
  assert.deepEqual(auSearchHandles(fromSuggest, '', CARD), ['x']);
});

test('Gameology products: finish from the title or its Printing tag, set and number from the title', () => {
  assert.ok(GAMEOLOGY_PRODUCTS.every(isMtgSingle));
  const [plain] = parseAuProduct(GAMEOLOGY_PRODUCTS[0], 'https://www.gameology.com.au', CARD);
  const [foil] = parseAuProduct(GAMEOLOGY_PRODUCTS[1], 'https://www.gameology.com.au', CARD);
  assert.deepEqual([plain.name, plain.set, plain.finish, plain.price, plain.inStock], [CARD, 'Tales of Middle-earth Commander #115', 'Non-foil', 2.95, false]);
  assert.deepEqual([foil.name, foil.set, foil.finish, foil.price, foil.inStock], [CARD, 'Tales of Middle-earth Commander #115', 'Foil', 6.95, true]);
  // No tag: the "FOIL" at the front still says foil.
  const [untagged] = parseAuProduct({ ...GAMEOLOGY_PRODUCTS[1], tags: [] }, 'https://www.gameology.com.au', CARD);
  assert.equal(untagged.finish, 'Foil');
  // The Deals page matches it to the right printing and finish.
  assert.deepEqual([matchPrint(foil, GIMLI_SINGLES_PRINTS).usd, matchPrint(foil, GIMLI_SINGLES_PRINTS).foil], [5, 'foil']);
});

test('Australian list: Gameology on Cards and Sealed, Target a link on both, prices asked in Australian dollars', () => {
  const go = STORES_AU.find(s => s.id === 'gameology');
  assert.equal(go.area, 'Melbourne · ships to Brisbane');
  assert.equal(go.search('Sol Ring'), 'https://www.gameology.com.au/search?q=Sol%20Ring');
  const tc = STORES_AU.find(s => s.id === 'target');
  assert.deepEqual([tc.linkOnly, tc.noSingles, tc.run], [true, true, null], 'on Cards as a link only: no singles, bot wall');
  const target = SEALED_STORES_AU.find(s => s.id === 'target');
  assert.equal(target.linkOnly, true);
  assert.equal(target.run, undefined);
  assert.equal(SEALED_STORES_AU.find(s => s.id === 'gameology').page, 'https://www.gameology.com.au/collections/magic-tcg');
  assert.equal(AU_MARKET, 'country=AU');
});

test('Gameology: an etched foil reads as etched; a set name ending in a colon loses it', () => {
  const etched = { title: 'FOIL Arcane Signet (589) (Foil Etched) (SLD-589) - Secret Lair Drop Series - Magic The Gathering', handle: 'e', type: 'Single Cards',
    tags: ['Printing_Foil', 'Single Cards'], variants: [{ title: 'Default Title', price: 4895, available: true }] };
  const [row] = parseAuProduct(etched, 'https://www.gameology.com.au', 'Arcane Signet');
  assert.deepEqual([row.name, row.set, row.finish], ['Arcane Signet (Foil Etched)', 'Secret Lair Drop Series #589', 'Etched Foil']);
  const champ = { ...etched, title: 'FOIL Etched Champion (SOM-010) - Scars of Mirrodin - Magic The Gathering' };
  assert.equal(parseAuProduct(champ, 'https://www.gameology.com.au', 'Etched Champion')[0].finish, 'Foil', '"Etched" in the card name is not the finish');
  assert.equal(codedTitle('Sol Ring (VOC-070) - Crimson Vow Commander: - Magic The Gathering', 'Sol Ring').set, 'Crimson Vow Commander #70');
});

test('Gameology sealed: the web-page reading (used when the product list is refused) also asks for Australian dollars', async () => {
  installMockFetch();
  Object.assign(mockStores, { shopifyListRefused: true, shopifyPagesRefused: false, listBusy: false, extraCollections: {} });
  SEALED_PACE.gapMs = 0; clearMemo(); clearLastGood(); clearPace();
  try {
    const items = await SEALED_STORES_AU.find(s => s.id === 'gameology').run({});
    assert.equal(items.via, 'pages');
    assert.deepEqual(items.map(i => [i.title, i.price]), [['Magic Nauctis the Sunken Realm Collector Booster Box', 579.95]]);
  } finally { mockStores.shopifyListRefused = false; }
});

test('Power9 singles: reads more pages when the search has more than 100 hits, up to POWER9_PAGES', async () => {
  installMockFetch();
  const before = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname !== 'power9cardstore.com') return before(url, init);
    const page = Number(u.searchParams.get('page'));
    asked.push(page);
    const item = { ...POWER9_STOCK_GIMLI.items[0], id: `p${page}`, collectorNumber: String(100 + page) };
    return new Response(JSON.stringify({ items: [item], pagination: { page, limit: 100, totalItems: 900, totalPages: 9 } }), { status: 200 });
  };
  try {
    const r = await checkStore(STORES.find(s => s.id === 'power9'), CARD);
    assert.deepEqual(asked, Array.from({ length: POWER9_PAGES }, (_, i) => i + 1));
    assert.equal(r.listings.length, POWER9_PAGES);
  } finally { globalThis.fetch = before; }
});

test('Target is left out of the wishlist\'s "check these too" links (it sells no single cards); MTG Mate stays', () => {
  const s = pickCopies({ card: { name: CARD }, stores: [
    { id: 'mtgmate', name: 'MTG Mate', ok: true, linkOnly: true, searchUrl: 'https://www.mtgmate.com.au/cards/search?q=x', listings: [] },
    { id: 'target', name: 'Target', ok: true, linkOnly: true, noSingles: true, searchUrl: 'https://www.target.com.au/search?text=magic', listings: [] },
  ] });
  assert.deepEqual(s.linkOnly.map(x => x.name), ['MTG Mate']);
});
