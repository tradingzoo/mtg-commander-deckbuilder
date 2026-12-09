// "Your deck plan": one block at the top of the results that pulls the page's answers together for a deck: its
// direction, the cuts and adds for the first test block, up to 3 hidden gems, and a short test plan. The logic is in
// plan.js. This file only listens to the page (it never changes what other blocks show), except for one thing: after a
// deck link import, when the list clearly leans on one EDHREC direction and the player has not picked one, it asks
// the page to switch to that direction once (window.cdbSetTheme), so the cuts, adds and gems are measured against it.
//   deck:imported  import-ui.js, just before its Compare: { main, title, site, url }
//   deck:plan-fail import-ui.js, when that Compare failed: { message }
//   cdb:swaps      swaps-view.js, each time the cut and add block draws: { state, result, data, deck, cards, allCards, commanders }
//   cdb:theme      app.js, after each search: { slug, value, count }
//   deck:search-end app.js, after each search: { ok }
import { deckToText } from './deck-import.js';
import { slugFromInput } from './classify.js';
import { swapKey, quietLine, leftoverLines } from './swaps.js';
import { deckDirections, pickDirection, planGems, testPlan, newList, shortWhy, directionLine, planText, shareText, gemLine, gapSummary, MAX_SHOWN } from './plan.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
const box = $('#plan');
const body = $('#planBody');

// The direction this block switched to, per commander, so a later visit never mistakes it for the player's own pick.
const AUTO_KEY = 'plan:auto';
const autoTheme = (slug) => { const a = store.get(AUTO_KEY); return a && a.cmdr === slug ? a.theme : null; };
// The direction the player last chose by hand for a commander (a chip, the cut and add picker, "Compare against all
// decks instead"): a theme slug, '' for all decks, or undefined when they never chose. An import never overrides it.
const PICK_KEY = 'plan:pick';
const playerPick = (slug) => { const m = store.get(PICK_KEY); return m && typeof m === 'object' && slug in m ? m[slug] : undefined; };
function remember(slug, theme) {
  if (!slug) return;
  const m = store.get(PICK_KEY);
  const next = m && typeof m === 'object' ? m : {};
  next[slug] = theme || '';
  store.set(PICK_KEY, next);
  store.del(AUTO_KEY);
}

let armed = null;     // the one-tap run under way: { keys, title, site, url, step, switched, expect }
let shown = null;     // the deck the plan on screen describes: { title, site, url } (kept across Keep/Skip and direction changes)
let last = null;      // the last cut and add result (a 'ready' notice) and the plan made from it
let plan = null;

const keysOf = (main) => new Set((main || []).map(e => swapKey(e.name)));
// The same deck: Compare reads the list box that the import filled, so the names match, give or take a card the
// parser trims (a commander listed in the main deck).
function sameDeck(a, b) {
  if (!a || !b || !a.size || !b.size) return false;
  let hit = 0;
  for (const k of a) if (b.has(k)) hit++;
  return hit / Math.max(a.size, b.size) >= 0.9;
}

// ---------- steps while it works ----------
const STEPS = ['Read the deck', 'Compare it with the average', 'Find its direction', 'Work out cuts and adds'];
function drawSteps(at, note = '') {
  box.hidden = false;
  body.innerHTML = `<ol class="plan-steps">${STEPS.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${esc(s)}${i < at ? '<span class="sr"> (done)</span>' : i === at ? '<span class="sr"> (working)</span>' : ''}</li>`).join('')}</ol>
    ${note ? `<p class="status" role="status">${esc(note)}</p>` : ''}`;
}
function drawMessage(text, isError = true) {
  box.hidden = false;
  body.innerHTML = `<p class="status${isError ? ' error' : ''}" role="status">${esc(text)}</p>`;
}
function hide() {
  box.hidden = true;
  body.innerHTML = '';
  plan = null;
}

// ---------- the plan ----------
function build(detail, note) {
  const { result, data, deck, cards, allCards, commanders } = detail;
  const themes = Array.isArray(data.themes) ? data.themes : [];
  const dirs = deckDirections({ themes, main: deck.main, cards, commanders });
  const t = data.theme ? (themes.find(x => x.slug === data.theme) || { slug: data.theme, value: data.theme }) : null;
  const auto = !!t && autoTheme(data.slug) === t.slug;
  const choice = t ? null : pickDirection(dirs);
  const decks = Number(data.commander?.num_decks) || 0;
  const test = testPlan(result, { theme: t });
  const now = test.blocks.now;
  const row = (s) => ({ name: s.name, qty: s.qty || 1, why: shortWhy(s), card: s.card, side: !!s.side, lessPlayed: !!s.lessPlayed });
  const gemList = planGems({ data, allCards, cards, main: deck.main, adds: result.adds, commanders });
  const cmdrs = deck.commanders?.length ? deck.commanders : commanders.map(n => ({ qty: 1, name: n }));
  const list = newList(deck.main, now);
  return {
    title: shown?.title || commanders.join(' + '),
    site: shown?.site || '', url: shown?.url || '',
    commander: commanders.join(' + '),
    theme: t, auto, dirs, choice,
    direction: directionLine({ choice, dirs, theme: t, auto, decks }),
    note: note || '',
    cuts: now.cuts.map(row), adds: now.adds.map(row),
    moreCuts: result.cuts.length > now.cuts.length || result.adds.length > now.adds.length,
    total: { cuts: result.cutQty, adds: result.addQty },
    // With no swap, the cut and add block's own words for why (never a line of this block's making).
    quiet: !result.cuts.length && !result.adds.length ? (quietLine(result) || leftoverLines(result)[0] || '') : '',
    gems: gemList.map(g => ({ name: g.name, tags: g.tags, card: g.card, share: g.share, fromAll: g.fromAll, line: gemLine(g) })),
    gaps: gapSummary(result),
    engineNote: engineNote(t, result),
    test,
    // Commander and the main deck only: the list to lock for the test games. A site's sideboard can hold maybeboard
    // cards and token rows (strict 2), which would paste into Moxgate as cards.
    listText: deckToText({ commanders: cmdrs, main: list }),
    listCount: list.reduce((n, e) => n + e.qty, 0),
  };
}

// The cut and add check reads a list's plan by its own words (Equipment, Dwarves, Tokens ...). When the direction on
// screen is one it has no words for (Goblins), its reasons name the plans it does read: say so, so "built around
// Goblins" above and "your Tokens plan" below do not read as a contradiction (first look 3).
function engineNote(t, result) {
  const plan = result?.plan;
  if (!t || !plan || plan.plans?.some(x => x.slug === t.slug)) return '';
  // "Kept as well" only when it is true: the check never cuts the commander's own creature type (Krenko's Goblins).
  const tribe = [result.tribe, result.tribePlural].filter(Boolean).map(x => String(x).toLowerCase());
  const kept = tribe.includes(String(t.value || '').toLowerCase()) || tribe.includes(String(t.slug || '').toLowerCase());
  return `The reasons below come from the cut and add check, which reads your list by its ${plan.value} cards${kept ? `; it never cuts your ${t.value} either` : ''}.`;
}

function pic(c) {
  return c?.image
    ? `<img src="${esc(c.image)}" alt="" loading="lazy" decoding="async" width="146" height="204">`
    : `<span class="plan-tile" aria-hidden="true">${esc(c?.primary_type || 'Card')}</span>`;
}
// The card's whole rules text, folded away: the reason quotes one line, this shows the rest (+3/+0 on Gimli's Axe).
function cardText(c) {
  const t = String(c?.oracle_text || (c?.card_faces || []).map(f => f.oracle_text).filter(Boolean).join('\n//\n') || '').trim();
  return t ? `<details class="plan-text"><summary>Card text</summary><p>${esc(t)}</p></details>` : '';
}
const nameOf = (x) => `${x.qty > 1 ? `${x.qty} × ` : ''}${esc(String(x.name).split(' // ')[0])}`;
function rows(items, kind) {
  return `<ul class="plan-rows ${kind}">${items.slice(0, MAX_SHOWN).map(x => `<li>${pic(x.card)}<div><b>${nameOf(x)}</b>${x.side ? '<span class="plan-flag">In your sideboard</span>' : ''}${x.lessPlayed ? '<span class="plan-flag">Less played</span>' : ''}<p>${esc(x.why)}</p>${cardText(x.card)}</div></li>`).join('')}</ul>`
    + (items.length > MAX_SHOWN ? `<p class="note">And ${items.length - MAX_SHOWN} more in <a href="#swaps">Cut / add</a>.</p>` : '');
}

function draw(p) {
  plan = p;
  box.hidden = false;
  const swaps = p.cuts.length || p.adds.length;
  const swapsNow = swaps;
  const back = p.auto ? '<button type="button" class="linkbtn" id="planAll">Compare against all decks instead</button>' : '';
  const next = p.test.blocks.later.pairs;
  body.innerHTML = `
    <div class="plan-top">
      <div>
        <h3>${esc(p.title)}</h3>
        <p class="muted small">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">Open on ${esc(p.site || 'the site')}</a> · ` : ''}${swapsNow ? `${esc(p.listCount)} cards after these swaps` : `No swaps this block · ${esc(p.listCount)} cards`}</p>
      </div>
      <div class="plan-acts">
        <button type="button" class="btn small dark" id="planCopyList">${swapsNow ? 'Copy the new list' : 'Copy the list'}</button>
        <button type="button" class="btn small line" id="planCopy">Copy the plan</button>
      </div>
    </div>
    <p id="planSay" class="sr" role="status"></p>
    ${p.note ? `<p class="warnline">${esc(p.note)}</p>` : ''}
    <div class="plan-grid">
      <section class="plan-part plan-dir" aria-labelledby="planDirH">
        <h3 id="planDirH"><span class="plan-n" aria-hidden="true">1</span>Direction</h3>
        <p>${esc(p.direction)}</p>
        <p class="plan-links"><a href="#direction">${p.theme ? 'Change direction' : 'See the directions'}</a>${back}</p>
      </section>
      <section class="plan-part plan-swaps" aria-labelledby="planSwapsH">
        <h3 id="planSwapsH"><span class="plan-n" aria-hidden="true">2</span>${swaps ? 'Cut and add, this block' : 'Cut and add'}</h3>
        <p class="plan-gaps">${esc(p.gaps)}</p>
        ${p.engineNote ? `<p class="note">${esc(p.engineNote)}</p>` : ''}
        ${swaps ? `${p.cuts.length ? `<h4>Cut <span class="plan-q">${p.cuts.reduce((n, c) => n + c.qty, 0)}</span></h4>${rows(p.cuts, 'cut')}` : ''}
          ${p.adds.length ? `<h4>Add <span class="plan-q">${p.adds.reduce((n, c) => n + c.qty, 0)}</span></h4>${rows(p.adds, 'add')}` : ''}
          ${next ? `<p class="note">${next} more swap${next === 1 ? '' : 's'} wait for the next block of games.</p>` : ''}`
          : `<p>${esc(p.quiet || 'Nothing to cut or add for now.')}</p>`}
        <p class="plan-links"><a href="#swaps">Every cut and add, with reasons, Keep and Skip</a></p>
      </section>
      <section class="plan-part plan-gems" aria-labelledby="planGemsH">
        <h3 id="planGemsH"><span class="plan-n" aria-hidden="true">3</span>Hidden gems to try</h3>
        ${p.gems.length ? `<ul class="plan-rows gem">${p.gems.map(g => `<li>${pic(g.card)}<div><b>${esc(g.name)}</b><p>${esc(g.line)} In ${shareText(g.share)} of ${esc(p.theme && !g.fromAll ? `${p.theme.value} ` : '')}decks.</p>${cardText(g.card)}</div></li>`).join('')}</ul>
          <p class="note">Not part of the swaps: try one in the next block in place of a card that did nothing.</p>`
          : '<p>No lesser-played card for this direction is left that your list does not run already.</p>'}
        <p class="plan-links"><a href="#gems">All hidden gems</a></p>
      </section>
      <section class="plan-part plan-test" aria-labelledby="planTestH">
        <h3 id="planTestH"><span class="plan-n" aria-hidden="true">4</span>Test plan</h3>
        <p><b>${esc(p.test.lead)}</b></p>
        <p class="plan-sub">Watch for</p>
        <ul class="plan-watch">${p.test.watch.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
        ${p.test.end.map(e => `<p class="note">${esc(e)}</p>`).join('')}
      </section>
    </div>`;
}

// Lands on the plan. Sections above it (pictures, the deck card) can still grow once the scroll is done (strict 3: a
// re-import stopped 240 px down), so it checks twice more and puts the plan back, unless the player has moved.
function scrollToPlan() {
  box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  let moved = false;
  const mark = (e) => { if (e.isTrusted) moved = true; };
  for (const t of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(t, mark, { once: true, passive: true });
  const at = () => parseFloat(getComputedStyle(box).scrollMarginTop) || 56;
  for (const t of [900, 1800]) setTimeout(() => {
    if (!moved && !box.hidden && Math.abs(box.getBoundingClientRect().top - at()) > 40) box.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, t);
}

// ---------- listening ----------
document.addEventListener('deck:imported', (e) => {
  const d = e.detail || {};
  armed = { keys: keysOf(d.main), title: d.title, site: d.site, url: d.url, switched: false, expect: undefined };
  window.cdbPlanRun = true;
  shown = { keys: armed.keys, title: d.title, site: d.site, url: d.url };
  drawSteps(1);
});

document.addEventListener('deck:plan-fail', (e) => {
  if (!armed) return;
  armed = null;
  window.cdbPlanRun = false;
  drawMessage(`The deck was read, but Compare did not finish: ${e.detail?.message || 'try again'}`);
});

document.addEventListener('cdb:swaps', (e) => {
  const d = e.detail || {};
  if (d.state === 'hidden') { if (!armed) { hide(); shown = null; } return; }
  // While a one-tap run is under way, only notices about its own deck count (a search can redraw the old one).
  const mine = armed ? sameDeck(armed.keys, keysOf(d.deck?.main)) : true;
  if (!mine) return;
  if (d.state === 'waiting') { if (armed) drawSteps(armed.switched ? 3 : 2); return; }
  if (d.state === 'error') { if (armed || plan) { armed = null; window.cdbPlanRun = false; drawMessage(d.message || 'The cuts and adds could not be worked out.'); } return; }
  if (d.state === 'other') {
    armed = null;
    window.cdbPlanRun = false;
    drawMessage(`This deck's commander is ${(d.pasted || []).join(' and ')}, but the page shows ${(d.searched || []).join(' and ')}. Search for its commander at the top, then Compare again.`);
    return;
  }
  if (d.state !== 'ready') return;
  // A deck pasted by hand gets its plan too, without the direction switch (that is for the one-tap import only).
  // It is named after the imported deck only while the list on screen is still that deck.
  if (!armed && (!shown || !sameDeck(shown.keys, keysOf(d.deck?.main)))) shown = { keys: keysOf(d.deck?.main), title: '', site: '', url: '' };
  last = d;
  if (armed && !armed.switched) {
    const { data, deck, cards, commanders } = d;
    const themes = Array.isArray(data.themes) ? data.themes : [];
    const auto = autoTheme(data.slug);
    const pref = playerPick(data.slug);
    // The player's own choice wins: one made by hand (all decks included), else a direction on screen this block did
    // not pick (an EDHREC link, an earlier visit).
    const picked = pref !== undefined || (!!data.theme && data.theme !== auto);
    const dirs = deckDirections({ themes, main: deck.main, cards, commanders });
    const choice = pickDirection(dirs, { picked });
    armed.switched = true;
    // The list's own direction, the player's choice, or back to all decks when an earlier deck's switch is on screen.
    const own = pref !== undefined ? (pref && themes.some(x => x.slug === pref) ? pref : null) : data.theme;
    const want = choice.pick ? choice.pick.slug : picked ? own : null;
    if ((want || null) !== (data.theme || null) && typeof window.cdbSetTheme === 'function') {
      armed.expect = want;
      // Only a switch to the list's own direction is this block's; one back to the player's own choice is theirs.
      if (choice.pick) store.set(AUTO_KEY, { cmdr: data.slug, theme: want }); else store.del(AUTO_KEY);
      if (window.cdbSetTheme(want)) {
        drawSteps(2, choice.pick ? `Your list is built around ${choice.pick.value}: comparing it against ${Number(choice.pick.count).toLocaleString('en-US')} ${choice.pick.value} decks…`
          : want ? 'Comparing against the direction you picked…' : 'Comparing against all decks…');
        return;
      }
      // The page was busy and refused the switch: the plan is made against what is on screen, and says so.
      armed.expect = undefined;
      if (choice.pick) store.del(AUTO_KEY);
      finish(d, want ? 'The page was busy, so this compares against the decks on screen. Pick the direction in Directions to measure against it.' : '');
      return;
    }
  }
  finish(d);
});

let drawnTheme;     // the direction the plan on screen was made against
function finish(d, note = '') {
  const run = armed;
  armed = null;
  window.cdbPlanRun = false;
  const moved = !run && plan && drawnTheme !== undefined && (d.data?.theme || null) !== drawnTheme;
  drawnTheme = d.data?.theme || null;
  try {
    draw(build(d, note));
  } catch (err) {
    drawMessage(`The plan could not be put together: ${err.message}`);
  }
  if (run) scrollToPlan();
  else if (moved) cue();
}

// The direction changed somewhere else on the page (a chip, the cut and add picker) and the plan, above, redrew: a short
// note says so when the plan is out of view (first look 1: "the plan changes off-screen with no sign").
let cueTimer = 0;
function cue() {
  const t = $('#planToast');
  if (!t || box.hidden) return;
  const r = box.getBoundingClientRect();
  if (r.bottom > 80 && r.top < innerHeight - 80) return;
  // Above the phone's bottom bar, however tall it is (it grows a row when the deck tools add one).
  const bar = document.querySelector('.mbar');
  const h = bar && !bar.hidden && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().height : 0;
  t.style.bottom = h ? `${Math.round(h + 12)}px` : '';
  t.hidden = false;
  clearTimeout(cueTimer);
  cueTimer = setTimeout(() => { t.hidden = true; }, 7000);
}
$('#planToast a')?.addEventListener('click', () => {
  $('#planToast').hidden = true;
  // The cut and add block puts the page back on itself twice after its picker is used, unless the player has moved
  // (wheel, touch or a key). Tapping "See the plan" is moving: say so the same way, so it lets go (strict 2).
  dispatchEvent(new KeyboardEvent('keydown'));
});

// The direction switch this block asked for failed (EDHREC did not answer): the plan uses the result on screen.
document.addEventListener('deck:search-end', (e) => {
  if (!armed || !armed.switched || armed.expect === undefined || e.detail?.ok) return;
  if (armed.expect) store.del(AUTO_KEY);
  if (last) finish(last, 'EDHREC did not answer for that direction, so this compares against all decks. Try it again from Directions in a minute.');
  else { armed = null; drawMessage('EDHREC did not answer. Try again in a minute.'); }
});

// A direction the player picks by hand (a chip, the cut and add picker) is theirs, and is remembered for the commander
// on screen: the one the page's last search was for (app.js saves it as 'last'), not the last deck this block drew.
const cmdrOnScreen = () => { const l = store.get('last'); return l?.input ? slugFromInput(l.input) : last?.data?.slug || ''; };
// In the capture phase: app.js's own chip handler turns every chip off as it starts the search, before a normal
// listener would see the tap (strict 2).
document.addEventListener('click', (e) => {
  const chip = e.target.closest?.('#dirChips button.chip');
  if (chip && !chip.disabled) remember(cmdrOnScreen(), chip.dataset.theme || '');
}, true);
document.addEventListener('change', (e) => {
  if (e.target?.id === 'swapsTheme') remember(cmdrOnScreen(), e.target.value || '');
});

box?.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !plan) return;
  if (b.id === 'planAll') {
    remember(cmdrOnScreen(), '');
    if (typeof window.cdbSetTheme === 'function' && window.cdbSetTheme(null)) $('#planSay').textContent = 'Comparing against all decks…';
    return;
  }
  if (b.id !== 'planCopy' && b.id !== 'planCopyList') return;
  const text = b.id === 'planCopy' ? planText(plan) : plan.listText;
  try { await navigator.clipboard.writeText(text); } catch {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.className = 'sr';
    document.body.append(t); t.select();
    try { document.execCommand('copy'); } catch { /* nothing more to try */ }
    t.remove();
  }
  const was = b.textContent;
  b.textContent = 'Copied';
  $('#planSay').textContent = b.id === 'planCopy' ? 'The plan is copied.' : `The new list is copied: the commander and ${plan.listCount} cards (no sideboard), ready to paste into Moxfield or Moxgate.`;
  setTimeout(() => { if (b.isConnected) b.textContent = was; }, 1800);
});
