// GET /api/edhrec?slug=krenko-mob-boss&bracket=core&budget=budget&theme=goblins
// Returns the commander's EDHREC average deck plus EDHREC's own type averages, the commander's build
// directions (EDHREC themes) and the play stats of every card on the commander page.
// `theme` narrows everything to one direction. EDHREC only accepts {slug}[/{bracket}][/{theme}][/{budget}].
import { send, query, getJson } from './_lib.js';

export const BRACKETS = new Set(['exhibition', 'core', 'upgraded', 'optimized', 'cedh']);
export const BUDGETS = new Set(['budget', 'expensive']);
const THEME_RE = /^[a-z0-9-]{2,60}$/;
// /api/played reads the same filters (the cut/add block's card numbers for one direction).
// The same rule as this route's own, so /api/played never refuses a direction this route accepts.
export const THEME = THEME_RE;
// EDHREC only answers in this order: {slug}[/{bracket}][/{theme}][/{budget}]. Any other order is a 403.
export const pagePath = (slug, bracket, theme, budget) => [slug, bracket, theme, budget].filter(Boolean).join('/');
// Reads the query every EDHREC route shares. Returns { slug, bracket, theme, budget } or { error }.
export function readFilters(q) {
  const f = {};
  for (const k of ['slug', 'bracket', 'theme', 'budget']) f[k] = (q.get(k) || '').toLowerCase();
  if (!/^[a-z0-9-]{2,120}$/.test(f.slug)) return { error: 'Enter a commander name.' };
  if (f.bracket && !BRACKETS.has(f.bracket)) return { error: 'Unknown bracket.' };
  if (f.theme && (f.theme.length > 60 || !THEME.test(f.theme))) return { error: 'Unknown theme.' };
  if (f.budget && !BUDGETS.has(f.budget)) return { error: 'Unknown budget.' };
  return f;
}
export const filtered = (f) => (f.bracket || f.theme || f.budget ? ' with those filters' : '');
const STAT_KEYS = ['creature', 'instant', 'sorcery', 'artifact', 'enchantment', 'battle', 'planeswalker', 'land', 'basic', 'nonbasic'];

// Also used by /api/played, so both routes read EDHREC the same way.
export async function edhrec(path) {
  let res = await getJson(`https://json.edhrec.com/pages/${path}.json`);
  // EDHREC sometimes answers with {"redirect": "/commanders/other-name"}
  const redirect = res.body && typeof res.body.redirect === 'string' ? res.body.redirect : null;
  if (redirect && /^\/[a-z0-9\-/]+$/.test(redirect)) {
    res = await getJson(`https://json.edhrec.com/pages${redirect}.json`);
  }
  return res;
}

// EDHREC's average deck used to be a list of "1 Card Name" lines. Since late 2026 it is
// { commander_v2: [[name, qty]], cards: { Land: [[name, qty], ...], Creature: [...] } }.
// Both shapes come out as "qty Name" lines, commander first.
export function deckLines(deck) {
  if (Array.isArray(deck)) return deck.filter(l => typeof l === 'string');
  if (!deck || typeof deck !== 'object') return [];
  const pairs = [];
  const commanders = Array.isArray(deck.commander_v2) ? deck.commander_v2
    : Array.isArray(deck.commander) ? deck.commander.map(n => [n, 1]) : [];
  pairs.push(...commanders);
  for (const group of Object.values(deck.cards || {})) {
    if (Array.isArray(group)) pairs.push(...group);
  }
  return pairs
    .map(p => (Array.isArray(p) ? p : [p, 1]))
    .filter(([name, qty]) => typeof name === 'string' && name.trim() && Number(qty) > 0)
    .map(([name, qty]) => `${Math.round(Number(qty))} ${name.trim()}`);
}

// The commander names in the average deck: one, or two for a partner pair.
export function commanderNames(deck) {
  if (!deck || typeof deck !== 'object' || Array.isArray(deck)) return [];
  const list = Array.isArray(deck.commander_v2) ? deck.commander_v2 : Array.isArray(deck.commander) ? deck.commander : [];
  return list.map(p => (Array.isArray(p) ? p[0] : p)).filter(n => typeof n === 'string' && n.trim()).map(n => n.trim());
}

function commanderInfo(body) {
  const card = body?.container?.json_dict?.card || {};
  const img = Array.isArray(card.image_uris) ? card.image_uris[0] : card.image_uris;
  return {
    name: card.name || body?.header || '',
    sanitized: card.sanitized || '',
    color_identity: Array.isArray(card.color_identity) ? card.color_identity : [],
    num_decks: card.num_decks || body?.num_decks_avg || null,
    image: (img && (img.normal || img.art_crop)) || null,
    url: card.url || null,
  };
}

// EDHREC's directions for this commander: [{slug, value, count}], biggest first. `tag_counts` lists every
// direction even on a direction's own page; `panels.taglinks` is the older place for the same list.
export function themesOf(body) {
  const raw = Array.isArray(body?.tag_counts) && body.tag_counts.length ? body.tag_counts
    : Array.isArray(body?.panels?.taglinks) ? body.panels.taglinks : [];
  const out = [];
  const seen = new Set();
  for (const t of raw) {
    const slug = typeof t?.slug === 'string' ? t.slug.toLowerCase() : '';
    const value = typeof t?.value === 'string' ? t.value.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) : '';
    const count = Math.round(Number(t?.count));
    if (!THEME_RE.test(slug) || !value || !(count > 0) || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, value, count });
  }
  return out.sort((a, b) => b.count - a.count).slice(0, 40);
}

// Every card on the commander page, once: how many decks run it (decks) out of how many could (of),
// EDHREC's synergy (share in this commander's decks minus share in all decks of these colours), lift,
// and the EDHREC list it sits in first ("Creatures", "High Lift Cards", ...).
export function cardStats(body) {
  const lists = body?.container?.json_dict?.cardlists;
  const out = [];
  const seen = new Set();
  for (const list of Array.isArray(lists) ? lists : []) {
    const header = typeof list?.header === 'string' ? list.header.slice(0, 40) : '';
    for (const v of Array.isArray(list?.cardviews) ? list.cardviews : []) {
      const name = typeof v?.name === 'string' ? v.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 150) : '';
      const decks = Number(v?.num_decks);
      const of = Number(v?.potential_decks);
      if (!name || seen.has(name.toLowerCase()) || !(of > 0) || !(decks >= 0)) continue;
      seen.add(name.toLowerCase());
      const synergy = Number(v.synergy);
      const lift = Number(v.lift);
      out.push({
        name, decks, of,
        synergy: Number.isFinite(synergy) ? Math.round(synergy * 1000) / 1000 : 0,
        lift: Number.isFinite(lift) ? Math.round(lift * 100) / 100 : null,
        list: header,
      });
      if (out.length >= 400) return out;
    }
  }
  return out;
}

function stats(body) {
  if (!body) return null;
  const s = {};
  let found = false;
  for (const k of STAT_KEYS) {
    if (typeof body[k] === 'number') { s[k] = body[k]; found = true; }
  }
  return found ? s : null;
}

export default async function handler(req, res) {
  const q = query(req);
  const slug = (q.get('slug') || '').toLowerCase();
  const bracket = (q.get('bracket') || '').toLowerCase();
  const budget = (q.get('budget') || '').toLowerCase();
  const theme = (q.get('theme') || '').toLowerCase();

  if (!/^[a-z0-9-]{2,120}$/.test(slug)) return send(res, 400, { error: 'Enter a commander name.' });
  if (theme && !THEME_RE.test(theme)) return send(res, 400, { error: 'Unknown direction.' });
  if (bracket && !BRACKETS.has(bracket)) return send(res, 400, { error: 'Unknown bracket.' });
  if (budget && !BUDGETS.has(budget)) return send(res, 400, { error: 'Unknown budget.' });

  const suffix = [slug, bracket, theme, budget].filter(Boolean).join('/');

  try {
    const [avg, cmd] = await Promise.all([
      edhrec(`average-decks/${suffix}`),
      edhrec(`commanders/${suffix}`),
    ]);

    const deck = deckLines(avg.body?.deck);
    // EDHREC answers a direction it has no decks for at these filters with 200 and only the commander line.
    const empty = deck.length <= Math.max(1, commanderNames(avg.body?.deck).length);
    if (!deck.length || (theme && empty)) {
      const status = (theme && empty && deck.length) || avg.status === 404 || avg.status === 403 || cmd.status === 404 || cmd.status === 403 ? 404 : 502;
      const filtered = bracket || budget ? ' with those filters' : '';
      return send(res, status, {
        error: status !== 404 ? 'EDHREC did not respond properly. Try again in a minute.'
          : theme ? `EDHREC has no "${theme}" decks for this commander${filtered}. Pick another direction, or All decks.`
          : `EDHREC has no average deck for "${slug}"${filtered}. Check the spelling, or paste the commander's EDHREC link.`,
        ...(theme ? { theme } : {}),
      });
    }

    const info = commanderInfo(cmd.body?.container ? cmd.body : avg.body);
    const named = commanderNames(avg.body?.deck);
    send(res, 200, {
      slug, bracket, budget, theme,
      commander: info,
      // Both names for a partner pair, so the page leaves both out of the 99.
      commanders: named.length ? named : [info.name].filter(Boolean),   // "A // B" for a pair: the page splits it
      deck,
      edhrec_stats: stats(cmd.body) || stats(avg.body),
      themes: themesOf(cmd.body).length ? themesOf(cmd.body) : themesOf(avg.body),
      // How many decks the chosen direction has (the cut/add block says "Against Equipment decks (43)").
      theme_decks: theme ? ((themesOf(cmd.body).length ? themesOf(cmd.body) : themesOf(avg.body)).find(t => t.slug === theme)?.count ?? null) : null,
      cards: cardStats(cmd.body),
      edhrec_url: `https://edhrec.com/average-decks/${suffix}`,
      fetched_at: new Date().toISOString(),
    }, 60 * 60 * 12);
  } catch (e) {
    send(res, 502, { error: 'Could not reach EDHREC. Try again in a minute.' });
  }
}

// The name /api/played uses for the same list.
export const themeList = (body) => themesOf(body);
