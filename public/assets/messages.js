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
    return '';
  }
  function strip(html) {
    var d = document.createElement('div');
    d.innerHTML = String(html || '');
    return d.textContent || '';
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
      var last = (cv.lastMessage && cv.lastMessage.messageText) ? strip(cv.lastMessage.messageText).slice(0, 60) : (cv.lastMessage && cv.lastMessage.attachments && cv.lastMessage.attachments.length ? '[Attachment]' : 'Say hello');
      var lastAt = cv.lastMessage ? c.timeAgo(cv.lastMessage.createdAt) : '';
      var name = convName(cv);
      var onlineNow = isOnlineConv(cv);
      var av = cv.isGroup
        ? '<div class="av" style="display:flex;align-items:center;justify-content:center;background:#f0e9ff;color:#6C3FE8;font-weight:800;">👥</div>'
        : '<img class="av" src="' + c.esc(convAvatar(cv)) + '" alt=""/>' + (onlineNow ? '<i class="ondot live"></i>' : '');
      var item = document.createElement('div');
      item.className = 'conv' + (activeConv && activeConv.id === cv.id ? ' on' : '') + (unread ? ' unread' : '');
      item.innerHTML = av +
        '<div class="cv"><div class="cname">' + c.esc(name) + (cv.isGroup ? ' <span style="color:var(--blue,#5599ff);font-size:10px;font-weight:700;">GROUP</span>' : '') + '</div>' +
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
    $('thread').style.display = 'block';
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
    if (cv.isGroup) activeGroupId = cv.conversationId || cv.id;
    joinConversation(convId);
    renderConversations();
    renderHeader(cv);
    showChatUi();
    if (isMobile()) document.body.classList.add('msg-open');
    $('thread').innerHTML = '<div class="loading">Loading messages…</div>';
    seenMsgIds = {}; lastDateKey = '';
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
    if (cv.isGroup && cv.groupId) { activeGroupId = cv.groupId; }
  }

  function renderHeader(cv) {
    var name = convName(cv);
    var sub = '';
    var av = '';
    var acts = '';
    if (cv.isGroup) {
      av = '<div class="av" style="display:flex;align-items:center;justify-content:center;background:#f0e9ff;color:#6C3FE8;font-weight:800;">👥</div>';
      var mem = (cv.members && cv.members.length ? cv.members.length : 1) + ' members';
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
  function dateLabel(d) {
    var now = new Date(); var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var diff = Math.round((today - day) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  function renderMessage(m, animate) {
    if (m && m.id) {
      if (seenMsgIds[m.id]) return null;
      seenMsgIds[m.id] = 1;
    }
    var mine = m.senderId === meId;
    var sender = m.sender || {};
    var bubble = c.esc(m.messageText || '');
    var atts = '';
    (m.attachments || []).forEach(function (a) {
      var u = a.url || '';
      var t = a.type || '';
      if (/^image\//.test(t) || /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(u)) {
        atts += '<div class="att"><a href="' + c.esc(u) + '" target="_blank" rel="noopener"><img src="' + c.esc(u) + '" alt="" loading="lazy"/></a></div>';
      } else if (/^video\//.test(t) || /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(u)) {
        atts += '<div class="att"><video src="' + c.esc(u) + '" controls playsinline preload="metadata" style="max-width:min(260px,100%);border-radius:16px;display:block;margin-top:4px;background:#000;"></video></div>';
      } else {
        atts += '<div class="att"><a href="' + c.esc(u) + '" target="_blank" rel="noopener">' + c.esc(a.name || 'Attachment - open') + '</a></div>';
      }
    });
    var when = new Date(m.createdAt || Date.now());
    var key = when.getFullYear() + '-' + when.getMonth() + '-' + when.getDate();
    if (key !== lastDateKey) {
      lastDateKey = key;
      var sep = document.createElement('div');
      sep.className = 'date-sep'; sep.textContent = dateLabel(when);
      $('thread').appendChild(sep);
    }
    var av = '<img class="av msg-av" src="' + c.esc(c.avatarFor(sender)) + '" alt=""/>';
    var el = document.createElement('div');
    el.className = 'msg-row' + (mine ? ' mine' : '') + (animate ? ' pop' : '');
    el.innerHTML = (mine ? '' : av)
      + '<div class="msg"><div class="bubble">' + bubble + atts + '</div><div class="mt">' + c.timeAgo(m.createdAt || new Date().toISOString()) + '</div></div>';
    $('thread').appendChild(el);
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
    var fd = new FormData();
    for (var i = 0; i < files.length; i++) fd.append('files', files[i]);
    c.toast('Uploading…');
    fetch(API + '/messages/upload', { method: 'POST', headers: { 'Authorization': 'Bearer ' + c.token() }, body: fd })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.success) { c.toast(d.message || 'Upload failed', true); return; }
        var atts = (d.data ? d.data.files : []) || [];
        if (atts.length) {
          var attachedFiles = atts.map(function (f) { return { name: f.name || 'File', url: f.url, type: f.mimeType || '' }; });
          window._pendingAtts = (window._pendingAtts || []).concat(attachedFiles);
          renderPendingAtts();
          c.toast('Attached ' + attachedFiles.length + ' file(s) — press Send');
        }
      })
      .catch(function () { c.toast('Network error', true); });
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
      (groups.length ? '' : '<div style="padding:20px;text-align:center;color:var(--dusk,#6b7280);font-size:13px;">No groups yet. Create one or join an open group.</div>');
    $('grpNew').addEventListener('click', function () { openGroupModal(); });
    if (!groups.length) return;
    groups.forEach(function (g) {
      var card = document.createElement('div');
      card.className = 'grp';
      card.innerHTML = '<div class="gi">' + c.esc((g.name || '?').charAt(0).toUpperCase()) + '</div>' +
        '<div class="gn"><b>' + c.esc(g.name) + '</b><div>' + c.esc(g.description || '') + ' · ' + g.memberCount + ' members</div></div>' +
        (g.joined ? '<button class="in">Joined</button><button class="open" data-gopen="' + g.conversationId + '">Open</button>' : '<button class="join" data-gjoin="' + g.id + '">Join</button>');
      var jb = card.querySelector('[data-gjoin]');
      if (jb) jb.addEventListener('click', function () {
        c.api('/messages/groups/' + g.id + '/join', { method: 'POST' }).then(function (r) {
          if (!r.ok) { c.toast(r.d.message || 'Failed', true); return; }
          c.toast('Joined!');
          loadGroups();
          refreshConversations();
          c.api('/community/quota').catch(function () {});
        });
      });
      var ob = card.querySelector('[data-gopen]');
      if (ob) ob.addEventListener('click', function () { openConv(g.conversationId); });
      el.appendChild(card);
    });
  }
  function openGroupModal() {
    $('groupName').value = '';
    $('groupDesc').value = '';
    $('groupErr').textContent = '';
    $('groupModal').classList.add('open');
  }
  function findGroupId(id) {
    var found = null;
    groups.forEach(function (g) { if (!found && (g.id === id || g.conversationId === id)) found = g.id; });
    if (found) return Promise.resolve(found);
    return c.api('/messages/groups').then(function (r) {
      var gs = (r.d && r.d.data && r.d.data.groups) || [];
      if (r.ok) groups = gs;
      var hit = null;
      gs.forEach(function (g) { if (!hit && (g.id === id || g.conversationId === id)) hit = g.id; });
      return hit;
    });
  }
  function openGroupDetail(groupId) {
    if (!groupId) return;
    findGroupId(groupId).then(function (gid) {
      if (!gid) { c.toast('Could not load group details', true); return; }
      activeGroupId = gid;
      return c.api('/messages/groups/' + gid);
    }).then(function (r) {
      if (!r) return;
      if (!r.ok) { c.toast('Could not load group details', true); return; }
      var d = r.d.data;
      $('gdName').textContent = d.group.name;
      $('gdDesc').textContent = d.group.description || '';
      $('gdMembers').innerHTML = (d.members || []).map(function (m) {
        return '<div class="m"><img src="' + c.esc(c.avatarFor(m)) + '" alt=""/><span>' + c.esc(String(m.firstName || '') + ' ' + String(m.lastName || '')) + '</span></div>';
      }).join('') || '<div style="color:var(--dusk,#6b7280);font-size:13px;">No members yet.</div>';
      var isOwner = d.group.ownerId === meId;
      $('gdInviteWrap').style.display = isOwner ? 'flex' : 'none';
      $('gdErr').textContent = '';
      $('groupDetailModal').classList.add('open');
    }).catch(function () { c.toast('Could not load group details', true); });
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
  function shareLinkText() {
    var s = window._share || {};
    if (s.kind === 'profile') {
      return (s.title || 'Someone') + ' on Grit&Gigs\n' + location.origin + '/profile.html?id=' + encodeURIComponent(s.id);
    }
    var label = kindLabel(s.kind || 'POST');
    var link = location.origin + '/explore.html?post=' + encodeURIComponent(s.postId);
    return label + ' by ' + (s.authorName || 'a member') + ' on Grit&Gigs\n' + link;
  }
  function sharePayload(note) {
    var s = window._share || {};
    var text = shareLinkText() + (note ? '\n\n' + note : '');
    var attachments = [];
    if (s.media && s.media.url && (isImageMedia(s.media) || isVideoMedia(s.media))) {
      attachments.push({
        url: s.media.url,
        type: s.media.type || (isVideoMedia(s.media) ? 'video/mp4' : 'image/jpeg'),
        name: s.media.name || (isVideoMedia(s.media) ? 'clip.mp4' : 'image.jpg')
      });
    }
    return { messageText: text, attachments: attachments };
  }
  function renderShareTargets() {
    var el = $('shareTargets');
    el.innerHTML = '';
    convs.forEach(function (cv) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'share-target';
      row.innerHTML = '<img class="share-target-av" src="' + c.esc(convAvatar(cv) || c.avatarFor({ firstName: convName(cv) })) + '" alt=""/>' +
        '<div class="share-target-meta"><div class="share-target-name">' + c.esc(convName(cv)) + '</div><div class="share-target-sub">' + c.esc(cv.isGroup ? ((cv.members && cv.members.length ? cv.members.length : 1) + ' members') : ((cv.otherUser && cv.otherUser.city) || 'Grit&Gigs member')) + '</div></div>' +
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

  $('#groupOk').addEventListener('click', function () {
    var name = ($('groupName').value || '').trim();
    if (!name) { $('groupErr').textContent = 'Give your group a name'; return; }
    c.api('/messages/groups', { method: 'POST', body: { name: name, description: ($('groupDesc').value || '').trim() } }).then(function (r) {
      if (!r.ok) { $('groupErr').textContent = r.d.message || 'Failed'; return; }
      $('groupModal').classList.remove('open');
      c.toast('Group created!');
      loadGroups();
      refreshConversations().then(function () { openConv(r.d.data.conversationId); });
    });
  });
  $('#groupCancel').addEventListener('click', function () { $('groupModal').classList.remove('open'); });
  $('#groupModal').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });

  $('#gdInviteOk').addEventListener('click', function () {
    var id = ($('gdInviteId').value || '').trim();
    if (!id || !activeGroupId) return;
    $('gdErr').textContent = '';
    resolveGgId(id).then(function (uid) {
      return c.api('/messages/groups/' + activeGroupId + '/invite', { method: 'POST', body: { userId: uid } });
    }).then(function (r) {
      if (!r.ok) { $('gdErr').textContent = r.d.message || 'Failed'; return; }
      $('gdInviteId').value = '';
      c.toast('Invite sent!');
      if ($('groupDetailModal').classList.contains('open')) openGroupDetail(activeGroupId);
    }).catch(function (e) { $('gdErr').textContent = (e && e.message) || 'Could not find that user'; });
  });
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