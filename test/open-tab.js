// Since the 2026 look (views2026.js) the deck results are split into tabs, and a section on another tab is hidden.
// A person taps that tab first. followTabs(page) makes a page bot do the same: before any step that reaches a deck
// section (click, fill, check, read, screenshot...), it taps the tab that section sits on, if another tab is open.
// It never changes what a check looks for; it only opens the page a person would open first.
const PAGE_STEPS = ['click', 'check', 'uncheck', 'fill', 'focus', 'press', 'type', 'hover', 'tap', 'dblclick', 'selectOption',
  'textContent', 'innerText', 'inputValue', 'getAttribute', 'isHidden', 'isVisible', 'isChecked', 'isDisabled', 'isEnabled',
  'waitForSelector', '$', '$eval', 'dispatchEvent'];
const LOCATOR_STEPS = new Set([...PAGE_STEPS.filter(m => !m.startsWith('$') && m !== 'waitForSelector'), 'screenshot', 'boundingBox',
  'scrollIntoViewIfNeeded', 'waitFor', 'count', 'evaluate', 'all', 'allTextContents', 'innerHTML']);

const NARROW = new Set(['first', 'last', 'nth', 'locator', 'filter']);

export function followTabs(page) {
  const click = page.click.bind(page);
  const tabFor = (sel) => page.evaluate((s) => {
    let el; try { el = document.querySelector(s); } catch { return null; } // not a CSS selector (text=..., :has-text)
    // not drawn yet (a step that waits for it): go by the section its selector starts from, e.g. #swaps
    if (!el) { const id = /^#([\w-]+)/.exec(s); el = id && document.getElementById(id[1]); }
    const sec = el && el.closest('[data-v26]');
    if (!sec || document.documentElement.dataset.view === sec.dataset.v26) return null;
    const tab = document.querySelector(`.v26-bar a[data-view="${sec.dataset.v26}"]`);
    return tab && tab.offsetParent ? sec.dataset.v26 : null; // no tab bar on show yet: nothing to tap
  }, sel).catch(() => null);
  const open = async (sel) => {
    if (typeof sel !== 'string') return;
    const v = await tabFor(sel);
    if (v) await click(`.v26-bar a[data-view="${v}"]`);
  };
  page.openTabOf = open;   // for a bot's own measuring helpers (page.evaluate does not open a tab by itself)
  for (const m of PAGE_STEPS) {
    const orig = page[m].bind(page);
    page[m] = async (sel, ...rest) => { await open(sel); return orig(sel, ...rest); };
  }
  const locator = page.locator.bind(page);
  // a narrowed locator (.first(), .nth(1), .locator('b')...) still belongs to the section its selector names
  const wrap = (loc, sel) => new Proxy(loc, { get(t, prop) {
    const val = t[prop];
    if (typeof val !== 'function') return val;
    if (NARROW.has(prop)) return (...a) => wrap(val.apply(t, a), sel);
    if (!LOCATOR_STEPS.has(prop)) return val.bind(t);
    return async (...a) => { await open(sel); return val.apply(t, a); };
  } });
  page.locator = (sel, ...rest) => wrap(locator(sel, ...rest), sel);
  return page;
}
