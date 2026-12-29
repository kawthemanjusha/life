const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const {
  DATA_DIR,
  DB_PATH,
  FOUNDER_EMAIL,
  FOUNDER_USERNAME,
  FOUNDER_PASSWORD,
  CITIES
} = require('./config');
const { hashPassword } = require('./security');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'USER' CHECK(role IN ('USER', 'FOUNDER')),
      blood_group TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL DEFAULT 'Central',
      lat REAL,
      lng REAL,
      is_available INTEGER NOT NULL DEFAULT 1,
      last_donated_date TEXT,
      preferred_lang TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'SUSPENDED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT,
      last_login_ip TEXT,
      last_login_location TEXT
    );

    CREATE TABLE IF NOT EXISTS login_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username_attempted TEXT NOT NULL,
      success INTEGER NOT NULL,
      ip_address TEXT NOT NULL,
      reported_location TEXT,
      geo_city TEXT,
      geo_region TEXT,
      geo_country TEXT,
      lat REAL,
      lng REAL,
      user_agent TEXT,
      browser TEXT,
      os TEXT,
      device TEXT,
      failure_reason TEXT,
      login_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT,
      action TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      metadata_json TEXT,
      ip_address TEXT,
      location_label TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS blood_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL,
      target_donor_id INTEGER,
      blood_group TEXT NOT NULL,
      units_needed INTEGER NOT NULL DEFAULT 1,
      urgency TEXT NOT NULL CHECK(urgency IN ('CRITICAL', 'URGENT', 'STANDARD')),
      hospital_name TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL DEFAULT 'Central',
      lat REAL,
      lng REAL,
      radius_km INTEGER NOT NULL DEFAULT 25,
      note TEXT,
      is_broadcast INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN', 'ACCEPTED', 'FULFILLED', 'CANCELLED')),
      matched_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_donor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS request_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      donor_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('NOTIFIED', 'ACCEPTED', 'DECLINED')),
      message TEXT,
      responded_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(request_id, donor_id),
      FOREIGN KEY (request_id) REFERENCES blood_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (donor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      ref_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ambulances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      callsign TEXT NOT NULL UNIQUE,
      service_name TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      vehicle_type TEXT NOT NULL CHECK(vehicle_type IN ('ALS_AMBULANCE', 'BLS_AMBULANCE', 'COLD_CHAIN_VAN', 'BLOOD_COURIER_BIKE')),
      has_cold_chain INTEGER NOT NULL DEFAULT 1,
      city TEXT NOT NULL,
      area TEXT NOT NULL,
      lat REAL,
      lng REAL,
      eta_mins INTEGER NOT NULL DEFAULT 12,
      phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN ('AVAILABLE', 'ON_DISPATCH', 'OFFLINE')),
      rating REAL NOT NULL DEFAULT 4.8,
      trips_completed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS dispatch_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL,
      ambulance_id INTEGER,
      blood_request_id INTEGER,
      blood_group TEXT NOT NULL,
      units INTEGER NOT NULL DEFAULT 1,
      pickup_location TEXT NOT NULL,
      dropoff_hospital TEXT NOT NULL,
      city TEXT NOT NULL,
      urgency TEXT NOT NULL CHECK(urgency IN ('CRITICAL', 'URGENT', 'STANDARD')),
      status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK(status IN ('REQUESTED', 'ASSIGNED', 'EN_ROUTE', 'PICKED_UP', 'DELIVERED', 'CANCELLED')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (ambulance_id) REFERENCES ambulances(id) ON DELETE SET NULL,
      FOREIGN KEY (blood_request_id) REFERENCES blood_requests(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS pulse_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      bpm INTEGER NOT NULL,
      signal_quality INTEGER NOT NULL,
      zone TEXT NOT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 0,
      duration_sec INTEGER NOT NULL DEFAULT 15,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_users_blood_city ON users(blood_group, city, is_available);
    CREATE INDEX IF NOT EXISTS idx_login_events_time ON login_events(login_at DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_logs_time ON activity_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_requests_status ON blood_requests(status, created_at DESC);
  `);
}

function cityCoords(name) {
  return CITIES.find((c) => c.name.toLowerCase() === String(name).toLowerCase()) || CITIES[0];
}

function seedData() {
  const existingFounder = db.prepare('SELECT id FROM users WHERE role = ?').get('FOUNDER');
  if (!existingFounder) {
    const blr = cityCoords('Bengaluru');
    db.prepare(`
      INSERT INTO users (username, full_name, email, password_hash, role, blood_group, city, area, lat, lng, is_available, last_donated_date, preferred_lang, last_login_at, last_login_ip, last_login_location)
      VALUES (?, ?, ?, ?, 'FOUNDER', 'O+', ?, 'Indiranagar', ?, ?, 1, '2026-08-12', 'en', datetime('now', '-2 hours'), '103.21.125.44', 'Bengaluru, Karnataka, IN')
    `).run(FOUNDER_USERNAME, 'LIFORA Founder', FOUNDER_EMAIL, hashPassword(FOUNDER_PASSWORD), blr.name, blr.lat + 0.008, blr.lng + 0.044);
  }

  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount <= 1) {
    const sampleDonors = [
      { u: 'kiran_oneg', n: 'Kiran Nair', e: 'kiran.nair@example.org', bg: 'O-', city: 'Bengaluru', area: 'Koramangala', dLat: -0.036, dLng: 0.03, ld: '2026-07-14', avail: 1, lang: 'en', ip: '49.207.131.88', loc: 'Bengaluru, Karnataka, IN', ago: '-42 minutes' },
      { u: 'meera_pulse', n: 'Meera Iyer', e: 'meera.iyer@example.org', bg: 'A+', city: 'Bengaluru', area: 'Jayanagar', dLat: -0.041, dLng: -0.011, ld: '2026-06-20', avail: 1, lang: 'en', ip: '106.51.84.19', loc: 'Bengaluru, Karnataka, IN', ago: '-3 hours' },
      { u: 'arjun_red', n: 'Arjun Mehta', e: 'arjun.mehta@example.org', bg: 'O+', city: 'Bengaluru', area: 'Whitefield', dLat: -0.002, dLng: 0.155, ld: '2026-08-02', avail: 1, lang: 'hi', ip: '157.45.22.10', loc: 'Bengaluru, Karnataka, IN', ago: '-5 hours' },
      { u: 'divya_care', n: 'Divya Krishnan', e: 'divya.k@example.org', bg: 'B+', city: 'Chennai', area: 'Adyar', dLat: -0.076, dLng: -0.014, ld: '2026-05-18', avail: 1, lang: 'ta', ip: '117.193.45.77', loc: 'Chennai, Tamil Nadu, IN', ago: '-1 day' },
      { u: 'rohan_lifeline', n: 'Rohan Kulkarni', e: 'rohan.k@example.org', bg: 'AB+', city: 'Mumbai', area: 'Bandra West', dLat: -0.016, dLng: -0.048, ld: '2026-09-01', avail: 1, lang: 'hi', ip: '182.72.101.5', loc: 'Mumbai, Maharashtra, IN', ago: '-6 hours' },
      { u: 'ananya_drop', n: 'Ananya Rao', e: 'ananya.rao@example.org', bg: 'B-', city: 'Hyderabad', area: 'Gachibowli', dLat: 0.055, dLng: -0.138, ld: '2026-07-03', avail: 1, lang: 'te', ip: '183.82.119.34', loc: 'Hyderabad, Telangana, IN', ago: '-2 hours' },
      { u: 'vikram_donor', n: 'Vikram Singh', e: 'vikram.s@example.org', bg: 'A-', city: 'Delhi', area: 'Connaught Place', dLat: 0.019, dLng: 0.01, ld: '2026-06-11', avail: 1, lang: 'hi', ip: '122.162.88.21', loc: 'New Delhi, Delhi, IN', ago: '-8 hours' },
      { u: 'sneha_hope', n: 'Sneha Menon', e: 'sneha.m@example.org', bg: 'O-', city: 'Kochi', area: 'Edappally', dLat: 0.095, dLng: 0.041, ld: '2026-04-28', avail: 1, lang: 'en', ip: '117.242.19.44', loc: 'Kochi, Kerala, IN', ago: '-18 hours' },
      { u: 'kabir_kind', n: 'Kabir Sen', e: 'kabir.sen@example.org', bg: 'AB-', city: 'Kolkata', area: 'Salt Lake', dLat: 0.014, dLng: 0.068, ld: '2026-08-19', avail: 1, lang: 'en', ip: '14.139.212.11', loc: 'Kolkata, West Bengal, IN', ago: '-1 day' },
      { u: 'priya_gives', n: 'Priya Deshmukh', e: 'priya.d@example.org', bg: 'O+', city: 'Pune', area: 'Kothrud', dLat: -0.013, dLng: -0.048, ld: '2026-11-28', avail: 0, lang: 'en', ip: '49.36.71.102', loc: 'Pune, Maharashtra, IN', ago: '-2 days' },
      { u: 'rahul_bpos', n: 'Rahul Verma', e: 'rahul.v@example.org', bg: 'B+', city: 'Bengaluru', area: 'HSR Layout', dLat: -0.059, dLng: 0.044, ld: '2026-07-29', avail: 1, lang: 'en', ip: '103.24.98.60', loc: 'Bengaluru, Karnataka, IN', ago: '-90 minutes' },
      { u: 'tanya_apos', n: 'Tanya Sharma', e: 'tanya.s@example.org', bg: 'A+', city: 'Mumbai', area: 'Andheri East', dLat: 0.043, dLng: -0.008, ld: '2026-06-05', avail: 1, lang: 'hi', ip: '115.99.12.71', loc: 'Mumbai, Maharashtra, IN', ago: '-11 hours' }
    ];

    const demoHash = hashPassword('LiforaDonor#2026');
    const insertUser = db.prepare(`
      INSERT INTO users (username, full_name, email, password_hash, role, blood_group, city, area, lat, lng, is_available, last_donated_date, preferred_lang, created_at, last_login_at, last_login_ip, last_login_location)
      VALUES (?, ?, ?, ?, 'USER', ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-14 days'), datetime('now', ?), ?, ?)
    `);

    const insertLogin = db.prepare(`
      INSERT INTO login_events (user_id, username_attempted, success, ip_address, reported_location, geo_city, geo_region, geo_country, lat, lng, user_agent, browser, os, device, login_at)
      VALUES (?, ?, 1, ?, ?, ?, ?, 'India', ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);

    const insertActivity = db.prepare(`
      INSERT INTO activity_logs (user_id, username, action, category, summary, ip_address, location_label, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);

    const browsers = [
      ['Google Chrome', 'Android', 'Mobile', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile Safari/537.36'],
      ['Apple Safari', 'iOS', 'Mobile', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/605.1.15'],
      ['Google Chrome', 'Windows', 'Desktop', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36'],
      ['Mozilla Firefox', 'macOS', 'Desktop', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6) Firefox/133.0']
    ];

    sampleDonors.forEach((d, idx) => {
      const c = cityCoords(d.city);
      const lat = Number((c.lat + d.dLat).toFixed(4));
      const lng = Number((c.lng + d.dLng).toFixed(4));
      const info = insertUser.run(d.u, d.n, d.e, demoHash, d.bg, d.city, d.area, lat, lng, d.avail, d.ld, d.lang, d.ago, d.ip, d.loc);
      const uid = Number(info.lastInsertRowid);
      const [browser, os, device, ua] = browsers[idx % browsers.length];
      insertLogin.run(uid, d.u, d.ip, `${d.area}, ${d.city}`, d.city, c.state, lat, lng, ua, browser, os, device, d.ago);
      insertActivity.run(uid, d.u, 'USER_LOGIN', 'AUTH', `Logged in from ${d.area}, ${d.city} (${device} · ${browser})`, d.ip, d.loc, d.ago);
    });

    // Add 1 failed login audit event for realism in Founder Console
    db.prepare(`
      INSERT INTO login_events (user_id, username_attempted, success, ip_address, reported_location, geo_city, geo_region, geo_country, user_agent, browser, os, device, failure_reason, login_at)
      VALUES (NULL, 'unknown_probe', 0, '185.220.101.42', 'Unverified IP', 'Unknown', 'Unknown', 'Unknown', 'Mozilla/5.0 (Linux) Chrome/130', 'Google Chrome', 'Linux', 'Desktop', 'Invalid credentials', datetime('now', '-3 hours'))
    `).run();

    // Seed sample blood requests
    const requester = db.prepare('SELECT id FROM users WHERE username = ?').get('meera_pulse');
    const requester2 = db.prepare('SELECT id FROM users WHERE username = ?').get('rohan_lifeline');
    const blr = cityCoords('Bengaluru');
    const mum = cityCoords('Mumbai');

    if (requester) {
      const r1 = db.prepare(`
        INSERT INTO blood_requests (requester_id, blood_group, units_needed, urgency, hospital_name, city, area, lat, lng, radius_km, note, is_broadcast, status, matched_count, created_at)
        VALUES (?, 'O-', 2, 'CRITICAL', 'Manipal Hospital, Old Airport Rd', 'Bengaluru', 'Indiranagar', ?, ?, 30, 'Emergency trauma support needed tonight. Cold-chain transport ready.', 1, 'OPEN', 2, datetime('now', '-35 minutes'))
      `).run(requester.id, blr.lat, blr.lng);

      const kiran = db.prepare('SELECT id FROM users WHERE username = ?').get('kiran_oneg');
      if (kiran) {
        db.prepare(`INSERT INTO request_responses (request_id, donor_id, status, message) VALUES (?, ?, 'NOTIFIED', 'Eligible O- donor within radius')`).run(Number(r1.lastInsertRowid), kiran.id);
        db.prepare(`
          INSERT INTO notifications (user_id, type, title, message, ref_id, is_read, created_at)
          VALUES (?, 'EMERGENCY_REQUEST', 'CRITICAL O- Blood Request Nearby', '2 units of O- needed at Manipal Hospital, Indiranagar (Bengaluru).', ?, 0, datetime('now', '-35 minutes'))
        `).run(kiran.id, Number(r1.lastInsertRowid));
      }
      insertActivity.run(requester.id, 'meera_pulse', 'BLOOD_REQUEST_CREATED', 'REQUEST', 'Broadcast CRITICAL request for 2 units of O- at Manipal Hospital, Bengaluru', '106.51.84.19', 'Bengaluru, Karnataka, IN', '-35 minutes');
    }

    if (requester2) {
      db.prepare(`
        INSERT INTO blood_requests (requester_id, blood_group, units_needed, urgency, hospital_name, city, area, lat, lng, radius_km, note, is_broadcast, status, matched_count, created_at)
        VALUES (?, 'A+', 1, 'URGENT', 'Lilavati Hospital & Research Centre', 'Mumbai', 'Bandra West', ?, ?, 25, 'Scheduled cardiac procedure tomorrow morning.', 1, 'OPEN', 3, datetime('now', '-2 hours'))
      `).run(requester2.id, mum.lat, mum.lng);
      insertActivity.run(requester2.id, 'rohan_lifeline', 'BLOOD_REQUEST_CREATED', 'REQUEST', 'Broadcast URGENT request for 1 unit of A+ at Lilavati Hospital, Mumbai', '182.72.101.5', 'Mumbai, Maharashtra, IN', '-2 hours');
    }

    // Seed sample pulse checks for demo
    const kiran = db.prepare('SELECT id FROM users WHERE username = ?').get('kiran_oneg');
    if (kiran) {
      db.prepare(`INSERT INTO pulse_checks (user_id, bpm, signal_quality, zone, is_simulated, duration_sec, created_at) VALUES (?, 68, 92, 'NORMAL', 0, 15, datetime('now', '-2 days'))`).run(kiran.id);
      db.prepare(`INSERT INTO pulse_checks (user_id, bpm, signal_quality, zone, is_simulated, duration_sec, created_at) VALUES (?, 72, 95, 'NORMAL', 0, 15, datetime('now', '-4 hours'))`).run(kiran.id);
    }
  }

  const ambCount = db.prepare('SELECT COUNT(*) as c FROM ambulances').get().c;
  if (ambCount === 0) {
    const units = [
      ['LF-BLR-01', 'LIFORA RapidMed Cold-Chain', 'Suresh Babu', 'COLD_CHAIN_VAN', 1, 'Bengaluru', 'Indiranagar', 12.9784, 77.6408, 8, '+91-80-4100-1081', 'AVAILABLE', 4.9, 312],
      ['LF-BLR-02', 'St. John Emergency ALS', 'Naveen Kumar', 'ALS_AMBULANCE', 1, 'Bengaluru', 'Koramangala', 12.9352, 77.6245, 11, '+91-80-4100-1082', 'AVAILABLE', 4.8, 248],
      ['LF-BLR-03', 'DropDash Blood Courier', 'Farhan Ali', 'BLOOD_COURIER_BIKE', 1, 'Bengaluru', 'MG Road', 12.9756, 77.6066, 6, '+91-80-4100-1083', 'ON_DISPATCH', 4.9, 419],
      ['LF-MUM-01', 'MetroLife BLS Unit', 'Deepak Joshi', 'BLS_AMBULANCE', 1, 'Mumbai', 'Bandra West', 19.0596, 72.8295, 10, '+91-22-4100-2081', 'AVAILABLE', 4.7, 196],
      ['LF-MUM-02', 'Sahyadri Cold-Chain Express', 'Anita Pawar', 'COLD_CHAIN_VAN', 1, 'Mumbai', 'Andheri East', 19.1136, 72.8697, 14, '+91-22-4100-2082', 'AVAILABLE', 4.9, 274],
      ['LF-DEL-01', 'Capital Redline ALS', 'Rajesh Sharma', 'ALS_AMBULANCE', 1, 'Delhi', 'Connaught Place', 28.6315, 77.2167, 12, '+91-11-4100-3081', 'AVAILABLE', 4.8, 305],
      ['LF-CHN-01', 'Coastal Blood Transit', 'Karthik Raja', 'BLOOD_COURIER_BIKE', 1, 'Chennai', 'Adyar', 13.0067, 80.2574, 7, '+91-44-4100-4081', 'AVAILABLE', 4.9, 223],
      ['LF-HYD-01', 'Deccan Care Ambulance', 'Syed Imran', 'COLD_CHAIN_VAN', 1, 'Hyderabad', 'Gachibowli', 17.4401, 78.3489, 13, '+91-40-4100-5081', 'AVAILABLE', 4.8, 184]
    ];
    const insertAmb = db.prepare(`
      INSERT INTO ambulances (callsign, service_name, agent_name, vehicle_type, has_cold_chain, city, area, lat, lng, eta_mins, phone, status, rating, trips_completed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const u of units) insertAmb.run(...u);

    const requester = db.prepare('SELECT id FROM users WHERE username = ?').get('meera_pulse');
    const bike = db.prepare('SELECT id FROM ambulances WHERE callsign = ?').get('LF-BLR-03');
    if (requester && bike) {
      db.prepare(`
        INSERT INTO dispatch_requests (requester_id, ambulance_id, blood_group, units, pickup_location, dropoff_hospital, city, urgency, status, notes, created_at)
        VALUES (?, ?, 'O-', 2, 'Red Cross Blood Bank, Indiranagar', 'Manipal Hospital, Old Airport Rd', 'Bengaluru', 'CRITICAL', 'EN_ROUTE', 'Temperature-controlled cooler (2–6°C) aboard.', datetime('now', '-18 minutes'))
      `).run(requester.id, bike.id);
    }
  }
}

function logActivity({ userId = null, username = 'anonymous', action, category, summary, metadata = null, ip = 'unknown', location = 'Unknown' }) {
  db.prepare(`
    INSERT INTO activity_logs (user_id, username, action, category, summary, metadata_json, ip_address, location_label)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId, username, action, category, summary, metadata ? JSON.stringify(metadata) : null, ip, location);
}

initSchema();
seedData();

module.exports = { db, logActivity, cityCoords };
