// Shared deck logic. Runs in the browser and in Node tests (no dependencies).

export const TYPE_ORDER = [
  'Land', 'Creature', 'Instant', 'Sorcery', 'Artifact',
  'Enchantment', 'Planeswalker', 'Battle', 'Other',
];

export const ROLE_ORDER = ['Ramp', 'Card draw', 'Removal', 'Board wipes', 'Counterspells', 'Tutors'];

export const BRACKETS = ['', 'exhibition', 'core', 'upgraded', 'optimized', 'cedh'];
export const BUDGETS = ['', 'budget', 'expensive'];

// ---------- names, slugs, decklists ----------

export function frontFace(name) {
  return String(name || '').split(' // ')[0].trim();
}

// Same rule EDHREC uses for URLs: "Atraxa, Praetors' Voice" -> "atraxa-praetors-voice",
// "Minsc & Boo, Timeless Heroes" -> "minsc-boo-timeless-heroes" (punctuation never leaves a double dash).
export function slugify(name) {
  return frontFace(name)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/æ/g, 'ae').replace(/œ/g, 'oe')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// "Tymna the Weaver + Thrasios, Triton Hero" (or with a single " / ") is a partner pair.
// "A // B" stays one two-faced card, which is how Scryfall writes those.
export function partnerNames(input) {
  const text = String(input || '').trim();
  if (/edhrec\.com/i.test(text) || text.includes('//')) return [];
  const parts = text.split(/\s*\+\s*|\s+\/\s+/).map(p => p.trim()).filter(Boolean);
  return parts.length === 2 ? parts : [];
}

// Accepts a commander name, a partner pair, or an EDHREC link such as
// https://edhrec.com/commanders/krenko-mob-boss  or  .../average-decks/krenko-mob-boss/core
export function slugFromInput(input) {
  const text = String(input || '').trim();
  const m = text.match(/edhrec\.com\/(?:commanders|average-decks|decks)\/([a-z0-9-]+)/i);
  if (m) return m[1].toLowerCase();
  const pair = partnerNames(text).map(slugify).filter(Boolean);
  // EDHREC files a pair under the two names in alphabetical order.
  if (pair.length === 2) return pair.sort().join('-');
  return slugify(text);
}

// The bracket and budget in an EDHREC link, e.g. .../commanders/dain-of-the-ancient-halls/upgraded/decks
export function filtersFromInput(input) {
  const m = String(input || '').match(/edhrec\.com\/(?:commanders|average-decks|decks)\/[a-z0-9-]+((?:\/[a-z0-9-]+)*)/i);
  const parts = m ? m[1].toLowerCase().split('/').filter(Boolean) : [];
  return {
    bracket: parts.find(p => BRACKETS.includes(p) && p) || '',
    budget: parts.find(p => BUDGETS.includes(p) && p) || '',
  };
}

// Section and category headers from Moxfield, Archidekt, Arena and MTGO exports.
const HEADER_WORDS = 'commanders?|deck|decklist|main|mainboard|sideboard|maybeboard|maybe|considering|companion|tokens?|lands?|creatures?|instants?|sorcer(?:y|ies)|artifacts?|enchantments?|planeswalkers?|battles?|other|about';
const SECTION_HEADERS = new RegExp(`^(?:${HEADER_WORDS})\\s*:?\\s*(?:\\(\\d+\\))?$`, 'i');
// Forge writes its sections in brackets: "[Main]". Any bracketed line is a header, never a card
// ("Conspiracy" with no brackets is a real card and stays one).
const FORGE_HEADER = /^\[([A-Za-z ]+)\]$/;
const SIDE_HEADER = /^\[?(?:sideboard|maybeboard|maybe|considering|companion)\]?\s*:?\s*(?:\(\d+\))?$/i;
const CMDR_HEADER = /^\[?commanders?\]?\s*:?\s*(?:\(\d+\))?$/i;
// A custom Archidekt category such as "Ramp (10)": no quantity in front, a count at the end.
const COUNTED_HEADER = /^\D.*\(\d+\)$/;
// Forge deck files keep "Name=My deck" style lines under [metadata].
const KEY_VALUE = /^[A-Za-z][A-Za-z ]{0,20}=/;

function isHeader(line) {
  return SECTION_HEADERS.test(line) || FORGE_HEADER.test(line) || COUNTED_HEADER.test(line);
}

// One line -> { qty, name }, or null for anything that is not a card.
// Reads "1 Sol Ring", "1x Sol Ring", "Sol Ring", "Sol Ring x2", "1 Sol Ring (CMM) 410 *F*", "1 Sol Ring [CMM]",
// Archidekt "1x Sol Ring (c21) 263 *F* [Ramp] ^Have,#37d67a^", Forge "1 Sol Ring|CMM|1" (foil: "Sol Ring+|CMM|1")
// and "SB: 1 Sol Ring".
function parseLine(raw) {
  let line = String(raw || '').trim().replace(/^SB:\s*/i, '');
  if (!line || line.startsWith('//') || line.startsWith('#')) return null;
  if (isHeader(line) || KEY_VALUE.test(line)) return null;
  let qty = 1;
  const q = line.match(/^(\d+)\s*x?\s+(.*)$/i);
  // A huge leading number is part of a name ("1996 World Champion"), not a quantity.
  if (q && Number(q[1]) <= 250) { qty = parseInt(q[1], 10); line = q[2]; }
  line = line.replace(/\|.*$/, '').replace(/(\S)\+$/, '$1');   // Forge: |SET|art number, and a "+" after the name on foils
  for (let before = ''; before !== line;) {         // the extras come in any order, so peel until nothing changes
    before = line;
    line = line
      .replace(/\s+\*[A-Z]+\*$/i, '')                         // *F* foil, *E* etched
      .replace(/\s+\^[^^]*\^$/, '')                           // Archidekt ^colour tags^
      .replace(/\s+\[[^\]]*\]$/, '')                          // [SET] or [categories]
      .replace(/\s+\([A-Za-z0-9]{2,6}\)(?:\s+\S{1,12})?$/, '') // (SET) 123, (SLD) 1234★, (PLST) KHM-7
      .replace(/\s+#\S.*$/, '')                               // #tags
      .trim();
  }
  if (!q) {
    const tail = line.match(/^(.*\S)\s+x(\d+)$/i);   // "Sol Ring x2"
    if (tail) { line = tail[1]; qty = parseInt(tail[2], 10); }
  }
  if (!line || qty <= 0) return null;
  return { qty, name: line };
}

// Archidekt's text export has no section headers: each line ends with its categories, first one first, as in
// "[Maybeboard{noDeck}{noPrice},Draw]", "[Sideboard{noDeck}]" or "[Commander{top}]". Returns the section the
// first category puts the card in, or '' when the line has no such tag.
function taggedSection(line) {
  const m = String(line).replace(/\s+\^[^^]*\^\s*$/, '').match(/\[([^\]]*)\]\s*$/);
  if (!m) return '';
  const first = m[1].split(',')[0];
  if (/^commander\b/i.test(first)) return 'commanders';
  if (/^(?:sideboard|maybeboard|considering)\b/i.test(first) || /\{noDeck\}/i.test(first)) return 'side';
  return '';
}

function addEntry(list, e) {
  const found = list.find(x => x.name.toLowerCase() === e.name.toLowerCase());
  if (found) found.qty += e.qty; else list.push({ ...e });
}

// Every card in the text as [{ qty, name }], whatever section it sits in.
export function parseDecklist(text) {
  const out = [];
  let afterAbout = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    // Arena exports start "About" then "Name My Deck": that second line is the deck's name, not a card.
    if (afterAbout && /^name\s/i.test(line)) { afterAbout = false; continue; }
    if (line) afterAbout = /^about$/i.test(line);
    const e = parseLine(raw);
    if (e) addEntry(out, e);
  }
  return out;
}

// The same cards sorted into commander / main / side, each [{ qty, name }], using the section headers
// ("Commander", "Sideboard", "Maybeboard", Forge's "[Main]"), "SB:" lines and Archidekt's per-line tags.
// "side" holds everything that is listed but not in the deck: sideboard, maybeboard, considering.
// - A commander block ends at the first blank line. One that runs on for more than two cards is a list
//   with no blank line after the commander: the first card is the commander, the rest are the deck. When the
//   searched commander is a partner pair (`known`), both of its cards at the top of that block stay commanders.
// - Arena's "Companion" section is outside the 99, so it goes with the sideboard.
// - Type or category headers inside a sideboard ("Sideboard", "Creatures (1)", ...) stay sideboard until a
//   blank line; after a blank line they start the main deck again (Archidekt lists its categories that way).
// - Forge's non-deck sections ([Planes], [Schemes], [Contraptions], ...) are left out altogether.
export function parseDeckSections(text, known = []) {
  const isKnown = new Set((known || []).map(n => String(n).toLowerCase()));
  const out = { commanders: [], main: [], side: [] };
  let section = 'main';
  let block = [];            // cards under the current "Commander" header
  let sideBlank = false;     // a blank line was seen since the sideboard header
  let afterAbout = false;
  const closeCommanders = () => {
    if (block.length > 2) {
      const lead = block[1] && isKnown.size > 1 && isKnown.has(block[0].name.toLowerCase()) && isKnown.has(block[1].name.toLowerCase()) ? 2 : 1;
      for (const e of block.slice(0, lead)) addEntry(out.commanders, e);
      for (const e of block.slice(lead)) addEntry(out.main, e);
    }
    else for (const e of block) addEntry(out.commanders, e);
    block = [];
  };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      if (section === 'commanders' && block.length) { closeCommanders(); section = 'main'; }
      if (section === 'side') sideBlank = true;
      continue;
    }
    if (afterAbout && /^name\s/i.test(line)) { afterAbout = false; continue; }
    afterAbout = /^about$/i.test(line);
    if (SIDE_HEADER.test(line)) { closeCommanders(); section = 'side'; sideBlank = false; continue; }
    if (CMDR_HEADER.test(line)) { closeCommanders(); section = 'commanders'; continue; }
    const forge = line.match(FORGE_HEADER);
    if (forge) { closeCommanders(); section = /^(?:main|deck)$/i.test(forge[1].trim()) ? 'main' : 'skip'; continue; }
    if (isHeader(line)) {
      const deckHeader = /^(?:deck|decklist|main|mainboard)\b/i.test(line);
      if (section === 'side' && !sideBlank && !deckHeader) continue;
      closeCommanders(); section = 'main'; continue;
    }
    const e = parseLine(raw);
    if (!e || section === 'skip') continue;
    const where = /^SB:/i.test(line) ? 'side' : taggedSection(line) || section;
    if (where === 'commanders' && section === 'commanders') block.push(e);
    else addEntry(out[where], e);
  }
  closeCommanders();
  return out;
}

// ---------- types ----------

export function primaryType(typeLine) {
  const front = String(typeLine || '').split(' // ')[0];
  const main = front.split(/\s+[—-]\s+/)[0];
  // Order matters: an "Artifact Creature" is a creature, an "Artifact Land" is a land.
  for (const t of ['Land', 'Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment']) {
    if (new RegExp(`\\b${t}\\b`).test(main)) return t;
  }
  return 'Other';
}

// ---------- roles (best-effort, from rules text) ----------

const NUM = '(?:a|an|one|two|three|four|five|six|seven|x|that many|\\d+)';

function clean(card) {
  let t = String(card.oracle_text || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\u2212/g, '-');
  t = t.replace(/\([^)]*\)/g, ' ');            // drop reminder text
  for (const n of [card.name, frontFace(card.name)]) {
    if (n) t = t.split(n.toLowerCase()).join('this');
  }
  return t;
}

// Split into sentences so "exile target card from a graveyard" can be ruled out.
function clauses(text) {
  return text.split(/[.\n•]/).map(s => s.trim()).filter(Boolean);
}

const RX = {
  manaAbility: /\badd (?:\{[wubrgcsx0-9]\}|one mana|two mana|three mana|x mana|mana of|an amount of|that much mana|\w+ mana)/,
  // "a Forest card" (Nature's Lore, Farseek) is a land too.
  landToBattlefield: /search your library for [^.]*\b(?:lands?|plains|islands?|swamps?|mountains?|forests?)\b[^.]*onto the battlefield|put (?:a|up to \w+) lands? cards? from your hand onto the battlefield|search your library for [^.]*\blands? cards?\b[^.]*put (?:it|them|those cards|one of them|that card) onto the battlefield/,
  extraLand: /play (?:an|two) additional lands?/,
  treasure: /create [^.]*\btreasure tokens?\b|create (?:a|an|one|two|three|x) treasures?/,

  draw: new RegExp(`\\bdraw ${NUM} (?:additional )?cards?\\b|\\bdraw cards\\b|\\bdraws? cards equal\\b|\\bdraw (?:a|an) card for each\\b`),
  // "Target player draws two cards", "each player ... then draws seven cards". Only after "player" or "then": never an opponent's or a controller's draw.
  drawsWho: new RegExp(`(\\w+) draws ${NUM} (?:additional )?cards?\\b`, 'g'),
  // Fact or Fiction, Dig Through Time, Impulse: cards from the top of your library into your hand.
  dig: /(?:look at|reveal) the top (?:\w+ )?cards? of your library(?:[^.]*\.){1,2}[^.]*?\bput (?:one|two|three|four|x|that many|up to \w+)(?: of (?:them|those cards)| pile)? into your hand/,
  // Necropotence.
  setAside: /exile the top card of your library face down\. put that card into your hand/,
  impulse: /exile the top (?:\w+ )?cards? of your library[^.]*\.[^.]*\byou may (?:play|cast)\b|exile the top (?:\w+ )?cards? of your library\. (?:until|during)[^.]*you may (?:play|cast)/,

  targetedKill: /\b(?:destroy|exile) (?:(?:up to )?(?:one|two|three|four|five|x|\d+) )?(?:other |another )?target\b/,
  // "damage equal to its power to up to one target creature" (Thorin, Mountain-king; bite spells) counts too.
  damage: /damage (?:equal to [\w\s'-]{1,40}? )?to (?:any target|any other target|(?:up to \w+ )?(?:other |another )?target (?:[\w\s,-]{0,30})?(?:creature|planeswalker|permanent|battle)s?)/,
  bounce: /return (?:up to \w+ )?(?:other |another )?target (?:[\w\s,-]{0,30})?(?:creature|permanent|artifact|enchantment|planeswalker)s? [^.]*to (?:its|their) (?:owner's|owners'|owner) hands?/,
  shrink: /target (?:[\w\s]{0,30})?creature[^.]{0,40} gets -(?:\d+|x)\/-(?:\d+|x)/,
  fight: /\bfights? (?:up to one )?(?:another )?target\b|\bfight each other\b/,
  edict: /\b(?:target player|target opponent|each opponent) sacrifices (?:a|an|one|two|x|that many)\b/,
  tuck: /put target [^.]*(?:on the bottom|on top|into its owner's library|second from the top)|owner of target [^.]*shuffles it into|shuffles? target [^.]*into (?:its|their) owner's library/,

  // An Aura that turns the creature off: Darksteel Mutation, Song of the Dryads, Imprisoned in the Moon, Pacifism.
  neuter: /enchanted (?:creature|permanent) [^.]*loses all (?:other )?abilities|enchanted (?:creature|permanent) is a colorless [^.]*land|enchanted creature can't attack or block/,
  // Council's Judgment: one permanent goes, picked by vote.
  vote: /\b(?:destroy|exile) each [^.]*most votes/,
  // "Exile target creature you control, then return it" is a blink, not removal.
  ownThing: /\btarget [^.]{0,60}\byou (?:control|own)\b/,
  comesBack: /^return (?:that card|that permanent|it|them|those cards|the exiled cards?) to the battlefield/,
  sacAll: /\bsacrifices all (?:creatures|permanents|nonland permanents) they control\b/,
  wipe: /\b(?:destroy|exile) (?:all|each)\b|\ball (?:other )?(?:non\w+ )?creatures get -|\beach (?:other )?creature (?:you don't control )?gets -|damage to each (?:other )?(?:non\w+ )?creature|\breturn all (?:other )?(?:nonland )?(?:creatures|permanents)|\beach player sacrifices (?:a|all|x|that many|\w+)\b|\beach opponent sacrifices all\b/,

  // Decree of Annihilation: "exile all artifacts, creatures, and lands from the battlefield, all cards from all graveyards".
  // Naming the battlefield makes it a wipe even though the sentence goes on to a graveyard.
  offBattlefield: /\b(?:destroy|exile) all [^.]*\b(?:creatures|permanents)\b[^.]*\bfrom the battlefield\b/,
  // Only lands go (Armageddon, Ruination, Boil, Keldon Firebombers): that is land destruction, not a board wipe.
  // "Destroy all lands or all creatures" (Catastrophe) and "all creatures and lands" (Devastation) still count.
  landsOnly: /\b(?:destroy|exile) all (?:nonbasic |basic |snow )?(?:lands|islands|plains|swamps|mountains|forests)\b(?![^.]*\b(?:creatures?|artifacts?|enchantments?|planeswalkers?|permanents?)\b)|\beach player sacrifices (?:\w+ ){1,2}(?:nonbasic |basic )?lands?\b/,

  counter: /\bcounter (?:target|up to one target|that spell|that ability|it unless|all)\b|\bcounter target\b/,
  tutorSearch: /search your library (?:and\/or (?:your )?graveyard )?for ([^.]*?)\bcards?\b/g,
};

export function rolesOf(card) {
  const roles = new Set();
  if (!card || !card.oracle_text) return roles;
  const type = card.primary_type || primaryType(card.type_line);
  const text = clean(card);
  const parts = clauses(text);
  const any = (rx) => parts.some(p => rx.test(p) && !/graveyard/.test(p));
  const neuter = RX.neuter.test(text);

  // Ramp (lands are your mana base, not ramp). A spell with a land on its back (Valakut Awakening // Valakut Stoneforge)
  // is not ramp for the land's own "{T}: Add {R}", and neither is an Aura that turns a permanent into a land.
  let rampText = text;
  if (/\/\/.*\bLand\b/.test(card.type_line || '')) {
    const lines = text.split('\n');
    const back = lines.findIndex(l => /\bthis land\b|\benters tapped\b/.test(l));
    if (back >= 0) rampText = lines.slice(0, back).join('\n');
  }
  if (type !== 'Land' && !neuter && (RX.manaAbility.test(rampText) || RX.landToBattlefield.test(rampText) || RX.extraLand.test(rampText)
    // Treasure that cannot be sacrificed makes no mana (Quark, Humble Proprietor: "You can't sacrifice Treasure tokens.").
    || (RX.treasure.test(rampText) && !/\byou can't sacrifice treasure\b/i.test(rampText)))) {
    roles.add('Ramp');
  }

  const drawsWho = [...text.matchAll(RX.drawsWho)].some(m => /^(?:player|then)$/.test(m[1]));
  // A draw that costs a second copy of a legendary card (Key to the Side-Door: "Discard a legendary card with the
  // same name as a legendary permanent you control: Draw two cards") never happens in a singleton deck.
  const drawText = text.split('\n').filter(l => !/\bDiscard a legendary card with the same name as\b/i.test(l)).join('\n');
  if (RX.draw.test(drawText) || drawsWho || RX.impulse.test(text) || RX.dig.test(text) || RX.setAside.test(text)) roles.add('Card draw');

  // Not removal: your own permanent, or one that comes straight back (Flickerwisp). Oblivion Ring's "when this leaves" still counts.
  const kill = (rx) => parts.some((p, i) => rx.test(p) && !/graveyard/.test(p) && !RX.ownThing.test(p) && !/\bthen return\b/.test(p) && !RX.comesBack.test(parts[i + 1] || ''));
  if (kill(RX.targetedKill) || any(RX.damage) || kill(RX.bounce) || any(RX.shrink) || any(RX.fight) || any(RX.edict) || any(RX.tuck) || neuter || any(RX.vote)) {
    roles.add('Removal');
  }

  if (parts.some(p => (RX.wipe.test(p) && !/graveyard|most votes/.test(p) && !RX.landsOnly.test(p)) || RX.offBattlefield.test(p)) || parts.some(p => RX.sacAll.test(p))) roles.add('Board wipes');
  // Overload turns "target" into "each": Cyclonic Rift, Vandalblast.
  if (roles.has('Removal') && /\boverload \{/.test(text)) roles.add('Board wipes');

  if (RX.counter.test(text)) roles.add('Counterspells');

  for (const m of text.matchAll(RX.tutorSearch)) {
    if (!/\bland\b|\blands\b|\bforest|\bisland|\bswamp|\bmountain|\bplains/.test(m[1])) { roles.add('Tutors'); break; }
  }

  return roles;
}

// ---------- deck summary ----------

// entries: [{qty, name}], cards: Map(lowercase name -> card info from /api/cards)
export function lookup(cards, name) {
  return cards.get(name.toLowerCase()) || cards.get(frontFace(name).toLowerCase()) || null;
}

// commanders: one name, or a list of names. Each one found in the list is left out of the 99, once.
// EDHREC names a partner pair "A // B", so both halves of such a name count.
export function summarize(entries, cards, commanders = '') {
  const cmdrs = new Set((Array.isArray(commanders) ? commanders : [commanders])
    .flatMap(n => String(n || '').split(' // ')).map(n => n.trim().toLowerCase()).filter(Boolean));
  const types = Object.fromEntries(TYPE_ORDER.map(t => [t, 0]));
  const roles = Object.fromEntries(ROLE_ORDER.map(r => [r, 0]));
  const lists = {};               // category -> [{qty, name}]
  const add = (cat, qty, name) => { (lists[cat] ||= []).push({ qty, name }); };
  const curve = [0, 0, 0, 0, 0, 0, 0, 0]; // 0..6, 7+
  let total = 0, basics = 0, cmcSum = 0, cmcCount = 0;
  const unknown = [];

  for (const entry of entries) {
    const { name } = entry;
    let { qty } = entry;
    const card = lookup(cards, name);
    const key = frontFace(name).toLowerCase();
    if (cmdrs.has(key)) {
      cmdrs.delete(key);
      qty -= 1;                      // the commander itself isn't part of the 99
      if (qty <= 0) continue;
    }
    total += qty;
    if (!card) { unknown.push(name); types.Other += qty; add('Other', qty, name); continue; }
    const type = card.primary_type || primaryType(card.type_line);
    types[type] += qty; add(type, qty, card.name);
    if (type === 'Land') {
      if (/\bBasic\b/.test(card.type_line)) basics += qty;
    } else {
      const cmc = Math.round(Number(card.cmc) || 0);
      curve[Math.min(cmc, 7)] += qty;
      cmcSum += cmc * qty; cmcCount += qty;
    }
    for (const r of rolesOf(card)) { roles[r] += qty; add(r, qty, card.name); }
  }

  return {
    total, types, roles, lists, curve, unknown,
    basics, nonbasics: types.Land - basics,
    spells: total - types.Land,       // every non-land card, unknown ones included
    avgCmc: cmcCount ? cmcSum / cmcCount : 0,
  };
}
