(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const A = p => (window.VK_ASSET || (s => s.indexOf('img/k/') === 0 ? s + '?v=1122' : s))(p);  // the single-file demo maps paths to inlined photos
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // Full motion for everyone (house rule): many phones report reduce-motion through battery saver, so it is not read here.

  /* ---------- data: read off their menu card (see studio.json open issues) ---------- */
  const MENU = [
    { id: 'starters', name: 'Starters', img: ['platter', 'A platter of crumbed mushrooms, calamari, chips and dip'], items: [
      ['Halloumi', 75], ['Garlic & Cheese Roll', 45], ['Slakke / Snails', 90], ['Skilpadjie', 49],
      ['Murgbene / Marrow Bones', 55, 'Depending on availability'], ['Skaapstertjies / Lamb Tails (3 pcs)', 79, 'Depending on availability'],
      ['Peri-peri Chicken Livers & Roosterkoek', 69], ['Voerkraal Steak Happie & Roosterkoek', 85, "Steak stukkies in 'n lekker sousie"],
      ['Jalapeño Poppers', 79], ['Crumbed Mushrooms', 65]] },
    { id: 'burgers', name: 'Burgers', img: ['burger', 'A Voerkraal bacon cheese burger with chips and onion rings'], note: 'Beef or chicken, served with chips and onion rings', items: [
      ['Voerkraal Burger', 99], ['Cheese Burger', 109], ['Mushroom Burger', 109], ['Pepper Burger', 109], ['Voerkraal Dagwood & Chips', 120],
      ['Beef Prego', 105], ['Chicken Prego', 80], ['Extra patty', 28], ['Extra bacon', 20], ['Extra avo', 18], ['Extra cheese or egg', 9.99]] },
    { id: 'lekker', name: 'Net Lekker', img: ['ribs', 'Sticky ribs with chips and onion rings on a black plate'], items: [
      ['Voerkraal Plankie', 385, 'For the table'], ['Chicken Strips & Chips', 90], ['Pap & Kalings & Gravy', 109], ['Pap & Skilpadjies & Gravy', 89],
      ['Chicken Livers & Mash/Pap', 90], ['Chicken Schnitzel & Two Sides', 134], ['Crumbed Buffalo Wings (6)', 89], ['Crumbed Buffalo Wings (12)', 169],
      ['Eisbein with One Side', 169], ['Loaded Fries: Cheesy Bacon', 79], ['Loaded Fries: Cheesy Jalapeños', 74], ['Loaded Fries: Cheesy Kalings', 99], ['Loaded Fries: Cheesy Chicken Strips', 99]] },
    { id: 'roosterkoek', name: 'Roosterkoeke', img: ['roosterkoek', 'Roosterkoek with toppings in enamel bowls on a wooden table'], items: [
      ['Plain', 20], ['Jam & Cheese', 42], ['Biltong & Cheese', 99], ['Chicken Mayo', 84], ['Bacon, Feta & Avo', 95]] },
    { id: 'dessert', name: 'Dessert', img: ['sundae', 'A chocolate sundae in a glass on a wooden table'], items: [
      ['Classic Waffle', 39.9], ['Bar-One Waffle', 64.9], ['Malva Poeding', 39], ['Ice-Cream & Chocolate Sauce', 29], ['Melktert', 34]] }
  ];
  // what you see through each opening of the kraal, in the order the scroll walks you round
  const BAYS = [
    ['Sunset over the veld', 'The stoep looks out over open veld, and the sun goes down right there.'],
    ['The jumping pillow', 'Under a big shade on the grass, in sight of the tables. Kids eat half price on Mondays.'],
    ['The bar', 'Under the red roof trusses: something cold for the sunset.'],
    ['The stoep', 'Wooden benches under a high roof, open to the grass.', 'Lights on', 'Open until 22:00, Monday to Saturday. Sundays until 16:00.']
  ];

  /* ---------- tier probe (separate from motion: everyone gets full motion) ---------- */
  // (11 Dec) a tab opened in the background has no frames, so it scored 0 fps and dropped to stills for good: measure only once it is on screen
  const onScreen = () => document.hidden ? new Promise(r => { const h = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', h); r(); } }; document.addEventListener('visibilitychange', h); }) : Promise.resolve();
  async function probe() {
    await onScreen();
    return new Promise(res => {
      let n = 0; const t0 = performance.now();
      (function f(t) { n++; if (t - t0 < 900) requestAnimationFrame(f); else {
        const fps = n / ((t - t0) / 1000), mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4, save = navigator.connection && navigator.connection.saveData;
        let tier = fps > 50 && mem >= 4 && cores >= 4 ? 'high' : fps > 20 ? 'mid' : 'low';  // (11 Dec) probe runs while photos decode, so a real phone dips; only truly weak devices lose the gate
        let lite = null; try { lite = localStorage.getItem('vk-lite'); } catch (e) {}
        if (save || lite === '1') tier = 'low';
        const qt = new URLSearchParams(location.search).get('tier'); if (/^(high|mid|low)$/.test(qt)) tier = qt;  // for testing on slow machines
        root.dataset.tier = tier; res(tier);
      } })(t0);
    });
  }

  /* ---------- boot: hold the loader until every photo is decoded and both 3D scenes have drawn ---------- */
  let hero = null, gate = null;
  const L = window.VKLoader || { set() {}, finish: () => Promise.resolve() };
  const loader = $('#loader');
  function poster(sec, img) { root.classList.add('no3d-' + sec); $(img).hidden = false; }
  function setPosters() { const n = root.dataset.theme === 'night'; $('#heroPoster').src = A('img/k/' + (n ? 'building' : 'sunset') + '.webp'); $('#gatePoster').src = A('img/k/gate-' + (n ? 'night' : 'day') + '.webp'); }
  // a scene that loses its GPU context shows its photo instead
  // (scenes keep running underneath; they draw again if the context comes back)
  addEventListener('vk-lost', e => { if (e.target.id === 'kraal') poster('hero', '#heroPoster'); else poster('gate', '#gatePoster'); }, true);
  addEventListener('vk-back', e => { const h = e.target.id === 'kraal', sec = h ? 'hero' : 'gate'; root.classList.remove('no3d-' + sec); $(h ? '#heroPoster' : '#gatePoster').hidden = true; }, true);
  async function boot() {
    const imgs = $$('img').filter(im => !im.hidden && im.getAttribute('src')), total = imgs.length + 5; let done = 0;
    const bump = () => { done++; L.set(done / total * 100 * .97); };
    const decodes = imgs.map(im => { im.loading = 'eager'; return new Promise(r => { if (im.complete) r(); else { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); } })
      .then(() => Promise.race([im.decode ? im.decode().catch(() => {}) : 0, new Promise(r => setTimeout(r, 4000))])).then(bump); });
    const fonts = (document.fonts ? document.fonts.ready : Promise.resolve()).then(bump);
    let tier = await probe(); if (tier === 'low') { await Promise.all(decodes); tier = await probe(); } bump();  // (11 Dec) first probe runs while photos decode; test again once they are in before dropping the 3D
    const night = root.dataset.theme === 'night', ok3d = tier !== 'low' && window.THREE && window.VKKraal && window.VKGate;
    const mk = async (make, cv, sec, img) => { if (!ok3d) { poster(sec, img); return null; }
      try { const sc = make(); await sc.init($(cv), tier, night); return sc; } catch (e) { console.warn('3D off', e); poster(sec, img); return null; } };
    setPosters();
    hero = await mk(window.VKKraal, '#kraal', 'hero', '#heroPoster'); bump();
    gate = await mk(window.VKGate, '#gate', 'gate', '#gatePoster'); bump();
    await Promise.race([Promise.all([...decodes, fonts]), new Promise(r => setTimeout(r, 60000))]);
    await L.finish();
    loader.classList.add('done'); loader.setAttribute('aria-hidden', 'true'); root.classList.add('ready');
    start();
  }

  /* ---------- theme: pull the cord (only the cord moves), dusk sinks from the top ---------- */
  const cord = $('#cord'), meta = $('meta[name="theme-color"]');
  function label() { const n = root.dataset.theme === 'night'; cord.setAttribute('aria-label', n ? 'Switch to daylight' : 'Switch to evening light'); meta.content = n ? '#121823' : '#f4ede2'; }
  label();
  // 11 Dec: the chain stretches with the finger / mouse / Quest pinch and springs back; pull far enough and the light flips
  const chain = $('.chain', cord), bead = $('.bead', cord), C2 = 70, B = 74, MAX = 46, FLIP = 20;
  let dy = 0, vy = 0, y0 = null, moved = false, skipClick = false, spring = 0;
  const setDy = d => { dy = d; chain.setAttribute('y2', C2 + d); bead.setAttribute('cy', B + d); };
  function springBack() { cancelAnimationFrame(spring);
    (function f() { vy = (vy - dy * .16) * .8; setDy(Math.max(-3, dy + vy));
      if (Math.abs(dy) > .15 || Math.abs(vy) > .15) spring = requestAnimationFrame(f); else setDy(0); })(); }
  cord.addEventListener('pointerdown', e => { if (e.button > 0) return; cancelAnimationFrame(spring); vy = 0; y0 = e.clientY - dy; moved = false; try { cord.setPointerCapture(e.pointerId); } catch (_) {} });
  cord.addEventListener('pointermove', e => { if (y0 === null) return; const raw = Math.max(0, e.clientY - y0);
    if (raw > 4) { moved = true; cord.classList.remove('pulled'); } setDy(MAX * (1 - Math.exp(-raw / MAX))); });
  const release = () => { if (y0 === null) return; y0 = null; if (!moved) { springBack(); return; }
    skipClick = true; setTimeout(() => skipClick = false, 400); const go = dy >= FLIP; vy = -dy * .05; springBack(); if (go) flip(); };
  cord.addEventListener('pointerup', release); cord.addEventListener('pointercancel', release); cord.addEventListener('lostpointercapture', release);
  cord.addEventListener('click', () => { if (skipClick) return;
    cancelAnimationFrame(spring); vy = 7; springBack(); flip(); });  // a tap tugs the chain from its fixed top: it stretches, beads run down, springs back
  function flip() {
    const next = root.dataset.theme === 'night' ? 'day' : 'night';
    const apply = () => { root.dataset.theme = next; try { localStorage.setItem('vk-theme', next); } catch (e) {} label(); setPosters();
      if (hero) hero.setTheme(next === 'night'); if (gate) gate.setTheme(next === 'night'); };
    const b = $('.glass', cord).getBoundingClientRect(); root.style.setProperty('--bx', (b.left + b.width / 2) + 'px'); root.style.setProperty('--by', (b.top + b.height / 2) + 'px');
    setTimeout(() => { if (document.startViewTransition) document.startViewTransition(apply); else apply(); }, 200);
  }

  /* ---------- glide: every in-page link eases to its spot, interruptible ---------- */
  let glideRaf = 0;
  function glide(y) {
    cancelAnimationFrame(glideRaf);
    const y0 = scrollY, dy = y - y0, dur = Math.min(1300, 700 + Math.abs(dy) * .05), t0 = performance.now();
    const stop = () => { cancelAnimationFrame(glideRaf); off(); };
    const off = () => { removeEventListener('wheel', stop); removeEventListener('touchstart', stop); };
    addEventListener('wheel', stop, { passive: true }); addEventListener('touchstart', stop, { passive: true });
    (function f(t) { const k = Math.min(1, (t - t0) / dur), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      scrollTo({ top: y0 + dy * e, behavior: 'instant' }); if (k < 1) glideRaf = requestAnimationFrame(f); else off(); })(t0);
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const id = a.getAttribute('href').slice(1), el = id ? document.getElementById(id) : null; if (!el) return;
    e.preventDefault();
    const y = id === 'top' ? 0 : el.getBoundingClientRect().top + scrollY - (id === 'walk' || id === 'top' ? 0 : 56);
    glide(y); history.replaceState(null, '', '#' + id);
    setTimeout(() => { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }, 1000);
  });

  /* ---------- menu card: tabs, list, the photo flips over ---------- */
  const tabs = $('#tabs'), list = $('#list'), note = $('#cardNote'), flipIn = $('#flipIn');
  const faces = [$('.face.front'), $('.face.back')]; let face = 0, flipDeg = 0, curTab = -1;
  const fmt = n => 'R' + (Number.isInteger(n) ? n : n.toFixed(2));
  MENU.forEach((p, i) => {
    const b = document.createElement('button'); b.className = 'tab'; b.type = 'button'; b.setAttribute('role', 'tab'); b.id = 'tab-' + p.id; b.textContent = p.name;
    b.setAttribute('aria-selected', 'false'); b.setAttribute('aria-controls', 'panel'); b.tabIndex = -1; b.onclick = () => pick(i); tabs.appendChild(b);
    const pre = new Image(); pre.src = A('img/' + p.img[0] + '.webp');
  });
  tabs.addEventListener('keydown', e => { const bs = $$('.tab', tabs), i = bs.indexOf(document.activeElement); if (i < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length; bs[n].focus(); pick(n); } });
  function setFace(f, p) { const im = $('img', f); im.src = A('img/' + p.img[0] + '.webp'); im.alt = p.img[1]; $('figcaption', f).textContent = p.img[1]; }
  function pick(i) {
    if (i === curTab) return; const first = curTab < 0; curTab = i; const p = MENU[i];
    $$('.tab', tabs).forEach((b, k) => { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; });
    $('#panel').setAttribute('aria-labelledby', 'tab-' + p.id);
    note.textContent = p.note || ''; note.hidden = !p.note;
    list.innerHTML = p.items.map((it, k) => `<li style="--i:${k}"><b>${it[0]}</b><i aria-hidden="true"></i><span class="pr">${fmt(it[1])}</span>${it[2] ? `<em>${it[2]}</em>` : ''}</li>`).join('');
    if (first) { setFace(faces[0], p); return; }
    face = 1 - face; setFace(faces[face], p); flipDeg += 180; flipIn.style.transform = `rotateY(${flipDeg}deg)`;
  }
  pick(0);
  // the card leans toward a mouse pointer
  const card = $('#card');
  card.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = card.getBoundingClientRect();
    card.style.setProperty('--rx', (((e.clientY - r.top) / r.height - .5) * -3).toFixed(2) + 'deg'); card.style.setProperty('--ry', (((e.clientX - r.left) / r.width - .5) * 4).toFixed(2) + 'deg'); });
  card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });

  /* ---------- the gate's captions follow the swing ---------- */
  const steps = $$('.walk-cap .step'), rail = $('#rail i');
  let stepIdx = -2;
  function setWalk(t) {
    const i = t < .2 ? 0 : t < .52 ? 1 : 2;
    if (i !== stepIdx) { stepIdx = i; steps.forEach(p => p.classList.toggle('on', +p.dataset.s === i)); }
    rail.style.transform = 'scaleX(' + clamp(t, 0, 1).toFixed(4) + ')';
  }
  setWalk(0);

  /* ---------- Monday maths ---------- */
  const st = { a: 2, k: 3 };
  function maths() {
    $('#oa').textContent = st.a; $('#ok').textContent = st.k;
    const half = Math.min(st.a, st.k), full = st.k - half;
    const mon = new Intl.DateTimeFormat('en-ZA', { weekday: 'long', timeZone: 'Africa/Johannesburg' }).format(new Date()) === 'Monday';
    $('#mathsOut').innerHTML = st.k === 0 ? 'No kids this time? Then the jumping pillow is all yours.' :
      `On a Monday <b>${half} of ${st.k}</b> kids' meal${st.k > 1 ? 's are' : ' is'} half price` + (full ? ` and ${full} pay${full > 1 ? '' : 's'} full price.` : '.') + (mon ? ' <b>That is today.</b>' : '');
  }
  $$('.maths button').forEach(b => b.addEventListener('click', () => { const k = b.dataset.k; st[k] = clamp(st[k] + +b.dataset.d, k === 'a' ? 1 : 0, 12); maths(); }));
  maths();

  /* ---------- hours today ---------- */
  (function hours() {
    const f = new Intl.DateTimeFormat('en-ZA', { weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Johannesburg' }).formatToParts(new Date());
    const g = k => (f.find(p => p.type === k) || {}).value; const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday'));
    const mins = +g('hour') * 60 + +g('minute');
    const H = { 0: [600, 960], 6: [600, 1320] }, [o, c] = H[day] || [660, 1320];
    const li = $(`#hours li[data-d="${day}"]`); if (li) li.classList.add('now');
    const chip = $('#openChip'), span = $('span', chip), hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    if (mins >= o && mins < c) span.textContent = 'Open now, until ' + hm(c);
    else { chip.classList.add('closed'); span.textContent = mins < o ? 'Opens today at ' + hm(o) : 'Closed now, see you tomorrow'; }
  })();

  /* ---------- drinks strip: drag, wooden arrow tokens, burn-line progress ---------- */
  const strip = $('#strip'), burn = $('#burn'), prev = $('#prev'), next = $('#next');
  const stepW = () => { const f = $('figure', strip); return f ? f.getBoundingClientRect().width + 16 : 300; };
  { const M = window.VKMat; if (M && M.plankCanvas) try { const w = M.plankCanvas(null, 240, 120, 11, false).toDataURL('image/jpeg', .85); [prev, next].forEach(b => b.style.setProperty('--wood', `url(${w})`)); } catch (e) {} }
  prev.onclick = () => strip.scrollBy({ left: -stepW(), behavior: 'smooth' });
  next.onclick = () => strip.scrollBy({ left: stepW(), behavior: 'smooth' });
  let drag = null;
  strip.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; drag = { x: e.clientX, s: strip.scrollLeft }; strip.classList.add('drag'); });
  addEventListener('pointermove', e => { if (drag) strip.scrollLeft = drag.s - (e.clientX - drag.x); });
  addEventListener('pointerup', () => { if (!drag) return; drag = null; strip.classList.remove('drag'); });
  strip.addEventListener('dragstart', e => e.preventDefault());
  // 11 Dec: the row is a sunset. The sun rides the horizon line as you scroll and sets at the last drink, its warm light
  // follows it behind the row, and each photo slides a little inside its frame. Transforms and opacity only, read from a cache.
  const sun = $('.sun', burn), lit = $('.lit', burn), glowEl = $('.sunglow'), phs = [...strip.querySelectorAll('.ph img')];
  let geo = null, sraf = 0;
  const measure = () => { geo = { m: strip.scrollWidth - strip.clientWidth, cw: strip.clientWidth, hw: burn.clientWidth, bw: $('#bar').clientWidth, gw: glowEl.offsetWidth,
    cards: phs.map(im => { const f = im.closest('figure'); return f.offsetLeft + f.offsetWidth / 2 - strip.offsetLeft; }) }; };
  function stripProg() { sraf = 0; if (!geo) measure(); const sl = strip.scrollLeft, b = geo.m > 0 ? Math.min(1, Math.max(0, sl / geo.m)) : 1;
    sun.style.transform = `translate(${(b * (geo.hw - 18)).toFixed(1)}px,${(2 + Math.pow(b, 1.6) * 22).toFixed(1)}px)`;
    sun.style.setProperty('--b', b.toFixed(3)); lit.style.transform = `scaleX(${b.toFixed(4)})`;
    glowEl.style.transform = `translateX(${(b * geo.bw * .84 + geo.bw * .08 - geo.gw / 2).toFixed(1)}px)`; glowEl.style.opacity = (.35 + b * .65).toFixed(3);
    // 11 Dec (Arne: make the image scrolling feel different): the drinks ride along like glasses slid down a bar, each leaning
    // back against the push (the further from the hand, the later it follows) and rocking upright when it stops; the low sun lights the one passing it
    const v = sl - lastSl; lastSl = sl; vel += (Math.max(-60, Math.min(60, v)) - vel) * .25;
    const sunX = b * (geo.cw - 40) + 20;
    phs.forEach((im, i) => { const cx = geo.cards[i] - sl, off = Math.max(-1, Math.min(1, (cx - geo.cw / 2) / geo.cw));
      im.style.transform = `translateX(${(-off * 6).toFixed(2)}%) scale(1.14)`;
      const ph = im.parentNode, lag = 1 + Math.abs(off) * .6, tilt = Math.max(-7, Math.min(7, vel * .16 * lag));
      ph.style.transform = `translateY(${(Math.abs(tilt) * .5).toFixed(2)}px) rotate(${tilt.toFixed(2)}deg)`;
      ph.style.setProperty('--lit', Math.max(0, 1 - Math.abs(cx - sunX) / (geo.cw * .45)).toFixed(3)); });
    if (Math.abs(vel) > .05) { if (!sraf) sraf = requestAnimationFrame(stripProg); } else vel = 0;
    prev.disabled = sl < 4; next.disabled = sl > geo.m - 4; }
  let lastSl = 0, vel = 0; const queue = () => { if (!sraf) sraf = requestAnimationFrame(stripProg); };
  strip.addEventListener('scroll', queue, { passive: true }); addEventListener('resize', () => { geo = null; queue(); });
  addEventListener('load', () => { geo = null; queue(); }); stripProg();

  /* ---------- lite switch ---------- */
  const liteBtn = $('#lite');
  try { if (localStorage.getItem('vk-lite') === '1') liteBtn.textContent = 'Full 3D'; } catch (e) {}
  liteBtn.addEventListener('click', () => { try { localStorage.setItem('vk-lite', localStorage.getItem('vk-lite') === '1' ? '0' : '1'); } catch (e) {} location.reload(); });

  /* ---------- scroll: one read pass per frame, then writes ---------- */
  const LEAD = .16; // share of the hero's scroll that belongs to the welcome screen (snap points in index.html match it)
  function start() {
    const prog = $('#progress i'), heroSec = $('#top'), walk = $('#walk');
    const intro = $('#intro'), bay = $('#bay'), bayN = $('#bayN'), bayT = $('#bayT'), bayS = $('#bayS'), cue = $('#cue'), look = $('#look');
    const links = $$('.nav a, .tabbar a:not(.wa)'), secIds = ['menu', 'walk', 'kids', 'bar', 'visit'], secs = secIds.map(id => document.getElementById(id));
    let ticking = false, bayIdx = -1, dragged = false;
    const show = (el, v) => { el.style.opacity = v.toFixed(3); el.style.visibility = v > .01 ? 'visible' : 'hidden'; el.style.translate = '0 ' + ((1 - v) * 20).toFixed(1) + 'px'; };
    function setBay(i) {
      const b = BAYS[i], n = root.dataset.theme === 'night' && b[2];
      bayN.textContent = String(i + 1).padStart(2, '0'); bayT.textContent = n ? b[2] : b[0]; bayS.textContent = n ? b[3] : b[1];
      bay.classList.remove('swap'); void bay.offsetWidth; bay.classList.add('swap');
    }
    function frame() {
      ticking = false;
      // reads
      const y = scrollY, vh = innerHeight, max = root.scrollHeight - vh;
      const hr = heroSec.getBoundingClientRect(), wr = walk.getBoundingClientRect();
      const tops = secs.map(el => el.getBoundingClientRect().top);
      // writes
      prog.style.transform = 'scaleX(' + (max > 0 ? (y / max).toFixed(4) : 0) + ')';
      const hp = clamp(-hr.top / (hr.height - vh), 0, 1);
      // (11 Dec, Arne: "rushes past the first section") the welcome screen gets its own stop before the walk starts,
      // so opening 01 (the sunset) holds with its caption instead of turning away as the caption arrives
      const cp = clamp((hp - LEAD) / (1 - LEAD), 0, 1);
      if (hero) { hero.setProgress(cp); hero.setActive(hr.bottom > -50 && hr.top < vh); }
      show(intro, 1 - sm(.04, .11, hp)); intro.style.pointerEvents = hp < .08 ? '' : 'none';
      // chapters match the kraal: hold on an opening, then walk round to the next
      const cf = clamp(cp * 3.3, 0, 3), k = Math.floor(cf), f = cf - k, bi = Math.min(3, f > .6 ? k + 1 : k);
      const bv = sm(.1, .16, hp) * (k < 3 ? 1 - sm(.3, .5, f) * (1 - sm(.7, .85, f)) : 1) * (1 - sm(.965, 1, hp));
      if (bi !== bayIdx) { bayIdx = bi; setBay(bi); }
      show(bay, bv);
      cue.style.opacity = (1 - sm(0, .03, hp)).toFixed(3);
      look.classList.toggle('on', !dragged && hp > .1 && hp < .85);
      const wp = clamp(-wr.top / (wr.height - vh), 0, 1);
      if (gate) { gate.setProgress(wp); gate.setActive(wr.top < vh * 1.2 && wr.bottom > -vh * .2); }
      setWalk(wp);
      let cur = -1; tops.forEach((t, i) => { if (t < vh * .45) cur = i; });
      links.forEach(a => a.setAttribute('aria-current', cur >= 0 && a.getAttribute('href') === '#' + secIds[cur] ? 'true' : 'false'));
    }
    const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
    addEventListener('scroll', req, { passive: true }); addEventListener('resize', req); frame();
    // (11 Dec ~19:45, Arne: "images not in the middle, one left and one right") with the snap gone a scroll could stop
    // mid-turn between two openings. When the page comes to rest mid-turn, it eases on to the next opening in the
    // direction it was going (never back), and any wheel or touch takes over again at once.
    let restT = 0, lastY = scrollY, dir = 1;
    addEventListener('scroll', () => {
      const y = scrollY; if (y !== lastY) dir = y > lastY ? 1 : -1; lastY = y;
      clearTimeout(restT); restT = setTimeout(() => {
        const hr = heroSec.getBoundingClientRect(), vh = innerHeight, span = hr.height - vh; if (span <= 0) return;
        const hp = clamp(-hr.top / span, 0, 1); if (hp <= LEAD || hp >= 1) return;
        const cf = clamp((hp - LEAD) / (1 - LEAD) * 3.3, 0, 3), k = Math.floor(cf), f = cf - k;
        if (k >= 3 || f <= .3 || f >= .85) return;
        const cp = (k + (dir > 0 ? .87 : .28)) / 3.3, to = hr.top + scrollY + (LEAD + cp * (1 - LEAD)) * span;
        glide(Math.round(to));
      }, 170);
    }, { passive: true });
    // a theme change swaps the night caption on the last opening
    new MutationObserver(() => { if (bayIdx >= 0) setBay(bayIdx); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    if (hero) {
      hero.start();
      addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && hero) hero.setPointer(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1)); }, { passive: true });
      // drag sideways to look round the kraal (vertical swipes still scroll the page: touch-action pan-y)
      // (11 Dec ~20:05, Arne on the Ally touchscreen: scrolling turned the kraal right, then left, and left the bar off-centre)
      // a swipe only turns the kraal once it is clearly sideways; an up/down swipe with a little drift is just a scroll
      const cv = $('#kraal'); let px = null, py = 0, sx0 = 0, mode = 0; // mode 0 undecided, 1 turning, -1 scrolling
      cv.addEventListener('pointerdown', e => { px = sx0 = e.clientX; py = e.clientY; mode = 0; });
      addEventListener('pointermove', e => { if (px === null || !hero) return;
        if (mode === 0) { const ax = Math.abs(e.clientX - sx0), ay = Math.abs(e.clientY - py); if (ax < 10 && ay < 10) return; mode = ax > ay * 1.6 ? 1 : -1; px = e.clientX; }
        if (mode !== 1) return; const d = e.clientX - px; px = e.clientX; if (d) { hero.dragBy(d); if (!dragged) { dragged = true; req(); } } }, { passive: true });
      ['pointerup', 'pointercancel'].forEach(t => addEventListener(t, () => { px = null; mode = 0; }));
    }
    const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
    $$('.reveal').forEach(el => io.observe(el));
    if (window.VKPillow) { const p = window.VKPillow($('#pillow'), $('#pillowImg'), $('#pillowGl'), $('#bounces'), $('#pillowHint')); p.start(); }
  }

  boot();
})();
