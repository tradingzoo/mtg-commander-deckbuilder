// Builds data/cards.json.gz: every Magic card the app can look up, so /api/cards answers from this file
// instead of asking Scryfall card by card. Also adds each card's two-card combo partners (Commander Spellbook),
// which the bracket check needs ("no two-card combos" in Brackets 1 to 3).
//
//   node tools/build-card-data.mjs <oracle-cards.jsonl.gz> <mtg.sqlite> [out=data/cards.json.gz]
//
// <oracle-cards.jsonl.gz>: Scryfall bulk "Oracle Cards" (https://api.scryfall.com/bulk-data/oracle-cards -> jsonl_download_uri).
// <mtg.sqlite>: the project's card database (mtg-data/mtg.sqlite.gz unpacked); only its combos table is read.
// Run it after a new set, a ban or a Game Changers update, then commit data/cards.json.gz.
import { createReadStream, writeFileSync, mkdirSync } from 'node:fs';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { slim } from '../api/cards.js';
import { GAME_CHANGERS } from '../public/js/brackets.js';
import { packCard, fold } from '../api/_carddb.js';

const [bulkPath, dbPath, out = 'data/cards.json.gz'] = process.argv.slice(2);
if (!bulkPath || !dbPath) {
  console.error('Usage: node tools/build-card-data.mjs <oracle-cards.jsonl.gz> <mtg.sqlite> [out]');
  process.exit(1);
}

// Not cards you can put in a deck.
// front_card: Jumpstart theme cards ("Vehicles", "Cats"), which share names with real words and cards.
const SKIP_LAYOUTS = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'planar', 'scheme', 'vanguard', 'front_card']);

const byName = new Map();
const lines = createInterface({ input: createReadStream(bulkPath).pipe(createGunzip()), crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  const c = JSON.parse(line);
  if (SKIP_LAYOUTS.has(c.layout)) continue;
  const prev = byName.get(c.name);
  // Two objects with one name (Un-set variants, stickers): keep the one Commander allows.
  if (prev && !(prev.legal !== 'legal' && c.legalities?.commander === 'legal')) continue;
  byName.set(c.name, slim(c));
}

// Two-card combos: exactly two named cards, nothing else needed, legal in Commander, and rated Powerful,
// Spicy or Ruthless by Commander Spellbook. Its Exhibition, Core and Oddball pairs are slow, conditional or
// win nothing (Cultivator Colossus + Abundance), so they are not the combos the bracket rule is about.
const db = new DatabaseSync(dbPath, { readOnly: true });
const meta = Object.fromEntries(db.prepare('SELECT key, value FROM meta').all().map(r => [r.key, r.value]));
const partners = new Map();
const rows = db.prepare(`SELECT k.id, cc.name FROM combos k JOIN combo_cards cc ON cc.combo_id = k.id
  WHERE k.card_count = 2 AND k.legal_commander = 1 AND (k.also_requires IS NULL OR k.also_requires = '')
    AND k.bracket_tag IN ('Powerful', 'Spicy', 'Ruthless') ORDER BY k.popularity DESC`).all();
const combos = new Map();
for (const r of rows) (combos.get(r.id) || combos.set(r.id, []).get(r.id)).push(r.name);
let pairs = 0;
for (const names of combos.values()) {
  if (names.length !== 2 || names[0] === names[1]) continue;
  pairs++;
  for (const [a, b] of [names, [...names].reverse()]) {
    const list = partners.get(a) || partners.set(a, []).get(a);
    if (!list.includes(b)) list.push(b);
  }
}

const cards = [];
let withCombos = 0;
for (const card of byName.values()) {
  const p = partners.get(card.name) || partners.get(card.name.split(' // ')[0]);
  if (p) withCombos++;
  cards.push(packCard(p ? { ...card, combo2: p } : card));
}
cards.sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));

// The Game Changers list in brackets.js should match Scryfall's flags; say so when it doesn't.
const flagged = new Set([...byName.values()].filter(c => c.game_changer).map(c => fold(c.name.split(' // ')[0])));
const listed = new Set(GAME_CHANGERS.map(n => fold(n)));
const onlyScryfall = [...flagged].filter(n => !listed.has(n));
const onlyList = [...listed].filter(n => !flagged.has(n));
if (onlyScryfall.length || onlyList.length) {
  console.warn('Game Changers differ. Update GAME_CHANGERS in public/js/brackets.js.');
  console.warn('  Scryfall only:', onlyScryfall.join('; ') || '-');
  console.warn('  brackets.js only:', onlyList.join('; ') || '-');
}

const body = {
  as_of: {
    // The bulk file's own date (Scryfall names it oracle-cards-YYYYMMDDhhmmss.jsonl.gz), else today.
    cards: bulkPath.match(/(\d{4})(\d{2})(\d{2})\d*\.jsonl/)?.slice(1).join('-') || new Date().toISOString().slice(0, 10),
    combos: meta.spellbook_timestamp || null,
  },
  count: cards.length,
  cards,
};
mkdirSync(dirname(out), { recursive: true });
const gz = gzipSync(JSON.stringify(body), { level: 9 });
writeFileSync(out, gz);
console.log(`${cards.length} cards (${withCombos} with two-card combos, ${pairs} pairs) -> ${out} (${(gz.length / 1e6).toFixed(1)} MB)`);
