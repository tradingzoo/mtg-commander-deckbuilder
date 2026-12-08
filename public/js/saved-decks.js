// Saved decks: the rules for keeping named decklists in the browser's storage.
// There is no page code in here, so `npm test` can check every rule. The storage is always handed in.
// The page side is deck-tools.js.
import { parseDeckSections, BRACKETS, BUDGETS } from './classify.js';

export const STORE_KEY = 'cdb.decks';          // the one storage entry the decks are kept in
export const BROKEN_KEY = 'cdb.decks.broken';  // where an unreadable entry is copied before anything writes over it
export const VERSION = 1;
export const MAX_NAME = 60;      // characters in a deck name
export const MAX_TEXT = 60000;   // characters of pasted list kept
export const MAX_DECKS = 200;

// A saved deck is a plain object:
//   { id, name, text, input, commander, colors, slug, bracket, budget, theme, themeName, cards, saved, priced }
// text is the pasted list exactly as typed and input the commander box as typed. colors holds some of the
// letters W U B R G, slug is EDHREC's name for the commander, cards counts the commander and the main deck,
// and saved is an ISO time. priced is null, or { usd, at, missing }: the total, when it was looked up and
// how many cards had no price. theme is the build direction it was saved at: EDHREC's slug for it, such as
// "equipment", '' for all decks, or null when it is not known (decks saved before directions were kept).
// themeName is the direction's name as EDHREC writes it ("Equipment"), '' when there is none.

const COLORS = ['W', 'U', 'B', 'R', 'G'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NO_TIME = new Date(0).toISOString();   // time 0 stands for a time that is not known

const str = (v) => (typeof v === 'string' ? v : '');
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isWhole = (v) => Number.isInteger(v) && v >= 0;
// The page puts ids inside CSS names, so only letters and digits will do.
const isId = (v) => typeof v === 'string' && /^[A-Za-z0-9]+$/.test(v);

// Cuts text to a length. An emoji takes two places, so a cut that would leave half of one drops it whole.
function cut(text, max) {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max);
}

// A letter, the time and a few random characters. `taken` is the set of ids already in use.
function newId(taken) {
  for (;;) {
    const id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    if (!taken.has(id)) return id;
  }
}

// Only the ISO spelling of a time is read ("2026-12-04T09:30:00.000Z"). Browsers disagree about every other
// spelling, and some of them read plain words that end in a number as a date.
const ISO_TIME = /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/;

// The time as a number, or NaN when it is not a time.
function timeOf(value) {
  if (value instanceof Date) return value.getTime();
  return typeof value === 'string' && ISO_TIME.test(value) ? Date.parse(value) : NaN;
}

const isoOf = (time) => (Number.isNaN(time) ? NO_TIME : new Date(time).toISOString());

// The day on this device's own calendar, as a count of days. Two times are compared by these, so a change
// of the clocks between them cannot move "yesterday".
const dayNumber = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

// Newest save first. Decks saved at the same moment keep the order they came in.
function newestFirst(decks) {
  const at = (d) => timeOf(d.saved) || 0;
  return decks.slice().sort((a, b) => at(b) - at(a));
}

function cleanColors(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    if (COLORS.includes(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

// EDHREC's direction slugs are lower-case words joined by hyphens.
const THEME_SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const cleanTheme = (v) => (v === '' || (typeof v === 'string' && THEME_SLUG.test(v)) ? v : null);

// The fields that are typed or come from the search, each forced to its type and limits.
// A save and a read both go through here, so they follow the same rules.
function cleanFields(x) {
  return {
    name: cleanName(x.name),
    text: cut(str(x.text), MAX_TEXT),
    input: str(x.input),
    commander: str(x.commander),
    colors: cleanColors(x.colors),
    slug: str(x.slug),
    bracket: BRACKETS.includes(x.bracket) ? x.bracket : '',
    budget: BUDGETS.includes(x.budget) ? x.budget : '',
    theme: cleanTheme(x.theme),
    themeName: cleanTheme(x.theme) ? cut(str(x.themeName).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(), 40).trimEnd() : '',
  };
}

// The direction's name for a line about the deck: "All decks" for a deck saved at all decks, '' when it is not known.
export function directionName(deck) {
  if (deck?.theme === '') return 'All decks';
  if (!deck?.theme) return '';
  return deck.themeName || deck.theme.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// A price is kept only when its total makes sense. Its time stays as it was written when it is a real
// time; one that cannot be read becomes "not known".
function cleanPriced(p) {
  if (!isObject(p) || !Number.isFinite(p.usd) || p.usd < 0) return null;
  const at = typeof p.at === 'string' && !Number.isNaN(timeOf(p.at)) ? p.at : isoOf(timeOf(p.at));
  return { usd: p.usd, at, missing: isWhole(p.missing) ? p.missing : 0 };
}

// ---------- names ----------

// Runs of white space become one space, the ends are trimmed, and the name is cut at MAX_NAME.
export function cleanName(text) {
  return cut(str(text).replace(/\s+/g, ' ').trim(), MAX_NAME).trimEnd();
}

const nameKey = (name) => cleanName(name).toLowerCase();

// "Krenko  goblins" and "krenko goblins" are one name.
export function sameName(a, b) {
  return nameKey(a) === nameKey(b);
}

// ---------- reading and writing ----------

// -> { decks, problem }. problem is null, 'blocked' (the browser would not let us read) or 'broken'
// (what is stored is not a deck list). A broken entry is copied aside first and left where it is, so the
// next write does not destroy the only copy.
export function readDecks(storage) {
  let raw;
  try { raw = storage.getItem(STORE_KEY); } catch { return { decks: [], problem: 'blocked' }; }
  if (raw == null) return { decks: [], problem: null };
  let data = null;
  try { data = JSON.parse(raw); } catch { /* not JSON: handled as broken below */ }
  if (!isObject(data) || data.v !== VERSION || !Array.isArray(data.decks)) {
    try { storage.setItem(BROKEN_KEY, raw); } catch { /* no room for the copy: the entry itself is still there */ }
    return { decks: [], problem: 'broken' };
  }
  const entries = data.decks.filter(isObject);
  const ids = new Set(entries.map(e => e.id).filter(isId));   // every id in use, so a new one never matches one
  const seen = new Set();
  const decks = [];
  for (const e of entries) {
    const fields = cleanFields(e);
    if (!fields.name || !fields.text.trim()) continue;
    const id = isId(e.id) ? e.id : newId(ids);
    if (seen.has(id)) continue;   // two entries with one id: the first one stays
    seen.add(id); ids.add(id);
    decks.push({
      id, ...fields,
      cards: isWhole(e.cards) ? e.cards : deckFacts(fields.text).cards,
      saved: isoOf(timeOf(e.saved)),
      priced: cleanPriced(e.priced),
    });
  }
  return { decks: newestFirst(decks).slice(0, MAX_DECKS), problem: null };
}

// -> { ok: true }, or { ok: false, problem }: 'full' when the browser says its storage is full
// ("QuotaExceededError"; Firefox has also said "NS_ERROR_DOM_QUOTA_REACHED"), 'blocked' for anything else.
export function writeDecks(storage, decks) {
  try {
    storage.setItem(STORE_KEY, JSON.stringify({ v: VERSION, decks }));
    return { ok: true };
  } catch (err) {
    return { ok: false, problem: /quota/i.test(`${err?.name} ${err?.message}`) ? 'full' : 'blocked' };
  }
}

// ---------- one pasted list ----------

// How many cards a paste holds. A sideboard or maybeboard is never part of `cards`.
export function deckFacts(text) {
  const deck = parseDeckSections(text);
  const count = (list) => list.reduce((n, e) => n + e.qty, 0);
  const commanders = count(deck.commanders), main = count(deck.main), side = count(deck.side);
  return { cards: commanders + main, main, commanders, side, hasMain: deck.main.length > 0 };
}

// ---------- saving ----------

// A free name to offer: the base itself, or "base 2", "base 3" and so on.
export function suggestName(decks, base) {
  const name = cleanName(base) || 'My deck';
  const taken = new Set(decks.map(d => nameKey(d.name)));
  if (!taken.has(nameKey(name))) return name;
  for (let n = 2; ; n++) {
    const tail = ` ${n}`;
    const next = cut(name, MAX_NAME - tail.length).trimEnd() + tail;   // the base gives way, so the number always fits
    if (!taken.has(nameKey(next))) return next;
  }
}

// What the Save button would do with this name while the deck with id `openId` is open.
export function saveAction(decks, openId, name) {
  const want = cleanName(name);
  if (!want) return { kind: 'none' };
  const open = decks.find(d => d.id === openId);
  if (open && sameName(open.name, want)) return { kind: 'update', id: open.id };
  const other = decks.find(d => sameName(d.name, want));
  if (other) return { kind: 'replace', id: other.id, name: other.name };
  return open ? { kind: 'copy' } : { kind: 'new' };
}

// Carries out a save. fields: { name, text, input, commander, colors, slug, bracket, budget, theme, themeName }.
// opts.now (a Date) and opts.id let a test fix the time and the id.
// -> { ok: true, decks, deck }, or { ok: false, problem } with 'name', 'empty', 'max' or 'gone'.
// The list that was handed in is never changed: the answer is a new list, newest save first.
export function saveDeck(decks, action, fields, opts = {}) {
  const kind = action?.kind;
  const adds = kind === 'new' || kind === 'copy';
  const swaps = kind === 'update' || kind === 'replace';
  const f = cleanFields(fields || {});
  if (!f.name || !(adds || swaps)) return { ok: false, problem: 'name' };
  const facts = deckFacts(f.text);
  if (!facts.hasMain) return { ok: false, problem: 'empty' };
  const target = swaps ? decks.find(d => d.id === action.id) : null;
  if (swaps && !target) return { ok: false, problem: 'gone' };
  if (adds && decks.length >= MAX_DECKS) return { ok: false, problem: 'max' };

  const ids = new Set(decks.map(d => d.id));
  // An id that is handed in is used only when it is free and fit for a CSS name.
  const id = target ? target.id : isId(opts?.id) && !ids.has(opts.id) ? opts.id : newId(ids);
  const now = opts?.now instanceof Date && !Number.isNaN(opts.now.getTime()) ? opts.now : new Date();
  const deck = {
    id, ...f,
    cards: facts.cards,
    saved: now.toISOString(),
    // A price belongs to one exact list: it stays only when the deck's text has not changed.
    priced: target && target.text === f.text ? cleanPriced(target.priced) : null,
  };
  return { ok: true, decks: newestFirst([deck, ...decks.filter(d => d.id !== id)]), deck };
}

// ---------- rename, delete, undo ----------

// -> { ok: true, decks, deck }, or { ok: false, problem } with 'empty', 'gone' or 'taken'.
// A rename is not a save: the time and the place in the list stay as they are.
export function renameDeck(decks, id, name) {
  const want = cleanName(name);
  if (!want) return { ok: false, problem: 'empty' };
  const old = decks.find(d => d.id === id);
  if (!old) return { ok: false, problem: 'gone' };
  // The deck's own name in another case is not "taken".
  if (decks.some(d => d.id !== id && sameName(d.name, want))) return { ok: false, problem: 'taken' };
  const deck = { ...old, name: want };
  return { ok: true, decks: decks.map(d => (d === old ? deck : d)), deck };
}

// -> { decks, removed }. removed is the deck that was taken out, or null when the id is not there.
export function removeDeck(decks, id) {
  return { decks: decks.filter(d => d.id !== id), removed: decks.find(d => d.id === id) || null };
}

// Puts a removed deck back in its place by save time. A deck that is already there changes nothing.
// If its name was taken in the meantime it comes back under the next free name.
export function restoreDeck(decks, deck) {
  if (decks.some(d => d.id === deck.id)) return decks;
  const name = suggestName(decks, deck.name);
  return newestFirst([...decks, name === deck.name ? deck : { ...deck, name }]);
}

// ---------- price, changes, dates ----------

// A new list where that deck's price is the given one ({ usd, at, missing }, or null for none).
// Not a save: the time and the order stay as they are.
export function setPrice(decks, id, priced) {
  const value = cleanPriced(priced);
  return decks.map(d => (d.id === id ? { ...d, priced: value } : d));
}

// now: { text, slug, bracket, budget, theme } as they are on the page (theme '' for all decks). True when any of
// them is not the deck's. A deck whose direction is not known is not "edited" by the direction on screen.
export function isDirty(deck, now) {
  if (['text', 'slug', 'bracket', 'budget'].some(key => deck[key] !== now[key])) return true;
  return deck.theme != null && now.theme != null && deck.theme !== now.theme;
}

// A short word for the day of a time, on this device's own calendar: "today", "yesterday", "2 Dec",
// or "2 Dec 2025" when it is not this year. A time that cannot be read gives '', and so does time 0,
// which only stands for "not known".
export function savedDay(iso, now = new Date()) {
  const time = timeOf(iso);
  if (Number.isNaN(time) || time === 0) return '';
  const then = new Date(time);
  const today = now instanceof Date ? now : new Date(now);
  const ago = dayNumber(today) - dayNumber(then);
  if (ago === 0) return 'today';
  if (ago === 1) return 'yesterday';
  const day = `${then.getDate()} ${MONTHS[then.getMonth()]}`;
  return then.getFullYear() === today.getFullYear() ? day : `${day} ${then.getFullYear()}`;
}
