// Deck link import: reading links, turning Archidekt and Spellbook answers into a deck, and the /api/deck route.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch, calls } from './mock-fetch.js';
import { ARCHIDEKT_JESKA, ARCHIDEKT_TNT, SPELLBOOK_MOXFIELD } from './deck-fixtures.js';
import { parseDeckLink, findDeckLink, looksLikeDeckLink, normalizeArchidekt, normalizeSpellbook, deckToText, deckTitle, countCards, cleanName, MAX_ENTRIES } from '../public/js/deck-import.js';
import { parseDeckSections } from '../public/js/classify.js';
import deck from '../api/deck.js';

before(installMockFetch);

function call(handler, url, method = 'GET') {
  const req = Readable.from([]);
  Object.assign(req, { url, method, headers: {} });
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }) };
    handler(req, res);
  });
}

// ---------- links ----------

test('links: Moxfield and Archidekt deck links in the forms people paste', () => {
  assert.deepEqual(parseDeckLink('https://moxfield.com/decks/4R7clNZ-8USfjQauqOpjEQ'), { site: 'moxfield', id: '4R7clNZ-8USfjQauqOpjEQ' });
  assert.deepEqual(parseDeckLink('  www.moxfield.com/decks/_aj38OafMUmMnPb5XRELSw/primer  '), { site: 'moxfield', id: '_aj38OafMUmMnPb5XRELSw' });
  assert.deepEqual(parseDeckLink('https://moxfield.com/decks/abcdefgh?tab=stats#x'), { site: 'moxfield', id: 'abcdefgh' });
  assert.deepEqual(parseDeckLink('moxfield.com/embed/abcdefgh'), { site: 'moxfield', id: 'abcdefgh' });
  assert.deepEqual(parseDeckLink('https://archidekt.com/decks/10424133/travis_jeska'), { site: 'archidekt', id: '10424133' });
  assert.deepEqual(parseDeckLink('https://www.archidekt.com/decks/1727139'), { site: 'archidekt', id: '1727139' });
  assert.deepEqual(parseDeckLink('http://archidekt.com/api/decks/42/'), { site: 'archidekt', id: '42' });
  assert.deepEqual(parseDeckLink('HTTPS://ARCHIDEKT.COM/decks/42'), { site: 'archidekt', id: '42' });
});

test('links: lookalike hosts, other pages and junk are not deck links', () => {
  for (const s of [
    'https://moxfield.com.evil.io/decks/abcdefgh', 'https://evilmoxfield.com/decks/abcdefgh', 'https://moxfield.co/decks/abcdefgh',
    'https://archidekt.com.example/decks/42', 'https://user:pw@archidekt.com/decks/42', 'https://archidekt.com:8443/decks/42',
    'ftp://archidekt.com/decks/42', 'javascript:alert(1)//archidekt.com/decks/42',
    'https://moxfield.com/users/someone', 'https://moxfield.com/decks/', 'https://moxfield.com/decks/abc', // id too short
    'https://archidekt.com/decks/notanumber', 'https://archidekt.com/search/decks', 'https://edhrec.com/commanders/krenko-mob-boss',
    'Krenko, Mob Boss', '1 Sol Ring', '', null, 'https://moxfield.com/decks/abcdefgh extra',
  ]) assert.equal(parseDeckLink(s), null, String(s));
});

test('links: a deck link inside short share text is found; a pasted list is never searched', () => {
  assert.deepEqual(findDeckLink('Check out my deck on Moxfield https://moxfield.com/decks/4R7clNZ-8USfjQauqOpjEQ'), { site: 'moxfield', id: '4R7clNZ-8USfjQauqOpjEQ' });
  assert.deepEqual(findDeckLink('(https://archidekt.com/decks/10424133/jeska).'), { site: 'archidekt', id: '10424133' });
  assert.deepEqual(findDeckLink('my deck: <archidekt.com/decks/42>'), { site: 'archidekt', id: '42' });
  assert.equal(findDeckLink('see https://moxfield.com.evil.io/decks/abcdefgh'), null);
  assert.equal(findDeckLink('1 Sol Ring\n1 Arcane Signet\n1 Command Tower\n1 https://moxfield.com/decks/abcdefgh'), null);
  assert.equal(findDeckLink('x '.repeat(250) + 'https://moxfield.com/decks/abcdefgh'), null);
  assert.ok(looksLikeDeckLink('my deck https://archidekt.com/decks/42'));
});

test('links: looksLikeDeckLink catches a meant-to-be link so it gets a clear message, not a card search', () => {
  assert.ok(looksLikeDeckLink('https://moxfield.com/users/someone'));
  assert.ok(looksLikeDeckLink('archidekt.com/decks/notanumber'));
  assert.ok(!looksLikeDeckLink('Krenko, Mob Boss'));
  assert.ok(!looksLikeDeckLink('https://edhrec.com/commanders/krenko-mob-boss'));
  assert.ok(!looksLikeDeckLink('1 Sol Ring\n1 https://moxfield.com/decks/abcdefgh'));
});

// ---------- Archidekt ----------

test('Archidekt: real partner deck: 2 commanders, 98 in the deck, Obosh (filed under Sideboard first) out', () => {
  const d = normalizeArchidekt(ARCHIDEKT_JESKA, '10424133');
  assert.deepEqual(d.commanders.map(e => e.name), ['Jeska, Thrice Reborn', 'Tymna the Weaver']);
  assert.equal(countCards(d.main), 98);
  assert.deepEqual(d.side.map(e => e.name), ['Obosh, the Preypiercer']);
  assert.equal(d.url, 'https://archidekt.com/decks/10424133');
  assert.match(d.name, /Jeska\/Tymna\/Obosh/);
  assert.ok(d.updated_at);
  // Adventure and double-faced cards keep their full oracle name, which the rest of the app reads.
  assert.ok(d.main.some(e => e.name === 'Murderous Rider // Swift End'));
});

test('Archidekt: real cEDH deck: custom categories kept out of the deck go to the side, 98 + 2 commanders stay', () => {
  const d = normalizeArchidekt(ARCHIDEKT_TNT, '1727139');
  assert.deepEqual(d.commanders.map(e => e.name).sort(), ['Thrasios, Triton Hero', 'Tymna the Weaver']);
  assert.equal(countCards(d.main) + countCards(d.commanders), 100);
  assert.ok(countCards(d.side) > 50, 'Maybeboard, "Removed From Deck" and the like are not in the deck');
});

test('Archidekt: first-category rule, deleted cards, merged duplicates, odd names and quantities', () => {
  const d = normalizeArchidekt({
    id: 5, name: 'Test\ndeck',
    categories: [{ name: 'Commander', includedInDeck: true }, { name: 'Sideboard', includedInDeck: true }, { name: 'Ideas', includedInDeck: false }, { name: 'Ramp', includedInDeck: true }],
    cards: [
      { categories: ['Commander'], quantity: 1, card: { oracleCard: { name: 'Krenko, Mob Boss' } } },
      { categories: ['Ramp', 'Commander'], quantity: 1, card: { oracleCard: { name: 'Sol Ring' } } },
      { categories: ['Sideboard'], quantity: 1, card: { oracleCard: { name: 'Path to Exile' } } },      // Sideboard counts as out even when marked in deck
      { categories: ['Ideas'], quantity: 2, card: { oracleCard: { name: 'Lightning Bolt' } } },
      { categories: ['Ramp'], quantity: 1, deletedAt: '2026-01-01', card: { oracleCard: { name: 'Mana Crypt' } } },
      { categories: [], quantity: 30, card: { oracleCard: { name: 'Mountain' } } },
      { categories: null, quantity: 5, card: { oracleCard: { name: 'mountain' } } },
      { categories: ['Ramp'], quantity: 'x', card: { oracleCard: { name: 'Arcane Signet\r\n1 Black Lotus' } } },
      { categories: ['Ramp'], quantity: 1, card: { oracleCard: {} } },
      null,
    ],
  }, '5');
  assert.deepEqual(d.commanders, [{ qty: 1, name: 'Krenko, Mob Boss' }]);
  assert.deepEqual(d.main, [{ qty: 1, name: 'Sol Ring' }, { qty: 35, name: 'Mountain' }, { qty: 1, name: 'Arcane Signet 1 Black Lotus' }]);
  assert.deepEqual(d.side, [{ qty: 1, name: 'Path to Exile' }, { qty: 2, name: 'Lightning Bolt' }]);
  assert.equal(d.name, 'Test deck');
});

test('Archidekt: an answer with no cards or the wrong shape gives an empty deck, not a crash', () => {
  for (const j of [{}, { cards: 'x' }, { cards: [{}] }, null]) {
    const d = normalizeArchidekt(j, '7');
    assert.equal(countCards(d.main) + countCards(d.commanders) + countCards(d.side), 0);
  }
});

test('entries are capped so a huge deck cannot flood the page', () => {
  const cards = Array.from({ length: MAX_ENTRIES + 50 }, (_, i) => ({ categories: ['Ramp'], quantity: 1, card: { oracleCard: { name: 'Card ' + i } } }));
  assert.equal(normalizeArchidekt({ id: 1, cards }).main.length, MAX_ENTRIES);
  assert.equal(cleanName('x'.repeat(400)).length, 150);
});

// ---------- Moxfield through Spellbook ----------

test('Spellbook reader: real Moxfield answer gives 1 commander + 99 cards, no name, no side', () => {
  const d = normalizeSpellbook(SPELLBOOK_MOXFIELD, 'moxfield', '4R7clNZ-8USfjQauqOpjEQ');
  assert.equal(d.commanders.length, 1);
  assert.equal(countCards(d.main) + countCards(d.commanders), 100);
  assert.deepEqual(d.side, []);
  assert.equal(d.name, '');
  assert.equal(d.url, 'https://moxfield.com/decks/4R7clNZ-8USfjQauqOpjEQ');
  assert.equal(deckTitle(d), `${d.commanders[0].name} · Moxfield`);
});

test('deck title is never blank or made up', () => {
  assert.equal(deckTitle({ site: 'archidekt', name: 'My deck', commanders: [] }), 'My deck');
  assert.equal(deckTitle({ site: 'moxfield', name: '', commanders: [{ name: 'Thrasios, Triton Hero' }, { name: 'Tymna the Weaver' }] }), 'Thrasios, Triton Hero + Tymna the Weaver · Moxfield');
  assert.equal(deckTitle({ site: 'moxfield', name: '', commanders: [{ name: 'Esika, Queen of the Wild // The Prismatic Bridge' }] }), 'Esika, Queen of the Wild · Moxfield');
  assert.equal(deckTitle({ site: 'moxfield', name: '', commanders: [] }), 'Moxfield deck');
});

// ---------- into the list box ----------

test('the deck written into the list box reads back the same through the paste reader', () => {
  for (const d of [normalizeArchidekt(ARCHIDEKT_JESKA, '10424133'), normalizeArchidekt(ARCHIDEKT_TNT, '1727139'), normalizeSpellbook(SPELLBOOK_MOXFIELD, 'moxfield', 'abcdefgh')]) {
    const back = parseDeckSections(deckToText(d));
    assert.deepEqual(back.commanders, d.commanders);
    assert.deepEqual(back.main, d.main);
    assert.deepEqual(back.side, d.side);
  }
});

// ---------- /api/deck ----------

test('/api/deck: Archidekt deck from its own API, short shared cache, app User-Agent', async () => {
  calls.length = 0;
  const r = await call(deck, '/api/deck?site=archidekt&id=1727139');
  assert.equal(r.status, 200);
  assert.equal(r.body.site, 'archidekt');
  assert.equal(r.body.commanders.length, 2);
  assert.equal(r.body.via, 'Archidekt');
  assert.equal(r.headers['cache-control'], 'public, max-age=0, s-maxage=60');
  const c = calls.find(x => x.url.startsWith('https://archidekt.com/'));
  assert.equal(c.url, 'https://archidekt.com/api/decks/1727139/');
  assert.match(c.headers['User-Agent'], /^MTGCommanderDeckbuilder\//);
});

test('/api/deck: Moxfield deck goes through Spellbook with the canonical deck address', async () => {
  calls.length = 0;
  const r = await call(deck, '/api/deck?site=moxfield&id=mockKrenko1');
  assert.equal(r.status, 200);
  assert.equal(r.body.via, 'Commander Spellbook');
  assert.equal(r.body.commanders[0].name, 'Krenko, Mob Boss');
  const c = calls.find(x => x.url.includes('card-list-from-url'));
  assert.equal(new URL(c.url).searchParams.get('url'), 'https://moxfield.com/decks/mockKrenko1');
  assert.match(c.headers['User-Agent'], /^MTGCommanderDeckbuilder\//);
});

test('/api/deck: bad input is turned away before anything is fetched', async () => {
  calls.length = 0;
  for (const [q, re] of [
    ['site=tappedout&id=1', /Only Moxfield and Archidekt/],
    ['site=constructor&id=1', /Only Moxfield and Archidekt/],
    ['site=archidekt&id=12a', /no deck in it/],
    ['site=archidekt&id=', /no deck in it/],
    ['site=moxfield&id=../../x', /no deck in it/],
    ['site=moxfield&id=' + encodeURIComponent('abcdefgh&url=https://evil.example'), /no deck in it/],
  ]) {
    const r = await call(deck, '/api/deck?' + q);
    assert.equal(r.status, 400, q);
    assert.match(r.body.error, re);
    assert.match(r.body.error, /paste the list instead/);
    assert.equal(r.headers['cache-control'], 'no-store');
  }
  assert.equal(calls.length, 0);
  assert.equal((await call(deck, '/api/deck?site=archidekt&id=1', 'POST')).status, 405);
});

test('/api/deck: missing or private, busy, and unreadable answers get plain messages and are not cached', async () => {
  const cases = [
    ['site=archidekt&id=99999', 404, /not found, or it is private/],
    ['site=moxfield&id=privateDeck1', 404, /not found, or it is not public\. Check the link, or set the deck to Public/],
    ['site=archidekt&id=429', 429, /busy/],
    ['site=moxfield&id=mockBusy01', 429, /busy/],
  ];
  for (const [q, status, re] of cases) {
    const r = await call(deck, '/api/deck?' + q);
    assert.equal(r.status, status, q);
    assert.match(r.body.error, re);
    assert.equal(r.headers['cache-control'], 'no-store');
  }
});

test('/api/deck: a site that times out, fails, or answers nonsense', async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); };
    let r = await call(deck, '/api/deck?site=archidekt&id=1');
    assert.equal(r.status, 504);
    assert.match(r.body.error, /took too long/);
    globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
    r = await call(deck, '/api/deck?site=moxfield&id=abcdefgh');
    assert.equal(r.status, 502);
    globalThis.fetch = async () => new Response('<html>oops</html>', { status: 200 });
    r = await call(deck, '/api/deck?site=archidekt&id=1');
    assert.equal(r.status, 502);
    globalThis.fetch = async () => new Response(JSON.stringify({ id: 1, cards: [] }), { status: 200 });
    r = await call(deck, '/api/deck?site=archidekt&id=1');
    assert.equal(r.status, 404);
    assert.match(r.body.error, /no cards/);
    globalThis.fetch = async () => new Response('{}', { status: 503 });
    r = await call(deck, '/api/deck?site=archidekt&id=1');
    assert.equal(r.status, 502);
    assert.match(r.body.error, /^Archidekt isn't answering right now/);
    r = await call(deck, '/api/deck?site=moxfield&id=abcdefgh');
    assert.match(r.body.error, /^The Moxfield reader isn't answering right now/);
    globalThis.fetch = async () => new Response('{"detail":"Unsupported website"}', { status: 400 });
    r = await call(deck, '/api/deck?site=moxfield&id=abcdefgh');
    assert.equal(r.status, 502);
    assert.match(r.body.error, /could not read this deck/);
  } finally {
    globalThis.fetch = real;
  }
});
