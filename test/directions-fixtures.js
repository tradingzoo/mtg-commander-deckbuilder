// Real Scryfall oracle text (fetched 2026-12-05) for the "makes games more interactive" tags, with the tags each should get.
export const INTERACTIVE_CARDS = [
 {
  "name": "Swords to Plowshares",
  "type_line": "Instant",
  "cmc": 1.0,
  "oracle_text": "Exile target creature. Its controller gains life equal to its power."
 },
 {
  "name": "Council's Judgment",
  "type_line": "Sorcery",
  "cmc": 3.0,
  "oracle_text": "Will of the council — Starting with you, each player votes for a nonland permanent you don't control. Exile each permanent with the most votes or tied for most votes."
 },
 {
  "name": "Kindred Judgment",
  "type_line": "Sorcery",
  "cmc": 7.0,
  "oracle_text": "Choose a creature type. Destroy all creatures that aren't of the chosen type."
 },
 {
  "name": "Seize the Day",
  "type_line": "Sorcery",
  "cmc": 4.0,
  "oracle_text": "Untap target creature. After this main phase, there is an additional combat phase followed by an additional main phase.\nFlashback {2}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)"
 },
 {
  "name": "Urza's Incubator",
  "type_line": "Artifact",
  "cmc": 3.0,
  "oracle_text": "As this artifact enters, choose a creature type.\nCreature spells of the chosen type cost {2} less to cast."
 },
 {
  "name": "Galadriel's Dismissal",
  "type_line": "Instant",
  "cmc": 1.0,
  "oracle_text": "Kicker {2}{W} (You may pay an additional {2}{W} as you cast this spell.)\nTarget creature phases out. If this spell was kicked, each creature target player controls phases out instead. (Treat phased-out creatures and anything attached to them as though they don't exist until their controller's next turn.)"
 },
 {
  "name": "Generous Gift",
  "type_line": "Instant",
  "cmc": 3.0,
  "oracle_text": "Destroy target permanent. Its controller creates a 3/3 green Elephant creature token."
 },
 {
  "name": "Disrupt Decorum",
  "type_line": "Sorcery",
  "cmc": 4.0,
  "oracle_text": "Goad all creatures you don't control. (Until your next turn, those creatures attack each combat if able and attack a player other than you if able.)"
 },
 {
  "name": "Tempt with Discovery",
  "type_line": "Sorcery",
  "cmc": 4.0,
  "oracle_text": "Tempting offer — Search your library for a land card and put it onto the battlefield. Each opponent may search their library for a land card and put it onto the battlefield. For each opponent who searches a library this way, search your library for a land card and put it onto the battlefield. Then each player who searched a library this way shuffles."
 },
 {
  "name": "Palace Jailer",
  "type_line": "Creature — Human Soldier",
  "cmc": 4.0,
  "oracle_text": "When this creature enters, you become the monarch.\nWhen this creature enters, exile target creature an opponent controls until an opponent becomes the monarch."
 },
 {
  "name": "Counterspell",
  "type_line": "Instant",
  "cmc": 2.0,
  "oracle_text": "Counter target spell."
 },
 {
  "name": "Wrath of God",
  "type_line": "Sorcery",
  "cmc": 4.0,
  "oracle_text": "Destroy all creatures. They can't be regenerated."
 },
 {
  "name": "Vision Skeins",
  "type_line": "Instant",
  "cmc": 2.0,
  "oracle_text": "Each player draws two cards."
 },
 {
  "name": "Sol Ring",
  "type_line": "Artifact",
  "cmc": 1.0,
  "oracle_text": "{T}: Add {C}{C}."
 },
 {
  "name": "Brash Taunter",
  "type_line": "Creature — Goblin",
  "cmc": 5.0,
  "oracle_text": "Indestructible\nWhenever this creature is dealt damage, it deals that much damage to target opponent.\n{2}{R}, {T}: This creature fights another target creature."
 },
 {
  "name": "Settle the Wreckage",
  "type_line": "Instant",
  "cmc": 4.0,
  "oracle_text": "Exile all attacking creatures target player controls. That player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle."
 },
 {
  "name": "Selfless Spirit",
  "type_line": "Creature — Spirit Cleric",
  "cmc": 2.0,
  "oracle_text": "Flying\nSacrifice this creature: Creatures you control gain indestructible until end of turn."
 },
 {
  "name": "Flare of Fortitude",
  "type_line": "Instant",
  "cmc": 4.0,
  "oracle_text": "You may sacrifice a nontoken white creature rather than pay this spell's mana cost.\nUntil end of turn, your life total can't change, and permanents you control gain hexproof and indestructible."
 }
];

export const EXPECTED_TAGS = {
 "Swords to Plowshares": [
  "Answers threats",
  "At instant speed"
 ],
 "Council's Judgment": [
  "Answers threats",
  "Table politics"
 ],
 "Kindred Judgment": [
  "Answers threats"
 ],
 "Generous Gift": [
  "Answers threats",
  "At instant speed"
 ],
 "Disrupt Decorum": [
  "Table politics"
 ],
 "Tempt with Discovery": [
  "Table politics"
 ],
 "Palace Jailer": [
  "Answers threats",
  "Table politics"
 ],
 "Counterspell": [
  "Answers threats",
  "At instant speed"
 ],
 "Wrath of God": [
  "Answers threats"
 ],
 "Vision Skeins": [
  "Table politics"
 ],
 "Brash Taunter": [
  "Answers threats"
 ],
 "Settle the Wreckage": [
  "Answers threats",
  "At instant speed"
 ]
};
// Every other card above gets no tag (Seize the Day, Urza's Incubator, Galadriel's Dismissal, Sol Ring, Selfless Spirit, Flare of Fortitude).
