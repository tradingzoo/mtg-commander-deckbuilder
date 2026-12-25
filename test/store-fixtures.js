// Store page shapes, trimmed from the real pages on 2026-11-16 (search "gimli").
// Prices and stock are what those pages showed then.

export const GIMLI = {
  object: 'card', name: 'Gimli of the Glittering Caves', type_line: 'Legendary Creature — Dwarf Warrior',
  scryfall_uri: 'https://scryfall.com/card/ltc/115/gimli-of-the-glittering-caves',
  image_uris: { normal: 'https://cards.scryfall.io/normal/front/c/f/cf8443b5.jpg' },
  prices: { usd: '1.10', usd_foil: null, eur: '0.95' },
  purchase_uris: { tcgplayer: 'https://www.tcgplayer.com/product/1', cardmarket: 'https://www.cardmarket.com/x' },
};

export const GIMLI_PRINTS = [
  { ...GIMLI, set_name: 'Tales of Middle-earth Commander', prices: { usd: '1.10', eur: '0.95' } },
  { ...GIMLI, set_name: 'Tales of Middle-earth Commander Extended Art', prices: { usd: '2.40', eur: null },
    purchase_uris: { tcgplayer: 'https://www.tcgplayer.com/product/2' } },
  { ...GIMLI, set_name: 'Promo', prices: { usd: null, eur: null } },
];

// 1st Pick: Shopify predictive search. Product titles are "Name [Set]", one product per printing.
export const FIRSTPICK_SUGGEST = {
  resources: { results: { products: [
    { available: true, handle: 'gimli-of-the-glittering-caves-the-lord-of-the-rings-tales-of-middle-earth-commander',
      title: 'Gimli of the Glittering Caves [The Lord of the Rings: Tales of Middle-Earth Commander]', price: '45.00',
      url: '/products/gimli-of-the-glittering-caves-the-lord-of-the-rings-tales-of-middle-earth-commander?_pos=1&_psq=gimli' },
    { available: true, handle: 'gimlis-axe-the-lord-of-the-rings-tales-of-middle-earth',
      title: "Gimli's Axe [The Lord of the Rings: Tales of Middle-Earth]", price: '6.50', url: '/products/gimlis-axe-the-lord-of-the-rings-tales-of-middle-earth?_pos=2' },
    { available: true, handle: 'gimli-mournful-avenger-the-lord-of-the-rings-tales-of-middle-earth',
      title: 'Gimli, Mournful Avenger [The Lord of the Rings: Tales of Middle-Earth]', price: '9.75', url: '/products/gimli-mournful-avenger?_pos=3' },
  ] } },
};

// Product .js: price is in satang. Each condition is a variant.
export const FIRSTPICK_PRODUCT = {
  title: 'Gimli of the Glittering Caves [The Lord of the Rings: Tales of Middle-Earth Commander]',
  handle: 'gimli-of-the-glittering-caves-the-lord-of-the-rings-tales-of-middle-earth-commander',
  url: '/products/gimli-of-the-glittering-caves-the-lord-of-the-rings-tales-of-middle-earth-commander',
  variants: [
    { title: 'Near Mint', available: true, price: 4500 },
    { title: 'Lightly Played', available: true, price: 4000 },
    { title: 'Moderately Played', available: false, price: 3800 },
    { title: 'Near Mint Foil', available: false, price: 9000 },
  ],
};

// Yannick: server-rendered search page. Only in-stock products get a card.
const yArticle = (slug, name, price, qtyTitle, options, label = 'in', labelText = 'In stock') => `<article class="row-product"><a class="row-image" href="/products/${slug}" tabindex="-1"><img src="https://x/i.jpg?w=1"></a><div class="product-card-body"><p class="row-name"><a href="/products/${slug}">${name}</a></p><div class="product-card-bottom"><div class="product-card-meta-row"><p class="row-meta">MTG Single</p><span class="stock-dots" role="img" title="${qtyTitle}"><span class="stock-dot stock-dot--green"></span></span></div><p class="product-stock-label product-stock-label--${label}">${labelText}</p><div class="product-inline-buy"><p class="product-card-price"><span class="product-card-price-amount" aria-hidden="true"><span class="product-card-price-currency">฿</span><span>${price}</span><span class="product-card-price-decimals">.<!-- -->00</span></span></p>${options.length > 1 ? `<label class="product-variant-control"><select class="product-variant-select">${options.map(o => `<option value="1">${o}</option>`).join('')}</select></label>` : `<p class="product-variant-current">${options[0]}</p>`}</div></div></div></article>`;

export const YANNICK_HTML = `<!DOCTYPE html><html><body><main>
${yArticle('gimli-of-the-glittering-caves-115-ltc', 'Gimli of the Glittering Caves (115) (LTC)', '1,250', 'Low stock (1-2) — Total qty: 2', ['Non-Foil - NM'], 'low', 'Only 2 left')}
${yArticle('gimlis-fury-131-ltr', 'Gimli&#x27;s Fury (131) (LTR)', '15', 'High stock (7+) — Total qty: 10+', ['Non-Foil - NM', 'Foil - NM'])}
${yArticle('gimli-of-the-glittering-caves-115-ltc-jp', 'Gimli of the Glittering Caves (115) (LTC) Japanese', '30', 'Total qty: 1', ['Non-Foil - NM'])}
</main></body></html>`;

export const YANNICK_SOLD_OUT_HTML = `<main><article class="row-product"><a class="row-image" href="#"></a><p class="row-name">Nothing in stock for this search.</p><p class="row-meta">We know <!-- -->3<!-- --> matching product<!-- -->s<!-- --> that <!-- -->are<!-- --> currently out of stock —<!-- --> <a href="/search">view them</a> and add to your wishlist to be first in line.</p></article></main>`;

// Sabai: Laravel + Inertia, page JSON HTML-escaped in a data-page attribute. Price is whole baht.
const sabaiPage = {
  component: 'Products',
  props: { filters: { search: 'Gimli of the Glittering Caves' }, datas: { total: 3, data: [
    { id: 179789, original_name: 'Gimli of the Glittering Caves', name: 'Gimli of the Glittering Caves (Extended Art)',
      expansion: 'The Lord of the Rings: Tales of Middle-earth Commander Decks Variants', variation: 'regular', quantity: 1, price: 720, status: 1 },
    { id: 179790, original_name: 'Gimli of the Glittering Caves', name: 'Gimli of the Glittering Caves',
      expansion: 'The Lord of the Rings: Tales of Middle-earth Commander Decks', variation: 'regular', quantity: 0, price: 60, status: 1 },
    { id: 96031, original_name: "Gimli's Reckless Might", name: "Gimli's Reckless Might", expansion: 'LTR', variation: 'foil', quantity: 4, price: 25, status: 1 },
  ] } },
};
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#039;');
export const SABAI_HTML = `<!DOCTYPE html><html><body><div id="app" data-page="${attr(JSON.stringify(sabaiPage))}"></div></body></html>`;

export const FX = { result: 'success', rates: { USD: 1, THB: 32.5, AUD: 1.5, EUR: 0.86 } };

// Power9: same Shopify setup as 1st Pick. On 2026-11-16 every Gimli printing was sold out.
export const POWER9_SUGGEST = {
  resources: { results: { products: [
    { available: false, handle: 'gimli-of-the-glittering-caves-the-lord-of-the-rings-tales-of-middle-earth-commander',
      title: 'Gimli of the Glittering Caves [The Lord of the Rings: Tales of Middle-Earth Commander]', price: '52.00',
      url: '/products/gimli-of-the-glittering-caves-the-lord-of-the-rings-tales-of-middle-earth-commander?_pos=1' },
    { available: false, handle: 'glittering-caves-of-aglarond-gemstone-caverns-serialized',
      title: 'Glittering Caves of Aglarond - Gemstone Caverns (Borderless) (Serialized) [LTC]', price: '329049.00', url: '/products/glittering-caves-of-aglarond?_pos=4' },
  ] } },
};
export const POWER9_PRODUCT = {
  ...FIRSTPICK_PRODUCT,
  variants: [
    { title: 'Near Mint', available: false, price: 7400 },
    { title: 'Lightly Played', available: false, price: 7000 },
  ],
};

// LeveLmax TCG (tomorrowlion.com): Next.js search page, shape seen for "sol ring" on 2026-11-16.
const lmCard = (id, name, cond, set, price, foil) => `<div class="group"><a class="block rounded-[5%]" href="/card/${id}"><div class="relative"><div class="card-frame relative"><img src="https://x/y.jpg" alt=""/></div>${foil ? '<span class="absolute left-2 top-2">Foil</span>' : ''}<button class="absolute bottom-2"><svg width="16"><path d="M1"></path></svg></button></div></a><div class="mt-2 px-0.5"><div class="flex items-start"><a class="min-w-0 flex-1" href="/card/${id}"><h3 class="line-clamp-2 text-sm" title="${name}">${name}</h3></a><span class="inline-flex items-center" aria-label="R"><img src="/mana/R.svg" alt="R"/></span></div><div class="mt-1 flex"><span class="truncate text-xs" title="${cond} · ${set}">${cond}<!-- --> · <!-- -->${set}</span><span class="tnum shrink-0">฿ ${price}</span></div></div></div>`;
export const LEVELMAX_HTML = `<!DOCTYPE html><html><body><main><p>2<!-- --> ใบ สำหรับ “gimli”</p><div class="grid grid-cols-2">
${lmCard('a0dd17da-9773-4a17-9aa7-4cd8958e1ef8', 'Gimli of the Glittering Caves', 'NM', 'LTC', '1,180', true)}
${lmCard('7e47212d-0000-4000-8000-000000000001', 'Gimli&#x27;s Axe', 'NM', 'LTR', '12', false)}
${lmCard('ffdf9d2a-0000-4000-8000-000000000002', 'Gimli of the Glittering Caves', 'LP', 'LTC', '390', false)}
</div></main></body></html>`;

// Nox TCG: JSON API, shape seen for "Counterspell" on 2026-11-16 (with in_stock=true).
export const NOX_SINGLES = { count: 2, next: null, previous: null, results: [
  { id: 179001, name: 'Gimli of the Glittering Caves', clean_name: 'Gimli of the Glittering Caves', is_sealed: false, is_foil: false,
    set: { id: 9, name: 'The Lord of the Rings: Tales of Middle-earth Commander', abbreviation: 'LTC' }, market_price_thb: 420,
    stock: [{ id: 1, condition: 'EX', quantity: 2, price_thb: 380 }, { id: 2, condition: 'NM', quantity: 1, price_thb: 420 }] },
  { id: 179002, name: "Gimli's Axe", clean_name: "Gimli's Axe", is_foil: false, set: { name: 'LTR' },
    stock: [{ id: 3, condition: 'NM', quantity: 5, price_thb: 10 }] },
] };
export const NOX_FOILS = { count: 0, next: null, previous: null, results: [] };

// ---------- Brisbane / Queensland stores (Shopify, prices in Australian dollars) ----------
// Shapes from 2026-12-03. Good Games: "Name NUM (Set)  - Finish" titles, conditions as variants, prices in cents.
export const GOODGAMES_SUGGEST = { resources: { results: { products: [
  { title: 'Gimli of the Glittering Caves 115 (Commander: The Lord of the Rings: Tales of Middle-earth)', handle: 'gimli-of-the-glittering-caves-115-commander-the-lord-of-the-rings-tales-of-middle-earth',
    url: '/products/gimli-of-the-glittering-caves-115-commander-the-lord-of-the-rings-tales-of-middle-earth?_pos=1', available: true, type: 'Magic: The Gathering TCG' },
  { title: 'Iello Twist Gimli of the Glittering Caves - 500 piece Puzzle', handle: 'gimli-puzzle', url: '/products/gimli-puzzle', available: true, type: 'Puzzles' },
  { title: "Gimli's Axe 130 (The Lord of the Rings)", handle: 'gimlis-axe-130', url: '/products/gimlis-axe-130', available: true, type: 'Magic: The Gathering TCG' },
] } } };
export const GOODGAMES_PRODUCT = {
  title: 'Gimli of the Glittering Caves 115 (Commander: The Lord of the Rings: Tales of Middle-earth)',
  handle: 'gimli-of-the-glittering-caves-115-commander-the-lord-of-the-rings-tales-of-middle-earth',
  url: '/products/gimli-of-the-glittering-caves-115-commander-the-lord-of-the-rings-tales-of-middle-earth',
  type: 'Magic: The Gathering TCG', vendor: 'Online', tags: ['Inventory Type: SINGLES', 'Magic: The Gathering', 'Card Type: Sorcery'],
  variants: [{ title: 'NM', price: 250, available: true }, { title: 'LP', price: 200, available: true }, { title: 'MP', price: 150, available: false }],
};
// Raptor Games: the quick search misses it; the full search page links it. Title runs on: "Name NUM Rarity Set NM/M".
export const RAPTOR_SEARCH_HTML = `<div class="grid">
  <a href="/products/raptor-games-gift-card">Gift card</a>
  <a href="/collections/magic-the-gathering/products/gimli-of-the-glittering-caves-115-rare-tales-of-middle-earth-commander-nmm-1">Gimli</a>
  <a href="/products/gimli-mournful-avenger-2-rare-nmm">Gimli, Mournful Avenger</a>
</div>`;
export const RAPTOR_PRODUCT = { title: 'Gimli of the Glittering Caves 115 Rare Tales of Middle-earth Commander NM/M',
  handle: 'gimli-of-the-glittering-caves-115-rare-tales-of-middle-earth-commander-nmm-1', url: '/products/gimli-of-the-glittering-caves-115-rare-tales-of-middle-earth-commander-nmm-1',
  type: 'TCG Singles', vendor: 'Wizards Of The Coast', tags: ['Card Uploader', 'MTG Singles'], variants: [{ title: 'Default Title', price: 300, available: true }] };
// Playmantis: every printing titled just the card name; the Scryfall id is a tag.
export const PLAYMANTIS_PRODUCT = { title: 'Gimli of the Glittering Caves', handle: 'gimli-of-the-glittering-caves-115', url: '/products/gimli-of-the-glittering-caves-115',
  type: 'Single Card', vendor: 'Wizards of the Coast', tags: ['880ffa23-ed71-4f39-aa66-0953a1f20fe9', 'Buylist'],
  variants: [{ title: 'Nonfoil', price: 280, available: true }, { title: 'Foil', price: 900, available: false }] };
// Wonderland Games: Final Fantasy TCG cards share the shelf.
export const WONDERLAND_SUGGEST = { resources: { results: { products: [
  { title: 'Gimli of the Glittering Caves 3-001H (Opus III)', handle: 'gimli-ff-opus-3', url: '/products/gimli-ff-opus-3', available: true, type: 'Final Fantasy TCG' },
] } } };
export const WONDERLAND_FF_PRODUCT = { title: 'Gimli of the Glittering Caves 3-001H (Opus III)', handle: 'gimli-ff-opus-3', url: '/products/gimli-ff-opus-3',
  type: 'Final Fantasy TCG', vendor: 'Wonderland Games', tags: ['Location: Gold Coast'], variants: [{ title: 'NM', price: 50, available: true }] };

// Power9's own shop app (since Dec 2026): GET /api/stock?grouped=true&withPrices=true&search=… — the shape seen for
// "Sol Ring" on 25 Dec 2026, trimmed. Only stock on the shelf is listed. Gimli's Axe shows the name check at work.
const p9item = (o) => ({ _id: o.id, id: o.id, gameId: 'mtg', productType: 'single', sku: `${o.setCode}-${o.collectorNumber}`, scryfallId: o.scryfallId,
  setCode: o.setCode, cardName: o.cardName, variant: '', set: o.setName, setName: o.setName, collectorNumber: o.collectorNumber, condition: 'NM',
  foil: !!o.foil, totalAvailable: o.qty, availableQty: o.qty, stockIds: [{ id: o.id, availableQty: o.qty, condition: 'NM' }], stockConditions: ['NM'],
  priceUSD: o.priceTHB / 30, priceTHB: o.priceTHB, exchangeRate: 30, prices: { NM: o.priceTHB }, variation: o.variation || '' });
export const POWER9_STOCK_GIMLI = { items: [
  p9item({ id: 'a1', cardName: 'Gimli of the Glittering Caves', setCode: 'LTC', setName: 'Tales of Middle-earth Commander', collectorNumber: '115',
    scryfallId: '880ffa23-ed71-4f39-aa66-0953a1f20fe9', priceTHB: 95, qty: 2 }),
  p9item({ id: 'a2', cardName: 'Gimli of the Glittering Caves', setCode: 'LTC', setName: 'Tales of Middle-earth Commander', collectorNumber: '115',
    scryfallId: '880ffa23-ed71-4f39-aa66-0953a1f20fe9', priceTHB: 240, qty: 1, foil: true, variation: '0115 - Traditional Foil' }),
  p9item({ id: 'a3', cardName: "Gimli's Axe", setCode: 'LTR', setName: 'The Lord of the Rings: Tales of Middle-earth', collectorNumber: '129', priceTHB: 15, qty: 4 }),
], pagination: { page: 1, limit: 100, totalItems: 3, totalPages: 1 } };

// Gameology (gameology.com.au, Shopify, Melbourne): titles carry "(SET-NUMBER) - Set name - Magic The Gathering", foils
// start with "FOIL ", the finish is a "Printing_…" tag. Shapes seen on 25 Dec 2026. Without country=AU the shop
// prices in US dollars for a request from the US (Vercel), so the mock answers like that too.
export const GAMEOLOGY_SUGGEST = { resources: { results: { products: [
  { title: 'Gimli of the Glittering Caves (LTC-115) - Tales of Middle-earth Commander - Magic The Gathering', available: false,
    handle: 'gimli-of-the-glittering-caves-ltc-115-tales-of-middle-earth-commander', url: '/products/gimli-of-the-glittering-caves-ltc-115-tales-of-middle-earth-commander' },
  { title: "Gimli's Axe (LTR-129) - The Lord of the Rings: Tales of Middle-earth - Magic The Gathering", available: true,
    handle: 'gimlis-axe-ltr-129-the-lord-of-the-rings-tales-of-middle-earth', url: '/products/gimlis-axe-ltr-129-the-lord-of-the-rings-tales-of-middle-earth' },
] } } };
// The search page asked for in-stock products only: the foil.
export const GAMEOLOGY_SEARCH_HTML = '<div class="grid"><a href="/products/foil-gimli-of-the-glittering-caves-ltc-115-tales-of-middle-earth-commander">FOIL Gimli</a></div>';
const goProduct = (title, handle, aud, available, printing) => ({ title, handle, url: `/products/${handle}`, type: 'Single Cards', vendor: 'Wizards of the Coast',
  tags: [`Printing_${printing}`, 'Single Card Game: MTG TCG', 'Single Cards'], variants: [{ title: 'Default Title', price: Math.round(aud * 100), available }] });
export const GAMEOLOGY_PRODUCTS = [
  goProduct('Gimli of the Glittering Caves (LTC-115) - Tales of Middle-earth Commander - Magic The Gathering',
    'gimli-of-the-glittering-caves-ltc-115-tales-of-middle-earth-commander', 2.95, false, 'Non-Foil'),
  goProduct('FOIL Gimli of the Glittering Caves (LTC-115) - Tales of Middle-earth Commander - Magic The Gathering',
    'foil-gimli-of-the-glittering-caves-ltc-115-tales-of-middle-earth-commander', 6.95, true, 'Foil'),
];
export const GAMEOLOGY_USD_RATE = 0.74; // what the shop's US-dollar prices were, about, against its own A$
