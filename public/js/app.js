import { t, getLang, setLang, LANG_OPTIONS } from './i18n/translations.js';
import { api, clearToken } from './services/api.js';
import { playWelcomeGreeting } from './services/voice.js';
import { esc, icons, formatTime, showToast, openModal, closeModal } from './components/ui.js';

import { renderHome } from './pages/home.js';
import { renderDonors } from './pages/donors.js';
import { renderEmergency } from './pages/emergency.js';
import { renderAmbulance } from './pages/ambulance.js';
import { renderDonorCare } from './pages/donorCare.js';
import { renderPulseCheck } from './pages/pulseCheck.js';
import { renderFounder } from './pages/founder.js';
import { renderAuth } from './pages/auth.js';

const ROUTES = {
  '/': { render: renderHome, title: 'LIFORA — Community Blood Donor Registry & Emergency Request System', desc: 'Find eligible local blood donors privately, broadcast emergency requests, dispatch cold-chain ambulances, explore donor care, and check pulse estimates.' },
  '/donors': { render: renderDonors, title: 'Find Blood Donors — LIFORA', desc: 'Privacy-first local blood donor directory showing only username, blood group, and location.' },
  '/emergency': { render: renderEmergency, title: 'Emergency Blood Requests — LIFORA', desc: 'Broadcast urgent blood requests and notify compatible eligible donors by blood group and location.' },
  '/ambulance': { render: renderAmbulance, title: 'Ambulance & Blood Transport — LIFORA', desc: 'Request verified ALS/BLS ambulances and cold-chain blood transport agents.' },
  '/donor-care': { render: renderDonorCare, title: 'Donor Care & Hemoglobin Guidelines — LIFORA', desc: 'Post-donation nutrition, minimum hemoglobin level (12.5 g/dL), age-group hemoglobin standards, and blood donation safety guidelines.' },
  '/pulse-check': { render: renderPulseCheck, title: 'Smart Pulse Check (PPG) — LIFORA', desc: 'Camera and flashlight PPG heart rate estimate dashboard with wellness guidance. Estimate only.' },
  '/founder': { render: renderFounder, title: 'Founder Audit Console — LIFORA', desc: 'Restricted Founder-only audit dashboard.' },
  '/auth': { render: renderAuth, title: 'Sign In or Join — LIFORA', desc: 'Access LIFORA community blood donor registry.' }
};

const appState = {
  user: null,
  meta: null,
  unreadCount: 0,
  currentCleanup: null
};

// ---------------- Opening Rotating Logo Splash ----------------
function initSplash() {
  const splash = document.getElementById('lifora-splash');
  const skipBtn = document.getElementById('splash-skip-btn');
  if (!splash) return;
  const dismiss = () => splash.classList.add('hidden');
  skipBtn?.addEventListener('click', dismiss);
  setTimeout(dismiss, 2350);
}

// ---------------- Dynamic SEO Meta Updates ----------------
function updateSeo(pathname) {
  const route = ROUTES[pathname] || ROUTES['/'];
  document.title = route.title;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', route.desc);
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', route.title);
}

// ---------------- Header, Footer & Mobile Nav ----------------
function renderChrome() {
  const path = window.location.pathname;
  const header = document.getElementById('site-header');
  const footer = document.getElementById('site-footer');
  const mobileNav = document.getElementById('mobile-nav');

  const navItems = [
    { href: '/', label: t('navHome') },
    { href: '/donors', label: t('navDonors') },
    { href: '/emergency', label: t('navEmergency') },
    { href: '/ambulance', label: t('navAmbulance') },
    { href: '/donor-care', label: t('navCare') },
    { href: '/pulse-check', label: t('navPulse') }
  ];
  if (appState.user?.role === 'FOUNDER') {
    navItems.push({ href: '/founder', label: t('navFounder'), founder: true });
  }

  header.innerHTML = `
    <div class="header-inner">
      <a href="/" data-nav class="brand-link" aria-label="LIFORA Home">
        <span class="brand-mark-wrap">
          <img src="/assets/lifora-mark.svg" alt="" class="brand-mark-orbit" />
        </span>
        <span class="brand-text">
          <span class="brand-name">LIFORA</span>
          <span class="brand-sub">${t('brandSub')}</span>
        </span>
      </a>

      <nav class="desktop-nav" aria-label="Primary navigation">
        ${navItems.map((n) => `
          <a href="${n.href}" data-nav class="nav-item ${path === n.href ? 'active' : ''} ${n.founder ? 'founder-link' : ''}">
            ${n.founder ? icons('shield', 14) : ''}${esc(n.label)}
          </a>
        `).join('')}
      </nav>

      <div class="header-actions">
        <label class="sr-only" for="lang-switcher">Language</label>
        <select id="lang-switcher" class="lang-select" aria-label="Select language">
          ${LANG_OPTIONS.map((l) => `<option value="${l.code}" ${getLang() === l.code ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}
        </select>

        ${appState.user ? `
          <button type="button" id="btn-voice-replay" class="icon-btn" title="${esc(t('replayVoice'))}" aria-label="${esc(t('replayVoice'))}">
            ${icons('volume', 17)}
          </button>
          <button type="button" id="btn-notifs" class="icon-btn" title="Notifications" aria-label="Notifications">
            ${icons('bell', 17)}
            ${appState.unreadCount > 0 ? `<span class="notif-badge">${appState.unreadCount}</span>` : ''}
          </button>
          <button type="button" id="btn-account" class="user-pill" aria-label="Account menu">
            <span class="user-avatar ${appState.user.role === 'FOUNDER' ? 'founder' : ''}">${esc(appState.user.blood_group)}</span>
            <span class="user-handle-text">@${esc(appState.user.username)}</span>
          </button>
        ` : `
          <a href="/auth" data-nav class="btn btn-primary btn-sm">${t('login')}</a>
        `}
      </div>
    </div>
  `;

  header.querySelector('#lang-switcher').addEventListener('change', (e) => {
    setLang(e.target.value);
    renderChrome();
    renderRoute(window.location.pathname, false);
  });

  if (appState.user) {
    header.querySelector('#btn-voice-replay')?.addEventListener('click', () => {
      const phrase = 'Welcome to LIFORA – Every Drop Matters!';
      playWelcomeGreeting(phrase);
      showToast(`🔊 ${phrase}`, 'greeting', 5000);
    });
    header.querySelector('#btn-notifs')?.addEventListener('click', openNotificationsModal);
    header.querySelector('#btn-account')?.addEventListener('click', openAccountModal);
  }

  footer.innerHTML = `
    <div class="container">
      <div class="footer-grid">
        <div>
          <div style="display:flex; align-items:center; gap:9px;">
            <img src="/assets/lifora-mark.svg" alt="" style="width:30px; height:30px;" />
            <strong style="font-family:var(--font-display); font-size:1.1rem; letter-spacing:0.08em;">LIFORA</strong>
          </div>
          <p style="margin-top:10px; max-width:290px;">Community Blood Donor Registry and Emergency Request System. Every Drop Matters.</p>
        </div>
        <div>
          <strong style="color:var(--ink);">Network</strong>
          <div class="footer-links">
            <a href="/donors" data-nav>${t('navDonors')}</a>
            <a href="/emergency" data-nav>${t('navEmergency')}</a>
            <a href="/ambulance" data-nav>${t('navAmbulance')}</a>
          </div>
        </div>
        <div>
          <strong style="color:var(--ink);">Health &amp; Wellness</strong>
          <div class="footer-links">
            <a href="/donor-care" data-nav>${t('navCare')}</a>
            <a href="/pulse-check" data-nav>${t('navPulse')}</a>
          </div>
        </div>
        <div>
          <strong style="color:var(--ink);">Discovery &amp; Safety</strong>
          <div class="footer-links">
            <a href="/sitemap.xml" target="_blank" rel="noopener">Sitemap (SEO)</a>
            <a href="/robots.txt" target="_blank" rel="noopener">Robots.txt</a>
            <span>Emergency: <strong class="mono">108 · 112</strong></span>
          </div>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© 2026 LIFORA Community Blood Network. Every Drop Matters.</span>
        <span>Pulse Check readings are estimates only and cannot determine donation eligibility.</span>
      </div>
    </div>
  `;

  mobileNav.innerHTML = [
    { href: '/', label: t('navHome'), ic: 'home' },
    { href: '/donors', label: t('navDonors'), ic: 'drop' },
    { href: '/emergency', label: t('navEmergency'), ic: 'alert' },
    { href: '/ambulance', label: t('navAmbulance'), ic: 'ambulance' },
    { href: '/donor-care', label: t('navCare'), ic: 'check' },
    { href: '/pulse-check', label: t('navPulse'), ic: 'heartPulse' }
  ].map((m) => `
    <a href="${m.href}" data-nav class="mobile-nav-btn ${path === m.href ? 'active' : ''}">
      ${icons(m.ic, 18)}
      <span>${esc(m.label)}</span>
    </a>
  `).join('');
}

async function openNotificationsModal() {
  const body = openModal('Notifications', `<p style="color:var(--ink-muted);">Loading notifications…</p>`);
  try {
    const { notifications } = await api('/api/notifications');
    if (!notifications.length) {
      body.innerHTML = `<div class="empty-state">No notifications yet.</div>`;
      return;
    }
    body.innerHTML = `
      <div style="display:flex; justify-content:flex-end; margin-bottom:10px;">
        <button type="button" id="mark-all-read" class="btn btn-ghost btn-sm">Mark all read</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px;">
        ${notifications.map((n) => `
          <div style="padding:12px 14px; border-radius:var(--radius-sm); border:1px solid ${n.is_read ? 'var(--border)' : 'var(--crimson-border)'}; background:${n.is_read ? 'var(--surface)' : 'var(--crimson-soft)'};">
            <div style="display:flex; justify-content:space-between; gap:8px;">
              <strong style="font-size:0.9rem;">${esc(n.title)}</strong>
              <span style="font-size:0.74rem; color:var(--ink-muted); white-space:nowrap;">${formatTime(n.created_at)}</span>
            </div>
            <p style="margin-top:4px; font-size:0.84rem; color:var(--ink-secondary);">${esc(n.message)}</p>
          </div>
        `).join('')}
      </div>
    `;
    body.querySelector('#mark-all-read').addEventListener('click', async () => {
      await api('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
      appState.unreadCount = 0;
      renderChrome();
      closeModal();
    });
  } catch (err) {
    body.innerHTML = `<div class="notice notice-crimson">${esc(err.message)}</div>`;
  }
}

function openAccountModal() {
  const u = appState.user;
  const cities = appState.meta?.cities || [];
  const body = openModal(`Account · @${u.username}`, `
    <div style="margin-bottom:16px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
      <div>
        <div style="font-weight:700; font-size:1rem;">${esc(u.full_name)}</div>
        <div style="font-size:0.82rem; color:var(--ink-muted);">${esc(u.email)}</div>
      </div>
      <span class="tag ${u.role === 'FOUNDER' ? 'tag-teal' : 'tag-slate'}">${esc(u.role)}</span>
    </div>
    <form id="profile-form" class="form-grid" style="margin-bottom:16px;">
      <div class="form-field">
        <label class="form-label">City</label>
        <select name="city" class="select">
          ${cities.map((c) => `<option value="${esc(c.name)}" ${c.name === u.city ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-field">
        <label class="form-label">Area</label>
        <input name="area" class="input" value="${esc(u.area)}" required />
      </div>
      <div class="form-field full" style="flex-direction:row; align-items:center; gap:10px;">
        <input id="prof-avail" type="checkbox" name="is_available" ${u.is_available ? 'checked' : ''} style="width:18px; height:18px; accent-color:var(--teal);" />
        <label for="prof-avail" style="font-size:0.88rem; font-weight:500;">Available to receive blood donation requests</label>
      </div>
      <div class="form-field full">
        <button type="submit" class="btn btn-teal btn-block">Save Preferences</button>
      </div>
    </form>
    <div style="display:flex; gap:10px; flex-wrap:wrap;">
      ${u.role === 'FOUNDER' ? `<a href="/founder" data-nav id="go-founder" class="btn btn-secondary" style="flex:1;">Open Founder Console</a>` : ''}
      <button type="button" id="btn-logout" class="btn btn-primary" style="flex:1;">${t('logout')}</button>
    </div>
  `);

  body.querySelector('#go-founder')?.addEventListener('click', closeModal);
  body.querySelector('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          city: fd.get('city'),
          area: fd.get('area'),
          is_available: fd.get('is_available') === 'on'
        })
      });
      appState.user = res.user;
      closeModal();
      showToast('Donor profile updated.', 'success');
      renderChrome();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  body.querySelector('#btn-logout').addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearToken();
    appState.user = null;
    appState.unreadCount = 0;
    closeModal();
    showToast('Logged out safely.');
    renderChrome();
    navigate('/');
  });
}

// ---------------- Notifications Refresh ----------------
async function refreshNotifications() {
  if (!appState.user) return;
  try {
    const { unread } = await api('/api/notifications');
    appState.unreadCount = unread;
    const btn = document.getElementById('btn-notifs');
    if (btn) {
      let badge = btn.querySelector('.notif-badge');
      if (unread > 0) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'notif-badge';
          btn.appendChild(badge);
        }
        badge.textContent = unread;
      } else if (badge) {
        badge.remove();
      }
    }
  } catch {
    // ignore
  }
}

// ---------------- Router ----------------
function renderRoute(pathname, scrollTop = true) {
  if (typeof appState.currentCleanup === 'function') {
    appState.currentCleanup();
    appState.currentCleanup = null;
  }
  const route = ROUTES[pathname] || ROUTES['/'];
  updateSeo(pathname);
  const main = document.getElementById('main-content');
  const viewCtx = {
    user: appState.user,
    meta: appState.meta,
    navigate,
    refreshNotifications,
    setUser: (u) => {
      appState.user = u;
      refreshNotifications();
      renderChrome();
    }
  };
  const view = route.render(viewCtx);
  main.innerHTML = '';
  main.appendChild(view);
  if (typeof view._cleanup === 'function') {
    appState.currentCleanup = view._cleanup;
  }
  renderChrome();
  if (scrollTop) window.scrollTo({ top: 0, behavior: 'instant' });
}

function navigate(url) {
  const target = new URL(url, window.location.origin);
  const full = target.pathname + target.search;
  if (window.location.pathname + window.location.search !== full) {
    window.history.pushState({}, '', full);
  }
  renderRoute(target.pathname, true);
}

// Delegated link navigation
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[data-nav]');
  if (!link) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  navigate(link.getAttribute('href'));
});

window.addEventListener('popstate', () => {
  renderRoute(window.location.pathname, false);
});

// ---------------- Boot ----------------
async function boot() {
  initSplash();
  document.documentElement.lang = getLang();

  try {
    const [metaRes, meRes] = await Promise.all([
      api('/api/meta/config'),
      api('/api/auth/me')
    ]);
    appState.meta = metaRes;
    appState.user = meRes.user;
  } catch {
    // Render gracefully even if network hiccups
  }

  renderRoute(window.location.pathname, false);
  if (appState.user) refreshNotifications();
  setInterval(() => {
    if (appState.user) refreshNotifications();
  }, 30000);
}

boot();
