// 2026 look (Dec 2026): splits the deck results into real pages (tabs) so nobody scrolls one long page.
// Look and ease only: it shows and hides the existing sections and never touches their data or logic.
const VIEWS = [
  { id: 'overview', label: 'Overview', parts: ['#plan', '#direction', '#facts', '.rx-top', '#love'] },
  { id: 'gems', label: 'Hidden gems', parts: ['#gems'] },
  { id: 'core', label: 'Build the core', parts: ['#core'] },
  { id: 'table', label: 'Card by card', parts: ['#breakdown', '#swaps'] },
  { id: 'brackets', label: 'Brackets', parts: ['#across'] },
  { id: 'yours', label: 'Your deck', parts: ['#yours', '#saved'] },
];
const results = document.getElementById('results');
if (results) {
  const owner = {};
  for (const v of VIEWS) for (const sel of v.parts) {
    const el = document.querySelector(sel);
    if (!el) continue;
    el.dataset.v26 = v.id;
    if (el.id) owner[el.id] = v.id;
  }
  // inner ids (e.g. #swapsTitle, #planTitle) belong to the view of their section
  const viewOf = (id) => {
    if (owner[id]) return owner[id];
    const el = id && document.getElementById(id);
    const sec = el && el.closest('[data-v26]');
    return sec ? sec.dataset.v26 : null;
  };
  // deck header: the commander card and its four numbers sit above the tabs on every page
  const head = document.createElement('section');
  head.className = 'v26-head';
  head.innerHTML = '<div class="v26-art" aria-hidden="true"></div><div class="wrap v26-headin"></div>';
  const inner = head.querySelector('.v26-headin');
  for (const sel of ['#cmdr', '#facts']) { const el = document.querySelector(sel); if (el) inner.appendChild(el); }
  results.prepend(head);
  // the commander's own art (Scryfall art crop of the card on show) behind the header
  const art = head.querySelector('.v26-art');
  const setArt = () => {
    const im = document.querySelector('#cmdr > img');
    const src = im && im.getAttribute('src');
    if (!src) return;
    const crop = /\/(normal|large|small)\/front\//.test(src) ? src.replace(/\/(normal|large|small)\/front\//, '/art_crop/front/') : src;
    art.style.backgroundImage = `url("${crop}")`;
  };
  new MutationObserver(setArt).observe(document.getElementById('cmdr'), { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  setArt();
  // a tab switcher (one deck page at a time), so it is marked up as tabs
  const bar = document.createElement('div');
  bar.className = 'v26-tabs';
  bar.innerHTML = '<div class="wrap"><div class="v26-bar" role="tablist" aria-label="Deck pages">' + VIEWS.map(v => `<a href="#${v.id === 'overview' ? 'direction' : v.parts[0].slice(1)}" role="tab" data-view="${v.id}">${v.label}</a>`).join('') + '</div></div>';
  head.after(bar);
  const show = (id, scroll) => {
    if (!VIEWS.some(v => v.id === id)) id = 'overview';
    document.documentElement.dataset.view = id;
    for (const a of bar.querySelectorAll('a')) { a.setAttribute('aria-current', a.dataset.view === id ? 'page' : 'false'); a.setAttribute('aria-selected', String(a.dataset.view === id)); }
    const on = bar.querySelector('[aria-current="page"]');
    if (on) on.parentElement.scrollLeft = on.offsetLeft - (on.parentElement.clientWidth - on.clientWidth) / 2;
    // Brackets page: show the 1 to 5 comparison straight away instead of a lone button
    // Brackets and Build the core: show the result straight away instead of a lone button
    const auto = { brackets: ['crossGo', 'cross'], core: ['coreGo', 'coreOut'] }[id];
    // (the "done once" mark must not be data-v26: the look hides every [data-v26] that is not the open page, which hid the button for good)
    if (auto) { const go = document.getElementById(auto[0]), out = document.getElementById(auto[1]); if (go && out && (out.hidden || !out.children.length) && !go.disabled && !go.dataset.v26auto) { go.dataset.v26auto = '1'; go.click(); } }
    if (scroll) bar.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const fromHash = (scroll) => {
    const id = decodeURIComponent(location.hash.slice(1));
    const v = viewOf(id);
    if (v) show(v, scroll);
    else if (!document.documentElement.dataset.view) show('overview', false);
  };
  bar.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-view]');
    if (!a) return;
    e.preventDefault();
    history.replaceState(null, '', a.getAttribute('href'));
    show(a.dataset.view, true);
  });
  addEventListener('hashchange', () => fromHash(true));
  // any in-page link to a section (header links, "See what to cut", "Your deck") opens that section's page
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || bar.contains(a)) return;
    const v = viewOf(a.getAttribute('href').slice(1));
    if (v) show(v, false);
  }, true);
  // Build the core: the 99 shows its first cards per group, then one tap shows all (no long scroll)
  const cl = document.getElementById('coreList');
  if (cl) {
    cl.classList.add('v26-short');
    const more = document.createElement('button');
    more.type = 'button'; more.className = 'btn dark small v26-more'; more.textContent = 'Show all 99 cards';
    cl.after(more);
    more.addEventListener('click', () => { const open = cl.classList.toggle('v26-short'); more.textContent = open ? 'Show all 99 cards' : 'Show fewer'; });
  }
  fromHash(false);
}
