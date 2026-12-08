/* Shared helpers for Shark Score (student app, instructor console, and timer). */
(function () {
  'use strict';
  var API = window.SHARK_API;
  var IC = window.ICONS || {};
  var offset = 0, bestRtt = Infinity, bestAt = 0; // server clock minus this device's clock, from the quickest recent round trip

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Keeps the last two words together so a line never ends with one word alone.
  function nb(s) { return esc(s).replace(/ (\S+)$/, '&nbsp;$1'); }
  function icon(k, cls) { return (IC[k] || '').replace('<svg', '<svg class="' + (cls || '') + '"'); }

  // Times the whole request (including reading the reply) and actually cancels it on timeout.
  function call(url, opts, ms) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t0 = Date.now();
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
    if (ctl) opts.signal = ctl.signal;
    var p = fetch(url, opts).then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(timer);
      var rtt = Date.now() - t0;
      if (j && j.now) {
        // A fresher sample replaces an older one after 60 s; otherwise keep the quickest round trip.
        if (rtt <= bestRtt || Date.now() - bestAt > 60000) { bestRtt = rtt; bestAt = Date.now(); offset = j.now - (t0 + rtt / 2); }
      }
      return j;
    });
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, ms + 50); })]);
  }
  function now() { return Date.now() + offset; }

  function get(params, ms) {
    var q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return call(API + '?' + q, { cache: 'no-store', redirect: 'follow' }, ms || 12000);
  }
  function post(body, ms) {
    // text/plain keeps this a "simple" request, which Apps Script web apps accept cross-origin.
    return call(API, {
      method: 'POST', redirect: 'follow', cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }, ms || 20000);
  }

  function b64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  // Headshots are published only as an encrypted file; the key comes from the server after sign-in.
  function loadPhotos(keyB64) {
    var file;
    return fetch('data/photos.enc.json?v=1', { cache: 'force-cache' }).then(function (r) { return r.json(); })
      .then(function (f) { file = f; return crypto.subtle.importKey('raw', b64(keyB64), 'AES-GCM', false, ['decrypt']); })
      .then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(file.iv) }, k, b64(file.ct)); })
      .then(function (buf) { return JSON.parse(new TextDecoder().decode(buf)); });
  }

  function mmss(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function mmssUp(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function uuid() {
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
  }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600);
  }
  var NUM = ['zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen'];

  window.Shark = { esc: esc, nb: nb, icon: icon, get: get, post: post, now: now, loadPhotos: loadPhotos, mmss: mmss, mmssUp: mmssUp, uuid: uuid, toast: toast, NUM: NUM, PITCH_MS: 5 * 60 * 1000 };
})();
