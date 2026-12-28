-- When a refresh token was exchanged for a new one (#371). It stays usable for a
-- moment, so a second tab or a lost answer doesn't sign the player out. Null for
-- a token that was ended by signing out.
ALTER TABLE refresh_tokens ADD COLUMN replaced_at TIMESTAMPTZ;
