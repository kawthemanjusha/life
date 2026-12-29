import { t } from '../i18n/translations.js';
import { api } from '../services/api.js';
import { esc, icons, formatTime, showToast, openModal, closeModal } from '../components/ui.js';

const VEHICLE_LABELS = {
  ALS_AMBULANCE: 'ALS Ambulance',
  BLS_AMBULANCE: 'BLS Ambulance',
  COLD_CHAIN_VAN: 'Cold-Chain Van (2–6°C)',
  BLOOD_COURIER_BIKE: 'Rapid Blood Courier'
};

export function renderAmbulance(ctx) {
  const params = new URLSearchParams(window.location.search);
  const cities = ctx.meta?.cities || [];
  const bloodGroups = ctx.meta?.bloodGroups || ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  let selectedCity = params.get('city') || 'ALL';
  const presetBg = params.get('bg') || 'O-';

  const el = document.createElement('div');
  el.innerHTML = `
    <div class="page-header">
      <div class="container page-header-row">
        <div>
          <h1 class="page-title">${t('ambulanceTitle')}</h1>
          <p class="page-subtitle">${t('ambulanceSub')}</p>
        </div>
        <button type="button" id="btn-dispatch-any" class="btn btn-primary">${icons('ambulance', 17)} ${t('dispatchBtn')}</button>
      </div>
    </div>

    <div class="container">
      <div class="media-banner">
        <img src="/assets/blood-transport.jpg" alt="Modern emergency ambulance and medical courier holding a silver cold-chain blood transport cooler" />
        <div class="media-banner-body">
          <span class="tag tag-crimson" style="width:fit-content;">24/7 Cold-Chain Transit</span>
          <h2 style="font-size:1.45rem;">Verified blood transport agents on standby</h2>
          <p style="color:var(--ink-secondary); font-size:0.92rem;">Every LIFORA blood transport unit carries insulated 2–6°C storage to protect red blood cells and platelets from donor hub to hospital ER.</p>
          <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:4px;">
            <span class="tag tag-teal">${icons('phone', 13)} National Emergency: 108 / 112</span>
            <select id="amb-city-filter" class="select" style="width:auto; min-width:160px;">
              <option value="ALL">${t('allCities')}</option>
              ${cities.map((c) => `<option value="${esc(c.name)}" ${c.name === selectedCity ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <h2 style="font-size:1.25rem; margin-bottom:14px;">Available Fleet &amp; Transport Agents</h2>
      <div id="amb-grid" class="grid-2" style="margin-bottom:32px;"></div>

      ${ctx.user ? `
        <h2 style="font-size:1.25rem; margin-bottom:14px;">${ctx.user.role === 'FOUNDER' ? 'All Active Dispatch Operations' : 'Your Transport Dispatches'}</h2>
        <div id="dispatch-list" class="table-wrap"></div>
      ` : `
        <div class="notice notice-teal">
          ${icons('info', 18)}
          <div>Log in to submit live ambulance dispatch requests and track pickup-to-hospital delivery status.</div>
        </div>
      `}
    </div>
  `;

  const ambGrid = el.querySelector('#amb-grid');
  const dispatchList = el.querySelector('#dispatch-list');

  const openDispatchModal = (amb = null) => {
    if (!ctx.user) {
      showToast('Please log in to request ambulance blood transport.', 'error');
      ctx.navigate('/auth');
      return;
    }
    const body = openModal(amb ? `Dispatch ${amb.callsign} — ${amb.service_name}` : 'Request Emergency Blood Transport', `
      <form id="dispatch-form" class="form-grid">
        ${amb ? `<input type="hidden" name="ambulance_id" value="${amb.id}" />` : ''}
        <div class="form-field">
          <label class="form-label">Blood Group</label>
          <select name="blood_group" class="select">
            ${bloodGroups.map((bg) => `<option value="${bg}" ${bg === presetBg ? 'selected' : ''}>${bg}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Units to Transport</label>
          <input name="units" type="number" min="1" max="20" value="2" class="input" required />
        </div>
        <div class="form-field">
          <label class="form-label">Urgency</label>
          <select name="urgency" class="select">
            <option value="CRITICAL">CRITICAL (Code Red)</option>
            <option value="URGENT">URGENT</option>
            <option value="STANDARD">STANDARD</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">City</label>
          <select name="city" class="select">
            ${cities.map((c) => `<option value="${esc(c.name)}" ${c.name === (amb?.city || ctx.user.city) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field full">
          <label class="form-label">Pickup Blood Bank / Location</label>
          <input name="pickup_location" class="input" placeholder="e.g., Red Cross Blood Bank, Indiranagar" required />
        </div>
        <div class="form-field full">
          <label class="form-label">Destination Hospital</label>
          <input name="dropoff_hospital" class="input" placeholder="e.g., Manipal Hospital ER" required />
        </div>
        <div class="form-field full">
          <label class="form-label">Transport Notes (optional)</label>
          <textarea name="notes" class="textarea" placeholder="Cross-match sample included / cold-chain required."></textarea>
        </div>
        <div class="form-field full">
          <button type="submit" class="btn btn-primary btn-block">${icons('ambulance', 16)} Confirm Dispatch Request</button>
        </div>
      </form>
    `);

    body.querySelector('#dispatch-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/dispatches', {
          method: 'POST',
          body: JSON.stringify({
            ambulance_id: fd.get('ambulance_id') ? Number(fd.get('ambulance_id')) : null,
            blood_group: fd.get('blood_group'),
            units: Number(fd.get('units')),
            urgency: fd.get('urgency'),
            city: fd.get('city'),
            pickup_location: fd.get('pickup_location'),
            dropoff_hospital: fd.get('dropoff_hospital'),
            notes: fd.get('notes')
          })
        });
        closeModal();
        showToast('Transport unit dispatched! Track status below.', 'success');
        loadAmbulances();
        loadDispatches();
        ctx.refreshNotifications?.();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  };

  async function loadAmbulances() {
    try {
      const qs = selectedCity && selectedCity !== 'ALL' ? `?city=${encodeURIComponent(selectedCity)}` : '';
      const { ambulances } = await api(`/api/ambulances${qs}`);
      if (!ambulances.length) {
        ambGrid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">No transport agents listed in ${esc(selectedCity)}. Choose All cities to see nationwide units.</div>`;
        return;
      }
      ambGrid.innerHTML = ambulances.map((a) => `
        <article class="card card-hover">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
            <div>
              <div class="mono" style="font-size:0.76rem; color:var(--crimson); font-weight:700;">${esc(a.callsign)}</div>
              <h3 style="font-size:1.08rem; margin-top:2px;">${esc(a.service_name)}</h3>
              <div style="font-size:0.84rem; color:var(--ink-secondary); margin-top:4px;">Agent: <strong>${esc(a.agent_name)}</strong> · ${esc(a.area)}, ${esc(a.city)}</div>
            </div>
            <span class="tag ${a.status === 'AVAILABLE' ? 'tag-teal' : 'tag-amber'}">${esc(a.status.replace('_', ' '))}</span>
          </div>
          <div style="margin-top:12px; display:flex; flex-wrap:wrap; gap:8px; font-size:0.78rem;">
            <span class="tag tag-slate">${esc(VEHICLE_LABELS[a.vehicle_type] || a.vehicle_type)}</span>
            ${a.has_cold_chain ? `<span class="tag tag-teal">Cold-Chain 2–6°C</span>` : ''}
            <span class="tag tag-slate">ETA ~${a.eta_mins} min</span>
            <span class="tag tag-slate">★ ${a.rating} (${a.trips_completed} trips)</span>
          </div>
          <div style="margin-top:14px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
            <span class="mono" style="font-size:0.84rem; color:var(--ink-secondary);">${icons('phone', 14)} ${esc(a.phone)}</span>
            <button class="btn ${a.status === 'AVAILABLE' ? 'btn-primary' : 'btn-secondary'} btn-sm amb-dispatch-btn" data-id="${a.id}" ${a.status === 'OFFLINE' ? 'disabled' : ''}>
              ${a.status === 'AVAILABLE' ? t('dispatchBtn') : 'Queue Dispatch'}
            </button>
          </div>
        </article>
      `).join('');

      ambGrid.querySelectorAll('.amb-dispatch-btn').forEach((btn) => {
        const unit = ambulances.find((u) => u.id === Number(btn.dataset.id));
        btn.addEventListener('click', () => openDispatchModal(unit));
      });
    } catch (err) {
      ambGrid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">${esc(err.message)}</div>`;
    }
  }

  async function loadDispatches() {
    if (!dispatchList || !ctx.user) return;
    try {
      const { dispatches } = await api('/api/dispatches');
      if (!dispatches.length) {
        dispatchList.innerHTML = `<div style="padding:24px; text-align:center; color:var(--ink-muted);">No active dispatches yet.</div>`;
        return;
      }
      const nextStep = { REQUESTED: 'ASSIGNED', ASSIGNED: 'EN_ROUTE', EN_ROUTE: 'PICKED_UP', PICKED_UP: 'DELIVERED' };
      dispatchList.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Blood</th>
              <th>Route</th>
              <th>Unit / Agent</th>
              <th>Status</th>
              <th>Time</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${dispatches.map((d) => `
              <tr>
                <td><span class="blood-badge">${esc(d.blood_group)}</span> <span style="font-size:0.8rem;">×${d.units}</span></td>
                <td>
                  <div style="font-weight:600;">${esc(d.pickup_location)}</div>
                  <div style="font-size:0.8rem; color:var(--ink-secondary);">→ ${esc(d.dropoff_hospital)} (${esc(d.city)})</div>
                </td>
                <td>
                  <div class="mono" style="font-size:0.8rem;">${esc(d.callsign || 'Assigning')}</div>
                  <div style="font-size:0.78rem; color:var(--ink-muted);">${esc(d.agent_name || 'Pending')}</div>
                </td>
                <td><span class="tag ${d.status === 'DELIVERED' ? 'tag-teal' : d.status === 'EN_ROUTE' ? 'tag-amber' : 'tag-slate'}">${esc(d.status.replace('_', ' '))}</span></td>
                <td style="font-size:0.8rem; color:var(--ink-muted);">${formatTime(d.created_at)}</td>
                <td>
                  ${nextStep[d.status] ? `<button class="btn btn-secondary btn-sm adv-dispatch-btn" data-id="${d.id}" data-next="${nextStep[d.status]}">Mark ${nextStep[d.status].replace('_', ' ')}</button>` : '—'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
      dispatchList.querySelectorAll('.adv-dispatch-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api(`/api/dispatches/${btn.dataset.id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status: btn.dataset.next })
            });
            showToast(`Dispatch updated to ${btn.dataset.next.replace('_', ' ')}`, 'success');
            loadDispatches();
            loadAmbulances();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      dispatchList.innerHTML = `<div style="padding:20px; color:var(--danger);">${esc(err.message)}</div>`;
    }
  }

  el.querySelector('#amb-city-filter').addEventListener('change', (e) => {
    selectedCity = e.target.value;
    loadAmbulances();
  });
  el.querySelector('#btn-dispatch-any').addEventListener('click', () => openDispatchModal(null));

  loadAmbulances();
  loadDispatches();
  return el;
}
