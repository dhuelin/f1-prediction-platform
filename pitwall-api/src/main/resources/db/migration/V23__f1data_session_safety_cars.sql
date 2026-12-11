-- #250: safety cars deployed in a race or sprint, from OpenF1 race control.
-- NULL = not known; safety-car bets on such a session are void.
ALTER TABLE sessions ADD COLUMN safety_cars INT;
