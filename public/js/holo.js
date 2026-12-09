/* Holographic foil cards (zac, 8 Dec 2026: "can we add in holographic card desgisna nd layouts to the carss or whatve in the
 * app and website?"). Loaded by theme.js on every page, in both looks.
 * - Every card picture gets a foil, picked per card: rainbow, galaxy (star sparkle) or etched (gold metal grain).
 *   Small pictures are wrapped in <span class="holo">; cards that already float in 3D (the scroll deck, tracker seats) get a
 *   foil layer beside the picture; the commander's card uses its own foil layer (style.css .cmdr::after); the home card ring
 *   draws its foil in WebGL (fx/card-tunnel.js).
 * - The light: follows the pointer (with a small 3D tilt) on computers; sweeps as the card moves up the screen everywhere,
 *   so phones see it shimmer while scrolling.
 * - Tap a card that is not a link: it opens large in the middle of the screen, and turns under your finger or pointer like
 *   a real card in the hand (Esc, the Close button or a tap outside puts it back).
 * - Reduced motion, or Motion: calm in the Theme panel: a still sheen, no tilt, no sweep; the large view still opens.
 */
const root = document.documentElement;
const WRAP = [
  '.combo figure img', '.defgrid img', '.ltiles img', '.loveimg img', '#gemsList img', '.strip img',
  '#cardHead img.cardimg', '#dirHead > img', 'img.swap-big', 'img.swap-pic', 'img.wimg',
  // zac's Dáin pages (guide, adds, artifacts, artifact picks): every card picture
  'html[data-holo-page] .card img', 'html[data-holo-page] .dain img',
].join(', ');
const BESIDE = '.afx-dk-front, .afx-seatcard img';
const FOILS = ['rainbow', 'galaxy', 'etched'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || root.getAttribute('data-motion') === 'calm';

// The same card always gets the same foil.
function foilFor(key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return FOILS[Math.abs(h) % FOILS.length];
}
const keyOf = (img) => img.getAttribute('alt') || img.getAttribute('src') || '';
function shine(foil) {
  const s = document.createElement('span');
  s.className = 'holo-shine';
  s.dataset.foil = foil;
  s.setAttribute('aria-hidden', 'true');
  return s;
}

const hosts = new Set();
function track(host) { if (!hosts.has(host)) { hosts.add(host); io?.observe(host); } }

function wrap(img) {
  if (img.closest('.holo') || !img.parentNode) return;
  const box = document.createElement('span');
  box.className = 'holo';
  img.parentNode.insertBefore(box, img);
  box.append(img, shine(foilFor(keyOf(img))));
  // a picture that fails to load shows no foil over an empty frame
  img.addEventListener('error', () => box.classList.add('holo-off'), { once: true });
  if (img.complete && !img.naturalWidth && img.getAttribute('src')) box.classList.add('holo-off');
  if (!img.closest('a, button, label')) box.classList.add('holo-tap');
  track(box);
}
function beside(img) {
  const host = img.parentElement;
  if (!host || host.querySelector(':scope > .holo-shine')) return;
  host.classList.add('holo-host');
  const s = shine(foilFor(keyOf(img)));
  if (img.matches('.afx-seatcard img')) s.classList.add('holo-seat');
  img.after(s);
  track(host);
}
// The home page's hand of five cards: each card is placed by its .hc classes, so its foil layer takes the same classes
// and lands exactly on it (and floats with it in the app look).
function fanCard(img) {
  const next = img.nextElementSibling;
  if (next && next.classList.contains('holo-shine')) return;
  const s = shine(foilFor(keyOf(img)));
  s.classList.add('hc', 'hc-shine', ...[...img.classList].filter(c => /^hc\d$/.test(c)));
  img.after(s);
  track(img.parentElement);
}
function commander(cmdr) {
  if (!cmdr.querySelector(':scope > img')) return;
  cmdr.classList.add('holo-host', 'holo-cmdr');
  cmdr.dataset.foil = 'rainbow';
  track(cmdr);
}
// ---------- the sharpest card picture for the size it is shown at ----------
// zac, 9 Dec 2026: "the cards on the app are shit quailty and not 4k". Card pictures come from Scryfall in four sizes
// (small 146 px wide, normal 488, large 672, png 745, the biggest there is). Each picture on screen gets the smallest
// size that is at least as many real pixels wide as it is shown at (an iPhone has 3 per CSS pixel), never a smaller
// one than it already has; a big card in the large view gets the png.
const SCRY = /^(https:\/\/cards\.scryfall\.io\/)(small|normal|large|png)(\/.+?)\.(?:jpg|png)(\?.*)?$/;
const SIZES = [['small', 146], ['normal', 488], ['large', 672], ['png', 745]];
const rank = (k) => SIZES.findIndex(s => s[0] === k);
const sizedUrl = (m, k) => m[1] + k + m[3] + (k === 'png' ? '.png' : '.jpg') + (m[4] || '');
export function sharpest(src, cssWidth) {
  const m = SCRY.exec(String(src || ''));
  if (!m) return src;
  const need = cssWidth * (window.devicePixelRatio || 1);
  const pick = (SIZES.find(([, px]) => px >= need * 0.95) || SIZES[SIZES.length - 1])[0];
  return rank(pick) > rank(m[2]) ? sizedUrl(m, pick) : src;
}
function sharpen(img) {
  if (!img.isConnected) return;
  const w = img.getBoundingClientRect().width;
  if (!w) return;
  const now = img.currentSrc || img.getAttribute('src') || '';
  const next = sharpest(now, w);
  if (next === now) return;
  const before = now;
  img.addEventListener('error', function back() {          // the bigger file failed: keep the one that worked
    img.src = before; img.closest('.holo')?.classList.remove('holo-off');
  }, { once: true });
  img.removeAttribute('srcset'); img.removeAttribute('sizes');
  img.src = next;
}
const CARD_IMG = 'img[src*="cards.scryfall.io/"]';
const sio = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
  es.forEach(e => { if (e.isIntersecting) sharpen(e.target); });
}, { rootMargin: '50% 0px' }) : null;
let resizeT = 0;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => document.querySelectorAll(CARD_IMG).forEach(sharpen), 300); }, { passive: true });

function scan(node) {
  if (!(node instanceof Element)) return;
  const all = (sel) => [...(node.matches(sel) ? [node] : []), ...node.querySelectorAll(sel)];
  all(CARD_IMG).forEach(img => (sio ? sio.observe(img) : sharpen(img)));
  all(WRAP).forEach(wrap);
  all(BESIDE).forEach(beside);
  all('.cmdr').forEach(commander);
  all('.fan > img.hc').forEach(fanCard);
  if (node.matches('.cmdr img') && node.parentElement) commander(node.parentElement);
}

// ---------- the light sweeps as cards move up the screen (every device; the pointer takes over under a mouse) ----------
const seen = new Set();
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
  es.forEach(e => { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); });
  queueSweep();
}, { rootMargin: '10% 0px' }) : null;
let sweepRaf = 0;
function sweep() {
  sweepRaf = 0;
  if (calm()) return;
  const h = innerHeight;
  seen.forEach(el => {
    const r = el.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (h - r.top) / (h + r.height)));
    el.style.setProperty('--holo-pos', (t * 100).toFixed(1) + '%');
  });
}
function queueSweep() { if (!sweepRaf) sweepRaf = requestAnimationFrame(sweep); }
addEventListener('scroll', queueSweep, { passive: true, capture: true });   // capture: also sideways card strips
addEventListener('resize', queueSweep, { passive: true });

// ---------- the pointer: light, glare and tilt (one listener for the whole page) ----------
let active = null, activeBox = null, raf = 0, last = null;
function aim(el, ev, tiltX = 14, tiltY = 18, box = el) {
  const r = box.getBoundingClientRect();   // the commander's light is measured on its card, not the whole panel
  const x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
  el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
  el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
  el.style.setProperty('--rx', ((0.5 - y) * tiltX).toFixed(2) + 'deg');
  el.style.setProperty('--ry', ((x - 0.5) * tiltY).toFixed(2) + 'deg');
  el.style.setProperty('--hyp', Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2).toFixed(3));
}
function rest(el) { if (el) ['--mx', '--my', '--rx', '--ry', '--hyp'].forEach(p => el.style.removeProperty(p)); }
function paint() { raf = 0; if (active && last) aim(active, last, 14, 18, activeBox || active); }
function leave() { if (!active) return; active.classList.remove('is-on'); rest(active); active = null; }
function move(e) {
  if (calm() || e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
  const t = e.target instanceof Element ? e.target : null;
  const pic = t && (t.closest('.cmdr > img') || t.closest('img.hc'));
  const host = t && (t.closest('.holo:not(.holo-big)') || (pic && (pic.matches('img.hc') ? pic.nextElementSibling : pic.parentElement)));
  if (host !== active) { leave(); active = host || null; activeBox = pic || host; if (host) host.classList.add('is-on'); }
  if (!host) return;
  last = e;
  if (!raf) raf = requestAnimationFrame(paint);
}
addEventListener('pointermove', move, { passive: true });
document.addEventListener('pointerleave', leave);

// ---------- tap a card: it opens large and turns in the hand ----------
let dlg = null;
const big = (src) => sharpest(src, 10000);           // the large view: the biggest picture Scryfall has (png)
function inspect(img) {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'holo-inspect';
    dlg.innerHTML = '<div class="holo holo-big"><img alt=""></div><button type="button" class="holo-close">Close</button>';
    dlg.querySelector('.holo-big').append(shine('rainbow'));
    document.body.append(dlg);
    const card = dlg.querySelector('.holo-big');
    const turn = (e) => { if (!calm()) { card.classList.add('is-on'); aim(card, e, 30, 36); } };
    card.addEventListener('pointermove', turn);
    card.addEventListener('pointerdown', (e) => { turn(e); card.setPointerCapture?.(e.pointerId); });
    card.addEventListener('pointerup', () => { card.classList.remove('is-on'); rest(card); });
    card.addEventListener('pointerleave', () => { card.classList.remove('is-on'); rest(card); });
    dlg.querySelector('.holo-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  const card = dlg.querySelector('.holo-big'), pic = card.querySelector('img');
  pic.src = big(img.currentSrc || img.src);
  pic.onerror = () => { pic.onerror = null; pic.src = img.currentSrc || img.src; };   // no large picture: the one on the page
  const name = img.alt || img.closest('[class*="row"], li, article, figure, .cmdr, #dirHead, #cardHead')?.querySelector('h2, h3, figcaption, .tname')?.textContent?.trim() || 'Card';
  pic.alt = name;
  dlg.setAttribute('aria-label', `${name}, large`);
  card.querySelector('.holo-shine').dataset.foil = foilFor(keyOf(img));
  rest(card);
  dlg.showModal();
}
document.addEventListener('click', (e) => {
  const t = e.target instanceof Element ? e.target : null;
  const pic = t && t.closest('.cmdr.holo-cmdr > img');
  const box = t && t.closest('.holo.holo-tap:not(.holo-big)');
  if (pic && pic.naturalWidth && !pic.closest('a, button, label')) { inspect(pic); return; }
  if (!box || box.classList.contains('holo-off')) return;
  const img = box.querySelector('img');
  if (img) inspect(img);
});

scan(document.body);
new MutationObserver((list) => { for (const m of list) m.addedNodes.forEach(scan); queueSweep(); })
  .observe(document.body, { childList: true, subtree: true });
queueSweep();
