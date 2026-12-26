# Dharti Agri Rentals

> **Full Multi-Role Demo Video (83s, 1080p with Narration & Audio):** **[Watch / Download MP4 (7.4 MB)](https://github.com/tanmay442/agri-connect/releases/download/demo-video/dharti-full-journey.mp4)**

An end-to-end agricultural equipment rental management system built for a rural custom-hiring hub serving **1,200 farmers across 40 villages near Indore**. Connects **Farmers, Sarpanchs, Hub Managers, Operators, Mechanics, and the Hub Owner** from voice/visual booking to fair dispatch, field execution, 0% GST Khata/UPI billing, and fleet P&L.

---

## How It Works

```mermaid
flowchart LR
  User["Farmers & Staff<br/>(Mobile / Desktop)"] -->|HTTPS + Inertia v3| App["Laravel for Rust Server<br/>(src/http/handlers/)"]
  User <-->|Direct 16k/24k PCM Audio<br/>via Ephemeral Token| Gemini["Gemini 3.8 Live API<br/>(BidiGenerateContentConstrained)"]
  App -->|SQL + btree_gist| DB["PostgreSQL (Neon)<br/>(Sessions, Queue, Khata, Audit)"]
  App -->|OAuth · Bot Polling| Ext["Google OAuth · Telegram Bot"]
```

---

## Tech Stack

- **Backend:** Rust + [`laravel-rust` 0.5](https://github.com/laravel-rust) (`tokio`, `reqwest`, `tracing`)
- **Frontend:** Inertia v3 + React + TypeScript + Tailwind CSS + Vite
- **Database:** PostgreSQL (`btree_gist` exclusion constraint to block double-bookings at the DB layer)
- **Voice AI:** Gemini 3.8 Live native audio-to-audio WebSocket + server-side tool execution
- **Integrations:** Phone OTP, Google OAuth, Telegram Bot long-polling, scannable UPI QR codes

---

## Getting Started

### Prerequisites
- Rust toolchain (`1.99+`) & Cargo
- Node.js (`20+`) & npm
- PostgreSQL database (local or Neon) with `btree_gist` support

### 1. Clone & Configure `.env`
```bash
git clone https://github.com/tanmay442/agri-connect.git
cd agri-connect
cp .env.example .env
```

Set these core keys in `.env`:

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection URL |
| `APP_KEY` | Yes | App encryption key (`cargo run -- key:generate`) |
| `APP_URL` | Yes | Base URL (e.g. `http://localhost:8000`) |
| `GEMINI_API_KEY` | For Live Voice | Server-only key used to mint single-use Gemini Live tokens |
| `GEMINI_LIVE_MODEL` | Optional | Defaults to `models/gemini-3.8-live` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth sign-in (`/auth/google/callback`) |
| `TELEGRAM_BOT_TOKEN` | Optional | Live Telegram bot intake & Khata payment reminders |

### 2. Install, Migrate & Run
```bash
# Build frontend assets
npm install && npm run build

# Run database migrations
cargo run -- migrate

# Start the server (http://localhost:8000)
cargo run -- serve
```

### 3. Verify
```bash
cargo test
cargo clippy --all-targets
npm run types:check
```

---

## Routes

All HTTP routes are defined in **[`src/routes/web.rs`](src/routes/web.rs)**:

| Area | Base Paths | Handler Module |
|---|---|---|
| **Auth & Login** | `/login`, `/auth/otp/*`, `/auth/{provider}/*`, `/logout` | [`src/http/handlers/auth.rs`](src/http/handlers/auth.rs) |
| **Home, Help & Notifications** | `/home`, `/help`, `/notifications/*` | [`home.rs`](src/http/handlers/home.rs), [`help.rs`](src/http/handlers/help.rs), [`notifications.rs`](src/http/handlers/notifications.rs) |
| **Bookings & Group Bookings** | `/bookings`, `/bookings/group`, `/bookings/{booking}/override` | [`src/http/handlers/bookings.rs`](src/http/handlers/bookings.rs) |
| **Farmers, Villages & Fields** | `/farmers`, `/fields`, `/villages/{village}` | [`src/http/handlers/farmers.rs`](src/http/handlers/farmers.rs) |
| **Fair Queue & Schedule** | `/schedule`, `/schedule/assign`, `/schedule/jump-requests/*` | [`src/http/handlers/schedule.rs`](src/http/handlers/schedule.rs) |
| **Operator Field Jobs & Fuel** | `/jobs`, `/jobs/start`, `/jobs/fuel`, `/jobs/{field_job}/complete`, `/jobs/{field_job}/straw-reaper` | [`src/http/handlers/jobs.rs`](src/http/handlers/jobs.rs) |
| **0% GST Khata Billing & UPI** | `/billing`, `/billing/{bill}/send`, `/payments`, `/adjustments`, `/remind` | [`src/http/handlers/billing.rs`](src/http/handlers/billing.rs) |
| **Baarish Mode (Rain Shift)** | `/baarish`, `/baarish/propose`, `/baarish/{plan}/approve` | [`src/http/handlers/baarish.rs`](src/http/handlers/baarish.rs) |
| **Gemini Live Voice & Intake** | `/voice`, `/voice/live-token`, `/voice/live-tool`, `/intake/*` | [`src/http/handlers/voice.rs`](src/http/handlers/voice.rs) |
| **Owner P&L Dashboard & CSV** | `/dashboard`, `/dashboard/entries`, `/dashboard/export.csv` | [`src/http/handlers/owner_dashboard.rs`](src/http/handlers/owner_dashboard.rs) |
| **Tools, Maintenance & GPS** | `/tools/*`, `/maintenance/*`, `/gps/*` | [`tools.rs`](src/http/handlers/tools.rs), [`maintenance.rs`](src/http/handlers/maintenance.rs), [`gps.rs`](src/http/handlers/gps.rs) |

---

## Notable Technical Details

- **Zero API-Key Exposure for Live Voice:** `POST /voice/live-token` mints a single-use Google ephemeral token (`uses: 1`, 15m TTL) on the Rust server. Audio streams directly Browser ↔ Gemini (`16kHz` Int16 PCM up, `24kHz` Int16 PCM down with instant barge-in), while every DB read/write goes through authenticated `POST /voice/live-tool`.
- **Server-Enforced 2× Confirmation Guard:** Voice bookings are staged on `voice_sessions` (`confirm_count: 0 → 1 → 2`) with a `1500ms` anti-double-confirm cooldown and a hard server check (`if sess.confirm_count < 2`) inside `create_booking` so the LLM can never book unconfirmed.
- **Database-Enforced No Double-Booking:** Machine time-slot overlaps are blocked at the PostgreSQL level via a `btree_gist` exclusion constraint on `assignments`.
- **Integer-Paise 0% GST Ledger:** All monetary amounts are stored as `BIGINT` paise (`amount_paise`) to eliminate floating-point rounding drift, with append-only adjustments and audit logs.
- **Normalized `VARCHAR(32)` Phones:** Phone numbers are stored as strings (preserving leading zeros, `+91` prefixes, and matching Telegram contact payloads directly).
