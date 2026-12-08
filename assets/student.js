/* Shark Score: the students' (Sharks') phone app. */
(function () {
  'use strict';
  var S = window.Shark, esc = S.esc, nb = S.nb, icon = S.icon;
  var KEY = 'sharkscore.v1';
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var CRIT = [
    { k: 'Innovation', q: 'Is it a fresh or meaningfully better approach?', ask: [
      'Do existing options already do the job?',
      'How much better or different is it than what people already do or use?',
      'Does the change fix something the usual options miss?'] },
    { k: 'Effectiveness', q: 'If implemented, would it actually improve health?', ask: [
      'Does the pitch show how using it would improve health?',
      'Do facts or past results back that up?',
      'Would the people who need it most actually use it and benefit?'] },
    { k: 'Plausibility', q: 'Would someone realistically implement it?', ask: [
      'Do the people named have a reason to run it?',
      'Is it doable today, or would it take a major breakthrough?',
      'Who would pay for it, why, and is that realistic?',
      'Can they get the staff, equipment, and legal approval to start?'] },
    { k: 'Risks & Tradeoffs', q: 'Are the downsides acceptable?', note: 'A high score means the downsides are small or well handled.', ask: [
      'Could it hurt people, expose private info, or leave people out?',
      'If it alerts or tests, how often would it be wrong?',
      'Are there serious risks the pitch leaves unaddressed?',
      'Do the benefits outweigh the tradeoffs and unintended consequences?'] },
    { k: 'Value', q: 'Is the potential benefit worth the investment?', ask: [
      'How common and serious is the problem it targets?',
      'Is the gain worth the money, time, and work?',
      'Could a cheaper or simpler option help as much?'] }
  ];

  var app = document.getElementById('app');
  var D = load() || {};
  if (!D.dev) { D.dev = S.uuid().slice(0, 12); save(); }
  ['sel', 'saved', 'outbox', 'hearts', 'notes', 'noteOpen'].forEach(function (k) { D[k] = D[k] || {}; });
  D.picks = D.picks || [null, null, null, null, null];
  Object.keys(D.outbox).forEach(function (n) { delete D.outbox[n].busy; });
  delete D.ballotBusy;

  var PH = {};               // pitch number -> photo (decrypted after sign-in)
  var inflight = {};         // pitch number -> true while a save is on its way (memory only, never stored)
  var ballotInflight = false;
  var view = { name: 'boot' };
  var sheet = null;          // open bottom sheet: {type, ...}
  var fails = 0, polling = false, lastSig = '', lastLineupAt = 0, resumed = true;

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* private browsing: memory only */ } }

  /* ---------- derived ---------- */
  function st() { return D.st || { started: [], opened: [], absent: [], live: null, next: null, topOpen: false }; }
  function P(n) { for (var i = 0; i < (D.lineup || []).length; i++) if (D.lineup[i].n === n) return D.lineup[i]; return { n: n, first: '', idea: '', desc: '' }; }
  function total() { return (D.lineup || []).length || 18; }
  function photo(n) { return PH[n] || BLANK; }
  function myN() { return D.me && D.me.n; }
  function isAbsent(n) { return st().absent.indexOf(n) >= 0; }
  function isOpen(n) { return st().opened.indexOf(n) >= 0; }
  function started(n) { return st().started.indexOf(n) >= 0; }
  function scoreable(n) { return n !== myN() && !isAbsent(n) && isOpen(n); }
  function eligible() { return (D.lineup || []).filter(function (p) { return p.n !== myN() && !isAbsent(p.n) && started(p.n); }); }
  function pool() { return (D.lineup || []).filter(function (p) { return p.n !== myN() && !isAbsent(p.n); }); }
  function isSaved(n) { return !!D.saved[n] || !!D.outbox[n]; }
  function locked() { return !!D.ballotSent || !!D.ballotPending; }
  function sel(n) { return D.sel[n] || (D.outbox[n] && D.outbox[n].s) || D.saved[n] || [null, null, null, null, null]; }
  function sending(n) { return !!D.outbox[n]; }
  function complete(a) { return a.every(function (v) { return v >= 1 && v <= 7; }); }
  function avg(n) { var a = D.saved[n] || (D.outbox[n] && D.outbox[n].s); return a ? (a.reduce(function (x, y) { return x + y; }, 0) / 5) : null; }
  function ideaBlock(p) {
    return '<div class="idea wrap2">' + esc(p.idea) + '</div>' + (p.desc ? '<div class="desc">' + esc(p.desc) + '</div>' : '');
  }
  function ideaLine(p, showDesc) {
    var d = showDesc && p.desc ? ' <span class="d">· ' + esc(p.desc) + '</span>' : '';
    return '<div class="idea">' + esc(p.idea) + d + '</div>';
  }

  /* ---------- chrome ---------- */
  function band() { return '<div class="band"><img src="assets/wordmark.png" alt="Hawaiʻi Pacific University"><div class="rule"></div></div>'; }
  function bar(back) {
    var right = D.me && D.confirmed ? '<div class="right">' + esc(D.me.first) + (D.me.n ? '<img src="' + photo(D.me.n) + '" alt="">' : '') + '</div>' : '';
    var left = back
      ? '<button class="backbtn" data-act="home">' + icon('back') + 'All pitches</button>'
      : '<span class="fin">' + icon('fin') + '</span><span class="title">Shark Score</span>';
    return band() + '<div class="bar">' + left + right + '</div>' + (fails >= 2 ? '<div class="netbar">' + icon('wifi') + 'Reconnecting… your scores are safe on this phone.</div>' : '');
  }
  function foot() { return '<div class="foot"><img src="assets/wordmark.png" alt=""></div>'; }
  function paint(html) { app.innerHTML = html + sheetHTML(); bindSheet(); }

  function go(name, n) {
    view = { name: name, n: n };
    lastSig = '';
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    var v = view.name;
    if (v === 'signin') return renderSignin();
    if (v === 'confirm') return renderConfirm();
    if (v === 'closed') return renderClosed();
    if (v === 'home') return renderHome();
    if (v === 'listen') return renderListen();
    if (v === 'score') return renderScore();
    if (v === 'upnext') return renderUpNext();
    if (v === 'top5') return renderTop5();
    if (v === 'done') return renderDone();
    app.innerHTML = '';
  }

  /* ---------- sign in ---------- */
  function renderSignin(errMsg, val) {
    paint(band() + '<div class="bar"><span class="fin">' + icon('fin') + '</span><span class="title">Shark Score</span></div>' +
      '<div class="wrap"><div class="eyebrow">PH3020 · Shark Tank pitch night</div>' +
      '<h1>Welcome Shark!</h1>' +
      '<p class="lead">Score each pitch right after it ends.</p><p class="lead">Rank your top 5 ideas at the end.</p>' +
      '<form id="f" autocomplete="off"><div class="field"><label for="u">Your HPU username</label>' +
      '<input id="u" name="u" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="e.g., jdschafer" value="' + esc(val || '') + '"></div>' +
      '<div class="err">' + esc(errMsg || '') + '</div>' +
      '<button class="btn" id="go" type="submit" style="margin-top:6px">Continue</button></form>' +
      privacy() + '</div>' + foot());
    document.getElementById('f').onsubmit = function (e) {
      e.preventDefault();
      var u = document.getElementById('u').value.trim();
      if (!u) return;
      // The placeholder shows the instructor's username as an example; it only signs in from the test link (…/?test).
      if (u.toLowerCase().replace(/@.*$/, '') === 'jdschafer' && !/[?&]test\b/.test(location.search)) {
        return renderSignin("That's just the example. Enter your own HPU username.", u);
      }
      var btn = document.getElementById('go'); btn.disabled = true; btn.textContent = 'Checking…';
      S.post({ a: 'signin', u: u, dev: D.dev }).then(function (r) {
        if (r.ok) return signedIn(r);
        if (r.error === 'closed') return go('closed');
        renderSignin(r.error === 'unknown_user' ? "We couldn't find that username. Use the one you sign in to Blackboard with." : 'Something went wrong. Try again.', u);
      }).catch(function () { renderSignin("Couldn't reach the server. Check your Wi-Fi and try again.", u); });
    };
  }
  function privacy() {
    return '<div class="privacy"><div class="ph">' + icon('lock') + 'Your scores are confidential</div>' +
      '<div><b>Your instructor sees:</b> ' + nb('your scores and top 5 picks') + '</div>' +
      '<div><b>Other students see:</b> ' + nb('only the top 5 chosen by the class') + '</div>' +
      '<div><b>Only you see:</b> ' + nb('your favorites and notes') + '</div></div>';
  }

  function signedIn(r) {
    if (D.owner !== r.me.u) resetLocal();   // this phone's saved work belongs to one account only
    D.owner = r.me.u;
    D.u = r.me.u; D.t = r.t; D.k = r.k; D.me = r.me; D.lineup = r.lineup; D.st = r.st; D.confirmed = false;
    if (D.epoch && D.epoch !== r.st.epoch) resetLocal();
    D.epoch = r.st.epoch;
    mergeMine(r.mine);
    save();
    PH = {};
    loadPhotos().then(function () { if (view.name === 'confirm') renderConfirm(); });
    go('confirm');
  }

  // A different phone (or a cleared browser) gets its saved scores and ballot back from the server.
  function mergeMine(m) {
    if (!m) return;
    Object.keys(m.scores || {}).forEach(function (n) { D.saved[n] = m.scores[n]; });
    if (m.ballot) { D.picks = m.ballot; D.ballotSent = true; D.ballotPending = false; }
  }
  function resetLocal() {
    D.sel = {}; D.saved = {}; D.outbox = {}; D.hearts = {}; D.notes = {}; D.noteOpen = {};
    D.picks = [null, null, null, null, null]; D.ballotSent = false; D.ballotPending = false; D.upShown = null;
  }

  function loadPhotos() {
    if (!D.k) return Promise.resolve();
    return S.loadPhotos(D.k).then(function (m) {
      PH = m; lastSig = '';
      if (view.name === 'confirm') {   // swap the photo in place so nothing being typed is lost
        var img = document.querySelector('.who img'); if (img && D.me && D.me.n) img.src = photo(D.me.n);
      } else if (!sheet) render();
    }).catch(function () { /* photos are optional */ });
  }

  /* ---------- confirm ---------- */
  function renderConfirm() {
    var me = D.me, p = me.n ? P(me.n) : null, edit = me.n && !me.locked;
    var pic = me.n ? '<img src="' + photo(me.n) + '" alt="">' : '<div class="ph0"></div>';
    paint(band() + '<div class="bar"><span class="fin">' + icon('fin') + '</span><span class="title">Shark Score</span></div>' +
      '<div class="wrap"><div class="eyebrow">Check that this is you</div>' +
      '<div class="who">' + pic + '<div class="nm">' + esc(me.first + ' ' + me.last) + '</div>' +
      (me.n ? '<div class="meta">Pitch ' + me.n + ' of ' + total() + '</div>' : '<div class="meta">Test account</div>') + '</div>' +
      (edit ? '<div class="field"><label for="idea">Your idea’s name</label><input id="idea" maxlength="32" value="' + esc(p.idea) + '">' +
        '<div class="help">Everyone sees this in the lineup.</div></div>' +
        '<div class="field"><label for="desc">Short description</label><input id="desc" maxlength="32" value="' + esc(p.desc) + '">' +
        '<div class="help">A few words. Everyone sees it once your pitch starts.</div></div>' : '') +
      '<div class="err" id="cerr"></div>' +
      '<div class="stack"><button class="btn" id="yes">Yes, that’s me</button><button class="btn ghost" id="no">No, go back</button></div></div>' + foot());
    document.getElementById('no').onclick = function () { D.u = D.t = D.k = null; D.me = null; save(); PH = {}; go('signin'); };
    document.getElementById('yes').onclick = function () {
      var btn = this;
      var finish = function () { D.confirmed = true; save(); go('home'); poll(); };
      if (!edit) return finish();
      var idea = document.getElementById('idea').value.trim(), desc = document.getElementById('desc').value.trim();
      if (!idea || !desc) { document.getElementById('cerr').textContent = 'Fill in both boxes.'; return; }
      btn.disabled = true; btn.textContent = 'Saving…';
      var failed = function () {
        btn.disabled = false; btn.textContent = 'Try again';
        document.getElementById('cerr').innerHTML = 'Couldn’t save your changes. Try again, or <a href="#" id="skip">continue without them</a>.';
        document.getElementById('skip').onclick = function (e) { e.preventDefault(); finish(); };
      };
      S.post({ a: 'confirm', u: D.u, t: D.t, idea: idea, desc: desc }).then(function (r) {
        if (r.ok) { if (r.lineup) { D.lineup = r.lineup; D.st = r.st; } return finish(); }
        if (r.error === 'pitch_started') return finish();
        if (r.error === 'auth') return signOut();
        failed();
      }).catch(failed);
    };
  }

  /* ---------- home ---------- */
  function latestUnscored() {
    var o = st().opened.slice().reverse();
    for (var i = 0; i < o.length; i++) if (scoreable(o[i]) && !isSaved(o[i]) && !locked()) return o[i];
    return null;
  }

  function renderHome() {
    var s = st(), me = myN(), card = '';
    if (s.live) {
      var lp = P(s.live);
      card = '<button class="now" data-act="listen" data-n="' + s.live + '"><img src="' + photo(s.live) + '" alt=""><div class="t"><div class="k">Now pitching</div>' +
        '<div class="n">' + esc(lp.first) + '</div><div class="i">' + esc(lp.idea) + '</div></div>' +
        (s.live === me ? '<div class="wait">You’re on.<br>Good luck!</div>' : '<div class="wait">Scoring opens<br>when it ends</div>') + '</button>';
    } else {
      var u = latestUnscored();
      if (u) {
        var up = P(u);
        card = '<button class="now" data-act="score" data-n="' + u + '"><img src="' + photo(u) + '" alt=""><div class="t"><div class="k">Score now</div>' +
          '<div class="n">' + esc(up.first) + '</div><div class="i">' + esc(up.idea) + '</div></div><div class="go">Score' + icon('chev') + '</div></button>';
      }
    }
    var rows = (D.lineup || []).map(function (p) {
      var n = p.n, cls = 'row', right = '', act = '';
      if (n === me) { cls += ' mine'; right = '<span class="tag">Your pitch</span>'; }
      else if (isAbsent(n)) { cls += ' dim'; right = '<span class="tag">Absent</span>'; }
      else if (s.live === n) { cls += ' live'; right = '<span class="tag live">Now</span>'; act = 'listen'; }
      else if (isOpen(n)) {
        act = 'score';
        right = sending(n) ? '<span class="tag">Sending…</span>'
          : isSaved(n) ? '<span class="ok">' + icon('check') + '</span>' : (locked() ? '' : '<span class="todo">Score' + icon('chev') + '</span>');
      }
      var heart = D.hearts[n] ? icon('heart', 'hrt') : '';
      return '<button class="' + cls + '"' + (act ? ' data-act="' + act + '" data-n="' + n + '"' : ' tabindex="-1"') + '>' +
        '<span class="num">' + n + '</span><img src="' + photo(n) + '" alt=""><div class="t"><div class="n">' + esc(p.first) + '</div>' +
        ideaLine(p, started(n) || n === me) + '</div><div class="st">' + heart + right + '</div></button>';
    }).join('');
    var pl = pool(), done = pl.filter(function (p) { return isSaved(p.n); }).length;
    var tb;
    if (D.ballotSent) tb = '<button class="btn done" data-act="done">' + icon('check') + 'Your top 5 is in</button>';
    else if (D.ballotPending) tb = '<button class="btn done" data-act="done">Sending your top 5…</button>';
    else if (s.topOpen) tb = '<button class="btn gold" data-act="top5">' + icon('trophy') + 'Choose your top 5</button>';
    else tb = '<button class="btn locked" tabindex="-1">' + icon('lock') + 'Top 5 opens after the last pitch</button>';
    paint(bar() + '<div class="wrap">' + card + '<div class="rows">' + rows + '</div>' +
      '<div class="sticky"><div class="count">' + done + ' of ' + pl.length + ' pitches scored</div>' + tb + '</div></div>');
  }

  /* ---------- while someone pitches ---------- */
  function pcard(n, showHeart) {
    var p = P(n);
    var heart = showHeart ? '<button class="heartbtn' + (D.hearts[n] ? ' on' : '') + '" data-act="heart" data-n="' + n + '">' +
      icon(D.hearts[n] ? 'heart' : 'hearto') + 'Favorite</button>' : '';
    return '<div class="pc"><img src="' + photo(n) + '" alt=""><div class="t"><div class="k">Pitch ' + n + ' of ' + total() + '</div>' +
      '<div class="n">' + esc(p.first) + '</div>' + ideaBlock(p) + '</div>' + heart + '</div>';
  }

  function renderListen() {
    var n = view.n, p = P(n), mine = n === myN();
    paint(bar(true) + '<div class="wrap">' + pcard(n, !mine) + '<div class="listen"><div class="pulse">' + icon('mic') + '</div>' +
      (mine ? '<h2>You’re on, ' + esc(p.first) + '!</h2><p>Good luck!</p>'
        : '<h2>' + esc(p.first) + ' is pitching</h2><p>' + nb('Give them your full attention. Scoring opens as soon as the pitch ends.') + '</p>') +
      '</div></div>');
  }

  /* ---------- scoring ---------- */
  function renderScore() {
    var n = view.n, a = sel(n), ro = locked();
    var crits = CRIT.map(function (c, i) {
      var btns = [1, 2, 3, 4, 5, 6, 7].map(function (v) {
        return '<button class="' + (a[i] === v ? 'sel' : '') + '" data-act="pick" data-i="' + i + '" data-v="' + v + '" aria-pressed="' + (a[i] === v) + '" aria-label="' + esc(c.k) + ' ' + v + '">' + v + '</button>';
      }).join('');
      return '<div class="crit"><button class="lab" data-act="info" data-i="' + i + '">' + esc(c.k) + icon('info') + '</button>' +
        '<div class="nums' + (ro ? ' ro' : '') + '">' + btns + '</div></div>';
    }).join('');
    var note = D.notes[n] || '', open = D.noteOpen[n] || note;
    var noteHTML = open
      ? '<div class="sticky-note"><div class="h">' + icon('note') + 'Note to self</div>' +
        '<textarea id="note" placeholder="Anything you want to remember about this pitch">' + esc(note) + '</textarea>' +
        '<div class="cap">' + icon('lock') + 'Only you can see this.</div></div>'
      : '<button class="notelink" data-act="note">' + icon('note') + 'Note to self <span>(optional)</span></button>';
    var btn;
    if (ro) btn = '<div class="lockline">' + icon('lock') + 'Your top 5 is in, so your scores are locked.</div>';
    else {
      var dirty = !D.saved[n] || D.saved[n].join() !== a.join();
      if (!complete(a)) btn = '<button class="btn" disabled>Score all five to save (' + a.filter(function (v) { return v; }).length + ' of 5)</button>';
      else if (!dirty) btn = '<button class="btn done" data-act="home">' + icon('check') + 'Saved</button>';
      else btn = '<button class="btn" data-act="save">' + (D.saved[n] ? 'Save changes' : 'Save scores') + '</button>';
      btn = '<div class="savebar">' + btn + '<div class="savenote">' + (D.outbox[n] ? 'Saved on this phone. Sending when connected…' : '') + '</div></div>';
    }
    paint(bar(true) + '<div class="wrap">' + pcard(n, true) +
      '<div class="legend"><span><b>1–2</b> weak</span><span><b>3–5</b> mixed</span><span><b>6–7</b> strong</span></div>' +
      crits + noteHTML + btn + '</div>');
    var ta = document.getElementById('note');
    if (ta) ta.oninput = function () { D.notes[n] = ta.value; save(); };
  }

  function saveScore(n) {
    var a = sel(n).slice();
    if (!complete(a)) return;
    D.outbox[n] = { s: a, id: S.uuid(), rev: Date.now() };
    delete D.sel[n];
    save();
    flushOutbox();
    afterSave(n);
  }

  function afterSave(n) {
    var s = st();
    if (s.topOpen && !locked() && s.opened.every(function (x) { return !scoreable(x) || isSaved(x); })) return go('top5');
    var me = myN();
    if (me && s.next === me && !s.live && !started(me) && D.upShown !== n) { D.upShown = n; save(); return go('upnext'); }
    go('home');
  }

  function flushOutbox() {
    Object.keys(D.outbox).forEach(function (n) {
      var job = D.outbox[n];
      if (inflight[n]) return;
      inflight[n] = true;
      S.post({ a: 'score', u: D.u, t: D.t, n: Number(n), s: job.s, id: job.id, rev: job.rev }).then(function (r) {
        inflight[n] = false;
        if (r.ok) {
          if (D.outbox[n] === job) { D.saved[n] = job.s; delete D.outbox[n]; } else flushOutbox();
          if (!Object.keys(D.outbox).length) setTimeout(sendBallot, 0);   // a waiting top 5 goes right after the last score
        }
        else if (r.error === 'auth') return signOut();
        else if (r.error === 'closed') return go('closed');
        else if (['locked', 'not_open', 'own_pitch', 'absent', 'bad_pitch', 'incomplete'].indexOf(r.error) >= 0) {
          delete D.outbox[n];
          S.toast(r.error === 'locked' ? 'Your scores are locked.' : 'That score couldn’t be saved.');
        }
        save(); softRender();
      }).catch(function () { inflight[n] = false; });
    });
  }

  /* ---------- up next ---------- */
  function renderUpNext() {
    paint('<div class="upnext"><div class="ic">' + icon('mic') + '</div><h1>You’re up ' + nb('next, ' + D.me.first + '!') + '</h1>' +
      '<p>' + nb('Head to the front and open your slides.') + '</p><p><b>Good luck!</b></p>' +
      '<button class="btn" data-act="home">Got it</button></div>');
  }

  /* ---------- top 5 ---------- */
  function renderTop5() {
    if (locked()) return go('done');
    var el = eligible(), count = el.length;
    var slots = D.picks.map(function (n, i) {
      if (!n) return '<button class="slot empty" data-act="pickslot" data-i="' + i + '"><span class="rk">' + (i + 1) + '</span><span class="ph">Choose a pitch</span></button>';
      var p = P(n);
      return '<div class="slot"><span class="rk">' + (i + 1) + '</span><img src="' + photo(n) + '" alt="">' +
        '<button class="t tbtn" data-act="pickslot" data-i="' + i + '"><div class="n">' + esc(p.first) + '</div>' + ideaBlock(p) + '<div class="chg">Change</div></button>' +
        '<div class="ctl"><button class="ar" data-act="up" data-i="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move up">' + icon('up') + '</button>' +
        '<button class="ar" data-act="down" data-i="' + i + '"' + (i === 4 ? ' disabled' : '') + ' aria-label="Move down">' + icon('down') + '</button></div></div>';
    }).join('');
    var full = D.picks.every(function (n) { return n; });
    paint(bar(true) + '<div class="wrap"><div class="eyebrow">After the last pitch</div><h1>Your top 5</h1>' +
      '<p class="lead" style="margin-bottom:16px">' + nb('Five spots. ' + (S.NUM[count] || count) + ' ideas. Which ones get your money?') + '</p>' + slots +
      '<div class="savebar">' + (full ? '<button class="btn gold" data-act="submit">Submit my top 5</button>' : '<button class="btn" disabled>Choose all five to submit</button>') +
      '<div class="savenote">You can submit only once. After that, your scores lock.</div></div></div>');
  }

  function pickRows(list, slot) {
    return list.map(function (p) {
      var n = p.n, a = avg(n), at = D.picks.indexOf(n);
      var right = a !== null ? '<b>' + a.toFixed(1) + '</b>your avg' : 'not scored';
      return '<button class="pick" data-act="choose" data-n="' + n + '" data-i="' + slot + '"><img src="' + photo(n) + '" alt=""><div class="t">' +
        '<div class="n">' + esc(p.first) + (D.hearts[n] ? icon('heart') : '') + (at >= 0 ? '<span class="inslot">#' + (at + 1) + '</span>' : '') + '</div>' +
        ideaLine(p, true) + (D.notes[n] ? '<div class="notesnip">“' + esc(D.notes[n]) + '”</div>' : '') + '</div><div class="sc">' + right + '</div></button>';
    }).join('');
  }

  function choose(slot, n) {
    var at = D.picks.indexOf(n);
    if (at >= 0 && at !== slot) D.picks[at] = D.picks[slot];
    D.picks[slot] = n;
    save();
  }

  function submitBallot() {
    D.ballotPending = true; save();
    go('done');
    sendBallot();
  }
  function sendBallot() {
    if (!D.ballotPending || ballotInflight) return;
    if (Object.keys(D.outbox).length) { flushOutbox(); return; }   // scores go first; the ballot locks them
    ballotInflight = true;
    S.post({ a: 'ballot', u: D.u, t: D.t, picks: D.picks }).then(function (r) {
      ballotInflight = false;
      if (r.ok) { D.ballotPending = false; D.ballotSent = true; if (r.picks) D.picks = r.picks; }
      else if (r.error === 'auth') return signOut();
      else if (r.error === 'closed') { save(); return go('closed'); }
      else if (r.error === 'not_open') { D.ballotPending = false; S.toast('Top 5 isn’t open right now. Wait for your instructor.'); save(); return go('home'); }
      else { D.ballotPending = false; S.toast('Something was off with your picks. Check them and try again.'); save(); return go('top5'); }
      save(); if (view.name === 'done') renderDone();
    }).catch(function () { ballotInflight = false; });
  }

  function renderDone() {
    var pending = D.ballotPending && !D.ballotSent;
    paint(band() + '<div class="bar"><span class="fin">' + icon('fin') + '</span><span class="title">Shark Score</span></div>' +
      '<div class="wrap"><div class="done"><div class="ck">' + icon(pending ? 'trophy' : 'check') + '</div>' +
      (pending ? '<h1>Sending your top 5…</h1><p>' + nb('Keep this page open for a moment.') + '</p>'
        : '<h1>Your top 5 is in.<br>Mahalo, Shark!</h1><p>' + nb('Your scores are saved and locked. The top five are announced on exam day.') + '</p>') +
      '</div></div>' + foot());
  }

  function renderClosed() {
    paint(band() + '<div class="bar"><span class="fin">' + icon('fin') + '</span><span class="title">Shark Score</span></div>' +
      '<div class="wrap"><div class="done"><div class="ck">' + icon('fin') + '</div><h1>Pitch night is over.</h1><p>' + nb('Scoring closed at 9:00 PM. Mahalo, Shark!') + '</p>' +
      (D.ballotPending && !D.ballotSent ? '<p style="margin-top:12px;color:var(--red);font-weight:600">' + nb('Your top 5 didn’t reach the server before closing. Please tell your instructor.') + '</p>' : '') +
      '</div></div>' + foot());
  }

  /* ---------- bottom sheets ---------- */
  function sheetHTML() {
    if (!sheet) return '';
    var body = '';
    if (sheet.type === 'info') {
      var c = CRIT[sheet.i];
      body = '<h3>' + esc(c.k) + '</h3><div class="q">' + nb(c.q) + '</div>' + (c.note ? '<div class="qnote">' + nb(c.note) + '</div>' : '') + '<div class="ask">Ask yourself</div><ul>' +
        c.ask.map(function (x) { return '<li>' + nb(x) + '</li>'; }).join('') + '</ul>' +
        '<div class="anchor2">Score the idea, not the speaker.</div>' +
        '<button class="btn" data-act="closesheet">Got it</button>';
    } else if (sheet.type === 'picker') {
      var el = eligible(), fav = el.filter(function (p) { return D.hearts[p.n]; }), rest = el.filter(function (p) { return !D.hearts[p.n]; });
      body = '<h3>Choose your #' + (sheet.i + 1) + '</h3>' +
        (fav.length ? '<div class="sub">Favorites</div>' + pickRows(fav, sheet.i) + '<div class="sub">All other pitches</div>' : '') +
        pickRows(rest, sheet.i) + '<div style="height:10px"></div><button class="btn ghost" data-act="closesheet">Cancel</button>';
    } else if (sheet.type === 'submit') {
      var miss = eligible().filter(function (p) { return !isSaved(p.n); }).length;
      body = (miss ? '<h3>You haven’t scored ' + miss + (miss === 1 ? ' pitch' : ' pitches') + '.</h3><p style="margin-top:8px">' + nb('Submit anyway? You can submit only once, and your scores lock after that.') + '</p>'
        : '<h3>Submit your top 5?</h3><p style="margin-top:8px">' + nb('You can submit only once. After that, your scores lock.') + '</p>') +
        '<div class="btnrow"><button class="btn gold" data-act="dosubmit">' + (miss ? 'Submit anyway' : 'Submit') + '</button><button class="btn ghost" data-act="closesheet">Go back</button></div>';
    }
    return '<div class="shade" data-act="shade"><div class="sheet" role="dialog"><div class="grab"></div>' + body + '</div></div>';
  }
  function bindSheet() { /* clicks are delegated below */ }
  function openSheet(s) { sheet = s; render(); }
  function closeSheet() { sheet = null; render(); }

  /* ---------- events ---------- */
  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act'), n = Number(t.getAttribute('data-n')), i = Number(t.getAttribute('data-i'));
    if (act === 'shade') { if (e.target === t) closeSheet(); return; }
    switch (act) {
      case 'home': sheet = null; go('home'); break;
      case 'listen': go('listen', n); break;
      case 'score': go('score', n); break;
      case 'top5': go('top5'); break;
      case 'done': go('done'); break;
      case 'heart': D.hearts[n] = !D.hearts[n]; if (!D.hearts[n]) delete D.hearts[n]; save(); render(); break;
      case 'pick':
        if (locked()) return;
        var a = sel(view.n).slice(); a[i] = Number(t.getAttribute('data-v')); D.sel[view.n] = a; save(); render(); break;
      case 'info': openSheet({ type: 'info', i: i }); break;
      case 'note': D.noteOpen[view.n] = 1; save(); render(); var ta = document.getElementById('note'); if (ta) ta.focus(); break;
      case 'save': saveScore(view.n); break;
      case 'pickslot': openSheet({ type: 'picker', i: i }); break;
      case 'choose': choose(i, n); sheet = null; render(); break;
      case 'up': if (i > 0) { var x = D.picks[i - 1]; D.picks[i - 1] = D.picks[i]; D.picks[i] = x; save(); render(); } break;
      case 'down': if (i < 4) { var y = D.picks[i + 1]; D.picks[i + 1] = D.picks[i]; D.picks[i] = y; save(); render(); } break;
      case 'submit': openSheet({ type: 'submit' }); break;
      case 'dosubmit': sheet = null; submitBallot(); break;
      case 'closesheet': closeSheet(); break;
    }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet) closeSheet(); });

  /* ---------- staying in sync ---------- */
  function signOut() { D.u = D.t = D.k = null; D.me = null; D.confirmed = false; save(); go('signin'); }

  // Re-render passive screens when something they show has changed; never interrupt typing or a sheet.
  function softRender() {
    if (sheet) return;
    if (['home', 'listen', 'done'].indexOf(view.name) < 0) return;
    var sig = JSON.stringify([view, D.st, D.lineup, D.saved, Object.keys(D.outbox), fails >= 2, D.ballotSent, D.ballotPending, Object.keys(PH).length]);
    if (sig === lastSig) return;
    lastSig = sig;
    var y = window.scrollY; render(); window.scrollTo(0, y);
  }

  function onState(ns) {
    var old = st();
    if (D.epoch && ns.epoch !== D.epoch) { resetLocal(); D.epoch = ns.epoch; }
    D.st = ns; save();
    var needLineup = ns.lv !== old.lv || ns.started.length !== (old.started || []).length || Date.now() - lastLineupAt > 60000;
    if (needLineup) refreshLineup();
    if (!D.confirmed) return;
    // Just opened or came back to the app: catch up to whatever is happening now.
    if (resumed) {
      resumed = false;
      if (ns.live && view.name === 'home') return go('listen', ns.live);
    }
    // A pitch just started: follow it.
    if (ns.live && ns.live !== old.live && (view.name === 'home' || view.name === 'listen')) return go('listen', ns.live);
    // A pitch just ended: open its scorecard.
    var fresh = ns.opened.filter(function (n) { return (old.opened || []).indexOf(n) < 0; });
    var target = fresh.filter(function (n) { return scoreable(n) && !isSaved(n) && !locked(); }).pop();
    if (target && (view.name === 'home' || view.name === 'listen')) return go('score', target);
    if (view.name === 'listen' && !ns.live && !target) return go('home');
    softRender();
  }

  function refreshLineup() {
    lastLineupAt = Date.now();
    return S.post({ a: 'lineup', u: D.u, t: D.t }).then(function (r) {
      if (r.ok) { D.lineup = r.lineup; save(); softRender(); }
      else if (r.error === 'auth') signOut();
      else if (r.error === 'closed') go('closed');
    }).catch(function () { lastLineupAt = 0; });
  }

  function poll() {
    if (polling || document.hidden || !D.u || !D.confirmed) return;
    polling = true;
    S.get({ a: 'state' }, 8000).then(function (r) {
      polling = false;
      var wasOff = fails >= 2; fails = 0;
      if (r.closed) { if (view.name !== 'closed' && !(D.ballotSent && view.name === 'done')) go('closed'); return; }
      if (r.ok) onState(r.st);
      flushOutbox(); sendBallot();
      if (wasOff) softRender();
    }).catch(function () { polling = false; fails++; if (fails === 2) softRender(); });
  }

  // Poll quickly on the lineup and listening screens, slower while scoring or ranking, with a little jitter
  // so 18 phones don't all hit the server at the same instant.
  (function loop() {
    poll();
    var fast = view.name === 'home' || view.name === 'listen';
    setTimeout(loop, (fast ? 3000 : 7000) + Math.floor(Math.random() * 800));
  })();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { resumed = true; poll(); } });
  window.addEventListener('online', poll);

  /* ---------- start ---------- */
  if (D.u && D.t && D.me) {
    if (D.confirmed) {
      go(locked() ? 'done' : 'home');
      loadPhotos();
      refreshLineup();
      poll();
    } else { go('confirm'); loadPhotos(); }
  } else go('signin');
})();
