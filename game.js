/* Galleon Autoclave — G0924
 * Cycle steam valves to hold pressure in band while chambers sterilise.
 */
'use strict';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');

const el = {
  chambers: document.getElementById('chambers'),
  pressure: document.getElementById('pressure'),
  clock: document.getElementById('clock'),
  score: document.getElementById('score'),
  best: document.getElementById('best'),
  status: document.getElementById('status'),
  legend: document.getElementById('legend'),
  overlay: document.getElementById('overlay'),
  oTitle: document.getElementById('overlay-title'),
  oBody: document.getElementById('overlay-body'),
  oBtn: document.getElementById('overlay-btn'),
};

let BAND = [58, 76];
// Each sealed chamber narrows the band the next load must hold.
const BANDS = [[58, 76], [60, 74], [62, 72], [64, 70], [66, 68]];
const BURST = 100;
const STERILISE_TIME = 9; // seconds in band per chamber
const ROUND_TIME = 170;
const TOTAL_CHAMBERS = 5;

const VALVES = [
  { id: 'A', label: 'Forward bleed', flow: -30, open: false, angle: -Math.PI * 0.75 },
  { id: 'B', label: 'Port bleed', flow: -16, open: false, angle: Math.PI * 0.75 },
  { id: 'C', label: 'Trim feed', flow: -5, open: false, angle: Math.PI * 0.25 },
  { id: 'D', label: 'Main feed', flow: 22, open: false, angle: -Math.PI * 0.25 },
];

let W = 900;
let H = 500;

const state = {
  mode: 'ready', // ready | playing | won | lost
  pressure: 45,
  chambers: 0,
  progress: 0,
  time: 0,
  clock: ROUND_TIME,
  surgeClock: 7,
  score: 0,
  flash: 0,
  shake: 0,
  steam: [],
  parts: [],
  floats: [],
  freeze: 0,
  time0: 0,
};

/* ------------------------------------------------ persisted progression */

const STORE_KEY = 'gamehub:g0924:v2';
const prefs = (() => {
  try {
    return Object.assign({ best: 0, muted: false, plays: 0 }, JSON.parse(localStorage.getItem(STORE_KEY)) || {});
  } catch (e) {
    return { best: 0, muted: false, plays: 0 };
  }
})();

function savePrefs() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (e) { /* storage blocked */ }
}

function commitScore(score) {
  prefs.plays += 1;
  const record = score > prefs.best;
  if (record) prefs.best = score;
  savePrefs();
  return record;
}

function ratingHtml(score) {
  const stars = score >= 2200 ? 3 : score >= 1300 ? 2 : 1;
  const label = stars === 3 ? 'Master of steam' : stars === 2 ? 'Steady hand on the valves' : 'Boiler lit';
  return '<span class="rating">' + '★'.repeat(stars) + '☆'.repeat(3 - stars) + ' · ' + label + '</span><br />';
}

let audio = null;
function tone(freq, dur, type, gain) {
  if (prefs.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(50, freq * 0.7), t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain || 0.06, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  } catch (e) { /* audio unavailable */ }
}

const sfx = {
  valve: () => tone(300, 0.08, 'square', 0.04),
  seal: () => { tone(640, 0.16, 'sine', 0.06); setTimeout(() => tone(960, 0.2, 'sine', 0.05), 110); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'sine', 0.06), i * 110)),
  lose: () => [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sawtooth', 0.06), i * 140)),
};

let paused = false;

/* ---------------------------------------------------------------- setup */

function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = rect.width;
  H = rect.height;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function rig() {
  return { x: W / 2, y: H * 0.5 + 6, r: Math.min(W, H) * 0.27 };
}

function valvePos(v) {
  const { x, y, r } = rig();
  const rr = r + 74;
  return { x: x + Math.cos(v.angle) * rr, y: y + Math.sin(v.angle) * rr * 0.78 };
}

function inBand() {
  return state.pressure >= BAND[0] && state.pressure <= BAND[1];
}

function buildLegend() {
  el.legend.innerHTML = VALVES.map(
    (v) =>
      '<span class="legend-item" id="leg-' + v.id + '">' +
        '<span class="dot"></span>' +
        '<b>' + v.id + '</b> ' + v.label +
        ' <span class="flow">' + (v.flow > 0 ? '+' : '') + v.flow + '/s</span>' +
      '</span>'
  ).join('');
}

function syncLegend() {
  VALVES.forEach((v) => {
    const node = document.getElementById('leg-' + v.id);
    if (node) node.classList.toggle('open', v.open);
  });
  el.chambers.textContent = state.chambers + ' / ' + TOTAL_CHAMBERS;
  el.pressure.textContent = String(Math.round(state.pressure));
  el.pressure.style.color = state.pressure > 88 ? 'var(--danger)' : inBand() ? 'var(--good)' : 'var(--ink)';
  el.clock.textContent = Math.max(0, Math.ceil(state.clock)) + 's';
  if (el.score) el.score.textContent = String(state.score);
  if (el.best) el.best.textContent = String(prefs.best);
}

function setStatus(text) {
  el.status.textContent = text;
}

function showOverlay(title, body, button) {
  el.oTitle.textContent = title;
  el.oBody.innerHTML = body;
  el.oBtn.textContent = button;
  el.overlay.classList.remove('hidden');
}

function resetGame() {
  state.mode = 'playing';
  state.pressure = 45;
  state.chambers = 0;
  state.progress = 0;
  state.clock = ROUND_TIME;
  state.surgeClock = 7;
  state.score = 0;
  BAND = BANDS[0].slice();
  state.flash = 0;
  state.shake = 0;
  state.steam.length = 0;
  state.parts = [];
  state.floats = [];
  VALVES.forEach((v) => { v.open = false; });
  el.overlay.classList.add('hidden');
  syncLegend();
  setStatus('Boiler lit. Open the main feed (D) to build pressure into the band.');
}

/* --------------------------------------------------------------- action */

function toggleValve(v) {
  if (state.mode !== 'playing') return;
  v.open = !v.open;
  sfx.valve();
  syncLegend();
  setStatus(v.label + ' ' + (v.open ? 'opened' : 'closed') + '.');
}

function completeChamber() {
  const centre = (BAND[0] + BAND[1]) / 2;
  const span = Math.max(1, (BAND[1] - BAND[0]) / 2);
  const precision = Math.max(0, 1 - Math.abs(state.pressure - centre) / span);
  const points = Math.round(140 + precision * 140);
  state.score += points;
  state.shake = 10;
  state.freeze = 0.06;
  burst(W / 2, H / 2, '#7fd6a8', 16, 220);
  state.floats.push({ x: W / 2, y: H / 2 - 30, text: '+' + points, life: 0.9, max: 0.9, color: '#7fd6a8', vy: -60 });
  state.chambers += 1;
  state.progress = 0;
  state.flash = 0.6;
  sfx.seal();
  syncLegend();

  if (state.chambers >= TOTAL_CHAMBERS) {
    const timeBonus = Math.round(state.clock * 3);
    state.score += timeBonus;
    state.shake = 14;
    state.freeze = 0.1;
    burst(W / 2, H / 2, '#7fd6a8', 26, 260);
    state.floats.push({ x: W / 2, y: H / 2 - 30, text: '+bonus ' + timeBonus, life: 1.0, max: 1.0, color: '#7fd6a8', vy: -60 });
    const record = commitScore(state.score);
    state.mode = 'won';
    sfx.win();
    showOverlay(
      'Rig sterilised',
      ratingHtml(state.score) + 'All <b>' + TOTAL_CHAMBERS +
        '</b> sealed chambers held the band long enough.<br />Time bonus <b>+' + timeBonus +
        '</b> · score <b>' + state.score + '</b>.<br />' +
        (record ? 'New personal best!' : 'Personal best <b>' + prefs.best + '</b>.'),
      'Run it again'
    );
    return;
  }

  BAND = (BANDS[Math.min(state.chambers, BANDS.length - 1)] || BANDS[BANDS.length - 1]).slice();
  setStatus(
    'Chamber ' + state.chambers + ' sealed (+' + points + ' pts). Band narrows to ' +
    BAND[0] + '–' + BAND[1] + ' psi — rebuild for the next load.'
  );
  syncLegend();
}

function fail(reason) {
  state.mode = 'lost';
  state.flash = 1;
  const record = commitScore(state.score);
  sfx.lose();
  state.shake = 16;
  state.freeze = 0.12;
  burst(W / 2, H / 2, '#ff6b6b', 22, 240);
  showOverlay(
    'Rig lost',
    reason + '<br />Score <b>' + state.score + '</b>.<br />' +
      (record ? 'New personal best!' : 'Personal best <b>' + prefs.best + '</b>.'),
    'Try again'
  );
}

/* --------------------------------------------------------------- update */

function update(dt) {
  if (state.freeze > 0) { state.freeze = Math.max(0, state.freeze - dt); return; }
  state.time += dt;
  state.flash = Math.max(0, state.flash - dt * 1.4);
  state.shake = Math.max(0, state.shake - dt * 26);
  for (const p of state.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 380 * dt; p.life -= dt; }
  state.parts = state.parts.filter((p) => p.life > 0);
  for (const f of state.floats) { f.y += f.vy * dt; f.vy += 40 * dt; f.life -= dt; }
  state.floats = state.floats.filter((f) => f.life > 0);

  // Steam puffs
  if (Math.random() < 0.35) {
    const openBleed = VALVES.filter((v) => v.open && v.flow < 0);
    if (openBleed.length) {
      const v = openBleed[Math.floor(Math.random() * openBleed.length)];
      const p = valvePos(v);
      state.steam.push({
        x: p.x + (Math.random() - 0.5) * 12,
        y: p.y,
        vx: (Math.random() - 0.5) * 22,
        vy: -26 - Math.random() * 40,
        life: 1,
        r: 3 + Math.random() * 4,
      });
    }
  }
  for (const s of state.steam) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vy *= 0.99;
    s.r += dt * 14;
    s.life -= dt * 0.75;
  }
  state.steam = state.steam.filter((s) => s.life > 0);

  if (state.mode !== 'playing') return;

  state.clock -= dt;
  if (state.clock <= 0) {
    state.clock = 0;
    fail('The boiler cooled before all three chambers sealed.<br />Sealed <b>' +
      state.chambers + ' of ' + TOTAL_CHAMBERS + '</b>.');
    return;
  }

  // Pressure model
  let flow = 20;
  for (const v of VALVES) if (v.open) flow += v.flow;
  state.pressure += flow * dt;

  // Steam surges
  state.surgeClock -= dt;
  if (state.surgeClock <= 0) {
    state.surgeClock = 6 + Math.random() * 4;
    const surge = 9 + Math.random() * 8;
    state.pressure += surge;
    state.shake = 8;
    setStatus('Steam surge! +' + Math.round(surge) + ' pressure — open a bleed valve.');
  }

  state.pressure = Math.max(0, state.pressure);

  if (state.pressure >= BURST) {
    state.pressure = BURST;
    fail('The shell burst at <b>' + BURST + '</b> psi.<br />Sealed <b>' +
      state.chambers + ' of ' + TOTAL_CHAMBERS + '</b> chambers.');
    return;
  }

  if (inBand()) {
    state.progress += dt / STERILISE_TIME;
    if (state.chambers === 0 && state.progress < 0.1) {
      setStatus('Holding the band — chamber 1 sterilising.');
    }
    if (state.progress >= 1) completeChamber();
  } else {
    state.progress = Math.max(0, state.progress - dt * 0.14);
    if (state.pressure > BAND[1]) {
      setStatus('Over band. Open a bleed valve to vent steam.');
    } else if (state.pressure < BAND[0]) {
      setStatus('Under band. Open the main feed (D) to build pressure.');
    }
  }

  syncLegend();
}

/* ----------------------------------------------------------------- draw */

function drawGauge(cx, cy, r, value) {
  const start = Math.PI * 0.75;
  const end = Math.PI * 2.25;
  const frac = Math.min(1, value / 100);
  const angle = start + (end - start) * frac;

  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(220, 174, 99, 0.16)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, end);
  ctx.stroke();

  // Band
  ctx.strokeStyle = 'rgba(127, 214, 168, 0.5)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, start + (end - start) * (BAND[0] / 100), start + (end - start) * (BAND[1] / 100));
  ctx.stroke();

  const grad = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
  grad.addColorStop(0, '#7fd6a8');
  grad.addColorStop(0.7, '#dcae63');
  grad.addColorStop(1, '#ff7a5c');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, angle);
  ctx.stroke();

  ctx.strokeStyle = '#f3e9d8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(angle) * (r - 10), cy + Math.sin(angle) * (r - 10));
  ctx.stroke();

  ctx.fillStyle = 'rgba(243, 233, 216, 0.9)';
  ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), cx, cy + r * 0.55);
  ctx.font = '10px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(163, 146, 122, 0.9)';
  ctx.fillText('PSI', cx, cy + r * 0.55 + 14);
}

function drawValve(v) {
  const p = valvePos(v);
  const { x: rx, y: ry, r } = rig();

  // Pipe from tank to valve
  ctx.strokeStyle = v.open ? 'rgba(127, 214, 168, 0.65)' : 'rgba(150, 110, 70, 0.55)';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(rx + Math.cos(v.angle) * r * 0.96, ry + Math.sin(v.angle) * r * 0.96 * 0.96);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();

  // Valve body
  ctx.fillStyle = v.open ? 'rgba(30, 58, 44, 0.95)' : 'rgba(38, 27, 17, 0.95)';
  ctx.strokeStyle = v.open ? '#7fd6a8' : 'rgba(220, 174, 99, 0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Handle
  const ha = v.open ? Math.PI / 2 : 0;
  ctx.strokeStyle = v.open ? '#a9f0c8' : '#dcae63';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(p.x - Math.cos(ha) * 18, p.y - Math.sin(ha) * 18);
  ctx.lineTo(p.x + Math.cos(ha) * 18, p.y + Math.sin(ha) * 18);
  ctx.stroke();

  // Label
  ctx.fillStyle = 'rgba(243, 233, 216, 0.85)';
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(v.id + ' · ' + (v.flow > 0 ? '+' : '') + v.flow, p.x, p.y + 43);
}

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.6);
    state.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, size: 1.5 + Math.random() * 2.5, color, life: 0.5 + Math.random() * 0.3, max: 0.8 });
  }
}

function draw() {
  ctx.save();
  if (!prefs.reducedMotion && state.shake > 0.3) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }

  // Hold
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 30, W * 0.5, H * 0.5, Math.max(W, H) * 0.7);
  bg.addColorStop(0, '#2a1c12');
  bg.addColorStop(0.6, '#1a110a');
  bg.addColorStop(1, '#0c0805');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Deck planks
  ctx.strokeStyle = 'rgba(220, 174, 99, 0.06)';
  ctx.lineWidth = 1;
  for (let y = 0; y < H; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  const { x: cx, y: cy, r } = rig();

  // Autoclave shell
  const shell = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  shell.addColorStop(0, '#d09a58');
  shell.addColorStop(0.45, '#9a652f');
  shell.addColorStop(1, '#5d3a19');
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.86, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 174, 99, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Rivet bands
  ctx.strokeStyle = 'rgba(60, 38, 16, 0.45)';
  ctx.lineWidth = 2;
  for (const f of [-0.4, 0, 0.4]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy + f * r, r * 0.86 * Math.sqrt(1 - f * f), r * 0.08, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Portholes / chambers
  for (let i = 0; i < TOTAL_CHAMBERS; i++) {
    const px = cx - r * 0.42 + i * r * 0.42;
    const py = cy - r * 0.42;
    const done = i < state.chambers;
    const active = i === state.chambers;

    ctx.fillStyle = done ? 'rgba(127, 214, 168, 0.85)' : 'rgba(24, 16, 9, 0.9)';
    ctx.strokeStyle = done ? '#a9f0c8' : active ? '#dcae63' : 'rgba(220, 174, 99, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Progress arc on the active chamber
    if (active && state.mode === 'playing') {
      ctx.strokeStyle = '#7fd6a8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, py, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, state.progress));
      ctx.stroke();
    }
  }

  // Steam
  for (const s of state.steam) {
    ctx.globalAlpha = Math.max(0, s.life * 0.32);
    ctx.fillStyle = '#cfe6ea';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Gauge
  drawGauge(cx, cy + r * 0.14, r * 0.34, state.pressure);

  // Valves
  for (const v of VALVES) drawValve(v);

  for (const p of state.parts) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floats) {
    const a = Math.max(0, f.life / f.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = f.color;
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // Band flash
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255, 220, 160, ' + state.flash * 0.2 + ')';
    ctx.fillRect(0, 0, W, H);
  }
  if (state.pressure > 88 && state.mode === 'playing') {
    ctx.fillStyle = 'rgba(255, 90, 60, ' + (0.06 + 0.06 * Math.sin(state.time * 9)) + ')';
    ctx.fillRect(0, 0, W, H);
  }
}

/* ----------------------------------------------------------------- loop */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) update(dt);
  draw();
  if (paused) drawPausedFrame();
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- input */

canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * W;
  const y = ((e.clientY - rect.top) / rect.height) * H;

  let best = null;
  let bestD = 40 * 40;
  for (const v of VALVES) {
    const p = valvePos(v);
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) { bestD = d; best = v; }
  }
  if (best) toggleValve(best);
});

window.addEventListener('keydown', (e) => {
  if (state.mode !== 'playing') {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      el.oBtn.click();
    }
    return;
  }
  const idx = { KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3 }[e.code];
  if (idx !== undefined) {
    e.preventDefault();
    toggleValve(VALVES[idx]);
  }
});

el.oBtn.addEventListener('click', resetGame);
window.addEventListener('resize', resize);
buildLegend();
resize();
syncLegend();
requestAnimationFrame(frame);
/* ------------------------------------------------------- system controls */

const btnPause = document.getElementById('btn-pause');
const btnMute = document.getElementById('btn-mute');

function paintControls() {
  if (btnPause) {
    btnPause.textContent = paused ? 'Resume' : 'Pause';
    btnPause.classList.toggle('is-on', paused);
    btnPause.setAttribute('aria-pressed', String(paused));
  }
  if (btnMute) {
    btnMute.textContent = prefs.muted ? 'Sound off' : 'Sound on';
    btnMute.classList.toggle('is-on', !prefs.muted);
    btnMute.setAttribute('aria-pressed', String(!prefs.muted));
  }
}

function togglePause() {
  if (!paused && state.mode !== 'playing') return;
  paused = !paused;
  paintControls();
}

function toggleMute() {
  prefs.muted = !prefs.muted;
  savePrefs();
  paintControls();
}

function drawPausedFrame() {
  ctx.fillStyle = 'rgba(12, 8, 5, 0.66)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f3e9d8';
  ctx.font = '700 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 8);
  ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(243, 233, 216, 0.72)';
  ctx.fillText('P or Esc resumes · R restarts · M mutes', W / 2, H / 2 + 22);
}

btnPause.addEventListener('click', togglePause);
btnMute.addEventListener('click', toggleMute);

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    togglePause();
  } else if (e.code === 'KeyM') {
    toggleMute();
  } else if (e.code === 'KeyR') {
    e.preventDefault();
    paused = false;
    resetGame();
    paintControls();
  }
});

paintControls();

/* ---------------------------------------------------- Tier 1: pause on blur */
document.addEventListener('visibilitychange', () => { if (document.hidden && typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); });
window.addEventListener('blur', () => { if (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); });

/* ---------------------------------------------------- Tier 1: touch controls wiring */
(function wireTouchControls() {
  const buttons = document.querySelectorAll('.touch-controls button[data-code]');
  if (!buttons.length) return;
  buttons.forEach((btn) => {
    const code = btn.getAttribute('data-code');
    const key = code === 'Space' ? ' ' : code.replace('Digit', '');
    const fire = (type) => {
      const ev = new KeyboardEvent(type, { code, key, bubbles: true });
      window.dispatchEvent(ev);
      if (type === 'keydown' && ['Space'].includes(code)) {
        // also click primary overlay button if present
        const ob = document.getElementById('overlay-btn');
        if (ob && !ob.disabled) ob.click();
      }
    };
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); fire('keydown'); btn.classList.add('is-on'); }, { passive: false });
    btn.addEventListener('touchend', (e) => { e.preventDefault(); fire('keyup'); btn.classList.remove('is-on'); }, { passive: false });
    btn.addEventListener('touchcancel', () => { fire('keyup'); btn.classList.remove('is-on'); });
    // mouse fallback for testing
    btn.addEventListener('mousedown', (e) => { e.preventDefault(); fire('keydown'); });
    btn.addEventListener('mouseup', () => fire('keyup'));
    btn.addEventListener('mouseleave', () => fire('keyup'));
  });
})();

/* ---------------------------------------------------- Tier 2: settings & accessibility */
(function initSettings() {
  const panel = document.getElementById('settings');
  const openBtn = document.getElementById('btn-settings');
  if (!panel || !openBtn) return;
  const motion = document.getElementById('opt-motion');
  const resetBtn = document.getElementById('opt-reset');
  const closeBtn = document.getElementById('opt-close');
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  if (typeof prefs !== 'undefined' && prefs.reducedMotion === undefined) {
    prefs.reducedMotion = !!(mq && mq.matches);
    try { savePrefs(); } catch (e) { /* storage blocked */ }
  }
  if (motion) motion.checked = !!(typeof prefs !== 'undefined' && prefs.reducedMotion);

  let wasPlaying = false;
  openBtn.addEventListener('click', () => {
    wasPlaying = (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function');
    if (wasPlaying) togglePause();
    panel.classList.remove('hidden');
  });
  if (closeBtn) closeBtn.addEventListener('click', () => {
    panel.classList.add('hidden');
    if (wasPlaying && typeof paused !== 'undefined' && paused && typeof togglePause === 'function') togglePause();
    wasPlaying = false;
  });
  if (motion) motion.addEventListener('change', () => {
    prefs.reducedMotion = motion.checked;
    try { savePrefs(); } catch (e) { /* storage blocked */ }
  });
  if (resetBtn) resetBtn.addEventListener('click', () => {
    prefs.best = 0;
    try { savePrefs(); } catch (e) { /* storage blocked */ }
    const b = document.getElementById('best');
    if (b) b.textContent = '0';
    if (typeof syncHud === 'function') { try { syncHud(); } catch (e) { /* noop */ } }
    resetBtn.textContent = 'Best reset';
    setTimeout(() => { resetBtn.textContent = 'Reset best score'; }, 1200);
  });
})();
