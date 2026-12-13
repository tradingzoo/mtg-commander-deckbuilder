// Damaged copies at Yannick The Gathering: its variants read "Non-Foil - DM" (seen on its Dark Ritual search page,
// 13 Dec 2026: variant title "Damaged", condition "DM", label "Non-Foil - DM"). A damaged copy must never be
// counted as near mint: not on the Deals page's singles (near-mint English copies only), and not as the
// wishlist's "cheapest copy" without its condition.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyInfo } from '../api/_singles.js';
import { conditionOf, PLAYED } from '../public/js/wishlist-core.js';

const L = (o) => ({ name: 'Dark Ritual', set: 'MMQ', finish: '', price: 110, qty: '1', inStock: true, url: 'https://yannickthegathering.com/products/dark-ritual-129-mmq', ...o });

test('Yannick "Non-Foil - DM" is a played copy for the singles deals; "Non-Foil - NM" is not', () => {
  assert.equal(copyInfo(L({ finish: 'Non-Foil - DM' })).played, true, 'Non-Foil - DM');
  assert.equal(copyInfo(L({ finish: 'Foil - DM' })).played, true, 'Foil - DM');
  assert.equal(copyInfo(L({ finish: 'Non-Foil - NM' })).played, false, 'Non-Foil - NM');
  assert.equal(copyInfo(L({ finish: 'Non-Foil - NM', set: 'DMR' })).played, false, 'the set code DMR is not a condition');
});

test('the wishlist reads Yannick "DM" as Damaged, a played copy', () => {
  assert.equal(conditionOf({ finish: 'Non-Foil - DM', set: 'MMQ' }), 'DMG');
  assert.equal(conditionOf({ finish: 'Foil - DM', set: 'MMQ' }), 'DMG');
  assert.ok(PLAYED.has(conditionOf({ finish: 'Non-Foil - DM', set: 'MMQ' })));
  assert.equal(conditionOf({ finish: 'Non-Foil - NM', set: 'DMR' }), 'NM', 'the set code DMR is not a condition');
});
