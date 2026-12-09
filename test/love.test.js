import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {
  caresAbout, isWords, tieWords, tieQuery, offColour, colourWords, shortName, whyLine, reasonLine, doesWhat,
  playedWithBoth, lesserPicks, shareOut, pairLinks, combosFor, pickReason, shareLine, liftLine, tieLabel, TIE_WORDS, caresWord,
} from '../public/js/love.js';
import { LOVE_CARDS as C } from './love-fixtures.js';
import { NEW_WORD_CARDS, NOT_BLINK_CARDS, PROTECT_CARDS, SELF_EXILE_CARDS, OWN_NAME_CARDS, NON_TYPE_CARDS, SELF_TYPE_CARDS, POLISH_CARDS, POLISH2_CARDS, DIED_CARDS, POLISH3_CARDS, SACRIFICE_CARDS } from './love-words-fixtures.js';
import { installMockFetch } from './mock-fetch.js';
import love, { playedWith } from '../api/love.js';

const DAIN = C['Dáin of the Ancient Halls'];
const KRENKO = { name: 'Krenko, Mob Boss', type_line: 'Legendary Creature — Goblin Warrior', color_identity: ['R'],
  oracle_text: '{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.' };

// ---------- what a card cares about / is (real oracle text) ----------

test('love: caresAbout and isWords read real rules text', () => {
  const expect = {
    'Dáin of the Ancient Halls': [['dwarf', 'attack'], ['dwarf']],
    // A "When ... enters" effect makes a card worth blinking: it shows in what the card is (for Brago-style commanders).
    'Craterclaw Colossus': [['artifact'], ['artifact', 'blink']],
    // An Equipment's own "equipped creature" and "Equip" lines are about itself.
    'Mjölnir, Storm Hammer': [['attack'], ['equipment', 'artifact', 'blink']],
    'Cloud, Midgar Mercenary': [['equipment'], ['soldier', 'blink']],
    'Magda, Brazen Outlaw': [['dwarf', 'dragon', 'treasure'], ['dwarf', 'berserker']],
    // "Sacrifice this artifact" in the ability it gives Treasures is about the Treasure itself.
    'Goldspan Dragon': [['treasure', 'attack'], ['dragon']],
    'Sword of the Animist': [['attack'], ['equipment', 'artifact']],
    // Draws a card off an opponent's spell: a draw card, not one that cares about your spells.
    'Esper Sentinel': [[], ['soldier', 'artifact', 'draw']],
    'Puresteel Paladin': [['equipment', 'artifact'], ['knight', 'draw']],
    // Reminder text ("It's an artifact with ...") does not count; the Treasure line itself does.
    'Storm-Kiln Artist': [['treasure', 'artifact', 'spells'], ['dwarf', 'shaman']],
    'Orthion, Hero of Lavabrink': [[], ['soldier']],
    'Baleful Strix': [[], ['artifact', 'blink', 'draw']],
  };
  for (const [name, [cares, is]] of Object.entries(expect)) {
    assert.deepEqual(caresAbout(C[name]), cares, `${name} cares about`);
    assert.deepEqual(isWords(C[name]), is, `${name} is`);
  }
  assert.deepEqual(caresAbout(KRENKO), ['goblin', 'token']);
  // "this Equipment" / "this artifact" is the card itself (current Scryfall wording), and evasion is not caring.
  for (const name of ['Sword of Fire and Ice', 'Batterskull', 'Skirk Shaman', 'Lightning Greaves']) {
    assert.deepEqual(caresAbout(C[name]).filter(w => w !== 'attack'), [], `${name} cares about nothing on the list`);
  }
  // "sacrifice this artifact" is itself; "sacrifice a creature" each upkeep is a sacrifice card (not about artifacts).
  assert.deepEqual(caresAbout(C['Eldrazi Monument']), ['death']);
  assert.equal(pickReason(C['Lightning Greaves'], C['Sword of Fire and Ice'], DAIN), 'Equipment, like Sword of Fire and Ice');
  assert.deepEqual(caresAbout(null), []);
});

test('love: tieWords pairs the commander word with the loved card word', () => {
  assert.deepEqual(tieWords(DAIN, C['Craterclaw Colossus']), ['dwarf', 'artifact']);
  assert.deepEqual(tieWords(DAIN, C['Cloud, Midgar Mercenary']), ['dwarf', 'equipment']);
  assert.deepEqual(tieWords(DAIN, C['Mjölnir, Storm Hammer']), ['dwarf', 'equipment']);
  assert.deepEqual(tieWords(DAIN, C['Goldspan Dragon']), ['dwarf', 'treasure']);
  // A creature type the card merely is (Orthion is a Soldier) is no link.
  assert.equal(tieWords(DAIN, C['Orthion, Hero of Lavabrink']), null);
  assert.deepEqual(tieWords(KRENKO, { name: 'Skullclamp', type_line: 'Artifact — Equipment', oracle_text: 'Equipped creature gets +1/-1.\nWhenever equipped creature dies, draw two cards.\nEquip {1}' }), ['goblin', 'death']);
});

test('love: tieQuery only builds searches from the fixed word list', () => {
  assert.equal(tieQuery(['dwarf', 'artifact'], ['R', 'W']), 'id<=rw legal:commander -t:basic (t:dwarf or o:dwarf or o:dwarves) ((o:artifact) or t:artifact)');
  assert.equal(tieQuery(['dwarf', 'artifact'], []), 'id<=c legal:commander -t:basic (t:dwarf or o:dwarf or o:dwarves) ((o:artifact) or t:artifact)');
  // A card can tie a word by being one: Squirrel Nest is an enchantment that cares about Squirrels.
  assert.equal(tieQuery(['squirrel', 'enchantment'], ['B', 'G']), 'id<=bg legal:commander -t:basic (t:squirrel or o:squirrel or o:squirrels) (((o:"enchantment spell" or o:"enchantments you control" or o:"enchantment card")) or t:enchantment)');
  assert.equal(tieQuery(['dwarf', 'o:"anything"'], ['R']), null);
  assert.equal(tieQuery(['__proto__'], ['R']), null);
  assert.equal(tieQuery([], ['R']), null);
});

// ---------- the lines people read ----------

test('love: reasonLine reads both cards and backs it with the average deck', () => {
  const avgCards = [
    { card: { name: 'Sol Ring', type_line: 'Artifact' }, qty: 7 },
    { card: { name: 'Sword', type_line: 'Artifact — Equipment' }, qty: 12 },
    { card: { name: 'Magda', type_line: 'Creature — Dwarf', oracle_text: 'create a Treasure token' }, qty: 4 },
  ];
  const opts = { commanderShort: 'Dáin', dirLabel: 'Equipment', avgCards };
  assert.equal(reasonLine(C['Craterclaw Colossus'], DAIN, opts), 'Craterclaw Colossus counts your artifacts, and the average Dáin Equipment deck has 19 artifacts.');
  assert.equal(reasonLine(C['Cloud, Midgar Mercenary'], DAIN, opts), 'Cloud finds you an Equipment and doubles triggers, and the average Dáin Equipment deck has 12 Equipment.');
  assert.equal(reasonLine(C['Mjölnir, Storm Hammer'], DAIN, opts), 'Mjölnir triggers each time the equipped creature attacks, and Dáin wants to attack every turn.');
  assert.equal(reasonLine(C['Magda, Brazen Outlaw'], DAIN, opts), 'Magda is a Dwarf, and Dáin cares about Dwarves; it also makes Treasure.');
  assert.equal(reasonLine(C['Puresteel Paladin'], DAIN, opts), 'Puresteel Paladin rewards each Equipment you play, and the average Dáin Equipment deck has 12 Equipment.');
  // No rules-text link: falls back to what the deck already runs, then to a plain line.
  assert.equal(reasonLine(C['Esper Sentinel'], DAIN, opts), 'The average Equipment deck already runs 19 artifacts like it.');
  assert.match(reasonLine(C['Orthion, Hero of Lavabrink'], DAIN, opts), /^The app can't read a link to Dáin from the rules text alone/);
  assert.equal(whyLine(KRENKO, DAIN, { commanderShort: 'Dáin' }), "It cares about Goblins; Dáin cares about Dwarves.");
  assert.deepEqual(doesWhat(C['Goldspan Dragon']).map(d => d.phrase), ['triggers when it attacks', 'makes Treasure']);
});

test('love: names, colours, shares and lifts in plain words', () => {
  assert.equal(shortName('Dáin of the Ancient Halls', { commander: true }), 'Dáin');
  assert.equal(shortName('Sword of the Animist'), 'Sword of the Animist');
  assert.equal(shortName('Cloud, Midgar Mercenary'), 'Cloud');
  assert.deepEqual(offColour(C['Baleful Strix'], ['R', 'W']), ['U', 'B']);
  assert.deepEqual(offColour(C['Craterclaw Colossus'], ['R', 'W']), []);
  assert.equal(colourWords(['U', 'B']), 'blue and black');
  assert.equal(colourWords(['W', 'U', 'B']), 'white, blue and black');
  assert.equal(shareLine({ decks: 4, of: 43 }, 'Dáin Equipment', 'Dáin'), 'In 9.3% of Dáin Equipment decks');
  assert.equal(shareLine(null, '', 'Dáin'), "Not among EDHREC's listed cards for Dáin: a surprise pick");
  assert.equal(liftLine(16.04, 'Cloud'), 'Played with Cloud 16× as often as usual');
  assert.equal(liftLine(3.14, 'Cloud'), 'Played with Cloud 3.1× as often as usual');
});

test('love: pickReason says why a supporting card is there', () => {
  const genji = { name: 'Genji Glove', type_line: 'Artifact — Equipment', oracle_text: 'Equipped creature has double strike.\nEquip {3}' };
  const axgard = { name: 'Axgard Armory', type_line: 'Land', oracle_text: '{1}{R}{R}{W}, {T}: Search your library for an Aura card and/or an Equipment card, reveal them, put them into your hand, then shuffle.' };
  const fullThrottle = { name: 'Full Throttle', type_line: 'Sorcery', oracle_text: 'After this main phase, there are two additional combat phases.' };
  assert.equal(pickReason(genji, C['Cloud, Midgar Mercenary'], DAIN), 'Equipment for Cloud');
  assert.equal(pickReason(genji, C['Mjölnir, Storm Hammer'], DAIN), 'Equipment, like Mjölnir');
  assert.equal(pickReason(axgard, C['Mjölnir, Storm Hammer'], DAIN), 'Rewards Equipment like Mjölnir');
  assert.equal(pickReason(C['Magda, Brazen Outlaw'], C['Mjölnir, Storm Hammer'], DAIN), 'A Dwarf for Dáin');
  assert.equal(pickReason(fullThrottle, C['Cloud, Midgar Mercenary'], DAIN), 'Gives extra combats');
  assert.equal(pickReason({ name: 'Plains', type_line: 'Basic Land — Plains', oracle_text: '' }, C['Cloud, Midgar Mercenary'], DAIN), '');
  // Real oracle text: a phase-out trick protects, removal and card draw say what they do.
  const clever = { name: 'Clever Concealment', type_line: 'Instant', oracle_text: 'Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature\'s color.)\nAny number of target nonland permanents you control phase out. (Treat them and anything attached to them as though they don\'t exist until your next turn.)' };
  const swords = { name: 'Swords to Plowshares', type_line: 'Instant', oracle_text: 'Exile target creature. Its controller gains life equal to its power.' };
  assert.equal(pickReason(clever, C['Cloud, Midgar Mercenary'], DAIN), 'Protects your creatures');
  assert.equal(pickReason(swords, C['Cloud, Midgar Mercenary'], DAIN), 'Removes a threat');
});

test('love: tieLabel keeps "is" apart from "cares about" and drops cards that do not tie', () => {
  const words = ['dwarf', 'artifact'];
  assert.equal(tieLabel(C['Storm-Kiln Artist'], words), 'A Dwarf that cares about artifacts');
  assert.equal(tieLabel(C['Magda, Brazen Outlaw'], words), 'A Dwarf that cares about artifacts');
  const armed = { name: 'Armed and Armored', type_line: 'Instant', oracle_text: 'Vehicles you control become artifact creatures until end of turn. Choose a Dwarf you control. Attach any number of Equipment you control to it.' };
  assert.equal(tieLabel(armed, ['dwarf', 'equipment']), 'Cares about Dwarves and Equipment');
  const brawler = { name: 'Goblin Brawler', type_line: 'Creature — Goblin Warrior', oracle_text: 'First strike\nThis creature can\'t be equipped.' };
  assert.equal(tieLabel(brawler, ['goblin', 'equipment']), '');
  // A Dwarf whose text never mentions artifacts does not tie Dwarves to artifacts.
  assert.equal(tieLabel({ name: 'Dwarf Soldier', type_line: 'Creature — Dwarf Soldier', oracle_text: 'Vigilance' }, words), '');
  assert.equal(tieLabel(null, words), '');
});

// ---------- joins ----------

const DAIN_CARDS = [
  { name: 'Genji Glove', decks: 4, of: 43, synergy: 0.08 },
  { name: 'Sword of Fire and Ice', decks: 6, of: 43, synergy: 0.05 },
  { name: 'Sol Ring', decks: 42, of: 43, synergy: 0.01 },
  { name: 'Skullclamp', decks: 30, of: 43, synergy: 0.3 },
  { name: 'Weak Link', decks: 3, of: 43, synergy: 0.01 },
];
const PLAYED = [
  { name: 'Genji Glove', lift: 16 }, { name: 'Sword of Fire and Ice', lift: 16.2 }, { name: 'Sol Ring', lift: 1.6 },
  { name: 'Skullclamp', lift: 2.1 }, { name: 'Baleful Strix', lift: 7 }, { name: 'Weak Link', lift: 9 }, { name: 'Low Lift', lift: 1.2 },
];

test('love: playedWithBoth joins the two lists (which also drops off-colour cards)', () => {
  const r = playedWithBoth(PLAYED, DAIN_CARDS, { exclude: ['Cloud, Midgar Mercenary'] });
  // Baleful Strix is not in the commander's list, Sol Ring and Weak Link miss the synergy bar, Low Lift the lift bar.
  assert.deepEqual(r.map(p => p.name), ['Genji Glove', 'Sword of Fire and Ice', 'Skullclamp']);
  assert.equal(r[0].share, 4 / 43);
  assert.deepEqual(playedWithBoth(PLAYED, DAIN_CARDS, { exclude: ['genji glove'] }).map(p => p.name), ['Sword of Fire and Ice', 'Skullclamp']);
  assert.deepEqual(playedWithBoth(null, DAIN_CARDS), []);
});

test('love: lesserPicks keeps cards in under 15% of decks, least played first', () => {
  const r = lesserPicks(playedWithBoth(PLAYED, DAIN_CARDS), 6);
  assert.deepEqual(r.map(p => p.name), ['Genji Glove', 'Sword of Fire and Ice']);
  const tie = lesserPicks([{ name: 'B', share: 0.1, lift: 2 }, { name: 'A', share: 0.1, lift: 5 }, { name: 'C', share: 0.2, lift: 9 }]);
  assert.deepEqual(tie.map(p => p.name), ['A', 'B']);
});

test('love: shareOut shows each pick once, under the loved card it is played with most', () => {
  const r = shareOut([
    { name: 'Cloud', picks: [{ name: 'Genji Glove', lift: 16 }, { name: 'Leyline Axe', lift: 11 }] },
    { name: 'Mjölnir', picks: [{ name: 'Leyline Axe', lift: 16 }, { name: 'Genji Glove', lift: 9.4 }, { name: 'Fire Crystal', lift: 2.3 }] },
  ]);
  assert.deepEqual(r.map(l => l.picks.map(p => p.name)), [['Genji Glove'], ['Leyline Axe', 'Fire Crystal']]);
});

test('love: pairLinks and combosFor', () => {
  const cards = [C['Craterclaw Colossus'], C['Mjölnir, Storm Hammer'], C['Cloud, Midgar Mercenary'], C['Orthion, Hero of Lavabrink']];
  const combos = { included: [], almost: [{ cards: ['Orthion, Hero of Lavabrink', 'Craterclaw Colossus'], missing: [], results: ['Near-infinitely powerful creatures you control until end of turn'] }] };
  const played = new Map([['cloud, midgar mercenary', [{ name: 'Mjölnir, Storm Hammer', lift: 7 }]]]);
  const r = pairLinks(cards, { combos, played });
  const by = Object.fromEntries(r.map(p => [`${p.a}|${p.b}`, p.why]));
  assert.deepEqual(by['Craterclaw Colossus|Mjölnir, Storm Hammer'], ['Craterclaw Colossus wants artifacts, and Mjölnir is an artifact']);
  assert.deepEqual(by['Mjölnir, Storm Hammer|Cloud, Midgar Mercenary'], ['Cloud wants Equipment, and Mjölnir is one', 'Often played together on EDHREC (7×)']);
  assert.deepEqual(by['Craterclaw Colossus|Orthion, Hero of Lavabrink'], ['Combo: Near-infinitely powerful creatures you control until end of turn']);
  // Pairs with nothing in common are left out; a card players run with both still links them.
  assert.equal(by['Cloud, Midgar Mercenary|Orthion, Hero of Lavabrink'], undefined);
  const played2 = new Map([['craterclaw colossus', [{ name: 'Genji Glove', lift: 3 }, { name: 'Counterspell', lift: 9 }]], ['cloud, midgar mercenary', [{ name: 'Genji Glove', lift: 16 }, { name: 'Counterspell', lift: 9 }]]]);
  const r2 = pairLinks([C['Craterclaw Colossus'], C['Cloud, Midgar Mercenary']], { played: played2, inColour: (n) => n !== 'Counterspell' });
  assert.deepEqual(r2[0].why, ['Players often run both with Genji Glove']);
  const almost = { included: [{ cards: ['A', 'B'], missing: [], results: ['x'] }], almost: [{ cards: ['A', 'C'], missing: ['C'], results: ['y'] }, { cards: ['D', 'E'], missing: ['E'], results: ['z'] }] };
  assert.deepEqual(combosFor('a', almost).map(c => [c.cards.join('+'), c.complete]), [['A+B', true], ['A+C', false]]);
  assert.deepEqual(combosFor('Q', almost), []);
  assert.deepEqual(combosFor('A', null), []);
});

// ---------- API ----------

before(installMockFetch);

function call(url) {
  const req = Readable.from([]);
  Object.assign(req, { url, method: 'GET', headers: {} });
  return new Promise((resolve) => {
    const headers = {};
    const res = { statusCode: 200, setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }) };
    love(req, res);
  });
}

test('love API: card page without commander or "New" lists, deduped, cached', async () => {
  const r = await call('/api/love?card=Skullclamp');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.card, { name: 'Skullclamp', decks: 250000 });
  assert.deepEqual(r.body.played.map(p => p.name), ['Brash Taunter', 'Disrupt Decorum', 'Counterspell', 'Goblin Chieftain', 'Palace Jailer', 'Vandalblast']);
  assert.equal(r.body.ties, undefined);
  assert.match(r.headers['cache-control'], /s-maxage/);
  assert.deepEqual(playedWith(null), []);
});

test('love API: ties search, none found, and a failed search keep the EDHREC part', async () => {
  let r = await call('/api/love?card=Skullclamp&ties=goblin,equipment&colours=R');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.ties.map(t => [t.name, t.words.join('+')]), [['Goblin Gaveleer', 'goblin+equipment'], ['Goblin Chieftain', 'goblin+equipment'], ['Siege-Gang Commander', 'goblin+equipment']]);
  assert.equal(r.body.ties[0].uri, 'https://scryfall.com/card/dds/36/goblin-gaveleer');
  assert.match(r.body.ties[0].oracle_text, /for each Equipment attached/);
  r = await call('/api/love?card=Skullclamp&ties=goblin,artifact&colours=R');
  assert.deepEqual(r.body.ties, []);
  assert.equal(r.body.ties_error, undefined);
  r = await call('/api/love?card=Skullclamp&ties=goblin,vehicle&colours=R');
  assert.equal(r.status, 200);
  assert.equal(r.body.played.length, 6);
  assert.match(r.body.ties_error, /Scryfall/);
  assert.equal(r.headers['cache-control'], 'no-store');
});

test('love API: no EDHREC page (403 or 404) is a note, EDHREC down is a 502, bad input is a 400', async () => {
  for (const name of ['Edhrec Forbids', 'Not A Real Card']) {
    const r = await call(`/api/love?card=${encodeURIComponent(name)}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.played, []);
    assert.equal(r.body.note, 'EDHREC has no page for this card.');
  }
  assert.equal((await call('/api/love?card=Edhrec%20Down')).status, 502);
  assert.equal((await call('/api/love')).status, 400);
  assert.equal((await call('/api/love?card=Sol%20Ring&ties=bogus')).status, 400);
  assert.equal((await call('/api/love?card=Sol%20Ring&ties=dwarf,artifact,equipment')).status, 400);
  assert.equal((await call('/api/love?card=Sol%20Ring&ties=dwarf&colours=RX')).status, 400);
});

// ---------- famous pairs: a true link, never "no link" (strict round 4) ----------

test('love: famous commander + card pairs get a true link from the rules text', async () => {
  const { LOVE_PAIRS } = await import('./love-pairs-fixtures.js');
  const want = {
    'Azusa, Lost but Seeking': /cares about lands/,
    'Spore Frog': /Spore Frog is a card with its own death or sacrifice effect, and Meren cares about creatures dying/,
    'Ponder': /Ponder is an instant or sorcery, and Talrand cares about instants and sorceries/,
    'Mayhem Devil': /Like Korvold, it cares about sacrificing permanents/,
    'Blood Artist': /cares about creatures dying and sacrifice/,
    'Crucible of Worlds': /cares about lands/,
    'Basalt Monolith': /Basalt Monolith is a nonland mana source, and Kinnan cares about nonland mana sources/,
    'Ingenious Infiltrator': /is a Ninja, and Yuriko cares about Ninjas/,
    "Dragonlord's Servant": /cares about Dragons/,
    'Bloodline Keeper // Lord of Lineage': /is a Vampire, and Edgar Markov cares about Vampires/,
    'Sterling Grove': /Sterling Grove is an enchantment, and Sythis cares about enchantments/,
    'Curiosity': /Curiosity is a card that draws cards, and Niv-Mizzet cares about drawing cards/,
    'Gravecrawler': /Gravecrawler is a Zombie, and Wilhelt cares about Zombies/,
    'Elvish Warmaster': /Elvish Warmaster is an Elf, and Lathril cares about Elves/,
    'Doubling Season': /cares about counters/,
  };
  assert.equal(LOVE_PAIRS.length, 15);
  for (const [cmd, card] of LOVE_PAIRS) {
    const line = reasonLine(card, cmd, {});
    assert.match(line, want[card.name], `${cmd.name} + ${card.name}: ${line}`);
    assert.doesNotMatch(line, /can't read a link/);
  }
  // The tie search uses a word both care about when there is one (Niv-Mizzet + Curiosity: drawing cards).
  const niv = LOVE_PAIRS.find(([c]) => /Niv-Mizzet/.test(c.name));
  assert.deepEqual(tieWords(niv[0], niv[1]), ['spells', 'draw']);
  // "non-Human" is not about Humans.
  const kinnan = LOVE_PAIRS.find(([c]) => /Kinnan/.test(c.name))[0];
  assert.deepEqual(caresAbout(kinnan), ['mana']);
});

test('love: Aura, graveyard and blink words read real rules text', () => {
  const W = NEW_WORD_CARDS;
  const expect = {
    // [cares about, is]
    'Muldrotha, the Gravetide': [['graveyard'], ['graveyard']],
    'Karador, Ghost Chieftain': [['graveyard'], ['spirit', 'graveyard']],
    "Stitcher's Supplier": [['graveyard', 'death'], ['zombie', 'graveyard', 'blink']],
    'Eternal Witness': [['graveyard'], ['shaman', 'graveyard', 'blink']],
    'Brago, King Eternal': [['blink'], ['spirit']],
    // Two sentences: "Exile another target creature. Return that card to the battlefield ..."
    'Roon of the Hidden Realm': [['blink'], ['soldier']],
    // Exiling your own creature and returning it is a blink, not removal.
    'Ephemerate': [['blink'], ['spells']],
    "Conjurer's Closet": [['blink'], ['artifact']],
    'Mulldrifter': [[], ['blink', 'draw']],
    "Light-Paws, Emperor's Voice": [['aura'], []],
    // "this Aura" is the card itself, so Rancor does not care about Auras; it is one.
    'Rancor': [[], ['aura', 'enchantment']],
    'Animate Dead': [['graveyard'], ['aura', 'enchantment', 'blink']],
    "Sram, Senior Edificer": [['equipment', 'vehicle', 'aura'], ['dwarf', 'draw']],
    // "Creatures can't attack you unless ..." is not caring about attacking.
    'Ghostly Prison': [[], ['enchantment']],
    "Kodama's Reach": [[], ['spells']],
  };
  for (const [name, [cares, is]] of Object.entries(expect)) {
    assert.deepEqual(caresAbout(W[name]), cares, `${name} cares about`);
    assert.deepEqual(isWords(W[name]), is, `${name} is`);
  }
  assert.equal(TIE_WORDS.graveyard.has(W["Stitcher's Supplier"]), true);
  assert.equal(TIE_WORDS.graveyard.has(W["Kodama's Reach"]), false);
  assert.equal(TIE_WORDS.blink.has(W.Mulldrifter), true, 'an "enters" effect is worth blinking');
  assert.equal(TIE_WORDS.blink.has(W['Ghostly Prison']), false);
  assert.equal(TIE_WORDS.aura.has(W.Rancor), true);
  // What a card does, in words that are true of it.
  assert.deepEqual(doesWhat(W['Ghostly Prison']).map(d => d.phrase), ['makes attacking you cost mana']);
  assert.deepEqual(doesWhat(W.Propaganda).map(d => d.phrase), ['makes attacking you cost mana']);
  assert.deepEqual(doesWhat(W.Ephemerate).map(d => d.phrase), ['exiles and returns permanents (blink)']);
  assert.deepEqual(doesWhat(W['Eternal Witness']).map(d => d.phrase), ['brings cards back from your graveyard']);
  assert.deepEqual(doesWhat(W["Stitcher's Supplier"]).map(d => d.phrase), ['mills cards']);
  assert.deepEqual(doesWhat(W["Kodama's Reach"]), []);
  // Links read from both cards.
  assert.deepEqual(tieWords(W['Brago, King Eternal'], W.Mulldrifter), ['blink', 'draw']);
  assert.match(tieQuery(['blink', 'graveyard'], ['W', 'U']), /^id<=wu legal:commander -t:basic \(\(\(o:"return it to the battlefield"[^)]*\) -o:transformed\) or \(o:"when ~ enters"/);
  assert.match(tieQuery(['aura'], ['W']), /\(t:aura or o:aura\)/);
  assert.equal(reasonLine(W.Mulldrifter, W['Brago, King Eternal']), 'Mulldrifter is a card with an "enters" effect, and Brago cares about blinking (exile, then return).');
  assert.equal(reasonLine(W.Rancor, W["Light-Paws, Emperor's Voice"]), 'Rancor is an Aura, and Light-Paws cares about Auras.');
  assert.match(reasonLine(W['Eternal Witness'], W['Muldrotha, the Gravetide']), /^Eternal Witness is a card that fills or uses your graveyard, and Muldrotha cares about your graveyard/);
  // Supporting cards: a blink card blinks the loved card; a graveyard card uses the graveyard too.
  assert.equal(pickReason(W.Ephemerate, W.Mulldrifter, W['Brago, King Eternal']), 'Blinks Mulldrifter to use its "enters" effect again');
  assert.equal(pickReason(W['Muldrotha, the Gravetide'], W['Eternal Witness'], W['Karador, Ghost Chieftain']), 'A card that fills or uses your graveyard for Eternal Witness');
  assert.equal(pickReason(W['Animate Dead'], W['Eternal Witness'], W['Karador, Ghost Chieftain']), 'Uses your graveyard, like Eternal Witness');
});

test('love: dying and coming back, returning transformed or boosting tokens is not blink or token-making', () => {
  const N = NOT_BLINK_CARDS;
  for (const c of Object.values(N)) {
    assert.equal(caresAbout(c).includes('blink'), false, `${c.name} does not care about blinking`);
    assert.equal(caresWord(c, 'blink'), false, `${c.name} does not care about blinking (caresWord)`);
    assert.equal(TIE_WORDS.blink.care.test(c.oracle_text), false, `${c.name} is not a blink card`);
    const said = doesWhat(c).map(d => d.phrase);
    assert.equal(said.includes('exiles and returns permanents (blink)'), false, `${c.name}: no blink line`);
    assert.equal(said.includes('makes creature tokens'), false, `${c.name}: no token line`);
  }
  // Cards that only boost or protect creature tokens do not count as making them.
  assert.equal(TIE_WORDS.token.has(N['Intangible Virtue']), false);
  assert.equal(TIE_WORDS.token.has(N['Emmara Tandris']), false);
  // Real blink cards still read as blink.
  const W = NEW_WORD_CARDS;
  for (const n of ['Roon of the Hidden Realm', 'Ephemerate', 'Brago, King Eternal', "Conjurer's Closet"]) {
    assert.equal(caresAbout(W[n]).includes('blink'), true, `${n} blinks`);
    assert.equal(caresWord(W[n], 'blink'), true, `${n} blinks (caresWord)`);
  }
});

test('love: "protects your creatures" only for phasing out your own permanents, not Oubliette', () => {
  const P = PROTECT_CARDS;
  const says = (n) => doesWhat(P[n]).map(d => d.phrase).includes('protects your creatures');
  assert.equal(says('Oubliette'), false, 'Oubliette phases out an opponent\'s creature');
  assert.equal(says("Teferi's Protection"), true);
  assert.equal(says('Clever Concealment'), true);
});

test('love: a commander that exiles only itself (any face name, or its first name) does not care about blinking', () => {
  const W = NEW_WORD_CARDS;
  for (const c of Object.values(SELF_EXILE_CARDS)) {
    assert.equal(caresAbout(c).includes('blink'), false, `${c.name} does not care about blinking`);
    assert.equal(caresWord(c, 'blink'), false, `${c.name} (caresWord)`);
    assert.equal(doesWhat(c).map(d => d.phrase).includes('exiles and returns permanents (blink)'), false, `${c.name}: no blink line`);
  }
  // The false line the strict check saw live: Jill + Mulldrifter.
  assert.doesNotMatch(reasonLine(W.Mulldrifter, SELF_EXILE_CARDS["Jill, Shiva's Dominant // Shiva, Warden of Ice"]), /blinking/);
});

test('love: a card naming itself with "\'s" or a two-letter name is about itself, not its own type', () => {
  const O = OWN_NAME_CARDS;
  const expect = {
    'Moon Girl and Devil Dinosaur': ['artifact', 'draw'],
    'Apocalypse Demon': ['graveyard', 'death'],
    'Ulvenwald Hydra': [],
    'Dragon Man, Reformed Robot': ['graveyard'],
  };
  for (const [n, cares] of Object.entries(expect)) assert.deepEqual(caresAbout(O[n]), cares, `${n} cares about`);
  // "When Ao dies": Ao has its own death effect.
  assert.equal(isWords(O['Ao, the Dawn Sky']).includes('death'), true);
  // The false line round 3 saw live: Ghalta is a Dinosaur, so Moon Girl "cares about Dinosaurs".
  const ghalta = { name: 'Ghalta, Primal Hunger', type_line: 'Legendary Creature — Dinosaur', oracle_text: 'This spell costs {X} less to cast, where X is the total power of creatures you control.\nTrample' };
  assert.doesNotMatch(reasonLine(ghalta, O['Moon Girl and Devil Dinosaur']) || '', /cares about Dinosaurs/);
});

test('love: "non-Aura" is not caring about Auras', () => {
  const A = NON_TYPE_CARDS["Abuelo's Awakening"];
  assert.equal(caresAbout(A).includes('aura'), false);
  assert.equal(caresAbout(A).includes('artifact'), true, 'it does return an artifact');
  assert.equal(tieLabel(A, ['aura', 'enchantment']), '');
  assert.deepEqual(caresAbout(NON_TYPE_CARDS['Sterling Grove']), ['enchantment']);
});

test('love: turning itself into a type ("becomes a Dinosaur", "It\'s an Aura") is not caring about that type', () => {
  const S = SELF_TYPE_CARDS;
  const expect = {
    'Reptil, Dinomorpher': [],
    "Frodo, Sauron's Bane": [],
    'Nog, Ambitious Cadet': ['land', 'graveyard'],
    'Kellan, Planar Trailblazer': [],
    'The Irencrag': [],
    'Necromancy': ['graveyard'],
    // "When Harold and Bob dies" is its own death: an effect it has, not caring about creatures dying.
    'Harold and Bob, First Numens': [],
    'Weatherlight Compleated': ['death'],
    'Kytheon, Hero of Akros // Gideon, Battle-Forged': ['attack'],
    'Drana, the Last Bloodchief': ['graveyard', 'counters', 'attack'],
    // Still caring: Emmara makes Soldier tokens, Hidetsugu casts an instant or sorcery, Lazav copies a graveyard card.
    // ("When Hidetsugu and Kairi dies" is its own death, not caring about creatures dying.)
    'Emmara, Soul of the Accord': ['soldier', 'token'],
    'Hidetsugu and Kairi': ['spells'],
  };
  for (const [n, cares] of Object.entries(expect)) assert.deepEqual(caresAbout(S[n]), cares, `${n} cares about`);
  assert.equal(caresWord(S['Lazav, the Multifarious'], 'graveyard'), true);
  // The false lines the strict check saw live.
  const ghalta = { name: 'Ghalta, Primal Hunger', type_line: 'Legendary Creature — Dinosaur', oracle_text: 'This spell costs {X} less to cast, where X is the total power of creatures you control.\nTrample' };
  assert.doesNotMatch(reasonLine(ghalta, S['Reptil, Dinomorpher']) || '', /cares about Dinosaurs/);
  assert.equal(tieLabel(S['The Irencrag'], ['equipment', 'artifact']), '');
  assert.equal(tieLabel(S.Necromancy, ['aura', 'enchantment']), '');
});

test('love: missed blink engines, Sagas returning themselves, own death, and making OTHER creatures a type', () => {
  const P = POLISH_CARDS;
  const blinks = (n) => caresAbout(P[n]).includes('blink');
  // Real blinks: another creature is exiled and returned (Deadeye's is in the ability it grants its pair).
  for (const n of ['Deadeye Navigator', 'Long River Lurker', "Gossip's Talent", 'Fortune, Loyal Steed']) {
    assert.equal(blinks(n), true, `${n} blinks`);
    assert.equal(caresWord(P[n], 'blink'), true, `${n} blinks (caresWord)`);
  }
  assert.deepEqual(doesWhat(P['Deadeye Navigator']).map(d => d.phrase), ['exiles and returns permanents (blink)']);
  // A Saga that exiles itself and returns "(front face up)" is not a blink, nor is "exile it instead".
  for (const n of ['Urabrask // The Great Work', "Clive, Ifrit's Dominant // Ifrit, Warden of Inferno"]) assert.equal(blinks(n), false, `${n} is not a blink`);
  // Its own death is its own effect, not caring about creatures dying; other creatures dying is.
  for (const n of ['Ao, the Dawn Sky', 'Hangarback Walker', 'Enduring Innocence']) assert.equal(caresAbout(P[n]).includes('death'), false, `${n}: own death only`);
  assert.equal(isWords(P['Hangarback Walker']).includes('death'), true, 'a creature with its own death effect');
  assert.equal(caresAbout(P['Blood Artist']).includes('death'), true);
  assert.equal(caresAbout(P['Korvold, Fae-Cursed King']).includes('death'), true, 'whenever you sacrifice a permanent');
  assert.equal(isWords(P['Sakura-Tribe Elder']).includes('death'), true, 'sacrifices itself');
  // A land sacrificing itself is a sacrifice, but not one Meren (creatures dying) cares about.
  const meren = NOT_BLINK_CARDS['Meren of Clan Nel Toth'];
  assert.doesNotMatch(pickReason(P['Command Beacon'], P['Sakura-Tribe Elder'], meren), /for Meren/);
  assert.doesNotMatch(reasonLine(P['Command Beacon'], meren), /Meren cares about creatures dying/);
  // Making another creature a type is not caring about that type; checking for it is.
  const expectNot = { 'Minsc, Beloved Ranger': 'giant', 'Sensei Golden-Tail': 'samurai', 'Allosaurus Shepherd': 'dinosaur', Lignify: 'treefolk', 'Nim Deathmantle': 'zombie', 'Kaya, Intangible Slayer': 'aura' };
  for (const [n, w] of Object.entries(expectNot)) assert.equal(caresAbout(P[n]).includes(w), false, `${n} does not care about ${w}`);
  assert.equal(caresAbout(P['Blade of the Bloodchief']).includes('vampire'), true, '"If equipped creature is a Vampire" is a check');
});

test('love: a Phoenix returning itself is not blink; granted death triggers still count; Korvold wants any sacrifice', () => {
  const Q = POLISH2_CARDS, P = POLISH_CARDS;
  // "When this creature dies, exile it ... return it" and "Whenever this creature attacks, exile it": the card itself.
  for (const n of ['Bogardan Phoenix', 'Meandering Towershell']) {
    assert.equal(caresAbout(Q[n]).includes('blink'), false, `${n} is not a blink`);
    assert.equal(doesWhat(Q[n]).map(d => d.phrase).includes('exiles and returns permanents (blink)'), false, `${n}: no blink line`);
  }
  // A death trigger given to another creature is about creatures dying, not the card's own death.
  for (const n of ['Undying Malice', 'Not Dead After All']) assert.equal(caresAbout(Q[n]).includes('death'), true, `${n} cares about dying`);
  // Mind Stone and Evolving Wilds sacrifice themselves: Korvold rewards that.
  for (const n of ['Mind Stone', 'Evolving Wilds']) {
    assert.match(reasonLine(Q[n], P['Korvold, Fae-Cursed King']), new RegExp(`^${n} is a card that sacrifices itself, and Korvold cares about sacrificing permanents`), `${n} for Korvold`);
  }
  // "flip a coin for each creature that isn't a Demon": Rakdos spares Demons, so it still cares about them.
  assert.equal(caresAbout(Q['Rakdos, the Showstopper']).includes('demon'), true);
  // "It perpetually becomes a Spirit" is about the returned card; "non-Spirit" is not about Spirits.
  assert.equal(caresAbout(Q["Veko, Death's Doorkeeper"]).includes('spirit'), false);
});

test('love: "creatures died this turn" cares about creatures dying, even when the card also has its own death trigger', () => {
  for (const c of Object.values(DIED_CARDS)) assert.equal(caresAbout(c).includes('death'), true, c.name);
});

test('love: a land or artifact sacrificing itself feeds Korvold, not cards that need creatures to die', () => {
  const R = POLISH3_CARDS, P = POLISH_CARDS, Q = POLISH2_CARDS;
  const meren = NOT_BLINK_CARDS['Meren of Clan Nel Toth'];
  for (const n of ['Mind Stone', 'Evolving Wilds']) {
    assert.deepEqual(isWords(Q[n]).filter(w => w === 'death' || w === 'sacrifice'), ['sacrifice'], `${n} sacrifices itself, it is not a death card`);
    for (const holder of [meren, P['Blood Artist'], R['Grave Pact'], R['Prossh, Skyraider of Kher']]) {
      assert.doesNotMatch(reasonLine(Q[n], holder), /cares about creatures dying/, `${n} vs ${holder.name}`);
      assert.doesNotMatch(pickReason(Q[n], holder, meren), /dying|sacrific/i, `${n} pick vs ${holder.name}`);
    }
  }
  assert.equal(caresAbout(P['Korvold, Fae-Cursed King']).includes('sacrifice'), true);
  for (const n of ['Grave Pact', 'Prossh, Skyraider of Kher']) assert.equal(caresAbout(R[n]).includes('sacrifice'), false, `${n} only sacrifices creatures`);
  assert.equal(isWords(P['Sakura-Tribe Elder']).includes('death'), true, 'a creature sacrificing itself is a death card');
  // Links between two loved cards (the reviewer saw "Blood Artist wants creatures dying and sacrifice, and Command Beacon is one").
  const why = (a, b) => pairLinks([a, b]).flatMap(l => l.why).join(' | ');
  assert.doesNotMatch(why(P['Blood Artist'], P['Command Beacon']), /Command Beacon is/);
  assert.doesNotMatch(why(R['Grave Pact'], Q['Evolving Wilds']), /Evolving Wilds is/);
  assert.match(why(P['Korvold, Fae-Cursed King'], Q['Mind Stone']), /Korvold wants sacrificing permanents, and Mind Stone is a card that sacrifices itself/);
  // Rivaz gives its Dragons "When this creature dies, exile it.": a drawback, not caring about dying.
  assert.equal(caresAbout(R['Rivaz of the Claw']).includes('death'), false);
  // "As long as equipped/enchanted creature is a X" checks for X, like "If".
  assert.equal(caresAbout(R['Bladed Bracers']).includes('angel'), true);
  assert.equal(caresAbout(R["Lavamancer's Skill"]).includes('wizard'), true);
});

test('love: "sacrificing permanents" is only YOUR sacrifices of any permanent (Korvold, Mazirek, Carmen)', () => {
  const S = SACRIFICE_CARDS, P = POLISH_CARDS, Q = POLISH2_CARDS;
  for (const n of ['Mazirek, Kraul Death Priest', 'Carmen, Cruel Skymarcher']) assert.equal(caresAbout(S[n]).includes('sacrifice'), true, n);
  assert.equal(caresAbout(P['Korvold, Fae-Cursed King']).includes('sacrifice'), true);
  // Opponents sacrificing (Tergrid), land-only or artifact-only outlets: a self-sacrificing land or artifact is not "for" them.
  for (const n of ['Tergrid, God of Fright // Tergrid\'s Lantern', 'The Gitrog Monster', 'Slobad, Goblin Tinkerer', 'Krark-Clan Ironworks', 'Zuran Orb', 'Entish Restoration']) {
    assert.equal(caresAbout(S[n]).includes('sacrifice'), false, `${n} is not a "sacrificing permanents" card`);
    for (const m of ['Mind Stone', 'Evolving Wilds']) {
      assert.doesNotMatch(reasonLine(Q[m], S[n]), /sacrificing permanents/, `${m} vs ${n}`);
      assert.doesNotMatch(pairLinks([S[n], Q[m]]).flatMap(l => l.why).join(' '), /wants sacrificing permanents/, `${n} + ${m}`);
    }
  }
  // "Rewards" only for a trigger on each sacrifice.
  assert.equal(pickReason(S['Carmen, Cruel Skymarcher'], Q['Evolving Wilds'], P['Korvold, Fae-Cursed King']), 'Triggers each time you sacrifice Evolving Wilds');
  assert.doesNotMatch(pickReason(S['Entish Restoration'], Q['Evolving Wilds'], P['Korvold, Fae-Cursed King']), /Rewards/);
});

test('love: "sacrifices itself" reads only the card\'s own text; "may sacrifice" to dodge a lock is not caring', () => {
  const S = SACRIFICE_CARDS;
  assert.equal(TIE_WORDS.sacrifice.has(S['Rain of Filth']), false); // gives lands a quoted ability
  assert.equal(TIE_WORDS.sacrifice.has(S['Underworld Breach']), true); // "sacrifice this enchantment"
  assert.equal(TIE_WORDS.sacrifice.has(POLISH2_CARDS['Mind Stone']), true);
  assert.equal(caresAbout(S['Damping Engine']).includes('sacrifice'), false);
});

test('love: a sacrifice paid by opponents or for a ward is not "sacrificing permanents"; your own outlets are', () => {
  const S = SACRIFICE_CARDS;
  for (const n of ["Ulamog's Dreadsire", 'Mishra, Tamer of Mak Fawa', 'Zoyowa Lava-Tongue', 'Braids, Arisen Nightmare', "Volrath's Curse"]) {
    assert.equal(caresAbout(S[n]).includes('sacrifice'), false, n);
  }
  for (const n of ['Tecton, Malignant Ruin', 'Barrin, Master Wizard']) assert.equal(caresAbout(S[n]).includes('sacrifice'), true, n);
});
