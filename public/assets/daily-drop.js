(function () {
  var card = document.getElementById('dailyDropCard');
  var backdrop = document.getElementById('dailyDropBackdrop');
  if (!card || !backdrop) return;
  var state = null, timer = null, lastLoadAt = 0, loading = false;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function token() { return localStorage.getItem('se_token') || ''; }
  function api(path, opts) {
    opts = opts || {};
    return fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) { return r.json().then(function (d) { if (!r.ok || d.success === false) throw new Error(d.message || 'Something went wrong'); return d; }); });
  }
  function countdown(to) {
    var ms = new Date(to).getTime() - Date.now();
    if (ms <= 0) return 'Now';
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    return (h ? h + 'h ' : '') + String(m).padStart(2, '0') + 'm ' + String(sec).padStart(2, '0') + 's';
  }
  function timerAttrs(to, prefix) {
    return ' data-dd-timer="' + esc(to || '') + '" data-dd-prefix="' + esc(prefix || '') + '" aria-hidden="true"';
  }
  function tickTimers() {
    var nodes = document.querySelectorAll('[data-dd-timer]');
    var expired = false;
    nodes.forEach(function (node) {
      var to = node.getAttribute('data-dd-timer');
      if (!to) return;
      node.textContent = (node.getAttribute('data-dd-prefix') || '') + countdown(to);
      if (new Date(to).getTime() <= Date.now()) expired = true;
    });
    if (expired && state && !loading && Date.now() - lastLoadAt > 15000) load();
  }
  function name(u) { return u ? ((u.firstName || '') + ' ' + (u.lastName || '')).trim() : 'Your match'; }
  function renderCard() {
    if (!state) return;
    var status = state.match && state.match.status === 'REVEALED' ? 'Your match is ready'
      : state.match && state.match.status === 'ACCEPTED' ? '48-hour barter started'
      : state.entry ? 'You are in · ' + state.slotsLeft + ' slots left'
      : state.slotsLeft + ' of ' + state.slotsTotal + ' slots left';
    card.innerHTML =
      '<div class="dd-card-row"><div><div class="dd-k">DAILY MATCH DROP</div>' +
      '<h2>Your match drops<br>at 9 AM.</h2><p>Miss it, lose your slot.</p></div>' +
      '<div class="dd-clock"><small>NEXT DROP</small><b>09:00</b><span' + timerAttrs(state.nextDropAt) + '>' + esc(countdown(state.nextDropAt)) + '</span></div></div>' +
      '<div class="dd-pills"><span class="dd-pill hot">Streak ' + state.streak + (state.streak === 1 ? ' day' : ' days') + '</span>' +
      '<span class="dd-pill">' + esc(status) + '</span><span class="dd-pill">Accept in 2 hours</span><span class="dd-pill">Deliver in 48 hours</span></div>';
  }
  function matchHtml() {
    var m = state.match;
    if (!m) {
      if (state.todayEntry && state.todayEntry.status === 'QUEUED') {
        return '<div class="dd-panel"><span class="dd-k" style="color:#6C3FE8">TODAY\'S DROP</span><h3 style="margin-top:8px">No complementary match yet</h3>' +
          '<p class="dd-muted">Honest waiting state: nobody in today\'s Drop fits your Offer + Need yet. If someone joins with the right fit, your match will appear here. Normal barter still works below.</p></div>';
      }
      return '';
    }
    var other = m.other || {};
    var avatar = other.profilePhoto || ('https://api.dicebear.com/9.x/initials/svg?seed=' + encodeURIComponent(name(other)) + '&backgroundColor=f0eaff&textColor=6c3fe8&bold=true');
    var body = '<div class="dd-panel"><span class="dd-k" style="color:#128C4B">TODAY\'S MATCH</span>' +
      '<div class="dd-person"><a href="/profile.html?id=' + esc(other.id || '') + '" aria-label="View ' + esc(name(other)) + ' profile"><img src="' + esc(avatar) + '" alt="' + esc(name(other)) + '"></a><div><b>' + esc(name(other)) + (other.isPro ? ' · Pro' : '') + '</b>' +
      '<span>' + esc(other.city || 'Grit&Gigs member') + (other.kycVerified ? ' · KYC verified' : '') + '</span>' +
      '<a href="/profile.html?id=' + esc(other.id || '') + '" style="display:inline-block;margin-top:6px;color:#6C3FE8;font-weight:900;text-decoration:none">View profile</a></div></div>' +
      '<div class="dd-swap">You offer <b>' + esc(m.myOffer) + '</b> · You need <b>' + esc(m.myNeed) + '</b><br>' +
      esc(name(other)) + ' offers <b>' + esc(m.otherOffer) + '</b> · needs <b>' + esc(m.otherNeed) + '</b></div>';
    if (m.status === 'REVEALED') {
      body += m.acceptedByMe
        ? '<p class="dd-msg ok">You accepted. Waiting for your match to accept.</p>'
        : '<div class="dd-actions"><button class="dd-btn green" id="ddAccept" type="button">Accept match</button>' +
          '<button class="dd-btn ghost" id="ddPass" type="button">Pass</button></div>';
      body += '<div class="dd-expiry"><span' + timerAttrs(m.expiresAt, 'Slot expires in ') + '>Slot expires in ' + esc(countdown(m.expiresAt)) + '</span></div>';
    } else if (m.status === 'ACCEPTED') {
      body += '<p class="dd-msg ok">Both accepted. Deliver within 48 hours, then review each other for GritScore proof.</p>' +
        '<a class="dd-btn green" style="display:grid;place-items:center;text-decoration:none" href="/messages.html">Open chat</a>' +
        '<div class="dd-expiry deadline"><span' + timerAttrs(m.deadlineAt, 'Deadline in ') + '>Deadline in ' + esc(countdown(m.deadlineAt)) + '</span></div>';
    } else {
      body += '<p class="dd-muted" style="margin-top:12px">This match is ' + esc(String(m.status).toLowerCase()) + '. Join the next Drop below.</p>';
    }
    return body + '</div>';
  }
  function renderSheet(msg, isErr) {
    if (!state) return;
    var oldOffer = document.getElementById('ddOffer');
    var oldNeed = document.getElementById('ddNeed');
    var draft = {
      offer: oldOffer ? oldOffer.value : '',
      need: oldNeed ? oldNeed.value : '',
      focusId: document.activeElement && backdrop.contains(document.activeElement) ? document.activeElement.id : '',
      start: document.activeElement && typeof document.activeElement.selectionStart === 'number' ? document.activeElement.selectionStart : null,
      end: document.activeElement && typeof document.activeElement.selectionEnd === 'number' ? document.activeElement.selectionEnd : null
    };
    var joined = !!state.entry;
    var leaders = (state.leaderboard || []).map(function (l, i) {
      return '<div class="dd-leader"><span>' + (i + 1) + '. ' + esc(name(l.user)) + '</span><b>' + l.completed + ' accepted · ' + l.days + ' days</b></div>';
    }).join('') || '<p class="dd-muted">No Drop leaderboard yet. Be the first name here.</p>';
    backdrop.innerHTML =
      '<div class="dd-sheet" role="dialog" aria-modal="true" aria-label="Daily Match Drop">' +
      '<div class="dd-hero"><button class="dd-close" id="ddClose" type="button" aria-label="Close">&times;</button>' +
      '<div class="dd-k">DAILY MATCH DROP</div><h2>Your match drops<br>at 9 AM.</h2><p>Miss it, lose your slot.</p>' +
      '<div class="dd-pills"><span class="dd-pill hot">Streak ' + state.streak + (state.streak === 1 ? ' day' : ' days') + '</span>' +
      '<span class="dd-pill">' + state.slotsLeft + ' slots left</span><span class="dd-pill"><span' + timerAttrs(state.nextDropAt, 'Next drop ') + '>Next drop ' + esc(countdown(state.nextDropAt)) + '</span></span></div></div>' +
      '<div class="dd-grid">' +
      '<div class="dd-panel"><h3>' + (joined ? 'You are in the Drop' : 'Join the next Drop') + '</h3>' +
      (joined
        ? '<span class="dd-label">YOU OFFER</span><div class="dd-swap"><b>' + esc(state.entry.offer) + '</b></div>' +
          '<span class="dd-label">YOU NEED</span><div class="dd-swap"><b>' + esc(state.entry.need) + '</b></div>' +
          '<p class="dd-muted" style="margin-top:12px">Reveal at 9:00 AM IST' + (state.isPro ? ' · your Pro early reveal is 8:45 AM' : '') + '. Accept within 2 hours, deliver in 48 hours.</p>'
        : '<label class="dd-label" for="ddOffer">YOU OFFER</label><input class="dd-input" id="ddOffer" maxlength="160" placeholder="Logo design">' +
          '<label class="dd-label" for="ddNeed">YOU NEED</label><input class="dd-input" id="ddNeed" maxlength="160" placeholder="Portfolio website">' +
          '<button class="dd-btn" id="ddJoin" type="button" ' + (state.slotsLeft ? '' : 'disabled') + '>' + (state.slotsLeft ? 'Join tomorrow\'s Drop' : 'Drop full') + '</button>') +
      '<div class="dd-msg ' + (isErr ? 'err' : 'ok') + '" id="ddMsg">' + esc(msg || '') + '</div></div>' +
      (matchHtml() || '<div class="dd-panel"><h3>How it works</h3><ol class="dd-steps">' +
        '<li><span class="dd-step-num">1</span><span>Add Offer + Need.</span></li>' +
        '<li><span class="dd-step-num">2</span><span>Match reveals at 9 AM IST.</span></li>' +
        '<li><span class="dd-step-num">3</span><span>Both accept within 2 hours.</span></li>' +
        '<li><span class="dd-step-num">4</span><span>Deliver in 48 hours, review, GritScore rises.</span></li></ol></div>') +
      '</div>' +
      (state.canRestoreStreak ? '<div class="dd-pro"><div><b>Restore yesterday\'s streak</b><span>Your GritScore Pro streak restore is ready.</span></div><button class="dd-btn" id="ddRestore" type="button">Restore streak</button></div>' : '') +
      '<div class="dd-pro"><div><b>GritScore Pro priority</b><span>Early reveal at 8:45 AM · priority match · streak restore. ' +
      (state.isPro ? 'Active on your account.' : '<a href="/gritscore">Get Pro</a>') + '</span></div><div class="dd-pro-price">₹99 / 30 days</div></div>' +
      '<div class="dd-panel" style="margin-top:14px"><h3>Drop leaderboard</h3>' + leaders + '</div>' +
      '</div>';
    var newOffer = document.getElementById('ddOffer');
    var newNeed = document.getElementById('ddNeed');
    if (newOffer && draft.offer) newOffer.value = draft.offer;
    if (newNeed && draft.need) newNeed.value = draft.need;
    if (draft.focusId) {
      var focusEl = document.getElementById(draft.focusId);
      if (focusEl) {
        focusEl.focus({ preventScroll: true });
        if (draft.start !== null && typeof focusEl.setSelectionRange === 'function') {
          try { focusEl.setSelectionRange(draft.start, draft.end); } catch (e) {}
        }
      }
    }
    tickTimers();
    document.getElementById('ddClose').onclick = close;
    var join = document.getElementById('ddJoin');
    if (join) join.onclick = function () {
      join.disabled = true;
      api('/daily-drop/join', { method: 'POST', body: { offer: document.getElementById('ddOffer').value, need: document.getElementById('ddNeed').value } })
        .then(function (d) { state = d.data; renderCard(); renderSheet('You are in. See you at 9 AM.'); })
        .catch(function (e) { join.disabled = false; renderSheet(e.message, true); });
    };
    var accept = document.getElementById('ddAccept'), pass = document.getElementById('ddPass');
    function respond(action) {
      api('/daily-drop/match/' + state.match.id + '/respond', { method: 'POST', body: { action: action } })
        .then(function (d) { state = d.data; renderCard(); renderSheet(d.message); })
        .catch(function (e) { renderSheet(e.message, true); });
    }
    if (accept) accept.onclick = function () { respond('accept'); };
    if (pass) pass.onclick = function () { respond('pass'); };
    var restore = document.getElementById('ddRestore');
    if (restore) restore.onclick = function () {
      api('/daily-drop/streak-restore', { method: 'POST', body: {} })
        .then(function (d) { state = d.data; renderCard(); renderSheet(d.message); })
        .catch(function (e) { renderSheet(e.message, true); });
    };
  }
  function open() {
    backdrop.classList.add('open');
    document.documentElement.style.overflow = 'hidden';
    renderSheet();
    var closeBtn = document.getElementById('ddClose');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    load();
  }
  function close() {
    if (!backdrop.classList.contains('open')) return;
    backdrop.classList.remove('open');
    document.documentElement.style.overflow = '';
    card.focus({ preventScroll: true });
  }
  function load() {
    if (!token()) { card.style.display = 'none'; return; }
    if (loading) return;
    loading = true;
    lastLoadAt = Date.now();
    api('/daily-drop').then(function (d) {
      state = d.data; renderCard(); tickTimers();
      if (backdrop.classList.contains('open')) renderSheet();
    }).catch(function () { /* keep the card; retry on open */ }).then(function () { loading = false; });
  }
  card.addEventListener('click', open);
  card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  load();
  timer = setInterval(tickTimers, 1000);
  if (new URLSearchParams(location.search).get('drop') === '1') open();
})();
