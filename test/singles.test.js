// Singles deals (card finder Deals page, Singles view): which printing a store copy is, and the /api/singles batches.
// Store wordings below are copied from the stores' own pages (2026-12-08); printings are Scryfall's (test/singles-fixtures.js).
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch, mockStores, mockSingles, mockPrices } from './mock-fetch.js';
import singles from '../api/singles.js';
import find from '../api/find.js';
import { copyInfo, printsForSet, matchPrint, clearSinglesMemo, BATCH, TOP_N, namesFromPages, topCards, tidySet } from '../api/_singles.js';
import { parseSabai } from '../api/_stores.js';
import { pick, matches, addBatch, singlesStatus, singlesStoreText } from '../public/js/find-sealed.js';
import { SOLRING_PRINTS, AU_PRINTS, SABAI_SOLRING_HTML, GIMLI_SINGLES_PRINTS, TOP_NAMES } from './singles-fixtures.js';

before(installMockFetch);
beforeEach(() => {
  Object.assign(mockStores, { sabaiDown: false, yannickSoldOut: false, raptorDown: false });
  Object.assign(mockSingles, { topDown: false, printsDown: false });
  mockPrices.fxDown = false;
  clearSinglesMemo();
});

function call(handler, url) {
  const req = Readable.from([]);
  Object.assign(req, { url, method: 'GET', headers: {} });
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }) };
    handler(req, res);
  });
}

const L = (o) => ({ name: 'Swords to Plowshares', set: '', finish: '', price: 10, qty: null, inStock: true, url: '', ...o });
const SW = AU_PRINTS['Swords to Plowshares'], CT = AU_PRINTS['Command Tower'], PE = AU_PRINTS['Path to Exile'];
const DAY = '2026-12-08';
const m = (o, prints = SW) => matchPrint(L(o), prints, DAY);
const where = (r) => r && `${r.print.set} ${r.print.collector_number} ${r.foil} ${r.usd}`;

test('settled on the top 100 cards, five per batch', () => {
  assert.equal(TOP_N, 100);
  assert.equal(BATCH, 5);
});

test('copyInfo: finish, condition, language, special foils and collector numbers in each store\'s wording', () => {
  assert.equal(copyInfo(L({ finish: 'Near Mint Foil' })).foil, 'foil');           // 1st Pick / Power9
  assert.equal(copyInfo(L({ finish: 'Non-Foil - NM' })).foil, 'nonfoil');         // Yannick
  assert.equal(copyInfo(L({ finish: 'NM · Foil' })).foil, 'foil');               // LeveLmax
  assert.equal(copyInfo(L({ finish: 'Nonfoil' })).foil, 'nonfoil');               // Playmantis
  assert.equal(copyInfo(L({ set: '10 (Strixhaven: Mystical Archive) - Etched Foil', finish: 'NM' })).foil, 'etched'); // Good Games
  assert.equal(copyInfo(L({ set: '7 Rare Foil Commander Collection: Black' })).foil, 'foil');                          // Raptor
  assert.equal(copyInfo(L({ set: '7 Rare Foil Commander Collection: Black' })).special, null, '"Rare Foil" is a plain foil');
  assert.equal(copyInfo(L({ set: '888/326 (Universes Beyond: Fallout) - Borderless Surge Foil' })).special, 'surgefoil');
  assert.equal(copyInfo(L({ name: 'Sol Ring (288) (Pool Party Foil)' })).special, 'unknown');
  assert.equal(copyInfo(L({ name: 'Cultivate (0230 - Traditional Foil)' })).special, null, 'Sabai "Traditional Foil" = a plain foil');
  assert.deepEqual(copyInfo(L({ name: 'Cultivate (0230 - Traditional Foil)' })).numbers, ['230']);
  assert.equal(copyInfo(L({ finish: 'EX' })).played, true, 'Nox EX');
  assert.equal(copyInfo(L({ finish: 'LP' })).played, true, 'Good Games LP');
  assert.equal(copyInfo(L({ finish: '', cond: 'LP' })).played, true, 'Raptor condition from the title');
  assert.equal(copyInfo(L({ finish: '', cond: 'NM/M' })).played, false);
  assert.equal(copyInfo(L({ finish: 'Near Mint' })).played, false);
  assert.equal(copyInfo(L({ name: 'Sol Ring (Japanese)' })).otherLang, true);
  assert.deepEqual(copyInfo(L({ url: 'https://yannickthegathering.com/products/sol-ring-0358-358-fic' })).fromUrl, ['358', 'fic']);
  assert.deepEqual(copyInfo(L({ name: 'Sol Ring (0358)' })).numbers, ['358']);
  assert.deepEqual(copyInfo(L({ set: '41/306 (Revised Edition)' })).numbers, ['41']);
  assert.deepEqual(copyInfo(L({ set: '(Retro Frame) 275 Uncommon Foil Dominaria Remastered' })).numbers, ['275']);
  assert.deepEqual(copyInfo(L({ set: 'PLG22' })).numbers, [], 'a set code is not a number');
  assert.deepEqual(copyInfo(L({ set: 'Commander 2019' })).numbers, [], 'a year in a set name is not a number');
});

test('printsForSet: set code, full name, or the set whose words are all in the store\'s text', () => {
  const sets = (t, ps = SW) => [...new Set(printsForSet(t, ps).map(p => p.set))].join(',');
  assert.equal(sets('3ED'), '3ed');
  assert.equal(sets('Revised Edition'), '3ed');
  assert.equal(sets('Strixhaven: Mystical Archives'), 'sta', 'plural folded');
  assert.equal(sets('Commander: The Lord of the Rings: Tales of Middle-earth'), 'ltc', 'Nox puts "Commander:" first');
  assert.equal(sets('Modern Horizons 3 Commander Decks'), 'm3c', 'Sabai adds "Decks"');
  assert.equal(sets('Commander Collection: Black', CT), 'cc2', 'not Commander Collection: Green');
  assert.equal(sets('Marvel Super Heroes Eternal-Legal'), '', 'no such set for this card');
  assert.equal(sets(''), '');
});

test('matchPrint, Australian titles: the exact printing and finish from the number and set', () => {
  assert.equal(where(m({ set: '10 (Strixhaven: Mystical Archive) - Etched Foil', finish: 'NM' })), 'sta 10 etched 13.78');
  assert.equal(where(m({ set: '10/63 (Strixhaven: Mystical Archives) - Foil', finish: 'NM' })), 'sta 10 foil 16.35');
  assert.equal(where(m({ set: '41/306 (Revised Edition)', finish: 'NM' })), '3ed 41 nonfoil 7.78');
  assert.equal(m({ set: '41/306 (Revised Edition)', finish: 'HP' }), null, 'played');
  assert.equal(where(m({ set: '54 (Special Guests) - Borderless', finish: 'NM' })), 'spg 54 nonfoil 19');
  assert.equal(where(m({ set: '(Retro Frame) 275 Uncommon Foil Dominaria Remastered', cond: 'NM/M' })), 'dmr 275 foil 11.19', 'Raptor');
  assert.equal(m({ set: '(Retro Frame) 275 Uncommon Foil Dominaria Remastered', cond: 'LP' }), null, 'Raptor, played');
  assert.equal(where(m({ name: 'Command Tower', set: '8 Rare Foil Commander Collection: Black' }, CT)), 'cc2 8 foil 7.65');
  assert.equal(where(m({ name: 'Command Tower', set: '888/326 (Universes Beyond: Fallout) - Borderless Surge Foil', finish: 'NM' }, CT)), 'pip 888 foil 171.82');
  assert.equal(m({ set: '999 (Revised Edition)', finish: 'NM' }), null, 'a number that is not in the set: unclear');
  // Playmantis: no set in the title, the Scryfall id is a product tag.
  const otp = PE.find(p => p.set === 'otp');
  assert.equal(where(m({ name: 'Path to Exile', set: '(Showcase)', finish: 'Nonfoil', scryfallId: otp.id }, PE)), 'otp 6 nonfoil 2.11');
  assert.equal(where(m({ name: 'Path to Exile', set: '', finish: 'Foil', scryfallId: otp.id }, PE)), 'otp 6 foil 4.36');
  assert.equal(m({ name: 'Path to Exile', set: '', finish: 'Nonfoil', scryfallId: '00000000-0000-4000-8000-000000000000' }, PE), null, 'an id we don\'t have (another language)');
});

test('matchPrint, Thai stores: set names, set codes, treatments, and what is left out', () => {
  assert.equal(where(m({ set: 'Commander: The Lord of the Rings: Tales of Middle-earth', finish: 'NM' })), 'ltc 178 nonfoil 1.96', 'Nox');
  assert.equal(m({ set: 'Commander: The Lord of the Rings: Tales of Middle-earth', finish: 'EX' }), null, 'Nox EX');
  assert.equal(where(m({ set: 'DMR', finish: 'Non-Foil - NM' })), 'dmr 31 nonfoil 1.87', 'Yannick code: the plain printing, not the retro one');
  assert.equal(where(m({ name: 'Swords to Plowshares (Retro Frame)', set: 'DMR', finish: 'Foil - NM' })), 'dmr 275 foil 11.19');
  assert.equal(m({ set: 'Modern Horizons 3 Commander', finish: 'Near Mint Foil' }), null, 'ripple foil printing has no US foil price: not a deal');
  assert.equal(where(m({ set: 'Strixhaven Mystical Archive', finish: 'Non-foil' })), 'sta 10 nonfoil 6.05', 'the Japanese #73 in the same set is never used');
  assert.equal(m({ set: '73 (Strixhaven: Mystical Archive)', finish: 'NM' }), null, 'Good Games #73 is the Japanese card');
  assert.equal(where(m({ name: 'Command Tower', set: 'Fallout', finish: 'Near Mint' }, CT)), 'pip 259 nonfoil 0.4', 'no treatment named: the plain printing');
  const twins = [CT.find(p => p.set === 'c13'), { ...CT.find(p => p.set === 'c13'), id: 'x', collector_number: '999', prices: { usd: '9.00' } }];
  assert.equal(m({ name: 'Command Tower', set: 'Commander 2013', finish: 'NM' }, twins), null, 'two plain printings, $0.34 and $9.00: unclear');
  assert.equal(where(m({ name: 'Command Tower', set: 'Commander 2013', finish: 'NM' }, [twins[0], { ...twins[1], prices: { usd: '0.36' } }])), 'c13 281 nonfoil 0.34', 'about the same price: the cheaper one');
  assert.equal(where(m({ name: 'Swords to Plowshares (Japanese)', set: 'STA' }) || null), null, 'Japanese');
  assert.equal(m({ name: 'Sol Ring (288) (Pool Party Foil)', set: 'Secret Lair Drop', finish: 'Foil - NM' }, SOLRING_PRINTS), null, 'unknown special foil');
  // Not out yet (a pre-order): never compared.
  assert.equal(matchPrint({ name: 'Gimli of the Glittering Caves', set: 'Future Commander', finish: 'Near Mint', price: 10, inStock: true }, GIMLI_SINGLES_PRINTS, DAY), null);
});

test('matchPrint, Sabai (real "Sol Ring" page): Scryfall id or number, foils filed as "regular", The List reprints', () => {
  const rows = parseSabai(SABAI_SOLRING_HTML, 'Sol Ring');
  const r = (name, set, price) => rows.find(x => x.name === name && x.set === set && x.price === price);
  const mm = (row) => where(matchPrint(row, SOLRING_PRINTS, DAY));
  assert.equal(mm(r('Sol Ring (1604 - Non-Foil)', 'Secret Lair', 1800)), 'sld 1604 nonfoil 70.03');
  const foil1604 = r('Sol Ring (1604 - Foil)', 'Secret Lair', 2550);
  assert.equal(foil1604.foil, true, 'a "regular" row named Foil is a foil');
  assert.equal(foil1604.finish, 'Non-foil', 'the Cards page wording is unchanged');
  assert.equal(mm(foil1604), null, 'same id as the non-foil row, but no US foil price: never compared with the $70 non-foil');
  assert.equal(mm(r('Sol Ring', 'Mystery Booster 2', 2700)), 'mb2 233 foil 55.97');
  assert.equal(mm(r('Sol Ring', 'Commander 2014', 90)), 'c14 270 nonfoil 1.95');
  // No Scryfall id on these rows: set + card number.
  assert.equal(mm(r('Sol Ring', 'Foundations Commander', 90)), 'fdc 286 nonfoil 1.21');
  assert.equal(mm(r('Sol Ring', 'Star Trek Commander', 90)), 'trc 499 nonfoil 1.37');
  assert.equal(mm(r('Sol Ring (Surge Foil)', 'Star Trek Commander', 90)), null, 'surge foil has no US price');
  assert.equal(mm(r('Sol Ring (Bloomburrow Commander)', 'Mystery Booster/The List', 90)), 'plst BLC-129 nonfoil 2.64', 'The List numbers "BLC-129"');
  assert.equal(mm(r('Sol Ring (Commander 2018)', 'Mystery Booster/The List', 90)), 'plst C18-222 nonfoil 4.54');
  assert.equal(mm(r('Sol Ring (MagicFest Foil)', 'Promotional', 270)), null, 'id says #7, the store says 001: trust neither');
  assert.equal(r('Sol Ring', 'Mystery Booster 2', 120).inStock, false);
});

test('GET /api/singles (Thailand): baht, near-mint English in-stock copies matched to their printing', async () => {
  const r = await call(singles, '/api/singles?batch=0');
  assert.equal(r.status, 200);
  assert.match(r.headers['cache-control'], /s-maxage=21600/);
  assert.deepEqual([r.body.total, r.body.batches, r.body.region, r.body.currency], [100, 20, 'th', 'THB']);
  assert.deepEqual(r.body.cards, TOP_NAMES.slice(0, 5));
  assert.match(r.body.day, /^\d{4}-\d\d-\d\d$/);
  const g = r.body.offers.filter(o => o.title === 'Gimli of the Glittering Caves');
  const at = (store, price) => g.find(o => o.storeId === store && o.price === price);
  assert.deepEqual([at('firstpick', 45).ref.usd, at('firstpick', 45).ref.local, at('firstpick', 45).discountPct], [2, 65, 30.8], 'US$2.00 x 32.5 = ฿65');
  assert.equal(at('firstpick', 40), undefined, 'Lightly Played left out');
  assert.equal(at('sabai', 720).ref.name, 'Tales of Middle-earth Commander #400', 'extended art');
  assert.equal(at('sabai', 720).discountPct, 7.7);
  assert.equal(at('levelmax', 1180).ref.name, 'Tales of Middle-earth Commander #115 (foil)');
  assert.equal(at('levelmax', 390), undefined, 'LP');
  assert.equal(at('yannick', 1250).ref.usd, 2);
  assert.equal(at('yannick', 30), undefined, 'Japanese');
  assert.equal(at('nox', 380), undefined, 'EX');
  assert.equal(at('nox', 420).ref.usd, 2);
  assert.ok(g.every(o => o.ref && o.discountPct != null), 'only copies matched to a US printing are sent');
  // Sabai's real Sol Ring rows ride along in the same batch.
  const sol = r.body.offers.filter(o => o.title === 'Sol Ring');
  assert.ok(sol.some(o => o.ref.name === 'Secret Lair Drop #1604' && o.price === 1800 && o.discountPct > 0));
  assert.ok(!sol.some(o => o.ref.name === 'Secret Lair Drop #1604 (foil)'));
  assert.equal(sol.find(o => o.price === 2550), undefined, 'the 1604 foil is not compared');
  // Every store is listed with what it gave.
  const sab = r.body.stores.find(s => s.id === 'sabai');
  assert.equal(r.body.stores.length, 7);
  assert.ok(sab.copies >= 10 && sab.matched >= 8 && sab.failed === 0);
});

test('GET /api/singles (Brisbane): Australian dollars, Good Games / Raptor / Playmantis copies matched, MTG Mate link only', async () => {
  const r = await call(singles, '/api/singles?batch=0&region=au');
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.region, r.body.currency], ['au', 'AUD']);
  const at = (store, price) => r.body.offers.find(o => o.storeId === store && o.price === price);
  assert.deepEqual([at('goodgames', 2.5).ref.local, at('goodgames', 2.5).discountPct], [3, 16.7], 'US$2.00 x 1.5 = A$3.00');
  assert.equal(at('goodgames', 2), undefined, 'LP');
  assert.equal(at('raptor', 3).discountPct, 0, 'at the US price is a deal too');
  assert.equal(at('playmantis', 2.8).ref.name, 'Tales of Middle-earth Commander #115', 'matched by its Scryfall id tag');
  const mate = r.body.stores.find(s => s.id === 'mtgmate');
  assert.deepEqual([mate.linkOnly, mate.searched], [true, 0], 'never fetched');
  assert.ok(!r.body.stores.some(s => s.id === 'target'), 'Target sells no single cards: not on the singles list');
  // Gameology's in-stock foil Gimli (A$6.95 vs US$5.00 x 1.5 = A$7.50) is matched to its printing and finish.
  assert.equal(at('gameology', 6.95).ref.name, 'Tales of Middle-earth Commander #115 (foil)');
});

test('GET /api/singles: past the last batch is a 404; Scryfall down is said, not cached', async () => {
  assert.equal((await call(singles, '/api/singles?batch=20')).status, 404);
  mockSingles.printsDown = true;
  const r = await call(singles, '/api/singles?batch=0');
  assert.equal(r.status, 200);
  assert.equal(r.body.printsOk, false);
  assert.deepEqual(r.body.offers, []);
  assert.equal(r.headers['cache-control'], 'no-store');
});

test('top cards: Scryfall\'s EDHREC order, EDHREC\'s own list if Scryfall is down, one list per day', async () => {
  const a = await topCards();
  assert.equal(a.names.length, 100);
  assert.equal(a.names[1], 'Sol Ring');
  clearSinglesMemo();
  mockSingles.topBusyOnce = 1;
  const busy = await topCards();
  assert.deepEqual([busy.names[1], mockSingles.topBusyOnce], ['Sol Ring', 0], 'Scryfall said "slow down" once: asked again, its list used');
  clearSinglesMemo();
  mockSingles.topDown = true;
  const b = await topCards();
  assert.deepEqual(b.names, a.names, 'EDHREC fallback');
  // A day the server no longer has: today's list, and the page drops any repeats.
  const c = await topCards('2000-01-01');
  assert.equal(c.day, b.day);
  assert.deepEqual(namesFromPages([{ data: [{ name: 'Sol Ring' }, { name: 'Command Tower' }] }, { data: [{ name: 'Sol Ring' }] }]), ['Sol Ring', 'Command Tower']);
});

test('/api/find: the Cards page gets the same fields as before (no singles-only fields)', async () => {
  const body = (await call(find, '/api/find?name=gimli glittering')).body;
  const keys = new Set(body.stores.flatMap(s => s.listings.flatMap(l => Object.keys(l))));
  for (const k of ['scryfallId', 'cond', 'number', 'foil', 'preorder']) assert.ok(!keys.has(k), k);
  const au = (await call(find, '/api/find?name=gimli glittering&region=au')).body;
  assert.equal(au.stores.find(s => s.id === 'playmantis').listings[0].set, 'Tales of Middle-earth Commander #115', 'Playmantis set still filled for the Cards page');
});

test('page: batches add up, repeats dropped, deals cut-off and status wording', () => {
  const st = { region: 'th', offers: new Map(), stores: new Map(), batches: 0, total: 0, cardsChecked: 0, finished: false, fx: null };
  const o = (title, price, pct, url = `https://x/${title}`) => ({ title, store: 'Sabai Cards', storeId: 'sabai', price, url, detail: 'Set · Non-foil',
    ref: { usd: 1, local: 32.5, name: `Set #1`, source: 'market', url: 'https://t' }, discountPct: pct });
  const store = (copies, matched, failed = 0) => [{ id: 'sabai', name: 'Sabai Cards', searched: 5, failed, copies, matched }, { id: 'x', name: 'X', linkOnly: true, searched: 0, failed: 0, copies: 0, matched: 0 }];
  addBatch(st, { batches: 20, total: 100, day: DAY, cards: ['A', 'B', 'C', 'D', 'E'], fx: { usdToLocal: 32.5 }, offers: [o('A', 30, 7.7), o('B', 40, -23.1)], stores: store(4, 2) });
  addBatch(st, { batches: 20, total: 100, day: DAY, cards: ['F', 'G', 'H', 'I', 'J'], offers: [o('A', 30, 7.7)], stores: store(3, 1, 1) });
  assert.equal(st.offers.size, 2, 'the same copy from a repeated batch counts once');
  assert.deepEqual([st.stores.get('sabai').copies, st.stores.get('sabai').failed, st.cardsChecked], [7, 1, 10]);
  const list = pick([...st.offers.values()], { mode: 'deals' });
  assert.deepEqual(list.map(x => x.title), ['A'], 'at or below only');
  assert.deepEqual(pick([...st.offers.values()], { mode: 'deals', within: 25 }).map(x => x.title), ['A', 'B']);
  assert.ok(matches(o('A', 30, 7.7), 'set #1'), 'search finds the printing');
  assert.equal(singlesStatus(st, list, 'th'), 'Checking the top 100 Commander cards at 1 store… 10 of 100 cards done, 1 deal so far. A fresh check takes about 8 minutes in Thailand and 13 in Brisbane; deals show as they are found.');
  st.finished = true;
  assert.equal(singlesStatus(st, list, 'th'), "1 deal among 2 near-mint English copies matched to their US printing (top 10 of 100 Commander cards, 1 store). 90 cards couldn't be checked: try again in a minute. Not every card could be checked at Sabai Cards: see Stores checked below.");
  assert.deepEqual(singlesStoreText(st.stores.get('sabai')), { right: '7 in stock', note: "3 matched to a US printing · couldn't check 1 of 10 cards" });
  assert.equal(singlesStoreText({ linkOnly: true }).right, 'Blocks checks · tap to browse');
  assert.equal(singlesStoreText({ searched: 5, failed: 5 }).right, "Couldn't check");
});

test('stores: a 429 "slow down" is waited out once; a store failing 3 cards in a row is left alone', async () => {
  const { BUSY_WAIT_MS, checkStore, STORES } = await import('../api/_stores.js');
  const keep = { ...BUSY_WAIT_MS };
  BUSY_WAIT_MS.default = 5;
  mockStores.busyOnce = 1;
  const r = await checkStore(STORES.find(s => s.id === 'firstpick'), 'Gimli of the Glittering Caves');
  assert.equal(r.ok, true, 'one 429, then the answer');
  mockStores.busyOnce = 2;
  mockStores.busyAlways = true;
  const r2 = await checkStore(STORES.find(s => s.id === 'firstpick'), 'Gimli of the Glittering Caves');
  assert.equal(r2.ok, false, 'still busy after the wait: the store is "couldn\'t check"');
  mockStores.busyAlways = false;
  Object.assign(BUSY_WAIT_MS, keep);
  // Sabai down: three cards fail, then the rest of the batch doesn't ask it again.
  mockStores.sabaiDown = true;
  const { singlesBatch } = await import('../api/_singles.js');
  const before = (await import('./mock-fetch.js')).calls.length;
  const out = await singlesBatch(['Gimli of the Glittering Caves', 'Sol Ring', 'Command Tower', 'Arcane Signet', 'Exotic Orchard'], { region: 'th', fx: { usdToThb: 32.5 }, day: DAY });
  const { calls } = await import('./mock-fetch.js');
  const sabaiAsks = calls.slice(before).filter(c => c.url.includes('sabaicards.com/products/singles')).length;
  const sab = out.stores.find(s => s.id === 'sabai');
  assert.deepEqual([sab.searched, sab.failed], [5, 5]);
  assert.ok(sabaiAsks <= 4, `asked ${sabaiAsks} times`);
});

test('paced: one request at a time per store site, spaced; a lost product page makes the card "couldn\'t check" there', async () => {
  const { PACE } = await import('../api/_stores.js');
  const { singlesBatch } = await import('../api/_singles.js');
  const keep = PACE.gapMs;
  PACE.gapMs = 15;
  const inner = globalThis.fetch;
  const busy = new Map(); let overlap = 0; const starts = new Map();
  globalThis.fetch = async (url, init) => {
    const host = new URL(url).hostname;
    if (busy.get(host)) overlap++;
    busy.set(host, true);
    const last = starts.get(host); starts.set(host, Date.now());
    if (host.endsWith('onlineshop.com') && last && Date.now() - last < 12) overlap++;
    await new Promise(r => setTimeout(r, 5));
    try { return await inner(url, init); } finally { busy.set(host, false); }
  };
  try {
    mockStores.firstpickProductDown = true;
    const out = await singlesBatch(['Gimli of the Glittering Caves', 'Sol Ring', 'Command Tower'], { region: 'th', fx: { usdToThb: 32.5 }, day: DAY });
    assert.equal(overlap, 0, 'no two requests to one store at once, none closer than the gap');
    const fp = out.stores.find(s => s.id === 'firstpick');
    assert.equal(fp.failed, 1, 'only Gimli has a 1st Pick product page, and it did not answer');
    const gimli = out.perCard.find(c => c.name === 'Gimli of the Glittering Caves');
    assert.ok(gimli.failed.includes('firstpick'), 'Gimli counts as not checked at 1st Pick');
    assert.ok(out.perCard.filter(c => c !== gimli).every(c => !c.failed.includes('firstpick')), 'cards with no 1st Pick listing were checked fine');
    assert.ok(!out.perCard.flatMap(c => c.offers).some(o => o.storeId === 'firstpick'), 'nothing priced from a page that did not answer');
  } finally {
    globalThis.fetch = inner;
    mockStores.firstpickProductDown = false;
    PACE.gapMs = keep;
  }
});

test('paced: a shop\'s first 429 sets a per-minute budget under the rate it took, kept for the rest of the run', async () => {
  const { PACE, BUSY_WAIT_MS, paceOf } = await import('../api/_stores.js');
  const { singlesBatch, clearSinglesMemo } = await import('../api/_singles.js');
  const keep = { ...PACE }, keepBusy = { ...BUSY_WAIT_MS };
  Object.assign(PACE, { gapMs: 0, windowMs: 300, share: 0.8, minBudget: 2 });
  BUSY_WAIT_MS.default = 5;
  clearSinglesMemo();
  const inner = globalThis.fetch;
  const starts = [];
  globalThis.fetch = async (url, init) => {
    if (new URL(url).hostname === '1stpickhs-onlineshop.com') starts.push(Date.now());
    return inner(url, init);
  };
  try {
    mockStores.busyOnce = 1;
    await singlesBatch(['Gimli of the Glittering Caves', 'Sol Ring', 'Command Tower'], { region: 'th', fx: { usdToThb: 32.5 }, day: DAY });
    const fp = paceOf('1stpickhs-onlineshop.com');
    assert.equal(fp.budget, 2, '1 request in the window when it said "slow down": budget = the minimum, 2');
    assert.ok(fp.until > Date.now() + 60000, 'kept long after this batch');
    assert.ok(starts.length >= 5, `${starts.length} requests to 1st Pick`);
    for (let i = 0; i + 2 < starts.length; i++) {
      assert.ok(starts[i + 2] - starts[i] >= 290, `3 requests within ${starts[i + 2] - starts[i]} ms: over the budget of 2 per 300 ms`);
    }
    // A shop that is already on a budget and says "slow down" again gets a smaller one.
    Object.assign(PACE, { minBudget: 1 });
    mockStores.busyOnce = 1;
    await singlesBatch(['Sol Ring'], { region: 'th', fx: { usdToThb: 32.5 }, day: DAY });
    assert.equal(paceOf('1stpickhs-onlineshop.com').budget, 1, '2 x 0.8, rounded down');
  } finally {
    globalThis.fetch = inner;
    mockStores.busyOnce = 0;
    Object.assign(PACE, keep); Object.assign(BUSY_WAIT_MS, keepBusy);
    clearSinglesMemo();
  }
});

test('singles skip opening Shopify products the search says are sold out; the Cards page still opens them', async () => {
  const { singlesBatch, clearSinglesMemo } = await import('../api/_singles.js');
  const { checkStore, STORES } = await import('../api/_stores.js');
  const { calls } = await import('./mock-fetch.js');
  clearSinglesMemo();
  mockStores.firstpickSoldOut = true;
  try {
    let before = calls.length;
    const out = await singlesBatch(['Gimli of the Glittering Caves'], { region: 'th', fx: { usdToThb: 32.5 }, day: DAY });
    const fpPages = calls.slice(before).filter(c => c.url.includes('1stpickhs-onlineshop.com/products/')).length;
    assert.equal(fpPages, 0, 'no product pages opened for sold-out products');
    assert.equal(out.stores.find(s => s.id === 'firstpick').failed, 0, 'sold out is checked, not "couldn\'t check"');
    before = calls.length;
    await checkStore(STORES.find(s => s.id === 'firstpick'), 'Gimli of the Glittering Caves');
    assert.ok(calls.slice(before).some(c => c.url.includes('1stpickhs-onlineshop.com/products/')), 'Cards page unchanged');
  } finally {
    mockStores.firstpickSoldOut = false;
    clearSinglesMemo();
  }
});

test('paced: a shop that says "slow down" twice gets one more, longer wait before the card counts as not checked', async () => {
  const { PACE, BUSY_WAIT_MS } = await import('../api/_stores.js');
  const { singlesBatch, clearSinglesMemo } = await import('../api/_singles.js');
  const keep = { ...PACE }, keepBusy = { ...BUSY_WAIT_MS };
  Object.assign(PACE, { gapMs: 5 });
  Object.assign(BUSY_WAIT_MS, { default: 5, again: 40 });
  clearSinglesMemo();
  try {
    mockStores.busyOnce = 2;
    const t = Date.now();
    const out = await singlesBatch(['Gimli of the Glittering Caves'], { region: 'th', fx: { usdToThb: 32.5 }, day: DAY });
    assert.ok(Date.now() - t >= 40, 'waited the longer second time');
    assert.equal(out.stores.find(s => s.id === 'firstpick').failed, 0, 'third try answered: checked');
    mockStores.busyOnce = 3;
    clearSinglesMemo();
    const out2 = await singlesBatch(['Gimli of the Glittering Caves'], { region: 'th', fx: { usdToThb: 32.5 }, day: DAY });
    assert.equal(out2.stores.find(s => s.id === 'firstpick').failed, 1, 'three 429s: not checked there');
  } finally {
    mockStores.busyOnce = 0;
    Object.assign(PACE, keep); Object.assign(BUSY_WAIT_MS, keepBusy);
    clearSinglesMemo();
  }
});

test('GET /api/singles: a batch with a store that couldn\'t check a card is cached 30 minutes, not 6 hours', async () => {
  const { clearSinglesMemo } = await import('../api/_singles.js');
  clearSinglesMemo();
  mockStores.firstpickProductDown = true;
  try {
    const r = await call(singles, '/api/singles?batch=0');
    assert.ok(r.body.failed.length, 'some card not checked at 1st Pick');
    assert.match(r.headers['cache-control'], /s-maxage=1800\b/);
  } finally {
    mockStores.firstpickProductDown = false;
    clearSinglesMemo();
  }
});

test('store text that repeats the card number shows it once (display only)', () => {
  assert.equal(tidySet('(1757) 1757 Rare Secret Lair Drop Series'), '1757 Rare Secret Lair Drop Series');
  assert.equal(tidySet('(Borderless) (0052) 52 Foil Marvel Universe Eternal-Legal'), '(Borderless) 52 Foil Marvel Universe Eternal-Legal');
  assert.equal(tidySet('(249) 249 Rare Foil Secret Lair Drop Series'), '249 Rare Foil Secret Lair Drop Series');
  assert.equal(tidySet('(Retro Frame) 275 Uncommon Foil Dominaria Remastered'), '(Retro Frame) 275 Uncommon Foil Dominaria Remastered', 'nothing repeated: unchanged');
  assert.equal(tidySet('(0230 - Traditional Foil)'), '(0230 - Traditional Foil)');
  assert.equal(tidySet('(12) 125 Rare'), '(12) 125 Rare', 'a different number is not a repeat');
  assert.equal(tidySet(undefined), '');
});

test('/api/find: each matched in-stock copy carries the US price of its own printing and how far under or over it is', async () => {
  mockSingles.findRealPrints = true;
  try {
    const body = (await call(find, '/api/find?name=gimli glittering')).body;
    const all = body.stores.flatMap(s => s.listings.map(l => ({ ...l, store: s.id })));
    const fp = all.find(l => l.store === 'firstpick' && l.price === 45);
    assert.deepEqual([fp.us.usd, fp.us.local, fp.vsUsPct, fp.us.name], [2, 65, 30.8, 'Tales of Middle-earth Commander #115'], 'US$2.00 x 32.5 = 65 baht; 45 is 30.8% under');
    assert.equal(all.find(l => l.store === 'firstpick' && l.price === 40).us, undefined, 'Lightly Played: no comparison');
    const sab = all.find(l => l.store === 'sabai' && l.price === 720);
    assert.equal(sab.us.name, 'Tales of Middle-earth Commander #400', 'extended art matched to its own printing');
    assert.deepEqual([sab.us.local, sab.vsUsPct], [780, 7.7], 'US$24 x 32.5 = 780 baht; 720 is 7.7% under');
    const far = all.find(l => l.store === 'yannick' && l.price === 1250);
    assert.deepEqual([far.us.far, far.us.local, far.vsUsPct], [true, 65, null], '1,250 baht vs 65: over 3x, so named but not compared');
    assert.ok(all.every(l => !l.us || l.us.far || (l.price <= l.us.local * 3 && l.price >= l.us.local / 3)), 'every compared copy is within 3x of its US price');
    for (const l of all.filter(l => !l.inStock)) assert.equal(l.us, undefined, 'sold-out copies get no comparison');
    const keys = new Set(all.flatMap(l => Object.keys(l)));
    for (const k of ['scryfallId', 'cond', 'number', 'foil', 'preorder']) assert.ok(!keys.has(k), k);
  } finally { mockSingles.findRealPrints = false; }
});

test('Yannick sealed: a shop that claims more products than its pages hold is read up to its last page, then left alone', async () => {
  const { calls } = await import('./mock-fetch.js');
  const mod = await import('../api/_sealed.js');
  const store = mod.SEALED_STORES.find(s => s.id === 'yannick');
  assert.ok(store, 'Yannick in the sealed store list');
  mockStores.yannickTotal = 600; mockStores.yannickPages = 3;
  try {
    const before = calls.length;
    const items = await store.run();
    const asked = calls.slice(before).filter(c => c.url.includes('yannickthegathering.com/collections/s/mtg-sealed')).map(c => Number(new URL(c.url).searchParams.get('page') || 1));
    assert.ok(items.length > 0, 'pages 1-3 read');
    assert.ok(asked.includes(2) && asked.includes(3), `asked ${asked}`);
    assert.ok(asked.length <= 3 + 4, `asked ${asked.length} pages for a 3-page list (was 25)`);
    assert.ok(Math.max(...asked) <= 3 + 4, 'stopped near the last page');
  } finally { mockStores.yannickTotal = 0; mockStores.yannickPages = 0; }
});
