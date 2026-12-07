// Hand-written test data shaped like real Scryfall / EDHREC responses.
import { KRENKO_PLAYED } from './swaps-fixtures.js';
// expect = the roles the classifier should find.

export const CARDS = [
  { name: 'Krenko, Mob Boss', type_line: 'Legendary Creature — Goblin Warrior', cmc: 4, color_identity: ['R'], oracle_text: '{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.', expect: [] },
  { name: 'Sol Ring', type_line: 'Artifact', cmc: 1, oracle_text: '{T}: Add {C}{C}.', expect: ['Ramp'] },
  { name: 'Arcane Signet', type_line: 'Artifact', cmc: 2, oracle_text: "{T}: Add one mana of any color in your commander's color identity.", expect: ['Ramp'] },
  { name: 'Cultivate', type_line: 'Sorcery', cmc: 3, oracle_text: 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.', expect: ['Ramp'] },
  { name: 'Llanowar Elves', type_line: 'Creature — Elf Druid', cmc: 1, oracle_text: '{T}: Add {G}.', expect: ['Ramp'] },
  { name: 'Dockside Extortionist', type_line: 'Creature — Goblin Pirate', cmc: 2, oracle_text: 'When Dockside Extortionist enters, create X Treasure tokens, where X is the number of artifacts and enchantments your opponents control.', expect: ['Ramp'] },
  { name: 'Swords to Plowshares', type_line: 'Instant', cmc: 1, oracle_text: 'Exile target creature. Its controller gains life equal to its power.', expect: ['Removal'] },
  { name: 'Path to Exile', type_line: 'Instant', cmc: 1, oracle_text: 'Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.', expect: ['Removal'] },
  { name: 'Lightning Bolt', type_line: 'Instant', cmc: 1, oracle_text: 'Lightning Bolt deals 3 damage to any target.', expect: ['Removal'] },
  { name: 'Beast Within', type_line: 'Instant', cmc: 3, oracle_text: 'Destroy target permanent. Its controller creates a 3/3 green Beast creature token.', expect: ['Removal'] },
  { name: 'Chaos Warp', type_line: 'Instant', cmc: 3, oracle_text: 'The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it’s a permanent card, they put it onto the battlefield.', expect: ['Removal'] },
  { name: 'Cyclonic Rift', type_line: 'Instant', cmc: 2, oracle_text: "Return target nonland permanent you don't control to its owner's hand.\nOverload {6}{U} (You may cast this spell for its overload cost. If you do, change its text by replacing all instances of \"target\" with \"each.\")", expect: ['Removal', 'Board wipes'] },
  { name: 'Infernal Grasp', type_line: 'Instant', cmc: 2, oracle_text: 'Destroy target creature. You lose 2 life.', expect: ['Removal'] },
  { name: 'Wrath of God', type_line: 'Sorcery', cmc: 4, oracle_text: "Destroy all creatures. They can't be regenerated.", expect: ['Board wipes'] },
  { name: 'Blasphemous Act', type_line: 'Sorcery', cmc: 9, oracle_text: 'This spell costs {1} less to cast for each creature on the battlefield.\nBlasphemous Act deals 13 damage to each creature.', expect: ['Board wipes'] },
  { name: 'Toxic Deluge', type_line: 'Sorcery', cmc: 3, oracle_text: 'As an additional cost to cast this spell, pay X life.\nAll creatures get -X/-X until end of turn.', expect: ['Board wipes'] },
  { name: 'Counterspell', type_line: 'Instant', cmc: 2, oracle_text: 'Counter target spell.', expect: ['Counterspells'] },
  { name: 'Demonic Tutor', type_line: 'Sorcery', cmc: 2, oracle_text: 'Search your library for a card, put that card into your hand, then shuffle.', expect: ['Tutors'] },
  { name: 'Rhystic Study', type_line: 'Enchantment', cmc: 3, oracle_text: 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', expect: ['Card draw'] },
  { name: 'Harmonize', type_line: 'Sorcery', cmc: 4, oracle_text: 'Draw three cards.', expect: ['Card draw'] },
  { name: 'Skullclamp', type_line: 'Artifact — Equipment', cmc: 1, oracle_text: 'Equipped creature gets +1/-1.\nWhenever equipped creature dies, draw two cards.\nEquip {1}', expect: ['Card draw'] },
  { name: "Jeska's Will", type_line: 'Sorcery', cmc: 3, oracle_text: "Choose one. If you control a commander as you cast this spell, you may choose both instead.\n• Add {R} for each card in target opponent's hand.\n• Exile the top three cards of your library. You may play them this turn.", expect: ['Ramp', 'Card draw'] },
  { name: 'Goblin Chieftain', type_line: 'Creature — Goblin', cmc: 3, oracle_text: 'Haste\nOther Goblin creatures you control get +1/+1 and have haste.', expect: [] },
  { name: 'Reanimate', type_line: 'Sorcery', cmc: 1, oracle_text: 'Put target creature card from a graveyard onto the battlefield under your control. You lose life equal to its mana value.', expect: [] },
  { name: 'Command Tower', type_line: 'Land', cmc: 0, oracle_text: "{T}: Add one mana of any color in your commander's color identity.", expect: [] },
  { name: 'Bojuka Bog', type_line: 'Land', cmc: 0, oracle_text: "Bojuka Bog enters tapped.\nWhen Bojuka Bog enters, exile target player's graveyard.\n{T}: Add {B}.", expect: [] },
  { name: 'Mountain', type_line: 'Basic Land — Mountain', cmc: 0, oracle_text: '({T}: Add {R}.)', expect: [] },
  { name: 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', type_line: 'Enchantment — Saga // Enchantment Creature — Goblin Shaman', cmc: 3, card_faces: [
    { type_line: 'Enchantment — Saga', oracle_text: '(As this Saga enters and after your draw step, add a lore counter.)\nI — Create a 2/2 red Goblin Shaman creature token with "Whenever this creature attacks, create a Treasure token."\nII — You may discard up to two cards. If you do, draw that many cards.\nIII — Exile this Saga, then return it to the battlefield transformed under your control.' },
    { type_line: 'Enchantment Creature — Goblin Shaman', oracle_text: '{1}, {T}: Create a token that\'s a copy of another target nonlegendary creature you control, except it has haste. Sacrifice it at the beginning of the next end step.' },
  ], expect: ['Ramp', 'Card draw'] },
  // A partner pair (real oracle text), for the two-commander average deck below.
  { name: 'Thrasios, Triton Hero', type_line: 'Legendary Creature — Merfolk Wizard', cmc: 2, color_identity: ['G', 'U'], oracle_text: "{4}: Scry 1, then reveal the top card of your library. If it's a land card, put it onto the battlefield tapped. Otherwise, draw a card.\nPartner (You can have two commanders if both have partner.)", expect: ['Card draw'] },
  { name: 'Tymna the Weaver', type_line: 'Legendary Creature — Human Cleric', cmc: 3, color_identity: ['B', 'W'], oracle_text: 'Lifelink\nAt the beginning of each of your postcombat main phases, you may pay X life, where X is the number of opponents that were dealt combat damage this turn. If you do, draw X cards.\nPartner (You can have two commanders if both have partner.)', expect: ['Card draw'] },
  // Added 5 Dec 2026 (Scryfall oracle text of that day): damage "equal to" a power, aimed at a creature, is removal.
  { name: 'Thorin, Mountain-king', type_line: 'Legendary Creature — Dwarf Noble', cmc: 4, oracle_text: 'Trample\nWhen Thorin enters, attach any number of target Equipment you control to target creature you control. When one or more Equipment become attached to that creature this way, that creature deals damage equal to its power to up to one target creature.', expect: ['Removal'] },
  { name: 'Rabid Bite', type_line: 'Sorcery', cmc: 2, oracle_text: "Rabid Bite deals damage equal to the power of target creature you control to target creature you don't control.", expect: ['Removal'] },
  { name: 'Craterclaw Colossus', type_line: 'Artifact Creature — Beast Construct', cmc: 7, oracle_text: 'Haste\nWhen this creature enters, creatures you control gain trample and get +X/+0 until end of turn, where X is the number of artifacts you control.', expect: [] },
  // Added 4 Dec 2026 with Scryfall's oracle text of that day: cards the audit found in the wrong bucket, and close cousins that must not move.
  { name: "Nature's Lore", type_line: "Sorcery", cmc: 2, oracle_text: "Search your library for a Forest card, put that card onto the battlefield, then shuffle.", expect: ['Ramp'] },
  { name: "Farseek", type_line: "Sorcery", cmc: 2, oracle_text: "Search your library for a Plains, Island, Swamp, or Mountain card, put it onto the battlefield tapped, then shuffle.", expect: ['Ramp'] },
  { name: "Skyshroud Claim", type_line: "Sorcery", cmc: 4, oracle_text: "Search your library for up to two Forest cards, put them onto the battlefield, then shuffle.", expect: ['Ramp'] },
  { name: "Knight of the White Orchid", type_line: "Creature — Human Knight", cmc: 2, oracle_text: "First strike\nWhen this creature enters, if an opponent controls more lands than you, you may search your library for a Plains card, put it onto the battlefield, then shuffle.", expect: ['Ramp'] },
  { name: "Sign in Blood", type_line: "Sorcery", cmc: 2, oracle_text: "Target player draws two cards and loses 2 life.", expect: ['Card draw'] },
  { name: "Wheel of Fortune", type_line: "Sorcery", cmc: 3, oracle_text: "Each player discards their hand, then draws seven cards.", expect: ['Card draw'] },
  { name: "Fact or Fiction", type_line: "Instant", cmc: 4, oracle_text: "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard.", expect: ['Card draw'] },
  { name: "Dig Through Time", type_line: "Instant", cmc: 8, oracle_text: "Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nLook at the top seven cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order.", expect: ['Card draw'] },
  { name: "Impulse", type_line: "Instant", cmc: 2, oracle_text: "Look at the top four cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order.", expect: ['Card draw'] },
  { name: "Necropotence", type_line: "Enchantment", cmc: 3, oracle_text: "Skip your draw step.\nWhenever you discard a card, exile that card from your graveyard.\nPay 1 life: Exile the top card of your library face down. Put that card into your hand at the beginning of your next end step.", expect: ['Card draw'] },
  { name: "Oblivion Ring", type_line: "Enchantment", cmc: 3, oracle_text: "When this enchantment enters, exile another target nonland permanent.\nWhen this enchantment leaves the battlefield, return the exiled card to the battlefield under its owner's control.", expect: ['Removal'] },
  { name: "Curse of the Swine", type_line: "Sorcery", cmc: 2, oracle_text: "Exile X target creatures. For each creature exiled this way, its controller creates a 2/2 green Boar creature token.", expect: ['Removal'] },
  { name: "Darksteel Mutation", type_line: "Enchantment — Aura", cmc: 2, oracle_text: "Enchant creature\nEnchanted creature is an Insect artifact creature with base power and toughness 0/1 and has indestructible, and it loses all other abilities, card types, and creature types.", expect: ['Removal'] },
  { name: "Song of the Dryads", type_line: "Enchantment — Aura", cmc: 3, oracle_text: "Enchant permanent\nEnchanted permanent is a colorless Forest land.", expect: ['Removal'] },
  { name: "Imprisoned in the Moon", type_line: "Enchantment — Aura", cmc: 3, oracle_text: "Enchant creature, land, or planeswalker\nEnchanted permanent is a colorless land with \"{T}: Add {C}\" and loses all other card types and abilities.", expect: ['Removal'] },
  { name: "Kenrith's Transformation", type_line: "Enchantment — Aura", cmc: 2, oracle_text: "Enchant creature\nWhen this Aura enters, draw a card.\nEnchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3. (It loses all other card types and creature types.)", expect: ['Removal','Card draw'] },
  { name: "Council's Judgment", type_line: "Sorcery", cmc: 3, oracle_text: "Will of the council — Starting with you, each player votes for a nonland permanent you don't control. Exile each permanent with the most votes or tied for most votes.", expect: ['Removal'] },
  { name: "Ephemerate", type_line: "Instant", cmc: 1, oracle_text: "Exile target creature you control, then return it to the battlefield under its owner's control.\nRebound (If you cast this spell from your hand, exile it as it resolves. At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost.)", expect: [] },
  { name: "Felidar Guardian", type_line: "Creature — Cat Beast", cmc: 4, oracle_text: "When this creature enters, you may exile another target permanent you control, then return that card to the battlefield under its owner's control.", expect: [] },
  { name: "Dream Fracture", type_line: "Instant", cmc: 3, oracle_text: "Counter target spell. Its controller draws a card.\nDraw a card.", expect: ['Counterspells','Card draw'] },
  { name: "Vandalblast", type_line: "Sorcery", cmc: 1, oracle_text: "Destroy target artifact you don't control.\nOverload {4}{R} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")", expect: ['Removal','Board wipes'] },
  { name: "Mizzium Mortars", type_line: "Sorcery", cmc: 2, oracle_text: "Mizzium Mortars deals 4 damage to target creature you don't control.\nOverload {3}{R}{R}{R} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")", expect: ['Removal','Board wipes'] },
  { name: "Living Death", type_line: "Sorcery", cmc: 5, oracle_text: "Each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the battlefield.", expect: ['Board wipes'] },
  { name: "Finale of Devastation", type_line: "Sorcery", cmc: 2, oracle_text: "Search your library and/or graveyard for a creature card with mana value X or less and put it onto the battlefield. If you search your library this way, shuffle. If X is 10 or more, creatures you control get +X/+X and gain haste until end of turn.", expect: ['Tutors'] },
  { name: "Valakut Awakening // Valakut Stoneforge", type_line: "Instant // Land", cmc: 3, oracle_text: "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one.\nThis land enters tapped.\n{T}: Add {R}.", expect: ['Card draw'] },
  { name: "Sea Gate Restoration // Sea Gate, Reborn", type_line: "Sorcery // Land", cmc: 7, oracle_text: "Draw cards equal to the number of cards in your hand plus one. You have no maximum hand size for the rest of the game.\nAs this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {U}.", expect: ['Card draw'] },
  { name: "Vision Skeins", type_line: "Instant", cmc: 2, oracle_text: "Each player draws two cards.", expect: ['Card draw'] },
  { name: "Remand", type_line: "Instant", cmc: 2, oracle_text: "Counter target spell. If that spell is countered this way, put it into its owner's hand instead of into that player's graveyard.\nDraw a card.", expect: ['Counterspells','Card draw'] },
  { name: "Ghostly Flicker", type_line: "Instant", cmc: 3, oracle_text: "Exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control.", expect: [] },
  { name: "Flickerwisp", type_line: "Creature — Elemental", cmc: 3, oracle_text: "Flying\nWhen this creature enters, exile another target permanent. Return that card to the battlefield under its owner's control at the beginning of the next end step.", expect: [] },
  { name: "Liliana of the Veil", type_line: "Legendary Planeswalker — Liliana", cmc: 3, oracle_text: "+1: Each player discards a card.\n−2: Target player sacrifices a creature.\n−6: Separate all permanents target player controls into two piles. That player sacrifices all permanents in the pile of their choice.", expect: ['Removal'] },
  { name: "Cloudshift", type_line: "Instant", cmc: 1, oracle_text: "Exile target creature you control, then return that card to the battlefield under your control.", expect: [] },
  { name: "Damn", type_line: "Sorcery", cmc: 2, oracle_text: "Destroy target creature. A creature destroyed this way can't be regenerated.\nOverload {2}{W}{W} (You may cast this spell for its overload cost. If you do, change \"target\" in its text to \"each.\")", expect: ['Removal','Board wipes'] },
  { name: "Banishing Light", type_line: "Enchantment", cmc: 3, oracle_text: "When this enchantment enters, exile target nonland permanent an opponent controls until this enchantment leaves the battlefield.", expect: ['Removal'] },
  { name: "Journey to Nowhere", type_line: "Enchantment", cmc: 2, oracle_text: "When this enchantment enters, exile target creature.\nWhen this enchantment leaves the battlefield, return the exiled card to the battlefield under its owner's control.", expect: ['Removal'] },
  { name: "Chulane, Teller of Tales", type_line: "Legendary Creature — Human Druid", cmc: 5, oracle_text: "Vigilance\nWhenever you cast a creature spell, draw a card, then you may put a land card from your hand onto the battlefield.\n{3}, {T}: Return target creature you control to its owner's hand.", expect: ['Ramp','Card draw'] },
  { name: "Dark Deal", type_line: "Sorcery", cmc: 3, oracle_text: "Each player discards all the cards in their hand, then draws that many cards minus one.", expect: ['Card draw'] },
  { name: "Fell the Profane // Fell Mire", type_line: "Instant // Land", cmc: 4, oracle_text: "Destroy target creature or planeswalker.\nAs this land enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {B}.", expect: ['Removal'] },
  { name: "Assassin's Trophy", type_line: "Instant", cmc: 2, oracle_text: "Destroy target permanent an opponent controls. Its controller may search their library for a basic land card, put it onto the battlefield, then shuffle.", expect: ['Removal'] },
  { name: "Pacifism", type_line: "Enchantment — Aura", cmc: 2, oracle_text: "Enchant creature\nEnchanted creature can't attack or block.", expect: ['Removal'] },
];

// Average deck for the mock commander (commander line included, like EDHREC).
export const KRENKO_DECK = [
  '1 Krenko, Mob Boss', '1 Sol Ring', '1 Arcane Signet', '1 Dockside Extortionist', "1 Jeska's Will",
  '1 Lightning Bolt', '1 Chaos Warp', '1 Blasphemous Act', '1 Skullclamp', '1 Goblin Chieftain',
  '1 Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', '1 Command Tower', '30 Mountain',
];

// EDHREC's directions for Krenko (shape of tag_counts / panels.taglinks), one junk row that must be dropped.
export const KRENKO_THEMES = [
  { value: 'Goblins', slug: 'goblins', count: 4100 }, { value: 'Tokens', slug: 'tokens', count: 2600 },
  { value: 'Go Wide', slug: 'go-wide', count: 900 }, { value: 'Aristocrats', slug: 'aristocrats', count: 410 },
  { value: 'Burn', slug: 'burn', count: 8 }, { value: '<b>bad</b>', slug: 'Bad Slug!', count: 5 },
];

// Card stats lists like EDHREC's commander page: [name, share of decks, synergy, lift].
// `goblins` shifts a few shares so the direction has cards that set it apart.
const KRENKO_ROWS = [
  ['Skullclamp', 0.62, 0.41, 3.1], ['Goblin Chieftain', 0.55, 0.5, 6.2], ['Lightning Bolt', 0.4, 0.05, 1.2],
  ['Blasphemous Act', 0.35, 0.1, 1.4], ['Chaos Warp', 0.3, 0.02, 1.1], ['Mountain', 0.99, 0, 1],
  ['Brash Taunter', 0.12, 0.09, 2.4], ['Disrupt Decorum', 0.08, 0.07, 3.3], ['Vision Skeins', 0.05, 0.04, 2.9],
  ['Palace Jailer', 0.11, 0.02, 1.3], ['Tempt with Discovery', 0.06, 0.05, 2.2], ['Wheel of Fortune', 0.14, 0.12, 2.0],
  ['Mizzium Mortars', 0.13, 0.03, 1.1], ['Vandalblast', 0.09, 0.06, 1.8], ['Krenko, Mob Boss', 1, 0, 1],
  ['Jeska\'s Will', 0.31, 0.12, 1.6], ['Dockside Extortionist', 0.2, 0.08, 1.4],
];
function KRENKO_LISTS(n, goblins = false) {
  const views = KRENKO_ROWS.map(([name, s, synergy, lift]) => {
    const share = goblins && name === 'Goblin Chieftain' ? 0.9 : goblins && name === 'Chaos Warp' ? 0.05 : s;
    return { name, num_decks: Math.round(n * share), potential_decks: n, synergy, lift };
  });
  return [{ header: 'High Synergy Cards', cardviews: views.slice(0, 6) }, { header: 'Creatures', cardviews: views.slice(6) },
    { header: 'New Cards', cardviews: [{ name: 'Skullclamp', num_decks: 1, potential_decks: 2, synergy: 0.5 }] }];
}

export const EDHREC = {
  'average-decks/krenko-mob-boss': {
    header: 'Average Deck for Krenko, Mob Boss', deck: KRENKO_DECK,
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', sanitized: 'krenko-mob-boss', color_identity: ['R'], num_decks: 23456 } } },
  },
  'average-decks/krenko-mob-boss/core': {
    header: 'Average Deck for Krenko, Mob Boss - Core', deck: KRENKO_DECK.slice(0, 8).concat(['34 Mountain']),
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 1200 } } },
  },
  'commanders/krenko-mob-boss': {
    creature: 31, instant: 9, sorcery: 8, artifact: 10, enchantment: 3, battle: 0, planeswalker: 0, land: 38, basic: 26, nonbasic: 12,
    tag_counts: KRENKO_THEMES,
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', sanitized: 'krenko-mob-boss', color_identity: ['R'], num_decks: 23456 }, cardlists: KRENKO_LISTS(23456) } },
  },
  // Directions (EDHREC themes). Goblins is big enough for its own gems; Burn is a small sample.
  'average-decks/krenko-mob-boss/goblins': {
    deck: KRENKO_DECK.filter(l => !l.includes('Mountain') && !l.includes('Chaos Warp')).concat(['1 Goblin Chieftain', '1 Skullclamp', '27 Mountain']),
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 4100 } } },
  },
  'commanders/krenko-mob-boss/goblins': {
    land: 35, creature: 36, tag_counts: KRENKO_THEMES,
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 4100 }, cardlists: KRENKO_LISTS(4100, true) } },
  },
  'average-decks/krenko-mob-boss/burn': {
    deck: KRENKO_DECK.filter(l => !l.includes('Mountain') && !l.includes('Skullclamp')).concat(['2 Lightning Bolt', '31 Mountain']),
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 8 } } },
  },
  'commanders/krenko-mob-boss/burn': {
    land: 36, panels: { taglinks: KRENKO_THEMES },
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 8 }, cardlists: KRENKO_LISTS(8) } },
  },
  // A direction with a bracket: EDHREC's order is {slug}/{bracket}/{theme} (the cut/add block's tests).
  'average-decks/krenko-mob-boss/core/goblins': {
    header: 'Average Deck for Krenko, Mob Boss - Core Goblins', deck: KRENKO_DECK.slice(0, 6).concat(['36 Mountain']),
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 640 } } },
  },
  'commanders/krenko-mob-boss/core/goblins': {
    land: 37, creature: 34, tag_counts: [{ count: 640, slug: 'goblins', value: 'Goblins' }, { count: 210, slug: 'tokens', value: 'Tokens' }, { slug: '../x', value: 'Bad', count: 9 }],
    panels: { taglinks: [{ count: 99, slug: 'only-this-page', value: 'Ignored when tag_counts is there' }] },
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 640 }, cardlists: KRENKO_PLAYED } },
  },
  'commanders/krenko-mob-boss/core': { land: 38, creature: 30, container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 1200 } } } },
  // More brackets, so `npm run mock` can show the cross-bracket table. Exhibition is left out on purpose.
  'average-decks/krenko-mob-boss/upgraded': {
    deck: KRENKO_DECK.filter(l => !l.includes('Mountain')).concat(['29 Mountain']),
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 2100 } } },
  },
  // The newer EDHREC shape: commander_v2 plus cards grouped by type as [name, qty] pairs.
  'average-decks/krenko-mob-boss/optimized': {
    deck: {
      commander: ['Krenko, Mob Boss'],
      commander_v2: [['Krenko, Mob Boss', 1]],
      cards: {
        Artifact: [['Sol Ring', 1], ['Arcane Signet', 1], ['Skullclamp', 1]],
        Creature: [['Dockside Extortionist', 1], ['Goblin Chieftain', 1]],
        Instant: [['Lightning Bolt', 2], ['Chaos Warp', 1]],
        Sorcery: [["Jeska's Will", 1], ['Blasphemous Act', 1]],
        Enchantment: [['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 1]],
        Land: [['Command Tower', 1], ['Mountain', 26]],
      },
    },
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 640 } } },
  },
  'average-decks/krenko-mob-boss/cedh': {
    deck: KRENKO_DECK.filter(l => !l.includes('Mountain') && !l.includes('Chieftain')).concat(['24 Mountain']),
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', color_identity: ['R'], num_decks: 85 } } },
  },
  'commanders/krenko': { redirect: '/commanders/krenko-mob-boss' },
  // A partner pair: EDHREC files it under both names in alphabetical order, names it "A // B",
  // and lists both commanders in the deck.
  'average-decks/thrasios-triton-hero-tymna-the-weaver': {
    deck: {
      commander_v2: [['Thrasios, Triton Hero', 1], ['Tymna the Weaver', 1]],
      cards: { Artifact: [['Sol Ring', 1], ['Arcane Signet', 1]], Land: [['Command Tower', 1], ['Mountain', 30]] },
    },
    container: { json_dict: { card: { name: 'Thrasios, Triton Hero // Tymna the Weaver', sanitized: 'thrasios-triton-hero-tymna-the-weaver', color_identity: ['G', 'W', 'U', 'B'], num_decks: 11615 } } },
  },
  'commanders/thrasios-triton-hero-tymna-the-weaver': {
    land: 31, creature: 0,
    container: { json_dict: { card: { name: 'Thrasios, Triton Hero // Tymna the Weaver', sanitized: 'thrasios-triton-hero-tymna-the-weaver', color_identity: ['G', 'W', 'U', 'B'], num_decks: 11615 } } },
  },
  'average-decks/krenko': { redirect: '/average-decks/krenko-mob-boss' },
  // A second commander in three colours, for the saved-decks layout bot (test/layout-decks.js).
  'average-decks/chulane-teller-of-tales': {
    header: 'Average Deck for Chulane, Teller of Tales',
    deck: ['1 Chulane, Teller of Tales', '1 Sol Ring', '1 Arcane Signet', '1 Cultivate', '1 Llanowar Elves', '1 Swords to Plowshares',
      '1 Path to Exile', '1 Beast Within', '1 Counterspell', '1 Rhystic Study', '1 Harmonize', '1 Command Tower', '1 Toxic Deluge', '30 Mountain'],
    container: { json_dict: { card: { name: 'Chulane, Teller of Tales', sanitized: 'chulane-teller-of-tales', color_identity: ['G', 'W', 'U'], num_decks: 15230 } } },
  },
  'commanders/chulane-teller-of-tales': {
    creature: 34, instant: 8, sorcery: 7, artifact: 8, enchantment: 6, land: 36, basic: 12, nonbasic: 24,
    container: { json_dict: { card: { name: 'Chulane, Teller of Tales', sanitized: 'chulane-teller-of-tales', color_identity: ['G', 'W', 'U'], num_decks: 15230 } } },
  },
};

// Commander Spellbook variants (trimmed real shapes from find-my-combos, 2026-11-16).
const feat = (status, name) => ({ feature: { id: 1, name, status, uncountable: true }, quantity: 1 });
const uses = (...names) => names.map(name => ({ card: { id: 1, name }, quantity: 1, zoneLocations: ['B'] }));
// An EDHREC card page (for "cards you love"): the commander lists and "New ..." lists are not
// cards played with it; the rest are, across all colours (Counterspell is blue).
EDHREC['cards/skullclamp'] = {
  container: { json_dict: {
    card: { name: 'Skullclamp', num_decks: 250000, color_identity: [] },
    cardlists: [
      { header: 'Top Commanders', cardviews: [{ name: 'Krenko, Mob Boss', num_decks: 9000, potential_decks: 23456 }] },
      { header: 'New Cards', cardviews: [{ name: 'Sol Ring', num_decks: 1, potential_decks: 2, lift: 9 }] },
      { header: 'High Lift Cards', cardviews: [
        { name: 'Brash Taunter', lift: 3.4, num_decks: 900, potential_decks: 20000 },
        { name: 'Disrupt Decorum', lift: 2.5, num_decks: 700, potential_decks: 21000 },
        { name: 'Counterspell', lift: 5.1, num_decks: 800, potential_decks: 30000 },
      ] },
      { header: 'Creatures', cardviews: [
        { name: 'Goblin Chieftain', lift: 4.2, num_decks: 3000, potential_decks: 20000 },
        { name: 'Palace Jailer', lift: 1.2, num_decks: 500, potential_decks: 20000 },
        { name: 'Brash Taunter', lift: 3.4, num_decks: 900, potential_decks: 20000 },
        { name: 'Vandalblast', lift: 1.9, num_decks: 600, potential_decks: 20000 },
      ] },
    ],
  } },
};

// Scryfall search answer for cards that tie Goblins to Equipment.
export const LOVE_TIES = [
  { object: 'card', name: 'Goblin Gaveleer', type_line: 'Creature — Goblin Warrior', color_identity: ['R'], scryfall_uri: 'https://scryfall.com/card/dds/36/goblin-gaveleer',
    oracle_text: 'Trample\nGoblin Gaveleer gets +2/+0 for each Equipment attached to it.', image_uris: { normal: null } },
  { object: 'card', name: 'Goblin Chieftain', type_line: 'Creature — Goblin', color_identity: ['R'], image_uris: { normal: null } },
  { object: 'card', name: 'Siege-Gang Commander', type_line: 'Creature — Goblin', color_identity: ['R'], scryfall_uri: 'https://scryfall.com/card/dmr/143/siege-gang-commander',
    oracle_text: 'When this creature enters, create three 1/1 red Goblin creature tokens.\n{1}{R}, Sacrifice a Goblin: This creature deals 2 damage to any target.', image_uris: { normal: null } },
];

export const COMBOS = [
  { id: '3750-5039', uses: uses('The Reaver Cleaver', 'Aggravated Assault'), bracketTag: 'S', popularity: 48512,
    notablePrerequisites: 'The Reaver Cleaver attached to a creature with power five or greater that can attack this turn.',
    produces: [feat('H', 'Infinite artifact ETB'), feat('C', 'Infinite artifact tokens'), feat('S', 'Infinite colored mana'), feat('S', 'Infinite combat phases')] },
  { id: '1486-3750', uses: uses('Magda, Brazen Outlaw', 'Aggravated Assault'), bracketTag: 'S', popularity: 10920,
    notablePrerequisites: 'You control at least 5 Dwarfs who do not have summoning sickness.', produces: [feat('S', 'Infinite combat phases')] },
  { id: '7474-1', uses: uses('Gleaming Splendor', 'Smothering Tithe', 'Anointed Procession'), bracketTag: 'P', popularity: 7474,
    notablePrerequisites: '', produces: [feat('H', 'Infinite draw triggers for any number of players'), feat('S', 'Near-infinite Treasure tokens')] },
  { id: '1088-2', uses: uses('The One Ring', 'Meticulous Excavation'), bracketTag: 'S', popularity: 1088,
    notablePrerequisites: '', produces: [feat('S', 'Lock')] },
];
