import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch, calls } from './mock-fetch.js';
import { EDHREC } from './fixtures.js';
import edhrec, { deckLines, commanderNames } from '../api/edhrec.js';
import cards from '../api/cards.js';
import autocomplete from '../api/autocomplete.js';

before(installMockFetch);

function call(handler, { url, method = 'GET', body, vercelBody } = {}) {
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

test('edhrec: average deck + stats', async () => {
  const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss' });
  assert.equal(r.status, 200);
  assert.equal(r.body.commander.name, 'Krenko, Mob Boss');
  assert.equal(r.body.commander.num_decks, 23456);
  assert.equal(r.body.deck.length, 13);
  assert.equal(r.body.edhrec_stats.land, 38);
  assert.match(r.headers['cache-control'], /s-maxage/);
  assert.ok(calls.some(c => c.headers['User-Agent']), 'sends a User-Agent');
});

test('edhrec: bracket filter path', async () => {
  const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&bracket=core' });
  assert.equal(r.status, 200);
  assert.equal(r.body.commander.num_decks, 1200);
  assert.equal(r.body.edhrec_url, 'https://edhrec.com/average-decks/krenko-mob-boss/core');
});

test('edhrec: newer deck shape (commander_v2 + cards by type)', async () => {
  const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&bracket=optimized' });
  assert.equal(r.status, 200);
  assert.equal(r.body.deck[0], '1 Krenko, Mob Boss');
  assert.ok(r.body.deck.includes('2 Lightning Bolt'));
  assert.ok(r.body.deck.includes('26 Mountain'));
  assert.equal(r.body.deck.length, 13);
});

test('edhrec: deckLines handles both shapes and junk', () => {
  assert.deepEqual(deckLines(['1 Sol Ring', 5]), ['1 Sol Ring']);
  assert.deepEqual(deckLines({ commander: ['Dáin of the Ancient Halls'], cards: { Land: [['Plains', 9], ['Mountain', 8]] } }),
    ['1 Dáin of the Ancient Halls', '9 Plains', '8 Mountain']);
  assert.deepEqual(deckLines({ cards: { Land: [['Bad', 0], [null, 1], 'Sol Ring'] } }), ['1 Sol Ring']);
  assert.deepEqual(deckLines(null), []);
  assert.deepEqual(deckLines('nope'), []);
});

test('edhrec: a partner pair answers with both commander names', async () => {
  const r = await call(edhrec, { url: '/api/edhrec?slug=thrasios-triton-hero-tymna-the-weaver' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.commanders, ['Thrasios, Triton Hero', 'Tymna the Weaver']);
  assert.equal(r.body.commander.name, 'Thrasios, Triton Hero // Tymna the Weaver');
  assert.deepEqual(r.body.deck.slice(0, 2), ['1 Thrasios, Triton Hero', '1 Tymna the Weaver']);
  // The old list shape has no commander block, so the one name comes from the page details.
  const k = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss' });
  assert.deepEqual(k.body.commanders, ['Krenko, Mob Boss']);
  // A pair page in the old list shape (no commander block): the joined "A // B" name is passed on whole,
  // and the page's summary splits it, so both partners are still left out of the 99.
  const old = EDHREC['average-decks/thrasios-triton-hero-tymna-the-weaver'];
  const keep = old.deck;
  old.deck = ['1 Thrasios, Triton Hero', '1 Tymna the Weaver', '1 Sol Ring'];
  try {
    const l = await call(edhrec, { url: '/api/edhrec?slug=thrasios-triton-hero-tymna-the-weaver' });
    assert.deepEqual(l.body.commanders, ['Thrasios, Triton Hero // Tymna the Weaver']);
  } finally { old.deck = keep; }
  assert.deepEqual(commanderNames({ commander: ['A', 'B'] }), ['A', 'B']);
  assert.deepEqual(commanderNames(['1 Sol Ring']), []);
  assert.deepEqual(commanderNames(null), []);
});

test('edhrec: follows redirects', async () => {
  const r = await call(edhrec, { url: '/api/edhrec?slug=krenko' });
  assert.equal(r.status, 200);
  assert.equal(r.body.deck.length, 13);
});

test('edhrec: unknown commander is a friendly 404', async () => {
  const r = await call(edhrec, { url: '/api/edhrec?slug=not-a-commander' });
  assert.equal(r.status, 404);
  assert.match(r.body.error, /no average deck/i);
  assert.equal(r.headers['cache-control'], 'no-store');
});

test('edhrec: themes come back most decks first, and a theme reads EDHREC\'s {slug}/{bracket}/{theme} page', async () => {
  const all = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss' });
  assert.deepEqual(all.body.themes.map(t => t.slug), ['goblins', 'tokens', 'go-wide', 'aristocrats', 'burn']);
  assert.equal(all.body.theme, '');
  assert.equal(all.body.theme_decks, null);
  const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&bracket=core&theme=goblins' });
  assert.equal(r.status, 200);
  assert.equal(r.body.theme, 'goblins');
  assert.equal(r.body.edhrec_url, 'https://edhrec.com/average-decks/krenko-mob-boss/core/goblins');
  assert.ok(r.body.deck.includes('36 Mountain'));
  assert.equal(r.body.edhrec_stats.creature, 34);
  // tag_counts wins over the page's own taglinks, and a junk slug is dropped.
  assert.deepEqual(r.body.themes, [{ slug: 'goblins', value: 'Goblins', count: 640 }, { slug: 'tokens', value: 'Tokens', count: 210 }]);
  assert.equal(r.body.theme_decks, 640);
  // A theme EDHREC has no page for: a friendly 404 that names the direction.
  const none = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&theme=voltron' });
  assert.equal(none.status, 404);
  assert.match(none.body.error, /no "voltron" decks/);
});

test('edhrec: rejects bad input', async () => {
  assert.equal((await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&theme=../goblins' })).status, 400);
  assert.equal((await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&theme=Goblins%2Fcore' })).status, 400);
  assert.equal((await call(edhrec, { url: '/api/edhrec?slug=../../etc' })).status, 400);
  assert.equal((await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&bracket=hacked' })).status, 400);
  assert.equal((await call(edhrec, { url: '/api/edhrec' })).status, 400);
});

test('cards: lookup, chunking over 75, fuzzy fallback, not found', async () => {
  const names = ['Sol Ring', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 'Lightning Blot', 'Totally Fake'];
  for (let i = 0; i < 80; i++) names.push(`Filler ${i}`);
  const r = await call(cards, { url: '/api/cards', method: 'POST', body: { names } });
  assert.equal(r.status, 200);
  const byName = Object.fromEntries(r.body.cards.map(c => [c.name, c]));
  assert.equal(byName['Sol Ring'].primary_type, 'Artifact');
  assert.equal(byName['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'].primary_type, 'Enchantment');
  assert.match(byName['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'].oracle_text, /draw that many/);
  assert.equal(byName['Lightning Bolt'].requested, 'Lightning Blot');
  assert.ok(r.body.not_found.includes('Totally Fake'));
  const coll = calls.filter(c => c.url.endsWith('/cards/collection'));
  assert.ok(coll.length >= 2, 'split into chunks of 75');
});

test('cards: works with a Vercel-parsed body too', async () => {
  const r = await call(cards, { url: '/api/cards', method: 'POST', vercelBody: { names: ['Sol Ring'] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.cards[0].name, 'Sol Ring');
});

test('cards: rejects GET and empty lists', async () => {
  assert.equal((await call(cards, { url: '/api/cards' })).status, 405);
  assert.equal((await call(cards, { url: '/api/cards', method: 'POST', body: { names: [] } })).status, 400);
});

test('autocomplete', async () => {
  const r = await call(autocomplete, { url: '/api/autocomplete?q=kren' });
  assert.deepEqual(r.body.names, ['Krenko, Mob Boss']);
  const short = await call(autocomplete, { url: '/api/autocomplete?q=k' });
  assert.deepEqual(short.body.names, []);
});

test('edhrec: a direction goes between the bracket and the budget, and brings themes and card stats', async () => {
  calls.length = 0;
  const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&theme=goblins' });
  assert.equal(r.status, 200);
  assert.equal(r.body.theme, 'goblins');
  assert.equal(r.body.commander.num_decks, 4100);
  assert.deepEqual(r.body.themes.map(t => t.slug), ['goblins', 'tokens', 'go-wide', 'aristocrats', 'burn'], 'junk theme row dropped');
  assert.equal(r.body.cards.find(c => c.name === 'Goblin Chieftain').decks, 3690);
  assert.equal(r.body.cards.filter(c => c.name === 'Skullclamp').length, 1, 'a card listed twice comes once');
  assert.equal(r.body.cards[0].list, 'High Synergy Cards');
  assert.equal(r.body.edhrec_url, 'https://edhrec.com/average-decks/krenko-mob-boss/goblins');
  // Order EDHREC accepts: {slug}/{bracket}/{theme}/{budget}.
  calls.length = 0;
  await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&bracket=core&theme=goblins&budget=budget' });
  assert.ok(calls.some(c => c.url.endsWith('/pages/average-decks/krenko-mob-boss/core/goblins/budget.json')));
  assert.ok(calls.some(c => c.url.endsWith('/pages/commanders/krenko-mob-boss/core/goblins/budget.json')));
});

test('edhrec: no direction still lists themes; older taglinks shape works', async () => {
  const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss' });
  assert.equal(r.body.theme, '');
  assert.equal(r.body.themes[0].value, 'Goblins');
  assert.ok(r.body.cards.length >= 15);
  const b = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&theme=burn' });
  assert.equal(b.body.themes.length, 5);
  assert.equal(b.body.commander.num_decks, 8);
});

test('edhrec: bad and unknown directions', async () => {
  const bad = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&theme=Bad%20Theme!' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'Unknown direction.');
  // EDHREC answers 403 for a direction it doesn't have.
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).includes('/zombies') ? new Response('Forbidden', { status: 403 }) : real(url, init));
  try {
    const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&bracket=core&theme=zombies' });
    assert.equal(r.status, 404);
    assert.equal(r.body.theme, 'zombies');
    assert.match(r.body.error, /no "zombies" decks for this commander with those filters\. Pick another direction, or All decks\./);
  } finally { globalThis.fetch = real; }
});

test('edhrec: a direction page with no decks at these filters (only the commander line) is a 404', async () => {
  const real = globalThis.fetch;
  const empty = { deck: { commander_v2: [['Krenko, Mob Boss', 1]], cards: {} }, container: { json_dict: { card: { name: 'Krenko, Mob Boss' } } } };
  globalThis.fetch = async (url, init) => (String(url).includes('/core/goblins') ? new Response(JSON.stringify(empty), { status: 200 }) : real(url, init));
  try {
    const r = await call(edhrec, { url: '/api/edhrec?slug=krenko-mob-boss&bracket=core&theme=goblins' });
    assert.equal(r.status, 404);
    assert.match(r.body.error, /no "goblins" decks/);
  } finally { globalThis.fetch = real; }
});
