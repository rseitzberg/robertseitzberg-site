/* Picks light or dark before the page paints.
   Default: light between Houston's sunrise and sunset, dark otherwise,
   compared against the visitor's own clock. A choice made with the
   Light/Dark switch wins for the rest of the visit. */
(function () {
  function sunMode(now) {
    now = now || new Date();
    try {
      var r = Math.PI / 180, y = now.getFullYear(), mo = now.getMonth(), da = now.getDate();
      var midnightUTC = Date.UTC(y, mo, da);
      var n = Math.round((midnightUTC - Date.UTC(y, 0, 0)) / 864e5);
      var g = 2 * Math.PI / 365 * (n - 1);
      var eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
      var de = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
      var lat = 29.76 * r, lng = -95.37; // Houston
      var ha = Math.acos(Math.cos(90.833 * r) / (Math.cos(lat) * Math.cos(de)) - Math.tan(lat) * Math.tan(de)) / r;
      var riseUTC = 720 - 4 * (lng + ha) - eq;   // minutes after UTC midnight
      var setUTC = 720 - 4 * (lng - ha) - eq;
      var fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
      var clock = function (minUTC) {
        var h = 0, m = 0;
        fmt.formatToParts(new Date(midnightUTC + minUTC * 6e4)).forEach(function (p) {
          if (p.type === 'hour') h = +p.value % 24;
          if (p.type === 'minute') m = +p.value;
        });
        return h * 60 + m;
      };
      var cur = now.getHours() * 60 + now.getMinutes();
      return (cur >= clock(riseUTC) && cur < clock(setUTC)) ? 'light' : 'dark';
    } catch (e) {
      var hr = now.getHours();
      return (hr >= 7 && hr < 19) ? 'light' : 'dark';
    }
  }
  window.rsSunMode = sunMode;

  var chosen = null;
  try { chosen = sessionStorage.getItem('rs-theme'); } catch (e) {}
  var mode = (chosen === 'light' || chosen === 'dark') ? chosen : sunMode();
  document.documentElement.setAttribute('data-theme', mode);
})();
