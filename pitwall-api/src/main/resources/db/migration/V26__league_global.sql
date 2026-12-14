-- The global league every player is in (#316). At most one; the app creates it
-- at startup (pitwall.global-league.enabled) and adds every account to it.
ALTER TABLE leagues ADD COLUMN is_global BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX uq_leagues_one_global ON leagues (is_global) WHERE is_global;
