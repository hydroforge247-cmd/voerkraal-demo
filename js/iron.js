/* Hero: a branding iron with their bull as its head brands a wooden Plankie board.
   three.js r159, real time. Scroll drives the press (pure function of scroll, reversible);
   taps add extra brands (time based). Wood is procedural in the shader (highp, sin-free hash). */
(function () {
  'use strict';
  const T = window.THREE;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  const GLSL_NOISE = `
    float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
      return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
    float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a*vn(p); p = p*2.03 + 7.1; a *= .5; } return s; }
    vec3 heatRamp(float t){
      t = clamp(t, 0., 1.);
      vec3 c = mix(vec3(0.), vec3(.55,.04,.0), smoothstep(0.,.35,t));
      c = mix(c, vec3(1.,.32,.03), smoothstep(.3,.7,t));
      c = mix(c, vec3(1.,.72,.32), smoothstep(.68,1.,t));
      return c;
    }`;

  function Iron() {
    let R, scene, cam, group, boardMesh, iron, headMat, rodMat, heatLight, warmLight, sun, hemi, halo, smokeTex, canvas, tier;
    let W = 1, H = 1, active = true, raf = 0, last = 0, night = false;
    let p = 0, pS = 0, ptr = { x: 0, y: 0, sx: 0, sy: 0 };
    const U = { uBurn: { value: null }, uScrollBurn: { value: 0 }, uScrollGlow: { value: 0 }, uTapGlow: { value: 0 }, uSize: { value: new T.Vector2(1, 1) } };
    const HU = { uHeat: { value: 1 } };
    const BOARD = { x0: 0, x1: 0, z0: 0, z1: 0, top: 0 };
    const BW = 2.35; // bull width on the board, world units
    const taps = [];
    let tap = null, tapGlowT = 99;
    const smoke = [];
    let bullPts = [];
    const BRAND = { x: -0.5, z: 0.05 };
    let burnCv, burnCx, burnTex;

    /* ---------- board: one-piece Plankie with a handle and a hang hole ---------- */
    function boardShape() {
      const s = new T.Shape(), r = .3, L = -2.5, Rr = 2.5, B = -1.25, Tt = 1.25, hw = .42, he = 3.55, f = .2;
      s.moveTo(L + r, B); s.lineTo(Rr - r, B); s.quadraticCurveTo(Rr, B, Rr, B + r);
      s.lineTo(Rr, -hw - f); s.quadraticCurveTo(Rr, -hw, Rr + f, -hw); s.lineTo(he - hw, -hw);
      s.absarc(he - hw, 0, hw, -Math.PI / 2, Math.PI / 2, false);
      s.lineTo(Rr + f, hw); s.quadraticCurveTo(Rr, hw, Rr, hw + f); s.lineTo(Rr, Tt - r);
      s.quadraticCurveTo(Rr, Tt, Rr - r, Tt); s.lineTo(L + r, Tt); s.quadraticCurveTo(L, Tt, L, Tt - r);
      s.lineTo(L, B + r); s.quadraticCurveTo(L, B, L + r, B);
      const hole = new T.Path(); hole.absarc(he - hw, 0, .16, 0, Math.PI * 2, true); s.holes.push(hole);
      return s;
    }

    function makeBoard() {
      const g = new T.ExtrudeGeometry(boardShape(), { depth: .2, bevelEnabled: true, bevelThickness: .035, bevelSize: .035, bevelSegments: 3, curveSegments: 28 });
      g.rotateX(-Math.PI / 2);                      // shape y -> world -z, extrusion -> up
      g.translate(-.525, .035, 0);                  // centre the board incl. handle; bottom on y=0
      g.computeBoundingBox();
      const bb = g.boundingBox; BOARD.x0 = bb.min.x; BOARD.x1 = bb.max.x; BOARD.z0 = bb.min.z; BOARD.z1 = bb.max.z; BOARD.top = bb.max.y;
      const pos = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - BOARD.x0) / (BOARD.x1 - BOARD.x0), (pos.getZ(i) - BOARD.z0) / (BOARD.z1 - BOARD.z0));
      uv.needsUpdate = true;
      U.uSize.value.set(BOARD.x1 - BOARD.x0, BOARD.z1 - BOARD.z0);
      const m = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5, metalness: 0, envMapIntensity: .7, clearcoat: .35, clearcoatRoughness: .4 });
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, U);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBUv; varying float vSide;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvBUv = uv; vSide = 1. - step(.98, normal.y);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBUv; varying float vSide; uniform sampler2D uBurn; uniform float uScrollBurn, uScrollGlow, uTapGlow; uniform vec2 uSize;' + GLSL_NOISE)
          .replace('#include <map_fragment>', `#include <map_fragment>
            vec2 wp = vBUv * uSize;                                   // world units, x along the grain
            // edge-grain board: glued strips of slightly different timber, long fibres, sparse growth lines
            float sy = wp.y * 2.35 + vn(vec2(wp.x * .08, 3.)) * .25;
            float sid = floor(sy), sf = fract(sy);
            float tone = h21(vec2(sid, 7.)), tone2 = h21(vec2(sid, 19.));
            float warp = fbm(vec2(wp.x * .09 + sid * 3.1, sf * 1.3 + sid));
            float ring = sf * (3. + tone2 * 5.) + warp * 1.6;
            float g = fract(ring);
            float late = smoothstep(.78, .95, g) * (1. - smoothstep(.96, 1., g)) * (.5 + tone2 * .5);
            float fib = vn(vec2(wp.x * 2.4, wp.y * 300.)) * .6 + vn(vec2(wp.x * .9, wp.y * 120.)) * .4;
            float glue = smoothstep(.035, 0., min(sf, 1. - sf));
            vec3 light = vec3(.80, .64, .47), dark = vec3(.60, .44, .30);
            vec3 base = mix(light, dark, tone * .75);
            vec3 wood = base * (1. - late * .2 - (fib - .5) * .09 - glue * .1) * (.95 + warp * .1);
            wood *= mix(1., .9, vSide); wood = mix(wood, vec3(dot(wood, vec3(.33))), .12 * vSide);                              // end grain and edges a touch darker
            diffuseColor.rgb = wood * wood * 1.05;                     // to linear
            vec4 bm = texture2D(uBurn, vBUv);
            float ch = clamp(bm.r * uScrollBurn + bm.b, 0., 1.);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.5, .36, .25), smoothstep(.02, .5, ch));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .008, .006), smoothstep(.5, .97, ch));
            float bg = bm.r * uScrollGlow + bm.g * uTapGlow;`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + late * .12 + ch * .4, 0., 1.);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += heatRamp(bg * .72) * smoothstep(.1, .9, bg) * 1.7;');
      };
      boardMesh = new T.Mesh(g, m); boardMesh.castShadow = true; boardMesh.receiveShadow = true;
      return boardMesh;
    }

    /* ---------- iron: extruded bull head, cross bar, rod, wooden handle ---------- */
    function heatMat(base, falloff) {
      const m = new T.MeshStandardMaterial({ color: base, roughness: .5, metalness: .85, envMapIntensity: 1 });
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, HU);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; uniform float uHeat;' + GLSL_NOISE)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            float k = uHeat * (1. - smoothstep(0., ${falloff.toFixed(2)}, vH));
            totalEmissiveRadiance += heatRamp(k * .7) * smoothstep(.04, .6, k) * 1.25;
            diffuseColor.rgb *= 1. - .6 * smoothstep(.2, .6, k);`);
      };
      return m;
    }

    function makeIron() {
      const g = new T.Group();
      const shapes = window.VK_BULL.shapes.map(sh => {
        const s = new T.Shape(sh.o.map(([x, y]) => new T.Vector2(x * BW, y * BW)));
        sh.h.forEach(h => s.holes.push(new T.Path(h.map(([x, y]) => new T.Vector2(x * BW, y * BW)))));
        return s;
      });
      const hg = new T.ExtrudeGeometry(shapes, { depth: .16, bevelEnabled: true, bevelThickness: .014, bevelSize: .008, bevelSegments: 1, curveSegments: 4 });
      hg.rotateX(-Math.PI / 2); hg.translate(0, .014, 0);   // face at y=0, bull up = -z
      headMat = heatMat(0x2e2a27, .24);
      const head = new T.Mesh(hg, headMat); head.castShadow = true; g.add(head);
      rodMat = heatMat(0x34302c, .9);
      // a forged cross bar welded across the back of the head, two struts, then the rod
      const asp = window.VK_BULL.aspect * BW;
      const oz = -asp * .05, at = (geo, x, y) => { geo.translate(x, y, oz); return geo; };
      const bar = new T.Mesh(at(new T.BoxGeometry(BW * .62, .07, .07), 0, .2), rodMat); bar.castShadow = true; g.add(bar);
      [-.26, .26].forEach(sx => { const st = new T.Mesh(at(new T.CylinderGeometry(.03, .03, .2, 10), sx * BW * .9, .1), rodMat); st.castShadow = true; g.add(st); });
      const rod = new T.Mesh(at(new T.CylinderGeometry(.045, .045, 3.1, 14), 0, 1.75), rodMat); rod.castShadow = true; g.add(rod);
      const handle = new T.Mesh(new T.CylinderGeometry(.11, .1, 1.0, 20), new T.MeshStandardMaterial({ color: 0x5a3a22, roughness: .6, metalness: 0 }));
      handle.position.set(0, 3.55, -asp * .05); handle.castShadow = true; g.add(handle);
      const ferrule = new T.Mesh(new T.CylinderGeometry(.12, .12, .1, 20), new T.MeshStandardMaterial({ color: 0x8b8780, roughness: .35, metalness: 1 }));
      ferrule.position.set(0, 3.03, -asp * .05); g.add(ferrule);
      return g;
    }

    /* ---------- burn canvas in board uv space: R = scroll brand, G = latest tap glow, B = tap brands ---------- */
    function bullPath(cx, cz) {
      const sx = burnCv.width / (BOARD.x1 - BOARD.x0), sz = burnCv.height / (BOARD.z1 - BOARD.z0);
      const P = new Path2D();
      window.VK_BULL.shapes.forEach(sh => [sh.o, ...sh.h].forEach(loop => {
        loop.forEach(([x, y], i) => {
          const wx = cx + x * BW, wz = cz - y * BW;
          const u = (wx - BOARD.x0) * sx, v = burnCv.height - (wz - BOARD.z0) * sz;   // canvas top = v 1 (flipY)
          i ? P.lineTo(u, v) : P.moveTo(u, v);
        }); P.closePath();
      }));
      return P;
    }
    function stampInto(P, rgb, core) {
      const c = burnCx;
      c.globalCompositeOperation = 'lighter';
      c.filter = 'blur(7px)'; c.fillStyle = `rgba(${rgb},.38)`; c.fill(P, 'evenodd');
      c.filter = 'blur(2.5px)'; c.fillStyle = `rgba(${rgb},.45)`; c.fill(P, 'evenodd');
      c.filter = 'blur(.8px)'; c.fillStyle = `rgba(${rgb},${core})`; c.fill(P, 'evenodd');
      c.filter = 'none';
    }
    function redrawBurn() {
      burnCx.globalCompositeOperation = 'source-over'; burnCx.fillStyle = '#000'; burnCx.fillRect(0, 0, burnCv.width, burnCv.height);
      stampInto(bullPath(BRAND.x, BRAND.z), '255,0,0', .9);
      taps.forEach((t, i) => { stampInto(bullPath(t.x, t.z), '0,0,255', .85); if (i === taps.length - 1 && t.live) stampInto(bullPath(t.x, t.z), '0,255,0', .9); });
      burnTex.needsUpdate = true;
    }

    /* ---------- smoke ---------- */
    function makeSmokeTex() {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
      for (let i = 0; i < 9; i++) {
        const px = 64 + (Math.random() - .5) * 34, py = 64 + (Math.random() - .5) * 34, r = 26 + Math.random() * 26;
        const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      }
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
    }
    function emit(n, cx, cz) {
      for (let k = 0; k < n; k++) {
        let s = smoke.find(q => q.age >= q.life); if (!s) { if (smoke.length > 70) return;
          s = { sp: new T.Sprite(new T.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })) }; s.sp.renderOrder = 5; scene.add(s.sp); smoke.push(s); }
        const pt = bullPts[(Math.random() * bullPts.length) | 0];
        s.x = cx + pt[0] * BW; s.z = cz - pt[1] * BW; s.y = BOARD.top + .02;
        s.vx = (Math.random() - .5) * .1; s.vz = (Math.random() - .5) * .1; s.vy = .35 + Math.random() * .3;
        s.age = 0; s.life = 2.2 + Math.random() * 1.4; s.seed = Math.random() * 6.28; s.rot = Math.random() * 6.28;
        s.sp.material.rotation = s.rot;
      }
    }
    function stepSmoke(dt) {
      const col = night ? [0.78, 0.74, 0.72] : [0.92, 0.9, 0.88];
      smoke.forEach(s => {
        if (s.age >= s.life) { s.sp.visible = false; return; }
        s.age += dt; const a = s.age / s.life;
        s.vx += Math.cos(s.seed + s.age * 1.7) * .12 * dt; s.vz += Math.sin(s.seed * 1.3 + s.age * 1.3) * .08 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vy *= 1 - .25 * dt;
        const sz = .22 + a * 1.5; s.sp.scale.set(sz, sz, 1); s.sp.position.set(s.x, s.y, s.z);
        s.sp.material.opacity = Math.sin(Math.PI * Math.min(1, a * 1.1)) * (night ? .32 : .42);
        s.sp.material.color.setRGB(col[0], col[1], col[2]); s.sp.material.rotation = s.rot + a * .6; s.sp.visible = true;
      });
    }

    /* ---------- environment for the steel: a soft studio made of gradients ---------- */
    function makeEnv() {
      const es = new T.Scene();
      const sg = new T.SphereGeometry(20, 32, 16), cols = [];
      for (let i = 0; i < sg.attributes.position.count; i++) { const y = sg.attributes.position.getY(i) / 20; const c = new T.Color().setRGB(mix(.18, .95, sm(-.3, .9, y)), mix(.14, .86, sm(-.3, .9, y)), mix(.11, .74, sm(-.3, .9, y))); cols.push(c.r, c.g, c.b); }
      sg.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      es.add(new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      const box = (w, h, x, y, z, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k * .93, k * .82), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
      box(12, 6, -8, 12, 6, 3.2); box(6, 10, 14, 4, -4, 1.6); box(8, 3, 0, 3, -15, 1.2);
      const pm = new T.PMREMGenerator(R); const rt = pm.fromScene(es, .02); pm.dispose(); return rt.texture;
    }

    /* ---------- camera fit ---------- */
    const camA = new T.Vector3(), camB = new T.Vector3(), look = new T.Vector3();
    function poses() {
      const a = W / H, portrait = a < .9;
      // distance that fits the board's width (phones: the main board, handle may run off) in the frame
      const fitW = portrait ? 6.3 : 10.2, vf = T.MathUtils.degToRad(cam.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * a);
      const d = (fitW / 2) / Math.tan(hf / 2) * (portrait ? 1 : 1.0);
      const dd = Math.max(d, portrait ? 11 : 9.5);
      camA.set(portrait ? .4 : 1.2, dd * .5, dd * .86); camB.set(portrait ? 0 : -.4, dd * 1.08, dd * .38);
      return portrait;
    }
    let portrait = false;
    function size() {
      W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
      R.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); portrait = poses();
    }

    /* ---------- theme ---------- */
    function setTheme(n) {
      night = n;
      hemi.intensity = n ? .32 : 1.05; hemi.color.set(n ? 0x8fa3c8 : 0xfff3e0); hemi.groundColor.set(n ? 0x1a1410 : 0x8a6a4a);
      sun.intensity = n ? .55 : 2.3; sun.color.set(n ? 0x9fb4e0 : 0xfff1dc);
      warmLight.intensity = n ? 14 : 0; scene.environmentIntensity = n ? .35 : 1;
      boardMesh.material.envMapIntensity = n ? .25 : .7; headMat.envMapIntensity = rodMat.envMapIntensity = n ? .45 : 1;
      R.toneMappingExposure = n ? 1.05 : 1.0;
    }

    /* ---------- tap to brand ---------- */
    const rc = new T.Raycaster(), v2 = new T.Vector2();
    function tapAt(clientX, clientY) {
      if (tap && tap.t < 1.7) return false;
      const r = canvas.getBoundingClientRect(); v2.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height * 2 - 1));
      rc.setFromCamera(v2, cam); const hit = rc.intersectObject(boardMesh)[0];
      if (!hit || hit.face.normal.y < .9) return false;
      const x = clamp(hit.point.x, BOARD.x0 + 1, BOARD.x1 - 1.6), z = clamp(hit.point.z, BOARD.z0 + .7, BOARD.z1 - .7);
      tap = { x, z, t: 0, stamped: false };
      return true;
    }

    /* ---------- frame ---------- */
    const pose = { x: 0, y: 0, z: 0, rx: 0, rz: 0 };
    function scrollPose(q, time) {
      const hover = BOARD.top + 1.5 + Math.sin(time * 1.3) * .05;
      const down = sm(.2, .4, q), up = sm(.55, .74, q);
      pose.x = BRAND.x + up * 7; pose.z = BRAND.z - up * 2;
      pose.y = mix(hover, BOARD.top - .004, down) + up * 6 * up; pose.up = up;
      pose.rz = .06 * (1 - down) + up * .35; pose.rx = .5 * (1 - down) - up * .2;
    }
    function frame(now) {
      raf = 0; if (!active) return;
      const dt = Math.min(.05, Math.max(0, (now - (last || now)) / 1000)); last = now; const time = now / 1000;
      pS += (p - pS) * (1 - Math.exp(-9 * dt));               // ease toward the scroll
      ptr.sx += (ptr.x - ptr.sx) * (1 - Math.exp(-4 * dt)); ptr.sy += (ptr.y - ptr.sy) * (1 - Math.exp(-4 * dt));
      const q = pS;
      scrollPose(q, time);
      let x = pose.x, y = pose.y, z = pose.z, rx = pose.rx, rz = pose.rz;
      // tap override: fly over, press, hold, lift back
      if (tap) {
        tap.t += dt; const t = tap.t;
        const w = sm(0, .45, t) * (1 - sm(1.25, 1.75, t)), press = sm(.4, .62, t) * (1 - sm(1.05, 1.3, t));
        const ty = mix(BOARD.top + 1.3, BOARD.top - .004, press);
        x = mix(x, tap.x, w); z = mix(z, tap.z, w); y = mix(y, ty, w); rx = mix(rx, 0, w); rz = mix(rz, 0, w);
        if (!tap.stamped && t > .62) { tap.stamped = true; taps.forEach(o => o.live = false); taps.push({ x: tap.x, z: tap.z, live: true }); if (taps.length > 10) taps.shift(); redrawBurn(); tapGlowT = 0; emit(14, tap.x, tap.z); }
        if (t > .62 && t < 1.1) emit(dt * 30 > Math.random() ? 1 : 0, tap.x, tap.z);
        if (t > 1.8) tap = null;
      }
      iron.position.set(x, y, z); iron.rotation.set(rx, 0, rz);
      iron.visible = pose.up < .98 || !!tap;
      tapGlowT += dt; U.uTapGlow.value = Math.exp(-tapGlowT * .55) * sm(0, .1, tapGlowT);
      U.uScrollBurn.value = sm(.37, .52, q);
      const sg = sm(.38, .47, q) * (1 - sm(.56, .88, q)); U.uScrollGlow.value = sg;
      // the brand smokes while it is hot (also while you sit still)
      if (sg > .2 && Math.random() < sg * dt * 26) emit(1, BRAND.x, BRAND.z);
      stepSmoke(dt);
      // hot head lights the wood under it
      const gap = Math.max(0, y - BOARD.top);
      heatLight.position.set(x, BOARD.top + .25 + gap * .6, z); heatLight.intensity = (night ? 9 : 5) * Math.exp(-gap * 1.1) + U.uTapGlow.value * 3 + sg * 4;
      halo.position.set(x, y + .06, z); halo.material.opacity = (night ? .55 : .22) * (iron.visible ? 1 : 0); halo.scale.setScalar(BW * 1.25);
      // camera: 3/4 view -> top-down as the brand is left behind; pointer adds a little parallax
      const c = sm(.5, .9, q);
      cam.position.lerpVectors(camA, camB, c); cam.position.x += ptr.sx * .6; cam.position.y += ptr.sy * .3;
      look.set(portrait ? -.3 : -1.55 + c * .9, BOARD.top + (portrait ? -1.25 + c * .55 : .2), portrait ? .15 : -.05); cam.lookAt(look);
      group.rotation.y = ptr.sx * .05;
      R.render(scene, cam);
      raf = requestAnimationFrame(frame);
    }

    return {
      async init(cv, tr, isNight) {
        canvas = cv; tier = tr; night = isNight;
        R = new T.WebGLRenderer({ canvas, antialias: tier !== 'low', alpha: true, powerPreference: 'high-performance' });
        R.setPixelRatio(Math.min(devicePixelRatio || 1, tier === 'high' ? 1.5 : tier === 'mid' ? 1.25 : 1));
        R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping;
        R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
        scene = new T.Scene(); scene.environment = makeEnv();
        cam = new T.PerspectiveCamera(30, 1, .1, 100);
        group = new T.Group(); scene.add(group);
        hemi = new T.HemisphereLight(0xfff3e0, 0x8a6a4a, 1); scene.add(hemi);
        sun = new T.DirectionalLight(0xfff1dc, 2.3); sun.position.set(-5, 11, 6); sun.castShadow = true;
        const sms = tier === 'low' ? 512 : 1024; sun.shadow.mapSize.set(sms, sms); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
        Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, near: 1, far: 30 }); scene.add(sun);
        warmLight = new T.PointLight(0xffa860, 0, 18, 1.6); warmLight.position.set(-4, 5, 3); scene.add(warmLight);
        heatLight = new T.PointLight(0xff6a1c, 0, 3.2, 2); scene.add(heatLight);
        burnCv = document.createElement('canvas'); burnCv.width = 1024; burnCv.height = 512; burnCx = burnCv.getContext('2d');
        burnTex = new T.CanvasTexture(burnCv); burnTex.colorSpace = T.NoColorSpace; burnTex.anisotropy = R.capabilities.getMaxAnisotropy(); U.uBurn.value = burnTex;
        group.add(makeBoard());
        // soft contact shadow + a shadow catcher so the board sits on the page
        const catcher = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: .2 })); catcher.rotation.x = -Math.PI / 2; catcher.receiveShadow = true; group.add(catcher);
        const ao = document.createElement('canvas'); ao.width = 256; ao.height = 128; const ax = ao.getContext('2d');
        const ag = ax.createRadialGradient(128, 64, 10, 128, 64, 128); ag.addColorStop(0, 'rgba(0,0,0,.5)'); ag.addColorStop(.55, 'rgba(0,0,0,.22)'); ag.addColorStop(1, 'rgba(0,0,0,0)');
        ax.setTransform(1, 0, 0, .5, 0, 32); ax.fillStyle = ag; ax.fillRect(0, 0, 256, 256);
        const aoM = new T.Mesh(new T.PlaneGeometry(7.6, 3.6), new T.MeshBasicMaterial({ map: new T.CanvasTexture(ao), transparent: true, depthWrite: false }));
        aoM.rotation.x = -Math.PI / 2; aoM.position.set(-.1, .002, 0); group.add(aoM);
        iron = makeIron(); group.add(iron);
        const hc = document.createElement('canvas'); hc.width = hc.height = 128; const hx = hc.getContext('2d');
        const hg = hx.createRadialGradient(64, 64, 4, 64, 64, 64); hg.addColorStop(0, 'rgba(255,140,60,.9)'); hg.addColorStop(.4, 'rgba(255,90,20,.3)'); hg.addColorStop(1, 'rgba(255,60,0,0)');
        hx.fillStyle = hg; hx.fillRect(0, 0, 128, 128);
        halo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(hc), blending: T.AdditiveBlending, depthWrite: false, transparent: true })); group.add(halo);
        smokeTex = makeSmokeTex();
        bullPts = []; window.VK_BULL.shapes.forEach(sh => sh.o.forEach((pt, i) => { if (i % 3 === 0) bullPts.push(pt); }));
        redrawBurn(); setTheme(night); size();
        new ResizeObserver(() => { const w = canvas.clientWidth, h = canvas.clientHeight; if (Math.abs(w - W) > 1 || Math.abs(h - H) > 120) size(); }).observe(canvas);
        canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); active = false; document.documentElement.classList.add('no3d'); });
        R.compile(scene, cam); scrollPose(0, 0); iron.position.set(pose.x, pose.y, pose.z); R.render(scene, cam);   // warm up before the loader lifts
      },
      setProgress(v) { p = v; },
      setActive(a) { if (a === active && raf) return; active = a; if (a && !raf) { last = 0; raf = requestAnimationFrame(frame); } },
      setPointer(x, y) { ptr.x = x; ptr.y = y; },
      setTheme,
      tap: tapAt
    };
  }
  window.VKIron = Iron;
})();
