import { rolesOf } from './classify.js';

// "Cards you love": what links a favourite card to the commander and to the other favourites.
// Pure helpers, shared by api/love.js (the Scryfall search words) and the page. Node-testable.

export const MAX_LOVED = 5;
export const STRONG = { minLift: 1.5, minSynergy: 0.02 };
export const MAX_PICKS = 6;

// Creature types a commander or a loved card can care about. Plural first where it is irregular.
const TYPES = {
  dwarf: 'Dwarves', dragon: 'Dragons', goblin: 'Goblins', elf: 'Elves', zombie: 'Zombies',
  vampire: 'Vampires', angel: 'Angels', wizard: 'Wizards', knight: 'Knights', soldier: 'Soldiers',
  ninja: 'Ninjas', sliver: 'Slivers', merfolk: 'Merfolk', dinosaur: 'Dinosaurs', pirate: 'Pirates',
  spirit: 'Spirits', faerie: 'Faeries', cat: 'Cats', rat: 'Rats', squirrel: 'Squirrels', demon: 'Demons',
  hydra: 'Hydras', giant: 'Giants', ally: 'Allies', werewolf: 'Werewolves', wolf: 'Wolves', snake: 'Snakes',
  rogue: 'Rogues', cleric: 'Clerics', shaman: 'Shamans', berserker: 'Berserkers', samurai: 'Samurai',
  phyrexian: 'Phyrexians', eldrazi: 'Eldrazi', myr: 'Myr', thopter: 'Thopters', treefolk: 'Treefolk', horror: 'Horrors',
};
// "non-Human" and "non-Dragon" are not about the type.
const typeRe = (t) => new RegExp(`(?<!non-)\\b(?:${t}|${TYPES[t].toLowerCase()})\\b`, 'i');
function cap(x) { return x ? x[0].toUpperCase() + x.slice(1) : x; }

// "a Dwarf", "Equipment", "an artifact": what a card is, in a sentence.
export function aWord(w) {
  if (TYPES[w]) return TYPE_A(w);
  return TIE_WORDS[w]?.a || TIE_WORDS[w]?.label || w;
}
const typeIn = (t) => new RegExp(`—[^/]*\\b${t}\\b`, 'i');
const TYPE_A = (t) => `${/^[aeiou]/.test(t) ? 'an' : 'a'} ${t[0].toUpperCase()}${t.slice(1)}`;

// The fixed word list ("non-Aura" is not about Auras). care: rules text that cares about the thing. is: the card itself is one.
// has: a card in a deck that this word would count (for "the average deck has N ...").
// clause: the Scryfall search for cards about it. Nothing outside this list ever reaches Scryfall.
// A card that exiles only itself and comes back (a Saga, Conqueror's Galleon) does not blink your other permanents.
// Between the exile and the return there must be no "Exile this Saga" of its own (Urabrask: "exile it instead.
// Exile this Saga, then return it ...").
const BLINK = /(?<!into )\bexile\b(?!\s+(?:CARDNAME|this \w+)\b)(?:(?!\bexile (?:CARDNAME|this \w+)\b)[^.])*(?:\.\s*(?:(?!\bexile (?:CARDNAME|this \w+)\b)[^.])*)?\breturn (?:it|that card|those cards|them) to the battlefield\b(?![^.]*\btransformed\b)/i;
// Deadeye Navigator gives its pair "{1}{U}: Exile this creature, then return it to the battlefield": a blink engine
// whose blink sits in a quoted ability it grants.
const GRANTED_BLINK = /\b(?:has|have) "[^"]*\bexile this creature, then return it to the battlefield\b/i;
// A card that makes creature tokens says "create ... creature token(s)"; one that only boosts them does not.
const MAKES_TOKENS = /\bcreate\b[^.]*\bcreature tokens?\b/i;

export const TIE_WORDS = {
  ...Object.fromEntries(Object.keys(TYPES).map(t => [t, {
    label: TYPES[t], noun: TYPES[t],
    care: typeRe(t), is: typeIn(t), has: (c) => typeIn(t).test(c.type_line || ''),
    clause: `(t:${t} or o:${t} or o:${TYPES[t].toLowerCase()})`,
  }])),
  combat: {
    label: 'extra combats', noun: 'cards that give extra combats',
    care: /additional combat phase/i, has: (c) => /additional combat phase/i.test(c.oracle_text || ''),
    clause: 'o:"additional combat"',
  },
  treasure: {
    label: 'Treasure', noun: 'cards that make or use Treasure',
    care: /\btreasures?\b/i, has: (c) => /\btreasures?\b/i.test(c.oracle_text || ''),
    clause: 'o:treasure',
  },
  equipment: {
    label: 'Equipment', noun: 'Equipment',
    care: /(?<!non-)\bequipment\b|\bequipped\b/i, is: /\bEquipment\b/, has: (c) => /\bEquipment\b/.test(c.type_line || ''),
    clause: '(t:equipment or o:equipment or o:equipped)',
  },
  vehicle: {
    label: 'Vehicles', noun: 'Vehicles', a: 'a Vehicle',
    care: /(?<!non-)\bvehicles?\b|\bcrew\b/i, is: /\bVehicle\b/, has: (c) => /\bVehicle\b/.test(c.type_line || ''),
    clause: '(t:vehicle or o:vehicle)',
  },
  aura: {
    label: 'Auras', noun: 'Auras', a: 'an Aura',
    // An Aura's own "this Aura" reads as the card itself (see text()), so only other Auras count.
    care: /(?<!non-)\bauras?\b/i, is: /\bAura\b/, has: (c) => /\bAura\b/.test(c.type_line || ''),
    clause: '(t:aura or o:aura)',
  },
  artifact: {
    label: 'artifacts', noun: 'artifacts', a: 'an artifact',
    care: /(?<!non-)\bartifacts?\b/i, is: /\bArtifact\b/, has: (c) => /\bArtifact\b/.test(c.type_line || ''),
    clause: 'o:artifact', isClause: 't:artifact',
  },
  spells: {
    label: 'instants and sorceries', noun: 'instants and sorceries', a: 'an instant or sorcery',
    // Your own spells: an opponent's noncreature spell (Esper Sentinel's tax) is not it.
    care: /\binstant (?:or|and) sorcery\b|\bwhenever you cast a noncreature spell\b|\bnoncreature spells? you cast\b/i, is: /\b(?:Instant|Sorcery)\b/,
    has: (c) => /\b(?:Instant|Sorcery)\b/.test(c.type_line || ''),
    clause: '(o:"instant or sorcery" or o:"instant and sorcery" or o:"you cast a noncreature spell")',
  },
  enchantment: {
    label: 'enchantments', noun: 'enchantments', a: 'an enchantment',
    care: /(?<!non-)\benchantments?\b/i, is: /\bEnchantment\b/, has: (c) => /\bEnchantment\b/.test(c.type_line || ''),
    clause: '(o:"enchantment spell" or o:"enchantments you control" or o:"enchantment card")', isClause: 't:enchantment',
  },
  land: {
    label: 'lands', noun: 'lands', a: 'a land',
    // Fetching a basic land is ramp, not caring about lands.
    care: /\blandfall\b|\badditional lands?\b|\bplay lands?\b|\bland cards? from your graveyard\b|\blands? (?:you control )?enters?\b|\bwhenever a land\b/i,
    is: /\bLand\b/, has: (c) => /\bLand\b/.test(c.type_line || ''),
    clause: '(o:landfall or o:"additional land" or o:"land card" or o:"play lands")',
  },
  death: {
    label: 'creatures dying and sacrifice', noun: 'cards that sacrifice or die for value', a: 'a card with its own death or sacrifice effect',
    // Death triggers, sacrifice payoffs, and sacrifice outlets ("Sacrifice a Goblin: ...").
    // "if three or more creatures died this turn" (Inga, morbid) cares about creatures dying too.
    care: /\bdies\b|\bdied\b|\bdying\b|\bwhenever (?:you|a player) sacrifices?\b|\bsacrifices? (?:another|a|an|one or more) (?:creature|permanent|artifact)\b|\bsacrifice another\b|\bsacrifice (?:a|an|another) [\w-]+(?: creature)?:/i,
    // A creature's own death or self-sacrifice (Sakura-Tribe Elder). A land or artifact that sacrifices itself
    // (Command Beacon, Mind Stone) is the "sacrifice" word below: it feeds Korvold, not Meren or Blood Artist.
    isCard: (t, card) => /\bCreature\b/.test(card?.type_line || '') && /\bsacrifice CARDNAME\b|\bwhen(?:ever)? CARDNAME dies\b/i.test(t),
    has: (c) => /\bsacrifice (?:this|another)\b|\bdies\b/i.test(c.oracle_text || ''),
    clause: '(o:dies or o:"sacrifice another" or o:"whenever you sacrifice")',
  },
  sacrifice: {
    label: 'sacrificing permanents', noun: 'noncreature cards that sacrifice themselves', a: 'a card that sacrifices itself',
    // Only YOUR sacrifices of ANY permanent: Korvold ("sacrifice another permanent", "Whenever you sacrifice a
    // permanent"), Mazirek and Carmen ("Whenever a player sacrifices a permanent"). Not opponents' sacrifices
    // (Tergrid), and not land-only or artifact-only outlets (Gitrog, Krark-Clan Ironworks, Zuran Orb), which a
    // land or an artifact sacrificing itself does not feed.
    care: /\bwhenever (?:you|a player) sacrifices? (?:a|another|one or more) (?:other )?(?:nontoken )?permanents?\b|(?<!\b(?:they|player|opponent|opponents|they may|player may) )\bsacrifice (?:another|a) (?:nontoken )?permanent\b/i,
    isCard: (t, card) => !/\bCreature\b/.test(card?.type_line || '') && /\bsacrifice CARDNAME\b/i.test(t),
    // Its OWN text only: Rain of Filth gives lands a quoted "Sacrifice this land" and sacrifices nothing itself.
    has: (c) => !/\bCreature\b/.test(c.type_line || '') && /\bsacrifice (?:CARDNAME|this (?:artifact|land|enchantment|permanent))\b/i.test(ownText(c)),
    clause: '(o:"whenever you sacrifice a permanent" or o:"whenever a player sacrifices" or o:"sacrifice another permanent" or o:"sacrifice a permanent")',
  },
  graveyard: {
    label: 'your graveyard', noun: 'cards that fill or use your graveyard', a: 'a card that fills or uses your graveyard',
    // Casting or returning cards from a graveyard, counting them, or milling to fill it.
    care: /\bfrom (?:your|a) graveyard\b|\bcards? in (?:your|a) graveyard\b|\bmills?\b/i,
    // Lands from the graveyard (Crucible of Worlds) are the land word's business.
    isCard: (t) => /\b(?:cast|return)\b(?![^.]*\bland cards?\b)[^.]*\bfrom your graveyard\b|\bplay (?!lands?\b)[^.]*\bfrom your graveyard\b|\bmills?\b/i.test(t),
    has: (c) => /\bfrom your graveyard\b|\bmills?\b|\binto your graveyard\b/i.test(c.oracle_text || ''),
    clause: '(o:"from your graveyard" or o:mill)',
  },
  blink: {
    label: 'blinking (exile, then return)', noun: 'cards that blink or have "enters" effects', a: 'a card with an "enters" effect',
    // Exile a permanent and return it: the payoff is every "when ... enters" effect.
    // Only a real blink: the card exiles it, then returns it (same sentence or the next one). A creature that dies
    // and comes back (Meren, Kaya's Ghostform, Journey to Eternity) or "return the exiled card" when an O-Ring
    // leaves is not a blink, and neither is a Saga or Galleon that exiles itself to "return it ... transformed".
    care: BLINK,
    isCard: (t) => /\bWhen CARDNAME enters\b/.test(t),
    has: (c) => BLINK.test(selfIt(ownText(c))) || GRANTED_BLINK.test(c.oracle_text || '') || /\bWhen\b[^.]*\benters\b/.test(c.oracle_text || ''),
    clause: '(o:"return it to the battlefield" or o:"return that card to the battlefield" or o:"return those cards to the battlefield" or o:"return them to the battlefield") -o:transformed',
    isClause: '(o:"when ~ enters" or o:"when this creature enters")',
  },
  draw: {
    label: 'drawing cards', noun: 'cards that draw', a: 'a card that draws cards',
    care: /\bwhenever you draw\b|\bwhenever a player draws\b/i,
    isCard: (t, card) => rolesOf(card).has('Card draw'),
    has: (c) => rolesOf(c).has('Card draw'),
    clause: '(o:"whenever you draw" or o:"draw a card")',
  },
  mana: {
    label: 'nonland mana sources', noun: 'mana rocks and mana creatures', a: 'a nonland mana source',
    care: /\bnonland permanent[^.]*\bfor mana\b|\btap (?:a|an) (?:artifact|creature)[^.]*\bfor mana\b/i,
    isCard: (t, card) => !/\bLand\b/.test(card.type_line || '') && /\{T\}(?:, [^:]*)?: Add\b/.test(t),
    has: (c) => !/\bLand\b/.test(c.type_line || '') && /\{T\}(?:, [^:]*)?: Add\b/.test(c.oracle_text || ''),
    clause: '(o:"for mana" t:artifact)',
  },
  life: {
    label: 'gaining life', noun: 'cards that gain life', a: 'a card that gains life',
    care: /\bwhenever you gain life\b|\bif you would gain life\b|\bwhenever you gain\b/i,
    isCard: (t) => /\blifelink\b|\byou gain (?:\d+|x|one|two|three|that much) life\b|\bgain (?:\d+|x) life\b/i.test(t),
    has: (c) => /\blifelink\b|\bgain \w+ life\b/i.test(c.oracle_text || ''),
    clause: '(o:"whenever you gain life" or o:lifelink)',
  },
  token: {
    label: 'creature tokens', noun: 'cards that make creature tokens',
    care: /creature tokens?/i, has: (c) => MAKES_TOKENS.test(c.oracle_text || ''),
    clause: 'o:"creature token"',
  },
  counters: {
    label: 'counters', noun: 'cards that use counters',
    // Not a stun or shield counter put on an opponent's creature: counters on your own things, or proliferate.
    care: /\bproliferate\b|\+1\/\+1 counters?|\bloyalty counters?\b|\bone or more counters\b|\bcounters? on (?:each|a|target|another) (?:creature|permanent)s? you control\b|\bcounters? on permanents you control\b/i,
    has: (c) => /\bproliferate\b|\+1\/\+1 counters?|\bone or more counters\b/i.test(c.oracle_text || ''),
    clause: '(o:proliferate or o:"counter on" or o:"counters on")',
  },
  attack: {
    label: 'attacking', noun: 'creatures',
    care: /\battacks?\b|\battacking\b/i, has: (c) => /\bCreature\b/.test(c.type_line || ''),
    clause: 'o:attacks',
  },
};
// Order = priority: the more specific a word, the more it says about a card.
const ORDER = [...Object.keys(TYPES), 'combat', 'treasure', 'equipment', 'vehicle', 'aura', 'artifact', 'spells', 'enchantment', 'land', 'graveyard', 'blink', 'sacrifice', 'death', 'mana', 'draw', 'life', 'token', 'counters', 'attack'];

// Rules text without reminder text ("(It's an artifact with ...)") and without the card's own name.
function text(card) {
  // A Saga back face that "return[s] it to the battlefield (front face up)" is transforming, like "transformed".
  let t = String(card?.oracle_text || '').replace(/\(front face up\)/gi, 'transformed').replace(/\([^)]*\)/g, ' ');
  // Every face's full name, the part before a comma ("Jill"), and the name before "the"/"of" ("Norin the Wary"):
  // rules text calls the card itself by any of them ("Exile Shiva", "exile Norin").
  const names = new Set();
  for (const face of String(card?.name || '').split(' // ')) {
    const full = face.trim();
    const comma = full.split(',')[0].trim();
    names.add(full); names.add(comma);
    // Only a legendary card goes by its first name; "Knight of the White Orchid" is not called "Knight".
    if (/\bLegendary\b/.test(card?.type_line || '')) names.add(comma.split(/ (?:of|the) /)[0].trim());
  }
  const esc = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Two letters is enough (Ao); "'s" after the name is still the card itself ("Moon Girl and Devil Dinosaur's power").
  for (const n of [...names].filter(n => n.length >= 2).sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(`(?<![\\w'])${esc(n)}(?!\\w|'(?!s\\b))`, 'gi'), 'CARDNAME');
  }
  // Current rules text says "this Equipment" / "this artifact" for the card itself: that is about itself too.
  t = t.replace(/\bthis (?:equipment|artifact|creature|enchantment|aura|vehicle|land|permanent|token|spell|card)\b/gi, 'CARDNAME');
  // "can't be blocked except by artifact creatures" is evasion, not caring about artifacts.
  t = t.replace(/can't be blocked except by[^.]*\./gi, ' ');
  return t;
}

// Destroying or exiling "target artifact or enchantment" is removal, not caring about artifacts.
// A card that turns itself (or a card it returns) into a type does not care about that type: Reptil "becomes a
// Dinosaur", Kellan "If Kellan is a Scout, it becomes a ... Faerie Detective", Harold and Bob "It's an Aura",
// Drana "The creature is a Vampire in addition to its other types". "If it's an instant or sorcery card" still counts.
const END = String.raw`(?=\bwith\b|\band (?:gains|loses)\b|\bthat's\b|\bin addition\b|[.,"\n]|$)`;
const SELF_TYPE = [
  /\bif (?:CARDNAME|it|he|she) is an? [^,.\n]*,/gi,
  // "becomes a copy of target creature card in your graveyard" (Lazav) does care about what it copies.
  new RegExp(String.raw`\b(?:CARDNAME|it|he|she) (?:perpetually )?becomes? (?!a copy\b)(?:an? |the (?!target\b)|\d)[^.,"\n]*?` + END, 'gi'),
  new RegExp(String.raw`(?<!\bif )\bit's an? [^.,"\n]*?` + END, 'gi'),
  new RegExp(String.raw`\bCARDNAME is an? [^.,"\n]*?` + END, 'gi'),
  /\b(?:is|becomes?) an? (?!copy\b)[^.\n]*\bin addition to its other (?:creature )?types\b/gi,
  // Lignify, Nim Deathmantle: "Enchanted/Equipped creature ... is a Treefolk/black Zombie" is about that creature.
  // "If / As long as equipped creature is a Vampire" (Blade of the Bloodchief, Bladed Bracers) is a check: it counts.
  /(?<!\bif |\bas long as )\b(?:enchanted|equipped) creature\b[^."\n]*?\bis an? [^.,"\n]*/gi,
  // "If it wasn't an Aura" (Kaya) leaves Auras out. ("isn't a Demon" stays: Rakdos spares Demons.)
  /\bwasn't an? [\w-]+/gi,
  // The Irencrag: "If you do, it gains equip {3} and "Equipped creature gets +3/+3"" is about itself.
  /\bit gains equip\b[^."\n]*(?:"[^"]*")?/gi,
];
// One word against a card's text. Blink is read on the card's own text (and Deadeye Navigator's granted blink);
// a card's own death ("When Ao dies") is its own effect, not caring about creatures dying.
// "When Bogardan Phoenix dies, exile it" / "Whenever this creature attacks, exile it": "it" is the card itself.
const selfIt = (t) => t.replace(/(\b(?:when|whenever)\b[^,.]*\bCARDNAME\b[^,.]*,\s*(?:you may )?exile) it\b/gi, '$1 CARDNAME');
function careTest(card, w, t, own) {
  if (w === 'blink') return BLINK.test(selfIt(own)) || GRANTED_BLINK.test(card?.oracle_text || '');
  // Rivaz gives its Dragons "When this creature dies, exile it.": a drawback, not caring about dying.
  // Sacrifice, sentence by sentence: a sentence where an opponent, a player or a ward cost does the sacrificing
  // (Braids, Zoyowa, Ulamog's Dreadsire, Mishra's granted ward) is not YOUR sacrificing; a "whenever ... sacrifices" trigger is.
  if (w === 'sacrifice') return t.split(/(?<=[.\n])/).some((s) => TIE_WORDS.sacrifice.care.test(s)
    && (/\bwhenever (?:you|a player) sacrifices?\b/i.test(s) || !/\b(?:opponents?|players?|they|ward|controller)\b[^.]*\bsacrifice (?:another|a) (?:nontoken )?permanent\b/i.test(s)));
  if (w === 'death') return TIE_WORDS.death.care.test(t.replace(/"When CARDNAME dies, exile it\."/gi, ' ').replace(/"[^"]*"|\bCARDNAME dies\b/g, (m) => (m[0] === '"' ? m : ' ')));
  return TIE_WORDS[w].care.test(t);
}
const selfTypes = (t) => SELF_TYPE.reduce((x, re) => x.replace(re, ' '), t);
const careText = (t) => selfTypes(t).replace(/[^.\n]*\b(?:destroy|exile|counter)\b[^.\n]*\btarget\b[^.\n]*[.\n]?/gi, ' ');

// What a card's rules text cares about, most specific first (at most 3).
// An Equipment's own "equipped creature" and "Equip {2}" lines are about itself, so they don't count.
export function caresAbout(card) {
  if (!card) return [];
  // "Creatures can't attack you unless ..." (Ghostly Prison) keeps attackers away; it is not about attacking.
  let t = careText(text(card)).replace(/[^.\n]*\bcan't attack\b[^.\n]*[.\n]?/gi, ' ');
  const ownEquipment = /\bEquipment\b/.test(card.type_line || '');
  if (ownEquipment) t = t.replace(/\bequipped creature\b/gi, ' ').replace(/^equip\b.*$/gim, ' ');
  if (/\bVehicle\b/.test(card.type_line || '')) t = t.replace(/^crew\b.*$/gim, ' ');
  // A blink's own "Exile target creature you control" reads like removal, so blink is read on the whole text.
  // Quoted abilities given to another card (Feign Death) are not the card's own, so they are left out.
  const whole = ownText(card);
  return ORDER.filter(w => careTest(card, w, t, whole)).slice(0, 3);
}

// True when the card's own rules text cares about the word (no limit of three, unlike caresAbout).
export function caresWord(card, w) {
  if (!card || !TIE_WORDS[w]) return false;
  // "Creatures can't attack you unless ..." (Ghostly Prison) keeps attackers away; it is not about attacking.
  let t = careText(text(card)).replace(/[^.\n]*\bcan't attack\b[^.\n]*[.\n]?/gi, ' ');
  if (/\bEquipment\b/.test(card.type_line || '')) t = t.replace(/\bequipped creature\b/gi, ' ').replace(/^equip\b.*$/gim, ' ');
  // Same as caresAbout: a blink's "Exile target creature you control" is read on the whole text.
  return careTest(card, w, t, ownText(card));
}
const isWord = (card, w) => Boolean(card && TIE_WORDS[w] && ((TIE_WORDS[w].is && TIE_WORDS[w].is.test(card.type_line || '')) || (TIE_WORDS[w].isCard && TIE_WORDS[w].isCard(ownText(card), card))));
// The card's own abilities: an ability it gives other things in quotes (Goldspan's Treasures) is not what it is.
function ownText(card) { return text(card).replace(/"[^"]*"/g, ' '); }

// What a card from the tie search really has to do with the two words, in words, or '' when it does not
// tie them (Scryfall's search also finds cards that merely are a Dwarf, or "can't be equipped").
export function tieLabel(card, [cw, lw] = []) {
  if (!card || !cw || !lw) return '';
  const t = text(card);
  if ((cw === 'equipment' || lw === 'equipment') && /can't be equipped/i.test(t)) return '';
  const isC = isWord(card, cw), isL = isWord(card, lw), caresC = caresWord(card, cw), caresL = caresWord(card, lw);
  const lab = (w) => TIE_WORDS[w].label;
  if (isC && caresL) return `${cap(aWord(cw))} that cares about ${lab(lw)}`;
  if (isL && caresC) return `${cap(aWord(lw))} that cares about ${lab(cw)}`;
  if (caresC && caresL) return `Cares about ${lab(cw)} and ${lab(lw)}`;
  if (isC && isL) return `${cap(aWord(cw))} and ${aWord(lw)}`;
  return '';
}

// What a card is: Equipment, an artifact, a Dwarf ...
export function isWords(card) {
  if (!card) return [];
  return ORDER.filter(w => isWord(card, w));
}

// The two words to search for cards that tie a loved card to the commander, or null.
// The commander's own word comes first (Dáin: Dwarves); "attacking" only when nothing else fits,
// because almost every creature card mentions attacking.
export function tieWords(commander, loved) {
  const cw = caresAbout(commander);
  const c = cw.find(w => w !== 'attack') || cw[0];
  if (!c) return null;
  // A creature type the loved card merely is (Cloud is a Soldier) says nothing about the pair.
  const lw = [...caresAbout(loved), ...isWords(loved).filter(w => !TYPES[w])];
  // A word the commander also cares about makes the better search (Niv-Mizzet + Curiosity: drawing cards).
  const l = lw.find(w => w !== c && w !== 'attack' && cw.includes(w)) || lw.find(w => w !== c && w !== 'attack');
  if (!l) return null;
  return [c, l];
}

// The Scryfall search for two words, in the commander's colours. Words outside TIE_WORDS give null.
export function tieQuery(words, colours) {
  if (!Array.isArray(words) || !words.length || words.some(w => !Object.hasOwn(TIE_WORDS, w))) return null;
  const id = (colours || []).join('').toLowerCase().replace(/[^wubrg]/g, '') || 'c';
  // A card ties a word by caring about it (rules text) or by being one (Squirrel Nest is an enchantment).
  const one = (w) => (TIE_WORDS[w].isClause ? `((${TIE_WORDS[w].clause}) or ${TIE_WORDS[w].isClause})` : TIE_WORDS[w].clause);
  return `id<=${id} legal:commander -t:basic ${words.map(one).join(' ')}`;
}

// Colours the card needs that the commander doesn't have, e.g. ['U'].
export function offColour(card, colours) {
  const have = new Set(colours || []);
  return (card?.color_identity || []).filter(c => !have.has(c));
}

// "Dáin of the Ancient Halls" -> "Dáin", "Krenko, Mob Boss" -> "Krenko".
// Only a commander's name is cut at " of " ("Sword of the Animist" stays whole).
export function shortName(name, { commander = false } = {}) {
  const first = String(name || '').split(' // ')[0].split(',')[0];
  return (commander ? first.split(/ (?:of|the) /)[0] : first).trim();
}

const pctText = (x) => (x > 0 && x < 0.01 ? 'under 1%' : x < 0.2 ? `${(Math.floor(x * 1000) / 10).toFixed(1).replace(/\.0$/, '')}%` : `${Math.round(x * 100)}%`);

// What a card does, in a few words, read from its rules text ("counts your artifacts").
// Each entry: [pattern, words it is about (for the deck count), phrase]. At most two phrases.
const DOES = [
  [/search your library for an? (equipment|artifact|dwarf|dragon|vehicle|aura) card/i, (m) => [m[1].toLowerCase()], (m) => `finds you ${/^[aeiou]/i.test(m[1]) ? 'an' : 'a'} ${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}`],
  [/number of (artifacts|dwarves|dragons|equipment|treasures|vehicles)\b[^.]*you control|for each (artifact|dwarf|dragon|equipment|treasure|vehicle) you control/i,
    (m) => [{ artifacts: 'artifact', dwarves: 'dwarf', dragons: 'dragon', treasures: 'treasure', vehicles: 'vehicle' }[(m[1] || m[2]).toLowerCase()] || (m[1] || m[2]).toLowerCase()],
    (m) => `counts your ${({ artifact: 'artifacts', dwarf: 'Dwarves', dragon: 'Dragons', treasure: 'Treasures', vehicle: 'Vehicles', equipment: 'Equipment' })[(m[2] || '').toLowerCase()] || (m[1].toLowerCase() === 'dwarves' ? 'Dwarves' : m[1].toLowerCase() === 'dragons' ? 'Dragons' : m[1].toLowerCase() === 'equipment' ? 'Equipment' : m[1].toLowerCase())}`],
  [/whenever an? (equipment|artifact|dwarf|dragon|vehicle)\b[^.]*enters/i, (m) => [m[1].toLowerCase()], (m) => `rewards each ${m[1].toLowerCase() === 'artifact' ? 'artifact' : m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()} you play`],
  // Cloud doubles its own and its Equipment's triggers, Bifur its Dwarves': "doubles triggers" is true of both.
  [/triggers? an additional time/i, () => [], () => 'doubles triggers'],
  [/additional combat phase/i, () => ['combat'], () => 'gives extra combats'],
  [/whenever equipped creature attacks/i, () => ['attack'], () => 'triggers each time the equipped creature attacks'],
  [/whenever (?:CARDNAME|this creature|a creature you control|another creature you control) attacks/i, () => ['attack'], () => 'triggers when it attacks'],
  // Phasing out your own things protects them; Oubliette phases out an opponent's creature, which is removal.
  [/\byou control\b[^.]*\bphases? out\b|(?:gains?|have) (?:hexproof|indestructible|protection)/i, () => [], () => 'protects your creatures'],
  [/can't attack you\b[^.]*\bunless\b/i, () => [], () => 'makes attacking you cost mana'],
  [BLINK, () => ['blink'], () => 'exiles and returns permanents (blink)'],
  [/\b(?:has|have) "[^"]*\bexile CARDNAME, then return it to the battlefield\b/i, () => ['blink'], () => 'exiles and returns permanents (blink)'],
  // Playing lands from the graveyard (Crucible of Worlds) is about lands: the land word says it better.
  [/\bcast\b[^.]*\bfrom your graveyard\b|\bplay (?!lands?\b)[^.]*\bfrom your graveyard\b|\breturn\b[^.]*\bfrom your graveyard to\b/i, () => ['graveyard'], () => 'brings cards back from your graveyard'],
  [/\bmills?\b/i, () => ['graveyard'], () => 'mills cards'],
  [/if you would create[^.]*\btreasure\b/i, () => ['treasure'], () => 'makes extra Treasure'],
  [/create[^.]*\btreasure\b/i, () => ['treasure'], () => 'makes Treasure'],
  [MAKES_TOKENS, () => ['token'], () => 'makes creature tokens'],
];

export function doesWhat(card) {
  const t = selfIt(text(card));
  const out = [];
  for (const [re, about, phrase] of DOES) {
    const m = t.match(re);
    // "makes extra Treasure" already says it makes Treasure.
    if (m && !out.some(o => o.phrase.includes(phrase(m).replace(/^makes /, '')))) out.push({ about: about(m), phrase: phrase(m) });
    if (out.length === 2) break;
  }
  return out;
}

// The reason a loved card fits, read from both cards' rules text, with the deck count that backs it:
// "Craterclaw Colossus counts your artifacts, and the average Dáin Equipment deck has 19."
export function reasonLine(loved, commander, { commanderShort, dirLabel, avgCards = [] } = {}) {
  if (!loved || !commander) return '';
  const short = commanderShort || shortName(commander.name, { commander: true });
  const lshort = shortName(loved.name);
  const does = doesWhat(loved);
  const deck = `the average ${short}${dirLabel ? ` ${dirLabel}` : ''} deck`;
  const count = (w) => (TIE_WORDS[w] ? avgCards.reduce((k, e) => k + (e.card && e.card.name !== loved.name && TIE_WORDS[w].has(e.card) ? (e.qty || 1) : 0), 0) : 0);
  // It is the very thing the commander counts (a Dwarf for Dáin).
  const isIt = caresAbout(commander).find(w => w !== 'attack' && isWords(loved).includes(w));
  if (isIt) return `${lshort} is ${aWord(isIt)}, and ${short} cares about ${TIE_WORDS[isIt].label}${does.length ? `; it also ${does[0].phrase}` : ''}.`;
  if (!does.length) return whyLine(loved, commander, { commanderShort: short, dirLabel, avgCards });
  const what = does.map(d => d.phrase).join(' and ');
  const word = does.flatMap(d => d.about).find(w => w !== 'attack' && count(w) >= 3);
  if (word) return `${lshort} ${what}, and ${deck} has ${count(word)} ${TIE_WORDS[word].noun}.`;
  if (does.some(d => d.about.includes('attack')) && caresAbout(commander).includes('attack')) return `${lshort} ${what}, and ${short} wants to attack every turn.`;
  return `${lshort} ${what}.`;
}


// A short reason for a supporting card: "Equipment for Cloud", "A Dwarf for Dáin", "Makes Treasure".
export function pickReason(pick, loved, commander) {
  if (!pick) return '';
  const lshort = shortName(loved?.name);
  const cshort = shortName(commander?.name, { commander: true });
  const pIs = isWords(pick), pCares = caresAbout(pick);
  const lCares = caresAbout(loved).filter(w => w !== 'attack');
  const w1 = lCares.find(w => pIs.includes(w));
  if (w1) return `${cap(aWord(w1))} for ${lshort}`;
  const w2 = pCares.find(w => w !== 'attack' && isWords(loved).includes(w));
  // A blink card doesn't "reward" blinking: it does the blinking, and the loved card's "enters" effect is the prize.
  if (w2 === 'blink') return `Blinks ${lshort} to use its "enters" effect again`;
  if (w2 === 'graveyard') return `Uses your graveyard, like ${lshort}`;
  // "Rewards" only for a trigger on each sacrifice (Korvold, Carmen); a card that just sacrifices one does not.
  if (w2 === 'sacrifice') return /\bwhenever (?:you|a player) sacrifices?\b/i.test(text(pick)) ? `Triggers each time you sacrifice ${lshort}` : `Sacrifices permanents, as ${lshort} does`;
  if (w2) return `Rewards ${TIE_WORDS[w2].label} like ${lshort}`;
  const w4 = pIs.find(w => !TYPES[w] && w !== 'artifact' && isWords(loved).includes(w));
  if (w4) return `${cap(aWord(w4))}, like ${lshort}`;
  const w3 = caresAbout(commander).find(w => w !== 'attack' && pIs.includes(w));
  if (w3) return `${cap(aWord(w3))} for ${cshort}`;
  const does = doesWhat(pick)[0];
  if (does) return cap(does.phrase);
  const role = ROLE_WORDS.find(([r]) => rolesOf(pick).has(r));
  return role ? role[1] : '';
}
const ROLE_WORDS = [['Removal', 'Removes a threat'], ['Board wipes', 'Wipes the board'], ['Counterspells', 'Counters a spell'],
  ['Card draw', 'Draws cards'], ['Tutors', 'Finds a card'], ['Ramp', 'Ramp']];

// Lesser-played links only (under 15% of the commander's decks), least played first, then the strongest link.
export const PICK_MAX_SHARE = 0.15;
export function lesserPicks(picks, limit = MAX_PICKS) {
  return picks.filter(p => p.share < PICK_MAX_SHARE).sort((a, b) => a.share - b.share || b.lift - a.lift || a.name.localeCompare(b.name)).slice(0, limit);
}

const COLOUR_NAMES = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
// "blue and black"
export function colourWords(list) {
  const w = (list || []).map(c => COLOUR_NAMES[c] || c);
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : (w[0] || 'colourless');
}

// Picks for every loved card at once, each card shown under one loved card only: the one it is
// played with most often (highest lift). lists: [{ name, picks }] in display order.
export function shareOut(lists) {
  const best = new Map();
  for (const { name, picks } of lists) {
    for (const p of picks) {
      const k = p.name.toLowerCase();
      if (!best.has(k) || p.lift > best.get(k).lift) best.set(k, { lift: p.lift, owner: name });
    }
  }
  return lists.map(({ name, picks }) => ({ name, picks: picks.filter(p => best.get(p.name.toLowerCase()).owner === name) }));
}

// The share line: "In 31% of Dáin Equipment decks" or "Not in EDHREC's Dáin decks: a surprise pick."
export function shareLine(stat, where, commanderShort) {
  if (stat && stat.of > 0) return `In ${pctText(stat.decks / stat.of)} of ${where} decks`;
  return `Not among EDHREC's listed cards for ${commanderShort}: a surprise pick`;
}

// One plain line on why a loved card fits, from data only.
// avgCards: [{card, qty}] of the average deck being looked at (the direction's, or all decks').
export function whyLine(loved, commander, { commanderShort, dirLabel, avgCards = [] } = {}) {
  if (!loved || !commander) return '';
  const short = commanderShort || shortName(commander.name, { commander: true });
  const cCares = caresAbout(commander);
  const lCares = caresAbout(loved);
  const lIs = isWords(loved);
  // 1. It is the thing the commander counts.
  const isIt = cCares.find(w => w !== 'attack' && lIs.includes(w));
  if (isIt) return `It's ${aWord(isIt)}, which ${short} cares about.`;
  // 2. It cares about something the average deck has plenty of.
  const deck = dirLabel ? `the average ${dirLabel} deck` : 'the average deck';
  for (const w of lCares) {
    if (w === 'attack') continue;
    const n = avgCards.reduce((k, e) => k + (e.card && e.card.name !== loved.name && TIE_WORDS[w].has(e.card) ? (e.qty || 1) : 0), 0);
    if (n >= 3) return `Cares about ${TIE_WORDS[w].label}: ${deck} has ${n} ${TIE_WORDS[w].noun}.`;
  }
  // 3. It is something the commander's deck runs a lot of.
  for (const w of lIs) {
    const n = avgCards.reduce((k, e) => k + (e.card && e.card.name !== loved.name && TIE_WORDS[w].has(e.card) ? (e.qty || 1) : 0), 0);
    if (n >= 3) return `${deck[0].toUpperCase()}${deck.slice(1)} already runs ${n} ${TIE_WORDS[w].noun} like it.`;
  }
  // 4. Both care about the same thing.
  const shared = lCares.find(w => cCares.includes(w));
  if (shared) return `Like ${short}, it cares about ${TIE_WORDS[shared].label}.`;
  const main = cCares.find(w => w !== 'attack');
  if (lCares.length) return `It cares about ${TIE_WORDS[lCares[0]].label}${main ? `; ${short} cares about ${TIE_WORDS[main].label}` : ''}.`;
  return `The app can't read a link to ${short} from the rules text alone; the lists below show what EDHREC players pair it with.`;
}

// Cards EDHREC players run with the loved card (lift) that also fit this commander (synergy).
// The commander's list only holds cards in its colours, so the join is also the colour filter.
// Strong links only; the least played of them first, so the surprising ones lead.
export function playedWithBoth(lovedPlayed, commanderCards, { exclude = [], limit = MAX_PICKS } = {}) {
  const mine = new Map((commanderCards || []).map(c => [String(c.name).toLowerCase(), c]));
  const skip = new Set(exclude.map(n => String(n).toLowerCase()));
  const out = [];
  for (const p of lovedPlayed || []) {
    const k = String(p.name).toLowerCase();
    const c = mine.get(k);
    if (!c || skip.has(k)) continue;
    if (!(p.lift >= STRONG.minLift) || !(c.synergy >= STRONG.minSynergy)) continue;
    out.push({ name: c.name, lift: p.lift, decks: c.decks, of: c.of, share: c.of > 0 ? c.decks / c.of : 0, synergy: c.synergy });
    skip.add(k);
  }
  return out.sort((a, b) => a.share - b.share || b.lift - a.lift || a.name.localeCompare(b.name)).slice(0, limit);
}

// "Played with Craterclaw 3.1× as often as usual"
export function liftLine(lift, lovedShort) {
  const x = lift >= 10 ? Math.round(lift) : Math.round(lift * 10) / 10;
  return `Played with ${lovedShort} ${x}× as often as usual`;
}

// The combos (from /api/combos) that use this card, best first: complete ones, then one card away.
export function combosFor(name, combos, limit = 3) {
  const k = String(name).toLowerCase();
  const uses = (c) => (c.cards || []).some(n => String(n).toLowerCase() === k);
  return [...(combos?.included || []).filter(uses).map(c => ({ ...c, complete: true })),
    ...(combos?.almost || []).filter(uses).map(c => ({ ...c, complete: false }))].slice(0, limit);
}

// One line per pair of loved cards that share something. played: Map lowercase name -> played list.
export function pairLinks(cards, { combos = null, played = new Map(), inColour = null } = {}) {
  const out = [];
  const short = (c) => shortName(c.name);
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i], b = cards[j];
      const why = [];
      const both = caresAbout(a).filter(w => caresAbout(b).includes(w));
      if (both.length) why.push(`Both care about ${TIE_WORDS[both[0]].label}`);
      for (const [x, y] of [[a, b], [b, a]]) {
        const w = caresAbout(x).find(w => !both.includes(w) && isWords(y).includes(w));
        if (w) why.push(`${short(x)} wants ${TIE_WORDS[w].label}, and ${short(y)} is ${TYPES[w] || TIE_WORDS[w].a || w === 'artifact' || w === 'vehicle' ? aWord(w) : 'one'}`);
      }
      const ka = a.name.toLowerCase(), kb = b.name.toLowerCase();
      const combo = [...(combos?.included || []), ...(combos?.almost || [])]
        .find(c => { const s = (c.cards || []).map(n => String(n).toLowerCase()); return s.includes(ka) && s.includes(kb); });
      if (combo) why.push(`${combo.missing?.length ? 'One card from a combo' : 'Combo'}: ${combo.results?.[0] || 'see Commander Spellbook'}`);
      const lift = Math.max(...[[ka, kb], [kb, ka]].map(([x, y]) => (played.get(x) || []).find(p => String(p.name).toLowerCase() === y)?.lift || 0));
      if (lift >= STRONG.minLift) why.push(`Often played together on EDHREC (${Math.round(lift * 10) / 10}×)`);
      // Otherwise: a card players often run with both of them.
      if (!why.length) {
        const pb = new Map((played.get(kb) || []).filter(p => p.lift >= STRONG.minLift).map(p => [String(p.name).toLowerCase(), p]));
        const common = (played.get(ka) || []).filter(p => p.lift >= STRONG.minLift && pb.has(String(p.name).toLowerCase()) && ![ka, kb].includes(String(p.name).toLowerCase()) && (!inColour || inColour(p.name)))
          .sort((x, y) => Math.min(y.lift, pb.get(String(y.name).toLowerCase()).lift) - Math.min(x.lift, pb.get(String(x.name).toLowerCase()).lift))[0];
        if (common) why.push(`Players often run both with ${common.name}`);
      }
      if (why.length) out.push({ a: a.name, b: b.name, why });
    }
  }
  return out;
}
