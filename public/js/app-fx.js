/* App-only 3D extras (the Android app, or ?app=1 in a browser). The website never loads this file:
 * theme.js imports it only when <html> has the class "in-app".
 * 1. Card tunnel on the home screen (adapted from HorizonX "Yohaku Tunnel Hero", commercial licence).
 * 2. Scroll deck on the results: the commander and cards from its deck fan out, turn and float as you scroll
 *    (adapted from HorizonX "OSKEN" project deck driven by scroll, commercial licence).
 * 4. Living background: the background picture with its depth map, gently moving (fx/living-bg.js).
 * 3. "Building your deck" loader that follows the REAL search (adapted from HorizonX "Plan builder",
 *    Mobile onboarding kit, commercial licence): it moves only when EDHREC and Scryfall answer.
 * 5. On every app page: the living background; Card Finder gets a card ring and a floating foil card; Tracker setup
 *    shows each player's commander card above their seat. The loader and the home extras stay on the deckbuilder page.
 */
const root = document.documentElement;
const APP_UA = /CommanderDeckbuilderApp/i.test(navigator.userAgent || '');
const path = location.pathname;
const DECK_PAGE = path === '/' || /\/index\.html?$/i.test(path);
const FINDER_PAGE = /\/find(-sealed|-deals)?\.html$/i.test(path);
const CARD_FINDER = /\/find\.html$/i.test(path);
const TRACKER_PAGE = /\/tracker\.html$/i.test(path);
const POSTER = /[?&]afxposter=1/.test(location.search);      // used once to draw the ring's still picture
// start fetching the ring's still picture at once, so it is ready by the first frame
const STILL = { home: '/fx/ring-poster-375.webp', finder: '/fx/finder-poster-375.webp' };
if (!POSTER && innerWidth < 700) [DECK_PAGE && STILL.home, CARD_FINDER && STILL.finder].filter(Boolean).forEach(src => { const i = new Image(); i.src = src; });


function start() {
  root.classList.add('afx-app');
  if (!bgVideo()) livingBg();
  if (CARD_FINDER) { root.classList.add('afx-finder'); heroWords('.hero-finder .lede'); topBand(); finderRing(); foundCard(); }
  else if (FINDER_PAGE) { root.classList.add('afx-finder-page'); heroWords('.hero-finder .lede'); topBand(); signalReady(); }  // Sealed and Deals: the intro is cut to one line, so it gets More too
  if (TRACKER_PAGE) { root.classList.add('afx-tracker'); seatCards(); panelArt(); }
  if (!DECK_PAGE) return;
  root.classList.add('afx');
  topBand();
  heroWords();
  buildLoader();
  scrollDeck();
  cardTunnel();
  // living card characters: still a work-in-progress preview on the laptop, not part of this copy
}

const esc = s => String(s == null ? '' : s);
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* /normal/ pictures for every tunnel card; the tunnel swaps in /large/ only for the 3 nearest (biggest) cards */
const big = src => String(src || '').replace(/\/(small|normal|png)\//, '/large/').replace(/\.png(\?|$)/, '.jpg$1');
const norm = src => String(src || '').replace(/\/(small|large|png)\//, '/normal/').replace(/\.png(\?|$)/, '.jpg$1');

/* the hero background stays the page's own land photo (Ryan, 5 Dec: mountains, snow-topped peaks, green, rivers, lakes):
   the cards float over the real scenery, sharp and in daylight */

/* the hero words in the app: small and light; the long intro folds to one line with a More button (text stays in the page) */
function heroWords(sel = '.hero .lede') {
  const lede = document.querySelector(sel);
  if (!lede || lede.nextElementSibling?.classList.contains('afx-more')) return;
  if (!lede.id) lede.id = 'afxLede';
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'afx-more';
  more.setAttribute('aria-controls', lede.id);
  more.setAttribute('aria-expanded', 'false');
  more.textContent = 'More';
  more.addEventListener('click', () => {
    const open = lede.classList.toggle('afx-open');
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? 'Less' : 'More';
  });
  lede.after(more);
}

/* ---------- the 4K video background (zac, 8 Dec 2026: "video 4k effects"): computers only ----------
 * The app's default background art (fiord at twilight, data-bg "m-twilight") as a 20 s seamless 4K loop, made from the
 * picture itself and its depth map: drifting mist, churning cloud, rippling water, a slow camera with depth parallax
 * (tools: the job folder's bgvideo.py). Only on a large screen with a mouse, full motion, no data saver, not a slow link,
 * and only for that default background. It starts after the page has loaded, so it never slows the first paint, and it
 * replaces the living background there (one moving layer, not two). Phones, small windows, Motion: calm, reduced motion,
 * another background, or any error: the living background (or the still picture) as before. */
const BGV = { bg: 'm-twilight', av1uhd: '/fx/bg-twilight-2160-av1.mp4', hevcuhd: '/fx/bg-twilight-2160-hevc.mp4', av1hd: '/fx/bg-twilight-1080-av1.mp4', h264hd: '/fx/bg-twilight-1080-h264.mp4' };
const BIG_SCREEN = '(min-width: 1100px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
function wantsBgVideo() {
  if (root.getAttribute('data-bg') !== BGV.bg || root.getAttribute('data-motion') === 'calm' || !matchMedia(BIG_SCREEN).matches) return false;
  const c = navigator.connection;
  return !(c && (c.saveData || /2g|3g/.test(c.effectiveType || '')));
}
function bgVideo() {
  if (!wantsBgVideo() || document.querySelector('.afx-bgvideo')) return false;
  const v = document.createElement('video');
  v.className = 'afx-bgvideo';
  v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'none'; v.disablePictureInPicture = true;
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
  const uhd = screen.width * (devicePixelRatio || 1) >= 2560;          // a 4K-class screen gets the 3840 x 2160 file
  const src = uhd
    ? [[BGV.av1uhd, 'video/mp4; codecs="av01.0.12M.08"'], [BGV.hevcuhd, 'video/mp4; codecs="hvc1.1.6.L150.B0"'], [BGV.h264hd, 'video/mp4; codecs="avc1.640028"']]
    : [[BGV.av1hd, 'video/mp4; codecs="av01.0.08M.08"'], [BGV.h264hd, 'video/mp4; codecs="avc1.640028"']];
  src.forEach(([s, type]) => { const el = document.createElement('source'); el.src = s; el.type = type; v.append(el); });
  let gaveUp = false;
  const fallBack = () => { if (gaveUp) return; gaveUp = true; v.remove(); livingBg(); };
  v.addEventListener('playing', () => v.classList.add('is-on'), { once: true });
  v.lastElementChild.addEventListener('error', fallBack);                  // no source it can play
  v.addEventListener('error', fallBack);
  document.body.prepend(v);
  const go = () => {
    v.load();
    const p = v.play(); if (p && p.catch) p.catch(fallBack);              // autoplay refused: the living background instead
    setTimeout(() => { if (!v.classList.contains('is-on')) fallBack(); }, 15000);   // too slow a link: give up quietly
  };
  const idle = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 800));
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
  // a hidden tab stops decoding; Motion: calm, another background or a smaller window hand back to the living background
  document.addEventListener('visibilitychange', () => { if (!v.isConnected || gaveUp) return; if (document.hidden) v.pause(); else if (v.classList.contains('is-on') && !v.dataset.held) v.play().catch(() => {}); });
  const recheck = () => { if (v.isConnected && !gaveUp && !wantsBgVideo()) fallBack(); };
  new MutationObserver(recheck).observe(root, { attributes: true, attributeFilter: ['data-bg', 'data-motion'] });
  const mq = matchMedia(BIG_SCREEN); mq.addEventListener && mq.addEventListener('change', recheck);
  return true;
}

/* the living background: the page's own background picture with its depth map, gently moving (fx/living-bg.js) */
async function livingBg() {
  if (document.querySelector('.afx-living')) return;
  try { const m = await import('/fx/living-bg.js'); m.createLivingBg(); } catch (e) { console.warn('living background: could not load', e); }
}

/* a soft frosted band behind the floating header once the page is scrolled */
function topBand() {
  const band = document.createElement('div');
  band.className = 'afx-topband';
  band.setAttribute('aria-hidden', 'true');
  document.body.append(band);
  let raf = 0;
  const check = () => { raf = 0; root.classList.toggle('afx-scrolled', scrollY > 24); };
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(check); }, { passive: true });
  check();
}

/* ---------- 1. card tunnel ---------- */
async function cardTunnel() {
  const figure = document.querySelector('.hero .hand');
  if (!figure || figure.querySelector('.afx-tunnel')) { signalReady(); return; }
  if (reducedMotion()) { figure.classList.add('afx-nogl'); signalReady(); return; }    // the still fanned hand shows instead: that is the fallback

  const stage = document.createElement('div');
  stage.className = 'afx-tunnel';
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-roledescription', 'card tunnel');
  stage.setAttribute('aria-label', 'Popular commanders. Drag sideways or use the arrow keys to move the cards; tap a card to put that commander in the search.');
  stage.innerHTML = `
    <p class="afx-credit" aria-live="off"><b class="afx-credit-name"></b><span class="afx-credit-art"></span></p>
    <button type="button" class="afx-pause" aria-pressed="false" aria-label="Pause the cards">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path class="afx-i-pause" d="M8 5h3v14H8zM13 5h3v14h-3z"/><path class="afx-i-play" d="M8 5l11 7-11 7z"/></svg>
    </button>`;
  // phones: the ring's own still picture shows from the very first frame (a local file), until the live ring is drawn
  if (!POSTER && innerWidth < 700) {
    const still = document.createElement('img');
    still.className = 'afx-poster'; still.alt = ''; still.decoding = 'async';
    still.src = STILL.home;
    stage.prepend(still);
    figure.classList.add('afx-on');
    readyWhenShown(still);
  } else readyWhenShown(null);
  figure.append(stage);

  let mod, tunnel;
  const giveUp = () => { stage.remove(); figure.classList.remove('afx-on'); figure.classList.add('afx-nogl'); };
  try { mod = await import('/fx/card-tunnel.js'); } catch (e) { console.warn('card tunnel: could not load', e); giveUp(); return; }
  const nameEl = stage.querySelector('.afx-credit-name'), artEl = stage.querySelector('.afx-credit-art');
  let shown = null;
  tunnel = mod.createCardTunnel(stage, {
    closeUp: innerWidth < 700,       // phones: the close-up corridor, also when the ring steps down for the keyboard
    onReady() { if (stage.hasAttribute('data-ready')) figure.classList.add('afx-on'); },
    onFocus(pic) {
      if (!pic || pic === shown) return;
      shown = pic;
      nameEl.textContent = esc(pic.name);
      artEl.textContent = (pic.artist ? 'Art: ' + pic.artist + ' · ' : '') + '© Wizards via Scryfall';
      try { requestAnimationFrame(fadeNearHeader); } catch (e) { /* not set up yet */ }
    },
    onPick(pic) {
      if (!pic || !pic.pick) return;
      const input = document.getElementById('commander');
      if (!input) return;
      input.value = pic.name;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const label = input.closest('label');
      if (label) { label.classList.remove('afx-picked'); void label.offsetWidth; label.classList.add('afx-picked'); }
    }
  });
  if (!tunnel) { giveUp(); return; }                   // no WebGL: the still fanned hand stays
  if (POSTER) tunnel.setPaused(true);

  // the artist chip and the pause button fade out before they reach the floating header when the page scrolls
  const chip = stage.querySelector('.afx-credit');
  const pause = stage.querySelector('.afx-pause');
  let fadeRaf = 0;
  const fadeNearHeader = () => {
    fadeRaf = 0;
    const head = document.querySelector('header.top');
    const limit = head ? head.getBoundingClientRect().bottom + 12 : 80;
    for (const el of [chip, pause]) {
      const r = el.getBoundingClientRect();
      el.classList.toggle('afx-under-head', r.height > 0 && r.top < limit);   // a chip not shown yet is left alone
    }
  };
  addEventListener('scroll', () => { if (!fadeRaf) fadeRaf = requestAnimationFrame(fadeNearHeader); }, { passive: true });
  fadeNearHeader();
  pause.addEventListener('click', () => {
    tunnel.setPaused(!tunnel.paused);
    pause.setAttribute('aria-pressed', String(tunnel.paused));
    pause.setAttribute('aria-label', tunnel.paused ? 'Play the cards' : 'Pause the cards');
    // the 4K video background (computers) stops and starts with the cards
    const v = document.querySelector('.afx-bgvideo');
    if (v) { v.dataset.held = tunnel.paused ? '1' : ''; if (tunnel.paused) v.pause(); else v.play().catch(() => {}); }
  });

  let defaults = [];
  try {
    const res = await fetch('/fx/tunnel-cards.json');
    const data = await res.json();
    defaults = (data.cards || []).map(c => ({ src: norm(c.normal), large: big(c.normal), name: c.name, artist: c.artist, pick: true }));
  } catch (e) { /* use whatever the page shows */ }

  /* after a search: the commander first, then the deck's own cards read from the page */
  function fromPage() {
    const seen = new Set(), list = [];
    const add = (img, name) => {
      let src = img && (img.currentSrc || img.src);
      if (!src || !/cards\.scryfall\.io\//.test(src) || /\/art_crop\//.test(src)) return;
      src = norm(src);
      const key = src.split('?')[0];
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ src, large: big(src), name: name || img.alt || 'Card', artist: '', pick: false });
    };
    const cmdrImg = document.querySelector('#cmdr img');
    const cmdrName = document.querySelector('#cmdr h2');
    if (cmdrImg) add(cmdrImg, cmdrName ? cmdrName.textContent.trim() : '');
    document.querySelectorAll('#results img').forEach(img => { if (list.length < 24) add(img); });
    return list;
  }
  function seed() {
    const page = fromPage();
    if (page.length >= 1 && !document.getElementById('results')?.hidden) {
      const filler = defaults.filter(d => !page.some(p => p.name === d.name)).slice(0, Math.max(0, 12 - page.length));
      // the commander shows twice as often as anything else
      tunnel.setCards(page.length < 6 ? [page[0], ...page.slice(1), ...filler, page[0]] : [...page.slice(0, 12), page[0], ...page.slice(12)]);
      stage.setAttribute('aria-label', 'Your commander and its cards. Drag sideways or use the arrow keys to move them.');
    } else tunnel.setCards(defaults);
    tunnel.refreshColours();
  }
  seed();
  document.addEventListener('deck:search-end', e => { if (e.detail && e.detail.ok) setTimeout(seed, 60); });
  document.addEventListener('cdb:theme', () => tunnel.refreshColours());
  window.addEventListener('pagehide', () => tunnel.destroy(), { once: true });
}

/* ---------- 2. scroll deck ---------- */
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const normalImg = src => (src ? String(src).replace(/\/(small|large|png|art_crop)\//, '/normal/').replace(/\.png(\?|$)/, '.jpg$1') : '');
const calmNow = () => reducedMotion() || root.getAttribute('data-motion') === 'calm';

function scrollDeck() {
  let section = null, stage = null, items = [], raf = 0, onScreen = false;

  function pick(entries, cards, skip) {
    const out = [], types = new Set(), seen = new Set(skip.map(n => n.toLowerCase()));
    const pool = [];
    for (const e of entries || []) {
      const name = e && e.name; if (!name || seen.has(name.toLowerCase())) continue;
      const c = cards && cards.get && (cards.get(name.toLowerCase()) || cards.get(name.split(' // ')[0].toLowerCase()));
      if (!c || !c.image || c.primary_type === 'Land' || /\bLand\b/.test(c.type_line || '')) continue;
      seen.add(name.toLowerCase());
      pool.push({ name: c.name || name, src: normalImg(c.image), type: c.primary_type || '' });
    }
    for (const p of pool) if (out.length < 8 && !types.has(p.type)) { types.add(p.type); out.push(p); }   // a spread of card types first
    for (const p of pool) if (out.length < 8 && !out.includes(p)) out.push(p);
    return out;
  }
  function commander(detail) {
    const img = document.querySelector('#cmdr img');
    const h2 = document.querySelector('#cmdr h2');
    const c = detail && detail.data && detail.data.commander;
    const src = normalImg((c && c.image) || (img && img.src));
    const name = (h2 && h2.textContent.trim()) || (c && c.name) || 'Commander';
    return src ? { name, src, type: 'Commander', cmdr: true } : null;
  }

  document.addEventListener('deck:average', e => {
    const d = e.detail || {}, cmd = commander(d);
    const names = cmd ? [cmd.name] : [];
    build(cmd, pick(d.entries, d.cards, names), 'From this deck');
  });
  document.addEventListener('deck:compared', e => {
    const d = e.detail || {}, cmd = commander({});
    const list = pick(d.deck && d.deck.main, d.cards, cmd ? [cmd.name] : []);
    if (list.length >= 3) build(cmd, list, 'From your deck');
  });

  function build(cmd, others, label) {
    const results = document.getElementById('results'), facts = document.getElementById('facts');
    if (!results || !facts) return;
    const list = (cmd ? [cmd] : []).concat(others).slice(0, 9);
    if (list.length < 3) { if (section) section.hidden = true; return; }
    if (!section) {
      section = document.createElement('section');
      section.id = 'afxDeck';
      section.className = 'afx-deck';
      facts.after(section);
    }
    section.hidden = false;
    section.setAttribute('aria-label', label + ': ' + list.map(c => c.name).join(', '));
    section.innerHTML = `
      <div class="afx-dk-head"><p class="eyebrow">${label}</p><p class="afx-dk-sub">${cmd ? 'Your commander and ' + (list.length - 1) + ' of its cards' : list.length + ' of its cards'}</p></div>
      <div class="afx-dk-stage" aria-hidden="true"><div class="afx-dk-table"></div></div>
      <p class="afx-dk-credit">Card art © Wizards of the Coast, via Scryfall</p>`;
    stage = section.querySelector('.afx-dk-stage');
    const table = section.querySelector('.afx-dk-table');
    // fan slots: the commander in the middle, the rest alternating left and right
    const n = list.length, slots = [];
    list.forEach((c, i) => { const k = i === 0 ? 0 : (i % 2 ? -1 : 1) * Math.ceil(i / 2); slots.push(k); });
    items = list.map((c, i) => {
      const el = document.createElement('div');
      el.className = 'afx-dk-card' + (c.cmdr ? ' is-cmdr' : '');
      el.innerHTML = `<div class="afx-dk-float" style="animation-delay:${(-i * 0.73).toFixed(2)}s"><div class="afx-dk-flip">
        <img class="afx-dk-front" src="${c.src}" alt="" width="488" height="680" decoding="async" loading="lazy"></div></div>`;
      el.style.zIndex = String(50 - Math.abs(slots[i]) * 2 + (c.cmdr ? 10 : 0));
      table.append(el);
      return { el, flip: el.querySelector('.afx-dk-flip'), k: slots[i], i, cmdr: !!c.cmdr };
    });
    items.half = Math.max(1, Math.max(...slots.map(Math.abs)));
    if (!build.io) {
      build.io = new IntersectionObserver(es => { onScreen = es.some(x => x.isIntersecting); if (onScreen) queue(); });
      addEventListener('scroll', () => { if (onScreen) queue(); }, { passive: true });
      addEventListener('resize', queue, { passive: true });
    }
    build.io.disconnect(); build.io.observe(stage);
    section.classList.toggle('afx-dk-still', calmNow());
    queue();
  }

  function queue() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0;
    if (!stage || !items.length) return;
    const r = stage.getBoundingClientRect(), vh = innerHeight || 1;
    const still = calmNow();
    // 0 when the stage peeks in at the bottom, 1 when it leaves at the top
    const p = still ? 0.62 : clamp01((vh - r.top) / (vh + r.height));
    const W = stage.clientWidth;
    const fan = smooth((p - 0.12) / 0.3);
    const lift = smooth((p - 0.62) / 0.38);
    const cw = items[0].el.offsetWidth || 120;
    const spread = Math.min(cw * 0.42, (W * 0.5 - cw * 0.55) / items.half);
    const tilt = lerp(26, -8, smooth(p / 0.85)).toFixed(2);
    for (const it of items) {
      const a = Math.abs(it.k);
      // stacked deck -> fanned hand, each card swinging in face up -> the hand floats apart in depth
      const x = lerp(0, it.k * spread, fan) + it.k * lift * cw * 0.12;
      const y = lerp(0, a * a * 3.2, fan) - lerp(0, 18 + a * 10, lift);
      const z = lerp(-it.i * 2, (it.cmdr ? 44 : 0) - a * 16, fan) + lift * (it.cmdr ? 50 : -a * 18);
      const rz = lerp(0, it.k * 6.5, fan) * (1 - lift * 0.35);
      // always the card fronts: each card swings in from a slight side turn as the hand fans (never shows a back)
      const turnT = smooth((p - 0.16 - a * 0.04) / 0.3);
      // the cards under the commander stay out of sight until the hand starts to fan (no corners peeking past it)
      it.el.style.opacity = it.cmdr ? '1' : String(clamp01(fan / 0.12));
      it.el.style.transform = `perspective(1100px) rotateX(${tilt}deg) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateZ(${rz.toFixed(2)}deg)`;
      it.flip.style.transform = `rotateY(${(it.k * -16 * (1 - turnT)).toFixed(1)}deg)`;
    }
  }
}

/* ---------- 3. "Building your deck" loader: follows the real search ---------- */
function buildLoader() {
  const go = document.getElementById('go');
  if (!go) return;
  const STEPS = ['Getting decks from EDHREC', 'Looking up every card on Scryfall', 'Counting lands, ramp and removal', 'Checking the bracket', 'Drawing your curve'];
  const box = document.createElement('div');
  box.className = 'afx-load';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'false');
  box.setAttribute('aria-labelledby', 'afxLoadTitle');
  box.innerHTML = `
    <div class="afx-load-card">
      <p class="afx-load-for"></p>
      <h2 id="afxLoadTitle">Building your deck</h2>
      <p class="afx-load-sub">Live from EDHREC and Scryfall</p>
      <p class="afx-load-pct" aria-hidden="true"><span>0</span>%</p>
      <div class="afx-load-bar" role="progressbar" aria-label="Building your deck" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
      <ol class="afx-load-list">${STEPS.map(s => `<li data-state="waiting"><span class="afx-load-ic" aria-hidden="true"></span><span>${s}</span><span class="afx-sr">, waiting</span></li>`).join('')}</ol>
      <p class="afx-sr" role="status" aria-live="polite"></p>
      <button type="button" class="afx-load-skip">Skip</button>
    </div>`;
  document.body.append(box);
  const pctEl = box.querySelector('.afx-load-pct span'), bar = box.querySelector('.afx-load-bar'), fill = bar.querySelector('i');
  const rows = [...box.querySelectorAll('li')], live = box.querySelector('[role="status"]'), forEl = box.querySelector('.afx-load-for');

  // what the page has really done: EDHREC calls answered, Scryfall cards answered
  const run = { id: 0, on: false, skipped: false, step: 0, target: 0, shown: 0, edS: 0, edF: 0, total: 0, done: 0, showTimer: 0, raf: 0, focusBack: null };
  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const p = realFetch(input, init);
    if (run.on && /\/api\/edhrec/.test(url)) {
      run.edS++; update();
      p.then(() => { run.edF++; update(); }, () => {});
    } else if (run.on && /\/api\/cards/.test(url)) {
      let n = 0; try { n = (JSON.parse(init && init.body || '{}').names || []).length; } catch (e) { n = 0; }
      p.then(r => { if (r && r.ok) { run.done += n; update(); } }, () => {});
    }
    return p;
  };

  function setStep(i) {
    run.step = Math.max(run.step, i);
    rows.forEach((li, k) => {
      const st = k < run.step ? 'done' : k === run.step ? 'active' : 'waiting';
      if (li.dataset.state !== st) {
        li.dataset.state = st;
        li.querySelector('.afx-sr').textContent = st === 'done' ? ', done' : st === 'active' ? ', in progress' : ', waiting';
        if (st === 'done') live.textContent = STEPS[k] + ': done';
      }
    });
  }
  function update() {
    if (!run.on) return;
    let t = 4;
    if (run.step === 0) t = 4 + 34 * (run.edS ? run.edF / run.edS : 0);
    else if (run.step === 1) t = 40 + 50 * (run.total ? Math.min(1, run.done / run.total) : 0);
    else t = run.step >= STEPS.length ? 100 : 90 + (run.step - 2) * 3;
    run.target = Math.max(run.target, Math.round(t));
    if (!run.raf) run.raf = requestAnimationFrame(tween);
  }
  function tween() {
    run.raf = 0;
    // the number eases up to what has really happened, never past it
    run.shown += (run.target - run.shown) * (calmNow() ? 1 : 0.18);
    if (run.target - run.shown < 0.5) run.shown = run.target;
    const v = Math.round(run.shown);
    pctEl.textContent = v; fill.style.transform = `scaleX(${(run.shown / 100).toFixed(3)})`; bar.setAttribute('aria-valuenow', String(v));
    if (run.shown !== run.target) run.raf = requestAnimationFrame(tween);
  }
  function statusText() {
    return [document.getElementById('status'), document.getElementById('dirStatus')].map(el => (el && el.textContent) || '').join(' ');
  }
  function onStatus() {
    if (!run.on) return;
    const t = statusText();
    const m = /Looking up (\d+) cards? on Scryfall/i.exec(t);
    if (m) { run.total = Number(m[1]) || run.total; setStep(1); }
    if ([document.getElementById('status'), document.getElementById('dirStatus')].some(el => el && el.classList.contains('error') && el.textContent.trim())) close(true);
    update();
  }

  function open() {
    if (run.on) return;
    run.id++;
    box.classList.remove('is-done');
    Object.assign(run, { finishing: false, on: true, skipped: false, step: 0, target: 0, shown: 0, edS: 0, edF: 0, total: 0, done: 0 });
    const name = (document.getElementById('commander') || {}).value || '';
    forEl.textContent = /^https?:/i.test(name) ? 'Your deck link' : name.trim();
    rows.forEach(li => { li.dataset.state = 'waiting'; li.querySelector('.afx-sr').textContent = ', waiting'; });
    setStep(0); pctEl.textContent = '0'; fill.style.transform = 'scaleX(0)'; bar.setAttribute('aria-valuenow', '0');
    onStatus(); update();
    clearTimeout(run.showTimer);
    // a quick answer from the cache never flashes the overlay
    run.showTimer = setTimeout(() => {
      if (!run.on || run.skipped) return;
      run.focusBack = document.activeElement;
      box.hidden = false;
      requestAnimationFrame(() => box.classList.add('is-open'));
      const skip = box.querySelector('.afx-load-skip');
      if (!document.activeElement || document.activeElement === document.body || document.activeElement.disabled) skip.focus({ preventScroll: true });
    }, 220);
  }
  function close(now) {
    if (!run.on) return;
    run.on = false;
    clearTimeout(run.showTimer);
    if (box.hidden) return;
    box.classList.remove('is-open');
    if (now) box.hidden = true; else setTimeout(() => { box.hidden = true; }, 320);
    if (box.contains(document.activeElement)) {
      const back = run.focusBack && document.contains(run.focusBack) && !run.focusBack.disabled ? run.focusBack : go;
      try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ }
    }
  }
  box.querySelector('.afx-load-skip').addEventListener('click', () => { run.skipped = true; close(true); });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { run.skipped = true; close(true); } });

  // the page's own signals: #go disabled while a search runs; #status text; the deck events
  const later = () => { const id = run.id; setTimeout(() => { if (run.id === id) close(false); }, 380); };
  new MutationObserver(() => { if (go.disabled) open(); else if (run.on && !run.finishing) later(); }).observe(go, { attributes: true, attributeFilter: ['disabled'] });
  ['status', 'dirStatus'].forEach(id => { const el = document.getElementById(id); if (el) new MutationObserver(onStatus).observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] }); });
  // A clean swap: the moment the page has its results (it has already counted, checked the bracket and drawn the
  // curve by then), the panel is gone at once, so no "99%" ever sits over the results.
  // The panel stays up (all ticked, 100%) while the page scrolls the results into place, then goes in one clean
  // swap: it closes once the scroll has been still for 180 ms, at least 700 ms after the results arrived (at most 3 s).
  function finish() {
    if (!run.on || run.finishing) return;
    run.finishing = true; setStep(STEPS.length); update();
    box.classList.add('is-done');   // the results are in: a tap goes through to them while the panel fades
    const id = run.id, t0 = performance.now();
    let lastMove = t0;
    const moved = () => { lastMove = performance.now(); };
    addEventListener('scroll', moved, { passive: true });
    (function wait() {
      if (run.id !== id || !run.on) { removeEventListener('scroll', moved); return; }
      const now = performance.now();
      // with reduced motion the page jumps to the results at once, so there is no swap to hide: the panel goes as soon as it is still
      if ((now - t0 >= (calmNow() ? 0 : 700) && now - lastMove >= 180) || now - t0 >= 3000) { removeEventListener('scroll', moved); close(true); return; }
      requestAnimationFrame(wait);
    })();
  }
  document.addEventListener('deck:average', finish);
  document.addEventListener('deck:search-end', e => { if (!(e.detail && e.detail.ok)) close(true); else finish(); });
  if (go.disabled) open();
}

/* ---------- Card Finder: a ring of real cards above the search; the found card floats with foil ---------- */
async function finderRing() {
  const copy = document.querySelector('.hero-finder .hero-copy');
  const input = document.getElementById('card');
  if (!copy || !input || reducedMotion() || copy.querySelector('.afx-fring')) { signalReady(); return; }
  const box = document.createElement('div');
  box.className = 'afx-fring';
  box.innerHTML = `<div class="afx-tunnel afx-tunnel-finder" tabindex="0" role="group" aria-roledescription="card ring"
      aria-label="Popular Commander cards. Drag sideways or use the arrow keys; tap a card to search for it.">
    <p class="afx-credit" aria-live="off"><b class="afx-credit-name"></b><span class="afx-credit-art"></span></p></div>`;
  copy.prepend(box);
  const stage = box.firstElementChild;
  if (!POSTER && innerWidth < 700) {
    const still = document.createElement('img');
    still.className = 'afx-poster'; still.alt = ''; still.decoding = 'async'; still.src = STILL.finder;
    stage.prepend(still);
    box.classList.add('afx-on');
    readyWhenShown(still);
  } else readyWhenShown(null);
  let mod;
  try { mod = await import('/fx/card-tunnel.js'); } catch (e) { box.remove(); return; }
  const nameEl = stage.querySelector('.afx-credit-name'), artEl = stage.querySelector('.afx-credit-art');
  const ring = mod.createCardTunnel(stage, {
    feature: 0.42,
    closeUp: true,
    closeVfov: 36,                         // the close-up ring, with the side cards whole inside the sky strip
    onReady() { if (stage.hasAttribute('data-ready')) box.classList.add('afx-on'); },
    onFocus(pic) { if (!pic) return; nameEl.textContent = pic.name; artEl.textContent = (pic.artist ? 'Art: ' + pic.artist + ' · ' : '') + '© Wizards via Scryfall'; },
    onPick(pic) {
      if (!pic) return;
      input.value = pic.name;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const label = input.closest('label');
      if (label) { label.classList.remove('afx-picked'); void label.offsetWidth; label.classList.add('afx-picked'); }
      // show the person the filled field: bring it into view and put the cursor there
      input.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
    }
  });
  if (!ring) { box.remove(); return; }
  if (POSTER) ring.setPaused(true);
  try {
    const data = await (await fetch('/fx/finder-cards.json')).json();
    ring.setCards((data.cards || []).map(c => ({ src: norm(c.normal), large: big(c.normal), name: c.name, artist: c.artist })));
  } catch (e) { box.remove(); }
  addEventListener('pagehide', () => ring.destroy(), { once: true });
}
function foundCard() {
  const head = document.getElementById('cardHead');
  if (!head) return;
  const wrap = () => {
    const img = head.querySelector('img.cardimg');
    if (!img || img.parentElement.classList.contains('afx-foil')) return;
    const span = document.createElement('span');
    span.className = 'afx-foil';
    img.replaceWith(span); span.append(img);
  };
  new MutationObserver(wrap).observe(head, { childList: true });
  wrap();
}

/* ---------- Tracker setup: each player's commander card floats above their seat once a name is chosen ---------- */
function seatCards() {
  const seats = document.getElementById('seats');
  if (!seats) return;
  const KEY = 'afx.seatcards';
  let cache = {};
  try { cache = JSON.parse(sessionStorage.getItem(KEY) || '{}') || {}; } catch (e) { cache = {}; }
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* private mode */ } };
  async function imageFor(name) {
    const k = name.trim().toLowerCase();
    if (k in cache) return cache[k];
    if (!navigator.onLine) return '';
    try {
      const r = await fetch('/api/cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: [name.trim()] }) });
      if (!r.ok) return '';
      const d = await r.json();
      const c = (d.cards || [])[0];
      cache[k] = c && c.image ? norm(c.image) : '';
      save();
      return cache[k];
    } catch (e) { return ''; }                          // offline or the lookup failed: no card, no empty frame
  }
  async function show(seat) {
    const names = [...seat.querySelectorAll('.cm')].filter(i => !i.hidden).map(i => i.value.trim()).filter(v => v.length >= 3);
    const pics = (await Promise.all(names.map(imageFor))).filter(Boolean);
    let holder = seat.querySelector('.afx-seatcards');
    if (!pics.length) { if (holder) holder.remove(); seat.classList.remove('afx-has-cards'); return; }
    if (!holder) { holder = document.createElement('div'); holder.className = 'afx-seatcards'; holder.setAttribute('aria-hidden', 'true'); seat.append(holder); }
    const want = pics.join('|');
    if (holder.dataset.src === want) return;
    holder.dataset.src = want;
    holder.innerHTML = pics.map((src, i) => `<span class="afx-seatcard" style="--i:${i}"><img src="${esc(src)}" alt="" width="488" height="680" decoding="async"></span>`).join('');
    const imgs = [...holder.querySelectorAll('img')];
    let ok = 0;
    imgs.forEach(img => {
      img.onload = () => { if (++ok === imgs.length) { holder.classList.add('is-in'); seat.classList.add('afx-has-cards'); } };
      img.onerror = () => { holder.remove(); seat.classList.remove('afx-has-cards'); };
    });
  }
  // a name counts once it is chosen (picked from the list or the field is left), never on every letter
  seats.addEventListener('change', e => { const seat = e.target.closest && e.target.closest('.seat'); if (seat && e.target.classList.contains('cm')) show(seat); });
  const all = () => seats.querySelectorAll('.seat').forEach(show);
  new MutationObserver(all).observe(seats, { childList: true });
  seats.addEventListener('click', e => { if (e.target.closest && e.target.closest('.addp')) setTimeout(all, 0); });
  all();
}

/* ---------- Tracker game: each player's commander art, darkened, behind their life total ---------- */
function panelArt() {
  const board = document.getElementById('board');
  if (!board) return;
  const KEY = 'afx.panelart';
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cache = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* full or private */ } };
  const players = () => { try { return (JSON.parse(localStorage.getItem('cgt.current') || 'null') || {}).players || []; } catch (e) { return []; } };
  async function artFor(name) {
    const k = name.trim().toLowerCase();
    if (cache[k]) return cache[k];
    if (!navigator.onLine) return null;
    try {
      const r = await fetch('https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(name.split(' // ')[0].trim()), { headers: { Accept: 'application/json' } });
      if (!r.ok) return null;
      const c = await r.json();
      const iu = c.image_uris || (c.card_faces && c.card_faces[0] && c.card_faces[0].image_uris) || {};
      if (!iu.art_crop) return null;
      cache[k] = { src: iu.art_crop, artist: c.artist || (c.card_faces && c.card_faces[0] && c.card_faces[0].artist) || '' };
      save();
      return cache[k];
    } catch (e) { return null; }                        // offline or not found: the plain panel stays
  }
  // no commander typed: a darkened land artwork from the app's own files (works offline), in the seat's colour family
  const SEAT_ART = [
    ['forest-heart', 'Vincent Proce'], ['plains-sunvale', 'Noah Bradley'], ['island-maelstrom', 'Tianhua X'],
    ['mountain-forge', 'Noah Bradley'], ['island-cascade', 'Anna Steinbauer'], ['mountain-spire', 'Véronique Meignaud']
  ];
  // the credit sits on its own line just above the "Cmdr damage" row, never on or under it
  function placeCredit(panel) {
    const cr = panel.querySelector('.afx-panelart-credit'), badges = panel.querySelector('.badges'), inner = panel.querySelector('.inner');
    if (!cr || !badges || !inner) return;
    const num = panel.querySelector('.num'), who = panel.querySelector('.who');
    // free height between the life number and the badges (rects work for flipped tiles too: take the larger gap)
    const n = num ? num.getBoundingClientRect() : null, bd = badges.getBoundingClientRect();
    const room = n ? Math.max(bd.top - n.bottom, n.top - bd.bottom) : 99;
    if (room >= 26 || !who) {                            // room between the life row and the badges: the credit goes there
      cr.classList.remove('afx-credit-top');
      cr.style.top = ''; cr.style.bottom = Math.max(4, inner.clientHeight - badges.offsetTop + 3) + 'px';
    } else {                                             // a short tile (6 players sideways): top right, beside the name
      cr.classList.add('afx-credit-top');
      cr.style.bottom = ''; cr.style.top = (who.offsetTop + 6) + 'px';
    }
  }
  async function dress(panel) {
    const pi = Number(panel.dataset.pi), p = players()[pi];
    const name = p && p.cmdrs && p.cmdrs[0];
    const inner = panel.querySelector('.inner');
    if (!inner || panel.querySelector('.afx-panelart')) return;
    const seat = SEAT_ART[pi % SEAT_ART.length];
    const art = name ? await artFor(name) : { src: '/img/mtg/' + seat[0] + '-960.webp', artist: seat[1] };
    if (!art || !panel.isConnected || panel.querySelector('.afx-panelart')) return;
    const img = new Image();
    img.onload = () => {
      if (!panel.isConnected || panel.querySelector('.afx-panelart')) return;
      const el = document.createElement('div');
      el.className = 'afx-panelart'; el.setAttribute('aria-hidden', 'true');
      el.style.backgroundImage = `url("${art.src}")`;
      el.innerHTML = art.artist ? `<span class="afx-panelart-credit">Art: ${esc(art.artist)} · © Wizards</span>` : '';
      inner.prepend(el);
      panel.classList.add('afx-has-art');
      placeCredit(panel);
    };
    img.src = art.src;                                  // offline: the picture fails to load and nothing is added
  }
  const all = () => board.querySelectorAll('.panel').forEach(dress);
  new MutationObserver(all).observe(board, { childList: true });
  new ResizeObserver(() => board.querySelectorAll('.panel.afx-has-art').forEach(placeCredit)).observe(board);
  all();
}

/* the app shell keeps its dark cover until the page says its first screen is painted (CDBNative.ready) */
let readySent = false;
function signalReady() {
  if (readySent) return;
  readySent = true;
  requestAnimationFrame(() => requestAnimationFrame(() => { try { window.CDBNative && window.CDBNative.ready && window.CDBNative.ready(); } catch (e) { /* not in the app */ } }));
}
function readyWhenShown(img) {
  if (!img) { signalReady(); return; }
  const go = () => signalReady();
  if (img.complete && img.naturalWidth) go();
  else { img.addEventListener('load', go, { once: true }); img.addEventListener('error', go, { once: true }); }
  setTimeout(go, 1200);                                  // never hold the cover long
}

/* ---------- start (last, so every helper above is defined) ---------- */
if ((root.classList.contains('in-app') || APP_UA) && (DECK_PAGE || FINDER_PAGE || TRACKER_PAGE)) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}
