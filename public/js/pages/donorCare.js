import { t } from '../i18n/translations.js';
import { api } from '../services/api.js';
import { esc, icons } from '../components/ui.js';

export function renderDonorCare() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="page-header">
      <div class="container">
        <h1 class="page-title">${t('careTitle')}</h1>
        <p class="page-subtitle">${t('careSub')}</p>
      </div>
    </div>
    <div class="container" id="donor-care-root">
      <div class="empty-state">Loading medical donor care guidance…</div>
    </div>
  `;

  const root = el.querySelector('#donor-care-root');

  api('/api/donor-care').then((data) => {
    root.innerHTML = `
      <div class="media-banner">
        <img src="/assets/donor-nutrition.jpg" alt="Healthy post-blood-donation iron-rich foods including spinach pomegranate salad, oranges, dates, almonds, chickpeas, beet juice, and water" />
        <div class="media-banner-body">
          <span class="tag tag-teal" style="width:fit-content;">Minimum Hemoglobin Standard</span>
          <div style="display:flex; align-items:baseline; gap:10px; flex-wrap:wrap;">
            <span style="font-family:var(--font-display); font-size:2.6rem; font-weight:800; color:var(--crimson); line-height:1;">${esc(data.minimumHemoglobin.standardValue)}</span>
            <span style="font-weight:600; color:var(--ink-secondary);">WHO / NBTC Whole Blood Requirement</span>
          </div>
          <p style="font-size:0.9rem; color:var(--ink-secondary);">${esc(data.minimumHemoglobin.note)}</p>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
            <span class="tag tag-slate">Men gap: ${data.minimumHemoglobin.intervalDays.wholeBloodMaleIndia} days</span>
            <span class="tag tag-slate">Women gap: ${data.minimumHemoglobin.intervalDays.wholeBloodFemaleIndia} days</span>
          </div>
        </div>
      </div>

      <section style="margin-bottom:32px;">
        <h2 style="font-size:1.35rem; margin-bottom:14px;">Recommended Hemoglobin Levels by Age Group</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Age / Clinical Group</th>
                <th>Typical Normal Range</th>
                <th>Visual Scale (0–20 g/dL)</th>
                <th>Whole Blood Eligibility</th>
                <th>Clinical Note</th>
              </tr>
            </thead>
            <tbody>
              ${data.hemoglobinByAge.map((row) => `
                <tr>
                  <td style="font-weight:600;">${esc(row.group)}</td>
                  <td class="mono" style="font-weight:700; color:var(--ink);">${esc(row.normalRange)}</td>
                  <td>
                    <div class="hb-track">
                      <div class="hb-fill ${row.donationEligible ? '' : 'muted'}" style="left:${row.minPct}%; width:${Math.max(8, row.maxPct - row.minPct)}%;"></div>
                    </div>
                  </td>
                  <td>
                    <span class="tag ${row.donationEligible ? 'tag-teal' : 'tag-slate'}">
                      ${row.donationEligible ? 'Eligible Age (≥ 12.5 g/dL)' : 'Not Eligible'}
                    </span>
                  </td>
                  <td style="font-size:0.82rem; color:var(--ink-secondary);">${esc(row.note)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section style="margin-bottom:32px;">
        <h2 style="font-size:1.35rem; margin-bottom:14px;">What to Eat After Donating Blood</h2>
        <div class="grid-2">
          ${data.postDonationFoods.map((f) => `
            <article class="card">
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <span class="feature-icon teal" style="width:34px; height:34px;">${icons('check', 16)}</span>
                <h3 style="font-size:1.05rem;">${esc(f.title)}</h3>
              </div>
              <p style="font-size:0.9rem; font-weight:500; color:var(--ink); margin-bottom:6px;">${esc(f.examples)}</p>
              <p style="font-size:0.84rem; color:var(--ink-secondary);">${esc(f.why)}</p>
            </article>
          `).join('')}
        </div>
      </section>

      <section class="grid-2" style="margin-bottom:32px; align-items:start;">
        <div>
          <h2 style="font-size:1.35rem; margin-bottom:14px;">What to Avoid Before &amp; After</h2>
          <div class="card" style="padding:0; overflow:hidden;">
            ${data.avoidList.map((a, idx) => `
              <div style="padding:14px 18px; ${idx < data.avoidList.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}">
                <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                  <strong style="color:var(--crimson);">${esc(a.item)}</strong>
                  <span class="tag tag-amber">${esc(a.window)}</span>
                </div>
                <p style="margin-top:4px; font-size:0.85rem; color:var(--ink-secondary);">${esc(a.reason)}</p>
              </div>
            `).join('')}
          </div>
        </div>

        <div>
          <h2 style="font-size:1.35rem; margin-bottom:14px;">Essential Health &amp; Safety Guidelines</h2>
          <div class="card" style="padding:0; overflow:hidden;">
            ${data.safetyGuidelines.map((g, idx) => `
              <div style="padding:14px 18px; ${idx < data.safetyGuidelines.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}">
                <strong style="color:var(--ink);">${esc(g.title)}</strong>
                <p style="margin-top:4px; font-size:0.85rem; color:var(--ink-secondary);">${esc(g.detail)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      </section>

      <section class="card" style="margin-bottom:24px; padding:26px;">
        <h2 style="font-size:1.28rem; margin-bottom:6px;">Quick Educational Eligibility Self-Check</h2>
        <p style="font-size:0.87rem; color:var(--ink-secondary); margin-bottom:18px;">Check basic readiness factors before heading to a blood bank (informational only).</p>
        <form id="elig-form" class="form-grid" style="grid-template-columns: repeat(4, minmax(0, 1fr));">
          <div class="form-field">
            <label class="form-label">Age (years)</label>
            <input name="age" type="number" min="10" max="90" value="25" class="input" required />
          </div>
          <div class="form-field">
            <label class="form-label">Weight (kg)</label>
            <input name="weight" type="number" min="25" max="200" value="62" class="input" required />
          </div>
          <div class="form-field">
            <label class="form-label">Last Known Hb (g/dL)</label>
            <input name="hb" type="number" step="0.1" min="6" max="20" value="13.2" class="input" required />
          </div>
          <div class="form-field">
            <label class="form-label">Days Since Last Donation</label>
            <input name="gap" type="number" min="0" max="999" value="130" class="input" required />
          </div>
          <div class="form-field full">
            <button type="submit" class="btn btn-teal">${icons('check', 16)} Check Basic Readiness</button>
          </div>
        </form>
        <div id="elig-result" style="margin-top:16px;"></div>
      </section>

      <div class="notice notice-amber">
        ${icons('alert', 18)}
        <div><strong>Medical Notice:</strong> ${esc(data.disclaimer)}</div>
      </div>
    `;

    root.querySelector('#elig-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const age = Number(fd.get('age'));
      const weight = Number(fd.get('weight'));
      const hb = Number(fd.get('hb'));
      const gap = Number(fd.get('gap'));
      const issues = [];
      if (age < 18 || age > 65) issues.push('Whole blood donation age range is typically 18–65 years.');
      if (weight < 45) issues.push('Minimum weight is typically 45–50 kg.');
      if (hb < 12.5) issues.push(`Hemoglobin ${hb} g/dL is below the standard 12.5 g/dL threshold. Eat iron & Vitamin C foods and consult a doctor.`);
      if (gap < 90) issues.push(`Gap of ${gap} days is shorter than the standard 90–120 day recovery interval.`);

      const out = root.querySelector('#elig-result');
      if (!issues.length) {
        out.innerHTML = `<div class="notice notice-teal">${icons('check', 18)}<div><strong>Looks ready for screening!</strong> Your self-reported figures meet general baseline guidelines. Final approval happens during the blood bank's physical &amp; hemoglobin check.</div></div>`;
      } else {
        out.innerHTML = `<div class="notice notice-amber">${icons('alert', 18)}<div><strong>Hold on — please review:</strong><ul style="margin:6px 0 0 18px; padding:0;">${issues.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div></div>`;
      }
    });
  }).catch((err) => {
    root.innerHTML = `<div class="empty-state">${esc(err.message)}</div>`;
  });

  return el;
}
