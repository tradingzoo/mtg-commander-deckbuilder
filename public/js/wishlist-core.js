// Card wishlist: the rules for keeping a list of wanted cards in the browser's storage, and for reading the
// card finder's answer into "the cheapest copy" and "the alt-art copies". No page code in here, so `npm test`
// can check every rule. The storage is always handed in.
import { parseDecklist } from './classify.js';

export const WISH_KEY = 'cdb.wish';               // the one storage entry the list is kept in
export const WISH_BROKEN = 'cdb.wish.broken';     // where an unreadable entry is copied before anything writes over it
export const PRICE_KEY = 'cdb.wish.prices';       // finder answers kept on the device for a while
export const VERSION = 1;
export const MAX_WISH = 300;
export const PRICE_TTL_MS = 30 * 60 * 1000;       // the finder itself caches store pages for 30 minutes
const MAX_NAME = 150;

// ---------- names ----------

export function cleanName(text) {
  return String(text ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
}

// One key per card: front face only ("Fire // Ice" = "Fire"), no accents, any case ("Dáin" = "Dain").
export function wishKey(name) {
  return cleanName(name).split(' // ')[0]
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[‘’ʼ]/g, "'")
    .toLowerCase().trim();
}

// A tile's text to a card name: "2× Sol Ring", "2 × Sol Ring", "2x Sol Ring" and "2 Sol Ring" lose the count;
// " (extra copy)" (cut/add) goes too.
export function nameFromTileText(text) {
  return cleanName(text)
    .replace(/^\d{1,2}\s*[×x]\s*(?=\S)/i, '')
    .replace(/^\d{1,2}\s+(?=\D)/, '')
    .replace(/\s*\(extra copy\)$/i, '')
    .trim();
}

// The commander card's heading: "Tymna the Weaver + Thrasios, Triton Hero" is two cards. When the page fell back
// to the commander's web address ("tymna-the-weaver-thrasios-triton-hero"), there is no real name: none.
export function commanderNames(heading) {
  const t = cleanName(heading);
  if (!t || !/[A-Z]/.test(t) || /^[a-z0-9-]+$/.test(t)) return [];
  return t.split(' + ').map(cleanName).filter(Boolean);
}

// "How your cards link" rows show short names only ("Kenrith"). Find the one loved card with that short name;
// none, or two with the same short name, gives null (no box rather than a wrong one).
export function fullFromShort(short, loved, shortName) {
  const want = wishKey(short);
  const hits = [...new Set((loved || []).filter(n => wishKey(shortName(n)) === want))];
  return hits.length === 1 ? hits[0] : null;
}

// Pasted text in any common list format, to card names (no quantities, no repeats, no section headers).
// Pastes from other sites: bullets ("- Sol Ring", "• Sol Ring") and TappedOut's tags ("*2X2*", "*f*", "*CMR*").
export function tidyPaste(text) {
  return String(text || '').split(/\r?\n/).map(line => line
    .replace(/^\s*(?:[-•·*–—]\s*|\d+[.)]\s+)(?=\S)/, '')
    .replace(/\s+\*[^*\s]{1,12}\*/g, '')
    // A price after the name ("Sol Ring  $1.50", "Sol Ring\t฿60") or a tab and anything after it, past the name.
    .replace(/(\S)\s+(?:US|A|AU)?[$฿€£]\s?\d[\d,]*(?:\.\d+)?\s*$/, '$1')
    .replace(/^(\s*\d+x?\t)?([^\t]*\S)(?:\t.*)?$/i, (m, qty, name) => (qty ? `${qty.trim()} ${name}` : name))
    .trimEnd()).join('\n');
}

// One line with commas ("Sol Ring, Lightning Bolt, Cloud, Midgar Mercenary") may be a list. Names can hold a
// comma too ("Cloud, Midgar Mercenary" alone is one card), so it is split with Scryfall's help (splitCommaList).
// -> the pieces, or null.
export function commaPieces(text) {
  const lines = String(tidyPaste(text) || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length !== 1) return null;
  const COUNT = /^\d+\s*x?\s+/i;
  const raw = lines[0].split(/\s*[,;]\s*/).map(cleanName).filter(Boolean);
  // A line from a deck list ("1 Krenko, Mob Boss", "Krenko, Mob Boss (DDT) 52") is one card, comma and all,
  // unless a later piece starts with a count too ("1 Sol Ring, 1 Arcane Signet" is a list).
  const listWithCounts = raw.slice(1).some(x => COUNT.test(x));
  if (!listWithCounts && (COUNT.test(lines[0]) || /\([A-Za-z0-9]{2,6}\)(?:\s+[0-9a-z★-]+)?(?:\s+\*[^*]+\*)*\s*$/i.test(lines[0]))) return null;
  const parts = raw.map(x => x.replace(COUNT, '')).filter(Boolean);
  return parts.length >= 2 ? parts : null;
}

// The pieces of a one-line list -> card names. `known(name)` says whether a name is a real card (lowercase set
// from Scryfall). "Cloud" + "Midgar Mercenary" join when "Cloud, Midgar Mercenary" is a card.
export function splitCommaList(pieces, known) {
  const out = [];
  for (let i = 0; i < pieces.length; i++) {
    const two = i + 1 < pieces.length ? `${pieces[i]}, ${pieces[i + 1]}` : null;
    if (two && known(two)) { out.push(two); i++; } else out.push(pieces[i]);
  }
  return out;
}

export function namesFromText(text) {
  const seen = new Set();
  const out = [];
  for (const e of parseDecklist(tidyPaste(text))) {
    const n = cleanName(e.name);
    const k = wishKey(n);
    if (!n || n.length < 2 || seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
}

// ---------- the list in storage ----------

function cleanCard(x) {
  if (!x || typeof x !== 'object') return null;
  const name = cleanName(x.name);
  if (!name) return null;
  const added = typeof x.added === 'string' && !Number.isNaN(Date.parse(x.added)) ? x.added : new Date(0).toISOString();
  return { name, added, from: cleanName(x.from).slice(0, 40) };
}

// -> { cards, problem } where problem is null, 'blocked' (storage refused) or 'broken' (unreadable entry, kept aside)
export function readWish(storage) {
  let raw;
  try { raw = storage.getItem(WISH_KEY); } catch { return { cards: [], problem: 'blocked' }; }
  if (raw == null || raw === '') return { cards: [], problem: null };
  let parsed;
  try { parsed = JSON.parse(raw); } catch { parsed = null; }
  const list = Array.isArray(parsed?.cards) ? parsed.cards : Array.isArray(parsed) ? parsed : null;
  if (!list) {
    try { storage.setItem(WISH_BROKEN, raw); } catch { /* no room for the copy: the entry itself is still there */ }
    return { cards: [], problem: 'broken' };
  }
  const seen = new Set();
  const cards = [];
  for (const x of list) {
    const c = cleanCard(typeof x === 'string' ? { name: x } : x);
    if (!c || seen.has(wishKey(c.name))) continue;
    seen.add(wishKey(c.name));
    cards.push(c);
    if (cards.length >= MAX_WISH) break;
  }
  return { cards, problem: null };
}

// -> { ok: true } or { ok: false, problem: 'full' | 'blocked' }
export function writeWish(storage, cards) {
  try {
    storage.setItem(WISH_KEY, JSON.stringify({ v: VERSION, cards: cards.slice(0, MAX_WISH) }));
    return { ok: true };
  } catch (e) {
    const full = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
    return { ok: false, problem: full ? 'full' : 'blocked' };
  }
}

export function hasWish(cards, name) {
  const k = wishKey(name);
  return cards.some(c => wishKey(c.name) === k);
}

// Newest first. Returns { cards, added: [names], already: [names], over: count left out at the limit }.
export function addNames(cards, names, from = '', now = new Date()) {
  let next = [...cards];
  const added = [], already = [];
  let over = 0;
  for (const raw of names) {
    const name = cleanName(raw);
    if (!name) continue;
    if (hasWish(next, name)) { already.push(name); continue; }
    if (next.length >= MAX_WISH) { over++; continue; }
    next = [{ name, added: now.toISOString(), from: cleanName(from).slice(0, 40) }, ...next];
    added.push(name);
  }
  return { cards: next, added, already, over };
}

export function removeName(cards, name) {
  const k = wishKey(name);
  const index = cards.findIndex(c => wishKey(c.name) === k);
  if (index < 0) return { cards, removed: null, index: -1 };
  return { cards: cards.filter((_, i) => i !== index), removed: cards[index], index };
}

// Undo: back where it was, unless it was added again meanwhile.
export function restoreCard(cards, card, index) {
  if (!card || hasWish(cards, card.name)) return cards;
  const next = [...cards];
  next.splice(Math.max(0, Math.min(index, next.length)), 0, card);
  return next.slice(0, MAX_WISH);
}

// Ticked = on the list, unticked = off.
export function setWish(cards, name, on, from = '') {
  if (on) return addNames(cards, [name], from).cards;
  return removeName(cards, name).cards;
}

// The finder corrected a typed name ("sol rin" -> "Sol Ring"): keep the entry's place; if the real name is
// already on the list, the typed one goes.
export function renameCard(cards, oldName, newName) {
  const name = cleanName(newName);
  const ko = wishKey(oldName), kn = wishKey(name);
  if (!name || ko === kn && cards.some(c => c.name === name)) return cards;
  const other = cards.findIndex(c => wishKey(c.name) === kn);
  return cards.flatMap(c => {
    if (wishKey(c.name) !== ko) return [c];
    return other >= 0 && wishKey(cards[other].name) !== ko ? [] : [{ ...c, name }];
  });
}

// ---------- art styles ----------

const LANGS = [
  [/\bjapanese\b|\bjpn?\b(?!\s*promo)|\bjp alt/i, 'Japanese'],
  [/\bchinese\b|\bsimplified\b|\btraditional chinese\b/i, 'Chinese'],
  [/\bkorean\b/i, 'Korean'], [/\brussian\b/i, 'Russian'], [/\bgerman\b/i, 'German'], [/\bfrench\b/i, 'French'],
  [/\bitalian\b/i, 'Italian'], [/\bspanish\b/i, 'Spanish'], [/\bportuguese\b/i, 'Portuguese'], [/\bphyrexian\b/i, 'Phyrexian'],
];

// Words stores use for a version with different art or frame. First match wins, so the most telling come first.
const STYLES = [
  [/\bserial(?:ized|ised)\b/i, 'Serialized'],
  [/\bsecret lair\b|^SLD$|\bSLD\b/i, 'Secret Lair'],
  [/\bmystical archives?\b|^STA$|\bSTA\b/i, 'Mystical Archive'],
  [/\bspecial guests?\b|^SPG$/i, 'Special Guests'],
  [/\banime\b/i, 'Anime'],
  [/\btextured\b/i, 'Textured'],
  [/\bborderless\b/i, 'Borderless'],
  [/\bextended(?:[\s-]*art)?\b/i, 'Extended Art'],
  [/\bshowcase\b/i, 'Showcase'],
  [/\bfull[\s-]*art\b/i, 'Full Art'],
  [/\bretro(?:[\s-]*frame)?\b|\bold[\s-]*(?:frame|border)\b/i, 'Retro Frame'],
  [/\betched\b/i, 'Etched'],
  [/\bthrum of the vestige\b/i, 'Thrum of the Vestige'],
  [/\bgodzilla\b/i, 'Godzilla Series'],
  [/\bdracula\b/i, 'Dracula Series'],
  [/\bneon[\s-]*ink\b/i, 'Neon Ink'],
  [/\bstained[\s-]*glass\b/i, 'Stained Glass'],
  [/\bposter\b/i, 'Poster'],
  [/\b([a-z]+) frame\b/i, (m) => `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} frame`],
  [/\balt(?:ernate|ernative|\.)?[\s-]*art\b/i, 'Alternate Art'],
  [/\bmagicfest\b|\bplayer rewards\b|\bfnm\b|\bprerelease\b|\bjudge\b|\bpromotional\b|\bstandard showdown\b|\barena league\b/i, 'Promo'],
];

// The words a store added around the card's name. The name itself is left out, so "Etched Champion" or
// "Judge's Familiar" never reads as an art version.
function textOf(listing, cardName = '') {
  let name = String(listing?.name || '');
  const front = String(cardName || '').split(' // ')[0].trim();
  if (front && wishKey(name).startsWith(wishKey(front))) name = name.slice(front.length);
  return [name, listing?.set, listing?.finish].filter(Boolean).join(' | ');
}

// "Japanese" for a Japanese copy, null for English. Some stores only say it in the link (Yannick:
// ".../lightning-bolt-42-sta-french"), so the last part of the link counts too.
export function languageOf(listing, cardName = '') {
  let slug = '';
  try { slug = decodeURIComponent(new URL(listing?.url || '').pathname.split('/').filter(Boolean).pop() || ''); } catch { /* no link */ }
  // The card's own name is taken out of the link first: "phyrexian-arena-..." is not a Phyrexian copy.
  const words = (x) => ` ${String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const front = String(cardName || '').split(' // ')[0];
  const link = front ? words(slug).replace(words(front), ' ') : words(slug);
  const t = `${textOf(listing, cardName)} | ${link}`;
  for (const [re, label] of LANGS) if (re.test(t)) return label;
  return null;
}

// Copies that are not the playable card: oversized, Art Series, tokens, gold-bordered and Collectors' Edition
// cards (not legal), playtest cards and proxies. They never show as a copy to buy.
const NOT_PLAYABLE = /\boversized\b|\bart series\b|\btoken\b|\bgold[\s-]*border(?:ed)?\b|\bcollectors'?\s*edition\b|\binternational edition\b|\bworld championship\b|\bplaytest\b|\bproxy\b|\bjumbo\b|\bnot tournament legal\b/i;
// "Art card" alone is an Art Series card; "Alternate Art Card" or "Full Art Card" is a playable copy. (Checked by
// hand rather than with a look-behind, which older iPhones cannot read.)
const ART_CARD = /(\b[a-z]+[\s-])?\bart card\b/gi;
const PLAYABLE_ART = /^(?:alternate|alternative|alt|full|extended|borderless)[\s-]$/i;
export function notPlayable(listing, cardName = '') {
  const t = textOf(listing, cardName);
  if (NOT_PLAYABLE.test(t)) return true;
  for (const m of t.matchAll(ART_CARD)) if (!PLAYABLE_ART.test(m[1] || '')) return true;
  return false;
}

// The art version a store's listing names, or null for a regular copy. Foil alone is not an alt art.
export function artStyle(listing, cardName = '') {
  const t = textOf(listing, cardName);
  for (const [re, label] of STYLES) {
    const m = t.match(re);
    if (!m) continue;
    // "Commander Collection: Black", "Double Masters 2022 Variants" and plain set names are not frames.
    if (typeof label === 'function') {
      if (/^(?:the|a|an|new|card|old|regular|normal|standard|modern|black|default|original|current|usual|m15)$/i.test(m[1])) continue;
      return label(m);
    }
    return label;
  }
  return null;
}

// Collector number and set from a listing, when the store wrote them:
//   Playmantis "Commander 2015 #268"; Good Games "693/451 (Commander Masters) - Borderless";
//   Raptor "(Borderless) 361 Uncommon Double Masters 2022"; Thai stores "Sol Ring (0358)" + set "FINAL FANTASY Commander";
//   Yannick "Lightning Bolt (042)" + set "SLD".
export function numberAndSet(listing) {
  const set = cleanName(listing?.set);
  const name = cleanName(listing?.name);
  let m = set.match(/^(.+?)\s+#\s*([0-9]+[a-z★]?)$/i);
  if (m) return { num: m[2], set: m[1] };
  m = set.match(/^([0-9]+[a-z★]?)(?:\/[0-9]+)?\s+\(([^)]+)\)/i);
  if (m) return { num: m[1], set: m[2] };
  m = set.replace(/^\([^)]*\)\s*/, '').match(/^([0-9]+[a-z★]?)\s+(?:(?:foil|common|uncommon|rare|mythic(?: rare)?|special|land|bonus|promo)\s+)*(.+)$/i);
  if (m) return { num: m[1], set: m[2].replace(/\s+(?:NM\/M|NM|LP|MP|HP)$/i, '') };
  m = name.match(/\((\d{1,4}[a-z]?)\)/);
  if (m && set) return { num: m[1], set };
  return null;
}

const setKey = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').replace(/s$/, '');
const numKey = (n) => String(n || '').toLowerCase().replace(/^0+(?=\d)/, '');

// The art version from Scryfall's own record of a printing.
export function styleFromPrinting(p) {
  if (!p) return null;
  const fx = p.frame_effects || [];
  const promo = p.promo_types || [];
  if (promo.includes('serialized')) return 'Serialized';
  if (p.set === 'sld' || p.set === 'sld2') return 'Secret Lair';
  if (p.set === 'sta') return 'Mystical Archive';
  if (p.set === 'spg') return 'Special Guests';
  if (promo.includes('textured')) return 'Textured';
  if (p.border_color === 'borderless') return 'Borderless';
  if (fx.includes('extendedart')) return 'Extended Art';
  if (fx.includes('showcase')) return 'Showcase';
  if (p.full_art && !/\bLand\b/.test(p.type_line || '')) return 'Full Art';
  if ((p.frame === '1993' || p.frame === '1997') && String(p.released_at || '') >= '2004') return 'Retro Frame';
  if (fx.includes('etched') || (p.finishes || []).join() === 'etched') return 'Etched';
  return null;
}

// Look a listing up in the card's printings (from /api/printings): [{ set, set_name, cn, style }].
export function printingFor(listing, printings) {
  const ns = numberAndSet(listing);
  if (!ns || !printings?.length) return null;
  const n = numKey(ns.num), s = setKey(ns.set);
  if (!s) return null;
  const sameNum = printings.filter(p => numKey(p.cn) === n);
  return sameNum.find(p => setKey(p.set) === s || setKey(p.set_name) === s)
    || sameNum.find(p => { const k = setKey(p.set_name); return s.length >= 6 && k.length >= 6 && (k.startsWith(s) || s.startsWith(k)); })
    || null;
}

// A listing that says nothing about its printing: no set and no words past the card's name (Playmantis when
// Scryfall could not name the set).
function silent(listing, cardName) {
  const front = wishKey(cardName);
  return !cleanName(listing.set) && wishKey(listing.name).replace(/\s*\(.*$/, '') === front && wishKey(listing.name) === front;
}

// The copy's condition from the store's words: NM, LP, MP, HP or DMG; null when the store does not say.
// Nox writes EX (excellent, about LP) and G (good, a played copy).
export function conditionOf(listing) {
  // The finish line only: set names hold letters such as "M" (Magic 2010 "M10") that read like conditions.
  const tail = String(listing?.set || '').match(/\b(NM\/M|NM|LP|MP|HP)\s*$/);
  const t = ` ${listing?.finish || ''} ${tail ? tail[1] : ''} `;
  if (/\b(?:damaged|dmg|dm|poor)\b/i.test(t)) return 'DMG'; // DM: Yannick's code ("Non-Foil - DM")
  if (/\b(?:hp|heavily played|heavy play)\b/i.test(t)) return 'HP';
  if (/\b(?:mp|moderately played|g|good|vg|very good|played)\b/i.test(t) && !/\b(?:lightly|heavily) played\b/i.test(t)) return 'MP';
  if (/\b(?:lp|lightly played|ex|excellent|sp|slightly played)\b/i.test(t)) return 'LP';
  if (/\b(?:nm|near mint|nm\/m|mint|m)\b/i.test(t)) return 'NM';
  return null;
}
export const PLAYED = new Set(['MP', 'HP', 'DMG']);

// What one listing is: { style, lang, foil, known, cond }.
export function describeListing(listing, printings, cardName = '') {
  const lang = languageOf(listing, cardName);
  let style = artStyle(listing, cardName);
  if (!style) style = printingFor(listing, printings)?.style || null;
  const foil = /\bfoil\b/i.test(textOf(listing)) && !/\bnon[\s-]?foil\b/i.test(textOf(listing));
  return { style, lang, foil, known: !!style || !!lang || !silent(listing, cardName), cond: conditionOf(listing) };
}

// The finder's answer (/api/find) -> what the wishlist shows:
// { cheapest, cheapestGood, alts, unread: [store names whose art could not be read], checked, failed: [names], linkOnly: [names] }.
// cheapest: the lowest-priced in-stock English copy at any store (any art).
// alts: for each alt-art version (and each other language), its cheapest in-stock copy, cheapest first, at most 6;
// the copy already shown as cheapest is not repeated.
export function pickCopies(find, printings = [], { maxAlts = 6 } = {}) {
  const stores = find?.stores || [];
  const cardName = find?.card?.name || '';
  const all = [];
  const unread = new Set();
  for (const s of stores) {
    if (s.linkOnly || !s.ok) continue;
    for (const l of s.listings || []) {
      if (!l.inStock || !(Number(l.price) > 0) || notPlayable(l, cardName)) continue;
      const d = describeListing(l, printings, cardName);
      if (!d.known) unread.add(s.name);
      all.push({ store: s.name, storeId: s.id, area: s.area || '', name: l.name, set: l.set || '', finish: l.finish || '', price: Number(l.price), qty: l.qty ?? null, url: l.url || s.searchUrl || '', ...d });
    }
  }
  const byPrice = (a, b) => (a.price - b.price) || (!!a.style - !!b.style) || (a.foil - b.foil);
  const english = all.filter(x => !x.lang).sort(byPrice);
  const cheapest = english[0] || null;
  // When the cheapest copy is a played one, also the cheapest in good condition (NM or LP, or not stated).
  const cheapestGood = cheapest && PLAYED.has(cheapest.cond) ? english.find(x => !PLAYED.has(x.cond)) || null : null;
  const groups = new Map();
  // A version already shown above in good condition is not repeated as an alt art.
  const shown = new Set([cheapest, cheapestGood].filter(x => x && x.style && !PLAYED.has(x.cond)).map(x => x.style));
  for (const x of [...all].sort(byPrice)) {
    if (x === cheapest || x === cheapestGood) continue;
    const label = x.lang ? (x.style ? `${x.lang} · ${x.style}` : x.lang) : x.style;
    if (!label || groups.has(label) || (!x.lang && shown.has(label))) continue;
    groups.set(label, { ...x, label });
  }
  const alts = [...groups.values()].sort(byPrice).slice(0, maxAlts);
  return {
    cheapest, cheapestGood, alts, moreAlts: Math.max(0, groups.size - alts.length),
    unread: [...unread],
    checked: stores.filter(s => !s.linkOnly && s.ok).length,
    failed: stores.filter(s => !s.linkOnly && !s.ok).map(s => s.name),
    linkOnly: stores.filter(s => s.linkOnly && !s.noSingles).map(s => ({ name: s.name, url: s.searchUrl })),
  };
}

// The online price to show when no store near zac has it: TCGplayer in US$, with a local estimate.
export function onlineEstimate(find) {
  const o = find?.online || {};
  if (!o.usd) return null;
  const rate = find.region === 'au' ? o.usdToAud : o.usdToThb;
  return { usd: o.usd.price, set: o.usd.set, url: o.usd.url || null, local: rate ? (find.region === 'au' ? Math.round(o.usd.price * rate * 100) / 100 : Math.round(o.usd.price * rate)) : null };
}

// Sum of the cheapest copies of the cards that have one.
export function totalOf(results) {
  let sum = 0, priced = 0;
  for (const r of results) if (r?.cheapest) { sum += r.cheapest.price; priced++; }
  return { sum: Math.round(sum * 100) / 100, priced };
}

// ---------- answers kept on the device ----------

export function readPrices(storage) {
  try {
    const p = JSON.parse(storage.getItem(PRICE_KEY));
    return p && p.v === VERSION && p.at && typeof p.at === 'object' ? p : { v: VERSION, at: {} };
  } catch { return { v: VERSION, at: {} }; }
}

export function cachedPrice(prices, region, name, now = Date.now()) {
  const e = prices.at?.[region]?.[wishKey(name)];
  return e && now - e.t < PRICE_TTL_MS ? e : null;
}

// Keeps answers younger than a day, at most 300 per region.
export function storePrice(prices, region, name, entry, now = Date.now()) {
  const at = { ...(prices.at || {}) };
  const mine = Object.entries({ ...(at[region] || {}), [wishKey(name)]: { ...entry, t: now } })
    .filter(([, e]) => now - e.t < 24 * 60 * 60 * 1000)
    .sort((a, b) => b[1].t - a[1].t).slice(0, MAX_WISH);
  at[region] = Object.fromEntries(mine);
  return { v: VERSION, at };
}
