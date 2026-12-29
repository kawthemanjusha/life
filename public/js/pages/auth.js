import { t, getLang } from '../i18n/translations.js';
import { api, saveToken } from '../services/api.js';
import { playWelcomeGreeting } from '../services/voice.js';
import { esc, icons, showToast } from '../components/ui.js';

export function renderAuth(ctx) {
  const bloodGroups = ctx.meta?.bloodGroups || ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  const cities = ctx.meta?.cities || [];
  let mode = new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login';

  const el = document.createElement('div');
  el.className = 'auth-wrap';

  function draw() {
    el.innerHTML = `
      <div class="card auth-card">
        <div style="text-align:center; margin-bottom:20px;">
          <img src="/assets/lifora-mark.svg" alt="LIFORA logo" style="width:56px; height:56px; margin:0 auto 10px; animation: slowOrbit 18s linear infinite;" />
          <h1 style="font-size:1.55rem;">${mode === 'login' ? 'Sign in to LIFORA' : 'Join LIFORA as a Donor'}</h1>
          <p style="font-size:0.88rem; color:var(--ink-secondary); margin-top:4px;">${t('brandSub')}</p>
        </div>

        <div class="tabs" style="justify-content:center;">
          <button type="button" class="tab-btn ${mode === 'login' ? 'active' : ''}" data-mode="login">${t('login')}</button>
          <button type="button" class="tab-btn ${mode === 'register' ? 'active' : ''}" data-mode="register">${t('register')}</button>
        </div>

        ${mode === 'login' ? `
          <form id="login-form" class="form-grid">
            <div class="form-field full">
              <label class="form-label" for="login-id">Username or Email</label>
              <input id="login-id" name="identifier" class="input" placeholder="e.g., kiran_oneg or name@example.org" required autocomplete="username" />
            </div>
            <div class="form-field full">
              <label class="form-label" for="login-pw">Password</label>
              <input id="login-pw" name="password" type="password" class="input" placeholder="Enter your password" required autocomplete="current-password" />
            </div>
            <div class="form-field full">
              <label class="form-label" for="login-loc">Area / Location (optional, logged for security)</label>
              <input id="login-loc" name="login_location" class="input" placeholder="e.g., Indiranagar, Bengaluru" />
            </div>
            <div class="form-field full">
              <button type="submit" class="btn btn-primary btn-block">${icons('check', 16)} ${t('login')}</button>
            </div>
          </form>

          <div class="demo-hint">
            <strong>Quick Test Accounts:</strong> Evaluate both privacy-restricted regular donor access and Founder-only audit console.
            <div class="demo-hint-btns">
              <button type="button" class="btn btn-secondary btn-sm" id="fill-donor">Fill Donor (@kiran_oneg)</button>
              <button type="button" class="btn btn-teal btn-sm" id="fill-founder">Fill Founder Account</button>
            </div>
          </div>
        ` : `
          <form id="register-form" class="form-grid">
            <div class="form-field">
              <label class="form-label">Public Username</label>
              <input name="username" class="input" placeholder="e.g., maya_donor" pattern="[a-zA-Z0-9_]{3,28}" required />
            </div>
            <div class="form-field">
              <label class="form-label">Blood Group</label>
              <select name="blood_group" class="select" required>
                ${bloodGroups.map((bg) => `<option value="${bg}">${bg}</option>`).join('')}
              </select>
            </div>
            <div class="form-field full">
              <label class="form-label">Full Name (private — Founder only)</label>
              <input name="full_name" class="input" placeholder="Your real name" required />
            </div>
            <div class="form-field full">
              <label class="form-label">Email Address (private — Founder only)</label>
              <input name="email" type="email" class="input" placeholder="you@example.org" required />
            </div>
            <div class="form-field">
              <label class="form-label">City</label>
              <select name="city" class="select">
                ${cities.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label class="form-label">Area / Locality</label>
              <input name="area" class="input" placeholder="e.g., Koramangala" required />
            </div>
            <div class="form-field">
              <label class="form-label">Last Donated (optional)</label>
              <input name="last_donated_date" type="date" class="input" />
            </div>
            <div class="form-field">
              <label class="form-label">Password</label>
              <input name="password" type="password" minlength="6" class="input" placeholder="Min. 6 characters" required />
            </div>
            <div class="form-field full">
              <div class="notice notice-teal" style="font-size:0.8rem;">
                ${icons('shield', 16)}
                <div>Other users only ever see your <strong>username</strong>, <strong>blood group</strong>, and <strong>location</strong>.</div>
              </div>
            </div>
            <div class="form-field full">
              <button type="submit" class="btn btn-primary btn-block">${icons('drop', 16)} Create Donor Account</button>
            </div>
          </form>
        `}
      </div>
    `;

    el.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        draw();
      });
    });

    if (mode === 'login') {
      el.querySelector('#fill-donor').addEventListener('click', () => {
        el.querySelector('#login-id').value = 'kiran_oneg';
        el.querySelector('#login-pw').value = 'LiforaDonor#2026';
        el.querySelector('#login-loc').value = 'Koramangala, Bengaluru';
      });
      el.querySelector('#fill-founder').addEventListener('click', () => {
        el.querySelector('#login-id').value = 'founder@lifora.org';
        el.querySelector('#login-pw').value = 'LiforaFounder#2026';
        el.querySelector('#login-loc').value = 'Indiranagar, Bengaluru';
      });

      el.querySelector('#login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const btn = e.target.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          const data = await api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({
              identifier: fd.get('identifier'),
              password: fd.get('password'),
              login_location: fd.get('login_location')
            })
          });
          saveToken(data.token);
          ctx.setUser(data.user);
          // Play cute welcome voice greeting immediately after login!
          const phrase = data.voiceGreeting || 'Welcome to LIFORA – Every Drop Matters!';
          playWelcomeGreeting(phrase);
          showToast(`🔊 ${phrase}`, 'greeting', 6500);
          ctx.navigate(data.user.role === 'FOUNDER' ? '/founder' : '/donors');
        } catch (err) {
          btn.disabled = false;
          showToast(err.message, 'error');
        }
      });
    } else {
      el.querySelector('#register-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const btn = e.target.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          const data = await api('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({
              username: fd.get('username'),
              full_name: fd.get('full_name'),
              email: fd.get('email'),
              password: fd.get('password'),
              blood_group: fd.get('blood_group'),
              city: fd.get('city'),
              area: fd.get('area'),
              last_donated_date: fd.get('last_donated_date') || null,
              preferred_lang: getLang()
            })
          });
          saveToken(data.token);
          ctx.setUser(data.user);
          const phrase = data.voiceGreeting || 'Welcome to LIFORA – Every Drop Matters!';
          playWelcomeGreeting(phrase);
          showToast(`🔊 ${phrase}`, 'greeting', 6500);
          ctx.navigate('/donors');
        } catch (err) {
          btn.disabled = false;
          showToast(err.message, 'error');
        }
      });
    }
  }

  draw();
  return el;
}
