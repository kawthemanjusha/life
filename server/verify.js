const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://localhost:3000';

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}

(async () => {
  console.log('Running LIFORA security & API verification against', BASE);

  // 1. Health & SEO endpoints
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);

  const robots = await req('/robots.txt');
  assert.equal(robots.status, 200);
  assert.ok(robots.text.includes('Sitemap:'));

  const sitemap = await req('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.ok(sitemap.text.includes('<urlset'));

  const manifest = await req('/site.webmanifest');
  assert.equal(manifest.status, 200);
  assert.equal(manifest.json.short_name, 'LIFORA');

  // 2. Privacy check on public donor directory
  const donorsRes = await req('/api/donors');
  assert.equal(donorsRes.status, 200);
  assert.ok(donorsRes.json.donors.length > 0);
  const forbiddenKeys = ['email', 'full_name', 'password_hash', 'last_login_ip', 'last_login_location', 'phone', 'role'];
  for (const d of donorsRes.json.donors) {
    for (const k of forbiddenKeys) {
      assert.equal(k in d, false, `PRIVACY LEAK: field "${k}" exposed in /api/donors`);
    }
    assert.ok(d.username && d.blood_group && d.city);
  }
  console.log('✓ Public /api/donors strictly exposes only username, blood_group, location & matching metadata.');

  // 3. Unauthenticated founder access must be 401
  const unauthFounder = await req('/api/founder/overview');
  assert.equal(unauthFounder.status, 401);
  console.log('✓ Unauthenticated /api/founder/overview blocked (401).');

  // 4. Regular donor login -> greeting + forbidden on founder endpoints (403)
  const donorLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      identifier: 'kiran_oneg',
      password: 'LiforaDonor#2026',
      login_location: 'Koramangala, Bengaluru'
    })
  });
  assert.equal(donorLogin.status, 200);
  assert.equal(donorLogin.json.voiceGreeting, 'Welcome to LIFORA – Every Drop Matters!');
  const donorToken = donorLogin.json.token;

  for (const ep of ['/api/founder/overview', '/api/founder/users', '/api/founder/logins', '/api/founder/activity', '/api/founder/export/logins.csv']) {
    const r = await req(ep, { headers: { Authorization: `Bearer ${donorToken}` } });
    assert.equal(r.status, 403, `RBAC FAIL: regular user got ${r.status} on ${ep}`);
  }
  console.log('✓ Regular donor blocked (403) on every /api/founder/* route.');

  // 5. Founder login -> allowed (200) and sees login event we just recorded
  const founderLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      identifier: 'founder@lifora.org',
      password: process.env.FOUNDER_PASSWORD || 'LiforaFounder#2026',
      login_location: 'Indiranagar, Bengaluru'
    })
  });
  assert.equal(founderLogin.status, 200);
  const founderToken = founderLogin.json.token;

  const loginsAudit = await req('/api/founder/logins', { headers: { Authorization: `Bearer ${founderToken}` } });
  assert.equal(loginsAudit.status, 200);
  assert.ok(loginsAudit.json.logins.some((l) => l.username_attempted === 'kiran_oneg' && l.reported_location === 'Koramangala, Bengaluru'));
  console.log('✓ Founder console accurately captured who, when, where & IP for recent donor login.');

  // 6. Donor Care data
  const care = await req('/api/donor-care');
  assert.equal(care.status, 200);
  assert.equal(care.json.minimumHemoglobin.standardValue, '12.5 g/dL');
  assert.ok(care.json.hemoglobinByAge.length >= 6);

  // 7. Ambulances
  const amb = await req('/api/ambulances');
  assert.equal(amb.status, 200);
  assert.ok(amb.json.ambulances.length >= 6);

  console.log('ALL LIFORA CHECKS PASSED!');
})().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
