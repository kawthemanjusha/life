import { t } from '../i18n/translations.js';
import { icons } from '../components/ui.js';

export function renderHome(ctx) {
  const stats = ctx.meta?.stats || { totalDonors: 12, availableDonors: 11, activeAmbulances: 7, citiesCovered: 8 };
  const bloodGroups = ctx.meta?.bloodGroups || ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  const compatible = ctx.meta?.compatibleDonors || {};

  const el = document.createElement('div');
  el.innerHTML = `
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <h1 class="hero-title">${t('heroTitle')}</h1>
          <p class="hero-lead">${t('heroLead')}</p>
          <div class="hero-actions">
            <a href="/donors" data-nav class="btn btn-primary btn-lg">${icons('drop', 18)} ${t('ctaFindDonors')}</a>
            <a href="/emergency" data-nav class="btn btn-secondary btn-lg">${icons('alert', 18)} ${t('ctaEmergency')}</a>
          </div>
          <div class="hero-metrics">
            <div>
              <div class="metric-val">${stats.availableDonors}+</div>
              <div class="metric-lbl">${t('metricDonors')}</div>
            </div>
            <div>
              <div class="metric-val">${stats.activeAmbulances}</div>
              <div class="metric-lbl">${t('metricAmbulance')}</div>
            </div>
            <div>
              <div class="metric-val">${stats.citiesCovered}</div>
              <div class="metric-lbl">${t('metricCities')}</div>
            </div>
          </div>
        </div>
        <div class="hero-media">
          <div class="hero-photo-frame">
            <img src="/assets/hero-community.jpg" alt="Smiling blood donor relaxing in a bright modern LIFORA community donation clinic" />
          </div>
          <div class="hero-caption-bar">
            <div>
              <div class="caption-strong">LIFORA · ${t('brandSub')}</div>
              <div class="caption-muted">Privacy-first local donor registry &amp; emergency alerts</div>
            </div>
            <span class="tag tag-teal">${icons('shield', 13)} Verified Network</span>
          </div>
        </div>
      </div>
    </section>

    <div class="emergency-bar">
      <div class="container emergency-bar-inner">
        <div class="emergency-bar-text">
          <strong>${t('emergencyStrip')}</strong>
          <span class="helpline-num">108 · 112</span> (${t('callHelpline')})
        </div>
        <a href="/ambulance" data-nav class="btn btn-primary btn-sm">${icons('ambulance', 16)} ${t('dispatchBtn')}</a>
      </div>
    </div>

    <section class="section">
      <div class="container">
        <div class="section-head">
          <div>
            <h2 class="section-title">${t('featuresTitle')}</h2>
            <p class="section-sub">${t('featuresSub')}</p>
          </div>
        </div>
        <div class="grid-3">
          <a href="/donors" data-nav class="card card-hover">
            <div class="feature-icon">${icons('shield', 20)}</div>
            <h3 class="feature-item-title">${t('feat1Title')}</h3>
            <p class="feature-item-desc">${t('feat1Desc')}</p>
          </a>
          <a href="/emergency" data-nav class="card card-hover">
            <div class="feature-icon">${icons('bell', 20)}</div>
            <h3 class="feature-item-title">${t('feat2Title')}</h3>
            <p class="feature-item-desc">${t('feat2Desc')}</p>
          </a>
          <a href="/ambulance" data-nav class="card card-hover">
            <div class="feature-icon amber">${icons('ambulance', 20)}</div>
            <h3 class="feature-item-title">${t('feat3Title')}</h3>
            <p class="feature-item-desc">${t('feat3Desc')}</p>
          </a>
          <a href="/donor-care" data-nav class="card card-hover">
            <div class="feature-icon teal">${icons('check', 20)}</div>
            <h3 class="feature-item-title">${t('feat4Title')}</h3>
            <p class="feature-item-desc">${t('feat4Desc')}</p>
          </a>
          <a href="/pulse-check" data-nav class="card card-hover">
            <div class="feature-icon">${icons('heartPulse', 20)}</div>
            <h3 class="feature-item-title">${t('feat5Title')}</h3>
            <p class="feature-item-desc">${t('feat5Desc')}</p>
          </a>
          <a href="${ctx.user?.role === 'FOUNDER' ? '/founder' : '/auth'}" data-nav class="card card-hover">
            <div class="feature-icon teal">${icons('lock', 20)}</div>
            <h3 class="feature-item-title">${t('feat6Title')}</h3>
            <p class="feature-item-desc">${t('feat6Desc')}</p>
          </a>
        </div>
      </div>
    </section>

    <section class="section" style="padding-top: 0;">
      <div class="container">
        <div class="card" style="padding: 28px;">
          <div class="section-head" style="margin-bottom: 18px;">
            <div>
              <h2 class="section-title" style="font-size: 1.35rem;">Quick Blood Group Compatibility Checker</h2>
              <p class="section-sub">Select a patient blood group to see which donors are safely compatible for whole blood matching.</p>
            </div>
          </div>
          <div class="blood-chip-row" id="home-compat-chips">
            ${bloodGroups.map((bg) => `<button type="button" class="blood-chip ${bg === 'O+' ? 'active' : ''}" data-bg="${bg}">${bg}</button>`).join('')}
          </div>
          <div id="home-compat-result" style="margin-top: 18px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px;"></div>
        </div>
      </div>
    </section>
  `;

  const resultEl = el.querySelector('#home-compat-result');
  const updateCompat = (bg) => {
    const list = compatible[bg] || [bg];
    resultEl.innerHTML = `
      <span style="font-size: 0.9rem; color: var(--ink-secondary);">Recipient <strong class="mono">${bg}</strong> can receive from:</span>
      ${list.map((g) => `<span class="blood-badge">${g}</span>`).join('')}
      <a href="/donors?blood_group=${encodeURIComponent(bg)}&match=compatible" data-nav class="btn btn-teal btn-sm" style="margin-left: auto;">View Compatible Donors →</a>
    `;
  };
  updateCompat('O+');

  el.querySelectorAll('#home-compat-chips .blood-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('#home-compat-chips .blood-chip').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateCompat(btn.dataset.bg);
    });
  });

  return el;
}
