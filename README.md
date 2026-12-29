# LIFORA — Community Blood Donor Registry & Emergency Request System

**Every Drop Matters.**  
A full-stack web & mobile-responsive application built with **Node.js + Express + SQLite (`node:sqlite`)** on the backend and **Vanilla HTML5 + CSS3 + Modular ES JavaScript** on the frontend.

---

## Features Implemented

1. **Animated Opening Splash Screen & Voice Greeting**
   - Rotating 3D orbital LIFORA crimson droplet logo with heartbeat ECG stroke animation on app launch (plus skip button).
   - Warm Web Audio chime + friendly Web Speech API greeting right after login:
     `"Welcome to LIFORA – Every Drop Matters!"` (with mute/replay control in header).

2. **Google Search / SEO Readiness**
   - Full `<title>`, `<meta name="description">`, keywords, Open Graph, Twitter Cards, canonical URL, and **JSON-LD structured data** (`WebApplication`, `MedicalOrganization`, and `FAQPage` for Donor Care).
   - Served backend routes: `/robots.txt`, `/sitemap.xml`, and `/site.webmanifest` (PWA manifest).
   - Dynamic per-route `<title>` & meta description updates.
   - **To appear on Google Search**: Deploy LIFORA to a public HTTPS domain, set `PUBLIC_BASE_URL=https://your-domain.com`, verify ownership in [Google Search Console](https://search.google.com/search-console), and submit `https://your-domain.com/sitemap.xml`. (Localhost URLs cannot be indexed by Google.)

3. **Strict Founder-Only Admin & Audit Console (`/founder`)**
   - Protected by **server-enforced RBAC** (`401` if logged out, `403` if regular user).
   - Accessible **only to the Founder**:
     - **Who logged in** (username, full name, email, blood group, role)
     - **When they logged in** (timestamps + 24h totals + failed login alerts)
     - **Where they logged in from** (IP address, city/region/country, user-provided area, device/browser/OS)
     - **Complete user directory** with suspend/activate controls
     - **Full activity logs** & **CSV export** (`/api/founder/export/logins.csv`)

4. **Privacy-First Donor Directory (`/donors`)**
   - Regular users **ONLY** receive & see a donor's `username`, `blood_group`, and `location` (area/city + optional distance).
   - Emails, real names, phone numbers, IPs, and login histories are never returned by public endpoints.
   - GPS geolocation button + city selector + radius slider + ABO/Rh compatibility filter + interactive HTML5 Canvas location radar map.

5. **Emergency Blood Requests & Notifications (`/emergency`)**
   - Direct donor requests or **Emergency Broadcasts** that automatically match and notify all eligible compatible donors inside the selected city/radius.
   - Live in-app notification center (bell icon + unread count + mark all read).

6. **Multi-Language Support (i18n)**
   - Live switcher in the top navbar supporting **English**, **हिन्दी (Hindi)**, **தமிழ் (Tamil)**, **తెలుగు (Telugu)**, and **Español (Spanish)**.

7. **Ambulance Services & Blood Transport (`/ambulance`)**
   - Verified ALS/BLS ambulances, cold-chain vans (`2–6°C`), and rapid blood courier bikes.
   - Book dispatches and track status (`REQUESTED → ASSIGNED → EN_ROUTE → PICKED_UP → DELIVERED`).
   - Quick-reference National Emergency numbers (`108 · 112`).

8. **Donor Care & Health Hub (`/donor-care`)**
   - Post-donation nutrition guide (iron-rich foods, Vitamin C pairing, hydration, foods to avoid).
   - Minimum hemoglobin standard (**`12.5 g/dL`** WHO / NBTC).
   - **Recommended hemoglobin levels by age group** with visual comparison bars.
   - Essential safety guidelines & educational readiness self-check calculator.

9. **Smart Pulse Check — Camera + Flashlight PPG (`/pulse-check`)**
   - Uses WebRTC `getUserMedia` + rear torch/flashlight (`applyConstraints({ advanced: [{ torch: true }] })`) with red-channel photoplethysmography, detrending, peak detection, live waveform `<canvas>`, and BPM gauge dashboard.
   - Includes a **clearly labeled Interactive PPG Simulation** fallback for desktop devices without a rear flash/camera.
   - Prominently displays the medical disclaimer: **the pulse reading is only an estimate and cannot determine blood donation eligibility.**

---

## Project Structure

```
lifora/
├── package.json
├── server/
│   ├── config.js          # Env config, ABO/Rh compatibility matrix, cities
│   ├── security.js        # scrypt hashing, HMAC JWT, UA parser, Haversine, CSV escaping
│   ├── db.js              # SQLite schema (node:sqlite) + seeded demo data
│   ├── donorCareData.js   # Medically grounded Donor Care guidance
│   ├── index.js           # Express 5 API, RBAC routes, SEO routes, static server
│   └── verify.js          # Automated privacy & RBAC security verification script
└── public/
    ├── index.html         # SEO tags, JSON-LD, animated splash screen
    ├── css/styles.css     # Pure Vanilla CSS design system
    ├── assets/            # Brand SVG + generated editorial photography
    └── js/
        ├── app.js         # SPA router, chrome, notifications, voice trigger
        ├── i18n/translations.js
        ├── services/      # api.js, voice.js, ppg.js
        ├── components/ui.js
        └── pages/         # home, donors, emergency, ambulance, donorCare, pulseCheck, founder, auth
```

---

## Running Locally

```bash
cd lifora
npm install
npm start
```

Open `http://localhost:3000`.

### Environment Variables (optional)
- `PORT` (default `3000`)
- `PUBLIC_BASE_URL` (used in `sitemap.xml` and `robots.txt`)
- `JWT_SECRET` (auto-generated and saved in `data/.jwt_secret` if unset)
- `FOUNDER_EMAIL` (default `founder@lifora.org`)
- `FOUNDER_PASSWORD` (default `LiforaFounder#2026` — **change in production!**)

### Demo Accounts (Seeded on First Run)
- **Founder**: `founder@lifora.org` / `LiforaFounder#2026`
- **Sample Donor**: `kiran_oneg` / `LiforaDonor#2026`

---

## Security Verification

Run the automated test script against a running server to verify:
- Public `/api/donors` NEVER leaks `email`, `full_name`, `password_hash`, `last_login_ip`, or `last_login_location`.
- Unauthenticated and regular donor tokens receive HTTP `401` / `403` on `/api/founder/*`.
- Founder account succeeds with HTTP `200` and receives full login & activity audit data.
- SEO endpoints `/robots.txt`, `/sitemap.xml`, and `/site.webmanifest` return valid content.

```bash
npm run test:security
```
