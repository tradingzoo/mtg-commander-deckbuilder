// Sealed and Deals pages of the card finder. One request for the whole catalogue, then filter here.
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

// Every word typed must appear in the title, store, set or type.
export function matches(o, q) {
  const hay = `${o.title} ${o.store} ${o.set || ''} ${o.kindLabel}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

// Deals: only offers with a US price, at most `within` % over it, biggest discount first. Never a pre-order
// (not out yet), since a deal is something you can buy and take home today.
export function pick(offers, { q = '', kind = '', sort = 'price', within = 0, mode = 'sealed' } = {}) {
  let list = offers.filter(o => (!q || matches(o, q)) && (!kind || kindGroup(o.kind) === kind));
  if (mode === 'deals') list = list.filter(o => !o.preorder && o.discountPct != null && o.discountPct >= -within);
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
  const ref = o.ref
    ? `<small>US price: ${o.ref.source === 'msrp' ? 'MSRP' : 'TCGplayer market'} <a href="${esc(safeUrl(o.ref.url))}" target="_blank" rel="noopener">US$${o.ref.usd.toFixed(2)}</a>${(o.ref.local ?? o.ref.thb) ? ` ≈ ${esc(price(o.ref.local ?? o.ref.thb))}` : ''}</small>`
    // A US product was found, but its price is so far from the store's that the two may not be the same thing: name it, compare nothing.
    : o.far ? `<small>Not compared. Closest US product: <a href="${esc(safeUrl(o.far.url))}" target="_blank" rel="noopener">${esc(o.far.name)}</a>, US$${o.far.usd.toFixed(2)}${o.far.local ? ` ≈ ${esc(price(o.far.local))}` : ''}, far from this price.</small>`
    : '<small>No US price found</small>';
  const left = o.qty ? `<small>${esc(o.qty)} left</small>` : '';
  return `<li>
    <div><a href="${esc(safeUrl(o.url))}" target="_blank" rel="noopener">${esc(o.title)}</a>
      <small>${esc(o.store)}${o.area !== 'Bangkok' && o.area !== 'Brisbane' ? ` · ${esc(o.area)}` : ''} · ${esc(o.kindLabel)}</small>
      ${ref}${preorderTag(o)}${badge(o)}${bigGap(o) ? '<small class="check">Big gap: open the US price to check it before you buy.</small>' : ''}</div>
    <div class="price">${esc(price(o.price))}${left}</div>
  </li>`;
}

function storesHtml(stores) {
  return stores.map(s => `<li><div><a href="${esc(safeUrl(s.page))}" target="_blank" rel="noopener">${esc(s.name)}</a><small>${esc(s.area)}</small></div>
    <div class="price"><small>${s.linkOnly ? 'Blocks checks · tap to browse' : s.ok ? `${s.count} in stock${s.preorders ? ` + ${s.preorders} pre-order${s.preorders === 1 ? '' : 's'}` : ''}` : esc(s.error || "Couldn't check")}</small></div></li>`).join('');
}

function start() {
  const MODE = document.body.dataset.mode; // "sealed" or "deals"
  let data = null;
  const region = setupRegion(() => { data = null; $('#offers').innerHTML = ''; $('#storeList').innerHTML = ''; $('#status').textContent = 'Loading sealed product…'; load(); });

  function render() {
    if (!data) return;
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
    $('#status').textContent = MODE === 'deals'
      ? `${statusText(MODE, list, data.offers)} (${priced} with a US price).${rate}`
      : `${statusText(MODE, list, data.offers)}.${rate}`;
  }

  async function load() {
    const want = region();
    $('#status').classList.remove('error');
    try {
      const r = await fetch(`/api/sealed${want === 'au' ? '?region=au' : ''}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
      if (want !== region()) return; // switched region while this was loading
      cur = d.region === 'au' ? 'au' : 'th';
      data = d;
      $('#storeList').innerHTML = storesHtml(d.stores);
      render();
    } catch (e) {
      $('#status').textContent = `${e.message}. Try again in a minute.`;
      $('#status').classList.add('error');
    }
  }

  const p = new URLSearchParams(location.search);
  if (p.get('q')) $('#q').value = p.get('q');
  let t;
  $('#filters').addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 150); });
  $('#filters').addEventListener('change', render);
  load();
}

if (typeof document !== 'undefined' && document.querySelector('#filters')) start();
