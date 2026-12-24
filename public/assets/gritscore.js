/* GritScore shared client helpers: auth headers, API calls, formatting. */
(function () {
  var API = '/api/gritscore';

  function token() {
    try { return localStorage.getItem('se_token') || ''; } catch (e) { return ''; }
  }

  function user() {
    try { return JSON.parse(localStorage.getItem('se_user') || 'null'); } catch (e) { return null; }
  }

  function authHeaders(extra) {
    var headers = extra || {};
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return headers;
  }

  // Route auth-carrying calls through the shared SeAuth helper when it is on
  // the page. A 7-day access token ages out long before the 30-day refresh
  // token, and without this a signed-in member saw "Token expired" and an
  // empty card list. SeAuth exchanges se_refresh for a new se_token and
  // retries once; fall back to a plain bearer request when it is absent.
  function authedFetch(url, init) {
    if (window.SeAuth && typeof window.SeAuth.fetch === 'function') {
      return window.SeAuth.fetch(url, init);
    }
    var opts = init || {};
    var headers = {};
    for (var k in (opts.headers || {})) {
      if (Object.prototype.hasOwnProperty.call(opts.headers, k)) headers[k] = opts.headers[k];
    }
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    opts.headers = headers;
    return fetch(url, opts);
  }

  // Proxy restarts and oversized uploads come back as HTML, not JSON. Turn
  // those into a sentence a person can act on instead of "Unexpected server
  // response", and retry an idempotent GET once when the proxy was restarting.
  function friendlyStatus(status) {
    if (status === 401) return 'Your session expired. Sign in again.';
    if (status === 403) return 'You do not have access to that.';
    if (status === 404) return 'That item could not be found.';
    if (status === 413) return 'That upload is too large. Keep each file under 5 MB.';
    if (status === 429) return 'Too many requests. Try again in a minute.';
    if (status === 502 || status === 503 || status === 504) {
      return 'The server took too long to answer. Try again in a moment.';
    }
    return 'Something went wrong (HTTP ' + status + '). Please try again.';
  }

  function readResponse(res) {
    var type = (res.headers.get('content-type') || '').toLowerCase();
    if (type.indexOf('json') === -1) {
      return res.text().catch(function () { return ''; }).then(function () {
        return { status: res.status, ok: false, data: { success: false, message: friendlyStatus(res.status) } };
      });
    }
    return res.json().catch(function () {
      return { success: false, message: friendlyStatus(res.status) };
    }).then(function (data) {
      return { status: res.status, ok: res.ok, data: data };
    });
  }

  function request(path, options) {
    var opts = options || {};
    var method = opts.method || 'GET';
    var init = {
      method: method,
      headers: authHeaders(opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      credentials: 'same-origin'
    };
    if (opts.body instanceof FormData) init.body = opts.body;
    else if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    var timeout = opts.timeout || 45000;
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, timeout) : null;
    if (ctl) init.signal = ctl.signal;
    var url = API + path;
    return authedFetch(url, init).then(function (res) {
      if (method !== 'GET' || res.status < 502 || res.status > 504) return res;
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(authedFetch(url, init)); }, 700);
      });
    }).then(readResponse).finally(function () { if (timer) clearTimeout(timer); });
  }

  function toast(message, ms) {
    var el = document.getElementById('gsToast');
    if (!el) { el = document.createElement('div'); el.id = 'gsToast'; el.className = 'gs-toast'; document.body.appendChild(el); }
    var err = /could not|failed|error|enter |invalid|not allowed|too (large|many)|please/i.test(String(message));
    el.innerHTML = '<span class="gs-toast-ic"><svg viewBox="0 0 24 24" aria-hidden="true">' +
      (err ? '<path d="M12 6v8"/><path d="M12 17.5h.01"/>' : '<path d="m5 12.5 4.5 4.5L19 7.5"/>') +
      '</svg></span><span class="gs-toast-tx"></span>';
    el.querySelector('.gs-toast-tx').textContent = message;
    el.className = 'gs-toast' + (err ? ' err' : '');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, ms || 3200);
  }


  // Designed confirm dialog — Promise-based replacement for native confirm().
  function confirmDialog(opts) {
    opts = typeof opts === 'string' ? { message: opts } : (opts || {});
    return new Promise(function (resolve) {
      var bd = document.createElement('div');
      bd.className = 'gs-confirm-backdrop';
      bd.innerHTML = '<div class="gs-confirm' + (opts.danger ? ' danger' : '') + '" role="alertdialog" aria-modal="true">' +
        '<div class="gs-confirm-ic"><svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg></div>' +
        '<h3></h3><p></p>' +
        '<div class="gs-confirm-actions"><button type="button" class="gs-confirm-cancel"></button>' +
        '<button type="button" class="gs-confirm-ok"></button></div></div>';
      bd.querySelector('h3').textContent = opts.title || 'Are you sure?';
      var msgEl = bd.querySelector('p');
      msgEl.textContent = opts.message || '';
      if (!opts.message) msgEl.style.display = 'none';
      bd.querySelector('.gs-confirm-cancel').textContent = opts.cancelText || 'Cancel';
      bd.querySelector('.gs-confirm-ok').textContent = opts.okText || 'Confirm';
      var prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.body.appendChild(bd);
      function done(val) {
        document.removeEventListener('keydown', onKey, true);
        document.body.style.overflow = prevOverflow;
        bd.remove();
        resolve(val);
      }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); done(false); } }
      document.addEventListener('keydown', onKey, true);
      bd.addEventListener('click', function (e) { if (e.target === bd) done(false); });
      bd.querySelector('.gs-confirm-cancel').addEventListener('click', function () { done(false); });
      bd.querySelector('.gs-confirm-ok').addEventListener('click', function () { done(true); });
      bd.querySelector('.gs-confirm-cancel').focus();
    });
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function plural(n, one, many) {
    return n === 1 ? one : (many || one + 's');
  }

  function timeAgo(value) {
    if (!value) return '';
    var then = new Date(value).getTime();
    if (!isFinite(then)) return '';
    var diff = Math.max(0, Date.now() - then);
    var mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h ago';
    var days = Math.floor(hours / 24);
    if (days < 30) return days + 'd ago';
    var months = Math.floor(days / 30);
    if (months < 12) return months + 'mo ago';
    return Math.floor(months / 12) + 'y ago';
  }

  function parsedTime(value) {
    if (!value) return 0;
    var time = new Date(value).getTime();
    return isFinite(time) ? time : 0;
  }

  function safeUrl(value) {
    var raw = String(value === null || value === undefined ? '' : value).trim();
    return /^https?:\/\//i.test(raw) ? raw : '';
  }

  // Signed sensitive-file URLs (proof files) are same-origin relative links.
  function safeFileUrl(value) {
    var raw = String(value === null || value === undefined ? '' : value).trim();
    return /^\/api\/files\/view\?t=[A-Za-z0-9._-]+$/.test(raw) ? raw : safeUrl(raw);
  }

  function latestReviews(list) {
    return (list || []).slice().sort(function (a, b) {
      return parsedTime(b.createdAt) - parsedTime(a.createdAt);
    });
  }

  // Work dates decide "latest" first. Undated items stay after dated ones,
  // newest-added first, then keep the owner's saved order for exact ties.
  function latestItems(list) {
    return (list || []).map(function (item, index) { return { item: item, index: index }; }).sort(function (a, b) {
      var aWork = Math.max(parsedTime(a.item.startDate), parsedTime(a.item.endDate));
      var bWork = Math.max(parsedTime(b.item.startDate), parsedTime(b.item.endDate));
      if (aWork !== bWork) return bWork - aWork;
      var aAdded = parsedTime(a.item.createdAt);
      var bAdded = parsedTime(b.item.createdAt);
      if (aAdded !== bAdded) return bAdded - aAdded;
      return a.index - b.index;
    }).map(function (entry) { return entry.item; });
  }

  // Keep the card shell fixed; only its back panel scrolls. The cue hides once
  // the reader reaches the end so the design does not carry a permanent badge.
  function wireCardScroll(back) {
    if (!back) return;
    var pad = back.querySelector('.gs-flip-pad');
    if (!pad || pad.dataset.gsScrollReady === '1') return;
    pad.dataset.gsScrollReady = '1';
    function update() {
      var hidden = Math.max(0, pad.scrollHeight - pad.clientHeight);
      back.classList.toggle('has-scroll', hidden > 2);
      back.classList.toggle('at-end', pad.scrollTop >= hidden - 2);
    }
    pad.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    requestAnimationFrame(update);
  }

  var EVIDENCE_LABEL = {
    liveLink: 'Live link',
    github: 'Repository',
    published: 'Published',
    certificate: 'Certificate',
    file: 'Document',
    screenshot: 'Screenshot',
    barter_completion: 'Barter completed',
    barter_review: 'Barter review',
    none: 'No proof'
  };

  var STATUS_LABEL = {
    ok: { text: 'Link responds', cls: 'ok' },
    blocked: { text: 'Blocks bots', cls: 'warn' },
    dead: { text: 'Link is dead', cls: 'bad' },
    duplicate: { text: 'Reused URL', cls: 'bad' },
    invalid: { text: 'Not a usable link', cls: 'bad' },
    unchecked: { text: 'Not checked', cls: '' }
  };

  function tierClass(tier) {
    return 'gs-tier gs-tier-' + (tier || 'Starter');
  }

  function starsHtml(value, max) {
    var out = '';
    var limit = max || 5;
    for (var i = 1; i <= limit; i++) {
      out += '<span class="gs-star' + (i <= Math.round(value) ? ' on' : '') + '">&#9733;</span>';
    }
    return '<span class="gs-stars readonly">' + out + '</span>';
  }

  // The shared topnav on feed and other app pages paints #navAv from se_user and
  // /api/auth/me. GritScore pages don't load that script, so their sidebar and
  // topbar avatar stayed on the dicebear "seed=grit" fallback ("GR"). Paint
  // both here, with the same profilePhoto + name seed the rest of the app uses.
  function avatarSrc(u) {
    if (!u) return '';
    if (u.profilePhoto) return u.profilePhoto;
    var name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
    return 'https://api.dicebear.com/9.x/initials/svg?seed=' +
      encodeURIComponent(name || u.email || 'grit') +
      '&backgroundColor=f0eaff&textColor=6c3fe8&bold=true';
  }

  function paintAvatar(u) {
    if (!u || (!u.id && !u.email)) return;
    var src = avatarSrc(u);
    ['navAv', 'appSideAvatar'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && src && el.getAttribute('src') !== src) el.src = src;
    });
    var link = document.getElementById('navProfile');
    if (link && u.id) link.href = '/profile.html?id=' + encodeURIComponent(u.id);
  }

  function initAvatar() {
    if (!document.getElementById('navAv') && !document.getElementById('appSideAvatar')) return;
    var cached = user();
    if (cached && (cached.id || cached.email)) paintAvatar(cached);
    authedFetch('/api/auth/me')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var fresh = d && d.success && d.data && d.data.user;
        if (!fresh || !fresh.id) return;
        paintAvatar(fresh);
        try { localStorage.setItem('se_user', JSON.stringify(Object.assign({}, cached, fresh))); } catch (e) { /* private mode */ }
      })
      .catch(function () { /* keep the cached avatar */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAvatar);
  else initAvatar();

  // ---- Theme art -----------------------------------------------------------
  // Shared by the public card and the owner's design preview so both draw the
  // same decoration. Decorative only: every layer is aria-hidden and hidden by
  // CSS on designs that don't use it.
  function web(cx, cy, radius, from, to, spokes, rings) {
    var angles = [];
    var out = '';
    var i;
    var k;
    for (i = 0; i <= spokes; i++) {
      var a = (from + (to - from) * i / spokes) * Math.PI / 180;
      angles.push([Math.cos(a), Math.sin(a)]);
    }
    angles.forEach(function (v) {
      out += '<path pathLength="1" d="M' + cx + ' ' + cy + 'L' +
        (cx + v[0] * radius).toFixed(1) + ' ' + (cy + v[1] * radius).toFixed(1) + '"/>';
    });
    for (k = 1; k <= rings; k++) {
      var r = radius * Math.pow(k / rings, 1.2);
      for (i = 0; i < spokes; i++) {
        var p = angles[i];
        var q = angles[i + 1];
        var mx = (p[0] + q[0]) / 2;
        var my = (p[1] + q[1]) / 2;
        out += '<path class="r" pathLength="1" d="M' + (cx + p[0] * r).toFixed(1) + ' ' + (cy + p[1] * r).toFixed(1) +
          'Q' + (cx + mx * r * 0.9).toFixed(1) + ' ' + (cy + my * r * 0.9).toFixed(1) +
          ' ' + (cx + q[0] * r).toFixed(1) + ' ' + (cy + q[1] * r).toFixed(1) + '"/>';
      }
    }
    return out;
  }

  function webSvg(inner) {
    return '<svg class="gs-flip-web" viewBox="0 0 100 176" preserveAspectRatio="none" aria-hidden="true">' + inner + '</svg>';
  }

  function frontFx(template) {
    if (template === 'spider') {
      return '<div class="gs-flip-fx web">' + webSvg(
        web(100, 0, 96, 91, 180, 8, 7) +
        web(0, 176, 72, 271, 359, 6, 5) +
        web(100, 118, 30, 128, 232, 4, 4)
      ) + '</div>';
    }
    if (template === 'arctic') {
      return '<div class="gs-flip-fx arctic"><b></b><b></b><b></b></div>';
    }
    return '';
  }

  function backFx(template) {
    if (template === 'spider') {
      return '<div class="gs-flip-fx web">' + webSvg(
        web(100, 0, 70, 91, 180, 7, 6) +
        web(0, 176, 50, 271, 359, 5, 4)
      ) + '</div>';
    }
    return '';
  }

  window.GS = {
    API: API,
    token: token,
    user: user,
    request: request,
    authedFetch: authedFetch,
    toast: toast,
    confirmDialog: confirmDialog,
    esc: esc,
    plural: plural,
    frontFx: frontFx,
    backFx: backFx,
    timeAgo: timeAgo,
    latestItems: latestItems,
    latestReviews: latestReviews,
    safeUrl: safeUrl,
    safeFileUrl: safeFileUrl,
    wireCardScroll: wireCardScroll,
    tierClass: tierClass,
    starsHtml: starsHtml,
    EVIDENCE_LABEL: EVIDENCE_LABEL,
    STATUS_LABEL: STATUS_LABEL
  };
})();
