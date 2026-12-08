// Wishlist page: the cards zac ticked in the deckbuilder (or typed here), each run through the card finder to show
// its cheapest copy in stock and the alt-art copies beside it.
import { setupRegion, money } from './region.js';
import {
  readWish, writeWish, addNames, removeName, restoreCard, renameCard, namesFromText, commaPieces, splitCommaList, wishKey, WISH_KEY,
  pickCopies, onlineEstimate, totalOf, readPrices, cachedPrice, storePrice, artStyle, languageOf, numberAndSet, PLAYED,
} from './wishlist-core.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '#');
const PARALLEL = 2;

let storage = null;
try { storage = window.localStorage; } catch { /* blocked */ }

let cards = [];
const results = new Map();   // `${region}|${key}` -> { state: 'loading' | 'done' | 'error', entry, error }
const queue = [];            // { name, reg }: cards waiting for their turn, each for the region it was asked for
const inflight = new Set();  // `${region}|${key}` being checked now
let lastUndo = null;
// Switching region drops the other region's waiting cards (they are asked again on the way back); the two being
// checked finish and are kept for their own region.
const region = setupRegion(() => { dropOtherRegions(); render(); checkMissing(); });
const where = () => (region() === 'au' ? 'around Brisbane' : 'in Thailand');
const rk = (name) => `${region()}|${wishKey(name)}`;

function setStatus(msg, isError = false) {
  $('#wishStatus').textContent = msg;
  $('#wishStatus').classList.toggle('error', isError);
}

function load() {
  if (!storage) { cards = []; setStatus('This browser is blocking storage for this site, so the wishlist cannot be kept. Private browsing can do that.', true); return; }
  const r = readWish(storage);
  cards = r.cards;
  if (r.problem === 'blocked') setStatus('This browser is blocking storage for this site, so the wishlist cannot be kept. Private browsing can do that.', true);
  if (r.problem === 'broken') setStatus('The saved wishlist could not be read, so it starts empty. A copy of it was kept in this browser.', true);
}

function save(next) {
  if (!storage) return false;
  const w = writeWish(storage, next);
  if (!w.ok) {
    setStatus(w.problem === 'full' ? 'This browser\'s storage is full, so the change was not saved.' : 'This browser is blocking storage for this site, so the change was not saved.', true);
    return false;
  }
  cards = next;
  return true;
}

// ---------- prices ----------

function slimCard(c) { return { name: c.name, type_line: c.type_line || '', image: c.image || null, scryfall_uri: c.scryfall_uri || null }; }

// A busy Scryfall or store (429, 502, 503) usually answers a little later: three more tries, 4, 10 and 25 s apart,
// before the card shows "Try again". While one card waits, no new card starts (holdUntil), so a busy Scryfall
// gets fewer requests rather than more.
let holdUntil = 0;
const sleep = (ms) => new Promise(res => setTimeout(res, ms));
async function fetchJson(url, waits = [4000, 10000, 25000]) {
  for (let i = 0; ; i++) {
    let r = null, d = {};
    try { r = await fetch(url); d = await r.json().catch(() => ({})); } catch { r = null; }
    const busy = !r || r.status === 429 || r.status === 502 || r.status === 503;
    if (!busy || i >= waits.length) {
      if (!r) throw new Error('Could not reach the card finder. Check the connection and try again.');
      return { ok: r.ok, status: r.status, d };
    }
    holdUntil = Math.max(holdUntil, Date.now() + waits[i]);
    await sleep(waits[i]);
  }
}

function dropOtherRegions() {
  const reg = region();
  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i].reg === reg) continue;
    const k = `${queue[i].reg}|${wishKey(queue[i].name)}`;
    if (results.get(k)?.state === 'loading') results.delete(k);
    queue.splice(i, 1);
  }
}

async function check(name, reg) {
  const key = `${reg}|${wishKey(name)}`;
  results.set(key, { state: 'loading' });
  try {
    const { ok, status, d } = await fetchJson(`/api/find?name=${encodeURIComponent(name)}${reg === 'au' ? '&region=au' : ''}`);
    if (!ok) throw Object.assign(new Error(d.error || `The card finder did not answer (${status}). Try again in a minute.`), { notFound: status === 404 });
    // Copies that give only a set and number (Playmantis) get their art version from Scryfall's printings.
    const front = d.card.name.split(' // ')[0];
    const needs = (d.stores || []).some(s => (s.listings || []).some(l => l.inStock && !artStyle(l, d.card.name) && !languageOf(l, d.card.name) && numberAndSet(l)));
    let printings = [];
    let printNote = '';
    if (needs) {
      try {
        const p = await fetchJson(`/api/printings?name=${encodeURIComponent(front)}`, [4000, 10000]);
        if (p.ok) printings = p.d.printings || []; else printNote = 'Scryfall did not answer, so some art versions may show as regular copies.';
      } catch { printNote = 'Scryfall did not answer, so some art versions may show as regular copies.'; }
    }
    const entry = { card: slimCard(d.card), picks: pickCopies(d, printings), online: onlineEstimate(d), printNote, region: reg, t: Date.now() };
    // The finder spells the name properly ("sol rin" -> "Sol Ring"): keep that on the list.
    // If the corrected name cannot be saved (storage full or blocked), the answer stays under the name on the list,
    // so the card is not asked for again and again.
    let kept = name;
    if (wishKey(d.card.name) !== wishKey(name) || d.card.name !== name) {
      const next = renameCard(cards, name, d.card.name);
      if (next === cards || save(next)) kept = d.card.name;
    }
    if (storage) { try { storage.setItem('cdb.wish.prices', JSON.stringify(storePrice(readPrices(storage), reg, kept, entry))); } catch { /* the answer still shows */ } }
    results.delete(key);
    results.set(`${reg}|${wishKey(kept)}`, { state: 'done', entry });
  } catch (e) {
    results.set(key, { state: 'error', error: e.message || 'Could not check the stores. Try again in a minute.', notFound: !!e.notFound });
  }
}

let pumpTimer = null;
function pump() {
  if (Date.now() < holdUntil) {
    if (!pumpTimer) pumpTimer = setTimeout(() => { pumpTimer = null; pump(); }, holdUntil - Date.now() + 50);
    return progress();
  }
  while (inflight.size < PARALLEL && queue.length) {
    const { name, reg } = queue.shift();
    const k = `${reg}|${wishKey(name)}`;
    if (!hasCard(name)) { if (results.get(k)?.state === 'loading') results.delete(k); continue; }
    inflight.add(k);
    // checkMissing: a misspelt name corrected while the other region was on screen gets asked again under its
    // new name for the region on screen.
    check(name, reg).finally(() => { inflight.delete(k); pump(); render(); checkMissing(); });
  }
  progress();
}

// Cards of the region on screen still waiting or being checked.
const busyHere = () => queue.some(q => q.reg === region()) || [...inflight].some(k => k.startsWith(`${region()}|`));

// How many cards are still being checked: shown in the summary, so the status line keeps what the last action did.
function progress() {
  const loading = cards.filter(c => results.get(rk(c.name))?.state === 'loading').length;
  const el = $('#wishSummary .wprog');
  el.textContent = loading ? `Checking ${loading} card${loading === 1 ? '' : 's'} at ${region() === 'au' ? 'Brisbane' : 'Thai'} stores…` : '';
  el.hidden = !loading;
}

const hasCard = (name) => cards.some(c => wishKey(c.name) === wishKey(name));

function enqueue(names, force = false) {
  const reg = region();
  for (const n of names) {
    const k = rk(n);
    if (inflight.has(k) || queue.some(q => q.reg === reg && wishKey(q.name) === wishKey(n))) continue;
    const st = results.get(k);
    // A card marked "checking" that is neither waiting nor being checked is asked again.
    if (!force && st && st.state === 'done') continue;
    results.set(k, { state: 'loading' });
    queue.push({ name: n, reg });
  }
  render();
  pump();
}

// Answers kept on this device (under 30 minutes old) show straight away; the rest are checked.
function checkMissing() {
  if (storage) {
    const prices = readPrices(storage);
    for (const c of cards) {
      if (results.has(rk(c.name))) continue;
      const hit = cachedPrice(prices, region(), c.name);
      if (hit) results.set(rk(c.name), { state: 'done', entry: hit });
    }
  }
  enqueue(cards.map(c => c.name).filter(n => results.get(rk(n))?.state !== 'done' && results.get(rk(n))?.state !== 'error'));
}

// ---------- drawing ----------

const COND = { NM: 'Near Mint', LP: 'Lightly played', MP: 'Played', HP: 'Heavily played', DMG: 'Damaged' };
const cur = () => region();
const price = (n) => money(n, cur());

function copyLine(x) {
  const bits = [x.set, x.finish && !/^(non-?foil|default title)$/i.test(x.finish) ? x.finish : ''].filter(Boolean).join(' · ');
  return bits;
}

function copyHtml(x, { title, cls = '' } = {}) {
  const cond = x.cond && PLAYED.has(x.cond) ? `<span class="wcond bad">${esc(COND[x.cond])}</span>` : '';
  return `<div class="wcopy ${cls}">
    <p class="wlabel">${esc(title)}</p>
    <p class="wprice">${esc(price(x.price))}</p>
    <p class="wstore">${esc(x.store)}${x.qty ? ` <small>· ${esc(x.qty)} left</small>` : ''}</p>
    <p class="wset">${esc(copyLine(x))}${cond ? ` ${cond}` : ''}</p>
    <a class="wbuy" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">Buy at ${esc(x.store)}<span class="sr"> (${esc(title.toLowerCase())}, opens the store)</span></a>
  </div>`;
}

function altHtml(a) {
  return `<li class="walt">
    <p class="wlabel">${esc(a.label)}</p>
    <p class="wprice">${esc(price(a.price))}</p>
    <p class="wstore">${esc(a.store)}</p>
    <p class="wset">${esc(copyLine(a))}${a.cond && PLAYED.has(a.cond) ? ` <span class="wcond bad">${esc(COND[a.cond])}</span>` : ''}</p>
    <a class="wbuy" href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">Buy<span class="sr"> the ${esc(a.label)} copy at ${esc(a.store)}</span></a>
  </li>`;
}

function rowHtml(c) {
  const st = results.get(rk(c.name)) || { state: 'loading' };
  const e = st.entry;
  const name = e?.card?.name || c.name;
  const img = e?.card?.image ? `<img class="wimg" src="${esc(e.card.image)}" alt="" loading="lazy" width="146" height="204">` : '<span class="wimg noimg" aria-hidden="true"></span>';
  const finder = `/find.html?card=${encodeURIComponent(name)}${region() === 'au' ? '&region=au' : ''}`;
  const head = `<div class="whead"><h3>${esc(name)}</h3>${e?.card?.type_line ? `<p class="muted">${esc(e.card.type_line)}</p>` : ''}</div>
    <button type="button" class="wremove" data-remove="${esc(c.name)}">Remove<span class="sr"> ${esc(name)}</span></button>`;
  let body;
  if (st.state === 'loading') {
    body = `<p class="wwait">Checking the stores ${esc(where())}…</p>`;
  } else if (st.state === 'error') {
    body = `<p class="status error">${esc(st.error)}</p>
      ${st.notFound ? '<p class="muted">Remove it and add it again with the right spelling.</p>' : `<div class="btnrow"><button type="button" class="btn small dark wretry" data-retry="${esc(c.name)}">Try again</button></div>`}`;
  } else {
    const p = e.picks;
    const parts = [];
    if (p.cheapest) {
      parts.push(`<div class="wcopies">${copyHtml(p.cheapest, { title: p.cheapest.style ? `Cheapest copy · ${p.cheapest.style}` : 'Cheapest copy' })}${p.cheapestGood ? copyHtml(p.cheapestGood, { title: 'Cheapest in good condition', cls: 'good' }) : ''}</div>`);
    } else {
      const o = e.online;
      parts.push(`<div class="wnone"><p><b>Not in stock ${esc(where())} right now.</b></p>
        ${o ? `<p>Online: <a href="${esc(safeUrl(o.url))}" target="_blank" rel="noopener">TCGplayer US$${o.usd.toFixed(2)}</a>${o.local != null ? ` (about ${esc(price(o.local))})` : ''}, ${esc(o.set)}. Shipping is extra.</p>` : ''}
        ${p.linkOnly.map(s => `<p><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">Search ${esc(s.name)}</a> (it blocks automatic stock checks)</p>`).join('')}</div>`);
    }
    if (p.alts.length) {
      parts.push(`<div class="walts"><h4>Alt arts in stock</h4><ul>${p.alts.map(altHtml).join('')}</ul>${p.moreAlts ? `<p class="muted">${p.moreAlts} more on the <a href="${esc(finder)}">finder page</a>.</p>` : ''}</div>`);
    } else if (p.cheapest || p.checked) {
      const styled = p.cheapest?.style || p.cheapestGood?.style;
      parts.push(`<p class="wnoalt muted">No ${styled ? 'other ' : ''}alt-art copies in stock ${esc(where())}.</p>`);
    }
    const notes = [];
    if (p.failed.length) notes.push(`Could not check ${p.failed.join(', ')} this time.`);
    if (p.unread.length) notes.push(`${p.unread.join(', ')} did not say which art some copies have, so those count as regular copies.`);
    if (e.printNote) notes.push(e.printNote);
    if (p.cheapest && p.linkOnly.length) notes.push(`${p.linkOnly.map(s => s.name).join(', ')} is not checked automatically.`);
    parts.push(`<p class="wfoot">${notes.map(esc).join(' ')}${notes.length ? ' ' : ''}<a href="${esc(finder)}">Every copy at every store</a></p>`);
    body = parts.join('');
  }
  return `<li class="wrow" data-card="${esc(c.name)}" data-state="${esc(st.state)}">${img}<div class="wbody">${head}${body}</div></li>`;
}

function render() {
  $('#wishEmpty').hidden = cards.length > 0;
  $('#wishSummary').hidden = cards.length === 0;
  $('#wishList').innerHTML = cards.map(rowHtml).join('');
  const done = cards.map(c => results.get(rk(c.name))).filter(s => s?.state === 'done').map(s => s.entry.picks);
  const t = totalOf(done);
  const out = done.filter(p => !p.cheapest).length;
  const errs = cards.map(c => ({ c, st: results.get(rk(c.name)) })).filter(x => x.st?.state === 'error');
  const listOf = (xs) => (xs.length > 4 ? `${xs.slice(0, 4).join(', ')} and ${xs.length - 4} more` : xs.join(', '));
  const notFound = errs.filter(x => x.st.notFound).map(x => x.c.name);
  const failed = errs.filter(x => !x.st.notFound).map(x => x.c.name);
  $('#wishSummary .wtotal').innerHTML = t.priced
    ? `Cheapest copies: <b>${esc(price(t.sum))}</b> for ${t.priced} of ${cards.length} card${cards.length === 1 ? '' : 's'}`
    : `${cards.length} card${cards.length === 1 ? '' : 's'} on your wishlist`;
  const ages = cards.map(c => results.get(rk(c.name))?.entry?.t).filter(Boolean);
  const oldest = ages.length ? Math.round((Date.now() - Math.min(...ages)) / 60000) : null;
  $('#wishSummary .wmeta').textContent = [
    out ? `${out} not in stock ${where()}` : '',
    notFound.length ? `No card called ${listOf(notFound)}` : '',
    failed.length && !busyHere() ? `Could not check ${listOf(failed)} (Try again on ${failed.length === 1 ? 'its row' : 'their rows'})` : '',
    oldest != null && oldest >= 1 ? `prices from up to ${oldest} min ago` : '',
  ].filter(Boolean).join(' · ');
  progress();
}

// ---------- actions ----------

$('#wishList').addEventListener('click', (ev) => {
  const rm = ev.target.closest('[data-remove]');
  if (rm) {
    const r = removeName(cards, rm.dataset.remove);
    if (!r.removed || !save(r.cards)) return;
    lastUndo = { card: r.removed, index: r.index };
    $('#wishUndo span').textContent = `Removed ${r.removed.name}.`;
    $('#wishUndo').hidden = false;
    render();
    $('#wishUndo button').focus();
    return;
  }
  const retry = ev.target.closest('[data-retry]');
  if (retry) enqueue([retry.dataset.retry], true);
});

$('#wishUndo button').addEventListener('click', () => {
  if (!lastUndo) return;
  if (save(restoreCard(cards, lastUndo.card, lastUndo.index))) {
    setStatus(`${lastUndo.card.name} is back on your wishlist.`);
    lastUndo = null;
    $('#wishUndo').hidden = true;
    render();
    checkMissing();
  }
});

function addFrom(names, how) {
  if (!names.length) return setStatus('No card names found. Put one card on each line.', true);
  const r = addNames(cards, names, how);
  if (!r.added.length && !r.over) return setStatus(r.already.length === 1 ? `${r.already[0]} is already on your wishlist.` : `All ${r.already.length} are already on your wishlist.`);
  if (!save(r.cards)) return;
  $('#wishUndo').hidden = true;
  setStatus([
    r.added.length === 1 ? `Added ${r.added[0]}.` : r.added.length ? `Added ${r.added.length} cards.` : '',
    r.already.length ? `${r.already.length} ${r.already.length === 1 ? 'was' : 'were'} already on it.` : '',
    r.over ? `${r.over} left out: the wishlist holds up to 300 cards.` : '',
  ].filter(Boolean).join(' '));
  enqueue(r.added);
  return true;
}

$('#wishAdd').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#wishInput').value.trim();
  if (name.length < 2) return;
  if (addFrom([name], 'typed')) $('#wishInput').value = '';
});

// One line with several commas is a list: names that hold a comma ("Cloud, Midgar Mercenary") are joined back
// when Scryfall knows them.
async function pastedNames(text) {
  const pieces = commaPieces(text);
  if (!pieces) return namesFromText(text);
  const pairs = pieces.slice(0, -1).map((p, i) => `${p}, ${pieces[i + 1]}`);
  let known = new Set();
  try {
    const r = await fetch('/api/cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: pairs }) });
    if (!r.ok) throw new Error('busy');
    const d = await r.json();
    known = new Set((d.cards || []).map(c => c.name.toLowerCase()));
  } catch {
    // Scryfall could not say: "Cloud, Midgar Mercenary" stays one card; a longer line is not guessed at.
    if (pieces.length === 2) return namesFromText(text);
    return null;
  }
  return namesFromText(splitCommaList(pieces, (n) => known.has(n.toLowerCase())).join('\n'));
}

$('#wishPasteGo').addEventListener('click', async () => {
  const btn = $('#wishPasteGo');
  btn.disabled = true;
  try {
    const names = await pastedNames($('#wishText').value);
    if (!names) setStatus('Scryfall is busy, so the names on that line could not be told apart. Try again in a minute, or put one card on each line.', true);
    else if (addFrom(names, 'pasted')) $('#wishText').value = '';
  } finally { btn.disabled = false; }
});

$('#wishCheck').addEventListener('click', () => {
  enqueue(cards.map(c => c.name), true);
});

$('#wishCopy').addEventListener('click', async () => {
  const text = cards.map(c => `1 ${results.get(rk(c.name))?.entry?.card?.name || c.name}`).join('\n');
  const box = $('#wishCopyText');
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
    await navigator.clipboard.writeText(text);
    box.hidden = true;
    setStatus(`Copied ${cards.length} card name${cards.length === 1 ? '' : 's'}, one per line, ready to paste into Moxfield or Moxgate.`);
  } catch {
    box.value = text;
    box.hidden = false;
    box.focus();
    box.select();
    setStatus('This browser would not copy for the page. The names are in the box below, selected: copy them from there.', true);
  }
});

let acTimer;
$('#wishInput').addEventListener('input', (e) => {
  clearTimeout(acTimer);
  const q = e.target.value.trim();
  if (q.length < 3) return;
  acTimer = setTimeout(async () => {
    try {
      const { names } = await (await fetch(`/api/autocomplete?q=${encodeURIComponent(q)}`)).json();
      $('#wishSuggest').innerHTML = (names || []).map(n => `<option value="${esc(n)}">`).join('');
    } catch { /* suggestions are optional */ }
  }, 250);
});

// Ticks in the deckbuilder (another tab) show up here straight away.
window.addEventListener('storage', (e) => {
  if (e.key !== WISH_KEY) return;
  load();
  render();
  checkMissing();
});

load();
render();
checkMissing();
