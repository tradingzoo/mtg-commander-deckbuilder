// GET /api/sealed[?region=au]
// Every Thai store's in-stock sealed Magic (boxes, packs, bundles, precons), in baht, each with a
// reference price: US MSRP where we have it, otherwise TCGplayer market, converted to baht.
// region=au does the same for Brisbane and Queensland stores, in Australian dollars.
// The finder's Sealed and Deals pages both read this and filter in the browser.
import { send } from './_lib.js';
import { sealedCatalog } from './_sealed.js';
import { fxRates, regionOf } from './find.js';

const CACHE_SECONDS = 60 * 60 * 3; // a full crawl is ~40 store pages, so three hours between refreshes
// A shop didn't answer: a timeout or a server error with nothing saved may pass soon, so ask again in 15 minutes.
// A shop that refused, or one shown from its last list, is asked again in an hour, not every 15 minutes.
const RETRY_SECONDS = 60 * 15;
const FAILED_SECONDS = 60 * 60;
export function cacheFor(stores) {
  const failed = stores.filter(s => !s.ok);
  if (!failed.length) return CACHE_SECONDS;
  return failed.some(s => !s.savedAt && /Timed out|\(5\d\d\)/.test(s.error || '')) ? RETRY_SECONDS : FAILED_SECONDS;
}

export default async function handler(req, res) {
  const fx = await fxRates();
  const region = regionOf(req);
  const { offers, stores } = await sealedCatalog(fx, region);
  send(res, 200, {
    offers: offers.sort((a, b) => a.title.localeCompare(b.title) || a.price - b.price),
    stores,
    region, currency: region === 'au' ? 'AUD' : 'THB',
    fx: { usdToThb: fx.usdToThb, usdToAud: fx.usdToAud, usdToLocal: region === 'au' ? fx.usdToAud : fx.usdToThb, source: 'open.er-api.com (ExchangeRate-API, daily)' },
    reference: 'US MSRP where listed, otherwise TCGplayer market price (via tcgcsv.com, daily)',
    checked: new Date().toISOString(),
  }, cacheFor(stores));
}
