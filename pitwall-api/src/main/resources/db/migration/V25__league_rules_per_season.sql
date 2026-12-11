-- League rule versions start at a round of a season (#298). Before this a
-- version had only a round, so a change made between seasons for next
-- season's round 1 overwrote the league's first version, and a later season
-- picked versions by round across seasons. Every league so far plays 2026.
ALTER TABLE scoring_configs ADD COLUMN effective_from_season INT;
UPDATE scoring_configs SET effective_from_season = 2026;
ALTER TABLE scoring_configs ALTER COLUMN effective_from_season SET NOT NULL;

ALTER TABLE scoring_configs DROP CONSTRAINT IF EXISTS scoring_configs_league_id_effective_from_race_key;
ALTER TABLE scoring_configs
    ADD CONSTRAINT scoring_configs_league_season_race_key
    UNIQUE (league_id, effective_from_season, effective_from_race);
