// GET /api/singles?batch=0[&region=au][&day=2026-12-08]
// Singles deals for the card finder's Deals page, five cards per request so each one stays well inside the time
// limit: the page asks for batch 0, then 1, 2 ... up to `batches`, and passes the `day` batch 0 answered with so all
// batches use the same card list. Each answer is cached for 6 hours, so later visits fill in fast and the stores
// and Scryfall are asked at most once per batch per region every 6 hours.
import { send, query } from './_lib.js';
import { topCards, singlesBatch, BATCH } from './_singles.js';
import { fxRates, regionOf } from './find.js';

const CACHE_SECONDS = 60 * 60 * 6;
// A batch where some store couldn't check some card is kept only 30 minutes, so the gap is retried soon.
const GAP_CACHE_SECONDS = 60 * 30;

export default async function handler(req, res) {
  const q = query(req);
  const batch = Math.max(0, Math.floor(Number(q.get('batch')) || 0));
  const region = regionOf(req);
  const asked = /^\d{4}-\d\d-\d\d$/.test(q.get('day') || '') ? q.get('day') : null;
  let list;
  try { list = await topCards(asked); } catch { return send(res, 502, { error: 'Could not load the list of top Commander cards. Try again in a minute.' }); }
  const batches = Math.ceil(list.names.length / BATCH);
  if (batch >= batches) return send(res, 404, { error: 'No such batch.' });
  const names = list.names.slice(batch * BATCH, (batch + 1) * BATCH);
  const fx = await fxRates();
  const { perCard, stores, printsOk } = await singlesBatch(names, { region, fx, day: list.day });
  send(res, 200, {
    batch, batches, total: list.names.length, day: list.day, cards: names, region, currency: region === 'au' ? 'AUD' : 'THB',
    offers: perCard.flatMap(r => r.offers),
    failed: perCard.filter(r => r.failed.length).map(r => ({ name: r.name, stores: r.failed })),
    stores, printsOk,
    fx: { usdToLocal: region === 'au' ? fx.usdToAud : fx.usdToThb, source: 'open.er-api.com (ExchangeRate-API, daily)' },
    reference: 'TCGplayer market price of the same printing and finish, from Scryfall (daily)',
    checked: new Date().toISOString(),
  }, !printsOk ? 0 : perCard.some(r => r.failed.length) ? GAP_CACHE_SECONDS : CACHE_SECONDS);
}
