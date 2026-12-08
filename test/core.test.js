import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCore, isFastMana, isProtection, protectsWho, splitBasics, moxgateText, moxfieldText, compareLists, playable, pctText, points, isBasic } from '../public/js/core.js';
import { summarize, lookup, frontFace } from '../public/js/classify.js';

// ---------- a fixed card pool ----------
// Made-up cards whose rules text gives one clear role each, plus real cards with their real Scryfall text.
const C = new Map();
const put = (c) => { C.set(c.name.toLowerCase(), { color_identity: [], legal: 'legal', cmc: 2, ...c }); return c.name; };
const REAL = [
  { name: 'Sol Ring', type_line: 'Artifact', oracle_text: '{T}: Add {C}{C}.', cmc: 1 },
  { name: 'Swords to Plowshares', type_line: 'Instant', oracle_text: 'Exile target creature. Its controller gains life equal to its power.', color_identity: ['W'], cmc: 1 },
  { name: 'Wrath of God', type_line: 'Sorcery', oracle_text: "Destroy all creatures. They can't be regenerated.", color_identity: ['W'], cmc: 4 },
  // Banned in Commander since 23 Sep 2024.
  { name: 'Dockside Extortionist', type_line: 'Creature — Goblin Pirate', oracle_text: 'When this creature enters, create X Treasure tokens, where X is the number of artifacts and enchantments your opponents control.', color_identity: ['R'], legal: 'banned', cmc: 2 },
  { name: 'Counterspell', type_line: 'Instant', oracle_text: 'Counter target spell.', color_identity: ['U'], cmc: 2 },
  { name: 'Mjölnir, Storm Hammer', type_line: 'Legendary Artifact — Equipment', oracle_text: 'When Mjölnir enters, attach it to target legendary creature you control.\nWhenever equipped creature attacks, tap target creature defending player controls and put a stun counter on it. Then Mjölnir deals damage to each opponent equal to the number of tapped creatures that opponent controls.\nEquip {4}', cmc: 4 },
  { name: 'Clifftop Retreat', type_line: 'Land', oracle_text: 'This land enters tapped unless you control a Mountain or a Plains.\n{T}: Add {R} or {W}.', color_identity: ['R', 'W'], cmc: 0 },
  { name: 'Mountain', type_line: 'Basic Land — Mountain', oracle_text: '({T}: Add {R}.)', color_identity: ['R'], cmc: 0 },
  { name: 'Plains', type_line: 'Basic Land — Plains', oracle_text: '({T}: Add {W}.)', color_identity: ['W'], cmc: 0 },
  { name: 'Dáin of the Ancient Halls', type_line: 'Legendary Creature — Dwarf Noble', oracle_text: 'Myriad', color_identity: ['R', 'W'], cmc: 4 },
];
REAL.forEach(put);
const KINDS = {
  ramp: { type_line: 'Artifact', oracle_text: '{T}: Add {R}.' },
  draw: { type_line: 'Sorcery', oracle_text: 'Draw two cards.' },
  kill: { type_line: 'Instant', oracle_text: 'Destroy target creature.' },
  wipe: { type_line: 'Sorcery', oracle_text: 'Destroy all creatures.' },
  dwarf: { type_line: 'Creature — Dwarf', oracle_text: 'Haste' },
  aura: { type_line: 'Enchantment', oracle_text: 'Creatures you control get +1/+0.' },
  land: { type_line: 'Land', oracle_text: '{T}: Add {R} or {W}.' },
};
// n cards of a kind, share and synergy falling with the number.
function make(kind, n, colour = ['R']) {
  return Array.from({ length: n }, (_, i) => put({ name: `${kind} ${i + 1}`, ...KINDS[kind], color_identity: colour }))
    .map((name, i) => ({ name, decks: Math.max(1, 80 - i * 4), of: 200, synergy: Math.round((0.3 - i * 0.02) * 1000) / 1000 }));
}
const POOL = [
  ...make('ramp', 14), ...make('draw', 12), ...make('kill', 12), ...make('wipe', 4), ...make('dwarf', 40), ...make('aura', 30), ...make('land', 16, ['R', 'W']),
  { name: 'Sol Ring', decks: 190, of: 200, synergy: 0.01 }, { name: 'Swords to Plowshares', decks: 150, of: 200, synergy: 0.02 },
  { name: 'Dockside Extortionist', decks: 30, of: 200, synergy: 0.2 }, { name: 'Clifftop Retreat', decks: 160, of: 200, synergy: 0.05 },
];
const card = (n) => lookup(C, n);
const AVG = [{ qty: 10, name: 'Mountain' }, { qty: 14, name: 'Plains' }, { qty: 1, name: 'Clifftop Retreat' }, { qty: 1, name: 'land 3' }];
const TARGETS = { lands: 36, nonbasics: 12, creatures: 28, roles: { Ramp: 10, 'Card draw': 9, Removal: 8, 'Board wipes': 2 } };
const base = {
  commanders: ['Dáin of the Ancient Halls'], colours: ['R', 'W'], size: 99, card, targets: TARGETS, avgEntries: AVG,
  pool: POOL, allPool: [], where: 'Equipment decks', allWhere: 'Bracket 3 decks', dirLabel: 'Equipment', short: 'Dáin', colourWord: 'R/W',
};
const count = (core) => summarize(core.cards.map(c => ({ qty: c.qty, name: c.name })), C);

test('core: 99 cards that meet the direction\'s numbers, counted the same way the page counts', () => {
  const core = buildCore({ ...base, loved: ['Mjölnir, Storm Hammer'], gems: ['dwarf 10'], defining: [{ name: 'aura 20', here: 0.4, everywhere: 0.1, atLeast: false }] });
  const s = count(core);
  assert.equal(core.total, 99);
  assert.equal(s.total, 99);
  assert.equal(s.types.Land, 36);
  assert.equal(s.nonbasics, 12);
  assert.equal(s.basics, 24);
  for (const [r, want] of Object.entries(TARGETS.roles)) assert.ok(s.roles[r] >= want, `${r}: ${s.roles[r]} of ${want}`);
  assert.ok(s.types.Creature >= 28);
  // No duplicates but basics, never the commander, nothing banned or off-colour.
  const names = core.cards.filter(c => !isBasic(c.name)).map(c => c.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(core.cards.every(c => c.qty === 1 || isBasic(c.name)));
  assert.ok(!names.includes('Dáin of the Ancient Halls'));
  assert.ok(!names.includes('Dockside Extortionist'));
  assert.ok(core.cards.every(c => playable(card(c.name), ['R', 'W'])));
  // Your picks first, each with its reason.
  assert.deepEqual(core.cards.slice(0, 2).map(c => [c.name, c.group]), [['Mjölnir, Storm Hammer', 'Your picks'], ['dwarf 10', 'Your picks']]);
  assert.match(core.cards[0].reason, /^You love it$/);
  assert.equal(core.cards[1].reason, 'Hidden gem you picked · in 22% of Equipment decks, +12 points vs other R/W decks');
  assert.equal(core.cards.find(c => c.name === 'aura 20').reason, 'Defines Equipment: in 40% of these decks, 10% of Bracket 3 decks');
  assert.ok(core.cards.every(c => c.reason && c.reason.length > 8), 'every card has a reason');
  assert.deepEqual(core.notes, []);
});

test('core: every number in a reason is the pool\'s own number', () => {
  const core = buildCore({ ...base, loved: [], gems: [], defining: [] });
  let checked = 0;
  for (const c of core.cards) {
    const m = c.reason.match(/in ([\d.]+%|under 1%) of Equipment decks, ([+−]?\d+) points/);
    if (!m) continue;
    const s = POOL.find(p => p.name === c.name);
    assert.equal(m[1], pctText(s.decks / s.of), c.name);
    assert.equal(m[2], points(s.synergy), c.name);
    checked += 1;
  }
  assert.ok(checked > 50, `checked ${checked}`);
  // Role cards name their role; the best fit comes first (synergy, then share), never the most played alone.
  const ramp = core.cards.filter(c => c.group === 'Ramp').map(c => c.name);
  assert.equal(ramp[0], 'ramp 1');
  assert.ok(!ramp.includes('Sol Ring') || ramp.indexOf('Sol Ring') > 0);
});

test('core: partners leave 98 slots; a short pool says what is short and pads with basics, never made-up cards', () => {
  const partners = buildCore({ ...base, commanders: ['Dáin of the Ancient Halls', 'Sol Ring'], size: 98, loved: [], gems: [], defining: [] });
  assert.equal(partners.total, 98);
  assert.ok(!partners.cards.some(c => c.name === 'Sol Ring'));

  const tiny = POOL.filter(p => /^(ramp [1-3]|kill 1|dwarf [1-5])$/.test(p.name));
  const core = buildCore({ ...base, pool: tiny, loved: [], gems: [], defining: [] });
  assert.equal(core.total, 99);
  assert.ok(core.cards.every(c => C.has(c.name.toLowerCase())), 'only real cards from the lists');
  assert.ok(core.notes.some(n => /^Ramp: 3 of the 10 the average Equipment deck runs; EDHREC lists no more ramp/.test(n)), core.notes.join(' | '));
  assert.ok(core.notes.some(n => /^Board wipes: 0 of the 2/.test(n)));
  const extra = core.notes.find(n => /extra basic lands/.test(n));
  assert.match(extra, /^\d+ extra basic lands: EDHREC's card lists for Dáin ran out before 99 cards\.$/);
  // The all-decks pool is used before any padding.
  const withAll = buildCore({ ...base, pool: tiny, allPool: POOL, loved: [], gems: [], defining: [] });
  assert.ok(!withAll.notes.some(n => /extra basic/.test(n)));
  assert.match(withAll.cards.find(c => c.name === 'ramp 4').reason, /of Bracket 3 decks/);
  // A small direction's gems are told with all decks' numbers, the ones the gem list used.
  const small = buildCore({ ...base, pool: tiny, allPool: POOL, gems: ['dwarf 2'], gemsFromAll: true, loved: [], defining: [] });
  assert.match(small.cards.find(c => c.name === 'dwarf 2').reason, /^Hidden gem you picked · in 38% of Bracket 3 decks/);
});

test('core: banned, off-colour and unknown picks are named, and too many picks say which gave way', () => {
  const core = buildCore({ ...base, loved: ['Counterspell', 'Dockside Extortionist', 'Nope Not A Card'], gems: [], defining: [] });
  assert.deepEqual(core.notes.slice(0, 1), ["Left out: Counterspell (outside Dáin's colours), Dockside Extortionist (not legal in Commander), Nope Not A Card (not found on Scryfall)."]);
  const many = buildCore({ ...base, targets: { ...TARGETS, lands: 95 }, loved: ['aura 1', 'aura 2'], gems: ['aura 3'], defining: [{ name: 'aura 4', here: 0.5, everywhere: 0.1 }, { name: 'aura 5', here: 0.5, everywhere: 0.1 }] });
  assert.equal(many.total, 99);
  assert.match(many.notes[0], /^Your picks and the key cards take more than the 4 spell slots, so 1 left out: aura 5\.$/);
});

test('core: basics split like the average deck, and Moxgate / Moxfield text', () => {
  assert.deepEqual(splitBasics(22, AVG), [{ name: 'Mountain', qty: 9 }, { name: 'Plains', qty: 13 }]);
  assert.deepEqual(splitBasics(5, [], ['R', 'W']), [{ name: 'Mountain', qty: 3 }, { name: 'Plains', qty: 2 }]);
  assert.deepEqual(splitBasics(3, [], []), [{ name: 'Wastes', qty: 3 }]);
  const core = { cards: [{ name: 'Sol Ring', qty: 1 }, { name: 'Bloodline Keeper // Lord of Lineage', qty: 1 }, { name: 'Mountain', qty: 12 }] };
  assert.equal(moxgateText(core, ['Dáin of the Ancient Halls']), 'Commander\n1 Dáin of the Ancient Halls\n\nDeck\n1 Sol Ring\n1 Bloodline Keeper\n12 Mountain');
  assert.equal(moxfieldText(core, ['Dáin of the Ancient Halls']), '1 Dáin of the Ancient Halls\n1 Sol Ring\n1 Bloodline Keeper\n12 Mountain');
});

test('core: compare with your deck counts basics by number and names by front face', () => {
  const core = [{ name: 'Sol Ring', qty: 1 }, { name: 'Mountain', qty: 12 }, { name: 'Bloodline Keeper', qty: 1 }];
  const mine = [{ name: 'Mountain', qty: 9 }, { name: 'Mountain', qty: 1 }, { name: 'Bloodline Keeper // Lord of Lineage', qty: 1 }, { name: 'Arcane Signet', qty: 1 }];
  assert.deepEqual(compareLists(core, mine), { onlyCore: [{ name: 'Mountain', qty: 2 }, { name: 'Sol Ring', qty: 1 }], onlyMine: [{ name: 'Arcane Signet', qty: 1 }] });
});

test('core: small helpers', () => {
  assert.equal(pctText(0.149), '14.9%');
  assert.equal(pctText(0.14996), '14.9%');
  assert.equal(pctText(0.004), 'under 1%');
  assert.equal(pctText(0.62), '62%');
  assert.equal(points(0.12), '+12');
  assert.equal(points(-0.031), '−3');
  assert.equal(points(0), '0');
  assert.equal(playable({ color_identity: ['R'], legal: 'banned' }, ['R']), false);
  assert.equal(playable({ color_identity: ['R'] }, ['R', 'W']), true);   // cached data without the field
  assert.equal(playable(null, ['R']), false);
  assert.equal(frontFace('Bloodline Keeper // Lord of Lineage'), 'Bloodline Keeper');
});

test('core: the loved cards\' links go in with their reasons; thin key cards and tiny samples are handled', () => {
  const links = [
    { name: 'kill 11', reason: 'Completes a combo with Mjölnir: Infinite damage (Commander Spellbook)' },
    { name: 'dwarf 39', reason: 'Goes with Mjölnir: A Dwarf for Dáin, played with it 3.1× as often as usual on EDHREC' },
    { name: 'Counterspell', reason: 'Goes with Mjölnir: off colour, never added' },
  ];
  const core = buildCore({ ...base, loved: ['Mjölnir, Storm Hammer'], lovedWhy: { 'Mjölnir, Storm Hammer': 'Mjölnir triggers when it attacks.' }, gems: [], links,
    defining: [{ name: 'aura 25', here: 0.5, everywhere: 0.004, atLeast: true, decks: 2 }, { name: 'aura 26', here: 0.5, everywhere: 0.004, atLeast: true, decks: 4 }],
    sampleNote: 'Only 7 Treasure decks: rough.' });
  assert.equal(core.total, 99);
  assert.equal(core.cards[0].reason, 'You love it · Mjölnir triggers when it attacks.');
  const goes = core.cards.filter(c => c.group === 'Goes with your cards');
  assert.deepEqual(goes.map(c => c.name), ['kill 11', 'dwarf 39']);
  assert.match(goes[1].reason, /^Goes with Mjölnir: /);
  assert.ok(!core.cards.some(c => c.name === 'Counterspell'));
  // A key card in under 3 decks stays out; a lower bound under 1% is never printed as "at least 0%".
  assert.ok(!core.cards.some(c => c.name === 'aura 25'));
  assert.equal(core.cards.find(c => c.name === 'aura 26').reason, "Defines Equipment: in 50% of these decks (4), not in EDHREC's list for Bracket 3 decks");
  assert.equal(core.notes[0], 'Only 7 Treasure decks: rough.');
});

test('core: once the creature number is met the rest are non-creatures; going over says why', () => {
  const core = buildCore({ ...base, loved: [], gems: [], defining: [] });
  const s = count(core);
  assert.equal(s.types.Creature, 28);
  // Ramp creatures push the count over: the note says so.
  const rampers = Array.from({ length: 12 }, (_, i) => put({ name: `ramp dwarf ${i + 1}`, type_line: 'Creature — Dwarf', oracle_text: '{T}: Add {R}.', color_identity: ['R'] }))
    .map((name, i) => ({ name, decks: 90, of: 200, synergy: 0.5 - i * 0.01 }));
  const over = buildCore({ ...base, pool: [...rampers, ...POOL], targets: { ...TARGETS, creatures: 5 }, loved: [], gems: [], defining: [] });
  const n = count(over).types.Creature;
  assert.ok(n > 7);
  assert.ok(over.notes.includes(`Creatures: ${n}, more than the 5 in the average Equipment deck, because 10 of the ramp, draw, removal and wipe cards are creatures.`), over.notes.join(' | '));
});

test('core: fast mana from the average deck goes in first, before synergy picks', () => {
  const avg = [...AVG, { qty: 1, name: 'Sol Ring' }];
  const core = buildCore({ ...base, avgEntries: avg, loved: [], gems: [], defining: [] });
  const ring = core.cards.find(c => c.name === 'Sol Ring');
  assert.equal(ring.group, 'Ramp');
  assert.match(ring.reason, /^Ramp · cheap mana, costs 1, in the average deck · in 95% of Equipment decks/);
  assert.equal(core.cards.filter(c => c.group === 'Ramp')[0].name, 'Sol Ring');
  // Not in the average deck: ranked by fit like any card.
  assert.equal(buildCore({ ...base, loved: [], gems: [], defining: [] }).cards.find(c => c.group === 'Ramp').name, 'ramp 1');
  assert.equal(isFastMana(card('Sol Ring')), true);
  assert.equal(isFastMana(card('Clifftop Retreat')), false);
  assert.equal(isFastMana({ name: 'Gilded Lotus', type_line: 'Artifact', oracle_text: '{T}: Add three mana of any one color.', cmc: 5 }), false);
  // Treasure reminder text is not the card's own mana ability (Bilbo's Gambit, Diamond Pick-Axe).
  assert.equal(isFastMana({ name: 'Diamond Pick-Axe', type_line: 'Artifact — Equipment', cmc: 1,
    oracle_text: 'Indestructible\nEquipped creature gets +1/+1 and has "Whenever this creature attacks, create a Treasure token." (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")\nEquip {1}' }), false);
  assert.equal(isFastMana({ name: 'Llanowar Elves', type_line: 'Creature — Elf Druid', oracle_text: '{T}: Add {G}.', cmc: 1 }), true);
});

test('core: the protection the average deck runs is kept (real rules text), with a count', () => {
  const PROT = [
    { name: 'Lightning Greaves', type_line: 'Artifact — Equipment', oracle_text: 'Whenever a creature enters under your control, you may attach this Equipment to it.\nEquipped creature has haste and shroud. (It can\'t be the target of spells or abilities.)\nEquip {0}', cmc: 2 },
    { name: 'Swiftfoot Boots', type_line: 'Artifact — Equipment', oracle_text: 'Equipped creature has hexproof and haste. (It can\'t be the target of spells or abilities your opponents control. It can attack and {T} no matter when it came under your control.)\nEquip {1}', cmc: 2 },
    { name: "Teferi's Protection", type_line: 'Instant', color_identity: ['W'], cmc: 3, oracle_text: "Until your next turn, your life total can't change and you gain protection from everything. All permanents you control phase out. (While they're phased out, they're treated as though they don't exist. They phase in before you untap during your untap step.)\nExile Teferi's Protection." },
    { name: 'Flawless Maneuver', type_line: 'Instant', color_identity: ['W'], cmc: 3, oracle_text: 'If you control a commander, you may cast this spell without paying its mana cost.\nCreatures you control gain indestructible until end of turn.' },
  ];
  PROT.forEach(put);
  for (const c of PROT) assert.equal(isProtection(card(c.name)), true, c.name);
  // A creature that only protects itself, removal, and an Equipment's Treasure text are not protection.
  assert.equal(isProtection({ name: 'Carnage Tyrant', type_line: 'Creature — Dinosaur', oracle_text: "This spell can't be countered.\nTrample, hexproof" }), false);
  assert.equal(isProtection(card('Swords to Plowshares')), false);
  assert.equal(isProtection(card('Mjölnir, Storm Hammer')), false);
  const pool = [...POOL, ...PROT.map((c, i) => ({ name: c.name, decks: 120 - i * 10, of: 200, synergy: 0.01 }))];
  const avg = [...AVG, ...PROT.map(c => ({ qty: 1, name: c.name }))];
  const core = buildCore({ ...base, pool, avgEntries: avg, loved: [], gems: [], defining: [] });
  assert.deepEqual(core.cards.filter(c => c.group === 'Protection').map(c => c.name), PROT.map(c => c.name));
  assert.match(core.cards.find(c => c.name === 'Lightning Greaves').reason, /^Protection · keeps your creatures safe, in the average deck · in 60% of Equipment decks/);
  assert.deepEqual(core.protection, { got: 4, want: 4 });
  assert.equal(core.total, 99);
});

test('core: who protection keeps safe, and spell // land cards are not cheap mana', () => {
  assert.equal(protectsWho({ oracle_text: 'Equipped creature has haste and shroud.' }), 'your creatures');
  assert.equal(protectsWho({ oracle_text: 'Creatures you control gain indestructible until end of turn.' }), 'your creatures');
  assert.equal(protectsWho({ name: 'The One Ring', oracle_text: 'Indestructible\nWhen The One Ring enters, if you cast it, you gain protection from everything until your next turn.\nAt the beginning of your upkeep, you lose 1 life for each burden counter on The One Ring.\n{T}: Put a burden counter on The One Ring, then draw a card for each burden counter on The One Ring.' }), 'you');
  assert.equal(protectsWho({ oracle_text: "Until your next turn, your life total can't change and you gain protection from everything. All permanents you control phase out." }), 'you and your permanents');
  assert.equal(protectsWho({ oracle_text: 'Choose one —\n• Permanents you control gain indestructible until end of turn.' }), 'your permanents');
  // Legion Leadership // Legion Stronghold: a spell with a land on the back is not a mana rock.
  assert.equal(isFastMana({ name: 'Legion Leadership // Legion Stronghold', type_line: 'Instant // Land', cmc: 2,
    oracle_text: 'Creatures you control get +2/+0 until end of turn.\nAs Legion Stronghold enters, you may pay 3 life. If you don\'t, it enters tapped.\n{T}: Add {R}.' }), false);
});

test('core: one point, not one points', () => {
  put({ name: 'thin 1', type_line: 'Enchantment', oracle_text: 'Creatures you control get +1/+0.', color_identity: ['R'] });
  const core = buildCore({ ...base, pool: [{ name: 'thin 1', decks: 10, of: 200, synergy: -0.01 }, ...POOL], loved: [], gems: ['thin 1'], defining: [] });
  assert.match(core.cards.find(c => c.name === 'thin 1').reason, /, −1 point vs other R\/W decks$/);
});

test('core: a card filled in by fit says what it does when its own text is plain (real rules text)', () => {
  put({ name: 'Ghostly Prison', type_line: 'Enchantment', oracle_text: "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you.", color_identity: ['W'], cmc: 3 });
  put({ name: 'Goblin Rabblemaster', type_line: 'Creature — Goblin Warrior', oracle_text: 'Other Goblin creatures you control attack each combat if able.\nAt the beginning of combat on your turn, create a 1/1 red Goblin creature token with haste.\nWhenever this creature attacks, it gets +1/+0 until end of turn for each other attacking Goblin.', color_identity: ['R'], cmc: 3 });
  const pool = [{ name: 'Ghostly Prison', decks: 70, of: 200, synergy: 0.4 }, { name: 'Goblin Rabblemaster', decks: 70, of: 200, synergy: 0.6 }, ...POOL];
  const core = buildCore({ ...base, pool, loved: [], gems: [], defining: [] });
  const reason = (n) => core.cards.find(c => c.name === n)?.reason || '';
  assert.match(reason('Ghostly Prison'), /^Fits Equipment, makes attacking you cost mana · in 35% of Equipment decks/);
  assert.match(reason('Goblin Rabblemaster'), /^Creature, triggers when it attacks · /);
  // A card whose text says nothing plain keeps the short reason.
  assert.match(reason('aura 1'), /^Fits Equipment · in /);
});
