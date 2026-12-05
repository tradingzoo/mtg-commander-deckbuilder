// Build directions (EDHREC themes) and hidden gems. Pure functions: no page, no network.
import { BRACKETS, BUDGETS, rolesOf, frontFace } from './classify.js';

export const THEME_RE = /^[a-z0-9-]{2,60}$/;
export const GEM_RULES = { maxShare: 0.15, minSynergy: 0.03, minDecks: 3 };
// A direction needs at least this many decks before its own card stats are used for gems
// (at 15% of 20 decks a card would have to be in 3 or fewer decks to count, so small samples find nothing).
export const GEM_MIN_SAMPLE = 40;
export const SMALL_SAMPLE = 10;
// Below this many decks a direction's card list is too thin to say which cards define it.
export const TINY_SAMPLE = 5;

// The direction in an EDHREC link: .../commanders/dain-of-the-ancient-halls/upgraded/equipment -> "equipment".
// Any path part after the commander that is not a bracket, a budget or "decks".
export function themeFromInput(input) {
  const m = String(input || '').match(/edhrec\.com\/(?:commanders|average-decks|decks)\/[a-z0-9-]+((?:\/[a-z0-9-]+)*)/i);
  if (!m) return '';
  const parts = m[1].toLowerCase().split('/').filter(Boolean);
  return parts.find(p => !BRACKETS.includes(p) && !BUDGETS.includes(p) && p !== 'decks' && THEME_RE.test(p)) || '';
}

const share = (c) => (c && c.of > 0 ? c.decks / c.of : 0);
export const pct = (x) => `${Math.round(x * 100)}%`;

// Rows that move a lot between all decks and the direction.
// rows: [{label, a (all decks), b (direction), mv?}]; mv rows use 0.25, the rest 2 cards.
export function shifts(rows, limit = 6) {
  return rows
    .filter(r => Number.isFinite(r.a) && Number.isFinite(r.b))
    .map(r => ({ ...r, d: r.b - r.a, size: Math.abs(r.b - r.a) / (r.mv ? 0.125 : 1) }))
    .filter(r => Math.abs(r.d) >= (r.mv ? 0.25 : 2))
    .sort((x, y) => y.size - x.size || x.label.localeCompare(y.label))
    .slice(0, limit);
}

// Cards that set a direction apart: in at least 25% of its decks, at least 10 points above their share in all
// decks, ranked by how many times more often they show up here (so a staple everyone plays does not lead).
// A card missing from the all-decks list is under that list's lowest share (`floor`): "under 3% of all".
export function definingCards(themeCards, allCards, { limit = 8, minShare = 0.25, minBoost = 0.1, exclude = [] } = {}) {
  const list = allCards || [];
  const all = new Map(list.map(c => [c.name.toLowerCase(), share(c)]));
  const floor = list.length ? Math.max(0.01, Math.min(...list.map(share).filter(x => x > 0))) : 0.01;
  const skip = new Set(exclude.map(n => frontFace(n).toLowerCase()));
  return (themeCards || [])
    .filter(c => share(c) >= minShare && !skip.has(frontFace(c.name).toLowerCase()))
    .map(c => {
      const known = all.has(c.name.toLowerCase());
      const everywhere = known ? all.get(c.name.toLowerCase()) : floor;
      return { ...c, here: share(c), everywhere, under: !known, times: share(c) / Math.max(everywhere, 0.01) };
    })
    .filter(c => c.here - c.everywhere >= minBoost)
    .sort((x, y) => y.times - x.times || y.here - x.here || x.name.localeCompare(y.name))
    .slice(0, limit);
}

const BASICS = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes',
  'snow-covered plains', 'snow-covered island', 'snow-covered swamp', 'snow-covered mountain', 'snow-covered forest']);

// Lesser-played cards that are still tied to the commander: under 15% of decks, synergy at least +3%,
// at least 3 decks. Best synergy first, then lift. Never sorted by how many decks play a card.
export function gems(cards, { maxShare = GEM_RULES.maxShare, minSynergy = GEM_RULES.minSynergy, minDecks = GEM_RULES.minDecks, exclude = [] } = {}) {
  const skip = new Set(exclude.map(n => frontFace(n).toLowerCase()));
  return (cards || [])
    .filter(c => c && c.name && c.of > 0)
    .filter(c => !BASICS.has(c.name.toLowerCase()) && !skip.has(frontFace(c.name).toLowerCase()))
    .filter(c => share(c) < maxShare && c.decks >= minDecks && c.synergy >= minSynergy)
    .map(c => ({ ...c, share: share(c) }))
    .sort((x, y) => y.synergy - x.synergy || (y.lift ?? 0) - (x.lift ?? 0) || x.name.localeCompare(y.name));
}

// Which card stats the gems come from: the direction's own when it has enough decks, else all decks.
export function gemSource({ theme, themeDecks, themeCards, allCards }) {
  if (!theme) return { cards: allCards || [], fromAll: false };
  if (themeDecks >= GEM_MIN_SAMPLE) return { cards: themeCards || [], fromAll: false };
  return { cards: allCards || [], fromAll: true };
}

// "Table politics": cards that hand other players choices, cards or reasons to fight someone else.
const POLITICS = new RegExp([
  '\\bvot(?:e|es|ed|ing)\\b', '\\bgoad(?:s|ed)?\\b', '\\bmonarch\\b', '\\bthe initiative\\b',
  'each opponent may', 'each other player may', 'any opponent may', 'an opponent of your choice',
  'target opponent (?:gains control|creates|draws|may)',
  'each player (?:draws|creates|may|gains|returns)',
  '\\bgift an? \\w+', '\\bfor each opponent who\\b',
].join('|'), 'i');

// Why a card makes games more interactive for the table, as short reasons ([] when it doesn't).
export function interactiveTags(card) {
  if (!card || !card.oracle_text) return [];
  const roles = rolesOf(card);
  const tags = [];
  if (roles.has('Removal') || roles.has('Board wipes') || roles.has('Counterspells')) {
    tags.push('Answers threats');
    const instant = /\bInstant\b/.test(card.type_line || '') || /(?:^|\n)Flash\b|\bhas flash\b/i.test(card.oracle_text);
    if (instant) tags.push('At instant speed');
  }
  if (POLITICS.test(card.oracle_text)) tags.push('Table politics');
  return tags;
}

// The word a direction is about, as it shows on cards: "Dwarves" -> "dwarf", "Extra Combats" -> "extra combat",
// "+1/+1 Counters" -> "+1/+1 counter". '' when cards don't print the name (Aggro, Go Wide, Voltron ...).
const IRREGULAR = { dwarves: 'dwarf', elves: 'elf', wolves: 'wolf', werewolves: 'werewolf', legends: 'legendary', spellslinger: '', lifegain: '', burn: '', 'go wide': '', aggro: '', control: '', midrange: '', voltron: '', stax: '', combo: '', 'big mana': '', 'group hug': '', politics: '' };
export function themeWord(value) {
  const v = String(value || '').toLowerCase().trim();
  if (!v || v in IRREGULAR) return IRREGULAR[v] ?? '';
  const words = v.split(/\s+/);
  const last = words.pop();
  const one = IRREGULAR[last] || (/ies$/.test(last) ? last.replace(/ies$/, 'y') : /(?:ss|us)$/.test(last) ? last : last.replace(/s$/, ''));
  return [...words, one].join(' ');
}

// True when a card's type line or rules text names the direction's word ("Equipment", "Dwarf", "Treasure").
export function mentions(card, word) {
  if (!card || !word) return false;
  const esc = word.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const re = new RegExp(`(?:^|[^a-z])${esc}(?:s|es)?(?![a-z])`, 'i');
  return re.test(card.type_line || '') || re.test(card.oracle_text || '');
}
