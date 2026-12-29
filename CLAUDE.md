# Pitwall Guru

F1 race prediction leagues: one Spring Boot backend (`pitwall-api`,
with Postgres), a React web app on Cloudflare Pages
(`web/`) and an Expo app for iOS and Android (`mobile/`). Overview in
[README.md](README.md), deployment in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Policies

Pitwall Guru follows the shared policies in
[dhuelin/app-ci POLICIES.md](https://github.com/dhuelin/app-ci/blob/main/POLICIES.md):
issue first, `feature/` or `bugfix/` branches into `dev`, draft PRs, a
reviewer agent per PR, one word per state, lean CI. Workflows that exist in
`dhuelin/app-ci` are thin callers of it; change shared behaviour there.

## Pitwall Guru specifics

- **Translations**: English only, translation-ready. User-facing text goes
  through `useT()` and `web|mobile/src/i18n/locales/en.json` (ICU messages);
  a PR that touches a screen moves its remaining literals. See
  [docs/LOCALISATION.md](docs/LOCALISATION.md).

- **A push to `main` deploys the backend and the web app to production.**
  `main` only moves by a release PR from `dev`, and a release needs the
  owner's go-ahead.
- The iOS app builds without EAS: `release-ios.yml` calls app-ci's
  `ios-testflight.yml` (`expo prebuild`, `pod install`, archive, upload) on a
  `vX.Y.Z` tag or a manual run; `ios-nightly.yml` builds `dev` at night when
  `mobile/` changed. Android builds without EAS too: `release-android.yml`
  (`expo prebuild`, Gradle `bundleRelease` signed with the upload key, Play
  internal track, or the closed test by choice) on a tag or a manual run; it skips without the keystore
  secrets. CI fails if `version` in `mobile/app.json` or
  `mobile/package.json` differs from `VERSION`.
- Until the first App Store / Play release, `VERSION` stays `1.0.0`:
  TestFlight builds differ only by build number (run number + 100), and
  production releases go out by release PR without a version tag. `v1.0.0`
  is tagged at the store launch. (`v1.1.0` marks the 2026-12-11 release.)
- Keep the backend small: the launch user base is small. It is one Spring
  Boot app plus Postgres (#172), sized for a 4 GB server. Domains talk
  in-process (Spring events, small interfaces); auth, CORS and rate limits
  live in `pitwall-api/.../edge`. Do not add services, brokers or caches
  without an issue that says why.
- The public domain is `pitwall.guru`; the launch page also lives on
  `pitwall.huelin.dev`. `dhuelin/huelin-ops` checks both and the API's
  `/actuator/health`.
