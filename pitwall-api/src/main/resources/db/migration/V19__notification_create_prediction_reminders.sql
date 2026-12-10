-- One row per race and session whose "predictions lock in 2 hours" reminder
-- has gone out (#208), so the scheduled job never sends it twice.
CREATE TABLE prediction_reminders (
    race_id       VARCHAR(50) NOT NULL,
    session_type  VARCHAR(20) NOT NULL,
    sent_at       TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (race_id, session_type)
);
