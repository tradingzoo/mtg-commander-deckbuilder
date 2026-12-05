// GET /api/edhrec?slug=krenko-mob-boss&bracket=core&theme=goblins&budget=budget
// Returns the commander's EDHREC average deck plus EDHREC's own type averages.
import { send, query, getJson } from './_lib.js';

export const BRACKETS = new Set(['exhibition', 'core', 'upgraded', 'optimized', 'cedh']);
export const BUDGETS = new Set(['budget', 'expensive']);
// A theme ("direction") is one of EDHREC's tags for the commander: equipment, dwarves, tokens ...
export const THEME = /^[a-z0-9]+(?:-[a-z0-9]+){0,5}$/;
// EDHREC only answers in this order: {slug}[/{bracket}][/{theme}][/{budget}]. Any other order is a 403.
export const pagePath = (slug, bracket, theme, budget) => [slug, bracket, theme, budget].filter(Boolean).join('/');
// The themes EDHREC has for a commander, most decks first. A theme page lists the same tags in tag_counts.
export function themeList(body) {
  const raw = Array.isArray(body?.tag_counts) ? body.tag_counts : Array.isArray(body?.panels?.taglinks) ? body.panels.taglinks : [];
  return raw
    .filter(t => t && typeof t.slug === 'string' && THEME.test(t.slug) && typeof t.value === 'string' && Number(t.count) > 0)
    .map(t => ({ slug: t.slug, value: t.value.trim(), count: Math.round(Number(t.count)) }))
    .sort((a, b) => b.count - a.count);
}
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
  const f = readFilters(query(req));
  if (f.error) return send(res, 400, { error: f.error });
  const { slug, bracket, theme, budget } = f;
  const suffix = pagePath(slug, bracket, theme, budget);

  try {
    const [avg, cmd] = await Promise.all([
      edhrec(`average-decks/${suffix}`),
      edhrec(`commanders/${suffix}`),
    ]);

    const deck = deckLines(avg.body?.deck);
    if (!deck.length) {
      const status = avg.status === 404 || avg.status === 403 || cmd.status === 404 ? 404 : 502;
      return send(res, status, {
        error: status === 404
          ? `EDHREC has no average deck for "${slug}"${filtered(f)}. Check the spelling, or paste the commander's EDHREC link.`
          : 'EDHREC did not respond properly. Try again in a minute.',
      });
    }

    const info = commanderInfo(cmd.body?.container ? cmd.body : avg.body);
    const named = commanderNames(avg.body?.deck);
    const themes = themeList(cmd.body).length ? themeList(cmd.body) : themeList(avg.body);
    send(res, 200, {
      slug, bracket, theme, budget,
      commander: info,
      // Both names for a partner pair, so the page leaves both out of the 99.
      commanders: named.length ? named : [info.name].filter(Boolean),   // "A // B" for a pair: the page splits it
      deck,
      edhrec_stats: stats(cmd.body) || stats(avg.body),
      // EDHREC's themes for this commander (with the bracket and budget picked), and how many decks the chosen one has.
      themes,
      theme_decks: theme ? (themes.find(t => t.slug === theme)?.count ?? null) : null,
      edhrec_url: `https://edhrec.com/average-decks/${suffix}`,
      fetched_at: new Date().toISOString(),
    }, 60 * 60 * 12);
  } catch (e) {
    send(res, 502, { error: 'Could not reach EDHREC. Try again in a minute.' });
  }
}
