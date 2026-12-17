// The app's own card copy (data/cards.json.gz) and /api/cards answering from it.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { existsSync } from 'node:fs';
import { CARDS } from './fixtures.js';
import { slim } from '../api/cards.js';
import cardsRoute from '../api/cards.js';
import { packCard, unpackCard, fold, cardKeys, findCards, setCardDb, resetCardDb, cardDb, DATA_FILE } from '../api/_carddb.js';
import { bracketSignals, isFastMana } from '../public/js/brackets.js';
import { lookup } from '../public/js/classify.js';

function call(handler, body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { url: '/api/cards', method: 'POST', headers: {} });
  return new Promise((resolve) => {
    const res = { statusCode: 200, setHeader() {}, end: (s) => resolve({ status: res.statusCode, body: JSON.parse(s) }) };
    handler(req, res);
  });
}

const realFetch = globalThis.fetch;
let asked = [];
beforeEach(() => { asked = []; resetCardDb(); delete process.env.CARD_DB; });
after(() => { globalThis.fetch = realFetch; resetCardDb(); });

const scryfall = (handler) => { globalThis.fetch = async (url, init = {}) => { asked.push(String(url)); return handler(String(url), init); }; };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('pack and unpack give back exactly what slim() gives (every fixture card)', () => {
  for (const raw of CARDS) {
    const { expect, ...c } = raw;
    const s = slim({ ...c, game_changer: !!c.game_changer });
    assert.deepEqual(unpackCard(packCard(s)), s, c.name);
    assert.deepEqual(unpackCard(packCard({ ...s, combo2: ['X'] })), { ...s, combo2: ['X'] }, c.name);
  }
  // Scryfall gives an empty artist for some cards; the copy gives the same.
  const blank = slim({ name: 'Phyrexian Broodstar', type_line: 'Creature — Phyrexian Beast', artist: '', game_changer: false });
  assert.equal(unpackCard(packCard(blank)).artist, '');
});

test('pictures kept once when they share a path, in full when they do not', () => {
  const base = { name: 'A', type_line: 'Artifact', game_changer: false };
  const one = 'https://cards.scryfall.io/normal/front/a/b/ab.jpg?1';
  const p = packCard({ ...base, image: one.replace('/normal/', '/small/'), image_normal: one, art: one.replace('/normal/', '/art_crop/') });
  assert.equal(p.i, 'front/a/b/ab.jpg?1');
  const odd = packCard({ ...base, image: 'https://x/s.jpg', image_normal: null, art: null });
  assert.deepEqual(unpackCard(odd).image, 'https://x/s.jpg');
  assert.equal(unpackCard(packCard({ ...base, image: null, image_normal: null, art: null })).image, null);
});

test('names fold: case, accents, curly apostrophes and two faces', () => {
  assert.equal(fold('Dáin of the Ancient Halls'), 'dain of the ancient halls');
  assert.equal(fold('Gaea’s  Cradle'), "gaea's cradle");
  assert.deepEqual(cardKeys('Fire // Ice'), ['fire // ice', 'fire', 'ice']);
});

const SMALL = {
  as_of: { cards: '20261216', combos: '2026-12-16' },
  cards: [
    packCard({ ...slim({ name: 'Sol Ring', type_line: 'Artifact', oracle_text: '{T}: Add {C}{C}.', cmc: 1, legalities: { commander: 'legal' } }), game_changer: false }),
    packCard({ ...slim({ name: 'Dáin of the Ancient Halls', type_line: 'Legendary Creature — Dwarf Noble', cmc: 4, legalities: { commander: 'legal' } }), game_changer: false }),
    packCard({ ...slim({ name: 'Start // Fire', type_line: 'Instant // Instant', legalities: { commander: 'not_legal' } }), game_changer: false }),
    packCard({ ...slim({ name: 'Fire // Ice', type_line: 'Instant // Instant', legalities: { commander: 'legal' } }), game_changer: false }),
  ],
};

test('the card copy: full names, faces (front face first), accents; misses listed', () => {
  setCardDb(SMALL);
  const r = findCards(['Sol Ring', 'Dain of the Ancient Halls', 'Fire', 'Ice', 'Nope']);
  assert.deepEqual(r.cards.map(c => [c.name, c.requested || null]), [
    ['Sol Ring', null], ['Dáin of the Ancient Halls', 'Dain of the Ancient Halls'], ['Fire // Ice', null], ['Fire // Ice', 'Ice'],
  ]);
  assert.deepEqual(r.missing, ['Nope']);
});

test('/api/cards: answers from the copy, asks Scryfall only about the rest', async () => {
  setCardDb(SMALL);
  scryfall((url) => (url.endsWith('/cards/collection')
    ? json(200, { data: [{ object: 'card', name: 'Brand New Card', type_line: 'Creature — Elf', cmc: 2 }], not_found: [{ name: 'Nope' }] })
    : json(404, { object: 'error' })));
  const r = await call(cardsRoute, { names: ['Sol Ring', 'Dáin of the Ancient Halls', 'Brand New Card', 'Nope'] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.cards.map(c => c.name), ['Sol Ring', 'Dáin of the Ancient Halls', 'Brand New Card']);
  assert.deepEqual(r.body.not_found, ['Nope']);
  assert.deepEqual(r.body.as_of, SMALL.as_of);
  assert.equal(asked.filter(u => u.endsWith('/cards/collection')).length, 1);
});

test('/api/cards: a whole deck in the copy makes no Scryfall call', async () => {
  setCardDb(SMALL);
  scryfall(() => { throw new Error('should not be called'); });
  const r = await call(cardsRoute, { names: ['Sol Ring', 'Fire // Ice'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.cards.length, 2);
  assert.deepEqual(asked, []);
});

test('/api/cards: Scryfall down still gives what the copy found; nothing found at all is an error', async () => {
  setCardDb(SMALL);
  scryfall(() => { throw new Error('offline'); });
  const r = await call(cardsRoute, { names: ['Sol Ring', 'Brand New Card'] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.cards.map(c => c.name), ['Sol Ring']);
  assert.deepEqual(r.body.not_found, ['Brand New Card']);
  const bad = await call(cardsRoute, { names: ['Brand New Card'] });
  assert.equal(bad.status, 502);
  assert.match(bad.body.error, /Could not reach Scryfall/);
});

test('/api/cards: CARD_DB=off goes straight to Scryfall (tests, mock mode)', async () => {
  process.env.CARD_DB = 'off';
  assert.equal(cardDb(), null);
  scryfall(() => json(200, { data: [{ object: 'card', name: 'Sol Ring', type_line: 'Artifact', cmc: 1 }], not_found: [] }));
  const r = await call(cardsRoute, { names: ['Sol Ring'] });
  assert.equal(r.body.cards[0].name, 'Sol Ring');
  assert.equal(asked.length, 1);
  assert.equal('as_of' in r.body, false);
});

// The real file in the repo (built by tools/build-card-data.mjs).
test('data/cards.json.gz: real cards, flags and combos as of the 14 Dec 2026 rules', { skip: !existsSync(DATA_FILE) && 'no data file' }, () => {
  const db = cardDb();
  assert.ok(db && db.count > 30000, `cards: ${db?.count}`);
  const { cards, missing } = findCards(['Sol Ring', 'Griselbrand', 'Mox Opal', "Thassa's Oracle", 'Demonic Consultation', 'Mana Crypt',
    'Dain of the Ancient Halls', 'Fire', 'Biorhythm', 'Coalition Victory']);
  assert.deepEqual(missing, []);
  const by = Object.fromEntries(cards.map(c => [c.requested || c.name, c]));
  assert.equal(by['Sol Ring'].legal, 'legal');
  assert.equal(by['Sol Ring'].game_changer, false);
  assert.equal(by['Mana Crypt'].legal, 'banned');
  assert.equal(by.Griselbrand.game_changer, true, 'added 14 Dec 2026');
  assert.equal(by.Biorhythm.game_changer, false, 'removed 14 Dec 2026');
  assert.equal(by['Coalition Victory'].game_changer, false, 'removed 14 Dec 2026');
  assert.ok(isFastMana(by['Mox Opal']));
  assert.ok(by["Thassa's Oracle"].combo2.includes('Demonic Consultation'));
  assert.equal(by['Dain of the Ancient Halls'].name, 'Dáin of the Ancient Halls');
  assert.ok(by['Fire // Ice'], 'Fire is found as Fire // Ice');
  assert.match(by['Sol Ring'].image, /^https:\/\/cards\.scryfall\.io\/small\//);
  assert.match(by['Sol Ring'].art, /\/art_crop\//);
  assert.ok(by['Sol Ring'].artist);

  // A deck with the Oracle + Consultation pair and Mox Opal: two-card combo and fast mana, so Bracket 4.
  const map = new Map(cards.map(c => [(c.requested || c.name).toLowerCase(), c]));
  const s = bracketSignals(['Thassa\'s Oracle', 'Demonic Consultation', 'Mox Opal', 'Sol Ring'].map(name => ({ qty: 1, name })), map, lookup);
  assert.equal(s.counts.twoCardCombos, 1);
  assert.equal(s.counts.fastMana, 1);
  assert.equal(s.counts.gameChangers, 3);
  assert.equal(s.floor.bracket, 4);
});
