/* Shark Score: instructor console (your iPhone). */
(function () {
  'use strict';
  var S = window.Shark, esc = S.esc, nb = S.nb, icon = S.icon;
  var KEY = 'sharkconsole.v1';
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var app = document.getElementById('app');
  var C = load() || {};
  C.notes = C.notes || {};        // pitch -> latest text typed on this phone
  C.unsent = C.unsent || {};      // pitch -> true until the Sheet has that text
  var data = null, PH = {}, photosFor = null, busy = false, sheet = null, sigs = {}, noteFor = null, noteTimer = null, fails = 0;
  var lastRev = 0, actionSeq = 0, noteBusy = {};

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { } }
  function P(n) { return data.pitches[n - 1]; }
  function photo(n) { return PH[n] || BLANK; }
  function shark(u) { for (var i = 0; i < data.sharks.length; i++) if (data.sharks[i].u === u) return data.sharks[i]; return null; }
  function ideaLine(p) { return '<div class="idea">' + esc(p.idea) + (p.desc ? ' <span class="d">· ' + esc(p.desc) + '</span>' : '') + '</div>'; }
  function ideaBlock(p) { return '<div class="idea wrap2">' + esc(p.idea) + '</div>' + (p.desc ? '<div class="desc">' + esc(p.desc) + '</div>' : ''); }
  function elapsed() { return data && data.st.live ? S.now() - data.st.liveAt : 0; }
  function ballotsIn() { return data.sharks.filter(function (k) { return k.ballot; }).length; }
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
        else renderLogin(r.error === 'not_configured' ? 'Set INSTRUCTOR_PASSCODE in Script properties first.' : r.error === 'bad_passcode' ? 'Wrong passcode.' : 'Server problem: ' + (r.message || r.error));
      }).catch(function () { renderLogin("Couldn't reach the server."); });
    };
  }

  /* ---------- layout ---------- */
  function shell() {
    sigs = {}; noteFor = null;
    app.innerHTML = head + '<div id="net"></div><div class="wrap"><div id="card"></div>' +
      '<div class="clab"><span id="notelab" style="font-weight:700;color:var(--slate);font-size:13.5px"></span><span id="notestate">Only you see these</span></div>' +
      '<textarea class="cnote" id="note" placeholder="Type notes during the pitch…"></textarea>' +
      '<div class="clab" id="gridlab"></div><div class="grid" id="grid"></div>' +
      '<div class="sect">Lineup</div><div id="lineup"></div><div id="more"></div></div><div id="sheet"></div>';
    var ta = document.getElementById('note');
    ta.addEventListener('input', function () {
      var n = noteFor; if (!n) return;
      C.notes[n] = ta.value; C.unsent[n] = true; save(); noteState();
      clearTimeout(noteTimer);
      noteTimer = setTimeout(function () { sendNote(n); }, 900);
    });
    ta.addEventListener('blur', function () { clearTimeout(noteTimer); if (noteFor && C.unsent[noteFor]) sendNote(noteFor); });
  }
  // Each presenter's notes are queued on this phone and retried until the Sheet has the latest text.
  function sendNote(n) {
    if (!n || noteBusy[n] || !C.unsent[n]) return;
    var text = C.notes[n];
    noteBusy[n] = true; noteState();
    S.post({ a: 'note', p: C.p, n: n, text: text }).then(function (r) {
      noteBusy[n] = false;
      if (r.ok) { if (data) data.notes[n] = text; if (C.notes[n] === text) { delete C.unsent[n]; save(); } else sendNote(n); }
      noteState();
    }).catch(function () { noteBusy[n] = false; noteState(); });
  }
  function flushNotes() { Object.keys(C.unsent).forEach(function (n) { sendNote(Number(n)); }); }
  function noteState() {
    var el = document.getElementById('notestate'); if (!el) return;
    var n = noteFor;
    el.textContent = !n ? 'Only you see these' : noteBusy[n] ? 'Saving…' : C.unsent[n] ? 'On this phone · not saved yet' : (C.notes[n] || (data && data.notes[n]) ? 'Saved · only you see these' : 'Only you see these');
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
    var card, ls = data.lastStop, canUndo = ls && !live && S.now() - ls.at < 28000;   // the server allows 30 s
    if (live) {
      var lp = P(live), np = next ? P(next) : null;
      card = '<div class="cstate"><div class="k">Now pitching · ' + live + ' of ' + data.pitches.length + '</div>' +
        '<div class="who2"><img src="' + photo(live) + '" alt=""><div class="t"><div class="n">' + esc(lp.first) + '</div>' + ideaBlock(lp) + '</div>' +
        '<div class="clock" id="clock"></div></div>' +
        '<button class="bigbtn stop" data-act="stop" data-n="' + live + '"' + (busy ? ' disabled' : '') + '>' + icon('stop') + 'Stop</button>' +
        '<div class="cmini"><button data-act="restart" data-n="' + live + '" id="restartbtn">' + icon('undo') + 'Restart timer</button>' +
        (np ? '<span class="upn">Up next: <img src="' + photo(next) + '" alt=""><b>' + esc(np.first) + '</b></span>' : '<span class="upn">Last pitch</span>') + '</div></div>';
    } else if (next) {
      var xp = P(next);
      card = '<div class="cstate"><div class="k">Up next · ' + next + ' of ' + data.pitches.length + '</div>' +
        '<div class="who2"><img src="' + photo(next) + '" alt=""><div class="t"><div class="n">' + esc(xp.first) + '</div>' + ideaBlock(xp) + '</div>' +
        '<div class="clock" style="opacity:.55">5:00</div></div>' +
        '<button class="bigbtn start" data-act="start" data-n="' + next + '"' + (busy ? ' disabled' : '') + '>' + icon('play') + 'Start</button>' +
        '<div class="cmini">' + (canUndo ? '<button class="u" data-act="unstop" data-n="' + ls.n + '">' + icon('undo') + 'Undo Stop (' + esc(P(ls.n).first) + ')</button>'
          : '<span style="color:var(--light)">Tap at ' + esc(xp.first) + '’s first word</span>') +
        '<button class="u" data-act="change">Change presenter</button></div></div>';
    } else {
      card = '<div class="cstate"><div class="k">All pitches done</div><div class="who2"><div class="t"><div class="n">That’s a wrap.</div>' +
        '<div class="idea wrap2">' + (s.topOpen ? 'Top 5 is open on everyone’s phone.' : 'Top 5 isn’t open yet.') + '</div></div></div>' +
        (s.topOpen ? '' : '<button class="bigbtn start" data-act="opentop">' + icon('trophy') + 'Open Top 5 now</button>') +
        (canUndo ? '<div class="cmini"><button class="u" data-act="unstop" data-n="' + ls.n + '">' + icon('undo') + 'Undo Stop (' + esc(P(ls.n).first) + ')</button></div>' : '') + '</div>';
    }
    put('card', card);
    tick();

    /* notes follow the current pitch, then the one that just ended, until the next Start */
    var target = live || data.lastOpen || next;
    var ta = document.getElementById('note');
    if (target !== noteFor) {
      noteFor = target;
      ta.value = C.notes[target] != null ? C.notes[target] : (data.notes[target] || '');
    }
    put('notelab', target ? 'Your notes on ' + esc(P(target).first) : 'Your notes');
    ta.disabled = !target;
    noteState();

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
          (p.count ? '<span class="avg">' + p.avg.toFixed(1) + '<small>/35 · ' + p.count + '</small></span>' : '<span class="avg"><small>no scores</small></span>');
      }
      if (next === n && live !== n) r = '<span class="pill next">Up next</span>' + r;
      return '<button class="' + cls + '" data-act="row" data-n="' + n + '"><span class="num">' + n + '</span><img src="' + photo(n) + '" alt="">' +
        '<div class="t"><div class="n">' + esc(p.first) + '</div>' + ideaLine(p) + '</div><div class="r">' + r + '</div></button>';
    }).join('');
    put('lineup', rows);
    put('more', '<p style="font-size:12.5px;color:var(--muted);margin:6px 2px 0">Averages are out of 35, followed by how many Sharks have scored so far.</p>' +
      '<div class="morebtns"><button class="btn ghost" data-act="links">Timer and student links</button>' +
      (s.topOpen || !s.started.length || live ? '' : '<button class="btn ghost" data-act="opentop">Open Top 5 now</button>') +
      '<button class="btn ghost" data-act="reset" style="color:var(--red);border-color:#E7B7BF">Reset all test data</button>' +
      '<button class="btn ghost" data-act="signout">Sign out of console</button></div>');
    renderSheet();
  }

  function tick() {
    var el = document.getElementById('clock');
    if (!el || !data || !data.st.live) return;
    var left = S.PITCH_MS - elapsed();
    el.textContent = left > 0 ? S.mmss(left) : 'TIME';
    el.className = 'clock' + (left <= 0 ? ' over' : '');
    var rb = document.getElementById('restartbtn');
    if (rb) rb.style.visibility = left > 0 ? 'visible' : 'hidden';   // restart only fixes a mis-timed Start, before scoring opens
  }
  setInterval(function () { tick(); var u = document.querySelector("[data-act=unstop]"); if (u && data && data.lastStop && S.now() - data.lastStop.at >= 28000) { sigs.card = null; render(); } }, 250);

  /* ---------- sheets ---------- */
  function confirmBody(title, text, yesAct, yesLabel, extra) {
    return '<h3>' + title + '</h3><p style="margin-top:8px">' + nb(text) + '</p><div class="btnrow">' +
      '<button class="btn" data-act="' + yesAct + '"' + (extra || '') + '>' + yesLabel + '</button><button class="btn ghost" data-act="close">Cancel</button></div>';
  }
  function renderSheet() {
    var h = '';
    if (sheet && data) {
      var body = '', s = data.st;
      if (sheet.type === 'row') {
        var p = P(sheet.n), isLive = s.live === p.n;
        body = '<h3>' + p.n + '. ' + esc(p.first + ' ' + p.last) + '</h3><div class="q" style="font-style:normal">' + esc(p.idea) + ' · ' + esc(p.desc) + '</div><div class="btnrow">' +
          (!isLive && !p.absent && !p.startedAt && s.next !== p.n ? '<button class="btn" data-act="setnext" data-n="' + p.n + '">Make up next</button>' : '') +
          (!isLive && !p.startedAt ? (p.absent ? '<button class="btn ghost" data-act="unabsent" data-n="' + p.n + '">Not absent</button>'
            : '<button class="btn ghost" data-act="absent" data-n="' + p.n + '">Mark absent</button>') : '') +
          '<button class="btn ghost" data-act="close">Close</button></div>';
      } else if (sheet.type === 'change') {
        var opts = data.pitches.filter(function (p) { return !p.startedAt && !p.absent && p.n !== s.next; });
        var cur = s.next ? P(s.next) : null;
        body = '<h3>Who’s up next?</h3>' +
          (cur ? '<div class="btnrow" style="margin:10px 0 6px"><button class="btn ghost" data-act="absent" data-n="' + cur.n + '">Mark ' + esc(cur.first) + ' absent</button></div>' : '') +
          '<p style="margin-top:8px">Or pick someone else to go next:</p>' +
          opts.map(function (p) {
            return '<button class="crow" data-act="setnext" data-n="' + p.n + '"><span class="num">' + p.n + '</span><img src="' + photo(p.n) + '" alt=""><div class="t"><div class="n">' + esc(p.first) + '</div>' + ideaLine(p) + '</div></button>';
          }).join('') + '<div style="height:12px"></div><button class="btn ghost" data-act="close">Cancel</button>';
      } else if (sheet.type === 'earlystop') {
        body = confirmBody('Stop ' + esc(P(sheet.n).first) + '’s pitch at ' + S.mmssUp(elapsed()) + '?', 'This opens scoring on everyone’s phone.', 'dostop', 'Stop now', ' data-n="' + sheet.n + '"');
      } else if (sheet.type === 'restart') {
        body = confirmBody('Restart ' + esc(P(sheet.n).first) + '’s clock?', 'Use this only if you tapped Start too early. The timer goes back to 5:00.', 'dorestart', 'Restart at 5:00', ' data-n="' + sheet.n + '"');
      } else if (sheet.type === 'opentop') {
        var left = data.pitches.filter(function (p) { return !p.startedAt && !p.absent; }).map(function (p) { return p.first; });
        body = confirmBody('Open Top 5 now?', left.length ? 'These presenters haven’t pitched and won’t be on anyone’s ballot: ' + left.join(', ') + '.' : 'Every remaining pitch is done.', 'doopentop', 'Open Top 5');
      } else if (sheet.type === 'latestart') {
        body = confirmBody('Top 5 is already open', ballotsIn() + ' students have submitted a top 5 and can’t add ' + esc(P(sheet.n).first) + '. Continuing pauses Top 5 for everyone else until ' + esc(P(sheet.n).first) + '’s pitch ends.', sheet.go, 'Continue', ' data-n="' + sheet.n + '"');
      } else if (sheet.type === 'rater') {
        var r = sheet.r, k = shark(sheet.u);
        if (sheet.err) body = '<h3>' + esc(k ? k.first : '') + '</h3><p style="margin-top:8px">Couldn’t load their scores.</p><div class="btnrow"><button class="btn" data-act="rater" data-u="' + esc(sheet.u) + '">Try again</button><button class="btn ghost" data-act="close">Close</button></div>';
        else if (!r) body = '<h3>' + esc(k ? k.first : '') + '</h3><p>Loading…</p><button class="btn ghost" data-act="close">Close</button>';
        else {
          var rows = r.scores.map(function (x) {
            return '<tr><td>' + x.n + '. ' + esc(x.first) + '</td>' + x.s.map(function (v) { return '<td>' + v + '</td>'; }).join('') + '<td class="tot">' + x.total + '</td><td>' + (x.secs === '' ? '' : x.secs + 's') + '</td></tr>';
          }).join('');
          body = '<h3>' + esc(r.first + ' ' + r.last) + '</h3>' +
            (k && !k.signedIn ? '<p style="margin:6px 0 0">Not signed in.</p>' : '') +
            (k && k.deviceFlag ? '<div class="flagbox">Signed in on more than one device, or shared a device. See the SignIns tab.</div>' : '') +
            (r.flags.length ? '<div class="flagbox">' + r.flags.map(esc).join('<br>') + '</div>' : '') +
            (r.scores.length ? '<table class="rtab"><tr><th>Pitch</th><th>In</th><th>Ef</th><th>Pl</th><th>Ri</th><th>Va</th><th>Total</th><th>First save</th></tr>' + rows + '</table>' +
              '<p style="font-size:12.5px;color:var(--muted)">“First save” is seconds after scoring opened.</p>' : '<p style="margin-top:8px">No scores yet.</p>') +
            (r.ballot ? '<div class="sub">Top 5</div><p>' + r.ballot.map(function (n, i) { return (i + 1) + '. ' + esc(P(n).first); }).join(' · ') + '</p>' : '') +
            '<button class="btn ghost" data-act="close">Close</button>';
        }
      } else if (sheet.type === 'links') {
        var base = location.href.replace(/console\.html.*$/, '');
        var tl = base + 'timer.html?k=' + data.timerKey;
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
  function openSheet(x) { sheet = x; renderSheet(); }

  /* ---------- actions ---------- */
  var ERR = {
    already_live: 'Stop the current pitch first.', not_live: 'That pitch isn’t running anymore.', too_late: 'Too late to undo. Use Change presenter if needed.',
    scoring_open: 'Scoring has already opened, so the clock can’t restart.', bad_pitch: 'That presenter can’t be picked right now.'
  };
  function accept(r) {
    // Ignore any reply older than what's already on screen, so a slow poll can't bring back a stale button.
    if (r && r.st && data && r.st.epoch !== data.st.epoch) lastRev = 0;   // test data was reset
    if (!r || !r.st || (r.st.rev || 0) < lastRev) return false;
    lastRev = r.st.rev || 0;
    data = r;
    return true;
  }
  function act(body, done) {
    busy = true; actionSeq++; render();
    body.p = C.p; body.t0 = S.now();
    S.post(body).then(function (r) {
      busy = false;
      if (r.ok && r.pitches) accept(r);
      else if (!r.ok) { S.toast(ERR[r.error] || 'That didn’t work: ' + (r.message || r.error || 'error')); poll(true); }
      if (done) done(r);
      render();
    }).catch(function () { busy = false; render(); S.toast('No connection. Check the screen before trying again.'); poll(true); });
  }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t || !data) return;
    var a = t.getAttribute('data-act'), n = Number(t.getAttribute('data-n'));
    if (a === 'shade') { if (e.target === t) { sheet = null; renderSheet(); } return; }
    switch (a) {
      case 'start':
        if (data.st.topOpen) return openSheet({ type: 'latestart', n: n, go: 'dostart' });
        act({ a: 'start', n: n }); break;
      case 'dostart': sheet = null; act({ a: 'start', n: n }); break;
      case 'stop':
        if (elapsed() < 120000) return openSheet({ type: 'earlystop', n: n });   // a Stop in the first two minutes is probably a mis-tap
        act({ a: 'stop', n: n }); break;
      case 'dostop': sheet = null; act({ a: 'stop', n: n }); break;
      case 'unstop': act({ a: 'unstop', n: n }); break;
      case 'restart': openSheet({ type: 'restart', n: n }); break;
      case 'dorestart': sheet = null; act({ a: 'restart', n: n }); break;
      case 'opentop': openSheet({ type: 'opentop' }); break;
      case 'doopentop': sheet = null; act({ a: 'opentop' }); break;
      case 'change': openSheet({ type: 'change' }); break;
      case 'row': openSheet({ type: 'row', n: n }); break;
      case 'setnext': sheet = null; act({ a: 'setnext', n: n }); break;
      case 'absent': sheet = null; act({ a: 'absent', n: n, v: true }); break;
      case 'unabsent':
        if (data.st.topOpen) return openSheet({ type: 'latestart', n: n, go: 'dounabsent' });
        sheet = null; act({ a: 'absent', n: n, v: false }); break;
      case 'dounabsent': sheet = null; act({ a: 'absent', n: n, v: false }); break;
      case 'links': openSheet({ type: 'links' }); break;
      case 'copy':
        var v = t.getAttribute('data-v');
        (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { S.toast('Copied'); }, function () { S.toast('Press and hold the link to copy it'); });
        break;
      case 'reset': openSheet({ type: 'reset' }); break;
      case 'doreset':
        var c = (document.getElementById('rc') || {}).value || '';
        if (c.trim().toUpperCase() !== 'RESET') { S.toast('Type RESET to confirm'); break; }
        sheet = null;
        act({ a: 'reset', confirm: 'RESET' }, function (r) { if (r.ok) { C.notes = {}; C.unsent = {}; save(); lastRev = 0; S.toast('All test data cleared'); noteFor = null; poll(true); } });
        break;
      case 'signout': C.p = null; save(); renderLogin(); break;
      case 'rater':
        var u = t.getAttribute('data-u');
        openSheet({ type: 'rater', u: u, r: null });
        S.post({ a: 'rater', p: C.p, u: u }).then(function (r) {
          if (!sheet || sheet.u !== u) return;
          if (r.ok) sheet.r = r; else sheet.err = true;
          renderSheet();
        }).catch(function () { if (sheet && sheet.u === u) { sheet.err = true; renderSheet(); } });
        break;
      case 'close': sheet = null; renderSheet(); break;
    }
  });

  /* ---------- polling ---------- */
  var inflight = false;
  function poll(force) {
    if ((inflight && force !== true) || busy || document.hidden || !C.p) return;
    inflight = true;
    var seq = actionSeq;
    S.post({ a: 'cpoll', p: C.p }, 10000).then(function (r) {
      inflight = false;
      if (!r.ok) {
        if (r.error === 'bad_passcode') { C.p = null; save(); renderLogin('Passcode changed. Sign in again.'); }
        else { fails++; render(); }
        return;
      }
      fails = 0;
      if (seq !== actionSeq) { poll(true); return; }   // an action happened while this poll was out; fetch fresh instead
      accept(r);
      if (photosFor !== r.k) { photosFor = r.k; S.loadPhotos(r.k).then(function (m) { PH = m; sigs = {}; render(); }).catch(function () { }); }
      if (!document.getElementById('card')) shell();
      render();
      flushNotes();
    }).catch(function () { inflight = false; fails++; render(); });
  }
  function start() { lastRev = 0; shell(); poll(true); }
  setInterval(poll, 2500);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(true); });

  if (C.p) start(); else renderLogin();
})();
