// What to cut, what to add (public/js/swaps.js): small decks with real cards, checked rule by rule.
// Each world is a short list against a short "average" list with its own target size, so every number
// in a test can be counted by hand. EDHREC numbers in `pool` are made up in EDHREC's shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARDS } from './fixtures.js';
import { SWAP_CARDS, WIPE_RULE_CARDS } from './swaps-fixtures.js';
import { rolesOf, summarize, lookup, frontFace } from '../public/js/classify.js';
import { bracketSignals, bracketByNumber } from '../public/js/brackets.js';
import { slim } from '../api/cards.js';
import { usesPlan, planSentence, roleSentence,
  GAP, MAX_ROWS, SMALL_SAMPLE, findGaps, gapLine, suggestSwaps, frameOf, countLine, leftoverLines, quietLine, grouped, swapsText, swapKey,
} from '../public/js/swaps.js';

const asSlim = (c) => { const { expect, ...card } = c; return slim(card.card_faces ? (({ oracle_text, ...r }) => r)(card) : card); };
// Keyed the way app.js keys its card cache: full name and front face.
const CARD_MAP = new Map();
for (const c of [...CARDS, ...SWAP_CARDS]) { const s = asSlim(c); for (const k of [s.name, frontFace(s.name)]) CARD_MAP.set(k.toLowerCase(), s); }

const parse = (lines) => lines.map(l => { const m = /^(\d+)\s+(.+)$/.exec(l); return { qty: Number(m[1]), name: m[2] }; });
// EDHREC's numbers for one card: the share of this commander's decks that run it, and its synergy.
const played = (name, share, synergy, of = 1000) => ({ name, decks: Math.round(share * of), of, synergy });
const names = (list) => list.map(s => (s.qty > 1 ? `${s.qty} ${s.name}` : s.name));

// One deck against one average list, put together the way the page does it.
// The default commander counts no creature type of its own (Godo names Samurai, not Humans or Barbarians), so the
// Goblins in these test lists can be cut; the tribe test below uses Krenko, who counts his Goblins.
function swaps({ avg, main, side = [], commander = 'Godo, Bandit Warlord', pool = [], identity = ['R'], bracket = null, target, keep = [], skip = [], always = [], theme = null, themes = [], allPool = [] }) {
  const mainE = parse(main);
  const a = summarize(parse(avg), CARD_MAP, commander);
  const m = summarize(mainE, CARD_MAP, commander);
  m.signals = bracketSignals([{ qty: 1, name: commander }, ...mainE], CARD_MAP, lookup);
  return suggestSwaps({ avg: a, mine: m, main: mainE, side: parse(side), commanders: [commander], pool, cards: CARD_MAP, identity, bracket, target, keep, skip, always, theme, themes, allPool });
}

// ---------- the cards themselves ----------

for (const c of [...SWAP_CARDS, ...WIPE_RULE_CARDS]) {
  test(`roles: ${c.name}`, () => {
    assert.deepEqual([...rolesOf(asSlim(c))].sort(), [...c.expect].sort());
  });
}

test('roles: land-only destruction is not a board wipe; clearing creatures too still is', () => {
  const wipe = (n) => rolesOf(asSlim(WIPE_RULE_CARDS.find(c => c.name === n))).has('Board wipes');
  for (const n of ['Armageddon', 'Ruination', 'Boil', 'Keldon Firebombers', 'Tectonic Break', 'Ajani Vengeant', 'Desolation Angel', 'Fall of the Thran']) assert.equal(wipe(n), false, n);
  for (const n of ['Jokulhaups', 'Catastrophe', 'Devastation', 'Wildfire', 'Decree of Annihilation', "Shadows' Verdict"]) assert.equal(wipe(n), true, n);
});

// ---------- world 1: short on removal and instants, two artifacts too many ----------
// Average (20): 9 Mountain, Sol Ring, Thought Vessel, Skullclamp, Lightning Bolt, Chaos Warp, Goblin Bombardment,
//   Impact Tremors, Goblin Warchief, Goblin Chieftain, Goblin Matron, Siege-Gang Commander.
// The list (20): no Bolt, Warp or Bombardment; Loxodon Warhammer, Bonesplitter and Shared Animosity instead.
//   Removal 1 against 4 (3 short), Instants 0 against 2 (2 short), Artifacts 5 against 3 (2 over).
const W1 = {
  target: 20,
  avg: ['9 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Skullclamp', '1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Bombardment',
    '1 Impact Tremors', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron', '1 Siege-Gang Commander'],
  main: ['9 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Skullclamp', '1 Loxodon Warhammer', '1 Bonesplitter',
    '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron', '1 Siege-Gang Commander', '1 Impact Tremors', '1 Shared Animosity'],
  side: ['1 Chaos Warp', '1 Generous Gift'],
  pool: [
    played('Lightning Bolt', 0.55, 0.05), played('Goblin Bombardment', 0.5, 0.42), played('Chaos Warp', 0.5, 0.03),
    // The three cards the swaps take have no role and are no more common in Godo decks than in other red decks
    // (synergy 0 or less): their own reason to go. A count alone is never one.
    played('Bonesplitter', 0.1, -0.1), played('Loxodon Warhammer', 0.2, -0.05), played('Impact Tremors', 0.52, 0.40), played('Shared Animosity', 0.3, -0.02),
    played('Stroke of Midnight', 0.2, 0.01), played('Krenko, Mob Boss', 1, 0.9), played('Siege-Gang Commander', 0.6, 0.45),
  ],
};

test('gaps: a row counts from 2 cards off; 1 off is not a gap', () => {
  const a = summarize(parse(W1.avg), CARD_MAP), m = summarize(parse(W1.main), CARD_MAP);
  const g = findGaps(a, m);
  assert.equal(GAP, 2);
  assert.deepEqual(g.short.map(r => [r.key, r.mine, r.avg]), [['Removal', 1, 4], ['Instant', 0, 2]]);
  assert.deepEqual(g.over.map(r => [r.key, r.mine, r.avg]), [['Artifact', 5, 3]]);
  assert.equal(gapLine(g.short[0]), 'Removal: you run 1, the average runs 4.');
});

test('adds: a card that closes two rows before one that closes one (synergy does not jump that)', () => {
  const r = swaps(W1);
  assert.deepEqual(names(r.adds), ['Chaos Warp', 'Lightning Bolt', 'Goblin Bombardment']);
  assert.equal(r.adds[0].side, true);
  assert.deepEqual(r.adds[0].fills, ['Removal', 'Instant']);
  assert.equal(r.adds[0].gapText, 'Removal: you run 1, the average runs 4.');
  // What the card itself does leads, in its own words; the counts follow; then where it comes from.
  assert.match(r.adds[0].why[0], /^It answers a threat: "The owner of target permanent shuffles it into their library/);
  assert.deepEqual(r.adds[0].why.slice(1), [
    'Also an instant: 0 now, 2 after the swaps, the average runs 2.',
    'In your sideboard.',
    '50% of 1,000 decks with this commander run it, against 47% of all decks in these colours.',
  ]);
  // Each reason uses the bars' own numbers (now, after every swap), never a halfway count: both instants read the same.
  assert.equal(r.adds[1].why[1], 'Also an instant: 0 now, 2 after the swaps, the average runs 2.');
  assert.equal(r.unmet.length, 0);
  assert.equal(r.stop, null);
});

test('adds stop once the short rows are closed: nothing is added past the average', () => {
  const r = swaps(W1);
  assert.equal(r.addQty, 3);   // Removal 1 -> 4 closes the gap; nothing more is offered
  const after = Object.fromEntries(r.recount.map(x => [x.key, [x.before, x.after, x.avg]]));
  assert.deepEqual(after, { Removal: [1, 4, 4], Instant: [0, 2, 2], Artifact: [5, 3, 3] });
});

test('cuts: from the row 2 over first, a card with no role first, then the lowest synergy; never a card with a role that is level', () => {
  const r = swaps(W1);
  assert.deepEqual(names(r.cuts), ['Bonesplitter', 'Loxodon Warhammer', 'Shared Animosity']);
  // A cut with no role is grouped under "To make room": a card type count is never its heading.
  assert.equal(r.cuts[0].group, 'room');
  // Its own reason leads (no role; the tie test decides but its popularity words are not shown); the count only
  // says which row it comes from.
  assert.deepEqual(r.cuts[0].why, [
    `To make room for Chaos Warp. It fills no role. What it does: "Equipped creature gets +2/+0."`,
    'Artifacts: 5 now, 3 after the swaps, the average runs 3.',
    '10% of 1,000 decks with this commander run it, against 20% of all decks in these colours.',
  ]);
  for (const n of ['Sol Ring', 'Thought Vessel', 'Skullclamp', 'Goblin Matron', 'Siege-Gang Commander']) assert.ok(!names(r.cuts).includes(n), n);
});

test('cuts: the lowest synergy goes first, never the lowest share of decks', () => {
  // Impact Tremors is in more decks (52%) than Shared Animosity (30%), and is tied to this commander (+40 points):
  // it stays. Shared Animosity has no tie (-2 points), so it may go.
  const r = swaps(W1);
  const c = r.cuts.find(x => x.name === 'Shared Animosity');
  assert.equal(c.group, 'room');
  // Its reason, then what it does in its own words, so the player sees what goes.
  assert.match(c.why[0], /^To make room for Goblin Bombardment\. It fills no role\. What it does: "Whenever a creature you control attacks/);
  assert.equal(c.why[1], 'Enchantments: still 2 after the swaps, the average runs 2.');
  assert.ok(!names(r.cuts).includes('Impact Tremors'));
});

test('never offered: a card in the list, the commander, a card outside the colours (sideboard too)', () => {
  const r = swaps(W1);
  for (const n of ['Krenko, Mob Boss', 'Siege-Gang Commander', 'Generous Gift', 'Stroke of Midnight']) assert.ok(!names(r.adds).includes(n), n);
  // Without a colour rule (commander unknown) the white cards could come.
  // (The three red answers are skipped: the sideboard gets no head start, so the white one would wait behind them.)
  const open = swaps({ ...W1, identity: null, side: ['1 Generous Gift'], skip: ['Chaos Warp', 'Lightning Bolt', 'Goblin Bombardment'] });
  assert.ok(names(open.adds).includes('Generous Gift'));
});

test('a reason\'s numbers are the bars\' numbers: the list\'s own count, then the count after every swap', () => {
  let seen = 0;
  for (const r of [swaps(W1), swaps(W3), swaps(W7), swaps(W11), swaps(W12), swaps(W13)]) {
    const bars = Object.fromEntries(r.recount.map(x => [x.label.toLowerCase().slice(0, 5), [x.before, x.after]]));
    for (const s of [...r.adds, ...r.cuts]) {
      for (const line of [s.gapText, ...s.why]) {
        const m = line.match(/(?:^|\. |Also an? |It is an? )([A-Za-z ]+?)(?: too)?: (\d+) now, (\d+) after the swaps/);
        if (!m) continue;
        const bar = bars[m[1].toLowerCase().replace(/^(an? )/, '').slice(0, 5)];
        if (!bar) continue;
        seen++;
        assert.deepEqual([Number(m[2]), Number(m[3])], bar, `${s.name}: ${line}`);
      }
    }
  }
  assert.ok(seen >= 5, `only ${seen} lines checked`);
});

test('every suggestion carries the row it answers, with both numbers', () => {
  for (const r of [swaps(W1), swaps(W3), swaps(W7), swaps(W11), swaps(W12)]) {
    for (const s of [...r.adds, ...r.cuts]) {
      assert.match(s.gapText, /^[A-Z][a-z ]+: (you run \d+|\d+ now, \d+ after the swaps), the average runs \d+\.$/, s.name);
      assert.ok(Array.isArray(s.why));
    }
  }
});

test('Keep and Skip bring the next card', () => {
  const skipped = swaps({ ...W1, skip: ['Chaos Warp'] });
  assert.equal(skipped.adds[0].name, 'Lightning Bolt');
  assert.ok(!names(skipped.adds).includes('Chaos Warp'));
  assert.equal(skipped.skipped, 1);
  const kept = swaps({ ...W1, keep: ['bonesplitter'] });   // any case, any accents
  assert.equal(kept.cuts[0].name, 'Loxodon Warhammer');
  assert.ok(!names(kept.cuts).includes('Bonesplitter'));
  assert.equal(kept.kept, 1);
});

test('favourites set by the app are never cut, and are not counted as cards the player hid', () => {
  const fav = swaps({ ...W1, always: ['Bonesplitter'] });
  assert.equal(fav.cuts[0].name, 'Loxodon Warhammer');
  assert.ok(!names(fav.cuts).includes('Bonesplitter'));
  assert.equal(fav.kept, 0);                       // "Bring back" cannot bring a favourite back
});

test('the count line, the copy text and the groups', () => {
  const r = swaps(W1);
  assert.equal(countLine(r), '3 out, 3 in: you stay at 20 cards. Removal 1 to 4 (average 4), Instants 0 to 2 (average 2), Artifacts 5 to 3 (average 3). No swap opens a new gap or widens one.');
  assert.equal(swapsText(r), 'Cut\n1 Bonesplitter\n1 Loxodon Warhammer\n1 Shared Animosity\n\nAdd\n1 Chaos Warp\n1 Lightning Bolt\n1 Goblin Bombardment');
  assert.deepEqual(grouped(r.cuts, r).map(g => [g.title, g.items.length]), [['To make room', 3]]);
  assert.deepEqual(grouped(r.adds, r).map(g => [g.title, g.items.length]), [['Removal: you run 1, the average runs 4.', 3]]);
  assert.deepEqual(leftoverLines(r), []);
  assert.equal(quietLine(r), '');
});

// ---------- world 2: a card that would push another row 2 over waits ----------
// Ramp 0 against 2; the list already runs 1 card draw more than the average. Mind Stone (ramp and draw)
// would leave card draw 2 over, so Thought Vessel (ramp only) comes first, even with lower synergy.
const W2 = {
  target: 12,
  avg: ['6 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Loxodon Warhammer', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors'],
  main: ['6 Mountain', '1 Skullclamp', '1 Loxodon Warhammer', '1 Bonesplitter', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron'],
  pool: [played('Mind Stone', 0.5, 0.2), played('Thought Vessel', 0.3, 0.05), played('Arcane Signet', 0.3, 0.04)],
};

test('adds: a card that would leave another row 2 or more over waits behind one that does not', () => {
  const r = swaps(W2);
  assert.equal(r.adds[0].name, 'Thought Vessel');
  assert.ok(!names(r.adds).includes('Mind Stone'));
  assert.equal(r.unmet.length, 0);
});

test('adds: EDHREC synergy counts in steps of 10 points; inside a step, the card fewer decks play comes first', () => {
  const step = (a, b) => swaps({ ...W1, side: [], pool: [played('Lightning Bolt', 0.3, a), played('Chaos Warp', 0.6, b)] }).adds[0].name;
  assert.equal(step(0.31, 0.38), 'Lightning Bolt');   // same step (30s), both removal: fewer decks first
  assert.equal(step(0.41, 0.38), 'Lightning Bolt');   // a higher step wins, whatever the share
});

// ---------- world 3: over size, with cards that must never be cut ----------
// Average (10): 5 Mountain, Sol Ring, Goblin Warchief, Goblin Chieftain, Impact Tremors, Lightning Bolt.
// The list: 15 cards plus the commander pasted in the main list, so 5 over.
const W3 = {
  target: 10,
  avg: ['5 Mountain', '1 Sol Ring', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors', '1 Lightning Bolt'],
  main: ['5 Mountain', '1 Krenko, Mob Boss', '1 Sol Ring', '1 Gamble', '1 Loxodon Warhammer', '1 Bonesplitter', '1 Mystery Card',
    '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors', '1 Shared Animosity', '1 Lightning Bolt'],
  // Loxodon Warhammer: 80% of these decks, 70% of all red decks: a staple, never offered as a cut.
  // Sol Ring: 90% of these decks, 85% of all decks: a staple (EDHREC's numbers make it one, as on the live page).
  pool: [played('Loxodon Warhammer', 0.8, 0.1), played('Impact Tremors', 0.5, 0.4), played('Shared Animosity', 0.4, 0.3), played('Sol Ring', 0.9, 0.05)],
  keep: ['Goblin Warchief'],
  commander: 'Krenko, Mob Boss',
};

test('over size: cuts alone, and never the commander, a Game Changer, a staple, an unknown card, a kept card or a level role', () => {
  const r = swaps(W3);
  assert.equal(r.size.over, 5);
  assert.equal(r.adds.length, 0);
  // Goblin Chieftain stays: Krenko counts Goblins ("the number of Goblins you control"), so no Goblin is cut.
  // Bonesplitter has a reason of its own to go. Shared Animosity and Impact Tremors are tied to Krenko, but a card has
  // to go, so the least tied ones are named, each saying nothing else stood out and what it does.
  assert.equal(r.cuts[0].name, 'Bonesplitter');
  assert.equal(r.tribe, 'Goblin');
  for (const n of ['Krenko, Mob Boss', 'Gamble', 'Loxodon Warhammer', 'Mystery Card', 'Goblin Warchief', 'Sol Ring', 'Lightning Bolt', 'Mountain']) {
    assert.ok(!names(r.cuts).includes(n), n);
  }
  for (const c of r.cuts.slice(1)) {
    assert.equal(c.pick, true);
    assert.match(c.why[0], /^Nothing else stood out: it is off your plan.*"/, c.why[0]);
  }
  assert.equal(r.cutsShort + r.cuts.length, 5);
  if (r.cutsShort) assert.match(leftoverLines(r).join(' '), /Pick (?:that one|those \d) yourself/);
  assert.equal(grouped(r.cuts, r).at(-1).title, 'To get down to 10 cards');
});

// ---------- world 4: a swap that would open or widen a gap is dropped ----------
const W4 = {
  target: 12,
  avg: ['6 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Skullclamp', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors'],
  // Card draw 0 against 2. Artifacts 4 against 3, and every artifact is kept, so a new artifact has none to swap with.
  main: ['5 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Loxodon Warhammer', '1 Bonesplitter', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors'],
  pool: [played('Skullclamp', 0.6, 0.3), played('Mind Stone', 0.4, 0.1)],
  keep: ['Sol Ring', 'Thought Vessel', 'Loxodon Warhammer', 'Bonesplitter'],
};

test('a swap that would open a new gap of 2 or more is dropped, and the block says why', () => {
  const r = swaps(W4);
  assert.equal(r.adds.length, 0);
  assert.equal(r.cuts.length, 0);
  assert.equal(r.stop, 'pair');
  assert.deepEqual(r.unmet.map(u => [u.key, u.left]), [['Card draw', 2]]);
  // The Goblins and Impact Tremors are in the average list: nothing says they should go, and a count alone never does.
  assert.deepEqual(leftoverLines(r), ['Still short: Card draw (2 more). Nothing can make room: every card left is held by your lands or keepers (protection, Game Changers, staples, Keep), or has no reason of its own to go (a count alone is none). Cards that would fill it are below: you pick what goes.']);
  assert.deepEqual(r.options.map(o => [o.key, o.items.map(i => i.name)]), [['Card draw', ['Skullclamp', 'Mind Stone']]]);
  assert.equal(r.options[0].items[0].kind, 'option');
  // Without the kept cards the same add goes through, swapped for a spare artifact.
  const free = swaps({ ...W4, keep: [] });
  assert.equal(free.adds[0].name, 'Skullclamp');
  // Card draw is now level: nothing is "still short".
  assert.deepEqual(free.unmet, []);
  assert.ok(!leftoverLines(free).some(l => /Still short/.test(l)));
  assert.equal(free.cuts[0].type, 'Artifact');
});

test('a swap that would widen a gap that is already there is dropped', () => {
  // Artifacts already 2 over (every artifact kept): one more artifact would make it 3.
  const r = swaps({
    ...W4,
    main: ['5 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Arcane Signet', '1 Loxodon Warhammer', '1 Bonesplitter', '1 Goblin Warchief', '1 Impact Tremors'],
    keep: ['Sol Ring', 'Thought Vessel', 'Arcane Signet', 'Loxodon Warhammer', 'Bonesplitter'],
  });
  assert.equal(r.gaps.over.find(g => g.key === 'Artifact').diff, 2);
  assert.equal(r.adds.length, 0);
  assert.equal(r.stop, 'pair');
});

// ---------- worlds 5 and 6: nothing to do ----------
const W5 = {
  target: 10,
  avg: ['5 Mountain', '1 Sol Ring', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors', '1 Lightning Bolt'],
  main: ['5 Mountain', '1 Sol Ring', '1 Loxodon Warhammer', '1 Bonesplitter', '1 Goblin Warchief', '1 Goblin Chieftain'],
};

test('more of something than the average, nothing short, right size: nothing suggested, and it says why', () => {
  const r = swaps(W5);
  assert.equal(r.gaps.over.length, 1);
  assert.equal(r.adds.length + r.cuts.length, 0);
  assert.equal(r.quiet, false);
  assert.equal(quietLine(r), 'Nothing is 2 or more short, so there is nothing to add, and your list is the right size, so nothing has to go. Running more of something than the average is not a fault by itself.');
  assert.equal(countLine(r), '');
});

test('no gap at all and the right size: nothing to cut or add', () => {
  const r = swaps({ ...W5, main: W5.avg });
  assert.equal(r.quiet, true);
  assert.equal(r.adds.length + r.cuts.length, 0);
  assert.equal(quietLine(r), 'No role, card type or land count is 2 or more off the average, and your list is the right size. Nothing has to change.');
  assert.deepEqual(leftoverLines(r), []);
  assert.deepEqual(r.ideas, []);
});

test('nothing to change: up to 4 less-played ideas tied to the commander, each interacting or using the plan', () => {
  const pool = [
    played('Chaos Warp', 0.1, 0.2),            // removal, few decks, tied: an idea
    played('Goblin Bombardment', 0.6, 0.5),    // most decks run it: not "less played"
    played('Shared Animosity', 0.1, 0.05),     // too loosely tied (synergy under 0.15)
    played('Impact Tremors', 0.1, 0.3),        // tied and rare, but neither interacts nor uses a plan
  ];
  const r = swaps({ ...W5, main: W5.avg, pool, identity: ['R'] });
  assert.deepEqual(r.ideas.map(i => i.name), ['Chaos Warp']);
  assert.match(r.ideas[0].why[0], /^It answers a threat: "The owner of target permanent/);
  assert.ok(r.ideas[0].why.includes('Less played: few decks run it, so opponents expect it less.'));
  assert.match(quietLine(r), /here are a few ideas: nothing has to go for them\.$/);
  // Skip takes an idea away too.
  assert.deepEqual(swaps({ ...W5, main: W5.avg, pool, skip: ['Chaos Warp'] }).ideas, []);
});

// ---------- world 7: open slots ----------
const W7 = {
  target: 12,
  avg: ['6 Mountain', '1 Sol Ring', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Siege-Gang Commander', '1 Lightning Bolt', '1 Impact Tremors'],
  main: ['6 Mountain', '1 Sol Ring', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors'],
  pool: [played('Siege-Gang Commander', 0.6, 0.45), played('Lightning Bolt', 0.55, 0.05), played('Shared Animosity', 0.4, 0.3)],
};

test('open slots: adds alone, the rows 2 or more short first', () => {
  const r = swaps(W7);
  assert.deepEqual(names(r.adds), ['Siege-Gang Commander', 'Lightning Bolt']);
  assert.equal(r.cuts.length, 0);
  assert.equal(countLine(r), '2 in, none out: that brings you to 12 cards. Removal 0 to 2 (average 2), Creatures 2 to 3 (average 3), Instants 0 to 1 (average 1). No swap opens a new gap or widens one.');
});

test('open slots left after the gaps are closed go to a card type the list is under on', () => {
  const r = swaps({ ...W7, main: ['6 Mountain', '1 Sol Ring', '1 Goblin Warchief', '1 Goblin Chieftain'] });
  const slot = r.adds.find(s => s.slot);
  assert.equal(slot.name, 'Shared Animosity');
  assert.equal(slot.group, 'slot');
  // What the card does leads; the open slot follows.
  assert.match(slot.why[0], /^An enchantment: "/);
  assert.ok(slot.why.includes('Your list has 9 cards, so this needs no cut. Enchantments: 0 now, 1 after the swaps, the average runs 1.'), slot.why.join(' | '));
  assert.equal(grouped(r.adds, r).at(-1).title, 'Room in your list');
});

test('open slots no card can fill are said plainly', () => {
  const r = swaps({ ...W7, pool: [] });
  assert.equal(r.adds.length, 0);
  assert.equal(r.slotsLeft, 2);
  assert.ok(leftoverLines(r).includes('2 slots still open: no card in your sideboard or on EDHREC\'s page fills a row you are under on.'));
});

// ---------- world 8: the first batch ----------
test(`no more than ${MAX_ROWS} cards per list: the rest comes after the next compare`, () => {
  const r = swaps({
    target: 10,
    avg: ['10 Mountain'],
    main: ['10 Mountain', '1 Loxodon Warhammer', '1 Bonesplitter', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors',
      '1 Shared Animosity', '1 Final Fortune', '1 Blood Moon', '1 Ephemerate', '1 Cloudshift'],
  });
  assert.equal(r.cuts.length, MAX_ROWS);
  assert.equal(r.stop, 'cap');
  assert.deepEqual(leftoverLines(r), ['This is the first batch. Make these swaps, paste the new list and compare again for the rest.']);
});

// ---------- world 9: brackets ----------
// Tutors 0 against 2. Three Game Changers already in the list. Gamble and Enlightened Tutor (both Game Changers)
// wait in the sideboard; Goblin Matron (a tutor, not a Game Changer) is on EDHREC's page.
const W9 = {
  target: 10,
  identity: ['R', 'W'],
  avg: ['4 Mountain', '2 Goblin Matron', '1 Smothering Tithe', '1 Rhystic Study', "1 Jeska's Will", '1 Goblin Warchief'],
  main: ['4 Mountain', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Loxodon Warhammer', '1 Smothering Tithe', '1 Rhystic Study', "1 Jeska's Will"],
  side: ['1 Gamble', '1 Enlightened Tutor'],
  pool: [played('Goblin Matron', 0.5, 0.4)],
};

test('brackets: no fourth Game Changer in Bracket 3, nor with "All decks" for a list that sits in Bracket 3', () => {
  for (const bracket of [bracketByNumber(3), null]) {
    const r = swaps({ ...W9, bracket });
    assert.deepEqual(names(r.adds), ['Goblin Matron'], String(bracket?.number));
    // Tutors end 1 under: the bars call that level, so no "still short" line.
    assert.deepEqual(leftoverLines(r), []);
  }
});

test('brackets: a Game Changer is fine in Bracket 4, and its reason says which one it is', () => {
  // Goblin Matron skipped, so a Game Changer from the sideboard is next (the sideboard gets no head start).
  const r = swaps({ ...W9, bracket: bracketByNumber(4), skip: ['Goblin Matron'] });
  assert.equal(r.adds[0].name, 'Gamble');
  assert.ok(r.adds[0].why.includes('A Game Changer, your 4th: Bracket 4 allows up to 6.'));
});

test('brackets: none at all in Brackets 1 and 2', () => {
  const r = swaps({ ...W9, bracket: bracketByNumber(2), main: W9.main.map(l => l.replace(/Smothering Tithe|Rhystic Study|Jeska's Will/, 'Plains')) });
  assert.ok(!r.adds.some(s => s.gameChanger));
});

test('brackets (14 Dec 2026): one extra-turn card fits every bracket, mass land denial only Bracket 5', () => {
  const base = { target: 8, avg: ['6 Mountain', '1 Impact Tremors', '1 Lightning Bolt'], main: ['6 Mountain'], pool: [played('Final Fortune', 0.1, 0.05), played('Blood Moon', 0.1, 0.02)] };
  const at = (n) => names(swaps({ ...base, bracket: bracketByNumber(n) }).adds).sort();
  assert.deepEqual(at(1), ['Final Fortune']);
  assert.deepEqual(at(2), ['Final Fortune']);
  assert.deepEqual(at(3), ['Final Fortune']);
  assert.deepEqual(at(4), ['Final Fortune']);
  assert.deepEqual(at(5), ['Blood Moon', 'Final Fortune']);
});

// ---------- world 13: which board wipe to add ----------
// Average (10): 6 Plains, 2 board wipes, Sol Ring, Goblin Chieftain. The list: 6 Plains, Sol Ring, Goblin Chieftain and two
//   more creatures, so 2 wipes short. Ori is in the most decks but clears only artifacts and enchantments; Kindred Judgment
//   clears creatures but costs 7; Settle the Wreckage clears creatures for 4.
const W13 = {
  target: 10, identity: ['R', 'W'],
  avg: ['6 Plains', '1 Settle the Wreckage', '1 Kindred Judgment', '1 Sol Ring', '1 Goblin Chieftain'],
  main: ['6 Plains', '1 Sol Ring', '1 Goblin Chieftain', '1 Goblin Warchief', '1 Goblin Matron'],
  pool: [played('Ori, Plate Stacker', 0.62, 0.55), played('Kindred Judgment', 0.06, 0.04), played('Settle the Wreckage', 0.15, 0.12)],
};

test('wipes: one that clears creatures comes before one that does not, and a cheaper one before a 7-mana one', () => {
  const r = swaps(W13);
  // Settle comes in for Goblin Warchief; that leaves board wipes 1 under, which reads level, so nothing more.
  // (Goblin Matron is a tutor: a tutor only goes when the list runs 2 or more extra.)
  assert.deepEqual(names(r.adds), ['Settle the Wreckage']);
  const kj = swaps({ ...W13, skip: ['Settle the Wreckage'] }).adds[0];
  assert.equal(kj.name, 'Kindred Judgment');
  assert.ok(kj.why.includes('It costs 7 mana, so it comes late in a game.'), kj.why.join(' | '));
  // Offered on its own, Ori says what it clears.
  const ori = swaps({ ...W13, pool: [played('Ori, Plate Stacker', 0.62, 0.55)] }).adds.find(s => s.name === 'Ori, Plate Stacker');
  assert.ok(ori.why.includes('It clears artifacts and enchantments, not creatures.'), ori.why.join(' | '));
});

test('wipes: a creature wipe beats Ori even when Ori, a creature, also fills a creature shortfall', () => {
  // Creatures 1 against 3 and board wipes 0 against 2: Ori would close both rows, Settle only one.
  const r = swaps({ ...W13, avg: ['4 Plains', '1 Settle the Wreckage', '1 Kindred Judgment', '1 Goblin Chieftain', '1 Goblin Warchief', '1 Goblin Matron'],
    main: ['4 Plains', '1 Goblin Chieftain', '1 Sol Ring', '1 Thought Vessel', '1 Mind Stone'], target: 9, side: ['1 Settle the Wreckage'],
    pool: [played('Ori, Plate Stacker', 0.62, 0.55), played('Settle the Wreckage', 0.15, 0.12)] });
  assert.equal(r.adds[0].name, 'Settle the Wreckage', names(r.adds).join(', '));
});

test('over size, when no card has a reason of its own, a card whose going leaves no row under the average is cut', () => {
  // Tutors 2 against 0, two over: nothing is cut for the tutor count, but the list has to get to size, so the cards
  // nothing holds are named: each says nothing else stood out, and what it does in its own words.
  const r = swaps({ target: 5, identity: ['R', 'W'], avg: ['4 Mountain', '1 Goblin Chieftain', '1 Lightning Bolt'], main: ['4 Mountain', '1 Siege-Gang Commander', '1 Goblin Matron', "1 Steelshaper's Gift"] });
  // Both are tutors, 2 against 0: nothing else can go, and cutting them leaves no row under the average, so both
  // are named as size cuts (a real cut, not "pick yourself"), each saying so and what it does.
  assert.equal(r.cuts.length, 2, names(r.cuts).join(', '));
  for (const c of r.cuts) {
    assert.equal(c.spare, true);
    assert.match(c.why[0], /^Nothing else stood out, and cutting it leaves none of its own rows under the average\. It is a tutor \(Tutors: .*\)\. It finds a card: ".*"/, c.why[0]);
  }
  assert.deepEqual(r.couldGo, []);
});

test('cuts: never from a card type the list runs under the average on (the adds may be filling it)', () => {
  // Artifacts 2 against 4 and removal 0 against 2: Bonesplitter must not go to make room for the adds.
  const r = swaps({ target: 8, avg: ['4 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Skullclamp', '1 Bonesplitter', '1 Lightning Bolt', '1 Chaos Warp'],
    main: ['4 Mountain', '1 Sol Ring', '1 Bonesplitter', '1 Goblin Chieftain', '1 Goblin Warchief'], pool: [played('Lightning Bolt', 0.5, 0.1), played('Chaos Warp', 0.5, 0.1)] });
  assert.ok(r.adds.length);
  assert.ok(!names(r.cuts).includes('Bonesplitter'), names(r.cuts).join(', '));
});

// ---------- worlds 11 and 12: lands ----------
const W11 = {
  target: 12,
  avg: ['7 Mountain', "1 Rogue's Passage", '1 Sol Ring', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors'],
  main: ['5 Mountain', '1 Sol Ring', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors', '1 Shared Animosity', '1 Loxodon Warhammer', '1 Bonesplitter'],
  pool: [played("Rogue's Passage", 0.3, 0.06)],
};

test('lands: a land shortfall is filled with lands, basics only as many as the average list runs more of', () => {
  const r = swaps(W11);
  assert.deepEqual(names(r.adds), ["Rogue's Passage", '2 Mountain']);
  assert.ok(r.adds[1].why.includes('The average list runs 7 Mountain; you run 5.'));
  assert.ok(!r.cuts.some(s => s.type === 'Land'));
});

const W12 = {
  target: 10,
  avg: ['5 Mountain', "1 Rogue's Passage", '1 Sol Ring', '1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Bombardment'],
  main: ['7 Mountain', "1 Rogue's Passage", '1 Sol Ring', '1 Lightning Bolt'],
  pool: [played('Chaos Warp', 0.5, 0.03), played('Goblin Bombardment', 0.5, 0.42)],
};

test('lands: a land leaves only when the list runs 2 or more lands over, and a basic only down to the average list\'s count', () => {
  // At the right size a land count is no reason to cut a land the player chose: nothing goes, the adds are offered.
  const r = swaps(W12);
  assert.deepEqual(names(r.cuts), []);
  assert.deepEqual(r.options.flatMap(o => o.items.map(i => i.name)).sort(), ['Chaos Warp', 'Goblin Bombardment']);
  // Over size, a basic the list runs more of than the average list may go for size, down to that count.
  const over = swaps({ ...W12, main: ['8 Mountain', "1 Rogue's Passage", '1 Sol Ring', '1 Lightning Bolt'] });
  assert.deepEqual(names(over.cuts), ['Mountain']);
  // Its own reason leads with the land counts (the Cut heading says one has to go, the row does not repeat it).
  assert.equal(over.cuts[0].why[0], 'You run 8 Mountain and 9 lands; the average list runs 5 Mountain and 6 lands.');
  // One land over is not enough to cut one.
  const one = swaps({ ...W12, main: ['6 Mountain', "1 Rogue's Passage", '1 Sol Ring', '1 Lightning Bolt', '1 Bonesplitter'] });
  assert.ok(!one.cuts.some(s => s.type === 'Land'));
});

// ---------- who the commanders are ----------
test('frame: a partner pair plays 98 cards in both colour identities; a paste\'s own commander decides', () => {
  const pair = frameOf({ searched: ['Thrasios, Triton Hero', 'Tymna the Weaver'], cards: CARD_MAP });
  assert.equal(pair.target, 98);
  assert.deepEqual([...pair.identity].sort(), ['B', 'G', 'U', 'W']);
  const one = frameOf({ searched: ['Krenko, Mob Boss'], pasted: ['Krenko, Mob Boss'], cards: CARD_MAP });
  assert.equal(one.target, 99);
  assert.deepEqual(one.identity, ['R']);
  assert.deepEqual(frameOf({ searched: ['Nobody We Know'], cards: CARD_MAP, fallback: ['G'] }).identity, ['G']);
  assert.equal(frameOf({ searched: ['Nobody We Know'], cards: CARD_MAP }).identity, null);
});

test('names: front face, any accents, any case are one card', () => {
  assert.equal(swapKey('Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'), swapKey('fable of the mirror-breaker'));
  assert.equal(swapKey('Dáin of the Ancient Halls'), 'dain of the ancient halls');
  // A paste that names only the front face still counts as running the card.
  const r = swaps({ ...W12, identity: ['R', 'W'], main: [...W12.main.slice(1), '6 Mountain', '1 Wear'], pool: [...W12.pool, played('Wear // Tear', 0.4, 0.3)] });
  assert.ok(!names(r.adds).includes('Wear // Tear'));
});

test(`EDHREC samples under ${SMALL_SAMPLE} decks are marked rough`, () => {
  assert.equal(swaps({ ...W1, pool: W1.pool.map(p => ({ ...p, of: 25, decks: Math.min(p.decks, 25) })) }).rough, true);
  assert.equal(swaps({ ...W1, pool: W1.pool.map(p => ({ ...p, of: SMALL_SAMPLE, decks: Math.min(p.decks, SMALL_SAMPLE) })) }).rough, false);
  assert.equal(swaps(W1).sample, 1000);
});

test('card pictures: the small one and the sharp one, front face for a two-faced card, none when Scryfall has none', () => {
  const tithe = asSlim(SWAP_CARDS.find(c => c.name === 'Smothering Tithe'));
  assert.match(tithe.image, /^https:\/\/cards\.scryfall\.io\/small\//);
  assert.equal(tithe.image_normal, tithe.image.replace('/small/', '/normal/'));
  const faces = slim({ name: 'A // B', card_faces: [{ type_line: 'Instant', image_uris: { small: 's.jpg', normal: 'n.jpg' } }, { type_line: 'Land' }] });
  assert.deepEqual([faces.image, faces.image_normal], ['s.jpg', 'n.jpg']);
  assert.deepEqual([asSlim(CARDS[0]).image, asSlim(CARDS[0]).image_normal], [null, null]);
});

test('cuts: a card that protects the board (hexproof, indestructible, shroud, phasing) is never offered as a cut', () => {
  const r = swaps({ target: 11, identity: ['R', 'W'], avg: ['11 Mountain'], main: ['10 Mountain', '1 Restoration Magic', '1 Final Fortune', '1 Lightning Greaves', '1 Swiftfoot Boots'] });
  assert.deepEqual(names(r.cuts), ['Final Fortune']);
  assert.equal(r.cutsShort, 2);
});

test('rows still 2 or more over after the swaps are named, with why nothing is cut for them', () => {
  // Final Fortune (no role, not in the average list, not on EDHREC's page) is the one card with a reason to go.
  const r = swaps({ ...W7, main: ['6 Mountain', '1 Sol Ring', '1 Goblin Warchief', '1 Final Fortune', '1 Bonesplitter', '1 Loxodon Warhammer'], keep: ['Bonesplitter', 'Loxodon Warhammer'] });
  assert.ok(r.adds.length && r.cuts.length);
  assert.deepEqual(r.overLeft.map(o => [o.key, o.count, o.avg]), [['Artifact', 3, 1]]);
  assert.ok(leftoverLines(r).includes('Still over: Artifacts (3, average 1). That alone is no reason to cut.'));
});

test('adds: inside a synergy step, a card that interacts comes first, then the card fewer decks play; a rare one says so', () => {
  // Two artifacts with no role and no tie to Godo make room for both adds.
  const run = (bomb, warp) => swaps({ ...W12, main: ['5 Mountain', "1 Rogue's Passage", '1 Sol Ring', '1 Lightning Bolt', '1 Bonesplitter', '1 Loxodon Warhammer'], pool: [played('Chaos Warp', warp, 0.03), played('Goblin Bombardment', bomb, 0.05)] }).adds;
  const r = run(0.1, 0.5);
  const isRemoval = r.find(s => s.name === 'Goblin Bombardment').roles.includes('Removal');
  // Chaos Warp is removal. Bombardment only goes first when it interacts too and fewer decks play it.
  assert.deepEqual(names(r), isRemoval ? ['Goblin Bombardment', 'Chaos Warp'] : ['Chaos Warp', 'Goblin Bombardment']);
  assert.deepEqual(names(run(0.5, 0.1)), ['Chaos Warp', 'Goblin Bombardment']);
  const bomb = r.find(s => s.name === 'Goblin Bombardment');
  assert.equal(bomb.lessPlayed, true);
  assert.ok(bomb.why.includes('Less played: few decks run it, so opponents expect it less.'), bomb.why.join(' | '));
  assert.equal(r.find(s => s.name === 'Chaos Warp').lessPlayed, false);
});

test('cuts: a role surplus is a count, so no card of it is cut at the right size; over size one may go when that leaves no row under the average', () => {
  // Tutors 2 against 0, removal 0 against 2, right size: both tutors stay (Tezzeret as zac's 7th tutor), and the
  // removal is offered for the player to pick a cut.
  const base = { target: 6, identity: ['R', 'W'], avg: ['4 Mountain', '1 Lightning Bolt', '1 Chaos Warp'],
    main: ['4 Mountain', '1 Goblin Matron', "1 Steelshaper's Gift"], pool: [played('Lightning Bolt', 0.5, 0.1), played('Chaos Warp', 0.5, 0.1)] };
  const r = swaps(base);
  assert.deepEqual(names(r.cuts), []);
  assert.deepEqual(r.options.map(o => o.key), ['Removal']);
  assert.deepEqual(r.couldGo, []);
  // One over: a card has to go. Nothing has a reason of its own, so one tutor goes because its going leaves tutors
  // still at or above the average (1 against 0); it says so, and the list is then at size.
  const over = swaps({ ...base, target: 5 });
  assert.equal(over.cuts.length, 1);
  assert.ok(['Goblin Matron', "Steelshaper's Gift"].includes(over.cuts[0].name));
  assert.match(over.cuts[0].why[0], /leaves none of its own rows under the average/);
  assert.deepEqual(over.couldGo, []);
});

// ---------- the plan (a direction) ----------
test('plan words: a card that uses the subject counts; one that destroys or exiles it does not; reminder text does not', () => {
  const card = (n) => asSlim([...CARDS, ...SWAP_CARDS].find(c => c.name === n));
  assert.equal(usesPlan(card("Steelshaper's Gift"), 'equipment'), true);
  assert.equal(usesPlan(card('Cloud, Midgar Mercenary'), 'equipment'), true);
  assert.equal(usesPlan(card("Sigarda's Aid"), 'equipment'), true);
  assert.equal(usesPlan(card('Bonesplitter'), 'equipment'), true);          // from the type line
  assert.equal(usesPlan(card('Vandalblast'), 'artifacts'), false);          // "Destroy target artifact"
  assert.equal(usesPlan(card('Lightning Bolt'), 'equipment'), false);
  assert.equal(usesPlan(card('Goblin Matron'), 'no-such-direction'), false);
  // "Artifacts": the card type on the type line is the table's Artifacts row, not the plan; rules text that uses
  // artifacts is. (Craterclaw Colossus, real Scryfall oracle text.)
  assert.equal(usesPlan(card('Bonesplitter'), 'artifacts'), false);
  const craterclaw = { name: 'Craterclaw Colossus', type_line: 'Artifact Creature — Beast Construct',
    oracle_text: 'Haste\nWhen this creature enters, creatures you control gain trample and get +X/+0 until end of turn, where X is the number of artifacts you control.' };
  assert.equal(usesPlan(craterclaw, 'artifacts'), true);
  assert.equal(usesPlan(craterclaw, 'equipment'), false);
  // The plan line quotes the whole first ability that uses the plan, reminder text left out.
  assert.equal(planSentence(craterclaw, 'artifacts'), craterclaw.oracle_text.split('\n')[1]);
  assert.equal(planSentence(card('Bonesplitter'), 'equipment'), 'Equipped creature gets +2/+0.');
  assert.equal(planSentence(card('Vandalblast'), 'artifacts'), '');
});

test('plan: a card that uses the direction is never cut, and the stop line says that is why', () => {
  // World 1 cuts artifacts (Loxodon Warhammer, Bonesplitter) to make room. With Equipment picked they stay.
  const plain = swaps(W1);
  assert.ok(names(plain.cuts).some(n => n === 'Loxodon Warhammer' || n === 'Bonesplitter'), names(plain.cuts).join(', '));
  const r = swaps({ ...W1, theme: { slug: 'equipment', value: 'Equipment' } });
  assert.ok(!names(r.cuts).includes('Loxodon Warhammer') && !names(r.cuts).includes('Bonesplitter'), names(r.cuts).join(', '));
  assert.equal(r.plan.slug, 'equipment');
  if (r.stop === 'pair') assert.match(leftoverLines(r).join(' '), /held by [^.]*your Equipment plan/);
});

test('plan on "All decks": the top-5 EDHREC direction the list itself uses most, 5 cards or more', () => {
  const main = ['5 Mountain', '1 Bonesplitter', '1 Loxodon Warhammer', '1 Lightning Greaves', '1 Swiftfoot Boots', "1 Steelshaper's Gift", '1 Goblin Warchief'];
  const themes = [{ slug: 'goblins', value: 'Goblins', count: 900 }, { slug: 'equipment', value: 'Equipment', count: 300 }];
  const r = swaps({ avg: ['5 Mountain', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Goblin Matron', '1 Sol Ring', '1 Lightning Bolt', '1 Chaos Warp'], main, themes, identity: ['R', 'W'], target: 11 });
  assert.equal(r.plan?.slug, 'equipment');        // goblins has no plan words; equipment: 5 cards
  assert.equal(r.plan.cards, 5);
  const few = swaps({ avg: ['5 Mountain', '1 Goblin Warchief'], main: ['5 Mountain', '1 Bonesplitter'], themes, target: 6 });
  assert.equal(few.plan, null);                    // 1 card is not a plan
});

test('adds: a wipe that names a type says which creatures it spares', () => {
  // Kindred Judgment in the sideboard; three Goblins in the list (Krenko is a Goblin). The sideboard gets no head
  // start, so Settle the Wreckage (EDHREC, cheaper) is skipped to bring Kindred Judgment up.
  const r = swaps({ ...W13, commander: 'Krenko, Mob Boss', side: ['1 Kindred Judgment'], skip: ['Settle the Wreckage'], main: ['5 Plains', '1 Final Fortune', '1 Sol Ring', '1 Goblin Chieftain', '1 Goblin Warchief', '1 Goblin Matron'] });
  assert.equal(r.adds[0].name, 'Kindred Judgment');
  assert.deepEqual(names(r.cuts), ['Final Fortune']);   // never a Goblin: Krenko counts them
  // What it does leads, and the type it spares joins it in the same line.
  assert.match(r.adds[0].why[0], /^It clears the board: ".*" Name Goblin: it spares your 3 Goblins\.$/, r.adds[0].why[0]);
  assert.ok(r.adds[0].why.indexOf('It costs 7 mana, so it comes late in a game.') > 0);   // a drawback never leads
});

test('the stop line names each real cause: a card type 2 or more short, and a favourite', () => {
  // Card draw 0 against 2. Enchantments 1 against 3, so Impact Tremors stays (its type started 2 short); the
  // artifacts are kept and the Mountains are lands. Final Fortune (an instant the average does not run) makes room
  // for one card-draw artifact; the second has nothing left to swap with.
  const W = { target: 11,
    avg: ['4 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Skullclamp', '1 Thought Vessel', '1 Loxodon Warhammer', '1 Impact Tremors', '1 Shared Animosity', '1 Blood Moon'],
    main: ['5 Mountain', '1 Sol Ring', '1 Thought Vessel', '1 Loxodon Warhammer', '1 Bonesplitter', '1 Impact Tremors', '1 Final Fortune'],
    pool: [played('Skullclamp', 0.6, 0.3), played('Mind Stone', 0.4, 0.1)],
    keep: ['Sol Ring', 'Thought Vessel', 'Loxodon Warhammer', 'Bonesplitter'] };
  const r = swaps(W);
  assert.deepEqual(names(r.cuts), ['Final Fortune']);
  assert.match(leftoverLines(r)[0], /^Still short: Enchantments \(2 more\)\. Nothing else can make room: every card left is held by a short card type, your lands or keepers/);
  // The same list with the artifacts set as favourites instead of kept: the line says so.
  const f = swaps({ ...W, keep: [], always: W.keep });
  assert.deepEqual(names(f.cuts), ['Final Fortune']);
  assert.match(leftoverLines(f)[0], /favourites\.$/);
  assert.ok(!/keepers/.test(leftoverLines(f)[0]));
});

test('the stop line names the real reasons: a type 1 under can give a card when the add fills that type', () => {
  // Board wipes 0 against 2, Creatures 2 against 3. Ori (a creature wipe, in the sideboard) comes in and a creature
  // with no role makes room: Creatures end level-minus-one, no new gap. The old rule (never from a type the list
  // started under on) refused every cut here and said no swap could close the gap, which was untrue.
  const r = swaps({ target: 10, identity: ['R', 'W'],
    avg: ['5 Plains', '1 Settle the Wreckage', '1 Kindred Judgment', '1 Goblin Warchief', '1 Llanowar Elves', '1 Felidar Guardian'],
    // Goblin Chieftain: a creature with no role that the average list does not run, so it has a reason to go.
    main: ['5 Plains', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel'],
    side: ['1 Ori, Plate Stacker'], keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel'] });
  assert.deepEqual(names(r.adds), ['Ori, Plate Stacker']);
  assert.equal(r.cuts.length, 1);
  assert.equal(r.cuts[0].type, 'Creature');
  // Board wipes end 1 under, which the bars call level: no "still short" line.
  assert.ok(!leftoverLines(r).some(l => /Still short/.test(l)));
});

test('Dáin counts Dwarves: no Dwarf is cut; and two directions within 3 cards are both protected', () => {
  // Dáin's real text counts "the number of Dwarves you control". Equipment 6 cards, Tokens 5: within 3, so both
  // are the plan on "All decks", and a one-card lead never decides which half of the list is cut.
  const themes = [{ slug: 'equipment', value: 'Equipment', count: 147 }, { slug: 'tokens', value: 'Tokens', count: 60 }];
  const main = ['4 Plains', '1 Bonesplitter', '1 Loxodon Warhammer', '1 Lightning Greaves', '1 Swiftfoot Boots', "1 Sigarda's Aid", "1 Steelshaper's Gift",
    '1 Siege-Gang Commander', '1 Smothering Tithe', '1 Generous Gift', '1 Stroke of Midnight', '1 Fable of the Mirror-Breaker',
    '1 Ori, Plate Stacker', '1 Thorin, Mountain-king', '1 Final Fortune', '1 Impact Tremors'];
  // The average list: the same cards, with two board wipes where Final Fortune and Impact Tremors are.
  const avg = [...main.filter(l => !/Final Fortune|Impact Tremors/.test(l)), '1 Settle the Wreckage', '1 Kindred Judgment'];
  const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], themes, target: 19, main,
    avg,
    side: ['1 Settle the Wreckage', '1 Kindred Judgment'] });
  assert.equal(r.tribe, 'Dwarf');
  assert.deepEqual(r.plan.plans.map(p => p.slug), ['equipment', 'tokens']);
  assert.equal(r.plan.value, 'Equipment and Tokens');
  for (const n of ['Ori, Plate Stacker', 'Thorin, Mountain-king', 'Siege-Gang Commander', 'Smothering Tithe', 'Bonesplitter', "Steelshaper's Gift"]) {
    assert.ok(!names(r.cuts).includes(n), n);
  }
  assert.deepEqual(names(r.adds), ['Settle the Wreckage', 'Kindred Judgment']);
  assert.deepEqual(names(r.cuts).sort(), ['Final Fortune', 'Impact Tremors']);
  // Picking one direction protects only that one (plus the Dwarves).
  const picked = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], themes, target: 19, main,
    avg,
    side: ['1 Settle the Wreckage', '1 Kindred Judgment'], theme: { slug: 'equipment', value: 'Equipment' } });
  // The picked one leads, and the list's own leading directions stay protected too.
  assert.deepEqual(picked.plan.plans.map(p => p.slug), ['equipment', 'tokens']);
  assert.equal(picked.plan.mixed, true);
});

test('a commander that wins by attacking keeps its engine: an extra combat is never cut for a count', () => {
  // Dáin: "Whenever Dáin attacks, …". Seize the Day (real text: "there is an additional combat phase") stays;
  // Final Fortune, with no such text, makes room for the one wipe that fits.
  const main = ['6 Plains', '1 Sol Ring', '1 Thought Vessel', '1 Seize the Day', '1 Final Fortune'];
  const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 10, main,
    avg: ['5 Plains', '1 Sol Ring', '1 Thought Vessel', '1 Settle the Wreckage', '1 Kindred Judgment', '1 Wrath of God'],
    side: ['1 Settle the Wreckage', '1 Kindred Judgment'], keep: ['Sol Ring', 'Thought Vessel'] });
  assert.deepEqual(names(r.cuts), ['Final Fortune']);
  assert.match(leftoverLines(r)[0], /Dáin's extra attacks/);
});

test('a card the commander\'s own decks lean on is never cut for a surplus: The Arkenstone for Dáin', () => {
  // Real text: an anthem, a card each end step, and a tutor (Seek the Heart). Tutors run 2 against 0 and card draw
  // 3 against 1. EDHREC (6 Dec): 74% of Dáin decks, synergy +0.67. It is never cut, nor offered under "Could go".
  const W = { commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 10,
    main: ['5 Plains', '1 The Arkenstone // Seek the Heart', '1 Enlightened Tutor', '1 Skullclamp', '1 Mind Stone', '1 Sol Ring'],
    avg: ['5 Plains', '1 Sol Ring', '1 Settle the Wreckage', '1 Kindred Judgment', '1 Mind Stone', '1 Thought Vessel'],
    side: ['1 Settle the Wreckage', '1 Kindred Judgment'] };
  const over = { ...W, target: 9 };
  const pool = [played('The Arkenstone // Seek the Heart', 0.74, 0.669)];
  assert.deepEqual(names(swaps({ ...W, pool }).cuts), []);
  const leaned = swaps({ ...over, pool });
  assert.ok(!names(leaned.cuts).includes('The Arkenstone // Seek the Heart'), names(leaned.cuts).join(', '));
  assert.ok(!leaned.couldGo.some(c => c.name === 'The Arkenstone // Seek the Heart'), leaned.couldGo.map(c => c.name).join(', '));
  assert.ok(leaned.cuts.length + leaned.couldGo.length >= 1);   // something is still named for the size
  // Without EDHREC's numbers for it the same card may be named or offered: the lean rule is what keeps it off.
  const unknown = swaps(over);
  const named = [...names(unknown.cuts), ...unknown.couldGo.map(c => c.name)];
  assert.ok(named.includes('The Arkenstone // Seek the Heart'), named.join(', '));
});

test('a cut names the add it makes room for, and a type refilled by that add says "still N"', () => {
  // Urza's Incubator ("choose a creature type") works for Dáin's Dwarves, so it stays; with Godo it can go.
  const W = { identity: ['R', 'W'], target: 10,
    main: ['6 Plains', "1 Urza's Incubator", '1 Sol Ring', '1 Thought Vessel', '1 Final Fortune'],
    avg: ['6 Plains', '1 Sol Ring', '1 Thought Vessel', '1 Settle the Wreckage', '1 Kindred Judgment'],
    side: ['1 Settle the Wreckage', '1 Kindred Judgment'], keep: ['Sol Ring', 'Thought Vessel'] };
  const godo = swaps(W);
  const fortune = godo.cuts.find(s => s.name === 'Final Fortune');
  assert.ok(fortune, names(godo.cuts).join(', '));
  assert.match(fortune.why[0], /^To make room for (Settle the Wreckage|Kindred Judgment)\./);
  const dain = swaps({ ...W, commander: 'Dáin of the Ancient Halls' });
  assert.equal(dain.tribe, 'Dwarf');
  assert.ok(!names(dain.cuts).includes("Urza's Incubator"), names(dain.cuts).join(', '));
  assert.ok(names(godo.cuts).includes("Urza's Incubator") || godo.cuts.length === 1);
});

test('the sideboard gets no head start (zac, 7 Dec 2026), and a sideboard add still says so', () => {
  // Ramp runs 2 against 4. Arcane Signet waits in the sideboard; Mind Stone (EDHREC) is ramp and draws a card, so
  // it goes first on its own merits, and no line claims the sideboard card was passed over.
  const base = { identity: ['R', 'W'], target: 10,
    main: ['5 Plains', '1 Sol Ring', '1 Thought Vessel', '1 The Arkenstone // Seek the Heart', '1 Enlightened Tutor', '1 Skullclamp'],
    avg: ['6 Plains', '1 Sol Ring', '1 Thought Vessel', '1 Mind Stone', '1 Arcane Signet'],
    pool: [played('Mind Stone', 0.4, 0.1)], keep: ['Sol Ring', 'Thought Vessel', 'Skullclamp'] };
  const withSide = swaps({ ...base, side: ['1 Arcane Signet'] });
  const without = swaps(base);
  assert.deepEqual(names(withSide.adds), names(without.adds), 'the same adds with or without the sideboard');
  assert.ok(!withSide.adds.some(s => s.why.some(w => /^Ahead of/.test(w))));
  // A sideboard card that does come in carries its flag and its line (Chaos Warp in W1, on its own merits).
  const w = swaps(W1).adds.find(x => x.name === 'Chaos Warp');
  assert.equal(w.side, true);
  assert.ok(w.why.includes('In your sideboard.'));
});

// ---------- round 6 (7 Dec 2026): own reasons, answers kept, a list over size, options ----------

test('answers: favourites are never cut or offered, and a needed role never is either', () => {
  // Removal 5 against 2, 12 cards for 10: two have to go. Lightning Bolt and Chaos Warp as favourites never go and
  // are never offered; Sol Ring fills ramp, which the list is short of, so it never goes either.
  const A = { identity: ['R', 'W'], target: 10,
    avg: ['6 Plains', '1 Swords to Plowshares', '1 Path to Exile', '1 Sol Ring', '1 Mind Stone', '1 Arcane Signet'],
    main: ['6 Plains', '1 Swords to Plowshares', '1 Path to Exile', '1 Generous Gift', '1 Lightning Bolt', '1 Chaos Warp', '1 Sol Ring'],
    pool: [played('Mind Stone', 0.4, 0.1), played('Arcane Signet', 0.45, 0.1)] };
  const held = swaps({ ...A, always: ['Lightning Bolt', 'Chaos Warp'] });
  const named = [...names(held.cuts), ...held.couldGo.map(c => c.name)];
  for (const n of ['Lightning Bolt', 'Chaos Warp', 'Sol Ring']) assert.ok(!named.includes(n), `${n}: ${named.join(', ')}`);
  assert.ok(!names(swaps(A).cuts).includes('Sol Ring'));
});

test('a card type count alone never cuts a card: one with a role or a tie to the commander stays', () => {
  // W1 with Loxodon Warhammer tied to Godo (+8 points): Artifacts still run 2 over, but it is not cut for that.
  const tied = swaps({ ...W1, pool: W1.pool.map(p => (p.name === 'Loxodon Warhammer' ? played('Loxodon Warhammer', 0.2, 0.08) : p)) });
  assert.ok(!names(tied.cuts).includes('Loxodon Warhammer'), names(tied.cuts).join(', '));
  // Every cut that is not for a role surplus leads with its own reason, not a count.
  for (const c of swaps(W1).cuts) assert.match(c.why[0], /It fills no role/, c.why[0]);
});

test('over size with nothing that can go: the line says so, and never blames the sideboard', () => {
  // 11 cards for 10. Ramp 1 against 3, with Arcane Signet in the sideboard; every other card is held.
  const O = { identity: ['R'], target: 10, avg: ['6 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Arcane Signet', '1 Lightning Bolt'],
    main: ['7 Mountain', '1 Sol Ring', '1 Lightning Bolt', '1 Lightning Greaves', '1 Swiftfoot Boots'], side: ['1 Arcane Signet'],
    keep: ['Lightning Greaves', 'Swiftfoot Boots'] };
  const r = swaps(O);
  assert.equal(r.stop, 'size');
  assert.deepEqual(leftoverLines(r), [
    'Still short: Ramp (2 more). Your list is over 10, so nothing comes in until a card goes. Cards that would fill it are below: you pick what goes.',
    'Your list is still 1 over 10. Nothing can go: every card left is held by a role you need, your lands or keepers (protection, Game Changers, staples, Keep). Pick that one yourself. Or tap Undo and the app cuts again.',
  ]);
  assert.ok(!leftoverLines(r).some(l => /hold no card/.test(l)));
  // Every card has a reason to stay: Lightning Bolt is the only answer (the answers rule holds it), Sol Ring the only
  // ramp, the rest are Keeps. Nothing is cut or offered.
  assert.deepEqual(r.couldGo, []);
  assert.deepEqual(names(r.cuts), []);
  assert.deepEqual(r.options.map(o => [o.key, o.items.map(i => i.name)]), [['Ramp', ['Arcane Signet']]]);
  assert.ok(r.options[0].items[0].why.includes('In your sideboard.'));
});

test('plan words: a card naming itself is not on the plan; infect, proliferate and +1/+1 counters are plans', () => {
  const art = { type_line: 'Artifact', oracle_text: 'This artifact enters with three wish counters on it.' };
  assert.equal(usesPlan(art, 'artifacts'), false);
  assert.equal(usesPlan({ type_line: 'Creature — Phyrexian', oracle_text: 'Toxic 1' }, 'infect'), true);
  assert.equal(usesPlan({ type_line: 'Creature — Spirit', oracle_text: 'Whenever this creature attacks, proliferate.' }, 'proliferate'), true);
  assert.equal(usesPlan({ type_line: 'Creature — Elf', oracle_text: 'Put a +1/+1 counter on target creature.' }, 'plus-1-plus-1-counters'), true);
});

test('the stop line names the tribe once: a plan that already names Dwarves is enough', () => {
  const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 10, theme: { slug: 'dwarves', value: 'Dwarves' },
    avg: ['5 Plains', '1 Sol Ring', '1 Settle the Wreckage', '1 Kindred Judgment', '1 Mind Stone', '1 Thought Vessel'],
    main: ['5 Plains', '1 Sol Ring', '1 Thorin, Mountain-king', '1 Mind Stone', '1 Thought Vessel', '1 Skullclamp'],
    side: ['1 Settle the Wreckage'], keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel', 'Skullclamp'] });
  const line = leftoverLines(r).join(' ');
  assert.ok(r.plan && /Dwarves/.test(r.plan.value), JSON.stringify(r.plan));
  assert.ok(line, 'a stop line is shown');
  assert.equal((line.match(/Dwarves/g) || []).length, 1, line);
});

test('over size, the plan fallback in Could go never offers a card of the counted type or an attack engine', () => {
  // Dáin, Equipment picked, 13 cards for 10 (Helm of the Host copies Dáin each combat: an engine too). Every non-land is kept except Bonesplitter (Equipment, nothing else),
  // Thorin, Mountain-king (a Dwarf that uses Equipment) and Genji Glove (Equipment that gives an extra combat):
  // only Bonesplitter may be offered, and it says the plan is what keeps it.
  const base = CARD_MAP.get('bonesplitter');
  CARD_MAP.set('genji glove', { ...base, name: 'Genji Glove', mana_cost: '{5}', cmc: 5, type_line: 'Artifact — Equipment',
    oracle_text: "Whenever equipped creature attacks, if it's the first combat phase of the turn, untap that creature. After this phase, there is an additional combat phase.\nEquip {3}" });
  CARD_MAP.set('helm of the host', { ...base, name: 'Helm of the Host', mana_cost: '{4}', cmc: 4, type_line: 'Legendary Artifact — Equipment',
    oracle_text: "At the beginning of combat on your turn, create a token that's a copy of equipped creature, except the token isn't legendary. That token gains haste.\nEquip {5}" });
  try {
    const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 10, theme: { slug: 'equipment', value: 'Equipment' },
      avg: ['5 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Skullclamp', '1 Lightning Greaves'],
      main: ['5 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Skullclamp', '1 Bonesplitter', '1 Thorin, Mountain-king', '1 Genji Glove', '1 Helm of the Host'],
      keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel', 'Skullclamp'] });
    const offered = [...r.couldGo.map(c => c.name), ...names(r.cuts)];
    assert.ok(!offered.includes('Thorin, Mountain-king'), offered.join(', '));
    assert.ok(!offered.includes('Genji Glove'), offered.join(', '));
    assert.ok(!offered.includes('Helm of the Host'), offered.join(', '));
    assert.ok(r.couldGo.some(c => c.name === 'Bonesplitter') || names(r.cuts).includes('Bonesplitter'), offered.join(', '));
    const b = r.couldGo.find(c => c.name === 'Bonesplitter');
    if (b) assert.match(b.why[0], /^Only your Equipment plan keeps it\./);
    // The stop line names what each hold keeps.
    assert.match(leftoverLines(r).join(' '), /extra attacks \(Genji Glove\)|Genji Glove/);
  } finally { CARD_MAP.delete('genji glove'); CARD_MAP.delete('helm of the host'); }
});

test('a wipe that hits every creature says it hits the commander\'s counted type too, judged on its damage sentence', () => {
  const base = CARD_MAP.get('blasphemous act');
  const add = (name, text) => CARD_MAP.set(name.toLowerCase(), { ...base, name, oracle_text: text, mana_cost: '{X}{R}{R}', cmc: 2 });
  add('Spiteful Banditry', "When Spiteful Banditry enters, it deals X damage to each creature.\nWhenever one or more creatures your opponents control die, you create a Treasure token. This ability triggers only once each turn.");
  add('Harsh Mercy', "Each player chooses a creature type. Destroy all creatures that aren't of a type chosen this way. They can't be regenerated.");
  for (const n of ['Hill Dwarf One', 'Hill Dwarf Two']) CARD_MAP.set(n.toLowerCase(), { ...base, name: n, type_line: 'Creature — Dwarf', mana_cost: '{1}{R}', cmc: 2, oracle_text: 'Haste' });
  try {
    const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 12,
      avg: ['6 Plains', '1 Sol Ring', '1 Blasphemous Act', '1 Spiteful Banditry', '1 Harsh Mercy', '1 Mind Stone', '1 Thought Vessel'],
      main: ['6 Plains', '1 Sol Ring', '1 Thorin, Mountain-king', '1 Hill Dwarf One', '1 Hill Dwarf Two', '1 Skullclamp'],
      pool: [played('Blasphemous Act', 0.5, 0.1), played('Spiteful Banditry', 0.4, 0.1), played('Harsh Mercy', 0.3, 0.1)] });
    const all = [...r.adds, ...(r.options || []).flatMap(o => o.items)];
    const why = (n) => (all.find(x => x.name === n)?.why || []).join(' ');
    assert.ok(all.some(x => x.name === 'Spiteful Banditry'), all.map(x => x.name).join(', '));
    assert.match(why('Spiteful Banditry'), /It hits your own creatures too, your 3 Dwarves among them\./);
    assert.match(why('Blasphemous Act'), /It hits your own creatures too/);
    assert.doesNotMatch(why('Harsh Mercy'), /hits your own creatures/);
    // The warning is on the first line (seen without a click), after the card's own quote.
    const first = (n) => all.find(x => x.name === n)?.why[0] || '';
    assert.match(first('Blasphemous Act'), /^It clears the board: .*It hits your own creatures too/);
    // A wipe that spares the Dwarves comes before one that kills them.
    const order = all.filter(x => x.roles.includes('Board wipes')).map(x => x.name);
    assert.ok(order.indexOf('Harsh Mercy') < order.indexOf('Blasphemous Act') && order.indexOf('Harsh Mercy') < order.indexOf('Spiteful Banditry'), order.join(', '));
  } finally { for (const n of ['spiteful banditry', 'harsh mercy', 'hill dwarf one', 'hill dwarf two']) CARD_MAP.delete(n); }
});

// ---------- round 7 (7 Dec 2026): own reasons for role cuts, options once each, land helpers ----------

test('a role surplus alone cuts nothing tied to the commander, and never makes room for the same role', () => {
  // Tutors 2 against 0, removal 0 against 2. Goblin Matron is tied to Godo (+20 points): it stays for a count.
  const base = { target: 6, identity: ['R', 'W'], avg: ['4 Mountain', '1 Lightning Bolt', '1 Chaos Warp'],
    main: ['4 Mountain', '1 Goblin Matron', "1 Steelshaper's Gift"] };
  const r = swaps({ ...base, pool: [played('Goblin Matron', 0.4, 0.2), played('Lightning Bolt', 0.5, 0.1), played('Chaos Warp', 0.5, 0.1)] });
  assert.ok(!names(r.cuts).includes('Goblin Matron'), names(r.cuts).join(', '));
  // Tutors 3 against 1: a tutor is never cut to make room for a tutor.
  const same = swaps({ target: 7, identity: ['R', 'W'], avg: ['5 Mountain', '1 Enlightened Tutor', '1 Lightning Bolt'],
    main: ['4 Mountain', '1 Goblin Matron', "1 Steelshaper's Gift", '1 Gamble'], pool: [played('Enlightened Tutor', 0.5, 0.1)] });
  for (let i = 0; i < same.adds.length; i++) if (same.adds[i].roles.includes('Tutors')) assert.ok(!same.cuts.some(c => c.group === 'Tutors'));
});

test('adds: a card this commander\'s decks play less than other decks do is not offered', () => {
  // Mind Stone for Dáin: 6% of its decks against 23% of all decks in these colours.
  const r = swaps({ ...W2, pool: [played('Mind Stone', 0.06, -0.17), played('Thought Vessel', 0.3, 0.05)] });
  assert.ok(!names(r.adds).includes('Mind Stone'), names(r.adds).join(', '));
  // From the player's own sideboard it may still come.
  const side = swaps({ ...W2, side: ['1 Mind Stone'], pool: [played('Mind Stone', 0.06, -0.17)] });
  assert.ok(names(side.adds).includes('Mind Stone') || side.options.some(o => o.items.some(i => i.name === 'Mind Stone')), names(side.adds).join(', '));
});

test('options: each card once, and its first line is the row it is offered for', () => {
  // Ramp and card draw both short with nothing to cut: Mind Stone fills both but shows once.
  const r = swaps({ target: 8, identity: ['R'], avg: ['4 Mountain', '1 Sol Ring', '1 Arcane Signet', '1 Skullclamp', '1 Mind Stone'],
    main: ['5 Mountain', '1 Goblin Warchief', '1 Goblin Chieftain', '1 Impact Tremors'], keep: ['Goblin Warchief', 'Goblin Chieftain', 'Impact Tremors'],
    pool: [played('Mind Stone', 0.4, 0.1), played('Arcane Signet', 0.4, 0.1), played('Skullclamp', 0.5, 0.3)] });
  const all = r.options.flatMap(o => o.items.map(i => i.name));
  assert.equal(new Set(all).size, all.length, all.join(', '));
  for (const o of r.options) for (const i of o.items) if (o.key === 'Ramp') assert.equal(i.why[0], 'It is ramp: it makes extra mana, so your big turns come sooner.', i.why.join(' | '));
});

test('Land Tax stays while the list runs fewer lands than the average; Blasphemous Act is not called late', () => {
  const r = swaps({ target: 8, identity: ['R', 'W'], avg: ['6 Plains', '1 Lightning Bolt', '1 Chaos Warp'],
    main: ['5 Plains', '1 Land Tax', '1 Goblin Warchief', '1 Final Fortune'], pool: [played('Lightning Bolt', 0.5, 0.1), played('Chaos Warp', 0.5, 0.1)] });
  assert.ok(!names(r.cuts).includes('Land Tax'), names(r.cuts).join(', '));
  const act = swaps({ target: 7, identity: ['R'], avg: ['5 Mountain', '1 Blasphemous Act', '1 Wrath of God'], main: ['5 Mountain', '1 Final Fortune', '1 Goblin Warchief'],
    pool: [played('Blasphemous Act', 0.5, 0.1)] }).adds.find(a => a.name === 'Blasphemous Act');
  assert.ok(act, 'Blasphemous Act offered');
  assert.ok(!act.why.some(w => /comes late/.test(w)), act.why.join(' | '));
});

test('a card EDHREC does not list counts as untied only from 100+ decks (a 43-deck theme says too little)', () => {
  // Right size, removal 1 short of 3: Bonesplitter fills no role. EDHREC does not list it: from 200 decks that is a
  // reason to go, from a 43-deck theme it is not.
  const base = { target: 6, identity: ['R', 'W'], avg: ['4 Mountain', '1 Lightning Bolt', '1 Chaos Warp'], main: ['5 Mountain', '1 Bonesplitter'] };
  const small = swaps({ ...base, pool: [played('Lightning Bolt', 0.5, 0.1, 43), played('Chaos Warp', 0.5, 0.1, 43)] });
  assert.ok(!names(small.cuts).includes('Bonesplitter'), names(small.cuts).join(', '));
  const big = swaps({ ...base, pool: [played('Lightning Bolt', 0.5, 0.1, 200), played('Chaos Warp', 0.5, 0.1, 200)] });
  const b = big.cuts.find(c => c.name === 'Bonesplitter');
  assert.ok(b, names(big.cuts).join(', '));
  assert.match(b.why[0], /It fills no role/);
  assert.doesNotMatch(b.why[0], /EDHREC|decks run it/);   // never a popularity line as the reason
});

test('a small direction borrows all decks\' numbers for the tie test, so a card goes the same way in every direction', () => {
  // Bonesplitter fills no role. The 43-deck direction cannot say it is untied; all 200 decks can (not listed there).
  const base = { target: 6, identity: ['R', 'W'], avg: ['4 Mountain', '1 Lightning Bolt', '1 Chaos Warp'], main: ['5 Mountain', '1 Bonesplitter'],
    pool: [played('Lightning Bolt', 0.5, 0.1, 43), played('Chaos Warp', 0.5, 0.1, 43)] };
  assert.ok(!names(swaps(base).cuts).includes('Bonesplitter'));
  const withAll = swaps({ ...base, allPool: [played('Lightning Bolt', 0.5, 0.1, 200), played('Chaos Warp', 0.5, 0.1, 200)] });
  assert.ok(names(withAll.cuts).includes('Bonesplitter'), names(withAll.cuts).join(', '));
  // A card all decks DO tie to the commander stays in the small direction too.
  const tied = swaps({ ...base, allPool: [played('Bonesplitter', 0.4, 0.2, 200), played('Lightning Bolt', 0.5, 0.1, 200)] });
  assert.ok(!names(tied.cuts).includes('Bonesplitter'), names(tied.cuts).join(', '));
});

test('a small direction borrows all decks\' numbers for the lean rule too (The Arkenstone in 6 of 14 Aggro decks, 74% of all)', () => {
  const base = { target: 6, identity: ['R', 'W'], avg: ['4 Mountain', '1 Lightning Bolt', '1 Chaos Warp'], main: ['5 Mountain', '1 Bonesplitter'],
    pool: [played('Bonesplitter', 0.4, 0, 14), played('Lightning Bolt', 0.5, 0.1, 14), played('Chaos Warp', 0.5, 0.1, 14)] };
  assert.ok(names(swaps(base).cuts).includes('Bonesplitter'), names(swaps(base).cuts).join(', '));
  const leaned = swaps({ ...base, allPool: [played('Bonesplitter', 0.74, 0.67, 200), played('Lightning Bolt', 0.5, 0.1, 200)] });
  assert.ok(!names(leaned.cuts).includes('Bonesplitter'), names(leaned.cuts).join(', '));
});

test('a wipe of artifacts or enchantments names them, one-sided or overloaded (Ori, Vandalblast)', () => {
  const base = CARD_MAP.get('blasphemous act');
  CARD_MAP.set('ori sweep', { ...base, name: 'Ori Sweep', mana_cost: '{3}{W}', cmc: 4, type_line: 'Sorcery',
    oracle_text: 'Destroy all artifacts and enchantments your opponents control.' });
  CARD_MAP.set('blast all', { ...base, name: 'Blast All', mana_cost: '{R}', cmc: 1, type_line: 'Sorcery',
    oracle_text: "Destroy target artifact you don't control.\nOverload {4}{R} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")" });
  try {
    const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 9,
      avg: ['5 Plains', '1 Sol Ring', '1 Blasphemous Act', '1 Ori Sweep', '1 Blast All'], main: ['5 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel'],
      keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel'], pool: [played('Ori Sweep', 0.5, 0.1), played('Blast All', 0.5, 0.1), played('Blasphemous Act', 0.5, 0.1)] });
    const all = [...r.adds, ...(r.options || []).flatMap(o => o.items)];
    const o = all.find(x => x.name === 'Ori Sweep');
    assert.ok(o); assert.match(o.why[0], /^It clears your opponents' artifacts and enchantments: "/);
    const v = all.find(x => x.name === 'Blast All');
    assert.ok(v); assert.match(v.why[0], /^It clears your opponents' artifacts when overloaded: "/);
    assert.ok(o || v, all.map(x => x.name).join(', '));
  } finally { CARD_MAP.delete('ori sweep'); CARD_MAP.delete('blast all'); }
});

test('over size, an answer the answers rule holds is never the size cut, nor offered', () => {
  // Removal 3 against 1, but two of the three are favourites: the one free answer (Chaos Warp) is no more than the
  // average once the held ones are counted, so it stays. 11 cards for 10.
  const O = { identity: ['R'], target: 10, avg: ['6 Mountain', '1 Lightning Bolt', '1 Sol Ring', '1 Mind Stone', '1 Skullclamp'],
    main: ['6 Mountain', '1 Lightning Bolt', '1 Chaos Warp', '1 Vandalblast', '1 Sol Ring', '1 Mind Stone'], always: ['Lightning Bolt', 'Vandalblast'] };
  const r = swaps(O);
  const named = [...names(r.cuts), ...r.couldGo.map(c => c.name)];
  assert.ok(!named.includes('Chaos Warp'), named.join(', '));
});

test('a second copy of a non-basic card goes first, at any size, and says why', () => {
  // 11 cards for 10 with Lightning Greaves twice: the extra Greaves goes, not a card with its own place.
  const O = { identity: ['R'], target: 10, avg: ['6 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Arcane Signet', '1 Lightning Bolt'],
    main: ['6 Mountain', '1 Sol Ring', '1 Lightning Bolt', '2 Lightning Greaves', '1 Mind Stone'] };
  const r = swaps(O);
  assert.equal(r.cuts[0].name, 'Lightning Greaves');
  assert.equal(r.cuts[0].dup, true);
  assert.match(r.cuts[0].why[0], /^Your list has 2 copies of Lightning Greaves\. A Commander deck runs one of each card/);
  assert.equal(r.after, 10);
  // Basic lands are never counted as copies.
  assert.ok(!swaps({ ...O, main: ['8 Mountain', '1 Sol Ring', '1 Lightning Bolt', '1 Mind Stone'] }).cuts.some(c => c.dup));
});

test('a doubled card\'s extra copy goes even when the card is kept (one copy stays), and a doubled name the app cannot find does not break the block', () => {
  const O = { identity: ['R'], target: 10, avg: ['6 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Arcane Signet', '1 Lightning Bolt'],
    main: ['6 Mountain', '1 Sol Ring', '1 Lightning Bolt', '2 Lightning Greaves', '1 Mind Stone'] };
  // Keep leaves the card in the deck: one copy stays, the extra copy still goes (two would be an illegal list).
  const kept = swaps({ ...O, keep: ['Lightning Greaves'] });
  const g = kept.cuts.find(c => c.name === 'Lightning Greaves');
  assert.ok(g && g.dup && g.qty === 1, names(kept.cuts).join(', '));
  // Two copies of a name with no card behind it: no error, and it is not cut as a copy.
  const unknown = swaps({ ...O, main: ['6 Mountain', '1 Sol Ring', '1 Lightning Bolt', '1 Lightning Greaves', '1 Mind Stone', '2 Qwxzy Plonkbeard'] });
  assert.ok(!unknown.cuts.some(c => c.dup), names(unknown.cuts).join(', '));
});

test('when the extra copy leaves a row further under the average, the count line says so', () => {
  // 10 cards with Lightning Greaves twice; Artifacts run 3 against an average of 4. The extra Greaves goes and
  // Artifacts drop to 2: the line must not say that no swap widens a gap.
  const O = { identity: ['R'], target: 10, avg: ['5 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Arcane Signet', '1 Skullclamp', '1 Lightning Bolt'],
    main: ['6 Mountain', '1 Sol Ring', '2 Lightning Greaves', '1 Lightning Bolt'] };
  const r = swaps(O);
  assert.ok(r.cuts.some(c => c.dup), names(r.cuts).join(', '));
  const line = countLine(r);
  assert.ok(r.widened.length, JSON.stringify(r.recount));
  assert.match(line, /Artifacts \d+ to \d+ \(average \d+\): the extra Lightning Greaves had to go\./);
  assert.ok(!(r.widened.length && /widens one/.test(line)), line);
});

test('a card whose text allows up to N copies (Seven Dwarves) is not cut as a doubled card', () => {
  const base = CARD_MAP.get('lightning greaves');
  CARD_MAP.set('seven dwarves', { ...base, name: 'Seven Dwarves', type_line: 'Creature — Dwarf', mana_cost: '{1}{R}', cmc: 2,
    oracle_text: 'Seven Dwarves gets +1/+1 for each other creature named Seven Dwarves you control.\nA deck can have up to seven cards named Seven Dwarves.' });
  try {
    const r = swaps({ identity: ['R'], target: 10, avg: ['6 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Arcane Signet', '1 Lightning Bolt'],
      main: ['6 Mountain', '1 Sol Ring', '3 Seven Dwarves'] });
    assert.ok(!r.cuts.some(c => c.dup), names(r.cuts).join(', '));
    // An eighth copy is one too many: it goes, and says the text allows seven.
    const eight = swaps({ identity: ['R'], target: 10, avg: ['2 Mountain', '1 Sol Ring', '7 Seven Dwarves'], main: ['2 Mountain', '8 Seven Dwarves'] });
    const d = eight.cuts.find(c => c.dup);
    assert.ok(d, names(eight.cuts).join(', '));
    assert.match(d.why[0], /Its text allows up to 7, so the extra copy goes first\./);
  } finally { CARD_MAP.delete('seven dwarves'); }
});

test('one card over: one cut for size, then the same rules as at the right size', () => {
  // W1 plus Final Fortune: 21 cards for 20. One card goes for size; every other cut is one W1 makes at 20 cards.
  const at = swaps(W1);
  const over = swaps({ ...W1, main: [...W1.main, '1 Final Fortune'] });
  const forSize = over.cuts.filter(c => !/^To make room/.test(c.why[0]));
  assert.equal(forSize.length, 1, over.cuts.map(c => c.why[0]).join(' | '));
  // (Final Fortune is not in W1 at all, so it may go either way.)
  for (const c of over.cuts) if (!forSize.includes(c) && c.name !== 'Final Fortune') assert.ok(names(at.cuts).includes(c.name), `${c.name} is cut only over size`);
});

test('every suggestion has a line of its own, not only counts or the sideboard flag', () => {
  const COUNT = /^(?:[A-Z][A-Za-z ]+|Also [a-z ]+): (?:\d+ now|still \d+|you run \d+)/;
  const overs = [swaps({ ...W1, main: [...W1.main, '1 Final Fortune'] }), swaps({ ...W12, main: ['8 Mountain', "1 Rogue's Passage", '1 Sol Ring', '1 Lightning Bolt'] }),
    swaps({ target: 5, identity: ['R', 'W'], avg: ['4 Mountain', '1 Lightning Bolt', '1 Chaos Warp'], main: ['4 Mountain', '1 Goblin Matron', "1 Steelshaper's Gift"], pool: [played('Lightning Bolt', 0.5, 0.1)] })];
  for (const r of [swaps(W1), swaps(W2), swaps(W3), swaps(W4), swaps(W7), swaps(W9), swaps(W11), swaps(W12), swaps(W13), ...overs]) {
    for (const s of [...r.adds, ...r.cuts, ...r.options.flatMap(o => o.items), ...r.ideas]) {
      assert.ok(s.why.some(w => w !== 'In your sideboard.' && !COUNT.test(w)), `${s.kind} ${s.name}: ${s.why.join(' | ')}`);
      // The first line is never only the reason a slot opened, nor EDHREC's numbers.
      const BARE = /^(?:To make room for [^.]+\.|Your list is over \d+ cards, so one has to go\.)$|^(?:\d+%|under 1%) of [\d,]+ decks|^Not among the [\d,]+ cards/;
      assert.ok(!BARE.test(s.why[0]), `${s.kind} ${s.name} leads with: ${s.why[0]}`);
    }
  }
});

test('every add and option leads with its own reason, fitted to the row it is listed under', () => {
  const COUNT = /^(?:[A-Z][A-Za-z ]+|Also [a-z ]+): (?:\d+ now|still \d+|you run \d+)/;
  const STOCK = /^It is (?:removal|a board wipe|a counterspell|ramp|card draw|a tutor): /;
  const VERB = { Removal: 'It answers a threat', 'Board wipes': 'It clears the board', Counterspells: 'It counters a spell', Ramp: 'It makes mana', 'Card draw': 'It draws cards', Tutors: 'It finds a card' };
  const ONE = { Land: 'A land', Creature: 'A creature', Artifact: 'An artifact', Enchantment: 'An enchantment', Instant: 'An instant', Sorcery: 'A sorcery' };
  let seen = 0;
  for (const r of [swaps(W1), swaps(W2), swaps(W3), swaps(W4), swaps(W7), swaps(W9), swaps(W11), swaps(W12), swaps(W13)]) {
    const rows = [...r.adds.filter(a => !a.slot).map(a => [a, a.gap]), ...r.options.flatMap(o => o.items.map(i => [i, o.key]))];
    for (const [s, row] of rows) {
      const first = s.why[0];
      assert.ok(!COUNT.test(first), `${s.name}: ${first}`);
      // A card whose own text says what it does for the row quotes it rather than a stock line.
      if (VERB[row] && !/^Name /.test(first)) { assert.ok(first.startsWith(`${VERB[row]}: "`) || (row === 'Board wipes' && /^It (?:sweeps|exiles|clears your opponents)[^:]*: "/.test(first)) || STOCK.test(first), `${s.name} (${row}): ${first}`); if (!STOCK.test(first)) seen++; }
      // A card type row names the type, or the card's plan, tribe or own line.
      if (ONE[row]) assert.ok(first.startsWith(ONE[row]) || /^It fits your|^Name |^A [A-Z]|^It makes/.test(first), `${s.name} (${row}): ${first}`);
    }
  }
  assert.ok(seen > 0);
});

test('a modal line is quoted with its modes', () => {
  const pip = { name: 'Modal Gear', type_line: 'Artifact — Equipment',
    oracle_text: 'Whenever equipped creature attacks, choose one —\n• Draw a card.\n• Create a Treasure token.\nEquip {2}' };
  assert.equal(planSentence(pip, 'equipment'), 'Whenever equipped creature attacks, choose one — • Draw a card. • Create a Treasure token.');
});

test('a land fetcher has a role: Land Tax is never cut for a count at the right size', () => {
  // Lands level with the average; Land Tax is the only card with no tie, so nothing but its role keeps it.
  const r = swaps({ target: 8, identity: ['R', 'W'], avg: ['6 Plains', '1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Warchief'],
    main: ['6 Plains', '1 Land Tax', '1 Goblin Warchief'], pool: [played('Lightning Bolt', 0.5, 0.1), played('Chaos Warp', 0.5, 0.1)] });
  assert.ok(!names(r.cuts).includes('Land Tax'), names(r.cuts).join(', '));
});

test('over size, a land fetcher is never cut or offered, even with lands over the average (zac chose Land Tax)', () => {
  // 9 cards for 8. Land Tax is the card least tied to the commander, but it fills a role of its own (lands), so it is
  // never the size cut, never under "Could go", whether lands run level or over.
  for (const plains of ['6 Plains', '7 Plains']) {
    const r = swaps({ target: plains === '6 Plains' ? 8 : 9, identity: ['R', 'W'], avg: ['6 Plains', '1 Lightning Bolt', '1 Chaos Warp', '1 Goblin Warchief'],
      main: [plains, '1 Land Tax', '1 Goblin Warchief', '1 Lightning Bolt'], pool: [played('Lightning Bolt', 0.5, 0.1), played('Chaos Warp', 0.5, 0.1)] });
    const named = [...names(r.cuts), ...r.couldGo.map(c => c.name)];
    assert.ok(!named.includes('Land Tax'), `${plains}: ${named.join(', ')}`);
    for (const l of leftoverLines(r)) assert.doesNotMatch(l, /fewer lands/, l);
  }
});

test('a long ability is quoted from the words that give the role, after its trigger', () => {
  // Sword of Forge and Frontier, real oracle text.
  const sword = { name: 'Sword of Forge and Frontier', type_line: 'Artifact — Equipment',
    oracle_text: 'Equipped creature gets +2/+2 and has protection from red and from green.\nWhenever equipped creature deals combat damage to a player, exile the top two cards of your library. You may play those cards this turn. You may play an additional land this turn.\nEquip {2}' };
  assert.equal(roleSentence(sword, 'Ramp'), 'Whenever equipped creature deals combat damage to a player, … You may play an additional land this turn.');
  assert.ok(roleSentence(sword, 'Card draw').length <= 140, roleSentence(sword, 'Card draw'));
});

test('an idea says what the card does, not only that it fits the plan', () => {
  const pool = [played('Chaos Warp', 0.1, 0.2)];
  const r = swaps({ ...W5, main: W5.avg, pool, identity: ['R'] });
  assert.ok(r.ideas[0].why.some(w => /^It answers a threat: "/.test(w)), r.ideas[0].why.join(' | '));
});

test('the line the page shows first quotes the card, and no two cards in a view share it', () => {
  const overs = [swaps({ ...W1, main: [...W1.main, '1 Final Fortune'] }), swaps(W3)];
  for (const r of [swaps(W1), swaps(W2), swaps(W4), swaps(W7), swaps(W9), swaps(W11), swaps(W12), swaps(W13), ...overs]) {
    const rows = [...r.adds, ...r.cuts.filter(c => !c.basic), ...r.options.flatMap(o => o.items), ...r.ideas, ...r.couldGo];
    const seen = new Set();
    for (const s of rows) {
      const first = s.why[0] || '';
      if (!s.basic && s.card?.oracle_text && /[.:]/.test(s.card.oracle_text)) assert.ok(first.includes('"'), `${s.kind} ${s.name}: ${first}`);
      assert.ok(!seen.has(first), `repeated: ${first}`);
      seen.add(first);
    }
  }
});

test('a row an extra copy\'s cut leaves 2 short is offered the same fill cards as the plain list', () => {
  // Removal 2 against 3 with two Lightning Bolts: the extra Bolt goes, removal ends 1 against 3, and Chaos Warp is
  // offered to fill it (the plain list, one Bolt, offers it too).
  const base = { target: 8, identity: ['R', 'W'], avg: ['5 Mountain', '1 Lightning Bolt', '1 Chaos Warp', '1 Path to Exile'],
    pool: [played('Chaos Warp', 0.5, 0.1), played('Path to Exile', 0.5, 0.1)] };
  const dup = swaps({ ...base, main: ['5 Mountain', '2 Lightning Bolt', '1 Sol Ring', '1 Mind Stone'], keep: ['Sol Ring', 'Mind Stone'] });
  assert.ok(dup.cuts.some(c => c.name === 'Lightning Bolt'), names(dup.cuts).join(', '));
  const u = dup.unmet.find(x => x.key === 'Removal');
  assert.ok(u, JSON.stringify(dup.unmet));
  {
    const offered = [...names(dup.adds), ...(dup.options || []).flatMap(o => o.items.map(i => i.name))];
    assert.ok(offered.includes('Chaos Warp') || offered.includes('Path to Exile'), offered.join(', '));
    assert.match(leftoverLines(dup).join(' '), /Still short: Removal \(2 more\), Instants \(2 more\)\. Cards that would fill them are below/);
  }
});

test('a card with X in its cost shows the X, not its mana value alone', async () => {
  const { costWords } = await import('../public/js/swaps.js');
  assert.equal(costWords({ cmc: 2, card: { mana_cost: '{X}{R}{R}' } }), 'X+2');        // Spiteful Banditry
  assert.equal(costWords({ cmc: 1, card: { mana_cost: '{X}{X}{R}' } }), '2X+1');       // Devastating Onslaught
  assert.equal(costWords({ cmc: 3, card: { mana_cost: '{1}{R}{W}' } }), '3');
  assert.equal(costWords({ cmc: 0, card: { mana_cost: '{X}' } }), 'X');
  assert.equal(costWords({ cmc: 4, card: { mana_cost: '{2}{W}{W} // {X}{2}{W}' } }), '4');   // An Unexpected Party // At the Door
});

test('over size with nothing that stands out: the top Could go card is cut, says why, and Keep brings it back', () => {
  // 11 cards for 10. Every card is held except Esper Sentinel (card draw, above the average, nothing ties it to
  // the commander): it is cut rather than left for the player to pick, and the cut says what it leaves.
  const base = { commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 10,
    // The average runs as many artifacts, so cutting the Sentinel (an artifact creature) leaves Artifacts under it: no "spare" cut either.
    avg: ['6 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Skullclamp', '1 Lightning Greaves'],
    main: ['6 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Skullclamp', '1 Esper Sentinel'],
    keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel', 'Skullclamp'] };
  CARD_MAP.set('esper sentinel', { ...CARD_MAP.get('skullclamp'), name: 'Esper Sentinel', mana_cost: '{W}', cmc: 1, type_line: 'Artifact Creature — Human Soldier',
    oracle_text: "Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {X}, where X is Esper Sentinel's power.", color_identity: ['W'] });
  try {
  const r = swaps(base);
  if (names(r.cuts).includes('Esper Sentinel')) {
    const c = r.cuts.find(x => x.name === 'Esper Sentinel');
    assert.equal(r.after, 10);
    assert.match(c.why[0], /Keep leaves it in/);
    const k = swaps({ ...base, keep: [...base.keep, 'Esper Sentinel'] });
    assert.ok(!names(k.cuts).includes('Esper Sentinel'), names(k.cuts).join(', '));
  } else {
    assert.fail(`not cut: cuts ${names(r.cuts).join(', ')}; could go ${r.couldGo.map(x => x.name).join(', ')}; stop ${r.stop}`);
  }
  } finally { CARD_MAP.delete('esper sentinel'); }
});

test('over size when only weakest-reason cards are left: the top one is cut too, saying it has the weakest reason', () => {
  // 11 for 10. Esper Sentinel draws, and card draw is level with the average (1 against 1): a role reason, the
  // weakest one. zac (8 Dec 2026): the list always ends at 99. A card of the average list itself is never forced.
  const base = { commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 10,
    avg: ['6 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Lightning Greaves', '1 Skullclamp'],
    main: ['6 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Lightning Greaves', '1 Esper Sentinel'],
    keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel', 'Lightning Greaves'] };
  CARD_MAP.set('esper sentinel', { ...CARD_MAP.get('skullclamp'), name: 'Esper Sentinel', mana_cost: '{W}', cmc: 1, type_line: 'Artifact Creature — Human Soldier',
    oracle_text: "Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {X}, where X is Esper Sentinel's power.", color_identity: ['W'] });
  try {
    const r = swaps(base);
    assert.equal(r.after, 10, `cuts ${names(r.cuts).join(', ')}; could go ${r.couldGo.map(x => x.name).join(', ')}`);
    const c = r.cuts.find(x => x.name === 'Esper Sentinel');
    assert.ok(c, names(r.cuts).join(', '));
    assert.match(c.why[0], /Keep leaves it in\./);
  } finally { CARD_MAP.delete('esper sentinel'); }
});

test('after Skip empties a row, the line names the rows that still have cards and the one that has none', () => {
  const base = { target: 8, identity: ['R', 'W'], avg: ['5 Mountain', '1 Lightning Bolt', '1 Chaos Warp', '1 Path to Exile'],
    pool: [played('Chaos Warp', 0.5, 0.1), played('Path to Exile', 0.5, 0.1)],
    main: ['5 Mountain', '2 Lightning Bolt', '1 Sol Ring', '1 Mind Stone'], keep: ['Sol Ring', 'Mind Stone'] };
  const r = swaps({ ...base, skip: ['Chaos Warp', 'Path to Exile'] });
  const line = leftoverLines(r).join(' ');
  assert.doesNotMatch(line, /Cards that would fill (?:it|them) are below/, line);
});

test('classifier: Treasure that cannot be sacrificed is not ramp (Quark, Humble Proprietor)', () => {
  const quark = { name: 'Quark, Humble Proprietor', type_line: 'Legendary Creature — Ferengi Rogue', mana_cost: '{2}{R}', cmc: 3,
    oracle_text: "You can't sacrifice Treasure tokens.\nAt the beginning of each upkeep, create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")" };
  assert.ok(!rolesOf(quark).has('Ramp'), [...rolesOf(quark)].join(', '));
  // Plain Treasure still ramps.
  assert.ok(rolesOf({ name: 'Treasure Maker', type_line: 'Sorcery', mana_cost: '{R}', cmc: 1, oracle_text: 'Create two Treasure tokens.' }).has('Ramp'));
});

test('classifier: a draw that needs a second copy of a legendary card is not card draw (Key to the Side-Door)', () => {
  const key = { name: 'Key to the Side-Door', type_line: 'Artifact', mana_cost: '{1}', cmc: 1,
    oracle_text: "{2}, {T}: Target creature can't be blocked this turn.\n{1}, {T}, Discard a legendary card with the same name as a legendary permanent you control: Draw two cards." };
  assert.ok(!rolesOf(key).has('Card draw'), [...rolesOf(key)].join(', '));
  // A plain "Discard a card: Draw a card" still draws.
  assert.ok(rolesOf({ name: 'Looter', type_line: 'Artifact', mana_cost: '{1}', cmc: 1, oracle_text: '{T}, Discard a card: Draw a card.' }).has('Card draw'));
});

test('a small one-sided wipe is said as what it does, not "clears the board" (Easy Pickings deals 1)', () => {
  const base = CARD_MAP.get('blasphemous act');
  CARD_MAP.set('easy sweep', { ...base, name: 'Easy Sweep', mana_cost: '{1}{R}', cmc: 2, type_line: 'Sorcery',
    oracle_text: 'Easy Sweep deals 1 damage to each creature your opponents control.' });
  try {
    const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 8,
      avg: ['5 Plains', '1 Sol Ring', '1 Blasphemous Act', '1 Easy Sweep'], main: ['5 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel'],
      keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel'], pool: [played('Easy Sweep', 0.5, 0.1), played('Blasphemous Act', 0.5, 0.1)] });
    const all = [...r.adds, ...(r.options || []).flatMap(o => o.items)];
    const e = all.find(x => x.name === 'Easy Sweep');
    assert.ok(e, all.map(x => x.name).join(', '));
    assert.match(e.why[0], /^It sweeps your opponents' small creatures: "/);
    const b = all.find(x => x.name === 'Blasphemous Act');
    if (b) assert.match(b.why[0], /^It clears the board: "/);
  } finally { CARD_MAP.delete('easy sweep'); }
});

test('after Keep on an automatic cut, the app cuts the next card, and the Cut header no longer says plan cards stay', () => {
  // 12 for 11, Equipment picked. Esper Sentinel goes first; keep it and Sigarda's Aid-like plan card goes next.
  const base = { commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 11, theme: { slug: 'equipment', value: 'Equipment' },
    avg: ['6 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Lightning Greaves', '1 Skullclamp'],
    main: ['6 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel', '1 Lightning Greaves', '1 Esper Sentinel', '1 Bonesplitter'],
    keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel', 'Lightning Greaves'] };
  CARD_MAP.set('esper sentinel', { ...CARD_MAP.get('skullclamp'), name: 'Esper Sentinel', mana_cost: '{W}', cmc: 1, type_line: 'Artifact Creature — Human Soldier',
    oracle_text: "Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {X}, where X is Esper Sentinel's power.", color_identity: ['W'] });
  try {
    const r1 = swaps(base);
    assert.equal(r1.after, 11, names(r1.cuts).join(', '));
    const first = r1.cuts.find(c => c.last);
    assert.ok(first, names(r1.cuts).join(', '));
    const r2 = swaps({ ...base, keep: [...base.keep, first.name] });
    assert.equal(r2.after, 11, `after Keep on ${first.name}: cuts ${names(r2.cuts).join(', ')}; ${leftoverLines(r2).join(' ')}`);
    assert.ok(!names(r2.cuts).includes(first.name));
    for (const c of r2.cuts) assert.match(c.why[0], /Keep leaves it in\./);
  } finally { CARD_MAP.delete('esper sentinel'); }
});

test('first lines: a keyword-only creature is quoted, and two cards with the same ability never share a first line', () => {
  const base = CARD_MAP.get('goblin warchief');
  CARD_MAP.set('sky dwarf', { ...base, name: 'Sky Dwarf', type_line: 'Creature — Dwarf', mana_cost: '{2}{W}', cmc: 3, oracle_text: 'Flying, vigilance, lifelink' });
  const eq = (name, extra) => CARD_MAP.set(name.toLowerCase(), { ...CARD_MAP.get('bonesplitter'), name, mana_cost: '{2}', cmc: 2, type_line: 'Artifact — Equipment',
    oracle_text: `Whenever equipped creature deals combat damage to a player, create a Treasure token.\n${extra}\nEquip {2}` });
  eq('Pick One', 'Equipped creature gets +1/+1.'); eq('Pick Two', 'Equipped creature has first strike.');
  try {
    const r = swaps({ commander: 'Dáin of the Ancient Halls', identity: ['R', 'W'], target: 9,
      avg: ['5 Plains', '1 Sol Ring', '1 Pick One', '1 Pick Two', '1 Sky Dwarf', '1 Goblin Warchief', '1 Mind Stone'],
      main: ['5 Plains', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel'], keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel'],
      pool: [played('Pick One', 0.1, 0.2), played('Pick Two', 0.1, 0.2), played('Sky Dwarf', 0.1, 0.2)] });
    const all = [...r.adds, ...(r.options || []).flatMap(o => o.items)];
    const firsts = all.map(x => x.why[0]);
    assert.equal(new Set(firsts).size, firsts.length, firsts.join(' | '));
    const sky = all.find(x => x.name === 'Sky Dwarf');
    if (sky) assert.match(sky.why[0], /"Flying, vigilance, lifelink"\./);
  } finally { for (const n of ['sky dwarf', 'pick one', 'pick two']) CARD_MAP.delete(n); }
});

test('plan quote: the line that makes a card worth having, not its bare stat line; a drawback is not what a card is for', () => {
  const axe = { name: "Gimli's Axe", type_line: 'Artifact — Equipment', mana_cost: '{2}{R}', cmc: 3,
    oracle_text: 'Equipped creature gets +3/+0.\nAs long as equipped creature is legendary, it has menace.\nEquip {2}' };
  assert.match(planSentence(axe, 'equipment'), /menace/);
  const cleave = { name: 'Embercleave', type_line: 'Legendary Artifact — Equipment', mana_cost: '{4}{R}{R}', cmc: 6,
    oracle_text: 'Flash\nThis spell costs {1} less to cast for each attacking creature you control.\nWhen Embercleave enters, attach it to target creature you control.\nEquipped creature gets +1/+1 and has double strike and trample.\nEquip {3}' };
  assert.match(planSentence(cleave, 'equipment'), /double strike/);
});

test('when Lands ties for the biggest gap, the add is a land (zac\'s 6 Dec list: 3 lands and 3 artifacts short)', () => {
  // Lands 5 against 7, Artifacts 1 against 3: both 2 short. A land and a plain artifact (no role) are both in the pool.
  const base = CARD_MAP.get('sol ring');
  const mk = (n, t, o) => CARD_MAP.set(n.toLowerCase(), { ...(t === 'Land' ? CARD_MAP.get('command tower') : base), name: n, type_line: t, mana_cost: t === 'Land' ? '' : '{2}', cmc: t === 'Land' ? 0 : 2, oracle_text: o });
  mk('Tie Rock', 'Artifact', 'Tie Rock has no ability that fills a role.');
  mk('Tie Rock Two', 'Artifact', 'Tie Rock Two has no ability that fills a role.');
  mk('Tie Land', 'Land', '{T}: Add {C}.\n{2}, {T}: Scry 1.');
  try {
    const r = swaps({ identity: ['R'], target: 10,
      avg: ['6 Mountain', '1 Tie Land', '1 Sol Ring', '1 Tie Rock', '1 Tie Rock Two'],
      main: ['5 Mountain', '1 Sol Ring', '1 Lightning Bolt', '1 Chaos Warp', '1 Blasphemous Act'],
      pool: [played('Tie Land', 0.1, 0.05), played('Tie Rock', 0.2, 0.3), played('Tie Rock Two', 0.2, 0.3)] });
    assert.ok(r.adds[0], JSON.stringify(r.gaps));
    assert.equal(r.adds[0].name, 'Tie Land', r.adds.map(a => a.name).join(', '));
  } finally { for (const n of ['tie rock', 'tie rock two', 'tie land']) CARD_MAP.delete(n); }
});

test('plan quote: a trigger line before a keyword line (a Sword\'s combat-damage line, not its protection)', () => {
  const sword = { name: 'Sword of Feast and Famine', type_line: 'Artifact — Equipment', mana_cost: '{3}', cmc: 3,
    oracle_text: 'Equipped creature gets +2/+2 and has protection from black and from green.\nWhenever equipped creature deals combat damage to a player, that player discards a card and you untap all lands you control.\nEquip {2}' };
  assert.match(planSentence(sword, 'equipment'), /^Whenever equipped creature deals combat damage/);
});

test('a creature on a Creature row says its body (Bombur, Gentle Dreamer: a 3-mana 5/3 whose other line is a drawback)', () => {
  const s = slim({ name: 'Bombur, Gentle Dreamer', type_line: 'Legendary Creature — Dwarf Bard', mana_cost: '{2}{R}', cmc: 3, power: '5', toughness: '3',
    oracle_text: "Storied (If you control three or more artifacts, legendaries, and/or Sagas, you have an enduring story for the rest of the game.)\nBombur doesn't untap during your untap step unless you have an enduring story." });
  assert.equal(s.power, '5');
  assert.equal(s.toughness, '3');
  CARD_MAP.set('bombur, gentle dreamer', s);
  try {
    const r = swaps({ identity: ['R'], target: 9, commander: 'Dáin of the Ancient Halls',
      avg: ['5 Mountain', '1 Sol Ring', '1 Bombur, Gentle Dreamer', '1 Mind Stone', '1 Thought Vessel'],
      main: ['5 Mountain', '1 Sol Ring', '1 Mind Stone', '1 Thought Vessel'], keep: ['Sol Ring', 'Mind Stone', 'Thought Vessel'],
      pool: [played('Bombur, Gentle Dreamer', 0.3, 0.2)] });
    const b = [...r.adds, ...(r.options || []).flatMap(o => o.items)].find(x => x.name === 'Bombur, Gentle Dreamer');
    assert.ok(b, JSON.stringify(r.gaps));
    assert.match(b.why[0], /^A 3-mana 5\/3 creature: "Storied/);
    // Its catch is said too (first look 22), in its own words.
    assert.match(b.why[0], /Its catch: "Bombur doesn't untap during your untap step unless you have an enduring story\."/, b.why[0]);
  } finally { CARD_MAP.delete('bombur, gentle dreamer'); }
});

test('a land says when it always enters tapped, and "only colourless" only when it is (Pit of Offerings, Urza\'s Cave)', () => {
  const base = CARD_MAP.get('sol ring');
  const mk = (n, t, o) => CARD_MAP.set(n.toLowerCase(), { ...(t === 'Land' ? CARD_MAP.get('command tower') : base), name: n, type_line: t, mana_cost: t === 'Land' ? '' : '{2}', cmc: t === 'Land' ? 0 : 2, oracle_text: o });
  const run = (land) => swaps({ identity: ['R'], target: 10,
    avg: ['8 Mountain', `1 ${land}`, '1 Sol Ring'],
    main: ['5 Mountain', '1 Sol Ring', '1 Lightning Bolt', '1 Chaos Warp', '1 Blasphemous Act'],
    pool: [played(land, 0.1, 0.05)] }).adds.find(a => a.name === land);
  // Scryfall's text for both, 8 Dec 2026.
  mk('Pit of Offerings', 'Land', "This land enters tapped.\nWhen this land enters, exile up to three target cards from graveyards.\n{T}: Add {C}.\n{T}: Add one mana of any of the exiled cards' colors.");
  mk("Urza's Cave", 'Land', '{T}: Add {C}.\n{3}, {T}, Sacrifice this land: Search your library for a land card, put it onto the battlefield tapped, then shuffle.');
  try {
    const pit = run('Pit of Offerings');
    assert.ok(pit, 'Pit of Offerings offered');
    const pw = pit.why.join(' ');
    assert.doesNotMatch(pw, /only colourless/, pw);
    assert.match(pw, /It enters tapped\./, pw);
    // The strict review's two more (Scryfall text, 8 Dec 2026): a colour is chosen or any combination is added.
    mk('Nykthos, Shrine to Nyx', 'Land', '{T}: Add {C}.\n{2}, {T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color.');
    mk('Great Hall of the Citadel', 'Land', '{T}: Add {C}.\n{1}, {T}: Add two mana in any combination of colors. Spend this mana only to cast legendary spells.');
    for (const n of ['Nykthos, Shrine to Nyx', 'Great Hall of the Citadel']) {
      const x = run(n);
      assert.ok(x, `${n} offered`);
      assert.doesNotMatch(x.why.join(' '), /only colourless/, n);
    }
    const cave = run("Urza's Cave");
    const cw = cave.why.join(' ');
    assert.match(cw, /It makes only colourless mana\./, cw);
    assert.doesNotMatch(cw, /enters tapped/, cw);
  } finally { for (const n of ['pit of offerings', "urza's cave", 'nykthos, shrine to nyx', 'great hall of the citadel']) CARD_MAP.delete(n); }
});

test('a land offered for a role still says its catch (Sun-Blessed Peak, War Room, Arena of Glory; Scryfall text 9 Dec 2026)', () => {
  const mk = (n, o) => CARD_MAP.set(n.toLowerCase(), { ...CARD_MAP.get('command tower'), name: n, type_line: 'Land', mana_cost: '', cmc: 0, oracle_text: o });
  mk('Sun-Blessed Peak', 'This land enters tapped.\n{T}: Add {R} or {W}.\n{4}, {T}, Sacrifice this land: Draw a card.');
  mk('War Room', "{T}: Add {C}.\n{3}, {T}, Pay life equal to the number of colors in your commanders' color identity: Draw a card.");
  mk('Arena of Glory', "This land enters tapped unless you control a Mountain.\n{T}: Add {R}.\n{R}, {T}, Exert this land: Add {R}{R}. If any of that mana is spent on a creature spell, it gains haste until end of turn. (An exerted permanent won't untap during your next untap step.)");
  try {
    const why = (land) => {
      const r = swaps({ identity: ['R', 'W'], target: 10,
        avg: ['6 Mountain', `1 ${land}`, '1 Sol Ring', '1 Rhystic Study', '1 Phyrexian Arena'],
        main: ['6 Mountain', '1 Sol Ring', '1 Lightning Bolt', '1 Chaos Warp'],
        pool: [played(land, 0.1, 0.05)] });
      const x = [...r.adds, ...(r.options || []).flatMap(o => o.items), ...(r.ideas || [])].find(a => a.name === land);
      assert.ok(x, `${land} offered: ${JSON.stringify(r.gaps)}`);
      return x.why.join(' ');
    };
    assert.match(why('Sun-Blessed Peak'), /It enters tapped\./);
    assert.match(why('Arena of Glory'), /"This land enters tapped unless you control a Mountain\."/);
    assert.doesNotMatch(why('Arena of Glory'), /It enters tapped\./);
    assert.match(why('War Room'), /It makes only colourless mana\./);
    assert.doesNotMatch(why('Sun-Blessed Peak'), /only colourless/);
  } finally { for (const n of ['sun-blessed peak', 'war room', 'arena of glory']) CARD_MAP.delete(n); }
});

test('"Its catch" is only a line about the card itself, not what an Aura does to another creature (Claustrophobia)', () => {
  CARD_MAP.set('claustrophobia', { ...CARD_MAP.get('sol ring'), name: 'Claustrophobia', type_line: 'Enchantment — Aura', mana_cost: '{1}{U}{U}', cmc: 3,
    oracle_text: "Enchant creature\nWhen this Aura enters, tap enchanted creature.\nEnchanted creature doesn't untap during its controller's untap step." });
  try {
    const r = swaps({ identity: ['U'], target: 9, avg: ['6 Island', '1 Sol Ring', '1 Claustrophobia', '1 Mind Stone'],
      main: ['6 Island', '1 Sol Ring', '1 Mind Stone'], pool: [played('Claustrophobia', 0.3, 0.2)] });
    const x = [...r.adds, ...(r.options || []).flatMap(o => o.items), ...(r.ideas || [])].find(a => a.name === 'Claustrophobia');
    assert.ok(x, JSON.stringify(r.gaps));
    assert.doesNotMatch(x.why.join(' '), /Its catch/);
  } finally { CARD_MAP.delete('claustrophobia'); }
});

test('the count line names the add\'s own row first, and gives an ordinary cut its own cause beside an extra copy', () => {
  // Two Lightning Greaves and one card over: the extra Greaves goes, and Mind Stone goes to reach the size.
  const r = { size: { target: 10, total: 12 }, after: 10, addQty: 0, cutQty: 2, adds: [],
    cuts: [{ name: 'Lightning Greaves', type: 'Artifacts', roles: [], dup: true }, { name: 'Mind Stone', type: 'Artifacts', roles: ['Ramp'] }],
    widened: [{ key: 'Artifacts', label: 'Artifacts', before: 4, after: 2, avg: 3 }] };
  assert.equal(countLine(r), '2 out, none in: that brings you to 10 cards. Artifacts 4 to 2 (average 3): the extra Lightning Greaves had to go, and Mind Stone went to get down to 10.');
  // A cut filed under three widened rows is named once (strict 24: Mind Stone was named three times), and the add's
  // own row still leads when a doubled card widens another (strict 24: 6 Dec with a second Mox Amber lost Lands).
  const m = { size: { target: 99, total: 99 }, after: 99, addQty: 1, cutQty: 1, adds: [{ gap: 'Land' }],
    cuts: [{ name: 'Mox Amber', type: 'Artifacts', roles: ['Ramp'], dup: true }, { name: 'Mind Stone', type: 'Artifacts', roles: ['Ramp', 'Card draw'] }],
    narrowed: [{ key: 'Land', label: 'Lands', before: 32, after: 33, avg: 35 }],
    widened: ['Ramp', 'Card draw', 'Artifacts'].map(k => ({ key: k, label: k, before: 10, after: 9, avg: 11 })) };
  const ml = countLine(m);
  assert.match(ml, /you stay at 99 cards\. Lands 32 to 33 \(average 35\)\. Ramp 10 to 9/, ml);
  assert.equal(ml.split('Mind Stone').length - 1, 1, ml);
  assert.equal(ml.split('Mox Amber').length - 1, 1, ml);
  const n = { size: { target: 10, total: 10 }, after: 10, addQty: 1, cutQty: 1, adds: [{ gap: 'Artifacts' }], cuts: [{ name: 'X', type: 'Creatures' }], widened: [],
    narrowed: ['Removal', 'Ramp', 'Card draw', 'Artifacts'].map(k => ({ key: k, label: k, before: 1, after: 2, avg: 3 })) };
  assert.match(countLine(n), /you stay at 10 cards\. Artifacts 1 to 2 \(average 3\), Removal/);
});

test('brackets (14 Dec 2026): an add that makes a two-card combo with the list waits for Bracket 4', () => {
  // Dramatic Reversal fills the short instant row, but with the Isochron Scepter already in the list it is a two-card combo.
  const cards = new Map([
    ['mountain', { name: 'Mountain', type_line: 'Basic Land — Mountain', oracle_text: '', cmc: 0, color_identity: [] }],
    ['isochron scepter', { name: 'Isochron Scepter', type_line: 'Artifact', oracle_text: 'Imprint', cmc: 2, color_identity: [], combo2: ['Dramatic Reversal'] }],
    ['dramatic reversal', { name: 'Dramatic Reversal', type_line: 'Instant', oracle_text: 'Untap all nonland permanents you control.', cmc: 2, color_identity: ['U'], combo2: ['Isochron Scepter'] }],
    ['opt', { name: 'Opt', type_line: 'Instant', oracle_text: 'Scry 1.\nDraw a card.', cmc: 1, color_identity: ['U'] }],
  ]);
  const entries = (lines) => lines.map(l => { const m = l.match(/^(\d+) (.*)$/); return { qty: Number(m[1]), name: m[2] }; });
  const avg = summarize(entries(['6 Mountain', '1 Isochron Scepter', '1 Dramatic Reversal']), cards);
  const main = entries(['6 Mountain', '1 Isochron Scepter']);
  const mine = summarize(main, cards);
  const pool = [{ name: 'Dramatic Reversal', decks: 50, of: 100, synergy: 0.3 }];
  const at = (n) => suggestSwaps({ avg, mine, main, pool, cards, target: 8, bracket: bracketByNumber(n) }).adds.map(a => a.name);
  assert.deepEqual(at(3), []);
  assert.deepEqual(at(4), ['Dramatic Reversal']);
});

test('brackets (14 Dec 2026): two adds never complete a two-card combo between them below Bracket 4', () => {
  const cards = new Map([
    ['mountain', { name: 'Mountain', type_line: 'Basic Land — Mountain', oracle_text: '', cmc: 0, color_identity: [] }],
    ['isochron scepter', { name: 'Isochron Scepter', type_line: 'Instant', oracle_text: 'Imprint', cmc: 2, color_identity: [], combo2: ['Dramatic Reversal'] }],
    ['dramatic reversal', { name: 'Dramatic Reversal', type_line: 'Instant', oracle_text: 'Untap all nonland permanents you control.', cmc: 2, color_identity: ['U'], combo2: ['Isochron Scepter'] }],
  ]);
  const entries = (lines) => lines.map(l => { const m = l.match(/^(\d+) (.*)$/); return { qty: Number(m[1]), name: m[2] }; });
  const avg = summarize(entries(['6 Mountain', '1 Isochron Scepter', '1 Dramatic Reversal']), cards);
  const main = entries(['6 Mountain']);
  const mine = summarize(main, cards);
  const pool = [{ name: 'Dramatic Reversal', decks: 50, of: 100, synergy: 0.3 }, { name: 'Isochron Scepter', decks: 40, of: 100, synergy: 0.2 }];
  const at = (n) => suggestSwaps({ avg, mine, main, pool, cards, target: 8, bracket: bracketByNumber(n) }).adds;
  assert.equal(at(3).length, 1, at(3).map(a => a.name).join(', '));
  const four = at(4);
  assert.deepEqual(four.map(a => a.name).sort(), ['Dramatic Reversal', 'Isochron Scepter']);
  assert.ok(four.some(a => a.why.some(w => /Makes a two-card combo with/.test(w))), four.map(a => a.why.join(' | ')).join(' || '));
});
