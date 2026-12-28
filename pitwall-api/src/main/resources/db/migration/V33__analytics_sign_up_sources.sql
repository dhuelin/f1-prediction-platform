-- Where a new account came from (#393): one word from a fixed list
-- (SignUpSource). Personal data like usage_active_users: purged after 90 days
-- (UsageStore) and erased with the account, as mobile/docs/privacy-policy.md promises.
CREATE TABLE usage_sign_up_sources (
    user_id UUID        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    day     DATE        NOT NULL,
    source  VARCHAR(16) NOT NULL
);
