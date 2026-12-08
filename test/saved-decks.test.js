import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORE_KEY, BROKEN_KEY, VERSION, MAX_NAME, MAX_TEXT, MAX_DECKS,
  cleanName, sameName, readDecks, writeDecks, deckFacts, suggestName, saveAction, saveDeck,
  renameDeck, removeDeck, restoreDeck, setPrice, isDirty, savedDay, directionName,
} from '../public/js/saved-decks.js';

// A stand-in for the browser's localStorage, kept in a Map.
function storage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}
// Storage a private window or a blocked site gives: reading throws.
const lockedStorage = { getItem() { throw new DOMException('The operation is insecure.', 'SecurityError'); }, setItem() {}, removeItem() {} };
// Storage that is full, as browsers report it.
function fullStorage(name = 'QuotaExceededError') {
  const s = storage();
  s.setItem = () => { throw new DOMException('The quota has been exceeded.', name); };
  return s;
}

const KRENKO = 'Commander\n1 Krenko, Mob Boss\n\n1 Sol Ring\n34 Mountain\n';
const fields = (over = {}) => ({
  name: 'Krenko goblins', text: KRENKO, input: 'Krenko, Mob Boss', commander: 'Krenko, Mob Boss', colors: ['R'],
  slug: 'krenko-mob-boss', bracket: 'core', budget: '', theme: 'goblins', themeName: 'Goblins', ...over,
});
const when = (iso, id) => ({ now: new Date(iso), id });
// Saves the given decks one after another, a minute apart, and answers the list.
function saveAll(list) {
  let decks = [];
  list.forEach((f, i) => {
    const r = saveDeck(decks, { kind: 'new' }, fields(f), when(new Date(Date.UTC(2026, 11, 1, 9, i)).toISOString(), f.id));
    assert.equal(r.ok, true, f.name);
    decks = r.decks;
  });
  return decks;
}

// ---------- reading and writing ----------

test('saved decks: a saved deck reads back whole, the pasted list byte for byte', () => {
  const text = 'Commander\n1 Dáin of the Ancient Halls\n\n1\tSol Ring\r\n\n\n35 Mountain\n1 Lim-Dûl\'s Vault  \n';
  const s = storage();
  const r = saveDeck([], { kind: 'new' }, fields({
    name: '  Dáin   test ', text, input: 'dain', commander: 'Dáin of the Ancient Halls', colors: ['R', 'W'],
    slug: 'dain-of-the-ancient-halls', bracket: 'upgraded', budget: 'budget', theme: 'equipment', themeName: 'Equipment',
  }), when('2026-12-04T09:30:00.000Z', 'abc123'));
  assert.equal(r.ok, true);
  assert.deepEqual(writeDecks(s, r.decks), { ok: true });
  const back = readDecks(s);
  assert.equal(back.problem, null);
  assert.deepEqual(back.decks, [{
    id: 'abc123', name: 'Dáin test', text, input: 'dain', commander: 'Dáin of the Ancient Halls', colors: ['R', 'W'],
    slug: 'dain-of-the-ancient-halls', bracket: 'upgraded', budget: 'budget', theme: 'equipment', themeName: 'Equipment', cards: 38, saved: '2026-12-04T09:30:00.000Z', priced: null,
  }]);
  assert.equal(back.decks[0].text, text, 'tabs, blank lines, accents and the last newline are kept');
  const stored = JSON.parse(s.getItem(STORE_KEY));
  assert.equal(stored.v, VERSION);
  assert.equal(stored.decks.length, 1);
});

test('saved decks: a name with HTML in it is kept as plain text', () => {
  const s = storage();
  const r = saveDeck([], { kind: 'new' }, fields({ name: '<img src=x onerror=alert(1)>' }), when('2026-12-04T09:30:00.000Z'));
  writeDecks(s, r.decks);
  assert.equal(readDecks(s).decks[0].name, '<img src=x onerror=alert(1)>');
});

test('saved decks: nothing stored is an empty list with no problem', () => {
  assert.deepEqual(readDecks(storage()), { decks: [], problem: null });
});

test('saved decks: an entry that cannot be read is copied aside and left alone', () => {
  const kept = saveAll([{ name: 'Fresh deck' }]);
  for (const raw of ['{not json', 'null', '[1,2]', JSON.stringify({ v: 2, decks: [] }), JSON.stringify({ v: 1, decks: 'none' }), JSON.stringify({ decks: [] })]) {
    const s = storage({ [STORE_KEY]: raw });
    assert.deepEqual(readDecks(s), { decks: [], problem: 'broken' }, raw);
    assert.equal(s.getItem(BROKEN_KEY), raw, 'copied aside');
    assert.equal(s.getItem(STORE_KEY), raw, 'and left where it was');
    // A later save writes the new list, and the copy stays.
    assert.deepEqual(writeDecks(s, kept), { ok: true });
    assert.equal(s.getItem(BROKEN_KEY), raw);
    assert.equal(readDecks(s).decks[0].name, 'Fresh deck');
  }
  // When even the copy cannot be written, the answer is still "broken" and nothing throws.
  const full = fullStorage();
  full.getItem = (k) => (k === STORE_KEY ? '{not json' : null);
  assert.deepEqual(readDecks(full), { decks: [], problem: 'broken' });
});

test('saved decks: entries are cleaned as they are read', () => {
  const s = storage({ [STORE_KEY]: JSON.stringify({ v: 1, decks: [
    { id: 'a1', name: '  Mixed   up  ', text: '1 Sol Ring\n', input: 7, commander: null, slug: ['x'], bracket: 'turbo', budget: 'cheap',
      colors: ['R', 'R', 'X', 'w', 'G', 7], saved: '2026-12-01T10:00:00.000Z', cards: -3, priced: { usd: 'NaN' } },
    { name: 'No id', text: '1 Sol Ring', saved: 'yesterday 5' },
    { id: 'a3', name: 'No text', text: '   ' },
    { id: 'a4', name: '   ', text: '1 Sol Ring' },
    'junk', null, 5, [1, 2],
    { id: 'a1', name: 'Same id', text: '1 Sol Ring', saved: '2026-12-03T10:00:00.000Z' },
    { id: 'bad id!', name: 'Bad id', text: '2 Sol Ring', saved: '2026-12-02T10:00:00.000Z', cards: 2,
      priced: { usd: 12.5, at: '2026-12-02T10:00:00.000Z', missing: 2 } },
    { id: 'a5', name: 'Priced badly', text: '1 Sol Ring', priced: { usd: -1, at: 'x', missing: 0 } },
  ] }) });
  const { decks, problem } = readDecks(s);
  assert.equal(problem, null);
  // Newest first; the two with no time keep their stored order at the end.
  assert.deepEqual(decks.map(d => d.name), ['Bad id', 'Mixed up', 'No id', 'Priced badly']);
  const mixed = decks[1];
  assert.deepEqual([mixed.id, mixed.input, mixed.commander, mixed.slug, mixed.bracket, mixed.budget], ['a1', '', '', '', '', '']);
  assert.deepEqual(mixed.colors, ['R', 'G'], 'unknown letters and repeats are dropped');
  assert.equal(mixed.cards, 1, 'a count that is not a whole number is worked out again');
  assert.equal(mixed.priced, null);
  const noId = decks[2];
  assert.match(noId.id, /^[A-Za-z0-9]+$/);
  assert.equal(noId.saved, new Date(0).toISOString(), 'a time that cannot be read becomes time 0');
  const badId = decks[0];
  assert.notEqual(badId.id, 'bad id!');
  assert.match(badId.id, /^[A-Za-z0-9]+$/);
  assert.deepEqual(badId.priced, { usd: 12.5, at: '2026-12-02T10:00:00.000Z', missing: 2 });
  assert.equal(decks[3].priced, null);
  assert.equal(new Set(decks.map(d => d.id)).size, 4);
});

test('saved decks: limits on what is kept', () => {
  const many = Array.from({ length: MAX_DECKS + 5 }, (_, i) => ({ id: `d${i}`, name: `Deck ${i}`, text: '1 Sol Ring',
    saved: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString() }));
  const { decks } = readDecks(storage({ [STORE_KEY]: JSON.stringify({ v: 1, decks: many }) }));
  assert.equal(decks.length, MAX_DECKS);
  assert.equal(decks[0].name, `Deck ${MAX_DECKS + 4}`, 'the newest are kept');
  const r = saveDeck([], { kind: 'new' }, fields({ text: '1 Sol Ring\n' + 'x'.repeat(MAX_TEXT) }), when('2026-12-04T09:30:00.000Z'));
  assert.equal(r.deck.text.length, MAX_TEXT);
});

test('saved decks: storage that cannot be read, is full, or refuses the write', () => {
  assert.deepEqual(readDecks(lockedStorage), { decks: [], problem: 'blocked' });
  const decks = saveAll([{ name: 'One' }]);
  assert.deepEqual(writeDecks(fullStorage(), decks), { ok: false, problem: 'full' });
  assert.deepEqual(writeDecks(fullStorage('NS_ERROR_DOM_QUOTA_REACHED'), decks), { ok: false, problem: 'full' }, 'Firefox says it this way');
  const refuses = storage();
  refuses.setItem = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
  assert.deepEqual(writeDecks(refuses, decks), { ok: false, problem: 'blocked' });
});

// ---------- names ----------

test('saved decks: names are cleaned and compared without case or extra spaces', () => {
  assert.equal(cleanName('  Krenko \t  goblins \n'), 'Krenko goblins');
  assert.equal(cleanName('x'.repeat(80)).length, MAX_NAME);
  assert.equal(cleanName(null), '');
  assert.equal(sameName('Krenko  Goblins', ' krenko goblins'), true);
  assert.equal(sameName('Krenko goblins', 'Krenko goblin'), false);
});

test('saved decks: a free name is offered for a new save', () => {
  let decks = [];
  assert.equal(suggestName(decks, 'Krenko, Mob Boss'), 'Krenko, Mob Boss');
  decks = saveAll([{ name: 'krenko, mob boss' }]);
  assert.equal(suggestName(decks, 'Krenko, Mob Boss'), 'Krenko, Mob Boss 2');
  decks = saveAll([{ name: 'Krenko, Mob Boss' }, { name: 'Krenko, Mob Boss 2' }]);
  assert.equal(suggestName(decks, '  Krenko,  Mob Boss '), 'Krenko, Mob Boss 3');
  assert.equal(suggestName([], '   '), 'My deck');
  assert.equal(suggestName(saveAll([{ name: 'My deck' }]), ''), 'My deck 2');
  const long = 'L'.repeat(MAX_NAME);
  const next = suggestName(saveAll([{ name: long }]), long);
  assert.equal(next.length, MAX_NAME);
  assert.ok(next.endsWith(' 2'));
});

// ---------- saving ----------

test('saved decks: what the Save button would do, in all five cases', () => {
  const decks = saveAll([{ name: 'Krenko goblins', id: 'a' }, { name: 'Dain dwarves', id: 'b' }]);
  assert.deepEqual(saveAction(decks, 'a', '   '), { kind: 'none' });
  assert.deepEqual(saveAction(decks, 'a', 'KRENKO   Goblins'), { kind: 'update', id: 'a' });
  assert.deepEqual(saveAction(decks, 'a', ' dain DWARVES '), { kind: 'replace', id: 'b', name: 'Dain dwarves' });
  assert.deepEqual(saveAction(decks, null, 'krenko goblins'), { kind: 'replace', id: 'a', name: 'Krenko goblins' });
  assert.deepEqual(saveAction(decks, 'a', 'Brand new'), { kind: 'copy' });
  assert.deepEqual(saveAction(decks, null, 'Brand new'), { kind: 'new' });
  assert.deepEqual(saveAction(decks, 'gone', 'Brand new'), { kind: 'new' }, 'an open deck that is no longer saved');
});

test('saved decks: a new save and a copy add a deck, newest first, without changing the list given', () => {
  const first = saveDeck([], { kind: 'new' }, fields(), when('2026-12-04T09:00:00.000Z', 'k1'));
  assert.equal(first.ok, true);
  assert.deepEqual(first.deck, { id: 'k1', ...fields(), cards: 36, saved: '2026-12-04T09:00:00.000Z', priced: null });
  const before = JSON.stringify(first.decks);
  const copy = saveDeck(first.decks, { kind: 'copy' }, fields({ name: 'Krenko copy', bracket: 'optimized' }), when('2026-12-04T10:00:00.000Z', 'k2'));
  assert.equal(copy.ok, true);
  assert.equal(JSON.stringify(first.decks), before, 'the list given is not changed');
  assert.notEqual(copy.decks, first.decks);
  assert.deepEqual(copy.decks.map(d => d.id), ['k2', 'k1']);
  assert.equal(copy.deck.bracket, 'optimized');
  // An id that is taken, or not fit for a CSS name, is not used.
  const taken = saveDeck(copy.decks, { kind: 'new' }, fields({ name: 'Third' }), when('2026-12-04T11:00:00.000Z', 'k1'));
  assert.notEqual(taken.deck.id, 'k1');
  const odd = saveDeck(copy.decks, { kind: 'new' }, fields({ name: 'Fourth' }), when('2026-12-04T11:00:00.000Z', 'a-b c'));
  assert.match(odd.deck.id, /^[A-Za-z0-9]+$/);
  // With no time given, the present is used.
  const plain = saveDeck([], { kind: 'new' }, fields());
  assert.ok(Math.abs(Date.parse(plain.deck.saved) - Date.now()) < 5000);
});

test('saved decks: an update keeps the id, moves the deck to the top and keeps its price only for the same list', () => {
  let decks = saveAll([{ name: 'Krenko goblins', id: 'a' }, { name: 'Dain dwarves', id: 'b' }]);
  decks = setPrice(decks, 'a', { usd: 120.5, at: '2026-12-01T09:00:00.000Z', missing: 1 });
  const same = saveDeck(decks, { kind: 'update', id: 'a' }, fields({ name: 'KRENKO goblins', bracket: 'upgraded' }), when('2026-12-04T09:00:00.000Z'));
  assert.equal(same.ok, true);
  assert.deepEqual(same.decks.map(d => d.id), ['a', 'b']);
  assert.equal(same.deck.name, 'KRENKO goblins');
  assert.equal(same.deck.bracket, 'upgraded');
  assert.equal(same.deck.saved, '2026-12-04T09:00:00.000Z');
  assert.deepEqual(same.deck.priced, { usd: 120.5, at: '2026-12-01T09:00:00.000Z', missing: 1 }, 'same list, same price');
  const changed = saveDeck(decks, { kind: 'update', id: 'a' }, fields({ text: KRENKO + '1 Chaos Warp\n' }), when('2026-12-04T09:00:00.000Z'));
  assert.equal(changed.deck.priced, null, 'a changed list loses its old price');
  assert.equal(changed.deck.cards, 37);
  assert.equal(changed.decks.length, 2);
});

test('saved decks: a replace puts the list on the other deck that had the name', () => {
  const decks = saveAll([{ name: 'Krenko goblins', id: 'a' }, { name: 'Dain dwarves', id: 'b', text: '1 Plains\n' }]);
  const r = saveDeck(decks, { kind: 'replace', id: 'b', name: 'Dain dwarves' }, fields({ name: 'dain dwarves' }), when('2026-12-04T09:00:00.000Z'));
  assert.equal(r.ok, true);
  assert.equal(r.decks.length, 2);
  assert.equal(r.deck.id, 'b');
  assert.equal(r.deck.text, KRENKO);
  assert.equal(r.decks.find(d => d.id === 'a').text, KRENKO, 'the other deck is untouched');
});

test('saved decks: the four reasons a save is refused', () => {
  const decks = saveAll([{ name: 'Krenko goblins', id: 'a' }]);
  assert.deepEqual(saveDeck(decks, { kind: 'new' }, fields({ name: '  ' })), { ok: false, problem: 'name' });
  assert.deepEqual(saveDeck(decks, { kind: 'none' }, fields()), { ok: false, problem: 'name' });
  assert.deepEqual(saveDeck(decks, null, fields()), { ok: false, problem: 'name' });
  assert.deepEqual(saveDeck(decks, { kind: 'new' }, fields({ text: 'Commander\n1 Krenko, Mob Boss\n' })), { ok: false, problem: 'empty' }, 'only a commander');
  assert.deepEqual(saveDeck(decks, { kind: 'new' }, fields({ text: '' })), { ok: false, problem: 'empty' });
  assert.deepEqual(saveDeck(decks, { kind: 'update', id: 'zz' }, fields()), { ok: false, problem: 'gone' });
  assert.deepEqual(saveDeck(decks, { kind: 'replace', id: 'zz', name: 'x' }, fields()), { ok: false, problem: 'gone' });
  const full = Array.from({ length: MAX_DECKS }, (_, i) => ({ ...decks[0], id: `f${i}`, name: `Deck ${i}` }));
  assert.deepEqual(saveDeck(full, { kind: 'new' }, fields({ name: 'One more' })), { ok: false, problem: 'max' });
  assert.deepEqual(saveDeck(full, { kind: 'copy' }, fields({ name: 'One more' })), { ok: false, problem: 'max' });
  assert.equal(saveDeck(full, { kind: 'update', id: 'f3' }, fields({ name: 'Deck 3' })).ok, true, 'an update needs no new place');
});

// ---------- rename, delete, undo ----------

test('saved decks: rename', () => {
  const decks = saveAll([{ name: 'Krenko goblins', id: 'a' }, { name: 'Dain dwarves', id: 'b' }]);
  const r = renameDeck(decks, 'a', '  Goblin   storm ');
  assert.equal(r.ok, true);
  assert.equal(r.deck.name, 'Goblin storm');
  assert.equal(r.deck.saved, decks.find(d => d.id === 'a').saved, 'a rename is not a save');
  assert.deepEqual(r.decks.map(d => d.id), decks.map(d => d.id), 'and keeps the order');
  assert.equal(renameDeck(decks, 'a', 'KRENKO GOBLINS').ok, true, 'its own name in another case');
  assert.deepEqual(renameDeck(decks, 'a', 'dain  DWARVES'), { ok: false, problem: 'taken' });
  assert.deepEqual(renameDeck(decks, 'a', ' '), { ok: false, problem: 'empty' });
  assert.deepEqual(renameDeck(decks, 'zz', 'Anything'), { ok: false, problem: 'gone' });
});

test('saved decks: delete, and undo puts the deck back in its place', () => {
  const decks = saveAll([{ name: 'One', id: 'a' }, { name: 'Two', id: 'b' }, { name: 'Three', id: 'c' }]);
  assert.deepEqual(decks.map(d => d.id), ['c', 'b', 'a']);
  const { decks: left, removed } = removeDeck(decks, 'b');
  assert.equal(removed.name, 'Two');
  assert.deepEqual(left.map(d => d.id), ['c', 'a']);
  assert.deepEqual(restoreDeck(left, removed).map(d => d.id), ['c', 'b', 'a']);
  assert.equal(restoreDeck(decks, removed), decks, 'already there: nothing changes');
  // Its name was taken while it was gone.
  const taken = saveDeck(left, { kind: 'new' }, fields({ name: 'two' }), when('2026-12-04T09:00:00.000Z', 'n')).decks;
  const back = restoreDeck(taken, removed);
  assert.equal(back.find(d => d.id === 'b').name, 'Two 2');
  assert.deepEqual(removeDeck(decks, 'zz'), { decks, removed: null });
});

// ---------- one pasted list ----------

test('saved decks: card counts of a paste', () => {
  const ninetyNine = Array.from({ length: 33 }, (_, i) => `3 Card ${i}`).join('\n');
  assert.deepEqual(deckFacts(`Commander\n1 Krenko, Mob Boss\n\n${ninetyNine}\n`), { cards: 100, main: 99, commanders: 1, side: 0, hasMain: true });
  assert.deepEqual(deckFacts(`1 Krenko, Mob Boss\n${ninetyNine}`), { cards: 100, main: 100, commanders: 0, side: 0, hasMain: true }, 'commander inside the list');
  assert.deepEqual(deckFacts(`1 Krenko, Mob Boss\n${ninetyNine}\n\nSideboard\n1 Chaos Warp\n2 Lightning Bolt`).cards, 100, 'the sideboard is left out');
  assert.equal(deckFacts(`1 Krenko, Mob Boss\n${ninetyNine}\n\nSideboard\n1 Chaos Warp\n2 Lightning Bolt`).side, 3);
  assert.deepEqual(deckFacts(''), { cards: 0, main: 0, commanders: 0, side: 0, hasMain: false });
  assert.deepEqual(deckFacts('Commander\n1 Krenko, Mob Boss'), { cards: 1, main: 0, commanders: 1, side: 0, hasMain: false });
});

test('saved decks: a deck has changes when its list or search is not what is on the page', () => {
  const [deck] = saveAll([{ name: 'One' }]);
  const now = { text: deck.text, slug: deck.slug, bracket: deck.bracket, budget: deck.budget };
  assert.equal(isDirty(deck, now), false);
  assert.equal(isDirty(deck, { ...now, text: deck.text + '1 Chaos Warp\n' }), true);
  assert.equal(isDirty(deck, { ...now, slug: 'other' }), true);
  assert.equal(isDirty(deck, { ...now, bracket: 'cedh' }), true);
  assert.equal(isDirty(deck, { ...now, budget: 'budget' }), true);
});

test('saved decks: a price is set on one deck without moving it', () => {
  const decks = saveAll([{ name: 'One', id: 'a' }, { name: 'Two', id: 'b' }]);
  const priced = setPrice(decks, 'a', { usd: 88.4, at: '2026-12-04T09:00:00.000Z', missing: 0 });
  assert.deepEqual(priced.find(d => d.id === 'a').priced, { usd: 88.4, at: '2026-12-04T09:00:00.000Z', missing: 0 });
  assert.equal(priced.find(d => d.id === 'b').priced, null);
  assert.deepEqual(priced.map(d => [d.id, d.saved]), decks.map(d => [d.id, d.saved]));
  assert.equal(setPrice(priced, 'a', null).find(d => d.id === 'a').priced, null);
  assert.equal(setPrice(priced, 'a', { usd: NaN }).find(d => d.id === 'a').priced, null);
});

// ---------- dates ----------

test('saved decks: the day a deck was saved, in words', () => {
  const now = new Date(2026, 11, 4, 15, 0);   // 4 Dec 2026, 3 PM on this machine's clock
  assert.equal(savedDay(new Date(2026, 11, 4, 0, 5).toISOString(), now), 'today');
  assert.equal(savedDay(new Date(2026, 11, 3, 23, 59).toISOString(), now), 'yesterday');
  assert.equal(savedDay(new Date(2026, 11, 2, 12).toISOString(), now), '2 Dec');
  assert.equal(savedDay(new Date(2026, 0, 9, 12).toISOString(), now), '9 Jan');
  assert.equal(savedDay(new Date(2025, 11, 2, 12).toISOString(), now), '2 Dec 2025');
  assert.equal(savedDay('not a date', now), '');
  assert.equal(savedDay('', now), '');
  assert.equal(savedDay(undefined, now), '');
  assert.equal(savedDay(new Date(0).toISOString(), now), '', 'time 0 means "not known"');
});

test('saved decks: a deck keeps the direction it was saved at', () => {
  const s = storage();
  let r = saveDeck([], { kind: 'new' }, fields({ name: 'Equipment core', theme: 'equipment', themeName: '  Equipment ' }), when('2026-12-08T05:00:00Z', 'a1'));
  assert.equal(r.deck.theme, 'equipment');
  assert.equal(r.deck.themeName, 'Equipment');
  r = saveDeck(r.decks, { kind: 'new' }, fields({ name: 'All decks list', theme: '', themeName: 'Equipment' }), when('2026-12-08T05:01:00Z', 'a2'));
  assert.equal(r.deck.theme, '', 'all decks is kept as all decks');
  assert.equal(r.deck.themeName, '', 'no name without a direction');
  writeDecks(s, r.decks);
  const back = readDecks(s).decks;
  assert.deepEqual(back.map(d => [d.name, d.theme, d.themeName]), [['All decks list', '', ''], ['Equipment core', 'equipment', 'Equipment']]);
});

test('saved decks: an old deck or a bad direction reads as "not known"', () => {
  const old = { id: 'old1', name: 'Old deck', text: KRENKO, slug: 'krenko-mob-boss', saved: '2026-12-01T00:00:00Z' };
  const odd = { ...old, id: 'odd1', name: 'Odd', theme: 'Equipment/<b>', themeName: 'x' };
  const tag = { ...old, id: 'tag1', name: 'Tag', theme: 'equipment', themeName: '<img src=x>Equipment' };
  const num = { ...old, id: 'num1', name: 'Num', theme: 7 };
  const s = storage({ [STORE_KEY]: JSON.stringify({ v: VERSION, decks: [old, odd, num, tag] }) });
  const read = readDecks(s).decks;
  const t = read.find(d => d.id === 'tag1');
  assert.equal(t.themeName, 'img src=xEquipment', 'angle brackets are dropped from a stored name');
  for (const d of read.filter(x => x !== t)) {
    assert.equal(d.theme, null, d.name);
    assert.equal(d.themeName, '', d.name);
  }
});

test('saved decks: the direction\'s name for a line about the deck', () => {
  assert.equal(directionName({ theme: 'equipment', themeName: 'Equipment' }), 'Equipment');
  assert.equal(directionName({ theme: 'plus-1-plus-1-counters', themeName: '+1/+1 Counters' }), '+1/+1 Counters');
  assert.equal(directionName({ theme: 'extra-combats', themeName: '' }), 'Extra Combats', 'falls back to the slug in words');
  assert.equal(directionName({ theme: '', themeName: '' }), 'All decks', 'saved at all decks');
  assert.equal(directionName({ theme: null }), '');
  assert.equal(directionName(null), '');
});

test('saved decks: another direction on the page is a change, unless the deck\'s direction is not known', () => {
  const [deck] = saveAll([{ name: 'One', theme: 'equipment', themeName: 'Equipment' }]);
  const now = { text: deck.text, slug: deck.slug, bracket: deck.bracket, budget: deck.budget, theme: 'equipment' };
  assert.equal(isDirty(deck, now), false);
  assert.equal(isDirty(deck, { ...now, theme: '' }), true, 'all decks on the page');
  assert.equal(isDirty(deck, { ...now, theme: 'dwarves' }), true);
  assert.equal(isDirty(deck, { ...now, theme: null }), false, 'nothing searched yet');
  const old = { ...deck, theme: null };
  assert.equal(isDirty(old, { ...now, theme: 'dwarves' }), false, 'an old deck keeps working as before');
  const all = { ...deck, theme: '' };
  assert.equal(isDirty(all, { ...now, theme: '' }), false);
  assert.equal(isDirty(all, now), true);
});
