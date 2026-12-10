# Pitwall

F1 race prediction leagues: one Spring Boot backend (`pitwall-api`,
with Postgres), a React web app on Cloudflare Pages
(`web/`) and an Expo app for iOS and Android (`mobile/`). Overview in
[README.md](README.md), deployment in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Policies

Pitwall follows the shared policies in
[dhuelin/app-ci POLICIES.md](https://github.com/dhuelin/app-ci/blob/main/POLICIES.md):
issue first, `feature/` or `bugfix/` branches into `dev`, draft PRs, a
reviewer agent per PR, one word per state, lean CI. Workflows that exist in
`dhuelin/app-ci` are thin callers of it; change shared behaviour there.

## Pitwall specifics

- **A push to `main` deploys the backend and the web app to production.**
  `main` only moves by a release PR from `dev`, and a release needs the
  owner's go-ahead.
- The mobile app builds with EAS (`mobile-release.yml`, on a `vX.Y.Z` tag),
  not with the app-ci iOS/Android workflows. CI fails if `version` in
  `mobile/app.json` or `mobile/package.json` differs from `VERSION`.
- Keep the backend small: the launch user base is small. It is one Spring
  Boot app plus Postgres (#172), sized for a 4 GB server. Domains talk
  in-process (Spring events, small interfaces); auth, CORS and rate limits
  live in `pitwall-api/.../edge`. Do not add services, brokers or caches
  without an issue that says why.
- The public domain is `pitwall.guru`; the launch page also lives on
  `pitwall.huelin.dev`. `dhuelin/huelin-ops` checks both and the API's
  `/actuator/health`.
