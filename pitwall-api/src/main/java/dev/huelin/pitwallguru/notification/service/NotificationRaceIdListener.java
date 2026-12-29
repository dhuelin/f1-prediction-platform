package dev.huelin.pitwallguru.notification.service;

import dev.huelin.pitwallguru.f1data.api.RaceIdsChangedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Keeps prediction_reminders with their race when rounds are renumbered (#374). */
@Component
public class NotificationRaceIdListener {

    private final JdbcTemplate jdbc;

    public NotificationRaceIdListener(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @EventListener
    public void onRaceIdsChanged(RaceIdsChangedEvent event) {
        event.applyTo(jdbc, "prediction_reminders", "race_id");
    }
}
