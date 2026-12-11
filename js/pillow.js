/* Their real jumping pillow: a damped membrane height-field limited to the pillow (mask from its own colours).
   Press dents it, release lets it spring back; the photo is displaced and shaded by the field. */
(function () {
  'use strict';
  const NX = 120, NY = 90;

  function Pillow(box, img, canvas, counter, hint) {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false });
    if (!gl) { canvas.remove(); return { start() {}, stop() {} }; }
    const h = new Float32Array(NX * NY), v = new Float32Array(NX * NY), m = new Float32Array(NX * NY), force = new Float32Array(NX * NY);
    const bytes = new Uint8Array(NX * NY * 4);
    let running = false, visible = false, down = null, energy = 0, bounces = 0, last = 0, acc = 0;

    // mask: saturated red/yellow/blue in the lower part of the photo (the canopy above is also blue, so stay low)
    (function makeMask() {
      const c = document.createElement('canvas'); c.width = NX; c.height = NY;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, NX, NY);
      const d = x.getImageData(0, 0, NX, NY).data, raw = new Float32Array(NX * NY);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 4, r = d[k], g = d[k + 1], b = d[k + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const y = j / NY, green = g > r + 12 && g > b + 12, sat = mx - mn;
        raw[j * NX + i] = (y > 0.6 && y < 0.95 && sat > 70 && mx > 95 && !green) ? 1 : 0;
      }
      // close small holes (kids and logos on the pillow), then soften the edge
      const tmp = new Float32Array(NX * NY);
      for (let pass = 0; pass < 3; pass++) {
        for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
          let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += raw[(j + b) * NX + i + a];
          tmp[j * NX + i] = s >= 4 ? 1 : 0;
        }
        raw.set(tmp);
      }
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += raw[(j + b) * NX + i + a];
        m[j * NX + i] = s / 9;
      }
    })();

    const vs = 'attribute vec2 p; varying vec2 uv; void main(){ uv = p*0.5+0.5; gl_Position = vec4(p,0.0,1.0); }';
    const fs = `precision highp float; varying vec2 uv; uniform sampler2D tImg, tH; uniform vec2 cell;
      float H(vec2 q){ vec4 t = texture2D(tH, q); return (t.r - 0.5) * 2.0; }
      float M(vec2 q){ return texture2D(tH, q).g; }
      void main(){
        float h = H(uv), m = M(uv);
        vec2 g = vec2(H(uv + vec2(cell.x,0.0)) - H(uv - vec2(cell.x,0.0)), H(uv + vec2(0.0,cell.y)) - H(uv - vec2(0.0,cell.y)));
        vec2 su = uv + vec2(-g.x * 0.010, -h * 0.030 - g.y * 0.006) * m;
        vec3 c = texture2D(tImg, su).rgb;
        float shade = clamp(1.0 + (g.y * 0.85 - g.x * 0.3) * m - max(0.0, -h) * 0.10 * m, 0.8, 1.12);          // far wall of a dent faces the sun, near wall falls in shade
        float spec = pow(max(0.0, g.y * 1.6 - 0.15), 2.0) * 0.05 * m; // vinyl sheen on the rising slope
        gl_FragColor = vec4(c * shade + spec, 1.0);
      }`;
    function sh(t, s) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const tex = (unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    const tImg = tex(0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    const tH = tex(1);
    gl.uniform1i(gl.getUniformLocation(pr, 'tImg'), 0); gl.uniform1i(gl.getUniformLocation(pr, 'tH'), 1);
    gl.uniform2f(gl.getUniformLocation(pr, 'cell'), 1.5 / NX, 1.5 / NY);

    function size() { const r = Math.min(devicePixelRatio || 1, 1.5); canvas.width = Math.round(box.clientWidth * r); canvas.height = Math.round(box.clientHeight * r); gl.viewport(0, 0, canvas.width, canvas.height); draw(); }

    function upload() {
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const s = (NY - 1 - j) * NX + i, k = (j * NX + i) * 4;      // flip rows: field row 0 = top of the photo
        bytes[k] = Math.max(0, Math.min(255, 128 + h[s] * 127)); bytes[k + 1] = m[s] * 255; bytes[k + 2] = 0; bytes[k + 3] = 255;
      }
      gl.activeTexture(gl.TEXTURE1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NX, NY, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    }
    function draw() { upload(); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

    function gauss(cx, cy, r, out, amp) {
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const dx = (i - cx) / r, dy = (j - cy) / (r * 0.55);         // pillow seen at a low angle: dents look flattened
        out[j * NX + i] += amp * Math.exp(-(dx * dx + dy * dy)) * m[j * NX + i];
      }
    }

    function step(dt) {
      const c2 = 900, k = 6, damp = Math.exp(-2.2 * dt);
      energy = 0;
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const s = j * NX + i; if (m[s] < 0.02) { h[s] = 0; v[s] = 0; continue; }
        const lap = h[s - 1] + h[s + 1] + (h[s - NX] + h[s + NX]) * 1.6 - 5.2 * h[s];
        v[s] = (v[s] + (c2 * lap * 0.02 - k * h[s] + force[s]) * dt) * damp;
      }
      for (let s = 0; s < NX * NY; s++) { h[s] = (h[s] + v[s] * dt) * m[s]; energy += Math.abs(h[s]) + Math.abs(v[s]) * 0.05; }
    }

    function tick(now) {
      if (!running) return;
      requestAnimationFrame(tick);
      if (!visible) { last = now; return; }
      const dt = Math.min(0.05, Math.max(0, (now - (last || now)) / 1000)); last = now;
      if (!down && energy < 0.02) return;
      force.fill(0);
      if (down) gauss(down.i, down.j, 6.5, force, -down.f);
      acc += dt; let n = 0;
      while (acc > 1 / 120 && n < 6) { step(1 / 120); acc -= 1 / 120; n++; }
      draw();
    }

    function at(e) {
      const r = canvas.getBoundingClientRect(); const i = (e.clientX - r.left) / r.width * NX, j = (e.clientY - r.top) / r.height * NY;
      const s = Math.floor(j) * NX + Math.floor(i); return { i, j, inside: m[s] > 0.3 };
    }
    function press(i, j, f) {
      down = { i, j, f };
      gauss(i, j, 5.5, v, -1.5);
      energy = 1; bounces++; counter.textContent = bounces + (bounces === 1 ? ' bounce' : ' bounces');
      hint.style.opacity = 0;
    }
    canvas.addEventListener('pointerdown', e => { const a = at(e); if (!a.inside) return; press(a.i, a.j, 9); });
    addEventListener('pointerup', () => { down = null; });
    addEventListener('pointercancel', () => { down = null; });
    canvas.addEventListener('pointermove', e => { if (!down) return; const a = at(e); if (a.inside) { down.i = a.i; down.j = a.j; } });

    size();
    new ResizeObserver(size).observe(box);
    let demo = false;
    new IntersectionObserver(es => es.forEach(en => {
      visible = en.isIntersecting;
      if (visible && !demo) { demo = true; setTimeout(() => { gauss(NX * 0.42, NY * 0.74, 6, v, -2.6); energy = 1; }, 700); }
    }), { rootMargin: '150px' }).observe(box);
    return { start() { if (!running) { running = true; requestAnimationFrame(tick); } }, stop() { running = false; } };
  }
  window.VKPillow = Pillow;
})();
