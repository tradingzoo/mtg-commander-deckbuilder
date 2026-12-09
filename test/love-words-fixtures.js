// Real Scryfall rules text (fetched 8 Dec 2026) for the Aura, graveyard and blink words.
export const NEW_WORD_CARDS = {
 "Muldrotha, the Gravetide": {
  "name": "Muldrotha, the Gravetide",
  "type_line": "Legendary Creature — Elemental Avatar",
  "oracle_text": "During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard. (If a card has multiple permanent types, choose one as you play it.)",
  "mana_cost": "{3}{B}{G}{U}",
  "cmc": 6.0,
  "color_identity": [
   "B",
   "G",
   "U"
  ]
 },
 "Karador, Ghost Chieftain": {
  "name": "Karador, Ghost Chieftain",
  "type_line": "Legendary Creature — Centaur Spirit",
  "oracle_text": "This spell costs {1} less to cast for each creature card in your graveyard.\nOnce during each of your turns, you may cast a creature spell from your graveyard.",
  "mana_cost": "{5}{W}{B}{G}",
  "cmc": 8.0,
  "color_identity": [
   "B",
   "G",
   "W"
  ]
 },
 "Stitcher's Supplier": {
  "name": "Stitcher's Supplier",
  "type_line": "Creature — Zombie",
  "oracle_text": "When this creature enters or dies, mill three cards. (Put the top three cards of your library into your graveyard.)",
  "mana_cost": "{B}",
  "cmc": 1.0,
  "color_identity": [
   "B"
  ]
 },
 "Eternal Witness": {
  "name": "Eternal Witness",
  "type_line": "Creature — Human Shaman",
  "oracle_text": "When this creature enters, you may return target card from your graveyard to your hand.",
  "mana_cost": "{1}{G}{G}",
  "cmc": 3.0,
  "color_identity": [
   "G"
  ]
 },
 "Brago, King Eternal": {
  "name": "Brago, King Eternal",
  "type_line": "Legendary Creature — Spirit Noble",
  "oracle_text": "Flying\nWhenever Brago deals combat damage to a player, exile any number of target nonland permanents you control, then return those cards to the battlefield under their owner's control.",
  "mana_cost": "{2}{W}{U}",
  "cmc": 4.0,
  "color_identity": [
   "U",
   "W"
  ]
 },
 "Roon of the Hidden Realm": {
  "name": "Roon of the Hidden Realm",
  "type_line": "Legendary Creature — Rhino Soldier",
  "oracle_text": "Vigilance, trample\n{2}, {T}: Exile another target creature. Return that card to the battlefield under its owner's control at the beginning of the next end step.",
  "mana_cost": "{2}{G}{W}{U}",
  "cmc": 5.0,
  "color_identity": [
   "G",
   "U",
   "W"
  ]
 },
 "Ephemerate": {
  "name": "Ephemerate",
  "type_line": "Instant",
  "oracle_text": "Exile target creature you control, then return it to the battlefield under its owner's control.\nRebound (If you cast this spell from your hand, exile it as it resolves. At the beginning of your next upkeep, you may cast this card from exile without paying its mana cost.)",
  "mana_cost": "{W}",
  "cmc": 1.0,
  "color_identity": [
   "W"
  ]
 },
 "Mulldrifter": {
  "name": "Mulldrifter",
  "type_line": "Creature — Elemental",
  "oracle_text": "Flying\nWhen this creature enters, draw two cards.\nEvoke {2}{U} (You may cast this spell for its evoke cost. If you do, it's sacrificed when it enters.)",
  "mana_cost": "{4}{U}",
  "cmc": 5.0,
  "color_identity": [
   "U"
  ]
 },
 "Light-Paws, Emperor's Voice": {
  "name": "Light-Paws, Emperor's Voice",
  "type_line": "Legendary Creature — Fox Advisor",
  "oracle_text": "Whenever an Aura you control enters, if you cast it, you may search your library for an Aura card with mana value less than or equal to that Aura and with a different name than each Aura you control, put that card onto the battlefield attached to Light-Paws, then shuffle.",
  "mana_cost": "{1}{W}",
  "cmc": 2.0,
  "color_identity": [
   "W"
  ]
 },
 "Rancor": {
  "name": "Rancor",
  "type_line": "Enchantment — Aura",
  "oracle_text": "Enchant creature\nEnchanted creature gets +2/+0 and has trample.\nWhen this Aura is put into a graveyard from the battlefield, return it to its owner's hand.",
  "mana_cost": "{G}",
  "cmc": 1.0,
  "color_identity": [
   "G"
  ]
 },
 "Ghostly Prison": {
  "name": "Ghostly Prison",
  "type_line": "Enchantment",
  "oracle_text": "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you.",
  "mana_cost": "{2}{W}",
  "cmc": 3.0,
  "color_identity": [
   "W"
  ]
 },
 "Propaganda": {
  "name": "Propaganda",
  "type_line": "Enchantment",
  "oracle_text": "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you.",
  "mana_cost": "{2}{U}",
  "cmc": 3.0,
  "color_identity": [
   "U"
  ]
 },
 "Sram, Senior Edificer": {
  "name": "Sram, Senior Edificer",
  "type_line": "Legendary Creature — Dwarf Advisor",
  "oracle_text": "Whenever you cast an Aura, Equipment, or Vehicle spell, draw a card.",
  "mana_cost": "{1}{W}",
  "cmc": 2.0,
  "color_identity": [
   "W"
  ]
 },
 "Kodama's Reach": {
  "name": "Kodama's Reach",
  "type_line": "Sorcery — Arcane",
  "oracle_text": "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
  "mana_cost": "{2}{G}",
  "cmc": 3.0,
  "color_identity": [
   "G"
  ]
 },
 "Animate Dead": {
  "name": "Animate Dead",
  "type_line": "Enchantment — Aura",
  "oracle_text": "Enchant creature card in a graveyard\nWhen this Aura enters, if it's on the battlefield, it loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura.\" Return enchanted creature card to the battlefield under your control and attach this Aura to it. When this Aura leaves the battlefield, that creature's controller sacrifices it.\nEnchanted creature gets -1/-0.",
  "mana_cost": "{1}{B}",
  "cmc": 2.0,
  "color_identity": [
   "B"
  ]
 },
 "Conjurer's Closet": {
  "name": "Conjurer's Closet",
  "type_line": "Artifact",
  "oracle_text": "At the beginning of your end step, you may exile target creature you control, then return that card to the battlefield under your control.",
  "mana_cost": "{5}",
  "cmc": 5.0,
  "color_identity": []
 },
 "Sun Titan": {
  "name": "Sun Titan",
  "type_line": "Creature — Giant",
  "oracle_text": "Vigilance\nWhenever this creature enters or attacks, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield.",
  "mana_cost": "{4}{W}{W}",
  "cmc": 6.0,
  "color_identity": [
   "W"
  ]
 }
};

// Real Scryfall rules text (fetched 8 Dec 2026) for cards that must NOT read as blink or as making tokens:
// they return from the graveyard, return transformed, or only boost tokens.
export const NOT_BLINK_CARDS = {
 "Meren of Clan Nel Toth": {
  "name": "Meren of Clan Nel Toth",
  "type_line": "Legendary Creature — Human Shaman",
  "oracle_text": "Whenever another creature you control dies, you get an experience counter.\nAt the beginning of your end step, choose target creature card in your graveyard. If that card's mana value is less than or equal to the number of experience counters you have, return it to the battlefield. Otherwise, put it into your hand.",
  "mana_cost": "{2}{B}{G}",
  "cmc": 4,
  "color_identity": [
   "B",
   "G"
  ]
 },
 "Kaya's Ghostform": {
  "name": "Kaya's Ghostform",
  "type_line": "Enchantment — Aura",
  "oracle_text": "Enchant creature or planeswalker you control\nWhen enchanted permanent dies or is put into exile, return that card to the battlefield under your control.",
  "mana_cost": "{B}",
  "cmc": 1,
  "color_identity": [
   "B"
  ]
 },
 "Gift of Immortality": {
  "name": "Gift of Immortality",
  "type_line": "Enchantment — Aura",
  "oracle_text": "Enchant creature\nWhen enchanted creature dies, return that card to the battlefield under its owner's control. Return this card to the battlefield attached to that creature at the beginning of the next end step.",
  "mana_cost": "{2}{W}",
  "cmc": 3,
  "color_identity": [
   "W"
  ]
 },
 "Enduring Innocence": {
  "name": "Enduring Innocence",
  "type_line": "Enchantment Creature — Sheep Glimmer",
  "oracle_text": "Lifelink\nWhenever one or more other creatures you control with power 2 or less enter, draw a card. This ability triggers only once each turn.\nWhen Enduring Innocence dies, if it was a creature, return it to the battlefield under its owner's control. It's an enchantment. (It's not a creature.)",
  "mana_cost": "{1}{W}{W}",
  "cmc": 3,
  "color_identity": [
   "W"
  ]
 },
 "Journey to Eternity // Atzal, Cave of Eternity": {
  "name": "Journey to Eternity // Atzal, Cave of Eternity",
  "type_line": "Legendary Enchantment — Aura // Legendary Land",
  "oracle_text": "Enchant creature you control\nWhen enchanted creature dies, return it to the battlefield under your control, then return this card to the battlefield transformed under your control.\n(Transforms from Journey to Eternity.)\n{T}: Add one mana of any color.\n{3}{B}{G}, {T}: Return target creature card from your graveyard to the battlefield.",
  "mana_cost": "{1}{B}{G}",
  "cmc": 3,
  "color_identity": [
   "B",
   "G"
  ]
 },
 "Feign Death": {
  "name": "Feign Death",
  "type_line": "Instant",
  "oracle_text": "Until end of turn, target creature gains \"When this creature dies, return it to the battlefield tapped under its owner's control with a +1/+1 counter on it.\"",
  "mana_cost": "{B}",
  "cmc": 1,
  "color_identity": [
   "B"
  ]
 },
 "Supernatural Stamina": {
  "name": "Supernatural Stamina",
  "type_line": "Instant",
  "oracle_text": "Until end of turn, target creature gets +2/+0 and gains \"When this creature dies, return it to the battlefield tapped under its owner's control.\"",
  "mana_cost": "{B}",
  "cmc": 1,
  "color_identity": [
   "B"
  ]
 },
 "Fiend Hunter": {
  "name": "Fiend Hunter",
  "type_line": "Creature — Human Cleric",
  "oracle_text": "When this creature enters, you may exile another target creature.\nWhen this creature leaves the battlefield, return the exiled card to the battlefield under its owner's control.",
  "mana_cost": "{1}{W}{W}",
  "cmc": 3,
  "color_identity": [
   "W"
  ]
 },
 "Oblivion Ring": {
  "name": "Oblivion Ring",
  "type_line": "Enchantment",
  "oracle_text": "When this enchantment enters, exile another target nonland permanent.\nWhen this enchantment leaves the battlefield, return the exiled card to the battlefield under its owner's control.",
  "mana_cost": "{2}{W}",
  "cmc": 3,
  "color_identity": [
   "W"
  ]
 },
 "Intangible Virtue": {
  "name": "Intangible Virtue",
  "type_line": "Enchantment",
  "oracle_text": "Creature tokens you control get +1/+1 and have vigilance.",
  "mana_cost": "{1}{W}",
  "cmc": 2,
  "color_identity": [
   "W"
  ]
 },
 "Emmara Tandris": {
  "name": "Emmara Tandris",
  "type_line": "Legendary Creature — Elf Shaman",
  "oracle_text": "Prevent all damage that would be dealt to creature tokens you control.",
  "mana_cost": "{5}{G}{W}",
  "cmc": 7,
  "color_identity": [
   "G",
   "W"
  ]
 },
 "Sheoldred // The True Scriptures": {
  "name": "Sheoldred // The True Scriptures",
  "type_line": "Legendary Creature — Phyrexian Praetor // Enchantment — Saga",
  "oracle_text": "Menace\nWhen Sheoldred enters, each opponent sacrifices a nontoken creature or planeswalker of their choice.\n{4}{B}: Exile Sheoldred, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery and only if an opponent has eight or more cards in their graveyard.\n(As this Saga enters and after your draw step, add a lore counter.)\nI — For each opponent, destroy up to one target creature or planeswalker that player controls.\nII — Each opponent discards three cards, then mills three cards.\nIII — Put all creature cards from all graveyards onto the battlefield under your control. Exile this Saga, then return it to the battlefield (front face up).",
  "mana_cost": "{3}{B}{B}",
  "cmc": 5,
  "color_identity": [
   "B"
  ]
 },
 "Conqueror's Galleon // Conqueror's Foothold": {
  "name": "Conqueror's Galleon // Conqueror's Foothold",
  "type_line": "Artifact — Vehicle // Land",
  "oracle_text": "When this Vehicle attacks, exile it at end of combat, then return it to the battlefield transformed under your control.\nCrew 4 (Tap any number of creatures you control with total power 4 or more: This Vehicle becomes an artifact creature until end of turn.)\n(Transforms from Conqueror's Galleon.)\n{T}: Add {C}.\n{2}, {T}: Draw a card, then discard a card.\n{4}, {T}: Draw a card.\n{6}, {T}: Return target card from your graveyard to your hand.",
  "mana_cost": "{4}",
  "cmc": 4,
  "color_identity": []
 },
 "Boseiju Reaches Skyward // Branch of Boseiju": {
  "name": "Boseiju Reaches Skyward // Branch of Boseiju",
  "type_line": "Enchantment — Saga // Enchantment Creature — Plant",
  "oracle_text": "(As this Saga enters and after your draw step, add a lore counter.)\nI — Search your library for up to two basic Forest cards, reveal them, put them into your hand, then shuffle.\nII — Put up to one target land card from your graveyard on top of your library.\nIII — Exile this Saga, then return it to the battlefield transformed under your control.\nReach\nThis creature gets +1/+1 for each land you control.",
  "mana_cost": "{3}{G}",
  "cmc": 4,
  "color_identity": [
   "G"
  ]
 }
};

// Real Scryfall rules text (fetched 8 Dec 2026): phasing out your own permanents protects them; Oubliette's does not.
export const PROTECT_CARDS = {
 "Oubliette": {
  "name": "Oubliette",
  "type_line": "Enchantment",
  "oracle_text": "When this enchantment enters, target creature phases out until this enchantment leaves the battlefield. Tap that creature as it phases in this way. (Auras and Equipment phase out with it. While permanents are phased out, they're treated as though they don't exist.)",
  "mana_cost": "{1}{B}{B}",
  "cmc": 3,
  "color_identity": [
   "B"
  ]
 },
 "Teferi's Protection": {
  "name": "Teferi's Protection",
  "type_line": "Instant",
  "oracle_text": "Until your next turn, your life total can't change and you gain protection from everything. All permanents you control phase out. (While they're phased out, they're treated as though they don't exist. They phase in before you untap during your untap step.)\nExile Teferi's Protection.",
  "mana_cost": "{2}{W}",
  "cmc": 3,
  "color_identity": [
   "W"
  ]
 },
 "Clever Concealment": {
  "name": "Clever Concealment",
  "type_line": "Instant",
  "oracle_text": "Convoke (Your creatures can help cast this spell. Each creature you tap while casting this spell pays for {1} or one mana of that creature's color.)\nAny number of target nonland permanents you control phase out. (Treat them and anything attached to them as though they don't exist until your next turn.)",
  "mana_cost": "{2}{W}{W}",
  "cmc": 4,
  "color_identity": [
   "W"
  ]
 }
};

// Real Scryfall rules text (fetched 8 Dec 2026): commanders that exile only themselves ("Exile Shiva", "exile Norin")
// and come back. They do not blink your other permanents.
export const SELF_EXILE_CARDS = {
 "Dion, Bahamut's Dominant // Bahamut, Warden of Light": {
  "name": "Dion, Bahamut's Dominant // Bahamut, Warden of Light",
  "type_line": "Legendary Creature — Human Noble Knight // Legendary Enchantment Creature — Saga Dragon",
  "oracle_text": "Dragonfire Dive — During your turn, Dion and other Knights you control have flying.\nWhen Dion enters, create a 2/2 white Knight creature token.\n{4}{W}{W}, {T}: Exile Dion, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery.\n(As this Saga enters and after your draw step, add a lore counter.)\nI, II — Wings of Light — Put a +1/+1 counter on each other creature you control. Those creatures gain flying until end of turn.\nIII — Gigaflare — Destroy target permanent. Exile Bahamut, then return it to the battlefield (front face up).\nFlying",
  "mana_cost": "{3}{W}",
  "cmc": 4,
  "color_identity": [
   "W"
  ]
 },
 "Jill, Shiva's Dominant // Shiva, Warden of Ice": {
  "name": "Jill, Shiva's Dominant // Shiva, Warden of Ice",
  "type_line": "Legendary Creature — Human Noble Warrior // Legendary Enchantment Creature — Saga Elemental",
  "oracle_text": "When Jill enters, return up to one other target nonland permanent to its owner's hand.\n{3}{U}{U}, {T}: Exile Jill, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery.\n(As this Saga enters and after your draw step, add a lore counter.)\nI, II — Mesmerize — Target creature can't be blocked this turn.\nIII — Cold Snap — Tap all lands your opponents control. Exile Shiva, then return it to the battlefield (front face up).",
  "mana_cost": "{2}{U}",
  "cmc": 3,
  "color_identity": [
   "U"
  ]
 },
 "Joshua, Phoenix's Dominant // Phoenix, Warden of Fire": {
  "name": "Joshua, Phoenix's Dominant // Phoenix, Warden of Fire",
  "type_line": "Legendary Creature — Human Noble Wizard // Legendary Enchantment Creature — Saga Phoenix",
  "oracle_text": "When Joshua enters, discard up to two cards, then draw that many cards.\n{3}{R}{W}, {T}: Exile Joshua, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery.\n(As this Saga enters and after your draw step, add a lore counter.)\nI, II — Rising Flames — Phoenix deals 2 damage to each opponent.\nIII — Flames of Rebirth — Return any number of target creature cards with total mana value 6 or less from your graveyard to the battlefield. Exile Phoenix, then return it to the battlefield (front face up).\nFlying, lifelink",
  "mana_cost": "{1}{R}{W}",
  "cmc": 3,
  "color_identity": [
   "R",
   "W"
  ]
 },
 "Norin the Wary": {
  "name": "Norin the Wary",
  "type_line": "Legendary Creature — Human Warrior",
  "oracle_text": "When a player casts a spell or a creature attacks, exile Norin. Return it to the battlefield under its owner's control at the beginning of the next end step.",
  "mana_cost": "{R}",
  "cmc": 1,
  "color_identity": [
   "R"
  ]
 },
 "Sol'Kanar the Tainted": {
  "name": "Sol'Kanar the Tainted",
  "type_line": "Legendary Creature — Elemental Demon",
  "oracle_text": "At the beginning of your end step, choose one that hasn't been chosen —\n• Draw a card.\n• Each opponent loses 2 life and you gain 2 life.\n• Sol'Kanar deals 3 damage to up to one other target creature or planeswalker.\n• Exile Sol'Kanar, then return it to the battlefield under an opponent's control.",
  "mana_cost": "{2}{U}{B}{R}",
  "cmc": 5,
  "color_identity": [
   "B",
   "R",
   "U"
  ]
 },
 "Terra, Magical Adept // Esper Terra": {
  "name": "Terra, Magical Adept // Esper Terra",
  "type_line": "Legendary Creature — Human Wizard Warrior // Legendary Enchantment Creature — Saga Wizard",
  "oracle_text": "When Terra enters, mill five cards. Put up to one enchantment card milled this way into your hand.\nTrance — {4}{R}{G}, {T}: Exile Terra, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery.\n(As this Saga enters and after your draw step, add a lore counter.)\nI, II, III — Create a token that's a copy of target nonlegendary enchantment you control. It gains haste. If it's a Saga, put up to three lore counters on it. Sacrifice it at the beginning of your next end step.\nIV — Add {W}{W}, {U}{U}, {B}{B}, {R}{R}, and {G}{G}. Exile Esper Terra, then return it to the battlefield (front face up).\nFlying",
  "mana_cost": "{1}{R}{G}",
  "cmc": 3,
  "color_identity": [
   "B",
   "G",
   "R",
   "U",
   "W"
  ]
 }
};

// Real Scryfall rules text (fetched 8 Dec 2026): cards that name themselves with "'s" ("Ulvenwald Hydra's power")
// or by a two-letter first name ("When Ao dies"). That is the card itself, not caring about its own type.
export const OWN_NAME_CARDS = {
 "Moon Girl and Devil Dinosaur": {
  "name": "Moon Girl and Devil Dinosaur",
  "type_line": "Legendary Creature — Human Dinosaur Hero",
  "oracle_text": "Whenever you draw your second card each turn, until end of turn, Moon Girl and Devil Dinosaur's base power and toughness become 6/6 and they gain trample.\nWhenever an artifact you control enters, draw a card. This ability triggers only once each turn.",
  "mana_cost": "{1}{G}{U}",
  "cmc": 3,
  "color_identity": [
   "G",
   "U"
  ]
 },
 "Apocalypse Demon": {
  "name": "Apocalypse Demon",
  "type_line": "Creature — Demon",
  "oracle_text": "Flying\nApocalypse Demon's power and toughness are each equal to the number of cards in your graveyard.\nAt the beginning of your upkeep, tap this creature unless you sacrifice another creature.",
  "mana_cost": "{4}{B}{B}",
  "cmc": 6,
  "color_identity": [
   "B"
  ]
 },
 "Ulvenwald Hydra": {
  "name": "Ulvenwald Hydra",
  "type_line": "Creature — Hydra",
  "oracle_text": "Reach\nUlvenwald Hydra's power and toughness are each equal to the number of lands you control.\nWhen this creature enters, you may search your library for a land card, put it onto the battlefield tapped, then shuffle.",
  "mana_cost": "{4}{G}{G}",
  "cmc": 6,
  "color_identity": [
   "G"
  ]
 },
 "Dragon Man, Reformed Robot": {
  "name": "Dragon Man, Reformed Robot",
  "type_line": "Legendary Artifact Creature — Dragon Robot",
  "oracle_text": "Flying\nDragon Man's power is equal to the greatest mana value among noncreature permanents you control and noncreature cards in your graveyard.\nYou may cast this card from your graveyard by discarding a card in addition to paying its other costs.",
  "mana_cost": "{2}{W}{U}",
  "cmc": 4,
  "color_identity": [
   "U",
   "W"
  ]
 },
 "Ao, the Dawn Sky": {
  "name": "Ao, the Dawn Sky",
  "type_line": "Legendary Creature — Dragon Spirit",
  "oracle_text": "Flying, vigilance\nWhen Ao dies, choose one —\n• Look at the top seven cards of your library. Put any number of nonland permanent cards with total mana value 4 or less from among them onto the battlefield. Put the rest on the bottom of your library in a random order.\n• Put two +1/+1 counters on each permanent you control that's a creature or Vehicle.",
  "mana_cost": "{3}{W}{W}",
  "cmc": 5,
  "color_identity": [
   "W"
  ]
 }
};

// Real Scryfall rules text (fetched 8 Dec 2026): "non-Aura" leaves Auras out, so it is not caring about them.
export const NON_TYPE_CARDS = {
 "Abuelo's Awakening": {
  "name": "Abuelo's Awakening",
  "type_line": "Sorcery",
  "oracle_text": "Return target artifact or non-Aura enchantment card from your graveyard to the battlefield with X additional +1/+1 counters on it. It's a 1/1 Spirit creature with flying in addition to its other types.",
  "mana_cost": "{X}{3}{W}",
  "cmc": 4,
  "color_identity": [
   "W"
  ]
 },
 "Sterling Grove": {
  "name": "Sterling Grove",
  "type_line": "Enchantment",
  "oracle_text": "Other enchantments you control have shroud. (They can't be the targets of spells or abilities.)\n{1}, Sacrifice this enchantment: Search your library for an enchantment card, reveal it, then shuffle and put that card on top.",
  "mana_cost": "{G}{W}",
  "cmc": 2,
  "color_identity": [
   "G",
   "W"
  ]
 }
};

// Real Scryfall rules text (fetched 8 Dec 2026): cards that turn themselves (or a card they return) into a type
// do not care about that type. Emmara, Hidetsugu and Lazav still care about what their text is about.
export const SELF_TYPE_CARDS = {
 "Reptil, Dinomorpher": {
  "name": "Reptil, Dinomorpher",
  "type_line": "Legendary Creature — Human Hero",
  "oracle_text": "Brontosaurus — {3}: Until end of turn, Reptil becomes a Dinosaur Hero with base power and toughness 3/5 and gains reach and vigilance.\nTyrannosaurus Rex — {6}: Until end of turn, Reptil becomes a Dinosaur Hero with base power and toughness 6/6 and gains trample.",
  "mana_cost": "{G}",
  "cmc": 1,
  "color_identity": [
   "G"
  ]
 },
 "Frodo, Sauron's Bane": {
  "name": "Frodo, Sauron's Bane",
  "type_line": "Legendary Creature — Halfling Citizen",
  "oracle_text": "{W/B}{W/B}: If Frodo is a Citizen, it becomes a Halfling Scout with base power and toughness 2/3 and lifelink.\n{B}{B}{B}: If Frodo is a Scout, it becomes a Halfling Rogue with \"Whenever this creature deals combat damage to a player, that player loses the game if the Ring has tempted you four or more times this game. Otherwise, the Ring tempts you.\"",
  "mana_cost": "{W}",
  "cmc": 1,
  "color_identity": [
   "B",
   "W"
  ]
 },
 "Nog, Ambitious Cadet": {
  "name": "Nog, Ambitious Cadet",
  "type_line": "Legendary Creature — Ferengi Rogue",
  "oracle_text": "Menace\n{1}: If Nog is a Rogue, he becomes a Ferengi Scout with base power and toughness 3/4 and gains \"Whenever Nog becomes tapped, surveil 2.\"\n{3}: If Nog is a Scout, he becomes a Ferengi Officer and gains \"You may play lands from your graveyard\" and \"You may play an additional land on each of your turns.\"",
  "mana_cost": "{B}{G}",
  "cmc": 2,
  "color_identity": [
   "B",
   "G"
  ]
 },
 "The Irencrag": {
  "name": "The Irencrag",
  "type_line": "Legendary Artifact",
  "oracle_text": "{T}: Add {C}.\nWhenever a legendary creature you control enters, you may have The Irencrag become a legendary Equipment artifact named Everflame, Heroes' Legacy. If you do, it gains equip {3} and \"Equipped creature gets +3/+3\" and loses all other abilities.",
  "mana_cost": "{2}",
  "cmc": 2,
  "color_identity": []
 },
 "Necromancy": {
  "name": "Necromancy",
  "type_line": "Enchantment",
  "oracle_text": "You may cast this spell as though it had flash. If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next cleanup step.\nWhen this enchantment enters, if it's on the battlefield, it becomes an Aura with \"enchant creature put onto the battlefield with Necromancy.\" Put target creature card from a graveyard onto the battlefield under your control and attach this enchantment to it. When this enchantment leaves the battlefield, that creature's controller sacrifices it.",
  "mana_cost": "{2}{B}",
  "cmc": 3,
  "color_identity": [
   "B"
  ]
 },
 "Harold and Bob, First Numens": {
  "name": "Harold and Bob, First Numens",
  "type_line": "Legendary Creature — Treefolk Mutant",
  "oracle_text": "Reach, vigilance\nWhen Harold and Bob dies, if it was a creature, return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add three mana of any one color. You get two rad counters.'\" Harold and Bob loses all other abilities.",
  "mana_cost": "{2}{G}",
  "cmc": 3,
  "color_identity": [
   "G"
  ]
 },
 "Weatherlight Compleated": {
  "name": "Weatherlight Compleated",
  "type_line": "Legendary Artifact — Vehicle",
  "oracle_text": "Flying\nAs long as Weatherlight Compleated has four or more phyresis counters on it, it's a Phyrexian creature in addition to its other types.\nWhenever a creature you control dies, put a phyresis counter on Weatherlight Compleated. Then draw a card if it has seven or more phyresis counters on it. If it doesn't, scry 1.",
  "mana_cost": "{2}",
  "cmc": 2,
  "color_identity": []
 },
 "Kytheon, Hero of Akros // Gideon, Battle-Forged": {
  "name": "Kytheon, Hero of Akros // Gideon, Battle-Forged",
  "type_line": "Legendary Creature — Human Soldier // Legendary Planeswalker — Gideon",
  "oracle_text": "At end of combat, if Kytheon and at least two other creatures attacked this combat, exile Kytheon, then return him to the battlefield transformed under his owner's control.\n{2}{W}: Kytheon gains indestructible until end of turn.\n+2: Up to one target creature an opponent controls attacks Gideon during its controller's next turn if able.\n+1: Until your next turn, target creature gains indestructible. Untap that creature.\n0: Until end of turn, Gideon becomes a 4/4 Human Soldier creature with indestructible that's still a planeswalker. Prevent all damage that would be dealt to him this turn.",
  "mana_cost": "{W}",
  "cmc": 1,
  "color_identity": [
   "W"
  ]
 },
 "Kellan, Planar Trailblazer": {
  "name": "Kellan, Planar Trailblazer",
  "type_line": "Legendary Creature — Human Faerie Scout",
  "oracle_text": "{1}{R}: If Kellan is a Scout, it becomes a Human Faerie Detective and gains \"Whenever Kellan deals combat damage to a player, exile the top card of your library. You may play that card this turn.\"\n{2}{R}: If Kellan is a Detective, it becomes a 3/2 Human Faerie Rogue and gains double strike.",
  "mana_cost": "{R}",
  "cmc": 1,
  "color_identity": [
   "R"
  ]
 },
 "Drana, the Last Bloodchief": {
  "name": "Drana, the Last Bloodchief",
  "type_line": "Legendary Creature — Vampire Cleric",
  "oracle_text": "Flying\nWhenever Drana attacks, defending player chooses a nonlegendary creature card in your graveyard. You return that card to the battlefield with an additional +1/+1 counter on it. The creature is a Vampire in addition to its other types.",
  "mana_cost": "{3}{B}{B}",
  "cmc": 5,
  "color_identity": [
   "B"
  ]
 },
 "Emmara, Soul of the Accord": {
  "name": "Emmara, Soul of the Accord",
  "type_line": "Legendary Creature — Elf Cleric",
  "oracle_text": "Whenever Emmara becomes tapped, create a 1/1 white Soldier creature token with lifelink.",
  "mana_cost": "{G}{W}",
  "cmc": 2,
  "color_identity": [
   "G",
   "W"
  ]
 },
 "Hidetsugu and Kairi": {
  "name": "Hidetsugu and Kairi",
  "type_line": "Legendary Creature — Ogre Demon Dragon",
  "oracle_text": "Flying\nWhen Hidetsugu and Kairi enters, draw three cards, then put two cards from your hand on top of your library in any order.\nWhen Hidetsugu and Kairi dies, exile the top card of your library. Target opponent loses life equal to its mana value. If it's an instant or sorcery card, you may cast it without paying its mana cost.",
  "mana_cost": "{2}{U}{U}{B}",
  "cmc": 5,
  "color_identity": [
   "B",
   "U"
  ]
 },
 "Lazav, the Multifarious": {
  "name": "Lazav, the Multifarious",
  "type_line": "Legendary Creature — Shapeshifter",
  "oracle_text": "When Lazav enters, surveil 1. (Look at the top card of your library. You may put it into your graveyard.)\n{X}: Lazav becomes a copy of target creature card in your graveyard with mana value X, except its name is Lazav, the Multifarious, it's legendary in addition to its other types, and it has this ability.",
  "mana_cost": "{U}{B}",
  "cmc": 2,
  "color_identity": [
   "B",
   "U"
  ]
 }
};

// Real Scryfall rules text (fetched 9 Dec 2026): blink engines that were missed, Sagas that only return themselves,
// a card's own death, and cards that make other creatures a type.
export const POLISH_CARDS = {
 "Deadeye Navigator": {
  "name": "Deadeye Navigator",
  "type_line": "Creature — Spirit",
  "oracle_text": "Soulbond (You may pair this creature with another unpaired creature when either enters. They remain paired for as long as you control both of them.)\nAs long as Deadeye Navigator is paired with another creature, each of those creatures has \"{1}{U}: Exile this creature, then return it to the battlefield under your control.\"",
  "mana_cost": "{4}{U}{U}",
  "cmc": 6,
  "color_identity": [
   "U"
  ]
 },
 "Long River Lurker": {
  "name": "Long River Lurker",
  "type_line": "Creature — Frog Scout",
  "oracle_text": "Ward {1}\nOther Frogs you control have ward {1}.\nWhen this creature enters, target creature you control can't be blocked this turn. Whenever that creature deals combat damage this turn, you may exile it. If you do, return it to the battlefield under its owner's control.",
  "mana_cost": "{2}{U}",
  "cmc": 3,
  "color_identity": [
   "U"
  ]
 },
 "Gossip's Talent": {
  "name": "Gossip's Talent",
  "type_line": "Enchantment — Class",
  "oracle_text": "(Gain the next level as a sorcery to add its ability.)\nWhenever a creature you control enters, surveil 1.\n{1}{U}: Level 2\nWhenever you attack, target attacking creature with power 3 or less can't be blocked this turn.\n{3}{U}: Level 3\nWhenever a creature you control deals combat damage to a player, you may exile it, then return it to the battlefield under its owner's control.",
  "mana_cost": "{1}{U}",
  "cmc": 2,
  "color_identity": [
   "U"
  ]
 },
 "Minsc, Beloved Ranger": {
  "name": "Minsc, Beloved Ranger",
  "type_line": "Legendary Creature — Human Ranger",
  "oracle_text": "When Minsc enters, create Boo, a legendary 1/1 red Hamster creature token with trample and haste.\n{X}: Until end of turn, target creature you control has base power and toughness X/X and becomes a Giant in addition to its other types. Activate only as a sorcery.",
  "mana_cost": "{R}{G}{W}",
  "cmc": 3,
  "color_identity": [
   "G",
   "R",
   "W"
  ]
 },
 "Sensei Golden-Tail": {
  "name": "Sensei Golden-Tail",
  "type_line": "Legendary Creature — Fox Samurai",
  "oracle_text": "Bushido 1 (Whenever this creature blocks or becomes blocked, it gets +1/+1 until end of turn.)\n{1}{W}, {T}: Put a training counter on target creature. That creature gains bushido 1 and becomes a Samurai in addition to its other creature types. Activate only as a sorcery.",
  "mana_cost": "{1}{W}",
  "cmc": 2,
  "color_identity": [
   "W"
  ]
 },
 "Allosaurus Shepherd": {
  "name": "Allosaurus Shepherd",
  "type_line": "Creature — Elf Shaman",
  "oracle_text": "This spell can't be countered.\nGreen spells you control can't be countered.\n{4}{G}{G}: Until end of turn, each Elf creature you control has base power and toughness 5/5 and becomes a Dinosaur in addition to its other creature types.",
  "mana_cost": "{G}",
  "cmc": 1,
  "color_identity": [
   "G"
  ]
 },
 "Nim Deathmantle": {
  "name": "Nim Deathmantle",
  "type_line": "Artifact — Equipment",
  "oracle_text": "Equipped creature gets +2/+2, has intimidate, and is a black Zombie. (A creature with intimidate can't be blocked except by artifact creatures and/or creatures that share a color with it.)\nWhenever a nontoken creature is put into your graveyard from the battlefield, you may pay {4}. If you do, return that card to the battlefield and attach this Equipment to it.\nEquip {4}",
  "mana_cost": "{2}",
  "cmc": 2,
  "color_identity": []
 },
 "Lignify": {
  "name": "Lignify",
  "type_line": "Kindred Enchantment — Treefolk Aura",
  "oracle_text": "Enchant creature\nEnchanted creature is a Treefolk with base power and toughness 0/4 and loses all abilities.",
  "mana_cost": "{1}{G}",
  "cmc": 2,
  "color_identity": [
   "G"
  ]
 },
 "Command Beacon": {
  "name": "Command Beacon",
  "type_line": "Land",
  "oracle_text": "{T}: Add {C}.\n{T}, Sacrifice this land: Put your commander into your hand from the command zone.",
  "mana_cost": "",
  "cmc": 0,
  "color_identity": []
 },
 "Enduring Innocence": {
  "name": "Enduring Innocence",
  "type_line": "Enchantment Creature — Sheep Glimmer",
  "oracle_text": "Lifelink\nWhenever one or more other creatures you control with power 2 or less enter, draw a card. This ability triggers only once each turn.\nWhen Enduring Innocence dies, if it was a creature, return it to the battlefield under its owner's control. It's an enchantment. (It's not a creature.)",
  "mana_cost": "{1}{W}{W}",
  "cmc": 3,
  "color_identity": [
   "W"
  ]
 },
 "Ao, the Dawn Sky": {
  "name": "Ao, the Dawn Sky",
  "type_line": "Legendary Creature — Dragon Spirit",
  "oracle_text": "Flying, vigilance\nWhen Ao dies, choose one —\n• Look at the top seven cards of your library. Put any number of nonland permanent cards with total mana value 4 or less from among them onto the battlefield. Put the rest on the bottom of your library in a random order.\n• Put two +1/+1 counters on each permanent you control that's a creature or Vehicle.",
  "mana_cost": "{3}{W}{W}",
  "cmc": 5,
  "color_identity": [
   "W"
  ]
 },
 "Sakura-Tribe Elder": {
  "name": "Sakura-Tribe Elder",
  "type_line": "Creature — Snake Shaman",
  "oracle_text": "Sacrifice this creature: Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
  "mana_cost": "{1}{G}",
  "cmc": 2,
  "color_identity": [
   "G"
  ]
 },
 "Korvold, Fae-Cursed King": {
  "name": "Korvold, Fae-Cursed King",
  "type_line": "Legendary Creature — Dragon Noble",
  "oracle_text": "Flying\nWhenever Korvold enters or attacks, sacrifice another permanent.\nWhenever you sacrifice a permanent, put a +1/+1 counter on Korvold and draw a card.",
  "mana_cost": "{2}{B}{R}{G}",
  "cmc": 5,
  "color_identity": [
   "B",
   "G",
   "R"
  ]
 },
 "Blood Artist": {
  "name": "Blood Artist",
  "type_line": "Creature — Vampire",
  "oracle_text": "Whenever this creature or another creature dies, target player loses 1 life and you gain 1 life.",
  "mana_cost": "{1}{B}",
  "cmc": 2,
  "color_identity": [
   "B"
  ]
 },
 "Urabrask // The Great Work": {
  "name": "Urabrask // The Great Work",
  "type_line": "Legendary Creature — Phyrexian Praetor // Enchantment — Saga",
  "oracle_text": "First strike\nWhenever you cast an instant or sorcery spell, Urabrask deals 1 damage to target opponent. Add {R}.\n{R}: Exile Urabrask, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery and only if you've cast three or more instant and/or sorcery spells this turn.\n(As this Saga enters and after your draw step, add a lore counter.)\nI — This Saga deals 3 damage to target opponent and each creature they control.\nII — Create three Treasure tokens.\nIII — Until end of turn, you may cast instant and sorcery spells from any graveyard. If a spell cast this way would be put into a graveyard, exile it instead. Exile this Saga, then return it to the battlefield (front face up).",
  "mana_cost": "{2}{R}{R}",
  "cmc": 4,
  "color_identity": [
   "R"
  ]
 },
 "Clive, Ifrit's Dominant // Ifrit, Warden of Inferno": {
  "name": "Clive, Ifrit's Dominant // Ifrit, Warden of Inferno",
  "type_line": "Legendary Creature — Human Noble Warrior // Legendary Enchantment Creature — Saga Demon",
  "oracle_text": "When Clive enters, you may discard your hand, then draw cards equal to your devotion to red. (Each {R} in the mana costs of permanents you control counts toward your devotion to red.)\n{4}{R}{R}, {T}: Exile Clive, then return it to the battlefield transformed under its owner's control. Activate only as a sorcery.\n(As this Saga enters and after your draw step, add a lore counter.)\nI — Lunge — Ifrit fights up to one other target creature.\nII, III — Brimstone — Add {R}{R}{R}{R}. If Ifrit has three or more lore counters on it, exile it, then return it to the battlefield (front face up).",
  "mana_cost": "{4}{R}{R}",
  "cmc": 6,
  "color_identity": [
   "R"
  ]
 },
 "Fortune, Loyal Steed": {
  "name": "Fortune, Loyal Steed",
  "type_line": "Legendary Creature — Beast Mount",
  "oracle_text": "When Fortune enters, scry 2.\nWhenever Fortune attacks while saddled, at end of combat, exile it and up to one creature that saddled it this turn, then return those cards to the battlefield under their owner's control.\nSaddle 1",
  "mana_cost": "{2}{W}",
  "cmc": 3,
  "color_identity": [
   "W"
  ]
 },
 "Hangarback Walker": {
  "name": "Hangarback Walker",
  "type_line": "Artifact Creature — Construct",
  "oracle_text": "This creature enters with X +1/+1 counters on it.\nWhen this creature dies, create a 1/1 colorless Thopter artifact creature token with flying for each +1/+1 counter on this creature.\n{1}, {T}: Put a +1/+1 counter on this creature.",
  "mana_cost": "{X}{X}",
  "cmc": 0,
  "color_identity": []
 },
 "Blade of the Bloodchief": {
  "name": "Blade of the Bloodchief",
  "type_line": "Artifact — Equipment",
  "oracle_text": "Whenever a creature dies, put a +1/+1 counter on equipped creature. If equipped creature is a Vampire, put two +1/+1 counters on it instead.\nEquip {1}",
  "mana_cost": "{1}",
  "cmc": 1,
  "color_identity": []
 },
 "Kaya, Intangible Slayer": {
  "name": "Kaya, Intangible Slayer",
  "type_line": "Legendary Planeswalker — Kaya",
  "oracle_text": "Hexproof\n+2: Each opponent loses 3 life and you gain 3 life.\n0: You draw two cards. Then each opponent may scry 1.\n−3: Exile target creature or enchantment. If it wasn't an Aura, create a token that's a copy of it, except it's a 1/1 white Spirit creature with flying in addition to its other types.",
  "mana_cost": "{3}{W}{W}{B}{B}",
  "cmc": 7,
  "color_identity": [
   "B",
   "W"
  ]
 }
};

// Real Scryfall rules text (fetched 9 Dec 2026): strict check round 1 of PR 32 (a Phoenix that returns itself,
// granted death triggers, noncreature self-sacrifice for Korvold, Rakdos sparing Demons, Veko's perpetual Spirit).
export const POLISH2_CARDS = {
 "Veko, Death's Doorkeeper": {
  "name": "Veko, Death's Doorkeeper",
  "type_line": "Legendary Creature — Spirit Cleric",
  "oracle_text": "Extort\n{T}, Sacrifice a non-Spirit creature: Return target creature card from your graveyard to your hand. It perpetually becomes a Spirit, has base power and toughness 1/1, and gains \"You may pay {W/B} rather than pay this spell's mana cost.\" Activate only as a sorcery.",
  "mana_cost": "{W}{B}",
  "cmc": 2,
  "color_identity": [
   "B",
   "W"
  ]
 },
 "Bogardan Phoenix": {
  "name": "Bogardan Phoenix",
  "type_line": "Creature — Phoenix",
  "oracle_text": "Flying\nWhen this creature dies, exile it if it had a death counter on it. Otherwise, return it to the battlefield under your control and put a death counter on it.",
  "mana_cost": "{2}{R}{R}{R}",
  "cmc": 5,
  "color_identity": [
   "R"
  ]
 },
 "Meandering Towershell": {
  "name": "Meandering Towershell",
  "type_line": "Creature — Turtle",
  "oracle_text": "Islandwalk (This creature can't be blocked as long as defending player controls an Island.)\nWhenever this creature attacks, exile it. Return it to the battlefield under your control tapped and attacking at the beginning of the declare attackers step on your next turn.",
  "mana_cost": "{3}{G}{G}",
  "cmc": 5,
  "color_identity": [
   "G"
  ]
 },
 "Undying Malice": {
  "name": "Undying Malice",
  "type_line": "Instant",
  "oracle_text": "Until end of turn, target creature gains \"When this creature dies, return it to the battlefield tapped under its owner's control with a +1/+1 counter on it.\"",
  "mana_cost": "{B}",
  "cmc": 1,
  "color_identity": [
   "B"
  ]
 },
 "Mind Stone": {
  "name": "Mind Stone",
  "type_line": "Artifact",
  "oracle_text": "{T}: Add {C}.\n{1}, {T}, Sacrifice this artifact: Draw a card.",
  "mana_cost": "{2}",
  "cmc": 2,
  "color_identity": []
 },
 "Evolving Wilds": {
  "name": "Evolving Wilds",
  "type_line": "Land",
  "oracle_text": "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
  "mana_cost": "",
  "cmc": 0,
  "color_identity": []
 },
 "Rakdos, the Showstopper": {
  "name": "Rakdos, the Showstopper",
  "type_line": "Legendary Creature — Demon",
  "oracle_text": "Flying, trample\nWhen Rakdos enters, flip a coin for each creature that isn't a Demon, Devil, or Imp. Destroy each creature whose coin comes up tails.",
  "mana_cost": "{4}{B}{R}",
  "cmc": 6,
  "color_identity": [
   "B",
   "R"
  ]
 },
 "Not Dead After All": {
  "name": "Not Dead After All",
  "type_line": "Instant",
  "oracle_text": "Until end of turn, target creature you control gains \"When this creature dies, return it to the battlefield tapped under its owner's control, then create a Wicked Role token attached to it.\" (Enchanted creature gets +1/+1. When this token is put into a graveyard, each opponent loses 1 life.)",
  "mana_cost": "{B}",
  "cmc": 1,
  "color_identity": [
   "B"
  ]
 }
};

// Real Scryfall rules text (fetched 9 Dec 2026): "if creatures died this turn" cares about creatures dying.
export const DIED_CARDS = {
 "Inga Rune-Eyes": {
  "name": "Inga Rune-Eyes",
  "type_line": "Legendary Creature — Human Wizard",
  "oracle_text": "When Inga Rune-Eyes enters, scry 3.\nWhen Inga Rune-Eyes dies, draw three cards if three or more creatures died this turn.",
  "mana_cost": "{3}{U}",
  "cmc": 4,
  "color_identity": [
   "U"
  ]
 },
 "Mahadi, Emporium Master": {
  "name": "Mahadi, Emporium Master",
  "type_line": "Legendary Creature — Devil",
  "oracle_text": "At the beginning of your end step, create a Treasure token for each creature that died this turn. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")",
  "mana_cost": "{1}{B}{R}",
  "cmc": 3,
  "color_identity": [
   "B",
   "R"
  ]
 }
};

// Real Scryfall rules text (fetched 9 Dec 2026): strict check round 2 of PR 32 (creature-only sacrifice and death payoffs,
// Rivaz's drawback, "As long as equipped/enchanted creature is a X" checks).
export const POLISH3_CARDS = {
 "Rivaz of the Claw": {
  "name": "Rivaz of the Claw",
  "type_line": "Legendary Creature — Lizard Warlock",
  "oracle_text": "Menace\n{T}: Add two mana in any combination of colors. Spend this mana only to cast Dragon creature spells.\nOnce during each of your turns, you may cast a Dragon creature spell from your graveyard.\nWhenever you cast a Dragon creature spell from your graveyard, it gains \"When this creature dies, exile it.\"",
  "mana_cost": "{1}{B}{R}",
  "cmc": 3,
  "color_identity": [
   "B",
   "R"
  ]
 },
 "Bladed Bracers": {
  "name": "Bladed Bracers",
  "type_line": "Artifact — Equipment",
  "oracle_text": "Equipped creature gets +1/+1.\nAs long as equipped creature is a Human or an Angel, it has vigilance.\nEquip {2} ({2}: Attach to target creature you control. Equip only as a sorcery.)",
  "mana_cost": "{1}",
  "cmc": 1,
  "color_identity": []
 },
 "Lavamancer's Skill": {
  "name": "Lavamancer's Skill",
  "type_line": "Enchantment — Aura",
  "oracle_text": "Enchant creature\nEnchanted creature has \"{T}: This creature deals 1 damage to target creature.\"\nAs long as enchanted creature is a Wizard, it has \"{T}: This creature deals 2 damage to target creature.\"",
  "mana_cost": "{1}{R}",
  "cmc": 2,
  "color_identity": [
   "R"
  ]
 },
 "Grave Pact": {
  "name": "Grave Pact",
  "type_line": "Enchantment",
  "oracle_text": "Whenever a creature you control dies, each other player sacrifices a creature of their choice.",
  "mana_cost": "{1}{B}{B}{B}",
  "cmc": 4,
  "color_identity": [
   "B"
  ]
 },
 "Prossh, Skyraider of Kher": {
  "name": "Prossh, Skyraider of Kher",
  "type_line": "Legendary Creature — Dragon",
  "oracle_text": "When you cast this spell, create X 0/1 red Kobold creature tokens named Kobolds of Kher Keep, where X is the amount of mana spent to cast it.\nFlying\nSacrifice another creature: Prossh gets +1/+0 until end of turn.",
  "mana_cost": "{3}{B}{R}{G}",
  "cmc": 6,
  "color_identity": [
   "B",
   "G",
   "R"
  ]
 }
};

// Real Scryfall rules text (fetched 9 Dec 2026): strict check round 3 of PR 32 (which sacrifice cards a
// land or artifact sacrificing itself really feeds).
export const SACRIFICE_CARDS = {
 "Tergrid, God of Fright // Tergrid's Lantern": {
  "name": "Tergrid, God of Fright // Tergrid's Lantern",
  "type_line": "Legendary Creature — God // Legendary Artifact",
  "oracle_text": "Menace\nWhenever an opponent sacrifices a nontoken permanent or discards a permanent card, you may put that card from a graveyard onto the battlefield under your control.\n{T}: Target player loses 3 life unless they sacrifice a nonland permanent of their choice or discard a card.\n{3}{B}: Untap Tergrid's Lantern.",
  "mana_cost": "{3}{B}{B}",
  "cmc": 5,
  "color_identity": [
   "B"
  ]
 },
 "The Gitrog Monster": {
  "name": "The Gitrog Monster",
  "type_line": "Legendary Creature — Frog Horror",
  "oracle_text": "Deathtouch\nAt the beginning of your upkeep, sacrifice The Gitrog Monster unless you sacrifice a land.\nYou may play an additional land on each of your turns.\nWhenever one or more land cards are put into your graveyard from anywhere, draw a card.",
  "mana_cost": "{3}{B}{G}",
  "cmc": 5,
  "color_identity": [
   "B",
   "G"
  ]
 },
 "Slobad, Goblin Tinkerer": {
  "name": "Slobad, Goblin Tinkerer",
  "type_line": "Legendary Creature — Goblin Artificer",
  "oracle_text": "Sacrifice an artifact: Target artifact gains indestructible until end of turn.",
  "mana_cost": "{1}{R}",
  "cmc": 2,
  "color_identity": [
   "R"
  ]
 },
 "Krark-Clan Ironworks": {
  "name": "Krark-Clan Ironworks",
  "type_line": "Artifact",
  "oracle_text": "Sacrifice an artifact: Add {C}{C}.",
  "mana_cost": "{4}",
  "cmc": 4,
  "color_identity": []
 },
 "Zuran Orb": {
  "name": "Zuran Orb",
  "type_line": "Artifact",
  "oracle_text": "Sacrifice a land: You gain 2 life.",
  "mana_cost": "{0}",
  "cmc": 0,
  "color_identity": []
 },
 "Entish Restoration": {
  "name": "Entish Restoration",
  "type_line": "Instant",
  "oracle_text": "Sacrifice a land. Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle. If you control a creature with power 4 or greater, instead search your library for up to three basic land cards, put them onto the battlefield tapped, then shuffle.",
  "mana_cost": "{2}{G}",
  "cmc": 3,
  "color_identity": [
   "G"
  ]
 },
 "Mazirek, Kraul Death Priest": {
  "name": "Mazirek, Kraul Death Priest",
  "type_line": "Legendary Creature — Insect Shaman",
  "oracle_text": "Flying\nWhenever a player sacrifices another permanent, put a +1/+1 counter on each creature you control.",
  "mana_cost": "{3}{B}{G}",
  "cmc": 5,
  "color_identity": [
   "B",
   "G"
  ]
 },
 "Carmen, Cruel Skymarcher": {
  "name": "Carmen, Cruel Skymarcher",
  "type_line": "Legendary Creature — Vampire Soldier",
  "oracle_text": "Flying\nWhenever a player sacrifices a permanent, put a +1/+1 counter on Carmen and you gain 1 life.\nWhenever Carmen attacks, return up to one target permanent card with mana value less than or equal to Carmen's power from your graveyard to the battlefield.",
  "mana_cost": "{3}{W}{B}",
  "cmc": 5,
  "color_identity": [
   "B",
   "W"
  ]
 },
 "Rain of Filth": {
  "name": "Rain of Filth",
  "type_line": "Instant",
  "oracle_text": "Until end of turn, lands you control gain \"Sacrifice this land: Add {B}.\"",
  "mana_cost": "{B}",
  "cmc": 1,
  "color_identity": [
   "B"
  ]
 },
 "Damping Engine": {
  "name": "Damping Engine",
  "type_line": "Artifact",
  "oracle_text": "A player who controls more permanents than each other player can't play lands or cast artifact, creature, or enchantment spells. That player may sacrifice a permanent of their choice for that player to ignore this effect until end of turn.",
  "mana_cost": "{4}",
  "cmc": 4,
  "color_identity": []
 },
 "Underworld Breach": {
  "name": "Underworld Breach",
  "type_line": "Enchantment",
  "oracle_text": "Each nonland card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards from your graveyard. (You may cast cards from your graveyard for their escape cost.)\nAt the beginning of the end step, sacrifice this enchantment.",
  "mana_cost": "{1}{R}",
  "cmc": 2,
  "color_identity": [
   "R"
  ]
 },
 "Ulamog's Dreadsire": {
  "name": "Ulamog's Dreadsire",
  "type_line": "Creature — Eldrazi",
  "oracle_text": "Vigilance\nWard—Sacrifice a permanent with mana value 1 or greater.\n{T}: Create a 10/10 colorless Eldrazi creature token.",
  "mana_cost": "{10}",
  "cmc": 10,
  "color_identity": []
 },
 "Mishra, Tamer of Mak Fawa": {
  "name": "Mishra, Tamer of Mak Fawa",
  "type_line": "Legendary Creature — Human Artificer",
  "oracle_text": "Permanents you control have \"Ward—Sacrifice a permanent.\"\nEach artifact card in your graveyard has unearth {1}{B}{R}. ({1}{B}{R}: Return the card from your graveyard to the battlefield. It gains haste. Exile it at the beginning of the next end step or if it would leave the battlefield. Unearth only as a sorcery.)",
  "mana_cost": "{3}{B}{R}",
  "cmc": 5,
  "color_identity": [
   "B",
   "R"
  ]
 },
 "Zoyowa Lava-Tongue": {
  "name": "Zoyowa Lava-Tongue",
  "type_line": "Legendary Creature — Goblin Warlock",
  "oracle_text": "Deathtouch\nAt the beginning of your end step, if you descended this turn, each opponent may discard a card or sacrifice a permanent of their choice. Zoyowa deals 3 damage to each opponent who didn't. (You descended if a permanent card was put into your graveyard from anywhere.)",
  "mana_cost": "{B}{R}",
  "cmc": 2,
  "color_identity": [
   "B",
   "R"
  ]
 },
 "Braids, Arisen Nightmare": {
  "name": "Braids, Arisen Nightmare",
  "type_line": "Legendary Creature — Nightmare",
  "oracle_text": "At the beginning of your end step, you may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent may sacrifice a permanent of their choice that shares a card type with it. For each opponent who doesn't, that player loses 2 life and you draw a card.",
  "mana_cost": "{1}{B}{B}",
  "cmc": 3,
  "color_identity": [
   "B"
  ]
 },
 "Tecton, Malignant Ruin": {
  "name": "Tecton, Malignant Ruin",
  "type_line": "Legendary Creature — Elemental Kraken",
  "oracle_text": "Fathomless descent — This spell costs {1} less to cast for each permanent card in your graveyard.\nMenace, deathtouch\nWhenever you sacrifice another permanent, draw a card.",
  "mana_cost": "{6}{B}{B}",
  "cmc": 8,
  "color_identity": [
   "B"
  ]
 },
 "Barrin, Master Wizard": {
  "name": "Barrin, Master Wizard",
  "type_line": "Legendary Creature — Human Wizard",
  "oracle_text": "{2}, Sacrifice a permanent: Return target creature to its owner's hand.",
  "mana_cost": "{1}{U}{U}",
  "cmc": 3,
  "color_identity": [
   "U"
  ]
 },
 "Volrath's Curse": {
  "name": "Volrath's Curse",
  "type_line": "Enchantment — Aura",
  "oracle_text": "Enchant creature\nEnchanted creature can't attack or block, and its activated abilities can't be activated. That creature's controller may sacrifice a permanent of their choice for that player to ignore this effect until end of turn.\n{1}{U}: Return this Aura to its owner's hand.",
  "mana_cost": "{1}{U}",
  "cmc": 2,
  "color_identity": [
   "U"
  ]
 }
};
