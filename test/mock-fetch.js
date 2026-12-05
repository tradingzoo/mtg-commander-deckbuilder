// Replaces global fetch with canned EDHREC/Scryfall answers (for tests and `npm run mock`).
import { CARDS, EDHREC, COMBOS, LOVE_TIES } from './fixtures.js';
import { ARCHIDEKT_JESKA, ARCHIDEKT_TNT } from './deck-fixtures.js';
import { cardKey } from '../public/js/combos.js';
import { TCG_GROUPS, TCG, POWER9_SEALED, FIRSTPICK_SEALED, FIRSTPICK_DECKS, BIGBEAR_SEALED, NOX_SEALED, LEVELMAX_SEALED, YANNICK_SEALED, SABAI_SEALED, GOODGAMES_SEALED, WARGAMERS_SEALED } from './sealed-fixtures.js';
import { GIMLI, GIMLI_PRINTS, FIRSTPICK_SUGGEST, FIRSTPICK_PRODUCT, YANNICK_HTML, YANNICK_SOLD_OUT_HTML, SABAI_HTML, FX, POWER9_SUGGEST, POWER9_PRODUCT, LEVELMAX_HTML, NOX_SINGLES, NOX_FOILS,
  GOODGAMES_SUGGEST, GOODGAMES_PRODUCT, RAPTOR_SEARCH_HTML, RAPTOR_PRODUCT, PLAYMANTIS_PRODUCT, WONDERLAND_SUGGEST, WONDERLAND_FF_PRODUCT } from './store-fixtures.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function scryfallCard(c) {
  const { expect, ...card } = c;
  if (card.card_faces) { const { oracle_text, ...rest } = card; return { object: 'card', ...rest }; }
  return { object: 'card', ...card };
}

function findCard(name) {
  const n = name.toLowerCase();
  return CARDS.find(c => c.name.toLowerCase() === n || c.name.split(' // ')[0].toLowerCase() === n);
}

export const calls = [];
// Flip these in tests to see how the card finder copes with a store that is down or sold out.
export const mockStores = { sabaiDown: false, yannickSoldOut: false, tcgDown: false, raptorDown: false };
const html = (body) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } });

export function installMockFetch() {
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ url: u.href, method: init.method || 'GET', headers: init.headers || {} });

    if (u.hostname === 'json.edhrec.com') {
      const key = u.pathname.replace(/^\/pages\//, '').replace(/\.json$/, '');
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
    const coll = u.pathname.match(/^\/collections\/([a-z0-9-]+)\/products\.json$/);
    if (coll) {
      const page = Number(u.searchParams.get('page') || 1);
      const empty = { products: [] };
      if (page > 1) return json(200, empty);
      if (u.hostname === 'power9cardstore.com' && coll[1] === 'mtg-sealed') return json(200, POWER9_SEALED);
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
    if (u.hostname === 'yannickthegathering.com' && u.pathname === '/collections/s/mtg-sealed') return html(YANNICK_SEALED);
    if (u.hostname === 'sabaicards.com' && u.pathname === '/products/sealed') {
      return mockStores.sabaiDown ? new Response('Forbidden', { status: 403 }) : html(SABAI_SEALED);
    }
    if (u.hostname === '1stpickhs-onlineshop.com') {
      if (u.pathname === '/search/suggest.json') return json(200, FIRSTPICK_SUGGEST);
      if (u.pathname === `/products/${FIRSTPICK_PRODUCT.handle}.js`) return json(200, FIRSTPICK_PRODUCT);
      return json(404, {});
    }
    if (u.hostname === 'power9cardstore.com') {
      if (u.pathname === '/search/suggest.json') return json(200, POWER9_SUGGEST);
      if (u.pathname === `/products/${POWER9_PRODUCT.handle}.js`) return json(200, POWER9_PRODUCT);
      return json(404, {});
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
      return mockStores.sabaiDown ? new Response('Forbidden', { status: 403 }) : html(SABAI_HTML);
    }
    // Brisbane / Queensland stores: quick search, full search page and product .js.
    const AU = {
      'www.goodgames.com.au': { suggest: GOODGAMES_SUGGEST, products: [GOODGAMES_PRODUCT] },
      'raptorgames.com': { page: RAPTOR_SEARCH_HTML, products: [RAPTOR_PRODUCT] },
      'playmantis.com.au': { page: '<a href="/products/gimli-of-the-glittering-caves-115">Gimli</a>', products: [PLAYMANTIS_PRODUCT] },
      'www.wonderlandgames.com.au': { suggest: WONDERLAND_SUGGEST, products: [WONDERLAND_FF_PRODUCT] },
    }[u.hostname];
    if (AU) {
      if (u.hostname === 'raptorgames.com' && mockStores.raptorDown) return new Response('down', { status: 503 });
      if (u.pathname === '/search/suggest.json') return json(200, AU.suggest || { resources: { results: { products: [] } } });
      if (u.pathname === '/search') return html(AU.page || '<p>No results</p>');
      const prod = AU.products.find(p => u.pathname === `/products/${p.handle}.js`);
      return prod ? json(200, prod) : json(404, {});
    }
    if (u.hostname === 'open.er-api.com') return json(200, FX);
    if (u.hostname === 'api.scryfall.com') {
      // "Cards you love" searches: Goblins + Equipment finds cards, Vehicles fails, anything else finds none.
      if (u.pathname === '/cards/search' && /legal:commander/.test(u.searchParams.get('q') || '')) {
        const q = u.searchParams.get('q');
        if (/vehicle/.test(q)) return new Response('down', { status: 500 });
        if (/goblin/.test(q) && /equipment/.test(q)) return json(200, { object: 'list', total_cards: LOVE_TIES.length, data: LOVE_TIES });
        return json(404, { object: 'error', code: 'not_found' });
      }
      if (u.pathname === '/cards/search' && /gimli of the glittering caves/i.test(u.searchParams.get('q') || '')) {
        return json(200, { object: 'list', data: GIMLI_PRINTS });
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
