// Pre-orders on the finder's Sealed and Deals pages: a product whose release date is after today is listed as
// "Pre-order", never counted as in stock, and never shown as a deal. Titles below are the stores' own (6 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleReleaseDate, setReleaseDate, releaseInfo, parseShopifyCollection, localDay } from '../api/_sealed.js';
import { pick, statusText, preorderTag, dayText } from '../public/js/find-sealed.js';

const TODAY = '2026-12-07';
const NAUCTIS = { groups: [{ name: 'Nauctis: The Sunken Realm', publishedOn: '2027-02-05T00:00:00' }, { name: 'Commander: Nauctis: The Sunken Realm', publishedOn: '2027-02-05T00:00:00' }] };
const STAR_TREK = { groups: [{ name: 'Star Trek', publishedOn: '2026-11-13T00:00:00' }] };
const HOBBIT = { groups: [{ name: 'The Hobbit', publishedOn: '2026-08-14T00:00:00' }] };

test('titleReleaseDate reads the date stores put in a pre-order title', () => {
  assert.equal(titleReleaseDate('Magic the Gathering - Nauctis: The Sunken Realm Booster Box (Pre-Order - January 29, 2027)'), '2027-01-29');
  assert.equal(titleReleaseDate('Magic the Gathering - Marvel: Darkhold Destiny Draft Night (Pre-Order - April 2, 2027)'), '2027-04-02');
  assert.equal(titleReleaseDate('Magic the Gathering - Star Trek Draft Night (Pre-Order - November 2026)'), '2026-11-01');
  assert.equal(titleReleaseDate('Nauctis: The Sunken Realm Booster Box'), null);
  assert.equal(titleReleaseDate('MTG Nauctis: The Sunken Realm - Booster Box'), null);
});

test('setReleaseDate takes the earliest TCGplayer date of the set', () => {
  assert.equal(setReleaseDate(NAUCTIS), '2027-02-05');
  assert.equal(setReleaseDate(null), null);
  assert.equal(setReleaseDate({ groups: [{ name: 'X' }] }), null);
});

test('releaseInfo: not out yet is a pre-order; out already is not, whatever the address says', () => {
  // Vault Games and Everson: no sign in the title, but the set is not out until 2027.
  assert.deepEqual(releaseInfo({ title: 'Nauctis: The Sunken Realm Booster Box', set: NAUCTIS }, TODAY), { preorder: true, releases: '2027-02-05' });
  // Playmantis's title says 29 Jan (the prerelease): the set's release day is shown, so every store's box says the same.
  assert.deepEqual(releaseInfo({ title: 'Magic the Gathering - Nauctis: The Sunken Realm Bundle (Pre-Order - January 29, 2027)', set: NAUCTIS }, TODAY), { preorder: true, releases: '2027-02-05' });
  // A product that ships after the set: the later date.
  assert.deepEqual(releaseInfo({ title: 'Magic the Gathering - Nauctis: The Sunken Realm Secret Lair Bundle (Pre-Order - February 26, 2027)', set: NAUCTIS }, TODAY), { preorder: true, releases: '2027-02-26' });
  // No set found: the title's date is used.
  assert.deepEqual(releaseInfo({ title: 'Mystery Bundle (Pre-Order - January 29, 2027)', set: null }, TODAY), { preorder: true, releases: '2027-01-29' });
  // Playmantis's stale title for a set that came out in November: on the shelf.
  assert.deepEqual(releaseInfo({ title: 'Magic the Gathering - Star Trek Draft Night (Pre-Order - November 2026)', set: STAR_TREK }, TODAY), { preorder: false });
  // Raptor's address says "preorder-..." but The Hobbit is out: on the shelf.
  assert.deepEqual(releaseInfo({ title: 'Magic: The Gathering The Hobbit Bundle', url: 'https://raptorgames.com/products/preorder-magic-the-gathering-the-hobbit-bundle', set: HOBBIT }, TODAY), { preorder: false });
  // Big Bear titles its Nauctis items "(New)" and tags them preorder: the set date says not out.
  assert.equal(releaseInfo({ title: 'Nauctis: The Sunken Realm Play Booster Box (New)', set: NAUCTIS, tagPreorder: true }, TODAY).preorder, true);
  // A store tag alone decides only when there is no date at all.
  assert.deepEqual(releaseInfo({ title: 'Mystery Box', set: null, tagPreorder: true }, TODAY), { preorder: true });
  assert.deepEqual(releaseInfo({ title: 'Star Trek Bundle', set: STAR_TREK, tagPreorder: true }, TODAY), { preorder: false });
  // Out on its release day.
  assert.equal(releaseInfo({ title: 'Nauctis: The Sunken Realm Booster Box', set: NAUCTIS }, '2027-02-05').preorder, false);
});

test('localDay is the date where the stores are, not in London', () => {
  const at = new Date('2027-02-04T15:00:00Z'); // 1 AM on 5 Feb in Brisbane, 10 PM on 4 Feb in Bangkok
  assert.equal(localDay('Australia/Brisbane', at), '2027-02-05');
  assert.equal(localDay('Asia/Bangkok', at), '2027-02-04');
  assert.equal(releaseInfo({ title: 'Nauctis: The Sunken Realm Booster Box', set: NAUCTIS }, localDay('Australia/Brisbane', at)).preorder, false);
});

test('parseShopifyCollection keeps a store\'s "preorder" tag, not "preOrderEnd: <date>"', () => {
  const json = { products: [
    { title: 'Nauctis: The Sunken Realm Play Booster Box (New)', handle: 'a', product_type: 'MTG Sealed', tags: ['MTG', 'preorder'], variants: [{ available: true, price: '5000' }] },
    { title: 'Star Trek Bundle', handle: 'b', product_type: 'MTG Sealed', tags: ['preOrderEnd: 6-11-2026'], variants: [{ available: true, price: '70' }] },
    { title: 'Star Trek Collector Booster', handle: 'c', product_type: 'MTG Sealed', tags: 'MTG, Pre-Order', variants: [{ available: true, price: '40' }] },
  ] };
  const [a, b, c] = parseShopifyCollection(json, 'https://x.example');
  assert.equal(a.tagPreorder, true);
  assert.equal(b.tagPreorder, undefined);
  assert.equal(c.tagPreorder, true);
});

const OFFERS = [
  { title: 'Nauctis Collector Booster Box', kind: 'collector-box', kindLabel: 'Collector box', store: 'Vault Games', price: 400, discountPct: 10.6, preorder: true, releases: '2027-02-05', ref: { usd: 300 } },
  { title: 'Star Trek Beam Me Up Bundle', kind: 'bundle', kindLabel: 'Bundle', store: 'Playmantis', price: 60, discountPct: 42.2, ref: { usd: 70 } },
  { title: 'The Hobbit Bundle', kind: 'bundle', kindLabel: 'Bundle', store: 'Raptor Games', price: 90, discountPct: -5, ref: { usd: 60 } },
];

test('Deals never show a pre-order; Sealed lists it but does not count it in stock', () => {
  assert.deepEqual(pick(OFFERS, { mode: 'deals' }).map(o => o.title), ['Star Trek Beam Me Up Bundle']);
  const sealed = pick(OFFERS, { mode: 'sealed' });
  assert.equal(sealed.length, 3);
  assert.equal(statusText('sealed', sealed, OFFERS), '2 of 2 sealed products in stock, plus 1 pre-order (not out yet)');
  assert.equal(statusText('sealed', pick(OFFERS, { mode: 'sealed', q: 'hobbit' }), OFFERS), '1 of 2 sealed products in stock');
  assert.equal(statusText('deals', pick(OFFERS, { mode: 'deals' }), OFFERS), '1 deal out of 2 in stock');
});

test('a pre-order row says so, with the release day', () => {
  assert.equal(dayText('2027-01-29'), '29 Jan 2027');
  assert.match(preorderTag(OFFERS[0]), /Pre-order · out 5 Feb 2027/);
  assert.match(preorderTag({ preorder: true }), />Pre-order</);
  assert.equal(preorderTag(OFFERS[1]), '');
});
