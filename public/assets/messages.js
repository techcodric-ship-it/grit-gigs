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
  var presence = {}; // userId -> { online, lastSeenAt }
  var requestCount = 0;
  var activeTab = 'chats';
  // Open pending-outgoing conv with no message yet: composer is enabled for
  // the first (request) message only, then locks until accepted.
  var awaitingFirstMessage = false;
  var typingFrom = null;
  var typingTimer = null;
  var lastTypingEmit = 0;
  var headerSubBase = '';
  var sending = false;
  // Ids already painted in the open thread. The server echoes our own message
  // back over the socket, so this stops the optimistic bubble and the socket
  // copy from both landing.
  var seenMsgIds = {};
  var mediaItems = []; // attachments in open thread, for lightbox prev/next
  var lbIndex = -1;
  // Swipe-to-reply: loaded messages by id (quote lookup + scroll target)
  // and the message currently quoted in the composer, if any.
  var messagesById = {};
  var replyingTo = null; // { id, senderId, senderName, text, hasMedia, conversationId }

  var q = new URLSearchParams(location.search);
  var sharePostId = q.get('share');
  var shareProfileId = q.get('shareprofile');
  var startUserId = q.get('to');
  var deepConvId = q.get('conversation');
  var deepTab = q.get('tab');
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
          if (renderMessage(m, true) && m.senderId !== meId && !isPendingIncoming(activeConv)) markRead(activeConv.id);
          scrollBottom(true);
        }
        refreshConversations();
      });
      socket.on('message:reaction', function (d) {
        if (!d || !activeConv || d.conversationId !== activeConv.id) return;
        applyReactions(d.messageId, d.reactions);
      });
      socket.on('message:read', function (d) {
        if (!d || !activeConv || d.conversationId !== activeConv.id) return;
        if (d.readerId && d.readerId === meId) return;
        document.querySelectorAll('#thread .msg-row.mine').forEach(function (row) { row.setAttribute('data-read', '1'); });
        updateTicks();
      });
      socket.on('message:request', function (d) {
        refreshConversations().then(function () {
          if (d && d.conversationId && (!activeConv || activeConv.id !== d.conversationId)
            && String(d.requestStatus || 'pending') === 'pending') {
            var cv = findConv(d.conversationId);
            if (cv && isPendingIncoming(cv)) c.toast('New message request from ' + convName(cv));
          }
        });
      });
      socket.on('message:request-accepted', function (d) {
        refreshConversations().then(function () {
          var cv = d && d.conversationId ? findConv(d.conversationId) : null;
          if (cv && !cv.isGroup && cv.requesterId === meId) c.toast(convName(cv) + ' accepted your message request');
          else if (!d || !d.conversationId) c.toast('Your message request was accepted');
        });
      });
      socket.on('message:request-declined', function () {
        refreshConversations();
      });
      socket.on('notification:new', function (n) {
        if (c.refreshUnreadBadges) c.refreshUnreadBadges();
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
        presence[d.userId] = { online: true, lastSeenAt: d.lastSeenAt || (presence[d.userId] || {}).lastSeenAt || null };
        refreshPresenceUi();
      });
      socket.on('user:offline', function (d) {
        if (!d || !d.userId) return;
        delete onlineIds[d.userId];
        presence[d.userId] = { online: false, lastSeenAt: d.lastSeenAt || new Date().toISOString() };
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
  // ── message requests + presence ──
  function reqStatus(cv) {
    if (!cv || cv.isGroup) return 'accepted';
    var st = String(cv.requestStatus || 'accepted').toLowerCase();
    return (st === 'pending' || st === 'declined') ? st : 'accepted';
  }
  function isPendingIncoming(cv) { return reqStatus(cv) === 'pending' && cv.requesterId !== meId; }
  function isPendingOutgoing(cv) { return reqStatus(cv) === 'pending' && cv.requesterId === meId; }
  function isDeclined(cv) { return reqStatus(cv) === 'declined'; }
  function findConv(id) {
    for (var i = 0; i < convs.length; i++) if (convs[i].id === id) return convs[i];
    return null;
  }
  function findDirectConv(userId) {
    for (var i = 0; i < convs.length; i++) {
      var cv = convs[i];
      if (!cv.isGroup && cv.otherUser && cv.otherUser.id === userId) return cv;
    }
    return null;
  }
  function presenceOf(user) {
    if (!user || !user.id) return { online: false, lastSeenAt: null };
    var pr = presence[user.id] || {};
    return {
      online: !!(onlineIds[user.id] || pr.online || user.isOnline),
      lastSeenAt: pr.lastSeenAt || user.lastSeenAt || null
    };
  }
  function lastSeenLabel(ts) {
    var d = new Date(ts);
    if (!ts || isNaN(d)) return '';
    var sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (sec < 60) return 'Active just now';
    if (sec < 3600) return 'Active ' + Math.floor(sec / 60) + 'm ago';
    if (sec < 86400) return 'Active ' + Math.floor(sec / 3600) + 'h ago';
    return 'Active ' + Math.floor(sec / 86400) + 'd ago';
  }
  function presenceLabel(user, fallback) {
    var pr = presenceOf(user);
    if (pr.online) return 'Online';
    var seen = lastSeenLabel(pr.lastSeenAt);
    return seen || fallback || 'Grit&Gigs member';
  }
  function seedPresence(cv) {
    var o = cv && cv.otherUser;
    if (!o || !o.id) return;
    if (o.isOnline) onlineIds[o.id] = 1;
    if (o.lastSeenAt || o.isOnline) {
      var cur = presence[o.id] || {};
      presence[o.id] = {
        online: !!(cur.online || o.isOnline || onlineIds[o.id]),
        lastSeenAt: o.lastSeenAt || cur.lastSeenAt || null
      };
    }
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
  // Group avatar: photo when we have one, PULSE yellow initial tile otherwise.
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
      var sysPrev = parseBarterSystemMessage(lm.messageText);
      if (sysPrev) return sysPrev.title;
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
      var data = r.d.data || {};
      convs = data.conversations || [];
      convs.forEach(seedPresence);
      requestCount = data.requestCount != null
        ? Number(data.requestCount) || 0
        : convs.filter(isPendingIncoming).length;
      syncActiveConv();
      renderActivePane();
      bumpMsgBadge();
      updateHeaderSub();
      updateTicks();
    });
  }
  // Keep the open conversation's request status / presence in step with the
  // freshest list copy (accept/decline can land via socket or another tab).
  function syncActiveConv() {
    if (!activeConv) return;
    var fresh = findConv(activeConv.id);
    if (!fresh) return;
    var wasStatus = reqStatus(activeConv);
    activeConv = fresh;
    if (reqStatus(fresh) !== 'pending') awaitingFirstMessage = false;
    if (wasStatus !== reqStatus(fresh)) {
      renderHeader(fresh);
      if (reqStatus(fresh) === 'accepted') markRead(fresh.id);
    }
    renderRequestBanner();
  }
  function bumpMsgBadge() {
    var n = 0;
    convs.forEach(function (cv) { if (!isPendingIncoming(cv)) n += Number(cv.unreadCount || 0); });
    n += Number(requestCount || 0);
    var b = $('msgBadge');
    if (b) { b.style.display = n > 0 ? 'grid' : 'none'; b.textContent = n > 99 ? '99+' : String(n); }
    var rb = $('reqBadge');
    if (rb) {
      rb.textContent = requestCount > 99 ? '99+' : String(requestCount);
      rb.classList.toggle('on', requestCount > 0);
    }
  }
  function renderActivePane() {
    if (activeTab === 'requests') renderRequests();
    else if (activeTab === 'chats') renderConversations();
  }

  function loadOnline() {
    if (!c.token()) return Promise.resolve();
    return c.api('/messages/online-users').then(function (r) {
      if (!r.ok) return;
      var data = r.d.data || {};
      var ids = data.onlineUserIds || [];
      onlineIds = {};
      ids.forEach(function (id) { onlineIds[id] = 1; });
      var map = data.presence || {};
      Object.keys(map).forEach(function (id) {
        var pr = map[id] || {};
        if (pr.online) onlineIds[id] = 1;
        presence[id] = { online: !!pr.online, lastSeenAt: pr.lastSeenAt || (presence[id] || {}).lastSeenAt || null };
      });
      Object.keys(presence).forEach(function (id) { presence[id].online = !!onlineIds[id]; });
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
    return !!(cv && !cv.isGroup && cv.otherUser && presenceOf(cv.otherUser).online);
  }
  function refreshPresenceUi() {
    if (convs.length) renderActivePane();
    updateHeaderSub();
    updateTicks();
    document.querySelectorAll('[data-presence-id]').forEach(function (dot) {
      dot.classList.toggle('live', !!onlineIds[dot.getAttribute('data-presence-id')]);
    });
    var piDot = $('piDot');
    if (piDot && typeof profileInfo !== 'undefined' && profileInfo && profileInfo.userId) {
      var on = !!onlineIds[profileInfo.userId];
      piDot.classList.toggle('live', on);
      if (profileInfo.user) setProfilePresence(profileInfo.user);
    }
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
    if (!activeConv.isGroup && activeConv.otherUser) {
      headerSubBase = presenceLabel(activeConv.otherUser,
        activeConv.otherUser.city || activeConv.otherUser.tagline || 'Grit&Gigs member');
    }
    if (typingFrom) {
      sub.textContent = typingFrom + ' is typing';
      sub.classList.add('typing');
      sub.classList.remove('online');
    } else {
      sub.classList.remove('typing');
      sub.textContent = headerSubBase;
      sub.classList.toggle('online', isOnlineConv(activeConv));
    }
    var dot = document.querySelector('#mhead .ondot');
    if (dot) dot.classList.toggle('live', isOnlineConv(activeConv));
  }

  function renderConversations() {
    var el = $('convList');
    el.innerHTML = '';
    var term = ($('convSearch').value || '').trim().toLowerCase();
    // Incoming requests live in the Requests tab; requests I declined stay
    // hidden. Outgoing pending + declined-by-them stay in Chats, chipped.
    var visible = convs.filter(function (cv) {
      if (isPendingIncoming(cv)) return false;
      if (isDeclined(cv) && cv.requesterId !== meId) return false;
      return true;
    });
    var filtered = visible.filter(function (cv) { return !term || convName(cv).toLowerCase().indexOf(term) !== -1; });
    if (!filtered.length) {
      el.innerHTML = '<div style="padding:20px;text-align:center;color:var(--dusk,#6B6780);font-size:13px;">'
        + (term ? 'No chats match that search.' : 'No chats yet. Tap + New to message someone you follow, or share a post!') + '</div>';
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
      var chip = isPendingOutgoing(cv) ? '<span class="req-chip">Request sent</span>'
        : isDeclined(cv) ? '<span class="req-chip declined">Declined</span>' : '';
      var item = document.createElement('div');
      item.className = 'conv' + (activeConv && activeConv.id === cv.id ? ' on' : '') + (unread ? ' unread' : '');
      item.innerHTML = av +
        '<div class="cv"><div class="cname-row"><div class="cname">' + c.esc(name) + (!cv.isGroup && cv.otherUser ? c.badgesHtml(cv.otherUser) : '') + (cv.isGroup ? ' <span style="color:#FFC400;font-size:10px;font-weight:700;">GROUP</span>' : '') + '</div>' + chip + '</div>' +
        '<div class="clast">' + c.esc(last) + '</div></div>' +
        '<div class="cmeta">' + (lastAt ? '<div>' + c.esc(lastAt) + '</div>' : '') + (unread ? '<div class="badge">' + unread + '</div>' : '') + '</div>';
      item.addEventListener('click', function () { openConv(cv.id); });
      el.appendChild(item);
    });
  }

  // ── requests tab ──
  function renderRequests() {
    var el = $('requestPane');
    if (!el) return;
    el.innerHTML = '';
    var term = ($('convSearch').value || '').trim().toLowerCase();
    var incoming = convs.filter(isPendingIncoming)
      .filter(function (cv) { return !term || convName(cv).toLowerCase().indexOf(term) !== -1; });
    if (!incoming.length) {
      el.innerHTML = '<div class="req-empty"><span class="empty-ico"><svg viewBox="0 0 24 24" style="width:28px;height:28px;fill:none;stroke:#FFC400;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z"/></svg></span>'
        + '<b>' + (term ? 'No matching requests' : 'No message requests') + '</b>'
        + (term ? 'No request matches that search.' : 'When someone you don\'t follow yet messages you, their request will land here.') + '</div>';
      return;
    }
    incoming.forEach(function (cv) {
      var name = convName(cv);
      var lastAt = cv.lastMessage ? c.timeAgo(cv.lastMessage.createdAt) : '';
      var row = document.createElement('div');
      row.className = 'req-row' + (activeConv && activeConv.id === cv.id ? ' on' : '');
      row.innerHTML = '<span class="av-wrap"><img class="av" src="' + c.esc(convAvatar(cv)) + '" alt=""/>'
        + '<i class="ondot' + (isOnlineConv(cv) ? ' live' : '') + '" data-presence-id="' + c.esc(cv.otherUser ? cv.otherUser.id : '') + '"></i></span>'
        + '<div class="req-meta"><div class="req-name">' + c.esc(name) + '</div>'
        + '<div class="req-preview">' + c.esc(lastPreview(cv)) + '</div>'
        + '<div class="req-acts" style="margin-top:8px;"><button type="button" class="btn-pulse" data-req-accept="1">Accept</button>'
        + '<button type="button" class="btn-ghost" data-req-decline="1">Decline</button></div></div>'
        + (lastAt ? '<div class="req-time">' + c.esc(lastAt) + '</div>' : '');
      row.addEventListener('click', function () { openConv(cv.id); });
      row.querySelector('[data-req-accept]').addEventListener('click', function (e) {
        e.stopPropagation(); acceptRequest(cv.id, this);
      });
      row.querySelector('[data-req-decline]').addEventListener('click', function (e) {
        e.stopPropagation(); declineRequest(cv.id, this);
      });
      el.appendChild(row);
    });
  }
  function setRequestStatus(convId, status, conversation) {
    var cv = findConv(convId);
    if (cv) {
      cv.requestStatus = status;
      if (conversation && conversation.requesterId) cv.requesterId = conversation.requesterId;
    }
    if (activeConv && activeConv.id === convId) {
      activeConv.requestStatus = status;
      if (status !== 'pending') awaitingFirstMessage = false;
      renderRequestBanner();
      if (status === 'accepted') markRead(convId);
    }
  }
  function acceptRequest(convId, btn) {
    if (btn) btn.disabled = true;
    c.api('/messages/conversations/' + convId + '/request/accept', { method: 'POST', body: {} }).then(function (r) {
      if (!r.ok) {
        if (btn) btn.disabled = false;
        c.toast((r.d && r.d.message) || 'Could not accept request', true);
        refreshConversations();
        return;
      }
      setRequestStatus(convId, 'accepted', r.d.data && r.d.data.conversation);
      c.toast('Request accepted — say hello!');
      refreshConversations();
      var box = $('msgBox');
      if (activeConv && activeConv.id === convId && box) box.focus();
    }).catch(function () {
      if (btn) btn.disabled = false;
      c.toast('Network error — could not accept', true);
    });
  }
  function declineRequest(convId, btn) {
    if (btn) btn.disabled = true;
    c.api('/messages/conversations/' + convId + '/request/decline', { method: 'POST', body: {} }).then(function (r) {
      if (!r.ok) {
        if (btn) btn.disabled = false;
        c.toast((r.d && r.d.message) || 'Could not decline request', true);
        refreshConversations();
        return;
      }
      setRequestStatus(convId, 'declined', r.d.data && r.d.data.conversation);
      c.toast('Request declined');
      refreshConversations();
    }).catch(function () {
      if (btn) btn.disabled = false;
      c.toast('Network error — could not decline', true);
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
    awaitingFirstMessage = false;
    clearReplyTo();
    messagesById = {};
    renderRequestBanner();
    document.body.classList.remove('msg-open');
    $('mhead').style.display = 'none';
    if ($('barterBanner')) $('barterBanner').style.display = 'none';
    $('thread').style.display = 'none';
    $('composer').style.display = 'none';
    $('msgEmpty').style.display = '';
    renderActivePane();
  }
  function openConv(convId) {
    if (activeConv) leaveConversation(activeConv.id);
    var cv = null;
    for (var i = 0; i < convs.length; i++) if (convs[i].id === convId) { cv = convs[i]; break; }
    if (!cv) return;
    activeConv = cv;
    activeGroupId = null;
    awaitingFirstMessage = false;
    if (cv.isGroup) activeGroupId = cv.communityGroupId || cv.id;
    joinConversation(convId);
    renderActivePane();
    renderHeader(cv);
    showChatUi();
    renderRequestBanner();
    if (isMobile()) document.body.classList.add('msg-open');
    $('thread').innerHTML = '<div class="loading" role="status" aria-label="Loading messages">Loading messages</div>';
    seenMsgIds = {}; lastDateKey = ''; lastMsgMeta = null; mediaItems = []; messagesById = {}; clearReplyTo(); closeLightbox(); closeReactionPopups();
    window._pendingAtts = [];
    renderPendingAtts();
    $('msgBox').value = '';
    c.api('/messages/conversations/' + convId + '/messages').then(function (r) {
      if (!activeConv || activeConv.id !== convId) return;
      if (!r.ok) { $('thread').innerHTML = '<div class="empty">Could not load messages</div>'; return; }
      $('thread').innerHTML = '';
      var msgs = (r.d.data && r.d.data.messages) || [];
      var meta = r.d.data && r.d.data.conversation;
      if (meta && meta.requestStatus) {
        cv.requestStatus = meta.requestStatus;
        if (meta.requesterId) cv.requesterId = meta.requesterId;
        renderHeader(cv);
      }
      msgs.forEach(function (m) { renderMessage(m); });
      // Pending outgoing with no first message yet = request-compose
      // state: composer open for exactly one message, then it locks.
      // (After a decline + re-request the old thread remains, so count
      // only my messages sent since this request started.)
      var since = cv.requestedAt ? new Date(cv.requestedAt).getTime() : 0;
      var sentFirst = msgs.some(function (m) {
        return m.senderId === meId && new Date(m.createdAt || 0).getTime() >= since;
      });
      awaitingFirstMessage = isPendingOutgoing(cv) && !sentFirst;
      renderRequestBanner();
      scrollBottom();
    });
    if (!isPendingIncoming(cv)) markRead(convId);
    if (cv.isGroup) { activeGroupId = cv.communityGroupId || cv.id; }
  }

  function renderHeader(cv) {
    var name = convName(cv);
    var sub = '';
    var av = '';
    if (cv.isGroup) {
      av = groupAvatarHtml(name, groupPhotoOf(cv), 'av');
      var memCount = cv.memberCount || (cv.members && cv.members.length) || 1;
      sub = memCount + (memCount === 1 ? ' member' : ' members');
    } else {
      av = '<span class="avw"><img class="av" src="' + c.esc(convAvatar(cv)) + '" alt=""/><i class="ondot' + (isOnlineConv(cv) ? ' live' : '') + '"></i></span>';
      sub = presenceLabel(cv.otherUser, (cv.otherUser && (cv.otherUser.city || cv.otherUser.tagline)) || 'Grit&Gigs member');
    }
    headerSubBase = sub;
    $('mhead').innerHTML = '<button data-back="1" class="back">‹ Back</button>'
      + '<button type="button" class="mhead-id" data-head-id="1" title="' + (cv.isGroup ? 'Group info' : 'View profile info') + '">'
      + av + '<span class="t"><span class="nm" style="display:block;">' + c.esc(name) + (!cv.isGroup && cv.otherUser ? c.badgesHtml(cv.otherUser) : '') + '</span>'
      + '<span class="sub' + (isOnlineConv(cv) ? ' online' : '') + '" style="display:block;">' + c.esc(sub) + '</span></span></button>';
    var hid = $('mhead').querySelector('[data-head-id]');
    if (hid) hid.addEventListener('click', function () {
      if (cv.isGroup) openGroupDetail(cv.communityGroupId || cv.id);
      else if (cv.otherUser && cv.otherUser.id) openProfileInfo(cv.otherUser.id, cv.otherUser);
    });
    var bk = $('mhead').querySelector('[data-back]');
    if (bk) bk.addEventListener('click', function () { closeConversation(); });
  }

  // ── request banner + composer lock ──
  function composerLocked() {
    if (!activeConv || activeConv.isGroup) return false;
    if (reqStatus(activeConv) === 'accepted') return false;
    if (isPendingOutgoing(activeConv) && awaitingFirstMessage) return false;
    return true;
  }
  function renderRequestBanner() {
    var banner = $('requestBanner');
    var composer = $('composer');
    if (!banner || !composer) return;
    var box = $('msgBox'), btn = $('sendBtn'), att = $('attFile');
    var locked = composerLocked();
    if (locked && replyingTo) clearReplyTo();
    document.body.classList.toggle('reply-locked', !canReply());
    composer.classList.toggle('locked', locked);
    if (box) {
      box.disabled = locked;
      box.placeholder = !locked
        ? (awaitingFirstMessage && activeConv ? 'Write your message request…' : 'Message…')
        : isPendingIncoming(activeConv) ? 'Accept the request to reply…'
        : isDeclined(activeConv) ? 'Request declined'
        : 'Waiting for acceptance…';
    }
    if (btn) btn.disabled = locked || sending;
    if (att) att.disabled = locked;
    if (!activeConv || activeConv.isGroup || reqStatus(activeConv) === 'accepted') {
      banner.className = 'request-banner';
      banner.innerHTML = '';
      return;
    }
    var name = convName(activeConv);
    var first = name.split(' ')[0];
    var html = '';
    if (isPendingIncoming(activeConv)) {
      html = '<div class="rb-text"><b>' + c.esc(name) + '</b> wants to message you. Accept to start chatting, or decline the request.</div>'
        + '<div class="rb-acts"><button type="button" class="btn-pulse" data-rb-accept="1">Accept</button>'
        + '<button type="button" class="btn-ghost" data-rb-decline="1">Decline</button></div>';
    } else if (isPendingOutgoing(activeConv) && awaitingFirstMessage) {
      html = '<div class="rb-text">Send a message request to <b>' + c.esc(name) + '</b> — write one message and ' + c.esc(first) + ' can accept or decline it.</div>';
    } else if (isPendingOutgoing(activeConv)) {
      html = '<div class="rb-text">Waiting for <b>' + c.esc(name) + '</b> to accept your message request. You can chat once they accept.</div>';
    } else if (isDeclined(activeConv) && activeConv.requesterId === meId) {
      html = '<div class="rb-text"><b>Request declined.</b> ' + c.esc(name) + ' declined your message request. You can send a new request from New chat or their profile.</div>';
    } else if (isDeclined(activeConv)) {
      html = '<div class="rb-text">You declined this message request.</div>';
    }
    banner.innerHTML = html;
    banner.className = 'request-banner' + (html ? ' on' : '');
    var acc = banner.querySelector('[data-rb-accept]');
    if (acc) acc.addEventListener('click', function () { acceptRequest(activeConv.id, acc); });
    var dec = banner.querySelector('[data-rb-decline]');
    if (dec) dec.addEventListener('click', function () { declineRequest(activeConv.id, dec); });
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

  // ── delivery / read ticks (own messages) ──
  // readAt -> PULSE yellow double tick; other person online -> grey double tick
  // (delivered); otherwise a single grey tick (sent).
  function tickHtml(m) {
    if (!m || m.senderId !== meId) return '';
    var read = !!m.readAt;
    var delivered = read || isOnlineConv(activeConv);
    var label = read ? 'Read' : delivered ? 'Delivered' : 'Sent';
    return '<span class="tick' + (read ? ' read' : '') + '" data-tick="1" title="' + label + '" aria-label="' + label + '">'
      + (delivered ? '&#10003;&#10003;' : '&#10003;') + '</span>';
  }
  function updateTicks() {
    var otherOnline = isOnlineConv(activeConv);
    document.querySelectorAll('#thread .msg-row.mine [data-tick]').forEach(function (tick) {
      var row = tick.closest ? tick.closest('.msg-row') : null;
      var read = !!(row && row.getAttribute('data-read') === '1');
      tick.className = 'tick' + (read ? ' read' : '');
      tick.innerHTML = (read || otherOnline) ? '&#10003;&#10003;' : '&#10003;';
      var label = read ? 'Read' : otherOnline ? 'Delivered' : 'Sent';
      tick.title = label;
      tick.setAttribute('aria-label', label);
    });
  }
  // ── swipe-to-reply ──
  var REPLY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17l-5-5 5-5"/><path d="M4 12h9a7 7 0 0 1 7 7v1"/></svg>';
  function canReply() {
    // Replies follow the same gates as sending: group chats always, direct
    // chats only once the message request is accepted.
    return !!activeConv && !composerLocked() && reqStatus(activeConv) === 'accepted';
  }
  function attachmentLabel(a) {
    if (!a) return 'Attachment';
    if (a.type === 'shared_post') return 'Shared a post' + (a.title ? ': ' + a.title : '');
    if (a.type === 'shared_profile') return 'Shared a profile' + (a.name ? ': ' + a.name : '');
    var u = a.url || '', t = a.type || '';
    if (/^image\//.test(t) || /\.(png|jpe?g|webp|gif|avif|heic|heif|svg)(\?|$)/i.test(u)) return 'Photo';
    if (/^video\//.test(t) || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(u)) return 'Video';
    if (/^audio\//.test(t) || /\.(mp3|wav|m4a|aac|flac)(\?|$)/i.test(u)) return 'Audio';
    return '' + (a.name || 'Attachment');
  }
  function replySnippetForMessage(m) {
    var atts = (m && m.attachments) || [];
    var shared = null;
    for (var i = 0; i < atts.length; i++) {
      if (atts[i] && (atts[i].type === 'shared_post' || atts[i].type === 'shared_profile')) { shared = atts[i]; break; }
    }
    if (shared) return attachmentLabel(shared);
    var sysSnap = parseBarterSystemMessage(m && m.messageText);
    if (sysSnap) return sysSnap.title;
    var text = String((m && m.messageText) || '').replace(/[\u2060\s]+/g, ' ').trim();
    var legacy = text ? detectLegacyShare(text) : null;
    if (legacy) {
      var note = legacyNoteText(text, legacy.matched).replace(/\s+/g, ' ').trim();
      return note || (legacy.type === 'shared_profile' ? 'Shared a profile' : 'Shared a post');
    }
    if (text && !/^Sent file(:.*)?$/i.test(text)) return text;
    if (atts.length) return attachmentLabel(atts[0]);
    return text || 'Message';
  }
  function snapshotFromMessage(m) {
    if (!m || !m.id) return null;
    var sender = m.sender || (m.senderId === meId ? me : null);
    return {
      id: m.id,
      senderId: m.senderId,
      senderName: personName(sender, m.senderId === meId ? 'You' : 'Member'),
      text: replySnippetForMessage(m),
      hasMedia: !!((m.attachments || []).length)
    };
  }
  function quoteSenderName(snap) {
    if (!snap) return 'Member';
    if (snap.senderId && snap.senderId === meId) return 'You';
    return snap.senderName || 'Member';
  }
  function quoteSnippet(snap) {
    var text = String((snap && snap.text) || '').replace(/\s+/g, ' ').trim();
    if (text) return text;
    return snap && snap.hasMedia ? 'Media' : 'Message';
  }
  function renderReplyPreview() {
    var box = $('replyPreview');
    if (!box) return;
    if (!replyingTo) { box.className = 'reply-preview'; box.innerHTML = ''; return; }
    box.innerHTML = '<div class="reply-preview-meta">'
      + '<span class="reply-preview-sender">' + c.esc(quoteSenderName(replyingTo)) + '</span>'
      + '<span class="reply-preview-text">' + c.esc(quoteSnippet(replyingTo)) + '</span></div>'
      + '<button type="button" class="reply-preview-x" aria-label="Cancel reply" title="Cancel reply">&times;</button>';
    box.className = 'reply-preview on';
    box.querySelector('.reply-preview-x').addEventListener('click', function () {
      clearReplyTo();
      var input = $('msgBox');
      if (input) input.focus();
    });
  }
  function clearReplyTo() {
    replyingTo = null;
    renderReplyPreview();
  }
  function setReplyToSnapshot(snap) {
    if (!snap || !snap.id || !canReply()) return false;
    replyingTo = {
      id: snap.id,
      senderId: snap.senderId,
      senderName: snap.senderName,
      text: snap.text,
      hasMedia: !!snap.hasMedia,
      conversationId: activeConv.id
    };
    renderReplyPreview();
    var input = $('msgBox');
    if (input) { try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); } }
    return true;
  }
  function setReplyToMessage(m) {
    return setReplyToSnapshot(snapshotFromMessage(m));
  }
  function scrollToQuotedMessage(id) {
    if (!id) return;
    var rows = document.querySelectorAll('#thread .msg-row[data-msg-id]');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute('data-msg-id') !== id) continue;
      var row = rows[i];
      if (row.scrollIntoView) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      row.classList.remove('msg-highlight');
      void row.offsetWidth; // restart the highlight animation
      row.classList.add('msg-highlight');
      clearTimeout(row._highlightTimer);
      row._highlightTimer = setTimeout(function () { row.classList.remove('msg-highlight'); }, 1700);
      return;
    }
    // Original is outside the loaded page of the thread — ignore gracefully.
    c.toast('Original message is not in the loaded thread');
  }

  // ── custom message reactions (designed SVG icons, no emojis) ──
  // Long-press (touch) or right-click (laptop) opens the bar above the
  // bubble; swipe-right still replies, and the bar carries a Reply action
  // too, so the old long-press-to-reply is not lost.
  var REACTIONS = [
    { key: 'love', label: 'Love', svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#e93d82" d="M12 20.3 4.9 13a4.7 4.7 0 0 1 6.6-6.6l.5.5.5-.5A4.7 4.7 0 0 1 19.1 13Z"/><circle cx="8.6" cy="8.2" r="1.5" fill="#fff" opacity=".55"/></svg>' },
    { key: 'fire', label: 'On fire', svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff7a18" d="M12 2.8c1 2.9 4.6 5.2 4.6 9.2a4.6 4.6 0 1 1-9.2 0c0-1.7.8-3.1 1.8-4.4.4 1 1 1.8 1.9 2.3C10.7 7.3 11.1 4.9 12 2.8Z"/><path fill="#ffc53d" d="M12 21a2.7 2.7 0 0 1-2.7-2.7c0-1.8 1.5-2.8 2.7-4.6 1.2 1.8 2.7 2.8 2.7 4.6A2.7 2.7 0 0 1 12 21Z"/></svg>' },
    { key: 'bolt', label: 'Energy', svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffb020" stroke="#e8890c" stroke-width="1.2" stroke-linejoin="round" d="M13 2 4.5 13.5H11L9.8 22 19 10h-6.5L13 2Z"/></svg>' },
    { key: 'star', label: 'Star', svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffc531" stroke="#e8a00c" stroke-width="1.2" stroke-linejoin="round" d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4L2.6 9.4l6.5-.9Z"/></svg>' },
    { key: 'swap', label: 'Swap', svg: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#0aa596" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h12.5M13.5 3.8 16.7 7l-3.2 3.2"/><path d="M20 17H7.5M10.5 13.8 7.3 17l3.2 3.2"/></svg>' },
    { key: 'crown', label: 'Legend', svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4" r="1.5" fill="#ffc531"/><circle cx="4.3" cy="8" r="1.3" fill="#ffc531"/><circle cx="19.7" cy="8" r="1.3" fill="#ffc531"/><path fill="#FFC400" d="M3.2 17.6h17.6L19.2 8.8l-4.7 4.1L12 5.6l-2.5 7.3L4.8 8.8Z"/><rect x="4" y="19" width="16" height="2.2" rx="1.1" fill="#FFC400"/></svg>' }
  ];
  var REACTION_BY_KEY = {};
  REACTIONS.forEach(function (r) { REACTION_BY_KEY[r.key] = r; });
  var reactionBarEl = null;
  var reactionWhoEl = null;
  var reactionPending = {};

  function emptyReactions() { return { types: [], count: 0, mine: null, entries: [] }; }
  function normalizeReactions(r) {
    if (!r || !Array.isArray(r.entries)) return emptyReactions();
    var entries = r.entries.filter(function (e) { return e && REACTION_BY_KEY[e.reaction]; });
    var types = REACTIONS.map(function (x) { return x.key; })
      .filter(function (k) { return entries.some(function (e) { return e.reaction === k; }); });
    var mine = null;
    entries.forEach(function (e) { if (e.userId === meId) mine = e.reaction; });
    return { types: types, count: entries.length, mine: mine, entries: entries };
  }
  function reactionChipHtml(m) {
    var r = normalizeReactions(m && m.reactions);
    if (!r.count) return '';
    var who = r.entries.map(function (e) {
      return (e.userId === meId ? 'You' : e.name) + ' · ' + REACTION_BY_KEY[e.reaction].label;
    }).join(', ');
    return '<button type="button" class="rxn-chip' + (r.mine ? ' mine' : '') + '" data-rxn-who="' + c.esc(m.id) + '"'
      + ' title="' + c.esc(who) + '" aria-label="Reactions: ' + c.esc(who) + '">'
      + r.types.map(function (k) { return '<span class="rxn-chip-ico">' + REACTION_BY_KEY[k].svg + '</span>'; }).join('')
      + (r.count > 1 ? '<span class="rxn-chip-count">' + r.count + '</span>' : '')
      + '</button>';
  }
  function paintReactionChip(msgId) {
    var row = document.querySelector('#thread .msg-row[data-msg-id="' + msgId + '"]');
    if (!row) return;
    var slot = row.querySelector('.msg-reactions');
    if (slot) slot.innerHTML = reactionChipHtml(messagesById[msgId]);
  }
  function applyReactions(msgId, summary) {
    var m = messagesById[msgId];
    if (!m) return;
    m.reactions = normalizeReactions(summary);
    paintReactionChip(msgId);
  }
  function toggleReaction(msgId, key) {
    var m = messagesById[msgId];
    if (!m || !activeConv || reactionPending[msgId]) return;
    var before = normalizeReactions(m.reactions);
    var entries = before.entries.filter(function (e) { return e.userId !== meId; });
    if (before.mine !== key) {
      entries.push({ reaction: key, userId: meId, name: personName(me, 'You'), profilePhoto: me && me.profilePhoto });
    }
    applyReactions(msgId, { entries: entries });
    reactionPending[msgId] = 1;
    c.api('/messages/conversations/' + activeConv.id + '/messages/' + encodeURIComponent(msgId) + '/reaction',
      { method: 'POST', body: { reaction: key } }).then(function (r) {
      delete reactionPending[msgId];
      if (r.ok && r.d.data) applyReactions(msgId, r.d.data.reactions);
      else { applyReactions(msgId, before); c.toast((r.d && r.d.message) || 'Could not react', true); }
    }).catch(function () {
      delete reactionPending[msgId];
      applyReactions(msgId, before);
      c.toast('Network error — reaction not saved', true);
    });
  }
  function closeReactionPopups() {
    if (reactionBarEl) { reactionBarEl.remove(); reactionBarEl = null; }
    if (reactionWhoEl) { reactionWhoEl.remove(); reactionWhoEl = null; }
    var bd = $('rxnBackdrop');
    if (bd) bd.remove();
  }
  function reactionBackdrop() {
    var bd = document.createElement('div');
    bd.id = 'rxnBackdrop';
    bd.className = 'rxn-backdrop';
    bd.addEventListener('pointerdown', function (e) { e.preventDefault(); closeReactionPopups(); });
    document.body.appendChild(bd);
    return bd;
  }
  function placePopup(el, anchorRect, alignRight) {
    el.style.visibility = 'hidden';
    document.body.appendChild(el);
    var w = el.offsetWidth, h = el.offsetHeight;
    var left = alignRight ? anchorRect.right - w : anchorRect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    var top = anchorRect.top - h - 10;
    if (top < 66) top = Math.min(anchorRect.bottom + 10, window.innerHeight - h - 8);
    el.style.left = left + 'px';
    el.style.top = Math.max(8, top) + 'px';
    el.style.visibility = '';
  }
  function openReactionBar(row) {
    if (!row || !canReply()) return;
    var msgId = row.getAttribute('data-msg-id');
    var m = messagesById[msgId];
    if (!m) return;
    closeReactionPopups();
    var mine = normalizeReactions(m.reactions).mine;
    reactionBackdrop();
    var bar = document.createElement('div');
    bar.className = 'rxn-bar';
    bar.setAttribute('role', 'menu');
    bar.setAttribute('aria-label', 'React to this message');
    bar.innerHTML = REACTIONS.map(function (r) {
      return '<button type="button" class="rxn-btn' + (mine === r.key ? ' on' : '') + '" data-rxn="' + r.key + '"'
        + ' title="' + r.label + '" aria-label="' + r.label + (mine === r.key ? ' (tap to remove)' : '') + '">'
        + '<span class="rxn-ico rxn-' + r.key + '">' + r.svg + '</span><span class="rxn-label">' + r.label + '</span></button>';
    }).join('')
      + '<span class="rxn-sep" aria-hidden="true"></span>'
      + '<button type="button" class="rxn-btn rxn-reply" data-rxn-reply="1" title="Reply" aria-label="Reply to this message">'
      + '<span class="rxn-ico rxn-reply-ico">' + REPLY_SVG + '</span><span class="rxn-label">Reply</span></button>';
    bar.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-rxn],[data-rxn-reply]') : null;
      if (!btn) return;
      closeReactionPopups();
      if (btn.hasAttribute('data-rxn-reply')) setReplyToMessage(messagesById[msgId]);
      else toggleReaction(msgId, btn.getAttribute('data-rxn'));
    });
    reactionBarEl = bar;
    var anchor = row.querySelector('.bubble,.shared-card,.msg') || row;
    placePopup(bar, anchor.getBoundingClientRect(), row.classList.contains('mine'));
    var first = bar.querySelector('.rxn-btn.on') || bar.querySelector('.rxn-btn');
    if (first && window.matchMedia && window.matchMedia('(pointer:fine)').matches) first.focus();
  }
  function openReactionWho(chip) {
    var msgId = chip.getAttribute('data-rxn-who');
    var m = messagesById[msgId];
    var r = normalizeReactions(m && m.reactions);
    if (!r.count) return;
    closeReactionPopups();
    reactionBackdrop();
    var box = document.createElement('div');
    box.className = 'rxn-who';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Who reacted');
    box.innerHTML = '<div class="rxn-who-title">Reactions</div>' + r.entries.map(function (e) {
      var name = e.userId === meId ? 'You' : e.name;
      return '<div class="rxn-who-row"><img src="' + c.esc(c.avatarFor({ firstName: name, profilePhoto: e.profilePhoto })) + '" alt=""/>'
        + '<span class="rxn-who-name">' + c.esc(name) + '</span>'
        + '<span class="rxn-who-ico">' + REACTION_BY_KEY[e.reaction].svg + '</span>'
        + '<span class="rxn-who-label">' + REACTION_BY_KEY[e.reaction].label + '</span></div>';
    }).join('');
    reactionWhoEl = box;
    var row = chip.closest('.msg-row');
    placePopup(box, chip.getBoundingClientRect(), !!(row && row.classList.contains('mine')));
  }

  // ── barter system messages ──
  // Barter events (accept / deliver / revision / complete / dispute) land in
  // chat as plain text from the server — some prefixed with three word
  // joiners (classic exchanges), others as fixed text templates (hub
  // orders, gig orders, squads). Parse ONLY those exact anchored templates
  // into a structured event so they render as an actor-side system card; any
  // other text (including a user typing similar words mid-sentence) stays a
  // normal bubble. All captured note/link text is escaped at render time.
  function parseBarterSystemMessage(raw) {
    var text = String(raw || '');
    var marked = /^\u2060\u2060\u2060/.test(text);
    var body = text.replace(/^\u2060+/, '').trim().replace(/^[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF\uFE0F]+\s*/, '');
    var m;
    // Classic exchange templates (word-joiner marked).
    if (marked) {
      if (/^Exchange completed! Leave a review for your partner\.$/.test(body))
        return { kind: 'complete', title: 'Exchange completed', subtitle: 'Leave a review for your partner.' };
      if (/^Both sides have completed their part! Please deliver the project\.$/.test(body))
        return { kind: 'accepted', title: 'Both sides ready', subtitle: 'Both sides have completed their part — please deliver the project.' };
      if (/^I've accepted your deliverable! Waiting for you to accept mine\.$/.test(body))
        return { kind: 'accepted', title: 'Deliverable accepted', subtitle: 'Waiting for the other side to accept too.' };
      m = body.match(/^Revision requested(?::\s*([\s\S]+))?$/);
      if (m) return { kind: 'revision', title: 'Revision requested', subtitle: (m[1] || '').trim() || 'Your partner asked for changes to the delivery.' };
    }
    // Community order accepted: " Barter offer accepted (₹500)\nChat is open…"
    m = body.match(/^(Barter offer|Gig order|Proposal) accepted(?:\s*\((₹[\d,]+)\))?\nChat is open — discuss the work here\.$/);
    if (m) return { kind: 'accepted', title: m[1] + ' accepted', subtitle: 'Chat is open — discuss the work here.', chip: m[2] || '' };
    // Delivery: " *Project Delivered!*\n\n<note>\n\n Deliverable: <link>\n\n_<footer>_"
    m = body.match(/^\*(Project Re-delivered!|Project Delivered!|Work Delivered!)\*( \(again\))?\n\n([\s\S]+)$/);
    if (m) {
      var rest = m[3];
      var link = '';
      var lm = rest.match(/\n\n(?:[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF\uFE0F]+\s*)?Deliverable: (https?:\/\/\S+)/);
      if (lm) { link = lm[1]; rest = rest.replace(lm[0], ''); }
      rest = rest.replace(/\n\n_[^_]*_\s*$/, '').trim();
      var again = /Re-delivered/.test(m[1]) || !!m[2];
      return { kind: 'deliver', title: again ? 'Work re-delivered' : 'Work delivered',
        subtitle: rest && rest !== 'No description provided.' ? rest : 'Review the delivery in Orders, then accept it or request a revision.',
        link: link };
    }
    // Revision (gig orders / squads).
    m = body.match(/^\*Revision [Rr]equested\*(?::\n\n([\s\S]+)|\n\n([\s\S]+))?$/);
    if (m) {
      var note = (m[1] || m[2] || '').replace(/\n\n_[^_]*_\s*$/, '').trim();
      return { kind: 'revision', title: 'Revision requested', subtitle: note || 'Please review and update the work.' };
    }
    if (/^Exchange cancelled\.$/.test(body))
      return { kind: 'cancelled', title: 'Exchange cancelled', subtitle: 'This barter was cancelled.' };
    if (/^I've completed my part of the exchange!$/.test(body))
      return { kind: 'accepted', title: 'Part completed', subtitle: 'Waiting for the partner to confirm.' };
    // Dispute (no chat template exists yet — anchored so a future one renders).
    m = body.match(/^(?:[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF\uFE0F]+\s*)?Dispute (?:raised|filed|opened)\b[.:-]?\s*([\s\S]*)$/i);
    if (m) return { kind: 'dispute', title: 'Dispute raised', subtitle: (m[1] || '').trim() || 'Our team will review it shortly.' };
    return null;
  }
  var SYS_ICONS = {
    accepted: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    deliver: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8.2 12 3 3 8.2v7.6L12 21l9-5.2Z"/><path d="M3.3 8.3 12 13.3l8.7-5"/><path d="M12 13.3V21"/></svg>',
    revision: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v4h-4"/></svg>',
    complete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 6H4a1 1 0 0 0-1 1c0 2.2 1.8 4 4 4M17 6h3a1 1 0 0 1 1 1c0 2.2-1.8 4-4 4"/></svg>',
    dispute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M5 21h14M12 6 6 6m6 0 6 0"/><path d="M6 6l-2.5 6a3.5 3.5 0 0 0 5 0L6 6ZM18 6l-2.5 6a3.5 3.5 0 0 0 5 0L18 6Z"/></svg>',
    cancelled: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };
  function systemOrderHref() {
    if (activeConv && activeConv.orderId) return '/orders.html?id=' + encodeURIComponent(activeConv.orderId);
    if (activeConv && activeConv.matchId) return '/orders.html?tab=exchanges';
    if (ctxOrderId) return '/orders.html?id=' + encodeURIComponent(ctxOrderId);
    if (ctxMatchId) return '/orders.html?tab=exchanges';
    return '/orders.html';
  }
  function systemCardHtml(sys, m) {
    var time = c.timeAgo(m.createdAt || new Date().toISOString());
    return '<div class="sys-card sys-' + sys.kind + '" role="status">'
      + '<span class="sys-ico">' + (SYS_ICONS[sys.kind] || SYS_ICONS.accepted) + '</span>'
      + '<div class="sys-body"><div class="sys-title">' + c.esc(sys.title)
      + (sys.chip ? ' <span class="sys-chip">' + c.esc(sys.chip) + '</span>' : '') + '</div>'
      + (sys.subtitle ? '<div class="sys-sub">' + c.esc(sys.subtitle) + '</div>' : '')
      + '<div class="sys-foot"><span class="sys-time">' + c.esc(time) + tickHtml(m) + '</span>'
      + (sys.link ? '<a class="sys-btn ghost" href="' + c.esc(sys.link) + '" target="_blank" rel="noopener noreferrer">Open deliverable</a>' : '')
      + '<a class="sys-btn" href="' + systemOrderHref() + '">View order</a>'
      + '</div></div></div>';
  }

  function renderMessage(m, animate) {
    if (m && m.id) {
      if (seenMsgIds[m.id]) return null;
      seenMsgIds[m.id] = 1;
      m.reactions = normalizeReactions(m.reactions);
      messagesById[m.id] = m;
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
    var lastAttKind = '';
    regularAtts.forEach(function (a) {
      var u = a.url || '';
      var t = a.type || '';
      var kind = (/^image\//.test(t) || /\.(png|jpe?g|webp|gif|avif|heic|heif|svg)(\?|$)/i.test(u)) ? 'image'
        : (/^video\//.test(t) || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(u)) ? 'video' : 'file';
      lastAttKind = kind;
      var idx = mediaItems.length;
      mediaItems.push({ url: u, type: t, name: a.name || '', size: a.size || 0, kind: kind,
        sender: mine ? 'You' : (personName(sender, '') || 'Member'), createdAt: m.createdAt || null });
      if (kind === 'image') {
        atts += '<div class="att att-img"><button type="button" class="att-open" data-media="' + idx + '" aria-label="View image"><img src="' + c.esc(u) + '" alt="" loading="lazy"/></button></div>';
      } else if (kind === 'video') {
        atts += '<div class="att att-video"><button type="button" class="att-open" data-media="' + idx + '" aria-label="Play video">'
          + '<video src="' + c.esc(u) + '#t=0.1" playsinline preload="metadata" muted></video>'
          + '<span class="att-play"><i><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></i></span></button></div>';
      } else {
        atts += '<div class="att att-file"><button type="button" class="file-chip" data-media="' + idx + '">'
          + '<span class="file-ico"></span><span class="file-meta"><b>' + c.esc(a.name || 'Attachment') + '</b>'
          + (a.size ? '<small>' + fmtSize(a.size) + '</small>' : '') + '</span><span class="file-dl">\u2193</span></button></div>';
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
    // Barter system event: card on the actor's side like a message bubble
    // (mine right, theirs left with avatar), no swipe-reply, and it breaks
    // any same-sender grouping run around it. The system message's senderId
    // is whoever performed the event (accepted/delivered/revised/...).
    var sysEvent = (!allAtts.length && !m.replyToId) ? parseBarterSystemMessage(rawText) : null;
    if (sysEvent) {
      var sysEl = document.createElement('div');
      sysEl.className = 'msg-row sys-row' + (mine ? ' mine' : ' theirs') + (animate ? ' pop' : '');
      if (m.id) sysEl.setAttribute('data-msg-id', m.id);
      if (mine && m.readAt) sysEl.setAttribute('data-read', '1');
      var sysAv = mine ? '' : '<img class="av msg-av" src="' + c.esc(c.avatarFor(sender)) + '" alt=""/>';
      sysEl.innerHTML = sysAv + systemCardHtml(sysEvent, m);
      $('thread').appendChild(sysEl);
      lastMsgMeta = { senderId: null, when: when, el: null };
      return sysEl;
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
      ? '<button type="button" class="msg-sender" data-profile-id="' + c.esc(m.senderId || '') + '" title="View profile">' + c.esc(senderName) + c.badgesHtml(sender) + '</button>' : '';
    var cardsHtml = sharedAtts.map(sharedCardHtml).join('');
    if (legacy) {
      cardsHtml += '<div class="shared-card shared-loading" data-legacy="1"><div class="shared-media"><div class="shared-shimmer"></div></div>'
        + '<div class="shared-body"><div class="shared-text" style="margin:0 0 12px;" role="status" aria-label="Loading shared '
        + (legacy.type === 'shared_profile' ? 'profile' : 'post') + '"><span class="gg-skel-l" style="display:block;width:70%"></span><span class="gg-skel-l" style="display:block;width:45%"></span></div></div></div>';
    }
    if (regularAtts.length && /^Sent file(:.*)?$/i.test(noteText)) noteText = '';
    var timeHtml = c.timeAgo(m.createdAt || new Date().toISOString()) + tickHtml(m);
    // Quoted original (server snapshot; fall back to the loaded message).
    var quoteSnap = m.replyTo || (m.replyToId && messagesById[m.replyToId]
      ? snapshotFromMessage(messagesById[m.replyToId]) : null);
    var quoteId = (quoteSnap && quoteSnap.id) || m.replyToId || '';
    var quoteHtml = '';
    if (quoteSnap || m.replyToId) {
      quoteHtml = '<button type="button" class="msg-quote" data-quote-id="' + c.esc(quoteId) + '" title="Go to original message">'
        + '<span class="msg-quote-sender">' + c.esc(quoteSnap ? quoteSenderName(quoteSnap) : 'Message') + '</span>'
        + '<span class="msg-quote-text">' + c.esc(quoteSnap ? quoteSnippet(quoteSnap) : 'Original message') + '</span></button>';
    }
    var bubbleCls = 'bubble';
    if (atts && !noteText) bubbleCls += lastAttKind === 'file' ? ' file-bubble' : ' media-bubble';
    else if (atts) bubbleCls += ' has-media';
    if (quoteHtml) bubbleCls += ' has-quote';
    var hasBubble = !!(noteText || atts || (!cardsHtml && !legacy));
    var bubbleHtml = hasBubble
      ? '<div class="' + bubbleCls + '">' + quoteHtml + c.esc(noteText) + atts + '<span class="mt in">' + timeHtml + '</span></div>' : '';
    // Share-card-only messages carry the quote above the card instead.
    var standaloneQuoteHtml = (!hasBubble && quoteHtml)
      ? quoteHtml.replace('class="msg-quote"', 'class="msg-quote standalone"') : '';
    var av = mine ? '' : '<img class="av msg-av" data-profile-id="' + c.esc(m.senderId || '') + '" title="View profile" src="' + c.esc(c.avatarFor(sender)) + '" alt=""/>';
    var replyBtnHtml = m.id
      ? '<span class="swipe-reply-ico" aria-hidden="true">' + REPLY_SVG + '</span>'
        + '<button type="button" class="msg-reply-btn" data-reply-id="' + c.esc(m.id) + '" aria-label="Reply to this message" title="Reply">' + REPLY_SVG + '</button>'
        + '<button type="button" class="msg-react-btn" data-react-id="' + c.esc(m.id) + '" aria-label="React to this message" title="React">' + REACTION_BY_KEY.love.svg + '</button>'
      : '';
    var el = document.createElement('div');
    el.className = 'msg-row' + (mine ? ' mine' : '') + (grouped ? ' grp-follow' : '') + (animate ? ' pop' : '');
    if (m.id) el.setAttribute('data-msg-id', m.id);
    if (mine && m.readAt) el.setAttribute('data-read', '1');
    el.innerHTML = replyBtnHtml + av
      + '<div class="msg">' + nameHtml + standaloneQuoteHtml + bubbleHtml + cardsHtml
      + (bubbleHtml ? '' : '<div class="mt">' + timeHtml + '</div>')
      + '<div class="msg-reactions">' + reactionChipHtml(m) + '</div></div>';
    $('thread').appendChild(el);
    wireSharedClips(el);
    lastMsgMeta = { senderId: m.senderId, when: when, el: el };
    if (legacy) {
      var placeholder = el.querySelector('[data-legacy]');
      var fallbackHtml = '<div class="bubble">' + c.esc(rawText.trim()) + atts + '<span class="mt in">' + timeHtml + '</span></div>';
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


  // ── media lightbox (Instagram-style, never opens a new tab) ──
  var lbZoom = { scale: 1, x: 0, y: 0 };
  function lbEl() { return $('mediaLightbox'); }
  function lbApplyZoom() {
    var img = document.querySelector('#lbContent img.lb-img');
    if (img) img.style.transform = 'translate(' + lbZoom.x + 'px,' + lbZoom.y + 'px) scale(' + lbZoom.scale + ')';
  }
  function lbResetZoom() { lbZoom = { scale: 1, x: 0, y: 0 }; lbApplyZoom(); }
  function fileNameOf(item) {
    if (item.name) return item.name;
    try { return decodeURIComponent(String(item.url).split('?')[0].split('/').pop()) || 'download'; }
    catch (e) { return 'download'; }
  }
  function downloadMedia(item) {
    if (!item || !item.url) return;
    var name = fileNameOf(item);
    fetch(item.url).then(function (r) {
      if (!r.ok) throw new Error('bad');
      return r.blob();
    }).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }).catch(function () {
      var a = document.createElement('a');
      a.href = item.url; a.download = name; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    });
  }
  function renderLightbox() {
    var item = mediaItems[lbIndex];
    var box = lbEl();
    if (!item || !box) return;
    lbResetZoom();
    $('lbSender').textContent = item.sender || '';
    var when = item.createdAt ? new Date(item.createdAt) : null;
    $('lbTime').textContent = (when && !isNaN(when))
      ? when.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) + ', '
        + when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    $('lbCount').textContent = mediaItems.length > 1 ? (lbIndex + 1) + ' / ' + mediaItems.length : '';
    $('lbPrev').hidden = lbIndex <= 0;
    $('lbNext').hidden = lbIndex >= mediaItems.length - 1;
    var content = $('lbContent');
    content.innerHTML = '';
    $('lbHint').textContent = '';
    if (item.kind === 'image') {
      var img = document.createElement('img');
      img.className = 'lb-img'; img.src = item.url; img.alt = item.name || 'Image';
      content.appendChild(img);
      $('lbHint').textContent = 'Double-tap or pinch to zoom';
    } else if (item.kind === 'video') {
      var v = document.createElement('video');
      v.src = item.url; v.controls = true; v.autoplay = true; v.playsInline = true;
      content.appendChild(v);
      var play = v.play(); if (play && play.catch) play.catch(function () {});
    } else if (/^audio\//.test(item.type) || /\.(mp3|wav|m4a|aac|flac)(\?|$)/i.test(item.url)) {
      var au = document.createElement('audio');
      au.src = item.url; au.controls = true; au.autoplay = true;
      content.appendChild(au);
    } else if (/pdf$/i.test(item.type) || /\.pdf(\?|$)/i.test(item.url) || /^text\//.test(item.type)) {
      var fr = document.createElement('iframe');
      fr.className = 'lb-file'; fr.src = item.url; fr.title = fileNameOf(item);
      content.appendChild(fr);
    } else {
      var card = document.createElement('div');
      card.className = 'lb-file-card';
      card.innerHTML = '<div class="fi"></div><b></b><small></small><br/>';
      card.querySelector('b').textContent = fileNameOf(item);
      card.querySelector('small').textContent = item.size ? fmtSize(item.size) : 'No preview for this file type';
      var dl = document.createElement('button');
      dl.type = 'button'; dl.className = 'lb-dl'; dl.textContent = 'Download file';
      dl.addEventListener('click', function () { downloadMedia(item); });
      card.appendChild(dl);
      content.appendChild(card);
    }
  }
  function openLightbox(idx) {
    if (!mediaItems[idx]) return;
    lbIndex = idx;
    var box = lbEl();
    box.classList.add('open');
    box.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    renderLightbox();
    $('lbClose').focus();
  }
  function closeLightbox() {
    var box = lbEl();
    if (!box || !box.classList.contains('open')) return;
    var v = box.querySelector('video,audio');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    box.classList.remove('open');
    box.setAttribute('aria-hidden', 'true');
    $('lbContent').innerHTML = '';
    document.body.style.overflow = '';
    lbIndex = -1;
  }
  function stepLightbox(dir) {
    var next = lbIndex + dir;
    if (next < 0 || next >= mediaItems.length) return;
    var v = lbEl().querySelector('video,audio');
    if (v) v.pause();
    lbIndex = next;
    renderLightbox();
  }
  // Swipe right (touch + mouse drag) reveals the reply arrow; crossing the
  // threshold enters reply mode. Hover button (desktop) and long-press
  // (touch) are the fallbacks. Vertical movement stays a thread scroll.
  function wireReplyGestures() {
    var thread = $('thread');
    if (!thread || thread._replyWired) return;
    thread._replyWired = true;
    var THRESHOLD = 56;
    var swipe = null;
    var suppressClickUntil = 0;

    function resetRow(row) {
      if (!row) return;
      row.classList.remove('swiping');
      row.classList.add('swipe-return');
      row.style.transform = '';
      var ico = row.querySelector('.swipe-reply-ico');
      if (ico) { ico.style.opacity = '0'; ico.style.transform = ''; }
      clearTimeout(row._swipeTimer);
      row._swipeTimer = setTimeout(function () { row.classList.remove('swipe-return'); }, 220);
    }
    function finishSwipe(e, cancelled) {
      if (!swipe || (e && e.pointerId !== undefined && e.pointerId !== swipe.pointerId)) return;
      var done = swipe;
      swipe = null;
      clearTimeout(done.longPressTimer);
      if (done.active || done.longPressed) suppressClickUntil = Date.now() + 700;
      if (!cancelled && done.active && done.dx >= THRESHOLD) {
        if (navigator.vibrate) { try { navigator.vibrate(10); } catch (err) {} }
        setReplyToMessage(messagesById[done.msgId]);
      }
      resetRow(done.row);
    }

    thread.addEventListener('pointerdown', function (e) {
      if (swipe || e.isPrimary === false) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!canReply()) return;
      var target = e.target;
      if (!target.closest) return;
      if (target.closest('.msg-reply-btn') || target.closest('.msg-react-btn') || target.closest('.rxn-chip') || target.closest('[data-profile-id]') || target.closest('video') || target.closest('.sys-row')) return;
      var row = target.closest('.msg-row[data-msg-id]');
      if (!row) return;
      clearTimeout(row._swipeTimer);
      row.classList.remove('swipe-return');
      swipe = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        row: row,
        msgId: row.getAttribute('data-msg-id'),
        startX: e.clientX,
        startY: e.clientY,
        dx: 0,
        dy: 0,
        active: false,
        longPressed: false,
        longPressTimer: null
      };
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        var state = swipe;
        state.longPressTimer = setTimeout(function () {
          if (swipe !== state || state.active) return;
          state.longPressed = true;
          suppressClickUntil = Date.now() + 700;
          if (window.getSelection) window.getSelection().removeAllRanges();
          if (navigator.vibrate) { try { navigator.vibrate(10); } catch (err) {} }
          openReactionBar(state.row);
        }, 550);
      }
    });
    thread.addEventListener('pointermove', function (e) {
      if (!swipe || e.pointerId !== swipe.pointerId) return;
      swipe.dx = e.clientX - swipe.startX;
      swipe.dy = e.clientY - swipe.startY;
      if (Math.abs(swipe.dx) > 10 || Math.abs(swipe.dy) > 10) clearTimeout(swipe.longPressTimer);
      if (!swipe.active) {
        if (swipe.dx > 8 && swipe.dx > Math.abs(swipe.dy) * 1.2) {
          swipe.active = true;
          swipe.row.classList.add('swiping');
          if (window.getSelection) window.getSelection().removeAllRanges();
          try { swipe.row.setPointerCapture(e.pointerId); } catch (err) {}
        } else if (Math.abs(swipe.dy) > 12 && Math.abs(swipe.dy) > Math.abs(swipe.dx)) {
          // Vertical intent: this is a scroll, not a swipe.
          var row = swipe.row;
          clearTimeout(swipe.longPressTimer);
          swipe = null;
          resetRow(row);
          return;
        } else {
          return;
        }
      }
      e.preventDefault();
      var dx = Math.max(0, swipe.dx);
      var shift = dx <= THRESHOLD ? dx : Math.min(72, THRESHOLD + (dx - THRESHOLD) * 0.25);
      swipe.row.style.transform = 'translateX(' + shift + 'px)';
      var ico = swipe.row.querySelector('.swipe-reply-ico');
      if (ico) {
        var progress = Math.min(1, dx / THRESHOLD);
        ico.style.opacity = String(progress);
        ico.style.transform = 'scale(' + (0.6 + progress * 0.4) + ')';
      }
    }, { passive: false });
    thread.addEventListener('pointerup', function (e) { finishSwipe(e, false); });
    thread.addEventListener('pointercancel', function (e) { finishSwipe(e, true); });
    window.addEventListener('pointerup', function (e) { finishSwipe(e, false); });
    window.addEventListener('pointercancel', function (e) { finishSwipe(e, true); });

    // A drag must not also click through to the lightbox / shared card.
    thread.addEventListener('click', function (e) {
      // Never suppress the reply button itself: a short desktop drag that
      // fell short of the threshold must not eat the follow-up click.
      if (e.target.closest && (e.target.closest('.msg-reply-btn') || e.target.closest('.msg-react-btn') || e.target.closest('.rxn-chip'))) return;
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    thread.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var prof = e.target.closest('[data-profile-id]');
      if (prof && prof.getAttribute('data-profile-id')) {
        e.preventDefault();
        var pid = prof.getAttribute('data-profile-id');
        var known = null;
        ((activeConv && activeConv.members) || []).forEach(function (mm) { if (mm.id === pid) known = mm; });
        openProfileInfo(pid, known);
        return;
      }
      var replyBtn = e.target.closest('[data-reply-id]');
      if (replyBtn) {
        e.preventDefault();
        setReplyToMessage(messagesById[replyBtn.getAttribute('data-reply-id')]);
        return;
      }
      var reactBtn = e.target.closest('[data-react-id]');
      if (reactBtn) {
        e.preventDefault();
        openReactionBar(reactBtn.closest('.msg-row'));
        return;
      }
      var whoChip = e.target.closest('[data-rxn-who]');
      if (whoChip) {
        e.preventDefault();
        openReactionWho(whoChip);
        return;
      }
      var quote = e.target.closest('[data-quote-id]');
      if (quote) {
        e.preventDefault();
        scrollToQuotedMessage(quote.getAttribute('data-quote-id'));
      }
    });
    thread.addEventListener('contextmenu', function (e) {
      if (Date.now() < suppressClickUntil) { e.preventDefault(); return; }
      if (!e.target.closest || !canReply()) return;
      if (e.target.closest('a') || e.target.closest('.sys-row')) return;
      var row = e.target.closest('.msg-row[data-msg-id]');
      if (!row) return;
      e.preventDefault();
      openReactionBar(row);
    });
    thread.addEventListener('scroll', function () { closeReactionPopups(); }, { passive: true });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeReactionPopups();
    });
    thread.addEventListener('dragstart', function (e) {
      if (e.target.closest && e.target.closest('img, a')) e.preventDefault();
    });
  }
  function wireLightbox() {
    var box = lbEl();
    if (!box || box._wired) return;
    box._wired = true;
    $('thread').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-media]') : null;
      if (btn) openLightbox(Number(btn.getAttribute('data-media')));
    });
    $('lbClose').addEventListener('click', closeLightbox);
    $('lbPrev').addEventListener('click', function () { stepLightbox(-1); });
    $('lbNext').addEventListener('click', function () { stepLightbox(1); });
    $('lbDownload').addEventListener('click', function () { downloadMedia(mediaItems[lbIndex]); });
    box.addEventListener('click', function (e) {
      if (e.target === box || e.target === $('lbStage')) closeLightbox();
    });
    document.addEventListener('keydown', function (e) {
      if (!box.classList.contains('open')) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
    });
    var stage = $('lbStage');
    var pointers = {}, pinchDist = 0, startX = 0, startY = 0, panX = 0, panY = 0, moved = false, lastTap = 0;
    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.lb-nav')) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var pts = Object.values(pointers);
      if (pts.length === 2) pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      startX = e.clientX; startY = e.clientY; panX = lbZoom.x; panY = lbZoom.y; moved = false;
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var pts = Object.values(pointers);
      if (pts.length === 2 && pinchDist) {
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        lbZoom.scale = Math.min(4, Math.max(1, lbZoom.scale * (d / pinchDist)));
        pinchDist = d; moved = true; lbApplyZoom();
        return;
      }
      var dx = e.clientX - startX, dy = e.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      if (lbZoom.scale > 1) { lbZoom.x = panX + dx; lbZoom.y = panY + dy; lbApplyZoom(); }
    });
    function pointerEnd(e) {
      var wasPinch = Object.keys(pointers).length > 1;
      delete pointers[e.pointerId];
      if (wasPinch || lbZoom.scale > 1) { if (lbZoom.scale <= 1.01) lbResetZoom(); return; }
      var dx = e.clientX - startX, dy = e.clientY - startY;
      if (dy > 90 && Math.abs(dy) > Math.abs(dx)) { closeLightbox(); return; }
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy)) { stepLightbox(dx < 0 ? 1 : -1); return; }
      if (!moved && e.target.classList && e.target.classList.contains('lb-img')) {
        var now = Date.now();
        if (now - lastTap < 320) { lbZoom.scale = lbZoom.scale > 1 ? 1 : 2.2; if (lbZoom.scale === 1) { lbZoom.x = 0; lbZoom.y = 0; } lbApplyZoom(); lastTap = 0; }
        else lastTap = now;
      }
    }
    stage.addEventListener('pointerup', pointerEnd);
    stage.addEventListener('pointercancel', function (e) { delete pointers[e.pointerId]; });
    stage.addEventListener('wheel', function (e) {
      var img = document.querySelector('#lbContent img.lb-img');
      if (!img) return;
      e.preventDefault();
      lbZoom.scale = Math.min(4, Math.max(1, lbZoom.scale * (e.deltaY < 0 ? 1.12 : 0.89)));
      if (lbZoom.scale === 1) { lbZoom.x = 0; lbZoom.y = 0; }
      lbApplyZoom();
    }, { passive: false });
  }

  function scrollBottom(smooth) { var t = $('thread'); if (smooth && t.scrollTo) t.scrollTo({ top: t.scrollHeight, behavior: 'smooth' }); else t.scrollTop = t.scrollHeight; }

  // ── send ──
  function sendMessage() {
    if (!activeConv) return;
    if (composerLocked()) { renderRequestBanner(); return; }
    var wasFirstRequest = isPendingOutgoing(activeConv) && awaitingFirstMessage;
    var text = $('msgBox').value.trim();
    var atts = window._pendingAtts || [];
    if (!text && !atts.length) return;
    // The Enter key bypasses the disabled button, so guard on a flag too.
    if (sending) return;
    sending = true;
    var btn = $('sendBtn');
    btn.disabled = true;
    var reply = (replyingTo && replyingTo.conversationId === activeConv.id) ? replyingTo : null;
    var payload = { messageText: text, attachments: atts };
    if (reply) payload.replyToId = reply.id;
    c.api('/messages/conversations/' + activeConv.id + '/messages', { method: 'POST', body: payload }).then(function (r) {
      sending = false;
      if (!r.ok) {
        var code = r.d && (r.d.code || (r.d.data && r.d.data.code));
        if (code === 'MESSAGE_REQUEST_PENDING') {
          awaitingFirstMessage = false;
          setRequestStatus(activeConv.id, 'pending');
          c.toast('Message request already sent — waiting for them to accept', true);
        } else if (code === 'MESSAGE_REQUEST_NOT_ACCEPTED') {
          setRequestStatus(activeConv.id, 'pending');
          c.toast('Accept the message request first', true);
        } else if (code === 'MESSAGE_REQUEST_DECLINED') {
          setRequestStatus(activeConv.id, 'declined');
          c.toast('Request declined', true);
        } else if (code === 'REPLY_TARGET_INVALID' || code === 'REPLY_TARGET_NOT_FOUND') {
          clearReplyTo();
          c.toast('That message can no longer be replied to', true);
        } else {
          c.toast((r.d && r.d.message) || 'Failed to send', true);
        }
        renderRequestBanner();
        refreshConversations();
        return;
      }
      $('msgBox').value = '';
      window._pendingAtts = [];
      renderPendingAtts();
      clearReplyTo();
      // Paint the server's copy so the socket echo for the same id is skipped.
      var saved = (r.d.data && r.d.data.message) || null;
      if (saved && saved.id) {
        if (!saved.sender) saved.sender = me;
        if ((typeof saved.messageText !== 'string' || !saved.messageText) && !atts.length) {
          saved.messageText = 'Sent file';
        }
        if (saved.attachments && saved.attachments.length) saved.attachments = atts;
        if (reply && !saved.replyTo) { saved.replyToId = reply.id; saved.replyTo = reply; }
        renderMessage(saved, true);
      } else {
        if (!text && !atts.length) text = 'Sent file';
        renderMessage({ senderId: meId, sender: me, messageText: text, attachments: atts, replyToId: reply ? reply.id : null, replyTo: reply, createdAt: new Date().toISOString() }, true);
      }
      scrollBottom(true);
      if (wasFirstRequest) {
        awaitingFirstMessage = false;
        c.toast('Message request sent');
      }
      renderRequestBanner();
      refreshConversations();
    }).catch(function () {
      sending = false;
      renderRequestBanner();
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
      chip.innerHTML = (isImg ? '<img src="' + c.esc(a.url) + '" alt=""/>' : '<span class="pend-ico"></span>') +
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
      (groups.length ? '' : '<div style="padding:20px;text-align:center;color:#8A84A3;font-size:13px;">No groups yet. Create one, or wait for a group admin to invite you.</div>');
    $('grpNew').addEventListener('click', function () { openGroupModal(); });
    if (!groups.length) return;
    groups.forEach(function (g) {
      var card = document.createElement('div');
      card.className = 'grp';
      var count = g.memberCount != null ? g.memberCount : ((g.members && g.members.length) || 0);
      var sub = (g.description ? g.description + ' · ' : '') + count + (count === 1 ? ' member' : ' members');
      card.innerHTML = groupAvatarHtml(g.name, groupPhotoOf(g), 'gi') +
        '<div class="gn"><b>' + c.esc(g.name) + '</b><div>' + c.esc(sub) + '</div></div>' +
        '<button class="in">Joined</button><button class="open" data-gopen="' + c.esc(g.conversationId || '') + '">Open</button>';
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
    var person = {
      id: p.id || p.userId,
      name: personName(p),
      avatar: p.profilePhoto || p.avatar || c.avatarFor(p),
      relation: relationLabel(p),
      sub: p.tagline || p.city || '',
      tagline: p.tagline || '',
      city: p.city || '',
      isOnline: !!p.isOnline,
      kycVerified: !!p.kycVerified,
      state: p.state || '',
      connected: !!p.connected,
      lastSeenAt: p.lastSeenAt || null
    };
    if (person.id && presence[person.id]) {
      person.isOnline = person.isOnline || !!presence[person.id].online;
      person.lastSeenAt = person.lastSeenAt || presence[person.id].lastSeenAt || null;
    }
    if (person.id && (person.isOnline || person.lastSeenAt)) {
      if (person.isOnline) onlineIds[person.id] = 1;
      var cur = presence[person.id] || {};
      presence[person.id] = {
        online: !!(cur.online || person.isOnline),
        lastSeenAt: person.lastSeenAt || cur.lastSeenAt || null
      };
    }
    return person;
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
  function fetchGroupCreateCandidates(q) {
    var path = '/messages/group-create-candidates' + (q ? '?q=' + encodeURIComponent(q) : '');
    return c.api(path).then(function (r) {
      if (!r.ok) throw new Error((r.d && r.d.message) || 'Could not load people');
      var d = r.d.data || {};
      var list = d.candidates || d.users || [];
      return list.map(normalizePerson).filter(function (p) { return p.id && p.id !== meId; });
    });
  }
  function personRowHtml(p) {
    var on = !!(p.id && onlineIds[p.id]);
    return '<span class="pav-wrap"><img class="pav" src="' + c.esc(p.avatar) + '" alt=""/>'
      + '<i class="ondot' + (on ? ' live' : '') + '" data-presence-id="' + c.esc(p.id || '') + '"></i></span>'
      + '<div class="person-meta"><div class="person-name">' + c.esc(p.name) + c.badgesHtml(p) + '</div>'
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
        + '<span class="rel-chip">' + (p.connected ? 'Add' : 'Invite') + '</span>'
        + '<button type="button" aria-label="Remove ' + c.esc(p.name) + '">&times;</button>';
      chip.querySelector('button').addEventListener('click', function () {
        delete groupCreate.selected[id];
        renderSelectedChips();
        renderGroupPeople();
      });
      box.appendChild(chip);
    });
    var addN = ids.filter(function (id) { return groupCreate.selected[id].connected; }).length;
    var inviteN = ids.length - addN;
    $('groupSelCount').textContent = ids.length
      ? ids.length + ' selected' + (inviteN ? ' · ' + addN + ' add, ' + inviteN + ' invite' : '')
      : '';
  }
  function renderGroupPeople() {
    var el = $('groupPeopleList');
    var term = ($('groupPeopleSearch').value || '').trim();
    el.innerHTML = '';
    if (!groupCreate.people.length) {
      el.innerHTML = '<div class="people-empty"><span class="empty-ico"><svg viewBox="0 0 24 24" style="width:24px;height:24px;fill:none;stroke:#FFC400;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.6 15.4c1.6.7 2.6 2.2 3 4.6"/></svg></span><b>' + (term ? 'No matches' : 'No one to add yet') + '</b>'
        + (term ? 'No one matches that search.' : 'Search anyone — followers/following are added directly, anyone else gets an invite.') + '</div>';
      return;
    }
    groupCreate.people.forEach(function (p) {
      var sel = !!groupCreate.selected[p.id];
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'person-row' + (sel ? ' sel' : '');
      row.setAttribute('aria-pressed', sel ? 'true' : 'false');
      row.innerHTML = personRowHtml(p)
        + '<span class="rel-chip">' + (p.connected ? 'Add' : 'Invite') + '</span>'
        + '<span class="person-check">' + (sel ? '&#10003;' : '') + '</span>';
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
    $('groupPeopleList').innerHTML = '<div class="gg-skel-rows" role="status" aria-label="Loading people">' + '<div class="gg-skel-row"><span class="gg-skel-c"></span><span style="flex:1"><span class="gg-skel-l" style="display:block;width:42%"></span><span class="gg-skel-l" style="display:block;width:64%"></span></span></div>'.repeat(3) + '</div>';
    fetchGroupCreateCandidates(term).then(function (people) {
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
      if (cv.isGroup && (cv.id === groupId || cv.communityGroupId === groupId || cv.groupId === groupId)) cv.groupPhoto = photoUrl || '';
    });
    renderGroups();
    renderConversations();
    if (activeConv && activeConv.isGroup && (activeConv.id === groupId || activeConv.communityGroupId === groupId || activeConv.groupId === groupId)) {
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
        var invitedN = (d.invitedIds && d.invitedIds.length) || d.invitedCount || 0;
        c.toast(photoFailed ? 'Group created, but the photo could not be uploaded'
          : invitedN ? 'Group created! ' + invitedN + (invitedN === 1 ? ' invite' : ' invites') + ' sent'
          : 'Group created!', !!photoFailed);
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
        found = cv.communityGroupId || cv.id;
      }
    });
    if (found) return Promise.resolve(found);
    return c.api('/messages/groups').then(function (r) {
      var gs = (r.d && r.d.data && r.d.data.groups) || [];
      if (r.ok) groups = gs;
      var hit = null;
      gs.forEach(function (g) { if (!hit && (g.id === id || g.conversationId === id)) hit = g.id; });
      return hit || id;
    }).catch(function () { return id; });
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
    var canPhoto = groupDetail.isOwner;
    circle.classList.toggle('clickable', canPhoto);
    if (canPhoto) circle.setAttribute('for', 'gdPhotoFile'); else circle.removeAttribute('for');
    $('gdPhotoBadge').style.display = canPhoto ? 'flex' : 'none';
    $('gdPhotoActs').className = 'gd-photo-acts' + (canPhoto ? ' on' : '');
    $('gdPhotoRemove').style.display = photo ? '' : 'none';
    var banner = g.bannerUrl || g.groupBanner || '';
    var bimg = $('gdBannerImg');
    if (banner) { bimg.src = banner; bimg.style.display = 'block'; } else { bimg.removeAttribute('src'); bimg.style.display = 'none'; }
    $('gdBannerRemove').style.display = banner ? '' : 'none';
    // Invite stays owner-only (backend enforces it too).
    $('gdInviteWrap').style.display = groupDetail.isOwner ? '' : 'none';
    $('gdMembersHead').textContent = 'Members · ' + count;
    var box = $('gdMembers');
    box.innerHTML = '';
    if (!groupDetail.members.length) {
      box.innerHTML = '<div class="people-empty">No members yet.</div>';
    }
    groupDetail.members.forEach(function (m) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'member-row';
      row.setAttribute('aria-label', 'View profile of ' + personName(m));
      var chips = '';
      if (m.id === g.ownerId) chips += '<span class="role-chip owner">Owner</span>';
      if (m.id === meId) chips += '<span class="role-chip you">You</span>';
      row.innerHTML = '<img src="' + c.esc(c.avatarFor(m)) + '" alt=""/>'
        + '<div class="member-meta"><div class="member-name">' + c.esc(personName(m)) + c.badgesHtml(m) + '</div>'
        + ((m.tagline || m.city) ? '<div class="member-sub">' + c.esc(m.tagline || m.city) + '</div>' : '') + '</div>' + chips
        + '<span class="member-chev" aria-hidden="true">&rsaquo;</span>';
      // Member tap opens their profile info (View profile / Follow) on top
      // of group info; closing it returns here.
      row.addEventListener('click', function () { openProfileInfo(m.id, m); });
      box.appendChild(row);
    });
  }
  function loadInvitePeople() {
    if (!groupDetail.isOwner) return;
    var seq = ++groupDetail.seq;
    var term = ($('gdInviteSearch').value || '').trim();
    $('gdInviteList').innerHTML = '<div class="gg-skel-rows" role="status" aria-label="Loading people">' + '<div class="gg-skel-row"><span class="gg-skel-c"></span><span style="flex:1"><span class="gg-skel-l" style="display:block;width:42%"></span><span class="gg-skel-l" style="display:block;width:64%"></span></span></div>'.repeat(3) + '</div>';
    // Search covers everyone: follow-connected people get direct Add,
    // everyone else gets an Invite they must accept.
    var path = '/messages/groups/' + encodeURIComponent(groupDetail.id) + '/invite-candidates' + (term ? '?q=' + encodeURIComponent(term) : '');
    c.api(path).then(function (r) {
      if (seq !== groupDetail.seq) return;
      if (!r.ok) throw new Error((r.d && r.d.message) || 'Could not load people');
      var d = r.d.data || {};
      var people = (d.candidates || d.users || []).map(normalizePerson).filter(function (p) { return p.id && p.id !== meId; });
      var el = $('gdInviteList');
      el.innerHTML = '';
      if (!people.length) {
        el.innerHTML = '<div class="people-empty"><span class="empty-ico"><svg viewBox="0 0 24 24" style="width:24px;height:24px;fill:none;stroke:#FFC400;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.6 15.4c1.6.7 2.6 2.2 3 4.6"/></svg></span><b>' + (term ? 'No matches' : 'No one to add yet') + '</b>'
          + (term ? 'No one matches that search.' : 'Search anyone to invite them, or follow people to add them directly.') + '</div>';
        return;
      }
      people.forEach(function (p) {
        var row = document.createElement('div');
        row.className = 'person-row static';
        var label = p.state === 'member' ? 'Member' : p.state === 'invited' ? 'Invited' : p.state === 'invite' ? 'Invite' : 'Add';
        var disabled = p.state === 'member' || p.state === 'invited';
        row.innerHTML = personRowHtml(p) + '<button type="button" class="person-add' + (disabled ? ' added' : '') + '"' + (disabled ? ' disabled' : '') + '>' + label + '</button>';
        var btn = row.querySelector('.person-add');
        if (!disabled) btn.addEventListener('click', function () {
          if (btn.disabled) return;
          var inviting = p.state === 'invite';
          btn.disabled = true; btn.textContent = inviting ? 'Inviting…' : 'Adding…';
          $('gdErr').textContent = '';
          c.api('/messages/groups/' + groupDetail.id + '/invite', { method: 'POST', body: { userId: p.id } }).then(function (r) {
            if (!r.ok) {
              btn.disabled = false; btn.textContent = label;
              $('gdErr').textContent = (r.d && r.d.message) || 'Could not add ' + p.name;
              return;
            }
            var status = r.d && r.d.data && r.d.data.status;
            if (status === 'pending') {
              btn.textContent = 'Invited';
              btn.classList.add('added');
              c.toast('Invite sent to ' + p.name);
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
            btn.disabled = false; btn.textContent = label;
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
    // Never dead-end a member: if the API fails, render from the open
    // conversation's own member list instead of an error toast.
    var localFallback = function () {
      var cv = activeConv;
      if (!cv || !cv.isGroup) { c.toast('Could not load group details', true); return; }
      groupDetail.id = cv.communityGroupId || cv.id;
      groupDetail.group = { id: groupDetail.id, name: convName(cv), description: '', photoUrl: groupPhotoOf(cv) || null, bannerUrl: cv.groupBanner || null, ownerId: null };
      groupDetail.members = cv.members || [];
      groupDetail.isOwner = false;
      $('gdErr').textContent = '';
      $('gdInviteSearch').value = '';
      renderGroupDetail();
      $('groupDetailModal').classList.add('open');
    };
    findGroupId(groupId).then(function (gid) {
      if (!gid) { localFallback(); return null; }
      activeGroupId = gid;
      groupDetail.id = gid;
      return c.api('/messages/groups/' + gid);
    }).then(function (r) {
      if (!r) return;
      if (!r.ok) { localFallback(); return; }
      var d = r.d.data || {};
      groupDetail.group = d.group || {};
      groupDetail.members = d.members || [];
      groupDetail.isOwner = groupDetail.group.ownerId === meId;
      $('gdErr').textContent = '';
      $('gdInviteSearch').value = '';
      renderGroupDetail();
      $('groupDetailModal').classList.add('open');
      loadInvitePeople();
    }).catch(localFallback);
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

  function changeGroupBanner(file) {
    if (!file || !groupDetail.id || groupDetail.photoBusy) return;
    setGroupPhotoBusy(true, 'Uploading…');
    $('gdErr').textContent = '';
    var fd = new FormData(); fd.append('banner', file);
    fetch(API + '/messages/groups/' + encodeURIComponent(groupDetail.id) + '/banner', {
      method: 'POST', headers: { 'Authorization': 'Bearer ' + c.token() }, body: fd
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.success === false) throw new Error(d.message || 'Could not upload banner');
        setGroupPhotoBusy(false);
        groupDetail.group.bannerUrl = (d.data && d.data.bannerUrl) || d.bannerUrl || '';
        convs.forEach(function (cv) { if (cv.isGroup && (cv.id === groupDetail.id || cv.communityGroupId === groupDetail.id)) cv.groupBanner = groupDetail.group.bannerUrl; });
        renderGroupDetail();
        c.toast('Group banner updated');
      });
    }).catch(function (e) {
      setGroupPhotoBusy(false);
      $('gdErr').textContent = (e && e.message) || 'Could not upload banner';
    });
  }
  function removeGroupBanner() {
    if (!groupDetail.id || groupDetail.photoBusy) return;
    setGroupPhotoBusy(true, 'Removing…');
    fetch(API + '/messages/groups/' + encodeURIComponent(groupDetail.id) + '/banner', {
      method: 'DELETE', headers: { 'Authorization': 'Bearer ' + c.token() }
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.success === false) throw new Error(d.message || 'Could not remove banner');
        setGroupPhotoBusy(false);
        groupDetail.group.bannerUrl = '';
        renderGroupDetail();
        c.toast('Group banner removed');
      });
    }).catch(function (e) {
      setGroupPhotoBusy(false);
      $('gdErr').textContent = (e && e.message) || 'Could not remove banner';
    });
  }

  // ── profile info modal (header tap on a direct chat) ──
  var profileInfo = { userId: null, user: null, following: null, busy: false };
  function setProfilePresence(user) {
    var pr = presenceOf(user);
    var pill = $('piPresence');
    if (!pill) return;
    pill.classList.toggle('online', pr.online);
    $('piPresenceText').textContent = presenceLabel(user, user.city || 'Grit&Gigs member');
    var dot = $('piDot');
    if (dot) dot.classList.toggle('live', pr.online);
  }
  function renderProfileInfo(user, data) {
    data = data || {};
    profileInfo.user = user;
    $('piAv').src = c.avatarFor(user);
    $('piName').innerHTML = c.esc(personName(user)) + c.badgesHtml(user);
    var handle = user.handle || user.username || (c.handleFor ? c.handleFor(user) : '');
    $('piHandle').textContent = [handle ? (String(handle).charAt(0) === '@' ? handle : '@' + handle) : '', user.city || '']
      .filter(Boolean).join(' · ');
    var tag = $('piTagline');
    tag.textContent = user.tagline || '';
    tag.style.display = user.tagline ? '' : 'none';
    setProfilePresence(user);
    var gs = user.gritScore || data.gritScore || null;
    var grit = $('piGrit');
    if (gs && (gs.score != null || gs.tier)) {
      grit.innerHTML = 'GritScore' + (gs.score != null ? ' <b>' + c.esc(gs.score) + '</b>' : '')
        + (gs.tier ? ' · ' + c.esc(gs.tier) : '');
      grit.href = gs.slug ? '/score/' + encodeURIComponent(gs.slug) : '/gritscore';
      grit.classList.add('on');
    } else {
      grit.classList.remove('on');
      grit.innerHTML = '';
    }
    $('piFollowers').textContent = data.followers != null ? Number(data.followers).toLocaleString('en-IN') : '–';
    var followingCount = data.followingCount != null ? data.followingCount
      : (typeof data.following === 'number' ? data.following : null);
    $('piFollowingCount').textContent = followingCount != null ? Number(followingCount).toLocaleString('en-IN') : '–';
    if (typeof data.following === 'boolean') profileInfo.following = data.following;
    $('piView').href = '/profile.html?id=' + encodeURIComponent(user.id);
    var fb = $('piFollow');
    var isSelf = user.id === meId;
    fb.style.display = isSelf ? 'none' : '';
    fb.disabled = profileInfo.busy;
    fb.textContent = profileInfo.following ? 'Following' : 'Follow';
    fb.classList.toggle('following', !!profileInfo.following);
  }
  function openProfileInfo(userId, knownUser) {
    if (!userId) return;
    profileInfo.userId = userId;
    profileInfo.following = null;
    profileInfo.busy = false;
    $('piErr').textContent = '';
    var seed = knownUser && knownUser.id === userId ? knownUser : { id: userId, firstName: 'Member' };
    renderProfileInfo(seed, {});
    $('profileModal').classList.add('open');
    c.api('/community/users/' + encodeURIComponent(userId)).then(function (r) {
      if (profileInfo.userId !== userId || !$('profileModal').classList.contains('open')) return;
      if (!r.ok) { $('piErr').textContent = (r.d && r.d.message) || 'Could not load profile'; return; }
      var data = r.d.data || {};
      var user = data.user || data;
      if (!user.id) user.id = userId;
      // Presence may only live on the conversation copy.
      if (seed.lastSeenAt && !user.lastSeenAt) user.lastSeenAt = seed.lastSeenAt;
      if (seed.isOnline && !user.isOnline) user.isOnline = seed.isOnline;
      renderProfileInfo(user, data);
    }).catch(function () {
      if (profileInfo.userId === userId) $('piErr').textContent = 'Network error — could not load profile';
    });
  }
  function toggleProfileFollow() {
    var userId = profileInfo.userId;
    if (!userId || profileInfo.busy) return;
    profileInfo.busy = true;
    $('piErr').textContent = '';
    var fb = $('piFollow');
    fb.disabled = true;
    c.api('/community/users/' + encodeURIComponent(userId) + '/follow', { method: 'POST', body: {} }).then(function (r) {
      profileInfo.busy = false;
      if (!r.ok) {
        fb.disabled = false;
        $('piErr').textContent = (r.d && r.d.message) || 'Could not update follow';
        return;
      }
      var data = r.d.data || {};
      profileInfo.following = typeof data.following === 'boolean' ? data.following : !profileInfo.following;
      var cur = parseInt(String($('piFollowers').textContent).replace(/[^0-9]/g, ''), 10);
      var next = isNaN(cur) ? null : Math.max(0, cur + (profileInfo.following ? 1 : -1));
      var followingNow = parseInt(String($('piFollowingCount').textContent).replace(/[^0-9]/g, ''), 10);
      renderProfileInfo(profileInfo.user || { id: userId }, {
        followers: next,
        followingCount: isNaN(followingNow) ? null : followingNow,
        following: profileInfo.following
      });
      c.toast(profileInfo.following ? 'Following ' + personName(profileInfo.user) : 'Unfollowed');
    }).catch(function () {
      profileInfo.busy = false;
      fb.disabled = false;
      $('piErr').textContent = 'Network error — could not update follow';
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
        $('shareSearch').value = ''; $('shareNote').value = ''; $('shareErr').textContent = '';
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
      $('shareSearch').value = ''; $('shareNote').value = ''; $('shareErr').textContent = '';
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
  function shareErrorText(r) {
    var code = r.d && (r.d.code || (r.d.data && r.d.data.code));
    if (code === 'MESSAGE_REQUEST_PENDING') return 'Message request already sent — waiting for them to accept.';
    if (code === 'MESSAGE_REQUEST_NOT_ACCEPTED') return 'Accept their message request first, then share.';
    if (code === 'MESSAGE_REQUEST_DECLINED') return 'Request declined — send a new request from New chat.';
    return (r.d && r.d.message) || 'Failed to send';
  }
  function renderShareTargets() {
    var el = $('shareTargets');
    el.innerHTML = '';
    var term = (($('shareSearch') && $('shareSearch').value) || '').trim().toLowerCase();
    var authorId = window._shareAuthorId;
    var authorConv = authorId ? findDirectConv(authorId) : null;
    // Author row first (unless an accepted chat with them is already listed
    // below). Sending to the author counts as the first message of a
    // request when there is no accepted chat yet.
    if (authorId && authorId !== meId && !(authorConv && reqStatus(authorConv) === 'accepted')) {
      var aName = window._shareAuthorLabel || 'Message author';
      if (!term || aName.toLowerCase().indexOf(term) !== -1) {
        var authorRow = document.createElement('button');
        authorRow.type = 'button';
        authorRow.className = 'share-target';
        var authorSub = authorConv && isPendingOutgoing(authorConv)
          ? 'Request sent — waiting for acceptance'
          : authorConv && isPendingIncoming(authorConv)
            ? 'Accept their request in Requests first'
            : 'Start a direct chat';
        authorRow.innerHTML = '<span class="pav-wrap"><img class="share-target-av" src="' + c.esc(window._shareAuthorAvatar || c.avatarFor({ firstName: 'G' })) + '" alt=""/>'
          + '<i class="ondot' + (onlineIds[authorId] ? ' live' : '') + '" data-presence-id="' + c.esc(authorId) + '"></i></span>'
          + '<div class="share-target-meta"><div class="share-target-name">' + c.esc(aName) + '</div>'
          + '<div class="share-target-sub">' + c.esc(authorSub) + '</div></div>'
          + '<span class="share-target-send">Send</span>';
        authorRow.addEventListener('click', function () { shareToAuthor(authorRow); });
        el.appendChild(authorRow);
      }
    }
    var shown = 0;
    convs.forEach(function (cv) {
      // Only accepted chats can receive a share right away; pending and
      // declined direct chats would bounce off the request gate.
      if (!cv.isGroup && reqStatus(cv) !== 'accepted') return;
      if (term && convName(cv).toLowerCase().indexOf(term) === -1) return;
      shown++;
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'share-target';
      var targetAv = cv.isGroup
        ? groupAvatarHtml(convName(cv), groupPhotoOf(cv), 'share-target-av')
        : '<span class="pav-wrap"><img class="share-target-av" src="' + c.esc(convAvatar(cv)) + '" alt=""/>'
          + '<i class="ondot' + (isOnlineConv(cv) ? ' live' : '') + '" data-presence-id="' + c.esc(cv.otherUser ? cv.otherUser.id : '') + '"></i></span>';
      var targetCount = cv.memberCount || (cv.members && cv.members.length) || 1;
      var sub = cv.isGroup
        ? (targetCount + (targetCount === 1 ? ' member' : ' members'))
        : presenceLabel(cv.otherUser, (cv.otherUser && (cv.otherUser.city || cv.otherUser.tagline)) || 'Grit&Gigs member');
      row.innerHTML = targetAv +
        '<div class="share-target-meta"><div class="share-target-name">' + c.esc(convName(cv)) + '</div><div class="share-target-sub">' + c.esc(sub) + '</div></div>' +
        '<span class="share-target-send">Send</span>';
      row.addEventListener('click', function () { doShare(cv.id, row); });
      el.appendChild(row);
    });
    if (!el.children.length) {
      el.innerHTML = '<div class="people-empty"><b>' + (term ? 'No matches' : 'No chats yet') + '</b>'
        + (term ? 'No chat matches that search.' : 'Start a chat from New, then share away.') + '</div>';
    }
  }
  function finishShare(convId, requestStatus) {
    $('shareModal').classList.remove('open');
    c.toast(requestStatus === 'pending' ? 'Message request sent' : 'Sent!');
    refreshConversations().then(function () { openConv(convId); });
  }
  function doShare(convId, row) {
    if (row && row.disabled) return;
    if (row) row.disabled = true;
    $('shareErr').textContent = '';
    var note = ($('shareNote').value || '').trim();
    c.api('/messages/conversations/' + convId + '/messages', { method: 'POST', body: sharePayload(note) }).then(function (r) {
      if (!r.ok) {
        if (row) row.disabled = false;
        $('shareErr').textContent = shareErrorText(r);
        refreshConversations();
        return;
      }
      var cv = findConv(convId);
      finishShare(convId, cv ? reqStatus(cv) : 'accepted');
    }).catch(function () {
      if (row) row.disabled = false;
      $('shareErr').textContent = 'Network error — not sent';
    });
  }
  function shareToAuthor(row) {
    var authorId = window._shareAuthorId;
    if (!authorId) { $('shareErr').textContent = 'Author unavailable'; return; }
    if (row && row.disabled) return;
    if (row) row.disabled = true;
    $('shareErr').textContent = '';
    var note = ($('shareNote').value || '').trim();
    // Open (or reset) the direct conversation without a text first message:
    // the share itself is the first message of the request.
    c.api('/messages/conversations/with/' + encodeURIComponent(authorId), { method: 'POST', body: {} }).then(function (r) {
      if (!r.ok) {
        if (row) row.disabled = false;
        $('shareErr').textContent = shareErrorText(r);
        return null;
      }
      var data = r.d.data || {};
      var conv = data.conversation || data;
      var convId = conv.id;
      var status = String(data.requestStatus || conv.requestStatus || 'accepted').toLowerCase();
      return c.api('/messages/conversations/' + convId + '/messages', { method: 'POST', body: sharePayload(note) })
        .then(function (r2) {
          if (!r2.ok) {
            if (row) row.disabled = false;
            $('shareErr').textContent = shareErrorText(r2);
            refreshConversations();
            return;
          }
          finishShare(convId, status);
        });
    }).catch(function () {
      if (row) row.disabled = false;
      $('shareErr').textContent = 'Network error — not sent';
    });
  }

  // ── not authed ──
  function renderNotAuthed() {
    $('convList').innerHTML = '<div style="padding:20px;text-align:center;color:var(--dusk,#6B6780);font-size:13px;">Sign in to see your messages.</div><button class="primary" id="joinBtn" style="margin:0 auto;display:block;">Sign in</button>';
    var b = $('joinBtn');
    if (b) b.addEventListener('click', function () { c.openLogin(); });
  }

  // ── mark read ──
  function markRead(convId) {
    var cv = findConv(convId);
    if (cv && Number(cv.unreadCount || 0) > 0) {
      cv.unreadCount = 0;
      renderActivePane();
      bumpMsgBadge();
    }
    c.api('/messages/conversations/' + convId + '/read', { method: 'PUT' })
      .then(function () { if (c.refreshUnreadBadges) c.refreshUnreadBadges(); })
      .catch(function () {});
  }

  // ── wiring ──
  $('#sendBtn').addEventListener('click', sendMessage);
  $('#msgBox').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    else if (e.key === 'Escape' && replyingTo) { e.preventDefault(); clearReplyTo(); }
  });
  $('#msgBox').addEventListener('input', function () {
    if (!activeConv || !socket || composerLocked()) return;
    var now = Date.now();
    if (now - lastTypingEmit < 1400) return;
    lastTypingEmit = now;
    socket.emit('typing', { conversationId: activeConv.id });
  });
  $('#attFile').addEventListener('change', function () { handleAttach(this.files); this.value = ''; });
  $('#convSearch').addEventListener('input', renderActivePane);

  function setTab(tab) {
    activeTab = tab;
    $('tabChats').classList.toggle('on', tab === 'chats');
    $('tabGroups').classList.toggle('on', tab === 'groups');
    $('tabRequests').classList.toggle('on', tab === 'requests');
    $('convList').style.display = tab === 'chats' ? '' : 'none';
    $('groupPane').style.display = tab === 'groups' ? '' : 'none';
    $('requestPane').style.display = tab === 'requests' ? '' : 'none';
    $('convSearch').placeholder = tab === 'requests' ? 'Search requests…'
      : tab === 'groups' ? 'Search chats…' : 'Search chats…';
    if (tab === 'groups') loadGroups();
    else renderActivePane();
  }
  $('#tabChats').addEventListener('click', function () { setTab('chats'); });
  $('#tabGroups').addEventListener('click', function () { setTab('groups'); });
  $('#tabRequests').addEventListener('click', function () { setTab('requests'); });

  // ── new chat: followers + following only ──
  var newChat = { people: [], selected: null, seq: 0, busy: false };
  function openNewChat() {
    if (!c.token()) { c.openLogin(); return; }
    newChat.selected = null;
    newChat.busy = false;
    $('newChatSearch').value = '';
    $('newChatMsg').value = '';
    $('newChatErr').textContent = '';
    $('newChatPick').style.display = '';
    $('newChatCompose').classList.remove('on');
    $('newChatOk').style.display = 'none';
    $('newChatCancel').textContent = 'Cancel';
    $('newChatModal').classList.add('open');
    loadNewChatPeople();
    setTimeout(function () { $('newChatSearch').focus(); }, 60);
  }
  function loadNewChatPeople() {
    var seq = ++newChat.seq;
    var term = ($('newChatSearch').value || '').trim();
    $('newChatList').innerHTML = '<div class="gg-skel-rows" role="status" aria-label="Loading people">' + '<div class="gg-skel-row"><span class="gg-skel-c"></span><span style="flex:1"><span class="gg-skel-l" style="display:block;width:42%"></span><span class="gg-skel-l" style="display:block;width:64%"></span></span></div>'.repeat(3) + '</div>';
    fetchFollowConnections(term).then(function (people) {
      if (seq !== newChat.seq) return;
      newChat.people = people;
      renderNewChatPeople();
    }).catch(function (e) {
      if (seq !== newChat.seq) return;
      $('newChatList').innerHTML = '<div class="people-empty"><b>Could not load people</b>' + c.esc((e && e.message) || 'Try again in a moment.') + '</div>';
    });
  }
  function renderNewChatPeople() {
    var el = $('newChatList');
    var term = ($('newChatSearch').value || '').trim();
    el.innerHTML = '';
    if (!newChat.people.length) {
      el.innerHTML = '<div class="people-empty"><span class="empty-ico"><svg viewBox="0 0 24 24" style="width:24px;height:24px;fill:none;stroke:#FFC400;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M18.6 15.4c1.6.7 2.6 2.2 3 4.6"/></svg></span><b>'
        + (term ? 'No matches' : 'No one to message yet') + '</b>'
        + (term ? 'No one in your followers or following matches that search.' : 'Follow people or get followers, then message them here.') + '</div>';
      return;
    }
    newChat.people.forEach(function (person) {
      var existing = findDirectConv(person.id);
      var goLabel = 'Message';
      if (existing && isPendingOutgoing(existing)) goLabel = 'Request sent';
      else if (existing && isPendingIncoming(existing)) goLabel = 'Review';
      else if (existing && isDeclined(existing) && existing.requesterId === meId) goLabel = 'New request';
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'person-row';
      row.innerHTML = personRowHtml(person) + '<span class="nc-go">' + c.esc(goLabel) + '</span>';
      row.addEventListener('click', function () { pickNewChatPerson(person); });
      el.appendChild(row);
    });
  }
  function pickNewChatPerson(person) {
    var existing = findDirectConv(person.id);
    // Accepted chat, my pending request, or their pending request: open it
    // (the banner handles accept / waiting states). A declined request
    // falls through to compose, which sends a fresh request.
    if (existing && !(isDeclined(existing))) {
      $('newChatModal').classList.remove('open');
      if (isPendingIncoming(existing)) setTab('requests');
      else setTab('chats');
      openConv(existing.id);
      return;
    }
    newChat.selected = person;
    $('newChatErr').textContent = '';
    $('newChatMsg').value = '';
    $('newChatPick').style.display = 'none';
    $('newChatCompose').classList.add('on');
    var on = !!onlineIds[person.id];
    $('newChatWho').innerHTML = '<span class="pav-wrap"><img class="pav" src="' + c.esc(person.avatar) + '" alt=""/>'
      + '<i class="ondot' + (on ? ' live' : '') + '" data-presence-id="' + c.esc(person.id) + '"></i></span>'
      + '<div class="person-meta"><div class="person-name">' + c.esc(person.name) + c.badgesHtml(person) + '</div>'
      + '<div class="person-sub">' + c.esc(presenceLabel(person, person.sub || 'Grit&Gigs member')) + '</div></div>'
      + (person.relation ? '<span class="rel-chip">' + c.esc(person.relation) + '</span>' : '');
    var mutual = person.relation === 'Mutual';
    $('newChatNote').innerHTML = mutual
      ? 'You follow each other, so your message goes <b>straight through</b> — no request needed.'
      : '<b>' + c.esc(person.name.split(' ')[0]) + '</b> will get a message request with this message. You can chat once they accept.';
    var ok = $('newChatOk');
    ok.style.display = '';
    ok.disabled = false;
    ok.textContent = mutual ? 'Message' : 'Send request';
    $('newChatCancel').textContent = 'Back';
    setTimeout(function () { $('newChatMsg').focus(); }, 60);
  }
  function sendNewChat() {
    var person = newChat.selected;
    if (!person || newChat.busy) return;
    var text = ($('newChatMsg').value || '').trim();
    if (!text) { $('newChatErr').textContent = 'Write a first message'; $('newChatMsg').focus(); return; }
    newChat.busy = true;
    $('newChatErr').textContent = '';
    var ok = $('newChatOk');
    ok.disabled = true;
    var label = ok.textContent;
    ok.textContent = 'Sending…';
    c.api('/messages/conversations/with/' + encodeURIComponent(person.id), {
      method: 'POST', body: { messageText: text }
    }).then(function (r) {
      if (!r.ok) {
        newChat.busy = false;
        ok.disabled = false;
        ok.textContent = label;
        $('newChatErr').textContent = (r.d && r.d.message) || 'Could not start chat';
        return null;
      }
      var data = r.d.data || {};
      var conv = data.conversation || data;
      var status = String(data.requestStatus || conv.requestStatus || 'accepted').toLowerCase();
      var state = String(data.requestState || '');
      var finish = function (toastText) {
        newChat.busy = false;
        ok.disabled = false;
        ok.textContent = label;
        $('newChatModal').classList.remove('open');
        if (toastText) c.toast(toastText);
        setTab(state === 'pending_incoming' ? 'requests' : 'chats');
        refreshConversations().then(function () { if (conv.id) openConv(conv.id); });
      };
      if (state === 'pending_incoming') {
        // They already requested me; my text was not stored.
        finish('They already sent you a request — accept to reply');
        return null;
      }
      if (status === 'pending') {
        // Server stored the text as the request's first message.
        finish('Message request sent');
        return null;
      }
      // Accepted (e.g. mutuals): the with-call does not store the text,
      // so send it as a normal first message.
      return c.api('/messages/conversations/' + conv.id + '/messages', {
        method: 'POST', body: { messageText: text, attachments: [] }
      }).then(function (r2) {
        finish(r2.ok ? 'Message sent' : null);
        if (!r2.ok) c.toast((r2.d && r2.d.message) || 'Chat opened, but the message did not send', true);
      });
    }).catch(function () {
      newChat.busy = false;
      ok.disabled = false;
      ok.textContent = label;
      $('newChatErr').textContent = 'Network error — not sent';
    });
  }
  $('#newChat').addEventListener('click', openNewChat);
  $('#newChatOk').addEventListener('click', sendNewChat);
  $('#newChatCancel').addEventListener('click', function () {
    if (newChat.busy) return;
    if (newChat.selected) {
      newChat.selected = null;
      $('newChatErr').textContent = '';
      $('newChatCompose').classList.remove('on');
      $('newChatPick').style.display = '';
      $('newChatOk').style.display = 'none';
      $('newChatCancel').textContent = 'Cancel';
      renderNewChatPeople();
      return;
    }
    $('newChatModal').classList.remove('open');
  });
  $('#newChatX').addEventListener('click', function () { if (!newChat.busy) $('newChatModal').classList.remove('open'); });
  $('#newChatModal').addEventListener('click', function (e) { if (e.target === this && !newChat.busy) this.classList.remove('open'); });
  var newChatSearchTimer = null;
  $('#newChatSearch').addEventListener('input', function () {
    clearTimeout(newChatSearchTimer);
    newChatSearchTimer = setTimeout(loadNewChatPeople, 250);
  });
  $('#newChatMsg').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendNewChat(); }
  });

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
  $('#gdBannerFile').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (f && !/^image\//.test(f.type || '')) { $('gdErr').textContent = 'Choose an image for the group banner'; return; }
    if (f && f.size > 10 * 1024 * 1024) { $('gdErr').textContent = 'Group banner must be under 10 MB'; return; }
    changeGroupBanner(f);
  });
  $('#gdBannerRemove').addEventListener('click', removeGroupBanner);
  $('#gdClose').addEventListener('click', function () { $('groupDetailModal').classList.remove('open'); });
  $('#groupDetailModal').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });

  $('#shareCancel').addEventListener('click', function () { $('shareModal').classList.remove('open'); });
  $('#shareX').addEventListener('click', function () { $('shareModal').classList.remove('open'); });
  $('#shareModal').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });
  $('#shareSearch').addEventListener('input', renderShareTargets);
  $('#piX').addEventListener('click', function () { $('profileModal').classList.remove('open'); });
  $('#profileModal').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });
  $('#piFollow').addEventListener('click', toggleProfileFollow);

  // ── boot ──
  if (me && me.id) {
    var av = document.getElementById('navAv');
    if (av) av.src = c.avatarFor(me);
  }
  if (!isMobile()) document.body.classList.remove('msg-open');
  wireLightbox();
  wireReplyGestures();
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
  } else if (deepConvId) {
    // From a notification: open that chat (Requests tab if still pending).
    refreshConversations().then(function () {
      var cv = findConv(deepConvId);
      if (!cv) { if (deepTab === 'requests') setTab('requests'); return; }
      if (deepTab === 'requests' || isPendingIncoming(cv)) setTab('requests');
      openConv(cv.id);
    });
  } else if (startUserId) {
    var ctxBody = {};
    var ctxMatch = q.get('matchId'); if (ctxMatch) ctxBody.matchId = ctxMatch;
    var ctxOrder = q.get('orderId'); if (ctxOrder) ctxBody.orderId = ctxOrder;
    var ctxBid = q.get('bidId'); if (ctxBid) ctxBody.projectBidId = ctxBid;
    c.api('/messages/conversations/with/' + encodeURIComponent(startUserId), { method: 'POST', body: ctxBody }).then(function (r) {
      if (!r.ok) { c.toast((r.d && r.d.message) || 'Could not start chat', true); return; }
      var data = r.d.data || {};
      var conv = data.conversation || data;
      var status = String(data.requestStatus || conv.requestStatus || 'accepted').toLowerCase();
      refreshConversations().then(function () {
        var cv = conv.id ? findConv(conv.id) : null;
        if (!cv) return;
        // Pending with a first message already sent: locked, waiting.
        // Pending with nothing sent yet: openConv shows request-compose.
        var lm = cv.lastMessage;
        var since = cv.requestedAt ? new Date(cv.requestedAt).getTime() : 0;
        if (status === 'pending' && isPendingOutgoing(cv) && lm && lm.senderId === meId
          && new Date(lm.createdAt || 0).getTime() >= since) {
          c.toast('Message request sent');
        }
        if (isPendingIncoming(cv)) setTab('requests');
        openConv(cv.id);
      });
    });
  }

  // reconnect if a fresh access token appears after refresh failure
  setInterval(function () {
    if (!socket && c.token()) { connectSocket(); joinConversation(activeConv ? activeConv.id : null); }
  }, 60000);
})();