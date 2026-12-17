// The app's own copy of every Magic card (data/cards.json.gz, built by tools/build-card-data.mjs from
// Scryfall's bulk file and Commander Spellbook). /api/cards answers from it first, so a deck of 100 cards
// needs no Scryfall calls; Scryfall is only asked about names this copy doesn't have (a card newer than it).
//
// Each card is stored packed (short keys, no empty fields, one picture link) and unpacked back into
// exactly what slim() in api/cards.js returns, plus `combo2`: the cards it makes a two-card combo with.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { primaryType } from '../public/js/classify.js';

export const DATA_FILE = new URL('../data/cards.json.gz', import.meta.url);

const KEYS = {
  name: 'n', type_line: 't', oracle_text: 'o', cmc: 'c', mana_cost: 'm', power: 'p', toughness: 'h',
  color_identity: 'ci', scryfall_uri: 'u', artist: 'a', price_usd: 'd', legal: 'l', game_changer: 'g', combo2: 'x',
};
const URI = 'https://scryfall.com/card/';
const URI_END = '?utm_source=api';
const IMG = 'https://cards.scryfall.io/normal/';

// Lowercase, straight apostrophes, no accents, single spaces: "Dáin" and "Dain" find the same card.
export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

// Every name a card answers to: its full name first, then each face ("Fire // Ice" -> "fire", "ice").
export function cardKeys(name) {
  const keys = [fold(name)];
  const faces = String(name || '').split(' // ');
  if (faces.length > 1) for (const f of faces) keys.push(fold(f));
  return keys;
}

export function packCard(card) {
  const out = {};
  for (const [k, v] of Object.entries(card)) {
    // An empty artist stays: Scryfall answers "" for some cards (Phyrexian Broodstar), and so must the copy.
    if (v === null || v === undefined || (v === '' && k !== 'artist') || (Array.isArray(v) && !v.length) || k === 'primary_type') continue;
    if (k === 'image' || k === 'image_normal' || k === 'art') continue;
    if (k === 'game_changer') { if (v) out.g = 1; continue; }
    if (!(k in KEYS)) throw new Error(`packCard: no short key for "${k}"`);
    let x = v;
    if (k === 'scryfall_uri' && x.startsWith(URI)) x = x.slice(URI.length).replace(URI_END, '~');
    out[KEYS[k]] = x;
  }
  // The three Scryfall pictures share one path ("/small/", "/normal/", "/art_crop/"): keep it once when they do.
  const { image, image_normal, art } = card;
  if (image_normal && image_normal.startsWith(IMG)
    && image === image_normal.replace('/normal/', '/small/') && art === image_normal.replace('/normal/', '/art_crop/')) {
    out.i = image_normal.slice(IMG.length);
  } else if (image || image_normal || art) {
    out.i = [image || null, image_normal || null, art || null];
  }
  return out;
}

export function unpackCard(p) {
  const uri = p.u ? (p.u.includes('://') ? p.u : URI + p.u.replace(/~$/, URI_END)) : null;
  const [image, image_normal, art] = typeof p.i === 'string'
    ? ['small', 'normal', 'art_crop'].map(s => `https://cards.scryfall.io/${s}/${p.i}`)
    : (p.i || [null, null, null]);
  const type_line = p.t || '';
  return {
    name: p.n,
    type_line,
    primary_type: primaryType(type_line),
    oracle_text: p.o || '',
    cmc: p.c || 0,
    mana_cost: p.m || '',
    power: p.p ?? null,
    toughness: p.h ?? null,
    color_identity: p.ci || [],
    scryfall_uri: uri,
    image, image_normal, art,
    artist: p.a ?? null,
    price_usd: p.d ?? null,
    legal: p.l ?? null,
    game_changer: !!p.g,
    ...(p.x ? { combo2: p.x } : {}),
  };
}

let db; // { as_of, byKey: Map(fold(name) -> packed card) }, or null when the file can't be read

// The card copy, read once per server start. null when it's missing or switched off (CARD_DB=off: tests and mock mode).
export function cardDb() {
  if (db !== undefined) return db;
  if (process.env.CARD_DB === 'off') return null;
  try {
    const body = JSON.parse(gunzipSync(readFileSync(DATA_FILE)).toString('utf8'));
    db = indexCards(body);
  } catch (e) {
    // Every lookup still works through Scryfall, but without two-card combos: say so in the server log.
    console.error(`Card copy not loaded (${DATA_FILE.pathname}): ${e.message}. /api/cards falls back to Scryfall.`);
    db = null;
  }
  return db;
}

// Tests hand in their own data (or null to act as if there is none).
export function setCardDb(body) { db = body ? indexCards(body) : null; }
export function resetCardDb() { db = undefined; }

function indexCards(body) {
  const byKey = new Map();
  // Full names first, so a face name never hides a card that really has that name; then front faces
  // ("Fire" is Fire // Ice, not Start // Fire), then back faces. Inside each, a card Commander allows first.
  const legalFirst = [...body.cards].sort((a, b) => (a.l === 'legal' ? 0 : 1) - (b.l === 'legal' ? 0 : 1));
  for (const p of legalFirst) { const k = fold(p.n); if (!byKey.has(k)) byKey.set(k, p); }
  for (const face of [1, 2, 3]) {
    for (const p of legalFirst) { const k = cardKeys(p.n)[face]; if (k && !byKey.has(k)) byKey.set(k, p); }
  }
  return { as_of: body.as_of || null, count: body.cards.length, byKey };
}

// names -> { cards: [...unpacked], missing: [...names not in the copy] }. A card asked for by another name
// (a face, no accents) comes back with `requested`, as Scryfall's fuzzy answers do.
export function findCards(names) {
  const d = cardDb();
  if (!d) return { cards: [], missing: [...names] };
  const cards = [], missing = [], seen = new Set();
  for (const name of names) {
    const p = d.byKey.get(fold(name));
    if (!p) { missing.push(name); continue; }
    const exact = p.n === name || p.n.split(' // ')[0] === name;
    const key = exact ? p.n : `${p.n}|${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const card = unpackCard(p);
    cards.push(exact ? card : { ...card, requested: name });
  }
  return { cards, missing };
}
