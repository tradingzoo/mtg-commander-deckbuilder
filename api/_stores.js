// Store lookups for the card finder. Each store reads its own public search page, the same one a
// shopper sees, and turns it into { name, set, finish, price, qty, inStock, url } listings.
// Parsers are pure functions so tests can feed them saved page shapes.
import { AsyncLocalStorage } from 'node:async_hooks';
import { USER_AGENT } from './_lib.js';

const TIMEOUT_MS = 8000;

// Lowercase, no accents, straight apostrophes, single spaces. "Dáin" -> "dain".
export function norm(s) {
  return decodeEntities(String(s || ''))
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[‘’ʼ]/g, "'")
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

export function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

// Does a store's product title name this card? "Gimli of the Glittering Caves (Extended Art) [LTC]" yes,
// "Gimli's Axe" no. Front face only for double-faced cards.
// `numbered` also accepts a collector number straight after the name ("Sol Ring 267/342 (Commander...)"),
// the way Australian stores write titles.
export function titleMatches(title, cardName, { numbered = false } = {}) {
  const want = norm(String(cardName).split(' // ')[0]);
  const t = norm(title);
  if (!t.startsWith(want)) return false;
  const rest = t.slice(want.length);
  return rest === '' || /^\s*[\[(\-–—/|,:]/.test(rest) || (numbered && /^\s+\d/.test(rest));
}

// Other card games that share shelves (and search results) with Magic.
export const NOT_MTG = /riftbound|pok[eé]mon|one piece|lorcana|digimon|gundam|flesh and blood|yu-?gi-?oh|altered|shadowverse|union arena|weiss|vanguard|star wars unlimited|sorcery|final fantasy tcg|dragon ball/i;

const between = (s, open, close) => {
  const i = s.indexOf(open); if (i < 0) return '';
  const j = s.indexOf(close, i + open.length); return j < 0 ? '' : s.slice(i + open.length, j);
};
const stripTags = (s) => decodeEntities(s.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const money = (s) => { const n = Number(String(s).replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };

// A store that answers 429 ("slow down") is asked once more after the wait it names (at most 5 seconds; 3 if it names
// none). In paced mode (singles) a second 429 gets one more try after `again`: some shops count requests per minute.
export const BUSY_WAIT_MS = { max: 5000, default: 3000, again: 10000 };

// Paced mode (the Deals page's singles, which check 100 cards in a row): one request at a time per store site, at
// least PACE.gapMs after the last one finished, and a slow site gets PACE.timeoutMs to answer (not 8 s), since a
// batch has 300 s. Shops that limit visitors (1st Pick, Playmantis, Good Games) count requests per minute: their 429s
// came about once a minute at a steady pace. So the first 429 from a site sets its budget: PACE.share of the requests
// it took in the last PACE.windowMs, never fewer than PACE.minBudget. From then on, for PACE.budgetForMs (longer
// than a whole run), that site gets at most that many requests per window; another 429 cuts the budget again.
// This lives in one server's memory: two batches answered by two Vercel servers at once each keep their own count.
// The Cards page (one card, a few requests per store) isn't paced.
export const PACE = { gapMs: 300, timeoutMs: 15000, windowMs: 60000, share: 0.8, minBudget: 10, budgetForMs: 20 * 60000 };
const sites = new Map(); // host -> { hits: [request start times], budget, until }
const site = (host) => { if (!sites.has(host)) sites.set(host, { hits: [], budget: 0, until: 0 }); return sites.get(host); };
const prune = (st, now) => { while (st.hits.length && st.hits[0] <= now - PACE.windowMs) st.hits.shift(); };
export const clearPace = () => sites.clear();
export const paceOf = (host) => ({ ...site(host), hits: site(host).hits.length });
function noteHit(host) { const st = site(host); const now = Date.now(); prune(st, now); st.hits.push(now); }
function noteBusy(host) {
  const st = site(host); const now = Date.now(); prune(st, now);
  const from = st.until > now ? st.budget : st.hits.length;
  st.budget = Math.max(PACE.minBudget, Math.floor(from * PACE.share));
  st.until = now + PACE.budgetForMs;
}
async function underBudget(host) {
  const st = site(host);
  for (;;) {
    const now = Date.now(); prune(st, now);
    if (st.until <= now || st.hits.length < st.budget) return;
    await new Promise(r => setTimeout(r, st.hits[0] + PACE.windowMs - now + 5));
  }
}
export const paced = new AsyncLocalStorage();
const lanes = new Map(); // host -> promise of the last request's turn
function turn(host) {
  const prev = lanes.get(host) || Promise.resolve();
  let release;
  const mine = new Promise(r => { release = r; });
  lanes.set(host, prev.then(() => mine));
  // A caller can ask for longer gaps: paced.run({ gapMs }, ...). The Sealed list does, since it reads whole pages.
  const gap = paced.getStore()?.gapMs ?? PACE.gapMs;
  return prev.then(() => underBudget(host)).then(() => ({ done: () => setTimeout(release, gap) }));
}

// Each request a store reader makes; a lost one (error, timeout, still busy) is counted in `lost` for the caller.
// The Sealed list uses it too (as storeGet), so both share one queue per shop site.
export async function storeGet(url, accept) { return get(url, accept); }
async function get(url, accept) {
  if (paced.getStore()) {
    const t = await turn(new URL(url).hostname);
    try { return await getNow(url, accept, 2, PACE.timeoutMs); } finally { t.done(); }
  }
  return getNow(url, accept, 1, TIMEOUT_MS);
}
async function getNow(url, accept, triesLeft, timeoutMs, tried = 0) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  let wait = 0;
  try {
    const host = new URL(url).hostname;
    if (paced.getStore()) noteHit(host);
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': USER_AGENT, Accept: accept } });
    if (r.status === 429 && paced.getStore()) noteBusy(host);
    if (r.status === 429 && tried < triesLeft) {
      const after = Number(r.headers.get('retry-after')) * 1000;
      wait = tried ? BUSY_WAIT_MS.again : Math.min(BUSY_WAIT_MS.max, after > 0 ? after : BUSY_WAIT_MS.default);
    } else {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return accept.includes('json') ? await r.json() : await r.text();
    }
  } finally { clearTimeout(t); }
  await new Promise(res => setTimeout(res, wait));
  if (paced.getStore()) await underBudget(new URL(url).hostname);
  return getNow(url, accept, triesLeft, timeoutMs, tried + 1);
}

// ---------- 1st Pick (Shopify) ----------
// search/suggest.json gives matching products; each product's .js gives every condition and whether it's in stock.
export function parseShopifySuggest(json, cardName) {
  const products = json?.resources?.results?.products || [];
  return products.filter(p => titleMatches(p.title, cardName)).map(p => ({
    handle: p.handle, title: decodeEntities(p.title), url: String(p.url || `/products/${p.handle}`).split('?')[0], available: !!p.available,
  }));
}

// Shopify prices in product .js are in satang (1/100 baht).
export function parseShopifyProduct(prod, base, title) {
  const name = decodeEntities(title || prod.title || '');
  const set = (name.match(/\[([^\]]+)\]\s*$/) || [])[1] || '';
  const label = name.replace(/\s*\[[^\]]+\]\s*$/, '');
  const rows = (prod.variants || []).map(v => ({
    name: label, set, finish: v.title || v.public_title || '', price: typeof v.price === 'number' ? v.price / 100 : money(v.price),
    qty: null, inStock: !!v.available, url: base + (prod.url || `/products/${prod.handle}`),
  }));
  // Each printing lists every condition; keep the ones you can buy, or one sold-out row so it still shows.
  const buyable = rows.filter(r => r.inStock);
  return buyable.length ? buyable : rows.slice(0, 1);
}

// 1st Pick and Big Bear run Shopify with the same card catalogue app, so one reader covers both.
// inStockOnly (the Deals page's singles): skip opening products the search already says are sold out.
const shopify = (base) => async (cardName, { inStockOnly = false } = {}) => {
  const q = encodeURIComponent(cardName);
  const json = await get(`${base}/search/suggest.json?q=${q}&resources%5Btype%5D=product&resources%5Blimit%5D=10`, 'application/json');
  const hits = parseShopifySuggest(json, cardName).slice(0, 6).filter(h => !inStockOnly || h.available);
  const listings = [];
  let lost = 0; // product pages that didn't answer: the card wasn't fully checked at this store
  for (const h of hits) {
    try { listings.push(...parseShopifyProduct(await get(`${base}/products/${h.handle}.js`, 'application/json'), base, h.title)); }
    catch { lost++; listings.push({ name: h.title, set: '', finish: '', price: null, qty: null, inStock: h.available, url: base + h.url }); }
  }
  return { listings, lost, searchUrl: `${base}/search?q=${q}` };
};

// ---------- Power9 (its own shop app since December 2026, no longer Shopify) ----------
// Its /shop page reads a JSON stock API: /api/stock?grouped=true&withPrices=true&search=NAME answers { items: [...] },
// one item per printing and finish on the shelf (sold-out stock isn't listed), with cardName, setName, setCode,
// collectorNumber, foil, variation ("Borderless", "Extended Art", or a bare number), condition, priceTHB for that
// condition, totalAvailable and scryfallId. Each printing has its own page at /p/c/{set}/{number}[/foil].
export function parsePower9(json, cardName, base = 'https://power9cardstore.com') {
  return (json?.items || []).filter(i => (i.gameId || 'mtg') === 'mtg' && (i.productType || 'single') === 'single' && titleMatches(i.cardName, cardName))
    .map(i => {
      const qty = Number(i.totalAvailable ?? i.availableQty) || 0;
      // "0358" and "0239 - Traditional Foil" only repeat the number and the finish.
      const look = String(i.variation || '').replace(/^\d+\s*(?:-\s*)?/, '').replace(/^(?:traditional\s+)?(?:non-?)?foil$/i, '').trim();
      const setKey = String(i.setCode || '').trim() || i.set || '';
      const num = i.collectorNumber != null && i.collectorNumber !== '' ? String(i.collectorNumber) : null;
      return {
        name: decodeEntities(i.cardName) + (look ? ` (${look})` : ''), set: [i.setName || i.set, num ? `#${num}` : ''].filter(Boolean).join(' '),
        finish: i.foil ? 'Foil' : 'Non-foil', ...(i.condition ? { cond: i.condition } : {}),
        price: money(i.priceTHB ?? i.prices?.[i.condition || 'NM']), qty: qty || null, inStock: qty > 0,
        url: setKey && num ? `${base}/p/c/${encodeURIComponent(setKey)}/${encodeURIComponent(num)}${i.foil ? '/foil' : ''}`
          : `${base}/shop?search=${encodeURIComponent(i.cardName)}`,
        scryfallId: i.scryfallId || null, number: num, foil: !!i.foil,
      };
    });
}

// The search also finds other cards with the name inside theirs ("Sol Ring" finds Solemn Offering), so up to
// POWER9_PAGES pages of 100 are read.
export const POWER9_PAGES = 3;
async function power9(cardName) {
  const base = 'https://power9cardstore.com';
  const listings = [];
  for (let page = 1; page <= POWER9_PAGES; page++) {
    const json = await get(`${base}/api/stock?grouped=true&withPrices=true&gameId=mtg&limit=100&page=${page}&search=${encodeURIComponent(cardName)}`, 'application/json');
    listings.push(...parsePower9(json, cardName, base));
    if (page >= (Number(json?.pagination?.totalPages) || 1)) break;
  }
  return { listings, searchUrl: `${base}/shop?search=${encodeURIComponent(cardName)}` };
}

// ---------- Yannick The Gathering (server-rendered search page) ----------
// Only in-stock products get a card; out-of-stock matches are summarised as "We know N matching products...".
export function parseYannick(html, cardName, base = 'https://yannickthegathering.com') {
  const listings = [];
  for (const chunk of html.split('<article class="row-product').slice(1)) {
    const art = chunk.split('</article>')[0];
    const nameP = between(art, '<p class="row-name">', '</p>');
    if (!nameP) continue;
    const title = stripTags(nameP);
    if (!titleMatches(title, cardName)) continue;
    const href = (nameP.match(/href="([^"]+)"/) || [])[1] || '';
    const amount = (art.match(/product-card-price-amount"[^>]*>([\s\S]*?)<\/p>/) || [])[1] || '';
    const price = money(stripTags(amount).replace('฿', ''));
    const options = [...art.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map(m => decodeEntities(m[1]).trim()).filter(Boolean);
    const qtyText = (art.match(/title="[^"]*Total qty:\s*([0-9+]+)/) || [])[1] || null;
    // Labels seen: --in "In stock", --low "Only 2 left". Anything saying sold out / out of stock counts as gone.
    const label = (art.match(/product-stock-label[^"]*"[^>]*>([^<]*)</) || [])[1] || '';
    const inStock = !/product-stock-label--(out|sold|none)/.test(art) && !/sold out|out of stock|หมด/i.test(label);
    const set = (title.match(/\(([A-Z0-9]{3,5})\)(?:\s+\w+)?\s*$/) || [])[1] || '';
    listings.push({
      name: title.replace(/\s*\([A-Z0-9]{3,5}\)(\s+\w+)?\s*$/, '').replace(/\s*\(\d+\)\s*$/, '') + (/\bJapanese\s*$/.test(title) ? ' (Japanese)' : ''),
      set, finish: options[0] || stripTags(between(art, 'product-variant-current">', '</p>')), price, qty: qtyText, inStock,
      url: href ? new URL(href, base).href.split('?')[0] : '',
    });
  }
  const oos = html.match(/We know\s*(?:<!-- -->)?\s*(\d+)\s*(?:<!-- -->)?\s*matching product/);
  return { listings, outOfStockCount: oos ? Number(oos[1]) : 0 };
}

async function yannick(cardName) {
  const base = 'https://yannickthegathering.com';
  const searchUrl = `${base}/search?q=${encodeURIComponent(cardName)}`;
  const { listings, outOfStockCount } = parseYannick(await get(searchUrl, 'text/html'), cardName, base);
  return { listings, outOfStockCount, searchUrl };
}

// ---------- Sabai Cards (Laravel + Inertia: the page JSON sits in a data-page attribute) ----------
export function parseSabai(html, cardName, base = 'https://sabaicards.com') {
  const raw = (html.match(/data-page="([^"]*)"/) || [])[1];
  if (!raw) throw new Error('no page data');
  const page = JSON.parse(decodeEntities(raw));
  const rows = page?.props?.datas?.data || [];
  return rows.filter(r => titleMatches(r.original_name || r.name, cardName)).map(r => {
    const qty = Number(r.quantity) || 0;
    const extra = String(r.name || '').slice(String(r.original_name || '').length).trim();
    const name = decodeEntities(r.original_name || r.name) + (extra ? ` ${extra}` : '');
    return {
      name, set: r.expansion || '', finish: r.variation === 'foil' ? 'Foil' : 'Non-foil',
      price: money(r.price), qty: qty || null, inStock: qty > 0 && Number(r.status ?? 1) === 1,
      url: `${base}/products/view/${r.id}`,
      // For the Deals page's singles (the Cards page doesn't show these). Sabai files some foils as "regular" rows named
      // "Sol Ring (1604 - Foil)" that share the non-foil row's Scryfall id, so the finish comes from the name too.
      scryfallId: r.scryfall_id || null, number: r.card_number ? String(r.card_number) : null,
      foil: r.variation === 'foil' || /\bfoil\b/i.test(extra.replace(/non[-\s]?foil/gi, '')),
      preorder: !!r.preorder_tag,
    };
  });
}

async function sabai(cardName) {
  const base = 'https://sabaicards.com';
  const searchUrl = `${base}/products/singles?search=${encodeURIComponent(cardName)}`;
  return { listings: parseSabai(await get(searchUrl, 'text/html'), cardName, base), searchUrl };
}

// ---------- LeveLmax TCG (tomorrowlion.com, Next.js server-rendered search) ----------
// Each result: <a href="/card/{id}"><h3>Name</h3></a> then <span class="truncate">NM · SET</span><span class="tnum">฿ 252</span>.
// A "Foil" badge sits on the image link just before. The page lists only cards they have.
export function parseLevelmax(html, cardName, base = 'https://www.tomorrowlion.com') {
  const h = html.replace(/<!-- -->/g, '');
  const re = /<a[^>]*href="\/card\/([0-9a-f-]+)[^"]*"[^>]*>\s*<h3[^>]*>([^<]*)<\/h3>/g;
  const listings = [];
  let m;
  while ((m = re.exec(h))) {
    const title = decodeEntities(m[2]).trim();
    if (!titleMatches(title, cardName)) continue;
    const after = h.slice(m.index, m.index + 2500);
    const sp = after.match(/<span class="truncate[^"]*"[^>]*>([^<]*)<\/span>\s*<span class="tnum[^"]*"[^>]*>([^<]*)</);
    const before = h.slice(Math.max(0, h.indexOf(`href="/card/${m[1]}`)), m.index);
    const [cond = '', set = ''] = sp ? decodeEntities(sp[1]).split('·').map(x => x.trim()) : [];
    listings.push({
      name: title, set, finish: [cond, />\s*Foil\s*</.test(before) ? 'Foil' : ''].filter(Boolean).join(' · '),
      price: sp ? money(sp[2].replace('฿', '')) : null, qty: null, inStock: true, url: `${base}/card/${m[1]}`,
    });
  }
  return { listings };
}

async function levelmax(cardName) {
  const base = 'https://www.tomorrowlion.com';
  const searchUrl = `${base}/cards?q=${encodeURIComponent(cardName)}`;
  return { ...parseLevelmax(await get(searchUrl, 'text/html'), cardName, base), searchUrl };
}

// ---------- Nox TCG (Chiang Mai, ships across Thailand) ----------
// JSON API behind their card search. Singles and foils are separate "variants"; in_stock=true keeps only cards they hold.
// Each result has stock: [{ condition, quantity, price_thb }].
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function parseNox(json, cardName, foil, base = 'https://noxtcg.com') {
  const out = [];
  for (const r of json?.results || []) {
    const name = String(r.name || '').replace(/\s*\(\d+\)\s*$/, '');
    if (!titleMatches(name, cardName)) continue;
    for (const st of r.stock || []) {
      const qty = Number(st.quantity) || 0;
      out.push({
        name: r.name, set: r.set?.name || r.set?.abbreviation || '',
        finish: [st.condition, foil || r.is_foil ? 'Foil' : ''].filter(Boolean).join(' · '),
        price: money(st.price_thb), qty: qty || null, inStock: qty > 0,
        url: `${base}/cards/mtg/${r.id}-${slug(r.clean_name || r.name)}`,
      });
    }
  }
  return out;
}

async function nox(cardName) {
  const base = 'https://noxtcg.com';
  const q = encodeURIComponent(cardName);
  const listings = [];
  for (const variant of ['singles', 'foils']) {
    const json = await get(`${base}/api/games/mtg/cards?variant=${variant}&q=${q}&in_stock=true&page=1&page_size=60`, 'application/json');
    listings.push(...parseNox(json, cardName, variant === 'foils', base));
  }
  return { listings, searchUrl: `${base}/cards/mtg?q=${q}` };
}

// ---------- Australian Shopify stores (Brisbane and Queensland) ----------
// Their quick search (search/suggest.json) is fuzzy and stops at 10 results, so we also read the full search page
// with a title: query and keep product links whose handle starts with the card's name. Each product's .js then
// gives the conditions, stock and price in cents (Australian dollars).
const handleOf = (s) => norm(s).replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Gameology puts the finish first on its foils: "FOIL Arcane Signet (Borderless) (LCC-104) - ...", handle "foil-arcane-signet-...".
const FINISH_FIRST = /^(?:etched\s+foil|foil\s+etched|foil)\s+/i;
export const auTitle = (t) => decodeEntities(String(t || '')).replace(/\s+/g, ' ').trim().replace(FINISH_FIRST, '');

// pageInStock: the search page was asked for in-stock products only, so what it lists counts as in stock.
export function auSearchHandles(suggestJson, searchHtml, cardName, { inStockOnly = false, pageInStock = false } = {}) {
  const front = String(cardName).split(' // ')[0];
  const want = handleOf(front);
  const out = new Map();
  for (const p of suggestJson?.resources?.results?.products || []) {
    if (titleMatches(auTitle(p.title), front, { numbered: true }) && p.handle) out.set(p.handle, !!p.available);
  }
  for (const m of String(searchHtml || '').matchAll(/href="(?:\/collections\/[^/"]+)?\/products\/([a-z0-9-]+)/g)) {
    const h = m[1].replace(/^foil-/, '');
    if ((h === want || h.startsWith(`${want}-`)) && (pageInStock || !out.has(m[1]))) out.set(m[1], pageInStock ? true : null);
  }
  // Ones the quick search says are in stock first, then unknown, then sold out.
  const rank = (v) => (v === true ? 0 : v === null ? 1 : 2);
  // inStockOnly (the Deals page's singles): products the quick search says are sold out aren't opened.
  return [...out.entries()].filter(([, v]) => !inStockOnly || v !== false).sort((a, b) => rank(a[1]) - rank(b[1])).map(([h]) => h);
}

// Is this Shopify product a Magic single (not a sleeve, a puzzle or another game's card)?
// Only type and vendor are checked against other games: card names ("Altered Ego") and tags ("Type: Sorcery") would trip it.
export function isMtgSingle(prod) {
  const type = String(prod?.type || prod?.product_type || '');
  const tags = Array.isArray(prod?.tags) ? prod.tags.join(' ') : String(prod?.tags || '');
  if (NOT_MTG.test(`${type} ${prod?.vendor || ''}`)) return false;
  if (/sleeve|deck ?box|playmat|binder|puzzle|dice|sealed|booster|accessor/i.test(type)) return false;
  return /magic|mtg|wizards/i.test(`${type} ${prod?.vendor || ''} ${tags}`);
}

// "Ancient Tomb 315/350 (Tempest)" -> set "315/350 (Tempest)"; "Sol Ring 7 Rare Foil Commander Collection: Black NM/M" -> "7 Rare Foil Commander Collection: Black".
// Gameology: "Sol Ring (CC1-007) - Commander Collection: Green - Magic The Gathering", "Sol Ring (Borderless) (CMM-703) -
// Commander Masters - Magic The Gathering", "Sol Ring - Human (0410) (LTC-410) - ...": set code and number in brackets,
// then the set name; the finish is a "Printing_Foil" / "Printing_Non-Foil" tag. Read as set "Commander Masters #703",
// name "Sol Ring (Borderless)".
const CODED_TITLE = /\(([A-Z0-9]{2,6})-(\d{1,4}[a-z]?)\)\s*-\s*(.+?)(?:\s*-\s*Magic:? The Gathering)?\s*$/i;
export function codedTitle(title, front) {
  const m = String(title).match(CODED_TITLE);
  if (!m || m.index < front.length) return null;
  // "Commander Masters (Borderless)": a look in the set name goes with the name.
  const setName = m[3].replace(/\s*\(([^)]*)\)/g, '').replace(/[\s:]+$/, '').trim();
  const looks = [title.slice(front.length, m.index), ...[...m[3].matchAll(/\(([^)]*)\)/g)].map(x => x[1])]
    .map(x => x.replace(/\(\d{1,4}\)/g, ' ').replace(/[()]/g, ' ').replace(/^[\s\-–—|:,]+|[\s\-–—|:,]+$/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const look = [...new Set(looks.map(x => x.toLowerCase()))].map(k => looks.find(x => x.toLowerCase() === k)).join(', ');
  return { name: front + (look ? ` (${look})` : ''), set: `${setName} #${m[2].replace(/^0+(?=\d)/, '')}` };
}
const printingTag = (prod) => {
  const tags = Array.isArray(prod?.tags) ? prod.tags : String(prod?.tags || '').split(',');
  const t = tags.map(x => String(x).trim()).find(x => /^printing_/i.test(x));
  return !t ? '' : /etched/i.test(t) ? 'Etched Foil' : /non-?foil/i.test(t) ? 'Non-foil' : /foil/i.test(t) ? 'Foil' : '';
};

export function parseAuProduct(prod, base, cardName) {
  const raw = decodeEntities(prod?.title || '').replace(/\s+/g, ' ').trim();
  const title = auTitle(raw);
  const front = String(cardName).split(' // ')[0];
  const coded = codedTitle(title, front);
  const set = coded ? coded.set : title.slice(front.length).replace(/^[\s\-–—|:,]+/, '').replace(/\s+(NM\/M|NM|LP|MP|HP)$/i, '').trim();
  // Raptor writes the condition at the end of the title ("... NM/M"); kept apart for the Deals page.
  const cond = (title.match(/\s(NM\/M|NM|LP|MP|HP)$/i) || [])[1] || '';
  const lead = (raw.match(FINISH_FIRST) || [''])[0].trim();
  // "FOIL Arcane Signet (Foil Etched) (SLD-589)" is tagged Printing_Foil but is the etched printing.
  const tagged = printingTag(prod) || (lead ? (/etched/i.test(lead) ? 'Etched Foil' : 'Foil') : '');
  // Only the words after the card's name count: Etched Champion's foil is a plain foil.
  const printing = tagged && tagged !== 'Non-foil' && /\betched\b/i.test(title.slice(front.length)) ? 'Etched Foil' : tagged;
  const rows = (prod?.variants || []).map(v => {
    const vt = String(v.title || v.public_title || '');
    return {
      name: coded ? coded.name : front, set, finish: /default title/i.test(vt) ? printing : vt, ...(cond ? { cond } : {}),
      price: typeof v.price === 'number' ? v.price / 100 : money(v.price),
      qty: null, inStock: !!v.available, url: base + String(prod.url || `/products/${prod.handle}`).split('?')[0],
    };
  });
  const buyable = rows.filter(r => r.inStock);
  return buyable.length ? buyable : rows.slice(0, 1);
}

const MAX_PRODUCTS = 8;
// country=AU: a shop that sells in several currencies (Gameology) otherwise prices by where the request comes from, and
// Vercel's servers are in the US, so it answered in US dollars. Shops with one currency ignore it.
export const AU_MARKET = 'country=AU';
// inStockSearch: ask the shop's search page for in-stock products only (Gameology lists 18 Sol Rings, mostly sold
// out, and only MAX_PRODUCTS get opened). Each product page still says whether it is in stock.
const shopifyAu = (base, { inStockSearch = false } = {}) => async (cardName, { sets = true, inStockOnly = false } = {}) => {
  const q = encodeURIComponent(cardName);
  const [suggest, page] = await Promise.all([
    get(`${base}/search/suggest.json?q=${q}&resources%5Btype%5D=product&resources%5Blimit%5D=10&${AU_MARKET}`, 'application/json').catch(() => null),
    get(`${base}/search?q=${encodeURIComponent(`title:"${cardName}"`)}&type=product&${AU_MARKET}${inStockSearch ? '&filter.v.availability=1' : ''}`, 'text/html').catch(() => ''),
  ]);
  if (!suggest && !page) throw new Error('store did not answer');
  const listings = [];
  let lost = suggest && page ? 0 : 1; // one of the two searches, or a product page, didn't answer
  for (const h of auSearchHandles(suggest, page, cardName, { inStockOnly, pageInStock: inStockSearch && !!page }).slice(0, MAX_PRODUCTS)) {
    let prod;
    try { prod = await get(`${base}/products/${h}.js?${AU_MARKET}`, 'application/json'); } catch { lost++; continue; }
    if (!isMtgSingle(prod) || !titleMatches(auTitle(prod.title), cardName, { numbered: true })) continue;
    const id = scryfallIdTag(prod);
    listings.push(...parseAuProduct(prod, base, cardName).map(l => (id ? { ...l, scryfallId: id, fill: !l.set } : l)));
  }
  // The Cards page names the set of id-only listings with one Scryfall lookup; the Deals page's singles match ids
  // against prints they already have, so they skip it (sets: false).
  if (sets) await fillSets(listings);
  return { listings: listings.map(({ fill, ...l }) => l), lost, searchUrl: `${base}/search?q=${q}` };
};

// Some stores (Playmantis) title every printing just "Sol Ring" but tag the product with its Scryfall id.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function scryfallIdTag(prod) {
  const tags = Array.isArray(prod?.tags) ? prod.tags : String(prod?.tags || '').split(',');
  return tags.map(t => String(t).trim()).find(t => UUID.test(t)) || null;
}

// One Scryfall lookup names the set for every listing that only has an id. Optional: on failure the set stays blank.
async function fillSets(listings) {
  const ids = [...new Set(listings.filter(l => l.fill).map(l => l.scryfallId).filter(Boolean))].slice(0, 75);
  if (!ids.length) return;
  try {
    const r = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST', headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: ids.map(id => ({ id })) }),
    });
    if (!r.ok) return;
    const byId = new Map(((await r.json())?.data || []).map(c => [c.id, `${c.set_name} #${c.collector_number}`]));
    for (const l of listings) if (l.fill && byId.has(l.scryfallId)) l.set = byId.get(l.scryfallId);
  } catch { /* names only */ }
}

// Stores that block automated checks: the finder shows a search link instead of stock.
const linkOnly = (store) => ({ ...store, linkOnly: true, run: null });

export const STORES_AU = [
  { id: 'goodgames', name: 'Good Games', site: 'goodgames.com.au', area: 'Online · stores across Brisbane', run: shopifyAu('https://www.goodgames.com.au'),
    search: (n) => `https://www.goodgames.com.au/search?q=${encodeURIComponent(n)}` },
  { id: 'raptor', name: 'Raptor Games', site: 'raptorgames.com', area: 'Wynnum, Brisbane', run: shopifyAu('https://raptorgames.com'),
    search: (n) => `https://raptorgames.com/search?q=${encodeURIComponent(n)}` },
  { id: 'playmantis', name: 'Playmantis', site: 'playmantis.com.au', area: 'Annerley, Brisbane', run: shopifyAu('https://playmantis.com.au'),
    search: (n) => `https://playmantis.com.au/search?q=${encodeURIComponent(n)}` },
  { id: 'wonderland', name: 'Wonderland Games', site: 'wonderlandgames.com.au', area: 'Helensvale, Gold Coast · ships', run: shopifyAu('https://www.wonderlandgames.com.au'),
    search: (n) => `https://www.wonderlandgames.com.au/search?q=${encodeURIComponent(n)}` },
  { id: 'gameology', name: 'Gameology', site: 'gameology.com.au', area: 'Melbourne · ships to Brisbane', run: shopifyAu('https://www.gameology.com.au', { inStockSearch: true }),
    search: (n) => `https://www.gameology.com.au/search?q=${encodeURIComponent(n)}` },
  linkOnly({ id: 'mtgmate', name: 'MTG Mate', site: 'mtgmate.com.au', area: 'Banyo, Brisbane · ships',
    search: (n) => `https://www.mtgmate.com.au/cards/search?q=${encodeURIComponent(n)}` }),
  // Target sells Magic packs and tins, not single cards, and its site sends automated checks to a bot wall (Kasada),
  // so the Cards page shows it as a link to its Magic products with a note saying so. noSingles keeps it off the
  // Deals page's singles and the wishlist, which look for single cards.
  linkOnly({ id: 'target', name: 'Target', site: 'target.com.au', area: 'Stores across Brisbane · online', noSingles: true,
    note: 'Target sells Magic packs and tins, not single cards, and its site blocks automatic checks. Tap below to see its Magic products.',
    search: () => 'https://www.target.com.au/search?text=magic%20the%20gathering' }),
];

export const REGIONS = {
  th: { stores: null, currency: 'THB', area: 'Bangkok' },
  au: { stores: null, currency: 'AUD', area: 'Brisbane' },
};

export const STORES = [
  { id: 'firstpick', name: '1st Pick', site: '1stpickhs-onlineshop.com', run: shopify('https://1stpickhs-onlineshop.com'),
    search: (n) => `https://1stpickhs-onlineshop.com/search?q=${encodeURIComponent(n)}` },
  { id: 'power9', name: 'Power9', site: 'power9cardstore.com', run: power9,
    search: (n) => `https://power9cardstore.com/shop?search=${encodeURIComponent(n)}` },
  { id: 'bigbear', name: 'Big Bear Cards', site: 'bigbearcards.com', run: shopify('https://bigbearcards.com'),
    search: (n) => `https://bigbearcards.com/search?q=${encodeURIComponent(n)}` },
  { id: 'levelmax', name: 'LeveLmax TCG', site: 'tomorrowlion.com', run: levelmax,
    search: (n) => `https://www.tomorrowlion.com/cards?q=${encodeURIComponent(n)}` },
  { id: 'nox', name: 'Nox TCG', site: 'noxtcg.com', area: 'Chiang Mai · ships to Bangkok', run: nox,
    search: (n) => `https://noxtcg.com/cards/mtg?q=${encodeURIComponent(n)}` },
  { id: 'yannick', name: 'Yannick The Gathering', site: 'yannickthegathering.com', run: yannick,
    search: (n) => `https://yannickthegathering.com/search?q=${encodeURIComponent(n)}` },
  { id: 'sabai', name: 'Sabai Cards', site: 'sabaicards.com', run: sabai,
    search: (n) => `https://sabaicards.com/products/singles?search=${encodeURIComponent(n)}` },
];

REGIONS.th.stores = STORES;
REGIONS.au.stores = STORES_AU;

// In stock first, then cheapest.
export function sortListings(list) {
  return [...list].sort((a, b) => (b.inStock - a.inStock) || ((a.price ?? 1e9) - (b.price ?? 1e9)));
}

// opts.all: keep every listing (the Deals page's singles), not just the first 12. opts.sets: see shopifyAu.
export async function checkStore(store, cardName, opts = {}) {
  if (store.linkOnly) {
    return { id: store.id, name: store.name, site: store.site, area: store.area, ok: true, linkOnly: true, inStock: false, cheapest: null,
      outOfStockCount: 0, searchUrl: store.search(cardName), listings: [], ...(store.note ? { note: store.note } : {}), ...(store.noSingles ? { noSingles: true } : {}) };
  }
  try {
    const r = await store.run(cardName, opts);
    const listings = sortListings(r.listings);
    const inStock = listings.filter(l => l.inStock);
    return {
      id: store.id, name: store.name, site: store.site, area: store.area || 'Bangkok', ok: true, searchUrl: r.searchUrl, lost: r.lost || 0,
      inStock: inStock.length > 0, cheapest: inStock[0]?.price ?? null,
      outOfStockCount: (r.outOfStockCount || 0) + listings.filter(l => !l.inStock).length,
      listings: opts.all ? listings : listings.slice(0, 12),
    };
  } catch (e) {
    return { id: store.id, name: store.name, site: store.site, area: store.area || 'Bangkok', ok: false, searchUrl: store.search(cardName),
      error: e.name === 'AbortError' ? 'Timed out' : 'Could not read the store page', listings: [] };
  }
}
