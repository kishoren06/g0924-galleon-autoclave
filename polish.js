/* Tier 3 polish & accessibility — self-mounting shared module.
 * Adds: procedural music loop (separate from SFX), master SFX volume,
 * high-contrast + colourblind-assist palettes, first-run tutorial,
 * statistics screen, key rebinding, all persisted to localStorage.
 * Safe to include on any game page; it only augments the existing HUD. */
(function () {
  'use strict';
  var mm = (location.pathname || '').match(/games\/(g\d+)/);
  var id = mm ? mm[1] : 'game';

  var TIPS = {
    'g0123': ['Steer with \u2190 \u2192 (or A/D)', 'Catch \u2605 stars \u2014 grab the coloured power-ups', 'Avoid \u2620 hazards and the wave boss'],
    'g0635': ['Drag the sliders to match the target', 'Balance pressure \u2014 keep it in the safe band', 'Commit when both gauges line up'],
    'g0698': ['Shift each dial with 1\u20134 or click', 'Match every channel to the artifact spec', 'Commit before your moves run out'],
    'g0909': ['Rotate the poles to alternate polarity', 'Watch the arrow cues for direction', 'Fewer turns earns more stars'],
    'g0910': ['Align the theodolite with the bearing', 'Hold steady to build a reading', 'Record before drift breaks the lock'],
    'g0924': ['Set the pressure valves to the target band', 'Vent before the gauge redlines', 'Seal the autoclave to score'],
    'g1445': ['Line up the sextant with the horizon mark', 'Fine-tune with the trim keys', 'Fix the sighting before the swell shifts']
  }[id] || ['Learn the controls', 'Reach the target', 'Beat your best'];

  var KEY = 'gamehub:' + id + ':polish';
  var st = (function () {
    try {
      return Object.assign({
        musicOn: true, musicVol: 0.6, sfxVol: 0.9,
        highContrast: false, colorblind: false,
        playtime: 0, gamesPlayed: 0, bestCombo: 0,
        perLevel: {}, keys: {}, tutorialDone: false
      }, JSON.parse(localStorage.getItem(KEY)) || {});
    } catch (e) {
      return { musicOn: true, musicVol: 0.6, sfxVol: 0.9, highContrast: false, colorblind: false, playtime: 0, gamesPlayed: 0, bestCombo: 0, perLevel: {}, keys: {}, tutorialDone: false };
    }
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* blocked */ } }

  /* ---------------- master SFX bus (generic) ---------------- */
  var contexts = [];
  var origConnect = null;
  try {
    origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest) {
      try {
        var ctx = this.context;
        if (dest && dest === ctx.destination && !ctx.__plSkip) {
          if (!ctx.__plMaster) {
            ctx.__plSkip = true;
            var m = ctx.createGain();
            origConnect.call(m, dest);
            ctx.__plSkip = false;
            m.gain.value = st.sfxVol;
            ctx.__plMaster = m;
            contexts.push(ctx);
          }
          var rest = Array.prototype.slice.call(arguments, 1);
          return origConnect.apply(this, [ctx.__plMaster].concat(rest));
        }
      } catch (e) { /* fall through */ }
      return origConnect.apply(this, arguments);
    };
  } catch (e) { /* AudioNode unavailable */ }

  function applySfxVol() {
    contexts.forEach(function (c) { try { c.__plMaster.gain.value = st.sfxVol; } catch (e) { /* noop */ } });
  }

  /* ---------------- procedural music loop ---------------- */
  var mctx = null, mgain = null, mTimer = null, step = 0;
  var SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25];
  function musicStart() {
    if (mctx) { resumeMusic(); return; }
    try {
      mctx = new (window.AudioContext || window.webkitAudioContext)();
      mctx.__plSkip = true;
      mgain = mctx.createGain();
      mgain.gain.value = 0;
      mgain.connect(mctx.destination);
      mctx.__plSkip = false;
      mTimer = setInterval(tick, 480);
      resumeMusic();
    } catch (e) { /* no webaudio */ }
  }
  function resumeMusic() {
    if (!mctx) return;
    try { if (mctx.state === 'suspended') mctx.resume(); } catch (e) { /* noop */ }
    var target = st.musicOn ? 0.045 * st.musicVol : 0;
    try { mgain.gain.setTargetAtTime(target, mctx.currentTime, 0.2); } catch (e) { mgain.gain.value = target; }
  }
  function tick() {
    if (!mctx || !st.musicOn) return;
    var t = mctx.currentTime + 0.05;
    var i = step % 8;
    var notes = [0, 2, 4, 2, 5, 4, 2, 1];
    var f = SCALE[notes[i] % SCALE.length];
    [f, f * 2].forEach(function (freq, k) {
      var o = mctx.createOscillator();
      var g = mctx.createGain();
      o.type = k ? 'sine' : 'triangle';
      o.frequency.value = freq * 0.5;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(k ? 0.5 : 1, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o.connect(g); g.connect(mgain);
      o.start(t); o.stop(t + 0.45);
    });
    if (i === 0) {
      var b = mctx.createOscillator(); var bg = mctx.createGain();
      b.type = 'sine'; b.frequency.value = SCALE[0] * 0.25;
      bg.gain.setValueAtTime(0.7, t); bg.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      b.connect(bg); bg.connect(mgain); b.start(t); b.stop(t + 1.25);
    }
    step++;
  }

  /* ---------------- colourblind-assist filter ---------------- */
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = '<filter id="pl-cb"><feColorMatrix type="matrix" values="' +
    '0.82 0.18 0 0 0  0.04 0.92 0.04 0 0  0.10 0.16 0.74 0 0  0 0 0 1 0"/></filter>';
  document.body.appendChild(svg);

  var css = document.createElement('style');
  css.textContent =
    'body.pl-hc canvas{filter:contrast(1.28) brightness(1.08) saturate(1.1)}' +
    'body.pl-cb canvas{filter:url(#pl-cb)}' +
    'body.pl-hc.pl-cb canvas{filter:url(#pl-cb) contrast(1.25) brightness(1.05)}' +
    'body.pl-hc{background:#000}' +
    'body.pl-hc .hud,body.pl-hc .hud-tools,body.pl-hc .overlay-card{outline:2px solid #fff}' +
    '.pl-panel{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.7);z-index:70}' +
    '.pl-panel.hidden{display:none}' +
    '.pl-card{width:min(500px,94vw);max-height:86vh;overflow-y:auto;background:#0e1622;color:#eef4fa;border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:20px;font-family:"Segoe UI",system-ui,sans-serif}' +
    '.pl-card h2{margin:0 0 4px;font-size:18px}' +
    '.pl-card h3{margin:16px 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.6}' +
    '.pl-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;font-size:13.5px}' +
    '.pl-row input[type=range]{width:150px}' +
    '.pl-btn{padding:10px 12px;border-radius:9px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;cursor:pointer;font-size:13px;min-width:120px}' +
    '.pl-btn.on{background:rgba(120,200,150,.28);border-color:rgba(120,200,150,.6)}' +
    '.pl-close{width:100%;margin-top:16px;padding:11px;border-radius:9px;border:0;background:#3d7bd6;color:#fff;font-size:14px;cursor:pointer}' +
    '.pl-stat{display:flex;justify-content:space-between;padding:5px 0;font-size:13px;border-bottom:1px solid rgba(255,255,255,.07)}' +
    '.pl-tut{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:65;display:flex;flex-direction:column;gap:8px;max-width:min(520px,92vw)}' +
    '.pl-tip{background:rgba(10,18,28,.92);border:1px solid rgba(255,255,255,.22);color:#eaf1f8;border-radius:10px;padding:9px 13px;font-size:13px;font-family:"Segoe UI",system-ui,sans-serif;display:flex;gap:9px;align-items:center}' +
    '.pl-tip b{color:#ffd166}' +
    '.pl-tip button{margin-left:auto;background:none;border:0;color:#9fb4c8;font-size:16px;cursor:pointer}';
  document.head.appendChild(css);

  function applyDisplay() {
    document.body.classList.toggle('pl-hc', !!st.highContrast);
    document.body.classList.toggle('pl-cb', !!st.colorblind);
  }
  applyDisplay();

  /* ---------------- state helpers ---------------- */
  function gameState() {
    if (typeof state !== 'undefined') return state;
    if (typeof game !== 'undefined') return game;
    return null;
  }
  function scoreNow() {
    var el = document.getElementById('score');
    var v = el ? parseInt(el.textContent, 10) : 0;
    return isNaN(v) ? 0 : v;
  }
  function prefsObj() { return (typeof prefs !== 'undefined' && prefs) ? prefs : null; }
  function savePrefsFn() { return (typeof savePrefs === 'function') ? savePrefs : null; }
  function motionOn() { var p = prefsObj(); return !!(p && p.reducedMotion); }
  function setMotion(on) {
    var p = prefsObj(), f = savePrefsFn();
    if (!p) return;
    p.reducedMotion = on;
    if (f) { try { f(); } catch (e) { /* noop */ } }
  }

  /* ---------------- panel ---------------- */
  var panel = document.createElement('div');
  panel.className = 'pl-panel hidden';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Audio and accessibility');
  document.body.appendChild(panel);

  function rowSwitch(label, on, fn) {
    var d = document.createElement('div'); d.className = 'pl-row';
    var s = document.createElement('span'); s.textContent = label;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'pl-btn' + (on ? ' on' : '');
    b.textContent = on ? 'On' : 'Off';
    b.addEventListener('click', function () { fn(); render(); });
    d.appendChild(s); d.appendChild(b); return d;
  }
  function rowSlider(label, val, fn) {
    var d = document.createElement('div'); d.className = 'pl-row';
    var s = document.createElement('span'); s.textContent = label;
    var i = document.createElement('input');
    i.type = 'range'; i.min = '0'; i.max = '100'; i.value = String(Math.round(val * 100));
    i.addEventListener('input', function () { fn(Number(i.value) / 100); });
    d.appendChild(s); d.appendChild(i); return d;
  }

  var KEY_ACTIONS = [['pause', 'Pause', 'KeyP'], ['mute', 'Mute', 'KeyM'], ['restart', 'Restart', 'KeyR'], ['confirm', 'Confirm', 'Space']];
  var waitingKey = null;

  function keyName(code) { return (code || '').replace('Key', '').replace('Arrow', '\u2190 ').replace('Space', 'Space'); }

  function render() {
    panel.innerHTML = '';
    var card = document.createElement('div'); card.className = 'pl-card';
    var h = document.createElement('h2'); h.textContent = 'Audio & Accessibility'; card.appendChild(h);

    card.appendChild(sectionTitle('Audio'));
    card.appendChild(rowSwitch('Background music', st.musicOn, function () {
      st.musicOn = !st.musicOn; save(); if (st.musicOn) musicStart(); else resumeMusic();
    }));
    card.appendChild(rowSlider('Music volume', st.musicVol, function (v) { st.musicVol = v; save(); resumeMusic(); }));
    card.appendChild(rowSlider('SFX volume', st.sfxVol, function (v) { st.sfxVol = v; save(); applySfxVol(); }));

    card.appendChild(sectionTitle('Display'));
    card.appendChild(rowSwitch('High contrast', st.highContrast, function () { st.highContrast = !st.highContrast; save(); applyDisplay(); }));
    card.appendChild(rowSwitch('Colourblind-assist palette', st.colorblind, function () { st.colorblind = !st.colorblind; save(); applyDisplay(); }));
    card.appendChild(rowSwitch('Reduced motion (no shake/particles)', motionOn(), function () { setMotion(!motionOn()); }));

    card.appendChild(sectionTitle('Controls'));
    KEY_ACTIONS.forEach(function (a) {
      var d = document.createElement('div'); d.className = 'pl-row';
      var s = document.createElement('span'); s.textContent = a[1];
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pl-btn';
      b.textContent = waitingKey === a[0] ? 'Press a key\u2026' : keyName(st.keys[a[0]] || a[2]);
      b.addEventListener('click', function () { waitingKey = a[0]; render(); });
      d.appendChild(s); d.appendChild(b); card.appendChild(d);
    });

    card.appendChild(sectionTitle('Statistics'));
    [['Total playtime', fmtTime(st.playtime)],
     ['Games played', String(st.gamesPlayed)],
     ['Best combo', String(st.bestCombo)]].forEach(function (r) {
      var d = document.createElement('div'); d.className = 'pl-stat';
      var a = document.createElement('span'); a.textContent = r[0];
      var b = document.createElement('span'); b.textContent = r[1];
      d.appendChild(a); d.appendChild(b); card.appendChild(d);
    });
    var keys = Object.keys(st.perLevel || {});
    if (keys.length) {
      var lv = sectionTitle('Best per level');
      card.appendChild(lv);
      keys.sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (k) {
        var d = document.createElement('div'); d.className = 'pl-stat';
        var a = document.createElement('span'); a.textContent = 'Level ' + (Number(k) + 1);
        var b = document.createElement('span'); b.textContent = String(st.perLevel[k]);
        d.appendChild(a); d.appendChild(b); card.appendChild(d);
      });
    }

    var close = document.createElement('button');
    close.className = 'pl-close'; close.type = 'button'; close.textContent = 'Close';
    close.addEventListener('click', function () { panel.classList.add('hidden'); });
    card.appendChild(close);
    panel.appendChild(card);
  }
  function sectionTitle(t) { var e = document.createElement('h3'); e.textContent = t; return e; }
  function fmtTime(s) { s = Math.round(s || 0); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + 'h ' : '') + (m ? m + 'm ' : '') + x + 's'; }

  function pauseForPanel() { try { if (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); } catch (e) { /* noop */ } }
  function openPanel() { pauseForPanel(); render(); panel.classList.remove('hidden'); }

  var tools = document.querySelector('.hud-tools');
  function mkBtn(label, fn, aria) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'hud-btn'; b.textContent = label;
    if (aria) b.setAttribute('aria-label', aria);
    b.addEventListener('click', fn); return b;
  }
  if (tools) {
    var mb = mkBtn(st.musicOn ? 'Music on' : 'Music off', function () {
      st.musicOn = !st.musicOn; save();
      if (st.musicOn) musicStart(); else resumeMusic();
      mb.textContent = st.musicOn ? 'Music on' : 'Music off';
    }, 'Background music');
    tools.appendChild(mb);
    tools.appendChild(mkBtn('Extras', openPanel, 'Audio, accessibility and statistics'));
  }

  /* ---------------- tutorial (first run) ---------------- */
  function showTutorial() {
    if (st.tutorialDone) return;
    var wrap = document.createElement('div');
    wrap.className = 'pl-tut';
    var alive = true;
    function kill() { alive = false; wrap.remove(); }
    TIPS.forEach(function (t, i) {
      var d = document.createElement('div'); d.className = 'pl-tip';
      d.innerHTML = '<b>' + (i + 1) + '</b><span></span>';
      d.querySelector('span').textContent = t;
      var x = document.createElement('button'); x.type = 'button'; x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Dismiss tip');
      x.addEventListener('click', kill);
      d.appendChild(x); wrap.appendChild(d);
      d.style.opacity = '0';
      d.style.transition = 'opacity .4s';
      setTimeout(function () { if (alive) d.style.opacity = '1'; }, 500 + i * 500);
    });
    document.body.appendChild(wrap);
    setTimeout(kill, 12000);
    st.tutorialDone = true; save();
  }

  /* ---------------- statistics tracking ---------------- */
  var lastMode = null;
  window.addEventListener('beforeunload', save);
  setInterval(function () {
    var gs = gameState();
    if (gs) {
      var isPaused = (typeof paused !== 'undefined' && paused);
      if (gs.mode === 'playing' && !isPaused) st.playtime += 1;
      if (gs.mode === 'playing' && lastMode !== 'playing') st.gamesPlayed += 1;
      lastMode = gs.mode;
    }
    var c = document.getElementById('combo');
    if (c) {
      var v = parseInt(c.textContent, 10);
      if (!isNaN(v) && v > st.bestCombo) st.bestCombo = v;
    }
    if (!st._dirty) { st._dirty = true; }
    save();
    st._dirty = false;
  }, 1000);

  /* per-level best via the shared meta hook */
  var prevMeta = window.__metaComplete;
  window.__metaComplete = function (i, stars) {
    var s = scoreNow();
    st.perLevel[i] = Math.max(st.perLevel[i] || 0, s);
    save();
    if (typeof prevMeta === 'function') return prevMeta.apply(this, arguments);
  };

  /* ---------------- key rebinding passthrough ---------------- */
  window.addEventListener('keydown', function (e) {
    if (waitingKey && panel && !panel.classList.contains('hidden')) {
      e.preventDefault(); e.stopPropagation();
      st.keys[waitingKey] = e.code; save();
      waitingKey = null; render(); return;
    }
    if (e.__plSynthetic) return;
    for (var i = 0; i < KEY_ACTIONS.length; i++) {
      var a = KEY_ACTIONS[i];
      var custom = st.keys[a[0]];
      if (custom && custom !== a[2] && e.code === custom) {
        e.preventDefault(); e.stopPropagation();
        var ev = new KeyboardEvent('keydown', { code: a[2], key: e.key, bubbles: true, cancelable: true });
        ev.__plSynthetic = true;
        window.dispatchEvent(ev);
        return;
      }
    }
  }, true);

  /* start music on first interaction, then tutorial shortly after */
  function kick() {
    if (st.musicOn) musicStart();
    setTimeout(showTutorial, 900);
    window.removeEventListener('pointerdown', kick);
    window.removeEventListener('keydown', kick);
  }
  window.addEventListener('pointerdown', kick);
  window.addEventListener('keydown', kick);
})();
