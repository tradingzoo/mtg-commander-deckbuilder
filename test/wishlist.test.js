// Card wishlist rules: storage, names from tiles and pasted lists, and reading the card finder's answer into
// the cheapest copy and the alt-art copies. Store titles below are copied from the real store pages (8 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readWish, writeWish, addNames, removeName, restoreCard, setWish, renameCard, hasWish, wishKey, namesFromText,
  nameFromTileText, commanderNames, fullFromShort, artStyle, languageOf, conditionOf, numberAndSet, styleFromPrinting,
  printingFor, describeListing, pickCopies, onlineEstimate, totalOf, readPrices, cachedPrice, storePrice,
  tidyPaste, commaPieces, splitCommaList, notPlayable,
  WISH_KEY, WISH_BROKEN, MAX_WISH, PRICE_TTL_MS,
} from '../public/js/wishlist-core.js';
import { shortName } from '../public/js/love.js';
import { parseAuProduct } from '../api/_stores.js';
import { PLAYMANTIS_PRODUCT } from './store-fixtures.js';
import { slimPrinting } from '../api/printings.js';

function memStorage(init = {}, { blocked = false, full = false } = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem(k) { if (blocked) throw new Error('SecurityError'); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) {
      if (blocked) throw Object.assign(new Error('blocked'), { name: 'SecurityError' });
      if (full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      m.set(k, String(v));
    },
    map: m,
  };
}

// ---------- storage ----------

test('an empty browser has an empty wishlist', () => {
  assert.deepEqual(readWish(memStorage()), { cards: [], problem: null });
});

test('cards are saved and read back, newest first, one entry per card', () => {
  const s = memStorage();
  let { cards } = addNames([], ['Sol Ring'], 'typed', new Date('2026-12-08T05:00:00Z'));
  cards = addNames(cards, ['Smothering Tithe', 'sol ring'], 'Hidden gems', new Date('2026-12-08T05:01:00Z')).cards;
  assert.deepEqual(writeWish(s, cards), { ok: true });
  const back = readWish(s);
  assert.equal(back.problem, null);
  assert.deepEqual(back.cards.map(c => c.name), ['Smothering Tithe', 'Sol Ring']);
  assert.equal(back.cards[0].from, 'Hidden gems');
  assert.equal(JSON.parse(s.map.get(WISH_KEY)).v, 1);
});

test('an unreadable entry is copied aside before anything writes over it', () => {
  const s = memStorage({ [WISH_KEY]: '{not json' });
  const r = readWish(s);
  assert.equal(r.problem, 'broken');
  assert.deepEqual(r.cards, []);
  assert.equal(s.map.get(WISH_BROKEN), '{not json');
});

test('blocked and full storage are reported, never thrown', () => {
  assert.equal(readWish(memStorage({}, { blocked: true })).problem, 'blocked');
  assert.deepEqual(writeWish(memStorage({}, { full: true }), [{ name: 'Sol Ring' }]), { ok: false, problem: 'full' });
  assert.deepEqual(writeWish(memStorage({}, { blocked: true }), [{ name: 'Sol Ring' }]), { ok: false, problem: 'blocked' });
});

test('read cleans bad entries and repeats', () => {
  const s = memStorage({ [WISH_KEY]: JSON.stringify({ v: 1, cards: [{ name: 'Sol Ring' }, { name: 'SOL RING' }, null, { name: '' }, 'Skullclamp', { name: 'Fire // Ice' }, { name: 'Fire' }] }) });
  assert.deepEqual(readWish(s).cards.map(c => c.name), ['Sol Ring', 'Skullclamp', 'Fire // Ice']);
});

test('the same card ticks once: accents, case and the back face do not make a second entry', () => {
  let cards = addNames([], ['Dáin of the Ancient Halls']).cards;
  assert.ok(hasWish(cards, 'Dain of the Ancient Halls'));
  cards = addNames(cards, ['Fire // Ice']).cards;
  assert.ok(hasWish(cards, 'Fire'));
  const r = addNames(cards, ['fire', 'DÁIN OF THE ANCIENT HALLS']);
  assert.deepEqual(r.added, []);
  assert.equal(r.already.length, 2);
});

test('the list stops at 300 cards and says how many were left out', () => {
  const many = Array.from({ length: MAX_WISH + 5 }, (_, i) => `Card ${i}`);
  const r = addNames([], many);
  assert.equal(r.cards.length, MAX_WISH);
  assert.equal(r.over, 5);
});

test('tick on, tick off, remove and undo', () => {
  let cards = setWish([], 'Sol Ring', true, 'Hidden gems');
  cards = setWish(cards, 'Skullclamp', true);
  assert.ok(hasWish(cards, 'sol ring'));
  cards = setWish(cards, 'Sol Ring', false);
  assert.ok(!hasWish(cards, 'Sol Ring'));
  cards = addNames(cards, ['Arcane Signet', 'Sol Ring']).cards;   // Sol Ring, Arcane Signet, Skullclamp
  const r = removeName(cards, 'Arcane Signet');
  assert.equal(r.index, 1);
  assert.deepEqual(restoreCard(r.cards, r.removed, r.index).map(c => c.name), ['Sol Ring', 'Arcane Signet', 'Skullclamp']);
  // Undo after the card was added again: no second copy.
  const again = addNames(r.cards, ['Arcane Signet']).cards;
  assert.equal(restoreCard(again, r.removed, r.index).filter(c => c.name === 'Arcane Signet').length, 1);
});

test('a typed name the finder corrects keeps its place; a duplicate goes', () => {
  let cards = addNames([], ['Skullclamp', 'sol rin', 'Arcane Signet']).cards;   // newest first
  cards = renameCard(cards, 'sol rin', 'Sol Ring');
  assert.deepEqual(cards.map(c => c.name), ['Arcane Signet', 'Sol Ring', 'Skullclamp']);
  cards = addNames(cards, ['skullclamp ']).cards;    // already there
  cards = addNames(cards, ['skulclamp']).cards;      // typo, a second entry for now
  cards = renameCard(cards, 'skulclamp', 'Skullclamp');
  assert.deepEqual(cards.map(c => c.name), ['Arcane Signet', 'Sol Ring', 'Skullclamp']);
  // Capitals only: the finder's spelling replaces the typed one.
  assert.deepEqual(renameCard([{ name: 'sol ring', added: 'x', from: '' }], 'sol ring', 'Sol Ring').map(c => c.name), ['Sol Ring']);
});

// ---------- names from the page ----------

test('tile text loses its count: card lists, core list and cut/add', () => {
  assert.equal(nameFromTileText('2× Sol Ring'), 'Sol Ring');          // breakdown card lists ("2× ")
  assert.equal(nameFromTileText('2 × Sol Ring'), 'Sol Ring');         // cut/add ("2 × ")
  assert.equal(nameFromTileText('2x Sol Ring'), 'Sol Ring');
  assert.equal(nameFromTileText('12 Mountain'), 'Mountain');          // Build the core ("12 Mountain")
  assert.equal(nameFromTileText('Sol Ring'), 'Sol Ring');
  assert.equal(nameFromTileText('Swiftfoot Boots (extra copy)'), 'Swiftfoot Boots');
  assert.equal(nameFromTileText('1996 World Champion'), '1996 World Champion');   // a name that starts with a number
  assert.equal(nameFromTileText('  Fire // Ice  '), 'Fire // Ice');
});

test('the commander heading gives each partner its own name; a web-address fallback gives none', () => {
  assert.deepEqual(commanderNames('Dáin of the Ancient Halls'), ['Dáin of the Ancient Halls']);
  assert.deepEqual(commanderNames('Tymna the Weaver + Thrasios, Triton Hero'), ['Tymna the Weaver', 'Thrasios, Triton Hero']);
  assert.deepEqual(commanderNames('tymna-the-weaver-thrasios-triton-hero'), []);
  assert.deepEqual(commanderNames(''), []);
});

test('"How your cards link" short names find their full loved card; unknown or doubled short names find none', () => {
  const loved = ['Kenrith, the Returned King', 'Fire // Ice', 'Sol Ring'];
  assert.equal(fullFromShort('Kenrith', loved, shortName), 'Kenrith, the Returned King');
  assert.equal(fullFromShort('Fire', loved, shortName), 'Fire // Ice');
  assert.equal(fullFromShort('Sol Ring', loved, shortName), 'Sol Ring');
  assert.equal(fullFromShort('Gimli', loved, shortName), null);
  assert.equal(fullFromShort('Kenrith', [...loved, 'Kenrith, Reborn'], shortName), null);
});

test('pasted lists in common formats give clean names', () => {
  const text = `Commander
1 Dáin of the Ancient Halls

Deck
1x Sol Ring (CMR) 472 *F*
1 Smothering Tithe
2 Mountain
SB: 1 Skullclamp
// a comment
Sol Ring`;
  const names = namesFromText(text);
  assert.ok(names.includes('Sol Ring'));
  assert.ok(names.includes('Smothering Tithe'));
  assert.ok(names.includes('Skullclamp'));
  assert.ok(names.includes('Dáin of the Ancient Halls'));
  assert.equal(names.filter(n => n === 'Sol Ring').length, 1);
  assert.ok(!names.some(n => /^(commander|deck)$/i.test(n)));
});

// ---------- art versions from real store titles ----------

const L = (name, set = '', finish = '') => ({ name, set, finish });
const STYLE_CASES = [
  // Thai stores
  [L('Lightning Bolt (Borderless)', 'Avatar: The Last Airbender: Eternal-Legal', 'Near Mint'), 'Borderless'],                // 1st Pick
  [L('Lightning Bolt', 'Strixhaven Mystical Archive', 'Near Mint'), 'Mystical Archive'],                                       // 1st Pick
  [L('Lightning Bolt (Showcase)', "Commander Legends: Battle for Baldur's Gate", 'Near Mint'), 'Showcase'],                     // Power9
  [L('Sol Ring (1604) (Rainbow Foil)', 'Secret Lair Drop Series', 'Near Mint Foil'), 'Secret Lair'],                          // Big Bear
  [L('Lightning Bolt (Borderless)', 'Double Masters 2022', 'NM'), 'Borderless'],                                               // Nox
  [L('Lightning Bolt (042)', 'SLD', 'Non-Foil - NM'), 'Secret Lair'],                                                          // Yannick (set code)
  [L('Lightning Bolt', 'STA', 'Non-Foil - NM'), 'Mystical Archive'],                                                           // Yannick
  [L('Smothering Tithe (0067 - Anime)', 'Wilds Of Eldraine Enchanting Tales', 'Non-foil'), 'Anime'],                          // Sabai
  [L('Lightning Bolt (0040 - Thrum of the Vestige)', 'Final Fantasy Through The Ages', 'Foil'), 'Thrum of the Vestige'],     // Sabai
  [L('Lightning Bolt (MagicFest 2019 Non-Foil)', 'Promotional', 'Non-foil'), 'Promo'],                                        // Sabai
  [L('Gimli of the Glittering Caves (Extended Art)', 'LTC', 'Foil'), 'Extended Art'],                                         // Sabai
  [L('Lightning Bolt', 'PLST', 'NM'), null],                                                                                   // LeveLmax
  // Australian stores
  [L('Lightning Bolt', '32/317 (Avatar: The Last Airbender: Eternal-Legal) - Borderless Foil', 'NM'), 'Borderless'],           // Good Games
  [L('Smothering Tithe', '473/451 (Commander Masters) - Etched Foil', 'NM'), 'Etched'],                                       // Good Games
  [L('Swords to Plowshares', '54 (Special Guests) - Borderless', 'NM'), 'Special Guests'],                                     // Good Games
  [L('Lightning Bolt', '1 (MagicFest Cards)', 'NM'), 'Promo'],                                                                 // Good Games
  [L('Swords to Plowshares', '10 (Strixhaven: Mystical Archive) - JP Alternate Art', 'NM'), 'Mystical Archive'],               // Good Games
  [L('Lightning Bolt', '(Borderless) 361 Uncommon Double Masters 2022', ''), 'Borderless'],                                    // Raptor
  [L('Swords to Plowshares', '(Retro Frame) 275 Uncommon Foil Dominaria Remastered', ''), 'Retro Frame'],                      // Raptor
  [L('Sol Ring', '(Elemental Frame)', 'Nonfoil'), 'Elemental frame'],                                                          // Playmantis
  [L('Sol Ring', 'Commander 2015 #268', 'Nonfoil'), null],                                                                     // Playmantis (needs Scryfall)
  [L('Sol Ring', '7 Rare Foil Commander Collection: Black', ''), null],                                                        // Raptor, regular
  [L('Lightning Bolt', 'Double Masters 2022', 'Near Mint'), null],
  [L('Sol Ring (Surge Foil)', 'Star Trek Commander', 'Foil'), null],                                                           // a foil, not an art
];

test('art versions are read from every store\'s own titles', () => {
  for (const [l, want] of STYLE_CASES) assert.equal(artStyle(l), want, JSON.stringify(l));
});

test('words in the card\'s own name are not art versions', () => {
  assert.equal(artStyle(L('Etched Champion', 'Scars of Mirrodin', 'NM'), 'Etched Champion'), null);
  assert.equal(artStyle(L('Etched Champion (Borderless)', 'Double Masters', 'NM'), 'Etched Champion'), 'Borderless');
  assert.equal(artStyle(L("Judge's Familiar", 'Guilds of Ravnica', 'NM'), "Judge's Familiar"), null);
  const p = pickCopies({ card: { name: 'Etched Champion' }, stores: [store('a', 'A', [listing('Etched Champion', 'Scars of Mirrodin', 'NM', 30)])] });
  assert.equal(p.cheapest.style, null);
  assert.deepEqual(p.alts, []);
});

test('languages are read from the titles; English has none', () => {
  assert.equal(languageOf(L('Lightning Bolt (Japanese)', 'Strixhaven: Mystical Archive', 'Near Mint Foil')), 'Japanese');
  assert.equal(languageOf(L('Swords to Plowshares', '10 (Strixhaven: Mystical Archive) - JP Alternate Art', 'NM')), 'Japanese');
  assert.equal(languageOf(L('Lightning Bolt', 'Double Masters 2022', 'NM')), null);
});

test('condition comes from the finish words, never from set names', () => {
  const cases = [['Near Mint', 'NM'], ['Near Mint Foil', 'NM'], ['Lightly Played', 'LP'], ['LP', 'LP'], ['MP', 'MP'], ['HP', 'HP'],
    ['G', 'MP'], ['EX', 'LP'], ['Non-Foil - NM', 'NM'], ['NM · Foil', 'NM'], ['Nonfoil', null], ['', null], ['Damaged', 'DMG']];
  for (const [finish, want] of cases) assert.equal(conditionOf({ finish, set: 'Magic 2010 (M10)' }), want, finish);
  assert.equal(conditionOf({ finish: '', set: '115 Rare Tales of Middle-earth Commander NM/M' }), 'NM');
});

test('collector number and set are read from each store\'s way of writing them', () => {
  assert.deepEqual(numberAndSet(L('Sol Ring', 'Commander 2015 #268')), { num: '268', set: 'Commander 2015' });
  assert.deepEqual(numberAndSet(L('Smothering Tithe', '693/451 (Commander Masters) - Borderless')), { num: '693', set: 'Commander Masters' });
  assert.deepEqual(numberAndSet(L('Lightning Bolt', '(Borderless) 361 Uncommon Double Masters 2022')), { num: '361', set: 'Double Masters 2022' });
  assert.deepEqual(numberAndSet(L('Lightning Bolt', '117 Foil Uncommon Double Masters 2022')), { num: '117', set: 'Double Masters 2022' });
  assert.deepEqual(numberAndSet(L('Sol Ring (0358)', 'FINAL FANTASY Commander')), { num: '0358', set: 'FINAL FANTASY Commander' });
  assert.equal(numberAndSet(L('Sol Ring', 'Commander Masters')), null);
});

test('Scryfall\'s record names the art version', () => {
  assert.equal(styleFromPrinting({ set: 'cmr', border_color: 'black', frame_effects: ['extendedart'] }), 'Extended Art');
  assert.equal(styleFromPrinting({ set: 'soc', border_color: 'borderless' }), 'Borderless');
  assert.equal(styleFromPrinting({ set: 'sld', border_color: 'black' }), 'Secret Lair');
  assert.equal(styleFromPrinting({ set: 'dmr', frame: '1997', released_at: '2023-02-17' }), 'Retro Frame');
  assert.equal(styleFromPrinting({ set: '3ed', frame: '1993', released_at: '1994-04-01' }), null);   // the original frame of its time
  assert.equal(styleFromPrinting({ set: 'cmm', frame_effects: ['etched'], finishes: ['etched'] }), 'Etched');
  assert.equal(styleFromPrinting({ set: 'c15', border_color: 'black', frame: '2015' }), null);
  assert.equal(styleFromPrinting({ set: 'unf', full_art: true, type_line: 'Basic Land — Forest' }), null);
});

test('Playmantis copies (bare card name) get their art from Scryfall\'s printings', () => {
  const base = 'https://playmantis.com.au';
  const [listing] = parseAuProduct(PLAYMANTIS_PRODUCT, base, 'Gimli of the Glittering Caves');
  assert.equal(artStyle(listing), null);   // the store says nothing
  const printings = [
    slimPrinting({ set: 'ltc', set_name: 'Tales of Middle-earth Commander', collector_number: '115', border_color: 'black', frame: '2015' }),
    slimPrinting({ set: 'ltc', set_name: 'Tales of Middle-earth Commander', collector_number: '412', border_color: 'black', frame: '2015', frame_effects: ['extendedart'] }),
  ];
  // As the finder fills it in from the Scryfall id tag: "Set name #number".
  const extended = { ...listing, set: 'Tales of Middle-earth Commander #412' };
  const regular = { ...listing, set: 'Tales of Middle-earth Commander #115' };
  assert.equal(printingFor(extended, printings)?.style, 'Extended Art');
  assert.equal(describeListing(extended, printings, 'Gimli of the Glittering Caves').style, 'Extended Art');
  assert.equal(describeListing(regular, printings, 'Gimli of the Glittering Caves').style, null);
  assert.equal(describeListing(regular, printings, 'Gimli of the Glittering Caves').known, true);
  // When Scryfall could not name the set, the copy says nothing at all: marked as not read.
  assert.equal(describeListing(listing, [], 'Gimli of the Glittering Caves').known, false);
  // Good Games "Strixhaven: Mystical Archives" matches Scryfall's "Strixhaven Mystical Archive".
  const sta = [{ set: 'sta', set_name: 'Strixhaven Mystical Archive', cn: '10', style: 'Mystical Archive' }];
  assert.equal(printingFor(L('Swords to Plowshares', '10/63 (Strixhaven: Mystical Archives) - Foil'), sta)?.style, 'Mystical Archive');
});

// ---------- cheapest copy and alt arts ----------

const store = (id, name, listings, extra = {}) => ({ id, name, site: `${id}.test`, ok: true, searchUrl: `https://${id}.test/search`, listings, ...extra });
const listing = (name, set, finish, price, inStock = true, url = 'https://x.test/p') => ({ name, set, finish, price, qty: null, inStock, url });

const FIND = {
  card: { name: 'Lightning Bolt' }, region: 'th',
  stores: [
    store('firstpick', '1st Pick', [
      listing('Lightning Bolt (Japanese)', 'Strixhaven: Mystical Archive', 'Near Mint Foil', 20),     // cheapest of all, but Japanese
      listing('Lightning Bolt', 'Commander Legends: Battle for Baldur\'s Gate', 'Near Mint', 70),
      listing('Lightning Bolt (Borderless)', 'Avatar: The Last Airbender: Eternal-Legal', 'Near Mint', 140),
      listing('Lightning Bolt', 'Magic 2010', 'Near Mint', 10, false),                                   // sold out
    ]),
    store('power9', 'Power9', [
      listing('Lightning Bolt (Showcase)', 'Commander Legends: Battle for Baldur\'s Gate', 'Near Mint', 60),
      listing('Lightning Bolt (Borderless)', 'Double Masters 2022', 'Near Mint', 120),
    ]),
    store('nox', 'Nox TCG', [listing('Lightning Bolt', 'Magic 2010 (M10)', 'G', 45)]),
    store('sabai', 'Sabai Cards', [], { ok: false, error: 'Timed out' }),
    { id: 'mtgmate', name: 'MTG Mate', linkOnly: true, ok: true, searchUrl: 'https://mtgmate.test/s', listings: [] },
  ],
  online: { usd: { price: 1.2, set: 'Double Masters 2022', url: 'https://tcg.test/1' }, usdToThb: 34, usdToAud: 1.5 },
};

test('cheapest copy: in stock, English, lowest price at any store, any art', () => {
  const p = pickCopies(FIND);
  assert.equal(p.cheapest.store, 'Nox TCG');
  assert.equal(p.cheapest.price, 45);
  assert.equal(p.cheapest.cond, 'MP');
  // The cheapest is a played copy, so the cheapest in good condition shows too.
  assert.equal(p.cheapestGood.store, 'Power9');
  assert.equal(p.cheapestGood.price, 60);
  assert.equal(p.cheapestGood.style, 'Showcase');
});

test('alt arts: the cheapest copy of each version, cheapest first, never repeating the copies above', () => {
  const p = pickCopies(FIND);
  assert.deepEqual(p.alts.map(a => [a.label, a.store, a.price]), [
    ['Japanese · Mystical Archive', '1st Pick', 20],
    ['Borderless', 'Power9', 120],
  ]);
  assert.ok(!p.alts.some(a => a.label === 'Showcase'));   // already shown as the cheapest in good condition
});

test('sold-out copies, failed stores and link-only stores are never priced', () => {
  const p = pickCopies(FIND);
  assert.ok(![p.cheapest, p.cheapestGood, ...p.alts].some(x => x.price === 10));
  assert.deepEqual(p.failed, ['Sabai Cards']);
  assert.deepEqual(p.linkOnly, [{ name: 'MTG Mate', url: 'https://mtgmate.test/s' }]);
  assert.equal(p.checked, 3);
});

test('nothing in stock: no cheapest copy, the online price to compare', () => {
  const none = { ...FIND, stores: [store('nox', 'Nox TCG', [listing('Lightning Bolt', 'M10', 'NM', 40, false)])] };
  const p = pickCopies(none);
  assert.equal(p.cheapest, null);
  assert.deepEqual(p.alts, []);
  assert.deepEqual(onlineEstimate(none), { usd: 1.2, set: 'Double Masters 2022', url: 'https://tcg.test/1', local: 41 });
  assert.equal(onlineEstimate({ ...none, region: 'au' }).local, 1.8);
});

test('a version already shown as the cheapest copy is not repeated as an alt art', () => {
  const f = { card: { name: 'Dáin of the Ancient Halls' }, stores: [
    store('bigbear', 'Big Bear Cards', [listing('Dain of the Ancient Halls (Extended Art)', 'The Hobbit: Eternal-Legal', 'Near Mint', 1110)]),
    store('firstpick', '1st Pick', [listing('Dain of the Ancient Halls (Extended Art)', 'The Hobbit: Eternal-Legal', 'Near Mint', 1180)]),
  ] };
  const p = pickCopies(f);
  assert.equal(p.cheapest.style, 'Extended Art');
  assert.deepEqual(p.alts, []);
  // ...but when the cheapest is a played copy, a good one of the same version still shows.
  const played = { card: f.card, stores: [store('a', 'A', [listing('Dain of the Ancient Halls (Extended Art)', 'X', 'HP', 500), listing('Dain of the Ancient Halls (Extended Art)', 'X', 'NM', 900), listing('Dain of the Ancient Halls (Borderless)', 'X', 'NM', 1000)])] };
  const q = pickCopies(played);
  assert.equal(q.cheapestGood.price, 900);
  assert.deepEqual(q.alts.map(a => a.label), ['Borderless']);
});

test('more than six alt-art versions: six shown, the rest counted', () => {
  const styles = ['Borderless', 'Showcase', 'Extended Art', 'Retro Frame', 'Etched', 'Full Art', 'Anime', 'Textured'];
  const f = { card: { name: 'X Card' }, stores: [store('a', 'A', styles.map((s, i) => listing(`X Card (${s})`, 'Set', 'NM', 100 + i)).concat([listing('X Card', 'Set', 'NM', 5)]))] };
  const p = pickCopies(f);
  assert.equal(p.alts.length, 6);
  assert.equal(p.moreAlts, 2);
  assert.equal(p.cheapest.price, 5);
});

test('the total adds the cheapest copy of each card that has one', () => {
  assert.deepEqual(totalOf([{ cheapest: { price: 45 } }, { cheapest: null }, { cheapest: { price: 7.5 } }]), { sum: 52.5, priced: 2 });
});

test('answers are kept on the device for 30 minutes per region', () => {
  const now = 1_000_000_000;
  let prices = readPrices(memStorage());
  prices = storePrice(prices, 'th', 'Sol Ring', { picks: { cheapest: null } }, now);
  assert.ok(cachedPrice(prices, 'th', 'sol ring', now + 1000));
  assert.equal(cachedPrice(prices, 'au', 'Sol Ring', now + 1000), null);
  assert.equal(cachedPrice(prices, 'th', 'Sol Ring', now + PRICE_TTL_MS + 1), null);
  assert.ok(wishKey('Sol Ring') in prices.at.th);
});

test('pastes from other sites: bullets and TappedOut tags come off the names', () => {
  assert.deepEqual(namesFromText('- Sol Ring\n• Lightning Bolt\n* Skullclamp'), ['Sol Ring', 'Lightning Bolt', 'Skullclamp']);
  assert.deepEqual(namesFromText('1x Swords to Plowshares *2X2* *f*\n1x Sol Ring *CMR*'), ['Swords to Plowshares', 'Sol Ring']);
  assert.equal(tidyPaste('1x Sol Ring *f*'), '1x Sol Ring');
});

test('one line with commas is split into cards, keeping names that hold a comma', () => {
  assert.deepEqual(commaPieces('Cloud, Midgar Mercenary'), ['Cloud', 'Midgar Mercenary']);   // joined back below when Scryfall knows it
  assert.equal(commaPieces('Sol Ring\nLightning Bolt, Shock'), null);  // more than one line: one card per line
  const pieces = commaPieces('Sol Ring, Cloud, Midgar Mercenary, Lightning Bolt');
  assert.deepEqual(pieces, ['Sol Ring', 'Cloud', 'Midgar Mercenary', 'Lightning Bolt']);
  const known = (n) => ['sol ring', 'cloud, midgar mercenary', 'lightning bolt'].includes(n.toLowerCase());
  assert.deepEqual(splitCommaList(pieces, known), ['Sol Ring', 'Cloud, Midgar Mercenary', 'Lightning Bolt']);
  assert.deepEqual(commaPieces('Sol Ring; Lightning Bolt'), ['Sol Ring', 'Lightning Bolt']);
});

test('the language can come from the link alone (Yannick)', () => {
  const l = { name: 'Lightning Bolt (042)', set: 'STA', finish: 'Non-foil', url: 'https://www.yannickthegathering.com/products/lightning-bolt-42-sta-french' };
  assert.equal(languageOf(l, 'Lightning Bolt'), 'French');
  assert.equal(languageOf({ ...l, url: 'https://www.yannickthegathering.com/products/lightning-bolt-42-sta' }, 'Lightning Bolt'), null);
});

test('copies that are not the playable card never show', () => {
  for (const [name, set] of [['Sol Ring (Oversized)', 'Commander 2015 Oversized'], ['Sol Ring', 'Art Series: Commander Legends'],
    ['Lightning Bolt', "Collectors' Edition"], ['Lightning Bolt', 'World Championship Decks 1997'], ['Swords to Plowshares (Gold Border)', 'WC97']]) {
    assert.ok(notPlayable({ name, set }, name.split(' (')[0]), `${name} · ${set}`);
  }
  assert.ok(!notPlayable({ name: 'Sol Ring', set: 'Commander Masters' }, 'Sol Ring'));
  assert.ok(!notPlayable({ name: 'Tokens for Days' }, 'Tokens for Days'));   // the card's own name is left out
  const f = { card: { name: 'Sol Ring' }, stores: [{ id: 'a', name: 'A', ok: true, listings: [
    { name: 'Sol Ring (Oversized)', set: 'Commander 2015 Oversized', finish: 'NM', price: 20, inStock: true, url: 'https://a/1' },
    { name: 'Sol Ring', set: 'Commander Masters', finish: 'NM', price: 45, inStock: true, url: 'https://a/2' }] }] };
  const p = pickCopies(f);
  assert.equal(p.cheapest.price, 45);
  assert.equal(p.alts.length, 0);
});

test('plain frame words are not alt arts; series and ink versions are', () => {
  for (const t of ['Regular frame', 'Normal Frame', 'Black frame']) assert.equal(artStyle({ name: `Sol Ring (${t})` }, 'Sol Ring'), null, t);
  assert.equal(artStyle({ name: 'Sol Ring (Neon Ink)' }, 'Sol Ring'), 'Neon Ink');
  assert.equal(artStyle({ name: 'Sol Ring (Stained Glass)' }, 'Sol Ring'), 'Stained Glass');
  assert.equal(artStyle({ name: 'Mysterious Egg (Godzilla Series)' }, 'Mysterious Egg'), 'Godzilla Series');
});

test('a card whose name holds a language word is not read as that language (Phyrexian Arena)', () => {
  const l = (name, url) => ({ name, set: 'Commander Masters', finish: 'NM', url });
  assert.equal(languageOf(l('Phyrexian Arena', 'https://www.goodgames.com.au/products/phyrexian-arena-cmm'), 'Phyrexian Arena'), null);
  assert.equal(languageOf(l('Phyrexian Altar', 'https://1stpickhs.com/product/phyrexian-altar-2xm-nm'), 'Phyrexian Altar'), null);
  assert.equal(languageOf(l('Phyrexian Arena', 'https://x.test/products/phyrexian-arena-one-phyrexian'), 'Phyrexian Arena'), 'Phyrexian');
  assert.equal(languageOf(l('Phyrexian Arena (Japanese)', 'https://x.test/p/1'), 'Phyrexian Arena'), 'Japanese');
  const f = { card: { name: 'Phyrexian Arena' }, stores: [{ id: 'a', name: 'A', ok: true, listings: [
    { name: 'Phyrexian Arena', set: 'Commander Masters', finish: 'NM', price: 7.2, inStock: true, url: 'https://a.test/products/phyrexian-arena-cmm' }] }] };
  assert.equal(pickCopies(f).cheapest?.price, 7.2);
});

test('pastes with prices, tabs and a dash with no space', () => {
  assert.deepEqual(namesFromText('-Sol Ring\nSkullclamp\t฿60\n1\tLightning Bolt\n1x\tArcane Signet\t$0.50\nSwords to Plowshares  $1.50'),
    ['Sol Ring', 'Skullclamp', 'Lightning Bolt', 'Arcane Signet', 'Swords to Plowshares']);
  assert.deepEqual(commaPieces('Sol Ring, Skullclamp'), ['Sol Ring', 'Skullclamp']);
  const known = (n) => n.toLowerCase() === 'cloud, midgar mercenary';
  assert.deepEqual(splitCommaList(commaPieces('Cloud, Midgar Mercenary'), known), ['Cloud, Midgar Mercenary']);
  assert.deepEqual(splitCommaList(commaPieces('Sol Ring, Skullclamp'), known), ['Sol Ring', 'Skullclamp']);
});

test('"Alternate Art Card" and "Full Art Card" are playable copies; an Art Series card is not', () => {
  assert.ok(!notPlayable({ name: 'Sol Ring (Alternate Art Card)', set: 'Commander Masters' }, 'Sol Ring'));
  assert.ok(!notPlayable({ name: 'Plains (Full Art Card)', set: 'Unfinity' }, 'Plains'));
  assert.ok(notPlayable({ name: 'Sol Ring (Art Card)', set: 'Commander Masters Art Series' }, 'Sol Ring'));
  assert.ok(notPlayable({ name: 'Sol Ring', set: 'Art Card' }, 'Sol Ring'));
});

test('a deck-list line for a card with a comma stays one card (Krenko, Mob Boss)', () => {
  for (const line of ['1 Krenko, Mob Boss', 'Krenko, Mob Boss (DDT) 52', '1x Krenko, Mob Boss (DDT) 52 *F*', '1 Cloud, Midgar Mercenary']) {
    assert.equal(commaPieces(line), null, line);
    assert.equal(namesFromText(line).length, 1, line);
  }
  assert.deepEqual(namesFromText('1x Krenko, Mob Boss (DDT) 52 *F*'), ['Krenko, Mob Boss']);
  assert.deepEqual(commaPieces('Sol Ring, Skullclamp, Arcane Signet'), ['Sol Ring', 'Skullclamp', 'Arcane Signet']);
});

test('one line of names with counts is a list, comma names joined back', () => {
  assert.deepEqual(commaPieces('1 Sol Ring, 1 Arcane Signet'), ['Sol Ring', 'Arcane Signet']);
  assert.deepEqual(commaPieces('4 Lightning Bolt, 4 Counterspell'), ['Lightning Bolt', 'Counterspell']);
  const pieces = commaPieces('1 Krenko, Mob Boss, 1 Sol Ring');
  assert.deepEqual(pieces, ['Krenko', 'Mob Boss', 'Sol Ring']);
  assert.deepEqual(splitCommaList(pieces, (n) => n === 'Krenko, Mob Boss'), ['Krenko, Mob Boss', 'Sol Ring']);
  assert.equal(commaPieces('1 Krenko, Mob Boss'), null);
});
