-- Season-long championship picks (#216): before the opener a player predicts the
-- top 3 of the drivers' and constructors' championships. Locked at the opener's
-- qualifying, scored once the last race of the season has a result.
CREATE TABLE season_predictions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL,
    season        INT NOT NULL,
    driver_1      VARCHAR(10) NOT NULL,
    driver_2      VARCHAR(10) NOT NULL,
    driver_3      VARCHAR(10) NOT NULL,
    constructor_1 VARCHAR(100) NOT NULL,
    constructor_2 VARCHAR(100) NOT NULL,
    constructor_3 VARCHAR(100) NOT NULL,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, season)
);

CREATE TABLE season_scores (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            UUID NOT NULL,
    league_id          UUID NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
    season             INT NOT NULL,
    driver_points      INT NOT NULL DEFAULT 0,
    constructor_points INT NOT NULL DEFAULT 0,
    total_points       INT NOT NULL DEFAULT 0,
    scored_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, league_id, season)
);
CREATE INDEX idx_season_scores_league ON season_scores(league_id);

-- Per league: on or off, and the points for each pick in its exact place
-- (half for a pick in the top 3 but in another place).
ALTER TABLE scoring_configs
    ADD COLUMN season_picks_enabled BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN season_pick_points INT NOT NULL DEFAULT 20;
