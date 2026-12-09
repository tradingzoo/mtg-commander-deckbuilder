// Deck in, plan out: the logic behind the "Your deck plan" block (plan-view.js draws it). No page code here, so
// every rule is unit tested (test/plan.test.js). It reads what the page already worked out: EDHREC's directions for
// the commander, the cut and add result (swaps.js) and the hidden gems rule (directions.js). It invents nothing.
import { frontFace, rolesOf } from './classify.js';
import { PLAN_WORDS, usesPlan, swapKey, LABELS } from './swaps.js';
import { gems, gemSource, interactiveTags, themeWord, mentions } from './directions.js';

export const LEAD = 3;          // a direction leads only when it is MORE than this many cards ahead (swaps.js CLOSE)
export const MIN_CARDS = 5;     // a list "uses" a direction from this many cards
export const MIN_DECKS = 30;    // EDHREC needs this many decks of a direction before the page switches to it
export const BLOCK = 3;         // swaps locked per block of test games (TEST-RULES.md: "propose at most 3 swaps")
export const GAMES = 5;         // games in one block
export const MAX_SHOWN = 5;     // cuts or adds shown in the plan; the rest are one tap away in Cut / add
export const MAX_GEMS = 3;

const lc = (s) => frontFace(String(s || '')).toLowerCase();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const num = (n) => Number(n || 0).toLocaleString('en-US');
const card = (cards, name) => (cards && typeof cards.get === 'function' ? cards.get(lc(name)) || cards.get(String(name).toLowerCase()) : null) || null;

// Does this card use the direction? The cut and add engine's own reading where it has one (Equipment, Dwarves,
// Treasure, Tokens ...), else the direction's word on the card's type line or in its text (Goblins, Dragons ...).
// Directions whose name cards never print (Aggro, Voltron, Spellslinger ...) cannot be counted: null.
// Legends and Historic are left out, as in swaps.js: "Legendary" on a type line says nothing about a plan, and
// every Dáin list would read as a Legends deck.
const UNCOUNTED = new Set(['legends', 'legendary', 'historic']);
export function counter(theme) {
  if (UNCOUNTED.has(theme.slug) || UNCOUNTED.has(String(theme.value || '').toLowerCase())) return null;
  if (PLAN_WORDS[theme.slug]) return (c) => usesPlan(c, theme.slug);
  const word = themeWord(theme.value);
  return word ? (c) => mentions(c, word) : null;
}

// The commander's top EDHREC directions, each with how many cards of the main deck use it (the commander left out),
// most cards first. Two directions read by the same words (Tokens and Go Wide) count once, under the bigger one.
//   themes  [{ slug, value, count }] most decks first; main [{ qty, name }]; cards Map(lowercase name -> card)
export function deckDirections({ themes = [], main = [], cards, commanders = [], top = 5 }) {
  const cmdr = new Set(commanders.map(lc));
  const seen = new Set();
  const out = [];
  for (const t of themes.slice(0, top)) {
    const uses = counter(t);
    if (!uses) continue;
    const sig = PLAN_WORDS[t.slug] ? String(PLAN_WORDS[t.slug]) : `w:${themeWord(t.value)}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    let n = 0;
    for (const e of main) {
      if (cmdr.has(lc(e.name))) continue;
      const c = card(cards, e.name);
      if (c && uses(c)) n += e.qty || 1;
    }
    out.push({ slug: t.slug, value: t.value, count: Number(t.count) || 0, cards: n });
  }
  return out.sort((a, b) => b.cards - a.cards || b.count - a.count);
}

// The direction to switch the page to, or why not:
//   { pick }                    the list's lead direction: 5+ cards, 30+ EDHREC decks, more than 3 cards ahead
//   { why: 'picked' }           the player picked a direction already: it is never overridden
//   { why: 'close', dirs }      two directions within 3 cards of each other: both are shown, the page stays on all decks
//   { why: 'small', lead }      the lead direction has too few EDHREC decks to compare against
//   { why: 'none' }             no direction has 5 cards in the list
export function pickDirection(dirs, { picked = false } = {}) {
  if (picked) return { why: 'picked' };
  const used = dirs.filter(d => d.cards >= MIN_CARDS);
  if (!used.length) return { why: 'none' };
  const [lead, next] = used;
  if (next && lead.cards - next.cards <= LEAD) return { why: 'close', dirs: used.filter(d => d.cards >= lead.cards - LEAD) };
  if (lead.count < MIN_DECKS) return { why: 'small', lead };
  return { pick: lead };
}

// Up to 3 hidden gems for the direction on screen, by the Gems block's own rule (directions.js), that are not in the
// list and not already an add. Those that make games more interactive come first; the order is otherwise kept.
//   data      the /api/edhrec answer on screen (its theme, cards and deck count)
//   allCards  all decks' card stats when a direction is on screen ([] otherwise)
export function planGems({ data, allCards = [], cards, main = [], adds = [], commanders = [], limit = MAX_GEMS }) {
  const src = gemSource({ theme: data?.theme || null, themeDecks: Number(data?.commander?.num_decks) || 0,
    themeCards: data?.cards || [], allCards: data?.theme ? (allCards.length ? allCards : data?.cards || []) : data?.cards || [] });
  const have = new Set([...main, ...adds].map(e => swapKey(e.name)));
  const list = gems(src.cards, { exclude: commanders })
    .filter(g => !have.has(swapKey(g.name)))
    .map(g => ({ ...g, card: card(cards, g.name), fromAll: src.fromAll }))
    .map(g => ({ ...g, tags: interactiveTags(g.card) }));
  const interactive = list.filter(g => g.tags.length);
  return [...interactive, ...list.filter(g => !g.tags.length)].slice(0, limit);
}

// The swaps as a test: the cut and add result split into blocks of at most 3 pairs. Cuts the list needs for size (and
// an extra copy) and adds for open slots always go in the first block, since the list must be legal and full to play.
// Each pair is an add and the cut the engine made room with (forAdd), in the engine's own order, so the first block is
// exactly the list after the engine's first steps: no row it checked opens a new gap.
export function blocks(result, { size = BLOCK } = {}) {
  const cuts = (result?.cuts || []).map(c => ({ ...c, left: c.qty || 1 }));
  const adds = result?.adds || [];
  const pairs = [];
  const slots = [];
  for (const a of adds) for (let i = 0; i < (a.qty || 1); i++) {
    const add = { ...a, qty: 1 };
    let c = cuts.find(x => x.left > 0 && x.forAdd && swapKey(x.forAdd) === swapKey(a.name));
    // Two cuts of the same basic land merge into one row ("2 Mountain") that names only the first add it made room for.
    if (!c) c = cuts.find(x => x.left > 0 && x.forAdd && x.basic && (x.qty || 1) > 1 && x.left < (x.qty || 1));
    if (c) { c.left -= 1; pairs.push({ add, cut: c }); } else slots.push(add);
  }
  const forced = cuts.filter(c => c.left > 0).map(c => ({ ...c, qty: c.left }));
  const one = (x) => ({ ...x, qty: 1 });
  const first = pairs.slice(0, size);
  const later = pairs.slice(size);
  const merge = (list) => {
    const out = [];
    for (const x of list) { const had = out.find(y => swapKey(y.name) === swapKey(x.name)); if (had) had.qty += x.qty; else out.push({ ...x }); }
    return out;
  };
  return {
    now: { cuts: merge([...forced, ...first.map(p => one(p.cut))]), adds: merge([...slots, ...first.map(p => p.add)]), pairs: first.length, forced: forced.reduce((n, c) => n + c.qty, 0), slots: slots.length, list: first },
    later: { cuts: merge(later.map(p => one(p.cut))), adds: merge(later.map(p => p.add)), pairs: later.length },
  };
}

// What to watch for a card that comes in, from the row it was added for (its role or card type), never from how
// many decks play it. "Every add must do something on its own" (TEST-RULES.md) is the fallback question.
const WATCH = {
  Ramp: 'did it come down early and let you cast something bigger a turn sooner?',
  'Card draw': 'did it refill your hand when you were running low?',
  Removal: 'did it answer a threat that mattered, at a fair price?',
  'Board wipes': 'when you cast it, were you behind on board, and did it leave you ahead?',
  Counterspells: 'did you leave mana up for it, and was what it stopped worth that?',
  Tutors: 'what did it find, and did that card win or save a game?',
  Land: 'did it give you the colour you needed on time, and did you hit a land drop every turn up to turn 4?',
};
export function watchLine(add, { plan = null, theme = null } = {}) {
  const name = String(add.name).split(' // ')[0];
  const row = add.gap && WATCH[add.gap] ? add.gap : (add.roles || []).find(r => WATCH[r]) || (add.type === 'Land' ? 'Land' : null);
  if (row) return `${name}: ${WATCH[row]}`;
  // The direction on screen first (Goblins for Krenko), then the plans the cut and add engine reads (Tokens).
  const uses = theme && add.card ? counter(theme) : null;
  if (uses && uses(add.card)) return `${name}: did it work with your ${theme.value} cards, or sit waiting for them?`;
  // Only the plan the card itself uses (Gimli's Axe: Equipment, not "Dwarves and Equipment").
  const own = plan && add.card ? (plan.plans || []).find(p => usesPlan(add.card, p.slug, p.rx)) : null;
  if (own) return `${name}: did it work with your ${own.value} cards, or sit waiting for them?`;
  if (add.type === 'Creature') return `${name}: did it stick on the board and do its job before it died?`;
  return `${name}: did it do something on its own the turn you played it?`;
}

// What the list is short of and over on against the average it is measured against: the rows 2 or more off.
//   "Short: Board wipes 3 (average 5), Lands 34 (average 36). Over: Artifacts 19 (average 15)."
export function gapSummary(result) {
  const g = result?.gaps || {};
  const part = (rows) => rows.map(r => `${LABELS[r.key] || r.key} ${r.mine} (average ${r.avg})`).join(', ');
  const out = [];
  if (g.short?.length) out.push(`Short: ${part(g.short)}.`);
  if (g.over?.length) out.push(`Over: ${part(g.over)}.`);
  return out.length ? out.join(' ') : 'No role, card type or land count is 2 or more off the average.';
}

// A gem in a line: why it makes games more interactive (if it does), then the line of its own text that does that job,
// reminder text left out. A mode header ("Choose one —"), an "as it enters, choose" line or a bare keyword line is
// never the quote (strict 2: "Choose one —" said nothing).
const ANSWER = /\b(?:destroys? (?:target|each|all|up to|another)|exiles? (?:target|each|all|up to|another target)|deals? (?:(?:\d+|X|that much) )?damage to (?:any|target|each)|counter target|fights? (?:up to one )?(?:target|another)|return (?:target|up to)[^.]* to (?:its|their) owner's hand|(?:each opponent|target (?:player|opponent)) sacrifices)\b/i;
const TALK = /\b(?:vot(?:e|es|ing)|goad|monarch|initiative|each opponent may|each other player may|each player (?:draws|creates|may))\b/i;
const EMPTY = /(?:—|:)\s*$|^choose (?:one|two|three|any|up to)\b|\benters, choose\b|^as [^,]+ enters, choose\b/i;
const KEYWORDS = /^[A-Z][a-z]+(?: [a-z]+)?(?: (?:\d+|X|(?:\{[^}]+\})+))?(?:, [a-z]+(?: [a-z]+)?(?: (?:\d+|X|(?:\{[^}]+\})+))?)*$/;   // "Haste", "Flying, trample", "Devour 1", "Ward {2}"
const EMPTY_SENTENCE = /^choose (?:a|an|one|two|three|any|up to)\b|\benters, choose\b|^as an additional cost to cast this spell\b/i;
// The sentences of one line of rules text, each whole (a quote inside one is never split).
function sentences(line) {
  const out = [];
  let rest = String(line || '').trim();
  while (rest) { const s = firstSentence(rest); out.push(s); rest = rest.slice(s.length).trim(); }
  return out;
}
// A sentence that points back to the one before it ("deals that much damage", "of the chosen type") is quoted
// with it, so it says something alone (first look 4: Last-Ditch Effort).
const POINTS_BACK = /\b(?:that much|the chosen|this way|those (?:cards|creatures|permanents)|the sacrificed)\b/i;
// A gem's role line: a board wipe says so, with the list's count when it runs short of them (first look 4).
const WIPE_WORDS = { 'Board wipes': 'a board wipe', Counterspells: 'a counterspell' };
export function gemLine(g, { gaps } = {}) {
  const c = g.card || {};
  const raw = String(c.oracle_text || c.card_faces?.[0]?.oracle_text || '');
  // Every line keeps its place, so a sentence can bring the one before it, even from the line above (Door of
  // Destinies: "As it enters, choose a creature type." then "Whenever you cast a spell of the chosen type …").
  const lines = raw.replace(/\s*\([^)]*\)/g, '').split('\n')
    .map(x => x.replace(/^•\s*/, '').replace(/^[A-Z][^—.]{0,40} — (?=[A-Z])/, '').trim()).filter(Boolean);
  const tags = g.tags || [];
  const want = tags.includes('Answers threats') ? ANSWER : tags.includes('Table politics') ? TALK : null;
  // The sentence that does the job the tag names (Kindred Judgment: "Destroy all creatures that aren't of the chosen
  // type."); else the first sentence that says something. Never a lone "Choose a …" or extra-cost sentence.
  const all = lines.flatMap(l => sentences(l).map(s => ({ s, line: l }))).map((x, i, arr) => ({ ...x, prev: i ? arr[i - 1].s : '' }));
  const usable = all.filter(x => !EMPTY.test(x.line) && !KEYWORDS.test(x.line) && !EMPTY_SENTENCE.test(x.s));
  const hit = (want && usable.find(x => want.test(x.s))) || usable[0] || null;
  let quote = hit ? (hit.prev && !/(?:—|:)\s*$/.test(hit.prev) && POINTS_BACK.test(hit.s) ? `${hit.prev} ${hit.s}` : hit.s) : '';
  if (quote.length > 220) quote = `${quote.slice(0, 217).replace(/\s+\S*$/, '')}…`;
  let roles = new Set();
  try { roles = rolesOf(c); } catch { /* a card without rules text */ }
  const kind = Object.keys(WIPE_WORDS).find(k => roles.has(k));
  let head = tags.length ? `Makes games more interactive: ${[kind ? WIPE_WORDS[kind] : '', ...tags.map(t => t.toLowerCase())].filter(Boolean).join(', ')}.` : '';
  const short = kind && (gaps?.short || []).find(r => r.key === kind);
  if (short) head += ` Your list runs ${short.mine} ${short.mine === 1 ? LABELS[kind].toLowerCase().replace(/s$/, '') : LABELS[kind].toLowerCase()}, the average ${short.avg}.`;
  return [head, quote ? `"${quote.replace(/["“”]/g, "'")}"` : (c.type_line || '')].filter(Boolean).join(' ');
}

// The test plan for the first block: lock, what to watch, and the rule for the end of the block.
export function testPlan(result, { theme = null } = {}) {
  const b = blocks(result);
  const lines = [];
  const now = b.now;
  const moves = now.adds.length + now.cuts.length;
  if (!moves) {
    lines.push(`Lock your list as it is for ${GAMES} games. Change nothing until game ${GAMES} is done.`);
  } else {
    const parts = [];
    if (now.pairs) parts.push(plural(now.pairs, 'swap'));
    if (now.forced) parts.push(`${plural(now.forced, 'cut')} to get to ${result.size?.target || 99} cards`);
    if (now.slots) parts.push(`${plural(now.slots, 'add')} for open slots`);
    lines.push(`Make ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}, then lock the list for ${GAMES} games. Change nothing until game ${GAMES} is done.`);
  }
  const watch = now.adds.slice(0, 5).map(a => watchLine(a, { plan: result?.plan, theme }));
  if (now.cuts.length) {
    const names = now.cuts.map(c => String(c.name).split(' // ')[0]);
    watch.push(`Out: ${names.join(', ')}. Note any game where you wished you still had ${names.length === 1 ? 'it' : 'one of them'}.`);
  }
  watch.push('Note every card that sat in your hand for 2 turns or more without being cast.');
  const end = [
    `After game ${GAMES}: a card drawn in 2 or more games that sat in hand or did nothing in 2 of them is a cut to try next. A card you never drew is no data yet.`,
    'Put a cut card back if you missed it in 2 or more games. Removal and protection are judged on games against real players, not bots alone.',
  ];
  if (b.later.pairs) end.push(`Next block: the other ${plural(b.later.pairs, 'swap')} (${b.later.adds.map(a => String(a.name).split(' // ')[0]).join(', ')} in), if the first ones held up.`);
  return { lead: lines[0], watch, end, blocks: b };
}

// The main deck once the first block's swaps are made, basics merged ("2 Mountain" + "1 Mountain" = "3 Mountain").
export function newList(main = [], { cuts = [], adds = [] } = {}) {
  const out = [];
  for (const e of main) {
    const had = out.find(x => swapKey(x.name) === swapKey(e.name));
    if (had) had.qty += e.qty || 1; else out.push({ qty: e.qty || 1, name: e.name });
  }
  for (const c of cuts) {
    const had = out.find(x => swapKey(x.name) === swapKey(c.name));
    if (had) had.qty -= c.qty || 1;
  }
  for (const a of adds) {
    const had = out.find(x => swapKey(x.name) === swapKey(a.name));
    if (had) had.qty += a.qty || 1; else out.push({ qty: a.qty || 1, name: a.name });
  }
  return out.filter(x => x.qty > 0);
}

// A card's first reason from the cut and add block, short: its first sentence (a quote from its rules text is kept
// whole, never cut inside), never EDHREC's numbers alone.
const BACKING = /decks with this commander run it|EDHREC lists for this commander/;
export function firstSentence(text) {
  const t = String(text || '').trim();
  let quote = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '"' || ch === '\u201c' || ch === '\u201d') {
      quote = ch === '\u201c' ? true : ch === '\u201d' ? false : !quote;
      // A quote that ends its sentence ('… menace." It fits') ends the first sentence there.
      if (!quote && /[.!?]/.test(t[i - 1] || '') && (i + 1 >= t.length || (/\s/.test(t[i + 1]) && /["\u201cA-Z]/.test(t[i + 2] || '')))) return t.slice(0, i + 1);
      continue;
    }
    if (quote || !/[.!?]/.test(ch)) continue;
    let j = i + 1;
    if (t[j] === '"' || t[j] === '\u201d') { j++; }
    if (j >= t.length) return t;
    if (/\s/.test(t[j]) && /["\u201cA-Z]/.test(t[j + 1] || '')) return t.slice(0, j);
  }
  return t;
}
export const WHY_MAX = 200;   // characters: a second sentence joins the first only while the line stays this short
export function shortWhy(s) {
  // A quoted mode keeps its words, not its bullet and name ('"• Befriend Them — Create two …' -> '"Create two …').
  const lead = ((s.why || []).find(w => w && w !== 'In your sideboard.' && !BACKING.test(w)) || '')
    .replace(/(["\u201c])•\s*[^"\u201d—.]{1,40} — /g, '$1');
  let out = firstSentence(lead);
  let rest = lead.slice(out.length).trim();
  // "To make room for X." alone says nothing about the card itself: its next sentence always joins it.
  const must = /^To make room for [^.]+\.$/.test(out);
  for (let i = 0; i < 2 && rest; i++) {
    const next = firstSentence(rest);
    if (!(must && i === 0) && out.length + 1 + next.length > WHY_MAX) break;
    out = `${out} ${next}`;
    rest = rest.slice(next.length).trim();
    if (!must) break;
  }
  return out;
}

// A share as the Gems block writes it: one decimal under 20%, rounded down, so 14.9% never reads as the 15% limit.
export const shareText = (x) => (x < 0.2 ? `${(Math.floor(x * 1000) / 10).toFixed(1).replace(/\.0$/, '')}%` : `${Math.round(x * 100)}%`);

// The direction line, in words.
export function directionLine({ choice, dirs = [], theme = null, auto = false, decks = 0 }) {
  const list = dirs.filter(d => d.cards >= MIN_CARDS).slice(0, 3).map(d => `${d.value} (${d.cards})`);
  const uses = list.length ? `Your list: ${list.join(', ')} cards.` : '';
  if (theme) {
    const mine = dirs.find(d => d.slug === theme.slug);
    const count = mine ? ` Your list runs ${plural(mine.cards, `${theme.value} card`)}.` : '';
    return auto
      ? `Your list is built around ${theme.value}, so everything here is measured against ${num(decks)} ${theme.value} decks.${count}`
      : `You picked ${theme.value}: everything here is measured against those ${num(decks)} decks.${count}`;
  }
  if (choice?.why === 'close') return `Your list runs ${choice.dirs.map(d => `${d.value} (${d.cards})`).join(' and ')} about evenly, so this compares against all ${num(decks)} decks. Pick one in Directions to measure against it.`;
  // A clear lead while the page is on all decks: the player chose all decks, or the list was pasted rather than
  // imported. Say so; never "no direction stands out".
  if (choice?.pick) return `Your list leans on ${choice.pick.value} (${plural(choice.pick.cards, 'card')}), but this compares against all ${num(decks)} decks. Pick ${choice.pick.value} in Directions to measure against it.`;
  if (choice?.why === 'small') return `Your list leans on ${choice.lead.value} (${choice.lead.cards} cards), but EDHREC has only ${plural(choice.lead.count, 'deck')} built that way, too few to compare against, so this uses all ${num(decks)} decks.`;
  return `No one direction stands out in your list, so this compares against all ${num(decks)} decks.${uses ? ` ${uses}` : ''}`;
}

// The whole plan as plain text, for Copy.
export function planText(p) {
  const out = [`Deck plan: ${p.title}`, '', 'Direction', p.direction, ''];
  const sect = (head, items, line) => { if (items.length) out.push(head, ...items.map(line), ''); };
  if (p.gaps) out.push('Against the average', p.gaps, '');
  sect('Cut', p.cuts, (c) => `- ${c.qty > 1 ? `${c.qty} ` : ''}${c.name}: ${c.why}`);
  sect('Add', p.adds, (a) => `- ${a.qty > 1 ? `${a.qty} ` : ''}${a.name}: ${a.why}`);
  if (!p.cuts.length && !p.adds.length) out.push('Cuts and adds', p.quiet || 'Nothing to cut or add.', '');
  sect('Hidden gems to try', p.gems, (g) => `- ${g.name}${g.tags.length ? ` (${g.tags.join(', ')})` : ''}`);
  out.push('Test plan', p.test.lead, ...p.test.watch.map(w => `- ${w}`), ...p.test.end);
  return out.join('\n');
}

export { LABELS };
