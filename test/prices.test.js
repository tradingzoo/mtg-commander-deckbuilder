import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch, calls, mockPrices } from './mock-fetch.js';
import { priceKey, CURRENCIES, nameTerm, priceQueries, isPlayable, rowPrice, cheapestByKey, deckPrice, rateFor, money } from '../public/js/prices.js';
import prices, { tuning, resetPriceMemory } from '../api/prices.js';
import { REAL_CHEAPEST_ASKED, REAL_CHEAPEST_QUERY, REAL_CHEAPEST_ROWS, REAL_AKROMA_PRINTS, REAL_PIRU_ROW, REAL_WYLETH_ROW, REAL_NOTHING,
  REAL_EVERY_COPY, REAL_CHEAPEST_COPY, MOCK_PRICES } from './price-fixtures.js';

before(installMockFetch);

// The route is called the way api.test.js calls the other routes.
function call(handler, { url = '/api/prices', method = 'POST', body, vercelBody } = {}) {
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  Object.assign(req, { url, method, headers: {} });
  if (vercelBody !== undefined) req.body = vercelBody;
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; }, headersSent: false,
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }) };
    handler(req, res);
  });
}
const ask = (names) => call(prices, { body: { names } });
const scryfall = () => calls.filter(c => c.url.startsWith('https://api.scryfall.com/'));
const rateCalls = () => calls.filter(c => c.url.startsWith('https://open.er-api.com/'));
const FAILED = 'Scryfall did not answer with prices. Try again in a minute.';

// Every route test starts clean: no remembered prices, no waiting, the mock flags back to normal.
beforeEach(() => {
  tuning.gap = 0;
  tuning.retryWait = 5;
  resetPriceMemory();
  Object.assign(mockPrices, { down: false, busy: 0, pageSize: 0, fxDown: false, unplayable: [] });
  calls.length = 0;
});

// ---------- keys and search terms ----------

test('prices: a card is known by its front face, without accents, in lower case', () => {
  assert.equal(priceKey('Dáin of the Ancient Halls'), 'dain of the ancient halls');
  assert.equal(priceKey('Valakut Awakening // Valakut Stoneforge'), priceKey('Valakut Awakening'));
  assert.equal(priceKey('Fire // Ice'), 'fire');
  assert.equal(priceKey("Lim-Dûl's Vault"), "lim-dul's vault");
  assert.deepEqual(CURRENCIES.map(c => c.id), ['usd', 'thb', 'aud']);
});

test('prices: the search term for one card', () => {
  assert.equal(nameTerm('Sol Ring'), '!"Sol Ring"');
  assert.equal(nameTerm("Jeska's Will"), '!"Jeska\'s Will"');
  assert.equal(nameTerm('Kongming, "Sleeping Dragon"'), '!\'Kongming, "Sleeping Dragon"\'');
  assert.equal(nameTerm('Fire // Ice'), '!"Fire"', 'a split card is asked by its front face');
  assert.equal(nameTerm('A "quoted" name\'s card'), null, 'both kinds of quote cannot be written');
  assert.equal(nameTerm(''), null);
  assert.equal(nameTerm('   '), null);
  assert.equal(nameTerm(null), null);
});

test('prices: the 24 real names make the same search text that was really sent on 4 Dec 2026', () => {
  const { queries, skipped } = priceQueries(REAL_CHEAPEST_ASKED);
  assert.equal(queries.length, 1);
  assert.equal(queries[0].q, REAL_CHEAPEST_QUERY);
  assert.deepEqual(queries[0].names, REAL_CHEAPEST_ASKED);
  assert.deepEqual(skipped, []);
});

test('prices: searches drop the same card asked twice and skip names that cannot be asked', () => {
  const { queries, skipped } = priceQueries(['Sol Ring', 'sol ring', 'Sól Ring', 'A "b" c\'s', '', 'x'.repeat(1000), 'Mountain']);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].names, ['Sol Ring', 'Mountain']);
  assert.equal(queries[0].q, '(!"Sol Ring" or !"Mountain") cheapest:usd');
  assert.deepEqual(skipped, ['A "b" c\'s', '', 'x'.repeat(1000)]);
  assert.deepEqual(priceQueries([]), { queries: [], skipped: [] });
  assert.deepEqual(priceQueries(null), { queries: [], skipped: [] });
});

test('prices: 150 long names are split into searches of 950 characters or less, every name once, in order', () => {
  const names = Array.from({ length: 150 }, (_, i) => `Grand Archivist of the Long Forgotten Halls ${i + 1}`);
  const { queries, skipped } = priceQueries(names);
  assert.ok(queries.length > 1);
  for (const q of queries) {
    assert.ok(q.q.length <= 950, `${q.q.length} characters`);
    assert.match(q.q, /^\(.*\) cheapest:usd$/);
    assert.equal(q.q.split(' or ').length, q.names.length);
  }
  assert.deepEqual(queries.flatMap(q => q.names), names);
  assert.deepEqual(skipped, []);
  // A smaller limit makes more searches and still keeps every name.
  const small = priceQueries(names, 300);
  assert.ok(small.queries.length > queries.length);
  assert.ok(small.queries.every(q => q.q.length <= 300));
  assert.deepEqual(small.queries.flatMap(q => q.names), names);
});

// ---------- the price of a row, on real rows ----------

test('prices: the lowest of the three prices on a row, and the finish it buys', () => {
  assert.deepEqual(rowPrice(REAL_PIRU_ROW), { usd: 0.27, finish: 'nonfoil' });
  assert.deepEqual(rowPrice(REAL_WYLETH_ROW), { usd: 1.98, finish: 'foil' });
  assert.deepEqual(rowPrice(REAL_AKROMA_PRINTS[3]), { usd: 13.84, finish: 'etched' });
  assert.equal(rowPrice(REAL_AKROMA_PRINTS[2]), null, 'a row with no price');
  assert.deepEqual(rowPrice({ prices: { usd: '1.00', usd_foil: '1.00' } }), { usd: 1, finish: 'nonfoil' }, 'a tie goes to nonfoil');
  assert.deepEqual(rowPrice({ prices: { usd: null, usd_foil: '2.00', usd_etched: '2.00' } }), { usd: 2, finish: 'foil' }, 'then foil');
  assert.equal(rowPrice({ prices: { usd: '0.00', usd_foil: 'abc', usd_etched: '' } }), null);
  assert.equal(rowPrice(null), null);
});

test('prices: the real 24-name answer gives each asked card its own row, matched by name', () => {
  const wanted = new Set(REAL_CHEAPEST_ASKED.map(priceKey));
  const best = cheapestByKey(REAL_CHEAPEST_ROWS, wanted);
  assert.equal(best.size, 21);
  const get = (name) => best.get(priceKey(name));
  // Arcane Signet: nonfoil drc 51 and foil-only fdc 1 are both 0.40; the nonfoil copy is taken, in either order.
  assert.deepEqual(get('Arcane Signet'), { name: 'Arcane Signet', usd: 0.4, finish: 'nonfoil', set: 'drc', set_name: 'Aetherdrift Commander',
    number: '51', uri: 'https://scryfall.com/card/drc/51/arcane-signet?utm_source=api' });
  assert.equal(cheapestByKey(REAL_CHEAPEST_ROWS.slice().reverse(), wanted).get(priceKey('Arcane Signet')).set, 'drc');
  // Mountain: two nonfoil rows at 0.09; the first one stays.
  assert.equal(get('Mountain').number, '243');
  assert.equal(get('Mountain').usd, 0.09);
  // "Emeritus of Truce // Swords to Plowshares" is another card.
  assert.equal(get('Swords to Plowshares').set, 'frc');
  assert.equal(get('Swords to Plowshares').usd, 1.21);
  assert.equal(best.has(priceKey('Emeritus of Truce')), false);
  // Two-faced and split cards, asked by their front face.
  assert.equal(get('Fire // Ice').usd, 0.25);
  assert.equal(get('Valakut Awakening').usd, 13.32);
  assert.equal(get('Kellan, Daring Traveler').name, 'Kellan, Daring Traveler // Journey On');
  // Accents and quotes.
  assert.equal(get('Dáin of the Ancient Halls').usd, 34.95);
  assert.equal(get("Lim-Dûl's Vault").usd, 2.94);
  assert.equal(get('Kongming, "Sleeping Dragon"').usd, 0.18);
  assert.equal(get('Mox Diamond').usd, 1135.68);
  // No row came for these.
  for (const name of ['Black Lotus', 'Not A Real Card Name', 'Treasure']) assert.equal(best.has(priceKey(name)), false, name);
  // Without a wanted list every card in the rows is kept, the other card too.
  const all = cheapestByKey(REAL_CHEAPEST_ROWS);
  assert.equal(all.get(priceKey('Emeritus of Truce')).usd, 2.11);
  assert.equal(all.get(priceKey('Swords to Plowshares')).usd, 1.21);
  // A wanted list given as an array works the same.
  assert.equal(cheapestByKey(REAL_CHEAPEST_ROWS, [priceKey('Sol Ring')]).size, 1);
});

test('prices: from every printing of Akroma the cheapest priced copy wins', () => {
  const best = cheapestByKey(REAL_AKROMA_PRINTS);
  assert.deepEqual(best.get(priceKey('Akroma, Vision of Ixidor')), { name: 'Akroma, Vision of Ixidor', usd: 4.92, finish: 'nonfoil', set: 'plst',
    set_name: 'The List', number: 'CMR-2', uri: REAL_AKROMA_PRINTS[1].scryfall_uri });
  assert.equal(cheapestByKey([REAL_AKROMA_PRINTS[3]]).get(priceKey('Akroma, Vision of Ixidor')).finish, 'etched');
  assert.equal(cheapestByKey([REAL_AKROMA_PRINTS[2]]).size, 0, 'the digital promo has no price');
  assert.equal(cheapestByKey([]).size, 0);
  assert.equal(cheapestByKey(null).size, 0);
});

test('prices: a copy nobody can play is never the price (real rows of every copy, 4 Dec 2026)', () => {
  const pick = (name) => cheapestByKey(REAL_EVERY_COPY[name], new Set([priceKey(name)])).get(priceKey(name));
  // Grim Monolith: Urza's Legacy at 488.97, not a gold-bordered World Championship copy at 43.36 or 44.81.
  assert.deepEqual([pick('Grim Monolith').set, pick('Grim Monolith').number, pick('Grim Monolith').usd], ['ulg', '126', 488.97]);
  // Wasteland: Secret Lair Countdown 23 at 15.17, not a gold copy from 8.82, nor the playtest card "Waste Land", nor the art card.
  assert.deepEqual([pick('Wasteland').set, pick('Wasteland').number, pick('Wasteland').usd], ['slc', '23', 15.17]);
  assert.equal(pick('Wasteland').name, 'Wasteland');
  // Underground Sea: Revised at 1126.04, not 30th Anniversary (462.50), International (475.00) or Collectors' Edition (496.62).
  assert.deepEqual([pick('Underground Sea').set, pick('Underground Sea').number, pick('Underground Sea').usd], ['3ed', '290', 1126.04]);
  // Scryfall's own cheapest copy agreed with the rule on the same day.
  for (const [name, row] of Object.entries(REAL_CHEAPEST_COPY)) {
    assert.deepEqual([pick(name).set, pick(name).number], [row.set, row.collector_number], name);
  }
});

test('prices: which copies can be played, row by row', () => {
  const grim = REAL_EVERY_COPY['Grim Monolith'];
  const sea = REAL_EVERY_COPY['Underground Sea'];
  const waste = REAL_EVERY_COPY['Wasteland'];
  assert.equal(isPlayable(grim.find(r => r.set === 'ulg')), true);
  assert.equal(isPlayable(grim.find(r => r.set === 'prm')), false, 'digital');
  assert.equal(isPlayable(grim.find(r => r.set === 'wc99')), false, 'gold border');
  assert.equal(isPlayable(sea.find(r => r.set === '30a' && r.collector_number === '281')), false, 'memorabilia, black border');
  assert.equal(isPlayable(sea.find(r => r.set === 'olgc')), false, 'oversized');
  assert.equal(isPlayable(waste.find(r => r.layout === 'art_series')), false, 'art card');
  assert.equal(isPlayable({ name: 'Arena only', games: ['arena'] }), false, 'not printed for paper');
  assert.equal(isPlayable({ name: 'Goblin', layout: 'token' }), false, 'token');
  assert.equal(isPlayable({ name: 'Emblem', layout: 'emblem' }), false);
  assert.equal(isPlayable({ name: 'Plain row' }), true, 'missing fields do not count against a row');
  assert.equal(isPlayable(null), false);
});

test('prices: Scryfall answers 404 when a search finds nothing (real answer)', () => {
  assert.equal(REAL_NOTHING.status, 404);
  assert.equal(REAL_NOTHING.body.code, 'not_found');
});

// ---------- adding a deck up ----------

const MOCK = Object.fromEntries(Object.entries(MOCK_PRICES).map(([name, p]) => [priceKey(name), cheapestByKey([{
  name, set: p.set, set_name: p.set_name, collector_number: p.collector_number, prices: { usd: p.usd, usd_foil: p.usd_foil, usd_etched: p.usd_etched },
}]).get(priceKey(name))]));
const TYPES = { 'Krenko, Mob Boss': 'Creature', Mountain: 'Land', 'Sol Ring': 'Artifact', 'Toxic Deluge': 'Sorcery' };

test('prices: a deck added up, with quantities, a card with no price and the split by type', () => {
  const deck = [{ qty: 1, name: 'Krenko, Mob Boss' }, { qty: 35, name: 'Mountain' }, { qty: 1, name: 'Sol Ring' }, { qty: 1, name: 'Toxic Deluge' }];
  const r = deckPrice(deck, MOCK, (n) => TYPES[n]);
  assert.equal(r.total, 9.04);
  assert.equal(r.cards, 38);
  assert.equal(r.priced, 37);
  assert.deepEqual(r.missing, [{ name: 'Toxic Deluge', qty: 1 }]);
  assert.deepEqual(r.lines.map(l => [l.name, l.qty, l.usd, l.total, l.type]),
    [['Krenko, Mob Boss', 1, 4.88, 4.88, 'Creature'], ['Mountain', 35, 0.08, 2.8, 'Land'], ['Sol Ring', 1, 1.36, 1.36, 'Artifact']]);
  assert.deepEqual(r.lines[0].set, 'm13');
  assert.deepEqual(r.byType, { Creature: { usd: 4.88, cards: 1 }, Land: { usd: 2.8, cards: 35 }, Artifact: { usd: 1.36, cards: 1 }, Sorcery: { usd: 0, cards: 1 } });
  // The same with the prices in a Map, and with no type answer.
  const asMap = deckPrice(deck, new Map(Object.entries(MOCK)));
  assert.equal(asMap.total, 9.04);
  assert.deepEqual(Object.keys(asMap.byType), ['Other']);
});

test('prices: sums run in whole cents, so 0.10 + 0.20 + 0.30 is exactly 0.6', () => {
  const p = { a: { usd: 0.1 }, b: { usd: 0.2 }, c: { usd: 0.3 } };
  const r = deckPrice([{ qty: 1, name: 'A' }, { qty: 1, name: 'B' }, { qty: 1, name: 'C' }], p);
  assert.equal(0.1 + 0.2 + 0.3 === 0.6, false, 'plain floating point gets this wrong');
  assert.equal(r.total, 0.6);
  // Lines of the same amount go by name.
  const tie = deckPrice([{ qty: 1, name: 'B' }, { qty: 2, name: 'A' }], { a: { usd: 0.1 }, b: { usd: 0.2 } });
  assert.deepEqual(tie.lines.map(l => l.name), ['A', 'B']);
});

test('prices: odd entries in a deck', () => {
  const r = deckPrice([{ name: 'Sol Ring' }, { qty: 0, name: 'Mountain' }, { qty: 2, name: '  ' }, null, { qty: 1, name: 'Toxic Deluge' }], { ...MOCK, 'toxic deluge': { usd: 0 } });
  assert.equal(r.cards, 2, 'no quantity is one copy; 0 copies and blank names are left out');
  assert.equal(r.total, 1.36);
  assert.deepEqual(r.missing, [{ name: 'Toxic Deluge', qty: 1 }], 'a price of 0 is no price');
  assert.deepEqual(deckPrice(null, null), { total: 0, cards: 0, priced: 0, missing: [], lines: [], byType: {} });
});

// ---------- money ----------

const FX = { usdToThb: 32.5, usdToAud: 1.5 };

test('prices: rates for the three currencies', () => {
  assert.equal(rateFor('usd', null), 1);
  assert.equal(rateFor('thb', FX), 32.5);
  assert.equal(rateFor('aud', FX), 1.5);
  assert.equal(rateFor('thb', {}), null);
  assert.equal(rateFor('aud', { usdToAud: NaN }), null);
  assert.equal(rateFor('thb', { usdToThb: -3 }), null);
  assert.equal(rateFor('eur', FX), null);
});

test('prices: money as text in the three currencies', () => {
  assert.equal(money(1391.12, 'usd', FX), 'US$1,391');
  assert.equal(money(1391.12, 'thb', FX), '฿45,211');
  assert.equal(money(1391.12, 'aud', FX), 'A$2,087');
  assert.equal(money(1391.12, 'aud', FX, { cents: true }), 'A$2,086.68');
  assert.equal(money(1391.09, 'aud', FX, { cents: true }), 'A$2,086.64', 'a half cent rounds up, as on paper');
  assert.equal(money(0.09, 'usd', FX, { cents: true }), 'US$0.09');
  assert.equal(money(0.09, 'thb', FX, { cents: true }), '฿3', 'baht stays whole');
  assert.equal(money(0.01, 'thb', FX, { cents: true }), 'under ฿1');
  assert.equal(money(0, 'thb', FX, { cents: true }), '฿0');
  assert.equal(money(1391.12, 'usd', FX, { bare: true }), '1,391');
  assert.equal(money(1391.12, 'thb', FX, { bare: true }), '45,211');
  assert.equal(money(1234567.5, 'usd', FX, { cents: true }), 'US$1,234,567.50');
  assert.equal(money(-12.4, 'usd', FX), '-US$12');
  assert.equal(money(10, 'thb', {}), '', 'no rate');
  assert.equal(money(10, 'aud', null), '');
  assert.equal(money(NaN, 'usd', FX), '');
  assert.equal(money('10', 'usd', FX), '');
  assert.equal(money(null, 'usd', FX), '');
});

// ---------- the route, on the canned answers of mock-fetch.js ----------

test('prices route: a good answer, with the names that have no price as they were asked', async () => {
  const names = ['Krenko, Mob Boss', 'Sol Ring', 'Toxic Deluge', 'Black Lotus', 'Mountain', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 'Dockside Extortionist'];
  const r = await ask(names);
  assert.equal(r.status, 200);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.deepEqual(Object.keys(r.body.prices).sort(), ['dockside extortionist', 'fable of the mirror-breaker', 'krenko, mob boss', 'mountain', 'sol ring']);
  assert.deepEqual(r.body.prices['krenko, mob boss'], { name: 'Krenko, Mob Boss', usd: 4.88, finish: 'nonfoil', set: 'm13', set_name: 'Magic 2013',
    number: '139', uri: 'https://scryfall.com/card/m13/139' });
  assert.equal(r.body.prices['fable of the mirror-breaker'].usd, 15.76);
  assert.deepEqual([r.body.prices['dockside extortionist'].usd, r.body.prices['dockside extortionist'].finish], [44.56, 'foil']);
  assert.deepEqual(r.body.missing, ['Toxic Deluge', 'Black Lotus']);
  assert.deepEqual(r.body.fx, { usdToThb: 32.5, usdToAud: 1.5 });
  assert.ok(!Number.isNaN(Date.parse(r.body.fetched_at)));
  // One search for all seven, then one second look for each card with no price.
  const sent = scryfall().map(c => new URL(c.url).searchParams);
  assert.equal(sent.length, 3);
  assert.equal(sent[0].get('unique'), 'cards');
  assert.equal(sent[0].get('order'), 'name');
  assert.match(sent[0].get('q'), /^\(!"Krenko, Mob Boss" or .*\) cheapest:usd$/);
  assert.equal(sent[1].get('q'), '!"Toxic Deluge" game:paper');
  assert.deepEqual([sent[1].get('unique'), sent[1].get('order'), sent[1].get('dir')], ['prints', 'usd', 'asc']);
  assert.equal(sent[2].get('q'), '!"Black Lotus" game:paper');
  for (const c of scryfall()) {
    assert.match(c.headers['User-Agent'], /MTGCommanderDeckbuilder/);
    assert.equal(c.headers.Accept, 'application/json');
  }
});

test('prices route: wrong method, bad JSON, no names, too many cards', async () => {
  const get = await call(prices, { method: 'GET' });
  assert.equal(get.status, 405);
  assert.equal(get.body.error, 'Use POST.');
  const bad = await call(prices, { vercelBody: '{"names": [' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'Bad JSON.');
  for (const body of [{}, { names: [] }, { names: ['', '   ', 5, null] }, { names: 'Sol Ring' }]) {
    const r = await call(prices, { body });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'No card names given.');
  }
  const many = await ask(Array.from({ length: 151 }, (_, i) => `Card ${i}`));
  assert.equal(many.status, 400);
  assert.match(many.body.error, /151 different cards\. Ask for 150 or fewer/);
  // The same card under several spellings is one card.
  const same = await ask([...Array.from({ length: 150 }, () => 'Sol Ring'), 'SOL RING', 'Sól Ring']);
  assert.equal(same.status, 200);
  assert.equal(scryfall().length, 1);
});

test('prices route: names are trimmed, and a name that cannot be searched costs no request', async () => {
  const r = await ask(['  Sol Ring  ', 'A "b" c\'s']);
  assert.equal(r.status, 200);
  assert.equal(r.body.prices['sol ring'].usd, 1.36);
  assert.deepEqual(r.body.missing, ['A "b" c\'s']);
  assert.equal(scryfall().length, 1);
  const long = await ask(['x'.repeat(300)]);
  assert.deepEqual(long.body.missing, ['x'.repeat(200)], 'a name is cut at 200 characters');
});

test('prices route: a search with no result at all is a normal answer with every card missing', async () => {
  const r = await ask(['Black Lotus', 'Toxic Deluge']);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.prices, {});
  assert.deepEqual(r.body.missing, ['Black Lotus', 'Toxic Deluge']);
});

test('prices route: Scryfall down is a 502 with plain words, never a short answer', async () => {
  mockPrices.down = true;
  const r = await ask(['Sol Ring', 'Mountain']);
  assert.equal(r.status, 502);
  assert.deepEqual(r.body, { error: FAILED });
});

test('prices route: Scryfall busy once is waited out; busy three times in a row is a 502', async () => {
  mockPrices.busy = 1;
  const once = await ask(['Sol Ring']);
  assert.equal(once.status, 200);
  assert.equal(once.body.prices['sol ring'].usd, 1.36);
  assert.equal(scryfall().length, 2);
  resetPriceMemory();
  mockPrices.busy = 2;
  assert.equal((await ask(['Sol Ring'])).status, 200, 'two in a row are still waited out');
  resetPriceMemory();
  mockPrices.busy = 3;
  const thrice = await ask(['Sol Ring']);
  assert.equal(thrice.status, 502);
  assert.equal(thrice.body.error, FAILED);
});

test('prices route: with the rates down the prices still come, and both rates are null', async () => {
  mockPrices.fxDown = true;
  const r = await ask(['Sol Ring']);
  assert.equal(r.status, 200);
  assert.equal(r.body.prices['sol ring'].usd, 1.36);
  assert.deepEqual(r.body.fx, { usdToThb: null, usdToAud: null });
  // A failed rate is not remembered: the next request asks again and gets them.
  mockPrices.fxDown = false;
  const next = await ask(['Sol Ring']);
  assert.deepEqual(next.body.fx, { usdToThb: 32.5, usdToAud: 1.5 });
  assert.equal(rateCalls().length, 2);
});

test('prices route: a second ask for the same cards makes no new request, and the oldest look-up is the time given', async () => {
  const first = await ask(['Sol Ring', 'Toxic Deluge']);
  const made = scryfall().length;
  assert.equal(made, 2, 'one search and one second look for Toxic Deluge');
  await new Promise(r => setTimeout(r, 15));
  const again = await ask(['Sol Ring', 'Toxic Deluge']);
  assert.equal(scryfall().length, made, 'the price and the "no price" are both remembered');
  assert.deepEqual(again.body.prices, first.body.prices);
  assert.deepEqual(again.body.missing, ['Toxic Deluge']);
  assert.equal(rateCalls().length, 1, 'the rates are remembered too');
  await new Promise(r => setTimeout(r, 15));
  const more = await ask(['Mountain', 'Sol Ring']);
  assert.equal(more.body.fetched_at, first.body.fetched_at, 'Sol Ring was looked up first, so its time is the one given');
  assert.ok(more.body.prices.mountain);
});

test('prices route: pages are followed until every card is priced', async () => {
  mockPrices.pageSize = 2;
  const names = ['Krenko, Mob Boss', 'Sol Ring', 'Arcane Signet', 'Lightning Bolt', 'Chaos Warp'];
  const r = await ask(names);
  assert.equal(r.status, 200);
  assert.equal(Object.keys(r.body.prices).length, 5);
  assert.deepEqual(r.body.missing, []);
  const pages = scryfall().map(c => new URL(c.url).searchParams.get('page'));
  assert.deepEqual(pages, [null, '2', '3']);
});

test('prices route: when the cheapest copy named is one nobody can play, the second look finds a playable one', async () => {
  mockPrices.unplayable = ['Grim Monolith', 'Sol Ring'];
  const r = await ask(['Grim Monolith', 'Sol Ring', 'Mountain']);
  assert.equal(r.status, 200);
  const grim = r.body.prices['grim monolith'];
  assert.deepEqual([grim.set, grim.number, grim.usd], ['ulg', '126', 488.97], 'not the gold-bordered copy at 43.36');
  assert.equal(r.body.prices['sol ring'], undefined, 'the gold Sol Ring is dropped, and no other copy is known here');
  assert.deepEqual(r.body.missing, ['Sol Ring']);
  assert.equal(r.body.prices.mountain.usd, 0.08);
});

test('prices route: at most 15 second looks per request; the rest are missing and asked again next time', async () => {
  const names = Array.from({ length: 17 }, (_, i) => `Unpriced Card ${i + 1}`);
  const r = await ask(names);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.missing, names);
  assert.equal(scryfall().length, 1 + 15);
  calls.length = 0;
  const again = await ask(names);
  assert.deepEqual(again.body.missing, names);
  const qs = scryfall().map(c => new URL(c.url).searchParams.get('q'));
  assert.deepEqual(qs, ['(!"Unpriced Card 16" or !"Unpriced Card 17") cheapest:usd', '!"Unpriced Card 16" game:paper', '!"Unpriced Card 17" game:paper']);
});

test('prices route: a failed second look is a 502 too', async () => {
  mockPrices.busy = 0;
  // The first search answers; then Scryfall goes down before the second look.
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('game%3Apaper')) mockPrices.down = true;
    return original(url, init);
  };
  try {
    const r = await ask(['Sol Ring', 'Toxic Deluge']);
    assert.equal(r.status, 502);
    assert.equal(r.body.error, FAILED);
  } finally {
    globalThis.fetch = original;
  }
});
