-- Which version of a session's results has been scored (#375). A completed session
-- with scored_version below results_version is scored again until it succeeds.
ALTER TABLE sessions ADD COLUMN results_version INT NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN scored_version INT NOT NULL DEFAULT 0;
UPDATE sessions SET results_version = 1, scored_version = 1 WHERE completed;
