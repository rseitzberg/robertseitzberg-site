/* robertseitzberg.com — theme switch, outside temperature, set point and cursor.
   No libraries, no tracking. The outside temperature asks GeoJS, the National Weather Service and Open-Meteo. */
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
     Location from the visitor's IP address (GeoJS). In the US the temperature is the
     National Weather Service's latest reading from the nearest station, the same one
     weather.gov shows. Outside the US, or if that fails, Open-Meteo's estimate.
     All free, no keys. A reading is kept for 10 minutes during a visit, and the
     nearest stations are remembered for a week. If everything fails, it shows
     Houston at a typical temperature for the month. */
  var OUT_KEY = 'rs-outside', STN_KEY = 'rs-stations';
  var WX = /[?&]wx\b/.test(location.search), wxLog = []; // add ?wx to a URL to see where the reading came from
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
  function wxPanel(d) {
    var box = document.createElement('div'), when = d.at ? new Date(d.at) : null;
    box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99;padding:10px 12px;border-radius:8px;' +
      'background:#111;color:#eee;font:12px/1.45 ui-monospace,Menlo,monospace;white-space:pre-wrap';
    box.textContent = 'Shown: ' + Math.round(d.temp) + '°F' + (typeof d.c === 'number' ? ' (' + d.c + '°C)' : '') +
      '\nSource: ' + (d.src || 'typical for the month (all lookups failed)') +
      (when ? '\nReading taken: ' + when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '') +
      (wxLog.length ? '\n' + wxLog.join('\n') : '');
    document.body.appendChild(box);
  }
  function showOutside(d) {
    if (WX) wxPanel(d);
    outTemp = d.temp;
    setText('[data-out-temp]', String(Math.round(d.temp)));
    setText('[data-out-city]', d.city);
    root.classList.add('has-out');
    fitCity();
    hvac();
  }
  function getJSON(url, ms) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 4000) : 0;
    return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }
  function keep(d) {
    d.t = Date.now();
    try { sessionStorage.setItem(OUT_KEY, JSON.stringify(d)); } catch (e) {}
    return d;
  }
  // National Weather Service: nearest observation stations for a point, closest first.
  function stations(lat, lon) {
    var at = +lat.toFixed(4) + ',' + +lon.toFixed(4);
    try {
      var s = JSON.parse(localStorage.getItem(STN_KEY) || 'null');
      if (s && s.at === at && Date.now() - s.t < 7 * 864e5 && s.ids && s.ids.length) return Promise.resolve(s.ids);
    } catch (e) {}
    return getJSON('https://api.weather.gov/points/' + at, 6000).then(function (pt) {
      var url = pt && pt.properties && pt.properties.observationStations;
      if (!url) throw new Error('no stations');
      return getJSON(url, 6000);
    }).then(function (list) {
      var ids = (list && list.features || []).slice(0, 3).map(function (f) {
        return f && f.properties && f.properties.stationIdentifier;
      }).filter(Boolean);
      if (!ids.length) throw new Error('no stations');
      try { localStorage.setItem(STN_KEY, JSON.stringify({ at: at, ids: ids, t: Date.now() })); } catch (e) {}
      return ids;
    });
  }
  // Latest reading from the closest station that has a recent one (within 3 hours).
  function reading(ids, i) {
    if (i >= ids.length) return Promise.reject(new Error('no reading'));
    return getJSON('https://api.weather.gov/stations/' + encodeURIComponent(ids[i]) + '/observations/latest', 6000)
      .then(function (o) {
        var pr = o && o.properties, c = pr && pr.temperature && pr.temperature.value;
        var age = pr ? Date.now() - Date.parse(pr.timestamp) : NaN;
        if (typeof c !== 'number' || !(age < 3 * 36e5)) throw new Error(typeof c !== 'number' ? 'no temperature' : 'reading too old');
        return { temp: c * 9 / 5 + 32, src: 'National Weather Service · ' + ids[i], at: pr.timestamp, c: c }; // the NWS reports °C
      })
      .catch(function (e) { wxLog.push(ids[i] + ': ' + e.message); return reading(ids, i + 1); });
  }
  function nws(lat, lon, city) {
    return stations(lat, lon)
      .then(function (ids) { return reading(ids, 0); })
      .then(function (r) { return keep({ city: city, temp: r.temp, src: r.src, at: r.at, c: r.c }); });
  }
  function meteo(lat, lon, city) {
    return getJSON('https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(2) + '&longitude=' + lon.toFixed(2) +
                   '&current=temperature_2m&temperature_unit=fahrenheit').then(function (w) {
      var temp = w && w.current && w.current.temperature_2m;
      if (typeof temp !== 'number') throw new Error('no temperature');
      return keep({ city: city, temp: temp, src: 'Open-Meteo estimate' });
    });
  }
  function weather(lat, lon, city, us) {
    return (us ? nws(lat, lon, city) : Promise.reject(new Error('not US')))
      .catch(function (e) { wxLog.push('NWS: ' + e.message); return meteo(lat, lon, city); });
  }
  if (document.querySelector('[data-out-temp]')) {
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(OUT_KEY) || 'null'); } catch (e) {}
    if (!WX && cached && typeof cached.temp === 'number' && Date.now() - cached.t < 10 * 60000) {
      showOutside(cached);
    } else if (!window.fetch || !window.Promise) {
      showOutside(houston());
    } else {
      getJSON('https://get.geojs.io/v1/ip/geo.json')
        .then(function (g) {
          var lat = parseFloat(g.latitude), lon = parseFloat(g.longitude);
          if (!isFinite(lat) || !isFinite(lon)) throw new Error('no location');
          var us = /^(US|PR|GU|VI|AS|MP)$/.test(g.country_code || '');
          wxLog.push('Location: ' + (g.city || '?') + ', ' + (g.country_code || '?') + ' (' + lat.toFixed(3) + ', ' + lon.toFixed(3) + ')');
          return weather(lat, lon, g.city || g.region || g.country || 'Outside', us);
        })
        .catch(function (e) { wxLog.push('Location lookup failed: ' + e.message); return weather(29.76, -95.37, 'Houston', true); })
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
