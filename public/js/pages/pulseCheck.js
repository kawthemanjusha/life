import { t } from '../i18n/translations.js';
import { api } from '../services/api.js';
import { PpgScanner } from '../services/ppg.js';
import { esc, icons, formatTime, showToast } from '../components/ui.js';

function classifyZone(bpm) {
  if (!bpm) return { key: 'WAITING', label: 'Ready to scan', color: '#64748b', tag: 'tag-slate', tip: 'Place your fingertip gently over the rear camera lens and flashlight, or try the interactive PPG simulation.' };
  if (bpm < 60) return { key: 'LOW', label: 'Below 60 BPM (Calm / Low)', color: '#0f766e', tag: 'tag-teal', tip: 'A calm resting rate under 60 BPM is common in fit adults. If you ever feel dizzy, faint, or unwell, speak with a clinician before donating.' };
  if (bpm <= 100) return { key: 'NORMAL', label: 'Resting Range (60–100 BPM)', color: '#059669', tag: 'tag-teal', tip: 'Your estimated heart rate sits in the typical adult resting range. Keep hydrating well and eat a balanced meal before any scheduled donation.' };
  return { key: 'ELEVATED', label: 'Elevated (>100 BPM)', color: '#c81e3a', tag: 'tag-crimson', tip: 'Try taking slow breaths (inhale 4s, exhale 6s), rest quietly for 5 minutes, and drink water. Stress, caffeine, or recent activity can temporarily raise pulse.' };
}

function gaugeSvg(bpm) {
  const clamped = bpm ? Math.max(40, Math.min(140, bpm)) : 40;
  const pct = (clamped - 40) / 100;
  const arcLen = 220;
  const offset = arcLen * (1 - (bpm ? pct : 0));
  const stroke = !bpm ? '#cbd5e1' : bpm < 60 ? '#0f766e' : bpm <= 100 ? '#059669' : '#c81e3a';
  return `
    <svg viewBox="0 0 200 116" width="100%" aria-hidden="true">
      <path d="M22 100 A78 78 0 0 1 178 100" fill="none" stroke="#e7e0dd" stroke-width="14" stroke-linecap="round" />
      <path d="M22 100 A78 78 0 0 1 178 100" fill="none" stroke="${stroke}" stroke-width="14" stroke-linecap="round"
            stroke-dasharray="${arcLen}" stroke-dashoffset="${offset}" style="transition: stroke-dashoffset 0.45s ease, stroke 0.3s ease;" />
    </svg>
  `;
}

export function renderPulseCheck(ctx) {
  let lastResult = null;
  let scanner = null;

  const el = document.createElement('div');
  el.innerHTML = `
    <div class="page-header">
      <div class="container">
        <h1 class="page-title">${t('pulseTitle')}</h1>
        <p class="page-subtitle">${t('pulseSub')}</p>
      </div>
    </div>

    <div class="container">
      <!-- Prominent Medical Disclaimer (Top) -->
      <div class="notice notice-amber" style="margin-bottom: 22px;">
        ${icons('alert', 20)}
        <div>
          <strong>${t('pulseDisclaimerTitle')}:</strong> ${t('pulseDisclaimerBody')}
        </div>
      </div>

      <div class="pulse-layout">
        <div>
          <div class="ppg-stage">
            <div class="ppg-top-bar">
              <div>
                <span id="ppg-dot" class="ppg-finger-dot"></span>
                <span id="ppg-status" class="ppg-status-label">Idle · Waiting to start</span>
              </div>
              <div style="display:flex; gap:10px; align-items:center;">
                <span id="ppg-torch-badge" class="tag tag-slate" style="background:#1e293b; color:#cbd5e1; border-color:#334155;">Flash: Standby</span>
                <span id="ppg-timer" class="mono" style="font-size:0.85rem; color:#f8fafc;">15s</span>
              </div>
            </div>
            <video id="ppg-video" class="ppg-hidden-video" playsinline muted></video>
            <canvas id="ppg-canvas" class="ppg-canvas"></canvas>
            <div class="ppg-progress-track"><div id="ppg-progress" class="ppg-progress-fill"></div></div>
            <div style="margin-top:16px; display:flex; flex-wrap:wrap; gap:10px;">
              <button type="button" id="btn-start-cam" class="btn btn-primary">${icons('camera', 17)} ${t('startCameraScan')}</button>
              <button type="button" id="btn-start-sim" class="btn btn-secondary" style="background:#1e293b; color:#f8fafc; border-color:#475569;">${icons('heartPulse', 17)} ${t('startSimulation')}</button>
              <button type="button" id="btn-stop-ppg" class="btn btn-ghost" style="color:#cbd5e1;" disabled>${t('stopScan')}</button>
            </div>
            <div id="ppg-error" style="margin-top:12px; font-size:0.84rem; color:#fda4af;"></div>
          </div>

          <div class="card" style="margin-top:18px;">
            <h2 style="font-size:1.1rem; margin-bottom:10px;">How Camera PPG Pulse Check Works</h2>
            <div class="grid-3" style="gap:12px; font-size:0.84rem; color:var(--ink-secondary);">
              <div>
                <strong style="color:var(--ink);">1. Cover lens gently</strong>
                <p style="margin-top:3px;">Rest your index fingertip softly over the rear phone camera and flash. Don’t press too hard.</p>
              </div>
              <div>
                <strong style="color:var(--ink);">2. Optical light tracking</strong>
                <p style="margin-top:3px;">Each heartbeat pulses blood through your fingertip, shifting reflected red-light brightness captured at 30–60 FPS.</p>
              </div>
              <div>
                <strong style="color:var(--ink);">3. Peak-to-peak BPM</strong>
                <p style="margin-top:3px;">Detrended signal peaks give a 15-second resting BPM estimate. Use a calm seated posture.</p>
              </div>
            </div>
          </div>
        </div>

        <aside style="display:flex; flex-direction:column; gap:18px;">
          <div class="card bpm-gauge-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <span class="tag tag-slate" id="bpm-source-tag">Estimated Pulse</span>
              <span class="mono" style="font-size:0.78rem; color:var(--ink-muted);">Quality: <strong id="bpm-quality">—</strong></span>
            </div>
            <div class="bpm-gauge-wrap" id="bpm-gauge-wrap">${gaugeSvg(null)}</div>
            <div class="bpm-number" id="bpm-value">--</div>
            <div class="bpm-unit">BPM (beats per minute · estimate)</div>
            <div style="margin-top:12px;">
              <span id="bpm-zone-tag" class="tag tag-slate">Ready to scan</span>
            </div>
            <p id="bpm-wellness-tip" style="margin-top:14px; font-size:0.86rem; color:var(--ink-secondary); text-align:left; background:var(--bg-subtle); padding:12px; border-radius:var(--radius-sm);">
              ${classifyZone(null).tip}
            </p>
            <button type="button" id="btn-save-pulse" class="btn btn-teal btn-block" style="margin-top:14px;" disabled>${icons('check', 16)} ${t('saveReading')}</button>
          </div>

          <div class="card">
            <h3 style="font-size:1.02rem; margin-bottom:10px;">Donor Wellness Reminders</h3>
            <ul style="margin:0; padding-left:18px; font-size:0.85rem; color:var(--ink-secondary); display:flex; flex-direction:column; gap:6px;">
              <li>Drink 500 ml of water before checking pulse or visiting a clinic.</li>
              <li>Sit quietly for 5 minutes after climbing stairs or drinking coffee.</li>
              <li>Pair this wellness preview with a full blood bank check (hemoglobin, blood pressure, temperature, clinical pulse).</li>
            </ul>
          </div>
        </aside>
      </div>

      <!-- Bottom Clear Disclaimer -->
      <div class="notice notice-crimson" style="margin-top:22px;">
        ${icons('info', 18)}
        <div><strong>Estimate Only — Not a Medical Diagnosis:</strong> Camera PPG sensors are sensitive to lighting, movement, and skin pressure. LIFORA’s Smart Pulse Check <strong>cannot</strong> clear or disqualify anyone from donating blood.</div>
      </div>

      ${ctx.user ? `
        <section style="margin-top:28px;">
          <h2 style="font-size:1.25rem; margin-bottom:12px;">Your Saved Pulse Check History</h2>
          <div id="pulse-history-wrap" class="table-wrap"></div>
        </section>
      ` : ''}
    </div>
  `;

  const dotEl = el.querySelector('#ppg-dot');
  const statusEl = el.querySelector('#ppg-status');
  const torchEl = el.querySelector('#ppg-torch-badge');
  const timerEl = el.querySelector('#ppg-timer');
  const progressEl = el.querySelector('#ppg-progress');
  const errorEl = el.querySelector('#ppg-error');
  const bpmValEl = el.querySelector('#bpm-value');
  const bpmQualEl = el.querySelector('#bpm-quality');
  const bpmGaugeWrap = el.querySelector('#bpm-gauge-wrap');
  const bpmZoneEl = el.querySelector('#bpm-zone-tag');
  const bpmTipEl = el.querySelector('#bpm-wellness-tip');
  const sourceTag = el.querySelector('#bpm-source-tag');
  const saveBtn = el.querySelector('#btn-save-pulse');
  const startCamBtn = el.querySelector('#btn-start-cam');
  const startSimBtn = el.querySelector('#btn-start-sim');
  const stopBtn = el.querySelector('#btn-stop-ppg');
  const historyWrap = el.querySelector('#pulse-history-wrap');

  const updateDashboard = ({ bpm, quality, simulated, remainingSec, progress, fingerDetected, torchActive }) => {
    progressEl.style.width = `${Math.round(progress * 100)}%`;
    timerEl.textContent = `${remainingSec}s`;
    dotEl.className = `ppg-finger-dot ${simulated ? 'sim' : (fingerDetected ? 'ok' : '')}`;
    statusEl.textContent = simulated
      ? 'Interactive PPG Simulation (Demo Preview)'
      : (fingerDetected ? 'Signal locked · Hold finger steady' : 'Cover camera & flash gently with fingertip');
    torchEl.textContent = simulated ? 'Mode: Simulated' : (torchActive ? 'Flash: ON' : 'Flash: Auto/Unavailable');
    sourceTag.textContent = simulated ? 'Simulated Preview (Demo)' : 'Live Camera PPG Estimate';
    sourceTag.className = `tag ${simulated ? 'tag-amber' : 'tag-teal'}`;

    if (quality !== undefined) bpmQualEl.textContent = `${quality}%`;
    if (bpm) {
      bpmValEl.textContent = bpm;
      bpmGaugeWrap.innerHTML = gaugeSvg(bpm);
      const z = classifyZone(bpm);
      bpmZoneEl.textContent = z.label;
      bpmZoneEl.className = `tag ${z.tag}`;
      bpmTipEl.textContent = z.tip;
    }
  };

  scanner = new PpgScanner({
    videoEl: el.querySelector('#ppg-video'),
    canvasEl: el.querySelector('#ppg-canvas'),
    onUpdate: updateDashboard,
    onComplete: (res) => {
      startCamBtn.disabled = false;
      startSimBtn.disabled = false;
      stopBtn.disabled = true;
      progressEl.style.width = '100%';
      timerEl.textContent = 'Done';
      if (res.bpm) {
        lastResult = res;
        bpmValEl.textContent = res.bpm;
        bpmGaugeWrap.innerHTML = gaugeSvg(res.bpm);
        const z = classifyZone(res.bpm);
        bpmZoneEl.textContent = z.label;
        bpmZoneEl.className = `tag ${z.tag}`;
        bpmTipEl.textContent = z.tip;
        bpmQualEl.textContent = `${res.signalQuality}%`;
        saveBtn.disabled = false;
        statusEl.textContent = res.simulated
          ? `Simulation complete · ${res.bpm} BPM (preview only)`
          : `Estimate complete · ${res.bpm} BPM`;
      } else {
        statusEl.textContent = 'Signal too weak — try steady lighting or simulation preview';
        errorEl.textContent = 'Could not isolate enough pulse peaks. Cover the rear lens gently and retry.';
      }
    },
    onError: (msg) => {
      startCamBtn.disabled = false;
      startSimBtn.disabled = false;
      stopBtn.disabled = true;
      errorEl.textContent = msg;
      statusEl.textContent = 'Camera unavailable · Use Simulation Preview';
    }
  });

  startCamBtn.addEventListener('click', async () => {
    errorEl.textContent = '';
    saveBtn.disabled = true;
    startCamBtn.disabled = true;
    startSimBtn.disabled = true;
    stopBtn.disabled = false;
    const ok = await scanner.startCamera();
    if (!ok) {
      startCamBtn.disabled = false;
      startSimBtn.disabled = false;
      stopBtn.disabled = true;
    }
  });

  startSimBtn.addEventListener('click', () => {
    errorEl.textContent = '';
    saveBtn.disabled = true;
    startCamBtn.disabled = true;
    startSimBtn.disabled = true;
    stopBtn.disabled = false;
    const sampleBpm = 66 + Math.floor(Math.random() * 18); // realistic resting 66–83
    scanner.startSimulation(sampleBpm);
  });

  stopBtn.addEventListener('click', () => {
    scanner.stop();
    startCamBtn.disabled = false;
    startSimBtn.disabled = false;
    stopBtn.disabled = true;
    statusEl.textContent = 'Stopped';
  });

  saveBtn.addEventListener('click', async () => {
    if (!lastResult) return;
    if (!ctx.user) {
      showToast('Log in to save pulse check estimates to your account history.', 'error');
      ctx.navigate('/auth');
      return;
    }
    try {
      await api('/api/pulse-checks', {
        method: 'POST',
        body: JSON.stringify({
          bpm: lastResult.bpm,
          signal_quality: lastResult.signalQuality,
          duration_sec: lastResult.durationSec,
          is_simulated: lastResult.simulated
        })
      });
      saveBtn.disabled = true;
      showToast('Pulse estimate saved to your wellness history.', 'success');
      loadHistory();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  async function loadHistory() {
    if (!historyWrap || !ctx.user) return;
    try {
      const { checks } = await api('/api/pulse-checks');
      if (!checks.length) {
        historyWrap.innerHTML = `<div style="padding:20px; text-align:center; color:var(--ink-muted);">No saved pulse readings yet.</div>`;
        return;
      }
      historyWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>BPM (Estimate)</th>
              <th>Zone</th>
              <th>Signal Quality</th>
              <th>Source</th>
              <th>Recorded</th>
            </tr>
          </thead>
          <tbody>
            ${checks.map((c) => `
              <tr>
                <td class="mono" style="font-weight:700; font-size:1rem;">${c.bpm} BPM</td>
                <td><span class="tag ${c.zone === 'NORMAL' ? 'tag-teal' : c.zone === 'ELEVATED' ? 'tag-crimson' : 'tag-slate'}">${esc(c.zone)}</span></td>
                <td class="mono">${c.signal_quality}%</td>
                <td>${c.is_simulated ? '<span class="tag tag-amber">Simulated</span>' : '<span class="tag tag-teal">Camera PPG</span>'}</td>
                <td style="font-size:0.82rem; color:var(--ink-muted);">${formatTime(c.created_at)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch {
      // ignore
    }
  }

  loadHistory();

  // Clean up camera/torch when user navigates away
  el._cleanup = () => {
    if (scanner) scanner.stop();
  };

  return el;
}
