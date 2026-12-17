// Look only (17 Dec 2026): shortens long lists to their first rows with a "Show all N" button,
// and turns the guide's sections into tabs. Data, prices and searches are unchanged.
const LIMIT_OFFERS = matchMedia('(max-width: 700px)').matches ? 7 : 12;

function clamp(ul) {
  if (ul.closest('#storeInfo')) return;
  if (ul.dataset.p26 === String(ul.children.length) && [...ul.children].every(li => li.dataset.p26s)) return;
  const items = [...ul.children].filter(li => li.tagName === 'LI');
  const inStore = !!ul.closest('#stores');
  let keep;
  if (inStore) {
    const inStock = items.filter(li => !li.classList.contains('sold'));
    keep = new Set(inStock.slice(0, matchMedia('(max-width: 700px)').matches ? 1 : 3));
  } else if (ul.classList.contains('wlist')) keep = new Set(items.slice(0, matchMedia('(max-width: 700px)').matches ? 3 : matchMedia('(min-width: 1200px)').matches ? 6 : 4));
  else keep = new Set(items.slice(0, LIMIT_OFFERS));
  items.forEach(li => { li.classList.toggle('p26-x', !keep.has(li)); li.dataset.p26s = '1'; });
  ul.dataset.p26 = String(ul.children.length);
  let btn = ul.nextElementSibling?.classList?.contains('p26-more') ? ul.nextElementSibling : null;
  const hidden = items.length - keep.size;
  if (hidden <= 0) { btn?.remove(); ul.classList.remove('p26-clamp'); return; }
  ul.classList.add('p26-clamp');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn ghost small p26-more';
    btn.addEventListener('click', () => {
      const open = ul.classList.toggle('p26-open');
      btn.textContent = open ? 'Show fewer' : btn.dataset.label;
      btn.setAttribute('aria-expanded', String(open));
    });
    ul.after(btn);
  }
  const soldOnly = inStore && items.slice().filter(li => li.classList.contains('p26-x')).every(li => li.classList.contains('sold'));
  btn.dataset.label = inStore ? `Show all ${items.length}${keep.size === 0 ? ' sold-out copies' : soldOnly ? ' (incl. sold out)' : ''}` : `Show all ${items.length}`;
  if (!ul.classList.contains('p26-open')) btn.textContent = btn.dataset.label;
  btn.setAttribute('aria-expanded', String(ul.classList.contains('p26-open')));
}

function scan() { document.querySelectorAll('main ul.listings, main ul.wlist').forEach(clamp); }
let t = 0;
new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 60); })
  .observe(document.body, { childList: true, subtree: true });
scan();

// ---- Guide: one tab per group of sections ----
const toc = document.querySelector('nav.toc');
if (toc && document.getElementById('review')) {
  const GROUPS = {
    basics: ['review'],
    skeleton: ['skeleton'],
    fun: ['fun'],
    search: ['search'],
    picks: ['dain', 'edhrec'],
    videos: ['videos'],
  };
  const owner = {};
  for (const [g, ids] of Object.entries(GROUPS)) ids.forEach(id => {
    owner[id] = g;
    document.getElementById(id)?.setAttribute('data-g26', g);
  });
  const show = (g, scroll) => {
    document.documentElement.dataset.gview = g;
    toc.querySelectorAll('a[href^="#"]').forEach(a => {
      const on = owner[a.getAttribute('href').slice(1)] === g;
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    if (scroll) toc.scrollIntoView({ block: 'start' });
  };
  toc.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const g = owner[a.getAttribute('href').slice(1)];
    if (!g) return;
    e.preventDefault();
    history.replaceState(null, '', a.getAttribute('href'));
    show(g, false);
  });
  const fromHash = owner[location.hash.slice(1)];
  show(fromHash || 'basics', false);
}
