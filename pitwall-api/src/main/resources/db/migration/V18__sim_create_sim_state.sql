-- Season simulation state (test environment only; empty everywhere else):
-- where the simulated clock stands and the auto-advance interval, so a
-- restart resumes the replay instead of jumping back to the season start.
CREATE TABLE sim_state (
    id                    SMALLINT    PRIMARY KEY CHECK (id = 1),
    simulated_now         TIMESTAMPTZ NOT NULL,
    auto_advance_seconds  INT         NOT NULL DEFAULT 0,
    updated_at            TIMESTAMPTZ NOT NULL
);
