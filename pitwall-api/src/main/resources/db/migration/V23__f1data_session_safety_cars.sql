-- #250: safety cars deployed in a race or sprint, from OpenF1 race control.
-- NULL = not known; safety-car bets on such a session are void.
ALTER TABLE sessions ADD COLUMN safety_cars INT;

-- Sessions already closed were scored with 0 safety cars. Record that, so a
-- later ruling or amendment re-scores them the same way instead of voiding
-- bets that were settled.
UPDATE sessions SET safety_cars = 0
WHERE completed AND session_type IN ('RACE', 'SPRINT');
