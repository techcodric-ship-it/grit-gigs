(function () {
  var c = window.community;
  function $(x) { return document.getElementById(String(x).replace(/^#/, '')); }
  if (!c) return;

  var API = '/api';
  var convs = [];
  var groups = [];
  var activeConv = null;
  var activeGroupId = null;
  var socket = null;
  var meId = null;
  var me = c.me();
  if (me && me.id) meId = me.id;
  var onlineIds = {};
  var typingFrom = null;
  var typingTimer = null;
  var lastTypingEmit = 0;
  var headerSubBase = '';
  var sending = false;
  // Ids already painted in the open thread. The server echoes our own message
  // back over the socket, so this stops the optimistic bubble and the socket
  // copy from both landing.
  var seenMsgIds = {};

  var q = new URLSearchParams(location.search);
  var sharePostId = q.get('share');
  var shareProfileId = q.get('shareprofile');
  var startUserId = q.get('to');
  var ctxMatchId = q.get('matchId');
  var ctxOrderId = q.get('orderId');

  // Barter context banner: when chat was opened from an exchange/order, show
  // its status + next action. There is no GET-single-match endpoint, so the
  // match is looked up in GET /barter/matches; orders use their detail route.
  function barterNext(status, mine) {
    var map = {
      PENDING: 'Waiting for the offer to be accepted or declined.',
      ACCEPTED: 'Both sides confirm in Orders, then delivery opens.',
      IN_PROGRESS: mine && mine.delivered ? 'Waiting for your partner to deliver.' : 'Deliver your part from Orders.',
      REVISION: 'A revision was requested — re-deliver from Orders.',
      DELIVERED: 'Review the delivery in Orders, then accept it or request a revision.',
      COMPLETED: 'Completed — leave a review in Orders.',
      CANCELLED: 'This barter was cancelled.',
      REJECTED: 'This request was declined.',
      WITHDRAWN: 'This request was withdrawn.'
    };
    return map[status] || '';
  }
  function showBarterBanner(label, status, next, href) {
    var b = $('barterBanner');
    if (!b) return;
    b.innerHTML = '<b>' + c.esc(label) + '</b><span>' + c.esc(String(status || '').replace(/_/g, ' ')) + (next ? ' — ' + c.esc(next) : '') + '</span>'
      + '<a href="' + href + '" style="margin-left:auto;">View in Orders</a>';
    b.style.display = 'flex';
  }
  function loadBarterBanner() {
    if (!c.token()) return;
    if (ctxMatchId) {
      c.api('/barter/matches').then(function (r) {
        if (!r.ok) return;
        var ms = (r.d.data && r.d.data.matches) || [];
        var m = null;
        for (var i = 0; i < ms.length; i++) if (ms[i].id === ctxMatchId) m = ms[i];
        if (!m) return;
        var iAm1 = m.user1Id === meId;
        showBarterBanner('Exchange', m.status, barterNext(m.status, { delivered: iAm1 ? m.deliveredByUser1 : m.deliveredByUser2 }), '/orders.html?tab=exchanges');
      }).catch(function () {});
    } else if (ctxOrderId) {
      c.api('/community/orders/' + encodeURIComponent(ctxOrderId)).then(function (r) {
        if (!r.ok || !r.d.data || !r.d.data.order) return;
        var o = r.d.data.order;
        showBarterBanner('Barter', o.status, barterNext(o.status, null), '/orders.html?id=' + encodeURIComponent(o.id));
      }).catch(function () {});
    }
  }

  // ── socket ──
  function connectSocket() {
    if (!socket && c.token() && window.io) {
      socket = io('/', { auth: { token: c.token() } });
      socket.on('message:new', function (m) {
        if (activeConv && m.conversationId === activeConv.id) {
          if (renderMessage(m, true) && m.senderId !== meId) markRead(activeConv.id);
        }
        refreshConversations();
      });
      socket.on('notification:new', function (n) {
        if (n.type === 'NEW_MESSAGE' && n.conversationId) {
          if (!activeConv || n.conversationId !== activeConv.id) refreshConversations();
        }
      });
      socket.on('typing', function (d) {
        if (!d || !activeConv || d.conversationId !== activeConv.id || d.userId === meId) return;
        showTyping(d.firstName || 'Member');
      });
      socket.on('user:online', function (d) {
        if (!d || !d.userId) return;
        onlineIds[d.userId] = 1;
        refreshPresenceUi();
      });
      socket.on('user:offline', function (d) {
        if (!d || !d.userId) return;
        delete onlineIds[d.userId];
        refreshPresenceUi();
      });
      socket.on('connect', loadOnline);
      socket.on('connect_error', function () { socket = null; });
    }
  }
  function joinConversation(convId) {
    if (socket && convId) socket.emit('conversation:join', { conversationId: convId });
  }
  function leaveConversation(convId) {
    if (socket && convId) socket.emit('conversation:leave', { conversationId: convId });
  }

  // ── conversations list ──
  function convName(cv) {
    if (cv.isGroup) return cv.groupName || 'Group';
    var o = cv.otherUser;
    return (o && (o.firstName || o.lastName)) ? String(o.firstName || '') + ' ' + String(o.lastName || '') : 'Member';
  }
  function convAvatar(cv) {
    if (!cv.isGroup) return c.avatarFor(cv.otherUser || {});
    return groupPhotoOf(cv);
  }
  function strip(html) {
    var d = document.createElement('div');
    d.innerHTML = String(html || '');
    return d.textContent || '';
  }
  function groupPhotoOf(o) {
    if (!o) return '';
    return o.groupPhoto || o.photoUrl || o.groupPhotoUrl || (o.group && (o.group.photoUrl || o.group.groupPhoto)) || '';
  }
  function initialOf(name) {
    var s = String(name || '').replace(/[^A-Za-z0-9]/g, '');
    return (s.charAt(0) || 'G').toUpperCase();
  }
  // Group avatar: photo when we have one, violet initial tile otherwise.
  function groupAvatarHtml(name, photo, cls) {
    if (photo) return '<img class="' + cls + '" src="' + c.esc(photo) + '" alt=""/>';
    return '<div class="' + cls + ' grp-tile" aria-hidden="true">' + c.esc(initialOf(name)) + '</div>';
  }
  function sharedAttachmentOf(msg) {
    var atts = (msg && msg.attachments) || [];
    for (var i = 0; i < atts.length; i++) {
      if (atts[i] && (atts[i].type === 'shared_post' || atts[i].type === 'shared_profile')) return atts[i];
    }
    return null;
  }
  function lastPreview(cv) {
    var lm = cv.lastMessage;
    if (!lm) return 'Say hello';
    var shared = sharedAttachmentOf(lm);
    if (shared) {
      if (shared.type === 'shared_profile') return 'Shared a profile';
      var k = String(shared.kind || '').toUpperCase();
      return (k === 'REEL' || k === 'CLIP') ? 'Shared a clip' : 'Shared a post';
    }
    if (lm.messageText) {
      var legacy = detectLegacyShare(lm.messageText);
      if (legacy) return legacy.type === 'shared_profile' ? 'Shared a profile' : (/^\s*Clip\b/i.test(lm.messageText) ? 'Shared a clip' : 'Shared a post');
      return strip(lm.messageText).slice(0, 60);
    }
    if (lm.attachments && lm.attachments.length) return '[Attachment]';
    return 'Say hello';
  }

  function refreshConversations() {
    if (!c.token()) { renderNotAuthed(); return Promise.resolve(); }
    return c.api('/messages/conversations').then(function (r) {
      if (!r.ok) return;
      convs = (r.d.data && r.d.data.conversations) || [];
      renderConversations();
      bumpMsgBadge();
    });
  }
  function bumpMsgBadge() {
    var n = 0;
    convs.forEach(function (cv) { n += Number(cv.unreadCount || 0); });
    var b = $('msgBadge');
    if (b) { b.style.display = n > 0 ? '' : 'none'; b.textContent = n > 9 ? '9+' : n; }
  }

  function loadOnline() {
    if (!c.token()) return Promise.resolve();
    return c.api('/messages/online-users').then(function (r) {
      if (!r.ok) return;
      var ids = (r.d.data && r.d.data.onlineUserIds) || [];
      onlineIds = {};
      ids.forEach(function (id) { onlineIds[id] = 1; });
      refreshPresenceUi();
    }).catch(function () {});
  }
  // Keep presence fresh while the page is open: covers a missed
  // user:offline event or a socket that dropped without notice.
  if (!window.__ggnOnlinePoll) {
    window.__ggnOnlinePoll = setInterval(function () {
      if (socket && c.token()) loadOnline();
    }, 20000);
  }
  function isOnlineConv(cv) {
    return !!(cv && !cv.isGroup && cv.otherUser && onlineIds[cv.otherUser.id]);
  }
  function refreshPresenceUi() {
    if (convs.length) renderConversations();
    updateHeaderSub();
  }
  function showTyping(name) {
    typingFrom = name;
    updateHeaderSub();
    if (typingTimer) clearTimeout(typingTimer);
    typingTimer = setTimeout(function () { typingFrom = null; updateHeaderSub(); }, 3000);
  }
  function updateHeaderSub() {
    var sub = document.querySelector('#mhead .sub');
    if (!sub || !activeConv) return;
    if (typingFrom) {
      sub.textContent = typingFrom + ' is typing';
      sub.classList.add('typing');
    } else {
      sub.classList.remove('typing');
      sub.textContent = headerSubBase;
    }
    var dot = document.querySelector('#mhead .ondot');
    if (dot) dot.classList.toggle('live', isOnlineConv(activeConv));
  }

  function renderConversations() {
    var el = $('convList');
    el.innerHTML = '';
    var term = ($('convSearch').value || '').trim().toLowerCase();
    var filtered = convs.filter(function (cv) { return !term || convName(cv).toLowerCase().indexOf(term) !== -1; });
    if (!filtered.length) {
      el.innerHTML = '<div style="padding:20px;text-align:center;color:var(--dusk,#6b7280);font-size:13px;">No chats yet. Message someone from their profile, or share a post!</div>';
      return;
    }
    filtered.forEach(function (cv) {
      var unread = Number(cv.unreadCount || 0);
      var last = lastPreview(cv);
      var lastAt = cv.lastMessage ? c.timeAgo(cv.lastMessage.createdAt) : '';
      var name = convName(cv);
      var onlineNow = isOnlineConv(cv);
      var av = cv.isGroup
        ? groupAvatarHtml(name, groupPhotoOf(cv), 'av')
        : '<img class="av" src="' + c.esc(convAvatar(cv)) + '" alt=""/>' + (onlineNow ? '<i class="ondot live"></i>' : '');
      var item = document.createElement('div');
      item.className = 'conv' + (activeConv && activeConv.id === cv.id ? ' on' : '') + (unread ? ' unread' : '');
      item.innerHTML = av +
        '<div class="cv"><div class="cname">' + c.esc(name) + (cv.isGroup ? ' <span style="color:#6C3FE8;font-size:10px;font-weight:700;">GROUP</span>' : '') + '</div>' +
        '<div class="clast">' + c.esc(last) + '</div></div>' +
        '<div class="cmeta">' + (lastAt ? '<div>' + c.esc(lastAt) + '</div>' : '') + (unread ? '<div class="badge">' + unread + '</div>' : '') + '</div>';
      item.addEventListener('click', function () { openConv(cv.id); });
      el.appendChild(item);
    });
  }

  // ── open a conversation ──
  function isMobile() { return !!window.matchMedia && window.matchMedia('(max-width: 820px)').matches; }
  function showChatUi() {
    $('msgEmpty').style.display = 'none';
    $('thread').style.display = 'flex';
    $('composer').style.display = 'flex';
    $('mhead').style.display = 'flex';
  }
  function closeConversation() {
    if (activeConv) leaveConversation(activeConv.id);
    activeConv = null;
    activeGroupId = null;
    document.body.classList.remove('msg-open');
    $('mhead').style.display = 'none';
    if ($('barterBanner')) $('barterBanner').style.display = 'none';
    $('thread').style.display = 'none';
    $('composer').style.display = 'none';
    $('msgEmpty').style.display = '';
    renderConversations();
  }
  function openConv(convId) {
    if (activeConv) leaveConversation(activeConv.id);
    var cv = null;
    for (var i = 0; i < convs.length; i++) if (convs[i].id === convId) { cv = convs[i]; break; }
    if (!cv) return;
    activeConv = cv;
    activeGroupId = null;
    if (cv.isGroup) activeGroupId = cv.communityGroupId || cv.groupId || cv.conversationId || cv.id;
    joinConversation(convId);
    renderConversations();
    renderHeader(cv);
    showChatUi();
    if (isMobile()) document.body.classList.add('msg-open');
    $('thread').innerHTML = '<div class="loading">Loading messages…</div>';
    seenMsgIds = {}; lastDateKey = ''; lastMsgMeta = null;
    window._pendingAtts = [];
    renderPendingAtts();
    $('msgBox').value = '';
    c.api('/messages/conversations/' + convId + '/messages').then(function (r) {
      if (!activeConv || activeConv.id !== convId) return;
      if (!r.ok) { $('thread').innerHTML = '<div class="empty">Could not load messages</div>'; return; }
      $('thread').innerHTML = '';
      var msgs = (r.d.data && r.d.data.messages) || [];
      msgs.forEach(function (m) { renderMessage(m); });
      scrollBottom();
    });
    markRead(convId);
    if (cv.isGroup && (cv.communityGroupId || cv.groupId)) { activeGroupId = cv.communityGroupId || cv.groupId; }
  }

  function renderHeader(cv) {
    var name = convName(cv);
    var sub = '';
    var av = '';
    var acts = '';
    if (cv.isGroup) {
      av = groupAvatarHtml(name, groupPhotoOf(cv), 'av');
      var memCount = cv.memberCount || (cv.members && cv.members.length) || 1;
      var mem = memCount + (memCount === 1 ? ' member' : ' members');
      sub = mem;
      acts = '<button data-gd="1">Info</button>';
    } else {
      av = '<span class="avw"><img class="av" src="' + c.esc(convAvatar(cv)) + '" alt=""/><i class="ondot' + (isOnlineConv(cv) ? ' live' : '') + '"></i></span>';
      sub = (cv.otherUser && cv.otherUser.city) ? cv.otherUser.city : 'Grit&Gigs member';
    }
    headerSubBase = sub;
    $('mhead').innerHTML = '<button data-back="1" class="back">‹ Back</button>' + av + '<div class="t"><div class="nm">' + c.esc(name) + '</div><div class="sub">' + c.esc(sub) + '</div></div>' +
      '<div class="acts">' + acts + '</div>';
    var gd = $('mhead').querySelector('[data-gd]');
    if (gd) gd.addEventListener('click', function () { openGroupDetail(activeGroupId); });
    var bk = $('mhead').querySelector('[data-back]');
    if (bk) bk.addEventListener('click', function () { closeConversation(); });
  }

  var lastDateKey = '';
  // Last painted row, for consecutive same-sender grouping (name on the
  // first of a run, avatar on the last).
  var lastMsgMeta = null;
  function dateLabel(d) {
    var now = new Date(); var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var diff = Math.round((today - day) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  // ── rich shared post / profile cards ──
  function safeShareUrl(u, fallback) {
    var s = String(u || '').trim();
    if (/^\/(?!\/)/.test(s) || /^https?:\/\//i.test(s)) return s;
    return fallback || '#';
  }
  function personName(o, fallback) {
    if (!o) return fallback || 'Member';
    if (o.name) return String(o.name);
    var n = (String(o.firstName || '') + ' ' + String(o.lastName || '')).trim();
    return n || fallback || 'Member';
  }
  function sharedMediaOf(a) {
    var m = a.media || null;
    var cover = a.coverUrl || a.thumbnailUrl || a.thumbnail || a.imageUrl || a.posterUrl || (m && (m.coverUrl || m.thumbnailUrl || m.thumbnail || m.posterUrl || m.poster)) || '';
    if (!m && (a.mediaUrl || a.videoUrl)) m = { url: a.mediaUrl || a.videoUrl, type: a.mediaType || '' };
    if (!m && cover) m = { url: cover, type: 'image/jpeg' };
    if (m && cover && !m.coverUrl) m = { url: m.url, type: m.type, coverUrl: cover };
    return m;
  }
  function sharedLinesHtml(a) {
    var offer = a.offer || a.offerText || a.giving || a.have || a.barterOffer || '';
    var need = a.need || a.needText || a.seeking || a.want || a.barterNeed || '';
    var out = '';
    if (offer) out += '<div class="shared-line"><span>Offers</span><p>' + c.esc(offer) + '</p></div>';
    if (need) out += '<div class="shared-line"><span>Needs</span><p>' + c.esc(need) + '</p></div>';
    return out ? '<div class="shared-lines">' + out + '</div>' : '';
  }
  var PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  function sharedCardHtml(a) {
    if (a.type === 'shared_profile') {
      var purl = safeShareUrl(a.url, '/profile.html?id=' + encodeURIComponent(a.userId || a.id || ''));
      var pav = a.avatar || a.profilePhoto || c.avatarFor({ firstName: personName(a) });
      return '<a class="shared-card" href="' + c.esc(purl) + '">'
        + '<div class="shared-profile-head"><img src="' + c.esc(pav) + '" alt=""/>'
        + '<div class="shared-profile-meta"><b>' + c.esc(personName(a)) + '</b>'
        + (a.tagline || a.city ? '<span>' + c.esc(a.tagline || a.city) + '</span>' : '<span>Grit&amp;Gigs profile</span>')
        + '</div><span class="shared-kind">Profile</span></div>'
        + '<div class="shared-foot"><span>View profile</span><span aria-hidden="true">&rarr;</span></div></a>';
    }
    var author = a.author || {};
    var aname = personName(author);
    var aav = author.avatar || author.profilePhoto || c.avatarFor(author.firstName ? author : { firstName: aname });
    var media = sharedMediaOf(a);
    var isVid = media && isVideoMedia(media);
    var isImg = media && !isVid && (isImageMedia(media) || media.coverUrl);
    var url = safeShareUrl(a.url, '/explore.html?post=' + encodeURIComponent(a.postId || a.id || ''));
    var title = String(a.title || '').trim();
    var text = String(a.text || a.content || '').trim();
    if (title && text.indexOf(title) === 0) text = text.slice(title.length).replace(/^[\s:–—-]+/, '');
    var mediaHtml = '';
    if (isVid) {
      var poster = media.coverUrl || media.poster || '';
      mediaHtml = '<div class="shared-media shared-clip"><video src="' + c.esc(media.url) + '#t=0.1"'
        + (poster ? ' poster="' + c.esc(poster) + '"' : '')
        + ' controls playsinline preload="metadata"></video>'
        + '<button type="button" class="shared-play-btn" aria-label="Play clip"><i>' + PLAY_SVG + '</i></button></div>';
    } else if (isImg) {
      mediaHtml = '<div class="shared-media"><img src="' + c.esc(media.coverUrl || media.url) + '" alt="" loading="lazy"/></div>';
    }
    var bodyHtml = '<div class="shared-body">'
      + '<div class="shared-author"><img src="' + c.esc(aav) + '" alt=""/><b>' + c.esc(aname) + '</b>'
      + '<span class="shared-kind">' + c.esc(kindLabel(a.kind || (isVid ? 'CLIP' : 'POST'))) + '</span></div>'
      + (title ? '<div class="shared-title">' + c.esc(title) + '</div>' : '')
      + (text ? '<div class="shared-text">' + c.esc(text) + '</div>' : '')
      + sharedLinesHtml(a)
      + '</div>'
      + '<div class="shared-foot"><span>View post</span><span aria-hidden="true">&rarr;</span></div>';
    if (isVid) {
      // Video plays inline; author/title/footer tap through to the post.
      return '<div class="shared-card">' + mediaHtml
        + '<a class="shared-open" href="' + c.esc(url) + '">' + bodyHtml + '</a></div>';
    }
    return '<a class="shared-card" href="' + c.esc(url) + '">' + mediaHtml + bodyHtml + '</a>';
  }
  function wireSharedClips(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.shared-clip').forEach(function (box) {
      var video = box.querySelector('video');
      var btn = box.querySelector('.shared-play-btn');
      if (!video || !btn) return;
      btn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        btn.style.display = 'none';
        var p = video.play();
        if (p && p.catch) p.catch(function () { btn.style.display = ''; });
      });
      video.addEventListener('pause', function () { if (!video.ended) btn.style.display = ''; });
      video.addEventListener('play', function () { btn.style.display = 'none'; });
    });
  }

  // Old shares were plain text: "<Kind> by <name> on Grit&Gigs\n<post url>"
  // (plus an optional note, and often a duplicate media attachment). Detect
  // those links, strip the boilerplate, and upgrade them to the same card
  // by fetching the post/profile preview once per id (cached promise).
  var legacyShareCache = {};
  function detectLegacyShare(text) {
    var s = String(text || '');
    var m = s.match(/(?:https?:\/\/[^\s]+?)?\/(?:explore|feed)(?:\.html)?\?(?:[^\s]*?&)?post=([A-Za-z0-9_-]+)[^\s]*/i)
      || s.match(/(?:https?:\/\/[^\s]+?)?\/posts?\/([A-Za-z0-9_-]+)/i);
    if (m) return { type: 'shared_post', id: m[1], matched: m[0] };
    m = s.match(/(?:https?:\/\/[^\s]+?)?\/profile(?:\.html)?\?(?:[^\s]*?&)?id=([A-Za-z0-9_-]+)[^\s]*/i)
      || s.match(/(?:https?:\/\/[^\s]+?)?\/profile\/([A-Za-z0-9_-]+)/i);
    if (m) return { type: 'shared_profile', id: m[1], matched: m[0] };
    return null;
  }
  function legacyNoteText(text, matched) {
    var s = String(text || '').replace(matched, ' ');
    s = s.replace(/^\s*(?:Gig|Barter|Win|Tip|Post|Clip|Project)\s+by\s+.+?\s+on\s+Grit&Gigs\s*$/gim, ' ');
    s = s.replace(/^\s*.+?\s+on\s+Grit&Gigs\s*$/gim, ' ');
    return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function fetchLegacyShare(legacy) {
    var key = legacy.type + ':' + legacy.id;
    if (legacyShareCache[key]) return legacyShareCache[key];
    var req;
    if (legacy.type === 'shared_profile') {
      req = c.api('/community/users/' + encodeURIComponent(legacy.id)).then(function (r) {
        if (!r.ok) return null;
        var u = (r.d.data && r.d.data.user) || r.d.data || {};
        if (!u || (!u.id && !u.firstName)) return null;
        return { type: 'shared_profile', userId: u.id || legacy.id, name: personName(u), avatar: u.profilePhoto || '', tagline: u.tagline || u.city || '', url: '/profile.html?id=' + encodeURIComponent(u.id || legacy.id) };
      });
    } else {
      req = c.api('/community/posts/' + encodeURIComponent(legacy.id)).then(function (r) {
        if (!r.ok) return null;
        var row = r.d.data || {}, p = row.post || row, author = row.author || p.author || {};
        if (!p || (!p.id && !p.content && !p.kind)) return null;
        var media = (p.media && p.media[0]) || null;
        if (!media && (p.videoUrl || p.mediaUrl)) media = { url: p.videoUrl || p.mediaUrl, type: p.mediaType || '' };
        return {
          type: 'shared_post', postId: p.id || legacy.id, kind: p.kind || 'POST',
          title: p.title || '', text: p.content || p.text || '',
          offer: p.offer || p.offerText || p.giving || '', need: p.need || p.needText || p.seeking || '',
          coverUrl: p.coverUrl || p.thumbnailUrl || p.imageUrl || '',
          author: { id: author.id, name: personName(author), avatar: author.profilePhoto || author.avatar || '' },
          media: media, url: '/explore.html?post=' + encodeURIComponent(p.id || legacy.id)
        };
      });
    }
    legacyShareCache[key] = req.catch(function () { return null; });
    return legacyShareCache[key];
  }

  function renderMessage(m, animate) {
    if (m && m.id) {
      if (seenMsgIds[m.id]) return null;
      seenMsgIds[m.id] = 1;
    }
    var mine = m.senderId === meId;
    var sender = m.sender || {};
    var allAtts = m.attachments || [];
    var sharedAtts = allAtts.filter(function (a) { return a && (a.type === 'shared_post' || a.type === 'shared_profile'); });
    var regularAtts = allAtts.filter(function (a) { return !a || (a.type !== 'shared_post' && a.type !== 'shared_profile'); });
    var rawText = String(m.messageText || '');
    var legacy = sharedAtts.length ? null : detectLegacyShare(rawText);
    var noteText = legacy ? legacyNoteText(rawText, legacy.matched) : rawText.trim();
    if (legacy) {
      // Old shares duplicated the post media as a plain attachment; the
      // card shows it, so drop image/video duplicates (keep real files).
      regularAtts = regularAtts.filter(function (a) {
        var u = a.url || '', t = a.type || '';
        return !(/^image\//.test(t) || /^video\//.test(t) || /\.(png|jpe?g|webp|gif|avif|mp4|webm|mov|m4v|ogg)(\?|$)/i.test(u));
      });
    }
    var atts = '';
    regularAtts.forEach(function (a) {
      var u = a.url || '';
      var t = a.type || '';
      if (/^image\//.test(t) || /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(u)) {
        atts += '<div class="att"><a href="' + c.esc(u) + '" target="_blank" rel="noopener"><img src="' + c.esc(u) + '" alt="" loading="lazy"/></a></div>';
      } else if (/^video\//.test(t) || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(u)) {
        atts += '<div class="att"><video src="' + c.esc(u) + '" controls playsinline preload="metadata" style="max-width:min(260px,100%);border-radius:16px;display:block;margin-top:4px;background:#000;"></video></div>';
      } else {
        atts += '<div class="att"><a class="file-chip" href="' + c.esc(u) + '" target="_blank" rel="noopener" download>'
          + '<span class="file-ico">\u{1F4C4}</span><span class="file-meta"><b>' + c.esc(a.name || 'Attachment') + '</b>'
          + (a.size ? '<small>' + fmtSize(a.size) + '</small>' : '') + '</span><span class="file-dl">\u2193</span></a></div>';
      }
    });
    var when = new Date(m.createdAt || Date.now());
    var key = when.getFullYear() + '-' + when.getMonth() + '-' + when.getDate();
    var newDay = key !== lastDateKey;
    if (newDay) {
      lastDateKey = key;
      var sep = document.createElement('div');
      sep.className = 'date-sep'; sep.textContent = dateLabel(when);
      $('thread').appendChild(sep);
    }
    var inGroup = !!(activeConv && activeConv.isGroup);
    var grouped = !newDay && lastMsgMeta && lastMsgMeta.senderId === m.senderId
      && Math.abs(when - lastMsgMeta.when) < 5 * 60 * 1000;
    if (grouped && lastMsgMeta.el) {
      // Avatar belongs on the last row of a run: hide the previous one,
      // keeping its spacer so bubbles stay aligned.
      var prevAv = lastMsgMeta.el.querySelector('.msg-av');
      if (prevAv) prevAv.classList.add('msg-av-spacer');
      lastMsgMeta.el.classList.add('grp-cont');
    }
    var senderName = personName(sender, '');
    var nameHtml = (inGroup && !mine && !grouped && senderName)
      ? '<div class="msg-sender">' + c.esc(senderName) + '</div>' : '';
    var cardsHtml = sharedAtts.map(sharedCardHtml).join('');
    if (legacy) {
      cardsHtml += '<div class="shared-card shared-loading" data-legacy="1"><div class="shared-media"><div class="shared-shimmer"></div></div>'
        + '<div class="shared-body"><div class="shared-text" style="margin:0 0 12px;">Loading shared '
        + (legacy.type === 'shared_profile' ? 'profile' : 'post') + '&hellip;</div></div></div>';
    }
    var timeHtml = c.timeAgo(m.createdAt || new Date().toISOString());
    var bubbleHtml = (noteText || atts || (!cardsHtml && !legacy))
      ? '<div class="bubble">' + c.esc(noteText) + atts + '<span class="mt in">' + timeHtml + '</span></div>' : '';
    var av = mine ? '' : '<img class="av msg-av" src="' + c.esc(c.avatarFor(sender)) + '" alt=""/>';
    var el = document.createElement('div');
    el.className = 'msg-row' + (mine ? ' mine' : '') + (grouped ? ' grp-follow' : '') + (animate ? ' pop' : '');
    el.innerHTML = av
      + '<div class="msg">' + nameHtml + bubbleHtml + cardsHtml
      + (bubbleHtml ? '' : '<div class="mt">' + timeHtml + '</div>') + '</div>';
    $('thread').appendChild(el);
    wireSharedClips(el);
    lastMsgMeta = { senderId: m.senderId, when: when, el: el };
    if (legacy) {
      var placeholder = el.querySelector('[data-legacy]');
      var fallbackHtml = '<div class="bubble">' + c.esc(rawText.trim()) + atts + '</div>';
      fetchLegacyShare(legacy).then(function (snap) {
        if (!placeholder || !placeholder.parentNode) return;
        if (!snap) { var nb = el.querySelector('.bubble'); if (nb) nb.parentNode.removeChild(nb); }
        var wrap = document.createElement('div');
        wrap.innerHTML = snap ? sharedCardHtml(snap) : fallbackHtml;
        var node = wrap.firstChild;
        placeholder.parentNode.replaceChild(node, placeholder);
        wireSharedClips(el);
      });
    }
    return el;
  }

  function scrollBottom(smooth) { var t = $('thread'); if (smooth && t.scrollTo) t.scrollTo({ top: t.scrollHeight, behavior: 'smooth' }); else t.scrollTop = t.scrollHeight; }

  // ── send ──
  function sendMessage() {
    if (!activeConv) return;
    var text = $('msgBox').value.trim();
    var atts = window._pendingAtts || [];
    if (!text && !atts.length) return;
    // The Enter key bypasses the disabled button, so guard on a flag too.
    if (sending) return;
    sending = true;
    var btn = $('sendBtn');
    btn.disabled = true;
    c.api('/messages/conversations/' + activeConv.id + '/messages', { method: 'POST', body: { messageText: text, attachments: atts } }).then(function (r) {
      sending = false;
      btn.disabled = false;
      if (!r.ok) { c.toast(r.d.message || 'Failed to send', true); return; }
      $('msgBox').value = '';
      window._pendingAtts = [];
      renderPendingAtts();
      // Paint the server's copy so the socket echo for the same id is skipped.
      var saved = (r.d.data && r.d.data.message) || null;
      if (saved && saved.id) {
        if (!saved.sender) saved.sender = me;
        if (typeof saved.messageText !== 'string' || !saved.messageText) {
          var names = atts.map(function (a) { return a.name; }).join(', ');
          saved.messageText = 'Sent file' + (names ? ': ' + names : '');
        }
        if (saved.attachments && saved.attachments.length) saved.attachments = atts;
        renderMessage(saved, true);
      } else {
        var attNames = atts.map(function (a) { return a.name; }).join(', ');
        if (!text) text = 'Sent file' + (attNames ? ': ' + attNames : '');
        renderMessage({ senderId: meId, sender: me, messageText: text, attachments: atts, createdAt: new Date().toISOString() }, true);
      }
      scrollBottom(true);
      refreshConversations();
    }).catch(function () {
      sending = false;
      btn.disabled = false;
      c.toast('Network error — message not sent', true);
    });
  }

  // ── attachments ──
  function handleAttach(files) {
    if (!files.length) return;
    if (!activeConv) { c.toast('Open a chat first, then attach', true); return; }
    if (files.length > 10) { c.toast('Max 10 files at a time', true); return; }
    for (var i = 0; i < files.length; i++) {
      if (files[i].size > 20 * 1024 * 1024) { c.toast('"' + files[i].name + '" is too large — max 20 MB per file', true); return; }
    }
    var fd = new FormData();
    for (var j = 0; j < files.length; j++) fd.append('files', files[j]);
    c.toast('Uploading…');
    fetch(API + '/messages/upload', { method: 'POST', headers: { 'Authorization': 'Bearer ' + c.token() }, body: fd })
      .then(function (r) {
        return r.text().then(function (t) {
          var d = null;
          try { d = JSON.parse(t); } catch (e) {}
          if (!r.ok || !d || !d.success) throw new Error((d && d.message) || ('Upload failed (' + r.status + ')'));
          return d;
        });
      })
      .then(function (d) {
        var atts = (d.data ? d.data.files : []) || [];
        if (!atts.length) { c.toast('Upload failed — no files received', true); return; }
        var attachedFiles = atts.map(function (f) { return { name: f.name || 'File', url: f.url, type: f.mimeType || '', size: f.size || 0 }; });
        window._pendingAtts = (window._pendingAtts || []).concat(attachedFiles);
        renderPendingAtts();
        c.toast('Attached ' + attachedFiles.length + ' file(s) — press Send');
        var sb = $('sendBtn'); if (sb) sb.focus();
      })
      .catch(function (e) { c.toast((e && e.message) || 'Network error — upload failed', true); });
  }

  function fmtSize(n) {
    n = Number(n) || 0;
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function renderPendingAtts() {
    var box = $('pendAtts');
    if (!box) return;
    var atts = window._pendingAtts || [];
    box.innerHTML = '';
    if (!atts.length) { box.style.display = 'none'; return; }
    box.style.display = 'flex';
    atts.forEach(function (a, i) {
      var chip = document.createElement('span');
      chip.className = 'pend-chip';
      var isImg = /^image\//.test(a.type || '') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(a.url || '');
      chip.innerHTML = (isImg ? '<img src="' + c.esc(a.url) + '" alt=""/>' : '<span class="pend-ico">\u{1F4CE}</span>') +
        '<span class="pend-name">' + c.esc(a.name || 'File') + '</span>' +
        '<button type="button" class="pend-x" title="Remove" aria-label="Remove ' + c.esc(a.name || 'file') + '">\u00D7</button>';
      chip.querySelector('.pend-x').addEventListener('click', function () {
        window._pendingAtts.splice(i, 1);
        renderPendingAtts();
      });
      box.appendChild(chip);
    });
  }

  // ── groups ──
  function loadGroups() {
    if (!c.token()) return;
    c.api('/messages/groups').then(function (r) {
      if (!r.ok) return;
      groups = (r.d.data && r.d.data.groups) || [];
      renderGroups();
    });
  }
  function renderGroups() {
    var el = $('groupPane');
    el.innerHTML = '<button class="primary" id="grpNew" style="margin-bottom:4px;">+ Create group</button>' +
      (groups.length ? '' : '<div style="padding:20px;text-align:center;color:#8a8ea3;font-size:13px;">No groups yet. Create one or join an open group.</div>');
    $('grpNew').addEventListener('click', function () { openGroupModal(); });
    if (!groups.length) return;
    groups.forEach(function (g) {
      var card = document.createElement('div');
      card.className = 'grp';
      var count = g.memberCount != null ? g.memberCount : ((g.members && g.members.length) || 0);
      var sub = (g.description ? g.description + ' · ' : '') + count + (count === 1 ? ' member' : ' members');
      card.innerHTML = groupAvatarHtml(g.name, groupPhotoOf(g), 'gi') +
        '<div class="gn"><b>' + c.esc(g.name) + '</b><div>' + c.esc(sub) + '</div></div>' +
        (g.joined ? '<button class="in">Joined</button><button class="open" data-gopen="' + c.esc(g.conversationId || '') + '">Open</button>' : '<button class="join" data-gjoin="' + c.esc(g.id) + '">Join</button>');
      var jb = card.querySelector('[data-gjoin]');
      if (jb) jb.addEventListener('click', function () {
        jb.disabled = true;
        c.api('/messages/groups/' + g.id + '/join', { method: 'POST' }).then(function (r) {
          jb.disabled = false;
          if (!r.ok) { c.toast(r.d.message || 'Failed', true); return; }
          c.toast('Joined!');
          loadGroups();
          refreshConversations();
          c.api('/community/quota').catch(function () {});
        }).catch(function () { jb.disabled = false; c.toast('Network error', true); });
      });
      var ob = card.querySelector('[data-gopen]');
      if (ob) ob.addEventListener('click', function () { if (g.conversationId) openConv(g.conversationId); });
      el.appendChild(card);
    });
  }

  // ── follow connections (only people you can add to groups) ──
  function relationLabel(p) {
    var r = String(p.relation || '').toLowerCase();
    if (r === 'mutual' || r === 'both' || (p.isFollowing && (p.isFollower || p.followsYou))) return 'Mutual';
    if (r === 'following' || p.isFollowing) return 'Following';
    if (r === 'follower' || r === 'follows_you' || r === 'followsyou' || p.isFollower || p.followsYou) return 'Follows you';
    return r ? r.charAt(0).toUpperCase() + r.slice(1).replace(/_/g, ' ') : '';
  }
  function normalizePerson(p) {
    return {
      id: p.id || p.userId,
      name: personName(p),
      avatar: p.profilePhoto || p.avatar || c.avatarFor(p),
      relation: relationLabel(p),
      sub: p.tagline || p.city || ''
    };
  }
  function fetchFollowConnections(q) {
    var path = '/messages/follow-connections' + (q ? '?q=' + encodeURIComponent(q) : '');
    return c.api(path).then(function (r) {
      if (!r.ok) throw new Error((r.d && r.d.message) || 'Could not load people');
      var d = r.d.data || {};
      var list = d.connections || d.users || (Array.isArray(d) ? d : []) || [];
      return list.map(normalizePerson).filter(function (p) { return p.id && p.id !== meId; });
    });
  }
  function personRowHtml(p) {
    return '<img class="pav" src="' + c.esc(p.avatar) + '" alt=""/>'
      + '<div class="person-meta"><div class="person-name">' + c.esc(p.name) + '</div>'
      + (p.sub ? '<div class="person-sub">' + c.esc(p.sub) + '</div>' : '') + '</div>'
      + (p.relation ? '<span class="rel-chip">' + c.esc(p.relation) + '</span>' : '');
  }

  // ── create group ──
  var groupCreate = { photoFile: null, photoUrl: '', selected: {}, people: [], seq: 0, busy: false };
  function setGroupPhotoPreview(file) {
    if (groupCreate.photoUrl) URL.revokeObjectURL(groupCreate.photoUrl);
    groupCreate.photoFile = file || null;
    groupCreate.photoUrl = file ? URL.createObjectURL(file) : '';
    var img = $('groupPhotoPreview'), fb = $('groupPhotoFallback');
    if (file) {
      img.src = groupCreate.photoUrl; img.style.display = 'block'; fb.style.display = 'none';
      $('groupPhotoHint').textContent = 'Group photo added';
      $('groupPhotoRemove').style.display = '';
    } else {
      img.removeAttribute('src'); img.style.display = 'none'; fb.style.display = 'flex';
      fb.textContent = initialOf($('groupName').value);
      $('groupPhotoHint').textContent = 'Add a group photo (optional)';
      $('groupPhotoRemove').style.display = 'none';
    }
  }
  function renderSelectedChips() {
    var ids = Object.keys(groupCreate.selected);
    var box = $('groupSelChips');
    box.className = 'sel-chips' + (ids.length ? ' on' : '');
    box.innerHTML = '';
    ids.forEach(function (id) {
      var p = groupCreate.selected[id];
      var chip = document.createElement('span');
      chip.className = 'sel-chip';
      chip.innerHTML = '<img src="' + c.esc(p.avatar) + '" alt=""/><span>' + c.esc(p.name) + '</span>'
        + '<button type="button" aria-label="Remove ' + c.esc(p.name) + '">&times;</button>';
      chip.querySelector('button').addEventListener('click', function () {
        delete groupCreate.selected[id];
        renderSelectedChips();
        renderGroupPeople();
      });
      box.appendChild(chip);
    });
    $('groupSelCount').textContent = ids.length ? ids.length + ' selected' : '';
  }
  function renderGroupPeople() {
    var el = $('groupPeopleList');
    var term = ($('groupPeopleSearch').value || '').trim();
    el.innerHTML = '';
    if (!groupCreate.people.length) {
      el.innerHTML = '<div class="people-empty"><span class="empty-ico"><svg viewBox="0 0 24 24" style="width:24px;height:24px;fill:none;stroke:#6C3FE8;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.6 15.4c1.6.7 2.6 2.2 3 4.6"/></svg></span><b>' + (term ? 'No matches' : 'No one to add yet') + '</b>'
        + (term ? 'No one in your followers or following matches that search.' : 'Follow people or get followers to add them.') + '</div>';
      return;
    }
    groupCreate.people.forEach(function (p) {
      var sel = !!groupCreate.selected[p.id];
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'person-row' + (sel ? ' sel' : '');
      row.setAttribute('aria-pressed', sel ? 'true' : 'false');
      row.innerHTML = personRowHtml(p) + '<span class="person-check">' + (sel ? '&#10003;' : '') + '</span>';
      row.addEventListener('click', function () {
        if (groupCreate.selected[p.id]) delete groupCreate.selected[p.id];
        else groupCreate.selected[p.id] = p;
        renderSelectedChips();
        renderGroupPeople();
      });
      el.appendChild(row);
    });
  }
  function loadGroupPeople() {
    var seq = ++groupCreate.seq;
    var term = ($('groupPeopleSearch').value || '').trim();
    $('groupPeopleList').innerHTML = '<div class="people-empty">Loading people…</div>';
    fetchFollowConnections(term).then(function (people) {
      if (seq !== groupCreate.seq) return;
      groupCreate.people = people;
      renderGroupPeople();
    }).catch(function (e) {
      if (seq !== groupCreate.seq) return;
      $('groupPeopleList').innerHTML = '<div class="people-empty"><b>Could not load people</b>' + c.esc((e && e.message) || 'Try again in a moment.') + '</div>';
    });
  }
  function updateGroupCounters() {
    $('groupNameCount').textContent = $('groupName').value.length + '/80';
    $('groupDescCount').textContent = $('groupDesc').value.length + '/200';
    if (!groupCreate.photoFile) $('groupPhotoFallback').textContent = initialOf($('groupName').value);
  }
  function openGroupModal() {
    groupCreate.selected = {}; groupCreate.people = []; groupCreate.busy = false;
    $('groupName').value = '';
    $('groupDesc').value = '';
    $('groupPeopleSearch').value = '';
    $('groupErr').textContent = '';
    $('groupPhotoFile').value = '';
    setGroupPhotoPreview(null);
    renderSelectedChips();
    updateGroupCounters();
    var ok = $('groupOk');
    ok.disabled = false; ok.textContent = 'Create group';
    $('groupCancel').disabled = false;
    $('groupModal').classList.add('open');
    loadGroupPeople();
  }
  function uploadGroupPhoto(groupId, file) {
    var fd = new FormData();
    fd.append('photo', file);
    return fetch(API + '/messages/groups/' + encodeURIComponent(groupId) + '/photo', {
      method: 'POST', headers: { 'Authorization': 'Bearer ' + c.token() }, body: fd
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.success === false) throw new Error(d.message || 'Photo upload failed');
        var data = d.data || {};
        return data.photoUrl || (data.group && data.group.photoUrl) || data.url || '';
      });
    });
  }
  function applyGroupPhoto(groupId, photoUrl) {
    groups.forEach(function (g) { if (g.id === groupId) g.photoUrl = photoUrl || ''; });
    convs.forEach(function (cv) {
      if (cv.isGroup && (cv.communityGroupId === groupId || cv.groupId === groupId)) cv.groupPhoto = photoUrl || '';
    });
    renderGroups();
    renderConversations();
    if (activeConv && activeConv.isGroup && (activeConv.communityGroupId === groupId || activeConv.groupId === groupId)) {
      activeConv.groupPhoto = photoUrl || '';
      renderHeader(activeConv);
    }
  }
  function createGroup() {
    if (groupCreate.busy) return;
    var name = ($('groupName').value || '').trim();
    if (!name) { $('groupErr').textContent = 'Give your group a name'; $('groupName').focus(); return; }
    groupCreate.busy = true;
    $('groupErr').textContent = '';
    var ok = $('groupOk');
    ok.disabled = true; ok.textContent = 'Creating…';
    $('groupCancel').disabled = true;
    var memberIds = Object.keys(groupCreate.selected);
    var photoFile = groupCreate.photoFile;
    c.api('/messages/groups', {
      method: 'POST',
      body: { name: name, description: ($('groupDesc').value || '').trim(), memberIds: memberIds }
    }).then(function (r) {
      if (!r.ok) throw new Error((r.d && r.d.message) || 'Could not create group');
      var d = r.d.data || {};
      var group = d.group || {};
      var gid = group.id || d.id || d.groupId;
      var convId = d.conversationId || group.conversationId || null;
      var finish = function (photoFailed) {
        groupCreate.busy = false;
        $('groupModal').classList.remove('open');
        c.toast(photoFailed ? 'Group created, but the photo could not be uploaded' : 'Group created!', !!photoFailed);
        loadGroups();
        refreshConversations().then(function () { if (convId) openConv(convId); });
      };
      if (photoFile && gid) {
        ok.textContent = 'Uploading photo…';
        uploadGroupPhoto(gid, photoFile).then(function (url) {
          if (url) applyGroupPhoto(gid, url);
          finish(false);
        }).catch(function () { finish(true); });
      } else {
        finish(false);
      }
    }).catch(function (e) {
      groupCreate.busy = false;
      ok.disabled = false; ok.textContent = 'Create group';
      $('groupCancel').disabled = false;
      $('groupErr').textContent = (e && e.message) || 'Could not create group';
    });
  }

  // ── group info ──
  var groupDetail = { id: null, group: null, members: [], isOwner: false, seq: 0, photoBusy: false };
  function findGroupId(id) {
    var found = null;
    groups.forEach(function (g) { if (!found && (g.id === id || g.conversationId === id)) found = g.id; });
    if (found) return Promise.resolve(found);
    convs.forEach(function (cv) {
      if (!found && cv.isGroup && (cv.id === id || cv.conversationId === id) && (cv.communityGroupId || cv.groupId)) {
        found = cv.communityGroupId || cv.groupId;
      }
    });
    if (found) return Promise.resolve(found);
    return c.api('/messages/groups').then(function (r) {
      var gs = (r.d && r.d.data && r.d.data.groups) || [];
      if (r.ok) groups = gs;
      var hit = null;
      gs.forEach(function (g) { if (!hit && (g.id === id || g.conversationId === id)) hit = g.id; });
      return hit;
    });
  }
  function renderGroupDetail() {
    var g = groupDetail.group || {};
    var photo = groupPhotoOf(g);
    $('gdName').textContent = g.name || 'Group';
    $('gdDesc').textContent = g.description || '';
    $('gdDesc').style.display = g.description ? '' : 'none';
    var count = groupDetail.members.length || g.memberCount || 0;
    $('gdMeta').textContent = count + (count === 1 ? ' member' : ' members');
    var img = $('gdPhotoImg'), fb = $('gdPhotoFallback');
    if (photo) { img.src = photo; img.style.display = 'block'; fb.style.display = 'none'; }
    else { img.removeAttribute('src'); img.style.display = 'none'; fb.style.display = 'flex'; fb.textContent = initialOf(g.name); }
    var circle = $('gdPhotoCircle');
    circle.classList.toggle('clickable', groupDetail.isOwner);
    if (groupDetail.isOwner) circle.setAttribute('for', 'gdPhotoFile'); else circle.removeAttribute('for');
    $('gdPhotoBadge').style.display = groupDetail.isOwner ? 'flex' : 'none';
    $('gdPhotoActs').className = 'gd-photo-acts' + (groupDetail.isOwner ? ' on' : '');
    $('gdPhotoRemove').style.display = photo ? '' : 'none';
    // Invite stays owner-only (backend enforces it too).
    $('gdInviteWrap').style.display = groupDetail.isOwner ? '' : 'none';
    $('gdMembersHead').textContent = 'Members · ' + count;
    var box = $('gdMembers');
    box.innerHTML = '';
    if (!groupDetail.members.length) {
      box.innerHTML = '<div class="people-empty">No members yet.</div>';
    }
    groupDetail.members.forEach(function (m) {
      var row = document.createElement('div');
      row.className = 'member-row';
      var chips = '';
      if (m.id === g.ownerId) chips += '<span class="role-chip owner">Owner</span>';
      if (m.id === meId) chips += '<span class="role-chip you">You</span>';
      row.innerHTML = '<img src="' + c.esc(c.avatarFor(m)) + '" alt=""/>'
        + '<div class="member-meta"><div class="member-name">' + c.esc(personName(m)) + '</div>'
        + ((m.tagline || m.city) ? '<div class="member-sub">' + c.esc(m.tagline || m.city) + '</div>' : '') + '</div>' + chips;
      box.appendChild(row);
    });
  }
  function loadInvitePeople() {
    if (!groupDetail.isOwner) return;
    var seq = ++groupDetail.seq;
    var term = ($('gdInviteSearch').value || '').trim();
    var memberIds = {};
    groupDetail.members.forEach(function (m) { memberIds[m.id] = 1; });
    $('gdInviteList').innerHTML = '<div class="people-empty">Loading people…</div>';
    fetchFollowConnections(term).then(function (people) {
      if (seq !== groupDetail.seq) return;
      var eligible = people.filter(function (p) { return !memberIds[p.id]; });
      var el = $('gdInviteList');
      el.innerHTML = '';
      if (!eligible.length) {
        el.innerHTML = '<div class="people-empty"><span class="empty-ico"><svg viewBox="0 0 24 24" style="width:24px;height:24px;fill:none;stroke:#6C3FE8;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.6 15.4c1.6.7 2.6 2.2 3 4.6"/></svg></span><b>' + (term ? 'No matches' : 'No one to add yet') + '</b>'
          + (term ? 'No one in your followers or following matches that search.' : 'Follow people or get followers to add them.') + '</div>';
        return;
      }
      eligible.forEach(function (p) {
        var row = document.createElement('div');
        row.className = 'person-row static';
        row.innerHTML = personRowHtml(p) + '<button type="button" class="person-add">Add</button>';
        var btn = row.querySelector('.person-add');
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          btn.disabled = true; btn.textContent = 'Adding…';
          $('gdErr').textContent = '';
          c.api('/messages/groups/' + groupDetail.id + '/invite', { method: 'POST', body: { userId: p.id } }).then(function (r) {
            if (!r.ok) {
              btn.disabled = false; btn.textContent = 'Add';
              $('gdErr').textContent = (r.d && r.d.message) || 'Could not add ' + p.name;
              return;
            }
            btn.textContent = 'Added';
            btn.classList.add('added');
            c.toast(p.name + ' added to the group');
            refreshConversations();
            loadGroups();
            // Refresh member rows without closing the modal or losing search.
            c.api('/messages/groups/' + groupDetail.id).then(function (r2) {
              if (!r2.ok || !$('groupDetailModal').classList.contains('open')) return;
              groupDetail.group = r2.d.data.group || groupDetail.group;
              groupDetail.members = r2.d.data.members || groupDetail.members;
              renderGroupDetail();
            }).catch(function () {});
          }).catch(function () {
            btn.disabled = false; btn.textContent = 'Add';
            $('gdErr').textContent = 'Network error — could not add ' + p.name;
          });
        });
        el.appendChild(row);
      });
    }).catch(function (e) {
      if (seq !== groupDetail.seq) return;
      $('gdInviteList').innerHTML = '<div class="people-empty"><b>Could not load people</b>' + c.esc((e && e.message) || 'Try again in a moment.') + '</div>';
    });
  }
  function openGroupDetail(groupId) {
    if (!groupId) return;
    findGroupId(groupId).then(function (gid) {
      if (!gid) { c.toast('Could not load group details', true); return null; }
      activeGroupId = gid;
      groupDetail.id = gid;
      return c.api('/messages/groups/' + gid);
    }).then(function (r) {
      if (!r) return;
      if (!r.ok) { c.toast('Could not load group details', true); return; }
      var d = r.d.data || {};
      groupDetail.group = d.group || {};
      groupDetail.members = d.members || [];
      groupDetail.isOwner = groupDetail.group.ownerId === meId;
      $('gdErr').textContent = '';
      $('gdInviteSearch').value = '';
      renderGroupDetail();
      $('groupDetailModal').classList.add('open');
      loadInvitePeople();
    }).catch(function () { c.toast('Could not load group details', true); });
  }
  function setGroupPhotoBusy(busy, label) {
    groupDetail.photoBusy = busy;
    var change = $('gdPhotoChange'), remove = $('gdPhotoRemove');
    change.classList.toggle('disabled', busy);
    change.textContent = busy ? (label || 'Working…') : 'Change photo';
    remove.disabled = busy;
  }
  function changeGroupPhoto(file) {
    if (!file || !groupDetail.id || groupDetail.photoBusy) return;
    setGroupPhotoBusy(true, 'Uploading…');
    $('gdErr').textContent = '';
    uploadGroupPhoto(groupDetail.id, file).then(function (url) {
      setGroupPhotoBusy(false);
      if (url) {
        groupDetail.group.photoUrl = url;
        applyGroupPhoto(groupDetail.id, url);
        renderGroupDetail();
        c.toast('Group photo updated');
      } else {
        openGroupDetail(groupDetail.id);
        loadGroups(); refreshConversations();
        c.toast('Group photo updated');
      }
    }).catch(function (e) {
      setGroupPhotoBusy(false);
      $('gdErr').textContent = (e && e.message) || 'Could not upload photo';
    });
  }
  function removeGroupPhoto() {
    if (!groupDetail.id || groupDetail.photoBusy) return;
    setGroupPhotoBusy(true, 'Removing…');
    $('gdErr').textContent = '';
    fetch(API + '/messages/groups/' + encodeURIComponent(groupDetail.id) + '/photo', {
      method: 'DELETE', headers: { 'Authorization': 'Bearer ' + c.token() }
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.success === false) throw new Error(d.message || 'Could not remove photo');
        setGroupPhotoBusy(false);
        groupDetail.group.photoUrl = '';
        applyGroupPhoto(groupDetail.id, '');
        renderGroupDetail();
        c.toast('Group photo removed');
      });
    }).catch(function (e) {
      setGroupPhotoBusy(false);
      $('gdErr').textContent = (e && e.message) || 'Could not remove photo';
    });
  }

  // ── share flow ──
  // -- share flow --
  function kindLabel(k) {
    return { GIG: 'Gig', BARTER: 'Barter', WIN: 'Win', TIPS: 'Tip', POST: 'Post', REEL: 'Clip', CLIP: 'Clip', PROJECT: 'Project' }[k] || 'Post';
  }
  function isVideoMedia(m) {
    if (!m) return false;
    var t = String(m.type || '');
    var u = String(m.url || '');
    return /^video\//.test(t) || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(u);
  }
  function isImageMedia(m) {
    if (!m) return false;
    var t = String(m.type || '');
    var u = String(m.url || '');
    return /^image\//.test(t) || /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(u);
  }
  function loadShare() {
    if (shareProfileId) {
      if (!c.token()) { c.openLogin(); return; }
      c.api('/community/users/' + encodeURIComponent(shareProfileId)).then(function (r) {
        if (!r.ok) return;
        var u = (r.d.data && r.d.data.user) || {};
        var nm = String(u.firstName || 'Member') + (u.lastName ? ' ' + u.lastName : '');
        var av = c.avatarFor(u);
        $('sharePreview').innerHTML =
          '<div class="share-card">' +
            '<img class="share-card-av" src="' + c.esc(av) + '" alt=""/>' +
            '<div class="share-card-meta"><b>' + c.esc(nm) + '</b><span>' + c.esc(u.tagline || 'Grit&Gigs profile') + '</span></div>' +
          '</div>';
        window._share = { kind: 'profile', id: shareProfileId, title: nm, avatar: av, media: null };
        window._shareAuthorId = shareProfileId;
        window._shareAuthorLabel = 'Message ' + nm;
        window._shareAuthorAvatar = av;
        renderShareTargets();
        $('shareModal').classList.add('open');
      });
      return;
    }
    if (!sharePostId) return;
    if (!c.token()) { c.openLogin(); return; }
    c.api('/community/posts/' + sharePostId).then(function (r) {
      if (!r.ok) return;
      var row = r.d.data, p = row.post || row, author = row.author || {};
      var authorName = String(author.firstName || 'Member') + (author.lastName ? ' ' + author.lastName : '');
      var media = (p.media && p.media[0]) || null;
      var kind = p.kind || 'POST';
      var text = String(p.content || '').trim();
      var thumb = '';
      if (media && isImageMedia(media)) {
        thumb = '<img class="share-card-thumb" src="' + c.esc(media.url) + '" alt=""/>';
      } else if (media && isVideoMedia(media)) {
        thumb = '<video class="share-card-thumb" src="' + c.esc(media.url) + '#t=0.1" muted playsinline preload="metadata"></video>';
      } else {
        thumb = '<div class="share-card-thumb share-card-thumb-fallback">' + c.esc(kindLabel(kind)) + '</div>';
      }
      $('sharePreview').innerHTML =
        '<div class="share-card">' +
          thumb +
          '<div class="share-card-meta">' +
            '<div class="share-card-author"><img class="share-card-av" src="' + c.esc(c.avatarFor(author)) + '" alt=""/><b>' + c.esc(authorName) + '</b></div>' +
            '<span class="share-card-kind">' + c.esc(kindLabel(kind)) + '</span>' +
            '<span class="share-card-text">' + c.esc(text.slice(0, 90) || 'Shared from Grit&Gigs') + (text.length > 90 ? '...' : '') + '</span>' +
          '</div>' +
        '</div>';
      window._share = { postId: sharePostId, kind: kind, title: authorName, authorName: authorName, avatar: c.avatarFor(author), media: media, text: text };
      window._shareAuthorId = author.id;
      window._shareAuthorLabel = 'Message ' + (author.firstName || 'author');
      window._shareAuthorAvatar = c.avatarFor(author);
      renderShareTargets();
      $('shareModal').classList.add('open');
    });
  }
  function sharePayload(note) {
    var s = window._share || {};
    // Server snapshots the post/profile into a rich attachment; the
    // message text is the user's note only (no link, no media copy).
    if (s.kind === 'profile') return { messageText: note || '', sharedProfileId: s.id };
    return { messageText: note || '', sharedPostId: s.postId };
  }
  function renderShareTargets() {
    var el = $('shareTargets');
    el.innerHTML = '';
    convs.forEach(function (cv) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'share-target';
      var targetAv = cv.isGroup
        ? groupAvatarHtml(convName(cv), groupPhotoOf(cv), 'share-target-av')
        : '<img class="share-target-av" src="' + c.esc(convAvatar(cv)) + '" alt=""/>';
      var targetCount = cv.memberCount || (cv.members && cv.members.length) || 1;
      row.innerHTML = targetAv +
        '<div class="share-target-meta"><div class="share-target-name">' + c.esc(convName(cv)) + '</div><div class="share-target-sub">' + c.esc(cv.isGroup ? (targetCount + (targetCount === 1 ? ' member' : ' members')) : ((cv.otherUser && cv.otherUser.city) || 'Grit&Gigs member')) + '</div></div>' +
        '<span class="share-target-send">Send</span>';
      row.addEventListener('click', function () { doShare(cv.id); });
      el.appendChild(row);
    });
    if (window._shareAuthorId) {
      var authorRow = document.createElement('button');
      authorRow.type = 'button';
      authorRow.className = 'share-target';
      var aName = window._shareAuthorLabel || 'Message author';
      authorRow.innerHTML = '<img class="share-target-av" src="' + c.esc(window._shareAuthorAvatar || 'https://api.dicebear.com/9.x/initials/svg?seed=GG&backgroundColor=6C3FE8&textColor=ffffff') + '" alt=""/>' +
        '<div class="share-target-meta"><div class="share-target-name">' + c.esc(aName) + '</div><div class="share-target-sub">Start a direct chat</div></div>' +
        '<span class="share-target-send">Send</span>';
      authorRow.addEventListener('click', function () {
        var authorId = window._shareAuthorId;
        if (!authorId) { $('shareErr').textContent = 'Author unavailable'; return; }
        c.api('/messages/conversations/with/' + authorId, { method: 'POST' }).then(function (r) {
          if (!r.ok) { $('shareErr').textContent = r.d.message || 'Failed'; return; }
          var convId = (r.d.data && (r.d.data.conversation && r.d.data.conversation.id || r.d.data.id));
          var note = ($('shareNote').value || '').trim();
          var payload = sharePayload(note);
          c.api('/messages/conversations/' + convId + '/messages', { method: 'POST', body: payload }).then(function (r2) {
            if (!r2.ok) { $('shareErr').textContent = r2.d.message || 'Failed'; return; }
            $('shareModal').classList.remove('open');
            c.toast('Sent!');
            refreshConversations();
            setTimeout(function () { openConv(convId); }, 100);
          });
        });
      });
      el.appendChild(authorRow);
    }
  }
  function doShare(convId) {
    var note = ($('shareNote').value || '').trim();
    var payload = sharePayload(note);
    c.api('/messages/conversations/' + convId + '/messages', { method: 'POST', body: payload }).then(function (r) {
      if (!r.ok) { $('shareErr').textContent = r.d.message || 'Failed'; return; }
      $('shareModal').classList.remove('open');
      c.toast('Sent!');
      refreshConversations();
      setTimeout(function () { openConv(convId); }, 100);
    });
  }

  // ── not authed ──
  function renderNotAuthed() {
    $('convList').innerHTML = '<div style="padding:20px;text-align:center;color:var(--dusk,#6b7280);font-size:13px;">Sign in to see your messages.</div><button class="primary" id="joinBtn" style="margin:0 auto;display:block;">Sign in</button>';
    var b = $('joinBtn');
    if (b) b.addEventListener('click', function () { c.openLogin(); });
  }

  // ── mark read ──
  function markRead(convId) {
    c.api('/messages/conversations/' + convId + '/read', { method: 'PUT' }).catch(function () {});
  }

  // ── wiring ──
  $('#sendBtn').addEventListener('click', sendMessage);
  $('#msgBox').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
  $('#msgBox').addEventListener('input', function () {
    if (!activeConv || !socket) return;
    var now = Date.now();
    if (now - lastTypingEmit < 1400) return;
    lastTypingEmit = now;
    socket.emit('typing', { conversationId: activeConv.id });
  });
  $('#attFile').addEventListener('change', function () { handleAttach(this.files); this.value = ''; });
  $('#convSearch').addEventListener('input', renderConversations);

  $('#tabChats').addEventListener('click', function () {
    $('tabChats').classList.add('on'); $('tabGroups').classList.remove('on');
    $('convList').style.display = ''; $('groupPane').style.display = 'none';
  });
  $('#tabGroups').addEventListener('click', function () {
    $('tabGroups').classList.add('on'); $('tabChats').classList.remove('on');
    $('convList').style.display = 'none'; $('groupPane').style.display = '';
    loadGroups();
  });

  function resolveGgId(v) {
    var s = (v || '').trim();
    var hex = s.toUpperCase().indexOf('G&G-') === 0 ? s.slice(4) : s;
    if (!/^[0-9A-Fa-f]{8}$/.test(hex)) return Promise.resolve(s);
    return c.api('/users/by-ggid/' + encodeURIComponent(hex)).then(function (r) {
      var users = (r.d && r.d.data && r.d.data.users) || [];
      if (!r.ok || !users.length) throw new Error((r.d && r.d.message) || 'No user found with that G&G ID');
      if (users.length > 1) throw new Error('Multiple matches — use the full G&G ID');
      return users[0].id;
    });
  }

  $('#newChat').addEventListener('click', function () {
    if (!c.token()) { c.openLogin(); return; }
    $('newChatId').value = ''; $('newChatErr').textContent = '';
    $('newChatModal').classList.add('open');
  });
  $('#newChatOk').addEventListener('click', function () {
    var raw = ($('newChatId').value || '').trim();
    if (!raw) { $('newChatErr').textContent = 'Paste a profile link, profile id or G&G ID'; return; }
    $('newChatErr').textContent = '';
    var id = raw.indexOf('id=') !== -1 ? decodeURIComponent(raw.split('id=').pop().split('&')[0]) : raw;
    resolveGgId(id).then(function (uid) {
      return c.api('/messages/conversations/with/' + encodeURIComponent(uid), { method: 'POST', body: {} });
    }).then(function (r) {
      if (!r.ok) { $('newChatErr').textContent = r.d.message || 'Failed'; return; }
      $('newChatModal').classList.remove('open');
      refreshConversations().then(function () { openConv(r.d.data.id || r.d.data.conversation.id); });
    }).catch(function (e) { $('newChatErr').textContent = (e && e.message) || 'Could not find that user'; });
  });
  $('#newChatCancel').addEventListener('click', function () { $('newChatModal').classList.remove('open'); });
  $('#newChatModal').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });

  $('#groupOk').addEventListener('click', createGroup);
  $('#groupCancel').addEventListener('click', function () { if (!groupCreate.busy) $('groupModal').classList.remove('open'); });
  $('#groupModal').addEventListener('click', function (e) { if (e.target === this && !groupCreate.busy) this.classList.remove('open'); });
  $('#groupName').addEventListener('input', updateGroupCounters);
  $('#groupDesc').addEventListener('input', updateGroupCounters);
  $('#groupPhotoFile').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (f && !/^image\//.test(f.type || '')) { $('groupErr').textContent = 'Choose an image for the group photo'; this.value = ''; return; }
    if (f && f.size > 10 * 1024 * 1024) { $('groupErr').textContent = 'Group photo must be under 10 MB'; this.value = ''; return; }
    $('groupErr').textContent = '';
    setGroupPhotoPreview(f || null);
  });
  $('#groupPhotoRemove').addEventListener('click', function () {
    $('groupPhotoFile').value = '';
    setGroupPhotoPreview(null);
  });
  var groupSearchTimer = null;
  $('#groupPeopleSearch').addEventListener('input', function () {
    clearTimeout(groupSearchTimer);
    groupSearchTimer = setTimeout(loadGroupPeople, 250);
  });

  var gdSearchTimer = null;
  $('#gdInviteSearch').addEventListener('input', function () {
    clearTimeout(gdSearchTimer);
    gdSearchTimer = setTimeout(loadInvitePeople, 250);
  });
  $('#gdPhotoFile').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (f && !/^image\//.test(f.type || '')) { $('gdErr').textContent = 'Choose an image for the group photo'; return; }
    if (f && f.size > 10 * 1024 * 1024) { $('gdErr').textContent = 'Group photo must be under 10 MB'; return; }
    changeGroupPhoto(f);
  });
  $('#gdPhotoRemove').addEventListener('click', removeGroupPhoto);
  $('#gdClose').addEventListener('click', function () { $('groupDetailModal').classList.remove('open'); });
  $('#groupDetailModal').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });

  $('#shareCancel').addEventListener('click', function () { $('shareModal').classList.remove('open'); });
  $('#shareModal').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });

  // ── boot ──
  if (me && me.id) {
    var av = document.getElementById('navAv');
    if (av) av.src = c.avatarFor(me);
  }
  if (!isMobile()) document.body.classList.remove('msg-open');
  refreshConversations();
  connectSocket();
  loadOnline();
  loadBarterBanner();

  // If a share requested, fetch the post then open targets (also captures author id).
  if (sharePostId) {
    c.api('/community/posts/' + sharePostId).then(function (r) {
      if (!r.ok) return;
      var row = r.d.data, author = row.author || {};
      window._shareAuthorId = author.id;
      loadShare();
    });
  } else if (shareProfileId) {
    loadShare();
  } else if (startUserId) {
    var ctxBody = {};
    var ctxMatch = q.get('matchId'); if (ctxMatch) ctxBody.matchId = ctxMatch;
    var ctxOrder = q.get('orderId'); if (ctxOrder) ctxBody.orderId = ctxOrder;
    var ctxBid = q.get('bidId'); if (ctxBid) ctxBody.projectBidId = ctxBid;
    c.api('/messages/conversations/with/' + encodeURIComponent(startUserId), { method: 'POST', body: ctxBody }).then(function (r) {
      if (!r.ok) { c.toast(r.d.message || 'Could not start chat', true); return; }
      refreshConversations().then(function () { openConv(r.d.data.id || r.d.data.conversation.id); });
    });
  }

  // reconnect if a fresh access token appears after refresh failure
  setInterval(function () {
    if (!socket && c.token()) { connectSocket(); joinConversation(activeConv ? activeConv.id : null); }
  }, 60000);
})();