-- #380: Google and Apple accounts start with a made-up name; the phone app asks
-- for a real one until this is true.
ALTER TABLE users ADD COLUMN username_chosen BOOLEAN NOT NULL DEFAULT TRUE;

-- Accounts that still have the old generated name (appleuser_1234) are asked too.
UPDATE users u SET username_chosen = FALSE
WHERE u.password_hash IS NULL
  AND u.username ~ '^[a-z0-9]+_[0-9]{1,4}$'
  AND EXISTS (SELECT 1 FROM oauth_accounts o WHERE o.user_id = u.id);

-- #387: names that players reported. One open report per player and name; a report is
-- deleted once the owner has reset the name or kept it.
CREATE TABLE name_reports (
    id          UUID PRIMARY KEY,
    kind        VARCHAR(10)  NOT NULL,   -- PLAYER or LEAGUE
    target_id   UUID         NOT NULL,
    name        VARCHAR(100) NOT NULL,   -- as it was when reported
    reporter_id UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL,
    mailed      BOOLEAN      NOT NULL DEFAULT FALSE,   -- support has been told
    UNIQUE (kind, target_id, reporter_id)
);
