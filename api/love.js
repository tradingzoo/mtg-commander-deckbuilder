// GET /api/love?card=Craterclaw%20Colossus[&ties=dwarf,artifact&colours=RW]
// For one "card you love": the cards EDHREC players run with it (lift, decks), and, when `ties` is given,
// a Scryfall search for cards in the commander's colours about both words (fixed list in public/js/love.js).
// A source that fails leaves its part empty with a note; the other part still comes back.
import { send, query, getJson } from './_lib.js';
import { slugify, frontFace } from '../public/js/classify.js';
import { TIE_WORDS, tieQuery } from '../public/js/love.js';

const MAX_PLAYED = 600;
// Scryfall lists the most played first; the page drops those, so it needs the whole first page's worth.
const MAX_TIES = 175;   // one Scryfall page: ordered most played first, so a shorter cut drops the lesser-played cards
// EDHREC's commander lists and "New ..." lists on a card page are not cards played with it.
const SKIP_LISTS = /commanders|^new /i;

// The cards on an EDHREC card page, with how much more often they show up beside it (lift).
export function playedWith(body) {
  const lists = body?.container?.json_dict?.cardlists;
  const out = [];
  const seen = new Set();
  for (const list of Array.isArray(lists) ? lists : []) {
    if (SKIP_LISTS.test(String(list?.header || ''))) continue;
    for (const v of Array.isArray(list?.cardviews) ? list.cardviews : []) {
      const name = typeof v?.name === 'string' ? v.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 150) : '';
      const lift = Number(v?.lift);
      if (!name || seen.has(name.toLowerCase()) || !Number.isFinite(lift)) continue;
      seen.add(name.toLowerCase());
      out.push({ name, lift: Math.round(lift * 100) / 100, decks: Number(v.num_decks) || 0, of: Number(v.potential_decks) || 0 });
      if (out.length >= MAX_PLAYED) return out;
    }
  }
  return out;
}

export function slimTie(c, words) {
  const face = c?.image_uris ? c : (Array.isArray(c?.card_faces) ? c.card_faces[0] : null);
  return {
    name: String(c?.name || '').slice(0, 150),
    type_line: String(c?.type_line || face?.type_line || '').slice(0, 120),
    oracle_text: String(c?.oracle_text ?? (Array.isArray(c?.card_faces) ? c.card_faces.map(f => f.oracle_text || '').join('\n') : '')).slice(0, 1200),
    image: face?.image_uris?.normal || null,
    uri: typeof c?.scryfall_uri === 'string' && c.scryfall_uri.startsWith('https://scryfall.com/') ? c.scryfall_uri : null,
    words,
  };
}

export default async function handler(req, res) {
  const q = query(req);
  const card = (q.get('card') || '').trim().slice(0, 150);
  if (!card) return send(res, 400, { error: 'Enter a card name.' });
  const ties = (q.get('ties') || '').split(',').map(w => w.trim()).filter(Boolean);
  if (ties.length > 2 || ties.some(w => !Object.hasOwn(TIE_WORDS, w))) return send(res, 400, { error: 'Unknown link word.' });
  const colours = (q.get('colours') || '').toUpperCase();
  if (!/^[WUBRG]{0,5}$/.test(colours)) return send(res, 400, { error: 'Unknown colours.' });

  const slug = slugify(card);
  if (!slug) return send(res, 400, { error: 'Enter a card name.' });
  const out = { card: { name: frontFace(card), decks: null }, played: [] };
  let cache = true;

  try {
    const r = await getJson(`https://json.edhrec.com/pages/cards/${slug}.json`);
    if (r.status === 403 || r.status === 404) {
      out.note = 'EDHREC has no page for this card.';
    } else if (!r.ok || !r.body) {
      return send(res, 502, { error: 'Could not reach EDHREC. Try again in a minute.' });
    } else {
      const c = r.body?.container?.json_dict?.card;
      if (typeof c?.name === 'string') out.card.name = c.name.slice(0, 150);
      if (Number.isFinite(Number(c?.num_decks))) out.card.decks = Number(c.num_decks);
      out.played = playedWith(r.body);
    }
  } catch {
    return send(res, 502, { error: 'Could not reach EDHREC. Try again in a minute.' });
  }

  if (ties.length) {
    const search = tieQuery(ties, colours.split(''));
    try {
      const r = await getJson(`https://api.scryfall.com/cards/search?order=edhrec&q=${encodeURIComponent(search)}`);
      if (r.status === 404) out.ties = [];
      else if (r.ok && Array.isArray(r.body?.data)) out.ties = r.body.data.slice(0, MAX_TIES).map(c => slimTie(c, ties));
      else { out.ties = []; out.ties_error = 'Scryfall did not answer. Try again in a minute.'; cache = false; }
    } catch {
      out.ties = []; out.ties_error = 'Could not reach Scryfall. Try again in a minute.'; cache = false;
    }
  }
  send(res, 200, out, cache ? 60 * 60 * 12 : 0);
}
