-- A race's id is its season and round, and rounds move when a race is cancelled
-- or added (#374). Its sessions and results follow the new id.
ALTER TABLE sessions DROP CONSTRAINT sessions_race_id_fkey;
ALTER TABLE sessions ADD CONSTRAINT sessions_race_id_fkey
    FOREIGN KEY (race_id) REFERENCES races(id) ON UPDATE CASCADE;
ALTER TABLE race_results DROP CONSTRAINT race_results_race_id_fkey;
ALTER TABLE race_results ADD CONSTRAINT race_results_race_id_fkey
    FOREIGN KEY (race_id) REFERENCES races(id) ON UPDATE CASCADE;
