/* Shared meta layer — achievements, profile, seeded daily, level select, endless.
 * Self-mounting. Games expose optional hooks:
 *   window.__LEVELS = ['name', ...]
 *   window.__startLevel(i) -> begin level i
 *   window.__startEndless() -> begin endless run
 *   window.__metaComplete(i, stars) -> called by game on level clear
 * Relevancy: level select/endless appear only when the game provides the hooks. */
(function () {
  'use strict';
  var mm = (location.pathname || '').match(/games\/(g\d+)/);
  var id = mm ? mm[1] : 'game';

  var CFG = {
    'g0635': { title: 'Nautilus Rheostat', a: 900, b: 2000 },
    'g0698': { title: 'Alien Artifact', a: 1300, b: 2600 },
    'g0909': { title: 'Chronicle Quadrupole', a: 1000, b: 2200 },
    'g0910': { title: 'Cobalt Theodolite', a: 800, b: 1700 },
    'g0924': { title: 'Galleon Autoclave', a: 900, b: 1800 },
    'g1445': { title: 'Fjord Sextant', a: 800, b: 1600 }
  }[id] || { title: id, a: 1000, b: 2000 };

  var KEY = 'gamehub:' + id + ':meta';
  var meta = (function () {
    try { return Object.assign({ best: 0, dailyBest: 0, dailyDate: '', ach: {}, stars: {} }, JSON.parse(localStorage.getItem(KEY)) || {}); }
    catch (e) { return { best: 0, dailyBest: 0, dailyDate: '', ach: {}, stars: {} }; }
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* blocked */ } }

  function gameState() {
    if (typeof state !== 'undefined') return state;
    if (typeof game !== 'undefined') return game;
    return null;
  }
  function readScore() {
    var s = document.getElementById('score');
    var v = s ? Number(s.textContent) : 0;
    return isNaN(v) ? 0 : v;
  }

  var ACH = [
    { id: 'first', name: 'First Clear', desc: 'Finish a full run.' },
    { id: 'a', name: 'Rising Talent', desc: 'Score ' + CFG.a + ' or more in a run.' },
    { id: 'b', name: 'Field Master', desc: 'Score ' + CFG.b + ' or more in a run.' },
    { id: 'daily', name: 'Daily Devotee', desc: 'Play the seeded daily challenge.' }
  ];
  function unlock(achId) { if (meta.ach[achId]) return; meta.ach[achId] = true; save(); }

  var css = document.createElement('style');
  css.textContent =
    '.mt-panel{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(4,8,16,.62);z-index:60}' +
    '.mt-panel.hidden{display:none}' +
    '.mt-card{width:min(460px,92vw);max-height:84vh;overflow-y:auto;background:#0f1a2a;color:#eaf1f8;border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:20px 22px;box-shadow:0 24px 70px rgba(0,0,0,.55);font-family:"Segoe UI",system-ui,sans-serif}' +
    '.mt-card h2{margin:0 0 12px;font-size:18px}' +
    '.mt-note{margin:0 0 12px;font-size:12.5px;opacity:.65}' +
    '.mt-ach{display:flex;gap:10px;align-items:flex-start;padding:9px 11px;margin-bottom:8px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);font-size:13px}' +
    '.mt-ach.got{border-color:rgba(110,211,150,.55);background:rgba(110,211,150,.12)}' +
    '.mt-mark{color:#8fd6a8;font-size:15px}' +
    '.mt-desc{opacity:.6;font-size:12px}' +
    '.mt-btn{width:100%;margin-top:10px;padding:11px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;font-size:14px;cursor:pointer;text-align:left}' +
    '.mt-btn.primary{background:rgba(120,170,255,.22);border-color:rgba(120,170,255,.5);text-align:center}' +
    '.mt-btn:disabled{opacity:.4;cursor:not-allowed}';
  document.head.appendChild(css);

  var tools = document.querySelector('.hud-tools');
  function makeBtn(label, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'hud-btn'; b.textContent = label;
    b.addEventListener('click', fn); return b;
  }
  var panel = document.createElement('div');
  panel.className = 'mt-panel hidden';
  panel.setAttribute('role', 'dialog');
  panel.innerHTML = '<div class="mt-card"><h2 id="mt-title">Profile</h2><div id="mt-body"></div><button id="mt-close" class="mt-btn primary" type="button">Close</button></div>';
  document.body.appendChild(panel);

  function pauseGame() { try { if (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); } catch (e) { /* noop */ } }
  function resumeGame() { try { if (typeof paused !== 'undefined' && paused && typeof togglePause === 'function') togglePause(); } catch (e) { /* noop */ } }
  function open() { pauseGame(); panel.classList.remove('hidden'); renderProfile(); }
  panel.querySelector('#mt-close').addEventListener('click', function () { panel.classList.add('hidden'); resumeGame(); });

  function starsHtml(n) { return '\u2605'.repeat(n) + '\u2606'.repeat(3 - n); }

  function renderProfile() {
    document.getElementById('mt-title').textContent = 'Profile';
    var html = '<p class="mt-note">Best <b>' + (meta.best || 0) + '</b> &middot; Daily best <b>' + (meta.dailyBest || 0) + '</b></p>';
    ACH.forEach(function (a) {
      var got = !!meta.ach[a.id];
      html += '<div class="mt-ach' + (got ? ' got' : '') + '"><span class="mt-mark">' + (got ? '\u2713' : '\u25cb') + '</span><span><b>' + a.name + '</b><br /><span class="mt-desc">' + a.desc + '</span></span></div>';
    });
    html += '<button class="mt-btn" id="mt-daily" type="button">Play today\u2019s daily challenge</button>';
    html += '<button class="mt-btn" id="mt-share" type="button">Copy my daily score</button>';
    document.getElementById('mt-body').innerHTML = html;
    var daily = document.getElementById('mt-daily');
    if (daily) daily.addEventListener('click', startDaily);
    var share = document.getElementById('mt-share');
    if (share) share.addEventListener('click', function () {
      var text = CFG.title + ' daily ' + new Date().toDateString() + ': ' + (meta.dailyBest || 0) + ' pts.';
      try { navigator.clipboard.writeText(text); share.textContent = 'Copied!'; } catch (e) { share.textContent = text; }
    });
  }

  function renderLevels() {
    document.getElementById('mt-title').textContent = 'Levels';
    var LV = window.__LEVELS || [];
    var html = '<p class="mt-note">Clear a level with 2+ stars to unlock the next.</p>';
    LV.forEach(function (name, i) {
      var stars = (meta.stars && meta.stars[i]) || 0;
      var unlocked = i === 0 || (((meta.stars && meta.stars[i - 1]) || 0) >= 2);
      html += '<button class="mt-btn" data-level="' + i + '"' + (unlocked ? '' : ' disabled') + '>' + name + ' &nbsp; <span style="color:#ffd166">' + starsHtml(stars) + '</span></button>';
    });
    if (window.__startEndless) html += '<button class="mt-btn primary" id="mt-endless" type="button">Endless mode \u221e</button>';
    document.getElementById('mt-body').innerHTML = html;
    document.getElementById('mt-body').querySelectorAll('[data-level]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = Number(btn.dataset.level);
        panel.classList.add('hidden'); resumeGame();
        if (window.__startEndless) window.__metaEndless = false;
        if (window.__startLevel) window.__startLevel(i);
      });
    });
    var end = document.getElementById('mt-endless');
    if (end) end.addEventListener('click', function () { panel.classList.add('hidden'); resumeGame(); window.__startEndless(); });
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var todayKey = function () { var d = new Date(); return '' + d.getFullYear() + (d.getMonth() + 1) + d.getDate(); };

  function startDaily() {
    var seed = Number(todayKey());
    meta.dailyDate = todayKey(); unlock('daily'); save();
    try { Math.random = mulberry32(seed >>> 0); } catch (e) { /* noop */ }
    panel.classList.add('hidden'); resumeGame();
    try { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r', bubbles: true })); } catch (e) { /* noop */ }
    var ob = document.getElementById('overlay-btn');
    if (ob && !ob.disabled) { try { ob.click(); } catch (e) { /* noop */ } }
  }

  if (tools) {
    if (window.__LEVELS && window.__startLevel) tools.appendChild(makeBtn('Levels', function () { pauseGame(); panel.classList.remove('hidden'); renderLevels(); }));
    tools.appendChild(makeBtn('Profile', open));
    tools.appendChild(makeBtn('Daily', open));
  }

  window.__metaComplete = function (i, stars) {
    if (!meta.stars) meta.stars = {};
    meta.stars[i] = Math.max(meta.stars[i] || 0, stars);
    save();
  };

  var lastMode = null;
  setInterval(function () {
    var st = gameState();
    if (!st) return;
    var s = readScore();
    if (s > (meta.best || 0)) { meta.best = s; save(); }
    if (st.mode === 'won') unlock('first');
    if (s >= CFG.a) unlock('a');
    if (s >= CFG.b) unlock('b');
    lastMode = st.mode;
  }, 600);
})();
