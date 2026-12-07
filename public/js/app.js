import {
  TYPE_ORDER, ROLE_ORDER, parseDecklist, parseDeckSections, slugFromInput, filtersFromInput, summarize, frontFace, lookup,
} from './classify.js';
import { BRACKETS, bracketById, bracketSignals } from './brackets.js';
import { tagLabel, TAGS, bracketWarning } from './combos.js';
import { showSwaps } from './swaps-view.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const cardCache = new Map();   // lowercase name -> card
// theme: an EDHREC theme ("direction") slug such as "equipment", or '' for all decks. It belongs to one commander
// (themeFor), so a search for another commander starts from all decks again.
const state = { avg: null, mine: null, commander: null, open: new Set(), cross: null, theme: '', themeFor: '' };

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

function busyInBlock(msg) {
  const pick = document.querySelector('#swapsTheme');
  if (!pick) return;
  let p = document.querySelector('#swapsBusy');
  if (!p) {
    p = document.createElement('p');
    p.id = 'swapsBusy';
    p.className = 'status swap-theme-note';
    p.setAttribute('role', 'status');
    (pick.closest('label') || pick).after(p);
  }
  p.textContent = msg;
}

function setStatus(el, msg, isError = false) {
  el.textContent = msg;
  el.classList.toggle('error', isError);
}

// Tells the deck tools (js/deck-tools.js: saved decks and deck prices) what has just happened on this page.
// They only listen; nothing here waits for them.
const announce = (name, detail = {}) => document.dispatchEvent(new CustomEvent(name, { detail }));

async function api(path, init) {
  const r = await fetch(path, init);
  let body = null;
  try { body = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) throw new Error(body?.error || `Request failed (${r.status})`);
  return body;
}

// Fetch only the cards we haven't seen yet.
async function loadCards(names) {
  const missing = [...new Set(names.map(frontFace))].filter(n => !cardCache.has(n.toLowerCase()));
  const notFound = [];
  for (let i = 0; i < missing.length; i += 250) {
    const { cards, not_found } = await api('/api/cards', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ names: missing.slice(i, i + 250) }),
    });
    for (const c of cards) {
      for (const k of [c.name, frontFace(c.name), c.requested]) if (k) cardCache.set(k.toLowerCase(), c);
    }
    notFound.push(...not_found);
  }
  return notFound;
}

// "A · B · C" as parts that wrap without leaving a dot hanging at the end of a line (.dots in style.css).
// The parts are HTML already; the dots a screen reader hears are real text, the ones on screen are drawn.
const dots = (parts) => `<span>${parts.map(x => `<span>${x}</span>`).join('<span class="sr"> · </span>')}</span>`;

// The commander names of an /api/edhrec answer: two for a partner pair.
// How the commander is named on the page: a partner pair as "A + B" (EDHREC writes "A // B", which reads like a two-faced card).
function shownName(data) {
  return data?.commanders?.length > 1 ? data.commanders.join(' + ') : (data?.commander?.name || data?.slug || '');
}

function commandersOf(data, fallback = '') {
  if (data?.commanders?.length) return data.commanders;
  const name = data?.commander?.name || fallback;
  return name ? [name] : [];
}

// Type/role summary plus bracket signals (Game Changers, extra turns, mass land denial).
function analyze(entries, commanders) {
  const s = summarize(entries, cardCache, commanders);
  s.signals = bracketSignals(entries, cardCache, lookup);
  Object.assign(s.lists, s.signals.lists);
  return s;
}

// "What to cut, what to add" (swaps-view.js): shown once there is a compared list, hidden until then.
// It is not awaited, so Compare and a new search show their own result first.
function swaps() {
  showSwaps(state.mine && state.mineDeck
    ? { data: state.commander, avg: state.avg, mine: state.mine, deck: state.mineDeck, cards: cardCache, loadCards, api, note: state.themeNote || '' }
    : null);
}

// ---------- search ----------

let acTimer;
$('#commander').addEventListener('input', (e) => {
  clearTimeout(acTimer);
  const q = e.target.value.trim();
  if (q.length < 2 || /edhrec\.com/i.test(q)) return;
  acTimer = setTimeout(async () => {
    try {
      const { names } = await api(`/api/autocomplete?q=${encodeURIComponent(q)}`);
      $('#suggest').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
    } catch { /* suggestions are optional */ }
  }, 250);
});

$('#search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#commander').value;
  const slug = slugFromInput(input);
  // An EDHREC link such as .../commanders/dain-of-the-ancient-halls/upgraded sets the filters too.
  const linked = filtersFromInput(input);
  if (linked.bracket) $('#bracket').value = linked.bracket;
  if (linked.budget) $('#budget').value = linked.budget;
  const bracket = $('#bracket').value;
  const budget = $('#budget').value;
  const status = $('#status');
  if (!slug) return setStatus(status, 'Enter a commander name.', true);

  const theme = state.themeFor === slug ? state.theme : '';
  $('#go').disabled = true;
  setStatus(status, theme ? 'Getting that direction\'s average deck from EDHREC…' : 'Getting the average deck from EDHREC…');
  // A direction picked in the suggestions block: say so there too, where the reader is (the top of the page is
  // out of sight). The block draws again when the search is done, which takes this line away.
  if (state.themeJump && state.mine) busyInBlock(theme ? 'Getting that direction\'s average deck from EDHREC…' : 'Getting the average deck for all decks from EDHREC…');
  let ok = false;
  try {
    const params = new URLSearchParams({ slug });
    if (bracket) params.set('bracket', bracket);
    if (budget) params.set('budget', budget);
    if (theme) params.set('theme', theme);
    const data = await api(`/api/edhrec?${params}`);

    const entries = parseDecklist(data.deck.join('\n'));
    setStatus(status, `Looking up ${entries.length} cards on Scryfall…`);
    const missing = await loadCards(entries.map(x => x.name));

    state.commander = data;
    state.themeNote = '';
    state.avg = analyze(entries, commandersOf(data, input));
    state.open.clear();
    state.cross = null;
    $('#cross').innerHTML = '';
    setStatus($('#crossStatus'), '');
    // An emptied paste box means that deck is gone: a new search does not keep comparing it.
    if (!$('#mydeck').value.trim()) { state.mine = null; state.mineEntries = null; setStatus($('#compareStatus'), ''); }
    if (state.mineEntries) state.mine = analyze(state.mineEntries, state.mineOwnCommander ? [] : commandersOf(data, input));
    store.set('last', { input, bracket, budget });

    render();
    swaps();
    setStatus(status, missing.length ? `Done. ${missing.length} card(s) not found on Scryfall: ${missing.slice(0, 5).join(', ')}` : '');
    $('#results').hidden = false;
    $('#sectionLinks').hidden = false;   // the header links only work once the sections exist
    // A new direction picked in the suggestions block keeps the reader there; a new search goes to the top of the results.
    (state.themeJump && state.mine ? $('#swaps') : $('#results')).scrollIntoView({ behavior: 'smooth', block: 'start' });
    ok = true;
    announce('deck:average', { data, entries, input, cards: cardCache, hasMine: !!state.mine });
  } catch (err) {
    setStatus(status, err.message, true);
    // A direction EDHREC has no page for: stay on the one on screen, and put the picker back to it.
    if (theme && state.commander) { state.theme = state.commander.theme || ''; state.themeNote = err.message; swaps(); }
  } finally {
    document.querySelector('#swapsBusy')?.remove();
    state.themeJump = false;
    $('#go').disabled = false;
    announce('deck:search-end', { ok });
  }
});

// "2 sideboard or maybeboard cards and 1 commander left out", or '' when the paste had neither.
// `trimmed`: copies of the searched commander taken out of a plain list (one with no Commander section, like a Moxfield export).
function leftOutNote(deck, trimmed = 0) {
  const count = (list) => list.reduce((n, e) => n + e.qty, 0);
  const side = count(deck.side), cmd = count(deck.commanders) + trimmed;
  const bits = [
    side ? `${side} sideboard or maybeboard card${side === 1 ? '' : 's'}` : '',
    cmd ? `${cmd} commander${cmd === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  return bits.length ? ` (${bits.join(' and ')} left out)` : '';
}

$('#compare').addEventListener('click', async () => {
  const status = $('#compareStatus');
  // Only the main deck is compared: a sideboard or maybeboard is not part of the 99, and neither is the commander.
  const deck = parseDeckSections($('#mydeck').value, commandersOf(state.commander));
  const entries = deck.main;
  if (!entries.length) {
    const other = deck.commanders.length || deck.side.length;
    return setStatus(status, other ? 'Only a commander or sideboard was found. Paste the main deck too.' : 'Paste a decklist first.', true);
  }
  $('#compare').disabled = true;
  setStatus(status, `Looking up ${entries.length} cards…`);
  let ok = false;
  try {
    const missing = await loadCards(entries.map(x => x.name));
    state.mineEntries = entries;
    state.mineDeck = deck;
    // A paste with its own Commander section has already had the commander taken out of the main deck.
    state.mineOwnCommander = deck.commanders.length > 0;
    state.mine = analyze(entries, state.mineOwnCommander ? [] : commandersOf(state.commander));
    render();
    if (state.cross) renderCross();
    swaps();
    const trimmed = entries.reduce((n, e) => n + e.qty, 0) - state.mine.total;
    setStatus(status, `Compared ${state.mine.total} cards${leftOutNote(deck, trimmed)}.` + (missing.length ? ` Not found: ${missing.slice(0, 5).join(', ')}` : ''));
    $('#table').scrollIntoView({ behavior: 'smooth', block: 'start' });
    ok = true;
    announce('deck:compared', { deck, summary: state.mine, cards: cardCache });
  } catch (err) {
    setStatus(status, err.message, true);
  } finally {
    $('#compare').disabled = false;
    announce('deck:compare-end', { ok });
  }
});

// ---------- combos (Commander Spellbook) ----------

$('#combosGo').addEventListener('click', async () => {
  const status = $('#combosStatus');
  const sections = parseDeckSections($('#mydeck').value, commandersOf(state.commander));
  const deck = { commanders: sections.commanders.map(e => e.name), main: sections.main.map(e => e.name), side: sections.side.map(e => e.name) };
  const commanders = deck.commanders.length ? deck.commanders : commandersOf(state.commander);
  if (!deck.main.length) {
    const other = deck.commanders.length || deck.side.length;
    return setStatus(status, other ? 'Only a commander or sideboard was found. Paste the main deck too.' : 'Paste a decklist first.', true);
  }
  $('#combosGo').disabled = true;
  setStatus(status, 'Checking Commander Spellbook for combos…');
  try {
    const data = await api('/api/combos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commanders, main: deck.main, side: deck.side }),
    });
    // Prices for the missing cards come from Scryfall. They're optional, so a failure is ignored.
    const missing = [...new Set(data.almost.flatMap(c => c.missing))];
    if (missing.length) await loadCards(missing).catch(() => {});
    renderCombos(data);
    const n = data.included.length;
    setStatus(status, `${n} combo${n === 1 ? '' : 's'} in your deck, ${data.almost_total} one card away.`);
  } catch (err) {
    setStatus(status, err.message, true);
  } finally {
    $('#combosGo').disabled = false;
  }
});

function price(name) {
  const p = lookup(cardCache, name)?.price_usd;
  return p ? `$${Number(p).toFixed(2)}` : '';
}

function comboItem(c, bracketNumber) {
  const miss = new Set(c.missing);
  const cards = c.cards.map(n => (miss.has(n) ? `<span class="miss">+ ${esc(n)}</span>` : esc(n))).join(' · ');
  const tone = TAGS[c.tag]?.tone || '';
  const warn = bracketWarning(c, bracketNumber);
  const extra = c.missing.map(n => {
    const bits = [price(n), c.in_sideboard.includes(n) ? 'in your sideboard' : ''].filter(Boolean);
    return bits.length ? `${esc(n)}: ${esc(bits.join(', '))}` : '';
  }).filter(Boolean).join(' · ');
  const needs = c.prerequisites ? c.prerequisites.split(/\r?\n/)[0] : '';
  const pics = c.cards.map((n, i) => `<figure class="${miss.has(n) ? 'add' : ''}">
      <img src="${esc(c.images?.[i] || '')}" alt="${esc(n)}" loading="lazy" width="146" height="204">
      ${miss.has(n) ? '<figcaption>Add</figcaption>' : ''}</figure>`).join('');
  return `<div class="card combo">
    <div class="pics">${pics}</div>
    <h3>${cards}</h3>
    <ul>${c.results.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    ${needs ? `<p class="pre">Needs: ${esc(needs)}</p>` : ''}
    ${warn ? `<p class="warn">${esc(warn)}</p>` : ''}
    <div class="meta"><span class="tag ${tone}">${esc(tagLabel(c.tag))}</span>
      ${extra ? `<span>${extra}</span>` : ''}
      <span>${c.popularity.toLocaleString()} decks</span>
      ${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">Steps</a>` : ''}</div>
  </div>`;
}

function renderCombos(data) {
  const bracketNumber = bracketById($('#bracket').value)?.number || null;
  const SHOW = 8;
  const item = (c) => comboItem(c, bracketNumber);
  const list = (items) => items.slice(0, SHOW).map(item).join('')
    + (items.length > SHOW
      ? `<details class="more"><summary>${items.length - SHOW} more</summary><div class="stack">${items.slice(SHOW).map(item).join('')}</div></details>`
      : '');
  const deckTag = data.deck_tag
    ? `<p class="note">Spellbook rates this list <span class="tag ${TAGS[data.deck_tag]?.tone || ''}">${esc(tagLabel(data.deck_tag))}</span>. Its tags are its own estimate, not the official brackets.</p>`
    : '';
  $('#combos').innerHTML = `
    <div class="head"><p class="eyebrow">Combos you have</p></div>
    ${data.included.length ? list(data.included) : '<p class="muted">No complete combos in this list.</p>'}
    <div class="head"><p class="eyebrow">One card away</p><p class="muted">The card to add is marked +. Cards already in your sideboard come first.</p></div>
    ${data.almost.length ? list(data.almost) : '<p class="muted">Nothing one card away.</p>'}
    ${data.almost_total > data.almost.length ? `<p class="note">Showing the top ${data.almost.length} of ${data.almost_total}.</p>` : ''}
    ${deckTag}`;
}

// ---------- render ----------

const TYPE_LABELS = {
  Land: 'Lands', Creature: 'Creatures', Instant: 'Instants', Sorcery: 'Sorceries', Artifact: 'Artifacts',
  Enchantment: 'Enchantments', Planeswalker: 'Planeswalkers', Battle: 'Battles', Other: 'Unknown / other',
};

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

function diffCell(avg, mine, warnWhenShort) {
  if (mine == null) return '<td class="n mine"></td>';
  const d = mine - avg;
  const txt = d === 0 ? '0' : (d > 0 ? '+' : '') + fmt(d);
  let cls = '';
  if (!warnWhenShort) return `<td class="n mine">${txt}</td>`;
  if (d > 0) cls = 'diff-pos';
  if (d < 0) cls = warnWhenShort && d <= -3 ? 'diff-bad' : 'diff-neg';
  return `<td class="n mine ${cls}">${txt}</td>`;
}

// One list of metrics, shared by the main table and the cross-bracket table.
// get(summary) -> number. key = tap-to-list category. warn = flag big shortfalls.
function metrics(present = () => true) {
  const rows = [{ group: 'Card types' }];
  for (const t of TYPE_ORDER) {
    if ((t === 'Battle' || t === 'Other' || t === 'Planeswalker') && !present((s) => s.types[t])) continue;
    rows.push({ key: t, label: TYPE_LABELS[t], get: (s) => s.types[t], warn: t === 'Land' });
    if (t === 'Land') {
      rows.push({ sub: true, label: 'Basic', get: (s) => s.basics });
      rows.push({ sub: true, label: 'Non-basic', get: (s) => s.nonbasics });
      rows.push({ label: 'Non-land spells', get: (s) => s.spells });
    }
  }
  rows.push({ group: 'Roles (a card can count in more than one)' });
  for (const r of ROLE_ORDER) rows.push({ key: r, label: r, get: (s) => s.roles[r], warn: true });
  rows.push({ group: 'Bracket signals' });
  rows.push({ key: 'Game Changers', label: 'Game Changers', get: (s) => s.signals.counts.gameChangers });
  rows.push({ key: 'Extra turns', label: 'Extra turns', get: (s) => s.signals.counts.extraTurns });
  rows.push({ key: 'Mass land denial', label: 'Mass land denial', get: (s) => s.signals.counts.massLandDenial });
  rows.push({ label: 'Bracket floor', get: (s) => s.signals.floor.bracket });
  rows.push({ group: 'Totals' });
  rows.push({ label: 'Average mana value', get: (s) => Number(s.avgCmc.toFixed(2)) });
  rows.push({ label: 'Cards (excluding commander)', get: (s) => s.total });
  return rows;
}

function rowsSpec() {
  const a = state.avg, m = state.mine;
  return metrics((get) => get(a) || (m && get(m))).map(r => r.group ? r : {
    ...r, avg: r.get(a), mine: m ? r.get(m) : undefined,
  });
}

function cardList(title, list) {
  if (!list || !list.length) return '';
  const items = [...list].sort((x, y) => x.name.localeCompare(y.name))
    .map(c => `<li>${c.qty > 1 ? c.qty + '× ' : ''}${esc(c.name)}</li>`).join('');
  return `<h4>${esc(title)}</h4><ul>${items}</ul>`;
}

function render() {
  const { commander: data, avg, mine } = state;
  const c = data.commander;
  const pips = (c.color_identity.length ? c.color_identity : ['C']).map(x => `<span class="pip ${esc(x)}">${esc(x)}</span>`).join('');
  const b0 = bracketById(data.bracket);
  const BUDGET_LABELS = { budget: 'Budget', expensive: 'Expensive' };
  const themeName = data.theme ? ((data.themes || []).find(t => t.slug === data.theme)?.value || data.theme) : '';
  const filters = [b0 ? `Bracket ${b0.number} · ${b0.name}` : data.bracket, themeName ? `${themeName} decks` : '', BUDGET_LABELS[data.budget] || data.budget].filter(Boolean).join(' · ');
  $('#cmdr').innerHTML = `
    ${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : ''}
    <div>
      <h2>${esc(shownName(data))}</h2>
      <p><span class="pips">${pips}</span> ${c.num_decks ? `· ${Number(c.num_decks).toLocaleString()} decks on EDHREC` : ''}</p>
      <p class="dots">${dots([...(filters ? filters.split(' · ').map((f, i) => esc(i ? f : 'Filter: ' + f)) : []), `<a href="${esc(data.edhrec_url)}" target="_blank" rel="noopener">Open on EDHREC</a>`])}</p>
    </div>`;

  $('#table').classList.toggle('hide-mine', !mine);
  const html = [];
  for (const r of rowsSpec()) {
    if (r.group) { html.push(`<tr class="group"><td colspan="4">${esc(r.group)}</td></tr>`); continue; }
    const cls = r.sub ? 'sub' : r.key ? 'cat' : '';
    const open = r.key && state.open.has(r.key);
    // A real button, so the row opens from the keyboard and a screen reader hears "expanded".
    const label = r.key
      ? `<button type="button" class="rowbtn" aria-expanded="${open ? 'true' : 'false'}">${esc(r.label)} ›</button>`
      : esc(r.label);
    html.push(`<tr class="${cls}" ${r.key ? `data-key="${esc(r.key)}"` : ''}>
      <td>${label}</td><td class="n">${fmt(r.avg)}</td>
      <td class="n mine">${r.mine == null ? '' : fmt(r.mine)}</td>${diffCell(r.avg, r.mine, r.warn)}</tr>`);
    if (open) {
      const body = cardList('Average deck', avg.lists[r.key]) + (mine ? cardList('Your deck', mine.lists[r.key]) : '');
      html.push(`<tr class="cards"><td colspan="4">${body || '<em>No cards</em>'}</td></tr>`);
    }
  }
  $('#table tbody').innerHTML = html.join('');

  const s = data.edhrec_stats;
  $('#edhrecNote').textContent = s
    ? `EDHREC's own type averages: ${s.land ?? '?'} lands (${s.basic ?? '?'} basic), ${s.creature ?? '?'} creatures, ${s.instant ?? '?'} instants, ${s.sorcery ?? '?'} sorceries, ${s.artifact ?? '?'} artifacts, ${s.enchantment ?? '?'} enchantments.`
    : '';

  renderBracketNote();
  renderFacts();
  renderCurve();
}

// Facts strip under the hero, and the sticky bar on phones.
function renderFacts() {
  const { commander: data, avg } = state;
  const b = bracketById(data.bracket);
  const facts = [
    [data.commander.num_decks ? Number(data.commander.num_decks).toLocaleString() : '?', data.theme ? `${(data.themes || []).find(t => t.slug === data.theme)?.value || data.theme} decks averaged` : 'decks averaged'],
    [fmt(avg.types.Land), 'lands'],
    [fmt(avg.spells), 'non-land spells'],
    [avg.avgCmc.toFixed(2), 'average mana value'],
  ];
  $('#facts').innerHTML = `<div class="wrap">${facts.map(([v, l]) => `<div><b>${esc(v)}</b><small>${esc(l)}</small></div>`).join('')}</div>`;
  $('#mbarTitle').textContent = shownName(data);
  // The second half stays together, so on a narrow phone the line breaks between the two facts.
  $('#mbarSub').innerHTML = `<span class="dots">${dots([...(b ? [`Bracket ${b.number}`, esc(b.name)] : ['All brackets']), `average list: Bracket ${esc(avg.signals.floor.bracket)}+`])}</span>`;
  $('#mbar').hidden = false;
}

function floorText(who, sig) {
  const f = sig.floor;
  if (!f.reasons.length) return `${who}: nothing in the card list rules out Bracket 1.`;
  return `${who}: Bracket ${f.bracket} or higher, because of ${f.reasons.filter(r => r.bracket === f.bracket).map(r => r.why).join(' and ')}.`;
}

// What the selected bracket means, and where the card limits put each deck.
function renderBracketNote() {
  const { commander: data, avg, mine } = state;
  const b = bracketById(data.bracket);
  const lines = [];
  if (b) {
    const gc = b.limits.gameChangers === Infinity ? 'any number of Game Changers' : b.limits.gameChangers ? `up to ${b.limits.gameChangers} Game Changers` : 'no Game Changers';
    lines.push(`<p><strong>Bracket ${b.number} · ${esc(b.name)}.</strong> ${esc(b.summary)} ${b.minTurns ? `Expect at least ${b.minTurns} turns before anyone wins or loses.` : ''} Card limit: ${gc}.</p>`);
  }
  lines.push(`<p>${esc(floorText('Average deck', avg.signals))}</p>`);
  if (mine) lines.push(`<p>${esc(floorText('Your deck', mine.signals))}</p>`);
  lines.push('<p class="note">This is a floor from the card list only. It can\'t see two-card combos or how fast a deck really is, and the brackets also depend on intent, so a deck can belong higher.</p>');
  $('#bracketNote').innerHTML = lines.join('');
}

function renderCurve() {
  const { avg, mine } = state;
  const max = Math.max(1, ...avg.curve, ...(mine ? mine.curve : []));
  const bars = avg.curve.map((v, i) => {
    const h = (x) => Math.round((x / max) * 100);
    return `<div class="bar" title="Mana value ${i === 7 ? '7+' : i}: average ${v}${mine ? ', yours ' + mine.curve[i] : ''}">
      <div class="cols"><div class="b" style="height:${h(v)}%"></div>${mine ? `<div class="b mine" style="height:${h(mine.curve[i])}%"></div>` : ''}</div>
      <span>${v}${mine ? ' / ' + mine.curve[i] : ''}</span><span>${i === 7 ? '7+' : i}</span></div>`;
  }).join('');
  $('#curve').innerHTML = bars;
  let legend = document.querySelector('.legend');
  if (!legend) { legend = document.createElement('p'); legend.className = 'legend'; $('#curve').after(legend); }
  legend.innerHTML = `<i style="background:var(--brand-2)"></i>Average${mine ? '<i style="background:var(--accent)"></i>Yours' : ''}`;
}

// ---------- across brackets ----------

$('#crossGo').addEventListener('click', async () => {
  const data = state.commander;
  const status = $('#crossStatus');
  if (!data) return;
  $('#crossGo').disabled = true;
  setStatus(status, 'Getting all five bracket averages from EDHREC…');
  try {
    const results = await Promise.allSettled(BRACKETS.map(b => {
      const params = new URLSearchParams({ slug: data.slug, bracket: b.id });
      if (data.theme) params.set('theme', data.theme);
      if (data.budget) params.set('budget', data.budget);
      return api(`/api/edhrec?${params}`);
    }));
    const decks = results.map(r => (r.status === 'fulfilled' ? r.value : null));
    if (!decks.some(Boolean)) throw new Error(results[0].reason?.message || 'EDHREC has no bracket averages for this commander.');
    const entries = decks.map(d => (d ? parseDecklist(d.deck.join('\n')) : null));
    const names = entries.flatMap(e => (e ? e.map(x => x.name) : []));
    setStatus(status, `Looking up ${new Set(names).size} cards on Scryfall…`);
    await loadCards(names);
    state.cross = BRACKETS.map((b, i) => ({
      bracket: b,
      data: decks[i],
      summary: decks[i] ? analyze(entries[i], commandersOf(decks[i], data.commander.name)) : null,
    }));
    renderCross();
    const missing = BRACKETS.filter((b, i) => !decks[i]).map(b => b.name);
    setStatus(status, missing.length ? `EDHREC has no average deck for: ${missing.join(', ')}.` : '');
  } catch (err) {
    setStatus(status, err.message, true);
  } finally {
    $('#crossGo').disabled = false;
  }
});

// Rows whose average moves most between the lowest and highest bracket with data.
function biggestShifts(cols) {
  if (cols.length < 2) return '';
  const lo = cols[0], hi = cols[cols.length - 1];
  const out = [];
  for (const r of metrics()) {
    if (r.group || r.sub || r.label.startsWith('Bracket floor') || r.label.startsWith('Cards')) continue;
    const a = r.get(lo.summary), b = r.get(hi.summary);
    const big = r.label === 'Average mana value' ? Math.abs(b - a) >= 0.25 : Math.abs(b - a) >= 2;
    if (big) out.push({ label: r.label, a, b, d: Math.abs(b - a) / (r.label === 'Average mana value' ? 0.1 : 1) });
  }
  if (!out.length) return '';
  const items = out.sort((x, y) => y.d - x.d).slice(0, 6)
    .map(x => `<li>${esc(x.label)}: ${fmt(x.a)} → ${fmt(x.b)}</li>`).join('');
  return `<p class="note">Biggest shifts from Bracket ${lo.bracket.number} to ${hi.bracket.number}:</p><ul class="shifts">${items}</ul>`;
}

function renderCross() {
  const cols = state.cross.filter(c => c.summary);
  const mine = state.mine;
  const all = cols.map(c => c.summary).concat(mine ? [mine] : []);
  const sel = state.commander.bracket;
  // On phones the bracket names are shortened so all columns fit without scrolling sideways.
  const SHORT = { Exhibition: 'Exh.', Upgraded: 'Upg.', Optimized: 'Opt.' };
  const head = cols.map(c => `<th class="n${c.bracket.id === sel ? ' sel' : ''}" title="${esc(c.bracket.name)}">${c.bracket.number}<small><span class="long">${esc(c.bracket.name)}</span><span class="short" aria-hidden="true">${esc(SHORT[c.bracket.name] || c.bracket.name)}</span></small></th>`).join('')
    + (mine ? '<th class="n">You</th>' : '');
  const rows = [`<tr><td>Decks on EDHREC</td>${cols.map(c => `<td class="n">${c.data.commander.num_decks ? Number(c.data.commander.num_decks).toLocaleString() : '?'}</td>`).join('')}${mine ? '<td class="n"></td>' : ''}</tr>`];
  for (const r of metrics((get) => all.some(s => get(s)))) {
    if (r.group) { rows.push(`<tr class="group"><td colspan="${cols.length + 1 + (mine ? 1 : 0)}">${esc(r.group)}</td></tr>`); continue; }
    rows.push(`<tr class="${r.sub ? 'sub' : ''}"><td>${esc(r.label)}</td>${cols.map(c => `<td class="n${c.bracket.id === sel ? ' sel' : ''}">${fmt(r.get(c.summary))}</td>`).join('')}${mine ? `<td class="n mine-col">${fmt(r.get(mine))}</td>` : ''}</tr>`);
  }
  $('#cross').innerHTML = `<div class="scroll"><table class="cross"><thead><tr><th>Category</th>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>${biggestShifts(cols)}`;
  announce('deck:cross', { cross: state.cross, mine: state.mine, cards: cardCache });
}

$('#table').addEventListener('click', (e) => {
  const row = e.target.closest('tr.cat');
  if (!row) return;
  const k = row.dataset.key;
  state.open.has(k) ? state.open.delete(k) : state.open.add(k);
  const hadFocus = row.contains(document.activeElement);
  render();
  // The table is drawn again, so put the focus back on the row that was used.
  if (hadFocus) [...document.querySelectorAll('#table tr.cat')].find(r => r.dataset.key === k)?.querySelector('.rowbtn')?.focus({ preventScroll: true });
});


// ---------- start ----------

// Picking a direction (an EDHREC theme) compares against that theme's average deck: the search runs again with it.
// detail: { slug, value, count }; a null or empty slug means all decks.
document.addEventListener('cdb:theme', (e) => {
  if (!state.commander) return;
  state.theme = e.detail?.slug || '';
  state.themeFor = state.commander.slug;
  state.themeJump = true;
  $('#search').requestSubmit();
});

const last = store.get('last');
if (last) {
  $('#commander').value = last.input || '';
  $('#bracket').value = last.bracket || '';
  $('#budget').value = last.budget || '';
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
