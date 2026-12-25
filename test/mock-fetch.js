// Replaces global fetch with canned EDHREC/Scryfall answers (for tests and `npm run mock`).
import { CARDS, EDHREC, COMBOS, LOVE_TIES } from './fixtures.js';
import { SWAP_CARDS, WIPE_RULE_CARDS } from './swaps-fixtures.js';
import { PLAN_CARDS } from './plan-fixtures.js';
import { ARCHIDEKT_JESKA, ARCHIDEKT_TNT } from './deck-fixtures.js';
import { cardKey } from '../public/js/combos.js';
import { MOCK_PRICES, MOCK_PRINTS } from './price-fixtures.js';
import { TOP_NAMES, SINGLES_PRINTS, SABAI_SOLRING_HTML, GIMLI_SINGLES_PRINTS } from './singles-fixtures.js';
import { TCG_GROUPS, TCG, POWER9_STOCK_SEALED, GAMEOLOGY_SEALED_AUD, FIRSTPICK_SEALED, FIRSTPICK_DECKS, BIGBEAR_SEALED, NOX_SEALED, LEVELMAX_SEALED, YANNICK_SEALED, SABAI_SEALED, GOODGAMES_SEALED, WARGAMERS_SEALED } from './sealed-fixtures.js';
import { GIMLI, GIMLI_PRINTS, FIRSTPICK_SUGGEST, FIRSTPICK_PRODUCT, YANNICK_HTML, YANNICK_SOLD_OUT_HTML, SABAI_HTML, FX, POWER9_STOCK_GIMLI, LEVELMAX_HTML, NOX_SINGLES, NOX_FOILS,
  GOODGAMES_SUGGEST, GOODGAMES_PRODUCT, RAPTOR_SEARCH_HTML, RAPTOR_PRODUCT, PLAYMANTIS_PRODUCT, WONDERLAND_SUGGEST, WONDERLAND_FF_PRODUCT,
  GAMEOLOGY_SUGGEST, GAMEOLOGY_SEARCH_HTML, GAMEOLOGY_PRODUCTS, GAMEOLOGY_USD_RATE } from './store-fixtures.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function scryfallCard(c) {
  const { expect, ...card } = c;
  if (card.card_faces) { const { oracle_text, ...rest } = card; return { object: 'card', ...rest }; }
  return { object: 'card', ...card };
}

function findCard(name) {
  const n = name.toLowerCase();
  return [...CARDS, ...SWAP_CARDS, ...WIPE_RULE_CARDS, ...PLAN_CARDS].find(c => c.name.toLowerCase() === n || c.name.split(' // ')[0].toLowerCase() === n);
}

export const calls = [];
// Flip these in tests to see how the card finder copes with a store that is down or sold out.
// Singles deals: Scryfall's top-card list or its printings search down.
export const mockSingles = { topDown: false, printsDown: false, topBusyOnce: 0, findRealPrints: false };
// The Shopify collections the mock shops have, by "host/handle" (extraCollections adds more for a test).
const MOCK_COLLECTIONS = () => ({
  'bigbearcards.com/mtg-sealed': BIGBEAR_SEALED, 'www.gameology.com.au/magic-tcg': GAMEOLOGY_SEALED_AUD,
  '1stpickhs-onlineshop.com/mtg-sealed-product': FIRSTPICK_SEALED, '1stpickhs-onlineshop.com/mtg-commander-deck': FIRSTPICK_DECKS,
  'www.goodgames.com.au/magic-the-gathering': GOODGAMES_SEALED, 'www.wargamershub.com.au/magic-the-gathering': WARGAMERS_SEALED,
  ...mockStores.extraCollections,
});
export const mockStores = { sabaiDown: false, yannickSoldOut: false, tcgDown: false, raptorDown: false, busyOnce: 0, busyAlways: false,
  shopifyListRefused: false, shopifyPagesRefused: false, listBusy: false, soldOut: null, searchMisses: [], suggestAsked: [], extraCollections: {}, inFlight: {}, maxInFlight: {} };

// A Shopify collection web page: Shopify's own `var meta` script with the products as products.json lists them,
// but prices in cents and the variant in each name ("Title - New"), as real pages show it.
export function shopifyMetaPage(products) {
  const meta = { products: products.map(p => ({ id: p.id || 1, gid: 'gid://shopify/Product/1', vendor: p.vendor || '', type: p.product_type || '', handle: p.handle,
    variants: (p.variants || []).map(v => {
      const pub = v.title && !/default title/i.test(v.title) ? v.title : null;
      return { id: 2, price: Math.round(Number(v.price) * 100), name: pub ? `${p.title} - ${pub}` : p.title, public_title: pub, sku: '' };
    }), remote: false })), page: { pageType: 'collection', resourceType: 'collection', resourceId: 1 } };
  return `<html><head><script>var meta = ${JSON.stringify(meta)};\nfor (var attr in meta) { window.ShopifyAnalytics.meta[attr] = meta[attr]; }</script></head><body>grid</body></html>`;
}
// A shop with several currencies (Gameology) answers in US dollars to a US server unless asked for country=AU.
function gameologyPrices(list, u) {
  if (u.searchParams.get('country') === 'AU') return list;
  return { products: list.products.map(p => ({ ...p, variants: p.variants.map(v => ({ ...v, price: (Number(v.price) * GAMEOLOGY_USD_RATE).toFixed(2) })) })) };
}
const html = (body) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } });
// Flip these in tests to see how the price route copes with Scryfall down, busy or answering in pages,
// the rates down, or Scryfall suddenly naming a copy nobody can play as a card's cheapest.
export const mockPrices = { down: false, busy: 0, pageSize: 0, fxDown: false, unplayable: [] };

// The names inside the !"..." and !'...' terms of a search text.
const askedNames = (q) => [...q.matchAll(/!"([^"]*)"|!'([^']*)'/g)].map(m => m[1] ?? m[2]);
const byKey = (table, name) => Object.keys(table).find(n => cardKey(n) === cardKey(name));

function priceRow(name, p) {
  return { object: 'card', name, lang: 'en', set: p.set, set_name: p.set_name, set_type: 'expansion', collector_number: p.collector_number,
    border_color: 'black', digital: false, prices: { usd: p.usd, usd_foil: p.usd_foil, usd_etched: p.usd_etched },
    scryfall_uri: `https://scryfall.com/card/${p.set}/${p.collector_number}` };
}

// A gold-bordered World Championship copy, as if Scryfall had started to name it as the card's cheapest.
function goldRow(name) {
  const real = (MOCK_PRINTS[name] || []).find(r => r.border_color === 'gold');
  if (real) return { object: 'card', ...real };
  return { ...priceRow(name, { ...MOCK_PRICES[name], set: 'wc99', set_name: 'World Championship Decks 1999', usd: '0.08' }),
    set_type: 'memorabilia', border_color: 'gold' };
}

// The price searches of api/prices.js: "... cheapest:usd" with one row per card, and "!"Name" game:paper" with every printing.
function priceSearch(u, q) {
  if (mockPrices.down) return json(500, { object: 'error', code: 'internal_server_error' });
  if (mockPrices.busy > 0) { mockPrices.busy--; return json(429, { object: 'error', code: 'rate_limited' }); }
  let rows = [];
  if (/ game:paper$/.test(q)) {
    const name = byKey(MOCK_PRINTS, askedNames(q)[0] || '');
    rows = name ? MOCK_PRINTS[name].map(r => ({ object: 'card', ...r })) : [];
  } else {
    for (const asked of askedNames(q)) {
      const gold = mockPrices.unplayable.find(n => cardKey(n) === cardKey(asked));
      const name = byKey(MOCK_PRICES, asked);
      if (gold) rows.push(goldRow(byKey(MOCK_PRINTS, asked) || name || gold));
      else if (name) rows.push(priceRow(name, MOCK_PRICES[name]));
    }
  }
  if (!rows.length) return json(404, { object: 'error', code: 'not_found', status: 404 });
  const size = mockPrices.pageSize;
  if (!(size > 0)) return json(200, { object: 'list', total_cards: rows.length, has_more: false, data: rows });
  const page = Number(u.searchParams.get('page') || 1);
  const has_more = page * size < rows.length;
  const next = new URL(u.href);
  next.searchParams.set('page', String(page + 1));
  return json(200, { object: 'list', total_cards: rows.length, has_more, ...(has_more ? { next_page: next.href } : {}),
    data: rows.slice((page - 1) * size, page * size) });
}

export function installMockFetch() {
  // Canned cards only: the app's own card copy (data/cards.json.gz) stays out, so tests see the fixtures.
  process.env.CARD_DB ??= 'off';
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ url: u.href, method: init.method || 'GET', headers: init.headers || {} });

    if (u.hostname === 'json.edhrec.com') {
      const key = u.pathname.replace(/^\/pages\//, '').replace(/\.json$/, '');
      if (key === 'top/year') return json(200, { container: { json_dict: { cardlists: [{ header: 'Past 2 Years', cardviews: TOP_NAMES.map(name => ({ name })) }] } } });
      if (key === 'cards/edhrec-forbids') return json(403, { error: 'Forbidden' });
      if (key === 'cards/edhrec-down') return new Response('down', { status: 500 });
      return EDHREC[key] ? json(200, EDHREC[key]) : json(404, { error: 'Not found' });
    }
    // Sealed product lists (card finder's Sealed and Deals pages).
    if (u.hostname === 'tcgcsv.com') {
      if (mockStores.tcgDown) return new Response('down', { status: 503 });
      if (u.pathname === '/tcgplayer/1/groups') return json(200, TCG_GROUPS);
      const g = u.pathname.match(/^\/tcgplayer\/1\/(\d+)\/(products|prices)$/);
      if (g && TCG[g[1]]) return json(200, TCG[g[1]][g[2]]);
      return json(404, {});
    }
    // Shopify as Vercel's servers see it since 8 Dec 2026: product lists refused (430), web pages answered.
    const SHOPIFY = /^(bigbearcards\.com|1stpickhs-onlineshop\.com|www\.goodgames\.com\.au|www\.wargamershub\.com\.au|raptorgames\.com|vaultgames\.com\.au|playmantis\.com\.au|eetcg\.com\.au|www\.wonderlandgames\.com\.au|www\.gameology\.com\.au)$/;
    // Requests at once per shop (Power9 is no longer Shopify but is paced the same way).
    if (SHOPIFY.test(u.hostname) || u.hostname === 'power9cardstore.com') {
      mockStores.inFlight[u.hostname] = (mockStores.inFlight[u.hostname] || 0) + 1;
      mockStores.maxInFlight[u.hostname] = Math.max(mockStores.maxInFlight[u.hostname] || 0, mockStores.inFlight[u.hostname]);
      await new Promise(r => setTimeout(r, 2));
      mockStores.inFlight[u.hostname]--;
    }
    if (SHOPIFY.test(u.hostname) && mockStores.listBusy && /\/products\.json$/.test(u.pathname)) return new Response('slow down', { status: 429 });
    if (SHOPIFY.test(u.hostname) && mockStores.shopifyListRefused && /\/products\.json$|\/products\/[^/]+\.js$/.test(u.pathname)) return new Response('refused', { status: 430 });
    // The shop's quick search, as the Sealed list's stock check asks it: every product it was asked about, sold out
    // when its handle is in mockStores.soldOut.
    if (SHOPIFY.test(u.hostname) && mockStores.soldOut && u.pathname === '/search/suggest.json') {
      mockStores.suggestAsked.push(`${u.hostname} ${u.searchParams.get('q')}`);
      // slowSearchAfter: N: each shop's searches after its Nth take 3 s (a shop that slows down mid-check).
      if (mockStores.slowSearchAfter && mockStores.suggestAsked.filter(x => x.startsWith(u.hostname)).length > mockStores.slowSearchAfter) await new Promise(r => setTimeout(r, 3000));
      const all = Object.values(MOCK_COLLECTIONS()).flatMap(l => l.products);
      const q = (u.searchParams.get('q') || '').toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const hits = all.filter(p => q.every(w => p.title.toLowerCase().includes(w)) && !(mockStores.searchMisses || []).includes(p.handle)).slice(0, 10);
      return json(200, { resources: { results: { products: hits.map(p => ({ handle: p.handle, title: p.title, available: !mockStores.soldOut.includes(p.handle) })) } } });
    }
    const page = u.pathname.match(/^\/collections\/([a-z0-9-]+)$/);
    if (page && SHOPIFY.test(u.hostname)) {
      if (mockStores.shopifyPagesRefused) return new Response('refused', { status: 430 });
      const n = Number(u.searchParams.get('page') || 1);
      let list = MOCK_COLLECTIONS()[`${u.hostname}/${page[1]}`];
      if (list && u.hostname === 'www.gameology.com.au') list = gameologyPrices(list, u);
      // Two products a page, so the reader has to turn pages; "in stock only" when the filter is asked for.
      const all = (list?.products || []).filter(p => u.searchParams.get('filter.v.availability') !== '1' || (p.variants || []).some(v => v.available));
      return html(shopifyMetaPage(all.slice((n - 1) * 2, n * 2)));
    }
    const coll = u.pathname.match(/^\/collections\/([a-z0-9-]+)\/products\.json$/);
    if (coll) {
      const page = Number(u.searchParams.get('page') || 1);
      const empty = { products: [] };
      if (page > 1) return json(200, empty);
      // Gameology prices in the shop's market currency: US dollars unless the request says country=AU.
      if (u.hostname === 'www.gameology.com.au' && coll[1] === 'magic-tcg') return json(200, gameologyPrices(GAMEOLOGY_SEALED_AUD, u));
      if (u.hostname === 'bigbearcards.com' && coll[1] === 'mtg-sealed') return json(200, BIGBEAR_SEALED);
      if (u.hostname === '1stpickhs-onlineshop.com' && coll[1] === 'mtg-sealed-product') return json(200, FIRSTPICK_SEALED);
      if (u.hostname === '1stpickhs-onlineshop.com' && coll[1] === 'mtg-commander-deck') return json(200, FIRSTPICK_DECKS);
      if (u.hostname === 'www.goodgames.com.au' && coll[1] === 'magic-the-gathering') return json(200, GOODGAMES_SEALED);
      if (u.hostname === 'www.wargamershub.com.au' && coll[1] === 'magic-the-gathering') return json(200, WARGAMERS_SEALED);
      if (u.hostname === 'raptorgames.com' && mockStores.raptorDown) return new Response('down', { status: 503 });
      return json(200, empty);
    }
    if (u.hostname === 'noxtcg.com' && u.pathname === '/api/products') return json(200, NOX_SEALED);
    if (u.hostname === 'www.tomorrowlion.com' && u.pathname === '/sealed') return html(LEVELMAX_SEALED);
    if (u.hostname === 'yannickthegathering.com' && u.pathname === '/collections/s/mtg-sealed') {
      // Like the real shop: it can claim more products than its pages hold; pages past mockStores.yannickPages are 404.
      if (mockStores.yannickPages && Number(u.searchParams.get('page') || 1) > mockStores.yannickPages) return new Response('Not found', { status: 404 });
      return html(mockStores.yannickTotal ? YANNICK_SEALED.replace(/\d+(\s*(?:<!-- -->)?\s*products)/, `${mockStores.yannickTotal}$1`) : YANNICK_SEALED);
    }
    if (u.hostname === 'sabaicards.com' && u.pathname === '/products/sealed') {
      return mockStores.sabaiDown ? new Response('Forbidden', { status: 403 }) : html(SABAI_SEALED);
    }
    if (u.hostname === '1stpickhs-onlineshop.com') {
      if (mockStores.busyAlways || mockStores.busyOnce > 0) { mockStores.busyOnce--; return new Response('slow down', { status: 429 }); }
      if (u.pathname === '/search/suggest.json') {
        if (!mockStores.firstpickSoldOut) return json(200, FIRSTPICK_SUGGEST);
        const sold = structuredClone(FIRSTPICK_SUGGEST);
        for (const p of sold.resources.results.products) p.available = false;
        return json(200, sold);
      }
      if (u.pathname === `/products/${FIRSTPICK_PRODUCT.handle}.js`) return mockStores.firstpickProductDown ? new Response('down', { status: 503 }) : json(200, FIRSTPICK_PRODUCT);
      return json(404, {});
    }
    // Power9's own shop app: one stock API for singles (search=) and sealed (productType=).
    if (u.hostname === 'power9cardstore.com') {
      if (u.pathname !== '/api/stock') return json(404, { error: 'Not found' });
      if (mockStores.listBusy) return new Response('slow down', { status: 429 });
      if (mockStores.power9Down) return new Response('down', { status: 503 });
      const type = u.searchParams.get('productType');
      if (type) return json(200, type === 'sealed' ? POWER9_STOCK_SEALED : { items: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } });
      const q = (u.searchParams.get('search') || '').toLowerCase();
      const items = POWER9_STOCK_GIMLI.items.filter(i => i.cardName.toLowerCase().includes(q));
      return json(200, { items, pagination: { page: 1, limit: 100, totalItems: items.length, totalPages: items.length ? 1 : 0 } });
    }
    if (u.hostname === 'bigbearcards.com' && u.pathname === '/search/suggest.json') return json(200, { resources: { results: { products: [] } } });
    if (u.hostname === 'www.tomorrowlion.com' && u.pathname === '/cards') return html(LEVELMAX_HTML);
    if (u.hostname === 'noxtcg.com' && u.pathname === '/api/games/mtg/cards') {
      return json(200, u.searchParams.get('variant') === 'foils' ? NOX_FOILS : NOX_SINGLES);
    }
    if (u.hostname === 'yannickthegathering.com' && u.pathname === '/search') {
      return html(mockStores.yannickSoldOut ? YANNICK_SOLD_OUT_HTML : YANNICK_HTML);
    }
    if (u.hostname === 'sabaicards.com' && u.pathname === '/products/singles') {
      if (mockStores.sabaiDown) return new Response('Forbidden', { status: 403 });
      return html(/^sol ring$/i.test(u.searchParams.get('search') || '') ? SABAI_SOLRING_HTML : SABAI_HTML);
    }
    // Brisbane / Queensland stores: quick search, full search page and product .js.
    const AU = {
      'www.goodgames.com.au': { suggest: GOODGAMES_SUGGEST, products: [GOODGAMES_PRODUCT] },
      'raptorgames.com': { page: RAPTOR_SEARCH_HTML, products: [RAPTOR_PRODUCT] },
      'playmantis.com.au': { page: '<a href="/products/gimli-of-the-glittering-caves-115">Gimli</a>', products: [PLAYMANTIS_PRODUCT] },
      'www.wonderlandgames.com.au': { suggest: WONDERLAND_SUGGEST, products: [WONDERLAND_FF_PRODUCT] },
      'www.gameology.com.au': { suggest: GAMEOLOGY_SUGGEST, page: GAMEOLOGY_SEARCH_HTML, products: GAMEOLOGY_PRODUCTS, market: true },
    }[u.hostname];
    if (AU) {
      if (u.hostname === 'raptorgames.com' && mockStores.raptorDown) return new Response('down', { status: 503 });
      if (u.pathname === '/search/suggest.json') return json(200, AU.suggest || { resources: { results: { products: [] } } });
      if (u.pathname === '/search') return html(AU.page || '<p>No results</p>');
      const prod = AU.products.find(p => u.pathname === `/products/${p.handle}.js`);
      if (prod && AU.market && u.searchParams.get('country') !== 'AU') {
        return json(200, { ...prod, variants: prod.variants.map(v => ({ ...v, price: Math.round(v.price * GAMEOLOGY_USD_RATE) })) });
      }
      return prod ? json(200, prod) : json(404, {});
    }
    if (u.hostname === 'open.er-api.com') return mockPrices.fxDown ? new Response('down', { status: 503 }) : json(200, FX);
    if (u.hostname === 'api.scryfall.com') {
      const q = u.searchParams.get('q') || '';
      // Singles deals: the top-card list, and every printing of a batch of cards in one search.
      if (u.pathname === '/cards/search' && q === 'f:commander game:paper -t:basic') {
        if (mockSingles.topBusyOnce > 0) { mockSingles.topBusyOnce--; return json(429, { object: 'error', code: 'rate_limited' }); }
        return mockSingles.topDown ? json(500, { object: 'error' }) : json(200, { object: 'list', has_more: false, data: TOP_NAMES.map(name => ({ object: 'card', name })) });
      }
      if (u.pathname === '/cards/search' && /^\(!".*\) game:paper$/.test(q)) {
        if (mockSingles.printsDown) return json(500, { object: 'error' });
        const rows = askedNames(q).flatMap(n => SINGLES_PRINTS[n] || []);
        return rows.length ? json(200, { object: 'list', has_more: false, data: rows.map(r => ({ object: 'card', ...r })) }) : json(404, { object: 'error', code: 'not_found' });
      }
      if (u.pathname === '/cards/search' && (/cheapest:usd/.test(q) || / game:paper$/.test(q))) return priceSearch(u, q);
      // "Cards you love" searches: Goblins + Equipment or dying finds cards, Vehicles fails, anything else finds none.
      if (u.pathname === '/cards/search' && /legal:commander/.test(q)) {
        if (/vehicle/.test(q)) return new Response('down', { status: 500 });
        if (/goblin/.test(q) && /equipment|dies/.test(q)) return json(200, { object: 'list', total_cards: LOVE_TIES.length, data: LOVE_TIES });
        return json(404, { object: 'error', code: 'not_found' });
      }
      if (u.pathname === '/cards/search' && /gimli of the glittering caves/i.test(u.searchParams.get('q') || '')) {
        return json(200, { object: 'list', data: mockSingles.findRealPrints ? GIMLI_SINGLES_PRINTS : GIMLI_PRINTS });
      }
      if (u.pathname === '/cards/named' && /^gimli/i.test(u.searchParams.get('fuzzy') || '')) return json(200, GIMLI);
      if (u.pathname === '/cards/collection') {
        const { identifiers } = JSON.parse(init.body);
        if (identifiers.length > 75) return json(422, { object: 'error' });
        if (identifiers.every(i => i.id)) {
          const known = { '880ffa23-ed71-4f39-aa66-0953a1f20fe9': { set_name: 'Tales of Middle-earth Commander', collector_number: '115' } };
          return json(200, { object: 'list', data: identifiers.filter(i => known[i.id]).map(i => ({ object: 'card', id: i.id, ...known[i.id] })), not_found: [] });
        }
        const data = [], not_found = [];
        for (const id of identifiers) {
          const c = findCard(id.name);
          c ? data.push(scryfallCard(c)) : not_found.push(id);
        }
        return json(200, { object: 'list', data, not_found });
      }
      if (u.pathname === '/cards/named') {
        const q = (u.searchParams.get('fuzzy') || '').toLowerCase().replace(/[^a-z]/g, '');
        const c = q.length >= 6 && CARDS.find(x => x.name.toLowerCase().replace(/[^a-z]/g, '').startsWith(q.slice(0, 9)));
        return c ? json(200, scryfallCard(c)) : json(404, { object: 'error' });
      }
      if (u.pathname === '/cards/autocomplete') {
        const q = (u.searchParams.get('q') || '').toLowerCase();
        return json(200, { object: 'catalog', data: CARDS.map(c => c.name).filter(n => n.toLowerCase().includes(q)) });
      }
    }
    // Deck links: Archidekt's own API, and Spellbook's deck reader for Moxfield links.
    if (u.hostname === 'archidekt.com') {
      const id = (u.pathname.match(/^\/api\/decks\/(\d+)\/$/) || [])[1];
      if (id === '1727139') return json(200, ARCHIDEKT_TNT);
      if (id === '10424133') return json(200, ARCHIDEKT_JESKA);
      if (id === '429') return json(429, { detail: 'slow down' });
      return json(404, { error: 'Deck not found.' });
    }
    if (u.hostname === 'backend.commanderspellbook.com' && u.pathname === '/card-list-from-url') {
      const link = u.searchParams.get('url') || '';
      if (!/^https:\/\/moxfield\.com\/decks\//.test(link)) return json(400, { detail: 'Unsupported website' });
      if (link.endsWith('/mockKrenko1')) {
        return json(200, { commanders: [{ card: 'Krenko, Mob Boss', quantity: 1 }],
          main: CARDS.filter(c => !/Krenko|Thrasios|Tymna|Mountain/.test(c.name)).map(c => ({ card: c.name, quantity: 1 })).concat([{ card: 'Mountain', quantity: 30 }]) });
      }
      // A Goblins list for the deck plan bot: it leans clearly on EDHREC's Goblins direction for Krenko.
      if (link.endsWith('/mockGoblins1')) {
        const gob = ['Goblin Chieftain', 'Goblin Matron', 'Goblin Warchief', 'Siege-Gang Commander', 'Goblin Instigator', 'Skirk Prospector',
          'Goblin Ringleader', 'Mogg War Marshal', 'Sol Ring', 'Arcane Signet', 'Skullclamp', 'Impact Tremors', 'Shared Animosity', 'Bonesplitter'];
        return json(200, { commanders: [{ card: 'Krenko, Mob Boss', quantity: 1 }], main: gob.map(n => ({ card: n, quantity: 1 })).concat([{ card: 'Mountain', quantity: 85 }]) });
      }
      if (link.endsWith('/mockBusy01')) return json(429, { detail: 'Too many requests' });
      return json(400, { detail: 'Decklist not available' });
    }
    if (u.hostname === 'backend.commanderspellbook.com') {
      const { commanders = [], main = [] } = JSON.parse(init.body || '{}');
      const deck = new Set([...commanders, ...main].map(x => cardKey(x.card)));
      if (deck.has(cardKey('Spellbook Down'))) return json(500, { detail: 'boom' });
      const miss = (v) => v.uses.filter(x => !deck.has(cardKey(x.card.name))).length;
      if (u.pathname === '/find-my-combos') {
        return json(200, { count: 0, next: null, results: { identity: 'RW',
          included: COMBOS.filter(v => miss(v) === 0), almostIncluded: COMBOS.filter(v => miss(v) === 1) } });
      }
      if (u.pathname === '/estimate-bracket') {
        return json(200, { bracketTag: COMBOS.some(v => miss(v) === 0 && v.bracketTag === 'S') ? 'S' : 'P', combos: [] });
      }
    }
    return json(404, { error: 'mock: unknown url ' + u.href });
  };
}
