# Production compose override -- image tags are substituted by deploy.yml
# Merge with docker-compose.yml: docker compose -f docker-compose.yml -f docker-compose.prod.yml up
#
# ── Memory budget (fits a 2 vCPU / 4 GB server, e.g. Hetzner CX23) ────────────
# Two containers. Every one has an explicit mem_limit: without it the JVM sees
# the whole host and sizes its heap from that, which is what once OOM-killed
# this server in a restart loop.
#
#   postgres      768m
#   pitwall-api  1280m   (the whole backend: API, F1 data pollers, live WebSocket)
#   ──────────────────
#   prod total   2048m   (the always-on test stack, test.pitwall.guru, adds ~1.25 GB)
#
# mem_limit is a CEILING, not a reservation. The limits are here so a single
# runaway process is killed alone instead of taking the host down, and so the
# JVM sizes its heap from the cgroup rather than from host RAM.
#
# The launch page at pitwall.guru/ is served by host nginx straight from
# /opt/pitwall-guru/web-static (see nginx-pitwall.conf); no container needed.

name: pitwall-guru

services:
  postgres:
    restart: unless-stopped
    mem_limit: 768m
    # Docker keeps container logs without a limit unless told otherwise.
    logging:
      driver: json-file
      options: { max-size: "20m", max-file: "5" }
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U pitwall_guru"]
      interval: 10s
      timeout: 5s
      retries: 10
      start_period: 30s

  pitwall-api:
    image: IMAGE_PREFIX/pitwall-api:IMAGE_TAG
    restart: unless-stopped
    mem_limit: 1280m
    logging:
      driver: json-file
      options: { max-size: "20m", max-file: "5" }
    # Loopback only. Docker writes its own iptables rules for published ports,
    # so a plain "8080:8080" is reachable from the internet even with ufw
    # denying it. nginx on the host is the only thing that should reach this.
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      JWT_SECRET: "${JWT_SECRET}"
      # Only the live web app; the default list also has localhost for development.
      CORS_ALLOWED_ORIGINS: "https://app.pitwall.guru"
      JAVA_TOOL_OPTIONS: "-XX:MaxRAMPercentage=60 -XX:+UseSerialGC -XX:MaxMetaspaceSize=192m -Xss512k"
      GOOGLE_CLIENT_ID: "${GOOGLE_CLIENT_ID}"
      GOOGLE_CLIENT_SECRET: "${GOOGLE_CLIENT_SECRET}"
      APPLE_CLIENT_ID: "${APPLE_CLIENT_ID}"
      APPLE_TEAM_ID: "${APPLE_TEAM_ID}"
      APPLE_KEY_ID: "${APPLE_KEY_ID:-}"
      APPLE_AUTH_KEY: "${APPLE_AUTH_KEY:-}"
      APNS_TEAM_ID: "${APNS_TEAM_ID}"
      APNS_KEY_ID: "${APNS_KEY_ID}"
      APNS_BUNDLE_ID: "${APNS_BUNDLE_ID}"
      APNS_AUTH_KEY: "${APNS_AUTH_KEY}"
      APNS_PRODUCTION: "true"
      FIREBASE_CREDENTIALS_JSON: "${FIREBASE_CREDENTIALS_JSON}"
      # Fill a season without races right after a deploy, not at the next 6am sync (#367).
      F1_SYNC_ON_STARTUP: "true"
      # Paid OpenF1 account for live timing (#377); empty = only finished sessions.
      OPENF1_USERNAME: "${OPENF1_USERNAME:-}"
      OPENF1_PASSWORD: "${OPENF1_PASSWORD:-}"
      # Owner user ids allowed to rule a race half points or cancelled (#192); empty = nobody.
      PITWALL_ADMINS: "${PITWALL_ADMINS:-}"
      # Lets ops.huelin.dev read the race totals; empty = nobody.
      PITWALL_STATS_KEY: "${PITWALL_STATS_KEY:-}"
      # Password-reset and verification emails (#177). Any SMTP relay; blank host = no mail.
      SPRING_MAIL_HOST: "${SPRING_MAIL_HOST}"
      SPRING_MAIL_PORT: "${SPRING_MAIL_PORT:-587}"
      SPRING_MAIL_USERNAME: "${SPRING_MAIL_USERNAME}"
      SPRING_MAIL_PASSWORD: "${SPRING_MAIL_PASSWORD}"
      SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH: "true"
      SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE: "true"
      # Never send the key or a reset link unencrypted.
      SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_REQUIRED: "true"
      MAIL_FROM: "${MAIL_FROM:-Pitwall Guru <no-reply@pitwall.guru>}"
      SUPPORT_EMAIL: "${SUPPORT_EMAIL:-support@pitwall.guru}"
      APP_WEB_BASE_URL: "${APP_WEB_BASE_URL:-https://app.pitwall.guru}"

  # Full web app is dev-only (Cloudflare Pages serves it in production)
  web:
    profiles: ["dev"]
