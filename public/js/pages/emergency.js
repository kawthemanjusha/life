import { t } from '../i18n/translations.js';
import { api } from '../services/api.js';
import { esc, icons, formatTime, showToast, openModal, closeModal } from '../components/ui.js';

export function renderEmergency(ctx) {
  const bloodGroups = ctx.meta?.bloodGroups || ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  const cities = ctx.meta?.cities || [];
  let statusFilter = '';

  const el = document.createElement('div');
  el.innerHTML = `
    <div class="page-header">
      <div class="container page-header-row">
        <div>
          <h1 class="page-title">${t('emergencyTitle')}</h1>
          <p class="page-subtitle">${t('emergencySub')}</p>
        </div>
        <button type="button" id="btn-new-request" class="btn btn-primary">${icons('alert', 17)} ${t('postRequestBtn')}</button>
      </div>
    </div>

    <div class="container">
      <div class="tabs" id="req-tabs">
        <button class="tab-btn active" data-st="">All Requests</button>
        <button class="tab-btn" data-st="OPEN">Open Urgent</button>
        <button class="tab-btn" data-st="ACCEPTED">Accepted</button>
        <button class="tab-btn" data-st="FULFILLED">Fulfilled</button>
      </div>
      <div id="requests-list" class="grid-2"></div>
    </div>
  `;

  const listEl = el.querySelector('#requests-list');

  const openBroadcastModal = () => {
    if (!ctx.user) {
      showToast('Please log in to broadcast an emergency blood request.', 'error');
      ctx.navigate('/auth');
      return;
    }
    const body = openModal('Broadcast Emergency Blood Request', `
      <form id="broadcast-form" class="form-grid">
        <div class="form-field">
          <label class="form-label">Blood Group Required</label>
          <select name="blood_group" class="select" required>
            ${bloodGroups.map((bg) => `<option value="${bg}">${bg}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Units Needed</label>
          <input name="units_needed" type="number" min="1" max="10" value="2" class="input" required />
        </div>
        <div class="form-field">
          <label class="form-label">Urgency Level</label>
          <select name="urgency" class="select">
            <option value="CRITICAL">CRITICAL (Immediate)</option>
            <option value="URGENT">URGENT (Today)</option>
            <option value="STANDARD">STANDARD (Scheduled)</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Alert Radius (km)</label>
          <input name="radius_km" type="number" min="5" max="150" value="35" class="input" required />
        </div>
        <div class="form-field">
          <label class="form-label">City</label>
          <select name="city" class="select">
            ${cities.map((c) => `<option value="${esc(c.name)}" ${c.name === ctx.user.city ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Area / Locality</label>
          <input name="area" class="input" value="${esc(ctx.user.area || '')}" placeholder="e.g., Indiranagar" required />
        </div>
        <div class="form-field full">
          <label class="form-label">Hospital / Blood Bank</label>
          <input name="hospital_name" class="input" placeholder="e.g., Manipal Hospital, Old Airport Rd" required />
        </div>
        <div class="form-field full">
          <label class="form-label">Notes (optional)</label>
          <textarea name="note" class="textarea" placeholder="Component type (whole blood / platelets / plasma), timing, etc."></textarea>
        </div>
        <div class="form-field full">
          <button type="submit" class="btn btn-primary btn-block">${icons('bell', 16)} Notify Eligible Compatible Donors</button>
        </div>
      </form>
    `);

    body.querySelector('#broadcast-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api('/api/requests', {
          method: 'POST',
          body: JSON.stringify({
            blood_group: fd.get('blood_group'),
            units_needed: Number(fd.get('units_needed')),
            urgency: fd.get('urgency'),
            radius_km: Number(fd.get('radius_km')),
            city: fd.get('city'),
            area: fd.get('area'),
            hospital_name: fd.get('hospital_name'),
            note: fd.get('note')
          })
        });
        closeModal();
        showToast(`Broadcast live! Notified ${res.matched_count} eligible compatible donor(s).`, 'success', 5500);
        loadRequests();
        ctx.refreshNotifications?.();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  };

  async function loadRequests() {
    try {
      const { requests } = await api(`/api/requests${statusFilter ? `?status=${statusFilter}` : ''}`);
      if (!requests.length) {
        listEl.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">No requests match this filter yet.</div>`;
        return;
      }
      listEl.innerHTML = requests.map((r) => {
        const urgClass = r.urgency === 'CRITICAL' ? 'tag-crimson' : r.urgency === 'URGENT' ? 'tag-amber' : 'tag-slate';
        const stClass = r.status === 'FULFILLED' ? 'tag-teal' : r.status === 'ACCEPTED' ? 'tag-teal' : 'tag-slate';
        return `
          <article class="card">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
              <div style="display:flex; gap:12px; align-items:center;">
                <span class="blood-badge lg">${esc(r.blood_group)}</span>
                <div>
                  <div style="font-weight:700; font-size:1rem;">${esc(r.hospital_name)}</div>
                  <div style="font-size:0.83rem; color:var(--ink-secondary);">${icons('mapPin', 13)} ${esc(r.area)}, ${esc(r.city)} · ${r.units_needed} unit(s)</div>
                </div>
              </div>
              <span class="tag ${urgClass}">${esc(r.urgency)}</span>
            </div>
            ${r.note ? `<p style="margin-top:12px; font-size:0.88rem; color:var(--ink-secondary);">${esc(r.note)}</p>` : ''}
            <div style="margin-top:14px; display:flex; flex-wrap:wrap; gap:8px; align-items:center; font-size:0.79rem; color:var(--ink-muted);">
              <span class="tag ${stClass}">${esc(r.status)}</span>
              <span>By <strong class="mono">@${esc(r.requester_username)}</strong></span>
              <span>· ${r.matched_count} donor(s) notified</span>
              <span>· ${formatTime(r.created_at)}</span>
            </div>
            <div style="margin-top:14px; display:flex; flex-wrap:wrap; gap:8px;">
              ${r.status === 'OPEN' && !r.is_mine && ctx.user ? `
                <button class="btn btn-teal btn-sm respond-btn" data-id="${r.id}" data-dec="ACCEPTED">${r.my_response === 'ACCEPTED' ? 'Accepted ✓' : 'I Can Donate'}</button>
                <button class="btn btn-secondary btn-sm respond-btn" data-id="${r.id}" data-dec="DECLINED">Decline</button>
              ` : ''}
              ${(r.is_mine || ctx.user?.role === 'FOUNDER') && r.status !== 'FULFILLED' && r.status !== 'CANCELLED' ? `
                <button class="btn btn-secondary btn-sm fulfill-btn" data-id="${r.id}">Mark Fulfilled</button>
              ` : ''}
              <a href="/ambulance?city=${encodeURIComponent(r.city)}&bg=${encodeURIComponent(r.blood_group)}" data-nav class="btn btn-ghost btn-sm">${icons('ambulance', 15)} Transport</a>
            </div>
          </article>
        `;
      }).join('');

      listEl.querySelectorAll('.respond-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api(`/api/requests/${btn.dataset.id}/respond`, {
              method: 'POST',
              body: JSON.stringify({ decision: btn.dataset.dec })
            });
            showToast(btn.dataset.dec === 'ACCEPTED' ? 'Thank you! Requester notified of your pledge.' : 'Response recorded.', 'success');
            loadRequests();
            ctx.refreshNotifications?.();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      listEl.querySelectorAll('.fulfill-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api(`/api/requests/${btn.dataset.id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status: 'FULFILLED' })
            });
            showToast('Request marked as fulfilled!', 'success');
            loadRequests();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">${esc(err.message)}</div>`;
    }
  }

  el.querySelector('#btn-new-request').addEventListener('click', openBroadcastModal);
  el.querySelectorAll('#req-tabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('#req-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      statusFilter = btn.dataset.st;
      loadRequests();
    });
  });

  loadRequests();
  return el;
}
