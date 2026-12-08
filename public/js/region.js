// Which stores the card finder checks: Thailand (baht, the default) or Brisbane and Queensland (Australian dollars).
// Picked with ?region=au or the switch on each page, and remembered on this phone.
export const REGIONS = {
  th: { label: 'Thailand', currency: 'THB', symbol: '฿', decimals: 0 },
  au: { label: 'Brisbane', currency: 'AUD', symbol: 'A$', decimals: 2 },
};

export function currentRegion(search = globalThis.location?.search || '') {
  const asked = new URLSearchParams(search).get('region');
  if (asked === 'au' || asked === 'th') return asked;
  try { const saved = globalThis.localStorage?.getItem('finderRegion'); if (saved === 'au' || saved === 'th') return saved; } catch { /* private mode */ }
  return 'th';
}

// "฿1,250" or "A$12.50" (whole dollars drop the cents: "A$40").
export function money(n, region) {
  if (n == null || !Number.isFinite(Number(n))) return '';
  const r = REGIONS[region] || REGIONS.th;
  const v = Number(n);
  const digits = r.decimals && v % 1 ? 2 : 0;
  return r.symbol + v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// The region buttons only: the Deals page has a second switch (Sealed / Singles) in the same style.
const regionButtons = () => [...document.querySelectorAll('.rswitch button')].filter(b => b.value in REGIONS);

// Shows the [data-r="th"] or [data-r="au"] text, wires the switch, and keeps the tab links on the same region.
export function setupRegion(onChange) {
  let region = currentRegion();
  const apply = () => {
    document.body.dataset.region = region;
    for (const el of document.querySelectorAll('[data-r]')) el.hidden = el.dataset.r !== region;
    for (const b of regionButtons()) b.setAttribute('aria-pressed', String(b.value === region));
    for (const a of document.querySelectorAll('.ftabs a, a[data-keep-region]')) {
      const u = new URL(a.getAttribute('href'), location.origin);
      if (region === 'au') u.searchParams.set('region', 'au'); else u.searchParams.delete('region');
      a.setAttribute('href', u.pathname + u.search);
    }
  };
  apply();
  for (const b of regionButtons()) {
    b.addEventListener('click', () => {
      if (b.value === region) return;
      region = b.value;
      try { localStorage.setItem('finderRegion', region); } catch { /* private mode */ }
      const u = new URL(location.href);
      if (region === 'au') u.searchParams.set('region', 'au'); else u.searchParams.delete('region');
      history.replaceState(null, '', u.pathname + u.search);
      apply();
      onChange?.(region);
    });
  }
  return () => region;
}
