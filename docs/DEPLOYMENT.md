# Deployment

Everything set up by hand, so the next person (or Claude) does not have to
ask. Add a line the moment a manual step is done. Server sizing, backups and
rate limiting are explained in the [README](../README.md#cicd).

## Branches

`feature/` or `bugfix/` → `dev` → release PR (merge commit) → `main` →
tag `vX.Y.Z`. See the shared
[POLICIES.md](https://github.com/dhuelin/app-ci/blob/main/POLICIES.md).
A push to `main` tests and deploys the API, then the web app (`deploy.yml`).

## Repository settings (once)

- [x] Create `dev` (done 2026-12-10, from `30e97044`, the reviewed
      consolidation work that had not reached `main`).
- [x] Settings → General: make `dev` the default branch.
- [x] Settings → General: "Automatically delete head branches" on; allow
      squash merging and merge commits.
- [ ] Settings → Rules: protect `dev` and `main` (no direct pushes, PR
      required, "Branch name" check required).
- [ ] Settings → Actions → General: workflow permissions read-only.
- [ ] Settings → Advanced Security: switch on Dependabot alerts and security
      updates. The monthly version updates (`.github/dependabot.yml`) run
      without it.

## Backend

- Host: one VPS, Docker Compose, host nginx
  (`.github/deploy/nginx-pitwall.conf`). Production in `/opt/pitwall-guru`
  (Postgres + `pitwall-api` on `127.0.0.1:8080`); the test site in
  `~/pitwall-guru-test` (`127.0.0.1:8090`), always on, deployed from `dev`
  by `deploy-test.yml` ([SIMULATION.md](SIMULATION.md)).
- Names (#456): the first production deploy with the new name moves the database once
  (`infra/rename-stack.sh`) and goes back by itself if anything fails. Before it, run
  as root: `mv /opt/f1predict /opt/pitwall-guru && ln -s /opt/pitwall-guru /opt/f1predict`;
  after it, `bash /opt/pitwall-guru/install-nginx.sh setup`. The old volumes
  (`f1predict_postgres_data`, `f1predict-test_postgres_data`) stay until the owner
  agrees to delete them.
- The server is a Hetzner CX23 (2 vCPU, 4 GB). It should have 2 GB swap, and has
  none yet (#401; commands in the README). The old per-service databases
  (`auth_db`, `league_db`, `prediction_db`, `scoring_db`, `notification_db`,
  `analytics_db`, `f1data_db`) are no longer read by anything; the owner decides
  when to drop them.
- Deploy: `deploy.yml` over SSH, images from GHCR.
- Secrets: repository secrets listed in the README (`DEPLOY_*`, Cloudflare,
  store keys); server `.env` holds `JWT_SECRET` and push keys.
- nginx proxies `/invites/*` (public invite previews, #179) with its own
  rate limit (`pitwall_invites`, 2 r/s per address).
- The deploys install both nginx files through `infra/install-nginx.sh`, once
  the owner has run `bash /opt/pitwall-guru/install-nginx.sh setup` as root on the
  server (or the copy in `~/pitwall-guru-test` of the deploy user). It allows the
  deploy user exactly two commands, `pitwall-nginx prod` and `pitwall-nginx test`.
  Before that, and after a change to the script, the deploy shows a warning.
- HTTPS between Cloudflare and the server: nginx also listens on 443 with a
  Cloudflare origin certificate for `pitwall.guru` and `*.pitwall.guru` in
  `/etc/ssl/pitwall` (`origin.pem`, `origin.key`). The key was created on the
  server and exists only there. Both sites need these files: without them nginx
  refuses the configuration and the deploy keeps the previous one. On a new
  server, create a key and a request (`openssl req -new`), have it signed under
  SSL/TLS > Origin Server in the Cloudflare dashboard, and install both files
  before the first deploy. Cloudflare's mode is per domain, so production and
  the test site have to answer on 443 before it is set to Full (strict).
- Race rulings (#192): the F1 feed has no half-points or cancelled flag, so
  the owner sets them with
  `POST /f1/admin/races/{raceId}/ruling?session=RACE&ruling=HALF_POINTS|CANCELLED|NORMAL`
  (signed in; the session is re-scored). Only user ids in `PITWALL_ADMINS`
  (server `.env`, comma-separated) may call it. The deploy adds the ids of
  the repository variable `PITWALL_ADMINS` to the server's list; to remove one, edit both.
- Late corrections (#408): results are checked for changes every hour for 48
  hours after a race. For a later correction, the same accounts call
  `POST /f1/admin/races/{raceId}/recheck?session=RACE|SPRINT`. It fetches the
  results again and re-scores if something changed. It also picks up results
  that came more than four days late. A change sends the "Scores updated" push.
  `changed: false` means the results are the same, or there are none; for a
  cancelled race, set the ruling to `NORMAL` first.
- Reported names (#387): `https://app.pitwall.guru/admin/names`, for the same
  accounts. "Reset name" gives the player or league a neutral name, "Keep"
  closes the reports. New reports are also announced to `support@pitwall.guru`
  (`SUPPORT_EMAIL`), at most every ten minutes, once there is a mail server and
  that mailbox. The refused
  words are in `pitwall-api/src/main/resources/name-filter.txt`.
- Usage numbers (#351): `https://app.pitwall.guru/admin/usage`, for the same
  `PITWALL_ADMINS` accounts. Opened with another account, the page shows the
  id to add. Counted by `pitwall-api` from the apps' own requests, so there is
  no analytics account or key. Clients are told apart by User-Agent
  (`analytics/usage/Platform.java`); anything else, such as the smoke test's
  curl, is not counted. If someone objects by email to being counted (the
  privacy policy offers it), run on `pitwall_db`, with their id from `users`:
  `INSERT INTO usage_opt_outs VALUES ('<id>');`,
  `DELETE FROM usage_active_users WHERE user_id = '<id>';` and
  `DELETE FROM usage_sign_up_sources WHERE user_id = '<id>';`. It takes effect
  the next day at the latest.
- Race totals for the owner's dashboard (`dhuelin/huelin-ops`):
  `GET https://pitwall.guru/analytics/race-totals` with the header
  `X-Pitwall-Stats-Key`. Counts only: how many people predicted the latest race,
  the one before and the next, how many of the race before came back, and new
  accounts in 7 days. The key is the repository secret `PITWALL_STATS_KEY` (32
  or more letters and digits); the deploy writes it to the server. Without a key,
  or with a wrong one, the address is a 404.
- Links in posts (#393): add `?ref=<channel>` to `https://app.pitwall.guru/`, with
  a channel from `analytics/usage/SignUpSource.java` in lower case (`reddit`,
  `discord`, `instagram`, `tiktok`, `youtube`, `x`, `site`). The usage page then shows how
  far each channel's new players got. Invite links count by themselves, or as
  the channel if they carry a `?ref=` too. A sign-up in the phone app only
  counts as an invite, never as a channel.

## Web

Cloudflare Pages project `pitwall-app`, deployed by `deploy-web.yml`.

Invite links are `<web app origin>/join/<key>`, and the web app
runs on its own host, `app.pitwall.guru`. The mobile app builds links from
`EXPO_PUBLIC_WEB_APP_URL` (default `https://app.pitwall.guru`).

## Monitoring

`dhuelin/huelin-ops` checks `https://pitwall.guru/actuator/health`,
`https://pitwall.guru/` and `https://pitwall.huelin.dev/` every 5 minutes
and alerts on Telegram.

## Crash reports

Sentry, free plan (5,000 errors a month, one user), EU region (#359). Both apps
report uncaught errors; the code is `debug/crash.ts` in `web/src` and
`mobile/src`, which also decides what may leave the device. A build without a
DSN sends nothing, and neither do local builds or the test season.

- Organization `moonwise-labs` (EU, made 2026-12-28), projects `pitwall-web` and `pitwall-mobile`. A DSN is not a secret: it goes
  into `VITE_SENTRY_DSN` in `deploy-web.yml` and `EXPO_PUBLIC_SENTRY_DSN` under
  `production` in `mobile/eas.json`.
- Secret `SENTRY_AUTH_TOKEN` (an organization token): the release builds upload
  source maps with it, so reports show our code. Without it, or when the upload
  fails, builds still pass and reports show minified code.
- Both projects do not store IP addresses, and an advanced data scrubbing rule
  removes the country Sentry works out from them. In `pitwall-mobile` it also
  removes the device hash and region that native crash reports carry, which
  `cleanEvent` never sees. Still to do by the owner: Settings → Legal & Compliance → accept the data processing addendum.
- Check a build: debug mode (seven taps on the version line) → "Send a test
  crash report".

## App identity and store accounts

| Item | Value |
| --- | --- |
| App name | Pitwall Guru |
| Domain | pitwall.guru |
| iOS bundle ID / Android package | `dev.huelin.pitwallguru` |
| Apple Team ID | `P46W22T3X8` |
| Deep-link scheme | `pitwallguru://` |

### Done

| Date | Where | What |
| --- | --- | --- |
| 2026-12-10 | Apple Developer → Identifiers | App ID `dev.huelin.pitwallguru` ("Pitwall Guru") with Push Notifications and Sign in with Apple (primary App ID). |
| 2026-12-10 | Firebase | Project `pitwall-guru` (Google Analytics and Gemini off). Android app and Apple app registered for `dev.huelin.pitwallguru`. |
| 2026-12-10 | Google Cloud `pitwall-guru` → Google Auth Platform | Branding "Pitwall Guru", audience External (still in **testing**: only listed test users can sign in). |
| 2026-12-10 | Google Cloud `pitwall-guru` → Clients | iOS client `382282955392-gqsh8v86eecgv8un4auvv3fhbe2tue90.apps.googleusercontent.com` (bundle `dev.huelin.pitwallguru`, team `P46W22T3X8`). Web client "Pitwall Guru Web (server)" `382282955392-9uokcpui9tieqfr4luv6j8d0opibuss6.apps.googleusercontent.com`. The web client secret lives only in the console. |
| 2026-12-10 | App Store Connect | App "Pitwall Guru", Apple ID 6845694287, SKU `pitwall-guru-ios`, en-US. 1.0 listing texts, support and marketing URLs, subtitle and categories (Sports, Games → Sports) saved from `mobile/store/listing.json`. Age rating, App Privacy, content rights and privacy URL still empty. |
| 2026-12-10 | Play Console (developer account Huelin.dev) | App "Pitwall Guru", package `dev.huelin.pitwallguru`, game, free. Default listing texts saved as draft, category Games → Sports, contact `support@pitwall.guru`, website `https://pitwall.guru`. Graphics, App content forms and privacy URL still to do. |
| 2026-12-11 | Play Console → listing and App content | Icon and feature graphic uploaded (`mobile/store/graphics/`). Privacy policy `https://pitwall.guru/privacy`. Declared: no ads, no advertising ID, not a government app, no financial or health features. Data safety drafted as in `mobile/store/README.md` (saves once Target audience is done). |
| 2026-12-11 | Play Console → Content ratings | IARC questionnaire filed with the owner's OK (contact support@pitwall.guru). Result: PEGI 18, ESRB Teen, USK 16, Australia R18+; refused in South Korea. Answers in `mobile/store/README.md`. |
| 2026-12-11 | App Store Connect → TestFlight | First prototype 1.0.0 (build 1) uploaded for internal testing, built by hand on the owner's Mac: `npx expo prebuild --platform ios`, then `xcodebuild archive` with the Apple Development certificate and export (app-store-connect, upload) with App Store Connect API key `Z6S2F7C8XG` (issuer `3b81fbed-8509-406b-9fb2-fc1eb37cfbb3`), as app-ci's `ios-testflight.yml` does. There is no Expo account, so `mobile-release.yml` (EAS) cannot run yet. The next upload needs build number 2 or higher. |
| 2026-12-11 | App Store Connect → TestFlight | 1.1.0 (build 2) uploaded from the owner's Mac the same way. |
| 2026-12-11 | GitHub → Secrets → Actions | `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `IOS_DEV_CERT_P12` (Apple Development cert + key, `Certificates.p12` on the owner's Mac), `IOS_DEV_CERT_PASSWORD` set by the owner. From now on TestFlight builds run in `release-ios.yml` (build number = run number + 100); no Mac needed (#268). |
| 2026-12-13 | Owner's Mac + GitHub → Secrets → Actions | Android upload key made (#318): `~/Documents/pitwall-android-keys/pitwall-upload.jks`, alias `upload`, RSA 2048, valid to 2054; password beside it in `PASSWORD.txt` (to move into the password manager). Secrets `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS` set. Upload certificate SHA-1 `92:8C:E2:D7:29:EA:6A:37:2E:68:E2:44:06:34:34:C2:06:00:7B:87`, SHA-256 `2B:CE:A4:A5:07:71:76:1B:9E:8F:5C:BF:16:02:8E:42:FA:A2:DD:04:1A:50:86:81:E1:58:8A:3F:54:C2:9D:1D`. First signed AAB: `release-android.yml` run 49133856042 (versionCode 102). |
| 2026-12-14 | Play Console → Internal testing | First AAB (versionCode 102, run 49133856042) uploaded by hand by the owner; Play App Signing manages the app signing key. CI uploads work from now on once `GOOGLE_PLAY_SERVICE_ACCOUNT_KEY` is set. |
| 2026-12-14 | Google Cloud (`pitwall-guru`) + Play Console + GitHub secret | Play uploads from CI (#318): Google Play Android Developer API enabled; service account `play-publisher@pitwall-guru.iam.gserviceaccount.com` (no Cloud roles), one JSON key stored as `GOOGLE_PLAY_SERVICE_ACCOUNT_KEY` (no local copy kept; to rotate, create a new key and replace the secret). Play Console → Users and permissions: that account, Pitwall Guru only, "Release apps to testing tracks" + view permissions, no admin, no production. First CI upload: run 49192766860, versionCode 103 on the internal track. |
| 2026-12-14 | Google Cloud (`pitwall-guru`) + Firebase + Play Console | Android sign-in (#336). Play app signing key: SHA-1 `43:83:70:B1:2C:C2:7F:88:B5:B1:37:48:A2:93:5B:34:CE:08:B1:A6`, SHA-256 `55:5C:9B:19:CA:44:33:3F:19:D7:92:FB:E4:46:27:E1:E4:7E:19:68:63:7C:72:7E:48:2E:8B:04:4C:34:D0:8D`. OAuth clients for `dev.huelin.pitwallguru`: "Pitwall Guru Android (Play signing)" `382282955392-rsgivhb3tg7mmurlsh8u1lddqj9k7e78.apps.googleusercontent.com` (shipped in the app) and "Pitwall Guru Android (upload key)" `382282955392-fqls2s5kaiqu29cskti6he2qc4qibrtk.apps.googleusercontent.com`; both are in the API's `GOOGLE_CLIENT_ID` list via `deploy.yml`. Firebase Android app holds SHA-1 and SHA-256 of both keys. `assetlinks.json` lists the upload key, the Play signing key and the key in Play's own Digital Asset Links snippet (`5A:CA:4C:…:A8:F6`), so invite links open Play builds (#329). |
| 2026-12-14 | Google Cloud (`pitwall-guru`) + Firebase + GitHub → Secrets → Actions | Android push (#336). Service account `fcm-sender@pitwall-guru.iam.gserviceaccount.com` with one role, Firebase Cloud Messaging API Admin (push-only by the owner's choice, not the Firebase Admin SDK key); one JSON key stored as `FIREBASE_CREDENTIALS_JSON`, no local copy (to rotate: new key, replace the secret, delete the old key). The production deploy writes it base64-encoded into the server `.env`; deleting the secret does not remove it there. `google-services.json` of the Firebase Android app (with both keys' fingerprints) stored base64-encoded as `GOOGLE_SERVICES_JSON_BASE64`; `release-android.yml` writes it before prebuild. Both must stay in the same Firebase project. iOS uses APNs directly and needs no `GoogleService-Info.plist`. |
| 2027-01-02 | App Store Connect | Name "Pitwall Guru: Race Predictions", subtitle, description and keywords saved from `mobile/store/listing.json` (#390). Draft only, nothing submitted. |
| 2027-01-02 | Play Console → Default store listing | Short and full description from `mobile/store/listing.json` and six phone screenshots from `mobile/store/screenshots/google-play/` saved (#390). Draft only, nothing sent for review. |

### Still to do before the first store build

- [ ] **APNs key** (#453): Apple Developer → Keys → create a key with Apple Push Notifications service (Sandbox & Production). Download the `.p8` once, keep a copy in the password manager, and store it as the secrets `APNS_KEY_ID` (10 characters) and `APNS_AUTH_KEY` (the whole text of the file). The next production deploy writes them to the server; deleting the secrets does not remove them there.
- [ ] **Sign in with Apple key** (#386): Apple requires that deleting an account also ends its Sign in with Apple. Apple Developer → Keys → create a key named "Pitwall Guru Sign in with Apple", tick Sign in with Apple, Configure → primary App ID `dev.huelin.pitwallguru`. Download the `.p8` once, keep a copy in the password manager, and store it as the secrets `APPLE_KEY_ID` (10 characters) and `APPLE_AUTH_KEY` (the whole text of the file). The next production deploy writes them to the server. **Do this before submitting to the App Store.** Check, on production (the test server has no key): delete an account that signed in with Apple some time ago; Pitwall Guru must be gone from the iPhone's Settings → your name → Sign in with Apple.
- [ ] **Crash reports** (#359, see "Crash reports" below): the secret `SENTRY_AUTH_TOKEN`, the updated privacy policy on `pitwall.guru/privacy` (`dhuelin/pitwall-launch`) before the release that turns them on, and the crash data answers in both store forms (`mobile/store/README.md`).
- [ ] **Invite links open the app (iOS)** (#329): the app now has the Associated Domains entitlement (`applinks:app.pitwall.guru`). Automatic signing adds the capability to the App ID; if a TestFlight build fails on provisioning, enable Associated Domains on `dev.huelin.pitwallguru` in Apple Developer → Identifiers. Check `https://app.pitwall.guru/.well-known/apple-app-site-association` serves JSON.
- [ ] **Server environment**: `GOOGLE_CLIENT_ID` (see the audience note below). The deploy sets `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APNS_BUNDLE_ID` and `APNS_TEAM_ID` itself (#452).
- [ ] **Google Play closed test** (#373): the rule applies to this account (owner, 2026-12-26). Start about 11 January, 25 January at the latest: `mobile/store/closed-test.md`.
- [ ] **Google sign-in on Android, device check** (#336): sign in with Google on a Play internal build. If Google answers "Custom URI scheme is not enabled", turn on Advanced settings → "Enable custom URI scheme" on the Play signing Android client.
- [ ] **Publish the OAuth consent screen** (Google Auth Platform → Audience → Publish app) before launch. Only basic scopes are used, so no Google verification is needed.
- [ ] **Store forms**: App Store age rating, App Privacy, content rights; Play sign-in details (review account and password, owner only), target audience, then submit the data safety draft. Check the "Before submission" table of `mobile/store/README.md` first.
- [ ] **Store graphics**: App Store icon 1024x1024, and the iPhone screenshots: in App Store Connect → Media Manager, drag the six files of `mobile/store/screenshots/iphone-6.3/` into "iPhone with Dynamic Island (medium display)", in order 1 to 6 (`iphone-6.9/` into "large display" is optional). The Play graphics and screenshots are done.
- [ ] **Owner account**: open `https://app.pitwall.guru/admin/usage`, copy the id it shows into the repository variable `PITWALL_ADMINS` (GitHub → Settings → Secrets and variables → Actions → Variables) and deploy. Then you can see usage and rule a race half points or cancelled.
- [ ] **Usage in the store forms** (#351): before the release with usage analytics ships, publish the updated privacy policy (`dhuelin/pitwall-launch`) and add App interactions to the Play data safety draft; App Store privacy answers as in `mobile/store/README.md`.
- [ ] **Sending email** (#372): owner chose Resend on 2026-12-29 (free plan: 100 emails a day, 3,000 a month; anything over that is dropped, so check the plan before the launch). In Resend, add the domain `pitwall.guru` in the region Ireland, with click and open tracking off, and copy its DNS records into Cloudflare as "DNS only". Create an API key with sending access for that domain only and store it as the secret `RESEND_API_KEY`. Deploy once Resend shows the domain as verified: before that every send fails, and only the API log says so. The next production deploy writes `SPRING_MAIL_*` to the server's `.env`; until then it warns. Publish the updated privacy policy (`dhuelin/pitwall-launch`) before that deploy. Then ask for a password reset and check that it lands in the inbox.
- [ ] **Email to hidden Apple addresses** (#372, #398): Apple forwards mail to "Hide My Email" addresses only from registered senders. Apple Developer → Certificates, Identifiers & Profiles → Services → Sign in with Apple for Email Communication → Configure → register `pitwall.guru` and `send.pitwall.guru` (the return address Resend uses). Check: ask for a password reset for an account that hides its email.
- [ ] **Mailboxes**: incoming mail for `pitwall.guru` runs on iCloud (custom domain, MX and SPF records in Cloudflare; leave them as they are). Check that `support@`, `privacy@` and `reviewer@pitwall.guru` all arrive. Apple's support URL and Play's deletion page both rely on them.
- [ ] **Pages**: `pitwall.guru/privacy` and `/support` come from `dhuelin/pitwall-launch` (PR #26). Deploy workflow ran 2026-12-10, so they are live on `pitwall.huelin.dev`. Still needed: a production deploy here (it syncs `gh-pages` into `/opt/pitwall-guru/web-static`). Check that `https://pitwall.guru/privacy#delete` returns 200 before entering the URLs in the consoles.
- [ ] **Backup retention**: the privacy policy promises deleted accounts leave backups within 30 days. Local dumps keep 7 days; if R2 off-box backups are enabled, give the bucket a 30-day lifecycle rule.

## Live timing (optional)

OpenF1 gives data of finished sessions to everyone, but data of a running session
only to a paid account (#377). With one, add `OPENF1_USERNAME` and
`OPENF1_PASSWORD` to `/opt/pitwall-guru/.env` on the server and deploy. Put the
password in single quotes if it has a `$` or `#`. Without them the Live screen
says that there is no live timing right now.

The owner decided on 2026-12-29 to hide the Live screen for the launch. To bring it
back: add the account, set `LIVE_SCREEN` to `true` in `web/src/lib/features.ts` and
`mobile/src/lib/features.ts`, restore the hint `profile.notifyRaceStartHint` on the
web, turn the race-day test in `web/e2e/phone.spec.ts` around, and test it in a real session.

## Open questions

- Is a payment method on file at Hetzner?
