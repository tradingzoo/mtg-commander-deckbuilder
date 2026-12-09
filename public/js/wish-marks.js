// Deckbuilder: a tick box in the top-right corner of every card tile. Ticked = on the wishlist (wishlist.html).
// The page's own drawing code is left alone: this watches the results and adds the boxes to whatever tiles appear,
// so new or redrawn tiles get theirs too. The same card ticks everywhere at once, and other tabs keep in step.
import { readWish, writeWish, setWish, hasWish, wishKey, nameFromTileText, commanderNames, fullFromShort, WISH_KEY } from './wishlist-core.js';
import { shortName } from './love.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = (el) => (el ? el.textContent : '');

let storage = null;
try { storage = window.localStorage; } catch { /* blocked: boxes still show, ticks say why they did not stick */ }
let cards = storage ? readWish(storage).cards : [];

const lovedNames = () => [...document.querySelectorAll('#loveChips .lovechip[data-remove]')].map(b => b.dataset.remove);

// Where cards are shown, and how to read each tile's card name(s). `from` is kept with the card on the list.
const TARGETS = [
  { sel: '#gemsList > li', from: 'Hidden gems', names: (li) => [text(li.querySelector('h3'))] },
  { sel: '.ltiles li', from: 'Cards you love', names: (li) => [text(li.querySelector('.tname'))] },
  { sel: '.lovepanel .lovetext', from: 'Cards you love', names: (el) => [text(el.querySelector('h3'))] },
  { sel: '#lovePairs li', from: 'Cards you love', names: (li) => text(li.querySelector('b')).split(' + ').map(s => fullFromShort(s, lovedNames(), shortName)) },
  // (the name is the span that is neither the empty-picture box nor the foil wrapper round the picture)
  { sel: '.defgrid li', from: 'Direction', names: (li) => [text(li.querySelector(':scope > span:not(.noimg, .holo)'))] },
  { sel: '#coreList li', from: 'Build the core', names: (li) => [nameFromTileText(text(li.querySelector('a, b')))] },
  { sel: '.combo figure', from: 'Combos', names: (f) => [f.querySelector('img')?.getAttribute('alt') || ''] },
  { sel: 'tr.cards li', from: 'Card lists', names: (li) => [nameFromTileText(text(li))] },
  { sel: '#deckPics figure', from: 'Your deck', names: (f) => [f.querySelector('img')?.getAttribute('alt') || text(f.querySelector('.noimg'))] },
  { sel: '#cmdr', from: 'Commander', names: (el) => commanderNames(text(el.querySelector('h2'))) },
  { sel: 'li.swap-row', from: 'Cut and add', names: (li) => [li.querySelector('.swap-btn[data-name]')?.dataset.name || ''] },
  { sel: '.swap-side li:not(.swap-more-li)', from: 'Cut and add', names: (li) => [li.querySelector('span[title]')?.getAttribute('title') || ''] },
  { sel: '#coreDiff li', from: 'Build the core', names: (li) => [nameFromTileText(text(li))] },
  { sel: '#gemsPicked li', from: 'Hidden gems', names: (li) => [text(li.querySelector('span'))] },
  { sel: '.dirtop figure', from: 'Direction', names: (f) => [text(f.querySelector('figcaption')).split(' · art by ')[0]] },
  { sel: '#deckPrice .dk-cards li', from: 'Deck price', names: (li) => [nameFromTileText(text(li.querySelector(':scope > div:first-child > a, :scope > div:first-child > b')))] },
  // A combo under a loved card that still needs a card: a box for that card (full name in the pill's data-add).
  { sel: '.lcombos li', from: 'Combos', names: (li) => (li.querySelector('.lpill[data-add]')?.dataset.add || '').split(' | ') },
];

function boxHtml(name, i) {
  const on = hasWish(cards, name);
  return `<label class="wish-mark${i ? ' n2' : ''}" title="Wishlist: ${esc(name)}"><input type="checkbox" class="wish-box" data-card="${esc(name)}"${on ? ' checked' : ''}><span class="sr">Wishlist: ${esc(name)}</span></label>`;
}

// One pass over the page: tiles without boxes get them. A tile that already has its box is skipped, so the box's
// own words are never read back as part of a name; a tile whose inside was redrawn has lost its box and gets a new one.
function mark(root = document) {
  for (const t of TARGETS) {
    for (const el of root.querySelectorAll(t.sel)) {
      if (el.querySelector(':scope > .wish-mark')) continue;
      const names = t.names(el).map(n => (n || '').trim()).filter(n => n.length >= 2).slice(0, 2);
      if (!names.length) continue;
      el.classList.add('wish-host');
      el.insertAdjacentHTML('beforeend', names.map(boxHtml).join(''));
      for (const input of el.querySelectorAll(':scope > .wish-mark input')) input.dataset.from = t.from;
    }
  }
}

function syncBoxes() {
  for (const b of document.querySelectorAll('input.wish-box')) b.checked = hasWish(cards, b.dataset.card);
  const n = cards.length;
  const count = $('#wishCount');
  if (count) count.textContent = String(n);
  const link = $('#wishLink');
  if (link) link.setAttribute('aria-label', `Wishlist, ${n} card${n === 1 ? '' : 's'}`);
}

let toastTimer;
function toast(msg, link = true) {
  const t = $('#wishToast');
  if (!t) return;
  t.querySelector('span').textContent = msg;
  t.querySelector('a').hidden = !link;
  const bar = $('#mbar');
  const barUp = bar && !bar.hidden && getComputedStyle(bar).display !== 'none';
  t.style.bottom = barUp ? `calc(${Math.round(bar.getBoundingClientRect().height) + 12}px + env(safe-area-inset-bottom, 0px))` : '';
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}

document.addEventListener('change', (e) => {
  const box = e.target.closest('input.wish-box');
  if (!box) return;
  const name = box.dataset.card;
  if (!storage) { box.checked = !box.checked; return toast('This browser is blocking storage for this site, so the wishlist cannot be kept.', false); }
  const fresh = readWish(storage);
  if (fresh.problem === 'blocked') { box.checked = !box.checked; return toast('This browser is blocking storage for this site, so the wishlist cannot be kept.', false); }
  const next = setWish(fresh.cards, name, box.checked, box.dataset.from || '');
  const w = writeWish(storage, next);
  if (!w.ok) { box.checked = !box.checked; return toast(w.problem === 'full' ? 'This browser\'s storage is full, so the card was not added.' : 'This browser is blocking storage for this site.', false); }
  cards = next;
  syncBoxes();
  toast(box.checked ? `Added ${name} to your wishlist.` : `Took ${name} off your wishlist.`);
});

// Ticks made on the Wishlist page or in another tab.
window.addEventListener('storage', (e) => {
  if (e.key !== WISH_KEY || !storage) return;
  cards = readWish(storage).cards;
  syncBoxes();
});

// Redraws come in bursts: one pass per frame, and changes that only add our own boxes are ignored.
let queued = false;
const ownOnly = (m) => [...m.addedNodes].every(n => n.nodeType === 1 && n.classList?.contains('wish-mark'));
const watcher = new MutationObserver((list) => {
  if (queued || list.every(ownOnly)) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; mark(); });
});
watcher.observe(document.querySelector('main') || document.body, { childList: true, subtree: true });

mark();
syncBoxes();

// For tests and the layout bot.
window.cdbWish = { mark, count: () => cards.length, key: wishKey };
