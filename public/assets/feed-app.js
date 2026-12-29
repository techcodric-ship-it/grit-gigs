/* Grit&Gigs — shared Instagram-style app */
(function () {
  var API = '/api';
  function read() { return localStorage.getItem('se_token') || ''; }
  function getToken() { return read(); }
  function getUser() {
    try { return JSON.parse(localStorage.getItem('se_user') || 'null'); }
    catch (e) { return null; }
  }
  function getRefresh() { return localStorage.getItem('se_refresh') || ''; }
  var token = getToken();
  var me = getUser();

  var toastEl = document.getElementById('toast');
  var TOAST_SUB = { 'Following': 'Their posts will show in your feed', 'Unfollowed': 'You will no longer see their posts', 'All caught up': 'No new notifications', 'G&G ID copied': 'Share it so people can find you' };
  function toastParts(msg) {
    msg = String(msg == null ? '' : msg);
    if (TOAST_SUB[msg]) return [msg, TOAST_SUB[msg]];
    var m = msg.match(/^(.{3,60}?)\s[\u2014-]\s(.+)$/) || msg.match(/^(.{3,60}?[.!])\s+(.+)$/);
    return m ? [m[1], m[2]] : [msg, ''];
  }
  function toast(msg, isErr) {
    if (!toastEl || !document.body.contains(toastEl)) {
      toastEl = document.createElement('div');
      toastEl.id = 'toast';
      document.body.appendChild(toastEl);
    }
    var kind = isErr ? 'err' : (/\u2026$|\.\.\.$|waiting/i.test(String(msg)) ? 'info' : 'ok');
    var parts = toastParts(msg);
    toastEl.innerHTML = '<span class="toast-ic"><svg viewBox="0 0 24 24" aria-hidden="true">' +
      (kind === 'ok' ? '<path d="m5 12.5 4.5 4.5L19 7.5"/>' : kind === 'err' ? '<path d="M12 6v8"/><path d="M12 17.5h.01"/>' : '<path d="M12 11v6"/><path d="M12 7.5h.01"/>') +
      '</svg></span><span class="toast-tx"><b></b><small></small></span><span class="toast-bar"></span>';
    toastEl.querySelector('b').textContent = parts[0];
    var sub = toastEl.querySelector('small');
    sub.textContent = parts[1]; if (!parts[1]) sub.remove();
    toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
    toastEl.className = 'toast';
    void toastEl.offsetWidth;
    toastEl.className = 'toast show ' + kind;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.className = 'toast ' + kind; }, 3200);
  }


  // Designed confirm/prompt dialog — Promise-based replacement for native
  // confirm()/prompt(). opts: {title, message, okText, cancelText, danger, input, placeholder}
  function ggDialog(opts) {
    opts = typeof opts === 'string' ? { message: opts } : (opts || {});
    return new Promise(function (resolve) {
      var bd = document.createElement('div');
      bd.className = 'gg-confirm-backdrop';
      var icon = opts.danger
        ? '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>'
        : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01"/><path d="M12 11v5"/></svg>';
      bd.innerHTML = '<div class="gg-confirm' + (opts.danger ? ' danger' : '') + '" role="alertdialog" aria-modal="true">' +
        '<div class="gg-confirm-ic">' + icon + '</div>' +
        '<h3></h3><p></p>' +
        (opts.input ? '<input type="text" autocomplete="off"/>' : '') +
        '<div class="gg-confirm-actions"><button type="button" class="gg-confirm-cancel"></button>' +
        '<button type="button" class="gg-confirm-ok"></button></div></div>';
      bd.querySelector('h3').textContent = opts.title || 'Are you sure?';
      var msgEl = bd.querySelector('p');
      msgEl.textContent = opts.message || '';
      if (!opts.message) msgEl.style.display = 'none';
      bd.querySelector('.gg-confirm-cancel').textContent = opts.cancelText || 'Cancel';
      bd.querySelector('.gg-confirm-ok').textContent = opts.okText || 'Confirm';
      var input = bd.querySelector('input');
      if (input) input.placeholder = opts.placeholder || '';
      var prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.body.appendChild(bd);
      function done(val) {
        document.removeEventListener('keydown', onKey, true);
        document.body.style.overflow = prevOverflow;
        bd.remove();
        resolve(val);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); done(opts.input ? null : false); }
        if (e.key === 'Enter' && opts.input) { e.preventDefault(); done(input.value); }
      }
      document.addEventListener('keydown', onKey, true);
      bd.addEventListener('click', function (e) { if (e.target === bd) done(opts.input ? null : false); });
      bd.querySelector('.gg-confirm-cancel').addEventListener('click', function () { done(opts.input ? null : false); });
      bd.querySelector('.gg-confirm-ok').addEventListener('click', function () { done(opts.input ? input.value : true); });
      (input || bd.querySelector('.gg-confirm-cancel')).focus();
    });
  }
  function ggConfirm(opts) { return ggDialog(opts); }
  function ggPrompt(title, placeholder) {
    return ggDialog({ title: title, input: true, placeholder: placeholder || '', okText: 'Save' });
  }
  window.ggConfirm = ggConfirm;
  window.ggPrompt = ggPrompt;

  var _refreshing = null;
  // Only a definitive 400/401 from /auth/refresh means the session is really
  // gone. Network drops, 502s during deploys and 429/5xx are transient: the
  // old code cleared the session on ANY refresh failure, which logged people
  // out "automatically" whenever the server blinked or another tab rotated
  // the refresh token first.
  function refreshOnce(rf) {
    return fetch(API + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rf }),
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) {
        return { status: r.status, d: d };
      });
    }).then(function (res) {
      var d = res.d;
      if (d && d.success && d.data && d.data.accessToken) {
        localStorage.setItem('se_token', d.data.accessToken);
        if (d.data.refreshToken) localStorage.setItem('se_refresh', d.data.refreshToken);
        token = d.data.accessToken;
        return token;
      }
      // A sibling tab may have rotated first and already stored a fresh pair.
      var latestRefresh = getRefresh();
      var latestToken = read();
      if (latestRefresh && latestRefresh !== rf && latestToken) {
        token = latestToken;
        return token;
      }
      throw { definitive: res.status === 400 || res.status === 401, status: res.status };
    });
  }
  function refreshTokens() {
    if (_refreshing) return _refreshing;
    var rf = getRefresh();
    if (!rf) return Promise.reject({ definitive: true, nf: true });
    _refreshing = refreshOnce(rf).catch(function (err) {
      if (err && err.definitive) throw err;
      // Transient failure: wait a beat and retry once with the latest token.
      return new Promise(function (resolve) { setTimeout(resolve, 900); }).then(function () {
        var latest = getRefresh();
        if (!latest) throw { definitive: true, nf: true };
        return refreshOnce(latest);
      });
    }).finally(function () { _refreshing = null; });
    return _refreshing;
  }
  // Keep this tab in sync when another tab logs in/out or rotates tokens.
  window.addEventListener('storage', function (e) {
    if (e.key === 'se_token') token = e.newValue || '';
    if (e.key === 'se_user') me = getUser();
  });

  function tokenNeedsRefresh(t) {
    try {
      var raw = (t.split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
      while (raw.length % 4) raw += '=';
      var p = JSON.parse(atob(raw));
      if (!p.exp) return false;
      return p.exp * 1000 - Date.now() < 60000;
    } catch (e) {
      return true;
    }
  }

  function api(path, opts) {
    opts = opts || {};
    var attempts = arguments.length > 2 ? arguments[2] : 0;
    token = read() || token;
    if (token && attempts === 0 && tokenNeedsRefresh(token)) {
      return refreshTokens().then(function () {
        return api(path, opts, 1);
      }).catch(function (err) {
        if (err && err.definitive) clearSession();
        return api(path, opts, 1);
      });
    }
    var headers = opts.headers || {};
    if (token) headers['Authorization'] = 'Bearer ' + token;
    if (opts.body) headers['Content-Type'] = 'application/json';
    return fetch(API + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function (r) {
      return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; });
    }).then(function (res) {
      if (res.status === 401 && token && attempts === 0) {
        return refreshTokens().then(function () {
          return api(path, opts, 1);
        }).catch(function (err) {
          if (err && err.definitive) clearSession();
          return res;
        });
      }
      return res;
    });
  }

  // ── nav search typeahead ────────────────────────────────────────────────
  // Partial input has to work: "web" and "web de" must both surface
  // "web development", so matching is substring, not prefix.
  //
  // Implemented once here rather than per page because every feed-family page
  // loads this file with the same search markup. A page can carry more than one
  // field: Explore adds a bar above its filter tabs on phones, so each field
  // gets its own state rather than sharing one.
  var SEARCH_FIELDS = [
    { inputId: 'navSearch', dropId: 'navSearchDrop', rowPrefix: 'sd' },
    { inputId: 'exploreSearch', dropId: 'exploreSearchDrop', rowPrefix: 'es' }
  ];
  var searchFields = [];
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function closeSearch(f) {
    if (!f) return;
    f.wrap.classList.remove('open');
    f.input.setAttribute('aria-expanded', 'false');
    f.items = [];
    f.active = -1;
  }
  function closeAllSearch(except) {
    searchFields.forEach(function (f) { if (f !== except) closeSearch(f); });
  }
  function highlight(text, q) {
    var t = String(text || '');
    var at = t.toLowerCase().indexOf(q);
    if (at < 0) return escHtml(t);
    return escHtml(t.slice(0, at)) + '<b>' + escHtml(t.slice(at, at + q.length)) + '</b>' + escHtml(t.slice(at + q.length));
  }
  function renderSearch(f, data, q) {
    var terms = (data && data.terms) || [];
    var posts = (data && data.posts) || [];
    if (!terms.length && !posts.length) {
      // Silence is better than an empty panel over the page. Visibility is owned
      // entirely by the .open class: setting an inline display here would outrank
      // it and leave the panel stuck open after Escape.
      f.drop.innerHTML = '';
      f.wrap.classList.remove('open');
      f.input.setAttribute('aria-expanded', 'false');
      return;
    }
    var html = '';
    f.items = [];
    if (terms.length) {
      html += '<div class="sd-group">Suggestions</div>';
      terms.forEach(function (t) {
        var i = f.items.length;
        f.items.push({ type: 'term', value: t });
        html += '<div class="sd-row" id="' + f.rowPrefix + '-i' + i + '" role="option" data-i="' + i + '" aria-selected="false">' +
          '<span class="sd-ic sd-ic-term" aria-hidden="true">#</span>' +
          '<span class="sd-txt">' + highlight(t, q) + '</span></div>';
      });
    }
    if (posts.length) {
      html += '<div class="sd-group">Posts</div>';
      posts.forEach(function (p) {
        var i = f.items.length;
        f.items.push({ type: 'post', value: p.id, kind: p.kind });
        html += '<div class="sd-row" id="' + f.rowPrefix + '-i' + i + '" role="option" data-i="' + i + '" aria-selected="false">' +
          '<span class="sd-ic sd-ic-gig" aria-hidden="true">' + (p.kind === 'BARTER' ? 'B' : (p.kind || 'P').charAt(0)) + '</span>' +
          '<span class="sd-txt">' + highlight(p.content, q) + '</span></div>';
      });
    }
    html += '<div class="sd-all"><span>Search all for &ldquo;' + escHtml(q) + '&rdquo;</span></div>';
    f.drop.innerHTML = html;
    f.wrap.classList.add('open');
    f.input.setAttribute('aria-expanded', 'true');
    f.active = -1;
  }
  function setActive(f, i) {
    var rows = f.drop.querySelectorAll('.sd-row');
    rows.forEach(function (r) { r.classList.remove('on'); r.setAttribute('aria-selected', 'false'); });
    if (i < 0 || !rows[i]) { f.active = -1; return; }
    rows[i].classList.add('on');
    rows[i].setAttribute('aria-selected', 'true');
    f.active = i;
    f.input.setAttribute('aria-activedescendant', rows[i].id);
    rows[i].scrollIntoView({ block: 'nearest' });
  }
  function choose(item, q) {
    if (!item) { location.href = '/explore.html?q=' + encodeURIComponent(q); return; }
    if (item.type === 'term') location.href = '/explore.html?q=' + encodeURIComponent(item.value);
    else openPost(item.value);
  }
  function bindSearch(def) {
    var input = document.getElementById(def.inputId);
    var wrap = input && input.closest('.searchwrap');
    var drop = document.getElementById(def.dropId);
    if (!input || !wrap || !drop) return;

    var f = { input: input, wrap: wrap, drop: drop, rowPrefix: def.rowPrefix,
              timer: 0, items: [], active: -1, seq: 0 };
    searchFields.push(f);

    input.addEventListener('input', function () {
      var q = input.value.toLowerCase().replace(/\s+/g, ' ').trim();
      clearTimeout(f.timer);
      // Under two characters matches nearly everything, so stay quiet.
      if (q.length < 2) { closeSearch(f); return; }
      var seq = ++f.seq;
      f.timer = setTimeout(function () {
        api('/community/search/suggest?q=' + encodeURIComponent(q)).then(function (r) {
          // Ignore responses that arrive out of order while still typing.
          if (seq !== f.seq) return;
          if (!r.ok || !r.d || !r.d.data) return;
          closeAllSearch(f);
          renderSearch(f, r.d.data, q);
        }).catch(function () { closeSearch(f); });
      }, 200);
    });

    input.addEventListener('keydown', function (e) {
      var open2 = wrap.classList.contains('open');
      if (e.key === 'ArrowDown' && open2) { e.preventDefault(); setActive(f, Math.min(f.active + 1, f.items.length - 1)); return; }
      if (e.key === 'ArrowUp' && open2) { e.preventDefault(); setActive(f, Math.max(f.active - 1, 0)); return; }
      if (e.key === 'Escape') { closeSearch(f); return; }
      if (e.key === 'Enter') {
        var q = input.value.trim();
        if (!q) return;
        e.preventDefault();
        choose(open2 && f.active >= 0 ? f.items[f.active] : null, q);
      }
    });

    drop.addEventListener('mousedown', function (e) {
      var row = e.target.closest('.sd-row');
      if (!row) return;
      e.preventDefault();
      choose(f.items[Number(row.getAttribute('data-i'))], input.value.trim());
    });

    input.addEventListener('focus', function () { closeAllSearch(f); });
  }
  function initSearch() {
    SEARCH_FIELDS.forEach(bindSearch);
    document.addEventListener('click', function (e) {
      // A tap outside any field dismisses whatever is open.
      if (!e.target.closest('.searchwrap')) closeAllSearch(null);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSearch);
  else initSearch();

  function setSession(t, rf, u) {
    token = t; me = u;
    if (t) localStorage.setItem('se_token', t);
    if (rf) localStorage.setItem('se_refresh', rf);
    if (u) localStorage.setItem('se_user', JSON.stringify(u));
  }
  function clearSession() {
    token = ''; me = null;
    localStorage.removeItem('se_token');
    localStorage.removeItem('se_refresh');
    // Per-account UI cache flags must not leak to the next login.
    localStorage.removeItem('gg_has_barter');
    localStorage.removeItem('gs_has_card');
    localStorage.removeItem('gs_is_pro');
  }

  function syncMe() {
    if (!token || !me || !me.id) return Promise.resolve(null);
    // /auth/me is the authoritative account read for these prompts: it is the
    // only endpoint that exists to return the signed-in account, and it carries
    // phone / phoneVerified / onboardingComplete. The public /users/:id profile
    // is a different shape (it nests the account under data.user and also
    // returns gigs/reviews) and gets trimmed independently, so it must never
    // decide whether a phone is on file. The old code also merged that whole
    // payload, which left the cached phone stale forever and re-prompted on
    // every sign-in.
    return api('/auth/me').then(function (res) {
      var d = res.d;
      if (!d || !d.success || !d.data || !me) return null;
      var fresh = d.data.user;
      if (!fresh || !fresh.id) return null;
      var u = Object.assign({}, me, fresh);
      localStorage.setItem('se_user', JSON.stringify(u));
      me = u;
      refreshAuthedUI();
      return u;
    }).catch(function () { return null; });
  }

  // ── modals ──
  function openModal(id) { var m = document.getElementById(id); if (m) m.classList.add('open'); }
  function closeModals() { closeComments(true); document.querySelectorAll('.modal-backdrop').forEach(function (x) { if (x.id === 'phoneModal' || x.id === 'commentsModal') return; x.classList.remove('open'); }); document.body.style.overflow = ''; }
  function openLogin() {
    closeModals();
    var m = document.getElementById('loginModal');
    // Pages without the auth modals (messages/settings/wallet/buy-more):
    // send the user to the feed, which has them, instead of a dead click.
    if (!m) { location.href = '/feed?auth=login'; return; }
    m.classList.add('open');
    setTimeout(function () { var e = document.getElementById('loginEmail'); if (e) e.focus(); }, 60);
  }
  function openRegister() { closeModals(); var m = document.getElementById('registerModal'); if (!m) { location.href = '/feed?auth=register'; return; } m.classList.add('open'); }

  // ── Google Sign-In (popup OAuth) ──
  var googleWin = null, googlePending = false, googlePoll = null;
  function googleStop() { if (googlePoll) { clearInterval(googlePoll); googlePoll = null; } }

  function googleSignedIn(d) {
    googlePending = false;
    googleWin = null;
    googleStop();
    setSession(d.data.accessToken, d.data.refreshToken, d.data.user);
    toast('Welcome, ' + (d.data.user && d.data.user.firstName ? d.data.user.firstName : 'hustler') + '!');
    closeModals();
    refreshAuthedUI();
    if (d.data.needsPhone || !(d.data.user && d.data.user.phone)) {
      openPhoneModal({ onDone: maybeOnboard });
    } else {
      maybeOnboard();
    }
  }

  function googleFailed(msg) {
    googlePending = false;
    googleWin = null;
    googleStop();
    toast(msg || 'Google sign-in failed — try again.', true);
  }

  function googleLogin() {
    if (!token) toast('Connecting to Google…');
    var w = null;
    googlePending = true;
    try {
      w = window.open('/api/auth/google/login', 'gritgigs_google', 'width=520,height=680');
    } catch (e) { /* blockers may throw */ }
    if (!w) {
      // popup blocked — fall back to full-page flow (google-callback stores the session)
      googlePending = false;
      toast('Opening Google…');
      location.href = '/api/auth/google/login';
      return;
    }
    googleWin = w;
    setTimeout(function () { try { w.focus(); } catch (e) {} }, 200);
    // Fallback for a lost postMessage: the popup also writes the session to
    // this origin's localStorage — watch for it and finish the sign-in here.
    var seen = read();
    googleStop();
    var deadline = Date.now() + 120000;
    googlePoll = setInterval(function () {
      if (!googlePending) { googleStop(); return; }
      if (Date.now() > deadline) { googleStop(); return; }
      var t = read();
      if (t && t !== seen) {
        googleSignedIn({ data: { accessToken: t, refreshToken: getRefresh(), user: getUser() } });
      }
    }, 500);
  }

  function handleGoogleMessage(e) {
    if (e.origin !== location.origin) return;
    if (!googlePending) return;
    if (googleWin && e.source !== googleWin) return;
    var d = e.data;
    if (!d || typeof d !== 'object' || d.__ggHandled) return;
    d.__ggHandled = true;
    if (!d.success || !d.data || !d.data.accessToken) {
      googleFailed(d.message);
      return;
    }
    googleSignedIn(d);
  }

  // ── profile setup: phone (compulsory) then onboarding ──
  var OB_SEEN_KEY = 'gg_ob_shown';

  function obOpen() {
    return !!(window.GritOnboarding && document.getElementById('gritOb') && document.getElementById('gritOb').classList.contains('open'));
  }

  function openOnboarding() {
    if (obOpen()) return;
    var u = me || getUser();
    if (!window.GritOnboarding || !u) return;
    try { sessionStorage.setItem(OB_SEEN_KEY, u.id || '1'); } catch (e) {}
    window.GritOnboarding.open({ user: u, onDone: function () { refreshAuthedUI(); } });
  }

  // The phone modal and the profile popup must be driven by the SERVER's answer,
  // never by a cached copy that may predate the user filling these in. Both are
  // shown only while the server still reports the step as outstanding, so a
  // returning user who signs in again is not asked a second time.
  function needsPhone(u) { return !u || !u.phone; }
  function needsOnboarding(u) { return !!u && u.onboardingComplete === false; }

  // Set only when the member explicitly skips the phone prompt, so it stops
  // re-asking on every page of this visit. Cleared once a phone is saved.
  var PHONE_SKIP_KEY = 'gg_phone_skipped';

  function phoneModalOpen() {
    var m = document.getElementById('phoneModal');
    return !!(m && m.classList.contains('open'));
  }

  function setupProfile() {
    var u = getUser() || me;
    if (!token || !u || !u.id) return Promise.resolve();
    // Re-read the account first: the cached copy can be stale (e.g. the user
    // added a phone in Settings, or finished onboarding on another device).
    return syncMe().then(function (fresh) {
      var acc = fresh || u;
      if (needsPhone(acc)) {
        if (!phoneModalOpen()) openPhoneModal({ onDone: maybeOnboard });
        return;
      }
      maybeOnboard();
    });
  }

  function maybeOnboard() {
    // Onboarding auto-prompt removed (round 36): signup and login now land
    // straight on the feed — the setup wizard never opens by itself.
    // Profile setup stays available from Settings.
    return;
  }

  // ── phone capture (compulsory) ──
  function ensurePhoneModal() {
    var m = document.getElementById('phoneModal');
    if (m) return m;
    m = document.createElement('div');
    m.className = 'modal-backdrop';
    m.id = 'phoneModal';
    m.innerHTML =
      '<div class="modal" style="background:linear-gradient(180deg,#FBF9FF,#fff 34%);border-radius:26px;padding:26px">' +
      '<div aria-hidden="true" style="width:52px;height:52px;border-radius:16px;background:linear-gradient(135deg,#7C4DFF,#5327C9);display:grid;place-items:center;color:#fff;font-size:24px;font-weight:800;margin-bottom:16px">&#9742;</div>' +
      '<h3>Add your phone number</h3>' +
      '<div class="sub">Required to join Grit&amp;Gigs. Takes 10 seconds.</div>' +
      '<div class="fld"><label>Phone (WhatsApp)</label><input type="tel" id="phoneInput" inputmode="tel" autocomplete="tel" placeholder="+91 98765 43210"/></div>' +
      '<label style="display:flex;gap:12px;align-items:flex-start;font-size:13.5px;line-height:1.5;margin:14px 0 4px;padding:15px;cursor:pointer;background:#fff;border:1.5px solid #E6DEF7;border-radius:16px;color:#4A4364;box-shadow:0 8px 24px rgba(108,63,232,.07)"><span aria-hidden="true" style="width:34px;height:34px;flex:none;border-radius:11px;background:#E9FFF3;color:#128C4B;display:grid;place-items:center;font-weight:900">&#10003;</span><span style="flex:1"><strong style="display:block;font-size:14.5px;color:#1D1830">WhatsApp barter updates</strong>Yes, message me on WhatsApp about my barters and matches. Optional &mdash; reply STOP anytime to opt out.</span><input type="checkbox" id="phoneWhatsappOptIn" style="width:20px;height:20px;margin-top:6px;flex:none;accent-color:#6C3FE8;cursor:pointer"/></label>' +
      '<div class="err" id="phoneErr"></div>' +
      '<div class="actions">' +
      '<button class="ghost" id="phoneCancel">Sign out</button>' +
      '<button class="primary" id="phoneSubmit">Save &amp; continue</button>' +
      '</div>' +
      '<button id="phoneSkip" type="button">Skip for now &mdash; add it later in Settings</button>' +
      '</div>';
    document.body.appendChild(m);
    var sub = m.querySelector('#phoneSubmit');
    if (sub) sub.addEventListener('click', function () {
      var input = document.getElementById('phoneInput');
      var phone = (input.value || '').trim();
      var errEl = document.getElementById('phoneErr');
      var digits = phone.replace(/\D/g, '');
      if (!phone) { errEl.textContent = 'Enter your phone number.'; return; }
      if (digits.length < 8 || digits.length > 15) { errEl.textContent = 'Enter a valid phone number (8-15 digits).'; return; }
      sub.disabled = true;
      errEl.textContent = 'Saving…';
      fetch(API + '/auth/supabase/phone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ phone: phone, whatsappOptIn: !!(document.getElementById('phoneWhatsappOptIn') || {}).checked }),
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d.success) { sub.disabled = false; errEl.textContent = d.message || 'Could not save phone.'; return; }
        // Do not trust the write: re-read the account and only close once the
        // server actually has the phone. Otherwise a silent no-op save leaves
        // the user "signed up" and re-prompted on their next sign-in.
        return syncMe().then(function (fresh) {
          sub.disabled = false;
          if (!fresh || !fresh.phone) {
            errEl.textContent = 'Could not save that number. Please try again.';
            return;
          }
          m.classList.remove('open');
          errEl.textContent = '';
          try { sessionStorage.removeItem(PHONE_SKIP_KEY); } catch (e) {}
          toast('Phone saved!');
          refreshAuthedUI();
          var fn = m._onDone;
          if (typeof fn === 'function') { m._onDone = null; fn(); }
        });
      }).catch(function () { sub.disabled = false; errEl.textContent = 'Network error. Try again.'; });
    });
    var input0 = m.querySelector('#phoneInput');
    if (input0) input0.addEventListener('keydown', function (e) { if (e.key === 'Enter') sub.click(); });
    var cancel = m.querySelector('#phoneCancel');
    if (cancel) cancel.addEventListener('click', function () {
      m.classList.remove('open');
      clearSession();
      location.href = '/';
    });
    // A signed-in member must not be trapped: signing out was the only escape,
    // which turned a missing phone into a sign-in loop. Skipping is remembered
    // for this tab only, so it never nags again and still resets on a new visit.
    var skip = m.querySelector('#phoneSkip');
    if (skip) skip.addEventListener('click', function () {
      try { sessionStorage.setItem(PHONE_SKIP_KEY, '1'); } catch (e) {}
      m.classList.remove('open');
      m._onDone = null;
    });
    return m;
  }
  function phonePromptSkipped() {
    try { return sessionStorage.getItem(PHONE_SKIP_KEY) === '1'; } catch (e) { return false; }
  }
  function openPhoneModal(opts) {
    var force = !!(opts && opts.force);
    // Every caller of this modal is an automatic post-authentication prompt, so
    // honouring a skip for the rest of the tab is safe: no phone-dependent
    // action routes through here. force:true is available if one ever does.
    if (!force && phonePromptSkipped()) return;
    var m = ensurePhoneModal();
    m._onDone = opts && typeof opts.onDone === 'function' ? opts.onDone : null;
    // Show the number already on file, so a member who did save it can see it is
    // on their account rather than staring at an empty box.
    var inp = document.getElementById('phoneInput');
    var known = (me && me.phone) || (getUser() && getUser().phone);
    if (inp && known && !inp.value) inp.value = known;
    var errEl = document.getElementById('phoneErr');
    if (errEl) errEl.textContent = '';
    var optInBox = document.getElementById('phoneWhatsappOptIn');
    if (optInBox) optInBox.checked = false;
    m.classList.add('open');
    setTimeout(function () { var i = document.getElementById('phoneInput'); if (i) i.focus(); }, 60);
  }

  // ── inject "Continue with Google" into login / register modals ──
  function injectGoogleButtons() {
    ['loginModal', 'registerModal'].forEach(function (modalId) {
      var m = document.getElementById(modalId);
      if (!m) return;
      var card = m.querySelector('.modal');
      if (!card) return;
      if (card.querySelector('.g-btn')) return;
      var box = document.createElement('div');
      box.className = 'g-box';
      box.innerHTML =
        '<button type="button" class="g-btn" title="Continue with Google">' +
        '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.4 6.1 29.5 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 15.1 18.9 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.4 6.1 29.5 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C33.5 42.6 43.6 36.9 43.6 20.1z"/></svg>' +
        'Continue with Google' +
        '</button>';
      var anchor = card.querySelector('.sub') || card.querySelector('h3');
      if (anchor && anchor.nextSibling) card.insertBefore(box, anchor.nextSibling);
      else card.insertBefore(box, card.firstChild);
      var btn = box.querySelector('.g-btn');
      if (btn) btn.addEventListener('click', googleLogin);
    });
  }

  // ── avatar / handles ──
  function avatarFor(u) {
    if (u && u.firstName === 'Grit&Gigs' && u.lastName === 'Admin') return '/logo.svg?v=4';
    if (u && u.profilePhoto) return u.profilePhoto;
    var seed = (u && (u.email || u.firstName)) || 'grit';
    return 'https://api.dicebear.com/9.x/initials/svg?seed=' + encodeURIComponent(seed) + '&backgroundColor=f0eaff&textColor=6c3fe8&bold=true';
  }
  function handleFor(u) {
    if (!u) return '@hustler';
    return '@' + String(u.firstName || 'hustler').toLowerCase().replace(/[^a-z0-9]/g, '') + (u.lastName ? '_' + String(u.lastName).toLowerCase().replace(/[^a-z0-9]/g, '') : '');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function timeAgo(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var s = Math.max(1, Math.floor((Date.now() - d.getTime()) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 86400 * 7) return Math.floor(s / 86400) + 'd';
    var days = Math.floor(s / 86400);
    return days + 'd';
  }
  function kindCode(k) { return { GIG: 'GIG', BARTER: 'BARTER', WIN: 'WIN', TIPS: 'TIPS', POST: 'POST', REEL: 'CLIP', CLIP: 'CLIP', PROJECT: 'PROJECT' }[k] || 'POST'; }
  var HEART_ICON = '<span class="i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 5.1a5.2 5.2 0 0 0-7.4 0L12 6.5l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.3l8.8-8.8a5.2 5.2 0 0 0 0-7.4Z"/></svg></span>';
  var COMMENT_ICON = '<span class="i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.6a8.2 8.2 0 0 1-8.3 8.1 8.7 8.7 0 0 1-3.7-.8L3.5 20.5l1.6-4.7a8 8 0 0 1-.9-4.2 8.2 8.2 0 0 1 8.3-8.1 8.2 8.2 0 0 1 8 8.1Z"/></svg></span>';
  var EYE_ICON = '<span class="i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.3 12S6 6 12 6s9.7 6 9.7 6-3.7 6-9.7 6-9.7-6-9.7-6Z"/><circle cx="12" cy="12" r="2.6"/></svg></span>';
  var SHARE_ICON = '<span class="i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3 10.5 13.5"/><path d="M21 3 14.7 21l-4.2-7.5L3 9.3 21 3Z"/></svg></span>';
  function fmtCount(n) { return Number(n || 0).toLocaleString('en-IN'); }
  function clipSrc(u) { return /#/.test(u) ? u : u + '#t=0.1'; }
  function patchViewCount(postId, n) {
    if (!postId) return;
    var v = fmtCount(n);
    document.querySelectorAll('[data-view-count="' + postId + '"]').forEach(function (el) { el.textContent = v; });
  }
  function notePostView(postId) {
    if (!postId) return Promise.resolve(null);
    var key = 'gg_post_view_' + postId;
    try {
      if (Number(sessionStorage.getItem(key) || 0) > Date.now()) return Promise.resolve(null);
      sessionStorage.setItem(key, String(Date.now() + 30 * 60 * 1000));
    } catch (e) {}
    return api('/community/posts/' + postId + '/view', { method: 'POST' }).then(function (r) {
      var n = r.ok && r.d && r.d.data ? r.d.data.viewCount : null;
      if (n !== null) patchViewCount(postId, n);
      return n;
    }).catch(function () { return null; });
  }

  // Feed impressions count as real views once a card is meaningfully visible.
  // The same session key as detail/clip views prevents double counting.
  var impressionObserver = null;
  function watchImpression(card, postId, opts) {
    if (!card || !postId || !opts || !opts.countImpression) return;
    if (!('IntersectionObserver' in window)) { notePostView(postId); return; }
    if (!impressionObserver) {
      impressionObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          impressionObserver.unobserve(e.target);
          notePostView(e.target.dataset.id);
        });
      }, { rootMargin: '0px 0px -10% 0px', threshold: 0.3 });
    }
    impressionObserver.observe(card);
  }

  // Clips start muted as soon as they are near the viewport, so the first
  // frame is visible instead of waiting for a click on a 10 MB upload.
  var clipObserver = null;
  function startClip(video) {
    if (!video || video.dataset.userPaused === '1') return;
    video.muted = true;
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
  }
  function watchClip(video, postId) {
    if (!video) return;
    video.addEventListener('play', function () { delete video.dataset.userPaused; });
    video.addEventListener('play', function () { notePostView(postId); }, { once: true });
    video.addEventListener('pause', function () { if (!video.dataset.autoPaused) video.dataset.userPaused = '1'; });

    if (!('IntersectionObserver' in window)) { startClip(video); return; }
    if (!clipObserver) {
      clipObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var v = e.target;
          if (e.isIntersecting) {
            delete v.dataset.autoPaused;
            startClip(v);
          } else if (!v.paused) {
            v.dataset.autoPaused = '1';
            v.pause();
          }
        });
      }, { rootMargin: '160px 0px', threshold: 0.35 });
    }
    clipObserver.observe(video);
  }

  // Status of the real work behind a BARTER / PROJECT post, from the server.
  // closed:true means a bid would be wasted, so the bid button is suppressed.
  var WORK_STATES = {
    OPEN: { label: 'Open for offers', cls: 'open', closed: false, cta: '', note: '' },
    PENDING: { label: 'Offers pending', cls: 'pending', closed: false, cta: '', note: 'Waiting for acceptance' },
    IN_PROGRESS: { label: 'Work in progress', cls: 'busy', closed: true, cta: 'Work already in progress', note: 'do not bid' },
    REVISION: { label: 'Revisions in progress', cls: 'busy', closed: true, cta: 'Revisions in progress', note: 'do not bid' },
    DELIVERED: { label: 'Delivered', cls: 'busy', closed: true, cta: 'Already delivered', note: 'awaiting approval' },
    COMPLETED: { label: 'Completed', cls: 'done', closed: true, cta: 'This work is completed', note: 'no longer accepting offers' }
  };
  function workStatusInfo(s) { return (s && WORK_STATES[s]) ? WORK_STATES[s] : null; }
  // A barter card has to state both halves of the trade. The post body is
  // the offer, but it is written as a sentence ("I offer web development"),
  // so trim the lead-in and the trailing hashtags to leave a short label
  // value. Falls back to the first line when the body does not match.
  function offerSummary(p, full) {
    var raw = String((p && p.content) || '');
    var first = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean)[0] || raw.trim();
    var s = first
      .replace(/^i\s+(?:offer|can|will|do|am\s+offering)\s+/i, '')
      .replace(/^(?:offering|offers?|i'?m\s+offering)\s*[:\-]?\s*/i, '')
      .replace(/\s*#[\w-]+/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (!s) s = first;
    if (!full && s.length > 120) s = s.slice(0, 117).replace(/\s+\S*$/, '') + '...';
    return s;
  }
  function mediaOf(p) { return (p && p.media && p.media.length) ? p.media : []; }
  function primeMedia(row) {
    var p = row.post || row;
    var cover = p.coverUrl ? { url: p.coverUrl, type: 'image' } : null;
    var m = mediaOf(p);
    if (p.kind === 'REEL') {
      var v = m.filter(function (x) { return x.type === 'video'; })[0];
      if (v) return v;
    }
    if (cover) return cover;
    return m[0] || null;
  }
  function isVideoUrl(u) { return /\.(mp4|webm|m4v|mov)(\?|$)/i.test(u); }

  // ── Instagram-style comments ──
  // A card never grows with its thread: it shows the latest comment only,
  // plus "View all N comments" when there is more. The full thread lives in
  // one animated sheet (centered modal on desktop, bottom sheet on mobile)
  // shared by feed, explore and profile because they share renderPost().
  var postRowsById = {};
  var commentCountByPost = {};
  var latestCommentByPost = {};
  var commentsState = {
    postId: null, row: null, total: 0, offset: 0, hasMore: false,
    loading: false, seq: 0, pendingOwn: 0, lastFocus: null, prevOverflow: '',
    // replyTo: { parentId (top-level), name, handle } while composing a reply.
    // expanded: parentId -> true for threads whose replies are showing.
    // byId: every loaded comment/reply, for reply + like lookups.
    replyTo: null, expanded: {}, byId: {}
  };

  function kycBadgeHtml(u) {
    if (!u || !u.kycVerified) return '';
    return ' <span class="vh" title="KYC verified"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z"/><path d="m9.2 12.2 2 2 3.8-4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Verified</span>';
  }
  // Name badges in the app: green KYC Verified only. The violet Pro
  // tick lives only on GritScore card surfaces, not next to app names.
  function badgesHtml(u) { return kycBadgeHtml(u); }
  function commentAuthorName(a) {
    a = a || {};
    return [a.firstName, a.lastName].filter(Boolean).join(' ') || 'Hustler';
  }
  function commentPreviewHtml(postId, c) {
    if (!c) return '';
    var ca = c.author || {};
    var cname = '<b>' + esc(ca.firstName || 'hustler') + '</b>';
    if (ca.id) cname = '<a class="cmt-name" href="/profile.html?id=' + esc(ca.id) + '">' + cname + '</a>';
    return '<div class="cmt cmt-preview" data-comments="' + esc(postId) + '" role="button" tabindex="0" aria-label="Open comments">' +
      cname + badgesHtml(ca) + ' <span>' + esc(c.content) + '</span></div>';
  }
  function paintCommentPreview(card, postId, count) {
    var box = card && card.querySelector('.card-comments');
    if (!box) return;
    count = Math.max(0, Number(count || 0));
    if (!count) { box.innerHTML = ''; return; }
    var html = '';
    if (count > 1) {
      html += '<button type="button" class="view-all-comments" data-comments="' + esc(postId) + '">View all ' +
        fmtCount(count) + ' comments</button>';
    }
    html += commentPreviewHtml(postId, latestCommentByPost[postId]);
    box.innerHTML = html;
  }
  function patchCommentCount(postId, count, latest) {
    if (!postId || typeof count !== 'number' || isNaN(count)) return;
    count = Math.max(0, count);
    commentCountByPost[postId] = count;
    if (latest) latestCommentByPost[postId] = latest;
    if (!count) delete latestCommentByPost[postId];
    var row = postRowsById[postId];
    if (row && row.post) row.post.commentCount = count;
    document.querySelectorAll('.card[data-id="' + postId + '"]').forEach(function (card) {
      card.querySelectorAll('[data-comments="' + postId + '"] .c').forEach(function (n) {
        n.textContent = fmtCount(count);
      });
      paintCommentPreview(card, postId, count);
    });
    if (commentsState.postId === postId) {
      commentsState.total = count;
      var title = document.getElementById('commentsTitle');
      if (title) title.textContent = 'Comments' + (count ? ' · ' + fmtCount(count) : '');
    }
  }

  function commentTextHtml(content) {
    // Replies start with the "@name" prefill; tint it like Instagram does.
    return esc(content).replace(/^(@[A-Za-z0-9_]+)/, '<span class="comments-mention">$1</span>');
  }
  function registerComment(c) {
    if (c && c.id) commentsState.byId[c.id] = c;
    (c && c.replies || []).forEach(registerComment);
  }
  function commentLikeHtml(c) {
    var liked = !!c.likedByMe;
    var count = Number(c.likeCount || 0);
    return '<div class="comments-like">' +
      '<button type="button" class="comments-like-btn' + (liked ? ' is-liked' : '') + '"' +
      ' data-comment-like="' + esc(c.id || '') + '" aria-pressed="' + (liked ? 'true' : 'false') + '"' +
      ' aria-label="' + (liked ? 'Unlike comment' : 'Like comment') + '">' + HEART_ICON + '</button>' +
      '<span class="comments-like-count">' + (count ? fmtCount(count) : '') + '</span></div>';
  }
  function commentRowHtml(c, pending) {
    var a = c.author || {};
    var name = esc(commentAuthorName(a));
    if (a.id) name = '<a class="comments-name" href="/profile.html?id=' + esc(a.id) + '">' + name + '</a>';
    var meta = '<span>' + esc(pending ? 'Posting…' : timeAgo(c.createdAt)) + '</span>';
    if (!pending) {
      meta += '<button type="button" class="comments-reply-btn" data-comment-reply="' + esc(c.id || '') + '">Reply</button>';
    }
    return '<div class="comments-row' + (c.parentId ? ' is-reply' : '') + (pending ? ' is-pending' : '') +
      '" data-comment-id="' + esc(c.id || '') + '" data-parent-id="' + esc(c.parentId || '') + '">' +
      '<img class="comments-av" src="' + esc(avatarFor(a)) + '" alt=""/>' +
      '<div class="comments-body"><div class="comments-line">' + name + badgesHtml(a) +
      '<span class="comments-text">' + commentTextHtml(c.content) + '</span></div>' +
      '<div class="comments-meta">' + meta + '</div></div>' +
      (pending ? '' : commentLikeHtml(c)) + '</div>';
  }
  function repliesToggleHtml(parentId, count, expanded) {
    if (!count) return '';
    var label = expanded ? 'Hide replies'
      : 'View ' + fmtCount(count) + (count === 1 ? ' reply' : ' replies');
    return '<button type="button" class="comments-replies-toggle" data-replies-toggle="' + esc(parentId) +
      '" aria-expanded="' + (expanded ? 'true' : 'false') + '">' + label + '</button>';
  }
  // One top-level comment plus its (collapsed by default) replies.
  function commentThreadHtml(c, pending) {
    var replies = c.replies || [];
    var count = Number(c.replyCount != null ? c.replyCount : replies.length);
    var expanded = !!commentsState.expanded[c.id];
    return '<div class="comments-thread" data-thread-id="' + esc(c.id || '') + '">' +
      commentRowHtml(c, !!pending) +
      repliesToggleHtml(c.id, count, expanded) +
      '<div class="comments-replies" data-replies-for="' + esc(c.id || '') + '"' + (expanded ? '' : ' hidden') + '>' +
      replies.map(function (r) { return commentRowHtml(r, false); }).join('') +
      '</div></div>';
  }
  // Keep a thread's "View N replies" toggle in step with the replies
  // actually in the DOM (optimistic adds/removes, live arrivals).
  function paintRepliesToggle(thread) {
    if (!thread) return;
    var box = thread.querySelector('.comments-replies');
    if (!box) return;
    var count = box.querySelectorAll('.comments-row').length;
    var expanded = !box.hidden;
    var old = thread.querySelector('.comments-replies-toggle');
    var html = repliesToggleHtml(thread.dataset.threadId, count, expanded);
    if (!html) { if (old) old.remove(); return; }
    if (old) {
      var tmp = document.createElement('div');
      tmp.innerHTML = html;
      old.replaceWith(tmp.firstChild);
    } else {
      box.insertAdjacentHTML('beforebegin', html);
    }
  }
  function setThreadExpanded(thread, expanded) {
    if (!thread) return;
    var box = thread.querySelector('.comments-replies');
    if (box) box.hidden = !expanded;
    if (expanded) commentsState.expanded[thread.dataset.threadId] = true;
    else delete commentsState.expanded[thread.dataset.threadId];
    paintRepliesToggle(thread);
  }
  function paintCommentLike(row, liked, count) {
    if (!row) return;
    var btn = row.querySelector('[data-comment-like]');
    var countEl = row.querySelector('.comments-like-count');
    if (btn) {
      btn.classList.toggle('is-liked', !!liked);
      btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
      btn.setAttribute('aria-label', liked ? 'Unlike comment' : 'Like comment');
    }
    if (countEl) countEl.textContent = count ? fmtCount(count) : '';
    var known = commentsState.byId[row.dataset.commentId];
    if (known) { known.likedByMe = !!liked; known.likeCount = count; }
  }
  function toggleCommentLike(btn) {
    var id = btn.getAttribute('data-comment-like');
    var row = btn.closest('.comments-row');
    if (!id || !row || btn.dataset.busy) return;
    if (!token) { openLogin(); return; }
    var known = commentsState.byId[id] || {};
    var prevLiked = btn.classList.contains('is-liked');
    var prevCount = Number(known.likeCount || 0);
    var nextLiked = !prevLiked;
    var nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));
    btn.dataset.busy = '1';
    paintCommentLike(row, nextLiked, nextCount);
    api('/community/comments/' + encodeURIComponent(id) + '/like', { method: 'POST' }).then(function (r) {
      delete btn.dataset.busy;
      if (!r.ok) throw new Error((r.d && r.d.message) || 'Failed');
      var d = r.d.data || {};
      paintCommentLike(row, !!d.liked, Number(d.likeCount || 0));
    }).catch(function (err) {
      delete btn.dataset.busy;
      paintCommentLike(row, prevLiked, prevCount);
      toast(err && err.message ? err.message : 'Network error', true);
    });
  }
  function setReplyTo(replyTo) {
    commentsState.replyTo = replyTo || null;
    var chip = document.getElementById('commentsReplyChip');
    var input = document.getElementById('commentsInput');
    if (chip) {
      chip.hidden = !replyTo;
      if (replyTo) {
        chip.querySelector('.comments-reply-chip-name').textContent =
          'Replying to ' + (replyTo.handle || replyTo.name || '');
      }
    }
    if (input) input.placeholder = replyTo ? 'Add a reply...' : (token ? 'Add a comment...' : 'Sign in to comment');
  }
  function startReply(commentId) {
    var c = commentsState.byId[commentId];
    if (!c) return;
    if (!token) { openLogin(); return; }
    var a = c.author || {};
    // Threads are one level: replying to a reply joins its parent thread,
    // and the @name prefill shows who is being answered.
    var handle = handleFor(a);
    setReplyTo({ parentId: c.parentId || c.id, name: commentAuthorName(a), handle: handle });
    var input = document.getElementById('commentsInput');
    var submit = document.getElementById('commentsSubmit');
    if (input) {
      var rest = input.value.replace(/^@[A-Za-z0-9_]+\s*/, '');
      input.value = handle + ' ' + rest;
      if (submit) submit.disabled = !input.value.trim();
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    }
  }
  function clearReplyTo() {
    var prev = commentsState.replyTo;
    setReplyTo(null);
    var input = document.getElementById('commentsInput');
    var submit = document.getElementById('commentsSubmit');
    // Drop an untouched "@name " prefill along with the chip.
    if (input && prev && input.value.trim() === prev.handle) {
      input.value = '';
      if (submit) submit.disabled = true;
    }
  }
  function commentsSkeletonHtml() {
    var row = '<div class="comments-skel" aria-hidden="true"><span class="comments-skel-av"></span>' +
      '<span class="comments-skel-lines"><i style="width:42%"></i><i style="width:78%"></i></span></div>';
    return row + row + row;
  }
  function commentsEmptyHtml() {
    return '<div class="comments-empty"><div class="comments-empty-ic">' + COMMENT_ICON + '</div>' +
      '<b>No comments yet</b><span>Start the conversation.</span></div>';
  }
  function paintCommentsHead(row) {
    var head = document.getElementById('commentsPostHead');
    if (!head) return;
    if (!row) { head.innerHTML = ''; return; }
    var p = row.post || row;
    var author = row.author || {};
    var caption = String(p.content || '').trim();
    head.innerHTML =
      '<img class="comments-av" src="' + esc(avatarFor(author)) + '" alt=""/>' +
      '<div class="comments-post-meta"><div class="comments-post-author">' +
      (author.id
        ? '<a href="/profile.html?id=' + esc(author.id) + '">' + esc(commentAuthorName(author)) + '</a>'
        : esc(commentAuthorName(author))) + badgesHtml(author) +
      '<span>' + esc(handleFor(author)) + (p.createdAt ? ' · ' + esc(timeAgo(p.createdAt)) : '') + '</span></div>' +
      (caption ? '<div class="comments-post-caption">' + esc(caption) + '</div>' : '') + '</div>';
  }

  function ensureCommentsModal() {
    var m = document.getElementById('commentsModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'commentsModal';
    m.className = 'modal-backdrop comments-backdrop';
    m.innerHTML =
      '<div class="modal comments-sheet" role="dialog" aria-modal="true" aria-labelledby="commentsTitle">' +
        '<div class="comments-handle" aria-hidden="true"></div>' +
        '<div class="comments-head"><b id="commentsTitle">Comments</b>' +
        '<button type="button" class="comments-close" id="commentsClose" aria-label="Close comments">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>' +
        '<div class="comments-post-head" id="commentsPostHead"></div>' +
        '<div class="comments-list" id="commentsList" aria-live="polite"></div>' +
        '<div class="comments-reply-chip" id="commentsReplyChip" hidden>' +
          '<span class="comments-reply-chip-name"></span>' +
          '<button type="button" class="comments-reply-chip-x" id="commentsReplyChipX" aria-label="Cancel reply">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>' +
        '</div>' +
        '<form class="comments-form" id="commentsForm">' +
          '<img class="comments-av comments-form-av" id="commentsFormAv" alt=""/>' +
          '<input id="commentsInput" type="text" maxlength="500" placeholder="Add a comment..." autocomplete="off" aria-label="Add a comment"/>' +
          '<button type="submit" id="commentsSubmit" disabled>Post</button>' +
        '</form>' +
      '</div>';
    document.body.appendChild(m);
    var sheet = m.querySelector('.comments-sheet');
    var list = m.querySelector('#commentsList');
    var input = m.querySelector('#commentsInput');
    var submit = m.querySelector('#commentsSubmit');

    m.addEventListener('click', function (e) { if (e.target === m) closeComments(); });
    m.querySelector('#commentsClose').addEventListener('click', function () { closeComments(); });
    input.addEventListener('input', function () { submit.disabled = !input.value.trim(); });
    m.querySelector('#commentsReplyChipX').addEventListener('click', function () {
      clearReplyTo();
      input.focus();
    });
    m.querySelector('#commentsForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text || !commentsState.postId) return;
      if (!token) { openLogin(); return; }
      var replyTo = commentsState.replyTo;
      input.value = '';
      submit.disabled = true;
      setReplyTo(null);
      submitComment(commentsState.postId, text, replyTo).then(function (ok) {
        if (!ok && !input.value) {
          input.value = text;
          submit.disabled = false;
          if (replyTo) setReplyTo(replyTo);
        }
        input.focus();
      });
    });
    list.addEventListener('scroll', function () {
      if (commentsState.hasMore && !commentsState.loading &&
          list.scrollTop + list.clientHeight >= list.scrollHeight - 240) {
        loadCommentsPage(false);
      }
    });
    list.addEventListener('click', function (e) {
      var likeBtn = e.target.closest('[data-comment-like]');
      if (likeBtn) { toggleCommentLike(likeBtn); return; }
      var replyBtn = e.target.closest('[data-comment-reply]');
      if (replyBtn) { startReply(replyBtn.getAttribute('data-comment-reply')); return; }
      var toggle = e.target.closest('[data-replies-toggle]');
      if (toggle) {
        var thread = toggle.closest('.comments-thread');
        var box = thread && thread.querySelector('.comments-replies');
        setThreadExpanded(thread, !!(box && box.hidden));
        return;
      }
      if (e.target.closest('#commentsLoadMore')) loadCommentsPage(false);
      if (e.target.closest('#commentsRetry')) loadCommentsPage(true);
    });
    // Swipe down from the handle/header dismisses the mobile bottom sheet.
    var dragY = null, dragDy = 0;
    function dragStart(e) {
      if (window.innerWidth > 760) return;
      dragY = e.touches[0].clientY; dragDy = 0;
      sheet.style.transition = 'none';
    }
    function dragMove(e) {
      if (dragY === null) return;
      dragDy = Math.max(0, e.touches[0].clientY - dragY);
      sheet.style.transform = 'translateY(' + dragDy + 'px)';
    }
    function dragEnd() {
      if (dragY === null) return;
      sheet.style.transition = '';
      sheet.style.transform = '';
      var shouldClose = dragDy > 90;
      dragY = null; dragDy = 0;
      if (shouldClose) closeComments();
    }
    [m.querySelector('.comments-handle'), m.querySelector('.comments-head')].forEach(function (el) {
      el.addEventListener('touchstart', dragStart, { passive: true });
      el.addEventListener('touchmove', dragMove, { passive: true });
      el.addEventListener('touchend', dragEnd);
      el.addEventListener('touchcancel', dragEnd);
    });
    return m;
  }

  function loadCommentsPage(reset) {
    var postId = commentsState.postId;
    var list = document.getElementById('commentsList');
    if (!postId || !list || commentsState.loading) return Promise.resolve();
    if (reset) { commentsState.offset = 0; commentsState.hasMore = true; }
    if (!commentsState.hasMore) return Promise.resolve();
    var seq = commentsState.seq;
    var offset = commentsState.offset;
    commentsState.loading = true;
    if (reset) list.innerHTML = commentsSkeletonHtml();
    else {
      var more = list.querySelector('#commentsLoadMore');
      if (more) { more.disabled = true; more.textContent = 'Loading…'; }
    }
    return api('/community/posts/' + encodeURIComponent(postId) +
      '/comments?limit=50&offset=' + offset).then(function (r) {
      if (seq !== commentsState.seq || postId !== commentsState.postId) return;
      commentsState.loading = false;
      if (!r.ok) {
        if (reset) {
          list.innerHTML = '<div class="comments-empty"><b>Could not load comments</b>' +
            '<span>' + esc((r.d && r.d.message) || 'Please try again.') + '</span>' +
            '<button type="button" class="comments-retry" id="commentsRetry">Retry</button></div>';
        } else {
          var btn = list.querySelector('#commentsLoadMore');
          if (btn) { btn.disabled = false; btn.textContent = 'Load more comments'; }
          toast('Could not load more comments', true);
        }
        return;
      }
      var d = r.d.data || {};
      var rows = d.comments || [];
      rows.forEach(registerComment);
      if (d.latest) registerComment(d.latest);
      var known = {};
      list.querySelectorAll('[data-thread-id]').forEach(function (n) { known[n.dataset.threadId] = true; });
      var html = rows.filter(function (c) { return !known[c.id]; })
        .map(function (c) { return commentThreadHtml(c); }).join('');
      if (reset) list.innerHTML = html || commentsEmptyHtml();
      else {
        var oldMore = list.querySelector('#commentsLoadMore');
        if (oldMore) oldMore.remove();
        if (html) list.insertAdjacentHTML('beforeend', html);
      }
      // Offset pages top-level threads; replies ride along nested.
      commentsState.offset = offset + rows.length;
      commentsState.hasMore = !!d.hasMore;
      patchCommentCount(postId, Number(d.total || 0),
        offset === 0 ? (d.latest || rows[0] || undefined) : undefined);
      if (commentsState.hasMore) {
        list.insertAdjacentHTML('beforeend',
          '<button type="button" class="comments-load-more" id="commentsLoadMore">Load more comments</button>');
      }
    }).catch(function () {
      if (seq !== commentsState.seq) return;
      commentsState.loading = false;
      if (reset) {
        list.innerHTML = '<div class="comments-empty"><b>Could not load comments</b><span>Network error.</span>' +
          '<button type="button" class="comments-retry" id="commentsRetry">Retry</button></div>';
      }
    });
  }

  function openComments(postId, row) {
    if (!postId) return;
    var m = ensureCommentsModal();
    var sheet = m.querySelector('.comments-sheet');
    var input = m.querySelector('#commentsInput');
    var submit = m.querySelector('#commentsSubmit');
    commentsState.seq += 1;
    commentsState.postId = postId;
    commentsState.row = row || postRowsById[postId] || null;
    commentsState.total = Number(commentCountByPost[postId] || 0);
    commentsState.offset = 0;
    commentsState.hasMore = true;
    commentsState.loading = false;
    commentsState.expanded = {};
    commentsState.byId = {};
    setReplyTo(null);
    if (!m.classList.contains('open')) {
      commentsState.lastFocus = document.activeElement;
      commentsState.prevOverflow = document.body.style.overflow || '';
    }
    paintCommentsHead(commentsState.row);
    var title = m.querySelector('#commentsTitle');
    title.textContent = 'Comments' + (commentsState.total ? ' · ' + fmtCount(commentsState.total) : '');
    var av = m.querySelector('#commentsFormAv');
    av.src = avatarFor(me || getUser() || {});
    av.style.display = token ? '' : 'none';
    input.value = '';
    input.placeholder = token ? 'Add a comment...' : 'Sign in to comment';
    submit.disabled = true;
    sheet.style.transform = '';
    m.classList.remove('closing');
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
    if (!commentsState.row) {
      api('/community/posts/' + encodeURIComponent(postId)).then(function (r) {
        if (!r.ok || commentsState.postId !== postId) return;
        commentsState.row = r.d.data;
        postRowsById[postId] = r.d.data;
        paintCommentsHead(r.d.data);
      }).catch(function () {});
    }
    loadCommentsPage(true);
    setTimeout(function () {
      if (window.innerWidth > 760) input.focus();
      else m.querySelector('#commentsClose').focus();
    }, 80);
  }

  function closeComments(instant) {
    var m = document.getElementById('commentsModal');
    if (!m || !m.classList.contains('open')) return;
    commentsState.seq += 1;
    var finish = function () {
      m.classList.remove('open');
      m.classList.remove('closing');
      var otherOpen = document.querySelector('.modal-backdrop.open');
      document.body.style.overflow = otherOpen ? 'hidden' : commentsState.prevOverflow;
      commentsState.postId = null;
      commentsState.row = null;
      setReplyTo(null);
      if (commentsState.lastFocus && commentsState.lastFocus.focus) commentsState.lastFocus.focus();
    };
    if (instant) { finish(); return; }
    m.classList.add('closing');
    setTimeout(finish, 200);
  }

  function submitComment(postId, text, replyTo) {
    if (!token) { openLogin(); return Promise.resolve(false); }
    var user = me || getUser() || {};
    var author = {
      id: user.id, firstName: user.firstName || 'You',
      lastName: user.lastName || '', profilePhoto: user.profilePhoto || null
    };
    var parentId = replyTo && replyTo.parentId ? replyTo.parentId : null;
    var temp = {
      id: 'temp-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      parentId: parentId, content: text, createdAt: new Date().toISOString(),
      author: author, likeCount: 0, likedByMe: false, replyCount: 0, replies: []
    };
    var prevCount = Number(commentCountByPost[postId] || 0);
    var prevLatest = latestCommentByPost[postId];
    var popupOpen = commentsState.postId === postId;
    var list = popupOpen ? document.getElementById('commentsList') : null;
    if (popupOpen) commentsState.pendingOwn += 1;
    patchCommentCount(postId, prevCount + 1, temp);
    var thread = null;
    if (list) {
      var empty = list.querySelector('.comments-empty');
      if (empty) empty.remove();
      if (parentId) {
        thread = list.querySelector('[data-thread-id="' + parentId + '"]');
      }
      if (thread) {
        // A reply lands under its parent, expanded so the poster sees it.
        var box = thread.querySelector('.comments-replies');
        box.insertAdjacentHTML('beforeend', commentRowHtml(temp, true));
        setThreadExpanded(thread, true);
        var pendingRow = box.querySelector('[data-comment-id="' + temp.id + '"]');
        if (pendingRow && pendingRow.scrollIntoView) {
          pendingRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      } else {
        list.insertAdjacentHTML('afterbegin', commentThreadHtml(temp, true));
        list.scrollTop = 0;
      }
    }
    var body = { content: text };
    if (parentId) body.parentId = parentId;
    return api('/community/posts/' + encodeURIComponent(postId) + '/comment', {
      method: 'POST', body: body
    }).then(function (r) {
      if (popupOpen) commentsState.pendingOwn = Math.max(0, commentsState.pendingOwn - 1);
      if (!r.ok) throw new Error((r.d && r.d.message) || 'Failed');
      var saved = r.d.data || {};
      var savedComment = {
        id: saved.id, parentId: saved.parentId || null,
        content: saved.content || text,
        createdAt: saved.createdAt || temp.createdAt, author: saved.author || author,
        likeCount: Number(saved.likeCount || 0), likedByMe: !!saved.likedByMe,
        replyCount: Number(saved.replyCount || 0), replies: saved.replies || []
      };
      registerComment(savedComment);
      if (list) {
        var pending = list.querySelector('[data-comment-id="' + temp.id + '"]');
        if (pending) {
          var tmp = document.createElement('div');
          tmp.innerHTML = commentRowHtml(savedComment, false);
          pending.replaceWith(tmp.firstChild);
          if (!savedComment.parentId) {
            var ownThread = list.querySelector('[data-thread-id="' + temp.id + '"]');
            if (ownThread) ownThread.dataset.threadId = savedComment.id;
            var ownBox = list.querySelector('[data-replies-for="' + temp.id + '"]');
            if (ownBox) ownBox.dataset.repliesFor = savedComment.id;
          }
        }
        if (thread) paintRepliesToggle(thread);
      }
      patchCommentCount(postId, Number(saved.commentCount || prevCount + 1), savedComment);
      return true;
    }).catch(function (err) {
      if (popupOpen) commentsState.pendingOwn = Math.max(0, commentsState.pendingOwn - 1);
      if (list) {
        var pending = list.querySelector('[data-comment-id="' + temp.id + '"]');
        if (pending) {
          var pendingThread = pending.closest('.comments-thread');
          if (parentId) pending.remove();
          else if (pendingThread) pendingThread.remove();
          else pending.remove();
        }
        if (thread) paintRepliesToggle(thread);
        if (!list.querySelector('.comments-row')) list.innerHTML = commentsEmptyHtml();
      }
      if (latestCommentByPost[postId] === temp) {
        if (prevLatest) latestCommentByPost[postId] = prevLatest;
        else delete latestCommentByPost[postId];
      }
      patchCommentCount(postId, prevCount);
      toast(err && err.message ? err.message : 'Network error', true);
      return false;
    });
  }

  // ── render a post card ──
  function renderPost(row, opts) {
    opts = opts || {};
    var full = !!opts.full;
    var p = row.post || row;
    var author = row.author || {};
    var isMine = me && me.id === (p.userId || author.id);
    var kind = kindCode(p.kind);
    var isClip = p.kind === 'REEL' || kind === 'CLIP';
    var med = primeMedia(row);
    var mArr = mediaOf(p);

    var el = document.createElement('div');
    el.className = 'card post-card' + (isClip ? ' reel-card' : '') + (full ? ' post-detail' : '');
    el.dataset.id = p.id;
    el.dataset.kind = kind;
    postRowsById[p.id] = row;
    commentCountByPost[p.id] = Number(p.commentCount || 0);
    if (row.comments && row.comments[0]) latestCommentByPost[p.id] = row.comments[0];
    var followBtn = '';
    if (token && !isMine) {
      followBtn = '<button class="follow' + (row.followingAuthor ? ' on' : '') + '" data-follow="' + esc(p.userId) + '">' + (row.followingAuthor ? 'Following' : 'Follow') + '</button>';
    } else if (isMine) {
      followBtn = '<button class="del" data-del="' + esc(p.id) + '">Delete</button>';
    }

    var mediaHtml = '';
    if (med && med.url) {
      if (med.type === 'video') {
        var poster = p.coverUrl && !isVideoUrl(p.coverUrl) ? ' poster="' + esc(p.coverUrl) + '"' : '';
        var mime = /\.webm(\?|$)/i.test(med.url) ? 'video/webm' : 'video/mp4';
        mediaHtml = '<div class="card-media' + (isClip ? ' reel' : '') + '">' +
          '<video class="clip-player" controls muted loop playsinline preload="metadata" disablepictureinpicture controlslist="nodownload"' + poster + ' style="max-height:680px;">' +
            '<source src="' + esc(clipSrc(med.url)) + '" type="' + mime + '">' +
          '</video>' +
          (isClip ? '<span class="kind-stamp">CLIP</span>' : '') + '</div>';
      } else {
        mediaHtml = '<div class="card-media"' + (mArr.length > 1 ? '' : '') + '>' +
          '<img src="' + esc(med.url) + '" loading="lazy" onerror="this.style.display=\'none\'" style="' + (kind === 'BARTER' ? 'aspect-ratio:1/1;object-fit:cover;' : '') + '"/>' +
          '<span class="kind-stamp">' + kind + '</span>' +
          (kind === 'BARTER' && p.wantText ? '<span class="price-stamp">Needs: ' + esc(p.wantText) + '</span>' : '') +
          '<div class="pv-overlay" style="position:absolute;inset:0;cursor:pointer;" data-open="' + esc(p.id) + '"></div></div>';
      }
    }

    // Work status sits directly on BARTER posts. People were requesting work
    // that was already finished or underway, so the state of the work behind
    // the post is stated on the post itself, and the offer button is replaced
    // with the reason it is closed.
    var ws = kind === 'BARTER' ? workStatusInfo(row.workStatus) : null;
    // My own offer state reads from my side: pending = waiting for them to
    // ACCEPT (deliver text only appears after acceptance).
    var myWs = null;
    if (kind === 'BARTER' && row.offerSent) {
      if (row.myOfferStatus === 'PENDING') myWs = { label: 'Offer sent', cls: 'pending', note: 'Waiting for them to accept' };
      else if (row.myOfferStatus === 'IN_PROGRESS') myWs = { label: 'Offer accepted', cls: 'busy', note: 'Accepted \u2014 time to deliver' };
    }
    var shownWs = myWs || ws;
    var workBar = shownWs ? '<div class="work-state ' + shownWs.cls + '" data-work-state="' + esc(p.id) + '"><span class="ws-dot"></span><span class="ws-label">' + esc(shownWs.label) + '</span>' +
      (shownWs.note ? '<span class="ws-note">' + esc(shownWs.note) + '</span>' : '') + '</div>' : '';
    // Every barter post states both sides of the trade: what is offered (the
    // post itself) and what the poster wants back. Older posts saved before
    // the field existed keep the row and the author gets a one-tap way to add
    // it, so a trade never reads as a one-sided offer.
    var needLine = '';
    if (kind === 'BARTER') {
      var needRow;
      if (p.wantText) {
        needRow = '<span class="barter-need-text">' + esc(p.wantText) + '</span>';
      } else if (isMine) {
        needRow = '<span class="barter-need-text">Not specified yet</span><button class="barter-need-add" data-addneed="' + esc(p.id) + '">Add what you need</button>';
      } else {
        needRow = '<span class="barter-need-text">Not specified yet - ask in the comments</span>';
      }
      needLine = '<div class="barter-need' + (p.wantText ? '' : ' barter-need-empty') + '">' +
        '<div class="barter-trade-head">The trade</div>' +
        '<div class="barter-trade-row offers"><span class="barter-need-label">Offers</span><span class="barter-need-text">' + esc(offerSummary(p, full)) + '</span></div>' +
        '<div class="barter-swap" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 10V3m0 0L8.5 6.5M12 3l3.5 3.5" stroke="#22C55E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 14v7m0 0-3.5-3.5M12 21l3.5-3.5" stroke="#6C3FE8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
        '<div class="barter-trade-row needs' + (p.wantText ? '' : ' empty') + '"><span class="barter-need-label">Needs</span>' + needRow + '</div>' +
        '</div>';
    }

    // optional action buttons below media (for BARTER)
    var cta = '';
    if (kind === 'BARTER' && token && !isMine) {
      cta = row.offerSent
        ? '<button type="button" class="big-cta offer-sent-cta" data-offer-sent="' + esc(p.id) + '" disabled aria-disabled="true">\u2713 Offer sent</button>'
        : ws && ws.closed
          ? '<div class="big-cta closed-cta">' + esc(ws.cta) + '</div>'
          : '<button class="big-cta" data-offer="' + esc(p.id) + '">Make an offer</button>';
    }

    var tagsHtml = (p.tags && p.tags.length) ? p.tags.map(function (t) { return '<a href="/explore.html?q=' + encodeURIComponent(t) + '">#' + esc(t) + '</a> '; }).join('') : '';

    var capText = p.content || '';
    var cutAt = capText.length;
    if (!full && capText.length > 120) {
      cutAt = 120;
      if (capText.charCodeAt(cutAt - 1) >= 0xD800 && capText.charCodeAt(cutAt - 1) <= 0xDBFF) cutAt = 119;
    }
    var capLong = capText.length > cutAt;
    var barterHead = isMine ? 'What you offer' : (author.firstName ? 'What ' + esc(author.firstName) + ' offers' : 'What they offer');
    var captionHead = (kind === 'BARTER') ? '<div class="barter-sec-label">' + barterHead + '</div>' : '';
    // On barter posts the heading already names who is offering, so the caption
    // below it is just the offer text instead of "Ajithwebsite".
    var captionName = (kind === 'BARTER') ? '' : '<b>' + esc(author.firstName || 'Hustler') + '</b>';
    var caption = '<div class="card-caption' + (kind === 'BARTER' ? ' barter-caption' : '') + '">' + captionHead + '<div>' + captionName + '<span class="cap-short">' + esc(capText.slice(0, cutAt)) + '</span>' + (capLong ? '<span class="cap-rest" style="display:none">' + esc(capText.slice(cutAt)) + '</span><span class="more" data-more="' + esc(p.id) + '"> · more</span>' : '') + '</div>' +
      (tagsHtml ? '<div class="tags">' + tagsHtml + '</div>' : '') + '</div>';

    var commentsHtml = commentPreviewHtml(p.id, (row.comments || [])[0]);
    var moreCmts = Number(p.commentCount || 0) > (full ? 0 : 1)
      ? '<button type="button" class="view-all-comments" data-comments="' + esc(p.id) + '">View all ' + fmtCount(p.commentCount) + ' comments</button>'
      : '';

    el.innerHTML =
      '<div class="card-head">' +
        '<img class="av" src="' + esc(avatarFor(author)) + '" alt=""/>' +
        '<div class="who"><a href="/profile.html?id=' + esc(author.id) + '"><div class="nm"><span class="nm-tx">' + esc(author.firstName || 'Hustler') + '</span>' + badgesHtml(author) + '</div>' +
        '<div class="meta">' + esc(handleFor(author)) + (author.city ? ' · ' + esc(author.city) : '') + '</div></a></div>' +
        followBtn +
      '</div>' +
      mediaHtml +
      workBar +
      '<div class="card-actions">' +
        '<button class="like' + (row.likedByMe ? ' liked' : '') + '" data-like="' + esc(p.id) + '">' + HEART_ICON + '<span class="c">' + fmtCount(p.likeCount) + '</span></button>' +
        '<button type="button" data-comments="' + esc(p.id) + '" aria-label="View comments">' + COMMENT_ICON + '<span class="c">' + fmtCount(p.commentCount) + '</span></button>' +
        '<span class="views" title="Views" aria-label="Views">' + EYE_ICON + '<span class="v" data-view-count="' + esc(p.id) + '">' + fmtCount(p.viewCount) + '</span><span class="lbl">views</span></span>' +
        '<button class="sp" data-share="' + esc(p.id) + '">' + SHARE_ICON + '</button>' +
      '</div>' +
      '<div class="card-likes">' + Number(p.likeCount || 0).toLocaleString('en-IN') + ' likes</div>' +
      caption +
      needLine +
      (cta ? '<div style="padding:0 16px 12px;">' + cta + '</div>' : '') +
      '<div class="card-comments">' + moreCmts + commentsHtml + '</div>' +
      '<div class="card-date">' + timeAgo(p.createdAt) + '</div>' +
      '<div class="card-comment-form"><input placeholder="Add a comment..." data-cmf="' + esc(p.id) + '"/><button data-cms="' + esc(p.id) + '">Post</button></div>';

    // Start visible clips muted and count each clip once per browser session.
    var player = el.querySelector('.card-media video');
    if (player) watchClip(player, p.id);
    watchImpression(el, p.id, opts);

    // like
    var likeBtn = el.querySelector('[data-like]');
    likeBtn.addEventListener('click', function () {
      if (!token) { openLogin(); return; }
      var b = likeBtn;
      if (b.dataset.busy) return; // ignore double-taps while in flight
      b.dataset.busy = '1';
      var wasLiked = b.classList.contains('liked');
      var prevCount = Number(p.likeCount || 0);
      var nextCount = Math.max(0, prevCount + (wasLiked ? -1 : 1));
      var likesRowEl = el.querySelector('.card-likes');
      function paint(liked, count) {
        b.classList.toggle('liked', liked);
        b.querySelector('.c').textContent = Number(count).toLocaleString('en-IN');
        if (likesRowEl) likesRowEl.textContent = Number(count).toLocaleString('en-IN') + ' likes';
      }
      // Optimistic: heart + count change instantly, server confirms after.
      paint(!wasLiked, nextCount);
      b.classList.remove('like-pop'); void b.offsetWidth; b.classList.add('like-pop');
      api('/community/posts/' + p.id + '/like', { method: 'POST' }).then(function (r) {
        delete b.dataset.busy;
        if (!r.ok) { paint(wasLiked, prevCount); toast(r.d.message || 'Failed', true); return; }
        var dd = r.d.data;
        p.likeCount = dd.likeCount;
        paint(dd.liked, dd.likeCount);
      }).catch(function () {
        delete b.dataset.busy;
        paint(wasLiked, prevCount);
        toast('Network error', true);
      });
    });
    var likesRow = el.querySelector('.card-likes');
    if (likesRow) {
      likesRow.style.cursor = 'pointer';
      likesRow.addEventListener('click', function () { openLikers(p.id); });
    }

    // open detail view
    el.querySelectorAll('[data-open="' + p.id + '"]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        if (e.target.closest('[data-del]') || e.target.closest('[data-order]') || e.target.closest('[data-bid]') || e.target.closest('[data-offer]')) return;
        if (e.target.closest('[data-cmf]') || e.target.closest('[data-cms]')) return;
        openPost(p.id);
      });
    });

    // comment
    var cmtIn = el.querySelector('[data-cmf]');
    var cmtBtn = el.querySelector('[data-cms]');
    function sendComment() {
      if (!token) { openLogin(); return; }
      var text = cmtIn.value.trim();
      if (!text || cmtBtn.disabled) return;
      cmtIn.value = '';
      cmtBtn.disabled = true;
      submitComment(p.id, text).then(function (ok) {
        cmtBtn.disabled = false;
        if (!ok && !cmtIn.value) cmtIn.value = text;
      });
    }
    if (cmtIn) cmtIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendComment(); });
    if (cmtBtn) cmtBtn.addEventListener('click', sendComment);

    // follow
    var fb = el.querySelector('[data-follow]');
    if (fb) fb.addEventListener('click', function () {
      if (!token) { openLogin(); return; }
      api('/community/users/' + p.userId + '/follow', { method: 'POST' }).then(function (r) {
        if (!r.ok) { toast(r.d.message || 'Failed', true); return; }
        fb.classList.toggle('on', r.d.data.following);
        fb.textContent = r.d.data.following ? 'Following' : 'Follow';
        toast(r.d.data.following ? 'Following ' + (author.firstName || '') : 'Unfollowed');
      });
    });

    // delete
    var del = el.querySelector('[data-del]');
    if (del) del.addEventListener('click', async function () {
      if (!(await ggConfirm({ title: 'Delete this post?', message: 'This cannot be undone.', okText: 'Delete', danger: true }))) return;
      api('/community/posts/' + p.id + '/delete', { method: 'POST' }).then(function (r) {
        if (!r.ok) { toast(r.d.message || 'Failed', true); return; }
        el.remove();
        toast('Post deleted');
      });
    });

    // offer → open dedicated composer child
    var offer = el.querySelector('[data-offer]');
    if (offer) offer.addEventListener('click', function () { if (!token) { openLogin(); return; } openOrderModal('BARTER', p); });

    // Let the author fill in what they want back on an older barter post
    // without deleting it and losing its likes, comments and views.
    var addNeed = el.querySelector('[data-addneed]');
    if (addNeed) addNeed.addEventListener('click', async function () {
      var v = await ggPrompt('What do you need in return?', 'e.g. A logo for my startup');
      if (!v || !v.trim()) return;
      addNeed.disabled = true;
      api('/community/posts/' + p.id, { method: 'PUT', body: { wantText: v.trim() } }).then(function (r) {
        addNeed.disabled = false;
        if (!r.ok) { toast(r.d.message || 'Could not save', true); return; }
        var box = addNeed.parentNode;
        box.classList.remove('barter-need-empty');
        box.innerHTML = '<span class="barter-need-label">Needs</span><span class="barter-need-text">' + esc(v.trim()) + '</span>';
        toast('Added what you need');
      });
    });

    // expand long caption
    var more = el.querySelector('[data-more]');
    if (more) more.addEventListener('click', function (e) { e.stopPropagation(); openPost(p.id); });
    // Tap anywhere on the card body (caption, trade box, media) opens the
    // full post; interactive controls keep their own actions.
    if (!full) {
      el.classList.add('post-tappable');
      el.addEventListener('click', function (e) {
        if (e.target.closest('button,a,input,textarea,select,video,.card-actions,.card-comment-form,.card-likes,[data-comments],[data-share]')) return;
        var sel = window.getSelection && window.getSelection();
        if (sel && String(sel).length > 0) return;
        openPost(p.id);
      });
    }

    return el;
  }

  function domComment(c, author) {
    var div = document.createElement('div');
    div.className = 'cmt';
    var a = author || {};
    var name = '<b>' + esc(a.firstName || 'hustler') + '</b>';
    if (a.id) name = '<a class="cmt-name" href="/profile.html?id=' + esc(a.id) + '">' + name + '</a>';
    div.innerHTML = name + ' ' + esc(c.content);
    return div;
  }

  // ── detail view (IG post/reel view) ──
  function closePostDetail() {
    var m = document.getElementById('postModal');
    if (m) m.classList.remove('open');
    document.body.style.overflow = '';
  }
  function openPost(postId) {
    var m = document.getElementById('postModal');
    if (!m) return;
    var viewCountPromise = notePostView(postId);
    var body = m.querySelector('.modal');
    m.classList.add('post-detail-backdrop');
    if (body) body.innerHTML = '<div class="post-detail-head"><b>Post</b><button type="button" class="post-detail-close" aria-label="Close">&times;</button></div><div class="post-detail-skel"><span></span><span></span><span></span></div>';
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
    var closeBtn = body && body.querySelector('.post-detail-close');
    if (closeBtn) closeBtn.addEventListener('click', closePostDetail);
    api('/community/posts/' + postId).then(function (r) {
      if (!r.ok) { if (body) body.innerHTML = '<div class="empty"><h3>Could not load</h3><p>' + esc(r.d.message || '') + '</p></div>'; return; }
      var containerEl = document.createElement('div');
      containerEl.className = 'post-detail-wrap';
      containerEl.innerHTML = '<div class="post-detail-head"><b>Post</b><button type="button" class="post-detail-close" aria-label="Close">&times;</button></div>';
      containerEl.appendChild(renderPost(r.d.data, { full: true }));
      if (body) {
        body.innerHTML = '';
        body.appendChild(containerEl);
        var cb = body.querySelector('.post-detail-close');
        if (cb) cb.addEventListener('click', closePostDetail);
      }
      viewCountPromise.then(function (n) { if (n !== null) patchViewCount(postId, n); });
    });
  }

  function shareUrlFor(pid) {
    return location.origin + '/explore.html?post=' + encodeURIComponent(pid);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return copyTextFallback(text); });
    }
    return Promise.resolve(copyTextFallback(text));
  }

  function copyTextFallback(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
  }

  var SHARE_ICONS = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-6.8 7.8L23.3 22h-6.3l-4.9-6.4L6.5 22H3.4l7.3-8.3L1 2h6.5l4.4 5.9L18.9 2zm-1.1 18h1.7L7.6 3.8H5.7L17.8 20z"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.4 20.4h-3.6v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9v5.7H9.3V9h3.4v1.6h.1c.5-.9 1.6-1.9 3.4-1.9 3.6 0 4.3 2.4 4.3 5.5v6.2zM5.3 7.4a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2zM7.1 20.4H3.6V9h3.5v11.4zM22.2 0H1.8C.8 0 0 .8 0 1.7v20.6C0 23.2.8 24 1.8 24h20.4c1 0 1.8-.8 1.8-1.7V1.7C24 .8 23.2 0 22.2 0z"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.9 4.4 19 19.1c-.2 1-.8 1.2-1.6.8l-4.5-3.3-2.2 2.1c-.2.2-.4.4-.9.4l.3-4.6 8.4-7.6c.4-.3-.1-.5-.6-.2L7.6 13.2 3.1 11.8c-1-.3-1-1 .2-1.4l17.4-6.7c.8-.3 1.5.2 1.2.7z"/></svg>',
    email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'
  };

  function closeShareSheet(m) {
    if (!m || !m.classList.contains('open')) return;
    m.classList.add('closing');
    setTimeout(function () { m.classList.remove('open'); m.classList.remove('closing'); document.body.style.overflow = ''; }, 200);
  }

  function openShareUrl(url, title, chatParam, preview) {
    var m = document.getElementById('shareSheet');
    if (!m) {
      m = document.createElement('div');
      m.id = 'shareSheet';
      m.className = 'modal-backdrop share-backdrop';
      m.innerHTML = '<div class="modal share-sheet" role="dialog" aria-modal="true" aria-label="Share"></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (e) { if (e.target === m) closeShareSheet(m); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeShareSheet(m); });
    }
    var body = m.querySelector('.modal');
    var hasNative = !!navigator.share;
    var shareText = (preview && preview.name ? (preview.kindLabel || 'Post') + ' by ' + preview.name + ' on Grit&Gigs' : 'Check this on Grit&Gigs');
    var enc = encodeURIComponent;
    var targets = [
      { id: 'shareChat', label: 'Send in chat', cls: 'chat', icon: SHARE_ICONS.chat },
      { href: 'https://wa.me/?text=' + enc(shareText + ' ' + url), label: 'WhatsApp', cls: 'whatsapp', icon: SHARE_ICONS.whatsapp },
      { href: 'https://twitter.com/intent/tweet?text=' + enc(shareText) + '&url=' + enc(url), label: 'X', cls: 'x', icon: SHARE_ICONS.x },
      { href: 'https://www.facebook.com/sharer/sharer.php?u=' + enc(url), label: 'Facebook', cls: 'facebook', icon: SHARE_ICONS.facebook },
      { href: 'https://www.linkedin.com/sharing/share-offsite/?url=' + enc(url), label: 'LinkedIn', cls: 'linkedin', icon: SHARE_ICONS.linkedin },
      { href: 'https://t.me/share/url?url=' + enc(url) + '&text=' + enc(shareText), label: 'Telegram', cls: 'telegram', icon: SHARE_ICONS.telegram },
      { href: 'mailto:?subject=' + enc(shareText) + '&body=' + enc(shareText + '\n' + url), label: 'Email', cls: 'email', icon: SHARE_ICONS.email, mail: true },
      { id: 'shareCopy', label: 'Copy link', cls: 'copy', icon: SHARE_ICONS.copy }
    ];
    if (hasNative) targets.push({ id: 'shareNative', label: 'More', cls: 'more', icon: SHARE_ICONS.more });
    var previewHtml = '';
    if (preview && preview.name) previewHtml = sharePreviewHtml(preview);
    var grid = targets.map(function (t) {
      var inner = '<span class="share-ico ' + t.cls + '">' + t.icon + '</span><span class="share-lbl">' + t.label + '</span>';
      if (t.href) return '<a class="share-opt" href="' + esc(t.href) + '"' + (t.mail ? '' : ' target="_blank" rel="noopener"') + '>' + inner + '</a>';
      return '<button type="button" class="share-opt" id="' + t.id + '">' + inner + '</button>';
    }).join('');
    body.innerHTML =
      '<div class="share-handle" aria-hidden="true"></div>' +
      '<div class="share-head"><b>' + esc(title) + '</b>' +
      '<button type="button" id="shareClose" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>' +
      previewHtml +
      '<div class="share-grid">' + grid + '</div>' +
      '<div class="share-url">' + esc(url) + '</div>';
    m.classList.remove('closing');
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
    document.getElementById('shareClose').addEventListener('click', function () { closeShareSheet(m); });
    // Swipe down on handle/head to dismiss (mobile bottom sheet).
    var startY = null;
    body.ontouchstart = function (e) { startY = e.touches[0].clientY; };
    body.ontouchmove = function (e) {
      if (startY === null) return;
      var dy = e.touches[0].clientY - startY;
      if (dy > 0 && body.scrollTop <= 0) body.style.transform = 'translateY(' + dy + 'px)';
    };
    body.ontouchend = function (e) {
      var dy = startY === null ? 0 : e.changedTouches[0].clientY - startY;
      body.style.transform = '';
      startY = null;
      if (dy > 90) closeShareSheet(m);
    };
    body.ontouchcancel = function () { body.style.transform = ''; startY = null; };
    var copyBtn = document.getElementById('shareCopy');
    copyBtn.addEventListener('click', function () {
      copyText(url).catch(function () {});
      copyBtn.querySelector('.share-ico').innerHTML = SHARE_ICONS.check;
      copyBtn.querySelector('.share-ico').classList.add('copied');
      copyBtn.querySelector('.share-lbl').textContent = 'Copied';
      toast('Link copied');
      setTimeout(function () { closeShareSheet(m); }, 850);
    });
    document.getElementById('shareChat').addEventListener('click', function () {
      closeShareSheet(m);
      location.href = '/messages.html?' + chatParam;
    });
    var nat = document.getElementById('shareNative');
    if (nat) nat.addEventListener('click', function () {
      if (nat.dataset.busy) return;
      nat.dataset.busy = '1';
      navigator.share({ title: 'Grit&Gigs', text: shareText, url: url })
        .catch(function () {}).then(function () { delete nat.dataset.busy; });
    });
  }

  function sharePreviewHtml(preview) {
    var avatar = preview.avatar || 'https://api.dicebear.com/9.x/initials/svg?seed=' + encodeURIComponent(preview.name) + '&backgroundColor=6C3FE8&textColor=ffffff';
    var thumb = '';
    if (preview.thumbType === 'video' && preview.thumb) thumb = '<video class="share-card-thumb" src="' + esc(preview.thumb) + '#t=0.1" muted playsinline preload="metadata"></video>';
    else if (preview.thumb) thumb = '<img class="share-card-thumb" src="' + esc(preview.thumb) + '" alt=""/>';
    else thumb = '<div class="share-card-thumb share-card-thumb-fallback">' + esc(preview.kindLabel || 'Post') + '</div>';
    return '<div class="share-card">' + thumb +
      '<div class="share-card-meta"><div class="share-card-author"><img class="share-card-av" src="' + esc(avatar) + '" alt=""/><b>' + esc(preview.name) + '</b></div>' +
      '<span class="share-card-kind">' + esc(preview.kindLabel || 'Post') + '</span>' +
      '<span class="share-card-text">' + esc((preview.text || '').slice(0, 90)) + ((preview.text || '').length > 90 ? '...' : '') + '</span></div></div>';
  }

  function postPreview(row) {
    var p = row && (row.post || row) || {};
    var author = (row && row.author) || {};
    var name = [author.firstName, author.lastName].filter(Boolean).join(' ') || author.handle || 'Member';
    var media = (p.media && p.media[0]) || null;
    var thumb = media && media.url ? media.url : '';
    var thumbType = '';
    if (media) {
      var t = String(media.type || '');
      thumbType = (/^video\//.test(t) || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(String(media.url || ''))) ? 'video' : 'image';
    }
    var kind = p.kind || 'POST';
    return { name: name, avatar: avatarFor(author), text: String(p.content || '').trim(), kindLabel: kindCode(kind), thumb: thumb, thumbType: thumbType };
  }

  // Slot the fetched preview into the already-open sheet instead of
  // re-rendering it (which flickered and reset button states).
  function insertSharePreview(preview) {
    var m = document.getElementById('shareSheet');
    if (!m || !m.classList.contains('open') || !preview || !preview.name) return;
    var body = m.querySelector('.modal');
    if (!body || body.querySelector('.share-card')) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = sharePreviewHtml(preview);
    var grid = body.querySelector('.share-grid');
    if (grid) body.insertBefore(tmp.firstChild, grid); else body.appendChild(tmp.firstChild);
  }

  function openShare(postId) {
    var url = shareUrlFor(postId);
    openShareUrl(url, 'Send post', 'share=' + encodeURIComponent(postId), null);
    api('/community/posts/' + encodeURIComponent(postId)).then(function (r) {
      if (!r.ok) return;
      insertSharePreview(postPreview(r.d.data));
    }).catch(function () {});
  }

  function openShareProfile(userId) {
    var url = location.origin + '/profile.html?id=' + encodeURIComponent(userId);
    openShareUrl(url, 'Share profile', 'shareprofile=' + encodeURIComponent(userId), null);
    api('/community/users/' + encodeURIComponent(userId)).then(function (r) {
      if (!r.ok) return;
      var u = (r.d.data && r.d.data.user) || {};
      var name = [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Member';
      insertSharePreview({ name: name, avatar: avatarFor(u), text: u.tagline || 'Grit&Gigs profile', kindLabel: 'Profile', thumb: u.profilePhoto || '', thumbType: u.profilePhoto ? 'image' : '' });
    }).catch(function () {});
  }

  function openLikers(postId) {
    var m = document.getElementById('likersModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'likersModal';
      m.className = 'modal-backdrop';
      m.innerHTML = '<div class="modal" style="max-width:420px;"></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('#likersClose')) m.classList.remove('open'); });
    }
    var body = m.querySelector('.modal');
    var likersHead = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;"><b style="font-size:16px;">Likes</b>' +
      '<button id="likersClose" aria-label="Close" style="flex:none;width:40px;height:40px;border:none;border-radius:50%;background:#F3EFFF;color:#6C3FE8;display:grid;place-items:center;cursor:pointer;"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';
    body.innerHTML = likersHead + '<div class="loading">Loading…</div>';
    m.classList.add('open');
    api('/community/posts/' + postId + '/likers').then(function (r) {
      if (!r.ok) { body.innerHTML = likersHead + '<div class="empty"><h3>Could not load</h3><p>' + esc(r.d.message || '') + '</p></div>'; return; }
      var d = r.d.data || {};
      var users = d.users || [];
      if (!users.length) {
        body.innerHTML = likersHead + '<div class="empty"><h3>No likes yet</h3><p>Be the first to like this post.</p></div>';
        return;
      }
      var html = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">' +
        '<b style="font-size:16px;">' + Number(d.total || users.length).toLocaleString('en-IN') + ' likes</b>' +
        '<button id="likersClose" aria-label="Close" style="flex:none;width:40px;height:40px;border:none;border-radius:50%;background:#F3EFFF;color:#6C3FE8;display:grid;place-items:center;cursor:pointer;"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';
      users.forEach(function (u) {
        html += '<a data-liker href="/profile.html?id=' + esc(u.id) + '" style="display:flex;align-items:center;gap:10px;padding:8px 6px;border-radius:10px;text-decoration:none;color:inherit;">' +
          '<img src="' + esc(avatarFor(u)) + '" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex:none;"/>' +
          '<span style="min-width:0;"><b>' + esc((u.firstName || 'Hustler') + ' ' + (u.lastName || '')) + '</b>' + badgesHtml(u) +
          '<div style="font-size:12.5px;color:var(--ink-2,#6B6780);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(u.city ? u.city : handleFor(u)) + '</div></span></a>';
      });
      body.innerHTML = html;
      var cl = document.getElementById('likersClose');
      if (cl) cl.addEventListener('click', function () { m.classList.remove('open'); });
      body.querySelectorAll('a[data-liker]').forEach(function (a) {
        a.addEventListener('click', function () { m.classList.remove('open'); });
      });
    });
  }

  // Flip every visible CTA for a post to the disabled "Offer sent" state
  // right after sending (feed card + detail modal), and remember it on the
  // cached row so re-renders keep it without a reload.
  function markOfferSent(postId) {
    if (!postId) return;
    if (postRowsById[postId]) { postRowsById[postId].offerSent = true; postRowsById[postId].myOfferStatus = 'PENDING'; }
    document.querySelectorAll('[data-work-state="' + postId + '"]').forEach(function (bar) {
      bar.className = 'work-state pending';
      bar.innerHTML = '<span class="ws-dot"></span><span class="ws-label">Offer sent</span><span class="ws-note">Waiting for them to accept</span>';
    });
    document.querySelectorAll('[data-offer="' + postId + '"]').forEach(function (b) {
      b.textContent = '\u2713 Offer sent';
      b.classList.add('offer-sent-cta');
      b.disabled = true;
      b.setAttribute('aria-disabled', 'true');
      b.removeAttribute('data-offer');
      b.setAttribute('data-offer-sent', postId);
    });
  }


  // ── Paid Gig / Proof Bid ──
  function gigBudget(g){return Math.round(Number(g.budgetMax||g.budgetMin||0));}
  function gigNet(g){var b=gigBudget(g);return b-Math.round(b*7/100);}
  function gigStatus(g){return {OPEN:'Open for Proof Bids',IN_PROGRESS:'Escrow protected · In progress',DELIVERED:'Delivered · Awaiting approval',REVISION_REQUESTED:'Revision requested',COMPLETED:'Completed · Paid',CANCELLED:'Cancelled'}[g.status]||g.status;}
  function gigTimeline(g){var step={OPEN:1,IN_PROGRESS:2,DELIVERED:3,REVISION_REQUESTED:3,COMPLETED:4}[g.status]||1;var labels=['Posted','Escrow','Delivered','Paid'];return '<div class="gig-timeline" aria-label="Gig status">'+labels.map(function(l,i){return (i?'<i class="'+(step>i?'done':'')+'"></i>':'')+'<span class="'+(step>i?'done':'')+'">'+l+'</span>';}).join('')+'</div>';}
  function renderGig(g){
    var el=document.createElement('article');el.className='card gig-card';el.dataset.gigId=g.id;
    var author=g.user||{};var bids=g._count?g._count.bids:(g.bids||[]).length;var mine=me&&me.id===g.userId;
    var cta=g.status!=='OPEN'?'View gig':mine?'View Proof Bids ('+bids+')':g._userBid?'Proof Bid sent':'Send Proof Bid';
    el.innerHTML='<div class="gig-top"><span class="gig-badge">● PAID GIG · FIXED BUDGET</span><span class="gig-status">'+esc(gigStatus(g))+'</span></div>'
      +'<h3 class="gig-title">'+esc(g.title)+'</h3><p class="gig-desc">'+esc(String(g.description||'').slice(0,220))+'</p>'
      +'<div class="gig-trust"><div><small>Client budget</small><b>₹'+fmtCount(gigBudget(g))+'</b><span>Fixed — no price bidding</span></div><div><small>Escrow protected</small><b>Wallet hold</b><span>Money held before work starts</span></div><div><small>Freelancer receives</small><b>₹'+fmtCount(gigNet(g))+' · 93%</b><span>7% platform fee, charged once</span></div></div>'
      +'<div class="gig-meta"><span>'+esc(g.category||'General')+'</span>'+(g.skills?'<span>'+esc(g.skills)+'</span>':'')+'<span>'+bids+' Proof Bid'+(bids===1?'':'s')+'</span><span>by '+esc(author.firstName||'Client')+'</span></div>'
      +gigTimeline(g)+'<button type="button" class="gig-cta" '+(g._userBid&&g.status==='OPEN'&&!mine?'disabled':'')+'>'+esc(cta)+'</button>';
    el.querySelector('.gig-cta').addEventListener('click',function(){openGig(g.id);});
    return el;
  }
  function ensureGigModal(){var m=document.getElementById('gigModal');if(m)return m;m=document.createElement('div');m.className='modal-backdrop';m.id='gigModal';m.style.overflowY='auto';m.innerHTML='<div class="modal" style="max-width:680px"><div id="gigBody">Loading…</div></div>';document.body.appendChild(m);m.addEventListener('click',function(e){if(e.target===m)m.classList.remove('open');});return m;}
  function openGig(id){
    if(!token){openLogin();return;}
    var m=ensureGigModal(),body=document.getElementById('gigBody');m.classList.add('open');body.innerHTML='<div class="loading">Loading gig…</div>';
    api('/projects/'+encodeURIComponent(id)).then(function(r){
      if(!r.ok){body.innerHTML='<div class="empty"><h3>Could not load gig</h3><p>'+esc(r.d.message||'')+'</p></div>';return;}
      var g=r.d.data.project,mine=me&&me.id===g.userId,accepted=(g.bids||[]).filter(function(b){return b.id===g.acceptedBidId;})[0];
      var html='<div class="gig-top"><span class="gig-badge">● PAID GIG · ESCROW PROTECTED</span><button type="button" id="gigClose" aria-label="Close" style="border:0;background:#F3EEFF;color:#5327C9;width:38px;height:38px;border-radius:50%;font-size:18px;cursor:pointer">×</button></div>'
        +'<h3 class="gig-title">'+esc(g.title)+'</h3><p class="gig-desc">'+esc(g.description)+'</p>'
        +'<div class="gig-trust"><div><small>Fixed budget</small><b>₹'+fmtCount(gigBudget(g))+'</b><span>No price bidding</span></div><div><small>Platform fee</small><b>7%</b><span>Charged once on release</span></div><div><small>Freelancer gets</small><b>₹'+fmtCount(gigNet(g))+'</b><span>93% to wallet · withdraw to UPI</span></div></div>'
        +'<div class="gig-status" style="display:inline-block">'+esc(gigStatus(g))+'</div>'+gigTimeline(g);
      if(g.status==='OPEN'&&!mine&&!g._userBid){
        html+='<h4 style="margin:20px 0 4px">Send a Proof Bid</h4><div class="sub">Don’t bid price. Bid proof.</div>'
          +'<div class="fld"><label>Your proof</label><textarea id="gigProof" rows="4" placeholder="Sample work, result, portfolio link, or why you can deliver this…"></textarea></div>'
          +'<div class="fld-row"><div class="fld"><label>Delivery days</label><input id="gigDays" type="number" min="1" max="30" value="3"></div><div class="fld"><label>Revisions</label><input id="gigRevs" type="number" min="0" max="10" value="2"></div></div>'
          +'<div class="err" id="gigErr"></div><button class="gig-cta" id="gigBidSubmit">Send Proof Bid · ₹'+fmtCount(gigBudget(g))+' fixed</button>';
      }
      html+='<h4 style="margin:22px 0 8px">Proof Bids ('+(g.bids||[]).length+')</h4>';
      if(!(g.bids||[]).length)html+='<p class="gig-desc">No Proof Bids yet.</p>';
      (g.bids||[]).forEach(function(b){var u=b.user||{};var score=u.gritScore?u.gritScore+'/900':(u.gritTier||'GritScore not public');
        html+='<div class="gig-bid"><div class="gig-bid-head"><b>'+esc([u.firstName,u.lastName].filter(Boolean).join(' ')||'Freelancer')+'</b><span class="gig-score">GritScore '+esc(score)+'</span></div><p class="gig-proof">'+esc(b.proposal)+'</p><div class="gig-meta"><span>'+esc(b.deliveryDays||'-')+' day delivery</span><span>'+esc(b.revisions||0)+' revisions</span><span>'+esc(b.status)+'</span></div>'
          +(mine&&g.status==='OPEN'&&b.status==='PENDING'?'<button class="gig-cta" data-accept-bid="'+esc(b.id)+'">Accept · Hold ₹'+fmtCount(gigBudget(g))+' in escrow</button>':'')+'</div>';});
      if(accepted&&me&&accepted.userId===me.id&&(g.status==='IN_PROGRESS'||g.status==='REVISION_REQUESTED')){
        html+='<h4 style="margin:20px 0 8px">Deliver work</h4><div class="fld"><label>Delivery note / link</label><textarea id="gigDelivery" rows="3" placeholder="Paste delivery link and note…"></textarea></div><button class="gig-cta" id="gigDeliver">Mark delivered</button>';
      }
      if(mine&&g.status==='DELIVERED'){
        html+='<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px"><button class="gig-cta" id="gigApprove" style="flex:1">Approve & release ₹'+fmtCount(gigNet(g))+'</button><button class="ghost" id="gigRevision" style="flex:1;min-height:48px;border-radius:14px">Request revision</button></div><p class="gig-desc" style="margin-top:8px">Release credits the freelancer wallet after the one-time 7% platform fee.</p>';
      }
      body.innerHTML=html;
      document.getElementById('gigClose').addEventListener('click',function(){m.classList.remove('open');});
      var submit=document.getElementById('gigBidSubmit');
      if(submit)submit.addEventListener('click',function(){submit.disabled=true;api('/projects/'+g.id+'/bids',{method:'POST',body:{proposal:document.getElementById('gigProof').value,deliveryDays:Number(document.getElementById('gigDays').value),revisions:Number(document.getElementById('gigRevs').value)}}).then(function(x){if(!x.ok){document.getElementById('gigErr').textContent=x.d.message||'Failed';submit.disabled=false;return;}toast('Proof Bid sent');openGig(g.id);});});
      body.querySelectorAll('[data-accept-bid]').forEach(function(btn){btn.addEventListener('click',function(){btn.disabled=true;btn.textContent='Holding escrow…';api('/projects/bids/'+btn.dataset.acceptBid+'/accept',{method:'PUT'}).then(function(x){if(!x.ok){toast(x.d.message||'Could not accept',true);btn.disabled=false;btn.textContent='Accept Proof Bid';return;}toast('Escrow protected. Work started.');openGig(g.id);});});});
      var deliver=document.getElementById('gigDeliver');
      if(deliver)deliver.addEventListener('click',function(){deliver.disabled=true;api('/projects/'+g.id+'/mark-complete',{method:'POST',body:{description:document.getElementById('gigDelivery').value}}).then(function(x){toast(x.ok?'Delivered. Client can approve now.':(x.d.message||'Failed'),!x.ok);if(x.ok)openGig(g.id);else deliver.disabled=false;});});
      var approve=document.getElementById('gigApprove');
      if(approve)approve.addEventListener('click',function(){approve.disabled=true;api('/projects/'+g.id+'/release-payment',{method:'POST'}).then(function(x){toast(x.ok?'Payment released to freelancer wallet.':(x.d.message||'Failed'),!x.ok);if(x.ok)openGig(g.id);else approve.disabled=false;});});
      var revision=document.getElementById('gigRevision');
      if(revision)revision.addEventListener('click',function(){var note=prompt('What should be revised?');if(!note)return;api('/projects/'+g.id+'/request-revision',{method:'POST',body:{revisionNote:note}}).then(function(x){toast(x.ok?'Revision requested.':(x.d.message||'Failed'),!x.ok);if(x.ok)openGig(g.id);});});
    }).catch(function(){body.innerHTML='<div class="empty"><h3>Network error</h3></div>';});
  }

  // ── offer modal ──
  // Only feed.html ships #orderModal markup. Explore/Profile render the same
  // "Make an offer" buttons, so inject + wire the identical modal there
  // instead of silently doing nothing.
  function ensureOrderModal() {
    var m = document.getElementById('orderModal');
    if (m) return m;
    m = document.createElement('div');
    m.className = 'modal-backdrop';
    m.id = 'orderModal';
    m.innerHTML = '<div class="modal">'
      + '<h3 id="orderTitle">Order</h3>'
      + '<div class="sub">Send your requirements — you\'ll get updates and revisions here.</div>'
      + '<div class="fld"><label>Requirements</label><textarea id="orderReq" rows="5" placeholder="Describe what you need…"></textarea></div>'
      + '<div class="fld" id="orderAmtRow"><label>Amount (₹)</label><input type="number" id="orderAmt" placeholder="₹"/></div>'
      + '<div class="err" id="orderErr"></div>'
      + '<div class="actions"><button class="ghost" id="orderCancel">Cancel</button>'
      + '<button class="primary" id="orderSubmit">Send</button></div></div>';
    document.body.appendChild(m);
    document.getElementById('orderCancel').addEventListener('click', function () { m.classList.remove('open'); });
    m.addEventListener('click', function (e) { if (e.target === m) m.classList.remove('open'); });
    document.getElementById('orderSubmit').addEventListener('click', function () {
      var postId = m.dataset.post;
      var req = document.getElementById('orderReq').value.trim();
      var err = document.getElementById('orderErr');
      if (!postId) { err.textContent = 'Could not find that post. Refresh and try again.'; toast('Could not find that post', true); return; }
      if (!req) { err.textContent = 'Tell them what you need.'; return; }
      var amt = Number(document.getElementById('orderAmt').value);
      var btn = this;
      btn.disabled = true;
      var body = { content: req };
      if (amt > 0) body.amount = amt;
      api('/community/posts/' + postId + '/order', { method: 'POST', body: body }).then(function (r) {
        btn.disabled = false;
        if (!r.ok) {
          if (r.status === 409 || /already have an active request/i.test(r.d.message || '')) { markOfferSent(postId); m.classList.remove('open'); toast('Offer already sent'); return; }
          err.textContent = r.d.message || 'Failed'; toast(r.d.message || 'Could not send your offer', true); return;
        }
        markOfferSent(postId);
        m.classList.remove('open');
        document.getElementById('orderReq').value = '';
        document.getElementById('orderAmt').value = '';
        err.textContent = '';
        toast('Sent to the creator!');
      }).catch(function () { btn.disabled = false; err.textContent = 'Network error'; toast('Network error — offer not sent', true); });
    });
    return m;
  }
  function openOrderModal(kind, post) {
    if (!post || !post.id) { toast('Could not open the offer form for this post', true); return; }
    var m = ensureOrderModal();
    if (!m) { toast('Could not open the offer form', true); return; }
    var t = document.getElementById('orderTitle');
    var f1 = document.getElementById('orderReq');
    if (t) t.textContent = 'Propose barter';
    if (f1) f1.placeholder = 'What you can offer in exchange…';
    m.dataset.kind = kind;
    m.dataset.post = post.id;
    m.dataset.amt = '';
    var amtRow = document.getElementById('orderAmtRow');
    if (amtRow) amtRow.style.display = 'none';
    var amt = document.getElementById('orderAmt');
    if (amt) amt.value = '';
    var errEl = document.getElementById('orderErr');
    if (errEl) errEl.textContent = '';
    m.classList.add('open');
    if (f1) f1.focus();
  }

  // ── login / register / verify flows ──
  var loginSubmit = document.getElementById('loginSubmit');
  if (loginSubmit) {
    loginSubmit.addEventListener('click', function () {
      var email = document.getElementById('loginEmail').value.trim();
      var pass = document.getElementById('loginPass').value;
      var errEl = document.getElementById('loginErr');
      if (!email || !pass) { errEl.textContent = 'Email and password required.'; return; }
      errEl.textContent = 'Signing in…';
      loginSubmit.disabled = true;
      fetch(API + '/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, password: pass }),
      }).then(function (r) { return r.json(); }).then(function (d) {
        loginSubmit.disabled = false;
        if (!d.success) { errEl.textContent = d.message || 'Login failed.'; return; }
        var u = d.data.user;
        setSession(d.data.accessToken, d.data.refreshToken, u);
        toast('Welcome back, ' + (u.firstName || 'hustler') + '!');
        closeModals();
        refreshAuthedUI();
        setupProfile();
      }).catch(function () { loginSubmit.disabled = false; errEl.textContent = 'Network error. Try again.'; });
    });
  }

  var regSubmit = document.getElementById('regSubmit');
  if (regSubmit) {
    regSubmit.addEventListener('click', function () {
      var fName = document.getElementById('regFirst').value.trim();
      var lName = document.getElementById('regLast').value.trim();
      var email = document.getElementById('regEmail').value.trim();
      var phone = document.getElementById('regPhone').value.trim();
      var pass = document.getElementById('regPass').value;
      var errEl = document.getElementById('regErr');
      if (!fName || !lName || !email || !phone || pass.length < 8) { errEl.textContent = !phone ? 'Phone number is required to create your account.' : 'All fields required — password 8+ characters.'; return; }
      if (phone.replace(/\D/g, '').length < 8) { errEl.textContent = 'Enter a valid phone number (8-15 digits).'; return; }
      errEl.textContent = 'Creating your account…';
      regSubmit.disabled = true;
      fetch(API + '/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName: fName, lastName: lName, email: email, phone: phone, password: pass }),
      }).then(function (r) { return r.json(); }).then(function (d) {
        regSubmit.disabled = false;
        if (!d.success) { errEl.textContent = d.message || 'Registration failed.'; return; }
        localStorage.setItem('signup_email', email);
        localStorage.setItem('signup_token', d.data.signupToken);
        document.getElementById('verifyEmail').textContent = email;
        document.getElementById('registerModal').classList.remove('open');
        document.getElementById('verifyModal').classList.add('open');
      }).catch(function () { regSubmit.disabled = false; errEl.textContent = 'Network error. Try again.'; });
    });
  }
  var verifySubmit = document.getElementById('verifySubmit');
  if (verifySubmit) {
    verifySubmit.addEventListener('click', function () {
      var otp = document.getElementById('verifyOtp').value.trim();
      var email = localStorage.getItem('signup_email') || '';
      var signupToken = localStorage.getItem('signup_token') || '';
      var errEl = document.getElementById('verifyErr');
      if (!otp) { errEl.textContent = 'Enter the 6-digit code.'; return; }
      errEl.textContent = 'Verifying…';
      verifySubmit.disabled = true;
      fetch(API + '/auth/verify-signup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, otp: otp, signupToken: signupToken }),
      }).then(function (r) { return r.json(); }).then(function (d) {
        verifySubmit.disabled = false;
        if (!d.success) { errEl.textContent = d.message || 'Verification failed.'; return; }
        localStorage.removeItem('signup_email');
        localStorage.removeItem('signup_token');
        document.getElementById('verifyModal').classList.remove('open');
        if (d.data && d.data.refreshToken) {
          try { localStorage.setItem('gg_next_steps_feed', '1'); localStorage.setItem('gg_gs_tip', '1'); } catch (e) {}
          setSession(d.data.accessToken, d.data.refreshToken, d.data.user);
          toast('Verified — you are in!');
          refreshAuthedUI();
          setupProfile();
        } else {
          var fld = document.getElementById('loginEmail');
          if (fld) fld.value = email;
          toast('Account verified. Sign in with your password.');
        }
      }).catch(function () { verifySubmit.disabled = false; errEl.textContent = 'Network error. Try again.'; });
    });
  }

  // ── transactions icon + profile dropdown (authed nav) ──
  function buildTopnavDropdown() {
    var ic = document.querySelector('.icons');
    if (!ic) return;
    // wallet icon (idempotent)
    if (!ic.querySelector('a[href="/wallet.html"]')) {
      var w = document.createElement('a');
      w.href = '/wallet.html';
      w.title = 'Transactions';
      w.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21Z"/><path d="M9 8h6M9 12h6"/></svg>';
      var anchor = ic.querySelector('#navProfile') || ic.lastElementChild;
      ic.insertBefore(w, anchor);
    }
    var p = document.getElementById('navProfile');
    if (!p) return;
    var wrap = p.parentNode && p.parentNode.classList && p.parentNode.classList.contains('ddwrap') ? p.parentNode : null;
    var menu = document.getElementById('profileDd');
    if (!wrap) {
      wrap = document.createElement('span');
      wrap.className = 'ddwrap';
      wrap.style.position = 'relative';
      menu = document.createElement('div');
      menu.className = 'ddmenu';
      menu.id = 'profileDd';
      wrap.appendChild(menu);
      p.parentNode.insertBefore(wrap, p);
      wrap.appendChild(p);
      p.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        wrap.classList.toggle('open');
      });
      document.addEventListener('click', function (e) {
        if (wrap && !wrap.contains(e.target)) wrap.classList.remove('open');
      });
    }
    if (!menu) menu = wrap.querySelector('.ddmenu');
    if (token && me) {
      menu.innerHTML =
        '<div class="dd-head">' +
        '<img class="av" src="' + avatarFor(me) + '" alt=""/>' +
        '<div><div class="nm">' + esc(me.firstName || 'Hustler') + '</div>' +
        '<div class="ct">' + esc(handleFor(me)) + '</div></div>' +
        '</div>' +
        '<a class="dd-item" href="/profile.html?id=' + esc(me.id) + '" data-go="/profile.html?id=' + esc(me.id) + '"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-3.6 4.5-5 8-5s6.5 1.4 8 5"/></svg>View profile</a>' +
        '<a class="dd-item" href="/wallet.html"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21Z"/><path d="M9 8h6M9 12h6"/></svg>Transactions</a>' +
        '<a class="dd-item" href="/orders.html"><svg viewBox="0 0 24 24"><path d="M21 8.2 12 3 3 8.2v7.6L12 21l9-5.2Z"/><path d="M3.3 8.3 12 13.3l8.7-5"/><path d="M12 13.3V21"/></svg>Orders</a>' +
        '<a class="dd-item" href="/settings.html"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/></svg>Settings</a>' +
        '<div class="dd-sep"></div>' +
        '<button class="dd-item dd-logout" id="ddLogout"><svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>Log out</button>';
      menu.querySelectorAll('a.dd-item[data-go]').forEach(function (x) {
        x.addEventListener('click', function (e) {
          e.preventDefault();
          var go = x.getAttribute('data-go');
          if (go) location.href = go;
        });
      });
      var lo2 = menu.querySelector('#ddLogout');
      if (lo2) lo2.addEventListener('click', function () {
        clearSession(); toast('Logged out'); refreshAuthedUI(); if (location.pathname === '/feed' || location.pathname === '/feed.html') location.reload();
      });
    } else {
      menu.innerHTML = '<button class="dd-item dd-signin" id="ddSignIn">Sign in</button>';
      var si2 = menu.querySelector('#ddSignIn');
      if (si2) si2.addEventListener('click', function () { openLogin(); });
    }
  }

  // ── rail / user chip ──
  function refreshAuthedUI() {
    token = getToken();
    me = getUser();
    buildTopnavDropdown();
    var rail = document.getElementById('railUser');
    if (rail) {
      if (token && me) {
        rail.innerHTML =
          '<a class="rail-user" href="/profile.html?id=' + esc(me.id) + '"><img class="av" src="' + esc(avatarFor(me)) + '" alt=""/><div><div class="nm">' + esc(me.firstName || 'Hustler') + '</div><div class="ct">' + esc(handleFor(me)) + '</div></div></a>' +
          '<button class="rail-logout" id="logoutBtn"><svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>Log out</button>';
        var lo = document.getElementById('logoutBtn');
        if (lo) lo.addEventListener('click', function () { clearSession(); toast('Logged out'); refreshAuthedUI(); if (location.pathname === '/feed' || location.pathname === '/feed.html') location.reload(); });
      } else {
        rail.innerHTML = '<p style="font-size:14px;color:var(--ink-2);margin:0;">Join the hustle — like, comment, hire, and grow.</p><button class="rail-signin" id="railSignIn">Sign in</button>';
        var si = document.getElementById('railSignIn');
        if (si) si.addEventListener('click', function () { openLogin(); });
      }
    }
    var navAv = document.getElementById('navAv');
    if (navAv) {
      if (token && me) navAv.src = avatarFor(me);
      else navAv.src = 'https://api.dicebear.com/9.x/initials/svg?seed=grit&backgroundColor=f0eaff&textColor=6c3fe8';
    }
    refreshUnreadBadges();
    if (window.__ggFeedSocketReady) connectSocket();
    if (typeof window.onAuthed === 'function') window.onAuthed(token, me);
  }

  // ── Messages + Inbox unread badges ──
  // One shared counter for every app page. The server is the source of
  // truth: Messages = unread chats + pending incoming requests, Inbox =
  // unread notifications. Socket events trigger a debounced recount so a
  // live message/notification updates the exact number without a reload.
  var unreadBadgeTimer = null;
  var unreadBadgeLoading = false;
  var unreadBadgePending = false;
  function setNavBadge(id, count) {
    var el = document.getElementById(id);
    if (!el) return;
    var n = Math.max(0, Number(count) || 0);
    el.textContent = n > 99 ? '99+' : String(n);
    el.style.display = n > 0 ? 'grid' : 'none';
  }
  function loadUnreadBadge() {
    if (!getToken()) {
      setNavBadge('msgBadge', 0);
      setNavBadge('notifBadge', 0);
      return Promise.resolve();
    }
    if (unreadBadgeLoading) { unreadBadgePending = true; return Promise.resolve(); }
    unreadBadgeLoading = true;
    return Promise.all([
      api('/messages/unread-count').catch(function () { return null; }),
      api('/community/notifications?limit=1').catch(function () { return null; })
    ]).then(function (results) {
      var msg = results[0] && results[0].d;
      if (msg && msg.success && msg.data) {
        setNavBadge('msgBadge', msg.data.total != null
          ? msg.data.total
          : Number(msg.data.unread || 0) + Number(msg.data.requestCount || 0));
      }
      var notif = results[1] && results[1].d;
      if (notif && notif.success && notif.data) setNavBadge('notifBadge', notif.data.unread);
    }).catch(function () {}).then(function () {
      unreadBadgeLoading = false;
      if (unreadBadgePending) { unreadBadgePending = false; refreshUnreadBadges(); }
    });
  }
  function refreshUnreadBadges() {
    if (unreadBadgeTimer) clearTimeout(unreadBadgeTimer);
    unreadBadgeTimer = setTimeout(function () {
      unreadBadgeTimer = null;
      loadUnreadBadge();
    }, 200);
  }

  // ── expose shared API ──
  window.community = {
    api: api,
    token: getToken,
    me: getUser,
    setSession: setSession,
    clearSession: clearSession,
    toast: toast,
    confirmDialog: ggConfirm,
    promptDialog: ggPrompt,
    esc: esc,
    timeAgo: timeAgo,
    avatarFor: avatarFor,
    handleFor: handleFor,
    kindCode: kindCode,
    notePostView: notePostView,
    patchViewCount: patchViewCount,
    mediaOf: mediaOf,
    primeMedia: primeMedia,
    renderPost: renderPost,
    renderGig: renderGig,
    openGig: openGig,
    badgesHtml: badgesHtml,
    kycBadgeHtml: kycBadgeHtml,
    workStatusInfo: workStatusInfo,
    domComment: domComment,
    openModal: openModal,
    closeModals: closeModals,
    openLogin: openLogin,
    openRegister: openRegister,
    openPost: openPost,
    openComments: openComments,
    share: openShare,
    shareProfile: openShareProfile,
    openOrderModal: openOrderModal,
    markOfferSent: markOfferSent,
    refresh: refreshAuthedUI,
    refreshUnreadBadges: refreshUnreadBadges,
    googleLogin: googleLogin,
    setupProfile: setupProfile,
    openOnboarding: openOnboarding,
  };

  document.addEventListener('click', function (e) {
    var m = e.target.closest('[data-more]');
    if (m && m.isConnected) { openPost(m.getAttribute('data-more')); return; }
    var cm = e.target.closest('[data-comments]');
    if (cm && !e.target.closest('.cmt-name')) {
      e.preventDefault();
      openComments(cm.getAttribute('data-comments'));
      return;
    }
    var sh = e.target.closest('[data-share]');
    if (sh) {
      e.preventDefault();
      var pid = sh.getAttribute('data-share');
      if (pid) openShare(pid);
      return;
    }
    var shp = e.target.closest('[data-share-profile]');
    if (shp) {
      e.preventDefault();
      var spid = shp.getAttribute('data-share-profile');
      if (spid) openShareProfile(spid);
      return;
    }
    var msgBtn = e.target.closest('[data-msg]');
    if (msgBtn) {
      e.preventDefault();
      location.href = '/messages.html?to=' + encodeURIComponent(msgBtn.getAttribute('data-msg'));
    }
    var bd = e.target.closest('.modal-backdrop');
    if (bd && bd.id !== 'phoneModal' && bd.id !== 'commentsModal' && e.target === bd) { bd.classList.remove('open'); if (bd.id === 'postModal') document.body.style.overflow = ''; }
  });

  document.addEventListener('keydown', function (e) {
    var preview = e.target.closest && e.target.closest('.cmt-preview[data-comments]');
    if (preview && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openComments(preview.getAttribute('data-comments'));
      return;
    }
    if (e.key !== 'Escape') return;
    var pm = document.getElementById('phoneModal');
    if (pm && pm.classList.contains('open')) return;
    var cm = document.getElementById('commentsModal');
    if (cm && cm.classList.contains('open')) { closeComments(); return; }
    closeModals();
  });

  var rail = document.getElementById('railUser');
  if (rail) refreshAuthedUI();
  else if (typeof window.onInit === 'function') window.onInit();
  refreshAuthedUI();
  document.documentElement.classList.remove('gg-booting');
  document.documentElement.classList.add('gg-ready');
  syncMe();
  buildTopnavDropdown();
  loadUnreadBadge();
  injectGoogleButtons();

  window.addEventListener('message', handleGoogleMessage);

  var regPhone = document.getElementById('regPhone');
  if (regPhone) {
    regPhone.setAttribute('required', 'required');
    regPhone.setAttribute('autocomplete', 'tel');
    if (!regPhone.placeholder) regPhone.placeholder = 'Phone (WhatsApp)';
  }

  if (token && me) setupProfile();

  // ── realtime: likes / comments / posts / profile stats ──
  var statsHooks = window.communityStatsHooks = window.communityStatsHooks || [];
  var feedDelegates = window.communityFeedDelegates = window.communityFeedDelegates || {};
  function liveApplyPost(postId, nn) {
    document.querySelectorAll('.card[data-id="' + postId + '"]').forEach(function (card) {
      if (typeof nn.likeCount === 'number') {
        var lb = card.querySelector('[data-like] .c');
        if (lb) lb.textContent = Number(nn.likeCount).toLocaleString('en-IN');
        var lk = card.querySelector('.card-likes');
        if (lk) lk.textContent = Number(nn.likeCount).toLocaleString('en-IN') + ' likes';
      }

      if (typeof nn.viewCount === 'number') patchViewCount(postId, nn.viewCount);
    });
    // Someone liked/unliked a comment: sync the count in the open sheet,
    // keeping this viewer's own heart state as it is.
    if (nn.commentLike && commentsState.postId === postId) {
      var likeList = document.getElementById('commentsList');
      var likeRow = likeList && likeList.querySelector(
        '[data-comment-id="' + nn.commentLike.commentId + '"]');
      if (likeRow) {
        var likeBtn = likeRow.querySelector('[data-comment-like]');
        paintCommentLike(likeRow, !!(likeBtn && likeBtn.classList.contains('is-liked')),
          Number(nn.commentLike.likeCount || 0));
      }
    }
    if (typeof nn.commentCount === 'number') {
      var prevCommentCount = Number(commentCountByPost[postId] || 0);
      patchCommentCount(postId, nn.commentCount, nn.comment || undefined);
      // Someone else commented while the sheet is open: slot it in live —
      // a reply under its parent thread, a top-level comment at the top.
      // Own optimistic rows are already there, hence pendingOwn + id check.
      if (commentsState.postId === postId && nn.commentCount > prevCommentCount && !commentsState.pendingOwn) {
        var insertLive = function (latest, total) {
          var list = document.getElementById('commentsList');
          if (!latest || !list || list.querySelector('[data-comment-id="' + latest.id + '"]')) return;
          registerComment(latest);
          var empty = list.querySelector('.comments-empty');
          if (empty) empty.remove();
          if (latest.parentId) {
            var thread = list.querySelector('[data-thread-id="' + latest.parentId + '"]');
            if (thread) {
              thread.querySelector('.comments-replies')
                .insertAdjacentHTML('beforeend', commentRowHtml(latest, false));
              paintRepliesToggle(thread);
            }
            // Parent thread not loaded yet: the reply arrives with its
            // thread on the next page load; the count above already moved.
          } else {
            list.insertAdjacentHTML('afterbegin', commentThreadHtml(latest));
            commentsState.offset += 1;
          }
          patchCommentCount(postId, Number(total || nn.commentCount), latest);
        };
        if (nn.comment) {
          insertLive(nn.comment, nn.commentCount);
        } else {
          api('/community/posts/' + encodeURIComponent(postId) + '/comments?limit=1&offset=0').then(function (r) {
            if (!r.ok || commentsState.postId !== postId) return;
            var d = r.d.data || {};
            insertLive(d.latest || (d.comments && d.comments[0]), d.total);
          }).catch(function () {});
        }
      }
    }
    if (feedDelegates.onChanged) { try { feedDelegates.onChanged(postId, nn); } catch (e) {} }
  }
  var socket = null, socketRetry = null;
  function connectSocket() {
    if (!token) return;
    if (socket || typeof io !== 'function') return;
    socket = io({ auth: { token: getToken() } });
    socket.on('community:stats', function (d) {
      if (!d || !d.userId) return;
      if (feedDelegates.onStats) { try { feedDelegates.onStats(d.userId); } catch (e) {} }
      statsHooks.forEach(function (h) { try { h(d.userId); } catch (e) {} });
    });
    socket.on('community:changed', function (d) {
      if (!d || !d.postId) return;
      liveApplyPost(d.postId, d);
    });
    socket.on('community:post', function (d) {
      if (feedDelegates.onPost && d && d.authorId) { try { feedDelegates.onPost(d.authorId, d); } catch (e) {} }
    });
    socket.on('notification:new', refreshUnreadBadges);
    socket.on('message:new', refreshUnreadBadges);
    socket.on('message:request', refreshUnreadBadges);
    socket.on('message:request-accepted', refreshUnreadBadges);
    socket.on('message:request-declined', refreshUnreadBadges);
    socket.on('profile:updated', function (d) {
      if (!d || !d.userId) return;
      if (feedDelegates.onStats) { try { feedDelegates.onStats(d.userId); } catch (e) {} }
      statsHooks.forEach(function (h) { try { h(d.userId); } catch (e) {} });
    });
    socket.on('connect_error', function () {
      if (socketRetry) clearTimeout(socketRetry);
      socketRetry = setTimeout(connectSocket, 60000);
    });
    socket.on('disconnect', function () {
      if (socketRetry) clearTimeout(socketRetry);
      socketRetry = setTimeout(connectSocket, 15000);
    });
  }
  connectSocket();
  window.__ggFeedSocketReady = true;
  window.addEventListener('focus', function () { connectSocket(); refreshUnreadBadges(); });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) refreshUnreadBadges();
  });
  setInterval(function () {
    if (!document.hidden) loadUnreadBadge();
  }, 30000);
})();