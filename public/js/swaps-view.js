// What to cut, what to add: the block on the deckbuilder page. The logic is in swaps.js; this file draws it
// and handles Keep, Skip, bring back and Copy. app.js calls showSwaps() after Compare and after a new search.
// Compare shows its own result first: nothing here holds it up, and a failure here only shows a message.
import { lookup, slugify } from './classify.js';
import { bracketById } from './brackets.js';
import { suggestSwaps, findGaps, frameOf, grouped, swapsText, swapKey, countLine, leftoverLines, quietLine, LABELS, costWords } from './swaps.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// "A · B · C" that wraps without leaving a dot hanging at the end of a line (.dots in style.css, as app.js does).
const dots = (parts) => `<span>${parts.map(x => `<span>${esc(x)}</span>`).join('<span class="sr"> · </span>')}</span>`;

const pools = new Map();   // "slug|bracket|theme|budget" -> the /api/played answer, so Keep and Skip never ask again
let ctx = null;            // what app.js last handed over: { data, avg, mine, deck, cards, loadCards, api }
let pool = null;           // the played cards for the commander on screen
let last = null;           // the result on screen (Copy reads it)
let run = 0;               // only the newest request may draw

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
// Kept and skipped cards are remembered per commander, on this phone.
const memKey = () => `swaps:${ctx.data.slug}`;
function memory() {
  const m = store.get(memKey()) || {};
  return { keep: Array.isArray(m.keep) ? m.keep : [], skip: Array.isArray(m.skip) ? m.skip : [] };
}

// zac's favourites for a commander: never offered as cuts (he asked to be asked first before any is cut).
// Keep still works for every other card.
export const FAVOURITES = {
  'dain-of-the-ancient-halls': ['Cloud, Midgar Mercenary', 'Mjölnir, Hammer of Thor', 'Boros Charm',
    "Galadriel's Dismissal", 'Andúril, Narsil Reforged', 'Craterclaw Colossus'],
};
const favourites = () => FAVOURITES[ctx.data.slug] || [];

const searchedNames = () => (ctx.data.commanders?.length ? ctx.data.commanders : [ctx.data.commander?.name])
  .filter(Boolean).flatMap(n => String(n).split(' // ')).map(n => n.trim());
const pastedNames = () => ctx.deck.commanders.map(e => e.name);

// A paste that names its own commander must name the searched one, or the suggestions would not fit.
function otherCommander() {
  const pasted = pastedNames().map(slugify);
  if (!pasted.length) return null;
  const searched = searchedNames().map(slugify);
  const same = pasted.length === searched.length && pasted.every(k => searched.includes(k));
  return same ? null : { pasted: pastedNames(), searched: searchedNames() };
}

const frame = () => frameOf({
  searched: searchedNames(), pasted: pastedNames(), cards: ctx.cards,
  fallback: ctx.data.commander?.name ? ctx.data.commander.color_identity || [] : null,
});

// The direction on screen: { slug, value } from EDHREC's themes, or null for all decks.
function theme() {
  const d = ctx.data;
  if (!d.theme) return null;
  const t = (d.themes || []).find(x => x.slug === d.theme);
  return { slug: d.theme, value: t?.value || d.theme };
}

// True when the direction on screen was chosen by the deck plan block (the list is built around it), not the player:
// plan-view.js saves that switch as 'plan:auto' { cmdr, theme } and drops it on any pick by hand.
function autoPicked() {
  try {
    const a = JSON.parse(localStorage.getItem('plan:auto') || 'null');
    return !!a && !!ctx.data.theme && a.cmdr === ctx.data.slug && a.theme === ctx.data.theme;
  } catch { return false; }
}

function compute() {
  const { data, avg, mine, deck, cards } = ctx;
  const m = memory();
  return suggestSwaps({
    avg, mine, main: deck.main, side: deck.side, pool: pool?.cards || [], allPool: ctx.allCards || [], cards, ...frame(),
    bracket: bracketById(data.bracket), keep: m.keep, skip: m.skip, always: favourites(),
    theme: theme(), themes: Array.isArray(data.themes) ? data.themes : [], auto: autoPicked(),
  });
}

// ---------- drawing ----------

function lede() {
  const { data, mine } = ctx;
  const b = bracketById(data.bracket);
  const budget = { budget: 'Budget', expensive: 'Expensive' }[data.budget];
  const filter = [b ? `Bracket ${b.number}` : 'all brackets', budget, data.commander?.num_decks ? `${Number(data.commander.num_decks).toLocaleString('en-US')} decks` : '']
    .filter(Boolean).join(', ');
  const t = theme();
  // With a direction picked, the commander's short name keeps the line short on a phone ("… Equipment deck for Dáin").
  const cmdrName = data.commander?.name || data.slug;
  const shortName = String(cmdrName).split(/[,/]/)[0].split(/ of the | of /)[0].trim() || cmdrName;
  $('#swapsLede').textContent = `Your ${mine.total} cards against the average ${t ? `${t.value} deck for ${shortName}` : `${cmdrName} deck`} (${filter}).`;
  // The commander's art (Scryfall's own art crop, shown at about its real size so it stays sharp), the artist named under it.
  const head = $('#swaps .head');
  const c = lookup(ctx.cards, searchedNames()[0] || '');
  head.classList.toggle('swap-art', !!c?.art);
  let img = head.querySelector('.swap-banner');
  let credit = head.querySelector('.swap-credit');
  if (!img) {
    img = document.createElement('img'); img.className = 'swap-banner'; img.alt = ''; img.width = 626; img.height = 457; img.decoding = 'async';
    credit = document.createElement('p'); credit.className = 'swap-credit';
    head.prepend(img); head.append(credit);
  }
  img.hidden = !c?.art;
  if (c?.art) img.src = c.art;
  credit.textContent = c?.art && c.artist ? `Art: ${c.artist}` : '';
}

// "Against all decks", or one of EDHREC's themes (directions) for this commander, the most decks first, up to 10.
// It sits under Copy, so a phone's first screen still shows the swap and Copy. Picking one asks the page to switch
// direction (window.cdbSetTheme, the same switch as the Directions card): the page gets that theme's average deck,
// and this block draws again. cdb:theme is only the page's notice after a search; this block never fires it.
const MAX_THEMES = 10;
function themePicker() {
  const themes = Array.isArray(ctx?.data?.themes) ? ctx.data.themes : [];
  const current = ctx?.data?.theme || '';
  const shown = themes.slice(0, MAX_THEMES);
  if (current && !shown.some(t => t.slug === current)) { const t = themes.find(x => x.slug === current); if (t) shown.push(t); }
  if (!shown.length) return '';
  const opt = (slug, text) => `<option value="${esc(slug)}"${slug === current ? ' selected' : ''}>${esc(text)}</option>`;
  return `<label class="swap-theme"><span class="sr">Compare your list against all decks or one direction (an EDHREC theme)</span>
    <select id="swapsTheme">${opt('', 'Against all decks')}${shown.map(t => opt(t.slug, `Against ${t.value} decks (${Number(t.count).toLocaleString('en-US')})`)).join('')}</select></label>`;
}
document.addEventListener('change', (e) => {
  if (e.target.id !== 'swapsTheme') return;
  const slug = e.target.value || null;
  if (typeof window.cdbSetTheme !== 'function' || !window.cdbSetTheme(slug)) {
    // The page is busy (a search is running) or already shows it: put the picker back to what is on screen, and
    // say why when it is busy.
    e.target.value = ctx?.data?.theme || '';
    if (document.querySelector('#go')?.disabled) pickerNote(e.target, 'A search is still running. Pick again when it is done.', true);
    return;
  }
  e.target.disabled = true;
  jumpBack = true;
  pickerNote(e.target, slug ? 'Getting that direction\'s average deck from EDHREC…' : 'Getting the average deck for all decks from EDHREC…');
});

// One line under the picker, where the reader is (the page's own status lines are far above the block).
function pickerNote(pick, text, isError = false) {
  const label = pick.closest('label') || pick;
  let p = label.nextElementSibling;
  if (!p || !p.classList.contains('swap-theme-note')) { p = document.createElement('p'); p.setAttribute('role', 'status'); label.after(p); }
  p.className = `status swap-theme-note${isError ? ' error' : ''}`;
  p.textContent = text;
}

// A direction EDHREC had no page for: said here, beside the picker, where the reader is.
const themeNote = () => (ctx?.note ? `<p class="status error swap-theme-note" role="status">${esc(ctx.note)}</p>` : '');

const tag = (tone, text) => `<span class="tag ${tone}">${esc(text)}</span>`;
const rowId = (s) => `sw-${s.kind}-${swapKey(s.name).replace(/[^a-z0-9]+/g, '-')}`;

// A card picture: the whole card, never cropped or covered (Scryfall's rules). Sharp screens get the bigger one.
function pic(c, cls, sizes) {
  if (!c?.image) return `<span class="swap-tile ${cls}" aria-hidden="true">${esc(c?.primary_type || 'Card')}</span>`;
  const set = c.image_normal ? ` srcset="${esc(c.image)} 146w, ${esc(c.image_normal)} 488w" sizes="${sizes}"` : '';
  return `<img class="${cls}" src="${esc(c.image)}"${set} alt="" loading="lazy" decoding="async" width="146" height="204" data-type="${esc(c.primary_type || 'Card')}">`;
}

// The swap as pictures: what goes on the left, what comes in on the right. A picture jumps to its row.
function strip(r) {
  const side = (kind, items, qty) => {
    if (!items.length) return '';
    return `<div class="swap-side ${kind}">
      <p class="swap-side-label">${kind === 'out' ? `${qty} out` : `${qty} in`}</p>
      <ul>${items.map(s => `<li><a href="#${rowId(s)}" class="swap-card">${pic(s.card, 'swap-big', '(min-width: 700px) 150px, 80px')}<span title="${esc(s.name)}">${s.qty > 1 ? `${s.qty} × ` : ''}${esc(s.name.split(' // ')[0])}${s.dup ? ' (extra copy)' : ''}</span><em class="swap-chip">${s.dup ? 'extra copy' : `${kind === 'out' ? '−' : '+'}${s.qty} ${esc(LABELS[s.gap] || s.type)}`}</em></a></li>`).join('')}${
        items.length > 4 ? `<li class="swap-more-li"><a class="swap-more" href="#swaps-${kind === 'out' ? 'cut' : 'add'}">+${items.length - 3} more ${kind === 'out' ? 'to cut' : 'to add'}, below</a></li>` : ''}</ul>
    </div>`;
  };
  const both = r.cuts.length && r.adds.length;
  return `<div class="swap-strip${both ? '' : ' one'}">
    ${side('out', r.cuts, r.cutQty)}
    ${both ? '<span class="swap-arrow" aria-hidden="true"></span>' : ''}
    ${side('in', r.adds, r.addQty)}
  </div>`;
}

// The numbers as bars: one line per row the swaps move, or that is still 2 or more short. The centre line is the
// average; the outline is your list now, the solid bar your list after the swaps.
function barsCard(gaps, recount, mv) {
  const rows = new Map();
  // Rows still short are kept even when no swap reached them; a row only over (and untouched) is in the "Still over" line.
  for (const g of gaps.short) rows.set(g.key, { label: LABELS[g.key], before: g.mine, after: g.mine, avg: g.avg });
  for (const x of recount) rows.set(x.key, { label: x.label, before: x.before, after: x.after, avg: x.avg });
  if (!rows.size && !mv.heavy) return '';
  const list = [...rows.values()].sort((a, b) => Math.abs(b.before - b.avg) - Math.abs(a.before - a.avg));
  const scale = Math.min(8, Math.max(4, ...list.map(x => Math.max(Math.abs(x.before - x.avg), Math.abs(x.after - x.avg)))));
  const unit = 50 / scale;
  const geo = (d) => { const c = Math.max(-scale, Math.min(scale, d)); return { l: 50 + Math.min(0, c) * unit, w: Math.abs(c) * unit }; };
  const line = (x) => {
    const d0 = x.before - x.avg, d1 = x.after - x.avg;
    const a = geo(d0), b = geo(d1);
    // Within 1 of the average counts as level: only a gap of 2 or more is a fault, as the lines below say.
    const tone = (d) => (d <= -2 ? 'under' : d >= 2 ? 'over' : 'level');
    const moved = x.before !== x.after;
    const word = d1 === 0 ? 'level' : d1 < 0 ? `${-d1} under${d1 > -2 ? ', fine' : ''}` : `${d1} over${d1 < 2 ? ', fine' : ''}`;
    return `<li class="swap-bar ${tone(d1)}${moved ? ' moved' : ''}" style="--l0:${a.l}%;--w0:${a.w}%;--l1:${b.l}%;--w1:${b.w}%">
      <p class="swap-bar-head"><b>${esc(x.label)}</b><span class="swap-bar-num">${moved ? `${x.before} <span aria-label="to">→</span> ${x.after}` : x.before}</span><small>average ${x.avg}</small></p>
      <div class="swap-track" role="img" aria-label="${esc(`${x.label}: ${moved ? `${x.before} now, ${x.after} after the swaps` : `${x.before}`}, average ${x.avg}: ${word}`)}">
        ${moved ? `<span class="was ${tone(d0)}"></span>` : ''}<span class="now"></span>${d1 === 0 ? '<span class="mark"></span>' : ''}
      </div>
    </li>`;
  };
  return `<div class="card swap-nums">
    <p class="eyebrow">Your numbers against the average</p>
    ${rows.size ? `<ul class="swap-bars">${list.map(line).join('')}</ul>
    <p class="swap-key"><span class="k-was"></span>now <span class="k-now"></span>after the swaps <span class="k-mid"></span>average <span class="k-dot"></span>level <span class="k-red"></span>under <span class="k-amber"></span>over</p>` : ''}
    ${mv.heavy ? `<p class="swap-mv">Average mana value ${mv.mine.toFixed(2)}, the average deck's ${mv.avg.toFixed(2)}: a heavier curve.</p>` : ''}
  </div>`;
}

const ROLE_ONE = { Ramp: 'Ramp', 'Card draw': 'Card draw', Removal: 'Removal', 'Board wipes': 'Board wipe', Counterspells: 'Counterspell', Tutors: 'Tutor' };
const used = new Set();   // view-transition names on screen: each must be unique
const BACKING = /decks with this commander run it|EDHREC lists for this commander/;

// A count line already said by a card above in the same group ("Removal: 10 now, 8 after the swaps, …") is not
// said again. Only a whole count line goes: a card's own reasons are never dropped.
const COUNT_LINE = /^[A-Z][A-Za-z ]+: (?:\d+ now, \d+ after the swaps|still \d+ after the swaps|you run \d+), the average runs \d+(?:, level with it)?\.$/;
function fresh(line, seen) {
  if (!seen || !COUNT_LINE.test(line)) return line;
  if (seen.has(line)) return '';
  seen.add(line);
  return line;
}

// A stop line, short: "Still short: Ramp (2 more). Cards that would fill it are below: you pick what goes." The
// full list of what holds every other card folds away under "Why nothing else can go".
const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function leftLine(x) {
  // Over size with nothing that can go: the cause list folds the same way.
  const o = x.match(/^(Your list is still \d+ over \d+\.) Nothing (else )?can go: ([^]*?\.) (Pick (?:that one|those \d+) yourself[^]*)$/);
  if (o) return `<p class="swap-left">${esc(`${o[1]} ${o[4]}`)}</p><details class="swap-text swap-why-not"><summary>What holds the ${o[2] ? 'other ' : ''}cards</summary><p class="swap-back">${esc(cap1(o[3]))}</p></details>`;
  const m = x.match(/^(Still short: [^.]*\.) (Nothing (?:else )?can make room: [^]*?\.)( Cards that would fill [^]*)$/);
  if (!m) return `<p class="swap-left">${esc(x)}</p>`;
  return `<p class="swap-left">${esc(m[1] + m[3])}</p><details class="swap-text swap-why-not"><summary>Why nothing ${/else/.test(m[2]) ? 'else ' : ''}can go</summary><p class="swap-back">${esc(m[2])}</p></details>`;
}

function row(s, seen = null) {
  const c = s.card || {};
  const act = s.kind === 'cut' || s.kind === 'couldgo' ? 'keep' : 'skip';
  // A spell that costs less as the game goes on (Blasphemous Act) says so beside its mana value.
  const cheaper = /\bcosts? [^.]*\bless to cast\b/i.test(s.card?.oracle_text || '');
  const meta = [s.type, s.type === 'Land' ? '' : `${costWords(s)} mana${cheaper ? ', costs less' : ''}`, ...s.roles.map(r => ROLE_ONE[r] || r)].filter(Boolean);
  let vt = 'sw-' + swapKey(s.name).replace(/[^a-z0-9]+/g, '-');
  while (used.has(vt)) vt += '-x';
  used.add(vt);
  const name = `${s.qty > 1 ? `${s.qty} × ` : ''}${esc(s.name)}`;
  const text = String(c.oracle_text || '').trim();
  const why = s.why.filter(w => w !== 'In your sideboard.' && !BACKING.test(w)).map(w => fresh(w, seen)).filter(Boolean);
  const back = s.why.find(w => BACKING.test(w));
  // One reason line in view; the rest of the reasons, EDHREC's numbers and the card text fold away.
  // Every card shows a line: when nothing else speaks for it, EDHREC's numbers lead.
  const lead = why[0] || back || '';
  const more = [...why.slice(1), ...(back && why.length ? [back] : [])];
  return `<li class="swap-row" id="${rowId(s)}" tabindex="-1" style="view-transition-name:${vt}">
    ${pic(c, 'swap-pic', '(min-width: 1100px) 88px, 64px')}
    <div class="swap-head">
      ${c.scryfall_uri ? `<a class="swap-name" href="${esc(c.scryfall_uri)}" target="_blank" rel="noopener">${name}</a>` : `<span class="swap-name">${name}</span>`}
      <p class="swap-meta dots">${dots(meta)}</p>
      ${s.side ? '<span class="swap-flag">In your sideboard</span>' : ''}${s.lessPlayed ? '<span class="swap-flag">Less played</span>' : ''}
    </div>
    ${s.dup ? '<span class="swap-btn swap-one">One copy stays</span>' : `<button type="button" class="swap-btn" data-act="${act}" data-name="${esc(s.name)}"
      aria-label="${act === 'keep' ? `Keep ${esc(s.name)}: do not offer it as a cut` : `Skip ${esc(s.name)}: do not offer it again`}">${act === 'keep' ? 'Keep' : 'Skip'}</button>`}
    <div class="swap-why">
      ${lead ? `<p>${esc(lead)}</p>` : ''}
      ${more.length || text ? `<details class="swap-text"><summary>${more.length ? 'More, and card text' : 'Card text'}</summary>${more.map(w => `<p class="swap-back">${esc(w)}</p>`).join('')}${text ? `<p class="swap-oracle">${esc(text)}</p>` : ''}</details>` : ''}
    </div>
  </li>`;
}

function list(kind, items, r) {
  if (!items.length) return '';
  const qty = kind === 'cut' ? r.cutQty : r.addQty;
  const groups = grouped(items, r).map(g => `<div class="swap-group">
      <p class="swap-gap">${esc(g.title)}</p>
      <ul class="swap-rows">${(() => { const seen = new Set([g.title]); return g.items.map(x => row(x, seen)).join(''); })()}</ul>
    </div>`).join('');
  return `<section class="swap-list ${kind}" aria-labelledby="swaps-${kind}">
    <h3 id="swaps-${kind}" tabindex="-1">${kind === 'cut' ? 'Cut' : 'Add'} <span class="swap-qty">${qty}</span></h3>
    <p class="swap-lead">${kind === 'cut' ? `${r.size.over > 0 ? `Your list is over size, so ${r.size.over === 1 ? 'one has' : 'some have'} to go.` : 'Each one makes room for an add.'} Keep leaves a card in your deck.${r.plan && !r.cuts.some(c => c.last && c.held) ? ` Cards that fit your ${esc(r.plan.value)} ${r.plan.word} stay${r.plan.mixed ? (r.plan.auto ? ' (what your list is built around, and what it uses most)' : ' (the one you picked, and what your list uses most)') : r.plan.picked ? '' : ` (the direction${r.plan.plans.length > 1 ? 's' : ''} your list uses most)`}.` : ''}${r.tribe && !r.tribePlan ? ` Your ${esc(r.tribePlural)} stay: ${esc(r.cmdrShort || 'your commander')} counts them.` : ''}${favLine(r)}`
    : `${ctx.deck.side.length ? 'Your sideboard gets no head start; a card from it says so. ' : ''}Skip brings the next card.`}</p>
    ${groups}
  </section>`;
}

// Names the favourites this list runs, so the page says why they never show as cuts.
function favLine(r) {
  const mine = new Set(ctx.deck.main.map(e => swapKey(e.name)));
  const fav = favourites().filter(n => mine.has(swapKey(n)));
  // A doubled favourite's extra copy does go (one of each card): say so rather than "never".
  const dupFav = fav.some(n => (r?.cuts || []).some(x => x.dup && swapKey(x.name) === swapKey(n)));
  return fav.length ? ` Your favourites ${dupFav ? 'stay (only a second copy of one goes)' : 'never show here'}: ${fav.map(n => n.split(',')[0]).join(', ')}.` : '';
}

// What Keep and Skip hid, by name, on screen (not only for screen readers), and the one button that brings them back.
function hiddenButton(r) {
  const n = r.kept + r.skipped;
  if (!n) return '';
  const m = memory();
  const said = [m.keep.length ? `Kept: ${m.keep.join(', ')}.` : '', m.skip.length ? `Skipped: ${m.skip.join(', ')}.` : ''].filter(Boolean).join(' ');
  const one = m.keep.length + m.skip.length === 1 ? (m.keep[0] || m.skip[0]) : '';
  return `${said ? `<span class="note swap-kept">${esc(said)}</span>` : ''}<button type="button" class="btn small line" id="swapsBack">${one ? `Undo ${m.keep.length ? 'Keep' : 'Skip'} on ${esc(one.split(' // ')[0])}` : `Undo ${plural(n, 'Keep or Skip', 'Keeps and Skips')}`}</button>`;
}

// A notice for the deck plan block (plan-view.js) each time this block draws: it only listens, nothing waits for it.
const notify = (state, extra = {}) => document.dispatchEvent(new CustomEvent('cdb:swaps', { detail: { state, ...extra } }));

const NOTE = '<p class="note swap-note">Roles come from rules text, so read a card before you swap it. EDHREC\'s numbers set the averages and the order; they are never the reason on their own.</p>';

function draw() {
  const r = last = compute();
  used.clear();
  const top = [];
  const lists = list('cut', r.cuts, r) + list('add', r.adds, r);
  if (r.rough) top.push(`<p class="swap-rough">Only ${plural(r.sample, 'deck')} on EDHREC match this filter, so its numbers are rough. Try "All decks" for a bigger sample.</p>`);
  if (lists) {
    top.push(strip(r));
    top.push(`<p class="swap-count">${esc(countLine(r))}</p>`);
    top.push(`<div class="swap-acts"><button type="button" class="btn small dark" id="swapsCopy">Copy the list</button>${hiddenButton(r)}</div>`);
    top.push(themePicker(), themeNote());
    top.push(...leftoverLines(r).map(leftLine));
  } else {
    const msg = quietLine(r);
    top.push(`<div class="card swap-quiet">
      ${msg ? `<p class="swap-count">${esc(msg)}</p>` : ''}
      ${leftoverLines(r).map(leftLine).join('')}
      ${hiddenButton(r) ? `<div class="swap-acts">${hiddenButton(r)}</div>` : ''}
      ${themePicker()}${themeNote()}
    </div>`);
  }
  const ideas = r.ideas?.length ? `<section class="swap-list add swap-ideas" aria-labelledby="swaps-ideas">
    <h3 id="swaps-ideas" tabindex="-1">Ideas <span class="swap-qty">${r.ideas.length}</span></h3>
    <p class="swap-lead">Less played cards tied to ${esc(searchedNames()[0] || 'your commander')}${r.plan ? ` that use your ${esc(r.plan.value)} ${r.plan.word} or` : ', each one'} answer${r.plan ? '' : 's'} other players' boards. Nothing has to go for them. Skip brings the next one.</p>
    <ul class="swap-rows">${r.ideas.map(x => row(x)).join('')}</ul>
  </section>` : '';
  // Rows no swap could close: a few cards that would fill each, for the player to pick the cut themselves.
  const options = r.options?.length ? `<section class="swap-list add swap-options" aria-labelledby="swaps-options">
    <h3 id="swaps-options" tabindex="-1">Could come in <span class="swap-qty">${r.options.reduce((n, o) => n + o.items.length, 0)}</span></h3>
    <p class="swap-lead">No card in your list stood out to make room for these: if you want one, you choose what goes. Skip brings the next one.</p>
    ${r.options.map(o => `<div class="swap-group">
      <p class="swap-gap">${esc(o.label)}: ${o.left} short${r.adds.length || r.cuts.length ? ' after the swaps' : ''}</p>
      <ul class="swap-rows">${o.items.map(x => row(x)).join('')}</ul>
    </div>`).join('')}
  </section>` : '';
  // Over size and nothing stood out: a few cards that could go, for the player to pick.
  const couldGo = r.couldGo?.length ? `<section class="swap-list cut swap-could-go" aria-labelledby="swaps-could-go">
    <h3 id="swaps-could-go" tabindex="-1">Could go <span class="swap-qty">${r.couldGo.length}</span></h3>
    <p class="swap-lead">${r.couldGoSoft
      ? `Your list is still over ${r.size.target}, and every card left has a reason to stay. ${r.couldGo.length === 1 ? 'This one has the weakest' : 'These have the weakest'}: each says ${r.couldGo.some(x => x.held) ? 'what keeps it' : 'what it would leave short'}. Pick one, or any card you like.`
      : `Your list is still over ${r.size.target}, and no ${r.cuts.length ? 'other ' : ''}card stood out to go. ${r.couldGo.length === 1 ? `This one is off your plan${r.tribe ? ` and is not a ${esc(r.tribe)}` : ''}: pick it, or any card you like.` : `These are off your plan${r.tribe ? ` and are not ${esc(r.tribePlural)}` : ''}: pick one, or any card you like.`}`} Keep leaves a card in your deck.</p>
    <ul class="swap-rows">${r.couldGo.map(x => row(x)).join('')}</ul>
  </section>` : '';
  const nums = barsCard(r.gaps, r.recount, r.gaps.mv);
  const body = $('#swapsBody');
  body.innerHTML = `<div class="swap-top">${top.join('')}</div>`
    // With no swap at all, the cards that could come in lead (on a phone they would sit below the bars otherwise).
    + (nums || lists || ideas || options || couldGo ? `<div class="swap-grid">${lists ? `${nums}${lists}${couldGo}${options}` : `${couldGo}${options}${nums}`}${ideas}</div>` : '')
    + NOTE;
  notify('ready', { result: r, data: ctx.data, deck: ctx.deck, cards: ctx.cards, allCards: ctx.allCards || [], commanders: searchedNames() });
  fitNames(body);
  // A picture that cannot load becomes a card-shaped tile with the card's type on it: never an empty box.
  for (const img of body.querySelectorAll('img.swap-big, img.swap-pic')) {
    const fail = () => {
      const t = document.createElement('span');
      t.className = `swap-tile ${img.className}`;
      t.setAttribute('aria-hidden', 'true');
      t.textContent = img.dataset.type;
      img.replaceWith(t);
    };
    if (img.complete && !img.naturalWidth) fail();
    else img.addEventListener('error', fail, { once: true });
  }
}

function drawWaiting(message, isError) {
  last = null;
  const { avg, mine } = ctx;
  const gaps = findGaps(avg, mine);
  $('#swapsBody').innerHTML = `<div class="swap-top"><p class="status${isError ? ' error' : ''}" role="status">${esc(message)}</p>`
    + (isError ? '<div class="swap-acts"><button type="button" class="btn small dark" id="swapsRetry">Try again</button></div>' : '')
    + themePicker()
    + `</div><div class="swap-grid">${barsCard(gaps, [], gaps.mv)}</div>`;
  notify(isError ? 'error' : 'waiting', { message, deck: ctx.deck });
}

// Row changes after Keep or Skip slide into place where the browser can do it and motion is allowed.
function redraw() {
  const calm = !document.startViewTransition || !matchMedia('(prefers-reduced-motion: no-preference)').matches;
  if (calm) return draw();
  const t = document.startViewTransition(draw);
  t.ready?.catch(() => {});
  t.finished?.catch(() => {});
}

// A direction picked here: once the block draws again, the page comes back to it (the sections above it change
// height when the direction changes). A search that fails puts the picker back as it was.
let jumpBack = false;
const backToBlock = () => {
  if (!jumpBack) return;
  jumpBack = false;
  const box = $('#swaps');
  box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  // Sections above can still change height while pictures and fonts load (the page's look adds its own
  // entrances): if the block has drifted once the scroll is done, put it back, unless the player has scrolled.
  let moved = false;
  const mark = () => { moved = true; };
  addEventListener('wheel', mark, { once: true, passive: true });
  addEventListener('touchmove', mark, { once: true, passive: true });
  addEventListener('keydown', mark, { once: true });
  for (const t of [700, 1400]) setTimeout(() => {
    if (!moved && Math.abs(box.getBoundingClientRect().top) > 60) box.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, t);
};
document.addEventListener('deck:search-end', (e) => {
  if (e.detail?.ok || !jumpBack) return;
  jumpBack = false;
  const pick = document.querySelector('#swapsTheme');
  if (!pick) return;
  pick.disabled = false;
  pick.value = ctx?.data?.theme || '';
  // The search failed (EDHREC did not answer): say so here; the comparison on screen is unchanged.
  pickerNote(pick, 'EDHREC did not answer for that direction, so this still compares against the one shown. Try again in a minute.', true);
});

// ctx: { data, avg, mine, deck, cards, loadCards, api }, or null to hide the block.
export async function showSwaps(next) {
  ctx = next;
  const my = ++run;
  const on = !!ctx;
  $('#swaps').hidden = !on;
  $('#swapsLink').hidden = !on;
  $('#swapsJump').hidden = !on;
  if (!on) { notify('hidden'); return; }
  lede();
  const other = otherCommander();
  if (other) {
    last = null;
    const names = other.pasted.join(' + ');
    $('#swapsBody').innerHTML = `<div class="swap-top"><div class="card swap-quiet">
      <p class="swap-count">Your paste names ${esc(other.pasted.join(' and '))} as its commander, but these averages are for ${esc(other.searched.join(' and '))}. Suggestions for another commander would not fit your deck.</p>
      <div class="swap-acts"><button type="button" class="btn small dark" id="swapsSearch" data-q="${esc(names)}">Get averages for ${esc(names)}</button></div>
    </div></div>`;
    notify('other', { deck: ctx.deck, pasted: other.pasted, searched: other.searched });
    return;
  }
  const { data } = ctx;
  const key = [data.slug, data.bracket, data.theme, data.budget].join('|');
  pool = pools.get(key) || null;
  try {
    if (!pool) {
      drawWaiting('Working out what to cut and add…');
      const params = new URLSearchParams({ slug: data.slug });
      if (data.bracket) params.set('bracket', data.bracket);
      if (data.theme) params.set('theme', data.theme);
      if (data.budget) params.set('budget', data.budget);
      const played = await ctx.api(`/api/played?${params}`);
      if (my !== run) return;
      pools.set(key, played);
      pool = played;
    }
    // The sideboard and the cards other decks play need their card data too (types, rules text, pictures).
    await ctx.loadCards([...pool.cards.map(c => c.name), ...ctx.deck.side.map(e => e.name), ...ctx.deck.commanders.map(e => e.name)]);
    if (my !== run) return;
    draw();
    backToBlock();
  } catch (err) {
    if (my !== run) return;
    drawWaiting(`Could not work out suggestions: ${err.message}`, true);
    backToBlock();
  }
}

$('#swaps').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !ctx) return;
  if (b.dataset.act === 'keep' || b.dataset.act === 'skip') {
    const m = memory();
    m[b.dataset.act].push(b.dataset.name);
    store.set(memKey(), m);
    const kind = b.dataset.act === 'keep' ? 'cut' : 'add';
    redraw();
    $('#swapsSay').textContent = b.dataset.act === 'keep' ? `Kept ${b.dataset.name}. It will not be offered as a cut.` : `Skipped ${b.dataset.name}. It will not be offered again.`;
    // The pressed button is gone: the focus moves to the next card of the same list, or to the way back.
    (document.querySelector(`.swap-list.${kind} .swap-btn`) || $('#swapsBack') || $('#swapsTitle'))?.focus({ preventScroll: true });
  } else if (b.id === 'swapsBack') {
    store.set(memKey(), { keep: [], skip: [] });
    redraw();
    $('#swapsSay').textContent = 'Every kept and skipped card is back.';
    (document.querySelector('.swap-list .swap-btn') || $('#swapsTitle'))?.focus({ preventScroll: true });
  } else if (b.id === 'swapsCopy' && last) {
    const text = swapsText(last);
    try { await navigator.clipboard.writeText(text); } catch {
      // Older browsers, or a page that is not allowed to use the clipboard: copy through a hidden box.
      const box = document.createElement('textarea');
      box.value = text; box.setAttribute('readonly', ''); box.className = 'sr';
      document.body.append(box); box.select();
      try { document.execCommand('copy'); } catch { /* nothing more to try */ }
      box.remove();
    }
    b.textContent = 'Copied';
    $('#swapsSay').textContent = 'The cut and add list is copied.';
    setTimeout(() => { if (b.isConnected) b.textContent = 'Copy the list'; }, 1800);
  } else if (b.id === 'swapsRetry') {
    showSwaps(ctx);
  } else if (b.id === 'swapsSearch') {
    $('#commander').value = b.dataset.q;
    $('#search').requestSubmit();
  }
});

// A card name under its picture breaks only between words (first look 22: "Devastatin / g Onslaught" on a phone).
// A word wider than the picture makes the name's type smaller, down to 9 px; only a word that still does not fit
// may break inside.
function fitNames(root) {
  const cx = document.createElement('canvas').getContext('2d');
  const fontOf = (el) => { const cs = getComputedStyle(el); return `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; };
  for (const s of root.querySelectorAll('.swap-strip .swap-card > span:not(.swap-tile)')) {
    if (s.dataset.full) s.textContent = s.dataset.full;
    s.style.fontSize = '';
    s.classList.add('swap-fit');
    let size = parseFloat(getComputedStyle(s).fontSize);
    while (s.scrollWidth > s.clientWidth + 0.5 && size - 0.5 >= 9) { size -= 0.5; s.style.fontSize = `${size}px`; }
    if (s.scrollWidth <= s.clientWidth + 0.5) continue;
    // Still too wide at 9 px (320 px phones: "Devastating" in a 50 px label): the long word breaks with a hyphen
    // at the last place that fits ("Devastat-ing"), never mid-word without one (strict 23).
    cx.font = fontOf(s);
    const room = s.clientWidth;
    const hyph = (w) => {
      if (cx.measureText(w).width <= room) return w;
      // At least three letters each side of the hyphen ("Master-work", never "Masterwo-rk").
      let i = w.length - 3;
      while (i > 3 && cx.measureText(`${w.slice(0, i)}-`).width > room) i--;
      return i > 3 && w.length - i >= 3 ? `${w.slice(0, i)}\u00AD${hyph(w.slice(i))}` : w;
    };
    s.dataset.full = s.textContent;
    s.textContent = s.textContent.split(' ').map(hyph).join(' ');
  }
  // The direction picker drops its "Against" when its longest choice would be cut off (strict 23: the quiet card
  // at 320 px showed "Against Equipment dec").
  for (const sel of root.querySelectorAll('#swapsTheme')) {
    for (const o of sel.options) { if (!o.dataset.full) o.dataset.full = o.textContent; o.textContent = o.dataset.full; }
    cx.font = fontOf(sel);
    const cs = getComputedStyle(sel);
    const room = sel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
    if ([...sel.options].some(o => cx.measureText(o.textContent).width > room)) {
      for (const o of sel.options) o.textContent = o.dataset.full.replace(/^Against (all decks|.+ decks)/, (m, x) => x.charAt(0).toUpperCase() + x.slice(1));
    }
  }
}
let fitTimer = 0;
const refit = () => { const b = typeof document !== 'undefined' && document.querySelector('#swapsBody'); if (b) fitNames(b); };
if (typeof addEventListener === 'function') addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(refit, 150); });
// The web fonts can arrive after the block is drawn and change every name's width.
if (typeof document !== 'undefined' && document.fonts) document.fonts.ready.then(refit);
