# TOP-X — Next.js App Router + PostgreSQL

A unified Next.js App Router migration of TOP-X. The UI, React components, and backend API Route Handlers run inside a single Next.js application without Express or a dual-port server architecture. Original API business logic and PostgreSQL persistence are fully preserved.

---

## Tech Stack & Architecture

- **Framework**: Next.js 15 (App Router, React 18, TypeScript)
- **API Runtime**: Next.js Route Handlers (`app/api/**/route.ts`) executing inside Node.js runtime
- **In-Process API Bridge**: `lib/next-api-bridge.cjs` and `lib/api/route-registry.cjs` dispatch all existing API endpoints without Express or open TCP sockets
- **Database / Persistence**: Neon Serverless PostgreSQL (`@neondatabase/serverless`) via `DATABASE_URL`
- **Persistence**: PostgreSQL is required in every environment; the app returns an explicit service-unavailable error if it cannot connect.
- **Styling**: Vanilla CSS design system (`app/legacy.css` and `app/globals.css`)
- **Icons**: Lucide React

---

## Directory Structure

```
topxcpdsa/
├── app/                  # Next.js App Router pages, layout, and API Route Handlers
│   ├── api/              # Catch-all and specific Next.js Route Handlers
│   ├── globals.css       # App styling overrides
│   ├── layout.tsx        # Root HTML layout with legacy design tokens
│   ├── legacy.css        # Core TOP-X design system
│   └── (routes)/         # Feature pages: /dashboard, /problems, /leaderboard, etc.
├── components/           # React feature views and page wrappers
│   ├── layout/           # App navigation shell (Navbar, Sidebar, Footer)
│   └── legacy-src/       # Preserved React feature tree & state hooks
├── lib/                  # Server-side bridges & route dispatcher
│   ├── api/              # route-registry.cjs & next-api-runtime.ts
│   └── next-api-bridge.cjs # Lightweight in-process Express-compatible request router
├── public/               # Static assets for the active Next.js app
│   └── icons/            # PWA and browser icons
├── tests/                # Node test suites (API migration, SSR safety, React sources)
├── scripts/              # Project utilities
├── .env.example          # Documented environment variable template
└── .env.local            # Local development secrets (git-ignored)
```

---

## Environment Variables & Configuration

Copy `.env.example` to `.env.local` to configure your environment:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string. The app does not start API requests without a reachable database. |
| `ADMIN_KEY` | Yes (min 24 chars in prod) | Secret key for administrative endpoints (`/api/admin/*`) and HMAC signatures. |
| `SESSION_SECRET` | Yes (min 32 chars in prod) | Secret key used for signing user authentication session tokens. |
| `CRON_SECRET` | Yes for scheduled jobs | Long, random secret used to authorize GitHub Actions leaderboard refreshes and scheduled event-email delivery; configure the same value in Vercel and GitHub Actions secrets. |
| `GMAIL_USER` | Yes for event emails | Gmail account used as the sender. |
| `GMAIL_APP_PASSWORD` | Yes for event emails | Google App Password for SMTP. Requires 2-Step Verification; do not use your normal Google password. |
| `EMAIL_FROM_NAME` | Optional | Sender display name (defaults to `TOP-X Events`). |
| `NODE_ENV` | Optional | `development`, `production`, or `test` (defaults to `development`). |
| `APP_ORIGIN` | Optional | Allowed CORS origin (defaults to `http://localhost:3000`). |
| `PORT` | Optional | Port for Next.js HTTP server (defaults to `3000`). |

> **Note on External Competitive Programming APIs**:
> Synchronizations with **Codeforces**, **LeetCode**, and **CodeChef** use public APIs and endpoints. **No third-party API keys are required.**

Event confirmation emails use Gmail SMTP; a custom sender domain is not required. Enable 2-Step Verification on the sender's Google account, create an App Password under Google Account > Security > App passwords, and set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in the app environment. Never use your normal Google password. Consumer Gmail accounts have daily sending limits, which may vary; 500 messages can reach the limit, so check the account quota and consider spreading delivery over multiple days. If Gmail reports its daily sending quota, that registration is automatically retried after 24 hours; other failures remain available for manual retry. Event admins can send confirmations immediately, schedule them for later, hold them for manual delivery, resend a confirmation any number of times, or bulk-queue only candidates without a sent email, only candidates who were already sent an email, or everyone. Bulk sends are delivered in batches of up to 20 per scheduler run. The event admin panel includes QR-camera check-in and manual ticket lookup; each ticket can only be checked in once, and attendance status is included in registration exports. Camera access requires HTTPS (localhost is also supported). Event dates are displayed as `DD/MM/YYYY`, with event time shown separately as `HH:mm`. Each event can set a ticket prefix; new registrations get a unique four-digit random suffix, with database collision handling and up to 10,000 ticket numbers per prefix. Admins can choose whether to attach the QR ticket to event confirmation emails. Events can also use an uploaded JPEG ticket template with adjustable QR position and size; each registration's QR is generated from its ticket number. Scheduled registrations are processed by `.github/workflows/send-event-emails.yml`; configure the existing `APP_ORIGIN` and `CRON_SECRET` GitHub repository secrets for that workflow.

GitHub Actions is the scheduled driver for the daily leaderboard refresh (3:30 AM India time) and queued event confirmation emails (every five minutes, up to 20 registrations per run). The Vercel Cron entry for the leaderboard is intentionally disabled to prevent duplicate runs. Configure `CRON_SECRET` in Vercel and as a GitHub repository secret; also configure `APP_ORIGIN` (the deployed main-app URL) in GitHub repository secrets. The leaderboard workflow processes resumable batches and failed accounts are deferred with backoff. Scheduled event emails are delivered through Gmail SMTP; failed sends remain visible in the admin panel for retry. Scheduled GitHub workflows run from the repository's default branch, so merge the workflows to that branch.

---

## Database & Persistence Setup

### PostgreSQL via Neon
1. Create a serverless PostgreSQL database on [Neon](https://neon.tech).
2. Set `DATABASE_URL` in `.env.local`.
3. The schema uses PostgreSQL JSONB user/state tables and automatically initializes required indexes, cron leases, and shared rate-limit storage on first boot.
4. Verify connectivity by querying `GET /api/health`; it actively probes PostgreSQL and reports database/admin/cron configuration checks.

### Supabase Note
Supabase is not configured or used in this project. Neon PostgreSQL via `@neondatabase/serverless` is the sole persistence layer.

---

## Local Development & Testing

### 1. Install dependencies
```bash
npm install
```

### 2. Run development server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the application.

### 3. Verification & test commands
- **`npm run check`**: Runs syntax checks and Node test suites validating API migration integrity and SSR safety.
- **`npm test`**: Runs the complete test suite across `tests/*.test.js` and `tests/*.test.cjs`.
- **`npm run build`**: Compiles the Next.js production build and prerenders static routes.
- **`npm start`**: Runs the production Next.js server.

---

## Browser Storage and Sessions

User and admin sessions use HttpOnly, same-site cookies. Theme selection follows the system preference and can be changed for the current page session. Roadmap and problem-vault progress is stored in the PostgreSQL user record; guest changes are temporary and are not saved in the browser.

---

## Active App Scope

The Next.js application is the supported TOP-X app. The standalone static legacy bundle and its source archive have been removed. The 3D algorithm visualizers and their runtime assets are also no longer part of the app. Icon-generation scripts remain in `scratch/`, and their generated assets remain in `public/icons/`.

---

## Gallery

Public pages: `/gallery` (contests and guidance sessions, sponsors, community links) and `/gallery/[id]` (event description plus photo collection). Content is managed from the existing admin app under **Gallery** (`admin/app/gallery`).

- Storage: `topx_gallery_events`, `topx_gallery_sponsors`, `topx_gallery_images` (created automatically on first boot, no new env vars).
- Public API: `GET /api/gallery`, `GET /api/gallery/events/:id`, `GET /api/gallery/image/:id`.
- Admin API (admin session required): `/api/admin/gallery`, `/api/admin/gallery/events[/:id][/photos]`, `/api/admin/gallery/photos/:id`, `/api/admin/gallery/sponsors[/:id]`.
- Photos are compressed in the browser (JPEG, 600 KB max each, 60 per event); sponsor logos are 300 KB max.
