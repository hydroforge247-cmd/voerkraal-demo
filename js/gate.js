/* "Open the gate": a galvanised farm gate hung on weathered gum posts in the kraal fence, in real-time 3D.
   Behind it is their real place: their own photo, projected from the camera onto a ground plane and a far plane
   (camera projection), so when you walk through, the lawn and the building keep their true perspective.
   Scroll drives it (reversible): the slide bolt draws back, the drop rod lifts, both leaves swing away on their
   hinges with weight (a damped spring, a small overshoot and settle; closing they knock softly against the stop),
   then you walk through the gateway into the place. */
(function () {
  'use strict';
  const T = window.THREE, M = window.VKMat;
  const { sm, clamp } = M;
  const PX = 1.64, LW = 1.6, LH = 1.42, LY = .1;           // hinge x, leaf width/height, leaf bottom
  // (11 Dec ~20:00, Arne: poles bend and it looks flat walking in) the camera walks half as far and a gentle zoom gives the
  // rest of the push: a zoom from where the photo was taken never distorts it, a long walk smears everything off the ground plane
  const CAM0 = new T.Vector3(0, 1.6, 6.2), CAM1 = new T.Vector3(0, 1.58, 3.95), ZOOM = .2;
  const PFOV = 52, PASP = 4 / 3;

  window.VKGate = function () {
    let R, scene, cam, proj, canvas, sun, hemi, back, front, envDay, envNight, projMat, shadowMat, galvMat, poleMats;
    let stoepWall = null, fov0 = 50, leaves = [], leafAO = [], bolt, drop, W = 0, H = 0, active = false, raf = 0, last = 0, night = false, lost = false;
    let q = 0, ang = 0, vel = 0, camT = 0;
    const tex = {};

    function projector() {
      proj = new T.PerspectiveCamera(PFOV, PASP, .1, 100); proj.position.copy(CAM0); proj.lookAt(CAM0.x, CAM0.y, -30); proj.updateMatrixWorld(); proj.updateProjectionMatrix();
      const pv = new T.Matrix4().multiplyMatrices(proj.projectionMatrix, proj.matrixWorldInverse);
      projMat = new T.ShaderMaterial({ uniforms: { uMap: { value: null }, uPV: { value: pv }, uMul: { value: 1 }, uBlur: { value: 1 } },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `precision highp float; uniform sampler2D uMap; uniform mat4 uPV; uniform float uMul, uBlur; varying vec3 vW;
          void main(){ vec4 c = uPV * vec4(vW, 1.); vec2 uv = clamp(c.xy / c.w * .5 + .5, .001, .999);
            gl_FragColor = vec4(texture2D(uMap, uv, uBlur).rgb * uMul, 1.);
            #include <colorspace_fragment>
          }` });
      const ground = new T.Mesh(new T.PlaneGeometry(80, 44), projMat); ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -14); scene.add(ground);
      const far = new T.Mesh(new T.PlaneGeometry(160, 70), projMat); far.position.set(0, 33, -36); scene.add(far);
      // night photo: the building and its stoep pillars stand on a wall along the stoep front (measured from where the pillar
      // feet meet the ground in the photo), so they stay upright instead of being painted onto the lawn
      stoepWall = new T.Mesh(new T.PlaneGeometry(23, 7), projMat); stoepWall.position.set(-1.52, 3.5, -8.0); stoepWall.rotation.y = -60.6 * Math.PI / 180; stoepWall.visible = false; scene.add(stoepWall);
      shadowMat = new T.ShadowMaterial({ opacity: .42 });
      const catcher = new T.Mesh(new T.PlaneGeometry(26, 16), shadowMat); catcher.rotation.x = -Math.PI / 2; catcher.position.set(0, .004, -2); catcher.receiveShadow = true; scene.add(catcher);
    }

    let aoTex = null;
    function ao(x, z, sx, sz, k) {
      if (!aoTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const x2 = c.getContext('2d'), gr = x2.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.35, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x2.fillStyle = gr; x2.fillRect(0, 0, 128, 128); aoTex = new T.CanvasTexture(c); }
      const m = new T.Mesh(new T.PlaneGeometry(sx, sz), new T.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: k, depthWrite: false, color: 0x000000 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, .006, z); m.renderOrder = 1; scene.add(m); return m;
    }
    function cyl(a, b, r, mat, seg = 16) {
      const d = new T.Vector3().subVectors(b, a), len = d.length(), m = new T.Mesh(new T.CylinderGeometry(r, r, len, seg, 1), mat);
      m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.castShadow = true; m.receiveShadow = true; return m;
    }
    const V = (x, y, z = 0) => new T.Vector3(x, y, z);

    /* one leaf: bent-tube outer frame (rounded corners), three rails, a mid stay and a brace, built at its hinge */
    function leaf(side) {
      const g = new T.Group(), s = side;   // s = 1 left leaf (extends +x), -1 right leaf (extends -x)
      const rr = .09, x0 = .04, x1 = LW - .02, y0 = 0, y1 = LH;
      const path = new T.CurvePath(), L = (a, b) => path.add(new T.LineCurve3(a, b)), Q = (a, c, b) => path.add(new T.QuadraticBezierCurve3(a, c, b));
      L(V(x0, y0 + rr), V(x0, y1 - rr)); Q(V(x0, y1 - rr), V(x0, y1), V(x0 + rr, y1)); L(V(x0 + rr, y1), V(x1 - rr, y1)); Q(V(x1 - rr, y1), V(x1, y1), V(x1, y1 - rr));
      L(V(x1, y1 - rr), V(x1, y0 + rr)); Q(V(x1, y0 + rr), V(x1, y0), V(x1 - rr, y0)); L(V(x1 - rr, y0), V(x0 + rr, y0)); Q(V(x0 + rr, y0), V(x0, y0), V(x0, y0 + rr));
      const frame = new T.Mesh(new T.TubeGeometry(path, 220, .025, 16, true), galvMat); frame.castShadow = frame.receiveShadow = true; g.add(frame);
      [.36, .71, 1.06].forEach(y => g.add(cyl(V(x0, y), V(x1, y), .0165, galvMat)));
      g.add(cyl(V(LW * .5, y0), V(LW * .5, y1), .0165, galvMat));
      g.add(cyl(V(x0 + .02, y0 + .03), V(LW * .5 - .02, y1 - .03), .0165, galvMat));
      // hinge collars round the hinge stile
      [.2, 1.22].forEach(y => { const c = new T.Mesh(new T.CylinderGeometry(.036, .036, .085, 20), galvMat); c.position.set(x0, y, 0); c.castShadow = true; g.add(c); });
      if (s === 1) { // slide bolt on the left leaf's free stile
        bolt = new T.Group();
        const rod = cyl(V(0, 0), V(.34, 0), .012, galvMat); bolt.add(rod);
        const knob = cyl(V(.05, 0), V(.05, 0, .09), .009, galvMat); bolt.add(knob);
        const ball = new T.Mesh(new T.SphereGeometry(.018, 16, 10), galvMat); ball.position.set(.05, 0, .09); bolt.add(ball);
        bolt.position.set(LW - .22, .88, .045); g.add(bolt);
        [LW - .2, LW - .08].forEach(x => { const gd = new T.Mesh(new T.BoxGeometry(.035, .05, .05), galvMat); gd.position.set(x, .88, .028); gd.castShadow = true; g.add(gd); });
      } else {       // drop rod on the right leaf, near its free stile
        drop = new T.Group();
        drop.add(cyl(V(0, -.1), V(0, .62), .012, galvMat));
        drop.add(cyl(V(0, .62), V(0, .62, .1), .011, galvMat));
        drop.position.set(LW - .1, 0, .04); g.add(drop);
        [.12, .5].forEach(y => { const gd = new T.Mesh(new T.TorusGeometry(.02, .006, 8, 16), galvMat); gd.rotation.x = Math.PI / 2; gd.position.set(LW - .1, y, .04); g.add(gd); });
        // the keeper the bolt slides into
        const kp = new T.Mesh(new T.TorusGeometry(.022, .007, 8, 16), galvMat); kp.rotation.y = Math.PI / 2; kp.position.set(LW - .04, .88, .045); g.add(kp);
      }
      const pivot = new T.Group(); pivot.position.set(-s * PX, LY, 0); if (s === -1) g.scale.x = -1; pivot.add(g); scene.add(pivot);
      return pivot;
    }

    function posts() {
      const geos = [M.poleGeo(5), M.poleGeo(13), M.poleGeo(29)];
      const add = (x, h, r, k) => { const m = new T.Mesh(geos[k % 3], poleMats[k % 3]); m.scale.set(r, h, r); m.position.set(x, h / 2 - .05, 0); m.rotation.y = x * 3.1; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
      [-1, 1].forEach(s => {
        add(s * (PX + .13), 2.15, .13, s > 0 ? 0 : 1); ao(s * (PX + .13), 0, .9, .9, .55);
        // gudgeons: a bolt through the post with the hinge pin up into the collar
        [.2, 1.22].forEach(y => { scene.add(cyl(V(s * (PX + .02), LY + y, 0), V(s * (PX + .26), LY + y, 0), .019, galvMat));
          const nut = new T.Mesh(new T.CylinderGeometry(.03, .03, .025, 6), galvMat); nut.rotation.z = Math.PI / 2; nut.position.set(s * (PX + .275), LY + y, 0); scene.add(nut); });
        // the kraal fence running off either side: posts and three gum rails
        // (11 Dec ~20:10, Arne: "looks a little flat on the sides") the fence no longer runs dead straight across the photo:
        // like a real round kraal it curves away from the gate posts into the distance, so walking in, the near posts
        // slide past the far ones and both sides get true depth
        const pts = [[PX + .13, 0], [3.5, -.45], [5.1, -1.45], [6.4, -2.9], [7.3, -4.7], [7.9, -6.8], [8.2, -9.2]];
        for (let i = 1; i < pts.length; i++) { const [x, z] = pts[i]; const m = add(s * x, 1.75, .105, i); m.position.z = z; ao(s * x, z, .75, .75, .5); }
        const up = V(0, 1, 0);
        for (let i = 0; i < pts.length - 1; i++) [.42, .9, 1.38].forEach((y, k) => {
          const a = V(s * (pts[i][0] + (i ? 0 : .07)), y + (i % 2 ? .012 : 0), pts[i][1] - .13), b = V(s * pts[i + 1][0], y + (k - 1) * .01, pts[i + 1][1] - .13);
          const m = new T.Mesh(geos[(k + i + 1) % 3], poleMats[(k + i + 1) % 3]);
          m.scale.set(.058, a.distanceTo(b) + .12, .058); m.position.copy(a).add(b).multiplyScalar(.5);
          m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize()); m.rotateY(k * 2.1 + i); m.castShadow = m.receiveShadow = true; scene.add(m); });
      });
    }

    function build() {
      scene = new T.Scene();
      projector();
      const G = M.galv(7);
      G.map.repeat.set(14, 3); G.rough.repeat.set(14, 3);
      galvMat = new T.MeshStandardMaterial({ map: G.map, roughnessMap: G.rough, color: 0xb4b9bc, metalness: 1, roughness: .85, envMapIntensity: 1.25 });
      const P = [M.pole(51), M.pole(63), M.pole(77)];
      poleMats = P.map(t => { t.map.repeat.set(1, 1.1); t.bump.repeat.set(1, 1.1); return new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 2.4, roughness: .92, envMapIntensity: .3 }); });
      leaves = [leaf(1), leaf(-1)];
      leafAO = [ao(-PX / 2, 0, PX * 1.15, .55, .28), ao(PX / 2, 0, PX * 1.15, .55, .28)];
      posts();
      sun = new T.DirectionalLight(0xfff2de, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0003; sun.shadow.normalBias = .015; sun.shadow.radius = 2.5;
      const sc = sun.shadow.camera; sc.left = -7; sc.right = 7; sc.top = 6; sc.bottom = -6; sc.near = .5; sc.far = 40; sc.updateProjectionMatrix();
      scene.add(sun, sun.target); sun.target.position.set(0, 0, -1);
      hemi = new T.HemisphereLight(0xdfe9f5, 0x7a6a50, .7); scene.add(hemi);
      back = new T.DirectionalLight(0xffb36a, 0); back.position.set(2, 3, -14); scene.add(back);
      front = new T.DirectionalLight(0xffd2a0, 0); front.position.set(-3, 2.5, 10); scene.add(front);
      cam = new T.PerspectiveCamera(PFOV, 1, .05, 120);
    }

    function setTheme(n) {
      night = n;
      projMat.uniforms.uMap.value = tex[n ? 'night' : 'day']; projMat.uniforms.uMul.value = 1; if (stoepWall) stoepWall.visible = !!n;
      scene.environment = n ? envNight : envDay;
      // day: high sun from the front left (gate lit, shadows fall back across the sand); night: dusk sky fill + the warm windows behind
      sun.position.set(n ? 1.5 : 7, n ? 9 : 8.5, n ? 6 : 1.5); sun.intensity = n ? .28 : 3; sun.color.set(n ? 0x9fb3d8 : 0xfff2de);
      hemi.intensity = n ? .75 : .75; hemi.color.set(n ? 0x7c8db8 : 0xdfe9f5); hemi.groundColor.set(n ? 0x2c2620 : 0x7a6a50);
      back.intensity = n ? 2.2 : 0; front.intensity = n ? .55 : 0;
      shadowMat.opacity = n ? .22 : .42;
      galvMat.envMapIntensity = n ? .8 : 1.1;
      R.toneMappingExposure = n ? 1.1 : 1;
      draw(performance.now(), true);
    }

    function resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (Math.abs(w - W) < 1 && Math.abs(h - H) < 1)) return;
      W = w; H = h; R.setSize(W, H, false); cam.aspect = W / H;
      // fit inside the projected photo like object-fit: cover (never look past its edges)
      fov0 = cam.fov = cam.aspect >= PASP ? 2 * Math.atan(Math.tan(PFOV * Math.PI / 360) * PASP / cam.aspect) * 180 / Math.PI : PFOV;
      cam.updateProjectionMatrix();
    }

    function draw(t, force) {
      if (lost) return;
      const dt = Math.min(.1, Math.max(0, (t - last) / 1000)); last = t; resize();
      // the swing: a weighty damped spring toward the scroll target (rad), with a soft knock on the stop when closing
      const target = sm(.2, .56, q) * 1.78;
      if (force) { ang = target; vel = 0; } else {
        const k = 26, c = 2 * .62 * Math.sqrt(k); let st = Math.ceil(dt / .008); const h = dt / st;
        while (st--) { vel += (k * (target - ang) - c * vel) * h; ang += vel * h; if (ang < 0) { ang = 0; vel = -vel * .25; } }
      }
      const sag = clamp(vel * .006, -.01, .01);
      leaves[0].rotation.set(0, ang, sag); leaves[1].rotation.set(0, -ang * .985, -sag);
      bolt.position.x = LW - .22 - .14 * sm(.05, .14, q);
      drop.position.y = .16 * sm(.1, .19, q) - (1 - sm(.1, .19, q)) * .0;
      // walk through once the gate is well open
      const kk = 1 - Math.exp(-dt * 7); const ct = sm(.46, .97, q); camT += (ct - camT) * (force ? 1 : kk);
      const e = camT * camT * (3 - 2 * camT);
      const op = 1 - Math.min(1, ang / 1.2); leafAO.forEach(m => m.material.opacity = .28 * op);
      projMat.uniforms.uBlur.value = .2 * (1 - sm(0, .6, e));
      cam.position.lerpVectors(CAM0, CAM1, e); cam.position.y += Math.sin(e * Math.PI * 3) * .012 * (1 - e);
      cam.lookAt(0, 1.52 + e * .06, -30);
      const fz = 2 * Math.atan(Math.tan(fov0 * Math.PI / 360) * (1 - ZOOM * e)) * 180 / Math.PI; if (Math.abs(fz - cam.fov) > 1e-4) { cam.fov = fz; cam.updateProjectionMatrix(); }
      R.render(scene, cam);
    }
    function loop(t) { raf = 0; if (!active) return; draw(t); raf = requestAnimationFrame(loop); }

    return {
      async init(cv, tier, isNight) {
        canvas = cv;
        R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        R.setPixelRatio(Math.min(devicePixelRatio || 1, tier === 'high' ? 1.5 : tier === 'mid' ? 1.25 : 1));
        R.outputColorSpace = T.SRGBColorSpace; R.toneMapping = T.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
        canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; canvas.dispatchEvent(new CustomEvent('vk-lost', { bubbles: true })); });
        // (11 Dec) the GPU can hand the context back (busy shared-memory GPU, many 3D tabs): three.js re-uploads everything, so carry on in 3D
        canvas.addEventListener('webglcontextrestored', () => { lost = false; canvas.dispatchEvent(new CustomEvent('vk-back', { bubbles: true })); });
        const A = window.VK_ASSET || (s => s + '?v=1122');
        [tex.day, tex.night] = await Promise.all([M.loadTex(A('img/k/gate-day.webp')), M.loadTex(A('img/k/gate-night.webp'))]);
        [tex.day, tex.night].forEach(t => { if (t) { t.anisotropy = R.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; } });
        build();
        envDay = M.env(R, false); envNight = M.env(R, true);
        // upload both photos now (not only the current theme's), so the first scroll into the gate does not stall on a texture upload
        [tex.day, tex.night].forEach(t => { if (t) R.initTexture(t); });
        resize(); setTheme(isNight); R.compile(scene, cam); last = performance.now(); draw(last, true);
      },
      setProgress(v) { q = v; },
      setActive(a) { if (a === active) return; active = a; if (a && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } },
      setTheme
    };
  };
})();
