// Hand-written test data shaped like real Scryfall / EDHREC responses.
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
  { name: 'Cyclonic Rift', type_line: 'Instant', cmc: 2, oracle_text: "Return target nonland permanent you don't control to its owner's hand.\nOverload {6}{U} (You may cast this spell for its overload cost. If you do, change its text by replacing all instances of \"target\" with \"each.\")", expect: ['Removal'] },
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
];

// Average deck for the mock commander (commander line included, like EDHREC).
export const KRENKO_DECK = [
  '1 Krenko, Mob Boss', '1 Sol Ring', '1 Arcane Signet', '1 Dockside Extortionist', "1 Jeska's Will",
  '1 Lightning Bolt', '1 Chaos Warp', '1 Blasphemous Act', '1 Skullclamp', '1 Goblin Chieftain',
  '1 Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', '1 Command Tower', '30 Mountain',
];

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
    container: { json_dict: { card: { name: 'Krenko, Mob Boss', sanitized: 'krenko-mob-boss', color_identity: ['R'], num_decks: 23456 } } },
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
};

// Commander Spellbook variants (trimmed real shapes from find-my-combos, 2026-11-16).
const feat = (status, name) => ({ feature: { id: 1, name, status, uncountable: true }, quantity: 1 });
const uses = (...names) => names.map(name => ({ card: { id: 1, name }, quantity: 1, zoneLocations: ['B'] }));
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
