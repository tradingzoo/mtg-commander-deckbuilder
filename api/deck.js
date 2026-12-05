// GET /api/deck?site=archidekt|moxfield&id=...
// Reads a public deck from Archidekt (its own API) or Moxfield (through Commander Spellbook's public deck
// reader, because Moxfield's API turns away apps it has not approved). The upstream address is built here from
// a checked site and id, never taken from the user, so this route cannot be pointed at other hosts.
import { USER_AGENT, query } from './_lib.js';
import { SITES, normalizeArchidekt, normalizeSpellbook, countCards } from '../public/js/deck-import.js';

const TIMEOUT_MS = 8000;
const PASTE = ' You can paste the list instead.';

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  // A short shared cache, with no stale copies, so importing again after editing the deck shows the edit
  // within a minute. Errors are never cached.
  res.setHeader('Cache-Control', status === 200 ? 'public, max-age=0, s-maxage=60' : 'no-store');
  res.end(JSON.stringify(body));
}

const fail = (res, status, error) => reply(res, status, { error: error + PASTE });

async function upstream(url) {
  const r = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let body = null;
  try { body = await r.json(); } catch { body = null; }
  return { status: r.status, body };
}

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') return fail(res, 405, 'Only GET works here.');
  const q = query(req);
  const site = q.get('site') || '';
  const id = q.get('id') || '';
  const conf = Object.hasOwn(SITES, site) ? SITES[site] : null;
  if (!conf) return fail(res, 400, 'Only Moxfield and Archidekt deck links work.');
  if (!conf.idPattern.test(id)) return fail(res, 400, `That ${conf.label} link has no deck in it.`);

  const url = site === 'archidekt'
    ? `https://archidekt.com/api/decks/${id}/`
    : `https://backend.commanderspellbook.com/card-list-from-url?url=${encodeURIComponent(conf.page(id))}`;

  let r;
  try {
    r = await upstream(url);
  } catch (e) {
    const slow = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    const name = site === 'moxfield' ? 'The Moxfield reader' : conf.label;
    return fail(res, slow ? 504 : 502, `${name} ${slow ? 'took too long to answer' : 'could not be reached'}. Try again in a minute.`);
  }

  const notFound = `This ${conf.label} deck was not found, or it is private. Set it to public or unlisted and try again.`;
  if (r.status === 429) return fail(res, 429, `${site === 'moxfield' ? 'The Moxfield reader' : conf.label} is busy. Wait a minute and try again.`);
  if (site === 'archidekt' && (r.status === 404 || r.status === 403 || r.status === 401)) return fail(res, 404, notFound);
  // Spellbook answers 400 with a reason: "Decklist not available" for a missing or private deck.
  if (site === 'moxfield' && r.status === 400) {
    const why = String(r.body?.detail || '');
    // The reader gives the same answer for a deck that does not exist and one that is not public.
    const notMox = 'This Moxfield deck was not found, or it is not public. Check the link, or set the deck to Public on Moxfield and try again.';
    return fail(res, /not available/i.test(why) ? 404 : 502, /not available/i.test(why) ? notMox : 'The Moxfield reader could not read this deck.');
  }
  const who = site === 'moxfield' ? 'The Moxfield reader' : conf.label;
  if (r.status >= 500) return fail(res, 502, `${who} isn't answering right now. Try again in a minute.`);
  if (r.status !== 200 || !r.body || typeof r.body !== 'object') return fail(res, 502, `${who} gave an answer this app could not read.`);

  const deck = site === 'archidekt' ? normalizeArchidekt(r.body, id) : normalizeSpellbook(r.body, site, id);
  if (!countCards(deck.main) && !countCards(deck.commanders)) return fail(res, 404, `This ${conf.label} deck has no cards in it.`);
  deck.via = site === 'moxfield' ? 'Commander Spellbook' : 'Archidekt';
  deck.fetched_at = new Date().toISOString();
  return reply(res, 200, deck);
}
