/* Holographic foil cards (zac, 8 Dec 2026: "can we add in holographic card desgisna nd layouts to the carss ... in the app and website").
 * Every card picture on the site (combos, directions, cards you love, hidden gems, the Card Finder's card) gets a foil:
 * a rainbow or galaxy or etched-gold sheen and a glare that follow the pointer, with a small 3D tilt.
 * - Mouse or pen: the foil and tilt follow the pointer over the card.
 * - Phones: the foil moves as the card scrolls (CSS scroll-driven animation); a touch-and-drag on a card tilts it.
 * - Reduced motion, or Motion: calm in the Theme panel: a still sheen, no tilt, nothing moves.
 * The picture itself is never changed: the foil is a layer over it that taps pass through.
 */
const root = document.documentElement;
const CARD_IMGS = [
  '.combo figure img', '.defgrid img', '.ltiles img', '.loveimg img', '#gemsList img', '.strip img',
  '#cardHead img.cardimg', '.swap-big', '.swap-pic',
].join(', ');
const FOILS = ['rainbow', 'galaxy', 'etched'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || root.getAttribute('data-motion') === 'calm';

// The same card always gets the same foil, so a page looks the same each visit.
function foilFor(key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return FOILS[Math.abs(h) % FOILS.length];
}

function wrap(img) {
  if (img.closest('.holo') || !img.parentNode) return;
  const box = document.createElement('span');
  box.className = 'holo';
  box.dataset.foil = foilFor(img.getAttribute('alt') || img.getAttribute('src') || '');
  img.parentNode.insertBefore(box, img);
  box.append(img);
  const shine = document.createElement('span');
  shine.className = 'holo-shine';
  shine.setAttribute('aria-hidden', 'true');
  box.append(shine);
}

function scan(node) {
  if (!(node instanceof Element)) return;
  if (node.matches?.(CARD_IMGS)) wrap(node);
  node.querySelectorAll?.(CARD_IMGS).forEach(wrap);
}

// Pointer: one listener for the whole page, so thousands of cards cost nothing until one is under the pointer.
let active = null, raf = 0, last = null;
function paint() {
  raf = 0;
  if (!active || !last) return;
  const r = active.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (last.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (last.clientY - r.top) / r.height));
  active.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
  active.style.setProperty('--my', (y * 100).toFixed(1) + '%');
  active.style.setProperty('--rx', ((0.5 - y) * 14).toFixed(2) + 'deg');
  active.style.setProperty('--ry', ((x - 0.5) * 18).toFixed(2) + 'deg');
  active.style.setProperty('--hyp', Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2).toFixed(3));
}
function leave() {
  if (!active) return;
  active.classList.remove('is-on');
  ['--mx', '--my', '--rx', '--ry', '--hyp'].forEach(p => active.style.removeProperty(p));
  active = null;
}
function move(e) {
  if (calm()) return leave();
  const box = e.target instanceof Element ? e.target.closest('.holo') : null;
  if (box !== active) { leave(); active = box; if (box) box.classList.add('is-on'); }
  if (!box) return;
  last = e;
  if (!raf) raf = requestAnimationFrame(paint);
}
addEventListener('pointermove', move, { passive: true });
addEventListener('pointerdown', move, { passive: true });
addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') leave(); }, { passive: true });
addEventListener('pointercancel', leave, { passive: true });
document.addEventListener('pointerleave', leave);
addEventListener('scroll', () => { if (active && last?.pointerType !== 'mouse') leave(); }, { passive: true });

scan(document.body);
new MutationObserver((list) => { for (const m of list) m.addedNodes.forEach(scan); })
  .observe(document.body, { childList: true, subtree: true });
