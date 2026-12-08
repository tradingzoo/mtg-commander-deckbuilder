// Contrast and no-pink check for every colour blend x brightness x strength (plus "Match my commander" for every
// mana colour pair). Mirrors style.css's colour recipe: --bg, --surface, --card, --ink, --muted mixed in oklab.
// Run: node tools/contrast_check.mjs   (exit 1 on any failure)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = { window: {} };
vm.runInNewContext(readFileSync(new URL('../public/js/theme.js', import.meta.url), 'utf8'), ctx);
const L = ctx.window.CDBLook;
const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
function oklab([r, g, b]) {
  [r, g, b] = [r, g, b].map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab([L_, a, b]) {
  const l = (L_ + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L_ - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L_ - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => Math.max(0, Math.min(255, toSrgb(Math.max(0, Math.min(1, v))))));
}
const mix = (a, b, pa) => { const A = oklab(a), B = oklab(b); return fromOklab(A.map((x, i) => x * pa + B[i] * (1 - pa))); };
const rgb = L.rgb, ratio = L.ratio, over = (fg, a, bg) => fg.map((v, i) => v * a + bg[i] * (1 - a));
let fails = 0, checks = 0;
// Every colour option with every background (Ryan: "just make sure all colour style options are all going to match and work
// together"): each named blend and your own colours are tuned to each photo palette (L.tune), plus "Match the photo" itself,
// plus "Match my commander" for every mana pair (not tuned), all x 3 brightness x 3 strength.
const presets = [];
const C = ['W', 'U', 'B', 'R', 'G'];
const own = [['#1f5d99', '#e2a33a', '#f2eee4'], ['#7a1fd0', '#ff4fa8', '#fbe8f2'], ['#222222', '#dddddd', '#ffffff']];   // incl. a purple/pink pick
for (const bg of Object.keys(L.PHOTO).filter(k => L.DARK_BG.indexOf(k) < 0)) {
  const pal = L.photoPal(bg), where = bg || 'island';
  presets.push([`Match the photo (${where})`, pal[0], pal[2], pal[1]]);
  for (const b of L.BLENDS) { const t = L.tune([b[3], b[4], b[5]], pal); presets.push([`${b[1]} on ${where}`, ...t]); }
  own.forEach((o, i) => { const t = L.tune([L.hexOf(L.unpink(rgb(o[0]))), L.hexOf(L.unpink(rgb(o[1]))), L.hexOf(L.unpink(rgb(o[2])))], pal); presets.push([`Your blend ${i + 1} on ${where}`, ...t]); });
}
presets.push(['Gold (commander, before a search)', ...L.GOLD]);
for (let i = 0; i < 5; i++) for (let j = i; j < 5; j++) {
  const m = L.manaPair(i === j ? [C[i]] : [C[i], C[j]]);
  presets.push([`Match ${C[i]}${i === j ? '' : C[j]}`, m.P, m.A, m.T]);
}
for (const [name, p, a, t] of presets) for (const br of ['soft', '', 'bright']) for (const st of ['gentle', '', 'vivid']) {
  const d = L.derive(p, a, t, br, st), v = k => rgb(d[k]);
  const bg = mix(v('--t1'), mix(v('--t2'), rgb('#fbfbf9'), .26), .34);
  const surface = mix(v('--t2'), rgb('#f4f4f1'), .55);
  const card = mix(v('--t1'), rgb('#fffffe'), .08);
  const glass = over([255, 255, 255], .68, bg);
  const ink = mix(v('--brand'), rgb('#14171b'), .14), muted = mix(v('--brand'), rgb('#4a4f57'), .16);
  const tests = [
    ['body text', ink, [bg, surface, card, glass]], ['muted text', muted, [bg, surface, card, glass]],
    ['accent text', v('--accent-text'), [bg, surface, card, glass]], ['brand words', v('--brand'), [bg, surface, card, glass]],
    ['button ink on accent', rgb(d['--accent-ink']), [v('--accent')]], ['white on brand (tracker + and -, log badge, pressed chips)', rgb(d['--on-brand']), [v('--brand')]]
  ];
  for (const [what, fg, bgs] of tests) for (const b of bgs) {
    checks++; const r = ratio(fg, b);
    if (r < 4.5) { fails++; console.log(`FAIL ${name} [${br || 'normal'}/${st || 'normal'}] ${what}: ${r.toFixed(2)}:1`); }
  }
  for (const k of ['--brand', '--brand-2', '--accent', '--accent-text', '--c1', '--c2', '--t1', '--t2']) {
    checks++; if (L.pinkish(v(k))) { fails++; console.log(`PINK ${name} [${br}/${st}] ${k} ${d[k]}`); }
  }
  for (const [k, c] of [['bg', bg], ['surface', surface]]) { checks++; if (L.pinkish(c)) { fails++; console.log(`PINK ${name} ${k}`); } }
}
// Mythic (dark) backgrounds: smoky glass rgb(13 17 23 / .72) over the graded photo's brightest pixels (capped at 62% when graded),
// light words; every blend and "Match the photo" tuned to each Mythic palette, x brightness x strength.
let dchecks = 0, dfails = 0, dcount = 0;
const grey = Math.round(0.62 * 255), glassD = over([13, 17, 23], .72, [grey, grey, grey]), glassD2 = over([17, 21, 28], .84, [grey, grey, grey]);
for (const bg of [...new Set([...L.DARK_BG, ...Object.values(L.MTG_DARKEST).map(k => 'mtg-' + k)])]) {
  const pal = L.photoPal(bg), opts = [[`Match the photo (${bg})`, pal[0], pal[2], pal[1]]];
  for (const b of L.BLENDS) opts.push([`${b[1]} on ${bg}`, ...L.tune([b[3], b[4], b[5]], pal)]);
  for (const [name, p, a, t] of opts) for (const br of ['soft', '', 'bright']) for (const st of ['gentle', '', 'vivid']) {
    dcount++;
    const d = L.derive(p, a, t, br, st), acc = rgb(d['--accent']);
    const tests = [['body text', rgb('#eef2f5')], ['muted text', rgb('#cfd7de')], ['accent text', mix(acc, [255, 255, 255], .52)], ['brand words', mix(acc, rgb('#e8edf1'), .30)]];
    for (const [what, fg] of tests) for (const b of [glassD, glassD2]) { dchecks++; const r = ratio(fg, b); if (r < 4.5) { dfails++; console.log(`FAIL dark ${name} [${br || 'normal'}/${st || 'normal'}] ${what}: ${r.toFixed(2)}:1`); } }
    dchecks++; if (ratio(rgb(d['--accent-ink']), acc) < 4.5) { dfails++; console.log(`FAIL dark ${name} button ink (buttons, tracker + and -, log badge, pressed chips)`); }
    for (const k of ['--accent', '--c2', '--t1', '--t2']) { dchecks++; if (L.pinkish(rgb(d[k]))) { dfails++; console.log(`PINK dark ${name} ${k} ${d[k]}`); } }
  }
}
console.log(`Dark glass (Mythic, dark Magic lands, My commander's lands): ${dcount} colour options x brightness x strength: ${dchecks} checks, ${dfails} failures`);
fails += dfails; checks += dchecks;
console.log(`${presets.length} colour options (every blend and your own colours tuned to each of ${Object.keys(L.PHOTO).filter(k => L.DARK_BG.indexOf(k) < 0).length} light-glass palettes, Match the photo, Match my commander) x 3 brightness x 3 strength: ${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
