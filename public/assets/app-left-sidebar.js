/* Shared desktop application sidebar */
(function () {
  var path = location.pathname.replace(/\/$/, '') || '/';
  var items = [
    ['Home', '/feed', '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.7V21h14V9.7"/>'],
    ['GritScore', '/gritscore', '<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z"/><path d="m8.6 11.9 2.3 2.3 4.5-4.6"/>'],
    ['Search', '/explore.html', '<circle cx="11" cy="11" r="7"/><path d="m16.3 16.3 4.2 4.2"/>'],
    ['Messages', '/messages.html', '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>'],
    ['Inbox', '/notifications.html', '<path d="M12 20.3 4.9 13a4.7 4.7 0 0 1 6.6-6.6l.5.5.5-.5A4.7 4.7 0 0 1 19 13Z"/>'],
    ['Orders', '/orders.html', '<path d="M21 8.2 12 3 3 8.2v7.6L12 21l9-5.2Z"/><path d="M3.3 8.3 12 13.3l8.7-5"/><path d="M12 13.3V21"/>'],
    ['Transactions', '/wallet.html', '<path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21Z"/><path d="M9 8h6M9 12h6"/>']
  ];

  function isActive(href) {
    if (href === '/feed') return path === '/feed';
    if (href === '/gritscore') return path === '/gritscore' || path.indexOf('/gritscore/') === 0 || path.indexOf('/score/') === 0;
    return path === href;
  }

  function makeSidebar() {
    if (document.querySelector('.app-left-sidebar')) return;
    var nav = document.createElement('nav');
    nav.className = 'app-left-sidebar';
    nav.setAttribute('aria-label', 'Primary navigation');
    nav.innerHTML = items.map(function (item) {
      var badge = item[0] === 'Messages' ? '<span class="app-side-badge" id="appSideMsgBadge" style="display:none;">0</span>'
        : item[0] === 'Inbox' ? '<span class="app-side-badge" id="appSideNotifBadge" style="display:none;">0</span>' : '';
      return '<a class="app-side-link' + (isActive(item[1]) ? ' active' : '') + '" href="' + item[1] + '" title="' + item[0] + '"' + (isActive(item[1]) ? ' aria-current="page"' : '') + '>' +
        '<span class="app-side-icon"><svg viewBox="0 0 24 24" aria-hidden="true">' + item[2] + '</svg></span>' +
        '<span class="app-side-label">' + item[0] + '</span>' + badge + '</a>';
    }).join('') + '<a class="app-side-link app-side-profile' + (path === '/profile.html' ? ' active' : '') + '" href="/profile.html" id="appSideProfile" title="Profile"' + (path === '/profile.html' ? ' aria-current="page"' : '') + '><span class="app-side-icon"><img id="appSideAvatar" src="https://api.dicebear.com/9.x/initials/svg?seed=grit&backgroundColor=f0eaff&textColor=6c3fe8" alt="" /></span><span class="app-side-label">Profile</span></a>' +
      '<a class="app-side-topskill" href="/explore.html" id="appSideTopSkill" aria-label="This week top skill. Open Explore">' +
        '<span class="app-side-topskill-head"><span class="app-side-topskill-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16.5 9.5 11l3.5 3.5L20 7.5"/><path d="M14.5 7.5H20V13"/></svg></span>' +
        '<span class="app-side-topskill-eyebrow">This week top skill</span></span>' +
        '<span class="app-side-topskill-name" id="appSideTopSkillName">See what people need</span>' +
        '<span class="app-side-topskill-trend" id="appSideTopSkillTrend">Explore open barter needs</span>' +
        '<span class="app-side-topskill-cta">Explore needs <span aria-hidden="true">&rarr;</span></span>' +
      '</a>';
    document.body.insertBefore(nav, document.body.firstChild);
    document.body.classList.add('desktop-app-shell');

    var header = document.querySelector('.topnav');
    if (header) header.classList.add('app-shell-topnav');
  }

  var directCounts = { msg: null, notif: null };
  var directLoading = false;

  function setDirectBadge(id, count) {
    var el = document.getElementById(id);
    if (!el) return;
    var n = Math.max(0, Number(count) || 0);
    el.textContent = n > 99 ? '99+' : String(n);
    el.style.display = n > 0 ? '' : 'none';
  }

  // Pages like GritScore have this sidebar but no top-nav badge source and
  // no feed-app.js, so load the exact counts directly there.
  function loadDirectCounts() {
    if (document.getElementById('msgBadge') || document.getElementById('notifBadge')) return;
    var token = '';
    try { token = localStorage.getItem('se_token') || ''; } catch (e) {}
    if (!token) {
      directCounts = { msg: 0, notif: 0 };
      setDirectBadge('appSideMsgBadge', 0);
      setDirectBadge('appSideNotifBadge', 0);
      return;
    }
    if (directLoading) return;
    directLoading = true;
    var headers = { Authorization: 'Bearer ' + token };
    Promise.all([
      fetch('/api/messages/unread-count', { headers: headers }).then(function (r) { return r.json(); }).catch(function () { return null; }),
      fetch('/api/community/notifications?limit=1', { headers: headers }).then(function (r) { return r.json(); }).catch(function () { return null; })
    ]).then(function (results) {
      var msg = results[0];
      if (msg && msg.success && msg.data) {
        directCounts.msg = msg.data.total != null ? Number(msg.data.total) || 0
          : Number(msg.data.unread || 0) + Number(msg.data.requestCount || 0);
        setDirectBadge('appSideMsgBadge', directCounts.msg);
      }
      var notif = results[1];
      if (notif && notif.success && notif.data) {
        directCounts.notif = Number(notif.data.unread) || 0;
        setDirectBadge('appSideNotifBadge', directCounts.notif);
      }
    }).catch(function () {}).then(function () { directLoading = false; });
  }

  function syncAvatar() {
    // Cached user first: no placeholder-avatar flash while feed-app boots.
    try {
      var me = JSON.parse(localStorage.getItem('se_user') || 'null');
      var av = document.getElementById('appSideAvatar');
      var pf = document.getElementById('appSideProfile');
      if (me && me.id && pf) pf.href = '/profile.html?id=' + encodeURIComponent(me.id);
      if (me && av) {
        var photo = me.profilePhoto || me.avatarUrl || me.photoUrl || '';
        av.src = photo || 'https://api.dicebear.com/9.x/initials/svg?seed=' + encodeURIComponent(me.email || me.firstName || 'grit') + '&backgroundColor=f0eaff&textColor=6c3fe8&bold=true';
      }
    } catch (e) {}
    var source = document.getElementById('navAv');
    var avatar = document.getElementById('appSideAvatar');
    var profile = document.getElementById('appSideProfile');
    var navProfile = document.getElementById('navProfile');
    if (source && avatar && source.src && !source.src.includes('dicebear.com/9.x/initials/svg?seed=grit')) avatar.src = source.src;
    if (navProfile && profile) profile.href = navProfile.href;
    // Mirror top-nav unread counts into the sidebar badges.
    [['msgBadge', 'appSideMsgBadge', 'msg'], ['notifBadge', 'appSideNotifBadge', 'notif']].forEach(function (pair) {
      var src = document.getElementById(pair[0]);
      var dst = document.getElementById(pair[1]);
      if (!dst) return;
      if (!src && directCounts[pair[2]] != null) {
        setDirectBadge(pair[1], directCounts[pair[2]]);
        return;
      }
      var n = src ? parseInt(src.textContent, 10) || 0 : 0;
      dst.textContent = src && n > 0 ? src.textContent : '0';
      dst.style.display = n > 0 ? '' : 'none';
    });
  }


  var topSkillLoaded = false;
  function loadTopSkill() {
    if (topSkillLoaded || window.innerWidth < 1000) return;
    topSkillLoaded = true;
    var buckets = [
      ['Logo design', /\blogo\b|brand identity/],
      ['Video editing', /video edit|reel edit|video editor|\breels?\b/],
      ['Web development', /website|web ?development|landing page|portfolio site/],
      ['UI/UX design', /ui\/?ux|app design|interface design/],
      ['Content writing', /\bwriting\b|\barticle\b|copywriting|\bcontent\b/],
      ['Social media', /social media|instagram|thumbnail/],
      ['Photography', /photo(graphy|shoot)?/],
      ['Resume help', /\bresume\b|\bcv\b/],
      ['Marketing', /marketing|\bseo\b|\bads?\b/]
    ];
    var token = '';
    try { token = localStorage.getItem('se_token') || ''; } catch (e) {}
    fetch('/api/community/feed?kind=BARTER&limit=30', token ? { headers: { Authorization: 'Bearer ' + token } } : undefined)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var posts = (d && d.data && d.data.posts) || [];
        var since = Date.now() - 7 * 24 * 60 * 60 * 1000;
        var counts = {};
        posts.forEach(function (row) {
          var post = (row && row.post) || row || {};
          if (new Date(post.createdAt || 0).getTime() < since) return;
          var text = ((post.wantText || '') + ' ' + ((post.tags || []).join(' '))).toLowerCase();
          buckets.forEach(function (b) { if (b[1].test(text)) counts[b[0]] = (counts[b[0]] || 0) + 1; });
        });
        var top = null;
        Object.keys(counts).forEach(function (k) { if (!top || counts[k] > counts[top]) top = k; });
        if (!top || counts[top] < 2) return; // neutral fallback stays; never invent a trend
        var name = document.getElementById('appSideTopSkillName');
        var trend = document.getElementById('appSideTopSkillTrend');
        if (name) name.textContent = top;
        if (trend) trend.textContent = counts[top] + ' barter needs this week';
      }).catch(function () {});
  }

  function start() {
    makeSidebar();
    syncAvatar();
    loadDirectCounts();
    loadTopSkill();
    setInterval(syncAvatar, 1000);
    setInterval(loadDirectCounts, 30000);
    window.addEventListener('focus', loadDirectCounts);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) loadDirectCounts();
    });
  }

  // defer scripts run after parsing: build now, before first paint settles,
  // instead of waiting for DOMContentLoaded (which shifted the whole layout).
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
