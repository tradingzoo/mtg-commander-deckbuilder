import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themeFromInput, shifts, definingCards, gems, gemSource, interactiveTags, GEM_MIN_SAMPLE } from '../public/js/directions.js';
import { INTERACTIVE_CARDS, EXPECTED_TAGS } from './directions-fixtures.js';

test('directions: theme from an EDHREC link', () => {
  assert.equal(themeFromInput('https://edhrec.com/commanders/dain-of-the-ancient-halls/equipment'), 'equipment');
  assert.equal(themeFromInput('https://edhrec.com/commanders/dain-of-the-ancient-halls/upgraded/equipment'), 'equipment');
  assert.equal(themeFromInput('edhrec.com/average-decks/dain-of-the-ancient-halls/upgraded/extra-combats/budget'), 'extra-combats');
  assert.equal(themeFromInput('https://edhrec.com/commanders/dain-of-the-ancient-halls/upgraded'), '');
  assert.equal(themeFromInput('https://edhrec.com/commanders/dain-of-the-ancient-halls/decks'), '');
  assert.equal(themeFromInput('https://edhrec.com/commanders/krenko-mob-boss/expensive'), '');
  assert.equal(themeFromInput('Dáin of the Ancient Halls'), '');
  assert.equal(themeFromInput(''), '');
});

test('directions: shifts keep moves of 2+ cards (0.25 mana value), biggest first', () => {
  const out = shifts([
    { label: 'Artifacts', a: 14, b: 20 }, { label: 'Creatures', a: 30, b: 27 }, { label: 'Lands', a: 36, b: 35 },
    { label: 'Average mana value', a: 3.1, b: 3.4, mv: true }, { label: 'Ramp', a: 10, b: 10.2 },
    { label: 'Broken', a: NaN, b: 4 },
  ]);
  assert.deepEqual(out.map(r => [r.label, r.d]), [['Artifacts', 6], ['Creatures', -3], ['Average mana value', 0.2999999999999998]]);
  assert.equal(shifts([{ label: 'Average mana value', a: 3, b: 3.2, mv: true }]).length, 0);
});

test('directions: defining cards lead with what shows up most times more often, not with staples', () => {
  const all = [{ name: 'Staple', decks: 65, of: 100 }, { name: 'Niche', decks: 10, of: 100 }, { name: 'Low', decks: 30, of: 100 },
    { name: 'Small', decks: 1, of: 100 }, { name: 'Flat', decks: 52, of: 100 }];
  const theme = [
    { name: 'Staple', decks: 8, of: 10 },   // 80% vs 65%: 1.2 times
    { name: 'Niche', decks: 4, of: 10 },    // 40% vs 10%: 4 times
    { name: 'Low', decks: 2, of: 10 },      // under 25% of the direction: out
    { name: 'Missing', decks: 3, of: 10 },  // not on the all-decks list: at least 3 of the 100 decks
    { name: 'Flat', decks: 6, of: 10 },     // 60% vs 52%: under 10 points, out
    { name: 'Cmd', decks: 10, of: 10 },
  ];
  const out = definingCards(theme, all, { exclude: ['Cmd'], allDecks: 100 });
  assert.deepEqual(out.map(c => c.name), ['Missing', 'Niche', 'Staple']);
  assert.equal(out[0].atLeast, true);
  assert.equal(out[0].everywhere, 0.03, 'a missing card shows its lower bound, never the list floor');
  assert.equal(out[1].atLeast, false);
  assert.equal(Math.round(out[1].here * 100), 40);
  assert.deepEqual(definingCards(null, all), []);
});

test('directions: real case, Hellkite Charger in 4 of 13 Extra Combats decks of 201 (Dáin, Bracket 3)', () => {
  const out = definingCards([{ name: 'Hellkite Charger', decks: 4, of: 13 }], [{ name: 'Sol Ring', decks: 190, of: 201 }], { allDecks: 201 });
  assert.equal(out.length, 1);
  assert.equal(Math.round(out[0].everywhere * 1000) / 10, 2, 'at least 2% of all decks, not "under 1%"');
  assert.equal(out[0].atLeast, true);
});

test('directions: gems are lesser-played but tied to the commander, never sorted by play count', () => {
  const cards = [
    { name: 'Popular', decks: 80, of: 100, synergy: 0.5, lift: 3 },      // 80%: out
    { name: 'Edge', decks: 15, of: 100, synergy: 0.2, lift: 2 },         // exactly 15%: out
    { name: 'Gem low play', decks: 3, of: 100, synergy: 0.2, lift: 5 },
    { name: 'Gem more play', decks: 14, of: 100, synergy: 0.1, lift: 2 },
    { name: 'Tie lift wins', decks: 5, of: 100, synergy: 0.1, lift: 4 },
    { name: 'No synergy', decks: 5, of: 100, synergy: 0.02, lift: 9 },   // under +3%: out
    { name: 'Too few', decks: 2, of: 100, synergy: 0.4, lift: 9 },       // under 3 decks: out
    { name: 'Mountain', decks: 5, of: 100, synergy: 0.3 },               // basic: out
    { name: 'Krenko, Mob Boss', decks: 5, of: 100, synergy: 0.3 },       // commander: out
    { name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', decks: 5, of: 100, synergy: 0.05 },
  ];
  const out = gems(cards, { exclude: ['Krenko, Mob Boss'] });
  assert.deepEqual(out.map(c => c.name), ['Gem low play', 'Tie lift wins', 'Gem more play', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki']);
  assert.equal(out[0].share, 0.03);
  assert.deepEqual(gems(cards, { exclude: ['Fable of the Mirror-Breaker'] }).map(c => c.name).includes('Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'), false);
  assert.deepEqual(gems(null), []);
});

test('directions: small directions take their gems from all decks', () => {
  const themeCards = [{ name: 'T' }], allCards = [{ name: 'A' }];
  assert.deepEqual(gemSource({ theme: '', themeDecks: 0, themeCards, allCards }), { cards: allCards, fromAll: false });
  assert.deepEqual(gemSource({ theme: 'equipment', themeDecks: GEM_MIN_SAMPLE, themeCards, allCards }), { cards: themeCards, fromAll: false });
  assert.deepEqual(gemSource({ theme: 'dwarves', themeDecks: 16, themeCards, allCards }), { cards: allCards, fromAll: true });
});

test('directions: interactive tags from real oracle text', () => {
  assert.ok(INTERACTIVE_CARDS.length >= 18);
  for (const card of INTERACTIVE_CARDS) {
    assert.deepEqual(interactiveTags(card), EXPECTED_TAGS[card.name] || [], card.name);
  }
  assert.deepEqual(interactiveTags(null), []);
  assert.deepEqual(interactiveTags({ name: 'X', type_line: 'Instant' }), []);
});

test('directions: the word a direction is about, and cards that print it', async () => {
  const { themeWord, mentions } = await import('../public/js/directions.js');
  assert.equal(themeWord('Equipment'), 'equipment');
  assert.equal(themeWord('Dwarves'), 'dwarf');
  assert.equal(themeWord('Extra Combats'), 'extra combat');
  assert.equal(themeWord('+1/+1 Counters'), '+1/+1 counter');
  assert.equal(themeWord('Tokens'), 'token');
  assert.equal(themeWord('Legends'), 'legendary');
  assert.equal(themeWord('Aggro'), '');
  assert.equal(themeWord('Go Wide'), '');
  assert.equal(themeWord(''), '');
  assert.ok(mentions({ type_line: 'Artifact — Equipment', oracle_text: 'Equipped creature gets +2/+0.' }, 'equipment'));
  assert.ok(mentions({ type_line: 'Creature — Dwarf Warrior', oracle_text: '' }, 'dwarf'));
  assert.ok(mentions({ type_line: 'Instant', oracle_text: 'Create two Treasure tokens.' }, 'treasure'));
  assert.ok(mentions({ type_line: 'Sorcery', oracle_text: 'Put a +1/+1 counter on each creature you control.' }, '+1/+1 counter'));
  assert.ok(mentions({ type_line: 'Legendary Creature — Dwarf Noble', oracle_text: '' }, 'legendary'));
  assert.ok(!mentions({ type_line: 'Creature — Human', oracle_text: 'Equipped creature has first strike.' }, 'equipment'));
  assert.ok(!mentions({ type_line: 'Creature — Dwarf', oracle_text: 'Other Dwarven creatures get +1/+1.' }, 'elf'));
  assert.ok(!mentions(null, 'dwarf'));
  assert.ok(!mentions({ type_line: 'Creature' }, ''));
});
