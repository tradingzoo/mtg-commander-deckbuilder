// GET /api/played: the cards other decks with this commander play, read from EDHREC's commander page.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { installMockFetch } from './mock-fetch.js';
import played, { playedCards } from '../api/played.js';

before(installMockFetch);

function call(handler, url) {
  const req = Readable.from([]);
  Object.assign(req, { url, method: 'GET', headers: {} });
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; }, headersSent: false,
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }) };
    handler(req, res);
  });
}

test('played: every card on the commander page once, with decks, sample and synergy', async () => {
  const r = await call(played, '/api/played?slug=krenko-mob-boss');
  assert.equal(r.status, 200);
  assert.equal(r.body.decks, 23456);
  assert.equal(r.body.edhrec_url, 'https://edhrec.com/commanders/krenko-mob-boss');
  const names = r.body.cards.map(c => c.name);
  assert.equal(new Set(names).size, names.length, 'a card listed twice on the page comes once');
  assert.deepEqual(r.body.cards.find(c => c.name === 'Skullclamp'), { name: 'Skullclamp', decks: Math.round(23456 * 0.62), of: 23456, synergy: 0.41 });
  assert.match(r.headers['cache-control'], /s-maxage/);
});

test('played: follows EDHREC\'s redirect to the full commander name', async () => {
  const r = await call(played, '/api/played?slug=krenko');
  assert.equal(r.status, 200);
  assert.ok(r.body.cards.length > 10);
});

test('played: a page with no card lists is a plain 404, not an empty answer', async () => {
  const r = await call(played, '/api/played?slug=krenko-mob-boss&bracket=core');
  assert.equal(r.status, 404);
  assert.equal(r.body.error, 'EDHREC lists no cards for "krenko-mob-boss" with those filters.');
  const none = await call(played, '/api/played?slug=no-such-commander');
  assert.equal(none.status, 404);
});

test('played: rejects bad input', async () => {
  assert.equal((await call(played, '/api/played?slug=')).body.error, 'Enter a commander name.');
  assert.equal((await call(played, '/api/played?slug=../../etc')).status, 400);
  assert.equal((await call(played, '/api/played?slug=krenko-mob-boss&bracket=turbo')).body.error, 'Unknown bracket.');
  assert.equal((await call(played, '/api/played?slug=krenko-mob-boss&budget=free')).body.error, 'Unknown budget.');
});

test('played: EDHREC down or answering badly is a 502 with a plain message', async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new Error('offline'); };
    const down = await call(played, '/api/played?slug=krenko-mob-boss');
    assert.equal(down.status, 502);
    assert.equal(down.body.error, 'Could not reach EDHREC. Try again in a minute.');
    globalThis.fetch = async () => new Response('busy', { status: 503 });
    const busy = await call(played, '/api/played?slug=krenko-mob-boss');
    assert.equal(busy.status, 502);
    assert.equal(busy.body.error, 'EDHREC did not respond properly. Try again in a minute.');
  } finally {
    globalThis.fetch = real;
  }
});

test('played: junk entries on the page are skipped, synergy is rounded', () => {
  const body = { container: { json_dict: { cardlists: [
    { cardviews: [{ name: 'Sol Ring', num_decks: 10, potential_decks: 20, synergy: 0.123456 }, { name: '', num_decks: 1, potential_decks: 2 },
      { name: 'No Sample', num_decks: 1, potential_decks: 0 }, { name: 'sol ring', num_decks: 9, potential_decks: 20 }, null] },
    { cardviews: 'not a list' },
  ] } } };
  assert.deepEqual(playedCards(body), [{ name: 'Sol Ring', decks: 10, of: 20, synergy: 0.123 }]);
  assert.deepEqual(playedCards(null), []);
});

test('played: a theme reads EDHREC\'s {slug}/{bracket}/{theme} page and lists the themes; a bad theme is a 400', async () => {
  const r = await call(played, '/api/played?slug=krenko-mob-boss&bracket=core&theme=goblins');
  assert.equal(r.status, 200);
  assert.equal(r.body.theme, 'goblins');
  assert.equal(r.body.edhrec_url, 'https://edhrec.com/commanders/krenko-mob-boss/core/goblins');
  assert.deepEqual(r.body.themes.map(t => t.slug), ['goblins', 'tokens']);
  assert.equal((await call(played, '/api/played?slug=krenko-mob-boss&theme=a/b')).status, 400);
});
