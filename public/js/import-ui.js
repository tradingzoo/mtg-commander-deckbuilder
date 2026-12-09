// Deck link import on the deckbuilder page. A public Moxfield or Archidekt link fills the "Your deck" list box,
// loads that deck's commander if it is not the one on screen, then runs Compare (or Find combos).
// Works from three places: the link box in "Your deck", a link pasted on its own into the list box, and a link
// typed into the commander box at the top. Kept apart from app.js: this file only drives the page's own
// controls, so if it fails the rest of the page still works.
import { parseDeckLink, findDeckLink, looksLikeDeckLink, deckToText, deckTitle, countCards, SITES } from './deck-import.js';
import { slugFromInput, frontFace, TYPE_ORDER } from './classify.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

function setStatus(el, msg, isError = false) {
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('error', isError);
}

const BAD_LINK = 'That link has no deck in it. Use a link to a public Moxfield or Archidekt deck, like moxfield.com/decks/… or archidekt.com/decks/…, or paste the list instead.';

let busy = false;
const fetched = new Set();   // links read in this visit: reading one again skips the short shared cache

async function fetchDeck({ site, id }) {
  const key = site + ':' + id;
  const params = new URLSearchParams({ site, id });
  if (fetched.has(key)) params.set('fresh', String(Date.now()));
  let r;
  try {
    r = await fetch(`/api/deck?${params}`);
  } catch {
    throw new Error('No connection. Check your signal, or paste the list instead.');
  }
  let body = null;
  try { body = await r.json(); } catch { /* not JSON */ }
  if (!r.ok || !body || body.error) throw new Error(body?.error || `The deck could not be read (${r.status}). You can paste the list instead.`);
  fetched.add(key);
  return body;
}

// The commander search on the page: is the deck's commander the one on screen already?
function commanderInput(deck) {
  return (deck.commanders || []).slice(0, 2).map(e => frontFace(e.name)).join(' + ');
}
function loadedSlug() {
  if ($('#results')?.hidden) return '';
  const last = store.get('last');
  return last?.input ? slugFromInput(last.input) : '';
}

// Runs the page's own commander search and waits for it to finish. Resolves true when it worked.
function runSearch(input) {
  return new Promise((resolve) => {
    const go = $('#go'), status = $('#status');
    $('#commander').value = input;
    heroHint();
    const done = () => resolve(!status.classList.contains('error') && !$('#results').hidden);
    const obs = new MutationObserver(() => { if (!go.disabled) { obs.disconnect(); done(); } });
    obs.observe(go, { attributes: true, attributeFilter: ['disabled'] });
    $('#search').requestSubmit();
    // The search turns the button off straight away; if it did not, it stopped at once (for example, no name).
    if (!go.disabled) { obs.disconnect(); done(); }
  });
}

function showCard(deck, link) {
  const card = $('#deckCard');
  const n = countCards(deck.main), side = countCards(deck.side), cmd = countCards(deck.commanders);
  const label = SITES[deck.site]?.label || 'the site';
  const bits = [
    cmd ? `${cmd} commander${cmd === 1 ? '' : 's'}` : 'no commander marked',
    `${n} card${n === 1 ? '' : 's'} in the deck`,
    side ? `${side} sideboard or maybeboard` : '',
  ].filter(Boolean);
  const updated = deck.updated_at ? new Date(deck.updated_at) : null;
  const when = updated && !isNaN(updated) ? updated.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const how = deck.site === 'moxfield'
    ? 'Moxfield decks come through Commander Spellbook, which gives the commander and main deck only: no deck name and no sideboard.'
    : (when ? `Last changed on Archidekt ${when}.` : '');
  card.classList.remove('has-diffs');
  card.innerHTML = `
    <div class="deckhead">
      <img class="deckart" alt="" hidden>
      <div class="decktext">
        <p class="eyebrow">Imported from ${esc(label)}</p>
        <h3>${esc(deckTitle(deck))}</h3>
        <p>${esc(bits.join(' · '))}</p>
      </div>
    </div>
    <p class="deckacts"><a href="${esc(deck.url)}" target="_blank" rel="noopener">Open on ${esc(label)}</a><button type="button" class="linkbtn" id="deckAgain">Import again</button><a href="#breakdown">See the full table</a></p>
    <div id="deckDiffs"></div>
    <div id="deckPics"></div>
    ${how ? `<p class="decknote">${esc(how)}</p>` : ''}`;
  // The commander's art fills the top of the card once it has loaded: never an empty box.
  const first = deck.commanders?.[0]?.name;
  const img = card.querySelector('.deckart');
  const head = card.querySelector('.deckhead');
  if (first) {
    img.addEventListener('load', () => { img.hidden = false; head.classList.add('has-art'); }, { once: true });
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(frontFace(first))}&format=image&version=art_crop`;
  } else img.remove();
  card.querySelector('#deckAgain').addEventListener('click', () => importFlow(link, { then: 'compare', statusEl: $('#deckLinkStatus') }));
  card.hidden = false;
}

// After Compare: the three rows where the deck differs most from the average, as big numbers.
function showDiffs() {
  const box = $('#deckDiffs');
  if (!box) return;
  const num = (td) => { const n = parseFloat(String(td?.textContent || '').replace(/[^\d.\-−+]/g, '').replace('−', '-')); return Number.isFinite(n) ? n : null; };
  // Card types and roles only: bracket signals and totals are not deck-shape differences.
  let group = '';
  const rows = [];
  for (const tr of document.querySelectorAll('#table tr.group, #table tr.cat')) {
    if (tr.classList.contains('group')) { group = tr.textContent.trim(); continue; }
    if (/^(Bracket signals|Totals)/i.test(group)) continue;
    const td = tr.querySelectorAll('td');
    const avg = num(td[1]), mine = num(td[2]);
    rows.push({ label: (td[0]?.textContent || '').replace(/›/g, '').trim(), avg, mine, diff: avg == null || mine == null ? 0 : mine - avg });
  }
  const real = rows.filter(r => r.label && Math.abs(r.diff) >= 1 && !/excluding commander|unknown|game changers|extra turns|mass land denial|bracket floor/i.test(r.label));
  real.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const top = real.slice(0, 3);
  $('#deckCard').classList.add('has-diffs');
  if (!top.length) { box.innerHTML = '<p class="diffnote">This deck matches the average deck on every row.</p>'; return; }
  const fmt = (n) => (Math.round(n * 10) / 10).toString();
  box.innerHTML = `<p class="eyebrow">Biggest differences from the average</p>
    <ul class="diffs">${top.map(r => `<li class="${r.diff > 0 ? 'up' : 'down'}"><b>${r.diff > 0 ? '+' : '−'}${fmt(Math.abs(r.diff))}</b><span>${esc(r.label)}</span><small>${fmt(r.mine)} in yours, ${fmt(r.avg)} on average</small></li>`).join('')}</ul>`;
}

// The deck as card pictures, one row per card type. Pictures load as they scroll into view.
const TYPE_NAMES = { Land: 'Lands', Creature: 'Creatures', Instant: 'Instants', Sorcery: 'Sorceries', Artifact: 'Artifacts', Enchantment: 'Enchantments', Planeswalker: 'Planeswalkers', Battle: 'Battles', Other: 'Other' };
async function showPictures(deck) {
  const box = $('#deckPics');
  if (!box || !deck.main?.length) return;
  let cards = [];
  try {
    const r = await fetch('/api/cards', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ names: [...new Set(deck.main.map(e => frontFace(e.name)))].slice(0, 250) }) });
    if (r.ok) cards = (await r.json()).cards || [];
  } catch { /* the pictures are extra: without them the card still shows the counts */ }
  if (!document.body.contains(box)) return;   // another import replaced this card meanwhile
  const byName = new Map();
  for (const c of cards) for (const k of [c.name, frontFace(c.name), c.requested]) if (k) byName.set(k.toLowerCase(), c);
  const groups = new Map(TYPE_ORDER.map(t => [t, []]));
  for (const e of deck.main) {
    const c = byName.get(frontFace(e.name).toLowerCase()) || byName.get(e.name.toLowerCase());
    groups.get(c?.primary_type && groups.has(c.primary_type) ? c.primary_type : 'Other').push({ ...e, img: c?.image || '' });
  }
  const html = [];
  for (const [t, list] of groups) {
    if (!list.length) continue;
    const n = list.reduce((s, e) => s + e.qty, 0);
    html.push(`<h4>${esc(TYPE_NAMES[t] || t)} <span>${n}</span></h4><div class="scroll strip" tabindex="0" role="group" aria-label="${esc(TYPE_NAMES[t] || t)}, ${n} cards">${list.map(e => `
      <figure>${e.img ? `<img src="${esc(e.img)}" alt="${esc(e.name)}" title="${esc(e.name)}" loading="lazy" width="146" height="204">` : `<span class="noimg">${esc(e.name)}</span>`}${e.qty > 1 ? `<figcaption>×${e.qty}</figcaption>` : ''}</figure>`).join('')}</div>`);
  }
  box.innerHTML = `<p class="eyebrow">The deck, by card type</p>${html.join('')}`;
}

// After an import the list box folds away behind a button: the deck card shows the deck.
function foldList(fold) {
  const ta = $('#mydeck'), btn = $('#editList');
  if (!ta || !btn) return;
  ta.hidden = fold;
  btn.hidden = !fold;
  btn.setAttribute('aria-expanded', String(!fold));
}
$('#editList')?.addEventListener('click', () => { foldList(false); $('#mydeck').focus(); });

// The differences describe the imported deck. Editing the list makes them out of date, so they go; a new
// search with the same deck draws the table again, so they follow it.
let edited = false;
// Once the list is changed by hand the card no longer describes it, so it goes.
$('#mydeck')?.addEventListener('input', () => { edited = true; const c = $('#deckCard'); if (c) c.hidden = true; setStatus($('#deckLinkStatus'), ''); });
const tbody = $('#table tbody');
if (tbody) new MutationObserver(() => {
  if (!edited && !$('#deckCard').hidden && $('#deckDiffs')?.innerHTML && !$('#table').classList.contains('hide-mine')) showDiffs();
}).observe(tbody, { childList: true });

function whenEnabled(btn) {
  return new Promise((resolve) => {
    if (!btn.disabled) { resolve(); return; }
    const obs = new MutationObserver(() => { if (!btn.disabled) { obs.disconnect(); resolve(); } });
    obs.observe(btn, { attributes: true, attributeFilter: ['disabled'] });
  });
}

// The whole import: read the deck, fill the list box, load the commander if needed, then compare.
async function importFlow(text, { then = 'compare', statusEl }) {
  const link = parseDeckLink(text) || findDeckLink(text);
  if (!link) return setStatus(statusEl, BAD_LINK, true);
  if (busy) return;
  busy = true;
  const btns = ['#deckLinkGo', '#compare', '#combosGo', '#go'].map(s => $(s)).filter(Boolean);
  btns.forEach(b => { b.disabled = true; });
  const label = SITES[link.site].label;
  setStatus(statusEl, `Reading the deck from ${label}…`);
  let deck;
  try {
    deck = await fetchDeck(link);
  } catch (err) {
    setStatus(statusEl, err.message, true);
    btns.forEach(b => { b.disabled = false; });
    busy = false;
    return;
  }
  btns.forEach(b => { b.disabled = false; });
  store.set('deckLink', SITES[link.site].page(link.id));
  if ($('#deckLink')) $('#deckLink').value = SITES[link.site].page(link.id);
  $('#mydeck').value = deckToText(deck);
  edited = false;

  try {
    const want = commanderInput(deck);
    const needSearch = $('#results').hidden || (want && slugFromInput(want) !== loadedSlug());
    if (needSearch) {
      if (!want) {
        setStatus(statusEl, `This ${label} deck has no commander marked. Search for its commander above, then tap Compare, or paste the list instead.`, true);
        return;
      }
      setStatus(statusEl, `Got ${countCards(deck.main)} cards. Loading the average ${want} deck…`);
      const ok = await runSearch(want);
      if (!ok) {
        // The search has put its own reason in the message at the top. Keep it there, and repeat it here.
        if (statusEl !== $('#status')) setStatus(statusEl, `Got the deck, but the average deck for ${want} did not load: ${$('#status').textContent}`, true);
        return;
      }
    }
    showCard(deck, SITES[link.site].page(link.id));
    // The search (if one ran) and Compare write their own messages; clear the "Reading…" one where they don't.
    if (!needSearch && statusEl === $('#status')) setStatus(statusEl, '');
    setStatus($('#deckLinkStatus'), `Imported ${countCards(deck.main)} cards from ${label}.`);
    foldList(true);
    const btn = $(then === 'combos' ? '#combosGo' : '#compare');
    // The deck plan block (plan-view.js) builds its plan from the Compare that follows, for this deck only.
    if (then === 'compare') document.dispatchEvent(new CustomEvent('deck:imported', { detail: { main: deck.main, title: deckTitle(deck), site: label, url: SITES[link.site].page(link.id) } }));
    btn.click();
    // Compare (or Find combos) turns its button off while it works. Once it is done, show the differences,
    // then fetch the pictures: one card lookup at a time, so Scryfall is not asked for the same deck twice at once.
    await new Promise(r => setTimeout(r, 0));
    await whenEnabled(btn);
    if (then === 'compare' && !$('#compareStatus').classList.contains('error')) {
      showDiffs();
      // Lead with the summary: the deck plan when the page has one (it scrolls there itself once it is ready),
      // else the deck card and its biggest differences. The full table is one tap away.
      if (!$('#plan')) $('#deckCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (then === 'compare') {
      document.dispatchEvent(new CustomEvent('deck:plan-fail', { detail: { message: $('#compareStatus').textContent } }));
    }
    showPictures(deck);
  } finally {
    busy = false;
  }
}

// 1. The link box in "Your deck".
$('#deckLinkForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  importFlow($('#deckLink').value, { then: 'compare', statusEl: $('#deckLinkStatus') });
});

// 2. A link pasted on its own into the list box: read the deck first, then do what was tapped.
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('#compare, #combosGo');
  if (!btn || busy) return;
  const text = $('#mydeck').value.trim();
  if (!looksLikeDeckLink(text)) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  const then = btn.id === 'combosGo' ? 'combos' : 'compare';
  importFlow(text, { then, statusEl: $(then === 'combos' ? '#combosStatus' : '#compareStatus') });
}, true);

// 3. A deck link typed into the commander box at the top.
document.addEventListener('submit', (e) => {
  if (e.target?.id !== 'search') return;
  const text = $('#commander').value.trim();
  if (!looksLikeDeckLink(text)) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  importFlow(text, { then: 'compare', statusEl: $('#status') });
}, true);

// A deck link typed at the top: the button says what will happen, a line says which deck site it is,
// and the link is not sent to the card name suggestions.
const GO_LABEL = $('#go')?.textContent || 'Get averages';
let hinted = false;
function heroHint() {
  const go = $('#go'), status = $('#status');
  if (!go || !status) return;
  const link = findDeckLink($('#commander').value) || parseDeckLink($('#commander').value);
  go.textContent = link ? 'Import deck' : GO_LABEL;
  if (link) {
    setStatus(status, `${SITES[link.site].label} deck link: Import deck reads it and compares it with the average.`);
    hinted = true;
  } else if (hinted) {
    if (/deck link: Import deck/.test(status.textContent)) setStatus(status, '');
    hinted = false;
  }
}
document.addEventListener('input', (e) => {
  if (e.target?.id !== 'commander') return;
  heroHint();
  if (!looksLikeDeckLink(e.target.value)) return;
  e.stopImmediatePropagation();
  const list = $('#suggest');
  if (list) list.innerHTML = '';
}, true);
// The page fills the box with the last search when it opens; the label follows what is there.
heroHint();

const saved = store.get('deckLink');
if (saved && $('#deckLink') && typeof saved === 'string') $('#deckLink').value = saved;
