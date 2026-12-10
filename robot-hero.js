/* Greaton teacher robot: follows mouse / touch, reads the page aloud,
   walks over to each paragraph and points at it. */
(function () {
  const bot = document.getElementById('rbBot');
  if (!bot) return;
  const peek = document.getElementById('rbPeek');
  const mover = document.getElementById('rbMover');
  const head = document.getElementById('rbHead');
  const visor = document.getElementById('rbVisorG');
  const eyes = document.getElementById('rbEyes');
  const armL = bot.querySelector('.armL');
  const armR = bot.querySelector('.armR');
  const talkBtn = document.getElementById('rbTalk');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const VB_W = 240, VB_H = 300;

  const cur = {x: 0, y: 0}, tgt = {x: 0, y: 0};
  let lastInput = 0, wanderAt = 0;
  let reading = false, lit = null;

  /* ---------- looking ---------- */
  function aim(px, py, fromUser) {
    const r = bot.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.35;
    const dx = px - cx, dy = py - cy;
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / (r.width * 1.4));
    tgt.x = dx / d * k;
    tgt.y = dy / d * k;
    if (fromUser) {
      bot.classList.toggle('happy', d < r.width * 0.45);
      lastInput = performance.now();
    }
  }
  const userAim = (x, y) => { if (!reading) aim(x, y, true); };
  addEventListener('pointermove', e => userAim(e.clientX, e.clientY), {passive: true});
  addEventListener('pointerdown', e => userAim(e.clientX, e.clientY), {passive: true});
  addEventListener('touchstart', e => { const t = e.touches[0]; if (t) userAim(t.clientX, t.clientY); }, {passive: true});
  addEventListener('touchmove', e => { const t = e.touches[0]; if (t) userAim(t.clientX, t.clientY); }, {passive: true});
  addEventListener('touchend', () => { setTimeout(() => bot.classList.remove('happy'), 600); }, {passive: true});
  document.addEventListener('mouseleave', () => { lastInput = 0; bot.classList.remove('happy'); });

  /* ---------- walking ---------- */
  let pos = {x: 0, y: 0}, walkT = 0, onArrive = null;
  const size = () => { const w = mover.offsetWidth; return {w, h: w * VB_H / VB_W}; };
  const navH = () => {
    const n = document.querySelector('.mobile-bottom-nav');
    return n && getComputedStyle(n).display !== 'none' ? n.offsetHeight : 0;
  };
  function moveTo(x, y, walk) {
    const d = Math.hypot(x - pos.x, y - pos.y);
    const dur = walk && !reduce && d > 6 ? Math.min(2.4, Math.max(0.5, d / 320)) : 0;
    mover.style.setProperty('--rb-dur', dur + 's');
    mover.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    pos = {x, y};
    clearTimeout(walkT);
    const arrive = () => { bot.classList.remove('walking'); const f = onArrive; onArrive = null; if (f) f(); };
    if (dur) { bot.classList.add('walking'); walkT = setTimeout(arrive, dur * 1000); }
    else arrive();
  }
  // Home: bottom centre, only head and shoulders showing
  function goHome(walk) {
    point(null);
    onArrive = null;
    mover.dataset.spot = 'home';
    const {w, h} = size();
    moveTo((innerWidth - w) / 2, innerHeight - navH() - h * 0.667, walk);
  }
  // Where to stand next to an element: left of it, right of it, or just below it
  function spotFor(el) {
    const r = el.getBoundingClientRect(), {w, h} = size(), gap = 14;
    const vw = document.documentElement.clientWidth, vh = innerHeight - navH();
    const y = Math.min(Math.max(r.top + r.height / 2 - h * 0.45, 8), vh - h);
    if (r.left - w - gap >= 8) return {x: r.left - w - gap, y, spot: 'side'};
    if (r.right + gap + w <= vw - 8) return {x: r.right + gap, y, spot: 'side'};
    return {x: Math.min(Math.max(r.left, 8), vw - w - 8), y: Math.max(8, Math.min(r.bottom + gap, vh - h)), spot: 'below'};
  }
  // Raise the arm on the element's side and point at it
  function point(el) {
    armL.style.transform = armR.style.transform = '';
    if (!el) return;
    const r = el.getBoundingClientRect(), {w, h} = size();
    const sy = pos.y + h * 188 / VB_H;
    const sL = {x: pos.x + w * 52 / VB_W, y: sy}, sR = {x: pos.x + w * 188 / VB_W, y: sy};
    const mid = (sL.x + sR.x) / 2;
    const inset = Math.min(24, r.width / 3, r.height / 3);
    const tx = Math.min(Math.max(mid, r.left + inset), r.right - inset);
    const ty = Math.min(Math.max(sy, r.top + inset), r.bottom - inset);
    const right = tx >= mid, s = right ? sR : sL;
    const deg = Math.atan2(ty - s.y, tx - s.x) * 180 / Math.PI - 90;
    (right ? armR : armL).style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }
  let goT = 0;
  function walkTo(el, delay) {
    clearTimeout(goT);
    goT = setTimeout(() => {
      if (!reading || lit !== el) return;
      const s = spotFor(el);
      point(null);
      mover.dataset.spot = s.spot;
      onArrive = () => { if (reading && lit === el) point(el); };
      moveTo(s.x, s.y, true);
    }, delay);
  }
  // If the visitor scrolls while it reads, walk to the paragraph's new place
  let scrollT = 0;
  addEventListener('scroll', () => {
    if (!reading || !lit) return;
    clearTimeout(scrollT);
    scrollT = setTimeout(() => walkTo(lit, 0), 220);
  }, {passive: true});
  addEventListener('resize', () => { if (reading && lit) walkTo(lit, 100); else goHome(false); });

  /* ---------- cute chirps (Web Audio, after a tap) ---------- */
  let actx = null;
  function chirp(notes, vol, gap) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      let t = actx.currentTime + 0.02;
      notes.forEach(([f1, f2, d]) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f1, t);
        o.frequency.exponentialRampToValueAtTime(f2, t + d);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(actx.destination);
        o.start(t); o.stop(t + d + 0.02);
        t += d * (gap || 0.85);
      });
    } catch (e) {}
  }
  const SND = {
    hello: [[660, 990, .09], [990, 1320, .09], [880, 1760, .14]],
    bye:   [[1320, 990, .09], [990, 660, .09], [700, 420, .16]],
    blip:  [[1200, 1600, .06]],
    tap:   [[900, 1300, .05]],
    ayyo:  [[900, 1300, .12], [1300, 420, .55]],
    thump: [[170, 55, .22]],
    giggle:[[1500, 1900, .07], [1350, 1750, .07], [1500, 1900, .07], [1250, 1650, .07], [1400, 1800, .07], [1150, 1550, .09]]
  };

  /* ---------- reading aloud (cute female voice) ---------- */
  const synth = window.speechSynthesis;
  let voice = null;
  const FEMALE = /neerja|heera|veena|isha|aria|jenny|zira|ava|emma|libby|sonia|natasha|clara|samantha|karen|moira|tessa|serena|fiona|victoria|allison|susan|hazel|female|woman/i;
  const MALE = /ravi|prabhat|rishi|david|mark|george|daniel|guy|ryan|thomas|alex|fred|male/i;
  function pickVoice() {
    const v = (synth ? synth.getVoices() : []).filter(x => /^en/i.test(x.lang));
    const fem = v.filter(x => FEMALE.test(x.name) && !/\bmale\b/i.test(x.name.replace(/female/i, '')));
    const score = x => (/en[-_]IN/i.test(x.lang) ? 4 : /en[-_]GB/i.test(x.lang) ? 2 : 1) + (/natural|online|google/i.test(x.name) ? 2 : 0);
    fem.sort((a, b) => score(b) - score(a));
    voice = fem[0] || v.find(x => !MALE.test(x.name) && /en[-_]IN/i.test(x.lang)) || v.find(x => !MALE.test(x.name)) || v[0] || null;
  }
  if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; talkBtn.hidden = false; }

  function mark(el) {
    if (lit) lit.classList.remove('rb-reading');
    lit = el;
    if (el) {
      el.classList.add('rb-reading');
      el.scrollIntoView({block: 'center', behavior: reduce ? 'auto' : 'smooth'});
      walkTo(el, reduce ? 0 : 500);
    }
  }
  function setState(on) {
    reading = on;
    talkBtn.setAttribute('aria-pressed', on);
    talkBtn.querySelector('span').textContent = on ? 'Stop' : 'Listen';
    talkBtn.setAttribute('aria-label', on ? 'Stop reading' : 'Read this page aloud');
    bot.classList.toggle('talking', on);
    if (!on) { clearInterval(watch); mark(null); goHome(true); }
  }
  function pageChunks() {
    const sel = String(window.getSelection ? window.getSelection() : '').trim();
    if (sel.length > 2) return [{el: null, text: sel}];
    const els = [...document.querySelectorAll('section[id] :is(h1,h2,h3,h4,p,li,blockquote)')]
      .filter(el => el.offsetParent !== null && !el.closest('.rb-wrap, nav, .mobile-bottom-nav'))
      .filter((el, i, all) => !all.some(o => o !== el && o.contains(el)));
    return els.map(el => ({el, text: el.innerText.replace(/\s+/g, ' ').trim()})).filter(c => c.text.length > 1);
  }
  // Speak one paragraph at a time. Phones often drop speech events, so we
  // move the robot ourselves and use a watchdog to keep going if an event never fires.
  let queue = [], qi = 0, curU = null, lastBusy = 0, watch = 0;
  function speakNext() {
    if (!reading) return;
    if (qi >= queue.length) { setState(false); return; }
    const c = queue[qi++];
    if (c.el) mark(c.el);
    if (qi > 1) chirp(SND.blip, .05);
    const u = new SpeechSynthesisUtterance(c.text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IN';
    u.rate = 1.05; u.pitch = 1.45;
    const next = () => { if (u._done || curU !== u) return; u._done = true; speakNext(); };
    u.onend = next;
    u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') next(); };
    curU = u;
    lastBusy = performance.now();
    synth.speak(u);
  }
  function stop() {
    reading = false;
    clearInterval(watch);
    if (curU) curU._done = true;
    if (synth) synth.cancel();
    chirp(SND.bye);
    setState(false);
  }
  function start() {
    const chunks = pageChunks();
    if (!chunks.length) return;
    synth.cancel();
    if (synth.paused) synth.resume();
    chirp(SND.hello);
    setState(true);
    queue = chunks; qi = 0;
    speakNext(); // first word must start inside the tap (iPhone / Android rule)
    clearInterval(watch);
    watch = setInterval(() => {
      if (!reading) { clearInterval(watch); return; }
      const now = performance.now();
      if (synth.speaking || synth.pending) lastBusy = now;
      else if (now - lastBusy > 1500 && curU && !curU._done) { curU._done = true; speakNext(); }
    }, 400);
  }

  // Listen / Stop button
  talkBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (dizzy) return;
    reading ? stop() : start();
  });

  /* ---------- play: tap many times or shake = dizzy fall, gentle rub = giggle ---------- */
  let dizzy = false, taps = [], down = null, rub = null, giggleAt = -1e9;
  const DIZZY = ['Whoa! My head is spinning!', 'Oh no, everything is going round and round!', 'Woooah... I feel so dizzy!', 'Too much shaking! I need a little rest.'];
  const HAPPY = ['Aww, that feels so nice!', 'Yay! You made me so happy!', 'Thank you, friend! I love that!', 'That feels wonderful!'];
  let lastPick = '';
  const pick = list => { let s; do { s = list[Math.floor(Math.random() * list.length)]; } while (s === lastPick && list.length > 1); lastPick = s; return s; };
  function say(text, pitch, rate) {
    if (!synth) return;
    const u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IN';
    u.pitch = pitch; u.rate = rate;
    synth.speak(u);
  }
  function getDizzy() {
    if (dizzy) return;
    dizzy = true;
    if (reading) { reading = false; if (curU) curU._done = true; setState(false); }
    if (synth) synth.cancel();
    bot.classList.remove('happy', 'giggle');
    bot.classList.add('dizzy');
    peek.classList.remove('boing', 'fall'); void peek.offsetWidth; peek.classList.add('fall');
    say(pick(DIZZY), 1.6, 0.9);
    chirp(SND.ayyo, .12);
    setTimeout(() => chirp(SND.thump, .25), 1650);
    setTimeout(() => {
      peek.classList.remove('fall');
      bot.classList.remove('dizzy');
      dizzy = false;
      chirp(SND.hello, .08);
    }, 3700);
  }
  function giggle() {
    const now = performance.now();
    if (dizzy || now - giggleAt < 1900) return;
    giggleAt = now;
    bot.classList.add('giggle', 'happy');
    chirp(SND.giggle, .08, 1.7);
    if (!reading) say(pick(HAPPY), 1.6, 1.05);
    setTimeout(() => bot.classList.remove('giggle', 'happy'), 1700);
  }
  function tap() {
    const now = performance.now();
    taps = taps.filter(t => now - t < 1600);
    taps.push(now);
    if (taps.length >= 5) { taps = []; getDizzy(); return; }
    peek.classList.remove('boing'); void peek.offsetWidth; peek.classList.add('boing');
    bot.classList.add('happy'); setTimeout(() => { if (!bot.classList.contains('giggle')) bot.classList.remove('happy'); }, 700);
    chirp(SND.tap, .06);
  }
  peek.addEventListener('pointerdown', e => {
    if (e.target.closest('.rb-talk')) return;
    down = {x: e.clientX, y: e.clientY, t: performance.now(), far: false};
  });
  peek.addEventListener('pointerup', e => {
    if (!down || e.target.closest('.rb-talk')) { down = null; return; }
    if (!down.far && performance.now() - down.t < 450 && !dizzy) tap();
    down = null;
  });
  // Rubbing: the finger (or mouse) goes back and forth over the robot
  peek.addEventListener('pointermove', e => {
    if (dizzy) return;
    const now = performance.now();
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) down.far = true;
    if (!rub || now - rub.last > 450) rub = {x: e.clientX, y: e.clientY, dx: 0, dy: 0, flips: 0, t0: now, last: now};
    const mx = e.clientX - rub.x, my = e.clientY - rub.y;
    if (Math.abs(mx) >= 6) { const d = Math.sign(mx); if (rub.dx && d !== rub.dx) rub.flips++; rub.dx = d; rub.x = e.clientX; }
    if (Math.abs(my) >= 6) { const d = Math.sign(my); if (rub.dy && d !== rub.dy) rub.flips++; rub.dy = d; rub.y = e.clientY; }
    rub.last = now;
    if (rub.flips >= 4 && now - rub.t0 < 2500) { rub = null; giggle(); }
  });

  // Shaking the phone
  let motionOn = false, lastAcc = null, shakes = [], lastShake = 0;
  function listenShake() {
    if (motionOn) return;
    motionOn = true;
    addEventListener('devicemotion', e => {
      const a = (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null) ? e.accelerationIncludingGravity : e.acceleration;
      if (!a || a.x == null) return;
      if (lastAcc) {
        const d = Math.abs(a.x - lastAcc.x) + Math.abs(a.y - lastAcc.y) + Math.abs(a.z - lastAcc.z);
        const now = performance.now();
        if (d > 18 && now - lastShake > 100) {
          lastShake = now;
          shakes = shakes.filter(t => now - t < 1200);
          shakes.push(now);
          if (shakes.length >= 3) { shakes = []; getDizzy(); }
        }
      }
      lastAcc = {x: a.x, y: a.y, z: a.z};
    });
  }
  // Some browsers (iPhone, newer Chrome) ask permission for motion on the first tap
  const DM = window.DeviceMotionEvent;
  const needsAsk = DM && typeof DM.requestPermission === 'function';
  if (DM) listenShake(); // listen right away; on iPhone/new Chrome events start once the tap grants permission
  let asked = false;
  function askMotion() {
    if (!needsAsk || asked) return;
    asked = true;
    DM.requestPermission().then(s => { if (s === 'granted') listenShake(); }).catch(() => {});
  }
  peek.addEventListener('click', askMotion);
  peek.addEventListener('touchend', askMotion);

  addEventListener('keydown', e => { if (e.key === 'Escape' && reading) stop(); });
  addEventListener('pagehide', () => { if (synth) synth.cancel(); });

  /* ---------- blinking + animation loop ---------- */
  (function blink() {
    bot.classList.add('blink');
    setTimeout(() => bot.classList.remove('blink'), 130);
    setTimeout(blink, 2200 + Math.random() * 3200);
  })();

  function tick(now) {
    if (dizzy) {
      tgt.x = Math.cos(now / 110) * 0.9;
      tgt.y = Math.sin(now / 110) * 0.7;
    } else if (reading && lit) {
      const r = lit.getBoundingClientRect();
      aim(r.left + r.width / 2, r.top + r.height / 2, false);
    } else if (now - lastInput > 3000 && now > wanderAt) {
      tgt.x = reduce ? 0 : (Math.random() * 2 - 1) * 0.6;
      tgt.y = reduce ? 0 : (Math.random() * -0.8 + 0.1);
      wanderAt = now + 1600 + Math.random() * 1800;
    }
    cur.x += (tgt.x - cur.x) * 0.12;
    cur.y += (tgt.y - cur.y) * 0.12;
    const x = cur.x, y = cur.y;
    head.setAttribute('transform', `translate(${(x * 8).toFixed(2)} ${(y * 5).toFixed(2)}) rotate(${(x * 9).toFixed(2)} 120 165)`);
    visor.setAttribute('transform', `translate(${(x * 5).toFixed(2)} ${(y * 4).toFixed(2)})`);
    eyes.setAttribute('transform', `translate(${(x * 13).toFixed(2)} ${(y * 9).toFixed(2)})`);
    requestAnimationFrame(tick);
  }

  goHome(false);
  mover.classList.add('ready');
  requestAnimationFrame(tick);
})();
