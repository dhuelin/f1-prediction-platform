-- Whoever created a league was missing from its table until its first scored race
-- (#379). Add every member without a row, with the points they have, then re-rank
-- (by points, ties share a rank, as StandingsService does).
INSERT INTO league_standings (user_id, league_id, total_points, rank)
SELECT m.user_id, m.league_id,
       m.catch_up_points
       + COALESCE((SELECT SUM(r.total_points) FROM race_scores r
                   WHERE r.user_id = m.user_id AND r.league_id = m.league_id), 0)
       + COALESCE((SELECT SUM(s.total_points) FROM season_scores s
                   WHERE s.user_id = m.user_id AND s.league_id = m.league_id), 0),
       0
FROM league_members m
ON CONFLICT (user_id, league_id) DO NOTHING;

UPDATE league_standings s
SET rank = ranked.new_rank
FROM (
    SELECT id, RANK() OVER (PARTITION BY league_id ORDER BY total_points DESC) AS new_rank
    FROM league_standings
) ranked
WHERE s.id = ranked.id AND s.rank <> ranked.new_rank;
