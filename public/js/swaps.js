// What to cut, what to add: the logic only (no page code), so Node can test it.
// It reads the two summaries the page already has (the average deck and the pasted deck) and offers
//   adds  that close the rows where the pasted deck is 2 or more cards short of the average, and
//   cuts  that make room for them, taken from the rows where the deck sits above the average.
// Swaps are worked out one pair at a time (one add and its cut). After each pair every row is counted
// again, and a pair that would open a new gap of 2 or more anywhere, or deepen one, is dropped.
// Every suggestion carries the row it answers, with both numbers. How many decks play a card only
// decides which card comes first inside a row; it is never the reason.
import { TYPE_ORDER, ROLE_ORDER, frontFace, lookup, rolesOf, primaryType } from './classify.js';
import { bracketFlags, bracketFloor } from './brackets.js';

export const GAP = 2;            // a row counts as short or over from this many cards
export const HEAVY_MV = 0.25;    // average mana value this far above the average deck's reads as a heavy curve
export const MAX_ROWS = 8;       // suggestions shown per list
export const SMALL_SAMPLE = 30;  // under this many decks EDHREC's numbers are rough
export const TIE_SAMPLE = 100;   // from this many decks, a card EDHREC does not list counts as not tied to the commander
export const STAPLE = 0.5;       // a card this share of all decks in the colours run is never offered as a cut
export const LEAN_SYNERGY = 0.5;  // a card this tied to the commander (EDHREC synergy) is never offered as a cut
export const LEAN_SHARE = 0.7;    // nor one this share of the commander's own decks run
export const LATE = 6;           // a role card at this mana value or more is said to come late, and waits behind cheaper ones

// The rows as the breakdown table names them, and how one card of a row reads inside a sentence.
export const LABELS = {
  Ramp: 'Ramp', 'Card draw': 'Card draw', Removal: 'Removal', 'Board wipes': 'Board wipes',
  Counterspells: 'Counterspells', Tutors: 'Tutors',
  Land: 'Lands', Creature: 'Creatures', Instant: 'Instants', Sorcery: 'Sorceries', Artifact: 'Artifacts',
  Enchantment: 'Enchantments', Planeswalker: 'Planeswalkers', Battle: 'Battles',
};
const ONE = {
  Ramp: 'ramp', 'Card draw': 'card draw', Removal: 'removal', 'Board wipes': 'a board wipe',
  Counterspells: 'a counterspell', Tutors: 'a tutor',
  Land: 'a land', Creature: 'a creature', Instant: 'an instant', Sorcery: 'a sorcery', Artifact: 'an artifact',
  Enchantment: 'an enchantment', Planeswalker: 'a planeswalker', Battle: 'a battle',
};
const TYPES = TYPE_ORDER.filter(t => t !== 'Other');
const ROWS = [...ROLE_ORDER, ...TYPES];

// One key per card: front face, no accents, lower case ("Dáin" and "Dain" are the same card).
// A line about the card itself ("Bombur doesn't untap …", "This creature …"), not one it does to another card
// (Claustrophobia: "Enchanted creature doesn't untap …").
const selfLine = (c, line) => {
  const name = frontFace(String(c.name || c.card?.name || ''));
  const heads = [name, name.split(',')[0], 'This ', 'It '].filter(Boolean);
  return heads.some(h => line.startsWith(h));
};
export const swapKey = (name) => frontFace(String(name || '')).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const key = swapKey;
const pct = (x) => (x < 0.005 ? 'under 1%' : `${Math.round(x * 100)}%`);
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const num = (n) => Number(n).toLocaleString('en-US');
const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

// Every row of the comparison: { key, kind: 'role' | 'type', mine, avg, diff }.
export function rowsOf(avg, mine) {
  return ROWS.map(k => {
    const kind = ROLE_ORDER.includes(k) ? 'role' : 'type';
    const a = (kind === 'role' ? avg.roles[k] : avg.types[k]) || 0;
    const m = (kind === 'role' ? mine.roles[k] : mine.types[k]) || 0;
    return { key: k, kind, mine: m, avg: a, diff: m - a };
  });
}

// The rows that differ by GAP or more, biggest first, plus the mana value comparison.
export function findGaps(avg, mine) {
  const rows = rowsOf(avg, mine);
  const big = (a, b) => Math.abs(b.diff) - Math.abs(a.diff);
  return {
    short: rows.filter(r => r.diff <= -GAP).sort(big),
    over: rows.filter(r => r.diff >= GAP).sort(big),
    mv: { mine: mine.avgCmc, avg: avg.avgCmc, heavy: mine.avgCmc - avg.avgCmc >= HEAVY_MV },
  };
}

// "Board wipes: you run 3, the average runs 5."
export function gapLine(row) {
  return `${LABELS[row.key]}: you run ${row.mine}, the average runs ${row.avg}.`;
}

// EDHREC's synergy in steps of 10 points, so a card two decks play cannot outrank a staple by a hair.
// A card that protects the board (hexproof, indestructible, shroud, ward, protection, phasing out). The table has no
// row for protection, so the list's numbers can never show it is spare: it is never offered as a cut.
const PROTECTS = /\b(?:hexproof|indestructible|shroud|ward|protection from|phases? out)\b/i;
const protects = (c) => !c.roles.length && PROTECTS.test(c.card?.oracle_text || '');
// The card's rules text, both faces.
const textOf = (c) => c.card?.oracle_text || (c.card?.card_faces || []).map(f => f.oracle_text || '').join('\n');
// A wipe that touches creatures (Kindred Judgment), not only artifacts and enchantments (Ori, Plate Stacker).
// The card's first ability in its own words: reminder text, bare keyword lines and Equip costs left out.
// Keyword lines ("Flying, haste", "Gift a Treasure") and "This enchantment enters with …" say little on their own.
const DRAWBACK = /\bdoesn't untap\b|\bcan't block\b|\bcan't attack\b|\bsacrifice it\b|\bat the beginning of your upkeep, sacrifice\b/i;
const firstAbility = (c) => {
  const ls = textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n').map(l => l.trim())
    .filter(l => l && /[.:]/.test(l) && !/^Equip(?: \{|—)/.test(l) && !/^(?:This \w+|[^.]{0,40}) enters with\b/.test(l));
  // A drawback ("doesn't untap", Bombur) is not what the card is for: the next line is quoted when there is one.
  // The line that makes it worth having (a trigger, a keyword it grants) before a bare stat or "attach it" line.
  const ok = ls.filter(l => !DRAWBACK.test(l));
  const pick = ok.find(l => /\bWhenever\b/.test(l) && !BARE.test(l)) || ok.find(l => BIG.test(l) && !BARE.test(l)) || ok.find(l => !BARE.test(l)) || ok[0];
  // "As this enchantment enters, choose a creature type." says little alone: the line it powers comes with it
  // (Collective Inferno doubles the chosen type's damage).
  if (pick && /\bchoose a creature type\.$/i.test(pick)) {
    const next = ls[ls.indexOf(pick) + 1];
    if (next) return `${pick} ${next}`;
  }
  if (pick) return pick;
  // Only a drawback: the keyword line that switches it off comes with it, reminder and all (Bombur's Storied).
  const raw = textOf(c).split('\n').map(l => l.trim()).filter(Boolean);
  const at = raw.findIndex(l => DRAWBACK.test(l));
  // The drawback itself is left out of the quote so it never trails off on it (Bombur).
  if (at > 0 && /\(/.test(raw[at - 1])) return raw[at - 1];
  return ls[0] || '';
};
const hitsCreatures = (c) => /\bcreatures?\b/i.test(textOf(c));

// ---------- the deck's plan (a direction) ----------
// What a direction is about, read from a card's type line and rules text. A sentence that destroys or exiles the
// subject ("Destroy target artifact") does not count: that card fights the plan, it does not use it. Reminder
// text in brackets is left out ("Treasure tokens (They're artifacts ...)" does not make a card an artifact card).
export const PLAN_WORDS = {
  equipment: /\b(?:equipment|equip|equipped|attach(?:ed|es)?)\b/i,
  dwarves: /\bdwar(?:f|fs|ves)\b/i,
  tokens: /\btokens?\b/i,
  'go-wide': /\btokens?\b/i,
  treasure: /\btreasures?\b/i,
  artifacts: /\bartifacts?\b/i,
  'extra-combats': /\badditional combat\b/i,
  infect: /\b(?:infect|toxic|poison counters?)\b/i,
  poison: /\b(?:infect|toxic|poison counters?)\b/i,
  toxic: /\b(?:infect|toxic|poison counters?)\b/i,
  proliferate: /\bproliferate\b/i,
  'plus-1-plus-1-counters': /\+1\/\+1 counters?\b/i,
};
// (Legends and Historic are left out on purpose: "Legendary" on a type line says nothing about a plan.)
const TYPE_PLANS = new Set(['artifacts']);
const FIGHTS = /\b(?:destroy|destroys|exile|exiles)\b/i;
export function usesPlan(card, slug, rx = PLAN_WORDS[slug]) {
  if (!rx || !card) return false;
  // A subtype on the type line (Equipment, Dwarf, Treasure) is the plan; the card type Artifact is not, because the
  // table's Artifacts row already counts it. So "Artifacts" is a plan only for cards whose rules text uses artifacts.
  if (!TYPE_PLANS.has(slug) && rx.test(card.type_line || '')) return true;
  return !!planSentence(card, slug, rx);
}
// The first ability of a card's rules text (reminder text left out) with a sentence that uses the plan's subject
// without destroying or exiling it, or ''.
const BIG = /\bWhenever\b|\bsearch your library\b|\bdouble strike\b|\bfirst strike\b|\bflying\b|\bmenace\b|\btrample\b|\bhexproof\b|\bindestructible\b|\blifelink\b|\bhaste\b|\bprotection from\b|\bcreate\b|\bdraw\b/i;
const BARE = /^(?:Equipped creature gets [+-]\d+\/[+-]\d+\.|This spell costs \{\d+\} less to cast\b.*|When [^,]+ enters, attach it to [^.]+\.|Equip(?: \{| —|—).*)$/i;
export function planSentence(card, slug, rx = PLAN_WORDS[slug]) {
  if (!rx || !card) return '';
  const text = (card.oracle_text || (card.card_faces || []).map(f => f.oracle_text || '').join('\n')).replace(/\s*\([^)]*\)/g, '');
  // "This artifact enters with …" is the card talking about itself, not using the plan.
  const uses = (ability) => ability.split(/(?<=[.:])\s+/).some(line => { const l = line.replace(/\bthis (?:artifact|creature|token|permanent)\b/gi, ''); return rx.test(l) && !FIGHTS.test(l); });
  const lines = text.split('\n');
  // The line that makes the card worth having (Gimli's Axe: menace, Embercleave: double strike, Conjurer's Mantle:
  // the Dwarf it finds) before a bare stat line, a cost line or "attach it", among the lines that use the plan.
  // A trigger beats a keyword line (a Sword's combat-damage line before its +2/+2 and protection).
  const worth = (l) => (BIG.test(l) ? 2 : 0) + (/\bWhenever\b/.test(l) ? 1 : 0) - (BARE.test(l.trim()) ? 2 : 0);
  const using = lines.map((l, k) => [l, k]).filter(([l]) => uses(l));
  if (!using.length) return '';
  const i = using.reduce((best, cur) => (worth(cur[0]) > worth(best[0]) ? cur : best))[1];
  // A modal line ("When … , choose one —") carries its modes with it, so a quote never stops at the dash.
  let line = lines[i].trim();
  for (let j = i + 1; /—$/.test(lines[i].trim()) && j < lines.length && /^•/.test(lines[j].trim()); j++) line += ' ' + lines[j].trim();
  return line;
}

const band = (c) => Math.floor(Math.max(0, c.synergy || 0) * 10 + 1e-9);
// Inside one synergy band: a card that answers other players' boards (removal, wipes, counters) first, then the
// card fewer decks play, so the adds lean to what the table won't expect rather than the most-played card.
const INTERACT = ['Removal', 'Board wipes', 'Counterspells'];
const LAND_HELP = /\bsearch your library for [^.]*\blands?\b/i;
// "A deck can have any number of cards named Relentless Rats." / "A deck can have up to seven cards named Seven Dwarves."
const ANY_NUMBER = /\bA deck can have (?:any number|up to ([a-z]+)) (?:of )?cards named\b/i;
const NUMBER_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
// How many copies a deck may run: one, any number, or the number its text names ("up to seven": Seven Dwarves).
const copiesAllowed = (text) => {
  const m = ANY_NUMBER.exec(text || '');
  if (!m) return 1;
  return m[1] ? (NUMBER_WORDS[m[1].toLowerCase()] || Infinity) : Infinity;
};
// "This spell costs {1} less to cast for each …" (Blasphemous Act): its mana value says nothing about when it comes.
const CHEAPENS = /\bcosts? [^.]*\bless to cast\b/i;
const interactive = (c) => (c.roles.some(r => INTERACT.includes(r)) ? 1 : 0);
// What a role does for the player, said when an add or an idea has no other line on why it suits the list.
const ROLE_DOES = {
  Removal: 'It is removal: it answers a threat on another player\'s board.',
  'Board wipes': 'It is a board wipe: it resets a board that has got away from you.',
  Counterspells: 'It is a counterspell: it stops another player\'s spell.',
  Ramp: 'It is ramp: it makes extra mana, so your big turns come sooner.',
  'Card draw': 'It is card draw: it keeps cards coming into your hand.',
  Tutors: 'It is a tutor: it finds the card you need from your library.',
};
// What a role does, as a verb for the card's own sentence ("It draws cards: "...").
const ROLE_PREFER = ['Removal', 'Board wipes', 'Counterspells', 'Tutors', 'Card draw', 'Ramp'];
const ROLE_VERB = {
  Removal: 'It answers a threat', 'Board wipes': 'It clears the board', Counterspells: 'It counters a spell',
  Ramp: 'It makes mana', 'Card draw': 'It draws cards', Tutors: 'It finds a card',
};
// A quote of at most 140 characters, cut at a word.
const quoteOf = (t) => (t.length > 140 ? t.slice(0, 137).replace(/\s+\S*$/, '') + '…' : t);
// A role quote too long to show whole keeps its end, where the effect is ("… create that many Treasure tokens."),
// after its trigger when it has one.
// When the end alone no longer says the role (Smuggler's Share: the draw is at the start, the Treasure at the end),
// the start is kept instead.
const quoteRole = (t, card = null, role = null) => {
  if (t.length <= 140) return t;
  const m = /^(.*?, … )(.*)$/.exec(t);
  const head = m ? m[1] : '…';
  const rest = m ? m[2] : t;
  const end = head + rest.slice(-(139 - head.length)).replace(/^\S*\s+/, '');
  if (!card || !role) return end;
  const says = (q) => rolesOf({ ...card, oracle_text: q.replace(/…/g, ' '), card_faces: undefined }).has(role);
  if (says(end)) return end;
  const start = quoteOf(t);
  return says(start) ? start : end;
};
// The ability of a card's own rules text that gives it a role (reminder text left out), or ''. Each ability is
// classified on its own, so the quote is the line that does the work ("Whenever equipped creature deals combat
// damage to a player, draw two cards.") and not the card's first line.
export function roleSentence(card, role) {
  if (!card) return '';
  const text = (card.oracle_text || (card.card_faces || []).map(f => f.oracle_text || '').join('\n')).replace(/\s*\([^)]*\)/g, '');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    // A modal line ("choose one —") carries its modes with it.
    let line = lines[i].trim();
    if (/—$/.test(line)) { let j = i + 1; while (j < lines.length && /^•/.test(lines[j].trim())) line += ' ' + lines[j++].trim(); }
    if (/^•/.test(line)) continue;
    if (rolesOf({ ...card, oracle_text: line, card_faces: undefined }).has(role)) return focus(card, line, role);
  }
  return '';
}
// A long ability is cut down to the sentences that give the role, after its trigger ("Whenever equipped creature
// deals combat damage to a player, … You may play an additional land this turn."), so a quote never stops before
// the words that show the role.
function focus(card, line, role) {
  if (line.length <= 140) return line;
  const parts = line.split(/(?<=\.)\s+/);
  const has = (t) => rolesOf({ ...card, oracle_text: t, card_faces: undefined }).has(role);
  let i = parts.findIndex((_, k) => has(parts.slice(0, k + 1).join(' ')));
  if (i < 0) i = parts.length - 1;
  let j = i;
  while (j > 0 && !has(parts.slice(j, i + 1).join(' '))) j--;
  const body = parts.slice(j, i + 1).join(' ');
  if (j === 0) return body;
  const trigger = /^(?:When|Whenever|At)\b[^,]*,/.exec(parts[0]);
  return trigger ? `${trigger[0]} … ${body.charAt(0).toUpperCase()}${body.slice(1)}` : body;
}
// What the card itself does for a role, in its own words; the plain role line only when its text cannot be read.
const doesLine = (c, role) => {
  const said = roleSentence(c.card, role);
  // Overload turns "target" into "each" (Vandalblast): quote the spell as it reads overloaded.
  const text = c.card?.oracle_text || '';
  if (!said && role === 'Board wipes' && /^Overload\b/m.test(text)) {
    const first = text.split('\n')[0].replace(/\btarget\b/g, 'each');
    return `${wipeVerb(role, first)} when overloaded: "${quoteOf(first)}"`;
  }
  // A modal wipe quotes the modes that hit creatures, the ones its warning is about (Austere Command).
  const modal = (text.split('\n').find(l => /^Choose\b.*—$/.test(l.trim())) || '').trim();
  if (said && role === 'Board wipes' && /^Choose\b/i.test(said) && modal) {
    const head = modal;
    const modes = text.split('\n').map(l => l.trim()).filter(l => /^•/.test(l)).map(l => l.replace(/^•\s*/, ''));
    const hit = modes.filter(m => /\bcreatures?\b/i.test(m));
    if (hit.length) return `${ROLE_VERB[role]}: "${quoteOf(`${head} … • ${hit.join(' • ')}`)}"`;
  }
  return said ? `${wipeVerb(role, said)}: "${quoteRole(said, c.card, role)}"` : ROLE_DOES[role];
};
// A wipe is said as what it does: a few points of damage sweeps small creatures (Easy Pickings deals 1), and a
// one-sided one hits only the opponents' side. "It clears the board" is kept for the rest.
const wipeVerb = (role, said) => {
  if (role !== 'Board wipes') return ROLE_VERB[role];
  const dmg = /\bdeals? (\d+) damage to each creature\b/i.exec(said);
  const theirs = /\byour opponents control\b|\byou don't control\b/i.test(said);
  if (/\battacking creatures target player controls\b/i.test(said)) return "It exiles one player's attackers";
  if (dmg && Number(dmg[1]) <= 3) return theirs ? "It sweeps your opponents' small creatures" : 'It sweeps small creatures';
  // A wipe of things other than creatures names them (Ori: artifacts and enchantments; Vandalblast: artifacts).
  // Only the first sentence, past its trigger and the card's own name ("When this enchantment enters, it deals X
  // damage to each creature" hits creatures). A modal spell keeps the plain line: one mode is not the whole card.
  const body = /^Choose\b/i.test(said) ? '' : said.split(/(?<=\.)\s/)[0]
    .replace(/^(?:When|Whenever|At)\b[^,]*,\s*/i, '').replace(/\bthis (?:creature|artifact|enchantment)\b/gi, '');
  const kinds = !body || /\bpermanents?\b/i.test(body) ? [] : ['creature', 'artifact', 'enchantment', 'planeswalker']
    .filter(w => new RegExp(`\\b${w}s?\\b`, 'i').test(body));
  if (kinds.length && !(kinds.length === 1 && kinds[0] === 'creature')) {
    const list = kinds.map(w => `${w}s`).join(', ').replace(/, ([^,]*)$/, ' and $1');
    return theirs ? `It clears your opponents' ${list}` : `It clears all ${list}`;
  }
  if (theirs) return "It clears your opponents' side of the board";
  return ROLE_VERB[role];
};
export const LESS_PLAYED = 0.25;   // under this share of the commander's decks, an add is marked "less played"
// Fewer decks first; a card EDHREC does not list (a basic land, or no numbers) comes after every listed one.
const fewer = (c) => (c.share == null ? -1 : -c.share);
const lessPlayed = (c) => c.share != null && c.share < LESS_PLAYED && (c.synergy || 0) > 0;

// The numbers behind a card, as words. Backing only: it never stands as the reason.
function backing(c, listed) {
  if (c.share == null) return listed ? `Not among the ${num(listed)} cards EDHREC lists for this commander.` : '';
  return `${pct(c.share)} of ${num(c.of)} decks with this commander run it, against ${pct(c.share - (c.synergy || 0))} of all decks in these colours.`;
}

// Compares two rank lists: the first difference decides.
function better(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
const byRank = (x, y) => (better(x.rank, y.rank) ? -1 : better(y.rank, x.rank) ? 1 : 0);

// input:
//   avg, mine     summaries from summarize() (classify.js); mine.signals from bracketSignals() when there is one
//   main, side    the pasted deck: [{ qty, name }]
//   commanders    every commander name (searched and pasted): never suggested either way
//   pool          EDHREC's commander page: [{ name, decks, of, synergy }]
//   allPool       the same for all decks, when pool is one direction's page (optional)
//   cards         Map(lowercase name -> card from /api/cards)
//   identity      the commander's colour identity, e.g. ['R', 'W'] (null when unknown)
//   bracket       the chosen bracket from brackets.js (null for "All decks")
//   target        cards wanted in the main deck: 99, or 98 for a partner pair
//   keep, skip    names the player kept (never cut) and skipped (never offered)
//   always        names never offered as cuts, set by the app (zac's favourites for a commander); not counted as kept
//   theme         the direction picked: { slug, value } or null for all decks
//   themes        EDHREC's directions for the commander, most decks first: [{ slug, value, count }]
// Over size with no card that stood out: the top "Could go" card is cut (7 Dec 2026, the list always ends at 99;
// Keep leaves it in and the next one is named). From whichever "Could go" list is shown: zac's answer (8 Dec card)
// has no exceptions, so a card with the weakest reason to stay, or one only the plan keeps, goes too, saying why.
export function suggestSwaps(input) {
  let r = suggestOnce(input);
  const forced = [];
  // Keep after each automatic cut brings the next one (up to 12), so the list ends at 99 whatever is kept.
  for (let i = 0, top; i < 12 && r.stop === 'size' && (top = r.couldGo[0] || r.lastResort); i++) {
    forced.push({ key: top.key, why: r.couldGo[0] ? (r.couldGoSoft ? top.why[0] : null) : top.why[0], kept: !r.couldGo[0] });
    r = suggestOnce({ ...input, forced });
  }
  return r;
}

function suggestOnce(input) {
  const { avg, mine, main = [], side = [], commanders = [], pool = [], cards, identity = null, bracket = null } = input;
  const keep = new Set([...(input.keep || [])].map(key));
  const skip = new Set([...(input.skip || [])].map(key));
  const always = new Set([...(input.always || [])].map(key));
  const target = input.target || 99;
  const gaps = findGaps(avg, mine);
  const rows = Object.fromEntries(rowsOf(avg, mine).map(r => [r.key, r]));
  const sample = Math.max(0, ...pool.map(p => p.of || 0));

  const cmdr = new Set(commanders.flatMap(n => String(n || '').split(' // ')).map(key).filter(Boolean));
  const info = (name) => {
    const card = lookup(cards, name);
    if (!card) return null;
    const type = card.primary_type || primaryType(card.type_line);
    return {
      card, name: card.name, key: key(card.name), type, roles: [...rolesOf(card)], cmc: Math.round(Number(card.cmc) || 0),
      basic: type === 'Land' && /\bBasic\b/.test(card.type_line || ''), flags: bracketFlags(card),
    };
  };
  const stats = new Map();
  for (const p of pool) {
    const k = key(p.name);
    if (!stats.has(k) && p.of > 0) stats.set(k, { decks: p.decks, of: p.of, share: p.decks / p.of, synergy: Number(p.synergy) || 0 });
  }
  const withStats = (c) => ({ ...c, ...(stats.get(c.key) || { share: null }) });
  // All decks' numbers, when a direction is picked: a direction of 43 decks cannot say a card is untied, but all of
  // the commander's decks can, so the same card goes in every direction (The Queen of Dale on zac's 6 Dec list).
  const allStats = new Map();
  for (const p of input.allPool || []) { const k = key(p.name); if (!allStats.has(k) && p.of > 0) allStats.set(k, { synergy: Number(p.synergy) || 0, share: p.decks / p.of }); }
  const allSample = Math.max(0, ...(input.allPool || []).map(p => p.of || 0));
  const rowsFor = (c) => [...c.roles, c.type].filter(k => rows[k]);   // every row a card counts in

  // The pasted main deck, by card.
  const mainCards = [];
  const inMain = new Map();
  for (const e of main) {
    const c = info(e.name) || { name: e.name, key: key(e.name), type: 'Other', roles: [], cmc: 0, basic: false, flags: {}, card: null };
    inMain.set(c.key, (inMain.get(c.key) || 0) + e.qty);
    const had = mainCards.find(m => m.key === c.key);
    if (had) had.qty += e.qty; else mainCards.push(withStats({ ...c, qty: e.qty, cutQty: 0 }));
  }
  const size = { total: mine.total, target, over: mine.total - target };

  // A wipe that lets you name a creature type spares the commander's own type: "Name Dwarf: it spares your 14 Dwarves."
  const cmdrCards = commanders.flatMap(n => String(n || '').split(' // ')).map(n => lookup(cards, n)).filter(Boolean);
  const subtypes = [...new Set(cmdrCards.flatMap(c => ((c.type_line || '').split('—')[1] || '').trim().split(/\s+/).filter(Boolean)))];
  const IRREGULAR = { Dwarf: 'Dwarves', Elf: 'Elves', Wolf: 'Wolves', Merfolk: 'Merfolk', Mouse: 'Mice', Sphinx: 'Sphinxes', Fox: 'Foxes', Ox: 'Oxen', Werewolf: 'Werewolves', Thief: 'Thieves' };
  const plural = (t) => IRREGULAR[t] || `${t}s`;
  // The creature type the commander's own rules text counts ("the number of Dwarves you control"): a card of
  // that type is never cut, since every one makes the commander stronger.
  const cmdrText = cmdrCards.map(c => c.oracle_text || (c.card_faces || []).map(f => f.oracle_text || '').join('\n')).join('\n');
  const tribe = subtypes.find(t => new RegExp(`\\b(?:${t}|${plural(t)})\\b`).test(cmdrText)) || null;
  // "Krenko, Mob Boss" -> Krenko; "Dáin of the Ancient Halls" -> Dáin.
  const cmdrShort = String(commanders[0] || '').split(/[,/]/)[0].split(/ of the | of /)[0].trim();
  const tribePlural = tribe ? plural(tribe) : null;
  // A picked direction the check has no words for that is the commander's own creature type (Krenko: Goblins) is
  // read by that type's words, so the reasons name the direction on screen (deck plan first look 3 and 4).
  const tribeWords = tribe ? new RegExp(`\\b(?:${tribe}|${tribePlural})\\b`, 'i') : null;
  const isTribeTheme = (t) => !!tribe && !!t?.slug && !PLAN_WORDS[t.slug]
    && [t.slug, t.value].some(v => String(v || '').toLowerCase() === tribePlural.toLowerCase());
  const wordsOf = (slug) => PLAN_WORDS[slug] || (isTribeTheme(input.theme) && slug === input.theme.slug ? tribeWords : null);
  // The plan: the direction picked, or on "All decks" the one of the commander's top 5 EDHREC directions that this
  // list itself uses most (5 cards or more). Its cards are never cut, and an add that uses it says so.
  const planCount = (slug) => mainCards.filter(c => c.card && !cmdr.has(c.key) && usesPlan(c.card, slug, wordsOf(slug))).reduce((n, c) => n + c.qty, 0);
  // On "All decks" a direction within CLOSE cards of the one the list uses most is protected too, so a one-card
  // lead never decides which half of the deck gets cut (Dáin lists run about as many Dwarves as Equipment).
  const CLOSE = 3;
  // A picked direction is protected, and so are the directions the list itself leans on: picking "Artifacts" for a
  // Dwarves-and-Equipment list must not cut its Equipment.
  const seenWords = new Set();
  const dirs = [];
  for (const t of (input.themes || []).slice(0, 5)) {
    if (!PLAN_WORDS[t.slug] || seenWords.has(String(PLAN_WORDS[t.slug]))) continue;
    seenWords.add(String(PLAN_WORDS[t.slug]));
    const n = planCount(t.slug);
    if (n >= 5) dirs.push({ slug: t.slug, value: t.value, cards: n, rx: PLAN_WORDS[t.slug] });
  }
  dirs.sort((a, b) => b.cards - a.cards);
  const leaders = dirs.filter(p => p.cards >= (dirs[0]?.cards || 0) - CLOSE);
  let plans = leaders;
  if (input.theme?.slug && wordsOf(input.theme.slug)) {
    const rx = wordsOf(input.theme.slug);
    // auto: the deck plan block switched to this direction because the list is built around it; the player did not
    // pick it, so the words never say "you picked" (deck plan strict 5).
    const picked = { slug: input.theme.slug, value: input.theme.value || input.theme.slug, cards: planCount(input.theme.slug), picked: true, auto: !!input.auto, rx };
    plans = [picked, ...leaders.filter(p => String(p.rx) !== String(rx))];
  } else if (input.theme?.slug) plans = leaders;
  const plan = plans.length ? {
    slug: plans[0].slug, value: plans.map(p => p.value).reduce((t, v, i, a) => (i === 0 ? v : `${t}${i === a.length - 1 ? ' and ' : ', '}${v}`), ''), picked: plans.some(p => p.picked), auto: plans.some(p => p.picked && p.auto), mixed: plans.some(p => p.picked) && plans.some(p => !p.picked),
    cards: plans[0].cards, plans, word: plans.length > 1 ? 'plans' : 'plan',
  } : null;
  const pickedWords = (p) => (p.picked ? (p.auto ? ' (the direction your list is built around)' : ' (the direction you picked)') : '');
  const planOf = (c) => (c.card ? plans.find(p => usesPlan(c.card, p.slug, p.rx)) : null) || null;
  const onPlan = (c) => !!planOf(c);
  // The plan line quotes the card's own sentence that uses the plan, so each card says what it does for it.
  const planLine = (c, saidAlready = []) => {
    const p = planOf(c) || plans[0];
    const said = c?.card ? planSentence(c.card, p.slug, p.rx) : '';
    // A card whose reason already quotes its own text is not quoted twice.
    const quote = said && !saidAlready.length ? ` Its text: "${said.length > 140 ? said.slice(0, 137).replace(/\s+\S*$/, '') + '…' : said}"` : '';
    return `It fits your ${p.value} plan, like ${p.cards} card${p.cards === 1 ? '' : 's'} in your list${pickedWords(p)}.${quote}`;
  };
  // A card of that type, or one that works for it ("choose a creature type": Urza's Incubator, Herald's Horn).
  const CHOSEN_TYPE = /\bchoose a creature type\b|\bof the chosen (?:creature )?type\b/i;
  const ofTribe = (c) => !!tribe && !!c.card && (new RegExp(`\\b${tribe}\\b`).test(c.card.type_line || '')
    || CHOSEN_TYPE.test(c.card.oracle_text || (c.card.card_faces || []).map(f => f.oracle_text || '').join('\n'))
    || new RegExp(`\\b(?:${tribe}|${tribePlural})\\b`).test(c.card.oracle_text || ''));
  // A commander that wins by attacking ("Whenever Dáin attacks, …"): a card that gives it more attacks or makes its
  // trigger count more (an extra combat, a trigger that triggers an additional time, doubled damage) is its engine,
  // and is never cut for a count.
  const attacker = cmdrCards.some(c => /\bwhenever [^.]*\battacks\b/i.test(c.oracle_text || ''));
  // Helm of the Host's hasty copy of the equipped creature each combat counts too: a copy of the commander's
  // creature attacks with its trigger, and with an extra-combat card (Godo) the combats never end.
  const ENGINE = /\badditional combat\b|\btriggers an additional time\b|\bdouble all damage\b|\bdeals double that damage\b|\bcreate a token that's a copy of equipped creature\b/i;
  const isEngine = (c) => attacker && !!c.card && ENGINE.test(textOf(c));
  // A wipe that hits every creature, yours too, said plainly when the commander counts its own type (Blasphemous
  // Act kills the Dwarves Dáin counts); a one-sided wipe or one that names a type says nothing here.
  const ONE_SIDED = /\byou don't control\b|\byour opponents control\b|\ban opponent controls\b|\bopponents? controls?\b/i;
  // Judged on the sentence that does the damage or destroying (Spiteful Banditry's "each creature" sentence, not its
  // Treasure line about creatures your opponents control). A wipe where a type or a creature is chosen to spare
  // (Harsh Mercy, Winnowing) says nothing.
  const SPARES_TYPE = /\bchooses? a creature type\b|\bshare a creature type\b|\bof the chosen (?:creature )?type\b/i;
  const wipesTribe = (c) => {
    if (!tribe || !c.roles.includes('Board wipes') || !hitsCreatures(c) || SPARES_TYPE.test(textOf(c))) return '';
    const hits = textOf(c).split(/(?<=\.)\s+|\n/).filter(t => /\b(?:each|all) creatures?\b|\beach creature\b/i.test(t));
    if (!hits.length || hits.every(t => ONE_SIDED.test(t))) return '';
    return tribeCount >= 3 ? `It hits your own creatures too, your ${tribeCount} ${tribePlural} among them.` : '';
  };
  const spares = (c) => {
    if (!c.roles.includes('Board wipes') || !/\bchoose a creature type\b|\bof the chosen type\b/i.test(textOf(c))) return '';
    let best = null;
    for (const t of subtypes) {
      const rx = new RegExp(`\\b${t}\\b`, 'i');
      const n = mainCards.filter(m => m.type === 'Creature' && m.card && rx.test(m.card.type_line || '')).reduce((a, m) => a + m.qty, 0);
      if (n >= 3 && (!best || n > best.n)) best = { t, n };
    }
    if (!best) return '';
    return `Name ${best.t}: it spares your ${best.n} ${plural(best.t)}.`;
  };

  // A card's own line when nothing else speaks for it: it works for the commander's tribe (Cavern of Souls, Herald's
  // Horn: "choose a creature type"), it is of that tribe, or it is a land for a list short on lands.
  const tribeCount = tribe ? mainCards.filter(m => m.card && new RegExp(`\\b${tribe}\\b`).test(m.card.type_line || '')).reduce((a, m) => a + m.qty, 0) : 0;
  const ownLine = (c) => {
    if (tribe && CHOSEN_TYPE.test(textOf(c))) return `Name ${tribe}: it works for your ${tribeCount} ${tribePlural}.`;
    if (tribe && c.card && new RegExp(`\\b${tribe}\\b`).test(c.card.type_line || '')) return `A ${tribe}: ${cmdrShort} counts it, like your ${tribeCount} other ${tribePlural}.`;
    if (isEngine(c)) return `It makes ${cmdrShort}'s attacks count more (an extra combat, a doubled trigger or doubled damage).`;
    if (c.type === 'Land') return landLine(c);
    return '';
  };
  // A land's catches: it always enters tapped, it enters tapped under a condition, or it makes only colourless mana.
  const landCatch = (c, said = '') => {
    const ls = textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n').map(l => l.trim());
    const adds = ls.filter(l => /\bAdd\b/.test(l));
    const out = [];
    if (adds.length && adds.every(l => /\{C\}/.test(l) && !/\{[WUBRG]\}|\bcolou?rs?\b|\bany type\b/i.test(l))) out.push('It makes only colourless mana.');
    if (ls.some(l => /^(?:This land|[^.]*) enters tapped\.?$/.test(l))) out.push('It enters tapped.');
    else { const when = ls.find(l => /\benters tapped unless\b/.test(l)); if (when && !said.includes(quoteOf(when))) out.push(`"${quoteOf(when)}"`); }
    return out.length ? ` ${out.join(' ')}` : '';
  };
  // What a land does besides tap for mana, in its own words (Treasure Vault makes Treasure).
  const landLine = (c) => {
    const more = textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n').map(l => l.trim())
      .find(l => l && !/^\{T\}: Add\b/.test(l) && !/^(?:This land|[^.]*) enters tapped\.?$/.test(l) && !/\benters tapped\b/.test(l));
    // "As this land enters, choose a creature type." says little alone: the line it powers comes with it.
    if (more && /\bchoose\b/i.test(more)) {
      const ls = textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n').map(l => l.trim()).filter(Boolean);
      const next = ls.slice(ls.indexOf(more) + 1).find(l => !/^\{T\}: Add \{[WUBRGC]\}\.$/.test(l));
      // Too long for both: the type is chosen as it enters, and the line it powers is quoted whole enough to tell two
      // such lands apart (Unclaimed Territory against Secluded Courtyard).
      if (next) return `${more.length + next.length < 138 ? `A land that does more than make mana: "${quoteOf(`${more} ${next}`)}"`
        : `A land that names a creature type as it enters: "${quoteOf(next)}"`}${/^(?:This land|[^.]*) enters tapped\.?$/m.test(textOf(c)) ? ' It enters tapped.' : ''}`;
    }
    // A land that makes only colourless mana says so (Urza's Cave): it does not help cast coloured spells.
    // Pit of Offerings also adds "one mana of any of the exiled cards' colors", so any word for colours rules it out.
    // Only when every line that adds mana adds {C} and names no colour (Nykthos chooses one, Great Hall adds any).
    const addLines = textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n').filter(l => /\bAdd\b/.test(l));
    const onlyC = addLines.length && addLines.every(l => /\{C\}/.test(l) && !/\{[WUBRG]\}|\bcolou?rs?\b|\bany type\b/i.test(l)) ? ' It makes only colourless mana.' : '';
    // A land that always enters tapped says so (Iron Hills, Pit of Offerings): it costs a turn's mana.
    const tapped = textOf(c).split('\n').some(l => /^(?:This land|[^.]*) enters tapped\.?$/.test(l.trim())) ? ' It enters tapped.' : '';
    // A land that enters tapped only under a condition quotes it (Arena of Glory: "unless you control a Mountain").
    const unless = !tapped ? textOf(c).split('\n').map(l => l.trim()).find(l => /\benters tapped unless\b/.test(l)) : '';
    if (more) return `A land that does more than make mana: "${quoteOf(more)}"${onlyC}${tapped}${unless ? ` "${quoteOf(unless)}"` : ''}`;
    // A dual land: its colours, and when it comes in untapped, in its own words.
    const COLOUR = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colourless' };
    const cs = [...new Set((textOf(c).match(/\{[WUBRGC]\}/g) || []).map(x => COLOUR[x[1]]))];
    const colours = cs.length ? `${cs.join(' or ')} mana` : '';
    const when = textOf(c).split('\n').map(l => l.trim()).find(l => /\benters tapped unless\b/.test(l));
    // With no colour symbols and no condition (Reflecting Pool), its mana line is quoted as it reads.
    const own = !colours && !when ? textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n').map(l => l.trim()).find(Boolean) : '';
    return `A land for a list that runs fewer than the average${colours ? `, making ${colours}` : ''}${when ? `: "${quoteOf(when)}"` : own ? `: "${quoteOf(own)}"` : '.'}`;
  };


  // A card's own reasons, first in every add and option, fitted to the row it is listed under:
  //   a role row   what the card does for it, in its own words ("It draws cards: "Whenever equipped …"")
  //   a type row   that it is that type, and what else it does (a land that draws: Minas Tirith)
  // then the creature type it spares or works for, its place in the plan, or its tie to the tribe or the attacks.
  const ownWhy = (c, row, fallback = true) => {
    const spare = spares(c);
    // Its other role, answers first and ramp last (Mana Drain is a counterspell before it is ramp).
    const other = ROLE_PREFER.find(r => c.roles.includes(r) && r !== row && roleSentence(c.card, r));
    // 1. What the card does, in its own words, for the row it is listed under (an idea: its main role).
    let does = '';
    if (row && ROLE_VERB[row]) does = doesLine(c, row);
    else if (row && rows[row]?.kind === 'type' && other) does = `${cap(ONE[row])} that ${wipeVerb(other, roleSentence(c.card, other)).replace(/^It /, '')}: "${quoteRole(roleSentence(c.card, other), c.card, other)}"`;
    else if (!row && other) does = doesLine(c, other);
    if (!does && c.type === 'Land') does = landLine(c);
    // A land offered for a role (Sun-Blessed Peak draws, War Room draws) still says how it comes in and what mana it
    // makes, which landLine says for the rest (first look and strict 23).
    else if (does && c.type === 'Land') does += landCatch(c, does);
    if (!does) {
      const first = firstAbility(c);
      // A creature says its body too (a 3-mana 5/3), so a keyword or a drawback is never all that is said of it.
      const body = row === 'Creature' && c.card?.power != null && c.card?.toughness != null ? `A ${costWords(c)}-mana ${c.card.power}/${c.card.toughness} creature` : '';
      if (first) does = row && rows[row]?.kind === 'type' ? `${body || cap(ONE[row])}: "${quoteOf(first)}"` : `What it does: "${quoteOf(first)}"`;
      else if (textOf(c).trim() && row && rows[row]?.kind === 'type') { const q = quoteOf(textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n')[0].trim()); does = `${cap(ONE[row])}: "${q}"${/[.!?…]$/.test(q) ? '' : '.'}`; }
      else if (fallback && row && rows[row]?.kind === 'type') does = `${cap(ONE[row])} for your ${LABELS[row]} row.`;
      else { const r = c.roles.find(x => ROLE_DOES[x]); if (r) does = ROLE_DOES[r]; }
    }
    // A card that does not untap by itself says so (Bombur: "doesn't untap during your untap step unless …"):
    // it is the catch a player meets first (first look 22).
    const catchLine = c.type !== 'Land' && textOf(c).replace(/\s*\([^)]*\)/g, '').split('\n').map(l => l.trim())
      .find(l => /\b(?:doesn't|does not) untap during\b/.test(l) && selfLine(c, l));
    if (does && catchLine && !does.includes(quoteOf(catchLine))) does += ` Its catch: "${quoteOf(catchLine)}"`;
    // 2. Joined to it, in the same line: what it does for this deck (the type it spares, the plan, the tribe, the attacks).
    const ties = [];
    if (spare) ties.push(spare);
    else if (tribe && CHOSEN_TYPE.test(textOf(c))) ties.push(`Name ${tribe} for your ${tribePlural}.`);
    const p = planOf(c);
    const ofType = tribe && c.card && new RegExp(`\\b${tribe}\\b`).test(c.card.type_line || '');
    // A card of the commander's type under a plan that IS that type says it once ("Krenko counts it as a Goblin").
    if (p && !(ofType && p.rx === tribeWords)) ties.push(`It fits your ${p.value} plan${pickedWords(p)}.`);
    if (ofType) ties.push(`${cmdrShort} counts it as a ${tribe}.`);
    if (isEngine(c)) ties.push(`It gives ${cmdrShort} more attacks or more from each.`);
    const lead = [does, ...ties].filter(Boolean).join(' ');
    return lead ? [lead] : [];
  };

  // What the swaps so far have done to each row.
  const added = Object.fromEntries(ROWS.map(k => [k, 0]));
  const cut = Object.fromEntries(ROWS.map(k => [k, 0]));
  const now = (k) => rows[k].diff + added[k] - cut[k];
  const count = (k) => rows[k].mine + added[k] - cut[k];
  const touched = (k) => added[k] > 0 || cut[k] > 0;
  // A row's numbers as words. They are written once every swap is chosen (see `settle` below), so a reason
  // never shows a halfway count: the list's own number when no other swap touches the row, otherwise the
  // number with all the other swaps made. `level` adds ", so this leaves you level" when the end count is the average.
  const MARK = '\u0001';
  const numbers = (k, level = false, cut = false) => `${MARK}${k}|${cut ? 2 : level ? 1 : 0}${MARK}`;
  const rowLine = (k, cut = false) => `${LABELS[k]}: ${numbers(k, false, cut)}.`;
  const settle = (s) => {
    const words = (text) => text.replace(new RegExp(`${MARK}([^|]+)\\|([012])${MARK}`, 'g'), (_, k, level) => {
      // The same numbers as the bars: the list's own count, and the count once every swap here is made.
      const end = count(k), mine = rows[k].mine;
      // A cut whose type is refilled by an add: the count does not drop, so say so ("still 16 after the swaps").
      const lead = end === mine ? (level === '2' ? `still ${mine} after the swaps` : `you run ${mine}`) : `${mine} now, ${end} after the swaps`;
      return `${lead}, the average runs ${rows[k].avg}${level === '1' && end === rows[k].avg && end !== mine ? ', level with it' : ''}`;
    });
    s.why = s.why.map(words);
    if (s.gapText) s.gapText = words(s.gapText);
  };
  // How far a row that started 2 or more short still is from the average.
  const need = (k) => (rows[k].diff <= -GAP ? Math.max(0, -now(k)) : 0);

  // ---------- what may be added ----------
  const legal = (c) => !identity || !(c.card.color_identity || []).some(x => !identity.includes(x));
  const cands = new Map();
  const offer = (name, fromSide) => {
    const c = info(name);
    if (!c || cmdr.has(c.key) || skip.has(c.key) || inMain.has(c.key) || !legal(c)) return;
    if (c.basic) return;                          // basic lands are offered by number, below
    const had = cands.get(c.key);
    if (had) { had.side = had.side || fromSide; return; }
    cands.set(c.key, withStats({ ...c, left: 1, side: fromSide }));
  };
  for (const e of side) offer(e.name, true);
  for (const p of pool) offer(p.name, false);
  // Every card of the average list: such a card is never cut for want of a reason (the average deck runs it).
  const inAvg = new Set(Object.values(avg.lists || {}).flat().map(e => key(e.name)));
  // Basic lands: only the ones the average list runs more of than the pasted list, and only that many.
  const avgLands = new Map();
  for (const e of avg.lists?.Land || []) avgLands.set(key(e.name), { qty: e.qty, name: e.name });
  for (const [k, e] of avgLands) {
    const c = info(e.name);
    if (!c || !c.basic || skip.has(k) || !legal(c)) continue;
    const have = inMain.get(k) || 0;
    if (e.qty > have) cands.set(k, withStats({ ...c, left: e.qty - have, side: false, basicGap: { mine: have, avg: e.qty } }));
  }

  // Bracket rules: an add never lifts the list above the chosen bracket (with "All decks", never above
  // the bracket the list already sits in). Game Changers (and how many are fast mana), two-card combos,
  // extra turns and mass land denial are what count (14 Dec 2026 rules, brackets.js).
  const counts = { gameChangers: 0, fastMana: 0, twoCardCombos: 0, extraTurns: 0, massLandDenial: 0 };
  for (const c of mainCards) {
    if (c.flags.gameChanger) counts.gameChangers += c.qty;
    if (c.flags.fastMana) counts.fastMana += c.qty;
    if (c.flags.extraTurns) counts.extraTurns += c.qty;
    if (c.flags.massLandDenial) counts.massLandDenial += c.qty;
  }
  if (mine.signals?.counts) Object.assign(counts, mine.signals.counts);
  const ceiling = bracket ? bracket.number : bracketFloor(counts).bracket;
  // The two-card combos a card would make with the list (its commanders included): /api/cards names each card's partners.
  const onBoard = new Set([...inMain.keys(), ...cmdr]);
  const combosWith = (c) => (c.card?.combo2 || []).filter(p => onBoard.has(key(p))).length;
  const flagged = (c) => !!(c.flags.gameChanger || c.flags.extraTurns || c.flags.massLandDenial || combosWith(c));
  const withCard = (c) => ({
    gameChangers: counts.gameChangers + (c.flags.gameChanger ? 1 : 0),
    fastMana: counts.fastMana + (c.flags.fastMana ? 1 : 0),
    twoCardCombos: counts.twoCardCombos + combosWith(c),
    extraTurns: counts.extraTurns + (c.flags.extraTurns ? 1 : 0),
    massLandDenial: counts.massLandDenial + (c.flags.massLandDenial ? 1 : 0),
  });
  const allowed = (c) => !flagged(c) || bracketFloor(withCard(c)).bracket <= ceiling;

  // How many of a card's rows it would leave 2 or more over the average (a draw artifact for a list that
  // already runs extra card draw). Such a card waits behind one that only fills what is short.
  const strain = (c) => rowsFor(c).filter(k => now(k) + 1 >= GAP).length;
  // Adds that close a row that is 2 or more short, best first (a card in the sideboard gets no head start: zac,
  // 7 Dec 2026, "sideboard is set aside"; the card still says when it is in the sideboard): a wipe that hits creatures before one that does not (even when that one also fills a second row: Ori, Plate
  // Stacker is a creature), then the card that closes two rows at once, then a role card under 6 mana before a
  // costlier one, then a card that pushes no other row over, then EDHREC's synergy, and inside one synergy step a
  // card that uses the deck's plan, then one that interacts with other players, then the card fewer decks play.
  const partWipe = (c, fills) => (fills.includes('Board wipes') && !hitsCreatures(c) ? 1 : 0);
  // A wipe that kills the list's own tribe waits behind one that spares it (Kindred Judgment or Glóin before
  // Blasphemous Act for Dáin's Dwarves).
  const ownWipe = (c, fills) => (fills.includes('Board wipes') && wipesTribe(c) ? 1 : 0);
  const late = (c, fills) => (fills.some(k => rows[k].kind === 'role') && c.cmc >= LATE && !CHEAPENS.test(textOf(c)) ? 1 : 0);
  // `short` says how far each row is to fill: by default a row that started 2 or more short; the options under
  // "Still short" pass the recount instead, so a row an extra copy's cut left short is offered cards too.
  const gapAdds = (short = need) => {
    const out = [];
    for (const c of cands.values()) {
      if (c.left <= 0 || !allowed(c)) continue;
      if (c.type === 'Land' && !(short('Land') > 0)) continue;   // a land only ever fills a land shortfall
      // A card this commander's decks play less than other decks do (Mind Stone for Dáin) is not offered: the most
      // played card is not the better one. The sideboard and basic lands are the player's own and stay.
      if ((c.synergy || 0) < 0 && !c.side && !c.basic) continue;
      const fills = rowsFor(c).filter(k => short(k) > 0);
      if (!fills.length) continue;
      out.push({ c, fills, rank: [-partWipe(c, fills), -ownWipe(c, fills), fills.length, Math.max(...fills.map(k => short(k))), fills.includes('Land') ? 1 : 0, -late(c, fills), -strain(c), !c.basic && lessPlayed(c) ? 1 : 0, band(c), onPlan(c) ? 1 : 0, interactive(c), fewer(c)] });
    }
    return out.sort(byRank);
  };
  // Adds for an open slot: from the card types that sit under the average (even by one), the type furthest under first.
  const slotAdds = () => {
    const out = [];
    for (const c of cands.values()) {
      if (c.left <= 0 || !allowed(c) || !(now(c.type) < 0)) continue;
      const also = c.roles.filter(r => now(r) < 0);
      out.push({ c, fills: [c.type, ...also], rank: [-now(c.type), also.length, -strain(c), band(c), onPlan(c) ? 1 : 0, interactive(c), fewer(c)] });
    }
    return out.sort(byRank);
  };

  // ---------- what may be cut ----------
  // First a card of a role the list ran 2 or more extra of, then from a type the list ran 2 or more extra of, then
  // from any type that now sits above the average, and last from a type that is level (which leaves it one under,
  // never two). Inside each: a card with no role first, then the lowest synergy (a card EDHREC does not list counts
  // as 0). Never the plain share of decks, never a card that protects the board or uses the deck's plan.
  // Synergy says nothing about a card that most decks in these colours run anyway (Sol Ring, Command Tower):
  // its synergy is low because everyone plays it, not because it can go. Those are left alone, like Game Changers.
  const staple = (c) => c.share != null && !c.basic && c.share - (c.synergy || 0) >= STAPLE;
  // A card most of this commander's own decks run, or one tied to it far above other decks (The Arkenstone for Dáin:
  // 74% of its decks, synergy +0.67). A surplus count never outweighs that.
  // A direction of under 100 decks borrows all decks' numbers too: The Arkenstone sits in 6 of Dáin's 14 Aggro decks
  // but 74% of all its decks, so it is leaned on in every direction.
  const leanedOn = (c) => !c.basic && ((c.share != null && (c.share >= LEAN_SHARE || (c.synergy || 0) >= LEAN_SYNERGY))
    || (sample < TIE_SAMPLE && allSample >= TIE_SAMPLE && allStats.has(c.key)
      && (allStats.get(c.key).share >= LEAN_SHARE || allStats.get(c.key).synergy >= LEAN_SYNERGY)));
  // Why a card of the list may not go, or '' when it may. The same words explain, after the swaps, why nothing
  // else could make room (see `blocked` below), so the block never claims a reason the code did not use.
  //   favourite one of the app's favourites (never cut)
  //   kept     the player tapped Keep          core     a Game Changer, or a card most decks in these colours run
  //   protect  it protects the board           plan     it uses the deck's plan (the direction)
  //   role     it fills a role the list needs (at or under the average, or the list would drop to level on it)
  //   type     its card type started 2 or more short (the adds are filling it; a cut would undo them)
  //   answers  removal, a wipe or a counter, while the answers that could go are no more than the average: the
  //            ones held for another reason (a favourite, a Dwarf) still count in the table but never leave, so a
  //            surplus made of them is no reason to cut a free answer (Generous Gift on zac's 6 Dec list)
  const heldBy = (c) => {
    if (c.type === 'Other') return 'other';
    if (keep.has(c.key)) return 'kept';
    if (always.has(c.key)) return 'favourite';
    if (c.flags.gameChanger || staple(c)) return 'core';
    if (leanedOn(c)) return 'lean';
    if (protects(c)) return 'protect';
    if (onPlan(c)) return 'plan';
    if (ofTribe(c)) return 'tribe';
    if (isEngine(c)) return 'engine';
    // A land fetcher (Land Tax) fills a role of its own: the player put it there for the lands. It is never cut or
    // offered, at 99 or over size.
    if (LAND_HELP.test(textOf(c))) return 'role';
    return '';
  };
  const heldIn = {};
  for (const c of mainCards) if (!cmdr.has(c.key) && heldBy(c)) for (const r of c.roles) heldIn[r] = (heldIn[r] || 0) + c.qty;
  const blockedBy = (c, roomOver) => {
    const held = heldBy(c);
    if (held) return held;
    // A role the list runs extra of keeps one extra (the player chose it; the aim is not the average list),
    // unless the list is over size and something has to go.
    if (c.roles.some(r => rows[r].mine <= rows[r].avg || now(r) <= roomOver)) return 'role';
    if (c.roles.some(r => INTERACT.includes(r) && now(r) <= (heldIn[r] || 0))) return 'answers';
    // A card that fetches lands (Land Tax) helps a list that runs fewer lands than the average: it is not idle.
    if (rows.Land && now('Land') < 0 && LAND_HELP.test(textOf(c))) return 'role';
    if (rows[c.type].diff <= -GAP) return 'type';
    return '';
  };
  // Nothing ties a card to this commander: EDHREC finds it no more often in its decks than in other decks of these
  // colours, or does not list it at all from a sample big enough to say so (100+ decks; a theme of 43 decks is not).
  // A card of the average list is always tied.
  // With no EDHREC numbers at all (offline), only the card's role and the average list can speak.
  const untied = (c) => !inAvg.has(c.key) && (c.share != null ? (c.synergy || 0) <= 0
    : !stats.size || sample >= TIE_SAMPLE
      || (allSample >= TIE_SAMPLE && (allStats.has(c.key) ? allStats.get(c.key).synergy <= 0 : true)));
  // Why nothing ties a card to this commander, in words ('' when that cannot be said).
  const tiedText = (c) => (!untied(c) ? '' : c.share != null ? `${cmdrShort}'s decks run it no more than other decks do`
    : stats.size && sample >= TIE_SAMPLE ? `EDHREC does not list it among ${cmdrShort}'s cards` : '');
  // forSize: the list is over size right now and a card has to go for that alone (not for a pair).
  const cutOptions = (forSize = false) => {
    const out = [];
    const roomOver = forSize ? 0 : 1;
    for (const c of mainCards) {
      if (cmdr.has(c.key) || c.cutQty >= (c.basic ? c.qty : 1)) continue;
      if (blockedBy(c, roomOver)) continue;
      const spare = now(c.type);
      // A role the list ran 2 or more extra of, and still runs extra of: the plainest reason to cut.
      const extraRole = c.roles.find(r => rows[r].diff >= GAP && now(r) >= roomOver + 1) || null;
      let tier = 0;
      if (c.type === 'Land') {
        // A land leaves only when the list is over size and runs extra lands, and then only a basic the list runs
        // more of than the average list. A land count is never a reason to cut a land the player chose.
        if (forSize && c.basic && rows.Land.diff >= GAP && spare >= 1 && c.qty - c.cutQty > (avgLands.get(c.key)?.qty || 0)) tier = 3;
      }
      // A role surplus is a count, and a count is no reason to cut a card the player chose (Tezzeret as the 7th tutor,
      // Esper Sentinel as extra card draw): a card that fills a role stays at the right size.
      // At the right size only a card with a reason of its own may go: it fills no role (a land fetcher fills one),
      // and EDHREC finds it no more often in this commander's decks than in other decks of these colours (synergy
      // 0 or less, or not listed). The type counts only decide which of those goes first. Over size, any card that
      // is not held may go.
      else if (!forSize && (c.roles.length || LAND_HELP.test(textOf(c)) || !untied(c))) tier = 0;
      // Over size: a card with no role and no tie to the commander goes before one of a role the list runs extra of.
      else if (forSize && !c.roles.length && !LAND_HELP.test(textOf(c)) && untied(c)) tier = 5;
      // A card with a role never goes by itself, even over size: it is offered under "Could go", and only the forced
      // cut (zac, 7 Dec 2026: the top Could go card goes when the list is over size) takes it.
      else if (forSize && c.roles.length) tier = 0;
      // Over size, too, a card goes only with a reason of its own: nothing ties it to this commander. A card a small
      // sample cannot judge (Ragavan on a 20-deck page) stays here; the forced cut below may still take it.
      else if (!untied(c)) tier = 0;
      else if (spare >= 1) tier = rows[c.type].diff >= GAP ? 3 : 2;
      else if (spare === 0) tier = 1;
      if (!tier) continue;
      // Inside a tier: a card that fills none of the six roles first, then the one least tied to this commander.
      // A card EDHREC does not list for the commander counts as neutral (0), not as the first to go.
      // Over size, a card tied to this commander (or one a small sample cannot judge) waits behind one that is not.
      out.push({ c, tier, extraRole, rank: [tier, untied(c) ? 1 : 0, c.roles.length ? 0 : 1, -(c.synergy || 0)] });
    }
    return out.sort(byRank);
  };

  // ---------- one pair at a time ----------
  const adds = [];
  const cuts = [];
  let addQty = 0, cutQty = 0;
  const total = () => size.total + addQty - cutQty;
  const snapshot = () => Object.fromEntries(ROWS.map(k => [k, now(k)]));
  // The first row this step leaves 2 or more off and further off than it was: a new gap, or a deeper one.
  const newGap = (before) => ROWS.find(k => Math.abs(now(k)) >= GAP && Math.abs(now(k)) > Math.abs(before[k])) || null;

  // An add joins the board (so its combo partner is not offered next in Brackets 1 to 3); a card cut to
  // its last copy leaves it.
  const applyAdd = (o) => { for (const k of rowsFor(o.c)) added[k] += 1; o.c.left -= 1; addQty += 1; if (flagged(o.c)) Object.assign(counts, withCard(o.c)); o.wasOnBoard = onBoard.has(o.c.key); onBoard.add(o.c.key); };
  const undoAdd = (o, was) => { for (const k of rowsFor(o.c)) added[k] -= 1; o.c.left += 1; addQty -= 1; Object.assign(counts, was); if (!o.wasOnBoard) onBoard.delete(o.c.key); };
  const applyCut = (o) => { for (const k of rowsFor(o.c)) cut[k] += 1; o.c.cutQty += 1; cutQty += 1; if (o.c.cutQty >= (o.c.qty || 1)) onBoard.delete(o.c.key); };
  const undoCut = (o) => { for (const k of rowsFor(o.c)) cut[k] -= 1; o.c.cutQty -= 1; cutQty -= 1; if (inMain.has(o.c.key)) onBoard.add(o.c.key); };

  // The words for a suggestion; the row numbers in them are filled in once every swap is chosen.
  const describeAdd = (o, slot) => {
    const { c, fills } = o;
    // Listed under the biggest gap it closes (a role before a type on a tie).
    const primary = slot ? fills[0] : [...fills].sort((a, b) => (need(b) - need(a)) || (rows[a].kind === 'role' ? -1 : 1))[0];
    const why = ownWhy(c, primary, !slot);
    if (slot) why.push(`Your list has ${size.total} cards, so this needs no cut. ${rowLine(primary)}`);
    if (c.basicGap) why.push(`The average list runs ${c.basicGap.avg} ${c.name}; you run ${c.basicGap.mine}.`);
    // The counts only follow the card's own reason.
    for (const k of fills) if (k !== primary) why.push(`Also ${ONE[k]}: ${numbers(k)}.`);
    if (c.side) why.push('In your sideboard.');
    if (!c.basic && lessPlayed(c)) why.push('Less played: few decks run it, so opponents expect it less.');
    { const w = wipesTribe(c); if (w) { if (why.length) why[0] = `${why[0]} ${w}`; else why.push(w); } }   // on the first line: seen without a click
    if (c.roles.includes('Board wipes') && !hitsCreatures(c)) why.push(/artifacts? and enchantments?/i.test(textOf(c)) ? 'It clears artifacts and enchantments, not creatures.' : 'It does not clear creatures.');
    if (c.roles.length && c.cmc >= LATE && !CHEAPENS.test(textOf(c))) why.push(`It costs ${c.cmc} mana, so it comes late in a game.`);
    if (!c.basic) { const b = backing(c, 0); if (b) why.push(b); }
    { const partners = (c.card?.combo2 || []).filter(p => onBoard.has(key(p)));
      if (partners.length) why.push(`Makes a two-card combo with ${partners.join(' and ')}: fine from Bracket 4 (High-Power) up.`); }
    if (c.flags.gameChanger) {
      const n = counts.gameChangers + 1;
      const f = counts.fastMana + 1;
      why.push(c.flags.fastMana && n <= 6 ? `A fast-mana Game Changer, your ${ordinal(f)} (your ${ordinal(n)} Game Changer): ${f <= 3 ? 'Bracket 4 allows up to 3.' : 'only Bracket 5 allows more than 3.'}`
        : n <= 3 ? `A Game Changer, your ${ordinal(n)}: Bracket 3 allows up to 3.`
        : n <= 6 ? `A Game Changer, your ${ordinal(n)}: Bracket 4 allows up to 6.` : `A Game Changer, your ${ordinal(n)}: only Bracket 5 allows more than 6.`);
    }
    return {
      kind: 'add', name: c.name, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card,
      gap: primary, gapText: slot ? rowLine(primary) : gapLine(rows[primary]), group: slot ? 'slot' : primary, fills,
      side: !!c.side, slot: !!slot, basic: c.basic, share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null, lessPlayed: !c.basic && lessPlayed(c), onPlan: onPlan(c),
      gameChanger: !!c.flags.gameChanger, why,
    };
  };
  const describeCut = (o, forAdd = null) => {
    const { c, tier, extraRole } = o;
    const why = [];
    // Over size, the Cut heading already says one has to go: the row starts with its own reason.
    const lead = !forAdd ? '' : `To make room for ${forAdd}.`;
    // Its own reason first: how little this commander's decks use it, and, for a card with no role, that it does
    // nothing for the list's rows or plan. A count only follows, to say which row it comes from.
    // The tie test decides, but its words ("Dáin's decks run it no more than other decks do") read as popularity:
    // the reason shown is the card's own (no role, off the plans, what it does).
    const tied = '';
    if (extraRole) {
      why.push(`${lead ? `${lead} ` : ''}It is ${ONE[extraRole]} you can spare${tied ? `, and ${tied}` : ''}.`);
      why.push(rowLine(extraRole));
    } else if (!c.basic && !c.roles.length && c.type !== 'Land') {
      const not = `${LAND_HELP.test(textOf(c)) ? `It fetches lands, and your list runs ${count('Land') < rows.Land.avg ? 'fewer' : 'no fewer'} lands than the average` : 'It fills no role'}${plan ? `${tied ? ',' : ' and'} is not part of your ${plan.value} ${plan.word}` : ''}`;
      const what = firstAbility(c);
      why.push(`${lead ? `${lead} ` : ''}${tied ? `${not}, and ${tied}` : not}.${what ? ` What it does: "${quoteOf(what)}"` : ''}`);
    } else if (c.basic) why.push(`${lead ? `${lead} ` : ''}You run ${c.qty - c.cutQty} ${c.name} and ${count('Land')} lands; the average list runs ${avgLands.get(c.key)?.qty || 0} ${c.name} and ${rows.Land.avg} lands.`);
    else {
      // A card with a role that goes for size: which role, and how little ties it to this commander.
      const r = c.roles[0];
      why.push(`${lead ? `${lead} ` : ''}${r ? `It is ${ONE[r]} (${LABELS[r]}: ${numbers(r, true)})` : `It is ${ONE[c.type]}`}${tied ? `, and ${tied}` : ''}.`);
    }
    if (!extraRole && c.type !== 'Land') why.push(tier >= 3 ? rowLine(c.type) : rowLine(c.type, true));
    if (!c.basic) {
      for (const r of c.roles) if (r !== extraRole && r !== (extraRole ? null : c.roles[0])) why.push(`It is ${ONE[r]} too: ${numbers(r, true)}.`);
      why.push(backing(c, stats.size));
    }
    const gap = extraRole || c.type;
    return {
      kind: 'cut', name: c.name, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card,
      // Listed under "To make room" or "To get down to 99 cards", never under a count heading.
      gap, gapText: extraRole ? gapLine(rows[gap]) : rowLine(c.type), group: 'room', tier, basic: c.basic,
      // The add this cut makes room for (null for a cut for size): the deck plan locks swaps a pair at a time.
      forAdd,
      share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null, why: why.filter(Boolean),
    };
  };
  // Over size with no card that has a reason of its own to go: the cards nothing holds (nor a role the list needs,
  // its answers or a short card type), a card with no role first, then the one least tied to the commander.
  const sizePicks = () => mainCards
    // A card with a role (or a land fetcher) is never cut by itself: it is offered under "Could go" instead.
    .filter(c => !cmdr.has(c.key) && c.cutQty < 1 && c.type !== 'Land' && c.type !== 'Other' && !blockedBy(c, 0)
      && !c.roles.length && !LAND_HELP.test(textOf(c)))
    .map(c => ({ c, rank: [untied(c) ? 1 : 0, -(c.synergy || 0)] }))
    .sort(byRank);
  const describePick = (c) => {
    const off = `Nothing else stood out: it is off your ${plan ? `${plan.value} ${plan.word}` : 'plan'} and fills no role.`;
    const own = ownWhy(c, null)[0];
    return { kind: 'cut', name: c.name, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card, gap: c.type, gapText: rowLine(c.type),
      group: 'room', tier: 0, pick: true, basic: c.basic, share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null,
      why: [`${off}${own ? ` ${own}` : ''} Keep leaves it in.`, backing(c, stats.size)].filter(Boolean) };
  };
  const sparePicks = () => mainCards
    // Never a spell with a land on its back (Sundering Eruption // Volcanic Fissure): the player counts it as a land.
    .filter(c => !cmdr.has(c.key) && c.cutQty < 1 && c.type !== 'Land' && c.type !== 'Other' && c.type !== 'Planeswalker' && !heldBy(c)
      && !/\/\/.*\bLand\b/.test(c.card.type_line || '')
      && c.roles.every(r => now(r) - 1 >= 0) && (!rows[c.type] || now(c.type) - 1 >= 0)
      && !(rows.Land && now('Land') < 0 && LAND_HELP.test(textOf(c)))
      // His answers stay while the ones that could go are no more than the average (the same rule as at 99).
      && !c.roles.some(r => INTERACT.includes(r) && now(r) <= (heldIn[r] || 0)))
    // A card that does one thing first: a card of many abilities is more than the row it is counted in, and a
    // planeswalker never goes this way (Elspeth, Storm Slayer doubles tokens as well as removing a creature).
    .map(c => ({ c, rank: [c.roles.some(r => INTERACT.includes(r)) ? 0 : 1, untied(c) ? 1 : 0, -textOf(c).split('\n').filter(l => l.trim()).length, Math.min(99, ...c.roles.map(r => now(r))), -(c.synergy || 0)] }))
    .sort(byRank);
  const describeSpare = (c) => {
    const r = [...c.roles].sort((a, b) => now(b) - now(a))[0];
    const own = ownWhy(c, r || null)[0];
    const hold = r ? `It is ${ONE[r]} (${LABELS[r]}: ${numbers(r, true, true)})` : `It is ${ONE[c.type]} (${rowLine(c.type, true).replace(/\.$/, '')})`;
    return { kind: 'cut', name: c.name, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card, gap: c.type, gapText: rowLine(c.type),
      group: 'room', tier: 0, pick: true, spare: true, basic: c.basic, share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null,
      why: [`Nothing else stood out, and cutting it leaves none of its own rows under the average. ${hold}.${own ? ` ${own}` : ''} Keep leaves it in.`, backing(c, stats.size)].filter(Boolean) };
  };
  const describeLast = (c, held = null, kept = false) => {
    // Only the rows it leaves under the average are said: the rest stay level or above.
    const left = [...c.roles, ...(rows[c.type] ? [c.type] : [])].filter(k => rows[k] && count(k) - 1 < rows[k].avg)
      .map(k => `${LABELS[k]} ${count(k)} to ${count(k) - 1} (average ${rows[k].avg})`);
    const own = ownWhy(c, c.roles[0] || null)[0];
    const lead = kept ? `Your list is over ${target}. ${held}` : held ? `Your list is over ${target} and every card left has a reason to stay: this one has the weakest. ${held}`
      : `Your list is over ${target}, so this one goes: it is off your ${plan ? `${plan.value} ${plan.word}` : 'plan'} and nothing ties it to ${cmdrShort}.${own ? ` ${own}` : ''}`;
    const tail = left.length && !/without it you would run/.test(held || '') ? ` Without it: ${left.join('; ')}.` : '';
    return { kind: 'cut', name: c.name, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card, gap: c.type, gapText: rowLine(c.type),
      group: 'room', tier: 0, pick: true, last: true, held: kept || (!!held && /^Only your\b/.test(held)), basic: c.basic, share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null,
      why: [`${lead}${tail} Keep leaves it in.`, backing(c, stats.size)].filter(Boolean) };
  };
  // A second copy of the same basic land joins its row ("2 Mountain") instead of making a new one.
  const push = (list, s, k) => {
    const had = list.find(x => x.key === k && x.group === s.group);
    if (had) { had.qty += 1; return; }
    list.push({ ...s, key: k });
  };
  const full = (list, c) => list.length >= MAX_ROWS && !list.some(x => x.key === c.key);

  let stop = null;            // why the work ended early: 'cap' (list is full) or 'pair' (no swap is clean)
  for (let guard = 0; guard < 400; guard++) {
    const before = snapshot();
    // A second copy of a card that is not a basic land breaks the one-copy rule: it goes first, at any size, and an
    // add may then fill its slot. A card whose text allows any number of copies is left alone.
    // Keep does not stop it: Keep leaves the card in the deck, and one copy stays (two copies would be an illegal
    // list that Copy hands over). Not a name the app could not find (no card to read).
    const dup = mainCards.find(c => !cmdr.has(c.key) && !c.basic && c.type !== 'Other' && rows[c.type]
      && c.qty - c.cutQty > copiesAllowed(textOf(c)));
    if (dup && !full(cuts, dup)) {
      const o = { c: dup, tier: 9, extraRole: null };
      applyCut(o);
      push(cuts, { kind: 'cut', name: dup.name, qty: 1, type: dup.type, roles: dup.roles, cmc: dup.cmc, card: dup.card, gap: dup.type,
        gapText: rowLine(dup.type), group: 'room', tier: 9, dup: true, basic: false, share: dup.share, decks: dup.decks ?? null, of: dup.of ?? null,
        synergy: dup.synergy ?? null, why: [`Your list has ${dup.qty} copies of ${dup.name}. ${copiesAllowed(textOf(dup)) > 1 ? `Its text allows up to ${copiesAllowed(textOf(dup))}` : 'A Commander deck runs one of each card (basic lands aside)'}, so the extra copy goes first.${ownWhy(dup, null)[0] ? ` ${ownWhy(dup, null)[0]}` : ''}`] }, dup.key);
      continue;
    }
    if (total() > target) {
      // Over size: a cut alone.
      const o = cutOptions(true).find(x => {
        if (full(cuts, x.c)) return false;
        applyCut(x); const bad = newGap(before); undoCut(x); return !bad;
      });
      if (!o) {
        // No card has a reason of its own to go, but one has to: name the card least tied to the deck, so the list
        // always gets to size. Never a card held (favourite, Keep, plan, tribe, engine, lean, protection, core).
        // Being over size is worse than one card type dropping below the average, so only a role gap stops a pick.
        const pick = sizePicks().find(x => { if (full(cuts, x.c)) return false; applyCut(x); const bad = newGap(before); undoCut(x); return !bad || rows[bad].kind === 'type'; });
        if (pick) { applyCut(pick); push(cuts, describePick(pick.c), pick.c.key); continue; }
        // Still nothing: a card whose going leaves no row under the average (its roles and its type stay at or
        // above it; an answer too, since every row of answers stays at or above the average), the one least tied
        // to the commander. Never a card held for any reason.
        const spare = sparePicks().find(x => { if (full(cuts, x.c)) return false; applyCut(x); const bad = newGap(before); undoCut(x); return !bad; });
        if (!spare) {
          // Last: the list must still get to 99 (zac's choice on a decision card, 7 Dec 2026 23:07 UTC, "Cut the top
          // Could go card"; the app picks rather than "pick that one yourself"). The card "Could go" names first, at any of
          // its tiers (plan-held and the last resort included), or the last resort when Could go is empty; never a
          // favourite or Keep. It says what it leaves, and Keep leaves it in.
          const fk = (input.forced || []).find(f => mainCards.some(m => m.key === f.key && m.cutQty < 1 && !keep.has(f.key)));
          const last = fk && !full(cuts, { key: fk.key }) ? { c: mainCards.find(m => m.key === fk.key), tier: 0, extraRole: null } : null;
          if (!last) { stop = cuts.length >= MAX_ROWS ? 'cap' : 'size'; break; }
          const lastWords = describeLast(last.c, fk.why, !!fk.kept); applyCut(last); push(cuts, lastWords, last.c.key);
          continue;
        }
        applyCut(spare); push(cuts, describeSpare(spare.c), spare.c.key);
        continue;
      }
      const words = describeCut(o);
      applyCut(o); push(cuts, words, o.c.key);
      continue;
    }
    if (total() < target) {
      // Open slots: an add alone. The rows that are 2 or more short come first.
      const clean = (x) => { if (full(adds, x.c)) return false; const was = { ...counts }; applyAdd(x); const bad = newGap(before); undoAdd(x, was); return !bad; };
      let slot = false;
      let o = gapAdds().find(clean);
      if (!o) { o = slotAdds().find(clean); slot = true; }
      if (!o) { if (adds.length >= MAX_ROWS) stop = 'cap'; break; }
      const words = describeAdd(o, slot);
      applyAdd(o); push(adds, words, o.c.key);
      continue;
    }
    // The right size: one add and its cut, kept only when the recount opens no new gap.
    const options = gapAdds();
    if (!options.length) break;
    let done = false;
    let capped = false;
    for (const a of options) {
      if (full(adds, a.c)) { capped = true; continue; }
      const words = describeAdd(a, false);
      const was = { ...counts };
      applyAdd(a);
      // A card cut for a role surplus never makes room for a card of that same role (ramp for ramp is no swap).
      const c = cutOptions().find(x => {
        if (x.extraRole && rowsFor(a.c).includes(x.extraRole)) return false;
        if (full(cuts, x.c)) { capped = true; return false; }
        applyCut(x); const bad = newGap(before); undoCut(x); return !bad;
      });
      if (!c) { undoAdd(a, was); continue; }
      const cutWords = describeCut(c, a.c.name);
      applyCut(c);
      push(adds, words, a.c.key);
      push(cuts, cutWords, c.c.key);
      done = true;
      break;
    }
    if (!done) { stop = capped ? 'cap' : 'pair'; break; }
  }

  for (const s of [...adds, ...cuts]) settle(s);

  // ---------- the recount ----------
  // Still short only when 2 or more under after the swaps: 1 under reads level on the bars ("1 under, fine").
  // Recounted from the rows after every swap, so a row an extra copy's cut left 2 short is said too (Board wipes 4 to 3
  // against 5 with a second Mjölnir), in the same words as a row that started short.
  const unmet = [...gaps.short.filter(g => need(g.key) >= GAP).map(g => ({ ...g, left: need(g.key) })),
    ...ROWS.map(k => ({ ...rows[k], key: k })).filter(g => !gaps.short.some(x => x.key === g.key) && -now(g.key) >= GAP).map(g => ({ ...g, left: -now(g.key) }))];
  const recount = ROWS.filter(touched).filter(k => added[k] !== cut[k]).map(k => ({ key: k, label: LABELS[k], before: rows[k].mine, after: count(k), avg: rows[k].avg }));
  const quiet = !gaps.short.length && !gaps.over.length && size.over === 0;
  // Rows still 2 or more over after the swaps: said plainly, since cutting only for a surplus is not done.
  const overLeft = ROWS.filter(k => now(k) >= GAP).map(k => ({ key: k, label: LABELS[k], count: count(k), avg: rows[k].avg }));
  // Why nothing else could go, from the cards that are left: the very rules the cut search used.
  // Short words: the plan already names the tribe when it is one of the plans ("your Dwarves and Equipment plans").
  const planNamesTribe = !!(plan && tribePlural && new RegExp(`\\b${tribePlural}\\b`, 'i').test(plan.value));
  const WHY_NOT = {
    role: 'a role you need',
    answers: 'your answers',
    plan: plan ? `your ${plan.value} ${plan.word}` : '',
    tribe: tribe && !planNamesTribe ? `your ${tribePlural}` : '',
    engine: `${cmdrShort}'s extra attacks`,
    type: 'a short card type',
    land: 'your lands',
    keep: 'keepers (protection, Game Changers, staples, Keep)',
    favourite: 'favourites',
    gap: 'a gap a cut would open',
  };
  const GROUP = { protect: 'keep', core: 'keep', kept: 'keep', lean: 'keep', plan: 'plan', tribe: planNamesTribe ? 'plan' : 'tribe' };
  const open = new Set(cutOptions(total() > target).map(o => o.c.key));
  const found = new Set();
  for (const c of mainCards) {
    if (cmdr.has(c.key) || c.cutQty >= (c.basic ? c.qty : 1)) continue;
    const b = blockedBy(c, total() > target ? 0 : 1);
    if (b === 'other') continue;
    const why = b || (open.has(c.key) ? 'gap' : c.type === 'Land' ? 'land' : now(c.type) < 0 ? 'type' : 'count');
    found.add(GROUP[why] || why);
  }
  // A card that would otherwise have gone (no role, nothing ties it to the commander, not in the average list) is
  // named beside the hold that keeps it, so "your Artifacts plan" says which card it keeps (Devastating Onslaught).
  const loose = (c) => !c.roles.length && !LAND_HELP.test(textOf(c)) && c.type !== 'Land' && untied(c);
  const keeps = {};
  for (const c of mainCards) {
    if (cmdr.has(c.key) || c.cutQty >= 1 || !loose(c)) continue;
    const b = blockedBy(c, total() > target ? 0 : 1);
    const g = GROUP[b] || b;
    if (['plan', 'tribe', 'engine', 'type'].includes(g)) (keeps[g] = keeps[g] || []).push(c.name.split(' // ')[0]);
  }
  const named = (k) => keeps[k] && keeps[k].length ? ` (${keeps[k].length > 2 ? `${keeps[k].slice(0, 2).join(', ')} and more` : keeps[k].join(' and ')})` : '';
  const blocked = Object.keys(WHY_NOT).filter(k => found.has(k) && WHY_NOT[k]).map(k => WHY_NOT[k] + named(k));
  // Cards nothing holds but that have no reason of their own to go (a role, a tie to the commander, a place in the
  // average list): a card type count alone never makes one go.
  const unforced = found.has('count');

  // A card offered without a cut (an idea, or an option for a row no swap could close): why it suits the list.
  const ideaOf = (c, kind, row = null) => {
    const why = ownWhy(c, row);
    if (c.side) why.push('In your sideboard.');
    { const w = wipesTribe(c); if (w) { if (why.length) why[0] = `${why[0]} ${w}`; else why.push(w); } }   // on the first line: seen without a click
    const less = !c.basic && lessPlayed(c);
    if (less) why.push('Less played: few decks run it, so opponents expect it less.');
    if (c.roles.length && c.cmc >= LATE && !CHEAPENS.test(textOf(c))) why.push(`It costs ${c.cmc} mana, so it comes late in a game.`);
    const b = backing(c, 0); if (b) why.push(b);
    return { kind, name: c.name, key: c.key, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card, side: !!c.side,
      share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null, lessPlayed: less, onPlan: onPlan(c), why };
  };

  // Nothing has to change: up to 4 ideas instead of "nothing to do". Cards not in the list, in its colours and
  // bracket, tied to this commander (EDHREC synergy 0.15 or more), played by few of its decks, and either using the
  // plan or answering other players' boards. They are ideas, not swaps: nothing is cut for them.
  const IDEA_SYNERGY = 0.15;
  const ideas = (!adds.length && !cuts.length && size.over <= 0 && !gaps.short.length)
    ? [...cands.values()]
      .filter(c => c.left > 0 && !c.basic && c.type !== 'Land' && allowed(c) && (c.synergy || 0) >= IDEA_SYNERGY && lessPlayed(c) && (interactive(c) || onPlan(c)))
      .map(c => ({ c, rank: [onPlan(c) ? 1 : 0, interactive(c), band(c), fewer(c)] }))
      .sort(byRank).slice(0, 4)
      .map(({ c }) => ideaOf(c, 'idea'))
    : [];
  // Rows still 2 or more short when no card of the list could make room: up to 3 cards that would fill each, so
  // the player can pick the cut themselves. These are options: the bars do not count them.
  const options = (stop === 'pair' || stop === 'size' || (stop === null && unmet.length && (adds.length || cuts.length)))
    ? (() => {
      const shown = new Set(adds.map(x => x.key));   // each card once, under the first row it fills
      const left = (k) => unmet.find(u => u.key === k)?.left || 0;
      const pool = gapAdds(left);
      return unmet.map(u => {
        const items = pool.filter(a => a.fills.includes(u.key) && !shown.has(a.c.key)).slice(0, 3);
        for (const a of items) shown.add(a.c.key);
        return { key: u.key, label: LABELS[u.key], left: u.left, items: items.map(a => ideaOf(a.c, 'option', u.key)) };
      }).filter(g => g.items.length);
    })()
    : [];
  // Still over size and no card stood out to go: up to 3 cards that could, for the player to pick. Only cards nothing
  // holds (off the plan, not of the tribe, not an engine, a favourite, a Keep or a card the commander's decks lean
  // on), and never a land. First a card with no role, then one with no tie to the commander. Only the forced cut (the
  // first of them, when the list is over size) takes one.
  const fillsRole = (c) => c.roles.length > 0 || LAND_HELP.test(textOf(c));
  const softGo = (c) => !cmdr.has(c.key) && c.cutQty < 1 && c.type !== 'Land' && c.type !== 'Other';
  let couldGo = total() > target
    ? mainCards
      .filter(c => !cmdr.has(c.key) && c.cutQty < 1 && c.type !== 'Land' && c.type !== 'Other' && c.type !== 'Planeswalker'
        && !/\/\/.*\bLand\b/.test(c.card.type_line || '') && !blockedBy(c, 0) && untied(c))
      // A card whose going leaves none of its rows 2 under the average first (it may be cut for the size).
      .map(c => ({ c, rank: [rowsFor(c).some(k => rows[k] && now(k) - 1 <= -GAP) ? 0 : 1, c.roles.length ? 0 : 1, untied(c) ? 1 : 0, -(c.synergy || 0)] }))
      .sort(byRank).slice(0, 3)
      .map(({ c }) => {
        const off = plan ? `Off your ${plan.value} ${plan.word}` : 'Off your plan';
        const what = ownWhy(c, null)[0] || '';
        const why = [`${off}${fillsRole(c) ? '' : ', and it fills no role'}.${what ? ` ${what}` : ''}`];
        const b = backing(c, stats.size); if (b) why.push(b);
        return { kind: 'couldgo', name: c.name, key: c.key, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card,
          share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null, why };
      })
    : [];
  // Still over size and every card left has a reason to stay (v16.9 plus one): name the 3 whose reason is weakest,
  // a role or a short count and nothing more (never a favourite, Keep, Game Changer, plan, tribe or engine card),
  // first one nothing ties to the commander, then the role the list runs most extra of. Each says what it would
  // leave short, so the player weighs it.
  let couldGoSoft = false;
  if (total() > target && !couldGo.length) {
    const surplus = (c) => Math.max(-99, ...c.roles.map(r => rows[r].mine - rows[r].avg));
    couldGo = mainCards
      // Never a card whose going would leave a role or its card type 2 short (Sol Ring as the only ramp).
      .filter(c => softGo(c) && !heldBy(c) && c.roles.every(r => now(r) - 1 > -GAP) && (!rows[c.type] || now(c.type) - 1 > -GAP)
        // Not a planeswalker, a spell with a land on its back, or an answer the answers rule holds.
        && c.type !== 'Planeswalker' && !/\/\/.*\bLand\b/.test(c.card.type_line || '')
        && !c.roles.some(r => INTERACT.includes(r) && now(r) <= (heldIn[r] || 0)))
      .map(c => ({ c, rank: [untied(c) ? 1 : 0, surplus(c), -(c.synergy || 0)] }))
      .sort(byRank).slice(0, 3)
      .map(({ c }) => {
        const r = [...c.roles].sort((a, b) => (rows[b].mine - rows[b].avg) - (rows[a].mine - rows[a].avg))[0];
        const tied = '';
        const hold = r ? `It is ${ONE[r]} (${LABELS[r]}: ${numbers(r, true)}); without it you would run ${count(r) - 1}` : LAND_HELP.test(textOf(c)) ? `It fetches lands (Lands: ${numbers('Land', true)})` : `It is ${ONE[c.type]} (${rowLine(c.type, true).replace(/\.$/, '')}); without it you would run ${count(c.type) - 1}`;
        const what = ownWhy(c, r || null)[0] || '';
        const why = [`${hold}${tied ? `, and ${tied}` : ''}.${what ? ` ${what}` : ''}`];
        const b = backing(c, stats.size); if (b) why.push(b);
        return { kind: 'couldgo', soft: true, name: c.name, key: c.key, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card,
          share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null, why };
      });
    // Still nothing: name the loosest cards kept only by the deck's plan (Devastating Onslaught under Artifacts),
    // saying what keeps each. Never a favourite, Keep, Game Changer, staple, protection, Dwarf,
    // engine, answer, planeswalker or a spell with a land on its back; never one that would leave a row 2 short.
    if (!couldGo.length) {
      const engineInList = mainCards.some(m => m.cutQty < m.qty && isEngine(m)) || cmdrCards.some(m => ENGINE.test(m.oracle_text || ''));
      const COPIES = /\btoken that's a copy of (?:equipped|enchanted|target|another) creature\b/i;
      couldGo = mainCards
        .filter(c => softGo(c) && heldBy(c) === 'plan' && !ofTribe(c) && !isEngine(c) && !LAND_HELP.test(textOf(c))
          // Never a card that works with one of his engines (Helm of the Host copies a creature each combat; with
          // Godo's extra combats that is his combo): a card that copies creatures stays while an engine is in the list.
          && !(engineInList && COPIES.test(textOf(c)))
          // A card that fills a role (Skullclamp draws) is not offered here; only the last resort may take one.
          && !c.roles.length
          && c.roles.every(r => now(r) - 1 > -GAP) && (!rows[c.type] || now(c.type) - 1 > -GAP)
          && c.type !== 'Planeswalker' && !/\/\/.*\bLand\b/.test(c.card.type_line || '')
          && !c.roles.some(r => INTERACT.includes(r)))
        .map(c => ({ c, rank: [c.roles.length ? 0 : 1, untied(c) ? 1 : 0, -(c.synergy || 0)] }))
        .sort(byRank).slice(0, 3)
        .map(({ c }) => {
          const held = 'plan';
          const hold = plan ? `Only your ${plan.value} ${plan.word} keep${plan.plans && plan.plans.length > 1 ? '' : 's'} it` : 'Only your plan keeps it';
          const what = ownWhy(c, null)[0] || '';
          const why = [`${hold}.${what ? ` ${what}` : ''}`];
          return { kind: 'couldgo', soft: true, held, name: c.name, key: c.key, qty: 1, type: c.type, roles: c.roles, cmc: c.cmc, card: c.card,
            share: c.share, decks: c.decks ?? null, of: c.of ?? null, synergy: c.synergy ?? null, why };
        });
    }
    couldGoSoft = couldGo.length > 0;
    for (const x of couldGo) settle(x);
  }
  for (const x of couldGo) x.inAvg = inAvg.has(x.key);
  // Two cards that say the same thing (Goldvein Pick and Sword of Wealth and Power both make a Treasure on combat
  // damage): the second and later ones add another line of their own, so no first line repeats in a view.
  {
    const seen = new Set();
    const lead = (x) => {
      if (!x.why?.length) return;
      if (!seen.has(x.why[0])) { seen.add(x.why[0]); return; }
      const t = String(x.card?.oracle_text || (x.card?.card_faces || []).map(f => f.oracle_text || '').join('\n')).replace(/\s*\([^)]*\)/g, '');
      const extra = t.split('\n').map(l => l.trim()).find(l => l && /[.:]/.test(l) && !x.why[0].includes(l.slice(0, 30)) && !/^Equip(?: \{|—)/.test(l) && !/^\{T\}: Add \{[A-Z]\}\.$/.test(l));
      if (extra) x.why[0] = `${x.why[0]} Also: "${quoteOf(extra)}"`;
      seen.add(x.why[0]);
    };
    for (const x of [...cuts, ...adds, ...ideas, ...options.flatMap(o => o.items), ...(couldGo || [])]) lead(x);
  }
  // Over size, nothing named, and the player kept what was: the card least tied to the commander among the rest,
  // so the list still ends at 99 (zac, 7 Dec 2026). Never a favourite, Keep, Game Changer, staple, Dwarf (the counted
  // type), attack engine, land, planeswalker, the commander or a card the app cannot read.
  const lastResort = total() > target && !couldGo.length ? (mainCards
    .filter(c => !cmdr.has(c.key) && c.cutQty < 1 && c.type !== 'Land' && c.type !== 'Other' && c.type !== 'Planeswalker'
      && !/\/\/.*\bLand\b/.test(c.card.type_line || '') && !keep.has(c.key) && !always.has(c.key)
      && !c.flags.gameChanger && !staple(c) && !ofTribe(c) && !isEngine(c) && !LAND_HELP.test(textOf(c))
      // Nor a protection card, one the commander's decks lean on, an answer, or one that would leave a row 2 short.
      && !protects(c) && !leanedOn(c) && !c.roles.some(r => INTERACT.includes(r))
      && c.roles.every(r => now(r) - 1 > -GAP) && (!rows[c.type] || now(c.type) - 1 > -GAP))
    .map(c => ({ c, rank: [inAvg.has(c.key) ? 0 : 1, -(c.synergy || 0), -(c.share || 0)] }))
    .sort(byRank)
    .map(({ c }) => ({ key: c.key, name: c.name, why: [`Every card left has a reason to stay, so this is the one least tied to ${cmdrShort} among the rest. ${ownWhy(c, c.roles[0] || null)[0] || ''}`.trim()] }))[0] || null) : null;
  // Rows the swaps left further under the average than the list started (a doubled card's extra copy can do it).
  const widened = ROWS.filter(k => count(k) < rows[k].mine && count(k) < rows[k].avg)
    .map(k => ({ key: k, label: LABELS[k], before: rows[k].mine, after: count(k), avg: rows[k].avg }));
  // Rows the swaps moved toward the average (first look 22: the top line says what the swap fixes).
  const narrowed = ROWS.filter(k => count(k) !== rows[k].mine
      && Math.abs(count(k) - rows[k].avg) < Math.abs(rows[k].mine - rows[k].avg))
    .map(k => ({ key: k, label: LABELS[k], before: rows[k].mine, after: count(k), avg: rows[k].avg }));
  return {
    gaps, size, adds, cuts, addQty, cutQty, unmet, stop, recount, couldGo, couldGoSoft, widened, narrowed, lastResort,
    cutsShort: Math.max(0, total() - target), slotsLeft: Math.max(0, target - total()),
    after: total(), sample, listed: stats.size, rough: sample > 0 && sample < SMALL_SAMPLE,
    quiet, tribe, tribePlural, tribePlan: !!tribeWords && plans.some(p => p.rx === tribeWords), cmdrShort, kept: keep.size, skipped: skip.size, overLeft, blocked, unforced, plan, ideas, options,
  };
}

// Who the commanders are, which colours the deck may use and how many cards the main deck should hold.
//   searched  the commander names the averages are for; pasted  the names in the paste's own Commander section
//   fallback  the colour identity EDHREC gives, used when no commander card could be looked up
// A paste's own commanders decide (they are the deck on screen); 99 cards for one commander, 98 for a pair.
export function frameOf({ searched = [], pasted = [], cards, fallback = null }) {
  const own = pasted.length ? pasted : searched;
  const colours = new Set();
  let known = false;
  for (const n of own) {
    const c = lookup(cards, n);
    if (c) { known = true; for (const x of c.color_identity || []) colours.add(x); }
  }
  return { commanders: [...searched, ...pasted], identity: known ? [...colours] : fallback, target: 100 - (own.length || 1) };
}

// "2 out, 2 in: you stay at 99 cards, and no swap opens a new gap or widens one."
export function countLine(r) {
  const t = r.size.target;
  if (!r.addQty && !r.cutQty) return '';
  const moves = r.cutQty && r.addQty ? `${r.cutQty} out, ${r.addQty} in` : r.addQty ? `${r.addQty} in, none out` : `${r.cutQty} out, none in`;
  const lands = r.after === t ? (r.size.total === t ? `you stay at ${t} cards` : `that brings you to ${t} cards`)
    : r.after > t ? `that leaves you at ${r.after} cards, ${r.after - t} over` : `that leaves you at ${r.after} cards, ${t - r.after} under`;
  const w = r.widened || [];
  // The rows the adds were picked for come first, so the gap an add fills is always named (first look 23, v8: the
  // Sword's Artifacts row was the fourth and went unsaid; strict 24: also when a doubled card widens a row).
  const own = new Set(r.adds.map(a => a.gap));
  const all = r.narrowed || [];
  const ownMoves = all.filter(x => own.has(x.key));
  if (w.length) {
    // The rows that moved away from the average, then each cut that moved them, named once (strict 24: one cut
    // filed under three rows was named three times): an extra copy goes because one copy stays; another goes to
    // reach the size (first look 23: Basilisk Collar's cut was blamed on the extra Swiftfoot Boots).
    const by = r.cuts.filter(c => w.some(x => c.type === x.key || (c.roles || []).includes(x.key)));
    const dup = by.filter(c => c.dup), other = by.filter(c => !c.dup);
    const parts = [];
    if (dup.length) parts.push(`the extra ${dup.map(c => frontFace(c.name)).join(' and ')} had to go`);
    if (other.length) parts.push(`${other.map(c => frontFace(c.name)).join(' and ')} went ${r.size.total > t ? `to get down to ${t}` : 'in a swap'}`);
    const cause = parts.length ? parts.join(', and ') : (r.size.total > t ? `the list had to get down to ${t}` : 'a swap left it there');
    const lead = ownMoves.length ? ` ${ownMoves.map(x => `${x.label} ${x.before} to ${x.after} (average ${x.avg})`).join(', ')}.` : '';
    return `${moves}: ${lands}.${lead} ${w.map(x => `${x.label} ${x.before} to ${x.after} (average ${x.avg})`).join(', ')}: ${cause}.`;
  }
  const n = [...ownMoves, ...all.filter(x => !own.has(x.key))].slice(0, Math.max(3, ownMoves.length));
  if (n.length) return `${moves}: ${lands}. ${n.map(x => `${x.label} ${x.before} to ${x.after} (average ${x.avg})`).join(', ')}. No swap opens a new gap or widens one.`;
  return `${moves}: ${lands}, and no swap opens a new gap or widens one.`;
}

// "every card left is held by a role you need, your Equipment plan or your lands"
function whyNot(r) {
  const b = r.blocked || [];
  const rest = 'has no reason of its own to go (a count alone is none)';
  if (!b.length) return r.unforced ? `no card left ${rest}` : 'no card is left that could go';
  const held = `every card left is held by ${b.length === 1 ? b[0] : `${b.slice(0, -1).join(', ')} or ${b[b.length - 1]}`}`;
  return r.unforced ? `${held}, or ${rest}` : held;
}

// What the suggestions could not do, said plainly.
export function leftoverLines(r) {
  const out = [];
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const still = r.unmet.map(u => `${LABELS[u.key]} (${u.left} more)`).join(', ');
  const swapped = r.adds.length || r.cuts.length;
  // Rows with cards below, and rows left with none (every card for them skipped): each said as it is.
  const withCards = r.unmet.filter(u => (r.options || []).some(o => o.key === u.key || o.items.some(i => i.type === u.key || (i.roles || []).includes(u.key))));
  const bare = r.unmet.filter(u => !withCards.includes(u));
  const pick = !withCards.length ? ''
    : (bare.length ? ` Cards that would fill ${withCards.map(u => LABELS[u.key]).join(' and ')} are below: you pick what goes. None is left for ${bare.map(u => LABELS[u.key]).join(' or ')}${r.skipped ? ' (tap Undo for any you skipped)' : ''}.`
      : ` Cards that would fill ${r.unmet.length === 1 ? 'it' : 'them'} are below: you pick what goes.`);
  const some = r.unmet.length === 1 ? 'it' : 'them';
  if (r.stop === 'cap') out.push('This is the first batch. Make these swaps, paste the new list and compare again for the rest.');
  else if (still && r.stop === 'pair') out.push(`Still short: ${still}. Nothing ${swapped ? 'else ' : ''}can make room: ${whyNot(r)}.${pick}`);
  else if (still && r.stop === 'size') out.push(`Still short: ${still}. Your list is over ${r.size.target}, so nothing comes in until a card goes.${pick}`);
  else if (still && pick) out.push(`Still short: ${still}.${pick}`);
  else if (still && r.skipped) out.push(`Still short: ${still}. The cards that would fill ${some} are skipped: tap Undo to see them.`);
  else if (still) out.push(`Still short: ${still}. Your sideboard and EDHREC's page hold no card for ${some} that fits your colours and bracket.`);
  if (r.cutsShort > 0 && r.stop !== 'cap') out.push(`Your list is still ${r.cutsShort} over ${r.size.target}. Nothing ${r.cuts.length ? 'else ' : ''}can go: ${whyNot(r)}. Pick ${r.cutsShort === 1 ? 'that one' : `those ${r.cutsShort}`} yourself${!r.couldGo?.length ? '' : r.couldGoSoft ? `: ${r.couldGo.length === 1 ? 'the card' : 'the cards'} with the weakest reason to stay ${r.couldGo.length === 1 ? 'is' : 'are'} below` : `: ${r.couldGo.length === 1 ? 'one that could go is' : `${r.couldGo.length} that could go are`} below`}.${r.kept && !r.couldGo?.length ? ' Or tap Undo and the app cuts again.' : ''}`);
  const over = (r.overLeft || []).map(o => `${o.label} (${o.count}, average ${o.avg})`).join(', ');
  if (over && r.stop !== 'cap' && (r.adds.length || r.cuts.length)) out.push(`Still over: ${over}. That alone is no reason to cut.`);
  if (r.slotsLeft > 0 && r.stop !== 'cap') out.push(`${plural(r.slotsLeft, 'slot')} still open: no card in your sideboard or on EDHREC's page fills a row you are under on.`);
  return out;
}

// The one line shown when there is nothing to cut or add.
export function quietLine(r) {
  if (r.adds.length || r.cuts.length) return '';
  if (r.quiet) return `No role, card type or land count is 2 or more off the average, and your list is the right size. Nothing has to change.${r.ideas?.length ? ' If you want to try something less expected, here are a few ideas: nothing has to go for them.' : ''}`;
  if (!r.gaps.short.length && r.size.over === 0) return `Nothing is 2 or more short, so there is nothing to add, and your list is the right size, so nothing has to go. Running more of something than the average is not a fault by itself.${r.ideas?.length ? ' If you want to try something less expected, here are a few ideas: nothing has to go for them.' : ''}`;
  return '';
}

// Suggestions in the order they are shown: grouped under the row they answer, groups in first-seen order.
// Each group: { id, title, items }.
export function grouped(list, result) {
  const out = [];
  for (const s of list) {
    let g = out.find(x => x.id === s.group);
    if (!g) {
      const title = s.group === 'slot' ? 'Room in your list'
        : s.group === 'room' ? (result?.adds?.length ? 'To make room' : `To get down to ${result?.size?.target || 99} cards`)
          : s.gapText;
      out.push(g = { id: s.group, title, items: [] });
    }
    g.items.push(s);
  }
  // The rows that were 2 or more off come first; "to make room" and open slots go last.
  const last = (g) => (g.id === 'room' || g.id === 'slot' ? 1 : 0);
  return out.sort((a, b) => last(a) - last(b));
}

// The cut and add list as plain text, for the clipboard.
export function swapsText(result) {
  const line = (x) => `${x.qty} ${x.name}`;
  const out = [];
  if (result.cuts.length) out.push('Cut', ...result.cuts.map(line));
  if (result.adds.length) out.push(...(out.length ? [''] : []), 'Add', ...result.adds.map(line));
  return out.join('\n');
}

// A spell with X in its cost says so ("X+2 mana" for Spiteful Banditry, "2X+1" for Devastating Onslaught): its mana
// value alone (2) would undersell it.
export const costWords = (s) => {
  // The front face only: At the Door's {X} on the back of An Unexpected Party is not its cost.
  const cost = String(s.card?.card_faces?.[0]?.mana_cost || s.card?.mana_cost || '').split(' // ')[0];
  const xs = (cost.match(/\{X\}/g) || []).length;
  if (!xs) return String(s.cmc);
  const x = xs === 1 ? 'X' : `${xs}X`;
  return s.cmc ? `${x}+${s.cmc}` : x;
};
