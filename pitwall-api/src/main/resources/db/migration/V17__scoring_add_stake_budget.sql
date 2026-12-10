-- Points a user could stake on bonus bets for this race in this league, fixed
-- when the race is first scored. Re-scoring an amended result reuses it, so a
-- later race's points never raise an earlier race's stake limit.
ALTER TABLE race_scores ADD COLUMN stake_budget INTEGER;
