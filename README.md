# Pitwall Guru

Pitwall Guru ([pitwall.guru](https://pitwall.guru)) is a social race prediction platform where friends compete in private leagues by predicting race outcomes and earning points. Supports top-10 finishing order predictions, bonus bets, a live race dashboard, and push notifications.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Java 21, Spring Boot 3, one app (`pitwall-api`) |
| Web frontend | React 18 + TypeScript, Vite 5, Tailwind CSS v3 |
| Mobile | React Native (Expo SDK 51) — iOS & Android |
| Edge | nginx (TLS, /auth rate limit) in front; JWT check, CORS and the join limit in the app |
| Data | PostgreSQL 16, one database (`pitwall_db`) |
| Real-time | STOMP over WebSocket, Spring's in-memory broker |
| Live data | OpenF1 API (live positions, race control, laps) |
| Notifications | APNs (Pushy) + FCM (Firebase Admin SDK) |
| CI/CD | GitHub Actions — build, test, Docker image push, SSH deploy |
| Mobile release | iOS: GitHub Actions → TestFlight (`release-ios.yml`, app-ci); Android: EAS (needs an Expo account) |

> Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies. Never use F1, Formula 1, Formula One or Grand Prix in the app name, logo, store keywords or domain.

---

## Local Development

### Prerequisites

- Docker Engine 25+ with the **Compose v2 plugin** (`docker compose`)

> **Note:** The legacy `docker-compose` v1 Python script is incompatible with Docker Engine 25+. Use `docker compose` (space, no hyphen). Install the plugin with `sudo apt-get install docker-compose-plugin` if needed.

### Start all services

```bash
docker compose up -d
```

Infrastructure started:

| Service | Port(s) | Credentials |
|---------|---------|-------------|
| PostgreSQL 16 | `5432` | `f1predict / f1predict` |
| pitwall-api | `8080` | — |

`infra/init-db.sql` creates `pitwall_db` on first start. Use
`docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d` to get
the host ports.

### Stop

```bash
docker compose down        # keep volumes
docker compose down -v     # also delete postgres data
```

---

## Backend

One Spring Boot app, `pitwall-api`, on port 8080, plus Postgres. That is the
whole backend: a small user base does not need more, and it fits a 4 GB server.

`pitwall-api` is a modular monolith. Auth, league, prediction, scoring,
notification, analytics and F1 data were separate Spring Boot services, with an
API gateway, RabbitMQ and Redis between them, until they were consolidated.
Each domain keeps its own package under `com.f1predict.*` and its own tables;
they share one process and one database (`pitwall_db`).

Where a domain needs something from another, it calls a published in-process
contract rather than making an HTTP request:

| Contract | Provider | Consumer |
|----------|----------|----------|
| `prediction.api.PredictionDirectory` | `PredictionService` | scoring |
| `league.api.LeagueDirectory` | `LeagueService` | scoring |
| `scoring.api.ScoringDirectory` | `ScoringDirectoryService` | prediction, league |
| `integration.f1data.F1DataClient` | f1data repositories, `LiveSessionService` | prediction, scoring |

What the gateway did is `com.f1predict.edge`:
- **JWT** check on protected paths, and `X-User-Id` set from the token (any
  client-supplied value is always stripped, so it cannot be forged).
- **CORS** for the web app origins (`cors.allowed-origins`).
- **Rate limit** on `POST /leagues/join`, per user, in memory. The `/auth`
  limit is in nginx.
- Paths with an `internal` segment answer 404 from outside.

**Flyway** runs the migrations; `f1data` tables are V13 to V15.

### Key event flows

All events are Spring `ApplicationEvent`s. The F1 data events are handled
`@Async`, so a slow or failing consumer never holds up the poller or the
others (see `config/AsyncEventsConfig`).

```
prediction  →  PredictionLockedEvent    →  notification, analytics
scoring     →  StandingsUpdatedEvent    →  analytics
f1data      →  SessionCompleteEvent     →  prediction, notification, analytics   (async)
f1data      →  RaceResultFinalEvent     →  scoring, notification, analytics      (async)
f1data      →  ResultAmendedEvent       →  scoring, notification                 (async)
```

Live positions go from the OpenF1 poller straight to WebSocket subscribers on
`/topic/live/race/<raceId>` (endpoint `/ws?token=<jwt>`).

---

## Scoring Overview

**Top-N predictions (proximity scoring):**
- Exact finish (Δ=0) → 10 pts
- 1 off (|Δ|=1) → 7 pts
- 2 off (|Δ|=2) → 2 pts
- Within configured range → 1 pt

**Bonus bets:**
- FASTEST_LAP, DNF_DSQ_DNS, SC_DEPLOYED, SC_COUNT
- Win: `floor(stake × multiplier)`; Lose: `−stake`
- Multipliers configured per league

**Modifiers:**
- Partial distance race (<75%): all points halved
- Race cancelled: zero points for all users

---

## Web Frontend (`web/`)

Built with **Vite 5 + React 18 + TypeScript** (strict), **Tailwind CSS v3**.

### Running locally

```bash
cd web
cp .env.example .env       # set VITE_API_BASE_URL if needed
npm install
npm run dev                # http://localhost:5173
```

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_BASE_URL` | `http://localhost:8080` | API Gateway base URL |
| `VITE_WS_BASE_URL` | derived from `VITE_API_BASE_URL` | WebSocket base (ws:// prefix) |

### Key pages

| Route | Page | Description |
|-------|------|-------------|
| `/` | Home | Next race, quick-predict CTA |
| `/predict/:raceId` | PredictPage | Drag-and-drop top-10 + bonus bets |
| `/races/:raceId/live` | LiveRaceDashboardPage | Real-time position grid via STOMP WebSocket |
| `/leagues` | LeaguesPage | League list, create / join |
| `/leagues/:id` | LeagueDetailPage | Standings, member list |

---

## Mobile App (`mobile/`)

React Native (Expo SDK 51), targeting iOS 16+ and Android API 35.

### Running locally

```bash
cd mobile
npm install
npx expo start          # scan QR code with Expo Go, or press i/a for simulator
```

| Variable | Where | Description |
|----------|-------|-------------|
| `EXPO_PUBLIC_API_URL` | `.env` | API Gateway base URL |

### Key screens

| Screen | Description |
|--------|-------------|
| HomeScreen | Next race info + navigate to live dashboard |
| PredictScreen | Submit top-10 prediction + bonus bets |
| LiveRaceScreen | Polling-based live position grid + projected scores |
| LeaguesScreen → LeagueDetailScreen | League list and standings |
| ProfileScreen | Account info, notification preferences |

The mobile app polls `/live/positions`, `/live/race-state`, and `/scores/races/{id}/projected` every 5 seconds. Polling pauses automatically when the app is in the background (`AppState`) and resumes immediately on foreground.

### Building for release

```bash
# Install EAS CLI
npm install -g eas-cli
eas login

# Development build (simulator)
eas build --platform ios --profile development

# Production build + submit
eas build --platform all --profile production --auto-submit
```

Store builds run in GitHub Actions without EAS: `release-ios.yml` (TestFlight) and `release-android.yml` (Play internal track, or the closed test on a manual run), on `v*.*.*` tags or a manual run.

---

## Performance Testing

Load tests use [k6](https://k6.io/). See [perf/README.md](perf/README.md).

```bash
k6 run perf/scripts/auth.js         # auth endpoints, 20 VUs
k6 run perf/scripts/predictions.js  # prediction submit/fetch, ramp to 50 VUs
k6 run perf/scripts/live.js         # 100 VUs polling live endpoints every 5s
```

---

## CI/CD

| Workflow | Trigger | Jobs |
|----------|---------|------|
| `ci.yml` | PRs; pushes to `dev` and `main` | Gradle tests, Docker smoke test, web and mobile TypeScript checks, mobile version = `VERSION` |
| `deploy.yml` | Push to `main` | Build + push the `pitwall-api` image to `ghcr.io`, SSH deploy, smoke tests (test stack started, tested, stopped) |
| `release-ios.yml` | Push tag `v*.*.*`, manual | `expo prebuild` + Xcode archive, upload to TestFlight (app-ci) |
| `ios-nightly.yml` | Nightly | Runs `release-ios.yml` on `dev` if `mobile/` changed |
| `release-android.yml` | Push tag `v*.*.*`, manual | `expo prebuild` + Gradle `bundleRelease` signed with the upload key, AAB artifact, Play internal track (manual run: or the closed test); skips without the keystore secrets |

### Required GitHub Secrets

| Secret | Used by |
|--------|---------|
| `DEPLOY_SSH_KEY` | `deploy.yml` — SSH private key for production server |
| `DEPLOY_KNOWN_HOSTS` | `deploy.yml` — known_hosts entry for production server |
| `DEPLOY_USER` | `deploy.yml` — SSH username |
| `DEPLOY_HOST` | `deploy.yml` — production server hostname |
| `JWT_SECRET` | `deploy.yml` (via prod compose) |
| `APNS_TEAM_ID`, `APNS_KEY_ID`, `APNS_AUTH_KEY`, `APNS_BUNDLE_ID` | push notifications |
| `FIREBASE_CREDENTIALS_JSON` | FCM push notifications |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `IOS_DEV_CERT_P12`, `IOS_DEV_CERT_PASSWORD` | `release-ios.yml` — TestFlight |
| `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD` | `release-android.yml` — upload key |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_KEY` | `release-android.yml` — Play upload (optional) |

### Production server sizing

**Minimum server: 2 vCPU / 4 GB (e.g. Hetzner CX23), plus ~2 GB swap.**

Production (`/opt/f1predict`) is two containers: Postgres and `pitwall-api`,
published on `127.0.0.1:8080` behind host nginx. The test stack
(`~/f1predict-test`, project name `f1predict-test`, `127.0.0.1:8090`) is on
demand: the deploy starts it, smoke-tests it and stops it again.

Every container has an explicit `mem_limit`, and `JAVA_TOOL_OPTIONS` makes the
JVM size its heap from that limit. Without one the JVM sizes itself from host
RAM, and with `restart: unless-stopped` an OOM kill becomes a restart loop that
starves sshd and takes SSH deploys down with it. That happened once.

| | prod | test (only while deploying) |
|---|---|---|
| Postgres | 768m | 384m |
| pitwall-api | 1280m (heap 60%) | 768m (heap 60%) |
| **Stack total** | **~2.0 GB** | **~1.2 GB** |

Before the consolidation the same two stacks were 14 containers and needed an
8 GB server.

To run the test stack by hand:

```bash
cd ~/f1predict-test && docker compose --project-name f1predict-test \
  -f docker-compose.yml -f docker-compose.test.yml start
```

Add swap if the server has none (Hetzner cloud images ship without it):

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Migrating an existing deployment

The consolidation replaces seven databases with one. A server that already ran the
split services has data in `auth_db`, `league_db`, `prediction_db`, `scoring_db`,
`notification_db`, `analytics_db` and `f1data_db`; the new app reads `pitwall_db`. Coming up
against an empty `pitwall_db` would leave that data stranded — not lost, since
the old databases are never dropped, but invisible, and the app would look like a
fresh install.

**The deploy handles this.** No manual step is needed; `deploy.yml` runs, in
order:

1. **Pre-deploy backup** — before any image is pulled or container replaced,
   every database on the box is dumped to `/opt/f1predict/backups/`. A failure
   here fails the deploy.
2. **Retire the old containers** (per-service JVMs, gateway, f1-data-service,
   RabbitMQ, Redis, web-static) so the new one starts with memory free.
3. **Create `pitwall_db`** if absent, so Flyway finds its database on the first
   attempt.
4. **Pull and start** `pitwall-api`.
5. **Consolidate** — once `pitwall-api` has applied its 15 migrations,
   `infra/consolidate-databases.sh` copies each old database's rows into
   `pitwall_db` and restarts `pitwall-api`.

Why a plain data copy is enough: `pitwall-api`'s migrations are the seven services'
migrations renumbered, byte-for-byte identical, so `pitwall_db`'s schema is
exactly the union of the seven. All 21 table names are distinct, and no foreign key crosses what used to be a database boundary — every
`REFERENCES` stays inside its own domain. There is nothing to transform.

`consolidate-databases.sh` is safe to run on every deploy:

- **Idempotent** — a table is skipped if `pitwall_db` already holds rows for it,
  so a re-run after a partial failure resumes rather than duplicating.
- **Read-only against the sources** — nothing is dropped. Reclaim the old
  databases by hand once you are satisfied; the script prints the `DROP DATABASE`
  commands.
- **Copies in foreign-key order** — parents first, table by table, rather than
  `pg_dump`'s alphabetical order (which would put `league_members` before
  `leagues`).
- **Resets `BIGSERIAL` sequences** past the copied rows, so the next insert does
  not collide with an existing id.
- **Aborts before writing** if `pitwall_db` is missing, if Flyway has not finished,
  or if `league_db` holds duplicate invite codes (legal before V12 added the
  `UNIQUE` constraint — the error names the codes).
- **Exits 0 having done nothing** when the old databases are absent or empty, so
  a fresh box and an already-consolidated box both pass.

Run it by hand, or preview without writing:

```bash
STACK_DIR=/opt/f1predict /opt/f1predict/consolidate-databases.sh
DRY_RUN=1 STACK_DIR=/opt/f1predict /opt/f1predict/consolidate-databases.sh
```

### Rate limiting

| Route | Limit | Key | Where |
|-------|-------|-----|-------|
| `/auth/**` | 5/s, burst 10 | client IP | nginx (`nginx-pitwall.conf`) |
| `POST /leagues/join` | 6 back-to-back, then 1 per 10 s | authenticated user | `pitwall-api` (`edge.EdgeFilter`) |

`/auth` is limited in nginx because that is where the client address is
reliable: `set_real_ip_from` trusts only Cloudflare's published ranges, so a
request that reaches the origin directly keeps its real peer address whatever
headers it sends.

`POST /leagues/join` is the one endpoint where an invite code alone grants entry
to a private league, so it is limited per user rather than per IP. The user id
comes from the verified JWT, so it cannot be rotated by an attacker. Against a
50-bit invite code, ~8,600 attempts/day/account is roughly 3.5e7 years for even
odds. The buckets are in memory: a restart refills them, which only ever errs
towards letting a user in.

### Database backups

`deploy.yml` installs `infra/backup-db.sh` on the production server and registers
a cron entry for **03:15 UTC daily**. Each run dumps `pitwall_db`,
gzips them into `/opt/f1predict/backups/`, and prunes anything older than 7 days.

The same script also runs once per deploy, before anything on the box changes,
over *every* database it finds rather than just that one — see
[Migrating an existing deployment](#migrating-an-existing-deployment). Override
the list for a one-off:

```bash
DATABASES="auth_db league_db" STACK_DIR=/opt/f1predict /opt/f1predict/backup-db.sh
```

```bash
/opt/f1predict/backup-db.sh       # run on demand
tail /opt/f1predict/backups/cron.log
ls -lh /opt/f1predict/backups/
```

A local dump sits on the same disk as the database it protects, so it covers a bad
migration or a wrong `DELETE` but not disk loss. For off-box copies, set these in
`/opt/f1predict/.env` and the script uploads each dump to Cloudflare R2 (it shells
out to the `amazon/aws-cli` container, so nothing needs installing on the VPS):

| Variable | Value |
|----------|-------|
| `R2_BUCKET` | bucket name |
| `R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | R2 API token key id |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret |

Set a lifecycle rule on the bucket to expire old objects; the script only prunes
local copies.

Restore a dump into a running stack:

```bash
gunzip -c /opt/f1predict/backups/pitwall_db-<stamp>.sql.gz \
  | docker exec -i f1predict-postgres-1 psql -U f1predict -d pitwall_db
```

---

## Design tokens

CSS custom properties in `web/src/styles/tokens.css`:
- **F1 Red:** `#E8002D` · **F1 Orange:** `#FF8000`
- Dark mode: bg `#0a0a0a`, surface `#1a1a1a`
- Light mode: bg `#f5f5f5`, surface `#ffffff`
- Exposed as Tailwind utilities (`text-f1-red`, `bg-surface`, `border-border`, etc.)

Mobile uses matching constants in `mobile/src/theme/tokens.ts`.
