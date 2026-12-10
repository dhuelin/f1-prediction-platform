-- Removing a member never dropped their scores before #174, and deleting a league
-- left its scores behind. Drop scores and standings of anyone no longer in the
-- league, then re-rank (by points, ties share a rank, as StandingsService does).
DELETE FROM race_scores r
WHERE NOT EXISTS (
    SELECT 1 FROM league_members m WHERE m.league_id = r.league_id AND m.user_id = r.user_id);

DELETE FROM league_standings s
WHERE NOT EXISTS (
    SELECT 1 FROM league_members m WHERE m.league_id = s.league_id AND m.user_id = s.user_id);

UPDATE league_standings s
SET rank = ranked.new_rank
FROM (
    SELECT id, RANK() OVER (PARTITION BY league_id ORDER BY total_points DESC) AS new_rank
    FROM league_standings
) ranked
WHERE s.id = ranked.id;
