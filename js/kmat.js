/* Voerkraal shared materials: weathered gum poles, sawn plank with their burnt brand, packed earth,
   galvanised steel and a soft sky environment. All drawn in code once at load (no image files),
   smooth large-scale variation only: no grain or speckle. */
(function () {
  'use strict';
  // three.js is looked up when used, so this file can load before it (the loader draws its plank first)
  const T = new Proxy({}, { get: (_, k) => window.THREE[k] });
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  // value noise, periodic in x (period px cells) so a pole texture wraps round without a seam
  function noise(seed) {
    const hs = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
    return (x, y, px) => {
      const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g);
      const i0 = px ? ((i % px) + px) % px : i, i1 = px ? (((i + 1) % px) + px) % px : i + 1;
      return mix(mix(hs(i0, j), hs(i1, j), a), mix(hs(i0, j + 1), hs(i1, j + 1), a), b);
    };
  }
  function tex(c, srgb) { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t; }

  /* Debarked gum pole, sun-bleached: silver-brown with long fibres, a few checks (cracks) along the pole and
     darker bark-stained bands. u = round the pole (wraps), v = along it. */
  function pole(seed) {
    const w = 256, h = 1024, c = cv(w, h), b = cv(w, h), x = c.getContext('2d'), y = b.getContext('2d');
    const im = x.createImageData(w, h), bm = y.createImageData(w, h), n = noise(seed), n2 = noise(seed + 17), n3 = noise(seed + 41);
    const cracks = [];
    for (let k = 0; k < 11; k++) cracks.push({ x: n(k * 3.1, 9.7) * w, v0: n(k, 2.2) * .8 - .1, len: .15 + n(k, 5.5) * .7, wd: .7 + n(k, 7.1) * 2.2 });
    const knots = []; for (let k = 0; k < 4; k++) knots.push({ x: n(k * 5.3, 1.1) * w, y: n(k * 2.9, 3.3) * h, r: 5 + n(k, 8.8) * 8 });
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = i / w, v = j / h;
      const f1 = n(u * 8, v * 3, 8), f2 = n2(u * 32, v * 7, 32), f3 = n3(u * 96, v * 18, 96);
      const big = n2(u * 2, v * 1.6, 2), stain = sm(.62, .82, n3(u * 3, v * 2.2, 3));
      let fib = f1 * .5 + f2 * .32 + f3 * .18;
      let cr = 0;
      for (const k of cracks) {
        const t = (v - k.v0) / k.len; if (t < 0 || t > 1) continue;
        const cx = k.x + (n(v * 6, k.x, 0) - .5) * 9, dx = Math.min(Math.abs(i - cx), Math.abs(i - cx - w), Math.abs(i - cx + w));
        cr = Math.max(cr, (1 - sm(0, k.wd * (.4 + .6 * Math.sin(t * Math.PI)), dx)) * Math.sin(t * Math.PI));
      }
      const lt = mix(.92, 1.06, big);
      let r = mix(156, 82, fib) * lt, g = mix(147, 75, fib) * lt, bb = mix(134, 66, fib) * lt;
      let kn = 0; for (const q of knots) { const dx = Math.min(Math.abs(i - q.x), w - Math.abs(i - q.x)), dy = (j - q.y) / 2.2; kn = Math.max(kn, 1 - sm(q.r * .35, q.r, Math.hypot(dx, dy))); }
      fib = clamp(fib + kn * .5, 0, 1); r *= 1 - kn * .45; g *= 1 - kn * .5; bb *= 1 - kn * .55;
      r = mix(r, mix(132, 96, fib), stain * .55); g = mix(g, mix(100, 72, fib), stain * .55); bb = mix(bb, mix(76, 56, fib), stain * .55);
      r *= 1 - cr * .8; g *= 1 - cr * .82; bb *= 1 - cr * .84;
      const o = (j * w + i) * 4;
      im.data[o] = r; im.data[o + 1] = g; im.data[o + 2] = bb; im.data[o + 3] = 255;
      const hv = 140 + (f2 * .55 + f3 * .45) * 90 - cr * 140 - kn * 40;
      bm.data[o] = bm.data[o + 1] = bm.data[o + 2] = hv; bm.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0); y.putImageData(bm, 0, 0);
    return { map: tex(c, true), bump: tex(b, false) };
  }

  /* Packed Highveld earth: red-brown with soft dust drifts. Large, low-contrast variation only. */
  function earth(seed) {
    const w = 512, c = cv(w, w), x = c.getContext('2d'), im = x.createImageData(w, w), n = noise(seed), n2 = noise(seed + 9);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const u = i / w, v = j / w;
      const a = n(u * 4, v * 4, 4) * .6 + n2(u * 12, v * 12, 12) * .3 + n(u * 32, v * 32, 32) * .1, d = sm(.55, .8, n2(u * 3, v * 3, 3));
      const o = (j * w + i) * 4;
      im.data[o] = mix(mix(126, 150, a), 176, d * .5); im.data[o + 1] = mix(mix(96, 116, a), 146, d * .5); im.data[o + 2] = mix(mix(72, 88, a), 116, d * .5); im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0); return tex(c, true);
  }

  /* Galvanised steel: hot-dip spangle (crystal patches a few cm across, each a touch brighter or duller). */
  function galv(seed) {
    const w = 512, c = cv(w, w), r = cv(w, w), x = c.getContext('2d'), y = r.getContext('2d');
    const im = x.createImageData(w, w), rm = y.createImageData(w, w), G = 14, cell = w / G, n = noise(seed);
    const pts = []; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) pts.push([(i + .15 + .7 * n(i * 3.3, j * 7.1)) * cell, (j + .15 + .7 * n(i * 5.9, j * 2.3)) * cell, n(i * 1.7, j * 9.4), n(i * 8.1, j * 4.4) * 6.283]);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const ci = Math.floor(i / cell), cj = Math.floor(j / cell); let best = 1e9, sec = 1e9, bp = null;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const gi = (ci + di + G) % G, gj = (cj + dj + G) % G, p = pts[gj * G + gi];
        const px = p[0] + (ci + di - gi) * cell, py = p[1] + (cj + dj - gj) * cell, d = (i - px) ** 2 + (j - py) ** 2;
        if (d < best) { sec = best; best = d; bp = p; } else if (d < sec) sec = d;
      }
      const edge = sm(0, 6, Math.sqrt(sec) - Math.sqrt(best));
      const dir = Math.cos(bp[3]) * (i / w) + Math.sin(bp[3]) * (j / w);
      const k = (.9 + bp[2] * .12 + (dir * 40 % 1) * .015) * mix(.94, 1, edge);
      const o = (j * w + i) * 4, val = 196 * k;
      im.data[o] = val; im.data[o + 1] = val * 1.01; im.data[o + 2] = val * 1.025; im.data[o + 3] = 255;
      const rv = (.42 + (1 - bp[2]) * .26) * 255; rm.data[o] = rm.data[o + 1] = rm.data[o + 2] = rv; rm.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0); y.putImageData(rm, 0, 0);
    return { map: tex(c, true), rough: tex(r, false) };
  }

  /* Bull + level line Path2D from their traced logo (bull.js), x right, y down, width wd. */
  function bullPath(cx, cy, wd) {
    const P = new Path2D();
    window.VK_BULL.shapes.forEach(sh => [sh.o, ...sh.h].forEach(loop => { loop.forEach(([x, y], i) => i ? P.lineTo(cx + x * wd, cy - y * wd) : P.moveTo(cx + x * wd, cy - y * wd)); P.closePath(); }));
    return P;
  }

  /* Sawn plank, weathered, with the bull and VOERKRAAL burnt in (char core, scorched halo). */
  function plank(word, w = 1024, h = 256, seed = 5) { return tex(plankCanvas(word, w, h, seed, true), true); }
  /* The plank plus a glow map of its brand (black elsewhere), so the red brand can glow like a hot iron mark. */
  function plankGlow(word, w = 1024, h = 256, seed = 5) {
    const c = plankCanvas(word, w, h, seed, true), g = cv(w, h), gx = g.getContext('2d');
    gx.fillStyle = '#000'; gx.fillRect(0, 0, w, h);
    const t = cv(w, h), tx = t.getContext('2d'); tx.drawImage(c.brandMask, 0, 0); tx.globalCompositeOperation = 'source-in'; tx.fillStyle = 'rgb(255,92,40)'; tx.fillRect(0, 0, w, h);
    gx.filter = `blur(${h * .02}px)`; gx.globalAlpha = .7; gx.drawImage(t, 0, 0); gx.filter = 'none'; gx.globalAlpha = 1; gx.drawImage(t, 0, 0);
    return { map: tex(c, true), glow: tex(g, true) };
  }
  function plankCanvas(word, w = 1024, h = 256, seed = 5, brand = true) {
    const c = cv(w, h), x = c.getContext('2d'), im = x.createImageData(w, h), n = noise(seed), n2 = noise(seed + 3);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = i / w, v = j / h;
      const warp = n(u * 3, v * 2) * 1.4 + n2(u * 9, v * 3) * .35;
      const ring = (v * 6 + warp + u * .15) % 1, late = sm(.55, .95, ring) * (1 - sm(.95, 1, ring));
      const fib = n2(u * 60, v * 40) * .5 + n(u * 18, v * 90) * .5;
      const k = clamp(late * .5 + fib * .25 + warp * .1, 0, 1), wx = mix(.94, 1.04, n(u * 2, v * 1.5));
      const o = (j * w + i) * 4;
      im.data[o] = mix(184, 122, k) * wx; im.data[o + 1] = mix(166, 106, k) * wx; im.data[o + 2] = mix(142, 88, k) * wx; im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    // edge shading so the plank reads thick
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,240,215,.18)'); gr.addColorStop(.08, 'rgba(0,0,0,0)'); gr.addColorStop(.9, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(40,24,12,.35)');
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
    if (!brand) return c;
    // the brand: bull on the left, word on the right
    const lay = cv(w, h), lx = lay.getContext('2d');
    const bw2 = h * 1.25, wordW = w * .52, gap = w * .03, total = bw2 + gap + wordW, x0 = (w - total) / 2;
    lx.fillStyle = '#fff'; lx.fill(bullPath(x0 + bw2 / 2, h * .5, bw2), 'evenodd');
    if (word && word.naturalWidth) { const wh = wordW * word.naturalHeight / word.naturalWidth; lx.drawImage(word, x0 + bw2 + gap, h * .52 - wh / 2, wordW, wh); }
    const burn = (blur, col, alpha) => { const t = cv(w, h), tx = t.getContext('2d'); tx.filter = blur ? `blur(${blur}px)` : 'none'; tx.drawImage(lay, 0, 0); tx.filter = 'none';
      tx.globalCompositeOperation = 'source-in'; tx.fillStyle = col; tx.fillRect(0, 0, w, h); x.globalAlpha = alpha; x.drawImage(t, 0, 0); x.globalAlpha = 1; };
    // (11 Dec ~21:05, Arne) the brand is in their logo's ember red, not black char: a scorched halo, a dark-red burnt edge, red core
    burn(h * .06, 'rgb(96,48,26)', .5);    // scorch halo
    burn(h * .015, 'rgb(110,30,12)', .85); // burnt edge
    burn(0, 'rgb(186,58,24)', .95);        // ember-red core
    c.brandX = [x0 / w, (x0 + total) / w]; c.brandMask = lay;
    return c;
  }

  /* Soft sky environment for reflections (no image): day = Highveld blue over warm haze, night = navy over ember dusk. */
  function env(renderer, night) {
    const s = new T.Scene(), g = new T.SphereGeometry(40, 32, 16);
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: {
      top: { value: new T.Color(night ? 0x0d1424 : 0x6f9fd4) }, hor: { value: new T.Color(night ? 0x8a4a2a : 0xf3e6cf) }, bot: { value: new T.Color(night ? 0x0b0d12 : 0x6a5a48) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 top, hor, bot; varying vec3 vP; void main(){ float y = vP.y; vec3 c = y > 0. ? mix(hor, top, pow(smoothstep(0.,1.,y), .6)) : mix(hor, bot, smoothstep(0., .25, -y)); gl_FragColor = vec4(c,1.); }' });
    s.add(new T.Mesh(g, m));
    // a bright sky panel and a sun patch give metal its strip highlights
    const pm = new T.MeshBasicMaterial({ color: night ? 0x3a4a6a : 0xffffff }), sun = new T.MeshBasicMaterial({ color: night ? 0xffa060 : 0xfff3dc });
    const p1 = new T.Mesh(new T.PlaneGeometry(30, 8), pm); p1.position.set(0, 18, -10); p1.lookAt(0, 0, 0); s.add(p1);
    const p2 = new T.Mesh(new T.SphereGeometry(night ? 3 : 2.2, 16, 8), sun); p2.position.set(night ? -10 : 18, night ? 3 : 20, night ? -30 : 12); s.add(p2);
    const pm2 = new T.PMREMGenerator(renderer), rt = pm2.fromScene(s, .03); pm2.dispose(); g.dispose(); m.dispose();
    return rt.texture;
  }

  /* A real pole is never a perfect cylinder: a slight bow, a lumpy girth and a gentle taper (unit radius/height, centred). */
  function poleGeo(seed) {
    const g = new T.CylinderGeometry(1, 1.06, 1, 22, 26), p = g.attributes.position, n = noise(seed), dir = n(3.3, 1.1) * 6.283;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = y + .5, r = Math.hypot(x, z);
      if (r < 1e-4) { p.setX(i, Math.cos(dir) * .3 * Math.sin(Math.PI * t)); p.setZ(i, Math.sin(dir) * .3 * Math.sin(Math.PI * t)); continue; }
      const a = Math.atan2(z, x), k = 1 + (n(a * 1.27 + 9, t * 3.1, 0) - .5) * .14 + (n(a * 3.8 + 2, t * 11, 0) - .5) * .05;
      const bow = .3 * Math.sin(Math.PI * t) + (n(t * 2.3, 5.5) - .5) * .12;
      p.setX(i, x * k + Math.cos(dir) * bow); p.setZ(i, z * k + Math.sin(dir) * bow);
    }
    g.computeVertexNormals(); return g;
  }

  function loadTex(url) {
    return new Promise(res => new T.TextureLoader().load(url, t => { t.colorSpace = T.SRGBColorSpace; res(t); }, undefined, () => res(null)));
  }

  window.VKMat = { pole, poleGeo, earth, galv, plank, plankGlow, plankCanvas, env, loadTex, bullPath, noise, sm, clamp, mix };
})();
