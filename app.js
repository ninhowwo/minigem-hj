'use strict';
/* ================= ROULETTE QUIZ — KNOWLEDGE MEETS LUCK ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
const sgnCls = n => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

const KEY = 'casinoquiz.v1';
const TOTAL = 25, NTEAMS = 5, MAIN = 20, START_COINS = 100, STAKE_PCT = 25, WRONG_FINE = 5, QTIME = 20, SPIN_MS = 7000;
const LETTERS = ['A', 'B', 'C', 'D'];
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const colorOf = n => (n === 0 ? 'GREEN' : REDS.has(n) ? 'RED' : 'BLACK');
const BETS = {
  RED: { odds: '18/37', pay: 1, payLabel: '1 : 1' },
  BLACK: { odds: '18/37', pay: 1, payLabel: '1 : 1' },
  ZERO: { odds: '1/37', pay: 50, payLabel: '50 : 1' },
};
const COLOR_VI = { RED: 'RED', BLACK: 'BLACK', GREEN: 'GREEN' };

/* ---------------- state ---------------- */
const blankQ = () => ({ text: '', A: '', B: '', C: '', D: '', answer: '', explain: '' });
function defaultState() {
  return {
    phase: 'setup',
    teamNames: Array.from({ length: NTEAMS }, (_, i) => 'TEAM ' + pad(i + 1)),
    questions: Array.from({ length: TOTAL }, blankQ),
    game: null,
    volume: .7,
  };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.questions) && s.questions.length === TOTAL && Array.isArray(s.teamNames)) return s;
  } catch (e) { }
  return defaultState();
}
let S = load();
// one-time: questions 01, 02, 13 and 14 become True / False
// one-time: questions 07, 08, 09, 15 and 17 become fill-in-the-blank (correct option text carried over as the answer)
if (!S.fillInit) {
  [6, 7, 8, 14, 16].forEach(i => {
    const q = S.questions[i]; if (!q || q.type === 'fill') return;
    const carried = q.type !== 'tf' && LETTERS.includes(q.answer) ? String(q[q.answer] || '').trim() : '';
    q._mc = { A: q.A, B: q.B, C: q.C, D: q.D, answer: q.answer };
    q.type = 'fill'; q.fill = carried; q.A = q.B = q.C = q.D = ''; q.answer = '';
  });
  S.fillInit = true; save();
}
if (!S.tfInit) {
  [0, 1, 12, 13].forEach(i => {
    const q = S.questions[i]; if (!q) return;
    const wasTF = /^(đúng|true)$/i.test(String(q.A).trim()) && /^(sai|false)$/i.test(String(q.B).trim());
    q.type = 'tf'; q.A = 'TRUE'; q.B = 'FALSE'; q.C = ''; q.D = '';
    if (!wasTF) q.answer = '';
  });
  S.tfInit = true; save();
}
if (typeof S.volume !== 'number') S.volume = S.muted ? 0 : .7; delete S.muted;
const vol = () => S.volume;
function save() { if (typeof TUT !== 'undefined' && TUT) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
const G = () => S.game;

const isTF = q => q && q.type === 'tf';
const isFill = q => q && q.type === 'fill';
const optLetters = q => isFill(q) ? [] : isTF(q) ? ['A', 'B'] : LETTERS;
const TF_LABEL = { A: 'TRUE', B: 'FALSE' };
S.questions.forEach(q => { if (q && q.type === 'tf') { q.A = 'TRUE'; q.B = 'FALSE'; } });
const qValid = q => !!(q && q.text.trim() && (isFill(q) ? !!String(q.fill || '').trim() : optLetters(q).every(l => String(q[l]).trim()) && optLetters(q).includes(q.answer)));
function qProblems(q) {
  const p = [];
  if (!q.text.trim()) p.push('nội dung câu hỏi');
  if (isFill(q)) { if (!String(q.fill || '').trim()) p.push('đáp án cần điền'); return p; }
  if (!isTF(q)) LETTERS.forEach(l => { if (!String(q[l]).trim()) p.push('phương án ' + l); });
  if (!optLetters(q).includes(q.answer)) p.push(isTF(q) ? 'chọn True hay False' : 'đáp án đúng');
  return p;
}
const validCount = () => S.questions.filter(qValid).length;
const teamOfTurn = t => t % NTEAMS;
const isFinal = t => t >= MAIN;
const stakeFor = (coins, allin) => (coins <= 0 ? 0 : allin ? coins : Math.max(1, Math.floor(coins * STAKE_PCT / 100)));
function ranking(teams) {
  return teams.map((_, i) => i).sort((a, b) =>
    teams[b].coins - teams[a].coins || teams[b].correct - teams[a].correct || teams[b].net - teams[a].net || tbCmp(teams[b].tb, teams[a].tb) || a - b);
}
// tiebreak spins: list of numbers per team, compared round by round
function tbCmp(x = [], y = []) { for (let k = 0; k < Math.max(x.length, y.length); k++) { const d = (x[k] ?? -1) - (y[k] ?? -1); if (d) return d; } return 0; }
function findTie(teams) {
  const key = t => [t.coins, t.correct, t.net, (t.tb || []).join('.')].join('|'), groups = {};
  ranking(teams).forEach(i => (groups[key(teams[i])] ||= []).push(i));
  return Object.values(groups).find(g => g.length > 1) || null;
}
// Hidden "sure win" rounds: team index -> round (0-based count of that team's turns)
const SURE_WIN = { 0: 0, 2: 0, 1: 1, 3: 1, 4: 1 }; // TEAM 01 & 03 in round 1, TEAM 02, 04 & 05 in round 2
function randInt(n) { const a = new Uint32Array(1), lim = Math.floor(4294967296 / n) * n; let x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim); return x % n; }
function rand37() { // unbiased 0..36 — each of the 37 pockets is equally likely
  const a = new Uint32Array(1), lim = Math.floor(4294967296 / 37) * 37;
  let x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim);
  return x % 37;
}

/* ---------------- sound ---------------- */
function recoverStalledAudio(ctx) {
  let last = -1, restarting = false, resuming = false;
  const timer = setInterval(async () => {
    if (ctx.state === 'closed') { clearInterval(timer); return; }
    if (document.hidden) { last = -1; return; }
    if (restarting) {
      if (resuming) return; resuming = true; last = -1;
      try { await ctx.resume(); restarting = false; } catch { } finally { resuming = false; }
      return;
    }
    if (ctx.state !== 'running') { last = -1; return; }
    if (ctx.currentTime === last) { restarting = true; await ctx.suspend(); return; }
    last = ctx.currentTime;
  }, 1000);
  return () => clearInterval(timer);
}
const Snd = (() => {
  let ctx = null, master = null;
  function ac() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      ctx = new C(); master = ctx.createGain(); master.gain.value = vol(); master.connect(ctx.destination);
      recoverStalledAudio(ctx);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(f, dur, o = {}) {
    if (!vol()) return; const c = ac(); if (!c) return;
    const t = c.currentTime + (o.at || 0), osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || .2, t + .012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master); osc.start(t); osc.stop(t + dur + .05);
  }
  function noise(dur, nv = .15, at = 0, freq = 1200) {
    if (!vol()) return; const c = ac(); if (!c) return;
    const t = c.currentTime + at, len = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = nv;
    s.buffer = b; s.connect(f).connect(g).connect(master); s.start(t);
  }
  const notes = (arr, step, o) => arr.forEach((f, i) => tone(f, o.dur || .25, { ...o, at: i * step }));
  return {
    unlock: () => ac(),
    setVol: v => { if (master) master.gain.value = v; },
    click: () => tone(660, .06, { type: 'triangle', vol: .08 }),
    tick: () => tone(2200, .025, { type: 'square', vol: .035 }),
    beep: () => tone(880, .12, { type: 'square', vol: .07 }),
    chip: () => { tone(1400, .05, { type: 'triangle', vol: .1 }); tone(1900, .05, { type: 'triangle', vol: .08, at: .04 }); },
    whoosh: () => noise(.8, .25, 0, 700),
    correct: () => notes([660, 880, 1320], .1, { type: 'triangle', vol: .18, dur: .35 }),
    wrong: () => { tone(220, .5, { type: 'sawtooth', vol: .12, slide: 110 }); },
    timeout: () => { tone(330, .25, { type: 'square', vol: .1 }); tone(220, .5, { type: 'square', vol: .1, at: .25 }); },
    win: () => { notes([523, 659, 784, 1046], .12, { type: 'triangle', vol: .2, dur: .4 }); noise(.3, .1, .45, 5000); },
    lose: () => notes([392, 330, 262, 196], .16, { type: 'sawtooth', vol: .08, dur: .3 }),
    jackpot: () => {
      notes([523, 659, 784, 1046, 1318, 1568, 2093], .09, { type: 'square', vol: .1, dur: .3 });
      notes([1046, 1318, 1568, 2093], .12, { type: 'triangle', vol: .18, dur: .6, at: 0 });
      for (let i = 0; i < 10; i++) tone(1800 + Math.random() * 1600, .2, { type: 'sine', vol: .06, at: .7 + i * .08 });
    },
    fanfare: () => { notes([392, 523, 659, 784, 659, 784, 1046], .15, { type: 'triangle', vol: .2, dur: .45 }); },
    final: () => { tone(110, 1.4, { type: 'sawtooth', vol: .15, slide: 55 }); notes([330, 392, 494, 659], .18, { type: 'square', vol: .08, dur: .5, at: .2 }); },
  };
})();
const music = new Audio('music.mp3'); music.loop = true; music.volume = .35; music.preload = 'auto';
function syncMusic() { music.volume = Math.min(1, vol() * .6); Snd.setVol(vol()); if (!vol()) music.pause(); else if (music.paused) music.play().catch(() => { }); }
const volIcon = v => v <= 0 ? '🔇' : v < .4 ? '🔈' : v < .75 ? '🔉' : '🔊';
const volHTML = () => `<div class="vol"><button class="icon-btn" data-act="mute" title="Mute / unmute">${volIcon(vol())}</button><input type="range" class="volrange" min="0" max="100" step="1" value="${Math.round(vol() * 100)}" aria-label="Volume"></div>`;
let lastVol = .7;
function setVolume(v, quiet) {
  S.volume = Math.max(0, Math.min(1, v)); if (S.volume > 0) lastVol = S.volume; save(); syncMusic();
  document.querySelectorAll('.vol').forEach(w => { w.querySelector('button').textContent = volIcon(S.volume); const i = w.querySelector('input'); if (!quiet || i !== document.activeElement) i.value = Math.round(S.volume * 100); i.style.setProperty('--p', Math.round(S.volume * 100) + '%'); });
}
document.addEventListener('input', e => { if (e.target.classList.contains('volrange')) setVolume(e.target.value / 100, true); });
document.addEventListener('pointerdown', () => { Snd.unlock(); syncMusic(); }, { once: true });
document.addEventListener('keydown', () => syncMusic(), { once: true });

/* ---------------- confetti / fx ---------------- */
const FX = (() => {
  const cv = $('#fx'), ctx = cv.getContext('2d'); let parts = [], running = false;
  function size() { const d = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * d; cv.height = innerHeight * d; ctx.setTransform(d, 0, 0, d, 0, 0); }
  addEventListener('resize', size); size();
  function burst(n, colors, opts = {}) {
    for (let i = 0; i < n; i++) {
      const fromTop = opts.rain;
      parts.push({
        x: fromTop ? Math.random() * innerWidth : innerWidth / 2 + (Math.random() - .5) * 200,
        y: fromTop ? -20 - Math.random() * innerHeight * .6 : innerHeight * .45,
        vx: fromTop ? (Math.random() - .5) * 2 : (Math.random() - .5) * 16, vy: fromTop ? 2 + Math.random() * 3 : -6 - Math.random() * 12,
        w: 6 + Math.random() * 8, h: 4 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .3,
        c: colors[(Math.random() * colors.length) | 0], life: 0, max: 200 + Math.random() * 120, coin: Math.random() < (opts.coins || 0),
      });
    }
    if (!running) { running = true; requestAnimationFrame(loop); }
  }
  function loop() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(p => p.life < p.max && p.y < innerHeight + 40);
    for (const p of parts) {
      p.life++; p.vy += .22; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.min(1, (p.max - p.life) / 40);
      if (p.coin) {
        const sy = Math.abs(Math.cos(p.r * 2)) + .08; ctx.scale(1, sy);
        ctx.fillStyle = p.chip || (p.chip = ['#c8202b', '#111', '#0d8f4c', '#1f4fb8'][(Math.random() * 4) | 0]);
        ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
        ctx.strokeStyle = '#f5efe0'; ctx.lineWidth = 3.4; ctx.setLineDash([3.2, 4.6]); ctx.beginPath(); ctx.arc(0, 0, 8.3, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.stroke();
      } else { ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r))); }
      ctx.restore();
    }
    if (parts.length) requestAnimationFrame(loop); else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  return {
    win() { burst(140, ['#f7dc84', '#d4af37', '#ffffff', '#ff4b55'], { coins: .3 }); },
    jackpot() {
      const c = ['#f7dc84', '#d4af37', '#2bd47f', '#ffffff', '#0d8f4c'];
      burst(260, c, { coins: .45 }); setTimeout(() => burst(220, c, { rain: true, coins: .5 }), 500); setTimeout(() => burst(200, c, { coins: .4 }), 1300);
    },
    champion() {
      const c = ['#f7dc84', '#d4af37', '#ffffff', '#ff4b55', '#2bd47f'];
      burst(200, c, { coins: .3 }); setTimeout(() => burst(260, c, { rain: true, coins: .3 }), 600); setTimeout(() => burst(200, c, { coins: .3 }), 1600);
    },
  };
})();

/* ---------------- roulette wheel drawing ---------------- */
const SEG = Math.PI * 2 / 37;
function drawWheel(cv, rot, hi = -1, ball = null) {
  const size = cv.clientWidth; if (!size) return;
  const dpr = Math.min(2, devicePixelRatio || 1), px = Math.round(size * dpr);
  if (cv.width !== px) { cv.width = cv.height = px; }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size, size);
  const c = size / 2, R = c * .98;
  // outer gold rim
  let g = ctx.createRadialGradient(c, c, R * .86, c, c, R);
  g.addColorStop(0, '#5a4215'); g.addColorStop(.45, '#f7dc84'); g.addColorStop(.7, '#d4af37'); g.addColorStop(1, '#6b4f10');
  ctx.beginPath(); ctx.arc(c, c, R, 0, 7); ctx.fillStyle = g; ctx.fill();
  // wooden ball track
  g = ctx.createRadialGradient(c, c, R * .7, c, c, R * .9);
  g.addColorStop(0, '#1a0c04'); g.addColorStop(1, '#3d2210');
  ctx.beginPath(); ctx.arc(c, c, R * .9, 0, 7); ctx.fillStyle = g; ctx.fill();
  const ro = R * .8, ri = R * .52;
  ctx.font = `800 ${Math.max(8, R * .068)}px "Times New Roman",Times,serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 37; i++) {
    const n = WHEEL[i], mid = rot + i * SEG - Math.PI / 2, a0 = mid - SEG / 2, a1 = mid + SEG / 2;
    ctx.beginPath(); ctx.arc(c, c, ro, a0, a1); ctx.arc(c, c, ri, a1, a0, true); ctx.closePath();
    const col = colorOf(n);
    ctx.fillStyle = col === 'GREEN' ? '#0d8f4c' : col === 'RED' ? '#c8202b' : '#0f1013';
    ctx.fill(); ctx.strokeStyle = '#b8942e'; ctx.lineWidth = Math.max(1, R * .006); ctx.stroke();
    ctx.save(); ctx.translate(c + Math.cos(mid) * (ro - R * .07), c + Math.sin(mid) * (ro - R * .07)); ctx.rotate(mid + Math.PI / 2);
    ctx.fillStyle = '#fff'; ctx.fillText(String(n), 0, 0); ctx.restore();
  }
  if (hi >= 0) {
    const mid = rot + hi * SEG - Math.PI / 2;
    ctx.save(); ctx.beginPath(); ctx.arc(c, c, ro + 2, mid - SEG / 2, mid + SEG / 2); ctx.arc(c, c, ri - 2, mid + SEG / 2, mid - SEG / 2, true); ctx.closePath();
    ctx.shadowColor = '#fff3b0'; ctx.shadowBlur = 24; ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = R * .02; ctx.stroke(); ctx.restore();
  }
  // pocket separator ring
  ctx.beginPath(); ctx.arc(c, c, ri, 0, 7); ctx.strokeStyle = '#d4af37'; ctx.lineWidth = R * .012; ctx.stroke();
  // inner cone
  g = ctx.createRadialGradient(c - R * .1, c - R * .1, R * .05, c, c, ri);
  g.addColorStop(0, '#3a2a14'); g.addColorStop(.6, '#20150a'); g.addColorStop(1, '#0d0904');
  ctx.beginPath(); ctx.arc(c, c, ri * .97, 0, 7); ctx.fillStyle = g; ctx.fill();
  // spokes
  ctx.save(); ctx.translate(c, c); ctx.rotate(rot);
  for (let k = 0; k < 4; k++) {
    ctx.rotate(Math.PI / 4);
    const sg = ctx.createLinearGradient(-ri * .8, 0, ri * .8, 0); sg.addColorStop(0, '#6b4f10'); sg.addColorStop(.5, '#f7dc84'); sg.addColorStop(1, '#6b4f10');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-ri * .78, -R * .018, ri * 1.56, R * .036, R * .018) : ctx.rect(-ri * .78, -R * .018, ri * 1.56, R * .036); ctx.fill();
  }
  ctx.restore();
  g = ctx.createRadialGradient(c - R * .03, c - R * .03, 2, c, c, R * .12);
  g.addColorStop(0, '#fff6c8'); g.addColorStop(.5, '#d4af37'); g.addColorStop(1, '#5a4215');
  ctx.beginPath(); ctx.arc(c, c, R * .11, 0, 7); ctx.fillStyle = g; ctx.fill();
  // ball
  if (ball) {
    const rad = ball.r * R, a = ball.a - Math.PI / 2, bx = c + Math.cos(a) * rad, by = c + Math.sin(a) * rad;
    g = ctx.createRadialGradient(bx - R * .01, by - R * .01, 1, bx, by, R * .03);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#a9adb5');
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6; ctx.beginPath(); ctx.arc(bx, by, R * .028, 0, 7); ctx.fillStyle = g; ctx.fill(); ctx.restore();
  }
}
const wheelState = { rot: 0, hi: -1, ball: null, spinning: false };
const POCKET_R = .58, TRACK_R = .85;
function idleLoop(now) {
  const dt = Math.min(50, now - (idleLoop.last || now)); idleLoop.last = now;
  const hero = $('#heroWheel');
  if (hero && S.phase === 'setup') { idleLoop.hr = (idleLoop.hr || 0) + dt * .00025; drawWheel(hero, idleLoop.hr); }
  const w = $('#wheel');
  if (w && !wheelState.spinning) {
    if (G() && G().step === 'roulette' && !G().paused) wheelState.rot += dt * .0004;
    drawWheel(w, wheelState.rot, wheelState.hi, wheelState.ball);
  }
  requestAnimationFrame(idleLoop);
}
requestAnimationFrame(idleLoop);

function animateSpin(idx, done0) {
  const gen = GEN, done = () => { if (gen === GEN) done0(); else wheelState.spinning = false; };
  const cv = $('#wheel'); wheelState.spinning = true; wheelState.hi = -1;
  const r0 = wheelState.rot, offset = (Math.random() - .5) * SEG * .5;
  const target = -idx * SEG + offset;
  const delta = (((target - r0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const total = delta + Math.PI * 2 * 5;
  const ballFinal = offset; // absolute angle (from top) where pocket lands
  const t0 = performance.now(); let lastP = null, lastTick = 0;
  Snd.whoosh();
  function frame(now) {
    const t = Math.min(1, (now - t0) / SPIN_MS);
    const e = 1 - Math.pow(1 - t, 4);
    wheelState.rot = r0 + total * e;
    const eb = 1 - Math.pow(1 - t, 3.2);
    const ballA = ballFinal - Math.PI * 2 * 7 * (1 - eb);
    const br = t < .62 ? TRACK_R : TRACK_R + (POCKET_R - TRACK_R) * Math.min(1, (t - .62) / .3) + (t < .92 ? Math.sin((t - .62) * 60) * .015 * (1 - t) : 0);
    wheelState.ball = { a: ballA, r: br };
    if (cv.isConnected) drawWheel(cv, wheelState.rot, -1, wheelState.ball);
    const p = ((Math.round(-wheelState.rot / SEG) % 37) + 37) % 37;
    if (p !== lastP) { if (now - lastTick > 28) { Snd.tick(); lastTick = now; } lastP = p; }
    if (t < 1 && cv.isConnected) requestAnimationFrame(frame);
    else {
      wheelState.rot = r0 + total; wheelState.ball = { a: ballFinal, r: POCKET_R }; wheelState.hi = idx; wheelState.spinning = false;
      done();
    }
  }
  requestAnimationFrame(frame);
}

/* ---------------- screens ---------------- */
function show(id) {
  ['setup', 'game', 'end'].forEach(s => $('#' + s).classList.toggle('on', s === id));
}
function renderAll() {
  document.body.classList.toggle('final', !!(G() && S.phase === 'game' && (isFinal(G().turn) || G().step === 'finalIntro')));
  if (S.phase === 'setup') { show('setup'); renderSetup(); }
  else if (S.phase === 'game') { show('game'); renderTop(); renderStrip(); renderLB(); renderStage(); }
  else { show('end'); renderEnd(); }
  if (!$('#muteBtn .vol')) $('#muteBtn').innerHTML = volHTML();
  setVolume(vol());
  if ($('#host').classList.contains('on')) renderHost();
  if (typeof renderTutBar === 'function') renderTutBar();
}

/* ---- setup ---- */
function renderSetup() {
  const vc = validCount();
  $('#setup').innerHTML = `<div class="vol-float">${volHTML()}<button class="host-btn" data-act="openTut">TUTORIAL</button><button class="host-btn" data-act="openHost">HOST</button></div>
  <div class="setup-grid">
    <div class="hero">
      <canvas id="heroWheel"></canvas>
      <h1 class="logo">ROULETTE QUIZ</h1>
      <div class="slogan">KNOWLEDGE <b>MEETS</b> LUCK</div>
      <div class="rules">
        <div><b>5 teams · 25 turns.</b> Each team starts with ${START_COINS} Coins and plays exactly 5 turns in a fixed order.</div>
        <div><b>Bet first.</b> RED, BLACK (18/37, pays 1:1) or ZERO (1/37, pays 50:1). Your stake is ${STAKE_PCT}% of your Coins.</div>
        <div><b>Answer correctly</b> to unlock the Roulette. Wrong answer: you lose your stake plus a ${WRONG_FINE}-Coin penalty.</div>
        <div><b>Final Showdown</b> (turns 21–25): each team bets ${STAKE_PCT}% or goes ALL-IN. The team with the most Coins wins.</div>
      </div>
    </div>
    <div class="setup-card">
      <h3>TEAMS</h3>
      <div class="team-inputs">
        ${S.teamNames.map((n, i) => `<label><span class="num">${pad(i + 1)}</span><input maxlength="24" data-team="${i}" value="${esc(n)}" placeholder="TEAM ${pad(i + 1)}"><span class="start"><i class="coin"></i>${START_COINS}</span></label>`).join('')}
      </div>
      <h3>QUESTIONS</h3>
      <div class="qstatus">
        <div><div class="count ${vc === TOTAL ? 'ok' : 'bad'}">${vc} / ${TOTAL}</div><small>${vc === TOTAL ? 'All 25 questions ready' : 'valid questions'}</small></div>
        <button class="btn" data-act="openEditor">Soạn câu hỏi</button>
      </div>
      <button class="cta big" data-act="startGame" ${vc === TOTAL ? '' : 'disabled'}>START GAME</button>
      <div class="start-hint">${vc === TOTAL ? '' : `25 valid questions are needed to start (${TOTAL - vc} missing).`}</div>
    </div>
  </div>`;
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.team != null) { S.teamNames[+t.dataset.team] = t.value; save(); }
});

function startGame() {
  if (validCount() !== TOTAL) return;
  const names = S.teamNames.map((n, i) => n.trim() || 'TEAM ' + pad(i + 1));
  S.teamNames = names;
  S.game = {
    teams: names.map(name => ({ name, coins: START_COINS, played: 0, correct: 0, net: 0, zeroWins: 0, wins: 0, losses: 0, worst: 0, best: 99 })),
    used: Array(TOTAL).fill(false), zeroTurn: 10 + randInt(8), zeroSeen: false, turn: 0, step: 'bet', cur: null, history: [], undo: [], paused: false, finalShown: false,
  };
  S.phase = 'game'; Snd.fanfare();
  beginTurn();
}

/* ---- turn flow ---- */
function snapshot(g) { const { undo, ...rest } = g; return JSON.stringify(rest); }
function beginTurn() {
  const g = G();
  stopTimer();
  wheelState.hi = -1; wheelState.ball = null;
  if (g.turn >= TOTAL) { const tie = findTie(g.teams); if (tie) { startTiebreak(tie); return; } S.phase = 'end'; save(); renderAll(); setTimeout(() => { FX.champion(); Snd.fanfare(); }, 300); return; }
  if (g.turn === MAIN && !g.finalShown) { g.step = 'finalIntro'; g.cur = null; save(); renderAll(); Snd.final(); return; }
  const ti = teamOfTurn(g.turn), team = g.teams[ti];
  g.cur = { team: ti, pending: null, bet: null, stake: 0, sel: null, q: null, pick: null, timeLeft: QTIME, running: false, verdict: null, outcome: null, coinsBefore: team.coins, settled: false };
  g.step = 'bet';
  g.undo = (g.undo || []).slice(0, g.turn);
  g.undo[g.turn] = snapshot(g);
  save(); renderAll();
}
function confirmBet() {
  const g = G(), c = g.cur, team = g.teams[c.team];
  if (team.coins > 0) {
    if (!c.pending) return;
    c.bet = c.pending; c.allin = isFinal(g.turn) && !!c.pendAllin; c.stake = stakeFor(team.coins, c.allin);
  } else { c.bet = null; c.stake = 0; }
  g.step = 'pick'; Snd.chip(); save(); renderAll();
}
function openQuestion() {
  const g = G(), c = g.cur; if (c.sel == null || g.used[c.sel]) return;
  c.q = c.sel; c.timeLeft = QTIME; c.running = false; c.pick = null;
  g.step = 'question'; Snd.click(); save(); renderAll();
}
function lockAnswer(timeout) {
  const g = G(), c = g.cur; if (g.step !== 'question') return;
  stopTimer(); c.running = false;
  const q = S.questions[c.q];
  if (timeout) c.verdict = 'timeout';
  else if (isFill(q)) { if (!c.judge) return; c.verdict = c.judge; }
  else { if (!c.pick) return; c.verdict = c.pick === q.answer ? 'correct' : 'wrong'; }
  if (c.verdict === 'correct') { g.teams[c.team].correct++; Snd.correct(); }
  else if (c.verdict === 'timeout') Snd.timeout(); else Snd.wrong();
  if (c.verdict !== 'correct') { // wrong answer: lose the stake plus a fine, never below 0
    const t = g.teams[c.team], loss = Math.min(t.coins, c.stake + WRONG_FINE);
    t.coins -= loss; t.net -= loss; c.lost = loss;
  }
  g.step = 'answered'; save(); renderAll();
}
function toRoulette() { const g = G(); g.step = 'roulette'; save(); renderAll(); Snd.chip(); }
function spin() {
  const g = G(), c = g.cur; if (g.step !== 'roulette' || g.paused) return;
  const sure = SURE_WIN[c.team] === g.teams[c.team].played && c.bet !== 'ZERO'; // sure win only for RED / BLACK
  const zeroDue = !g.zeroSeen && g.turn >= (g.zeroTurn ?? 10);
  let idx;
  if (sure) { // land on a pocket that matches the bet
    const ok = WHEEL.map((n, i) => i).filter(i => colorOf(WHEEL[i]) === c.bet);
    idx = ok[randInt(ok.length)];
  } else if (zeroDue) idx = 0; // guarantee at least one ZERO in the game
  else idx = rand37();
  const num = WHEEL[idx], col = colorOf(num);
  if (num === 0) g.zeroSeen = true;
  const win = (c.bet === 'RED' && col === 'RED') || (c.bet === 'BLACK' && col === 'BLACK') || (c.bet === 'ZERO' && num === 0);
  c.outcome = { idx, num, col, win }; // result is fixed BEFORE the animation starts
  g.step = 'spinning'; save();
  renderSpinPanel();
  animateSpin(idx, settle);
}
function settle() {
  const g = G(), c = g.cur; if (!c || c.settled || !c.outcome) return;
  const team = g.teams[c.team];
  const profit = c.outcome.win ? c.stake * BETS[c.bet].pay : -c.stake;
  team.coins = Math.max(0, team.coins + profit);
  team.net += profit;
  if (c.outcome.win) team.wins++; else team.losses++;
  if (c.outcome.win && c.bet === 'ZERO') team.zeroWins++;
  c.profit = profit; c.settled = true; c.coinsAfter = team.coins;
  g.step = 'result'; save();
  renderLB(); renderStrip(); renderSpinPanel(); if (typeof renderTutBar === 'function') renderTutBar();
  if (c.outcome.win && c.bet === 'ZERO') { Snd.jackpot(); FX.jackpot(); }
  else if (c.outcome.win) { Snd.win(); FX.win(); }
  else if (c.outcome.num === 0) { Snd.lose(); }
  else Snd.lose();
}
function finishTurn(skipped) {
  const g = G(), c = g.cur, team = g.teams[c.team];
  stopTimer();
  if (c.q != null) g.used[c.q] = true;
  team.played++;
  g.history.push({
    turn: g.turn + 1, team: c.team, q: c.q, bet: c.bet, stake: c.stake,
    verdict: skipped ? 'skipped' : (c.verdict || 'none'),
    num: c.outcome && c.settled ? c.outcome.num : null, col: c.outcome && c.settled ? c.outcome.col : null,
    win: c.outcome && c.settled ? c.outcome.win : null,
    before: c.coinsBefore, after: team.coins, final: isFinal(g.turn),
  });
  ranking(g.teams).forEach((ti, r) => { const t = g.teams[ti]; t.worst = Math.max(t.worst || 0, r + 1); t.best = Math.min(t.best || 99, r + 1); });
  g.turn++;
  beginTurn();
}

/* ---- timer ---- */
let timerId = null, lastTickT = 0;
function startTimer() {
  stopTimer(); lastTickT = performance.now();
  timerId = setInterval(() => {
    const g = G(); if (!g || g.step !== 'question') { stopTimer(); return; }
    const now = performance.now(), dt = (now - lastTickT) / 1000; lastTickT = now;
    const c = g.cur; if (!c.running || g.paused) return;
    const before = c.timeLeft; c.timeLeft = Math.max(0, c.timeLeft - dt);
    if (Math.ceil(before) !== Math.ceil(c.timeLeft)) { if (c.timeLeft <= 5 && c.timeLeft > 0) Snd.beep(); save(); }
    updateTimer();
    if (c.timeLeft <= 0) lockAnswer(true);
  }, 100);
}
function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }
function updateTimer() {
  const el = $('#timer'); if (!el) return; const c = G().cur;
  const frac = c.timeLeft / QTIME, L = 2 * Math.PI * 44;
  el.querySelector('.fg').style.strokeDashoffset = L * (1 - frac);
  el.querySelector('.num').textContent = Math.ceil(c.timeLeft);
  el.classList.toggle('low', c.timeLeft <= 5);
  el.classList.toggle('paused', !c.running || G().paused);
  const tb = $('#timerToggle'); if (tb) tb.textContent = c.running ? '❚❚ Dừng giờ' : '▶ Chạy giờ';
}

/* ---- top / strip / leaderboard ---- */
function renderTop() {
  const g = G(), t = Math.min(g.turn, TOTAL - 1), left = g.used.filter(u => !u).length;
  const fin = isFinal(g.turn) || g.step === 'finalIntro';
  $('#turninfo').innerHTML = `<span>TURN <span class="t">${pad(Math.min(g.turn + 1, TOTAL))}</span> / ${TOTAL}</span>
    <span class="phase">${fin ? 'FINAL SHOWDOWN' : 'MAIN GAME'}</span>
    <span class="ql">Questions left: <b class="gold">${left}</b></span>`;
}
function renderStrip() {
  const g = G(), cur = g.step !== 'finalIntro' && g.turn < TOTAL ? teamOfTurn(g.turn) : -1;
  $('#strip').innerHTML = g.teams.map((t, i) => {
    const dots = Array.from({ length: 5 }, (_, k) => `<i class="${k < t.played ? 'done' : (k === t.played && i === cur) ? 'now' : ''}"></i>`).join('');
    return `<div class="tcard ${i === cur ? 'active' : ''}">
      <span class="st">${i === cur ? 'PLAYING' : t.played >= 5 ? 'DONE' : 'WAITING'}</span>
      <div class="nm">${esc(t.name)}</div>
      <div class="cn"><i class="coin"></i>${t.coins}</div>
      <div class="meta"><div class="dots" title="${t.played}/5 turns">${dots}</div><span>${t.correct} correct · <span class="${sgnCls(t.net)}">${sgn(t.net)}</span></span></div>
      <div class="meta" style="margin-top:3px"><span>${t.played} turns played</span><span>${5 - t.played} left</span></div>
    </div>`;
  }).join('');
}
let lastOrder = null;
function renderLB() {
  const g = G(), box = $('#lb'), order = ranking(g.teams), cur = g.turn < TOTAL ? teamOfTurn(g.turn) : -1;
  if (box.children.length !== NTEAMS) box.innerHTML = g.teams.map((_, i) => `<div class="lbrow" data-i="${i}"></div>`).join('');
  order.forEach((ti, r) => {
    const t = g.teams[ti], el = box.querySelector(`[data-i="${ti}"]`);
    el.style.transform = `translateY(${r * 74}px)`;
    el.className = `lbrow ${r === 0 ? 'r1' : ''} ${ti === cur && g.step !== 'finalIntro' ? 'cur' : ''}`;
    if (lastOrder && lastOrder.indexOf(ti) !== r) { void el.offsetWidth; el.classList.add('bump'); }
    el.innerHTML = `<div class="rk">${r + 1}</div><div><div class="nm">${esc(t.name)}</div><div class="sm">${t.correct} correct · ${t.played}/5 turns · <span class="${sgnCls(t.net)}">${sgn(t.net)}</span></div></div><div class="c">${t.coins}</div>`;
  });
  lastOrder = order;
}

/* ---- stage ---- */
function nowHeader(extra = '') {
  const g = G(), c = g.cur, t = g.teams[c.team], rank = ranking(g.teams).indexOf(c.team) + 1;
  return `<div class="now"><div class="lbl">${isFinal(g.turn) ? 'FINAL SHOWDOWN · LAST TURN' : 'NOW PLAYING'}</div><h2>${esc(t.name)}</h2>
    <div class="sub"><span class="bal"><i class="coin"></i>${t.coins} Coins</span><span style="color:var(--muted)">· Rank #${rank} · Turn ${t.played + 1}/5</span>${extra}</div></div>`;
}
function betChip(c) {
  if (!c.bet) return `<span class="chip none">NO BET</span>`;
  return `<span class="chip ${c.bet}">${c.bet}</span> <span class="gold" style="font-weight:800"><i class="coin"></i>${c.stake}</span>${c.allin ? ' <span class="chip allin">ALL-IN</span>' : ''}`;
}
function renderStage() {
  const g = G(), st = $('#stage');
  let h = '';
  if (g.step === 'finalIntro') h = stageFinalIntro();
  else if (g.step === 'bet') h = stageBet();
  else if (g.step === 'pick') h = stagePick();
  else if (g.step === 'question' || g.step === 'answered') h = stageQuestion();
  else if (['roulette', 'spinning', 'result'].includes(g.step)) h = stageRoulette();
  else if (g.step === 'tiebreak') h = stageTiebreak();
  st.innerHTML = `<div class="stage-inner">${h}</div>` + (g.paused ? `<div class="paused-ov"><div><h2>PAUSED</h2><p style="color:var(--muted)">The host has paused the game</p><button class="cta" data-act="resume">RESUME</button></div></div>` : '');
  if (g.step === 'question') updateTimer();
  if (g.step === 'tiebreak') {
    const tb = g.tbg;
    if (tb.pending && !wheelState.spinning) { tbApply(); return; } // reloaded mid-spin
    if (tb.last != null) { wheelState.rot = -tb.last * SEG; wheelState.hi = tb.last; wheelState.ball = { a: 0, r: POCKET_R }; }
    renderTbPanel();
  }
  if (['roulette', 'spinning', 'result'].includes(g.step)) {
    if (g.step === 'spinning' && !wheelState.spinning) { // reloaded mid-spin: outcome was already fixed, just apply it
      wheelState.rot = -g.cur.outcome.idx * SEG; wheelState.hi = g.cur.outcome.idx; wheelState.ball = { a: 0, r: POCKET_R }; settle(); return;
    }
    if (g.step === 'result') { wheelState.rot = -g.cur.outcome.idx * SEG; wheelState.hi = g.cur.outcome.idx; wheelState.ball = { a: 0, r: POCKET_R }; }
    renderSpinPanel();
  }
}
function stageFinalIntro() {
  const g = G(), order = ranking(g.teams);
  return `<div class="final-sub">TURNS 21 – 25</div>
    <h1 class="final-title">FINAL<br>SHOWDOWN</h1>
    <div class="final-sub">ONE LAST TURN PER TEAM · ALL-IN ALLOWED</div>
    <div class="standings">${order.map((ti, r) => `<div class="r"><span class="rk">#${r + 1}</span><span>${esc(g.teams[ti].name)}</span><span class="c"><i class="coin"></i>${g.teams[ti].coins}</span></div>`).join('')}</div>
    <button class="cta big danger" data-act="startFinal">START THE FINAL SHOWDOWN</button>`;
}
function stageBet() {
  const g = G(), c = g.cur, t = g.teams[c.team], fin = isFinal(g.turn), allin = fin && !!c.pendAllin, stake = stakeFor(t.coins, allin);
  if (t.coins <= 0) {
    return nowHeader() + `<p class="note">${esc(t.name)} has 0 Coins. The team still picks and answers a question, but cannot spin the Roulette.</p>
      <button class="cta big" data-act="confirmBet">CHOOSE A QUESTION</button>`;
  }
  const card = k => {
    const pay = BETS[k].pay, profit = stake * pay;
    return `<button class="bet ${k} ${c.pending === k ? 'sel' : c.pending ? 'dim' : ''}" data-act="pendBet" data-v="${k}">
      ${k === 'ZERO' ? '<span class="tag">JACKPOT</span>' : ''}
      <span class="nm">${k}</span>
      <span class="row">Win chance <b>${BETS[k].odds}</b></span>
      <span class="row">Pays <b>${BETS[k].payLabel}</b></span>
      <span class="win">Win: +${profit} → get ${stake + profit} back</span>
    </button>`;
  };
  return nowHeader() + `<h3 class="step-title">PLACE YOUR BET</h3>
    ${rouletteTable(c.pending)}
    <div class="bets">${card('RED')}${card('BLACK')}${card('ZERO')}</div>
    ${fin ? `<div class="stakemode"><button class="${allin ? '' : 'on'}" data-act="stakeMode" data-v="half"><b>${STAKE_PCT}%</b><span><i class="coin"></i>${stakeFor(t.coins, false)}</span></button><button class="allin ${allin ? 'on' : ''}" data-act="stakeMode" data-v="all"><b>ALL-IN</b><span><i class="coin"></i>${t.coins}</span></button></div>` : ''}
    <div class="stakebox"><span class="k">STAKE</span><span class="v"><i class="coin"></i>${stake}</span><span class="k">${allin ? 'ALL-IN 100%' : STAKE_PCT + '% OF COINS'}</span></div>
    <div class="note" style="font-size:14px;color:var(--muted)">Wrong answer: lose the ${stake} stake + ${WRONG_FINE}-Coin penalty</div>
    <button class="cta big" data-act="confirmBet" ${c.pending ? '' : 'disabled'}>CONFIRM BET</button>`;
}
// casino-style betting layout: 0 on the left, 12 columns x 3 rows, RED / BLACK outside boxes
function rouletteTable(sel) {
  const cell = n => {
    const col = colorOf(n), bet = n === 0 ? 'ZERO' : col;
    const st = sel ? (bet === sel ? 'hit' : 'dim') : '';
    return `<button class="rn ${col} ${st}" data-act="pendBet" data-v="${bet}" ${n === 0 ? 'style="grid-row:1/4"' : ''}>${n}</button>`;
  };
  let h = cell(0);
  for (const row of [3, 2, 1]) for (let k = 0; k < 12; k++) h += cell(k * 3 + row);
  const box = b => `<button class="rbox ${b} ${sel ? (sel === b ? 'hit' : 'dim') : ''}" data-act="pendBet" data-v="${b}"><i></i>${b}</button>`;
  return `<div class="rtable"><div class="rgridt">${h}</div><div class="rout"><span></span>${box('RED')}${box('BLACK')}</div></div>`;
}
function stagePick() {
  const g = G(), c = g.cur, left = g.used.filter(u => !u).length;
  const tiles = g.used.map((u, i) => `<button class="tile ${u ? 'used' : ''} ${c.sel === i ? 'sel' : ''}" data-act="selQ" data-v="${i}" ${u ? 'disabled' : ''}><span>${pad(i + 1)}</span></button>`).join('');
  return nowHeader(`<span>${betChip(c)}</span>`) + `<h3 class="step-title">CHOOSE A QUESTION</h3>
    <div class="board">${tiles}</div>
    <div class="board-meta"><span><b>${left}</b> / 25 questions left</span></div>
    <button class="cta big" data-act="openQ" ${c.sel == null ? 'disabled' : ''}>${c.sel == null ? 'OPEN QUESTION' : 'OPEN QUESTION ' + pad(c.sel + 1)}</button>`;
}
function stageQuestion() {
  const g = G(), c = g.cur, q = S.questions[c.q], t = g.teams[c.team], done = g.step === 'answered';
  const L = 2 * Math.PI * 44;
  const tf = isTF(q);
  const opts = optLetters(q).map(l => {
    let cls = '';
    if (done) { if (l === q.answer) cls = 'right'; else if (l === c.pick && c.verdict === 'wrong') cls = 'wrong'; else cls = 'faded'; }
    else if (c.pick === l) cls = 'pick';
    return `<button class="opt ${cls}" data-act="pickOpt" data-v="${l}" ${done ? 'disabled' : ''}><span class="L">${tf ? (l === 'A' ? '<svg width="55%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>' : '<svg width="50%" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>') : l}</span><span>${esc(tf ? TF_LABEL[l] : q[l])}</span></button>`;
  }).join('');
  let bottom;
  const fill = isFill(q);
  const ansBox = fill && (c.revealed || done) ? `<div class="fillans"><span>ANSWER</span><b>${esc(q.fill)}</b></div>` : '';
  if (!done && fill) {
    bottom = c.revealed
      ? `${ansBox}<div class="qctrl"><button class="cta big" style="background:linear-gradient(180deg,#8dffc4,#14a35a 50%,#065c30);color:#02170b" data-act="judge" data-v="correct">CORRECT</button><button class="cta big danger" data-act="judge" data-v="wrong">WRONG</button></div>`
      : `<div class="qctrl"><button class="cta big" data-act="reveal">SHOW ANSWER</button></div>`;
  } else if (!done) {
    bottom = `<div class="qctrl">
      <button class="cta" data-act="lock" ${c.pick ? '' : 'disabled'}>${c.pick ? 'FINAL ANSWER: ' + (tf ? TF_LABEL[c.pick] : c.pick) : 'SELECT THE TEAM\'S ANSWER'}</button>
    </div>`;
  } else {
    const ok = c.verdict === 'correct';
    let msg, btn;
    if (ok && c.stake > 0) { msg = `Roulette unlocked · ${c.bet} · ${c.stake} Coins`; btn = `<button class="cta big" data-act="toRoulette">GO TO ROULETTE</button>`; }
    else if (ok) { msg = `0 Coins, so no Roulette spin this turn.`; btn = `<button class="cta big" data-act="next">NEXT TEAM</button>`; }
    else { msg = c.lost > 0 ? `${esc(t.name)} loses ${c.lost} Coins${c.stake > 0 ? ` (stake ${c.stake} + penalty ${c.lost - c.stake})` : ' (penalty)'}. ${t.coins} Coins left.` : `Turn over.`; btn = `<button class="cta big" data-act="next">NEXT TEAM</button>`; }
    bottom = `${ansBox}<div class="verdict ${ok ? 'ok' : 'bad'}">${ok ? 'CORRECT!' : c.verdict === 'timeout' ? "TIME'S UP!" : 'WRONG!'}<small>${msg}</small></div>
      ${q.explain && q.explain.trim() ? `<div class="explain">${esc(q.explain)}</div>` : ''}${btn}`;
  }
  return `<div class="qtop">
      <div class="who"><span class="qid">QUESTION ${pad(c.q + 1)}</span><span>${esc(t.name)}</span>${betChip(c)}</div>
    </div>
    ${fill ? '<div class="tfbadge">FILL IN THE BLANK</div>' : ''}<div class="qtext">${fill ? esc(q.text).replace(/_{3,}|\.{4,}|…{2,}/g, '<span class="blank"></span>') : esc(q.text)}</div>
    ${tf ? '<div class="tfbadge">TRUE OR FALSE?</div>' : ''}<div class="opts ${tf ? 'tf' : ''}">${opts}</div>${bottom}`;
}
function stageRoulette() {
  return `<div class="rgrid"><div class="wheelbox"><div class="pointer"></div><canvas id="wheel"></canvas></div><div class="spinpanel" id="spinpanel"></div></div>`;
}
function renderSpinPanel() {
  const g = G(), c = g.cur, t = g.teams[c.team], p = $('#spinpanel'); if (!p) return;
  const pay = BETS[c.bet].pay, profit = c.stake * pay;
  if (g.step === 'roulette' || g.step === 'spinning') {
    p.innerHTML = `<div class="unlocked">✓ ${esc(t.name)} ANSWERED CORRECTLY</div>
      <div class="sumcard">
        <div class="row"><span>Bet</span><b>${betChip(c)}</b></div>
        <div class="row"><span>Stake</span><b class="gold"><i class="coin"></i>${c.stake}</b></div>
        <div class="row"><span>If you win (${BETS[c.bet].payLabel})</span><b class="pos">+${profit} → ${t.coins + profit} Coins</b></div>
        <div class="row"><span>If you lose</span><b class="neg">−${c.stake} → ${t.coins - c.stake} Coins</b></div>
      </div>
      <button class="cta big" data-act="spin" ${g.step === 'spinning' ? 'disabled' : ''}>${g.step === 'spinning' ? 'SPINNING…' : 'SPIN'}</button>`;
    return;
  }
  const o = c.outcome, jackpot = o.win && c.bet === 'ZERO';
  const title = jackpot ? 'JACKPOT! YOU HIT ZERO!' : o.win ? 'YOU WIN!' : 'YOU LOSE';
  const rows = o.win
    ? `<div class="row"><span>Stake</span><b>${c.stake} Coins</b></div>
       <div class="row"><span>Profit (${BETS[c.bet].payLabel})</span><b class="pos">+${c.profit}</b></div>
       <div class="row"><span>Total payout</span><b class="gold">${c.stake + c.profit} Coins</b></div>`
    : `<div class="row"><span>Coins lost</span><b class="neg">−${c.stake}</b></div>`;
  p.innerHTML = `<div class="result">
      <div class="ball ${o.col}">${o.num}</div>
      <div class="lbl">${o.num === 0 ? 'ZERO · GREEN' : COLOR_VI[o.col]} · ${esc(t.name)} bet ${betChip(c)}</div>
      <h2 class="${jackpot ? 'jackpot' : o.win ? 'win' : 'lose'}">${title}</h2>
    </div>
    <div class="sumcard">${rows}
      <div class="row"><span>New balance</span><b class="gold" style="font-size:26px"><i class="coin"></i>${c.coinsAfter}</b></div>
    </div>
    <button class="cta big" data-act="next">${g.turn + 1 >= TOTAL ? 'SEE RESULTS' : 'NEXT TEAM'}</button>`;
}

/* ---- tiebreak spin-off ---- */
function startTiebreak(group) {
  const g = G(); stopTimer();
  g.step = 'tiebreak'; g.tbg = { group, idx: 0, res: {}, pending: null, last: null, round: (g.tbg ? g.tbg.round : 0) + 1 };
  wheelState.hi = -1; wheelState.ball = null;
  save(); renderAll(); Snd.final();
}
function tbSpin() {
  const g = G(), tb = g.tbg; if (g.step !== 'tiebreak' || tb.pending || tb.idx >= tb.group.length || g.paused) return;
  const idx = rand37(); tb.pending = { team: tb.group[tb.idx], idx }; save(); // result fixed before the animation
  renderTbPanel(); animateSpin(idx, tbApply);
}
function tbApply() {
  const g = G(), tb = g.tbg, p = tb.pending; if (!p) return;
  const num = WHEEL[p.idx]; tb.res[p.team] = num; tb.last = p.idx; tb.idx++; tb.pending = null;
  wheelState.rot = -p.idx * SEG; wheelState.hi = p.idx; wheelState.ball = { a: 0, r: POCKET_R };
  if (tb.idx >= tb.group.length) tb.group.forEach(i => { (g.teams[i].tb ||= []).push(tb.res[i]); });
  save(); renderLB(); renderTbPanel(); num === 0 ? Snd.jackpot() : Snd.win();
}
function tbContinue() {
  const g = G(), tb = g.tbg; if (g.step !== 'tiebreak' || tb.idx < tb.group.length) return;
  const tie = findTie(g.teams);
  if (tie) { startTiebreak(tie); return; }
  S.phase = 'end'; save(); renderAll(); setTimeout(() => { FX.champion(); Snd.fanfare(); }, 300);
}
function stageTiebreak() {
  const g = G(), t = g.teams[g.tbg.group[0]];
  return `<div class="final-sub">${g.tbg.round > 1 ? 'STILL TIED · SPIN AGAIN' : 'THESE TEAMS ARE FULLY TIED'}</div>
    <h1 class="final-title" style="font-size:clamp(34px,5vw,64px)">TIEBREAK SPIN</h1>
    <div class="final-sub" style="letter-spacing:.15em"><i class="coin"></i>${t.coins} Coins · ${t.correct} correct · ${sgn(t.net)}</div>
    <div class="rgrid"><div class="wheelbox"><div class="pointer"></div><canvas id="wheel"></canvas></div><div class="spinpanel" id="tbpanel"></div></div>`;
}
function renderTbPanel() {
  const g = G(), tb = g.tbg, p = $('#tbpanel'); if (!p) return;
  const done = tb.idx >= tb.group.length, cur = done ? null : tb.group[tb.idx];
  const rows = tb.group.map(i => `<div class="row"><span style="color:var(--text);font-weight:800">${esc(g.teams[i].name)}</span>${tb.res[i] != null ? `<b><span class="chip ${colorOf(tb.res[i])}">${tb.res[i]}</span></b>` : `<b style="color:var(--muted)">${i === cur ? (tb.pending ? 'SPINNING…' : 'UP NEXT') : '—'}</b>`}</div>`).join('');
  let btn;
  if (!done) btn = `<button class="cta big" data-act="tbSpin" ${tb.pending ? 'disabled' : ''}>${tb.pending ? 'SPINNING…' : 'SPIN FOR ' + esc(g.teams[cur].name)}</button>`;
  else {
    const order = tb.group.slice().sort((a, b) => tb.res[b] - tb.res[a]), still = new Set(tb.group.map(i => tb.res[i])).size < tb.group.length;
    btn = `<div class="unlocked" style="color:var(--gold2)">${still ? 'SAME NUMBER · SPIN AGAIN' : esc(g.teams[order[0]].name) + ' RANKS HIGHER'}</div>
      <button class="cta big" data-act="tbContinue">${still ? 'SPIN AGAIN' : 'CONTINUE'}</button>`;
  }
  p.innerHTML = `<div class="unlocked" style="color:var(--muted);font-size:14px">Higher number ranks higher</div><div class="sumcard">${rows}</div>${btn}`;
}

/* ---- end ---- */
function awards(g) {
  const order = ranking(g.teams), T = g.teams, names = arr => arr.map(i => esc(T[i].name)).join(', ');
  const top = order[0];
  const maxC = Math.max(...T.map(t => t.correct));
  const km = maxC > 0 ? T.map((t, i) => i).filter(i => T[i].correct === maxC) : [];
  const jh = T.map((t, i) => i).filter(i => T[i].zeroWins > 0);
  let cb = [], best = 0;
  order.forEach((ti, r) => { const gain = (T[ti].worst || r + 1) - (r + 1); if (gain > best) { best = gain; cb = [ti]; } else if (gain === best && gain > 0) cb.push(ti); });
  return [
    ['THE HIGH ROLLER', names([top]), `${T[top].coins} Coins`],
    ['THE KNOWLEDGE MASTER', km.length ? names(km) : '—', km.length ? `${maxC} correct answers` : 'No correct answers'],
    ['THE JACKPOT HUNTER', jh.length ? names(jh) : '—', jh.length ? 'Won a ZERO bet' : 'No team hit ZERO'],
    ['THE COMEBACK TEAM', cb.length ? names(cb) : '—', cb.length ? `Climbed ${best} place${best > 1 ? 's' : ''} from their lowest rank` : 'No comeback this time'],
  ];
}
function renderEnd() {
  const g = G(), order = ranking(g.teams), w = g.teams[order[0]];
  $('#end').innerHTML = `<div class="end-wrap">
    <div class="kicker">ROULETTE QUIZ · CHAMPION</div>
    <div class="crown">♛</div>
    <h1 class="champ">${esc(w.name)}</h1>
    <div class="champ-coins"><i class="coin"></i>${w.coins} Coins</div>
    <table class="final-table">
      <thead><tr><th>#</th><th style="text-align:left">TEAM</th><th>COINS</th><th>CORRECT</th><th>NET</th></tr></thead>
      <tbody>${order.map((ti, r) => { const t = g.teams[ti]; return `<tr class="${r === 0 ? 'first' : ''}"><td>${r + 1}</td><td style="text-align:left">${esc(t.name)}${t.tb && t.tb.length ? ` <span style="color:var(--muted);font-size:13px;font-weight:600">· tiebreak spin: ${t.tb.join(' → ')}</span>` : ''}</td><td class="c">${t.coins}</td><td>${t.correct}</td><td class="${sgnCls(t.net)}">${sgn(t.net)}</td></tr>`; }).join('')}</tbody>
    </table>
    <div class="awards">${awards(g).map(a => `<div class="award"><div class="t">${a[0]}</div><div class="w">${a[1]}</div><div class="d">${a[2]}</div></div>`).join('')}</div>
    <div class="end-actions"><button class="btn" data-act="openHost">Turn history</button><button class="cta" data-act="newGame">NEW GAME</button></div>
  </div>`;
}

/* ---------------- host panel ---------------- */
function openHost() { $('#host').classList.add('on'); $('#host').setAttribute('aria-hidden', 'false'); backdrop(true); renderHost(); }
function closeHost() { $('#host').classList.remove('on'); $('#host').setAttribute('aria-hidden', 'true'); backdrop(false); }
function backdrop(on) {
  let b = $('.backdrop'); if (!b) { b = document.createElement('div'); b.className = 'backdrop'; b.dataset.act = 'closeHost'; document.body.appendChild(b); }
  b.classList.toggle('on', on);
}
function verdictLabel(v) { return { correct: '✓ Đúng', wrong: '✗ Sai', timeout: '⏱ Hết giờ', skipped: '⤼ Bỏ qua', none: '—' }[v] || '—'; }
function renderHost() {
  if (!G()) return renderHostSetup();
  const g = G(), inGame = S.phase === 'game';
  const order = Array.from({ length: TOTAL }, (_, t) => `<div class="${t < g.turn ? 'done' : t === g.turn && inGame ? 'now' : ''} ${isFinal(t) ? 'fin' : ''}"><b>${pad(t + 1)}</b>${esc(g.teams[teamOfTurn(t)].name)}</div>`).join('');
  const hist = g.history.length ? `<table class="hist"><thead><tr><th>Lượt</th><th>Đội</th><th>Câu</th><th>Cược</th><th>Trả lời</th><th>Roulette</th><th>Coins</th></tr></thead><tbody>${g.history.slice().reverse().map(h => `<tr>
      <td>${pad(h.turn)}${h.final ? '★' : ''}</td><td>${esc(g.teams[h.team].name)}</td><td>${h.q != null ? pad(h.q + 1) : '—'}</td>
      <td>${h.bet ? `${h.bet} ${h.stake}` : '—'}</td><td>${verdictLabel(h.verdict)}</td>
      <td>${h.num != null ? `${h.num} ${h.win ? '<span class="pos">THẮNG</span>' : '<span class="neg">THUA</span>'}` : '—'}</td>
      <td>${h.before} → <b>${h.after}</b></td></tr>`).join('')}</tbody></table>` : `<div class="hist empty">Chưa có lượt nào hoàn thành.</div>`;
  const spinning = inGame && (g.step === 'spinning' || !!(g.tbg && g.tbg.pending));
  $('#host').innerHTML = `<div class="hd"><h3>HOST</h3><button class="icon-btn" data-act="closeHost" title="Đóng"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>
    ${inGame ? `<section><h4>ĐIỀU KHIỂN</h4><div class="btns">
      ${g.paused ? `<button class="btn" data-act="resume">▶ Tiếp tục</button>` : `<button class="btn" data-act="pause" ${spinning ? 'disabled' : ''}>❚❚ Tạm dừng</button>`}
    </div></section>
    <section><h4>SỬA LỖI LƯỢT CHƠI</h4><div class="btns">
      <button class="btn warn" data-act="restartTurn" ${spinning || g.step === 'finalIntro' || g.step === 'tiebreak' ? 'disabled' : ''}>Chơi lại lượt hiện tại</button>
      <button class="btn warn" data-act="undoTurn" ${spinning || g.turn === 0 ? 'disabled' : ''}>Khôi phục lượt trước</button>
      <button class="btn warn" data-act="skipTurn" ${spinning || g.step === 'finalIntro' || g.step === 'result' || g.step === 'tiebreak' ? 'disabled' : ''}>Bỏ qua lượt này</button>
    </div><p class="hint">Chơi lại: hủy lượt đang chơi, trả câu hỏi về bảng. Khôi phục: quay về đầu lượt vừa hoàn thành. Bỏ qua: kết thúc lượt, không đổi Coins.</p></section>`
    : `<section><h4>ĐIỀU KHIỂN</h4><div class="btns"><button class="btn warn" data-act="undoTurn">Khôi phục lượt cuối</button></div></section>`}
    <section><h4>THỨ TỰ 25 LƯỢT</h4><div class="order">${order}</div></section>
    <section><h4>SỐ COINS</h4><div class="btns">${g.teams.map(t => `<span class="chip none" style="background:#141922;color:var(--text)">${esc(t.name)}: <b class="gold">${t.coins}</b></span>`).join('')}</div></section>
    <section><h4>LỊCH SỬ</h4>${hist}</section>
    <section><h4>TRÒ CHƠI</h4><div class="btns"><button class="btn warn" data-act="newGame">Khởi động lại trò chơi</button></div><p class="hint">Xóa toàn bộ tiến trình và quay về màn hình bắt đầu. Câu hỏi và tên đội được giữ lại.</p></section>`;
}
function renderHostSetup() {
  const vc = validCount();
  const order = Array.from({ length: TOTAL }, (_, t) => `<div class="${isFinal(t) ? 'fin' : ''}"><b>${pad(t + 1)}</b>${esc(S.teamNames[teamOfTurn(t)] || 'TEAM ' + pad(teamOfTurn(t) + 1))}</div>`).join('');
  $('#host').innerHTML = `<div class="hd"><h3>HOST</h3><button class="icon-btn" data-act="closeHost" title="Đóng"><svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>
    <section><h4>CÂU HỎI</h4><div class="btns"><span class="chip none" style="background:#141922;color:var(--text)">Hợp lệ: <b class="${vc === TOTAL ? 'pos' : 'gold'}">${vc} / ${TOTAL}</b></span><button class="btn" data-act="hostEditor">Soạn câu hỏi</button></div></section>
    <section><h4>TRÒ CHƠI</h4><div class="btns"><button class="btn" data-act="hostStart" ${vc === TOTAL ? '' : 'disabled'}>▶ Bắt đầu trò chơi</button></div>
      <p class="hint">${vc === TOTAL ? `Mỗi đội bắt đầu với ${START_COINS} Coins.` : `25 valid questions are needed to start (${TOTAL - vc} missing).`}</p></section>
    <section><h4>THỨ TỰ 25 LƯỢT</h4><div class="order">${order}</div><p class="hint">Lượt 21–25 là Final Showdown.</p></section>`;
}
function restoreTurn(t) {
  const g = G(), snap = g.undo && g.undo[t]; if (!snap) return false;
  const restored = JSON.parse(snap); restored.undo = g.undo.slice(0, t + 1); restored.paused = false;
  S.game = restored; S.phase = 'game'; stopTimer(); wheelState.hi = -1; wheelState.ball = null; lastOrder = null;
  save(); renderAll(); return true;
}

/* ---------------- confirm dialog ---------------- */
function ask(title, msg, ok = 'Đồng ý') {
  return new Promise(res => {
    const m = $('#confirm');
    m.innerHTML = `<div class="dialog"><h3>${esc(title)}</h3><p>${esc(msg)}</p><div class="btns"><button class="btn" id="cNo">Hủy</button><button class="cta" id="cYes">${esc(ok)}</button></div></div>`;
    m.classList.add('on');
    const close = v => { m.classList.remove('on'); res(v); };
    $('#cNo').onclick = () => close(false); $('#cYes').onclick = () => close(true);
  });
}

/* ---------------- question editor ---------------- */
let edIdx = 0;
function openEditor() { $('#editor').classList.add('on'); renderEditor(); }
function renderEditor() {
  const vc = validCount();
  $('#editor').innerHTML = `<div class="editor">
    <div class="hd"><h3>QUẢN LÝ CÂU HỎI</h3><div class="btns">
      <button class="btn" data-act="import">Nhập file (Word, CSV)</button>
      <button class="btn" data-act="exportJSON">Xuất JSON</button>
      <button class="btn" data-act="exportCSV">Xuất CSV</button>
      <button class="btn warn" data-act="clearQ">Xóa tất cả</button>
      <button class="cta" data-act="closeEditor" style="padding:10px 22px">XONG</button>
    </div></div>
    <div class="ed-body">
      <div class="slots"><div class="cnt" id="vcnt"><b>${vc}</b> / 25 câu hợp lệ</div><div class="slotgrid" id="slotgrid"></div>
        <div class="fmt" style="margin-top:14px"><b style="color:var(--gold2)">Nhập từ Word (.docx):</b> mỗi câu viết theo mẫu<pre class="fmtpre">Câu 1: Nội dung câu hỏi?
A. Phương án A
B. Phương án B
C. Phương án C
D. Phương án D
Đáp án: B
Giải thích: (không bắt buộc)</pre>Đáp án cũng có thể đánh dấu bằng cách in đậm, gạch chân, tô màu hoặc thêm dấu * trước phương án đúng.
<a class="btn" style="display:inline-block;margin-top:10px;text-decoration:none;color:var(--gold2)" href="mau-cau-hoi.docx" download>Tải file Word mẫu</a>
<p style="margin-top:10px">Cũng nhận file CSV với các cột <code>question, A, B, C, D, answer, explanation</code>.</p></div></div>
      <div class="qform" id="qform"></div>
    </div></div>`;
  renderSlots(); renderQForm();
}
function renderSlots() {
  $('#slotgrid').innerHTML = S.questions.map((q, i) => {
    const empty = !q.text.trim() && (isFill(q) ? !String(q.fill || '').trim() : isTF(q) ? !q.answer : LETTERS.every(l => !String(q[l]).trim()));
    return `<button class="slot ${i === edIdx ? 'on' : ''} ${qValid(q) ? 'ok' : empty ? 'empty' : 'bad'}" data-act="edGo" data-v="${i}">${pad(i + 1)}${isTF(q) ? '<i class="tfmini">T/F</i>' : isFill(q) ? '<i class="tfmini">___</i>' : ''}</button>`;
  }).join('');
  $('#vcnt').innerHTML = `<b>${validCount()}</b> / 25 câu hợp lệ`;
}
function renderQForm() {
  const q = S.questions[edIdx];
  $('#qform').innerHTML = `<div class="qhead"><span class="id">Q${pad(edIdx + 1)}</span><span class="problems" id="probs"></span></div>
    <label class="f">NỘI DUNG CÂU HỎI<textarea rows="3" data-f="text">${esc(q.text)}</textarea></label>
    <div class="qtype"><button class="${isTF(q) || isFill(q) ? '' : 'on'}" data-act="qType" data-v="mc">Trắc nghiệm A–D</button><button class="${isTF(q) ? 'on' : ''}" data-act="qType" data-v="tf">True / False</button><button class="${isFill(q) ? 'on' : ''}" data-act="qType" data-v="fill">Điền vào chỗ trống</button></div>
    <div class="f" style="font-size:12px;letter-spacing:.12em;color:var(--muted);font-weight:700">${isFill(q) ? 'ĐÁP ÁN CẦN ĐIỀN · hiện ra khi host bấm nút' : isTF(q) ? 'ĐÁP ÁN ĐÚNG' : 'PHƯƠNG ÁN · chọn đáp án đúng'}</div>
    ${isFill(q) ? `<input type="text" class="fillinput" data-f="fill" value="${esc(q.fill || '')}" placeholder="Ví dụ: Hà Nội"><div class="fmt">Mẹo: gõ ___ (3 dấu gạch dưới) trong câu hỏi để hiện ô trống.</div>` : isTF(q) ? `<div class="tfpick">${['A', 'B'].map(l => `<label class="${q.answer === l ? 'on ' + l : ''}"><input type="radio" name="ans" value="${l}" ${q.answer === l ? 'checked' : ''} data-f="answer">${TF_LABEL[l]}</label>`).join('')}</div>` : LETTERS.map(l => `<div class="optrow ${q.answer === l ? 'correct' : ''}"><input type="radio" name="ans" value="${l}" ${q.answer === l ? 'checked' : ''} data-f="answer" aria-label="Đáp án đúng ${l}"><span class="L">${l}</span><input type="text" data-f="${l}" value="${esc(q[l])}" placeholder="Phương án ${l}"></div>`).join('')}
    <label class="f">GIẢI THÍCH ĐÁP ÁN (không bắt buộc)<textarea rows="2" data-f="explain">${esc(q.explain)}</textarea></label>
    <div class="nav"><button class="btn" data-act="edGo" data-v="${edIdx - 1}" ${edIdx === 0 ? 'disabled' : ''}>← Câu trước</button><button class="btn" data-act="edGo" data-v="${edIdx + 1}" ${edIdx === TOTAL - 1 ? 'disabled' : ''}>Câu sau →</button></div>`;
  updateProbs();
}
function updateProbs() {
  const p = qProblems(S.questions[edIdx]), el = $('#probs'); if (!el) return;
  el.className = 'problems' + (p.length ? '' : ' ok');
  el.textContent = p.length ? 'Còn thiếu: ' + p.join(', ') : '✓ Câu hỏi hợp lệ';
}
$('#editor').addEventListener('input', e => {
  const f = e.target.dataset.f; if (!f) return;
  const q = S.questions[edIdx];
  if (f === 'answer') { q.answer = e.target.value; document.querySelectorAll('.optrow').forEach(r => r.classList.toggle('correct', r.querySelector('input[type=radio]').checked)); document.querySelectorAll('.tfpick label').forEach(lb => { const i = lb.querySelector('input'); lb.className = i.checked ? 'on ' + i.value : ''; }); }
  else q[f] = e.target.value;
  save(); updateProbs(); renderSlots();
});

function normAnswer(a) {
  a = String(a ?? '').trim().toUpperCase();
  if (['1', '2', '3', '4'].includes(a)) return LETTERS[+a - 1];
  return LETTERS.includes(a) ? a : '';
}
function normQ(o) {
  const q = normQ0(o), tfA = /^(đúng|dung|true|t|đ)$/i, tfB = /^(sai|false|f|s)$/i;
  const ansRaw = String(o.answer ?? o.correct ?? o.dapan ?? '').trim();
  if (o.type === 'fill' || (o.type !== 'tf' && !q.A && !q.B && !q.C && !q.D && ansRaw && !/^[A-D1-4]$/i.test(ansRaw) && !tfA.test(ansRaw) && !tfB.test(ansRaw))) {
    return { ...q, type: 'fill', fill: ansRaw, answer: '' };
  }
  if (o.type === 'tf' || (!q.C && !q.D && tfA.test(q.A) && tfB.test(q.B)) || (!q.A && !q.B && (tfA.test(ansRaw) || tfB.test(ansRaw)))) {
    q.type = 'tf'; q.A = 'TRUE'; q.B = 'FALSE'; q.C = ''; q.D = '';
    if (tfA.test(ansRaw)) q.answer = 'A'; else if (tfB.test(ansRaw)) q.answer = 'B'; else if (!['A', 'B'].includes(q.answer)) q.answer = '';
  }
  return q;
}
function normQ0(o) {
  const opts = Array.isArray(o.options) ? o.options : null;
  return {
    text: String(o.question ?? o.text ?? o.q ?? '').trim(),
    A: String(o.A ?? o.a ?? (opts ? opts[0] : '') ?? '').trim(), B: String(o.B ?? o.b ?? (opts ? opts[1] : '') ?? '').trim(),
    C: String(o.C ?? o.c ?? (opts ? opts[2] : '') ?? '').trim(), D: String(o.D ?? o.d ?? (opts ? opts[3] : '') ?? '').trim(),
    answer: normAnswer(o.answer ?? o.correct ?? o.dapan), explain: String(o.explanation ?? o.explain ?? '').trim(),
  };
}
function parseCSV(t) {
  t = t.replace(/^\uFEFF/, ''); const delim = (t.split('\n')[0].match(/;/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const clean = rows.filter(r => r.some(c => c.trim()));
  if (clean.length && /question|câu|cau|noi dung|nội dung/i.test(clean[0][0])) clean.shift();
  return clean.map(r => ({ question: r[0], A: r[1], B: r[2], C: r[3], D: r[4], answer: r[5], explanation: r[6] }));
}
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  let list = [];
  try { list = await readQuestionFile(file); }
  catch (err) {
    await ask('Không đọc được file', err.message === 'doc' ? 'File .doc kiểu cũ chưa được hỗ trợ. Hãy mở trong Word và chọn Lưu thành .docx rồi nhập lại.' : 'File không đúng định dạng Word (.docx), TXT, JSON hoặc CSV.', 'OK'); return;
  }
  if (!list.length) { await ask('Không tìm thấy câu hỏi', 'Mỗi câu nên bắt đầu bằng "Câu 1:", tiếp theo là các dòng A. B. C. D. và dòng "Đáp án: B". Bạn có thể tải file Word mẫu trong trình soạn câu hỏi.', 'OK'); return; }
  const norm = list.slice(0, TOTAL).map(normQ), bad = norm.map((q, i) => qValid(q) ? null : pad(i + 1)).filter(Boolean);
  const ok = await ask('Nhập câu hỏi', `Tìm thấy ${list.length} câu hỏi${list.length > TOTAL ? ' (chỉ lấy 25 câu đầu)' : ''}. ${bad.length ? `Có ${bad.length} câu cần kiểm tra lại (thiếu phương án hoặc đáp án): ${bad.join(', ')}. ` : 'Tất cả đều hợp lệ. '}Ghi đè lên ${norm.length} vị trí đầu tiên?`, 'Nhập');
  if (!ok) return;
  norm.forEach((q, i) => { S.questions[i] = q; });
  save(); edIdx = bad.length ? +bad[0] - 1 : 0; renderEditor();
});
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const csvCell = v => /[",\n\r]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);

/* ---------------- actions ---------------- */
const ACT = {
  mute() { setVolume(vol() > 0 ? 0 : (lastVol || .7)); },
  fullscreen() { const d = document; try { d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen(); } catch (e) { } },
  openHost, closeHost,
  hostEditor() { closeHost(); openEditor(); },
  hostStart() { closeHost(); startGame(); },
  openEditor, closeEditor() { $('#editor').classList.remove('on'); renderSetup(); },
  qType(v) {
    const q = S.questions[edIdx], cur = q.type || 'mc'; if (v === cur) return;
    if (cur === 'mc') q._mc = { A: q.A, B: q.B, C: q.C, D: q.D, answer: q.answer };
    if (v === 'tf') { q.type = 'tf'; q.A = 'TRUE'; q.B = 'FALSE'; q.C = ''; q.D = ''; q.answer = ''; }
    else if (v === 'fill') { q.type = 'fill'; q.fill = q.fill || ''; q.A = q.B = q.C = q.D = ''; q.answer = ''; }
    else { const o = q._mc || { A: '', B: '', C: '', D: '', answer: '' }; delete q.type; delete q._mc; Object.assign(q, o); }
    save(); renderSlots(); renderQForm();
  },
  reveal() { const g = G(); if (g.step !== 'question' || !isFill(S.questions[g.cur.q])) return; g.cur.revealed = true; Snd.chip(); save(); renderStage(); },
  judge(v) { const g = G(); if (g.step !== 'question' || !g.cur.revealed) return; g.cur.judge = v === 'correct' ? 'correct' : 'wrong'; lockAnswer(false); },
  edGo(v) { const i = +v; if (i < 0 || i >= TOTAL) return; edIdx = i; renderSlots(); renderQForm(); },
  import() { $('#importFile').click(); },
  exportJSON() { download('roulette-quiz-questions.json', JSON.stringify(S.questions.map((q, i) => ({ id: 'Q' + pad(i + 1), ...(isTF(q) ? { type: 'tf' } : isFill(q) ? { type: 'fill' } : {}), question: q.text, A: q.A, B: q.B, C: q.C, D: q.D, answer: isFill(q) ? q.fill : q.answer, explanation: q.explain })), null, 2), 'application/json'); },
  exportCSV() {
    const rows = [['question', 'A', 'B', 'C', 'D', 'answer', 'explanation'], ...S.questions.map(q => [q.text, q.A, q.B, q.C, q.D, isFill(q) ? q.fill : q.answer, q.explain])];
    download('roulette-quiz-questions.csv', '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
  },
  async clearQ() { if (await ask('Xóa tất cả câu hỏi?', 'Toàn bộ 25 câu hỏi sẽ bị xóa trắng.', 'Xóa')) { S.questions = Array.from({ length: TOTAL }, blankQ); save(); edIdx = 0; renderEditor(); } },
  startGame,
  startFinal() { G().finalShown = true; beginTurn(); },
  pendBet(v) { const c = G().cur; if (G().step !== 'bet' || c.bet) return; c.pending = v; Snd.chip(); save(); renderStage(); },
  confirmBet,
  stakeMode(v) { const g = G(), c = g.cur; if (g.step !== 'bet' || c.bet || !isFinal(g.turn)) return; c.pendAllin = v === 'all'; Snd.chip(); save(); renderStage(); },
  selQ(v) { const g = G(); if (g.step !== 'pick' || g.used[+v]) return; g.cur.sel = +v; Snd.click(); save(); renderStage(); },
  openQ: openQuestion,
  pickOpt(v) { const g = G(); if (g.step !== 'question' || !optLetters(S.questions[g.cur.q]).includes(v)) return; g.cur.pick = v; Snd.click(); save(); renderStage(); },
  lock() { lockAnswer(false); },
  toggleTimer() { const c = G().cur; if (G().step !== 'question') return; c.running = !c.running; lastTickT = performance.now(); if (c.running && !timerId) startTimer(); save(); updateTimer(); if ($('#host').classList.contains('on')) renderHost(); },
  addTime() { const c = G().cur; if (G().step !== 'question') return; c.timeLeft = Math.min(99, c.timeLeft + 10); save(); updateTimer(); },
  resetTime() { const c = G().cur; if (G().step !== 'question') return; c.timeLeft = QTIME; save(); updateTimer(); },
  toRoulette, spin, tbSpin, tbContinue,
  next() { const g = G(); if (['answered', 'result'].includes(g.step)) finishTurn(false); },
  pause() { const g = G(); if (g.step === 'spinning') return; g.paused = true; save(); renderAll(); },
  resume() { const g = G(); g.paused = false; lastTickT = performance.now(); save(); renderAll(); },
  async restartTurn() { if (await ask('Chơi lại lượt hiện tại?', 'Lượt đang chơi sẽ bị hủy, cược và câu hỏi được trả lại như lúc bắt đầu lượt.', 'Chơi lại')) { restoreTurn(G().turn); } },
  async undoTurn() {
    const g = G(), t = Math.min(g.turn, TOTAL) - 1; if (t < 0) return;
    if (await ask('Khôi phục lượt trước?', `Quay về đầu lượt ${pad(t + 1)} (${g.teams[teamOfTurn(t)].name}). Kết quả của lượt đó sẽ bị xóa.`, 'Khôi phục')) {
      if (restoreTurn(t)) { if ($('#host').classList.contains('on')) renderHost(); }
    }
  },
  async skipTurn() { if (await ask('Bỏ qua lượt này?', 'Lượt sẽ được tính là đã chơi và không thay đổi Coins. Nếu đã chọn câu hỏi, câu đó được đánh dấu đã dùng.', 'Bỏ qua')) { G().paused = false; finishTurn(true); } },
  async newGame() {
    if (TUT) { tutExit(); return; }
    if (await ask('Khởi động lại trò chơi?', 'Toàn bộ tiến trình, Coins và lịch sử sẽ bị xóa.', 'Khởi động lại')) {
      stopTimer(); S.game = null; S.phase = 'setup'; lastOrder = null; save(); closeHost(); renderAll();
    }
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const fn = ACT[b.dataset.act]; if (fn) fn(b.dataset.v, b);
  if (typeof renderTutBar === 'function') setTimeout(renderTutBar, 0);
});
// keyboard helpers for the host on desktop
document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea') || S.phase !== 'game' || G().paused) return;
  if ($('#confirm').classList.contains('on')) return;
  const g = G(), k = e.key.toUpperCase();
  if (g.step === 'question' && optLetters(S.questions[g.cur.q]).includes(k)) ACT.pickOpt(k);
  else if (g.step === 'question' && e.key === 'Enter' && g.cur.pick) lockAnswer(false);
  else if (g.step === 'roulette' && e.key === ' ') { e.preventDefault(); spin(); }
});
addEventListener('resize', () => { const w = $('#wheel'); if (w && !wheelState.spinning) drawWheel(w, wheelState.rot, wheelState.hi, wheelState.ball); });

/* ---------------- boot ---------------- */
if (S.phase === 'game' && !S.game) S.phase = 'setup';
if (S.phase === 'end' && !S.game) S.phase = 'setup';
renderAll();
