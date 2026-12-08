// Card prices: the rules and sums shared by api/prices.js and the page. No fetch and no document in here,
// so Node can test it (test/prices.test.js).
// A card's price is its cheapest copy that can be played in paper, in US dollars, as Scryfall lists it.
import { cardKey as priceKey } from './combos.js';
import { frontFace } from './classify.js';

// The key a card's price is kept under: cardKey under another name (front face, no accents, lower case).
export { priceKey };

export const CURRENCIES = [
  { id: 'usd', symbol: 'US$', name: 'US dollars' },
  { id: 'thb', symbol: '฿', name: 'Thai baht' },
  { id: 'aud', symbol: 'A$', name: 'Australian dollars' },
];

// ---------- asking Scryfall ----------

// The search term for one card by its exact name, or null when none can be written.
// Scryfall reads !"Name", and !'Name' when the name holds a double quote. A name with both kinds of quote cannot be asked for.
export function nameTerm(name) {
  if (typeof name !== 'string') return null;
  const n = frontFace(name);
  if (!n) return null;
  if (!n.includes('"')) return `!"${n}"`;
  return n.includes("'") ? null : `!'${n}'`;
}

// "cheapest:usd" keeps each card's cheapest paper printing that has a US-dollar price.
const searchText = (terms) => `(${terms.join(' or ')}) cheapest:usd`;

// Packs the names into searches, in the order given. Scryfall refuses a search text over 1,000 characters,
// so none is longer than `limit`. The same card twice (by key) is asked for once, under its first spelling.
// Answers { queries: [{ q, names }], skipped }. Skipped names have no term, or are too long to fit a search alone.
export function priceQueries(names, limit = 950) {
  const queries = [];
  const skipped = [];
  const seen = new Set();
  let terms = [];
  let held = [];
  const close = () => {
    if (terms.length) queries.push({ q: searchText(terms), names: held });
    terms = [];
    held = [];
  };
  for (const name of Array.isArray(names) ? names : []) {
    const key = priceKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    const term = nameTerm(name);
    if (!term || searchText([term]).length > limit) { skipped.push(name); continue; }
    if (terms.length && searchText([...terms, term]).length > limit) close();
    terms.push(term);
    held.push(name);
  }
  close();
  return { queries, skipped };
}

// ---------- reading Scryfall's rows ----------

const NOT_A_CARD = new Set(['token', 'double_faced_token', 'emblem', 'art_series']);

// False for a copy nobody can play in paper: digital, oversized, gold-bordered, from a collector's set
// (Scryfall's set type "memorabilia": World Championship decks, Collectors' Edition, 30th Anniversary Edition),
// not printed for paper, or not a card at all. A field that is absent does not count against a row.
export function isPlayable(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.digital || row.oversized) return false;
  if (row.border_color === 'gold' || row.set_type === 'memorabilia') return false;
  if (Array.isArray(row.games) && !row.games.includes('paper')) return false;
  return !NOT_A_CARD.has(row.layout);
}

const FINISHES = [['usd', 'nonfoil'], ['usd_foil', 'foil'], ['usd_etched', 'etched']];

// Scryfall writes a price as text ("0.40") or null. Answers the number, or null when it is not a price above 0.
function priceNumber(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

// The lowest price on one row and the finish it buys: { usd, finish }, or null when the row has no price.
// On a tie nonfoil wins, then foil.
export function rowPrice(row) {
  let best = null;
  for (const [field, finish] of FINISHES) {
    const usd = priceNumber(row?.prices?.[field]);
    if (usd !== null && (!best || usd < best.usd)) best = { usd, finish };
  }
  return best;
}

// The cheapest playable copy of each card in `rows`: a Map from priceKey to
// { name, usd, finish, set, set_name, number, uri }.
// Rows are matched by their name, never by their place: a search for one card can also answer another
// ("Swords to Plowshares" also brings "Emeritus of Truce // Swords to Plowshares").
// With `wanted` (a Set of keys) every other card is left out.
export function cheapestByKey(rows, wanted) {
  const want = wanted == null ? null : typeof wanted.has === 'function' ? wanted : new Set(wanted);
  const out = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isPlayable(row) || typeof row.name !== 'string') continue;
    const key = priceKey(row.name);
    if (!key || (want && !want.has(key))) continue;
    const p = rowPrice(row);
    if (!p) continue;
    const had = out.get(key);
    // The lowest price wins. At the same price a nonfoil copy beats a foil or etched one; otherwise the earlier row stays.
    const better = !had || p.usd < had.usd || (p.usd === had.usd && p.finish === 'nonfoil' && had.finish !== 'nonfoil');
    if (!better) continue;
    out.set(key, {
      name: row.name, usd: p.usd, finish: p.finish,
      set: row.set ?? null, set_name: row.set_name ?? null, number: row.collector_number ?? null, uri: row.scryfall_uri ?? null,
    });
  }
  return out;
}

// ---------- adding a deck up ----------

// Adds a deck up in US dollars.
//   entries: [{ qty, name }]
//   prices:  a Map or plain object from priceKey to a price as cheapestByKey makes it; null or nothing means "no price"
//   typeOf:  (name) => the card's type, such as 'Land'
// Answers { total, cards, priced, missing, lines, byType }.
// Sums run in whole cents, so 0.10 + 0.20 gives 0.30 and not 0.30000000000000004.
// A card with no price is never left out quietly: it counts in `cards` and is listed in `missing`.
// `lines` holds the priced cards only, dearest line first, then by name.
export function deckPrice(entries, prices, typeOf) {
  const kind = typeof typeOf === 'function' ? typeOf : () => 'Other';
  const priceOf = (key) => {
    const p = prices instanceof Map ? prices.get(key)
      : prices && Object.prototype.hasOwnProperty.call(prices, key) ? prices[key] : null;
    return p && typeof p.usd === 'number' && Number.isFinite(p.usd) && p.usd > 0 ? p : null;
  };
  let totalCents = 0;
  let cards = 0;
  let priced = 0;
  const missing = [];
  const lines = [];
  const types = new Map();   // type -> { cents, cards }
  for (const e of Array.isArray(entries) ? entries : []) {
    if (typeof e?.name !== 'string' || !e.name.trim()) continue;
    const qty = Math.floor(Number(e.qty ?? 1));
    if (!(qty >= 1)) continue;   // the entry names no copy of the card
    const type = String(kind(e.name) || 'Other');
    const t = types.get(type) || { cents: 0, cards: 0 };
    types.set(type, t);
    t.cards += qty;
    cards += qty;
    const p = priceOf(priceKey(e.name));
    if (!p) { missing.push({ name: e.name, qty }); continue; }
    const lineCents = Math.round(p.usd * 100) * qty;
    totalCents += lineCents;
    t.cents += lineCents;
    priced += qty;
    lines.push({
      name: e.name, qty, usd: p.usd, total: lineCents / 100, type, finish: p.finish ?? null,
      set: p.set ?? null, set_name: p.set_name ?? null, number: p.number ?? null, uri: p.uri ?? null,
    });
  }
  lines.sort((a, b) => (b.total - a.total) || a.name.localeCompare(b.name));
  const byType = Object.fromEntries([...types].map(([type, t]) => [type, { usd: t.cents / 100, cards: t.cards }]));
  return { total: totalCents / 100, cards, priced, missing, lines, byType };
}

// ---------- showing money ----------

// How many of the currency one US dollar buys, or null when today's rate is not known.
export function rateFor(currency, fx) {
  if (currency === 'usd') return 1;
  const rate = currency === 'thb' ? fx?.usdToThb : currency === 'aud' ? fx?.usdToAud : null;
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
}

// Rounds a half up as a person would on paper: 2086.635 gives 2086.64, although the computer holds 2086.63499...
function roundTo(x, digits) {
  const f = 10 ** digits;
  return Math.round(Number((x * f).toPrecision(15))) / f;
}

// 1234567.5 with 2 digits -> "1,234,567.50"
function grouped(n, digits) {
  const [whole, part] = n.toFixed(digits).split('.');
  return whole.replace(/\B(?=(\d{3})+$)/g, ',') + (part ? `.${part}` : '');
}

// A US-dollar amount as text in the chosen currency. '' when the amount is not a number or the currency has no rate.
//   plain:      whole numbers, for deck totals: "US$1,391", "฿45,210", "A$2,087"
//   opts.cents: to the cent, for single cards and exact totals: "US$0.09", "A$2,086.64". Baht stays whole ("฿3"),
//               and a price above nothing that would read ฿0 reads "under ฿1".
//   opts.bare:  the same number with no currency sign ("1,391"), for a column whose heading names the currency.
export function money(usd, currency, fx, opts = {}) {
  const rate = rateFor(currency, fx);
  if (typeof usd !== 'number' || !Number.isFinite(usd) || rate === null) return '';
  const sign = opts?.bare ? '' : CURRENCIES.find(c => c.id === currency).symbol;
  const local = usd * rate;
  const digits = opts?.cents && currency !== 'thb' ? 2 : 0;
  const size = roundTo(Math.abs(local), digits);
  if (opts?.cents && currency === 'thb' && size === 0 && local > 0) return `under ${sign}1`;
  return (local < 0 && size > 0 ? '-' : '') + sign + grouped(size, digits);
}
