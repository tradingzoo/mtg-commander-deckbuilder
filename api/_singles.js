// Singles deals (the card finder's Deals page, Singles view): for the 100 most-played Commander cards, every in-stock,
// near-mint, English copy at the region's stores is compared with the US price of that exact printing and finish
// (Scryfall's daily TCGplayer price). A copy whose printing we can't pin down is left out, never guessed.
//
// Why 100 cards (not 500): each card is up to 26 store requests in Thailand and up to 40 in Brisbane (search pages
// plus one product page per printing). 100 cards is at most ~2,600 / ~4,000 store requests per region every 6 hours
// and a first load of about 8 minutes in Thailand and 13 in Brisbane (measured 2026-12-08, see the pull request);
// 500 would be five times both. Store requests are paced: one at a time per store site, 300 ms apart, and a shop
// that answers 429 gets a per-minute budget under that rate for the rest of the run (see PACE in _stores.js).
// Products a Shopify quick search says are sold out aren't opened. A batch can take over a minute while another
// runs beside it, so api/singles.js may run up to 300 s (vercel.json).
import { getJson, sleep } from './_lib.js';
import { REGIONS, checkStore, paced, clearPace } from './_stores.js';
import { pool, words } from './_sealed.js';

export const BATCH = 5;   // cards per request
export const TOP_N = 100; // cards checked

const memo = new Map();
async function cached(key, ms, fn) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value;
  const value = await fn();
  memo.set(key, { at: Date.now(), value });
  return value;
}
export const clearSinglesMemo = () => { memo.clear(); resting.clear(); clearPace(); };

export const today = () => new Date().toISOString().slice(0, 10);

// ---------- Which cards ----------
// The most-played Commander cards: Scryfall's search sorted by EDHREC rank (basics left out). If Scryfall is down
// (or still busy after one wait), EDHREC's own top-100 list.
export function namesFromPages(pages, n = TOP_N) {
  return [...new Set(pages.flatMap(p => (p?.data || []).map(c => c.name)))].slice(0, n);
}

async function fetchTop() {
  const pages = [];
  let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent('f:commander game:paper -t:basic')}&order=edhrec`;
  for (let i = 0; url && i < Math.ceil(TOP_N / 175); i++) {
    if (i) await sleep(100);
    let r = await getJson(url).catch(() => null);
    if (r?.status === 429) { await sleep(1500); r = await getJson(url).catch(() => null); } // Scryfall: "slow down", once
    if (!r?.ok) break;
    pages.push(r.body);
    url = r.body?.has_more ? r.body.next_page : null;
  }
  const names = namesFromPages(pages);
  if (names.length >= TOP_N) return names;
  const r = await getJson('https://json.edhrec.com/pages/top/year.json').catch(() => null);
  if (!r?.ok) throw new Error('No card list');
  const lists = r.body?.container?.json_dict?.cardlists || [];
  const edhrec = [...new Set(lists.flatMap(l => (l.cardviews || []).map(c => c.name)))].slice(0, TOP_N);
  if (!edhrec.length) throw new Error('No card list');
  return edhrec;
}

// One list per day, kept two days, so every batch of one page load (which sends the day its first batch got) sees the
// same list. If that day's list is gone (a new server after midnight), today's is used and the page drops repeats.
export async function topCards(day) {
  const want = day && memo.has(`top:${day}`) ? day : today();
  const names = await cached(`top:${want}`, 48 * 3600 * 1000, fetchTop);
  return { day: want, names };
}

// ---------- What is this store copy? ----------
// DM is Yannick's own code for Damaged (its variants read "Non-Foil - DM").
const PLAYED = /\b(lp|mp|hp|dm|dmg|sp|ex|vg|gd|lightly|moderately|heavily|played|damaged|poor|excellent|good)\b/i;
const OTHER_LANG = /japanese|\bjp\b|\bjpn\b|chinese|korean|french|german|italian|spanish|portuguese|russian|phyrexian/i;
// "Surge Foil" and friends are separate printings or promo types on Scryfall, with their own price.
const SPECIAL_FOILS = {
  surge: 'surgefoil', rainbow: 'rainbowfoil', galaxy: 'galaxyfoil', textured: 'textured', confetti: 'confettifoil',
  halo: 'halofoil', ripple: 'ripplefoil', raised: 'raisedfoil', fracture: 'fracturefoil', gilded: 'gilded',
  'double rainbow': 'doublerainbow', 'oil slick': 'oilslick', 'step-and-compleat': 'stepandcompleat', neon: 'neonink',
  'mana foil': 'manafoil', 'first place': 'firstplacefoil', 'dragon scale': 'dragonscalefoil', 'singularity': 'singularityfoil',
  cosmic: 'cosmicfoil', 'chocobo track': 'chocobotrackfoil',
};
// Words that may sit before "Foil" without making it a special foil.
const PLAIN_BEFORE_FOIL = /^(non|near|mint|nm|regular|normal|traditional|etched|common|uncommon|rare|mythic|borderless|showcase|art|frame|extended|retro|full|and|the|of)$/;

const stripZeros = (n) => String(n).toLowerCase().replace(/^0+(?=\d)/, '');
// Does a Scryfall collector number match one the store gave? The List numbers its cards "C18-222"; stores write "222".
const numberIn = (cn, numbers) => {
  const full = stripZeros(cn), tail = stripZeros(String(cn).split('-').pop());
  return numbers.includes(full) || (full !== tail && numbers.includes(tail));
};
const SPECIAL_TYPES = new Set([...Object.values(SPECIAL_FOILS), 'serialized']);

export function copyInfo(listing) {
  const name = String(listing.name || ''), set = String(listing.set || ''), finish = String(listing.finish || '');
  const text = `${name} ${finish} ${set}`;
  const lower = text.toLowerCase().replace(/non[-\s]?foil/g, ' ');
  // Special foil: a named kind ("Surge Foil") or an unknown word before "Foil" ("Pool Party Foil").
  let special = null;
  for (const [k, v] of Object.entries(SPECIAL_FOILS)) if (new RegExp(`\\b${k} foil\\b`).test(lower)) special = v;
  if (!special) {
    for (const m of lower.matchAll(/\b([a-z][a-z-]*) foil\b/g)) if (!PLAIN_BEFORE_FOIL.test(m[1])) special = 'unknown';
  }
  const foil = /etched/i.test(text) ? 'etched'
    : typeof listing.foil === 'boolean' ? (listing.foil ? 'foil' : 'nonfoil')
    : /\bfoil\b/.test(lower) ? 'foil' : 'nonfoil';
  // Collector numbers the store names: Yannick links end "-115-ltc"; "(0358)" or "(1604 - Foil)" in a name;
  // "#268", "115 (Set)", "41/306 (Set)" or "(Retro Frame) 275 Uncommon ..." in an Australian set text; Sabai's card_number.
  const numbers = new Set();
  if (listing.number) numbers.add(stripZeros(listing.number));
  for (const m of `${name} ${set}`.matchAll(/\((\d{1,4}[a-z]?)(?:\s+-\s+[^)]*)?\)/gi)) numbers.add(stripZeros(m[1]));
  for (const m of set.matchAll(/#(\d{1,4}[a-z]?)\b/gi)) numbers.add(stripZeros(m[1]));
  const lead = set.replace(/^(\([^)]*\)\s*)+/, '').match(/^(\d{1,4}[a-z]?)(?:\/\d+)?\s+\S/i);
  if (lead) numbers.add(stripZeros(lead[1]));
  return {
    foil, special,
    serialized: /serial/i.test(text),
    played: PLAYED.test(`${finish} ${listing.cond || ''}`.replace(/near mint|\bnm\b|nm\/m/gi, '')),
    otherLang: OTHER_LANG.test(`${name} ${finish}`),
    fromUrl: (String(listing.url || '').match(/-(\d+[a-z]?)-([a-z0-9]{3,6})$/) || []).slice(1),
    numbers: [...numbers],
    treat: {
      extendedart: /extended art/i.test(text),
      borderless: /borderless/i.test(text),
      showcase: /showcase/i.test(text),
      retro: /retro|old frame|1997 frame/i.test(text),
      fullart: /full art/i.test(text),
    },
  };
}

const treatsOf = (p) => ({
  extendedart: (p.frame_effects || []).includes('extendedart'),
  borderless: p.border_color === 'borderless',
  showcase: (p.frame_effects || []).includes('showcase'),
  retro: p.frame === '1997' || p.frame === '1993',
  fullart: !!p.full_art,
});

// Word lists for set names, with plurals folded ("Mystical Archives" = "Mystical Archive").
const setWords = (s) => words(String(s || '')).split(' ').filter(Boolean).map(w => (w.length > 3 ? w.replace(/s$/, '') : w));

// Which of this card's printings could the store's set text mean? The set code or full name first; otherwise the
// set whose name has the most words, all of them in the store's text ("Commander: Tarkir: Dragonstorm" and
// "Tarkir: Dragonstorm Commander Decks" both mean Scryfall's "Tarkir: Dragonstorm Commander").
export function printsForSet(setText, prints) {
  const raw = String(setText || '').replace(/\bvariants?\b/gi, '').replace(/#\d+[a-z]?/gi, '');
  const s = words(raw);
  if (!s) return [];
  const exact = prints.filter(p => p.set === s || words(p.set_name) === s);
  if (exact.length) return exact;
  const have = new Set(setWords(raw));
  let best = 0, names = [];
  for (const n of new Set(prints.map(p => p.set_name))) {
    const w = setWords(n);
    if (!w.length || (w.length === 1 && w[0].length < 5) || !w.every(x => have.has(x))) continue;
    if (w.length > best) { best = w.length; names = [n]; } else if (w.length === best) names.push(n);
  }
  return prints.filter(p => names.includes(p.set_name));
}

export const priceOf = (p, foil) => {
  const v = foil === 'etched' ? p.prices?.usd_etched : foil === 'foil' ? p.prices?.usd_foil : p.prices?.usd;
  return v == null ? null : Number(v);
};

// The printing this copy is, or null when it isn't clear (or the copy isn't near mint English, or the printing
// isn't out yet). Returns { print, usd, foil }.
export function matchPrint(listing, prints, day = today()) {
  const c = copyInfo(listing);
  if (c.played || c.otherLang || c.serialized) return null;
  let cands, exact = true;
  if (listing.scryfallId) {
    // Sabai and Playmantis give the Scryfall id. If the store's own number disagrees with it, trust neither.
    // An id we don't have among the English paper printings (another language, a stale id): skip.
    cands = prints.filter(p => p.id === listing.scryfallId);
    if (!cands.length) return null;
    if (c.numbers.length && !numberIn(cands[0].collector_number, c.numbers)) return null;
  }
  if (!cands?.length && c.fromUrl.length) cands = prints.filter(p => p.set === c.fromUrl[1] && stripZeros(p.collector_number) === stripZeros(c.fromUrl[0]));
  if (!cands?.length) {
    const inSet = printsForSet(listing.set, prints);
    if (c.numbers.length) {
      // A number named but not found in the set it names: unclear, skip.
      cands = inSet.filter(p => numberIn(p.collector_number, c.numbers));
    } else {
      cands = inSet;
      exact = false;
    }
  }
  cands = cands.filter(p => (p.lang || 'en') === 'en' && (p.finishes || []).includes(c.foil) && priceOf(p, c.foil) != null);
  if (!exact) {
    // A special foil needs a printing of that kind; an unknown special foil can't be told apart.
    if (c.special === 'unknown') return null;
    if (c.special) cands = cands.filter(p => (p.promo_types || []).includes(c.special));
    // A treatment named on the listing must match; a listing that names none means the plain version.
    const named = Object.keys(c.treat).filter(k => c.treat[k]);
    if (named.length) {
      cands = cands.filter(p => { const t = treatsOf(p); return named.every(k => t[k]); });
    } else if (cands.length > 1) {
      // Old frames (Prophecy) count as plain when that's all there is.
      const plain = cands.filter(p => { const t = treatsOf(p); return !Object.values(t).some(Boolean) && !(p.promo_types || []).some(x => SPECIAL_TYPES.has(x)); });
      if (plain.length) cands = plain;
    }
  }
  // Not out yet: a pre-order, so not something you can buy and take home today.
  cands = cands.filter(p => !p.released_at || p.released_at <= day);
  if (!cands.length) return null;
  const usds = cands.map(p => priceOf(p, c.foil));
  const lo = Math.min(...usds), hi = Math.max(...usds);
  // Several printings left: only fine when they cost about the same, then use the cheaper (stricter) price.
  if (cands.length > 1 && hi > lo * 1.1 + 0.25) return null;
  return { print: cands[usds.indexOf(lo)], usd: lo, foil: c.foil };
}

// ---------- One batch of cards ----------
const PRINT_FIELDS = ['id', 'name', 'set', 'set_name', 'collector_number', 'lang', 'finishes', 'frame', 'frame_effects',
  'border_color', 'full_art', 'promo_types', 'released_at', 'prices', 'purchase_uris', 'scryfall_uri'];
const slim = (p) => Object.fromEntries(PRINT_FIELDS.map(k => [k, p[k]]));

// Every paper printing of every card in the batch: one Scryfall search (paged, 100 ms apart), not one per card.
export async function printsForBatch(names) {
  return cached(`p:${names.join('|')}`, 6 * 3600 * 1000, async () => {
    const q = `(${names.map(n => `!"${n.replace(/"/g, '')}"`).join(' or ')}) game:paper`;
    let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints`;
    const out = new Map(names.map(n => [n, []]));
    for (let i = 0; url && i < 8; i++) {
      if (i) await sleep(100);
      const r = await getJson(url);
      if (r.status === 404 && i === 0) break; // none of these cards found: nothing to match, not an outage
      if (!r.ok) { if (i === 0) throw new Error('Scryfall did not answer'); break; }
      for (const p of r.body?.data || []) out.get(p.name)?.push(slim(p));
      url = r.body?.has_more ? r.body.next_page : null;
    }
    return out;
  });
}

const FINISH_LABEL = { nonfoil: 'Non-foil', foil: 'Foil', etched: 'Etched foil' };
// A store that failed 3 cards in a row is left alone for 10 minutes on this server (a site that is down or slow
// isn't asked again for every card); its cards count as "couldn't check".
const resting = new Map(); // store id -> { streak, until }
const isResting = (id) => (resting.get(id)?.until || 0) > Date.now();
function noteResult(id, ok) {
  const r = resting.get(id) || { streak: 0, until: 0 };
  r.streak = ok ? 0 : r.streak + 1;
  if (r.streak >= 3) { r.until = Date.now() + 10 * 60 * 1000; r.streak = 0; }
  resting.set(id, r);
}

// "(1757) 1757 Rare Secret Lair Drop Series" -> "1757 Rare Secret Lair Drop Series"; "(Borderless) (0052) 52 Foil" -> "(Borderless) 52 Foil".
export const tidySet = (s) => String(s || '').replace(/\((0*)(\d+[a-z]?)\)\s+(\2)\b/gi, '$3');

export const round = (n, region) => (region === 'au' ? Math.round(n * 100) / 100 : Math.round(n));

export async function singlesBatch(names, { region = 'th', fx = {}, day = today() } = {}) {
  // Shops with no single cards (Target) are not part of the singles list.
  const stores = REGIONS[region].stores.filter(s => !s.noSingles);
  const rate = region === 'au' ? fx.usdToAud : fx.usdToThb;
  let prints = new Map(), printsOk = true;
  try { prints = await printsForBatch(names); } catch { printsOk = false; }
  const tally = new Map(stores.map(s => [s.id, { id: s.id, name: s.name, site: s.site, area: s.area || REGIONS[region].area,
    linkOnly: !!s.linkOnly, page: `https://${s.site}`, searched: 0, failed: 0, copies: 0, matched: 0 }]));
  const perCard = await pool(names, 2, async (name) => {
    const front = name.split(' // ')[0];
    const results = await Promise.all(stores.map(async (s) => {
      if (!s.linkOnly && isResting(s.id)) return { id: s.id, ok: false, resting: true, listings: [] };
      const r = await paced.run(true, () => checkStore(s, front, { all: true, sets: false, inStockOnly: true }));
      if (!s.linkOnly) noteResult(s.id, r.ok);
      return r;
    }));
    const mine = prints.get(name) || [];
    const offers = [];
    for (const s of results) {
      const t = tally.get(s.id);
      if (s.linkOnly) continue;
      t.searched++;
      if (!s.ok) { t.failed++; continue; }
      // Some of its pages didn't answer: what it did answer is used, but the card counts as not fully checked here.
      if (s.lost) t.failed++;
      for (const l of s.listings || []) {
        if (!l.inStock || !l.price || l.preorder) continue;
        t.copies++;
        const m = matchPrint(l, mine, day);
        if (!m) continue;
        t.matched++;
        const local = rate ? round(m.usd * rate, region) : null;
        offers.push({
          // Sabai's finish says "Non-foil" on some foils (see parseSabai), so its detail names the finish we matched.
          title: name, detail: [tidySet(l.set), typeof l.foil === 'boolean' ? FINISH_LABEL[m.foil] : l.finish].filter(Boolean).join(' · '),
          store: s.name, storeId: s.id, area: s.area, price: l.price, qty: l.qty, url: l.url,
          ref: { usd: m.usd, local, source: 'market',
            name: `${m.print.set_name} #${m.print.collector_number}${m.foil !== 'nonfoil' ? ` (${m.foil})` : ''}`,
            url: m.print.purchase_uris?.tcgplayer || m.print.scryfall_uri },
          discountPct: local ? Math.round(((local - l.price) / local) * 1000) / 10 : null,
        });
      }
    }
    return { name, offers, failed: results.filter(s => !s.ok || s.lost).map(s => s.id) };
  });
  return { perCard, stores: [...tally.values()], printsOk };
}
