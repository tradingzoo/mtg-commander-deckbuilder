// Sealed and Deals pages of the card finder. Sealed: one request for the whole catalogue, then filter here.
// Singles (Deals page only): the server checks five cards per request, so the page asks for the batches a few at a
// time and adds deals as they arrive.
import { setupRegion, money } from './region.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let cur = 'th'; // currency of the loaded catalogue
const price = (n) => money(cur === 'th' && n != null ? Math.round(Number(n)) : n, cur);
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '#');
const SHOW = 60;

// Groups for the Type filter.
export function kindGroup(kind) {
  if (/-box$/.test(kind || '')) return 'box';
  if (/-pack$/.test(kind || '') || kind === 'prerelease') return 'pack';
  if (/^commander|deck-set/.test(kind || '')) return 'commander';
  if (/bundle/.test(kind || '')) return 'bundle';
  return 'other';
}

// Every word typed must appear in the title, store, set, type or (singles) printing.
export function matches(o, q) {
  const hay = `${o.title} ${o.store} ${o.set || ''} ${o.kindLabel || ''} ${o.detail || ''} ${o.ref?.name || ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

// Deals: only offers with a US price, at most `within` % over it, biggest discount first. Never a pre-order
// (not out yet), since a deal is something you can buy and take home today.
export function pick(offers, { q = '', kind = '', sort = 'price', within = 0, mode = 'sealed' } = {}) {
  let list = offers.filter(o => (!q || matches(o, q)) && (!kind || kindGroup(o.kind) === kind));
  // Nor one whose stock the shop's search couldn't confirm (see stockCheck in api/_sealed.js).
  if (mode === 'deals') list = list.filter(o => !o.preorder && !o.stockUnconfirmed && o.discountPct != null && o.discountPct >= -within);
  const by = mode === 'deals' || sort === 'discount'
    ? (a, b) => (b.discountPct ?? -1e9) - (a.discountPct ?? -1e9) || a.price - b.price
    : sort === 'name' ? (a, b) => a.title.localeCompare(b.title) || a.price - b.price : (a, b) => a.price - b.price;
  return list.sort(by);
}

// Half price or less against the US price: a real bargain (an out-of-print product, a store clearing stock) or a wrong match.
// Either way the row asks the reader to open the US price before buying.
export const BIG_GAP = 50;
export function bigGap(o) { return o.discountPct != null && o.discountPct >= BIG_GAP; }

function badge(o) {
  if (o.discountPct == null) return '';
  const pct = Math.abs(o.discountPct).toFixed(o.discountPct % 1 ? 1 : 0);
  const what = o.ref.source === 'msrp' ? 'MSRP' : 'US market';
  if (o.discountPct > 0) return `<span class="tag in">${pct}% under ${what}</span>`;
  if (o.discountPct === 0) return `<span class="tag in">At ${what}</span>`;
  return `<span class="tag out">${pct}% over ${what}</span>`;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2027-01-29" -> "29 Jan 2027"
export function dayText(iso) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || '');
  return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : '';
}
export function preorderTag(o) {
  if (!o.preorder) return '';
  return `<span class="tag mid">Pre-order${o.releases ? ` · out ${esc(dayText(o.releases))}` : ''}</span>`;
}

// The page's top line. Pre-orders are listed on Sealed but never counted as in stock.
export function statusText(mode, list, offers) {
  const onShelf = offers.filter(o => !o.preorder).length;
  if (mode === 'deals') return `${list.length} ${list.length === 1 ? 'deal' : 'deals'} out of ${onShelf} in stock`;
  const pre = list.filter(o => o.preorder).length;
  return `${list.length - pre} of ${onShelf} sealed products in stock${pre ? `, plus ${pre} ${pre === 1 ? 'pre-order' : 'pre-orders'} (not out yet)` : ''}`;
}

function offerHtml(o) {
  const single = !o.kindLabel; // singles carry the printing they were matched to instead of a product type
  const ref = o.ref
    ? `<small>US price: ${o.ref.source === 'msrp' ? 'MSRP' : 'TCGplayer market'} <a href="${esc(safeUrl(o.ref.url))}" target="_blank" rel="noopener">US$${o.ref.usd.toFixed(2)}</a>${(o.ref.local ?? o.ref.thb) ? ` ≈ ${esc(price(o.ref.local ?? o.ref.thb))}` : ''}${single && o.ref.name ? ` · ${esc(o.ref.name)}` : ''}</small>`
    // A US product was found, but its price is so far from the store's that the two may not be the same thing: name it, compare nothing.
    : o.far ? `<small>Not compared. Closest US product: <a href="${esc(safeUrl(o.far.url))}" target="_blank" rel="noopener">${esc(o.far.name)}</a>, US$${o.far.usd.toFixed(2)}${o.far.local ? ` ≈ ${esc(price(o.far.local))}` : ''}, far from this price.</small>`
    : '<small>No US price found</small>';
  const left = o.qty ? `<small>${esc(o.qty)} left</small>` : '';
  return `<li>
    <div><a href="${esc(safeUrl(o.url))}" target="_blank" rel="noopener">${esc(o.title)}</a>
      <small>${esc(o.store)}${o.area && o.area !== 'Bangkok' && o.area !== 'Brisbane' ? ` · ${esc(o.area)}` : ''} · ${esc(single ? (o.detail || 'Single') : o.kindLabel)}</small>
      ${ref}${preorderTag(o)}${badge(o)}${o.savedAt ? `<small>From the shop's last list, ${esc(agoText(o.savedAt))}</small>` : ''}${o.stockUnconfirmed ? '<small class="check">Stock not confirmed: check the shop before you go.</small>' : ''}${bigGap(o) ? '<small class="check">Big gap: open the US price to check it before you buy.</small>' : ''}</div>
    <div class="price">${esc(price(o.price))}${left}</div>
  </li>`;
}

// "3 h ago" for a time in the past.
export function agoText(iso, now = Date.now()) {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (!Number.isFinite(min)) return '';
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

// One shop in the Stores checked list. A shop that didn't answer but has a last good list shows that list's count
// and when it was read, with the reason under its name.
export function storeText(s, now = Date.now()) {
  if (s.linkOnly) return { right: 'Blocks checks · tap to browse', note: '' };
  const count = `${s.count} in stock${s.preorders ? ` + ${s.preorders} pre-order${s.preorders === 1 ? '' : 's'}` : ''}`;
  if (s.ok) {
    const notes = [s.partial === 'pages' ? 'Only its first 40 pages were read' : s.partial ? 'Only part of its list could be read in time' : '',
      s.unconfirmed ? `${s.unconfirmed} not confirmed in stock` : ''].filter(Boolean);
    return { right: count, note: notes.join(' · ') };
  }
  if (s.savedAt) return { right: count, note: `List from ${agoText(s.savedAt, now)}: ${(s.error || "didn't answer").replace(/^./, c => c.toLowerCase())} just now` };
  return { right: s.error || "Couldn't check", note: '' };
}

function storesHtml(stores) {
  return stores.map(s => { const t = storeText(s); return `<li><div><a href="${esc(safeUrl(s.page))}" target="_blank" rel="noopener">${esc(s.name)}</a><small>${esc(s.area)}</small>${t.note ? `<small>${esc(t.note)}</small>` : ''}</div>
    <div class="price"><small>${esc(t.right)}</small></div></li>`; }).join('');
}

// The status line's word on shops that didn't answer: shown from their last list, or not shown at all.
export function shopsNote(stores) {
  const old = stores.filter(s => !s.ok && !s.linkOnly && s.savedAt).length;
  const none = stores.filter(s => !s.ok && !s.linkOnly && !s.savedAt).length;
  return (old ? ` ${old === 1 ? "1 shop didn't" : `${old} shops didn't`} answer just now, so ${old === 1 ? 'its' : 'their'} last list is shown.` : '')
    + (none ? ` ${none === 1 ? "1 shop couldn't" : `${none} shops couldn't`} be checked (see Stores checked).` : '');
}

// The browser keeps each shop's last good Sealed list too, for when the server is fresh and has none: a shop that
// didn't answer and that the server has no list for gets this browser's copy (up to SAVED_DAYS old), marked with
// its time. Fresh lists (and newer server copies) replace the saved ones. Returns the data to show and what to save.
export const SAVED_KEY = 'cdb.sealed.v1';
export const SAVED_DAYS = 3;
export function mergeSaved(data, saved = {}, now = Date.now()) {
  const region = data.region === 'au' ? 'au' : 'th';
  const mine = { ...(saved[region] || {}) };
  const offers = [...data.offers];
  const stores = data.stores.map(s => {
    if (s.linkOnly) return s;
    const own = data.offers.filter(o => o.storeId === s.id);
    const at = s.ok ? data.checked : s.savedAt;
    // A list read only in part doesn't replace a whole one.
    const partial = !!(s.ok && s.partial);
    if (at && (!mine[s.id] || (Date.parse(at) >= Date.parse(mine[s.id].at) && (!partial || mine[s.id].partial)))) {
      const { id, name, site, area, page } = s;
      mine[s.id] = { at, count: s.count, preorders: s.preorders || 0, partial, store: { id, name, site, area, page }, offers: own.map(({ savedAt, ...o }) => o) };
      return s;
    }
    // Here the shop didn't answer and this browser's copy is newer than anything the server sent (or the server
    // sent nothing): show the browser's copy instead of the server's older one.
    const keep = mine[s.id];
    if (s.ok || !keep || now - Date.parse(keep.at) > SAVED_DAYS * 864e5) return s;
    for (let i = offers.length - 1; i >= 0; i--) if (offers[i].storeId === s.id) offers.splice(i, 1);
    offers.push(...keep.offers.map(o => ({ ...o, savedAt: keep.at })));
    const { preorders, ...rest } = s;
    return { ...rest, savedAt: keep.at, count: keep.count, ...(keep.preorders ? { preorders: keep.preorders } : {}) };
  });
  for (const [id, v] of Object.entries(mine)) if (now - Date.parse(v.at) > SAVED_DAYS * 864e5) delete mine[id];
  return { data: { ...data, offers, stores }, saved: { ...saved, [region]: mine, [`${region}Fx`]: data.fx || saved[`${region}Fx`] } };
}

// The whole request failed (the server took too long, or the phone is offline): the page is built from this
// browser's saved lists alone, each shop marked with its time. Null when there is nothing saved.
export function fromSaved(region, saved = {}, now = Date.now(), why = 'Not checked') {
  const mine = Object.values(saved[region] || {}).filter(v => v.store && now - Date.parse(v.at) <= SAVED_DAYS * 864e5);
  if (!mine.length) return null;
  return {
    region, currency: region === 'au' ? 'AUD' : 'THB', fx: saved[`${region}Fx`] || {}, checked: new Date(now).toISOString(), fromBrowser: true,
    stores: mine.map(v => ({ ...v.store, ok: false, savedAt: v.at, count: v.count, ...(v.preorders ? { preorders: v.preorders } : {}), error: why })),
    offers: mine.flatMap(v => v.offers.map(o => ({ ...o, savedAt: v.at }))),
  };
}
function withSaved(d) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}') || {}; } catch { saved = {}; }
  const r = mergeSaved(d, saved);
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(r.saved)); } catch { /* full or private mode: show it anyway */ }
  return r.data;
}

// Singles, one store in the Stores checked list: a short right-hand line (it never wraps) and a note under the name.
export function singlesStoreText(s) {
  if (s.linkOnly) return { right: 'Blocks checks · tap to browse', note: '' };
  if (s.searched && s.failed === s.searched) return { right: "Couldn't check", note: '' };
  const note = `${s.matched} matched to a US printing${s.failed ? ` · couldn't check ${s.failed} of ${s.searched} cards` : ''}`;
  return { right: `${s.copies} in stock`, note };
}

// Adds one batch's answer to the singles state: offers by store link + printing + price (a repeat is dropped), store counts summed.
export function addBatch(st, b) {
  Object.assign(st, { batches: b.batches, total: b.total, fx: b.fx || st.fx });
  st.day ||= b.day;
  for (const o of b.offers || []) st.offers.set(`${o.url}|${o.detail}|${o.price}|${o.ref?.name}`, o);
  for (const s of b.stores || []) {
    const t = st.stores.get(s.id);
    if (!t) { st.stores.set(s.id, { ...s }); continue; }
    for (const k of ['searched', 'failed', 'copies', 'matched']) t[k] += s[k] || 0;
  }
  st.cardsChecked += (b.cards || []).length;
}

export function singlesStatus(st, list, cur) {
  const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
  const checking = [...st.stores.values()].filter(s => !s.linkOnly);
  const storesText = `${n(checking.length || (cur === 'au' ? 4 : 7), 'store', 'stores')}`;
  const total = st.total || 100;
  if (!st.finished) return `Checking the top ${total} Commander cards at ${storesText}… ${Math.min(st.cardsChecked, total)} of ${total} cards done, ${n(list.length, 'deal', 'deals')} so far. A fresh check takes about 8 minutes in Thailand and 13 in Brisbane; deals show as they are found.`;
  const matched = [...st.offers.values()].length;
  const missed = total - st.cardsChecked;
  const short = checking.filter(s => s.failed > 0).map(s => s.name);
  const storeNote = short.length ? ` Not every card could be checked at ${short.join(', ')}: see Stores checked below.` : '';
  return `${n(list.length, 'deal', 'deals')} among ${n(matched, 'near-mint English copy', 'near-mint English copies')} matched to their US printing (top ${st.cardsChecked === total ? total : `${st.cardsChecked} of ${total}`} Commander cards, ${storesText}).${missed > 0 ? ` ${n(missed, 'card', 'cards')} couldn't be checked: try again in a minute.` : ''}${storeNote}`;
}

function start() {
  const MODE = document.body.dataset.mode; // "sealed" or "deals"
  let data = null;
  let singles = null; // { region, day, offers: Map, stores: Map, batches, total, cardsChecked, finished, fx }
  let gen = 0;
  let sealedLoading = false;        // bumps when a singles load is replaced (region switch), so an old load stops adding rows
  const whatBox = $('#what');
  const what = () => (whatBox?.querySelector('button[aria-pressed="true"]')?.value === 'singles' ? 'singles' : 'sealed');
  const region = setupRegion(() => {
    data = null; $('#offers').innerHTML = ''; $('#storeList').innerHTML = '';
    if (what() === 'sealed') $('#status').textContent = 'Loading sealed product…';
    load();
    if (what() === 'singles') { singles = null; loadSingles(); }
  });

  function showWhat() {
    const isSingles = what() === 'singles';
    for (const el of document.querySelectorAll('[data-w]')) el.hidden = el.dataset.w !== what();
    if ($('#kindBox')) $('#kindBox').hidden = isSingles;
    if (MODE === 'deals') $('#q').placeholder = isSingles ? 'Card, set or store' : 'Commander deck';
  }

  function render() {
    showWhat();
    if (what() === 'singles') return renderSingles();
    if (!data) return;
    cur = data.region === 'au' ? 'au' : 'th';
    $('#status').classList.remove('error');
    $('#storeList').innerHTML = storesHtml(data.stores);
    const opts = { q: $('#q').value.trim(), kind: $('#kind').value, sort: $('#sort')?.value, within: Number($('#within')?.value || 0), mode: MODE };
    const list = pick(data.offers, opts);
    $('#offers').innerHTML = list.length
      ? `<div class="card"><ul class="listings offers">${list.slice(0, SHOW).map(offerHtml).join('')}</ul></div>`
      : `<div class="card"><p class="note">${MODE === 'deals' ? 'No sealed product at or below the US price right now' : 'Nothing in stock matches that'}${opts.q || opts.kind ? ' with these filters' : ''}.</p></div>`;
    $('#more').hidden = list.length <= SHOW;
    $('#more').textContent = `Showing ${SHOW} of ${list.length}. Search to narrow it down.`;
    const priced = data.offers.filter(o => o.ref && !o.preorder).length;
    const usd = data.fx.usdToLocal ?? data.fx.usdToThb;
    const rate = usd ? ` US$1 = ${cur === 'au' ? 'A$' : '฿'}${usd.toFixed(2)}.` : ' No exchange rate right now, so no US comparison.';
    const oldNote = data.fromBrowser ? " Couldn't reach the shops just now, so this is the last list this browser saw. Try again in a minute." : shopsNote(data.stores);
    $('#status').textContent = MODE === 'deals'
      ? `${statusText(MODE, list, data.offers)} (${priced} with a US price).${rate}${oldNote}`
      : `${statusText(MODE, list, data.offers)}.${rate}${oldNote}`;
  }

  function renderSingles() {
    if (!singles) return;
    cur = singles.region;
    $('#status').classList.toggle('error', !!singles.error);
    if (singles.error) {
      $('#status').textContent = 'Could not check singles right now. Try again in a minute.';
      $('#offers').innerHTML = ''; $('#more').hidden = true; $('#storeList').innerHTML = '';
      return;
    }
    const opts = { q: $('#q').value.trim(), within: Number($('#within')?.value || 0), mode: 'deals' };
    const list = pick([...singles.offers.values()], opts);
    $('#offers').innerHTML = list.length
      ? `<div class="card"><ul class="listings offers">${list.slice(0, SHOW).map(offerHtml).join('')}</ul></div>`
      : `<div class="card"><p class="note">${singles.finished ? `No singles at or below the US price right now${opts.q ? ' with these filters' : ''}.` : 'No deals yet. Still checking the stores…'}</p></div>`;
    $('#more').hidden = list.length <= SHOW;
    $('#more').textContent = `Showing ${SHOW} of ${list.length}. Search to narrow it down.`;
    const usd = singles.fx?.usdToLocal;
    const rate = usd ? ` US$1 = ${cur === 'au' ? 'A$' : '฿'}${usd.toFixed(2)}.` : (singles.fx ? ' No exchange rate right now, so no US comparison.' : '');
    $('#status').textContent = `${singlesStatus(singles, list, cur)}${singles.finished ? rate : ''}`;
    $('#storeList').innerHTML = [...singles.stores.values()].map(s => { const t = singlesStoreText(s); return `<li><div><a href="${esc(safeUrl(s.page))}" target="_blank" rel="noopener">${esc(s.name)}</a><small>${esc(s.area)}</small>${t.note ? `<small>${esc(t.note)}</small>` : ''}</div>
      <div class="price"><small>${esc(t.right)}</small></div></li>`; }).join('');
  }

  async function getBatch(n, want, day) {
    const u = `/api/singles?batch=${n}${want === 'au' ? '&region=au' : ''}${day ? `&day=${day}` : ''}`;
    for (let tryNo = 0; tryNo < 2; tryNo++) {
      try {
        const r = await fetch(u);
        if (r.ok) return await r.json();
      } catch { /* try once more */ }
    }
    return null;
  }

  // Two batches at a time (gentle on the stores); each is cached on the server for 6 hours, so a later visit fills in fast.
  async function loadSingles() {
    const want = region();
    if (singles && singles.region === want && !singles.error) return render();
    const my = ++gen;
    singles = { region: want, day: null, offers: new Map(), stores: new Map(), batches: 0, total: 0, cardsChecked: 0, finished: false, fx: null };
    $('#offers').innerHTML = ''; $('#storeList').innerHTML = '';
    render();
    const first = await getBatch(0, want, null);
    if (my !== gen) return;
    if (!first) { singles.error = true; return render(); }
    addBatch(singles, first);
    render();
    let next = 1;
    await Promise.all([0, 1].map(async () => {
      while (next < singles.batches) {
        const b = await getBatch(next++, want, singles.day);
        if (my !== gen) return;
        if (b) addBatch(singles, b);
        if (what() === 'singles') render();
      }
    }));
    if (my !== gen) return;
    singles.finished = true;
    render();
  }

  async function load() {
    const want = region();
    sealedLoading = true;
    if (what() === 'sealed') $('#status').classList.remove('error');
    try {
      const r = await fetch(`/api/sealed${want === 'au' ? '?region=au' : ''}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
      if (want !== region()) return; // switched region while this was loading (that load clears the flag)
      data = withSaved(d);
      sealedLoading = false;
      if (what() === 'sealed') render();
    } catch (e) {
      if (want === region()) sealedLoading = false;
      // Nothing from the server: show this browser's saved lists, if it has any.
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}') || {}; } catch { saved = {}; }
      const old = want === region() ? fromSaved(want, saved, Date.now(), "Couldn't check just now") : null;
      if (old) { data = old; if (what() === 'sealed') render(); return; }
      if (what() !== 'sealed') return;
      $('#status').textContent = `${e.message}. Try again in a minute.`;
      $('#status').classList.add('error');
    }
  }

  function setWhat(v, push = true) {
    for (const b of whatBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === v));
    if (push) {
      const u = new URL(location.href);
      if (v === 'singles') u.searchParams.set('what', 'singles'); else u.searchParams.delete('what');
      history.replaceState(null, '', u.pathname + u.search);
    }
    if (v === 'singles') loadSingles();
    else if (data) render();
    else { showWhat(); $('#offers').innerHTML = ''; $('#storeList').innerHTML = ''; $('#status').classList.remove('error'); $('#status').textContent = 'Loading sealed product…'; if (!sealedLoading) load(); }
  }

  const p = new URLSearchParams(location.search);
  if (p.get('q')) $('#q').value = p.get('q');
  let t;
  $('#filters').addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 150); });
  $('#filters').addEventListener('change', render);
  if (whatBox) {
    for (const b of whatBox.querySelectorAll('button')) b.addEventListener('click', () => { if (b.value !== what()) setWhat(b.value); });
    if (p.get('what') === 'singles') setWhat('singles', false);
  }
  load();
}

if (typeof document !== 'undefined' && document.querySelector('#filters')) start();
