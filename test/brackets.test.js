import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BRACKETS, GAME_CHANGERS, GAME_CHANGER_CATEGORIES, FAST_MANA, bracketById, bracketByNumber, isGameChanger, isFastMana,
  gameChangerCategory, bracketFlags, bracketFloor, bracketSignals, twoCardCombos,
} from '../public/js/brackets.js';
import { BRACKETS as BRACKET_IDS, lookup } from '../public/js/classify.js';
import { slim } from '../api/cards.js';

// Real oracle text (Scryfall) and the bracket signals we expect.
const SIGNAL_CARDS = [
  { name: 'Armageddon', type_line: 'Sorcery', oracle_text: 'Destroy all lands.', mld: true },
  { name: 'Ravages of War', type_line: 'Sorcery', oracle_text: 'Destroy all lands.', mld: true },
  { name: 'Ruination', type_line: 'Sorcery', oracle_text: 'Destroy all nonbasic lands.', mld: true },
  { name: 'Jokulhaups', type_line: 'Sorcery', oracle_text: "Destroy all artifacts, creatures, and lands. They can't be regenerated.", mld: true },
  { name: 'Devastation', type_line: 'Sorcery', oracle_text: 'Destroy all creatures and lands.', mld: true },
  { name: 'Sunder', type_line: 'Instant', oracle_text: "Return all lands to their owners' hands.", mld: true },
  { name: 'Upheaval', type_line: 'Sorcery', oracle_text: "Return all permanents to their owners' hands.", mld: true },
  { name: 'Wildfire', type_line: 'Sorcery', oracle_text: 'Each player sacrifices four lands. Wildfire deals 4 damage to each creature.', mld: true },
  { name: 'Global Ruin', type_line: 'Sorcery', oracle_text: 'Each player chooses from the lands they control a land of each basic land type, then sacrifices the rest.', mld: true },
  { name: 'Winter Orb', type_line: 'Artifact', oracle_text: "As long as Winter Orb is untapped, players can't untap more than one land during their untap steps.", mld: true },
  { name: 'Static Orb', type_line: 'Artifact', oracle_text: "As long as Static Orb is untapped, players can't untap more than two permanents during their untap steps.", mld: true },
  { name: 'Back to Basics', type_line: 'Enchantment', oracle_text: "Nonbasic lands don't untap during their controllers' untap steps.", mld: true },
  { name: 'Rising Waters', type_line: 'Enchantment', oracle_text: "Lands don't untap during their controllers' untap steps.\nAt the beginning of each player's upkeep, that player untaps a land they control.", mld: true },
  { name: 'Blood Moon', type_line: 'Enchantment', oracle_text: 'Nonbasic lands are Mountains.', mld: true },
  { name: 'Harbinger of the Seas', type_line: 'Creature — Merfolk Wizard', oracle_text: 'Nonbasic lands are Islands.', mld: true },

  { name: 'Strip Mine', type_line: 'Land', oracle_text: '{T}: Add {C}.\n{T}, Sacrifice Strip Mine: Destroy target land.' },
  { name: 'Planar Cleansing', type_line: 'Sorcery', oracle_text: 'Destroy all nonland permanents.' },
  { name: 'Evacuation', type_line: 'Instant', oracle_text: "Return all creatures to their owners' hands." },
  { name: 'Wrath of God', type_line: 'Sorcery', oracle_text: "Destroy all creatures. They can't be regenerated." },
  { name: 'Mana Vault', type_line: 'Artifact', oracle_text: "Mana Vault doesn't untap during your untap step.\nAt the beginning of your upkeep, you may pay {4}. If you do, untap Mana Vault.\nAt the beginning of your draw step, if Mana Vault is tapped, it deals 1 damage to you.\n{T}: Add {C}{C}{C}.", gc: true, fast: true },
  { name: 'Harrow', type_line: 'Instant', oracle_text: 'As an additional cost to cast this spell, sacrifice a land.\nSearch your library for up to two basic land cards, put them onto the battlefield, then shuffle.' },

  { name: 'Time Warp', type_line: 'Sorcery', oracle_text: 'Target player takes an extra turn after this one.', turns: true },
  { name: 'Time Stretch', type_line: 'Sorcery', oracle_text: 'Target player takes two extra turns after this one.', turns: true },
  { name: 'Nexus of Fate', type_line: 'Instant', oracle_text: "Take an extra turn after this one.\nIf Nexus of Fate would be put into a graveyard from anywhere, reveal Nexus of Fate and shuffle it into its owner's library instead.", turns: true },
  { name: 'Stranglehold', type_line: 'Enchantment', oracle_text: "Your opponents can't search libraries.\nIf an opponent would begin an extra turn, that player skips that turn instead." },

  { name: 'Rhystic Study', type_line: 'Enchantment', oracle_text: 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', gc: true },
  { name: 'Tergrid, God of Fright', type_line: 'Legendary Creature — God', oracle_text: 'Menace\nWhenever an opponent sacrifices a nontoken permanent or discards a permanent card, you may put that card onto the battlefield under your control from their graveyard.', gc: true },
  { name: 'Food Chain', type_line: 'Enchantment', oracle_text: 'Exile a creature you control: Add X mana of any one color, where X is 1 plus the exiled creature\'s mana value. Spend this mana only to cast creature spells.' },
];

for (const c of SIGNAL_CARDS) {
  test(`bracket signals: ${c.name}`, () => {
    const f = bracketFlags(slim(c));
    assert.deepEqual(f, { gameChanger: !!c.gc, fastMana: !!c.fast, extraTurns: !!c.turns, massLandDenial: !!c.mld });
  });
}

test('bracket definitions: the 14 Dec 2026 rules, on the EDHREC bracket ids', () => {
  assert.deepEqual(BRACKETS.map(b => b.id), BRACKET_IDS.filter(Boolean));
  assert.deepEqual(BRACKETS.map(b => b.number), [1, 2, 3, 4, 5]);
  assert.deepEqual(BRACKETS.map(b => b.name), ['Exhibition', 'Battlecruiser', 'Clash', 'High-Power', 'Unlimited']);
  assert.deepEqual(BRACKETS.map(b => b.minTurns), [9, 8, 7, 5, 0]);
  assert.deepEqual(BRACKETS.map(b => b.limits.gameChangers), [0, 0, 3, 6, Infinity]);
  assert.deepEqual(BRACKETS.map(b => b.limits.fastMana), [0, 0, 0, 3, Infinity]);
  assert.deepEqual(BRACKETS.map(b => b.limits.extraTurns), ['one', 'one', 'one', 'any', 'any']);
  assert.deepEqual(BRACKETS.map(b => b.limits.massLandDenial), ['none', 'none', 'none', 'none', 'any']);
  assert.deepEqual(BRACKETS.map(b => b.limits.twoCardCombos), ['none', 'none', 'none', 'any', 'any']);
  assert.equal(bracketById('upgraded').number, 3);
  assert.equal(bracketByNumber(5).id, 'cedh');
  assert.equal(bracketById('nope'), null);
});

test('Game Changers list: 59 unique cards in 5 categories, current as of 14 Dec 2026', () => {
  assert.equal(GAME_CHANGERS.length, 59);
  assert.equal(new Set(GAME_CHANGERS).size, 59);
  assert.deepEqual(Object.keys(GAME_CHANGER_CATEGORIES), ['Disruption', 'Tutors', 'Resource Advantage', 'Permanent Fast Mana', 'Combo Pieces']);
  assert.deepEqual(Object.values(GAME_CHANGER_CATEGORIES).map(l => l.length), [17, 15, 11, 12, 4]);
  for (const n of ['Farewell', 'The One Ring', "Thassa's Oracle"]) assert.ok(isGameChanger(n), n);
  // added 14 Dec 2026 (Griselbrand and Sylvan Primordial on their unban)
  for (const n of ['Griselbrand', 'Sylvan Primordial', 'Entomb', 'Demonic Consultation', 'Tainted Pact', 'Mana Drain',
    'Mox Opal', 'Mox Amber', 'Gemstone Caverns', 'Displacer Kitten']) assert.ok(isGameChanger(n), n);
  // removed 14 Dec 2026, and in the Oct 2025 update
  for (const n of ['Biorhythm', 'Coalition Victory', 'Panoptic Mirror', 'Consecrated Sphinx',
    'Food Chain', 'Kinnan, Bonder Prodigy', 'Urza, Lord High Artificer', 'Deflecting Swat', 'Expropriate']) {
    assert.equal(isGameChanger(n), false, n);
  }
  assert.ok(isGameChanger('Gaea’s Cradle'), 'curly apostrophe');
  assert.ok(isGameChanger('demonic tutor'), 'case');
  assert.ok(isGameChanger("Tergrid, God of Fright // Tergrid's Lantern"), 'two-faced name');
});

test('fast mana: the Permanent Fast Mana Game Changers only', () => {
  assert.equal(FAST_MANA.length, 12);
  for (const n of ['Mana Vault', 'Chrome Mox', "Gaea's Cradle", 'Mox Opal', 'Ancient Tomb']) assert.ok(isFastMana(n), n);
  for (const n of ['Sol Ring', 'Mana Crypt', 'Jeweled Lotus', 'Demonic Tutor', 'Arcane Signet']) assert.equal(isFastMana(n), false, n);
  // Scryfall's flag still decides whether it is a Game Changer at all.
  assert.equal(isFastMana({ name: 'Mox Opal', game_changer: false }), false);
  assert.equal(isFastMana({ name: 'Mox Opal', game_changer: true }), true);
  assert.equal(gameChangerCategory('Rhystic Study'), 'Resource Advantage');
  assert.equal(gameChangerCategory('entomb'), 'Tutors');
  assert.equal(gameChangerCategory('Sol Ring'), null);
});

test("Scryfall's game_changer flag wins over the built-in list", () => {
  assert.equal(isGameChanger({ name: 'Rhystic Study', game_changer: false }), false);
  assert.equal(isGameChanger({ name: 'Some New Card', game_changer: true }), true);
  assert.equal(isGameChanger({ name: 'Rhystic Study' }), true);
  assert.deepEqual(slim({ name: 'X', type_line: 'Artifact', game_changer: true }).game_changer, true);
  assert.equal('game_changer' in slim({ name: 'X', type_line: 'Artifact' }), false);
});

test('bracket floor from card limits (14 Dec 2026)', () => {
  assert.deepEqual(bracketFloor({}), { bracket: 1, reasons: [] });
  assert.equal(bracketFloor({ extraTurns: 1 }).bracket, 1, 'one extra-turn card is fine everywhere');
  assert.equal(bracketFloor({ extraTurns: 2 }).bracket, 4);
  assert.equal(bracketFloor({ gameChangers: 1 }).bracket, 3);
  assert.equal(bracketFloor({ gameChangers: 3 }).bracket, 3);
  assert.equal(bracketFloor({ gameChangers: 4 }).bracket, 4);
  assert.equal(bracketFloor({ gameChangers: 6 }).bracket, 4);
  assert.equal(bracketFloor({ gameChangers: 7 }).bracket, 5);
  assert.equal(bracketFloor({ gameChangers: 1, fastMana: 1 }).bracket, 4, 'no fast-mana Game Changer in Bracket 3');
  assert.equal(bracketFloor({ gameChangers: 4, fastMana: 4 }).bracket, 5);
  assert.equal(bracketFloor({ twoCardCombos: 1 }).bracket, 4, 'no two-card combo in Brackets 1 to 3');
  assert.equal(bracketFloor({ massLandDenial: 1 }).bracket, 5, 'mass land denial only in Bracket 5');
  const r = bracketFloor({ gameChangers: 5, massLandDenial: 1 });
  assert.equal(r.bracket, 5);
  assert.equal(r.reasons.length, 2);
  assert.match(r.reasons[0].why, /5 Game Changers/);
  assert.match(bracketFloor({ twoCardCombos: 2 }).reasons[0].why, /^2 two-card combos/);
});

test("two-card combos: pairs found from each card's partners, once each", () => {
  const cards = [
    { name: "Thassa's Oracle", combo2: ['Demonic Consultation', 'Tainted Pact'] },
    { name: 'Demonic Consultation', combo2: ["Thassa's Oracle"] },
    { name: 'Exquisite Blood', combo2: ['Sanguine Bond'] },
    { name: 'Sol Ring' },
  ];
  assert.deepEqual(twoCardCombos(cards), [{ name: "Demonic Consultation + Thassa's Oracle", cards: ['Demonic Consultation', "Thassa's Oracle"] }]);
  assert.deepEqual(twoCardCombos([...cards, { name: 'Sanguine Bond', combo2: ['Exquisite Blood'] }]).map(c => c.name),
    ["Demonic Consultation + Thassa's Oracle", 'Exquisite Blood + Sanguine Bond']);
  // A two-faced card is found by its front face too.
  assert.equal(twoCardCombos([{ name: 'A', combo2: ['B'] }, { name: 'B // C' }]).length, 1);
  assert.deepEqual(twoCardCombos([]), []);
});

test('bracket signals for a whole deck (commander counts, duplicates once)', () => {
  const map = new Map(SIGNAL_CARDS.map(c => [c.name.toLowerCase(), slim(c)]));
  const entries = [
    { qty: 1, name: 'Tergrid, God of Fright' }, { qty: 1, name: 'Rhystic Study' }, { qty: 1, name: 'Time Warp' },
    { qty: 1, name: 'Armageddon' }, { qty: 1, name: 'Wrath of God' }, { qty: 1, name: 'Unknown Card' },
    { qty: 1, name: 'rhystic study' },
  ];
  const s = bracketSignals(entries, map, lookup);
  assert.deepEqual(s.counts, { gameChangers: 2, fastMana: 0, twoCardCombos: 0, extraTurns: 1, massLandDenial: 1 });
  assert.deepEqual(s.lists['Game Changers'].map(x => x.name), ['Tergrid, God of Fright', 'Rhystic Study']);
  assert.equal(s.floor.bracket, 5);
});

test('bracket signals: fast mana and a two-card combo put a 1-Game-Changer list at Bracket 4', () => {
  const map = new Map([
    ['mana vault', { ...slim(SIGNAL_CARDS.find(c => c.name === 'Mana Vault')), game_changer: true }],
    ['dramatic reversal', { name: 'Dramatic Reversal', type_line: 'Instant', oracle_text: 'Untap all nonland permanents you control.', combo2: ['Isochron Scepter'] }],
    ['isochron scepter', { name: 'Isochron Scepter', type_line: 'Artifact', oracle_text: 'Imprint', combo2: ['Dramatic Reversal'] }],
  ]);
  const s = bracketSignals([{ qty: 1, name: 'Mana Vault' }, { qty: 1, name: 'Dramatic Reversal' }, { qty: 1, name: 'Isochron Scepter' }], map, lookup);
  assert.deepEqual(s.counts, { gameChangers: 1, fastMana: 1, twoCardCombos: 1, extraTurns: 0, massLandDenial: 0 });
  assert.deepEqual(s.lists['Two-card combos'], [{ qty: 1, name: 'Dramatic Reversal + Isochron Scepter' }]);
  assert.deepEqual(s.lists['Fast mana'], [{ qty: 1, name: 'Mana Vault' }]);
  assert.equal(s.floor.bracket, 4);
  // Without one half of the combo, and without the Vault: Bracket 1.
  assert.equal(bracketSignals([{ qty: 1, name: 'Dramatic Reversal' }], map, lookup).floor.bracket, 1);
});
