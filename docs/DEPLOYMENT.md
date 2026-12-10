# Deployment

Everything set up by hand, so the next person (or Claude) does not have to
ask. Add a line the moment a manual step is done. Server sizing, backups and
rate limiting are explained in the [README](../README.md#cicd).

## Branches

`feature/` or `bugfix/` → `dev` → release PR (merge commit) → `main` →
tag `vX.Y.Z`. See the shared
[POLICIES.md](https://github.com/dhuelin/app-ci/blob/main/POLICIES.md).
A push to `main` deploys (`deploy.yml`, `deploy-web.yml`).

## Repository settings (once)

- [x] Create `dev` (done 2026-12-10, from `30e97044`, the reviewed
      consolidation work that had not reached `main`).
- [ ] Settings → General: make `dev` the default branch.
- [ ] Settings → General: "Automatically delete head branches" on; allow
      squash merging and merge commits.
- [ ] Settings → Rules: protect `dev` and `main` (no direct pushes, PR
      required, "Branch name" check required).
- [ ] Settings → Actions → General: workflow permissions read-only.

## Backend

- Host: one VPS, Docker Compose, host nginx
  (`.github/deploy/nginx-pitwall.conf`). Production in `/opt/f1predict`
  (Postgres + `pitwall-api` on `127.0.0.1:8080`); test in
  `~/f1predict-test` (`127.0.0.1:8090`), started by each deploy for its
  smoke tests and stopped again.
- The one-app stack fits 2 vCPU / 4 GB plus ~2 GB swap (Hetzner CX23).
  The server is still the 8 GB plan; resize it after the first release of
  the one-app stack has run cleanly, then drop the legacy databases
  (README, "Migrating an existing deployment").
- Deploy: `deploy.yml` over SSH, images from GHCR.
- Secrets: repository secrets listed in the README (`DEPLOY_*`, Cloudflare,
  Expo, store keys); server `.env` holds `JWT_SECRET` and push keys.

## Web

Cloudflare Pages project `pitwall-app`, deployed by `deploy-web.yml`.

## Monitoring

`dhuelin/huelin-ops` checks `https://pitwall.guru/actuator/health`,
`https://pitwall.guru/` and `https://pitwall.huelin.dev/` every 5 minutes
and alerts on Telegram.

## Open questions

- Which Hetzner plan and region, and is a payment method on file?
