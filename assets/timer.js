/* Shark Score: speaker timer (the iPad facing the presenter). No sign-in; the link carries a key. */
(function () {
  'use strict';
  var S = window.Shark, esc = S.esc;
  var el = document.getElementById('t');
  var key = (location.hash.match(/k=([^&]+)/) || location.search.match(/k=([^&]+)/) || [])[1] || '';
  var T = null, lastOk = 0, wake = null, armed = false, inflight = false, lastNow = 0;

  function enterFull() {
    var d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
    if (f && !document.fullscreenElement && !document.webkitFullscreenElement) { try { var r = f.call(d); if (r && r.catch) r.catch(function () { }); } catch (e) { } }
  }
  function keepAwake() {
    if (!('wakeLock' in navigator) || wake) return;
    navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () { });
  }

  function view(cls, html) {
    if (el.className !== cls) el.className = cls;
    if (el.getAttribute('data-h') !== html) { el.setAttribute('data-h', html); el.innerHTML = html; }
  }

  // If the Wi-Fi drops mid-pitch, the countdown keeps running from the last known start time.
  function draw() {
    if (!armed) return view('idle', '<div class="tap">Tap to begin</div>');
    if (!key) return view('idle', '<div class="tap">This timer link is missing its key.</div>');
    if (T && T.bad) return view('idle', '<div class="tap">This timer link isn’t valid.</div>');
    var offline = lastOk && Date.now() - lastOk > 8000 ? '<div class="off">Reconnecting…</div>' : '';
    if (!T) return view('idle', '<div class="tap2">Connecting…</div>');
    if (T.live) {
      var left = S.PITCH_MS - (S.now() - T.liveAt);
      if (left > 0) {
        var secs = Math.ceil(left / 1000), c = secs < 30 ? 'red' : secs < 60 ? 'yellow' : 'green';
        var pct = Math.max(0, Math.min(100, 100 * left / S.PITCH_MS));
        return view('run ' + c, '<div class="big">' + S.mmss(left) + '</div><div class="prog"><i style="width:' + pct.toFixed(2) + '%"></i></div>' + offline);
      }
      var phase = Math.floor(-left / 500) % 2;
      return view('time ' + (phase ? 'b' : 'a'), '<div class="big">TIME</div>' + offline);
    }
    if (T.allDone) return view('idle', '<div class="tap2">That’s a wrap. Mahalo!</div>' + offline);
    return view('idle', '<div class="nm">' + esc(T.nextName || '') + '</div><div class="five">5:00</div><div class="luck">Good luck!</div>' + offline);
  }

  function poll() {
    if (!key || !armed || inflight) return;   // one request at a time
    inflight = true;
    S.get({ a: 'timer', k: key }, 6000).then(function (r) {
      inflight = false;
      lastOk = Date.now();
      if (!r.ok) { T = { bad: true }; return; }
      if (r.now < lastNow) return;            // ignore a reply older than one already shown
      lastNow = r.now;
      T = r;
    }).catch(function () { inflight = false; });
  }

  document.addEventListener('click', function () {
    if (!armed) { armed = true; poll(); }
    enterFull(); keepAwake();   // a tap also brings back full screen after switching apps
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { wake = null; keepAwake(); poll(); } });

  setInterval(poll, 1500);
  setInterval(draw, 100);
  draw();
})();
