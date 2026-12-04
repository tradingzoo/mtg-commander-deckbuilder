import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, KRENKO_DECK } from './fixtures.js';
import { rolesOf, primaryType, slugify, slugFromInput, partnerNames, filtersFromInput, parseDecklist, parseDeckSections, summarize, frontFace } from '../public/js/classify.js';
import { slim } from '../api/cards.js';

const asSlim = (c) => { const { expect, ...card } = c; return slim(card.card_faces ? (({ oracle_text, ...r }) => r)(card) : card); };

for (const c of CARDS) {
  test(`roles: ${c.name}`, () => {
    assert.deepEqual([...rolesOf(asSlim(c))].sort(), [...c.expect].sort());
  });
}

test('primary types', () => {
  assert.equal(primaryType('Artifact Creature — Golem'), 'Creature');
  assert.equal(primaryType('Artifact Land'), 'Land');
  assert.equal(primaryType('Legendary Planeswalker — Chandra'), 'Planeswalker');
  assert.equal(primaryType('Kindred Instant — Goblin'), 'Instant');
  assert.equal(primaryType('Sorcery // Land'), 'Sorcery');
  assert.equal(primaryType('Battle — Siege'), 'Battle');
  assert.equal(primaryType('Enchantment — Aura'), 'Enchantment');
  assert.equal(primaryType(''), 'Other');
});

test('slugs', () => {
  assert.equal(slugify("Atraxa, Praetors' Voice"), 'atraxa-praetors-voice');
  assert.equal(slugify('Krenko, Mob Boss'), 'krenko-mob-boss');
  assert.equal(slugify('Lim-Dûl the Necromancer'), 'lim-dul-the-necromancer');
  assert.equal(slugify('Esika, God of the Tree // The Prismatic Bridge'), 'esika-god-of-the-tree');
  assert.equal(slugify('  Edgar Markov  '), 'edgar-markov');
  assert.equal(slugFromInput('https://edhrec.com/commanders/krenko-mob-boss'), 'krenko-mob-boss');
  assert.equal(slugFromInput('https://edhrec.com/average-decks/krenko-mob-boss/core/budget'), 'krenko-mob-boss');
  assert.equal(slugFromInput('edhrec.com/commanders/tymna-the-weaver-kraum-ludevics-opus'), 'tymna-the-weaver-kraum-ludevics-opus');
});

test('EDHREC links: slug, bracket and budget', () => {
  const dain = 'https://edhrec.com/commanders/dain-of-the-ancient-halls/upgraded/decks';
  assert.equal(slugFromInput(dain), 'dain-of-the-ancient-halls');
  assert.deepEqual(filtersFromInput(dain), { bracket: 'upgraded', budget: '' });
  assert.equal(slugify('Dáin of the Ancient Halls'), 'dain-of-the-ancient-halls');
  assert.deepEqual(filtersFromInput('https://edhrec.com/average-decks/krenko-mob-boss/core/budget'), { bracket: 'core', budget: 'budget' });
  assert.deepEqual(filtersFromInput('edhrec.com/commanders/krenko-mob-boss/expensive'), { bracket: '', budget: 'expensive' });
  assert.deepEqual(filtersFromInput('Krenko, Mob Boss'), { bracket: '', budget: '' });
});

test('decklist parsing', () => {
  const list = parseDecklist(`Commander
1 Krenko, Mob Boss (FDN) 204 *F*

Deck
1x Sol Ring [CMM]
Arcane Signet
// Lands
30 Mountain
2 Mountain
1 Lightning Bolt #Removal
SIDEBOARD:
1 Fable of the Mirror-Breaker // Reflection of Kiki-Jiki (NEO) 141`);
  assert.deepEqual(list, [
    { qty: 1, name: 'Krenko, Mob Boss' }, { qty: 1, name: 'Sol Ring' }, { qty: 1, name: 'Arcane Signet' },
    { qty: 32, name: 'Mountain' }, { qty: 1, name: 'Lightning Bolt' },
    { qty: 1, name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki' },
  ]);
});

test('summary of the mock Krenko average deck', () => {
  const map = new Map();
  for (const c of CARDS) { const s = asSlim(c); map.set(s.name.toLowerCase(), s); map.set(frontFace(s.name).toLowerCase(), s); }
  const s = summarize(parseDecklist(KRENKO_DECK.join('\n')), map, 'Krenko, Mob Boss');
  assert.equal(s.total, 41);                 // commander excluded
  assert.equal(s.types.Land, 31);
  assert.equal(s.basics, 30);
  assert.equal(s.spells, 10);                // 41 cards - 31 lands
  assert.equal(s.nonbasics, 1);
  assert.equal(s.types.Creature, 2);          // Dockside, Chieftain
  assert.equal(s.types.Instant, 2);
  assert.equal(s.types.Sorcery, 2);
  assert.equal(s.types.Artifact, 3);
  assert.equal(s.types.Enchantment, 1);
  assert.equal(s.roles.Ramp, 5);              // Sol Ring, Signet, Dockside, Jeska's Will, Fable
  assert.equal(s.roles.Removal, 2);           // Bolt, Chaos Warp
  assert.equal(s.roles['Board wipes'], 1);
  assert.equal(s.roles['Card draw'], 3);      // Skullclamp, Jeska's Will, Fable
  assert.deepEqual(s.unknown, []);
  assert.equal(s.curve.reduce((a, b) => a + b, 0), 10);
  assert.equal(s.curve[7], 1);                // Blasphemous Act
});

test('unknown cards are counted as Other, not dropped', () => {
  const s = summarize([{ qty: 1, name: 'Made Up Card' }], new Map(), '');
  assert.equal(s.total, 1);
  assert.equal(s.types.Other, 1);
  assert.deepEqual(s.unknown, ['Made Up Card']);
});

// ---------- 4 Dec 2026 audit: paste formats, slugs, partner pairs ----------

test('slugs: punctuation never leaves a double dash', () => {
  assert.equal(slugify('Minsc & Boo, Timeless Heroes'), 'minsc-boo-timeless-heroes');
  assert.equal(slugify('Kongming, "Sleeping Dragon"'), 'kongming-sleeping-dragon');
  assert.equal(slugify('  Borrowing 100,000 Arrows '), 'borrowing-100000-arrows');
  assert.equal(slugify('Dáin of the Ancient Halls'), 'dain-of-the-ancient-halls');
  assert.equal(slugify('- & -'), '');
});

test('slugs: a partner pair typed with + or a single / goes to EDHREC in alphabetical order', () => {
  assert.equal(slugFromInput('Tymna the Weaver + Thrasios, Triton Hero'), 'thrasios-triton-hero-tymna-the-weaver');
  assert.equal(slugFromInput('Thrasios, Triton Hero+Tymna the Weaver'), 'thrasios-triton-hero-tymna-the-weaver');
  assert.equal(slugFromInput('Tymna the Weaver / Thrasios, Triton Hero'), 'thrasios-triton-hero-tymna-the-weaver');
  assert.deepEqual(partnerNames('Tymna the Weaver + Thrasios, Triton Hero'), ['Tymna the Weaver', 'Thrasios, Triton Hero']);
  // A two-faced card is still one commander, and a link is never split.
  assert.equal(slugFromInput('Esika, God of the Tree // The Prismatic Bridge'), 'esika-god-of-the-tree');
  assert.deepEqual(partnerNames('Esika, God of the Tree // The Prismatic Bridge'), []);
  assert.deepEqual(partnerNames('Krenko, Mob Boss'), []);
  assert.equal(slugFromInput('https://edhrec.com/commanders/thrasios-triton-hero-tymna-the-weaver'), 'thrasios-triton-hero-tymna-the-weaver');
});

test('decklist: Forge .dck file (metadata, [Commander], [Main], |SET|art)', () => {
  const text = '[metadata]\nName=Dain - Nov 22\n[Commander]\n1 Dáin of the Ancient Halls|LTC|1\n[Main]\n1 Sol Ring|CMM|1\n17 Mountain|LTR\n1 Arcane Signet\n[Sideboard]\n1 Xorn|AFR';
  assert.deepEqual(parseDeckSections(text), {
    commanders: [{ qty: 1, name: 'Dáin of the Ancient Halls' }],
    main: [{ qty: 1, name: 'Sol Ring' }, { qty: 17, name: 'Mountain' }, { qty: 1, name: 'Arcane Signet' }],
    side: [{ qty: 1, name: 'Xorn' }],
  });
  assert.deepEqual(parseDecklist(text).map(e => e.name), ['Dáin of the Ancient Halls', 'Sol Ring', 'Mountain', 'Arcane Signet', 'Xorn']);
});

test('decklist: Archidekt lines with set, number, foil mark, categories and colour tags in any order', () => {
  const text = [
    '1x Sol Ring (c21) 263 *F* [Artifact]',
    '1x Arcane Signet (cmm) 367 [Ramp{noDeck},Artifact] ^Have,#37d67a^',
    '1 Lightning Bolt (SLD) 1234★',
    '1 Chaos Warp (PLST) CMR-171',
    '2 Mountain (ltr) 268 #basic #land',
  ].join('\n');
  assert.deepEqual(parseDecklist(text), [
    { qty: 1, name: 'Sol Ring' }, { qty: 1, name: 'Arcane Signet' }, { qty: 1, name: 'Lightning Bolt' },
    { qty: 1, name: 'Chaos Warp' }, { qty: 2, name: 'Mountain' },
  ]);
});

test('decklist: Archidekt category headers are not cards, and end the commander block', () => {
  const text = 'Commander (1)\n1x Krenko, Mob Boss (dmr) 128\n\nRamp (2)\n1x Sol Ring (c21) 263\n1x Arcane Signet (cmm) 367\n\nMaybeboard (1)\n1x Skullclamp (cmm) 409';
  const d = parseDeckSections(text);
  assert.deepEqual(d.commanders.map(e => e.name), ['Krenko, Mob Boss']);
  assert.deepEqual(d.main.map(e => e.name), ['Sol Ring', 'Arcane Signet']);
  assert.deepEqual(d.side.map(e => e.name), ['Skullclamp']);
});

test('decklist: Arena export (About / Name line, Commander, Deck, Sideboard)', () => {
  const text = 'About\nName My Goblins\n\nCommander\n1 Krenko, Mob Boss (DMR) 128\n\nDeck\n1 Sol Ring (CMM) 410\n30 Mountain (LTR) 268\n\nSideboard\n1 Skullclamp (CMM) 409';
  const d = parseDeckSections(text);
  assert.deepEqual(d.commanders, [{ qty: 1, name: 'Krenko, Mob Boss' }]);
  assert.deepEqual(d.main, [{ qty: 1, name: 'Sol Ring' }, { qty: 30, name: 'Mountain' }]);
  assert.deepEqual(d.side, [{ qty: 1, name: 'Skullclamp' }]);
  assert.ok(!parseDecklist(text).some(e => /goblins|about/i.test(e.name)), 'the deck name line is not a card');
});

test('decklist: "SB:" lines are sideboard, "Card x2" is a quantity, a commander block ends at a blank line', () => {
  const d = parseDeckSections('Commander\n1 Krenko, Mob Boss\n\n1 Sol Ring\nLightning Bolt x2\nSB: 1 Chaos Warp\nSB: Skullclamp');
  assert.deepEqual(d.commanders, [{ qty: 1, name: 'Krenko, Mob Boss' }]);
  assert.deepEqual(d.main, [{ qty: 1, name: 'Sol Ring' }, { qty: 2, name: 'Lightning Bolt' }]);
  assert.deepEqual(d.side, [{ qty: 1, name: 'Chaos Warp' }, { qty: 1, name: 'Skullclamp' }]);
});

test('decklist: real card names with odd characters survive', () => {
  const names = ['Circle of Protection: Red', 'Who // What // When // Where // Why', '+2 Mace', '1996 World Champion',
    'Borrowing 100,000 Arrows', 'Kongming, "Sleeping Dragon"', 'Nameless Inversion', 'Fire // Ice', "Jeska's Will", 'Lim-Dûl\'s Vault', 'X', 'Ow'];
  assert.deepEqual(parseDecklist(names.map(n => `1 ${n}`).join('\n')).map(e => e.name), names);
  assert.deepEqual(parseDecklist(names.join('\n')).map(e => [e.qty, e.name]), names.map(n => [1, n]), 'with no quantity in front, too');
  assert.deepEqual(parseDecklist('30 Mountain\n1 Mountain'), [{ qty: 31, name: 'Mountain' }]);
});

test('summary: both partners are left out of the 99, whether named as a list or as EDHREC\'s "A // B"', () => {
  const cards = new Map(CARDS.map(c => [c.name.toLowerCase(), asSlim(c)]));
  const entries = parseDecklist('1 Thrasios, Triton Hero\n1 Tymna the Weaver\n1 Sol Ring\n1 Arcane Signet\n1 Command Tower\n30 Mountain');
  for (const who of [['Thrasios, Triton Hero', 'Tymna the Weaver'], 'Thrasios, Triton Hero // Tymna the Weaver']) {
    const s = summarize(entries, cards, who);
    assert.equal(s.total, 33, 'two commanders left out');
    assert.equal(s.types.Creature, 0);
    assert.equal(s.types.Land, 31);
  }
  assert.equal(summarize(entries, cards, 'Thrasios, Triton Hero').total, 34, 'one named, one left out');
  assert.equal(summarize(entries, cards, '').total, 35);
  // A second copy of the commander's name in the list still counts once.
  assert.equal(summarize(parseDecklist('2 Krenko, Mob Boss\n1 Sol Ring'), cards, 'Krenko, Mob Boss').total, 2);
});
