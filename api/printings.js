// GET /api/printings?name=Sol Ring
// Every printing of one card from Scryfall, each with its art version ("Borderless", "Extended Art", ...), so the
// wishlist can label store copies that only give a set and number (Playmantis titles every printing with the bare
// card name). Pure read; the card finder does not use it.
import { send, query, getJson, sleep } from './_lib.js';
import { styleFromPrinting } from '../public/js/wishlist-core.js';

const CACHE_SECONDS = 60 * 60 * 24; // printings change only when a set comes out
const MAX_PAGES = 3;

export function slimPrinting(c) {
  return { set: c.set, set_name: c.set_name, cn: c.collector_number, style: styleFromPrinting(c) };
}

export default async function handler(req, res) {
  const name = (query(req).get('name') || '').trim().slice(0, 150);
  if (name.length < 2) return send(res, 400, { error: 'Type a card name.' });
  const q = `!"${name.replace(/"/g, '')}" game:paper`;
  let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released&include_extras=true`;
  const out = [];
  try {
    for (let page = 0; url && page < MAX_PAGES; page++) {
      if (page) await sleep(100);
      let r = await getJson(url);
      // Scryfall asks busy callers to slow down: one more try after a short wait.
      if (r.status === 429) { await sleep(800); r = await getJson(url); }
      if (r.status === 404) break;
      if (!r.ok) return send(res, 502, { error: 'Scryfall did not answer. Try again in a minute.' });
      out.push(...(r.body?.data || []).map(slimPrinting));
      url = r.body?.has_more ? r.body.next_page : null;
    }
  } catch {
    return send(res, 502, { error: 'Could not reach Scryfall. Try again in a minute.' });
  }
  send(res, 200, { name, printings: out }, CACHE_SECONDS);
}
