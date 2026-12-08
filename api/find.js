// GET /api/find?name=Gimli of the Glittering Caves[&region=au]
// Where to buy one card: local stores first (Thailand in baht by default, or Brisbane/Queensland in Australian
// dollars with region=au), then online reference prices from Scryfall.
import { send, query, getJson } from './_lib.js';
import { REGIONS, checkStore } from './_stores.js';
import { matchPrint, round, tidySet } from './_singles.js';

const CACHE_SECONDS = 60 * 30; // store stock moves; half an hour keeps us polite without going stale

export function onlinePrices(prints) {
  const usable = (prints || []).filter(c => c.prices && (c.prices.usd || c.prices.usd_foil || c.prices.eur));
  const num = (v) => (v == null ? null : Number(v));
  const cheapUsd = usable.map(c => ({ c, p: num(c.prices.usd) ?? num(c.prices.usd_foil) })).filter(x => x.p != null).sort((a, b) => a.p - b.p)[0];
  const cheapEur = usable.map(c => ({ c, p: num(c.prices.eur) ?? num(c.prices.eur_foil) })).filter(x => x.p != null).sort((a, b) => a.p - b.p)[0];
  const pick = cheapUsd?.c || cheapEur?.c || (prints || [])[0];
  return {
    usd: cheapUsd ? { price: cheapUsd.p, set: cheapUsd.c.set_name, url: cheapUsd.c.purchase_uris?.tcgplayer || null } : null,
    eur: cheapEur ? { price: cheapEur.p, set: cheapEur.c.set_name, url: cheapEur.c.purchase_uris?.cardmarket || null } : null,
    cardhoarder: pick?.purchase_uris?.cardhoarder || null,
    printings: (prints || []).length,
  };
}

// Free, keyless daily rates. Returns { usdToThb, usdToAud, eurToUsd } or nulls when the service is down.
export async function fxRates() {
  try {
    const r = await getJson('https://open.er-api.com/v6/latest/USD');
    const thb = Number(r.body?.rates?.THB), aud = Number(r.body?.rates?.AUD), eur = Number(r.body?.rates?.EUR);
    return { usdToThb: thb > 10 && thb < 100 ? thb : null, usdToAud: aud > 0.8 && aud < 3 ? aud : null, eurToUsd: eur > 0.3 && eur < 3 ? 1 / eur : null };
  } catch { return { usdToThb: null, usdToAud: null, eurToUsd: null }; }
}

export const regionOf = (req) => (query(req).get('region') === 'au' ? 'au' : 'th');

export default async function handler(req, res) {
  const raw = (query(req).get('name') || '').trim().slice(0, 120);
  const region = regionOf(req);
  const { stores: STORES, currency } = REGIONS[region];
  if (raw.length < 2) return send(res, 400, { error: 'Type a card name.' });

  // 1. Pin down the real card name, so store searches and matching use the exact spelling.
  let card;
  try {
    const r = await getJson(`https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(raw)}`);
    if (r.status === 404) return send(res, 404, { error: `No card called "${raw}". Check the spelling.` });
    if (!r.ok || r.body?.object !== 'card') return send(res, 502, { error: 'Scryfall did not respond properly. Try again in a minute.' });
    card = r.body;
  } catch {
    return send(res, 502, { error: 'Could not reach Scryfall. Try again in a minute.' });
  }
  const name = card.name;
  const front = name.split(' // ')[0];

  // 2. Every store at once, plus all printings (for the cheapest online price) and the baht rate.
  const printsP = getJson(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(`!"${name}"`)}&unique=prints&order=usd&dir=asc`)
    .then(r => (r.ok ? r.body?.data || [] : [card])).catch(() => [card]);
  const [stores, prints, fx] = await Promise.all([
    Promise.all(STORES.map(s => checkStore(s, front))),
    printsP,
    fxRates(),
  ]);

  // Each in-stock copy against the US (TCGplayer) price of its own printing and finish, when the printing is clear
  // (the Deals page's matcher: played, other-language, unclear and not-yet-released copies get no comparison).
  const rate = region === 'au' ? fx.usdToAud : fx.usdToThb;
  const paper = prints.filter(p => !p.digital);
  for (const s of stores) {
    for (const l of s.listings) {
      if (!l.inStock || !l.price || l.preorder) continue;
      const m = matchPrint(l, paper);
      if (!m) continue;
      const local = rate ? round(m.usd * rate, region) : null;
      l.us = { usd: m.usd, local, name: `${m.print.set_name} #${m.print.collector_number}${m.foil !== 'nonfoil' ? ` (${m.foil})` : ''}`,
        url: m.print.purchase_uris?.tcgplayer || m.print.scryfall_uri };
      // Far from the store's price (over 3x, or under a third): perhaps another version the store didn't name, so the
      // printing is named but nothing is compared (as on the Sealed page).
      if (local && (l.price > local * 3 || l.price < local / 3)) { l.us.far = true; l.vsUsPct = null; }
      else l.vsUsPct = local ? Math.round(((local - l.price) / local) * 1000) / 10 : null;
    }
  }

  // Fields only the matcher uses are kept out of the answer.
  // The card number some stores write twice ("(1757) 1757 Rare ...") is shown once.
  for (const s of stores) s.listings = s.listings.map(({ scryfallId, cond, number, foil, preorder, ...l }) => ({ ...l, set: tidySet(l.set) }));

  const img = card.image_uris || card.card_faces?.[0]?.image_uris || {};
  send(res, 200, {
    card: { name, type_line: card.type_line || card.card_faces?.[0]?.type_line || '', image: img.normal || img.small || null, scryfall_uri: card.scryfall_uri },
    region, currency,
    // In stock and cheapest first; stores we can only link to go last.
    stores: stores.sort((a, b) => (!!a.linkOnly - !!b.linkOnly) || (!!b.inStock - !!a.inStock) || ((a.cheapest ?? 1e9) - (b.cheapest ?? 1e9))),
    online: { ...onlinePrices(prints), ...fx },
    links: {
      hareruya: `https://www.hareruyamtg.com/en/products/search?product=${encodeURIComponent(front)}`,
      cardkingdom: `https://www.cardkingdom.com/catalog/search?search=header&filter%5Bname%5D=${encodeURIComponent(front)}`,
    },
    checked: new Date().toISOString(),
  }, CACHE_SECONDS);
}
