# Test compose override -- image tags substituted by deploy-test.yml, project name pitwall-guru-test
# Merge: docker compose --project-name pitwall-guru-test -f docker-compose.yml -f docker-compose.test.yml up
#
# test.pitwall.guru: the season-simulation test site (docs/SIMULATION.md).
# The image built from dev, its own database, the "sim" profile (a recorded
# season on a movable clock, no live F1 feeds, no production push), and bot
# players. pitwall-api is published on loopback port 8090 for nginx.
#
# ── Memory budget (shares the server with production) ─────────────────────────
#   postgres      384m
#   pitwall-api   768m
#   bots           96m
#   ──────────────────
#   test total   1248m   (production 2048m; 4 GB box plus swap)
#
# Always on since the simulation moved here (restart: unless-stopped). Stop it
# with `docker compose --project-name pitwall-guru-test -f docker-compose.yml
# -f docker-compose.test.yml stop` if production ever needs the memory.

services:
  postgres:
    restart: unless-stopped
    mem_limit: 384m
    # Docker keeps container logs without a limit unless told otherwise.
    logging:
      driver: json-file
      options: { max-size: "20m", max-file: "5" }
    # The names in docker-compose.yml follow when production is renamed (#456).
    environment:
      POSTGRES_USER: pitwall_guru
      POSTGRES_PASSWORD: pitwall_guru
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U pitwall_guru"]
      interval: 10s
      timeout: 5s
      retries: 10
      start_period: 30s

  pitwall-api:
    image: IMAGE_PREFIX/pitwall-api:IMAGE_TAG
    restart: unless-stopped
    mem_limit: 768m
    logging:
      driver: json-file
      options: { max-size: "20m", max-file: "5" }
    ports:
      - "127.0.0.1:8090:8080"
    environment:
      SPRING_PROFILES_ACTIVE: sim
      SPRING_DATASOURCE_USERNAME: pitwall_guru
      SPRING_DATASOURCE_PASSWORD: pitwall_guru
      # May move the simulated clock: the owner's test account once it is signed
      # up (by email, so no id is needed). Bots only read the clock.
      PITWALL_SIM_ADMIN_EMAILS: "${PITWALL_SIM_ADMIN_EMAILS:-reviewer@pitwall.guru}"
      CORS_ALLOWED_ORIGINS: "https://test.pitwall.guru,http://localhost:5173"
      JWT_SECRET: "${JWT_SECRET}"
      JAVA_TOOL_OPTIONS: "-XX:MaxRAMPercentage=60 -XX:+UseSerialGC -XX:MaxMetaspaceSize=160m -Xss512k"
      GOOGLE_CLIENT_ID: "${GOOGLE_CLIENT_ID}"
      GOOGLE_CLIENT_SECRET: "${GOOGLE_CLIENT_SECRET}"
      APPLE_CLIENT_ID: "${APPLE_CLIENT_ID}"
      APPLE_TEAM_ID: "${APPLE_TEAM_ID}"
      APPLE_KEY_ID: "${APPLE_KEY_ID}"
      APNS_TEAM_ID: "${APNS_TEAM_ID}"
      APNS_KEY_ID: "${APNS_KEY_ID}"
      APNS_BUNDLE_ID: "${APNS_BUNDLE_ID}"
      APNS_AUTH_KEY: "${APNS_AUTH_KEY}"
      APNS_PRODUCTION: "false"
      FIREBASE_CREDENTIALS_JSON: "${FIREBASE_CREDENTIALS_JSON}"
      # Password-reset and verification emails (#177). Any SMTP relay; blank host = no mail.
      SPRING_MAIL_HOST: "${SPRING_MAIL_HOST}"
      SPRING_MAIL_PORT: "${SPRING_MAIL_PORT:-587}"
      SPRING_MAIL_USERNAME: "${SPRING_MAIL_USERNAME}"
      SPRING_MAIL_PASSWORD: "${SPRING_MAIL_PASSWORD}"
      SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH: "true"
      SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE: "true"
      MAIL_FROM: "${MAIL_FROM:-Pitwall Guru <no-reply@pitwall.guru>}"
      SUPPORT_EMAIL: "${SUPPORT_EMAIL:-support@pitwall.guru}"
      APP_WEB_BASE_URL: "https://test.pitwall.guru"

  # Bot players (tools/sim/bots.py): sign up, fill "Sim League A".."C" and
  # predict every time the clock moves. Exits when the season is over.
  bots:
    image: python:3.12-alpine
    restart: on-failure
    mem_limit: 96m
    logging:
      driver: json-file
      options: { max-size: "20m", max-file: "5" }
    depends_on:
      pitwall-api:
        condition: service_healthy
    volumes:
      - ./bots.py:/bots.py:ro
    environment:
      PITWALL_API: http://pitwall-api:8080
      # Any signed-in account may read the clock; this one signs itself up.
      PITWALL_EMAIL: simadmin@bots.pitwall.invalid
      PITWALL_PASSWORD: "${SIM_ADMIN_PASSWORD}"
      PITWALL_BOT_PASSWORD: "${SIM_BOT_PASSWORD}"
      PYTHONUNBUFFERED: "1"
    command: ["sh", "-c", "python3 -I /bots.py setup --bots 30 --leagues 3 && exec python3 -I /bots.py watch --bots 30"]

  web:
    profiles: ["dev"]
