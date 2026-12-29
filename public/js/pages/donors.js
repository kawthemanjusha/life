import { t } from '../i18n/translations.js';
import { api } from '../services/api.js';
import { esc, icons, openModal, closeModal, showToast, renderLocationRadar } from '../components/ui.js';

export function renderDonors(ctx) {
  const params = new URLSearchParams(window.location.search);
  const state = {
    blood_group: params.get('blood_group') || '',
    match: params.get('match') || 'compatible',
    city: 'ALL',
    radius_km: 35,
    q: '',
    lat: null,
    lng: null,
    locLabel: 'All Cities'
  };

  const cities = ctx.meta?.cities || [];
  const bloodGroups = ctx.meta?.bloodGroups || ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

  const el = document.createElement('div');
  el.innerHTML = `
    <div class="page-header">
      <div class="container page-header-row">
        <div>
          <h1 class="page-title">${t('donorsTitle')}</h1>
          <p class="page-subtitle">${t('donorsSub')}</p>
        </div>
        <button type="button" id="btn-geo-locate" class="btn btn-teal">${icons('mapPin', 17)} ${t('useMyLocation')}</button>
      </div>
    </div>

    <div class="container">
      <div class="notice notice-teal" style="margin-bottom: 20px;">
        ${icons('shield', 18)}
        <div><strong>${t('privacyNote')}</strong></div>
      </div>

      <div class="card" style="margin-bottom: 22px;">
        <div class="filter-bar" style="margin-bottom: 14px;">
          <div class="filter-group" style="flex: 1.5;">
            <label class="form-label" for="donor-search">${t('navDonors')}</label>
            <input id="donor-search" class="input" type="search" placeholder="${t('searchPlaceholder')}" />
          </div>
          <div class="filter-group">
            <label class="form-label" for="donor-city">${t('cityLabel')}</label>
            <select id="donor-city" class="select">
              <option value="ALL">${t('allCities')}</option>
              ${cities.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="filter-group">
            <label class="form-label" for="donor-match">${t('matchModeLabel')}</label>
            <select id="donor-match" class="select">
              <option value="compatible" ${state.match === 'compatible' ? 'selected' : ''}>${t('compatMatch')}</option>
              <option value="exact" ${state.match === 'exact' ? 'selected' : ''}>${t('exactMatch')}</option>
            </select>
          </div>
          <div class="filter-group" style="max-width: 150px;">
            <label class="form-label" for="donor-radius">${t('radiusLabel')}: <span id="radius-val" class="mono">35</span> km</label>
            <input id="donor-radius" type="range" min="10" max="100" step="5" value="35" />
          </div>
        </div>
        <div class="blood-chip-row" id="donor-bg-chips">
          <button type="button" class="blood-chip ${state.blood_group === '' ? 'active' : ''}" data-bg="">All Groups</button>
          ${bloodGroups.map((bg) => `<button type="button" class="blood-chip ${state.blood_group === bg ? 'active' : ''}" data-bg="${bg}">${bg}</button>`).join('')}
        </div>
      </div>

      <div class="directory-layout">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <span id="donor-count-lbl" style="font-size:0.88rem; color:var(--ink-secondary); font-weight:600;">Loading donors…</span>
            <a href="/emergency" data-nav class="btn btn-ghost btn-sm">${icons('alert', 14)} Broadcast to all compatible →</a>
          </div>
          <div id="donor-grid" class="donor-list"></div>
        </div>

        <aside class="card radar-panel">
          <h2 style="font-size: 1.1rem;">${t('radarTitle')}</h2>
          <p style="font-size: 0.83rem; color: var(--ink-secondary); margin-top: 4px;">${t('radarSub')}</p>
          <div class="radar-canvas-wrap">
            <canvas id="donor-radar-canvas" class="radar-canvas"></canvas>
          </div>
          <div style="margin-top: 12px; display:flex; justify-content:space-between; font-size:0.78rem; color:var(--ink-muted);">
            <span><span style="color:var(--crimson);">●</span> Available donor</span>
            <span><span style="color:var(--teal);">●</span> Search center</span>
          </div>
        </aside>
      </div>
    </div>
  `;

  const grid = el.querySelector('#donor-grid');
  const countLbl = el.querySelector('#donor-count-lbl');
  const radarCanvas = el.querySelector('#donor-radar-canvas');

  const openDirectRequest = (donor) => {
    if (!ctx.user) {
      showToast('Please log in first to send a blood donation request.', 'error');
      ctx.navigate('/auth');
      return;
    }
    const body = openModal(`Request Blood from @${donor.username}`, `
      <form id="direct-req-form" class="form-grid">
        <div class="form-field full">
          <div class="notice notice-teal">
            ${icons('drop', 16)}
            <div>Sending direct request to <strong>@${esc(donor.username)}</strong> (<span class="mono">${esc(donor.blood_group)}</span> · ${esc(donor.area)}, ${esc(donor.city)}).</div>
          </div>
        </div>
        <div class="form-field">
          <label class="form-label">Blood Group Needed</label>
          <select name="blood_group" class="select">
            ${bloodGroups.map((bg) => `<option value="${bg}" ${bg === donor.blood_group ? 'selected' : ''}>${bg}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Units Needed</label>
          <input name="units_needed" type="number" min="1" max="10" value="1" class="input" required />
        </div>
        <div class="form-field">
          <label class="form-label">Urgency</label>
          <select name="urgency" class="select">
            <option value="CRITICAL">Critical (Immediate)</option>
            <option value="URGENT" selected>Urgent (Today)</option>
            <option value="STANDARD">Standard (Scheduled)</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Area / Locality</label>
          <input name="area" class="input" value="${esc(donor.area)}" required />
        </div>
        <div class="form-field full">
          <label class="form-label">Hospital / Blood Bank Name</label>
          <input name="hospital_name" class="input" placeholder="e.g., Apollo Hospital, City Center" required />
        </div>
        <div class="form-field full">
          <label class="form-label">Message for Donor (optional)</label>
          <textarea name="note" class="textarea" placeholder="Share ward/reference details without exposing sensitive IDs."></textarea>
        </div>
        <div class="form-field full">
          <button type="submit" class="btn btn-primary btn-block">${icons('bell', 16)} Send Request &amp; Notify Donor</button>
        </div>
      </form>
    `);
    body.querySelector('#direct-req-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/requests', {
          method: 'POST',
          body: JSON.stringify({
            target_donor_id: donor.id,
            blood_group: fd.get('blood_group'),
            units_needed: Number(fd.get('units_needed')),
            urgency: fd.get('urgency'),
            hospital_name: fd.get('hospital_name'),
            city: donor.city,
            area: fd.get('area'),
            note: fd.get('note')
          })
        });
        closeModal();
        showToast(`Request sent and @${donor.username} has been notified!`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  };

  async function loadDonors() {
    const qs = new URLSearchParams();
    if (state.blood_group) qs.set('blood_group', state.blood_group);
    qs.set('match', state.match);
    if (state.city && state.city !== 'ALL') qs.set('city', state.city);
    if (state.q) qs.set('q', state.q);
    if (state.lat !== null && state.lng !== null) {
      qs.set('lat', state.lat);
      qs.set('lng', state.lng);
      qs.set('radius_km', state.radius_km);
    }
    try {
      const { donors, count } = await api(`/api/donors?${qs.toString()}`);
      countLbl.textContent = `${count} eligible donor${count === 1 ? '' : 's'} found`;

      const selectedCityObj = cities.find((c) => c.name === state.city);
      const centerLat = state.lat ?? selectedCityObj?.lat ?? 12.9716;
      const centerLng = state.lng ?? selectedCityObj?.lng ?? 77.5946;
      renderLocationRadar(radarCanvas, {
        centerLat,
        centerLng,
        radiusKm: state.radius_km,
        donors,
        label: state.lat !== null ? 'Your Location' : (selectedCityObj?.name || 'India Network')
      });

      if (!donors.length) {
        grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">No matching donors found in this filter. Try switching to <strong>All compatible donors</strong> or expanding your city/radius.</div>`;
        return;
      }

      grid.innerHTML = donors.map((d) => `
        <article class="card card-hover donor-card">
          <div class="donor-card-top">
            <div>
              <div class="donor-handle">@${esc(d.username)}</div>
              <div class="donor-loc">${icons('mapPin', 13)} ${esc(d.area)}, ${esc(d.city)}</div>
            </div>
            <span class="blood-badge">${esc(d.blood_group)}</span>
          </div>
          <div class="donor-meta-row">
            <span class="tag ${d.is_available ? 'tag-teal' : 'tag-slate'}">${d.is_available ? t('available') : t('resting')}</span>
            <span>${d.distance_km !== null ? `${d.distance_km} km away` : (d.last_donated_months !== null ? `Last: ${d.last_donated_months} mo ago` : 'Ready')}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm req-donor-btn" data-id="${d.id}">${t('requestDonor')}</button>
        </article>
      `).join('');

      grid.querySelectorAll('.req-donor-btn').forEach((btn) => {
        const donor = donors.find((x) => x.id === Number(btn.dataset.id));
        btn.addEventListener('click', () => openDirectRequest(donor));
      });
    } catch (err) {
      countLbl.textContent = 'Error loading donors';
      grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">${esc(err.message)}</div>`;
    }
  }

  // Bind filters
  let debounce;
  el.querySelector('#donor-search').addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.q = e.target.value.trim();
      loadDonors();
    }, 220);
  });
  el.querySelector('#donor-city').addEventListener('change', (e) => {
    state.city = e.target.value;
    loadDonors();
  });
  el.querySelector('#donor-match').addEventListener('change', (e) => {
    state.match = e.target.value;
    loadDonors();
  });
  el.querySelector('#donor-radius').addEventListener('input', (e) => {
    state.radius_km = Number(e.target.value);
    el.querySelector('#radius-val').textContent = state.radius_km;
    loadDonors();
  });
  el.querySelectorAll('#donor-bg-chips .blood-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      el.querySelectorAll('#donor-bg-chips .blood-chip').forEach((b) => b.classList.remove('active'));
      chip.classList.add('active');
      state.blood_group = chip.dataset.bg;
      loadDonors();
    });
  });

  el.querySelector('#btn-geo-locate').addEventListener('click', () => {
    const btn = el.querySelector('#btn-geo-locate');
    if (!navigator.geolocation) {
      showToast('Geolocation not supported in this browser. Pick a city from the dropdown.', 'error');
      return;
    }
    btn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.lat = Number(pos.coords.latitude.toFixed(4));
        state.lng = Number(pos.coords.longitude.toFixed(4));
        state.city = 'ALL';
        el.querySelector('#donor-city').value = 'ALL';
        btn.innerHTML = `${icons('check', 16)} ${t('locationReady')}`;
        btn.disabled = false;
        showToast('Location enabled! Showing distances from your area.', 'success');
        loadDonors();
      },
      () => {
        btn.disabled = false;
        showToast('Could not read GPS location. Use the City selector instead.', 'error');
      },
      { timeout: 8000 }
    );
  });

  loadDonors();
  return el;
}
