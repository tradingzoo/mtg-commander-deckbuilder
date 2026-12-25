// Card finder page: type a card, see local store stock (Bangkok in baht, or Brisbane in Australian dollars), then online prices.
import { setupRegion, money } from './region.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lastName = '';
const region = setupRegion(() => { if (lastName) find(lastName); });
const where = () => (region() === 'au' ? 'Brisbane and Queensland' : 'Thai');
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '#');

function setStatus(msg, isError = false) {
  $('#status').textContent = msg;
  $('#status').classList.toggle('error', isError);
}

let acTimer;
$('#card').addEventListener('input', (e) => {
  clearTimeout(acTimer);
  const q = e.target.value.trim();
  if (q.length < 3) return;
  acTimer = setTimeout(async () => {
    try {
      const r = await fetch(`/api/autocomplete?q=${encodeURIComponent(q)}`);
      const { names } = await r.json();
      $('#suggest').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
    } catch { /* suggestions are optional */ }
  }, 250);
});

// "12% under US" / "8% over US": this copy against the TCGplayer price of the same printing and finish.
function usTag(l, cur) {
  if (!l.us) return '';
  const us = `US $${l.us.usd.toFixed(2)}${l.us.local != null ? ` ≈ ${money(l.us.local, cur)}` : ''}`;
  const a = (txt) => `<a href="${esc(safeUrl(l.us.url))}" target="_blank" rel="noopener" title="${esc(l.us.name)}">${esc(txt)}</a>`;
  // So far from this price that it may be another version: the printing is named, nothing is compared.
  if (l.us.far) return `<small class="us">Not compared. Closest US printing: ${a(l.us.name)}, ${esc(us)}, far from this price.</small>`;
  const link = `<small class="us">${a(us)}</small>`;
  if (l.vsUsPct == null) return link;
  const pct = Math.round(Math.abs(l.vsUsPct));
  const tag = !pct ? '<span class="tag in vs">At US price</span>'
    : l.vsUsPct > 0 ? `<span class="tag in vs">${pct}% under US</span>` : `<span class="tag out vs">${pct}% over US</span>`;
  return link + tag;
}

function storeHtml(s, cur) {
  const price = (n) => money(n, cur);
  if (s.linkOnly) {
    return `<div class="card store">
    <div class="store-top"><h3>${esc(s.name)}${s.area ? `<small class="area">${esc(s.area)}</small>` : ''}</h3><span class="tag link">Check their site</span></div>
    <p class="note">${esc(s.note || 'This store blocks automatic stock checks, so tap below to search it yourself.')}</p>
    <a class="note" href="${esc(safeUrl(s.searchUrl))}" target="_blank" rel="noopener">${s.note ? 'Open' : 'Search'} ${esc(s.site)}</a>
  </div>`;
  }
  const tag = !s.ok ? '<span class="tag err">Couldn\'t check</span>'
    : s.inStock ? `<span class="tag in">In stock · from ${esc(price(s.cheapest))}</span>`
      : '<span class="tag out">Not in stock</span>';
  const rows = s.listings.slice(0, 8).map(l => `
    <li class="${l.inStock ? '' : 'sold'}">
      <div><a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.name)}</a>
        <small>${esc([l.set, l.finish].filter(Boolean).join(' · '))}</small>${usTag(l, cur)}</div>
      <div class="price">${l.price != null ? esc(price(l.price)) : '–'}
        <small>${l.inStock ? (l.qty ? `${esc(l.qty)} left` : 'in stock') : 'sold out'}</small></div>
    </li>`).join('');
  let note = '';
  if (!s.ok) note = `<p class="note">${esc(s.error)}. Tap the link to search the store yourself.</p>`;
  else if (!s.listings.length && s.outOfStockCount) note = `<p class="note">They list ${s.outOfStockCount} matching ${s.outOfStockCount === 1 ? 'copy' : 'copies'}, all sold out right now.</p>`;
  else if (!s.listings.length) note = '<p class="note">No listing for this card.</p>';
  return `<div class="card store">
    <div class="store-top"><h3>${esc(s.name)}${s.area && s.area !== 'Bangkok' && s.area !== 'Brisbane' ? `<small class="area">${esc(s.area)}</small>` : ''}</h3>${tag}</div>
    ${rows ? `<ul class="listings">${rows}</ul>` : ''}${note}
    <a class="note" href="${esc(safeUrl(s.searchUrl))}" target="_blank" rel="noopener">Open ${esc(s.site)} search</a>
  </div>`;
}

function onlineHtml(o, links, cur) {
  const rate = cur === 'au' ? o.usdToAud : o.usdToThb;
  const thb = (usd) => (rate ? ` <small>≈ ${esc(money(cur === 'au' ? Math.round(usd * rate * 100) / 100 : Math.round(usd * rate), cur))}</small>` : '');
  const eurThb = (eur) => (rate && o.eurToUsd ? thb(eur * o.eurToUsd) : '');
  const rows = [];
  if (o.usd) rows.push(`<li><div><a href="${esc(safeUrl(o.usd.url))}" target="_blank" rel="noopener">TCGplayer</a><small>${esc(o.usd.set)} · US</small></div>
    <div class="price">$${o.usd.price.toFixed(2)}${thb(o.usd.price)}</div></li>`);
  if (o.eur) rows.push(`<li><div><a href="${esc(safeUrl(o.eur.url))}" target="_blank" rel="noopener">Cardmarket</a><small>${esc(o.eur.set)} · Europe</small></div>
    <div class="price">€${o.eur.price.toFixed(2)}${eurThb(o.eur.price)}</div></li>`);
  rows.push(`<li><div><a href="${esc(safeUrl(links.hareruya))}" target="_blank" rel="noopener">Hareruya</a><small>Japan · ships to ${cur === 'au' ? 'Australia' : 'Thailand'}</small></div><div class="price"><small>search</small></div></li>`);
  rows.push(`<li><div><a href="${esc(safeUrl(links.cardkingdom))}" target="_blank" rel="noopener">Card Kingdom</a><small>US</small></div><div class="price"><small>search</small></div></li>`);
  const note = cur === 'au'
    ? (o.usdToAud ? `<p class="note">Australian dollars at US$1 = A$${o.usdToAud.toFixed(2)}.</p>` : '')
    : (o.usdToThb ? `<p class="note">Baht at $1 = ฿${o.usdToThb.toFixed(2)}.</p>` : '');
  return `<ul class="listings">${rows.join('')}</ul>${note}`;
}

function render(d) {
  $('#cardHead').innerHTML = `${d.card.image ? `<img class="cardimg" src="${esc(d.card.image)}" alt="">` : ''}
    <div><h2>${esc(d.card.name)}</h2><p>${esc(d.card.type_line)}</p>
    <p><a href="${esc(safeUrl(d.card.scryfall_uri))}" target="_blank" rel="noopener">Scryfall</a></p></div>`;
  const cur = d.region === 'au' ? 'au' : 'th';
  $('#stores').innerHTML = d.stores.map(s => storeHtml(s, cur)).join('');
  $('#onlineList').innerHTML = onlineHtml(d.online, d.links, cur);
  $('#results').hidden = false;
}

async function find(name) {
  lastName = name;
  const r0 = region();
  $('#go').disabled = true;
  setStatus(`Checking ${where()} stores for ${name}…`);
  try {
    const r = await fetch(`/api/find?name=${encodeURIComponent(name)}${r0 === 'au' ? '&region=au' : ''}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
    if (r0 !== region()) return; // switched region while this was loading
    render(d);
    const checked = d.stores.filter(s => !s.linkOnly);
    const n = checked.filter(s => s.inStock).length;
    const place = r0 === 'au' ? 'around Brisbane' : 'in Thailand';
    setStatus(n ? `In stock at ${n} of ${checked.length} ${where()} stores.` : `Not in stock ${place} right now. Online prices are below.`);
    history.replaceState(null, '', `?card=${encodeURIComponent(d.card.name)}${r0 === 'au' ? '&region=au' : ''}`);
    $('#cardHead').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    $('#go').disabled = false;
  }
}

$('#find').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#card').value.trim();
  if (name) find(name);
});

const start = new URLSearchParams(location.search).get('card');
if (start) { $('#card').value = start; find(start); }
