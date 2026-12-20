// OVERSEER WALK: opens every page at 375, 975 and 1366 px, uses it the way a person would, takes pictures and
// writes down anything a picky user would point at: parts spilling off the side, cut-off text, small tap areas,
// script errors, failed requests, a flow that does not finish, and a flow that ends in an error message or a
// wrong number. Used by the weekly overseer check.
//
// It does not pass or fail anything. A person (or Claude) reads the SUMMARY at the end of log.txt and looks at
// the pictures. Flags are leads to look at, not verdicts.
//
// Usage:  npm run walk -- <baseUrl> <outDir> [region] [part]
//   baseUrl  the site to walk. Default: the live site. For a local build: `npm run dev`, then http://localhost:3000
//            (never the mock server: it has no data for most of these steps)
//   outDir   where log.txt, summary.txt, summary.json and the pictures go. A folder of its own for each walk:
//            the walk will not start in a folder that already holds a walk. Default: test/out/walk
//   region   th (Thailand, the default) or au (Brisbane) for the card finder
//   part     walk only one part: index, find, find-sealed, find-deals, tracker, 404, wishlist or page (the guide
//            and Dáin pages). ("find" also takes the two finder pages after it.) Steps build on the ones before
//            them, so a part is always run whole.
// Environment:
//   WALK_BASELINE  an earlier run's summary.json: the SUMMARY then lists what is new since that run
//   WALK_REPO      the checkout the site was built from. Default: the one this file sits in. Used to find pages
//                  that have no steps yet, and to check the site's public files are that checkout's
//   WALK_LIMIT_MIN stop after this many minutes (default 45; a full walk of the live site took about 8 in
//                  December 2026, but a local build checks the stores afresh for Singles at every size: about
//                  12.5 minutes each for Brisbane, so its finder part needs about 40)
// Needs Playwright with Chromium (the same as the layout bot).
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'https://mtg-commander-deckbuilder-steel.vercel.app').replace(/\/+$/, '');
const OUT = process.argv[3] || 'test/out/walk';
const REGION = process.argv[4] || '';
const ASKED = (process.argv[5] || '').trim();
const ONLY = ASKED.split(/\s+/)[0]; // a part is always run whole: its steps build on each other
const BASELINE = process.env.WALK_BASELINE || '';
const LIMIT_MIN = Number(process.env.WALK_LIMIT_MIN) || 45;
let REPO = process.env.WALK_REPO || path.resolve(__dirname, '..');
if (!fs.existsSync(path.join(REPO, 'public', 'index.html'))) REPO = '';

const RQ = REGION ? '?region=' + REGION : '';
const RA = REGION ? '&region=' + REGION : '';
const SIZES = [[375, 812], [975, 800], [1366, 768]];
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE);
// Which copy of this script made a log: the first 12 characters of the file's sha256.
const SCRIPT = require('crypto').createHash('sha256').update(fs.readFileSync(__filename)).digest('hex').slice(0, 12);
// Pages the steps below already cover. Any other .html file in public/ gets a plain visit and a "no steps yet" flag.
const COVERED = ['index.html', 'find.html', 'find-sealed.html', 'find-deals.html', 'tracker.html', 'wishlist.html'];
// Reading pages: no form to fill, so their steps are the ones a reader takes: the page opens with its heading,
// every link to a part of the page lands on that part, and every link to another page of this site opens.
const READING = ['guide.html', 'dain-adds.html', 'dain-artifact-picks.html', 'dain-artifacts.html', 'dain-stats.html'];
COVERED.push(...READING);
// The walk asks for three things that do not exist, on purpose. Their "not found" answers are the right answers.
const EXPECTED_404 = [/\/api\/edhrec\?slug=zzzz-not-a-commander/, /\/api\/find\?name=qqqqzzzz/, /\/nope\.html/];
// Card pictures come from these hosts. Claude's cloud sessions cannot reach them, so pictures show as broken there.
const PICTURE_HOSTS = ['cards.scryfall.io', 'card-images.edhrec.com'];

fs.mkdirSync(OUT, { recursive: true });
if (fs.readdirSync(OUT).some(f => /^\d+-.+\.png$/.test(f) || f === 'summary.json' || f === 'log.txt')) {
  console.log(`WALK NOT STARTED: ${OUT} already holds an earlier walk. Give each walk a folder of its own, so old pictures cannot be taken for new ones.`);
  process.exit(2);
}
fs.writeFileSync(`${OUT}/log.txt`, ''); // written as it goes, so a run cut short still leaves its log
const note = (s) => { console.log(s); fs.appendFileSync(`${OUT}/log.txt`, s + '\n'); };

// Everything worth a second look, in a form a later run can be compared with.
const flags = [];
const now = { step: '' }; // the step in progress ("size|name"), so a later run can tell which flags it had the chance to raise
// "amount" is how much of it there is, when that can grow (a page 4 px too wide, then 40 px): a later run can then say it got worse.
const flag = (kind, where, size, key, text, amount) => flags.push({ kind, where, size: String(size), key, text: text || key, step: now.step, amount: amount || 1 });
const count = { steps: 0, pictures: 0, expected404: 0, pictureHost: 0, cutShort: 0, localCombos: 0 };
const seen = { region: 'not checked', unwalked: [], deploy: 'not checked', started: Date.now(), ran: new Set() };

// A paste in the common "headings" style: 1 commander, 47 cards in the deck, 1 sideboard card.
const DECK = `Commander
1 Dáin of the Ancient Halls

Deck
1 Sol Ring
1 Arcane Signet
1 Aggravated Assault
1 Magda, Brazen Outlaw
1 Jeska's Will
1 Ancient Tomb
1 Enlightened Tutor
1 Swords to Plowshares
1 Blasphemous Act
1 Skullclamp
1 Boros Charm
1 Lightning Greaves
1 Kellan, Daring Traveler // Journey On
1 Valakut Awakening // Valakut Stoneforge
17 Mountain
16 Plains

Sideboard
1 Sword of Feast and Famine
`;

// The same kind of list as a Forge .dck file: 1 commander, 39 cards in the deck, 2 sideboard cards.
const FORGE = `[metadata]
Name=Walk sample
[Commander]
1 Dáin of the Ancient Halls
[Main]
1 Sol Ring|CMM|1
1 Arcane Signet
1 Skullclamp
1 Swords to Plowshares
1 Boros Charm
1 Lightning Greaves
17 Mountain
16 Plains
[Sideboard]
1 Smothering Tithe
1 Craterclaw Colossus
`;

// Things a picky user would point at, found by measuring.
const probe = (p, w) => p.evaluate((w) => {
  const out = { spill: [], clipped: [], smallTaps: [], wide: [], hiddenInBox: [], docWidth: document.documentElement.scrollWidth };
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('.scroll, datalist, script, style, [hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (r.right > w + 1 || r.left < -1) out.spill.push([name(el), `[${Math.round(r.left)}..${Math.round(r.right)}]`]);
    const s = getComputedStyle(el);
    // Cut-off text. A 1 px box is text hidden on purpose for screen readers, not a fault.
    if ((s.overflow === 'hidden' || s.textOverflow === 'ellipsis') && r.width > 2 && r.height > 2 && el.scrollWidth > el.clientWidth + 1 && el.children.length === 0 && el.textContent.trim()) out.clipped.push([name(el), el.textContent.trim().slice(0, 40)]);
  }
  const taps = new Map();
  for (const el of document.querySelectorAll('a, button, input, select, textarea, summary, [role=radio], tr.cat')) {
    if (!vis(el) || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    // A small element can still have a big tap area (an invisible ::after box): ask the page what sits 19 px above and below its middle.
    const y0 = scrollY; el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const q = el.getBoundingClientRect(); const cx = q.left + q.width / 2, cy = q.top + q.height / 2;
    const hit = (dy) => { const t = document.elementFromPoint(cx, cy + dy); return !!t && (t === el || el.contains(t) || (el.labels && [...el.labels].some(l => l.contains(t))) || !!t.closest('label')?.contains(el)); };
    const tall = hit(-19) && hit(19); scrollTo(0, y0);
    if (!tall && (r.height < 40 || r.width < 32) && !(el.tagName === 'A' && el.closest('p, li, small, footer'))) {
      const label = (el.textContent || el.value || '').trim().slice(0, 20);
      const text = `${Math.round(r.width)}x${Math.round(r.height)} "${label}"`;
      if (!taps.has(name(el) + ' ' + text)) taps.set(name(el) + ' ' + text, [name(el), text, label]);
    }
  }
  out.smallTaps = [...taps.values()];
  // A table inside a box that scrolls sideways, wider than the box: its last columns sit off the side with no sign.
  // Its own loop, because the loop above skips everything inside a .scroll box (the box included).
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('[hidden]') || !el.querySelector('table')) continue;
    if (!/^(auto|scroll)$/.test(getComputedStyle(el).overflowX)) continue;
    if (el.scrollWidth > el.clientWidth + 1) out.hiddenInBox.push([name(el), el.scrollWidth, el.clientWidth]);
  }
  // When the page is wider than the screen and no box sticks out, it is text running out of its box: name the box.
  if (out.docWidth > w + 1) for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.children.length || el.closest('.scroll, [hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && r.left + el.scrollWidth > w + 1) out.wide.push([name(el), (el.textContent || '').trim().slice(0, 30)]);
  }
  return out;
}, w);

// ---------- the SUMMARY ----------
const keyOf = (f) => [f.kind, f.where, f.size, f.key].join(' | ');
const KINDS = [
  ['step-failed', 'Steps that did not finish'],
  ['wrong-result', 'Flows that ended in an error message or a wrong number'],
  ['script-error', 'Script errors'],
  ['console-error', 'Errors the page printed'],
  ['http', 'Requests that came back as an error (not counting the walk\'s own three bad-input steps)'],
  ['request-failed', 'Requests that failed'],
  ['page-wider', 'Pages wider than the screen (they scroll sideways)'],
  ['spill', 'Parts spilling off the side'],
  ['clipped', 'Cut-off text'],
  ['hidden-in-box', 'Tables wider than their box (columns hidden off the side, no sign)'],
  ['small-tap', 'Tap areas under 40 px'],
  ['page-without-steps', 'Pages with no walk steps yet (plain visit only): add steps for them in test/walk.cjs'],
  ['live-differs', 'Public files where the site is not the same as the checkout'],
];
function writeSummary(ending) {
  const lines = [];
  const mins = ((Date.now() - seen.started) / 60000).toFixed(1);
  lines.push('==== SUMMARY ====');
  lines.push(`${ending}. Walked ${BASE} for region "${REGION || 'th (default)'}"${ONLY ? `, only the "${ONLY}" part` : ''}, at ${SIZES.map(s => s[0]).join(', ')} px. ${count.steps} steps, ${count.pictures} pictures, ${mins} minutes.`);
  if (ending !== 'Finished') lines.push('THIS WALK DID NOT REACH ITS END. What follows covers only the steps before it stopped. Do not use it as the earlier run for a later walk.');
  lines.push(`Pages with steps: ${COVERED.join(', ')} and the not-found page.`);
  lines.push(REPO ? `Pages in public/ with no steps: ${seen.unwalked.length ? seen.unwalked.join(', ') : 'none'}.` : 'Pages in public/ with no steps: not checked (no checkout found: set WALK_REPO).');
  if (REGION && REGION !== 'th') lines.push(seen.region === 'missing' ? `Region "${REGION}": NOT ON THIS BUILD. The card finder here only has Thailand, so the finder steps were skipped.` : seen.region === 'present' ? `Region "${REGION}": on this build.` : `Region "${REGION}": not checked (the card finder's first step did not run or did not finish).`);
  lines.push(`Public files on the site compared with the checkout: ${seen.deploy}.`);
  for (const [kind, title] of KINDS) {
    const of = flags.filter(f => f.kind === kind);
    lines.push(`${title}: ${of.length}`);
    const grouped = new Map();
    for (const f of of) { if (!grouped.has(f.text)) grouped.set(f.text, { wheres: new Set(), sizes: new Set() }); grouped.get(f.text).wheres.add(f.where); grouped.get(f.text).sizes.add(f.size); }
    for (const [text, g] of grouped) lines.push(`  - ${text}  (on: ${[...g.wheres].join(', ')}; at ${[...g.sizes].join(', ')})`.slice(0, 400));
  }
  lines.push(`Not counted as faults: ${count.expected404} "not found" answers to the walk's own bad-input steps (expected), ${count.pictureHost} card-picture requests that could not leave this machine (Claude's cloud blocks the picture hosts; they load for real visitors), ${count.localCombos} combo lookups a local build could not make (Claude's cloud blocks Commander Spellbook; check combos on the live site), ${count.cutShort} requests cut short because the walk moved to the next page.`);
  // What a later run is compared with: one key per kind of flag in one place at one size, and how many of them.
  const tally = {}; const stepOf = {};
  for (const f of flags) { const k = keyOf(f); tally[k] = (tally[k] || 0) + f.amount; stepOf[k] = f.step; }
  const keys = Object.keys(tally).sort();
  const ran = [...seen.ran].sort();
  if (BASELINE) {
    let old = null;
    try { old = JSON.parse(fs.readFileSync(BASELINE, 'utf8')); } catch (e) { lines.push(`Compared with the earlier run: could not read ${BASELINE} (${e.message.split('\n')[0]}).`); }
    if (old) {
      const before = new Set(old.keys || []);
      // Only compare what both runs had the chance to see: the same steps, at the same sizes.
      const oldRan = old.ran ? new Set(old.ran) : null;
      const both = (k, step) => (!oldRan || !step || oldRan.has(step)) && (!step || seen.ran.has(step));
      // A local build cannot reach the combo service, so the combo step is left out when only one of the two runs was local.
      const mixed = old.local !== undefined && old.local !== LOCAL;
      const skip = (step) => mixed && /\|index combos$/.test(step || '');
      const fresh = keys.filter(k => !before.has(k) && both(k, stepOf[k]) && !skip(stepOf[k]));
      const gone = [...before].filter(k => !(k in tally) && both(k, (old.stepOf || {})[k]) && !skip((old.stepOf || {})[k])).sort();
      const more = keys.filter(k => before.has(k) && old.tally && old.tally[k] !== undefined && tally[k] > old.tally[k] && !skip(stepOf[k]));
      lines.push(`Compared with the earlier run (${old.base || '?'}, ${old.when || '?'}): ${fresh.length} new, ${gone.length} gone, ${more.length} with more than before. Flags that depend on live data (what a store lists that day) can come and go: look before calling one a fault.`);
      if (old.ending && old.ending !== 'Finished') lines.push(`  CAREFUL: the earlier run did not reach its end ("${old.ending}"). Only the steps it ran are compared.`);
      if ((old.only || '') !== ONLY || (old.region || 'th') !== (REGION || 'th')) lines.push(`  CAREFUL: the earlier run walked ${old.only ? `only the "${old.only}" part` : 'every part'} for region "${old.region || 'th'}"; this one walked ${ONLY ? `only the "${ONLY}" part` : 'every part'} for region "${REGION || 'th'}". Only the steps both ran are compared.`);
      if (mixed) lines.push('  One of the two runs was a local build and the other was not: the combo step is left out of this comparison.');
      for (const k of fresh) lines.push(`  NEW: ${k}`);
      for (const k of more) lines.push(k.startsWith('page-wider |') ? `  MORE: ${k}  (was ${old.tally[k]} px too wide, now ${tally[k]} px)` : `  MORE: ${k}  (was ${old.tally[k]} of them, now ${tally[k]})`);
      for (const k of gone) lines.push(`  GONE: ${k}`);
    }
  } else lines.push('Compared with the earlier run: no earlier run given (set WALK_BASELINE to its summary.json).');
  lines.push('==== END OF SUMMARY ====');
  for (const l of lines) note(l);
  fs.writeFileSync(`${OUT}/summary.txt`, lines.join('\n') + '\n');
  fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify({ script: SCRIPT, base: BASE, local: LOCAL, region: REGION || 'th', only: ONLY, when: new Date().toISOString(), ending, counts: count, regionState: seen.region, unwalked: seen.unwalked, deploy: seen.deploy, ran, keys, tally, stepOf, flags }, null, 1));
}

let browser;
const timer = setTimeout(() => { note(`WALK STOPPED: over the time limit of ${LIMIT_MIN} minutes`); writeSummary('STOPPED at the time limit'); process.exit(1); }, LIMIT_MIN * 60000);

(async () => {
  note(`WALK START ${new Date().toISOString()} script=${SCRIPT} base=${BASE} region=${REGION || 'th (default)'} part=${ONLY || '(all)'} checkout=${REPO || '(none)'}`);
  if (ASKED && ASKED !== ONLY) note(`Asked for "${ASKED}": steps build on the ones before them, so the whole "${ONLY}" part is walked.`);
  browser = await chromium.launch();
  // Pages nobody has written steps for yet.
  if (REPO) seen.unwalked = fs.readdirSync(path.join(REPO, 'public')).filter(f => f.endsWith('.html') && !COVERED.includes(f)).sort();

  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    const tag = String(w);
    const where = () => { try { const u = new URL(p.url()); return u.pathname + u.search; } catch { return p.url(); } };
    p.on('pageerror', e => { note(`[${tag}] SCRIPT ERROR ${where()}: ${e.message}`); flag('script-error', where(), tag, e.message.slice(0, 80), e.message.slice(0, 200)); });
    p.on('console', m => {
      if (m.type() !== 'error') return;
      note(`[${tag}] console.error ${where()}: ${m.text().slice(0, 200)}`);
      if (!/^Failed to load resource/.test(m.text())) flag('console-error', where(), tag, m.text().slice(0, 80), m.text().slice(0, 200)); // those are counted once, as requests, below
    });
    p.on('requestfailed', r => {
      const err = r.failure()?.errorText || '';
      let host = ''; try { host = new URL(r.url()).host; } catch {}
      note(`[${tag}] request failed: ${r.url().slice(0, 120)} ${err}`);
      if (PICTURE_HOSTS.includes(host) && /TUNNEL_CONNECTION_FAILED/.test(err)) count.pictureHost++;
      else if (/ERR_ABORTED/.test(err)) count.cutShort++;
      else flag('request-failed', host, tag, `${host} ${err}`, `${r.url().slice(0, 120)} ${err}`);
    });
    p.on('response', r => {
      if (r.status() < 400) return;
      const short = r.url().replace(BASE, '').slice(0, 140);
      const expected = EXPECTED_404.some(re => re.test(short)) && r.status() === 404;
      note(`[${tag}] HTTP ${r.status()} ${short}${expected ? '  (expected: the walk asked for something that does not exist)' : ''}`);
      const localCombos = LOCAL && r.status() === 502 && /^\/api\/combos/.test(short); // a local build in Claude's cloud cannot reach Commander Spellbook
      if (expected) count.expected404++; else if (localCombos) count.localCombos++; else flag('http', short, tag, `${r.status()} ${short}`);
    });
    // The 2026 look splits the deck results into tabs (Overview, Card by card, Brackets, Your deck...). Open the tab a step
    // needs first; a build without tabs has no .v26-bar and this does nothing.
    const openView = async (id) => { const t = await p.$(`.v26-bar a[data-view="${id}"]`); if (t) { await t.click(); await p.waitForTimeout(500); } };
    const shot = async (name, full = true) => { await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/${tag}-${name}.png`, fullPage: full }); count.pictures++; };
    const check = async (name) => {
      const r = await probe(p, w);
      const some = (a, f) => JSON.stringify(a.slice(0, 12).map(f)) + (a.length > 12 ? ` (+${a.length - 12} more)` : '');
      note(`[${tag}] ${name}: docWidth=${r.docWidth} spill=${some(r.spill, x => x.join(' '))} clipped=${some(r.clipped, x => x.join(': '))}${r.hiddenInBox.length ? ` hiddenInBox=${some(r.hiddenInBox, x => x.join(' '))}` : ''} smallTaps=${some(r.smallTaps, x => x.slice(0, 2).join(' '))}${r.wide.length ? ` textRunningOut=${some(r.wide, x => x.join(': '))}` : ''}`);
      // The amount of a "page wider" flag is how many px too wide it is, so a later run can tell when it got worse.
      if (r.docWidth > w + 1) flag('page-wider', name, tag, 'page', `the page is ${r.docWidth} px wide on a ${w} px screen${r.wide.length ? ` (text runs out of: ${[...new Set(r.wide.map(x => x[0]))].slice(0, 4).join(', ')})` : ''}`, r.docWidth - w);
      for (const [el, d] of r.spill) flag('spill', name, tag, el, `${el} ${d}`);
      for (const [el, d] of r.clipped) flag('clipped', name, tag, el, `${el}: "${d}"`);
      for (const [el, sw, cw] of r.hiddenInBox) flag('hidden-in-box', name, tag, el, `${el}: a table is wider than its box: ${sw - cw} px of ${sw} hidden off the side`, sw - cw);
      // A tap area is known by its element and its words, not its size, so a later run can tell one link from another.
      for (const [el, d, label] of r.smallTaps) flag('small-tap', name, tag, `${el} "${label}"`, `${el} ${d}`);
    };
    // A flow that reached its end, but ended in an error message or a number that does not add up.
    const wrong = (where, key, text) => { note(`[${tag}] WRONG RESULT ${where}: ${text}`); flag('wrong-result', where, tag, key, `${where}: ${text}`); };
    const isError = (sel) => p.$eval(sel, e => e.classList.contains('error')).catch(() => false);
    const failed = new Set();
    const NEEDS_SEARCH = ['index open rows', 'index compare', 'index cross', 'index combos', 'index keyboard row', 'index forge file'];
    const step = async (name, fn) => {
      if (ONLY && !name.split(' ')[0].startsWith(ONLY)) return;
      if (seen.region === 'missing' && name.startsWith('find')) return;
      now.step = `${tag}|${name}`;
      count.steps++;
      // These steps work on the search results. Without results each would only wait out its time limit.
      if (failed.has('index search') && NEEDS_SEARCH.includes(name)) { note(`[${tag}] STEP SKIPPED ${name}: the search before it did not finish`); flag('step-failed', name, tag, name, `${name}: not run, because the search before it did not finish`); now.step = ''; return; }
      seen.ran.add(now.step);
      try { await fn(); } catch (e) { const m = e.message.split('\n')[0]; failed.add(name); note(`[${tag}] STEP FAILED ${name}: ${m}`); flag('step-failed', name, tag, name, `${name}: ${m}`); }
      now.step = '';
    };

    // ---------- Is the live site the same as main? (once) ----------
    if (w === SIZES[0][0] && !ONLY) await step('deploy check', async () => {
      if (!REPO) { seen.deploy = 'not checked (no checkout found: set WALK_REPO)'; return; }
      const list = []; const pub = path.join(REPO, 'public');
      const walkDir = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const full = path.join(d, f.name); if (f.isDirectory()) walkDir(full); else if (/\.(html|js|css|webmanifest)$/.test(f.name)) list.push(path.relative(pub, full).split(path.sep).join('/')); } };
      walkDir(pub);
      await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
      const differ = [];
      for (const rel of list.sort()) {
        const live = await p.evaluate(async (u) => { try { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? await r.text() : 'HTTP ' + r.status; } catch (e) { return 'FETCH FAILED ' + e.message; } }, `${BASE}/${rel}`);
        const mine = fs.readFileSync(path.join(pub, rel), 'utf8');
        if (live.replace(/\r\n/g, '\n') !== mine.replace(/\r\n/g, '\n')) { differ.push(rel); flag('live-differs', rel, 'all', rel, /^(HTTP|FETCH FAILED)/.test(live) ? `${rel}: the live site answered "${live.slice(0, 60)}"` : `${rel}: the live copy is not the same as the checkout's`); }
      }
      seen.deploy = differ.length
        ? `DIFFERENT in ${differ.length} of ${list.length} files (${differ.join(', ')}). ${LOCAL ? 'This server is not running from the checkout: set WALK_REPO to the folder the server was started in' : 'Either the last deploy did not go out, or this checkout is not a clean copy of main'}`
        : `the same (${list.length} files). Server code (the api/ folder) cannot be compared this way`;
      note(`[${tag}] deploy check: ${seen.deploy}`);
    });

    // ---------- Deckbuilder ----------
    await step('index load', async () => {
      await p.goto(BASE + '/', { waitUntil: 'networkidle' });
      await shot('index-1-home'); await check('index home');
    });
    await step('index nav links before search', async () => {
      const nav = await p.$$eval('nav.links a', as => as.map(a => ({ t: a.textContent, vis: a.getBoundingClientRect().width > 0, target: !!document.querySelector(a.getAttribute('href')), targetVisible: !!document.querySelector(a.getAttribute('href'))?.getBoundingClientRect().height })));
      note(`[${tag}] index nav before search: ${JSON.stringify(nav)}`);
    });
    await step('index empty + bad search', async () => {
      await p.fill('#commander', 'zzzz not a commander');
      await p.click('#go');
      await p.waitForFunction(() => document.querySelector('#status').textContent && !document.querySelector('#go').disabled, null, { timeout: 30000 });
      note(`[${tag}] bad-name status: "${await p.textContent('#status')}"`);
      await shot('index-2-badname', false);
    });
    await step('index search', async () => {
      await p.fill('#commander', 'Dáin of the Ancient Halls');
      await p.selectOption('#bracket', 'upgraded');
      await p.click('#go');
      await p.waitForSelector('#results:not([hidden])', { timeout: 60000 });
      await p.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 60000 });
      note(`[${tag}] search status: "${await p.textContent('#status')}"`);
      if (await isError('#status')) wrong('index search', 'the search ended in an error', `the search for a normal commander ended in an error: "${(await p.textContent('#status')).slice(0, 120)}"`);
      await p.waitForTimeout(1200);
      await shot('index-3-results'); await check('index results');
      note(`[${tag}] edhrecNote: ${await p.textContent('#edhrecNote')}`);
      note(`[${tag}] table: ${(await p.$$eval('#table tbody tr', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ').trim()))).join(' | ')}`);
      note(`[${tag}] mbar: hidden=${await p.$eval('#mbar', e => e.hidden)} display=${await p.$eval('#mbar', e => getComputedStyle(e).display)} "${await p.textContent('#mbar')}"`);
    });
    await step('index open rows', async () => {
      await openView('table');
      for (const k of ['Land', 'Removal', 'Game Changers']) await p.click(`#table tr.cat[data-key="${k}"]`);
      await shot('index-4-rows-open'); await check('index rows open');
    });
    await step('index compare', async () => {
      await openView('yours');
      await p.fill('#mydeck', DECK);
      await p.click('#compare');
      await p.waitForFunction(() => /Compared|Not found|failed|Could not/i.test(document.querySelector('#compareStatus').textContent), null, { timeout: 60000 });
      const cs = await p.textContent('#compareStatus');
      note(`[${tag}] compare (the paste holds 1 commander, 47 deck cards, 1 sideboard card) status: "${cs}"`);
      const cn = (cs.match(/Compared (\d+)/) || [])[1];
      if (!cn || await isError('#compareStatus')) wrong('index compare', 'compare ended in an error', `compare did not give a count: "${cs.slice(0, 120)}"`);
      else if (cn !== '47') wrong('index compare', 'compare counted the wrong number of cards', `compare says ${cn} cards; the paste has 47 in the deck (plus 1 sideboard card and the commander)`);
      else if (/Not found/i.test(cs)) wrong('index compare', 'compare could not find a real card', `compare could not find a card that exists: "${cs.slice(0, 120)}"`);
      await p.waitForTimeout(800);
      await shot('index-5-compared'); await check('index compared');
      note(`[${tag}] table after compare: ${(await p.$$eval('#table tbody tr', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ').trim()))).join(' | ')}`);
      note(`[${tag}] bracketNote: ${(await p.textContent('#bracketNote')).replace(/\s+/g, ' ')}`);
    });
    await step('index cross', async () => {
      await openView('brackets');
      // the Brackets tab runs the comparison by itself; its button must still show, so a person can run it again
      if (await p.$eval('#crossGo', e => !!(e.offsetWidth || e.offsetHeight)).catch(() => false)) await p.click('#crossGo');
      else wrong('index cross', 'the bracket button is gone', 'the "compare across brackets" button is hidden once the Brackets page has run it, so it cannot be run again');
      await p.waitForFunction(() => document.querySelector('table.cross') || document.querySelector('#crossStatus.error'), null, { timeout: 90000 });
      note(`[${tag}] cross status: "${await p.textContent('#crossStatus')}"`);
      if (await isError('#crossStatus')) wrong('index cross', 'the bracket comparison ended in an error', `the comparison across brackets ended in an error: "${(await p.textContent('#crossStatus')).slice(0, 120)}"`);
      await p.waitForTimeout(500);
      await p.$eval('#across', e => e.scrollIntoView());
      await shot('index-6-cross'); await check('index cross');
      note(`[${tag}] cross scrollbox: ${JSON.stringify(await p.$eval('#cross .scroll', e => ({ sw: e.scrollWidth, cw: e.clientWidth })))}`);
    });
    await step('index combos', async () => {
      await openView('yours');
      await p.click('#combosGo');
      await p.waitForFunction(() => document.querySelector('#combosStatus').textContent && !document.querySelector('#combosGo').disabled, null, { timeout: 60000 });
      note(`[${tag}] combos status: "${await p.textContent('#combosStatus')}"`);
      // A local build in Claude's cloud cannot reach the combo service: that is counted apart, not as a fault.
      if (await isError('#combosStatus') && !LOCAL) wrong('index combos', 'the combo finder ended in an error', `the combo finder ended in an error: "${(await p.textContent('#combosStatus')).slice(0, 120)}"`);
      await p.waitForTimeout(2500);
      await shot('index-7-combos'); await check('index combos');
      const imgs = await p.$$eval('#combos img', is => ({ n: is.length, broken: is.filter(i => i.complete && !i.naturalWidth).length, empty: is.filter(i => !i.getAttribute('src')).length }));
      note(`[${tag}] combo images: ${JSON.stringify(imgs)}`);
    });
    await step('index keyboard row', async () => {
      await openView('table');
      const has = await p.$('#table tr.cat .rowbtn');
      if (!has) { note(`[${tag}] keyboard row: no row button on this build (rows are click-only)`); return; }
      const before = await p.$eval('#table tr.cat[data-key="Tutors"] .rowbtn', b => b.getAttribute('aria-expanded'));
      await p.focus('#table tr.cat[data-key="Tutors"] .rowbtn'); await p.keyboard.press('Space');
      const after = await p.evaluate(() => ({ expanded: document.querySelector('#table tr.cat[data-key="Tutors"] .rowbtn').getAttribute('aria-expanded'), focusOn: document.activeElement?.closest('tr')?.dataset.key, listShown: !!document.querySelector('#table tr.cat[data-key="Tutors"] + tr.cards') }));
      note(`[${tag}] keyboard row (Tutors, Space key): before=${before} after=${JSON.stringify(after)}`);
    });
    await step('index forge file', async () => {
      await openView('yours');
      await p.fill('#mydeck', FORGE);
      await p.click('#compare');
      await p.waitForFunction(() => /Compared|Not found|failed|Could not/i.test(document.querySelector('#compareStatus').textContent) && !document.querySelector('#compare').disabled, null, { timeout: 90000 });
      const fs2 = await p.textContent('#compareStatus');
      note(`[${tag}] forge file (the paste holds 1 commander, 39 deck cards, 2 sideboard cards) compare status: "${fs2}"`);
      const fn = (fs2.match(/Compared (\d+)/) || [])[1];
      if (!fn || await isError('#compareStatus')) wrong('index forge file', 'compare ended in an error', `compare of a Forge file did not give a count: "${fs2.slice(0, 120)}"`);
      else if (fn !== '39' || /Not found/i.test(fs2)) wrong('index forge file', 'a Forge file was read wrongly', `compare of a Forge file says "${fs2.slice(0, 100)}"; the file has 39 cards in the deck (plus 2 sideboard cards and the commander)`);
      note(`[${tag}] forge file totals row: ${(await p.$$eval('#table tbody tr', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ').trim()).filter(t => /^Cards|^Unknown/.test(t)))).join(' | ')}`);
      await openView('table');
      await p.$eval('#table', e => e.scrollIntoView());
      await shot('index-8-forge', false);
    });
    for (const [label, name] of [['minsc', 'Minsc & Boo, Timeless Heroes'], ['partners', 'Tymna the Weaver + Thrasios, Triton Hero']]) {
      await step('index ' + label, async () => {
        await openView('yours');
        await p.fill('#mydeck', '');
        await p.fill('#commander', name);
        await p.selectOption('#bracket', '');
        await p.click('#go');
        await p.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 90000 });
        await p.waitForTimeout(800);
        note(`[${tag}] search "${name}": status="${await p.textContent('#status')}" error=${await p.$eval('#status', e => e.classList.contains('error'))} heading="${(await p.$eval('#cmdr', e => e.innerText).catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}" totals="${(await p.$$eval('#table tbody tr', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ').trim()).filter(t => /^Cards|^Creatures/.test(t)))).join(' | ')}"`);
        if (await isError('#status')) wrong('index ' + label, 'the search ended in an error', `the search for "${name}" ended in an error: "${(await p.textContent('#status')).slice(0, 120)}"`);
        await p.$eval('#cmdr', e => e.scrollIntoView()).catch(() => {});
        await shot('index-9-' + label, false);
      });
    }
    await step('index reload restores last', async () => {
      await p.reload({ waitUntil: 'networkidle' });
      note(`[${tag}] after reload: commander="${await p.inputValue('#commander')}" bracket="${await p.inputValue('#bracket')}" resultsHidden=${await p.$eval('#results', e => e.hidden)} mydeck.len=${(await p.inputValue('#mydeck')).length}`);
    });

    // ---------- Card finder ----------
    await step('find load', async () => {
      await p.goto(BASE + '/find.html' + RQ, { waitUntil: 'networkidle' });
      const region = await p.evaluate(() => document.body.dataset.region || '');
      if (REGION && REGION !== 'th') seen.region = region === REGION ? 'present' : 'missing';
      note(`[${tag}] find region: body=${region || '(none)'} pressed=${await p.$$eval('.rswitch button[value="th"], .rswitch button[value="au"]', bs => bs.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent).join(','))} tabs=${await p.$$eval('.ftabs a', as => as.map(a => a.getAttribute('href')).join(' '))} lede="${(await p.$eval('.lede', e => e.innerText)).slice(0, 200)}"`);
      if (seen.region === 'missing') {
        // Asked for a region this build does not have. Say so, and do not walk Thailand a second time under another name.
        note(`[${tag}] REGION NOT ON THIS BUILD: asked for "${REGION}", but the card finder here has no such region. The finder steps are skipped.`);
        return;
      }
      await shot('find-1-home'); await check('find home');
    });
    await step('find bad', async () => {
      await p.fill('#card', 'qqqqzzzz');
      await p.click('#go');
      await p.waitForFunction(() => !document.querySelector('#go').disabled && document.querySelector('#status').textContent, null, { timeout: 60000 });
      note(`[${tag}] find bad status: "${await p.textContent('#status')}"`);
    });
    await step('find search', async () => {
      await p.fill('#card', 'Sol Ring');
      await p.click('#go');
      await p.waitForSelector('#results:not([hidden]) .store', { timeout: 90000 });
      await p.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 90000 });
      note(`[${tag}] find status: "${await p.textContent('#status')}" url=${p.url().replace(BASE, '')}`);
      await p.waitForTimeout(1500);
      await shot('find-2-results'); await check('find results');
      note(`[${tag}] find stores: ${(await p.$$eval('.store', ss => ss.map(s => s.querySelector('h3').innerText.replace(/\s+/g, ' ') + ' => ' + (s.querySelector('.tag')?.innerText || '(no tag)') + ' rows=' + s.querySelectorAll('.listings li').length))).join(' | ')}`);
      if (await isError('#status')) wrong('find search', 'the card search ended in an error', `the search for Sol Ring ended in an error: "${(await p.textContent('#status')).slice(0, 120)}"`);
      const stores = await p.$$eval('.store', ss => ss.map(s => ({ name: (s.querySelector('h3')?.innerText || '').split('·')[0].replace(/\s+/g, ' ').trim(), bad: !!s.querySelector('.tag.err'), inStock: !!s.querySelector('.tag.in') })));
      for (const s of stores.filter(s => s.bad)) wrong('find search', `store could not be checked: ${s.name}`, `"${s.name}" could not be checked (one slow day is not a fault; the same store two runs in a row is)`);
      // Sol Ring is the most printed card in the format. No store at all having it means the store readers are broken, not that it sold out.
      if (stores.length && !stores.some(s => s.inStock)) wrong('find search', 'no store has Sol Ring', `none of the ${stores.length} stores shows Sol Ring in stock: the store readers have probably stopped working`);
      note(`[${tag}] find online: ${(await p.textContent('#onlineList')).replace(/\s+/g, ' ').slice(0, 400)}`);
    });
    await step('find switch region', async () => {
      const other = (await p.evaluate(() => document.body.dataset.region)) === 'au' ? 'th' : 'au';
      if (!(await p.$('.rswitch button'))) { note(`[${tag}] no region switch on this build`); return; }
      await p.click(`.rswitch button[value="${other}"]`);
      await p.waitForTimeout(500);
      await p.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 90000 });
      await p.waitForTimeout(1200);
      note(`[${tag}] after switch to ${other}: status="${await p.textContent('#status')}" url=${p.url().replace(BASE, '')} stores=${(await p.$$eval('.store h3', hs => hs.map(h => h.innerText.replace(/\s+/g, ' ')))).join(' | ')}`);
      await shot('find-2b-switched'); await check('find switched');
      await p.click(`.rswitch button[value="${other === 'au' ? 'th' : 'au'}"]`);
      await p.waitForTimeout(500);
      await p.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 90000 });
    });
    await step('find dfc + accents', async () => {
      await p.goto(BASE + '/find.html?card=' + encodeURIComponent('Valakut Awakening') + RA, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => !document.querySelector('#go').disabled && document.querySelector('#status').textContent && !/Checking/.test(document.querySelector('#status').textContent), null, { timeout: 90000 });
      if (await isError('#status')) wrong('find dfc', 'the card search ended in an error', `the search for a two-faced card ended in an error: "${(await p.textContent('#status')).slice(0, 120)}"`);
      note(`[${tag}] find DFC status: "${await p.textContent('#status')}" head="${(await p.textContent('#cardHead')).replace(/\s+/g, ' ').trim()}" url=${p.url().replace(BASE, '')}`);
      await shot('find-3-dfc'); await check('find dfc');
    });

    for (const pg of ['find-sealed', 'find-deals']) {
      await step(pg, async () => {
        await p.goto(`${BASE}/${pg}.html${RQ}`, { waitUntil: 'domcontentloaded' });
        await p.waitForFunction(() => document.querySelector('#offers .card') || document.querySelector('#status.error'), null, { timeout: 120000 });
        note(`[${tag}] ${pg} status: "${await p.textContent('#status')}" more="${await p.$eval('#more', e => e.hidden ? '' : e.textContent)}"`);
        if (await isError('#status')) wrong(pg, 'the page ended in an error', `the page ended in an error: "${(await p.textContent('#status')).slice(0, 120)}"`);
        await p.screenshot({ path: `${OUT}/${tag}-${pg}-1-top.png` }); count.pictures++;
        await shot(`${pg}-1`); await check(pg);
        await p.fill('#q', 'final fantasy');
        await p.waitForTimeout(500);
        note(`[${tag}] ${pg} q=final fantasy: "${await p.textContent('#status')}"`);
        await p.fill('#q', '');
        await p.selectOption('#kind', 'commander');
        await p.waitForTimeout(400);
        note(`[${tag}] ${pg} kind=commander: "${await p.textContent('#status')}" first="${(await p.$eval('#offers', e => e.innerText)).replace(/\s+/g, ' ').slice(0, 260)}"`);
        if (pg === 'find-sealed') { await p.selectOption('#kind', ''); await p.selectOption('#sort', 'discount'); await p.waitForTimeout(300); note(`[${tag}] sealed sort=discount first: "${(await p.$eval('#offers li', e => e.innerText)).replace(/\s+/g, ' ')}"`); }
        await p.click('#storeInfo summary');
        note(`[${tag}] ${pg} stores: ${(await p.$eval('#storeList', e => e.innerText)).replace(/\s+/g, ' ')}`);
        const rows = await p.$$eval('#storeList li', ls => ls.map(l => ({ name: (l.querySelector('a, strong, b')?.innerText || l.innerText || '').split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 40), last: (l.querySelector('.price small')?.innerText || '').trim() })));
        // A store the finder lists as link-only ("Blocks checks · tap to browse") is never checked on purpose: not a fault.
        for (const r of rows.filter(r => r.last && !/in stock/i.test(r.last) && !/blocks checks/i.test(r.last))) wrong(pg, `store could not be checked: ${r.name}`, `"${r.name}" could not be checked: "${r.last.slice(0, 60)}" (one slow day is not a fault; the same store two runs in a row is)`);
        await p.screenshot({ path: `${OUT}/${tag}-${pg}-2-filtered.png` }); count.pictures++;
      });
    }

    // Deals page, Singles view: the first visit after the 6-hour refresh checks 100 cards at every store. The page itself
    // says a fresh check takes about 8 minutes in Thailand and 13 in Brisbane, so wait a little longer than that
    // (13 Dec 2026: two Brisbane walks stopped at the old 7-minute wait while the page was still working).
    await step('find-deals singles', async () => {
      await p.goto(`${BASE}/find-deals.html?what=singles${RA}`, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => /deals? among|Could not/.test(document.querySelector('#status').textContent), null, { timeout: (REGION === 'au' ? 16 : 11) * 60000 });
      note(`[${tag}] find-deals singles status: "${await p.textContent('#status')}"`);
      if (await isError('#status')) wrong('find-deals singles', 'the page ended in an error', `the Singles view ended in an error: "${(await p.textContent('#status')).slice(0, 120)}"`);
      if (/couldn't be checked/.test(await p.textContent('#status'))) wrong('find-deals singles', 'some cards could not be checked', `"${(await p.textContent('#status')).slice(0, 200)}" (one slow day is not a fault; two runs in a row is)`);
      await shot('find-deals-singles-1'); await check('find-deals singles');
      await p.click('#storeInfo summary');
      const stores = (await p.$eval('#storeList', e => e.innerText)).replace(/\s+/g, ' ');
      note(`[${tag}] find-deals singles stores: ${stores}`);
      if (/Couldn't check(?! \d)/.test(stores)) wrong('find-deals singles', 'a store could not be checked at all', `a store could not be checked for any card: ${stores.slice(0, 200)}`);
    });

    // ---------- Game tracker ----------
    await step('tracker', async () => {
      await p.goto(BASE + '/tracker.html', { waitUntil: 'networkidle' });
      await p.evaluate(() => localStorage.clear());
      await p.reload({ waitUntil: 'networkidle' });
      await shot('tracker-1-setup'); await check('tracker setup');
      await p.locator('#seats .nm').nth(0).fill('Player One');
      await p.locator('#seats .cm').nth(0).fill('Dáin of the Ancient Halls');
      await p.locator('#seats .addp').nth(1).click();
      await p.locator('#seats .seat').nth(1).locator('.nm').fill('A player with a very long name');
      await p.locator('#seats .seat').nth(1).locator('.cm').nth(0).fill('Tymna the Weaver');
      await p.locator('#seats .seat').nth(1).locator('.cm2').fill('Thrasios, Triton Hero');
      await shot('tracker-2-setup-filled');
      await p.click('#start');
      await p.waitForSelector('.panel');
      await shot('tracker-3-table', false); await check('tracker table');
      note(`[${tag}] tracker table scrolls=${await p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1)} panels=${JSON.stringify(await p.$$eval('.panel', ps => ps.map(e => { const r = e.getBoundingClientRect(); const n = e.querySelector('.num').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), 'num', Math.round(n.width), Math.round(n.height)]; })))}`);
      // The life totals are white on the player's colour. A page-wide rule once wiped that colour (20 Dec 2026), leaving
      // white numbers on the pale page: a panel with no fill of its own is a wrong result a player meets at once.
      const unfilled = await p.$$eval('.panel', ps => ps.map((e, i) => { const cs = getComputedStyle(e); return cs.backgroundImage !== 'none' || !/^(transparent|rgba\(\d+, \d+, \d+, 0\))$/.test(cs.backgroundColor) ? null : `player ${i + 1}`; }).filter(Boolean));
      if (unfilled.length) wrong('tracker table', 'life totals cannot be read', `the player panels have no colour of their own (${unfilled.join(', ')}), so the white life totals sit on the pale page`);
      // taps
      const minus = p.locator('.panel[data-pi="0"] [data-act="minus"]');
      for (let i = 0; i < 5; i++) await minus.dispatchEvent('pointerdown'), await minus.dispatchEvent('pointerup');
      const life0 = (await p.textContent('.panel[data-pi="0"] .num')).trim();
      note(`[${tag}] tracker after 5 minus: ${life0}`);
      if (life0 !== '35') wrong('tracker', 'life after 5 taps on minus', `after 5 taps on minus a player's life shows ${life0}, not 35`);
      await p.locator('.panel[data-pi="1"] .badges').click();
      await p.waitForSelector('#sheet:not([hidden]) .step');
      await p.waitForTimeout(300);
      await shot('tracker-4-sheet', false); await check('tracker sheet');
      const plus = p.locator('#sheetBody [data-step][data-d="1"]').first();
      // The rule of the game: 21 damage from one commander puts a player out. 20 must not.
      const p1 = async () => ({ out: await p.$eval('.panel[data-pi="1"]', e => e.classList.contains('out')), life: (await p.textContent('.panel[data-pi="1"] .num')).trim() });
      for (let i = 0; i < 20; i++) await plus.click();
      const at20 = await p1();
      note(`[${tag}] tracker p1 after 20 cmd: out=${at20.out} life=${at20.life}`);
      if (at20.out) wrong('tracker', 'out before 21 commander damage', 'a player was marked out after only 20 commander damage (the rule is 21)');
      if (at20.life !== '20') wrong('tracker', 'life after 20 commander damage', `after 20 commander damage a player's life shows ${at20.life}, not 20`);
      await plus.click();
      note(`[${tag}] tracker sheet after 21 cmd: ${(await p.textContent('#sheetBody')).replace(/\s+/g, ' ').slice(0, 200)}`);
      await p.click('#sheetClose');
      await shot('tracker-5-out', false);
      const at21 = await p1();
      note(`[${tag}] tracker p1: out=${at21.out} life=${at21.life} mark="${await p.textContent('.panel[data-pi="1"] .outmark')}"`);
      if (!at21.out) wrong('tracker', 'not out at 21 commander damage', 'a player was NOT marked out after 21 commander damage');
      await p.click('#undoBtn');
      const undone = await p1();
      note(`[${tag}] tracker after undo: p1 life=${undone.life} out=${undone.out}`);
      if (undone.life === at21.life) wrong('tracker', 'undo changed nothing', `Undo did not change the life total (still ${undone.life})`);
      await p.click('#menuBtn'); await p.waitForTimeout(300);
      await shot('tracker-6-menu', false); await check('tracker menu');
      await p.click('#endBtn'); await p.waitForTimeout(300);
      await shot('tracker-7-end', false); await check('tracker end');
      await p.locator('[data-w="0"]').click();
      await p.locator('[data-h="Combat"]').click();
      await p.click('#saveGame');
      await p.waitForSelector('#historyView:not([hidden]) .game-row');
      await shot('tracker-8-log'); await check('tracker log');
      const logText = (await p.textContent('#historyView')).replace(/\s+/g, ' ');
      note(`[${tag}] tracker log: ${logText.slice(0, 500)}`);
      if (!/Player One won/.test(logText)) wrong('tracker', 'saved game missing from the log', 'the game log does not show the game that was just saved ("Player One won")');
      await p.click('[data-go="back"]');
      note(`[${tag}] tracker back from log -> setup visible=${await p.$eval('#setupView', e => !e.hidden)}`);
    });
    await step('tracker 6 players', async () => {
      await p.click('#countSeg [data-v="6"]');
      await p.click('#start');
      await p.waitForSelector('.panel');
      await shot('tracker-9-six', false); await check('tracker six');
      note(`[${tag}] six panels=${JSON.stringify(await p.$$eval('.panel', ps => ps.map(e => { const r = e.getBoundingClientRect(); const who = e.querySelector('.who'); return [Math.round(r.width), Math.round(r.height), who.scrollWidth > who.clientWidth ? 'whoClip' : '']; })))}`);
    });

    // ---------- The not-found page ----------
    await step('404', async () => {
      const r = await p.goto(BASE + '/nope.html');
      note(`[${tag}] 404 page status=${r.status()} body="${(await p.textContent('body')).replace(/\s+/g, ' ').slice(0, 120)}"`);
    });

    // ---------- The wishlist: add a card, see what the stores have, remove it, undo ----------
    await step('wishlist', async () => {
      await p.goto(`${BASE}/wishlist.html`, { waitUntil: 'networkidle' });
      await p.evaluate(() => localStorage.clear());
      await p.reload({ waitUntil: 'networkidle' });
      await shot('wishlist-1-empty'); await check('wishlist empty');
      const emptyShown = await p.$eval('#wishEmpty', e => !e.hidden).catch(() => false);
      note(`[${tag}] wishlist empty: note shown=${emptyShown} rows=${await p.locator('#wishList li.wrow').count()}`);
      if (!emptyShown) wrong('wishlist', 'empty wishlist with no note', 'an empty wishlist shows no "nothing here yet" note');
      await p.fill('#wishInput', 'Sol Ring');
      await p.click('#wishAddGo');
      const row = p.locator('#wishList li.wrow').first();
      await row.waitFor({ timeout: 15000 });
      // The stores are asked live: wait until the row stops saying "Checking the stores".
      await p.waitForFunction(() => { const r = document.querySelector('#wishList li.wrow'); return r && r.dataset.state !== 'loading'; }, null, { timeout: 60000 });
      await shot('wishlist-2-added'); await check('wishlist added');
      const got = await row.evaluate(r => ({ card: r.dataset.card, state: r.dataset.state, copies: r.querySelectorAll('.wcopy').length, none: !!r.querySelector('.wnone'), price: (r.querySelector('.wcopy .wprice') || {}).textContent || '', error: (r.querySelector('.status.error') || {}).textContent || '' }));
      note(`[${tag}] wishlist after adding Sol Ring: ${JSON.stringify(got)} status="${(await p.textContent('#wishStatus')).trim()}"`);
      if (got.state === 'error') wrong('wishlist', 'wishlist lookup ended in an error', `the wishlist row for Sol Ring ended in an error: "${got.error.trim().slice(0, 120)}"`);
      else if (!got.copies && !got.none) wrong('wishlist', 'wishlist row with no answer', 'the wishlist row for Sol Ring finished but shows neither a copy nor "not in stock"');
      else if (got.copies && !/\d/.test(got.price)) wrong('wishlist', 'wishlist copy with no price', `the cheapest copy of Sol Ring shows no price ("${got.price.trim()}")`);
      await row.locator('.wremove').click();
      await p.waitForSelector('#wishUndo:not([hidden])', { timeout: 5000 });
      const afterRemove = await p.locator('#wishList li.wrow').count();
      note(`[${tag}] wishlist after Remove: rows=${afterRemove} undo="${(await p.textContent('#wishUndo')).replace(/\s+/g, ' ').trim()}"`);
      if (afterRemove) wrong('wishlist', 'remove left the card', `after Remove the wishlist still shows ${afterRemove} row(s)`);
      await p.click('#wishUndo button');
      await p.waitForTimeout(500);
      const afterUndo = await p.locator('#wishList li.wrow').count();
      note(`[${tag}] wishlist after Undo: rows=${afterUndo}`);
      if (afterUndo !== 1) wrong('wishlist', 'undo did not bring the card back', `after Undo the wishlist shows ${afterUndo} rows, not 1`);
      await p.evaluate(() => localStorage.clear());
    });

    // ---------- Reading pages (the guide and the Dáin pages) ----------
    for (const file of READING) {
      await step('page ' + file, async () => {
        await p.goto(`${BASE}/${file}`, { waitUntil: 'networkidle' });
        await shot('page-' + file.replace(/\.html$/, '')); await check('page ' + file);
        const h1 = (await p.textContent('h1').catch(() => '') || '').trim();
        if (!h1) wrong(file, 'page with no heading', `${file} opened with no main heading`);
        // Links do not change with the screen size: follow them once, at the first size.
        if (w !== SIZES[0][0]) return;
        const links = await p.$$eval('a[href]', (as, base) => {
          const here = location.pathname;
          const inPage = [], pages = [];
          for (const a of as) {
            const raw = a.getAttribute('href') || '';
            let u; try { u = new URL(a.href); } catch { continue; }
            if (raw.startsWith('#')) { if (raw.length > 1) inPage.push([raw, !!document.getElementById(decodeURIComponent(raw.slice(1)))]); continue; }
            if (u.origin !== new URL(base).origin && u.origin !== location.origin) continue;
            if (u.pathname === here && u.hash) { inPage.push([u.hash, !!document.getElementById(decodeURIComponent(u.hash.slice(1)))]); continue; }
            pages.push(u.pathname + u.search);
          }
          return { inPage, pages: [...new Set(pages)] };
        }, BASE);
        const broken = [];
        for (const [hash, ok] of links.inPage) if (!ok) broken.push(`${hash} (no such part on the page)`);
        for (const href of links.pages) { // every one (each is a plain page request, so this stays quick)
          const r = await p.request.get(BASE + href, { failOnStatusCode: false, timeout: 20000 }).catch(e => ({ status: () => 'no answer: ' + e.message.split('\n')[0] }));
          if (!(typeof r.status() === 'number' && r.status() < 400)) broken.push(`${href} (${r.status()})`);
        }
        note(`[${tag}] ${file}: heading="${h1.slice(0, 80)}" links to parts of the page=${links.inPage.length} links to this site=${links.pages.length} (all opened) broken=${broken.length}${broken.length ? ': ' + broken.slice(0, 6).join(', ') : ''}`);
        for (const b of broken) wrong(file, `broken link ${b}`, `the link ${b} on ${file} does not open`);
      });
    }

    // ---------- Pages nobody has written steps for yet: a plain visit, so they are at least seen ----------
    for (const file of seen.unwalked) {
      await step('page ' + file, async () => {
        await p.goto(`${BASE}/${file}`, { waitUntil: 'networkidle' });
        await shot('page-' + file.replace(/\.html$/, '')); await check('page ' + file);
        if (w === SIZES[0][0]) flag('page-without-steps', file, 'all', file, `${file} is in public/ but the walk has no steps for it: it only got a plain visit`);
      });
    }
    await ctx.close();
  }
  note('WALK DONE');
  return 'Finished';
})().then(async (ending) => {
  clearTimeout(timer);
  writeSummary(ending);
  if (browser) await browser.close();
}).catch(async (e) => {
  clearTimeout(timer);
  note(`WALK CRASHED: ${e.message.split('\n')[0]}`);
  writeSummary('CRASHED before the end');
  if (browser) await browser.close().catch(() => {});
  process.exit(1);
});
