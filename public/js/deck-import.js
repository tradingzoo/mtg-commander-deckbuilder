// Deck links from Moxfield and Archidekt: reading the link, turning each site's answer into one deck shape,
// and writing that deck as text the paste reader (parseDeckSections in classify.js) already understands.
// Pure functions, shared by the browser and the /api/deck route.

export const SITES = {
  archidekt: { label: 'Archidekt', idPattern: /^\d{1,12}$/, page: (id) => `https://archidekt.com/decks/${id}` },
  moxfield: { label: 'Moxfield', idPattern: /^[A-Za-z0-9_-]{6,40}$/, page: (id) => `https://moxfield.com/decks/${id}` },
};

const HOSTS = { 'moxfield.com': 'moxfield', 'www.moxfield.com': 'moxfield', 'archidekt.com': 'archidekt', 'www.archidekt.com': 'archidekt' };

// "https://moxfield.com/decks/abc123", "archidekt.com/decks/123/name", "www.archidekt.com/api/decks/123/"
// -> { site, id } or null. Only the four exact hosts count, so "moxfield.com.example.io" is not a deck link.
export function parseDeckLink(text) {
  const s = String(text || '').trim();
  if (!s || /\s/.test(s) || s.length > 300) return null;
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || u.port) return null;
  const site = HOSTS[u.hostname.toLowerCase()];
  if (!site) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  let id = null;
  if (site === 'moxfield') {
    // /decks/<id>, /decks/<id>/primer, /embed/<id>
    if ((parts[0] === 'decks' || parts[0] === 'embed') && parts[1]) id = parts[1];
  } else {
    // /decks/<id>/<name>, /api/decks/<id>/
    const i = parts[0] === 'api' ? 1 : 0;
    if (parts[i] === 'decks' && parts[i + 1]) id = parts[i + 1];
  }
  if (!id || !SITES[site].idPattern.test(id)) return null;
  return { site, id };
}

// A short paste that carries a deck link among other words ("Check out my deck on Moxfield https://…"):
// the first deck link in it, or null. Long text (a pasted list) is never searched, so a card list is a card list.
export function findDeckLink(text) {
  const s = String(text || '').trim();
  if (!s || s.length > 400 || s.split('\n').length > 3) return null;
  if (s.split('\n').some(line => /^\s*\d+x?\s+\S/i.test(line))) return null;   // a card line: this is a list
  for (const word of s.split(/\s+/)) {
    const hit = parseDeckLink(word.replace(/^[<("'\[]+|[>)"'\].,!?]+$/g, ''));
    if (hit) return hit;
  }
  return null;
}

// Does the text look like someone meant a deck link (so a wrong one gets a clear message, not a card search)?
export function looksLikeDeckLink(text) {
  const s = String(text || '').trim();
  if (findDeckLink(s)) return true;
  return !/\s/.test(s) && /^(https?:\/\/)?(www\.)?(moxfield|archidekt)\.com\b/i.test(s);
}

export const MAX_ENTRIES = 600;
const MAX_NAME = 150;

// Names come from another site: no control characters or line breaks (they would split a line in the list
// box), no "//" spacing surprises, and a length cap.
export function cleanName(name) {
  return String(name || '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
}

function cleanQty(q) {
  const n = Math.floor(Number(q));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 99) : 1;
}

// Adds an entry, merging a name that is already there.
function adder() {
  const list = [], at = new Map();
  const add = (qty, name) => {
    const n = cleanName(name);
    if (!n) return;
    const key = n.toLowerCase();
    if (at.has(key)) { const e = list[at.get(key)]; e.qty = Math.min(99, e.qty + cleanQty(qty)); return; }
    if (list.length >= MAX_ENTRIES) return;
    at.set(key, list.length);
    list.push({ qty: cleanQty(qty), name: n });
  };
  return { list, add };
}

const SIDE_NAMES = /^(sideboard|maybeboard|maybe|considering)$/i;

// Archidekt's own deck JSON (archidekt.com/api/decks/<id>/). Each card has categories; the FIRST one says
// where the card sits: "Commander" -> commander, Sideboard/Maybeboard/Considering or any category the owner
// marked as not in the deck -> side, anything else -> the deck. Cards deleted from the deck are skipped.
export function normalizeArchidekt(json, id) {
  const cats = new Map((Array.isArray(json?.categories) ? json.categories : []).map(c => [String(c?.name), c]));
  const cmd = adder(), main = adder(), side = adder();
  for (const c of Array.isArray(json?.cards) ? json.cards : []) {
    if (!c || c.deletedAt) continue;
    const name = c.card?.oracleCard?.name || c.card?.name;
    if (!name) continue;
    const first = Array.isArray(c.categories) && c.categories.length ? String(c.categories[0]) : '';
    const cat = cats.get(first);
    if (/^commanders?$/i.test(first)) cmd.add(c.quantity, name);
    else if (SIDE_NAMES.test(first) || (cat && cat.includedInDeck === false)) side.add(c.quantity, name);
    else main.add(c.quantity, name);
  }
  const deckId = String(json?.id ?? id ?? '');
  return {
    site: 'archidekt',
    id: deckId,
    url: SITES.archidekt.page(deckId),
    name: cleanName(json?.name) || '',
    commanders: cmd.list,
    main: main.list,
    side: side.list,
    updated_at: typeof json?.updatedAt === 'string' ? json.updatedAt.slice(0, 40) : null,
  };
}

// Commander Spellbook's deck reader (backend.commanderspellbook.com/card-list-from-url), used for Moxfield
// links: { main: [{card, quantity}], commanders: [...] }. It gives no deck name and no sideboard.
export function normalizeSpellbook(json, site, id) {
  const cmd = adder(), main = adder();
  for (const c of Array.isArray(json?.commanders) ? json.commanders : []) cmd.add(c?.quantity, c?.card);
  for (const c of Array.isArray(json?.main) ? json.main : []) main.add(c?.quantity, c?.card);
  return {
    site,
    id: String(id),
    url: SITES[site].page(id),
    name: '',
    commanders: cmd.list,
    main: main.list,
    side: [],
    updated_at: null,
  };
}

export const countCards = (list) => (list || []).reduce((n, e) => n + (e.qty || 0), 0);

// The deck as the list box text: headed sections, the same way Moxfield exports a deck.
export function deckToText(deck) {
  const lines = (list) => list.map(e => `${e.qty} ${e.name}`).join('\n');
  const parts = [];
  if (deck.commanders?.length) parts.push('Commander\n' + lines(deck.commanders));
  parts.push('Deck\n' + lines(deck.main || []));
  if (deck.side?.length) parts.push('Sideboard\n' + lines(deck.side));
  return parts.join('\n\n') + '\n';
}

// What to call the deck when the site gives no name: "<commander> · Moxfield". Never blank, never made up.
export function deckTitle(deck) {
  if (deck.name) return deck.name;
  const label = SITES[deck.site]?.label || 'Deck';
  const who = (deck.commanders || []).map(e => e.name.split(' // ')[0]).join(' + ');
  return who ? `${who} · ${label}` : `${label} deck`;
}
