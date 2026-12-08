/* Living background for the app: the page's own background picture drawn with its depth map.
 * Gentle depth parallax from a slow camera drift, the page scroll and the phone's tilt, plus soft mist and light that
 * follow the depth (near things move more, mist sits in the distance). About 16-20 px of movement on a phone, one 20 s loop, mist up to about 30%.
 * Reads ONLY data-bg-img, data-bg-depth and data-bg-tone on <html> (set by theme.js). No depth map, Calm motion,
 * reduced motion or no WebGL: nothing is drawn and the page's own still background (html::before) shows.
 */
const VS = `
attribute vec2 aPos; varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
const FS = `
precision highp float;
uniform sampler2D uImg; uniform sampler2D uDepth;
uniform vec2 uRes; uniform vec2 uImgSize; uniform vec2 uOff; uniform float uT; uniform float uWash; uniform float uDark; uniform float uFade;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
void main() {
  // cover fit like the page's own background (centre, 45% from the top), with a small margin so a shift never shows an edge
  float ra = uRes.x / uRes.y, ia = uImgSize.x / uImgSize.y;
  vec2 s = ra > ia ? vec2(1.0, ia / ra) : vec2(ra / ia, 1.0);
  s /= 1.035;
  vec2 pivot = vec2(0.5, 0.55);
  vec2 base = pivot + (vUv - pivot) * s;
  float d = texture2D(uDepth, base).r;                 // bright = near
  vec2 uv = base + uOff * (d - 0.15);
  float d2 = texture2D(uDepth, uv).r;
  vec3 col = texture2D(uImg, clamp(uv, 0.001, 0.999)).rgb;
  float far = 1.0 - d2;
  // soft mist drifting through the distance
  float n = fbm(uv * vec2(2.2, 3.4) + vec2(uT * 0.02, uT * 0.006));
  float mist = smoothstep(0.38, 0.86, n) * far * (uDark > 0.5 ? 0.30 : 0.24);
  vec3 mistCol = uDark > 0.5 ? vec3(0.62, 0.70, 0.80) : vec3(1.0, 1.0, 0.98);
  col = mix(col, mistCol, mist);
  // a slow, broad light that sits in the distance
  vec2 lp = vec2(0.5 + 0.18 * sin(uT * 0.031), 0.78 + 0.05 * cos(uT * 0.023));
  vec2 q = (uv - lp) * vec2(ra, 1.0);
  float glow = exp(-dot(q, q) * 2.2) * far * (uDark > 0.5 ? 0.10 : 0.07);
  col += glow * (uDark > 0.5 ? vec3(0.78, 0.86, 1.0) : vec3(1.0, 0.96, 0.86));
  col = mix(col, vec3(1.0), uWash);
  gl_FragColor = vec4(col * uFade, uFade);
}`;

export function createLivingBg() {
  const root = document.documentElement;
  const motionQ = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => motionQ.matches || root.getAttribute('data-motion') === 'calm';
  const canvas = document.createElement('canvas');
  canvas.className = 'afx-living';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  let prog;
  try {
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.warn('living background: WebGL setup failed, the still background stays', e); return null; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['uImg', 'uDepth', 'uRes', 'uImgSize', 'uOff', 'uT', 'uWash', 'uDark', 'uFade'].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
  gl.uniform1i(U.uImg, 0); gl.uniform1i(U.uDepth, 1);
  document.body.prepend(canvas);

  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
  const fit = img => {                                  // an older phone that can't hold the 4K picture gets it scaled to fit
    const big = Math.max(img.naturalWidth, img.naturalHeight);
    if (big <= maxTex) return img;
    const k = maxTex / big, c = document.createElement('canvas');
    c.width = Math.floor(img.naturalWidth * k); c.height = Math.floor(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  };
  const tex = (unit, img) => {
    img = fit(img);
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const load = src => new Promise((ok, bad) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = bad; i.src = src; });

  let texImg = null, texDepth = null, imgW = 16, imgH = 9, ready = false, key = '', dark = 0, fade = 0, fadeTo = 0, gen = 0;
  async function sync() {
    const img = root.getAttribute('data-bg-img'), depth = root.getAttribute('data-bg-depth');
    dark = root.getAttribute('data-bg-tone') === 'dark' ? 1 : 0;
    const k = (img || '') + '|' + (depth || '') + '|' + (calm() ? 'calm' : '');
    if (k === key) { kick(); return; }
    key = k;
    const my = ++gen;
    fadeTo = 0;                                         // fade out the old picture while the new one loads
    if (!img || !depth || calm()) { ready = false; kick(); return; }
    try {
      const [a, b] = await Promise.all([load(img), load(depth)]);
      if (my !== gen) return;
      if (texImg) gl.deleteTexture(texImg); if (texDepth) gl.deleteTexture(texDepth);
      texImg = tex(0, a); texDepth = tex(1, b); imgW = a.naturalWidth; imgH = a.naturalHeight;
      ready = true; fadeTo = 1; kick();
    } catch (e) { if (my === gen) { ready = false; kick(); } }
  }

  let W = 1, H = 1;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);        // the phone's real sharpness
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height); kick();
  }
  addEventListener('resize', resize, { passive: true });

  // what moves the camera: a slow drift, the page scroll and the phone's tilt (eased)
  let tiltX = 0, tiltY = 0, tx = 0, ty = 0;
  addEventListener('deviceorientation', e => {
    if (e.gamma == null) return;
    tiltX = Math.max(-1, Math.min(1, e.gamma / 25)); tiltY = Math.max(-1, Math.min(1, ((e.beta || 45) - 45) / 25));
  }, { passive: true });

  let raf = 0, t0 = performance.now(), last = 0;
  function frame(now) {
    raf = 0;
    if (document.hidden) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
    fade += (fadeTo - fade) * (1 - Math.exp(-dt / 0.35));
    if (Math.abs(fade - fadeTo) < 0.002) fade = fadeTo;
    canvas.style.opacity = fade > 0.001 ? '1' : '0';
    if (!ready && fade === 0) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    const t = (now - t0) / 1000, still = calm();
    tx += (tiltX - tx) * (1 - Math.exp(-dt / 0.6)); ty += (tiltY - ty) * (1 - Math.exp(-dt / 0.6));
    const scroll = Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - H));
    // camera offset in pixels (at most about 12 px for the nearest things on a phone), turned into picture units
    // clearly visible but calm: about 18 px for the nearest things on a phone (20 px cap), one slow 20 s loop
    const amp = Math.min(20, Math.max(16, W * 0.048));
    const w = t * Math.PI * 2 / 20;
    const px = still ? 0 : (Math.sin(w) * 0.62 + tx * 0.38) * amp;
    const py = still ? 0 : (Math.sin(w * 2 + 0.6) * 0.3 + ty * 0.25 - (scroll - 0.5) * 0.45) * amp;
    gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uImgSize, imgW, imgH);
    gl.uniform2f(U.uOff, px / W, py / H);
    gl.uniform1f(U.uT, still ? 0 : t);
    const wash = parseFloat(getComputedStyle(root).getPropertyValue('--photo-wash')) || 0;
    gl.uniform1f(U.uWash, dark ? 0 : Math.min(0.4, wash)); gl.uniform1f(U.uDark, dark); gl.uniform1f(U.uFade, fade);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texImg);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texDepth);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!still || fade !== fadeTo) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
  document.addEventListener('visibilitychange', () => { last = 0; kick(); });
  addEventListener('scroll', kick, { passive: true });
  motionQ.addEventListener && motionQ.addEventListener('change', () => { key = ''; sync(); });
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-bg-img', 'data-bg-depth', 'data-bg-tone', 'data-motion'] });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; fadeTo = 0; });

  resize(); sync();
  return { sync };
}
