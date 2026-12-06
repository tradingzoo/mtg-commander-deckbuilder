// POST /api/prices  { "names": ["Sol Ring", "Mountain", ...] }
// Each card's cheapest copy that can be played in paper, in US dollars, from Scryfall's search,
// and the day's rates for baht and Australian dollars. The rules themselves are in public/js/prices.js.
import { send, readJson, getJson, sleep } from './_lib.js';
import { fxRates } from './find.js';
import { priceKey, priceQueries, cheapestByKey, nameTerm } from '../public/js/prices.js';

const MAX_CARDS = 150;            // different cards in one request
const MAX_NAME = 200;             // characters kept of each name
const MAX_PAGES = 4;              // pages followed for one search
const MAX_FOLLOW_UPS = 15;        // cards per request that get a second look
const KEEP_MS = 12 * 3600e3;      // a price is remembered for 12 hours
const MAX_MEMORY = 5000;
const FX_KEEP_MS = 6 * 3600e3;    // the rates for 6 hours
const FAILED = 'Scryfall did not answer with prices. Try again in a minute.';

// Tests make these shorter.
export const tuning = { gap: 110, retryWait: 1200 };

const memory = new Map();   // key -> { at, price }; price null means "looked, no price found"
let fxMemory = null;        // { at, fx }

export function resetPriceMemory() {
  memory.clear();
  fxMemory = null;
}

// The day's rates. Remembered only when both came back, so a bad moment is not kept for 6 hours.
async function rates() {
  if (fxMemory && Date.now() - fxMemory.at < FX_KEEP_MS) return fxMemory.fx;
  const r = await fxRates();
  const fx = { usdToThb: r.usdToThb ?? null, usdToAud: r.usdToAud ?? null };
  if (fx.usdToThb && fx.usdToAud) fxMemory = { at: Date.now(), fx };
  return fx;
}

class ScryfallFailed extends Error {}

// One Scryfall answer. 404 means the search found nothing (null). 429 means busy: wait and ask again, at most
// twice. Anything else that is not a list throws, so the page gets an error, never a short answer that looks whole.
async function ask(url, pace) {
  for (let retries = 0; ; retries++) {
    await pace();
    const r = await getJson(url);
    if (r.status === 404) return null;
    if (r.status === 429 && retries < 2) { await sleep(tuning.retryWait); continue; }
    if (!r.ok || r.body?.object !== 'list' || !Array.isArray(r.body.data)) throw new ScryfallFailed();
    return r.body;
  }
}

// Every row of one search, following the next pages. Only Scryfall's own address is followed.
async function searchRows(params, maxPages, pace) {
  let url = 'https://api.scryfall.com/cards/search?' + new URLSearchParams(params);
  const rows = [];
  for (let page = 0; page < maxPages && url; page++) {
    const body = await ask(url, pace);
    if (!body) break;
    rows.push(...body.data);
    const next = body.has_more && typeof body.next_page === 'string' ? body.next_page : '';
    url = next.startsWith('https://api.scryfall.com/') ? next : null;
  }
  return rows;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
  let body;
  try { body = await readJson(req); } catch { return send(res, 400, { error: 'Bad JSON.' }); }

  // One entry per card, under the first spelling it was asked by.
  const asked = [];
  const seen = new Set();
  for (const n of Array.isArray(body?.names) ? body.names : []) {
    if (typeof n !== 'string') continue;
    const name = n.trim().slice(0, MAX_NAME);
    const key = priceKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    asked.push({ name, key });
  }
  if (!asked.length) return send(res, 400, { error: 'No card names given.' });
  if (asked.length > MAX_CARDS) return send(res, 400, { error: `That is ${asked.length} different cards. Ask for ${MAX_CARDS} or fewer at a time.` });

  if (memory.size > MAX_MEMORY) memory.clear();
  const known = (key) => {
    const m = memory.get(key);
    return m && Date.now() - m.at < KEEP_MS ? m : null;
  };
  const todo = asked.filter(a => !known(a.key));
  const fxP = rates();   // asked while Scryfall is searched; it never throws

  // Scryfall asks for about 10 requests a second at most, so every request after the first waits a little.
  let requests = 0;
  const pace = async () => { if (requests++) await sleep(tuning.gap); };

  try {
    const found = new Set();
    for (const { q, names } of priceQueries(todo.map(a => a.name)).queries) {
      const wanted = new Set(names.map(priceKey));
      const best = cheapestByKey(await searchRows({ q, unique: 'cards', order: 'name' }, MAX_PAGES, pace), wanted);
      const at = Date.now();
      for (const [key, price] of best) { memory.set(key, { at, price }); found.add(key); }
    }
    // The second look: a card that got no price from its search is looked up again among all its paper
    // printings, cheapest first. That finds it when Scryfall's own pick was a copy nobody can play.
    // Cards beyond the limit are not remembered, so the next request looks for them again.
    const again = todo.filter(a => !found.has(a.key) && nameTerm(a.name)).slice(0, MAX_FOLLOW_UPS);
    for (const a of again) {
      const rows = await searchRows({ q: `${nameTerm(a.name)} game:paper`, unique: 'prints', order: 'usd', dir: 'asc' }, 2, pace);
      memory.set(a.key, { at: Date.now(), price: cheapestByKey(rows, new Set([a.key])).get(a.key) || null });
    }
  } catch {
    return send(res, 502, { error: FAILED });
  }

  const prices = {};
  const missing = [];
  let oldest = Infinity;
  for (const a of asked) {
    const m = known(a.key);
    if (m) oldest = Math.min(oldest, m.at);
    if (m?.price) prices[a.key] = m.price;
    else missing.push(a.name);
  }
  send(res, 200, {
    prices,
    missing,
    fx: await fxP,
    // The oldest look-up in this answer, so an old price is never shown as a fresh one.
    fetched_at: new Date(Number.isFinite(oldest) ? oldest : Date.now()).toISOString(),
  });
}
