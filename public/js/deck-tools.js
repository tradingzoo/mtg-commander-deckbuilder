// Deck tools on the deckbuilder page: saved decks and deck prices.
// app.js announces what happens on the page ("deck:average", "deck:compared", "deck:cross" and the two "-end"
// events); this file listens and draws its own parts. The logic with no page code in it lives in saved-decks.js
// and prices.js, where Node tests it.
// Deck names and card names are people's text: they only ever reach the page as text, never as HTML.
import { parseDecklist, slugFromInput, lookup, TYPE_ORDER, frontFace } from './classify.js';
import { currentRegion } from './region.js';
import { bracketById } from './brackets.js';
import {
  STORE_KEY, MAX_NAME, cleanName, readDecks, writeDecks, deckFacts, suggestName, saveAction, saveDeck, renameDeck,
  removeDeck, restoreDeck, setPrice, isDirty, savedDay, directionName } from './saved-decks.js';
import { priceKey, CURRENCIES, deckPrice, money, rateFor } from './prices.js';

const $ = (s) => document.querySelector(s);
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The sticky header's height changes with the screen width (it is 55 px on most phones, 63 px at 412 px),
// so jumps to the results keep clear of it by measuring it instead of guessing.
{
  const head = document.querySelector('header.top');
  const mark = () => document.documentElement.style.setProperty('--dk-head', `${Math.ceil(head.getBoundingClientRect().height)}px`);
  if (head) { mark(); if ('ResizeObserver' in window) new ResizeObserver(mark).observe(head); }
}

// h('p', { class: 'note' }, 'text', child, ...): strings become text nodes, so nothing typed by a person is read as HTML.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(3)) if (kid != null && kid !== false) el.append(kid);
  return el;
}

// "A · B · C" in the app's own wrap-safe markup (.dots in style.css): no dot is left hanging at a line end.
function dots(parts) {
  const row = h('span');
  parts.filter(Boolean).forEach((part, i) => {
    if (i) row.append(h('span', { class: 'sr' }, ' · '));
    row.append(h('span', {}, part));
  });
  return row;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- storage ----------

// Some browsers throw as soon as localStorage is touched (blocked cookies, some private modes).
const shut = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
let storage = shut;
try { if (window.localStorage) storage = window.localStorage; } catch { /* stays shut */ }
const pref = {
  get(k) { try { return JSON.parse(storage.getItem(k)); } catch { return null; } },
  set(k, v) { try { storage.setItem(k, JSON.stringify(v)); } catch { /* a choice that is not remembered is no loss */ } },
};

// ---------- what this file knows ----------

const S = {
  decks: [], problem: null,   // the saved decks, and 'blocked' or 'broken' when the browser's storage has a problem
  current: null,              // the search on screen: { data, entries, input }
  cards: new Map(),           // app.js's card data (lowercase name -> card)
  mine: null,                 // the compared paste: { deck: { commanders, main, side }, text }
  openId: null,               // the saved deck that is open on the page
  busy: null,                 // id of the deck being opened
  askOpen: null,              // id of the deck whose Open is waiting for a second tap
  renaming: null,             // id of the deck being renamed
  undo: null,                 // the deck that was just deleted
  rowError: null,             // { id, text }: why a deck could not be opened
  fresh: null,                // id of the row that was just added (eases in)
  armed: false,               // "Replace" was tapped once
  showAll: false,             // the full saved list was asked for on the home screen
  nameTyped: false,           // the name box holds the person's own words, not a suggestion
  // Money shows in the finder's region currency (baht, or A$ for Brisbane) until another one is picked.
  currency: currentRegion() === 'au' ? 'aud' : 'thb', fx: null,
};
const P = { state: 'idle', avg: null, mine: null, error: '', at: null, run: 0, more: false, all: { avg: false, mine: false } };
const X = { detail: null, totals: null };   // the Across brackets table: its data and each bracket's price
const priceCache = new Map();               // card key -> price, or null for "looked, none"
let comparedText = '';                      // the paste box as it was when Compare was last tapped
let comparing = false;                      // a Compare is on its way

{
  const first = readDecks(storage);
  S.decks = first.decks; S.problem = first.problem;
  const cur = pref.get('cdb.currency');
  if (CURRENCIES.some(c => c.id === cur)) S.currency = cur;
  const fx = pref.get('cdb.fx');
  if (fx && typeof fx === 'object') S.fx = fx;
}

const byId = (id) => S.decks.find(d => d.id === id) || null;
const typeOf = (name) => lookup(S.cards, name)?.primary_type || 'Other';
// The currency on show: the chosen one, or US dollars while it has no rate.
const shown = () => (rateFor(S.currency, S.fx || {}) ? S.currency : 'usd');
const cash = (usd, opts) => money(usd, shown(), S.fx || {}, opts);
// The same amount as an element, with the currency sign set small ("US$" in the heading font read as "USS").
function cashEl(tag, usd, attrs = {}, opts) {
  const text = cash(usd, opts);
  const m = text.match(/^(-?)(US\$|฿|A\$)(.*)$/);
  return m ? h(tag, attrs, m[1], h('span', { class: 'dk-cs' }, m[2]), m[3]) : h(tag, attrs, text);
}

// quiet: read out by screen readers but not shown, for news the list already shows on screen (the "Deleted" row)
function say(text, isError = false, quiet = false) {
  const el = $('#dkStatus');
  el.textContent = text;
  el.classList.toggle('error', isError);
  el.classList.toggle('dk-heard', quiet);
}

const STORAGE_WORDS = {
  full: 'This browser\'s storage for this site is full, so nothing was changed. Delete a saved deck and try again.',
  blocked: 'This browser is blocking storage for this site, so nothing was changed. Private browsing can do that.',
};

// Writes the list. On failure says why (through the given status line) and leaves everything as it was.
function commit(decks, tell = say) {
  const w = writeDecks(storage, decks);
  if (!w.ok) { tell(STORAGE_WORDS[w.problem] || STORAGE_WORDS.blocked, true); return false; }
  S.decks = decks;
  if (S.problem === 'broken') S.problem = null;   // a good list has taken the broken one's place (its copy is kept aside)
  return true;
}

// Redraws with a same-page view transition where the browser has one and motion is welcome.
function swap(draw) {
  if (calm() || !document.startViewTransition) { draw(); return; }
  S.fresh = null;   // the view transition eases the new row in; its own ease-in is for browsers without one
  // a second redraw before this one has eased in skips it; that is fine, so its promises must not report an error
  const vt = document.startViewTransition(draw);
  vt.ready.catch(() => {}); vt.finished.catch(() => {});
}

// ---------- saved decks: the list ----------

function mark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32'); svg.setAttribute('aria-hidden', 'true');
  const rect = (x, y, w, ht, rx, style) => {
    const r = document.createElementNS(ns, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: w, height: ht, rx, style })) r.setAttribute(k, v);
    svg.append(r);
  };
  // the header's own mark (two cards), with a few list lines on the front card
  rect(5, 3, 17, 24, 3, 'fill: var(--accent)');
  rect(10, 6, 17, 24, 3, 'fill: var(--bg); stroke: var(--night); stroke-width: 1.5');
  for (const [y, w] of [[11.5, 11], [15.5, 9], [19.5, 11], [23.5, 6]]) rect(13, y, w, 1.3, 0.65, 'fill: var(--brand-2)');
  return svg;
}

function emptyState() {
  return h('div', { class: 'dk-empty' }, mark(), h('div', {},
    h('h3', {}, 'No saved decks yet'),
    h('p', {}, 'Save a list once and it waits here with its commander, its bracket and its price.'),
    h('ol', {},
      h('li', {}, h('span', {}, 'Search a commander.')),
      h('li', {}, h('span', {}, 'Paste your list under Your deck and tap Compare.')),
      h('li', {}, h('span', {}, 'Give it a name and tap Save deck.')))));
}

const BUDGET_WORDS = { budget: 'Budget', expensive: 'Expensive' };

function pips(colors) {
  const list = colors.length ? colors : ['C'];
  return h('span', { class: 'pips', 'aria-hidden': 'true' }, list.map(c => h('span', { class: `pip ${c}` }, c)));
}

function costCell(d) {
  if (!d.priced) return h('div', { class: 'dk-cost' }, h('small', {}, 'No price yet'));
  const day = savedDay(d.priced.at);
  const notes = [day === 'today' ? '' : `priced ${day || 'earlier'}`, d.priced.missing ? `${d.priced.missing} with no price` : ''].filter(Boolean);
  return h('div', { class: 'dk-cost' }, cashEl('b', d.priced.usd), notes.length ? h('small', {}, notes.join(', ')) : null);
}

function actions(d) {
  const box = h('div', { class: 'dk-acts' });
  if (S.askOpen === d.id) {
    box.append(h('div', { class: 'dk-ask' },
      h('p', {}, 'The list in the paste box is not saved. Opening this deck replaces it.'),
      h('button', { type: 'button', class: 'btn dark small', 'data-act': 'open-yes' }, 'Open anyway'),
      h('button', { type: 'button', class: 'dk-quiet', 'data-act': 'open-no' }, 'Keep my list')));
    return box;
  }
  const busy = S.busy === d.id;
  box.append(
    // the deck being opened keeps the focus on its button, so it is marked busy instead of switched off
    h('button', { type: 'button', class: 'btn dark small', 'data-act': 'open', 'aria-label': `Open ${d.name}`, disabled: !!S.busy && !busy, 'aria-disabled': busy ? 'true' : null, 'aria-busy': busy ? 'true' : null }, busy ? 'Opening…' : 'Open'),
    // Rename and Delete wait behind "⋯", so a row is one name, one price and one button
    h('details', { class: 'dk-menu' },
      h('summary', { 'data-act': 'menu', 'aria-label': `More for ${d.name}` }, h('span', { 'aria-hidden': 'true' }, '⋯')),
      h('div', { class: 'dk-menu-pop' },
        h('button', { type: 'button', class: 'dk-quiet', 'data-act': 'rename', 'aria-label': `Rename ${d.name}`, disabled: !!S.busy }, 'Rename'),
        h('button', { type: 'button', class: 'dk-quiet dk-del', 'data-act': 'delete', 'aria-label': `Delete ${d.name}`, disabled: !!S.busy }, 'Delete'))));
  return box;
}

function renameForm(d) {
  return h('form', { class: 'dk-rename', novalidate: true },
    h('input', { class: 'dk-field', type: 'text', value: d.name, maxlength: String(MAX_NAME), autocomplete: 'off', enterkeyhint: 'done', 'aria-label': `New name for ${d.name}` }),
    h('button', { type: 'submit', class: 'btn dark small' }, 'Save name'),
    h('button', { type: 'button', class: 'dk-quiet', 'data-act': 'rename-no' }, 'Cancel'),
    h('p', { class: 'status error', role: 'alert' }));
}

const vtName = (id) => `dk-${id.replace(/[^A-Za-z0-9_-]/g, '')}`;

function row(d) {
  const open = d.id === S.openId;
  const li = h('li', { class: `dk-row${open ? ' dk-is-open' : ''}${S.fresh === d.id ? ' dk-new' : ''}`, 'data-id': d.id });
  li.style.setProperty('view-transition-name', vtName(d.id));
  if (S.renaming === d.id) { li.append(renameForm(d)); return li; }
  const b = bracketById(d.bracket);
  li.append(
    h('div', { class: 'dk-main' },
      h('h4', { class: 'dk-name' }, d.name, open ? h('span', { class: 'tag' }, 'Open now') : null),
      h('p', { class: 'dots dk-meta' }, dots([b ? `Bracket ${b.number} ${b.name}` : 'All brackets', BUDGET_WORDS[d.budget] || '', directionName(d), plural(d.cards, 'card'), `saved ${savedDay(d.saved) || 'earlier'}`]))),
    costCell(d),
    actions(d));
  if (S.rowError?.id === d.id) li.append(h('p', { class: 'status error dk-rowmsg', role: 'alert' }, S.rowError.text));
  return li;
}

function goneRow(d) {
  const li = h('li', { class: `dk-gone${S.fresh === d.id ? ' dk-new' : ''}`, 'data-id': d.id },
    h('p', {}, `Deleted "${d.name}".`),
    h('button', { type: 'button', class: 'btn dark small', 'data-act': 'undo' }, 'Undo'));
  li.style.setProperty('view-transition-name', vtName(d.id));
  return li;
}

// The commander's art from Scryfall (its art crop of the front face). While it loads, or when it cannot be had,
// the box shows the deck's colours and the commander's first letter, never an empty grey box. It only decorates:
// the commander's name is written beside it. The first few load at once; the rest when they come near the screen.
function art(d, soon = false, cls = '') {
  const box = h('span', { class: `dk-art${cls ? ` ${cls}` : ''}`, 'aria-hidden': 'true' },
    h('span', { class: 'dk-art-mark' }, (frontFace(d.commander || d.slug || '?').match(/\p{L}/u) || ['?'])[0].toUpperCase()));
  const list = d.colors.length ? d.colors : ['C'];
  box.style.setProperty('--dk-edge', `linear-gradient(90deg, ${list.map((c, i) => `var(--pip-${c}) ${(i / list.length) * 100}% ${((i + 1) / list.length) * 100}%`).join(', ')})`);
  const name = frontFace(d.commander || '');
  if (name && d.commander !== d.slug) {
    const img = h('img', { alt: '', loading: soon ? 'eager' : 'lazy', decoding: 'async', width: '146', height: '107',
      src: `https://api.scryfall.com/cards/named?${new URLSearchParams({ exact: name, format: 'image', version: 'art_crop' })}` });
    img.addEventListener('error', () => img.remove());
    box.append(img);
  }
  return box;
}

// Decks with one commander sit together under it, so the commander, its art and its colours are said once.
// Groups go newest first, by their newest deck; inside a group the newest deck is first.
function groups(items) {
  const out = new Map();
  for (const it of items) {
    const key = it.deck.slug || it.deck.commander || it.deck.id;
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(it);
  }
  return [...out.values()];
}

function groupBlock(list, at) {
  const d = list[0].deck;
  const n = list.filter(i => !i.gone).length;
  return h('li', { class: 'dk-group' },
    h('div', { class: 'dk-ghead' }, art(d, at < 4),
      h('div', {},
        h('h3', { class: 'dk-cmdr' }, d.commander || d.slug),
        h('p', { class: 'dk-gmeta' }, pips(d.colors), h('span', {}, n === 1 ? '1 deck' : `${n} decks`)))),
    h('ul', { class: 'dk-list' }, list.map(i => i.el)));
}

const findRow = (host, id) => [...host.querySelectorAll('[data-id]')].find(el => el.dataset.id === id) || null;

// Draws the saved list. `focus` is { id, act } for the button that should hold the focus afterwards; without it
// the focus stays where it was, and a name half typed into a rename box is kept.
function renderSaved(focus = null) {
  const host = $('#dkList');
  const live = host.querySelector('.dk-rename input');
  const typed = live ? { id: live.closest('[data-id]')?.dataset.id, value: live.value, had: document.activeElement === live, from: live.selectionStart, to: live.selectionEnd } : null;
  const at = document.activeElement?.closest?.('#dkList [data-act]');
  const was = at ? { id: at.closest('[data-id]')?.dataset.id, act: at.dataset.act } : null;

  const n = S.decks.length;
  $('#dkSavedNote').textContent = `${n ? `${plural(n, 'deck')}. ` : ''}Saved in this browser on this device only.${S.decks.some(d => d.priced) ? ' A price is what the cheapest copies cost on Scryfall when the deck was last opened.' : ''}`;
  renderSavedHead();
  const kids = [];
  if (S.problem === 'blocked') kids.push(h('p', { class: 'dk-warn' }, 'This browser is blocking storage for this site, so decks cannot be saved here. Private browsing can do that.'));
  if (S.problem === 'broken') kids.push(h('p', { class: 'dk-warn' }, 'The decks saved in this browser could not be read, so the list starts empty. The old data was kept aside, not deleted.'));
  if (!n && !S.undo) {
    kids.push(emptyState());
  } else {
    const items = S.decks.map(d => ({ at: d.saved, deck: d, el: row(d) }));
    if (S.undo) items.push({ at: S.undo.saved, deck: S.undo, gone: true, el: goneRow(S.undo) });   // the "Deleted" line sits where the deck was
    items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    kids.push(h('ul', { class: 'dk-groups' }, groups(items).map(groupBlock)));
  }
  host.replaceChildren(...kids);
  S.fresh = null;
  renderQuick();

  const again = host.querySelector('.dk-rename input');
  if (again && typed && typed.id === again.closest('[data-id]')?.dataset.id) {
    again.value = typed.value;
    if (typed.had && !focus) { again.focus({ preventScroll: true }); again.setSelectionRange(typed.from, typed.to); }
  }
  const want = focus || (typed?.had ? null : was);
  if (want) {
    let target = want.act === 'rename-input'
      ? findRow(host, want.id)?.querySelector('.dk-rename input')
      : findRow(host, want.id)?.querySelector(`[data-act="${want.act}"]`);
    // Rename and Delete sit in a closed "⋯" menu after a redraw: the focus goes back to the "⋯" itself.
    const shut = target?.closest('details.dk-menu:not([open])');
    if (shut) target = shut.querySelector('summary');
    target?.focus({ preventScroll: !focus });
    if (want.act === 'rename-input') target?.select();
  }
}

// Under the search box: the newest saved decks as one-tap buttons, so they are on the first screen.
function renderQuick() {
  const el = $('#deckQuick');
  if (!el) return;
  if (!S.decks.length) {
    // nothing saved yet: one quiet line says what will appear here (not when this browser cannot save at all)
    if (S.problem === 'blocked') { el.hidden = true; el.replaceChildren(); }
    else { el.replaceChildren(h('p', { class: 'dk-quick-hint' }, 'Decks you save will show up here, one tap to open.')); el.hidden = false; }
    placeSaved();
    return;
  }
  const top = S.decks.slice(0, 4);
  el.replaceChildren(
    h('p', { class: 'dk-quick-label' }, 'Your saved decks'),
    h('div', { class: 'dk-chips' }, top.map(d => h('button', {
      type: 'button', class: `dk-chip${d.id === S.openId ? ' dk-chip-open' : ''}`, 'data-act': 'quick', 'data-id': d.id,
      'aria-label': `Open ${d.name}${d.priced ? `, ${cash(d.priced.usd)}` : ''}`, title: d.name, disabled: !!S.busy,
    }, art(d, true, 'dk-chip-art'), h('span', { class: 'dk-chip-name' }, d.name), h('span', { class: 'dk-chip-meta' }, chipMeta(d)),
      d.priced ? cashEl('span', d.priced.usd, { class: 'dk-chip-cost' }) : null))),
    h('button', { type: 'button', class: 'dk-quick-all', 'data-act': 'all', 'aria-controls': 'saved', 'aria-expanded': 'false' },
      S.decks.length > 1 ? `See all ${S.decks.length} saved decks` : 'Rename or delete it'));
  el.hidden = false;
  placeSaved();
}

// A short line on each quick card, so decks with the same commander (and so the same art) still look different.
function chipMeta(d) {
  const b = bracketById(d.bracket);
  return [b ? `Bracket ${b.number}` : 'All brackets', BUDGET_WORDS[d.budget] || '', directionName(d), plural(d.cards, 'card')].filter(Boolean).join(' · ');
}

// On the home screen the quick buttons stand in for the saved list, so the decks are not shown twice:
// the list stays folded away until "See all" is tapped. With a search on screen it sits at the end of the page.
function placeSaved() {
  const sec = $('#saved');
  if (!sec) return;
  // Home screen: the quick buttons (or, with no decks, their one-line hint) stand in for the section. It still shows
  // when storage has a problem, because only the section explains it.
  const fold = $('#results').hidden && !S.showAll && !S.undo && !S.askOpen && (S.decks.length > 0 || !S.problem);
  sec.hidden = fold;
  $('#deckQuick [data-act="all"]')?.setAttribute('aria-expanded', String(!fold));
}
new MutationObserver(placeSaved).observe($('#results'), { attributes: true, attributeFilter: ['hidden'] });

// The currency switch beside the saved list, once a deck has a price.
function renderSavedHead() {
  const host = $('#dkSavedCur');
  if (host) host.replaceChildren(...(S.decks.some(d => d.priced) ? [currencySwitch()] : []));
}
$('#dkSavedCur')?.addEventListener('click', (e) => {
  const cur = e.target.closest('[data-cur]');
  if (!cur || cur.disabled) return;
  S.currency = cur.dataset.cur;
  pref.set('cdb.currency', S.currency);
  renderSaved(); renderPrice(); drawCrossRow();
  $('#dkSavedCur').querySelector(`[data-cur="${S.currency}"]`)?.focus({ preventScroll: true });
});

// ---------- saved decks: the open deck's line and the save box ----------

const searchNow = () => ({
  text: $('#mydeck').value,
  slug: S.current?.data.slug || '', bracket: S.current?.data.bracket || '', budget: S.current?.data.budget || '',
  theme: screenDirection(byId(S.openId)).theme,
});

// The direction an answer from /api/edhrec is for: its slug ('' for all decks) and EDHREC's name for it.
const directionOf = (data) => ({
  theme: data?.theme || '',
  themeName: data?.theme ? (data.themes || []).find(t => t.slug === data.theme)?.value || '' : '',
});

// The direction on the page, as deck d sees it ({ theme: null } before any search). When d's direction was asked
// for and EDHREC has no decks for it here any more, the page falls back to all decks: for d that is not an edit,
// and a save keeps d's direction. Any later search (a chip, another bracket) clears the fallback.
function screenDirection(d) {
  if (!S.current) return { theme: null, themeName: '' };
  const dir = directionOf(S.current.data);
  if (!dir.theme && d?.theme && d.theme === S.current.missingTheme) return { theme: d.theme, themeName: d.themeName };
  return dir;
}

function renderOpenLine() {
  const el = $('#deckOpen');
  const d = byId(S.openId);
  if (!d) { el.hidden = true; el.replaceChildren(); return; }
  const edited = isDirty(d, searchNow());
  el.replaceChildren(
    h('div', {},
      h('p', { class: 'eyebrow' }, 'Saved deck'),
      h('p', { class: 'dk-open-name' }, d.name),
      h('p', { class: 'dots dk-meta' }, dots([directionName(d), plural(d.cards, 'card'), `saved ${savedDay(d.saved) || 'earlier'}`, edited ? 'edited since, not saved' : '']))),
    h('a', { class: 'dk-jump', href: '#saved' }, 'All saved decks'));
  el.setAttribute('tabindex', '-1');   // Open moves the focus here, so a screen reader says which deck is open
  el.hidden = false;
}

const nameBox = h('input', { class: 'dk-field', id: 'dkName', type: 'text', maxlength: String(MAX_NAME), autocomplete: 'off', enterkeyhint: 'done', placeholder: 'Name this deck' });
const saveBtn = h('button', { type: 'button', class: 'btn dark', id: 'dkSaveBtn' }, 'Save deck');
const saveStatus = h('p', { class: 'status', id: 'dkSaveStatus', role: 'status' });
$('#deckSave').append(
  h('label', { for: 'dkName' }, 'Save this deck'),
  h('div', { class: 'dk-save-row' }, nameBox, saveBtn),
  saveStatus,
  h('p', { class: 'note' }, 'Keeps the list, the commander and the bracket in this browser. It will be listed under Saved decks, at the end of this page and on the first screen.'));

function saySave(text, isError = false) {
  saveStatus.textContent = text;
  saveStatus.classList.toggle('error', isError);
}

// The Save button always says what a tap will do.
function refreshSave() {
  const open = byId(S.openId);
  if (!S.nameTyped) nameBox.value = open ? open.name : suggestName(S.decks, S.current?.data.commander?.name || '');
  const act = saveAction(S.decks, S.openId, nameBox.value);
  const same = act.kind === 'update' && open && !isDirty(open, searchNow());
  let label = 'Save deck';
  if (act.kind === 'copy') label = 'Save as new deck';
  if (act.kind === 'update') label = same ? 'Saved' : 'Save changes';
  if (act.kind === 'replace') label = S.armed ? 'Tap again to replace' : 'Replace';
  saveBtn.textContent = label;
  // "Saved" rests, but stays a button that holds the focus: a tap then says there is nothing new to save.
  if (same) saveBtn.setAttribute('aria-disabled', 'true'); else saveBtn.removeAttribute('aria-disabled');
}

const SAVE_WORDS = {
  name: 'Give the deck a name first.',
  empty: 'Paste a decklist first.',
  max: 'That is the most decks this page keeps. Delete one first.',
  gone: 'That saved deck is no longer there. Tap Save again to save this list as a new deck.',
};

function save() {
  if (saveBtn.getAttribute('aria-disabled') === 'true') { saySave('Nothing has changed since this deck was saved.'); return; }
  const text = $('#mydeck').value;
  const facts = deckFacts(text);
  if (!facts.hasMain) {
    saySave(facts.commanders || facts.side ? 'Only a commander or sideboard was found. Paste the main deck too.' : 'Paste a decklist first.', true);
    return;
  }
  if (!S.current) { saySave('Search a commander first.', true); return; }
  const name = cleanName(nameBox.value);
  const act = saveAction(S.decks, S.openId, name);
  if (act.kind === 'none') { saySave(SAVE_WORDS.name, true); nameBox.focus(); return; }
  if (act.kind === 'replace' && !S.armed) {
    S.armed = true;
    refreshSave();
    saySave(`A deck called "${act.name}" is already saved. Tap again to put this list in its place.`);
    return;
  }
  const data = S.current.data;
  const r = saveDeck(S.decks, act, {
    name, text, input: S.current.input,
    commander: data.commander?.name || data.slug, colors: data.commander?.color_identity || [],
    slug: data.slug, bracket: data.bracket || '', budget: data.budget || '', ...screenDirection(byId(S.openId)),
  });
  if (!r.ok) {
    if (r.problem === 'gone') S.openId = null;
    saySave(SAVE_WORDS[r.problem] || SAVE_WORDS.empty, true);
    refreshSave();
    return;
  }
  let decks = r.decks;
  // The price on screen belongs to this list when the list has not changed since it was compared.
  if (P.state === 'done' && P.mine && S.mine?.text === text) {
    decks = setPrice(decks, r.deck.id, { usd: P.mine.total, at: P.at || new Date().toISOString(), missing: P.mine.missing.length });
  }
  if (!commit(decks, saySave)) return;
  Object.assign(S, { openId: r.deck.id, armed: false, nameTyped: false, fresh: r.deck.id, askOpen: null, rowError: null, renaming: null, undo: null });
  swap(() => { renderSaved(); renderOpenLine(); refreshSave(); if (!S.current || $('#deckPrice').hidden) return; renderPrice(); });
  say('');
  saySave(act.kind === 'update' ? `Saved the changes to "${name}".`
    : act.kind === 'replace' ? `Replaced "${name}" with this list.`
      : `Saved "${name}". It is under Saved decks, at the end of this page.`);
}

saveBtn.addEventListener('click', save);
nameBox.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
nameBox.addEventListener('input', () => { S.nameTyped = true; S.armed = false; saySave(''); refreshSave(); });

// ---------- saved decks: open, rename, delete, undo ----------

// Resolves with the event's detail, or with null when it never comes.
const once = (name, ms = 60000) => new Promise((resolve) => {
  const done = (e) => { clearTimeout(timer); document.removeEventListener(name, done); resolve(e?.detail || null); };
  const timer = setTimeout(done, ms);
  document.addEventListener(name, done);
});

// What to put in the commander box so the search finds this deck's commander again.
function searchText(d) {
  if (d.commander && slugFromInput(d.commander) === d.slug) return d.commander;
  if (d.input && slugFromInput(d.input) === d.slug) return d.input;
  return `https://edhrec.com/commanders/${d.slug}`;   // a partner pair, or a name EDHREC files differently
}

async function openDeck(id, sure = false) {
  const d = byId(id);
  if (!d || S.busy) return;
  const box = $('#mydeck').value;
  const unsaved = box.trim() !== '' && !S.decks.some(x => x.text === box);
  Object.assign(S, { undo: null, rowError: null, renaming: null });
  if (unsaved && !sure) {
    S.askOpen = id;
    renderSaved({ id, act: 'open-yes' });
    return;
  }
  S.askOpen = null; S.busy = id;
  renderSaved({ id, act: 'open' });
  say(`Opening "${d.name}"…`);
  let opened = false;
  try {
    if (!deckFacts(d.text).hasMain) throw new Error('This saved list has no main-deck cards.');
    if ($('#go').disabled) await once('deck:search-end');          // a search is running: let it end first
    const now = S.current?.data;
    // A deck saved at a direction opens at it again; one whose direction is not known keeps the one on screen.
    const onScreen = now && !$('#results').hidden && now.slug === d.slug && (now.bracket || '') === d.bracket && (now.budget || '') === d.budget
      && (d.theme == null || screenDirection(d).theme === d.theme);
    // The fallback note ("EDHREC has no X decks ...") belongs to the deck that asked for X, not to this one.
    if (onScreen && S.current.missingTheme && d.theme !== S.current.missingTheme) $('#dirStatus').textContent = '';
    if (!onScreen) {
      $('#commander').value = searchText(d);
      $('#bracket').value = d.bracket;
      $('#budget').value = d.budget;
      if (d.theme != null) $('#search').dataset.theme = d.theme;   // app.js reads it once, on this search
      const ended = once('deck:search-end');
      $('#search').requestSubmit();
      const r = await ended;
      if (!r?.ok) throw new Error($('#status').textContent.trim() || 'The search did not finish.');
    }
    if ($('#compare').disabled) await once('deck:compare-end');
    $('#mydeck').value = d.text;
    const ended = once('deck:compare-end');
    $('#compare').click();
    const r = await ended;
    if (!r?.ok) throw new Error($('#compareStatus').textContent.trim() || 'The list could not be compared.');
    S.openId = id; S.nameTyped = false; S.armed = false;
    opened = true;
  } catch (err) {
    S.rowError = { id, text: `Could not open "${d.name}". ${err.message}` };
  }
  S.busy = null;
  renderSaved(opened ? null : { id, act: 'open' });
  renderOpenLine();
  refreshSave();
  saySave('');
  say(opened ? `Opened "${d.name}".` : '');
  // Lands at the top of the results, where the open deck's line is (Compare had aimed at the table).
  if (opened) {
    $('#deckOpen').focus({ preventScroll: true });
    $('#results').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }
}

function startRename(id) {
  if (!byId(id)) return;
  Object.assign(S, { renaming: id, askOpen: null, undo: null, rowError: null });
  renderSaved({ id, act: 'rename-input' });
}

function finishRename(form) {
  const id = form.closest('[data-id]')?.dataset.id;
  const input = form.querySelector('input');
  const note = form.querySelector('.status');
  const r = renameDeck(S.decks, id, input.value);
  if (!r.ok) {
    note.textContent = r.problem === 'taken' ? `Another saved deck is already called "${cleanName(input.value)}".`
      : r.problem === 'gone' ? 'That saved deck is no longer there.' : 'Give the deck a name.';
    input.focus();
    return;
  }
  if (!commit(r.decks, (text) => { note.textContent = text; })) return;
  S.renaming = null;
  renderSaved({ id, act: 'rename' });
  renderOpenLine();
  refreshSave();
  say(`Renamed to "${r.deck.name}".`);
}

function remove(id) {
  const r = removeDeck(S.decks, id);
  if (!r.removed || !commit(r.decks)) return;
  Object.assign(S, { undo: r.removed, fresh: id, askOpen: null, renaming: null, rowError: null });
  if (S.openId === id) { S.openId = null; S.nameTyped = false; }
  swap(() => { renderSaved({ id, act: 'undo' }); renderOpenLine(); refreshSave(); });
  say(`Deleted "${r.removed.name}". Undo puts it back.`, false, true);
}

function undo() {
  const d = S.undo;
  if (!d) return;
  const decks = restoreDeck(S.decks, d);
  if (!commit(decks)) return;
  Object.assign(S, { undo: null, fresh: d.id });
  swap(() => { renderSaved({ id: d.id, act: 'open' }); refreshSave(); });
  say(`"${d.name}" is back.`);
}

$('#deckQuick')?.addEventListener('click', (e) => {
  if (e.target.closest('[data-act="all"]')) {
    S.showAll = true;
    placeSaved();
    $('#saved').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    $('#dkSavedTitle').focus({ preventScroll: true });
    return;
  }
  const btn = e.target.closest('[data-act="quick"]');
  if (!btn || btn.disabled) return;
  const id = btn.dataset.id;
  const box = $('#mydeck').value;
  // An unsaved list in the paste box: the question is asked at the deck's own row, so the page goes there.
  if (box.trim() && !S.decks.some(x => x.text === box)) {
    Object.assign(S, { askOpen: id, undo: null, rowError: null, renaming: null, showAll: true });
    renderSaved();
    const yes = findRow($('#dkList'), id)?.querySelector('[data-act="open-yes"]');
    yes?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' });
    yes?.focus({ preventScroll: true });
    return;
  }
  openDeck(id, true);
});

// A "⋯" menu closes when another one opens, or when a tap lands outside it.
document.addEventListener('click', (e) => {
  for (const m of document.querySelectorAll('#dkList details.dk-menu[open]')) if (!m.contains(e.target)) m.open = false;
});

$('#dkList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (btn?.dataset.act === 'menu') return;   // the summary opens its own menu
  if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return;
  const id = btn.closest('[data-id]')?.dataset.id;
  const act = btn.dataset.act;
  if (act === 'open') openDeck(id);
  else if (act === 'open-yes') openDeck(id, true);
  else if (act === 'open-no') { S.askOpen = null; renderSaved({ id, act: 'open' }); }
  else if (act === 'rename') startRename(id);
  else if (act === 'rename-no') { S.renaming = null; renderSaved({ id, act: 'rename' }); }
  else if (act === 'delete') remove(id);
  else if (act === 'undo') undo();
});
$('#dkList').addEventListener('submit', (e) => {
  if (!e.target.matches('.dk-rename')) return;
  e.preventDefault();
  finishRename(e.target);
});
$('#dkList').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const menu = e.target.closest('details.dk-menu[open]');
  if (menu) { menu.open = false; menu.querySelector('summary').focus(); return; }
  const form = e.target.closest('.dk-rename');
  if (form) { const id = form.closest('[data-id]')?.dataset.id; S.renaming = null; renderSaved({ id, act: 'rename' }); }
  else if (S.askOpen) { const id = S.askOpen; S.askOpen = null; renderSaved({ id, act: 'open' }); }
});

// ---------- deck price ----------

let chain = Promise.resolve();   // one price request at a time, so a second ask finds the first one's answer

function ensurePrices(names) {
  const run = chain.then(async () => {
    const need = [];
    const seen = new Set();
    for (const name of names) {
      const key = priceKey(name);
      if (!key || seen.has(key) || priceCache.has(key)) continue;
      seen.add(key); need.push(name);
    }
    for (let i = 0; i < need.length; i += 150) {
      const chunk = need.slice(i, i + 150);
      let res;
      try {
        res = await fetch('/api/prices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: chunk }) });
      } catch { throw new Error('The price service could not be reached. Check the connection.'); }
      let body = null;
      try { body = await res.json(); } catch { /* not JSON */ }
      if (!res.ok || !body || !body.prices || typeof body.prices !== 'object') throw new Error(body?.error || 'The price service did not answer.');
      for (const name of chunk) { const key = priceKey(name); priceCache.set(key, body.prices[key] || null); }
      if (body.fx) {
        S.fx = { usdToThb: body.fx.usdToThb ?? null, usdToAud: body.fx.usdToAud ?? null, at: new Date().toISOString() };
        if (S.fx.usdToThb || S.fx.usdToAud) pref.set('cdb.fx', S.fx);
      }
      if (body.fetched_at) P.at = body.fetched_at;
    }
  });
  chain = run.catch(() => {});
  return run;
}

const mineEntries = () => (S.mine ? [...S.mine.deck.commanders, ...S.mine.deck.main] : null);

// True when the pasted list names no commander at all: no Commander section, and the searched commander is not in it.
function commanderMissing() {
  if (!S.mine || !S.current || S.mine.deck.commanders.length) return false;
  const data = S.current.data;
  const names = (data.commanders?.length ? data.commanders : [data.commander?.name])
    .flatMap(n => String(n || '').split(' // ')).map(priceKey).filter(Boolean);
  const main = new Set(S.mine.deck.main.map(e => priceKey(e.name)));
  return names.length > 0 && !names.some(n => main.has(n));
}

async function price() {
  if (!S.current) return;
  const run = ++P.run;
  const avg = S.current.entries;
  const mine = mineEntries();
  P.state = 'working'; P.error = '';
  renderPrice();
  try {
    await ensurePrices([...avg, ...(mine || [])].map(e => e.name));
    if (run !== P.run) return;   // a newer search or compare has taken over
    P.avg = deckPrice(avg, priceCache, typeOf);
    P.mine = mine ? deckPrice(mine, priceCache, typeOf) : null;
    P.state = 'done';
  } catch (err) {
    if (run !== P.run) return;
    P.state = 'error'; P.error = err.message;
  }
  renderPrice();
  drawCrossRow();
  rememberPrice();
}

// The open deck keeps its last total, so the saved list can show it without asking again.
function rememberPrice() {
  const d = byId(S.openId);
  if (P.state !== 'done' || !P.mine || !d || !S.mine || S.mine.text !== d.text) return;
  const priced = { usd: P.mine.total, at: P.at || new Date().toISOString(), missing: P.mine.missing.length };
  if (d.priced && d.priced.usd === priced.usd && d.priced.at === priced.at) return;
  const w = writeDecks(storage, setPrice(S.decks, d.id, priced));
  if (!w.ok) return;   // the deck itself is safe; only this convenience is not kept
  S.decks = setPrice(S.decks, d.id, priced);
  renderSaved();
}

const TYPE_WORDS = {
  Land: 'Lands', Creature: 'Creatures', Instant: 'Instants', Sorcery: 'Sorceries', Artifact: 'Artifacts',
  Enchantment: 'Enchant\u00ADments', Planeswalker: 'Planes\u00ADwalkers', Battle: 'Battles', Other: 'Other',
};

function currencySwitch() {
  const on = shown();
  return h('div', { class: 'dk-cur', role: 'group', 'aria-label': 'Currency' }, CURRENCIES.map((c) => {
    const off = !rateFor(c.id, S.fx || {});
    return h('button', { type: 'button', 'data-cur': c.id, 'aria-pressed': String(on === c.id), disabled: off, title: off ? `No rate for ${c.name} yet` : c.name }, c.symbol);
  }));
}

// One total. The one that matters most (your deck once it is compared, else the average deck) is the big number.
function totalBlock(label, cls, p, busy, which, big) {
  const count = p ? plural(p.cards, 'card') + (p.missing.length ? `, ${p.missing.length} with no price` : '') : busy ? 'Getting prices…' : '';
  return h('div', { class: `dk-total ${big ? 'dk-big' : 'dk-small'}`, 'data-which': which },
    h('small', {}, h('i', { class: `dk-sw ${cls}` }), label),
    p ? cashEl('b', p.total, { 'data-usd': p.total.toFixed(2) }) : h('b', {}, busy ? '…' : '–'),
    h('span', {}, count));
}

function sayLine() {
  if (!P.avg || !P.mine) return null;
  const diff = P.mine.total - P.avg.total;
  const amount = cash(Math.abs(diff));
  const p = h('p', { class: 'dk-say' });
  if (Math.abs(diff) < 0.5) p.append('Your deck costs about the same as the average deck.');
  else p.append('Your deck costs ', h('strong', {}, `${amount} ${diff < 0 ? 'less' : 'more'}`), ' than the average deck.');
  if (commanderMissing()) p.append(' Your list does not name the commander, so the commander is not in your total.');
  return p;
}

function cardLine(line) {
  const title = `${line.qty > 1 ? `${line.qty}× ` : ''}${line.name}`;
  const where = [line.set_name, line.number ? `no. ${line.number}` : '', line.finish && line.finish !== 'nonfoil' ? line.finish : ''].filter(Boolean).join(' · ');
  const safe = typeof line.uri === 'string' && line.uri.startsWith('https://scryfall.com/') ? line.uri : null;
  return h('li', {},
    h('div', {}, safe ? h('a', { href: safe, target: '_blank', rel: 'noopener' }, title) : h('b', {}, title), h('small', {}, where)),
    h('div', { class: 'dk-amt' }, cashEl('span', line.total, {}, { cents: true }), line.qty > 1 ? h('small', {}, `${cash(line.usd, { cents: true })} each`) : null));
}

function typeTable() {
  const decksOnShow = [P.avg, P.mine].filter(Boolean);
  const types = TYPE_ORDER.filter(t => decksOnShow.some(p => p.byType[t]?.cards));
  const top = Math.max(0.01, ...types.flatMap(t => decksOnShow.map(p => p.byType[t]?.usd || 0)));
  const cell = (p, t, cls) => {
    const v = p?.byType[t];
    if (!v) return h('td', { class: cls }, '–');
    return h('td', { class: cls },
      cash(v.usd), h('small', {}, plural(v.cards, 'card')),
      h('span', { class: `dk-bar ${cls}`, 'aria-hidden': 'true' }, v.usd > 0 ? h('i', { style: `width: ${Math.max(1, Math.round((v.usd / top) * 100))}%` }) : null));
  };
  return h('table', { class: `dk-types${P.mine ? '' : ' dk-no-mine'}` },
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, 'Card type'),
      h('th', { scope: 'col' }, h('i', { class: 'dk-sw' }), 'Average'),
      h('th', { scope: 'col', class: 'dk-mcol' }, h('i', { class: 'dk-sw dk-m' }), 'Yours'))),
    h('tbody', {}, types.map(t => h('tr', {},
      h('th', { scope: 'row' }, TYPE_WORDS[t] || t),
      cell(P.avg, t, ''),
      P.mine ? cell(P.mine, t, 'dk-m dk-mcol') : h('td', { class: 'dk-mcol' })))));
}

function allCards(which, p, words) {
  const d = h('details', { class: 'dk-all', 'data-all': which, open: P.all[which] },
    h('summary', {}, `${words}, card by card, dearest first`),
    h('ul', { class: 'dk-cards' }, p.lines.map(cardLine)));
  d.addEventListener('toggle', () => { P.all[which] = d.open; });
  return d;
}

function moreBlock() {
  if (!P.avg) return null;
  const body = h('div', { class: 'dk-more-body' });
  body.append(h('div', {}, h('p', { class: 'dk-sub' }, 'By card type'), typeTable()));
  const dear = h('div', { class: 'dk-dear' });
  dear.append(h('div', {}, h('p', { class: 'dk-sub' }, 'Dearest cards · average deck'), h('ul', { class: 'dk-cards' }, P.avg.lines.slice(0, 5).map(cardLine))));
  if (P.mine) dear.append(h('div', {}, h('p', { class: 'dk-sub' }, 'Dearest cards · your deck'), h('ul', { class: 'dk-cards' }, P.mine.lines.slice(0, 5).map(cardLine))));
  body.append(dear);
  const lists = h('div', {});
  if (P.mine) lists.append(allCards('mine', P.mine, 'Your deck'));
  lists.append(allCards('avg', P.avg, 'The average deck'));
  body.append(lists);
  for (const [p, words] of [[P.mine, 'your deck'], [P.avg, 'the average deck']]) {
    if (!p || !p.missing.length) continue;
    const names = p.missing.map(m => `${m.qty > 1 ? `${m.qty}× ` : ''}${m.name}`).join(', ');
    body.append(h('p', { class: 'dk-none' }, `No price found in ${words} for: `, h('b', {}, names), '. They add nothing to the total.'));
  }
  const exact = [`average deck ${cash(P.avg.total, { cents: true })}`, P.mine ? `your deck ${cash(P.mine.total, { cents: true })}` : ''].filter(Boolean).join(', ');
  const when = P.at && !Number.isNaN(Date.parse(P.at)) ? ` Prices looked up ${new Date(P.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.` : '';
  body.append(h('p', { class: 'note' }, `To the cent: ${exact}.${when} Each card is priced at its cheapest playable printing (foil when that is the cheapest; never a gold-bordered or Collector's Edition copy), so this is what the cheapest copies would cost to buy, not what your own printings are worth.`));
  const d = h('details', { class: 'dk-more', open: P.more }, h('summary', {}, 'Where the money goes'), body);
  d.addEventListener('toggle', () => { P.more = d.open; });
  return d;
}

function renderPrice() {
  const el = $('#deckPrice');
  if (!S.current) { el.hidden = true; return; }
  const busy = P.state === 'working';
  const kids = [h('div', { class: 'dk-price-head' }, h('p', { class: 'eyebrow' }, 'Deck price'), currencySwitch())];
  const totals = h('div', { class: 'dk-totals', 'aria-busy': String(busy) });
  if (S.mine) {
    totals.append(totalBlock('Your deck', 'dk-m', P.mine, busy, 'mine', true), totalBlock('Average deck', '', P.avg, busy, 'avg', false));
  } else {
    totals.append(totalBlock('Average deck', '', P.avg, busy, 'avg', true));
    totals.append(h('div', { class: 'dk-total dk-hint' },
      h('small', {}, h('i', { class: 'dk-sw dk-m' }), 'Your deck'),
      h('p', {}, 'Paste your list under ', h('a', { href: '#yours' }, 'Your deck'), ' and tap Compare to price it too.')));
  }
  kids.push(totals);
  // not saved yet: a way down to the save box, which sits under the paste box, out of sight after Compare
  const unsaved = !!(S.mine && P.mine && !S.decks.some(d => d.text === S.mine.text));
  if (unsaved) kids.push(h('button', { type: 'button', class: 'dk-tosave', 'data-act': 'to-save' }, 'Save this deck'));
  barSave(unsaved);
  if (P.state === 'error') {
    kids.push(h('div', { class: 'dk-fail', role: 'alert' },
      h('p', {}, `Prices could not be loaded. ${P.error}`),
      h('button', { type: 'button', class: 'btn dark small', 'data-act': 'retry' }, 'Try again')));
  } else {
    kids.push(sayLine());
    const off = S.fx && P.state === 'done' ? CURRENCIES.filter(c => !rateFor(c.id, S.fx)).map(c => c.symbol) : [];
    if (off.length) kids.push(h('p', { class: 'note' }, `Today's exchange rate could not be loaded, so ${off.join(' and ')} ${off.length === 1 ? 'is' : 'are'} switched off for now.`));
    kids.push(moreBlock());
  }
  kids.push(h('p', { class: 'note dk-foot' },
    'Cheapest copy of each card on Scryfall today; ฿ and A$ at today\'s rate from ',
    h('a', { href: 'https://www.exchangerate-api.com', target: '_blank', rel: 'noopener' }, 'ExchangeRate-API'), '.'));
  el.replaceChildren(...kids.filter(Boolean));
  el.hidden = false;
}

// Down to the save box and into its name field.
function goSave() {
  // a short screen (a phone held sideways) may not fit the whole box: then the name field is what must be in sight
  (innerHeight <= 500 ? nameBox : $('#deckSave')).scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' });
  nameBox.focus({ preventScroll: true });
}

// Phones: the bottom bar carries a "Save" button while a compared list is not saved, so saving is one tap from
// anywhere on the page (the save box itself sits under the paste box, often below the screen).
function barSave(show) {
  const bar = $('#mbar');
  if (!bar) return;
  let btn = bar.querySelector('#dkBarSave');
  if (!show) { btn?.remove(); return; }
  if (!btn) {
    btn = h('button', { type: 'button', id: 'dkBarSave', class: 'dk-barsave' }, 'Save this deck');
    btn.addEventListener('click', goSave);
    bar.insertBefore(btn, bar.querySelector('a, button'));
  }
  requestAnimationFrame(barWatch);   // after the price card has put its new "Save this deck" on the page
}

// The bar's Save steps aside while another way to save is on screen (the price card's "Save this deck" or the
// save box itself), so there is never a second Save button showing at once.
const inView = new Set();
let watcher = null;
function barWatch() {
  if (!watcher && 'IntersectionObserver' in window) {
    // the bottom 88 px (the bar's own row) do not count as on screen: a box hidden behind the bar is not in sight
    watcher = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? inView.add(e.target) : inView.delete(e.target);
      for (const el of [...inView]) if (!el.isConnected) inView.delete(el);
      const btn = $('#dkBarSave');
      if (btn) btn.hidden = inView.size > 0;
    }, { rootMargin: '0px 0px -88px 0px' });
  }
  if (!watcher) return;
  watcher.disconnect(); inView.clear();
  for (const el of [$('#deckSave'), $('#deckPrice [data-act="to-save"]')]) if (el) watcher.observe(el);
}

$('#deckPrice').addEventListener('click', (e) => {
  if (e.target.closest('[data-act="to-save"]')) { goSave(); return; }
  const cur = e.target.closest('[data-cur]');
  if (cur && !cur.disabled) {
    S.currency = cur.dataset.cur;
    pref.set('cdb.currency', S.currency);
    renderPrice(); drawCrossRow(); renderSaved();
    $('#deckPrice').querySelector(`[data-cur="${S.currency}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (e.target.closest('[data-act="retry"]')) { price(); priceCross(); }
});

// ---------- the "Deck price" row in the Across brackets table ----------

const crossCols = () => (X.detail ? X.detail.cross.filter(c => c.summary) : []);

function drawCrossRow() {
  const body = document.querySelector('#cross table.cross tbody');
  if (!body || !X.detail) return;
  body.querySelector('tr.dk-crossrow')?.remove();
  const cur = shown();
  const sel = S.current?.data.bracket;
  const failed = X.totals === 'failed';
  // On a phone the table has no room for "23,878" in every column, so it shows "23.9k" there (the full number on wider screens).
  const short = (full) => {
    const n = Number(String(full).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(n) || n < 1000) return full;
    return n < 9950 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n / 1000)}k`;
  };
  const cell = (p, cls) => {
    const td = h('td', { class: `n${cls ? ` ${cls}` : ''}` });
    if (!p) { td.textContent = failed ? '?' : '…'; return td; }
    const full = money(p.total, cur, S.fx || {}, { bare: true });
    td.title = full;
    td.append(h('span', { class: 'dk-full' }, full), h('span', { class: 'dk-short' }, short(full)));
    return td;
  };
  const cols = crossCols();
  body.append(h('tr', { class: 'dk-crossrow', title: failed ? 'Prices could not be loaded' : null },
    h('td', {}, `Deck price, ${CURRENCIES.find(c => c.id === cur).symbol}`),
    cols.map((c, i) => cell(Array.isArray(X.totals) ? X.totals[i] : null, c.bracket.id === sel ? 'sel' : '')),
    X.detail.mine ? cell(P.state === 'done' && !comparing ? P.mine : null, 'mine-col') : null));
}

async function priceCross() {
  if (!X.detail) return;
  const detail = X.detail;
  const lists = crossCols().map(c => parseDecklist(c.data.deck.join('\n')));
  X.totals = null;
  drawCrossRow();
  try {
    await ensurePrices(lists.flat().map(e => e.name));
    if (X.detail !== detail) return;
    X.totals = lists.map(list => deckPrice(list, priceCache, typeOf));
  } catch {
    if (X.detail !== detail) return;
    X.totals = 'failed';
  }
  drawCrossRow();
}

// ---------- what app.js announces ----------

document.addEventListener('deck:average', (e) => {
  S.current = { data: e.detail.data, entries: e.detail.entries, input: e.detail.input, missingTheme: e.detail.missingTheme || null };
  S.cards = e.detail.cards;
  if (!e.detail.hasMine) { S.mine = null; P.mine = null; }
  P.avg = null;
  X.detail = null; X.totals = null;   // app.js has cleared the Across brackets table
  // A search for another commander is a new deck, not an edit of the open one: Save must never write this
  // commander's list over that deck by a slip. (Another bracket or budget of the same commander is an edit.)
  const open = byId(S.openId);
  if (open && open.slug !== e.detail.data.slug) { S.openId = null; S.nameTyped = false; renderSaved(); }
  refreshSave();
  renderOpenLine();
  price();
});

document.addEventListener('deck:compared', (e) => {
  S.cards = e.detail.cards;
  S.mine = { deck: e.detail.deck, text: comparedText };
  P.mine = null;
  refreshSave();
  renderOpenLine();
  price();
});

document.addEventListener('deck:cross', (e) => {
  S.cards = e.detail.cards;
  X.detail = e.detail;
  priceCross();
});

// Runs BEFORE app.js's own Compare handler (capture on the document), and reads the same box it is about to read.
// It must come first: when every card is already known, app.js finishes the whole compare in the same tick,
// and a flag set after that would never be cleared (the "You" price in the brackets table then stayed at "…").
// (With no main-deck cards app.js stops at once and announces nothing, so nothing is on its way.)
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('#compare') || $('#compare').disabled) return;
  const text = $('#mydeck').value;
  if (!deckFacts(text).hasMain) return;
  comparedText = text;
  comparing = true;
}, true);
document.addEventListener('deck:compare-end', () => { comparing = false; drawCrossRow(); });

$('#mydeck').addEventListener('input', () => {
  const hadOpen = S.openId;
  if (!$('#mydeck').value.trim()) { S.openId = null; S.nameTyped = false; }
  S.armed = false;
  refreshSave();
  renderOpenLine();
  if (hadOpen !== S.openId) renderSaved();
});

// Decks saved, renamed or deleted in another tab of this browser show up here without a reload.
window.addEventListener('storage', (e) => {
  if (e.key !== null && e.key !== STORE_KEY) return;
  const r = readDecks(storage);
  S.decks = r.decks; S.problem = r.problem; S.undo = null;
  if (S.openId && !byId(S.openId)) S.openId = null;
  renderSaved(); renderOpenLine(); refreshSave();
  if (S.current) renderPrice();
});

renderSaved();
refreshSave();
