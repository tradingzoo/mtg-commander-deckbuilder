/* Commander Deckbuilder: the look picker (NEW file, 5 Dec 2026; needs adding to SHELL in sw.js by the code side).
   Built from a copy of Studio Hull's customiser.js (client_maker/starters/customiser.js, never edited): its blend format
   [id, name, a few words, main colour, highlight colour, page tone], its contrast maths (lum, ratio, inkOf, mix, hsl, adjust)
   and its "safe colours" idea, restyled for this app and its game.
   What it does, and nothing else:
   - reads the saved look from localStorage "cdb.look" and puts it on <html> before the page paints (data-style, data-layout,
     data-blend, data-bg, data-font, data-corners, data-space, data-head, data-bright, data-strength, data-motion, plus the
     blend's colour variables);
   - adds a "Theme" button to each page header that opens the picker panel (a native popover);
   - tilts the 3D commander card and the hero cards to the mouse or the phone (never with reduced motion or Motion: calm).
   It never touches the app's own scripts, its other storage keys (cdb.decks, finderRegion, cgt.*) or its markup.
   If this file fails to load, the page keeps the default style (Mana Glass, matched to the commander) from style.css. */
(function (win) {
  'use strict';

  /* ---------- colour maths: pure functions, also run by tools/contrast_check.mjs ---------- */
  function rgb(hex) { var n = parseInt(String(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function hexOf(c) { return '#' + c.map(function (v) { return ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2); }).join(''); }
  function lum(c) {
    var f = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function mix(a, b, t) { return [0, 1, 2].map(function (k) { return a[k] * (1 - t) + b[k] * t; }); }
  function hsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function fromHsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    function f(n) { var k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }
    return [f(0), f(8), f(4)];
  }
  /* No purple or pink (Ryan's rule): hues 270-360, and pale pinkish reds (hue 0-20, light, not fully saturated). */
  function pinkish(c) {
    var x = hsl(c), h = x[0], s = x[1], l = x[2];
    if (s < 0.14 || l < 0.07 || l > 0.975) return false;           /* greys, near-black and near-white read as neutral */
    if (h >= 270) return true;
    return h <= 20 && l >= 0.62 && s < 0.9;
  }
  function unpink(c) {
    c = rgb(hexOf(c));                                                /* judge the colour as it will be written */
    if (!pinkish(c)) return c;
    var x = hsl(c), h = x[0], s = x[1], l = x[2];
    if (l >= 0.62 && s < 0.32) return fromHsl(36, 0.1, l);          /* a faint pink tint: make it a neutral warm white */
    if (h >= 270 && h < 305) h = 222;                                /* purple -> blue */
    else if (h >= 305 || h <= 20) h = l >= 0.62 ? 30 : 8;           /* pink and magenta -> apricot when pale, brick red when deep */
    var out = rgb(hexOf(fromHsl(h, s, l)));
    return pinkish(out) ? rgb(hexOf(fromHsl(34, Math.min(s, 0.7), l))) : out;
  }
  /* move a colour's lightness (same hue and saturation) until its luminance is under / over a target */
  function toLum(c, target, darker) {
    var x = hsl(c), lo = 0, hi = 1, i, m, out = c;
    if (darker ? lum(c) <= target : lum(c) >= target) return c;
    for (i = 0; i < 24; i++) {
      m = (lo + hi) / 2; out = fromHsl(x[0], x[1], m);
      if (lum(out) > target) hi = m; else lo = m;
    }
    return darker ? fromHsl(x[0], x[1], lo) : fromHsl(x[0], x[1], hi);
  }
  var INK = [17, 21, 26], WHITE = [255, 255, 255];
  function inkOf(c) { return ratio(c, INK) >= ratio(c, WHITE) ? '#11151a' : '#ffffff'; }
  /* Brightness and colour strength (Studio Hull's adjust, kept): Softer is deeper and calmer, Brighter lighter;
     Gentle is greyer, Vivid richer. */
  function adjust(c, bright, strength, isTint) {
    var x = hsl(c), h = x[0], s = x[1], l = x[2];
    if (bright === 'soft') l *= isTint ? 0.975 : 0.86;
    if (bright === 'bright') l += (1 - l) * (isTint ? 0.4 : 0.18);
    if (strength === 'gentle') s *= 0.5;
    if (strength === 'vivid') s = Math.min(1, s * 1.35 + (isTint ? 0.04 : 0.08));
    return fromHsl(h, s, l);
  }
  /* The ten colour variables a blend sets. Rules every result meets (tools/contrast_check.mjs proves it for every preset,
     brightness and strength, in all three styles):
     --brand       dark main colour: white words on it 7:1+, and as words on the page 4.5:1+ (luminance <= 0.12)
     --brand-2     the average bars in the mana curve (luminance <= 0.26: 3:1+ on any card)
     --accent      the highlight fill of buttons; --accent-ink is black or white, whichever reads 4.5:1+ on it
     --accent-text highlight-coloured words: 4.5:1+ on every page surface (luminance <= 0.115, surfaces stay >= 0.70)
     --c1 --c2     the two blend colours at full strength, for glows, gradients and edges only (never words)
     --t1 --t2     light tints of both, for the page washes (luminance >= 0.70)
     and nothing pink or purple in any of them. */
  function derive(main, high, tone, bright, strength) {
    var P = unpink(adjust(rgb(main), bright, strength)), A = unpink(adjust(rgb(high), bright, strength));
    var T = tone ? unpink(adjust(rgb(tone), bright, strength, true)) : null;
    var brand = unpink(toLum(P, 0.12, true));
    var brand2 = unpink(toLum(P, 0.26, true));
    var ah = hsl(A), cap = (ah[0] > 70 && ah[0] < 200) ? 0.62 : 0.8;   /* never neon: greens and cyans calmer */
    if (ah[1] > cap) A = fromHsl(ah[0], cap, ah[2]);
    if (ah[2] > 0.66) A = fromHsl(ah[0], Math.min(ah[1], cap), 0.66);
    var acc = A, la = lum(A);
    if (la > 0.183 && la < 0.215) acc = toLum(A, 0.215, false);     /* the middle, where neither ink reads: lift it */
    acc = unpink(acc);
    var accText = unpink(toLum(A, 0.115, true));
    function tint(c, k) {
      var x = hsl(c), out = fromHsl(x[0], Math.min(x[1], 0.75) * (strength === 'gentle' ? 0.6 : strength === 'vivid' ? 1.15 : 0.9), k);
      out = unpink(out);
      return unpink(lum(out) < 0.7 ? toLum(out, 0.7, false) : out);
    }
    var lift = bright === 'bright' ? 0.94 : bright === 'soft' ? 0.86 : 0.9;
    var t1 = tint(P, lift), t2 = T ? (lum(T) >= 0.7 ? T : toLum(T, 0.7, false)) : tint(A, lift + 0.02);
    return {
      '--brand': hexOf(brand), '--on-brand': inkOf(brand), '--brand-2': hexOf(brand2),
      '--accent': hexOf(acc), '--accent-ink': inkOf(acc), '--accent-text': hexOf(accText),
      '--c1': hexOf(unpink(P)), '--c2': hexOf(unpink(A)), '--t1': hexOf(t1), '--t2': hexOf(unpink(t2))
    };
  }

  /* A named blend or your own colours, tuned to sit with the photo (Ryan: "just make sure all colour style options are all
     going to match and work together"): the highlight's hue moves a third of the way toward the photo's accent (its opposite
     on the wheel) and the page tone meets the photo's light half way. Main colour unchanged, so each blend keeps its name. */
  function tune(b, pal) {
    var A = hsl(rgb(b[1])), PA = hsl(rgb(pal[2])), d = ((PA[0] - A[0] + 540) % 360) - 180;
    if (Math.abs(d) > 100) d = 0;                     /* far apart: keep the blend's own highlight (no muddy in-between hue) */
    var a2 = hexOf(unpink(fromHsl(A[0] + d * 0.35, A[1], A[2])));
    var t2 = b[2] ? hexOf(mix(rgb(b[2]), rgb(pal[1]), 0.5)) : pal[1];
    return [b[0], a2, t2];
  }
  /* ---------- the options (names in plain words; Ryan's verdict 14: named two-tone blends, 25 minimum) ---------- */
  var MANA = { W: '#d9a83c', U: '#1f6fbf', B: '#3c4146', R: '#cf3f1f', G: '#2a8a4e', C: '#8a929a' };
  var MONO = { W: '#5f9fd6', U: '#2bb1a6', B: '#c9a24a', R: '#ef9f2b', G: '#a6c23e', C: '#b8925a' };
  var MANA_TONE = { W: '#f5ecd6', U: '#e3eef8', B: '#ecebe6', R: '#f8e6d6', G: '#e6f1e4', C: '#eef0f1' };
  /* the deeper colour leads (brand), the brighter one highlights: B, U, G, R, W for the lead; W, R, G, U, B for the highlight */
  function manaPair(cols) {
    cols = (cols || []).filter(function (c) { return MANA[c]; });
    if (!cols.length) return null;
    var lead = ['B', 'U', 'G', 'R', 'W', 'C'].filter(function (c) { return cols.indexOf(c) >= 0; })[0];
    var hi = ['W', 'R', 'G', 'U', 'B'].filter(function (c) { return cols.indexOf(c) >= 0 && c !== lead; })[0];
    return { P: MANA[lead], A: hi ? MANA[hi] : MONO[lead], T: hi ? MANA_TONE[hi] : MANA_TONE[lead], lead: lead, hi: hi || null };
  }
  var GOLD = ['#8a6a1f', '#e2b44c', '#f6eedb'];    /* before a search, "Match my commander" shows this gold blend */
  var BLENDS = [
    ['plains', 'Plains', 'Wheat gold and open sky', '#b58a2e', '#6fa8dc', '#f6eedb'],
    ['island', 'Island', 'Deep sea and surf', '#1d5fa8', '#56c1d6', '#e4f0f8'],
    ['swamp', 'Swamp', 'Basalt and old bone', '#33393f', '#c9b07a', '#eeebe3'],
    ['mountain', 'Mountain', 'Red rock and ember', '#b23a1e', '#f2a33a', '#f8eadb'],
    ['forest', 'Forest', 'Canopy and moss', '#22663f', '#a9c84a', '#e9f2e3'],
    ['wastes', 'Wastes', 'Silver and slate', '#5f6b75', '#b9c2c9', '#eef0f2'],
    ['dawn-tide', 'Dawn tide', 'Gold light on blue water', '#1d5fa8', '#e2b44c', '#f4eedf'],
    ['old-bone', 'Old bone', 'Graphite and ivory gold', '#363b41', '#d8b765', '#f3eee2'],
    ['deep-current', 'Deep current', 'Ink blue and black stone', '#1f3a5f', '#4f8fc0', '#e6edf4'],
    ['forge', 'Forge', 'Hammered red and soot', '#2f3337', '#d4472a', '#f2e9e1'],
    ['wildfire', 'Wildfire', 'Moss green and flame', '#2a6b3c', '#ea6a2a', '#eef2e6'],
    ['sunforge', 'Sunforge', 'Battle red and gold', '#a8321b', '#e6b549', '#f7ecdc'],
    ['meadow', 'Meadow', 'Leaf green and wheat', '#2d6e45', '#e3c35a', '#f1f2e2'],
    ['tide-pool', 'Tide pool', 'Sea blue and fern', '#1b5f86', '#62b46a', '#e5f1ee'],
    ['storm', 'Storm', 'Thunder blue and lightning red', '#1e4f8f', '#e2552f', '#e9eef5'],
    ['bog', 'Bog', 'Peat black and fern green', '#2f3a33', '#7fae4e', '#ebf0e6'],
    ['brass', 'Brass', 'Polished brass and walnut', '#5a3f22', '#cfa448', '#f5efe2'],
    ['steel', 'Steel', 'Blue steel and silver', '#2f4152', '#9fb3c4', '#edf1f4'],
    ['copper', 'Copper', 'Old copper and verdigris', '#8a4b24', '#4f9a86', '#f2ece4'],
    ['bronze', 'Bronze', 'Dark bronze and amber', '#5e4421', '#e39a3a', '#f6ecdd'],
    ['platinum', 'Platinum', 'White metal and ice', '#4a5560', '#a7c7d9', '#eef3f6'],
    ['lagoon', 'Lagoon', 'Turquoise and apricot', '#0f6e74', '#f09a4a', '#e6f3f1'],
    ['outback', 'Outback', 'Sunlit copper and sand', '#9a4a22', '#e5c38a', '#f7eee0'],
    ['glacier', 'Glacier', 'Ice blue and slate', '#2c4a63', '#8fc6e3', '#e8f2f8'],
    ['eucalypt', 'Eucalypt', 'Grey-green gum leaf', '#3f5f52', '#b8c9a3', '#eef2ea'],
    ['reef', 'Reef', 'Deep teal and sun gold', '#0f4f55', '#e8b54a', '#e8f1ef'],
    ['harbour', 'Harbour', 'Navy and brass', '#14304d', '#c9a04e', '#eef0f2'],
    ['fjord', 'Fjord', 'Dark water and pine', '#1d3f4a', '#5f9d6a', '#e7efed'],
    ['canyon', 'Canyon', 'Red sandstone and sky', '#9c3f1f', '#68a8d8', '#f6ece2'],
    ['harvest', 'Harvest', 'Ripe wheat and earth', '#6b4a1f', '#e8c25a', '#f7efdc'],
    ['alpine', 'Alpine', 'Pine green and snow sky', '#1f4d38', '#9cc6e0', '#e9f1f2'],
    ['volcanic', 'Volcanic', 'Black rock and lava', '#26292c', '#e8582a', '#f1ebe6'],
    ['citrus', 'Citrus', 'Leaf green and mandarin', '#24533a', '#f39232', '#f1f2e6'],
    ['open-ocean', 'Open ocean', 'Ultramarine and aqua', '#173f8f', '#38b6c8', '#e6eff8']
  ];
  var BLEND = {}; BLENDS.forEach(function (b) { BLEND[b[0]] = b; });
  var LAYOUTS = [['cards', 'Cards', 'Big card tiles'], ['grid', 'Grid', 'A dense grid'], ['list', 'List', 'A compact list']];
  var FONTS = [
    ['', 'Bold (default)', 'Bricolage Grotesque + Plus Jakarta Sans'],
    ['fraunces', 'Warm serif', 'Fraunces + Manrope'],
    ['outfit', 'Modern', 'Outfit + Inter'],
    ['editorial', 'Editorial', 'Playfair Display + DM Sans'],
    ['gallery', 'Gallery', 'Instrument Serif + Inter'],
    ['classic', 'Classic', 'Cormorant Garamond + Manrope'],
    ['poster', 'Poster', 'DM Serif Display + Plus Jakarta Sans'],
    ['clean', 'Clean', 'Inter throughout'],
    ['friendly', 'Friendly', 'Plus Jakarta Sans throughout'],
    ['rounded', 'Soft modern', 'Outfit + DM Sans'],
    ['bookish', 'Bookish', 'Fraunces + Inter'],
    ['grotesk', 'Grotesk', 'Bricolage Grotesque + Inter']
  ];
  var CORNERS = [['sharp', 'Sharp'], ['soft', 'Soft'], ['', 'Round'], ['pill', 'Extra round']];
  var SPACE = [['compact', 'Compact'], ['cosy', 'Cosy'], ['', 'Normal'], ['roomy', 'Roomy']];
  var HEAD = [['small', 'Smaller'], ['', 'Normal'], ['big', 'Bigger'], ['huge', 'Huge']];
  var BRIGHT = [['soft', 'Softer'], ['', 'Normal'], ['bright', 'Brighter']];
  var STRENGTH = [['gentle', 'Gentle'], ['', 'Normal'], ['vivid', 'Vivid']];
  var MOTION = [['', 'Full'], ['calm', 'Calm']];
  /* backgrounds (Ryan, 5 Dec: "make sure the background theme is like the games terrain is like mountains, snow tops peaks,
     green, rivers, lakes"): real 4K daylight landscapes with peaks, green and water (Unsplash licence, assets/CREDITS.md) */
  var BGS = [
    ['m-twilight', 'Twilight Fjord', 'Mythic: Milford Sound at blue dusk'], ['m-storm', 'Storm Peaks', 'Mythic: Cradle peaks under slate cloud'],
    ['m-moonlit', 'Moonlit Lake', 'Mythic: Lago di Braies in silver moonlight'], ['m-ember', 'Ember Dusk', 'Mythic: the Dolomites in amber dusk'],
    ['m-mist', 'Mist Forest', 'Mythic: Geiranger in dark green mist'],
    ['mtg-commander', 'My commander\u2019s lands', 'The loaded commander\u2019s own basic lands'],
    ['mtg-plains-sunvale', 'Sunvale Plains', 'Plains, Battle for Zendikar: Noah Bradley'],
    ['mtg-plains-goldplain', 'Golden Plains', 'Plains, Zendikar Rising: Sam Burley'],
    ['mtg-island-skyfall', 'Skyfall Island', 'Island, Battle for Zendikar: Vincent Proce'],
    ['mtg-island-cascade', 'Cascade Island', 'Island, Zendikar Rising: Anna Steinbauer'],
    ['mtg-island-maelstrom', 'Maelstrom Island', 'Island, Zendikar Rising: Tianhua X'],
    ['mtg-swamp-mire', 'Mire Swamp', 'Swamp, Battle for Zendikar: Sam Burley'],
    ['mtg-swamp-ruins', 'Sunken Ruins', 'Swamp, Zendikar Rising: Slawomir Maniak'],
    ['mtg-mountain-spire', 'Spire Mountain', 'Mountain, Battle for Zendikar: Véronique Meignaud'],
    ['mtg-mountain-forge', 'Forge Mountain', 'Mountain, Battle for Zendikar: Noah Bradley'],
    ['mtg-forest-elder', 'Elder Forest', 'Forest, Battle for Zendikar: Tianhua X'],
    ['mtg-forest-heart', 'Wildwood Forest', 'Forest, Wilds of Eldraine: Hari & Deepti'],
    ['mtg-forest-mist', 'Misty Forest', 'Forest, Zendikar Rising: Tianhua X'],
    ['island', 'Milford Sound', 'Snow peaks, rainforest, still water'], ['forest', 'Fiordland valley', 'Rainforest, snow cap, river mouth'],
    ['fjord-high', 'Geiranger heights', 'Snow ridges over the fjord'], ['dolomites', 'Lago di Braies', 'Dolomites peaks, larch, green lake'],
    ['braies-boat', 'Braies jetty', 'Rowing boats on the green lake'], ['braies-dawn', 'Braies morning', 'First sun on the Dolomites'],
    ['cradle-lake', 'Cradle Mountain', 'Dove Lake, Tasmania'], ['cradle-shed', 'Cradle peaks', 'Jagged summit over the lake'],
    ['cradle-peaks', 'Dove Lake shed', 'Boat shed under the peaks'], ['waterfall', 'Fiordland falls', 'Waterfall into the sound'],
    ['fjord-green', 'Geiranger', 'Green walls of the fjord'], ['fjord', 'Fjord from above', 'Deep water between forests'],
    ['lake', 'Moraine Lake', 'Turquoise lake and peaks'], ['reflection', 'Mirror lake', 'Peaks reflected in still water'],
    ['mountain', 'Sunrise peaks', 'Sunlit summits over the lake'],
    ['wash', 'Blend wash', 'Soft clouds of your colours'], ['sky', 'Sky wash', 'Clear daylight blue'],
    ['sage', 'Sage wash', 'Soft alpine green'], ['sand', 'Sand wash', 'Warm lakeshore sand'],
    ['grid', 'Fine grid', 'Thin lines on a tint'], ['linen', 'Linen', 'Warm card stock'], ['plain', 'No photo', 'Just a light tint']
  ];
  /* "Match the photo" (Ryan's reel: 3 colours from the picture, the accent opposite on the wheel). Pulled from each photo's
     real pixels by tools/make_palettes.py (ImageMagick); work-notes/PALETTES.md. [base, light, accent, base name, light name, accent name] */
  var PHOTO = {
    'dolomites': ['#577395', '#edeeee', '#e69533', 'Braies Fjord', 'Braies Snow', 'Braies Copper'],
    'braies-boat': ['#a46939', '#ededed', '#3395e6', 'Jetty Copper', 'Jetty Snow', 'Jetty Fjord'],
    'braies-dawn': ['#2f5259', '#e7eef3', '#e66333', 'Dawn Glacier', 'Dawn Mist', 'Dawn Copper'],
    'cradle-lake': ['#5e4f27', '#e7f2f3', '#3364e6', 'Dove Gold', 'Dove Mist', 'Dove Fjord'],
    'cradle-shed': ['#584a33', '#e7eff3', '#3376e6', 'Cradle Copper', 'Cradle Mist', 'Cradle Fjord'],
    'cradle-peaks': ['#533f17', '#ebecef', '#336ee6', 'Shed Gold', 'Shed Snow', 'Shed Fjord'],
    'island': ['#3c4b56', '#e7eff3', '#e67e33', 'Milford Fjord', 'Milford Mist', 'Milford Copper'],
    '': ['#3c4b56', '#e7eff3', '#e67e33', 'Milford Fjord', 'Milford Mist', 'Milford Copper'],
    'forest': ['#605920', '#e7f0f3', '#3346e6', 'Fiordland Gold', 'Fiordland Mist', 'Fiordland Fjord'],
    'waterfall': ['#374819', '#efeeeb', '#337ae6', 'Falls Pine', 'Falls Snow', 'Falls Fjord'],
    'fjord-green': ['#272c1c', '#e7edf3', '#337ae6', 'Geiranger Ink', 'Geiranger Mist', 'Geiranger Fjord'],
    'fjord': ['#185462', '#eeefec', '#e65533', 'Fjord Glacier', 'Fjord Snow', 'Fjord Ember'],
    'fjord-high': ['#263b45', '#f1eeea', '#e66c33', 'Ridge Glacier', 'Ridge Bone', 'Ridge Copper'],
    'm-twilight': ['#141b25', '#e8ecf2', '#ecac51', 'Twilight Night', 'Twilight Mist', 'Twilight Copper'],
    'm-storm': ['#3b454a', '#ededed', '#ec8451', 'Storm Stone', 'Storm Snow', 'Storm Copper'],
    'm-moonlit': ['#3a4949', '#efeeeb', '#e3c163', 'Moonlit Stone', 'Moonlit Snow', 'Moonlit Gold'],
    'm-ember': ['#1d1a13', '#f2ede9', '#517fec', 'Ember Ink', 'Ember Bone', 'Ember Fjord'],
    'm-mist': ['#1f271d', '#ebefed', '#ec7a51', 'Mist Ink', 'Mist Snow', 'Mist Copper'],
    'lake': ['#4c5032', '#ecedef', '#337ae6', 'Moraine Larch', 'Moraine Snow', 'Moraine Fjord'],
    'reflection': ['#146c93', '#e9eff2', '#e66a33', 'Mirror Glacier', 'Mirror Mist', 'Mirror Copper'],
    'mountain': ['#2c2f22', '#e8eef2', '#337ae6', 'Summit Ink', 'Summit Mist', 'Summit Fjord'],
    'mtg-plains-sunvale': ['#25211b', '#f3f2e7', '#337ae6', 'Sunvale Ink', 'Sunvale Bone', 'Sunvale Fjord'],
    'mtg-plains-goldplain': ['#37292a', '#f3efe7', '#33e6d9', 'Goldplain Ember', 'Goldplain Bone', 'Goldplain Jade'],
    'mtg-island-skyfall': ['#544e39', '#ecedee', '#335be6', 'Skyfall Gold', 'Skyfall Snow', 'Skyfall Fjord'],
    'mtg-island-cascade': ['#4c7091', '#e7ebf3', '#e68833', 'Cascade Fjord', 'Cascade Mist', 'Cascade Copper'],
    'mtg-island-maelstrom': ['#2b5d93', '#e7ecf3', '#e69033', 'Maelstrom Fjord', 'Maelstrom Mist', 'Maelstrom Copper'],
    'mtg-swamp-mire': ['#2b2720', '#f0eeea', '#5189ec', 'Mire Ink', 'Mire Bone', 'Mire Fjord'],
    'mtg-swamp-ruins': ['#242d2f', '#e9ebf1', '#ec6d51', 'Ruins Glacier', 'Ruins Mist', 'Ruins Ember'],
    'mtg-mountain-spire': ['#3f2c32', '#ecefeb', '#33e6ad', 'Spire Ember', 'Spire Snow', 'Spire Jade'],
    'mtg-mountain-forge': ['#2b201d', '#f3eee7', '#51caec', 'Forge Ink', 'Forge Bone', 'Forge Glacier'],
    'mtg-forest-elder': ['#292622', '#efefec', '#5193ec', 'Elder Ink', 'Elder Snow', 'Elder Fjord'],
    'mtg-forest-heart': ['#1d2a14', '#edefeb', '#518fec', 'Wildwood Ink', 'Wildwood Snow', 'Wildwood Fjord'],
    'mtg-forest-mist': ['#212a2c', '#efedeb', '#ec6d51', 'Mistwood Ink', 'Mistwood Snow', 'Mistwood Ember']
  };
  /* Magic lands (round 4): real basic land artworks (Scryfall; art (c) Wizards of the Coast; artists credited where shown) */
  var MTG = {
    'plains-sunvale': ['Sunvale Plains', 'Plains', 'Battle for Zendikar', 'Noah Bradley', 'W'],
    'plains-goldplain': ['Golden Plains', 'Plains', 'Zendikar Rising', 'Sam Burley', 'W'],
    'island-skyfall': ['Skyfall Island', 'Island', 'Battle for Zendikar', 'Vincent Proce', 'U'],
    'island-cascade': ['Cascade Island', 'Island', 'Zendikar Rising', 'Anna Steinbauer', 'U'],
    'island-maelstrom': ['Maelstrom Island', 'Island', 'Zendikar Rising', 'Tianhua X', 'U'],
    'swamp-mire': ['Mire Swamp', 'Swamp', 'Battle for Zendikar', 'Sam Burley', 'B'],
    'swamp-ruins': ['Sunken Ruins', 'Swamp', 'Zendikar Rising', 'Slawomir Maniak', 'B'],
    'mountain-spire': ['Spire Mountain', 'Mountain', 'Battle for Zendikar', 'Véronique Meignaud', 'R'],
    'mountain-forge': ['Forge Mountain', 'Mountain', 'Battle for Zendikar', 'Noah Bradley', 'R'],
    'forest-elder': ['Elder Forest', 'Forest', 'Battle for Zendikar', 'Tianhua X', 'G'],
    'forest-heart': ['Wildwood Forest', 'Forest', 'Wilds of Eldraine', 'Hari & Deepti', 'G'],
    'forest-mist': ['Misty Forest', 'Forest', 'Zendikar Rising', 'Tianhua X', 'G']
  };
  var MTG_DARKEST = { W: 'plains-sunvale', U: 'island-maelstrom', B: 'swamp-ruins', R: 'mountain-forge', G: 'forest-elder', C: 'swamp-ruins' };
  var DARK_BG = ['m-twilight', 'm-storm', 'm-moonlit', 'm-ember', 'm-mist', 'mtg-swamp-mire', 'mtg-swamp-ruins', 'mtg-mountain-forge', 'mtg-forest-elder', 'mtg-forest-heart', 'mtg-forest-mist'];
  function photoPal(bg) { return PHOTO[bg || ''] || PHOTO['']; }
  var MYTHIC = /^m-/;
  var TONES = [['', 'Natural'], ['warm', 'Warm'], ['cool', 'Cool'], ['soft', 'Soft']];

  var api = {
    rgb: rgb, hexOf: hexOf, lum: lum, ratio: ratio, hsl: hsl, fromHsl: fromHsl, mix: mix, pinkish: pinkish, unpink: unpink,
    derive: derive, manaPair: manaPair, MANA: MANA, MONO: MONO, GOLD: GOLD, BLENDS: BLENDS, LAYOUTS: LAYOUTS,
    FONTS: FONTS, CORNERS: CORNERS, SPACE: SPACE, HEAD: HEAD, BRIGHT: BRIGHT, STRENGTH: STRENGTH, MOTION: MOTION, BGS: BGS, PHOTO: PHOTO, photoPal: photoPal, tune: tune, DARK_BG: DARK_BG, MTG_DARKEST: MTG_DARKEST
  };
  win.CDBLook = api;
  if (typeof document === 'undefined') return;     /* the contrast checker stops here */

  /* ---------- state ---------- */
  var KEY = 'cdb.look', root = document.documentElement;
  if (/CommanderDeckbuilderApp/.test(navigator.userAgent || '')) { root.classList.add('in-app'); root.classList.add('apk'); }   /* the APK's user agent: its tab bar sits below the page */
  try {
    if (/[?&]app=1(&|$)/.test(location.search)) sessionStorage.setItem('cdb.app', '1');
    if (sessionStorage.getItem('cdb.app') === '1') root.classList.add('in-app');
    /* zac, 8 Dec 2026 ("Full app look on the website too"): the website shows the app look as well.
       ?app=0 shows the plain website look for this visit (for checks); ?app=1 brings the app look back. */
    if (/[?&]app=0(&|$)/.test(location.search)) sessionStorage.setItem('cdb.app', '0');
    /* Ryan, 17 Dec 2026 (website redesign): the website shows the new Garnet Library look by default again;
       the app look stays in the Android app and with ?app=1. */
  } catch (e) { /* no storage: plain website look */ }
  /* Ryan, 5 Dec ("no i needs to be quicker"): one style (Mana Glass) and a short picker: blends, make your own,
     brightness, colour strength, layout, motion and reset. */
  var ATTRS = { layout: LAYOUTS, bright: BRIGHT, strength: STRENGTH, motion: MOTION, bg: BGS, tone: TONES, font: FONTS, corners: CORNERS, space: SPACE, head: HEAD };
  var state = {};
  try { state = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { state = {}; }
  if (!state || typeof state !== 'object' || Array.isArray(state)) state = {};
  /* the background in use: the saved one, else the app's Mythic default (Twilight Fjord) or the website's bright Milford Sound */
  /* zac, 9 Dec 2026: "when you go deck builder to find card to sealed and deals all background need to be completely
     different and all magic theme". In the app look each of these pages has its own Magic land art (blue ruins, red forge,
     green cut-paper wildwood, gold plains); a background picked in the Theme panel on one of them is kept for that page only. */
  var PAGE_BG = { deck: 'mtg-swamp-ruins', find: 'mtg-mountain-forge', sealed: 'mtg-forest-heart', deals: 'mtg-plains-sunvale' };
  var PAGE_DIM = { 'mtg-swamp-ruins': .8, 'mtg-mountain-forge': .8, 'mtg-forest-heart': .6, 'mtg-plains-sunvale': .5 };
  /* the deck page's blue ruins would take their ember accent, which paints the big buttons orange-red (zac: red only for
     small marks); on the deck page it takes a jade accent instead. The Theme panel's Ruins blends are unchanged. */
  var PAGE_ACCENT = { 'mtg-swamp-ruins': '#4fd1a5' };
  var HD_ART = { 'mtg-swamp-ruins': 1, 'mtg-mountain-forge': 1, 'mtg-forest-heart': 1, 'mtg-plains-sunvale': 1 };
  function pageKey() {
    var p = location.pathname;
    if (p === '/' || /\/index\.html$/.test(p)) return 'deck';
    if (/\/find-sealed(\.html)?$/.test(p)) return 'sealed';
    if (/\/find-deals(\.html)?$/.test(p)) return 'deals';
    if (/\/find(\.html)?$/.test(p)) return 'find';
    return '';
  }
  function pageBgOn() { return !!pageKey() && root.classList.contains('in-app'); }
  function eff() {
    if (pageBgOn()) return (state.pageBg && state.pageBg[pageKey()]) || PAGE_BG[pageKey()];
    if (state.bg) return state.bg;
    if (!root.classList.contains('in-app')) return 'island';
    return state.cmdr && state.cmdr.length ? mythicFor(state.cmdr) : 'm-twilight';
  }
  /* the app after a search: the sharp Mythic photo for the commander's colours (white Moonlit Lake, blue Twilight Fjord,
     black Storm Peaks, red Ember Dusk, green Mist Forest; colourless Storm; three or more Twilight; two: the first in WUBRG) */
  function mythicFor(cols) {
    var c = cols.filter(function (x) { return x !== 'C'; });
    if (!c.length) return 'm-storm';
    if (c.length >= 3) return 'm-twilight';
    var first = ['W', 'U', 'B', 'R', 'G'].filter(function (x) { return c.indexOf(x) >= 0; })[0];
    return { W: 'm-moonlit', U: 'm-twilight', B: 'm-storm', R: 'm-ember', G: 'm-mist' }[first];
  }
  /* "My commander's lands": the darkest artwork of each colour; two colours alternate between the pages */
  function resolved() {
    var b = eff();
    if (b !== 'mtg-commander') return b;
    var cols = (state.cmdr && state.cmdr.length) ? state.cmdr : ['B'];
    var page = /find/.test(location.pathname) ? 1 : /tracker/.test(location.pathname) ? 2 : 0;
    return 'mtg-' + MTG_DARKEST[cols[page % cols.length]];
  }
  function bgUrl(k, kind) {
    var big = (win.devicePixelRatio || 1) >= 2 ? '-3840.webp' : '-1920.webp';      /* dense phones get the true 4K file */
    /* the four page backgrounds also come in a 2400 px "-hd" webp (cleaned card scan, AI-upscaled 4x) for dense screens;
       the CSS still layer asks for the same webp at 2x, so a page downloads it once */
    var hd = (win.devicePixelRatio || 1) >= 2 || (win.innerWidth || 0) > 1600;
    if (/^mtg-/.test(k)) return '/img/mtg/' + k.slice(4) + (kind === 'depth' ? '-depth.webp' : hd && HD_ART[k] ? '-hd.webp' : '-1920.webp');
    if (/^m-/.test(k)) return '/img/land/' + k + (kind === 'depth' ? '-depth.webp' : big);
    if (kind === 'depth' || /^(wash|sky|sage|sand|grid|linen|plain)$/.test(k)) return '';
    return '/img/land/' + k + big;
  }
  function isHex(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v); }
  (function tidy() {           /* anything unknown falls back to the default */
    Object.keys(ATTRS).forEach(function (k) {
      if (state[k] != null && !ATTRS[k].some(function (o) { return o[0] === state[k]; })) delete state[k];
    });
    if (state.own && !(isHex(state.own.p) && isHex(state.own.a) && isHex(state.own.t))) delete state.own;
    if (state.cmdr && !(Array.isArray(state.cmdr) && state.cmdr.every(function (c) { return /^[WUBRGC]$/.test(c); }))) delete state.cmdr;
    if (state.blend != null && state.blend !== 'commander' && !(state.blend === 'own' ? state.own : BLEND[state.blend])) delete state.blend;
    if (state.pageBg) {
      if (typeof state.pageBg !== 'object' || Array.isArray(state.pageBg)) delete state.pageBg;
      else Object.keys(state.pageBg).forEach(function (k) { if (!PAGE_BG[k] || !BGS.some(function (o) { return o[0] === state.pageBg[k]; })) delete state.pageBg[k]; });
    }
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode: the look lasts this visit */ } }

  var VARS = ['--brand', '--on-brand', '--brand-2', '--accent', '--accent-ink', '--accent-text', '--c1', '--c2', '--t1', '--t2'];
  function setVars(map) { VARS.forEach(function (v) { if (map && map[v]) root.style.setProperty(v, map[v]); else root.style.removeProperty(v); }); }
  function pips() {
    var box = document.getElementById('cmdr') || document.getElementById('cardHead');
    if (!box) return [];
    return [].slice.call(box.querySelectorAll('.pip')).map(function (p) { return (p.className.match(/\b([WUBRGC])\b/) || [])[1]; }).filter(Boolean);
  }
  function colours() {
    var id = state.blend || '', b = null, pal = photoPal(resolved());
    if (id === 'own' && state.own) b = tune([state.own.p, state.own.a, state.own.t], pal);
    else if (BLEND[id]) b = tune([BLEND[id][3], BLEND[id][4], BLEND[id][5]], pal);
    else if (id === 'commander') {
      /* Match my commander: style.css does it with :has() on the pips; the script steps in only for Brightness and Strength */
      if (!state.bright && !state.strength) return null;
      var m = manaPair(pips());
      b = m ? [m.P, m.A, m.T] : GOLD;
    } else b = [pal[0], (pageBgOn() && PAGE_ACCENT[resolved()]) || pal[2], pal[1]];   /* Match the photo (the default) */
    return derive(b[0], b[1], b[2], state.bright, state.strength);
  }
  function apply() {
    Object.keys(ATTRS).forEach(function (k) { if (state[k]) root.setAttribute('data-' + k, state[k]); else root.removeAttribute('data-' + k); });
    root.setAttribute('data-style', 'glass');
    /* Magic land art always sits in dark glass in the app look: a light artwork gets a dusk grade */
    var rb = resolved(), duskArt = eff() === 'mtg-commander' || (root.classList.contains('in-app') && /^mtg-/.test(rb));
    var isDark = duskArt || DARK_BG.indexOf(rb) >= 0;
    root.setAttribute('data-bg', rb);
    if (isDark) root.setAttribute('data-dark', ''); else root.removeAttribute('data-dark');
    /* hand-off for the app's living background (builder 2 reads only these) */
    var img = bgUrl(rb, 'img'), dep = bgUrl(rb, 'depth');
    if (img) root.setAttribute('data-bg-img', img); else root.removeAttribute('data-bg-img');
    if (dep) root.setAttribute('data-bg-depth', dep); else root.removeAttribute('data-bg-depth');
    root.setAttribute('data-bg-tone', isDark ? 'dark' : 'light');
    /* the commander's lands always sit in dark glass: a light artwork gets a dusk grade */
    /* the page backgrounds (deck, finder, sealed, deals) sit behind white words: the bright arts get toned down (the moving
       background layer takes the same grade, see app-fx.css .afx-living) */
    var pg = pageBgOn() ? PAGE_DIM[rb] : 0;
    if (pg) root.style.setProperty('--bg-grade', 'brightness(' + pg + ') contrast(1.05) saturate(.95)');
    else if (duskArt && DARK_BG.indexOf(rb) < 0) root.style.setProperty('--bg-grade', 'brightness(.62) contrast(1.06) saturate(.9)'); else root.style.removeProperty('--bg-grade');
    credit(rb);
    root.setAttribute('data-blend', state.blend || 'photo');
    var cv = colours();
    if (cv && root.hasAttribute('data-dark')) darkInk(cv);
    setVars(cv);
    if (!cv && root.hasAttribute('data-dark')) { var acc = ''; try { acc = getComputedStyle(root).getPropertyValue('--accent').trim(); } catch (e) {} if (/^#[0-9a-f]{6}$/i.test(acc)) { var m2 = {}; m2['--accent'] = acc; darkInk(m2); ['--accent-text', '--brand', '--on-brand'].forEach(function (k) { root.style.setProperty(k, m2[k]); }); } }
    barColour();
  }
  /* dark glass: words in the highlight colour and the "brand" words are light versions (4.5:1 on smoky glass) */
  function darkInk(map) {
    var a = rgb(map['--accent']);
    map['--accent-text'] = hexOf(unpink(mix(a, [255, 255, 255], 0.52)));
    map['--brand'] = hexOf(unpink(mix(a, rgb('#e8edf1'), 0.70)));
    map['--on-brand'] = '#11151a';
    return map;
  }
  /* no art credit line at the bottom of the page (zac, 9 Dec: "take out any disclaimers at the buttom this is a private
     app"); a line left by an older version is removed */
  function credit() {
    var c = document.getElementById('bgCredit');
    if (c) c.remove();
  }
  /* the app's status bar (and the browser's) takes the blend's highlight colour */
  function barColour() {
    var m = document.querySelector('meta[name="theme-color"]'), c = '';
    try { c = getComputedStyle(root).getPropertyValue('--accent').trim(); } catch (e) { c = ''; }
    if (m && /^#[0-9a-f]{6}$/i.test(c)) m.setAttribute('content', c);
  }
  apply();

  /* The commander changes after a search: re-read the pips when Brightness or Strength need the script's maths. */
  function watchPips() {
    var box = document.getElementById('cmdr') || document.getElementById('cardHead');
    if (!box || !win.MutationObserver) return;
    new MutationObserver(function () {
      var p = pips();
      if (p.length && box.id === 'cmdr' && p.join('') !== (state.cmdr || []).join('')) { state.cmdr = p; save(); apply(); var pc = document.getElementById('lkPhoto'); if (pc) pc.replaceWith(photoCard()); }
      else if (!state.blend && (state.bright || state.strength)) setVars(colours());
      barColour();
    }).observe(box, { childList: true, subtree: true });
  }

  /* ---------- the picker panel ---------- */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'style') n.setAttribute('style', attrs[k]);
      else if (attrs[k] != null && attrs[k] !== false) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  var panel, btn;
  function group(title, hint, body, cls) {
    var id = 'lk-' + title.toLowerCase().replace(/[^a-z]+/g, '-');
    return el('section', { 'class': 'lk-group ' + (cls || ''), 'aria-labelledby': id }, [
      el('h3', { id: id, text: title }), hint ? el('p', { 'class': 'lk-hint', text: hint }) : null, body
    ]);
  }
  function seg(key, opts, cls) {
    var wrap = el('div', { 'class': 'lk-seg ' + (cls || ''), role: 'group' });
    opts.forEach(function (o) {
      var b = el('button', { type: 'button', 'class': 'lk-opt', 'data-k': key, 'data-v': o[0], 'aria-pressed': String((state[key] || '') === o[0]) }, [
        el('span', { 'class': 'lk-name', text: o[1] }), o[2] ? el('small', { text: o[2] }) : null
      ]);
      wrap.appendChild(b);
    });
    return wrap;
  }
  function stylesGroup() {
    var wrap = el('div', { 'class': 'lk-styles', role: 'group' });
    STYLES.forEach(function (s) {
      wrap.appendChild(el('button', { type: 'button', 'class': 'lk-style', 'data-k': 'style', 'data-v': s[0], 'aria-pressed': String((state.style || 'glass') === s[0]) }, [
        el('span', { 'class': 'lk-mini lk-mini-' + s[0], 'aria-hidden': 'true' }, [el('i'), el('i'), el('i'), el('i')]),
        el('span', { 'class': 'lk-name', text: s[1] }), el('small', { text: s[2] })
      ]));
    });
    return wrap;
  }
  function swatch(p, a, t) { return 'background: linear-gradient(135deg, ' + p + ' 0 38%, ' + a + ' 62% 100%); --lk-tone: ' + (t || '#fff'); }
  function photoCard() {
    var pal = photoPal(resolved()), btn = el('button', { type: 'button', 'class': 'lk-blend lk-photo', id: 'lkPhoto', 'data-blend': '', 'aria-pressed': String(!state.blend) }, [
      el('span', { 'class': 'lk-name', text: 'Match the photo' }), el('small', { text: 'Three colours from the background: its main colour, its light, and the opposite for the headline word and main button' })
    ]);
    var row = el('span', { 'class': 'lk-trio', 'aria-hidden': 'true' });
    [[pal[0], pal[3]], [pal[1], pal[4]], [pal[2], pal[5]]].forEach(function (c) {
      row.appendChild(el('span', { 'class': 'lk-chip' }, [el('i', { style: 'background:' + c[0] }), el('b', { text: c[1] }), el('code', { text: c[0].toUpperCase() })]));
    });
    btn.insertBefore(row, btn.firstChild);
    return btn;
  }
  function blendsGroup() {
    var wrap = el('div', { 'class': 'lk-blends', role: 'group' });
    var m = manaPair(pips()), first = m ? [m.P, m.A, m.T] : GOLD;
    wrap.appendChild(photoCard());
    wrap.appendChild(el('button', { type: 'button', 'class': 'lk-blend', 'data-blend': 'commander', 'aria-pressed': String(state.blend === 'commander') }, [
      el('span', { 'class': 'lk-sw lk-sw-match', style: swatch(first[0], first[1], first[2]), 'aria-hidden': 'true' }),
      el('span', { 'class': 'lk-name', text: 'Match my commander' }), el('small', { text: 'Its own mana colours (warm amber until a commander loads)' })
    ]));
    if (state.own) wrap.appendChild(el('button', { type: 'button', 'class': 'lk-blend', 'data-blend': 'own', 'aria-pressed': String(state.blend === 'own') }, [
      el('span', { 'class': 'lk-sw', style: swatch(state.own.p, state.own.a, state.own.t), 'aria-hidden': 'true' }),
      el('span', { 'class': 'lk-name', text: 'Your blend' }), el('small', { text: 'Tuned to sit with the photo' })
    ]));
    BLENDS.forEach(function (b) {
      wrap.appendChild(el('button', { type: 'button', 'class': 'lk-blend', 'data-blend': b[0], 'aria-pressed': String(state.blend === b[0]) }, [
        el('span', { 'class': 'lk-sw', style: swatch(b[3], b[4], b[5]), 'aria-hidden': 'true' }),
        el('span', { 'class': 'lk-name', text: b[1] }), el('small', { text: b[2] })
      ]));
    });
    return wrap;
  }
  function ownGroup() {
    var own = state.own || { p: '#1f5d99', a: '#e2a33a', t: '#f2eee4' };
    function pick(id, label, val) {
      return el('label', { 'class': 'lk-pick' }, [el('input', { type: 'color', id: id, value: val }), el('span', { text: label })]);
    }
    return el('div', { 'class': 'lk-own' }, [
      el('div', { 'class': 'lk-picks' }, [pick('lkOwnP', 'Main colour', own.p), pick('lkOwnA', 'Highlight', own.a), pick('lkOwnT', 'Page tone', own.t)]),
      el('div', { 'class': 'lk-ownprev', id: 'lkOwnPrev', 'aria-hidden': 'true' }, [el('b', { text: 'Aa' }), el('i'), el('i')]),
      el('p', { 'class': 'lk-hint', id: 'lkOwnNote', role: 'status' }),
      el('button', { type: 'button', 'class': 'btn lk-use', id: 'lkOwnUse', text: 'Use my blend' })
    ]);
  }
  function bgGroup() {
    var wrap = el('div', { 'class': 'lk-bgs', role: 'group' });
    BGS.forEach(function (b) {
      if (b[0] === 'm-twilight') wrap.appendChild(el('p', { 'class': 'lk-sub', text: 'Mythic (darker)' }));
      if (b[0] === 'mtg-commander') wrap.appendChild(el('p', { 'class': 'lk-sub', text: 'Magic lands' }));
      if (b[0] === 'island') wrap.appendChild(el('p', { 'class': 'lk-sub', text: 'Daylight' }));
      wrap.appendChild(el('button', { type: 'button', 'class': 'lk-bg' + (MYTHIC.test(b[0]) ? ' lk-bg-mythic' : ''), 'data-k': 'bg', 'data-v': b[0], 'aria-pressed': String(eff() === b[0]) }, [
        el('span', { 'class': 'lk-thumb', 'data-thumb': b[0] || 'island', 'aria-hidden': 'true', style: /^mtg-./.test(b[0]) && b[0] !== 'mtg-commander' ? 'background-image:url(/img/mtg/' + b[0].slice(4) + '-960.webp)' : null }),
        el('span', { 'class': 'lk-name', text: b[1] }), el('small', { text: b[2] })
      ]));
    });
    return wrap;
  }
  function build() {
    if (panel) panel.remove();
    panel = el('div', { id: 'cdbLook', 'class': 'lk-panel', popover: 'auto', role: 'dialog', 'aria-labelledby': 'lkTitle' });
    var head = el('div', { 'class': 'lk-head' }, [
      el('div', {}, [el('p', { 'class': 'eyebrow', text: 'Make it yours' }), el('h2', { id: 'lkTitle', text: 'Design options' })]),
      el('button', { type: 'button', 'class': 'lk-close', popovertarget: 'cdbLook', popovertargetaction: 'hide', 'aria-label': 'Close the theme panel' }, [el('span', { 'aria-hidden': 'true', text: '✕' })])
    ]);
    var body = el('div', { 'class': 'lk-body' }, [
      group('Colour blends', '"Match the photo" pulls three colours from the background. Every blend is tuned to sit with the photo you pick.', blendsGroup()),
      group('Make your own', 'Pick three colours. Purple and pink are moved to the nearest blue or apricot, and words always stay readable.', ownGroup()),
      group('Brightness', null, seg('bright', BRIGHT, 'lk-three')),
      group('Colour strength', null, seg('strength', STRENGTH, 'lk-three')),
      group('Backgrounds', 'Real landscapes (snow peaks, forest and water), or drawn blends.', bgGroup()),
      group('Photo tone', null, seg('tone', TONES, 'lk-four')),
      group('Fonts', 'Headline and text pairs. No coding-style fonts.', seg('font', FONTS, 'lk-fonts')),
      group('Corners', null, seg('corners', CORNERS, 'lk-four')),
      group('Spacing', null, seg('space', SPACE, 'lk-four')),
      group('Headline size', null, seg('head', HEAD, 'lk-four')),
      group('Layout', 'How card lists, rows, combos, saved decks and store results are laid out.', seg('layout', LAYOUTS.map(function (o, i) { return i ? o : ['', o[1], o[2]]; }), 'lk-three')),
      group('Motion', 'Calm turns off the moving light and the card tilt.', seg('motion', MOTION, 'lk-two'))
    ]);
    var foot = el('div', { 'class': 'lk-foot' }, [
      el('p', { 'class': 'lk-hint', text: 'Saved on this device.' }),
      el('button', { type: 'button', 'class': 'btn dark lk-reset', id: 'lkReset', text: 'Reset to default' })
    ]);
    panel.appendChild(head); panel.appendChild(body); panel.appendChild(foot);
    document.body.appendChild(panel);
    panel.addEventListener('click', onClick);
    panel.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.lk-close')) panel.classList.remove('lk-open'); });   /* no-popover fallback */
    panel.addEventListener('toggle', function (e) {
      var open = e.newState === 'open';
      [].forEach.call(document.querySelectorAll('.look-btn'), function (b) { b.setAttribute('aria-expanded', String(open)); });
      root.classList.toggle('look-open', open);
    });
    panel.addEventListener('input', onOwn);
    previewOwn();
  }
  function refresh() {
    [].forEach.call(panel.querySelectorAll('[data-k]'), function (b) {
      var k = b.getAttribute('data-k'), v = b.getAttribute('data-v');
      b.setAttribute('aria-pressed', String((k === 'bg' ? eff() : (state[k] || '')) === v));
    });
    [].forEach.call(panel.querySelectorAll('[data-blend]'), function (b) { b.setAttribute('aria-pressed', String((state.blend || '') === b.getAttribute('data-blend'))); });
  }
  function set(k, v) {
    if (k === 'bg' && pageBgOn()) {                 /* a page with its own Magic background keeps the pick for itself */
      state.pageBg = state.pageBg || {};
      if (v) state.pageBg[pageKey()] = v; else delete state.pageBg[pageKey()];
    } else if (v) state[k] = v; else delete state[k];
    save(); apply(); refresh();
    if (k === 'bg' && panel) { var old = document.getElementById('lkPhoto'); if (old) old.replaceWith(photoCard()); refresh(); }
  }
  function onClick(e) {
    var b = e.target.closest('button');
    if (!b || !panel.contains(b)) return;
    if (b.hasAttribute('data-k')) return set(b.getAttribute('data-k'), b.getAttribute('data-v'));
    if (b.hasAttribute('data-blend')) return set('blend', b.getAttribute('data-blend'));
    if (b.id === 'lkOwnUse') {
      var o = ownVals();
      state.own = o; state.blend = 'own'; save(); apply(); build(); panel.showPopover && panel.showPopover();
      var mine = panel.querySelector('[data-blend="own"]'); if (mine) mine.focus();
      return;
    }
    if (b.id === 'lkReset') { state = {}; save(); apply(); build(); if (panel.showPopover) panel.showPopover(); panel.querySelector('.lk-close').focus(); }
  }
  function ownVals() {
    function v(id) { var i = document.getElementById(id); return i && isHex(i.value) ? i.value.toLowerCase() : '#888888'; }
    function safe(h) { return hexOf(unpink(rgb(h))); }
    return { p: safe(v('lkOwnP')), a: safe(v('lkOwnA')), t: safe(v('lkOwnT')) };
  }
  function previewOwn() {
    var prev = document.getElementById('lkOwnPrev'); if (!prev) return;
    var raw = ['lkOwnP', 'lkOwnA', 'lkOwnT'].map(function (id) { return document.getElementById(id).value; });
    var o = ownVals(), d = derive(o.p, o.a, o.t);
    prev.style.background = 'linear-gradient(135deg, ' + d['--t1'] + ', ' + d['--t2'] + ')';
    prev.children[0].style.color = d['--brand'];
    prev.children[1].style.background = d['--brand'];
    prev.children[2].style.background = d['--accent'];
    var moved = raw.some(function (h, i) { return pinkish(rgb(h)); });
    document.getElementById('lkOwnNote').textContent = (moved ? 'A purple or pink pick was moved to the nearest allowed colour. ' : '') + 'Your highlight is nudged a little toward the photo so it sits with the background.';
  }
  function onOwn(e) { if (e.target && e.target.type === 'color') previewOwn(); }

  function makeBtn(id) {
    return el('button', { type: 'button', id: id, 'class': 'look-btn', popovertarget: 'cdbLook', 'aria-expanded': 'false', 'aria-label': 'Design options: colours and layout', 'data-design-options': '' }, [
      el('span', { 'class': 'look-dot', 'aria-hidden': 'true' }), el('span', { 'class': 'look-word', text: 'Design' })
    ]);
  }
  function addButton() {
    if (document.getElementById('lookBtn')) return;
    var head = document.querySelector('header.top .wrap');
    if (head) {                                   /* deckbuilder: before "Find a card"; card finder: after its tabs */
      btn = makeBtn('lookBtn');
      var pill = head.querySelector('.hdr-pill');
      if (pill) pill.parentNode.insertBefore(btn, pill); else head.appendChild(btn);   /* the pill may sit in .hdr-links */
    } else {                                      /* game tracker: in the setup bar and the log bar */
      var bars = document.querySelectorAll('main .bar');
      [].forEach.call(bars, function (bar, i) {
        var b = makeBtn(i ? 'lookBtn' + (i + 1) : 'lookBtn');
        var last = bar.lastElementChild;
        if (last && last.tagName === 'SPAN' && !last.textContent.trim()) bar.replaceChild(b, last);
        else bar.insertBefore(b, last);
      });
      btn = document.getElementById('lookBtn');
    }
    if (btn) {          /* browsers or WebViews where the native popover is missing or does nothing: a plain toggle */
      [].forEach.call(document.querySelectorAll('.look-btn'), function (b) {
        b.addEventListener('click', function () {
          var wasOpen = panel.classList.contains('lk-open');
          setTimeout(function () {
            var shown = getComputedStyle(panel).display !== 'none';
            if (wasOpen) panel.classList.remove('lk-open');
            else if (!shown) panel.classList.add('lk-open');
          }, 60);
        });
      });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel) panel.classList.remove('lk-open'); });
    }
  }

  /* ---------- page cross-fades (style.css @view-transition) are skipped under Motion: calm ---------- */
  /* CSS can only gate them on the system's reduced-motion setting; the Theme panel's "calm" is an attribute on <html>,
     so the old and new page each drop the transition here (pageswap on the page you leave, pagereveal on the new one). */
  function noFadeIfCalm(e) { if (e.viewTransition && root.getAttribute('data-motion') === 'calm') e.viewTransition.skipTransition(); }
  win.addEventListener('pageswap', noFadeIfCalm);
  win.addEventListener('pagereveal', noFadeIfCalm);

  /* ---------- 3D tilt (mouse and phone), and the moving foil light ---------- */
  /* The Android app adds class "in-app" to <html>: it gets the fancy 3D (floating cards, depth, tilt to the phone).
     ?app=1 shows that version in a browser (kept for this visit). The website stays simple. */
  function inApp() { return root.classList.contains('in-app'); }
  if (win.MutationObserver) new MutationObserver(function () { if (inApp() && document.body) appFx(); }).observe(root, { attributes: true, attributeFilter: ['class'] });
  function calm() { return !inApp() ||  root.getAttribute('data-motion') === 'calm' || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function tilt() {
    var raf = 0, rx = 0, ry = 0, b0 = null, g0 = null;
    function put() { raf = 0; root.style.setProperty('--tilt-x', rx.toFixed(2) + 'deg'); root.style.setProperty('--tilt-y', ry.toFixed(2) + 'deg'); root.style.setProperty('--foil-x', (50 + ry * 4).toFixed(1) + '%'); }
    function queue() { if (!raf) raf = requestAnimationFrame(put); }
    document.addEventListener('pointermove', function (e) {
      if (calm() || e.pointerType === 'touch') return;
      var w = innerWidth, h = innerHeight;
      ry = ((e.clientX / w) - 0.5) * 12; rx = -((e.clientY / h) - 0.5) * 8; queue();
    }, { passive: true });
    win.addEventListener('deviceorientation', function (e) {
      if (calm() || e.gamma == null) return;
      if (b0 == null) { b0 = e.beta; g0 = e.gamma; }            /* the first reading is level (a phone flat on the table is level) */
      ry = Math.max(-4, Math.min(4, (e.gamma - g0) / 4)); rx = Math.max(-4, Math.min(4, (e.beta - b0) / 5)); queue();
    }, { passive: true });
  }

  /* app-only 3D extras made by a second builder (public/app-fx.css, public/js/app-fx.js): loaded only inside the app */
  function appFx() {
    if (!inApp() || document.getElementById('appFxCss')) return;
    document.head.appendChild(el('link', { rel: 'stylesheet', href: '/app-fx.css', id: 'appFxCss' }));
    try { import('/js/app-fx.js').catch(function () {}); } catch (e) { /* no module support: skip the extras */ }
  }
  /* holographic foil on every card picture, both looks (zac, 8 Dec 2026): public/holo.css, public/js/holo.js */
  function holo() {
    if (document.getElementById('holoCss')) return;
    document.head.appendChild(el('link', { rel: 'stylesheet', href: '/holo.css', id: 'holoCss' }));
    try { import('/js/holo.js').catch(function () {}); } catch (e) { /* no module support: plain pictures */ }
  }
  /* the phone bar steps aside while the search form is on screen (it covered Bracket, Budget and the button) */
  function searchWatch() {
    var f = document.getElementById('search');
    if (!f || !win.IntersectionObserver) return;
    new IntersectionObserver(function (es) { root.classList.toggle('search-in-view', es[0].isIntersecting); }, { rootMargin: '0px 0px -60px 0px' }).observe(f);
  }
  /* Offline: sw.js answers offline from caches.match (any cache), so once a service worker controls the page the new look's
     files are put in a cache here, and the tracker opens offline in the new look. */
  function warmCache() {
    if (!('caches' in win) || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    var files = ['/theme.css', '/js/theme.js', '/app-fx.css', '/js/app-fx.js', '/holo.css', '/js/holo.js', '/fonts/bricolage-grotesque-latin-variable-wght.woff2',
      '/fonts/plus-jakarta-sans-latin-variable-wght.woff2', '/img/land/m-twilight-1920.webp', '/img/land/m-twilight-1920.avif', '/img/land/m-twilight-depth.webp',
      '/img/land/island-1920.webp', '/img/land/island-1920.avif', '/img/mana/W.svg', '/img/mana/U.svg', '/img/mana/B.svg', '/img/mana/R.svg', '/img/mana/G.svg', '/img/mana/C.svg',
      /* the tracker's art for games without commanders (local, so it shows offline) */
      '/img/land/m-twilight-960.webp', '/img/land/m-storm-960.webp', '/img/land/m-moonlit-960.webp', '/img/land/m-ember-960.webp', '/img/land/m-mist-960.webp', '/img/mtg/plains-sunvale-960.webp', '/img/mtg/plains-goldplain-960.webp', '/img/mtg/island-skyfall-960.webp', '/img/mtg/island-cascade-960.webp', '/img/mtg/island-maelstrom-960.webp', '/img/mtg/swamp-mire-960.webp', '/img/mtg/swamp-ruins-960.webp', '/img/mtg/mountain-spire-960.webp', '/img/mtg/mountain-forge-960.webp', '/img/mtg/forest-elder-960.webp', '/img/mtg/forest-heart-960.webp', '/img/mtg/forest-mist-960.webp'];
    var img = root.getAttribute('data-bg-img'), dep = root.getAttribute('data-bg-depth');
    if (img) files.push(img); if (dep) files.push(dep);
    caches.open('cdb-look-v1').then(function (c) {
      files.forEach(function (f) { c.match(f).then(function (hit) { if (!hit) c.add(f).catch(function () {}); }); });
    }).catch(function () {});
  }
  /* the app's frosted top band ends exactly at the floating header's bottom edge (no half-faded words under it) */
  function band() {
    if (!root.classList.contains('in-app')) return;
    var h = document.querySelector('header.top') || document.querySelector('main:not([hidden]) .bar');
    if (h) root.style.setProperty('--band-h', Math.round(h.getBoundingClientRect().bottom + 28) + 'px');
  }
  function start() {
    band(); win.addEventListener('resize', band); document.addEventListener('click', function () { setTimeout(band, 60); });
    appFx(); holo(); addButton(); searchWatch(); setTimeout(warmCache, 2500); build(); watchPips(); tilt();
    apply();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
