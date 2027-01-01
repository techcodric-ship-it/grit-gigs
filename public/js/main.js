

// ═══════════════════════════════════════════════════════
//  SwiftExchange — main.js  (fully wired to backend)
// ═══════════════════════════════════════════════════════
const API = '/api';
/* Number inputs (brand-lime-105): mouse wheel over a focused amount field
   must scroll the page, never silently change the typed amount. Blurring
   on wheel keeps the value exactly as entered; typing and the spinner
   arrows still work when the user deliberately uses them. */
document.addEventListener("wheel",e=>{const t=e.target;if(t instanceof HTMLInputElement&&t.type==="number"&&document.activeElement===t)t.blur();},{passive:true,capture:true});

/* ── helpers ── */
const $  = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const gT = () => localStorage.getItem('se_token');
const gU = () => { try { return JSON.parse(localStorage.getItem('se_user') || 'null'); } catch(e) { return null; } };
const sU = u  => localStorage.setItem('se_user', JSON.stringify(u));
function kycBadge(v) { return v ? '<span title="KYC verified" style="display:inline-flex;align-items:center;gap:3px;background:linear-gradient(135deg,#ecfdf5,#d1fae5);color:#047857;border:1px solid #6ee7b7;font-size:.62rem;font-weight:800;padding:2px 7px 2px 5px;border-radius:99px;vertical-align:middle;margin-left:4px;white-space:nowrap;box-shadow:0 1px 4px rgba(16,185,129,.18);"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z"/><path d="m9.2 12.2 2 2 3.8-4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Verified</span>' : ''; }
function banBadge(u) { return (u && u.isActive === false) ? '<span style="display:inline-flex;align-items:center;gap:2px;background:#fee2e2;color:#b91c1c;font-size:.58rem;font-weight:700;padding:1px 6px;border-radius:99px;vertical-align:middle;margin-left:4px;white-space:nowrap;">Banned</span>' : ''; }
if (typeof planBadge !== 'function') { window.planBadge = function(v) { if (!v) return ''; var g={STARTER:'#059669',PRO:'#BFFF00',SQUAD:'#D97706'}; return '<span style="display:inline-flex;align-items:center;gap:2px;background:' + (g[v]||'#BFFF00') + ';color:#fff;font-size:.58rem;font-weight:700;padding:1px 6px;border-radius:99px;vertical-align:middle;margin-left:4px;white-space:nowrap;">' + v + '</span>'; }; }

let _rp = null;
// Only a definitive 400/401 from /auth/refresh ends the session. Network
// drops, 502s during deploys and 429/5xx are transient and must keep the
// login; a sibling tab may also have rotated the refresh token first and
// already stored a fresh pair (the automatic-logoff bug).
async function refreshOnceMain(rf) {
  const r2 = await fetch(API + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rf }) });
  const d = await r2.json().catch(() => null);
  if (d && d.success && d.data?.accessToken) {
    localStorage.setItem('se_token', d.data.accessToken);
    if (d.data.refreshToken) localStorage.setItem('se_refresh', d.data.refreshToken);
    if (d.data.user) { try { sU(d.data.user); } catch(e) {} }
    return { ok: true, data: d.data };
  }
  const latestRefresh = localStorage.getItem('se_refresh');
  if (latestRefresh && latestRefresh !== rf && gT()) return { ok: true, data: { accessToken: gT() } };
  return { ok: false, definitive: r2.status === 400 || r2.status === 401, status: r2.status };
}
function refreshSessionMain() {
  if (_rp) return _rp;
  const rf = localStorage.getItem('se_refresh');
  if (!rf) return Promise.resolve({ ok: false, definitive: true });
  _rp = refreshOnceMain(rf)
    .catch(() => ({ ok: false, definitive: false }))
    .then(async (res) => {
      if (res.ok || res.definitive) return res;
      await new Promise((resolve) => setTimeout(resolve, 900));
      const latest = localStorage.getItem('se_refresh');
      if (!latest) return { ok: false, definitive: true };
      return refreshOnceMain(latest).catch(() => ({ ok: false, definitive: false }));
    })
    .finally(() => { _rp = null; });
  return _rp;
}
function clearSessionMainIfDefinitive(res) {
  if (!res || res.ok || !res.definitive) return;
  try { localStorage.removeItem('se_token'); localStorage.removeItem('se_refresh'); localStorage.removeItem('se_user'); } catch(e) {}
}
async function api(endpoint, opts = {}, _rt = false) {
  try {
    const r = await fetch(API + endpoint, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(gT() && { Authorization: 'Bearer ' + gT() }),
        ...opts.headers,
      },
    });
    const data = await r.json();
    if (r.status === 401 && endpoint !== '/auth/login' && !_rt) {
      const rd = await refreshSessionMain();
      if (rd.ok) return api(endpoint, opts, true);
      clearSessionMainIfDefinitive(rd);
      return { success: false, message: rd.definitive ? 'Session expired — please log in again.' : 'Request failed — check your connection or try again.' };
    }
    return data;
  } catch (e) {
    return { success: false, message: 'Request failed — check your connection or try again.' };
  }
}

/* ── toast ── */
function showToast(msg, type = 'info') {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  const err = type === 'error';
  t.style.cssText = `position:fixed;bottom:24px;left:50%;z-index:9999;display:flex;align-items:center;gap:11px;padding:12px 16px;border-radius:16px;font-size:14px;font-weight:600;font-family:Inter,system-ui,sans-serif;max-width:min(92vw,430px);line-height:1.35;background:rgba(255,255,255,.97);color:#17151d;border:1px solid #e6defc;box-shadow:0 18px 44px rgba(53,28,120,.22);transform:translate(-50%,18px) scale(.97);opacity:0;transition:all .3s cubic-bezier(.2,.9,.25,1.15);pointer-events:none;`;
  t.innerHTML = '<span style="flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,' + (err ? '#fb7185,#e11d48' : '#BFFF00,#BFFF00') + ')"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' + (err ? '<path d="M12 6v8"/><path d="M12 17.5h.01"/>' : '<path d="m5 12.5 4.5 4.5L19 7.5"/>') + '</svg></span><span></span>';
  t.lastChild.textContent = msg;
  requestAnimationFrame(() => { t.style.transform = 'translate(-50%,0) scale(1)'; t.style.opacity = '1'; });
  clearTimeout(t._hide);
  t._hide = setTimeout(() => { t.style.transform = 'translate(-50%,18px) scale(.97)'; t.style.opacity = '0'; }, 3400);
}

/* ── modal ── */
window.openModal = function(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.add('open'); document.body.style.overflow = 'hidden'; }
};
window.closeModal = function(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.remove('open'); document.body.style.overflow = ''; }
};
$$('.modal-overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o) closeModal(o.id); }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal-overlay.open').forEach(m => closeModal(m.id)); });

/* ── nav scroll ── */
const nav = $('.nav');
window.addEventListener('scroll', () => nav?.classList.toggle('scrolled', scrollY > 20));

/* ── mobile menu ── */
const hamburger = $('.nav-hamburger');
const mobileMenu = document.getElementById('mobileMenu');
hamburger?.addEventListener('click', () => mobileMenu?.classList.toggle('open'));
document.addEventListener('click', e => {
  if (!hamburger?.contains(e.target) && !mobileMenu?.contains(e.target)) mobileMenu?.classList.remove('open');
});

/* ── smooth scroll ── */
$$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const t = document.querySelector(a.getAttribute('href'));
  if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}));

/* ── category pills ── */
$$('.cat-pill').forEach(p => p.addEventListener('click', () => {
  $$('.cat-pill').forEach(x => x.classList.remove('active'));
  p.classList.add('active');
}));

/* ── counter animation ── */
const counterObs = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (en.isIntersecting && !en.target.dataset.animated) {
      en.target.dataset.animated = 'true';
      const target = parseInt(en.target.dataset.target);
      const suffix = en.target.dataset.suffix || '';
      const dur = 1800;
      const start = performance.now();
      const tick = now => {
        const p = Math.min((now - start) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        en.target.textContent = Math.floor(ease * target).toLocaleString('en-IN') + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  });
}, { threshold: 0.5 });
$$('[data-target]').forEach(el => counterObs.observe(el));

/* ── fade-up animation ── */
const fadeObs = new IntersectionObserver(entries => {
  entries.forEach(en => { if (en.isIntersecting) en.target.classList.add('visible'); });
}, { threshold: 0.08 });
$$('.anim-fade-up').forEach(el => fadeObs.observe(el));

/* ── systems tabs ── */
$$('.sys-tab').forEach(tab => tab.addEventListener('click', () => {
  $$('.sys-tab').forEach(t => t.classList.remove('active'));
  $$('.sys-panel').forEach(p => p.classList.remove('active'));
  tab.classList.add('active');
  document.getElementById(tab.dataset.tab)?.classList.add('active');
}));

/* ── expose globals ── */
window.showToast = showToast;

// ═══════════════════════════════════════════════════════
//  UPDATE NAV based on login state
// ═══════════════════════════════════════════════════════
function updateNav(u) {
  const user = u || gU();
  const actions = $('.nav-actions');
  if (!actions) return;
  if (user) {
    actions.innerHTML = `
      <span id="mainNavPlanBadge"></span>
      <a href="/feed" class="btn btn-secondary btn-sm">Hi, ${user.firstName}</a>
      <button class="btn btn-primary btn-sm" onclick="doLogout()">Sign out</button>`;
    // Fetch plan badge asynchronously
    api('/subscriptions/my-plan').then(function(pr) {
var badgeEl = document.getElementById('mainNavPlanBadge');
        if (badgeEl && pr.success && pr.data.plan) {
          var b = pr.data.plan.badge || (pr.data.plan.id ? pr.data.plan.id.toUpperCase() : '');
          try { localStorage.setItem('se_plan_cache', JSON.stringify({ badge: b || null })); } catch(e){}
          var _g={STARTER:'#059669',PRO:'#BFFF00',SQUAD:'#D97706'};
          badgeEl.innerHTML = b
            ? '<span style="display:inline-flex;align-items:center;gap:4px;background:' + (_g[b]||'#BFFF00') + ';color:#fff;font-size:.6rem;font-weight:700;padding:2px 7px;border-radius:100px;text-transform:uppercase;letter-spacing:.04em;margin-right:6px;vertical-align:middle;">' + b + '</span>'
            : '<span style="font-size:.65rem;color:var(--pulse-lime);font-weight:600;margin-right:6px;vertical-align:middle;">Starter</span>';
        }
    }).catch(function(){});
  }
}
window.gT = gT;
window.gU = gU;
window.doLogout = function() {
  api('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: localStorage.getItem('se_refresh') }) });
  localStorage.removeItem('se_token');
  localStorage.removeItem('se_user');
  localStorage.removeItem('se_refresh');
  localStorage.removeItem('se_plan_cache');
  window.location.href = 'index.html';
};

  // Show nav immediately from localStorage
  updateNav();

  // Then verify session with the server — keeps nav correct even after token refresh
  (async function() {
    const token = gT();
    if (!token) return;
    try {
      const r = await fetch(API + '/auth/me', {
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }
      });
      const d = await r.json();
      if (d.success && d.data) {
        const user = d.data.user || d.data;
        sU(user); updateNav(user);
        // Also update index.html inline-nav if present
        const el = document.getElementById('siteNavActions');
        if (el && user.firstName) {
          var planBadgeHtml = '';
          try {
            var pr2 = JSON.parse(localStorage.getItem('se_plan_cache') || 'null');
            if (pr2 && pr2.badge) {
              planBadgeHtml = (function(){var g={STARTER:'#059669',PRO:'#BFFF00',SQUAD:'#D97706'};return '<span style="display:inline-flex;align-items:center;gap:4px;background:'+(g[pr2.badge]||'#BFFF00')+';color:#fff;font-size:.6rem;font-weight:700;padding:2px 7px;border-radius:100px;text-transform:uppercase;letter-spacing:.04em;margin-right:6px;vertical-align:middle;">'+pr2.badge+'</span>';})();
            } else if (pr2) {
              planBadgeHtml = '<span style="font-size:.65rem;color:var(--pulse-lime);font-weight:600;margin-right:6px;vertical-align:middle;">Starter</span>';
            }
          } catch(e) {}
          el.innerHTML = planBadgeHtml +
            '<a href="/feed" class="btn btn-secondary btn-sm">Hi, ' + user.firstName + '</a>' +
            '<button class="btn btn-primary btn-sm" onclick="doLogout()">Sign out</button>';
        }
      } else if (r.status === 401) {
        const rd = await refreshSessionMain();
        if (rd.ok && rd.data?.user) { sU(rd.data.user); updateNav(rd.data.user); }
        else if (!rd.ok) clearSessionMainIfDefinitive(rd);
      }
    } catch(e) {}
  })();

  // Handle browser Back button (BFCache restore)
  window.addEventListener('pageshow', function(e) { if (e.persisted) updateNav(); });

  // ═══════════════════════════════════════════════════════════════════
//  SIGN UP
// ═══════════════════════════════════════════════════════
let _signupData = null;

document.getElementById('signupForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]');
  const orig = btn.textContent;
  btn.textContent = 'Creating account...'; btn.disabled = true;

  const inputs = e.target.querySelectorAll('input');
  const payload = {
    firstName: inputs[0].value.trim(),
    lastName:  inputs[1].value.trim(),
    email:     inputs[2].value.trim(),
    password:  inputs[3].value,
    phone:     inputs[4]?.value?.trim() || '',
  };

  if (!payload.phone) {
    btn.textContent = orig; btn.disabled = false;
    showToast('Phone number is required to create your account.', 'error');
    return;
  }
  if (payload.phone.replace(/\D/g, '').length < 8) {
    btn.textContent = orig; btn.disabled = false;
    showToast('Enter a valid phone number (8-15 digits).', 'error');
    return;
  }

  const data = await api('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
  btn.textContent = orig; btn.disabled = false;

  if (data.success) {
    _signupData = data.data;
    document.getElementById('signupForm').style.display = 'none';
    document.getElementById('signupOtpStep').style.display = 'block';
    document.getElementById('otpEmailDisplay').textContent = 'Code sent to ' + data.data.email;
    document.getElementById('otpInput').value = '';
    document.getElementById('otpInput').focus();
  } else {
    showToast(data.message || 'Signup failed. Please try again.', 'error');
  }
});

document.getElementById('verifyOtpBtn')?.addEventListener('click', async () => {
  if (!_signupData) return;
  const otp = document.getElementById('otpInput').value.trim();
  if (!otp || otp.length < 4) { showToast('Enter the verification code from your email.', 'error'); return; }
  const btn = document.getElementById('verifyOtpBtn');
  btn.textContent = 'Verifying...'; btn.disabled = true;
  const data = await api('/auth/verify-signup', { method: 'POST', body: JSON.stringify({ email: _signupData.email, otp, signupToken: _signupData.signupToken }) });
  btn.textContent = 'Verify & Sign In'; btn.disabled = false;
  if (data.success) {
    try { localStorage.setItem('gg_next_steps_feed', '1'); localStorage.setItem('gg_gs_tip', '1'); } catch (e) {}
    localStorage.setItem('se_token', data.data.accessToken);
    localStorage.setItem('se_refresh', data.data.refreshToken);
    sU(data.data.user);
    updateNav(data.data.user);
    closeModal('signupModal');
    document.getElementById('signupForm').style.display = '';
    document.getElementById('signupOtpStep').style.display = 'none';
    _signupData = null;
    showToast('Welcome to Grit&Gigs!', 'success');
    setTimeout(() => goToDashboard(data.data.user, true), 1000);
  } else {
    showToast(data.message || 'Invalid code. Try again.', 'error');
  }
});

document.getElementById('otpInput')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('verifyOtpBtn').click();
});

document.getElementById('resendOtpLink')?.addEventListener('click', async () => {
  if (!_signupData) return;
  const link = document.getElementById('resendOtpLink');
  link.textContent = 'Sending...'; link.style.pointerEvents = 'none';
  const d = await api('/auth/resend-otp', { method: 'POST', body: JSON.stringify({ email: _signupData.email }) });
  if (d && d.success && d.data && d.data.signupToken) _signupData.signupToken = d.data.signupToken;
  link.textContent = 'Resend'; link.style.pointerEvents = '';
  showToast(d.message || (d.success ? 'Code resent!' : 'Failed'), d.success ? 'success' : 'error');
});

// ═══════════════════════════════════════════════════════
//  LOGIN
// ═══════════════════════════════════════════════════════
document.getElementById('loginForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]');
  const orig = btn.textContent;
  btn.textContent = 'Signing in...'; btn.disabled = true;

  const email    = e.target.querySelector('input[type=email]').value.trim();
  const password = e.target.querySelector('input[type=password]').value;

  const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  btn.textContent = orig; btn.disabled = false;

  if (data.success) {
    localStorage.setItem('se_token',   data.data.accessToken);
    localStorage.setItem('se_refresh', data.data.refreshToken);
    sU(data.data.user);
    updateNav(data.data.user);
    closeModal('loginModal');
    showToast(`Welcome back, ${data.data.user.firstName}!`, 'success');
    setTimeout(() => goToDashboard(data.data.user, false), 1000);
  } else {
    showToast(data.message || 'Invalid email or password.', 'error');
  }
});

// ═══════════════════════════════════════════════════════
//  POST BARTER (real)
// ═══════════════════════════════════════════════════════
document.getElementById('barterForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  if (!gT()) { closeModal('barterModal'); openModal('signupModal'); return; }
  const btn = e.target.querySelector('button[type=submit]');
  const orig = btn.textContent;
  btn.textContent = 'Posting...'; btn.disabled = true;

  const inputs = e.target.querySelectorAll('input, textarea, select');
  const data = await api('/barter/requests', {
    method: 'POST',
    body: JSON.stringify({
      skillOffered: inputs[0].value,
      skillNeeded:  inputs[1].value,
      description:  inputs[2].value,
      timeline:     inputs[3].value,
      city:         inputs[4]?.value || '',
    }),
  });
  btn.textContent = orig; btn.disabled = false;
  closeModal('barterModal');
  showToast(data.success ? 'Exchange posted! Finding matches now.' : (data.message || 'Failed'), data.success ? 'success' : 'error');
});

// ═══════════════════════════════════════════════════════
//  LOAD LIVE BARTER CARDS on index page
// ═══════════════════════════════════════════════════════
async function loadLiveBarterCards() {
  const grid = document.querySelector('.barter-grid');
  if (!grid) return;
  const data = await api('/barter/requests?limit=5&sort=newest');
  const ctaCard = `
    <div class="barter-card" style="background:var(--pulse-lime);border-color:transparent;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;min-height:200px;">
      <div style="font-family:var(--font-display);font-size:1.2rem;font-weight:700;color:white;margin-bottom:8px;">Have a skill to offer?</div>
      <div style="font-size:0.88rem;color:rgba(255,255,255,0.75);margin-bottom:20px;line-height:1.5;">Post your exchange and get matched in minutes.</div>
      <button class="btn btn-white" onclick="if(window.gT && window.gT()){openModal('barterModal')}else{openModal('signupModal')}">Post exchange</button>
    </div>`;
  if (!data.success || !data.data.requests?.length) {
    grid.innerHTML = ctaCard;
    return;
  }

  const cards = data.data.requests.map(r => {
    const initials = ((r.user?.firstName || '?')[0] + (r.user?.lastName || '?')[0]).toUpperCase();
    const pp = r.user?.profilePhoto || '';
    const timeAgo = getTimeAgo(r.createdAt);
    const bgColors = ['avatar-v', 'avatar-g', 'avatar-a'];
    const bg = bgColors[Math.floor(Math.random() * bgColors.length)];
    const avHtml = pp ? `<img src="${pp}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex-shrink:0;"/>` : `<div class="avatar-placeholder ${bg}" style="width:34px;height:34px;font-size:12px;">${initials}</div>`;
    return `
      <div class="barter-card">
        ${r.imageUrl ? `<div style="height:120px;overflow:hidden;border-radius:8px;margin-bottom:14px;"><img src="${r.imageUrl}" style="width:100%;height:100%;object-fit:cover;display:block;" onerror="this.style.display='none'"/></div>` : ''}
        <div class="barter-card-top">
          <div class="barter-user-info">
            ${avHtml}
            <div><div class="barter-name">${r.user?.firstName || '?'} ${r.user?.lastName || ''}${kycBadge(r.user?.kycVerified)}${planBadge(r.user?.planBadge)}</div><div class="barter-loc">${r.city || 'India'}</div></div>
          </div>
          <span class="badge badge-surface">Active</span>
        </div>
        <div class="barter-exchange">
          <div class="barter-side"><div class="barter-label">I need</div><div class="barter-skill">${r.skillNeeded}</div></div>
          <div class="barter-arrow">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4"/></svg>
          </div>
          <div class="barter-side"><div class="barter-label">I offer</div><div class="barter-skill">${r.skillOffered}</div></div>
        </div>
        <div class="barter-card-footer">
          <span style="font-size:0.78rem;color:var(--text-muted);">${timeAgo}</span>
          <button class="btn btn-primary btn-sm" onclick="matchOrLogin('${r.id}')">Match me</button>
        </div>
      </div>`;
  });

  cards.push(ctaCard);
  cards.push(`<div style="grid-column:1/-1;text-align:center;margin-top:8px;"><a href="/explore?kind=BARTER" class="btn btn-secondary btn-sm">View all exchanges →</a></div>`);
  grid.innerHTML = cards.join('');
}

window.matchOrLogin = async function(requestId) {
  if (!gT()) { openModal('signupModal'); return; }
  const data = await api('/barter/matches', { method: 'POST', body: JSON.stringify({ targetRequestId: requestId }) });
  showToast(data.success ? 'Match request sent!' : (data.message || 'Post your own exchange request first.'), data.success ? 'success' : 'error');
};

// ═══════════════════════════════════════════════════════
//  LOAD LIVE SERVICES on index + freelance page
// ═══════════════════════════════════════════════════════
async function loadLiveServices() {
  const grid = document.querySelector('.services-grid');
  if (!grid) return;
  try {
    const data = await api('/services?limit=4');
    if (!data.success || !data.data.services?.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-muted);">No services yet. <a href=\"/feed\" style=\"color:var(--pulse-lime);font-weight:600;\">Be the first to post one!</a></div>';
      return;
    }

  grid.innerHTML = data.data.services.map(s => {
    const initials = ((s.seller?.firstName || '?')[0] + (s.seller?.lastName || '')[0]).toUpperCase();
    const pp = s.seller?.profilePhoto || '';
    const ppEnc = encodeURIComponent(pp);
  const img = s.images?.[0] || getDefaultImg(s.category);
  const price = s.packages?.[0]?.priceInr || 0;
    const levelBadge = s.orderCount > 200 ? 'Top Rated' : s.orderCount > 50 ? 'Level 2' : s.orderCount > 10 ? 'Level 1' : 'New';
    const levelClass = levelBadge === 'Top Rated' ? 'badge-pulse' : levelBadge === 'Level 2' ? 'badge-gold' : 'badge-surface';
    const sellerAv = pp ? `<img src="${pp}" style="width:24px;height:24px;border-radius:50%;object-fit:cover;flex-shrink:0;"/>` : `<div class="avatar-placeholder avatar-v" style="width:24px;height:24px;font-size:10px;">${initials}</div>`;
    return `
      <div class="service-card" onclick="openServiceModal('${s.id}','${s.title.replace(/'/g,"\\'")}',${price},'${ppEnc}','${s.seller?.firstName||'?'} ${s.seller?.lastName||''}')">
        <div class="service-card-img">
          <img src="${img}" alt="${s.title}" loading="lazy"/>
        </div>
        <div class="service-card-body">
          <div class="service-card-seller">
            ${sellerAv}
            <span class="service-card-seller-name">${s.seller?.firstName || '?'} ${s.seller?.lastName || ''}${kycBadge(s.seller?.kycVerified)}${planBadge(s.seller?.planBadge)}</span>
            <span class="badge ${levelClass}" style="font-size:0.68rem;padding:2px 7px;">${levelBadge}</span>
          </div>
          <div class="service-card-title">${s.title}</div>
          <div class="service-card-footer">
            <div class="service-card-rating">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="#F59E0B"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
              ${s.ratingAvg?.toFixed(1) || 'New'} <span style="color:var(--text-muted);font-weight:400;">(${s.reviewCount || 0})</span>
            </div>
            <div class="service-card-price">From ₹${price.toLocaleString('en-IN')}</div>
          </div>
        </div>
      </div>`;
  }).join('');
  } catch (err) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-muted);">Couldn\'t load services right now. <a href="/explore?kind=BARTER" style="color:var(--pulse-lime);font-weight:600;">Browse barter posts →</a></div>';
  }
}

// ═══════════════════════════════════════════════════════
//  SERVICE DETAIL MODAL (real — buy or login)
// ═══════════════════════════════════════════════════════
window.shareItem = function(page, id, title) {
  const url = window.location.origin + '/' + page + '.html?id=' + encodeURIComponent(id);
  const text = (title ? title + ' — ' : 'Check this out on Grit&Gigs — ') + url;
  if (navigator.share) {
    navigator.share({ title: title || 'Grit&Gigs', text, url }).catch(function(){});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(function(){ showToast('Link copied — share it anywhere!', 'success'); }).catch(function(){ window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); });
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
};

window.openServiceModal = async function(serviceId, title, price, profilePhoto, sellerName) {
  // Fetch full service details
  const data = await api('/services/' + serviceId);
  if (!data.success) { showToast('Failed to load service', 'error'); return; }
  const s = data.data.service;

  // Build modal HTML
  const modal = document.getElementById('serviceModal');
  if (!modal) return;

  const img = s.images?.[0] || getDefaultImg(s.category);
  const pkgHtml = s.packages.map(p => `
    <div style="background:var(--surface);border-radius:12px;padding:16px;border:1px solid var(--border);cursor:pointer;" onclick="selectPackage('${p.id}', ${p.priceInr}, this)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-weight:600;font-size:0.9rem;text-transform:capitalize;">${p.packageType}</span>
        <span style="font-family:var(--font-display);font-size:1.1rem;font-weight:700;color:var(--pulse-lime);">₹${p.priceInr.toLocaleString('en-IN')}</span>
      </div>
      <div style="font-size:0.82rem;color:var(--text-secondary);margin-bottom:8px;">${p.description}</div>
      <div style="display:flex;gap:12px;font-size:0.75rem;color:var(--text-muted);">
        <span>${p.deliveryDays} days</span><span>${p.revisions === 999 ? 'Unlimited' : p.revisions} revisions</span>
      </div>
    </div>`).join('');

  const reviewsHtml = s.reviews?.length ? s.reviews.slice(0,3).map(r => {
    const ri = ((r.reviewer?.firstName||'?')[0]+(r.reviewer?.lastName||'')[0]).toUpperCase();
    const rpp = r.reviewer?.profilePhoto || '';
    const rAv = rpp ? `<img src="${rpp}" style="width:28px;height:28px;border-radius:50%;object-fit:cover;flex-shrink:0;cursor:pointer;" onclick="event.stopPropagation();closeModal('serviceModal');openUserProfile('${r.reviewerId}')"/>` : `<div class="avatar-placeholder avatar-v" style="width:28px;height:28px;font-size:10px;cursor:pointer;" onclick="event.stopPropagation();closeModal('serviceModal');openUserProfile('${r.reviewerId}')">${ri}</div>`;
    return `<div style="padding:12px 0;border-bottom:1px solid var(--border);">
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:6px;">
        ${rAv}
        <span style="font-weight:600;font-size:0.84rem;cursor:pointer;" onclick="event.stopPropagation();closeModal('serviceModal');openUserProfile('${r.reviewerId}')" title="View profile">${r.reviewer?.firstName||'?'} ${r.reviewer?.lastName||''}</span>
        <span style="color:#F59E0B;margin-left:auto;">${''.repeat(r.rating)}${''.repeat(5-r.rating)}</span>
      </div>
      <p style="font-size:0.82rem;color:var(--text-secondary);">${r.reviewText||''}</p>
    </div>`;
  }).join('') : '<div style="padding:12px 0;color:var(--muted);font-size:0.84rem;">No reviews yet — be the first buyer!</div>';

  const sellerAv = profilePhoto ? `<img src="${decodeURIComponent(profilePhoto)}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex-shrink:0;cursor:pointer;" onclick="event.stopPropagation();closeModal('serviceModal');openUserProfile('${s.sellerId}')" title="View profile"/>` : `<div class="avatar-placeholder avatar-v" style="width:34px;height:34px;font-size:12px;cursor:pointer;" onclick="event.stopPropagation();closeModal('serviceModal');openUserProfile('${s.sellerId}')" title="View profile">${((s.seller?.firstName||'?')[0]+(s.seller?.lastName||'')[0]).toUpperCase()}</div>`;

  modal.querySelector('.modal').innerHTML = `
    <button class="modal-close" onclick="closeModal('serviceModal')">×</button>
    <img src="${img}" alt="${s.title}" style="width:100%;height:200px;object-fit:cover;border-radius:14px;margin-bottom:18px;"/>
    <div style="display:flex;gap:10px;align-items:center;margin-bottom:12px;">
      ${sellerAv}
      <div><div style="font-weight:600;font-size:0.9rem;cursor:pointer;" onclick="event.stopPropagation();closeModal('serviceModal');openUserProfile('${s.sellerId}')" title="View profile">${sellerName}${kycBadge(s.seller?.kycVerified)}${planBadge(s.seller?.planBadge)}${banBadge(s.seller)}</div><div style="font-size:0.75rem;color:var(--text-muted);">${s.seller?.city||'India'} · Rep ${s.seller?.reputationScore||0}</div></div>
      <div style="margin-left:auto;"><span style="color:#F59E0B;font-weight:700;">${s.ratingAvg?.toFixed(1)||'New'}</span> <span style="color:var(--text-muted);font-size:0.8rem;">(${s.reviewCount||0})</span></div>
    </div>
    <h3 style="font-size:1.05rem;margin-bottom:8px;line-height:1.4;">${s.title}</h3>
    <p style="font-size:0.86rem;color:var(--text-secondary);line-height:1.65;margin-bottom:18px;">${s.description?.slice(0,200)}...</p>
    <div style="margin-bottom:18px;"><div style="font-weight:600;margin-bottom:10px;font-size:0.9rem;">Choose a package</div><div style="display:flex;flex-direction:column;gap:10px;" id="pkgList">${pkgHtml}</div></div>
    <input type="hidden" id="selectedPkgId" value="${s.packages?.[0]?.id||''}"/>
    <input type="hidden" id="selectedPkgPrice" value="${s.packages?.[0]?.priceInr||0}"/>
    <input type="hidden" id="currentServiceId" value="${s.id}"/>
    <div style="margin-bottom:18px;"><div style="font-weight:600;margin-bottom:10px;font-size:0.9rem;">Your requirements</div><textarea id="orderRequirements" style="width:100%;padding:10px 12px;border-radius:12px;border:1.5px solid #E0E7C8;background:#FCFAFF;font-family:'Inter',system-ui,sans-serif;font-size:0.86rem;outline:none;resize:vertical;" rows="3" placeholder="Describe what you need specifically..."></textarea></div>
    <button class="btn btn-primary btn-lg" style="width:100%;justify-content:center;" onclick="placeOrder()">
      Continue — ₹<span id="modalPrice">${(s.packages?.[0]?.priceInr||0).toLocaleString('en-IN')}</span>
    </button>
    <button class="btn" style="width:100%;justify-content:center;margin-top:8px;border:1px solid var(--border);background:var(--surface);color:var(--ink);" onclick="shareItem('freelance','${s.id}','${s.title.replace(/'/g, "\\'").replace(/"/g, '&quot;')}')">
      Share
    </button>
    <div style="margin-top:16px;border-top:1px solid var(--border);padding-top:16px;"><div style="font-weight:600;margin-bottom:8px;font-size:0.9rem;">Reviews</div>${reviewsHtml}</div>`;

  openModal('serviceModal');
};

window.selectPackage = function(pkgId, price, el) {
  $$('#pkgList > div').forEach(d => d.style.borderColor = 'var(--border)');
  el.style.borderColor = 'var(--pulse-lime)';
  document.getElementById('selectedPkgId').value = pkgId;
  document.getElementById('selectedPkgPrice').value = price;
  document.getElementById('modalPrice').textContent = price.toLocaleString('en-IN');
};

window.placeOrder = async function() {
  if (!gT()) { closeModal('serviceModal'); openModal('signupModal'); return; }
  const serviceId = document.getElementById('currentServiceId').value;
  const packageId = document.getElementById('selectedPkgId').value;
  const requirements = document.getElementById('orderRequirements').value;
  if (!packageId) { showToast('Please select a package', 'error'); return; }

  const btn = document.querySelector('#serviceModal button.btn-primary');
  const orig = btn.textContent; btn.textContent = 'Placing order...'; btn.disabled = true;

  const data = await api('/orders', { method: 'POST', body: JSON.stringify({ serviceId, packageId, requirements }) });
  btn.textContent = orig; btn.disabled = false;

  if (data.success) {
    closeModal('serviceModal');
    showToast('Order placed successfully! Check your orders.', 'success');
    setTimeout(() => window.location.href = '/feed', 1500);
  } else {
    showToast(data.message || 'Failed to place order', 'error');
  }
};

// ═══════════════════════════════════════════════════════
//  FREELANCE PAGE — load real services + filters
// ═══════════════════════════════════════════════════════


// ═══════════════════════════════════════════════════════
//  BARTER PAGE — load real exchanges
// ═══════════════════════════════════════════════════════
async function loadBarterPage(q = '', category = '', city = '', sort = 'newest') {
  const grid = document.querySelector('.barter-cards-grid');
  if (!grid) return;
  grid.innerHTML = '<div role="status" aria-label="Loading exchanges" style="grid-column:1/-1;min-height:150px;border:1px solid #ece7fb;border-radius:20px;background:linear-gradient(100deg,#f3effd 40%,#faf8ff 50%,#f3effd 60%);background-size:200% 100%;animation:ggMainShimmer 1.3s ease-in-out infinite"></div><style>@keyframes ggMainShimmer{from{background-position:180% 0}to{background-position:-80% 0}}@media(prefers-reduced-motion:reduce){}</style>';

  let endpoint = '/barter/requests?limit=12';
  if (sort) endpoint += '&sort=' + encodeURIComponent(sort);
  if (q) endpoint += '&q=' + encodeURIComponent(q);
  if (category) endpoint += '&category=' + encodeURIComponent(category);
  if (city) endpoint += '&city=' + encodeURIComponent(city);

  const data = await api(endpoint);
  if (!data.success) { grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-muted);">Failed to load. Is the backend running?</div>'; return; }

  const reqs = data.data.requests;
  const total = data.data.total ?? reqs.length;

  // Update count display
  const countEl = document.querySelector('[data-barter-count]');
  if (countEl) countEl.innerHTML = `Showing <strong style="color:var(--ink);">${total} active exchange${total !== 1 ? 's' : ''}</strong>`;

  // Update sidebar "Active now" stat
  const activeNowEl = document.getElementById('barterActiveNow');
  if (activeNowEl) activeNowEl.textContent = total;

  if (!reqs.length) { grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-muted);">No exchanges found. Be the first to post!</div>'; return; }

  const colors = ['avatar-v','avatar-g','avatar-a'];
  grid.innerHTML = reqs.map((r, i) => {
    const initials = ((r.user?.firstName||'?')[0]+(r.user?.lastName||'?')[0]).toUpperCase();
    const pp = r.user?.profilePhoto || '';
    const timeAgo = getTimeAgo(r.createdAt);
    const color = colors[i % colors.length];
    const avHtml = pp ? `<img src="${pp}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex-shrink:0;"/>` : `<div class="avatar-placeholder ${color}" style="width:34px;height:34px;font-size:12px;">${initials}</div>`;
    return `
      <div class="barter-full-card" onclick="openBarterDetail('${r.id}')">
        <div class="bfc-header">
          <div class="bfc-user">
            ${avHtml}
            <div><div class="bfc-name">${r.user?.firstName||'?'} ${r.user?.lastName||''}</div><div class="bfc-meta">${r.city||'India'} · Rep ${r.user?.reputationScore||0}</div></div>
          </div>
          <span class="badge badge-surface" style="font-size:0.7rem;">Active</span>
        </div>
        <div class="bfc-exchange">
          <div><div class="bfc-side-label">I need</div><div class="bfc-skill-name">${r.skillNeeded}</div><div class="bfc-skill-cat">${r.needCategory||''}</div></div>
          <div class="bfc-center">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4"/></svg>
          </div>
          <div><div class="bfc-side-label">I offer</div><div class="bfc-skill-name">${r.skillOffered}</div><div class="bfc-skill-cat">${r.offerCategory||''}</div></div>
        </div>
        ${r.description ? `<p class="bfc-desc">${r.description.slice(0,120)}</p>` : ''}
        <div class="bfc-footer">
          <div class="bfc-tags"><span class="bfc-tag">${r.timeline||'Flexible'}</span><span class="bfc-tag">${r.isRemote?'Remote':'Local'}</span></div>
          <span class="bfc-time">${timeAgo}</span>
        </div>
      </div>`;
  }).join('');
}

window.openBarterDetail = async function(requestId) {
  const data = await api('/barter/requests/' + requestId);
  if (!data.success) { showToast('Could not load exchange details', 'error'); return; }
  const r = data.data.request;
  const modal = document.getElementById('detailModal');
  if (!modal) return;
  const initials = ((r.user?.firstName||'?')[0]+(r.user?.lastName||'?')[0]).toUpperCase();
  const rpp = r.user?.profilePhoto || '';
  const rAv = rpp ? `<img src="${rpp}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;flex-shrink:0;"/>` : `<div class="avatar-placeholder avatar-v">${initials}</div>`;
  modal.querySelector('.modal').innerHTML = `
    <button class="modal-close" onclick="closeModal('detailModal')">×</button>
    <div style="display:flex;gap:12px;align-items:center;margin-bottom:18px;">
      ${rAv}
      <div><div style="font-weight:600;font-size:1rem;">${r.user?.firstName||'?'} ${r.user?.lastName||''}</div><div style="font-size:0.8rem;color:var(--text-muted);">${r.city||'India'} · Rep ${r.user?.reputationScore||0}</div></div>
    </div>
    <div class="detail-exchange-visual">
      <div class="detail-skill-box"><div class="detail-skill-label">Needs</div><div class="detail-skill-name">${r.skillNeeded}</div></div>
      <div class="detail-arrow-circle">⇅</div>
      <div class="detail-skill-box"><div class="detail-skill-label">Offers</div><div class="detail-skill-name">${r.skillOffered}</div></div>
    </div>
    ${r.description ? `<p style="font-size:0.88rem;color:var(--text-secondary);margin-bottom:16px;line-height:1.65;">${r.description}</p>` : ''}
    <div style="display:flex;gap:20px;margin-bottom:20px;flex-wrap:wrap;">
      <div><div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:3px;">Timeline</div><div style="font-size:0.88rem;font-weight:600;">${r.timeline}</div></div>
      <div><div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:3px;">Location</div><div style="font-size:0.88rem;font-weight:600;">${r.isRemote?'Remote':'Local – '+r.city}</div></div>
    </div>
    <div style="display:flex;gap:10px;">
      <button class="btn btn-primary" style="flex:1;justify-content:center;" onclick="closeModal('detailModal');matchOrLogin('${r.id}')">Send match request</button>
      <button class="btn btn-secondary" onclick="closeModal('detailModal')">Cancel</button>
    </div>`;
  openModal('detailModal');
};

// ═══════════════════════════════════════════════════════
//  UTILITIES
// ═══════════════════════════════════════════════════════
function getTimeAgo(dateStr) {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.floor(h / 24) + 'd ago';
}

function getDefaultImg(category) {
  const imgs = {
    'Design & Creative': 'https://images.unsplash.com/photo-1561070791-2526d30994b5?w=400&q=60',
    'Development': 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=400&q=60',
    'Writing & Content': 'https://images.unsplash.com/photo-1455390582262-044cdead277a?w=400&q=60',
    'Digital Marketing': 'https://images.unsplash.com/photo-1432888498266-38ffec3eaf0a?w=400&q=60',
    'Video & Animation': 'https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?w=400&q=60',
    'Business': 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=60',
    'Music & Audio': 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=400&q=60',
    'Data & Analytics': 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=400&q=60',
    'Education': 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=400&q=60',
  };
  return imgs[category] || 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=400&q=60';
}

// ═══════════════════════════════════════════════════════
//  PAGE-SPECIFIC INIT
// ═══════════════════════════════════════════════════════
const path = window.location.pathname;

if (path.includes('index') || path === '/' || path.endsWith('/')) {
  loadLiveBarterCards();
  loadLiveServices();
}



if (path.includes('barter')) {
  loadBarterPage();

  // Fetch real AI suggestions if logged in
  if (gT()) {
    api('/barter/ai-suggestions').then(d => {
      const notif = document.getElementById('matchNotif');
      const btn = document.getElementById('matchNotifBtn');
      if (!notif) return;
      if (d.success) {
        const suggestions = d.data.suggestions || [];
        const hasMyRequest = !!d.data.myRequest;
        if (suggestions.length > 0) {
          notif.querySelector('.match-notif-title').textContent = `AI found ${suggestions.length} complementary match${suggestions.length !== 1 ? 'es' : ''}`;
          notif.querySelector('.match-notif-sub').textContent = suggestions.length === 1
            ? `1 user who offers what you need and needs what you offer.`
            : `${suggestions.length} users who offer what you need and need what you offer.`;
          if (btn) {
            btn.textContent = 'See your matches';
            btn.onclick = function() {
              const ov = document.createElement('div');
              ov.className = 'modal-overlay open';
              ov.id = 'aiMatchModal';
              ov.style.cursor = 'pointer';
              ov.innerHTML = '<div class="modal" style="max-width:600px;max-height:85vh;overflow-y:auto;padding:24px 28px;cursor:default;" onclick="event.stopPropagation()"><button class="modal-close" onclick="document.getElementById(\'aiMatchModal\')?.remove();document.body.style.overflow=\'\'">&times;</button><div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;"><div style="width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,#BFFF00,#A78BFA);color:#fff;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;">AI</div><div><div style="font-size:1rem;font-weight:700;">AI Match Suggestions</div><div style="font-size:.78rem;color:var(--muted);">Based on your post — ranked by fit</div></div></div><div style="display:flex;flex-direction:column;gap:10px;margin-top:16px;" id="aiMatchList"></div></div>';
              ov.addEventListener('click', function() { ov.remove(); document.body.style.overflow = ''; });
              document.body.appendChild(ov);
              document.body.style.overflow = 'hidden';
              const list = document.getElementById('aiMatchList');
              if (list) {
                suggestions.forEach(function(r) {
                  const ini = ((r.user?.firstName||'?')[0] + (r.user?.lastName||'')[0] || '?').toUpperCase();
                  list.innerHTML += '<div style="display:flex;align-items:center;gap:10px;padding:12px;border-radius:12px;border:1px solid var(--bd);cursor:pointer;transition:all .15s;" onmouseenter="this.style.borderColor=\'var(--pulse-lime)\';this.style.background=\'var(--vl)\'" onmouseleave="this.style.borderColor=\'var(--bd)\';this.style.background=\'transparent\'" onclick="document.getElementById(\'aiMatchModal\')?.remove();document.body.style.overflow=\'\';openBDet(\'' + r.id + '\')">' +
                    (r.imageUrl ? '<div style="width:50px;height:50px;border-radius:10px;overflow:hidden;flex-shrink:0;"><img src="' + r.imageUrl + '" style="width:100%;height:100%;object-fit:cover;"/></div>' : '') +
                    (r.user?.profilePhoto ? '<img src="' + r.user.profilePhoto + '" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0;"/>' : '<div style="width:36px;height:36px;border-radius:50%;background:#ede9fe;color:#BFFF00;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0;">' + ini + '</div>') +
                    '<div style="flex:1;min-width:0;"><div style="font-weight:600;font-size:.82rem;">' + (r.skillOffered || '') + '</div><div style="font-size:.68rem;color:var(--muted);">Offered by ' + (r.user?.firstName || '?') + ' · Needs: ' + (r.skillNeeded || '?') + '</div></div>' +
                    '<span style="font-size:.55rem;font-weight:700;padding:3px 8px;border-radius:100px;background:#ede9fe;color:#BFFF00;white-space:nowrap;">' + (r.score ? Math.round(r.score * 10) / 10 : '') + ' match</span>' +
                  '</div>';
                });
              }
              document.addEventListener('keydown', function _esc(e) { if (e.key === 'Escape') { var el = document.getElementById('aiMatchModal'); if (el) { el.remove(); document.body.style.overflow = ''; } document.removeEventListener('keydown', _esc); } });
            };
          }
        } else if (hasMyRequest) {
          notif.querySelector('.match-notif-title').textContent = 'No matches found yet';
          notif.querySelector('.match-notif-sub').textContent = 'We haven\'t found a complementary skill swap yet. Check back after more people post.';
          if (btn) { btn.textContent = 'Browse all exchanges'; btn.onclick = () => window.scrollTo({top: document.querySelector('.barter-cards-grid')?.offsetTop || 0, behavior: 'smooth'}); }
        } else {
          notif.querySelector('.match-notif-title').textContent = 'Post an exchange to get AI-matched';
          notif.querySelector('.match-notif-sub').textContent = 'Our AI finds people who offer what you need and need what you offer.';
          if (btn) { btn.textContent = 'Post exchange'; btn.onclick = () => location.href = '/feed'; }
        }
      }
    }).catch(() => {});
  } else {
    const notif = document.getElementById('matchNotif');
    if (notif) {
      notif.querySelector('.match-notif-title').textContent = 'Sign in to see your matches';
      notif.querySelector('.match-notif-sub').textContent = 'Our AI finds your perfect skill exchange partner for free.';
      const btn = document.getElementById('matchNotifBtn');
      if (btn) { btn.textContent = 'Sign in'; btn.onclick = () => openModal('loginModal'); }
    }
  }

  // Search input
  document.querySelector('.filter-search input')?.addEventListener('input', e => {
    const q = e.target.value;
    const cat = document.getElementById('barterCatFilter')?.value || '';
    const city = document.getElementById('barterLocFilter')?.value || '';
    const sort = document.getElementById('barterSortFilter')?.value || 'newest';
    loadBarterPage(q, cat, city, sort);
  });

  // Category / location / sort filters
  ['barterCatFilter', 'barterLocFilter', 'barterSortFilter'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      const q = document.querySelector('.filter-search input')?.value || '';
      const cat = document.getElementById('barterCatFilter')?.value || '';
      const city = document.getElementById('barterLocFilter')?.value || '';
      const sort = document.getElementById('barterSortFilter')?.value || 'newest';
      loadBarterPage(q, cat, city, sort);
    });
  });
}

// Make sure serviceModal exists on all pages
if (!document.getElementById('serviceModal')) {
  const mo = document.createElement('div');
  mo.className = 'modal-overlay';
  mo.id = 'serviceModal';
  mo.innerHTML = '<div class="modal" style="max-width:580px;max-height:90vh;overflow-y:auto;"></div>';
  mo.addEventListener('click', e => { if (e.target === mo) closeModal('serviceModal'); });
  document.body.appendChild(mo);
}

// ── Google Sign-In (popup redirect flow, full-page fallback on mobile) ─────
function isMobileDevice() {
  return /Android|iPhone|iPod|iPad|Mobile|Opera Mini|IEMobile|BlackBerry/i.test(navigator.userAgent)
    || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 768);
}
function googleSignIn() {
  // Popups are unreliable on mobile (iOS Safari blocks/handles them as new tabs),
  // so use a full-page redirect there. The server callback detects no window.opener
  // and redirects to /google-callback, which stores the session and lands on /dashboard.
  if (isMobileDevice()) {
    window.location.href = '/api/auth/google/login';
    return;
  }
  var w = 500, h = 600;
  var left = Math.max(0, (screen.width - w) / 2);
  var top = Math.max(0, (screen.height - h) / 2);
  var popup = window.open(
    '/api/auth/google/login',
    'google-login',
    'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top + ',resizable=yes,scrollbars=yes'
  );
  if (!popup) {
    // Popup blocked — fall back to full-page redirect instead of dead-ending.
    window.location.href = '/api/auth/google/login';
    return;
  }
}

// ── Phone prompt modal (replaces unreliable browser prompt()) ──
function showPhonePrompt(data) {
  var existing = document.getElementById('phonePromptOverlay');
  if (existing) existing.remove();

  var ov = document.createElement('div');
  ov.className = 'modal-overlay';
  ov.id = 'phonePromptOverlay';
  ov.style.cssText = 'opacity:0;pointer-events:none;';
  ov.innerHTML =
    '<div class="modal" style="max-width:400px;padding:30px 32px;cursor:default;text-align:center;" onclick="event.stopPropagation()">' +
      '<button class="modal-close" onclick="document.getElementById(\'phonePromptOverlay\')?.remove();document.getElementById(\'phonePromptOverlay\')?.classList.remove(\'open\');document.body.style.overflow=\'\'">&times;</button>' +
      '<div style="margin:8px 0 4px;font-size:1.2rem;font-weight:700;">Phone number required</div>' +
      '<div style="font-size:0.85rem;color:var(--muted);margin-bottom:20px;">Enter your phone number to complete signup</div>' +
      '<input id="phonePromptInput" type="tel" inputmode="numeric" placeholder="+91 98765 43210" style="width:100%;padding:12px 14px;border:1.5px solid var(--border);border-radius:12px;font-size:0.95rem;background:#FCFAFF;color:var(--text);outline:none;box-sizing:border-box;" />' +
      '<div id="phonePromptError" style="color:#E11D48;font-size:0.82rem;margin:6px 0 0;display:none;"></div>' +
      '<div style="display:flex;gap:10px;margin-top:18px;">' +
        '<button onclick="document.getElementById(\'phonePromptOverlay\')?.remove();document.body.style.overflow=\'\';localStorage.removeItem(\'se_token\');localStorage.removeItem(\'se_refresh\');localStorage.removeItem(\'se_user\');window.location.href=\'index.html\';" style="flex:1;padding:11px 0;border-radius:12px;border:1.5px solid #E0E7C8;background:#fff;color:#3D3658;font-size:0.88rem;font-weight:600;cursor:pointer;">Cancel</button>' +
        '<button id="phonePromptSubmit" style="flex:1;padding:11px 0;border-radius:12px;border:none;background:linear-gradient(135deg,#BFFF00,#BFFF00 55%,#111111);color:#fff;box-shadow:0 10px 24px rgba(191,255,0,.34);font-size:0.88rem;font-weight:600;cursor:pointer;">Continue</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(ov);
  requestAnimationFrame(function() {
    ov.style.opacity = '1'; ov.style.pointerEvents = 'all';
    ov.classList.add('open');
    document.body.style.overflow = 'hidden';
    document.getElementById('phonePromptInput').focus();
  });

  document.getElementById('phonePromptSubmit').addEventListener('click', function() {
    var inp = document.getElementById('phonePromptInput');
    var phone = inp.value.trim();
    var errEl = document.getElementById('phonePromptError');
    if (!phone) {
      errEl.textContent = 'Please enter your phone number';
      errEl.style.display = 'block';
      inp.style.borderColor = '#E11D48';
      return;
    }
    inp.disabled = true;
    document.getElementById('phonePromptSubmit').disabled = true;
    document.getElementById('phonePromptSubmit').textContent = 'Saving...';
    fetch('/api/auth/supabase/phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + data.data.accessToken },
      body: JSON.stringify({ phone: phone })
    }).then(function(r) { return r.json(); }).then(function(d) {
      if (d.success) {
        localStorage.setItem('se_token', data.data.accessToken);
        localStorage.setItem('se_refresh', data.data.refreshToken);
        var user = data.data.user;
        user.phone = phone;
        localStorage.setItem('se_user', JSON.stringify(user));
        ov.remove(); document.body.style.overflow = '';
        showToast('Welcome, ' + data.data.user.firstName + '!', 'success');
        setTimeout(function() { goToDashboard(data.data.user, true); }, 600);
      } else {
        errEl.textContent = d.message || 'Failed to save phone';
        errEl.style.display = 'block';
        inp.disabled = false;
        document.getElementById('phonePromptSubmit').disabled = false;
        document.getElementById('phonePromptSubmit').textContent = 'Continue';
      }
    });
  });
}

// Listen for postMessage from the popup
window.addEventListener('message', function googleMessageHandler(e) {
  var data = e.data;
  if (!data || typeof data.success === 'undefined') return;

  if (data.success && data.data) {
    if (data.data.needsPhone) {
      showPhonePrompt(data);
    } else {
      localStorage.setItem('se_token', data.data.accessToken);
      localStorage.setItem('se_refresh', data.data.refreshToken);
      localStorage.setItem('se_user', JSON.stringify(data.data.user));
      showToast('Welcome, ' + data.data.user.firstName + '!', 'success');
      setTimeout(function() { goToDashboard(data.data.user, true); }, 600);
    }
  } else {
    showToast(data.message || 'Google sign-in failed', 'error');
  }
});

// Wire up Google buttons
$$('.btn-google').forEach(function(btn) {
  btn.addEventListener('click', function(e) {
    e.preventDefault();
    googleSignIn();
  });
});

// ═══════════════════════════════════════════════════════
//  ONBOARDING MODAL
// ═══════════════════════════════════════════════════════
var _obStep = 1;
var _obRole = '';

function goToDashboard(user, isNewSignup) {
  // Onboarding wizard removed from the signup path (round 36):
  // every signup goes straight to the feed.
  window.location.href = '/feed';
}

function updateObStep() {
  for (var i = 1; i <= 4; i++) {
    var el = document.getElementById('onboardingStep' + i);
    if (el) el.style.display = i === _obStep ? '' : 'none';
  }
  var labels = ['', 'Basic Info', 'Your Links', 'Your Skills', 'Your Role'];
  var lbl = document.getElementById('onboardingStepLabel');
  if (lbl) lbl.textContent = 'Step ' + _obStep + ' of 4 — ' + labels[_obStep];
  var prog = document.getElementById('onboardingProgress');
  if (prog) prog.style.width = (_obStep * 25) + '%';
  var back = document.getElementById('obBackBtn');
  if (back) back.style.display = _obStep > 1 ? '' : 'none';
  var next = document.getElementById('obNextBtn');
  if (next) next.textContent = _obStep === 4 ? 'Complete setup' : 'Continue';
  var skip = document.getElementById('obSkipBtn');
  if (skip) skip.style.display = _obStep === 4 ? 'none' : '';
  var err = document.getElementById('onboardingError');
  if (err) err.style.display = 'none';
}

function onboardingNext() {
  if (_obStep === 4) {
    submitOnboarding();
    return;
  }
  _obStep++;
  updateObStep();
}

function onboardingPrev() {
  if (_obStep > 1) { _obStep--; updateObStep(); }
}

function selectObRole(btn) {
  $$(' .ob-role-btn').forEach(function(b) { b.style.borderColor = 'var(--border)'; b.style.background = 'var(--bg)'; });
  btn.style.borderColor = 'var(--pulse-lime)';
  btn.style.background = 'rgba(191,255,0,0.06)';
  _obRole = btn.getAttribute('data-role');
}

function skipObStep() {
  if (_obStep >= 4) {
    submitOnboarding();
    return;
  }
  _obStep++;
  updateObStep();
}

async function skipFullOnboarding() {
  try {
    var data = await api('/auth/skip-onboarding', { method: 'POST', body: '{}' });
    if (data.success && data.data && data.data.user) sU(data.data.user);
  } catch (e) { /* ignore */ }
  closeModal('welcomeSplashModal');
  window.location.href = '/feed';
}

async function submitOnboarding() {
  var err = document.getElementById('onboardingError');
  if (_obStep === 4 && !_obRole) {
    if (err) { err.textContent = 'Please select one option to continue.'; err.style.display = 'block'; }
    return;
  }

  var tagline = (document.getElementById('obTagline') || {}).value || '';
  var bio = (document.getElementById('obBio') || {}).value || '';
  var city = (document.getElementById('obCity') || {}).value || '';
  var portfolioUrl = (document.getElementById('obPortfolioUrl') || {}).value || '';
  var linkedin = (document.getElementById('obLinkedin') || {}).value || '';
  var otherSocial = (document.getElementById('obOtherSocial') || {}).value || '';
  var skillsOfferedRaw = (document.getElementById('obSkillsOffered') || {}).value || '';
  var skillsNeededRaw = (document.getElementById('obSkillsNeeded') || {}).value || '';

  var portfolioLinks = [];
  if (portfolioUrl) portfolioLinks.push({ label: 'Portfolio', url: portfolioUrl });

  var socialLinks = {};
  if (linkedin) socialLinks.linkedin = linkedin;
  if (otherSocial) socialLinks.other = otherSocial;

  var skillsOffered = skillsOfferedRaw.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
  var skillsNeeded = skillsNeededRaw.split(',').map(function(s) { return s.trim(); }).filter(Boolean);

  var btn = document.getElementById('obNextBtn');
  var orig = btn.textContent;
  btn.textContent = 'Saving...'; btn.disabled = true;

  var data = await api('/auth/onboarding', {
    method: 'POST',
    body: JSON.stringify({ tagline, bio, city, skillsOffered, skillsNeeded, portfolioLinks, socialLinks, seekingTo: _obRole || 'both' })
  });

  btn.textContent = orig; btn.disabled = false;

  if (data.success) {
    var user = data.data.user;
    sU(user);
    closeModal('onboardingModal');
    showToast('Profile setup complete!', 'success');
    setTimeout(function() { window.location.href = '/feed'; }, 600);
  } else {
    if (err) { err.textContent = data.message || 'Something went wrong. Please try again.'; err.style.display = 'block'; }
  }
}

// ═══════════════════════════════════════════════════════
//  PUBLIC PROFILE POPUP (browse / barter / freelance)
// ═══════════════════════════════════════════════════════
(function ensureUserPopupStyles() {
  if (document.getElementById('upf-styles')) return;
  var st = document.createElement('style');
  st.id = 'upf-styles';
  st.textContent = '.upf-mo{position:fixed;inset:0;z-index:3000;background:rgba(10,10,15,.55);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px;opacity:0;pointer-events:none;transition:opacity .22s;}.upf-mo.open{opacity:1;pointer-events:all;}.upf-md{background:#fff;border-radius:20px;padding:26px;max-width:560px;width:100%;max-height:88vh;overflow-y:auto;transform:translateY(20px);transition:transform .22s;position:relative;box-shadow:0 24px 60px rgba(10,10,15,.25);}.upf-mo.open .upf-md{transform:translateY(0);}.upf-mc{position:absolute;top:14px;right:16px;background:rgba(10,10,15,.06);border:none;width:30px;height:30px;border-radius:50%;font-size:18px;line-height:1;cursor:pointer;color:#555;display:flex;align-items:center;justify-content:center;padding:0;}.upf-mc:hover{background:rgba(10,10,15,.12);}';
  document.head.appendChild(st);
})();

window.openUserProfile = async function(userId) {
  if (!userId) return;
  if (!document.getElementById('upf-styles')) { var ev = document.createEvent('HTMLEvents'); ev.initEvent('DOMContentLoaded', false, false); }
  var d = await api('/users/' + userId);
  if (!d.success || !d.data || !d.data.user) { showToast('Could not load profile', 'error'); return; }
  var u = d.data.user;
  function escU(s) { if (s === undefined || s === null) return ''; return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function safeHttpU(url) { if (!url) return '#'; return /^https?:\/\//i.test(String(url)) ? String(url) : '#'; }
  var ini = ((u.firstName || '?')[0] || '?').toUpperCase();
  var memberSince = u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '';
  var ratingAvg = d.data.avgRating || 0;
  var reviewCount = d.data.reviewCount || 0;
  var reviews = Array.isArray(d.data.reviews) ? d.data.reviews : [];
  var skillsOffered = Array.isArray(u.skillsOffered) ? u.skillsOffered : [];
  var skillsNeeded = Array.isArray(u.skillsNeeded) ? u.skillsNeeded : [];
  var languages = Array.isArray(u.languages) ? u.languages : [];
  var portfolioLinks = Array.isArray(u.portfolioLinks) ? u.portfolioLinks : [];
  var socialLinks = (typeof u.socialLinks === 'object' && u.socialLinks) ? u.socialLinks : {};
  function chip(t, c) { return '<span style="display:inline-block;background:' + (c || 'var(--surface-3)') + ';color:' + (c === 'var(--pulse-lime)' ? '#fff' : 'var(--ink)') + ';border-radius:99px;padding:4px 11px;font-size:.72rem;font-weight:600;">' + escU(t) + '</span>'; }
  var skillsHtml = skillsOffered.length ? skillsOffered.map(function(s) { return chip(s); }).join('') : '<span style="font-size:.74rem;color:var(--text-muted);font-style:italic;">None listed</span>';
  var skillsNeededHtml = skillsNeeded.length ? skillsNeeded.map(function(s) { return chip(s, 'var(--pulse-soft)'); }).join('') : '<span style="font-size:.74rem;color:var(--text-muted);font-style:italic;">None listed</span>';
  var langHtml = languages.length ? languages.map(function(l) { return chip(l); }).join('') : '<span style="font-size:.74rem;color:var(--text-muted);font-style:italic;">Not specified</span>';
  var portfolioHtml = portfolioLinks.length ? portfolioLinks.map(function(p) {
    var label = (typeof p === 'object') ? (p.label || p.url || String(p)) : String(p);
    var url = (typeof p === 'object') ? (p.url || p.label || String(p)) : String(p);
    return '<div style="padding:3px 0;"><a href="' + safeHttpU(url) + '" target="_blank" rel="noopener" style="color:var(--pulse-lime);font-size:.78rem;word-break:break-all;text-decoration:none;font-weight:600;">' + escU(label) + '</a></div>';
  }).join('') : '<span style="font-size:.74rem;color:var(--text-muted);font-style:italic;">No portfolio links added</span>';
  var socialHtml = Object.keys(socialLinks).filter(function(k) { return socialLinks[k]; }).map(function(k) {
    return '<div style="padding:3px 0;"><a href="' + safeHttpU(socialLinks[k]) + '" target="_blank" rel="noopener" style="color:var(--pulse-lime);font-size:.78rem;word-break:break-all;text-decoration:none;font-weight:600;">' + escU(k.charAt(0).toUpperCase() + k.slice(1)) + '</a></div>';
  }).join('');
  var starDisplay = '<span style="color:#F59E0B;letter-spacing:2px;font-size:.82rem;">' + ''.repeat(Math.floor(ratingAvg)) + (ratingAvg % 1 >= 0.5 ? '½' : '') + '</span>';
  var typeLabels = { service: 'Gig order', client: 'Client review', barter: 'Barter exchange', project: 'Project review' };
  var reviewsHtml = reviews.length ? reviews.map(function(r) {
    return '<div style="padding:9px 0;border-bottom:1px solid var(--border);">' +
      '<div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">' +
      (r.fromUser && r.fromUser.profilePhoto ? '<img src="' + escU(r.fromUser.profilePhoto) + '" style="width:20px;height:20px;border-radius:50%;object-fit:cover;flex-shrink:0;" onerror="this.style.display=\'none\'"/>' : '<div style="width:20px;height:20px;border-radius:50%;background:var(--surface-3);display:flex;align-items:center;justify-content:center;font-size:8px;font-weight:700;color:var(--text-muted);flex-shrink:0;">' + escU(((r.fromUser && (r.fromUser.firstName || '')) || (r.reviewerName || 'C'))[0] || 'C') + '</div>') +
      '<span style="color:#F59E0B;font-size:.74rem;">' + ''.repeat(Math.floor(r.rating || 0)) + '</span>' +
      '<span style="font-size:.68rem;font-weight:600;color:var(--ink);">' + escU((r.fromUser && r.fromUser.firstName) || r.reviewerName || 'Anonymous') + '</span>' +
      '<span style="font-size:.6rem;padding:1px 6px;border-radius:99px;background:var(--surface-3);color:var(--text-muted);border:1px solid var(--border);">' + escU(typeLabels[r.type] || r.type || 'Review') + '</span>' +
      (r.createdAt ? '<span style="font-size:.6rem;color:var(--text-muted);margin-left:auto;">' + new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + '</span>' : '') +
      '</div>' +
      (r.reviewText ? '<div style="font-size:.73rem;color:var(--text-secondary);line-height:1.5;">' + escU(r.reviewText) + '</div>' : '') +
      '</div>';
  }).join('') : '';
  // Gig listings are retired — the "Active Gigs" section never renders.
  var gigsHtml = '';
  var availBadge = u.isAvailable !== false ? '<span style="display:inline-flex;align-items:center;gap:5px;font-size:.68rem;background:rgba(26,122,94,.1);color:var(--success);font-weight:700;padding:3px 9px;border-radius:99px;"><span style="width:6px;height:6px;border-radius:50%;background:var(--success);display:inline-block;"></span>Available for work</span>' : '<span style="display:inline-flex;align-items:center;gap:5px;font-size:.68rem;background:rgba(122,122,133,.12);color:var(--text-muted);font-weight:700;padding:3px 9px;border-radius:99px;"><span style="width:6px;height:6px;border-radius:50%;background:var(--text-muted);display:inline-block;"></span>Not available</span>';
  var avHtml = u.profilePhoto
    ? '<img src="' + escU(u.profilePhoto) + '" style="width:58px;height:58px;border-radius:50%;object-fit:cover;flex-shrink:0;border:2px solid #fff;box-shadow:0 4px 14px rgba(10,10,15,.18);" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\';"/>'
    : '';
  var iniHtml = '<div style="width:58px;height:58px;border-radius:50%;background:linear-gradient(135deg,#BFFF00,#9A5FF0);color:#fff;display:' + (u.profilePhoto ? 'none' : 'flex') + ';align-items:center;justify-content:center;font-size:22px;font-weight:700;flex-shrink:0;">' + ini + '</div>';
  var div = document.createElement('div');
  div.className = 'upf-mo';
  div.innerHTML = '<div class="upf-md">' +
    '<button class="upf-mc" onclick="this.closest(\'.upf-mo\').remove();document.body.style.overflow=\'\';">&times;</button>' +
    '<div style="display:flex;align-items:flex-start;gap:14px;margin-bottom:16px;">' + avHtml + iniHtml +
      '<div style="flex:1;min-width:0;">' +
        '<div style="font-weight:700;font-size:1.08rem;line-height:1.25;color:var(--ink);">' + escU(u.firstName || '') + ' ' + escU(u.lastName || '') + banBadge(u) + '</div>' +
        '<div style="font-size:.62rem;color:var(--text-muted);letter-spacing:.03em;margin-top:2px;">' + escU((u.ggId || '')) + '</div>' +
        (u.tagline ? '<div style="font-size:.8rem;color:var(--text-secondary);margin-top:3px;">' + escU(u.tagline) + '</div>' : '') +
        ((u.city || u.country) ? '<div style="font-size:.74rem;color:var(--text-muted);margin-top:4px;">' + escU([u.city, u.country].filter(Boolean).join(', ')) + '</div>' : '') +
        '<div style="display:flex;gap:7px;margin-top:8px;flex-wrap:wrap;align-items:center;">' +
          '<span style="font-size:.74rem;font-weight:700;color:var(--pulse-lime);"> ' + escU(u.reputationScore || 0) + ' Rep</span>' +
          (u.planBadge ? planBadge(u.planBadge) : '') +
          (u.hourlyRate ? '<span style="font-size:.74rem;font-weight:600;color:var(--ink);">₹' + Number(u.hourlyRate).toLocaleString('en-IN') + '/hr</span>' : '') +
          (u.emailVerified ? '<span style="font-size:.68rem;color:var(--success);font-weight:600;"> Email Verified</span>' : '') +
          kycBadge(u.kycVerified) +
          (memberSince ? '<span style="font-size:.68rem;color:var(--text-muted);">Member since ' + memberSince + '</span>' : '') +
        '</div>' +
        '<div style="margin-top:8px;">' + availBadge + '</div>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:10px 14px;margin-bottom:16px;">' +
      '<div style="flex:1;min-width:80px;"><div style="font-size:.6rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted);">Rating</div><div style="font-weight:700;font-size:.92rem;color:var(--ink);">' + starDisplay + ' ' + (ratingAvg ? Number(ratingAvg).toFixed(1) : 'New') + '</div></div>' +
      '<div style="flex:1;min-width:80px;"><div style="font-size:.6rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted);">Reviews</div><div style="font-weight:700;font-size:.92rem;color:var(--ink);">' + reviewCount + '</div></div>' +
      '<div style="flex:1;min-width:80px;"><div style="font-size:.6rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted);">Rep</div><div style="font-weight:700;font-size:.92rem;color:var(--ink);">' + Number(u.reputationScore || 0) + '</div></div>' +
    '</div>' +
    '<div style="margin-bottom:16px;"><div style="font-size:.62rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:6px;">About</div>' +
      (u.bio ? '<div style="font-size:.8rem;color:var(--text-secondary);line-height:1.65;background:var(--surface-2);padding:10px 13px;border-radius:12px;">' + escU(u.bio) + '</div>' : '<div style="font-size:.75rem;color:var(--text-muted);font-style:italic;">No bio added yet.</div>') +
    '</div>' +
    gigsHtml +
    (reviewCount > 0 ? '<div style="background:var(--surface);padding:14px 16px;border:1px solid var(--border);border-radius:14px;margin-bottom:16px;">' +
      '<div style="font-size:.62rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:6px;">Ratings &amp; Reviews</div>' +
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:' + (reviewsHtml ? '6px' : '0') + ';">' + starDisplay + '<span style="font-weight:700;font-size:.88rem;color:var(--ink);">' + Number(ratingAvg).toFixed(1) + '</span><span style="font-size:.74rem;color:var(--text-muted);">(' + reviewCount + ' review' + (reviewCount !== 1 ? 's' : '') + ')</span></div>' +
      (reviewsHtml ? '<div style="max-height:190px;overflow-y:auto;">' + reviewsHtml + '</div>' : '') +
    '</div>' : '') +
    '<div style="margin-bottom:16px;"><div style="font-size:.62rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:6px;">Skills Offered</div><div style="display:flex;flex-wrap:wrap;gap:5px;">' + skillsHtml + '</div></div>' +
    '<div style="margin-bottom:16px;"><div style="font-size:.62rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:6px;">Skills Needed</div><div style="display:flex;flex-wrap:wrap;gap:5px;">' + skillsNeededHtml + '</div></div>' +
    '<div style="margin-bottom:16px;"><div style="font-size:.62rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:6px;">Languages</div><div style="display:flex;flex-wrap:wrap;gap:5px;">' + langHtml + '</div></div>' +
    '<div style="margin-bottom:4px;"><div style="font-size:.62rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:6px;">Portfolio / Work Samples</div>' + portfolioHtml + '</div>' +
    (socialHtml ? '<div style="margin-top:10px;"><div style="font-size:.62rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted);margin-bottom:6px;">Social Links</div>' + socialHtml + '</div>' : '') +
  '</div>';
  div.addEventListener('click', function(e) { if (e.target === div) { div.remove(); document.body.style.overflow = ''; } });
  div.addEventListener('keydown', function(e) { if (e.key === 'Escape') { div.remove(); document.body.style.overflow = ''; } });
  document.body.appendChild(div);
  requestAnimationFrame(function() { div.classList.add('open'); });
  if (document.body.style.overflow !== 'hidden') document.body.style.overflow = 'hidden';
};

