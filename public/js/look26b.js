// Look only (17 Dec 2026, round 2): card pictures beside card names in the deck lists,
// and the "biggest shifts" list drawn as number tiles. Nothing about the data changes.
const IMG = (name) => `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=small`;
const SEL = '#coreList li, #coreDiff li, #breakdown tr.cards li, #across li:not(.s26)';

function thumbs() {
  for (const li of document.querySelectorAll(SEL)) {
    if (li.querySelector('img, .t26')) continue;
    const a = li.querySelector('a[href*="scryfall.com/card"], a, b');
    if (!a) continue;
    const name = a.textContent.replace(/^\d+\s+/, '').trim();
    if (!name || name.length > 80 || /[:→]/.test(name)) continue;
    const img = document.createElement('img');
    img.className = 't26'; img.alt = ''; img.loading = 'lazy'; img.width = 40; img.height = 56;
    img.src = IMG(name);
    img.onerror = () => img.remove();
    li.classList.add('has-t26');
    li.prepend(img);
  }
  for (const ul of document.querySelectorAll('ul.shifts:not(.s26-done)')) {
    ul.classList.add('s26-done');
    for (const li of ul.children) {
      const m = li.textContent.match(/^(.*):\s*(\S+)\s*→\s*(\S+)$/);
      if (!m) continue;
      li.classList.add('s26');
      li.innerHTML = '';
      const lab = document.createElement('span'); lab.className = 's26-l'; lab.textContent = m[1];
      const nums = document.createElement('span'); nums.className = 's26-n';
      const from = document.createElement('b'); from.textContent = m[2];
      const arrow = document.createElement('i'); arrow.textContent = '→'; arrow.setAttribute('aria-hidden', 'true');
      const to = document.createElement('b'); to.textContent = m[3];
      nums.append(from, arrow, to);
      li.append(lab, nums);
      li.setAttribute('aria-label', `${m[1]}: ${m[2]} to ${m[3]}`);
    }
  }
}
let t = 0;
new MutationObserver(() => { clearTimeout(t); t = setTimeout(thumbs, 80); }).observe(document.body, { childList: true, subtree: true });
thumbs();

// Build the core: a strip of the first cards as real pictures beside the counts (wide screens)
const BIG = (name) => `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=normal`;
function coreStrip() {
  const out = document.getElementById('coreOut'), list = document.getElementById('coreList');
  if (!out || !list || out.hidden) return;
  const names = [...list.querySelectorAll('li a, li b')].map(a => a.textContent.replace(/^\d+\s+/, '').trim())
    .filter(n => n && !/^(Plains|Island|Swamp|Mountain|Forest|Wastes)$/.test(n));
  const pick = [];
  for (const g of list.querySelectorAll('ul')) { const a = g.querySelector('li a, li b'); if (a) pick.push(a.textContent.replace(/^\d+\s+/, '').trim()); }
  const six = [...new Set([...pick, ...names])].slice(0, 6);
  const key = six.join('|');
  let strip = out.querySelector('.c26-strip');
  if (strip && strip.dataset.key === key) return;
  if (!strip) { strip = document.createElement('div'); strip.className = 'c26-strip'; out.querySelector('.coreacts')?.after(strip); }
  strip.dataset.key = key;
  strip.innerHTML = '<p class="eyebrow">First pick in each group</p><ul></ul>';
  const ul = strip.querySelector('ul');
  for (const n of six) {
    const li = document.createElement('li');
    const img = document.createElement('img'); img.src = BIG(n); img.alt = n; img.loading = 'lazy'; img.width = 244; img.height = 340;
    img.onerror = () => li.remove();
    li.append(img); ul.append(li);
  }
}
new MutationObserver(() => setTimeout(coreStrip, 120)).observe(document.body, { childList: true, subtree: true });
