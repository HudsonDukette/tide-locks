/* Tide Locks - game code: rendering, input, sound and screens.
   All art is drawn in code on a 960x540 canvas. No images, no network. */
(function () {
  'use strict';

  var R = TideRules, G = TideGen, LEVELS = TIDE_LEVELS;
  var TICK = R.TICK, DR = R.DR, DC = R.DC;
  var W = 960, H = 540, PI = Math.PI, TAU = PI * 2;

  var cv = document.getElementById('game');
  var ctx = cv.getContext('2d');

  var COL = {
    cyan: '#3fe3ff', cyanHi: '#b6f8ff', cyanMid: '#1fa9d0', cyanDim: '#17698a', cyanDeep: '#0c3a55',
    text: '#dff6ff', muted: '#86b2d2', dim: '#547fa2', coral: '#ff7d9c', coralDim: '#ffb3c6',
    ink: '#04121f', navy: '#0b1d38', navy2: '#102b4d', line: '#1b4068'
  };
  var FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
  var FONT_D = "'Trebuchet MS', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

  /* ---------------- save data ---------------- */
  var SAVE_KEY = 'tidelocks_save_v1', MUTE_KEY = 'tidelocks_mute';
  var save = loadSave();
  function loadSave() {
    var d = { unlocked: 1, stars: {}, best: {}, endlessBest: 0, mute: false };
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          if (o.unlocked >= 1) d.unlocked = Math.min(LEVELS.length + 1, o.unlocked | 0);
          if (o.stars && typeof o.stars === 'object') d.stars = o.stars;
          if (o.best && typeof o.best === 'object') d.best = o.best;
          if (o.endlessBest >= 0) d.endlessBest = o.endlessBest | 0;
        }
      }
      if (localStorage.getItem(MUTE_KEY) === '1') d.mute = true;
    } catch (e) { /* storage can be blocked; play without saving */ }
    return d;
  }
  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        unlocked: save.unlocked, stars: save.stars, best: save.best, endlessBest: save.endlessBest
      }));
      localStorage.setItem(MUTE_KEY, save.mute ? '1' : '0');
    } catch (e) { /* ignore */ }
  }
  function totalStars() {
    var n = 0, k;
    for (k in save.stars) n += save.stars[k] | 0;
    return n;
  }

  /* ---------------- audio ---------------- */
  var AC = null, master = null, noiseBuf = null;
  function audio() {
    if (AC) { if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} } return AC; }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      AC = new Ctx();
      master = AC.createGain();
      master.gain.value = 0.85;
      master.connect(AC.destination);
    } catch (e) { AC = null; }
    return AC;
  }
  function tone(freq, dur, type, vol, delay, slideTo) {
    if (save.mute) return;
    var ac = audio(); if (!ac) return;
    var t0 = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.06);
  }
  function noise(dur, vol, f0, f1, delay, q) {
    if (save.mute) return;
    var ac = audio(); if (!ac) return;
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var t0 = ac.currentTime + (delay || 0);
    var src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q || 1.2;
    bp.frequency.setValueAtTime(f0, t0);
    bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.25, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.1);
  }
  function sfxTurn() { tone(390, 0.06, 'triangle', 0.16, 0, 290); noise(0.035, 0.05, 2400, 1200, 0, 2); }
  function sfxUi() { tone(640, 0.055, 'sine', 0.1, 0, 760); }
  function sfxBack() { tone(420, 0.06, 'sine', 0.09, 0, 330); }
  function sfxDeny() { tone(170, 0.14, 'sine', 0.12, 0, 130); }
  function sfxGo(dur) {
    tone(300, 0.14, 'sine', 0.12, 0, 520);
    noise(Math.min(3.2, Math.max(0.9, dur)), 0.30, 420, 1500, 0.02, 0.9);
    noise(Math.min(3.2, Math.max(0.9, dur)), 0.12, 1900, 700, 0.05, 1.6);
  }
  function sfxWin() {
    var notes = [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      tone(notes[i], 0.5, 'triangle', 0.16, i * 0.105);
      tone(notes[i] * 2, 0.35, 'sine', 0.05, i * 0.105 + 0.02);
    }
    noise(0.7, 0.06, 2600, 5200, 0.3, 1.4);
  }
  function sfxStar(i) { var f = 880 * Math.pow(1.26, i); tone(f, 0.28, 'sine', 0.16, 0, f * 1.02); tone(f * 2, 0.2, 'triangle', 0.05); }
  function sfxFail() { tone(233, 0.3, 'sine', 0.18, 0, 155); tone(165, 0.42, 'sine', 0.16, 0.18, 104); noise(0.3, 0.05, 500, 180, 0.05, 1); }

  /* ---------------- state ---------------- */
  var state = 'title', beforePause = 'play', howReturn = 'title';
  var levelIdx = -1, mode = 'campaign', L = null, P = null, curRots = null, moves = 0;
  var flow = null, win = null;
  var endless = { round: 0, streak: 0 };
  var hover = { x: -999, y: -999 };
  var hot = [];
  var nowMs = 0, screenT0 = 0, bgT = 0;
  var wetArr = null;

  function setScreen(s) { state = s; screenT0 = nowMs; }

  /* ---------------- flow / level control ---------------- */
  function loadLevel(idx) {
    mode = 'campaign'; levelIdx = idx; L = LEVELS[idx];
    P = R.parseLevel(L); curRots = P.initRots.slice(); moves = 0; flow = null; win = null;
    setScreen('play');
  }
  function startLevel(idx) {
    audio();
    if (idx >= LEVELS.length) { startEndless(); return; }
    loadLevel(idx); sfxUi();
  }
  function newEndlessPuzzle(round, resetStreak) {
    audio();
    var lv = G.endlessLevel(round);
    if (!lv) lv = LEVELS[0];
    mode = 'endless'; levelIdx = -1; L = lv;
    P = R.parseLevel(L); curRots = P.initRots.slice(); moves = 0; flow = null; win = null;
    endless.round = round;
    if (resetStreak) endless.streak = 0;
    setScreen('play');
  }
  function startEndless() { newEndlessPuzzle(0, true); sfxUi(); }
  function retryLevel() {
    if (!L) return;
    curRots = P.initRots.slice(); moves = 0; flow = null; win = null;
    setScreen('play'); sfxBack();
  }
  function resetLevel() {
    if (state !== 'play') return;
    curRots = P.initRots.slice(); moves = 0; sfxBack();
  }
  function rotateAt(r, c, delta) {
    if (state !== 'play' || !P) return false;
    var idx = P.cells[r * L.w + c].idx;
    if (idx < 0) return false;
    curRots[idx] = (curRots[idx] + (delta || 1) + 4) % 4;
    moves++;
    sfxTurn();
    return true;
  }
  function pressGo() {
    if (state !== 'play' || !P) return;
    var res = R.simulate(P, curRots, true);
    var full = res.full === P.nBasins;
    var endTick;
    if (full) {
      endTick = Math.min(L.maxTicks, Math.max(7, res.tick + 2));
    } else {
      var last = 0, i;
      for (i = 0; i < res.edges.length; i++) if (res.edges[i].t1 > last) last = res.edges[i].t1;
      for (i = 0; i < res.splashes.length; i++) if (res.splashes[i].t + 1 > last) last = res.splashes[i].t + 1;
      endTick = Math.min(L.maxTicks, Math.max(8, last + 2));
    }
    flow = { res: res, full: full, t0: nowMs, t: 0, endTick: endTick };
    setScreen('flow');
    sfxGo(endTick * TICK);
  }
  function finishFlow() {
    var res = flow.res;
    flow.t = flow.endTick;
    if (flow.full) {
      var ticks = res.tick;
      var stars = 1 + (moves <= L.parMoves ? 1 : 0) + (ticks <= L.parTicks ? 1 : 0);
      var newBest = false, prevBest = null;
      if (mode === 'campaign') {
        prevBest = save.best[levelIdx] || null;
        if (!prevBest || stars > prevBest.stars ||
            (stars === prevBest.stars && (moves < prevBest.moves || (moves === prevBest.moves && ticks < prevBest.ticks)))) {
          save.best[levelIdx] = { stars: stars, moves: moves, ticks: ticks };
          newBest = true;
        }
        save.stars[levelIdx] = Math.max(save.stars[levelIdx] | 0, stars);
        save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, levelIdx + 2));
      } else {
        endless.streak++;
        if (endless.streak > save.endlessBest) { save.endlessBest = endless.streak; newBest = true; }
      }
      persist();
      win = { stars: stars, moves: moves, ticks: ticks, newBest: newBest, prevBest: prevBest, shown: 0, lastSfx: 0 };
      setScreen('win');
      sfxWin();
    } else {
      if (mode === 'endless') { endless.streak = 0; persist(); }
      setScreen('fail');
      sfxFail();
    }
  }
  function pauseGame() {
    if (state !== 'play') return;
    beforePause = 'play';
    setScreen('paused'); sfxUi();
  }
  function resumeGame() {
    setScreen(beforePause); sfxUi();
  }
  function winNext() {
    if (mode === 'endless') { newEndlessPuzzle(endless.round + 1, false); sfxUi(); return; }
    if (levelIdx + 1 < LEVELS.length) { loadLevel(levelIdx + 1); sfxUi(); }
    else startEndless();
  }
  function toggleMute() { save.mute = !save.mute; persist(); if (!save.mute) sfxUi(); }

  /* ---------------- geometry helpers ---------------- */
  function gridGeom() {
    var s = Math.min(78, Math.floor(372 / L.h), Math.floor(900 / L.w));
    var gw = s * L.w, gh = s * L.h;
    return { s: s, gx: Math.round((W - gw) / 2), gy: Math.round(90 + (372 - gh) / 2), gw: gw, gh: gh };
  }
  function cellAt(px, py) {
    if (state !== 'play' && state !== 'flow') return null;
    var gm = gridGeom(), c = Math.floor((px - gm.gx) / gm.s), r = Math.floor((py - gm.gy) / gm.s);
    if (r < 0 || r >= L.h || c < 0 || c >= L.w) return null;
    return { r: r, c: c };
  }

  /* ---------------- draw helpers ---------------- */
  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  function fillRR(x, y, w, h, r, fill, stroke, lw) {
    rr(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
  }
  function txt(s, x, y, font, color, align) {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
  }
  function spaced(s, cx, y, font, color, spacing) {
    ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    var total = 0, i, ws = [];
    for (i = 0; i < s.length; i++) { var w = ctx.measureText(s[i]).width; ws.push(w); total += w + spacing; }
    total -= spacing;
    var x = cx - total / 2;
    for (i = 0; i < s.length; i++) { ctx.fillText(s[i], x, y); x += ws[i] + spacing; }
    return total;
  }
  function fit(s, maxW, font) {
    ctx.font = font;
    if (ctx.measureText(s).width <= maxW) return s;
    var t = s;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function fmtT(ticks) { return (ticks * TICK).toFixed(2) + 's'; }
  function hash(r, c, i) {
    var x = Math.sin(r * 127.1 + c * 311.7 + i * 74.7 + 1.37) * 43758.5453;
    return x - Math.floor(x);
  }
  function starPath(cx, cy, r) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -PI / 2 + i * PI / 5, rad = (i % 2 === 0) ? r : r * 0.46;
      var px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  function drawStar(cx, cy, r, filled, alpha, scale) {
    ctx.save();
    ctx.globalAlpha *= (alpha === undefined ? 1 : alpha);
    if (scale) { ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy); }
    starPath(cx, cy, r);
    if (filled) {
      var g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
      g.addColorStop(0, '#d9fbff'); g.addColorStop(0.5, '#5fe8ff'); g.addColorStop(1, '#1fa9d0');
      ctx.fillStyle = g;
      ctx.shadowColor = 'rgba(63,227,255,0.75)'; ctx.shadowBlur = r * 0.9;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(220,252,255,0.8)'; ctx.lineWidth = Math.max(1, r * 0.08); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(16,44,74,0.7)';
      ctx.fill();
      ctx.strokeStyle = '#2c5c84'; ctx.lineWidth = Math.max(1, r * 0.1); ctx.stroke();
    }
    ctx.restore();
  }
  function drawStarsRow(x, cy, r, gap, n, total) {
    total = total || 3;
    for (var i = 0; i < total; i++) drawStar(x + i * gap, cy, r, i < n);
  }
  function hit(id, x, y, w, h) { hot.push({ id: id, x: x, y: y, w: w, h: h }); }
  function over(x, y, w, h) { return hover.x >= x && hover.x <= x + w && hover.y >= y && hover.y <= y + h; }

  function button(id, x, y, w, h, label, style, fontSize) {
    var hov = over(x, y, w, h), r = Math.min(14, h / 2);
    hit(id, x, y, w, h);
    ctx.save();
    if (style === 'primary') {
      var g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, hov ? '#b9fbff' : '#7ceeff'); g.addColorStop(1, hov ? '#3fd0f2' : '#1fa6cf');
      if (hov) { ctx.shadowColor = 'rgba(63,227,255,0.65)'; ctx.shadowBlur = 18; }
      fillRR(x, y, w, h, r, g, 'rgba(200,250,255,0.75)', 1.5);
      ctx.shadowBlur = 0;
      txt(label, x + w / 2, y + h / 2 + (fontSize || 19) * 0.35, '700 ' + (fontSize || 19) + 'px ' + FONT, COL.ink, 'center');
    } else if (style === 'coral') {
      var g2 = ctx.createLinearGradient(0, y, 0, y + h);
      g2.addColorStop(0, hov ? '#ffc2d2' : '#ff9db5'); g2.addColorStop(1, hov ? '#ff7d9c' : '#e2567a');
      fillRR(x, y, w, h, r, g2, 'rgba(255,220,230,0.7)', 1.5);
      txt(label, x + w / 2, y + h / 2 + (fontSize || 19) * 0.35, '700 ' + (fontSize || 19) + 'px ' + FONT, '#2a0a14', 'center');
    } else {
      fillRR(x, y, w, h, r, hov ? 'rgba(40,110,160,0.5)' : 'rgba(14,42,74,0.9)', hov ? 'rgba(120,230,255,0.85)' : 'rgba(70,150,200,0.55)', 1.5);
      txt(label, x + w / 2, y + h / 2 + (fontSize || 16) * 0.35, '700 ' + (fontSize || 16) + 'px ' + FONT, hov ? COL.cyanHi : COL.text, 'center');
    }
    ctx.restore();
  }
  function iconBtn(id, cx, cy, r, icon) {
    var hov = over(cx - r, cy - r, r * 2, r * 2);
    hit(id, cx - r - 3, cy - r - 3, r * 2 + 6, r * 2 + 6);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = hov ? 'rgba(40,110,160,0.6)' : 'rgba(12,36,64,0.85)'; ctx.fill();
    ctx.strokeStyle = hov ? 'rgba(130,235,255,0.9)' : 'rgba(70,150,200,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = hov ? COL.cyanHi : COL.text; ctx.fillStyle = hov ? COL.cyanHi : COL.text;
    ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (icon === 'back') {
      ctx.beginPath(); ctx.moveTo(cx + r * 0.26, cy - r * 0.36); ctx.lineTo(cx - r * 0.26, cy); ctx.lineTo(cx + r * 0.26, cy + r * 0.36); ctx.stroke();
    } else if (icon === 'pause') {
      ctx.fillRect(cx - r * 0.3, cy - r * 0.36, r * 0.2, r * 0.72);
      ctx.fillRect(cx + r * 0.1, cy - r * 0.36, r * 0.2, r * 0.72);
    } else if (icon === 'sound' || icon === 'mute') {
      // speaker
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.46, cy - r * 0.16); ctx.lineTo(cx - r * 0.22, cy - r * 0.16);
      ctx.lineTo(cx + r * 0.06, cy - r * 0.42); ctx.lineTo(cx + r * 0.06, cy + r * 0.42);
      ctx.lineTo(cx - r * 0.22, cy + r * 0.16); ctx.lineTo(cx - r * 0.46, cy + r * 0.16);
      ctx.closePath(); ctx.fill();
      if (icon === 'sound') {
        ctx.beginPath(); ctx.arc(cx + r * 0.12, cy, r * 0.26, -0.85, 0.85); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx + r * 0.12, cy, r * 0.48, -0.85, 0.85); ctx.stroke();
      } else {
        ctx.strokeStyle = COL.coral;
        ctx.beginPath(); ctx.moveTo(cx + r * 0.2, cy - r * 0.24); ctx.lineTo(cx + r * 0.56, cy + r * 0.24);
        ctx.moveTo(cx + r * 0.56, cy - r * 0.24); ctx.lineTo(cx + r * 0.2, cy + r * 0.24); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function dim(a) { ctx.fillStyle = 'rgba(3,9,20,' + a + ')'; ctx.fillRect(0, 0, W, H); }
  function panel(cx, cy, w, h, r) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    fillRR(cx - w / 2, cy - h / 2, w, h, r || 22, 'rgba(9,27,51,0.97)', 'rgba(90,200,240,0.5)', 1.5);
    ctx.restore();
  }

  /* ---------------- backdrop ---------------- */
  var bubbles = [];
  (function () {
    var rng = G.mulberry32(4242);
    for (var i = 0; i < 46; i++) bubbles.push({ x: rng() * W, y: rng() * H, r: 1 + rng() * 2.6, sp: 6 + rng() * 16, ph: rng() * TAU, a: 0.05 + rng() * 0.15 });
  })();
  function drawBackdrop(t) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#091c36'); g.addColorStop(0.5, '#071529'); g.addColorStop(1, '#040b18');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var rg = ctx.createRadialGradient(480, 20, 10, 480, 20, 580);
    rg.addColorStop(0, 'rgba(50,180,230,0.20)'); rg.addColorStop(0.5, 'rgba(20,90,150,0.07)'); rg.addColorStop(1, 'rgba(6,18,36,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    ctx.save();
    for (var k = 0; k < 4; k++) {
      ctx.beginPath();
      var yb = H - 16 - k * 16, amp = 6 + k * 2.5, ph = t * (0.24 + k * 0.06) + k * 1.7, wl = 150 + k * 34;
      for (var x = -12; x <= W + 12; x += 12) {
        var y = yb + Math.sin(x / wl + ph) * amp + Math.sin(x / (wl * 0.37) - ph * 1.3) * amp * 0.3;
        if (x === -12) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(63,227,255,' + (0.045 + (3 - k) * 0.03) + ')'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.restore();
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i];
      var yy = ((b.y - t * b.sp) % (H + 24) + (H + 24)) % (H + 24) - 12;
      var xx = b.x + Math.sin(t * 0.5 + b.ph) * 14;
      ctx.beginPath(); ctx.arc(xx, yy, b.r, 0, TAU);
      ctx.fillStyle = 'rgba(120,220,255,' + b.a + ')'; ctx.fill();
    }
  }

  /* ---------------- tile art ---------------- */
  function portPoint(side, cx, cy, s) {
    var d = s * 0.5;
    if (side === 0) return [cx, cy - d];
    if (side === 1) return [cx + d, cy];
    if (side === 2) return [cx, cy + d];
    return [cx - d, cy];
  }
  function drawPipe(cx, cy, s, mask, body, core, w, dash) {
    ctx.save(); ctx.lineCap = 'round';
    ctx.beginPath();
    for (var p = 0; p < 4; p++) {
      if (mask & (1 << p)) { var q = portPoint(p, cx, cy, s); ctx.moveTo(cx, cy); ctx.lineTo(q[0], q[1]); }
    }
    ctx.strokeStyle = '#051527'; ctx.lineWidth = w + s * 0.115; ctx.stroke();
    ctx.strokeStyle = body; ctx.lineWidth = w; ctx.stroke();
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = core; ctx.lineWidth = Math.max(2, w * 0.3); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(cx, cy, w * 0.64, 0, TAU); ctx.fillStyle = '#051527'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, w * 0.64 - s * 0.045, 0, TAU); ctx.fillStyle = body; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, w * 0.2, 0, TAU); ctx.fillStyle = core; ctx.fill();
    ctx.restore();
  }
  function drawValve(cx, cy, s, rot) {
    var outlet = (1 + rot) & 3, mask = R.rotMask(10, rot);
    drawPipe(cx, cy, s, mask, '#1b8fb8', '#7cecff', s * 0.30, null);
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.195, 0, TAU);
    ctx.fillStyle = '#062a45'; ctx.fill();
    ctx.strokeStyle = '#76ebff'; ctx.lineWidth = Math.max(1.5, s * 0.036); ctx.stroke();
    var dx = DC[outlet], dy = DR[outlet], px = -dy, py = dx;
    var tipX = cx + dx * s * 0.115, tipY = cy + dy * s * 0.115;
    var tailX = cx - dx * s * 0.105, tailY = cy - dy * s * 0.105;
    ctx.strokeStyle = '#e0fcff'; ctx.lineWidth = Math.max(2, s * 0.05); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(tipX, tipY); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX - dx * s * 0.085 + px * s * 0.085, tipY - dy * s * 0.085 + py * s * 0.085);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(tipX - dx * s * 0.085 - px * s * 0.085, tipY - dy * s * 0.085 - py * s * 0.085);
    ctx.stroke();
  }
  function drawLeak(cx, cy, s, mask, time) {
    drawPipe(cx, cy, s, mask, '#125a7b', '#63cfea', s * 0.24, [s * 0.13, s * 0.11]);
    // droplets seeping along the first open side
    var side = 0, p;
    for (p = 0; p < 4; p++) if (mask & (1 << p)) { side = p; break; }
    var q = portPoint(side, cx, cy, s), ph = (time * 0.55) % 1;
    ctx.beginPath(); ctx.arc(cx + (q[0] - cx) * (0.25 + ph * 0.6), cy + (q[1] - cy) * (0.25 + ph * 0.6), s * 0.04, 0, TAU);
    ctx.fillStyle = 'rgba(200,248,255,' + (0.75 * (1 - ph * 0.5)) + ')'; ctx.fill();
    // crack marks
    ctx.strokeStyle = 'rgba(170,236,255,0.5)'; ctx.lineWidth = Math.max(1.2, s * 0.028); ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.2, cy - s * 0.2); ctx.lineTo(cx - s * 0.13, cy - s * 0.14); ctx.lineTo(cx - s * 0.17, cy - s * 0.08);
    ctx.moveTo(cx + s * 0.21, cy + s * 0.2); ctx.lineTo(cx + s * 0.15, cy + s * 0.15); ctx.lineTo(cx + s * 0.19, cy + s * 0.09);
    ctx.stroke();
  }
  function drawSpring(cx, cy, s, d, time) {
    var r = s * 0.30;
    var g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#9df4ff'); g.addColorStop(0.45, '#27a8d2'); g.addColorStop(1, '#0a4a6c');
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(2, s * 0.05); ctx.strokeStyle = '#082c47'; ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, TAU); ctx.clip();
    for (var k = 0; k < 3; k++) {
      var p = (time * 0.45 + k / 3) % 1;
      ctx.beginPath(); ctx.arc(cx, cy, r * (0.12 + p * 0.95), 0, TAU);
      ctx.strokeStyle = 'rgba(215,251,255,' + (0.55 * (1 - p)) + ')'; ctx.lineWidth = Math.max(1.2, s * 0.03); ctx.stroke();
    }
    ctx.restore();
    var dx = DC[d], dy = DR[d], px = -dy, py = dx;
    var ox = cx + dx * r * 0.9, oy = cy + dy * r * 0.9, pulse = 0.85 + 0.15 * Math.sin(time * 5);
    ctx.fillStyle = '#effdff';
    ctx.beginPath();
    ctx.moveTo(ox + dx * s * 0.14 * pulse, oy + dy * s * 0.14 * pulse);
    ctx.lineTo(ox - dx * s * 0.03 + px * s * 0.1, oy - dy * s * 0.03 + py * s * 0.1);
    ctx.lineTo(ox - dx * s * 0.03 - px * s * 0.1, oy - dy * s * 0.03 - py * s * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#06243c'; ctx.lineWidth = Math.max(1, s * 0.022); ctx.stroke();
  }
  function drawBasin(cx, cy, s, fill, time) {
    var r = s * 0.33;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fillStyle = '#0a2038'; ctx.fill();
    if (fill > 0.01) {
      var rw = (r - s * 0.06) * Math.min(1, fill);
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r - s * 0.055, 0, TAU); ctx.clip();
      ctx.beginPath(); ctx.arc(cx, cy, rw, 0, TAU);
      var g = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.08, cx, cy, r);
      g.addColorStop(0, '#c4faff'); g.addColorStop(0.45, '#43dcff'); g.addColorStop(1, '#0f6d93');
      ctx.fillStyle = g; ctx.fill();
      if (fill > 0.9) {
        for (var k = 0; k < 3; k++) {
          var p = (time * 0.55 + k / 3) % 1;
          ctx.beginPath(); ctx.arc(cx, cy, (r - s * 0.07) * (0.2 + p * 0.75), 0, TAU);
          ctx.strokeStyle = 'rgba(225,252,255,' + (0.5 * (1 - p)) + ')'; ctx.lineWidth = Math.max(1.2, s * 0.028); ctx.stroke();
        }
      }
      ctx.restore();
    } else {
      ctx.strokeStyle = 'rgba(110,170,215,0.55)'; ctx.lineWidth = Math.max(1.6, s * 0.035); ctx.lineCap = 'round';
      var wdt = r * 0.46;
      for (var j = -1; j <= 1; j++) {
        var yy = cy + j * r * 0.34;
        ctx.beginPath();
        ctx.moveTo(cx - wdt, yy);
        ctx.quadraticCurveTo(cx - wdt / 2, yy - s * 0.05, cx, yy);
        ctx.quadraticCurveTo(cx + wdt / 2, yy + s * 0.05, cx + wdt, yy);
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
    if (fill >= 0.99) { ctx.shadowColor = 'rgba(63,227,255,0.85)'; ctx.shadowBlur = s * 0.22; }
    ctx.lineWidth = Math.max(2.5, s * 0.065); ctx.strokeStyle = fill >= 0.99 ? '#a8f5ff' : '#3b6f96'; ctx.stroke();
    ctx.restore();
  }
  function drawSandTile(x, y, s, tide, tick, time, r, c) {
    var cx = x + s / 2, cy = y + s / 2, i;
    for (i = 0; i < 16; i++) {
      var px = x + s * 0.15 + hash(r, c, i) * s * 0.70, py = y + s * 0.15 + hash(r, c, i + 40) * s * 0.70;
      ctx.beginPath(); ctx.arc(px, py, s * (0.022 + hash(r, c, i + 80) * 0.022), 0, TAU);
      ctx.fillStyle = i % 2 ? 'rgba(60,120,165,0.75)' : 'rgba(40,88,128,0.8)'; ctx.fill();
    }
    var lvl = 0, open = false;
    if (tide > 0 && tick != null) { lvl = Math.max(0, Math.min(1, tick / tide)); open = tick >= tide - 0.001; }
    ctx.save();
    rr(x + 2, y + 2, s - 4, s - 4, s * 0.13); ctx.clip();
    if (lvl > 0) {
      ctx.fillStyle = 'rgba(63,227,255,' + (open ? 0.26 : 0.08 + 0.14 * lvl) + ')';
      var wy = y + s - 2 - lvl * (s - 4);
      ctx.fillRect(x + 2, wy, s - 4, s - 4);
      if (open) { ctx.fillStyle = 'rgba(180,245,255,0.85)'; ctx.fillRect(x + 2, wy - s * 0.025, s - 4, Math.max(1.5, s * 0.035)); }
    }
    ctx.restore();
    // label pill
    var label = open ? 'OPEN' : (tide > 0 ? (tide * TICK).toFixed(1) + 's' : 'TIDE');
    var f = '700 ' + Math.round(Math.max(9, s * 0.21)) + 'px ' + FONT;
    ctx.font = f;
    var tw = ctx.measureText(label).width + s * 0.16, th = Math.max(13, s * 0.26);
    fillRR(cx - tw / 2, cy - th / 2, tw, th, 5, open ? 'rgba(12,88,118,0.92)' : 'rgba(5,19,36,0.9)', open ? 'rgba(140,240,255,0.8)' : 'rgba(90,160,200,0.45)', 1);
    txt(label, cx, cy + th * 0.32, f, open ? '#c9fbff' : '#9fd3ea', 'center');
  }
  function drawWall(x, y, s) {
    fillRR(x + 2, y + 2, s - 4, s - 4, s * 0.16, '#081626', 'rgba(70,140,190,0.14)', 1);
    var cx = x + s / 2, cy = y + s / 2;
    var blobs = [[-0.1, 0.1, 0.25, 0.19], [0.13, -0.05, 0.22, 0.17], [-0.03, -0.16, 0.17, 0.13]];
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i];
      ctx.beginPath();
      ctx.ellipse(cx + b[0] * s, cy + b[1] * s, b[2] * s, b[3] * s, (i - 1) * 0.35, 0, TAU);
      ctx.fillStyle = i === 1 ? '#12314f' : '#0f2a46'; ctx.fill();
      ctx.strokeStyle = 'rgba(40,95,140,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx - s * 0.14, cy - s * 0.02, s * 0.08, PI * 1.05, PI * 1.6);
    ctx.strokeStyle = 'rgba(110,190,230,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  function drawCell(idx, x, y, s, time, tick) {
    var cell = P.cells[idx], cx = x + s / 2, cy = y + s / 2, kind = cell.kind;
    if (kind === 'empty') {
      fillRR(x + 1.5, y + 1.5, s - 3, s - 3, s * 0.13, 'rgba(9,25,46,0.78)', 'rgba(70,150,200,0.10)', 1);
      ctx.fillStyle = 'rgba(70,150,200,0.13)';
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.2, s * 0.035), 0, TAU); ctx.fill();
      return;
    }
    if (kind === 'wall') { drawWall(x, y, s); return; }
    fillRR(x + 1.5, y + 1.5, s - 3, s - 3, s * 0.13, '#0b2038', 'rgba(75,165,220,0.26)', 1.2);
    if (kind === 'spring') { drawSpring(cx, cy, s, P.spring.d, time); return; }
    if (kind === 'basin') {
      var fill = 0;
      if (tick != null && wetArr) {
        var a = wetArr[idx];
        if (a >= 0) fill = Math.max(0, Math.min(1, (tick - a + 1) / 4));
      }
      drawBasin(cx, cy, s, fill, time);
      return;
    }
    if (kind === 'sand') { drawSandTile(x, y, s, L.tide, tick, time, (idx / L.w) | 0, idx % L.w); return; }
    var rot = curRots[cell.idx];
    if (cell.ch === 'v') { drawValve(cx, cy, s, rot); return; }
    if (cell.ch === 'k') { drawLeak(cx, cy, s, R.rotMask(5, rot), time); return; }
    if (cell.ch === 'h') { drawLeak(cx, cy, s, R.rotMask(6, rot), time); return; }
    var mask = R.rotMask(R.BASE_MASK[cell.ch], rot);
    if (cell.ch === 'f') drawPipe(cx, cy, s, mask, '#1ea6d4', '#8df3ff', s * 0.29, null);
    else drawPipe(cx, cy, s, mask, '#1b8fb8', '#7cecff', s * 0.30, null);
  }

  /* ---------------- game screen ---------------- */
  function computeWet() {
    var n = L.w * L.h, arr = new Array(n), i;
    for (i = 0; i < n; i++) arr[i] = -1;
    if (!flow) { wetArr = arr; return; }
    var res = flow.res, sp = P.spring;
    if (sp) arr[sp.r * L.w + sp.c] = 0;
    for (i = 0; i < res.edges.length; i++) {
      var e = res.edges[i], j = e.tr * L.w + e.tc;
      if (arr[j] < 0 || e.t1 < arr[j]) arr[j] = e.t1;
    }
    wetArr = arr;
  }
  function drawGameScreen(tick, interactive, hudTick) {
    var gm = gridGeom(), s = gm.s, gx = gm.gx, gy = gm.gy, r, c, i;
    computeWet();
    ctx.save();
    fillRR(gx - 12, gy - 12, gm.gw + 24, gm.gh + 24, 20, 'rgba(7,23,44,0.80)', 'rgba(70,160,215,0.26)', 1.5);
    ctx.restore();
    for (r = 0; r < L.h; r++) for (c = 0; c < L.w; c++) drawCell(r * L.w + c, gx + c * s, gy + r * s, s, bgT, tick);
    // wet overlay
    if (tick != null && flow) {
      for (i = 0; i < wetArr.length; i++) {
        if (wetArr[i] < 0 || tick < wetArr[i]) continue;
        var rr2 = (i / L.w) | 0, cc2 = i % L.w;
        if (P.cells[i].kind === 'basin' || P.cells[i].kind === 'sand') continue;
        var k = Math.max(0, Math.min(1, (tick - wetArr[i]) / 1.2));
        fillRR(gx + cc2 * s + 3, gy + rr2 * s + 3, s - 6, s - 6, s * 0.11, 'rgba(63,227,255,' + (0.10 * k) + ')', 'rgba(140,242,255,' + (0.34 * k) + ')', 1.5);
      }
    }
    // flow particles
    if (tick != null && flow) {
      var edges = flow.res.edges;
      ctx.save(); ctx.lineCap = 'round';
      for (i = 0; i < edges.length; i++) {
        var e = edges[i];
        if (tick < e.t0 || tick > e.t1 + 0.45) continue;
        var p = Math.max(0, Math.min(1, (tick - e.t0) / Math.max(0.001, e.t1 - e.t0)));
        var fx = gx + (e.fc + 0.5) * s, fy = gy + (e.fr + 0.5) * s;
        var tx = gx + (e.tc + 0.5) * s, ty = gy + (e.tr + 0.5) * s;
        var alpha = tick <= e.t1 ? 1 : Math.max(0, 1 - (tick - e.t1) / 0.45);
        var x1 = fx + (tx - fx) * p, y1 = fy + (ty - fy) * p;
        var q = Math.max(0, p - 0.35), x0 = fx + (tx - fx) * (q + (1 - p) * 0), y0 = fy + (ty - fy) * 0;
        x0 = fx + (tx - fx) * Math.max(0, p - 0.3); y0 = fy + (ty - fy) * Math.max(0, p - 0.3);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = 'rgba(63,227,255,0.55)'; ctx.lineWidth = s * 0.09;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.shadowColor = 'rgba(63,227,255,0.95)'; ctx.shadowBlur = s * 0.35;
        ctx.beginPath(); ctx.arc(x1, y1, s * 0.095, 0, TAU);
        ctx.fillStyle = '#e8fdff'; ctx.fill();
        ctx.shadowBlur = 0;
      }
      ctx.restore();
      // splashes
      var sp = flow.res.splashes;
      for (i = 0; i < sp.length; i++) {
        var spx = sp[i], age = tick - spx.t;
        if (age < -0.2 || age > 1.7) continue;
        var pp = Math.max(0, Math.min(1, (age + 0.2) / 1.9));
        var scx = gx + (spx.c + 0.5) * s, scy = gy + (spx.r + 0.5) * s;
        var bad = spx.why === 'sand' || spx.why === 'valve';
        ctx.save();
        ctx.globalAlpha = 1 - pp;
        ctx.strokeStyle = bad ? COL.coral : COL.cyanHi;
        ctx.lineWidth = Math.max(2, s * 0.055);
        ctx.beginPath(); ctx.arc(scx, scy, s * (0.12 + 0.36 * pp), 0, TAU); ctx.stroke();
        if (bad) {
          var d = s * (0.09 + 0.05 * pp);
          ctx.beginPath(); ctx.moveTo(scx - d, scy - d); ctx.lineTo(scx + d, scy + d);
          ctx.moveTo(scx + d, scy - d); ctx.lineTo(scx - d, scy + d); ctx.stroke();
        }
        ctx.restore();
      }
    }
    // hover highlight
    if (state === 'play') {
      var hc = cellAt(hover.x, hover.y);
      if (hc && P.cells[hc.r * L.w + hc.c].idx >= 0) {
        ctx.save();
        ctx.shadowColor = 'rgba(63,227,255,0.8)'; ctx.shadowBlur = 12;
        fillRR(gx + hc.c * s + 2, gy + hc.r * s + 2, s - 4, s - 4, s * 0.13, 'rgba(63,227,255,0.10)', 'rgba(150,244,255,0.95)', 2.5);
        ctx.restore();
      }
    }
    drawTopBar(interactive);
    drawHud(interactive, hudTick == null ? (tick == null ? 0 : tick) : hudTick);
  }
  function drawTopBar(interactive) {
    if (interactive) iconBtn('back', 34, 34, 18, 'back');
    else { ctx.beginPath(); ctx.arc(34, 34, 18, 0, TAU); ctx.fillStyle = 'rgba(12,36,64,0.6)'; ctx.fill(); }
    if (mode === 'campaign') {
      txt('LEVEL ' + String(levelIdx + 1).padStart(2, '0'), 64, 29, '700 11px ' + FONT, COL.cyan, 'left');
      txt(fit(L.name, 620, '700 20px ' + FONT_D), 64, 50, '700 20px ' + FONT_D, COL.text, 'left');
    } else {
      txt('ENDLESS TIDES · PUZZLE ' + (endless.round + 1), 64, 29, '700 11px ' + FONT, COL.cyan, 'left');
      txt(fit(L.name, 620, '700 20px ' + FONT_D), 64, 50, '700 20px ' + FONT_D, COL.text, 'left');
    }
    if (interactive) iconBtn('pause', 874, 34, 18, 'pause');
    else { ctx.beginPath(); ctx.arc(874, 34, 18, 0, TAU); ctx.fillStyle = 'rgba(12,36,64,0.6)'; ctx.fill(); }
    if (interactive) iconBtn('mute', 920, 34, 18, save.mute ? 'mute' : 'sound');
    else { ctx.beginPath(); ctx.arc(920, 34, 18, 0, TAU); ctx.fillStyle = 'rgba(12,36,64,0.6)'; ctx.fill(); }
    if (L.hint) txt(fit(L.hint, 880, '600 12.5px ' + FONT), W / 2, 72, '600 12.5px ' + FONT, COL.muted, 'center');
  }
  function drawHud(interactive, tick) {
    var y0 = 482;
    ctx.fillStyle = 'rgba(5,16,33,0.92)'; ctx.fillRect(0, y0, W, H - y0);
    ctx.fillStyle = 'rgba(63,227,255,0.22)'; ctx.fillRect(0, y0, W, 1);
    drawTopBarChips(tick);
    var flowing = state === 'flow';
    var canAct = interactive && !flowing;
    if (canAct) button('reset', 716, 492, 96, 40, 'RESET', 'ghost', 14);
    else { fillRR(716, 492, 96, 40, 12, 'rgba(14,42,74,0.5)', 'rgba(70,150,200,0.25)', 1.5); txt('RESET', 764, 507, '700 14px ' + FONT, COL.dim, 'center'); }
    if (canAct) {
      var gh = over(824, 488, 112, 46);
      hit('go', 824, 488, 112, 46);
      ctx.save();
      var gg = ctx.createLinearGradient(0, 488, 0, 534);
      gg.addColorStop(0, gh ? '#bdfbff' : '#7ceeff'); gg.addColorStop(1, gh ? '#45d2f4' : '#1fa6cf');
      if (gh) { ctx.shadowColor = 'rgba(63,227,255,0.65)'; ctx.shadowBlur = 18; }
      fillRR(824, 488, 112, 46, 14, gg, 'rgba(200,250,255,0.75)', 1.5);
      ctx.shadowBlur = 0;
      txt('GO', 862, 520, '700 22px ' + FONT, COL.ink, 'center');
      ctx.fillStyle = COL.ink;
      ctx.beginPath(); ctx.moveTo(886, 501); ctx.lineTo(886, 519); ctx.lineTo(902, 510); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      fillRR(824, 488, 112, 46, 14, 'rgba(14,42,74,0.55)', 'rgba(70,150,200,0.25)', 1.5);
      txt(flowing ? 'FLOWING' : 'GO', 880, 522, '700 17px ' + FONT, COL.dim, 'center');
    }
  }
  function drawTopBarChips(tick) {
    // moves
    var parOk = moves <= L.parMoves;
    txt('MOVES · PAR ' + L.parMoves, 26, 499, '700 10px ' + FONT, COL.dim, 'left');
    txt(moves + ' / ' + L.parMoves, 26, 524, '700 20px ' + FONT, parOk ? COL.text : COL.coral, 'left');
    // flow time
    var cur = state === 'flow' ? tick * TICK : (state === 'win' && win ? win.ticks * TICK : null);
    txt('FLOW TIME · PAR ' + fmtT(L.parTicks), 122, 499, '700 10px ' + FONT, COL.dim, 'left');
    txt(cur == null ? '—' : cur.toFixed(2) + 's', 122, 524, '700 20px ' + FONT, cur == null ? COL.dim : (state === 'win' && win && win.ticks <= L.parTicks ? COL.cyanHi : COL.text), 'left');
    // tide bar
    var bx = 286, bw = 150, by = 505, bh = 11;
    txt('TIDE', bx, 499, '700 10px ' + FONT, COL.dim, 'left');
    fillRR(bx, by, bw, bh, 5.5, '#0c243d', 'rgba(70,150,200,0.4)', 1);
    var prog = Math.max(0, Math.min(1, tick / L.maxTicks));
    if (prog > 0.005) {
      ctx.save(); rr(bx, by, bw, bh, 5.5); ctx.clip();
      var g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, '#1f9fc8'); g.addColorStop(1, '#7cecff');
      ctx.fillStyle = g; ctx.fillRect(bx, by, bw * prog, bh);
      ctx.restore();
    }
    if (L.tide > 0) {
      var mx = bx + bw * Math.min(1, L.tide / L.maxTicks);
      var open = tick >= L.tide - 0.001 && tick > 0;
      ctx.strokeStyle = open ? COL.cyanHi : COL.coral; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(mx, by - 4); ctx.lineTo(mx, by + bh + 3); ctx.stroke();
      ctx.fillStyle = open ? COL.cyanHi : COL.coral;
      ctx.beginPath(); ctx.moveTo(mx - 4, by - 3); ctx.lineTo(mx + 4, by - 3); ctx.lineTo(mx, by + 2); ctx.closePath(); ctx.fill();
      txt('opens ' + fmtT(L.tide), bx + bw + 8, 515, '600 11px ' + FONT, open ? COL.cyanHi : COL.muted, 'left');
    } else {
      txt((tick * TICK).toFixed(1) + 's', bx + bw + 8, 515, '600 11px ' + FONT, COL.muted, 'left');
    }
    // best
    txt('BEST', 532, 499, '700 10px ' + FONT, COL.dim, 'left');
    if (mode === 'campaign') {
      var best = save.best[levelIdx];
      if (best) {
        drawStarsRow(540, 517, 7, 15, best.stars);
        txt(best.moves + 'm · ' + fmtT(best.ticks), 586, 522, '700 13px ' + FONT, COL.muted, 'left');
      } else txt('No clear yet', 532, 522, '600 13px ' + FONT, COL.dim, 'left');
    } else {
      txt('Streak ' + endless.streak + ' · Best ' + save.endlessBest, 532, 522, '700 14px ' + FONT, COL.muted, 'left');
    }
  }

  /* ---------------- title ---------------- */
  function drawTitle() {
    var age = (nowMs - screenT0) / 1000, a = Math.min(1, age * 2.2);
    ctx.save(); ctx.globalAlpha = a;
    iconBtn('mute', 920, 36, 18, save.mute ? 'mute' : 'sound');
    var ts = totalStars();
    if (ts > 0) { drawStar(46, 36, 9, true); txt(ts + ' / ' + (LEVELS.length * 3), 62, 41, '700 14px ' + FONT, COL.muted, 'left'); }
    // title
    var y = 172 + (1 - a) * 14;
    ctx.save();
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.font = '800 80px ' + FONT_D;
    var word = 'TIDE LOCKS', spacing = 9, i, ws = [], total = 0;
    for (i = 0; i < word.length; i++) { var w = ctx.measureText(word[i]).width; ws.push(w); total += w + spacing; }
    total -= spacing;
    var x = 480 - total / 2;
    var g = ctx.createLinearGradient(0, y - 66, 0, y + 8);
    g.addColorStop(0, '#e6fdff'); g.addColorStop(0.48, '#6ceaff'); g.addColorStop(1, '#1a97c6');
    ctx.shadowColor = 'rgba(63,227,255,0.55)'; ctx.shadowBlur = 28;
    ctx.fillStyle = g;
    for (i = 0; i < word.length; i++) { ctx.fillText(word[i], x, y); x += ws[i] + spacing; }
    ctx.restore();
    // wave divider
    ctx.save();
    ctx.beginPath();
    for (var wx = 300; wx <= 660; wx += 6) {
      var wy = y + 26 + Math.sin(wx * 0.055 + bgT * 1.6) * 4.5;
      if (wx === 300) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
    }
    ctx.strokeStyle = 'rgba(110,236,255,0.75)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
    spaced('A CALM PUZZLE OF GATES, CHANNELS AND RISING WATER', 480, y + 58, '600 13px ' + FONT, COL.muted, 2.2);
    button('play', 340, 276, 280, 62, 'PLAY', 'primary', 24);
    button('howto', 340, 354, 280, 48, 'HOW TO PLAY', 'ghost', 15);
    txt('30 levels  ·  Endless Tides  ·  Progress saves on this device', 480, 516, '600 12px ' + FONT, COL.dim, 'center');
    ctx.restore();
  }

  /* ---------------- how to play ---------------- */
  function drawHowTo() {
    var age = (nowMs - screenT0) / 1000, a = Math.min(1, age * 3);
    drawBackdrop(bgT); dim(0.55);
    ctx.save(); ctx.globalAlpha = a;
    panel(480, 270, 800, 472);
    spaced('HOW TO PLAY', 480, 74, '700 22px ' + FONT_D, COL.cyan, 3);
    var rows = [
      ['elbow', 'Tap a gate to turn it clockwise. Right-click turns it back. Each turn is one move.'],
      ['spring', 'Press GO. Water flows from the spring through the open gates for a few seconds.'],
      ['basin', 'Fill every basin before the flow ends to clear the level.'],
      ['fork', 'Fork: water splits and takes both open branches.'],
      ['valve', 'One-way valve: water only passes the way the arrow points.'],
      ['sand', 'Sandbar: blocks water until its tide time. Water that arrives early is lost.'],
      ['leak', 'Leaky lock: slow. It delays the water, which can help or hurt with the tide.']
    ];
    var x0 = 122, yc = 112;
    for (var i = 0; i < rows.length; i++) {
      var cy = yc + i * 44, s = 34, kind = rows[i][0];
      fillRR(x0, cy - s / 2, s, s, 8, '#0b2038', 'rgba(75,165,220,0.3)', 1.2);
      var cx = x0 + s / 2;
      if (kind === 'elbow') drawPipe(cx, cy, s, 6, '#1b8fb8', '#7cecff', s * 0.30, null);
      else if (kind === 'spring') drawSpring(cx, cy, s, 1, bgT);
      else if (kind === 'basin') drawBasin(cx, cy, s, 1, bgT);
      else if (kind === 'fork') drawPipe(cx, cy, s, 14, '#1ea6d4', '#8df3ff', s * 0.29, null);
      else if (kind === 'valve') drawValve(cx, cy, s, 0);
      else if (kind === 'sand') drawSandTile(x0, cy - s / 2, s, 4, 0, bgT, 3, 5);
      else if (kind === 'leak') drawLeak(cx, cy, s, 5, bgT);
      txt(rows[i][1], 172, cy + 5, '600 14.5px ' + FONT, COL.text, 'left');
    }
    drawStar(152, 420, 7, true); drawStar(168, 420, 7, true);
    txt('Stars: 1 for clearing  ·  +1 for par moves  ·  +1 for par flow time', 186, 425, '600 12.5px ' + FONT, COL.muted, 'left');
    button('howclose', 390, 444, 180, 38, 'GOT IT', 'primary', 15);
    ctx.restore();
  }

  /* ---------------- level select ---------------- */
  function drawSelect() {
    var age = (nowMs - screenT0) / 1000, a = Math.min(1, age * 3);
    ctx.save(); ctx.globalAlpha = a;
    iconBtn('back', 38, 40, 18, 'back');
    spaced('SELECT A LOCK', 252, 47, '700 22px ' + FONT_D, COL.cyan, 2.5);
    var ts = totalStars(), maxS = LEVELS.length * 3;
    drawStar(774, 40, 9, true);
    txt(ts + ' / ' + maxS + ' stars', 790, 45, '700 14px ' + FONT, COL.muted, 'left');
    iconBtn('mute', 920, 40, 18, save.mute ? 'mute' : 'sound');
    var x0 = 30, y0 = 86, cw = 101, ch = 59, gx = 8, gy = 8;
    for (var i = 0; i < LEVELS.length; i++) {
      var col = i % 6, row = Math.floor(i / 6);
      var x = x0 + col * (cw + gx), y = y0 + row * (ch + gy);
      var unlocked = i < save.unlocked, cleared = (save.stars[i] | 0) > 0, cur = i === save.unlocked - 1;
      var hov = over(x, y, cw, ch);
      if (unlocked) {
        hit('lvl:' + i, x, y, cw, ch);
        ctx.save();
        if (cur || hov) { ctx.shadowColor = 'rgba(63,227,255,' + (cur ? 0.35 + 0.25 * Math.sin(bgT * 4) : 0.55) + ')'; ctx.shadowBlur = 14; }
        fillRR(x, y, cw, ch, 12, hov ? 'rgba(26,76,118,0.95)' : (cleared ? 'rgba(14,46,80,0.95)' : 'rgba(11,34,64,0.92)'),
          hov ? 'rgba(150,244,255,0.95)' : (cur ? 'rgba(90,225,255,0.85)' : (cleared ? 'rgba(80,180,225,0.55)' : 'rgba(70,150,200,0.4)')), cur || hov ? 2 : 1.4);
        ctx.restore();
        txt(String(i + 1).padStart(2, '0'), x + 10, y + 25, '700 18px ' + FONT, cleared ? COL.cyanHi : COL.text, 'left');
        drawStarsRow(x + 52, y + 19, 5.2, 12, save.stars[i] | 0);
        txt(fit(LEVELS[i].name, cw - 18, '600 10.5px ' + FONT), x + 10, y + 47, '600 10.5px ' + FONT, unlocked ? COL.muted : COL.dim, 'left');
      } else {
        hit('locked', x, y, cw, ch);
        fillRR(x, y, cw, ch, 12, 'rgba(8,20,38,0.8)', 'rgba(50,100,145,0.28)', 1.2);
        txt(String(i + 1).padStart(2, '0'), x + 10, y + 25, '700 18px ' + FONT, '#3a6a90', 'left');
        // padlock
        var lx = x + cw - 24, ly = y + 22;
        ctx.strokeStyle = '#38678c'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(lx, ly - 3, 4.5, PI, TAU); ctx.stroke();
        fillRR(lx - 6.5, ly - 3, 13, 10, 3, '#1d4568', null);
        txt(fit(LEVELS[i].name, cw - 18, '600 10.5px ' + FONT), x + 10, y + 47, '600 10.5px ' + FONT, '#3a6a90', 'left');
      }
    }
    // endless card
    var ex = 698, ey = 86, ew = 232, eh = 327, ehv = over(ex, ey, ew, eh);
    hit('endless', ex, ey, ew, eh);
    ctx.save();
    if (ehv) { ctx.shadowColor = 'rgba(63,227,255,0.5)'; ctx.shadowBlur = 18; }
    fillRR(ex, ey, ew, eh, 16, ehv ? 'rgba(20,64,104,0.95)' : 'rgba(11,36,68,0.92)', ehv ? 'rgba(150,244,255,0.9)' : 'rgba(80,180,225,0.5)', ehv ? 2 : 1.5);
    ctx.restore();
    // emblem: small wave rings
    var ecx = ex + ew / 2, ecy = ey + 78;
    for (var k = 0; k < 3; k++) {
      var pr = (bgT * 0.35 + k / 3) % 1;
      ctx.beginPath(); ctx.arc(ecx, ecy, 14 + pr * 26, 0, TAU);
      ctx.strokeStyle = 'rgba(100,232,255,' + (0.6 * (1 - pr)) + ')'; ctx.lineWidth = 3; ctx.stroke();
    }
    var eg = ctx.createRadialGradient(ecx - 5, ecy - 6, 2, ecx, ecy, 20);
    eg.addColorStop(0, '#a8f6ff'); eg.addColorStop(1, '#1b9cc8');
    ctx.beginPath(); ctx.arc(ecx, ecy, 16, 0, TAU); ctx.fillStyle = eg; ctx.fill();
    spaced('ENDLESS TIDES', ecx, ey + 138, '700 16px ' + FONT_D, COL.cyan, 1.5);
    var lines = ['A fresh puzzle every round.', 'New twists join as the tide', 'rises. How long can you go?'];
    for (var li = 0; li < lines.length; li++) txt(lines[li], ecx, ey + 166 + li * 18, '600 12px ' + FONT, COL.muted, 'center');
    drawStar(ecx - 62, ey + 240, 8, save.endlessBest > 0);
    txt('Best streak: ' + save.endlessBest, ecx - 46, ey + 245, '700 15px ' + FONT, COL.text, 'left');
    button('endless', ex + 36, ey + 268, ew - 72, 40, 'START', ehv ? 'primary' : 'ghost', 15);
    txt('Tap a lock to play. Clear a level to open the next.', W / 2, 512, '600 12px ' + FONT, COL.dim, 'center');
    ctx.restore();
  }

  /* ---------------- overlays ---------------- */
  function drawPause() {
    dim(0.62);
    panel(480, 270, 420, 356);
    spaced('PAUSED', 480, 166, '700 26px ' + FONT_D, COL.cyan, 4);
    txt((mode === 'campaign' ? 'Level ' + (levelIdx + 1) + ' · ' : 'Endless puzzle ' + (endless.round + 1) + ' · ') + L.name, 480, 196, '600 13px ' + FONT, COL.muted, 'center');
    button('resumePause', 340, 220, 280, 48, 'RESUME', 'primary', 17);
    button('restartPause', 340, 278, 280, 42, 'RESTART LEVEL', 'ghost', 14);
    button('soundPause', 340, 328, 136, 40, save.mute ? 'SOUND OFF' : 'SOUND ON', 'ghost', 12.5);
    button('levelsPause', 484, 328, 136, 40, 'LEVELS', 'ghost', 12.5);
  }
  function drawWin() {
    var w = win, panelH = 382, top = 270 - panelH / 2;
    panel(480, 270, 540, panelH);
    spaced(mode === 'campaign' ? 'LEVEL CLEARED' : 'TIDE CLEARED', 480, top + 52, '700 26px ' + FONT_D, COL.cyan, 3.5);
    var allClear = mode === 'campaign' && levelIdx === LEVELS.length - 1;
    var sub = mode === 'endless' ? 'Streak ' + endless.streak + '  ·  Best ' + save.endlessBest
      : (allClear ? 'All 30 locks are clear. Endless Tides is open.' : L.name);
    txt(sub, 480, top + 78, '600 13.5px ' + FONT, COL.muted, 'center');
    // stars
    var ages = [], i;
    for (i = 0; i < 3; i++) {
      var st = (nowMs - screenT0 - 320 - i * 330) / 1000;
      ages.push(st);
      var filled = i < w.stars && st >= 0;
      var sc = 1;
      if (filled) sc = 1 + 0.45 * Math.max(0, 1 - st * 4);
      drawStar(480 + (i - 1) * 76, top + 136, 28, filled, filled ? 1 : 0.9, sc);
    }
    // stat lines
    var y1 = top + 208;
    var parM = w.moves <= L.parMoves, parT = w.ticks <= L.parTicks;
    txt('Moves', 330, y1, '600 13px ' + FONT, COL.dim, 'left');
    txt(w.moves + '  (par ' + L.parMoves + ')', 630, y1, '700 15px ' + FONT, parM ? COL.cyanHi : COL.text, 'right');
    txt('Flow time', 330, y1 + 26, '600 13px ' + FONT, COL.dim, 'left');
    txt(fmtT(w.ticks) + '  (par ' + fmtT(L.parTicks) + ')', 630, y1 + 26, '700 15px ' + FONT, parT ? COL.cyanHi : COL.text, 'right');
    if (w.newBest) txt(mode === 'endless' ? 'New best streak!' : 'New best!', 480, y1 + 54, '700 13.5px ' + FONT, COL.cyan, 'center');
    else if (mode === 'campaign' && w.prevBest) txt('Best: ' + w.prevBest.moves + ' moves · ' + fmtT(w.prevBest.ticks), 480, y1 + 54, '600 12.5px ' + FONT, COL.dim, 'center');
    var by = top + panelH - 68;
    button('next', 480 - 186, by, 190, 46, mode === 'endless' ? 'NEXT PUZZLE' : (allClear ? 'ENDLESS TIDES' : 'NEXT LEVEL'), 'primary', 15);
    button('retry', 480 + 16, by, 82, 46, 'RETRY', 'ghost', 13);
    button('levels', 480 + 110, by, 78, 46, 'LEVELS', 'ghost', 13);
  }
  function drawFail() {
    panel(480, 270, 500, 304);
    spaced('BASINS LEFT DRY', 480, 166, '700 26px ' + FONT_D, COL.coral, 2.5);
    var res = flow.res, dry = 0, i;
    for (i = 0; i < res.arrivals.length; i++) if (res.arrivals[i] > 1e8) dry++;
    txt(dry + (dry === 1 ? ' basin' : ' basins') + ' out of ' + P.nBasins + ' stayed dry.', 480, 202, '600 15px ' + FONT, COL.text, 'center');
    var msg = 'Check every joint, arrow and tide time, then try again.';
    if (L.tide > 0) msg = 'Water that reaches a sandbar early is lost. The tide opens at ' + fmtT(L.tide) + '.';
    txt(msg, 480, 230, '600 12.5px ' + FONT, COL.muted, 'center');
    if (mode === 'endless') txt('Streak ended. Best streak: ' + save.endlessBest, 480, 256, '600 12.5px ' + FONT, COL.coralDim, 'center');
    var by = 270 + 152 - 62;
    button('retry', 480 - 190, by, 190, 46, 'TRY AGAIN', 'coral', 16);
    if (mode === 'endless') button('endlessNew', 480 - 0 + 10, by, 180, 46, 'NEW PUZZLE', 'ghost', 14);
    else button('levels', 480 + 10, by, 180, 46, 'LEVELS', 'ghost', 14);
  }

  /* ---------------- main draw ---------------- */
  function draw() {
    hot = [];
    ctx.clearRect(0, 0, W, H);
    var t = bgT;
    switch (state) {
      case 'title':
        drawBackdrop(t); drawTitle(); break;
      case 'howto':
        drawHowTo(); break;
      case 'select':
        drawBackdrop(t); drawSelect(); break;
      case 'play':
        drawBackdrop(t); drawGameScreen(null, true, 0); break;
      case 'flow':
        drawBackdrop(t); drawGameScreen(flow.t, false, flow.t); break;
      case 'paused':
        drawBackdrop(t); drawGameScreen(null, false, 0); drawPause(); break;
      case 'win':
        drawBackdrop(t); drawGameScreen(flow ? flow.endTick : null, false, flow ? flow.endTick : 0);
        ctx.fillStyle = 'rgba(3,9,20,0.62)'; ctx.fillRect(0, 0, W, H);
        drawWin(); break;
      case 'fail':
        drawBackdrop(t); drawGameScreen(flow ? flow.endTick : null, false, flow ? flow.endTick : 0);
        ctx.fillStyle = 'rgba(3,9,20,0.62)'; ctx.fillRect(0, 0, W, H);
        drawFail(); break;
    }
    // cursor
    var cur = 'default', i;
    for (i = hot.length - 1; i >= 0; i--) {
      var h = hot[i];
      if (hover.x >= h.x && hover.x <= h.x + h.w && hover.y >= h.y && hover.y <= h.y + h.h) {
        cur = h.id === 'locked' ? 'not-allowed' : 'pointer';
        break;
      }
    }
    if (cur === 'default' && state === 'play') {
      var hc = cellAt(hover.x, hover.y);
      if (hc && P.cells[hc.r * L.w + hc.c].idx >= 0) cur = 'pointer';
    }
    if (cv.style.cursor !== cur) cv.style.cursor = cur;
  }

  /* ---------------- update ---------------- */
  function update() {
    var dt = lastFrame ? Math.min(0.05, (nowMs - lastFrame) / 1000) : 0.016;
    lastFrame = nowMs;
    bgT += dt;
    if (state === 'flow' && flow) {
      flow.t = (nowMs - flow.t0) / 1000 / TICK;
      if (flow.t >= flow.endTick) finishFlow();
    } else if (state === 'win' && win) {
      var want = 0, tt = nowMs - screenT0 - 320;
      for (var i = 0; i < win.stars; i++) if (tt >= i * 330) want = i + 1;
      if (want > win.lastSfx) { for (var k = win.lastSfx; k < want; k++) sfxStar(k); win.lastSfx = want; }
      win.shown = want;
    }
  }
  var lastFrame = 0;
  function frame(ts) {
    nowMs = ts || (window.performance ? performance.now() : Date.now());
    resize();
    update();
    draw();
    requestAnimationFrame(frame);
  }

  /* ---------------- input ---------------- */
  function toLocal(e) {
    var rc = cv.getBoundingClientRect();
    return { x: (e.clientX - rc.left) / rc.width * W, y: (e.clientY - rc.top) / rc.height * H };
  }
  function dispatch(id) {
    if (id.indexOf('lvl:') === 0) { startLevel(parseInt(id.slice(4), 10)); return; }
    switch (id) {
      case 'play': openSelect(); sfxUi(); break;
      case 'howto': howReturn = 'title'; setScreen('howto'); sfxUi(); break;
      case 'howclose': setScreen(howReturn); sfxBack(); break;
      case 'back': openTitle(); sfxBack(); break;
      case 'mute': toggleMute(); break;
      case 'locked': sfxDeny(); break;
      case 'endless': startEndless(); break;
      case 'pause': pauseGame(); break;
      case 'resumePause': resumeGame(); break;
      case 'restartPause': retryLevel(); break;
      case 'soundPause': toggleMute(); break;
      case 'levelsPause': openSelect(); sfxBack(); break;
      case 'levels': openSelect(); sfxBack(); break;
      case 'reset': resetLevel(); break;
      case 'go': pressGo(); break;
      case 'retry': retryLevel(); break;
      case 'next': winNext(); break;
      case 'endlessNew': newEndlessPuzzle(endless.round + 1, true); sfxUi(); break;
    }
  }
  function openTitle() { flow = null; setScreen('title'); }
  function openSelect() { flow = null; setScreen('select'); }
  function handleHot(x, y) {
    for (var i = hot.length - 1; i >= 0; i--) {
      var h = hot[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { dispatch(h.id); return true; }
    }
    return false;
  }
  cv.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    audio();
    var p = toLocal(e);
    hover.x = p.x; hover.y = p.y;
    if (e.button === 2) {
      var hc = cellAt(p.x, p.y);
      if (hc) rotateAt(hc.r, hc.c, -1);
      return;
    }
    if (handleHot(p.x, p.y)) return;
    var c2 = cellAt(p.x, p.y);
    if (c2 && state === 'play') {
      if (!rotateAt(c2.r, c2.c, 1)) sfxDeny();
    }
  }, { passive: false });
  cv.addEventListener('pointermove', function (e) {
    var p = toLocal(e); hover.x = p.x; hover.y = p.y;
  });
  cv.addEventListener('pointerleave', function () { hover.x = -999; hover.y = -999; });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'm' || k === 'M') { toggleMute(); return; }
    if (state === 'play') {
      if (k === ' ' || k === 'Enter') { e.preventDefault(); pressGo(); }
      else if (k === 'r' || k === 'R') resetLevel();
      else if (k === 'Escape' || k === 'p' || k === 'P') pauseGame();
      else if (k === 'b' || k === 'B' || k === 'Backspace') { e.preventDefault(); openSelect(); }
    } else if (state === 'paused') {
      if (k === 'Escape' || k === 'p' || k === 'P' || k === ' ' || k === 'Enter') { e.preventDefault(); resumeGame(); }
    } else if (state === 'win') {
      if (k === ' ' || k === 'Enter' || k === 'ArrowRight') { e.preventDefault(); winNext(); }
      else if (k === 'r' || k === 'R') retryLevel();
      else if (k === 'Escape') { openSelect(); sfxBack(); }
    } else if (state === 'fail') {
      if (k === ' ' || k === 'Enter' || k === 'r' || k === 'R') { e.preventDefault(); retryLevel(); }
      else if (k === 'Escape') { openSelect(); sfxBack(); }
    } else if (state === 'howto') {
      if (k === 'Escape' || k === ' ' || k === 'Enter') { e.preventDefault(); setScreen(howReturn); sfxBack(); }
    } else if (state === 'select') {
      if (k === 'Escape') { openTitle(); sfxBack(); }
    } else if (state === 'title') {
      if (k === 'Enter' || k === ' ') { e.preventDefault(); openSelect(); sfxUi(); }
    }
  });

  /* ---------------- boot ---------------- */
  function resize() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Small read-only hook for automated tests and curious players.
  window.TideLocks = {
    read: function () {
      return {
        state: state, mode: mode, levelIdx: levelIdx, moves: moves, level: L, curRots: curRots ? curRots.slice() : null,
        win: win ? { stars: win.stars, moves: win.moves, ticks: win.ticks } : null,
        flow: flow ? { t: flow.t, endTick: flow.endTick, full: flow.full, startTicks: flow.res.tick, edgeCount: flow.res.edges.length, splashCount: flow.res.splashes.length } : null,
        endless: { round: endless.round, streak: endless.streak }, save: JSON.parse(JSON.stringify(save))
      };
    },
    cellCenter: function (r, c) {
      var gm = gridGeom(), rc = cv.getBoundingClientRect();
      return { x: rc.left + (gm.gx + (c + 0.5) * gm.s) / W * rc.width, y: rc.top + (gm.gy + (r + 0.5) * gm.s) / H * rc.height };
    },
    hot: function () { return hot.slice(); }
  };

  requestAnimationFrame(frame);
})();
