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
