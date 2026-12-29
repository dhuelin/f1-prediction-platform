package dev.huelin.pitwallguru.notification.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;

/** Records which race sessions have had their pre-lock reminder (table prediction_reminders). */
@Repository
public class PredictionReminderLog {

    private final JdbcTemplate jdbc;

    public PredictionReminderLog(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Claims the reminder for a race session. True only for the first caller,
     * so the reminder is sent at most once even if two runs overlap.
     */
    public boolean claim(String raceId, String sessionType, Instant now) {
        return jdbc.update(
            "INSERT INTO prediction_reminders (race_id, session_type, sent_at) VALUES (?, ?, ?) "
                + "ON CONFLICT (race_id, session_type) DO NOTHING",
            raceId, sessionType, Timestamp.from(now)) == 1;
    }
}
