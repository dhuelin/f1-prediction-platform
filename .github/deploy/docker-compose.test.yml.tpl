# Test compose override -- image tags substituted by deploy.yml, project name f1predict-test
# Merge: docker compose --project-name f1predict-test -f docker-compose.yml -f docker-compose.test.yml up
#
# Same image as production, its own database. pitwall-api is published on
# loopback port 8090 for nginx (test.pitwall.guru) and the smoke test.
#
# ── Memory budget (shares the server with production) ─────────────────────────
#   postgres      384m
#   pitwall-api   768m
#   ──────────────────
#   test total   1152m
#
# The test stack is on demand: the deploy starts it, smoke-tests it, and stops
# it again so production has the whole machine. Start it by hand with
#   docker compose --project-name f1predict-test -f docker-compose.yml -f docker-compose.test.yml start

services:
  postgres:
    restart: "no"
    mem_limit: 384m
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U f1predict"]
      interval: 10s
      timeout: 5s
      retries: 10
      start_period: 30s

  pitwall-api:
    image: IMAGE_PREFIX/pitwall-api:IMAGE_TAG
    restart: "no"
    mem_limit: 768m
    ports:
      # deploy.yml overrides the bind with an unproxied port while it copies
      # data from the old per-service databases, so no request can write to
      # pitwall_db before the copy (see "Consolidate" in deploy.yml).
      - "${PITWALL_API_BIND:-127.0.0.1:8090}:8080"
    environment:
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
      APP_WEB_BASE_URL: "${APP_WEB_BASE_URL:-https://app.test.pitwall.guru}"

  web:
    profiles: ["dev"]
