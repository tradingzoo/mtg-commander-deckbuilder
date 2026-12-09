// Deck in, plan out (public/js/plan.js): the deck's direction, the first test block, gems, the test plan and the
// copied list. Real cards from test/fixtures.js and test/swaps-fixtures.js (Scryfall oracle text); EDHREC numbers in
// EDHREC's shape, made up so every count can be done by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS } from './fixtures.js';
import { SWAP_CARDS } from './swaps-fixtures.js';
import { summarize, lookup, frontFace } from '../public/js/classify.js';
import { bracketSignals } from '../public/js/brackets.js';
import { slim } from '../api/cards.js';
import { suggestSwaps } from '../public/js/swaps.js';
import { deckToText } from '../public/js/deck-import.js';
import {
  counter, deckDirections, pickDirection, planGems, blocks, watchLine, testPlan, newList, firstSentence, shortWhy,
  directionLine, planText, shareText, gapSummary, gemLine, LEAD, MIN_CARDS, MIN_DECKS, BLOCK, GAMES, WHY_MAX,
} from '../public/js/plan.js';

const asSlim = (c) => { const { expect, ...card } = c; return slim(card.card_faces ? (({ oracle_text, ...r }) => r)(card) : card); };
const CARD_MAP = new Map();
for (const c of [...CARDS, ...SWAP_CARDS]) { const s = asSlim(c); for (const k of [s.name, frontFace(s.name)]) CARD_MAP.set(k.toLowerCase(), s); }
const card = (n) => lookup(CARD_MAP, n);
const parse = (lines) => lines.map(l => { const m = /^(\d+)\s+(.+)$/.exec(l); return { qty: Number(m[1]), name: m[2] }; });

// ---------- which directions a list uses ----------

test('counter: Legends and Historic are never counted (every legendary card would count)', () => {
  assert.equal(counter({ slug: 'legends', value: 'Legends' }), null);
  assert.equal(counter({ slug: 'historic', value: 'Historic' }), null);
  // A direction whose name cards never print cannot be counted either.
  assert.equal(counter({ slug: 'voltron', value: 'Voltron' }), null);
});

test('counter: Equipment reads like the cut and add engine; Goblins, which it has no words for, by the word on the card', () => {
  const eq = counter({ slug: 'equipment', value: 'Equipment' });
  assert.equal(eq(card('Bonesplitter')), true);
  assert.equal(eq(card('Goblin Matron')), false);
  const gob = counter({ slug: 'goblins', value: 'Goblins' });
  assert.equal(gob(card('Goblin Matron')), true);          // "Creature — Goblin"
  assert.equal(gob(card('Siege-Gang Commander')), true);   // makes Goblin tokens
  assert.equal(gob(card('Bonesplitter')), false);
});

const THEMES = [
  { slug: 'goblins', value: 'Goblins', count: 3444 },
  { slug: 'tokens', value: 'Tokens', count: 2600 },
  { slug: 'go-wide', value: 'Go Wide', count: 900 },
  { slug: 'legends', value: 'Legends', count: 48 },
  { slug: 'equipment', value: 'Equipment', count: 20 },
];
const GOBLIN_LIST = parse(['1 Goblin Matron', '1 Goblin Warchief', '1 Siege-Gang Commander', '1 Goblin Chieftain', '1 Krenko, Mob Boss',
  '1 Skullclamp', '1 Bonesplitter', '1 Sol Ring', '30 Mountain']);

test('deckDirections: counts the list (commander left out), Tokens and Go Wide once, Legends never', () => {
  const dirs = deckDirections({ themes: THEMES, main: GOBLIN_LIST, cards: CARD_MAP, commanders: ['Krenko, Mob Boss'] });
  const by = Object.fromEntries(dirs.map(d => [d.slug, d.cards]));
  assert.equal(by.goblins, 4);              // Matron, Warchief, Siege-Gang, Chieftain; Krenko is the commander
  assert.equal(by.tokens, 1);               // Siege-Gang makes tokens
  assert.equal('go-wide' in by, false);     // same words as Tokens: counted once
  assert.equal('legends' in by, false);
  assert.equal(by.equipment, 2);            // Skullclamp and Bonesplitter
  assert.equal(dirs[0].slug, 'goblins');
});

// ---------- whether the page switches ----------

const d = (slug, cards, count = 1000) => ({ slug, value: slug[0].toUpperCase() + slug.slice(1), cards, count });
test('pickDirection: a clear lead with enough decks is picked', () => {
  assert.equal(pickDirection([d('goblins', 34, 3444), d('tokens', 12)]).pick.slug, 'goblins');
});
test(`pickDirection: two directions within ${LEAD} cards stay on all decks (Dáin: Dwarves 23, Equipment 21)`, () => {
  const r = pickDirection([d('dwarves', 23), d('equipment', 21), d('treasure', 6)]);
  assert.equal(r.why, 'close');
  assert.deepEqual(r.dirs.map(x => x.slug), ['dwarves', 'equipment']);
  // One more card apart than the limit: picked.
  assert.equal(pickDirection([d('dwarves', 21 + LEAD + 1), d('equipment', 21)]).pick.slug, 'dwarves');
});
test(`pickDirection: under ${MIN_CARDS} cards is no direction; under ${MIN_DECKS} EDHREC decks is too small; a picked one is never overridden`, () => {
  assert.equal(pickDirection([d('goblins', MIN_CARDS - 1)]).why, 'none');
  assert.equal(pickDirection([]).why, 'none');
  assert.equal(pickDirection([d('goblins', 20, MIN_DECKS - 1)]).why, 'small');
  assert.equal(pickDirection([d('goblins', 34, 3444)], { picked: true }).why, 'picked');
});

test('directionLine: says what was compared against, in each case', () => {
  const theme = { slug: 'goblins', value: 'Goblins' };
  const dirs = [d('goblins', 34, 3444)];
  dirs[0].value = 'Goblins';
  assert.match(directionLine({ theme, dirs, auto: true, decks: 3444 }), /^Your list is built around Goblins, so everything here is measured against 3,444 Goblins decks\. Your list runs 34 Goblins cards\.$/);
  assert.match(directionLine({ theme, dirs, auto: false, decks: 3444 }), /^You picked Goblins/);
  const close = pickDirection([{ ...d('dwarves', 23), value: 'Dwarves' }, { ...d('equipment', 21), value: 'Equipment' }]);
  assert.match(directionLine({ choice: close, dirs: [], decks: 2563 }), /Dwarves \(23\) and Equipment \(21\) about evenly, so this compares against all 2,563 decks/);
  assert.match(directionLine({ choice: { why: 'none' }, dirs: [], decks: 10 }), /^No one direction stands out/);
});

// ---------- the first test block ----------

// A result in the cut and add engine's shape: three pairs and one more, an extra cut for size, an open slot.
const add = (name, gap = 'Removal', extra = {}) => ({ kind: 'add', name, qty: 1, type: 'Instant', roles: [gap], gap, card: card(name), why: [`An instant: "x." It is removal.`], ...extra });
const cut = (name, forAdd, extra = {}) => ({ kind: 'cut', name, qty: 1, type: 'Artifact', roles: [], card: card(name), forAdd, why: [`To make room for ${forAdd}. It fills no role.`], ...extra });
test(`blocks: at most ${BLOCK} swaps now, in the engine's order; size cuts and open slots always now`, () => {
  const r = {
    adds: [add('Lightning Bolt'), add('Chaos Warp'), add('Swords to Plowshares'), add('Path to Exile'), add('Mind Stone', 'Ramp')],
    cuts: [cut('Loxodon Warhammer', null), cut('Bonesplitter', 'Lightning Bolt'), cut('Thought Vessel', 'Chaos Warp'), cut('Skullclamp', 'Swords to Plowshares'), cut('Shared Animosity', 'Path to Exile')],
    size: { target: 99 },
  };
  const b = blocks(r);
  assert.equal(b.now.pairs, BLOCK);
  assert.deepEqual(b.now.adds.map(x => x.name), ['Mind Stone', 'Lightning Bolt', 'Chaos Warp', 'Swords to Plowshares']);
  assert.deepEqual(b.now.cuts.map(x => x.name), ['Loxodon Warhammer', 'Bonesplitter', 'Thought Vessel', 'Skullclamp']);
  assert.equal(b.now.forced, 1);
  assert.equal(b.now.slots, 1);
  assert.deepEqual(b.later.adds.map(x => x.name), ['Path to Exile']);
  assert.deepEqual(b.later.cuts.map(x => x.name), ['Shared Animosity']);
});
test('blocks: two cuts of one basic land merged into one row ("2 Mountain") pair with both adds', () => {
  const r = { adds: [add('Sol Ring', 'Ramp'), add('Mind Stone', 'Ramp')], cuts: [cut('Mountain', 'Sol Ring', { qty: 2, basic: true })], size: { target: 99 } };
  const b = blocks(r);
  assert.equal(b.now.pairs, 2);
  assert.equal(b.now.forced, 0);
  assert.deepEqual(b.now.cuts.map(x => `${x.qty} ${x.name}`), ['2 Mountain']);
});

test('testPlan: lock, one watch line per add from its row, the cut cards, and the rule for game 5', () => {
  const r = { adds: [add('Lightning Bolt'), add('Mind Stone', 'Ramp')], cuts: [cut('Bonesplitter', 'Lightning Bolt'), cut('Thought Vessel', 'Mind Stone')], size: { target: 99 } };
  const t = testPlan(r);
  assert.equal(t.lead, `Make 2 swaps, then lock the list for ${GAMES} games. Change nothing until game ${GAMES} is done.`);
  assert.match(t.watch[0], /^Lightning Bolt: did it answer a threat/);
  assert.match(t.watch[1], /^Mind Stone: did it come down early/);
  assert.match(t.watch[2], /^Out: Bonesplitter, Thought Vessel\. Note any game where you wished you still had one of them\.$/);
  assert.match(t.end[0], /^After game 5: a card drawn in 2 or more games/);
  // Never a reason from popularity.
  for (const line of [t.lead, ...t.watch, ...t.end]) assert.doesNotMatch(line, /% of|decks run|most played|popular/i);
  const quiet = testPlan({ adds: [], cuts: [], size: { target: 99 } });
  assert.equal(quiet.lead, `Lock your list as it is for ${GAMES} games. Change nothing until game ${GAMES} is done.`);
  const forced = testPlan({ adds: [], cuts: [cut('Bonesplitter', null)], size: { target: 99 } });
  assert.match(forced.lead, /^Make 1 cut to get to 99 cards, then lock/);
});

test('watchLine: the direction on screen first, then the engine\'s plan, then "did it do something on its own"', () => {
  const siege = { name: 'Siege-Gang Commander', type: 'Creature', roles: [], card: card('Siege-Gang Commander') };
  assert.match(watchLine(siege, { theme: { slug: 'goblins', value: 'Goblins' } }), /work with your Goblins cards/);
  const plan = { value: 'Dwarves and Equipment', plans: [{ slug: 'dwarves', value: 'Dwarves' }, { slug: 'equipment', value: 'Equipment' }] };
  assert.match(watchLine({ name: 'Bonesplitter', type: 'Artifact', roles: [], card: card('Bonesplitter') }, { plan }), /work with your Equipment cards, or/);
  assert.match(watchLine({ name: 'Impact Tremors', type: 'Enchantment', roles: [], card: card('Impact Tremors') }), /do something on its own/);
  assert.match(watchLine({ name: 'Rogue\'s Passage', type: 'Land', roles: [], card: card("Rogue's Passage") }), /land drop/);
});

// ---------- the copied list ----------

test('newList: cuts out, adds in, basics merged; it pastes as Commander + Deck', () => {
  const main = parse(['1 Sol Ring', '1 Bonesplitter', '20 Mountain', '10 Mountain']);
  const list = newList(main, { cuts: [{ name: 'Bonesplitter', qty: 1 }, { name: 'Mountain', qty: 2 }], adds: [{ name: 'Lightning Bolt', qty: 1 }, { name: 'Mind Stone', qty: 1 }] });
  assert.deepEqual(list, [{ qty: 1, name: 'Sol Ring' }, { qty: 28, name: 'Mountain' }, { qty: 1, name: 'Lightning Bolt' }, { qty: 1, name: 'Mind Stone' }]);
  const text = deckToText({ commanders: [{ qty: 1, name: 'Krenko, Mob Boss' }], main: list });
  assert.match(text, /^Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Sol Ring\n28 Mountain\n/);
});

// ---------- the short reasons ----------

test('firstSentence / shortWhy: a quote from rules text is never cut inside; "To make room" keeps the card\'s own reason', () => {
  const land = 'A land that names a creature type as it enters: "{T}: Add one mana of any color. Spend this mana only to cast a creature spell." It fits.';
  assert.equal(firstSentence(land), 'A land that names a creature type as it enters: "{T}: Add one mana of any color. Spend this mana only to cast a creature spell."');
  assert.equal(shortWhy({ why: [land] }), `${firstSentence(land)} It fits.`);
  assert.equal(shortWhy({ why: ['To make room for Gimli\'s Axe. It fills no role and is not part of your Dwarves and Equipment plans. What it does: "Draw a card."'] }),
    'To make room for Gimli\'s Axe. It fills no role and is not part of your Dwarves and Equipment plans. What it does: "Draw a card."');
  // EDHREC's numbers are never the reason shown, even when they come first.
  assert.equal(shortWhy({ why: ['12% of 1,000 decks with this commander run it, against 3% of all decks in these colours.', 'It is removal.'] }), 'It is removal.');
  const long = `It is removal. ${'X'.repeat(WHY_MAX)}.`;
  assert.equal(shortWhy({ why: [long] }), 'It is removal.');
});

// ---------- gems ----------

const pool = (name, share, synergy, of = 400) => ({ name, decks: Math.round(share * of), of, synergy });
test('planGems: the Gems rule, nothing already in the list or the adds, interactive ones first, at most 3', () => {
  const data = { theme: null, commander: { num_decks: 400 }, cards: [
    pool('Impact Tremors', 0.12, 0.30), pool('Shared Animosity', 0.10, 0.25), pool('Chaos Warp', 0.08, 0.05),
    pool('Goblin Bombardment', 0.05, 0.10), pool('Lightning Bolt', 0.50, 0.30), pool('Krenko, Mob Boss', 0.01, 0.9), pool('Blood Moon', 0.04, 0.2)] };
  const g = planGems({ data, cards: CARD_MAP, main: parse(['1 Shared Animosity']), adds: [{ name: 'Blood Moon' }], commanders: ['Krenko, Mob Boss'] });
  const names = g.map(x => x.name);
  assert.equal(names.length, 3);
  assert.ok(!names.includes('Shared Animosity') && !names.includes('Blood Moon') && !names.includes('Lightning Bolt') && !names.includes('Krenko, Mob Boss'));
  // Chaos Warp and Goblin Bombardment answer threats: they lead, ahead of the better-tied Impact Tremors.
  assert.deepEqual(names, ['Goblin Bombardment', 'Chaos Warp', 'Impact Tremors']);
  assert.ok(g[0].tags.length && !g[2].tags.length);
});
test('planGems: a direction with too few decks takes all decks\' numbers, like the Gems block', () => {
  const data = { theme: 'goblins', commander: { num_decks: 31 }, cards: [pool('Impact Tremors', 0.10, 0.3, 31)] };
  const g = planGems({ data, allCards: [pool('Shared Animosity', 0.10, 0.25)], cards: CARD_MAP });
  assert.deepEqual(g.map(x => x.name), ['Shared Animosity']);
  assert.equal(g[0].fromAll, true);
  assert.equal(shareText(0.149), '14.9%');
});

// ---------- the engine's pairs, on a real run ----------

test('suggestSwaps: every cut made for an add names it (forAdd); a cut for size names none', () => {
  const commander = 'Godo, Bandit Warlord';
  const avgL = parse(['9 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Skullclamp', '1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Bombardment',
    '1 Impact Tremors', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron', '1 Siege-Gang Commander']);
  const main = parse(['9 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Skullclamp', '1 Loxodon Warhammer', '1 Bonesplitter',
    '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron', '1 Siege-Gang Commander', '1 Impact Tremors', '1 Shared Animosity']);
  const side = parse(['1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Bombardment']);
  const mine = summarize(main, CARD_MAP, commander);
  mine.signals = bracketSignals([{ qty: 1, name: commander }, ...main], CARD_MAP, lookup);
  const r = suggestSwaps({ avg: summarize(avgL, CARD_MAP, commander), mine, main, side, commanders: [commander], pool: [], cards: CARD_MAP, identity: ['R'], target: 20 });
  assert.ok(r.adds.length && r.cuts.length, 'the world has swaps');
  const addNames = new Set(r.adds.map(a => a.name));
  for (const c of r.cuts) if (c.forAdd) assert.ok(addNames.has(c.forAdd), `${c.name} names ${c.forAdd}`);
  const b = blocks(r);
  assert.equal(b.now.pairs + b.later.pairs + b.now.slots, r.addQty);
  const text = planText({ title: 'Test', direction: 'x', cuts: b.now.cuts.map(c => ({ ...c, why: shortWhy(c) })), adds: b.now.adds.map(a => ({ ...a, why: shortWhy(a) })), gems: [], test: testPlan(r) });
  assert.match(text, /^Deck plan: Test\n\nDirection\nx\n\nCut\n- /);
  assert.match(text, /\nTest plan\n/);
});

test('directionLine: a clear lead while the page is on all decks says so (never "no direction stands out")', () => {
  const choice = pickDirection([{ ...d('goblins', 34, 3444), value: 'Goblins' }, { ...d('tokens', 12), value: 'Tokens' }]);
  const line = directionLine({ choice, dirs: [], decks: 9000 });
  assert.equal(line, 'Your list leans on Goblins (34 cards), but this compares against all 9,000 decks. Pick Goblins in Directions to measure against it.');
  assert.doesNotMatch(line, /No one direction/);
});

test('gapSummary: the rows 2 or more off, in the bars\' words', () => {
  assert.equal(gapSummary({ gaps: { short: [{ key: 'Board wipes', mine: 3, avg: 5 }], over: [{ key: 'Artifact', mine: 19, avg: 15 }] } }),
    'Short: Board wipes 3 (average 5). Over: Artifacts 19 (average 15).');
  assert.match(gapSummary({ gaps: { short: [], over: [] } }), /^No role, card type or land count/);
});

test('gemLine: what the card itself does, reminder text left out, after its interactive tags', () => {
  const g = { tags: ['Answers threats'], card: card('Chaos Warp') };
  assert.equal(gemLine(g), 'Makes games more interactive: answers threats. "The owner of target permanent shuffles it into their library, then reveals the top card of their library."');
  assert.equal(gemLine({ tags: [], card: card('Thought Vessel') }), '"You have no maximum hand size."');
});

test('gemLine: the line that does the job, never a mode header or an "as it enters, choose" line', () => {
  const siege = { tags: ['Answers threats'], card: { oracle_text: 'As this enchantment enters, choose Khans or Dragons.\n• Khans — At the beginning of your upkeep, exile the top card of your library. Until end of turn, you may play that card.\n• Dragons — Whenever a creature you control leaves the battlefield, this enchantment deals 1 damage to any target.' } };
  assert.equal(gemLine(siege), 'Makes games more interactive: answers threats. "Whenever a creature you control leaves the battlefield, this enchantment deals 1 damage to any target."');
  const modal = { tags: ['Answers threats'], card: { oracle_text: 'Choose one —\n• Exile target creature with power 4 or greater.\n• Exile target artifact or enchantment.' } };
  assert.equal(gemLine(modal), 'Makes games more interactive: answers threats. "Exile target creature with power 4 or greater."');
  const cost = { tags: ['Answers threats'], card: { oracle_text: 'As an additional cost to cast this spell, sacrifice any number of creatures.\nLast-Ditch Effort deals X damage to any target, where X is the number of creatures sacrificed this way.' } };
  assert.match(gemLine(cost), /Last-Ditch Effort deals X damage to any target/);
});

test('gemLine: the sentence that does the job, inside a line (real Scryfall text, strict 3 and first look 3)', () => {
  const kj = { tags: ['Answers threats'], card: { oracle_text: "Choose a creature type. Destroy all creatures that aren't of the chosen type." } };
  // It points back ("the chosen type"), so the sentence before it comes too; a wipe says it is one.
  assert.equal(gemLine(kj), 'Makes games more interactive: a board wipe, answers threats. "Choose a creature type. Destroy all creatures that aren\'t of the chosen type."');
  // A list short of wipes hears its own count (first look 4: Dáin runs 1, the average 4).
  assert.equal(gemLine(kj, { gaps: { short: [{ key: 'Board wipes', mine: 1, avg: 4 }] } }),
    'Makes games more interactive: a board wipe, answers threats. Your list runs 1 board wipe, the average 4. "Choose a creature type. Destroy all creatures that aren\'t of the chosen type."');
  const lde = { tags: ['Answers threats'], card: { oracle_text: 'Sacrifice any number of creatures. Last-Ditch Effort deals that much damage to any target.' } };
  assert.equal(gemLine(lde), 'Makes games more interactive: answers threats. "Sacrifice any number of creatures. Last-Ditch Effort deals that much damage to any target."');
  const ac = { tags: ['Answers threats'], card: { oracle_text: 'Choose two —\n• Destroy all artifacts.\n• Destroy all enchantments.\n• Destroy all creatures with mana value 3 or less.\n• Destroy all creatures with mana value 4 or greater.' } };
  assert.equal(gemLine(ac), 'Makes games more interactive: a board wipe, answers threats. "Destroy all artifacts."');
  // A bare keyword line is never the quote; with no tag the first sentence that says something is.
  const kw = { tags: [], card: { oracle_text: 'Flying, trample\nWhenever this creature deals combat damage to a player, draw a card.' } };
  assert.equal(gemLine(kw), '"Whenever this creature deals combat damage to a player, draw a card."');
  // A line of several sentences never loops and a quote inside a sentence stays whole.
  const q = { tags: [], card: { oracle_text: 'Creatures you control have "{T}: Add {R}." Draw a card.' } };
  assert.equal(gemLine(q), '"Creatures you control have \'{T}: Add {R}.\'"');  // inner quotes turn single
});

test('shortWhy: a quoted mode drops its bullet and mode name (You See a Pair of Goblins)', () => {
  const why = ['An instant: "• Befriend Them — Create two 1/1 red Goblin creature tokens." It fits your Tokens plan.'];
  assert.equal(shortWhy({ why }), 'An instant: "Create two 1/1 red Goblin creature tokens." It fits your Tokens plan.');
});

test('suggestSwaps: a picked direction that is the commander\'s own creature type is the plan (Krenko: Goblins)', () => {
  const commander = 'Krenko, Mob Boss';
  const avgL = parse(['9 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Skullclamp', '1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Bombardment',
    '1 Impact Tremors', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron', '1 Siege-Gang Commander', "1 Krenko's Command"]);
  const main = parse(['9 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Skullclamp', '1 Loxodon Warhammer', '1 Bonesplitter',
    '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron', '1 Siege-Gang Commander', '1 Impact Tremors', '1 Shared Animosity']);
  const mine = summarize(main, CARD_MAP, commander);
  mine.signals = bracketSignals([{ qty: 1, name: commander }, ...main], CARD_MAP, lookup);
  // Krenko's Command (real Scryfall text): not a Goblin itself, so its reason names the plan.
  const KMAP = new Map(CARD_MAP);
  KMAP.set("krenko's command", slim({ name: "Krenko's Command", type_line: 'Sorcery', cmc: 2, mana_cost: '{1}{R}', color_identity: ['R'], colors: ['R'],
    oracle_text: 'Create two 1/1 red Goblin creature tokens.', legalities: { commander: 'legal' } }));
  let lastInput = null;
  const run = (theme) => suggestSwaps(lastInput = { avg: summarize(avgL, KMAP, commander), mine, main, side: parse(['1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Bombardment', "1 Krenko's Command"]), commanders: [commander], pool: [], cards: KMAP,
    identity: ['R'], target: 22, theme, themes: [{ slug: 'goblins', value: 'Goblins', count: 3444 }, { slug: 'tokens', value: 'Tokens', count: 900 }] });
  const r = run({ slug: 'goblins', value: 'Goblins' });
  assert.equal(r.plan.plans[0].value, 'Goblins');
  const words = (x) => JSON.stringify([...x.cuts, ...x.adds].map(c => c.why));
  assert.ok(!/built around/.test(words(r)) && !r.plan.auto);
  // Chosen by the deck plan (auto), never "you picked" (strict 5); a Goblin says it once ("Krenko counts it").
  const ra = suggestSwaps({ ...lastInput, auto: true });
  assert.ok(!/you picked/.test(words(ra)), words(ra));
  assert.ok(ra.plan.auto && ra.tribePlan);
  assert.ok(r.plan.picked);
  for (const c of r.cuts) assert.ok(!/Goblin/.test(card(c.name)?.type_line || ''), `${c.name} is no Goblin`);
  // A direction that is not the commander's type gets no words this way.
  const v = run({ slug: 'voltron', value: 'Voltron' });
  assert.ok(!v.plan || !v.plan.plans.some(p => p.value === 'Voltron'));
});

test('gemLine: a keyword with a number is no quote; "deals damage to any target" answers; a sentence brings the line it points back to', () => {
  // Voracious Dragon (real Scryfall text, reminder text left out by gemLine).
  const vd = { tags: ['Answers threats'], card: { oracle_text: 'Flying\nDevour 1 (As this creature enters, you may sacrifice any number of creatures. It enters with that many +1/+1 counters on it.)\nWhen this creature enters, it deals damage to any target equal to twice the number of Goblins it devoured.' } };
  assert.equal(gemLine(vd), 'Makes games more interactive: answers threats. "When this creature enters, it deals damage to any target equal to twice the number of Goblins it devoured."');
  // Door of Destinies (real Scryfall text): "the chosen type" brings the line above it.
  const dd = { tags: [], card: { oracle_text: 'As this artifact enters, choose a creature type.\nWhenever you cast a spell of the chosen type, put a charge counter on this artifact.\nCreatures you control of the chosen type get +1/+1 for each charge counter on this artifact.' } };
  assert.equal(gemLine(dd), '"As this artifact enters, choose a creature type. Whenever you cast a spell of the chosen type, put a charge counter on this artifact."');
});
