-- Usage analytics (#351). Days are UTC.

-- Which account used the app on which day, for "active people" and "came back"
-- numbers. Personal data: purged after 90 days (UsageStore) and erased with the
-- account, as mobile/docs/privacy-policy.md promises.
CREATE TABLE usage_active_users (
    day      DATE        NOT NULL,
    user_id  UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    platform VARCHAR(16) NOT NULL,
    PRIMARY KEY (day, user_id, platform)
);
CREATE INDEX idx_usage_active_users_user ON usage_active_users (user_id);

-- Accounts whose owner objected to being counted (docs/DEPLOYMENT.md).
CREATE TABLE usage_opt_outs (
    user_id UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE
);

-- Totals only, kept for good: how many people did something on a day.
-- platform ALL counts a person once, however many platforms they used.
CREATE TABLE usage_daily (
    day      DATE        NOT NULL,
    platform VARCHAR(16) NOT NULL,
    metric   VARCHAR(32) NOT NULL,
    people   INT         NOT NULL,
    PRIMARY KEY (day, platform, metric)
);
