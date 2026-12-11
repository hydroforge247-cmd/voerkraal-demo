/* Hero: "Kom kuier in die kraal". You stand inside a round kraal of weathered gum poles (real-time three.js).
   Each opening in the palisade looks out onto a real part of Voerkraal (their own photos): the sunset over the
   veld, a platter, the jungle gym, the bar under the red trusses... Their bull and wordmark are burnt into the
   plank over the first opening. Scroll walks you round the inside of the kraal (pure function of scroll,
   reversible, damped ~6/s); drag looks round freely. Day = high Highveld sun and pole shadows on the earth;
   night = dusk sky and the glow of a fire in the middle of the kraal. */
(function () {
  'use strict';
  const T = window.THREE, M = window.VKMat;
  const { sm, clamp, mix } = M;
  // bay photos round the kraal, clockwise from the first opening: [day, night]
  const BAYS = [['sunset', 'sunset'], ['pillow', 'pillow'], ['bar', 'bar'], ['stoep', 'building'],
    ['field', 'field'], ['party', 'party'], ['building', 'stoep'], ['duskstoep', 'duskstoep']];
  const N = BAYS.length, STEP = Math.PI * 2 / N, RW = 4.2, RP = 5.6, EYE = 1.5;
  const HW = .75, SILL = .5, LINTEL = 2.25, PH0 = -.3, PH = 2.9;   // hatch half width, sill/lintel heights, photo panel bottom/height
  const at = (th, r, y) => new T.Vector3(Math.sin(th) * r, y, -Math.cos(th) * r);

  window.VKKraal = function () {
    let glowBase = .38, R, scene, cam, canvas, sun, hemi, fire, skyU, envDay, envNight, poleMats = [], panels = [], plankMat, floorMat;
    let W = 1, H = 1, active = true, raf = 0, last = 0, night = false, tier = 'high', phone = false, lost = false;
    let p = 0, pPrev = 0, yawS = 0, drag = 0, ptr = { x: 0, y: 0, sx: 0, sy: 0 };
    const tex = {};
    const rnd = (() => { let s = 7; return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296; })();

    function poles() {
      const geos = [M.poleGeo(3), M.poleGeo(9), M.poleGeo(17)];
      const lists = [[], [], []];
      const add = (th, r, y0, y1, rad, k) => lists[(k == null ? Math.floor(rnd() * 3) : k)].push({ th, r, y0, y1, rad });
      for (let b = 0; b < N; b++) {
        const c = b * STEP, hj = (HW + .13) / RW;
        // jamb posts either side of the opening
        add(c - hj, RW, 0, 2.95, .13, 0); add(c + hj, RW, 0, 2.95, .13, 1);
        // palisade wall to the next opening
        const a0 = c + (HW + .27) / RW, a1 = c + STEP - (HW + .27) / RW, n = Math.max(1, Math.round((a1 - a0) * RW / .2));
        for (let i = 0; i <= n; i++) add(a0 + (a1 - a0) * i / n, RW + (rnd() - .5) * .04, 0, 2.4 + rnd() * .34, .078 + rnd() * .03);
        // under the sill and over the lintel
        const m = Math.round(2 * HW / .2);
        for (let i = 0; i <= m; i++) { const th = c - HW / RW + (2 * HW / RW) * i / m;
          add(th, RW + (rnd() - .5) * .03, 0, SILL - .02, .08 + rnd() * .025);
          add(th, RW + (rnd() - .5) * .03, LINTEL - .02, 2.66 + rnd() * .22, .08 + rnd() * .025); }
      }
      const rails = [];
      for (let b = 0; b < N; b++) {
        const c = b * STEP, hj = (HW + .13) / RW;
        rails.push([at(c - hj, RW - .15, SILL + .02), at(c + hj, RW - .15, SILL + .02), .075]);
        rails.push([at(c - hj, RW - .15, LINTEL - .05), at(c + hj, RW - .15, LINTEL - .05), .075]);
        // binding rails along the palisade between openings (low and high), on the inside
        const n0 = c + hj, n1 = c + STEP - hj;
        rails.push([at(n0, RW - .15, .42), at(n1, RW - .15, .42), .065]);
        rails.push([at(n0, RW - .15, 1.92), at(n1, RW - .15, 1.92), .065]);
      }
      const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(), col = new T.Color();
      lists.forEach((L, k) => {
        const im = new T.InstancedMesh(geos[k], poleMats[k], L.length + (k === 2 ? rails.length : 0));
        im.castShadow = im.receiveShadow = true;
        L.forEach((o, i) => {
          const h = o.y1 - o.y0; e.set((rnd() - .5) * .04, rnd() * 6.28, (rnd() - .5) * .04); q.setFromEuler(e);
          s.set(o.rad, h, o.rad); m4.compose(at(o.th, o.r, o.y0 + h / 2), q, s); im.setMatrixAt(i, m4);
          const v = .84 + rnd() * .22; im.setColorAt(i, col.setRGB(v * (1 + (rnd() - .5) * .05), v, v * (1 + (rnd() - .5) * .06)));
        });
        if (k === 2) rails.forEach(([A, B, rad], j) => {
          const d = new T.Vector3().subVectors(B, A), len = d.length(); q.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
          const tw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), rnd() * 6); q.multiply(tw);
          s.set(rad, len + .22, rad); m4.compose(A.clone().add(B).multiplyScalar(.5), q, s); im.setMatrixAt(L.length + j, m4);
          const v = .8 + rnd() * .2; im.setColorAt(L.length + j, col.setRGB(v, v * .98, v * .95));
        });
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        scene.add(im);
      });
    }

    /* each opening looks onto its own photo, on a curved panel behind the wall, clipped to its own sector
       (so neighbouring photos can never show through the wrong opening) */
    function panel(b) {
      const c = b * STEP, seg = 28, pos = [], uv = [], idx = [];
      const ang = 1.2 * PH / RP;   // the photo (6:5) keeps its own shape: no stretch; narrower than a bay, so photos never overlap
      for (let i = 0; i <= seg; i++) {
        const th = c - ang / 2 + ang * i / seg, u = i / seg;
        for (const [y, v] of [[PH0, 0], [PH0 + PH, 1]]) { const P = at(th, RP, y); pos.push(P.x, P.y, P.z); uv.push(u, v); }
      }
      for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      const m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { map: { value: tex[BAYS[b][0]] }, uG: { value: 0 }, uMul: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        // night: a truthful dusk relight of a daylight photo (darker, cooler, a touch less colour); dusk photos stay as shot
        fragmentShader: `precision highp float; uniform sampler2D map; uniform float uG, uMul; varying vec2 vUv;
          void main(){ vec3 c = texture2D(map, vUv).rgb; float l = dot(c, vec3(.2126,.7152,.0722));
            c = mix(c, vec3(l), .35 * uG); c *= mix(vec3(1.), vec3(.2,.235,.4), uG);
            gl_FragColor = vec4(c * uMul, 1.);
            #include <colorspace_fragment>
          }` });
      const mesh = new T.Mesh(g, m); scene.add(mesh); panels.push(m);
    }

    function build() {
      scene = new T.Scene();
      // sky dome (also what shows over the palisade)
      skyU = { top: { value: new T.Color() }, hor: { value: new T.Color() }, bot: { value: new T.Color() } };
      const sky = new T.Mesh(new T.SphereGeometry(40, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: skyU,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'precision highp float; uniform vec3 top, hor, bot; varying vec3 vP; void main(){ float y = vP.y; vec3 c = y > 0. ? mix(hor, top, pow(smoothstep(0.,.55,y), .75)) : mix(hor, bot, smoothstep(0., .2, -y)); gl_FragColor = vec4(c,1.); }' }));
      scene.add(sky);

      const P = [M.pole(11), M.pole(23), M.pole(37)];
      P.forEach(t => { t.map.repeat.set(1, 1.4); t.bump.repeat.set(1, 1.4); });
      poleMats = P.map(t => new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 2.2, roughness: .92, metalness: 0, envMapIntensity: .35 }));
      poles();

      const et = M.earth(3); et.repeat.set(3, 3);
      floorMat = new T.MeshStandardMaterial({ map: et, roughness: 1, envMapIntensity: .2 });
      const floor = new T.Mesh(new T.CircleGeometry(RW + .2, 64), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

      for (let b = 0; b < N; b++) panel(b);

      // their brand burnt into a plank over the first opening
      const pg = M.plankGlow(tex.word);
      plankMat = new T.MeshStandardMaterial({ map: pg.map, emissiveMap: pg.glow, emissive: 0xffffff, emissiveIntensity: .4, roughness: .88, envMapIntensity: .3 });
      const side = new T.MeshStandardMaterial({ color: 0x8a7a66, roughness: .9 });
      const pl = new T.Mesh(new T.BoxGeometry(1.9, .46, .05), [side, side, side, side, plankMat, side]);
      const pp = at(0, RW - .2, LINTEL + .3); pl.position.copy(pp); pl.lookAt(0, pp.y, 0); pl.castShadow = pl.receiveShadow = true; scene.add(pl);
      // two galvanised coach bolts holding it
      const boltM = new T.MeshStandardMaterial({ color: 0xb8bcbf, metalness: .9, roughness: .45 });
      [-.84, .84].forEach(dx => { const bo = new T.Mesh(new T.CylinderGeometry(.022, .022, .012, 16), boltM); bo.rotation.x = Math.PI / 2;
        const g = new T.Group(); g.position.copy(pp); g.lookAt(0, pp.y, 0); bo.position.set(dx, 0, .03); g.add(bo); scene.add(g); });

      sun = new T.DirectionalLight(0xfff1dc, 2.8); sun.castShadow = true;
      sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 3;
      const sc = sun.shadow.camera; sc.left = sc.bottom = -5.2; sc.right = sc.top = 5.2; sc.near = 1; sc.far = 24; sc.updateProjectionMatrix();
      scene.add(sun, sun.target);
      hemi = new T.HemisphereLight(0xcfe0f4, 0x8a6a4c, .9); scene.add(hemi);
      fire = new T.PointLight(0xffa860, 0, 12, 1.5); fire.position.set(0, .55, .2); scene.add(fire);
      cam = new T.PerspectiveCamera(50, 1, .05, 80);
    }

    function setTheme(n) {
      night = n; if (R) R.shadowMap.needsUpdate = true;
      skyU.top.value.set(n ? 0x0a1322 : 0x8db3dc); skyU.hor.value.set(n ? 0x3a3c58 : 0xf2e8d6); skyU.bot.value.set(n ? 0x14110f : 0x6b5a46);
      scene.environment = n ? envNight : envDay;
      sun.intensity = n ? .55 : 3.3; sun.color.set(n ? 0x9db4e0 : 0xfff1dc);
      // day sun: high, from the right of the first opening, so the front wall is lit across its poles
      const az = n ? -2.2 : 1.15, el = n ? .9 : .78; sun.position.set(Math.sin(az) * Math.cos(el) * 12, Math.sin(el) * 12, -Math.cos(az) * Math.cos(el) * 12);
      hemi.intensity = n ? .4 : .55; hemi.color.set(n ? 0x3a4e78 : 0xcfe0f4); hemi.groundColor.set(n ? 0x2a1a10 : 0x8a6a4c);
      fire.intensity = n ? 7 : 0; glowBase = n ? 1.05 : .38;
      R.toneMappingExposure = n ? 1.05 : 1;
      const DUSK = ['sunset', 'duskstoep', 'building'];
      panels.forEach((m, b) => { const k = BAYS[b][n ? 1 : 0]; if (tex[k]) m.uniforms.map.value = tex[k]; m.uniforms.uG.value = n && !DUSK.includes(k) ? 1 : 0; m.uniforms.uMul.value = n ? .92 : 1; });
      draw(performance.now(), true);
    }

    function resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      if (Math.abs(w - W) < 1 && Math.abs(h - H) < 1) return; W = w; H = h;
      R.setSize(W, H, false); cam.aspect = W / H;
      phone = W / H < 1.05;
      // lens shift (like a tilt-shift camera): the openings sit in the upper part of the screen, the words below, and the poles stay upright
      // (11 Dec ~19:45) desktop shift lowered (.34 -> .2): the closer camera had put the VOERKRAAL sign under the menu bar
      const f0 = phone ? 60 : clamp(56 - (W / H - 1.4) * 8, 44, 56), k = phone ? .3 : .2;  // phone .42 -> .3 (11 Dec ~19:55): the closer camera had lifted the sign under the header
      cam.fov = 2 * Math.atan(Math.tan(f0 * Math.PI / 360) * (1 + k)) * 180 / Math.PI;
      cam.setViewOffset(W, H * (1 + k), 0, H * k, W, H); cam.updateProjectionMatrix();
    }

    function draw(t, force) {
      if (lost) return;
      const dt = Math.min(.05, Math.max(0, (t - last) / 1000)); last = t;
      resize();
      // scroll chapters: hold on each opening, then walk round to the next (0 -> 3)
      const cf = clamp(p * 3.3, 0, 3), k = Math.floor(cf), f = cf - k, base = (k + sm(.3, .85, f)) * STEP;
      // a look-around drag fades out once the page scrolls again, so every opening still comes to rest in the middle
      if (p !== pPrev) drag *= Math.exp(-dt * 4); pPrev = p;
      const target = base + drag + Math.sin(t / 4000) * .012;
      const kd = 1 - Math.exp(-dt * 6); yawS += (target - yawS) * (force ? 1 : kd);
      ptr.sx += (ptr.x - ptr.sx) * kd; ptr.sy += (ptr.y - ptr.sy) * kd;
      // (11 Dec ~19:25, Arne: too much floor, bring it closer) the camera stands nearer the openings: bigger photos, a narrower turn
      const yaw = yawS + ptr.sx * .02, orbit = phone ? .5 : -.6;
      const pos = at(yaw, orbit, EYE), look = at(yaw, RW, EYE + (phone ? .12 : .1) + ptr.sy * .08);
      cam.position.copy(pos); cam.lookAt(look);
      if (night) fire.intensity = 7 * (1 + Math.sin(t / 530) * .035 + Math.sin(t / 211 + 1.3) * .02);
      // the red brand breathes slowly, like a branding iron mark that is still warm
      if (plankMat) plankMat.emissiveIntensity = glowBase * (.82 + .18 * (.5 + .5 * Math.sin(t / 1400)));
      R.render(scene, cam);
    }
    // phones: full rate while the camera is travelling, every other frame once it has settled (the idle sway is slow)
    let odd = false;
    // frame-time watch: while the camera moves, a frame slower than ~45 fps on average for a second drops the pixel ratio a step (never below 1)
    let ema = 16.7, slowFor = 0, lastT = 0;
    function adapt(t, moving) {
      const d = lastT ? t - lastT : 16.7; lastT = t; if (!moving || d > 200) { slowFor = 0; return; }
      ema += (d - ema) * .1; slowFor = ema > 22 ? slowFor + d : 0;
      const pr = R.getPixelRatio(); if (slowFor > 1000 && pr > 1.01) { R.setPixelRatio(Math.max(1, pr - .25)); W = 0; slowFor = 0; ema = 16.7; }
    }
    function loop(t) { raf = 0; if (!active) return; odd = !odd;
      const moving = Math.abs(yawS - lastYaw) >= .00006, still = phone && !moving; lastYaw = yawS;  // (11 Dec ~21:05) was .0004: the tail of every turn ran at half rate and juddered
      adapt(t, moving); if (!still || odd) draw(t); raf = requestAnimationFrame(loop); }
    let lastYaw = 0;

    return {
      async init(cv, tr, isNight) {
        canvas = cv; tier = tr;
        R = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
        // (11 Dec ~22:00, Arne: still choppy on the phone after the 1.5 bump) phones back to 1.25; every device then steps itself down if frames run slow
        R.setPixelRatio(Math.min(devicePixelRatio || 1, tier === 'low' ? 1 : (tier === 'high' && !(canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1.05)) ? 1.5 : 1.25));
        R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping;
        R.shadowMap.enabled = true; R.shadowMap.type = canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1.05 ? T.PCFShadowMap : T.PCFSoftShadowMap;  // phones: plain PCF, much cheaper per pixel
        // nothing in the kraal moves, so its shadows are drawn once (and again on a theme change), not every frame
        R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = true;
        canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; canvas.dispatchEvent(new CustomEvent('vk-lost', { bubbles: true })); });
        // (11 Dec) the GPU can hand the context back (busy shared-memory GPU, many 3D tabs): three.js re-uploads everything, so carry on in 3D
        canvas.addEventListener('webglcontextrestored', () => { lost = false; canvas.dispatchEvent(new CustomEvent('vk-back', { bubbles: true })); });
        W = H = 0; phone = canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1.05;
        const names = [...new Set(BAYS.flat())];
        const word = new Image(); word.src = (window.VK_ASSET || (s => s))('img/word.png');
        await Promise.all([...names.map(n => M.loadTex((window.VK_ASSET || (s => s + '?v=1122'))('img/k/' + n + '.webp')).then(t => { tex[n] = t; if (t) t.anisotropy = R.capabilities.getMaxAnisotropy(); })),
          word.decode ? word.decode().catch(() => {}) : 0]);
        tex.word = word;
        build();
        envDay = M.env(R, false); envNight = M.env(R, true);
        resize(); setTheme(isNight);
        R.compile(scene, cam);
        // (11 Dec ~21:45, Arne: hero choppy on the phone) three.js only uploads a texture when its mesh first comes into view, so every turn to a new
        // opening stalled ~80 ms uploading a 2048 px photo; upload every map now, while the loader is still up
        scene.traverse(o => { const ms = o.material ? [].concat(o.material) : []; ms.forEach(m => ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'alphaMap'].forEach(k => { if (m[k] && m[k].isTexture) R.initTexture(m[k]); })); });
        Object.values(tex).forEach(t => { if (t && t.isTexture) R.initTexture(t); });
        last = performance.now(); draw(last, true);
        return true;
      },
      setProgress(v) { p = v; },
      setActive(a) { if (a === active) return; active = a; if (a && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } },
      start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } },
      setTheme,
      setPointer(x, y) { ptr.x = x; ptr.y = y; },
      dragBy(px) { drag -= px / Math.max(1, W) * (cam.fov * cam.aspect * Math.PI / 180) * .9; },
      chapters: 4
    };
  };
})();
