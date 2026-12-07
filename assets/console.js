/* Shark Score: instructor console (your iPhone). */
(function () {
  'use strict';
  var S = window.Shark, esc = S.esc, nb = S.nb, icon = S.icon;
  var KEY = 'sharkconsole.v1';
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var app = document.getElementById('app');
  var C = load() || {};
  var data = null, PH = {}, photosFor = null, busy = false, sheet = null, sigs = {}, noteFor = null, noteDirty = false, noteTimer = null, fails = 0;

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { } }
  function P(n) { return data.pitches[n - 1]; }
  function photo(n) { return PH[n] || BLANK; }
  function shark(u) { for (var i = 0; i < data.sharks.length; i++) if (data.sharks[i].u === u) return data.sharks[i]; return null; }
  function ideaBlock(p) { return '<div class="idea wrap2">' + esc(p.idea) + '</div>' + (p.desc ? '<div class="desc">' + esc(p.desc) + '</div>' : ''); }
  function ideaLine(p) { return '<div class="idea">' + esc(p.idea) + (p.desc ? ' <span class="d">· ' + esc(p.desc) + '</span>' : '') + '</div>'; }
  var head = '<div class="band"><img src="assets/wordmark.png" alt="Hawaiʻi Pacific University"><div class="rule"></div></div>' +
    '<div class="bar navy"><span class="fin">' + icon('fin') + '</span><span class="title">Pitch Night: Instructor Console</span></div>';

  /* ---------- passcode ---------- */
  function renderLogin(msg) {
    app.innerHTML = head + '<div class="wrap"><h1 style="margin-top:4px">Console sign-in</h1>' +
      '<form id="f"><div class="field"><label for="p">Passcode</label><input id="p" type="password" autocomplete="current-password"></div>' +
      '<div class="err">' + esc(msg || '') + '</div><button class="btn" type="submit" style="margin-top:6px">Open console</button></form></div>';
    document.getElementById('f').onsubmit = function (e) {
      e.preventDefault();
      var p = document.getElementById('p').value;
      S.post({ a: 'verify', p: p }).then(function (r) {
        if (r.ok) { C.p = p; save(); start(); }
        else renderLogin(r.error === 'locked_out' ? 'Too many tries. Wait 10 minutes.' : r.error === 'not_configured' ? 'Set INSTRUCTOR_PASSCODE in Script properties first.' : 'Wrong passcode.');
      }).catch(function () { renderLogin("Couldn't reach the server."); });
    };
  }

  /* ---------- layout ---------- */
  function shell() {
    sigs = {}; noteFor = null;
    app.innerHTML = head + '<div id="net"></div><div class="wrap"><div id="card"></div>' +
      '<div class="clab"><span id="notelab" style="font-weight:700;color:var(--slate);font-size:13.5px"></span><span>Only you see these</span></div>' +
      '<textarea class="cnote" id="note" placeholder="Type notes during the pitch…"></textarea>' +
      '<div class="clab" id="gridlab"></div><div class="grid" id="grid"></div>' +
      '<div class="sect">Lineup</div><div id="lineup"></div><div id="more"></div></div><div id="sheet"></div>';
    var ta = document.getElementById('note');
    ta.addEventListener('input', function () {
      noteDirty = true;
      clearTimeout(noteTimer);
      var n = noteFor, text = ta.value;
      C.notes = C.notes || {}; C.notes[n] = text; save();
      noteTimer = setTimeout(function () { sendNote(n, text); }, 900);
    });
    ta.addEventListener('blur', function () { if (noteDirty) { clearTimeout(noteTimer); sendNote(noteFor, ta.value); } });
  }
  function sendNote(n, text) {
    if (!n) return;
    S.post({ a: 'note', p: C.p, n: n, text: text }).then(function (r) {
      if (r.ok) { noteDirty = false; if (data) data.notes[n] = text; }
    }).catch(function () { /* kept on this phone; retried on the next keystroke or blur */ });
  }
  function put(id, html) {
    if (sigs[id] === html) return;
    sigs[id] = html;
    var el = document.getElementById(id); if (el) el.innerHTML = html;
  }

  function render() {
    if (!data) return;
    var s = data.st, live = s.live, next = s.next;
    put('net', fails >= 2 ? '<div class="netbar">' + icon('wifi') + 'Reconnecting…</div>' : '');

    /* presenter card */
    var card;
    if (live) {
      var lp = P(live), np = next ? P(next) : null;
      card = '<div class="cstate"><div class="k">Now pitching · ' + live + ' of ' + data.pitches.length + '</div>' +
        '<div class="who2"><img src="' + photo(live) + '" alt=""><div class="t"><div class="n">' + esc(lp.first) + '</div>' + ideaBlock(lp) + '</div>' +
        '<div class="clock" id="clock"></div></div>' +
        '<button class="bigbtn stop" data-act="stop"' + (busy ? ' disabled' : '') + '>' + icon('stop') + 'Stop</button>' +
        '<div class="cmini"><button data-act="restart">' + icon('undo') + 'Restart timer</button>' +
        (np ? '<span class="upn">Up next: <img src="' + photo(next) + '" alt=""><b>' + esc(np.first) + '</b></span>' : '<span class="upn">Last pitch</span>') + '</div></div>';
    } else if (next) {
      var xp = P(next);
      card = '<div class="cstate"><div class="k">Up next · ' + next + ' of ' + data.pitches.length + '</div>' +
        '<div class="who2"><img src="' + photo(next) + '" alt=""><div class="t"><div class="n">' + esc(xp.first) + '</div>' + ideaBlock(xp) + '</div>' +
        '<div class="clock" style="opacity:.55">5:00</div></div>' +
        '<button class="bigbtn start" data-act="start" data-n="' + next + '"' + (busy ? ' disabled' : '') + '>' + icon('play') + 'Start</button>' +
        '<div class="cmini"><span style="color:var(--light)">Tap at ' + esc(xp.first) + '’s first word</span><button class="u" data-act="change">Change presenter</button></div></div>';
    } else {
      card = '<div class="cstate"><div class="k">All pitches done</div><div class="who2"><div class="t"><div class="n">That’s a wrap.</div>' +
        '<div class="idea">' + (s.topOpen ? 'Top 5 is open on everyone’s phone.' : 'Top 5 isn’t open yet.') + '</div></div></div>' +
        (s.topOpen ? '' : '<button class="bigbtn start" data-act="opentop">' + icon('trophy') + 'Open Top 5 now</button>') + '</div>';
    }
    put('card', card);
    tick();

    /* notes follow the current pitch, then the one that just ended, until the next Start */
    var target = live || data.lastOpen || next;
    var ta = document.getElementById('note');
    if (target !== noteFor) {
      noteFor = target; noteDirty = false;
      ta.value = (C.notes && C.notes[target] != null) ? C.notes[target] : (data.notes[target] || '');
    }
    put('notelab', target ? 'Your notes on ' + esc(P(target).first) : 'Your notes');
    ta.disabled = !target;

    /* class list */
    var mode = s.topOpen ? 'ballot' : (data.lastOpen ? 'scored' : 'signed');
    var lab = mode === 'ballot' ? 'Top 5 submitted' : mode === 'scored' ? 'Scored ' + esc(P(data.lastOpen).first) : 'Signed in';
    put('gridlab', lab + '<span>Tap a name to see their scores</span>');
    var chips = data.sharks.filter(function (k) {
      if (s.absent.indexOf(k.n) >= 0) return false;
      if (mode === 'scored' && k.n === data.lastOpen) return false;
      return true;
    }).map(function (k) {
      var yes = mode === 'ballot' ? k.ballot : mode === 'scored' ? k.scored.indexOf(data.lastOpen) >= 0 : k.signedIn;
      var flag = (k.flags && k.flags.length) || k.deviceFlag;
      return '<button class="chip' + (yes ? ' yes' : '') + (!k.signedIn ? ' out' : '') + '" data-act="rater" data-u="' + esc(k.u) + '">' +
        '<span class="pic"><img src="' + photo(k.n) + '" alt="">' + (yes ? '<span class="ck">' + icon('check') + '</span>' : '') + '</span><span class="nm">' + esc(k.first) + '</span>' +
        (flag ? '<span class="fl">' + icon('flag') + '</span>' : '') + '</button>';
    }).join('');
    put('grid', chips);

    /* lineup */
    var rows = data.pitches.map(function (p) {
      var n = p.n, cls = 'crow', r = '';
      if (live === n) { cls += ' cur'; r = '<span class="pill live">Now</span>'; }
      else if (p.absent) { cls += ' abs'; r = '<span class="pill abs">Absent</span>'; }
      else if (p.stoppedAt) {
        r = '<span class="d">' + S.mmssUp(p.stoppedAt - p.startedAt) + '</span>' +
          (p.count ? '<span class="avg">' + p.avg.toFixed(1) + '<small>/35</small></span>' : '<span class="avg"><small>no scores</small></span>');
      }
      if (next === n && live !== n) r = '<span class="pill next">Up next</span>' + r;
      return '<button class="' + cls + '" data-act="row" data-n="' + n + '"><span class="num">' + n + '</span><img src="' + photo(n) + '" alt="">' +
        '<div class="t"><div class="n">' + esc(p.first) + '</div>' + ideaLine(p) + '</div><div class="r">' + r + '</div></button>';
    }).join('');
    put('lineup', rows);
    put('more', '<div class="morebtns"><button class="btn ghost" data-act="links">Timer and student links</button>' +
      (s.topOpen || !s.started.length ? '' : '<button class="btn ghost" data-act="opentop">Open Top 5 now</button>') +
      '<button class="btn ghost" data-act="reset" style="color:var(--red);border-color:#E7B7BF">Reset all test data</button></div>');
    renderSheet();
  }

  function tick() {
    var el = document.getElementById('clock');
    if (!el || !data || !data.st.live) return;
    var left = S.PITCH_MS - (S.now() - data.st.liveAt);
    el.textContent = left > 0 ? S.mmss(left) : 'TIME';
    el.className = 'clock' + (left <= 0 ? ' over' : '');
  }
  setInterval(tick, 250);

  /* ---------- sheets ---------- */
  function renderSheet() {
    var h = '';
    if (sheet) {
      var body = '';
      if (sheet.type === 'row') {
        var p = P(sheet.n), s = data.st, isLive = s.live === p.n;
        body = '<h3>' + p.n + '. ' + esc(p.first + ' ' + p.last) + '</h3><div class="q" style="font-style:normal">' + esc(p.idea) + ' · ' + esc(p.desc) + '</div><div class="btnrow">' +
          (!isLive && !p.absent && s.next !== p.n ? '<button class="btn" data-act="setnext" data-n="' + p.n + '">' + (p.startedAt ? 'Make up next (pitch again)' : 'Make up next') + '</button>' : '') +
          (!isLive ? (p.absent ? '<button class="btn ghost" data-act="absent" data-n="' + p.n + '" data-v="0">Not absent</button>'
            : (!p.startedAt ? '<button class="btn ghost" data-act="absent" data-n="' + p.n + '" data-v="1">Mark absent</button>' : '')) : '') +
          '<button class="btn ghost" data-act="close">Close</button></div>';
      } else if (sheet.type === 'change') {
        var opts = data.pitches.filter(function (p) { return !p.startedAt && !p.absent && p.n !== data.st.next; });
        body = '<h3>Who’s up next?</h3><p style="margin-top:6px">Pick who pitches next. Mark someone absent from the lineup below.</p>' +
          opts.map(function (p) {
            return '<button class="crow" data-act="setnext" data-n="' + p.n + '"><span class="num">' + p.n + '</span><img src="' + photo(p.n) + '" alt=""><div class="t"><div class="n">' + esc(p.first) + '</div>' + ideaLine(p) + '</div></button>';
          }).join('') + '<div style="height:12px"></div><button class="btn ghost" data-act="close">Cancel</button>';
      } else if (sheet.type === 'rater') {
        var r = sheet.r, k = shark(sheet.u);
        if (!r) body = '<h3>' + esc(k ? k.first : '') + '</h3><p>Loading…</p>';
        else {
          var rows = r.scores.map(function (x) {
            return '<tr><td>' + x.n + '. ' + esc(x.first) + '</td>' + x.s.map(function (v) { return '<td>' + v + '</td>'; }).join('') + '<td class="tot">' + x.total + '</td><td>' + (x.secs === '' ? '' : x.secs + 's') + '</td></tr>';
          }).join('');
          body = '<h3>' + esc(r.first + ' ' + r.last) + '</h3>' +
            (k && !k.signedIn ? '<p style="margin:6px 0 0">Not signed in.</p>' : '') +
            (k && k.deviceFlag ? '<div class="flagbox">Signed in on more than one device, or shared a device. See the SignIns tab.</div>' : '') +
            (r.flags.length ? '<div class="flagbox">' + r.flags.map(esc).join('<br>') + '</div>' : '') +
            (r.scores.length ? '<table class="rtab"><tr><th>Pitch</th><th>In</th><th>Ef</th><th>Pl</th><th>Ri</th><th>Va</th><th>Total</th><th>Saved</th></tr>' + rows + '</table>' +
              '<p style="font-size:12.5px;color:var(--muted)">“Saved” is seconds after scoring opened.</p>' : '<p style="margin-top:8px">No scores yet.</p>') +
            (r.ballot ? '<div class="sub">Top 5</div><p>' + r.ballot.map(function (n, i) { return (i + 1) + '. ' + esc(P(n).first); }).join(' · ') + '</p>' : '') +
            '<button class="btn ghost" data-act="close">Close</button>';
        }
      } else if (sheet.type === 'links') {
        var base = location.href.replace(/console\.html.*$/, '');
        var tl = base + 'timer.html#k=' + data.timerKey;
        body = '<h3>Links</h3><div class="sub">Speaker timer (your iPad)</div><div class="linkbox">' + esc(tl) + '</div>' +
          '<button class="btn" data-act="copy" data-v="' + esc(tl) + '">Copy timer link</button>' +
          '<div class="sub">Students</div><div class="linkbox">' + esc(base) + '</div><button class="btn ghost" data-act="copy" data-v="' + esc(base) + '">Copy student link</button>' +
          '<div style="height:10px"></div><button class="btn ghost" data-act="close">Close</button>';
      } else if (sheet.type === 'reset') {
        body = '<h3>Reset all test data?</h3><p style="margin-top:6px">' + nb('This clears every score, top 5, sign-in, note, and timer record, and puts the lineup back to its defaults. Do this after your dry run, before class.') + '</p>' +
          '<div class="field" style="margin-top:0"><label for="rc">Type RESET to confirm</label><input id="rc" autocapitalize="characters"></div>' +
          '<div class="btnrow" style="margin-top:14px"><button class="btn" style="background:var(--red)" data-act="doreset">Reset everything</button><button class="btn ghost" data-act="close">Cancel</button></div>';
      }
      h = '<div class="shade" data-act="shade"><div class="sheet" role="dialog"><div class="grab"></div>' + body + '</div></div>';
    }
    var el = document.getElementById('sheet');
    if (el && el.getAttribute('data-sig') !== h) { el.setAttribute('data-sig', h); el.innerHTML = h; }
  }

  /* ---------- actions ---------- */
  function act(body, done) {
    busy = true; render();
    body.p = C.p; body.t0 = S.now();
    S.post(body).then(function (r) {
      busy = false;
      if (r.ok && r.pitches) { data = r; }
      else if (!r.ok) S.toast(r.error === 'already_live' ? 'Stop the current pitch first.' : 'That didn’t work: ' + (r.error || 'error'));
      if (done) done(r);
      render();
    }).catch(function () { busy = false; render(); S.toast('No connection. Try again.'); });
  }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t || !data) return;
    var a = t.getAttribute('data-act'), n = Number(t.getAttribute('data-n'));
    if (a === 'shade') { if (e.target === t) { sheet = null; renderSheet(); } return; }
    switch (a) {
      case 'start': act({ a: 'start', n: n }); break;
      case 'stop': act({ a: 'stop' }); break;
      case 'restart': act({ a: 'restart' }); break;
      case 'opentop': act({ a: 'opentop' }); break;
      case 'change': sheet = { type: 'change' }; renderSheet(); break;
      case 'row': sheet = { type: 'row', n: n }; renderSheet(); break;
      case 'setnext': sheet = null; act({ a: 'setnext', n: n }); break;
      case 'absent': sheet = null; act({ a: 'absent', n: n, v: t.getAttribute('data-v') === '1' }); break;
      case 'links': sheet = { type: 'links' }; renderSheet(); break;
      case 'copy':
        var v = t.getAttribute('data-v');
        (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { S.toast('Copied'); }, function () { S.toast('Press and hold the link to copy it'); });
        break;
      case 'reset': sheet = { type: 'reset' }; renderSheet(); break;
      case 'doreset':
        var c = (document.getElementById('rc') || {}).value || '';
        if (c.trim().toUpperCase() !== 'RESET') { S.toast('Type RESET to confirm'); break; }
        sheet = null; C.notes = {}; save();
        act({ a: 'reset', confirm: 'RESET' }, function (r) { if (r.ok) { S.toast('All test data cleared'); noteFor = null; poll(); } });
        break;
      case 'rater':
        var u = t.getAttribute('data-u');
        sheet = { type: 'rater', u: u, r: null }; renderSheet();
        S.post({ a: 'rater', p: C.p, u: u }).then(function (r) { if (sheet && sheet.u === u && r.ok) { sheet.r = r; renderSheet(); } });
        break;
      case 'close': sheet = null; renderSheet(); break;
    }
  });

  /* ---------- polling ---------- */
  var inflight = false;
  function poll() {
    if (inflight || busy || document.hidden || !C.p) return;
    inflight = true;
    S.post({ a: 'cpoll', p: C.p }, 10000).then(function (r) {
      inflight = false;
      if (!r.ok) { if (r.error === 'bad_passcode') { C.p = null; save(); renderLogin('Passcode changed. Sign in again.'); } return; }
      fails = 0; data = r;
      if (photosFor !== r.k) { photosFor = r.k; S.loadPhotos(r.k).then(function (m) { PH = m; sigs = {}; render(); }).catch(function () { }); }
      if (!document.getElementById('card')) shell();
      render();
    }).catch(function () { inflight = false; fails++; render(); });
  }
  function start() { shell(); poll(); }
  setInterval(poll, 2500);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });

  if (C.p) start(); else renderLogin();
})();
