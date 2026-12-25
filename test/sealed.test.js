import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch, mockStores } from './mock-fetch.js';
import sealed from '../api/sealed.js';
import { sealedKind, setIndex, findSet, matchProduct, sameWords, sealedFromGroup, referenceFor, clearMemo,
  parseShopifyCollection, parseNoxProducts, parseLevelmaxSealed, parseYannickTiles, parseSabaiSealed } from '../api/_sealed.js';
import { TCG_GROUPS, TCG, POWER9_SEALED, BIGBEAR_SEALED, NOX_SEALED, LEVELMAX_SEALED, YANNICK_SEALED, SABAI_SEALED } from './sealed-fixtures.js';

before(installMockFetch);
beforeEach(() => { mockStores.sabaiDown = false; mockStores.tcgDown = false; clearMemo(); });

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

test('sealedKind: store and TCGplayer wordings land on the same labels', () => {
  const k = (t) => sealedKind(t).kind;
  assert.equal(k('Final Fantasy Collector Booster Box'), 'collector-box');
  assert.equal(k('FINAL FANTASY - Collector Booster Display'), 'collector-box');
  assert.equal(k('FINAL FANTASY - Collector Booster Pack'), 'collector-pack');
  assert.equal(k('FINAL FANTASY - Collector Booster Sample Pack'), 'sample-pack');
  assert.equal(k('Teenage Mutant Ninja Turtles - Play Booster Display'), 'play-box');
  assert.equal(k('Marvel Super Heroes Play Booster Box'), 'play-box');
  assert.equal(k('The Hobbit - Play Booster Pack -'), 'play-pack');
  assert.equal(k('Teenage Mutant Ninja Turtles - Pizza Bundle'), 'bundle');
  assert.equal(k('The Hobbit - Gift Bundle -'), 'gift-bundle');
  assert.equal(k('Lorwyn Fat Pack'), 'bundle');
  assert.equal(k('Innistrad: Crimson Vow Bundle Gift Edition'), 'gift-bundle');
  assert.equal(k('Lorwyn Eclipsed - Prerelease Kit'), 'prerelease');
  assert.equal(k('BOOSTER BOX BATTLE FOR ZENDIKAR'), 'booster-box');
  assert.equal(k('Reality Fracture - Secret Lair Bundle -'), 'secret-lair');
  assert.equal(k('Commander 2019 - Set of 4'), 'deck-set');
  // Stores also write the number as a word; it must not fall back to a single "Commander deck".
  assert.equal(k('Final Fantasy Commander Deck - Set of Four'), 'deck-set');
  assert.equal(sealedKind('Final Fantasy Commander Deck - Set of Four').setOf, 4);
  assert.equal(sealedKind('Lorwyn Eclipsed Commander Decks [Set of Two]').setOf, 2);
  assert.equal(sealedKind('Commander 2019 - Set of 4').setOf, 4);
  assert.equal(k('Bloomburrow - Tin (Skunk)'), null);
  assert.ok(sealedKind('FINAL FANTASY - Play Booster Display Case').isCase);
  assert.equal(sealedKind('FINAL FANTASY - Collector Booster Display (Japanese)').lang, 'ja');
});

test('sealedKind: commander and theme decks keep the deck name and edition', () => {
  assert.deepEqual(
    [sealedKind('Lorwyn Eclipsed Commander Deck - Blight Curse')].map(x => [x.kind, x.deck, x.collectors])[0], ['commander-deck', 'blight curse', false]);
  const ce = sealedKind("Marvel Super Heroes Commander Deck - Doom Prevails (Collector's Edition) -");
  assert.deepEqual([ce.kind, ce.deck, ce.collectors], ['commander-deck', 'doom prevails', true]);
  assert.equal(sealedKind('Lorwyn Eclipsed - Theme Deck Pirates').deck, 'pirates');
  assert.ok(sealedKind('Lorwyn Eclipsed Commander Deck Display').isDisplay);
});

test('findSet: longest set name wins, Commander groups join their set, art series skipped', () => {
  const idx = setIndex(TCG_GROUPS.results);
  assert.equal(findSet('Lorwyn Eclipsed - Play Booster Display', idx).key, 'lorwyn eclipsed');
  assert.deepEqual(findSet('Lorwyn Eclipsed - Play Booster Display', idx).groups.map(g => g.groupId), [24463, 24464]);
  assert.equal(findSet('Lorwyn Fat Pack', idx).key, 'lorwyn');
  assert.equal(findSet('Final Fantasy Collector Booster Box', idx).key, 'final fantasy');
  assert.equal(findSet('Dragon Shield Matte Sleeves', idx), null);
});

const products = (...ids) => ids.flatMap(id => sealedFromGroup(TCG[id].products, TCG[id].prices));

test('sealedFromGroup: sealed items only, with market price', () => {
  const fin = products(24219);
  assert.ok(!fin.some(p => p.name === 'Cloud, Midgar Mercenary'), 'singles left out');
  assert.equal(fin.find(p => p.productId === 618890).market, 253.39);
});

test('matchProduct: same kind, same deck, same edition, never a case or another language', () => {
  const fin = products(24219, 24220);
  assert.equal(matchProduct('Final Fantasy Collector Booster Box', fin).productId, 618893);
  assert.equal(matchProduct('Final Fantasy Play Booster Box', fin).productId, 618890);
  assert.equal(matchProduct('Final Fantasy - Special Edition Collector Booster Display', fin).productId, 618950);
  assert.equal(matchProduct('Final Fantasy Collector Booster Box', fin.filter(p => p.productId !== 618893)), null, 'never falls back to the special edition');
  assert.equal(sealedKind('Kamigawa: Neon Dynasty - Theme Booster Display').kind, 'theme-booster-box');
  assert.equal(matchProduct('Final Fantasy - Bundle', fin).productId, 618894);
  assert.equal(matchProduct('Final Fantasy - Gift Bundle', fin).productId, 618895);
  assert.equal(matchProduct('Final Fantasy Collector Booster Box (Japanese)', fin).productId, 618896);
  assert.equal(matchProduct('Final Fantasy Commander Deck - Revival Trance', fin).productId, 618901);
  assert.equal(matchProduct('Final Fantasy Commander Deck - Limit Break', fin).productId, 618902, 'not the collector edition');
  assert.equal(matchProduct("Final Fantasy Commander Deck - Limit Break (Collector's Edition)", fin).productId, 618903);
  assert.equal(matchProduct('Final Fantasy Commander Deck', fin), null, 'no deck name, no guess');
  const ecl = products(24463, 24464);
  assert.equal(matchProduct('Lorwyn Eclipsed - Theme Deck Angel', ecl).productId, 656321);
  assert.equal(matchProduct('Lorwyn Eclipsed Commander Deck - Blight Curse', ecl).productId, 656341);
  assert.equal(matchProduct('Lorwyn Eclipsed - Prerelease Kit', ecl), null, 'nothing like it listed');
  assert.equal(matchProduct('Lorwyn - Booster Box', products(67)).productId, 1000);
  assert.equal(matchProduct('Marvel Super Heroes Play Booster Box', products(24553)).productId, 700001);
});

test('matchProduct: a set of commander decks is never a set of theme decks, and four decks can use the display', () => {
  const extra = (productId, name, market) => ({ productId, name, url: '', market });
  const ecl = [extra(656350, 'Lorwyn Eclipsed Theme Decks [Set of 2]', 40), ...products(24463, 24464)];
  assert.equal(matchProduct('Lorwyn Eclipsed Commander Decks [Set of Two]', ecl).productId, 656343);
  assert.equal(matchProduct('Lorwyn Eclipsed Commander Decks [Set of Two]', ecl.filter(p => p.productId !== 656343)), null,
    'not the theme decks, and not the display: a display of a two-deck set holds two of each');
  const fin = [...products(24219, 24220), extra(618911, 'FINAL FANTASY Commander Deck Display Case', 1300),
    extra(618912, "FINAL FANTASY Commander Deck Display (Collector's Edition)", 900), extra(618910, 'FINAL FANTASY Commander Deck Display', 330)];
  assert.equal(matchProduct('Final Fantasy Commander Deck - Set of Four', fin).productId, 618910, 'one of each deck: the display, not the case or the collector display');
  assert.equal(matchProduct('Final Fantasy Commander Deck - Set of Four', products(24219, 24220)), null, 'no display listed, no guess');
});

test('matchProduct: a named variant gets its own product, not the shortest name', () => {
  // Real TCGplayer names and store titles from 4 Dec 2026. Each pair was priced against the first listed variant before.
  const c = (...names) => names.map((name, i) => ({ productId: i + 1, name, market: 40 + i }));
  const strix = c('Strixhaven: School of Mages - Prerelease Pack [Lorehold]', 'Strixhaven: School of Mages - Prerelease Pack [Prismari]',
    'Strixhaven: School of Mages - Prerelease Pack [Quandrix]', 'Strixhaven: School of Mages - Prerelease Pack [Silverquill]',
    'Strixhaven: School of Mages - Prerelease Pack [Witherbloom]');
  assert.equal(matchProduct('Strixhaven: School of Mages - Prerelease Pack (Prismari) (New)', strix).name, 'Strixhaven: School of Mages - Prerelease Pack [Prismari]');
  assert.equal(matchProduct('Strixhaven: School of Mages - Prerelease Pack [Quandrix]', strix).name, 'Strixhaven: School of Mages - Prerelease Pack [Quandrix]');
  const bro = c("The Brothers' War - Prerelease Pack (Urza's Iron Alliance)", "The Brothers' War - Prerelease Pack (Mishra's Burnished Banner)");
  assert.equal(matchProduct("The Brothers' War Prerelease Kit (Mishra)", bro).name, "The Brothers' War - Prerelease Pack (Mishra's Burnished Banner)");
  assert.equal(matchProduct("The Brothers' War Prerelease Kit (Urza)", bro).name, "The Brothers' War - Prerelease Pack (Urza's Iron Alliance)");
  const scene = c('Star Trek Scene Box - Enterprise-Q', 'Star Trek Scene Box - Divergent Timelines');
  assert.equal(matchProduct('Magic the Gathering - Star Trek Scene Box - Divergent Timeline', scene).name, 'Star Trek Scene Box - Divergent Timelines');
  const theme = c('Theros Beyond Death - Theme Booster Pack [Red]', 'Theros Beyond Death - Theme Booster Pack [Black]', 'Theros Beyond Death - Theme Booster Pack [White]');
  assert.equal(matchProduct('Theros Beyond Death - Theme Booster (Black) (New)', theme).name, 'Theros Beyond Death - Theme Booster Pack [Black]');
  const js = c('Magic: The Gathering Foundations - Jumpstart 2 Pack', 'Magic: The Gathering Foundations - Jumpstart Booster Pack');
  assert.equal(matchProduct('Magic the Gathering - Foundations Jumpstart Booster Pack', js).name, 'Magic: The Gathering Foundations - Jumpstart Booster Pack');
  // No variant named by the store: the shortest name, as before.
  assert.equal(matchProduct('Strixhaven: School of Mages - Prerelease Pack', strix).name, 'Strixhaven: School of Mages - Prerelease Pack [Lorehold]');
});

test('referenceFor: market price when no MSRP is listed', () => {
  const p = products(24219).find(x => x.productId === 618890);
  assert.deepEqual(referenceFor(p), { usd: 253.39, source: 'market', name: p.name, url: p.url, market: 253.39 });
  assert.equal(referenceFor({ ...p, market: null }), null);
  assert.equal(referenceFor(null), null);
});

test('store readers: in-stock sealed Magic only, prices in baht', () => {
  const p9 = parseShopifyCollection(POWER9_SEALED, 'https://power9cardstore.com');
  assert.deepEqual(p9.map(o => [o.title, o.price]), [['BOOSTER BOX BATTLE FOR ZENDIKAR', 5000], ['Final Fantasy Play Booster Box', 7900]]);
  assert.equal(p9[0].url, 'https://power9cardstore.com/products/booster-box-battle-for-zendikar');
  const bb = parseShopifyCollection(BIGBEAR_SEALED, 'https://bigbearcards.com');
  assert.ok(!bb.some(o => /riftbound/i.test(o.title)), 'other games left out');
  assert.ok(!parseShopifyCollection({ products: [{ title: 'Dragon Shield Matte Sleeves', handle: 'x', product_type: 'Accessories', variants: [{ price: '450.00', available: true }] }] }, '').length, 'accessories left out');
  assert.equal(bb[1].title, 'The Hobbit - Play Booster Display', 'trailing dash trimmed');
  assert.deepEqual(parseNoxProducts(NOX_SEALED).map(o => [o.title, o.price, o.qty, o.url]),
    [["Battle for Baldur's Gate Commander Deck - Party Time", 5500, 1, 'https://noxtcg.com/products/38'], ['Final Fantasy - Bundle', 3500, 2, 'https://noxtcg.com/products/74']]);
  assert.deepEqual(parseLevelmaxSealed(LEVELMAX_SEALED).map(o => [o.title, o.price, o.qty]),
    [['Marvel Super Heroes Play Booster Box', 5690, 1], ['warhammer Pack 4', 39000, 2]]);
  const y = parseYannickTiles(YANNICK_SEALED);
  assert.deepEqual(y.map(o => [o.title, o.price]), [['Commander 2019 - Set of 4', 5950], ['Lorwyn Eclipsed - Bundle', 1600]], 'sold out left out');
  assert.equal(y[0].url, 'https://yannickthegathering.com/products/commander-2019-set-of-4');
  const s = parseSabaiSealed(SABAI_SEALED);
  assert.deepEqual(s.rows.map(o => [o.title, o.price, o.qty]), [['The Hobbit Collector Booster Box', 27000, 6],
    ['Secrets of Strixhaven Commander (Quandrix Unlimited)', 2000, 3], ['Final Fantasy Collector Booster Box (Japanese)', 26000, 1]]);
});

test('GET /api/sealed: every store, baht reference, discount, cached', async () => {
  const { status, headers, body } = await call();
  assert.equal(status, 200);
  assert.match(headers['cache-control'], /s-maxage=10800/);
  assert.equal(body.fx.usdToThb, 32.5);
  assert.equal(body.stores.length, 7);
  assert.ok(body.stores.every(s => s.ok), JSON.stringify(body.stores));
  const o = (title, store) => body.offers.find(x => x.title === title && (!store || x.storeId === store));
  const lc = o('Lorwyn Eclipsed Commander Deck - Blight Curse');
  assert.equal(lc.ref.usd, 52);
  assert.equal(lc.ref.thb, 1690); // 52 * 32.5
  assert.equal(lc.discountPct, -3.6); // 1750 vs 1690: 3.6% over
  const ff = o('Final Fantasy Play Booster Box');
  assert.equal(ff.ref.thb, Math.round(253.39 * 32.5)); // 8235
  assert.equal(ff.discountPct, 4.1); // 7900 vs 8235
  assert.equal(ff.store, 'Power9');
  assert.equal(ff.kindLabel, 'Play booster box');
  assert.equal(o('Final Fantasy - Bundle').ref.thb, Math.round(120.7 * 32.5));
  assert.equal(o('Commander 2019 - Set of 4').ref, null, 'no TCGplayer data for that set here');
  assert.equal(o("Marvel Super Heroes Commander Deck - Doom Prevails (Collector's Edition)").ref.usd, 260);
  assert.equal(body.offers.filter(x => x.title === 'Lorwyn Eclipsed Commander Deck - Blight Curse').length, 1, '1st Pick listed once across collections');
});

test('GET /api/sealed: a store or TCGplayer being down still returns the rest', async () => {
  mockStores.sabaiDown = true; mockStores.tcgDown = true;
  const { status, body } = await call();
  assert.equal(status, 200);
  const sabai = body.stores.find(s => s.id === 'sabai');
  assert.equal(sabai.ok, false);
  assert.ok(body.offers.length > 5);
  assert.ok(body.offers.every(o => o.ref === null && o.discountPct === null));
});

test('Sealed/Deals pages: type groups, search and the deals cut-off', async () => {
  const { pick, kindGroup, bigGap } = await import('../public/js/find-sealed.js');
  // A row half price or more under the US price asks the reader to check the US price (5 Dec: a sold-out kit at 67.7% under led the Deals page).
  assert.equal(bigGap({ discountPct: 67.7 }), true);
  assert.equal(bigGap({ discountPct: 50 }), true);
  assert.equal(bigGap({ discountPct: 49.9 }), false);
  assert.equal(bigGap({ discountPct: null }), false);
  assert.equal(kindGroup('collector-box'), 'box');
  assert.equal(kindGroup('play-pack'), 'pack');
  assert.equal(kindGroup('commander-deck'), 'commander');
  assert.equal(kindGroup('gift-bundle'), 'bundle');
  assert.equal(kindGroup(null), 'other');
  const offers = [
    { title: 'A Bundle', store: 'Power9', kind: 'bundle', kindLabel: 'Bundle', price: 1000, discountPct: 12 },
    { title: 'B Commander Deck - X', store: 'Nox TCG', kind: 'commander-deck', kindLabel: 'Commander deck', price: 1500, discountPct: -4 },
    { title: 'C Play Booster Display', store: '1st Pick', kind: 'play-box', kindLabel: 'Play booster box', price: 5000, discountPct: 0 },
    { title: 'D Mystery', store: 'Power9', kind: null, kindLabel: 'Other sealed', price: 50, discountPct: null },
  ];
  assert.deepEqual(pick(offers, {}).map(o => o.title[0]), ['D', 'A', 'B', 'C'], 'cheapest first');
  assert.deepEqual(pick(offers, { mode: 'deals' }).map(o => o.title[0]), ['A', 'C'], 'at or below only');
  assert.deepEqual(pick(offers, { mode: 'deals', within: 10 }).map(o => o.title[0]), ['A', 'C', 'B']);
  assert.deepEqual(pick(offers, { q: 'power9' }).map(o => o.title[0]), ['D', 'A']);
  assert.deepEqual(pick(offers, { q: 'commander nox' }).map(o => o.title[0]), ['B']);
  assert.deepEqual(pick(offers, { kind: 'box' }).map(o => o.title[0]), ['C']);
});

test('finder pages: one Decks link back to the last commander, plus the shared 2026 header pages', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const f of ['find.html', 'find-sealed.html', 'find-deals.html']) {
    const html = await readFile(new URL(`../public/${f}`, import.meta.url), 'utf8');
    const links = [...html.matchAll(/href="(\/[^"]*)"/g)].map(m => m[1]).filter(h => !/^\/(find[\w-]*\.(html|webmanifest)|style\.css|icons\/)/.test(h));
    assert.deepEqual(links, ['/look2026.css', '/?deck=last', '/wishlist.html', '/guide.html', '/tracker.html'], `${f} links to ${links.join(', ')}`);
    assert.match(html, /<a href="\/\?deck=last" class="ftab-decks">Decks<\/a>/);
    assert.match(html, /href="\/find-deals\.html"/);
  }
});

test('sealedKind: Australian wordings', () => {
  assert.equal(sealedKind('Magic: The Gathering® | Star Trek Play Booster - BOX').kind, 'play-box');
  assert.equal(sealedKind('Teenage Mutant Ninja Turtles Collector Booster | Display').kind, 'collector-box');
});

test('AU collections: generic product types kept, singles and accessories dropped', async () => {
  const { GOODGAMES_SEALED } = await import('./sealed-fixtures.js');
  const gg = parseShopifyCollection(GOODGAMES_SEALED, 'https://www.goodgames.com.au', { anyType: true });
  assert.deepEqual(gg.map(o => [o.title, o.price]), [['Magic: The Gathering - FINAL FANTASY Play Booster Box', 399],
    ['Magic: The Gathering Lorwyn Eclipsed Commander Deck - Blight Curse', 79.95]]);
  assert.equal(parseShopifyCollection(GOODGAMES_SEALED, '').length, 0, 'without anyType the generic type is skipped, as for Thai stores');
});

test('GET /api/sealed?region=au: Brisbane stores in AUD with the US price converted', async () => {
  const { status, body } = await call('/api/sealed?region=au');
  assert.equal(status, 200);
  assert.equal(body.region, 'au');
  assert.equal(body.currency, 'AUD');
  assert.equal(body.fx.usdToLocal, 1.5);
  const ids = body.stores.map(s => s.id);
  assert.ok(ids.includes('goodgames') && ids.includes('mtgmate') && !ids.includes('power9'));
  assert.deepEqual(body.stores.filter(s => s.linkOnly).map(s => s.id), ['mtgmate', 'target', 'morethanmeeples', 'mindgames']);
  // Gameology: Australian dollars (asked with country=AU), in stock only, its singles left out.
  assert.deepEqual(body.offers.filter(x => x.storeId === 'gameology').map(x => [x.title, x.price, x.area]),
    [['Magic Nauctis the Sunken Realm Collector Booster Box', 579.95, 'Melbourne · ships to Brisbane']]);
  assert.equal(body.stores.find(s => s.id === 'target').page, 'https://www.target.com.au/search?text=magic%20the%20gathering');
  const o = (t) => body.offers.find(x => x.title === t);
  const ff = o('Magic: The Gathering - FINAL FANTASY Play Booster Box');
  assert.equal(ff.ref.local, 380.09); // 253.39 * 1.5
  assert.equal(ff.ref.thb, undefined);
  assert.equal(ff.discountPct, -5);
  assert.equal(ff.area, 'Online · stores across Brisbane');
  assert.equal(o('Magic: The Gathering Lorwyn Eclipsed Commander Deck - Blight Curse').ref.local, 78);
  assert.equal(o('Magic: The Gathering® | FINAL FANTASY Play Booster - BOX').kind, 'play-box');
  // A bundle of commander decks is not the set's bundle: no US product at all.
  assert.equal(o('FINAL FANTASY Commmander Deck Bundle').ref, null);
  assert.equal(o('FINAL FANTASY Commmander Deck Bundle').far, undefined);
  // A doubtful match ("Carton" is not in the US name) at over 2.5 times the US price: no comparison and no deal, but the product is named.
  const far = o('FINAL FANTASY Gift Bundle Carton');
  assert.equal(far.ref, null);
  assert.equal(far.discountPct, null);
  assert.deepEqual([far.far.name, far.far.usd, far.far.local], ['FINAL FANTASY - Gift Bundle', 244.58, 366.87]);
  assert.equal(ff.far, undefined);
  // The same name on both sides at 2.6 times the US price is a dear product, not a wrong match: compared as it is.
  const dear = o('FINAL FANTASY Gift Bundle (New)');
  assert.equal(dear.ref.name, 'FINAL FANTASY - Gift Bundle');
  assert.equal(dear.discountPct, -158.9); // 950 vs 366.87
  assert.equal(dear.far, undefined);
});

test('sameWords: a store title and a US product name that say the same thing', () => {
  const same = (a, b) => sameWords(a, b);
  assert.ok(same('Magic: The Gathering - Final Fantasy Commander Deck - Revival Trance', 'FINAL FANTASY Commander Deck - FINAL FANTASY VI Revival Trance'));
  assert.ok(same('Magic x Star Trek Klingon Fury (RWB) Collector Commander Deck', "Star Trek Commander Deck - Klingon Fury (Collector's Edition)"));
  assert.ok(same('Star Trek Collector Commander (Klingon Fury)', "Star Trek Commander Deck - Klingon Fury (Collector's Edition)"));
  assert.ok(same('Eerie (WU) - Secrets of Strixhaven Theme Deck', 'Secrets of Strixhaven 60-Card Theme Deck - Eerie'));
  assert.ok(same('Marvel Super Heroes Scene Box - Heroes United (New)', 'Marvel Super Heroes Scene Box - Heroes United'));
  assert.ok(same("Universes Beyond: Assassin's Creed - Starter Kit (New)", "Universes Beyond: Assassin's Creed - Starter Kit"));
  // Doubtful: a typo, no "Pack" or "Box", a word the product lacks, a scene the title does not name, the plain deck against the Collector's Edition.
  assert.ok(!same('Aetherdrift Collector Booster Bos', 'Aetherdrift - Collector Booster Pack'));
  assert.ok(!same('Commander Legends - Collector Booster', 'Commander Legends - Collector Booster Pack'));
  assert.ok(!same('Nauctis: The Sunken Realm - Collector and Booster Display (New)', 'Nauctis: The Sunken Realm - Booster Display'));
  assert.ok(!same('The Hobbit Scene Box (New)', 'The Hobbit Scene Box - Crack the Plates'));
  assert.ok(!same('Star Trek Commander (Klingon Fury)', "Star Trek Commander Deck - Klingon Fury (Collector's Edition)"));
  assert.ok(!same('', 'Anything'));
});

// ---- Added 4 Dec 2026 (third pass): store titles and TCGplayer names as they stood that day ----
const c = (name, market = 10) => ({ productId: name.length * 7 + market, name, url: 'https://x/' + encodeURIComponent(name), market });
const pickName = (title, names) => matchProduct(title, names.map(n => c(n)))?.name ?? null;

test('sealedKind: decks written without the word "deck", "(New)", and a display of packs', () => {
  const k = sealedKind;
  assert.deepEqual([k('Star Trek Commander (Klingon Fury)').kind, k('Star Trek Commander (Klingon Fury)').deck], ['commander-deck', 'klingon fury']);
  assert.deepEqual([k('Magic: The Gathering - Star Trek Commander - Landing Party').kind, k('Magic: The Gathering - Star Trek Commander - Landing Party').deck], ['commander-deck', 'landing party']);
  assert.equal(k('Magic: The Gathering Final Fantasy - Commander Decks - Counter Blitz').deck, 'counter blitz');
  assert.equal(k('Doctor Who - Commander Deck (Blast from the Past) (New)').deck, 'blast from the past');
  assert.equal(k('Star Trek Collector Commander (Federation Fleet)').collectors, true);
  assert.equal(k('Star Trek | Magic the Gathering Collector Commander Deck -  Klingon Fury').collectors, true);
  assert.equal(k('Star Trek Commander (Federation Fleet)').collectors, false);
  assert.equal(k('Throne of Eldraine - Collector Booster Pack Display [12 Packs]').kind, 'collector-box');
  assert.equal(k('Throne of Eldraine - Collector Booster Pack').kind, 'collector-pack');
  // Still not decks: a collection, an anthology, and boosters or bundles of a Commander set.
  assert.equal(k('Commander Collection - Black').kind, null);
  assert.equal(k('Commander Anthology (New)').kind, null);
  assert.equal(k('Commander Masters - Set Booster Box').kind, 'set-box');
  assert.equal(k('Aetherdrift Commander Deck Bundle').kind, 'bundle');
});

test('matchProduct: the deck is found wherever the store puts its name', () => {
  const MARVEL = ['Marvel Super Heroes Commander Deck - Avengers Assemble (Collector\'s Edition)', 'Marvel Super Heroes Commander Deck - Wakanda Forever (Collector\'s Edition)',
    'Marvel Super Heroes Commander Deck - The Fantastic Four (Collector\'s Edition)', 'Marvel Super Heroes Commander Deck - Doom Prevails', 'Marvel Super Heroes Commander Deck - The Fantastic Four',
    'Marvel Super Heroes Commander Deck - Wakanda Forever', 'Marvel Super Heroes Commander Deck - Avengers Assemble', 'Marvel Super Heroes Commander Deck Case'];
  // The name before "Commander Deck" (Vault Games, Playmantis, 1st Pick).
  assert.equal(pickName('Avengers Assemble (RWU) - Magic x Marvel Super Heroes Commander Deck', MARVEL), 'Marvel Super Heroes Commander Deck - Avengers Assemble');
  assert.equal(pickName('Avengers Assemble (RWU) - Magic x Marvel Super Heroes Collector\'s Edition Commander Deck', MARVEL), 'Marvel Super Heroes Commander Deck - Avengers Assemble (Collector\'s Edition)');
  assert.equal(pickName('The Fantastic Four (RGWU) - Magic x Marvel Super Heroes Commander Deck', MARVEL), 'Marvel Super Heroes Commander Deck - The Fantastic Four');
  // "Collector Commander Deck" is the Collector's Edition, not the plain deck at a third of the price.
  assert.equal(pickName('Magic: The Gathering | Marvel Super Heroes - Collector Commander Deck - Wakanda Forever', MARVEL), 'Marvel Super Heroes Commander Deck - Wakanda Forever (Collector\'s Edition)');
  assert.equal(pickName('Magic: The Gathering | Marvel Super Heroes - Collector Commander Deck - Doom Prevails', MARVEL), null, 'no Collector\'s Edition of that deck on the list: no price, not the plain deck\'s');
  // "(New)" after the name, and "Commander Decks - Name".
  assert.equal(pickName('Marvel Super Heroes Commander Deck - Wakanda Forever (New)', MARVEL), 'Marvel Super Heroes Commander Deck - Wakanda Forever');
  assert.equal(pickName('Marvel Super Heroes - Commander Decks - Doom Prevails', MARVEL), 'Marvel Super Heroes Commander Deck - Doom Prevails');
  // No deck named and several decks in the set: no guess. A whole set of decks is not one deck.
  assert.equal(pickName('Marvel Super Heroes Commander Deck', MARVEL), null);
  assert.equal(pickName('Magic: The Gathering® | Marvel Super Heroes Commander Deck Set', MARVEL), null);

  const FF = ['FINAL FANTASY Commander Deck - FINAL FANTASY VI Revival Trance', 'FINAL FANTASY Commander Deck - FINAL FANTASY VII Limit Break', 'FINAL FANTASY Commander Deck - FINAL FANTASY VII Limit Break (Game Edition)',
    'FINAL FANTASY Commander Deck - FINAL FANTASY VI Revival Trance (Collector\'s Edition)', 'FINAL FANTASY Commander Deck Display'];
  assert.equal(pickName('Revival Trance (RWB) - FINAL FANTASY Commander Deck', FF), 'FINAL FANTASY Commander Deck - FINAL FANTASY VI Revival Trance', 'TCGplayer\'s "FINAL FANTASY VI" is not in the store title');
  assert.equal(pickName('Magic: The Gathering Final Fantasy - Commander Decks - Limit Break', FF), 'FINAL FANTASY Commander Deck - FINAL FANTASY VII Limit Break');

  // A set with one deck: the store need not name it.
  const TMNT = ['Teenage Mutant Ninja Turtles Commander Deck - Turtle Power!', 'Teenage Mutant Ninja Turtles Commander Deck - Turtle Power! Case'];
  assert.equal(pickName('MTG Teenage Mutant Ninja Turtles - Commander Deck', TMNT), 'Teenage Mutant Ninja Turtles Commander Deck - Turtle Power!');
  assert.equal(pickName('Turtle Power (WUBRG) - Magic x Teenage Mutant Ninja Turtles Commander Deck', TMNT), 'Teenage Mutant Ninja Turtles Commander Deck - Turtle Power!');
  // Sabai Cards and Good Games leave "Deck" out.
  const TREK = ['Star Trek Commander Deck - Federation Fleet', 'Star Trek Commander Deck - Klingon Fury', 'Star Trek Commander Deck - Klingon Fury (Collector\'s Edition)', 'Star Trek Commander Deck Case'];
  assert.equal(pickName('Star Trek Commander (Klingon Fury)', TREK), 'Star Trek Commander Deck - Klingon Fury');
  assert.equal(pickName('Star Trek Collector Commander (Klingon Fury)', TREK), 'Star Trek Commander Deck - Klingon Fury (Collector\'s Edition)');
  assert.equal(pickName('Magic: The Gathering - Star Trek Commander - Federation Fleet', TREK), 'Star Trek Commander Deck - Federation Fleet');
  // Theme decks follow the same rule.
  assert.equal(pickName('Magic Lorwyn Eclipsed - Theme Deck (Angels) (New)', ['Lorwyn Eclipsed 60-Card Theme Deck - Angels', 'Lorwyn Eclipsed 60-Card Theme Deck - Pirates']), 'Lorwyn Eclipsed 60-Card Theme Deck - Angels');
});

test('matchProduct: a named bundle is not the plain bundle, and a display of packs is the box', () => {
  const TREK = ['Star Trek - Bundle', 'Star Trek - Bundle Case', 'Star Trek - Beam Me Up Bundle', 'Star Trek - Beam Me Up Bundle Case'];
  assert.equal(pickName('Magic x Star Trek Beam Me Up Bundle', TREK), 'Star Trek - Beam Me Up Bundle');
  assert.equal(pickName('Magic: The Gathering - Star Trek Bundle', TREK), 'Star Trek - Bundle');
  const FF = ['FINAL FANTASY - Bundle', 'FINAL FANTASY - Gift Bundle', 'FINAL FANTASY - Chocobo Bundle', 'FINAL FANTASY - Chocobo Bundle (Japanese)'];
  assert.equal(pickName('Final Fantasy - Chocobo Bundle', FF), 'FINAL FANTASY - Chocobo Bundle');
  assert.equal(pickName('Final Fantasy Bundle', FF), 'FINAL FANTASY - Bundle');
  // A bundle of the set's commander decks is neither of them.
  assert.equal(pickName('Aetherdrift Commander Deck Bundle', ['Aetherdrift - Bundle', 'Aetherdrift - Finish Line Bundle']), null);
  assert.equal(pickName('Marvel Super Heroes Collector Commander Bundle', ['Marvel Super Heroes - Bundle']), null);
  assert.equal(pickName('Nauctis: The Sunken Realm Commmander Deck Bundle', ['Nauctis: The Sunken Realm - Bundle']), null);
  assert.equal(pickName('Secrets of Strixhaven - Codex Bundle', ['Secrets of Strixhaven - Bundle', 'Secrets of Strixhaven - Codex Bundle']), 'Secrets of Strixhaven - Codex Bundle');
  const ELD = ['Throne of Eldraine - Collector Booster Pack', 'Throne of Eldraine - Collector Booster Pack Display [12 Packs]'];
  assert.equal(pickName('Throne of Eldraine - Collector Booster Pack Display [12 Packs]', ELD), 'Throne of Eldraine - Collector Booster Pack Display [12 Packs]');
  assert.equal(pickName('Throne of Eldraine Collector Booster', ELD), 'Throne of Eldraine - Collector Booster Pack');
});

test('findSet: a real set beats "Commander" and "Collector\'s Edition", and stores\' short set names are understood', () => {
  const g = (name, groupId) => ({ name, groupId });
  const idx = setIndex([g('Commander', 25), g("Collector's Edition", 1526), g('Universes Beyond: Fallout', 23337), g('Modern Horizons 3', 3), g('Commander: Modern Horizons 3', 4),
    g('Universes Beyond: Warhammer 40,000', 3079), g("Commander Legends: Battle for Baldur's Gate", 3047), g('Duskmourn: House of Horror', 23550), g('Commander: Duskmourn: House of Horror', 23551),
    g('Archenemy: Duskmourn', 23752), g('Outlaws of Thunder Junction', 23439), g('Outlaws of Thunder Junction: Breaking News', 23442), g("Marvel's Spider-Man", 24245), g("Marvel's Spider-Man: Eternal-Legal", 24246),
    g('Magic 2013 (M13)', 364), g('Strixhaven: School of Mages', 5), g('Secrets of Strixhaven', 6), g('Throne of Eldraine', 7), g('Wilds of Eldraine', 8), g('Innistrad: Midnight Hunt', 9), g('Innistrad: Crimson Vow', 10)]);
  const set = (t) => findSet(t, idx)?.groups[0].name ?? null;
  // Before: these three were filed under the 2011 set "Commander" or the 1993 "Collector's Edition", so no deck was found.
  assert.equal(set('Fallout Commander Deck - Hail, Caesar'), 'Universes Beyond: Fallout');
  assert.equal(set("Modern Horizons 3 - Commander Decks – Collector's Edition - Creative Energy"), 'Modern Horizons 3');
  assert.equal(set("Universes Beyond: Warhammer 40,000 - Tyranid Swarm Commander Deck (Collector's Edition)"), 'Universes Beyond: Warhammer 40,000');
  assert.equal(set('Commander 2011 Deck'), 'Commander', 'still found when no other set is named');
  // Short names, each as a Brisbane or Bangkok store wrote it on 4 Dec.
  assert.equal(set('Duskmourn | Magic the Gathering Play Booster'), 'Duskmourn: House of Horror');
  assert.equal(set('Thunder Junction | Magic the Gathering Play Booster'), 'Outlaws of Thunder Junction');
  assert.equal(set('Magic the Gathering - Spiderman - Play Booster BOX'), "Marvel's Spider-Man");
  assert.equal(set('Magic: The Gathering Spider-Man Play Booster Box'), "Marvel's Spider-Man");
  assert.equal(set("Battle for Baldur's Gate Commander Deck - Party Time"), "Commander Legends: Battle for Baldur's Gate");
  assert.equal(set('Core Set 2013 Booster Box'), 'Magic 2013 (M13)');
  // A short name shared by two sets is no name at all: no guess.
  assert.equal(set('Strixhaven Bundle'), null);
  assert.equal(set('Eldraine Collector Booster'), null);
  assert.equal(set('Innistrad Draft Booster Box'), null);
});

test('store readers: a seat at a draft or league is not a sealed product', () => {
  const shopItem = (title) => ({ title, handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), product_type: 'Trading Card Games', tags: [], variants: [{ available: true, price: '36.00', title: 'Default Title' }] });
  const titles = ['Planeshift New York - Chaos Draft @ Vault Games Brisbane City', 'Reality/Fractured Sealed League Entry - Every Friday @ Vault Games Clayfield (Initial Pool Entry)',
    'Magic Presents: Double Issue - 2HG Reality Fracture Draft @ Vault Games Clayfield', 'Magic the Gathering - Star Trek Draft Night', 'Odyssey - Tournament Pack', 'Theros - Event Deck - Inspiring Heroics'];
  const kept = parseShopifyCollection({ products: titles.map(shopItem) }, 'https://vaultgames.com.au', { anyType: true }).map(o => o.title);
  assert.deepEqual(kept, ['Magic the Gathering - Star Trek Draft Night', 'Odyssey - Tournament Pack', 'Theros - Event Deck - Inspiring Heroics']);
});

test('matchProduct: both names put the deck before "Commander Deck"', () => {
  const FALLOUT = ['Universes Beyond: Fallout - Scrappy Survivors Commander Deck', 'Universes Beyond: Fallout - Mutant Menace Commander Deck',
    'Universes Beyond: Fallout - Hail, Caesar Commander Deck', 'Universes Beyond: Fallout - Science! Commander Deck', 'Universes Beyond: Fallout Commander Deck Case'];
  // Yannick uses TCGplayer's own name.
  assert.equal(pickName('Universes Beyond: Fallout - Mutant Menace Commander Deck', FALLOUT), 'Universes Beyond: Fallout - Mutant Menace Commander Deck');
  assert.equal(pickName('Fallout Hail Caesar Commander Deck', FALLOUT), 'Universes Beyond: Fallout - Hail, Caesar Commander Deck');
  assert.equal(pickName('Fallout Commander Deck', FALLOUT), null);                       // names no deck: no guess
  const WH = ['Universes Beyond: Warhammer 40,000 - Necron Dynasties Commander Deck', 'Universes Beyond: Warhammer 40,000 - Necron Dynasties Commander Deck (Collector\'s Edition)',
    'Universes Beyond: Warhammer 40,000 - Tyranid Swarm Commander Deck (Collector\'s Edition)', 'Universes Beyond: Warhammer 40,000 - Tyranid Swarm Commander Deck'];
  assert.equal(pickName('Universes Beyond: Warhammer 40,000 - Tyranid Swarm Commander Deck (Collector\'s Edition)', WH), 'Universes Beyond: Warhammer 40,000 - Tyranid Swarm Commander Deck (Collector\'s Edition)');
  assert.equal(pickName('Universes Beyond: Warhammer 40,000 - Necron Dynasties Commander Deck', WH), 'Universes Beyond: Warhammer 40,000 - Necron Dynasties Commander Deck');
  const BG = ['Commander Legends: Battle for Baldur\'s Gate - Party Time Commander Deck', 'Commander Legends: Battle for Baldur\'s Gate - Party Time Commander Deck (Minimal Packaging)',
    'Commander Legends: Battle for Baldur\'s Gate - Draconic Dissent Commander Deck', 'Commander Legends: Battle for Baldur\'s Gate - Draconic Dissent Commander Deck (Minimal Packaging)'];
  assert.equal(pickName('Commander Legends: Battle for Baldur\'s Gate - Draconic Dissent Commander Deck', BG), 'Commander Legends: Battle for Baldur\'s Gate - Draconic Dissent Commander Deck');
});

test('matchProduct: a "Draft Booster Box" of a set with one kind of booster is its "Booster Box"', () => {
  const DM = ['Double Masters - Booster Box', 'Double Masters - Booster Pack', 'Double Masters - VIP Edition Box', 'Double Masters - Booster Box Case'];
  assert.equal(pickName('Double Masters - Draft Booster Box', DM), 'Double Masters - Booster Box');
  assert.equal(pickName('Double Masters - Draft Booster Pack', DM), 'Double Masters - Booster Pack');
  // A set that has both keeps them apart.
  const KHM = ['Kaldheim - Draft Booster Box', 'Kaldheim - Set Booster Display', 'Kaldheim - Collector Booster Display'];
  assert.equal(pickName('Kaldheim Draft Booster Box', KHM), 'Kaldheim - Draft Booster Box');
  assert.equal(pickName('Kaldheim Set Booster Box', KHM), 'Kaldheim - Set Booster Display');
});

test('"Jump Start" in two words is Jumpstart; a "Scene Box Set" is no single scene box', () => {
  assert.equal(sealedKind('Magic the Gathering - Foundations - Jump Start Booster BOX').kind, 'jumpstart-box');
  const idx = setIndex([{ groupId: 1, name: 'Foundations' }, { groupId: 2, name: 'Foundations Jumpstart' }, { groupId: 3, name: 'Jumpstart' }]);
  assert.equal(findSet('Magic the Gathering - Foundations - Jump Start Booster BOX', idx).key, 'foundations jumpstart');
  assert.equal(findSet('Magic the Gathering - Foundations Play Booster Box', idx).key, 'foundations');
  const FJ = ['Magic: The Gathering Foundations - Jumpstart Booster Pack', 'Magic: The Gathering Foundations - Jumpstart Booster Display', 'Magic: The Gathering Foundations - Jumpstart Booster Display Case'];
  assert.equal(pickName('Magic the Gathering - Foundations - Jump Start Booster BOX', FJ), 'Magic: The Gathering Foundations - Jumpstart Booster Display');
  // Before, the title fell back to the main set and was priced as its play booster display.
  assert.equal(pickName('Magic the Gathering - Foundations - Jump Start Booster BOX', ['Magic: The Gathering Foundations - Play Booster Display']), null);
  const ATLA = ['Avatar: The Last Airbender - Scene Box (The Black Sun Invasion)', 'Avatar: The Last Airbender - Scene Box (Tea Time at the Jasmine Dragon)'];
  assert.equal(pickName('Avatar: The Last Airbender Scene Box Set', ATLA), null);
  assert.equal(pickName('Avatar: The Last Airbender - Tea Time Jasmine Dragon Scene Box', ATLA), 'Avatar: The Last Airbender - Scene Box (Tea Time at the Jasmine Dragon)');
});
