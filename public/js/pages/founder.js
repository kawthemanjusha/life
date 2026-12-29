import { t } from '../i18n/translations.js';
import { api } from '../services/api.js';
import { esc, icons, formatTime, showToast } from '../components/ui.js';

export function renderFounder(ctx) {
  const el = document.createElement('div');

  if (!ctx.user || ctx.user.role !== 'FOUNDER') {
    el.innerHTML = `
      <div class="container" style="padding: 64px 20px;">
        <div class="card" style="max-width:520px; margin:0 auto; text-align:center; padding:36px;">
          <div class="feature-icon" style="margin:0 auto 14px;">${icons('lock', 22)}</div>
          <h1>Founder Access Only</h1>
          <p style="margin-top:10px; color:var(--ink-secondary); font-size:0.93rem;">
            Login audit trails, IP/location records, and full user account details are strictly restricted to the LIFORA Founder account.
          </p>
          <a href="/auth" data-nav class="btn btn-primary" style="margin-top:20px;">Sign in as Founder</a>
        </div>
      </div>
    `;
    return el;
  }

  let activeTab = 'overview';

  el.innerHTML = `
    <div class="page-header">
      <div class="container page-header-row">
        <div>
          <span class="tag tag-teal" style="margin-bottom:8px;">${icons('shield', 13)} Founder-Only RBAC Verified</span>
          <h1 class="page-title">${t('founderTitle')}</h1>
          <p class="page-subtitle">${t('founderSub')}</p>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <a href="/api/founder/export/logins.csv" class="btn btn-secondary btn-sm">${icons('download', 15)} Export Logins CSV</a>
          <button type="button" id="btn-founder-refresh" class="btn btn-teal btn-sm">Refresh Live Data</button>
        </div>
      </div>
    </div>

    <div class="container">
      <div class="tabs" id="founder-tabs">
        <button class="tab-btn teal active" data-tab="overview">Overview</button>
        <button class="tab-btn teal" data-tab="logins">Login Audit (Who / When / Where)</button>
        <button class="tab-btn teal" data-tab="users">All Users &amp; Private Details</button>
        <button class="tab-btn teal" data-tab="activity">Activity Logs</button>
      </div>
      <div id="founder-body"><div class="empty-state">Loading Founder telemetry…</div></div>
    </div>
  `;

  const body = el.querySelector('#founder-body');

  async function renderTab() {
    body.innerHTML = `<div class="empty-state">Loading…</div>`;
    try {
      if (activeTab === 'overview') {
        const d = await api('/api/founder/overview');
        const maxBg = Math.max(1, ...d.bloodSupply.map((b) => b.count));
        const maxCity = Math.max(1, ...d.cityStats.map((c) => c.count));
        body.innerHTML = `
          <div class="grid-4" style="margin-bottom:22px;">
            <div class="card kpi-card">
              <div class="kpi-label">Registered Users</div>
              <div class="kpi-value">${d.totals.totalUsers}</div>
              <div class="kpi-sub">${d.totals.activeDonors} available donors</div>
            </div>
            <div class="card kpi-card">
              <div class="kpi-label">Logins (Last 24h)</div>
              <div class="kpi-value">${d.totals.totalLogins24h}</div>
              <div class="kpi-sub" style="color:${d.totals.failedLogins24h ? 'var(--crimson)' : 'var(--teal)'};">${d.totals.failedLogins24h} failed attempt(s)</div>
            </div>
            <div class="card kpi-card">
              <div class="kpi-label">Blood Requests</div>
              <div class="kpi-value">${d.totals.openRequests}</div>
              <div class="kpi-sub">${d.totals.fulfilledRequests} fulfilled</div>
            </div>
            <div class="card kpi-card">
              <div class="kpi-label">Transport / Pulse</div>
              <div class="kpi-value">${d.totals.activeDispatches}</div>
              <div class="kpi-sub">${d.totals.totalPulseChecks} PPG checks saved</div>
            </div>
          </div>

          <div class="grid-2" style="margin-bottom:22px;">
            <div class="card">
              <h2 style="font-size:1.1rem; margin-bottom:14px;">Blood Group Supply Distribution</h2>
              <div class="bar-chart">
                ${d.bloodSupply.map((b) => `
                  <div class="bar-row">
                    <span class="mono" style="font-weight:700;">${esc(b.blood_group)}</span>
                    <div class="bar-track"><div class="bar-fill" style="width:${Math.round((b.count / maxBg) * 100)}%;"></div></div>
                    <span class="mono" style="text-align:right; color:var(--ink-muted);">${b.available}/${b.count}</span>
                  </div>
                `).join('')}
              </div>
            </div>
            <div class="card">
              <h2 style="font-size:1.1rem; margin-bottom:14px;">Donors by City</h2>
              <div class="bar-chart">
                ${d.cityStats.map((c) => `
                  <div class="bar-row" style="grid-template-columns: 92px 1fr 36px;">
                    <span style="font-weight:600;">${esc(c.city)}</span>
                    <div class="bar-track"><div class="bar-fill teal" style="width:${Math.round((c.count / maxCity) * 100)}%;"></div></div>
                    <span class="mono" style="text-align:right; color:var(--ink-muted);">${c.count}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="card">
            <h2 style="font-size:1.1rem; margin-bottom:12px;">Most Recent Logins (Who · When · Where)</h2>
            <div class="table-wrap" style="border:none;">
              <table class="data-table">
                <thead>
                  <tr><th>User</th><th>Status</th><th>When</th><th>Where (Location &amp; IP)</th><th>Device</th></tr>
                </thead>
                <tbody>
                  ${d.recentLogins.map((l) => `
                    <tr>
                      <td>
                        <div style="font-weight:600;">${esc(l.full_name || l.username_attempted)}</div>
                        <div class="mono" style="font-size:0.78rem; color:var(--ink-muted);">@${esc(l.username_attempted)} ${l.email ? '· ' + esc(l.email) : ''}</div>
                      </td>
                      <td><span class="tag ${l.success ? 'tag-teal' : 'tag-crimson'}">${l.success ? 'SUCCESS' : 'FAILED'}</span></td>
                      <td style="font-size:0.82rem;">${formatTime(l.login_at)}</td>
                      <td>
                        <div style="font-size:0.83rem;">${esc(l.reported_location || l.geo_city || 'Unknown')}</div>
                        <div class="mono" style="font-size:0.76rem; color:var(--ink-muted);">${esc(l.ip_address)}</div>
                      </td>
                      <td style="font-size:0.8rem; color:var(--ink-secondary);">${esc(l.device)} · ${esc(l.browser)} / ${esc(l.os)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (activeTab === 'logins') {
        const d = await api('/api/founder/logins');
        body.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:14px; flex-wrap:wrap;">
            <p style="font-size:0.88rem; color:var(--ink-secondary);">Showing <strong>${d.logins.length}</strong> recorded authentication events (UTC converted to your local timezone).</p>
            <input id="login-search" class="input" style="max-width:260px;" placeholder="Filter username, IP, location…" />
          </div>
          <div class="table-wrap">
            <table class="data-table" id="logins-table">
              <thead>
                <tr>
                  <th>Who (User / Email)</th>
                  <th>When</th>
                  <th>Where (Location)</th>
                  <th>IP Address</th>
                  <th>Device / Browser</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                ${d.logins.map((l) => `
                  <tr data-search="${esc((l.username_attempted + ' ' + (l.full_name || '') + ' ' + l.ip_address + ' ' + (l.reported_location || '')).toLowerCase())}">
                    <td>
                      <div style="font-weight:600;">${esc(l.full_name || 'Unknown')}</div>
                      <div class="mono" style="font-size:0.77rem; color:var(--ink-muted);">@${esc(l.username_attempted)}</div>
                      ${l.email ? `<div style="font-size:0.76rem; color:var(--ink-secondary);">${esc(l.email)}</div>` : ''}
                    </td>
                    <td class="mono" style="font-size:0.8rem;">${formatTime(l.login_at)}</td>
                    <td style="font-size:0.84rem;">
                      <div>${esc(l.reported_location || 'Unreported')}</div>
                      <div style="font-size:0.75rem; color:var(--ink-muted);">${esc([l.geo_city, l.geo_region, l.geo_country].filter(Boolean).join(', '))}</div>
                    </td>
                    <td class="mono" style="font-size:0.8rem;">${esc(l.ip_address)}</td>
                    <td style="font-size:0.8rem; color:var(--ink-secondary);">${esc(l.device)}<br/>${esc(l.browser)} · ${esc(l.os)}</td>
                    <td>
                      <span class="tag ${l.success ? 'tag-teal' : 'tag-crimson'}">${l.success ? 'OK' : 'FAILED'}</span>
                      ${l.failure_reason ? `<div style="font-size:0.72rem; color:var(--danger); margin-top:3px;">${esc(l.failure_reason)}</div>` : ''}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        body.querySelector('#login-search').addEventListener('input', (e) => {
          const q = e.target.value.trim().toLowerCase();
          body.querySelectorAll('#logins-table tbody tr').forEach((tr) => {
            tr.style.display = !q || tr.dataset.search.includes(q) ? '' : 'none';
          });
        });
      } else if (activeTab === 'users') {
        const d = await api('/api/founder/users');
        body.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Full Name &amp; Username</th>
                  <th>Private Email</th>
                  <th>Blood / City</th>
                  <th>Last Login &amp; IP</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${d.users.map((u) => `
                  <tr>
                    <td>
                      <div style="font-weight:700;">${esc(u.full_name)} ${u.role === 'FOUNDER' ? '<span class="tag tag-teal">FOUNDER</span>' : ''}</div>
                      <div class="mono" style="font-size:0.78rem; color:var(--ink-muted);">@${esc(u.username)}</div>
                    </td>
                    <td style="font-size:0.83rem;">${esc(u.email)}</td>
                    <td>
                      <span class="blood-badge">${esc(u.blood_group)}</span>
                      <div style="font-size:0.78rem; color:var(--ink-secondary); margin-top:3px;">${esc(u.area)}, ${esc(u.city)}</div>
                    </td>
                    <td style="font-size:0.8rem;">
                      <div>${formatTime(u.last_login_at)}</div>
                      <div class="mono" style="font-size:0.75rem; color:var(--ink-muted);">${esc(u.last_login_ip || '—')} · ${esc(u.last_login_location || '—')}</div>
                    </td>
                    <td><span class="tag ${u.status === 'ACTIVE' ? 'tag-teal' : 'tag-crimson'}">${esc(u.status)}</span></td>
                    <td>
                      ${u.role !== 'FOUNDER' ? `
                        <button class="btn btn-secondary btn-sm user-toggle-btn" data-id="${u.id}" data-next="${u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'}">
                          ${u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                        </button>
                      ` : '—'}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        body.querySelectorAll('.user-toggle-btn').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await api(`/api/founder/users/${btn.dataset.id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: btn.dataset.next })
              });
              showToast(`User status updated to ${btn.dataset.next}`, 'success');
              renderTab();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      } else if (activeTab === 'activity') {
        const d = await api('/api/founder/activity');
        body.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>Time</th><th>Category</th><th>User</th><th>Activity Summary</th><th>IP / Location</th></tr>
              </thead>
              <tbody>
                ${d.logs.map((a) => `
                  <tr>
                    <td class="mono" style="font-size:0.79rem; white-space:nowrap;">${formatTime(a.created_at)}</td>
                    <td><span class="tag ${a.category === 'SECURITY' ? 'tag-crimson' : a.category === 'REQUEST' ? 'tag-amber' : 'tag-slate'}">${esc(a.category)}</span></td>
                    <td class="mono" style="font-size:0.82rem;">@${esc(a.username || 'system')}</td>
                    <td style="font-size:0.85rem;">${esc(a.summary)}</td>
                    <td style="font-size:0.78rem; color:var(--ink-muted);"><span class="mono">${esc(a.ip_address || '—')}</span><br/>${esc(a.location_label || '')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
    } catch (err) {
      body.innerHTML = `<div class="notice notice-crimson">${icons('alert', 18)}<div>${esc(err.message)}</div></div>`;
    }
  }

  el.querySelectorAll('#founder-tabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('#founder-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      renderTab();
    });
  });

  el.querySelector('#btn-founder-refresh').addEventListener('click', renderTab);

  renderTab();
  return el;
}
