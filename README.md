# Pitwall Guru

Pitwall Guru ([pitwall.guru](https://pitwall.guru)) is a social race prediction platform where friends compete in private leagues by predicting race outcomes and earning points. Supports top-10 finishing order predictions, bonus bets, a live race dashboard, and push notifications.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Java 21, Spring Boot 4, one app (`pitwall-api`) |
| Web frontend | React 18 + TypeScript, Vite 6, Tailwind CSS v3 |
| Mobile | React Native (Expo SDK 58), iOS and Android |
| Edge | nginx (TLS, /auth rate limit) in front; JWT check, CORS and the join limit in the app |
| Data | PostgreSQL 16, one database (`pitwall_db`) |
| Real-time | STOMP over WebSocket, Spring's in-memory broker |
| Live data | OpenF1 API (live positions, race control, laps) |
| Notifications | APNs (Pushy) + FCM (Firebase Admin SDK) |
| CI/CD | GitHub Actions — build, test, Docker image push, SSH deploy |
| Mobile release | GitHub Actions: iOS to TestFlight (`release-ios.yml`), Android to the Play internal track (`release-android.yml`). No Expo account |

> Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies. Never use F1, Formula 1, Formula One or Grand Prix in the app name, logo, store keywords or domain.

---

## Local Development

### Prerequisites

- Node 24 for the web and phone apps
- Docker Engine 25+ with the **Compose v2 plugin** (`docker compose`)

> **Note:** The legacy `docker-compose` v1 Python script is incompatible with Docker Engine 25+. Use `docker compose` (space, no hyphen). Install the plugin with `sudo apt-get install docker-compose-plugin` if needed.

### Start all services

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

| Service | Port | Credentials |
|---------|------|-------------|
| PostgreSQL 16 | `5432` | `pitwall_guru / pitwall_guru` |
| pitwall-api | `8080` | (none) |
| Web app (built) | `3000` | (none) |

`infra/init-db.sql` creates `pitwall_db` on first start. Without
`docker-compose.dev.yml` no port is reachable from your machine. To play through a
whole simulated season, see [docs/SIMULATION.md](docs/SIMULATION.md).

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
Each domain keeps its own package under `dev.huelin.pitwallguru.*` and its own tables;
they share one process and one database (`pitwall_db`).

Where a domain needs something from another, it calls a published in-process
contract rather than making an HTTP request:

| Contract | Provider | Consumer |
|----------|----------|----------|
| `prediction.api.PredictionDirectory` | `PredictionService` | scoring, league, notification, analytics |
| `league.api.LeagueDirectory` | `LeagueService` | scoring, analytics, names |
| `scoring.api.ScoringDirectory` | `ScoringDirectoryService` | prediction, league |
| `integration.f1data.F1DataClient` | f1data repositories, `LiveSessionService` | prediction, scoring, league, notification |

What the gateway did is `dev.huelin.pitwallguru.edge`:
- **JWT** check on protected paths, and `X-User-Id` set from the token (any
  client-supplied value is always stripped, so it cannot be forged).
- **CORS** for the web app origins (`cors.allowed-origins`).
- **Rate limit** on `POST /leagues/join`, per user, in memory. The `/auth`
  limit is in nginx.
- Paths with an `internal` segment answer 404 from outside.

**Flyway** runs the migrations (`src/main/resources/db/migration`).

### Key event flows

All events are Spring `ApplicationEvent`s. The F1 data events are handled
`@Async`, so a slow or failing consumer never holds up the poller or the
others (see `config/AsyncEventsConfig`).

```
prediction  →  PredictionLockedEvent    →  analytics
scoring     →  StandingsUpdatedEvent    →  analytics
scoring     →  SessionScoredEvent       →  notification                (async)
f1data      →  SessionCompleteEvent     →  prediction, analytics       (async)
f1data      →  RaceResultFinalEvent     →  scoring, analytics          (async)
f1data      →  ResultAmendedEvent       →  scoring                     (async)
```

Live positions go from the OpenF1 poller straight to WebSocket subscribers on
`/topic/live/race/<raceId>` (endpoint `/ws?token=<jwt>`). Only the poller calls
OpenF1; `/f1/live/**` and the projected scores read what it last stored.

---

## Scoring Overview

These are the defaults; each league can set its own points, bets and multiplier.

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
- The owner can rule a race or sprint half points (all points halved) or cancelled
  (zero for everyone). The F1 feed has no flag for either: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

---

## Web Frontend (`web/`)

Built with **Vite 6 + React 18 + TypeScript** (strict), **Tailwind CSS v3**.

### Running locally

```bash
cd web
cp .env.example .env       # set VITE_API_BASE_URL if needed
npm install
npm run dev                # http://localhost:5173
```

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_BASE_URL` | `http://localhost:8080` | Address of `pitwall-api` |

Checks: `npm run lint` and `npm test`. The browser tests run at phone width against a
made-up API:

```bash
npx playwright install chromium    # once
VITE_API_BASE_URL=http://api.test npm run build && npm run test:phone
```

### Key pages

| Route | Description |
|-------|-------------|
| `/` | Home: next race, first steps, season picks, leagues, last round |
| `/predict/:raceId` | Ranking and bonus bets, Grand Prix or sprint |
| `/races/:raceId/live` | Live positions over WebSocket |
| `/leagues`, `/leagues/:id` | Leagues; standings, members, rules |
| `/history` | Past rounds with picks and points |
| `/profile` | Name, notifications, theme, account deletion |
| `/join/:key` | Invite links, also signed out |
| `/admin/usage`, `/admin/names` | Owner only: usage numbers, reported names |

---

## Mobile App (`mobile/`)

React Native (Expo SDK 58), iOS 16.4 or later and Android.

### Running locally

```bash
cd mobile
npm install
cp .env.example .env     # EXPO_PUBLIC_API_BASE_URL: address of pitwall-api
npx expo run:ios         # or run:android; needs Xcode or Android Studio
```

From the Android emulator your machine is `http://10.0.2.2:8080`, not `localhost`.

### Key screens

| Screen | Description |
|--------|-------------|
| HomeScreen | Next race, first steps, season picks, leagues, last round |
| PredictScreen | Ranking and bonus bets, Grand Prix or sprint |
| LiveRaceScreen | Polling-based live position grid + projected scores |
| LeaguesScreen → LeagueDetailScreen | League list and standings |
| HistoryScreen | Past rounds with picks and points |
| ProfileScreen | Account, notification preferences |

The mobile app polls `/f1/live/positions`, `/f1/live/race-state`, and `/scores/races/{id}/projected` every 5 seconds. Polling pauses automatically when the app is in the background (`AppState`) and resumes immediately on foreground.

### Building for release

Store builds run in GitHub Actions without an Expo account: `release-ios.yml`
(TestFlight) and `release-android.yml` (Play internal track, or the closed test on a
manual run), on `v*.*.*` tags or a manual run. `mobile/eas.json` is only read for the
settings of the "production" build.

---

## CI/CD

| Workflow | Trigger | Jobs |
|----------|---------|------|
| `ci.yml` | PRs; pushes to `dev`; called by `deploy.yml` | Backend, web and mobile tests, Docker and deploy template smoke tests, mobile version = `VERSION`. PRs and `dev` run only what a change needs (`.github/ci-changes.sh`) |
| `deploy.yml` | Push to `main`, manual | CI, `pitwall-api` image to `ghcr.io`, backup, start with rollback, smoke tests, web app |
| `deploy-web.yml` | Called by `deploy.yml`, manual | Web app to Cloudflare Pages |
| `deploy-test.yml` | Push to `dev` that changes the backend or the web app, manual | Image and web app to `test.pitwall.guru`, the season simulation |
| `branch-name.yml`, `translations.yml` | PRs | Branch name; translation files are complete and parse |
| `web-phone.yml` | PRs that touch `web/` | Playwright at phone width |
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
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | `deploy-web.yml` — web app on Cloudflare Pages |
| `FIREBASE_CREDENTIALS_JSON` | FCM push notifications |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `IOS_DEV_CERT_P12`, `IOS_DEV_CERT_PASSWORD` | `release-ios.yml` — TestFlight |
| `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD` | `release-android.yml` — upload key |
| `GOOGLE_SERVICES_JSON_BASE64` | `release-android.yml` — Firebase settings for push |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_KEY` | `release-android.yml` — Play upload (optional) |

The rest lives in `/opt/pitwall-guru/.env` on the server: `JWT_SECRET` (made by the first
deploy), the APNs key, mail and R2 settings.

### Production server sizing

**Minimum server: 2 vCPU / 4 GB (e.g. Hetzner CX23), plus ~2 GB swap.**

Production (`/opt/pitwall-guru`) is two containers: Postgres and `pitwall-api`,
published on `127.0.0.1:8080` behind host nginx. The test site
(`~/pitwall-guru-test`, project name `pitwall-guru-test`, `127.0.0.1:8090`) runs beside
it all the time: the season simulation on `test.pitwall.guru`, deployed from `dev`.

Every container has an explicit `mem_limit`, and `JAVA_TOOL_OPTIONS` makes the
JVM size its heap from that limit. Without one the JVM sizes itself from host
RAM, and with `restart: unless-stopped` an OOM kill becomes a restart loop that
starves sshd and takes SSH deploys down with it. That happened once.

| | prod | test site |
|---|---|---|
| Postgres | 768m | 384m |
| pitwall-api | 1280m (heap 60%) | 768m (heap 60%) |
| Bots | | 96m |
| **Stack total** | **~2.0 GB** | **~1.2 GB** |

Before the consolidation the same two stacks were 14 containers and needed an
8 GB server.

To stop the test site when production needs the memory (`start` brings it back):

```bash
cd ~/pitwall-guru-test && docker compose --project-name pitwall-guru-test \
  -f docker-compose.yml -f docker-compose.test.yml stop
```

Add swap if the server has none (Hetzner cloud images ship without it):

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### How a production deploy runs

A push to `main` starts `deploy.yml`:

1. **Tests and image build**, side by side, for exactly that commit. Nothing touches
   the server unless both pass.
2. **Backup** of every database on the box to `/opt/pitwall-guru/backups/`. A failure
   stops the deploy.
3. **Start** (`infra/start-api.sh`): the image is already pulled, the API restarts
   once, and the script waits until it is healthy. If it isn't, the last healthy
   version is started again and the deploy fails. The failed version's log stays on
   the server as `failed-start-<stamp>.log`. `infra/test-start-api.sh` tries this out
   with throwaway containers.
4. **Clean-up** (`infra/clean-server.sh`, also after a test site deploy, and daily): images older
   than 14 days go, except those running, the last healthy one and the one before it.
   It logs how full the disk is and warns above 80 percent.
5. **Smoke tests** against the public site, then the **web app** (`deploy-web.yml`).

Container logs are capped at 100 MB each. The log of a replaced production version is
kept for 14 days in `/opt/pitwall-guru/logs/`, readable by the deploy user only; read one
with `zless`.

The server's `.env` is not rolled back, and a second deploy of the same commit replaces
that commit's image. Going back works as long as migrations only add tables and columns. Remove or rename a
column in the release after the one that stopped using it.

### Rate limiting

| Route | Limit | Key | Where |
|-------|-------|-----|-------|
| `/auth/**` | 5/s, burst 10 | client IP | nginx (`nginx-pitwall.conf`) |
| `/invites/**` | 2/s, burst 10 | client IP | nginx (`nginx-pitwall.conf`) |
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
gzips them into `/opt/pitwall-guru/backups/`, and prunes anything older than 7 days.

The same script also runs once per deploy, before anything on the box changes,
over *every* database it finds rather than just that one. Override
the list for a one-off:

```bash
DATABASES="pitwall_db" STACK_DIR=/opt/pitwall-guru /opt/pitwall-guru/backup-db.sh
```

```bash
/opt/pitwall-guru/backup-db.sh       # run on demand
tail /opt/pitwall-guru/backups/cron.log
ls -lh /opt/pitwall-guru/backups/
```

A local dump sits on the same disk as the database it protects, so it covers a bad
migration or a wrong `DELETE` but not disk loss. For off-box copies, set these in
`/opt/pitwall-guru/.env` and the script uploads each dump to Cloudflare R2 (it shells
out to the `amazon/aws-cli` container, so nothing needs installing on the VPS):

| Variable | Value |
|----------|-------|
| `R2_BUCKET` | bucket name |
| `R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | R2 API token key id |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret |

Set a lifecycle rule on the bucket to expire old objects; the script only prunes
local copies.

Restore a dump. It is loaded into a new database first; the live data is only swapped
out once all of the dump is in, and is kept under another name:

```bash
cd /opt/pitwall-guru
./restore-db.sh --check backups/pitwall_db-<stamp>.sql.gz   # practise; changes nothing
./restore-db.sh backups/pitwall_db-<stamp>.sql.gz           # asks before it swaps
```

---

## Design tokens

CSS custom properties in `web/src/styles/tokens.css`, light and dark, used through
Tailwind classes (`bg-surface`, `text-text-primary`, `border-border`, `bg-brand-fill`).
What each one is for: [docs/DESIGN.md](docs/DESIGN.md).

Mobile uses matching constants in `mobile/src/theme/tokens.ts`.
