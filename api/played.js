// GET /api/played?slug=dain-of-the-ancient-halls&bracket=upgraded&budget=budget
// The cards other decks with this commander play, read from EDHREC's commander page (the page /api/edhrec
// already reads for its type averages). For each card: how many decks run it, how many could, and EDHREC's
// synergy (the share of this commander's decks that run it minus the share of all decks in the same colours).
import { send, query } from './_lib.js';
import { edhrec, BRACKETS, BUDGETS } from './edhrec.js';

// Every card on the page, once. The page files a card under several lists (top cards, creatures, ...).
export function playedCards(body) {
  const lists = body?.container?.json_dict?.cardlists;
  const out = [];
  const seen = new Set();
  for (const list of Array.isArray(lists) ? lists : []) {
    for (const v of Array.isArray(list?.cardviews) ? list.cardviews : []) {
      const name = typeof v?.name === 'string' ? v.name.trim() : '';
      const decks = Number(v?.num_decks);
      const of = Number(v?.potential_decks);
      if (!name || seen.has(name.toLowerCase()) || !(of > 0) || !(decks >= 0)) continue;
      seen.add(name.toLowerCase());
      const synergy = Number(v.synergy);
      out.push({ name, decks, of, synergy: Number.isFinite(synergy) ? Math.round(synergy * 1000) / 1000 : 0 });
    }
  }
  return out;
}

export default async function handler(req, res) {
  const q = query(req);
  const slug = (q.get('slug') || '').toLowerCase();
  const bracket = (q.get('bracket') || '').toLowerCase();
  const budget = (q.get('budget') || '').toLowerCase();

  if (!/^[a-z0-9-]{2,120}$/.test(slug)) return send(res, 400, { error: 'Enter a commander name.' });
  if (bracket && !BRACKETS.has(bracket)) return send(res, 400, { error: 'Unknown bracket.' });
  if (budget && !BUDGETS.has(budget)) return send(res, 400, { error: 'Unknown budget.' });

  const suffix = [slug, bracket, budget].filter(Boolean).join('/');
  try {
    const page = await edhrec(`commanders/${suffix}`);
    const cards = playedCards(page.body);
    if (!cards.length) {
      const missing = page.ok || page.status === 404 || page.status === 403;
      return send(res, missing ? 404 : 502, {
        error: missing
          ? `EDHREC lists no cards for "${slug}"${bracket || budget ? ' with those filters' : ''}.`
          : 'EDHREC did not respond properly. Try again in a minute.',
      });
    }
    send(res, 200, {
      slug, bracket, budget,
      decks: Math.max(...cards.map(c => c.of)),     // the most decks any card could be in: the size of the sample
      cards,
      edhrec_url: `https://edhrec.com/commanders/${suffix}`,
      fetched_at: new Date().toISOString(),
    }, 60 * 60 * 12);
  } catch {
    send(res, 502, { error: 'Could not reach EDHREC. Try again in a minute.' });
  }
}
