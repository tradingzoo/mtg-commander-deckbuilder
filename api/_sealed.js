// Sealed product finder: reads each Thai store's sealed listings, works out what each product is
// ("Final Fantasy Collector Booster Box" -> set Final Fantasy, kind collector-box), then finds the same
// product on TCGplayer (prices via tcgcsv.com, a free daily mirror) for a reference price in US dollars.
// Parsers and matchers are pure functions so tests can feed them saved page shapes.
import { USER_AGENT } from './_lib.js';
import { norm, decodeEntities, storeGet, paced } from './_stores.js';
import { MSRP } from './_msrp.js';

const TIMEOUT_MS = 9000;
const NOT_MTG = /riftbound|pok[eé]mon|one piece|lorcana|digimon|gundam|flesh and blood|yu-?gi-?oh|altered|shadowverse|union arena|weiss|vanguard|star wars unlimited|sorcery/i;

async function get(url, accept = 'application/json') {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': USER_AGENT, Accept: accept } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return accept.includes('json') ? await r.json() : await r.text();
  } finally { clearTimeout(t); }
}

// Runs fn over items, `limit` at a time.
export async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const money = (s) => { const n = Number(String(s ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
const stripTags = (s) => decodeEntities(String(s).replace(/<!-- -->/g, '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
// Words only, for comparing names: "Tarkir: Dragonstorm" and "Tarkir Dragonstorm" both -> "tarkir dragonstorm".
export const words = (s) => norm(s).replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- What is this product? ----------
// Same rules run on store titles and TCGplayer names, so both sides land on the same labels.
const KINDS = [
  [/secret lair/, 'secret-lair'],
  [/sample pack/, 'sample-pack'],
  [/omega pack/, 'omega-pack'],
  [/commander kit/, 'commander-kit'],
  [/collector booster (pack )?(display|box)/, 'collector-box'],
  [/collector booster/, 'collector-pack'],
  [/play booster (pack )?(display|box)/, 'play-box'],
  [/play booster/, 'play-pack'],
  [/set booster (pack )?(display|box)/, 'set-box'],
  [/set booster/, 'set-pack'],
  [/jumpstart.*booster (display|box)/, 'jumpstart-box'],
  [/jumpstart.*(booster|pack)/, 'jumpstart-pack'],
  [/draft booster (pack )?(display|box)/, 'draft-box'],
  [/draft booster/, 'draft-pack'],
  [/draft night/, 'draft-night'],
  [/gift bundle|bundle gift edition/, 'gift-bundle'],
  [/\b(bundle|fat pack)\b/, 'bundle'],
  [/prerelease (pack|kit)/, 'prerelease'],
  [/starter kit/, 'starter-kit'],
  [/beginner box/, 'beginner-box'],
  [/scene box/, 'scene-box'],
  // "Star Trek Commander (Klingon Fury)" and "Star Trek Commander - Klingon Fury" are decks too.
  [/commander (decks?|precons?)\b|precon|\bcommander (?=\()|\bcommander - /, 'commander-deck'],
  [/theme deck/, 'theme-deck'],
  [/theme booster (display|box)/, 'theme-booster-box'],
  [/theme booster/, 'theme-booster-pack'],
  [/\bbooster (display|box)\b/, 'booster-box'],
  [/\bbooster( pack)?\b/, 'booster-pack'],
];
// Kinds that are one named deck out of several, so the deck's name has to match too.
const NAMED = new Set(['commander-deck', 'commander-kit', 'theme-deck']);

const SET_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
export function sealedKind(title) {
  // "(New)" is a store's condition note, not part of the name.
  const t = norm(title).replace(/[–—]/g, '-').replace(/\(new\)/g, ' ').replace(/\s+/g, ' ').trim().replace(/\s*-\s*$/, '')
    // "Star Trek Play Booster - BOX" is a box; "Commmander" is a typo seen in the wild.
    .replace(/\bbooster\s*[-|:]\s*(box|display)\b/g, 'booster $1').replace(/\bcommm+ander\b/g, 'commander')
    // "Jump Start" in two words is still Jumpstart, not the set's main booster.
    .replace(/\bjump start\b/g, 'jumpstart');
  const hit = KINDS.find(([re]) => re.test(t));
  const kind = hit ? hit[1] : null;
  // "Set of 4" and "Set of Four" are both in store titles.
  const setWord = (t.match(/set of (\d+|two|three|four|five|six|seven|eight)\b/) || [])[1];
  const setOf = Number(setWord) || SET_WORDS[setWord] || 0;
  const info = {
    kind: setOf ? 'deck-set' : kind,
    setOf,
    isCase: /\bcase\b/.test(t),
    isDisplay: !!kind && NAMED.has(kind) && /\bdisplay\b/.test(t),
    collectors: /collector'?s edition|collectors? commander/.test(t),
    lang: /japanese|\bjp\b|\bjpn\b|\(jp\)/.test(t) ? 'ja' : /\b(chinese|korean|french|german|italian|spanish|portuguese|russian|thai)\b/.test(t) ? 'other' : 'en',
    deck: '',
  };
  if (kind && NAMED.has(kind) && !setOf) {
    const m = t.match(hit[0]);
    const after = t.slice(m.index + m[0].length);
    info.deck = words(after.replace(/\(?collector'?s edition\)?/, '').replace(/^[\s:\-–|]+/, ''));
  }
  return info;
}

// ---------- Which set is it from? ----------
// tcgcsv groups are TCGplayer's sets. Commander products sit in "Commander: X", so both map to "x".
const SKIP_GROUP = /^(art series|promo pack|game day|prerelease cards|the list|world championship)|promos?$|tokens$|source material|eternal-legal|oversize|substitute|stellar sights|special guests/i;

// Set names that are also plain product words: "Fallout Commander Deck" is from Fallout, not from the 2011 set "Commander".
const GENERIC_SET = new Set(['commander', 'collectors edition', 'international edition']);
// Side products named after a set ("Archenemy: Duskmourn") do not make that set's short name ambiguous.
const SIDE_LINE = /^(archenemy|planechase) /;

// Short names stores use: "Duskmourn" (Duskmourn: House of Horror), "Thunder Junction" (Outlaws of Thunder Junction),
// "Spider-Man" (Marvel's Spider-Man), "Battle for Baldur's Gate" (Commander Legends: ...), "Magic 2013" (Magic 2013 (M13)).
// A short name counts only when it is 8 letters or longer (two words, unless it is the part before a colon), is not
// a set name itself, and every set whose name holds it is the same set or one of its add-ons ("...: Breaking News").
function shortNames(name) {
  const base = String(name).replace(/^commander:\s*/i, '').replace(/^universes beyond:\s*/i, '');
  const parts = base.split(':').map(x => x.trim()).filter(Boolean);
  const out = new Set(parts.length > 1 ? [words(parts[0])] : []);          // one word is enough here: "duskmourn"
  const more = parts.length > 1 ? [parts[parts.length - 1]] : [];
  for (const m of [base.match(/\b(?:of|at) (?!the\b)([^:]+)$/i), base.match(/^(?:marvel['’]s|the) ([^:]+)$/i), base.match(/^(magic 20\d\d)\b/i)]) if (m) more.push(m[1]);
  for (const a of more.map(words)) if (a.includes(' ')) out.add(a);         // the rest need two words: "thunder junction"
  return [...out].filter(a => a.length >= 8);
}

export function setIndex(groups) {
  const byKey = new Map();
  for (const g of groups || []) {
    if (SKIP_GROUP.test(g.name)) continue;
    const key = words(String(g.name).replace(/^commander:\s*/i, '').replace(/^universes beyond:\s*/i, ''));
    if (key.length < 4) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(g);
  }
  // Longest names first, so "lorwyn eclipsed" wins over "lorwyn".
  const index = [...byKey.entries()].sort((a, b) => b[0].length - a[0].length).map(([key, gs]) => ({ key, groups: gs, generic: GENERIC_SET.has(key) }));
  const short = new Map();
  for (const s of index) {
    if (s.generic || SIDE_LINE.test(s.key)) continue;
    for (const a of s.groups.flatMap(g => shortNames(g.name))) {
      if (byKey.has(a) || GENERIC_SET.has(a)) continue;
      const holders = index.filter(x => !SIDE_LINE.test(x.key) && ` ${x.key} `.includes(` ${a} `)).sort((x, y) => x.key.length - y.key.length);
      if (holders[0] === s && holders.every(x => x === s || x.key.startsWith(s.key + ' '))) short.set(a, s);
    }
  }
  index.short = [...short.entries()].sort((a, b) => b[0].length - a[0].length).map(([name, set]) => ({ name, set }));
  return index;
}

export function findSet(title, index) {
  // "Spiderman" is how one store spells it; "Core Set 2013" is TCGplayer's "Magic 2013 (M13)".
  const t = ` ${words(title).replace(/\bspiderman\b/g, 'spider man').replace(/\bcore set (201[0-5])\b/g, 'magic $1').replace(/\bjump start\b/g, 'jumpstart')} `;
  return index.find(s => !s.generic && t.includes(` ${s.key} `))
    || (index.short || []).find(a => t.includes(` ${a.name} `))?.set
    || index.find(s => s.generic && t.includes(` ${s.key} `)) || null;
}

// ---------- Is it out yet? ----------
// A pre-order is a product whose release date is after today. The date is the later of the set's TCGplayer
// release date and a date in the store's title: a title's "(Pre-Order - January 29, 2027)" is often the
// prerelease (the set is out 5 Feb), while "Secret Lair Bundle (Pre-Order - February 26, 2027)" ships after it.
// "pre-order" in a product's web address proves nothing: stores keep that address after the set is out.
// With no date at all, the store's own "preorder" tag decides.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function titleReleaseDate(title) {
  const m = String(title).match(/pre-?order\W{0,4}(?:(\d{1,2})(?:st|nd|rd|th)?\s+)?([a-z]{3,9})\.?\s+(?:(\d{1,2})(?:st|nd|rd|th)?,?\s+)?(20\d\d)/i);
  if (!m) return null;
  const mon = MONTHS.findIndex(x => x.startsWith(m[2].toLowerCase()) && m[2].length >= 3);
  if (mon < 0) return null;
  const day = Number(m[1] || m[3] || 1);
  return `${m[4]}-${String(mon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function setReleaseDate(set) {
  const days = (set?.groups || []).map(g => String(g.publishedOn || '').slice(0, 10)).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).sort();
  return days[0] || null;
}

// 'YYYY-MM-DD' today where the stores are.
export function localDay(timeZone, at = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

// today: 'YYYY-MM-DD' in the region's own time zone. Out on its release day.
export function releaseInfo({ title, set, tagPreorder }, today) {
  const date = [setReleaseDate(set), titleReleaseDate(title)].filter(Boolean).sort().pop() || null;
  if (date) return date > today ? { preorder: true, releases: date } : { preorder: false };
  return { preorder: !!tagPreorder };
}

// ---------- Pick the TCGplayer product that is the same thing ----------
// candidates: [{ productId, name, url, market }] from the set's groups.
const QUALIFIERS = [/special edition/, /premium/, /compleat/, /anniversary/, /\bfoil\b/, /\bretail\b/, /\bhobby\b/, /mini/];
const NOT_DECK_SET = /theme|prerelease|booster|\btins?\b|bundle|challenger|planeswalker deck|intro pack/;
// A set with one kind of booster: the store may say "Draft Booster Box" where TCGplayer says "Booster Box", or the other way round.
const FALLBACK = { 'booster-box': ['booster-box', 'play-box', 'draft-box'], 'booster-pack': ['booster-pack', 'play-pack', 'draft-pack'],
  'draft-box': ['draft-box', 'booster-box'], 'draft-pack': ['draft-pack', 'booster-pack'] };

// Several products of one kind in a set are variants: a prerelease pack per college or clan ("[Prismari]", "Abzan").
// Take the one with the fewest words the store's title does not have, then the shortest name. "Mishra" matches "Mishra's".
// Then the one that leaves the fewest of the title's own words out: "Beam Me Up Bundle" is not the plain "Bundle".
function sameVariant(hits, title) {
  const tw = words(title).split(' ');
  const like = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
  const score = (name) => { const nw = words(name).split(' '); return { x: nw.filter(w => !tw.some(t => like(t, w))).length, miss: tw.filter(t => !nw.some(w => like(t, w))).length }; };
  return hits.map(h => ({ h, ...score(h.c.name) })).sort((a, b) => (a.x - b.x) || (a.miss - b.miss) || (a.h.c.name.length - b.h.c.name.length))[0].h;
}

// One named deck out of several. The store's deck name is in the product's name ("Commander Deck - Revival Trance"
// finds "... FINAL FANTASY VI Revival Trance"), or the product's deck name is somewhere in the store's title
// ("Avengers Assemble (RWU) - Marvel Super Heroes Commander Deck"), or the set has only that one deck.
function namedDeck(hits, want, title) {
  if (want.deck.length >= 3) {
    const fwd = hits.filter(({ c }) => ` ${words(c.name)}`.includes(` ${want.deck}`));
    if (fwd.length) return sameVariant(fwd, title);
  }
  const tw = words(title).split(' ');
  const own = (k, c) => { const before = new Set(words(c.name.split(/commander|theme deck/i)[0]).split(' ')); return k.deck.split(' ').filter(w => w.length >= 3 && !before.has(w) && !/^[ivx]+$/.test(w)); };
  const rev = hits.map(h => ({ h, w: own(h.k, h.c) })).filter(({ w }) => w.length && w.every(x => tw.includes(x)));
  const best = (list) => list.sort((a, b) => (b.w.length - a.w.length) || (a.h.c.name.length - b.h.c.name.length))[0].h;
  if (rev.length) return best(rev);
  // Both names put the deck first ("Fallout - Mutant Menace Commander Deck"): the words that tell a deck from the
  // set's other decks must all be in the title.
  const names = hits.map(h => words(h.c.name).split(' '));
  const tell = hits.map((h, i) => ({ h, w: names[i].filter(w => w.length >= 3 && !/^[ivx]+$/.test(w) && !names.every(n => n.includes(w))) }))
    .filter(({ w }) => w.length && w.every(x => tw.includes(x)));
  if (tell.length) return best(tell);
  return !want.deck && hits.length === 1 ? hits[0] : null;
}

// Do a store's title and a product's name say the same thing? Every telling word of one is in the other.
// "Pack", "Box" and "Display" count: a title that says only "Collector Booster" is not surely the pack.
const FILLER = new Set(['magic', 'the', 'gathering', 'mtg', 'x', 'new', 'universes', 'beyond', 'deck', 'decks', 'edition', 'card', 'of', 'and', 'a', 'in', 'at', 'for', '60']);
export function sameWords(title, name) {
  const tell = (s) => words(String(s).replace(/\((?:new|pre-?order[^)]*)\)/gi, ' ').replace(/\([WUBRG]{1,5}\)/g, ' ')).split(' ')
    .filter(w => w && !FILLER.has(w) && !/^[ivx]+$/.test(w));
  const like = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
  const a = tell(title), b = tell(name);
  return a.length > 0 && a.every(w => b.some(v => like(w, v))) && b.every(w => a.some(v => like(w, v)));
}

export function matchProduct(title, candidates) {
  const want = sealedKind(title);
  if (!want.kind || want.kind === 'secret-lair' || want.lang === 'other') return null;
  const tw = norm(title);
  const parsed = (candidates || []).map(c => ({ c, k: sealedKind(c.name) }))
    .filter(({ c, k }) => k.isCase === want.isCase && k.lang === want.lang && k.isDisplay === want.isDisplay
      // A special version ("Special Edition Collector Booster Display") only matches a title that says so, and the other way round.
      && QUALIFIERS.every(q => q.test(norm(c.name)) === q.test(tw)));
  for (const kind of FALLBACK[want.kind] || [want.kind]) {
    let hits = parsed.filter(({ k }) => k.kind === kind);
    if (NAMED.has(kind)) {
      const deck = namedDeck(hits.filter(({ k }) => k.collectors === want.collectors), want, title);
      if (!deck) return null;
      return deck.c;
    }
    if (kind === 'deck-set') {
      // TCGplayer also sells theme decks, prerelease packs and theme boosters as a "Set of N": only a set of commander decks will do.
      hits = hits.filter(({ c, k }) => k.setOf === want.setOf && !NOT_DECK_SET.test(norm(c.name)));
      hits = hits.filter(({ c }) => /commander/.test(norm(c.name))).concat(hits.filter(({ c }) => !/commander/.test(norm(c.name))));
      if (hits.length) return hits[0].c;
      continue;
    }
    // A "Commander Deck Bundle" is the set's commander decks sold together, not the set's bundle of boosters.
    if (kind === 'bundle' && /comm+ander (decks? )?bundle/.test(tw)) return null;
    // A "Scene Box Set" is all of the set's scene boxes together: no single box is its price.
    if (kind === 'scene-box' && /scene box(es)? set\b/.test(tw)) return null;
    if (hits.length) return sameVariant(hits, title).c;
  }
  // No "Set of N" on TCGplayer: for most sets it sells one of each deck as the "Commander Deck Display".
  // Only for sets of four or more, since a display of a two-deck set holds two of each.
  if (want.kind === 'deck-set' && want.setOf >= 4) {
    const display = (candidates || []).map(c => ({ c, k: sealedKind(c.name) }))
      .filter(({ c, k }) => k.kind === 'commander-deck' && k.isDisplay && !k.isCase && k.lang === want.lang && k.collectors === want.collectors
        && QUALIFIERS.every(q => q.test(norm(c.name)) === q.test(tw)));
    if (display.length) return display.sort((a, b) => a.c.name.length - b.c.name.length)[0].c;
  }
  return null;
}

// ---------- tcgcsv (TCGplayer prices, refreshed daily) ----------
const TCG = 'https://tcgcsv.com/tcgplayer/1';
const memo = new Map(); // survives between requests on a warm server
const MEMO_MS = 6 * 3600 * 1000;
async function cached(key, fn) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.value;
  const value = await fn();
  memo.set(key, { at: Date.now(), value });
  return value;
}
export const clearMemo = () => memo.clear();

// Sealed items have a UPC and no collector number.
export function sealedFromGroup(products, prices) {
  const price = new Map();
  for (const p of prices?.results || []) {
    if (p.marketPrice == null) continue;
    const prev = price.get(p.productId);
    if (prev == null || p.subTypeName === 'Normal') price.set(p.productId, p.marketPrice);
  }
  return (products?.results || [])
    .filter(p => !(p.extendedData || []).some(e => e.name === 'Number' || e.name === 'Rarity'))
    .map(p => ({ productId: p.productId, groupId: p.groupId, name: decodeEntities(p.name), url: p.url, market: price.get(p.productId) ?? null }));
}

const groupsList = () => cached('groups', async () => (await get(`${TCG}/groups`)).results || []);
const groupSealed = (id) => cached(`g${id}`, async () => {
  const [products, prices] = await Promise.all([get(`${TCG}/${id}/products`), get(`${TCG}/${id}/prices`)]);
  return sealedFromGroup(products, prices);
});

// MSRP first (when we know it), then TCGplayer market. Returns { usd, source, name, url } or null.
export function referenceFor(product) {
  if (!product) return null;
  const msrp = MSRP[product.productId];
  if (msrp) return { usd: msrp, source: 'msrp', name: product.name, url: product.url, market: product.market };
  if (product.market) return { usd: product.market, source: 'market', name: product.name, url: product.url, market: product.market };
  return null;
}

// ---------- Store readers: each returns [{ title, price, qty, url }] for sealed MTG they have in stock ----------

// Shopify: /collections/{handle}/products.json lists a collection, 250 at a time, prices in the store's currency.
// anyType: the store files sealed Magic under a generic type ("Trading Card Games", "Booster Box"), so we only drop
// singles, accessories and other games instead of requiring a Magic type.
const ACCESSORY = /sleeve|deck ?box|playmat|binder|dice|token set|storage|card case|puzzle|apparel|t-shirt|figure/i;
// A seat at a store's draft or league is sold like a product: "Chaos Draft @ Vault Games Brisbane City", "Sealed League Entry".
const EVENT = /\s@\s|\bleague\b|\b(?:entry|tickets?)\b/i;
// A single card's title: a collector number ("Badlands 282/306 (Revised Edition) (DMG)") or a condition at the end
// ("Lake of the Dead 185 (Alliances) (NM)"). Shops that file everything as "Trading Card Games" mark their singles
// with a tag, which a collection web page doesn't show, so the title has to tell.
// Or a condition as the option name ("Lake of the Dead 185 (Alliances)" with option "NM").
const CONDITION = /^(?:near mint|lightly played|moderately played|heavily played|damaged|nm|lp|mp|hp|dmg)\b/i;
const SINGLE_TITLE = /\b\d{1,4}\/\d{2,4}\b|\((?:DMG|NM|LP|MP|HP|EX|VG|PL|SP|NM-M|LP-NM)\)\s*$/;
export function parseShopifyCollection(json, base, { anyType = false } = {}) {
  const out = [];
  for (const p of json?.products || []) {
    const type = p.product_type || '';
    const tags = Array.isArray(p.tags) ? p.tags.join(' ') : String(p.tags || '');
    if (/single/i.test(type) || NOT_MTG.test(`${type} ${p.title}`) || EVENT.test(p.title)) continue;
    if (anyType ? (/accessor/i.test(type) || ACCESSORY.test(p.title) || /inventory type: singles|mtg singles/i.test(tags) || SINGLE_TITLE.test(p.title) || (p.variants || []).some(v => CONDITION.test(v.title || '')))
      : (type && !/mtg|magic|sealed/i.test(type))) continue;
    const v = (p.variants || []).filter(x => x.available).sort((a, b) => money(a.price) - money(b.price))[0];
    if (!v) continue;
    const extra = v.title && !/default title/i.test(v.title) ? ` (${v.title})` : '';
    // A store's own "preorder" tag (Big Bear titles its pre-orders "(New)"). Not "preOrderEnd: <date>", which some
    // stores leave on a product after it is out.
    const tagPreorder = (Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(',')).some(t => /^\s*pre-?orders?\s*$/i.test(t));
    out.push({ title: decodeEntities(p.title).replace(/\s*-\s*$/, '') + extra, price: money(v.price), qty: null, url: `${base}/products/${p.handle}`, key: p.handle,
      ...(tagPreorder ? { tagPreorder: true } : {}) });
  }
  return out;
}

// Shopify collection web page: Shopify itself (not the shop's theme) puts `var meta = {"products":[...]}` in every
// collection page, with each product's handle, type and variants (price in cents, name "Title - Variant"). It has no
// stock flag, so the page is asked with Shopify's standard "in stock only" filter (filter.v.availability=1).
// Returns the products in the shape of products.json, so parseShopifyCollection reads both the same way.
export function parseShopifyMeta(html) {
  const h = String(html);
  const at = h.indexOf('var meta = {');
  if (at < 0) throw new Error('no product data on the page');
  const start = at + 'var meta = '.length;
  // The object ends at a "};" — try each one until the text parses (a title could hold "};").
  let meta = null;
  for (let end = h.indexOf('};', start); end > 0 && end - start < 2e6; end = h.indexOf('};', end + 2)) {
    try { meta = JSON.parse(h.slice(start, end + 1)); break; } catch { /* keep looking */ }
  }
  if (!meta) throw new Error('product data did not parse');
  const products = (meta.products || []).map(p => {
    const vs = p.variants || [];
    const first = vs[0] || {};
    const title = first.public_title && String(first.name || '').endsWith(` - ${first.public_title}`)
      ? first.name.slice(0, -(` - ${first.public_title}`.length)) : (first.name || p.handle);
    return { title, handle: p.handle, product_type: p.type || '', tags: [],
      // In stock as a product (the filter says so); which variant is unknown, so each counts as buyable.
      variants: vs.map(v => ({ title: v.public_title || 'Default Title', price: String((Number(v.price) || 0) / 100), available: true })) };
  });
  return { products };
}

// Shopify shops: the collection's products.json first (250 a page). Vercel's servers have been refused it (and the
// product .js pages) since 8 Dec 2026, while the shop's web pages still answer, so on a refusal the same
// collections are read from their web pages instead. One request at a time per shop (see PACE in _stores.js).
export const PAGE_LIMIT = { json: 4, html: 12, htmlTotal: 40 };
const shopify = (base, handles, opts = {}) => async ({ stopAt = Infinity } = {}) => {
  const seen = new Map();
  try {
    for (const h of handles) {
      for (let page = 1; page <= PAGE_LIMIT.json; page++) {
        const json = await storeGet(`${base}/collections/${h}/products.json?limit=250&page=${page}${opts.market ? `&${opts.market}` : ''}`, 'application/json');
        for (const o of parseShopifyCollection(json, base, opts)) seen.set(o.key, o);
        if ((json?.products || []).length < 250) break;
      }
    }
    return Object.assign([...seen.values()], { via: 'list' });
  } catch (first) {
    // "Slow down" is not a refusal: reading up to 40 web pages instead would be the opposite of slowing down.
    if (/HTTP 429/.test(first.message) || first.name === 'AbortError') throw first;
    seen.clear();
    let pages = 0, partial = null; // why only part was read: 'time' or 'pages'
    try {
      for (const h of handles) {
        let size = 0, last = '';
        for (let page = 1; page <= PAGE_LIMIT.html; page++) {
          // Out of time or out of pages for this shop: keep what was read, marked as part of the list.
          if (pages >= PAGE_LIMIT.htmlTotal) { partial = 'pages'; break; }
          if (Date.now() > stopAt) { partial = 'time'; break; }
          pages++;
          const { products } = parseShopifyMeta(await storeGet(`${base}/collections/${h}?filter.v.availability=1&page=${page}${opts.market ? `&${opts.market}` : ''}`, 'text/html'));
          for (const o of parseShopifyCollection({ products }, base, opts)) if (!seen.has(o.key)) seen.set(o.key, o);
          const now = products.map(p => p.handle).join(' ');
          size = size || products.length;
          // A short page is the last; a page the same as the one before means the shop repeats its last page.
          if (!products.length || products.length < size || now === last) break;
          last = now;
        }
        if (partial) break;
      }
    } catch (e) {
      // Both ways failed. Name the web pages' answer first (that is the way that was tried last), and keep
      // "Timed out" when both timed out.
      const err = new Error(`pages: ${e.message}; list: ${first.message}`);
      if (e.name === 'AbortError') err.name = 'AbortError';
      throw err;
    }
    return Object.assign([...seen.values()], { via: 'pages', ...(partial ? { partial } : {}) });
  }
};

// Nox TCG: a JSON product API. sell_price in baht, stock_qty on hand.
export function parseNoxProducts(json, base = 'https://noxtcg.com') {
  return (json?.results || []).filter(p => Number(p.stock_qty) > 0 && !NOT_MTG.test(p.name))
    .map(p => ({ title: decodeEntities(p.name), price: money(p.sell_price), qty: Number(p.stock_qty), url: `${base}/products/${p.id}` }));
}

async function nox() {
  const base = 'https://noxtcg.com';
  const out = [];
  let url = `${base}/api/products?category=sealed-product&page_size=100&page=1`;
  for (let i = 0; url && i < 5; i++) {
    const json = await get(url);
    out.push(...parseNoxProducts(json, base));
    url = json?.next ? String(json.next).replace(/^http:/, 'https:') : null;
  }
  return out;
}

// LeveLmax (tomorrowlion.com/sealed): server-rendered tiles: image alt = name, "Set · Kind", "฿ 5,690", "เหลือ 1 ชิ้น" (1 left).
export function parseLevelmaxSealed(html, base = 'https://www.tomorrowlion.com') {
  const h = String(html).replace(/<!-- -->/g, '');
  const out = [];
  for (const chunk of h.split('<img ').slice(1)) {
    const alt = (chunk.match(/^[^>]*alt="([^"]*)"/) || [])[1];
    const price = (chunk.match(/฿\s*([\d,]+(?:\.\d+)?)/) || [])[1];
    if (!alt || !price) continue;
    const qty = Number((chunk.match(/เหลือ\s*(\d+)\s*ชิ้น/) || [])[1]) || null;
    if (/สินค้าหมด|หมดแล้ว|sold out/i.test(chunk.split('<button')[0]) && !qty) continue;
    const title = decodeEntities(alt).trim();
    if (NOT_MTG.test(title)) continue;
    out.push({ title, price: money(price), qty, url: `${base}/sealed` });
  }
  return out;
}

const levelmax = async () => parseLevelmaxSealed(await get('https://www.tomorrowlion.com/sealed', 'text/html'));

// Yannick: same product tiles as their search page, 24 per page.
export function parseYannickTiles(html, base = 'https://yannickthegathering.com') {
  const out = [];
  for (const chunk of String(html).split('<article class="row-product').slice(1)) {
    const art = chunk.split('</article>')[0];
    const nameP = (art.match(/<p class="row-name">([\s\S]*?)<\/p>/) || [])[1];
    if (!nameP) continue;
    const label = (art.match(/product-stock-label[^"]*"[^>]*>([^<]*)</) || [])[1] || '';
    if (/product-stock-label--(out|sold|none)/.test(art) || /sold out|out of stock|หมด/i.test(label)) continue;
    const href = (nameP.match(/href="([^"]+)"/) || [])[1] || '';
    const amount = (art.match(/product-card-price-amount"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || '';
    const qty = Number((art.match(/Total qty:\s*(\d+)/) || [])[1]) || null;
    const title = stripTags(nameP);
    if (NOT_MTG.test(title)) continue;
    out.push({ title, price: money(stripTags(amount).replace('฿', '')), qty, url: href ? new URL(href, base).href.split('?')[0] : `${base}/collections/s/mtg-sealed` });
  }
  return out;
}

async function yannick() {
  const base = 'https://yannickthegathering.com';
  const first = await get(`${base}/collections/s/mtg-sealed`, 'text/html');
  const total = Number((first.match(/(\d+)\s*(?:<!-- -->)?\s*products/) || [])[1]) || 24;
  const pages = Math.min(Math.ceil(total / 24), 30);
  // Its product count runs ahead of its pages ("600 products", 10 pages on 2026-12-08): stop at the first page that
  // is missing or empty, so at most the 3 asked alongside it are wasted.
  let last = pages;
  const rest = await pool(Array.from({ length: pages - 1 }, (_, i) => i + 2), 4, async (p) => {
    if (p > last) return [];
    const tiles = await get(`${base}/collections/s/mtg-sealed?page=${p}`, 'text/html').then(h => parseYannickTiles(h, base))
      .catch(e => (/\b404\b/.test(e.message) ? [] : null)); // a page that failed for another reason: skip it, don't stop
    if (tiles && !tiles.length) { last = Math.min(last, p - 1); return []; }
    return tiles || [];
  });
  return [parseYannickTiles(first, base), ...rest].flat();
}

// Sabai: Laravel + Inertia, the page data sits in a data-page attribute.
export function parseSabaiSealed(html, base = 'https://sabaicards.com') {
  const raw = (String(html).match(/data-page="([^"]*)"/) || [])[1];
  if (!raw) throw new Error('no page data');
  const d = JSON.parse(decodeEntities(raw))?.props?.datas || {};
  const rows = (d.data || []).filter(r => Number(r.quantity) > 0 && Number(r.status ?? 1) === 1 && !NOT_MTG.test(r.name || ''))
    // `name` is what the product page shows. Sabai reuses listings, so original_name can be an old product's name.
    .map(r => ({ title: decodeEntities(r.name || r.original_name), price: money(r.price), qty: Number(r.quantity), url: `${base}/products/view/${r.id}` }));
  return { rows, lastPage: Number(d.last_page) || 1 };
}

async function sabai() {
  const base = 'https://sabaicards.com';
  const { rows, lastPage } = parseSabaiSealed(await get(`${base}/products/sealed`, 'text/html'), base);
  for (let p = 2; p <= Math.min(lastPage, 5); p++) rows.push(...parseSabaiSealed(await get(`${base}/products/sealed?page=${p}`, 'text/html'), base).rows);
  return rows;
}

// Power9: its own shop app since December 2026 (no longer Shopify). The stock API its /shop page reads lists sealed
// products as productType "sealed" (and "bundle"), MTG ones under gameId "mtg", in the same shape as its singles:
// cardName, priceTHB, totalAvailable. Only what is on the shelf is listed. A sealed product's page is /p/s/{templateId}.
export function parsePower9Sealed(json, base = 'https://power9cardstore.com') {
  return (json?.items || []).filter(i => (i.gameId || 'mtg') === 'mtg' && (Number(i.totalAvailable ?? i.availableQty) || 0) > 0 && !i.stale)
    .map(i => {
      const title = decodeEntities(String(i.cardName || i.name || '')).trim();
      const url = i.templateId ? `${base}/p/s/${encodeURIComponent(i.templateId)}`
        : `${base}/shop?category=${encodeURIComponent(i.productType || 'sealed')}&search=${encodeURIComponent(title)}`;
      return { title, price: money(i.priceTHB), qty: Number(i.totalAvailable ?? i.availableQty) || null, url, key: String(i.id || i._id || title) };
    })
    .filter(o => o.title && o.price && !NOT_MTG.test(o.title) && !ACCESSORY.test(o.title));
}
async function power9() {
  const base = 'https://power9cardstore.com';
  const out = new Map();
  for (const type of ['sealed', 'bundle']) {
    for (let page = 1; page <= 5; page++) {
      const json = await storeGet(`${base}/api/stock?grouped=true&withPrices=true&productType=${type}&gameId=mtg&limit=100&page=${page}`, 'application/json');
      for (const o of parsePower9Sealed(json, base)) out.set(o.key, o);
      if (page >= (Number(json?.pagination?.totalPages) || 1)) break;
    }
  }
  return [...out.values()];
}

export const SEALED_STORES = [
  { id: 'firstpick', name: '1st Pick', site: '1stpickhs-onlineshop.com', page: 'https://1stpickhs-onlineshop.com/collections/mtg-sealed-product',
    run: shopify('https://1stpickhs-onlineshop.com', ['mtg-sealed-product', 'mtg-commander-deck', 'mtg-bundle', 'mtg-draft-booster', 'mtg-collector-booster', 'mtg-set-booster']) },
  { id: 'power9', name: 'Power9', site: 'power9cardstore.com', page: 'https://power9cardstore.com/shop?category=sealed', run: power9 },
  { id: 'bigbear', name: 'Big Bear Cards', site: 'bigbearcards.com', page: 'https://bigbearcards.com/collections/mtg-sealed',
    run: shopify('https://bigbearcards.com', ['mtg-sealed']) },
  { id: 'levelmax', name: 'LeveLmax TCG', site: 'tomorrowlion.com', page: 'https://www.tomorrowlion.com/sealed', run: levelmax },
  { id: 'nox', name: 'Nox TCG', site: 'noxtcg.com', area: 'Chiang Mai · ships to Bangkok', page: 'https://noxtcg.com/products?category=sealed-product', run: nox },
  { id: 'yannick', name: 'Yannick The Gathering', site: 'yannickthegathering.com', page: 'https://yannickthegathering.com/collections/s/mtg-sealed', run: yannick },
  { id: 'sabai', name: 'Sabai Cards', site: 'sabaicards.com', page: 'https://sabaicards.com/products/sealed', run: sabai },
];

// Brisbane and Queensland stores, plus Gameology (Melbourne, ships), in Australian dollars. All Shopify. Stores that
// block automated checks (MTG Mate, More Than Meeples, Mind Games, Target) are listed with a link to their sealed page.
// market: see AU_MARKET in _stores.js (Gameology answered Vercel's US servers in US dollars without it).
const AU = { anyType: true, market: 'country=AU' };
export const SEALED_STORES_AU = [
  { id: 'goodgames', name: 'Good Games', site: 'goodgames.com.au', area: 'Online · stores across Brisbane', page: 'https://www.goodgames.com.au/collections/magic-the-gathering',
    run: shopify('https://www.goodgames.com.au', ['magic-the-gathering', 'magic-the-gathering-secret-lair', 'mtg-premium-collection'], AU) },
  { id: 'vault', name: 'Vault Games', site: 'vaultgames.com.au', area: 'Brisbane City & Clayfield', page: 'https://vaultgames.com.au/collections/magic-the-gathering',
    run: shopify('https://vaultgames.com.au', ['magic-the-gathering', 'magic-the-gathering-commander', 'mtg-new-releases', 'magic-the-gathering-final-fantasy',
      'magic-the-gathering-the-hobbit', 'magic-the-gathering-star-trek', 'magic-the-gathering-reality-fracture', 'magic-the-gathering-edge-of-eternities',
      'magic-the-gathering-tarkir-dragonstorm', 'magic-the-gathering-x-avatar-the-last-airbender', 'magic-x-teenage-mutant-ninja-turtles',
      'magic-x-marvel-super-heroes', 'magic-x-marvels-spiderman', 'magic-aetherdrift', 'magic-the-gathering-foundations', 'magic-the-gathering-fallout'], AU) },
  { id: 'raptor', name: 'Raptor Games', site: 'raptorgames.com', area: 'Wynnum, Brisbane', page: 'https://raptorgames.com/collections/magic-the-gathering',
    run: shopify('https://raptorgames.com', ['magic-the-gathering'], AU) },
  { id: 'playmantis', name: 'Playmantis', site: 'playmantis.com.au', area: 'Annerley, Brisbane', page: 'https://playmantis.com.au/collections/magic-the-gathering-all-sealed-products',
    run: shopify('https://playmantis.com.au', ['magic-the-gathering-all-sealed-products'], AU) },
  { id: 'everson', name: 'Everson Emporium', site: 'eetcg.com.au', area: 'Booval, Ipswich', page: 'https://eetcg.com.au/collections/magic-the-gathering-tcg',
    run: shopify('https://eetcg.com.au', ['magic-the-gathering-tcg'], AU) },
  { id: 'wargamershub', name: 'WarGamers Hub', site: 'wargamershub.com.au', area: 'Caboolture · ships', page: 'https://www.wargamershub.com.au/collections/magic-the-gathering',
    run: shopify('https://www.wargamershub.com.au', ['magic-the-gathering'], AU) },
  { id: 'wonderland', name: 'Wonderland Games', site: 'wonderlandgames.com.au', area: 'Helensvale, Gold Coast · ships', page: 'https://www.wonderlandgames.com.au/collections/magic-the-gathering-sealed',
    run: shopify('https://www.wonderlandgames.com.au', ['magic-the-gathering-sealed'], AU) },
  { id: 'gameology', name: 'Gameology', site: 'gameology.com.au', area: 'Melbourne · ships to Brisbane', page: 'https://www.gameology.com.au/collections/magic-tcg',
    run: shopify('https://www.gameology.com.au', ['magic-tcg', 'magic-the-gathering-mtg-secret-lair'], AU) },
  { id: 'mtgmate', name: 'MTG Mate', site: 'mtgmate.com.au', area: 'Banyo, Brisbane · ships', page: 'https://www.mtgmate.com.au/', linkOnly: true },
  // Target's site sends automated checks to a bot wall (Kasada), so it's a link. It stocks a few Magic products.
  { id: 'target', name: 'Target', site: 'target.com.au', area: 'Stores across Brisbane · online', page: 'https://www.target.com.au/search?text=magic%20the%20gathering', linkOnly: true },
  { id: 'morethanmeeples', name: 'More Than Meeples', site: 'morethanmeeples.com.au', area: 'Fortitude Valley, Brisbane', page: 'https://morethanmeeples.com.au/', linkOnly: true },
  { id: 'mindgames', name: 'Mind Games', site: 'mindgamesbrisbane.com', area: 'Brisbane City & Southport', page: 'https://www.mindgamesbrisbane.com/product-category/collectible-card-games/magic-the-gathering/', linkOnly: true },
];

// Store kind label for people: "collector-box" -> "Collector booster box".
export const KIND_LABEL = {
  'collector-box': 'Collector booster box', 'collector-pack': 'Collector booster', 'play-box': 'Play booster box', 'play-pack': 'Play booster',
  'set-box': 'Set booster box', 'set-pack': 'Set booster', 'draft-box': 'Draft booster box', 'draft-pack': 'Draft booster',
  'booster-box': 'Booster box', 'booster-pack': 'Booster pack', 'jumpstart-box': 'Jumpstart box', 'jumpstart-pack': 'Jumpstart pack',
  bundle: 'Bundle', 'gift-bundle': 'Gift bundle', prerelease: 'Prerelease pack', 'starter-kit': 'Starter kit', 'beginner-box': 'Beginner box',
  'scene-box': 'Scene box', 'draft-night': 'Draft night', 'commander-deck': 'Commander deck', 'commander-kit': 'Commander kit',
  'theme-deck': 'Theme deck', 'theme-booster-box': 'Theme booster box', 'theme-booster-pack': 'Theme booster', 'deck-set': 'Deck set', 'secret-lair': 'Secret Lair', 'sample-pack': 'Sample pack', 'omega-pack': 'Omega pack',
};

// Each shop's last good list, kept while this server stays warm (Vercel reuses a server for many requests). The
// page also keeps its own copy in the browser for when a fresh server has none (public/js/find-sealed.js).
const lastGood = new Map(); // 'th:firstpick' -> { items, at }
export const clearLastGood = () => lastGood.clear();
export const SAVED_MAX_MS = 3 * 24 * 3600 * 1000;
// One request at a time per shop with this gap. (Tests turn the gap down.)
// readMs: a shop stops turning pages after this and keeps what it read; deadlineMs: the backstop for a shop that
// hangs; totalMs: the whole answer, under Vercel's 120 s (vercel.json), so the page never gets a 504.
export const SEALED_PACE = { gapMs: 600, readMs: 55 * 1000, deadlineMs: 65 * 1000, totalMs: 105 * 1000 };
function withDeadline(promise, ms) {
  let t;
  return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error('deadline'), { name: 'AbortError' })), ms); })])
    .finally(() => clearTimeout(t));
}
// What the page says when a shop didn't answer. The shop's own answer code is kept: "Shop refused (430)".
export function failText(e) {
  if (e?.name === 'AbortError') return 'Timed out';
  const code = (String(e?.message || '').match(/HTTP (\d{3})/) || [])[1];
  if (code === '429') return 'Shop busy (429)';
  if (code?.startsWith('5')) return `Shop error (${code})`;
  return code ? `Shop refused (${code})` : 'Could not read the store page';
}

// The Deals page's widest choice is "Up to 25% over" the US price (public/find-deals.html).
export const DEAL_WITHIN_PCT = 25;
// The "in stock only" filter on a shop's web pages is Shopify's search index, which some shops let fall behind:
// on 9 Dec 2026 Good Games listed most of its sold-out stock, Vault Games and Wonderland a few products. The shop's
// quick search (search/suggest.json, which Vercel's servers are let in to) says per product whether it is available.
// So for each shop read from its web pages: first ask about every offer that could show on Deals and a spread
// sample of the rest. If none of those is sold out, the shop's filter is trusted. If one is, every other offer is
// asked about too, as far as time allows (STOCK_CHECK.perShop at most); one the search can't confirm is marked
// "stock not confirmed" and kept off Deals. One request at a time per shop; the search lists sold-out products too.
export const STOCK_CHECK = { sample: 6, perShop: 90 };
// Fills `checks` ({ sold, unconfirmed } sets) as each answer comes, so when time runs out the answers so far
// stand. Deals candidates start as unconfirmed and are cleared one by one (Deals fails closed); in a shop whose
// filter was caught out, everything not yet confirmed is unconfirmed.
async function stockCheck(offers, stopAt, checks) {
  const { sold, unconfirmed } = checks;
  const byShop = new Map();
  for (const o of offers) { const base = new URL(o.url).origin; if (!byShop.has(base)) byShop.set(base, []); byShop.get(base).push(o); }
  // Pre-orders aren't on Deals, but are checked like the rest: a sold-out pre-order is still sold out.
  const deal = (o) => !o.preorder && o.discountPct != null && o.discountPct >= -DEAL_WITHIN_PCT;
  await Promise.all([...byShop].map(([base, list]) => paced.run({ gapMs: SEALED_PACE.gapMs }, async () => {
    const ask = async (o) => {
      const q = o.title.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      try {
        const json = await storeGet(`${base}/search/suggest.json?q=${encodeURIComponent(q)}&resources%5Btype%5D=product&resources%5Blimit%5D=10`
          + '&resources%5Boptions%5D%5Bunavailable_products%5D=show', 'application/json');
        const hit = (json?.resources?.results?.products || []).find(p => p.handle === o._check);
        return hit ? (hit.available === false ? 'sold' : 'ok') : 'unknown';
      } catch { return 'unknown'; }
    };
    const deals = list.filter(deal).sort((a, b) => b.discountPct - a.discountPct);
    const rest = list.filter(o => !deal(o)).sort((a, b) => b.price - a.price);
    const step = rest.length / STOCK_CHECK.sample;
    const sample = rest.length <= STOCK_CHECK.sample ? rest : Array.from({ length: STOCK_CHECK.sample }, (_, i) => rest[Math.floor(i * step)]);
    const status = new Map();
    let trusted = true;
    for (const o of deals) unconfirmed.add(o);
    const note = (o, r) => {
      status.set(o, r);
      if (r === 'sold') { sold.add(o); unconfirmed.delete(o); }
      else if (r === 'ok' || trusted) unconfirmed.delete(o);
      if (r === 'sold' && trusted) { trusted = false; for (const x of list) if (status.get(x) !== 'ok' && !sold.has(x)) unconfirmed.add(x); }
    };
    for (const o of [...deals, ...sample]) {
      if (Date.now() > stopAt || status.size >= STOCK_CHECK.perShop) break;
      note(o, await ask(o));
    }
    if (!trusted) {
      for (const o of rest) {
        if (status.has(o)) continue;
        if (Date.now() > stopAt || status.size >= STOCK_CHECK.perShop) break;
        note(o, await ask(o));
      }
    }
  })));
}

// The whole catalogue: every store's in-stock sealed MTG with a reference price where we can find one.
// region 'th' prices in baht, 'au' in Australian dollars; `rate` is US dollars to that currency.
export async function sealedCatalog({ usdToThb, usdToAud } = {}, region = 'th') {
  const au = region === 'au';
  const rate = au ? usdToAud : usdToThb;
  const defaultArea = au ? 'Brisbane' : 'Bangkok';
  const now = Date.now(), start = now;
  const storeResults = await Promise.all((au ? SEALED_STORES_AU : SEALED_STORES).map(async (s) => {
    if (s.linkOnly) return { s, ok: true, items: [] };
    const key = `${region}:${s.id}`;
    try {
      // A shop reader stops turning pages at stopAt and keeps what it has; the deadline is the backstop.
      const stopAt = Date.now() + SEALED_PACE.readMs;
      const items = await withDeadline(paced.run({ gapMs: SEALED_PACE.gapMs }, () => s.run({ stopAt })), SEALED_PACE.deadlineMs);
      // A list read only in part doesn't replace a whole one read before.
      const prev = lastGood.get(key);
      if (!items.partial || !prev || prev.partial) lastGood.set(key, { items, at: now, partial: items.partial || null });
      return { s, ok: true, items, via: items.via, partial: items.partial || null };
    } catch (e) {
      const error = failText(e);
      const saved = lastGood.get(key);
      // The shop didn't answer this time: show its last good list (up to SAVED_MAX_MS old), marked with when it was read.
      if (saved && now - saved.at <= SAVED_MAX_MS) return { s, ok: false, items: saved.items, savedAt: new Date(saved.at).toISOString(), error };
      return { s, ok: false, items: [], error };
    }
  }));

  let index = [];
  try { index = setIndex(await groupsList()); } catch { index = []; }

  const all = storeResults.flatMap(({ s, items, savedAt, via }) => items.filter(i => i.price).map(i => ({ ...i, store: s, savedAt, via })));
  const sets = new Map();
  for (const o of all) { o.set = findSet(o.title, index); if (o.set) sets.set(o.set.key, o.set); }

  // Each set's sealed products from TCGplayer, recent sets first if we have to stop early.
  const setProducts = new Map();
  // At most 20 s (tcgcsv is cached for 6 hours, so this is only slow on a cold server): a set not read by then is
  // compared with nothing rather than making the whole answer late.
  await withDeadline(pool([...sets.values()], 6, async (set) => {
    const lists = await Promise.all(set.groups.map(g => groupSealed(g.groupId).catch(() => [])));
    setProducts.set(set.key, lists.flat());
  }), 20000).catch(() => {});

  const today = localDay(au ? 'Australia/Brisbane' : 'Asia/Bangkok');
  const offers = all.map(o => {
    const k = sealedKind(o.title);
    const rel = releaseInfo(o, today);
    const match = o.set ? matchProduct(o.title, setProducts.get(o.set.key)) : null;
    let ref = referenceFor(match);
    // A store price under a third or over 2.5x the reference usually means we matched the wrong product (a box
    // against a pack), so make no comparison rather than a silly one. Not when the two names say the same thing
    // ("Commander Deck - Revival Trance" at 2.6x is a dear deck, not a wrong match): those are compared as they are.
    const roughLocal = ref && rate ? ref.usd * rate : null;
    // A doubtful product is still named on the page ("far"), so "No US price found" is only said when none was.
    let far = null;
    if (roughLocal && (o.price > roughLocal * 2.5 || o.price < roughLocal / 3) && !sameWords(o.title, match.name)) { far = ref; ref = null; }
    const toLocal = (usd) => (au ? Math.round(usd * rate * 100) / 100 : Math.round(usd * rate));
    const refLocal = ref && rate ? toLocal(ref.usd) : null;
    return {
      title: o.title, kind: k.kind, kindLabel: KIND_LABEL[k.kind] || 'Other sealed', set: o.set ? o.set.groups[0].name.replace(/^Commander:\s*/i, '') : null,
      store: o.store.name, storeId: o.store.id, area: o.store.area || defaultArea, price: o.price, qty: o.qty, url: o.url,
      ref: ref ? { usd: ref.usd, local: refLocal, ...(au ? {} : { thb: refLocal }), source: ref.source, name: ref.name, url: ref.url } : null,
      discountPct: refLocal ? Math.round(((refLocal - o.price) / refLocal) * 1000) / 10 : null,
      ...(rel.preorder ? { preorder: true, ...(rel.releases ? { releases: rel.releases } : {}) } : {}),
      ...(far ? { far: { usd: far.usd, local: toLocal(far.usd), source: far.source, name: far.name, url: far.url } } : {}),
      ...(o.savedAt ? { savedAt: o.savedAt } : {}),
      _check: o.via === 'pages' && !o.savedAt ? o.key : null, _key: o.key, _wasUnconfirmed: !!(o.savedAt && o.unconfirmed),
    };
  });

  // Offers read from web pages: check their stock with the shop's search (see stockCheck), within the time left.
  // The check fills its sets as it goes, so when time runs out the answers so far are used.
  const checks = { sold: new Set(), unconfirmed: new Set() };
  const checkEnd = start + SEALED_PACE.totalMs - 5000;
  await withDeadline(stockCheck(offers.filter(o => o._check), checkEnd, checks), Math.max(0, checkEnd - Date.now() + 2000)).catch(() => {});
  // A shop shown from its last list keeps the marks that list had.
  for (const o of offers) if (o._wasUnconfirmed) checks.unconfirmed.add(o);
  // Frozen here: a check still running after the time limit can't change what is sent.
  const sold = new Set(checks.sold), unconfirmed = new Set(checks.unconfirmed);
  const shown = offers.filter(o => !sold.has(o)).map(o => { const { _check, _key, _wasUnconfirmed, ...rest } = o; return unconfirmed.has(o) ? { ...rest, stockUnconfirmed: true } : rest; });
  // The saved lists drop what the check found sold out and remember what it couldn't confirm.
  for (const { s, savedAt } of storeResults) {
    const saved = lastGood.get(`${region}:${s.id}`);
    if (!saved || savedAt) continue;
    const mine = offers.filter(o => o.storeId === s.id);
    const gone = new Set(mine.filter(o => sold.has(o)).map(o => o._key));
    const unsure = new Set(mine.filter(o => unconfirmed.has(o)).map(o => o._key));
    saved.items = Object.assign(saved.items.filter(i => !gone.has(i.key)).map(i => ({ ...i, unconfirmed: unsure.has(i.key) || undefined })),
      { via: saved.items.via, partial: saved.items.partial });
  }

  return {
    offers: shown,
    // count: on the shelf now; preorders: listed by the store but not out yet.
    // savedAt: the shop didn't answer, so these are its last good results, read at that time. via: how the shop was read
    // ('list' = its product list, 'pages' = its web pages), so a change in what a shop allows shows up in the data.
    // partial: the shop ran out of time or pages, so only part of its list was read.
    stores: storeResults.map(({ s, ok, items, error, savedAt, via, partial }) => {
      const pre = offers.filter(o => o.storeId === s.id && o.preorder).length;
      const gone = offers.filter(o => o.storeId === s.id && sold.has(o)).length;
      const unsure = offers.filter(o => o.storeId === s.id && unconfirmed.has(o)).length;
      return { id: s.id, name: s.name, site: s.site, area: s.area || defaultArea, page: s.page, ok,
        linkOnly: !!s.linkOnly, count: s.linkOnly ? null : items.length - pre - gone, ...(pre ? { preorders: pre } : {}),
        ...(savedAt ? { savedAt } : {}), ...(via ? { via } : {}), ...(partial ? { partial } : {}), ...(unsure ? { unconfirmed: unsure } : {}), ...(error ? { error } : {}) };
    }),
  };
}
