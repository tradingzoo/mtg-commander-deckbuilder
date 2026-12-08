/* Card tunnel for the app's home screen.
 * Adapted from HorizonX "Yohaku Tunnel Hero" (tunnel-fold-slider.js, HorizonX commercial licence):
 * the elliptical corridor track, its camera fit, the drag / wheel / keyboard momentum and the
 * critically damped spring are theirs. Changed for real cards (plan check, 5 Dec): every card is a
 * FLAT, undistorted plane (no bend along the track, no smear, flare or colour fringe); momentum only
 * swings the whole flat card a little about its leading edge. Plain WebGL, no three.js (keeps the app light).
 */

const CARD_H = 1.8;                    // world units
const CARD_AR = 488 / 680;             // a real Magic card
const CARD_W = CARD_H * CARD_AR;
const RADIUS = CARD_W * 0.047;         // Magic card corner
const ELLIPSE_W = 2.5, ELLIPSE_D = 8, ELLIPSE_ZC = -7.4;
const BASE_VFOV = 58, PORTRAIT_VFOV = 34, FIT_LIMIT = 0.86;
const REF_HALF_HFOV = Math.atan(Math.tan((BASE_VFOV / 2) * Math.PI / 180) * 1.6);
const CRUISE = 0.34, FOLD_DEADZONE = 0.7, FOLD_FULL = 7, FOLD_MAX = 20 * Math.PI / 180, FOLD_OMEGA = 9, MAX_SPEED = 22;
const EASE_BACK = 0.7, GAP = 1.22;
const MU = 0.16, MV = 0.12;            // margin around each card for its soft shadow (card widths / heights)

function makeTrack(halfWidth, D = ELLIPSE_D, ZC = ELLIPSE_ZC) {
  const n = 8192, xs = new Float64Array(n + 1), zs = new Float64Array(n + 1), ss = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    xs[i] = halfWidth * Math.sin(t); zs[i] = ZC - D * Math.cos(t);
    if (i) ss[i] = ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  }
  const length = ss[n], m = 4096, ux = new Float64Array(m + 1), uz = new Float64Array(m + 1);
  let j = 0;
  for (let k = 0; k <= m; k++) {
    const s = (k / m) * length;
    while (j < n - 1 && ss[j + 1] < s) j++;
    const f = (s - ss[j]) / (ss[j + 1] - ss[j] || 1);
    ux[k] = xs[j] + (xs[j + 1] - xs[j]) * f; uz[k] = zs[j] + (zs[j + 1] - zs[j]) * f;
  }
  return { length, half: length / 2, m, ux, uz };
}
const tracks = new Map();
function trackFor(hw, D = ELLIPSE_D, ZC = ELLIPSE_ZC) { const k = hw.toFixed(2) + '/' + D + '/' + ZC; if (!tracks.has(k)) tracks.set(k, makeTrack(hw, D, ZC)); return tracks.get(k); }
const wrapSigned = (a, tr) => ((((a + tr.half) % tr.length) + tr.length) % tr.length) - tr.half;
function trackAt(a, tr, out) {
  const s = ((a % tr.length) + tr.length) % tr.length, f = (s / tr.length) * tr.m;
  const i = Math.min(tr.m - 1, Math.floor(f)), k = f - i;
  out.x = tr.ux[i] + (tr.ux[i + 1] - tr.ux[i]) * k; out.z = tr.uz[i] + (tr.uz[i + 1] - tr.uz[i]) * k;
  return out;
}
function fitHalfWidth(aspect, vfov, fit) {
  const ty = Math.tan((vfov / 2) * Math.PI / 180), depth = CARD_H / 2 / (fit * ty);
  const across = (depth + ELLIPSE_ZC) / ELLIPSE_D;
  if (Math.abs(across) >= 1) return ELLIPSE_W;
  const need = (ty * aspect * depth) / Math.sqrt(1 - across * across);
  return need <= ELLIPSE_W ? ELLIPSE_W : Math.ceil(need * 20) / 20;
}
/* Changed for the app: the corridor sits a little high in the frame (lens shift), leaving a quiet strip at the
   bottom for the artist credit, and small stages zoom in a little so the cards read on a phone. */
function cameraFor(w, h, closeUp, closeVfov) {
  const aspect = Math.max(w, 1) / Math.max(h, 1);
  const shift = Math.min(0.2, 34 / Math.max(h, 1));
  // a tall phone stage: a shorter, narrower corridor seen closer up, so every card is big (31-51% of the stage height)
  if (aspect < 1.25 || (closeUp && aspect < 2.6)) return { aspect, vfov: aspect < 1.25 ? 34 : (closeVfov || Math.max(30, 34 * 1.25 / aspect)), shift, track: trackFor(1.6, 5.2, -4.6) };
  const fit = FIT_LIMIT * (1 - shift);
  let vfov = 2 * Math.atan(Math.tan(REF_HALF_HFOV) / aspect) * 180 / Math.PI;
  // zoomed in from the kit's 58-72 deg so the cards are big: 27 deg on tall phone stages, 40-46 deg elsewhere
  vfov = aspect < 1.25 ? 27 : Math.min(46, Math.max(40, vfov));
  if (aspect < 1) vfov += (PORTRAIT_VFOV - vfov) * Math.min(1, (1 - aspect) / 0.5);
  return { aspect, vfov, shift, track: trackFor(fitHalfWidth(aspect, vfov, fit)) };
}
function springStep(x, v, target, dt, omega) {
  const x0 = x - target, e = Math.exp(-omega * dt);
  return [target + (x0 + (v + omega * x0) * dt) * e, (v - (v + omega * x0) * omega * dt) * e];
}

const VS = `
attribute vec3 aPos; attribute vec2 aUv;
uniform mat4 uProj; varying vec2 vUv;
void main() { vUv = aUv; gl_Position = uProj * vec4(aPos, 1.0); }`;
const FS = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D uMap; uniform vec2 uSize; uniform vec2 uCard; uniform float uRadius; uniform float uFade;
uniform float uSheen; uniform float uFog; uniform vec3 uFogCol; varying vec2 vUv;
float sdRound(vec2 p, vec2 hs, float r) { vec2 q = abs(p) - hs + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 p = (vUv - 0.5) * uSize;
  vec2 cuv = p / uCard + 0.5;
  float d = sdRound(p, uCard * 0.5, uRadius);
  float aa = fwidth(d) * 0.8 + 1e-4;
  float card = 1.0 - smoothstep(-aa, aa, d);
  // soft contact shadow, dropped a little below the card: it floats
  float ds = sdRound(p - vec2(0.03, -0.11), uCard * 0.5, uRadius * 2.0);
  float sh = 0.30 * exp(-max(ds, 0.0) / 0.075) * (1.0 - card);
  vec3 col = texture2D(uMap, clamp(cuv, 0.0, 1.0)).rgb;
  // a quiet light that slides across the card as it turns (restrained foil)
  float band = cuv.x * 0.85 + cuv.y * 0.5 - uSheen;
  vec3 foil = mix(vec3(1.0, 0.93, 0.78), vec3(0.80, 0.93, 1.0), clamp(cuv.y, 0.0, 1.0));
  col += foil * 0.17 * exp(-band * band / 0.014) + vec3(1.0) * 0.05 * exp(-band * band / 0.12);
  // holographic foil (8 Dec 2026): spectral bands that shift as the card turns, strongest on the art box, faint on the
  // rules text, plus a fine sparkle that glints where the light band passes
  float art = smoothstep(0.43, 0.48, cuv.y) * (1.0 - smoothstep(0.88, 0.93, cuv.y));
  float hue = fract(cuv.x * 1.1 + cuv.y * 0.7 + uSheen * 0.9);
  vec3 spec = 0.5 + 0.5 * cos(6.2832 * (hue + vec3(0.0, 0.33, 0.67)));
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col += spec * (0.10 + 0.16 * art) * (0.35 + lum) * (0.55 + 0.45 * exp(-band * band / 0.05));
  // round, soft glints (not square cells): at most one per cell, placed off-centre, lit as the light band passes
  vec2 gc = cuv * vec2(46.0, 64.0);
  vec2 g = floor(gc);
  float sp = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 jit = vec2(fract(sp * 17.31), fract(sp * 41.77)) - 0.5;
  float gd = length(fract(gc) - 0.5 - jit * 0.5);
  float glint = smoothstep(0.22, 0.0, gd) * smoothstep(0.93, 0.99, sp);
  col += vec3(1.0, 0.97, 0.9) * glint * art * 0.6 * exp(-band * band / 0.03);
  col = mix(col, uFogCol, uFog);
  vec3 shadowCol = vec3(0.07, 0.08, 0.09);
  gl_FragColor = vec4((col * card + shadowCol * sh) * uFade, (card + sh) * uFade);
}`;

// WebGL2 runs the same shaders as GLSL ES 3.00 (derivatives are built in there)
function to300(src, frag) {
  src = src.replace('#extension GL_OES_standard_derivatives : enable', '').replace(/texture2D/g, 'texture');
  if (frag) src = src.replace(/varying /g, 'in ').replace('precision highp float;', 'precision highp float;\nout vec4 fragColor;').replace(/gl_FragColor/g, 'fragColor');
  else src = src.replace(/attribute /g, 'in ').replace(/varying /g, 'out ');
  return '#version 300 es\n' + src.trim();
}

export function createCardTunnel(stage, opts = {}) {
  const feature = opts.feature == null ? 0.45 : opts.feature;
  const canvas = document.createElement('canvas');
  canvas.className = 'afx-tunnel-gl';
  canvas.setAttribute('aria-hidden', 'true');
  const glOpts = { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' };
  const gl = canvas.getContext('webgl2', glOpts) || canvas.getContext('webgl', glOpts);
  if (!gl) return null;
  const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  if (!isGL2) gl.getExtension('OES_standard_derivatives');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');

  function sh(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, isGL2 ? to300(VS, false) : VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, isGL2 ? to300(FS, true) : FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.warn('card tunnel: WebGL setup failed, showing the still cards', e); return null; }
  stage.prepend(canvas);
  gl.useProgram(prog);
  const loc = {}; ['uProj', 'uMap', 'uSize', 'uCard', 'uRadius', 'uFade', 'uSheen', 'uFog', 'uFogCol'].forEach(n => { loc[n] = gl.getUniformLocation(prog, n); });
  const aPos = gl.getAttribLocation(prog, 'aPos'), aUv = gl.getAttribLocation(prog, 'aUv');
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const verts = new Float32Array(4 * 5);
  gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 20, 12);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.DEPTH_TEST);
  gl.uniform1i(loc.uMap, 0);
  gl.uniform2f(loc.uSize, CARD_W * (1 + 2 * MU), CARD_H * (1 + 2 * MV));
  gl.uniform2f(loc.uCard, CARD_W, CARD_H);
  gl.uniform1f(loc.uRadius, RADIUS);

  const motionQ = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => motionQ.matches || document.documentElement.getAttribute('data-motion') === 'calm';
  const motion = { scroll: 0, velocity: 0, direction: 1, fold: 0, foldVel: 0, dragging: false, dragVel: 0 };
  let paused = false, disposed = false, onScreen = true;
  const cruise = () => (paused || calm() ? 0 : CRUISE * motion.direction);
  const clampV = v => Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v));

  /* ---------- pictures ---------- */
  let pictures = [];            // {src, name, artist, tex, done, ok}
  let gen = 0;
  // A new set of pictures loads in the background; the tunnel keeps showing the current set and swaps only when
  // every new picture has answered (or after 6 s with most of them), so no blank or half-loaded card is ever drawn.
  let pending = null, pendingTimer = 0;
  function makeTexture(img) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } catch (e) { gl.deleteTexture(tex); return null; }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (isGL2) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return tex;
  }
  function loadImage(src, cb) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => cb(img);
    img.onerror = () => cb(null);
    img.src = src;
  }
  function freePic(p) { if (p.tex) gl.deleteTexture(p.tex); if (p.big) gl.deleteTexture(p.big); p.tex = p.big = null; }
  function loadPictures(list) {
    const my = ++gen;
    if (pending) pending.forEach(freePic);
    const next = list.map(c => ({ ...c, tex: null, big: null, bigWant: 0, bigLoading: false, done: false, ok: false }));
    pending = next;
    clearTimeout(pendingTimer);
    const swap = () => {
      if (my !== gen || pending !== next) return;
      clearTimeout(pendingTimer);
      const old = pictures;
      pictures = next.filter(p => p.ok);
      pending = null;
      old.forEach(freePic);
      cards.forEach(c => { c.pic = -1; });
      settle(); kick();
    };
    const check = () => { if (next.every(p => p.done)) swap(); };
    next.forEach(pic => loadImage(pic.src, img => {
      if (disposed || my !== gen) return;
      pic.tex = img ? makeTexture(img) : null;
      pic.ok = !!pic.tex; pic.done = true;
      check();
    }));
    pendingTimer = setTimeout(() => { if (next.filter(p => p.ok).length >= Math.min(6, next.length)) swap(); }, 6000);
  }
  // the 3 nearest (biggest) cards get the sharper /large/ picture; it is dropped again once a card moves away
  function wantBig(pic, now) {
    pic.bigWant = now;
    if (pic.big || pic.bigLoading || !pic.large || pic.large === pic.src) return;
    pic.bigLoading = true;
    const my = gen;
    loadImage(pic.large, img => {
      pic.bigLoading = false;
      if (disposed || my !== gen || !pictures.includes(pic) || !img) return;
      pic.big = makeTexture(img); kick();
    });
  }
  function dropBig(now) {
    for (const p of pictures) if (p.big && now - p.bigWant > 3000) { gl.deleteTexture(p.big); p.big = null; }
  }
  function settle() {
    const okN = pictures.length;
    if (okN) stage.setAttribute('data-ready', '');
    if (okN) stage.setAttribute('data-loaded', ''); else stage.removeAttribute('data-loaded');
    opts.onReady && okN && opts.onReady(okN);
  }

  /* ---------- cards on the track ---------- */
  let track = trackFor(ELLIPSE_W), cards = [], spacing = 1;
  function buildCards() {
    const count = Math.max(10, Math.round(track.length / (CARD_W * GAP)));
    spacing = track.length / count;
    cards = Array.from({ length: count }, (_, i) => ({ i, pic: -1, phase: (i * 2.399) % (Math.PI * 2) }));
  }
  buildCards();

  let W = 1, H = 1, shiftY = 0, proj = new Float32Array(16);
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, stage.clientWidth); H = Math.max(1, stage.clientHeight);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const cam = cameraFor(W, H, opts.closeUp, opts.closeVfov);
    if (cam.track !== track) { motion.scroll *= cam.track.length / track.length; track = cam.track; buildCards(); }
    const f = 1 / Math.tan((cam.vfov / 2) * Math.PI / 180), near = 0.05, far = 60;
    proj = new Float32Array([f / cam.aspect, 0, 0, 0, 0, f, 0, 0, 0, -cam.shift, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
    shiftY = cam.shift;
    gl.viewport(0, 0, canvas.width, canvas.height);
    kick();
  }
  const ro = new ResizeObserver(resize); ro.observe(stage);

  const fogCol = [0.96, 0.95, 0.92];
  function readColours() {
    const m = /#([0-9a-f]{6})/i.exec(getComputedStyle(document.documentElement).getPropertyValue('--bg') || '');
    if (m) { const n = parseInt(m[1], 16); fogCol[0] = (n >> 16 & 255) / 255; fogCol[1] = (n >> 8 & 255) / 255; fogCol[2] = (n & 255) / 255; }
  }
  readColours();

  const L = { x: 0, z: 0 }, R = { x: 0, z: 0 }, C = { x: 0, z: 0 };
  let hits = [], focus = -1;
  function render(now, speed) {
    const okPics = pictures.map((p, k) => k);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!okPics.length) return false;
    gl.uniformMatrix4fv(loc.uProj, false, proj);
    gl.uniform3f(loc.uFogCol, fogCol[0], fogCol[1], fogCol[2]);
    const count = cards.length, n = okPics.length;
    const hingeSign = motion.fold >= 0 ? 1 : -1;
    const list = [];
    let fading = false;
    for (const card of cards) {
      const raw = card.i * spacing + motion.scroll;
      const centre = wrapSigned(raw, track);
      if (Math.abs(centre) > track.half - 1.6) { card.pic = -1; continue; }
      const lap = Math.floor((raw + track.half) / track.length);
      card.pic = okPics[(((card.i - lap * count) % n) + n) % n];
      // a flat card spanning the track at its centre: chord direction, exact card width (never stretched)
      trackAt(centre - CARD_W / 2, track, L); trackAt(centre + CARD_W / 2, track, R); trackAt(centre, track, C);
      let dx = R.x - L.x, dz = R.z - L.z; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
      const mx = (L.x + R.x) / 2, mz = (L.z + R.z) / 2;
      let lx = mx - dx * CARD_W / 2, lz = mz - dz * CARD_W / 2, rx = mx + dx * CARD_W / 2, rz = mz + dz * CARD_W / 2;
      // momentum swings the whole flat card about its leading edge (fades out near the lens)
      const t = Math.min(1, Math.max(0, (Math.abs(centre) - 2.2) / 3.2));
      const ang = motion.fold * (1 - t * t * (3 - 2 * t));
      if (ang) {
        const c = Math.cos(ang), s = Math.sin(ang);
        const hx = hingeSign > 0 ? rx : lx, hz = hingeSign > 0 ? rz : lz;
        const swing = (px, pz) => { const ax = px - hx, az = pz - hz; return [hx + ax * c + az * s, hz - ax * s + az * c]; };
        if (hingeSign > 0) [lx, lz] = swing(lx, lz); else [rx, rz] = swing(rx, rz);
      }
      const bob = calm() ? 0 : Math.sin(bobT * 0.9 + card.phase) * 0.09;
      const dist = Math.hypot(C.x, C.z);
      // the card in the middle of the ring is the hero: up to 45% bigger, drawn in front of its neighbours
      const sc = 1 + feature * Math.exp(-(centre / 1.5) * (centre / 1.5));
      if (sc > 1.001) {
        const cx = (lx + rx) / 2, cz = (lz + rz) / 2;
        lx = cx + (lx - cx) * sc; rx = cx + (rx - cx) * sc; lz = cz + (lz - cz) * sc; rz = cz + (rz - cz) * sc;
      }
      list.push({ card, lx, lz, rx, rz, bob, dist: dist / sc, centre, sc });
    }
    list.sort((a, b) => b.dist - a.dist);              // far first
    for (const it of list.slice(-5)) wantBig(pictures[it.card.pic], now);     // the front 5 get the sharp /large/ picture
    dropBig(now);
    hits = [];
    let best = Infinity; focus = -1;
    for (const it of list) {
      const pic = pictures[it.card.pic];
      const ex = (it.rx - it.lx), ez = (it.rz - it.lz);
      const u0 = -MU, u1 = 1 + MU;
      const x0 = it.lx + ex * u0, z0 = it.lz + ez * u0, x1 = it.lx + ex * u1, z1 = it.lz + ez * u1;
      const yb = -CARD_H * (0.5 + MV) * it.sc + it.bob, yt = CARD_H * (0.5 + MV) * it.sc + it.bob;
      verts.set([x0, yb, z0, u0, -MV, x1, yb, z1, u1, -MV, x0, yt, z0, u0, 1 + MV, x1, yt, z1, u1, 1 + MV]);
      // uv runs outside 0..1 in the margin: remap so the shader's (vUv - 0.5) * size covers card + margin
      for (let k = 0; k < 4; k++) {
        verts[k * 5 + 3] = (verts[k * 5 + 3] + MU) / (1 + 2 * MU);
        verts[k * 5 + 4] = (verts[k * 5 + 4] + MV) / (1 + 2 * MV);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
      gl.uniform1f(loc.uFade, 1);       // whole cards only: the tunnel itself fades in once, in CSS
      // the light band follows how far the card has turned toward the viewer
      const facing = Math.atan2(ez, ex);
      gl.uniform1f(loc.uSheen, 0.65 + facing * 0.9);
      gl.uniform1f(loc.uFog, Math.min(0.22, Math.max(0, (it.dist - 7) / 40)));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pic.big || pic.tex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // screen quad of the card itself, for taps
      const hh = CARD_H / 2 * it.sc;
      const pts = [[it.lx, -hh + it.bob, it.lz], [it.rx, -hh + it.bob, it.rz], [it.rx, hh + it.bob, it.rz], [it.lx, hh + it.bob, it.lz]].map(([x, y, z]) => {
        const w = -z || 1e-3; return [(proj[0] * x / w * 0.5 + 0.5) * W, (0.5 - (proj[5] * y / w + shiftY) * 0.5) * H, z];
      });
      if (pts.every(p => p[2] < -0.1)) hits.push({ pic: it.card.pic, pts });
      if (Math.abs(it.centre) < best) { best = Math.abs(it.centre); focus = it.card.pic; }
    }
    if (opts.onFocus && focus >= 0) opts.onFocus(pictures[focus]);
    return fading;
  }

  let frame = 0, last = 0, bobT = 0;
  function tick() {
    frame = 0;
    if (disposed) return;
    const now = performance.now(), dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    // nothing moves until the first cards are drawn, so the very first frame matches the still picture shown before it
    const live = pictures.length > 0;
    if (live && !(calm() || paused)) bobT += dt;
    const target = live ? cruise() : 0;
    if (!motion.dragging) {
      motion.velocity += (target - motion.velocity) * (1 - Math.exp(-dt / EASE_BACK));
      if (Math.abs(motion.velocity - target) < 1e-4) motion.velocity = target;
      motion.scroll += motion.velocity * dt;
    } else motion.dragVel *= Math.exp(-dt / 0.12);
    const speed = motion.dragging ? motion.dragVel : motion.velocity;
    const over = Math.max(0, Math.abs(speed) - FOLD_DEADZONE) / FOLD_FULL;
    const foldTarget = calm() ? 0 : Math.sign(speed) * FOLD_MAX * Math.min(1, over);
    [motion.fold, motion.foldVel] = springStep(motion.fold, motion.foldVel, foldTarget, dt, FOLD_OMEGA);
    if (Math.abs(motion.fold - foldTarget) < 1e-5 && Math.abs(motion.foldVel) < 1e-5) { motion.fold = foldTarget; motion.foldVel = 0; }
    const visible = onScreen && !document.hidden;
    const fading = visible ? render(now, speed) : false;
    const moving = !(calm() || paused) || motion.dragging || motion.velocity !== 0 || motion.foldVel !== 0;   // the float keeps going unless calm
    const loading = !!pending;
    if (visible && (moving || fading || loading)) frame = requestAnimationFrame(tick); else last = 0;
  }
  function kick() { if (!frame && !disposed) frame = requestAnimationFrame(tick); }

  /* ---------- input (from the kit: drag, sideways wheel, arrow keys) ---------- */
  let drag = null;
  const on = (t, ty, fn, o) => t.addEventListener(ty, fn, o);
  on(stage, 'pointerdown', e => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest('button, a'))) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), t0: performance.now(), moved: 0 };
    motion.dragging = true; motion.dragVel = 0; motion.velocity = 0;
    stage.setAttribute('data-dragging', ''); kick();
  });
  on(stage, 'pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
    const d = (e.clientX - drag.x) * (7.5 / Math.max(W, 1));
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0));
    if (drag.moved > 6 && !drag.cap) { try { stage.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } drag.cap = true; }
    motion.scroll += d; motion.dragVel = motion.dragVel * 0.6 + (d / dt) * 0.4;
    drag.x = e.clientX; drag.t = now; kick();
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (document.activeElement === stage) stage.blur();          // a tap leaves no focus outline behind
    const idle = performance.now() - drag.t > 90;
    motion.velocity = idle ? 0 : clampV(motion.dragVel);
    if (Math.abs(motion.velocity) > 0.2) motion.direction = Math.sign(motion.velocity);
    motion.dragging = false;
    if (e.type === 'pointerup' && drag.moved < 6 && performance.now() - drag.t0 < 450 && opts.onPick) {
      const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      for (let k = hits.length - 1; k >= 0; k--) if (inQuad(x, y, hits[k].pts)) { opts.onPick(pictures[hits[k].pic]); break; }
    }
    drag = null; stage.removeAttribute('data-dragging'); kick();
  };
  on(stage, 'pointerup', end); on(stage, 'pointercancel', end); on(stage, 'lostpointercapture', end);
  on(stage, 'wheel', e => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;          // vertical scroll stays the page's
    e.preventDefault();
    motion.velocity = clampV(motion.velocity - e.deltaX * (e.deltaMode === 1 ? 16 : 1) * 0.012);
    if (Math.abs(motion.velocity) > 0.2) motion.direction = Math.sign(motion.velocity);
    kick();
  }, { passive: false });
  on(stage, 'keydown', e => {
    if (e.target !== stage || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    e.preventDefault();
    const s = e.key === 'ArrowRight' ? 1 : -1;
    motion.velocity = clampV(motion.velocity + s * 5.5); motion.direction = s; kick();
  });
  const io = new IntersectionObserver(es => { onScreen = es.some(x => x.isIntersecting); if (onScreen) kick(); });
  io.observe(stage);
  const vis = () => kick();
  document.addEventListener('visibilitychange', vis);
  motionQ.addEventListener && motionQ.addEventListener('change', kick);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(frame); frame = 0; });

  function inQuad(x, y, p) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4];
      const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      if (c !== 0) { if (sign && Math.sign(c) !== sign) return false; sign = Math.sign(c); }
    }
    return true;
  }

  resize();
  return {
    setCards(list) { loadPictures(list); kick(); },
    setPaused(p) { paused = !!p; kick(); },
    get paused() { return paused; },
    refreshColours() { readColours(); kick(); },
    nudge(v) { motion.velocity = clampV(motion.velocity + v); kick(); },
    destroy() {
      disposed = true; cancelAnimationFrame(frame); ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', vis);
      pictures.forEach(freePic); if (pending) pending.forEach(freePic);
      const lose = gl.getExtension('WEBGL_lose_context'); lose && lose.loseContext();
      canvas.remove();
    }
  };
}
