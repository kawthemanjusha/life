const path = require('node:path');
const express = require('express');
const {
  PORT,
  PUBLIC_BASE_URL,
  BLOOD_GROUPS,
  COMPATIBLE_DONORS,
  CAN_DONATE_TO,
  CITIES,
  SUPPORTED_LANGS
} = require('./config');
const { db, logActivity, cityCoords } = require('./db');
const {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  parseCookies,
  getClientIp,
  parseUserAgent,
  haversineKm,
  sanitizeText,
  escapeCsvCell,
  createRateLimiter
} = require('./security');
const { DONOR_CARE_DATA } = require('./donorCareData');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  next();
});

const authLimiter = createRateLimiter({ windowMs: 60_000, max: 35 });

// Helper: extract authenticated user from HttpOnly cookie or Bearer token
function resolveUser(req) {
  let token = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies.lifora_token || null;
  }
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload || !payload.uid) return null;
  const user = db.prepare(`
    SELECT id, username, full_name, email, role, blood_group, city, area, lat, lng,
           is_available, last_donated_date, preferred_lang, status, created_at, last_login_at
    FROM users WHERE id = ?
  `).get(payload.uid);
  if (!user || user.status !== 'ACTIVE') return null;
  return user;
}

function attachUser(req, _res, next) {
  req.user = resolveUser(req);
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required. Please log in.' });
  next();
}

function requireFounder(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  if (req.user.role !== 'FOUNDER') {
    logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'UNAUTHORIZED_FOUNDER_ACCESS',
      category: 'SECURITY',
      summary: `Regular user @${req.user.username} attempted to access Founder-only endpoint ${req.path}`,
      ip: getClientIp(req),
      location: `${req.user.area}, ${req.user.city}`
    });
    return res.status(403).json({ error: 'Forbidden: Founder access only.' });
  }
  next();
}

function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `lifora_token=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 7}`
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAuthCookie(res) {
  res.setHeader('Set-Cookie', 'lifora_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function monthsSince(dateStr) {
  if (!dateStr) return null;
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return null;
  const diffDays = (Date.now() - dt.getTime()) / (1000 * 60 * 60 * 24);
  return Math.max(0, Math.round((diffDays / 30.4) * 10) / 10);
}

// Privacy-enforced public donor serializer (NO email, NO full name, NO IP, NO phone, NO login history)
function toPublicDonor(row, refLat, refLng, recipientBloodGroup) {
  const distanceKm = (refLat !== null && refLng !== null && row.lat !== null && row.lng !== null)
    ? haversineKm(refLat, refLng, Number(row.lat), Number(row.lng))
    : null;
  const compatibleSet = recipientBloodGroup && COMPATIBLE_DONORS[recipientBloodGroup]
    ? COMPATIBLE_DONORS[recipientBloodGroup]
    : null;
  return {
    id: row.id,
    username: row.username,
    blood_group: row.blood_group,
    city: row.city,
    area: row.area,
    lat: row.lat,
    lng: row.lng,
    is_available: Boolean(row.is_available),
    last_donated_months: monthsSince(row.last_donated_date),
    distance_km: distanceKm,
    is_compatible: compatibleSet ? compatibleSet.includes(row.blood_group) : true
  };
}

function toSafeSelfUser(user) {
  return {
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    blood_group: user.blood_group,
    city: user.city,
    area: user.area,
    lat: user.lat,
    lng: user.lng,
    is_available: Boolean(user.is_available),
    last_donated_date: user.last_donated_date,
    preferred_lang: user.preferred_lang,
    last_login_at: user.last_login_at
  };
}

app.use(attachUser);

// -------------------- SEO Endpoints (Google Search Visibility) --------------------
app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /founder',
      `Sitemap: ${PUBLIC_BASE_URL}/sitemap.xml`
    ].join('\n')
  );
});

app.get('/sitemap.xml', (_req, res) => {
  const routes = ['', '/donors', '/emergency', '/ambulance', '/donor-care', '/pulse-check'];
  const today = new Date().toISOString().split('T')[0];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((r, i) => `  <url>
    <loc>${PUBLIC_BASE_URL}${r}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${r === '/emergency' || r === '/donors' ? 'hourly' : 'weekly'}</changefreq>
    <priority>${i === 0 ? '1.0' : '0.8'}</priority>
  </url>`).join('\n')}
</urlset>`;
  res.type('application/xml').send(xml);
});

app.get('/site.webmanifest', (_req, res) => {
  res.json({
    name: 'LIFORA — Community Blood Donor Registry',
    short_name: 'LIFORA',
    description: 'Every Drop Matters. Find eligible local blood donors, send emergency requests, dispatch cold-chain ambulances, explore donor care, and run a Smart Pulse Check.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FBF9F8',
    theme_color: '#C81E3A',
    icons: [
      { src: '/assets/lifora-mark.svg', sizes: 'any', type: 'image/svg+xml' }
    ]
  });
});

// -------------------- Public Health & Meta --------------------
app.get('/api/health', (_req, res) => {
  const donorCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'USER' AND status = 'ACTIVE'").get().c;
  const openRequests = db.prepare("SELECT COUNT(*) as c FROM blood_requests WHERE status = 'OPEN'").get().c;
  res.json({ ok: true, app: 'LIFORA', donors: donorCount, openRequests });
});

app.get('/api/meta/config', (_req, res) => {
  const stats = {
    totalDonors: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'USER' AND status = 'ACTIVE'").get().c,
    availableDonors: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'USER' AND status = 'ACTIVE' AND is_available = 1").get().c,
    activeAmbulances: db.prepare("SELECT COUNT(*) as c FROM ambulances WHERE status = 'AVAILABLE'").get().c,
    openRequests: db.prepare("SELECT COUNT(*) as c FROM blood_requests WHERE status = 'OPEN'").get().c,
    fulfilledRequests: db.prepare("SELECT COUNT(*) as c FROM blood_requests WHERE status = 'FULFILLED'").get().c,
    citiesCovered: CITIES.length
  };
  res.json({
    bloodGroups: BLOOD_GROUPS,
    compatibleDonors: COMPATIBLE_DONORS,
    canDonateTo: CAN_DONATE_TO,
    cities: CITIES,
    languages: SUPPORTED_LANGS,
    stats
  });
});

app.get('/api/donor-care', (_req, res) => {
  res.json(DONOR_CARE_DATA);
});

// -------------------- Auth Routes --------------------
app.post('/api/auth/register', authLimiter, (req, res) => {
  const username = sanitizeText(req.body?.username, 32).replace(/^@/, '').toLowerCase();
  const fullName = sanitizeText(req.body?.full_name, 80);
  const email = sanitizeText(req.body?.email, 120).toLowerCase();
  const password = String(req.body?.password || '');
  const bloodGroup = sanitizeText(req.body?.blood_group, 4).toUpperCase();
  const city = sanitizeText(req.body?.city, 60) || 'Bengaluru';
  const area = sanitizeText(req.body?.area, 80) || 'Central';
  const lastDonated = sanitizeText(req.body?.last_donated_date, 16) || null;
  const preferredLang = SUPPORTED_LANGS.includes(req.body?.preferred_lang) ? req.body.preferred_lang : 'en';

  if (!/^[a-z0-9_]{3,28}$/.test(username)) {
    return res.status(400).json({ error: 'Username must be 3–28 characters using letters, numbers, or underscores.' });
  }
  if (fullName.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (!BLOOD_GROUPS.includes(bloodGroup)) return res.status(400).json({ error: 'Please select a valid blood group.' });

  const exists = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
  if (exists) return res.status(409).json({ error: 'Username or email is already registered.' });

  const baseCity = cityCoords(city);
  const lat = typeof req.body?.lat === 'number' ? req.body.lat : baseCity.lat + (Math.random() - 0.5) * 0.04;
  const lng = typeof req.body?.lng === 'number' ? req.body.lng : baseCity.lng + (Math.random() - 0.5) * 0.04;
  const ip = getClientIp(req);
  const ua = req.headers['user-agent'] || '';
  const { browser, os, device } = parseUserAgent(ua);
  const locationLabel = sanitizeText(req.body?.login_location, 120) || `${area}, ${city}`;

  const info = db.prepare(`
    INSERT INTO users (username, full_name, email, password_hash, role, blood_group, city, area, lat, lng, is_available, last_donated_date, preferred_lang, last_login_at, last_login_ip, last_login_location)
    VALUES (?, ?, ?, ?, 'USER', ?, ?, ?, ?, ?, 1, ?, ?, datetime('now'), ?, ?)
  `).run(username, fullName, email, hashPassword(password), bloodGroup, city, area, Number(lat.toFixed(4)), Number(lng.toFixed(4)), lastDonated, preferredLang, ip, locationLabel);

  const uid = Number(info.lastInsertRowid);

  db.prepare(`
    INSERT INTO login_events (user_id, username_attempted, success, ip_address, reported_location, geo_city, geo_region, geo_country, lat, lng, user_agent, browser, os, device)
    VALUES (?, ?, 1, ?, ?, ?, ?, 'India', ?, ?, ?, ?, ?, ?)
  `).run(uid, username, ip, locationLabel, city, baseCity.state, Number(lat.toFixed(4)), Number(lng.toFixed(4)), ua, browser, os, device);

  logActivity({
    userId: uid,
    username,
    action: 'USER_REGISTERED',
    category: 'AUTH',
    summary: `New donor @${username} (${bloodGroup}) registered in ${area}, ${city}`,
    ip,
    location: locationLabel
  });

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message)
    VALUES (?, 'WELCOME', 'Welcome to LIFORA', 'Thank you for joining the community blood donor registry. Every Drop Matters!')
  `).run(uid);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  const token = signToken({ uid: user.id, role: user.role });
  setAuthCookie(res, token);
  res.status(201).json({
    user: toSafeSelfUser(user),
    token,
    voiceGreeting: 'Welcome to LIFORA – Every Drop Matters!'
  });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const identifier = sanitizeText(req.body?.identifier || req.body?.email || req.body?.username, 120).toLowerCase().replace(/^@/, '');
  const password = String(req.body?.password || '');
  const ip = getClientIp(req);
  const ua = req.headers['user-agent'] || '';
  const { browser, os, device } = parseUserAgent(ua);
  const clientLat = typeof req.body?.lat === 'number' && !Number.isNaN(req.body.lat) ? req.body.lat : null;
  const clientLng = typeof req.body?.lng === 'number' && !Number.isNaN(req.body.lng) ? req.body.lng : null;
  const reportedLocation = sanitizeText(req.body?.login_location, 120) || null;

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Please enter your username/email and password.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?').get(identifier, identifier);
  if (!user || !verifyPassword(password, user.password_hash)) {
    db.prepare(`
      INSERT INTO login_events (user_id, username_attempted, success, ip_address, reported_location, geo_city, geo_region, geo_country, lat, lng, user_agent, browser, os, device, failure_reason)
      VALUES (?, ?, 0, ?, ?, 'Unknown', 'Unknown', 'Unknown', ?, ?, ?, ?, ?, ?, ?)
    `).run(user ? user.id : null, identifier, ip, reportedLocation || 'Unverified IP', clientLat, clientLng, ua, browser, os, device, user ? 'Invalid password' : 'User not found');

    logActivity({
      userId: user ? user.id : null,
      username: identifier,
      action: 'LOGIN_FAILED',
      category: 'SECURITY',
      summary: `Failed login attempt for "${identifier}" from ${ip} (${browser} on ${os})`,
      ip,
      location: reportedLocation || 'Unverified IP'
    });
    return res.status(401).json({ error: 'Invalid credentials. Please check your username/email and password.' });
  }

  if (user.status !== 'ACTIVE') {
    return res.status(403).json({ error: 'This account has been suspended by the Founder.' });
  }

  const baseCity = cityCoords(user.city);
  const locationLabel = reportedLocation || `${user.area}, ${user.city}`;
  const geoLabel = `${user.city}, ${baseCity.state}, IN`;
  const finalLoc = reportedLocation ? `${reportedLocation} (${user.city})` : geoLabel;

  db.prepare(`
    UPDATE users SET last_login_at = datetime('now'), last_login_ip = ?, last_login_location = ? WHERE id = ?
  `).run(ip, finalLoc, user.id);

  db.prepare(`
    INSERT INTO login_events (user_id, username_attempted, success, ip_address, reported_location, geo_city, geo_region, geo_country, lat, lng, user_agent, browser, os, device)
    VALUES (?, ?, 1, ?, ?, ?, ?, 'India', ?, ?, ?, ?, ?, ?)
  `).run(user.id, user.username, ip, locationLabel, user.city, baseCity.state, clientLat ?? user.lat, clientLng ?? user.lng, ua, browser, os, device);

  logActivity({
    userId: user.id,
    username: user.username,
    action: user.role === 'FOUNDER' ? 'FOUNDER_LOGIN' : 'USER_LOGIN',
    category: 'AUTH',
    summary: `@${user.username} logged in from ${locationLabel} (${device} · ${browser} / ${os})`,
    ip,
    location: finalLoc
  });

  const token = signToken({ uid: user.id, role: user.role });
  setAuthCookie(res, token);
  const refreshed = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({
    user: toSafeSelfUser(refreshed),
    token,
    voiceGreeting: 'Welcome to LIFORA – Every Drop Matters!'
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.user) {
    logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'USER_LOGOUT',
      category: 'AUTH',
      summary: `@${req.user.username} logged out`,
      ip: getClientIp(req),
      location: `${req.user.area}, ${req.user.city}`
    });
  }
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: toSafeSelfUser(req.user) });
});

app.put('/api/auth/profile', requireAuth, (req, res) => {
  const bloodGroup = req.body?.blood_group ? sanitizeText(req.body.blood_group, 4).toUpperCase() : req.user.blood_group;
  if (!BLOOD_GROUPS.includes(bloodGroup)) return res.status(400).json({ error: 'Invalid blood group.' });
  const city = sanitizeText(req.body?.city, 60) || req.user.city;
  const area = sanitizeText(req.body?.area, 80) || req.user.area;
  const isAvailable = typeof req.body?.is_available === 'boolean' ? (req.body.is_available ? 1 : 0) : req.user.is_available;
  const lastDonated = req.body?.last_donated_date !== undefined ? sanitizeText(req.body.last_donated_date, 16) || null : req.user.last_donated_date;
  const preferredLang = SUPPORTED_LANGS.includes(req.body?.preferred_lang) ? req.body.preferred_lang : req.user.preferred_lang;
  const baseCity = cityCoords(city);
  const lat = typeof req.body?.lat === 'number' ? req.body.lat : (city !== req.user.city ? baseCity.lat : req.user.lat);
  const lng = typeof req.body?.lng === 'number' ? req.body.lng : (city !== req.user.city ? baseCity.lng : req.user.lng);

  db.prepare(`
    UPDATE users SET blood_group = ?, city = ?, area = ?, lat = ?, lng = ?, is_available = ?, last_donated_date = ?, preferred_lang = ?
    WHERE id = ?
  `).run(bloodGroup, city, area, lat, lng, isAvailable, lastDonated, preferredLang, req.user.id);

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'PROFILE_UPDATED',
    category: 'USER',
    summary: `@${req.user.username} updated donor profile (${bloodGroup}, ${area}, ${city}, ${isAvailable ? 'Available' : 'Paused'})`,
    ip: getClientIp(req),
    location: `${area}, ${city}`
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: toSafeSelfUser(updated) });
});

// -------------------- Privacy-First Public Donor Directory --------------------
app.get('/api/donors', (req, res) => {
  const bloodGroup = sanitizeText(req.query.blood_group, 4).toUpperCase();
  const matchMode = req.query.match === 'compatible' ? 'compatible' : 'exact';
  const city = sanitizeText(req.query.city, 60);
  const search = sanitizeText(req.query.q, 60).toLowerCase();
  const availableOnly = req.query.available !== 'false';
  const radiusKm = Number(req.query.radius_km) || 0;
  const refLat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
  const refLng = req.query.lng !== undefined && req.query.lng !== '' ? Number(req.query.lng) : null;

  // SELECT ONLY privacy-safe columns — NEVER email, full_name, password_hash, IP, login history
  let sql = `
    SELECT id, username, blood_group, city, area, lat, lng, is_available, last_donated_date
    FROM users
    WHERE role = 'USER' AND status = 'ACTIVE'
  `;
  const params = [];

  if (availableOnly) {
    sql += ' AND is_available = 1';
  }
  if (bloodGroup && BLOOD_GROUPS.includes(bloodGroup)) {
    if (matchMode === 'compatible') {
      const allowed = COMPATIBLE_DONORS[bloodGroup];
      sql += ` AND blood_group IN (${allowed.map(() => '?').join(',')})`;
      params.push(...allowed);
    } else {
      sql += ' AND blood_group = ?';
      params.push(bloodGroup);
    }
  }
  if (city && city !== 'ALL') {
    sql += ' AND LOWER(city) = LOWER(?)';
    params.push(city);
  }
  if (search) {
    sql += ' AND (LOWER(username) LIKE ? OR LOWER(area) LIKE ? OR LOWER(city) LIKE ?)';
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  const rows = db.prepare(sql).all(...params);
  let donors = rows.map((r) => toPublicDonor(r, refLat, refLng, bloodGroup && BLOOD_GROUPS.includes(bloodGroup) ? bloodGroup : null));

  if (radiusKm > 0 && refLat !== null && refLng !== null) {
    donors = donors.filter((d) => d.distance_km === null || d.distance_km <= radiusKm);
  }
  donors.sort((a, b) => {
    if (a.distance_km !== null && b.distance_km !== null) return a.distance_km - b.distance_km;
    if (a.is_available !== b.is_available) return a.is_available ? -1 : 1;
    return a.username.localeCompare(b.username);
  });

  if (req.user && (bloodGroup || city || search)) {
    logActivity({
      userId: req.user.id,
      username: req.user.username,
      action: 'DONOR_SEARCH',
      category: 'DIRECTORY',
      summary: `Searched donors (group=${bloodGroup || 'ALL'}, mode=${matchMode}, city=${city || 'ALL'}, results=${donors.length})`,
      ip: getClientIp(req),
      location: `${req.user.area}, ${req.user.city}`
    });
  }

  res.json({ donors, count: donors.length });
});

// -------------------- Blood Requests & Eligible Donor Notifications --------------------
app.get('/api/requests', (req, res) => {
  const statusFilter = sanitizeText(req.query.status, 16).toUpperCase();
  const city = sanitizeText(req.query.city, 60);
  let sql = `
    SELECT br.id, br.blood_group, br.units_needed, br.urgency, br.hospital_name, br.city, br.area,
           br.radius_km, br.note, br.is_broadcast, br.status, br.matched_count, br.created_at, br.updated_at,
           br.requester_id, br.target_donor_id,
           ru.username AS requester_username,
           tu.username AS target_donor_username
    FROM blood_requests br
    JOIN users ru ON ru.id = br.requester_id
    LEFT JOIN users tu ON tu.id = br.target_donor_id
    WHERE 1=1
  `;
  const params = [];
  if (['OPEN', 'ACCEPTED', 'FULFILLED', 'CANCELLED'].includes(statusFilter)) {
    sql += ' AND br.status = ?';
    params.push(statusFilter);
  }
  if (city && city !== 'ALL') {
    sql += ' AND LOWER(br.city) = LOWER(?)';
    params.push(city);
  }
  sql += " ORDER BY CASE br.urgency WHEN 'CRITICAL' THEN 1 WHEN 'URGENT' THEN 2 ELSE 3 END, br.created_at DESC LIMIT 60";

  const rows = db.prepare(sql).all(...params);
  const myResponses = req.user
    ? new Map(db.prepare('SELECT request_id, status FROM request_responses WHERE donor_id = ?').all(req.user.id).map((r) => [r.request_id, r.status]))
    : new Map();

  const requests = rows.map((r) => ({
    id: r.id,
    blood_group: r.blood_group,
    units_needed: r.units_needed,
    urgency: r.urgency,
    hospital_name: r.hospital_name,
    city: r.city,
    area: r.area,
    radius_km: r.radius_km,
    note: r.note,
    is_broadcast: Boolean(r.is_broadcast),
    status: r.status,
    matched_count: r.matched_count,
    requester_username: r.requester_username,
    target_donor_username: r.target_donor_username || null,
    is_mine: req.user ? r.requester_id === req.user.id : false,
    my_response: myResponses.get(r.id) || null,
    created_at: r.created_at
  }));

  res.json({ requests });
});

app.post('/api/requests', requireAuth, (req, res) => {
  const bloodGroup = sanitizeText(req.body?.blood_group, 4).toUpperCase();
  const units = Math.max(1, Math.min(10, Number(req.body?.units_needed) || 1));
  const urgency = ['CRITICAL', 'URGENT', 'STANDARD'].includes(String(req.body?.urgency).toUpperCase())
    ? String(req.body.urgency).toUpperCase()
    : 'URGENT';
  const hospital = sanitizeText(req.body?.hospital_name, 140);
  const city = sanitizeText(req.body?.city, 60) || req.user.city;
  const area = sanitizeText(req.body?.area, 80) || req.user.area;
  const radiusKm = Math.max(5, Math.min(150, Number(req.body?.radius_km) || 35));
  const note = sanitizeText(req.body?.note, 400);
  const targetDonorId = req.body?.target_donor_id ? Number(req.body.target_donor_id) : null;
  const isBroadcast = !targetDonorId;

  if (!BLOOD_GROUPS.includes(bloodGroup)) return res.status(400).json({ error: 'Please select a valid blood group.' });
  if (hospital.length < 2) return res.status(400).json({ error: 'Please provide the hospital or clinic name.' });

  const baseCity = cityCoords(city);
  const reqLat = typeof req.body?.lat === 'number' ? req.body.lat : baseCity.lat;
  const reqLng = typeof req.body?.lng === 'number' ? req.body.lng : baseCity.lng;

  let eligibleDonors = [];
  if (targetDonorId) {
    const d = db.prepare("SELECT id, username, blood_group, city, area, lat, lng FROM users WHERE id = ? AND role = 'USER' AND status = 'ACTIVE'").get(targetDonorId);
    if (!d) return res.status(404).json({ error: 'Selected donor not found.' });
    eligibleDonors = [d];
  } else {
    const compat = COMPATIBLE_DONORS[bloodGroup];
    const candidates = db.prepare(`
      SELECT id, username, blood_group, city, area, lat, lng
      FROM users
      WHERE role = 'USER' AND status = 'ACTIVE' AND is_available = 1 AND id != ?
        AND blood_group IN (${compat.map(() => '?').join(',')})
    `).all(req.user.id, ...compat);

    eligibleDonors = candidates.filter((d) => {
      if (d.city.toLowerCase() === city.toLowerCase()) return true;
      const dist = haversineKm(reqLat, reqLng, Number(d.lat), Number(d.lng));
      return dist !== null && dist <= radiusKm;
    });
  }

  const info = db.prepare(`
    INSERT INTO blood_requests (requester_id, target_donor_id, blood_group, units_needed, urgency, hospital_name, city, area, lat, lng, radius_km, note, is_broadcast, status, matched_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
  `).run(req.user.id, targetDonorId, bloodGroup, units, urgency, hospital, city, area, reqLat, reqLng, radiusKm, note, isBroadcast ? 1 : 0, eligibleDonors.length);

  const requestId = Number(info.lastInsertRowid);
  const insertResp = db.prepare('INSERT OR IGNORE INTO request_responses (request_id, donor_id, status, message) VALUES (?, ?, ?, ?)');
  const insertNotif = db.prepare('INSERT INTO notifications (user_id, type, title, message, ref_id) VALUES (?, ?, ?, ?, ?)');

  for (const donor of eligibleDonors) {
    insertResp.run(requestId, donor.id, 'NOTIFIED', isBroadcast ? `Compatible ${donor.blood_group} donor within ${radiusKm}km` : 'Direct donation request');
    insertNotif.run(
      donor.id,
      urgency === 'CRITICAL' ? 'EMERGENCY_REQUEST' : 'DONATION_REQUEST',
      `${urgency}: ${bloodGroup} Blood Request in ${city}`,
      `@${req.user.username} requested ${units} unit(s) of ${bloodGroup} at ${hospital} (${area}, ${city}).`,
      requestId
    );
  }

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: isBroadcast ? 'EMERGENCY_BROADCAST_SENT' : 'DIRECT_REQUEST_SENT',
    category: 'REQUEST',
    summary: `@${req.user.username} sent ${urgency} ${bloodGroup} (${units}u) request for ${hospital}, ${city} → ${eligibleDonors.length} donor(s) notified`,
    metadata: { requestId, bloodGroup, units, urgency, matchedCount: eligibleDonors.length },
    ip: getClientIp(req),
    location: `${area}, ${city}`
  });

  res.status(201).json({
    id: requestId,
    matched_count: eligibleDonors.length,
    notified_usernames: eligibleDonors.map((d) => d.username)
  });
});

app.post('/api/requests/:id/respond', requireAuth, (req, res) => {
  const requestId = Number(req.params.id);
  const decision = req.body?.decision === 'ACCEPTED' ? 'ACCEPTED' : 'DECLINED';
  const message = sanitizeText(req.body?.message, 250);
  const request = db.prepare('SELECT * FROM blood_requests WHERE id = ?').get(requestId);
  if (!request) return res.status(404).json({ error: 'Blood request not found.' });

  db.prepare(`
    INSERT INTO request_responses (request_id, donor_id, status, message, responded_at)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(request_id, donor_id) DO UPDATE SET status = excluded.status, message = excluded.message, responded_at = datetime('now')
  `).run(requestId, req.user.id, decision, message);

  if (decision === 'ACCEPTED') {
    if (request.status === 'OPEN') {
      db.prepare("UPDATE blood_requests SET status = 'ACCEPTED', updated_at = datetime('now') WHERE id = ?").run(requestId);
    }
    db.prepare(`
      INSERT INTO notifications (user_id, type, title, message, ref_id)
      VALUES (?, 'REQUEST_ACCEPTED', ?, ?, ?)
    `).run(
      request.requester_id,
      `@${req.user.username} accepted your ${request.blood_group} request`,
      `Eligible donor @${req.user.username} (${req.user.blood_group}, ${req.user.area}) responded: ${message || 'Ready to coordinate donation.'}`,
      requestId
    );
  }

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: `REQUEST_${decision}`,
    category: 'REQUEST',
    summary: `@${req.user.username} ${decision.toLowerCase()} blood request #${requestId} (${request.blood_group} at ${request.hospital_name})`,
    ip: getClientIp(req),
    location: `${req.user.area}, ${req.user.city}`
  });

  res.json({ ok: true, status: decision });
});

app.patch('/api/requests/:id/status', requireAuth, (req, res) => {
  const requestId = Number(req.params.id);
  const status = sanitizeText(req.body?.status, 16).toUpperCase();
  if (!['OPEN', 'ACCEPTED', 'FULFILLED', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  const request = db.prepare('SELECT * FROM blood_requests WHERE id = ?').get(requestId);
  if (!request) return res.status(404).json({ error: 'Request not found.' });
  if (request.requester_id !== req.user.id && req.user.role !== 'FOUNDER') {
    return res.status(403).json({ error: 'Only the requester or Founder can update this request.' });
  }
  db.prepare("UPDATE blood_requests SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, requestId);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'REQUEST_STATUS_UPDATED',
    category: 'REQUEST',
    summary: `Request #${requestId} status updated to ${status}`,
    ip: getClientIp(req),
    location: `${req.user.area}, ${req.user.city}`
  });
  res.json({ ok: true, status });
});

// -------------------- Notifications --------------------
app.get('/api/notifications', requireAuth, (req, res) => {
  const items = db.prepare(`
    SELECT id, type, title, message, ref_id, is_read, created_at
    FROM notifications WHERE user_id = ?
    ORDER BY created_at DESC LIMIT 30
  `).all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user.id).c;
  res.json({ notifications: items.map((n) => ({ ...n, is_read: Boolean(n.is_read) })), unread });
});

app.post('/api/notifications/read', requireAuth, (req, res) => {
  const id = req.body?.id ? Number(req.body.id) : null;
  if (id) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user.id);
  } else {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  }
  res.json({ ok: true });
});

// -------------------- Ambulance & Cold-Chain Transport --------------------
app.get('/api/ambulances', (req, res) => {
  const city = sanitizeText(req.query.city, 60);
  let sql = 'SELECT * FROM ambulances';
  const params = [];
  if (city && city !== 'ALL') {
    sql += ' WHERE LOWER(city) = LOWER(?)';
    params.push(city);
  }
  sql += " ORDER BY CASE status WHEN 'AVAILABLE' THEN 1 WHEN 'ON_DISPATCH' THEN 2 ELSE 3 END, eta_mins ASC";
  const units = db.prepare(sql).all(...params).map((a) => ({
    ...a,
    has_cold_chain: Boolean(a.has_cold_chain)
  }));
  res.json({ ambulances: units });
});

app.get('/api/dispatches', requireAuth, (req, res) => {
  const isFounder = req.user.role === 'FOUNDER';
  const rows = isFounder
    ? db.prepare(`
        SELECT d.*, a.callsign, a.service_name, a.agent_name, a.vehicle_type, a.phone AS agent_phone, u.username AS requester_username
        FROM dispatch_requests d
        LEFT JOIN ambulances a ON a.id = d.ambulance_id
        JOIN users u ON u.id = d.requester_id
        ORDER BY d.created_at DESC LIMIT 40
      `).all()
    : db.prepare(`
        SELECT d.*, a.callsign, a.service_name, a.agent_name, a.vehicle_type, a.phone AS agent_phone, u.username AS requester_username
        FROM dispatch_requests d
        LEFT JOIN ambulances a ON a.id = d.ambulance_id
        JOIN users u ON u.id = d.requester_id
        WHERE d.requester_id = ?
        ORDER BY d.created_at DESC LIMIT 20
      `).all(req.user.id);
  res.json({ dispatches: rows });
});

app.post('/api/dispatches', requireAuth, (req, res) => {
  const ambulanceId = req.body?.ambulance_id ? Number(req.body.ambulance_id) : null;
  const bloodGroup = sanitizeText(req.body?.blood_group, 4).toUpperCase();
  const units = Math.max(1, Math.min(20, Number(req.body?.units) || 1));
  const pickup = sanitizeText(req.body?.pickup_location, 160);
  const dropoff = sanitizeText(req.body?.dropoff_hospital, 160);
  const city = sanitizeText(req.body?.city, 60) || req.user.city;
  const urgency = ['CRITICAL', 'URGENT', 'STANDARD'].includes(String(req.body?.urgency).toUpperCase())
    ? String(req.body.urgency).toUpperCase()
    : 'CRITICAL';
  const notes = sanitizeText(req.body?.notes, 300);

  if (!BLOOD_GROUPS.includes(bloodGroup)) return res.status(400).json({ error: 'Select a valid blood group.' });
  if (pickup.length < 2 || dropoff.length < 2) {
    return res.status(400).json({ error: 'Please specify both pickup and destination hospital locations.' });
  }

  let amb = null;
  if (ambulanceId) {
    amb = db.prepare('SELECT * FROM ambulances WHERE id = ?').get(ambulanceId);
  }
  const initialStatus = amb ? 'ASSIGNED' : 'REQUESTED';
  const info = db.prepare(`
    INSERT INTO dispatch_requests (requester_id, ambulance_id, blood_group, units, pickup_location, dropoff_hospital, city, urgency, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, amb ? amb.id : null, bloodGroup, units, pickup, dropoff, city, urgency, initialStatus, notes);

  if (amb && amb.status === 'AVAILABLE') {
    db.prepare("UPDATE ambulances SET status = 'ON_DISPATCH' WHERE id = ?").run(amb.id);
  }

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'AMBULANCE_DISPATCHED',
    category: 'TRANSPORT',
    summary: `Dispatched ${amb ? amb.callsign : 'next available unit'} for ${units}u ${bloodGroup} (${pickup} → ${dropoff})`,
    ip: getClientIp(req),
    location: `${city}`
  });

  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, ref_id)
    VALUES (?, 'DISPATCH_CREATED', 'Ambulance Transport Requested', ?, ?)
  `).run(req.user.id, `${amb ? amb.service_name + ' (' + amb.callsign + ')' : 'Dispatch queue'} assigned for ${units}u ${bloodGroup} to ${dropoff}.`, Number(info.lastInsertRowid));

  res.status(201).json({ id: Number(info.lastInsertRowid), status: initialStatus, ambulance: amb });
});

app.patch('/api/dispatches/:id/status', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const status = sanitizeText(req.body?.status, 16).toUpperCase();
  const allowed = ['REQUESTED', 'ASSIGNED', 'EN_ROUTE', 'PICKED_UP', 'DELIVERED', 'CANCELLED'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid dispatch status.' });
  const dispatch = db.prepare('SELECT * FROM dispatch_requests WHERE id = ?').get(id);
  if (!dispatch) return res.status(404).json({ error: 'Dispatch not found.' });
  if (dispatch.requester_id !== req.user.id && req.user.role !== 'FOUNDER') {
    return res.status(403).json({ error: 'Not authorized to update this dispatch.' });
  }
  db.prepare("UPDATE dispatch_requests SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
  if (dispatch.ambulance_id && (status === 'DELIVERED' || status === 'CANCELLED')) {
    db.prepare("UPDATE ambulances SET status = 'AVAILABLE', trips_completed = trips_completed + ? WHERE id = ?")
      .run(status === 'DELIVERED' ? 1 : 0, dispatch.ambulance_id);
  }
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'DISPATCH_STATUS_UPDATED',
    category: 'TRANSPORT',
    summary: `Dispatch #${id} updated to ${status}`,
    ip: getClientIp(req),
    location: dispatch.city
  });
  res.json({ ok: true, status });
});

// -------------------- Smart Pulse Check (PPG Estimates) --------------------
app.get('/api/pulse-checks', requireAuth, (req, res) => {
  const checks = db.prepare(`
    SELECT id, bpm, signal_quality, zone, is_simulated, duration_sec, created_at
    FROM pulse_checks WHERE user_id = ?
    ORDER BY created_at DESC LIMIT 20
  `).all(req.user.id);
  res.json({ checks: checks.map((c) => ({ ...c, is_simulated: Boolean(c.is_simulated) })) });
});

app.post('/api/pulse-checks', requireAuth, (req, res) => {
  const bpm = Math.round(Number(req.body?.bpm));
  const signalQuality = Math.max(0, Math.min(100, Math.round(Number(req.body?.signal_quality) || 0)));
  const durationSec = Math.max(5, Math.min(60, Math.round(Number(req.body?.duration_sec) || 15)));
  const isSimulated = req.body?.is_simulated ? 1 : 0;
  if (!bpm || bpm < 35 || bpm > 210) return res.status(400).json({ error: 'Invalid BPM estimate range.' });

  const zone = bpm < 60 ? 'LOW' : bpm <= 100 ? 'NORMAL' : 'ELEVATED';
  const info = db.prepare(`
    INSERT INTO pulse_checks (user_id, bpm, signal_quality, zone, is_simulated, duration_sec)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.id, bpm, signalQuality, zone, isSimulated, durationSec);

  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'PULSE_CHECK_SAVED',
    category: 'WELLNESS',
    summary: `@${req.user.username} logged ${isSimulated ? 'simulated' : 'camera PPG'} pulse estimate: ${bpm} BPM (${zone})`,
    ip: getClientIp(req),
    location: `${req.user.area}, ${req.user.city}`
  });

  res.status(201).json({ id: Number(info.lastInsertRowid), bpm, zone, signal_quality: signalQuality, is_simulated: Boolean(isSimulated) });
});

// -------------------- FOUNDER-ONLY ADMIN API --------------------
app.get('/api/founder/overview', requireFounder, (_req, res) => {
  const totals = {
    totalUsers: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'USER'").get().c,
    activeDonors: db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'USER' AND status = 'ACTIVE' AND is_available = 1").get().c,
    totalLogins24h: db.prepare("SELECT COUNT(*) as c FROM login_events WHERE success = 1 AND login_at >= datetime('now', '-1 day')").get().c,
    failedLogins24h: db.prepare("SELECT COUNT(*) as c FROM login_events WHERE success = 0 AND login_at >= datetime('now', '-1 day')").get().c,
    openRequests: db.prepare("SELECT COUNT(*) as c FROM blood_requests WHERE status IN ('OPEN', 'ACCEPTED')").get().c,
    fulfilledRequests: db.prepare("SELECT COUNT(*) as c FROM blood_requests WHERE status = 'FULFILLED'").get().c,
    activeDispatches: db.prepare("SELECT COUNT(*) as c FROM dispatch_requests WHERE status NOT IN ('DELIVERED', 'CANCELLED')").get().c,
    totalPulseChecks: db.prepare('SELECT COUNT(*) as c FROM pulse_checks').get().c
  };
  const bloodSupply = db.prepare(`
    SELECT blood_group, COUNT(*) as count, SUM(CASE WHEN is_available = 1 THEN 1 ELSE 0 END) as available
    FROM users WHERE role = 'USER' AND status = 'ACTIVE'
    GROUP BY blood_group ORDER BY blood_group
  `).all();
  const cityStats = db.prepare(`
    SELECT city, COUNT(*) as count FROM users WHERE role = 'USER' GROUP BY city ORDER BY count DESC
  `).all();
  const recentLogins = db.prepare(`
    SELECT le.*, u.full_name, u.email, u.blood_group, u.role
    FROM login_events le
    LEFT JOIN users u ON u.id = le.user_id
    ORDER BY le.login_at DESC LIMIT 8
  `).all();
  const recentActivity = db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 12').all();

  res.json({ totals, bloodSupply, cityStats, recentLogins, recentActivity });
});

app.get('/api/founder/users', requireFounder, (req, res) => {
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  let sql = `
    SELECT id, username, full_name, email, role, blood_group, city, area, lat, lng,
           is_available, last_donated_date, preferred_lang, status, created_at,
           last_login_at, last_login_ip, last_login_location
    FROM users
  `;
  const params = [];
  if (q) {
    sql += ' WHERE LOWER(username) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(city) LIKE ? OR LOWER(blood_group) LIKE ?';
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  sql += ' ORDER BY role DESC, created_at DESC';
  res.json({ users: db.prepare(sql).all(...params) });
});

app.patch('/api/founder/users/:id/status', requireFounder, (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
  const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (target.role === 'FOUNDER') return res.status(400).json({ error: 'Cannot suspend Founder account.' });
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, id);
  logActivity({
    userId: req.user.id,
    username: req.user.username,
    action: 'FOUNDER_USER_STATUS',
    category: 'ADMIN',
    summary: `Founder set @${target.username} status to ${status}`,
    ip: getClientIp(req),
    location: 'Founder Console'
  });
  res.json({ ok: true, status });
});

app.get('/api/founder/logins', requireFounder, (req, res) => {
  const onlyFailed = req.query.failed === 'true';
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  let sql = `
    SELECT le.*, u.full_name, u.email, u.blood_group, u.role
    FROM login_events le
    LEFT JOIN users u ON u.id = le.user_id
    WHERE 1=1
  `;
  const params = [];
  if (onlyFailed) sql += ' AND le.success = 0';
  if (q) {
    sql += " AND (LOWER(le.username_attempted) LIKE ? OR LOWER(COALESCE(u.full_name, '')) LIKE ? OR LOWER(le.ip_address) LIKE ? OR LOWER(COALESCE(le.reported_location, '')) LIKE ?)";
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  sql += ' ORDER BY le.login_at DESC LIMIT 200';
  res.json({ logins: db.prepare(sql).all(...params) });
});

app.get('/api/founder/activity', requireFounder, (req, res) => {
  const category = sanitizeText(req.query.category, 24).toUpperCase();
  let sql = 'SELECT * FROM activity_logs';
  const params = [];
  if (category && category !== 'ALL') {
    sql += ' WHERE category = ?';
    params.push(category);
  }
  sql += ' ORDER BY created_at DESC LIMIT 200';
  res.json({ logs: db.prepare(sql).all(...params) });
});

app.get('/api/founder/export/logins.csv', requireFounder, (_req, res) => {
  const rows = db.prepare(`
    SELECT le.login_at, le.username_attempted, COALESCE(u.full_name, '') AS full_name,
           COALESCE(u.email, '') AS email, le.success, le.ip_address,
           COALESCE(le.reported_location, '') AS location,
           COALESCE(le.geo_city, '') AS city, le.browser, le.os, le.device,
           COALESCE(le.failure_reason, '') AS failure_reason
    FROM login_events le
    LEFT JOIN users u ON u.id = le.user_id
    ORDER BY le.login_at DESC LIMIT 500
  `).all();
  const headers = ['Timestamp (UTC)', 'Username', 'Full Name', 'Email', 'Success', 'IP Address', 'Location', 'City', 'Browser', 'OS', 'Device', 'Failure Reason'];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push([
      r.login_at, r.username_attempted, r.full_name, r.email, r.success ? 'YES' : 'NO',
      r.ip_address, r.location, r.city, r.browser, r.os, r.device, r.failure_reason
    ].map(escapeCsvCell).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="lifora-login-audit.csv"');
  res.send(lines.join('\n'));
});

app.patch('/api/founder/ambulances/:id/status', requireFounder, (req, res) => {
  const id = Number(req.params.id);
  const status = sanitizeText(req.body?.status, 16).toUpperCase();
  if (!['AVAILABLE', 'ON_DISPATCH', 'OFFLINE'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  db.prepare('UPDATE ambulances SET status = ? WHERE id = ?').run(status, id);
  res.json({ ok: true, status });
});

// -------------------- Static Assets & SPA Fallback --------------------
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC_DIR, { maxAge: '1h', etag: true }));

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`LIFORA server running at ${PUBLIC_BASE_URL}`);
});
