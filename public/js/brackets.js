// Commander Brackets: the official WotC power-level system for Commander, as data.
// Runs in the browser and in Node tests (no dependencies).
//
// Source (re-check it when Wizards posts a bracket update; next check-ins 8 Mar, 21 Jun, 4 Oct, 13 Dec 2027):
//   https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
// 14 Dec 2026 changes: new names (Battlecruiser, Clash, High-Power, Unlimited), Game Changers sorted into
// five categories, 10 added and 4 removed, Bracket 3 allows no fast-mana Game Changers and no two-card
// combos at all, Bracket 4 allows up to 6 Game Changers (3 of them fast mana) but no mass land denial,
// and Bracket 5 is "no limits" (cEDH and other all-out decks).
// The same rules are in the project's card database (mtg-data/brackets.json); tools/build-card-data.mjs
// warns when Scryfall's Game Changer flags stop matching the list below.

import { frontFace } from './classify.js';

export const RULES_CHECKED = '2026-12-17';
export const RULES_VERSION = 'Commander Brackets beta, 14 Dec 2026 update';

// The ids stay EDHREC's page names (EDHREC still files decks under them); the names are the official ones.
// limits.gameChangers: how many Game Changers a deck may run (Infinity = any number).
// limits.fastMana:     how many of those may be from the Permanent Fast Mana category.
// limits.extraTurns:   'one' (no intent to take more than one extra turn: at most one extra-turn card) | 'any'
// limits.massLandDenial / limits.twoCardCombos: 'none' | 'any'
// minTurns: about how many turns of setup before anyone loses (Wizards says "around").
export const BRACKETS = [
  {
    id: 'exhibition', number: 1, name: 'Exhibition', minTurns: 9,
    summary: 'Theme first: flavor, novelty and fun over power. Format rules can flex if the table agrees.',
    limits: { gameChangers: 0, fastMana: 0, massLandDenial: 'none', extraTurns: 'one', twoCardCombos: 'none' },
  },
  {
    id: 'core', number: 2, name: 'Battlecruiser', minTurns: 8,
    summary: 'Traditional, longer games. Low early pressure, a focused plan, and wins built up on the board.',
    limits: { gameChangers: 0, fastMana: 0, massLandDenial: 'none', extraTurns: 'one', twoCardCombos: 'none' },
  },
  {
    id: 'upgraded', number: 3, name: 'Clash', minTurns: 7,
    summary: 'Upgraded decks with a lot more disruption, consistency and power. No fast-mana Game Changers and no two-card combos.',
    limits: { gameChangers: 3, fastMana: 0, massLandDenial: 'none', extraTurns: 'one', twoCardCombos: 'none' },
  },
  {
    id: 'optimized', number: 4, name: 'High-Power', minTurns: 5,
    summary: 'Explosive, well-tuned decks. Combos and extra turns are allowed; mass land denial is not.',
    limits: { gameChangers: 6, fastMana: 3, massLandDenial: 'none', extraTurns: 'any', twoCardCombos: 'any' },
  },
  {
    id: 'cedh', number: 5, name: 'Unlimited', minTurns: 0,
    summary: 'No limits: the strongest decks you can build, cEDH included. Games can end on any turn.',
    limits: { gameChangers: Infinity, fastMana: Infinity, massLandDenial: 'any', extraTurns: 'any', twoCardCombos: 'any' },
  },
];

export const bracketById = (id) => BRACKETS.find(b => b.id === id) || null;
export const bracketByNumber = (n) => BRACKETS.find(b => b.number === n) || null;

// The official Game Changers list (59 cards, 14 Dec 2026), by Wizards' own categories.
// Scryfall also marks these with `game_changer: true`; when a card carries that flag we trust it,
// so the app stays right if the list changes before this file does.
export const GAME_CHANGER_CATEGORIES = {
  'Disruption': [
    'Aura Shards', 'Braids, Cabal Minion', 'Cyclonic Rift', 'Drannith Magistrate', 'Farewell', 'Fierce Guardianship',
    'Force of Will', 'Glacial Chasm', 'Grand Arbiter Augustin IV', 'Humility', 'Narset, Parter of Veils', 'Notion Thief',
    'Opposition Agent', 'Orcish Bowmasters', "Teferi's Protection", 'Tergrid, God of Fright', 'The Tabernacle at Pendrell Vale',
  ],
  'Tutors': [
    'Crop Rotation', 'Demonic Consultation', 'Demonic Tutor', 'Enlightened Tutor', 'Entomb', 'Gamble', 'Gifts Ungiven',
    'Imperial Seal', 'Intuition', 'Mystical Tutor', 'Natural Order', 'Survival of the Fittest', 'Tainted Pact',
    'Vampiric Tutor', 'Worldly Tutor',
  ],
  'Resource Advantage': [
    "Bolas's Citadel", 'Field of the Dead', 'Griselbrand', "Jeska's Will", 'Mana Drain', 'Necropotence', 'Rhystic Study',
    'Seedborn Muse', 'Smothering Tithe', 'Sylvan Primordial', 'The One Ring',
  ],
  'Permanent Fast Mana': [
    'Ancient Tomb', 'Chrome Mox', "Gaea's Cradle", 'Gemstone Caverns', 'Grim Monolith', "Lion's Eye Diamond", 'Mana Vault',
    "Mishra's Workshop", 'Mox Amber', 'Mox Diamond', 'Mox Opal', "Serra's Sanctum",
  ],
  'Combo Pieces': ['Ad Nauseam', 'Displacer Kitten', "Thassa's Oracle", 'Underworld Breach'],
};
export const GAME_CHANGERS = Object.values(GAME_CHANGER_CATEGORIES).flat().sort();
export const FAST_MANA = GAME_CHANGER_CATEGORIES['Permanent Fast Mana'];

const norm = (name) => frontFace(name).toLowerCase().replace(/[‘’]/g, "'");
const GC_SET = new Set(GAME_CHANGERS.map(norm));
const FAST_SET = new Set(FAST_MANA.map(norm));
const CATEGORY = new Map(Object.entries(GAME_CHANGER_CATEGORIES).flatMap(([cat, list]) => list.map(n => [norm(n), cat])));

// card: a card from /api/cards, or just a name string.
export function isGameChanger(card) {
  if (!card) return false;
  if (typeof card === 'string') return GC_SET.has(norm(card));
  if (typeof card.game_changer === 'boolean') return card.game_changer;
  return GC_SET.has(norm(card.name));
}

// A Game Changer from the Permanent Fast Mana category (none in Brackets 1 to 3, up to 3 in Bracket 4).
export function isFastMana(card) {
  const name = typeof card === 'string' ? card : card?.name;
  return !!name && isGameChanger(card) && FAST_SET.has(norm(name));
}

// Wizards' category for a Game Changer ('Tutors', 'Permanent Fast Mana', ...), or null.
export const gameChangerCategory = (name) => CATEGORY.get(norm(name)) || null;

// ---------- bracket signals from rules text ----------

function text(card) {
  let t = String(card?.oracle_text || '').toLowerCase().replace(/[‘’]/g, "'");
  t = t.replace(/\([^)]*\)/g, ' ');   // drop reminder text
  return t;
}

const EXTRA_TURN = /\btakes? (?:an|one|two|x|that many) extra turns?\b/;

// Mass land denial, as WotC describes it: cards that destroy, exile or bounce lands en masse,
// keep them tapped, or change what mana they make, without replacing them.
const MLD = [
  /\b(?:destroy|exile) all (?:[a-z]+, )*(?:[a-z]+,? and )?(?:nonbasic )?lands\b/,  // Armageddon, Ruination, Jokulhaups
  /\breturn all (?:lands|permanents) to their owners' hands\b/,                   // Sunder, Upheaval
  /\beach player sacrifices (?:all|x|two|three|four|five|six|seven|half|\d+)[^.]*\blands?\b/, // Wildfire, Tectonic Break
  /\bchooses from the lands they control[^.]*then sacrifices the rest\b/,          // Global Ruin, Cataclysm-style
  /\b(?:nonbasic )?lands don't untap during their controllers' untap steps\b/,     // Back to Basics, Rising Waters
  /\bcan't untap more than (?:one|two) (?:lands?|permanents?)\b/,                  // Winter Orb, Static Orb
  /\bnonbasic lands are (?:plains|islands|swamps|mountains|forests)\b/,            // Blood Moon, Harbinger of the Seas
];

export function bracketFlags(card) {
  const t = text(card);
  return {
    gameChanger: isGameChanger(card),
    fastMana: isFastMana(card),
    extraTurns: EXTRA_TURN.test(t),
    massLandDenial: MLD.some(rx => rx.test(t)),
  };
}

// Wizards' test for extra turns: "Do you intend to take more than one additional turn?" Their own
// rule of thumb is more than one extra-turn card in the deck, so from this many it counts as more.
export const MANY_EXTRA_TURNS = 2;

// The two-card combos inside a set of cards: pairs where both cards are there.
// Each card from /api/cards carries `combo2`, the cards it makes a two-card combo with (Commander Spellbook).
// cards: [{ name, combo2 }]. Returns [{ name: 'A + B', cards: ['A', 'B'] }], each pair once.
export function twoCardCombos(cards) {
  const byKey = new Map();
  for (const c of cards) if (c?.name) for (const k of [norm(c.name), norm(frontFace(c.name))]) byKey.set(k, c);
  const out = [], seen = new Set();
  for (const c of cards) {
    for (const partner of c?.combo2 || []) {
      const p = byKey.get(norm(partner));
      if (!p || p === c) continue;
      const pair = [c.name, p.name].sort();
      const id = pair.join('|');
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ name: pair.join(' + '), cards: pair });
    }
  }
  return out;
}

// entries: [{qty, name}], cards: Map(lowercase name -> card), lookup: (cards, name) -> card
// The commander counts here (unlike in the 99), because a Game Changer commander still counts,
// and a commander can be half of a two-card combo.
export function bracketSignals(entries, cards, lookup) {
  const lists = { 'Game Changers': [], 'Fast mana': [], 'Two-card combos': [], 'Extra turns': [], 'Mass land denial': [] };
  const seen = new Set();
  const found = [];
  for (const { qty, name } of entries) {
    const card = lookup(cards, name) || { name };
    const key = norm(card.name || name);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(card);
    const f = bracketFlags(card);
    const item = { qty, name: card.name || name };
    if (f.gameChanger) lists['Game Changers'].push(item);
    if (f.fastMana) lists['Fast mana'].push(item);
    if (f.extraTurns) lists['Extra turns'].push(item);
    if (f.massLandDenial) lists['Mass land denial'].push(item);
  }
  for (const combo of twoCardCombos(found)) lists['Two-card combos'].push({ qty: 1, name: combo.name });
  const count = (k) => lists[k].reduce((s, x) => s + x.qty, 0);
  const counts = {
    gameChangers: count('Game Changers'),
    fastMana: count('Fast mana'),
    twoCardCombos: count('Two-card combos'),
    extraTurns: count('Extra turns'),
    massLandDenial: count('Mass land denial'),
  };
  return { lists, counts, floor: bracketFloor(counts) };
}

// The lowest bracket the card limits allow. This is a floor, not a placement: it can't see intent
// or how fast the deck really is, so a deck can belong higher (Bracket 1 against 2 is all intent).
export function bracketFloor({ gameChangers = 0, fastMana = 0, twoCardCombos = 0, extraTurns = 0, massLandDenial = 0 } = {}) {
  let floor = 1;
  const reasons = [];
  // list: the bracketSignals() list that holds the cards behind the reason, so the page can name them.
  const raise = (n, why, list) => { if (n > floor) floor = n; reasons.push({ bracket: n, why, list }); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  if (gameChangers > 6) raise(5, `${gameChangers} Game Changers (Bracket 4 allows up to 6)`, 'Game Changers');
  else if (gameChangers > 3) raise(4, `${gameChangers} Game Changers (Bracket 3 allows up to 3)`, 'Game Changers');
  else if (gameChangers > 0) raise(3, `${plural(gameChangers, 'Game Changer', 'Game Changers')} (Brackets 1 and 2 allow none)`, 'Game Changers');
  if (fastMana > 3) raise(5, `${fastMana} fast-mana Game Changers (Bracket 4 allows up to 3)`, 'Fast mana');
  else if (fastMana > 0) raise(4, `${plural(fastMana, 'fast-mana Game Changer', 'fast-mana Game Changers')} (Brackets 1 to 3 allow none)`, 'Fast mana');
  if (twoCardCombos > 0) raise(4, `${plural(twoCardCombos, 'two-card combo', 'two-card combos')} (Brackets 1 to 3 allow none)`, 'Two-card combos');
  if (extraTurns >= MANY_EXTRA_TURNS) raise(4, `${extraTurns} extra-turn cards (Brackets 1 to 3: no more than one extra turn)`, 'Extra turns');
  if (massLandDenial > 0) raise(5, `mass land denial (only Bracket 5 allows it)`, 'Mass land denial');
  return { bracket: floor, reasons };
}
