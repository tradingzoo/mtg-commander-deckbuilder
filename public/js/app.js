import {
  TYPE_ORDER, ROLE_ORDER, parseDecklist, parseDeckSections, slugFromInput, filtersFromInput, summarize, frontFace, lookup,
} from './classify.js';
import { BRACKETS, bracketById, bracketSignals } from './brackets.js';
import { tagLabel, TAGS, bracketWarning } from './combos.js';
import { showSwaps } from './swaps-view.js';
import { MAX_LOVED, MAX_PICKS, TIE_WORDS, reasonLine, shortName, playedWithBoth, offColour, colourWords, tieWords, pairLinks, combosFor, pickReason, lesserPicks, PICK_MAX_SHARE, shareLine, tieLabel } from './love.js';
import { buildCore, moxgateText, moxfieldText, compareLists, GROUPS, isBasic } from './core.js';
import { readDecks, writeDecks, saveDeck, suggestName, STORE_KEY } from './saved-decks.js';
import { themeFromInput, shifts, definingCards, pct, SMALL_SAMPLE, TINY_SAMPLE, themeWord, mentions, gems, gemSource, interactiveTags, GEM_RULES, GEM_MIN_SAMPLE } from './directions.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const cardCache = new Map();   // lowercase name -> card
// theme: the chosen build direction (EDHREC theme slug) or null for all decks. all: the all-decks answer and
// summary at the same filters, kept while a direction is chosen so the page can say what the direction changes.
const state = { avg: null, mine: null, commander: null, open: new Set(), cross: null, theme: null, all: null };
// Set by a tap on a direction chip just before the search runs again; undefined = not a chip tap.
let nextTheme;
// Set by the example on the home screen: search like a typed name, in this direction.
let exampleTheme = null;

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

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
// own: a pasted deck's own Commander section, taken out of `entries` already: it still counts for the bracket
// (a Game Changer commander, or a commander that is half of a two-card combo), as the average deck's does.
function analyze(entries, commanders, own = []) {
  const s = summarize(entries, cardCache, commanders);
  s.signals = bracketSignals([...own, ...entries], cardCache, lookup);
  Object.assign(s.lists, s.signals.lists);
  return s;
}

// "What to cut, what to add" (swaps-view.js): shown once there is a compared list, hidden until then.
// It is not awaited, so Compare and a new search show their own result first.
function swaps() {
  showSwaps(state.mine && state.mineDeck
    ? { data: state.commander, avg: state.avg, mine: state.mine, deck: state.mineDeck, cards: cardCache, loadCards, api, note: state.themeNote || '',
        // With a direction picked: all decks' card numbers (the page already has them), for the tie test.
        allCards: Array.isArray(state.all?.data?.cards) ? state.all.data.cards : [] }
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
  // The direction: a chip tap, else one in an EDHREC link, else the one already chosen for this commander
  // (or remembered from the last visit). A different commander starts at all decks.
  // Opening a saved deck asks for the direction it was saved at, through the form's data-theme ('' = all decks).
  const fromChip = nextTheme !== undefined;
  const last = store.get('last');
  const asked = e.currentTarget.dataset.theme;
  delete e.currentTarget.dataset.theme;
  let theme = fromChip ? nextTheme
    : asked !== undefined ? asked
      : themeFromInput(input) || exampleTheme || (state.commander ? (state.commander.slug === slug ? state.theme : null)
        : (last?.theme && slugFromInput(last.input || '') === slug ? last.theme : null));
  theme = theme || null;
  nextTheme = undefined;
  exampleTheme = null;
  // A chip tap reports in the Direction card, where the person is looking; a search reports under the form.
  const status = fromChip ? $('#dirStatus') : $('#status');
  if (!slug) return setStatus(status, 'Enter a commander name.', true);

  $('#go').disabled = true;
  document.querySelectorAll('#dirChips button').forEach(b => { b.disabled = true; });
  setStatus(status, theme ? 'Getting this direction\'s decks from EDHREC…' : 'Getting the average deck from EDHREC…');
  let ok = false;
  try {
    const params = new URLSearchParams({ slug });
    if (bracket) params.set('bracket', bracket);
    if (budget) params.set('budget', budget);
    // All decks first: it lists the directions EDHREC has at these filters, and the page compares against it.
    let note = '';
    let data = await api(`/api/edhrec?${params}`);
    let allData = null;
    const themeName = (t) => (data.themes || []).concat(state.commander?.themes || []).find(x => x.slug === t)?.value
      || t.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    // A direction kept from another bracket or budget, or from an old link, that EDHREC has no decks for here.
    // missingTheme: the direction asked for that EDHREC has no decks for here, so the page shows all decks instead.
    let missingTheme = null;
    const goBack = (t) => { missingTheme = t; note = `EDHREC has no ${themeName(t)} decks for this commander${bracket || budget ? ' at these filters' : ''}, so this shows all decks.`; theme = null; };
    if (theme && !(data.themes || []).some(t => t.slug === theme)) goBack(theme);
    if (theme) {
      const themed = new URLSearchParams(params);
      themed.set('theme', theme);
      try {
        allData = data;
        data = await api(`/api/edhrec?${themed}`);
      } catch (err) {
        if (!/no ".*" decks/i.test(err.message)) throw err;
        data = allData; allData = null; goBack(theme);
      }
    }

    const entries = parseDecklist(data.deck.join('\n'));
    const allEntries = allData ? parseDecklist(allData.deck.join('\n')) : [];
    setStatus(status, `Looking up ${new Set([...entries, ...allEntries].map(x => x.name)).size} cards…`);
    const missing = await loadCards([...entries, ...allEntries].map(x => x.name));
    // Pictures for the cards that define the direction (some are not in either average deck).
    if (allData) await loadCards(definingCards(data.cards, allData.cards, { exclude: commandersOf(data, input), allDecks: Number(allData.commander.num_decks) || 0 }).map(c => c.name)).catch(() => []);
    if (state.commander?.slug !== data.slug) dirAll = false;
    // Every hidden-gem candidate is looked up, so the "interactive" switch filters the whole list.
    setStatus(status, 'Looking up the hidden gems…');
    await loadCards(gemCandidates(data, allData, input).map(c => c.name)).catch(() => []);
    gemsShown = GEMS_STEP;

    state.commander = data;
    state.lastInput = input;
    state.theme = theme || null;
    state.all = allData ? { data: allData, entries: allEntries, summary: analyze(allEntries, commandersOf(allData, input)) } : null;
    state.avgEntries = entries;
    state.avg = analyze(entries, commandersOf(data, input));
    state.open.clear();
    state.cross = null;
    $('#cross').innerHTML = '';
    setStatus($('#crossStatus'), '');
    // An emptied paste box means that deck is gone: a new search does not keep comparing it.
    if (!$('#mydeck').value.trim()) { state.mine = null; state.mineEntries = null; state.mineDeck = null; setStatus($('#compareStatus'), ''); }
    if (state.mineEntries) state.mine = analyze(state.mineEntries, state.mineOwnCommander ? [] : commandersOf(data, input), state.mineDeck?.commanders || []);
    store.set('last', { input, bracket, budget, theme: state.theme });

    render();
    // A direction EDHREC has no decks for: the cut and add block says so beside its own picker too.
    state.themeNote = note;
    swaps();
    if (fromChip) setStatus($('#status'), '');
    // The fallback note goes in the Direction card only, where the page scrolls to.
    setStatus(status, [fromChip ? note : '', missing.length ? `${missing.length} card(s) not found: ${missing.slice(0, 5).join(', ')}` : ''].filter(Boolean).join(' '));
    if (!fromChip) setStatus($('#dirStatus'), note);
    $('#tryExample').hidden = true;   // the example is for an empty page
    $('#results').hidden = false;
    $('#sectionLinks').hidden = false;   // the header links only work once the sections exist
    if (!fromChip) $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    ok = true;
    announceTheme();
    announce('deck:average', { data, entries, input, cards: cardCache, hasMine: !!state.mine, missingTheme });
  } catch (err) {
    setStatus(status, err.message, true);
  } finally {
    $('#go').disabled = false;
    document.querySelectorAll('#dirChips button').forEach(b => { b.disabled = false; });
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
    const missing = await loadCards([...deck.commanders, ...entries].map(x => x.name));
    state.mineEntries = entries;
    state.mineDeck = deck;
    // A paste with its own Commander section has already had the commander taken out of the main deck.
    state.mineOwnCommander = deck.commanders.length > 0;
    state.mine = analyze(entries, state.mineOwnCommander ? [] : commandersOf(state.commander), deck.commanders);
    render();
    if (state.cross) renderCross();
    swaps();
    const trimmed = entries.reduce((n, e) => n + e.qty, 0) - state.mine.total;
    setStatus(status, `Compared ${state.mine.total} cards${leftOutNote(deck, trimmed)}.` + (missing.length ? ` Not found: ${missing.slice(0, 5).join(', ')}` : ''));
    // A one-tap deck plan run lands on the plan once it is ready (plan-view.js): no scroll to the table first.
    if (!window.cdbPlanRun) $('#table').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  rows.push({ key: 'Fast mana', label: 'Fast mana', sub: true, get: (s) => s.signals.counts.fastMana });
  rows.push({ key: 'Two-card combos', label: 'Two-card combos', get: (s) => s.signals.counts.twoCardCombos });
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
  const filters = [b0 ? `Bracket ${b0.number} · ${b0.name}` : data.bracket, BUDGET_LABELS[data.budget] || data.budget, themeLabel() && `Direction: ${themeLabel()}`].filter(Boolean).join(' · ');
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
  renderDirection();
  renderLove();
  renderGems();
  renderCore();
}

// ---------- hidden gems ----------

const GEMS_STEP = 12;
// A share with one decimal under 20%, so 14.9% never reads as the 15% limit.
const share1 = (x) => (x < 0.2 ? `${(Math.floor(x * 1000) / 10).toFixed(1).replace(/\.0$/, '')}%` : pct(x));
let gemsShown = GEMS_STEP;

// The gem candidates for an answer: the direction's own card stats when it has enough decks, else all decks'.
function gemCandidates(data, allData, input = '') {
  const themeDecksNow = Number(data.commander?.num_decks) || 0;
  const src = gemSource({ theme: data.theme, themeDecks: themeDecksNow, themeCards: data.cards, allCards: allData ? allData.cards : data.cards });
  return gems(src.cards, { exclude: commandersOf(data, input) }).map(g => ({ ...g, fromAll: src.fromAll }));
}

function renderGems() {
  const data = state.commander;
  const list = gemCandidates(data, state.all?.data);
  const colours = (data.commander.color_identity || []).join('/') || 'colourless';
  const n = themeDecks();
  const allN = state.all ? state.all.data.commander.num_decks : data.commander.num_decks;
  const label = themeLabel();
  const b = bracketById(data.bracket);
  const fromAll = list[0]?.fromAll;
  const where = label && !fromAll ? `${label} decks` : `${b ? `Bracket ${b.number} ` : ''}decks`;
  $('#gemsLede').textContent = `Cards played in under ${pct(GEM_RULES.maxShare)} of ${data.commander.name || 'this commander'} ${where}, that still show up far more with it than in other ${colours} decks. Best fit first, never most played.`;
  $('#gemsNote').textContent = label && fromAll
    ? `${label} has only ${n} deck${n === 1 ? '' : 's'}${b ? ` at Bracket ${b.number}` : ''}, too few to find gems in, so these come from all ${Number(allN || 0).toLocaleString()} ${b ? `Bracket ${b.number} ` : ''}decks.`
    : '';
  const mine = new Set((state.mineEntries || []).map(e => frontFace(e.name).toLowerCase()));
  const onlyInteractive = $('#gemsInteractive').checked;
  const rows = list.map(g => ({ ...g, card: lookup(cardCache, g.name) })).map(g => ({ ...g, tags: interactiveTags(g.card) }))
    .filter(g => !onlyInteractive || g.tags.length);
  const shown = rows.slice(0, gemsShown);
  const where2 = label && !fromAll ? `${label} decks` : `${b ? `Bracket ${b.number} ` : ''}decks`;
  $('#gemsList').innerHTML = shown.length ? shown.map(g => {
    const c = g.card;
    const img = c?.image ? `<img src="${esc(c.image)}"${c.image_normal ? ` srcset="${esc(c.image)} 146w, ${esc(c.image_normal)} 488w" sizes="(max-width: 480px) 30vw, 146px"` : ''} alt="" loading="lazy" width="146" height="204">` : '<span class="noimg" aria-hidden="true"></span>';
    const type = c?.type_line ? `<p class="type">${esc(c.type_line)}</p>` : '';
    const tags = g.tags.map(t => `<span class="gtag">${esc(t)}</span>`).join('') + (mine.has(frontFace(g.name).toLowerCase()) ? '<span class="gtag own">In your deck</span>' : '');
    const picked = gemPicks().some(n => n.toLowerCase() === g.name.toLowerCase());
    return `<li>${img}<div><h3>${c?.scryfall_uri ? `<a href="${esc(c.scryfall_uri)}" target="_blank" rel="noopener">${esc(g.name)}</a>` : esc(g.name)}</h3>${type}
      <p>In ${g.decks.toLocaleString()} of ${g.of.toLocaleString()} ${esc(where2)} (${share1(g.share)})</p>
      <p class="fit">+${Math.round(g.synergy * 100)} points more often than other ${esc(colours)} decks</p>${tags ? `<p class="gtags">${tags}</p>` : ''}
      <button type="button" class="gpick" data-gem="${esc(g.name)}" aria-pressed="${picked}">${picked ? 'In the core ✓' : 'Add to core'}</button></div></li>`;
  }).join('') : `<li class="empty">${onlyInteractive ? 'None of these gems answer threats or bring the table in. Turn the switch off to see them all.' : 'No lesser-played cards stand out here yet.'}</li>`;
  const left = rows.length - shown.length;
  $('#gemsMore').hidden = left <= 0;
  $('#gemsMore').textContent = `Show ${Math.min(GEMS_STEP, left)} more`;
  // Picks that are not on screen (another direction, further down the list, or filtered out) stay visible and removable.
  const onScreen = new Set(shown.map(g => g.name.toLowerCase()));
  const hidden = gemPicks().filter(n => !onScreen.has(n.toLowerCase()));
  $('#gemsPicked').hidden = !hidden.length;
  $('#gemsPicked').innerHTML = hidden.length ? `<p>Also picked for the core, not shown above:</p><ul class="gpicked">${hidden.map(n => `<li><span>${esc(n)}</span><button type="button" class="gpick" data-gem="${esc(n)}" aria-pressed="true">Remove</button></li>`).join('')}</ul>` : '';
}

// ---------- gems picked for the core (kept per commander in this browser) ----------

let gemList = [];
let gemListFor = null;
const gemKey = (slug) => `cdb.gems.${slug}`;
function gemPicks() {
  const slug = state.commander?.slug;
  if (!slug) return [];
  if (gemListFor !== slug) { gemListFor = slug; gemList = (store.get(gemKey(slug)) || []).filter(n => typeof n === 'string').slice(0, 40); }
  return gemList;
}
function toggleGem(name) {
  const list = gemPicks();
  const i = list.findIndex(n => n.toLowerCase() === name.toLowerCase());
  if (i >= 0) list.splice(i, 1); else list.push(name);
  store.set(gemKey(state.commander.slug), list);
  return i < 0;
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button.gpick');
  if (!btn || !state.commander) return;
  const added = toggleGem(btn.dataset.gem);
  const name = btn.dataset.gem;
  renderGems();
  renderCore();
  setStatus($('#coreStatus'), added ? `${name} will go in the core.` : `${name} is out of the core.`);
  // Keep the keyboard where it was: the same card's button, or the list.
  ([...document.querySelectorAll('button.gpick')].find(b => b.dataset.gem === name) || $('#gemsList')).focus?.();
});

$('#gemsInteractive').addEventListener('change', () => { gemsShown = GEMS_STEP; renderGems(); });
$('#gemsMore').addEventListener('click', () => {
  const first = gemsShown;
  gemsShown += GEMS_STEP;
  renderGems();
  $(`#gemsList li:nth-child(${first + 1}) a, #gemsList li:nth-child(${first + 1})`)?.focus?.();
});

// ---------- build the core ----------

let core = null;   // { slug, key, result, commanders, entries }
function coreInputs() {
  const data = state.commander;
  const label = themeLabel();
  const commanders = commandersOf(data, state.lastInput);
  const short = commanders.map(n => shortName(n, { commander: true })).join(' + ') || shortName(data.commander.name || data.slug, { commander: true });
  const b = bracketById(data.bracket);
  const bt = b ? `Bracket ${b.number} ` : '';
  const n = themeDecks();
  const defining = label && state.all && n >= TINY_SAMPLE
    ? definingCards(data.cards, state.all.data.cards, { exclude: commanders, allDecks: Number(state.all.data.commander.num_decks) || 0 }).filter(d => !(Number(d.decks) < 3)) : [];
  const avg = state.avg;
  return {
    commanders, colours: data.commander.color_identity || [], size: 100 - commanders.length,
    targets: { lands: avg.types.Land, nonbasics: avg.nonbasics, creatures: avg.types.Creature, roles: avg.roles },
    avgEntries: state.avgEntries || [],
    pool: data.cards || [], allPool: state.all ? state.all.data.cards : [],
    where: label ? `${bt}${short} ${label} decks` : `${bt}${short} decks`, allWhere: `all ${bt}${short} decks`,
    loved: [...loved], gems: [...gemPicks()], defining, dirLabel: label, short,
    gemsFromAll: Boolean(gemCandidates(data, state.all?.data)[0]?.fromAll),
    ...coreLoveParts(short, label),
    sampleNote: label && n < 20 ? `Only ${n} ${label} deck${n === 1 ? '' : 's'}${b ? ` at Bracket ${b.number}` : ''} on EDHREC: the numbers to fill and the key cards come from few decks, so treat them as rough.` : '',
    colourWord: (data.commander.color_identity || []).join('/') || 'colourless',
  };
}
// The cards the "Cards you love" panels link to each loved card, as core picks with reasons:
// a one-card-away combo piece, then up to 3 cards played with both, then up to 2 cards that tie them together.
function coreLoveParts(short, label) {
  const links = [];
  const lovedWhy = {};
  const cmd = commanderCard();
  const avgCards = (state.avgEntries || []).map(e => ({ card: lookup(cardCache, e.name), qty: e.qty }));
  for (const name of loved) {
    const card = lookup(cardCache, name);
    if (!card || offOf(name).length) continue;
    lovedWhy[name] = reasonLine(card, cmd, { commanderShort: short, dirLabel: label, avgCards });
    const l = loveLinks.get(name.toLowerCase());
    if (!l) continue;
    const ls = shortName(card.name);
    for (const c of l.combos.slice(0, 1)) links.push({ name: c.add, reason: `Completes a combo with ${c.with.map(n => shortName(n)).join(' + ')}${c.result ? `: ${c.result}` : ''} (Commander Spellbook)` });
    for (const p of l.picks.slice(0, 3)) {
      const x = p.lift >= 10 ? Math.round(p.lift) : Math.round(p.lift * 10) / 10;
      links.push({ name: p.name, reason: `Goes with ${ls}: ${p.why ? `${p.why}, ` : ''}played with it ${x}× as often as usual on EDHREC` });
    }
    for (const t of l.ties.slice(0, 2)) links.push({ name: t.name, reason: `Ties ${TIE_WORDS[t.words[0]].label} to ${TIE_WORDS[t.words[1]].label} for ${ls}: ${t.label}` });
  }
  return { links, lovedWhy };
}
// Also the loved cards' links: a build made before their panels finished loading is marked "Build again" once they do.
const coreKey = (i) => JSON.stringify([state.commander.slug, state.theme, state.commander.bracket, state.commander.budget, i.loved, i.gems, i.links.map(l => l.name)]);

function renderCore() {
  const data = state.commander;
  if (!data || !state.avg) return;
  if (core && core.slug !== data.slug) { core = null; setStatus($('#coreStatus'), ''); }
  const i = coreInputs();
  const label = themeLabel();
  const lovedOk = i.loved.filter(n => !offOf(n).length).length;
  const linked = new Set(i.links.map(l => l.name.toLowerCase())).size;
  const bits = [
    i.commanders.map(n => shortName(n, { commander: true })).join(' + '),
    lovedOk ? `${lovedOk} card${lovedOk === 1 ? '' : 's'} you love${linked ? ` with up to ${linked} card${linked === 1 ? '' : 's'} linked to ${lovedOk === 1 ? 'it' : 'them'}` : ''}` : '',
    label ? (i.defining.length ? `${i.defining.length} card${i.defining.length === 1 ? ' that defines' : 's that define'} ${label}` : `no key cards (none stand out for ${label})`) : '',
    i.gems.length ? `${i.gems.length} gem${i.gems.length === 1 ? '' : 's'} you picked` : '',
  ].filter(Boolean);
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits[0];
  $('#coreLede').textContent = `Starts from ${list}, then fills lands, ramp (cheap mana first), protection, card draw, removal and board wipes to the average ${label ? `${label} ` : ''}deck's own numbers, then creatures and the rest by best fit.`
    + (label ? '' : ' Pick a direction above to add the cards that define it.')
    + (i.gems.length ? '' : ' Tap "Add to core" on a hidden gem to put it in.');
  $('#coreOut').hidden = !core;
  if (core) $('#coreStale').hidden = core.key === coreKey(i);
}

function renderCoreResult() {
  const { result, entries, summary: s } = core;
  const t = state.avg;
  const label = themeLabel();
  $('#coreNotes').innerHTML = result.notes.map(n => `<li>${esc(n)}</li>`).join('');
  const b = bracketById(state.commander.bracket);
  const rows = [
    ['Cards', s.total, Math.round(t.total)],
    ['Lands', s.types.Land, t.types.Land], ['Basic lands', s.basics, t.basics],
    ...['Ramp', 'Card draw', 'Removal', 'Board wipes'].map(r => [r, s.roles[r], t.roles[r]]),
    ['Protection', result.protection.got, result.protection.want],
    ['Creatures', s.types.Creature, t.types.Creature],
    ['Average mana value', Number(s.avgCmc.toFixed(2)), Number(t.avgCmc.toFixed(2))],
    ['Game Changers', s.signals.counts.gameChangers, t.signals.counts.gameChangers],
  ];
  $('#coreCounts thead th:last-child').textContent = label ? `Average ${label}` : 'Average deck';
  $('#coreCounts tbody').innerHTML = rows.map(([k, a, v]) => `<tr><td>${esc(k)}</td><td class="n">${fmt(a)}</td><td class="n">${fmt(v)}</td></tr>`).join('');
  const floor = s.signals.floor.bracket;
  if (b && floor > b.number) {
    $('#coreNotes').insertAdjacentHTML('beforeend', `<li>These cards put the core at Bracket ${floor} or higher (${esc(s.signals.floor.reasons.filter(r => r.bracket === floor).map(r => r.why).join('; '))}), above the Bracket ${b.number} you picked.</li>`);
  }
  const groups = GROUPS.map(g => [g, result.cards.filter(c => c.group === g)]).filter(([, l]) => l.length);
  const title = (g) => (g === 'Defines the direction' && label ? `Defines ${label}` : g);
  $('#coreList').innerHTML = groups.map(([g, l]) => `<h3>${esc(title(g))} <small>${l.reduce((n, c) => n + c.qty, 0)}</small></h3><ul>${l.map(c => {
    const card = lookup(cardCache, c.name);
    const name = `${c.qty > 1 ? `${c.qty} ` : ''}${esc(c.name)}`;
    return `<li>${card?.scryfall_uri ? `<a href="${esc(card.scryfall_uri)}" target="_blank" rel="noopener">${name}</a>` : `<b>${name}</b>`}<small>${esc(c.reason)}</small></li>`;
  }).join('')}</ul>`).join('');
  $('#love').dataset.core = String(entries.reduce((n, e) => n + e.qty, 0));   // for the layout bot
}

$('#coreGo').addEventListener('click', async () => {
  const status = $('#coreStatus');
  if (!state.commander || !state.avg) return setStatus(status, 'Search a commander first.', true);
  const btn = $('#coreGo');
  btn.disabled = true;
  try {
    const i = coreInputs();
    // Every card the core could use is looked up once (in-colour checks, roles and legality need the rules text).
    const names = [...new Set([...i.pool, ...i.allPool].map(c => c.name).concat(i.loved, i.gems, i.links.map(l => l.name), i.defining.map(d => d.name), i.avgEntries.map(e => e.name)))];
    const missing = names.filter(n => !lookup(cardCache, n));
    if (missing.length) setStatus(status, `Looking up ${missing.length} cards…`);
    await loadCards(missing);
    const result = buildCore({ ...i, card: (n) => lookup(cardCache, n) });
    const entries = result.cards.map(c => ({ qty: c.qty, name: c.name }));
    core = { slug: state.commander.slug, key: coreKey(i), result, commanders: i.commanders, entries, summary: analyze(entries, []) };
    renderCoreResult();
    renderCore();
    $('#coreText').hidden = true;
    $('#coreDiff').innerHTML = '';
    setStatus($('#coreActStatus'), '');
    setStatus(status, `Built ${result.total} cards${result.notes.length ? ', with notes below' : ''}.`);
  } catch (err) {
    setStatus(status, err.message || 'Could not build the core. Try again in a minute.', true);
  } finally {
    btn.disabled = false;
  }
});

async function copyCore(text, done) {
  const box = $('#coreText');
  box.value = text;
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
    await navigator.clipboard.writeText(text);
    box.hidden = true;
    setStatus($('#coreActStatus'), done);
  } catch {
    box.hidden = false;
    box.focus();
    box.select();
    setStatus($('#coreActStatus'), 'This browser would not copy for the page. The list is in the box below, selected: copy it from there.', true);
  }
}
$('#coreMoxgate').addEventListener('click', () => {
  if (!core) return;
  copyCore(moxgateText(core.result, core.commanders), `Copied ${core.result.total + core.commanders.length} cards with Commander and Deck headings. Paste them into Moxgate's deck import.`);
});
$('#coreMoxfield').addEventListener('click', () => {
  if (!core) return;
  const names = core.commanders.map(n => shortName(n, { commander: true }));
  const one = names.length === 1;
  copyCore(moxfieldText(core.result, core.commanders), `Copied ${core.result.total + core.commanders.length} cards, ${one ? 'commander' : 'commanders'} first. Paste them into Moxfield's import box; if ${names.join(' and ')} ${one ? "isn't" : "aren't"} set as ${one ? 'the commander' : 'commanders'} there, set ${one ? 'it' : 'them'} in the commander slot.`);
});

$('#coreSave').addEventListener('click', () => {
  const status = $('#coreActStatus');
  if (!core) return;
  let storage = null;
  try { storage = window.localStorage; } catch { /* blocked */ }
  if (!storage) return setStatus(status, 'This browser is blocking storage for this site, so the core was not saved. Private browsing can do that.', true);
  const r0 = readDecks(storage);
  if (r0.problem === 'blocked') return setStatus(status, 'This browser is blocking storage for this site, so the core was not saved. Private browsing can do that.', true);
  const data = state.commander;
  const name = suggestName(r0.decks, `${core.commanders.map(n => shortName(n, { commander: true })).join(' + ')} · ${themeLabel() || 'All decks'} core`);
  const r = saveDeck(r0.decks, { kind: 'new' }, {
    name, text: moxgateText(core.result, core.commanders), input: state.lastInput,
    commander: data.commander?.name || data.slug, colors: data.commander?.color_identity || [],
    slug: data.slug, bracket: data.bracket || '', budget: data.budget || '', theme: state.theme || '', themeName: themeLabel(),
  });
  if (!r.ok) return setStatus(status, r.problem === 'max' ? 'That is the most decks this page keeps. Delete a saved deck first.' : 'Could not save the core.', true);
  const w = writeDecks(storage, r.decks);
  if (!w.ok) return setStatus(status, w.problem === 'full' ? 'This browser\'s storage for this site is full, so the core was not saved. Delete a saved deck and try again.' : 'This browser is blocking storage for this site, so the core was not saved.', true);
  // The saved-decks list on this page redraws on a storage event, as it does for a save in another tab.
  window.dispatchEvent(new StorageEvent('storage', { key: STORE_KEY }));
  setStatus(status, `Saved "${name}". It is under Saved decks, at the end of this page.`);
});

$('#coreCompare').addEventListener('click', () => {
  if (!core) return;
  const out = $('#coreDiff');
  // The deck in the paste box now, even if it has not been compared yet.
  const sections = parseDeckSections($('#mydeck').value, commandersOf(state.commander));
  if (!sections.main.length) {
    out.innerHTML = '<p class="note">Paste your deck under <a href="#yours">Your deck</a> first, then tap Compare with your deck again.</p>';
    return;
  }
  const own = new Set([...sections.commanders.map(e => e.name), ...core.commanders].map(n => frontFace(n).toLowerCase()));
  const mine = sections.main.filter(e => !own.has(frontFace(e.name).toLowerCase()));
  const { onlyCore, onlyMine } = compareLists(core.result.cards, mine);
  const total = (l) => l.reduce((n, e) => n + e.qty, 0);
  const ul = (l) => (l.length ? `<ul>${l.map(e => `<li>${e.qty > 1 || isBasic(e.name) ? `${e.qty} ` : ''}${esc(e.name)}</li>`).join('')}</ul>` : '<p class="note">None.</p>');
  out.innerHTML = `<div class="corediff"><div><h3>In the core, not in your deck <small>${total(onlyCore)}</small></h3>${ul(onlyCore)}</div>
    <div><h3>In your deck, not in the core <small>${total(onlyMine)}</small></h3>${ul(onlyMine)}</div></div>`;
  out.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// ---------- cards you love ----------

// The loved cards of the commander on screen (names), kept per commander in this browser.
let loved = [];
let lovedFor = null;   // the commander slug `loved` belongs to
const loveData = new Map();   // lowercase name -> /api/love answer, { loading } before, { error } on failure
const lovePicsAsked = new Set();
let loveCombos = { key: '', data: null };   // Commander Spellbook answer for the in-colour loved cards
// What the "Cards you love" panels show for each loved card, for "Build the core": lowercase name ->
// { picks: [{ name, why, lift }], ties: [{ name, label }], combos: [{ add, with, result }] }.
const loveLinks = new Map();
const loveKey = (slug) => `cdb.loved.${slug}`;

function commanderCard() {
  const name = commandersOf(state.commander, state.lastInput)[0];
  return lookup(cardCache, name) || { name, type_line: '', oracle_text: '', color_identity: state.commander.commander.color_identity || [] };
}

// Card stats for the commander: the direction's own first, then all decks' (where the direction has no row).
function commanderStats() {
  const data = state.commander;
  const label = themeLabel();
  const short = shortName(data.commander.name || '', { commander: true });
  const b = bracketById(data.bracket);
  const allWhere = `${short}${b ? ` Bracket ${b.number}` : ''}`;
  const dir = (data.cards || []).map(c => ({ ...c, where: label ? `${short} ${label}` : allWhere }));
  const all = state.all ? state.all.data.cards.map(c => ({ ...c, where: allWhere })) : [];
  return { dir, all };
}

const colours = () => state.commander.commander.color_identity || [];
const offOf = (name) => offColour(lookup(cardCache, name) || {}, colours());

async function fetchLove(name) {
  const k = name.toLowerCase();
  if (loveData.has(k)) return;
  loveData.set(k, { loading: true });
  const slug = state.commander.slug;
  try {
    await loadCards([name]).catch(() => []);
    const card = lookup(cardCache, name);
    const ties = card && !offOf(name).length ? tieWords(commanderCard(), card) : null;
    const q = `card=${encodeURIComponent(name)}${ties ? `&ties=${ties.join(',')}&colours=${colours().join('')}` : ''}`;
    const d = await api(`/api/love?${q}`);
    if (lovedFor !== slug) return;
    loveData.set(k, { ...d, tieWords: ties });
    const { dir, all } = commanderStats();
    const picks = [...playedWithBoth(d.played, dir, { exclude: [name, ...loved], limit: 40 }), ...playedWithBoth(d.played, all, { exclude: [name, ...loved], limit: 40 })];
    await loadCards(lesserPicks(picks, 12).map(p => p.name)).catch(() => []);
  } catch (e) {
    if (lovedFor !== slug) return;
    loveData.set(k, { error: e.message || 'Could not load this card. Try again in a minute.' });
  }
  if (lovedFor === slug && loved.some(n => n.toLowerCase() === k)) renderLove();
}

// One Commander Spellbook call per change of the list, with only the cards the commander can play.
async function fetchLoveCombos() {
  const slug = state.commander.slug;
  const main = loved.filter(n => lookup(cardCache, n) && !offOf(n).length);
  const key = `${slug}|${main.join('|')}`;
  if (!main.length || loveCombos.key === key) return;
  loveCombos = { key, data: null };
  try {
    const data = await api('/api/combos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ commanders: commandersOf(state.commander, state.lastInput), main }) });
    if (loveCombos.key === key) { loveCombos.data = data; renderLove(); }
  } catch {
    if (loveCombos.key === key) { loveCombos.data = { error: true }; renderLove(); }
  }
}

const tileImg = (src, alt = '') => (src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" width="146" height="204">` : '<span class="noimg" aria-hidden="true"></span>');
const tileWrap = (uri, inner) => `<li>${uri ? `<a href="${esc(uri)}" target="_blank" rel="noopener">${inner}</a>` : `<div>${inner}</div>`}</li>`;

function renderLove() {
  const data = state.commander;
  if (lovedFor !== data.slug) {
    lovedFor = data.slug;
    loveData.clear();
    loveCombos = { key: '', data: null };
    loved = (store.get(loveKey(data.slug)) || []).filter(n => typeof n === 'string').slice(0, MAX_LOVED);
    setStatus($('#loveStatus'), '');
    // Saved cards load one at a time, so a reload never fires five lookups at once.
    if (loved.length) loadCards(loved).catch(() => []).then(async () => {
      if (lovedFor !== data.slug) return;
      renderLove();
      fetchLoveCombos();
      for (const n of [...loved]) { if (lovedFor !== data.slug) break; await fetchLove(n); }
    });
  }
  const wantPics = [];
  const cmd = commanderCard();
  const short = shortName(cmd.name, { commander: true });
  $('#loveLede').textContent = `Add up to ${MAX_LOVED} cards you want in the deck. See why each one fits ${short}, the lesser-played cards that link them, and combos.`;
  $('#loveChips').innerHTML = loved.map(n => {
    const off = offOf(n);
    return `<button type="button" class="chip lovechip${off.length ? ' off' : ''}" data-remove="${esc(n)}" aria-label="Remove ${esc(n)}">${esc(n)}${off.length ? '<small>can’t play</small>' : ''}<span aria-hidden="true">×</span></button>`;
  }).join('');
  // Before any card is added: three hidden gems to try, one tap each.
  const ideas = loved.length ? [] : gemCandidates(data, state.all?.data).map(g => g.name).filter(n => !/\bLand\b/.test(lookup(cardCache, n)?.type_line || 'Land')).slice(0, 3);
  $('#loveIdeas').innerHTML = ideas.length ? `<p class="lsub">No favourites yet? Tap a hidden gem to try one:</p><ul class="ltiles ideas scroll">${ideas.map(n => {
    const c = lookup(cardCache, n);
    return `<li><button type="button" data-idea="${esc(n)}">${tileImg(c?.image_normal || c?.image)}<span class="tname">${esc(n)}</span><span class="twhy">+ Add</span></button></li>`;
  }).join('')}</ul>` : '';
  const avgCards = (state.avgEntries || []).map(e => ({ card: lookup(cardCache, e.name), qty: e.qty }));
  const { dir, all } = commanderStats();
  const label = themeLabel();
  // Newest first, and cards the commander can play before the ones it can't.
  const order = [...loved].reverse().sort((a, b) => (offOf(a).length > 0) - (offOf(b).length > 0));
  const playable = order.filter(n => !offOf(n).length);
  const combos = loveCombos.data && !loveCombos.data.error ? loveCombos.data : null;

  // How the loved cards link to each other.
  const lovedCards = playable.map(n => lookup(cardCache, n)).filter(Boolean);
  const played = new Map(lovedCards.map(c => [c.name.toLowerCase(), loveData.get(c.name.toLowerCase())?.played || []]));
  const known = new Set([...dir, ...all].map(c => c.name.toLowerCase()));   // the commander's lists hold only cards in its colours
  const pairs = lovedCards.length > 1 ? pairLinks(lovedCards, { combos, played, inColour: (n) => known.has(String(n).toLowerCase()) }) : [];
  const thumb = (n) => { const c = lookup(cardCache, n); return c?.image ? `<img src="${esc(c.image)}" alt="" width="44" height="61" loading="lazy">` : ''; };
  $('#lovePairs').innerHTML = pairs.length ? `<h3>How your cards link</h3><ul>${pairs.map(p => `<li><span class="pthumbs" aria-hidden="true">${thumb(p.a)}${thumb(p.b)}</span><div><b>${esc(shortName(p.a))} + ${esc(shortName(p.b))}</b>${p.why.map(w => `<span>${esc(w)}</span>`).join('')}</div></li>`).join('')}</ul>` : '';

  // Supporting cards, each shown once: under the first panel (newest loved card first) it goes with.
  // A card already shown higher up is never cut silently: the empty note names where it is.
  const cands = order.map(name => {
    const d = loveData.get(name.toLowerCase());
    if (!d?.played || offOf(name).length) return { name, picks: [] };
    let picks = playedWithBoth(d.played, dir, { exclude: [name, ...loved], limit: 40 });
    if (label) picks = [...picks, ...playedWithBoth(d.played, all, { exclude: [name, ...loved, ...picks.map(p => p.name)], limit: 40 }).map(p => ({ ...p, fromAll: true }))];
    // Every pick says why it is there; a card with no reason in words is left out (unknown cards wait for their text).
    const card = lookup(cardCache, name);
    picks = lesserPicks(picks, 40).filter(p => { const pc = lookup(cardCache, p.name); return !pc || pickReason(pc, card, cmd); });
    return { name, picks };
  });
  const pickOwner = new Map();   // lowercase card name -> the loved card (short name) it is shown under
  const lists = cands.map(({ name, picks }) => {
    const mine = picks.filter(p => !pickOwner.has(p.name.toLowerCase())).slice(0, MAX_PICKS);
    mine.forEach(p => pickOwner.set(p.name.toLowerCase(), shortName(name)));
    return { name, picks: mine, moved: [...new Set(picks.map(p => pickOwner.get(p.name.toLowerCase())).filter(o => o && o !== shortName(name)))] };
  });
  // lowercase card name -> the loved card it is shown under; every pick first, so a tie row never repeats one.
  const shownPicks = new Map(pickOwner);
  loveLinks.clear();
  $('#lovePanels').innerHTML = order.map((name) => {
    const card = lookup(cardCache, name) || { name };
    const d = loveData.get(name.toLowerCase()) || { loading: true };
    const off = offOf(name);
    const lshort = shortName(card.name);
    const stat = dir.find(c => c.name.toLowerCase() === name.toLowerCase()) || all.find(c => c.name.toLowerCase() === name.toLowerCase());
    const big = card.image_normal || card.image;
    const pill = off.length ? '' : `<p class="lshare">${esc(shareLine(stat, stat?.where, short))}${stat ? '' : '.'}</p>`;
    const reason = off.length
      ? `<p class="offnote">${esc(card.name)} is ${esc(colourWords(card.color_identity))}, so ${esc(short)} (${esc(colourWords(colours()))}) can’t play it.</p>`
      : `<p class="why">${esc(reasonLine(card, cmd, { commanderShort: short, dirLabel: label, avgCards }))}</p>`;
    const head = `<div class="loveimg">${big ? `<img src="${esc(big)}" alt="${esc(card.name)}" loading="lazy" width="244" height="340">` : '<span class="noimg" aria-hidden="true"></span>'}</div>
      <div class="lovetext"><h3>${esc(card.name)}</h3>${pill}${reason}</div>`;
    if (off.length) return `<article class="lovepanel off">${head}</article>`;
    const parts = [];
    if (d.loading) parts.push('<p class="muted">Looking up the cards played with it…</p>');
    else if (d.error) parts.push(`<p class="status error">${esc(d.error)}</p>`);
    else {
      const mine = lists.find(l => l.name === name);
      const picks = mine.picks;
      const links = { picks: picks.map(p => ({ name: p.name, why: pickReason(lookup(cardCache, p.name), card, cmd), lift: p.lift })), ties: [], combos: [] };
      loveLinks.set(name.toLowerCase(), links);
      wantPics.push(...picks.map(p => p.name).filter(n => !lookup(cardCache, n) && !lovePicsAsked.has(n.toLowerCase())));
      if (picks.length) {
        parts.push(`<h4>Lesser-played cards that go with both</h4><p class="lsub">How much more often players run each with ${esc(lshort)}, and its share of ${esc(dir[0]?.where || short)} decks.</p><ul class="ltiles scroll">${picks.map(p => {
          const pc = lookup(cardCache, p.name);
          const where = `${(p.fromAll ? all : dir).find(c => c.name === p.name)?.where || short} decks`;
          const x = p.lift >= 10 ? Math.round(p.lift) : Math.round(p.lift * 10) / 10;
          const why = pickReason(pc, card, cmd);
          return tileWrap(pc?.scryfall_uri, `${tileImg(pc?.image_normal || pc?.image)}<span class="tname">${esc(p.name)}</span>${why ? `<span class="twhy">${esc(why)}</span>` : ''}<span class="tlift"><b>${x}×</b> with ${esc(lshort)} · in ${share1(p.share)}${p.fromAll ? ` of all ${esc(where)}` : ''}</span>`);
        }).join('')}</ul>`);
      } else {
        parts.push(`<p class="muted">${mine.moved.length ? `The lesser-played cards that go with both are shown in the ${esc(mine.moved.join(' and '))} panel${mine.moved.length > 1 ? 's' : ''}.`
          : d.note ? esc(d.note) : `No lesser-played card stands out as played with both ${esc(lshort)} and ${esc(short)}.`}</p>`);
      }
      // Cards whose rules text ties the two together (Scryfall search).
      if (d.tieWords) {
        const skip = new Set([...loved, ...commandersOf(data, state.lastInput)].map(n => n.toLowerCase()));
        const inAvg = new Set((state.avgEntries || []).map(e => frontFace(e.name).toLowerCase()));
        const statOf = (n) => dir.find(c => c.name === n) || all.find(c => c.name === n);
        // Lesser-played only: not in the average deck, and in under 15% of the commander's decks.
        // Cards that care about both words first, then one that is one word and cares about the other, then
        // cards that merely are both (every Aura is "an enchantment and an Aura"). Most played first within each.
        const tieRank = (l) => (/^Cares about /.test(l) ? 0 : / that cares about /.test(l) ? 1 : 2);
        const labelled = (d.ties || []).map(t => ({ ...t, label: tieLabel(t, d.tieWords) })).filter(t => t.label && !skip.has(t.name.toLowerCase()))
          .map((t, i) => ({ t, i })).sort((a, b) => tieRank(a.t.label) - tieRank(b.t.label) || a.i - b.i).map(x => x.t);
        const fit = labelled.filter(t => !inAvg.has(frontFace(t.name).toLowerCase()) && !(statOf(t.name) && statOf(t.name).decks / statOf(t.name).of >= PICK_MAX_SHARE));
        const ties = fit.filter(t => !shownPicks.has(t.name.toLowerCase())).slice(0, MAX_PICKS);
        ties.forEach(t => shownPicks.set(t.name.toLowerCase(), lshort));
        links.ties = ties.map(t => ({ name: t.name, label: t.label, words: d.tieWords }));
        // Why the row is empty, truthfully: shown under another loved card, all common already, or none at all.
        const elsewhere = [...new Set(fit.map(t => shownPicks.get(t.name.toLowerCase())).filter(Boolean))];
        const [cw, lw] = d.tieWords;
        if (ties.length) {
          parts.push(`<h4>Cards that tie ${esc(TIE_WORDS[cw].label)} to ${esc(TIE_WORDS[lw].label)}</h4><ul class="ltiles scroll">${ties.map(t => {
            const st = statOf(t.name);
            return tileWrap(t.uri, `${tileImg(t.image)}<span class="tname">${esc(t.name)}</span><span class="twhy">${esc(t.label)}</span><span class="tlift">${st ? `In ${share1(st.decks / st.of)} of ${esc(st.where)} decks` : `Rarely played with ${esc(short)}`}</span>`);
          }).join('')}</ul>`);
        } else if (d.ties_error) parts.push(`<p class="status error">${esc(d.ties_error)}</p>`);
        else {
          const others = elsewhere.filter(o => o !== lshort);
          const why = fit.length ? (others.length ? `They are shown in the ${others.join(' and ')} panel${others.length > 1 ? 's' : ''}.` : 'They are shown in the row above.')
            : labelled.length ? `Every one of them is already common in ${short} decks.`
              // Only what the search found (one Scryfall page, most played first).
              : `A Scryfall search found no card in ${short}'s colours that ties both.`;
          parts.push(`<h4>Cards that tie ${esc(TIE_WORDS[cw].label)} to ${esc(TIE_WORDS[lw].label)}</h4><p class="muted">${esc(why)}</p>`);
        }
      }
      // Combos with this card.
      const cs = combos ? combosFor(card.name, combos) : [];
      links.combos = cs.filter(c => !c.complete && c.missing?.length === 1).map(c => ({ add: c.missing[0], with: c.cards.filter(n => n !== c.missing[0]), result: c.results?.[0] || '' }));
      if (cs.length) {
        parts.push(`<h4>Combos</h4><ul class="lcombos">${cs.map(c => `<li><p><b>${esc(c.cards.map(n => shortName(n)).join(' + '))}</b>${c.complete ? '' : ` <span class="lpill" data-add="${esc(c.missing.join(' | '))}">add ${esc(c.missing.map(n => shortName(n)).join(', '))}</span>`}</p><p>${esc(c.results[0] || '')}${c.url ? ` <a href="${esc(c.url)}" target="_blank" rel="noopener">How it works</a>` : ''}</p></li>`).join('')}</ul>`);
      }
    }
    return `<article class="lovepanel">${head}<div class="lovemore">${parts.join('')}</div></article>`;
  }).join('');
  $('#loveCredit').hidden = !loved.length;
  $('#love').dataset.combos = !playable.length || loveCombos.data ? 'done' : 'loading';   // for the layout bot
  renderCore();
  // A direction change can bring picks whose pictures are not loaded yet: load them once, then draw again.
  if (wantPics.length) {
    wantPics.forEach(n => lovePicsAsked.add(n.toLowerCase()));
    loadCards(wantPics).catch(() => []).then(() => renderLove());
  }
}

let loveAcTimer;
$('#loveInput').addEventListener('input', (e) => {
  clearTimeout(loveAcTimer);
  const q = e.target.value.trim();
  if (q.length < 2) return;
  loveAcTimer = setTimeout(async () => {
    try {
      const { names } = await api(`/api/autocomplete?q=${encodeURIComponent(q)}`);
      $('#loveSuggest').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
    } catch { /* suggestions are optional */ }
  }, 250);
});

$('#loveForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#loveStatus');
  const typed = $('#loveInput').value.trim();
  if (!typed) return setStatus(status, 'Type a card name first.', true);
  if (loved.length >= MAX_LOVED) return setStatus(status, `You can add up to ${MAX_LOVED} cards. Remove one first.`, true);
  setStatus(status, `Looking up ${typed}…`);
  try { await loadCards([typed]); } catch { return setStatus(status, 'Could not reach Scryfall. Try again in a minute.', true); }
  const card = lookup(cardCache, typed);
  if (!card) return setStatus(status, `Scryfall doesn't know "${typed}". Check the spelling.`, true);
  const key = card.name.toLowerCase();
  if (commandersOf(state.commander, state.lastInput).some(n => n.toLowerCase() === key)) return setStatus(status, `${card.name} is your commander already.`, true);
  if (loved.some(n => n.toLowerCase() === key)) return setStatus(status, `${card.name} is in your list already.`, true);
  loved.push(card.name);
  store.set(loveKey(state.commander.slug), loved);
  $('#loveInput').value = '';
  setStatus(status, `Added ${card.name}.`);
  renderLove();
  fetchLove(card.name);
  fetchLoveCombos();
});

$('#loveIdeas').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-idea]');
  if (!btn) return;
  $('#loveInput').value = btn.dataset.idea;
  $('#loveForm').requestSubmit();
});

$('#loveChips').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-remove]');
  if (!btn) return;
  const name = btn.dataset.remove;
  const i = loved.indexOf(name);
  if (i < 0) return;
  loved.splice(i, 1);
  store.set(loveKey(state.commander.slug), loved);
  setStatus($('#loveStatus'), `Removed ${name}.`);
  renderLove();
  fetchLoveCombos();
  ($('#loveChips button.chip') || $('#loveInput')).focus();
});

// ---------- directions (EDHREC themes) ----------

const theme = () => (state.theme ? state.commander?.themes?.find(t => t.slug === state.theme) || { slug: state.theme, value: state.theme, count: null } : null);
const themeLabel = () => theme()?.value || '';
const themeDecks = () => Number(state.commander?.commander?.num_decks) || theme()?.count || 0;
const DIR_SHOWN = 8;
let dirAll = false;   // "More directions" opened

// Lets other parts of the page (the cut and add block) follow the chosen direction.
function announceTheme() {
  const t = theme();
  document.dispatchEvent(new CustomEvent('cdb:theme', { detail: { slug: t ? t.slug : null, value: t ? t.value : 'All decks', count: t ? themeDecks() : Number(state.commander?.commander?.num_decks) || null } }));
}

function renderDirection() {
  const data = state.commander;
  const themes = data.themes || [];
  const allCount = state.all ? state.all.data.commander.num_decks : data.commander.num_decks;
  const sel = state.theme;
  const c = data.commander;
  $('#dirHead').innerHTML = `${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : ''}
    <div><p class="eyebrow">Directions</p><h2 id="dirTitle">${esc(c.name || data.slug)}</h2>
    <p class="muted">Pick how you want to build it. Everything below, from the land count to the curve, follows your pick.</p></div>`;
  const chip = (slug, label, count) => `<button type="button" class="chip" data-theme="${esc(slug)}" aria-pressed="${(slug || null) === sel ? 'true' : 'false'}">${esc(label)}${count ? `<small>${Number(count).toLocaleString()}</small>` : ''}</button>`;
  // The chosen direction always shows, even when it is past the first eight.
  const shown = dirAll ? themes : themes.filter((t, i) => i < DIR_SHOWN || t.slug === sel);
  $('#dirChips').innerHTML = chip('', 'All decks', allCount) + shown.map(t => chip(t.slug, t.value, t.count)).join('')
    + (themes.length ? '' : '<p class="note">EDHREC lists no directions for this commander at these filters.</p>');
  $('#dirMore').hidden = dirAll || themes.length <= shown.length;
  $('#dirMore').textContent = `More directions (${themes.length - shown.length})`;

  const b = bracketById(data.bracket);
  const where = [b ? `Bracket ${b.number}` : '', data.budget ? ({ budget: 'budget', expensive: 'expensive' }[data.budget]) : ''].filter(Boolean).join(', ');
  if (!sel) {
    $('#dirInfo').innerHTML = `<p class="muted">Showing all ${allCount ? Number(allCount).toLocaleString() + ' ' : ''}decks${where ? ` (${esc(where)})` : ''}. Pick a direction to see what it changes and the cards that define it.</p>`;
    return;
  }
  const n = themeDecks();
  const all = state.all;
  const defining = all && n >= TINY_SAMPLE ? definingCards(data.cards, all.data.cards, { exclude: commandersOf(data), allDecks: Number(all.data.commander.num_decks) || 0 }) : [];
  // The banner shows a card from inside the direction (a Dwarf for Dwarves) when one of them is.
  const leadWord = themeWord(themeLabel());
  const withArt = defining.map(d => lookup(cardCache, d.name)).filter(card => card?.art);
  // No art rather than a card from outside the direction (a Dragon for Dwarves).
  const lead = leadWord ? withArt.find(card => mentions(card, leadWord)) : withArt[0];
  const lines = [`<div class="dirtop">${lead ? `<figure><img src="${esc(lead.art)}" alt="" loading="lazy"><figcaption>${esc(lead.name)}${lead.artist ? ` · art by ${esc(lead.artist)}` : ''}</figcaption></figure>` : ''}
    <div><h3>${esc(themeLabel())}</h3><p class="muted">${n ? `${Number(n).toLocaleString()} deck${n === 1 ? '' : 's'} built this way` : ''}${where ? ` · ${esc(where)}` : ''}${all ? ` · out of ${Number(all.data.commander.num_decks || 0).toLocaleString()}` : ''}</p></div></div>`];
  if (n && n < SMALL_SAMPLE) lines.push(`<p class="warnline">Only ${n} deck${n === 1 ? '' : 's'} built this way, so these numbers are rough.</p>`);
  if (all) {
    const a = all.summary, t = state.avg;
    const rows = metrics().filter(r => !r.group && !r.sub && !/^Bracket floor|^Cards \(/.test(r.label))
      .map(r => ({ label: r.label, a: r.get(a), b: r.get(t), mv: r.label === 'Average mana value' }));
    // The direction's own word first ("Cards about Equipment"), whenever either deck has any.
    const word = themeWord(themeLabel());
    const about = (list) => list.reduce((k, e) => k + (commandersOf(data).includes(e.name) ? 0 : mentions(lookup(cardCache, e.name), word) ? e.qty : 0), 0);
    const own = word ? { label: `Cards about ${themeLabel()}`, a: about(all.entries), b: about(state.avgEntries || []) } : null;
    const moved = [...(own && Math.abs(own.b - own.a) >= 2 ? [{ ...own, d: own.b - own.a }] : []), ...shifts(rows)];
    const sign = (d) => (d > 0 ? '+' : d < 0 ? '−' : '±') + fmt(Math.abs(Number(d.toFixed(2))));
    lines.push('<h4>What it changes, against all decks</h4>');
    lines.push(moved.length
      ? `<ul class="tiles">${moved.map(r => `<li><b>${sign(r.d)}</b><span>${esc(r.label)}</span><small>${fmt(r.a)} → ${fmt(r.b)}</small></li>`).join('')}</ul>`
      : '<p class="note">Nothing moves by 2 or more cards against all decks.</p>');
    if (n && n < TINY_SAMPLE) {
      lines.push(`<p class="note">Too few decks to say which cards define it.</p>`);
    } else if (defining.length < 3) {
      lines.push(`<p class="note">Few cards set ${esc(themeLabel())} apart: most ${esc(c.name || 'of these')} decks already lean this way. The hidden gems below show what else fits.</p>`);
    }
    if (n >= TINY_SAMPLE && defining.length) {
      lines.push(`<h4>Cards that define it</h4><ul class="defgrid">${defining.map(d => {
        const card = lookup(cardCache, d.name);
        const img = card?.image ? `<img src="${esc(card.image)}"${card.image_normal ? ` srcset="${esc(card.image)} 146w, ${esc(card.image_normal)} 488w" sizes="(max-width: 480px) 45vw, 170px"` : ''} alt="" loading="lazy" width="146" height="204">` : '<span class="noimg" aria-hidden="true"></span>';
        return `<li>${img}<span>${esc(d.name)}</span><small>${pct(d.here)} of these decks<br>${d.atLeast ? `at least ${Math.floor(d.everywhere * 100)}%` : pct(d.everywhere)} of all decks</small></li>`;
      }).join('')}</ul>`);
    }
  } else {
    lines.push('<p class="note">All decks could not be loaded, so the changes are not shown. Try again in a minute.</p>');
  }
  $('#dirInfo').innerHTML = lines.join('');
}

// Switch the page to a direction (slug) or back to all decks (null). Also used by other blocks, such as cut and add:
// cdb:theme is only ever a notice that the page changed, never a request, so listening to it cannot loop.
function setTheme(slug) {
  slug = slug || null;
  if (!state.commander || slug === state.theme || $('#go').disabled) return false;
  nextTheme = slug;
  // Search again for the commander on screen, at the filters on screen, even if the form now holds something else.
  if (state.lastInput != null) $('#commander').value = state.lastInput;
  $('#bracket').value = state.commander.bracket || '';
  $('#budget').value = state.commander.budget || '';
  $('#search').requestSubmit();
  return true;
}
window.cdbSetTheme = setTheme;

$('#dirChips').addEventListener('click', (e) => {
  const btn = e.target.closest('button.chip');
  if (!btn || btn.disabled) return;
  setTheme(btn.dataset.theme);
});

$('#dirMore').addEventListener('click', () => {
  dirAll = true;
  renderDirection();
  $('#dirChips button.chip:nth-of-type(' + (DIR_SHOWN + 2) + ')')?.focus();
});

// Facts strip under the hero, and the sticky bar on phones.
function renderFacts() {
  const { commander: data, avg } = state;
  const b = bracketById(data.bracket);
  const facts = [
    [data.commander.num_decks ? Number(data.commander.num_decks).toLocaleString() : '?', 'decks averaged'],
    [fmt(avg.types.Land), 'lands'],
    [fmt(avg.spells), 'non-land spells'],
    [avg.avgCmc.toFixed(2), 'average mana value'],
  ];
  $('#facts').innerHTML = `<div class="wrap">${facts.map(([v, l]) => `<div><b>${esc(v)}</b><small>${esc(l)}</small></div>`).join('')}</div>`;
  $('#mbarTitle').textContent = shownName(data);
  // The second half stays together, so on a narrow phone the line breaks between the two facts.
  $('#mbarSub').innerHTML = `<span class="dots">${dots([...(b ? [`Bracket ${b.number}`, esc(b.name)] : ['All brackets']), ...(themeLabel() ? [esc(themeLabel())] : []), `average list: Bracket ${esc(avg.signals.floor.bracket)}+`])}</span>`;
  $('#mbar').hidden = false;
}

function floorText(who, sig) {
  const f = sig.floor;
  if (!f.reasons.length) return `${who}: nothing in the card list rules out Bracket 1.`;
  // Each reason names its cards (up to 6), so it is clear what to cut for a lower bracket.
  const named = (r) => {
    const list = (r.list && sig.lists?.[r.list]) || [];
    if (!list.length) return r.why;
    const shown = list.slice(0, 6).map(x => x.name).join('; ');
    return `${r.why}: ${shown}${list.length > 6 ? ` and ${list.length - 6} more` : ''}`;
  };
  return `${who}: Bracket ${f.bracket} or higher, because of ${f.reasons.filter(r => r.bracket === f.bracket).map(named).join(', and ')}.`;
}

// What the selected bracket means, and where the card limits put each deck.
function renderBracketNote() {
  const { commander: data, avg, mine } = state;
  const b = bracketById(data.bracket);
  const lines = [];
  if (b) {
    const l = b.limits;
    const gc = l.gameChangers === Infinity ? 'any number of Game Changers' : l.gameChangers
      ? `up to ${l.gameChangers} Game Changers (${l.fastMana ? `at most ${l.fastMana}` : 'none'} from fast mana)` : 'no Game Changers';
    const limits = l.massLandDenial === 'any' ? `${gc}; anything goes` : [gc,
      l.twoCardCombos === 'none' ? 'no two-card combos' : 'combos allowed',
      l.extraTurns === 'one' ? 'no more than one extra turn' : 'extra turns allowed',
      'no mass land denial'].join('; ');
    lines.push(`<p><strong>Bracket ${b.number} · ${esc(b.name)}.</strong> ${esc(b.summary)} ${b.minTurns ? `Expect about ${b.minTurns} turns of setup before anyone loses.` : ''} Card limits: ${esc(limits)}.</p>`);
  }
  lines.push(`<p>${esc(floorText('Average deck', avg.signals))}</p>`);
  if (mine) lines.push(`<p>${esc(floorText('Your deck', mine.signals))}</p>`);
  lines.push('<p class="note">This is a floor from the card list only (14 Dec 2026 bracket rules; two-card combos are the ones Commander Spellbook rates Powerful, Spicy or Ruthless). It can\'t see how fast a deck really is, and the brackets also depend on intent, so a deck can belong higher.</p>');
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
  setStatus(status, state.theme ? `Getting all five bracket averages for ${themeLabel()} from EDHREC…` : 'Getting all five bracket averages from EDHREC…');
  try {
    const results = await Promise.allSettled(BRACKETS.map(b => {
      const params = new URLSearchParams({ slug: data.slug, bracket: b.id });
      if (data.budget) params.set('budget', data.budget);
      if (state.theme) params.set('theme', state.theme);
      return api(`/api/edhrec?${params}`);
    }));
    const decks = results.map(r => (r.status === 'fulfilled' ? r.value : null));
    if (!decks.some(Boolean)) throw new Error(results[0].reason?.message || 'EDHREC has no bracket averages for this commander.');
    const entries = decks.map(d => (d ? parseDecklist(d.deck.join('\n')) : null));
    const names = entries.flatMap(e => (e ? e.map(x => x.name) : []));
    setStatus(status, `Looking up ${new Set(names).size} cards…`);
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
  const SHORT = { Exhibition: 'Exh.', Battlecruiser: 'Btl.', 'High-Power': 'High', Unlimited: 'Unl.' };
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

// The home screen's example: Dáin of the Ancient Halls built around Equipment.
$('#tryExample')?.addEventListener('click', () => {
  $('#commander').value = 'Dáin of the Ancient Halls';
  $('#bracket').value = '';
  $('#budget').value = '';
  exampleTheme = 'equipment';
  $('#search').requestSubmit();
});

const last = store.get('last');
if (last) {
  $('#commander').value = last.input || '';
  $('#bracket').value = last.bracket || '';
  $('#budget').value = last.budget || '';
}
// The finder's Decks tab opens /?deck=last: show the last commander's deck again.
if (/[?&]deck=last(&|$)/.test(location.search)) {
  history.replaceState(null, '', location.pathname + location.hash);
  if (last?.input) $('#search').requestSubmit();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
