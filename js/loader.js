/* Loader: a sawn plank, and their brand (the bull and VOERKRAAL) is burnt into it like a hot iron pressed into wood
   as the site really loads: the whole brand scorches in uneven patches, the strokes glow ember-orange where they are
   charring and cool to black, with a few sparks and a wisp of smoke (11 Dec: Arne wanted it burnt in, not a line
   sweeping past the words). The same plank hangs over the first opening of the kraal, so the loader hands off to the hero.
   Runs before three.js: it only needs bull.js, kmat.js (plankCanvas) and word.png. */
(function () {
  'use strict';
  const cv = document.getElementById('ldPlank'), pctEl = document.getElementById('pct'), line = document.getElementById('ldLine');
  if (!cv) return;
  const x = cv.getContext('2d'), M = window.VKMat;
  const A = window.VK_ASSET || (s => s);
  const PW = 768, PH = 192;
  let ready = false, shown = 0, target = 0, done = false, raf = 0, fin = 0, lastK = -1, lastHeat = -1;
  let P, B, brand, th, img, comp, cx, glow, gx, gimg, scorch, sxc, simg;
  const hot = [], sparks = [], smoke = [];

  // smooth value noise (no per-frame grain: the char pattern is fixed, only its depth changes)
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (u, v) => { const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, a = fu * fu * (3 - 2 * fu), b = fv * fv * (3 - 2 * fv);
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };

  const word = new Image(); word.src = A('img/word.png');
  (word.decode ? word.decode() : Promise.resolve()).catch(() => {}).then(() => {
    const plain = M.plankCanvas(null, PW, PH, 5, false), branded = M.plankCanvas(word, PW, PH, 5, true);
    P = plain.getContext('2d').getImageData(0, 0, PW, PH).data; B = branded.getContext('2d').getImageData(0, 0, PW, PH).data;
    brand = new Float32Array(PW * PH); th = new Float32Array(PW * PH);
    for (let y = 0, i = 0; y < PH; y++) for (let X = 0; X < PW; X++, i++) {
      const o = i * 4, lp = P[o] * .3 + P[o + 1] * .59 + P[o + 2] * .11, lb = B[o] * .3 + B[o + 1] * .59 + B[o + 2] * .11;
      const d = Math.min(1, Math.max(0, (lp - lb) / 70)); brand[i] = d;
      // where the iron bites first: broad uneven patches plus finer variation, a slight lean from the middle out
      th[i] = Math.min(1, Math.max(0, vnoise(X / 70, y / 40) * .62 + vnoise(X / 17, y / 13) * .28 + Math.abs(X / PW - .5) * .2));
      if (d > .5 && (i % 9) === 0) hot.push(i);
    }
    comp = document.createElement('canvas'); comp.width = PW; comp.height = PH; cx = comp.getContext('2d'); img = cx.createImageData(PW, PH);
    glow = document.createElement('canvas'); glow.width = PW; glow.height = PH; gx = glow.getContext('2d'); gimg = gx.createImageData(PW, PH);
    scorch = document.createElement('canvas'); scorch.width = PW; scorch.height = PH; sxc = scorch.getContext('2d'); simg = sxc.createImageData(PW, PH);
    ready = true; cv.classList.add('on');
  });

  // how far a pixel has charred at overall progress k (0..1)
  const charAt = (k, t) => Math.min(1, Math.max(0, (k * 1.2 - t * .8) / .4));
  function burn(k, heat) {
    const d = img.data, g = gimg.data, h = simg.data;
    for (let i = 0, o = 0; i < brand.length; i++, o += 4) {
      const b = brand[i];
      if (b < .01) { d[o] = P[o]; d[o + 1] = P[o + 1]; d[o + 2] = P[o + 2]; d[o + 3] = 255; g[o + 3] = 0; h[o + 3] = 0; continue; }
      const c = charAt(k, th[i]), m = c * c * (3 - 2 * c);
      d[o] = P[o] + (B[o] - P[o]) * m; d[o + 1] = P[o + 1] + (B[o + 1] - P[o + 1]) * m; d[o + 2] = P[o + 2] + (B[o + 2] - P[o + 2]) * m; d[o + 3] = 255;
      // ember: hottest while the stroke is charring, gone once it is black
      const e = b * Math.sin(Math.PI * Math.min(1, c * 1.05)) * heat;
      g[o] = 255; g[o + 1] = 70 + 75 * e | 0; g[o + 2] = 22; g[o + 3] = Math.min(255, e * 190) | 0;
      h[o] = 58; h[o + 1] = 30; h[o + 2] = 14; h[o + 3] = b * m * 255 | 0;  // the browned wood round each stroke
    }
    cx.putImageData(img, 0, 0); gx.putImageData(gimg, 0, 0); sxc.putImageData(simg, 0, 0);
  }

  function draw(t) {
    const r = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h);
    if (!ready) return;
    // the plank sits inside the canvas with room above for sparks and smoke, so nothing is ever clipped
    const pw = w * .9, ph = pw / 4, px = (w - pw) / 2, py = h - ph - h * .06, sx = pw / PW;
    const k = shown / 100, heat = (1 - fin) * (k > 0 ? 1 : 0);
    if (Math.abs(k - lastK) > .002 || Math.abs(heat - lastHeat) > .01) { burn(k, heat); lastK = k; lastHeat = heat; }
    x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = ph * .35; x.shadowOffsetY = ph * .12;
    x.drawImage(comp, px, py, pw, ph); x.restore();
    x.save(); x.beginPath(); x.rect(px, py, pw, ph); x.clip(); x.globalAlpha = .4; x.filter = `blur(${Math.max(2, ph * .06).toFixed(1)}px)`; x.drawImage(scorch, px, py, pw, ph); x.restore();
    // the same warm, oiled tone the plank has over the kraal opening
    x.save(); x.globalCompositeOperation = 'multiply'; x.fillStyle = 'rgb(196,150,112)'; x.fillRect(px, py, pw, ph); x.restore();
    if (heat > .01) {
      // the strokes glow from inside, with a soft bloom round them; it breathes a little like coals
      const fl = .9 + Math.sin(t / 110) * .07 + Math.sin(t / 41) * .03;
      x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = fl;
      x.filter = `blur(${Math.max(3, ph * .05).toFixed(1)}px)`; x.drawImage(glow, px, py, pw, ph);
      x.filter = 'none'; x.globalAlpha = .7 * fl; x.drawImage(glow, px, py, pw, ph);
      x.restore();
    }
    // sparks jump from strokes that are burning right now; smoke curls off them (calm: only a handful)
    if (heat > .2 && hot.length) {
      const pick = () => { for (let n = 0; n < 6; n++) { const i = hot[Math.random() * hot.length | 0], c = charAt(k, th[i]); if (c > .05 && c < .9) return i; } return -1; };
      if (sparks.length < 6 && Math.random() < .1) { const i = pick(); if (i >= 0) sparks.push({ x: px + (i % PW) * sx, y: py + ((i / PW) | 0) * sx, vx: (Math.random() - .5) * 16, vy: -(30 + Math.random() * 40), l: 1 }); }
      if (smoke.length < 8 && Math.random() < .06) { const i = pick(); if (i >= 0) smoke.push({ x: px + (i % PW) * sx, y: py + ((i / PW) | 0) * sx, r: ph * .06, l: 1, d: (Math.random() - .5) * 8 }); }
    }
    x.save();
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i]; s.y -= 18 / 60; s.x += s.d / 60 + Math.sin(t / 600 + i) * .15; s.r += ph * .0025; s.l -= 1 / 150;
      if (s.l <= 0) { smoke.splice(i, 1); continue; }
      const g = x.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r); g.addColorStop(0, `rgba(205,195,185,${.16 * s.l})`); g.addColorStop(1, 'rgba(205,195,185,0)');
      x.fillStyle = g; x.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
    }
    x.globalCompositeOperation = 'lighter';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]; p.x += p.vx / 60; p.y += p.vy / 60; p.vy *= .985; p.l -= 1 / 70;
      if (p.l <= 0 || p.y < 2) { sparks.splice(i, 1); continue; }
      x.fillStyle = `rgba(255,${150 + 80 * p.l | 0},80,${p.l * .9})`; x.beginPath(); x.arc(p.x, p.y, 1.1 + p.l, 0, 6.3); x.fill();
    }
    x.restore();
  }
  function loop(t) {
    raf = 0;
    shown += (target - shown) * .06; if (target - shown < .05) shown = target;
    if (done) fin = Math.min(1, fin + .025);
    pctEl.textContent = Math.round(shown);
    line.textContent = shown >= 99 ? 'Kom kuier' : shown > 55 ? 'Branding the plank' : shown > 15 ? 'Heating the iron' : 'Stoking the fire';
    draw(t);
    if (!(done && fin >= 1 && !smoke.length && !sparks.length)) raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);
  window.VKLoader = {
    set(p) { target = Math.max(target, Math.min(100, p)); },
    // resolves once the brand is fully burnt in and the glow has cooled
    finish() { target = 100; return new Promise(res => { (function w() { if (shown >= 99.9) { done = true; setTimeout(res, 900); } else setTimeout(w, 60); })(); }); }
  };
})();
