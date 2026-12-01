/* robertseitzberg.com — theme switch, outside temperature, set point and cursor.
   No libraries, no tracking. The outside temperature asks GeoJS and Open-Meteo. */
(function () {
  'use strict';
  var root = document.documentElement;

  /* ---- Light / dark mode ----
     theme.js picks the starting mode from sunrise/sunset.
     Using the switch overrides it for the rest of the visit. */
  var themeColor = document.querySelector('meta[name="theme-color"]');
  function setMode(mode, remember) {
    root.setAttribute('data-theme', mode);
    if (remember) {
      try { sessionStorage.setItem('rs-theme', mode); } catch (e) {}
    }
    if (themeColor) themeColor.setAttribute('content', mode === 'dark' ? '#0D0D0D' : '#F4F2EE');
    var buttons = document.querySelectorAll('[data-mode]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', String(buttons[i].getAttribute('data-mode') === mode));
    }
    var flips = document.querySelectorAll('[data-mode-flip]');
    for (var k = 0; k < flips.length; k++) {
      flips[k].setAttribute('aria-label', mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    }
  }
  setMode(root.getAttribute('data-theme') || 'light', false);

  // Follow sunrise/sunset live unless the visitor picked a mode this visit.
  setInterval(function () {
    var chosen = null;
    try { chosen = sessionStorage.getItem('rs-theme'); } catch (e) {}
    if (chosen || !window.rsSunMode) return;
    var auto = window.rsSunMode();
    if (auto !== root.getAttribute('data-theme')) setMode(auto, false);
  }, 60000);

  /* ---- Outside temperature where the visitor is ----
     City from the visitor's IP address (GeoJS), current temperature from Open-Meteo.
     Both are free and need no key. Cached for 20 minutes during a visit.
     If either lookup fails, it shows Houston at a typical temperature for the month. */
  var OUT_KEY = 'rs-outside';
  var HOUSTON_TYPICAL = [54, 58, 64, 70, 77, 82, 84, 85, 80, 71, 62, 55]; // Jan-Dec, °F
  function houston() { return { city: 'Houston', temp: HOUSTON_TYPICAL[new Date().getMonth()] }; }
  function setText(sel, v) {
    var els = document.querySelectorAll(sel);
    for (var i = 0; i < els.length; i++) els[i].textContent = v;
  }
  function wraps(g) {
    if (g.getAttribute('data-fit') === 'bar') {
      var brand = g.querySelector('.brand'), right = g.querySelector('.bar-right');
      if (!brand || !right) return false;
      return Math.abs(right.getBoundingClientRect().top - brand.getBoundingClientRect().top) > 4;
    }
    var k = g.children;
    return k.length > 1 && Math.abs(k[k.length - 1].getBoundingClientRect().top - k[0].getBoundingClientRect().top) > 4;
  }
  // When something would push onto another row, drop the city name first,
  // then the "Out" label, then (header only) the heat/cool icon.
  var LEVELS = { bar: ['no-city', 'no-label', 'hvac-tight'], row: ['no-city', 'no-label'] };
  function fitCity() {
    var groups = document.querySelectorAll('[data-fit]');
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i], levels = LEVELS[g.getAttribute('data-fit')] || [];
      g.classList.remove('no-city', 'no-label', 'hvac-tight');
      for (var k = 0; k < levels.length && wraps(g); k++) g.classList.add(levels[k]);
    }
  }
  var outTemp = null;
  function showOutside(d) {
    outTemp = d.temp;
    setText('[data-out-temp]', String(Math.round(d.temp)));
    setText('[data-out-city]', d.city);
    root.classList.add('has-out');
    fitCity();
    hvac();
  }
  function getJSON(url) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 4000) : 0;
    return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }
  function weather(lat, lon, city) {
    return getJSON('https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(2) + '&longitude=' + lon.toFixed(2) +
                   '&current=temperature_2m&temperature_unit=fahrenheit').then(function (w) {
      var temp = w && w.current && w.current.temperature_2m;
      if (typeof temp !== 'number') throw new Error('no temperature');
      var d = { city: city, temp: temp, t: Date.now() };
      try { sessionStorage.setItem(OUT_KEY, JSON.stringify(d)); } catch (e) {}
      return d;
    });
  }
  if (document.querySelector('[data-out-temp]')) {
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(OUT_KEY) || 'null'); } catch (e) {}
    if (cached && typeof cached.temp === 'number' && Date.now() - cached.t < 20 * 60000) {
      showOutside(cached);
    } else if (!window.fetch) {
      showOutside(houston());
    } else {
      getJSON('https://get.geojs.io/v1/ip/geo.json')
        .then(function (g) {
          var lat = parseFloat(g.latitude), lon = parseFloat(g.longitude);
          if (!isFinite(lat) || !isFinite(lon)) throw new Error('no location');
          return weather(lat, lon, g.city || g.region || g.country || 'Outside');
        })
        .catch(function () { return weather(29.76, -95.37, 'Houston'); })
        .then(showOutside, function () { showOutside(houston()); });
    }
  }
  window.addEventListener('resize', fitCity);
  fitCity();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitCity);

  /* ---- Heat / cool / idle: set point vs. outside temperature ---- */
  var hvacNow = '', lastMode = 'cool';
  var WORD = { heat: 'Heat', cool: 'Cool', idle: 'Idle' };
  var SAY = { heat: 'Heating', cool: 'Cooling', idle: 'Idle' };
  function setAttrAll(sel, name, v) {
    var els = document.querySelectorAll(sel);
    for (var i = 0; i < els.length; i++) els[i].setAttribute(name, v);
  }
  function hvac() {
    if (outTemp === null || typeof t !== 'number') return;
    var set = setDeg(), out = Math.round(outTemp);
    var mode = set > out ? 'heat' : set < out ? 'cool' : 'idle';
    if (mode === hvacNow) return;
    hvacNow = mode;
    if (mode !== 'idle') lastMode = mode;
    root.setAttribute('data-hvac', mode);
    root.setAttribute('data-hvac-icon', lastMode);
    var fan = mode === 'idle' ? 'Fan stopped' : 'Fan running';
    setAttrAll('[data-hvac-status]', 'aria-label', SAY[mode] + ', ' + fan.toLowerCase());
    setAttrAll('[data-hvac-fan]', 'aria-label', fan);
    setAttrAll('[data-hvac-mode]', 'aria-label', SAY[mode]);
    setText('[data-hvac-word]', WORD[mode]);
  }

  /* ---- Set point: 50°F (cool blue) to 90°F (warm orange) ---- */
  var MIN = 50, MAX = 90, SPAN = MAX - MIN;
  var COOL = [47, 107, 255];
  var WARM = [255, 90, 31];
  var t = (72 - MIN) / SPAN; // starts at 72°F
  function setDeg() { return Math.round(MIN + t * SPAN); }
  try {
    var saved = parseFloat(sessionStorage.getItem('rs-set-f')); // saved in °F
    if (!isNaN(saved)) t = (saved - MIN) / SPAN;
  } catch (e) {}

  var tempEls = document.querySelectorAll('[data-temp]');
  function applyTemp(v) {
    t = Math.min(1, Math.max(0, v));
    var c = [0, 1, 2].map(function (i) { return Math.round(COOL[i] + (WARM[i] - COOL[i]) * t); });
    root.style.setProperty('--temp', 'rgb(' + c.join(',') + ')');
    var deg = String(setDeg());
    for (var i = 0; i < tempEls.length; i++) tempEls[i].textContent = deg;
    hvac();
  }
  function saveTemp() {
    try { sessionStorage.setItem('rs-set-f', String(setDeg())); } catch (e) {}
  }
  applyTemp(t);
  window.addEventListener('pagehide', saveTemp);

  document.addEventListener('click', function (e) {
    var modeBtn = e.target.closest && e.target.closest('[data-mode]');
    if (modeBtn) { setMode(modeBtn.getAttribute('data-mode'), true); return; }
    var flip = e.target.closest && e.target.closest('[data-mode-flip]');
    if (flip) { setMode(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true); return; }
    var nudge = e.target.closest && e.target.closest('[data-nudge]');
    if (nudge) { applyTemp((setDeg() + parseFloat(nudge.getAttribute('data-nudge')) - MIN) / SPAN); saveTemp(); }
  });

  /* ---- Cursor: only for a real mouse ---- */
  if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.classList.add('has-cursor');
  var cursor = document.createElement('div');
  cursor.className = 'cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.appendChild(document.createElement('i'));
  document.body.appendChild(cursor);

  var x = -200, y = -200, cx = x, cy = y, seen = false;
  var HOT = 'a, button, [role="button"], label, summary';

  window.addEventListener('mousemove', function (e) {
    x = e.clientX; y = e.clientY;
    if (!seen) { seen = true; cx = x; cy = y; }
    cursor.classList.add('is-on');
    applyTemp(x / Math.max(1, window.innerWidth));
  });
  document.addEventListener('mouseout', function (e) {
    if (!e.relatedTarget) cursor.classList.remove('is-on');
  });
  document.addEventListener('mouseover', function (e) {
    // Embedded players (Vimeo) keep their own pointer; park the dot while inside one.
    if (e.target.tagName === 'IFRAME') { cursor.classList.remove('is-on'); return; }
    var hot = e.target.closest && e.target.closest(HOT);
    cursor.classList.toggle('is-big', !!hot);
  });
  window.addEventListener('blur', function () { cursor.classList.remove('is-on'); });

  (function frame() {
    var k = reduce ? 1 : 0.25;
    cx += (x - cx) * k;
    cy += (y - cy) * k;
    cursor.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0)';
    requestAnimationFrame(frame);
  })();
})();
